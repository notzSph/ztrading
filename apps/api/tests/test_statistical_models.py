from datetime import datetime, timedelta, timezone
import importlib.util
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import numpy as np
import pandas as pd
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1.routes_models import router
from app.deps import get_current_user, get_db
from app.jobs.model_jobs import Job, MAX_ACTIVE_JOBS, MAX_ACTIVE_JOBS_PER_OWNER, ModelJobManager, cache_key
from app.libs.statistical_models import (
    _forward_filter,
    _hmm_features,
    _normalized_ar_config,
    prepare_model_frame,
    run_arima,
    run_hmm,
    run_model,
)
from app.schemas.statistical_model import ModelJobCreate

UTC = timezone.utc


def frame(count=700):
    index = pd.date_range("2026-01-01T00:00:00Z", periods=count, freq="1h")
    close = 100 + np.cumsum(.02 + np.sin(np.arange(count) / 11) * .15)
    return pd.DataFrame({"Open": close - .1, "High": close + .3, "Low": close - .4, "Close": close}, index=index)


def payload(model="hmm"):
    config = {"states": 3, "train_fraction": .7, "volatility_window": 20, "feature_preset": "base", "seeds": [11, 29], "max_iterations": 50} if model == "hmm" else {"p": 1, "d": 1, "q": 0, "target": "log_close", "horizon": 2, "train_fraction": .7, "max_origins": 5}
    return {"model": model, "symbol": "ES", "timeframe": "1h", "start": "2026-01-01T00:00:00Z", "end": "2026-01-30T00:00:00Z", "as_of": "2026-01-30T00:00:00Z", "timestamp_semantics": "bar_open", "config": config}


