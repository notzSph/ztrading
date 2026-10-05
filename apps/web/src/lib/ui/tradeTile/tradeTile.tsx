import Link from "next/link";
import { type KeyboardEvent, type MouseEvent, type ReactNode, useState } from "react";
import { TradeProps } from "../charts/ohlcChart";
import {
  buildAccountHref,
  buildInstrumentHref,
  buildMarketHref,
} from "@/lib/utils/instrument.utils";
import TickerLabel from "@/lib/ui/tickerLabel/tickerLabel";
import { Chip } from "@/lib/ui/chip/chip";
import styles from "./tradeTile.module.scss";

export interface TradeTileProps {
  key: string | number;
  trade: TradeProps;
  label: string;
  onClick: () => void;
  instrumentHref?: string;
  marketHref?: string;
  accountHref?: string;
  summaryAccessory?: ReactNode;
}

const fmt = (value: number | null | undefined) => {
  const n = Number(value);
  if (!isFinite(n)) return "0.00";
  return n.toFixed(2);
};

const formatDateTime = (date: Date) => date.toLocaleString();

const formatDuration = (entryDate: Date, exitDate: Date) => {
  const durationMs = exitDate.getTime() - entryDate.getTime();
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    return "0m 0s";
  }

  const totalSeconds = Math.floor(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  return `${minutes}m ${seconds}s`;
};

const formatNetPerUnit = (netPnl: number, qty: number) => {
  if (!Number.isFinite(netPnl) || !Number.isFinite(qty) || qty === 0) {
    return "—";
  }

  return fmt(netPnl / qty);
};

