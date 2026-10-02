export type ApiInstant = {
  date: Date;
  unixSeconds: number;
};

export type OhlcBar = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
};

export type PricePoint = {
  time: number;
  value: number;
};

const EXPLICIT_TIMEZONE = /(?:Z|[+-]\d{2}:\d{2})$/i;

export function parseApiInstant(value: string, fieldName = "timestamp"): ApiInstant {
  if (typeof value !== "string" || !EXPLICIT_TIMEZONE.test(value)) {
    throw new Error(`${fieldName} must be an ISO timestamp with Z or an explicit offset`);
  }

  const milliseconds = Date.parse(value);
  if (!Number.isFinite(milliseconds)) {
    throw new Error(`${fieldName} is not a valid timestamp`);
  }

  return {
    date: new Date(milliseconds),
    unixSeconds: Math.floor(milliseconds / 1000),
  };
}

function finiteNumber(value: unknown, fieldName: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`${fieldName} must be a finite number`);
  }
  return value;
}

/**
 * Validate the API contract and produce the strictly ascending, unique Unix
 * second series required by lightweight-charts. The final duplicate wins.
 */
export function normalizeOhlcBars(values: unknown): OhlcBar[] {
  if (!Array.isArray(values)) {
    throw new Error("OHLC response must be an array");
  }

  const byTime = new Map<number, OhlcBar>();
  values.forEach((value, index) => {
    if (value === null || typeof value !== "object") {
      throw new Error(`OHLC bar ${index} must be an object`);
    }
    const source = value as Record<string, unknown>;
    const time = finiteNumber(source.time, `OHLC bar ${index} time`);
    if (!Number.isInteger(time) || Math.abs(time) >= 100_000_000_000) {
      throw new Error(`OHLC bar ${index} time must be Unix seconds`);
    }

    byTime.set(time, {
      time,
      open: finiteNumber(source.open, `OHLC bar ${index} open`),
      high: finiteNumber(source.high, `OHLC bar ${index} high`),
      low: finiteNumber(source.low, `OHLC bar ${index} low`),
      close: finiteNumber(source.close, `OHLC bar ${index} close`),
    });
  });

  return [...byTime.values()].sort((left, right) => left.time - right.time);
}

export function timeframeSeconds(timeframe: string): number | null {
  const match = timeframe.match(/^([1-9]\d*)([mhd])$/i);
  if (!match) return null;

  const amount = Number(match[1]);
  const multiplier = match[2].toLowerCase() === "m"
    ? 60
    : match[2].toLowerCase() === "h"
      ? 60 * 60
      : 24 * 60 * 60;
  const seconds = amount * multiplier;
  return Number.isSafeInteger(seconds) ? seconds : null;
}

/** Align an instant to an existing containing bar, never to a fabricated time. */
export function alignInstantToBar(
  unixSeconds: number,
  bars: readonly OhlcBar[],
  timeframe: string,
): number | null {
  if (!Number.isFinite(unixSeconds) || !Number.isInteger(unixSeconds)) return null;
  const duration = timeframeSeconds(timeframe);
  if (duration === null || bars.length === 0) return null;

  let low = 0;
  let high = bars.length - 1;
  let candidate = -1;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    if (bars[middle].time <= unixSeconds) {
      candidate = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }

  if (candidate < 0) return null;
  const barTime = bars[candidate].time;
  return unixSeconds < barTime + duration ? barTime : null;
}

export function buildTradePricePoints(
  entryUnix: number,
  exitUnix: number,
  entryPrice: number,
  exitPrice: number,
  bars: readonly OhlcBar[],
  timeframe: string,
): { entry: PricePoint; exit: PricePoint } | null {
  if (exitUnix < entryUnix) return null;
  const entryTime = alignInstantToBar(entryUnix, bars, timeframe);
  const exitTime = alignInstantToBar(exitUnix, bars, timeframe);
  if (
    entryTime === null
    || exitTime === null
    || !Number.isFinite(entryPrice)
    || !Number.isFinite(exitPrice)
  ) {
    return null;
  }

  return {
    entry: { time: entryTime, value: entryPrice },
    exit: { time: exitTime, value: exitPrice },
  };
}

export function buildOhlcQuery(
  symbol: string,
  entryUnix: number,
  exitUnix: number,
  timeframe: string,
): URLSearchParams {
  if (!symbol || !Number.isInteger(entryUnix) || !Number.isInteger(exitUnix)) {
    throw new Error("OHLC query requires a symbol and Unix-second trade bounds");
  }
  if (exitUnix < entryUnix) {
    throw new Error("OHLC query exit must not be before entry");
  }
  return new URLSearchParams({
    symbol,
    entry_time: String(entryUnix),
    exit_time: String(exitUnix),
    timeframe,
  });
}

export function formatUnixSeconds(
  unixSeconds: number,
  options: Intl.DateTimeFormatOptions,
  timeZone?: string,
  locale?: string,
): string {
  return new Intl.DateTimeFormat(locale, { ...options, timeZone }).format(
    new Date(unixSeconds * 1000),
  );
}

/**
 * Format a lightweight-charts tick in the browser timezone while preserving
 * the chart-provided year/month/day/time context.
 */
export function formatChartTick(
  unixSeconds: number,
  tickMarkType: number,
  locale?: string,
): string {
  const options: Intl.DateTimeFormatOptions = tickMarkType === 0
    ? { year: "numeric" }
    : tickMarkType === 1
      ? { month: "short" }
      : tickMarkType === 2
        ? { day: "2-digit" }
        : tickMarkType === 4
          ? { hour: "2-digit", minute: "2-digit", second: "2-digit" }
          : { hour: "2-digit", minute: "2-digit" };
  return formatUnixSeconds(unixSeconds, options, undefined, locale);
}
