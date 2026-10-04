"""Bounded, leakage-aware HMM and AR-family research adapters.

Optional maintained libraries are imported only inside runners. Every feature and
walk-forward forecast has an explicit chronological information cutoff.
"""
from __future__ import annotations

from datetime import datetime
import math
from typing import Any

import numpy as np
import pandas as pd

from app.libs.regimes import (
    _normalized_ohlc_index,
    _valid_ohlc_mask,
    completed_ohlc,
    deterministic_states,
    guard_model_sample,
    require_aware,
)
from app.schemas.statistical_model import AR_MODELS, ArimaConfig

MODEL_ALGORITHM_VERSION = 5
FEATURE_VERSION = 5
MAX_MODEL_BARS = 5_000
CHART_PAYLOAD_VERSION = 1
MAX_CHART_ROWS = 1_000


def _json_float(value: Any) -> float | None:
    try:
        result = float(value)
    except (TypeError, ValueError):
        return None
    return result if math.isfinite(result) else None


def _json_safe(value: Any) -> Any:
    """Convert chart values to bounded JSON primitives and null non-finite numbers."""
    if value is None or isinstance(value, (str, bool)):
        return value
    if isinstance(value, (datetime, pd.Timestamp)):
        return value.isoformat()
    if isinstance(value, (int, np.integer)):
        return int(value)
    if isinstance(value, (float, np.floating)):
        return _json_float(value)
    if isinstance(value, np.ndarray):
        return [_json_safe(item) for item in value.tolist()]
    if isinstance(value, (list, tuple)):
        return [_json_safe(item) for item in value]
    if isinstance(value, dict):
        return {str(key): _json_safe(item) for key, item in value.items()}
    raise TypeError(f"chart payload contains unsupported value type: {type(value).__name__}")