class ModelContractTests(unittest.TestCase):
    def test_schema_supports_all_families_and_rejects_inconsistent_or_unknown_configs(self):
        ModelJobCreate.model_validate(payload("hmm"))
        family_configs = {
            "ar": {"p": 2},
            "ma": {"q": 2},
            "arma": {"p": 1, "q": 1},
            "arima": {"p": 1, "d": 1, "target": "log_close"},
            "sarima": {"p": 1, "d": 1, "seasonal_p": 1, "seasonal_period": 12, "target": "log_close"},
        }
        for family, config in family_configs.items():
            item = payload(family); item["config"] = config
            parsed = ModelJobCreate.model_validate(item)
            self.assertEqual(parsed.model, family)
            self.assertEqual(parsed.config.seasonal_q, 0)
        bad = payload("arima"); bad["config"]["p"] = 6
        with self.assertRaises(ValueError): ModelJobCreate.model_validate(bad)
        bad = payload("ar"); bad["config"] = {"p": 1, "q": 1}
        with self.assertRaisesRegex(ValueError, "structurally inconsistent"): ModelJobCreate.model_validate(bad)
        bad = payload("sarima"); bad["config"] = {"p": 1, "d": 1, "seasonal_p": 1, "seasonal_period": 1, "target": "log_close"}
        with self.assertRaises(ValueError): ModelJobCreate.model_validate(bad)
        bad = payload("sarima"); bad["config"] = {"p": 1, "d": 1, "seasonal_p": 1, "seasonal_period": 252, "target": "log_close"}
        with self.assertRaisesRegex(ValueError, "state dimension"): ModelJobCreate.model_validate(bad)
        bad = payload("hmm"); bad["config"]["unexpected"] = True
        with self.assertRaises(ValueError): ModelJobCreate.model_validate(bad)

    def test_hmm_base_features_are_causal_and_optional_data_is_never_synthesized(self):
        data = frame(80)
        base, contract = _hmm_features(data, 10, "base")
        self.assertEqual(list(base), ["return", "realized_volatility", "range", "trend_efficiency"])
        self.assertGreater(contract["warmup_excluded_rows"], 0)
        self.assertEqual(contract["definitions"]["range"]["unit"], "fraction of prior close")
        changed = data.copy(); changed.iloc[-1, :] *= 4
        changed_base, _ = _hmm_features(changed, 10, "base")
        pd.testing.assert_frame_equal(base.iloc[:-1], changed_base.iloc[:-1])
        with self.assertRaisesRegex(ValueError, "Volume and OpenInterest"):
            _hmm_features(data, 10, "participation")
        participation = data.copy()
        participation["Volume"] = np.arange(len(participation)) + 100
        participation["OpenInterest"] = np.arange(len(participation)) + 1_000
        participation_features, participation_contract = _hmm_features(participation, 10, "participation")
        self.assertIn("volume_log1p_change", participation_features)
        self.assertIn("open_interest_log1p_change", participation_features)
        self.assertTrue(participation_contract["availability"]["participation"]["available"])
        self.assertIn("seconds or milliseconds", participation_contract["source_contract"]["timestamp_parsing"])
        self.assertIn("does not record open-vs-close", participation_contract["source_contract"]["bar_boundary"])
        flow = participation.copy()
        for name in ("VolDeltaOpen", "VolDeltaHigh", "VolDeltaLow", "VolDeltaClose"):
            flow[name] = np.arange(len(flow), dtype=float)
        with self.assertRaisesRegex(ValueError, "per-bar, cumulative, or session-reset"):
            _hmm_features(flow, 10, "flow")

    def test_normalized_family_config_has_structural_zeros_and_unknowns_fail(self):
        normalized = _normalized_ar_config("ar", {"p": 2})
        self.assertEqual((normalized["d"], normalized["q"], normalized["seasonal_period"]), (0, 0, 0))
        with self.assertRaises(ValueError): _normalized_ar_config("ar", {"p": 2, "bogus": 1})
        with self.assertRaises(ValueError): _normalized_ar_config("arma", {"p": 1, "q": 0})

    def test_cache_key_is_owner_data_asof_config_and_library_scoped(self):
        data = frame(20)
        args = dict(model="hmm", frame=data, timeframe="1h", as_of=datetime(2026, 1, 2, tzinfo=UTC), config={"states": 3, "seeds": [11]})
        first, manifest = cache_key(owner_id=1, **args)
        self.assertNotEqual(first, cache_key(owner_id=2, **args)[0])
        self.assertNotEqual(first, cache_key(owner_id=1, **{**args, "market_calendar": "24/7"})[0])
        changed = data.copy(); changed.iloc[-1, -1] += 1
        self.assertNotEqual(first, cache_key(owner_id=1, **{**args, "frame": changed})[0])
        self.assertNotEqual(first, cache_key(owner_id=1, **{**args, "config": {"states": 2, "seeds": [11]}})[0])
        explicit_defaults = {"states": 3, "train_fraction": .7, "volatility_window": 20, "feature_preset": "base", "seeds": [11], "max_iterations": 150}
        self.assertEqual(first, cache_key(owner_id=1, **{**args, "config": explicit_defaults})[0])
        with_volume = data.copy(); with_volume["Volume"] = 100.0
        self.assertNotEqual(first, cache_key(owner_id=1, **{**args, "frame": with_volume})[0])
        self.assertIn("library_versions", manifest); self.assertIn("data_fingerprint", manifest)
        self.assertIn("algorithm_version", manifest); self.assertIn("feature_version", manifest)

    def test_ar_family_cache_keys_use_complete_normalized_configs(self):
        data = frame(30)
        base = dict(owner_id=1, frame=data, timeframe="1h", as_of=datetime(2026, 1, 2, tzinfo=UTC))
        configs = {
            "ar": {"p": 2}, "ma": {"q": 2}, "arma": {"p": 1, "q": 1},
            "arima": {"p": 1, "d": 1, "target": "log_close"},
            "sarima": {"p": 1, "d": 1, "seasonal_p": 1, "seasonal_period": 12, "target": "log_close"},
        }
        keys = set()
        for family, sparse in configs.items():
            with self.subTest(family=family):
                key, manifest = cache_key(model=family, config=sparse, **base)
                explicit = {name: value for name, value in manifest["config"].items() if name != "estimated_state_dimension"}
                self.assertEqual(key, cache_key(model=family, config=explicit, **base)[0])
                self.assertNotEqual(key, cache_key(model=family, config={**explicit, "horizon": explicit["horizon"] + 1}, **base)[0])
                keys.add(key)
        self.assertEqual(len(keys), len(configs))

    def test_completed_quality_bound_is_applied_before_fit(self):
        data = frame(10); cutoff = data.index[5].to_pydatetime() + timedelta(minutes=30)
        self.assertEqual(len(prepare_model_frame(data, timeframe="1h", as_of=cutoff)), 5)
        naive = data.copy(); naive.index = naive.index.tz_localize(None)
        with self.assertRaisesRegex(ValueError, "timezone"): prepare_model_frame(naive, timeframe="1h", as_of=cutoff)

    def test_optional_dependencies_have_explicit_unavailable_errors(self):
        with patch.dict("sys.modules", {"hmmlearn": None}):
            with self.assertRaisesRegex(RuntimeError, "dependency_unavailable"): run_hmm(frame(), timeframe="1h", as_of=datetime(2026, 2, 1, tzinfo=UTC), config={})
        with patch.dict("sys.modules", {"statsmodels": None}):
            with self.assertRaisesRegex(RuntimeError, "dependency_unavailable"): run_arima(frame(), timeframe="1h", as_of=datetime(2026, 2, 1, tzinfo=UTC), config={})

    def test_forward_filter_is_normalized_and_causal(self):
        model = SimpleNamespace(
            means_=np.array([[-1.0], [1.0]]),
            covars_=np.array([[[0.5]], [[0.5]]]),
            startprob_=np.array([0.5, 0.5]),
            transmat_=np.array([[0.95, 0.05], [0.05, 0.95]]),
        )
        observations = np.array([[-1.2], [-0.8], [0.9], [1.1]])
        original = _forward_filter(model, observations)
        changed = observations.copy()
        changed[3] = -20.0
        perturbed = _forward_filter(model, changed)
        np.testing.assert_allclose(original.sum(axis=1), 1.0, atol=1e-12)
        np.testing.assert_allclose(original[:3], perturbed[:3], atol=1e-12)

    @unittest.skipUnless(importlib.util.find_spec("hmmlearn"), "hmmlearn unavailable")
    def test_real_hmm_fit_reports_causal_probabilities_profiles_and_diagnostics(self):
        data = frame(900)
        result = run_hmm(
            data,
            timeframe="1h",
            as_of=data.index[-1].to_pydatetime() + timedelta(hours=1),
            config={"states": 2, "train_fraction": .7, "volatility_window": 20, "feature_preset": "base", "seeds": [11, 29, 47], "max_iterations": 150},
        )
        self.assertEqual(result["model"], "hmm")
        self.assertIn("strict forward-filter", result["metadata"]["probability_semantics"])
        self.assertEqual(result["rows"][0]["split"], "calibration_ex_post")
        self.assertEqual(result["rows"][-1]["split"], "held_out")
        self.assertIn("held_out_conditional_log_likelihood", result["evaluation"])
        self.assertEqual(result["fit"]["train_scaler"]["fit_rows"], result["samples"]["train"])
        self.assertTrue(result["fit"]["semantic_profiles_train_only"])
        self.assertIn("transition_probabilities", result["evaluation"]["held_out_state_diagnostics"])
        for row in result["rows"]:
            self.assertAlmostEqual(sum(row["probabilities"].values()), 1.0, places=10)
        self.assertNotIn("bull", " ".join(result["fit"]["semantic_profiles_train_only"]).lower())

    @unittest.skipUnless(importlib.util.find_spec("statsmodels"), "statsmodels unavailable")
    def test_real_arima_walk_forward_alignment_is_causal(self):
        data = frame(300)
        kwargs = dict(
            timeframe="1h",
            as_of=data.index[-1].to_pydatetime() + timedelta(hours=1),
            config={"p": 1, "d": 1, "q": 0, "target": "log_close", "horizon": 2, "train_fraction": .7, "max_origins": 5},
        )
        original = run_arima(data, **kwargs)
        changed = data.copy()
        changed.iloc[-3:, changed.columns.get_loc("Close")] *= 1.2
        changed.iloc[-3:, changed.columns.get_loc("High")] = changed.iloc[-3:][["Open", "Close"]].max(axis=1) * 1.01
        changed.iloc[-3:, changed.columns.get_loc("Low")] = changed.iloc[-3:][["Open", "Close"]].min(axis=1) * .99
        perturbed = run_arima(changed, **kwargs)
        unaffected = [
            row for row in original["evaluation"]["rows"]
            if pd.Timestamp(row["target_bar"]) < data.index[-3]
        ]
        changed_unaffected = [
            row for row in perturbed["evaluation"]["rows"]
            if pd.Timestamp(row["target_bar"]) < data.index[-3]
        ]
        self.assertEqual(unaffected, changed_unaffected)
        for row in original["evaluation"]["rows"]:
            origin = pd.Timestamp(row["origin"])
            target = pd.Timestamp(row["target_bar"])
            self.assertEqual(target, origin + timedelta(hours=2))
        self.assertTrue(original["future_forecast"]["distinct_from_held_out_scores"])
        self.assertIn("lower_95_target", original["future_forecast"]["rows"][0])
        self.assertEqual([row["bar_offset"] for row in original["future_forecast"]["rows"]], [1, 2])
        for row in original["future_forecast"]["rows"]:
            self.assertLessEqual(row["lower_95_target"], row["predicted_target"])
            self.assertLessEqual(row["predicted_target"], row["upper_95_target"])
            self.assertAlmostEqual(row["lower_95_close"], float(np.exp(row["lower_95_target"])))
            self.assertAlmostEqual(row["upper_95_close"], float(np.exp(row["upper_95_target"])))

    @unittest.skipUnless(importlib.util.find_spec("statsmodels"), "statsmodels unavailable")
    def test_real_ar_ma_and_arma_use_stationary_target_and_return_baselines(self):
        data = frame(230)
        configs = {
            "ar": {"p": 1},
            "ma": {"p": 0, "q": 1},
            "arma": {"p": 1, "q": 1},
        }
        for family, config in configs.items():
            with self.subTest(family=family):
                result = run_model(
                    family, data, timeframe="1h",
                    as_of=data.index[-1].to_pydatetime() + timedelta(hours=1),
                    config={**config, "horizon": 1, "train_fraction": .7, "max_origins": 5},
                )
                self.assertEqual(result["metadata"]["target"], "log_return")
                self.assertIn("naive_zero", result["evaluation"]["metrics"])
                self.assertEqual(result["fit"]["seasonal_order"], [0, 0, 0, 0])
                self.assertEqual(result["evaluation"]["scored_target"], "cumulative log return over the forecast horizon")

    @unittest.skipUnless(importlib.util.find_spec("statsmodels"), "statsmodels unavailable")
    def test_real_sarima_has_seasonal_naive_baseline_and_bounded_order(self):
        data = frame(280)
        result = run_model(
            "sarima", data, timeframe="1h",
            as_of=data.index[-1].to_pydatetime() + timedelta(hours=1),
            config={"p": 0, "d": 1, "q": 0, "seasonal_p": 1, "seasonal_period": 12, "target": "log_close", "horizon": 2, "train_fraction": .7, "max_origins": 5},
        )
        self.assertEqual(result["fit"]["seasonal_order"], [1, 0, 0, 12])
        self.assertIn("seasonal_naive", result["evaluation"]["metrics"])
        self.assertEqual(len(result["future_forecast"]["rows"]), 2)
        self.assertIn("lower_95_close", result["future_forecast"]["rows"][0])

    @unittest.skipUnless(importlib.util.find_spec("statsmodels"), "statsmodels unavailable")
    def test_sarima_seasonal_naive_never_reads_at_or_after_forecast_origin(self):
        data = frame(280)
        result = run_model(
            "sarima", data, timeframe="1h",
            as_of=data.index[-1].to_pydatetime() + timedelta(hours=1),
            config={"p": 0, "d": 1, "q": 0, "seasonal_p": 1, "seasonal_period": 2, "target": "log_close", "horizon": 3, "train_fraction": .7, "max_origins": 5},
        )
        for row in result["evaluation"]["rows"]:
            self.assertLessEqual(pd.Timestamp(row["seasonal_naive_source"]), pd.Timestamp(row["origin"]))
        first = result["evaluation"]["rows"][0]
        changed = data.copy()
        changed_from = changed.index.get_loc(pd.Timestamp(first["origin"])) + 1
        changed.iloc[changed_from:, changed.columns.get_loc("Close")] *= 1.1
        changed.iloc[changed_from:, changed.columns.get_loc("High")] = changed.iloc[changed_from:][["Open", "Close"]].max(axis=1) * 1.01
        changed.iloc[changed_from:, changed.columns.get_loc("Low")] = changed.iloc[changed_from:][["Open", "Close"]].min(axis=1) * .99
        perturbed = run_model(
            "sarima", changed, timeframe="1h",
            as_of=changed.index[-1].to_pydatetime() + timedelta(hours=1),
            config={"p": 0, "d": 1, "q": 0, "seasonal_p": 1, "seasonal_period": 2, "target": "log_close", "horizon": 3, "train_fraction": .7, "max_origins": 5},
        )
        self.assertEqual(first["seasonal_naive"], perturbed["evaluation"]["rows"][0]["seasonal_naive"])