export default function TradeTile({
  trade,
  label,
  onClick,
  instrumentHref,
  marketHref,
  accountHref,
  summaryAccessory,
}: TradeTileProps) {
  const [expanded, setExpanded] = useState(false);

  const wrapperClass = `${styles.tile} ${expanded ? styles.tileExpanded : ""} w-100`;
  const summaryClass = `${styles.summaryRow} w-100 f-row j-between a-center`;
  const infoWrapper = styles.summaryIdentity;
  const statsWrapper = styles.summaryStats;
  const statsClass = styles.summaryStat;

  const typeClass = `${
    trade.type === "Long" ? styles.profit : styles.loss
  }`;
  const direction = trade.type === "Long" ? "↑ Long  " : "↓ Short";
  const pnlClass =
    trade.netPnl > 0 ? styles.profit : trade.netPnl < 0 ? styles.loss : "";

  // make sure entryTime is a Date (it should be if you mapped it as above)
  const entryDate = new Date(trade.entryTime);
  const exitDate = new Date(trade.exitTime);
  const entryDateLabel = formatDateTime(entryDate);
  const exitDateLabel = formatDateTime(exitDate);
  const durationLabel = formatDuration(entryDate, exitDate);
  const instrumentLabel = trade.name ?? trade.ticker;
  const assetLabel = trade.symbol ?? trade.ticker;
  const resolvedInstrumentHref = instrumentHref ?? buildInstrumentHref(trade.ticker);
  const resolvedMarketHref = trade.market ? (marketHref ?? buildMarketHref(trade.market)) : null;
  const resolvedAccountHref = accountHref ?? buildAccountHref(trade.account);
  const feeTotal = trade.fees + trade.swap;
  const netPerUnit = formatNetPerUnit(trade.netPnl, trade.qty);

  const toggleExpanded = () => {
    setExpanded((current) => !current);
  };

  const handleSummaryKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Enter" && event.key !== " ") {
      return;
    }

    event.preventDefault();
    toggleExpanded();
  };

  const stopRowToggle = (event: MouseEvent<HTMLElement>) => {
    event.stopPropagation();
  };

  const renderInstrumentValue = () => (
    <span className={styles.tickerIdentity}>
      <Link
        href={resolvedInstrumentHref}
        className={styles.instrumentLink}
        onClick={stopRowToggle}
      >
        <TickerLabel ticker={assetLabel} label={instrumentLabel} />
      </Link>
    </span>
  );

  return (
    <>
      <article className={wrapperClass}>
        <div
          className={summaryClass}
          role="button"
          tabIndex={0}
          aria-expanded={expanded}
          onClick={toggleExpanded}
          onKeyDown={handleSummaryKeyDown}
        >
          <div className={infoWrapper}>
            <div className={styles.tickerRow}>
              {renderInstrumentValue()}
              <span>@ {entryDateLabel}</span>
            </div>
          </div>

          <div className={statsWrapper}>
            <p className={statsClass}>
              <Link
                href={resolvedAccountHref}
                className={styles.instrumentLink}
                onClick={stopRowToggle}
              >
                {trade.account}
              </Link>
            </p>
            <Chip tone={trade.type === "Long" ? "profit" : "loss"} className={statsClass}>
              {direction}
            </Chip>
            <p className={`${statsClass} ${styles.summaryNumeric}`}>{fmt(trade.qty)}</p>
            <p className={`${statsClass} ${styles.summaryNumeric} ${pnlClass}`}>{fmt(trade.netPnl)}</p>
            <p className={`${statsClass} ${styles.summaryNumeric}`}>{fmt(trade.cumulativePnl)}</p>
          </div>

          {summaryAccessory ? (
            <span className={styles.summaryAccessory} onClick={stopRowToggle}>
              {summaryAccessory}
            </span>
          ) : null}

          <span className={styles.summaryAction}>
            <span className={styles.expandIndicator} aria-hidden="true">
              {expanded ? "−" : "+"}
            </span>
          </span>
        </div>

        {expanded ? (
          <div className={styles.detailPanel}>
            <div className={styles.detailHeader}>
              <span className={`${styles.detailLabel} uppercase`}>Instrument</span>
              <span className={`${styles.detailValue} ${styles.detailTitle}`}>
                {renderInstrumentValue()}
              </span>
            </div>

            <div className={styles.detailRows}>
              <div className={styles.detailRow}>
                <div className={styles.detailItem}>
                  <span className={`${styles.detailLabel} uppercase`}>Market</span>
                  <span className={styles.detailValue}>
                    {resolvedMarketHref ? (
                      <Link
                        href={resolvedMarketHref}
                        className={styles.instrumentLink}
                      >
                        {trade.market}
                      </Link>
                    ) : (
                      trade.market ?? "Unknown"
                    )}
                  </span>
                </div>
                <div className={styles.detailItem}>
                  <span className={`${styles.detailLabel} uppercase`}>Asset</span>
                  <span className={styles.detailValue}>{assetLabel}</span>
                </div>
                <div className={styles.detailItem}>
                  <span className={`${styles.detailLabel} uppercase`}>Account</span>
                  <span className={styles.detailValue}>
                    <Link href={resolvedAccountHref} className={styles.instrumentLink}>
                      {trade.account}
                    </Link>
                  </span>
                </div>
                <div className={styles.detailItem}>
                  <span className={`${styles.detailLabel} uppercase`}>Type</span>
                  <span className={`${styles.detailValue} ${typeClass}`}>{direction}</span>
                </div>
                <div className={styles.detailItem}>
                  <span className={`${styles.detailLabel} uppercase`}>Qty</span>
                  <span className={styles.detailValue}>{fmt(trade.qty)}</span>
                </div>
              </div>

              <div className={styles.detailRow}>
                <div className={styles.detailItem}>
                  <span className={`${styles.detailLabel} uppercase`}>Entry Time</span>
                  <span className={styles.detailValue}>{entryDateLabel}</span>
                </div>
                <div className={styles.detailItem}>
                  <span className={`${styles.detailLabel} uppercase`}>Exit Time</span>
                  <span className={styles.detailValue}>{exitDateLabel}</span>
                </div>
                <div className={styles.detailItem}>
                  <span className={`${styles.detailLabel} uppercase`}>Duration</span>
                  <span className={styles.detailValue}>{durationLabel}</span>
                </div>
                <div className={styles.detailItem}>
                  <span className={`${styles.detailLabel} uppercase`}>Entry Price</span>
                  <span className={styles.detailValue}>{fmt(trade.entryPrice)}</span>
                </div>
                <div className={styles.detailItem}>
                  <span className={`${styles.detailLabel} uppercase`}>Exit Price</span>
                  <span className={styles.detailValue}>{fmt(trade.exitPrice)}</span>
                </div>
              </div>

              <div className={styles.detailRow}>
                <div className={styles.detailItem}>
                  <span className={`${styles.detailLabel} uppercase`}>Gross Pnl</span>
                  <span className={styles.detailValue}>{fmt(trade.grossPnl)}</span>
                </div>
                <div className={styles.detailItem}>
                  <span className={`${styles.detailLabel} uppercase`}>Fees</span>
                  <span className={styles.detailValue}>{fmt(feeTotal)}</span>
                </div>
                <div className={styles.detailItem}>
                  <span className={`${styles.detailLabel} uppercase`}>Net Pnl</span>
                  <span className={`${styles.detailValue} ${pnlClass}`}>{fmt(trade.netPnl)}</span>
                </div>
                <div className={styles.detailItem}>
                  <span className={`${styles.detailLabel} uppercase`}>Net / Unit</span>
                  <span className={styles.detailValue}>{netPerUnit}</span>
                </div>
                <div className={styles.detailItem}>
                  <span className={`${styles.detailLabel} uppercase`}>Aggregate Pnl</span>
                  <span className={styles.detailValue}>{fmt(trade.cumulativePnl)}</span>
                </div>
              </div>
            </div>

            <div className={styles.detailActions}>
              <button
                type="button"
                className={styles.actionButton}
                onClick={(event) => {
                  event.stopPropagation();
                  onClick();
                }}
              >
                {label}
              </button>
            </div>
          </div>
        ) : null}
      </article>
    </>
  );
}
