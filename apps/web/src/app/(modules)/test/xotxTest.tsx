"use client";

import React, { useEffect, useMemo, useState } from "react";

import TickerLabel from "@/lib/ui/tickerLabel/tickerLabel";
import styles from "./test.module.scss";

type OhlcFeedOption = {
  symbol: string;
  timeframe: string;
  bars: number;
  first_bar: string;
  last_bar: string;
};

type XotxDirection = "all" | "bullish" | "bearish" | "neutral";

type XotxDirectionSummary = {
  period_direction: XotxDirection;
  periods: number;
  hot: number;
  lot: number;
};

type XotxRow = {
  period_direction: XotxDirection;
  xotx_type: "HOT" | "LOT";
  bucket_value: number;
  bucket_label: string;
  count: number;
  percentage: number;
};

type XotxResponse = {
  symbol: string;
  timeframe: string;
  xotx_timeframe: "D" | "W" | "M" | "Q" | "Y";
  distribution: "hour" | "day";
  total_bars: number;
  total_periods: number;
  data_start: string | null;
  data_end: string | null;
  totals: {
    hot: number;
    lot: number;
  };
  direction_summaries: XotxDirectionSummary[];
  rows: XotxRow[];
};

const XOTX_TIMEFRAMES = [
  { value: "D", label: "Daily" },
  { value: "W", label: "Weekly" },
  { value: "M", label: "Monthly" },
  { value: "Q", label: "Quarterly" },
  { value: "Y", label: "Yearly" },
] as const;

const DISTRIBUTIONS = [
  { value: "hour", label: "By Hour" },
  { value: "day", label: "By Day Of Week" },
] as const;

const TYPE_FILTERS = [
  { value: "All", label: "All rows" },
  { value: "HOT", label: "HOT only" },
  { value: "LOT", label: "LOT only" },
] as const;

const DIRECTION_LABELS: Record<XotxDirection, string> = {
  all: "All periods",
  bullish: "Bullish periods",
  bearish: "Bearish periods",
  neutral: "Neutral periods",
};

const DIRECTION_PILL_LABELS: Record<XotxDirection, string> = {
  all: "All",
  bullish: "Bullish",
  bearish: "Bearish",
  neutral: "Neutral",
};

const DIRECTION_ORDER: Record<XotxDirection, number> = {
  all: 0,
  bullish: 1,
  bearish: 2,
  neutral: 3,
};

const SORT_OPTIONS = [
  { value: "bucket_asc", label: "Bucket A-Z" },
  { value: "count_desc", label: "Count high to low" },
  { value: "count_asc", label: "Count low to high" },
  { value: "percentage_desc", label: "Percentage high to low" },
  { value: "percentage_asc", label: "Percentage low to high" },
] as const;

function formatDateTime(value: string | null) {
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
    timeZone: "UTC",
  }).format(date);
}

function formatPercentage(value: number) {
  return `${value.toFixed(2)}%`;
}

