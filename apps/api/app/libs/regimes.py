"""Deterministic, leakage-aware building blocks for OHLC regime exploration.

Stored timestamps are interpreted as UTC bar-open instants.  A bar is complete only
when ``timestamp + timeframe <= as_of``.  All model features at row *t* use data
available strictly before *t*; forward returns are descriptive outcomes, never
predictors.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import math
import re
from typing import Iterable

import numpy as np
import pandas as pd

_TIMEFRAME = re.compile(r"^([1-9][0-9]{0,5})([smhdw])$")
REQUIRED = ("Open", "High", "Low", "Close")
VOLATILITY_BUCKETS = ("low", "normal", "high")
STATE_ORDER = tuple(
    f"{volatility}_vol_{structure}"
    for volatility in VOLATILITY_BUCKETS
    for structure in ("range", "trend")
)


def timeframe_delta(value: str) -> timedelta:
    match = _TIMEFRAME.fullmatch(value)
    if not match:
        raise ValueError("timeframe must be an integer followed by s, m, h, d, or w")
    amount = int(match.group(1))
    unit = {"s": "seconds", "m": "minutes", "h": "hours", "d": "days", "w": "weeks"}[match.group(2)]
    delta = timedelta(**{unit: amount})
    if delta > timedelta(days=7):
        raise ValueError("timeframe cannot exceed 7 days")
    return delta


def require_aware(value: datetime, name: str = "timestamp") -> datetime:
    if value.tzinfo is None or value.utcoffset() is None:
        raise ValueError(f"{name} must include a timezone")
    return value.astimezone(timezone.utc)


def _normalized_ohlc_index(frame: pd.DataFrame) -> pd.DataFrame:
    """Normalize aware instants to UTC while rejecting ambiguous naive timestamps."""
    result = frame.copy()
    parsed: list[pd.Timestamp | pd.NaT] = []
    for value in result.index:
        try:
            timestamp = pd.Timestamp(value)
        except (TypeError, ValueError):
            parsed.append(pd.NaT)
            continue
        if pd.isna(timestamp):
            parsed.append(pd.NaT)
            continue
        if timestamp.tzinfo is None or timestamp.utcoffset() is None:
            raise ValueError("OHLC timestamps must include a timezone")
        parsed.append(timestamp.tz_convert("UTC"))
    index = pd.DatetimeIndex(parsed)
    result.index = index
    result = result.loc[~result.index.isna()].sort_index(kind="stable")
    return result


def completed_ohlc(frame: pd.DataFrame, timeframe: str, as_of: datetime) -> pd.DataFrame:
    """Normalize UTC index and retain bars whose close instant is at/before as_of."""
    cutoff = pd.Timestamp(require_aware(as_of, "as_of"))
    delta = timeframe_delta(timeframe)
    result = _normalized_ohlc_index(frame)
    return result.loc[result.index + delta <= cutoff]


def _valid_ohlc_mask(frame: pd.DataFrame) -> pd.Series:
    if any(column not in frame for column in REQUIRED):
        return pd.Series(False, index=frame.index)
    numeric = frame.loc[:, REQUIRED].apply(pd.to_numeric, errors="coerce")
    finite = pd.Series(np.isfinite(numeric.to_numpy()).all(axis=1), index=frame.index)
    structural = (
        (numeric["High"] >= numeric[["Open", "Close", "Low"]].max(axis=1))
        & (numeric["Low"] <= numeric[["Open", "Close", "High"]].min(axis=1))
        & (numeric.loc[:, REQUIRED] > 0).all(axis=1)
    )
    return finite & structural


def quality_report(frame: pd.DataFrame, timeframe: str) -> dict[str, int | str]:
    """Report corrupt rows and short in-session gaps.

    Missing bars are counted only for short gaps (up to six intervals) within one
    UTC calendar day. Overnight, weekend, holiday, and other long closures are not
    labelled corruption without an exchange calendar.
    """
    delta = pd.Timedelta(timeframe_delta(timeframe))
    duplicates = int(frame.index.duplicated(keep=False).sum())
    numeric = frame.loc[:, [c for c in REQUIRED if c in frame]].apply(pd.to_numeric, errors="coerce")
    if len(numeric.columns) != len(REQUIRED):
        nonfinite = len(frame)
        invalid = len(frame)
    else:
        finite = pd.Series(np.isfinite(numeric.to_numpy()).all(axis=1), index=frame.index)
        valid = _valid_ohlc_mask(frame)
        nonfinite = int((~finite).sum())
        invalid = int((finite & ~valid).sum())
    unique = pd.DatetimeIndex(frame.index).drop_duplicates().sort_values()
    missing = 0
    for left, right in zip(unique[:-1], unique[1:]):
        gap = right - left
        if left.date() == right.date() and delta < gap <= 6 * delta and gap % delta == pd.Timedelta(0):
            missing += int(gap / delta) - 1
    return {
        "timestamp_semantics": "bar_open_utc",
        "duplicate_rows": duplicates,
        "nonfinite_rows": nonfinite,
        "invalid_ohlc_rows": invalid,
        "corrupt_rows_excluding_duplicates": nonfinite + invalid,
        "missing_expected_bars": missing,
        "missing_bar_scope": "short_same_utc_day_gap_warning_only; closures_unknown_not_corruption",
    }


def lagged_features(frame: pd.DataFrame, volatility_window: int = 20) -> pd.DataFrame:
    """Build deterministic predictors available before each indexed bar."""
    if volatility_window < 2:
        raise ValueError("volatility_window must be at least 2")
    prices = frame.loc[:, REQUIRED].astype(float)
    previous = prices.shift(1)
    previous_close = prices["Close"].shift(1)
    past_return = np.log(prices["Close"] / prices["Close"].shift(1)).shift(1)
    features = pd.DataFrame(index=prices.index)
    features["return_lag1"] = past_return
    features["range_lag1"] = ((previous["High"] - previous["Low"]) / previous_close).replace([np.inf, -np.inf], np.nan)
    features["body_lag1"] = ((previous["Close"] - previous["Open"]) / previous["Open"]).replace([np.inf, -np.inf], np.nan)
    features["volatility"] = past_return.rolling(volatility_window, min_periods=volatility_window).std(ddof=0)
    directional_move = past_return.rolling(volatility_window, min_periods=volatility_window).sum().abs()
    path_length = past_return.abs().rolling(volatility_window, min_periods=volatility_window).sum()
    efficiency = (directional_move / path_length).replace([np.inf, -np.inf], np.nan)
    features["trend_efficiency"] = efficiency.where(path_length != 0, 0.0)
    return features


def calibration_labels(volatility: pd.Series, calibration_count: int, low_q: float = .33, high_q: float = .67) -> tuple[pd.Series, dict[str, float]]:
    """Fit thresholds on the calibration prefix only, then label all rows."""
    if not 0 < low_q < high_q < 1:
        raise ValueError("quantiles must satisfy 0 < low < high < 1")
    if calibration_count < 2 or calibration_count > len(volatility):
        raise ValueError("calibration_count is outside the available sample")
    calibration = volatility.iloc[:calibration_count].dropna()
    if calibration.empty:
        raise ValueError("calibration sample has no finite volatility observations")
    low = float(calibration.quantile(low_q))
    high = float(calibration.quantile(high_q))
    if not math.isfinite(low + high):
        raise ValueError("calibration thresholds are not finite")
    labels = pd.Series(pd.NA, index=volatility.index, dtype="string")
    valid = volatility.notna()
    labels.loc[valid & (volatility <= low)] = "low"
    labels.loc[valid & (volatility > low) & (volatility <= high)] = "normal"
    labels.loc[valid & (volatility > high)] = "high"
    return labels, {"low": low, "high": high}


def deterministic_states(
    features: pd.DataFrame,
    calibration_count: int,
    *,
    low_q: float = .33,
    high_q: float = .67,
    trend_q: float = .5,
) -> tuple[pd.Series, dict[str, float]]:
    """Fit volatility and structure thresholds on calibration rows only."""
    volatility, volatility_thresholds = calibration_labels(
        features["volatility"], calibration_count, low_q=low_q, high_q=high_q
    )
    calibration_efficiency = features["trend_efficiency"].iloc[:calibration_count].dropna()
    if calibration_efficiency.empty:
        raise ValueError("calibration sample has no finite trend-efficiency observations")
    trend_threshold = float(calibration_efficiency.quantile(trend_q))
    if not math.isfinite(trend_threshold):
        raise ValueError("trend-efficiency threshold is not finite")
    states = pd.Series(pd.NA, index=features.index, dtype="string")
    valid = volatility.notna() & features["trend_efficiency"].notna()
    structure = pd.Series("range", index=features.index, dtype="string")
    structure.loc[features["trend_efficiency"] > trend_threshold] = "trend"
    states.loc[valid] = volatility.loc[valid] + "_vol_" + structure.loc[valid]
    return states, {
        "volatility_low": volatility_thresholds["low"],
        "volatility_high": volatility_thresholds["high"],
        "trend_efficiency": trend_threshold,
    }


def forward_returns(close: pd.Series, horizons: Iterable[int]) -> pd.DataFrame:
    """Prior-close to future-close outcomes from a bar-open decision point.

    Horizon one is Close[t] / Close[t-1] - 1. Horizons count subsequent stored
    observations, not uniform wall-clock intervals; market closures are not gaps.
    """
    output = pd.DataFrame(index=close.index)
    prior_close = close.shift(1)
    for horizon in sorted(set(int(h) for h in horizons)):
        if horizon < 1:
            raise ValueError("forward horizons must be positive")
        output[f"forward_return_{horizon}"] = close.shift(-(horizon - 1)) / prior_close - 1.0
    return output


def state_statistics(labels: pd.Series) -> dict[str, object]:
    valid = labels.dropna().astype(str)
    total = len(valid)
    occupancy = {state: (int((valid == state).sum()) / total if total else 0.0) for state in STATE_ORDER}
    transitions = {a: {b: 0 for b in STATE_ORDER} for a in STATE_ORDER}
    for left, right in zip(valid.iloc[:-1], valid.iloc[1:]):
        if left in transitions and right in transitions[left]:
            transitions[left][right] += 1
    dwell = {state: [] for state in STATE_ORDER}
    if total:
        current, length = valid.iloc[0], 1
        for value in valid.iloc[1:]:
            if value == current:
                length += 1
            else:
                if current in dwell: dwell[current].append(length)
                current, length = value, 1
        if current in dwell: dwell[current].append(length)
    dwell_summary = {
        state: {
            "runs": len(values),
            "mean_bars": (float(np.mean(values)) if values else 0.0),
            "median_bars": (float(np.median(values)) if values else 0.0),
            "p90_bars": (float(np.quantile(values, .9)) if values else 0.0),
            "max_bars": (max(values) if values else 0),
        }
        for state, values in dwell.items()
    }
    transition_probabilities = {}
    for state, destinations in transitions.items():
        row_total = sum(destinations.values())
        transition_probabilities[state] = {
            destination: (count / row_total if row_total else 0.0)
            for destination, count in destinations.items()
        }
    return {
        "occupancy": occupancy,
        "dwell": dwell_summary,
        "transitions": transitions,
        "transition_probabilities": transition_probabilities,
    }


def conditional_forward_returns(
    labels: pd.Series,
    outcomes: pd.DataFrame,
) -> dict[str, dict[str, dict[str, float | int]]]:
    """Summarize descriptive outcomes without treating unknown tails as zero."""
    summary: dict[str, dict[str, dict[str, float | int]]] = {}
    for state in STATE_ORDER:
        state_mask = labels == state
        state_rows = int(state_mask.sum())
        by_horizon: dict[str, dict[str, float | int]] = {}
        for column in outcomes:
            values = outcomes.loc[state_mask, column].dropna().astype(float)
            by_horizon[column.removeprefix("forward_return_")] = {
                "count": len(values),
                "unknown": state_rows - len(values),
                "mean": float(values.mean()) if len(values) else 0.0,
                "median": float(values.median()) if len(values) else 0.0,
                "positive_rate": float((values > 0).mean()) if len(values) else 0.0,
            }
        summary[state] = by_horizon
    return summary


@dataclass(frozen=True)
class WalkForwardSplit:
    train_start: int
    train_end: int
    test_start: int
    test_end: int


def purged_walk_forward(n_samples: int, min_train: int, test_size: int, horizon: int, step: int | None = None) -> list[WalkForwardSplit]:
    """Expanding chronological splits; purge ensures train outcomes end before test."""
    if min(n_samples, min_train, test_size, horizon) < 1:
        raise ValueError("split sizes and horizon must be positive")
    step = test_size if step is None else step
    if step < 1:
        raise ValueError("step must be positive")
    splits = []
    test_start = min_train + horizon
    while test_start < n_samples:
        test_end = min(test_start + test_size, n_samples)
        train_end = test_start - horizon
        if train_end >= min_train:
            splits.append(WalkForwardSplit(0, train_end, test_start, test_end))
        test_start += step
    return splits


def baseline_predictions(train: pd.Series, test: pd.Series) -> dict[str, list[float]]:
    clean = train.dropna().astype(float)
    if clean.empty:
        raise ValueError("baseline training sample is empty")
    return {"naive_zero": [0.0] * len(test), "train_mean": [float(clean.mean())] * len(test)}


def guard_model_sample(model: str, sample_count: int, *, ar_order: int = 1, ma_order: int = 0, states: int = 3) -> None:
    """Fail early for future HMM/ARIMA adapters; no optional model dependency needed."""
    name = model.lower()
    if name == "hmm":
        if not 2 <= states <= 12 or sample_count < max(500, states * 50):
            raise ValueError("HMM requires 2..12 states and at least max(500, states*50) samples")
    elif name == "arima":
        parameter_count = ar_order + ma_order + 1
        if min(ar_order, ma_order) < 0 or ar_order + ma_order > 20 or sample_count < max(200, 20 * parameter_count):
            raise ValueError("ARIMA order/sample guard failed")
    else:
        raise ValueError("unsupported guarded model")


def build_regime_analysis(frame: pd.DataFrame, *, timeframe: str, as_of: datetime, calibration_fraction: float, volatility_window: int, horizons: list[int]) -> dict[str, object]:
    if not .2 <= calibration_fraction <= .8:
        raise ValueError("calibration_fraction must be between 0.2 and 0.8")
    if not horizons:
        raise ValueError("at least one forward horizon is required")
    normalized = _normalized_ohlc_index(frame)
    completed = completed_ohlc(normalized, timeframe, as_of)
    quality = quality_report(completed, timeframe)
    quality["invalid_timestamp_rows"] = len(frame) - len(normalized)
    quality["incomplete_rows"] = len(normalized) - len(completed)
    quality["duplicate_policy"] = "stable_timestamp_sort_then_keep_last"
    quality["invalid_ohlc_policy"] = "exclude_from_modelling"
    quality["invalid_timestamp_policy"] = "exclude_unparseable_and_reject_timezone_naive"
    modelling = completed.loc[~completed.index.duplicated(keep="last")]
    modelling = modelling.loc[_valid_ohlc_mask(modelling)]
    minimum_bars = max(100, math.ceil((volatility_window + 20) / calibration_fraction))
    if len(modelling) < minimum_bars:
        raise ValueError(f"at least {minimum_bars} valid completed bars are required")
    quality["sample_guard_minimum_bars"] = minimum_bars
    quality["recommended_bars"] = 500
    quality["sample_warning"] = (
        "sample is below the recommended 500 bars; interpret summaries cautiously"
        if len(modelling) < 500 else None
    )
    features = lagged_features(modelling, volatility_window)
    calibration_count = max(2, int(len(features) * calibration_fraction))
    labels, thresholds = deterministic_states(features, calibration_count)
    outcomes = forward_returns(modelling["Close"].astype(float), horizons)
    # Baseline fitting is horizon-purged: no calibration target may reach into
    # evaluation. Baselines are evaluation references, not regime predictors.
    primary_horizon = min(horizons)
    target = outcomes[f"forward_return_{primary_horizon}"]
    baseline_train_end = max(0, calibration_count - primary_horizon)
    baseline_train = target.iloc[:baseline_train_end].dropna()
    baseline_test = target.iloc[calibration_count:].dropna()
    baseline_metrics: dict[str, object] = {
        "horizon": primary_horizon,
        "train_count": len(baseline_train),
        "evaluation_count": len(baseline_test),
        "purged_bars": primary_horizon,
        "mae": {},
    }
    if not baseline_train.empty and not baseline_test.empty:
        predictions = baseline_predictions(baseline_train, baseline_test)
        actual = baseline_test.to_numpy(dtype=float)
        baseline_metrics["mae"] = {
            name: float(np.mean(np.abs(actual - np.asarray(values))))
            for name, values in predictions.items()
        }
    rows = []
    for position, timestamp in enumerate(modelling.index):
        row = {
            "timestamp": timestamp.isoformat(),
            "phase": "calibration_ex_post" if position < calibration_count else "evaluation",
            "state": (None if pd.isna(labels.loc[timestamp]) else str(labels.loc[timestamp])),
        }
        for column in features:
            value = features.at[timestamp, column]
            row[column] = None if pd.isna(value) or not np.isfinite(value) else float(value)
        for column in outcomes:
            value = outcomes.at[timestamp, column]
            row[column] = None if pd.isna(value) or not np.isfinite(value) else float(value)
        rows.append(row)
    evaluation_start = calibration_count
    evaluation_labels = labels.iloc[evaluation_start:]
    evaluation_outcomes = outcomes.iloc[evaluation_start:]
    statistics = state_statistics(evaluation_labels)
    statistics["conditional_forward_returns"] = conditional_forward_returns(
        evaluation_labels, evaluation_outcomes
    )
    test_size = max(1, (len(modelling) - calibration_count) // 3)
    split_manifest = [
        {
            "train_start": split.train_start,
            "train_end_exclusive": split.train_end,
            "test_start": split.test_start,
            "test_end_exclusive": split.test_end,
            "purge_bars": max(horizons),
        }
        for split in purged_walk_forward(
            len(modelling), calibration_count, test_size, max(horizons)
        )
    ]
    return {
        "contract": {"timezone": "UTC", "timestamp_semantics": "bar_open", "completed_bar_rule": "bar_open + timeframe <= as_of", "as_of": require_aware(as_of, "as_of").isoformat()},
        "semantics": {
            "features_and_states": "features use prior observations only; calibration-prefix states are ex-post because their thresholds use the full calibration prefix, while evaluation states use frozen train-only thresholds",
            "summaries": "descriptive evaluation-window associations, not evidence of profitability or predictive skill",
            "forward_returns": "prior-close to future-close descriptive outcomes; horizons are subsequent stored-observation offsets, not uniform wall-clock intervals",
        },
        "quality": quality,
        "fit": {
            "algorithm": "deterministic_volatility_structure_grid",
            "algorithm_version": 1,
            "method": "calibration_quantiles",
            "calibration_start": modelling.index[0].isoformat(),
            "calibration_end_exclusive": modelling.index[calibration_count].isoformat() if calibration_count < len(modelling) else None,
            "calibration_count": calibration_count,
            "calibration_feature_count": int(
                features[["volatility", "trend_efficiency"]]
                .iloc[:calibration_count]
                .dropna()
                .shape[0]
            ),
            "calibration_fraction": calibration_fraction,
            "feature_window_bars": volatility_window,
            "feature_columns": list(features.columns),
            "threshold_quantiles": {"volatility_low": .33, "volatility_high": .67, "trend_efficiency": .5},
            "thresholds": thresholds,
            "random_seed": None,
            "library_versions": {"numpy": np.__version__, "pandas": pd.__version__},
        },
        "evaluation": {"start": modelling.index[evaluation_start].isoformat() if evaluation_start < len(modelling) else None, "count": len(modelling) - evaluation_start, "purged_walk_forward_splits": split_manifest, "baselines": baseline_metrics},
        "statistics": statistics,
        "counts": {"loaded": len(frame), "completed": len(completed), "modelled": len(modelling), "excluded_quality": len(completed) - len(modelling), "labelled": int(labels.notna().sum())},
        "rows": rows,
    }
