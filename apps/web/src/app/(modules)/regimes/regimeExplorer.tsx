"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";

import {
  AnalysisHeader,
  AnalysisSection,
  AnalysisState,
  AnalysisTableFrame,
} from "@/lib/ui/analysisWorkflow/analysisWorkflow";
import TickerLabel from "@/lib/ui/tickerLabel/tickerLabel";

import styles from "./regimeExplorer.module.scss";

type OhlcFeed = { symbol: string; timeframe: string; bars: number; first_bar: string; last_bar: string };
type StateId =
  | "low_vol_range"
  | "low_vol_trend"
  | "normal_vol_range"
  | "normal_vol_trend"
  | "high_vol_range"
  | "high_vol_trend";
type RegimeRow = { timestamp: string; state: StateId | null; [key: string]: string | number | null };
type RegimeResponse = {
  symbol: string;
  timeframe: string;
  requested_start: string;
  requested_end: string;
  contract: { timezone: string; timestamp_semantics: string; completed_bar_rule: string; as_of: string };
  semantics: { features_and_states: string; summaries: string; forward_returns: string };
  quality: {
    timestamp_semantics: string;
    duplicate_rows: number;
    nonfinite_rows: number;
    invalid_ohlc_rows: number;
    invalid_timestamp_rows: number;
    incomplete_rows: number;
    missing_expected_bars: number;
    missing_bar_scope: string;
    sample_warning: string | null;
  };
  fit: {
    method: string;
    calibration_start: string;
    calibration_end_exclusive: string | null;
    calibration_count: number;
    thresholds: { volatility_low: number; volatility_high: number; trend_efficiency: number };
  };
  evaluation: { start: string | null; count: number };
  statistics: {
    occupancy: Record<StateId, number>;
    dwell: Record<StateId, { runs: number; mean_bars: number; median_bars: number; p90_bars: number; max_bars: number }>;
    transitions: Record<StateId, Record<StateId, number>>;
    transition_probabilities: Record<StateId, Record<StateId, number>>;
    conditional_forward_returns: Record<StateId, Record<string, {
      count: number;
      unknown: number;
      mean: number;
      median: number;
      positive_rate: number;
    }>>;
  };
  counts: { loaded: number; completed: number; modelled: number; excluded_quality: number; labelled: number };
  rows: RegimeRow[];
};

type ReturnSummary = {
  state: StateId;
  horizon: number;
  observations: number;
  unknown: number;
  mean: number | null;
  median: number | null;
  positiveRate: number | null;
};

const STATES: { id: StateId; label: string }[] = [
  { id: "low_vol_range", label: "Low vol · range" },
  { id: "low_vol_trend", label: "Low vol · trend" },
  { id: "normal_vol_range", label: "Normal vol · range" },
  { id: "normal_vol_trend", label: "Normal vol · trend" },
  { id: "high_vol_range", label: "High vol · range" },
  { id: "high_vol_trend", label: "High vol · trend" },
];
const TIMEZONES = ["UTC", "America/New_York", "America/Chicago", "Europe/London"];
const MAX_WINDOW_DAYS = 366;

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unable to run regime analysis";
}

function dateInputValue(value: string) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString().slice(0, 10);
}

function utcBoundary(date: string, endOfDay = false) {
  return `${date}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`;
}

function daysBetween(start: string, end: string) {
  const startTime = Date.parse(`${start}T00:00:00Z`);
  const endTime = Date.parse(`${end}T00:00:00Z`);
  return Number.isFinite(startTime) && Number.isFinite(endTime) ? Math.floor((endTime - startTime) / 86_400_000) : NaN;
}

function formatCount(value: number) {
  return new Intl.NumberFormat("en-US").format(value);
}

function formatPercent(value: number | null, digits = 1) {
  return value === null || !Number.isFinite(value) ? "—" : `${value.toFixed(digits)}%`;
}

function formatReturn(value: number | null) {
  if (value === null || !Number.isFinite(value)) return "—";
  const percent = value * 100;
  return `${percent > 0 ? "+" : ""}${percent.toFixed(3)}%`;
}

function formatDateTime(value: string | null, timezone: string) {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: timezone }).format(parsed);
}

