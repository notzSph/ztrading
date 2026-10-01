"use client";

import React, { useEffect, useMemo, useState } from "react";

import styles from "./correlation.module.scss";

type Universe = {
  groups: { key: string; label: string; symbols: string[] }[];
};

type CorrResponse = {
  pairs: string[];
  timeframe: string;
  series: string;
  method: string;
  start: string;
  end: string;
  n: number;
  matrix: number[][];
};

const DEFAULT = ["EU", "GU", "DX", "AU", "UCAD", "UCHF", "UJ"];

const TIMEFRAMES = ["M15", "H1", "H4", "D1"];
const SERIES = [
  { value: "log_return", label: "Log returns" },
  { value: "pct_return", label: "Pct returns" },
  { value: "close", label: "Close" },
];
const METHODS = ["pearson", "spearman", "kendall"];

function clamp01(x: number) {
  return Math.max(0, Math.min(1, x));
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unknown error";
}

function cellStyle(v: number): React.CSSProperties {
  const a = clamp01(Math.abs(v));
  const hue = v >= 0 ? 205 : 344;
  const alpha = 0.2 + a * 0.35;
  const lightness = 18 + a * 12;

  return {
    background: `hsla(${hue}, 78%, ${lightness}%, ${alpha})`,
  };
}

export default function Correlation() {
  const [pairs, setPairs] = useState<string[]>(DEFAULT);
  const [timeframe, setTimeframe] = useState("H1");
  const [series, setSeries] = useState("log_return");
  const [method, setMethod] = useState("pearson");
  const [lookbackBars, setLookbackBars] = useState(1500);

  const [universe, setUniverse] = useState<Universe | null>(null);
  const [universeErr, setUniverseErr] = useState<string | null>(null);

  const [data, setData] = useState<CorrResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const canRun = pairs.length >= 2;
  const base = useMemo(
    () => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""),
    [],
  );

  useEffect(() => {
    (async () => {
      try {
        setUniverseErr(null);
        const res = await fetch(`${base}/api/v1/ta/correlation/universe`, {
          method: "GET",
          credentials: "include",
        });
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j?.detail ?? `Universe request failed (${res.status})`);
        }
        const j: Universe = await res.json();
        setUniverse(j);
      } catch (error) {
        setUniverse(null);
        setUniverseErr(getErrorMessage(error) || "Failed to load universe");
      }
    })();
  }, [base]);

  const available = useMemo(() => {
    const fromApi = universe?.groups?.flatMap((g) => g.symbols) ?? [];
    const merged = Array.from(new Set([...DEFAULT, ...fromApi]));
    return merged.sort((a, b) => a.localeCompare(b));
  }, [universe]);

  const sortedOptions = useMemo(() => {
    const selected = new Set(pairs);
    return [...pairs, ...available.filter((x) => !selected.has(x))];
  }, [pairs, available]);

  async function run() {
    if (!canRun) return;
    setLoading(true);
    setErr(null);

    try {
      const res = await fetch(`${base}/api/v1/ta/correlation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          pairs,
          timeframe,
          series,
          method,
          lookback_bars: lookbackBars,
        }),
      });

      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j?.detail ?? `Request failed (${res.status})`);
      }
      setData(await res.json());
    } catch (error) {
      setData(null);
      setErr(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className={styles.page}>
      <header className={styles.hero}>
        <span className={`${styles.eyebrow} uppercase`}>Correlations</span>
        <div>
          <h1>TA Correlation Matrix</h1>
          <p className={styles.heroCopy}>
            Configure a symbol set and statistical method, then review cross-market relationships in a focused matrix.
          </p>
        </div>
        <div className={styles.metaRow}>
          <span className={styles.metaPill}>{pairs.length} selected symbols</span>
          <span className={styles.metaPill}>Timeframe {timeframe}</span>
          <span className={styles.metaPill}>Method {method}</span>
        </div>
      </header>

      {universeErr ? (
        <div className={`${styles.callout} ${styles.warning}`}>
          Universe load failed, so only the default symbol set is guaranteed to be available: {universeErr}
        </div>
      ) : null}

      <section className={styles.configSection}>
        <div className={styles.sectionHeader}>
          <span className={`${styles.sectionLabel} uppercase`}>Configuration</span>
          <h2>Configuration</h2>
          <p className={styles.sectionCopy}>
            Choose the symbol universe and statistical settings, then run the existing correlation workflow.
          </p>
        </div>

        <div className={styles.configPanel}>
          <div className={styles.controlsGrid}>
            <label className={styles.field} htmlFor="correlation-symbols">
              <span className={`${styles.fieldLabel} uppercase`}>Symbols</span>
              <select
                id="correlation-symbols"
                multiple
                value={pairs}
                onChange={(event) =>
                  setPairs(Array.from(event.target.selectedOptions).map((option) => option.value))
                }
                className={styles.multiSelect}
              >
                {sortedOptions.map((pair) => (
                  <option key={pair} value={pair}>
                    {pair}
                  </option>
                ))}
              </select>
              <span className={styles.fieldHint}>Use Ctrl/Cmd to select multiple symbols.</span>
            </label>

            <label className={styles.field} htmlFor="correlation-timeframe">
              <span className={`${styles.fieldLabel} uppercase`}>Timeframe</span>
              <select
                id="correlation-timeframe"
                value={timeframe}
                onChange={(event) => setTimeframe(event.target.value)}
                className={styles.fieldInput}
              >
                {TIMEFRAMES.map((tf) => (
                  <option key={tf} value={tf}>
                    {tf}
                  </option>
                ))}
              </select>
            </label>

            <label className={styles.field} htmlFor="correlation-series">
              <span className={`${styles.fieldLabel} uppercase`}>Series</span>
              <select
                id="correlation-series"
                value={series}
                onChange={(event) => setSeries(event.target.value)}
                className={styles.fieldInput}
              >
                {SERIES.map((entry) => (
                  <option key={entry.value} value={entry.value}>
                    {entry.label}
                  </option>
                ))}
              </select>
            </label>

            <label className={styles.field} htmlFor="correlation-method">
              <span className={`${styles.fieldLabel} uppercase`}>Method</span>
              <select
                id="correlation-method"
                value={method}
                onChange={(event) => setMethod(event.target.value)}
                className={styles.fieldInput}
              >
                {METHODS.map((entry) => (
                  <option key={entry} value={entry}>
                    {entry}
                  </option>
                ))}
              </select>
            </label>

            <label className={styles.field} htmlFor="correlation-lookback">
              <span className={`${styles.fieldLabel} uppercase`}>Lookback Bars</span>
              <input
                id="correlation-lookback"
                type="number"
                value={lookbackBars}
                min={200}
                step={100}
                onChange={(event) => setLookbackBars(Number(event.target.value))}
                className={styles.fieldInput}
              />
            </label>
          </div>

          <div className={styles.actionRow}>
            <div className={styles.actionText}>
              <span className={`${styles.sectionLabel} uppercase`}>Run</span>
              <p className={styles.actionMeta}>
                At least two symbols are required to compute a matrix.
              </p>
            </div>
            <div className={styles.buttonRow}>
              <button onClick={run} disabled={!canRun || loading}>
                {loading ? "Computing..." : "Run"}
              </button>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setPairs(DEFAULT)}
                disabled={loading}
              >
                Reset majors
              </button>
            </div>
          </div>
        </div>
      </section>

      {err ? <div className={`${styles.callout} ${styles.error}`}>{err}</div> : null}

      <section className={styles.resultsSection}>
        <div className={styles.sectionHeader}>
          <span className={`${styles.sectionLabel} uppercase`}>Results</span>
          <h2>Results</h2>
          <p className={styles.sectionCopy}>
            Compare pair relationships while preserving the selected timeframe, series, method, and sample window.
          </p>
        </div>

        {loading && !data ? (
          <p className={styles.loadingState}>Computing the current correlation matrix.</p>
        ) : null}

        {!loading && data ? (
          <>
            <div className={styles.resultsMeta}>
              <span className={styles.resultsMetaItem}>tf={data.timeframe}</span>
              <span className={styles.resultsMetaItem}>series={data.series}</span>
              <span className={styles.resultsMetaItem}>method={data.method}</span>
              <span className={styles.resultsMetaItem}>n={data.n}</span>
              <span className={styles.resultsMetaItem}>
                {data.start} to {data.end}
              </span>
            </div>

            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th className={`${styles.tableIndexCell} uppercase`}></th>
                    {data.pairs.map((pair) => (
                      <th key={pair} className={`${styles.tableHeadCell} uppercase`}>
                        {pair}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.pairs.map((rowPair, i) => (
                    <tr key={rowPair}>
                      <th className={`${styles.tableIndexCell} uppercase`}>{rowPair}</th>
                      {data.pairs.map((colPair, j) => {
                        const value = data.matrix[i][j];
                        return (
                          <td
                            key={`${rowPair}-${colPair}`}
                            className={styles.matrixCell}
                            style={cellStyle(value)}
                          >
                            {Number.isFinite(value) ? value.toFixed(3) : "—"}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}

        {!loading && !data && !err ? (
          <p className={styles.emptyState}>No correlation matrix is available for the current selection yet.</p>
        ) : null}
      </section>
    </main>
  );
}
