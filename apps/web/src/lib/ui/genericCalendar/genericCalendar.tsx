"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Calendar from "react-calendar";
import UploadFileComponent from "@/lib/components/uploadFile/uploadFile";
import GenericBarChart, { type GenericBarChartDatum } from "@/lib/ui/charts/barChart";
import GenericOhlcChart, { TradeProps } from "@/lib/ui/charts/ohlcChart";
import TradeTile from "@/lib/ui/tradeTile/tradeTile";
import styles from "./genericCalendar.module.scss";
import { parseApiInstant } from "@/lib/utils/chart-time.utils";
import "react-calendar/dist/Calendar.css";

type DaySummary = { date: string; pnl: number; count: number };
type SummaryMap = Record<string, DaySummary>;
interface TileProps {
  date: Date;
  view: string;
}

type TimingMetrics = Record<string, unknown>;
type PerformanceResponse = Record<string, TimingMetrics>;
type PerformancePayload = {
  performance: PerformanceResponse;
};
type DrilldownGroup = "dayofweek" | "hour" | "month" | "duration_bucket";
type DrilldownSelection = {
  group: DrilldownGroup;
  title: string;
  value: string;
};
type DailyBarDatum = GenericBarChartDatum & {
  drilldown: DrilldownSelection;
};
type TimingDimension = "hour" | "dayofweek" | "month" | "duration_bucket";

// Matches your TradeRead API response shape (at least the fields we use)
type TradeRead = {
  id: string;
  account: string;
  market?: string | null;
  ticker: string;
  symbol?: string | null;
  name?: string | null;
  logo_url?: string | null;
  type: string;

  entry_time: string;
  exit_time: string;

  entry_price: number;
  exit_price: number;
  quantity: number;

  fees?: number;
  swap?: number;
  gross_pnl?: number;
  net_pnl?: number;
  cumulative_pnl?: number;
};

const mapApiTradeToTradeProps = (r: TradeRead): TradeProps => {
  const entry = parseApiInstant(r.entry_time, "entry_time");
  const exit = parseApiInstant(r.exit_time, "exit_time");

  return {
    id: r.id,
    account: r.account,
    market: r.market ?? null,
    ticker: r.ticker,
    symbol: r.symbol ?? null,
    name: r.name ?? null,
    logoUrl: r.logo_url ?? null,
    type: r.type,

    entryTime: entry.date,
    exitTime: exit.date,
    entryUnix: entry.unixSeconds,
    exitUnix: exit.unixSeconds,

    entryPrice: Number(r.entry_price),
    exitPrice: Number(r.exit_price),
    qty: Number(r.quantity),
    fees: Number(r.fees ?? 0),
    swap: Number(r.swap ?? 0),
    grossPnl: Number(r.gross_pnl ?? 0),
    netPnl: Number(r.net_pnl ?? 0),
    cumulativePnl: Number(r.cumulative_pnl ?? 0),
  };
};

// ✅ Use a stable day key in a chosen timezone (prevents "calendar shows but no values")
const TZ = "America/New_York"; // change to "America/New_York" if you want NY trading-day grouping

const DAY_ORDER = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

const MONTH_ORDER = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const DURATION_BUCKETS = [
  { label: "0-5m", lowerMinutes: 0, upperMinutes: 5 },
  { label: "5-15m", lowerMinutes: 5, upperMinutes: 15 },
  { label: "15-30m", lowerMinutes: 15, upperMinutes: 30 },
  { label: "30-60m", lowerMinutes: 30, upperMinutes: 60 },
  { label: "1-2h", lowerMinutes: 60, upperMinutes: 120 },
  { label: "2h+", lowerMinutes: 120, upperMinutes: null },
];
const DURATION_BUCKET_ORDER = DURATION_BUCKETS.map((bucket) => bucket.label);
const UTC_DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

const dayKey = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d); // "YYYY-MM-DD"

const tradeDayKey = (t: TradeRead) => {
  const raw = t.exit_time ?? t.entry_time; // choose which day "owns" pnl
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return null;
  return dayKey(dt);
};

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function formatHourLabel(hour: string) {
  const parsed = Number(hour);
  if (!Number.isFinite(parsed)) {
    return hour;
  }
  return `${String(parsed).padStart(2, "0")}:00`;
}

