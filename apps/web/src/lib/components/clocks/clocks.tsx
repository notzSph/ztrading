// components/TradingHoursHeader.tsx
"use client";
import { useEffect, useState } from "react";
import styles from "./clocks.module.scss";

type Zone = { label: string; tz: string; tone: "newYork" | "london" | "frankfurt" | "tokyo" };

const ZONES: Zone[] = [
  { label: "New York",   tz: "America/New_York", tone: "newYork" },
  { label: "London",     tz: "Europe/London", tone: "london" },
  { label: "Frankfurt",  tz: "Europe/Berlin", tone: "frankfurt" },
  { label: "Tokyo",      tz: "Asia/Tokyo", tone: "tokyo" },
];

export default function TradingHoursHeader() {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <header className={styles.header} aria-label="Market clocks">
      <ul className={styles.clockGrid}>
        {ZONES.map((z) => {
          const timeStr = now
            ? new Intl.DateTimeFormat("en-US", {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
                hour12: true,
                timeZone: z.tz,
              }).format(now)
            : "--:--:--";

          return (
            <li className={`${styles.clockCard} ${styles[z.tone]} a-center`} key={z.tz}>

                <span className={styles.zoneLabel}>{z.label}</span>
                <strong className={styles.zoneValue}>{timeStr}</strong>
            </li>
          );
        })}
      </ul>
    </header>
  );
}
