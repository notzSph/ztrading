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
  tableMode?: boolean;
  routeTableMode?: boolean;
  onReview?: () => void;
}

const fmt = (value: number | null | undefined) => {
  const n = Number(value);
  if (!isFinite(n)) return "0.00";
  return n.toFixed(2);
};

const fmtMoney = (value: number | null | undefined) => {
  const n = Number(value);
  if (!isFinite(n)) return "$0.00";
  return n < 0 ? `-$${Math.abs(n).toFixed(2)}` : `$${n.toFixed(2)}`;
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

  return fmtMoney(netPnl / qty);
};

export default function TradeTile({
  trade,
  label,
  onClick,
  instrumentHref,
  marketHref,
  accountHref,
  summaryAccessory,
  tableMode = false,
  routeTableMode = false,
  onReview,
}: TradeTileProps) {
  const [expanded, setExpanded] = useState(false);

  const wrapperClass = `${styles.tile} ${expanded ? styles.tileExpanded : ""} w-100`;
  const summaryClass = `${styles.summaryRow} trade-summary-row w-100 f-row j-between a-center`;
  const infoWrapper = `${styles.summaryIdentity} trade-summary-identity`;
  const statsWrapper = `${styles.summaryStats} trade-summary-stats`;
  const statsClass = `${styles.summaryStat} trade-summary-stat`;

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

  if (tableMode || routeTableMode) {
    return (
      <>
        <tr className="trade-table-row">
          <td>
            <div className={styles.tableInstrument}>
              {renderInstrumentValue()}
              <span>@ {entryDateLabel}</span>
            </div>
          </td>
          <td data-tooltip="Account" aria-label="Account">
            <Link href={resolvedAccountHref} className={styles.instrumentLink}>
              {trade.account}
            </Link>
          </td>
          <td className={styles.tableType} data-tooltip="Direction" aria-label="Direction">
            <Chip tone={trade.type === "Long" ? "profit" : "loss"}>{direction}</Chip>
          </td>
          <td data-tooltip="Quantity" aria-label="Quantity">{fmt(trade.qty)}</td>
          <td className={pnlClass} data-tooltip="Net PnL" aria-label="Net PnL">{fmtMoney(trade.netPnl)}</td>
          <td data-tooltip="Cumulative PnL" aria-label="Cumulative PnL">{fmtMoney(trade.cumulativePnl)}</td>
          {routeTableMode ? (
            <td className={styles.tableReviewCell} data-tooltip="Review status" aria-label="Review status">
              <Chip
                as="button"
                type="button"
                tone={trade.reviewed ? "teal" : "amber"}
                className={styles.reviewStatus}
                onClick={(event) => {
                  event.stopPropagation();
                  (onReview ?? onClick)();
                }}
              >
                {trade.reviewed ? "Reviewed" : "Needs review"}
              </Chip>
            </td>
          ) : null}
          <td className={styles.tableActionCell}>
            <button
              type="button"
              className={`${styles.expandIndicator} ${styles.tradeTableExpand}`}
              aria-label={`${expanded ? "Collapse" : "Expand"} trade ${trade.id}`}
              aria-expanded={expanded}
              onClick={() => setExpanded((current) => !current)}
            >
              {expanded ? "−" : "+"}
            </button>
          </td>
        </tr>
        {expanded ? (
          <tr className="trade-table-detail-row">
            <td colSpan={routeTableMode ? 8 : 7}>
              {routeTableMode ? (
                <div className={styles.detailPanel}>
                  <div className={styles.detailHeader}>
                    <span className={`${styles.detailLabel} uppercase`}>Instrument</span>
                    <span className={`${styles.detailValue} ${styles.detailTitle}`}>
                      {renderInstrumentValue()}
                    </span>
                  </div>
                  <div className={styles.detailRows}>
                    <div className={styles.detailRow}>
                      <div className={styles.detailItem}><span className={`${styles.detailLabel} uppercase`}>Market</span><span className={styles.detailValue}>{trade.market ?? "Unknown"}</span></div>
                      <div className={styles.detailItem}><span className={`${styles.detailLabel} uppercase`}>Asset</span><span className={styles.detailValue}>{assetLabel}</span></div>
                      <div className={styles.detailItem}><span className={`${styles.detailLabel} uppercase`}>Account</span><span className={styles.detailValue}>{trade.account}</span></div>
                    </div>
                    <div className={styles.detailRow}>
                      <div className={`${styles.detailItem} ${styles.mobileHiddenType}`}><span className={`${styles.detailLabel} uppercase`}>Type</span><span className={`${styles.detailValue} ${typeClass}`}>{direction}</span></div>
                      <div className={styles.detailItem}><span className={`${styles.detailLabel} uppercase`}>Qty</span><span className={styles.detailValue}>{fmt(trade.qty)}</span></div>
                      <div className={styles.detailItem}><span className={`${styles.detailLabel} uppercase`}>Fees</span><span className={styles.detailValue}>{fmtMoney(feeTotal)}</span></div>
                      <div className={styles.detailItem}><span className={`${styles.detailLabel} uppercase`}>Gross Pnl</span><span className={styles.detailValue}>{fmtMoney(trade.grossPnl)}</span></div>
                    </div>
                    <div className={`${styles.detailRow} ${styles.timeRow}`}>
                      <div className={styles.detailItem}><span className={`${styles.detailLabel} uppercase`}>Entry Time</span><span className={styles.detailValue}>{entryDateLabel}</span></div>
                      <div className={styles.detailItem}><span className={`${styles.detailLabel} uppercase`}>Exit Time</span><span className={styles.detailValue}>{exitDateLabel}</span></div>
                    </div>
                    <div className={styles.detailRow}>
                      <div className={styles.detailItem}><span className={`${styles.detailLabel} uppercase`}>Entry Price</span><span className={styles.detailValue}>{fmt(trade.entryPrice)}</span></div>
                      <div className={styles.detailItem}><span className={`${styles.detailLabel} uppercase`}>Exit Price</span><span className={styles.detailValue}>{fmt(trade.exitPrice)}</span></div>
                      <div className={styles.detailItem}><span className={`${styles.detailLabel} uppercase`}>Duration</span><span className={styles.detailValue}>{durationLabel}</span></div>
                    </div>
                    <div className={styles.detailRow}>
                      <div className={styles.detailItem}><span className={`${styles.detailLabel} uppercase`}>Net / Unit</span><span className={styles.detailValue}>{netPerUnit}</span></div>
                      <div className={styles.detailItem}><span className={`${styles.detailLabel} uppercase`}>R:R</span><span className={styles.detailValue}>{trade.realizedR == null ? "—" : `${trade.realizedR.toFixed(2)}R`}</span></div>
                      <div className={styles.detailItem}><span className={`${styles.detailLabel} uppercase`}>Cumulative R</span><span className={`${styles.detailValue} ${pnlClass}`}>{trade.cumulativeR == null ? "—" : `${trade.cumulativeR.toFixed(2)}R`}</span></div>
                      <div className={styles.detailActions}>
                        <button type="button" className={styles.actionButton} onClick={onClick}>{label}</button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
              <div className={styles.detailPanel}>
                <div className={styles.detailRows}>
                  <div className={styles.detailRow}>
                    <div className={styles.detailItem}><span className={`${styles.detailLabel} uppercase`}>Market</span><span className={styles.detailValue}>{trade.market ?? "Unknown"}</span></div>
                    <div className={styles.detailItem}><span className={`${styles.detailLabel} uppercase`}>Duration</span><span className={styles.detailValue}>{durationLabel}</span></div>
                    <div className={styles.detailItem}><span className={`${styles.detailLabel} uppercase`}>Entry Price</span><span className={styles.detailValue}>{fmt(trade.entryPrice)}</span></div>
                    <div className={styles.detailItem}><span className={`${styles.detailLabel} uppercase`}>Exit Price</span><span className={styles.detailValue}>{fmt(trade.exitPrice)}</span></div>
                    <div className={styles.detailItem}>
                      <Chip
                        as="button"
                        type="button"
                        className={styles.statusButton}
                        tone={trade.reviewed ? "teal" : "amber"}
                        onClick={onReview ?? onClick}
                      >
                        {trade.reviewed ? "Reviewed" : "Needs review"}
                      </Chip>
                    </div>
                  </div>
                  <div className={styles.detailRow}>
                    <div className={styles.detailItem}><span className={`${styles.detailLabel} uppercase`}>Model</span><span className={styles.detailValue}>—</span></div>
                    <div className={styles.detailItem}><span className={`${styles.detailLabel} uppercase`}>R:R</span><span className={styles.detailValue}>{trade.realizedR == null ? "—" : `${trade.realizedR.toFixed(2)}R`}</span></div>
                    <div className={styles.detailItem}><span className={`${styles.detailLabel} uppercase`}>Gross Pnl</span><span className={styles.detailValue}>{fmtMoney(trade.grossPnl)}</span></div>
                    <div className={styles.detailItem}><span className={`${styles.detailLabel} uppercase`}>Swap</span><span className={styles.detailValue}>{fmtMoney(trade.swap)}</span></div>
                    <div className={styles.detailItem}>
                      <button
                        type="button"
                        className={`${styles.actionButton} ${trade.reviewed ? styles.actionReviewed : styles.actionNeedsReview}`}
                        onClick={onClick}
                      >
                        {label}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
              )}
            </td>
          </tr>
        ) : null}
      </>
    );
  }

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
            <p className={statsClass} data-tooltip="Account" aria-label="Account">
              <Link
                href={resolvedAccountHref}
                className={styles.instrumentLink}
                onClick={stopRowToggle}
              >
                {trade.account}
              </Link>
            </p>
            <Chip tone={trade.type === "Long" ? "profit" : "loss"} className={statsClass} data-tooltip="Direction" aria-label="Direction">
              {direction}
            </Chip>
            <p className={`${statsClass} ${styles.summaryNumeric}`} data-tooltip="Quantity" aria-label="Quantity">{fmt(trade.qty)}</p>
            <p className={`${statsClass} ${styles.summaryNumeric} ${pnlClass}`} data-tooltip="Net PnL" aria-label="Net PnL">{fmtMoney(trade.netPnl)}</p>
            <p className={`${statsClass} ${styles.summaryNumeric}`} data-tooltip="Cumulative PnL" aria-label="Cumulative PnL">{fmtMoney(trade.cumulativePnl)}</p>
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
                  <span className={styles.detailValue}>{fmtMoney(trade.grossPnl)}</span>
                </div>
                <div className={styles.detailItem}>
                  <span className={`${styles.detailLabel} uppercase`}>Fees</span>
                  <span className={styles.detailValue}>{fmtMoney(feeTotal)}</span>
                </div>
                <div className={styles.detailItem}>
                  <span className={`${styles.detailLabel} uppercase`}>R:R</span>
                  <span className={styles.detailValue}>{trade.realizedR == null ? "—" : `${trade.realizedR.toFixed(2)}R`}</span>
                </div>
                <div className={styles.detailItem}>
                  <span className={`${styles.detailLabel} uppercase`}>Cumulative R</span>
                  <span className={`${styles.detailValue} ${pnlClass}`}>{trade.cumulativeR == null ? "—" : `${trade.cumulativeR.toFixed(2)}R`}</span>
                </div>
                <div className={styles.detailItem}>
                  <span className={`${styles.detailLabel} uppercase`}>Net / Unit</span>
                  <span className={styles.detailValue}>{netPerUnit}</span>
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
            </div>
          </div>
        ) : null}
      </article>
    </>
  );
}
