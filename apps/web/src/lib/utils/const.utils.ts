import {
  FaBuilding,
  FaChartLine,
  FaCubes,
  FaDatabase,
  FaExchangeAlt,
  FaHome,
  FaCog,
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
  chartType: "line" | "bar" | "gauge" | "radial" | "risk";
};

export const METRIC_CATEGORIES: MetricCategory[] = [
  {
    title: "Trades Overview",
    keys: ["Won Trades", "Lost Trades", "Total Trades", "Win Rate (%)"],
    chartType: "bar",
  },
  {
    title: "P&L Stats",
    keys: ["Gross PnL", "Fees", "Net PnL", "Swap"],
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
    title: "Returns",
    keys: ["Avg Win", "Max Win", "Avg Loss", "Max Loss"],
    chartType: "bar",
  },
  {
    title: "Drawdown Stats",
    keys: [
      "Average Drawdown",
      "Average Drawdown Duration",
      "Max Drawdown",
      "Drawdown Duration",
    ],
    chartType: "gauge",
  },
  {
    title: "Equity Growth",
    keys: [
      "Average Run-up",
      "Profit Factor",
      "Max Run-up",
      "Expectancy",
    ],
    chartType: "gauge",
  },
  {
    title: "Risk Metrics",
    keys: ["Sortino Ratio", "Sharpe Ratio", "Ulcer Index", "Recovery Factor"],
    chartType: "risk",
  },
  {
    title: "Distribution Stats",
    keys: ["Mean", "Std", "Median", "skewness"],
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

export const METRIC_LABELS: Record<string, string> = {
  skewness: "Skewness",
  "Average Drawdown": "Avg. Drawdown",
  "Average Drawdown Duration": "Avg. DD Duration",
  "Drawdown Duration": "Max DD Duration",
  "Average Run-up": "Avg. Run-up",
  "Average Run-up Duration": "Avg. RU Duration",
  "Max Run-up Duration": "Max RU Duration",
  "Sortino Ratio": "Sortino",
  "Sharpe Ratio": "Sharpe",
  "Recovery Factor": "Rec. Factor",
};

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
    label: "Datafeed",
    href: "/datafeed",
    Icon: FaDatabase,
  },
  {
    label: "Models",
    href: "/models",
    Icon: FaCubes,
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
];


export const BAR_EXCLUDE_BY_CARD: Record<string, string[]> = {
  "Trades Overview": ["Win Rate (%)"],
  "Drawdown Stats": ["Drawdown Duration"],
};
