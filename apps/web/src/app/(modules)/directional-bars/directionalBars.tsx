"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";

import {
  AnalysisHeader,
  AnalysisSection,
  AnalysisState,
  AnalysisTableFrame,
} from "@/lib/ui/analysisWorkflow/analysisWorkflow";
import GenericBarChart from "@/lib/ui/charts/barChart";
import TickerLabel from "@/lib/ui/tickerLabel/tickerLabel";
import styles from "./directionalBars.module.scss";

type OhlcFeedOption = {
  symbol: string;
  timeframe: string;
  bars: number;
  first_bar: string;
  last_bar: string;
};

type DirectionalBarMetricSummary = {
  key: string;
  label: string;
  unit: "minutes" | "percent" | "ratio";
  mean: number;
  percentile_25: number;
  percentile_75: number;
};

type DirectionalBarBucketSummary = {
  key: "overall" | "aligned_up" | "misaligned_up" | "aligned_down" | "misaligned_down";
  label: "Overall" | "Aligned Up" | "Misaligned Up" | "Aligned Down" | "Misaligned Down";
  samples: number;
  share_rate: number;
  metrics: DirectionalBarMetricSummary[];
};

type MetricUnit = DirectionalBarMetricSummary["unit"];

type DirectionalBarRegimeMetricComparison = {
  key: string;
  unit: MetricUnit;
  baseline_count: number;
  regime_count: number;
  baseline_mean: number | null;
  regime_mean: number | null;
  mean_difference: number | null;
  baseline_percentile_25: number | null;
  regime_percentile_25: number | null;
  percentile_25_difference: number | null;
  baseline_percentile_75: number | null;
  regime_percentile_75: number | null;
  percentile_75_difference: number | null;
};

type DirectionalBarRegimeCohort = {
  join_key: string;
  bucket_key: DirectionalBarBucketSummary["key"];
  regime: string;
  baseline_samples: number;
  regime_eligible_samples: number;
  regime_samples: number;
  excluded_regime_unavailable: number;
  excluded_other_regimes: number;
  comparison_baseline_samples: number;
  comparison_baseline_semantics: string;
  metrics: DirectionalBarRegimeMetricComparison[];
};

type DirectionalBarRegimeConditioning = {
  available: boolean;
  reason: string | null;
  algorithm: string;
  algorithm_version: number;
  calibration_fraction: number;
  feature_window_bars: number;
  minimum_completed_analysis_bars: number;
  completed_analysis_bars: number;
  calibration_count: number;
  calibration_end_exclusive: string | null;
  thresholds: Record<string, number> | null;
  state_order: string[];
  causal_contract: string | null;
  cohorts: DirectionalBarRegimeCohort[];
};

type DirectionalBarDrilldownRow = {
  join_key: string;
  analysis_bar_start_utc: string;
  setup_as_of_utc: string;
  bucket_key: DirectionalBarBucketSummary["key"];
  regime: string | null;
  regime_available: boolean;
  cohort_join_key: string | null;
  overall_cohort_join_key: string | null;
  optimal_entry_time_minutes: number | null;
  entry_to_exit_span_minutes: number | null;
  time_ratio: number | null;
  entry_excursion_percent: number | null;
  opportunity_move_percent: number | null;
  move_ratio_percent: number | null;
};

type DirectionalBarDrilldown = {
  row_limit: number;
  ordering: string;
  omitted_older_rows: number;
  rows: DirectionalBarDrilldownRow[];
};

type DirectionalBarResponse = {
  symbol: string;
  timezone: string;
  source_timeframe: string;
  analysis_timeframe: string;
  bar_start_time_filter: string | null;
  available_bar_start_times: string[];
  requested_start_date: string;
  requested_end_date: string;
  data_start: string | null;
  data_end: string | null;
  total_source_bars: number;
  total_analysis_bars: number;
  classified_bars: number;
  excluded_doji_bars: number;
  excluded_flat_extreme_order_bars: number;
  as_of: string;
  timestamp_semantics: "bar_open_utc";
  completed_bar_rule: string;
  source_quality: Record<string, number | string>;
  regime_conditioning: DirectionalBarRegimeConditioning;
  drilldown: DirectionalBarDrilldown;
  summaries: DirectionalBarBucketSummary[];
};

