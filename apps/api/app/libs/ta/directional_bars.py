from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from typing import Literal

import numpy as np
import pandas as pd

from app.libs.helpers.ohlc import get_htf_datafeed
from app.libs.regimes import STATE_ORDER, deterministic_states, lagged_features, quality_report

MetricUnit = Literal["minutes", "percent", "ratio"]
BucketKey = Literal[
    "overall",
    "aligned_up",
    "misaligned_up",
    "aligned_down",
    "misaligned_down",
]

SUPPORTED_ANALYSIS_TIMEFRAMES = ("1h", "4h", "1d")
MAX_SOURCE_BARS = 200_000
REGIME_ALGORITHM_VERSION = 1
REGIME_CALIBRATION_FRACTION = 0.5
REGIME_VOLATILITY_WINDOW = 20
REGIME_MINIMUM_BARS = max(
    100,
    int(np.ceil((REGIME_VOLATILITY_WINDOW + 20) / REGIME_CALIBRATION_FRACTION)),
)
MAX_DRILLDOWN_ROWS = 500


@dataclass(frozen=True)
class MetricDefinition:
    key: str
    label: str
    unit: MetricUnit


METRICS: tuple[MetricDefinition, ...] = (
    MetricDefinition("optimal_entry_time_minutes", "Optimal Entry Time", "minutes"),
    MetricDefinition("entry_to_exit_span_minutes", "Entry-to-Exit Span", "minutes"),
    MetricDefinition("time_ratio", "Time Ratio", "ratio"),
    MetricDefinition("entry_excursion_percent", "Entry Excursion", "percent"),
    MetricDefinition("opportunity_move_percent", "Opportunity Move", "percent"),
    MetricDefinition("move_ratio_percent", "Move Ratio", "percent"),
)

BUCKET_LABELS: dict[BucketKey, str] = {
    "overall": "Overall",
    "aligned_up": "Aligned Up",
    "misaligned_up": "Misaligned Up",
    "aligned_down": "Aligned Down",
    "misaligned_down": "Misaligned Down",
}


def _parse_timeframe_delta(value: str) -> pd.Timedelta:
    try:
        delta = pd.to_timedelta(value.lower())
    except ValueError as exc:
        raise ValueError(f"Unsupported timeframe '{value}'. Use minute, hour, or day strings like 5m, 1h, or 1d.") from exc

    if pd.isna(delta) or delta <= pd.Timedelta(0):
        raise ValueError(f"Unsupported timeframe '{value}'. Use minute, hour, or day strings like 5m, 1h, or 1d.")
    return delta


def _parse_hhmm(value: str) -> str:
    try:
        parsed = datetime.strptime(value, "%H:%M")
    except ValueError as exc:
        raise ValueError(f"Invalid bar start time '{value}'. Use HH:MM in 24-hour format.") from exc

    return parsed.strftime("%H:%M")


def _get_query_bounds(start_date: date, end_date: date) -> tuple[datetime, datetime]:
    if end_date < start_date:
        raise ValueError("End date must be on or after start date.")

    start = datetime.combine(start_date, time.min, tzinfo=timezone.utc)
    end = datetime.combine(end_date, time.max, tzinfo=timezone.utc)
    return start, end


def _mean(series: pd.Series) -> float:
    return float(series.mean()) if not series.empty else 0.0


def _quantile(series: pd.Series, value: float) -> float:
    return float(series.quantile(value)) if not series.empty else 0.0


def _rate(count: int, total: int) -> float:
    return (float(count) / float(total) * 100.0) if total else 0.0


def get_directional_query_bounds(start_date: date, end_date: date) -> tuple[datetime, datetime]:
    return _get_query_bounds(start_date, end_date)


def _collect_bar_start_times(index: pd.Index) -> list[str]:
    if index.empty:
        return []

    return sorted(pd.Index(index.strftime("%H:%M")).unique().tolist())


def _finite_valid_ohlc(frame: pd.DataFrame) -> pd.Series:
    numeric = frame.loc[:, ["Open", "High", "Low", "Close"]].apply(
        pd.to_numeric, errors="coerce"
    )
    finite = pd.Series(np.isfinite(numeric.to_numpy()).all(axis=1), index=frame.index)
    structural = (
        (numeric["High"] >= numeric[["Open", "Close", "Low"]].max(axis=1))
        & (numeric["Low"] <= numeric[["Open", "Close", "High"]].min(axis=1))
        & (numeric > 0).all(axis=1)
    )
    return finite & structural


