"""Leakage-aware supervised probability study on completed OHLC bars."""
from __future__ import annotations

from datetime import datetime
import hashlib
import math
from typing import Any

import numpy as np
import pandas as pd


FEATURE_COLUMNS = [
    "prior_return",
    "realized_volatility",
    "prior_range",
    "prior_body",
    "prior_close_position",
    "prior_gap",
    "momentum_3",
    "momentum_6",
    "momentum_12",
    "range_volatility_ratio",
]


def build_outcome_frame(
    clean: pd.DataFrame,
    *,
    timeframe: str,
    horizon: int,
    sigma_window: int,
    threshold_sigma: float,
) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Build positive sigma-move labels known only at the declared endpoint."""
    from app.libs.regimes import timeframe_delta

    expected_delta = pd.Timedelta(timeframe_delta(timeframe))
    close = clean["Close"].to_numpy(dtype=float)
    opens = clean["Open"].to_numpy(dtype=float)
    highs = clean["High"].to_numpy(dtype=float)
    lows = clean["Low"].to_numpy(dtype=float)
    returns = np.full(len(clean), np.nan, dtype=float)
    returns[1:] = np.log(close[1:] / close[:-1])
    minimum_origin = max(sigma_window + 1, 13)
    records: list[dict[str, Any]] = []
    timestamps: list[pd.Timestamp] = []
    gap_excluded = 0
    zero_volatility_excluded = 0
    non_finite_excluded = 0
    candidate_origins = max(0, len(clean) - minimum_origin)
    unknown_tail = max(0, min(horizon - 1, candidate_origins))

    for origin in range(minimum_origin, len(clean) - horizon + 1):
        coverage_start = origin - sigma_window - 1
        segment = clean.index[coverage_start:origin + horizon]
        if len(segment) < 2 or not bool((segment[1:] - segment[:-1] == expected_delta).all()):
            gap_excluded += 1
            continue
        trailing = returns[origin - sigma_window:origin]
        sigma = float(np.std(trailing, ddof=0))
        if not math.isfinite(sigma) or sigma <= 1e-12:
            zero_volatility_excluded += 1
            continue
        prior = origin - 1
        prior_range = (highs[prior] - lows[prior]) / close[prior]
        close_position = .5 if highs[prior] == lows[prior] else (close[prior] - lows[prior]) / (highs[prior] - lows[prior])
        endpoint = origin + horizon - 1
        forward_return = math.log(close[endpoint] / close[prior])
        threshold = threshold_sigma * sigma * math.sqrt(horizon)
        row: dict[str, Any] = {
            "prior_return": returns[prior],
            "realized_volatility": sigma,
            "prior_range": prior_range,
            "prior_body": (close[prior] - opens[prior]) / opens[prior],
            "prior_close_position": close_position,
            "prior_gap": math.log(opens[prior] / close[prior - 1]),
            "momentum_3": float(np.sum(returns[origin - 3:origin])),
            "momentum_6": float(np.sum(returns[origin - 6:origin])),
            "momentum_12": float(np.sum(returns[origin - 12:origin])),
            "range_volatility_ratio": prior_range / sigma,
            "target": int(forward_return > threshold),
            "origin_position": origin,
            "label_position": endpoint,
            "label_endpoint": clean.index[endpoint],
            "forward_log_return": forward_return,
            "event_threshold_log_return": threshold,
        }
        numeric = [row[column] for column in FEATURE_COLUMNS] + [forward_return, threshold]
        if not np.isfinite(np.asarray(numeric, dtype=float)).all():
            non_finite_excluded += 1
            continue
        records.append(row)
        timestamps.append(clean.index[origin])

    examples = pd.DataFrame.from_records(records, index=pd.DatetimeIndex(timestamps, name="prediction_timestamp"))
    contract = {
        "target_name": "positive_sigma_move",
        "positive_event": f"log(Close[t+{horizon - 1}] / Close[t-1]) > {threshold_sigma} * trailing_sigma_{sigma_window}[t-1] * sqrt({horizon})",
        "negative_event": "not modeled; class 0 means only that the stated positive threshold was not exceeded",
        "prediction_timestamp": "bar-open t, immediately after completed bar t-1; stored timestamps are explicitly interpreted as bar_open",
        "label_endpoint": f"Close of bar t+{horizon - 1}; exactly {horizon} stored bar intervals after Close[t-1]",
        "reference_price": "Close[t-1]",
        "threshold_units": "log return; trailing sigma is population standard deviation of one-bar log returns ending at t-1",
        "feature_columns": FEATURE_COLUMNS,
        "feature_units": {
            "prior_return": "log return",
            "realized_volatility": "log return per bar",
            "prior_range": "fraction of prior close",
            "prior_body": "fraction of prior open",
            "prior_close_position": "ratio [0,1] (0.5 for a zero-range prior bar)",
            "prior_gap": "log return",
            "momentum_3": "3-bar cumulative log return",
            "momentum_6": "6-bar cumulative log return",
            "momentum_12": "12-bar cumulative log return",
            "range_volatility_ratio": "dimensionless ratio",
        },
        "source_policy": "OHLC only; volume/open interest are not used in v1 and delta features remain disabled because their units/reset semantics are unresolved",
        "gap_policy": "require exact stored timeframe cadence from the full sigma feature window through the label endpoint; exclude discontinuities without calling exchange closures corrupt",
        "unknown_tail_policy": "origins without a complete H-bar endpoint are excluded, never assigned class 0",
        "zero_volatility_policy": "exclude rows whose trailing sigma is non-finite or <= 1e-12",
        "exclusions": {
            "warmup_rows": min(len(clean), minimum_origin),
            "candidate_origins_after_warmup": candidate_origins,
            "unknown_tail_rows": unknown_tail,
            "cadence_gap_rows": gap_excluded,
            "zero_volatility_rows": zero_volatility_excluded,
            "non_finite_rows": non_finite_excluded,
            "eligible_rows": len(examples),
        },
    }
    return examples, contract


def probability_metrics(target: np.ndarray, probability: np.ndarray) -> dict[str, Any]:
    from sklearn.metrics import brier_score_loss, log_loss, roc_auc_score

    y = np.asarray(target, dtype=int)
    p = np.clip(np.asarray(probability, dtype=float), 1e-12, 1 - 1e-12)
    auc = float(roc_auc_score(y, p)) if len(np.unique(y)) == 2 else None
    return {
        "brier": float(brier_score_loss(y, p)),
        "log_loss": float(log_loss(y, p, labels=[0, 1])),
        "roc_auc": auc,
        "roc_auc_status": "defined" if auc is not None else "undefined_single_class_test_rows",
        "prevalence": float(y.mean()),
        "samples": int(len(y)),
    }


def reliability_bins(target: np.ndarray, probability: np.ndarray, bins: int = 10) -> list[dict[str, Any]]:
    y = np.asarray(target, dtype=int)
    p = np.clip(np.asarray(probability, dtype=float), 0, 1)
    assigned = np.minimum((p * bins).astype(int), bins - 1)
    rows = []
    for bin_index in range(bins):
        mask = assigned == bin_index
        rows.append({
            "bin": bin_index + 1,
            "lower": bin_index / bins,
            "upper": (bin_index + 1) / bins,
            "count": int(mask.sum()),
            "mean_probability": float(p[mask].mean()) if mask.any() else None,
            "observed_prevalence": float(y[mask].mean()) if mask.any() else None,
        })
    return rows


def _fit_platt(probability: np.ndarray, target: np.ndarray, seed: int) -> Any:
    from sklearn.linear_model import LogisticRegression

    clipped = np.clip(np.asarray(probability, dtype=float), 1e-8, 1 - 1e-8)
    logits = np.log(clipped / (1 - clipped)).reshape(-1, 1)
    calibrator = LogisticRegression(C=1.0, solver="lbfgs", random_state=seed, max_iter=1_000)
    calibrator.fit(logits, target)
    return calibrator


def _apply_platt(calibrator: Any, probability: np.ndarray) -> np.ndarray:
    clipped = np.clip(np.asarray(probability, dtype=float), 1e-8, 1 - 1e-8)
    logits = np.log(clipped / (1 - clipped)).reshape(-1, 1)
    return calibrator.predict_proba(logits)[:, 1]


def run_outcome_probability(frame: pd.DataFrame, *, timeframe: str, as_of: datetime, config: dict[str, Any], market_calendar: str = "unknown") -> dict[str, Any]:
    try:
        import sklearn
        from sklearn.ensemble import HistGradientBoostingClassifier
        from sklearn.linear_model import LogisticRegression
        from sklearn.pipeline import make_pipeline
        from sklearn.preprocessing import StandardScaler
    except ImportError as exc:
        raise RuntimeError("dependency_unavailable:scikit-learn is required") from exc

    from app.libs.regimes import require_aware
    from app.libs.statistical_models import (
        CHART_PAYLOAD_VERSION,
        FEATURE_VERSION,
        MODEL_ALGORITHM_VERSION,
        _json_safe,
        bounded_chart_rows,
        prepare_model_frame,
    )
    from app.schemas.statistical_model import OutcomeProbabilityConfig

    try:
        c = OutcomeProbabilityConfig.model_validate(config).model_dump()
    except Exception as exc:
        raise ValueError(str(exc)) from exc
    clean = prepare_model_frame(frame, timeframe=timeframe, as_of=as_of, market_calendar=market_calendar)
    continuity = clean.attrs["market_continuity"]
    examples, target_contract = build_outcome_frame(
        clean,
        timeframe=timeframe,
        horizon=c["horizon"],
        sigma_window=c["sigma_window"],
        threshold_sigma=c["threshold_sigma"],
    )
    minimum_rows = max(300, c["outer_folds"] * 40 + 180)
    if len(examples) < minimum_rows:
        raise ValueError(f"outcome probability study requires at least {minimum_rows} eligible observations")
    if examples["target"].nunique() < 2:
        raise ValueError("outcome probability target has a single class across all eligible observations")

    first_test = max(180, int(math.floor(len(examples) * .5)))
    blocks = [block for block in np.array_split(np.arange(first_test, len(examples)), c["outer_folds"]) if len(block)]
    if len(blocks) != c["outer_folds"] or min(map(len, blocks)) < 30:
        raise ValueError("outcome probability outer test folds are too small")

    model_specs = {
        "logistic_regression": lambda: make_pipeline(
            StandardScaler(),
            LogisticRegression(C=.5, solver="lbfgs", max_iter=1_000, random_state=c["seed"]),
        ),
        "hist_gradient_boosting": lambda: HistGradientBoostingClassifier(
            max_depth=3,
            learning_rate=.05,
            max_iter=200,
            early_stopping=False,
            random_state=c["seed"],
        ),
    }
    final_predictions: dict[str, list[np.ndarray]] = {name: [] for name in model_specs}
    raw_predictions: dict[str, list[np.ndarray]] = {name: [] for name in model_specs}
    baseline_predictions: list[np.ndarray] = []
    targets: list[np.ndarray] = []
    fold_rows: list[dict[str, Any]] = []
    prediction_rows: list[dict[str, Any]] = []
    common_timestamps: list[str] = []

    for fold_number, block in enumerate(blocks, start=1):
        test = examples.iloc[block]
        test_origin = int(test["origin_position"].iloc[0])
        prior_unpurged = examples.iloc[:int(block[0])]
        prior = prior_unpurged.loc[prior_unpurged["label_position"] < test_origin]
        outer_purged = len(prior_unpurged) - len(prior)
        calibration_count = max(40, int(math.floor(len(prior) * c["calibration_fraction"])))
        if len(prior) - calibration_count < 120:
            raise ValueError("outcome probability fold has too few model-training rows before calibration")
        calibration = prior.iloc[-calibration_count:]
        calibration_origin = int(calibration["origin_position"].iloc[0])
        train_unpurged = prior.iloc[:-calibration_count]
        train = train_unpurged.loc[train_unpurged["label_position"] < calibration_origin]
        inner_purged = len(train_unpurged) - len(train)
        if len(train) < 120:
            raise ValueError("outcome probability fold has too few rows after the inner horizon purge")
        if train["target"].nunique() < 2:
            raise ValueError(f"outcome probability fold {fold_number} training rows have a single class")

        variance = np.var(train[FEATURE_COLUMNS].to_numpy(dtype=float), axis=0)
        active_columns = [column for column, value in zip(FEATURE_COLUMNS, variance) if math.isfinite(float(value)) and value > 1e-12]
        constant_columns = [column for column in FEATURE_COLUMNS if column not in active_columns]
        if not active_columns:
            raise ValueError(f"outcome probability fold {fold_number} has only constant training features")
        x_train = train[active_columns].to_numpy(dtype=float)
        x_calibration = calibration[active_columns].to_numpy(dtype=float)
        x_test = test[active_columns].to_numpy(dtype=float)
        y_train = train["target"].to_numpy(dtype=int)
        y_calibration = calibration["target"].to_numpy(dtype=int)
        y_test = test["target"].to_numpy(dtype=int)
        frequency = float(y_train.mean())
        baseline_probability = np.full(len(test), frequency, dtype=float)
        baseline_predictions.append(baseline_probability)
        targets.append(y_test)
        timestamp_strings = [timestamp.isoformat() for timestamp in test.index]
        common_timestamps.extend(timestamp_strings)
        fold_model_probabilities: dict[str, np.ndarray] = {}
        fold_raw_probabilities: dict[str, np.ndarray] = {}
        fold_calibrated_probabilities: dict[str, np.ndarray | None] = {}
        fold_calibration_status: dict[str, str] = {}

        for model_name, factory in model_specs.items():
            model = factory()
            model.fit(x_train, y_train)
            calibration_raw = model.predict_proba(x_calibration)[:, 1]
            test_raw = model.predict_proba(x_test)[:, 1]
            calibration_counts = np.bincount(y_calibration, minlength=2)
            calibration_eligible = len(calibration) >= 60 and bool(np.all(calibration_counts >= 10))
            if calibration_eligible:
                test_probability = _apply_platt(_fit_platt(calibration_raw, y_calibration, c["seed"]), test_raw)
                calibration_status = "platt_calibrated_on_independent_past_holdout"
            else:
                test_probability = test_raw
                calibration_status = "uncalibrated_insufficient_holdout_samples_or_classes"
            if not np.isfinite(test_probability).all() or np.any((test_probability < 0) | (test_probability > 1)):
                raise ValueError(f"{model_name} produced invalid probabilities")
            raw_predictions[model_name].append(test_raw)
            final_predictions[model_name].append(test_probability)
            fold_model_probabilities[model_name] = test_probability
            fold_raw_probabilities[model_name] = test_raw
            fold_calibrated_probabilities[model_name] = test_probability if calibration_eligible else None
            fold_calibration_status[model_name] = calibration_status
            fold_rows.append({
                "fold": fold_number,
                "model": model_name,
                "train_rows": len(train),
                "calibration_rows": len(calibration),
                "test_rows": len(test),
                "train_class_0": int((y_train == 0).sum()),
                "train_class_1": int((y_train == 1).sum()),
                "calibration_class_0": int(calibration_counts[0]),
                "calibration_class_1": int(calibration_counts[1]),
                "test_class_0": int((y_test == 0).sum()),
                "test_class_1": int((y_test == 1).sum()),
                "calibration_status": calibration_status,
                "active_features": len(active_columns),
                "constant_features_dropped": constant_columns,
                "outer_purged_rows": outer_purged,
                "inner_purged_rows": inner_purged,
                "train_last_label_endpoint": train["label_endpoint"].iloc[-1].isoformat(),
                "calibration_first_prediction": calibration.index[0].isoformat(),
                "calibration_last_label_endpoint": calibration["label_endpoint"].iloc[-1].isoformat(),
                "test_first_prediction": test.index[0].isoformat(),
                "test_last_prediction": test.index[-1].isoformat(),
                "test_timestamp_hash": hashlib.sha256("\n".join(timestamp_strings).encode()).hexdigest(),
                "metrics": probability_metrics(y_test, test_probability),
                "uncalibrated_metrics": probability_metrics(y_test, test_raw),
                "frequency_baseline_metrics": probability_metrics(y_test, baseline_probability),
            })

        for row_number, (timestamp, (_, source_row)) in enumerate(zip(test.index, test.iterrows())):
            prediction_rows.append({
                "fold": fold_number,
                "prediction_timestamp": timestamp.isoformat(),
                "label_endpoint": source_row["label_endpoint"].isoformat(),
                "target": int(source_row["target"]),
                "forward_log_return": float(source_row["forward_log_return"]),
                "event_threshold_log_return": float(source_row["event_threshold_log_return"]),
                "frequency_baseline_probability": float(baseline_probability[row_number]),
                "logistic_regression_probability": float(fold_model_probabilities["logistic_regression"][row_number]),
                "hist_gradient_boosting_probability": float(fold_model_probabilities["hist_gradient_boosting"][row_number]),
                "logistic_regression_raw_probability": float(fold_raw_probabilities["logistic_regression"][row_number]),
                "hist_gradient_boosting_raw_probability": float(fold_raw_probabilities["hist_gradient_boosting"][row_number]),
                "logistic_regression_calibrated_probability": None if fold_calibrated_probabilities["logistic_regression"] is None else float(fold_calibrated_probabilities["logistic_regression"][row_number]),
                "hist_gradient_boosting_calibrated_probability": None if fold_calibrated_probabilities["hist_gradient_boosting"] is None else float(fold_calibrated_probabilities["hist_gradient_boosting"][row_number]),
                "logistic_regression_calibration_status": fold_calibration_status["logistic_regression"],
                "hist_gradient_boosting_calibration_status": fold_calibration_status["hist_gradient_boosting"],
            })

    all_targets = np.concatenate(targets)
    all_baseline = np.concatenate(baseline_predictions)
    baseline_metrics = probability_metrics(all_targets, all_baseline)
    comparison = []
    reliability: dict[str, list[dict[str, Any]]] = {}
    raw_reliability: dict[str, list[dict[str, Any]]] = {}
    for model_name in model_specs:
        combined = np.concatenate(final_predictions[model_name])
        combined_raw = np.concatenate(raw_predictions[model_name])
        metrics = probability_metrics(all_targets, combined)
        raw_metrics = probability_metrics(all_targets, combined_raw)
        comparison.append({
            "model": model_name,
            **metrics,
            "uncalibrated_brier": raw_metrics["brier"],
            "uncalibrated_log_loss": raw_metrics["log_loss"],
            "brier_delta_vs_frequency": metrics["brier"] - baseline_metrics["brier"],
            "log_loss_delta_vs_frequency": metrics["log_loss"] - baseline_metrics["log_loss"],
        })
        reliability[model_name] = reliability_bins(all_targets, combined)
        raw_reliability[model_name] = reliability_bins(all_targets, combined_raw)

    timestamp_hash = hashlib.sha256("\n".join(common_timestamps).encode()).hexdigest()
    chart_source_rows = []
    for row in prediction_rows:
        chart_source_rows.append({
            "fold": row["fold"],
            "prediction_timestamp": row["prediction_timestamp"],
            "label_endpoint": row["label_endpoint"],
            "observed": row["target"],
            "baseline": row["frequency_baseline_probability"],
            "predicted": {
                "logistic_regression": row["logistic_regression_probability"],
                "hist_gradient_boosting": row["hist_gradient_boosting_probability"],
            },
            "calibrated": {
                "logistic_regression": row["logistic_regression_calibrated_probability"],
                "hist_gradient_boosting": row["hist_gradient_boosting_calibrated_probability"],
            },
            "raw": {
                "logistic_regression": row["logistic_regression_raw_probability"],
                "hist_gradient_boosting": row["hist_gradient_boosting_raw_probability"],
            },
            "calibration_status": {
                "logistic_regression": row["logistic_regression_calibration_status"],
                "hist_gradient_boosting": row["hist_gradient_boosting_calibration_status"],
            },
            "forward_log_return": row["forward_log_return"],
            "event_threshold_log_return": row["event_threshold_log_return"],
        })
    chart_rows, chart_downsampling = bounded_chart_rows(chart_source_rows)
    reliability_rows = []
    for model_name in model_specs:
        for variant, bins in (("predicted", reliability[model_name]), ("raw", raw_reliability[model_name])):
            for row in bins:
                reliability_rows.append({"model": model_name, "variant": variant, **row})
        calibrated_key = f"{model_name}_calibrated_probability"
        calibrated_rows = [row for row in prediction_rows if row[calibrated_key] is not None]
        if calibrated_rows:
            calibrated_targets = np.asarray([row["target"] for row in calibrated_rows], dtype=int)
            calibrated_probabilities = np.asarray([row[calibrated_key] for row in calibrated_rows], dtype=float)
            for row in reliability_bins(calibrated_targets, calibrated_probabilities):
                reliability_rows.append({
                    "model": model_name,
                    "variant": "calibrated_eligible_only",
                    "eligible_rows": len(calibrated_rows),
                    **row,
                })
    for row in reliability_bins(all_targets, all_baseline):
        reliability_rows.append({"model": "frequency_baseline", "variant": "baseline", **row})
    chart_payload = _json_safe({
        "schema": "ztrading.model_result.chart",
        "version": CHART_PAYLOAD_VERSION,
        "model": "outcome_probability",
        "probability_rows": {
            "kind": "common_outer_test_rows",
            "rows": chart_rows,
            "downsampling": chart_downsampling,
            "probability_unit": "probability [0,1]",
            "observed_unit": "binary event indicator {0,1}",
            "predicted_semantics": "reported probability after independent past-holdout Platt calibration when eligible, otherwise raw probability",
            "calibrated_semantics": "null when the fold calibration eligibility rule was not met",
            "statistics_scope": "metrics and reliability use all common outer-test rows, never downsampled chart rows",
        },
        "reliability": {
            "rows": reliability_rows,
            "bins": 10,
            "binning": "fixed-width probability bins; upper endpoint 1.0 is included in the final bin",
            "variants": "predicted uses every common row and falls back to raw when calibration is unavailable; calibrated_eligible_only excludes unavailable calibration rows; raw and frequency_baseline remain explicit",
            "statistics_scope": "full_unsampled_common_outer_test_rows",
        },
    })
    return {
        "model": "outcome_probability",
        "metadata": {
            "study": "binary completed-bar outcome probability",
            "models": ["logistic_regression", "hist_gradient_boosting"],
            "algorithm_version": MODEL_ALGORITHM_VERSION,
            "feature_version": FEATURE_VERSION,
            "library_versions": {"scikit_learn": sklearn.__version__, "numpy": np.__version__},
            "as_of": require_aware(as_of, "as_of").isoformat(),
            "hyperparameter_policy": "fixed bounded v1 settings; no outer-test tuning or threshold selection",
            "logistic_preprocessing": "StandardScaler is fit inside each fold on model-training rows only; constant features are detected from those same rows and dropped for both models",
            "hist_gradient_boosting_early_stopping": False,
            "seed": c["seed"],
        },
        "target_contract": {**target_contract, "market_continuity": continuity},
        "samples": {
            "completed_bars": len(clean),
            "eligible_examples": len(examples),
            "outer_folds": len(blocks),
            "common_test_rows": len(all_targets),
            "common_test_timestamp_hash": timestamp_hash,
            "test_rows_identical_for_both_models": True,
        },
        "evaluation": {
            "kind": "expanding chronological outer folds with train/calibration/test horizon purges",
            "outer_test_isolation": "outer test labels, features, scaler statistics, hyperparameters, calibration, and thresholds are never read before scoring; no classification threshold is selected",
            "calibration_policy": "Platt sigmoid uses only an independent chronological past holdout with >=60 rows and >=10 of each class; otherwise raw probabilities are reported explicitly",
            "frequency_baseline_metrics": baseline_metrics,
            "folds": fold_rows,
            "comparison": comparison,
            "reliability_bins": reliability,
            "prediction_rows": prediction_rows,
        },
        "chart_payload": chart_payload,
        "warnings": [
            "Experimental probability study; not a profitable-trade, TP-first, or intrabar-event probability.",
            "Class 0 is only the complement of the stated positive close-to-close event, not an opposite-direction barrier event.",
            "No accuracy-only score, profitability claim, transaction-cost simulation, or classification threshold is reported.",
        ],
    }
