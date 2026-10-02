import unittest
from datetime import datetime, timezone

from app.tools.trade_timestamp_repair import build_plan, classify_current_rows, repair_instant

UTC = timezone.utc


def row(external_id="A", account_id=7, pk=1, entry=datetime(2026, 1, 29, 11, 32, tzinfo=UTC), exit=datetime(2026, 1, 29, 12, 0, tzinfo=UTC)):
    return {"pk": pk, "external_id": external_id, "account_id": account_id, "entry_time": entry, "exit_time": exit}


class TradeTimestampRepairTests(unittest.TestCase):
    def test_new_york_historical_offsets_not_global_shift(self):
        self.assertEqual(repair_instant(datetime(2026, 1, 29, 11, 32, tzinfo=UTC), "America/New_York"), datetime(2026, 1, 29, 16, 32, tzinfo=UTC))
        self.assertEqual(repair_instant(datetime(2026, 7, 29, 11, 32, tzinfo=UTC), "America/New_York"), datetime(2026, 7, 29, 15, 32, tzinfo=UTC))

    def test_chicago_and_utc_are_source_zone_specific(self):
        value = datetime(2026, 1, 29, 11, 32, tzinfo=UTC)
        self.assertEqual(repair_instant(value, "America/Chicago"), datetime(2026, 1, 29, 17, 32, tzinfo=UTC))
        self.assertEqual(repair_instant(value, "UTC"), value)

    def test_dst_transition_rejected(self):
        with self.assertRaisesRegex(ValueError, "ambiguous"):
            repair_instant(datetime(2026, 11, 1, 1, 30, tzinfo=UTC), "America/New_York")
        with self.assertRaisesRegex(ValueError, "does not exist"):
            repair_instant(datetime(2026, 3, 8, 2, 30, tzinfo=UTC), "America/New_York")

    def test_missing_duplicate_allowlist_duplicate_rows_and_cross_account_rejected(self):
        with self.assertRaisesRegex(ValueError, "missing"):
            build_plan(account_id=7, source_timezone="UTC", external_ids=["A", "B"], rows=[row()])
        with self.assertRaisesRegex(ValueError, "duplicate allowlisted"):
            build_plan(account_id=7, source_timezone="UTC", external_ids=["A", "A"], rows=[row()])
        with self.assertRaisesRegex(ValueError, "duplicate database"):
            build_plan(account_id=7, source_timezone="UTC", external_ids=["A"], rows=[row(), row(pk=2)])
        with self.assertRaisesRegex(ValueError, "cross-account"):
            build_plan(account_id=7, source_timezone="UTC", external_ids=["A"], rows=[row(account_id=8)])
        with self.assertRaisesRegex(ValueError, "unexpected external ID"):
            build_plan(account_id=7, source_timezone="UTC", external_ids=["A"], rows=[row("B")])

    def test_checksum_is_deterministic_across_input_order(self):
        rows = [row("B", pk=2), row("A", pk=1)]
        first = build_plan(account_id=7, source_timezone="America/New_York", external_ids=["A", "B"], rows=rows)
        second = build_plan(account_id=7, source_timezone="America/New_York", external_ids=["B", "A"], rows=reversed(rows))
        self.assertEqual(first, second)

    def test_stale_concurrency_guard_and_idempotency_detection(self):
        plan = build_plan(account_id=7, source_timezone="America/New_York", external_ids=["A"], rows=[row()])
        self.assertEqual(classify_current_rows(plan, [row()]), "ready")
        with self.assertRaisesRegex(ValueError, "stale/concurrent"):
            classify_current_rows(plan, [row(entry=datetime(2026, 1, 29, 11, 33, tzinfo=UTC))])
        planned = plan["rows"][0]
        applied = row(entry=datetime.fromisoformat(planned["replacement"]["entry_time_utc"].replace("Z", "+00:00")), exit=datetime.fromisoformat(planned["replacement"]["exit_time_utc"].replace("Z", "+00:00")))
        self.assertEqual(classify_current_rows(plan, [applied]), "already_applied")


if __name__ == "__main__":
    unittest.main()
