"use client";

import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  AnalysisHeader,
  AnalysisSection,
  AnalysisState,
  AnalysisTableFrame,
} from "@/lib/ui/analysisWorkflow/analysisWorkflow";
import {
  boundedAsOf,
  buildModelJobPayload,
  DEFAULT_ARIMA_CONFIG,
  DEFAULT_HMM_CONFIG,
  DEFAULT_OUTCOME_PROBABILITY_CONFIG,
  HMM_BASE_FEATURES,
  HMM_PARTICIPATION_FEATURES,
  HMM_PRESETS,
  estimatedStateDimension,
  isForecastFamily,
  isMarketCalendar,
  MAX_MODEL_QUERY_SLOTS,
  modelQuerySlotCount,
  resetArimaConfig,
  type ArimaConfig,
  type HmmConfig,
  type ModelFamily,
  type OutcomeProbabilityConfig,
} from "./modelLabContract";
import { AR_FAMILIES, type InitialModelScope, type ModelLabScope } from "./modelRoutes";
import ModelResultCharts from "./modelResultCharts";
import styles from "./modelLab.module.scss";

type OhlcFeed = { symbol: string; timeframe: string; bars: number; first_bar: string; last_bar: string };
type JsonRecord = Record<string, unknown>;
type JobEnvelope = {
  id: string;
  status: string;
  model: ModelFamily;
  cache_hit?: boolean;
  created_at?: string;
  started_at?: string | null;
  finished_at?: string | null;
  result?: unknown;
  detail?: unknown;
  error?: unknown;
  message?: unknown;
  metadata?: unknown;
  evaluation?: unknown;
  rows?: unknown;
  [key: string]: unknown;
};

const ACTIVE_STATUSES = new Set(["queued", "pending", "running", "processing"]);
const SUCCESS_STATUSES = new Set(["completed", "succeeded", "success", "ready"]);
const POLL_INTERVAL_MS = 2_000;
const MAX_POLL_ATTEMPTS = 150;
const MAX_WINDOW_DAYS = 366;
const MAX_RENDERED_ROWS = 500;

const FAMILY_COPY: Record<ModelFamily, { title: string; description: string; action: string }> = {
  outcome_probability: { title: "Outcome probability", description: "LogisticRegression baseline and HistGradientBoostingClassifier challenger score one explicit positive completed-bar outcome on identical chronological test rows.", action: "Run probability study" },
  ar: { title: "Autoregression", description: "AR uses p lags of stationary one-bar log return; d and q are reset to zero.", action: "Run AR forecast" },
  ma: { title: "Moving average", description: "MA uses q prior errors on stationary one-bar log return; p and d are reset to zero.", action: "Run MA forecast" },
  arma: { title: "ARMA", description: "ARMA combines p and q on stationary one-bar log return with d fixed to zero.", action: "Run ARMA forecast" },
  arima: { title: "ARIMA", description: "ARIMA adds non-seasonal differencing d to p and q for log-close forecasting.", action: "Run ARIMA forecast" },
  sarima: { title: "SARIMA", description: "SARIMA adds bounded seasonal P/D/Q/m terms to an integrated log-close model.", action: "Run SARIMA forecast" },
  hmm: { title: "Hidden Markov Model", description: "HMM fits anonymous latent states to a causal feature preset with explicit source requirements.", action: "Run HMM job" },
};

const PAGE_COPY: Record<ModelLabScope, { eyebrow: string; title: string; description: string; breadcrumb: string }> = {
  hmm: {
    eyebrow: "State model",
    title: "Hidden Markov Model",
    description: "Fit anonymous latent states from causal completed-bar features, then inspect stability, occupancy, and state assignments.",
    breadcrumb: "Hidden Markov Model",
  },
  "ar-family": {
    eyebrow: "Forecast models",
    title: "AR-family forecasting",
    description: "Select AR, MA, ARMA, ARIMA, or SARIMA and expose only the orders supported by that model.",
    breadcrumb: "AR family",
  },
  prediction: {
    eyebrow: "Outcome model",
    title: "Outcome probability",
    description: "Compare a scikit-learn LogisticRegression baseline with a HistGradientBoostingClassifier challenger on identical purged chronological test rows.",
    breadcrumb: "Prediction",
  },
};

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeStatus(value: unknown) {
  return typeof value === "string" ? value.trim().toLowerCase().replace(/[ -]+/g, "_") : "missing";
}

function errorMessage(error: unknown, fallback = "Unable to run model job") {
  return error instanceof Error ? error.message : fallback;
}

function detailFrom(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value;
  if (isRecord(value)) {
    for (const key of ["detail", "message", "error", "reason"]) {
      const found = detailFrom(value[key]);
      if (found) return found;
    }
  }
  return null;
}

async function responseDetail(response: Response, fallback: string) {
  const body = await response.json().catch(() => null);
  return detailFrom(body) ?? `${fallback} (${response.status})`;
}

function dateInputValue(value: string) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString().slice(0, 10);
}

function utcBoundary(date: string, endOfDay = false) {
  return `${date}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`;
}

function daysBetween(start: string, end: string) {
  const startTime = Date.parse(`${start}T00:00:00Z`);
  const endTime = Date.parse(`${end}T00:00:00Z`);
  return Number.isFinite(startTime) && Number.isFinite(endTime) ? Math.floor((endTime - startTime) / 86_400_000) : NaN;
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return Number.isFinite(value) ? new Intl.NumberFormat("en-US", { maximumFractionDigits: 6 }).format(value) : "—";
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}

function DisplayValue({ value }: { value: unknown }) {
  const missing = value === null || value === undefined || value === "";
  return missing ? <span className={styles.missingValue} aria-label="Missing value">Missing</span> : <>{formatValue(value)}</>;
}

function formatDateTime(value: unknown) {
  if (typeof value !== "string") return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(parsed);
}

