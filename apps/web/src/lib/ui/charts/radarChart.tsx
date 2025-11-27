import React from "react";
import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  Legend,
} from "recharts";

export interface RadarSeries {
  /** Key in the data objects for this series */
  key: string;
  /** Label shown in the legend */
  name: string;
  /** Stroke color for the radar line */
  stroke: string;
  /** Fill color for the radar area */
  fill: string;
  /** Optional fill opacity, defaults to 0.6 */
  fillOpacity?: number;
}

export interface GenericRadarChartProps {
  /**
   * Array of data objects, each with a category field and numeric values matching each series.key
   * Example: [{ subject: 'Math', seriesA: 120, seriesB: 110 }, ...]
   */
  data: Record<string, unknown>[];
  /** Property name in each data object used for the axis labels */
  subjectKey: string;
  /** Configuration for each radar series to plot */
  series: RadarSeries[];
  /** Optional min/max for the radial axis, default [0, 'auto'] to auto-compute max from data */
  domain?: [number, number | 'auto'];
  /** Outer radius of the radar chart (CSS size or percentage) */
  outerRadius?: string | number;
}

const GenericRadarChart: React.FC<GenericRadarChartProps> = ({
  data,
  subjectKey,
  series,
  domain = [0, 'auto'],
  outerRadius = '80%',
}) => {
  // Compute dynamic domain if set to 'auto'
  let computedDomain: [number, number];
  if (domain[1] === 'auto') {
    // find max value across all series
    const maxValues = series.map(s =>
      Math.max(...data.map(d => Number(d[s.key]) || 0))
    );
    const maxVal = Math.max(...maxValues, 0);
    computedDomain = [Number(domain[0]), maxVal];
  } else {
    computedDomain = [domain[0], domain[1] as number];
  }

  return (
    <ResponsiveContainer width="100%" height="100%">
      <RadarChart data={data} cx="50%" cy="50%" outerRadius={outerRadius}>
        <PolarGrid />
        <PolarAngleAxis dataKey={subjectKey} />
        <PolarRadiusAxis angle={30} domain={computedDomain} />
        {series.map(({ key, name, stroke, fill, fillOpacity }) => (
          <Radar
            key={key}
            name={name}
            dataKey={key}
            stroke={stroke}
            fill={fill}
            fillOpacity={fillOpacity ?? 0.6}
          />
        ))}
        <Legend />
      </RadarChart>
    </ResponsiveContainer>
  );
};

export default GenericRadarChart;
