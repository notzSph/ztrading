"use client";

import { useMemo, useState } from "react";
import { AnalysisHeader, AnalysisSection, AnalysisState } from "@/lib/ui/analysisWorkflow/analysisWorkflow";
import styles from "./keyLevelFlow.module.scss";

type Row = {
  level: string;
  side: string;
  setup: string;
  samples: number;
  avg_directional_forward_return_percent: number;
  median_directional_forward_return_percent: number;
  follow_through_rate: number;
};
type Result = { events: number; rows: Row[] };

const levelName: Record<string, string> = { H: "Prior hour", "4H": "Prior 4H", D: "Prior day", W: "Prior week", M: "Prior month" };
const setupCopy: Record<string, { title: string; flow: string; action: string }> = {
  confirmed_break: { title: "Break confirmed", flow: "Price closed through the level. Delta and CVD both pushed with it.", action: "Trade with the break — do not fade it." },
  absorption_rejection: { title: "Absorption / rejection", flow: "Aggressive flow hit the level, but price could not hold beyond it.", action: "Fade only after the close comes back inside the level." },
  cvd_divergence: { title: "CVD divergence", flow: "Price tested the level but CVD failed to make the matching new extreme.", action: "Potential rejection. Wait for price confirmation; do not front-run." },
  unconfirmed_test: { title: "No confirmation", flow: "The level was tested but order flow did not give a clean read.", action: "No setup. Leave it alone." },
};
function pct(value: number) { return `${value.toFixed(1)}%`; }

export default function KeyLevelFlowClient() {
  const [symbol, setSymbol] = useState("NQ");
  const [start, setStart] = useState("2020-01-01");
  const [end, setEnd] = useState("2026-03-20");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [level, setLevel] = useState("D");

  async function run() {
    setLoading(true); setError("");
    try {
      const base = process.env.NEXT_PUBLIC_API_URL || "";
      const url = new URL(`${base}/api/v1/ta/key-level-flow`, window.location.origin);
      url.search = new URLSearchParams({ symbol, start_date: start, end_date: end, timeframe: "5m", lookback_bars: "12", forward_bars: "12", touch_bps: "5" }).toString();
      const response = await fetch(url, { credentials: "include" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.detail || "Analysis failed");
      setResult(payload);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Analysis failed"); }
    finally { setLoading(false); }
  }

  const rows = useMemo(() => result?.rows.filter((row) => row.level === level) ?? [], [result, level]);
  const rowsBySide = useMemo(() => ({ high: rows.filter((row) => row.side === "high"), low: rows.filter((row) => row.side === "low") }), [rows]);

  return <main className={styles.page}>
    <AnalysisHeader eyebrow="Order-flow reference" title="Key-Level Order Flow" description="Use this before the M1 trigger. It tells you whether flow confirms a break or gives you permission to fade a failed one." />
    <AnalysisSection stage="configuration">
      <div className={styles.panel} aria-label="Key-level study filters">
        <label>Market<input aria-label="Market symbol" value={symbol} onChange={(event) => setSymbol(event.target.value.toUpperCase())} /></label>
        <label>From<input aria-label="Start date" type="date" value={start} onChange={(event) => setStart(event.target.value)} /></label>
        <label>To<input aria-label="End date" type="date" value={end} onChange={(event) => setEnd(event.target.value)} /></label>
        <details className={styles.help}><summary>Study rules</summary><p>Choose the prior level, read how price behaved at its high or low, then weigh the action against sample size and one-hour follow-through. Uses the 5m feed, 12-bar lookback/forward windows and a five-basis-point touch threshold.</p></details>
        <button type="button" onClick={run} disabled={loading}>{loading ? "Running…" : "Run reference"}</button>
      </div>
      {error ? <AnalysisState tone="error">{error}</AnalysisState> : null}
    </AnalysisSection>
    <AnalysisSection stage="results">
      {result ? <>
        <nav className={styles.levels} aria-label="Reference level"><span className="d-none">Reference level</span>{Object.entries(levelName).map(([key, name]) => <button type="button" aria-pressed={level === key} key={key} className={level === key ? styles.active : ""} onClick={() => setLevel(key)}>{name}</button>)}</nav>
        <p className={styles.context}>Showing <b>{levelName[level]}</b> only. Hit rate measures whether the expected move happened over the next hour.</p>
        <div className={styles.comparisonStack}>
          {(["high", "low"] as const).map((side) => <section key={side} className={styles.comparisonSection} aria-labelledby={`key-level-${side}`}>
            <header className={styles.comparisonHeader}><h3 id={`key-level-${side}`}>At a key {side}</h3><span>{rowsBySide[side].length} flow outcomes</span></header>
            <div className={styles.tableWrap}><table className={styles.comparisonTable}>
              <thead><tr><th scope="col">Flow setup</th><th scope="col">Samples</th><th scope="col">Hit rate</th><th scope="col">Average move</th><th scope="col">Median move</th></tr></thead>
              <tbody>{rowsBySide[side].map((row, index) => { const copy = setupCopy[row.setup]; const toneClass = row.follow_through_rate >= 55 && row.samples >= 30 ? styles.valid : styles.weak; return <tr key={`${row.setup}-${index}`} className={toneClass}>
                <th scope="row">{copy.title}</th>
                <td>{row.samples}</td><td>{pct(row.follow_through_rate)}</td><td>{row.avg_directional_forward_return_percent.toFixed(3)}%</td><td>{row.median_directional_forward_return_percent.toFixed(3)}%</td>
              </tr>; })}</tbody>
            </table></div>
          </section>)}
        </div>
        <details className={styles.setupDefinitions}>
          <summary>Flow setup definitions</summary>
          <dl>
            {Object.entries(setupCopy).map(([key, copy]) => (
              <div key={key}>
                <dt>{copy.title}</dt>
                <dd>{copy.flow} <strong>{copy.action}</strong></dd>
              </div>
            ))}
          </dl>
        </details>
      </> : <AnalysisState>Configure the sample and run the reference study to compare key-level outcomes.</AnalysisState>}
    </AnalysisSection>
  </main>;
}