const ANALYSIS_TIMEFRAME_OPTIONS = ["1h", "4h", "1d"];
const METRIC_LABELS: Record<string, string> = {
  optimal_entry_time_minutes: "OTE",
  entry_to_exit_span_minutes: "Entry-to-exit",
  time_ratio: "Time ratio",
  entry_excursion_percent: "Entry excursion",
  opportunity_move_percent: "Opportunity move",
  move_ratio_percent: "Move ratio",
};

function metricLabel(metric: { key: string; label?: string }) {
  return METRIC_LABELS[metric.key] ?? metric.label ?? metric.key;
}
const BUCKET_LABELS: Record<DirectionalBarBucketSummary["key"], string> = {
  overall: "Overall",
  aligned_up: "Aligned up",
  misaligned_up: "Misaligned up",
  aligned_down: "Aligned down",
  misaligned_down: "Misaligned down",
};
const DELTA_UNAVAILABLE_REASON =
  "Directional-flow PO3 is unavailable: stored delta OHLC values do not record their units or whether they are per-bar, cumulative, or session-reset. CVD and aggressive-delta conditions remain disabled rather than inferring semantics.";

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unknown error";
}

function formatCount(value: number) {
  return new Intl.NumberFormat("en-US").format(value);
}

function formatRate(value: number) {
  return `${value.toFixed(2)}%`;
}

function formatUtcDate(value: string | null) {
  if (!value) {
    return "—";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    timeZone: "UTC",
  }).format(date);
}

function formatUtcDateTime(value: string | null) {
  if (!value) {
    return "—";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "UTC",
  }).format(date);
}

function deriveUtcDate(value: string | null) {
  if (!value) {
    return "";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toISOString().slice(0, 10);
}

function parseTimeframeMinutes(value: string) {
  const match = value.trim().toLowerCase().match(/^(\d+)(m|h|d)$/);
  if (!match) {
    return null;
  }

  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0) {
    return null;
  }

  const unit = match[2];
  if (unit === "m") {
    return amount;
  }
  if (unit === "h") {
    return amount * 60;
  }
  return amount * 60 * 24;
}

function buildBarStartTimeOptions(value: string) {
  const minutes = parseTimeframeMinutes(value);
  if (!minutes || minutes > 24 * 60 || (24 * 60) % minutes !== 0) {
    return [];
  }

  const options: string[] = [];
  for (let offset = 0; offset < 24 * 60; offset += minutes) {
    const hours = Math.floor(offset / 60)
      .toString()
      .padStart(2, "0");
    const mins = (offset % 60).toString().padStart(2, "0");
    options.push(`${hours}:${mins}`);
  }
  return options;
}

function formatMetricValue(metric: DirectionalBarMetricSummary, value: number) {
  if (metric.unit === "minutes") {
    return `${value.toFixed(2)}m`;
  }
  if (metric.unit === "percent") {
    return `${value.toFixed(2)}%`;
  }
  return `${value.toFixed(2)}x`;
}

function formatComparisonValue(unit: MetricUnit, value: number | null, signed = false) {
  if (value === null || !Number.isFinite(value)) {
    return "—";
  }
  const prefix = signed && value > 0 ? "+" : "";
  if (unit === "minutes") {
    return `${prefix}${value.toFixed(2)}m`;
  }
  if (unit === "percent") {
    return `${prefix}${value.toFixed(2)}%`;
  }
  return `${prefix}${value.toFixed(2)}x`;
}

function formatRegime(value: string) {
  return value
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ")
    .replace(" Vol ", " vol · ");
}

