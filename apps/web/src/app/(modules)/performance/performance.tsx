"use client";

import Link from "next/link";
import React, { useEffect, useMemo, useRef, useState } from "react";
import GenericStatsComponent from "@/lib/ui/genericStats/genericStats";
import GenericBarChart from "@/lib/ui/charts/barChart";
import TickerLabel from "@/lib/ui/tickerLabel/tickerLabel";
import UploadFileComponent from "@/lib/components/uploadFile/uploadFile";
import { groupMetricsIntoCategories } from "@/lib/utils/functions.utils";
import { FilterBar } from "@/lib/components/filterBar/filterBar";
import { DataPoints, Keys } from "@/lib/utils/types.utils";
import { FILTERS_DEFINITION, METRIC_LABELS } from "@/lib/utils/const.utils";
import DailyCalendar from "@/lib/ui/genericCalendar/genericCalendar";
import {
  buildAccountHref,
  buildInstrumentHref,
  buildMarketHref,
} from "@/lib/utils/instrument.utils";
import { storeReviewSelection } from "@/lib/utils/trade-comparison.utils";
import { Chip } from "@/lib/ui/chip/chip";
import { buildTradePnlSeries, type EquityCurvePoint } from "./performanceChartData";
import styles from "./performance.module.scss";

type EquityPoint = EquityCurvePoint;
type OrganizationSummary = {
  name: string;
};
type CurrentUser = {
  id: number;
  organization_id?: number | null;
  organization?: OrganizationSummary | null;
  is_organization_admin?: boolean;
  active_scope?: "personal" | "organization" | "combined";
};
type OrganizationUserRead = {
  id: number;
  username: string;
  email: string;
  is_organization_admin: boolean;
};

type PerformanceMetrics = Record<string, unknown> & {
  equity_curve: EquityPoint[];
};
type PerformanceResponse = Record<string, PerformanceMetrics>;
type PerformanceTab = "overview" | "breakdown";
type PerformanceSource = "database" | "csv";
type PerformanceScope = {
  by: string | null;
  compact: boolean;
  userId: number | null;
  source: PerformanceSource;
};
type DrilldownMetric =
  | "Gross PnL" | "Fees" | "Swap" | "Net PnL"
  | "Won Trades" | "Lost Trades" | "Total Trades" | "Win Rate (%)"
  | "Avg Win" | "Avg Loss" | "Max Win" | "Max Loss"
  | "Profit Factor" | "Expectancy"
  | "Mean" | "Std" | "Median" | "skewness" | "kurtosis_excess"
  | "VaR" | "CVaR" | "tail_ratio";
type PerformanceTradeIdentity = { pk: number; account_id: number; trade_id: string };
type PerformanceDrilldown = {
  metric: DrilldownMetric;
  by: string | null;
  group: string;
  scope_mode: string;
  definition: string;
  membership: string;
  denominator_count: number;
  contributors_count: number;
  contributors_returned: number;
  truncated: boolean;
  exact_additive_total: string | null;
  exact_additive_unit: "native_pnl" | null;
  members: PerformanceTradeIdentity[];
  omissions: string[];
};
type ReviewTrade = {
  pk: number;
  id: string;
  account_id: number | null;
  account: string;
  ticker: string;
  symbol?: string | null;
  entry_time: string;
  net_pnl?: string | number | null;
};
type ContributorReview =
  | { status: "loading"; metric: DrilldownMetric; group: string }
  | { status: "error"; metric: DrilldownMetric; group: string; message: string }
  | {
      status: "ready";
      drilldown: PerformanceDrilldown;
      trades: ReviewTrade[];
      scope: PerformanceScope;
    };

const PERFORMANCE_TABS: Array<{ id: PerformanceTab; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "breakdown", label: "Breakdown" },
];
const OVERVIEW_CARD_TITLES = new Set([
  "Trades Overview",
  "P&L Stats",
  "Returns",
  "Drawdown Stats",
]);
const DRILLDOWN_METRICS = new Set<DrilldownMetric>([
  "Gross PnL", "Fees", "Swap", "Net PnL",
  "Won Trades", "Lost Trades", "Total Trades", "Win Rate (%)",
  "Avg Win", "Avg Loss", "Max Win", "Max Loss",
  "Profit Factor", "Expectancy", "Mean", "Std", "Median", "skewness",
  "kurtosis_excess", "VaR", "CVaR", "tail_ratio",
]);
const DRILLDOWN_LIMIT = 100;
const CONTRIBUTOR_TABLE_LIMIT = 12;
const CONTRIBUTOR_CHART_LIMIT = 20;

function normalizeSelectorLabel(value: string) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function responseError(body: unknown, fallback: string) {
  if (typeof body === "string" && body.trim()) return body;
  if (body && typeof body === "object" && "detail" in body) {
    const detail = (body as { detail?: unknown }).detail;
    if (typeof detail === "string" && detail.trim()) return detail;
  }
  return fallback;
}

