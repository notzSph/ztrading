import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  boundedAsOf,
  buildModelJobPayload,
  DEFAULT_ARIMA_CONFIG,
  DEFAULT_HMM_CONFIG,
  DEFAULT_OUTCOME_PROBABILITY_CONFIG,
  HMM_BASE_FEATURES,
  HMM_PARTICIPATION_FEATURES,
  HMM_PRESETS,
  MODEL_FAMILIES,
  estimatedStateDimension,
  isForecastFamily,
  MAX_MODEL_QUERY_SLOTS,
  modelQuerySlotCount,
  resetArimaConfig,
} from "../src/app/(modules)/model-lab/modelLabContract.ts";

const readSource = (path) => readFile(new URL(path, import.meta.url), "utf8");
const payloadArgs = {
  symbol: "ES",
  timeframe: "1h",
  start: "2026-01-01T00:00:00.000Z",
  end: "2026-02-01T23:59:59.999Z",
  asOf: "2026-02-01T23:59:59.999Z",
  marketCalendar: "CMES",
  hmmConfig: { ...DEFAULT_HMM_CONFIG, seeds: [...DEFAULT_HMM_CONFIG.seeds] },
  outcomeProbabilityConfig: { ...DEFAULT_OUTCOME_PROBABILITY_CONFIG },
  arimaConfig: {
    ...DEFAULT_ARIMA_CONFIG,
    p: 4,
    d: 2,
    q: 2,
    seasonal_p: 1,
    seasonal_d: 1,
    seasonal_q: 2,
    seasonal_period: 12,
  },
};
const keys = (value) => Object.keys(value).sort();

const exactForecastKeys = [
  "d", "horizon", "max_origins", "p", "q", "seasonal_d", "seasonal_p",
  "seasonal_period", "seasonal_q", "target", "train_fraction",
].sort();

test("selector exposes every backend-supported family", () => {
  assert.deepEqual(MODEL_FAMILIES.map(({ id }) => id), ["outcome_probability", "ar", "ma", "arma", "arima", "sarima", "hmm"]);
  assert.equal(isForecastFamily("outcome_probability"), false);
});

test("family switches preserve shared evaluation controls and reset stale orders", () => {
  const stale = { ...payloadArgs.arimaConfig, horizon: 7, train_fraction: 0.8, max_origins: 20 };
  assert.deepEqual(resetArimaConfig("ar", stale), { p: 1, d: 0, q: 0, seasonal_p: 0, seasonal_d: 0, seasonal_q: 0, seasonal_period: 0, target: "log_return", horizon: 7, train_fraction: 0.8, max_origins: 20 });
  assert.deepEqual(resetArimaConfig("ma", stale), { p: 0, d: 0, q: 1, seasonal_p: 0, seasonal_d: 0, seasonal_q: 0, seasonal_period: 0, target: "log_return", horizon: 7, train_fraction: 0.8, max_origins: 20 });
  assert.deepEqual(resetArimaConfig("arma", stale), { p: 1, d: 0, q: 1, seasonal_p: 0, seasonal_d: 0, seasonal_q: 0, seasonal_period: 0, target: "log_return", horizon: 7, train_fraction: 0.8, max_origins: 20 });
  assert.deepEqual(resetArimaConfig("arima", stale), { p: 1, d: 1, q: 1, seasonal_p: 0, seasonal_d: 0, seasonal_q: 0, seasonal_period: 0, target: "log_close", horizon: 7, train_fraction: 0.8, max_origins: 20 });
  assert.deepEqual(resetArimaConfig("sarima", stale), { p: 1, d: 1, q: 1, seasonal_p: 1, seasonal_d: 0, seasonal_q: 0, seasonal_period: 12, target: "log_close", horizon: 7, train_fraction: 0.8, max_origins: 20 });
});

test("cutoffs and seasonal state dimension stay within backend safety bounds", () => {
  assert.equal(
    boundedAsOf("2026-10-03", "2026-10-03T17:00:00Z", new Date("2026-10-03T17:30:00Z")),
    "2026-10-03T17:00:00.000Z",
  );
  assert.equal(
    boundedAsOf("2026-10-02", "2026-10-03T17:00:00Z", new Date("2026-10-03T17:30:00Z")),
    "2026-10-02T23:59:59.999Z",
  );
  assert.equal(estimatedStateDimension({ ...DEFAULT_ARIMA_CONFIG, seasonal_p: 1, seasonal_period: 12 }), 13);
  assert.ok(estimatedStateDimension({ ...DEFAULT_ARIMA_CONFIG, seasonal_p: 1, seasonal_period: 252 }) > 128);
});

