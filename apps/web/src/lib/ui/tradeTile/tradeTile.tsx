import { TradeProps } from "../charts/ohlcChart";
import styles from "./tradeTile.module.scss";

export interface TradeTileProps {
    key: string | number;
    trade: TradeProps;
    label: string;
    onClick: () => void;
}

export default function TradeTile({
    trade,
    label,
    onClick,

}: TradeTileProps) {
  const wrapperClass = `w-100 h-100 f-row j-between a-center py-5`;
  const infoWrapper = `w-30`;
  const statsWrapper = `w-60 f-row a-center j-between pr-5 `;
  const buttonWrapperClass = `w-10 j-end`;
  const statsClass = `w-15 px-3 j-end `;
  const typeClass = `w-25 flex-center-all ${
    trade.type == "Long" ? styles.longChip : styles.shortChip
  }`;
  const profitClass = `${trade.netPnl > 0 ? styles.profit : styles.loss}`;
  return (
    <>
      <div className={wrapperClass}>
        <div className={infoWrapper}>
          {trade.ticker} @{" "}
          {new Date(
            parseInt(trade.entryTime.toString(), 10) * 1000
          ).toLocaleString()}
        </div>
        <div className={statsWrapper}>
            <p className={statsClass}>{trade.market}</p>
            <p className={statsClass}>{trade.account}</p>
            <p className={typeClass}>{trade.type}</p>
            <p className={statsClass}>{trade.qty}</p>
            <p className={statsClass}>{trade.grossPnl}</p>
            <p className={statsClass}>{trade.swap + trade.fees}</p>
            <p className={statsClass + profitClass}>{trade.netPnl}</p>
            <p className={statsClass}>{trade.cumulativePnl}</p>
        </div>
        <div className={buttonWrapperClass}>
            <button onClick={onClick}>{label}</button>
        </div>
      </div>
    </>
  );
}
