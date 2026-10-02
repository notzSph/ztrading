"use client";

import Link from "next/link";
import React, { useEffect, useMemo, useRef, useState } from "react";
import GenericStatsComponent from "@/lib/ui/genericStats/genericStats";
import TickerLabel from "@/lib/ui/tickerLabel/tickerLabel";
import UploadFileComponent from "@/lib/components/uploadFile/uploadFile";
import { groupMetricsIntoCategories } from "@/lib/utils/functions.utils";
import { FilterBar } from "@/lib/components/filterBar/filterBar";
import { DataPoints, Keys } from "@/lib/utils/types.utils";
import { FILTERS_DEFINITION } from "@/lib/utils/const.utils";
import DailyCalendar from "@/lib/ui/genericCalendar/genericCalendar";
import {
  buildAccountHref,
  buildInstrumentHref,
  buildMarketHref,
} from "@/lib/utils/instrument.utils";
import styles from "./performance.module.scss";

type EquityPoint = { trade: number; time: string; value: number };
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
type PerformanceTab = "overview" | "breakdown" | "daily";

const PERFORMANCE_TABS: Array<{ id: PerformanceTab; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "breakdown", label: "Breakdown" },
  { id: "daily", label: "Daily" },
];
const OVERVIEW_CARD_TITLES = new Set([
  "Trades Overview",
  "P&L Stats",
  "Drawdown Stats",
]);

function normalizeSelectorLabel(value: string) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

