"use client";

import Image from "next/image";
import TickerLabel from "@/lib/ui/tickerLabel/tickerLabel";
import Link from "next/link";
import {
  useParams,
  usePathname,
  useRouter,
  useSearchParams,
} from "next/navigation";
import React, { useEffect, useMemo, useState } from "react";

import GenericStatsComponent from "@/lib/ui/genericStats/genericStats";
import { groupMetricsIntoCategories } from "@/lib/utils/functions.utils";
import { DataPoints } from "@/lib/utils/types.utils";
import { buildInstrumentHref } from "@/lib/utils/instrument.utils";

import styles from "./instrument.module.scss";

type EquityPoint = {
  trade: number;
  time: string;
  value: number;
};

type InstrumentOverview = {
  requested_identifier: string;
  resolved_identifier: string;
  scope_type: "ticker" | "symbol";
  ticker?: string | null;
  symbol: string;
  name?: string | null;
  market?: string | null;
  exchange?: string | null;
  asset_type?: string | null;
  logo_url?: string | null;
  total_trades: number;
  performance_summary: Record<string, unknown>;
  equity_curve: EquityPoint[];
  timing: Record<string, Record<string, Record<string, unknown>>>;
};

type OrganizationSummary = {
  name: string;
};

type CurrentUser = {
  id: number;
  organization_id?: number | null;
  organization?: OrganizationSummary | null;
  is_organization_admin?: boolean;
};

type OrganizationUserRead = {
  id: number;
  username: string;
  email: string;
  is_organization_admin: boolean;
};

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

const TIMING_SECTIONS = [
  { key: "hour", label: "Hour of Day" },
  { key: "dayofweek", label: "Day of Week" },
  { key: "month", label: "Month" },
] as const;

function formatMetric(value: unknown): string {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value.toFixed(2) : "-";
  }
  if (value == null) {
    return "-";
  }
  return String(value);
}

function sortTimingEntries(
  key: string,
  entries: Array<[string, Record<string, unknown>]>,
) {
  if (key === "hour") {
    return [...entries].sort((a, b) => Number(a[0]) - Number(b[0]));
  }
  if (key === "dayofweek") {
    return [...entries].sort(
      (a, b) => DAY_ORDER.indexOf(a[0]) - DAY_ORDER.indexOf(b[0]),
    );
  }
  if (key === "month") {
    return [...entries].sort(
      (a, b) => MONTH_ORDER.indexOf(a[0]) - MONTH_ORDER.indexOf(b[0]),
    );
  }
  return entries;
}