def bounded_chart_rows(rows: list[dict[str, Any]], max_rows: int = MAX_CHART_ROWS) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Deterministically retain ordered endpoints; full-sample statistics stay separate."""
    if max_rows < 2:
        raise ValueError("chart row bound must be at least 2")
    input_rows = len(rows)
    if input_rows <= max_rows:
        selected = rows
        indices = list(range(input_rows))
    else:
        indices = [(position * (input_rows - 1)) // (max_rows - 1) for position in range(max_rows)]
        selected = [rows[index] for index in indices]
    return _json_safe(selected), {
        "input_rows": input_rows,
        "output_rows": len(selected),
        "max_rows": max_rows,
        "downsampled": input_rows > max_rows,
        "method": "ordered_even_index_endpoints_v1",
        "first_source_index": indices[0] if indices else None,
        "last_source_index": indices[-1] if indices else None,
        "statistics_scope": "full_unsampled_rows",
        "display_only": True,
    }


def prepare_model_frame(
    frame: pd.DataFrame,
    *,
    timeframe: str,
    as_of: datetime,
    market_calendar: str = "unknown",
) -> pd.DataFrame:
    from app.libs.market_calendar import enforce_market_continuity
    from app.libs.regimes import timeframe_delta

    normalized = _normalized_ohlc_index(frame)
    completed = completed_ohlc(normalized, timeframe, as_of)
    clean = completed.loc[~completed.index.duplicated(keep="last")]
    clean = clean.loc[_valid_ohlc_mask(clean)]
    if len(clean) > MAX_MODEL_BARS:
        clean = clean.iloc[-MAX_MODEL_BARS:]
    if clean.empty:
        raise ValueError("no valid completed OHLC bars are available")
    continuity = enforce_market_continuity(
        clean,
        timeframe_delta=timeframe_delta(timeframe),
        calendar_name=market_calendar,
    )
    clean = continuity.frame
    clean.attrs["market_continuity"] = continuity.report
    if clean.empty:
        raise ValueError("no uninterrupted valid completed OHLC bars are available")
    return clean


def _forward_filter(model: Any, observations: np.ndarray) -> np.ndarray:
    """Return causal P(S_t | x_0..x_t), never smoothed/Viterbi probabilities."""
    from scipy.special import logsumexp

    means = np.asarray(model.means_, dtype=float)
    variances = np.asarray(model.covars_, dtype=float)
    if variances.ndim == 3:
        variances = np.diagonal(variances, axis1=1, axis2=2)
    variances = np.clip(variances, 1e-12, None)
    differences = observations[:, None, :] - means[None, :, :]
    emissions = -.5 * (
        observations.shape[1] * np.log(2 * np.pi)
        + np.log(variances).sum(axis=1)[None, :]
        + ((differences * differences) / variances[None, :, :]).sum(axis=2)
    )
    log_start = np.log(np.clip(model.startprob_, 1e-300, None))
    log_transition = np.log(np.clip(model.transmat_, 1e-300, None))
    filtered = np.empty_like(emissions)
    alpha = log_start + emissions[0]
    alpha -= logsumexp(alpha)
    filtered[0] = np.exp(alpha)
    for row in range(1, len(observations)):
        alpha = emissions[row] + logsumexp(alpha[:, None] + log_transition, axis=0)
        alpha -= logsumexp(alpha)
        filtered[row] = np.exp(alpha)
    return filtered


def _column_coverage(frame: pd.DataFrame, column: str) -> dict[str, Any]:
    if column not in frame:
        return {"stored_column": column, "present_rows": 0, "total_rows": len(frame), "complete": False}
    numeric = pd.to_numeric(frame[column], errors="coerce")
    finite = np.isfinite(numeric.to_numpy(dtype=float, na_value=np.nan))
    return {
        "stored_column": column,
        "present_rows": int(finite.sum()),
        "total_rows": len(frame),
        "complete": bool(finite.all()),
    }


def _hmm_features(clean: pd.DataFrame, window: int, preset: str) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Build causal features under the job's explicit bar-open interpretation."""
    prior = clean.shift(1)
    close = clean["Close"].astype(float)
    returns = np.log(close / close.shift(1)).shift(1)
    path = returns.abs().rolling(window, min_periods=window).sum()
    features = pd.DataFrame(index=clean.index)
    features["return"] = returns
    features["realized_volatility"] = returns.rolling(window, min_periods=window).std(ddof=0)
    features["range"] = ((prior["High"] - prior["Low"]) / prior["Close"]).replace([np.inf, -np.inf], np.nan)
    features["trend_efficiency"] = (returns.rolling(window, min_periods=window).sum().abs() / path).where(path != 0, 0.0)
    definitions: dict[str, dict[str, Any]] = {
        "return": {"definition": "log(Close[t-1] / Close[t-2])", "unit": "log return", "warmup_bars": 2},
        "realized_volatility": {"definition": f"population standard deviation of the prior {window} one-bar log returns", "unit": "log return per bar", "warmup_bars": window + 1},
        "range": {"definition": "(High[t-1] - Low[t-1]) / Close[t-1]", "unit": "fraction of prior close", "warmup_bars": 1},
        "trend_efficiency": {"definition": f"absolute sum of prior {window} log returns / sum of their absolute values", "unit": "ratio [0,1]", "warmup_bars": window + 1},
    }
    required = list(features.columns)
    volume_coverage = _column_coverage(clean, "Volume")
    oi_coverage = _column_coverage(clean, "OpenInterest")
    delta_coverage = {
        name: _column_coverage(clean, name)
        for name in ("VolDeltaOpen", "VolDeltaHigh", "VolDeltaLow", "VolDeltaClose")
    }
    participation_available = volume_coverage["complete"] and oi_coverage["complete"]
    participation_reason = None if participation_available else "requires complete finite stored Volume and OpenInterest coverage"
    optional_availability = {
        "participation": {
            "available": participation_available,
            "reason": participation_reason,
            "coverage": {"volume": volume_coverage, "open_interest": oi_coverage},
        },
        "flow": {
            "available": False,
            "reason": "stored delta OHLC reset/accumulation semantics and units are not recorded by the importer; bar-level delta formulas that depend on that meaning are disabled",
            "coverage": delta_coverage,
        },
    }
    if preset == "participation":
        if not participation_available:
            raise ValueError(f"participation feature preset is unavailable: {participation_reason}")
        volume = pd.to_numeric(clean["Volume"], errors="coerce").astype(float)
        open_interest = pd.to_numeric(clean["OpenInterest"], errors="coerce").astype(float)
        if (volume < 0).any() or (open_interest < 0).any():
            raise ValueError("participation feature preset is unavailable: Volume and OpenInterest must be non-negative")
        features["volume_log1p_change"] = np.log1p(volume).diff().shift(1)
        features["open_interest_log1p_change"] = np.log1p(open_interest).diff().shift(1)
        definitions["volume_log1p_change"] = {
            "definition": "log(1 + Volume[t-1]) - log(1 + Volume[t-2])",
            "unit": "log1p change in source volume units",
            "warmup_bars": 2,
        }
        definitions["open_interest_log1p_change"] = {
            "definition": "log(1 + OpenInterest[t-1]) - log(1 + OpenInterest[t-2])",
            "unit": "log1p change in source open-interest units",
            "warmup_bars": 2,
        }
        required.extend(["volume_log1p_change", "open_interest_log1p_change"])
    if preset == "flow":
        raise ValueError(
            "flow feature preset is unavailable: importer preserves delta OHLC values as-is but does not record whether they are per-bar, cumulative, or session-reset, nor their units"
        )
    features = features.replace([np.inf, -np.inf], np.nan).dropna(subset=required)
    return features.loc[:, required], {
        "preset": preset,
        "decision_time": "interpreted bar open t; every feature uses stored observations from bars t-1 or earlier",
        "source_contract": {
            "csv_mapping": {
                "timestamp": "Datetime index (UTC)", "open": "Open", "high": "High", "low": "Low", "close": "Close",
                "volume": "Volume", "vol_delta_open": "VolDeltaOpen", "vol_delta_high": "VolDeltaHigh",
                "vol_delta_low": "VolDeltaLow", "vol_delta_close": "VolDeltaClose", "open_interest": "OpenInterest",
            },
            "timestamp_parsing": "numeric CSV timestamps accept Unix seconds or milliseconds and normalize to UTC",
            "bar_boundary": "the importer stores timestamps as-is and does not record open-vs-close boundary; this job explicitly requires and interprets them as bar_open",
            "delta_semantics": "unverified: importer stores delta OHLC as-is without units or cumulative/session-reset metadata",
            "data_granularity": "completed bar rows are the hard input boundary; features do not infer ticks, order-book state, bid/ask footprint, or intrabar event ordering",
        },
        "definitions": definitions,
        "warmup_excluded_rows": len(clean) - len(features),
        "exclusion_policy": "drop rows with unavailable/non-finite selected features; optional presets fail rather than fill or synthesize",
        "availability": optional_availability,
    }