test("query-slot preflight mirrors the server wall-clock guard without trading-calendar estimates", () => {
  assert.equal(
    modelQuerySlotCount({
      start: "2026-01-01T00:00:00.000Z",
      end: "2026-01-02T23:59:59.999Z",
      asOf: "2026-01-02T12:00:00.000Z",
      timeframe: "5m",
    }),
    433,
  );
  assert.equal(
    modelQuerySlotCount({
      start: "2026-01-01T00:00:00.000Z",
      end: "2026-06-01T23:59:59.999Z",
      asOf: "2026-06-01T23:59:59.999Z",
      timeframe: "1m",
    }) > MAX_MODEL_QUERY_SLOTS,
    true,
  );
  assert.equal(modelQuerySlotCount({ start: "bad", end: "bad", asOf: "bad", timeframe: "5m" }), null);
});

test("AR-family payloads use direct model names, exact keys, structural zeros, and supported targets", () => {
  const expected = {
    ar: { model: "ar", p: 4, d: 0, q: 0, seasonal_p: 0, seasonal_d: 0, seasonal_q: 0, seasonal_period: 0, target: "log_return" },
    ma: { model: "ma", p: 0, d: 0, q: 2, seasonal_p: 0, seasonal_d: 0, seasonal_q: 0, seasonal_period: 0, target: "log_return" },
    arma: { model: "arma", p: 4, d: 0, q: 2, seasonal_p: 0, seasonal_d: 0, seasonal_q: 0, seasonal_period: 0, target: "log_return" },
    arima: { model: "arima", p: 4, d: 2, q: 2, seasonal_p: 0, seasonal_d: 0, seasonal_q: 0, seasonal_period: 0, target: "log_close" },
    sarima: { model: "sarima", p: 4, d: 2, q: 2, seasonal_p: 1, seasonal_d: 1, seasonal_q: 2, seasonal_period: 12, target: "log_close" },
  };
  for (const family of Object.keys(expected)) {
    const payload = buildModelJobPayload({ ...payloadArgs, family });
    assert.equal(payload.model, expected[family].model);
    assert.equal(payload.market_calendar, "CMES");
    assert.deepEqual(keys(payload.config), exactForecastKeys);
    for (const [key, value] of Object.entries(expected[family])) {
      if (key !== "model") assert.equal(payload.config[key], value, `${family}.${key}`);
    }
  }
});

test("outcome probability payload has exact bounded study keys", () => {
  const payload = buildModelJobPayload({ ...payloadArgs, family: "outcome_probability" });
  assert.equal(payload.model, "outcome_probability");
  assert.deepEqual(keys(payload.config), ["calibration_fraction", "horizon", "outer_folds", "seed", "sigma_window", "threshold_sigma"]);
  assert.deepEqual(payload.config, DEFAULT_OUTCOME_PROBABILITY_CONFIG);
});

test("HMM payload includes only the live preset schema and clones seeds", () => {
  const payload = buildModelJobPayload({ ...payloadArgs, family: "hmm" });
  assert.equal(payload.model, "hmm");
  assert.deepEqual(keys(payload.config), ["feature_preset", "max_iterations", "seeds", "states", "train_fraction", "volatility_window"]);
  assert.equal(payload.config.feature_preset, "base");
  payload.config.seeds.push(99);
  assert.deepEqual(DEFAULT_HMM_CONFIG.seeds, [11, 29, 47]);
});

test("HMM presets expose truthful availability, rationale, features, units, and warmup", () => {
  assert.deepEqual(HMM_PRESETS.map(({ id }) => id), ["base", "participation", "flow"]);
  assert.equal(HMM_PRESETS.find(({ id }) => id === "flow").selectable, false);
  assert.match(HMM_PRESETS.find(({ id }) => id === "participation").rationale, /Volume and OpenInterest/);
  assert.deepEqual(HMM_BASE_FEATURES.map(({ id }) => id), ["return", "realized_volatility", "range", "trend_efficiency"]);
  assert.deepEqual(HMM_PARTICIPATION_FEATURES.map(({ id }) => id), ["volume_log1p_change", "open_interest_log1p_change"]);
  for (const feature of [...HMM_BASE_FEATURES, ...HMM_PARTICIPATION_FEATURES]) {
    assert.ok(feature.definition && feature.unit && feature.warmup);
  }
});

