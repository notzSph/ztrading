"use client";

import React, { useEffect, useMemo, useState } from "react";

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
      <header className={styles.hero}>
        <span className={`${styles.eyebrow} uppercase`}>PO3</span>
        <div>
          <h1>PO3</h1>
          <p className={styles.heroCopy}>
            Review close direction, event timing, and volume context in one focused workflow.
            Each analyzed bar is classified as Aligned Up, Misaligned Up, Aligned Down, or
            Misaligned Down based on the intrabar order of the high and low. Optional bar-start
            filtering uses the same UTC resample clock as the rest of this feature.
          </p>
        </div>
        <div className={styles.metaRow}>
          <span className={styles.metaPill}>Stored OHLC feed</span>
          <span className={styles.metaPill}>UTC resample boundaries</span>
          {selectedFeed ? (
            <span className={styles.metaPill}>
              Source <TickerLabel ticker={selectedFeed.symbol} /> / {selectedFeed.timeframe}
            </span>
          ) : null}
        </div>
      </header>

      {availableFeedsError ? (
        <div className={`${styles.callout} ${styles.error}`} role="alert">{availableFeedsError}</div>
      ) : null}

      {error ? <div className={`${styles.callout} ${styles.error}`} role="alert">{error}</div> : null}

      <section className={styles.configSection}>
        <div className={styles.sectionHeader}>
          <span className={`${styles.sectionLabel} uppercase`}>Configuration</span>
          <h2>Inputs</h2>
          <p className={styles.sectionCopy}>
            Choose the stored source feed, then resample it into a higher analysis timeframe so the
            app can infer intrabar extreme order before classifying the resulting bar.
          </p>
        </div>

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

          <div className={styles.actionRow}>
            <div className={styles.actionText}>
              <strong>Current feed range</strong>
              <span className={styles.actionMeta}>
                {selectedFeed ? (
                  <>
                    {formatCount(selectedFeed.bars)} source bars from {formatUtcDateTime(selectedFeed.first_bar)} to{" "}
                    {formatUtcDateTime(selectedFeed.last_bar)}.
                  </>
                ) : (
                  "Select a stored feed to inspect the available range."
                )}
              </span>
              <span className={styles.actionMeta}>
                Bar-start filtering uses UTC bar open time on the resampled analysis timeframe.
              </span>
            </div>

            <div className={styles.buttonRow}>
              <button
                type="button"
                onClick={() => void run()}
                disabled={loading || availableFeedsLoading || !canRun}
              >
                {loading ? "Running..." : "Run Analysis"}
              </button>
            </div>
          </div>
        </div>
      </section>

      {data ? (
        <section className={styles.resultsSection}>
          <div className={styles.sectionHeader}>
            <span className={`${styles.sectionLabel} uppercase`}>Time</span>
            <h2>Directional-bar timing</h2>
            <p className={styles.sectionCopy}>
              Overall stats summarize all classified bars. Each bucket below uses the same metrics:
              optimal entry time, entry-to-exit span, time ratio, entry excursion, opportunity move,
              and move ratio.
            </p>
          </div>

          <div className={styles.metaRow}>
            <span className={styles.metaPill}>Clock {data.timezone}</span>
            <span className={styles.metaPill}>Source {data.source_timeframe}</span>
            <span className={styles.metaPill}>Analysis {data.analysis_timeframe}</span>
            <span className={styles.metaPill}>
              Bar Start {data.bar_start_time_filter ?? "All"}
            </span>
            <span className={styles.metaPill}>
              Requested {formatUtcDate(data.requested_start_date)} to {formatUtcDate(data.requested_end_date)}
            </span>
          </div>

          <div className={styles.summaryGrid}>
            {summaryCards.map((card) => (
              <article key={card.label} className={styles.summaryCard}>
                <span className={`${styles.summaryLabel} uppercase`}>{card.label}</span>
                <strong className={styles.summaryValue}>{card.value}</strong>
              </article>
            ))}
          </div>

          <div className={styles.metaRow}>
            <span className={styles.metaPill}>Source Bars {formatCount(data.total_source_bars)}</span>
            <span className={styles.metaPill}>
              Data {formatUtcDateTime(data.data_start)} to {formatUtcDateTime(data.data_end)}
            </span>
          </div>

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
        </section>
      ) : null}

      {data ? (
        <section className={styles.resultsSection}>
          <div className={styles.sectionHeader}>
            <span className={`${styles.sectionLabel} uppercase`}>Volume · PO3</span>
            <h2>+PO3 and -PO3 flow filters</h2>
            <p className={styles.sectionCopy}>
              +PO3 is an early low; -PO3 is an early high. This layer will evaluate delta/CVD at the live event,
              then measure forward return. It does not use the completed hourly close to define the setup.
            </p>
          </div>
          <div className={styles.configPanel}>
            <label className={styles.field}>
              <span className={`${styles.fieldLabel} uppercase`}>Optional</span>
              <span className={styles.actionText}>
                <input type="checkbox" checked={showCombinedPo3} onChange={(event) => setShowCombinedPo3(event.target.checked)} />
                Show combined PO3
              </span>
            </label>
            <div className={`${styles.callout} ${styles.warning}`}>
              {showCombinedPo3
                ? "Combined PO3 will be shown only after the causal volume study is complete. Separate +PO3 and -PO3 remain the primary read."
                : "Combined PO3 is off by default. Separate +PO3 and -PO3 statistics are the primary read."}
            </div>
          </div>
        </section>
      ) : null}
    </main>
  );
}
