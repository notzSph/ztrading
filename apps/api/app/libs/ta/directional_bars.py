from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, time, timezone
from typing import Literal

import pandas as pd

from app.libs.helpers.ohlc import get_htf_datafeed

MetricUnit = Literal["minutes", "percent", "ratio"]
BucketKey = Literal[
    "overall",
    "aligned_up",
    "misaligned_up",
    "aligned_down",
    "misaligned_down",
]

SUPPORTED_ANALYSIS_TIMEFRAMES = ("1h", "4h", "1d")


@dataclass(frozen=True)
class MetricDefinition:
    key: str
    label: str
    unit: MetricUnit


METRICS: tuple[MetricDefinition, ...] = (
    MetricDefinition("optimal_entry_time_minutes", "Optimal Entry Time", "minutes"),
    MetricDefinition("entry_to_exit_span_minutes", "Entry-to-Exit Span", "minutes"),
    MetricDefinition("time_ratio", "Time Ratio", "ratio"),
    MetricDefinition("entry_excursion_percent", "Entry Excursion", "percent"),
    MetricDefinition("opportunity_move_percent", "Opportunity Move", "percent"),
    MetricDefinition("move_ratio_percent", "Move Ratio", "percent"),
)

BUCKET_LABELS: dict[BucketKey, str] = {
    "overall": "Overall",
    "aligned_up": "Aligned Up",
    "misaligned_up": "Misaligned Up",
    "aligned_down": "Aligned Down",
    "misaligned_down": "Misaligned Down",
}


def _parse_timeframe_delta(value: str) -> pd.Timedelta:
    try:
        delta = pd.to_timedelta(value.lower())
    except ValueError as exc:
        raise ValueError(f"Unsupported timeframe '{value}'. Use minute, hour, or day strings like 5m, 1h, or 1d.") from exc

    if pd.isna(delta) or delta <= pd.Timedelta(0):
        raise ValueError(f"Unsupported timeframe '{value}'. Use minute, hour, or day strings like 5m, 1h, or 1d.")
    return delta


def _parse_hhmm(value: str) -> str:
    try:
        parsed = datetime.strptime(value, "%H:%M")
    except ValueError as exc:
        raise ValueError(f"Invalid bar start time '{value}'. Use HH:MM in 24-hour format.") from exc

    return parsed.strftime("%H:%M")


def _get_query_bounds(start_date: date, end_date: date) -> tuple[datetime, datetime]:
    if end_date < start_date:
        raise ValueError("End date must be on or after start date.")

    start = datetime.combine(start_date, time.min, tzinfo=timezone.utc)
    end = datetime.combine(end_date, time.max, tzinfo=timezone.utc)
    return start, end


def _mean(series: pd.Series) -> float:
    return float(series.mean()) if not series.empty else 0.0


def _quantile(series: pd.Series, value: float) -> float:
    return float(series.quantile(value)) if not series.empty else 0.0


def _rate(count: int, total: int) -> float:
    return (float(count) / float(total) * 100.0) if total else 0.0


def get_directional_query_bounds(start_date: date, end_date: date) -> tuple[datetime, datetime]:
    return _get_query_bounds(start_date, end_date)


def _collect_bar_start_times(index: pd.Index) -> list[str]:
    if index.empty:
        return []

    return sorted(pd.Index(index.strftime("%H:%M")).unique().tolist())


def _build_analysis_frame(
    df: pd.DataFrame,
    *,
    analysis_timeframe: str,
    source_floor: pd.Timedelta,
) -> pd.DataFrame:
    htf = get_htf_datafeed(df, _tf=analysis_timeframe)
    if htf.empty:
        return pd.DataFrame()

    ohlc = df.resample(analysis_timeframe).agg(
        {
            "Open": "first",
            "High": "max",
            "Low": "min",
            "Close": "last",
        }
    )

    bars = htf.join(ohlc[["Open", "High", "Low", "Close"]], how="inner").dropna().copy()
    if bars.empty:
        return bars

    bars["bar_start_time"] = bars.index.strftime("%H:%M")
    bars["is_up_close"] = bars["Close"] > bars["Open"]
    bars["is_down_close"] = bars["Close"] < bars["Open"]
    bars["is_doji"] = bars["Close"] == bars["Open"]
    bars["bucket_key"] = pd.Series(pd.NA, index=bars.index, dtype="object")
    bars.loc[bars["is_up_close"] & (bars["tLow"] < bars["tHigh"]), "bucket_key"] = "aligned_up"
    bars.loc[bars["is_up_close"] & (bars["tLow"] > bars["tHigh"]), "bucket_key"] = "misaligned_up"
    bars.loc[bars["is_down_close"] & (bars["tLow"] > bars["tHigh"]), "bucket_key"] = "aligned_down"
    bars.loc[bars["is_down_close"] & (bars["tLow"] < bars["tHigh"]), "bucket_key"] = "misaligned_down"

    entry_time = bars["tLow"].where(bars["is_up_close"], bars["tHigh"])
    # The old source fixed this floor at five minutes because the input feed was always 5m.
    # In this app the stored source feed can vary, so use the observed source resolution instead.
    entry_time = entry_time.where(entry_time > pd.Timedelta(0), source_floor)
    span_time = (bars["tHigh"] - bars["tLow"]).abs()

    entry_excursion = bars["pctLow"].abs().where(bars["is_up_close"], bars["pctHigh"].abs())
    opportunity_move = (bars["pctHigh"] - bars["pctLow"]).abs()
    time_ratio = (span_time / entry_time).where(entry_time > pd.Timedelta(0), span_time / source_floor)
    move_ratio = (opportunity_move / entry_excursion * 100.0).where(entry_excursion > 0)

    bars["optimal_entry_time_minutes"] = entry_time.dt.total_seconds() / 60.0
    bars["entry_to_exit_span_minutes"] = span_time.dt.total_seconds() / 60.0
    bars["time_ratio"] = time_ratio.astype(float)
    bars["entry_excursion_percent"] = entry_excursion.astype(float)
    bars["opportunity_move_percent"] = opportunity_move.astype(float)
    bars["move_ratio_percent"] = move_ratio.astype(float)

    return bars