test("dedicated model routes reuse the Model Lab lifecycle with locked scopes", async () => {
  const [legacyPage, source, models, hmmPage, arPage, predictionPage] = await Promise.all([
    readSource("../src/app/(modules)/model-lab/page.tsx"),
    readSource("../src/app/(modules)/model-lab/modelLab.tsx"),
    readSource("../src/app/(modules)/models/models.tsx"),
    readSource("../src/app/(modules)/models/hmm/page.tsx"),
    readSource("../src/app/(modules)/models/ar-family/page.tsx"),
    readSource("../src/app/(modules)/models/prediction/page.tsx"),
  ]);
  assert.match(legacyPage, /getAuthUser\(\)/);
  assert.match(legacyPage, /dedicatedModelHref/);
  assert.match(models, /\/models\/prediction/);
  assert.match(models, /\/models\/hmm/);
  assert.match(models, /\/models\/ar-family\?family=arima/);
  assert.match(hmmPage, /scope="hmm" initialFamily="hmm"/);
  assert.match(arPage, /scope="ar-family"/);
  assert.match(predictionPage, /scope="prediction" initialFamily="outcome_probability"/);
  assert.match(source, /scope === "ar-family"/);
  assert.match(source, /model-calendar/);
  assert.match(source, /never inferred from the symbol/i);
  assert.match(source, /wall-clock \{timeframe\} slots before market-calendar filtering/);
  assert.match(source, /input will not be reduced automatically/);
  assert.match(source, /!querySlotLimitExceeded/);
  for (const control of ["probability-horizon", "probability-sigma-window", "probability-threshold", "probability-folds", "probability-calibration", "sarima-p", "sarima-d", "sarima-q", "sarima-period", "hmm-preset", "arima-horizon", "arima-origins"]) assert.match(source, new RegExp(control));
  assert.match(source, /POLL_INTERVAL_MS = 2_000/);
  assert.match(source, /MAX_POLL_ATTEMPTS = 150/);
  assert.match(source, /method: "DELETE"/);
  for (const state of ["dependency_unavailable", "no_data", "cancelled", "missing", "timed_out"]) assert.match(source, new RegExp(state));
});

test("Model Lab uses wrapping chips and collapses long HMM reference material", async () => {
  const [source, styles] = await Promise.all([
    readSource("../src/app/(modules)/model-lab/modelLab.tsx"),
    readSource("../src/app/(modules)/model-lab/modelLab.module.scss"),
  ]);
  assert.match(source, /<details className=\{styles\.featureDisclosure\}>/);
  assert.match(source, /Feature contract and definitions/);
  assert.match(source, /aria-pressed=\{family === option\.id\}/);
  assert.match(styles, /\.modelTabs\s*\{[\s\S]*?display:\s*flex;[\s\S]*?flex-wrap:\s*wrap;/);
  assert.match(styles, /\.modelTab\s*\{[\s\S]*?width:\s*fit-content;[\s\S]*?border-radius:\s*var\.\$infiniteRadius;/);
  assert.match(styles, /\.controls\s*\{[\s\S]*?display:\s*flex;[\s\S]*?flex-wrap:\s*wrap;/);
  assert.match(styles, /\.field select\s*\{[\s\S]*?border-radius:\s*var\.\$infiniteRadius;/);
  assert.match(styles, /\.field:has\(input\[type="number"\]\) input\s*\{[\s\S]*?width:\s*6\.75rem;/);
});

test("results expose probability comparison, calibration, intervals and diagnostics without fake charts", async () => {
  const source = await readSource("../src/app/(modules)/model-lab/modelLab.tsx");
  for (const diagnostic of ["probabilityComparison", "probabilityFolds", "logisticReliability", "boostingReliability", "Common test predictions", "attempts", "seed_partition_stability", "train_scaler", "held_out_state_diagnostics", "deterministic_benchmark", "residual_diagnostics", "Convergence", "Forecast and intervals"]) assert.match(source, new RegExp(diagnostic));
  assert.match(source, /flow stays unavailable/i);
  assert.match(source, /fail validation instead of being filled or synthesized/i);
  assert.match(source, /hard data boundary/i);
  assert.match(source, /retained in the application database for one hour/i);
  assert.match(source, /Queued jobs resume at API startup/i);
  assert.match(source, /interrupted running lease becomes recoverable after its timeout/i);
  assert.doesNotMatch(source, /lightweight-charts|recharts|<svg|<canvas|bull|bear/i);
});
