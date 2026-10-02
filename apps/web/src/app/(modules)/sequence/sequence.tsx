"use client";

import { useEffect, useMemo, useState } from "react";

import { AnalysisHeader, AnalysisSection, AnalysisStages, AnalysisState } from "@/lib/ui/analysisWorkflow/analysisWorkflow";

import styles from "./sequence.module.scss";

type LiveOpens = { now_ny: string; previous_open_ny: string; next_open_ny: string };
type TimeRate = { minutes: number; hit_rate: number };
type LevelRow = { side: "up" | "down"; label: string; offset: number; samples: number; hits: number; hit_rate: number; average_minutes_to_hit: number | null; median_minutes_to_hit: number | null; hit_rates_by_time: TimeRate[] };
type Combo = { furthest_down: string; furthest_up: string; count: number; rate: number };
type Result = { total_samples: number; rows: LevelRow[]; combinations: Combo[]; data_start: string; data_end: string };

const DEFAULT_START = "2020-01-01";
const DEFAULT_END = "2026-03-20";
const fmt = new Intl.NumberFormat("en-US");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function pct(value: number) { return `${value.toFixed(1)}%`; }
function minutes(value: number | null) { return value == null ? "—" : value >= 60 ? `${(value / 60).toFixed(1)}h` : `${value.toFixed(0)}m`; }
function formatSequenceClock(value: string | null | undefined) {
  if (!value) return "—";
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/);
  if (!match) return value;
  const [, year, month, day, clock] = match;
  return `${MONTHS[Number(month) - 1]} ${Number(day)}, ${year} · ${clock}`;
}

export default function SequenceClient() {
  const [symbol, setSymbol] = useState("NQ");
  const [start, setStart] = useState(DEFAULT_START);
  const [end, setEnd] = useState(DEFAULT_END);
  const [mode, setMode] = useState<"points" | "percent">("points");
  const [live, setLive] = useState<LiveOpens | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const apiBase = useMemo(() => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""), []);

  useEffect(() => {
    fetch(`${apiBase}/api/v1/ta/sequence/opens`, { credentials: "include", cache: "no-store" })
      .then(async (res) => { if (!res.ok) throw new Error(`API error ${res.status}`); return res.json() as Promise<LiveOpens>; })
      .then(setLive)
      .catch(() => setLive(null));
  }, [apiBase]);

  async function run() {
    setLoading(true); setError("");
    try {
      const url = new URL(`${apiBase}/api/v1/ta/sequence`, window.location.origin);
      url.search = new URLSearchParams({ symbol, start_date: start, end_date: end, timeframe: "5m", level_mode: mode }).toString();
      const res = await fetch(url, { credentials: "include" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.detail ?? "Sequence backtest failed");
      setResult(body as Result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Sequence backtest failed");
    } finally { setLoading(false); }
  }

  const up = result?.rows.filter((row) => row.side === "up") ?? [];
  const down = result?.rows.filter((row) => row.side === "down") ?? [];
  return <main className={styles.page}>
    <AnalysisHeader
      eyebrow="Time + price model"
      title="Sequence"
      description="Uses the existing Sequence clock: each open is 31h 30m after the prior one, with the weekend close skipped. It measures how far and how fast price travels from that open."
    />
    <AnalysisStages />

    <AnalysisSection stage="configuration" title="Set the sequence window" description="Review the live Sequence clock, then choose the market, historical range, and level type.">
      <div className={styles.liveGrid}>
        <article><small>Now — Sequence clock</small><strong>{live ? formatSequenceClock(live.now_ny) : "Loading…"}</strong></article>
        <article><small>Previous sequence open</small><strong>{formatSequenceClock(live?.previous_open_ny)}</strong></article>
        <article><small>Next sequence open</small><strong>{formatSequenceClock(live?.next_open_ny)}</strong></article>
      </div>
      <div className={styles.panel}>
        <label>Market<input value={symbol} onChange={(event) => setSymbol(event.target.value.toUpperCase())} /></label>
        <label>From<input type="date" value={start} onChange={(event) => setStart(event.target.value)} /></label>
        <label>To<input type="date" value={end} onChange={(event) => setEnd(event.target.value)} /></label>
        <label>Level type<select value={mode} onChange={(event) => setMode(event.target.value as "points" | "percent")}><option value="points">Fixed price points</option><option value="percent">Percentage bands</option></select></label>
      </div>
    </AnalysisSection>

    <AnalysisSection stage="execution" title="Run the backtest" description="The study keeps the existing 5m feed and measures each complete 31h 30m sequence window.">
      <div className={`${styles.executionPanel} f-row j-between a-center f-wrap`}>
        <p className={styles.reading}>Hit rate = this level was touched before the next sequence open. Time hit rate = the same level was reached within 1h, 4h, 8h or 16h of the sequence open. It is descriptive research, not a trade signal.</p>
        <button onClick={run} disabled={loading}>{loading ? "Running…" : "Run backtest"}</button>
      </div>
      {error ? <AnalysisState tone="error">{error}</AnalysisState> : null}
    </AnalysisSection>

    <AnalysisSection stage="results" title="Sequence outcomes" description="Compare level touch rates, time-to-hit, and the furthest range reached inside each complete window.">
      {result ? <>
        <div className={styles.summary}><strong>{fmt.format(result.total_samples)} complete sequence windows</strong><span>{mode === "points" ? "Fixed price bands" : "Percentage bands"} · 5m feed</span></div>
        <div className={styles.tables}>
          <LevelTable title="Upside levels" side="up" rows={up} />
          <LevelTable title="Downside levels" side="down" rows={down} />
        </div>
        <div className={styles.combinations}>
          <div><span className={styles.eyebrow}>Range outcome</span><h2>How far did each sequence stretch?</h2><p>Furthest downside and upside bands reached inside the same complete sequence window.</p></div>
          <div className={styles.comboRows}>{result.combinations.slice(0, 12).map((combo) => <div key={`${combo.furthest_down}-${combo.furthest_up}`}><span>−{combo.furthest_down} / +{combo.furthest_up}</span><strong>{pct(combo.rate)}</strong><small>{fmt.format(combo.count)} windows</small></div>)}</div>
        </div>
      </> : <AnalysisState>Configure the study and run the backtest to populate sequence outcomes.</AnalysisState>}
    </AnalysisSection>
  </main>;
}

function LevelTable({ title, side, rows }: { title: string; side: "up" | "down"; rows: LevelRow[] }) {
  return <article className={`${styles.tableCard} ${side === "up" ? styles.up : styles.down}`}>
    <h2>{title}</h2>
    <div className={styles.tableWrap}><table><thead><tr><th>Level</th><th>Hit rate</th><th>Avg hit</th><th>Median hit</th><th>≤1h</th><th>≤4h</th><th>≤8h</th><th>≤16h</th></tr></thead><tbody>{rows.map((row) => <tr key={row.label}><th>{side === "up" ? "+" : "−"}{row.label}</th><td>{pct(row.hit_rate)} <small>{row.hits}/{row.samples}</small></td><td>{minutes(row.average_minutes_to_hit)}</td><td>{minutes(row.median_minutes_to_hit)}</td>{row.hit_rates_by_time.map((bucket) => <td key={bucket.minutes}>{pct(bucket.hit_rate)}</td>)}</tr>)}</tbody></table></div>
  </article>;
}
