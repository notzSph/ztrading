export type TradeChartThemeMode = "light" | "night";

const SHARED_CANDLE_OPTIONS = {
  borderVisible: true,
  priceLineVisible: false,
  downColor: "rgba(99,99,99,0.91)",
} as const;

export const LIGHT_TRADE_CANDLE_OPTIONS = {
  ...SHARED_CANDLE_OPTIONS,
  upColor: "rgba(255,225,202,0.81)",
  borderColor: "#434651",
  borderUpColor: "#434651",
  borderDownColor: "#434651",
  wickColor: "#2a2e39",
  wickUpColor: "#2a2e39",
  wickDownColor: "#2a2e39",
} as const;

export const DARK_TRADE_CANDLE_OPTIONS = {
  ...SHARED_CANDLE_OPTIONS,
  upColor: "#eee0d5",
  borderColor: "#787b86",
  borderUpColor: "#eee0d5",
  borderDownColor: "#787b86",
  wickColor: "#b2b5be",
  wickUpColor: "#b2b5be",
  wickDownColor: "#b2b5be",
} as const;

export const TRADE_CHART_THEMES = {
  light: {
    background: "#eee0d5",
    text: "#131722",
    candles: LIGHT_TRADE_CANDLE_OPTIONS,
  },
  night: {
    background: "#030208",
    text: "#ffe1ca",
    candles: DARK_TRADE_CANDLE_OPTIONS,
  },
} as const;

export function resolveTradeChartTheme(mode: TradeChartThemeMode) {
  return TRADE_CHART_THEMES[mode];
}
