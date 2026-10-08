"use client";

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

import styles from "./account.module.scss";

type EquityPoint = {
  trade: number;
  time: string;
  value: number;
};

type AccountOverview = {
  requested_identifier: string;
  resolved_identifier: string;
  account: string;
  total_trades: number;
  performance_summary: Record<string, unknown>;
  equity_curve: EquityPoint[];
  account_id?: number | null;
  organization_id?: number | null;
  starting_balance?: number | string | null;
  risk_unit_mode?: "fixed" | "percent";
  risk_unit_value?: number | string | null;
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

export default function AccountDetailClient() {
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
    () =>
      decodeURIComponent(
        Array.isArray(paramIdentifier) ? paramIdentifier[0] : paramIdentifier ?? "",
      ),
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

  const [overview, setOverview] = useState<AccountOverview | null>(null);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [organizationUsers, setOrganizationUsers] = useState<OrganizationUserRead[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(
    initialSelectedUserId,
  );
  const [contextReady, setContextReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [startingBalance, setStartingBalance] = useState("");
  const [riskUnitMode, setRiskUnitMode] = useState<"fixed" | "percent">("fixed");
  const [riskUnitValue, setRiskUnitValue] = useState("");
  const [savingRisk, setSavingRisk] = useState(false);
  const [riskNotice, setRiskNotice] = useState("");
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
          throw new Error("Account identifier is missing");
        }

        setLoading(true);
        setError("");

        const url = new URL(
          `${apiBase}/api/v1/accounts/${encodeURIComponent(identifier)}`,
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
          throw new Error(text || "Could not load account overview");
        }

        const payload = (await res.json()) as AccountOverview;
        setOverview(payload);
        setStartingBalance(payload.starting_balance == null ? "" : String(payload.starting_balance));
        setRiskUnitMode(payload.risk_unit_mode ?? "fixed");
        setRiskUnitValue(payload.risk_unit_value == null ? "" : String(payload.risk_unit_value));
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

  const saveRiskSettings = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!overview?.account_id) return;
    setSavingRisk(true);
    setRiskNotice("");
    try {
      const endpoint = overview.organization_id
        ? `${apiBase}/api/v1/organizations/me/accounts/${overview.account_id}`
        : `${apiBase}/api/v1/accounts/${overview.account_id}`;
      const res = await fetch(endpoint, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          starting_balance: startingBalance ? Number(startingBalance) : null,
          risk_unit_mode: riskUnitMode,
          risk_unit_value: riskUnitValue ? Number(riskUnitValue) : null,
        }),
      });
      if (!res.ok) throw new Error((await res.text()) || "Could not save risk settings");
      setRiskNotice("Risk settings saved");
      window.location.reload();
    } catch (err) {
      setRiskNotice((err as Error).message);
    } finally {
      setSavingRisk(false);
    }
  };

  if (loading) {
    return (
      <main className={styles.page}>
        <section className={styles.statePanel} role="status" aria-live="polite">
          <span className={styles.eyebrow}>Account analytics</span>
          <h1>Loading overview</h1>
          <p>Preparing account performance and trade history…</p>
        </section>
      </main>
    );
  }

  if (!overview) {
    return (
      <main className={styles.page}>
        <section className={styles.statePanel} role="alert">
          <span className={styles.eyebrow}>Account analytics</span>
          <h1>Overview unavailable</h1>
          <p>{error || "Account overview unavailable."}</p>
        </section>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <div>
            <span className={styles.eyebrow}>Account analytics</span>
            <h1>{overview.account ?? overview.resolved_identifier}</h1>
            <p className={styles.subtle}>Account aggregate scope</p>
          </div>
          <span className={styles.tradeCount}>{overview.total_trades} trades</span>
        </div>

        <div className={styles.metaRow}>
          <span>Requested: {overview.requested_identifier}</span>
          <span>Resolved: {overview.resolved_identifier}</span>
          <span>Scope: visible trades</span>
        </div>

        {isBusinessProfile ? (
          <div className={styles.filterGroup}>
            <label htmlFor="account-user-filter">Performance owner</label>
            <select
              id="account-user-filter"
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

        {overview.account_id && (!overview.organization_id || isBusinessProfile) ? (
          <form className={styles.riskSettings} onSubmit={saveRiskSettings}>
            <div className={styles.riskHeading}>
              <span className={styles.eyebrow}>R-multiple</span>
              <span className={styles.subtle}>Percentage mode compounds from pre-trade equity.</span>
            </div>
            <label>
              Starting balance
              <input
                type="number"
                min="0"
                step="0.01"
                value={startingBalance}
                onChange={(event) => setStartingBalance(event.target.value)}
              />
            </label>
            <label>
              1R mode
              <select value={riskUnitMode} onChange={(event) => setRiskUnitMode(event.target.value as "fixed" | "percent")}>
                <option value="fixed">Fixed amount</option>
                <option value="percent">Percent of equity</option>
              </select>
            </label>
            <label>
              1R value{riskUnitMode === "percent" ? " (%)" : ""}
              <input
                type="number"
                min="0"
                step="0.01"
                value={riskUnitValue}
                onChange={(event) => setRiskUnitValue(event.target.value)}
              />
            </label>
            <button type="submit" disabled={savingRisk}>
              {savingRisk ? "Saving…" : "Save risk settings"}
            </button>
            {riskNotice ? <span className={styles.riskNotice}>{riskNotice}</span> : null}
          </form>
        ) : null}
      </header>

      {error ? <p className={styles.errorPanel} role="alert">{error}</p> : null}

      {overview.total_trades === 0 ? (
        <section className={styles.emptyPanel}>
          <span className={styles.eyebrow}>No activity</span>
          <h2>No trades in this scope</h2>
          <p>No trades were found for this account in the current visible scope.</p>
        </section>
      ) : (
        <section className={styles.section} aria-labelledby="account-performance-title">
          <div className={styles.sectionHeading}>
            <span className={styles.eyebrow}>Analytics</span>
            <h2 id="account-performance-title">Performance overview</h2>
          </div>
          {summarySections.length ? (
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
          ) : (
            <p className={styles.emptyPanel}>Performance metrics are unavailable for these trades.</p>
          )}
        </section>
      )}
    </main>
  );
}
