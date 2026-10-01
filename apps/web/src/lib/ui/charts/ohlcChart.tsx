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
} from "lightweight-charts";
import { apiUrl } from "@/lib/utils/api.utils";

// ---- Types ----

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

interface OhlcTvBar {
  time: number; // unix seconds from backend (/api/v1/ohlc)
  open: number;
  high: number;
  low: number;
  close: number;
}

interface OhlcChartProps {
  trades: TradesData; // usually [selectedTrade]
  symbol?: string | null;
  timeframe?: string; // default "5m"
}

/**
 * Floor a unix timestamp (seconds) to the bar open for a given timeframe.
 * Examples with timeframe "5m":
 *   10:02:45 -> 10:00:00
 *   10:04:59 -> 10:00:00
 *   10:07:01 -> 10:05:00
 */
function snapUnixToTimeframe(unixSec: number, timeframe: string): number {
  const match = timeframe.match(/^(\d+)([mhd])$/i);
  if (!match) return unixSec; // if malformed timeframe, don't change anything

  const value = parseInt(match[1], 10);
  const unit = match[2].toLowerCase();

  let secondsPerBar: number;
  if (unit === "m") {
    secondsPerBar = value * 60;
  } else if (unit === "h") {
    secondsPerBar = value * 60 * 60;
  } else if (unit === "d") {
    secondsPerBar = value * 24 * 60 * 60;
  } else {
    return unixSec;
  }

  return Math.floor(unixSec / secondsPerBar) * secondsPerBar;
}

export default function GenericOhlcChart({
  trades,
  symbol,
  timeframe = "5m",
}: OhlcChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (!trades || trades.length === 0) return;
    if (!symbol) return;

    // Use the first trade as window anchor
    const trade = trades[0];
    const entryUnixRaw = trade.entryUnix;
    const exitUnixRaw = trade.exitUnix;

    // Snap window edges to bar-opens
    const snappedEntryUnix = snapUnixToTimeframe(entryUnixRaw, timeframe);
    const snappedExitUnix = snapUnixToTimeframe(exitUnixRaw, timeframe);

    const rect = container.getBoundingClientRect();
    const width =
      rect.width || container.clientWidth || container.offsetWidth || 800;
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

    // ---- Chart init ----
    const chart = createChart(container, {
      layout: {
        textColor: themeColors.text,
        background: { type: ColorType.Solid, color: themeColors.background },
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
      },
    });

    // ---- Candlestick series from DB OHLC ----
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
      const params = new URLSearchParams({
        symbol,
        // use snapped window for the OHLC query as well
        entry_time: String(snappedEntryUnix),
        exit_time: String(snappedExitUnix),
        timeframe,
      });

      const res = await fetch(apiUrl(`/api/v1/ohlc?${params.toString()}`), {
        credentials: "include",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: OhlcTvBar[] = await res.json();

      const tvData: CandlestickData[] = data.map((bar) => ({
        time: bar.time as Time,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
      }));

      candlestickSeries.setData(tvData);
    })().catch((err) => console.error("OHLC fetch error:", err));

    // ---- Markers from trades (snapped to bar open) ----
    const markers: SeriesMarker<Time>[] = trades.flatMap((t) => {
      const snappedEntry = snapUnixToTimeframe(t.entryUnix, timeframe);
      const snappedExit = snapUnixToTimeframe(t.exitUnix, timeframe);

      return [
        {
          time: snappedEntry as Time,
          position: "belowBar",
          color: "#f68410",
          shape: "circle",
          text: "Entry",
          price: t.entryPrice,
        },
        {
          time: snappedExit as Time,
          position: "aboveBar",
          color: "#f68410",
          shape: "square",
          text: "Exit",
          price: t.exitPrice,
        },
      ];
    });

    createSeriesMarkers(candlestickSeries, markers);

    // ---- Position line(s) from trades (also snapped) ----
    trades.forEach((t) => {
      const snappedEntry = snapUnixToTimeframe(t.entryUnix, timeframe);
      const snappedExit = snapUnixToTimeframe(t.exitUnix, timeframe);

      if (snappedEntry !== snappedExit) {
        const lineSeries = chart.addSeries(LineSeries, {
          color: "#3c3c3c",
          lineStyle: LineStyle.Dotted,
          lineWidth: 1,
          crosshairMarkerVisible: false,
          priceLineVisible: false,
          lastValueVisible: false,
        });

        lineSeries.setData([
          { time: snappedEntry as Time, value: t.entryPrice },
          { time: snappedExit as Time, value: t.exitPrice },
        ]);
      }
    });

    chart.timeScale().fitContent();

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
