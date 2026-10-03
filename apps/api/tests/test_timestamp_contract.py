import os
import time
import unittest
from datetime import datetime, timedelta, timezone

import pandas as pd

from app.libs.helpers.ohlc import _normalize_ohlc_chunk
from app.libs.helpers.timestamps import (
    as_utc_datetime,
    ohlc_query_window,
    parse_ohlc_timestamp,
)


UTC = timezone.utc


class TimestampContractTests(unittest.TestCase):
    def test_raw_short_ohlc_headers_map_to_canonical_stored_columns(self):
        seconds = int(datetime(2026, 2, 24, 10, 3, 14, tzinfo=UTC).timestamp())
        raw = pd.DataFrame([{
            "unix timestamp": seconds,
            "o": 100, "h": 102, "l": 99, "c": 101, "vol": 250,
            "delta open": -4, "delta high": 12, "delta low": -9, "delta close": 7,
            "open interest": 1_250,
        }])

        normalized = _normalize_ohlc_chunk(raw)

        self.assertEqual(
            list(normalized.columns),
            ["timestamp", "open", "high", "low", "close", "volume", "vol_delta_open", "vol_delta_high", "vol_delta_low", "vol_delta_close", "open_interest"],
        )
        self.assertEqual(normalized.at[0, "timestamp"], datetime(2026, 2, 24, 10, 3, 14, tzinfo=UTC))

    def test_raw_alias_collision_is_rejected_instead_of_choosing_one(self):
        raw = pd.DataFrame([[1_772_010_194, 1_772_010_194_000, 1, 2, .5, 1.5]], columns=["timestamp", "unix timestamp", "o", "h", "l", "c"])
        with self.assertRaisesRegex(ValueError, "duplicate mapped columns: timestamp"):
            _normalize_ohlc_chunk(raw)

    def test_unix_seconds_and_milliseconds_are_the_same_instant(self):
        expected = datetime(2026, 2, 24, 10, 3, 14, tzinfo=UTC)
        seconds = int(expected.timestamp())

        self.assertEqual(parse_ohlc_timestamp(seconds), expected)
        self.assertEqual(parse_ohlc_timestamp(seconds * 1000), expected)

    def test_z_and_offset_iso_values_are_normalized_to_utc(self):
        expected = datetime(2026, 2, 24, 10, 3, 14, tzinfo=UTC)

        self.assertEqual(parse_ohlc_timestamp("2026-02-24T10:03:14Z"), expected)
        self.assertEqual(
            parse_ohlc_timestamp("2026-02-24T11:03:14+01:00"),
            expected,
        )

    def test_naive_and_invalid_values_are_rejected_without_epoch_fallback(self):
        for value in ("2026-02-24T10:03:14", "not-a-date", "", float("nan")):
            with self.subTest(value=value):
                with self.assertRaises(ValueError):
                    parse_ohlc_timestamp(value)

    def test_database_naive_values_follow_utc_storage_contract_in_any_host_tz(self):
        naive = datetime(2026, 3, 8, 7, 30)
        original_tz = os.environ.get("TZ")
        try:
            for zone in ("America/New_York", "Europe/Rome"):
                with self.subTest(zone=zone):
                    os.environ["TZ"] = zone
                    if hasattr(time, "tzset"):
                        time.tzset()
                    self.assertEqual(
                        as_utc_datetime(naive),
                        datetime(2026, 3, 8, 7, 30, tzinfo=UTC),
                    )
        finally:
            if original_tz is None:
                os.environ.pop("TZ", None)
            else:
                os.environ["TZ"] = original_tz
            if hasattr(time, "tzset"):
                time.tzset()

    def test_query_window_uses_exact_trade_instants_across_date_boundaries(self):
        entry = datetime(2026, 2, 28, 23, 59, 59, tzinfo=UTC)
        exit = datetime(2026, 3, 1, 0, 0, 1, tzinfo=UTC)

        start, end = ohlc_query_window(int(entry.timestamp()), int(exit.timestamp()))

        self.assertEqual(start, entry - timedelta(weeks=8))
        self.assertEqual(end, exit + timedelta(days=1))

    def test_query_window_rejects_reversed_trade(self):
        with self.assertRaisesRegex(ValueError, "exit_time"):
            ohlc_query_window(20, 10)


if __name__ == "__main__":
    unittest.main()
