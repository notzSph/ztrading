import {
  FaBalanceScale,
  FaBuilding,
  FaChartLine,
  FaClipboardList,
  FaExchangeAlt,
  FaFileAlt,
  FaUser,
} from "react-icons/fa";
import {
  FilterDefinition,
  FilterOption,
  Keys,
  SidebarTileProps,
} from "./types.utils";

export type MetricCategory = {
  /** card title */
  title: string;
  /** which stat‐keys to show as cards */
  keys: string[];
  /** how to render the chart area for each card */
  chartType: "line" | "bar" | "gauge" | "radial";
};

export const METRIC_CATEGORIES: MetricCategory[] = [
  {
    title: "Trades Overview",
    keys: ["Won Trades", "Lost Trades", "Total Trades", "Win Rate (%)"],
    chartType: "bar",
  },
  {
    title: "P&L Stats",
    keys: ["Gross PnL", "Fees", "Swap", "Net PnL"],
    chartType: "line",
  },
  {
    title: "Trade Stats",
    keys: ["Avg Win", "Max Win", "Avg Loss", "Max Loss"],
    chartType: "gauge",
  },
  {
    title: "Strategy Stats",
    keys: ["Profit Factor", "Expectancy", "Ulcer Index", "Recovery Factor"],
    chartType: "gauge",
  },
  {
    title: "Drawdown Stats",
    keys: ["Max Drawdown", "Average Drawdown", "Drawdown Duration"],
    chartType: "gauge",
  },
  {
    title: "Distributions Stats",
    keys: ["Mean", "Std", "25%", "Median", "75%"],
    chartType: "bar",
  },
  {
    title: "Returns Metrics",
    keys: [
      "Sharpe Ratio",
      "Sortino Ratio",
      "Calmar Ratio",
      "Sterling Ratio",
      "Omega Ratio",
    ],
    chartType: "gauge",
  },
];

export const SIDEBAR_ITEMS: SidebarTileProps[] = [
  {
    label: "Dev",
    href: "/dev",
    Icon: FaBuilding,
  },
  {
    label: "Correlations",
    href: "/correlations",
    Icon: FaBalanceScale,
  },
  {
    label: "Tradelog",
    href: "/tradelog",
    Icon: FaExchangeAlt,
  },
  {
    label: "Performance",
    href: "/performance",
    Icon: FaChartLine,
  },
  {
    label: "Risk Metrics",
    href: "/risk",
    Icon: FaClipboardList,
  },
  {
    label: "Daily Metrics",
    href: "/daily",
    Icon: FaFileAlt,
  },
  {
    label: "Audit Logs",
    href: "/audit-logs",
    Icon: FaUser,
  },
];

export const COLUMN_OPTIONS: FilterOption[] = [
  { id: "All", label: "All" },
  { id: "account", label: "Account" },
  { id: "market", label: "Market" },
  { id: "ticker", label: "Ticker" },
  { id: "hour", label: "Hour" },
  { id: "dayofweek", label: "Day Of Week" },
  { id: "month", label: "Month" },
];

export const FILTERS_DEFINITION: FilterDefinition<Keys>[] = [
  {
    type: "select",
    key: "by",
    placeholder: "Group by…",
    options: COLUMN_OPTIONS,
  },
  {
    type: "checkbox",
    key: "compact",
    label: "Compact mode",
  },
];


export const BAR_EXCLUDE_BY_CARD: Record<string, string[]> = {
  "Trades Overview": ["Win Rate (%)"],
  "Drawdown Stats": ["Drawdown Duration"],
};

