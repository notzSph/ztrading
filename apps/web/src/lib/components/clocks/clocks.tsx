// components/TradingHoursHeader.tsx
"use client";
import { useEffect, useState } from "react";
import { FaClock } from "react-icons/fa";
import styles from "./clocks.module.scss";

type Zone = { label: string; tz: string };

const ZONES: Zone[] = [
  { label: "New York",   tz: "America/New_York" },
  { label: "London",     tz: "Europe/London" },
  { label: "Frankfurt",  tz: "Europe/Berlin" },
  { label: "Tokyo",      tz: "Asia/Tokyo" },
];

export default function TradingHoursHeader() {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <header className={styles.header}>
      <div className={styles.labelBlock}>
        <span className={styles.eyebrow}>Live Session Time</span>
        <h3 className={styles.heading}>Market Clocks</h3>
      </div>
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
            <li className={styles.clockCard} key={z.tz}>
              <span className={styles.clockIcon}>
                <FaClock />
              </span>
              <div className={styles.clockInfo}>
                <span className={styles.zoneLabel}>{z.label}</span>
                <strong className={styles.zoneValue}>{timeStr}</strong>
              </div>
            </li>
          );
        })}
      </ul>
    </header>
  );
}