def _build_metric_summaries(frame: pd.DataFrame) -> list[dict[str, object]]:
    rows: list[dict[str, object]] = []

    for metric in METRICS:
        series = frame[metric.key].dropna()
        rows.append(
            {
                "key": metric.key,
                "label": metric.label,
                "unit": metric.unit,
                "mean": _mean(series),
                "percentile_25": _quantile(series, 0.25),
                "percentile_75": _quantile(series, 0.75),
            }
        )

    return rows


def _build_bucket_summary(frame: pd.DataFrame, *, key: BucketKey, total: int) -> dict[str, object]:
    return {
        "key": key,
        "label": BUCKET_LABELS[key],
        "samples": int(len(frame)),
        "share_rate": _rate(int(len(frame)), total),
        "metrics": _build_metric_summaries(frame),
    }


def build_directional_bar_analysis(
    df: pd.DataFrame,
    *,
    start_date: date,
    end_date: date,
    source_timeframe: str,
    analysis_timeframe: str,
    bar_start_time: str | None = None,
) -> dict[str, object]:
    source_delta = _parse_timeframe_delta(source_timeframe)
    analysis_delta = _parse_timeframe_delta(analysis_timeframe)

    if analysis_timeframe.lower() not in SUPPORTED_ANALYSIS_TIMEFRAMES:
        raise ValueError(
            "Unsupported analysis timeframe. Use one of: "
            + ", ".join(SUPPORTED_ANALYSIS_TIMEFRAMES)
            + "."
        )

    if analysis_delta <= source_delta:
        raise ValueError("Analysis timeframe must be larger than the stored source feed timeframe.")

    if df.empty:
        raise ValueError("No OHLC data was found for the requested source feed.")

    working = df.copy().sort_index()
    if working.index.tz is None:
        working.index = working.index.tz_localize(timezone.utc)
    else:
        working.index = working.index.tz_convert(timezone.utc)

    bars = _build_analysis_frame(
        working,
        analysis_timeframe=analysis_timeframe,
        source_floor=source_delta,
    )
    if bars.empty:
        raise ValueError("No resampled analysis bars were produced for the requested inputs.")

    available_bar_start_times = _collect_bar_start_times(bars.index)
    selected_bar_start_time = _parse_hhmm(bar_start_time) if bar_start_time else None
    if selected_bar_start_time is not None:
        bars = bars.loc[bars["bar_start_time"] == selected_bar_start_time].copy()
        if bars.empty:
            raise ValueError(
                f"No analysis bars start at {selected_bar_start_time} UTC in the requested range."
            )

    classified = bars.loc[bars["bucket_key"].notna()].copy()
    if classified.empty:
        raise ValueError("No bars matched the canonical aligned or misaligned directional buckets in the requested range.")

    total_classified = int(len(classified))

    summaries = [
        _build_bucket_summary(classified, key="overall", total=total_classified),
        _build_bucket_summary(
            classified.loc[classified["bucket_key"] == "aligned_up"],
            key="aligned_up",
            total=total_classified,
        ),
        _build_bucket_summary(
            classified.loc[classified["bucket_key"] == "misaligned_up"],
            key="misaligned_up",
            total=total_classified,
        ),
        _build_bucket_summary(
            classified.loc[classified["bucket_key"] == "aligned_down"],
            key="aligned_down",
            total=total_classified,
        ),
        _build_bucket_summary(
            classified.loc[classified["bucket_key"] == "misaligned_down"],
            key="misaligned_down",
            total=total_classified,
        ),
    ]

    return {
        "timezone": "UTC",
        "source_timeframe": source_timeframe,
        "analysis_timeframe": analysis_timeframe,
        "bar_start_time_filter": selected_bar_start_time,
        "available_bar_start_times": available_bar_start_times,
        "requested_start_date": start_date,
        "requested_end_date": end_date,
        "data_start": working.index.min().to_pydatetime() if len(working.index) else None,
        "data_end": working.index.max().to_pydatetime() if len(working.index) else None,
        "total_source_bars": int(len(working)),
        "total_analysis_bars": int(len(bars)),
        "classified_bars": total_classified,
        "excluded_doji_bars": int(bars["is_doji"].sum()),
        "excluded_flat_extreme_order_bars": int((~bars["is_doji"] & bars["bucket_key"].isna()).sum()),
        "summaries": summaries,
    }