export default function PerformanceDashboard() {
  const fileInputRef = useRef<HTMLInputElement>(null);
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

  const onChangeFilter = (key: Keys, value: unknown) => {
    if (key === "by") setBy(typeof value === "string" && value ? value : "All");
    if (key === "compact") setCompact(Boolean(value));
    if (key === "userId") setUserId(typeof value === "number" ? value : null);
  };

  const pageScopeLabel = isBusinessProfile
    ? userId == null
      ? organizationName
      : scopeUsers.find((user) => user.id === userId)?.username ?? "Selected user"
    : currentUser?.active_scope === "combined"
      ? "Combined personal + business"
      : "Personal workspace";
  const groupingLabel = by === "All" ? "Overview" : `Grouped by ${by}`;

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
    setError("");
    setLoading(true);

    try {
      if (!apiBase) throw new Error("NEXT_PUBLIC_API_URL is not set");

      const res = await fetch(`${apiBase}/api/v1/performance`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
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
      setPerf(!performance || Object.keys(performance).length === 0 ? null : performance);
    } catch (e) {
      setPerf(null);
      setError(`Fetch error: ${(e as Error).message}`);
    } finally {
      setLoading(false);
    }
  };


  // ✅ Upload CSV -> compute via POST (your original handleFetch, but calling FastAPI directly)
  const handleFetch = async () => {
    setError("");
    setPerf(null);

    if (!csvData) {
      setError("Please select a CSV file first.");
      return;
    }

    try {
      if (!apiBase) throw new Error("NEXT_PUBLIC_API_URL is not set");

      const res = await fetch(`${apiBase}/api/v1/performance`, {
        method: "POST",
        credentials: "include", // ✅ send session cookie
        headers: { "Content-Type": "application/json" },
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
      setPerf(performance);
    } catch (e) {
      setError(`Fetch error: ${(e as Error).message}`);
    }
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPerf(null);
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
    const loadContext = async () => {
      try {
        if (!apiBase) throw new Error("NEXT_PUBLIC_API_URL is not set");

        const meRes = await fetch(`${apiBase}/api/v1/auth/me`, {
          credentials: "include",
          cache: "no-store",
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
        setError(`Fetch error: ${(e as Error).message}`);
        setLoading(false);
      }
    };

    loadContext();
  }, [apiBase]);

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
              style={{ display: "none" }}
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

  const renderPerformanceGroups = (mode: "overview" | "breakdown") => {
    if (!perf) return null;

    return (
      <section className={`${styles.groups} ${mode === "overview" ? styles.overviewGroups : ""}`}>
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

          return (
            <section key={group} className={styles.groupSection}>
              <header className={`${styles.groupHeader} f-column`}>
                <h2 className={styles.groupTitle}>{renderGroupLabel(group)}</h2>
                <p className={styles.groupCopy}>
                  {mode === "overview"
                    ? "A focused read of core results, equity, drawdown, and win/loss balance."
                    : group === "All"
                      ? "This section contains every metric available for the current performance scope."
                      : "This grouped section preserves the existing drill-down path and metric behavior."}
                </p>
              </header>

              <div className={`${styles.sectionStack} f-column`}>
                {sections.map(({ name, metrics }) => {
                  const cards = groupMetricsIntoCategories(metrics)
                    .filter(({ title }) => mode === "breakdown" || OVERVIEW_CARD_TITLES.has(title))
                    .map(({ title, data, chartType }) => {
                      const statsArray = Object.entries(data).map(([k, v]) => ({
                        title: k,
                        value: v,
                      }));
                      if (!statsArray.length) return null;

                      let lineData: DataPoints | undefined;
                      if (chartType === "line") {
                        const maybeCurve = metrics["equity_curve"];
                        const curve: EquityPoint[] = Array.isArray(maybeCurve)
                          ? (maybeCurve as EquityPoint[])
                          : statsObj.equity_curve;

                        lineData = curve.map((d) => ({
                          idx: d.trade,
                          time: d.time,
                          value: d.value,
                        }));
                      }

                      return (
                        <GenericStatsComponent
                          key={`${group}-${name}-${title}`}
                          title={title}
                          stats={statsArray}
                          chartType={chartType}
                          lineData={lineData}
                          balanceStats
                          presentation={mode === "breakdown" ? "performance" : "performance-overview"}
                        />
                      );
                    })
                    .filter(Boolean);

                  if (!cards.length) return null;

                  return (
                    <div key={name} className={`${styles.metricSection} f-column`}>
                      <h3 className={styles.metricSectionTitle}>{name}</h3>
                      <div className={mode === "overview" ? `${styles.overviewCards} flex f-wrap` : styles.cards}>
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
    <main className={styles.page}>
      <header className={styles.hero}>
        <span className={`${styles.eyebrow} uppercase`}>Performance</span>
        <div>
          <h1>Performance Analytics</h1>
          <p className={styles.heroCopy}>
            Review grouped trade analytics, compare visible scopes, and open drill-down pages directly from
            grouped performance rows where they already exist.
          </p>
        </div>
        <div className={styles.metaRow}>
          <span className={styles.metaPill}>{pageScopeLabel}</span>
          <span className={styles.metaPill}>{groupingLabel}</span>
          <span className={styles.metaPill}>
            {loading
              ? "Loading groups"
              : `${Object.keys(perf ?? {}).length} visible groups`}
          </span>
        </div>
      </header>

      <section className={styles.controlsSection}>
        <span className={`${styles.sectionLabel} uppercase`}>Controls</span>
        {filterBar}
      </section>

      <div className={`${styles.tabs} f-row f-wrap`} role="tablist" aria-label="Performance views">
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
            {!loading ? renderPerformanceGroups("overview") : null}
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
            {!loading && perf && error ? <p className={styles.error}>{error}</p> : null}
            <DailyCalendar
              presentation="embedded"
              content="timing"
              userId={userId}
              allowImport={canUploadForScope}
            />
          </>
        ) : null}
      </section>

      <section
        id="performance-panel-daily"
        role="tabpanel"
        aria-labelledby="performance-tab-daily"
        tabIndex={0}
        hidden={activeTab !== "daily"}
        className={`${styles.tabPanel} f-column`}
      >
        {activeTab === "daily" ? (
          <DailyCalendar
            presentation="embedded"
            content="calendar"
            userId={userId}
            allowImport={canUploadForScope}
          />
        ) : null}
      </section>
    </main>
  );
}
