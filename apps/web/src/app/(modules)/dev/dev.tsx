"use client";

import React, { useRef, useState } from "react";

export default function OhlcFeedTestPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [symbol, setSymbol] = useState("");
  const [timeframe, setTimeframe] = useState("5m");
  const [fileName, setFileName] = useState("");
  const [csvText, setCsvText] = useState<string | null>(null);
  const [status, setStatus] = useState<string>("");

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(reader.result as string);
      setStatus(`Loaded ${file.name}`);
    };
    reader.onerror = () => setStatus("Error reading file");
    reader.readAsText(file);
  };

  const handleUpload = async () => {
    if (!symbol) {
      setStatus("Please enter a symbol.");
      return;
    }
    if (!csvText) {
      setStatus("Please choose a CSV file first.");
      return;
    }

    setStatus("Uploading…");

    try {
      const res = await fetch("http://localhost:8000/api/v1/ohlc/import-csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          symbol,
          timeframe,
          csv_data: csvText,
        }),
      });

      if (!res.ok) {
        const txt = await res.text();
        throw new Error(txt || res.statusText);
      }

      const json = await res.json();
      setStatus(`Imported ${json.inserted} bars for ${symbol} (${timeframe}).`);
    } catch (err) {
      setStatus(`Upload error: ${(err as Error).message}`);
    }
  };

  return (
    <div className="p-6">
      <h2 className="text-xl mb-4">OHLC Datafeed Crash Test</h2>

      <div className="mb-3">
        <label className="block text-sm mb-1 font-medium">Ticker / Symbol</label>
        <input
          className="border px-2 py-1 w-64"
          value={symbol}
          onChange={(e) => setSymbol(e.target.value)}
          placeholder="e.g. EURUSD"
        />
      </div>

      <div className="mb-3">
        <label className="block text-sm mb-1 font-medium">Timeframe</label>
        <input
          className="border px-2 py-1 w-24"
          value={timeframe}
          onChange={(e) => setTimeframe(e.target.value)}
          placeholder="5m"
        />
      </div>

      <div className="mb-3">
        <button
          type="button"
          className="px-3 py-1 border rounded"
          onClick={() => fileInputRef.current?.click()}
        >
          Choose CSV
        </button>
        <span className="ml-2 text-sm text-gray-600">
          {fileName || "No file selected"}
        </span>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".csv"
        style={{ display: "none" }}
        onChange={handleFileChange}
      />

      <button
        type="button"
        className="px-4 py-1 border rounded bg-black text-white"
        onClick={handleUpload}
      >
        Upload to DB
      </button>

      {status && <p className="mt-4 text-sm">{status}</p>}
    </div>
  );
}
