from __future__ import annotations

from datetime import date
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import pandas as pd
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1.routes_ta import MAX_SESSION_BARS, router
from app.deps import get_current_user, get_db
from app.libs.ta.session_compare import _classify_range_break, build_session_comparison


def second_window_frame(bars: list[tuple[str, float, float, float]]) -> pd.DataFrame:
    return pd.DataFrame(
        {
            "Open": [100.0] * len(bars),
            "High": [bar[1] for bar in bars],
            "Low": [bar[2] for bar in bars],
            "Close": [bar[3] for bar in bars],
        },
        index=pd.to_datetime([bar[0] for bar in bars], utc=True),
    )


def ny_frame(rows: list[tuple[str, float, float, float, float]]) -> pd.DataFrame:
    index = pd.DatetimeIndex([row[0] for row in rows], tz="America/New_York").tz_convert("UTC")
    return pd.DataFrame(
        {
            "Open": [row[1] for row in rows],
            "High": [row[2] for row in rows],
            "Low": [row[3] for row in rows],
            "Close": [row[4] for row in rows],
        },
        index=index,
    )


def route_params(**updates: str) -> dict[str, str]:
    result = {
        "symbol": "ES",
        "timeframe": "5m",
        "start_date": "2026-01-05",
        "end_date": "2026-01-05",
        "first_window_start": "06:00",
        "first_window_end": "07:00",
        "second_window_start": "08:00",
        "second_window_end": "09:00",
    }
    result.update(updates)
    return result


class SessionRangeBreakClassificationTests(unittest.TestCase):
    def classify(self, bars: list[tuple[str, float, float, float]]) -> dict[str, object]:
        return _classify_range_break(
            second_window_frame(bars), reference_high=110.0, reference_low=100.0
        )

    def test_known_fixture_for_every_taxonomy_outcome(self) -> None:
        fixtures = {
            "inside_no_break": [("2026-01-01 00:00", 110, 100, 105)],
            "upper_continuation": [("2026-01-01 00:00", 112, 101, 111)],
            "upper_failed_break": [("2026-01-01 00:00", 112, 101, 110)],
            "lower_continuation": [("2026-01-01 00:00", 109, 98, 99)],
            "lower_failed_break": [("2026-01-01 00:00", 109, 98, 100)],
            "both_lower_then_upper_close_above": [
                ("2026-01-01 00:00", 109, 98, 101),
                ("2026-01-01 00:05", 112, 101, 111),
            ],
            "both_lower_then_upper_close_inside": [
                ("2026-01-01 00:00", 109, 98, 101),
                ("2026-01-01 00:05", 112, 101, 105),
            ],
            "both_lower_then_upper_close_below": [
                ("2026-01-01 00:00", 109, 98, 101),
                ("2026-01-01 00:05", 112, 97, 99),
            ],
            "both_upper_then_lower_close_above": [
                ("2026-01-01 00:00", 112, 101, 111),
                ("2026-01-01 00:05", 109, 98, 111),
            ],
            "both_upper_then_lower_close_inside": [
                ("2026-01-01 00:00", 112, 101, 111),
                ("2026-01-01 00:05", 109, 98, 105),
            ],
            "both_upper_then_lower_close_below": [
                ("2026-01-01 00:00", 112, 101, 111),
                ("2026-01-01 00:05", 109, 98, 99),
            ],
            "both_same_bar_ambiguous_close_above": [
                ("2026-01-01 00:00", 112, 98, 111),
            ],
            "both_same_bar_ambiguous_close_inside": [
                ("2026-01-01 00:00", 112, 98, 105),
            ],
            "both_same_bar_ambiguous_close_below": [
                ("2026-01-01 00:00", 112, 98, 99),
            ],
        }
        for expected, bars in fixtures.items():
            with self.subTest(expected=expected):
                self.assertEqual(self.classify(bars)["classification"], expected)

    def test_equality_is_touch_not_breach_and_boundary_close_is_inside(self) -> None:
        touch = self.classify([("2026-01-01 00:00", 110, 100, 110)])
        self.assertEqual(touch["classification"], "inside_no_break")
        failed = self.classify([("2026-01-01 00:00", 112, 101, 110)])
        self.assertEqual(failed["classification"], "upper_failed_break")
        self.assertEqual(failed["close_location"], "inside")

    def test_same_source_bar_dual_breach_has_no_inferred_order(self) -> None:
        result = self.classify([("2026-01-01 00:00", 112, 98, 105)])
        self.assertEqual(result["breach_order"], "ambiguous_same_bar")

    def test_excursions_are_reference_range_units_and_zero_range_is_unavailable(self) -> None:
        result = self.classify([("2026-01-01 00:00", 115, 95, 105)])
        self.assertEqual(result["upper_excursion_range_units"], 0.5)
        self.assertEqual(result["lower_excursion_range_units"], 0.5)
        zero = _classify_range_break(
            second_window_frame([("2026-01-01 00:00", 101, 99, 100)]),
            reference_high=100,
            reference_low=100,
        )
        self.assertIsNone(zero["upper_excursion_range_units"])
        self.assertIsNone(zero["lower_excursion_range_units"])


