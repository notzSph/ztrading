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

import GenericBarChart from "@/lib/ui/charts/barChart";
import GenericLineChart from "@/lib/ui/charts/lineChart";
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
  { key: "Avg Win", label: "Avg Win", format: "pnl" },
  { key: "Avg Loss", label: "Avg Loss", format: "pnl" },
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

function scopeLabels(user: DashboardUser) {
  if (user.active_scope === "combined") {
    return {
      scope: "Combined personal + business scope",
      subtitle:
        "This dashboard combines your personal accounts with business trades attributed to you.",
    };
  }

  const isBusinessProfile = Boolean(user.organization_id && user.is_organization_admin);
  const organizationName = user.organization?.name ?? null;

  if (isBusinessProfile) {
    return {
      scope: organizationName ? `${organizationName} member aggregate` : "Organization member aggregate",
      subtitle:
        "This dashboard reflects the same aggregate member scope used by the current analytics pages.",
    };
  }

  if (user.organization_id) {
    return {
      scope: organizationName ? `${organizationName} member self scope` : "Organization member self scope",
      subtitle:
        "This dashboard remains self-scoped and does not widen beyond the current member-level visibility rules.",
    };
  }

  return {
    scope: "Personal trading scope",
    subtitle:
      "This dashboard summarizes your currently visible personal analytics and links into the deeper platform flows.",
  };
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

  const { scope, subtitle } = scopeLabels(initialUser);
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
        title: "Daily",
        href: "/daily",
        description: "Open the daily calendar and session review flow.",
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

    const loadDashboard = async () => {
      try {
        if (!apiBase) {
          throw new Error("NEXT_PUBLIC_API_URL is not set");
        }

        setLoading(true);
        setError("");

        const [overallPayload, marketPayload, accountPayload, instrumentPayload] = await Promise.all([
          fetchPerformance(null),
          fetchPerformance("market"),
          fetchPerformance("account"),
          fetchPerformance("symbol"),
        ]);

        setOverall(overallPayload.performance.All ?? null);
        setMarketPerformance(marketPayload.performance ?? {});
        setAccountPerformance(accountPayload.performance ?? {});
        setInstrumentPerformance(instrumentPayload.performance ?? {});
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

  const outcomeData = useMemo(
    () => [
      { name: "Won", value: asNumber(overall?.["Won Trades"]) ?? 0, color: "#53d7c1" },
      { name: "Lost", value: asNumber(overall?.["Lost Trades"]) ?? 0, color: "#ff7da8" },
      { name: "Total", value: asNumber(overall?.["Total Trades"]) ?? 0, color: "#8d7cff" },
    ],
    [overall],
  );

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
    <main className={styles.page}>
      <header className={styles.hero}>
        <span className={styles.eyebrow}>Dashboard</span>
        <div>
          <h1>Trading Console</h1>
          <p className={styles.heroCopy}>{subtitle}</p>
        </div>
        <div className={styles.metaRow}>
          <span className={styles.metaPill}>{scope}</span>
          <span className={styles.metaPill}>{initialUser.username}</span>
          <span className={styles.metaPill}>{initialUser.profile_type} profile</span>
        </div>
      </header>

      {error ? <p className={styles.error}>{error}</p> : null}

      <section className={styles.section}>
        <span className={styles.sectionLabel}>At A Glance</span>
        <div className={styles.kpiGrid}>
          {kpis.map((kpi) => (
            <article key={kpi.label} className={styles.kpiCard}>
              <span className={styles.kpiLabel}>{kpi.label}</span>
              <strong className={styles.kpiValue}>{kpi.value}</strong>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.section}>
        <span className={styles.sectionLabel}>Analytics</span>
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

          <article className={styles.module}>
            <div className={styles.moduleHeader}>
              <h2>Trade Outcomes</h2>
              <p className={styles.moduleCopy}>Quick count-based snapshot of won, lost, and total trades.</p>
            </div>
            <div className={styles.chartShell}>
              <GenericBarChart data={outcomeData} />
            </div>
          </article>
        </div>
      </section>

      <section className={styles.section}>
        <span className={styles.sectionLabel}>Top Entities</span>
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
                      {row.name}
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

      <section className={styles.section}>
        <span className={styles.sectionLabel}>Quick Access</span>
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
              <span className={styles.linkCta}>Open {title}</span>
            </Link>
          ))}
        </div>
      </section>

      {loading ? (
        <section className={styles.statePanel}>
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