export default function XotxTestClient() {
  const apiBase = useMemo(
    () => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""),
    [],
  );

  const [symbol, setSymbol] = useState("");
  const [timeframe, setTimeframe] = useState("");
  const [xotxTimeframe, setXotxTimeframe] = useState<"D" | "W" | "M" | "Q" | "Y">("D");
  const [distribution, setDistribution] = useState<"hour" | "day">("hour");
  const [typeFilter, setTypeFilter] = useState<"All" | "HOT" | "LOT">("All");
  const [directionFilter, setDirectionFilter] = useState<XotxDirection>("all");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<
    "bucket_asc" | "count_desc" | "count_asc" | "percentage_desc" | "percentage_asc"
  >("bucket_asc");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState<XotxResponse | null>(null);
  const [availableFeeds, setAvailableFeeds] = useState<OhlcFeedOption[]>([]);
  const [availableFeedsLoading, setAvailableFeedsLoading] = useState(true);
  const [availableFeedsError, setAvailableFeedsError] = useState("");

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

        const feeds = (await res.json()) as OhlcFeedOption[];
        setAvailableFeeds(feeds);
      } catch (nextError) {
        setAvailableFeeds([]);
        setAvailableFeedsError(
          nextError instanceof Error ? nextError.message : "Unknown error",
        );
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
    () =>
      availableFeeds
        .filter((feed) => feed.symbol === symbol)
        .map((feed) => feed.timeframe),
    [availableFeeds, symbol],
  );

  const selectedFeed = useMemo(
    () =>
      availableFeeds.find(
        (feed) => feed.symbol === symbol && feed.timeframe === timeframe,
      ) ?? null,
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

    const nextFeed =
      availableFeeds.find((feed) => feed.symbol === symbol) ?? availableFeeds[0];

    setSymbol(nextFeed.symbol);
    setTimeframe(nextFeed.timeframe);
  }, [availableFeeds, symbol, timeframe]);

  const directionFilters = useMemo(() => {
    if (!data) {
      return [{ value: "all", label: DIRECTION_LABELS.all }];
    }

    const scoped = data.direction_summaries
      .filter((summary) => summary.period_direction !== "all" && summary.periods > 0)
      .map((summary) => ({
        value: summary.period_direction,
        label: DIRECTION_LABELS[summary.period_direction],
      }));

    return [{ value: "all", label: DIRECTION_LABELS.all }, ...scoped];
  }, [data]);

  useEffect(() => {
    if (!directionFilters.some((option) => option.value === directionFilter)) {
      setDirectionFilter("all");
    }
  }, [directionFilter, directionFilters]);

  const selectedDirectionSummary = useMemo(() => {
    if (!data) {
      return null;
    }

    return (
      data.direction_summaries.find(
        (summary) => summary.period_direction === directionFilter,
      ) ??
      data.direction_summaries.find((summary) => summary.period_direction === "all") ??
      null
    );
  }, [data, directionFilter]);

  const filteredRows = useMemo(() => {
    if (!data) {
      return [];
    }

    const normalizedSearch = search.trim().toLowerCase();

    const rows = data.rows.filter((row) => {
      if (row.period_direction !== directionFilter) {
        return false;
      }

      if (typeFilter !== "All" && row.xotx_type !== typeFilter) {
        return false;
      }

      if (!normalizedSearch) {
        return true;
      }

      return (
        row.bucket_label.toLowerCase().includes(normalizedSearch) ||
        row.xotx_type.toLowerCase().includes(normalizedSearch) ||
        row.period_direction.toLowerCase().includes(normalizedSearch)
      );
    });

    return [...rows].sort((a, b) => {
      const directionRank =
        DIRECTION_ORDER[a.period_direction] - DIRECTION_ORDER[b.period_direction];

      if (sortBy === "count_desc") {
        return (
          b.count - a.count ||
          directionRank ||
          a.bucket_value - b.bucket_value ||
          a.xotx_type.localeCompare(b.xotx_type)
        );
      }
      if (sortBy === "count_asc") {
        return (
          a.count - b.count ||
          directionRank ||
          a.bucket_value - b.bucket_value ||
          a.xotx_type.localeCompare(b.xotx_type)
        );
      }
      if (sortBy === "percentage_desc") {
        return (
          b.percentage - a.percentage ||
          directionRank ||
          a.bucket_value - b.bucket_value ||
          a.xotx_type.localeCompare(b.xotx_type)
        );
      }
      if (sortBy === "percentage_asc") {
        return (
          a.percentage - b.percentage ||
          directionRank ||
          a.bucket_value - b.bucket_value ||
          a.xotx_type.localeCompare(b.xotx_type)
        );
      }
      if (a.bucket_value !== b.bucket_value) {
        return a.bucket_value - b.bucket_value;
      }
      return directionRank || a.xotx_type.localeCompare(b.xotx_type);
    });
  }, [data, directionFilter, search, sortBy, typeFilter]);

  const summaryCards = useMemo(
    () =>
      data
        ? [
            { label: "Bars Analyzed", value: data.total_bars.toLocaleString() },
            {
              label: "Periods In Scope",
              value: (selectedDirectionSummary?.periods ?? data.total_periods).toLocaleString(),
            },
            {
              label: "HOT Hits",
              value: (selectedDirectionSummary?.hot ?? data.totals.hot).toLocaleString(),
            },
            {
              label: "LOT Hits",
              value: (selectedDirectionSummary?.lot ?? data.totals.lot).toLocaleString(),
            },
          ]
        : [],
    [data, selectedDirectionSummary],
  );

  const run = async () => {
    if (!apiBase) {
      setError("NEXT_PUBLIC_API_URL is not set");
      setData(null);
      return;
    }

    if (!symbol.trim() || !timeframe.trim()) {
      setError("Choose a stored feed before running the XOTX analysis.");
      setData(null);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const url = new URL(`${apiBase}/api/v1/ta/xotx`);
      url.searchParams.set("symbol", symbol.trim());
      url.searchParams.set("timeframe", timeframe.trim());
      url.searchParams.set("xotx_timeframe", xotxTimeframe);
      url.searchParams.set("distribution", distribution);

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
        throw new Error(payload?.detail ?? `Request failed (${res.status})`);
      }

      setData((await res.json()) as XotxResponse);
    } catch (nextError) {
      setData(null);
      setError(nextError instanceof Error ? nextError.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className={styles.page} aria-busy={loading}>
      <header className={styles.hero}>
        <span className={styles.eyebrow}>Test</span>
        <div>
          <h1>XOTX Analysis</h1>
          <p className={styles.heroCopy}>
            Phase-one XOTX port from the verified zQuant math. This test surface runs the stored OHLC
            feed through the new backend XOTX route and renders the distribution output directly in-app.
          </p>
        </div>
        <div className={styles.metaRow}>
          <span className={styles.metaPill}>Isolated /test surface</span>
          <span className={styles.metaPill}>JSON-backed</span>
          <span className={styles.metaPill}>No export flow</span>
        </div>
      </header>

      <section className={styles.configSection}>
        <div className={styles.sectionHeader}>
          <span className={styles.sectionLabel}>Configuration</span>
          <h2>Run XOTX</h2>
          <p className={styles.sectionCopy}>
            Choose from the OHLC feeds currently stored in the DB, then select the XOTX period and
            output distribution axis.
          </p>
        </div>

        <div className={styles.configPanel}>
          <div className={styles.controlsGrid}>
            <label className={styles.field} htmlFor="xotx-symbol">
              <span className={styles.fieldLabel}>Stored Feed Symbol</span>
              <select
                id="xotx-symbol"
                className={styles.fieldInput}
                value={symbol}
                onChange={(event) => {
                  const nextSymbol = event.target.value;
                  setSymbol(nextSymbol);

                  const nextFeed = availableFeeds.find(
                    (feed) => feed.symbol === nextSymbol,
                  );
                  if (nextFeed) {
                    setTimeframe(nextFeed.timeframe);
                  }
                }}
                disabled={availableFeedsLoading || !availableSymbols.length}
              >
                {!availableSymbols.length ? (
                  <option value="">
                    {availableFeedsLoading ? "Loading feeds..." : "No feeds available"}
                  </option>
                ) : null}
                {availableSymbols.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>

            <label className={styles.field} htmlFor="xotx-feed-timeframe">
              <span className={styles.fieldLabel}>Feed Timeframe</span>
              <select
                id="xotx-feed-timeframe"
                className={styles.fieldInput}
                value={timeframe}
                onChange={(event) => setTimeframe(event.target.value)}
                disabled={availableFeedsLoading || !availableTimeframes.length}
              >
                {!availableTimeframes.length ? (
                  <option value="">
                    {availableFeedsLoading ? "Loading timeframes..." : "No timeframes available"}
                  </option>
                ) : null}
                {availableTimeframes.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>

            <label className={styles.field} htmlFor="xotx-period">
              <span className={styles.fieldLabel}>XOTX Period</span>
              <select
                id="xotx-period"
                className={styles.fieldInput}
                value={xotxTimeframe}
                onChange={(event) =>
                  setXotxTimeframe(event.target.value as "D" | "W" | "M" | "Q" | "Y")
                }
              >
                {XOTX_TIMEFRAMES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <label className={styles.field} htmlFor="xotx-distribution">
              <span className={styles.fieldLabel}>Distribution</span>
              <select
                id="xotx-distribution"
                className={styles.fieldInput}
                value={distribution}
                onChange={(event) => setDistribution(event.target.value as "hour" | "day")}
              >
                {DISTRIBUTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className={styles.actionRow}>
            <div className={styles.actionText}>
              <span className={styles.sectionLabel}>Run</span>
              <p className={styles.actionMeta}>
                The stored feed selector comes from the live DB-backed OHLC inventory, so this page only
                offers symbol/timeframe combinations that currently exist.
              </p>
            </div>

            <div className={styles.buttonRow}>
              <button
                type="button"
                onClick={run}
                disabled={
                  loading ||
                  availableFeedsLoading ||
                  !selectedFeed
                }
              >
                {loading ? "Computing..." : "Run XOTX"}
              </button>
            </div>
          </div>

          {selectedFeed ? (
            <div className={styles.callout}>
              Loaded feed <strong><TickerLabel ticker={selectedFeed.symbol} /></strong> / <strong>{selectedFeed.timeframe}</strong> with{" "}
              <strong>{selectedFeed.bars.toLocaleString()}</strong> bars from{" "}
              <strong>{formatDateTime(selectedFeed.first_bar)}</strong> to{" "}
              <strong>{formatDateTime(selectedFeed.last_bar)}</strong>.
            </div>
          ) : null}
        </div>
      </section>

      {availableFeedsError ? (
        <div className={`${styles.callout} ${styles.error}`} role="alert">
          {availableFeedsError}
        </div>
      ) : null}

      {error ? (
        <div className={`${styles.callout} ${styles.error}`} role="alert">
          {error}
        </div>
      ) : null}

      <section className={styles.resultsSection}>
        <div className={styles.sectionHeader}>
          <span className={styles.sectionLabel}>Results</span>
          <h2>Distribution Table</h2>
          <p className={styles.sectionCopy}>
            The backend returns HOT and LOT distributions segmented by the selected period direction, using
            XOTX trading-session buckets on the stored OHLC wall clock. Sunday 18:00+ session bars are rolled
            into Monday before the higher-period XOTX grouping is computed.
          </p>
        </div>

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
              <span className={styles.metaPill}>Symbol <TickerLabel ticker={data.symbol} /></span>
              <span className={styles.metaPill}>Feed {data.timeframe}</span>
              <span className={styles.metaPill}>XOTX {data.xotx_timeframe}</span>
              <span className={styles.metaPill}>
                Direction {DIRECTION_LABELS[directionFilter]}
              </span>
              <span className={styles.metaPill}>
                Range {formatDateTime(data.data_start)} to {formatDateTime(data.data_end)}
              </span>
            </div>

            <div className={styles.tableFilters}>
              <label className={styles.field} htmlFor="xotx-direction-filter">
                <span className={styles.fieldLabel}>Period Direction</span>
                <select
                  id="xotx-direction-filter"
                  className={styles.fieldInput}
                  value={directionFilter}
                  onChange={(event) => setDirectionFilter(event.target.value as XotxDirection)}
                >
                  {directionFilters.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className={styles.field} htmlFor="xotx-type-filter">
                <span className={styles.fieldLabel}>XOTX Side</span>
                <select
                  id="xotx-type-filter"
                  className={styles.fieldInput}
                  value={typeFilter}
                  onChange={(event) => setTypeFilter(event.target.value as "All" | "HOT" | "LOT")}
                >
                  {TYPE_FILTERS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className={`${styles.field} ${styles.searchField}`} htmlFor="xotx-search">
                <span className={styles.fieldLabel}>Search</span>
                <input
                  id="xotx-search"
                  className={styles.fieldInput}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Filter bucket labels"
                />
              </label>

              <label className={styles.field} htmlFor="xotx-sort">
                <span className={styles.fieldLabel}>Sort</span>
                <select
                  id="xotx-sort"
                  className={styles.fieldInput}
                  value={sortBy}
                  onChange={(event) =>
                    setSortBy(
                      event.target.value as
                        | "bucket_asc"
                        | "count_desc"
                        | "count_asc"
                        | "percentage_desc"
                        | "percentage_asc",
                    )
                  }
                >
                  {SORT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className={styles.tableWrap} tabIndex={0} aria-label="XOTX distribution results">
              <table className={styles.table}>
                <caption className={styles.tableCaption}>
                  XOTX distribution results for the selected filters
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Period</th>
                    <th scope="col">XOTX</th>
                    <th scope="col">Bucket</th>
                    <th scope="col">Count</th>
                    <th scope="col">Percentage</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((row) => (
                    <tr key={`${row.period_direction}-${row.xotx_type}-${row.bucket_value}`}>
                      <td>
                        <span
                          className={`${styles.directionPill} ${
                            row.period_direction === "bullish"
                              ? styles.bullishPill
                              : row.period_direction === "bearish"
                                ? styles.bearishPill
                                : row.period_direction === "neutral"
                                  ? styles.neutralPill
                                  : styles.metaPillInline
                          }`}
                        >
                          {DIRECTION_PILL_LABELS[row.period_direction]}
                        </span>
                      </td>
                      <td>
                        <span
                          className={`${styles.typePill} ${
                            row.xotx_type === "HOT" ? styles.hotPill : styles.lotPill
                          }`}
                        >
                          {row.xotx_type}
                        </span>
                      </td>
                      <td>{row.bucket_label}</td>
                      <td>{row.count.toLocaleString()}</td>
                      <td>{formatPercentage(row.percentage)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {!filteredRows.length ? (
              <p className={styles.emptyState} role="status">
                No rows match the current table filters.
              </p>
            ) : null}
          </>
        ) : (
          <p className={styles.emptyState} role="status">
            {loading
              ? "Running XOTX analysis. Results will appear here when ready."
              : "Choose a stored feed and run the analysis to populate the XOTX distribution table."}
          </p>
        )}
      </section>
    </main>
  );
}
