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

export interface GenericBarChartProps {
  data: { name: string; value: number; color?: string }[];
}

export default function GenericBarChart({ data }: GenericBarChartProps) {

  return (
    <div className={`${styles.chartWrapper} w-100 h-100 flex-center-all p-5`}>
      <ResponsiveContainer
        width="100%"
        height="100%"
        minWidth={300}
        minHeight={250}
      >
        <BarChart
          data={data}
          barSize={25}
          margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
        >
          <XAxis dataKey="name" tick={{ fontSize: 12 }} />
          <YAxis tick={{ fontSize: 12 }} />
          <Tooltip
            contentStyle={{
              backgroundColor: "#000",
              border: "1px solid #333",
              borderRadius: 8,
              color: "#ffffff",
            }}
            labelStyle={{ color: "#fff" }}
            itemStyle={{ color: "#fff" }}
            formatter={(val: number) => val.toFixed(0)}
            cursor={false}
          />
          <Bar dataKey="value" radius={[10, 10, 0, 0]}>
            {data.map((entry, idx) => (
              <Cell key={`cell-${idx}`} fill={entry.color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