def _prepare_completed_source(
    frame: pd.DataFrame,
    *,
    source_timeframe: str,
    source_delta: pd.Timedelta,
    end_date: date,
) -> tuple[pd.DataFrame, datetime, dict[str, object]]:
    if len(frame) > MAX_SOURCE_BARS:
        raise ValueError(
            f"Directional-bar analysis is bounded to {MAX_SOURCE_BARS} source bars."
        )

    working = frame.copy().sort_index(kind="stable")
    if working.index.tz is None:
        working.index = working.index.tz_localize(timezone.utc)
    else:
        working.index = working.index.tz_convert(timezone.utc)

    requested_cutoff = datetime.combine(
        end_date + timedelta(days=1), time.min, tzinfo=timezone.utc
    )
    as_of = min(requested_cutoff, datetime.now(timezone.utc))
    quality = quality_report(working, source_timeframe)
    complete_mask = working.index + source_delta <= pd.Timestamp(as_of)
    completed = working.loc[complete_mask]
    incomplete_rows = int((~complete_mask).sum())
    duplicate_rows = int(completed.index.duplicated(keep=False).sum())
    completed = completed.loc[~completed.index.duplicated(keep="last")]
    valid_mask = _finite_valid_ohlc(completed)
    invalid_rows = int((~valid_mask).sum())
    completed = completed.loc[valid_mask]

    quality.update(
        {
            "as_of": as_of.isoformat(),
            "completed_bar_rule": "bar_open + source_timeframe <= as_of",
            "incomplete_source_rows": incomplete_rows,
            "excluded_duplicate_source_rows": duplicate_rows,
            "excluded_invalid_source_rows": invalid_rows,
            "duplicate_policy": "stable_timestamp_sort_then_keep_last",
            "calendar": "unknown",
            "source_continuity": "short same-UTC-day gaps are warnings; closures and long gaps are not classified without a calendar",
        }
    )
    return completed, as_of, quality


def _build_analysis_frame(
    df: pd.DataFrame,
    *,
    analysis_timeframe: str,
    source_floor: pd.Timedelta,
) -> pd.DataFrame:
    htf = get_htf_datafeed(df, _tf=analysis_timeframe)
    if htf.empty:
        return pd.DataFrame()

    ohlc = df.resample(analysis_timeframe).agg(
        {
            "Open": "first",
            "High": "max",
            "Low": "min",
            "Close": "last",
        }
    )

    bars = htf.join(ohlc[["Open", "High", "Low", "Close"]], how="inner").dropna().copy()
    if bars.empty:
        return bars

    bars["bar_start_time"] = bars.index.strftime("%H:%M")
    bars["is_up_close"] = bars["Close"] > bars["Open"]
    bars["is_down_close"] = bars["Close"] < bars["Open"]
    bars["is_doji"] = bars["Close"] == bars["Open"]
    bars["bucket_key"] = pd.Series(pd.NA, index=bars.index, dtype="object")
    bars.loc[bars["is_up_close"] & (bars["tLow"] < bars["tHigh"]), "bucket_key"] = "aligned_up"
    bars.loc[bars["is_up_close"] & (bars["tLow"] > bars["tHigh"]), "bucket_key"] = "misaligned_up"
    bars.loc[bars["is_down_close"] & (bars["tLow"] > bars["tHigh"]), "bucket_key"] = "aligned_down"
    bars.loc[bars["is_down_close"] & (bars["tLow"] < bars["tHigh"]), "bucket_key"] = "misaligned_down"

    entry_time = bars["tLow"].where(bars["is_up_close"], bars["tHigh"])
    # The old source fixed this floor at five minutes because the input feed was always 5m.
    # In this app the stored source feed can vary, so use the observed source resolution instead.
    entry_time = entry_time.where(entry_time > pd.Timedelta(0), source_floor)
    span_time = (bars["tHigh"] - bars["tLow"]).abs()

    entry_excursion = bars["pctLow"].abs().where(bars["is_up_close"], bars["pctHigh"].abs())
    opportunity_move = (bars["pctHigh"] - bars["pctLow"]).abs()
    time_ratio = (span_time / entry_time).where(entry_time > pd.Timedelta(0), span_time / source_floor)
    move_ratio = (opportunity_move / entry_excursion * 100.0).where(entry_excursion > 0)

    bars["optimal_entry_time_minutes"] = entry_time.dt.total_seconds() / 60.0
    bars["entry_to_exit_span_minutes"] = span_time.dt.total_seconds() / 60.0
    bars["time_ratio"] = time_ratio.astype(float)
    bars["entry_excursion_percent"] = entry_excursion.astype(float)
    bars["opportunity_move_percent"] = opportunity_move.astype(float)
    bars["move_ratio_percent"] = move_ratio.astype(float)

    return bars