def _state_diagnostics(hard: np.ndarray, labels: dict[int, str]) -> dict[str, Any]:
    names = [labels[i] for i in range(len(labels))]
    occupancy = {name: float(np.mean(hard == state)) for state, name in enumerate(names)}
    counts = np.zeros((len(names), len(names)), dtype=int)
    for left, right in zip(hard[:-1], hard[1:]):
        counts[int(left), int(right)] += 1
    probabilities = counts / np.maximum(counts.sum(axis=1, keepdims=True), 1)
    dwell: dict[str, list[int]] = {name: [] for name in names}
    if len(hard):
        state, length = int(hard[0]), 1
        for value in hard[1:]:
            if int(value) == state:
                length += 1
            else:
                dwell[labels[state]].append(length)
                state, length = int(value), 1
        dwell[labels[state]].append(length)
    return {
        "occupancy": occupancy,
        "transition_counts": {names[i]: {names[j]: int(counts[i, j]) for j in range(len(names))} for i in range(len(names))},
        "transition_probabilities": {names[i]: {names[j]: float(probabilities[i, j]) for j in range(len(names))} for i in range(len(names))},
        "dwell_bars": {name: {"runs": len(values), "mean": float(np.mean(values)) if values else 0.0, "median": float(np.median(values)) if values else 0.0, "max": max(values, default=0)} for name, values in dwell.items()},
    }


