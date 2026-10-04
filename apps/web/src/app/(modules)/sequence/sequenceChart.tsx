"use client";

import { useEffect, useRef } from "react";
import {
  CandlestickData,
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  LineSeries,
  LineStyle,
  SeriesMarker,
  Time,
} from "lightweight-charts";

import { resolveTradeChartTheme, type TradeChartThemeMode } from "@/lib/utils/chart-theme.utils";

export type SequenceChartBar = {
  time: number;
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
};

export type SequenceChartSession = {
  reference_high: number | null;
  reference_low: number | null;
  projected_up_level: number | null;
  projected_down_level: number | null;
  up_touch_at: string | null;
  down_touch_at: string | null;
};

function unix(value: string | null) {
  if (!value) return null;
  const result = Math.floor(new Date(value).getTime() / 1000);
  return Number.isFinite(result) ? result : null;
}

export default function SequenceChart({ bars, session }: { bars: SequenceChartBar[]; session: SequenceChartSession }) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || bars.length === 0) return;
    const rect = container.getBoundingClientRect();
    const themeMode: TradeChartThemeMode = document.documentElement.dataset.theme === "light" ? "light" : "night";
    const colors = resolveTradeChartTheme(themeMode);
    const chart = createChart(container, {
      width: rect.width || 800,
      height: rect.height || 360,
      layout: { textColor: colors.text, background: { type: ColorType.Solid, color: colors.background } },
      grid: { vertLines: { visible: false }, horzLines: { visible: false } },
      timeScale: { timeVisible: true },
    });
    const candles = chart.addSeries(CandlestickSeries, colors.candles);
    candles.setData(bars.map((bar): CandlestickData => ({
      time: bar.time as Time,
      open: bar.open,
      high: bar.high,
      low: bar.low,
      close: bar.close,
    })));

    const lines: Array<[number | null, string, string, LineStyle]> = [
      [session.reference_high, "Reference high", "#64748b", LineStyle.Solid],
      [session.reference_low, "Reference low", "#64748b", LineStyle.Solid],
      [session.projected_up_level, "+1R projection", "#16a34a", LineStyle.Dashed],
      [session.projected_down_level, "−1R projection", "#dc2626", LineStyle.Dashed],
    ];
    lines.forEach(([price, title, color, lineStyle]) => {
      if (price == null) return;
      const series = chart.addSeries(LineSeries, {
        color,
        lineStyle,
        lineWidth: 1,
        crosshairMarkerVisible: false,
        priceLineVisible: false,
        lastValueVisible: true,
        title,
      });
      series.setData([
        { time: bars[0].time as Time, value: price },
        { time: bars[bars.length - 1].time as Time, value: price },
      ]);
    });

    const markers: SeriesMarker<Time>[] = [];
    const upTime = unix(session.up_touch_at);
    const downTime = unix(session.down_touch_at);
    if (upTime != null && bars.some((bar) => bar.time === upTime)) markers.push({ time: upTime as Time, position: "aboveBar", color: "#16a34a", shape: "arrowDown", text: "+1R hit" });
    if (downTime != null && bars.some((bar) => bar.time === downTime)) markers.push({ time: downTime as Time, position: "belowBar", color: "#dc2626", shape: "arrowUp", text: "−1R hit" });
    markers.sort((left, right) => Number(left.time) - Number(right.time));
    if (markers.length) createSeriesMarkers(candles, markers);
    chart.timeScale().fitContent();

    const resize = () => {
      if (!containerRef.current) return;
      const next = containerRef.current.getBoundingClientRect();
      chart.applyOptions({ width: next.width, height: next.height });
    };
    window.addEventListener("resize", resize);
    return () => { window.removeEventListener("resize", resize); chart.remove(); };
  }, [bars, session]);

  return <div ref={containerRef} style={{ width: "100%", height: "100%" }} />;
}