def _build_metric_summaries(frame: pd.DataFrame) -> list[dict[str, object]]:
    rows: list[dict[str, object]] = []

    for metric in METRICS:
        series = frame[metric.key].dropna()
        rows.append(
            {
                "key": metric.key,
                "label": metric.label,
                "unit": metric.unit,
                "mean": _mean(series),
                "percentile_25": _quantile(series, 0.25),
                "percentile_75": _quantile(series, 0.75),
            }
        )

    return rows


def _build_bucket_summary(frame: pd.DataFrame, *, key: BucketKey, total: int) -> dict[str, object]:
    return {
        "key": key,
        "label": BUCKET_LABELS[key],
        "samples": int(len(frame)),
        "share_rate": _rate(int(len(frame)), total),
        "metrics": _build_metric_summaries(frame),
    }


def _regime_metric_comparison(
    baseline: pd.DataFrame, cohort: pd.DataFrame
) -> list[dict[str, object]]:
    rows: list[dict[str, object]] = []
    for metric in METRICS:
        baseline_values = baseline[metric.key].dropna()
        cohort_values = cohort[metric.key].dropna()
        baseline_mean = _mean(baseline_values) if len(baseline_values) else None
        cohort_mean = _mean(cohort_values) if len(cohort_values) else None
        baseline_p25 = _quantile(baseline_values, 0.25) if len(baseline_values) else None
        cohort_p25 = _quantile(cohort_values, 0.25) if len(cohort_values) else None
        baseline_p75 = _quantile(baseline_values, 0.75) if len(baseline_values) else None
        cohort_p75 = _quantile(cohort_values, 0.75) if len(cohort_values) else None
        rows.append(
            {
                "key": metric.key,
                "unit": metric.unit,
                "baseline_count": int(len(baseline_values)),
                "regime_count": int(len(cohort_values)),
                "baseline_mean": baseline_mean,
                "regime_mean": cohort_mean,
                "mean_difference": (
                    cohort_mean - baseline_mean
                    if cohort_mean is not None and baseline_mean is not None
                    else None
                ),
                "baseline_percentile_25": baseline_p25,
                "regime_percentile_25": cohort_p25,
                "percentile_25_difference": (
                    cohort_p25 - baseline_p25
                    if cohort_p25 is not None and baseline_p25 is not None
                    else None
                ),
                "baseline_percentile_75": baseline_p75,
                "regime_percentile_75": cohort_p75,
                "percentile_75_difference": (
                    cohort_p75 - baseline_p75
                    if cohort_p75 is not None and baseline_p75 is not None
                    else None
                ),
            }
        )
    return rows


