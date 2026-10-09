"use client";

import React from "react";
import styles from "./charts.module.scss";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";
import { ChartPoints, DataPoints } from "@/lib/utils/types.utils";
import { withZeroCrossings } from "@/lib/utils/functions.utils";
export interface ChartProps {
  data: DataPoints;
  xTickFormatter?: (index: number) => string;
  tooltipLabelFormatter?: (index: number) => string;
  compact?: boolean;
  className?: string;
  chartCanvasClassName?: string;
  responsiveMinHeight?: number;
  edgeToEdge?: boolean;
  filters?: Array<{
    label?: string;
    value: string;
    options: Array<{ value: string; label: string }>;
    onChange: (value: string) => void;
  }>;
}

export default function GenericLineChart({
  data,
  xTickFormatter,
  tooltipLabelFormatter,
  compact = false,
  className,
  chartCanvasClassName,
  responsiveMinHeight,
  edgeToEdge = false,
  filters,
}: ChartProps) {
  const chartClass = `${styles.chartWrapper} ${compact ? styles.compactChart : ""} ${className ?? ""} w-100 p-5`;

  const baseSeries = data.map((pt, i) => ({ x: i + 1, value: pt.value }));
  const extended = withZeroCrossings(baseSeries);

  // filter out any undefined entries
  const clean = extended.filter(
    (pt): pt is { x: number; value: number } => !!pt && typeof pt.x === "number"
  );

  const posSeries: ChartPoints = clean.map((pt) => ({
    x: pt.x,
    value: pt.value >= 0 ? pt.value : null,
  }));
  const negSeries: ChartPoints = clean.map((pt) => ({
    x: pt.x,
    value: pt.value <= 0 ? pt.value : null,
  }));
  // Sample labels from real trades only. Synthetic zero-crossing points may be fractional.
  const desired = 10;
  const step = Math.max(1, Math.floor(baseSeries.length / (desired - 1)));
  const ticks = baseSeries.filter((_, idx) => idx % step === 0).map((pt) => pt.x);
  const lastTradeIndex = baseSeries.at(-1)?.x;
  if (lastTradeIndex !== undefined && ticks.at(-1) !== lastTradeIndex) ticks.push(lastTradeIndex);

  return (
    <div className={chartClass}>
      {filters?.length ? (
        <div className={styles.chartFilterBar}>
          {filters.map((filter) => (
            <label key={filter.label} className={styles.chartFilter}>
              {filter.label && <span>{filter.label}</span>}
              <select value={filter.value} onChange={(event) => filter.onChange(event.target.value)}>
                {filter.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
          ))}
        </div>
      ) : null}
      <div className={`${styles.chartCanvas} ${chartCanvasClassName ?? ""}`}>
        <ResponsiveContainer width="100%" height="100%" minHeight={responsiveMinHeight ?? (compact ? 190 : 250)}>
        <LineChart
          data={extended}
          margin={edgeToEdge ? { top: 8, right: 8, bottom: 4, left: 6 } : { top: 8, right: 12, bottom: 4, left: 12 }}
        >
          <XAxis
            dataKey="x"
            type="number"
            domain={["dataMin", "dataMax"]}
            allowDecimals={false}
            allowDataOverflow={true}
            padding={{ left: 0, right: edgeToEdge ? 14 : 10 }}
            ticks={ticks}
            interval="preserveStartEnd"
            tick={{ fontSize: 12, fill: "var(--text-secondary)" }}
            tickFormatter={xTickFormatter}
          />
          <YAxis
            tickMargin={edgeToEdge ? 8 : 10}
            type="number"
            allowDecimals
            allowDataOverflow={false}
            padding={{ top: 20, bottom: 15 }}
            interval="preserveStartEnd"
            width={edgeToEdge ? 46 : 58}
            height={200}
            mirror={false}
            tick={{ fontSize: 12, fill: "var(--text-secondary)" }}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "var(--chart-tooltip)",
              border: "1px solid var(--panel-border-strong)",
              borderRadius: 8,
              color: "var(--text-primary)",
            }}
            formatter={(val: number) => val.toFixed(2)}
            labelFormatter={(x: number) =>
              tooltipLabelFormatter?.(x) ?? `Trade #${x}`
            }
          />
          <Line
            type="monotone"
            data={posSeries}
            dataKey="value"
            stroke="var(--color-profit)"
            dot={false}
            isAnimationActive={true}
          />
          <Line
            type="monotone"
            data={negSeries}
            dataKey="value"
            stroke="var(--color-loss)"
            dot={false}
            isAnimationActive={true}
          />
        </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
