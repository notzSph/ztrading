"use client";

import Link from "next/link";
import { type ComponentType, useEffect, useMemo, useState } from "react";
import {
  FaBalanceScale,
  FaBuilding,
  FaChartLine,
  FaExchangeAlt,
  FaFileAlt,
} from "react-icons/fa";

import GenericLineChart from "@/lib/ui/charts/lineChart";
import TradesDonut from "@/lib/ui/charts/tradesDonut";
import TickerLabel, { canonicalTicker } from "@/lib/ui/tickerLabel/tickerLabel";
import { buildAccountHref, buildInstrumentHref, buildMarketHref } from "@/lib/utils/instrument.utils";
import { DataPoints } from "@/lib/utils/types.utils";

import styles from "./dashboard.module.scss";

type DashboardUser = {
  id: number;
  username: string;
  profile_type: string;
  organization_id?: number | null;
  organization?: {
    name: string;
  } | null;
  is_organization_admin?: boolean;
  active_scope?: "personal" | "organization" | "combined";
  memberships?: Array<{
    organization_id: number;
    organization: {
      name: string;
    };
    is_organization_admin: boolean;
  }>;
};

type EquityPoint = {
  trade: number;
  time: string;
  value: number;
};

type PerformanceMetrics = Record<string, unknown> & {
  equity_curve?: EquityPoint[];
};

type PerformancePayload = {
  performance: Record<string, PerformanceMetrics>;
};

type InsiderDigest = {
  period: "daily" | "weekly";
  generated_at: string;
  digest_text: string;
  signals: InsiderSignal[];
  bars_count: number;
  signals_count: number;
  failures: string[];
};

type InsiderSignal = {
  ticker?: string;
  model?: string;
  timeframe?: string;
  direction?: string;
  signal_date?: string;
  computed?: Record<string, unknown>;
};

type InsiderOverview = {
  total_digests: number;
  daily_digests: number;
  weekly_digests: number;
  total_signals: number;
  latest_daily: InsiderDigest | null;
  latest_weekly: InsiderDigest | null;
};

type EntityRow = {
  name: string;
  href: string;
  netPnl: number;
  totalTrades: number;
  winRate: number;
};

type QuickLink = {
  title: string;
  href: string;
  description: string;
  Icon: ComponentType<{ size?: number }>;
};

const KPI_KEYS = [
  { key: "Total Trades", label: "Total Trades", format: "integer" },
  { key: "Win Rate (%)", label: "Win Rate", format: "percent" },
  { key: "Net PnL", label: "Net PnL", format: "pnl" },
] as const;

const TRADE_STAT_KEYS = [
  { key: "Avg Win", label: "Avg Win" },
  { key: "Avg Loss", label: "Avg Loss" },
  { key: "Max Win", label: "Max Win" },
  { key: "Max Loss", label: "Max Loss" },
] as const;

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function formatMetric(value: number | null, format: "integer" | "percent" | "pnl") {
  if (value == null) {
    return "—";
  }

  if (format === "integer") {
    return Math.round(value).toLocaleString();
  }

  if (format === "percent") {
    return `${value.toFixed(2)}%`;
  }

  const prefix = value > 0 ? "+" : "";
  return `${prefix}${value.toFixed(2)}`;
}

