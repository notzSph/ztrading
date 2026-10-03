"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import UploadFileComponent from "@/lib/components/uploadFile/uploadFile";
import GenericOhlcChart, { TradeProps } from "@/lib/ui/charts/ohlcChart";
import TradeTile from "@/lib/ui/tradeTile/tradeTile";
import styles from "./tradelog.module.scss";
import { buildAccountHref, buildInstrumentHref, buildMarketHref } from "@/lib/utils/instrument.utils";
import { parseApiInstant } from "@/lib/utils/chart-time.utils";
import {
  apiErrorMessage,
  buildTradeImportConfirmRequest,
  buildTradeImportPreviewRequest,
  parseTradeImportPreview,
  type TradeImportPreview,
} from "@/lib/utils/trade-import.utils";
import { buildTradeJournalRequest, buildTradeReviewRequest, type PlanAdherenceValue } from "@/lib/utils/trade-journal.utils";
import {
  collectTradeTags,
  DEFAULT_TRADE_REVIEW_FILTERS,
  equalTradeReviewFilters,
  filterAndOrderTrades,
  getTradeNavigation,
  materializeTradeReviewQueue,
  shouldBlockTradeNavigation,
  type TradeReviewFilters,
} from "@/lib/utils/trade-review.utils";
import {
  buildPresetCollectionUrl,
  buildPresetCreateRequest,
  buildPresetItemUrl,
  buildPresetUpdateRequest,
  decodeTradeReviewFilters,
  removePreset,
  replacePreset,
  type TradeFilterPreset,
} from "@/lib/utils/trade-filter-presets.utils";

type Mode = "loading" | "upload" | "list" | "chart";
type CurrentUser = {
  id: number;
  organization_id?: number | null;
  organization?: { name: string } | null;
  is_organization_admin?: boolean;
  active_scope?: "personal" | "organization" | "combined";
};
type OrganizationUserRead = { id: number; username: string; email: string; is_organization_admin: boolean };
type AccountRead = { id: number; name: string; owner_user_id?: number | null; assigned_user_id?: number | null; organization_id?: number | null };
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
  reviewed?: boolean;
};

type JournalTrade = TradeProps & {
  pk: number;
  journalNote: string;
  setupTags: string[];
  mistakeTags: string[];
  planAdherence: PlanAdherence | null;
  reviewed: boolean;
};

const normalizeSelectorLabel = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
const money = (value: number) => Number.isFinite(value) ? value.toFixed(2) : "0.00";

const mapApiTradeToTradeProps = (trade: TradeRead): JournalTrade => {
  const entry = parseApiInstant(trade.entry_time, "entry_time");
  const exit = parseApiInstant(trade.exit_time, "exit_time");
  return {
    pk: trade.pk,
    id: trade.id,
    account: trade.account,
    market: trade.market ?? null,
    ticker: trade.ticker,
    symbol: trade.symbol ?? null,
    name: trade.name ?? null,
    logoUrl: trade.logo_url ?? null,
    type: trade.type,
    entryTime: entry.date,
    exitTime: exit.date,
    entryUnix: entry.unixSeconds,
    exitUnix: exit.unixSeconds,
    entryPrice: Number(trade.entry_price),
    exitPrice: Number(trade.exit_price),
    qty: Number(trade.quantity),
    fees: Number(trade.fees ?? 0),
    swap: Number(trade.swap ?? 0),
    grossPnl: Number(trade.gross_pnl ?? 0),
    netPnl: Number(trade.net_pnl ?? 0),
    cumulativePnl: Number(trade.cumulative_pnl ?? 0),
    journalNote: trade.journal_note ?? "",
    setupTags: trade.setup_tags ?? [],
    mistakeTags: trade.mistake_tags ?? [],
    planAdherence: trade.plan_adherence ?? null,
    reviewed: trade.reviewed ?? false,
  };
};

async function readResponseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try { return JSON.parse(text); } catch { return text; }
}

