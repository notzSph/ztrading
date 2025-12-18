"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Calendar from "react-calendar";
import UploadFileComponent from "@/lib/components/uploadFile/uploadFile";
import GenericOhlcChart, { TradeProps } from "@/lib/ui/charts/ohlcChart";
import TradeTile from "@/lib/ui/tradeTile/tradeTile";
import styles from "./genericCalendar.module.scss";
import "react-calendar/dist/Calendar.css";

type DaySummary = { date: string; pnl: number; count: number };
type SummaryMap = Record<string, DaySummary>;
interface TileProps {
  date: Date;
  view: string;
}

// Matches your TradeRead API response shape (at least the fields we use)
type TradeRead = {
  id: string;
  account: string;
  market: string;
  ticker: string;
  type: string;

  entry_time: string;
  exit_time: string;

  entry_price: number;
  exit_price: number;
  quantity: number;

  fees?: number;
  swap?: number;
  gross_pnl?: number;
  net_pnl?: number;
  cumulative_pnl?: number;
};

const mapApiTradeToTradeProps = (r: TradeRead): TradeProps => {
  const entryDate = new Date(r.entry_time);
  const exitDate = new Date(r.exit_time);

  return {
    id: r.id,
    account: r.account,
    market: r.market,
    ticker: r.ticker,
    type: r.type,

    entryTime: entryDate,
    exitTime: exitDate,
    entryUnix: Math.floor(entryDate.getTime() / 1000),
    exitUnix: Math.floor(exitDate.getTime() / 1000),

    entryPrice: Number(r.entry_price),
    exitPrice: Number(r.exit_price),
    qty: Number(r.quantity),
    fees: Number(r.fees ?? 0),
    swap: Number(r.swap ?? 0),
    grossPnl: Number(r.gross_pnl ?? 0),
    netPnl: Number(r.net_pnl ?? 0),
    cumulativePnl: Number(r.cumulative_pnl ?? 0),
  };
};

// ✅ Use a stable day key in a chosen timezone (prevents "calendar shows but no values")
const TZ = "America/New_York"; // change to "America/New_York" if you want NY trading-day grouping

const dayKey = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d); // "YYYY-MM-DD"

const tradeDayKey = (t: TradeRead) => {
  const raw = t.exit_time ?? t.entry_time; // choose which day "owns" pnl
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return null;
  return dayKey(dt);
};

