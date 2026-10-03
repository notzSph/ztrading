"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import UploadFileComponent from "@/lib/components/uploadFile/uploadFile";
import GenericOhlcChart, { TradeProps } from "@/lib/ui/charts/ohlcChart";
import TradeTile from "@/lib/ui/tradeTile/tradeTile";
import styles from "./tradelog.module.scss";
import {
  buildAccountHref,
  buildInstrumentHref,
  buildMarketHref,
} from "@/lib/utils/instrument.utils";
import { parseApiInstant } from "@/lib/utils/chart-time.utils";
import {
  apiErrorMessage,
  buildTradeImportConfirmRequest,
  buildTradeImportPreviewRequest,
  parseTradeImportPreview,
  type TradeImportPreview,
} from "@/lib/utils/trade-import.utils";
import {
  buildTradeJournalRequest,
  type PlanAdherenceValue,
} from "@/lib/utils/trade-journal.utils";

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

type PlanAdherence = PlanAdherenceValue;

type TradeRead = {
  pk: number;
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
  journal_note?: string | null;
  setup_tags?: string[];
  mistake_tags?: string[];
  plan_adherence?: PlanAdherence | null;
};

type JournalTrade = TradeProps & {
  pk: number;
  journalNote: string;
  setupTags: string[];
  mistakeTags: string[];
  planAdherence: PlanAdherence | null;
};

function normalizeSelectorLabel(value: string) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

const mapApiTradeToTradeProps = (r: TradeRead): JournalTrade => {
  const entry = parseApiInstant(r.entry_time, "entry_time");
  const exit = parseApiInstant(r.exit_time, "exit_time");

  return {
    pk: r.pk,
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
    journalNote: r.journal_note ?? "",
    setupTags: r.setup_tags ?? [],
    mistakeTags: r.mistake_tags ?? [],
    planAdherence: r.plan_adherence ?? null,
  };
};

