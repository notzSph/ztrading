from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
from statistics import median
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd


NY = ZoneInfo("America/New_York")
BASE_INTERVAL = timedelta(hours=31, minutes=30)
# Canonical Sequence seed supplied by zQuant. All prior/next opens are derived
# from this NY-local wall-clock open using the 31h30 cycle.
REFERENCE_OPEN_NY = datetime(2025, 4, 1, 2, 30)
TIME_WINDOWS_MINUTES = (60, 240, 480, 960)


def _closed(dt: datetime) -> bool:
    return (
        (dt.weekday() == 4 and dt.time() >= time(17))
        or dt.weekday() == 5
        or (dt.weekday() == 6 and dt.time() < time(18))
    )


def sequence_open(current_open: datetime, *, forward: bool) -> datetime:
    """Move one 31h30 sequence step in New York wall-clock time."""
    candidate = current_open + BASE_INTERVAL if forward else current_open - BASE_INTERVAL
    while _closed(candidate):
        candidate += timedelta(hours=48 if forward else -48)
    return candidate


def bracket_sequence_opens(now: datetime) -> tuple[datetime, datetime]:
    """Return NY-local naive opens framing ``now``. The cycle is wall-clock based."""
    local_now = now.astimezone(NY).replace(tzinfo=None) if now.tzinfo else now
    current = REFERENCE_OPEN_NY
    while current > local_now:
        current = sequence_open(current, forward=False)
    following = sequence_open(current, forward=True)
    while following <= local_now:
        current, following = following, sequence_open(following, forward=True)
    return current, following


def sequence_opens_between(first: datetime, last: datetime) -> list[datetime]:
    """Generate all NY-local sequence opens that can intersect the requested range."""
    first_local = first.astimezone(NY).replace(tzinfo=None)
    last_local = last.astimezone(NY).replace(tzinfo=None)
    current, _ = bracket_sequence_opens(first_local)
    while current > first_local:
        current = sequence_open(current, forward=False)
    opens: list[datetime] = []
    while current <= last_local:
        opens.append(current)
        current = sequence_open(current, forward=True)
    return opens


def _point_offsets(symbol: str) -> list[float]:
    ticker = symbol.upper()
    if any(item in ticker for item in ("6E", "6B")):
        return [0.00050, 0.00150, 0.00250, 0.00400, 0.00550, 0.00650, 0.00750, 0.00850, 0.00950, 0.01050]
    if any(item in ticker for item in ("ES", "FESX")):
        return [5, 15, 25, 40, 55, 65, 75, 85, 95, 105]
    if any(item in ticker for item in ("NQ", "FDAX")):
        return [20, 60, 100, 160, 220, 260, 300, 340, 380, 420]
    if any(item in ticker for item in ("ZB", "ZN", "ZF")):
        return [0.125, 0.375, 0.625, 1, 1.375, 1.625, 1.875, 2.125, 2.375, 2.625]
    if any(item in ticker for item in ("FGBL", "FGBM", "FBTP", "DX")):
        return [0.05, 0.15, 0.25, 0.4, 0.55, 0.65, 0.75, 0.85, 0.95, 1.05]
    if "YM" in ticker:
        return [40, 120, 200, 320, 440, 520, 600, 680, 760, 840]
    if "GC" in ticker:
        return [1.5, 4.5, 7.5, 12, 16.5, 19.5, 22.5, 25.5, 28.5, 31.5]
    if "CL" in ticker:
        return [0.15, 0.45, 0.75, 1.2, 1.65, 1.95, 2.25, 2.55, 2.85, 3.15]
    return [1]


def _levels(symbol: str, price: float, mode: str) -> list[tuple[str, float, float]]:
    if mode == "percent":
        base = 0.05 if any(item in symbol.upper() for item in ("6E", "6B", "ZB", "ZN", "ZF", "FGBL", "FGBM", "FBTP")) else 0.2 if any(item in symbol.upper() for item in ("CL", "RB", "NG", "BRN")) else 0.1
        offsets = [base * multiplier for multiplier in (1, 3, 5, 8, 11, 13, 15, 17, 19, 21)]
        return [(f"{offset:g}%", price * offset / 100, offset) for offset in offsets]
    offsets = _point_offsets(symbol)
    return [(f"{offset:g}", float(offset), float(offset)) for offset in offsets]