def _build_regime_conditioning(
    bars: pd.DataFrame,
    classified: pd.DataFrame,
    *,
    analysis_timeframe: str,
) -> tuple[dict[str, object], pd.Series]:
    states = pd.Series(pd.NA, index=bars.index, dtype="string")
    unavailable: dict[str, object] = {
        "available": False,
        "reason": "insufficient_calibration_history",
        "algorithm": "deterministic_volatility_structure_grid",
        "algorithm_version": REGIME_ALGORITHM_VERSION,
        "calibration_fraction": REGIME_CALIBRATION_FRACTION,
        "feature_window_bars": REGIME_VOLATILITY_WINDOW,
        "minimum_completed_analysis_bars": REGIME_MINIMUM_BARS,
        "completed_analysis_bars": int(len(bars)),
        "calibration_count": 0,
        "calibration_end_exclusive": None,
        "thresholds": None,
        "cohorts": [],
    }
    if len(bars) < REGIME_MINIMUM_BARS:
        return unavailable, states

    features = lagged_features(bars, REGIME_VOLATILITY_WINDOW)
    calibration_count = max(2, int(len(features) * REGIME_CALIBRATION_FRACTION))
    try:
        fitted_states, thresholds = deterministic_states(features, calibration_count)
    except ValueError as exc:
        unavailable["reason"] = f"calibration_unavailable: {exc}"
        unavailable["calibration_count"] = calibration_count
        return unavailable, states

    # The benchmark back-labels its calibration prefix. Those labels are ex-post,
    # so PO3 exposes only states after the fitted thresholds have been frozen.
    states.iloc[calibration_count:] = fitted_states.iloc[calibration_count:]
    classified_states = states.reindex(classified.index)
    cohorts: list[dict[str, object]] = []
    for bucket_key in BUCKET_LABELS:
        baseline = (
            classified
            if bucket_key == "overall"
            else classified.loc[classified["bucket_key"] == bucket_key]
        )
        baseline_states = classified_states.reindex(baseline.index)
        eligible_baseline = baseline.loc[baseline_states.notna()]
        for state in STATE_ORDER:
            cohort = baseline.loc[baseline_states == state]
            cohorts.append(
                {
                    "join_key": f"{analysis_timeframe}|{bucket_key}|{state}",
                    "bucket_key": bucket_key,
                    "regime": state,
                    "baseline_samples": int(len(baseline)),
                    "regime_eligible_samples": int(baseline_states.notna().sum()),
                    "regime_samples": int(len(cohort)),
                    "excluded_regime_unavailable": int(baseline_states.isna().sum()),
                    "excluded_other_regimes": int(
                        baseline_states.notna().sum() - len(cohort)
                    ),
                    "comparison_baseline_samples": int(len(eligible_baseline)),
                    "comparison_baseline_semantics": "all regime-eligible PO3 rows in the same post-calibration bucket, regardless of regime",
                    "metrics": _regime_metric_comparison(eligible_baseline, cohort),
                }
            )

    calibration_end = bars.index[calibration_count]
    selected_regime_available = bool(classified_states.notna().any())
    return (
        {
            **unavailable,
            "available": selected_regime_available,
            "reason": (
                None
                if selected_regime_available
                else "no_regime_available_for_selected_po3_rows"
            ),
            "calibration_count": calibration_count,
            "calibration_end_exclusive": calibration_end.isoformat(),
            "thresholds": thresholds,
            "state_order": list(STATE_ORDER),
            "causal_contract": "state features use completed bars strictly before analysis_bar_start_utc; thresholds use only the frozen calibration prefix",
            "cohorts": cohorts,
        },
        states,
    )


def _build_drilldown_rows(
    classified: pd.DataFrame,
    states: pd.Series,
    *,
    source_timeframe: str,
    analysis_timeframe: str,
) -> tuple[list[dict[str, object]], int]:
    rows: list[dict[str, object]] = []
    bounded = classified.tail(MAX_DRILLDOWN_ROWS)
    for timestamp, row in bounded.iterrows():
        state = states.get(timestamp, pd.NA)
        rows.append(
            {
                "join_key": f"{source_timeframe}|{analysis_timeframe}|{timestamp.isoformat()}",
                "analysis_bar_start_utc": timestamp.isoformat(),
                "setup_as_of_utc": timestamp.isoformat(),
                "bucket_key": str(row["bucket_key"]),
                "regime": None if pd.isna(state) else str(state),
                "regime_available": not pd.isna(state),
                "cohort_join_key": (
                    None
                    if pd.isna(state)
                    else f"{analysis_timeframe}|{row['bucket_key']}|{state}"
                ),
                "overall_cohort_join_key": (
                    None
                    if pd.isna(state)
                    else f"{analysis_timeframe}|overall|{state}"
                ),
                **{
                    metric.key: (
                        None if pd.isna(row[metric.key]) else float(row[metric.key])
                    )
                    for metric in METRICS
                },
            }
        )
    return rows, max(0, len(classified) - len(bounded))


