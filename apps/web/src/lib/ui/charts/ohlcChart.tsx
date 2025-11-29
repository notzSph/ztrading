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




// Convert entryTime && exitTime to Unix
export interface TradeProps {
  id: string | number;
  account: string;
  market: string;
  ticker: string;
  type: string;
  entryTime: Time;
  exitTime: Time;
  entryPrice: number;
  exitPrice: number;
  qty: number;
  grossPnl: number;
  fees: number;
  swap: number;
  netPnl: number;
  cumulativePnl: number;
}

interface OhlcProps {
  time: number
  ;
  open: number;
  high: number;
  low: number;
  close: number;
}

export type TradesData = TradeProps[]
type OhlcData = any;

interface OhlcChartProps {
  trades: TradesData;
  ticker?: string;
  start?: string;
  end?: string;
}

export default function GenericOhlcChart({trades, ticker, start, end}: OhlcChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Initialize chart
    const chartOptions = {
      layout: {
        textColor: "#555",
        background: { type: ColorType.Solid, color: "#eee0d5" },
        attributionLogo: false,
        
    },
    width: container.clientWidth,
    height: container.clientHeight,
    grid: {
        vertLines: {
            visible: false
        },
        horzLines: {
            visible: false
        },
    },
    crosshair: {
        mode: CrosshairMode.Normal
    },
    timeScale: {
        timeVisible: true,
    } 
};
const chart = createChart(container, chartOptions);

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
      const res = await fetch(`http://localhost:8050/api/ohlc?ticker=${ticker}&entry_time=${start}&exit_time=${end}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: OhlcData = await res.json();
      candlestickSeries.setData(data);
    })();




        // Plot entry (circle) and exit (square) markers
        const markers = trades.flatMap(trade => [
          {
              time: trade.entryTime,
              position: 'belowBar' as const,
              color: '#f68410',
              shape: 'circle' as const,
              text: 'Entry',
              price: trade.exitPrice,
          },
          {
              time: trade.exitTime,
              position: 'aboveBar' as const,
              color: '#f68410',
              shape: 'square' as const,
              text: 'Exit',
              price: trade.entryPrice,
          },
      ]);
      createSeriesMarkers(candlestickSeries, markers as SeriesMarker<Time>[]);

      trades.forEach(trade => {
        const lineSeries = chart.addSeries(LineSeries, {
          color: '#3c3c3c',
          lineStyle: LineStyle.Dotted,   // ← dotted
          lineWidth: 1,
          crosshairMarkerVisible: false, // no extra dot on hover
          priceLineVisible: false, // no extra dot on hover
          lastValueVisible: false, // no extra dot on hover
        });
        lineSeries.setData([
          { time: trade.entryTime, value: trade.entryPrice },
          { time: trade.exitTime,  value: trade.exitPrice },
        ]);
      });

    // Fit content
    chart.timeScale().fitContent();

    // Handle resize
    const handleResize = () => {
      if (chart && containerRef.current) {
        chart.applyOptions({
          width: containerRef.current.clientWidth,
        });
      }
    };
    window.addEventListener("resize", handleResize);

    // Cleanup
    return () => {
      window.removeEventListener("resize", handleResize);
      chart?.remove();
    };
  }, []);

  

  return <div ref={containerRef} style={{ width: "100%", height: "100%" }} />;
}