function BucketComparison({ summaries }: { summaries: DirectionalBarBucketSummary[] }) {
  const metricColumns = summaries[0]?.metrics ?? [];

  return (
    <div className={styles.comparisonWrap}>
      <table className={styles.comparisonTable}>
        <thead>
          <tr>
            <th>Bucket</th>
            <th>Bars</th>
            <th>Share</th>
            {metricColumns.map((metric) => (
              <th key={metric.key}>{metricLabel(metric)} mean</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {summaries.map((summary) => (
            <tr key={summary.key}>
              <th>{summary.label}</th>
              <td>{formatCount(summary.samples)}</td>
              <td>{formatRate(summary.share_rate)}</td>
              {metricColumns.map((column) => {
                const metric = summary.metrics.find((entry) => entry.key === column.key);
                return <td key={column.key}>{metric ? formatMetricValue(metric, metric.mean) : "—"}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StatsCard({ summary }: { summary: DirectionalBarBucketSummary }) {
  const toneClass =
    summary.key === "aligned_up" || summary.key === "aligned_down"
      ? styles.alignedCard
      : summary.key === "overall"
        ? styles.overallCard
        : styles.misalignedCard;

  return (
    <article className={`${styles.statsCard} ${toneClass}`}>
      <div className={styles.cardHeader}>
        <div>
          <span className={`${styles.sectionLabel} uppercase`}>Bucket</span>
          <h3>{summary.label}</h3>
        </div>
        <div className={styles.cardMeta}>
          <strong>{formatCount(summary.samples)}</strong>
          <span>{formatRate(summary.share_rate)}</span>
        </div>
      </div>

      <div className={styles.metricTableWrap}>
        <table className={`${styles.metricTable} uppercase`}>
          <thead>
            <tr>
              <th>Metric</th>
              <th>Mean</th>
              <th>25%</th>
              <th>75%</th>
            </tr>
          </thead>
          <tbody>
            {summary.metrics.map((metric) => (
              <tr key={metric.key}>
                <td>{metricLabel(metric)}</td>
                <td>{formatMetricValue(metric, metric.mean)}</td>
                <td>{formatMetricValue(metric, metric.percentile_25)}</td>
                <td>{formatMetricValue(metric, metric.percentile_75)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}

function CohortDifferenceCharts({ cohort }: { cohort: DirectionalBarRegimeCohort }) {
  const groups = (["minutes", "percent", "ratio"] as const)
    .map((unit) => ({
      unit,
      metrics: cohort.metrics.filter(
        (metric) => metric.unit === unit && metric.mean_difference !== null,
      ),
    }))
    .filter((group) => group.metrics.length);

  if (!groups.length) {
    return <AnalysisState>No finite mean differences are available for this cohort.</AnalysisState>;
  }

  return (
    <div className={styles.deltaCharts}>
      {groups.map((group) => (
        <article key={group.unit} className={styles.deltaChart}>
          <div className={styles.deltaChartHeader}>
            <strong>Mean difference · {group.unit}</strong>
            <span>Cohort minus eligible baseline</span>
          </div>
          <GenericBarChart
            compact
            orientation="horizontal"
            yAxisWidth={118}
            valueFormatter={(value) => formatComparisonValue(group.unit, value, true)}
            data={group.metrics.map((metric) => ({
              name: METRIC_LABELS[metric.key] ?? metric.key,
              value: metric.mean_difference ?? 0,
              color: (metric.mean_difference ?? 0) >= 0 ? "var(--color-profit)" : "var(--color-loss)",
            }))}
          />
        </article>
      ))}
    </div>
  );
}

export default function DirectionalBarsClient() {
  const apiBase = useMemo(
    () => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""),
    [],
  );

  const [symbol, setSymbol] = useState("");
  const [sourceTimeframe, setSourceTimeframe] = useState("");
  const [analysisTimeframe, setAnalysisTimeframe] = useState("");
  const [barStartTime, setBarStartTime] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [selectedCohortKey, setSelectedCohortKey] = useState("");

  const [availableFeeds, setAvailableFeeds] = useState<OhlcFeedOption[]>([]);
  const [availableFeedsLoading, setAvailableFeedsLoading] = useState(true);
  const [availableFeedsError, setAvailableFeedsError] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState<DirectionalBarResponse | null>(null);
  const runControllerRef = useRef<AbortController | null>(null);
  const runSequenceRef = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const loadFeeds = async () => {
      if (!apiBase) {
        setAvailableFeeds([]);
        setAvailableFeedsLoading(false);
        setAvailableFeedsError("NEXT_PUBLIC_API_URL is not set");
        return;
      }

      try {
        setAvailableFeedsLoading(true);
        setAvailableFeedsError("");

        const res = await fetch(`${apiBase}/api/v1/ohlc/available`, {
          credentials: "include",
          cache: "no-store",
          signal: controller.signal,
        });

        if (res.status === 401) {
          window.location.href = "/login";
          return;
        }

        if (!res.ok) {
          const payload = await res.json().catch(() => ({}));
          throw new Error(payload?.detail ?? `Feed request failed (${res.status})`);
        }

        setAvailableFeeds((await res.json()) as OhlcFeedOption[]);
      } catch (nextError) {
        if (!controller.signal.aborted) {
          setAvailableFeeds([]);
          setAvailableFeedsError(getErrorMessage(nextError));
        }
      } finally {
        if (!controller.signal.aborted) {
          setAvailableFeedsLoading(false);
        }
      }
    };

    void loadFeeds();
    return () => controller.abort();
  }, [apiBase]);

  const availableSymbols = useMemo(
    () => Array.from(new Set(availableFeeds.map((feed) => feed.symbol))),
    [availableFeeds],
  );

  const availableSourceFeeds = useMemo(
    () => availableFeeds.filter((feed) => feed.symbol === symbol),
    [availableFeeds, symbol],
  );

  const selectedFeed = useMemo(
    () =>
      availableFeeds.find((feed) => feed.symbol === symbol && feed.timeframe === sourceTimeframe) ?? null,
    [availableFeeds, symbol, sourceTimeframe],
  );

  const analysisOptions = useMemo(() => {
    const sourceMinutes = parseTimeframeMinutes(sourceTimeframe);
    if (!sourceMinutes) {
      return [];
    }

    return ANALYSIS_TIMEFRAME_OPTIONS.filter((option) => {
      const analysisMinutes = parseTimeframeMinutes(option);
      return analysisMinutes !== null && analysisMinutes > sourceMinutes;
    });
  }, [sourceTimeframe]);

  const fallbackBarStartTimes = useMemo(
    () => buildBarStartTimeOptions(analysisTimeframe),
    [analysisTimeframe],
  );

  const selectableBarStartTimes = useMemo(() => {
    const matchesCurrentRequest =
      data &&
      data.source_timeframe === sourceTimeframe &&
      data.analysis_timeframe === analysisTimeframe &&
      data.requested_start_date === startDate &&
      data.requested_end_date === endDate;

    if (matchesCurrentRequest && data.available_bar_start_times.length) {
      return data.available_bar_start_times;
    }

    return fallbackBarStartTimes;
  }, [analysisTimeframe, data, endDate, fallbackBarStartTimes, sourceTimeframe, startDate]);

  useEffect(() => {
    if (!availableFeeds.length) {
      return;
    }

    const currentExists = availableFeeds.some(
      (feed) => feed.symbol === symbol && feed.timeframe === sourceTimeframe,
    );
    if (currentExists) {
      return;
    }

    const nextFeed = availableFeeds.find((feed) => feed.symbol === symbol) ?? availableFeeds[0];
    setSymbol(nextFeed.symbol);
    setSourceTimeframe(nextFeed.timeframe);
  }, [availableFeeds, symbol, sourceTimeframe]);

  useEffect(() => {
    if (!analysisOptions.length) {
      setAnalysisTimeframe("");
      return;
    }

    if (!analysisOptions.includes(analysisTimeframe)) {
      setAnalysisTimeframe(analysisOptions[0]);
    }
  }, [analysisOptions, analysisTimeframe]);

  useEffect(() => {
    if (!barStartTime) {
      return;
    }

    if (!selectableBarStartTimes.includes(barStartTime)) {
      setBarStartTime("");
    }
  }, [barStartTime, selectableBarStartTimes]);

  useEffect(() => {
    if (!selectedFeed) {
      return;
    }

    setStartDate(deriveUtcDate(selectedFeed.first_bar));
    setEndDate(deriveUtcDate(selectedFeed.last_bar));
  }, [selectedFeed]);

  useEffect(() => {
    runSequenceRef.current += 1;
    runControllerRef.current?.abort();
    runControllerRef.current = null;
    setLoading(false);
    setError("");
    setData(null);
    setSelectedCohortKey("");
  }, [analysisTimeframe, barStartTime, endDate, sourceTimeframe, startDate, symbol]);

  useEffect(
    () => () => {
      runSequenceRef.current += 1;
      runControllerRef.current?.abort();
    },
    [],
  );

  const invalidDateRange = Boolean(startDate && endDate && startDate > endDate);
  const canRun = Boolean(
    apiBase &&
      selectedFeed &&
      analysisTimeframe &&
      startDate &&
      endDate &&
      !invalidDateRange,
  );

  const summaryCards = useMemo(() => {
    if (!data) {
      return [];
    }

    return [
      { label: "Classified Bars", value: formatCount(data.classified_bars) },
      { label: "Resampled Bars", value: formatCount(data.total_analysis_bars) },
      { label: "Excluded Doji", value: formatCount(data.excluded_doji_bars) },
      { label: "Excluded Tied Extremes", value: formatCount(data.excluded_flat_extreme_order_bars) },
    ];
  }, [data]);

  const overallSummary = useMemo(
    () => data?.summaries.find((entry) => entry.key === "overall") ?? null,
    [data],
  );

  const bucketSummaries = useMemo(
    () => data?.summaries.filter((entry) => entry.key !== "overall") ?? [],
    [data],
  );

  const selectedCohort = useMemo(
    () =>
      data?.regime_conditioning.cohorts.find((cohort) => cohort.join_key === selectedCohortKey) ??
      null,
    [data, selectedCohortKey],
  );

  const selectedCohortRows = useMemo(() => {
    if (!data || !selectedCohort) {
      return [];
    }
    const isOverall = selectedCohort.bucket_key === "overall";
    return data.drilldown.rows.filter((row) =>
      isOverall
        ? row.overall_cohort_join_key === selectedCohort.join_key
        : row.cohort_join_key === selectedCohort.join_key,
    );
  }, [data, selectedCohort]);

  useEffect(() => {
    if (!data?.regime_conditioning.cohorts.length) {
      setSelectedCohortKey("");
      return;
    }
    if (data.regime_conditioning.cohorts.some((cohort) => cohort.join_key === selectedCohortKey)) {
      return;
    }
    const firstPopulated = data.regime_conditioning.cohorts.find(
      (cohort) => cohort.bucket_key === "overall" && cohort.regime_samples > 0,
    );
    setSelectedCohortKey(
      (firstPopulated ?? data.regime_conditioning.cohorts[0]).join_key,
    );
  }, [data, selectedCohortKey]);

  async function run() {
    if (!canRun || !apiBase) {
      return;
    }

    runControllerRef.current?.abort();
    const controller = new AbortController();
    const sequence = runSequenceRef.current + 1;
    runSequenceRef.current = sequence;
    runControllerRef.current = controller;
    setLoading(true);
    setError("");
    setData(null);
    setSelectedCohortKey("");

    try {
      const url = new URL(`${apiBase}/api/v1/ta/directional-bars`);
      url.searchParams.set("symbol", symbol);
      url.searchParams.set("source_timeframe", sourceTimeframe);
      url.searchParams.set("analysis_timeframe", analysisTimeframe);
      url.searchParams.set("start_date", startDate);
      url.searchParams.set("end_date", endDate);
      if (barStartTime) {
        url.searchParams.set("bar_start_time", barStartTime);
      }

      const res = await fetch(url.toString(), {
        credentials: "include",
        cache: "no-store",
        signal: controller.signal,
      });

      if (res.status === 401) {
        window.location.href = "/login";
        return;
      }

      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload?.detail ?? `Directional bar request failed (${res.status})`);
      }

      const nextData = (await res.json()) as DirectionalBarResponse;
      if (sequence === runSequenceRef.current && !controller.signal.aborted) {
        setData(nextData);
      }
    } catch (nextError) {
      if (sequence === runSequenceRef.current && !controller.signal.aborted) {
        setData(null);
        setError(getErrorMessage(nextError));
      }
    } finally {
      if (sequence === runSequenceRef.current) {
        setLoading(false);
        runControllerRef.current = null;
      }
    }
  }

  return (
    <main className={styles.page}>
      <AnalysisHeader
        eyebrow="PO3"
        title="PO3"
        description="Review close direction, event timing, and volume context in one focused workflow. Each analyzed bar is classified by close direction and intrabar extreme order; optional bar-start filtering uses the same UTC resample clock."
      />
      <AnalysisSection stage="configuration">
        {availableFeedsError ? <AnalysisState tone="error">{availableFeedsError}</AnalysisState> : null}
        <div className={styles.configPanel}>
          <div className={styles.controlsGrid}>
            <label className={styles.field} htmlFor="directional-bars-symbol">
              <select
                id="directional-bars-symbol"
                aria-label="Symbol"
                className={styles.fieldInput}
                value={symbol}
                onChange={(event) => setSymbol(event.target.value)}
                disabled={availableFeedsLoading || !availableSymbols.length}
              >
                {availableSymbols.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>

            <label className={styles.field} htmlFor="directional-bars-source-timeframe">
              <select
                id="directional-bars-source-timeframe"
                aria-label="Source feed timeframe"
                className={styles.fieldInput}
                value={sourceTimeframe}
                onChange={(event) => setSourceTimeframe(event.target.value)}
                disabled={availableFeedsLoading || !availableSourceFeeds.length}
              >
                {availableSourceFeeds.map((option) => (
                  <option key={option.timeframe} value={option.timeframe}>
                    {option.timeframe}
                  </option>
                ))}
              </select>
            </label>

            <label className={styles.field} htmlFor="directional-bars-analysis-timeframe">
              <select
                id="directional-bars-analysis-timeframe"
                aria-label="Analysis timeframe"
                className={styles.fieldInput}
                value={analysisTimeframe}
                onChange={(event) => setAnalysisTimeframe(event.target.value)}
                disabled={!analysisOptions.length}
              >
                {analysisOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>

            <label className={styles.field} htmlFor="directional-bars-bar-start-time">
              <select
                id="directional-bars-bar-start-time"
                aria-label="Bar start time"
                className={styles.fieldInput}
                value={barStartTime}
                onChange={(event) => setBarStartTime(event.target.value)}
                disabled={!selectableBarStartTimes.length}
              >
                <option value="">All bar starts</option>
                {selectableBarStartTimes.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>

            <label className={styles.field} htmlFor="directional-bars-start-date">
              <span className={`${styles.fieldLabel} uppercase`}>Start Date</span>
              <input
                id="directional-bars-start-date"
                className={styles.fieldInput}
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
              />
            </label>

            <label className={styles.field} htmlFor="directional-bars-end-date">
              <span className={`${styles.fieldLabel} uppercase`}>End Date</span>
              <input
                id="directional-bars-end-date"
                className={styles.fieldInput}
                type="date"
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
              />
            </label>
          </div>

          {!analysisOptions.length && selectedFeed ? (
            <div className={`${styles.callout} ${styles.warning}`}>
              The selected source feed is too coarse for the supported higher-timeframe analysis
              options. Pick a lower stored feed such as 1m or 5m to infer intrabar extreme order.
            </div>
          ) : null}

          {invalidDateRange ? (
            <div className={`${styles.callout} ${styles.error}`}>
              End date must be on or after the start date.
            </div>
          ) : null}
          <div className={`${styles.actionRow} f-row j-between a-center f-wrap`}>
            <details className={styles.definitions}>
              <summary>Sample details</summary>
              <p>{selectedFeed ? <>{formatCount(selectedFeed.bars)} source bars from {formatUtcDateTime(selectedFeed.first_bar)} to {formatUtcDateTime(selectedFeed.last_bar)}. </> : "Select a stored feed. "}Bar-start filtering uses the UTC open time of each resampled analysis bar.</p>
            </details>
            <button type="button" onClick={() => void run()} disabled={loading || availableFeedsLoading || !canRun}>
              {loading ? "Running..." : "Run analysis"}
            </button>
          </div>
        </div>
        {error ? <AnalysisState tone="error">{error}</AnalysisState> : null}
      </AnalysisSection>

      <AnalysisSection stage="results">

      {data ? (
        <div className={styles.resultsSection}>
          <details className={styles.definitions}>
            <summary>Timing metric definitions</summary>
            <p>Each bucket reports OTE (optimal trade entry) time, entry-to-exit span, time ratio, entry excursion, opportunity move and move ratio. Overall includes every classified bar.</p>
          </details>

          <dl className={styles.runContext}>
            <div>
              <dt>Run</dt>
              <dd><TickerLabel ticker={data.symbol} /> · {data.source_timeframe} → {data.analysis_timeframe}</dd>
            </div>
            <div>
              <dt>Clock</dt>
              <dd>{data.timezone} · Bar start {data.bar_start_time_filter ?? "All"}</dd>
            </div>
            <div>
              <dt>Requested</dt>
              <dd>{formatUtcDate(data.requested_start_date)} to {formatUtcDate(data.requested_end_date)}</dd>
            </div>
            <div>
              <dt>Available data</dt>
              <dd>{formatUtcDateTime(data.data_start)} to {formatUtcDateTime(data.data_end)} · {formatCount(data.total_source_bars)} source bars</dd>
            </div>
          </dl>

          <div className={styles.summaryGrid}>
            {summaryCards.map((card) => (
              <article key={card.label} className={styles.summaryCard}>
                <span className={`${styles.summaryLabel} uppercase`}>{card.label}</span>
                <strong className={styles.summaryValue}>{card.value}</strong>
              </article>
            ))}
          </div>

          <section className={styles.bucketOverview} aria-labelledby="po3-bucket-overview">
            <div className={styles.bucketOverviewHeader}>
              <h3 id="po3-bucket-overview">Bucket comparison</h3>
              <p>Counts, share of classified bars, and metric means. Units remain attached to each value.</p>
            </div>
            <BucketComparison summaries={data.summaries} />
          </section>

          <details className={styles.bucketDisclosure}>
            <summary>
              <span>Full bucket statistics</span>
              <small>Mean, 25th percentile, and 75th percentile for every metric</small>
            </summary>
            <div className={styles.bucketDetails}>
              {overallSummary ? (
                <div className={styles.featuredCard}>
                  <StatsCard summary={overallSummary} />
                </div>
              ) : null}

              <div className={styles.cardGrid}>
                {bucketSummaries.map((summary) => (
                  <StatsCard key={summary.key} summary={summary} />
                ))}
              </div>
            </div>
          </details>
        </div>
      ) : loading ? (
        <AnalysisState tone="loading" live>Building completed-bar PO3 buckets and causal regime cohorts…</AnalysisState>
      ) : (
        <AnalysisState>Configure the source sample and run the analysis to populate PO3 timing and flow results.</AnalysisState>
      )}

      {data ? (
        <div className={styles.cohortSection}>
          <div className={styles.cohortHeader}>
            <div>
              <span className={`${styles.sectionLabel} uppercase`}>Causal conditioning</span>
              <h2>Regime cohorts versus baseline</h2>
              <p>
                Regimes use only features from completed bars strictly before each PO3 bar. Calibration
                thresholds are frozen before cohort evaluation; no future regime information is used.
              </p>
            </div>
            <dl className={styles.regimeMeta}>
              <div><dt>As of</dt><dd>{formatUtcDateTime(data.as_of)}</dd></div>
              <div><dt>Calibration</dt><dd>{formatCount(data.regime_conditioning.calibration_count)} bars</dd></div>
              <div><dt>Feature window</dt><dd>{formatCount(data.regime_conditioning.feature_window_bars)} bars</dd></div>
            </dl>
          </div>

          {!data.regime_conditioning.available ? (
            <AnalysisState tone="warning">
              Regime cohorts are unavailable: {data.regime_conditioning.reason ?? "the source returned no reason"}.
              {" "}{formatCount(data.regime_conditioning.completed_analysis_bars)} completed analysis bars are available;
              at least {formatCount(data.regime_conditioning.minimum_completed_analysis_bars)} are required.
            </AnalysisState>
          ) : data.regime_conditioning.cohorts.length === 0 ? (
            <AnalysisState>No regime cohorts were returned for this completed-bar sample.</AnalysisState>
          ) : (
            <>
              <label className={styles.cohortPicker} htmlFor="po3-regime-cohort">
                <span className={`${styles.fieldLabel} uppercase`}>Selected cohort</span>
                <select
                  id="po3-regime-cohort"
                  value={selectedCohortKey}
                  onChange={(event) => setSelectedCohortKey(event.target.value)}
                >
                  {data.regime_conditioning.cohorts.map((cohort) => (
                    <option key={cohort.join_key} value={cohort.join_key}>
                      {BUCKET_LABELS[cohort.bucket_key]} · {formatRegime(cohort.regime)} · {formatCount(cohort.regime_samples)} rows
                    </option>
                  ))}
                </select>
              </label>

              {selectedCohort ? (
                <>
                  <dl className={styles.cohortCounts}>
                    <div><dt>Bucket sample</dt><dd>{formatCount(selectedCohort.baseline_samples)}</dd></div>
                    <div><dt>Eligible baseline</dt><dd>{formatCount(selectedCohort.comparison_baseline_samples)}</dd></div>
                    <div><dt>Selected cohort</dt><dd>{formatCount(selectedCohort.regime_samples)}</dd></div>
                    <div><dt>Regime unavailable</dt><dd>{formatCount(selectedCohort.excluded_regime_unavailable)}</dd></div>
                    <div><dt>Other regimes</dt><dd>{formatCount(selectedCohort.excluded_other_regimes)}</dd></div>
                  </dl>
                  <p className={styles.baselineNote}>{selectedCohort.comparison_baseline_semantics}.</p>

                  <CohortDifferenceCharts cohort={selectedCohort} />

                  <AnalysisTableFrame>
                    <table className={styles.cohortTable}>
                      <thead><tr><th scope="col">Metric</th><th scope="col">Baseline n</th><th scope="col">Cohort n</th><th scope="col">Baseline mean</th><th scope="col">Cohort mean</th><th scope="col">Difference</th><th scope="col">25th Δ</th><th scope="col">75th Δ</th></tr></thead>
                      <tbody>
                        {selectedCohort.metrics.map((metric) => (
                          <tr key={metric.key}>
                            <th scope="row">{metricLabel(metric)}</th>
                            <td>{formatCount(metric.baseline_count)}</td>
                            <td>{formatCount(metric.regime_count)}</td>
                            <td>{formatComparisonValue(metric.unit, metric.baseline_mean)}</td>
                            <td>{formatComparisonValue(metric.unit, metric.regime_mean)}</td>
                            <td>{formatComparisonValue(metric.unit, metric.mean_difference, true)}</td>
                            <td>{formatComparisonValue(metric.unit, metric.percentile_25_difference, true)}</td>
                            <td>{formatComparisonValue(metric.unit, metric.percentile_75_difference, true)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </AnalysisTableFrame>

                  <section className={styles.drilldown} aria-labelledby="po3-cohort-drilldown">
                    <div className={styles.drilldownHeader}>
                      <div>
                        <h3 id="po3-cohort-drilldown">Selected-cohort sessions</h3>
                        <p>Matched through the response&apos;s stable cohort join keys. Times are UTC bar opens and setup as-of instants.</p>
                      </div>
                      <span>{formatCount(selectedCohortRows.length)} retained rows</span>
                    </div>
                    {selectedCohortRows.length ? (
                      <AnalysisTableFrame>
                        <table className={styles.cohortTable}>
                          <thead><tr><th scope="col">Session start</th><th scope="col">Bucket</th><th scope="col">Regime</th><th scope="col">OTE</th><th scope="col">Entry-to-exit</th><th scope="col">Time ratio</th><th scope="col">Entry excursion</th><th scope="col">Opportunity move</th><th scope="col">Move ratio</th></tr></thead>
                          <tbody>
                            {selectedCohortRows.map((row) => (
                              <tr key={row.join_key}>
                                <th scope="row">{formatUtcDateTime(row.analysis_bar_start_utc)}</th>
                                <td>{BUCKET_LABELS[row.bucket_key]}</td>
                                <td>{row.regime ? formatRegime(row.regime) : "—"}</td>
                                <td>{formatComparisonValue("minutes", row.optimal_entry_time_minutes)}</td>
                                <td>{formatComparisonValue("minutes", row.entry_to_exit_span_minutes)}</td>
                                <td>{formatComparisonValue("ratio", row.time_ratio)}</td>
                                <td>{formatComparisonValue("percent", row.entry_excursion_percent)}</td>
                                <td>{formatComparisonValue("percent", row.opportunity_move_percent)}</td>
                                <td>{formatComparisonValue("percent", row.move_ratio_percent)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </AnalysisTableFrame>
                    ) : (
                      <AnalysisState>
                        No retained drilldown rows match this cohort. The response keeps the latest {formatCount(data.drilldown.row_limit)} classified rows and omitted {formatCount(data.drilldown.omitted_older_rows)} older rows.
                      </AnalysisState>
                    )}
                    {selectedCohortRows.length && data.drilldown.omitted_older_rows > 0 ? (
                      <p className={styles.baselineNote}>Drilldown is bounded to the latest {formatCount(data.drilldown.row_limit)} classified rows; {formatCount(data.drilldown.omitted_older_rows)} older rows were omitted by the source.</p>
                    ) : null}
                  </section>
                </>
              ) : (
                <AnalysisState>Select a regime cohort to compare it with its eligible baseline.</AnalysisState>
              )}
            </>
          )}

          <div className={styles.disabledStudy}>
            <label className={`${styles.inlineToggle} f-row a-center`} aria-disabled="true">
              <input type="checkbox" disabled aria-describedby="delta-unavailable-status" />
              <span>Delta / CVD conditioning</span>
            </label>
            <p id="delta-unavailable-status" className={`${styles.compactWarning} ${styles.warning}`}>
              {DELTA_UNAVAILABLE_REASON}
            </p>
          </div>
        </div>
      ) : null}
      </AnalysisSection>
    </main>
  );
}
