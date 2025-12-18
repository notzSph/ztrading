// lib/ui/charts/radialChart.tsx
import React from "react";
import {
  ResponsiveContainer,
  RadialBarChart,
  RadialBar,
  PolarAngleAxis,
  Tooltip,
} from "recharts";

interface RadialChartProps {
  maxValue: number; // e.g. Max Drawdown
  currentValue: number; // e.g. Average Drawdown
  width?: string | number;
  height?: string | number;
}

const RadialChart: React.FC<RadialChartProps> = ({
  maxValue,
  currentValue,
  width = "100%",
  height = "100%",
}) => {
  // Single datum: our “gauge needle”
  const data = [{ name: "Current", value: currentValue }];

  return (
    <ResponsiveContainer
      width={width}
      height={width}
      minWidth={300}
      minHeight={300}
    >
      <RadialBarChart
        cx="50%"
        cy="50%"
        innerRadius="70%"
        outerRadius="100%"
        data={data}
        startAngle={0}
        endAngle={360} // full circle backwards
      >
        {/* Force the scale from 0→maxValue */}
        <PolarAngleAxis type="number" domain={[0, maxValue]} tick={false} />
        <RadialBar
          dataKey="value"
          background={{ fill: "#c3c3c3" }} // represents the “max”
          fill={"#ff00a3"} // represents the “max”
          cornerRadius={8}
        />
        <Tooltip
          contentStyle={{
            backgroundColor: "#000",
            border: "1px solid #333",
            borderRadius: 8,
            color: "#fff",
          }}
          content={
            <div
            >{`Avg. Drawdown: ${((currentValue / maxValue) * 100).toFixed(
              2
            )}%`}</div>
          }
          cursor={false}
        />
      </RadialBarChart>
    </ResponsiveContainer>
  );
};

export default RadialChart;
