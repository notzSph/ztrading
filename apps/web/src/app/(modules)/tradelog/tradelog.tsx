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
import {
  buildTradeCommentRequest,
  buildTradeJournalRequest,
  buildTradeReviewRequest,
  MAX_JOURNAL_COMMENT_LENGTH,
  MAX_JOURNAL_NOTE_LENGTH,
  validateJournalScreenshot,
  type PlanAdherenceValue,
} from "@/lib/utils/trade-journal.utils";
import { buildJournalStats } from "@/lib/utils/trade-journal-stats.utils";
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
import { readReviewSelection } from "@/lib/utils/trade-comparison.utils";
import {
  cumulativeNetPnlByPk,
  cumulativeRealizedRByPk,
  decimalToFiniteNumber,
  type DecimalInput,
} from "@/lib/utils/trade-ledger.utils";
import {
  buildPresetCollectionUrl,
  buildPresetCreateRequest,
  decodeTradeReviewFilters,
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
type JournalCommentRead = { id: number; body: string; created_at: string };
type JournalAttachmentRead = {
  id: number;
  original_filename: string;
  content_type: string;
  byte_size: number;
  created_at: string;
  content_url: string;
};
type JournalEntriesRead = { comments: JournalCommentRead[]; attachments: JournalAttachmentRead[] };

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
  entry_price: DecimalInput;
  exit_price: DecimalInput;
  quantity: DecimalInput;
  fees?: DecimalInput;
  swap?: DecimalInput;
  gross_pnl?: DecimalInput;
  net_pnl?: DecimalInput;
  realized_r?: DecimalInput | null;
  cumulative_pnl?: DecimalInput;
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
const signedPnl = (value: number) => Number.isFinite(value) ? `${value > 0 ? "+" : ""}${value.toFixed(2)}` : "—";
const pnlClass = (value: number) => !Number.isFinite(value)
  ? styles.pnlMissing
  : value > 0
    ? styles.pnlProfit
    : value < 0
      ? styles.pnlLoss
      : styles.pnlZero;

const mapApiTradeToTradeProps = (trade: TradeRead, cumulativeOverride?: number, cumulativeROverride?: number): JournalTrade => {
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
    entryPrice: decimalToFiniteNumber(trade.entry_price, "entry_price"),
    exitPrice: decimalToFiniteNumber(trade.exit_price, "exit_price"),
    qty: decimalToFiniteNumber(trade.quantity, "quantity"),
    fees: decimalToFiniteNumber(trade.fees, "fees"),
    swap: decimalToFiniteNumber(trade.swap, "swap"),
    grossPnl: decimalToFiniteNumber(trade.gross_pnl, "gross_pnl"),
    netPnl: decimalToFiniteNumber(trade.net_pnl, "net_pnl"),
    realizedR: trade.realized_r == null ? null : decimalToFiniteNumber(trade.realized_r, "realized_r"),
    cumulativeR: cumulativeROverride ?? null,
    cumulativePnl: cumulativeOverride ?? decimalToFiniteNumber(trade.cumulative_pnl, "cumulative_pnl"),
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
  const facts: Array<{ label: string; value: string; className?: string }> = [
    { label: "Direction", value: trade.type },
    { label: "Quantity", value: String(trade.qty) },
    { label: "Entry", value: `${money(trade.entryPrice)} · ${trade.entryTime.toLocaleString()}` },
    { label: "Exit", value: `${money(trade.exitPrice)} · ${trade.exitTime.toLocaleString()}` },
    { label: "Duration", value: `${Math.floor(duration / 60)}m ${duration % 60}s` },
    { label: "Gross PnL", value: signedPnl(trade.grossPnl), className: pnlClass(trade.grossPnl) },
    { label: "Fees + swap", value: money(trade.fees + trade.swap) },
    { label: "Net PnL", value: signedPnl(trade.netPnl), className: pnlClass(trade.netPnl) },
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
        {facts.map(({ label, value, className }) => <div key={label}><dt>{label}</dt><dd className={className}>{value}</dd></div>)}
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
  const screenshotInputRef = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState(trade.journalNote);
  const [setupTags, setSetupTags] = useState(trade.setupTags.join(", "));
  const [mistakeTags, setMistakeTags] = useState(trade.mistakeTags.join(", "));
  const [planAdherence, setPlanAdherence] = useState<PlanAdherence | "">(trade.planAdherence ?? "");
  const [reviewed, setReviewed] = useState(trade.reviewed);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "saved" | "error"; text: string } | null>(null);
  const [comments, setComments] = useState<JournalCommentRead[]>([]);
  const [attachments, setAttachments] = useState<JournalAttachmentRead[]>([]);
  const [comment, setComment] = useState("");
  const [entriesBusy, setEntriesBusy] = useState(false);
  const [entriesFeedback, setEntriesFeedback] = useState<{ kind: "saved" | "error"; text: string } | null>(null);

  useEffect(() => {
    setNote(trade.journalNote);
    setSetupTags(trade.setupTags.join(", "));
    setMistakeTags(trade.mistakeTags.join(", "));
    setPlanAdherence(trade.planAdherence ?? "");
    setReviewed(trade.reviewed);
    setComment("");
    setFeedback(null);
  }, [trade]);

  useEffect(() => {
    if (!apiBase) return;
    const controller = new AbortController();
    setEntriesBusy(true);
    setEntriesFeedback(null);
    fetch(`${apiBase}/api/v1/trades/${trade.pk}/journal-entries`, {
      credentials: "include",
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = await readResponseBody(response);
        if (!response.ok) throw new Error(apiErrorMessage(body, "Journal entries could not be loaded"));
        return body as JournalEntriesRead;
      })
      .then((entries) => { setComments(entries.comments); setAttachments(entries.attachments); })
      .catch((cause) => { if (!controller.signal.aborted) setEntriesFeedback({ kind: "error", text: (cause as Error).message }); })
      .finally(() => { if (!controller.signal.aborted) setEntriesBusy(false); });
    return () => controller.abort();
  }, [apiBase, trade.pk]);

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

  const save = React.useCallback(async () => {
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
      const updated = mapApiTradeToTradeProps(updatedBody, trade.cumulativePnl);
      onSaved(updated);
      setFeedback({ kind: "saved", text: "Review saved" });
    } catch (error) {
      setFeedback({ kind: "error", text: `Save failed: ${(error as Error).message}` });
    } finally { setSaving(false); }
  }, [apiBase, journalDirty, mistakeTags, note, onSaved, planAdherence, reviewDirty, reviewed, setupTags, trade.cumulativePnl, trade.pk]);

  useEffect(() => {
    if (!dirty || saving) return;
    const timeout = window.setTimeout(() => { void save(); }, 800);
    return () => window.clearTimeout(timeout);
  }, [dirty, save, saving]);

  const addComment = async () => {
    try {
      if (!apiBase) throw new Error("NEXT_PUBLIC_API_URL is not set");
      setEntriesBusy(true); setEntriesFeedback(null);
      const response = await fetch(`${apiBase}/api/v1/trades/${trade.pk}/comments`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildTradeCommentRequest(comment)),
      });
      const body = await readResponseBody(response);
      if (!response.ok) throw new Error(apiErrorMessage(body, "Comment could not be saved"));
      setComments((current) => [body as JournalCommentRead, ...current]);
      setComment("");
      setEntriesFeedback({ kind: "saved", text: "Comment saved" });
    } catch (cause) {
      setEntriesFeedback({ kind: "error", text: (cause as Error).message });
    } finally { setEntriesBusy(false); }
  };

  const removeComment = async (commentId: number) => {
    try {
      setEntriesBusy(true); setEntriesFeedback(null);
      const response = await fetch(`${apiBase}/api/v1/trades/${trade.pk}/comments/${commentId}`, { method: "DELETE", credentials: "include" });
      if (!response.ok) throw new Error(apiErrorMessage(await readResponseBody(response), "Comment could not be removed"));
      setComments((current) => current.filter((item) => item.id !== commentId));
    } catch (cause) { setEntriesFeedback({ kind: "error", text: (cause as Error).message }); }
    finally { setEntriesBusy(false); }
  };

  const uploadScreenshot = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      validateJournalScreenshot(file);
      setEntriesBusy(true); setEntriesFeedback(null);
      const form = new FormData(); form.append("file", file);
      const response = await fetch(`${apiBase}/api/v1/trades/${trade.pk}/attachments`, { method: "POST", credentials: "include", body: form });
      const body = await readResponseBody(response);
      if (!response.ok) throw new Error(apiErrorMessage(body, "Screenshot could not be uploaded"));
      setAttachments((current) => [body as JournalAttachmentRead, ...current]);
      setEntriesFeedback({ kind: "saved", text: "Screenshot saved" });
    } catch (cause) { setEntriesFeedback({ kind: "error", text: (cause as Error).message }); }
    finally { setEntriesBusy(false); }
  };

  const removeScreenshot = async (attachmentId: number) => {
    try {
      setEntriesBusy(true); setEntriesFeedback(null);
      const response = await fetch(`${apiBase}/api/v1/trades/${trade.pk}/attachments/${attachmentId}`, { method: "DELETE", credentials: "include" });
      if (!response.ok) throw new Error(apiErrorMessage(await readResponseBody(response), "Screenshot could not be removed"));
      setAttachments((current) => current.filter((item) => item.id !== attachmentId));
    } catch (cause) { setEntriesFeedback({ kind: "error", text: (cause as Error).message }); }
    finally { setEntriesBusy(false); }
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
        <label className={styles.journalNoteField}><span>Notes</span><textarea value={note} onChange={(event) => { setNote(event.target.value); setFeedback(null); }} maxLength={MAX_JOURNAL_NOTE_LENGTH} rows={5} placeholder="Context, execution quality, and what to repeat next time" /></label>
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
      <section className={styles.journalTimeline} aria-labelledby={`journal-timeline-${trade.pk}`}>
        <div className={styles.timelineHeader}>
          <div><span className={`${styles.eyebrow} uppercase`}>Private entries</span><h3 id={`journal-timeline-${trade.pk}`}>Comments &amp; screenshots</h3></div>
          <button type="button" className={styles.secondaryButton} disabled={entriesBusy || attachments.length >= 6} onClick={() => screenshotInputRef.current?.click()}>Add screenshot</button>
          <input ref={screenshotInputRef} className={styles.srOnly} type="file" accept=".png,.jpg,.jpeg,image/png,image/jpeg" onChange={uploadScreenshot} tabIndex={-1} />
        </div>
        <p className={styles.privacyHint}>Visible only to you in the current authorized trade scope. PNG or JPEG, up to 5 MB and 6 screenshots. JPEG uploads are stored as metadata-free PNG.</p>
        <div className={styles.commentComposer}>
          <label><span className={styles.srOnly}>Add dated journal comment</span><textarea value={comment} onChange={(event) => setComment(event.target.value)} maxLength={MAX_JOURNAL_COMMENT_LENGTH} rows={2} placeholder="Add a dated journal entry…" /></label>
          <button type="button" onClick={addComment} disabled={entriesBusy || !comment.trim()}>Add comment</button>
        </div>
        {entriesFeedback ? <p className={entriesFeedback.kind === "error" ? styles.feedbackError : styles.feedbackSaved} role="status">{entriesFeedback.text}</p> : null}
        {attachments.length ? <div className={styles.attachmentGrid}>{attachments.map((attachment) => (
          <figure key={attachment.id} className={styles.attachmentItem}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${apiBase}${attachment.content_url}`} alt={`Trade screenshot ${attachment.original_filename}`} />
            <figcaption><span>{new Date(attachment.created_at).toLocaleString()}</span><button type="button" className={styles.textButton} disabled={entriesBusy} onClick={() => removeScreenshot(attachment.id)}>Remove</button></figcaption>
          </figure>
        ))}</div> : null}
        {comments.length ? <ol className={styles.commentList}>{comments.map((entry) => <li key={entry.id}><time dateTime={entry.created_at}>{new Date(entry.created_at).toLocaleString()}</time><p>{entry.body}</p><button type="button" className={styles.textButton} disabled={entriesBusy} onClick={() => removeComment(entry.id)}>Remove</button></li>)}</ol> : <p className={styles.emptyJournalEntries}>{entriesBusy ? "Loading entries…" : "No dated entries yet."}</p>}
      </section>
    </section>
  );
}

function TradeReviewStats({ trades, selected, scopeLabel }: { trades: JournalTrade[]; selected: JournalTrade; scopeLabel: string }) {
  const stats = buildJournalStats(trades, selected);
  return (
    <section className={styles.reviewStats} aria-labelledby="trade-review-stats-title">
      <div className={styles.statsHeader}><div><span className={`${styles.eyebrow} uppercase`}>Scoped performance</span><h2 id="trade-review-stats-title">Related trade stats</h2></div><p>Authorized scope: {scopeLabel} · {trades.length} loaded {trades.length === 1 ? "trade" : "trades"}</p></div>
      <div className={styles.statsGrid}>{stats.map((stat) => <article key={stat.dimension}>
        <span>{stat.dimension}</span><h3>{stat.label}</h3>
        <dl><div><dt>Trades</dt><dd>{stat.count}</dd></div><div><dt>Net P&amp;L</dt><dd className={pnlClass(stat.netPnl)}>{signedPnl(stat.netPnl)}</dd></div><div><dt>Win rate</dt><dd>{stat.winRate.toFixed(1)}%</dd></div><div><dt>Avg P&amp;L</dt><dd className={pnlClass(stat.averagePnl)}>{signedPnl(stat.averagePnl)}</dd></div></dl>
      </article>)}</div>
    </section>
  );
}

export default function TradelogClient() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const listScrollRef = useRef(0);
  const comparisonLoadedRef = useRef(false);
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
  const [presetDialogOpen, setPresetDialogOpen] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [reviewOrderPks, setReviewOrderPks] = useState<number[]>([]);
  const [comparisonLabel, setComparisonLabel] = useState<string | null>(null);

  const isBusinessProfile = Boolean(currentUser?.organization_id && currentUser?.is_organization_admin);
  const hasActiveOrganization = Boolean(currentUser?.organization_id);
  const isCombinedScope = currentUser?.active_scope === "combined";
  const organizationName = currentUser?.organization?.name ?? "Organization";
  const authorizedScopeLabel = selectedUserId != null
    ? (organizationUsers.find((user) => user.id === selectedUserId)?.username ?? "Selected member")
    : currentUser?.active_scope === "combined"
      ? "Personal + operated business trades"
      : currentUser?.active_scope === "organization"
        ? organizationName
        : "Personal trades";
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
      const fromComparison = new URLSearchParams(window.location.search).get("from") === "comparison";
      const selection = fromComparison && !comparisonLoadedRef.current
        ? readReviewSelection(window.sessionStorage)
        : null;
      const url = new URL(`${apiBase}/api/v1/trades`);
      if (!selection && selectedUserId != null) url.searchParams.set("user_id", String(selectedUserId));
      const response = selection
        ? await fetch(`${apiBase}/api/v1/trades/review-selection`, {
            method: "POST",
            credentials: "include",
            cache: "no-store",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ members: selection.members, user_id: selection.user_id }),
          })
        : await fetch(url.toString(), { credentials: "include", cache: "no-store" });
      if (response.status === 401) { window.location.href = "/login"; return; }
      if (!response.ok) throw new Error(await response.text() || response.statusText);
      const rows = (await response.json()) as TradeRead[];
      // The ordinary list is the complete authorized scope, so derive its exact
      // ledger once before display filters/order/paging. A bounded comparison
      // selection keeps the backend's full-scope cumulative values instead.
      const cumulative = selection ? null : cumulativeNetPnlByPk(rows.map((trade) => {
        const entry = parseApiInstant(trade.entry_time, "entry_time");
        const exit = parseApiInstant(trade.exit_time, "exit_time");
        return { pk: trade.pk, entryUnix: entry.unixSeconds, exitUnix: exit.unixSeconds, netPnl: trade.net_pnl };
      }));
      const cumulativeR = selection ? null : cumulativeRealizedRByPk(rows.map((trade) => {
        const entry = parseApiInstant(trade.entry_time, "entry_time");
        const exit = parseApiInstant(trade.exit_time, "exit_time");
        return { pk: trade.pk, entryUnix: entry.unixSeconds, exitUnix: exit.unixSeconds, netPnl: trade.net_pnl, realizedR: trade.realized_r };
      }));
      const mapped = rows.map((trade) => mapApiTradeToTradeProps(trade, cumulative?.get(trade.pk)?.numeric, cumulativeR?.get(trade.pk)));
      setTrades(mapped);
      const requestedTradeId = new URLSearchParams(window.location.search).get("trade_id");
      const requestedTrade = requestedTradeId
        ? mapped.find((trade) => String(trade.id) === requestedTradeId)
        : null;
      if (requestedTrade) {
        setReviewOrderPks(mapped.map((trade) => trade.pk));
        setSelected(requestedTrade);
        setMode("chart");
        return;
      }
      if (selection && mapped.length) {
        comparisonLoadedRef.current = true;
        setComparisonLabel(selection.label);
        setReviewOrderPks(mapped.map((trade) => trade.pk));
        setSelected(mapped[0]);
        setMode("chart");
      } else {
        setComparisonLabel(null);
        setMode(mapped.length || isBusinessProfile || isCombinedScope ? "list" : "upload");
      }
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
        if (new URLSearchParams(window.location.search).get("from") === "comparison") {
          const pendingSelection = readReviewSelection(window.sessionStorage);
          if (pendingSelection) setSelectedUserId(pendingSelection.user_id);
        }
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
      .catch((cause) => { if (!controller.signal.aborted) setPresetFeedback(`Presets unavailable: ${(cause as Error).message}`); });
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
      setPresets((current) => replacePreset(current, created)); setSelectedPresetId(created.id); setPresetName(created.name); setPresetFeedback("Filter saved."); setPresetDialogOpen(false);
    } catch (cause) { setPresetFeedback(`Could not save filter: ${(cause as Error).message}`); } finally { setPresetBusy(false); }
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
      <header className={`${styles.hero} f-row j-between a-end`}>
        <div className={`${styles.heroCopyBlock} f-column`}>
          <span className={styles.eyebrow}>Review workspace</span>
          <h1>Tradelog</h1>
          <p className={styles.heroCopy}>Find an execution, inspect its chart, and capture a durable review.</p>
        </div>
        <div className={styles.headerControls}>
          <div className={styles.headerActionRow}>
          <label className={`${styles.searchField} ${styles.headerSearch}`}><span className={styles.srOnly}>Search trades</span><input aria-label="Search trades" type="search" value={filters.search} onChange={(event) => updateFilter("search", event.target.value)} placeholder="Instrument, account, trade ID…" /></label>
          {isBusinessProfile ? <div className={styles.controlCluster}>
            <span className={styles.controlLabel}>Scope</span>
            <select id="tradelog-user-filter" value={selectedUserId ?? ""} onChange={(event) => { if (!confirmNavigation()) return; setSelectedUserId(event.target.value ? Number(event.target.value) : null); }}>
              <option value="">{organizationName}</option>
              {scopeUsers.map((user) => <option key={user.id} value={user.id}>{user.username}</option>)}
            </select>
          </div> : null}
          <button type="button" onClick={openImportScreen}>Import CSV</button>
          </div>
          <div className={styles.filterGrid}>
            <label className={styles.savedFilterChip}>
              <span className={styles.srOnly}>Presets</span>
              <select aria-label="Presets" value={selectedPresetId ?? ""} onChange={(event) => {
                const value = event.target.value;
                if (value === "__new__") { setPresetName(""); setPresetFeedback(""); setPresetDialogOpen(true); return; }
                const preset = presets.find((item) => item.id === value);
                setSelectedPresetId(preset?.id ?? null);
                if (preset) { setPresetName(preset.name); setFilters(decodeTradeReviewFilters(preset.config)); setPresetFeedback(`Applied “${preset.name}”.`); }
              }}>
                <option value="">Presets</option>
                {presets.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
                <option value="__new__">Save new filter…</option>
              </select>
            </label>
            <label><span className={styles.srOnly}>Setup</span><select aria-label="Setup" value={filters.setup} onChange={(event) => updateFilter("setup", event.target.value)}><option value="">All setups</option>{setupOptions.map((tag) => <option key={tag}>{tag}</option>)}</select></label>
            <label><span className={styles.srOnly}>Mistake</span><select aria-label="Mistake" value={filters.mistake} onChange={(event) => updateFilter("mistake", event.target.value)}><option value="">All mistakes</option>{mistakeOptions.map((tag) => <option key={tag}>{tag}</option>)}</select></label>
            <label><span className={styles.srOnly}>Review status</span><select aria-label="Review status" value={filters.reviewed} onChange={(event) => updateFilter("reviewed", event.target.value as TradeReviewFilters["reviewed"])}><option value="all">All trades</option><option value="unreviewed">Needs review</option><option value="reviewed">Reviewed</option></select></label>
            <label><span className={styles.srOnly}>Trade order</span><select aria-label="Trade order" value={filters.order} onChange={(event) => updateFilter("order", event.target.value as TradeReviewFilters["order"])}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="pnl_high">Highest PnL</option><option value="pnl_low">Lowest PnL</option></select></label>
            <button type="button" className={styles.resetButton} disabled={equalTradeReviewFilters(filters, DEFAULT_TRADE_REVIEW_FILTERS)} onClick={() => { setFilters(DEFAULT_TRADE_REVIEW_FILTERS); setSelectedPresetId(null); }}>Reset</button>
          </div>
        </div>
      </header>
      <section className={styles.filterWorkspace} aria-label="Trade filters">
        <span className={styles.presetFeedback} role="status">{presetFeedback}</span>
      </section>
      {presetDialogOpen ? <div className={styles.presetDialogOverlay} onClick={() => !presetBusy && setPresetDialogOpen(false)}>
        <div className={styles.presetDialog} role="dialog" aria-modal="true" aria-labelledby="save-filter-title" onClick={(event) => event.stopPropagation()}>
          <div className={styles.presetDialogHeader}><div><span className={`${styles.eyebrow} uppercase`}>Presets</span><h2 id="save-filter-title">Save current filters</h2></div><button type="button" className={styles.closeButton} onClick={() => setPresetDialogOpen(false)} disabled={presetBusy}>×</button></div>
          <p className={styles.presetDialogCopy}>Give this filter combination a name so you can reuse it later.</p>
          <label className={styles.presetName}><span>Filter name</span><input autoFocus aria-label="Filter name" value={presetName} onChange={(event) => setPresetName(event.target.value)} placeholder="e.g. Morning review" /></label>
          <div className={styles.presetDialogActions}><button type="button" className={styles.secondaryButton} onClick={() => setPresetDialogOpen(false)} disabled={presetBusy}>Cancel</button><button type="button" onClick={createPreset} disabled={presetBusy || !presetName.trim()}>{presetBusy ? "Saving…" : "Save filter"}</button></div>
        </div>
      </div> : null}
      <div className={styles.resultBar}><strong>{visibleTrades.length}</strong><span>of {trades?.length ?? 0} trades</span>{visibleTrades.length ? <span>· select a trade to review</span> : null}</div>
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      {!trades?.length ? <section className={styles.emptyState}><span className={`${styles.eyebrow} uppercase`}>No trade history</span><h2>Import your first executions</h2><p>No trades are available in this scope yet.</p><button type="button" onClick={openImportScreen}>Import CSV</button></section> : !visibleTrades.length ? <section className={styles.emptyState}><span className={`${styles.eyebrow} uppercase`}>No matches</span><h2>Try a broader review</h2><p>No trades match the current search and tag filters. Your data is unchanged.</p><button type="button" onClick={() => { setFilters(DEFAULT_TRADE_REVIEW_FILTERS); setSelectedPresetId(null); }}>Clear filters</button></section> : (
        <div className={styles.tradeList}>
          <table className={styles.tradeTable}>
            <colgroup>
              <col className={styles.routeInstrumentColumn} />
              <col className={styles.routeAccountColumn} />
              <col className={styles.routeTypeColumn} />
              <col className={styles.routeCompactColumn} />
              <col className={styles.routeCompactColumn} />
              <col className={styles.routeAggregateColumn} />
              <col className={styles.routeReviewColumn} />
              <col className={styles.routeActionColumn} />
            </colgroup>
            <thead>
              <tr>
                <th>Trade</th>
                <th>Account</th>
                <th>Direction</th>
                <th>Quantity</th>
                <th>Net P&amp;L</th>
                <th>Aggregate P&amp;L</th>
                <th>Review</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {visibleTrades.map((trade) => (
                <TradeTile
                  key={trade.pk}
                  trade={trade}
                  label="Analyze"
                  routeTableMode
                  instrumentHref={buildInstrumentHref(trade.ticker, selectedUserId)}
                  marketHref={trade.market ? buildMarketHref(trade.market, selectedUserId) : undefined}
                  accountHref={buildAccountHref(trade.account, selectedUserId)}
                  onClick={() => openTrade(trade)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );

  if (mode === "chart" && selected) return (
    <main className={`${styles.chartView} w-100`}>
      <nav className={styles.reviewNav} aria-label="Trade review navigation">
        <button className={styles.backButton} onClick={() => leaveReview(null)}>⟵ Tradelog</button>
        <span>{comparisonLabel ? `${comparisonLabel} · ` : ""}{navigation?.position ?? 0} / {navigation?.total ?? 0}</span>
        <div><button className={styles.secondaryButton} disabled={!navigation?.previous} onClick={() => navigation?.previous && leaveReview(navigation.previous)}>← Previous</button><button className={styles.secondaryButton} disabled={!navigation?.next} onClick={() => navigation?.next && leaveReview(navigation.next)}>Next →</button></div>
      </nav>
      <div className={styles.chartWorkspace}>
        <TradeFacts trade={selected} userId={selectedUserId} />
        <div className={styles.chartFrame}><GenericOhlcChart trades={[selected]} symbol={selected.symbol} /></div>
        <TradeJournalEditor trade={selected} apiBase={apiBase} onDirtyChange={setIsDirty} onSaved={(updated) => { setSelected(updated); setTrades((current) => current?.map((trade) => trade.pk === updated.pk ? updated : trade) ?? null); setIsDirty(false); }} />
        <TradeReviewStats trades={trades ?? []} selected={selected} scopeLabel={authorizedScopeLabel} />
      </div>
    </main>
  );

  return <div className="p-4"><p>Unexpected state. Try reloading the page.</p></div>;
}