def run_hmm(frame: pd.DataFrame, *, timeframe: str, as_of: datetime, config: dict[str, Any], market_calendar: str = "unknown") -> dict[str, Any]:
    try:
        import hmmlearn
        import sklearn
        from hmmlearn.hmm import GaussianHMM
    except ImportError as exc:
        raise RuntimeError("dependency_unavailable:hmmlearn and scikit-learn are required") from exc

    allowed = {"states", "train_fraction", "volatility_window", "feature_preset", "seeds", "max_iterations"}
    unknown = set(config) - allowed
    if unknown:
        raise ValueError(f"unknown HMM configuration fields: {', '.join(sorted(unknown))}")
    states = int(config.get("states", 3)); train_fraction = float(config.get("train_fraction", .7))
    window = int(config.get("volatility_window", 20)); preset = str(config.get("feature_preset", "base"))
    requested_seeds = [int(seed) for seed in config.get("seeds", [11, 29, 47])]
    if len(requested_seeds) != len(set(requested_seeds)):
        raise ValueError("HMM seeds must be unique")
    seeds = requested_seeds
    max_iterations = int(config.get("max_iterations", 150))
    if not 2 <= states <= 4 or not .6 <= train_fraction <= .8 or not 10 <= window <= 100:
        raise ValueError("HMM configuration is outside supported bounds")
    if preset not in {"base", "participation", "flow"}:
        raise ValueError("unknown HMM feature preset")
    if not 1 <= len(seeds) <= 5 or any(seed < 0 or seed > 2**31 - 1 for seed in seeds):
        raise ValueError("HMM requires 1..5 unique non-negative seeds")
    if not 25 <= max_iterations <= 250:
        raise ValueError("HMM max_iterations must be between 25 and 250")

    clean = prepare_model_frame(frame, timeframe=timeframe, as_of=as_of, market_calendar=market_calendar)
    continuity = clean.attrs["market_continuity"]
    features, feature_contract = _hmm_features(clean, window, preset)
    guard_model_sample("hmm", len(features), states=states)
    train_count = int(len(features) * train_fraction)
    if len(features) - train_count < max(100, states * 20):
        raise ValueError("HMM held-out sample is too small")
    train = features.iloc[:train_count].to_numpy(dtype=float); all_values = features.to_numpy(dtype=float)
    mean = train.mean(axis=0); scale = train.std(axis=0)
    if np.any(~np.isfinite(scale)) or np.any(scale < 1e-12):
        raise ValueError("HMM feature matrix is numerically degenerate")
    train_scaled = (train - mean) / scale; all_scaled = (all_values - mean) / scale
    minimum_state_rows = max(20, int(train_count * .02))
    attempts = []; fitted = []
    for seed in seeds:
        model = GaussianHMM(n_components=states, covariance_type="diag", n_iter=max_iterations, tol=1e-3, random_state=seed, min_covar=1e-5)
        try:
            model.fit(train_scaled); score = float(model.score(train_scaled)); converged = bool(model.monitor_.converged)
            candidate_probabilities = _forward_filter(model, all_scaled)
            finite_probabilities = bool(np.isfinite(candidate_probabilities).all())
            candidate_hard = candidate_probabilities.argmax(axis=1)
            train_occupancy = np.bincount(candidate_hard[:train_count], minlength=states)
            heldout_occupancy = np.bincount(candidate_hard[train_count:], minlength=states)
            occupancy_valid = bool(np.all(train_occupancy >= minimum_state_rows) and np.all(heldout_occupancy >= 10))
            attempts.append({
                "seed": seed, "converged": converged, "iterations": int(model.monitor_.iter),
                "train_log_likelihood": score, "finite_probabilities": finite_probabilities,
                "occupancy_valid": occupancy_valid,
                "train_occupancy_rows": train_occupancy.tolist(), "held_out_occupancy_rows": heldout_occupancy.tolist(),
            })
            if converged and math.isfinite(score) and finite_probabilities and occupancy_valid:
                fitted.append((score, seed, model, candidate_probabilities))
        except Exception as exc:
            attempts.append({"seed": seed, "converged": False, "error": type(exc).__name__})
    if not fitted: raise ValueError("HMM did not produce a converged finite fit with sufficient train/held-out state occupancy")
    _, selected_seed, model, probabilities = max(fitted, key=lambda item: (item[0], -item[1]))
    hard = probabilities.argmax(axis=1)
    return_col = features.columns.get_loc("return")
    state_means = [float(train[hard[:train_count] == state, return_col].mean()) for state in range(states)]
    order = sorted(range(states), key=lambda state: (state_means[state], state))
    labels = {state: f"state_{rank + 1}_{'lower' if rank == 0 else 'higher' if rank == states - 1 else 'middle'}_prior_return" for rank, state in enumerate(order)}
    profiles = {}
    for state in range(states):
        subset = train[hard[:train_count] == state]
        profiles[labels[state]] = {column: {"mean": float(subset[:, idx].mean()), "std": float(subset[:, idx].std(ddof=0)), "unit": feature_contract["definitions"][column]["unit"]} for idx, column in enumerate(features.columns)}
    from sklearn.metrics import adjusted_rand_score, normalized_mutual_info_score
    stability = [
        {
            "seed": seed,
            "adjusted_rand_vs_selected": float(
                adjusted_rand_score(
                    hard[:train_count],
                    candidate_probabilities[:train_count].argmax(axis=1),
                )
            ),
        }
        for _, seed, _candidate, candidate_probabilities in fitted
        if seed != selected_seed
    ]
    heldout = all_scaled[train_count:]
    test_score = float(model.score(all_scaled) - model.score(train_scaled))
    baseline_variance = np.clip(train_scaled.var(axis=0), 1e-12, None)
    baseline_ll = float((-.5 * (len(features.columns) * np.log(2 * np.pi) + np.log(baseline_variance).sum() + ((heldout - train_scaled.mean(axis=0)) ** 2 / baseline_variance).sum(axis=1))).sum())
    benchmark_features = pd.DataFrame({"volatility": features["realized_volatility"], "trend_efficiency": features["trend_efficiency"]}, index=features.index)
    benchmark_states, thresholds = deterministic_states(benchmark_features, train_count)
    benchmark = benchmark_states.iloc[train_count:].astype(str).to_numpy()
    rows = [{"timestamp": timestamp.isoformat(), "split": "calibration_ex_post" if pos < train_count else "held_out", "state": labels[int(hard[pos])], "probabilities": {labels[state]: float(probabilities[pos, state]) for state in range(states)}, "deterministic_regime": None if pd.isna(benchmark_states.iloc[pos]) else str(benchmark_states.iloc[pos])} for pos, timestamp in enumerate(features.index)]
    train_diagnostics = _state_diagnostics(hard[:train_count], labels)
    held_out_diagnostics = _state_diagnostics(hard[train_count:], labels)
    chart_source_rows = []
    for pos, timestamp in enumerate(features.index):
        bar = clean.loc[timestamp]
        chart_source_rows.append({
            "timestamp": timestamp.isoformat(),
            "split": "calibration_ex_post" if pos < train_count else "held_out_forward_filter",
            "open": _json_float(bar["Open"]),
            "high": _json_float(bar["High"]),
            "low": _json_float(bar["Low"]),
            "close": _json_float(bar["Close"]),
            "price": _json_float(bar["Close"]),
            "assigned_state": labels[int(hard[pos])],
            "forward_filter_probabilities": {labels[state]: _json_float(probabilities[pos, state]) for state in range(states)},
        })
    chart_rows, chart_downsampling = bounded_chart_rows(chart_source_rows)
    assignment_bounds = {
        "calibration": {
            "start_timestamp": features.index[0].isoformat(),
            "end_timestamp": features.index[train_count - 1].isoformat(),
            "rows": train_count,
            "assignment_semantics": "ex_post_forward_filter_under_parameters_fit_on_the_complete_calibration_prefix",
        },
        "held_out": {
            "start_timestamp": features.index[train_count].isoformat(),
            "end_timestamp": features.index[-1].isoformat(),
            "rows": len(features) - train_count,
            "assignment_semantics": "strict_forward_filter_under_parameters_and_scaler_frozen_at_calibration_end",
        },
        "frozen_fit_boundary_timestamp": features.index[train_count - 1].isoformat(),
    }
    chart_payload = _json_safe({
        "schema": "ztrading.model_result.chart",
        "version": CHART_PAYLOAD_VERSION,
        "model": "hmm",
        "series": {
            "kind": "completed_ohlc_with_forward_filter_state_probabilities",
            "price_field": "close",
            "price_unit": "source quote units",
            "probability_unit": "probability [0,1]",
            "rows": chart_rows,
            "downsampling": chart_downsampling,
        },
        "state_profiles": {
            "scope": "calibration_train_only",
            "labels": [labels[state] for state in range(states)],
            "features": profiles,
        },
        "state_dynamics": {
            "calibration": train_diagnostics,
            "held_out": held_out_diagnostics,
            "transition_unit": "row-to-next-row probability/count",
            "dwell_unit": "completed bars",
        },
        "assignment_bounds": assignment_bounds,
        "probability_semantics": "causal forward-filter P(state_t | observations through t); calibration assignments remain ex-post because fitted parameters use the complete calibration prefix",
    })
    return {
        "model": "hmm",
        "metadata": {"algorithm": "hmmlearn.GaussianHMM", "algorithm_version": MODEL_ALGORITHM_VERSION, "feature_version": FEATURE_VERSION, "library_versions": {"hmmlearn": hmmlearn.__version__, "scikit_learn": sklearn.__version__, "numpy": np.__version__}, "selected_seed": selected_seed, "as_of": require_aware(as_of, "as_of").isoformat(), "probability_semantics": "held-out rows are strict forward-filter P(state_t | observations through t) under parameters and scaling frozen on the calibration prefix; calibration rows are ex-post because fitted parameters use the full calibration prefix; no smoothing or Viterbi", "state_label_semantics": "ordered by train-only mean prior return; labels and profiles are descriptive"},
        "feature_contract": {**feature_contract, "market_continuity": continuity},
        "samples": {"completed_bars": len(clean), "feature_rows": len(features), "train": train_count, "held_out": len(features) - train_count},
        "fit": {"states": states, "attempts": attempts, "valid_candidate_count": len(fitted), "seed_partition_stability": stability, "seed_partition_stability_status": "assessable" if len(fitted) >= 2 else "not_assessable_fewer_than_two_valid_fits", "minimum_train_rows_per_state": minimum_state_rows, "train_scaler": {"columns": list(features.columns), "mean": mean.tolist(), "scale": scale.tolist(), "fit_rows": train_count}, "semantic_profiles_train_only": profiles},
        "evaluation": {"held_out_conditional_log_likelihood": test_score, "held_out_conditional_log_likelihood_per_observation": test_score / len(heldout), "likelihood_semantics": "log P(calibration + held_out) - log P(calibration), preserving the online sequence boundary", "independent_gaussian_baseline_log_likelihood_per_observation": baseline_ll / len(heldout), "train_state_diagnostics": train_diagnostics, "held_out_state_diagnostics": held_out_diagnostics, "deterministic_benchmark": {"algorithm": "train_only_volatility_structure_grid", "thresholds": thresholds, "normalized_mutual_information_with_hmm": float(normalized_mutual_info_score(hard[train_count:], benchmark)), "purpose": "held-out descriptive state-structure comparator; no predictive-performance claim"}},
        "rows": rows,
        "chart_payload": chart_payload,
        "warnings": ["Experimental statistical tool; not trading advice.", "Latent-state labels are train-derived descriptions and may not remain stable.", "Inputs and claims are limited to completed bar rows; no intrabar path or order-book behavior is inferred."],
    }


