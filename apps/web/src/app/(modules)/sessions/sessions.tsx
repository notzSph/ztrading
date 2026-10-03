"use client";

import React, { useEffect, useMemo, useState } from "react";

import { AnalysisHeader, AnalysisSection, AnalysisState, AnalysisTableFrame } from "@/lib/ui/analysisWorkflow/analysisWorkflow";
import TickerLabel from "@/lib/ui/tickerLabel/tickerLabel";
import styles from "./sessions.module.scss";

type OhlcFeedOption = {
  symbol: string;
  timeframe: string;
  bars: number;
  first_bar: string;
  last_bar: string;
};

type SessionWindowConfig = {
  label: string;
  start: string;
  end: string;
};

type SessionWindowStats = {
  label: string;
  samples: number;
  bullish_count: number;
  bullish_rate: number;
  bearish_count: number;
  bearish_rate: number;
  average_delta: number;
  average_abs_delta: number;
  median_abs_delta: number;
};

type SessionMagnitudeComparison = {
  samples: number;
  second_bigger_count: number;
  second_bigger_rate: number;
  first_bigger_count: number;
  first_bigger_rate: number;
  equal_abs_delta_count: number;
  equal_abs_delta_rate: number;
};

type SessionDirectionalMatrixRow = {
  first_direction: "bullish" | "bearish";
  second_direction: "bullish" | "bearish";
  count: number;
  rate: number;
};

type SessionConditionalBreakdown = {
  samples: number;
  second_bullish_count: number;
  second_bullish_rate: number;
  second_bearish_count: number;
  second_bearish_rate: number;
  second_bigger_count: number;
  second_bigger_rate: number;
  first_bigger_count: number;
  first_bigger_rate: number;
  equal_abs_delta_count: number;
  equal_abs_delta_rate: number;
  average_second_delta: number;
  average_second_abs_delta: number;
};

type SessionPerTradingDayRow = {
  trading_week: string;
  trading_date: string;
  first_delta: number;
  first_abs_delta: number;
  first_direction: "bullish" | "bearish";
  second_delta: number;
  second_abs_delta: number;
  second_direction: "bullish" | "bearish";
  direction_relation: "same" | "opposite";
  second_bigger: boolean;
  first_bigger: boolean;
  equal_abs_delta: boolean;
};

type SessionRangeBreakDistributionRow = {
  classification: string;
  count: number;
  rate: number;
};

type SessionRangeBreakDayRow = {
  trading_week: string;
  trading_date: string;
  status: "classified" | "unavailable";
  unavailable_reason: "missing_first_window" | "missing_second_window" | "unfinished_second_window" | null;
  first_window_bars: number;
  second_window_bars: number;
  classification: string | null;
  breach_order: "none" | "upper_only" | "lower_only" | "lower_then_upper" | "upper_then_lower" | "ambiguous_same_bar" | null;
  close_location: "above" | "inside" | "below" | null;
  reference_high: number | null;
  reference_low: number | null;
  reference_range: number | null;
  second_high: number | null;
  second_low: number | null;
  second_close: number | null;
  upper_excursion_range_units: number | null;
  lower_excursion_range_units: number | null;
};

type SessionRangeBreakTaxonomy = {
  definitions: {
    reference: string;
    breach: string;
    continuation: string;
    failed_break: string;
    both_side_order: string;
    excursion: string;
    availability: string;
  };
  samples: number;
  candidate_days: number;
  unavailable_days: number;
  missing_first_window_days: number;
  missing_second_window_days: number;
  unfinished_second_window_days: number;
  zero_range_days: number;
  distribution: SessionRangeBreakDistributionRow[];
  excursions: {
    samples: number;
    average_upper_range_units: number | null;
    average_lower_range_units: number | null;
  };
  rows: SessionRangeBreakDayRow[];
};

