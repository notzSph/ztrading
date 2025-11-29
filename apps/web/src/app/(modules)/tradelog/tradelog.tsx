"use client";

import React, { useEffect, useRef, useState } from "react";
import UploadFileComponent from "@/lib/components/uploadFile/uploadFile";
import GenericOhlcChart, {
  TradeProps,
  TradesData,
} from "@/lib/ui/charts/ohlcChart";
import TradeTile from "@/lib/ui/tradeTile/tradeTile";

type Mode = "loading" | "upload" | "list" | "chart";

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
  const chartWrapperClass = `w-100 h-100 relative`;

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

        const mapped: TradeProps[] = raw.map((r) => ({
          id: r.id,
          account: r.account,
          market: r.market,
          ticker: r.ticker,
          type: r.type,
          entryTime: r.entry_time,
          exitTime: r.exit_time,
          entryPrice: r.entry_price,
          exitPrice: r.exit_price,
          qty: r.quantity,
          fees: r.fees,
          swap: r.swap,
          grossPnl: r.gross_pnl,
          netPnl: r.net_pnl,
          cumulativePnl: r.cumulative_pnl,
        }));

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
    reader.readAsText(file);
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

      const mapped: TradeProps[] = raw.map((r) => ({
        id: r.id,
        account: r.account,
        market: r.market,
        ticker: r.ticker,
        type: r.type,
        entryTime: r.entry_time,
        exitTime: r.exit_time,
        entryPrice: r.entry_price,
        exitPrice: r.exit_price,
        qty: r.quantity,
        fees: r.fees,
        swap: r.swap,
        grossPnl: r.gross_pnl,
        netPnl: r.net_pnl,
        cumulativePnl: r.cumulative_pnl,
      }));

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
          <div className="mt-5 mb-4 flex j-between a-center">
            <button onClick={() => setMode("upload")}>
              ⟵ Import from CSV
            </button>
          </div>
          <h2 className="mt-2 mb-3">Your trades</h2>
          {error && <p style={{ color: "red", marginTop: 12 }}>{error}</p>}
          {trades.map((t) => (
            <TradeTile
              key={t.id}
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
        <GenericOhlcChart
          trades={[selected]}
          ticker={selected.ticker}
          start={selected.entryTime.toString()}
          end={selected.exitTime.toString()}
        />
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
