import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const readSource = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("Regime Explorer is authenticated and uses the exact explorer endpoint", async () => {
  const [page, explorer, models] = await Promise.all([
    readSource("../src/app/(modules)/regimes/page.tsx"),
    readSource("../src/app/(modules)/regimes/regimeExplorer.tsx"),
    readSource("../src/app/(modules)/models/models.tsx"),
  ]);

  assert.match(page, /getAuthUser\(\)/);
  assert.match(page, /redirect\("\/login"\)/);
  assert.match(models, /href: "\/regimes"/);
  assert.match(explorer, /`\$\{apiBase\}\/api\/v1\/ta\/regimes\/explorer`/);
  assert.match(explorer, /url\.searchParams\.set\("timestamp_semantics", "bar_open"\)/);
  assert.match(explorer, /credentials: "include"/);
});

test("Regime Explorer has stored-feed, aware time and bounded analysis controls", async () => {
  const explorer = await readSource("../src/app/(modules)/regimes/regimeExplorer.tsx");

  assert.match(explorer, /\/api\/v1\/ohlc\/available/);
  assert.match(explorer, /Display timezone/);
  assert.match(explorer, /Dates are submitted as UTC boundaries/);
  assert.match(explorer, /calibrationFraction >= 0\.2 && calibrationFraction <= 0\.8/);
  assert.match(explorer, /volatilityWindow >= 2 && volatilityWindow <= 252/);
  assert.match(explorer, /parsed\.length >= 1 && parsed\.length <= 8/);
  assert.match(explorer, /item >= 1 && item <= 252/);
});

test("Regime evidence includes required quality and descriptive sections without placeholders", async () => {
  const explorer = await readSource("../src/app/(modules)/regimes/regimeExplorer.tsx");

  assert.match(explorer, /Sample quality and exclusions/);
  assert.match(explorer, /Occupancy and dwell/);
  assert.match(explorer, /One-step transitions/);
  assert.match(explorer, /low_vol_range/);
  assert.match(explorer, /high_vol_trend/);
  assert.match(explorer, /conditional_forward_returns/);
  assert.match(explorer, /Conditional forward returns · descriptive, not predictive/);
  assert.match(explorer, /not forecasts or trading signals/);
  assert.doesNotMatch(explorer, /HMM|ARIMA/);
});