function formatTimestamp(value: string | undefined) {
  if (!value) {
    return "—";
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

const INSIDER_MODEL_LABELS: Record<string, string> = {
  ID: "Inside Day",
  IW: "Inside Week",
  "+RR": "Bullish Rounded Retest",
  "-RR": "Bearish Rounded Retest",
  "+RR Weekly": "Bullish Weekly Retest",
  "-RR Weekly": "Bearish Weekly Retest",
  "Bullish Zebra": "Bullish Zebra",
  "Bearish Zebra": "Bearish Zebra",
};

const INSIDER_TICK_SIZES: Record<string, number> = {
  EU: 0.00001, EG: 0.00001, EJ: 0.001, GU: 0.00001, GJ: 0.001, CAD: 0.00001, CHF: 0.00001, AU: 0.00001, UJ: 0.001, NZD: 0.00001, DXY: 0.005,
  EXY: 0.00001, BXY: 0.00001, AXY: 0.00001, CXY: 0.00001, SXY: 0.00001, JXY: 0.001, ZXY: 0.00001,
  ES: 0.25, NQ: 0.25, YM: 1, RTY: 0.1, FDAX: 0.5, FESX: 0.5, FIB: 5,
  GC: 0.1, SI: 0.005, HG: 0.0005, PL: 0.1, PA: 0.1, CL: 0.01, BRN: 0.01, NG: 0.001, RB: 0.0001,
  US: 0.03125, ZN: 0.015625, FGBL: 0.01, ZC: 0.25, ZW: 0.25, ZS: 0.25, ZM: 0.1, ZL: 0.01, CC: 1, CT: 0.01, KC: 0.05, HE: 0.025, LE: 0.025,
};

function formatLevel(ticker: string | undefined, value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }
  const rawTicker = (ticker ?? "").trim().toUpperCase();
  const tick = INSIDER_TICK_SIZES[rawTicker] ?? INSIDER_TICK_SIZES[canonicalTicker(ticker)];
  if (!tick) {
    return value.toFixed(5);
  }
  const decimals = (String(tick).split(".")[1] ?? "").length;
  const snapped = Math.round((value + Number.EPSILON) / tick) * tick;
  return snapped.toFixed(decimals);
}

function signalLevels(signal: InsiderSignal) {
  const computed = signal.computed ?? {};
  const timeframe = signal.timeframe === "W" ? ["PWH", "PWL"] : ["PDH", "PDL"];
  const levels = [
    [timeframe[0], formatLevel(signal.ticker, computed.previous_high ?? computed.d1_high)],
    [timeframe[1], formatLevel(signal.ticker, computed.previous_low ?? computed.d1_low)],
    ["Trigger", formatLevel(signal.ticker, computed.d3_level)],
    ["Price", formatLevel(signal.ticker, computed.price ?? computed.d2_close)],
  ] as const;
  return levels.filter(([, value]) => value !== null) as Array<readonly [string, string]>;
}

function dashboardSubtitle(user: DashboardUser) {
  if (user.active_scope === "combined") {
    return "This dashboard combines your personal accounts with business trades attributed to you.";
  }

  const isBusinessProfile = Boolean(user.organization_id && user.is_organization_admin);

  if (isBusinessProfile) {
    return "This dashboard reflects the same aggregate member scope used by the current analytics pages.";
  }

  if (user.organization_id) {
    return "This dashboard remains self-scoped and does not widen beyond the current member-level visibility rules.";
  }

  return "This dashboard summarizes your currently visible personal analytics and links into the deeper platform flows.";
}

function buildEntityRows(
  performance: Record<string, PerformanceMetrics>,
  hrefBuilder: (identifier: string) => string,
): EntityRow[] {
  return Object.entries(performance)
    .map(([name, metrics]) => ({
      name,
      href: hrefBuilder(name),
      netPnl: asNumber(metrics["Net PnL"]) ?? 0,
      totalTrades: asNumber(metrics["Total Trades"]) ?? 0,
      winRate: asNumber(metrics["Win Rate (%)"]) ?? 0,
    }))
    .filter((row) => row.name && row.totalTrades > 0)
    .sort((a, b) => {
      if (b.netPnl !== a.netPnl) {
        return b.netPnl - a.netPnl;
      }
      return b.totalTrades - a.totalTrades;
    })
    .slice(0, 5);
}

export default function DashboardConsole({
  initialUser,
}: {
  initialUser: DashboardUser;
}) {
  const apiBase = useMemo(
    () => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""),
    [],
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [overall, setOverall] = useState<PerformanceMetrics | null>(null);
  const [marketPerformance, setMarketPerformance] = useState<Record<string, PerformanceMetrics>>({});
  const [accountPerformance, setAccountPerformance] = useState<Record<string, PerformanceMetrics>>({});
  const [instrumentPerformance, setInstrumentPerformance] = useState<Record<string, PerformanceMetrics>>({});
  const [insiderOverview, setInsiderOverview] = useState<InsiderOverview | null>(null);
  const [insiderError, setInsiderError] = useState("");

  const subtitle = dashboardSubtitle(initialUser);
  const quickLinks = useMemo<QuickLink[]>(() => {
    const links: QuickLink[] = [
      {
        title: "Performance",
        href: "/performance",
        description: "Inspect the full grouped analytics surface.",
        Icon: FaChartLine,
      },
      {
        title: "Tradelog",
        href: "/tradelog",
        description: "Review trades and jump into entity drill-downs.",
        Icon: FaExchangeAlt,
      },
      {
        title: "Calendar",
        href: "/performance#daily-calendar",
        description: "Open the daily calendar and session review inside Performance.",
        Icon: FaFileAlt,
      },
      {
        title: "Correlations",
        href: "/correlations",
        description: "Run correlation studies inside the main shell.",
        Icon: FaBalanceScale,
      },
    ];

    if ((initialUser.memberships?.length ?? 0) > 0) {
      links.push({
        title: "Organization",
        href: "/businesses",
        description: "Open the current organization visibility workspace.",
        Icon: FaBuilding,
      });
    }

    return links;
  }, [initialUser.memberships]);

  useEffect(() => {
    const fetchPerformance = async (by: "market" | "account" | "symbol" | null) => {
      const res = await fetch(`${apiBase}/api/v1/performance`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          by,
          compact: true,
        }),
      });

      if (res.status === 401) {
        window.location.href = "/login";
        throw new Error("Unauthorized");
      }

      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `Could not load ${by ?? "dashboard"} performance`);
      }

      return (await res.json()) as PerformancePayload;
    };

    const fetchInsiderOverview = async () => {
      const res = await fetch(`${apiBase}/api/v1/insider/overview`, {
        credentials: "include",
        cache: "no-store",
      });

      if (res.status === 401) {
        window.location.href = "/login";
        throw new Error("Unauthorized");
      }
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || "Could not load zInsider overview");
      }
      return (await res.json()) as InsiderOverview;
    };

    const loadDashboard = async () => {
      try {
        if (!apiBase) {
          throw new Error("NEXT_PUBLIC_API_URL is not set");
        }

        setLoading(true);
        setError("");
        setInsiderError("");

        const performancePromise = Promise.all([
          fetchPerformance(null),
          fetchPerformance("market"),
          fetchPerformance("account"),
          fetchPerformance("symbol"),
        ]);
        const insiderPromise = fetchInsiderOverview()
          .then((value) => ({ value, error: "" }))
          .catch((nextError: Error) => ({
            value: null,
            error: nextError.message === "Unauthorized" ? "" : nextError.message,
          }));
        const [[overallPayload, marketPayload, accountPayload, instrumentPayload], insiderResult] = await Promise.all([
          performancePromise,
          insiderPromise,
        ]);

        setOverall(overallPayload.performance.All ?? null);
        setMarketPerformance(marketPayload.performance ?? {});
        setAccountPerformance(accountPayload.performance ?? {});
        setInstrumentPerformance(instrumentPayload.performance ?? {});
        setInsiderOverview(insiderResult.value);
        setInsiderError(insiderResult.error);
      } catch (nextError) {
        if ((nextError as Error).message !== "Unauthorized") {
          setError((nextError as Error).message);
        }
      } finally {
        setLoading(false);
      }
    };

    loadDashboard();
  }, [apiBase]);

  const kpis = useMemo(
    () =>
      KPI_KEYS.map(({ key, label, format }) => ({
        label,
        value: formatMetric(asNumber(overall?.[key]), format),
      })),
    [overall],
  );

  const equityCurve = useMemo<DataPoints | undefined>(() => {
    if (!overall?.equity_curve?.length) {
      return undefined;
    }

    return overall.equity_curve.map((point) => ({
      idx: point.trade,
      time: point.time,
      value: point.value,
    }));
  }, [overall]);

  const topInstruments = useMemo(
    () => buildEntityRows(instrumentPerformance, (identifier) => buildInstrumentHref(identifier)),
    [instrumentPerformance],
  );
  const topMarkets = useMemo(
    () => buildEntityRows(marketPerformance, (identifier) => buildMarketHref(identifier)),
    [marketPerformance],
  );
  const topAccounts = useMemo(
    () => buildEntityRows(accountPerformance, (identifier) => buildAccountHref(identifier)),
    [accountPerformance],
  );

  return (
    <main className={styles.page} data-loading={loading ? "true" : "false"}>
      <header className={styles.hero}>
        <span className={`${styles.eyebrow} uppercase`}>Dashboard</span>
        <div>
          <h1>Trading Console</h1>
          <p className={styles.heroCopy}>{subtitle}</p>
        </div>
      </header>

      {error ? <p className={styles.error} role="alert">{error}</p> : null}

      <section className={styles.section}>
        <span className={`${styles.sectionLabel} uppercase`}>Quick Access</span>
        <div className={styles.linksGrid}>
          {quickLinks.map(({ title, href, description, Icon }) => (
            <Link key={href} href={href} className={styles.linkCard}>
              <div className={styles.linkHeader}>
                <span className={styles.linkIcon}>
                  <Icon size={18} />
                </span>
                <h3>{title}</h3>
              </div>
              <p className={styles.linkCopy}>{description}</p>
              <span className={`${styles.linkCta} uppercase`}>Open {title}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className={`${styles.section} ${styles.dataSection}`}>
        <span className={`${styles.sectionLabel} uppercase`}>At A Glance</span>
        <div className={styles.kpiGrid}>
          {kpis.map((kpi) => (
            <article key={kpi.label} className={styles.kpiCard}>
              <span className={styles.kpiLabel}>{kpi.label}</span>
              <strong className={styles.kpiValue}>{kpi.value}</strong>
            </article>
          ))}
        </div>
      </section>

      <section className={`${styles.section} ${styles.dataSection}`}>
        <span className={`${styles.sectionLabel} uppercase`}>zInsider</span>
        {insiderError ? <p className={styles.error} role="alert">zInsider is unavailable: {insiderError}</p> : null}
        <div className={styles.insiderGrid}>
          <article className={`${styles.module} ${!insiderOverview?.latest_daily ? styles.compactEmptyModule : ""}`}>
            <div className={styles.moduleHeader}>
              <h2>Research Feed</h2>
              <p className={styles.moduleCopy}>Daily and weekly zInsider scans stored against your account.</p>
            </div>
            {insiderError ? null : insiderOverview?.latest_daily ? (
              <>
                <div className={styles.insiderSummary}>
                  <div>
                    <span className={`${styles.insiderStatus} uppercase`}>Latest scan</span>
                    <strong>{formatTimestamp(insiderOverview.latest_daily.generated_at)}</strong>
                  </div>
                  <div className={styles.insiderStats}>
                    <span><strong>{insiderOverview.latest_daily.signals_count}</strong> setups</span>
                    <span><strong>{insiderOverview.latest_daily.bars_count}</strong> bars</span>
                    <span><strong>{insiderOverview.daily_digests}</strong> daily runs</span>
                  </div>
                </div>
                {insiderOverview.latest_daily.signals.length ? (
                  <ul className={styles.signalGrid}>
                    {insiderOverview.latest_daily.signals.map((signal, index) => (
                      <li key={`${signal.ticker}-${signal.model}-${index}`} className={styles.signalCard}>
                        <div className={styles.signalHeader}>
                          <div>
                            <TickerLabel ticker={signal.ticker} className={styles.signalTicker} iconSize={24} />
                            <span className={`${styles.signalModel} uppercase`}>{INSIDER_MODEL_LABELS[signal.model ?? ""] ?? signal.model ?? "Setup"}</span>
                          </div>
                          <span className={styles.timeframe}>{signal.timeframe ?? "—"}</span>
                        </div>
                        <div className={styles.levelGrid}>
                          {signalLevels(signal).map(([label, value]) => (
                            <span key={label}><small className="uppercase">{label}</small><strong>{value}</strong></span>
                          ))}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={styles.emptyState}>No active setups were found in the latest scan.</p>
                )}
                {insiderOverview.latest_daily.failures.length ? (
                  <p className={styles.insiderWarning}>{insiderOverview.latest_daily.failures.length} scan failure(s) reported with the latest run.</p>
                ) : null}
              </>
            ) : (
              <p className={styles.emptyState}>No zInsider daily digest has arrived yet. Enable delivery after the receiver is deployed and a scan completes.</p>
            )}
          </article>
        </div>
      </section>

      <section className={`${styles.section} ${styles.dataSection}`}>
        <span className={`${styles.sectionLabel} uppercase`}>Analytics</span>
        <div className={styles.analyticsGrid}>
          <article className={`${styles.module} ${styles.primaryModule}`}>
            <div className={styles.moduleHeader}>
              <h2>Equity Curve</h2>
              <p className={styles.moduleCopy}>A compact view of cumulative net performance for the current visible scope.</p>
            </div>
            <div className={styles.chartShell}>
              {equityCurve ? (
                <GenericLineChart data={equityCurve} />
              ) : (
                <p className={styles.emptyState}>No equity curve is available yet for the current scope.</p>
              )}
            </div>
          </article>

          <article className={`${styles.module} ${styles.outcomesModule}`}>
            <div className={styles.moduleHeader}>
              <h2>Trade Outcomes</h2>
              <p className={styles.moduleCopy}>Won and lost trades for the current visible scope.</p>
            </div>
            <div className={`${styles.outcomesChart} flex-center-all`}>
              {overall ? (
                <TradesDonut
                  wonTrades={overall["Won Trades"]}
                  lostTrades={overall["Lost Trades"]}
                  winRate={overall["Win Rate (%)"]}
                />
              ) : (
                <p className={styles.emptyState}>No outcome summary is available yet for the current scope.</p>
              )}
            </div>
          </article>

          <article className={`${styles.module} ${styles.tradeStatsModule}`}>
            <div className={styles.moduleHeader}>
              <h2>Per-Trade Stats</h2>
              <p className={styles.moduleCopy}>Average and maximum results from the existing performance metrics.</p>
            </div>
            <dl className={styles.tradeStatsGrid}>
              {TRADE_STAT_KEYS.map(({ key, label }) => (
                <div key={key} className={`${styles.tradeStat} f-column`}>
                  <dt>{label}</dt>
                  <dd>{formatMetric(asNumber(overall?.[key]), "pnl")}</dd>
                </div>
              ))}
            </dl>
          </article>
        </div>
      </section>

      <section className={`${styles.section} ${styles.dataSection}`}>
        <span className={`${styles.sectionLabel} uppercase`}>Top Entities</span>
        <div className={styles.entityGrid}>
          <article className={styles.module}>
            <div className={styles.moduleHeader}>
              <h2>Top Instruments</h2>
              <p className={styles.moduleCopy}>Highest net PnL symbols in the current scope.</p>
            </div>
            <ul className={styles.entityList}>
              {topInstruments.length ? (
                topInstruments.map((row) => (
                  <li key={row.name} className={styles.entityRow}>
                    <Link href={row.href} className={styles.entityLink}>
                      <TickerLabel ticker={row.name} />
                    </Link>
                    <span className={styles.entityMeta}>
                      {row.totalTrades} trades · {formatMetric(row.netPnl, "pnl")}
                    </span>
                  </li>
                ))
              ) : (
                <li className={styles.emptyState}>No instrument breakdown is available yet.</li>
              )}
            </ul>
          </article>

          <article className={styles.module}>
            <div className={styles.moduleHeader}>
              <h2>Top Markets</h2>
              <p className={styles.moduleCopy}>Market-level leaders based on the existing grouped performance response.</p>
            </div>
            <ul className={styles.entityList}>
              {topMarkets.length ? (
                topMarkets.map((row) => (
                  <li key={row.name} className={styles.entityRow}>
                    <Link href={row.href} className={styles.entityLink}>
                      {row.name}
                    </Link>
                    <span className={styles.entityMeta}>
                      {row.totalTrades} trades · {formatMetric(row.netPnl, "pnl")}
                    </span>
                  </li>
                ))
              ) : (
                <li className={styles.emptyState}>No market breakdown is available yet.</li>
              )}
            </ul>
          </article>

          <article className={styles.module}>
            <div className={styles.moduleHeader}>
              <h2>Top Accounts</h2>
              <p className={styles.moduleCopy}>Account leaders for the same currently visible ownership scope.</p>
            </div>
            <ul className={styles.entityList}>
              {topAccounts.length ? (
                topAccounts.map((row) => (
                  <li key={row.name} className={styles.entityRow}>
                    <Link href={row.href} className={styles.entityLink}>
                      {row.name}
                    </Link>
                    <span className={styles.entityMeta}>
                      {row.totalTrades} trades · {formatMetric(row.netPnl, "pnl")}
                    </span>
                  </li>
                ))
              ) : (
                <li className={styles.emptyState}>No account breakdown is available yet.</li>
              )}
            </ul>
          </article>
        </div>
      </section>

      {loading ? (
        <section className={styles.statePanel} aria-live="polite" aria-busy="true">
          <h2>Loading dashboard</h2>
          <p className={styles.stateMessage}>Collecting the current summary view from the existing analytics endpoints.</p>
        </section>
      ) : null}

      {!loading && !overall ? (
        <section className={styles.statePanel}>
          <h2>No Analytics Yet</h2>
          <p className={styles.stateMessage}>
            This scope does not have enough trade data for a dashboard summary yet. The quick links above still
            take you into the current working flows, and Tradelog is the main place to import data.
          </p>
        </section>
      ) : null}
    </main>
  );
}
