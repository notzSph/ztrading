import assert from "node:assert/strict";
import test from "node:test";

import {
  DARK_TRADE_CANDLE_OPTIONS,
  LIGHT_TRADE_CANDLE_OPTIONS,
  resolveTradeChartTheme,
  TRADE_CHART_THEMES,
} from "../src/lib/utils/chart-theme.utils.ts";

test("light trade chart uses the exact requested opacity palette", () => {
  assert.deepEqual(resolveTradeChartTheme("light"), {
    background: "#eee0d5",
    text: "#131722",
    candles: LIGHT_TRADE_CANDLE_OPTIONS,
  });
  assert.deepEqual(LIGHT_TRADE_CANDLE_OPTIONS, {
    borderVisible: true,
    priceLineVisible: false,
    downColor: "rgba(99,99,99,0.91)",
    upColor: "rgba(255,225,202,0.81)",
    borderColor: "#434651",
    borderUpColor: "#434651",
    borderDownColor: "#434651",
    wickColor: "#2a2e39",
    wickUpColor: "#2a2e39",
    wickDownColor: "#2a2e39",
  });
});

test("night trade chart uses the exact requested palette", () => {
  assert.deepEqual(resolveTradeChartTheme("night"), {
    background: "#030208",
    text: "#ffe1ca",
    candles: DARK_TRADE_CANDLE_OPTIONS,
  });
  assert.deepEqual(DARK_TRADE_CANDLE_OPTIONS, {
    borderVisible: true,
    priceLineVisible: false,
    downColor: "rgba(99,99,99,0.91)",
    upColor: "#eee0d5",
    borderColor: "#787b86",
    borderUpColor: "#eee0d5",
    borderDownColor: "#787b86",
    wickColor: "#b2b5be",
    wickUpColor: "#b2b5be",
    wickDownColor: "#b2b5be",
  });
  assert.deepEqual(TRADE_CHART_THEMES.night, resolveTradeChartTheme("night"));
});
