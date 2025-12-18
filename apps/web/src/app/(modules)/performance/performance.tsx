"use client";

import React, { useEffect, useRef, useState } from "react";
import GenericStatsComponent from "@/lib/ui/genericStats/genericStats";
import UploadFileComponent from "@/lib/components/uploadFile/uploadFile";
import { groupMetricsIntoCategories } from "@/lib/utils/functions.utils";
import { FilterBar } from "@/lib/components/filterBar/filterBar";
import { DataPoints, Keys } from "@/lib/utils/types.utils";
import { FILTERS_DEFINITION } from "@/lib/utils/const.utils";
import styles from "./performance.module.scss";

type EquityPoint = { trade: number; time: string; value: number };

type PerformanceResponse = Record<
  string,
  {
    [metric: string]: any;
    equity_curve: EquityPoint[];
  }
>;

export default function PerformanceDashboard() {
  const cardsWrapperClass = `${styles.cards} w-100 relative`;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const firstRender = useRef(true);
  const [fileName, setFileName] = useState("");
  const [csvData, setCsvData] = useState<string | null>(null);
  const [by, setBy] = useState("All");
  const [compact, setCompact] = useState(true);
  const [perf, setPerf] = useState<PerformanceResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true); // ✅ so mount fetch doesn't instantly show upload

  const filters: Partial<Record<Keys, any>> = { by, compact };

  const apiBase = process.env.NEXT_PUBLIC_API_URL; // e.g. http://localhost:8000

const onChangeFilter = (key: Keys, value: any) => {
  console.log("filter change", key, value);
  if (key === "by") setBy(value);
  if (key === "compact") setCompact(value);
};

  useEffect(() => {
    console.log("current filters", { by, compact });
  }, [by, compact]);

  // ✅ Fetch performance from DB (default on mount)
const fetchFromDb = async () => {
  setError("");
  setLoading(true);

  try {
    if (!apiBase) throw new Error("NEXT_PUBLIC_API_URL is not set");

    const res = await fetch(`${apiBase}/api/v1/performance`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({
        // no csv_data => backend should load from DB
        by: by === "All" ? null : by,
        compact,
      }),
    });

    if (res.status === 401) {
      window.location.href = "/login";
      return;
    }

    if (!res.ok) {
      const txt = await res.text();
      throw new Error(txt || res.statusText);
    }

    const { performance } = (await res.json()) as { performance: PerformanceResponse };
    setPerf(!performance || Object.keys(performance).length === 0 ? null : performance);
  } catch (e) {
    setPerf(null);
    setError(`Fetch error: ${(e as Error).message}`);
  } finally {
    setLoading(false);
  }
};


  // ✅ Upload CSV -> compute via POST (your original handleFetch, but calling FastAPI directly)
  const handleFetch = async () => {
    setError("");
    setPerf(null);

    if (!csvData) {
      setError("Please select a CSV file first.");
      return;
    }

    try {
      if (!apiBase) throw new Error("NEXT_PUBLIC_API_URL is not set");

      const res = await fetch(`${apiBase}/api/v1/performance`, {
        method: "POST",
        credentials: "include", // ✅ send session cookie
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          csv_data: csvData,
          by: by === "All" ? null : by,
          compact: compact,
        }),
      });

      if (res.status === 401) {
        window.location.href = "/login";
        return;
      }

      if (!res.ok) {
        const txt = await res.text();
        throw new Error(txt || res.statusText);
      }

      const { performance } = (await res.json()) as {
        performance: PerformanceResponse;
      };
      setPerf(performance);
    } catch (e) {
      setError(`Fetch error: ${(e as Error).message}`);
    }
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPerf(null);
    setError("");

    const f = e.target.files?.[0];
    if (!f) return;

    setFileName(f.name);

    const reader = new FileReader();
    reader.onload = () => setCsvData(reader.result as string);
    reader.onerror = () => setError("Failed to read file.");
    reader.readAsText(f);
  };

  // ✅ Default option: compute on mount
  useEffect(() => {
    fetchFromDb();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    fetchFromDb();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [by, compact]);

  const filterBar = (
    <FilterBar
      filters={filters}
      filterDefinitions={FILTERS_DEFINITION}
      onChangeFilter={onChangeFilter}
      onRefresh={() => {
        if (csvData) handleFetch();
        else fetchFromDb();
      }}
    />
  );

  if (loading) {
    return (
      <div className="w-100 h-100 f-column">
        {filterBar}
        <div>Loading...</div>
      </div>
    );
  }

  if (!perf) {
    return (
      <div className="w-100 h-100 f-column">
        {filterBar}

        {error && <p style={{ color: "red", marginTop: 12 }}>{error}</p>}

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
          onUpdate={handleFetch}
        />
      </div>
    );
  }
  return (
    <main className="w-100 h-100">
      {filterBar}

      {Object.entries(perf).map(([group, statsObj]) => {
        const sections = [
          { name: "Overall Stats", metrics: statsObj },
          ...Object.entries(statsObj)
            .filter(([k, v]) => k !== "equity_curve" && typeof v === "object")
            .map(([sub, data]) => ({
              name: sub.replace(/_/g, " "),
              metrics: data as Record<string, any>,
            })),
        ];

        return (
          <section key={group} className="pt-5 px-4" style={{ marginBottom: 64 }}>
            <h1>
              {group === "All" ? "Overall" : group}
            </h1>

            {sections.map(({ name, metrics }) => {
              const cards = groupMetricsIntoCategories(metrics)
                .map(({ title, data, chartType }) => {
                  const statsArray = Object.entries(data).map(([k, v]) => ({
                    title: k,
                    value: v,
                  }));
                  if (!statsArray.length) return null;

                  let lineData: DataPoints | undefined;
                  if (chartType === "line") {
                    const curve: EquityPoint[] =
                      (metrics as any).equity_curve ?? statsObj.equity_curve;

                    lineData = curve.map((d) => ({
                      idx: d.trade,
                      time: d.time,
                      value: d.value,
                    }));
                  }

                  return (
                    <GenericStatsComponent
                      key={`${group}-${name}-${title}`}
                      title={title}
                      stats={statsArray}
                      chartType={chartType}
                      lineData={lineData}
                    />
                  );
                })
                .filter(Boolean);

              if (!cards.length) return null;

              return (
                <div key={name} style={{ margin: "24px 0" }}>
                  <h2 style={{ marginBottom: 24 }}>{name}</h2>
                  <div className={cardsWrapperClass}>{cards}</div>
                </div>
              );
            })}
          </section>
        );
      })}
    </main>
  );
}
