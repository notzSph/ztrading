import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
} from "recharts";
import styles from "./charts.module.scss";

export type GenericBarChartOrientation = "vertical" | "horizontal";

export interface GenericBarChartDatum {
  name: string;
  value: number;
  color?: string;
  displayValue?: number;
  axisLabel?: string;
  tooltipLabel?: string;
}

export interface GenericBarChartProps {
  data: GenericBarChartDatum[];
  orientation?: GenericBarChartOrientation;
  onBarClick?: (datum: GenericBarChartDatum, index: number) => void;
  valueFormatter?: (value: number) => string;
  yAxisWidth?: number;
  compact?: boolean;
  seriesLabel?: string;
}

const axisNumberFormatter = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

function formatAxisValue(value: number) {
  return axisNumberFormatter.format(value);
}

export default function GenericBarChart({
  data,
  onBarClick,
  orientation = "vertical",
  valueFormatter,
  yAxisWidth = 72,
  compact = false,
  seriesLabel,
}: GenericBarChartProps) {
  const isHorizontal = orientation === "horizontal";
  const formatTooltipValue = (value: number) =>
    valueFormatter ? valueFormatter(value) : value.toFixed(0);
  const valueMin = Math.min(...data.map((entry) => entry.value), 0);
  const valueMax = Math.max(...data.map((entry) => entry.value), 0);
  const valuePadding = Math.max((valueMax - valueMin) * 0.08, 1);
  const valueDomain: [number, number] = [
    valueMin - valuePadding,
    valueMax + valuePadding,
  ];

  if (!isHorizontal) {
    return (
      <div className={`${styles.chartWrapper} ${compact ? styles.compactChart : ""} w-100 h-100 flex-center-all p-5`}>
        <ResponsiveContainer
          width="100%"
          height="100%"
          minWidth={compact ? 0 : 300}
          minHeight={compact ? 190 : 250}
        >
          <BarChart
            data={data}
            barSize={25}
            margin={{ top: 8, right: 8, bottom: 8, left: 8 }}
          >
            <XAxis
              dataKey="name"
              tick={{ fontSize: 12, fill: "var(--text-secondary)" }}
              tickFormatter={(value: string, index: number) => data[index]?.axisLabel ?? value}
            />
            <YAxis
              width={58}
              domain={valueDomain}
              tick={{ fontSize: 12, fill: "var(--text-secondary)" }}
              tickFormatter={formatAxisValue}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "var(--chart-tooltip)",
                border: "1px solid var(--panel-border-strong)",
                borderRadius: 8,
                color: "var(--text-primary)",
              }}
              labelStyle={{ color: "var(--text-primary)" }}
              itemStyle={{ color: "var(--text-primary)" }}
              labelFormatter={(
                label: string,
                payload: Array<{ payload?: GenericBarChartDatum }>,
              ) => payload[0]?.payload?.tooltipLabel ?? label}
              formatter={(val: number) => formatTooltipValue(val)}
              cursor={false}
            />
            <Bar dataKey="value" name={seriesLabel} radius={[10, 10, 0, 0]}>
              {data.map((entry, idx) => (
                <Cell
                  key={`cell-${idx}`}
                  className={onBarClick ? styles.clickableBar : undefined}
                  cursor={onBarClick ? "pointer" : undefined}
                  fill={entry.color}
                  onClick={onBarClick ? () => onBarClick(entry, idx) : undefined}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  return (
    <div className={`${styles.chartWrapper} ${compact ? styles.compactChart : ""} w-100 h-100 flex-center-all p-5`}>
      <ResponsiveContainer
        width="100%"
        height="100%"
        minWidth={compact ? 0 : 300}
        minHeight={compact ? 190 : 250}
      >
        <BarChart
          data={data}
          layout="vertical"
          barSize={18}
          margin={{ top: 0, right: 16, bottom: 0, left: 8 }}
        >
          <XAxis
            type="number"
            tick={{ fontSize: 12, fill: "var(--text-secondary)" }}
            tickFormatter={formatAxisValue}
          />
          <YAxis
            dataKey="name"
            type="category"
            tick={{ fontSize: 12, fill: "var(--text-secondary)" }}
            width={Math.max(yAxisWidth, 88)}
            tickFormatter={(value: string, index: number) => data[index]?.axisLabel ?? value}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "var(--chart-tooltip)",
              border: "1px solid var(--panel-border-strong)",
              borderRadius: 8,
              color: "var(--text-primary)",
            }}
            labelStyle={{ color: "var(--text-primary)" }}
            itemStyle={{ color: "var(--text-primary)" }}
            labelFormatter={(
              label: string,
              payload: Array<{ payload?: GenericBarChartDatum }>,
            ) => payload[0]?.payload?.tooltipLabel ?? label}
            formatter={(
              val: number,
              _name: string,
              item: { payload?: GenericBarChartDatum },
            ) =>
              formatTooltipValue(
                typeof item.payload?.displayValue === "number"
                  ? item.payload.displayValue
                  : val,
              )
            }
            cursor={false}
          />
          <Bar dataKey="value" name={seriesLabel} radius={[0, 8, 8, 0]}>
            {data.map((entry, idx) => (
              <Cell
                key={`cell-${idx}`}
                className={onBarClick ? styles.clickableBar : undefined}
                cursor={onBarClick ? "pointer" : undefined}
                fill={entry.color}
                onClick={onBarClick ? () => onBarClick(entry, idx) : undefined}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
