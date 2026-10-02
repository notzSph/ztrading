export const MICRO_FUTURES_UNDERLYINGS = {
  M2K: "RTY",
  MES: "ES",
  MNQ: "NQ",
  MYM: "YM",
} as const;

export type SupportedMicroFutureRoot = keyof typeof MICRO_FUTURES_UNDERLYINGS;

const FUTURES_MONTH_CODES = "FGHJKMNQUVXZ";
const MICRO_ROOTS = (Object.keys(MICRO_FUTURES_UNDERLYINGS) as SupportedMicroFutureRoot[])
  .sort((left, right) => right.length - left.length);
const EXCHANGE_QUALIFIER = /^[A-Z0-9_-]+$/;

/**
 * Resolve supported micro-index futures to the compatible continuous mini feed.
 *
 * Accepted identifiers are an optional slash, a supported root, and either no
 * suffix, a futures month plus a 1-, 2-, or 4-digit year, or TradingView's
 * continuous suffix (for example `1!`). Exchange prefixes (`CME_MINI:`) and
 * suffixes (`.CME`) are accepted. Everything else is returned trimmed but
 * otherwise unchanged so ordinary and unknown tickers are never guessed.
 */
function resolveSupportedUnderlying(symbol: string | null | undefined): string {
  const fallback = (symbol ?? "").trim();
  if (!fallback) return fallback;

  const normalized = fallback.toUpperCase();
  const prefixSeparator = normalized.indexOf(":");
  let candidate = normalized;

  if (prefixSeparator >= 0) {
    const exchange = normalized.slice(0, prefixSeparator);
    if (!EXCHANGE_QUALIFIER.test(exchange)) return fallback;
    candidate = normalized.slice(prefixSeparator + 1);
  }

  const suffixSeparator = candidate.indexOf(".");
  if (suffixSeparator >= 0) {
    const exchange = candidate.slice(suffixSeparator + 1);
    if (!EXCHANGE_QUALIFIER.test(exchange)) return fallback;
    candidate = candidate.slice(0, suffixSeparator);
  }

  candidate = candidate.startsWith("/") ? candidate.slice(1) : candidate;

  for (const root of MICRO_ROOTS) {
    if (!candidate.startsWith(root)) continue;

    const suffix = candidate.slice(root.length);
    const isContract = new RegExp(`^[${FUTURES_MONTH_CODES}](?:\\d{1}|\\d{2}|\\d{4})$`).test(suffix);
    const isContinuous = /^(?:[1-9]\d*)?!$/.test(suffix);
    if (suffix === "" || isContract || isContinuous) {
      return MICRO_FUTURES_UNDERLYINGS[root];
    }
  }

  return fallback;
}

export function resolveInstrumentIdentity(symbol: string | null | undefined): {
  chartSymbol: string;
  logoSymbol: string;
} {
  const canonicalSymbol = resolveSupportedUnderlying(symbol);
  return {
    chartSymbol: canonicalSymbol,
    logoSymbol: canonicalSymbol,
  };
}
