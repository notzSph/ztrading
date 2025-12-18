import { TradeProps } from "../charts/ohlcChart";
import styles from "./tradeTile.module.scss";

export interface TradeTileProps {
  key: string | number;
  trade: TradeProps;
  label: string;
  onClick: () => void;
}

const fmt = (value: number | null | undefined) => {
  const n = Number(value);
  if (!isFinite(n)) return 0.00;
  return n.toFixed(2);
};

export default function TradeTile({
  trade,
  label,
  onClick,
}: TradeTileProps) {
  const wrapperClass = `w-100 f-row j-between a-center py-5`;
  const infoWrapper = `w-30`;
  const statsWrapper = `w-60 f-row a-center j-between pr-5`;
  const buttonWrapperClass = `w-10 j-end`;
  const statsClass = `w-15 px-3 j-start`;

  const typeClass = `${
    trade.type === "Long" ? styles.profit : styles.loss
  }`;
  const direction = trade.type === "Long" ? "↑ Long  " : "↓ Short";
  const profitClass = trade.netPnl > 0 ? styles.profit : styles.loss;

  // make sure entryTime is a Date (it should be if you mapped it as above)
  const entryDate =
    trade.entryTime instanceof Date
      ? trade.entryTime
      : new Date(trade.entryTime as any);


  return (
    <>
    <div className={wrapperClass}>
      <div className={infoWrapper}>
        {trade.ticker} @ {entryDate.toLocaleString()}
      </div>

      <div className={statsWrapper}>
        
        <p className={statsClass}>{trade.market}</p>
        <p className={statsClass}>{trade.account}</p>
        <p className={`${typeClass} ${statsClass}`}>{direction}</p>

        {/* 2 decimals */}
        <p className={statsClass}>{fmt(trade.qty)}</p>
        <p className={statsClass}>{fmt(trade.grossPnl)}</p>
        <p className={statsClass}>{fmt(trade.fees + trade.swap)}</p>
        <p className={`${statsClass} ${profitClass}`}>{fmt(trade.netPnl)}</p>
        <p className={statsClass}>{fmt(trade.cumulativePnl)}</p>
      </div>

      <div className={buttonWrapperClass}>
        <button onClick={onClick}>{label}</button>
      </div>
    </div>
    <div className={styles.divider} />
    </>
  );
}