type SessionResponse = {
  symbol: string;
  timeframe: string;
  timezone: string;
  trading_day_start: string;
  trading_day_end: string;
  requested_start_date: string;
  requested_end_date: string;
  analyzed_start_date: string;
  analyzed_end_date: string;
  total_bars: number;
  total_samples: number;
  first_window: SessionWindowConfig;
  second_window: SessionWindowConfig;
  first_window_stats: SessionWindowStats;
  second_window_stats: SessionWindowStats;
  same_direction_count: number;
  same_direction_rate: number;
  opposite_direction_count: number;
  opposite_direction_rate: number;
  same_direction_comparison: SessionMagnitudeComparison;
  opposite_direction_comparison: SessionMagnitudeComparison;
  directional_matrix: SessionDirectionalMatrixRow[];
  conditionals: {
    first_bullish: SessionConditionalBreakdown;
    first_bearish: SessionConditionalBreakdown;
  };
  per_trading_day_rows: SessionPerTradingDayRow[];
  range_break_taxonomy: SessionRangeBreakTaxonomy;
};

const NEW_YORK_FORMATTER = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "America/New_York",
});

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unknown error";
}

function formatCount(value: number) {
  return new Intl.NumberFormat("en-US").format(value);
}

function formatRate(value: number) {
  return `${value.toFixed(2)}%`;
}

