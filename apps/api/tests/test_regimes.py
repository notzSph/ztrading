from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import numpy as np
import pandas as pd
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1.routes_regimes import router
from app.deps import get_current_user, get_db
from app.libs.regimes import (
    baseline_predictions,
    build_regime_analysis,
    calibration_labels,
    completed_ohlc,
    deterministic_states,
    forward_returns,
    guard_model_sample,
    lagged_features,
    purged_walk_forward,
    quality_report,
    timeframe_delta,
)

UTC = timezone.utc


def frame(count=180, freq="1h"):
    index = pd.date_range("2026-01-05T00:00:00Z", periods=count, freq=freq)
    close = 100 + np.cumsum(np.sin(np.arange(count) / 5) * .2 + .05)
    return pd.DataFrame(
        {"Open": close - .1, "High": close + .4, "Low": close - .5, "Close": close},
        index=index,
    )


def params(**updates):
    result = {
        "symbol": "ES",
        "timeframe": "1h",
        "start": "2026-01-05T00:00:00Z",
        "end": "2026-01-12T23:00:00Z",
        "as_of": "2026-01-13T00:00:00Z",
        "volatility_window": 5,
        "timestamp_semantics": "bar_open",
        "horizons": "1,5",
    }
    result.update(updates)
    return result


class RegimeFoundationTests(unittest.TestCase):
    def test_completed_bar_contract_and_timezone_requirement(self):
        data = frame(4)
        cutoff = data.index[2].to_pydatetime() + timedelta(minutes=30)
        result = completed_ohlc(data, "1h", cutoff)
        self.assertEqual(list(result.index), list(data.index[:2]))
        with self.assertRaisesRegex(ValueError, "timezone"):
            completed_ohlc(data, "1h", datetime(2026, 1, 1))
        naive = data.copy()
        naive.index = naive.index.tz_localize(None)
        with self.assertRaisesRegex(ValueError, "timestamps must include a timezone"):
            completed_ohlc(naive, "1h", cutoff)
        self.assertEqual(timeframe_delta("5m"), timedelta(minutes=5))

    def test_quality_distinguishes_corruption_from_market_closures(self):
        data = frame(5).iloc[[0, 1, 3, 4]].copy()
        report = quality_report(data, "1h")
        self.assertEqual(report["missing_expected_bars"], 1)
        weekend = pd.concat(
            [data.iloc[:1], data.iloc[:1].set_axis(pd.DatetimeIndex(["2026-01-12T00:00:00Z"]))]
        )
        self.assertEqual(quality_report(weekend, "1h")["missing_expected_bars"], 0)
        bad = pd.concat([data, data.iloc[-1:]])
        bad.iloc[0, bad.columns.get_loc("High")] = bad.iloc[0]["Low"] - 1
        bad.iloc[1, bad.columns.get_loc("Close")] = np.inf
        report = quality_report(bad, "1h")
        self.assertEqual(report["duplicate_rows"], 2)
        self.assertEqual(report["invalid_ohlc_rows"], 1)
        self.assertEqual(report["nonfinite_rows"], 1)

    def test_features_and_calibration_ignore_future_perturbations(self):
        data = frame()
        features = lagged_features(data, 5)
        changed = data.copy()
        changed.iloc[130:, :] *= 3
        changed_features = lagged_features(changed, 5)
        pd.testing.assert_frame_equal(features.iloc[:130], changed_features.iloc[:130])
        labels, thresholds = calibration_labels(features["volatility"], 108)
        changed_labels, changed_thresholds = calibration_labels(changed_features["volatility"], 108)
        self.assertEqual(thresholds, changed_thresholds)
        pd.testing.assert_series_equal(labels.iloc[:130], changed_labels.iloc[:130])
        states, state_thresholds = deterministic_states(features, 108)
        changed_states, changed_state_thresholds = deterministic_states(changed_features, 108)
        self.assertEqual(state_thresholds, changed_state_thresholds)
        pd.testing.assert_series_equal(states.iloc[:130], changed_states.iloc[:130])

    def test_analysis_fit_and_historical_states_ignore_future_perturbations(self):
        data = frame()
        changed = data.copy()
        changed.iloc[130:, :] *= 3
        kwargs = dict(
            timeframe="1h",
            as_of=data.index[-1].to_pydatetime() + timedelta(hours=1),
            calibration_fraction=.6,
            volatility_window=5,
            horizons=[1, 5],
        )
        original = build_regime_analysis(data, **kwargs)
        perturbed = build_regime_analysis(changed, **kwargs)
        self.assertEqual(original["fit"], perturbed["fit"])
        predictive_fields = (
            "state", "return_lag1", "range_lag1", "body_lag1",
            "volatility", "trend_efficiency",
        )
        for original_row, perturbed_row in zip(original["rows"][:130], perturbed["rows"][:130]):
            self.assertEqual(
                {key: original_row[key] for key in predictive_fields},
                {key: perturbed_row[key] for key in predictive_fields},
            )

    def test_forward_boundaries_and_constant_degenerate_series_are_deterministic(self):
        outcomes = forward_returns(frame(8)["Close"], [1, 3])
        self.assertTrue(outcomes["forward_return_1"].head(1).isna().all())
        self.assertFalse(outcomes["forward_return_1"].tail(1).isna().any())
        self.assertTrue(outcomes["forward_return_3"].tail(2).isna().all())
        self.assertTrue(outcomes["forward_return_3"].head(1).isna().all())
        volatility = pd.Series([0.0] * 10)
        first, thresholds = calibration_labels(volatility, 5)
        second, _ = calibration_labels(volatility, 5)
        self.assertEqual(thresholds, {"low": 0.0, "high": 0.0})
        self.assertTrue((first == "low").all())
        pd.testing.assert_series_equal(first, second)
        with self.assertRaisesRegex(ValueError, "no finite"):
            calibration_labels(pd.Series([np.nan] * 5), 3)

    def test_constant_and_sparse_analysis_guards(self):
        data = frame()
        data.loc[:, ["Open", "High", "Low", "Close"]] = 100.0
        first = build_regime_analysis(
            data,
            timeframe="1h",
            as_of=data.index[-1].to_pydatetime() + timedelta(hours=1),
            calibration_fraction=.6,
            volatility_window=5,
            horizons=[1, 5],
        )
        second = build_regime_analysis(
            data,
            timeframe="1h",
            as_of=data.index[-1].to_pydatetime() + timedelta(hours=1),
            calibration_fraction=.6,
            volatility_window=5,
            horizons=[1, 5],
        )
        self.assertEqual(first, second)
        self.assertEqual(first["fit"]["thresholds"]["volatility_low"], 0.0)
        with self.assertRaisesRegex(ValueError, "valid completed bars"):
            build_regime_analysis(
                data.iloc[:20],
                timeframe="1h",
                as_of=data.index[19].to_pydatetime() + timedelta(hours=1),
                calibration_fraction=.6,
                volatility_window=5,
                horizons=[1],
            )

    def test_walk_forward_is_chronological_and_horizon_purged(self):
        splits = purged_walk_forward(100, min_train=40, test_size=10, horizon=5)
        self.assertTrue(splits)
        for split in splits:
            self.assertEqual(split.train_start, 0)
            self.assertEqual(split.train_end + 5, split.test_start)
            self.assertLessEqual(split.train_end, split.test_start)
            self.assertLess(split.test_start, split.test_end)
            self.assertLessEqual(split.test_end, 100)

    def test_baselines_and_future_model_guards(self):
        predictions = baseline_predictions(pd.Series([1.0, 3.0]), pd.Series([9.0, 8.0]))
        self.assertEqual(predictions, {"naive_zero": [0.0, 0.0], "train_mean": [2.0, 2.0]})
        guard_model_sample("hmm", 500, states=3)
        guard_model_sample("arima", 200, ar_order=1, ma_order=1)
        with self.assertRaises(ValueError):
            guard_model_sample("hmm", 12, states=3)
        with self.assertRaises(ValueError):
            guard_model_sample("arima", 20, ar_order=10, ma_order=11)

    def test_analysis_excludes_duplicate_and_invalid_rows_deterministically(self):
        data = frame(120)
        duplicate = pd.concat([data, data.iloc[-1:]])
        duplicate.iloc[0, duplicate.columns.get_loc("High")] = -1
        kwargs = dict(
            timeframe="1h",
            as_of=data.index[-1].to_pydatetime() + timedelta(hours=1),
            calibration_fraction=.6,
            volatility_window=5,
            horizons=[1],
        )
        first = build_regime_analysis(duplicate, **kwargs)
        second = build_regime_analysis(duplicate, **kwargs)
        self.assertEqual(first, second)
        self.assertEqual(first["quality"]["duplicate_rows"], 2)
        self.assertEqual(first["quality"]["invalid_ohlc_rows"], 1)
        self.assertEqual(first["counts"]["excluded_quality"], 2)
        self.assertEqual(first["counts"]["modelled"], 119)

    def test_metadata_unknown_horizons_states_and_descriptive_semantics(self):
        data = frame()
        result = build_regime_analysis(
            data,
            timeframe="1h",
            as_of=data.index[-1].to_pydatetime() + timedelta(hours=1),
            calibration_fraction=.6,
            volatility_window=5,
            horizons=[1, 5],
        )
        self.assertEqual(result["fit"]["calibration_count"], 108)
        self.assertEqual(result["evaluation"]["count"], 72)
        self.assertEqual(result["evaluation"]["baselines"]["train_count"], 106)
        self.assertEqual(result["evaluation"]["baselines"]["purged_bars"], 1)
        self.assertEqual(set(result["evaluation"]["baselines"]["mae"]), {"naive_zero", "train_mean"})
        self.assertIsNotNone(result["rows"][-1]["forward_return_1"])
        self.assertIsNone(result["rows"][-1]["forward_return_5"])
        self.assertIsNotNone(result["rows"][-5]["forward_return_5"])
        self.assertTrue(result["semantics"]["forward_returns"].startswith("prior-close"))
        self.assertEqual(result["rows"][0]["phase"], "calibration_ex_post")
        self.assertEqual(result["rows"][-1]["phase"], "evaluation")
        self.assertTrue(result["semantics"]["summaries"].startswith("descriptive"))
        self.assertTrue(result["statistics"]["conditional_forward_returns"])
        expected_states = {
            "low_vol_range", "low_vol_trend", "normal_vol_range",
            "normal_vol_trend", "high_vol_range", "high_vol_trend",
        }
        self.assertEqual(set(result["statistics"]["occupancy"]), expected_states)
        self.assertAlmostEqual(sum(result["statistics"]["occupancy"].values()), 1.0)
        for split in result["evaluation"]["purged_walk_forward_splits"]:
            self.assertLessEqual(
                split["train_end_exclusive"] + split["purge_bars"],
                split["test_start"],
            )