def build_sequence_analysis(df: pd.DataFrame, *, symbol: str, start_date: date, end_date: date, level_mode: str) -> dict[str, object]:
    if df.empty:
        raise ValueError("No OHLC data is available.")
    if level_mode not in {"points", "percent"}:
        raise ValueError("Level mode must be points or percent.")

    index = df.index
    requested_start = datetime.combine(start_date, time.min, tzinfo=timezone.utc)
    requested_end = datetime.combine(end_date + timedelta(days=1), time.min, tzinfo=timezone.utc)
    anchors = sequence_opens_between(requested_start, requested_end)
    stats: dict[tuple[str, str], dict[str, object]] = {}
    combos: dict[tuple[str, str], int] = {}
    samples = 0

    for anchor_local in anchors:
        anchor_utc = anchor_local.replace(tzinfo=NY).astimezone(timezone.utc)
        next_utc = sequence_open(anchor_local, forward=True).replace(tzinfo=NY).astimezone(timezone.utc)
        if anchor_utc < requested_start or next_utc > requested_end:
            continue
        left = int(index.searchsorted(anchor_utc, side="left"))
        right = int(index.searchsorted(next_utc, side="left"))
        window = df.iloc[left:right]
        if window.empty:
            continue
        samples += 1
        open_price = float(window["Open"].iloc[0])
        furthest = {"up": "—", "down": "—"}
        for label, offset, raw_offset in _levels(symbol, open_price, level_mode):
            for side, column, target in (("up", "High", open_price + offset), ("down", "Low", open_price - offset)):
                key = (side, label)
                entry = stats.setdefault(key, {"side": side, "label": label, "offset": raw_offset, "hits": 0, "minutes": [], "within": {minutes: 0 for minutes in TIME_WINDOWS_MINUTES}})
                matches = np.flatnonzero(window[column].to_numpy(dtype=float) >= target) if side == "up" else np.flatnonzero(window[column].to_numpy(dtype=float) <= target)
                if len(matches) == 0:
                    continue
                hit_at = window.index[int(matches[0])]
                minutes = max(0.0, (hit_at - anchor_utc).total_seconds() / 60)
                entry["hits"] = int(entry["hits"]) + 1
                entry["minutes"].append(minutes)
                for cutoff in TIME_WINDOWS_MINUTES:
                    if minutes <= cutoff:
                        entry["within"][cutoff] = int(entry["within"][cutoff]) + 1
                furthest[side] = label
        combos[(furthest["down"], furthest["up"])] = combos.get((furthest["down"], furthest["up"]), 0) + 1

    rows = []
    for entry in stats.values():
        hit_minutes = entry["minutes"]
        rows.append({
            "side": entry["side"], "label": entry["label"], "offset": entry["offset"], "samples": samples,
            "hits": entry["hits"], "hit_rate": (entry["hits"] / samples * 100) if samples else 0,
            "average_minutes_to_hit": (sum(hit_minutes) / len(hit_minutes)) if hit_minutes else None,
            "median_minutes_to_hit": median(hit_minutes) if hit_minutes else None,
            "hit_rates_by_time": [{"minutes": cutoff, "hit_rate": (count / samples * 100) if samples else 0} for cutoff, count in entry["within"].items()],
        })
    rows.sort(key=lambda row: (row["side"], float(row["offset"])))
    combination_rows = [{"furthest_down": down, "furthest_up": up, "count": count, "rate": count / samples * 100 if samples else 0} for (down, up), count in combos.items()]
    combination_rows.sort(key=lambda row: row["count"], reverse=True)
    return {"total_samples": samples, "rows": rows, "combinations": combination_rows}
