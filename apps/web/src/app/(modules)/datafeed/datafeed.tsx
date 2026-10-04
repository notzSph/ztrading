"use client";

import React, { useRef, useState } from "react";

import styles from "./datafeed.module.scss";

export default function DatafeedClient() {
  const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, "");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [symbol, setSymbol] = useState("");
  const [timeframe, setTimeframe] = useState("5m");
  const [fileName, setFileName] = useState("");
  const [csvText, setCsvText] = useState<string | null>(null);
  const [status, setStatus] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [uploading, setUploading] = useState(false);
  const [clearStatus, setClearStatus] = useState<string>("");
  const [clearError, setClearError] = useState<string>("");
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [clearingFeed, setClearingFeed] = useState(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError("");
    setStatus("");
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(reader.result as string);
      setStatus(`Loaded ${file.name}`);
    };
    reader.onerror = () => setError("Error reading file.");
    reader.readAsText(file);
  };

  const handleUpload = async () => {
    setError("");

    if (!apiBase) {
      setError("NEXT_PUBLIC_API_URL is not set.");
      return;
    }
    if (!symbol) {
      setError("Please enter a symbol.");
      return;
    }
    if (!csvText) {
      setError("Please choose a CSV file first.");
      return;
    }

    setStatus("Uploading…");
    setUploading(true);

    try {
      const res = await fetch(`${apiBase}/api/v1/ohlc/import-csv`, {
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
      setError(`Upload error: ${(err as Error).message}`);
      setStatus("");
    } finally {
      setUploading(false);
    }
  };

  const resetLoadedFile = () => {
    setFileName("");
    setCsvText(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleClearFeed = async () => {
    setClearError("");
    setClearStatus("");

    if (!apiBase) {
      setClearError("NEXT_PUBLIC_API_URL is not set.");
      return;
    }

    setClearingFeed(true);

    try {
      const res = await fetch(`${apiBase}/api/v1/ohlc/datafeed`, {
        method: "DELETE",
        credentials: "include",
      });

      if (!res.ok) {
        const txt = await res.text();
        throw new Error(txt || res.statusText);
      }

      const json = await res.json();
      resetLoadedFile();
      setConfirmingClear(false);
      setStatus("");
      setClearStatus(
        `Cleared ${json.deleted} stored OHLC bars. The feed is ready for a fresh upload.`,
      );
    } catch (err) {
      setClearError(`Clear feed error: ${(err as Error).message}`);
    } finally {
      setClearingFeed(false);
    }
  };

  return (
    <main className={styles.page}>
      <header className={styles.pageHeader}>
        <span className={`${styles.eyebrow} uppercase`}>Datafeed</span>
        <h1 className={styles.title}>OHLC Feed Import</h1>
        <p className={styles.pageCopy}>
          Upload the chart feed data used by OHLC chart views. Clearing the feed removes the
          stored bars only, so a clean CSV can be uploaded again.
        </p>
      </header>

      <section className={styles.module}>
        <div className={styles.moduleHeader}>
          <span className={`${styles.eyebrow} uppercase`}>Import</span>
          <h2 className={styles.moduleTitle}>Upload feed CSV</h2>
          <p className={styles.moduleCopy}>
            Choose the ticker symbol and timeframe that match the CSV before importing bars. Required
            columns: timestamp, open, high, low, close. Volume, delta OHLC and open interest are imported when present.
          </p>
        </div>

        <div className={styles.fieldGrid}>
          <div className={styles.fieldGroup}>
            <label htmlFor="datafeed-symbol">Ticker / Symbol</label>
            <input
              id="datafeed-symbol"
              className={styles.input}
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              placeholder="e.g. EURUSD"
            />
            <p className={styles.fieldHint}>Used to resolve the chart instrument for these bars.</p>
          </div>

          <div className={styles.fieldGroup}>
            <label htmlFor="datafeed-timeframe">Timeframe</label>
            <input
              id="datafeed-timeframe"
              className={styles.input}
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value)}
              placeholder="5m"
            />
            <p className={styles.fieldHint}>Examples: 1m, 5m, 1h, 1d.</p>
          </div>
        </div>

        <div className={styles.fileRow}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => fileInputRef.current?.click()}
          >
            Choose CSV
          </button>
          <span className={styles.fileName}>{fileName || "No file selected"}</span>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".csv"
          className={styles.hiddenInput}
          onChange={handleFileChange}
        />

        <button
          type="button"
          onClick={handleUpload}
          disabled={uploading}
          aria-busy={uploading}
        >
          {uploading ? "Uploading…" : "Upload to DB"}
        </button>

        <div className={styles.statusStack} aria-live="polite" aria-atomic="true">
          {status && <p className={styles.success}>{status}</p>}
          {error && <p className={styles.error} role="alert">{error}</p>}
        </div>
      </section>

      <section className={`${styles.module} ${styles.dangerModule}`}>
        <div className={styles.moduleHeader}>
          <span className={`${styles.eyebrow} uppercase`}>Reset</span>
          <h2 className={styles.moduleTitle}>Clear current feed</h2>
          <p className={styles.moduleCopy}>
            This removes the OHLC bars currently stored for chart feed data. It does not touch
            trades, accounts, users, organizations, or instrument records.
          </p>
        </div>

        {!confirmingClear ? (
          <button
            type="button"
            className={styles.dangerButton}
            onClick={() => {
              setClearError("");
              setClearStatus("");
              setConfirmingClear(true);
            }}
          >
            Clear current feed
          </button>
        ) : (
          <div className={styles.confirmPanel}>
            <p className={styles.confirmCopy}>
              Confirm clearing the stored OHLC feed data. This is intended for reuploading a clean
              feed and cannot be undone from this page.
            </p>
            <div className={styles.actionRow}>
              <button
                type="button"
                className={styles.dangerButton}
                onClick={handleClearFeed}
                disabled={clearingFeed}
              >
                {clearingFeed ? "Clearing feed…" : "Confirm clear feed"}
              </button>
              <button
                type="button"
                className={styles.ghostButton}
                onClick={() => setConfirmingClear(false)}
                disabled={clearingFeed}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <div className={styles.statusStack} aria-live="polite" aria-atomic="true">
          {clearStatus && <p className={styles.success}>{clearStatus}</p>}
          {clearError && <p className={styles.error} role="alert">{clearError}</p>}
        </div>
      </section>
    </main>
  );
}
