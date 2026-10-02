"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";

import { AnalysisHeader, AnalysisSection, AnalysisState, AnalysisTableFrame } from "@/lib/ui/analysisWorkflow/analysisWorkflow";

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
  const strength = 12 + clamp01(Math.abs(v)) * 44;
  return { "--correlation-strength": `${strength}%` } as React.CSSProperties;
}

function cellTone(value: number, diagonal: boolean) {
  if (!Number.isFinite(value)) return styles.missingCell;
  if (diagonal) return styles.diagonalCell;
  if (value > 0.05) return styles.positiveCell;
  if (value < -0.05) return styles.negativeCell;
  return styles.neutralCell;
}

export default function Correlation() {
  const [pairs, setPairs] = useState<string[]>(DEFAULT);
  const [timeframe, setTimeframe] = useState("H1");
  const [series, setSeries] = useState("log_return");
  const [method, setMethod] = useState("pearson");
  const [lookbackBars, setLookbackBars] = useState(1500);
  const [symbolQuery, setSymbolQuery] = useState("");
  const [symbolMenuOpen, setSymbolMenuOpen] = useState(false);
  const symbolPickerRef = useRef<HTMLDivElement>(null);
  const symbolTriggerRef = useRef<HTMLButtonElement>(null);
  const symbolSearchRef = useRef<HTMLInputElement>(null);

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

  const filteredOptions = useMemo(() => {
    const query = symbolQuery.trim().toLowerCase();
    return query
      ? sortedOptions.filter((symbol) => symbol.toLowerCase().includes(query))
      : sortedOptions;
  }, [sortedOptions, symbolQuery]);

  const togglePair = (pair: string, selected: boolean) => {
    setPairs((current) => {
      if (selected) return current.includes(pair) ? current : [...current, pair];
      return current.filter((entry) => entry !== pair);
    });
  };

  useEffect(() => {
    if (!symbolMenuOpen) return;

    const focusFrame = requestAnimationFrame(() => symbolSearchRef.current?.focus());
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setSymbolMenuOpen(false);
      requestAnimationFrame(() => symbolTriggerRef.current?.focus());
    };
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!symbolPickerRef.current?.contains(event.target as Node)) {
        setSymbolMenuOpen(false);
      }
    };

    document.addEventListener("keydown", closeOnEscape);
    document.addEventListener("mousedown", closeOnOutsideClick);
    return () => {
      cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", closeOnEscape);
      document.removeEventListener("mousedown", closeOnOutsideClick);
    };
  }, [symbolMenuOpen]);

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
      <AnalysisHeader
        eyebrow="Correlations"
        title="TA Correlation Matrix"
        description="Configure a symbol set and statistical method, then review cross-market relationships in a focused matrix."
      />
      {universeErr ? (
        <div className={`${styles.callout} ${styles.warning}`}>
          Universe load failed, so only the default symbol set is guaranteed to be available: {universeErr}
        </div>
      ) : null}

      <AnalysisSection stage="configuration">
        <div className={styles.configPanel}>
          <div className={styles.controlsGrid}>
            <div className={`${styles.field} ${styles.symbolField}`} ref={symbolPickerRef}>
              <span className={`${styles.fieldLabel} uppercase`} id="correlation-symbol-label">Symbols</span>
              <button
                ref={symbolTriggerRef}
                type="button"
                className={styles.symbolTrigger}
                aria-labelledby="correlation-symbol-label correlation-symbol-trigger"
                aria-haspopup="dialog"
                aria-expanded={symbolMenuOpen}
                aria-controls="correlation-symbol-menu"
                id="correlation-symbol-trigger"
                onClick={() => setSymbolMenuOpen((open) => !open)}
              >
                <span>{pairs.length ? `${pairs.length} selected` : "Choose symbols"}</span>
                <span aria-hidden="true">{symbolMenuOpen ? "▴" : "▾"}</span>
              </button>
              <span id="correlation-symbol-help" className={styles.fieldHint}>
                Selection order: {pairs.length ? pairs.join(" → ") : "none"}. Choose at least two.
              </span>

              {symbolMenuOpen ? (
                <div
                  id="correlation-symbol-menu"
                  className={styles.symbolMenu}
                  role="dialog"
                  aria-label="Select correlation symbols"
                  aria-describedby="correlation-symbol-help"
                >
                  <label className={styles.searchField} htmlFor="correlation-symbol-search">
                    <span className={styles.fieldLabel}>Search symbols</span>
                    <input
                      ref={symbolSearchRef}
                      id="correlation-symbol-search"
                      type="search"
                      value={symbolQuery}
                      onChange={(event) => setSymbolQuery(event.target.value)}
                      placeholder="Type a symbol"
                    />
                  </label>

                  <div className={styles.symbolChecklist} role="group" aria-label="Available symbols">
                    {filteredOptions.length ? filteredOptions.map((pair) => (
                      <label key={pair} className={styles.symbolOption}>
                        <input
                          type="checkbox"
                          checked={pairs.includes(pair)}
                          onChange={(event) => togglePair(pair, event.target.checked)}
                        />
                        <span>{pair}</span>
                      </label>
                    )) : (
                      <p className={styles.noMatches}>No symbols match “{symbolQuery}”.</p>
                    )}
                  </div>
                </div>
              ) : null}
            </div>

            <label className={`${styles.field} ${styles.timeframeField}`} htmlFor="correlation-timeframe">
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

            <label className={`${styles.field} ${styles.seriesField}`} htmlFor="correlation-series">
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

            <label className={`${styles.field} ${styles.methodField}`} htmlFor="correlation-method">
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

            <label className={`${styles.field} ${styles.lookbackField}`} htmlFor="correlation-lookback">
              <span className={`${styles.fieldLabel} uppercase`}>Lookback</span>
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

            <div className={`${styles.buttonRow} f-row`}>
              <button onClick={run} disabled={!canRun || loading}>
                {loading ? "Computing..." : "Run matrix"}
              </button>
              <button type="button" className={styles.secondaryButton} onClick={() => setPairs(DEFAULT)} disabled={loading}>
                Reset majors
              </button>
            </div>
          </div>
          <div className={styles.actionRow}>
            <details className={styles.definitions}>
              <summary>Definitions</summary>
              <p>Pearson measures linear correlation; Spearman and Kendall measure rank relationships. Returns compare changes, while Close compares price levels. At least two symbols are required.</p>
            </details>
          </div>
        </div>
        {err ? <AnalysisState tone="error">{err}</AnalysisState> : null}
      </AnalysisSection>

      <AnalysisSection stage="results">
        {loading && !data ? (
          <AnalysisState tone="loading">Computing the current correlation matrix.</AnalysisState>
        ) : null}

        {!loading && data ? (
          <>
            <dl className={styles.resultsMeta} aria-label="Correlation study metadata">
              <div><dt>Timeframe</dt><dd>{data.timeframe}</dd></div>
              <div><dt>Series</dt><dd>{data.series}</dd></div>
              <div><dt>Method</dt><dd>{data.method}</dd></div>
              <div><dt>Observations</dt><dd>{data.n}</dd></div>
              <div><dt>Range</dt><dd>{data.start} to {data.end}</dd></div>
            </dl>

            <div className={styles.matrixLegend} aria-label="Correlation strength legend">
              <div className={styles.legendScale}>
                <span><b>−1</b> inverse</span>
                <span><b>0</b> neutral</span>
                <span><b>+1</b> aligned</span>
                <span className={styles.legendGradient} aria-hidden="true" />
              </div>
              <span className={styles.legendKey}><i className={styles.missingSwatch} aria-hidden="true" /> Missing</span>
              <span className={styles.legendKey}><i className={styles.diagonalSwatch} aria-hidden="true" /> Self</span>
            </div>

            <AnalysisTableFrame className={styles.tableWrap}>
              <table className={styles.table}>
                <caption className={styles.srOnly}>Signed correlation matrix for the selected symbols</caption>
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
                        const finite = Number.isFinite(value);
                        const diagonal = finite && i === j;
                        return (
                          <td
                            key={`${rowPair}-${colPair}`}
                            className={`${styles.matrixCell} ${cellTone(value, diagonal)}`}
                            style={finite && !diagonal ? cellStyle(value) : undefined}
                            aria-label={`${rowPair} to ${colPair}: ${finite ? `${value.toFixed(3)}${diagonal ? ", self correlation" : value > 0.05 ? ", aligned" : value < -0.05 ? ", inverse" : ", neutral"}` : "missing data"}`}
                          >
                            {finite ? value.toFixed(3) : "—"}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </AnalysisTableFrame>
          </>
        ) : null}

        {!loading && !data && !err ? (
          <AnalysisState>No correlation matrix is available for the current selection yet.</AnalysisState>
        ) : null}
      </AnalysisSection>
    </main>
  );
}