export default function InstrumentDetailClient() {
  const params = useParams<{ identifier: string }>();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const apiBase = useMemo(
    () => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""),
    [],
  );

  const paramIdentifier = params.identifier;
  const identifier = useMemo(
    () => decodeURIComponent(Array.isArray(paramIdentifier) ? paramIdentifier[0] : paramIdentifier ?? ""),
    [paramIdentifier],
  );
  const initialSelectedUserId = useMemo(() => {
    const raw = searchParams.get("user_id");
    if (!raw) {
      return null;
    }

    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  }, [searchParams]);

  const [overview, setOverview] = useState<InstrumentOverview | null>(null);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [organizationUsers, setOrganizationUsers] = useState<OrganizationUserRead[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(initialSelectedUserId);
  const [contextReady, setContextReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const isBusinessProfile = Boolean(
    currentUser?.organization_id && currentUser?.is_organization_admin,
  );
  const organizationName = currentUser?.organization?.name ?? "Organization";
  const scopeUsers = useMemo(
    () => organizationUsers,
    [organizationUsers],
  );
  const effectiveSelectedUserId = isBusinessProfile ? selectedUserId : null;

  useEffect(() => {
    setSelectedUserId(initialSelectedUserId);
  }, [initialSelectedUserId]);

  useEffect(() => {
    const loadContext = async () => {
      try {
        if (!apiBase) {
          throw new Error("NEXT_PUBLIC_API_URL is not set");
        }

        const meRes = await fetch(`${apiBase}/api/v1/auth/me`, {
          credentials: "include",
          cache: "no-store",
        });

        if (meRes.status === 401) {
          window.location.href = "/login";
          return;
        }
        if (!meRes.ok) {
          const text = await meRes.text();
          throw new Error(text || "Could not load current user");
        }

        const me = (await meRes.json()) as CurrentUser;
        setCurrentUser(me);

        if (me.organization_id && me.is_organization_admin) {
          const usersRes = await fetch(`${apiBase}/api/v1/organizations/me/users`, {
            credentials: "include",
            cache: "no-store",
          });
          if (usersRes.status === 401) {
            window.location.href = "/login";
            return;
          }
          if (!usersRes.ok) {
            const text = await usersRes.text();
            throw new Error(text || "Could not load organization users");
          }
          const users = (await usersRes.json()) as OrganizationUserRead[];
          setOrganizationUsers(users);
        } else {
          setOrganizationUsers([]);
        }

        setContextReady(true);
      } catch (err) {
        setOverview(null);
        setError((err as Error).message);
        setLoading(false);
      }
    };

    loadContext();
  }, [apiBase]);

  useEffect(() => {
    const loadOverview = async () => {
      try {
        if (!contextReady) {
          return;
        }
        if (!apiBase) {
          throw new Error("NEXT_PUBLIC_API_URL is not set");
        }
        if (!identifier) {
          throw new Error("Instrument identifier is missing");
        }

        setLoading(true);
        setError("");

        const url = new URL(
          `${apiBase}/api/v1/instruments/${encodeURIComponent(identifier)}`,
        );
        if (effectiveSelectedUserId != null) {
          url.searchParams.set("user_id", String(effectiveSelectedUserId));
        }

        const res = await fetch(url.toString(), {
          credentials: "include",
          cache: "no-store",
        });

        if (res.status === 401) {
          window.location.href = "/login";
          return;
        }

        if (!res.ok) {
          const text = await res.text();
          throw new Error(text || "Could not load instrument overview");
        }

        const payload = (await res.json()) as InstrumentOverview;
        setOverview(payload);
      } catch (err) {
        setOverview(null);
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    };

    loadOverview();
  }, [apiBase, contextReady, effectiveSelectedUserId, identifier]);

  const lineData: DataPoints | undefined = useMemo(() => {
    if (!overview?.equity_curve?.length) {
      return undefined;
    }

    return overview.equity_curve.map((point) => ({
      idx: point.trade,
      time: point.time,
      value: point.value,
    }));
  }, [overview?.equity_curve]);

  const summarySections = useMemo(() => {
    return groupMetricsIntoCategories(overview?.performance_summary).map(
      ({ title, data, chartType }) => ({
        title,
        chartType,
        stats: Object.entries(data).map(([key, value]) => ({
          title: key,
          value: typeof value === "number" ? value : 0,
        })),
      }),
    );
  }, [overview?.performance_summary]);

  const rootHref = useMemo(() => {
    if (!overview) {
      return null;
    }
    if (overview.scope_type !== "ticker") {
      return null;
    }
    if (overview.symbol === overview.resolved_identifier) {
      return null;
    }
      return buildInstrumentHref(
        overview.symbol,
        effectiveSelectedUserId,
      );
  }, [effectiveSelectedUserId, overview]);

  const handleUserScopeChange = (rawValue: string) => {
    const nextUserId = rawValue ? Number(rawValue) : null;
    setSelectedUserId(nextUserId);

    const nextParams = new URLSearchParams(searchParams.toString());
    if (nextUserId == null) {
      nextParams.delete("user_id");
    } else {
      nextParams.set("user_id", String(nextUserId));
    }

    const nextQuery = nextParams.toString();
    router.replace(nextQuery ? `${pathname}?${nextQuery}` : pathname, {
      scroll: false,
    });
  };

  if (loading) {
    return (
      <main className={styles.page}>
        <section className={styles.statePanel} role="status" aria-live="polite">
          <span className={styles.eyebrow}>Instrument analytics</span>
          <h1>Loading overview</h1>
          <p>Preparing instrument performance and timing data…</p>
        </section>
      </main>
    );
  }

  if (!overview) {
    return (
      <main className={styles.page}>
        <section className={styles.statePanel} role="alert">
          <span className={styles.eyebrow}>Instrument analytics</span>
          <h1>Overview unavailable</h1>
          <p>{error || "Instrument overview unavailable."}</p>
        </section>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          {overview.logo_url ? (
            <Image
              src={overview.logo_url}
              alt=""
              width={28}
              height={28}
              className={styles.logo}
            />
          ) : null}
          <div className={styles.titleCopy}>
            <span className={styles.eyebrow}>Instrument analytics</span>
            <h1>{overview.name ?? overview.resolved_identifier}</h1>
            <p className={styles.subtle}>
              {overview.scope_type === "ticker"
                ? "Exact contract scope"
                : "Root symbol aggregate scope"}
            </p>
          </div>
          <span className={styles.tradeCount}>{overview.total_trades} trades</span>
        </div>

        <div className={styles.metaRow}>
          <span>Requested: {overview.requested_identifier}</span>
          <span>Resolved: {overview.resolved_identifier}</span>
          <span>Symbol: <TickerLabel ticker={overview.symbol} /></span>
          {overview.market ? <span>Market: {overview.market}</span> : null}
          {overview.exchange ? <span>Exchange: {overview.exchange}</span> : null}
          <span>Scope: visible trades</span>
        </div>

        {isBusinessProfile ? (
          <div className={styles.filterGroup}>
            <label htmlFor="instrument-user-filter">Performance owner</label>
            <select
              id="instrument-user-filter"
              value={effectiveSelectedUserId ?? ""}
              onChange={(event) => handleUserScopeChange(event.target.value)}
            >
              <option value="">{organizationName}</option>
              {scopeUsers.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.username}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {rootHref ? (
          <p className={styles.aggregateLink}>
            <Link href={rootHref}>Open <TickerLabel ticker={overview.symbol} /> aggregate page →</Link>
          </p>
        ) : null}
      </header>

      {error ? <p className={styles.errorPanel} role="alert">{error}</p> : null}

      {overview.total_trades === 0 ? (
        <section className={styles.emptyPanel}>
          <span className={styles.eyebrow}>No activity</span>
          <h2>No trades in this scope</h2>
          <p>No trades were found for this instrument in the current visible scope.</p>
        </section>
      ) : (
        <>
          <section className={styles.section} aria-labelledby="instrument-performance-title">
            <div className={styles.sectionHeading}>
              <span className={styles.eyebrow}>Analytics</span>
              <h2 id="instrument-performance-title">Performance overview</h2>
            </div>
            <div className={styles.cards}>
              {summarySections.map(({ title, stats, chartType }) => (
                <GenericStatsComponent
                  key={title}
                  title={title}
                  stats={stats}
                  chartType={chartType}
                  lineData={chartType === "line" ? lineData : undefined}
                />
              ))}
            </div>
          </section>

          <section className={styles.section} aria-labelledby="instrument-timing-title">
            <div className={styles.sectionHeading}>
              <span className={styles.eyebrow}>Trade patterns</span>
              <h2 id="instrument-timing-title">Timing &amp; behavior</h2>
            </div>
            {TIMING_SECTIONS.map(({ key, label }) => {
              const rows = sortTimingEntries(
                key,
                Object.entries(overview.timing[key] ?? {}),
              );
              if (!rows.length) {
                return null;
              }

              return (
                <div key={key} className={styles.section}>
                  <h3>{label}</h3>
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <caption className={styles.srOnly}>{label} performance breakdown</caption>
                      <thead>
                        <tr>
                          <th>{label}</th>
                          <th>Total Trades</th>
                          <th>Net PnL</th>
                          <th>Win Rate (%)</th>
                          <th>Avg Win</th>
                          <th>Avg Loss</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map(([group, metrics]) => (
                          <tr key={`${key}-${group}`}>
                            <td>{group}</td>
                            <td>{formatMetric(metrics["Total Trades"])}</td>
                            <td>{formatMetric(metrics["Net PnL"])}</td>
                            <td>{formatMetric(metrics["Win Rate (%)"])}</td>
                            <td>{formatMetric(metrics["Avg Win"])}</td>
                            <td>{formatMetric(metrics["Avg Loss"])}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </section>
        </>
      )}
    </main>
  );
}