function formatPnl(value: number | null) {
  if (value == null) {
    return "—";
  }
  const prefix = value > 0 ? "+" : "";
  return `${prefix}${value.toFixed(2)}`;
}

function sortTimingEntries(
  key: "hour" | "dayofweek" | "month" | "duration_bucket",
  entries: Array<[string, TimingMetrics]>,
) {
  if (key === "hour") {
    return [...entries].sort((a, b) => Number(a[0]) - Number(b[0]));
  }

  const order =
    key === "dayofweek"
      ? DAY_ORDER
      : key === "month"
      ? MONTH_ORDER
      : DURATION_BUCKET_ORDER;

  return [...entries].sort(
    (a, b) => {
      const aIndex = order.indexOf(a[0]);
      const bIndex = order.indexOf(b[0]);
      return (
        (aIndex === -1 ? order.length : aIndex) -
        (bIndex === -1 ? order.length : bIndex)
      );
    },
  );
}

function findTopEntry(
  entries: Array<[string, TimingMetrics]>,
  metricKey: string,
) {
  return entries.reduce<[string, TimingMetrics] | null>((best, current) => {
    const currentValue = asNumber(current[1][metricKey]);
    if (currentValue == null) {
      return best;
    }

    if (!best) {
      return current;
    }

    const bestValue = asNumber(best[1][metricKey]);
    if (bestValue == null || currentValue > bestValue) {
      return current;
    }

    return best;
  }, null);
}

function getValidDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getDurationBucket(trade: TradeRead) {
  const entryDate = getValidDate(trade.entry_time);
  const exitDate = getValidDate(trade.exit_time);
  if (!entryDate || !exitDate) {
    return null;
  }

  const durationMinutes = (exitDate.getTime() - entryDate.getTime()) / 60000;
  if (!Number.isFinite(durationMinutes) || durationMinutes < 0) {
    return null;
  }

  const bucket = DURATION_BUCKETS.find(({ lowerMinutes, upperMinutes }) => {
    if (durationMinutes < lowerMinutes) {
      return false;
    }
    return upperMinutes == null || durationMinutes < upperMinutes;
  });

  return bucket?.label ?? null;
}

function tradeMatchesDrilldown(trade: TradeRead, drilldown: DrilldownSelection) {
  const entryDate = getValidDate(trade.entry_time);
  if (!entryDate && drilldown.group !== "duration_bucket") {
    return false;
  }

  if (drilldown.group === "dayofweek") {
    return UTC_DAY_NAMES[entryDate!.getUTCDay()] === drilldown.value;
  }

  if (drilldown.group === "hour") {
    return String(entryDate!.getUTCHours()) === drilldown.value;
  }

  if (drilldown.group === "month") {
    return MONTH_ORDER[entryDate!.getUTCMonth()] === drilldown.value;
  }

  return getDurationBucket(trade) === drilldown.value;
}

type DailyCalendarProps = {
  presentation?: "standalone" | "embedded";
  density?: "standard" | "compact";
  content?: "all" | "timing" | "calendar";
  userId?: number | null;
  allowImport?: boolean;
};

