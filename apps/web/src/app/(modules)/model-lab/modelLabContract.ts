export type ModelFamily = "ar" | "ma" | "arma" | "arima" | "sarima" | "hmm" | "outcome_probability";
export type ForecastFamily = Exclude<ModelFamily, "hmm" | "outcome_probability">;
export type HmmFeaturePreset = "base" | "participation" | "flow";

export const MARKET_CALENDARS = ["unknown", "24/7", "XNYS", "CMES"] as const;
export type MarketCalendar = (typeof MARKET_CALENDARS)[number];

export function isMarketCalendar(value: string): value is MarketCalendar {
  return MARKET_CALENDARS.some((calendar) => calendar === value);
}

export type HmmConfig = {
  states: number;
  train_fraction: number;
  volatility_window: number;
  feature_preset: HmmFeaturePreset;
  seeds: number[];
  max_iterations: number;
};

export type ArimaConfig = {
  p: number;
  d: number;
  q: number;
  seasonal_p: number;
  seasonal_d: number;
  seasonal_q: number;
  seasonal_period: number;
  target: "log_return" | "log_close";
  horizon: number;
  train_fraction: number;
  max_origins: number;
};

export type OutcomeProbabilityConfig = {
  horizon: number;
  sigma_window: number;
  threshold_sigma: number;
  outer_folds: number;
  calibration_fraction: number;
  seed: number;
};

export type ModelJobPayload = {
  model: ModelFamily;
  symbol: string;
  timeframe: string;
  start: string;
  end: string;
  as_of: string;
  timestamp_semantics: "bar_open";
  market_calendar: MarketCalendar;
  config: HmmConfig | ArimaConfig | OutcomeProbabilityConfig;
};

export const MAX_MODEL_QUERY_SLOTS = 50_000;

export const MODEL_FAMILIES: ReadonlyArray<{ id: ModelFamily; label: string }> = [
  { id: "outcome_probability", label: "Probability" },
  { id: "ar", label: "AR" },
  { id: "ma", label: "MA" },
  { id: "arma", label: "ARMA" },
  { id: "arima", label: "ARIMA" },
  { id: "sarima", label: "SARIMA" },
  { id: "hmm", label: "HMM" },
];

export const DEFAULT_HMM_CONFIG: HmmConfig = {
  states: 3,
  train_fraction: 0.7,
  volatility_window: 20,
  feature_preset: "base",
  seeds: [11, 29, 47],
  max_iterations: 150,
};

export const DEFAULT_OUTCOME_PROBABILITY_CONFIG: OutcomeProbabilityConfig = {
  horizon: 6,
  sigma_window: 48,
  threshold_sigma: 0.5,
  outer_folds: 3,
  calibration_fraction: 0.2,
  seed: 42,
};

const FAMILY_CONFIGS: Record<ForecastFamily, Pick<ArimaConfig,
  "p" | "d" | "q" | "seasonal_p" | "seasonal_d" | "seasonal_q" | "seasonal_period" | "target"
>> = {
  ar: { p: 1, d: 0, q: 0, seasonal_p: 0, seasonal_d: 0, seasonal_q: 0, seasonal_period: 0, target: "log_return" },
  ma: { p: 0, d: 0, q: 1, seasonal_p: 0, seasonal_d: 0, seasonal_q: 0, seasonal_period: 0, target: "log_return" },
  arma: { p: 1, d: 0, q: 1, seasonal_p: 0, seasonal_d: 0, seasonal_q: 0, seasonal_period: 0, target: "log_return" },
  arima: { p: 1, d: 1, q: 1, seasonal_p: 0, seasonal_d: 0, seasonal_q: 0, seasonal_period: 0, target: "log_close" },
  sarima: { p: 1, d: 1, q: 1, seasonal_p: 1, seasonal_d: 0, seasonal_q: 0, seasonal_period: 12, target: "log_close" },
};

export const DEFAULT_ARIMA_CONFIG: ArimaConfig = {
  ...FAMILY_CONFIGS.arima,
  horizon: 5,
  train_fraction: 0.7,
  max_origins: 40,
};

export const HMM_BASE_FEATURES = [
  { id: "return", definition: "log(Close[t-1] / Close[t-2])", unit: "log return", warmup: "2 bars" },
  { id: "realized_volatility", definition: "Population standard deviation of prior one-bar log returns", unit: "log return per bar", warmup: "window + 1 bars" },
  { id: "range", definition: "(High[t-1] - Low[t-1]) / Close[t-1]", unit: "fraction of prior close", warmup: "1 bar" },
  { id: "trend_efficiency", definition: "Absolute sum of prior returns / sum of their absolute values", unit: "ratio [0,1]", warmup: "window + 1 bars" },
] as const;

export const HMM_PARTICIPATION_FEATURES = [
  { id: "volume_log1p_change", definition: "log(1 + Volume[t-1]) - log(1 + Volume[t-2])", unit: "log1p change in source volume units", warmup: "2 bars" },
  { id: "open_interest_log1p_change", definition: "log(1 + OpenInterest[t-1]) - log(1 + OpenInterest[t-2])", unit: "log1p change in source open-interest units", warmup: "2 bars" },
] as const;

