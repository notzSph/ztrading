"""Keep COT data current after the CFTC's Friday 3:30pm ET release."""
from __future__ import annotations

import logging
import time
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from app.core.db import SessionLocal
from app.libs.cot import earliest_cot_report_date, latest_cot_report_date, sync_cot_reports

logger = logging.getLogger("cot-sync")


def run() -> None:
    last_run_date = None
    while True:
        now = datetime.now(ZoneInfo("America/New_York"))
        # Backfill once on startup. Thereafter, refresh every Friday after the
        # official 3:30pm ET release, with a five-minute safety margin.
        due = last_run_date is None or (
            now.weekday() == 4 and (now.hour, now.minute) >= (15, 35) and last_run_date != now.date()
        )
        if due:
            try:
                with SessionLocal() as db:
                    latest = latest_cot_report_date(db)
                    earliest = earliest_cot_report_date(db)
                    history_start = now.date() - timedelta(days=10 * 365 + 7)
                    # Backfill ten years on first boot and upgrade older five-year
                    # datasets automatically. Once complete, refresh the trailing
                    # two weeks for delayed or corrected CFTC publications.
                    count = sync_cot_reports(
                        db,
                        start_date=(
                            history_start
                            if earliest is None or earliest > history_start
                            else latest - timedelta(days=14)
                        ),
                    )
                last_run_date = now.date()
                logger.info("Synced %s COT observations", count)
            except Exception:
                logger.exception("COT sync failed; will retry")
        time.sleep(60)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    run()
