"use client";

import React, { useRef, useEffect } from "react";
import {
  CandlestickData,
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  CrosshairMode,
  LineSeries,
  LineStyle,
  SeriesMarker,
  Time,
  TickMarkType,
} from "lightweight-charts";
import { apiUrl } from "@/lib/utils/api.utils";
import { resolveInstrumentIdentity } from "@/lib/utils/instrument-symbol.utils";
import {
  buildOhlcQuery,
  buildTradePricePoints,
  formatChartTick,
  formatUnixSeconds,
  normalizeOhlcBars,
} from "@/lib/utils/chart-time.utils";

export interface TradeProps {
  id: string | number;
  account: string;
  market?: string | null;
  ticker: string;
  symbol?: string | null;
  name?: string | null;
  logoUrl?: string | null;
  type: string;

  entryTime: Date;
  exitTime: Date;
  entryUnix: number; // unix seconds
  exitUnix: number; // unix seconds

  entryPrice: number;
  exitPrice: number;
  qty: number;
  grossPnl: number;
  fees: number;
  swap: number;
  netPnl: number;
  cumulativePnl: number;
}

export type TradesData = TradeProps[];

interface OhlcChartProps {
  trades: TradesData;
  symbol?: string | null;
  timeframe?: string;
}

function formatChartTime(time: Time): string {
  if (typeof time !== "number") return String(time);
  return formatUnixSeconds(time, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export default function GenericOhlcChart({
  trades,
  symbol,
  timeframe = "5m",
}: OhlcChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !trades?.length || !symbol) return;

    const trade = trades[0];
    const controller = new AbortController();
    let disposed = false;

    const rect = container.getBoundingClientRect();
    const width = rect.width || container.clientWidth || container.offsetWidth || 800;
    const height = rect.height || container.clientHeight || 400;

    const readThemeColors = () => {
      const rootStyles = getComputedStyle(document.documentElement);
      return {
        background: rootStyles.getPropertyValue("--surface-1").trim() || "#0d1724",
        text: rootStyles.getPropertyValue("--text-secondary").trim() || "#9ba8bf",
        grid: rootStyles.getPropertyValue("--chart-grid").trim() || "rgba(155, 168, 191, 0.18)",
      };
    };
    const themeColors = readThemeColors();

    const chart = createChart(container, {
      layout: {
        textColor: themeColors.text,
        background: { type: ColorType.Solid, color: themeColors.background },
      },
      localization: {
        timeFormatter: (time: Time) => formatChartTime(time),
      },
      width,
      height,
      grid: {
        vertLines: { visible: true, color: themeColors.grid },
        horzLines: { visible: true, color: themeColors.grid },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
      },
      timeScale: {
        timeVisible: true,
        tickMarkFormatter: (
          time: Time,
          tickMarkType: TickMarkType,
          locale: string,
        ) => typeof time === "number"
          ? formatChartTick(time, tickMarkType, locale)
          : String(time),
      },
    });

    const candlestickSeries = chart.addSeries(CandlestickSeries, {
      borderVisible: true,
      priceLineVisible: false,
      upColor: "#67b969",
      downColor: "#434651",
      wickUpColor: "#2a2e39",
      wickDownColor: "#2a2e39",
      borderColor: "#434651",
      priceLineColor: "#b2ebf2",
    });

    (async () => {
      const params = buildOhlcQuery(
        resolveInstrumentIdentity(symbol).chartSymbol,
        trade.entryUnix,
        trade.exitUnix,
        timeframe,
      );
      const res = await fetch(apiUrl(`/api/v1/ohlc?${params.toString()}`), {
        credentials: "include",
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const bars = normalizeOhlcBars(await res.json());
      if (disposed) return;

      const tvData: CandlestickData[] = bars.map((bar) => ({
        time: bar.time as Time,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
      }));
      candlestickSeries.setData(tvData);

      const overlays = trades.map((item) => buildTradePricePoints(
        item.entryUnix,
        item.exitUnix,
        item.entryPrice,
        item.exitPrice,
        bars,
        timeframe,
      ));

      const markers: SeriesMarker<Time>[] = overlays.flatMap((points): SeriesMarker<Time>[] => {
        if (!points) return [];
        return [
          {
            time: points.entry.time as Time,
            position: "atPriceMiddle",
            color: "#f68410",
            shape: "circle",
            text: "Entry",
            price: points.entry.value,
          },
          {
            time: points.exit.time as Time,
            position: "atPriceMiddle",
            color: "#f68410",
            shape: "square",
            text: "Exit",
            price: points.exit.value,
          },
        ];
      });
      markers.sort((left, right) => Number(left.time) - Number(right.time));
      createSeriesMarkers(candlestickSeries, markers);

      overlays.forEach((points) => {
        if (!points || points.entry.time === points.exit.time) return;
        const lineSeries = chart.addSeries(LineSeries, {
          color: "#3c3c3c",
          lineStyle: LineStyle.Dotted,
          lineWidth: 1,
          crosshairMarkerVisible: false,
          priceLineVisible: false,
          lastValueVisible: false,
        });
        lineSeries.setData([
          { time: points.entry.time as Time, value: points.entry.value },
          { time: points.exit.time as Time, value: points.exit.value },
        ]);
      });

      chart.timeScale().fitContent();
    })().catch((error: unknown) => {
      if (!controller.signal.aborted) {
        console.error("OHLC fetch error:", error);
      }
    });

    const handleResize = () => {
      if (!containerRef.current) return;
      const { width, height } = containerRef.current.getBoundingClientRect();
      chart.applyOptions({ width, height });
    };

    const applyTheme = () => {
      const colors = readThemeColors();
      chart.applyOptions({
        layout: {
          textColor: colors.text,
          background: { type: ColorType.Solid, color: colors.background },
        },
        grid: {
          vertLines: { visible: true, color: colors.grid },
          horzLines: { visible: true, color: colors.grid },
        },
      });
    };
    const themeObserver = new MutationObserver(applyTheme);
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    window.addEventListener("resize", handleResize);

    return () => {
      disposed = true;
      controller.abort();
      window.removeEventListener("resize", handleResize);
      themeObserver.disconnect();
      chart.remove();
    };
  }, [trades, symbol, timeframe]);

  if (!symbol) {
    return (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "grid",
          placeItems: "center",
        }}
      >
        Chart unavailable for this trade.
      </div>
    );
  }

  return <div ref={containerRef} style={{ width: "100%", height: "100%" }} />;
}
