"use client";

import { useEffect, useMemo, useState } from "react";

import GenericLineChart from "@/lib/ui/charts/lineChart";
import { AnalysisHeader, AnalysisSection, AnalysisStages, AnalysisState } from "@/lib/ui/analysisWorkflow/analysisWorkflow";
import TickerLabel from "@/lib/ui/tickerLabel/tickerLabel";
import { DataPoints } from "@/lib/utils/types.utils";

import styles from "./cot.module.scss";

type COTMarket = {
  symbol: string;
  market_name: string;
  report_date: string;
  open_interest: number;
  commercial_long: number;
  commercial_short: number;
  commercial_net: number;
  commercial_net_change: number | null;
  commercial_net_pct_open_interest: number | null;
  five_year_percentile: number;
  three_year_cot_index: number;
  history: Array<{ report_date: string; commercial_net: number; groups: Record<string, { long: number; short: number; net: number }> }>;
};

type COTOverview = { markets: COTMarket[]; updated_at: string | null };

const HISTORY_WINDOWS = [
  { value: "3M", label: "3M", months: 3 },
  { value: "6M", label: "6M", months: 6 },
  { value: "1Y", label: "1Y", months: 12 },
  { value: "2Y", label: "2Y", months: 24 },
  { value: "5Y", label: "5Y", months: 60 },
  { value: "10Y", label: "10Y", months: 120 },
  { value: "ALL", label: "All", months: null },
] as const;

type HistoryWindow = (typeof HISTORY_WINDOWS)[number]["value"];

const POSITION_GROUPS = [
  { value: "commercial", label: "Commercial" },
  { value: "noncommercial", label: "Non-commercial" },
  { value: "leveraged_funds", label: "Leveraged funds" },
  { value: "asset_manager", label: "Asset manager" },
  { value: "dealer", label: "Dealer" },
  { value: "other_reportables", label: "Other reportables" },
  { value: "total_reportable", label: "Total" },
  { value: "nonreportable", label: "Non-reportable" },
];

function number(value: number | null | undefined) {
  if (value == null) return "—";
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
}

function signed(value: number | null) {
  if (value == null) return "—";
  return `${value > 0 ? "+" : ""}${number(value)}`;
}

function historyForWindow(history: COTMarket["history"], window: HistoryWindow) {
  const months = HISTORY_WINDOWS.find((item) => item.value === window)?.months;
  if (!months || !history.length) return history;

  const latest = new Date(`${history[history.length - 1].report_date}T00:00:00Z`);
  latest.setUTCMonth(latest.getUTCMonth() - months);
  return history.filter((point) => new Date(`${point.report_date}T00:00:00Z`) >= latest);
}

function displayDate(index: number, data: DataPoints, compact = false) {
  const date = data[Math.round(index) - 1]?.time;
  if (!date || !compact) return date ?? "";
  const [year, month] = date.split("-");
  return `${month}-${year.slice(-2)}`;
}