async function readResponseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function TradeJournalEditor({
  trade,
  apiBase,
  onSaved,
}: {
  trade: JournalTrade;
  apiBase: string;
  onSaved: (trade: JournalTrade) => void;
}) {
  const [note, setNote] = useState(trade.journalNote);
  const [setupTags, setSetupTags] = useState(trade.setupTags.join(", "));
  const [mistakeTags, setMistakeTags] = useState(trade.mistakeTags.join(", "));
  const [planAdherence, setPlanAdherence] = useState<PlanAdherence | "">(
    trade.planAdherence ?? "",
  );
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    setNote(trade.journalNote);
    setSetupTags(trade.setupTags.join(", "));
    setMistakeTags(trade.mistakeTags.join(", "));
    setPlanAdherence(trade.planAdherence ?? "");
    setFeedback("");
  }, [trade]);

  const save = async () => {
    setSaving(true);
    setFeedback("");
    try {
      if (!apiBase) throw new Error("NEXT_PUBLIC_API_URL is not set");
      const response = await fetch(`${apiBase}/api/v1/trades/${trade.pk}/journal`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          buildTradeJournalRequest({
            note,
            setupTags,
            mistakeTags,
            planAdherence,
          }),
        ),
      });
      if (response.status === 401) {
        window.location.href = "/login";
        return;
      }
      const body = await readResponseBody(response);
      if (!response.ok) {
        throw new Error(apiErrorMessage(body, response.statusText || "Journal update failed"));
      }
      const updated = mapApiTradeToTradeProps(body as TradeRead);
      onSaved(updated);
      setFeedback("Journal saved.");
    } catch (error) {
      setFeedback(`Journal error: ${(error as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className={styles.journalEditor} aria-label="Trade journal">
      <div className={styles.journalHeader}>
        <div>
          <span className={`${styles.eyebrow} uppercase`}>Trade journal</span>
          <h2>Review this execution</h2>
        </div>
        {feedback ? <p className={styles.journalFeedback} role="status">{feedback}</p> : null}
      </div>
      <div className={styles.journalFields}>
        <label className={styles.journalNoteField}>
          <span>Notes</span>
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={4000}
            rows={4}
            placeholder="Context, execution quality, and review notes"
          />
        </label>
        <div className={styles.journalMetaFields}>
          <label>
            <span>Setup tags</span>
            <input
              value={setupTags}
              onChange={(event) => setSetupTags(event.target.value)}
              placeholder="breakout, pullback"
            />
          </label>
          <label>
            <span>Mistake tags</span>
            <input
              value={mistakeTags}
              onChange={(event) => setMistakeTags(event.target.value)}
              placeholder="late entry, oversized"
            />
          </label>
          <label>
            <span>Plan adherence</span>
            <select
              value={planAdherence}
              onChange={(event) => setPlanAdherence(event.target.value as PlanAdherence | "")}
            >
              <option value="">Not reviewed</option>
              <option value="followed">Followed plan</option>
              <option value="deviated">Deviated from plan</option>
              <option value="not_applicable">Not applicable</option>
            </select>
          </label>
        </div>
      </div>
      <div className={styles.journalActions}>
        <button type="button" onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save journal"}
        </button>
        <span>Comma-separate tags; up to 12 per field.</span>
      </div>
    </section>
  );
}

export default function TradelogClient() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const apiBase = useMemo(
    () => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""),
    []
  );

  const [mode, setMode] = useState<Mode>("loading");
  const [fileName, setFileName] = useState<string>("");
  const [csvData, setCsvData] = useState<string | null>(null);
  const [trades, setTrades] = useState<JournalTrade[] | null>(null);
  const [selected, setSelected] = useState<JournalTrade | null>(null);
  const [error, setError] = useState<string>("");
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [organizationUsers, setOrganizationUsers] = useState<OrganizationUserRead[]>([]);
  const [organizationAccounts, setOrganizationAccounts] = useState<AccountRead[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [importTargetAccountId, setImportTargetAccountId] = useState<number | null>(null);
  const [sourceTimezone, setSourceTimezone] = useState("");
  const [importPreview, setImportPreview] = useState<TradeImportPreview | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [contextReady, setContextReady] = useState(false);

  const uploadWrapperClass = `${styles.uploadPage} w-100 f-column`;
  const tradesWrapperClass = `${styles.tablePage} w-100`;
  const chartWrapperClass = `${styles.chartView} w-100 h-100 f-column`;

  const wrapperClass = `${styles.tableHeader} uppercase`;
  const infoWrapper = styles.tableIdentity;
  const statsWrapper = styles.tableStats;
  const statsClass = styles.tableStat;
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

      const mapped: JournalTrade[] = raw.map(mapApiTradeToTradeProps);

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
    setImportPreview(null);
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
    setImportPreview(null);
    setMode("upload");
  };

  const handlePreviewImport = async () => {
    setError("");
    setImportPreview(null);

    try {
      if (!apiBase) throw new Error("NEXT_PUBLIC_API_URL is not set");
      if (hasActiveOrganization && importTargetAccountId == null) {
        throw new Error("Select the organization account for this import.");
      }
      const request = buildTradeImportPreviewRequest({
        csvData: csvData ?? "",
        sourceTimezone,
        sourceFilename: fileName,
        targetAccountId: hasActiveOrganization ? importTargetAccountId : null,
      });

      setImportBusy(true);
      const response = await fetch(`${apiBase}/api/v1/trades/import/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(request),
      });
      if (response.status === 401) {
        window.location.href = "/login";
        return;
      }
      const body = await readResponseBody(response);
      if (!response.ok) {
        throw new Error(apiErrorMessage(body, response.statusText || "Preview failed"));
      }
      setImportPreview(parseTradeImportPreview(body));
    } catch (e) {
      console.error(e);
      setError(`Preview failed: ${(e as Error).message}`);
    } finally {
      setImportBusy(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview) return;
    setError("");
    setImportBusy(true);

    try {
      if (!apiBase) throw new Error("NEXT_PUBLIC_API_URL is not set");
      const response = await fetch(`${apiBase}/api/v1/trades/import/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(buildTradeImportConfirmRequest(importPreview)),
      });
      if (response.status === 401) {
        window.location.href = "/login";
        return;
      }
      const body = await readResponseBody(response);
      if (!response.ok) {
        throw new Error(apiErrorMessage(body, response.statusText || "Import failed"));
      }

      setImportPreview(null);
      setCsvData(null);
      setFileName("");
      await fetchExistingTrades();
      setMode("list");
    } catch (e) {
      console.error(e);
      setError(`Import failed: ${(e as Error).message}`);
    } finally {
      setImportBusy(false);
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
              setImportPreview(null);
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
                setImportPreview(null);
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
              setImportPreview(null);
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
        {importPreview ? (
          <section className={styles.importPreview} aria-label="Trade import preview">
            <div className={styles.previewHeader}>
              <div>
                <span className={`${styles.eyebrow} uppercase`}>Non-writing preview</span>
                <h2>Confirm this normalized import</h2>
                <p className={styles.helperText}>
                  Review the reconciliation and UTC timestamps. Confirmation uses this exact stored snapshot;
                  the CSV is not parsed again.
                </p>
              </div>
              <span className={styles.previewExpiry}>
                Expires {new Date(importPreview.expires_at).toLocaleString()}
              </span>
            </div>

            <dl className={styles.reconciliationGrid}>
              <div><dt>Parsed</dt><dd>{importPreview.reconciliation.parsed}</dd></div>
              <div><dt>Eligible</dt><dd>{importPreview.reconciliation.eligible}</dd></div>
              <div><dt>Already imported</dt><dd>{importPreview.reconciliation.duplicates_existing}</dd></div>
              <div><dt>File duplicates</dt><dd>{importPreview.reconciliation.duplicates_in_file}</dd></div>
              <div><dt>Gross PnL</dt><dd>{importPreview.reconciliation.totals.gross_pnl}</dd></div>
              <div><dt>Fees</dt><dd>{importPreview.reconciliation.totals.fees}</dd></div>
              <div><dt>Net PnL</dt><dd>{importPreview.reconciliation.totals.net_pnl}</dd></div>
            </dl>

            <div className={styles.previewMeta}>
              <span>{importPreview.provenance.source_filename ?? "Unnamed CSV"}</span>
              <span>{importPreview.provenance.source_timezone}</span>
              <span>{importPreview.provenance.parser_version}</span>
              <span title={importPreview.provenance.source_sha256}>
                SHA-256 {importPreview.provenance.source_sha256.slice(0, 12)}…
              </span>
            </div>

            <div className={styles.previewTableFrame}>
              <table className={styles.previewTable}>
                <thead>
                  <tr>
                    <th>Trade</th>
                    <th>Instrument</th>
                    <th>Side</th>
                    <th>Entry (UTC)</th>
                    <th>Exit (UTC)</th>
                    <th>Qty</th>
                    <th>Net PnL</th>
                  </tr>
                </thead>
                <tbody>
                  {importPreview.sample.map((row) => (
                    <tr key={`${row.id}-${row.exit_time}`}>
                      <td>{row.id}</td>
                      <td>{row.ticker}</td>
                      <td>{row.type}</td>
                      <td>{row.entry_time}</td>
                      <td>{row.exit_time}</td>
                      <td>{row.quantity}</td>
                      <td>{row.net_pnl ?? "0"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className={styles.previewActions}>
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={importBusy || importPreview.reconciliation.eligible === 0}
              >
                {importBusy ? "Importing…" : `Confirm ${importPreview.reconciliation.eligible} trades`}
              </button>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setImportPreview(null)}
                disabled={importBusy}
              >
                Change file or settings
              </button>
            </div>
          </section>
        ) : (
          <UploadFileComponent
            src={fileName}
            onClick={() => fileInputRef.current?.click()}
            onUpdate={handlePreviewImport}
            actionLabel={importBusy ? "Previewing" : "Preview"}
            disabled={importBusy}
          />
        )}
      </main>
    );
  }

  // List screen: user has trades in DB
  if (mode === "list") {
    if (!selected) {
      return (
        <main className={tradesWrapperClass}>
          <header className={styles.pageHeader}>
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
            <div className={styles.tradeList}>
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
                <div className={styles.tableAction} aria-hidden="true" />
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
            </div>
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
        <div className={styles.chartWorkspace}>
          <div className={styles.chartFrame}>
            <GenericOhlcChart trades={[selected]} symbol={selected.symbol} />
          </div>
          <TradeJournalEditor
            trade={selected}
            apiBase={apiBase}
            onSaved={(updated) => {
              setSelected(updated);
              setTrades((current) =>
                current?.map((trade) => (trade.pk === updated.pk ? updated : trade)) ?? null,
              );
            }}
          />
        </div>
      </div>
    );
  }

  // Fallback (shouldn’t be hit)
  return (
    <div className="p-4">
      <p>Unexpected state. Try reloading the page.</p>
      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
  );
}
