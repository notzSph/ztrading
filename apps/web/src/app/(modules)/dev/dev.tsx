"use client";

import { useEffect, useState } from "react";

import { apiUrl } from "@/lib/utils/api.utils";
import styles from "./dev.module.scss";

type Resp = {
  now_ny: string;
  last_open_ny: string;
  next_open_ny: string;
};

export default function DevClient() {
  const [data, setData] = useState<Resp | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const run = async () => {
      try {
        const res = await fetch(apiUrl("/api/v1/ta/ny"), { cache: "no-store" });
        if (!res.ok) throw new Error(`API error ${res.status}`);

        setData((await res.json()) as Resp);
      } catch (error: unknown) {
        setErr(error instanceof Error ? error.message : "Unknown error");
      }
    };

    run();
  }, []);

  const rows = data
    ? [
        { label: "Now (NY)", value: data.now_ny },
        { label: "Current (last open)", value: data.last_open_ny },
        { label: "Next open", value: data.next_open_ny },
      ]
    : [];

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <span className={`${styles.eyebrow} uppercase`}>Developer utility</span>
        <h1>Session Opens (NY)</h1>
        <p className={styles.copy}>
          Inspect the current, previous, and next New York session timestamps returned by the TA endpoint.
        </p>
      </header>

      <section className={styles.panel} aria-live="polite" aria-busy={!data && !err}>
        {err ? <p className={`${styles.state} ${styles.error}`} role="alert">{err}</p> : null}
        {!err && !data ? <p className={styles.state}>Loading session times…</p> : null}
        {data ? (
          <div className={styles.timeGrid}>
            {rows.map((row) => (
              <div key={row.label} className={styles.timeCard}>
                <span className={styles.label}>{row.label}</span>
                <strong className={styles.value}>{row.value}</strong>
              </div>
            ))}
          </div>
        ) : null}
      </section>
    </main>
  );
}
