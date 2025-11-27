"use client";

import React, { useRef, useState } from "react";
import UploadFileComponent from "@/lib/components/uploadFile/uploadFile";
import { apiUrl } from "@/lib/utils/api.utils";

interface OhlcUploaderProps {
  symbol: string;
  timeframe: string;          // e.g. "5m"
  market?: string;
  exchange?: string;
  asset_type?: string;
}

export default function OhlcUploader({
  symbol,
  timeframe,
  market,
  exchange,
  asset_type,
}: OhlcUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fileName, setFileName] = useState("");
  const [csvData, setCsvData] = useState<string | null>(null);
  const [status, setStatus] = useState<string>("");
  const [error, setError] = useState<string>("");

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError("");
    setStatus("");
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => setCsvData(reader.result as string);
    reader.onerror = () => setError("Failed to read CSV file.");
    reader.readAsText(file);
  };

  const handleUpload = async () => {
    if (!csvData) {
      setError("Select a CSV file first.");
      return;
    }
    setError("");
    setStatus("Uploading…");

    try {
      const res = await fetch(apiUrl("/api/v1/ohlc/import-csv"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          symbol,
          timeframe,
          market,
          exchange,
          asset_type,
          csv_data: csvData,
        }),
      });

      if (!res.ok) {
        const txt = await res.text();
        throw new Error(txt || res.statusText);
      }

      const json = await res.json();
      setStatus(`Imported ${json.inserted} bars into DB.`);
    } catch (e) {
      console.error(e);
      setError(`Upload failed: ${(e as Error).message}`);
      setStatus("");
    }
  };

  return (
    <div className="w-100 f-column">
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
        onUpdate={handleUpload}
      />

      {status && <p style={{ marginTop: 8 }}>{status}</p>}
      {error && <p style={{ marginTop: 8, color: "red" }}>{error}</p>}
    </div>
  );
}
