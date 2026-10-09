import React from "react";
import { DataPoints, StatTilesProps } from "@/lib/utils/types.utils";
import styles from "./genericStats.module.scss";
import StatTile from "../../ui/statTile/statsTile";
import GenericLineChart from "@/lib/ui/charts/lineChart";
import GenericBarChart from "@/lib/ui/charts/barChart";
import Gauge from "@/lib/ui/charts/gaugeChart";
import RadialChart from "@/lib/ui/charts/radialChart";
import TradesDonut from "@/lib/ui/charts/tradesDonut";
import { BAR_EXCLUDE_BY_CARD } from "@/lib/utils/const.utils";

export interface GenericStatsProps {
  title: string;
  stats?: StatTilesProps;
  chartType: "line" | "bar" | "gauge" | "radial" | "risk";
  lineData?: DataPoints;
  tradePnlData?: DataPoints;
  balanceStats?: boolean;
  presentation?: "default" | "performance" | "performance-overview";
}

export default function GenericStatsComponent({
  title,
  stats = [],
  chartType,
  lineData,
  tradePnlData,
  balanceStats = false,
  presentation = "default",
}: GenericStatsProps) {
  const excludes = new Set(BAR_EXCLUDE_BY_CARD[title] ?? []);
  const statsList = Array.isArray(stats) ? stats : [];
  const maxDD = statsList.find((s) => s.title === "Max Drawdown")
    ?.value as number;
  const avgDD = statsList.find((s) => s.title === "Avg. Drawdown" || s.title === "Average Drawdown")
    ?.value as number;
  const max =
    typeof maxDD === "number" && isFinite(maxDD) ? Math.max(0, maxDD) : 0;
  const avg =
    typeof avgDD === "number" && isFinite(avgDD) ? Math.max(0, avgDD) : 0;
  const profitFactor = statsList.find((s) => s.title === "Profit Factor")?.value as number;
  const profitFactorValue = typeof profitFactor === "number" && isFinite(profitFactor)
    ? Math.max(0, profitFactor)
    : 0;

  let gaugeValue = 0;
  let gaugeMin = 0;
  let gaugeMax = 100;
  let chartTitle = "";

  if (chartType === "gauge") {
    if (title === "Trade Stats") {
      const avgWin = statsList.find((s) => s.title === "Avg Win")
        ?.value as number;
      const avgLoss = statsList.find((s) => s.title === "Avg Loss")
        ?.value as number;
      chartTitle = "Avg. RR";
      gaugeValue = avgWin / Math.abs(avgLoss);
      gaugeMin = 0;
      gaugeMax = 2.5;
    } else if (title === "Strategy Stats") {
      chartTitle = "Profit Factor";
      gaugeValue = statsList.find((s) => s.title === "Profit Factor")
        ?.value as number;
      gaugeMin = 0;
      gaugeMax = 2;
    } else if (title === "Returns Metrics") {
      chartTitle = "Sterling Ratio";
      gaugeValue = statsList.find((s) => s.title === "Sterling Ratio")
        ?.value as number;
      gaugeMin = 0;
      gaugeMax = 80;
    } else if (title === "Drawdown Stats") {
      chartTitle = "Avg. Drawdown";

      gaugeMin = 0;
      gaugeMax = max > 0 ? max : 1;
      gaugeValue = Math.min(avg, gaugeMax);
    } else if (title === "Equity Growth") {
      chartTitle = "Profit Factor";
      gaugeMin = 0;
      gaugeMax = Math.max(profitFactorValue, 2.5);
      gaugeValue = profitFactorValue;
    }

    if (chartType === "gauge" && title !== "Drawdown Stats") {
      if (gaugeValue > gaugeMax) {
        gaugeMax = gaugeValue;
      }

      if (gaugeValue < gaugeMin) {
        gaugeMin = gaugeValue;
      }
    }
  }

  const barData =
    chartType === "bar"
      ? statsList
          .filter((s) => !excludes.has(s.title))
          .map((s) => ({
            name: s.title,
            value: typeof s.value === "number" ? s.value : 0,
            color:
              s.title === "Won Trades"
                ? "var(--color-profit)"
                : s.title === "Lost Trades"
                ? "var(--color-loss)"
                : "var(--text-secondary)",
          }))
      : [];

  const isPerformance = presentation !== "default";
  const isPerformanceOverview = presentation === "performance-overview";
  const isTradesOverview = title === "Trades Overview";
  const isDistributionStats = title === "Distribution Stats";
  const isReturnsStats = title === "Returns";
  const isDataOnly = isDistributionStats;
  const displayTitle = isPerformanceOverview
    ? title
      .replace("Trades Overview", "Trades")
      .replace("P&L Stats", "P&L")
      .replace("Drawdown Stats", "Drawdown")
    : title;
  const wonTrades = statsList.find((stat) => stat.title === "Won Trades")?.value;
  const lostTrades = statsList.find((stat) => stat.title === "Lost Trades")?.value;
  const winRate = statsList.find((stat) => stat.title === "Win Rate (%)")?.value;

  return (
    <div className={`${styles.card} ${isPerformance ? styles.performanceCard : ""} ${isPerformanceOverview ? styles.performanceOverviewCard : ""} ${isTradesOverview && isPerformanceOverview ? styles.tradesOverviewCard : ""} ${isDistributionStats ? styles.dataOnlyCard : ""} w-100 f-column j-start relative`}>
      <div className={`${styles.header} a-center j-between`}>
        <h2 className={styles.title}>{displayTitle}</h2>
      </div>
      {isDistributionStats ? (
        <p className={styles.cardHelp}>
          Descriptive statistics for per-trade net PnL, shown in the native PnL units returned by the selected data source.
        </p>
      ) : null}
      <div className={`${styles.body} ${isPerformance ? styles.performanceBody : ""} ${isDataOnly ? styles.dataOnlyBody : ""} flex w-100`}>
        {!isDataOnly ? (
          <div className={`${styles.chartArea} ${isPerformance ? styles.performanceChartArea : ""} ${isPerformanceOverview ? styles.performanceOverviewChart : ""} ${chartType === "gauge" ? styles.gaugeChart : ""} flex-center-all`}>
            {isPerformance && isTradesOverview ? (
              <TradesDonut wonTrades={wonTrades} lostTrades={lostTrades} winRate={winRate} />
            ) : isReturnsStats ? (
              <div className={styles.returnsChart} aria-label="Per-trade P&L in native P&L units">
                <span className={styles.chartLabel}>Per-trade P&amp;L</span>
                {tradePnlData?.length ? (
                  <GenericLineChart data={tradePnlData} compact={isPerformanceOverview} />
                ) : (
                  <p className={styles.chartEmpty}>Per-trade P&amp;L is unavailable for this selection.</p>
                )}
              </div>
            ) : chartType === "risk" ? (
              <div className={styles.riskChart} aria-label="Risk metric gauges">
                {[
                  ["Sortino", "Sortino Ratio"],
                  ["Sharpe", "Sharpe Ratio"],
                  ["Ulcer", "Ulcer Index"],
                  ["Recovery", "Recovery Factor"],
                ].map(([label, metric]) => {
                  const raw = statsList.find((stat) => stat.title === metric || stat.title === label)?.value;
                  const value = typeof raw === "number" && Number.isFinite(raw) ? raw : 0;
                  const bound = Math.max(Math.abs(value), 1);
                  return (
                    <Gauge
                      key={metric}
                      value={value}
                      title={label}
                      min={value < 0 ? -bound : 0}
                      max={bound}
                      size={90}
                    />
                  );
                })}
              </div>
            ) : chartType === "line" && lineData ? (
              <GenericLineChart data={lineData} compact={isPerformanceOverview} />
            ) : chartType === "bar" ? (
              <GenericBarChart data={barData} compact={isPerformanceOverview} />
            ) : chartType === "gauge" ? (
              <Gauge
                value={gaugeValue}
                title={chartTitle}
                min={gaugeMin}
                max={gaugeMax}
                size={isPerformanceOverview ? 150 : isPerformance ? 190 : 250}
              />
            ) : chartType === "radial" ? (
              <RadialChart maxValue={maxDD} currentValue={avgDD} />
            ) : null}
          </div>
        ) : null}
        <div
          className={`${styles.statsColumn} ${isPerformance ? styles.performanceStats : "f-column"} ${isPerformanceOverview ? styles.performanceOverviewStats : ""} ${isDistributionStats ? styles.distributionStats : ""} ${
            balanceStats ? styles.statsColumnBalanced : ""
          }`}
        >
          {statsList.map((x) => (
            <StatTile key={x.title} title={x.title} value={x.value} />
          ))}
        </div>
      </div>
    </div>
  );
}