function TradeFacts({ trade, userId }: { trade: JournalTrade; userId: number | null }) {
  const duration = Math.max(0, trade.exitUnix - trade.entryUnix);
  const facts = [
    ["Direction", trade.type],
    ["Quantity", String(trade.qty)],
    ["Entry", `${money(trade.entryPrice)} · ${trade.entryTime.toLocaleString()}`],
    ["Exit", `${money(trade.exitPrice)} · ${trade.exitTime.toLocaleString()}`],
    ["Duration", `${Math.floor(duration / 60)}m ${duration % 60}s`],
    ["Gross PnL", money(trade.grossPnl)],
    ["Fees + swap", money(trade.fees + trade.swap)],
    ["Net PnL", money(trade.netPnl)],
  ];
  return (
    <section className={styles.tradeFacts} aria-label="Trade facts">
      <div className={styles.factIdentity}>
        <div>
          <span className={`${styles.eyebrow} uppercase`}>Execution facts</span>
          <h2>{trade.name ?? trade.ticker}</h2>
        </div>
        <div className={styles.entityLinks}>
          <Link href={buildInstrumentHref(trade.ticker, userId)}>Instrument</Link>
          {trade.market ? <Link href={buildMarketHref(trade.market, userId)}>Market</Link> : null}
          <Link href={buildAccountHref(trade.account, userId)}>{trade.account}</Link>
        </div>
      </div>
      <dl className={styles.factsGrid}>
        {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
    </section>
  );
}

function TradeJournalEditor({
  trade,
  apiBase,
  onSaved,
  onDirtyChange,
}: {
  trade: JournalTrade;
  apiBase: string;
  onSaved: (trade: JournalTrade) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [note, setNote] = useState(trade.journalNote);
  const [setupTags, setSetupTags] = useState(trade.setupTags.join(", "));
  const [mistakeTags, setMistakeTags] = useState(trade.mistakeTags.join(", "));
  const [planAdherence, setPlanAdherence] = useState<PlanAdherence | "">(trade.planAdherence ?? "");
  const [reviewed, setReviewed] = useState(trade.reviewed);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "saved" | "error"; text: string } | null>(null);

  useEffect(() => {
    setNote(trade.journalNote);
    setSetupTags(trade.setupTags.join(", "));
    setMistakeTags(trade.mistakeTags.join(", "));
    setPlanAdherence(trade.planAdherence ?? "");
    setReviewed(trade.reviewed);
    setFeedback(null);
  }, [trade]);

  const dirty = note !== trade.journalNote
    || setupTags !== trade.setupTags.join(", ")
    || mistakeTags !== trade.mistakeTags.join(", ")
    || planAdherence !== (trade.planAdherence ?? "")
    || reviewed !== trade.reviewed;
  const journalDirty = note !== trade.journalNote
    || setupTags !== trade.setupTags.join(", ")
    || mistakeTags !== trade.mistakeTags.join(", ")
    || planAdherence !== (trade.planAdherence ?? "");
  const reviewDirty = reviewed !== trade.reviewed;

  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);

  const save = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      if (!apiBase) throw new Error("NEXT_PUBLIC_API_URL is not set");
      let updatedBody: TradeRead | null = null;
      if (journalDirty) {
        const response = await fetch(`${apiBase}/api/v1/trades/${trade.pk}/journal`, {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(buildTradeJournalRequest({ note, setupTags, mistakeTags, planAdherence })),
        });
        if (response.status === 401) { window.location.href = "/login"; return; }
        const body = await readResponseBody(response);
        if (!response.ok) throw new Error(apiErrorMessage(body, response.statusText || "Journal update failed"));
        updatedBody = body as TradeRead;
      }
      if (reviewDirty) {
        const response = await fetch(`${apiBase}/api/v1/trades/${trade.pk}/review`, {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(buildTradeReviewRequest(reviewed)),
        });
        if (response.status === 401) { window.location.href = "/login"; return; }
        const body = await readResponseBody(response);
        if (!response.ok) throw new Error(apiErrorMessage(body, response.statusText || "Review status update failed"));
        updatedBody = body as TradeRead;
      }
      if (!updatedBody) return;
      const updated = mapApiTradeToTradeProps(updatedBody);
      onSaved(updated);
      setFeedback({ kind: "saved", text: "Review saved" });
    } catch (error) {
      setFeedback({ kind: "error", text: `Save failed: ${(error as Error).message}` });
    } finally { setSaving(false); }
  };

  return (
    <section className={styles.journalEditor} aria-label="Trade review">
      <div className={styles.journalHeader}>
        <div><span className={`${styles.eyebrow} uppercase`}>Trade review</span><h2>Decision journal</h2></div>
        <label className={styles.reviewToggle}>
          <input type="checkbox" checked={reviewed} onChange={(event) => { setReviewed(event.target.checked); setFeedback(null); }} />
          <span>Reviewed</span>
        </label>
      </div>
      <div className={styles.journalFields}>
        <label className={styles.journalNoteField}><span>Notes</span><textarea value={note} onChange={(event) => { setNote(event.target.value); setFeedback(null); }} maxLength={4000} rows={5} placeholder="Context, execution quality, and what to repeat next time" /></label>
        <div className={styles.journalMetaFields}>
          <label><span>Setup tags</span><input value={setupTags} onChange={(event) => { setSetupTags(event.target.value); setFeedback(null); }} placeholder="breakout, pullback" /></label>
          <label><span>Mistake tags</span><input value={mistakeTags} onChange={(event) => { setMistakeTags(event.target.value); setFeedback(null); }} placeholder="late entry, oversized" /></label>
          <label><span>Plan adherence</span><select value={planAdherence} onChange={(event) => { setPlanAdherence(event.target.value as PlanAdherence | ""); setFeedback(null); }}><option value="">Not assessed</option><option value="followed">Followed plan</option><option value="deviated">Deviated from plan</option><option value="not_applicable">Not applicable</option></select></label>
        </div>
      </div>
      <div className={styles.journalActions}>
        <button type="button" onClick={save} disabled={saving || !dirty}>{saving ? "Saving…" : dirty ? "Save review" : "Saved"}</button>
        <span className={feedback?.kind === "error" ? styles.feedbackError : styles.feedbackSaved} role="status">{feedback?.text ?? (dirty ? "Unsaved changes" : "All changes saved")}</span>
        <span className={styles.tagHint}>Comma-separate tags; up to 12 per field.</span>
      </div>
    </section>
  );
}

