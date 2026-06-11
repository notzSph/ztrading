import {
  FaBalanceScale,
  FaBuilding,
  FaChartLine,
  FaClock,
  FaExchangeAlt,
  FaFileAlt,
  FaHome,
  FaCog,
  FaSignal,
  FaUser,
  FaUsers,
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
    label: "Dashboard",
    href: "/dashboard",
    Icon: FaHome,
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
    label: "Daily",
    href: "/daily",
    Icon: FaFileAlt,
  },
  {
    label: "Sessions",
    href: "/sessions",
    Icon: FaClock,
  },
  {
    label: "Directional Bars",
    href: "/directional-bars",
    Icon: FaSignal,
  },
  {
    label: "Correlations",
    href: "/correlations",
    Icon: FaBalanceScale,
  },
  {
    label: "Organization",
    href: "/businesses",
    Icon: FaBuilding,
  },
  {
    label: "Users",
    href: "/users",
    Icon: FaUsers,
  },
  {
    label: "Profile",
    href: "/profile",
    Icon: FaUser,
  },
  {
    label: "Settings",
    href: "/settings",
    Icon: FaCog,
  },
];

export const COLUMN_OPTIONS: FilterOption[] = [
  { id: "All", label: "All" },
  { id: "account", label: "Account" },
  { id: "market", label: "Market" },
  { id: "ticker", label: "Ticker (Trade)" },
  { id: "symbol", label: "Symbol (Instrument)" },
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