class SessionRangeBreakIntegrationTests(unittest.TestCase):
    def test_overlap_is_rejected_before_classification(self) -> None:
        frame = ny_frame(
            [
                ("2026-01-05 06:00", 100, 101, 99, 100),
                ("2026-01-05 10:00", 100, 101, 99, 100),
            ]
        )
        with self.assertRaisesRegex(ValueError, "must start after"):
            build_session_comparison(
                frame,
                start_date=date(2026, 1, 5),
                end_date=date(2026, 1, 5),
                first_window_start="06:00",
                first_window_end="09:00",
                second_window_start="08:00",
                second_window_end="10:00",
            )

    def test_missing_and_unfinished_windows_are_reported_without_calendar_inference(self) -> None:
        frame = ny_frame(
            [
                ("2026-01-05 06:00", 100, 110, 100, 105),
                ("2026-01-05 08:00", 105, 112, 101, 111),
                ("2026-01-05 08:30", 111, 111, 101, 105),
                ("2026-01-06 06:00", 100, 110, 100, 105),
                ("2026-01-06 10:00", 105, 109, 101, 105),
                ("2026-01-07 08:00", 105, 109, 101, 105),
                ("2026-01-07 09:00", 105, 109, 101, 105),
            ]
        )
        result = build_session_comparison(
            frame,
            start_date=date(2026, 1, 5),
            end_date=date(2026, 1, 7),
            first_window_start="06:00",
            first_window_end="07:00",
            second_window_start="08:00",
            second_window_end="09:00",
        )["range_break_taxonomy"]
        self.assertEqual(result["candidate_days"], 3)
        self.assertEqual(result["unfinished_second_window_days"], 1)
        self.assertEqual(result["missing_second_window_days"], 1)
        self.assertEqual(result["missing_first_window_days"], 1)
        self.assertEqual(result["samples"], 0)
        self.assertIn("No exchange calendar", result["definitions"]["availability"])

    def test_cross_midnight_dst_aware_trading_date_is_preserved(self) -> None:
        frame = ny_frame(
            [
                ("2026-03-08 23:00", 100, 110, 100, 105),
                ("2026-03-09 00:00", 105, 109, 101, 105),
                ("2026-03-09 01:00", 105, 112, 101, 111),
                ("2026-03-09 02:00", 111, 113, 102, 112),
            ]
        )
        taxonomy = build_session_comparison(
            frame,
            start_date=date(2026, 3, 9),
            end_date=date(2026, 3, 9),
            first_window_start="23:00",
            first_window_end="00:00",
            second_window_start="01:00",
            second_window_end="02:00",
        )["range_break_taxonomy"]
        self.assertEqual(taxonomy["samples"], 1)
        self.assertEqual(taxonomy["rows"][0]["trading_date"], date(2026, 3, 9))
        self.assertEqual(taxonomy["rows"][0]["classification"], "upper_continuation")


class SessionRouteTests(unittest.TestCase):
    def setUp(self) -> None:
        app = FastAPI()
        app.include_router(router, prefix="/api/v1")
        app.dependency_overrides[get_db] = lambda: None
        self.app = app
        self.client = TestClient(app)

    def tearDown(self) -> None:
        self.client.close()

    def test_route_requires_authentication(self) -> None:
        response = self.client.get("/api/v1/ta/sessions", params=route_params())
        self.assertEqual(response.status_code, 401)

    def test_route_uses_bounded_loader_and_returns_taxonomy_contract(self) -> None:
        self.app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id=1)
        frame = ny_frame(
            [
                ("2026-01-05 06:00", 100, 110, 100, 105),
                ("2026-01-05 07:00", 105, 109, 101, 106),
                ("2026-01-05 08:00", 106, 112, 101, 111),
                ("2026-01-05 09:00", 111, 113, 102, 112),
            ]
        )
        with patch("app.api.v1.routes_ta.get_ohlc_frame", return_value=frame) as loader:
            response = self.client.get("/api/v1/ta/sessions", params=route_params())
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["range_break_taxonomy"]["samples"], 1)
        self.assertEqual(loader.call_args.kwargs["max_rows"], MAX_SESSION_BARS)

    def test_route_validates_dates_and_window_inputs(self) -> None:
        self.app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id=1)
        invalid_params = [
            route_params(start_date="2026-01-06", end_date="2026-01-05"),
            route_params(first_window_start="6am"),
            route_params(first_window_start="17:30"),
            route_params(second_window_end="not-a-time"),
        ]
        frame = ny_frame(
            [
                ("2026-01-05 06:00", 100, 110, 100, 105),
                ("2026-01-05 09:00", 105, 112, 101, 111),
            ]
        )
        for query in invalid_params:
            with self.subTest(query=query):
                with patch("app.api.v1.routes_ta.get_ohlc_frame", return_value=frame):
                    response = self.client.get("/api/v1/ta/sessions", params=query)
                self.assertIn(response.status_code, {400, 422})

    def test_route_rejects_blank_symbol_overlap_and_oversized_results(self) -> None:
        self.app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id=1)
        blank = self.client.get("/api/v1/ta/sessions", params=route_params(symbol=" "))
        self.assertEqual(blank.status_code, 400)
        frame = ny_frame(
            [
                ("2026-01-05 06:00", 100, 110, 100, 105),
                ("2026-01-05 09:00", 105, 112, 101, 111),
            ]
        )
        with patch("app.api.v1.routes_ta.get_ohlc_frame", return_value=frame):
            overlap = self.client.get(
                "/api/v1/ta/sessions",
                params=route_params(second_window_start="07:00"),
            )
        self.assertEqual(overlap.status_code, 400)
        oversized = frame.iloc[[0] * (MAX_SESSION_BARS + 1)]
        with patch("app.api.v1.routes_ta.get_ohlc_frame", return_value=oversized):
            bounded = self.client.get("/api/v1/ta/sessions", params=route_params())
        self.assertEqual(bounded.status_code, 422)


if __name__ == "__main__":
    unittest.main()