def build_directional_bar_analysis(
    df: pd.DataFrame,
    *,
    start_date: date,
    end_date: date,
    source_timeframe: str,
    analysis_timeframe: str,
    bar_start_time: str | None = None,
) -> dict[str, object]:
    source_delta = _parse_timeframe_delta(source_timeframe)
    analysis_delta = _parse_timeframe_delta(analysis_timeframe)

    if analysis_timeframe.lower() not in SUPPORTED_ANALYSIS_TIMEFRAMES:
        raise ValueError(
            "Unsupported analysis timeframe. Use one of: "
            + ", ".join(SUPPORTED_ANALYSIS_TIMEFRAMES)
            + "."
        )

    if analysis_delta <= source_delta:
        raise ValueError("Analysis timeframe must be larger than the stored source feed timeframe.")

    if df.empty:
        raise ValueError("No OHLC data was found for the requested source feed.")

    working, as_of, source_quality = _prepare_completed_source(
        df,
        source_timeframe=source_timeframe,
        source_delta=source_delta,
        end_date=end_date,
    )
    if working.empty:
        raise ValueError("No valid completed OHLC source bars were found for the requested inputs.")

    bars = _build_analysis_frame(
        working,
        analysis_timeframe=analysis_timeframe,
        source_floor=source_delta,
    )
    bars = bars.loc[bars.index + analysis_delta <= pd.Timestamp(as_of)].copy()
    if bars.empty:
        raise ValueError("No completed resampled analysis bars were produced for the requested inputs.")

    regime_bars = bars.copy()
    available_bar_start_times = _collect_bar_start_times(bars.index)
    selected_bar_start_time = _parse_hhmm(bar_start_time) if bar_start_time else None
    if selected_bar_start_time is not None:
        bars = bars.loc[bars["bar_start_time"] == selected_bar_start_time].copy()
        if bars.empty:
            raise ValueError(
                f"No analysis bars start at {selected_bar_start_time} UTC in the requested range."
            )

    classified = bars.loc[bars["bucket_key"].notna()].copy()
    if classified.empty:
        raise ValueError("No bars matched the canonical aligned or misaligned directional buckets in the requested range.")

    total_classified = int(len(classified))
    regime_conditioning, regime_states = _build_regime_conditioning(
        regime_bars,
        classified,
        analysis_timeframe=analysis_timeframe,
    )
    drilldown_rows, omitted_drilldown_rows = _build_drilldown_rows(
        classified,
        regime_states,
        source_timeframe=source_timeframe,
        analysis_timeframe=analysis_timeframe,
    )

    summaries = [
        _build_bucket_summary(classified, key="overall", total=total_classified),
        _build_bucket_summary(
            classified.loc[classified["bucket_key"] == "aligned_up"],
            key="aligned_up",
            total=total_classified,
        ),
        _build_bucket_summary(
            classified.loc[classified["bucket_key"] == "misaligned_up"],
            key="misaligned_up",
            total=total_classified,
        ),
        _build_bucket_summary(
            classified.loc[classified["bucket_key"] == "aligned_down"],
            key="aligned_down",
            total=total_classified,
        ),
        _build_bucket_summary(
            classified.loc[classified["bucket_key"] == "misaligned_down"],
            key="misaligned_down",
            total=total_classified,
        ),
    ]

    return {
        "timezone": "UTC",
        "as_of": as_of,
        "timestamp_semantics": "bar_open_utc",
        "completed_bar_rule": "source and analysis bar opens plus their timeframes are at or before as_of",
        "source_timeframe": source_timeframe,
        "analysis_timeframe": analysis_timeframe,
        "bar_start_time_filter": selected_bar_start_time,
        "available_bar_start_times": available_bar_start_times,
        "requested_start_date": start_date,
        "requested_end_date": end_date,
        "data_start": working.index.min().to_pydatetime() if len(working.index) else None,
        "data_end": working.index.max().to_pydatetime() if len(working.index) else None,
        "total_source_bars": int(len(working)),
        "total_analysis_bars": int(len(bars)),
        "classified_bars": total_classified,
        "excluded_doji_bars": int(bars["is_doji"].sum()),
        "excluded_flat_extreme_order_bars": int((~bars["is_doji"] & bars["bucket_key"].isna()).sum()),
        "source_quality": source_quality,
        "regime_conditioning": regime_conditioning,
        "drilldown": {
            "row_limit": MAX_DRILLDOWN_ROWS,
            "ordering": "analysis_bar_start_utc_ascending_with_latest_rows_retained",
            "omitted_older_rows": omitted_drilldown_rows,
            "rows": drilldown_rows,
        },
        "summaries": summaries,
    }
