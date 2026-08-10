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
  filters,
}: ChartProps) {
  const chartClass = `${styles.chartWrapper} w-100 p-5`;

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
  // inside your component, after you build `clean`:
  const totalPoints = clean.length;
  const desired = 10;
  const step = Math.max(1, Math.floor(totalPoints / (desired - 1)));
  const ticks = clean.filter((_, idx) => idx % step === 0).map((pt) => pt.x);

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
      <div className={styles.chartCanvas}>
        <ResponsiveContainer width="100%" height="100%" minHeight={250}>
        <LineChart
          data={extended}
          margin={{ top: 0, right: 5, bottom: 0, left: 5 }}
        >
          <XAxis
            dataKey="x"
            type="number"
            domain={["dataMin", "dataMax"]}
            allowDecimals={false}
            allowDataOverflow={true}
            padding={{ left: 0, right: 10 }}
            ticks={ticks}
            interval="preserveStartEnd"
            tick={{ fontSize: 12 }}
            tickFormatter={xTickFormatter}
          />
          <YAxis
            tickMargin={10}
            type="number"
            allowDecimals={false}
            allowDataOverflow={false}
            padding={{ top: 20, bottom: 15 }}
            interval="preserveStartEnd"
            width={40}
            height={200}
            mirror={false}
            tick={{ fontSize: 12 }}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#000",
              border: "1px solid #333",
              borderRadius: 8,
              color: "#fff",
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
            stroke="#00d4b8"
            dot={false}
            isAnimationActive={true}
          />
          <Line
            type="monotone"
            data={negSeries}
            dataKey="value"
            stroke="#ff00a3"
            dot={false}
            isAnimationActive={true}
          />
        </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
