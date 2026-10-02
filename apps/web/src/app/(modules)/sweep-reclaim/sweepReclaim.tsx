"use client";

import { useMemo, useState } from "react";
import { AnalysisHeader, AnalysisSection, AnalysisState } from "@/lib/ui/analysisWorkflow/analysisWorkflow";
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
  reclaim: { title: "Sweep and reclaim", description: "Price breached the prior level, then closed back inside it." },
  continuation: { title: "Sweep and hold", description: "Price breached the prior level and closed beyond it." },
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
      url.search = new URLSearchParams({ symbol, start_date: start, end_date: end, timeframe: "5m", level_period: period, forward_bars: "12", sweep_bps: "0" }).toString();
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

  return <main className={styles.page}>
    <AnalysisHeader eyebrow="Event study" title="Liquidity Sweep / Reclaim" description="Measure what happens after the first breach of a prior completed day or week high/low. This is descriptive research, not a trade signal." />
    <AnalysisSection stage="configuration">
      <div className={styles.panel} aria-label="Sweep and reclaim study filters">
        <label>Market<input aria-label="Market symbol" value={symbol} onChange={(event) => setSymbol(event.target.value.toUpperCase())} /></label>
        <label>Reference<select aria-label="Reference period" value={period} onChange={(event) => setPeriod(event.target.value)}><option value="D">Prior day</option><option value="W">Prior week</option></select></label>
        <label>From<input aria-label="Start date" type="date" value={start} onChange={(event) => setStart(event.target.value)} /></label>
        <label>To<input aria-label="End date" type="date" value={end} onChange={(event) => setEnd(event.target.value)} /></label>
        <details className={styles.help}><summary>Study rules</summary><p>Only the first sweep of a completed level counts. A close back inside is a reclaim; a close beyond is continuation. Return, MFE and MAE use the next 12 five-minute bars.</p></details>
        <button type="button" onClick={run} disabled={loading}>{loading ? "Running…" : "Run event study"}</button>
      </div>
      {error ? <AnalysisState tone="error">{error}</AnalysisState> : null}
    </AnalysisSection>
    <AnalysisSection stage="results">
      {result ? <>
        <p className={styles.context}>{result.events} first-sweep events. Returns are aligned to the observed setup direction.</p>
        <details className={styles.comparisonHelp}>
          <summary>How to read this comparison</summary>
          <div className={styles.definitionGrid}>
            <p><strong>Sweep and hold.</strong> {copy.continuation.description}</p>
            <p><strong>Sweep and reclaim.</strong> {copy.reclaim.description}</p>
            <p><strong>Returns.</strong> Average and median returns are measured at the twelfth following five-minute bar close.</p>
            <p><strong>Excursion.</strong> MFE and MAE are favorable and adverse extremes over those 12 bars in the historical direction.</p>
          </div>
        </details>
        <div className={styles.tableWrap}>
          <table className={styles.comparisonTable}>
            <thead><tr><th scope="col">Prior level</th><th scope="col">Outcome</th><th scope="col">Historical direction</th><th scope="col">Samples</th><th scope="col">Win rate</th><th scope="col">Average return</th><th scope="col">Median return</th><th scope="col">Avg MFE</th><th scope="col">Avg MAE</th></tr></thead>
            <tbody>{rows.map((row) => { const setup = copy[row.setup]; const toneClass = row.samples >= 30 && row.win_rate >= 55 ? styles.valid : styles.weak; return <tr key={`${row.side}-${row.setup}`} className={toneClass}>
              <th scope="row">Prior {row.side}</th><td><strong>{setup.title}</strong><span>{setup.description}</span></td><td className={styles.direction}>{row.direction}</td><td>{row.samples}</td><td>{percent(row.win_rate)}</td><td>{percent(row.avg_directional_forward_return_percent)}</td><td>{percent(row.median_directional_forward_return_percent)}</td><td>{percent(row.avg_mfe_percent)}</td><td>{percent(row.avg_mae_percent)}</td>
            </tr>; })}</tbody>
          </table>
        </div>
      </> : <AnalysisState>Configure the sample and run the event study to populate first-sweep outcomes.</AnalysisState>}
    </AnalysisSection>
  </main>;
}