function parseHorizons(value: string) {
  if (!/^\s*\d+\s*(,\s*\d+\s*)*$/.test(value)) {
    return null;
  }
  const parsed = Array.from(new Set(value.split(",").map((item) => Number(item.trim())))).sort((a, b) => a - b);
  return parsed.length >= 1 && parsed.length <= 8 && parsed.every((item) => Number.isInteger(item) && item >= 1 && item <= 252)
    ? parsed
    : null;
}

function summarizeReturns(data: RegimeResponse, horizons: number[]): ReturnSummary[] {
  return horizons.flatMap((horizon) => {
    return STATES.map(({ id }) => {
      const summary = data.statistics.conditional_forward_returns[id]?.[String(horizon)];
      return {
        state: id,
        horizon,
        observations: summary?.count ?? 0,
        unknown: summary?.unknown ?? 0,
        mean: summary?.count ? summary.mean : null,
        median: summary?.count ? summary.median : null,
        positiveRate: summary?.count ? summary.positive_rate * 100 : null,
      };
    });
  });
}

async function responseDetail(response: Response, fallback: string) {
  const body = await response.json().catch(() => null);
  return typeof body?.detail === "string" ? body.detail : `${fallback} (${response.status})`;
}

export default function RegimeExplorer() {
  const apiBase = useMemo(() => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""), []);
  const [feeds, setFeeds] = useState<OhlcFeed[]>([]);
  const [feedsLoading, setFeedsLoading] = useState(true);
  const [feedsError, setFeedsError] = useState("");
  const [symbol, setSymbol] = useState("");
  const [timeframe, setTimeframe] = useState("");
  const [timezone, setTimezone] = useState("UTC");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [asOf, setAsOf] = useState("");
  const [calibrationFraction, setCalibrationFraction] = useState(0.6);
  const [volatilityWindow, setVolatilityWindow] = useState(20);
  const [horizons, setHorizons] = useState("1,5,20");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState<RegimeResponse | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function loadFeeds() {
      if (!apiBase) {
        setFeedsError("NEXT_PUBLIC_API_URL is not set");
        setFeedsLoading(false);
        return;
      }
      try {
        const response = await fetch(`${apiBase}/api/v1/ohlc/available`, { credentials: "include", cache: "no-store", signal: controller.signal });
        if (response.status === 401) {
          window.location.href = "/login";
          return;
        }
        if (!response.ok) throw new Error(await responseDetail(response, "Feed request failed"));
        setFeeds((await response.json()) as OhlcFeed[]);
      } catch (nextError) {
        if (!controller.signal.aborted) setFeedsError(errorMessage(nextError));
      } finally {
        if (!controller.signal.aborted) setFeedsLoading(false);
      }
    }
    void loadFeeds();
    return () => controller.abort();
  }, [apiBase]);

  const symbols = useMemo(() => Array.from(new Set(feeds.map((feed) => feed.symbol))), [feeds]);
  const symbolFeeds = useMemo(() => feeds.filter((feed) => feed.symbol === symbol), [feeds, symbol]);
  const selectedFeed = useMemo(() => feeds.find((feed) => feed.symbol === symbol && feed.timeframe === timeframe) ?? null, [feeds, symbol, timeframe]);

  useEffect(() => {
    if (!feeds.length) return;
    if (feeds.some((feed) => feed.symbol === symbol && feed.timeframe === timeframe)) return;
    const next = feeds.find((feed) => feed.symbol === symbol) ?? feeds[0];
    setSymbol(next.symbol);
    setTimeframe(next.timeframe);
  }, [feeds, symbol, timeframe]);

  useEffect(() => {
    if (!selectedFeed) return;
    const last = dateInputValue(selectedFeed.last_bar);
    const first = dateInputValue(selectedFeed.first_bar);
    const boundedStart = new Date(`${last}T00:00:00Z`);
    boundedStart.setUTCDate(boundedStart.getUTCDate() - (MAX_WINDOW_DAYS - 1));
    setStartDate(first > boundedStart.toISOString().slice(0, 10) ? first : boundedStart.toISOString().slice(0, 10));
    setEndDate(last);
    setAsOf(last);
  }, [selectedFeed]);

  const sampleDays = daysBetween(startDate, endDate);
  const invalidRange = Boolean(startDate && endDate && (sampleDays < 0 || sampleDays >= MAX_WINDOW_DAYS));
  const invalidAsOf = Boolean(asOf && endDate && asOf < startDate);
  const parsedHorizons = useMemo(() => parseHorizons(horizons), [horizons]);
  const parametersValid =
    Number.isInteger(volatilityWindow) && volatilityWindow >= 2 && volatilityWindow <= 252 &&
    parsedHorizons !== null && calibrationFraction >= 0.2 && calibrationFraction <= 0.8;
  const canRun = Boolean(apiBase && selectedFeed && startDate && endDate && asOf && !invalidRange && !invalidAsOf && parametersValid);
  const returnSummaries = useMemo(
    () => data && parsedHorizons ? summarizeReturns(data, parsedHorizons) : [],
    [data, parsedHorizons],
  );

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canRun || !apiBase) return;
    setLoading(true);
    setError("");
    setData(null);
    try {
      const url = new URL(`${apiBase}/api/v1/ta/regimes/explorer`);
      url.searchParams.set("symbol", symbol);
      url.searchParams.set("timeframe", timeframe);
      url.searchParams.set("start", utcBoundary(startDate));
      url.searchParams.set("end", utcBoundary(endDate, true));
      url.searchParams.set("as_of", utcBoundary(asOf, true));
      url.searchParams.set("timestamp_semantics", "bar_open");
      url.searchParams.set("volatility_window", String(volatilityWindow));
      url.searchParams.set("calibration_fraction", String(calibrationFraction));
      url.searchParams.set("horizons", parsedHorizons!.join(","));
      const response = await fetch(url.toString(), { credentials: "include", cache: "no-store" });
      if (response.status === 401) {
        window.location.href = "/login";
        return;
      }
      if (!response.ok) throw new Error(await responseDetail(response, "Regime request failed"));
      setData((await response.json()) as RegimeResponse);
    } catch (nextError) {
      setError(errorMessage(nextError));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className={styles.page}>
      <AnalysisHeader eyebrow="Market structure" title="Regime Explorer" description="Describe deterministic volatility states from stored OHLC history, then compare persistence, transitions, and conditional forward returns. Results are descriptive evidence, not a forecast or trading signal." />

      <AnalysisSection stage="configuration">
        {feedsError ? <AnalysisState tone="error">{feedsError}</AnalysisState> : null}
        <form className={styles.panel} onSubmit={run}>
          <div className={styles.controls}>
            <label className={styles.field} htmlFor="regime-symbol"><span>Instrument</span><select id="regime-symbol" value={symbol} onChange={(event) => setSymbol(event.target.value)} disabled={feedsLoading || !symbols.length}>{symbols.map((option) => <option key={option}>{option}</option>)}</select></label>
            <label className={styles.field} htmlFor="regime-timeframe"><span>Timeframe</span><select id="regime-timeframe" value={timeframe} onChange={(event) => setTimeframe(event.target.value)} disabled={feedsLoading || !symbolFeeds.length}>{symbolFeeds.map((feed) => <option key={feed.timeframe}>{feed.timeframe}</option>)}</select></label>
            <label className={styles.field} htmlFor="regime-timezone"><span>Display timezone</span><select id="regime-timezone" value={timezone} onChange={(event) => setTimezone(event.target.value)}>{TIMEZONES.map((option) => <option key={option}>{option}</option>)}</select></label>
            <label className={styles.field} htmlFor="regime-start"><span>Analysis start</span><input id="regime-start" type="date" value={startDate} min={selectedFeed ? dateInputValue(selectedFeed.first_bar) : undefined} max={endDate || undefined} onChange={(event) => setStartDate(event.target.value)} /></label>
            <label className={styles.field} htmlFor="regime-end"><span>Analysis end</span><input id="regime-end" type="date" value={endDate} min={startDate || undefined} max={selectedFeed ? dateInputValue(selectedFeed.last_bar) : undefined} onChange={(event) => setEndDate(event.target.value)} /></label>
            <label className={styles.field} htmlFor="regime-as-of"><span>As of</span><input id="regime-as-of" type="date" value={asOf} min={startDate || undefined} max={selectedFeed ? dateInputValue(selectedFeed.last_bar) : undefined} onChange={(event) => setAsOf(event.target.value)} /></label>
            <label className={styles.field} htmlFor="regime-calibration"><span>Calibration / analysis</span><select id="regime-calibration" value={calibrationFraction} onChange={(event) => setCalibrationFraction(Number(event.target.value))}>{[0.2, 0.4, 0.6, 0.8].map((value) => <option key={value} value={value}>{value * 100}% / {(1 - value) * 100}%</option>)}</select></label>
            <label className={styles.field} htmlFor="regime-volatility"><span>Volatility window</span><span className={styles.inputSuffix}><input id="regime-volatility" type="number" min="2" max="252" value={volatilityWindow} onChange={(event) => setVolatilityWindow(Number(event.target.value))} /><small>bars</small></span></label>
            <label className={styles.field} htmlFor="regime-horizons"><span>Forward horizons</span><input id="regime-horizons" inputMode="numeric" value={horizons} onChange={(event) => setHorizons(event.target.value)} aria-describedby="regime-horizons-help" /><small id="regime-horizons-help" className={styles.fieldHelp}>1–8 comma-separated values, each 1–252 bars.</small></label>
          </div>
          {invalidRange ? <AnalysisState tone="warning">Choose an ordered analysis range no longer than {MAX_WINDOW_DAYS} calendar days.</AnalysisState> : null}
          {invalidAsOf ? <AnalysisState tone="warning">The as-of date cannot precede the analysis start.</AnalysisState> : null}
          {!parametersValid ? <AnalysisState tone="warning">Use 2–252 bars for volatility and 1–8 unique comma-separated forward horizons, each 1–252 bars.</AnalysisState> : null}
          <div className={styles.actions}><p>{selectedFeed ? <><strong>{formatCount(selectedFeed.bars)} stored bars.</strong> Dates are submitted as UTC boundaries; the timezone control changes result display only. Calibration fits thresholds on the first share, and analysis evaluates the remaining share.</> : "Choose an available stored feed."}</p><button type="submit" disabled={!canRun || loading || feedsLoading}>{loading ? "Analyzing…" : "Explore regimes"}</button></div>
        </form>
        {error ? <AnalysisState tone="error">{error}</AnalysisState> : null}
      </AnalysisSection>

      <AnalysisSection stage="results" title="Regime evidence" description="Occupancy and dwell describe the bounded sample. Transition rows show observed next-state distributions; forward returns are conditional summaries, not predictions.">
        {loading ? <AnalysisState tone="loading" live>Classifying regimes and measuring outcomes…</AnalysisState> : null}
        {!loading && !data ? <AnalysisState>Run the explorer to view measured regime evidence for the selected feed.</AnalysisState> : null}
        {data ? <div className={styles.results}>
          <dl className={styles.runMeta}><div><dt>Feed</dt><dd><TickerLabel ticker={data.symbol} /> · {data.timeframe}</dd></div><div><dt>Completed-bar cutoff</dt><dd>{formatDateTime(data.contract.as_of, timezone)}</dd></div><div><dt>Requested range</dt><dd>{formatDateTime(data.requested_start, timezone)} – {formatDateTime(data.requested_end, timezone)}</dd></div><div><dt>Calibration / analysis</dt><dd>{formatCount(data.fit.calibration_count)} / {formatCount(data.evaluation.count)} bars</dd></div></dl>

          <section className={styles.quality} aria-labelledby="regime-quality-title"><div className={styles.sectionHeading}><div><h3 id="regime-quality-title">Sample quality and exclusions</h3><p>Raw integrity checks and exclusions before state summaries.</p></div><strong>{formatPercent(data.counts.completed ? (data.counts.labelled / data.counts.completed) * 100 : null)} labelled</strong></div><dl className={styles.qualityGrid}><div><dt>Loaded / complete</dt><dd>{formatCount(data.counts.loaded)} / {formatCount(data.counts.completed)}</dd></div><div><dt>Modelled / labelled</dt><dd>{formatCount(data.counts.modelled)} / {formatCount(data.counts.labelled)}</dd></div><div><dt>Quality exclusions</dt><dd>{formatCount(data.counts.excluded_quality)}</dd></div><div><dt>Incomplete bars</dt><dd>{formatCount(data.quality.incomplete_rows)}</dd></div><div><dt>Warm-up / unlabelled</dt><dd>{formatCount(Math.max(0, data.counts.modelled - data.counts.labelled))}</dd></div><div><dt>Duplicate rows</dt><dd>{formatCount(data.quality.duplicate_rows)}</dd></div><div><dt>Invalid / nonfinite</dt><dd>{formatCount(data.quality.invalid_ohlc_rows)} / {formatCount(data.quality.nonfinite_rows)}</dd></div><div><dt>Invalid timestamps</dt><dd>{formatCount(data.quality.invalid_timestamp_rows)}</dd></div><div><dt>Short-gap missing bars</dt><dd>{formatCount(data.quality.missing_expected_bars)}</dd></div></dl>{data.quality.sample_warning ? <AnalysisState tone="warning">{data.quality.sample_warning}</AnalysisState> : null}<p className={styles.noExclusions}>Missing-bar checks cover short same-UTC-day gaps only; exchange closures are not classified as corrupt data.</p></section>

          <section aria-labelledby="regime-occupancy-title"><div className={styles.sectionHeading}><div><h3 id="regime-occupancy-title">Occupancy and dwell</h3><p>Evaluation-window share and contiguous runs across volatility × structure states.</p></div></div><AnalysisTableFrame><table className={styles.table}><thead><tr><th scope="col">Regime</th><th scope="col">Occupancy</th><th scope="col">Runs</th><th scope="col">Mean</th><th scope="col">Median</th><th scope="col">90th pct.</th><th scope="col">Maximum</th></tr></thead><tbody>{STATES.map((state) => { const dwell = data.statistics.dwell[state.id]; return <tr key={state.id}><th scope="row"><span className={styles.regimeKey}>{state.id.startsWith("normal") ? "N" : state.id.slice(0, 1).toUpperCase()}{state.id.endsWith("trend") ? "T" : "R"}</span>{state.label}</th><td>{formatPercent(data.statistics.occupancy[state.id] * 100)}</td><td>{formatCount(dwell.runs)}</td><td>{dwell.mean_bars.toFixed(1)}</td><td>{dwell.median_bars.toFixed(1)}</td><td>{dwell.p90_bars.toFixed(1)}</td><td>{formatCount(dwell.max_bars)}</td></tr>; })}</tbody></table></AnalysisTableFrame></section>

          <section aria-labelledby="regime-transition-title"><div className={styles.sectionHeading}><div><h3 id="regime-transition-title">One-step transitions</h3><p>Observed evaluation-window next-bar state probabilities.</p></div></div><AnalysisTableFrame><table className={styles.table}><thead><tr><th scope="col">Current regime</th>{STATES.map((state) => <th scope="col" key={state.id}>Next: {state.label}</th>)}</tr></thead><tbody>{STATES.map((from) => { const observed = Object.values(data.statistics.transitions[from.id]).reduce((sum, count) => sum + count, 0); return <tr key={from.id}><th scope="row">{from.label}</th>{STATES.map((to) => <td key={to.id}>{formatPercent(observed ? data.statistics.transition_probabilities[from.id][to.id] * 100 : null)}</td>)}</tr>; })}</tbody></table></AnalysisTableFrame></section>

          <section aria-labelledby="regime-return-title"><div className={styles.sectionHeading}><div><h3 id="regime-return-title">Conditional forward returns · descriptive, not predictive</h3><p>Backend-computed evaluation-period close-to-close outcomes grouped by the state known at each row. Unknown tail outcomes are reported separately, never filled with zero. These are not forecasts or trading signals.</p></div></div><AnalysisTableFrame><table className={styles.table}><thead><tr><th scope="col">Starting regime</th><th scope="col">Horizon</th><th scope="col">Known</th><th scope="col">Unknown</th><th scope="col">Mean return</th><th scope="col">Median return</th><th scope="col">Positive returns</th></tr></thead><tbody>{returnSummaries.map((item) => <tr key={`${item.state}-${item.horizon}`}><th scope="row">{STATES.find((state) => state.id === item.state)?.label}</th><td>{item.horizon} bars</td><td>{formatCount(item.observations)}</td><td>{formatCount(item.unknown)}</td><td className={item.mean === null ? "" : item.mean >= 0 ? styles.positive : styles.negative}>{formatReturn(item.mean)}</td><td className={item.median === null ? "" : item.median >= 0 ? styles.positive : styles.negative}>{formatReturn(item.median)}</td><td>{formatPercent(item.positiveRate)}</td></tr>)}</tbody></table></AnalysisTableFrame></section>
        </div> : null}
      </AnalysisSection>
    </main>
  );
}