async function readResponseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function formatCount(value: number) {
  return new Intl.NumberFormat().format(value);
}

function formatPnl(value: string | number | null | undefined) {
  if (value == null || value === "") return "—";
  const numeric = Number(value);
  return Number.isFinite(numeric)
    ? new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(numeric)
    : "—";
}

function pnlTone(value: string | number | null | undefined) {
  const numeric = Number(value);
  if (value == null || value === "" || !Number.isFinite(numeric) || numeric === 0) return "neutral";
  return numeric > 0 ? "profit" : "loss";
}

function formatReviewDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function formatReviewDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function parsePerformanceDrilldown(value: unknown): PerformanceDrilldown {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Contributor response is invalid");
  }
  const data = value as Record<string, unknown>;
  if (
    typeof data.metric !== "string" || !DRILLDOWN_METRICS.has(data.metric as DrilldownMetric)
    || (data.by !== null && typeof data.by !== "string")
    || typeof data.group !== "string"
    || typeof data.scope_mode !== "string"
    || typeof data.definition !== "string"
    || typeof data.membership !== "string"
    || !Number.isInteger(data.denominator_count)
    || !Number.isInteger(data.contributors_count)
    || !Number.isInteger(data.contributors_returned)
    || typeof data.truncated !== "boolean"
    || !Array.isArray(data.members)
    || !Array.isArray(data.omissions)
  ) {
    throw new Error("Contributor response does not match the performance contract");
  }
  const members = data.members.map((raw) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error("Contributor identity is invalid");
    }
    const member = raw as Record<string, unknown>;
    if (
      !Number.isInteger(member.pk) || (member.pk as number) <= 0
      || !Number.isInteger(member.account_id) || (member.account_id as number) <= 0
      || typeof member.trade_id !== "string" || !member.trade_id
    ) {
      throw new Error("Contributor identity is invalid");
    }
    return {
      pk: member.pk as number,
      account_id: member.account_id as number,
      trade_id: member.trade_id,
    };
  });
  if (!data.omissions.every((item) => typeof item === "string")) {
    throw new Error("Contributor omissions are invalid");
  }
  if (
    (data.denominator_count as number) < 0
    || (data.contributors_count as number) < 0
    || (data.contributors_returned as number) < 0
    || (data.contributors_returned as number) > (data.contributors_count as number)
  ) {
    throw new Error("Contributor counts are invalid");
  }
  if ((data.contributors_returned as number) !== members.length) {
    throw new Error("Contributor count does not match the returned identities");
  }
  if (new Set(members.map((member) => `${member.pk}:${member.account_id}:${member.trade_id}`)).size !== members.length) {
    throw new Error("Contributor identities are not unique");
  }
  if (data.exact_additive_total !== null && typeof data.exact_additive_total !== "string") {
    throw new Error("Contributor exact total is invalid");
  }
  if (data.exact_additive_unit !== null && data.exact_additive_unit !== "native_pnl") {
    throw new Error("Contributor exact unit is invalid");
  }
  if ((data.exact_additive_total === null) !== (data.exact_additive_unit === null)) {
    throw new Error("Contributor exact total and unit do not match");
  }
  return {
    metric: data.metric as DrilldownMetric,
    by: data.by as string | null,
    group: data.group,
    scope_mode: data.scope_mode,
    definition: data.definition,
    membership: data.membership,
    denominator_count: data.denominator_count as number,
    contributors_count: data.contributors_count as number,
    contributors_returned: data.contributors_returned as number,
    truncated: data.truncated,
    exact_additive_total: data.exact_additive_total as string | null,
    exact_additive_unit: data.exact_additive_unit as "native_pnl" | null,
    members,
    omissions: data.omissions as string[],
  };
}

function resolveVerifiedTrades(value: unknown, members: PerformanceTradeIdentity[]): ReviewTrade[] {
  if (!Array.isArray(value)) throw new Error("Trade review response is invalid");
  const expected = new Map(members.map((member) => [member.pk, member]));
  return value.flatMap((raw) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
    const trade = raw as Record<string, unknown>;
    const member = Number.isInteger(trade.pk) ? expected.get(trade.pk as number) : undefined;
    if (
      !member
      || trade.account_id !== member.account_id
      || trade.id !== member.trade_id
      || typeof trade.account !== "string"
      || typeof trade.ticker !== "string"
      || typeof trade.entry_time !== "string"
    ) return [];
    return [{
      pk: trade.pk as number,
      id: trade.id,
      account_id: trade.account_id as number,
      account: trade.account,
      ticker: trade.ticker,
      symbol: typeof trade.symbol === "string" ? trade.symbol : null,
      entry_time: trade.entry_time,
      net_pnl: typeof trade.net_pnl === "string" || typeof trade.net_pnl === "number"
        ? trade.net_pnl
        : null,
    }];
  });
}