export default function DailyCalendar() {
  const apiBase = process.env.NEXT_PUBLIC_API_URL; // e.g. http://localhost:8000

  const TRADES_ENDPOINT = useMemo(
    () => (apiBase ? `${apiBase}/api/v1/trades` : ""),
    [apiBase]
  );
  const IMPORT_ENDPOINT = useMemo(
    () => (apiBase ? `${apiBase}/api/v1/trades/import` : ""),
    [apiBase]
  );

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [fileName, setFileName] = useState("");
  const [csvData, setCsvData] = useState<string | null>(null);

  const [trades, setTrades] = useState<TradeRead[]>([]);
  const [summary, setSummary] = useState<SummaryMap>({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const [activeStart, setActiveStart] = useState<Date>(new Date());

  // modal state
  const [isOpen, setIsOpen] = useState(false);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [selectedTrade, setSelectedTrade] = useState<TradeProps | null>(null);

  const computeSummary = (list: TradeRead[]): SummaryMap => {
    const map: SummaryMap = {};
    for (const t of list) {
      const key = tradeDayKey(t);
      if (!key) continue;

      if (!map[key]) map[key] = { date: key, pnl: 0, count: 0 };
      map[key].count += 1;

      const pnl = Number(t.net_pnl ?? 0);
      map[key].pnl += Number.isFinite(pnl) ? pnl : 0;
    }
    return map;
  };

  const fetchTradesFromDb = async () => {
    setError("");
    setLoading(true);

    try {
      if (!TRADES_ENDPOINT) throw new Error("NEXT_PUBLIC_API_URL is not set");

      const res = await fetch(TRADES_ENDPOINT, {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      });

      if (res.status === 401) {
        window.location.href = "/login";
        return;
      }

      if (!res.ok) {
        const txt = await res.text();
        throw new Error(txt || res.statusText);
      }

      const list = (await res.json()) as TradeRead[];

      setTrades(list);
      setSummary(list.length ? computeSummary(list) : {});
    } catch (e) {
      setTrades([]);
      setSummary({});
      setError(`Fetch error: ${(e as Error).message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError("");

    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);

    const reader = new FileReader();
    reader.onload = () => setCsvData(reader.result as string);
    reader.onerror = () => setError("Failed to read file.");
    reader.readAsText(file);
  };

  const importCsvToDb = async () => {
    setError("");

    if (!csvData) {
      setError("Please select a CSV file first.");
      return;
    }
    if (!IMPORT_ENDPOINT) {
      setError("NEXT_PUBLIC_API_URL is not set");
      return;
    }

    setLoading(true);

    try {
      const res = await fetch(IMPORT_ENDPOINT, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csv_data: csvData, std_ticker: true }),
      });

      if (res.status === 401) {
        window.location.href = "/login";
        return;
      }

      if (!res.ok) {
        const txt = await res.text();
        throw new Error(txt || res.statusText);
      }

      // after import, refresh from DB
      await fetchTradesFromDb();
    } catch (e) {
      setError(`Import error: ${(e as Error).message}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTradesFromDb();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // trades for selected day
  const dayTradeProps: TradeProps[] = useMemo(() => {
    if (!selectedDay) return [];
    return trades
      .filter((t) => tradeDayKey(t) === selectedDay)
      .map(mapApiTradeToTradeProps);
  }, [trades, selectedDay]);

  const tileContent = ({ date, view }: TileProps) => {
    if (view !== "month") return null;

    const key = dayKey(date);
    const day = summary[key];
    if (!day) return null;

    return (
      <div className={styles.summary}>
        <div className={styles.count}>{day.count} trades</div>
        <div className={styles.pnl} style={{ color: day.pnl >= 0 ? "green" : "red" }}>
          {day.pnl >= 0 ? "+" : ""}
          {day.pnl.toFixed(2)}$
        </div>
      </div>
    );
  };

  const onClickDay = (date: Date) => {
    const key = dayKey(date);
    setSelectedDay(key);
    setSelectedTrade(null);
    setIsOpen(true);
  };

  if (loading) {
    return (
      <div className={styles.container}>
        <div className={styles.calendarWrapper}>Loading...</div>
      </div>
    );
  }

  const hasTrades = trades.length > 0;

  return (
    <div className={styles.container}>
      {!hasTrades ? (
        <div className={styles.uploadWrapper}>
          {error && <p className={styles.error}>{error}</p>}

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv"
            onChange={handleFile}
            style={{ display: "none" }}
          />

          <UploadFileComponent
            src={fileName}
            onClick={() => fileInputRef.current?.click()}
            onUpdate={importCsvToDb}
          />
        </div>
      ) : (
        <div className={styles.calendarWrapper}>
          {error && <p className={styles.error}>{error}</p>}

          <Calendar
            showFixedNumberOfWeeks
            activeStartDate={activeStart}
            onActiveStartDateChange={({ activeStartDate }) => setActiveStart(activeStartDate!)}
            tileContent={tileContent}
            onClickDay={onClickDay}
          />

          {/* Modal */}
          {isOpen && selectedDay && (
            <div
              style={{
                position: "fixed",
                inset: 0,
                background: "rgba(0,0,0,0.55)",
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                zIndex: 9999,
              }}
              onClick={() => setIsOpen(false)}
            >
              <div
                style={{
                  width: "min(1100px, 95vw)",
                  height: "min(750px, 90vh)",
                  background: "#0b0b0b",
                  borderRadius: 12,
                  padding: 16,
                  overflow: "hidden",
                  display: "flex",
                  flexDirection: "column",
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
                  <div>
                    <b>Trades for:</b> {selectedDay}{" "}
                    <span style={{ opacity: 0.75 }}>({dayTradeProps.length})</span>
                  </div>
                  <button onClick={() => setIsOpen(false)}>✕</button>
                </div>

                {!selectedTrade ? (
                  <div style={{ overflow: "auto", flex: 1, alignItems: "flex-start" }}>
                    {/* header row like tradelog */}
                    <div className="w-100 f-row a-center py-2" style={{ opacity: 0.9 }}>
                      <div className="w-30"><b>Ticker @ Entry Time</b></div>
                      <div className="w-60 f-row j-between pr-5">
                        <p className="w-15 px-3"><b>Market</b></p>
                        <p className="w-15 px-3"><b>Account</b></p>
                        <p className="w-15 px-3"><b>Type</b></p>
                        <p className="w-15 px-3"><b>Qty</b></p>
                        <p className="w-15 px-3"><b>Gross Pnl</b></p>
                        <p className="w-15 px-3"><b>Fees</b></p>
                        <p className="w-15 px-3"><b>Net Pnl</b></p>
                        <p className="w-15 px-3"><b>Aggregate Pnl</b></p>
                      </div>
                    </div>

                    {dayTradeProps.length === 0 ? (
                      <p style={{ opacity: 0.8, marginTop: 10 }}>No trades for this day.</p>
                    ) : (
                      dayTradeProps.map((t) => (
                        <TradeTile
                          key={t.id}
                          trade={t}
                          label="Analyze"
                          onClick={() => setSelectedTrade(t)}
                        />
                      ))
                    )}
                  </div>
                ) : (
                  <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
                    <button
                      style={{ alignSelf: "flex-start", marginBottom: 8 }}
                      onClick={() => setSelectedTrade(null)}
                    >
                      ⟵ Back to list
                    </button>

                    <div style={{ flex: 1, minHeight: 0 }}>
                      <GenericOhlcChart trades={[selectedTrade]} ticker={selectedTrade.ticker} />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