class ModelRouteTests(unittest.TestCase):
    def setUp(self):
        app = FastAPI(); app.include_router(router, prefix="/api/v1"); app.dependency_overrides[get_db] = lambda: None
        self.app = app; self.client = TestClient(app)
    def tearDown(self): self.client.close()

    def test_create_requires_authentication(self):
        self.assertEqual(self.client.post("/api/v1/models/jobs", json=payload()).status_code, 401)

    def test_create_submits_bounded_owner_scoped_job(self):
        self.app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id=41)
        envelope = {"id": "job-1", "model": "hmm", "status": "queued", "created_at": "now", "started_at": None, "finished_at": None, "cache_hit": False, "cache": {}, "result": None, "error": None}
        with patch("app.api.v1.routes_models.get_ohlc_frame", return_value=frame()), patch("app.api.v1.routes_models.model_job_manager.submit", return_value=envelope) as submit:
            response = self.client.post("/api/v1/models/jobs", json=payload())
        self.assertEqual(response.status_code, 202, response.text); self.assertEqual(response.headers["cache-control"], "no-store")
        self.assertEqual(submit.call_args.kwargs["owner_id"], 41); self.assertLessEqual(len(submit.call_args.kwargs["frame"]), 5000)

    def test_status_and_cancel_do_not_disclose_other_owner_jobs(self):
        self.app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id=7)
        with patch("app.api.v1.routes_models.model_job_manager.get", return_value=None): self.assertEqual(self.client.get("/api/v1/models/jobs/foreign").status_code, 404)
        with patch("app.api.v1.routes_models.model_job_manager.cancel", return_value=None): self.assertEqual(self.client.delete("/api/v1/models/jobs/foreign").status_code, 404)

    def test_window_bound_precedes_loader(self):
        self.app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id=7)
        bad = payload(); bad["start"] = "2024-01-01T00:00:00Z"
        with patch("app.api.v1.routes_models.get_ohlc_frame") as loader: response = self.client.post("/api/v1/models/jobs", json=bad)
        self.assertEqual(response.status_code, 422); loader.assert_not_called()


if __name__ == "__main__": unittest.main()
