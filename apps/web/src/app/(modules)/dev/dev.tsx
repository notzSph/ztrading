"use client";

import React, { useEffect, useState } from "react";
import { apiUrl } from "@/lib/utils/api.utils";

type Resp = {
  now_ny: string;
  last_open_ny: string;
  next_open_ny: string;
};

const nyFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "short",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function formatNy(value: string) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : nyFormatter.format(parsed);
}

export default function DevClient() {
  const [data, setData] = useState<Resp | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const run = async () => {
      try {
        const res = await fetch(apiUrl("/api/v1/ta/ny"), { cache: "no-store" });
        if (!res.ok) throw new Error(`API error ${res.status}`);

        setData((await res.json()) as Resp);
      } catch (e: unknown) {
        setErr(e instanceof Error ? e.message : "Unknown error");
      }
    };

    run();
  }, []);

  return (
    <div style={{ border: "1px solid #e5e7eb", borderRadius: 12, padding: 16, maxWidth: 520 }}>
      <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 8 }}>Session Opens (NY)</div>

      {err && <div style={{ fontSize: 13, color: "#b91c1c" }}>{err}</div>}
      {!err && !data && <div style={{ fontSize: 13 }}>Loading…</div>}

      {data && (
        <div style={{ display: "grid", gap: 10, fontSize: 13 }}>
          <div>
            <div style={{ opacity: 0.7 }}>Now (NY)</div>
            <div style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>{formatNy(data.now_ny)}</div>
          </div>

          <div>
            <div style={{ opacity: 0.7 }}>Current (last open)</div>
            <div style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>{formatNy(data.last_open_ny)}</div>
          </div>

          <div>
            <div style={{ opacity: 0.7 }}>Next open</div>
            <div style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>{formatNy(data.next_open_ny)}</div>
          </div>
        </div>
      )}
    </div>
  );
}
