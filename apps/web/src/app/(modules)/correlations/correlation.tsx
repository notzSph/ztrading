"use client";

import React, { useEffect, useMemo, useState } from "react";

type Universe = {
  groups: { key: string; label: string; symbols: string[] }[];
};

type CorrResponse = {
  // keep "pairs" to match your current backend response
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

function cellStyle(v: number): React.CSSProperties {
  const a = clamp01(Math.abs(v));
  const light = 95 - a * 35;
  const hue = v >= 0 ? 210 : 10;
  return {
    background: `hsl(${hue} 70% ${light}%)`,
    border: "1px solid rgba(0,0,0,0.06)",
    padding: "8px 10px",
    textAlign: "right",
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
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
    []
  );

  // Load selectable universe from backend (FX + indices + futures + commodities)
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
      } catch (e: any) {
        setUniverse(null);
        setUniverseErr(e?.message ?? "Failed to load universe");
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
    } catch (e: any) {
      setData(null);
      setErr(e?.message ?? "Unknown error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    run(); // initial
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div style={{ padding: 16 }}>
      <h2 style={{ marginBottom: 10 }}>TA · Correlation (Yahoo Finance)</h2>

      {universeErr && (
        <div
          style={{
            padding: 10,
            border: "1px solid rgba(255,165,0,0.35)",
            background: "rgba(255,165,0,0.08)",
            marginBottom: 12,
          }}
        >
          Universe load failed (using defaults only): {universeErr}
        </div>
      )}

      <div
        style={{
          display: "flex",
          gap: 12,
          flexWrap: "wrap",
          alignItems: "end",
          marginBottom: 12,
        }}
      >
        <div>
          <div style={{ fontSize: 12, marginBottom: 6 }}>
            Symbols (multi-select)
          </div>
          <select
            multiple
            value={pairs}
            onChange={(e) =>
              setPairs(Array.from(e.target.selectedOptions).map((o) => o.value))
            }
            style={{ minWidth: 240, height: 170 }}
          >
            {sortedOptions.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <div style={{ fontSize: 12, marginTop: 6, opacity: 0.7 }}>
            Ctrl/Cmd for multi
          </div>
        </div>

        <div>
          <div style={{ fontSize: 12, marginBottom: 6 }}>Timeframe</div>
          <select
            value={timeframe}
            onChange={(e) => setTimeframe(e.target.value)}
          >
            {TIMEFRAMES.map((tf) => (
              <option key={tf} value={tf}>
                {tf}
              </option>
            ))}
          </select>
        </div>

        <div>
          <div style={{ fontSize: 12, marginBottom: 6 }}>Series</div>
          <select value={series} onChange={(e) => setSeries(e.target.value)}>
            {SERIES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <div style={{ fontSize: 12, marginBottom: 6 }}>Method</div>
          <select value={method} onChange={(e) => setMethod(e.target.value)}>
            {METHODS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        <div>
          <div style={{ fontSize: 12, marginBottom: 6 }}>Lookback bars</div>
          <input
            type="number"
            value={lookbackBars}
            min={200}
            step={100}
            onChange={(e) => setLookbackBars(Number(e.target.value))}
            style={{ width: 120 }}
          />
        </div>

        <button
          onClick={run}
          disabled={!canRun || loading}
          style={{ padding: "8px 12px" }}
        >
          {loading ? "Computing..." : "Run"}
        </button>

        <button
          onClick={() => setPairs(DEFAULT)}
          disabled={loading}
          style={{ padding: "8px 12px" }}
        >
          Reset majors
        </button>
      </div>

      {err && (
        <div
          style={{
            padding: 10,
            border: "1px solid rgba(255,0,0,0.2)",
            background: "rgba(255,0,0,0.03)",
          }}
        >
          {err}
        </div>
      )}

      {data && (
        <div>
          <div style={{ marginBottom: 10, fontSize: 12, opacity: 0.75 }}>
            tf={data.timeframe} · series={data.series} · method={data.method} ·
            n={data.n} · {data.start} → {data.end}
          </div>

          <div style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", minWidth: 600 }}>
              <thead>
                <tr>
                  <th style={{ padding: "8px 10px", textAlign: "left" }}></th>
                  {data.pairs.map((p) => (
                    <th
                      key={p}
                      style={{ padding: "8px 10px", textAlign: "right" }}
                    >
                      {p}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.pairs.map((rowP, i) => (
                  <tr key={rowP}>
                    <th style={{ padding: "8px 10px", textAlign: "left" }}>
                      {rowP}
                    </th>
                    {data.pairs.map((colP, j) => {
                      const v = data.matrix[i][j];
                      return (
                        <td key={`${rowP}-${colP}`} style={cellStyle(v)}>
                          {Number.isFinite(v) ? v.toFixed(3) : "—"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}