export default function TradelogClient() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const listScrollRef = useRef(0);
  const apiBase = useMemo(() => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""), []);
  const [mode, setMode] = useState<Mode>("loading");
  const [fileName, setFileName] = useState("");
  const [csvData, setCsvData] = useState<string | null>(null);
  const [trades, setTrades] = useState<JournalTrade[] | null>(null);
  const [selected, setSelected] = useState<JournalTrade | null>(null);
  const [error, setError] = useState("");
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [organizationUsers, setOrganizationUsers] = useState<OrganizationUserRead[]>([]);
  const [organizationAccounts, setOrganizationAccounts] = useState<AccountRead[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [importTargetAccountId, setImportTargetAccountId] = useState<number | null>(null);
  const [sourceTimezone, setSourceTimezone] = useState("");
  const [importPreview, setImportPreview] = useState<TradeImportPreview | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [contextReady, setContextReady] = useState(false);
  const [filters, setFilters] = useState<TradeReviewFilters>(DEFAULT_TRADE_REVIEW_FILTERS);
  const [presets, setPresets] = useState<TradeFilterPreset[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null);
  const [presetName, setPresetName] = useState("");
  const [presetBusy, setPresetBusy] = useState(false);
  const [presetFeedback, setPresetFeedback] = useState("");
  const [isDirty, setIsDirty] = useState(false);
  const [reviewOrderPks, setReviewOrderPks] = useState<number[]>([]);

  const isBusinessProfile = Boolean(currentUser?.organization_id && currentUser?.is_organization_admin);
  const hasActiveOrganization = Boolean(currentUser?.organization_id);
  const isCombinedScope = currentUser?.active_scope === "combined";
  const organizationName = currentUser?.organization?.name ?? "Organization";
  const scopeUsers = useMemo(() => {
    const organization = normalizeSelectorLabel(organizationName);
    return organizationUsers.filter((user) => normalizeSelectorLabel(user.username) !== organization);
  }, [organizationName, organizationUsers]);
  const visibleTrades = useMemo(() => filterAndOrderTrades(trades ?? [], filters), [trades, filters]);
  const setupOptions = useMemo(() => collectTradeTags(trades ?? [], "setupTags"), [trades]);
  const mistakeOptions = useMemo(() => collectTradeTags(trades ?? [], "mistakeTags"), [trades]);
  const reviewTrades = useMemo(
    () => materializeTradeReviewQueue(trades ?? [], reviewOrderPks),
    [reviewOrderPks, trades],
  );
  const navigation = useMemo(() => selected ? getTradeNavigation(reviewTrades, selected.pk) : null, [selected, reviewTrades]);

  const confirmNavigation = () => !shouldBlockTradeNavigation(isDirty, () => window.confirm("Discard unsaved trade review changes?"));
  const updateFilter = <K extends keyof TradeReviewFilters>(key: K, value: TradeReviewFilters[K]) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setSelectedPresetId(null);
  };

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => { if (isDirty) { event.preventDefault(); event.returnValue = ""; } };
    const guardLinkNavigation = (event: MouseEvent) => {
      if (!isDirty || event.defaultPrevented || event.button !== 0) return;
      const target = event.target;
      const anchor = target instanceof Element ? target.closest("a[href]") : null;
      if (anchor && !window.confirm("Discard unsaved trade review changes?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", guardLinkNavigation, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", guardLinkNavigation, true);
    };
  }, [isDirty]);

  const fetchExistingTrades = async () => {
    try {
      if (!apiBase) throw new Error("NEXT_PUBLIC_API_URL is not set");
      setError("");
      const url = new URL(`${apiBase}/api/v1/trades`);
      if (selectedUserId != null) url.searchParams.set("user_id", String(selectedUserId));
      const response = await fetch(url.toString(), { credentials: "include", cache: "no-store" });
      if (response.status === 401) { window.location.href = "/login"; return; }
      if (!response.ok) throw new Error(await response.text() || response.statusText);
      const mapped = ((await response.json()) as TradeRead[]).map(mapApiTradeToTradeProps);
      setTrades(mapped);
      setMode(mapped.length || isBusinessProfile || isCombinedScope ? "list" : "upload");
    } catch (cause) {
      setError(`Failed to load existing trades: ${(cause as Error).message}`);
      setMode("upload");
    }
  };

  useEffect(() => {
    const loadContext = async () => {
      try {
        if (!apiBase) throw new Error("NEXT_PUBLIC_API_URL is not set");
        const meResponse = await fetch(`${apiBase}/api/v1/auth/me`, { credentials: "include", cache: "no-store" });
        if (meResponse.status === 401) { window.location.href = "/login"; return; }
        if (!meResponse.ok) throw new Error(await meResponse.text() || "Could not load current user");
        const me = (await meResponse.json()) as CurrentUser;
        setCurrentUser(me);
        if (me.organization_id && me.is_organization_admin) {
          const usersResponse = await fetch(`${apiBase}/api/v1/organizations/me/users`, { credentials: "include", cache: "no-store" });
          if (!usersResponse.ok) throw new Error(await usersResponse.text() || "Could not load organization users");
          setOrganizationUsers(await usersResponse.json() as OrganizationUserRead[]);
        }
        if (me.organization_id) {
          const accountsResponse = await fetch(`${apiBase}/api/v1/accounts`, { credentials: "include", cache: "no-store" });
          if (!accountsResponse.ok) throw new Error(await accountsResponse.text() || "Could not load accounts");
          setOrganizationAccounts(await accountsResponse.json() as AccountRead[]);
        }
        setContextReady(true);
      } catch (cause) { setError(`Failed to load tradelog context: ${(cause as Error).message}`); setMode("upload"); }
    };
    void loadContext();
  }, [apiBase]);

  useEffect(() => { if (contextReady) void fetchExistingTrades(); }, [contextReady, selectedUserId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (isBusinessProfile && selectedUserId != null && !scopeUsers.some((user) => user.id === selectedUserId)) setSelectedUserId(null); }, [isBusinessProfile, scopeUsers, selectedUserId]);

  useEffect(() => {
    if (!contextReady || !apiBase) return;
    const controller = new AbortController();
    setPresetFeedback("");
    fetch(buildPresetCollectionUrl(apiBase), { credentials: "include", cache: "no-store", signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw new Error(apiErrorMessage(await readResponseBody(response), "Could not load saved filters")); return response.json() as Promise<TradeFilterPreset[]>; })
      .then((items) => { setPresets([...items].sort((a, b) => a.name.localeCompare(b.name))); setSelectedPresetId(null); })
      .catch((cause) => { if (!controller.signal.aborted) setPresetFeedback(`Saved filters unavailable: ${(cause as Error).message}`); });
    return () => controller.abort();
  }, [apiBase, contextReady, currentUser?.active_scope, currentUser?.organization_id]);

  const leaveReview = (target: JournalTrade | null) => {
    if (!confirmNavigation()) return;
    setIsDirty(false);
    if (target) { setSelected(target); setMode("chart"); return; }
    setReviewOrderPks([]);
    setSelected(null); setMode("list");
    requestAnimationFrame(() => window.scrollTo({ top: listScrollRef.current }));
  };
  const openTrade = (trade: JournalTrade) => {
    listScrollRef.current = window.scrollY;
    setReviewOrderPks(visibleTrades.map((item) => item.pk));
    setSelected(trade);
    setMode("chart");
  };

  const presetRequest = async (url: string, init: RequestInit) => {
    const response = await fetch(url, { ...init, credentials: "include", headers: { "Content-Type": "application/json", ...(init.headers ?? {}) } });
    const body = await readResponseBody(response);
    if (!response.ok) throw new Error(apiErrorMessage(body, response.statusText || "Saved filter request failed"));
    return body;
  };
  const createPreset = async () => {
    try {
      if (!apiBase) throw new Error("The active scope is not ready.");
      setPresetBusy(true); setPresetFeedback("");
      const created = await presetRequest(buildPresetCollectionUrl(apiBase), { method: "POST", body: JSON.stringify(buildPresetCreateRequest(presetName, filters)) }) as TradeFilterPreset;
      setPresets((current) => replacePreset(current, created)); setSelectedPresetId(created.id); setPresetName(created.name); setPresetFeedback("Filter saved.");
    } catch (cause) { setPresetFeedback(`Could not save filter: ${(cause as Error).message}`); } finally { setPresetBusy(false); }
  };
  const renamePreset = async () => {
    const preset = presets.find((item) => item.id === selectedPresetId); if (!preset) return;
    try {
      setPresetBusy(true); setPresetFeedback("");
      const name = window.prompt("Rename saved filter", preset.name); if (name == null) return;
      const updated = await presetRequest(buildPresetItemUrl(apiBase, preset.id), { method: "PATCH", body: JSON.stringify(buildPresetUpdateRequest({ name })) }) as TradeFilterPreset;
      setPresets((current) => replacePreset(current, updated)); setPresetName(updated.name); setPresetFeedback("Filter renamed.");
    } catch (cause) { setPresetFeedback(`Could not rename filter: ${(cause as Error).message}`); } finally { setPresetBusy(false); }
  };
  const deletePreset = async () => {
    const preset = presets.find((item) => item.id === selectedPresetId); if (!preset || !window.confirm(`Delete saved filter “${preset.name}”?`)) return;
    try {
      setPresetBusy(true); setPresetFeedback("");
      await presetRequest(buildPresetItemUrl(apiBase, preset.id), { method: "DELETE" });
      setPresets((current) => removePreset(current, preset.id)); setSelectedPresetId(null); setPresetName(""); setPresetFeedback("Filter deleted.");
    } catch (cause) { setPresetFeedback(`Could not delete filter: ${(cause as Error).message}`); } finally { setPresetBusy(false); }
  };

  const openImportScreen = () => { if (!confirmNavigation()) return; setCsvData(null); setFileName(""); setError(""); setImportTargetAccountId(null); setSourceTimezone(""); setImportPreview(null); setMode("upload"); };
  const handleFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    setError(""); const file = event.target.files?.[0]; if (!file) return;
    setFileName(file.name); setImportPreview(null); const reader = new FileReader();
    reader.onload = () => setCsvData(reader.result as string); reader.onerror = () => setError("Failed to read file."); reader.readAsText(file, "utf-8");
  };
  const previewImport = async () => {
    try {
      if (!apiBase) throw new Error("NEXT_PUBLIC_API_URL is not set");
      if (hasActiveOrganization && importTargetAccountId == null) throw new Error("Select the organization account for this import.");
      setImportBusy(true); setError("");
      const response = await fetch(`${apiBase}/api/v1/trades/import/preview`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(buildTradeImportPreviewRequest({ csvData: csvData ?? "", sourceTimezone, sourceFilename: fileName, targetAccountId: hasActiveOrganization ? importTargetAccountId : null })) });
      const body = await readResponseBody(response); if (!response.ok) throw new Error(apiErrorMessage(body, "Preview failed")); setImportPreview(parseTradeImportPreview(body));
    } catch (cause) { setError(`Preview failed: ${(cause as Error).message}`); } finally { setImportBusy(false); }
  };
  const confirmImport = async () => {
    if (!importPreview) return;
    try {
      setImportBusy(true); setError("");
      const response = await fetch(`${apiBase}/api/v1/trades/import/confirm`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(buildTradeImportConfirmRequest(importPreview)) });
      const body = await readResponseBody(response); if (!response.ok) throw new Error(apiErrorMessage(body, "Import failed")); setImportPreview(null); setCsvData(null); setFileName(""); await fetchExistingTrades();
    } catch (cause) { setError(`Import failed: ${(cause as Error).message}`); } finally { setImportBusy(false); }
  };

  if (mode === "loading") return <section className={styles.statePanel} aria-live="polite" aria-busy="true"><span className={`${styles.eyebrow} uppercase`}>Tradelog</span><h1>Loading trades</h1><p>Preparing the current workspace and its visible trade history…</p></section>;

  if (mode === "upload") return (
    <main className={`${styles.uploadPage} w-100 f-column`}>
      <header className={styles.pageHeader}><span className={`${styles.eyebrow} uppercase`}>Tradelog import</span><h1>Import trades from CSV</h1><p>Choose the destination and source timezone, then review the normalized preview before writing.</p></header>
      <input ref={fileInputRef} type="file" accept=".csv" onChange={handleFile} hidden />
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      {(hasActiveOrganization || Boolean(trades?.length)) ? <button type="button" className={styles.secondaryButton} onClick={() => setMode("list")}>⟵ Back to tradelog</button> : null}
      {hasActiveOrganization ? <div className={styles.importContext}><label htmlFor="tradelog-import-account">Organization account</label><select id="tradelog-import-account" value={importTargetAccountId ?? ""} onChange={(event) => { setImportTargetAccountId(event.target.value ? Number(event.target.value) : null); setImportPreview(null); }}><option value="">Select organization account</option>{organizationAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></div> : null}
      <div className={styles.importContext}><label htmlFor="tradelog-source-timezone">Source timezone</label><input id="tradelog-source-timezone" value={sourceTimezone} onChange={(event) => { setSourceTimezone(event.target.value); setImportPreview(null); }} placeholder="e.g. America/New_York" /><p className={styles.helperText}>Required only for timestamps without an explicit offset.</p></div>
      {importPreview ? <section className={styles.importPreview}><div className={styles.previewHeader}><div><span className={`${styles.eyebrow} uppercase`}>Non-writing preview</span><h2>Confirm normalized import</h2></div><span className={styles.previewExpiry}>Expires {new Date(importPreview.expires_at).toLocaleString()}</span></div><dl className={styles.reconciliationGrid}><div><dt>Parsed</dt><dd>{importPreview.reconciliation.parsed}</dd></div><div><dt>Eligible</dt><dd>{importPreview.reconciliation.eligible}</dd></div><div><dt>Already imported</dt><dd>{importPreview.reconciliation.duplicates_existing}</dd></div><div><dt>File duplicates</dt><dd>{importPreview.reconciliation.duplicates_in_file}</dd></div></dl><div className={styles.previewActions}><button type="button" onClick={confirmImport} disabled={importBusy || importPreview.reconciliation.eligible === 0}>{importBusy ? "Importing…" : `Confirm ${importPreview.reconciliation.eligible} trades`}</button><button type="button" className={styles.secondaryButton} onClick={() => setImportPreview(null)}>Change settings</button></div></section> : <UploadFileComponent src={fileName} onClick={() => fileInputRef.current?.click()} onUpdate={previewImport} actionLabel={importBusy ? "Previewing" : "Preview"} disabled={importBusy} />}
    </main>
  );

  if (mode === "list") return (
    <main className={`${styles.tablePage} w-100`}>
      <header className={styles.pageHeader}><div className={styles.titleRow}><div><span className={`${styles.eyebrow} uppercase`}>Review workspace</span><h1>Tradelog</h1><p>Find an execution, inspect its chart, and capture a durable review.</p></div><button type="button" onClick={openImportScreen}>Import CSV</button></div></header>
      {isBusinessProfile ? <div className={styles.scopeBar}><label htmlFor="tradelog-user-filter">Scope</label><select id="tradelog-user-filter" value={selectedUserId ?? ""} onChange={(event) => { if (!confirmNavigation()) return; setSelectedUserId(event.target.value ? Number(event.target.value) : null); }}><option value="">{organizationName}</option>{scopeUsers.map((user) => <option key={user.id} value={user.id}>{user.username}</option>)}</select></div> : null}
      <section className={styles.filterWorkspace} aria-label="Trade filters">
        <div className={styles.filterGrid}>
          <label className={styles.searchField}><span>Search</span><input type="search" value={filters.search} onChange={(event) => updateFilter("search", event.target.value)} placeholder="Instrument, account, trade ID…" /></label>
          <label><span>Setup</span><select value={filters.setup} onChange={(event) => updateFilter("setup", event.target.value)}><option value="">All setups</option>{setupOptions.map((tag) => <option key={tag}>{tag}</option>)}</select></label>
          <label><span>Mistake</span><select value={filters.mistake} onChange={(event) => updateFilter("mistake", event.target.value)}><option value="">All mistakes</option>{mistakeOptions.map((tag) => <option key={tag}>{tag}</option>)}</select></label>
          <label><span>Review status</span><select value={filters.reviewed} onChange={(event) => updateFilter("reviewed", event.target.value as TradeReviewFilters["reviewed"])}><option value="all">All trades</option><option value="unreviewed">Needs review</option><option value="reviewed">Reviewed</option></select></label>
          <label><span>Order</span><select value={filters.order} onChange={(event) => updateFilter("order", event.target.value as TradeReviewFilters["order"])}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="pnl_high">Highest PnL</option><option value="pnl_low">Lowest PnL</option></select></label>
          <button type="button" className={styles.resetButton} disabled={equalTradeReviewFilters(filters, DEFAULT_TRADE_REVIEW_FILTERS)} onClick={() => { setFilters(DEFAULT_TRADE_REVIEW_FILTERS); setSelectedPresetId(null); }}>Reset</button>
        </div>
        <div className={styles.presetBar}>
          <label><span>Saved filter</span><select value={selectedPresetId ?? ""} onChange={(event) => { const preset = presets.find((item) => item.id === event.target.value); setSelectedPresetId(preset?.id ?? null); if (preset) { setFilters(decodeTradeReviewFilters(preset.config)); setPresetName(preset.name); setPresetFeedback(`Applied “${preset.name}”.`); } }}><option value="">Choose saved filter</option>{presets.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}</select></label>
          <label className={styles.presetName}><span>Filter name</span><input value={presetName} onChange={(event) => setPresetName(event.target.value)} placeholder="Morning review" /></label>
          <button type="button" onClick={createPreset} disabled={presetBusy || !presetName.trim()}>Save new</button>
          <button type="button" className={styles.secondaryButton} onClick={renamePreset} disabled={presetBusy || selectedPresetId == null}>Rename</button>
          <button type="button" className={styles.dangerButton} onClick={deletePreset} disabled={presetBusy || selectedPresetId == null}>Delete</button>
          <span className={styles.presetFeedback} role="status">{presetFeedback}</span>
        </div>
      </section>
      <div className={styles.resultBar}><strong>{visibleTrades.length}</strong><span>of {trades?.length ?? 0} trades</span>{visibleTrades.length ? <span>· select a trade to review</span> : null}</div>
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      {!trades?.length ? <section className={styles.emptyState}><span className={`${styles.eyebrow} uppercase`}>No trade history</span><h2>Import your first executions</h2><p>No trades are available in this scope yet.</p><button type="button" onClick={openImportScreen}>Import CSV</button></section> : !visibleTrades.length ? <section className={styles.emptyState}><span className={`${styles.eyebrow} uppercase`}>No matches</span><h2>Try a broader review</h2><p>No trades match the current search and tag filters. Your data is unchanged.</p><button type="button" onClick={() => { setFilters(DEFAULT_TRADE_REVIEW_FILTERS); setSelectedPresetId(null); }}>Clear filters</button></section> : <div className={styles.tradeList}>{visibleTrades.map((trade) => <div className={styles.tradeListItem} key={trade.pk}><span className={`${styles.reviewStatus} ${trade.reviewed ? styles.isReviewed : ""}`}>{trade.reviewed ? "Reviewed" : "Needs review"}</span><TradeTile key={trade.pk} trade={trade} label="Analyze" instrumentHref={buildInstrumentHref(trade.ticker, selectedUserId)} marketHref={trade.market ? buildMarketHref(trade.market, selectedUserId) : undefined} accountHref={buildAccountHref(trade.account, selectedUserId)} onClick={() => openTrade(trade)} openOnSummary /></div>)}</div>}
    </main>
  );

  if (mode === "chart" && selected) return (
    <main className={`${styles.chartView} w-100`}>
      <nav className={styles.reviewNav} aria-label="Trade review navigation">
        <button className={styles.backButton} onClick={() => leaveReview(null)}>⟵ Tradelog</button>
        <span>{navigation?.position ?? 0} / {navigation?.total ?? 0}</span>
        <div><button className={styles.secondaryButton} disabled={!navigation?.previous} onClick={() => navigation?.previous && leaveReview(navigation.previous)}>← Previous</button><button className={styles.secondaryButton} disabled={!navigation?.next} onClick={() => navigation?.next && leaveReview(navigation.next)}>Next →</button></div>
      </nav>
      <div className={styles.chartWorkspace}>
        <TradeFacts trade={selected} userId={selectedUserId} />
        <div className={styles.chartFrame}><GenericOhlcChart trades={[selected]} symbol={selected.symbol} /></div>
        <TradeJournalEditor trade={selected} apiBase={apiBase} onDirtyChange={setIsDirty} onSaved={(updated) => { setSelected(updated); setTrades((current) => current?.map((trade) => trade.pk === updated.pk ? updated : trade) ?? null); setIsDirty(false); }} />
      </div>
    </main>
  );

  return <div className="p-4"><p>Unexpected state. Try reloading the page.</p></div>;
}