export const HMM_PRESETS: ReadonlyArray<{
  id: HmmFeaturePreset;
  label: string;
  availability: string;
  rationale: string;
  selectable: boolean;
}> = [
  { id: "base", label: "OHLC base", availability: "Available", rationale: "Uses only completed OHLC bars.", selectable: true },
  { id: "participation", label: "Participation", availability: "Validated on run", rationale: "Requires complete finite non-negative stored Volume and OpenInterest coverage.", selectable: true },
  { id: "flow", label: "Order flow", availability: "Unavailable", rationale: "Stored delta OHLC lacks units and per-bar, cumulative, or session-reset semantics.", selectable: false },
];

export function isForecastFamily(family: ModelFamily): family is ForecastFamily {
  return family !== "hmm" && family !== "outcome_probability";
}

export function estimatedStateDimension(config: ArimaConfig): number {
  return Math.max(
    config.p + config.seasonal_p * config.seasonal_period,
    config.q + config.seasonal_q * config.seasonal_period + 1,
    config.d + config.seasonal_d * config.seasonal_period,
  );
}

export function timeframeMilliseconds(timeframe: string): number | null {
  const match = /^([1-9][0-9]{0,5})([smhdw])$/.exec(timeframe);
  if (!match) return null;

  const amount = Number(match[1]);
  const unitMilliseconds = {
    s: 1_000,
    m: 60_000,
    h: 3_600_000,
    d: 86_400_000,
    w: 604_800_000,
  }[match[2] as "s" | "m" | "h" | "d" | "w"];
  const delta = amount * unitMilliseconds;
  return delta <= 604_800_000 ? delta : null;
}

/** Mirrors the API's pre-query wall-clock slot guard exactly. */
export function modelQuerySlotCount(args: {
  start: string;
  end: string;
  asOf: string;
  timeframe: string;
}): number | null {
  const start = Date.parse(args.start);
  const end = Date.parse(args.end);
  const asOf = Date.parse(args.asOf);
  const delta = timeframeMilliseconds(args.timeframe);
  if (![start, end, asOf].every(Number.isFinite) || delta === null) return null;

  const queryEnd = Math.min(end, asOf);
  if (queryEnd < start) return null;
  return Math.trunc((queryEnd - start) / delta) + 1;
}

export function boundedAsOf(date: string, latestStoredBar: string, now = new Date()): string {
  const endOfSelectedDay = Date.parse(`${date}T23:59:59.999Z`);
  const latest = Date.parse(latestStoredBar);
  const candidates = [endOfSelectedDay, latest, now.getTime()].filter(Number.isFinite);
  if (!candidates.length) throw new Error("Unable to resolve a safe as-of cutoff");
  return new Date(Math.min(...candidates)).toISOString();
}

export function resetArimaConfig(
  family: ForecastFamily,
  current: ArimaConfig = DEFAULT_ARIMA_CONFIG,
): ArimaConfig {
  return {
    ...FAMILY_CONFIGS[family],
    horizon: current.horizon,
    train_fraction: current.train_fraction,
    max_origins: current.max_origins,
  };
}

export function buildModelJobPayload(args: {
  family: ModelFamily;
  symbol: string;
  timeframe: string;
  start: string;
  end: string;
  asOf: string;
  marketCalendar: MarketCalendar;
  hmmConfig: HmmConfig;
  arimaConfig: ArimaConfig;
  outcomeProbabilityConfig: OutcomeProbabilityConfig;
}): ModelJobPayload {
  const shared = {
    model: args.family,
    symbol: args.symbol,
    timeframe: args.timeframe,
    start: args.start,
    end: args.end,
    as_of: args.asOf,
    timestamp_semantics: "bar_open" as const,
    market_calendar: args.marketCalendar,
  };

  if (args.family === "hmm") {
    const { states, train_fraction, volatility_window, feature_preset, seeds, max_iterations } = args.hmmConfig;
    return {
      ...shared,
      config: { states, train_fraction, volatility_window, feature_preset, seeds: [...seeds], max_iterations },
    };
  }

  if (args.family === "outcome_probability") {
    const { horizon, sigma_window, threshold_sigma, outer_folds, calibration_fraction, seed } = args.outcomeProbabilityConfig;
    return { ...shared, config: { horizon, sigma_window, threshold_sigma, outer_folds, calibration_fraction, seed } };
  }

  const normalized = resetArimaConfig(args.family, args.arimaConfig);
  const editable = args.arimaConfig;
  const config: ArimaConfig = {
    ...normalized,
    p: args.family === "ma" ? 0 : editable.p,
    d: args.family === "arima" || args.family === "sarima" ? editable.d : 0,
    q: args.family === "ar" ? 0 : editable.q,
    seasonal_p: args.family === "sarima" ? editable.seasonal_p : 0,
    seasonal_d: args.family === "sarima" ? editable.seasonal_d : 0,
    seasonal_q: args.family === "sarima" ? editable.seasonal_q : 0,
    seasonal_period: args.family === "sarima" ? editable.seasonal_period : 0,
    target: args.family === "ar" || args.family === "ma" || args.family === "arma" ? "log_return" : "log_close",
  };
  return { ...shared, config };
}
