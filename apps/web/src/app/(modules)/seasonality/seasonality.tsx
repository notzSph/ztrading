"use client";
import { type CSSProperties, useEffect, useMemo, useState } from "react";
import TickerLabel from "@/lib/ui/tickerLabel/tickerLabel";
import { AnalysisHeader, AnalysisSection, AnalysisState } from "@/lib/ui/analysisWorkflow/analysisWorkflow";
import {
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import styles from "./seasonality.module.scss";

const WINDOWS = ["3", "5", "10", "15", "25", "30", "50", "all"];
const DEFAULT = ["3", "5", "10", "25", "all"];
const COLORS: Record<string, string> = {
  "3": "var(--seasonal-3)",
  "5": "var(--seasonal-5)",
  "10": "var(--seasonal-10)",
  "15": "var(--seasonal-15)",
  "25": "var(--seasonal-25)",
  "30": "var(--seasonal-30)",
  "50": "var(--seasonal-50)",
  all: "var(--seasonal-all)",
  actual: "var(--seasonal-actual)",
};
const COMPARE_COLORS = ["var(--seasonal-3)", "var(--seasonal-5)", "var(--seasonal-10)", "var(--seasonal-25)"];
const COMPARE_ACTUAL_COLORS = ["var(--seasonal-actual)", "var(--seasonal-actual-2)", "var(--seasonal-actual-3)", "var(--seasonal-actual-4)"];

function heatCellStyle(value: number): CSSProperties {
  const strength = 14 + Math.min(1, Math.abs(value) / 4) * 38;
  return { "--seasonality-strength": `${strength}%` } as CSSProperties;
}
type Point = { slot: number; value: number };
type Month = {
  month: number;
  average_return: number;
  win_rate: number;
  samples: number;
};
type Data = {
  symbol: string;
  years_available: number;
  data_start: string;
  data_end: string;
  models: Record<string, Point[]>;
  monthly: Record<string, Month[]>;
  actual: Array<Point & { date: string }>;
};
export default function Seasonality() {
  const base = useMemo(
    () => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""),
    [],
  );
  const [mode, setMode] = useState<"single" | "compare">("single");
  const [symbols, setSymbols] = useState(["ES"]);
  const [selected, setSelected] = useState(DEFAULT);
  const [showActual, setShowActual] = useState(true);
  const [data, setData] = useState<Record<string, Data>>({});
  const [err, setErr] = useState("");
  const comparison = mode === "compare";
  useEffect(() => {
    Promise.all(
      symbols.map((symbol) =>
        fetch(`${base}/api/v1/ta/seasonality?symbol=${symbol}`, {
          credentials: "include",
        }).then(async (r) => {
          if (!r.ok) throw new Error((await r.json()).detail);
          return [symbol, await r.json()] as const;
        }),
      ),
    )
      .then((rows) => setData(Object.fromEntries(rows)))
      .catch((e) => setErr(e.message));
  }, [base, symbols]);
  const primary = data[symbols[0]];
  const rows = useMemo(() => {
    if (!primary) return [];
    const bySlot = new Map<number, Record<string, number | string>>();
    for (const symbol of comparison ? symbols : [symbols[0]]) {
      for (const key of selected)
        for (const p of data[symbol]?.models[key] ?? [])
          bySlot.set(p.slot, {
            ...(bySlot.get(p.slot) ?? {}),
            [comparison ? `${symbol}-${key}` : key]: p.value,
          });
      if (showActual)
        for (const p of data[symbol]?.actual ?? [])
          bySlot.set(p.slot, {
            ...(bySlot.get(p.slot) ?? {}),
            [comparison ? `${symbol}-actual` : "actual"]: p.value,
            date: p.date,
          });
    }
    return [...bySlot]
      .sort((a, b) => a[0] - b[0])
      .map(([slot, row]) => ({ slot, ...row }));
  }, [primary, data, symbols, selected, comparison, showActual]);
  const toggle = (key: string) =>
    setSelected((x) =>
      x.includes(key) ? x.filter((v) => v !== key) : [...x, key],
    );
  const stats = useMemo(
    () =>
      symbols.flatMap((symbol) => {
        const item = data[symbol];
        if (!item) return [];
        const actual = item.actual.at(-1);
        if (!actual) return [];
        return selected.map((key) => {
          const model = item.models[key] ?? [];
          const now = model.reduce(
            (best, p) =>
              Math.abs(p.slot - actual.slot) < Math.abs(best.slot - actual.slot)
                ? p
                : best,
            model[0],
          );
          const end = model.at(-1);
          return {
            symbol,
            key,
            actual: actual.value,
            seasonal: now?.value ?? 0,
            eoy: end?.value ?? 0,
          };
        });
      }),
    [data, symbols, selected],
  );
  const heatRows = useMemo(
    () =>
      symbols.flatMap((symbol) =>
        selected.map((key) => ({
          symbol,
          key,
          months: data[symbol]?.monthly[key] ?? [],
        })),
      ),
    [symbols, selected, data],
  );
  const assets = [
    "ES",
    "NQ",
    "YM",
    "RTY",
    "EU",
    "GU",
    "AU",
    "UJ",
    "DX",
    "GC",
    "SI",
    "CL",
    "NG",
  ];
  return (
    <main className={`${styles.page} f-column`}>
      <AnalysisHeader
        eyebrow="Higher timeframe analysis"
        title="Seasonal tendencies"
        description={<>White is <b>Current Year</b>. Every other line is an average normalized historical return path.</>}
        meta={(
          <div className={`${styles.controls} f-row a-center f-wrap`}>
            <div className={`${styles.mode} f-row`} aria-label="Seasonality mode">
              <button
                type="button"
                className={!comparison ? styles.active : ""}
                aria-pressed={!comparison}
                onClick={() => setMode("single")}
              >
                Single
              </button>
              <button
                type="button"
                className={comparison ? styles.active : ""}
                aria-pressed={comparison}
                onClick={() => setMode("compare")}
              >
                Compare
              </button>
            </div>
            <details className={styles.filters}>
              <summary className="uppercase">Filters</summary>
              <div className={`${styles.filterBody} f-column a-center`}>
                {comparison ? (
                  <div className={`${styles.checkGrid} f-row j-center f-wrap`}>
                    {assets.map((asset) => (
                      <label key={asset} className="uppercase f-row a-center">
                        <input
                          type="checkbox"
                          checked={symbols.includes(asset)}
                          onChange={() =>
                            setSymbols((current) =>
                              current.includes(asset)
                                ? current.filter((value) => value !== asset)
                                : [...current, asset],
                            )
                          }
                        />
                        {asset}
                      </label>
                    ))}
                  </div>
                ) : (
                  <label className="uppercase f-row a-center">
                    Asset
                    <select
                      value={symbols[0]}
                      onChange={(event) => setSymbols([event.target.value])}
                    >
                      {assets.map((asset) => <option key={asset}>{asset}</option>)}
                    </select>
                  </label>
                )}
                <div className={`${styles.checkGrid} f-row j-center f-wrap`}>
                  {WINDOWS.map((key) => (
                    <label key={key} className="uppercase f-row a-center">
                      <input
                        type="checkbox"
                        checked={selected.includes(key)}
                        onChange={() => toggle(key)}
                      />
                      {key === "all" ? "All" : `${key}Y`}
                    </label>
                  ))}
                  <label className="uppercase f-row a-center">
                    <input
                      type="checkbox"
                      checked={showActual}
                      onChange={(event) => setShowActual(event.target.checked)}
                    />
                    Current Year
                  </label>
                </div>
              </div>
            </details>
          </div>
        )}
      />
      <AnalysisSection stage="results">
      {err ? (
        <AnalysisState tone="error">{err}</AnalysisState>
      ) : !primary ? (
        <AnalysisState tone="loading">Loading seasonal history...</AnalysisState>
      ) : (
        <>
          <section className={styles.stats}>
            {stats.map((item) => (
              <div key={`${item.symbol}-${item.key}`} className="f-column">
                <b>
                  <TickerLabel ticker={item.symbol} /> · {item.key === "all" ? "All" : `${item.key}Y`}
                </b>
                <span>Actual {item.actual.toFixed(2)}%</span>
                <span>Seasonal now {item.seasonal.toFixed(2)}%</span>
                <span>Gap {(item.actual - item.seasonal).toFixed(2)}pp</span>
                <span>EOY {item.eoy.toFixed(2)}%</span>
              </div>
            ))}
          </section>
          <section className={styles.heatmap}>
            <div className={styles.heatmapTitleRow}>
              <h2>Monthly seasonal heatmap</h2>
              <div className={styles.heatLegend} aria-label="Average monthly return legend">
                <span><b>−</b> negative</span>
                <i aria-hidden="true" />
                <span><b>0</b> neutral</span>
                <i aria-hidden="true" />
                <span><b>+</b> positive</span>
                <span className={styles.missingLegend}><em aria-hidden="true" /> missing</span>
              </div>
            </div>
            <div className={styles.heatHead}>
              <span>Model</span>
              {[
                "Jan",
                "Feb",
                "Mar",
                "Apr",
                "May",
                "Jun",
                "Jul",
                "Aug",
                "Sep",
                "Oct",
                "Nov",
                "Dec",
              ].map((m) => (
                <span key={m}>{m}</span>
              ))}
            </div>
            {heatRows.map((row) => (
              <div className={styles.heatRow} key={`${row.symbol}-${row.key}`}>
                <b className="f-row a-center">
                  <TickerLabel ticker={row.symbol} /> {row.key === "all" ? "All" : `${row.key}Y`}
                </b>
                {Array.from({ length: 12 }, (_, i) => {
                  const m = row.months.find((x) => x.month === i + 1);
                  const value = m?.average_return;
                  return (
                    <span
                      key={i}
                      className={value == null ? styles.heatMissing : value > 0.05 ? styles.heatPositive : value < -0.05 ? styles.heatNegative : styles.heatNeutral}
                      title={
                        m && value != null
                          ? `Avg ${value.toFixed(2)}% · Win ${m.win_rate}% · ${m.samples} years`
                          : "No data"
                      }
                      style={value == null ? undefined : heatCellStyle(value)}
                      aria-label={value == null ? "No monthly data" : `${value.toFixed(2)} percent average return`}
                    >
                      {value == null ? "—" : `${value.toFixed(1)}%`}
                    </span>
                  );
                })}
              </div>
            ))}
          </section>
          <section className={styles.card}>
            <div className={styles.meta}>
              {comparison
                ? symbols.map((symbol, index) => <span key={symbol}><TickerLabel ticker={symbol} />{index < symbols.length - 1 ? " vs " : ""}</span>)
                : <><TickerLabel ticker={primary.symbol} /> · {primary.years_available} completed years</>}
            </div>
            <div className={styles.chart}>
              <ResponsiveContainer width="100%" height="100%" minHeight={600}>
                <LineChart
                  data={rows}
                  margin={{ top: 12, right: 24, left: 6, bottom: 8 }}
                >
                  <XAxis
                    dataKey="slot"
                    ticks={[
                      0, 21, 42, 63, 84, 105, 126, 147, 168, 189, 210, 231,
                    ]}
                    tickFormatter={(slot) =>
                      [
                        "Jan",
                        "Feb",
                        "Mar",
                        "Apr",
                        "May",
                        "Jun",
                        "Jul",
                        "Aug",
                        "Sep",
                        "Oct",
                        "Nov",
                        "Dec",
                      ][Math.floor(slot / 21)] ?? ""
                    }
                  />
                  <YAxis width={64} tick={{ fill: "var(--text-secondary)" }} tickFormatter={(v) => `${v}%`} />
                  <Tooltip
                    contentStyle={{
                      background: "var(--chart-tooltip)",
                      border: "1px solid var(--panel-border-strong)",
                      borderRadius: 8,
                      color: "var(--text-primary)",
                    }}
                    labelStyle={{ color: "var(--text-primary)" }}
                    itemStyle={{ color: "var(--text-primary)" }}
                    formatter={(v: number) => `${v.toFixed(2)}%`}
                    labelFormatter={(slot) => `Trading day ${slot}`}
                  />
                  <Legend verticalAlign="top" height={32} />
                  {comparison ? (
                    symbols.flatMap((symbol, i) => [
                      ...selected.map((key) => (
                        <Line
                          key={`${symbol}-${key}`}
                          dataKey={`${symbol}-${key}`}
                          name={`${symbol} · ${key === "all" ? "All" : `${key}Y`}`}
                          stroke={COMPARE_COLORS[i % COMPARE_COLORS.length]}
                          strokeDasharray={key === "all" ? "5 3" : undefined}
                          dot={false}
                          strokeWidth={1}
                        />
                      )),
                      ...(showActual
                        ? [
                            <Line
                              key={`${symbol}-actual`}
                              dataKey={`${symbol}-actual`}
                              name={`${symbol} · Current Year`}
                              stroke={COMPARE_ACTUAL_COLORS[i % COMPARE_ACTUAL_COLORS.length]}
                              dot={false}
                              strokeWidth={1.5}
                            />,
                          ]
                        : []),
                    ])
                  ) : (
                    [
                      ...selected.map((key) => (
                        <Line
                          key={key}
                          dataKey={key}
                          name={
                            key === "all" ? "All history" : `${key}Y seasonal`
                          }
                          stroke={COLORS[key]}
                          dot={false}
                          strokeWidth={1}
                        />
                      )),
                      ...(showActual ? [
                        <Line
                          key="actual"
                          dataKey="actual"
                          name="Current Year (actual)"
                          stroke={COLORS.actual}
                          dot={false}
                          strokeWidth={1.5}
                        />
                      ] : []),
                    ]
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>
        </>
      )}
      </AnalysisSection>
    </main>
  );
}
