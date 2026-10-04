import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { buildTradePnlSeries } from "../src/app/(modules)/performance/performanceChartData.ts";

const readSource = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("Returns derives real per-trade P&L from the supplied cumulative P&L curve", () => {
  assert.deepEqual(
    buildTradePnlSeries([
      { trade: 1, time: "2026-01-01T10:00:00Z", value: 25 },
      { trade: 2, time: "2026-01-01T11:00:00Z", value: 15 },
      { trade: 3, time: "2026-01-01T12:00:00Z", value: 42.5 },
    ]),
    [
      { idx: 1, time: "2026-01-01T10:00:00Z", value: 25 },
      { idx: 2, time: "2026-01-01T11:00:00Z", value: -10 },
      { idx: 3, time: "2026-01-01T12:00:00Z", value: 27.5 },
    ],
  );
});

test("Returns keeps absent or invalid source data explicit instead of fabricating a series", () => {
  assert.deepEqual(buildTradePnlSeries(undefined), []);
  assert.deepEqual(buildTradePnlSeries([]), []);
  assert.deepEqual(
    buildTradePnlSeries([{ trade: 1, time: "2026-01-01T10:00:00Z", value: Number.NaN }]),
    [],
  );
});

test("Returns renders its own chart area from the endpoint's actual cumulative net-P&L source", async () => {
  const [performance, stats, returnsSource, route] = await Promise.all([
    readSource("../src/app/(modules)/performance/performance.tsx"),
    readSource("../src/lib/ui/genericStats/genericStats.tsx"),
    readSource("../../api/app/libs/performance/returns.py"),
    readSource("../../api/app/api/v1/routes_performance.py"),
  ]);

  assert.match(returnsSource, /df\["cumulative_pnl"\]\s*=\s*df\["net_pnl"\]\.cumsum\(\)/);
  assert.match(route, /stats\["equity_curve"\]\s*=\s*get_equity_curve\(df_group, by, grp\)/);
  assert.match(performance, /title === "Returns"[\s\S]*?buildTradePnlSeries\(curve\)/);
  assert.match(stats, /aria-label="Per-trade P&L in native P&L units"/);
  assert.match(stats, /Per-trade P&amp;L is unavailable for this selection\./);
  assert.match(stats, /const isDataOnly = isDistributionStats;/);
  assert.match(stats, /tradePnlData\?\.length[\s\S]*?<GenericLineChart data=\{tradePnlData\}/);
});
