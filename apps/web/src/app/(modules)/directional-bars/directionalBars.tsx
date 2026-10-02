"use client";

import React, { useEffect, useMemo, useState } from "react";

import { AnalysisHeader, AnalysisSection, AnalysisState } from "@/lib/ui/analysisWorkflow/analysisWorkflow";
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
  summaries: DirectionalBarBucketSummary[];
};

const ANALYSIS_TIMEFRAME_OPTIONS = ["1h", "4h", "1d"];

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
              <th key={metric.key}>{metric.label} mean</th>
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
                <td>{metric.label}</td>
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
  const [showCombinedPo3, setShowCombinedPo3] = useState(false);

  const [availableFeeds, setAvailableFeeds] = useState<OhlcFeedOption[]>([]);
  const [availableFeedsLoading, setAvailableFeedsLoading] = useState(true);
  const [availableFeedsError, setAvailableFeedsError] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState<DirectionalBarResponse | null>(null);

  useEffect(() => {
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
        setAvailableFeeds([]);
        setAvailableFeedsError(getErrorMessage(nextError));
      } finally {
        setAvailableFeedsLoading(false);
      }
    };

    loadFeeds();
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

  async function run() {
    if (!canRun || !apiBase) {
      return;
    }

    setLoading(true);
    setError("");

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
      });

      if (res.status === 401) {
        window.location.href = "/login";
        return;
      }

      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload?.detail ?? `Directional bar request failed (${res.status})`);
      }

      setData((await res.json()) as DirectionalBarResponse);
    } catch (nextError) {
      setData(null);
      setError(getErrorMessage(nextError));
    } finally {
      setLoading(false);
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
              <span className={`${styles.fieldLabel} uppercase`}>Symbol</span>
              <select
                id="directional-bars-symbol"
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
              <span className={`${styles.fieldLabel} uppercase`}>Source Feed</span>
              <select
                id="directional-bars-source-timeframe"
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
              <span className={`${styles.fieldLabel} uppercase`}>Analysis Timeframe</span>
              <select
                id="directional-bars-analysis-timeframe"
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
              <span className={`${styles.fieldLabel} uppercase`}>Bar Start Time</span>
              <select
                id="directional-bars-bar-start-time"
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
            <p>Each bucket reports optimal-entry time, entry-to-exit span, time ratio, entry excursion, opportunity move and move ratio. Overall includes every classified bar.</p>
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
      ) : <AnalysisState>Configure the source sample and run the analysis to populate PO3 timing and flow results.</AnalysisState>}

      {data ? (
        <div className={styles.resultsSection}>
          <div className={`${styles.volumeHeader} f-row j-between a-baseline f-wrap`}>
            <strong>+PO3 / −PO3 flow</strong>
            <span>+PO3 is an early low; −PO3 is an early high. Delta/CVD is evaluated at the live event, before the completed hourly close.</span>
          </div>
          <div className={`${styles.volumeControls} f-row a-center f-wrap`}>
            <label className={`${styles.inlineToggle} f-row a-center`}>
              <input
                type="checkbox"
                checked={showCombinedPo3}
                onChange={(event) => setShowCombinedPo3(event.target.checked)}
                aria-describedby="combined-po3-status"
              />
              <span>Show combined PO3</span>
            </label>
            <p id="combined-po3-status" className={`${styles.compactWarning} ${styles.warning}`}>
              {showCombinedPo3
                ? "Combined results remain unavailable until the causal volume study is complete; separate +PO3 and −PO3 stay primary."
                : "Separate +PO3 and −PO3 are primary; combined results require the completed causal volume study."}
            </p>
          </div>
        </div>
      ) : null}
      </AnalysisSection>
    </main>
  );
}