def _normalized_ar_config(model_name: str, raw: dict[str, Any]) -> dict[str, Any]:
    if model_name not in AR_MODELS: raise ValueError("unsupported AR-family model")
    normalized = dict(raw)
    defaults = {
        "ar": {"q": 0, "d": 0, "seasonal_p": 0, "seasonal_d": 0, "seasonal_q": 0, "seasonal_period": 0, "target": "log_return"},
        "ma": {"p": 0, "d": 0, "seasonal_p": 0, "seasonal_d": 0, "seasonal_q": 0, "seasonal_period": 0, "target": "log_return"},
        "arma": {"d": 0, "seasonal_p": 0, "seasonal_d": 0, "seasonal_q": 0, "seasonal_period": 0, "target": "log_return"},
        "arima": {"d": 1, "seasonal_p": 0, "seasonal_d": 0, "seasonal_q": 0, "seasonal_period": 0, "target": "log_close"},
        "sarima": {"d": 1, "target": "log_close"},
    }[model_name]
    for key, value in defaults.items(): normalized.setdefault(key, value)
    try: config = ArimaConfig.model_validate(normalized)
    except Exception as exc: raise ValueError(str(exc)) from exc
    data = config.model_dump()
    p, d, q = data["p"], data["d"], data["q"]
    P, D, Q, s = data["seasonal_p"], data["seasonal_d"], data["seasonal_q"], data["seasonal_period"]
    data["estimated_state_dimension"] = max(p + P * s, q + Q * s + 1, d + D * s)
    seasonal = P + D + Q
    valid = {
        "ar": p >= 1 and q == d == seasonal == s == 0,
        "ma": q >= 1 and p == d == seasonal == s == 0,
        "arma": p >= 1 and q >= 1 and d == seasonal == s == 0,
        "arima": d >= 1 and seasonal == s == 0 and data["target"] == "log_close",
        "sarima": seasonal >= 1 and s >= 2 and data["target"] == "log_close",
    }[model_name]
    if not valid: raise ValueError(f"configuration is structurally inconsistent with {model_name}")
    return data