export default function COTClient() {
  const apiBase = useMemo(
    () => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""),
    [],
  );
  const [overview, setOverview] = useState<COTOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [historyWindow, setHistoryWindow] = useState<HistoryWindow>("1Y");
  const [globalGroup, setGlobalGroup] = useState("commercial");
  const [chartGroups, setChartGroups] = useState<Record<string, string>>({});
  const [chartWindows, setChartWindows] = useState<Record<string, HistoryWindow>>({});

  useEffect(() => {
    const load = async () => {
      try {
        if (!apiBase) throw new Error("NEXT_PUBLIC_API_URL is not set");
        const res = await fetch(`${apiBase}/api/v1/cot`, {
          credentials: "include",
          cache: "no-store",
        });
        if (res.status === 401) {
          window.location.href = "/login";
          return;
        }
        if (!res.ok) throw new Error((await res.text()) || "Could not load COT data");
        setOverview((await res.json()) as COTOverview);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [apiBase]);

  return (
    <main className={`${styles.page} f-column w-100`}>
      <AnalysisHeader
        eyebrow="Commitments of Traders"
        title="Commercial positioning"
        description="CFTC Legacy Futures-Only data. Net position is commercial longs less commercial shorts; the report date is Tuesday and the CFTC releases it Friday at 3:30pm ET."
        meta={<span className={styles.updated}>Last database refresh: {overview?.updated_at ? new Date(overview.updated_at).toLocaleString() : "awaiting first sync"}</span>}
      />
      <AnalysisStages />

      <AnalysisSection stage="configuration" title="Set the positioning view" description="Apply a shared history period and participant group, then refine either setting on an individual market chart when needed.">
        <div className={`${styles.globalFilters} f-row f-wrap`}>
          <label className={`${styles.historyFilter} uppercase a-center`}>
            <span>All periods</span>
            <select value={historyWindow} onChange={(event) => { setHistoryWindow(event.target.value as HistoryWindow); setChartWindows({}); }}>
              {HISTORY_WINDOWS.map((window) => <option key={window.value} value={window.value}>{window.label}</option>)}
            </select>
          </label>
          <label className={`${styles.historyFilter} uppercase a-center`}>
            <span>All charts</span>
            <select value={globalGroup} onChange={(event) => { setGlobalGroup(event.target.value); setChartGroups({}); }}>
              {POSITION_GROUPS.map((group) => <option key={group.value} value={group.value}>{group.label}</option>)}
            </select>
          </label>
        </div>
      </AnalysisSection>

      <AnalysisSection stage="execution" title="Load the latest COT history" description="The current CFTC snapshot and market histories load automatically once, using the existing no-store request.">
        {loading ? <AnalysisState tone="loading">Loading COT data...</AnalysisState> : error ? <AnalysisState tone="error">{error}</AnalysisState> : <AnalysisState>Latest available positioning history is ready for review.</AnalysisState>}
      </AnalysisSection>

      <AnalysisSection stage="results" title="Positioning by market" description="Compare net exposure, weekly change, historical extremes, and the selected participant history for each market.">
      {loading ? (
        <AnalysisState tone="loading">Preparing positioning results...</AnalysisState>
      ) : error ? (
        <AnalysisState tone="error">COT results are unavailable: {error}</AnalysisState>
      ) : !overview?.markets.length ? (
        <AnalysisState>No COT data yet. The initial ten-year import is running.</AnalysisState>
      ) : (
        <div className={styles.grid} aria-label="Commercial positioning by market">
          {overview.markets.map((market) => {
            const selectedGroup = chartGroups[market.symbol] ?? globalGroup;
            const selectedWindow = chartWindows[market.symbol] ?? historyWindow;
            const filteredHistory = historyForWindow(market.history, selectedWindow).filter((point) => Boolean(point.groups[selectedGroup]));
            const chartData: DataPoints = filteredHistory.map((point, index) => ({
              idx: index + 1,
              time: point.report_date,
              value: point.groups[selectedGroup]?.net ?? 0,
            }));
            return (
              <article key={market.symbol} className={styles.card}>
                <div className={`${styles.cardHeader} f-row j-between`}>
                  <div>
                    <h2><TickerLabel ticker={market.symbol} label={market.symbol} iconSize={22} /></h2>
                    <p>{market.market_name}</p>
                  </div>
                  <span className={styles.date}>{market.report_date}</span>
                </div>
                <div className={styles.metrics}>
                  <div className="f-column"><span className="uppercase">Commercial net</span><strong>{signed(market.commercial_net)}</strong></div>
                  <div className="f-column"><span className="uppercase">Weekly change</span><strong>{signed(market.commercial_net_change)}</strong></div>
                  <div className="f-column"><span className="uppercase">Commercial long</span><strong>{number(market.commercial_long)}</strong></div>
                  <div className="f-column"><span className="uppercase">Commercial short</span><strong>{number(market.commercial_short)}</strong></div>
                  <div className="f-column"><span className="uppercase">Net / open interest</span><strong>{market.commercial_net_pct_open_interest ?? "—"}%</strong></div>
                  <div className="f-column"><span className="uppercase">5Y percentile</span><strong>{market.five_year_percentile}%</strong></div>
                  <div className="f-column"><span className="uppercase">3Y COT index</span><strong>{market.three_year_cot_index}</strong></div>
                </div>
                <div className={styles.chart}>
                  <GenericLineChart
                    data={chartData}
                    xTickFormatter={(index) => displayDate(index, chartData, true)}
                    tooltipLabelFormatter={(index) => displayDate(index, chartData)}
                    filters={[
                      {
                        label: "Positioning",
                        value: selectedGroup,
                        options: POSITION_GROUPS.filter((group) => market.history.some((point) => point.groups[group.value])),
                        onChange: (group) => setChartGroups((current) => ({ ...current, [market.symbol]: group })),
                      },
                      {
                        label: "Period",
                        value: selectedWindow,
                        options: HISTORY_WINDOWS.map((window) => ({ value: window.value, label: window.label })),
                        onChange: (window) => setChartWindows((current) => ({ ...current, [market.symbol]: window as HistoryWindow })),
                      },
                    ]}
                  />
                </div>
              </article>
            );
          })}
        </div>
      )}
      </AnalysisSection>
    </main>
  );
}