export default function PerformanceDashboard() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const performanceRequestRef = useRef<AbortController | null>(null);
  const contributorRequestRef = useRef<AbortController | null>(null);
  const [fileName, setFileName] = useState("");
  const [csvData, setCsvData] = useState<string | null>(null);
  const [by, setBy] = useState("All");
  const [compact, setCompact] = useState(true);
  const [userId, setUserId] = useState<number | null>(null);
  const [perf, setPerf] = useState<PerformanceResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [contextReady, setContextReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [organizationUsers, setOrganizationUsers] = useState<OrganizationUserRead[]>([]);
  const [activeTab, setActiveTab] = useState<PerformanceTab>("overview");
  const [performanceScope, setPerformanceScope] = useState<PerformanceScope | null>(null);
  const [contributorReview, setContributorReview] = useState<ContributorReview | null>(null);

  const filters: Partial<Record<Keys, unknown>> = { by, compact, userId };

  const apiBase = useMemo(
    () => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""),
    []
  );

  const isBusinessProfile = Boolean(
    currentUser?.organization_id && currentUser?.is_organization_admin
  );
  const canUploadForScope = !isBusinessProfile || userId == null;
  const organizationName = currentUser?.organization?.name ?? "Organization";
  const scopeUsers = useMemo(() => {
    const normalizedOrganizationName = normalizeSelectorLabel(organizationName);

    return organizationUsers.filter(
      (user) => normalizeSelectorLabel(user.username) !== normalizedOrganizationName,
    );
  }, [organizationName, organizationUsers]);

  const invalidateContributorReview = () => {
    contributorRequestRef.current?.abort();
    contributorRequestRef.current = null;
    setContributorReview(null);
  };

  const onChangeFilter = (key: Keys, value: unknown) => {
    invalidateContributorReview();
    if (key === "by") setBy(typeof value === "string" && value ? value : "All");
    if (key === "compact") setCompact(Boolean(value));
    if (key === "userId") setUserId(typeof value === "number" ? value : null);
  };

  const renderGroupLabel = (group: string) => {
    if (group === "All") {
      return "Overall";
    }
    if (by === "ticker" || by === "symbol") {
      return <Link href={buildInstrumentHref(group, userId)} className={styles.groupLink}><TickerLabel ticker={group} /></Link>;
    }
    if (by === "market") {
      return <Link href={buildMarketHref(group, userId)} className={styles.groupLink}>{group}</Link>;
    }
    if (by === "account") {
      return <Link href={buildAccountHref(group, userId)} className={styles.groupLink}>{group}</Link>;
    }
    return group;
  };

  // ✅ Fetch performance from DB (default on mount)
  const fetchFromDb = async () => {
    performanceRequestRef.current?.abort();
    invalidateContributorReview();
    const controller = new AbortController();
    performanceRequestRef.current = controller;
    const requestedScope: PerformanceScope = {
      by: by === "All" ? null : by,
      compact,
      userId,
      source: "database",
    };
    setPerformanceScope(null);
    setError("");
    setLoading(true);

    try {
      if (!apiBase) throw new Error("NEXT_PUBLIC_API_URL is not set");

      const res = await fetch(`${apiBase}/api/v1/performance`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        signal: controller.signal,
        body: JSON.stringify({
          // no csv_data => backend should load from DB
          by: by === "All" ? null : by,
          compact,
          user_id: userId,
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
      if (controller.signal.aborted) return;
      setPerf(!performance || Object.keys(performance).length === 0 ? null : performance);
      setPerformanceScope(requestedScope);
    } catch (e) {
      if (controller.signal.aborted) return;
      setPerf(null);
      setPerformanceScope(null);
      setError(`Fetch error: ${(e as Error).message}`);
    } finally {
      if (performanceRequestRef.current === controller) {
        performanceRequestRef.current = null;
        setLoading(false);
      }
    }
  };


  // ✅ Upload CSV -> compute via POST (your original handleFetch, but calling FastAPI directly)
  const handleFetch = async () => {
    performanceRequestRef.current?.abort();
    invalidateContributorReview();
    setError("");
    setPerf(null);
    setPerformanceScope(null);

    if (!csvData) {
      setError("Please select a CSV file first.");
      return;
    }

    const controller = new AbortController();
    performanceRequestRef.current = controller;
    const requestedScope: PerformanceScope = {
      by: by === "All" ? null : by,
      compact,
      userId,
      source: "csv",
    };
    setLoading(true);

    try {
      if (!apiBase) throw new Error("NEXT_PUBLIC_API_URL is not set");

      const res = await fetch(`${apiBase}/api/v1/performance`, {
        method: "POST",
        credentials: "include", // ✅ send session cookie
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          csv_data: csvData,
          by: by === "All" ? null : by,
          compact: compact,
          user_id: userId,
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
      if (controller.signal.aborted) return;
      setPerf(!performance || Object.keys(performance).length === 0 ? null : performance);
      setPerformanceScope(requestedScope);
    } catch (e) {
      if (controller.signal.aborted) return;
      setError(`Fetch error: ${(e as Error).message}`);
    } finally {
      if (performanceRequestRef.current === controller) {
        performanceRequestRef.current = null;
        setLoading(false);
      }
    }
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    performanceRequestRef.current?.abort();
    invalidateContributorReview();
    setPerf(null);
    setPerformanceScope(null);
    setError("");

    const f = e.target.files?.[0];
    if (!f) return;

    setFileName(f.name);

    const reader = new FileReader();
    reader.onload = () => setCsvData(reader.result as string);
    reader.onerror = () => setError("Failed to read file.");
    reader.readAsText(f);
  };

  useEffect(() => {
    const controller = new AbortController();
    const loadContext = async () => {
      try {
        if (!apiBase) throw new Error("NEXT_PUBLIC_API_URL is not set");

        const meRes = await fetch(`${apiBase}/api/v1/auth/me`, {
          credentials: "include",
          cache: "no-store",
          signal: controller.signal,
        });

        if (meRes.status === 401) {
          window.location.href = "/login";
          return;
        }
        if (!meRes.ok) {
          const txt = await meRes.text();
          throw new Error(txt || "Could not load current user");
        }

        const me = (await meRes.json()) as CurrentUser;
        setCurrentUser(me);

        if (me.organization_id && me.is_organization_admin) {
          const usersRes = await fetch(`${apiBase}/api/v1/organizations/me/users`, {
            credentials: "include",
            cache: "no-store",
            signal: controller.signal,
          });
          if (usersRes.status === 401) {
            window.location.href = "/login";
            return;
          }
          if (!usersRes.ok) {
            const txt = await usersRes.text();
            throw new Error(txt || "Could not load organization users");
          }
          const users = (await usersRes.json()) as OrganizationUserRead[];
          setOrganizationUsers(users);
        } else {
          setOrganizationUsers([]);
        }

        setContextReady(true);
      } catch (e) {
        if (controller.signal.aborted) return;
        setError(`Fetch error: ${(e as Error).message}`);
        setLoading(false);
      }
    };

    void loadContext();
    return () => controller.abort();
  }, [apiBase]);

  useEffect(() => () => {
    performanceRequestRef.current?.abort();
    contributorRequestRef.current?.abort();
  }, []);

  useEffect(() => {
    if (!contextReady) {
      return;
    }
    fetchFromDb();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contextReady, by, compact, userId]);

  useEffect(() => {
    if (!isBusinessProfile || userId == null) {
      return;
    }

    if (!scopeUsers.some((user) => user.id === userId)) {
      setUserId(null);
    }
  }, [isBusinessProfile, scopeUsers, userId]);

  const openContributorReview = async (metric: DrilldownMetric, group: string) => {
    const scope = performanceScope;
    if (!scope || scope.source !== "database") return;

    contributorRequestRef.current?.abort();
    const controller = new AbortController();
    contributorRequestRef.current = controller;
    setContributorReview({ status: "loading", metric, group });

    try {
      if (!apiBase) throw new Error("NEXT_PUBLIC_API_URL is not set");
      const response = await fetch(`${apiBase}/api/v1/performance/drilldown`, {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          metric,
          by: scope.by,
          group,
          user_id: scope.userId,
          limit: DRILLDOWN_LIMIT,
        }),
      });
      if (response.status === 401) {
        window.location.href = "/login";
        return;
      }
      const body = await readResponseBody(response);
      if (!response.ok) throw new Error(responseError(body, response.statusText || "Contributor review failed"));
      const drilldown = parsePerformanceDrilldown(body);
      if (drilldown.metric !== metric || drilldown.by !== scope.by || drilldown.group !== group) {
        throw new Error("Contributor response no longer matches the displayed performance scope");
      }

      let trades: ReviewTrade[] = [];
      if (drilldown.members.length) {
        const tradesResponse = await fetch(`${apiBase}/api/v1/trades/review-selection`, {
          method: "POST",
          credentials: "include",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({ members: drilldown.members, user_id: scope.userId }),
        });
        if (tradesResponse.status === 401) {
          window.location.href = "/login";
          return;
        }
        const tradesBody = await readResponseBody(tradesResponse);
        if (!tradesResponse.ok) {
          throw new Error(responseError(tradesBody, tradesResponse.statusText || "Contributor trades could not be verified"));
        }
        trades = resolveVerifiedTrades(tradesBody, drilldown.members);
      }

      if (controller.signal.aborted || contributorRequestRef.current !== controller) return;
      setContributorReview({ status: "ready", drilldown, trades, scope });
    } catch (cause) {
      if (controller.signal.aborted || contributorRequestRef.current !== controller) return;
      setContributorReview({
        status: "error",
        metric,
        group,
        message: (cause as Error).message,
      });
    } finally {
      if (contributorRequestRef.current === controller) contributorRequestRef.current = null;
    }
  };

  const openVerifiedTrades = () => {
    if (contributorReview?.status !== "ready" || !contributorReview.trades.length) return;
    const members = contributorReview.trades.map((trade) => ({
      pk: trade.pk,
      account_id: trade.account_id as number,
      trade_id: trade.id,
    }));
    try {
      storeReviewSelection(window.sessionStorage, {
        label: `${METRIC_LABELS[contributorReview.drilldown.metric] ?? contributorReview.drilldown.metric} contributors · ${contributorReview.drilldown.group === "All" ? "Overall" : contributorReview.drilldown.group}`,
        members,
        user_id: contributorReview.scope.userId,
      });
      window.location.assign("/tradelog?from=comparison");
    } catch (cause) {
      setContributorReview({
        status: "error",
        metric: contributorReview.drilldown.metric,
        group: contributorReview.drilldown.group,
        message: `Could not open the verified review queue: ${(cause as Error).message}`,
      });
    }
  };

  const filterDefinitions = useMemo(() => {
    if (!isBusinessProfile) {
      return FILTERS_DEFINITION;
    }

    return [
      {
        type: "select" as const,
        key: "userId" as const,
        placeholder: organizationName,
        options: scopeUsers.map((user) => ({
          id: user.id,
          label: user.username,
        })),
        parseValue: (raw: string) => (raw ? Number(raw) : null),
      },
      ...FILTERS_DEFINITION,
    ];
  }, [isBusinessProfile, organizationName, scopeUsers]);

  const filterBar = (
    <FilterBar
      filters={filters}
      filterDefinitions={filterDefinitions}
      onChangeFilter={onChangeFilter}
      variant="toolbar"
      onRefresh={() => {
        if (csvData) handleFetch();
        else fetchFromDb();
      }}
    />
  );

  const activateTab = (tab: PerformanceTab) => {
    setActiveTab(tab);
    requestAnimationFrame(() => {
      document.getElementById(`performance-tab-${tab}`)?.focus();
    });
  };

  const handleTabKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    currentIndex: number,
  ) => {
    let nextIndex: number | null = null;

    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % PERFORMANCE_TABS.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (currentIndex - 1 + PERFORMANCE_TABS.length) % PERFORMANCE_TABS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = PERFORMANCE_TABS.length - 1;
    }

    if (nextIndex == null) return;
    event.preventDefault();
    activateTab(PERFORMANCE_TABS[nextIndex].id);
  };

  const renderPerformanceState = () => {
    if (loading) {
      return (
        <section className={styles.statePanel}>
          <h2>Loading analytics</h2>
          <p className={styles.stateMessage}>Fetching the current performance view for the selected scope.</p>
        </section>
      );
    }

    if (perf) return null;

    return (
      <section className={styles.statePanel}>
        <div>
          <h2>Performance Data</h2>
          <p className={styles.stateMessage}>
            {canUploadForScope
              ? "No performance dataset is currently available for this selection. You can upload a CSV to compute a view without changing the existing analytics contracts."
              : "No performance data was found for the selected business user."}
          </p>
        </div>

        {error ? <p className={styles.error}>{error}</p> : null}

        {!canUploadForScope ? null : (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              onChange={handleFile}
              className={styles.hiddenInput}
            />
            <UploadFileComponent
              src={fileName}
              onClick={() => fileInputRef.current?.click()}
              onUpdate={handleFetch}
            />
          </>
        )}
      </section>
    );
  };

  const renderContributorReview = () => {
    if (!contributorReview) {
      if (perf && performanceScope?.source === "csv") {
        return (
          <section className={styles.reviewNotice} aria-label="Contributor review availability">
            <strong>Contributor review unavailable for uploaded CSV results</strong>
            <p>The owner-scoped drilldown contract resolves stored trades only, so this CSV view is not linked to a review queue.</p>
          </section>
        );
      }
      return null;
    }

    if (contributorReview.status === "loading") {
      return (
        <section className={styles.reviewPanel} aria-live="polite" aria-busy="true">
          <p className={styles.reviewEyebrow}>Contributor review</p>
          <h2>Loading {METRIC_LABELS[contributorReview.metric] ?? contributorReview.metric}</h2>
          <p className={styles.stateMessage}>Resolving the bounded selection in the displayed owner scope.</p>
        </section>
      );
    }

    if (contributorReview.status === "error") {
      return (
        <section className={styles.reviewPanel} aria-live="polite">
          <div className={styles.reviewHeading}>
            <div>
              <p className={styles.reviewEyebrow}>Contributor review</p>
              <h2>{METRIC_LABELS[contributorReview.metric] ?? contributorReview.metric}</h2>
            </div>
            <button type="button" className={styles.dismissButton} onClick={invalidateContributorReview}>Close</button>
          </div>
          <p className={styles.error}>Could not load contributors: {contributorReview.message}</p>
        </section>
      );
    }

    const { drilldown, trades } = contributorReview;
    const unresolvedCount = Math.max(0, drilldown.contributors_returned - trades.length);
    const tableTrades = trades.slice(0, CONTRIBUTOR_TABLE_LIMIT);
    const chartableTrades = trades.filter(
      (trade) => trade.net_pnl != null && trade.net_pnl !== "" && Number.isFinite(Number(trade.net_pnl)),
    );
    const chartData = chartableTrades
      .slice(0, CONTRIBUTOR_CHART_LIMIT)
      .map((trade, index) => ({
        name: trade.id,
        axisLabel: `#${index + 1}`,
        tooltipLabel: `${trade.symbol ?? trade.ticker} · ${formatReviewDate(trade.entry_time)} · Trade ${trade.id}`,
        value: Number(trade.net_pnl),
        color: Number(trade.net_pnl) > 0
          ? "var(--color-profit)"
          : Number(trade.net_pnl) < 0
            ? "var(--color-loss)"
            : "var(--z-text-muted)",
      }));
    const coverageWarning = drilldown.truncated || unresolvedCount > 0;

    return (
      <section className={styles.reviewPanel} aria-live="polite">
        <div className={styles.reviewHeading}>
          <div>
            <p className={styles.reviewEyebrow}>Contributor review</p>
            <h2>{METRIC_LABELS[drilldown.metric] ?? drilldown.metric}</h2>
          </div>
          <button type="button" className={styles.dismissButton} onClick={invalidateContributorReview}>Close</button>
        </div>

        <div className={styles.metricContext}>
          <div>
            <span>Metric definition</span>
            <p>{drilldown.definition}</p>
          </div>
          <dl className={styles.scopeDetails} aria-label="Selected contributor scope">
            <div><dt>Group</dt><dd>{drilldown.group === "All" ? "Overall" : drilldown.group}</dd></div>
            <div><dt>Owner scope</dt><dd>{drilldown.scope_mode.replace(/_/g, " ")}</dd></div>
            <div><dt>Membership</dt><dd>{drilldown.membership.replace(/_/g, " ")}</dd></div>
            <div><dt>Metric population</dt><dd>{formatCount(drilldown.denominator_count)}</dd></div>
          </dl>
        </div>

        <dl className={styles.coverageSummary} aria-label="Contributor coverage">
          <div><dt>Defined contributors</dt><dd>{formatCount(drilldown.contributors_count)}</dd></div>
          <div><dt>Verified for review</dt><dd>{formatCount(trades.length)}</dd></div>
          <div>
            <dt>Selection coverage</dt>
            <dd>{drilldown.truncated ? `Limit-truncated at ${formatCount(drilldown.contributors_returned)}` : `${formatCount(drilldown.contributors_returned)} returned`}</dd>
          </div>
        </dl>
        <p className={styles.coverageNote}>
          Verified counts describe the owner-authorized returned selection{drilldown.truncated ? ", not the full defined contributor population" : ""}.
        </p>
        {drilldown.exact_additive_total !== null ? (
          <p className={styles.exactTotal}>
            Exact contributor total: <strong>{drilldown.exact_additive_total}</strong> native P&amp;L units
          </p>
        ) : null}

        {drilldown.contributors_count === 0 ? (
          <div className={styles.emptyReview}>
            <h3>No contributors</h3>
            <p>No stored trade satisfies this metric membership in the displayed scope.</p>
          </div>
        ) : null}

        {coverageWarning ? (
          <p className={styles.disclosure} role="status">
            Coverage is incomplete: {drilldown.truncated
              ? `${formatCount(drilldown.contributors_returned)} of ${formatCount(drilldown.contributors_count)} defined contributors were returned by the ${DRILLDOWN_LIMIT}-trade limit`
              : `${formatCount(unresolvedCount)} returned ${unresolvedCount === 1 ? "identity does" : "identities do"} not resolve in this owner scope`}.
          </p>
        ) : null}
        {drilldown.truncated || unresolvedCount || drilldown.omissions.length ? (
          <details className={styles.omissions}>
            <summary>Coverage details and omissions</summary>
            <ul>
              {drilldown.truncated ? (
                <li>The API returned a maximum of {DRILLDOWN_LIMIT} identities; later eligible contributors are not represented in this chart, table, or review queue.</li>
              ) : null}
              {unresolvedCount ? (
                <li>{formatCount(unresolvedCount)} returned {unresolvedCount === 1 ? "identity no longer resolves" : "identities no longer resolve"} in the same owner scope and {unresolvedCount === 1 ? "is" : "are"} excluded.</li>
              ) : null}
              {drilldown.omissions.map((omission) => <li key={omission}>{omission}</li>)}
            </ul>
          </details>
        ) : null}

        {trades.length ? (
          <div className={styles.contributorGrid}>
            <section className={styles.contributorChart} aria-label="Verified contributor net P and L context">
              <div className={styles.subheading}>
                <h3>Net P&amp;L context</h3>
                <span>{formatCount(chartData.length)} of {formatCount(trades.length)} verified trades</span>
              </div>
              <p className={styles.chartNote}>Signed net P&amp;L for the first chartable verified trades. Axis numbers match chart order; hover for instrument, date, and stable trade ID.</p>
              {chartData.length ? (
                <div className={styles.contributorChartFrame}>
                  <GenericBarChart
                    data={chartData}
                    compact
                    seriesLabel="Net P&L"
                    valueFormatter={(value) => formatPnl(value)}
                  />
                </div>
              ) : (
                <p className={styles.stateMessage}>Net P&amp;L is unavailable for the verified contributors.</p>
              )}
            </section>

            <section className={styles.contributorTableSection}>
              <div className={styles.subheading}>
                <h3>Verified trades</h3>
                <span>Showing {formatCount(tableTrades.length)} of {formatCount(trades.length)} verified rows</span>
              </div>
              <div className={styles.tableScroll}>
                <table className={styles.contributorTable}>
                  <thead><tr><th>Trade</th><th>Instrument</th><th>Date</th><th>Account</th><th>P&amp;L</th></tr></thead>
                  <tbody>
                    {tableTrades.map((trade) => (
                      <tr key={`${trade.pk}-${trade.account_id}-${trade.id}`}>
                        <td>{trade.id}</td>
                        <td>{trade.symbol ?? trade.ticker}</td>
                        <td>{formatReviewDateTime(trade.entry_time)}</td>
                        <td>{trade.account}</td>
                        <td className={
                          pnlTone(trade.net_pnl) === "profit"
                            ? styles.profitValue
                            : pnlTone(trade.net_pnl) === "loss" ? styles.lossValue : undefined
                        }>{formatPnl(trade.net_pnl)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        ) : drilldown.contributors_count > 0 ? (
          <div className={styles.emptyReview}>
            <h3>No reviewable trades</h3>
            <p>None of the returned identities resolved in the same owner scope, so no review queue was created.</p>
          </div>
        ) : null}

        <div className={styles.reviewActions}>
          <button type="button" onClick={openVerifiedTrades} disabled={!trades.length}>
            Review {formatCount(trades.length)} verified {trades.length === 1 ? "trade" : "trades"}
          </button>
          <span>Tradelog re-authorizes every account-anchored identity before opening it.</span>
        </div>
      </section>
    );
  };

  const renderPerformanceGroups = (mode: "overview" | "breakdown") => {
    if (!perf) return null;

    return (
      <section className={`${styles.groups} ${mode === "overview" ? styles.overviewGroups : ""} f-column`}>
        {Object.entries(perf).map(([group, statsObj]) => {
          const sections = mode === "overview"
            ? [{ name: "Key performance", metrics: statsObj }]
            : [
                { name: "Overall Stats", metrics: statsObj },
                ...Object.entries(statsObj)
                  .filter(([k, v]) => k !== "equity_curve" && typeof v === "object")
                  .map(([sub, data]) => ({
                    name: sub.replace(/_/g, " "),
                    metrics: data as Record<string, unknown>,
                  })),
              ];

          const showGroupHeader = group !== "All" || Object.keys(perf).length > 1;

          return (
            <section key={group} className={`${styles.groupSection} f-column`}>
              {showGroupHeader ? (
                <header className={`${styles.groupHeader} f-column`}>
                  <p className={styles.groupEyebrow}>{mode === "overview" ? "Performance snapshot" : "Detailed analysis"}</p>
                  <h2 className={styles.groupTitle}>{renderGroupLabel(group)}</h2>
                  {mode === "breakdown" ? (
                    <p className={styles.groupCopy}>
                      Metrics for this grouped performance scope.
                    </p>
                  ) : null}
                </header>
              ) : null}

              <div className={`${styles.sectionStack} f-column`}>
                {sections.map(({ name, metrics }) => {
                  const supportsContributorReview = mode === "overview" || name === "Overall Stats";
                  const categories = groupMetricsIntoCategories(metrics)
                    .filter(({ title }) => mode === "overview"
                      ? OVERVIEW_CARD_TITLES.has(title)
                      : title !== "Returns");

                  const cards = categories
                    .map(({ title, data, chartType }) => {
                      const statsArray = Object.entries(data).map(([k, v]) => ({
                        title: METRIC_LABELS[k] ?? k,
                        value: v,
                        metric: k,
                      }));
                      if (!statsArray.length) return null;
                      const drilldownStats = statsArray.filter((stat) =>
                        DRILLDOWN_METRICS.has(stat.metric as DrilldownMetric),
                      );

                      const maybeCurve = metrics["equity_curve"];
                      const curve: EquityPoint[] = Array.isArray(maybeCurve)
                        ? (maybeCurve as EquityPoint[])
                        : statsObj.equity_curve;

                      let lineData: DataPoints | undefined;
                      if (chartType === "line") {
                        lineData = curve.map((d) => ({
                          idx: d.trade,
                          time: d.time,
                          value: d.value,
                        }));
                      }

                      const tradePnlData = title === "Returns"
                        ? buildTradePnlSeries(curve)
                        : undefined;

                      return (
                        <div key={`${group}-${name}-${title}`} className={styles.metricCard}>
                          <GenericStatsComponent
                            title={title}
                            stats={statsArray}
                            chartType={chartType}
                            lineData={lineData}
                            tradePnlData={tradePnlData}
                            balanceStats
                            presentation={mode === "breakdown" ? "performance" : "performance-overview"}
                          />
                          {supportsContributorReview && performanceScope?.source === "database" && drilldownStats.length ? (
                            <div className={styles.metricChips} aria-label={`${title} contributor metrics`}>
                              {drilldownStats.map((stat) => {
                                const metric = stat.metric as DrilldownMetric;
                                const selected = contributorReview?.status === "ready"
                                  && contributorReview.drilldown.metric === metric
                                  && contributorReview.drilldown.group === group;
                                const loadingMetric = contributorReview?.status === "loading"
                                  && contributorReview.metric === metric
                                  && contributorReview.group === group;
                                return (
                                  <Chip
                                    key={metric}
                                    as="button"
                                    tone="violet"
                                    type="button"
                                    className={styles.metricChip}
                                    aria-pressed={selected}
                                    disabled={loadingMetric}
                                    onClick={() => void openContributorReview(metric, group)}
                                  >
                                    {loadingMetric ? "Loading…" : `Review ${stat.title}`}
                                  </Chip>
                                );
                              })}
                            </div>
                          ) : null}
                        </div>
                      );
                    })
                    .filter(Boolean);

                  if (!cards.length) return null;

                  return (
                    <div key={name} className={`${styles.metricSection} f-column`}>
                      {mode === "breakdown" ? (
                        <div>
                          <h3 className={styles.metricSectionTitle}>{name}</h3>
                          {!supportsContributorReview ? (
                            <p className={styles.sectionDisclosure}>
                              Contributor review is omitted for this subsection because the current drilldown contract preserves only the outer group scope.
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                      <div className={mode === "overview" ? styles.overviewCards : styles.cards}>
                        {cards}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </section>
    );
  };

  return (
    <main className={`${styles.page} f-column`}>
      <header className={`${styles.hero} f-column`}>
        <span className={styles.eyebrow}>Performance intelligence</span>
        <h1>Performance</h1>
        <p className={styles.heroCopy}>
          Results, daily sessions, and detailed breakdowns for the selected scope.
        </p>
      </header>

      <section className={`${styles.analysisToolbar} f-row a-center f-wrap`} aria-label="Performance controls">
        <div className={styles.controlCluster}>
          <span className={styles.controlLabel}>View</span>
          <div className={`${styles.tabs} f-row`} role="tablist" aria-label="Performance views">
            {PERFORMANCE_TABS.map((tab, index) => (
              <button
                key={tab.id}
                id={`performance-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                aria-controls={`performance-panel-${tab.id}`}
                tabIndex={activeTab === tab.id ? 0 : -1}
                className={styles.tab}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
        <div className={styles.filterCluster}>
          <span className={styles.controlLabel}>Scope &amp; grouping</span>
          {filterBar}
        </div>
      </section>

      <section
        id="performance-panel-overview"
        role="tabpanel"
        aria-labelledby="performance-tab-overview"
        tabIndex={0}
        hidden={activeTab !== "overview"}
        className={`${styles.tabPanel} f-column`}
      >
        {activeTab === "overview" ? (
          <>
            {renderPerformanceState()}
            <DailyCalendar
              presentation="embedded"
              density="compact"
              content="all"
              userId={userId}
              allowImport={canUploadForScope}
            />
            {!loading ? renderPerformanceGroups("overview") : null}
            {!loading ? renderContributorReview() : null}
            {!loading && perf && error ? <p className={styles.error}>{error}</p> : null}
          </>
        ) : null}
      </section>

      <section
        id="performance-panel-breakdown"
        role="tabpanel"
        aria-labelledby="performance-tab-breakdown"
        tabIndex={0}
        hidden={activeTab !== "breakdown"}
        className={`${styles.tabPanel} f-column`}
      >
        {activeTab === "breakdown" ? (
          <>
            {renderPerformanceState()}
            {!loading ? renderPerformanceGroups("breakdown") : null}
            {!loading ? renderContributorReview() : null}
            {!loading && perf && error ? <p className={styles.error}>{error}</p> : null}
          </>
        ) : null}
      </section>

    </main>
  );
}