export default function DailyCalendar({
  presentation = "standalone",
  density = "standard",
  content = "all",
  userId = null,
  allowImport = true,
}: DailyCalendarProps) {
  const isEmbedded = presentation === "embedded";
  const isCompact = density === "compact";
  const showTiming = content !== "calendar";
  const showCalendar = content !== "timing";
  const apiBase = useMemo(
    () => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""),
    []
  );

  const TRADES_ENDPOINT = useMemo(() => {
    if (!apiBase) return "";

    const url = new URL(`${apiBase}/api/v1/trades`);
    if (userId != null) {
      url.searchParams.set("user_id", String(userId));
    }
    return url.toString();
  }, [apiBase, userId]);
  const IMPORT_ENDPOINT = useMemo(
    () => (apiBase ? `${apiBase}/api/v1/trades/import` : ""),
    [apiBase]
  );

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [fileName, setFileName] = useState("");
  const [csvData, setCsvData] = useState<string | null>(null);

  const [trades, setTrades] = useState<TradeRead[]>([]);
  const [summary, setSummary] = useState<SummaryMap>({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [timingLoading, setTimingLoading] = useState(true);
  const [timingError, setTimingError] = useState("");
  const [hourPerformance, setHourPerformance] = useState<PerformanceResponse>({});
  const [dayPerformance, setDayPerformance] = useState<PerformanceResponse>({});
  const [monthPerformance, setMonthPerformance] = useState<PerformanceResponse>({});
  const [durationPerformance, setDurationPerformance] = useState<PerformanceResponse>({});
  const [timingDimension, setTimingDimension] = useState<TimingDimension>("hour");

  const [activeStart, setActiveStart] = useState<Date>(new Date());

  // modal state
  const [isOpen, setIsOpen] = useState(false);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [selectedTrade, setSelectedTrade] = useState<TradeProps | null>(null);
  const [drilldown, setDrilldown] = useState<DrilldownSelection | null>(null);
  const [drilldownTrade, setDrilldownTrade] = useState<TradeProps | null>(null);
  const dialogOpen = isOpen || drilldown !== null;

  useEffect(() => {
    if (!dialogOpen) return;

    const previousFocus = document.activeElement as HTMLElement | null;
    const focusFrame = requestAnimationFrame(() => {
      document.querySelector<HTMLElement>("[role='dialog'] button")?.focus();
    });
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setIsOpen(false);
      setSelectedTrade(null);
      setDrilldown(null);
      setDrilldownTrade(null);
    };

    document.addEventListener("keydown", closeOnEscape);
    return () => {
      cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", closeOnEscape);
      previousFocus?.focus();
    };
  }, [dialogOpen]);

  const activeMonthLabel = useMemo(
    () =>
      new Intl.DateTimeFormat("en-US", {
        month: "long",
        year: "numeric",
      }).format(activeStart),
    [activeStart],
  );

  const computeSummary = (list: TradeRead[]): SummaryMap => {
    const map: SummaryMap = {};
    for (const t of list) {
      const key = tradeDayKey(t);
      if (!key) continue;

      if (!map[key]) map[key] = { date: key, pnl: 0, count: 0 };
      map[key].count += 1;

      const pnl = Number(t.net_pnl ?? 0);
      map[key].pnl += Number.isFinite(pnl) ? pnl : 0;
    }
    return map;
  };

  const fetchTradesList = async () => {
    if (!TRADES_ENDPOINT) {
      throw new Error("NEXT_PUBLIC_API_URL is not set");
    }

    const res = await fetch(TRADES_ENDPOINT, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
    });

    if (res.status === 401) {
      window.location.href = "/login";
      throw new Error("Unauthorized");
    }

    if (!res.ok) {
      const txt = await res.text();
      throw new Error(txt || res.statusText);
    }

    return (await res.json()) as TradeRead[];
  };

  const fetchGroupedPerformance = async (
    by: "hour" | "dayofweek" | "month" | "duration_bucket",
  ) => {
    if (!apiBase) {
      throw new Error("NEXT_PUBLIC_API_URL is not set");
    }

    const res = await fetch(`${apiBase}/api/v1/performance`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({
        by,
        compact: true,
        user_id: userId,
      }),
    });

    if (res.status === 401) {
      window.location.href = "/login";
      throw new Error("Unauthorized");
    }

    if (!res.ok) {
      const txt = await res.text();
      throw new Error(txt || res.statusText);
    }

    return (await res.json()) as PerformancePayload;
  };

  const loadDailyWorkspace = async () => {
    setError("");
    setTimingError("");
    setLoading(true);
    setTimingLoading(true);

    try {
      const list = await fetchTradesList();
      setTrades(list);
      setSummary(list.length ? computeSummary(list) : {});

      if (!list.length) {
        setHourPerformance({});
        setDayPerformance({});
        setMonthPerformance({});
        setDurationPerformance({});
        return;
      }

      try {
        const [hourPayload, dayPayload, monthPayload, durationPayload] = await Promise.all([
          fetchGroupedPerformance("hour"),
          fetchGroupedPerformance("dayofweek"),
          fetchGroupedPerformance("month"),
          fetchGroupedPerformance("duration_bucket"),
        ]);

        setHourPerformance(hourPayload.performance ?? {});
        setDayPerformance(dayPayload.performance ?? {});
        setMonthPerformance(monthPayload.performance ?? {});
        setDurationPerformance(durationPayload.performance ?? {});
      } catch (timingFetchError) {
        if ((timingFetchError as Error).message !== "Unauthorized") {
          setHourPerformance({});
          setDayPerformance({});
          setMonthPerformance({});
          setDurationPerformance({});
          setTimingError(`Timing analytics error: ${(timingFetchError as Error).message}`);
        }
      }
    } catch (e) {
      if ((e as Error).message !== "Unauthorized") {
        setTrades([]);
        setSummary({});
        setHourPerformance({});
        setDayPerformance({});
        setMonthPerformance({});
        setDurationPerformance({});
        setError(`Fetch error: ${(e as Error).message}`);
      }
    } finally {
      setLoading(false);
      setTimingLoading(false);
    }
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError("");

    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);

    const reader = new FileReader();
    reader.onload = () => setCsvData(reader.result as string);
    reader.onerror = () => setError("Failed to read file.");
    reader.readAsText(file);
  };

  const importCsvToDb = async () => {
    setError("");

    if (!csvData) {
      setError("Please select a CSV file first.");
      return;
    }
    if (!IMPORT_ENDPOINT) {
      setError("NEXT_PUBLIC_API_URL is not set");
      return;
    }

    setLoading(true);

    try {
      const res = await fetch(IMPORT_ENDPOINT, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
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

      // after import, refresh from DB
      await loadDailyWorkspace();
    } catch (e) {
      setError(`Import error: ${(e as Error).message}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDailyWorkspace();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // trades for selected day
  const dayTradeProps: TradeProps[] = useMemo(() => {
    if (!selectedDay) return [];
    return trades
      .filter((t) => tradeDayKey(t) === selectedDay)
      .map(mapApiTradeToTradeProps);
  }, [trades, selectedDay]);
  const drilldownTradeProps: TradeProps[] = useMemo(() => {
    if (!drilldown) return [];
    return trades
      .filter((trade) => tradeMatchesDrilldown(trade, drilldown))
      .map(mapApiTradeToTradeProps);
  }, [trades, drilldown]);
  const tradeDaysCount = useMemo(() => Object.keys(summary).length, [summary]);
  const sortedHourEntries = useMemo(
    () => sortTimingEntries("hour", Object.entries(hourPerformance)),
    [hourPerformance],
  );
  const sortedDayEntries = useMemo(
    () => sortTimingEntries("dayofweek", Object.entries(dayPerformance)),
    [dayPerformance],
  );
  const sortedMonthEntries = useMemo(
    () => sortTimingEntries("month", Object.entries(monthPerformance)),
    [monthPerformance],
  );
  const sortedDurationEntries = useMemo(
    () => sortTimingEntries("duration_bucket", Object.entries(durationPerformance)),
    [durationPerformance],
  );

  const bestSession = useMemo(() => {
    const values = Object.values(summary);
    if (!values.length) {
      return null;
    }

    return values.reduce((best, current) =>
      current.pnl > best.pnl ? current : best,
    );
  }, [summary]);

  const bestDay = useMemo(
    () => findTopEntry(sortedDayEntries, "Net PnL"),
    [sortedDayEntries],
  );
  const bestHour = useMemo(
    () => findTopEntry(sortedHourEntries, "Net PnL"),
    [sortedHourEntries],
  );
  const busiestHour = useMemo(
    () => findTopEntry(sortedHourEntries, "Total Trades"),
    [sortedHourEntries],
  );

  const summaryCards = useMemo(
    () => [
      {
        label: "Most Profitable Day",
        value: bestDay?.[0] ?? "—",
        meta: bestDay
          ? `${formatPnl(asNumber(bestDay[1]["Net PnL"]))} · ${
              Math.round(asNumber(bestDay[1]["Total Trades"]) ?? 0)
            } trades`
          : "No timing data yet",
      },
      {
        label: "Most Profitable Hour",
        value: bestHour ? formatHourLabel(bestHour[0]) : "—",
        meta: bestHour
          ? `${formatPnl(asNumber(bestHour[1]["Net PnL"]))} · ${
              Math.round(asNumber(bestHour[1]["Total Trades"]) ?? 0)
            } trades`
          : "No timing data yet",
      },
      {
        label: "Busiest Hour",
        value: busiestHour ? formatHourLabel(busiestHour[0]) : "—",
        meta: busiestHour
          ? `${Math.round(asNumber(busiestHour[1]["Total Trades"]) ?? 0)} trades · ${formatPnl(
              asNumber(busiestHour[1]["Net PnL"]),
            )}`
          : "No timing data yet",
      },
      {
        label: "Best Session",
        value: bestSession?.date ?? "—",
        meta: bestSession
          ? `${formatPnl(bestSession.pnl)} · ${bestSession.count} trades`
          : "No calendar sessions yet",
      },
    ],
    [bestDay, bestHour, busiestHour, bestSession],
  );

  const openDrilldown = (datum: GenericBarChartDatum) => {
    const nextDrilldown = (datum as DailyBarDatum).drilldown;
    if (!nextDrilldown) {
      return;
    }

    setDrilldown(nextDrilldown);
    setDrilldownTrade(null);
    setSelectedDay(null);
    setSelectedTrade(null);
    setIsOpen(false);
  };

  const closeDrilldown = () => {
    setDrilldown(null);
    setDrilldownTrade(null);
  };

  const hourlyPnlData = useMemo<DailyBarDatum[]>(
    () =>
      sortedHourEntries.map(([hour, metrics]) => {
        const value = asNumber(metrics["Net PnL"]) ?? 0;
        const label = formatHourLabel(hour);
        return {
          name: label,
          value,
          color: value >= 0 ? "#53d7c1" : "#ff7da8",
          drilldown: {
            group: "hour",
            title: `Trades for ${label}`,
            value: hour,
          },
        };
      }),
    [sortedHourEntries],
  );

  const weekdayPnlData = useMemo<DailyBarDatum[]>(
    () =>
      sortedDayEntries.map(([day, metrics]) => {
        const value = asNumber(metrics["Net PnL"]) ?? 0;
        return {
          name: day.slice(0, 3),
          value,
          color: value >= 0 ? "#53d7c1" : "#ff7da8",
          drilldown: {
            group: "dayofweek",
            title: `Trades for ${day}`,
            value: day,
          },
        };
      }),
    [sortedDayEntries],
  );

  const monthlyPnlData = useMemo<DailyBarDatum[]>(
    () =>
      sortedMonthEntries.map(([month, metrics]) => {
        const value = asNumber(metrics["Net PnL"]) ?? 0;
        return {
          name: month.slice(0, 3),
          value,
          color: value >= 0 ? "#53d7c1" : "#ff7da8",
          drilldown: {
            group: "month",
            title: `Trades for ${month}`,
            value: month,
          },
        };
      }),
    [sortedMonthEntries],
  );

  const durationPnlData = useMemo<DailyBarDatum[]>(
    () =>
      sortedDurationEntries.map(([bucket, metrics]) => {
        const value = asNumber(metrics["Net PnL"]) ?? 0;
        return {
          name: bucket,
          value: Math.abs(value),
          displayValue: value,
          color: value >= 0 ? "#53d7c1" : "#ff7da8",
          drilldown: {
            group: "duration_bucket",
            title: `Trades for ${bucket}`,
            value: bucket,
          },
        };
      }),
    [sortedDurationEntries],
  );

  const timingView = useMemo(() => {
    const views: Record<TimingDimension, {
      title: string;
      description: string;
      empty: string;
      data: DailyBarDatum[];
      horizontal?: boolean;
    }> = {
      hour: {
        title: "Profitability By Hour",
        description: "Net PnL grouped by entry hour for the current visible scope.",
        empty: "No hourly timing analytics are available for the current scope.",
        data: hourlyPnlData,
      },
      dayofweek: {
        title: "Profitability By Weekday",
        description: "Net PnL grouped by entry weekday for the current visible scope.",
        empty: "No weekday timing analytics are available for the current scope.",
        data: weekdayPnlData,
      },
      month: {
        title: "Profitability By Month",
        description: "Net PnL grouped by entry month for the current visible scope.",
        empty: "No monthly analytics are available for the current scope.",
        data: monthlyPnlData,
      },
      duration_bucket: {
        title: "Profitability By Trade Duration",
        description: "Net PnL grouped by the existing canonical holding-time buckets.",
        empty: "No duration-bucket analytics are available for the current scope.",
        data: durationPnlData,
        horizontal: true,
      },
    };

    return views[timingDimension];
  }, [durationPnlData, hourlyPnlData, monthlyPnlData, timingDimension, weekdayPnlData]);

  const tileContent = ({ date, view }: TileProps) => {
    if (view !== "month") return null;

    const key = dayKey(date);
    const day = summary[key];
    if (!day) return null;

    return (
      <div className={styles.summary}>
        <div className={styles.count}>{day.count} trades</div>
        <div className={`${styles.pnl} ${day.pnl >= 0 ? styles.profit : styles.loss}`}>
          {day.pnl >= 0 ? "+" : ""}
          {day.pnl.toFixed(2)}$
        </div>
      </div>
    );
  };

  const onClickDay = (date: Date) => {
    const key = dayKey(date);
    setSelectedDay(key);
    setSelectedTrade(null);
    setDrilldown(null);
    setDrilldownTrade(null);
    setIsOpen(true);
  };

  if (loading) {
    return (
      <section
        id={content === "calendar" ? "daily-calendar" : "timing-analysis"}
        className={`${styles.page} ${isEmbedded ? styles.embedded : ""} ${isCompact ? styles.compact : ""}`}
        aria-label="Daily analytics"
      >
        <div className={styles.statePanel}>Loading daily analytics...</div>
      </section>
    );
  }

  const hasTrades = trades.length > 0;

  return (
    <section
      id={content === "calendar" ? "daily-calendar" : "timing-analysis"}
      className={`${styles.page} ${isEmbedded ? styles.embedded : ""} ${isCompact ? styles.compact : ""}`}
      aria-labelledby={isCompact ? undefined : "daily-analytics-title"}
      aria-label={isCompact ? "Daily performance snapshot" : undefined}
    >
      {isCompact ? null : (
      <header className={isEmbedded ? styles.embeddedHeader : styles.hero}>
        <span className={styles.eyebrow}>{content === "timing" ? "Breakdown" : "Daily"}</span>
        <div>
          {isEmbedded ? (
            <h2 id="daily-analytics-title">
              {content === "timing" ? "Timing Analysis" : "Daily Analytics"}
            </h2>
          ) : (
            <h1 id="daily-analytics-title">Daily Calendar</h1>
          )}
          <p className={styles.heroCopy}>
            {content === "timing"
              ? "Compare profitability across trading hours, weekdays, months, and holding periods."
              : content === "calendar"
                ? "Review the compact calendar snapshot and drill into each trading session."
                : "Review daily trade distribution, timing performance, and drill into each session without leaving Performance."}
          </p>
        </div>
        {!isEmbedded ? (
          <div className={`${styles.metaRow} f-row f-wrap`}>
            <span className={styles.metaPill}>{activeMonthLabel}</span>
            <span className={styles.metaPill}>{trades.length} trades loaded</span>
            <span className={styles.metaPill}>{tradeDaysCount} active sessions</span>
          </div>
        ) : null}
      </header>
      )}

      {!hasTrades ? (
        <section className={styles.statePanel}>
          <div>
            <h2>Daily Performance Data</h2>
            <p className={styles.stateMessage}>
              {allowImport
                ? "Import a trade file to populate the calendar with daily PnL summaries and drill into each session."
                : "No daily performance data was found for the selected business user."}
            </p>
          </div>

          {error && <p className={styles.error}>{error}</p>}

          {allowImport ? (
            <>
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
                onUpdate={importCsvToDb}
              />
            </>
          ) : null}
        </section>
      ) : (
        <>
          <div className={showCalendar ? styles.calendarOverview : undefined}>
            {showCalendar ? (
              <section className={styles.section} aria-label="Performance highlights">
              {isCompact ? null : <span className={styles.sectionLabel}>Highlights</span>}
              <div className={styles.summaryGrid}>
                {summaryCards.map((card) => (
                  <article key={card.label} className={styles.summaryCard}>
                    <span className={styles.summaryLabel}>{card.label}</span>
                    <strong className={styles.summaryValue}>{card.value}</strong>
                    <span className={styles.summaryMeta}>{card.meta}</span>
                  </article>
                ))}
              </div>
            </section>
          ) : null}

          <div className={`${styles.workspaceGrid} ${!showCalendar ? styles.timingOnly : ""} ${!showTiming ? styles.calendarOnly : ""}`}>
            {showTiming ? (
              <section className={`${styles.section} ${styles.timingSection}`}>
                <div className={`${styles.timingToolbar} f-row j-between a-end f-wrap`}>
                  <label className={`${styles.timingField} f-column`} htmlFor="timing-dimension">
                    <span className={styles.sectionLabel}>Profitability By</span>
                    <select
                      id="timing-dimension"
                      value={timingDimension}
                      onChange={(event) => setTimingDimension(event.target.value as TimingDimension)}
                    >
                      <option value="hour">Hour</option>
                      <option value="dayofweek">Weekday</option>
                      <option value="month">Month</option>
                      <option value="duration_bucket">Trade Duration</option>
                    </select>
                  </label>
                  <p className={styles.timingHelp}>
                    Bars show existing grouped net PnL; select a bar to inspect the matching trades.
                  </p>
                </div>
                {timingError ? <p className={styles.error}>{timingError}</p> : null}
                {timingLoading ? (
                  <div className={styles.statePanel}>
                    <h2>Loading timing analytics</h2>
                    <p className={styles.stateMessage}>
                      Loading the existing grouped performance datasets once for local view switching.
                    </p>
                  </div>
                ) : (
                  <article className={styles.analyticsModule}>
                    <div className={`${styles.moduleHeader} f-column`}>
                      <h2>{timingView.title}</h2>
                      <p className={styles.moduleCopy}>{timingView.description}</p>
                    </div>
                    <div className={styles.analyticsChartShell}>
                      {timingView.data.length ? (
                        <GenericBarChart
                          data={timingView.data}
                          onBarClick={openDrilldown}
                          orientation={timingView.horizontal ? "horizontal" : undefined}
                          yAxisWidth={timingView.horizontal ? 78 : undefined}
                        />
                      ) : (
                        <p className={styles.emptyState}>{timingView.empty}</p>
                      )}
                    </div>
                  </article>
                )}
              </section>
            ) : null}

            {showCalendar ? (
              <section className={`${styles.section} ${styles.calendarSection}`}>
                <span className={styles.sectionLabel}>{isCompact ? "Trading calendar" : "Calendar"}</span>
                <div className={styles.calendarPanel}>
                  {error && <p className={styles.error}>{error}</p>}

                  <div className={styles.calendarFrame}>
                    <Calendar
                      className={styles.calendar}
                      showFixedNumberOfWeeks
                      activeStartDate={activeStart}
                      onActiveStartDateChange={({ activeStartDate }) => setActiveStart(activeStartDate!)}
                      tileContent={tileContent}
                      onClickDay={onClickDay}
                    />
                  </div>
                </div>
              </section>
            ) : null}
          </div>
          </div>

          {showCalendar && isOpen && selectedDay && (
            <div className={styles.modalOverlay} onClick={() => setIsOpen(false)}>
              <div className={styles.modal} role="dialog" aria-modal="true" aria-label={`Trades for ${selectedDay}`} onClick={(e) => e.stopPropagation()}>
                <div className={styles.modalHeader}>
                  <div>
                    <b>Trades for:</b> {selectedDay}
                    <div className={styles.modalMeta}>{dayTradeProps.length} trades in the selected session</div>
                  </div>
                  <button type="button" className={styles.closeButton} onClick={() => setIsOpen(false)}>
                    Close
                  </button>
                </div>

                {!selectedTrade ? (
                  <div className={`${styles.modalBody} ${styles.tradeListShell}`}>
                    <div className={styles.tradeListContent}>
                      <div className={`${styles.tradeHeader} w-100 f-row a-center py-2`}>
                        <div className="w-30"><b>Instrument @ Entry Time</b></div>
                        <div className="w-60 f-row j-between pr-5">
                          <p className="w-20 px-3"><b>Account</b></p>
                          <p className="w-20 px-3"><b>Type</b></p>
                          <p className="w-20 px-3"><b>Qty</b></p>
                          <p className="w-20 px-3"><b>Net Pnl</b></p>
                          <p className="w-20 px-3"><b>Aggregate Pnl</b></p>
                        </div>
                        <div className="w-10" aria-hidden="true" />
                      </div>

                      {dayTradeProps.length === 0 ? (
                        <p className={styles.emptyState}>No trades for this day.</p>
                      ) : (
                        dayTradeProps.map((t) => (
                          <TradeTile
                            key={t.id}
                            trade={t}
                            label="Analyze"
                            onClick={() => setSelectedTrade(t)}
                          />
                        ))
                      )}
                    </div>
                  </div>
                ) : (
                  <div className={`${styles.modalBody} ${styles.chartView}`}>
                    <button type="button" className={styles.backButton} onClick={() => setSelectedTrade(null)}>
                      Back to list
                    </button>

                    <div className={styles.chartShell}>
                      <GenericOhlcChart trades={[selectedTrade]} symbol={selectedTrade.symbol} />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {showTiming && drilldown ? (
            <div className={styles.modalOverlay} onClick={closeDrilldown}>
              <div className={styles.modal} role="dialog" aria-modal="true" aria-label={drilldown.title} onClick={(e) => e.stopPropagation()}>
                <div className={styles.modalHeader}>
                  <div>
                    <b>{drilldown.title}</b>
                    <div className={styles.modalMeta}>
                      {drilldownTradeProps.length} trades in this filtered view
                    </div>
                  </div>
                  <button type="button" className={styles.closeButton} onClick={closeDrilldown}>
                    Close
                  </button>
                </div>

                {!drilldownTrade ? (
                  <div className={`${styles.modalBody} ${styles.tradeListShell}`}>
                    <div className={styles.tradeListContent}>
                      <div className={`${styles.tradeHeader} w-100 f-row a-center py-2`}>
                        <div className="w-30"><b>Instrument @ Entry Time</b></div>
                        <div className="w-60 f-row j-between pr-5">
                          <p className="w-20 px-3"><b>Account</b></p>
                          <p className="w-20 px-3"><b>Type</b></p>
                          <p className="w-20 px-3"><b>Qty</b></p>
                          <p className="w-20 px-3"><b>Net Pnl</b></p>
                          <p className="w-20 px-3"><b>Aggregate Pnl</b></p>
                        </div>
                        <div className="w-10" aria-hidden="true" />
                      </div>

                      {drilldownTradeProps.length === 0 ? (
                        <p className={styles.emptyState}>No trades match this bar.</p>
                      ) : (
                        drilldownTradeProps.map((trade) => (
                          <TradeTile
                            key={`${trade.id}-${trade.exitUnix}-${trade.qty}`}
                            trade={trade}
                            label="Analyze"
                            onClick={() => setDrilldownTrade(trade)}
                          />
                        ))
                      )}
                    </div>
                  </div>
                ) : (
                  <div className={`${styles.modalBody} ${styles.chartView}`}>
                    <button type="button" className={styles.backButton} onClick={() => setDrilldownTrade(null)}>
                      Back to list
                    </button>

                    <div className={styles.chartShell}>
                      <GenericOhlcChart trades={[drilldownTrade]} symbol={drilldownTrade.symbol} />
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
