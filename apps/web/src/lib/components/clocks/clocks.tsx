// components/TradingHoursHeader.tsx
"use client";
import { useEffect, useState } from "react";
import { FaClock } from "react-icons/fa";

type Zone = { label: string; tz: string };

const ZONES: Zone[] = [
  { label: "New York",   tz: "America/New_York" },
  { label: "London",     tz: "Europe/London" },
  { label: "Frankfurt",  tz: "Europe/Berlin" },
  { label: "Tokyo",      tz: "Asia/Tokyo" },
];

export default function TradingHoursHeader() {
  // holds real time once mounted
  const [now, setNow] = useState<Date>(new Date());
  // flip to true in useEffect so we know we’re in a mounted client
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <header className="w-100 j-between f-row a-center bg-gray-900 text-white px-5 py-4">
      <div className="w-15">
        
      </div>
      <ul className="w-85 j-between f-row j-center a-center p-5">
        {ZONES.map((z) => {
          // only format once we’ve actually mounted
          const timeStr = mounted
            ? new Intl.DateTimeFormat("en-US", {
                hour:   "2-digit",
                minute: "2-digit",
                second: "2-digit",
                hour12: true,
                timeZone: z.tz,
              }).format(now)
            : "--:--:--";

          return (
            <li className=" f-row a-center j-center" key={z.tz}>
            <FaClock width={100} />
            <h3 className="ml-3 mr-4">{z.label}:</h3> <h3>{timeStr}</h3>
          </li>
          );
        })}
      </ul>
    </header>
  );
}
