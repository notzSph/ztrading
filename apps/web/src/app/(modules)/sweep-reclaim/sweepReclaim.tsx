"use client";

import { useMemo, useState } from "react";

import { AnalysisHeader, AnalysisSection, AnalysisStages, AnalysisState } from "@/lib/ui/analysisWorkflow/analysisWorkflow";

import styles from "./sweepReclaim.module.scss";

type Row = {
  side: string;
  setup: string;
  direction: string;
  samples: number;
  win_rate: number;
  avg_directional_forward_return_percent: number;
  median_directional_forward_return_percent: number;
  avg_mfe_percent: number;
  avg_mae_percent: number;
};
type Result = { events: number; rows: Row[] };

const copy: Record<string, { title: string; description: string }> = {
  reclaim: {
    title: "Sweep and reclaim",
    description: "Price breached the prior level, then closed back inside it.",
  },
  continuation: {
    title: "Sweep and hold",
    description: "Price breached the prior level and closed beyond it.",
  },
};

const percent = (value: number) => `${value.toFixed(2)}%`;

export default function SweepReclaimClient() {
  const [symbol, setSymbol] = useState("NQ");
  const [start, setStart] = useState("2020-01-01");
  const [end, setEnd] = useState("2026-03-20");
  const [period, setPeriod] = useState("D");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const rows = useMemo(() => result?.rows ?? [], [result]);

  async function run() {
    setLoading(true);
    setError("");
    try {
      const base = process.env.NEXT_PUBLIC_API_URL || "";
      const url = new URL(`${base}/api/v1/ta/sweep-reclaim`, window.location.origin);
      url.search = new URLSearchParams({
        symbol,
        start_date: start,
        end_date: end,
        timeframe: "5m",
        level_period: period,
        forward_bars: "12",
        sweep_bps: "0",
      }).toString();
      const response = await fetch(url, { credentials: "include" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.detail || "Analysis failed");
      setResult(payload);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Analysis failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className={styles.page}>
      <AnalysisHeader eyebrow="Event study" title="Liquidity Sweep / Reclaim" description="Measure what happens after the first breach of a prior completed day or week high/low. This is descriptive research, not a trade signal." />
      <AnalysisStages />
      <AnalysisSection stage="configuration" title="Set the sweep sample" description="Choose the market, prior day or week reference, and historical range for first-sweep events.">
      <div className={styles.readFirst}>
        <strong>Rules</strong>
        <ol>
          <li>Use only the first sweep of each prior completed level.</li>
          <li>A close back inside the level is a reclaim; a close beyond it is continuation.</li>
          <li>Forward return, MFE and MAE use the next 12 five-minute bars.</li>
        </ol>
      </div>
      <div className={styles.panel} aria-label="Sweep and reclaim study filters">
        <label>Market<input aria-label="Market symbol" value={symbol} onChange={(event) => setSymbol(event.target.value.toUpperCase())} /></label>
        <label>Reference<select aria-label="Reference period" value={period} onChange={(event) => setPeriod(event.target.value)}><option value="D">Prior day</option><option value="W">Prior week</option></select></label>
        <label>From<input aria-label="Start date" type="date" value={start} onChange={(event) => setStart(event.target.value)} /></label>
        <label>To<input aria-label="End date" type="date" value={end} onChange={(event) => setEnd(event.target.value)} /></label>
      </div>
      </AnalysisSection>
      <AnalysisSection stage="execution" title="Run the event study" description="Use the existing 5m feed, first-sweep classification, and 12-bar forward window for the configured sample.">
        <div className={`${styles.runPanel} f-row j-between a-center f-wrap`}><span>Measure reclaim and continuation outcomes for the selected reference period.</span><button type="button" onClick={run} disabled={loading}>{loading ? "Running…" : "Run event study"}</button></div>
        {error ? <AnalysisState tone="error">{error}</AnalysisState> : null}
      </AnalysisSection>
      <AnalysisSection stage="results" title="Sweep and reclaim outcomes" description="Compare sample quality, win rate, aligned forward return, and excursion for each first-sweep setup.">
      {result ? (
        <>
          <p className={styles.context}>{result.events} first-sweep events. Returns are aligned to the observed setup direction.</p>
          <div className={styles.grid}>
            {rows.map((row) => {
              const setup = copy[row.setup];
              return (
                <article key={`${row.side}-${row.setup}`} className={row.samples >= 30 && row.win_rate >= 55 ? styles.valid : styles.weak}>
                  <div className={styles.cardTop}><span>Prior {row.side}</span><b>{setup.title}</b></div>
                  <p>{setup.description} Historical direction: <b>{row.direction}</b>.</p>
                  <div className={styles.metrics}>
                    <div><small>Samples</small><strong>{row.samples}</strong></div>
                    <div><small>Win rate</small><strong>{percent(row.win_rate)}</strong></div>
                    <div><small>Forward return</small><strong>{percent(row.avg_directional_forward_return_percent)}</strong></div>
                    <div><small>Avg MFE</small><strong>{percent(row.avg_mfe_percent)}</strong></div>
                    <div><small>Avg MAE</small><strong>{percent(row.avg_mae_percent)}</strong></div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      ) : <AnalysisState>Configure the sample and run the event study to populate first-sweep outcomes.</AnalysisState>}
      </AnalysisSection>
    </main>
  );
}