function formatDelta(value: number) {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}`;
}

function formatTaxonomyLabel(value: string) {
  return value
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function formatRangeUnits(value: number | null) {
  return value === null ? "—" : `${value.toFixed(2)}×`;
}

function formatTradingDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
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

function addUtcDay(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

function deriveTradingDate(value: string | null) {
  if (!value) {
    return "";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const parts = NEW_YORK_FORMATTER.formatToParts(date);
  const partMap = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const baseDate = `${partMap.year}-${partMap.month}-${partMap.day}`;
  const hour = Number(partMap.hour ?? "0");

  return hour >= 18 ? addUtcDay(baseDate) : baseDate;
}

function DirectionPill({ direction }: { direction: "bullish" | "bearish" }) {
  return (
    <span
      className={`${styles.directionPill} ${
        direction === "bullish" ? styles.bullishPill : styles.bearishPill
      }`}
    >
      {direction === "bullish" ? "Bullish" : "Bearish"}
    </span>
  );
}

function WindowStatCard({
  title,
  window,
}: {
  title: string;
  window: SessionWindowStats;
}) {
  return (
    <article className={styles.windowCard}>
      <div className={styles.cardHeader}>
        <span className={styles.sectionLabel}>{title}</span>
        <strong>{window.label}</strong>
      </div>
      <div className={styles.statList}>
        <div className={styles.statRow}>
          <span>Samples</span>
          <strong>{formatCount(window.samples)}</strong>
        </div>
        <div className={styles.statRow}>
          <span>Avg Delta</span>
          <strong>{formatDelta(window.average_delta)}</strong>
        </div>
        <div className={styles.statRow}>
          <span>Avg |Delta|</span>
          <strong>{window.average_abs_delta.toFixed(2)}</strong>
        </div>
        <div className={styles.statRow}>
          <span>Median |Delta|</span>
          <strong>{window.median_abs_delta.toFixed(2)}</strong>
        </div>
        <div className={styles.statRow}>
          <span>Bullish</span>
          <strong>
            {formatCount(window.bullish_count)} ({formatRate(window.bullish_rate)})
          </strong>
        </div>
        <div className={styles.statRow}>
          <span>Bearish</span>
          <strong>
            {formatCount(window.bearish_count)} ({formatRate(window.bearish_rate)})
          </strong>
        </div>
      </div>
    </article>
  );
}

function MagnitudeCard({
  title,
  comparison,
}: {
  title: string;
  comparison: SessionMagnitudeComparison;
}) {
  return (
    <article className={styles.windowCard}>
      <div className={styles.cardHeader}>
        <span className={styles.sectionLabel}>Magnitude</span>
        <strong>{title}</strong>
      </div>
      <div className={styles.statList}>
        <div className={styles.statRow}>
          <span>Samples</span>
          <strong>{formatCount(comparison.samples)}</strong>
        </div>
        <div className={styles.statRow}>
          <span>Window 2 Bigger</span>
          <strong>
            {formatCount(comparison.second_bigger_count)} ({formatRate(comparison.second_bigger_rate)})
          </strong>
        </div>
        <div className={styles.statRow}>
          <span>Window 1 Bigger</span>
          <strong>
            {formatCount(comparison.first_bigger_count)} ({formatRate(comparison.first_bigger_rate)})
          </strong>
        </div>
        <div className={styles.statRow}>
          <span>Equal |Delta|</span>
          <strong>
            {formatCount(comparison.equal_abs_delta_count)} ({formatRate(comparison.equal_abs_delta_rate)})
          </strong>
        </div>
      </div>
    </article>
  );
}

function ConditionalCard({
  title,
  breakdown,
}: {
  title: string;
  breakdown: SessionConditionalBreakdown;
}) {
  return (
    <article className={styles.windowCard}>
      <div className={styles.cardHeader}>
        <span className={styles.sectionLabel}>Conditional</span>
        <strong>{title}</strong>
      </div>
      <div className={styles.statList}>
        <div className={styles.statRow}>
          <span>Samples</span>
          <strong>{formatCount(breakdown.samples)}</strong>
        </div>
        <div className={styles.statRow}>
          <span>Window 2 Bullish</span>
          <strong>
            {formatCount(breakdown.second_bullish_count)} ({formatRate(breakdown.second_bullish_rate)})
          </strong>
        </div>
        <div className={styles.statRow}>
          <span>Window 2 Bearish</span>
          <strong>
            {formatCount(breakdown.second_bearish_count)} ({formatRate(breakdown.second_bearish_rate)})
          </strong>
        </div>
        <div className={styles.statRow}>
          <span>Window 2 Bigger</span>
          <strong>
            {formatCount(breakdown.second_bigger_count)} ({formatRate(breakdown.second_bigger_rate)})
          </strong>
        </div>
        <div className={styles.statRow}>
          <span>Window 1 Bigger</span>
          <strong>
            {formatCount(breakdown.first_bigger_count)} ({formatRate(breakdown.first_bigger_rate)})
          </strong>
        </div>
        <div className={styles.statRow}>
          <span>Equal |Delta|</span>
          <strong>
            {formatCount(breakdown.equal_abs_delta_count)} ({formatRate(breakdown.equal_abs_delta_rate)})
          </strong>
        </div>
        <div className={styles.statRow}>
          <span>Window 2 Expectancy</span>
          <strong>{formatDelta(breakdown.average_second_delta)}</strong>
        </div>
        <div className={styles.statRow}>
          <span>Window 2 Avg |Delta|</span>
          <strong>{breakdown.average_second_abs_delta.toFixed(2)}</strong>
        </div>
      </div>
    </article>
  );
}

export default function SessionsClient() {
  const apiBase = useMemo(
    () => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""),
    [],
  );

  const [symbol, setSymbol] = useState("");
  const [timeframe, setTimeframe] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [firstWindowStart, setFirstWindowStart] = useState("");
  const [firstWindowEnd, setFirstWindowEnd] = useState("");
  const [secondWindowStart, setSecondWindowStart] = useState("");
  const [secondWindowEnd, setSecondWindowEnd] = useState("");

  const [availableFeeds, setAvailableFeeds] = useState<OhlcFeedOption[]>([]);
  const [availableFeedsLoading, setAvailableFeedsLoading] = useState(true);
  const [availableFeedsError, setAvailableFeedsError] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState<SessionResponse | null>(null);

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

  const availableTimeframes = useMemo(
    () => availableFeeds.filter((feed) => feed.symbol === symbol).map((feed) => feed.timeframe),
    [availableFeeds, symbol],
  );

  const selectedFeed = useMemo(
    () => availableFeeds.find((feed) => feed.symbol === symbol && feed.timeframe === timeframe) ?? null,
    [availableFeeds, symbol, timeframe],
  );

  useEffect(() => {
    if (!availableFeeds.length) {
      return;
    }

    const currentExists = availableFeeds.some(
      (feed) => feed.symbol === symbol && feed.timeframe === timeframe,
    );
    if (currentExists) {
      return;
    }

    const nextFeed = availableFeeds.find((feed) => feed.symbol === symbol) ?? availableFeeds[0];
    setSymbol(nextFeed.symbol);
    setTimeframe(nextFeed.timeframe);
  }, [availableFeeds, symbol, timeframe]);

  useEffect(() => {
    if (!selectedFeed) {
      return;
    }

    setStartDate(deriveTradingDate(selectedFeed.first_bar));
    setEndDate(deriveTradingDate(selectedFeed.last_bar));
  }, [selectedFeed]);

  const invalidDateRange = Boolean(startDate && endDate && startDate > endDate);
  const canRun = Boolean(
    apiBase &&
      selectedFeed &&
      startDate &&
      endDate &&
      firstWindowStart &&
      firstWindowEnd &&
      secondWindowStart &&
      secondWindowEnd &&
      !invalidDateRange,
  );

  const summaryCards = useMemo(() => {
    if (!data) {
      return [];
    }

    return [
      { label: "Total Samples", value: formatCount(data.total_samples) },
      { label: "Same Direction", value: `${formatCount(data.same_direction_count)} (${formatRate(data.same_direction_rate)})` },
      { label: "Opposite Direction", value: `${formatCount(data.opposite_direction_count)} (${formatRate(data.opposite_direction_rate)})` },
      {
        label: "Analyzed Range",
        value: `${formatTradingDate(data.analyzed_start_date)} to ${formatTradingDate(data.analyzed_end_date)}`,
      },
    ];
  }, [data]);

  async function run() {
    if (!canRun || !apiBase) {
      return;
    }

    setLoading(true);
    setError("");

    try {
      const url = new URL(`${apiBase}/api/v1/ta/sessions`);
      url.searchParams.set("symbol", symbol);
      url.searchParams.set("timeframe", timeframe);
      url.searchParams.set("start_date", startDate);
      url.searchParams.set("end_date", endDate);
      url.searchParams.set("first_window_start", firstWindowStart);
      url.searchParams.set("first_window_end", firstWindowEnd);
      url.searchParams.set("second_window_start", secondWindowStart);
      url.searchParams.set("second_window_end", secondWindowEnd);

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
        throw new Error(payload?.detail ?? `Session request failed (${res.status})`);
      }

      setData((await res.json()) as SessionResponse);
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
        eyebrow="Sessions"
        title="Window-vs-window session comparison"
        description="Compare two intraday windows on the stored OHLC feed using the canonical America/New_York 18:00-to-17:00 trading-day model. All window inputs and resulting stats use that trading-session clock."
        meta={<>
          <span className={styles.metaPill}>Timezone America/New_York</span>
          <span className={styles.metaPill}>Trading day 18:00 to 17:00</span>
          {selectedFeed ? <span className={styles.metaPill}>Feed <TickerLabel ticker={selectedFeed.symbol} /> / {selectedFeed.timeframe}</span> : null}
        </>}
      />
      <AnalysisSection stage="configuration">
        {availableFeedsError ? <AnalysisState tone="error">{availableFeedsError}</AnalysisState> : null}
        <div className={styles.configPanel}>
          <div className={styles.configurationRow}>
            <fieldset className={styles.controlGroup}>
              <legend>Feed</legend>
              <div className={styles.controlPair}>
                <select id="sessions-symbol" className={styles.symbolInput} aria-label="Feed symbol" value={symbol} onChange={(event) => setSymbol(event.target.value)} disabled={availableFeedsLoading || !availableSymbols.length}>
                  {availableSymbols.map((option) => <option key={option} value={option}>{option}</option>)}
                </select>
                <select id="sessions-timeframe" className={styles.timeframeInput} aria-label="Feed timeframe" value={timeframe} onChange={(event) => setTimeframe(event.target.value)} disabled={availableFeedsLoading || !availableTimeframes.length}>
                  {availableTimeframes.map((option) => <option key={option} value={option}>{option}</option>)}
                </select>
              </div>
            </fieldset>

            <fieldset className={`${styles.controlGroup} ${styles.dateGroup}`}>
              <legend>Trading dates</legend>
              <div className={styles.controlPair}>
                <input aria-label="Start trading date" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
                <span aria-hidden="true">to</span>
                <input aria-label="End trading date" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
              </div>
            </fieldset>

            <fieldset className={styles.controlGroup}>
              <legend>Window 1</legend>
              <div className={styles.controlPair}>
                <input aria-label="Window 1 start time" type="time" value={firstWindowStart} onChange={(event) => setFirstWindowStart(event.target.value)} />
                <span aria-hidden="true">to</span>
                <input aria-label="Window 1 end time" type="time" value={firstWindowEnd} onChange={(event) => setFirstWindowEnd(event.target.value)} />
              </div>
            </fieldset>

            <fieldset className={styles.controlGroup}>
              <legend>Window 2</legend>
              <div className={styles.controlPair}>
                <input aria-label="Window 2 start time" type="time" value={secondWindowStart} onChange={(event) => setSecondWindowStart(event.target.value)} />
                <span aria-hidden="true">to</span>
                <input aria-label="Window 2 end time" type="time" value={secondWindowEnd} onChange={(event) => setSecondWindowEnd(event.target.value)} />
              </div>
            </fieldset>
          </div>

          {invalidDateRange ? <p className={styles.warning}>End trading date must be on or after the start trading date.</p> : null}
          <div className={`${styles.actionRow} f-row j-between a-center f-wrap`}>
            <details className={styles.definitions}>
              <summary>Session definitions</summary>
              <p>Inputs use trading dates, not raw calendar dates: Sunday 18:00 New York belongs to Monday, and daylight saving time follows America/New_York. Delta is window close minus open; |Delta| is its magnitude.</p>
            </details>
            <button type="button" onClick={run} disabled={loading || availableFeedsLoading || !canRun}>
              {loading ? "Computing..." : "Run session study"}
            </button>
          </div>
        </div>
        {error ? <AnalysisState tone="error">{error}</AnalysisState> : null}
      </AnalysisSection>

      <AnalysisSection stage="results">

        {data ? (
          <>
            <div className={styles.summaryGrid}>
              {summaryCards.map((card) => (
                <article key={card.label} className={styles.summaryCard}>
                  <span className={styles.summaryLabel}>{card.label}</span>
                  <strong className={styles.summaryValue}>{card.value}</strong>
                </article>
              ))}
            </div>

            <div className={styles.metaRow}>
              <span className={styles.metaPill}>
                Requested {formatTradingDate(data.requested_start_date)} to {formatTradingDate(data.requested_end_date)}
              </span>
              <span className={styles.metaPill}>Analyzed Bars {formatCount(data.total_bars)}</span>
              <span className={styles.metaPill}>Window 1 {data.first_window.label}</span>
              <span className={styles.metaPill}>Window 2 {data.second_window.label}</span>
            </div>

            <div className={styles.resultDisclosures}>
              <details className={styles.resultDisclosure} open>
                <summary>
                  <span>Range-break / reversal taxonomy</span>
                  <small>Ex-post outcomes against the completed Window 1 high/low</small>
                </summary>
                <div className={styles.taxonomyBody}>
                  <div className={styles.taxonomySummary}>
                    <span><strong>{formatCount(data.range_break_taxonomy.samples)}</strong> classified</span>
                    <span><strong>{formatCount(data.range_break_taxonomy.unavailable_days)}</strong> unavailable</span>
                    <span>Upper avg <strong>{formatRangeUnits(data.range_break_taxonomy.excursions.average_upper_range_units)}</strong></span>
                    <span>Lower avg <strong>{formatRangeUnits(data.range_break_taxonomy.excursions.average_lower_range_units)}</strong></span>
                    <span><strong>{formatCount(data.range_break_taxonomy.zero_range_days)}</strong> zero-range</span>
                  </div>

                  {data.range_break_taxonomy.unavailable_days > 0 ? (
                    <p className={styles.dataLimit}>
                      Data limits: {formatCount(data.range_break_taxonomy.missing_first_window_days)} missing Window 1, {" "}
                      {formatCount(data.range_break_taxonomy.missing_second_window_days)} missing Window 2, and {" "}
                      {formatCount(data.range_break_taxonomy.unfinished_second_window_days)} unfinished Window 2.
                    </p>
                  ) : null}

                  <AnalysisTableFrame className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th>Outcome</th>
                          <th>Count</th>
                          <th>Frequency</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.range_break_taxonomy.distribution
                          .filter((row) => row.count > 0)
                          .map((row) => (
                            <tr key={row.classification}>
                              <td>{formatTaxonomyLabel(row.classification)}</td>
                              <td>{formatCount(row.count)}</td>
                              <td>{formatRate(row.rate)}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </AnalysisTableFrame>

                  <details className={styles.definitions}>
                    <summary>Definitions and data limits</summary>
                    <p>{data.range_break_taxonomy.definitions.reference} {data.range_break_taxonomy.definitions.breach}</p>
                    <p>{data.range_break_taxonomy.definitions.continuation} {data.range_break_taxonomy.definitions.failed_break}</p>
                    <p>{data.range_break_taxonomy.definitions.both_side_order}</p>
                    <p>{data.range_break_taxonomy.definitions.excursion} {data.range_break_taxonomy.definitions.availability}</p>
                    <p>This completed-window study is descriptive and ex-post. It is not a live signal or backtest.</p>
                  </details>

                  <details className={styles.dayDrilldown}>
                    <summary>Per-day drilldown ({formatCount(data.range_break_taxonomy.candidate_days)})</summary>
                    <AnalysisTableFrame className={styles.tableWrap}>
                      <table className={`${styles.table} ${styles.drilldownTable}`}>
                        <thead>
                          <tr>
                            <th>Trading date</th>
                            <th>Status / outcome</th>
                            <th>Order</th>
                            <th>Close</th>
                            <th>Reference H / L</th>
                            <th>Upper / lower excursion</th>
                            <th>Bars W1 / W2</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.range_break_taxonomy.rows.map((row) => (
                            <tr key={row.trading_date}>
                              <td>{formatTradingDate(row.trading_date)}</td>
                              <td>{formatTaxonomyLabel(row.classification ?? row.unavailable_reason ?? row.status)}</td>
                              <td>{row.breach_order ? formatTaxonomyLabel(row.breach_order) : "—"}</td>
                              <td>{row.second_close === null ? "—" : row.second_close.toFixed(2)}</td>
                              <td>{row.reference_high === null || row.reference_low === null ? "—" : `${row.reference_high.toFixed(2)} / ${row.reference_low.toFixed(2)}`}</td>
                              <td>{formatRangeUnits(row.upper_excursion_range_units)} / {formatRangeUnits(row.lower_excursion_range_units)}</td>
                              <td>{formatCount(row.first_window_bars)} / {formatCount(row.second_window_bars)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </AnalysisTableFrame>
                  </details>
                </div>
              </details>

              <details className={styles.resultDisclosure}>
                <summary>
                  <span>Window statistics</span>
                  <small>Samples, direction rates, delta, and magnitude for both windows</small>
                </summary>
                <div className={styles.analysisGrid}>
                  <WindowStatCard title="Window 1" window={data.first_window_stats} />
                  <WindowStatCard title="Window 2" window={data.second_window_stats} />
                </div>
              </details>

              <details className={styles.resultDisclosure}>
                <summary>
                  <span>Magnitude comparison</span>
                  <small>Same-direction and opposite-direction size comparisons</small>
                </summary>
                <div className={styles.analysisGrid}>
                  <MagnitudeCard title="Same Direction" comparison={data.same_direction_comparison} />
                  <MagnitudeCard title="Opposite Direction" comparison={data.opposite_direction_comparison} />
                </div>
              </details>

              <details className={styles.resultDisclosure}>
                <summary>
                  <span>Directional combinations</span>
                  <small>All bullish and bearish window pairings</small>
                </summary>
                <AnalysisTableFrame className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Window 1</th>
                    <th>Window 2</th>
                    <th>Count</th>
                    <th>Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {data.directional_matrix.map((row) => (
                    <tr key={`${row.first_direction}-${row.second_direction}`}>
                      <td>
                        <DirectionPill direction={row.first_direction} />
                      </td>
                      <td>
                        <DirectionPill direction={row.second_direction} />
                      </td>
                      <td>{formatCount(row.count)}</td>
                      <td>{formatRate(row.rate)}</td>
                    </tr>
                  ))}
                </tbody>
                  </table>
                </AnalysisTableFrame>
              </details>

              <details className={styles.resultDisclosure}>
                <summary>
                  <span>Conditional statistics</span>
                  <small>Window 2 outcomes conditioned on Window 1 direction</small>
                </summary>
                <div className={styles.analysisGrid}>
                  <ConditionalCard title="When Window 1 Is Bullish" breakdown={data.conditionals.first_bullish} />
                  <ConditionalCard title="When Window 1 Is Bearish" breakdown={data.conditionals.first_bearish} />
                </div>
              </details>
            </div>
          </>
        ) : (
          <AnalysisState>
            Pick two New York session windows and run the study to populate the comparison cards, matrix, and
            conditional breakdowns.
          </AnalysisState>
        )}
      </AnalysisSection>
    </main>
  );
}
