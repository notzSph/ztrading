"use client";

import React, { useEffect, useRef, useState } from "react";
import UploadFileComponent from "@/lib/components/uploadFile/uploadFile";
import GenericOhlcChart, {
  TradeProps,
  TradesData,
} from "@/lib/ui/charts/ohlcChart";
import TradeTile from "@/lib/ui/tradeTile/tradeTile";

type Mode = "loading" | "upload" | "list" | "chart";

const mapApiTradeToTradeProps = (r: any): TradeProps => {
  const entryDate = new Date(r.entry_time);
  const exitDate = new Date(r.exit_time);

  const entryUnix = Math.floor(entryDate.getTime() / 1000);
  const exitUnix = Math.floor(exitDate.getTime() / 1000);

  return {
    id: r.id,
    account: r.account,
    market: r.market,
    ticker: r.ticker,
    type: r.type,

    entryTime: entryDate,
    exitTime: exitDate,
    entryUnix,
    exitUnix,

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

export default function TradelogClient() {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<Mode>("loading");
  const [fileName, setFileName] = useState<string>("");
  const [csvData, setCsvData] = useState<string | null>(null);
  const [trades, setTrades] = useState<TradesData | null>(null);
  const [selected, setSelected] = useState<TradeProps | null>(null);
  const [error, setError] = useState<string>("");

  const uploadWrapperClass = `w-100 h-100 f-column`;
  const tradesWrapperClass = `w-100 px-4`;
  const chartWrapperClass = `w-100 h-100 f-column`;

  const wrapperClass = `w-100 h-100 f-row a-center py-5`;
  const infoWrapper = `w-30`;
  const statsWrapper = `w-60 f-row j-start a-center j-between pr-5`;
  const statsClass = `w-15 px-3 j-start`;
  const typeClass = `w-25 flex-center-all $`;
  // -----------------------
  // 1) On mount → check if user already has trades
  // -----------------------
  useEffect(() => {
    const fetchExistingTrades = async () => {
      try {
        setError("");
        const res = await fetch("http://localhost:8000/api/v1/trades", {
          method: "GET",
          credentials: "include", // send session cookie
        });

        if (res.status === 401) {
          // not logged in → send to login page
          window.location.href = "/login";
          return;
        }

        if (!res.ok) {
          const txt = await res.text();
          throw new Error(txt || res.statusText);
        }

        const raw: any[] = await res.json();

        if (!raw || raw.length === 0) {
          // no trades yet → go to upload flow
          setTrades(null);
          setMode("upload");
          return;
        }

        const mapped: TradeProps[] = raw.map(mapApiTradeToTradeProps);

        setTrades(mapped);
        setMode("list");
      } catch (e) {
        console.error(e);
        setError(`Failed to load existing trades: ${(e as Error).message}`);
        // fallback: allow user to import via CSV
        setMode("upload");
      }
    };

    fetchExistingTrades();
  }, []);

  // -----------------------
  // 2) Handle file selection → csvData
  // -----------------------
  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError("");
    setSelected(null);

    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => setCsvData(reader.result as string);
    reader.onerror = () => setError("Failed to read file.");
    reader.readAsText(file, "utf-8");
  };

  // -----------------------
  // 3) POST csvData → /api/v1/trades/import
  // -----------------------
  const handleFetchTrades = async () => {
    if (!csvData) {
      setError("Please select a CSV file first.");
      return;
    }
    setError("");

    try {
      const res = await fetch("http://localhost:8000/api/v1/trades/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        // matches TradeCsvImport schema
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

      const raw: any[] = await res.json();

      const mapped: TradeProps[] = raw.map(mapApiTradeToTradeProps);

      setTrades(mapped);
      setMode("list");
    } catch (e) {
      console.error(e);
      setError(`Fetch error: ${(e as Error).message}`);
    }
  };

  // -----------------------
  // 4) Render by mode
  // -----------------------

  if (mode === "loading") {
    return <div className="p-4">Loading trades…</div>;
  }

  // Upload screen (used both when no trades yet and when user clicks "Import from CSV")
  if (mode === "upload") {
    return (
      <div className={uploadWrapperClass}>
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv"
          onChange={handleFile}
          style={{ display: "none" }}
        />
        {error && <p style={{ color: "red", marginTop: 12 }}>{error}</p>}
        {trades && trades.length > 0 && (
          <button
            className="mb-3"
            onClick={() => {
              setCsvData(null);
              setFileName("");
              setError("");
              setMode("list");
            }}
          >
            ⟵ Back to tradelog
          </button>
        )}
        <UploadFileComponent
          src={fileName}
          onClick={() => fileInputRef.current?.click()}
          onUpdate={handleFetchTrades}
        />
      </div>
    );
  }

  // List screen: user has trades in DB
  if (mode === "list") {
    if (!trades || trades.length === 0) {
      // Shouldn’t normally happen, but fallback
      return (
        <div className={uploadWrapperClass}>
          <p>No trades found yet.</p>
          <button onClick={() => setMode("upload")}>Import from CSV</button>
          {error && <p style={{ color: "red", marginTop: 12 }}>{error}</p>}
        </div>
      );
    }

    if (!selected) {
      return (
        <div className={tradesWrapperClass}>
          <div className="mt-5 mb-4 f-row a-center">
            <h2 className="mt-2 mb-3">Tradelog</h2>
            <button className="ml-5" onClick={() => setMode("upload")}>
              Import from CSV
            </button>
          </div>
          <div className={wrapperClass}>
            <div className={infoWrapper}>
              <b>Ticker @ Entry Time</b>
            </div>

            <div className={statsWrapper}>
              <p className={statsClass}>
                <b>Market</b>
              </p>
              <p className={statsClass}>
                <b>Account</b>
              </p>
              <p className={statsClass}>
                <b>Type</b>
              </p>

              {/* 2 decimals */}
              <p className={statsClass}>
                <b>Qty</b>
              </p>
              <p className={statsClass}>
                <b>Gross Pnl</b>
              </p>
              <p className={statsClass}>
                <b>Fees</b>
              </p>
              <p className={`${statsClass}`}>
                <b>Net Pnl</b>
              </p>

              <p className={statsClass}>
                <b>Aggregate Pnl</b>
              </p>
            </div>
          </div>
          {error && <p style={{ color: "red", marginTop: 12 }}>{error}</p>}
          {trades.map((t) => (
            <TradeTile
              key={`${t.id}-${t.exitUnix}-${t.qty}`}
              trade={t}
              label={"Analyze"}
              onClick={() => {
                setSelected(t);
                setMode("chart");
              }}
            />
          ))}
        </div>
      );
    }
  }

  // Chart view
  if (mode === "chart" && selected) {
    return (
      <div className={chartWrapperClass}>
        <button
          onClick={() => {
            setSelected(null);
            setMode("list");
          }}
        >
          ⟵ Back to list
        </button>
        <div style={{ flex: 1, minHeight: 0 }}>
          <GenericOhlcChart trades={[selected]} ticker={selected.ticker} />
        </div>
      </div>
    );
  }

  // Fallback (shouldn’t be hit)
  return (
    <div className="p-4">
      <p>Unexpected state. Try reloading the page.</p>
      {error && <p style={{ color: "red", marginTop: 12 }}>{error}</p>}
    </div>
  );
}