def run_arima(frame: pd.DataFrame, *, timeframe: str, as_of: datetime, config: dict[str, Any], model_name: str = "arima", market_calendar: str = "unknown") -> dict[str, Any]:
    try:
        import statsmodels
        from statsmodels.stats.diagnostic import acorr_ljungbox
        from statsmodels.tsa.statespace.sarimax import SARIMAX
    except ImportError as exc:
        raise RuntimeError("dependency_unavailable:statsmodels is required") from exc
    c = _normalized_ar_config(model_name, config)
    p, d, q = c["p"], c["d"], c["q"]; P, D, Q, s = c["seasonal_p"], c["seasonal_d"], c["seasonal_q"], c["seasonal_period"]
    horizon, train_fraction, max_origins = c["horizon"], c["train_fraction"], c["max_origins"]
    clean = prepare_model_frame(frame, timeframe=timeframe, as_of=as_of, market_calendar=market_calendar)
    continuity = clean.attrs["market_continuity"]
    log_close = np.log(clean["Close"].astype(float))
    target = (log_close.diff().dropna().rename("one_bar_log_return") if c["target"] == "log_return" else log_close.rename("log_close"))
    guard_model_sample("arima", len(target), ar_order=p + P, ma_order=q + Q)
    minimum = max(200, 20 * (p + q + P + Q + d + D + 1), 4 * s if s else 0)
    if len(target) < minimum: raise ValueError(f"{model_name.upper()} requires at least {minimum} target observations")
    split = int(len(target) * train_fraction); first_origin = split + horizon
    possible = list(range(first_origin, len(target) - horizon + 1, horizon))
    if not possible: raise ValueError("held-out sample is too small after horizon purge")
    origins = possible[-max_origins:]
    seasonal_order = (P, D, Q, s) if s else (0, 0, 0, 0)
    trend = "n" if d or D else "c"
    evaluations = []; convergence = []
    for origin in origins:
        history = target.iloc[:origin]
        fitted = SARIMAX(history, order=(p, d, q), seasonal_order=seasonal_order, trend=trend, enforce_stationarity=True, enforce_invertibility=True).fit(disp=False, maxiter=100)
        forecast = fitted.get_forecast(steps=horizon)
        forecast_confidence = forecast.conf_int(alpha=.05)
        if c["target"] == "log_return":
            predicted = float(forecast.predicted_mean.sum())
            actual = float(target.iloc[origin:origin + horizon].sum())
            train_mean = float(history.mean()) * horizon
            lower_95 = None
            upper_95 = None
        else:
            predicted = float(forecast.predicted_mean.iloc[-1])
            actual = float(target.iloc[origin + horizon - 1])
            train_mean = float(history.mean())
            lower_95 = _json_float(forecast_confidence.iloc[-1, 0])
            upper_95 = _json_float(forecast_confidence.iloc[-1, 1])
        row = {"origin": target.index[origin - 1].isoformat(), "target_bar": target.index[origin + horizon - 1].isoformat(), "actual": actual, model_name: predicted, "train_mean": train_mean, "lower_95": lower_95, "upper_95": upper_95}
        if c["target"] == "log_return":
            row["evaluation_target"] = "cumulative_log_return_over_horizon"
            row["naive_zero"] = 0.0
        else: row["naive_last"] = float(history.iloc[-1])
        if s:
            target_position = origin + horizon - 1
            seasonal_steps_back = max(1, math.ceil(horizon / s))
            source_position = target_position - seasonal_steps_back * s
            row["seasonal_naive"] = float(target.iloc[source_position])
            row["seasonal_naive_source"] = target.index[source_position].isoformat()
        evaluations.append(row); convergence.append(bool(getattr(fitted, "mle_retvals", {}).get("converged", True)))
    actuals = np.asarray([row["actual"] for row in evaluations]); metric_names = [model_name, "train_mean", "naive_zero" if c["target"] == "log_return" else "naive_last"] + (["seasonal_naive"] if s else [])
    metrics = {name: {"mae": float(np.mean(np.abs(actuals - np.asarray([row[name] for row in evaluations])))), "rmse": float(np.sqrt(np.mean((actuals - np.asarray([row[name] for row in evaluations])) ** 2)))} for name in metric_names}
    final_fit = SARIMAX(target, order=(p, d, q), seasonal_order=seasonal_order, trend=trend, enforce_stationarity=True, enforce_invertibility=True).fit(disp=False, maxiter=150)
    future = final_fit.get_forecast(steps=horizon); confidence = future.conf_int(alpha=.05); future_rows = []
    cumulative = 0.0
    for offset in range(horizon):
        point = float(future.predicted_mean.iloc[offset]); cumulative += point if c["target"] == "log_return" else 0.0
        row = {"bar_offset": offset + 1, "predicted_target": _json_float(point), "lower_95_target": _json_float(confidence.iloc[offset, 0]), "upper_95_target": _json_float(confidence.iloc[offset, 1])}
        if c["target"] == "log_close":
            row["predicted_close"] = _json_float(np.exp(point))
            row["lower_95_close"] = _json_float(np.exp(confidence.iloc[offset, 0]))
            row["upper_95_close"] = _json_float(np.exp(confidence.iloc[offset, 1]))
        else: row["predicted_close_point_path"] = _json_float(float(clean["Close"].iloc[-1]) * np.exp(cumulative))
        future_rows.append(row)
    residuals = pd.Series(final_fit.resid).dropna(); lag = min(10, max(1, len(residuals) // 5)); ljung = acorr_ljungbox(residuals, lags=[lag], return_df=True).iloc[0]
    baseline_name = "seasonal_naive" if s else ("naive_zero" if c["target"] == "log_return" else "naive_last")
    evaluation_chart_source = []
    for row in evaluations:
        baseline_names = ["train_mean", baseline_name]
        evaluation_chart_source.append({
            "series_role": "held_out_evaluation",
            "origin_timestamp": row["origin"],
            "target_timestamp": row["target_bar"],
            "horizon_bars": horizon,
            "actual": _json_float(row["actual"]),
            "model": _json_float(row[model_name]),
            "baseline": _json_float(row[baseline_name]),
            "baseline_name": baseline_name,
            "baselines": {name: _json_float(row[name]) for name in baseline_names},
            "lower_95": row["lower_95"],
            "upper_95": row["upper_95"],
        })
    evaluation_chart_rows, evaluation_downsampling = bounded_chart_rows(evaluation_chart_source)
    future_chart_source = []
    for row in future_rows:
        future_chart_source.append({
            "series_role": "future_forecast_not_evaluation",
            "bar_offset": row["bar_offset"],
            "point": row["predicted_target"],
            "lower_95": row["lower_95_target"],
            "upper_95": row["upper_95_target"],
            "predicted_close": row.get("predicted_close"),
            "lower_95_close": row.get("lower_95_close"),
            "upper_95_close": row.get("upper_95_close"),
            "predicted_close_point_path": row.get("predicted_close_point_path"),
        })
    future_chart_rows, future_downsampling = bounded_chart_rows(future_chart_source)
    evaluation_unit = "cumulative log return over horizon" if c["target"] == "log_return" else "log source-price units at horizon endpoint"
    future_unit = "one-bar log return at each offset" if c["target"] == "log_return" else "log source-price units at each offset"
    chart_payload = _json_safe({
        "schema": "ztrading.model_result.chart",
        "version": CHART_PAYLOAD_VERSION,
        "model": model_name,
        "held_out": {
            "kind": "walk_forward_origin_target_rows",
            "rows": evaluation_chart_rows,
            "downsampling": evaluation_downsampling,
            "value_unit": evaluation_unit,
            "horizon_semantics": "origin is the final observed target row; target is the horizon endpoint",
            "uncertainty_semantics": "endpoint 95% target-scale interval for log-close models; null for cumulative log-return evaluation because marginal one-step intervals cannot be combined into a valid path interval",
            "statistics_scope": "metrics use every held-out origin, never downsampled chart rows",
        },
        "future": {
            "kind": "final_fit_future_forecast",
            "distinct_from_held_out_evaluation": True,
            "rows": future_chart_rows,
            "downsampling": future_downsampling,
            "target_unit": future_unit,
            "index_unit": "completed-bar offset; not a wall-clock timestamp",
            "uncertainty": {
                "level": 0.95,
                "kind": "conditional model forecast interval",
                "target_scale": c["target"],
                "close_scale_bounds_available": c["target"] == "log_close",
                "close_path_note": "log-return models expose only a compounded point path; marginal target intervals are not valid close-path bounds" if c["target"] == "log_return" else None,
            },
        },
    })
    return {
        "model": model_name,
        "market_continuity": continuity,
        "metadata": {"algorithm": "statsmodels.SARIMAX", "algorithm_version": MODEL_ALGORITHM_VERSION, "library_versions": {"statsmodels": statsmodels.__version__, "numpy": np.__version__}, "as_of": require_aware(as_of, "as_of").isoformat(), "target": c["target"], "target_transform": "log(Close[t]/Close[t-1]); stationary default" if c["target"] == "log_return" else "log(Close); differencing is performed by the configured integrated model", "forecast_index_semantics": "bar offsets only; no wall-clock timestamps are invented across market closures", "interval_semantics": "95% model forecast intervals on the configured target scale"},
        "samples": {"completed_bars": len(clean), "target_rows": len(target), "minimum_required": minimum, "initial_train": split, "purge_bars": horizon, "walk_forward_origins": len(evaluations)},
        "fit": {"family": model_name, "order": [p, d, q], "seasonal_order": [P, D, Q, s], "normalized_config": c, "all_walk_forward_converged": all(convergence), "final_converged": bool(getattr(final_fit, "mle_retvals", {}).get("converged", True)), "parameter_count": len(final_fit.params)},
        "evaluation": {"kind": "chronological expanding walk-forward", "horizon_bars": horizon, "scored_target": "cumulative log return over the forecast horizon" if c["target"] == "log_return" else "log close at the horizon endpoint", "metrics": metrics, "rows": evaluations},
        "residual_diagnostics": {"ljung_box_lag": lag, "ljung_box_statistic": _json_float(ljung["lb_stat"]), "ljung_box_pvalue": _json_float(ljung["lb_pvalue"]), "residual_count": len(residuals)},
        "future_forecast": {"distinct_from_held_out_scores": True, "rows": future_rows},
        "chart_payload": chart_payload,
        "warnings": ["Experimental statistical tool; not trading advice.", "Intervals are conditional model intervals and do not represent trading risk bounds."],
    }


def run_model(model: str, frame: pd.DataFrame, *, timeframe: str, as_of: datetime, config: dict[str, Any], market_calendar: str = "unknown") -> dict[str, Any]:
    if model == "hmm": return run_hmm(frame, timeframe=timeframe, as_of=as_of, market_calendar=market_calendar, config=config)
    if model == "outcome_probability":
        from app.libs.outcome_probability import run_outcome_probability
        return run_outcome_probability(frame, timeframe=timeframe, as_of=as_of, market_calendar=market_calendar, config=config)
    if model in AR_MODELS: return run_arima(frame, timeframe=timeframe, as_of=as_of, market_calendar=market_calendar, config=config, model_name=model)
    raise ValueError("unsupported model")
