import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import styles from "./tradesDonut.module.scss";

type TradesDonutProps = {
  wonTrades: unknown;
  lostTrades: unknown;
  winRate: unknown;
};

function numericValue(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;
}

export default function TradesDonut({
  wonTrades,
  lostTrades,
  winRate,
}: TradesDonutProps) {
  const data = [
    { name: "Won Trades", value: numericValue(wonTrades), color: "var(--color-profit)" },
    { name: "Lost Trades", value: numericValue(lostTrades), color: "var(--color-loss)" },
  ];

  return (
    <div
      className={styles.donutShell}
      role="img"
      aria-label={`Won trades: ${String(wonTrades ?? "—")}. Lost trades: ${String(lostTrades ?? "—")}. Win rate: ${String(winRate ?? "—")} percent.`}
    >
      <ResponsiveContainer width="100%" height="100%" minWidth={220} minHeight={220}>
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="name"
            innerRadius="66%"
            outerRadius="88%"
            paddingAngle={2}
            stroke="var(--surface-1)"
            strokeWidth={3}
          >
            {data.map((entry) => (
              <Cell key={entry.name} fill={entry.color} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={{
              backgroundColor: "var(--chart-tooltip)",
              border: "1px solid var(--panel-border-strong)",
              borderRadius: 8,
              color: "var(--text-primary)",
            }}
            itemStyle={{ color: "var(--text-primary)" }}
          />
        </PieChart>
      </ResponsiveContainer>
      <div className={styles.donutCenter} aria-hidden="true">
        <strong>{String(winRate ?? "—")}</strong>
        <span>Win Rate (%)</span>
      </div>
      <div className={styles.donutLegend} aria-hidden="true">
        <span><i className={styles.profitDot} />Won Trades</span>
        <span><i className={styles.lossDot} />Lost Trades</span>
      </div>
    </div>
  );
}