class RegimeRouteTests(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(router, prefix="/api/v1")
        app.dependency_overrides[get_db] = lambda: None
        self.app = app
        self.client = TestClient(app)

    def tearDown(self):
        self.client.close()

    def test_route_requires_authentication(self):
        response = self.client.get("/api/v1/ta/regimes/explorer", params=params())
        self.assertEqual(response.status_code, 401)

    def test_route_is_authenticated_uses_loader_and_returns_contract(self):
        self.app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id=1)
        with patch("app.api.v1.routes_regimes.get_ohlc_frame", return_value=frame()) as loader:
            response = self.client.get("/api/v1/ta/regimes/explorer", params=params())
        self.assertEqual(response.status_code, 200, response.text)
        payload = response.json()
        self.assertEqual(payload["contract"]["timestamp_semantics"], "bar_open")
        self.assertEqual(payload["counts"]["completed"], 180)
        loader.assert_called_once()

    def test_route_enforces_hard_bounds_before_or_during_analysis(self):
        updates_list = [
            {"start": "2025-01-01T00:00:00Z"},
            {"start": "2026-01-05T00:00:00"},
            {"horizons": "0"},
            {"timestamp_semantics": "bar_close"},
            {"timeframe": "1s"},
            {"as_of": "2026-01-01T00:00:00Z"},
            {"horizons": "1,2,3,4,5,6,7,8,9"},
            {"volatility_window": 253},
        ]
        self.app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id=1)
        for updates in updates_list:
            with self.subTest(updates=updates):
                with patch("app.api.v1.routes_regimes.get_ohlc_frame", return_value=frame()):
                    response = self.client.get(
                        "/api/v1/ta/regimes/explorer", params=params(**updates)
                    )
                self.assertEqual(response.status_code, 422, response.text)


if __name__ == "__main__":
    unittest.main()
