"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import UploadFileComponent from "@/lib/components/uploadFile/uploadFile";
import GenericOhlcChart, {
  TradeProps,
  TradesData,
} from "@/lib/ui/charts/ohlcChart";
import TradeTile from "@/lib/ui/tradeTile/tradeTile";
import styles from "./tradelog.module.scss";
import {
  buildAccountHref,
  buildInstrumentHref,
  buildMarketHref,
} from "@/lib/utils/instrument.utils";
import { parseApiInstant } from "@/lib/utils/chart-time.utils";

type Mode = "loading" | "upload" | "list" | "chart";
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
type AccountRead = {
  id: number;
  name: string;
  owner_user_id?: number | null;
  assigned_user_id?: number | null;
  organization_id?: number | null;
};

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

function normalizeSelectorLabel(value: string) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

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

export default function TradelogClient() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const apiBase = useMemo(
    () => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""),
    []
  );

  const [mode, setMode] = useState<Mode>("loading");
  const [fileName, setFileName] = useState<string>("");
  const [csvData, setCsvData] = useState<string | null>(null);
  const [trades, setTrades] = useState<TradesData | null>(null);
  const [selected, setSelected] = useState<TradeProps | null>(null);
  const [error, setError] = useState<string>("");
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [organizationUsers, setOrganizationUsers] = useState<OrganizationUserRead[]>([]);
  const [organizationAccounts, setOrganizationAccounts] = useState<AccountRead[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [importTargetAccountId, setImportTargetAccountId] = useState<number | null>(null);
  const [sourceTimezone, setSourceTimezone] = useState("");
  const [contextReady, setContextReady] = useState(false);

  const uploadWrapperClass = `${styles.uploadPage} w-100 f-column`;
  const tradesWrapperClass = `${styles.tablePage} w-100`;
  const chartWrapperClass = `${styles.chartView} w-100 h-100 f-column`;

  const wrapperClass = `${styles.tableHeader} uppercase w-100 h-100 f-row a-center py-5`;
  const infoWrapper = `w-30`;
  const statsWrapper = `w-60 f-row j-start a-center j-between pr-5`;
  const statsClass = `w-20 px-3 j-start`;
  const isBusinessProfile = Boolean(
    currentUser?.organization_id && currentUser?.is_organization_admin
  );
  const hasActiveOrganization = Boolean(currentUser?.organization_id);
  const isCombinedScope = currentUser?.active_scope === "combined";
  const organizationName = currentUser?.organization?.name ?? "Organization";
  const scopeUsers = useMemo(() => {
    const normalizedOrganizationName = normalizeSelectorLabel(organizationName);

    return organizationUsers.filter(
      (user) => normalizeSelectorLabel(user.username) !== normalizedOrganizationName,
    );
  }, [organizationName, organizationUsers]);

  const fetchExistingTrades = async () => {
    try {
      if (!apiBase) {
        throw new Error("NEXT_PUBLIC_API_URL is not set");
      }

      setError("");
      const url = new URL(`${apiBase}/api/v1/trades`);
      if (selectedUserId != null) {
        url.searchParams.set("user_id", String(selectedUserId));
      }

      const res = await fetch(url.toString(), {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      });

      if (res.status === 401) {
        window.location.href = "/login";
        return;
      }

      if (!res.ok) {
        const txt = await res.text();
        throw new Error(txt || res.statusText);
      }

      const raw = (await res.json()) as TradeRead[];

      if (!raw || raw.length === 0) {
        setTrades([]);
        if (!isBusinessProfile && !isCombinedScope) {
          setMode("upload");
        } else {
          setMode("list");
        }
        return;
      }

      const mapped: TradeProps[] = raw.map(mapApiTradeToTradeProps);

      setTrades(mapped);
      setMode("list");
    } catch (e) {
      console.error(e);
      setError(`Failed to load existing trades: ${(e as Error).message}`);
      setMode("upload");
    }
  };

  // -----------------------
  // 1) On mount → check if user already has trades
  // -----------------------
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

        if (me.organization_id) {
          const accountsRes = await fetch(`${apiBase}/api/v1/accounts`, {
            credentials: "include",
            cache: "no-store",
          });
          if (accountsRes.status === 401) {
            window.location.href = "/login";
            return;
          }
          if (!accountsRes.ok) {
            const txt = await accountsRes.text();
            throw new Error(txt || "Could not load organization accounts");
          }
          const accounts = (await accountsRes.json()) as AccountRead[];
          setOrganizationAccounts(accounts);
        } else {
          setOrganizationAccounts([]);
        }

        setContextReady(true);
      } catch (e) {
        console.error(e);
        setError(`Failed to load tradelog context: ${(e as Error).message}`);
        setMode("upload");
      }
    };

    loadContext();
  }, [apiBase]);

  useEffect(() => {
    if (!contextReady) {
      return;
    }
    fetchExistingTrades();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contextReady, selectedUserId]);

  useEffect(() => {
    if (!isBusinessProfile || selectedUserId == null) {
      return;
    }

    if (!scopeUsers.some((user) => user.id === selectedUserId)) {
      setSelectedUserId(null);
    }
  }, [isBusinessProfile, scopeUsers, selectedUserId]);

  // -----------------------
  // 2) Handle file selection → csvData
  // -----------------------
  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError("");
    setSelected(null);

    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => setCsvData(reader.result as string);
    reader.onerror = () => setError("Failed to read file.");
    reader.readAsText(file, "utf-8");
  };

  const openImportScreen = () => {
    setCsvData(null);
    setFileName("");
    setError("");
    setImportTargetAccountId(null);
    setSourceTimezone("");
    setMode("upload");
  };

  // -----------------------
  // 3) POST csvData → /api/v1/trades/import
  // -----------------------
  const handleFetchTrades = async () => {
    if (!csvData) {
      setError("Please select a CSV file first.");
      return;
    }
    if (hasActiveOrganization && importTargetAccountId == null) {
      setError("Please select the organization account for this import.");
      return;
    }
    if (!sourceTimezone.trim()) {
      setError("Please enter the IANA timezone used by timezone-naive CSV timestamps.");
      return;
    }
    setError("");

    try {
      if (!apiBase) {
        throw new Error("NEXT_PUBLIC_API_URL is not set");
      }

      const res = await fetch(`${apiBase}/api/v1/trades/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        // matches TradeCsvImport schema
        body: JSON.stringify({
          csv_data: csvData,
          source_timezone: sourceTimezone.trim(),
          std_ticker: true,
          target_account_id: hasActiveOrganization ? importTargetAccountId : null,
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

      await res.json();
      await fetchExistingTrades();
      setMode("list");
    } catch (e) {
      console.error(e);
      setError(`Fetch error: ${(e as Error).message}`);
    }
  };

  // -----------------------
  // 4) Render by mode
  // -----------------------

  if (mode === "loading") {
    return (
      <section className={styles.statePanel} aria-live="polite" aria-busy="true">
        <span className={`${styles.eyebrow} uppercase`}>Tradelog</span>
        <h1>Loading trades</h1>
        <p>Preparing the current workspace and its visible trade history…</p>
      </section>
    );
  }

  // Upload screen (used both when no trades yet and when user clicks "Import from CSV")
  if (mode === "upload") {
    return (
      <main className={uploadWrapperClass}>
        <header className={styles.pageHeader}>
          <span className={`${styles.eyebrow} uppercase`}>Tradelog import</span>
          <h1>Import trades from CSV</h1>
          <p>Select the destination account when required, then choose a CSV to review and import.</p>
        </header>
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv"
          onChange={handleFile}
          style={{ display: "none" }}
        />
        {error && <p className={styles.error} role="alert">{error}</p>}
        {(hasActiveOrganization || (trades && trades.length > 0)) && (
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => {
              setCsvData(null);
              setFileName("");
              setError("");
              setImportTargetAccountId(null);
              setSourceTimezone("");
              setMode("list");
            }}
          >
            ⟵ Back to tradelog
          </button>
        )}
        {hasActiveOrganization ? (
          <div className={styles.importContext}>
            <label htmlFor="tradelog-import-account" className="mr-2">
              Organization account
            </label>
            <select
              id="tradelog-import-account"
              value={importTargetAccountId ?? ""}
              onChange={(event) => {
                setError("");
                setImportTargetAccountId(
                  event.target.value ? Number(event.target.value) : null
                );
              }}
              disabled={organizationAccounts.length === 0}
            >
              <option value="">Select organization account</option>
              {organizationAccounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </select>
            {organizationAccounts.length === 0 ? (
              <p className={styles.helperText}>No organization accounts are assigned or available for import.</p>
            ) : null}
          </div>
        ) : null}
        <div className={styles.importContext}>
          <label htmlFor="tradelog-source-timezone">Source timezone</label>
          <input
            id="tradelog-source-timezone"
            list="tradelog-timezone-options"
            value={sourceTimezone}
            onChange={(event) => {
              setError("");
              setSourceTimezone(event.target.value);
            }}
            placeholder="e.g. America/New_York"
            autoComplete="off"
          />
          <datalist id="tradelog-timezone-options">
            <option value="UTC" />
            <option value="America/New_York" />
            <option value="America/Chicago" />
            <option value="Europe/London" />
            <option value="Europe/Rome" />
            <option value="Asia/Tokyo" />
            <option value="Australia/Sydney" />
          </datalist>
          <p className={styles.helperText}>
            Required for timestamps without an offset. Timestamps with Z or an explicit offset,
            and Unix seconds or milliseconds, keep their represented instant.
          </p>
        </div>
        <UploadFileComponent
          src={fileName}
          onClick={() => fileInputRef.current?.click()}
          onUpdate={handleFetchTrades}
        />
      </main>
    );
  }

  // List screen: user has trades in DB
  if (mode === "list") {
    if (!selected) {
      return (
        <main className={tradesWrapperClass}>
          <header className={styles.pageHeader}>
            <span className={`${styles.eyebrow} uppercase`}>Journal</span>
            <div className={styles.titleRow}>
              <div>
                <h1>Tradelog</h1>
                <p>Review the visible trade history, open entity details, or analyze a trade on its chart.</p>
              </div>
              <button type="button" onClick={openImportScreen}>
                Import from CSV
              </button>
            </div>
          </header>
          <div className={styles.toolbar}>
            {isBusinessProfile ? (
              <div className={styles.filterField}>
                <label htmlFor="tradelog-user-filter" className="mr-2">
                  User
                </label>
                <select
                  id="tradelog-user-filter"
                  className={styles.filterSelect}
                  value={selectedUserId ?? ""}
                  onChange={(event) => {
                    setSelected(null);
                    setError("");
                    setSelectedUserId(
                      event.target.value ? Number(event.target.value) : null
                    );
                    setMode("list");
                  }}
                >
                  <option value="">{organizationName}</option>
                  {scopeUsers.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.username}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <span className={styles.scopeLabel}>Current workspace scope</span>
            )}
            <span className={styles.tradeCount}>{trades?.length ?? 0} trades</span>
          </div>
          {error && <p className={styles.error} role="alert">{error}</p>}
          {!trades || trades.length === 0 ? (
            <section className={styles.emptyState}>
              <h2>No trades found</h2>
              <p>No trades are available for the selected scope. Import a CSV or choose another user scope.</p>
              <button type="button" onClick={openImportScreen}>Import from CSV</button>
            </section>
          ) : (
            <>
              <div className={wrapperClass}>
                <div className={infoWrapper}>
                  <b>Instrument @ Entry Time</b>
                </div>

                <div className={statsWrapper}>
                  <p className={statsClass}>
                    <b>Account</b>
                  </p>
                  <p className={statsClass}>
                    <b>Type</b>
                  </p>

                  <p className={statsClass}>
                    <b>Qty</b>
                  </p>
                  <p className={`${statsClass}`}>
                    <b>Net Pnl</b>
                  </p>

                  <p className={statsClass}>
                    <b>Aggregate Pnl</b>
                  </p>
                </div>
                <div className="w-10" aria-hidden="true" />
              </div>
              {trades.map((t) => (
                <TradeTile
                  key={`${t.id}-${t.exitUnix}-${t.qty}`}
                  trade={t}
                  label={"Analyze"}
                  instrumentHref={buildInstrumentHref(t.ticker, selectedUserId)}
                  marketHref={
                    t.market ? buildMarketHref(t.market, selectedUserId) : undefined
                  }
                  accountHref={buildAccountHref(t.account, selectedUserId)}
                  onClick={() => {
                    setSelected(t);
                    setMode("chart");
                  }}
                />
              ))}
            </>
          )}
        </main>
      );
    }
  }

  // Chart view
  if (mode === "chart" && selected) {
    return (
      <div className={chartWrapperClass}>
        <button
          className={styles.backButton}
          onClick={() => {
            setSelected(null);
            setMode("list");
          }}
        >
          ⟵ Back to list
        </button>
        <div style={{ flex: 1, minHeight: 0 }}>
          <GenericOhlcChart trades={[selected]} symbol={selected.symbol} />
        </div>
      </div>
    );
  }

  // Fallback (shouldn’t be hit)
  return (
    <div className="p-4">
      <p>Unexpected state. Try reloading the page.</p>
      {error && <p style={{ color: "red", marginTop: 12 }}>{error}</p>}
    </div>
  );
}
