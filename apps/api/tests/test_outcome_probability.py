from datetime import timedelta
import unittest
from unittest.mock import patch

import numpy as np
import pandas as pd

from app.jobs.model_jobs import cache_key
from app.libs.outcome_probability import FEATURE_COLUMNS, build_outcome_frame, run_outcome_probability
from app.libs.statistical_models import run_model
from app.schemas.statistical_model import ModelJobCreate


def probability_frame(count: int = 1_000, seed: int = 17) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    index = pd.date_range("2026-01-01T00:00:00Z", periods=count, freq="1h")
    innovations = rng.normal(0, .0025, count)
    innovations += .0012 * np.sin(np.arange(count) / 13)
    close = 100 * np.exp(np.cumsum(innovations))
    open_ = close * np.exp(rng.normal(0, .0004, count))
    spread = close * (.0015 + rng.random(count) * .001)
    high = np.maximum(open_, close) + spread
    low = np.minimum(open_, close) - spread
    return pd.DataFrame({"Open": open_, "High": high, "Low": low, "Close": close}, index=index)


def config(**overrides):
    return {
        "horizon": 6,
        "sigma_window": 48,
        "threshold_sigma": .25,
        "outer_folds": 3,
        "calibration_fraction": .2,
        "seed": 42,
        **overrides,
    }


class OutcomeFrameTests(unittest.TestCase):
    def test_alignment_unknown_tail_gaps_and_future_invariance(self):
        data = probability_frame(300)
        examples, contract = build_outcome_frame(data, timeframe="1h", horizon=6, sigma_window=20, threshold_sigma=.5)
        first = examples.iloc[0]
        origin = int(first["origin_position"])
        endpoint = int(first["label_position"])
        self.assertEqual(endpoint, origin + 5)
        self.assertEqual(first["label_endpoint"], data.index[endpoint])
        self.assertAlmostEqual(first["forward_log_return"], np.log(data.Close.iloc[endpoint] / data.Close.iloc[origin - 1]))
        self.assertEqual(contract["exclusions"]["unknown_tail_rows"], 5)
        changed = data.copy()
        changed_from = 220
        changed.iloc[changed_from:, changed.columns.get_loc("Close")] *= 1.4
        changed.iloc[changed_from:, changed.columns.get_loc("Open")] *= 1.4
        changed.iloc[changed_from:, changed.columns.get_loc("High")] *= 1.4
        changed.iloc[changed_from:, changed.columns.get_loc("Low")] *= 1.4
        perturbed, _ = build_outcome_frame(changed, timeframe="1h", horizon=6, sigma_window=20, threshold_sigma=.5)
        cutoff = data.index[changed_from - 6]
        pd.testing.assert_frame_equal(examples.loc[:cutoff], perturbed.loc[:cutoff])
        with_gap = data.drop(data.index[150])
        _, gap_contract = build_outcome_frame(with_gap, timeframe="1h", horizon=6, sigma_window=20, threshold_sigma=.5)
        self.assertGreater(gap_contract["exclusions"]["cadence_gap_rows"], 0)

    def test_zero_volatility_is_excluded_not_labeled(self):
        index = pd.date_range("2026-01-01T00:00:00Z", periods=100, freq="1h")
        data = pd.DataFrame({"Open": 100.0, "High": 100.0, "Low": 100.0, "Close": 100.0}, index=index)
        examples, contract = build_outcome_frame(data, timeframe="1h", horizon=3, sigma_window=20, threshold_sigma=.5)
        self.assertTrue(examples.empty)
        self.assertGreater(contract["exclusions"]["zero_volatility_rows"], 0)


class OutcomeProbabilityFitTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = probability_frame()
        cls.result = run_outcome_probability(
            cls.data,
            timeframe="1h",
            as_of=cls.data.index[-1].to_pydatetime() + timedelta(hours=1),
            config=config(),
        )

    def test_real_fit_uses_common_outer_rows_and_bounded_probabilities(self):
        result = self.result
        self.assertEqual(result["model"], "outcome_probability")
        self.assertTrue(result["samples"]["test_rows_identical_for_both_models"])
        folds = result["evaluation"]["folds"]
        self.assertEqual(len(folds), 6)
        for fold_number in range(1, 4):
            pair = [row for row in folds if row["fold"] == fold_number]
            self.assertEqual(len(pair), 2)
            self.assertEqual(pair[0]["test_timestamp_hash"], pair[1]["test_timestamp_hash"])
            self.assertEqual(pair[0]["frequency_baseline_metrics"], pair[1]["frequency_baseline_metrics"])
        for row in result["evaluation"]["prediction_rows"]:
            for key in ("frequency_baseline_probability", "logistic_regression_probability", "hist_gradient_boosting_probability"):
                self.assertTrue(np.isfinite(row[key]))
                self.assertGreaterEqual(row[key], 0)
                self.assertLessEqual(row[key], 1)

    def test_train_calibration_test_purges_and_train_only_feature_handling(self):
        for row in self.result["evaluation"]["folds"]:
            self.assertLess(pd.Timestamp(row["train_last_label_endpoint"]), pd.Timestamp(row["calibration_first_prediction"]))
            self.assertLess(pd.Timestamp(row["calibration_last_label_endpoint"]), pd.Timestamp(row["test_first_prediction"]))
            self.assertGreaterEqual(row["inner_purged_rows"], 0)
            self.assertGreaterEqual(row["outer_purged_rows"], 0)
            self.assertEqual(row["active_features"] + len(row["constant_features_dropped"]), len(FEATURE_COLUMNS))
        self.assertFalse(self.result["metadata"]["hist_gradient_boosting_early_stopping"])
        self.assertIn("no outer-test tuning", self.result["metadata"]["hyperparameter_policy"])

    def test_future_perturbation_cannot_change_earlier_outer_fold_predictions(self):
        changed = self.data.copy()
        changed.iloc[-100:, changed.columns.get_loc("Close")] *= 1.25
        changed.iloc[-100:, changed.columns.get_loc("Open")] *= 1.25
        changed.iloc[-100:, changed.columns.get_loc("High")] *= 1.25
        changed.iloc[-100:, changed.columns.get_loc("Low")] *= 1.25
        perturbed = run_outcome_probability(
            changed,
            timeframe="1h",
            as_of=changed.index[-1].to_pydatetime() + timedelta(hours=1),
            config=config(),
        )
        original_first = [row for row in self.result["evaluation"]["prediction_rows"] if row["fold"] == 1]
        perturbed_first = [row for row in perturbed["evaluation"]["prediction_rows"] if row["fold"] == 1]
        self.assertEqual(original_first, perturbed_first)

    def test_metrics_reliability_counts_and_reproducibility(self):
        for row in self.result["evaluation"]["comparison"]:
            self.assertTrue(np.isfinite(row["brier"]))
            self.assertTrue(np.isfinite(row["log_loss"]))
            self.assertIn(row["roc_auc_status"], {"defined", "undefined_single_class_test_rows"})
        expected = self.result["samples"]["common_test_rows"]
        for rows in self.result["evaluation"]["reliability_bins"].values():
            self.assertEqual(len(rows), 10)
            self.assertEqual(sum(row["count"] for row in rows), expected)
        repeated = run_model(
            "outcome_probability",
            self.data,
            timeframe="1h",
            as_of=self.data.index[-1].to_pydatetime() + timedelta(hours=1),
            config=config(),
        )
        self.assertEqual(self.result["evaluation"]["comparison"], repeated["evaluation"]["comparison"])

    def test_insufficient_calibration_is_explicitly_uncalibrated(self):
        data = probability_frame(650, seed=33)
        with patch("app.libs.outcome_probability.np.bincount", return_value=np.array([59, 0])):
            result = run_outcome_probability(
                data,
                timeframe="1h",
                as_of=data.index[-1].to_pydatetime() + timedelta(hours=1),
                config=config(outer_folds=2, calibration_fraction=.15),
            )
        self.assertTrue(all(row["calibration_status"].startswith("uncalibrated_insufficient") for row in result["evaluation"]["folds"]))

    def test_single_class_target_fails_explicitly(self):
        index = pd.date_range("2026-01-01T00:00:00Z", periods=700, freq="1h")
        returns = np.where(np.arange(700) % 2 == 0, .001, -.001)
        close = 100 * np.exp(np.cumsum(returns))
        data = pd.DataFrame({"Open": close, "High": close * 1.001, "Low": close * .999, "Close": close}, index=index)
        with self.assertRaisesRegex(ValueError, "single class"):
            run_outcome_probability(
                data,
                timeframe="1h",
                as_of=data.index[-1].to_pydatetime() + timedelta(hours=1),
                config=config(horizon=1, threshold_sigma=3),
            )


class OutcomeProbabilityContractTests(unittest.TestCase):
    def test_schema_is_strict_and_cache_covers_every_parameter(self):
        base = {
            "model": "outcome_probability",
            "symbol": "ES",
            "timeframe": "1h",
            "start": "2026-01-01T00:00:00Z",
            "end": "2026-02-01T00:00:00Z",
            "as_of": "2026-02-01T00:00:00Z",
            "timestamp_semantics": "bar_open",
            "config": config(),
        }
        parsed = ModelJobCreate.model_validate(base)
        self.assertEqual(parsed.model, "outcome_probability")
        bad = {**base, "config": {**base["config"], "unknown": True}}
        with self.assertRaises(ValueError):
            ModelJobCreate.model_validate(bad)
        data = probability_frame(100)
        as_of = data.index[-1].to_pydatetime() + timedelta(hours=1)
        first, manifest = cache_key(owner_id=1, model="outcome_probability", frame=data, timeframe="1h", as_of=as_of, config=config())
        self.assertEqual(manifest["config"], config())
        for key, value in (("horizon", 7), ("sigma_window", 30), ("threshold_sigma", .6), ("outer_folds", 2), ("calibration_fraction", .25), ("seed", 9)):
            changed = {**config(), key: value}
            self.assertNotEqual(first, cache_key(owner_id=1, model="outcome_probability", frame=data, timeframe="1h", as_of=as_of, config=changed)[0])


if __name__ == "__main__":
    unittest.main()
