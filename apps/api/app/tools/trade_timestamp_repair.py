"""Pure planning and guard logic for bounded trade timestamp repair."""
from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from typing import Iterable, Mapping

from app.libs.helpers.timestamps import as_utc_datetime, get_iana_timezone, localize_trade_wall_time

UTC = timezone.utc
PLAN_VERSION = 1


def utc_text(value: datetime) -> str:
    return as_utc_datetime(value).isoformat(timespec="microseconds").replace("+00:00", "Z")


def parse_utc_text(value: str) -> datetime:
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None or parsed.utcoffset() is None:
        raise ValueError("plan timestamp must include a UTC offset")
    return parsed.astimezone(UTC)


def repair_instant(stored: datetime, source_timezone: str) -> datetime:
    """Treat stored UTC clock components as naive source-zone wall time, once."""
    old_utc = as_utc_datetime(stored)
    naive_wall_time = old_utc.replace(tzinfo=None)
    return localize_trade_wall_time(naive_wall_time, source_timezone)


def canonical_payload(plan: Mapping[str, object]) -> bytes:
    unsigned = {key: value for key, value in plan.items() if key != "checksum"}
    return json.dumps(unsigned, sort_keys=True, separators=(",", ":"), ensure_ascii=True).encode()


def checksum(plan: Mapping[str, object]) -> str:
    return hashlib.sha256(canonical_payload(plan)).hexdigest()


def build_plan(
    *, account_id: int, source_timezone: str, external_ids: Iterable[str], rows: Iterable[Mapping[str, object]]
) -> dict[str, object]:
    if not isinstance(account_id, int) or account_id <= 0:
        raise ValueError("account_id must be a positive integer")
    get_iana_timezone(source_timezone)
    requested = list(external_ids)
    if not requested or any(not isinstance(item, str) or not item.strip() or item != item.strip() for item in requested):
        raise ValueError("external IDs must be non-empty exact strings")
    duplicates = sorted({item for item in requested if requested.count(item) > 1})
    if duplicates:
        raise ValueError(f"duplicate allowlisted external IDs: {duplicates}")
    allowed = set(requested)
    materialized = list(rows)
    seen: dict[str, int] = {}
    for row in materialized:
        external_id = str(row["external_id"])
        row_account = int(row["account_id"])
        if external_id not in allowed:
            raise ValueError(f"unexpected external ID returned: {external_id}")
        if row_account != account_id:
            raise ValueError(f"cross-account row for external ID {external_id}")
        seen[external_id] = seen.get(external_id, 0) + 1
    duplicate_rows = sorted(key for key, count in seen.items() if count != 1)
    if duplicate_rows:
        raise ValueError(f"duplicate database rows for external IDs: {duplicate_rows}")
    missing = sorted(allowed - set(seen))
    if missing:
        raise ValueError(f"missing external IDs: {missing}")

    plan_rows = []
    for row in sorted(materialized, key=lambda item: (str(item["external_id"]), int(item["pk"]))):
        old_entry = as_utc_datetime(row["entry_time"])  # type: ignore[arg-type]
        old_exit = as_utc_datetime(row["exit_time"])  # type: ignore[arg-type]
        new_entry = repair_instant(old_entry, source_timezone)
        new_exit = repair_instant(old_exit, source_timezone)
        if new_exit < new_entry:
            raise ValueError(f"repaired exit precedes entry for external ID {row['external_id']}")
        plan_rows.append({
            "pk": int(row["pk"]),
            "external_id": str(row["external_id"]),
            "expected": {"account_id": account_id, "entry_time_utc": utc_text(old_entry), "exit_time_utc": utc_text(old_exit)},
            "replacement": {"entry_time_utc": utc_text(new_entry), "exit_time_utc": utc_text(new_exit)},
            "rollback": {"entry_time_utc": utc_text(old_entry), "exit_time_utc": utc_text(old_exit)},
        })
    plan: dict[str, object] = {
        "version": PLAN_VERSION,
        "account_id": account_id,
        "source_timezone": source_timezone,
        "count": len(plan_rows),
        "rows": plan_rows,
    }
    plan["checksum"] = checksum(plan)
    return plan


def verify_plan(plan: Mapping[str, object]) -> None:
    if plan.get("version") != PLAN_VERSION:
        raise ValueError("unsupported plan version")
    supplied = plan.get("checksum")
    if not isinstance(supplied, str) or supplied != checksum(plan):
        raise ValueError("plan checksum mismatch")
    account_id = plan.get("account_id")
    if not isinstance(account_id, int) or account_id <= 0:
        raise ValueError("invalid plan account_id")
    source_timezone = plan.get("source_timezone")
    if not isinstance(source_timezone, str):
        raise ValueError("invalid plan source_timezone")
    get_iana_timezone(source_timezone)
    rows = plan.get("rows")
    if not isinstance(rows, list) or plan.get("count") != len(rows) or not rows:
        raise ValueError("plan row count mismatch")
    pks: set[int] = set()
    external_ids: set[str] = set()
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("invalid plan row")
        pk = row.get("pk")
        external_id = row.get("external_id")
        expected = row.get("expected")
        replacement = row.get("replacement")
        rollback = row.get("rollback")
        if not isinstance(pk, int) or pk <= 0 or pk in pks:
            raise ValueError("duplicate or invalid plan row PK")
        if not isinstance(external_id, str) or not external_id or external_id in external_ids:
            raise ValueError("duplicate or invalid plan external ID")
        if not isinstance(expected, dict) or expected.get("account_id") != account_id:
            raise ValueError("plan row account guard mismatch")
        if not isinstance(replacement, dict) or not isinstance(rollback, dict):
            raise ValueError("invalid plan timestamp mapping")
        for mapping in (expected, replacement, rollback):
            parse_utc_text(mapping["entry_time_utc"])
            parse_utc_text(mapping["exit_time_utc"])
        if rollback.get("entry_time_utc") != expected.get("entry_time_utc") or rollback.get("exit_time_utc") != expected.get("exit_time_utc"):
            raise ValueError("rollback mapping does not match expected old timestamps")
        pks.add(pk)
        external_ids.add(external_id)


def classify_current_rows(plan: Mapping[str, object], current_rows: Iterable[Mapping[str, object]]) -> str:
    """Return ready/already_applied or reject stale, missing, duplicate, or mismatched rows."""
    verify_plan(plan)
    rows = plan["rows"]
    assert isinstance(rows, list)
    expected_by_pk = {int(row["pk"]): row for row in rows}
    current = list(current_rows)
    if len(current) != len(expected_by_pk) or len({int(row["pk"]) for row in current}) != len(current):
        raise ValueError("locked row count/identity mismatch")
    states = set()
    for actual in current:
        pk = int(actual["pk"])
        planned = expected_by_pk.get(pk)
        if planned is None or str(actual["external_id"]) != planned["external_id"] or int(actual["account_id"]) != plan["account_id"]:
            raise ValueError("locked row identity mismatch")
        pair = (utc_text(actual["entry_time"]), utc_text(actual["exit_time"]))  # type: ignore[arg-type]
        old = (planned["expected"]["entry_time_utc"], planned["expected"]["exit_time_utc"])
        new = (planned["replacement"]["entry_time_utc"], planned["replacement"]["exit_time_utc"])
        if pair == old:
            states.add("old")
        elif pair == new:
            states.add("new")
        else:
            raise ValueError(f"stale/concurrent timestamp mismatch for pk {pk}")
    if states == {"new"}:
        return "already_applied"
    if states == {"old"}:
        return "ready"
    raise ValueError("partially applied plan; refusing all updates")