function labelFor(key: string) {
  return key.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function resultFrom(job: JobEnvelope): JsonRecord | null {
  if (isRecord(job.result)) return job.result;
  if (job.metadata !== undefined || job.evaluation !== undefined || job.rows !== undefined) {
    return { metadata: job.metadata, evaluation: job.evaluation, rows: job.rows };
  }
  return null;
}

function scalarEntries(value: unknown) {
  if (!isRecord(value)) return [];
  return Object.entries(value).filter(([, item]) => !Array.isArray(item) && !isRecord(item));
}

function rowsFrom(value: unknown): JsonRecord[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function jobState(job: JobEnvelope | null, pollingPaused: boolean) {
  if (!job) return null;
  if (pollingPaused) return { tone: "warning" as const, text: "Automatic polling paused after five minutes. Check status to resume without creating a duplicate job." };
  const status = normalizeStatus(job.status);
  const detail = detailFrom(job.error) ?? detailFrom(job.detail) ?? detailFrom(job.message);
  if (status === "dependency_unavailable") return { tone: "error" as const, text: detail ?? "The required model dependency is unavailable on the server." };
  if (["error", "failed", "failure", "timed_out"].includes(status)) return { tone: "error" as const, text: detail ?? (status === "timed_out" ? "The model job exceeded the server time limit." : "The model job failed. Review its configuration and convergence diagnostics.") };
  if (status === "no_data") return { tone: "warning" as const, text: detail ?? "No eligible completed bars were available, or the retained sample was too small." };
  if (status === "cancelled" || status === "canceled") return { tone: "warning" as const, text: "The model job was cancelled. No result was produced." };
  if (status === "missing" || status === "not_found") return { tone: "error" as const, text: detail ?? "The model job is missing, expired, or no longer available." };
  if (ACTIVE_STATUSES.has(status)) return { tone: "loading" as const, text: `Job ${status}. Status refreshes every two seconds.` };
  if (SUCCESS_STATUSES.has(status) && !resultFrom(job)) return { tone: "warning" as const, text: "The job completed, but its result payload is missing." };
  return null;
}

function MetricGrid({ value, empty = "No scalar diagnostics were reported." }: { value: unknown; empty?: string }) {
  const entries = scalarEntries(value);
  if (!entries.length) return <p className={styles.disclosure}>{empty}</p>;
  return <dl className={styles.metricGrid}>{entries.map(([key, item]) => <div key={key}><dt>{labelFor(key)}</dt><dd><DisplayValue value={item} /></dd></div>)}</dl>;
}

function RowsTable({ rows, empty = "No rows were reported for this section." }: { rows: JsonRecord[]; empty?: string }) {
  const shownRows = rows.slice(0, MAX_RENDERED_ROWS);
  const columns = Array.from(new Set(shownRows.flatMap((row) => Object.keys(row)))).slice(0, 16);
  if (!shownRows.length || !columns.length) return <AnalysisState tone="warning">{empty}</AnalysisState>;
  return <>
    {rows.length > shownRows.length ? <AnalysisState tone="warning">Showing the first {shownRows.length.toLocaleString()} of {rows.length.toLocaleString()} rows.</AnalysisState> : null}
    <AnalysisTableFrame><table className={styles.table}><thead><tr>{columns.map((column) => <th scope="col" key={column}>{labelFor(column)}</th>)}</tr></thead><tbody>{shownRows.map((row, index) => <tr key={String(row.timestamp ?? row.target_bar ?? row.bar_offset ?? row.seed ?? index)}>{columns.map((column, columnIndex) => columnIndex === 0 ? <th scope="row" key={column}><DisplayValue value={row[column]} /></th> : <td key={column}><DisplayValue value={row[column]} /></td>)}</tr>)}</tbody></table></AnalysisTableFrame>
  </>;
}

function ResultSection({ id, title, description, children }: { id: string; title: string; description: string; children: React.ReactNode }) {
  return <section className={styles.resultSection} aria-labelledby={id}><div className={styles.sectionHeading}><div><h3 id={id}>{title}</h3><p>{description}</p></div></div>{children}</section>;
}

export default function ModelLab({
  initialFamily,
  scope,
  initialScope = {},
}: {
  initialFamily: ModelFamily;
  scope: ModelLabScope;
  initialScope?: InitialModelScope;
}) {
  const apiBase = useMemo(() => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""), []);
  const [family, setFamily] = useState<ModelFamily>(initialFamily);
  const [feeds, setFeeds] = useState<OhlcFeed[]>([]);
  const [feedsLoading, setFeedsLoading] = useState(true);
  const [feedsError, setFeedsError] = useState("");
  const [symbol, setSymbol] = useState(initialScope.symbol ?? "");
  const [timeframe, setTimeframe] = useState(initialScope.timeframe ?? "");
  const [marketCalendar, setMarketCalendar] = useState(initialScope.marketCalendar ?? "unknown");
  const [startDate, setStartDate] = useState(initialScope.startDate ?? "");
  const [endDate, setEndDate] = useState(initialScope.endDate ?? "");
  const [asOf, setAsOf] = useState(initialScope.asOf ?? "");
  const [hmmConfig, setHmmConfig] = useState<HmmConfig>({ ...DEFAULT_HMM_CONFIG, seeds: [...DEFAULT_HMM_CONFIG.seeds] });
  const [outcomeProbabilityConfig, setOutcomeProbabilityConfig] = useState<OutcomeProbabilityConfig>({ ...DEFAULT_OUTCOME_PROBABILITY_CONFIG });
  const [arimaConfig, setArimaConfig] = useState<ArimaConfig>(() => resetArimaConfig(isForecastFamily(initialFamily) ? initialFamily : "arima", DEFAULT_ARIMA_CONFIG));
  const [job, setJob] = useState<JobEnvelope | null>(null);
  const [jobFamily, setJobFamily] = useState<ModelFamily | null>(null);
  const [requestError, setRequestError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [pollingPaused, setPollingPaused] = useState(false);
  const pollAttempts = useRef(0);
  const initialScopePending = useRef(true);

  useEffect(() => {
    const controller = new AbortController();
    async function loadFeeds() {
      if (!apiBase) {
        setFeedsError("NEXT_PUBLIC_API_URL is not set");
        setFeedsLoading(false);
        return;
      }
      try {
        const response = await fetch(`${apiBase}/api/v1/ohlc/available`, { credentials: "include", cache: "no-store", signal: controller.signal });
        if (response.status === 401) {
          window.location.href = "/login";
          return;
        }
        if (!response.ok) throw new Error(await responseDetail(response, "Feed request failed"));
        setFeeds((await response.json()) as OhlcFeed[]);
      } catch (error) {
        if (!controller.signal.aborted) setFeedsError(errorMessage(error, "Unable to load stored feeds"));
      } finally {
        if (!controller.signal.aborted) setFeedsLoading(false);
      }
    }
    void loadFeeds();
    return () => controller.abort();
  }, [apiBase]);

  const symbols = useMemo(() => Array.from(new Set(feeds.map((feed) => feed.symbol))), [feeds]);
  const symbolFeeds = useMemo(() => feeds.filter((feed) => feed.symbol === symbol), [feeds, symbol]);
  const selectedFeed = useMemo(() => feeds.find((feed) => feed.symbol === symbol && feed.timeframe === timeframe) ?? null, [feeds, symbol, timeframe]);

  useEffect(() => {
    if (!feeds.length || feeds.some((feed) => feed.symbol === symbol && feed.timeframe === timeframe)) return;
    const next = feeds.find((feed) => feed.symbol === symbol) ?? feeds[0];
    setSymbol(next.symbol);
    setTimeframe(next.timeframe);
  }, [feeds, symbol, timeframe]);

  useEffect(() => {
    if (!selectedFeed) return;
    const last = dateInputValue(selectedFeed.last_bar);
    const first = dateInputValue(selectedFeed.first_bar);
    const boundedStart = new Date(`${last}T00:00:00Z`);
    boundedStart.setUTCDate(boundedStart.getUTCDate() - (MAX_WINDOW_DAYS - 1));
    const defaultStart = first > boundedStart.toISOString().slice(0, 10) ? first : boundedStart.toISOString().slice(0, 10);
    const inFeedRange = (value: string | undefined) => Boolean(value && value >= first && value <= last);

    if (initialScopePending.current) {
      setStartDate(inFeedRange(initialScope.startDate) ? initialScope.startDate! : defaultStart);
      setEndDate(inFeedRange(initialScope.endDate) ? initialScope.endDate! : last);
      setAsOf(inFeedRange(initialScope.asOf) ? initialScope.asOf! : last);
      initialScopePending.current = false;
      return;
    }

    setStartDate(defaultStart);
    setEndDate(last);
    setAsOf(last);
  }, [initialScope.asOf, initialScope.endDate, initialScope.startDate, selectedFeed]);

  const refreshStatus = useCallback(async (jobId: string, signal?: AbortSignal) => {
    const response = await fetch(`${apiBase}/api/v1/models/jobs/${encodeURIComponent(jobId)}`, { credentials: "include", cache: "no-store", signal });
    if (response.status === 401) {
      window.location.href = "/login";
      return null;
    }
    if (response.status === 404) return { id: jobId, status: "missing", model: job?.model ?? "arima" } satisfies JobEnvelope;
    if (!response.ok) throw new Error(await responseDetail(response, "Job status request failed"));
    return (await response.json()) as JobEnvelope;
  }, [apiBase, job?.model]);

  useEffect(() => {
    if (!job || pollingPaused || !ACTIVE_STATUSES.has(normalizeStatus(job.status))) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      if (pollAttempts.current >= MAX_POLL_ATTEMPTS) {
        setPollingPaused(true);
        return;
      }
      pollAttempts.current += 1;
      try {
        const next = await refreshStatus(job.id, controller.signal);
        if (next) {
          setRequestError("");
          setJob(next);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setRequestError(errorMessage(error, "Unable to refresh model job"));
          setPollingPaused(true);
        }
      }
    }, POLL_INTERVAL_MS);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [job, pollingPaused, refreshStatus]);

  const sampleDays = daysBetween(startDate, endDate);
  const invalidRange = Boolean(startDate && endDate && (sampleDays < 0 || sampleDays >= MAX_WINDOW_DAYS));
  const invalidAsOf = Boolean(asOf && startDate && asOf < startDate);
  const requestStart = startDate ? utcBoundary(startDate) : "";
  const requestEnd = endDate ? utcBoundary(endDate, true) : "";
  const requestAsOf = asOf && selectedFeed
    ? boundedAsOf(asOf, selectedFeed.last_bar, new Date())
    : "";
  const querySlotCount = requestStart && requestEnd && requestAsOf && timeframe
    ? modelQuerySlotCount({ start: requestStart, end: requestEnd, asOf: requestAsOf, timeframe })
    : null;
  const querySlotLimitExceeded = querySlotCount !== null && querySlotCount > MAX_MODEL_QUERY_SLOTS;
  const hmmValid = Number.isInteger(hmmConfig.states) && hmmConfig.states >= 2 && hmmConfig.states <= 4 && hmmConfig.train_fraction >= 0.6 && hmmConfig.train_fraction <= 0.8 && Number.isInteger(hmmConfig.volatility_window) && hmmConfig.volatility_window >= 10 && hmmConfig.volatility_window <= 100 && hmmConfig.feature_preset !== "flow" && hmmConfig.seeds.length >= 1 && hmmConfig.seeds.length <= 5 && new Set(hmmConfig.seeds).size === hmmConfig.seeds.length && hmmConfig.seeds.every((seed) => Number.isInteger(seed) && seed >= 0 && seed <= 2_147_483_647) && Number.isInteger(hmmConfig.max_iterations) && hmmConfig.max_iterations >= 25 && hmmConfig.max_iterations <= 250;
  const probabilityValid = Number.isInteger(outcomeProbabilityConfig.horizon) && outcomeProbabilityConfig.horizon >= 1 && outcomeProbabilityConfig.horizon <= 48 && Number.isInteger(outcomeProbabilityConfig.sigma_window) && outcomeProbabilityConfig.sigma_window >= 10 && outcomeProbabilityConfig.sigma_window <= 100 && outcomeProbabilityConfig.threshold_sigma >= 0.1 && outcomeProbabilityConfig.threshold_sigma <= 3 && Number.isInteger(outcomeProbabilityConfig.outer_folds) && outcomeProbabilityConfig.outer_folds >= 2 && outcomeProbabilityConfig.outer_folds <= 5 && outcomeProbabilityConfig.calibration_fraction >= 0.15 && outcomeProbabilityConfig.calibration_fraction <= 0.3 && Number.isInteger(outcomeProbabilityConfig.seed) && outcomeProbabilityConfig.seed >= 0 && outcomeProbabilityConfig.seed <= 2_147_483_647;
  const arimaBoundsValid = Number.isInteger(arimaConfig.p) && arimaConfig.p >= 0 && arimaConfig.p <= 5 && Number.isInteger(arimaConfig.d) && arimaConfig.d >= 0 && arimaConfig.d <= 2 && Number.isInteger(arimaConfig.q) && arimaConfig.q >= 0 && arimaConfig.q <= 5 && arimaConfig.p + arimaConfig.q <= 6 && Number.isInteger(arimaConfig.seasonal_p) && arimaConfig.seasonal_p >= 0 && arimaConfig.seasonal_p <= 2 && Number.isInteger(arimaConfig.seasonal_d) && arimaConfig.seasonal_d >= 0 && arimaConfig.seasonal_d <= 1 && Number.isInteger(arimaConfig.seasonal_q) && arimaConfig.seasonal_q >= 0 && arimaConfig.seasonal_q <= 2 && arimaConfig.seasonal_p + arimaConfig.seasonal_q <= 3 && Number.isInteger(arimaConfig.seasonal_period) && arimaConfig.seasonal_period >= 0 && arimaConfig.seasonal_period <= 252 && Number.isInteger(arimaConfig.horizon) && arimaConfig.horizon >= 1 && arimaConfig.horizon <= 20 && arimaConfig.train_fraction >= 0.6 && arimaConfig.train_fraction <= 0.8 && Number.isInteger(arimaConfig.max_origins) && arimaConfig.max_origins >= 5 && arimaConfig.max_origins <= 60;
  const seasonalTerms = arimaConfig.seasonal_p + arimaConfig.seasonal_d + arimaConfig.seasonal_q;
  const familyOrderValid = family === "ar" ? arimaConfig.p >= 1 && arimaConfig.d === 0 && arimaConfig.q === 0 : family === "ma" ? arimaConfig.p === 0 && arimaConfig.d === 0 && arimaConfig.q >= 1 : family === "arma" ? arimaConfig.p >= 1 && arimaConfig.d === 0 && arimaConfig.q >= 1 : family === "arima" ? arimaConfig.d >= 1 && seasonalTerms === 0 && arimaConfig.seasonal_period === 0 : family === "sarima" ? (arimaConfig.d >= 1 || arimaConfig.seasonal_d >= 1) && seasonalTerms >= 1 && arimaConfig.seasonal_period >= 2 : false;
  const stateDimensionValid = estimatedStateDimension(arimaConfig) <= 128;
  const configValid = family === "hmm" ? hmmValid : family === "outcome_probability" ? probabilityValid : arimaBoundsValid && familyOrderValid && stateDimensionValid;
  const canRun = Boolean(apiBase && selectedFeed && startDate && endDate && asOf && !invalidRange && !invalidAsOf && !querySlotLimitExceeded && configValid);
  const normalizedJobStatus = normalizeStatus(job?.status);
  const activeJob = Boolean(job && ACTIVE_STATUSES.has(normalizedJobStatus));
  const state = jobState(job, pollingPaused);
  const result = job ? resultFrom(job) : null;
  const fit = isRecord(result?.fit) ? result.fit : null;
  const evaluation = isRecord(result?.evaluation) ? result.evaluation : null;
  const futureForecast = isRecord(result?.future_forecast) ? result.future_forecast : null;
  const featureContract = isRecord(result?.feature_contract) ? result.feature_contract : null;
  const runIsHmm = jobFamily === "hmm" || (!jobFamily && job?.model === "hmm");
  const runIsProbability = jobFamily === "outcome_probability" || (!jobFamily && job?.model === "outcome_probability");
  const resultRows = rowsFrom(result?.rows);
  const evaluationRows = rowsFrom(evaluation?.rows);
  const probabilityFolds = rowsFrom(evaluation?.folds);
  const probabilityComparison = rowsFrom(evaluation?.comparison);
  const probabilityPredictionRows = rowsFrom(evaluation?.prediction_rows);
  const reliability = isRecord(evaluation?.reliability_bins) ? evaluation.reliability_bins : null;
  const logisticReliability = rowsFrom(reliability?.logistic_regression);
  const boostingReliability = rowsFrom(reliability?.hist_gradient_boosting);
  const forecastRows = rowsFrom(futureForecast?.rows);
  const attemptRows = rowsFrom(fit?.attempts);
  const stabilityRows = rowsFrom(fit?.seed_partition_stability);
  const trainScaler = isRecord(fit?.train_scaler) ? fit.train_scaler : null;
  const heldOutDiagnostics = isRecord(evaluation?.held_out_state_diagnostics) ? evaluation.held_out_state_diagnostics : null;
  const heldOutOccupancy = isRecord(heldOutDiagnostics?.occupancy) ? heldOutDiagnostics.occupancy : null;
  const deterministicBenchmark = isRecord(evaluation?.deterministic_benchmark) ? evaluation.deterministic_benchmark : null;
  const convergenceWarning = !runIsHmm && fit && (fit.all_walk_forward_converged === false || fit.final_converged === false);
  const copy = FAMILY_COPY[family];
  const pageCopy = PAGE_COPY[scope];

  function selectFamily(next: ModelFamily) {
    if (scope !== "ar-family" || !isForecastFamily(next)) return;
    setFamily(next);
    setRequestError("");
    setJob(null);
    setJobFamily(null);
    setPollingPaused(false);
    pollAttempts.current = 0;
    setArimaConfig((current) => resetArimaConfig(next, current));
    const url = new URL(window.location.href);
    url.searchParams.delete("model");
    url.searchParams.set("family", next);
    window.history.replaceState(null, "", url);
  }

  function updateSeeds(value: string) {
    setHmmConfig((current) => ({ ...current, seeds: value.split(",").map((item) => Number(item.trim())).filter((item) => Number.isFinite(item)) }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canRun || !apiBase) return;
    setSubmitting(true);
    setRequestError("");
    setJob(null);
    setPollingPaused(false);
    pollAttempts.current = 0;
    const submittedFamily = family;
    try {
      const payload = buildModelJobPayload({
        family: submittedFamily,
        symbol,
        timeframe,
        start: requestStart,
        end: requestEnd,
        asOf: requestAsOf,
        marketCalendar,
        hmmConfig,
        arimaConfig,
        outcomeProbabilityConfig,
      });
      const response = await fetch(`${apiBase}/api/v1/models/jobs`, {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (response.status === 401) {
        window.location.href = "/login";
        return;
      }
      if (!response.ok) throw new Error(await responseDetail(response, "Model job request failed"));
      setJobFamily(submittedFamily);
      setJob((await response.json()) as JobEnvelope);
    } catch (error) {
      setRequestError(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  async function cancelJob() {
    if (!job || !activeJob || !apiBase) return;
    setCancelling(true);
    setRequestError("");
    try {
      const response = await fetch(`${apiBase}/api/v1/models/jobs/${encodeURIComponent(job.id)}`, { method: "DELETE", credentials: "include", cache: "no-store" });
      if (response.status === 401) {
        window.location.href = "/login";
        return;
      }
      if (response.status === 404) {
        setJob({ ...job, status: "missing" });
        return;
      }
      if (!response.ok) throw new Error(await responseDetail(response, "Cancellation failed"));
      const body = await response.json().catch(() => null);
      setJob(isRecord(body) ? body as JobEnvelope : { ...job, status: "cancelled" });
      setPollingPaused(false);
    } catch (error) {
      setRequestError(errorMessage(error, "Unable to cancel model job"));
    } finally {
      setCancelling(false);
    }
  }

  async function resumePolling() {
    if (!job) return;
    setRequestError("");
    setPollingPaused(false);
    pollAttempts.current = 0;
    try {
      const next = await refreshStatus(job.id);
      if (next) setJob(next);
    } catch (error) {
      setRequestError(errorMessage(error, "Unable to refresh model job"));
      setPollingPaused(true);
    }
  }

  return <main className={styles.page}>
    <AnalysisHeader
      eyebrow={pageCopy.eyebrow}
      title={pageCopy.title}
      description={<>{pageCopy.description} Experimental research only—not financial advice or a trading signal.</>}
      breadcrumbs={[{ label: "Models", href: "/models" }, { label: pageCopy.breadcrumb }]}
    />

    {scope === "ar-family" ? <div className={styles.selectorBlock}>
      <span className={styles.selectorLabel}>Forecast model</span>
      <div className={styles.modelTabs} role="group" aria-label="Forecast model">
        {AR_FAMILIES.map((option) => <button key={option.id} type="button" className={`${styles.modelTab} ${family === option.id ? styles.modelTabActive : ""}`} aria-pressed={family === option.id} onClick={() => selectFamily(option.id)} disabled={activeJob}>{option.label}</button>)}
      </div>
      <p className={styles.familyDescription}>{copy.description}</p>
    </div> : null}

    <AnalysisSection stage="configuration">
      {feedsError ? <AnalysisState tone="error">{feedsError}</AnalysisState> : null}
      <form className={styles.panel} onSubmit={submit}>
        <div className={styles.controls}>
          <label className={styles.field} htmlFor="model-symbol"><span>Instrument</span><select id="model-symbol" value={symbol} onChange={(event) => setSymbol(event.target.value)} disabled={feedsLoading || !symbols.length}>{symbols.map((option) => <option key={option}>{option}</option>)}</select></label>
          <label className={styles.field} htmlFor="model-timeframe"><span>Timeframe</span><select id="model-timeframe" value={timeframe} onChange={(event) => setTimeframe(event.target.value)} disabled={feedsLoading || !symbolFeeds.length}>{symbolFeeds.map((feed) => <option key={feed.timeframe}>{feed.timeframe}</option>)}</select></label>
          <label className={styles.field} htmlFor="model-calendar"><span>Market calendar</span><select id="model-calendar" value={marketCalendar} onChange={(event) => { if (isMarketCalendar(event.target.value)) setMarketCalendar(event.target.value); }}><option value="unknown">Unknown · strict gaps</option><option value="24/7">24/7 UTC</option><option value="XNYS">XNYS cash session</option><option value="CMES">CMES futures session</option></select><small className={styles.fieldHelp}>Explicit metadata; never inferred from the symbol.</small></label>
          <label className={styles.field} htmlFor="model-start"><span>Analysis start</span><input id="model-start" type="date" value={startDate} min={selectedFeed ? dateInputValue(selectedFeed.first_bar) : undefined} max={endDate || undefined} onChange={(event) => setStartDate(event.target.value)} /></label>
          <label className={styles.field} htmlFor="model-end"><span>Analysis end</span><input id="model-end" type="date" value={endDate} min={startDate || undefined} max={selectedFeed ? dateInputValue(selectedFeed.last_bar) : undefined} onChange={(event) => setEndDate(event.target.value)} /></label>
          <label className={styles.field} htmlFor="model-as-of"><span>As of</span><input id="model-as-of" type="date" value={asOf} min={startDate || undefined} max={selectedFeed ? dateInputValue(selectedFeed.last_bar) : undefined} onChange={(event) => setAsOf(event.target.value)} /></label>
          {family === "outcome_probability" ? <>
            <label className={styles.field} htmlFor="probability-horizon"><span>Outcome horizon</span><input id="probability-horizon" type="number" min="1" max="48" value={outcomeProbabilityConfig.horizon} onChange={(event) => setOutcomeProbabilityConfig((current) => ({ ...current, horizon: Number(event.target.value) }))} /><small className={styles.fieldHelp}>1–48 future stored bars.</small></label>
            <label className={styles.field} htmlFor="probability-sigma-window"><span>Sigma window</span><input id="probability-sigma-window" type="number" min="10" max="100" value={outcomeProbabilityConfig.sigma_window} onChange={(event) => setOutcomeProbabilityConfig((current) => ({ ...current, sigma_window: Number(event.target.value) }))} /><small className={styles.fieldHelp}>10–100 completed one-bar returns.</small></label>
            <label className={styles.field} htmlFor="probability-threshold"><span>Positive threshold (σ)</span><input id="probability-threshold" type="number" min="0.1" max="3" step="0.05" value={outcomeProbabilityConfig.threshold_sigma} onChange={(event) => setOutcomeProbabilityConfig((current) => ({ ...current, threshold_sigma: Number(event.target.value) }))} /><small className={styles.fieldHelp}>k × trailing σ × √H.</small></label>
            <label className={styles.field} htmlFor="probability-folds"><span>Outer folds</span><input id="probability-folds" type="number" min="2" max="5" value={outcomeProbabilityConfig.outer_folds} onChange={(event) => setOutcomeProbabilityConfig((current) => ({ ...current, outer_folds: Number(event.target.value) }))} /><small className={styles.fieldHelp}>2–5 untouched chronological tests.</small></label>
            <label className={styles.field} htmlFor="probability-calibration"><span>Calibration share</span><select id="probability-calibration" value={outcomeProbabilityConfig.calibration_fraction} onChange={(event) => setOutcomeProbabilityConfig((current) => ({ ...current, calibration_fraction: Number(event.target.value) }))}>{[0.15, 0.2, 0.25, 0.3].map((value) => <option key={value} value={value}>{value * 100}% of past rows</option>)}</select></label>
            <label className={styles.field} htmlFor="probability-seed"><span>Seed</span><input id="probability-seed" type="number" min="0" max="2147483647" value={outcomeProbabilityConfig.seed} onChange={(event) => setOutcomeProbabilityConfig((current) => ({ ...current, seed: Number(event.target.value) }))} /></label>
          </> : family === "hmm" ? <>
            <label className={styles.field} htmlFor="hmm-train"><span>Training share</span><select id="hmm-train" value={hmmConfig.train_fraction} onChange={(event) => setHmmConfig((current) => ({ ...current, train_fraction: Number(event.target.value) }))}>{[0.6, 0.7, 0.8].map((value) => <option key={value} value={value}>{value * 100}% train</option>)}</select></label>
            <label className={styles.field} htmlFor="hmm-preset"><span>Feature preset</span><select id="hmm-preset" value={hmmConfig.feature_preset} onChange={(event) => setHmmConfig((current) => ({ ...current, feature_preset: event.target.value as HmmConfig["feature_preset"] }))}>{HMM_PRESETS.map((preset) => <option key={preset.id} value={preset.id} disabled={!preset.selectable}>{preset.label}{preset.selectable ? "" : " · unavailable"}</option>)}</select></label>
            <label className={styles.field} htmlFor="hmm-states"><span>Latent states</span><input id="hmm-states" type="number" min="2" max="4" value={hmmConfig.states} onChange={(event) => setHmmConfig((current) => ({ ...current, states: Number(event.target.value) }))} /><small className={styles.fieldHelp}>2–4 anonymous backend-fitted states.</small></label>
            <label className={styles.field} htmlFor="hmm-volatility"><span>Volatility window</span><input id="hmm-volatility" type="number" min="10" max="100" value={hmmConfig.volatility_window} onChange={(event) => setHmmConfig((current) => ({ ...current, volatility_window: Number(event.target.value) }))} /><small className={styles.fieldHelp}>10–100 completed bars.</small></label>
            <label className={styles.field} htmlFor="hmm-seeds"><span>Fit seeds</span><input id="hmm-seeds" value={hmmConfig.seeds.join(", ")} onChange={(event) => updateSeeds(event.target.value)} inputMode="numeric" /><small className={styles.fieldHelp}>1–5 unique non-negative integers.</small></label>
            <label className={styles.field} htmlFor="hmm-iterations"><span>Max iterations</span><input id="hmm-iterations" type="number" min="25" max="250" step="25" value={hmmConfig.max_iterations} onChange={(event) => setHmmConfig((current) => ({ ...current, max_iterations: Number(event.target.value) }))} /></label>
          </> : <>
            <label className={styles.field} htmlFor="arima-train"><span>Training share</span><select id="arima-train" value={arimaConfig.train_fraction} onChange={(event) => setArimaConfig((current) => ({ ...current, train_fraction: Number(event.target.value) }))}>{[0.6, 0.7, 0.8].map((value) => <option key={value} value={value}>{value * 100}% train</option>)}</select></label>
            {family !== "ma" ? <label className={styles.field} htmlFor="arima-p"><span>AR order (p)</span><input id="arima-p" type="number" min={family === "ar" || family === "arma" ? "1" : "0"} max="5" value={arimaConfig.p} onChange={(event) => setArimaConfig((current) => ({ ...current, p: Number(event.target.value) }))} /></label> : null}
            {family === "arima" || family === "sarima" ? <label className={styles.field} htmlFor="arima-d"><span>Differences (d)</span><input id="arima-d" type="number" min="0" max="2" value={arimaConfig.d} onChange={(event) => setArimaConfig((current) => ({ ...current, d: Number(event.target.value) }))} /></label> : null}
            {family !== "ar" ? <label className={styles.field} htmlFor="arima-q"><span>MA order (q)</span><input id="arima-q" type="number" min={family === "ma" || family === "arma" ? "1" : "0"} max="5" value={arimaConfig.q} onChange={(event) => setArimaConfig((current) => ({ ...current, q: Number(event.target.value) }))} /><small className={styles.fieldHelp}>p + q must not exceed 6.</small></label> : null}
            {family === "sarima" ? <>
              <label className={styles.field} htmlFor="sarima-p"><span>Seasonal AR (P)</span><input id="sarima-p" type="number" min="0" max="2" value={arimaConfig.seasonal_p} onChange={(event) => setArimaConfig((current) => ({ ...current, seasonal_p: Number(event.target.value) }))} /></label>
              <label className={styles.field} htmlFor="sarima-d"><span>Seasonal diff (D)</span><input id="sarima-d" type="number" min="0" max="1" value={arimaConfig.seasonal_d} onChange={(event) => setArimaConfig((current) => ({ ...current, seasonal_d: Number(event.target.value) }))} /></label>
              <label className={styles.field} htmlFor="sarima-q"><span>Seasonal MA (Q)</span><input id="sarima-q" type="number" min="0" max="2" value={arimaConfig.seasonal_q} onChange={(event) => setArimaConfig((current) => ({ ...current, seasonal_q: Number(event.target.value) }))} /><small className={styles.fieldHelp}>P + Q must not exceed 3.</small></label>
              <label className={styles.field} htmlFor="sarima-period"><span>Seasonal period (m)</span><input id="sarima-period" type="number" min="2" max="252" value={arimaConfig.seasonal_period} onChange={(event) => setArimaConfig((current) => ({ ...current, seasonal_period: Number(event.target.value) }))} /><small className={styles.fieldHelp}>2–252 stored bars.</small></label>
            </> : null}
            <label className={styles.field} htmlFor="arima-horizon"><span>Forecast horizon</span><input id="arima-horizon" type="number" min="1" max="20" value={arimaConfig.horizon} onChange={(event) => setArimaConfig((current) => ({ ...current, horizon: Number(event.target.value) }))} /><small className={styles.fieldHelp}>1–20 future bar offsets.</small></label>
            <label className={styles.field} htmlFor="arima-origins"><span>Max origins</span><input id="arima-origins" type="number" min="5" max="60" value={arimaConfig.max_origins} onChange={(event) => setArimaConfig((current) => ({ ...current, max_origins: Number(event.target.value) }))} /><small className={styles.fieldHelp}>Forecast evaluation only.</small></label>
          </>}
        </div>

        {family === "outcome_probability" ? <div className={styles.targetNote}><strong>Positive event</strong><span>At interpreted bar-open t, use completed OHLC through t−1 and estimate P[log(Close[t+H−1] / Close[t−1]) &gt; k × trailing σ × √H]. Class 0 is only the complement—not a short signal or TP-first event. Exact cadence gaps and unknown tail labels are excluded. LogisticRegression and HistGradientBoostingClassifier use the same untouched test rows.</span></div> : family === "hmm" ? <><div className={styles.targetNote}><strong>Feature preset · {HMM_PRESETS.find((preset) => preset.id === hmmConfig.feature_preset)?.label}</strong><span><span className={styles.statusPill}>{HMM_PRESETS.find((preset) => preset.id === hmmConfig.feature_preset)?.availability}</span>{HMM_PRESETS.find((preset) => preset.id === hmmConfig.feature_preset)?.rationale} Completed bars are the hard boundary; invalid OHLC, duplicate timestamps, warmup rows, and non-finite selected features are excluded and measured by the backend.</span></div><details className={styles.featureDisclosure}><summary><span>Feature contract and definitions</span><small>Causal timing, availability, units, warmup, and exclusions</small></summary><div className={styles.featureDetails}><dl className={styles.presetGrid}>{HMM_PRESETS.map((preset) => <div key={preset.id}><dt>{preset.label} · {preset.availability}</dt><dd>{preset.rationale}</dd></div>)}</dl><AnalysisTableFrame><table className={styles.featureTable}><thead><tr><th scope="col">Feature</th><th scope="col">Definition</th><th scope="col">Unit</th><th scope="col">Warmup</th></tr></thead><tbody>{[...HMM_BASE_FEATURES, ...(hmmConfig.feature_preset === "participation" ? HMM_PARTICIPATION_FEATURES : [])].map((feature) => <tr key={feature.id}><th scope="row"><code>{feature.id}</code></th><td>{feature.definition}</td><td>{feature.unit}</td><td>{feature.warmup}</td></tr>)}</tbody></table></AnalysisTableFrame><p className={styles.disclosure}><strong>Decision time:</strong> interpreted bar open t; features use completed bars t-1 or earlier. Completed bar rows are the hard data boundary: no tick, order-book, bid/ask footprint, intrabar path, or event-order inference. <strong>Exclusions:</strong> invalid OHLC, duplicate timestamps, warmup rows, and non-finite selected features are dropped. Optional inputs fail validation instead of being filled or synthesized. Flow stays unavailable until delta units and reset semantics are recorded.</p></div></details></> : <div className={styles.targetNote}><strong>Backend target</strong><span>{family === "ar" || family === "ma" || family === "arma" ? "One-bar log return (stationary target); d and all seasonal terms are reset to zero." : "Log close; differencing is performed inside the integrated model."} Family switches reset every irrelevant order before submission.</span></div>}

        <details className={styles.methodologyDisclosure}>
          <summary>Methodology and limits</summary>
          <p>Queries are guarded by the backend&apos;s real {MAX_MODEL_QUERY_SLOTS.toLocaleString()} wall-clock slot limit before market-calendar filtering. Stored-bar totals do not replace this guard, and the browser never truncates or reduces the requested range automatically.</p>
        </details>

        {invalidRange ? <AnalysisState tone="warning">Choose an ordered analysis range no longer than {MAX_WINDOW_DAYS} calendar days.</AnalysisState> : null}
        {querySlotLimitExceeded ? <AnalysisState tone="warning">This request spans {querySlotCount?.toLocaleString()} wall-clock {timeframe} slots before market-calendar filtering; the server limit is {MAX_MODEL_QUERY_SLOTS.toLocaleString()}. Shorten the analysis range or choose a wider stored timeframe. The stored-bar count is not used for this guard, and the input will not be reduced automatically.</AnalysisState> : null}
        {invalidAsOf ? <AnalysisState tone="warning">The as-of date cannot precede the analysis start.</AnalysisState> : null}
        {!configValid ? <AnalysisState tone="warning">Model parameters are outside the backend-supported bounds; estimated seasonal state dimension cannot exceed 128.</AnalysisState> : null}
        <div className={styles.actions}><p>{selectedFeed ? <><strong>{selectedFeed.bars.toLocaleString()} stored bars.</strong> UTC boundaries, <code>bar_open</code>, and calendar <code>{marketCalendar}</code> are sent; horizons count trading bars, while missing expected active-session bars split the usable sequence. Jobs, input payloads, and results are retained in the application database for one hour. Queued jobs resume at API startup; an interrupted running lease becomes recoverable after its timeout, and status remains owner-scoped by job ID.</> : feedsLoading ? "Loading stored feeds…" : "No stored feed is available."}</p><div className={styles.actionButtons}>{activeJob ? <button type="button" className={styles.secondaryButton} onClick={cancelJob} disabled={cancelling}>{cancelling ? "Cancelling…" : "Cancel job"}</button> : null}{pollingPaused ? <button type="button" className={styles.secondaryButton} onClick={resumePolling}>Check status</button> : null}<button type="submit" disabled={!canRun || submitting || activeJob || feedsLoading}>{submitting ? "Submitting…" : copy.action}</button></div></div>
      </form>
      {requestError ? <AnalysisState tone="error">{requestError}</AnalysisState> : null}
    </AnalysisSection>

    <AnalysisSection stage="results" title="Model evidence" description="Only backend-returned diagnostics and rows are rendered. No placeholder graph, synthetic series, or directional state meaning is created.">
      {!job ? <AnalysisState>Submit an available family to inspect a real job result. Empty space is intentional; no fake graph is shown.</AnalysisState> : null}
      {state ? <AnalysisState tone={state.tone} live={state.tone === "loading"}>{state.text}</AnalysisState> : null}
      {job ? <div className={styles.results}>
        <dl className={styles.runMeta}><div><dt>Job</dt><dd>{job.id}</dd></div><div><dt>UI family</dt><dd>{(jobFamily ?? job.model).toUpperCase()}</dd></div><div><dt>Backend model</dt><dd>{job.model.toUpperCase()}</dd></div><div><dt>Status</dt><dd className={styles.statusValue}>{labelFor(normalizedJobStatus)}</dd></div><div><dt>Created</dt><dd>{formatDateTime(job.created_at)}</dd></div><div><dt>Cache</dt><dd>{job.cache_hit === undefined ? "—" : job.cache_hit ? "Hit" : "Miss"}</dd></div></dl>
        {result ? <>
          <ResultSection id="model-metadata-title" title="Run and sample" description="Backend-reported algorithm, target, sample, and cutoff metadata."><MetricGrid value={result.metadata} />{result.samples !== undefined ? <MetricGrid value={result.samples} /> : null}</ResultSection>
          <ResultSection id="model-charts-title" title="Model charts" description="Versioned backend chart rows only. Train, held-out, and future scopes remain explicit; no series is synthesized in the browser."><ModelResultCharts chartPayload={result.chart_payload} expectedModel={job.model} /></ResultSection>
          {runIsProbability ? <>
            <ResultSection id="probability-target-title" title="Target and exclusions" description="Exact prediction timestamp, endpoint, units, feature contract, cadence-gap policy, unknown tail, and exclusions returned by the backend."><pre className={styles.rawResult}>{JSON.stringify(result.target_contract, null, 2)}</pre></ResultSection>
            <ResultSection id="probability-comparison-title" title="Model comparison" description="Brier score, log loss, defined-only ROC AUC, prevalence, and deltas versus each fold's past-only frequency baseline on identical outer-test rows."><RowsTable rows={probabilityComparison} empty="No comparison metrics were returned." /></ResultSection>
            <ResultSection id="probability-folds-title" title="Purged chronological folds" description="Fold boundaries, sample/class counts, purge counts, train-only constant-feature handling, calibration status, and per-fold metrics."><RowsTable rows={probabilityFolds} empty="No fold diagnostics were returned." /></ResultSection>
            <ResultSection id="probability-calibration-title" title="Calibration reliability" description="Equal-width probability bins include every bin count. Empty bins remain explicit; calibration is never inferred when the independent past holdout is insufficient."><h4>LogisticRegression</h4><RowsTable rows={logisticReliability} empty="No logistic reliability bins were returned." /><h4>HistGradientBoostingClassifier</h4><RowsTable rows={boostingReliability} empty="No boosting reliability bins were returned." /></ResultSection>
            <ResultSection id="probability-rows-title" title="Common test predictions" description="Both named models, the fold frequency baseline, realized class, and exact label endpoint share each displayed test row."><RowsTable rows={probabilityPredictionRows} empty="No common prediction rows were returned." /></ResultSection>
          </> : runIsHmm ? <>
            <ResultSection id="hmm-fit-title" title="Fit attempts and seed stability" description="Every returned seed attempt, convergence outcome, train-only scaler, and partition comparison."><RowsTable rows={attemptRows} empty="No seed attempts were returned." /><RowsTable rows={stabilityRows} empty="No seed-stability rows were returned." />{trainScaler ? <><h4>Training scaler</h4><p className={styles.disclosure}>Columns, means, scales, and fit-row count come directly from the train-only scaler.</p><pre className={styles.rawResult}>{JSON.stringify(trainScaler, null, 2)}</pre></> : <p className={styles.disclosure}>No training-scaler diagnostics were returned.</p>}</ResultSection>
            {featureContract ? <ResultSection id="hmm-feature-contract-title" title="Returned feature contract" description="Availability, definitions, units, warmup exclusions, and exclusion policy reported by the job."><MetricGrid value={featureContract} /><pre className={styles.rawResult}>{JSON.stringify(featureContract, null, 2)}</pre></ResultSection> : null}
            <ResultSection id="hmm-occupancy-title" title="Occupancy and deterministic benchmark" description="Held-out state occupancy and the backend comparator are diagnostics, not semantic market labels.">{heldOutOccupancy ? <><h4>Held-out occupancy</h4><MetricGrid value={heldOutOccupancy} /></> : null}{deterministicBenchmark ? <><h4>Deterministic benchmark</h4><MetricGrid value={deterministicBenchmark} /><pre className={styles.rawResult}>{JSON.stringify(deterministicBenchmark, null, 2)}</pre></> : null}{!heldOutOccupancy && !deterministicBenchmark ? <AnalysisState tone="warning">No occupancy or deterministic benchmark diagnostics were returned.</AnalysisState> : null}</ResultSection>
            <ResultSection id="hmm-rows-title" title="State assignments" description="Causal backend assignments and probabilities. State identifiers are shown verbatim without directional interpretation."><RowsTable rows={resultRows} empty="No state-assignment rows were returned." /></ResultSection>
          </> : <>
            <ResultSection id="forecast-fit-title" title="Convergence" description="Backend-reported family, order, parameter count, and walk-forward/final convergence.">{convergenceWarning ? <AnalysisState tone="warning">One or more backend fits did not converge. Treat forecasts and intervals as unreliable; adjust the order or sample before interpretation.</AnalysisState> : null}<MetricGrid value={fit} /></ResultSection>
            <ResultSection id="forecast-evaluation-title" title="Forecast evaluation" description="Chronological held-out metrics and origin rows; these are not expected future performance.">{isRecord(evaluation?.metrics) ? <pre className={styles.rawResult}>{JSON.stringify(evaluation.metrics, null, 2)}</pre> : <MetricGrid value={evaluation} />}<RowsTable rows={evaluationRows} empty="No walk-forward evaluation rows were returned." /></ResultSection>
            <ResultSection id="forecast-residual-title" title="Residual diagnostics" description="Backend-reported tests for remaining serial structure."><MetricGrid value={result.residual_diagnostics} empty="No residual diagnostics were returned." /></ResultSection>
            <ResultSection id="forecast-interval-title" title="Forecast and intervals" description="Point paths and 95% model intervals are indexed by future bar offset; no exchange timestamps are invented."><MetricGrid value={futureForecast} /><RowsTable rows={forecastRows.length ? forecastRows : resultRows} empty="No forecast interval rows were returned." /></ResultSection>
          </>}
          {Array.isArray(result.warnings) && result.warnings.length ? <AnalysisState tone="warning">{result.warnings.map(formatValue).join(" ")}</AnalysisState> : null}
          <details className={styles.resultSection}><summary>Raw backend result</summary><pre className={styles.rawResult}>{JSON.stringify(result, null, 2)}</pre></details>
          <p className={styles.disclosure}>Experimental model output. Not financial advice, not a trading signal, and not a guarantee of future results.</p>
        </> : null}
      </div> : null}
    </AnalysisSection>
  </main>;
}
