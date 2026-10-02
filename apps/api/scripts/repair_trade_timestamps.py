#!/usr/bin/env python3
"""Preview or explicitly apply an allowlisted trade timestamp repair plan."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

API_ROOT = Path(__file__).resolve().parents[1]
if str(API_ROOT) not in sys.path:
    sys.path.insert(0, str(API_ROOT))

from app.tools.trade_timestamp_repair import build_plan, classify_current_rows, parse_utc_text, verify_plan


def read_ids(path: Path) -> list[str]:
    value = json.loads(path.read_text())
    if not isinstance(value, list):
        raise ValueError("allowlist file must be a JSON array of external trade-ID strings")
    return value


def session_factory():
    from app.core.db import SessionLocal
    return SessionLocal


def fetch_rows(session, account_id: int, external_ids: list[str], *, lock: bool = False):
    from sqlalchemy import select
    from app.models.trade import Trade

    statement = select(Trade.pk, Trade.id, Trade.account_id, Trade.entry_time, Trade.exit_time).where(
        Trade.account_id == account_id, Trade.id.in_(external_ids)
    )
    if lock:
        statement = statement.with_for_update()
    result = session.execute(statement).all()
    return [{"pk": row.pk, "external_id": row.id, "account_id": row.account_id,
             "entry_time": row.entry_time, "exit_time": row.exit_time} for row in result]


def preview(args) -> int:
    external_ids = read_ids(args.external_ids_file)
    with session_factory()() as session:
        rows = fetch_rows(session, args.account_id, external_ids)
        found = {row["external_id"] for row in rows}
        missing = set(external_ids) - found
        if missing:
            from sqlalchemy import or_, select
            from app.models.trade import Trade
            cross_account = session.execute(
                select(Trade.id).where(
                    Trade.id.in_(missing),
                    or_(Trade.account_id != args.account_id, Trade.account_id.is_(None)),
                )
            ).scalars().all()
            if cross_account:
                raise ValueError(f"cross-account rows found for missing external IDs: {sorted(set(cross_account))}")
    plan = build_plan(account_id=args.account_id, source_timezone=args.source_timezone,
                      external_ids=external_ids, rows=rows)
    rendered = json.dumps(plan, indent=2, sort_keys=True) + "\n"
    args.plan_output.write_text(rendered)
    sys.stdout.write(rendered)
    return 0


def apply(args) -> int:
    plan = json.loads(args.plan.read_text())
    verify_plan(plan)
    if args.confirm_checksum != plan["checksum"]:
        raise ValueError("confirmation checksum does not exactly match saved plan")
    account_id = int(plan["account_id"])
    external_ids = [row["external_id"] for row in plan["rows"]]
    SessionLocal = session_factory()
    with SessionLocal() as session:
        with session.begin():
            current = fetch_rows(session, account_id, external_ids, lock=True)
            state = classify_current_rows(plan, current)
            if state == "already_applied":
                raise ValueError("plan is already applied; no rows changed")
            from sqlalchemy import update
            from app.models.trade import Trade
            updated = 0
            for row in plan["rows"]:
                result = session.execute(
                    update(Trade).where(
                        Trade.pk == row["pk"], Trade.account_id == account_id, Trade.id == row["external_id"],
                        Trade.entry_time == parse_utc_text(row["expected"]["entry_time_utc"]),
                        Trade.exit_time == parse_utc_text(row["expected"]["exit_time_utc"]),
                    ).values(entry_time=parse_utc_text(row["replacement"]["entry_time_utc"]),
                             exit_time=parse_utc_text(row["replacement"]["exit_time_utc"]))
                )
                updated += result.rowcount
            if updated != plan["count"]:
                raise ValueError(f"updated row count {updated} does not match plan count {plan['count']}")
    print(json.dumps({"status": "applied", "count": plan["count"], "checksum": plan["checksum"]}, sort_keys=True))
    return 0


def parser() -> argparse.ArgumentParser:
    result = argparse.ArgumentParser(description=__doc__)
    sub = result.add_subparsers(dest="command", required=True)
    dry = sub.add_parser("preview", help="read only; save and print a deterministic plan")
    dry.add_argument("--account-id", required=True, type=int)
    dry.add_argument("--source-timezone", required=True)
    dry.add_argument("--external-ids-file", required=True, type=Path)
    dry.add_argument("--plan-output", required=True, type=Path)
    dry.set_defaults(func=preview)
    write = sub.add_parser("apply-saved-plan", help="dangerous: apply one checksummed saved plan")
    write.add_argument("--plan", required=True, type=Path)
    write.add_argument("--confirm-checksum", required=True)
    write.add_argument("--i-understand-this-writes-the-database", action="store_true", required=True)
    write.set_defaults(func=apply)
    return result


def main() -> int:
    args = parser().parse_args()
    try:
        return args.func(args)
    except Exception as exc:
        print(f"refused: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
