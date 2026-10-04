export type EquityCurvePoint = {
  trade: number;
  time: string;
  value: number;
};

export type TradePnlPoint = {
  idx: number;
  time: string;
  value: number;
};

/**
 * Recover the actual per-trade P&L values represented by the cumulative P&L
 * curve returned by the performance endpoint. Invalid curves stay empty so the
 * UI can show an explicit unavailable state instead of inventing points.
 */
export function buildTradePnlSeries(curve: EquityCurvePoint[] | undefined): TradePnlPoint[] {
  if (!Array.isArray(curve) || curve.length === 0) return [];

  let previousCumulativePnl = 0;
  const points: TradePnlPoint[] = [];

  for (const point of curve) {
    if (
      !Number.isFinite(point.trade) ||
      !Number.isFinite(point.value) ||
      typeof point.time !== "string"
    ) {
      return [];
    }

    points.push({
      idx: point.trade,
      time: point.time,
      value: point.value - previousCumulativePnl,
    });
    previousCumulativePnl = point.value;
  }

  return points;
}
