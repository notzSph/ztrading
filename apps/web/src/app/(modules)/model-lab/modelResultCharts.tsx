"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  ErrorBar,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { AnalysisState } from "@/lib/ui/analysisWorkflow/analysisWorkflow";
import type { ModelFamily } from "./modelLabContract";
import styles from "./modelResultCharts.module.scss";

type RecordValue = Record<string, unknown>;
type Downsampling = {
  input_rows?: number;
  output_rows?: number;
  max_rows?: number;
  downsampled?: boolean;
  method?: string;
  statistics_scope?: string;
  display_only?: boolean;
};

const COLORS = ["var(--accent-strong)", "var(--signal-cyan)", "var(--signal-emerald)", "var(--signal-violet)", "var(--signal-amber)", "var(--color-loss)"];
const CHART_SCHEMA = "ztrading.model_result.chart";
const CHART_VERSION = 1;

function record(value: unknown): RecordValue | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as RecordValue : null;
}

function records(value: unknown): RecordValue[] {
  return Array.isArray(value) ? value.map(record).filter((row): row is RecordValue => row !== null) : [];
}

function number(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function formatTick(value: unknown) {
  if (typeof value === "number") return new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 }).format(value);
  if (typeof value !== "string") return String(value ?? "");
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(parsed) : value;
}

function DownsamplingDisclosure({ value }: { value: unknown }) {
  const info = record(value) as Downsampling | null;
  if (!info) return null;
  const input = number(info.input_rows);
  const output = number(info.output_rows);
  return <p className={styles.disclosure}>
    {info.downsampled
      ? `Display downsampled by the backend from ${input?.toLocaleString() ?? "an unknown number of"} to ${output?.toLocaleString() ?? "an unknown number of"} ordered rows (${text(info.method) ?? "method not reported"}).`
      : `Backend chart rows are not downsampled${output !== null ? ` (${output.toLocaleString()} rows)` : ""}.`}
    {text(info.statistics_scope) ? ` Statistics scope: ${text(info.statistics_scope)}.` : ""}
  </p>;
}

function Chips({ label, value, options, onChange }: { label: string; value: string; options: Array<{ value: string; label: string }>; onChange: (value: string) => void }) {
  return <div className={styles.chips} role="group" aria-label={label}>
    {options.map((option) => <button key={option.value} type="button" className={`${styles.chip} ${value === option.value ? styles.chipActive : ""}`} aria-pressed={value === option.value} onClick={() => onChange(option.value)}>{option.label}</button>)}
  </div>;
}

function ChartFrame({ title, meta, controls, children }: { title: string; meta: string; controls?: ReactNode; children: ReactNode }) {
  return <section className={styles.chartCard} aria-label={title}>
    <div className={styles.chartHeading}><div><h4>{title}</h4><p>{meta}</p></div>{controls}</div>
    <div className={styles.chartCanvas}>{children}</div>
  </section>;
}

const tooltipStyle = {
  backgroundColor: "var(--chart-tooltip)",
  border: "1px solid var(--panel-border-strong)",
  borderRadius: 8,
  color: "var(--text-primary)",
};

function HmmCharts({ payload }: { payload: RecordValue }) {
  const series = record(payload.series);
  const sourceRows = records(series?.rows);
  const labels = useMemo(() => Array.from(new Set(sourceRows.map((row) => text(row.assigned_state)).filter((value): value is string => value !== null))), [sourceRows]);
  const [profileFeature, setProfileFeature] = useState("");
  const chartRows = sourceRows.flatMap((row) => {
    const timestamp = text(row.timestamp);
    const price = number(row.price ?? row.close);
    const split = text(row.split);
    const state = text(row.assigned_state);
    const probabilities = record(row.forward_filter_probabilities);
    if (!timestamp || price === null || !split || !state || !probabilities) return [];
    const splitKey = split.startsWith("calibration") ? "calibration" : "held_out";
    const chartRow: RecordValue = { timestamp, price, split, state, [`state:${state}`]: price, [`price:${splitKey}`]: price };
    for (const label of labels) {
      const probability = number(probabilities[label]);
      if (probability !== null) chartRow[`probability:${label}:${splitKey}`] = probability;
    }
    return [chartRow];
  });
  const profiles = record(record(payload.state_profiles)?.features);
  const profileLabels = profiles ? Object.keys(profiles) : [];
  const features = Array.from(new Set(profileLabels.flatMap((label) => Object.keys(record(profiles?.[label]) ?? {}))));
  const selectedFeature = features.includes(profileFeature) ? profileFeature : features[0] ?? "";
  const profileRows = selectedFeature ? profileLabels.flatMap((label) => {
    const metric = record(record(profiles?.[label])?.[selectedFeature]);
    const mean = number(metric?.mean);
    return mean === null ? [] : [{ state: label, mean, std: number(metric?.std), unit: text(metric?.unit) }];
  }) : [];
  const calibrationEnd = text(record(record(payload.assignment_bounds)?.calibration)?.end_timestamp);
  const priceUnit = text(series?.price_unit) ?? "unit not reported";
  const probabilityUnit = text(series?.probability_unit) ?? "unit not reported";

  if (!sourceRows.length && !profileRows.length) return <AnalysisState tone="warning">The HMM chart payload is present but contains no chart rows or state profiles.</AnalysisState>;
  return <div className={styles.chartStack}>
    {chartRows.length ? <>
      <ChartFrame title="Price and assigned regime" meta={`${priceUnit}. Calibration and held-out rows retain the backend split; state labels are descriptive only.`}>
        <ResponsiveContainer width="100%" height="100%" minHeight={240}>
          <ComposedChart data={chartRows} margin={{ top: 8, right: 12, bottom: 8, left: 10 }}>
            <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
            <XAxis dataKey="timestamp" minTickGap={32} tickFormatter={formatTick} tick={{ fontSize: 11 }} />
            <YAxis width={68} tickFormatter={formatTick} tick={{ fontSize: 11 }} />
            <Tooltip contentStyle={tooltipStyle} labelFormatter={(value) => `${formatTick(value)} UTC`} />
            <Legend />
            {calibrationEnd ? <ReferenceLine x={calibrationEnd} stroke="var(--color-warning)" strokeDasharray="4 4" label="train / held-out" /> : null}
            <Line name="Close · calibration" dataKey="price:calibration" stroke="var(--text-secondary)" strokeDasharray="4 3" dot={false} connectNulls={false} isAnimationActive={false} />
            <Line name="Close · held-out" dataKey="price:held_out" stroke="var(--text-primary)" dot={false} connectNulls={false} isAnimationActive={false} />
            {labels.map((label, index) => <Scatter key={label} name={label} dataKey={`state:${label}`} fill={COLORS[index % COLORS.length]} line={false} />)}
          </ComposedChart>
        </ResponsiveContainer>
      </ChartFrame>
      <ChartFrame title="Forward-filter regime probability" meta={`${probabilityUnit}. Held-out values are causal under frozen calibration parameters; calibration values remain ex-post as disclosed by the backend.`}>
        <ResponsiveContainer width="100%" height="100%" minHeight={240}>
          <ComposedChart data={chartRows} margin={{ top: 8, right: 12, bottom: 8, left: 10 }}>
            <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
            <XAxis dataKey="timestamp" minTickGap={32} tickFormatter={formatTick} tick={{ fontSize: 11 }} />
            <YAxis domain={[0, 1]} width={48} tickFormatter={formatTick} tick={{ fontSize: 11 }} />
            <Tooltip contentStyle={tooltipStyle} labelFormatter={(value) => `${formatTick(value)} UTC`} />
            <Legend />
            {calibrationEnd ? <ReferenceLine x={calibrationEnd} stroke="var(--color-warning)" strokeDasharray="4 4" /> : null}
            {labels.flatMap((label, index) => [
              <Line key={`${label}:calibration`} name={`${label} · calibration`} type="monotone" dataKey={`probability:${label}:calibration`} stroke={COLORS[index % COLORS.length]} strokeDasharray="4 3" dot={false} connectNulls={false} isAnimationActive={false} />,
              <Line key={`${label}:held-out`} name={`${label} · held-out`} type="monotone" dataKey={`probability:${label}:held_out`} stroke={COLORS[index % COLORS.length]} dot={false} connectNulls={false} isAnimationActive={false} />,
            ])}
          </ComposedChart>
        </ResponsiveContainer>
      </ChartFrame>
      <DownsamplingDisclosure value={series?.downsampling} />
    </> : <AnalysisState tone="warning">No valid HMM series rows were returned for price or regime-probability charts.</AnalysisState>}
    {profileRows.length ? <ChartFrame title="Calibration-only state profile" meta={`${profileRows[0]?.unit ?? "unit not reported"}. Bars are calibration-train means; whiskers are the backend's within-state standard deviations.`} controls={<Chips label="Profile feature" value={selectedFeature} options={features.map((feature) => ({ value: feature, label: feature.replace(/_/g, " ") }))} onChange={setProfileFeature} />}>
      <ResponsiveContainer width="100%" height="100%" minHeight={230}>
        <BarChart data={profileRows} margin={{ top: 8, right: 12, bottom: 42, left: 10 }}>
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
          <XAxis dataKey="state" angle={-18} textAnchor="end" interval={0} height={68} tick={{ fontSize: 10 }} />
          <YAxis width={68} tickFormatter={formatTick} tick={{ fontSize: 11 }} />
          <Tooltip contentStyle={tooltipStyle} />
          <Bar dataKey="mean" name="Train mean" fill="var(--accent-strong)"><ErrorBar dataKey="std" direction="y" stroke="var(--text-secondary)" /></Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame> : <AnalysisState tone="warning">No valid HMM state-profile rows were returned.</AnalysisState>}
  </div>;
}

function ForecastCharts({ payload }: { payload: RecordValue }) {
  const heldOut = record(payload.held_out);
  const future = record(payload.future);
  const heldRows = records(heldOut?.rows).flatMap((row) => {
    const target = text(row.target_timestamp);
    const origin = text(row.origin_timestamp);
    const actual = number(row.actual);
    const model = number(row.model);
    const baseline = number(row.baseline);
    const baselineName = text(row.baseline_name);
    if (!target || !origin || actual === null || model === null || baseline === null) return [];
    const lower = number(row.lower_95);
    const upper = number(row.upper_95);
    return [{ ...row, target_timestamp: target, origin_timestamp: origin, actual, model, baseline, baseline_name: baselineName, lower_95: lower, upper_95: upper, interval: lower !== null && upper !== null ? [lower, upper] : null }];
  });
  const rawFutureRows = records(future?.rows);
  const closeScaleAvailable = rawFutureRows.some((row) => number(row.predicted_close) !== null);
  const closePathAvailable = rawFutureRows.some((row) => number(row.predicted_close_point_path) !== null);
  const [futureScale, setFutureScale] = useState(closeScaleAvailable || closePathAvailable ? "close" : "target");
  const futureRows = rawFutureRows.flatMap((row) => {
    const offset = number(row.bar_offset);
    if (offset === null) return [];
    const point = futureScale === "close"
      ? number(row.predicted_close ?? row.predicted_close_point_path)
      : number(row.point);
    if (point === null) return [];
    const lower = futureScale === "close" ? number(row.lower_95_close) : number(row.lower_95);
    const upper = futureScale === "close" ? number(row.upper_95_close) : number(row.upper_95);
    return [{ bar_offset: offset, point, lower_95: lower, upper_95: upper, interval: lower !== null && upper !== null ? [lower, upper] : null }];
  });
  const heldUnit = text(heldOut?.value_unit) ?? "unit not reported";
  const futureUnit = futureScale === "close" ? "source quote units" : text(future?.target_unit) ?? "unit not reported";
  const scaleOptions = [{ value: "target", label: "Target scale" }];
  if (closeScaleAvailable || closePathAvailable) scaleOptions.push({ value: "close", label: closeScaleAvailable ? "Close scale" : "Close point path" });

  if (!heldRows.length && !futureRows.length) return <AnalysisState tone="warning">The forecast chart payload is present but contains no valid held-out or future rows.</AnalysisState>;
  return <div className={styles.chartStack}>
    {heldRows.length ? <ChartFrame title="Held-out walk-forward evaluation" meta={`${heldUnit}. Each point is scored at its target timestamp from the reported origin and horizon; this is separate from the future forecast.`}>
      <ResponsiveContainer width="100%" height="100%" minHeight={250}>
        <ComposedChart data={heldRows} margin={{ top: 8, right: 12, bottom: 8, left: 10 }}>
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
          <XAxis dataKey="target_timestamp" minTickGap={32} tickFormatter={formatTick} tick={{ fontSize: 11 }} />
          <YAxis width={70} tickFormatter={formatTick} tick={{ fontSize: 11 }} />
          <Tooltip contentStyle={tooltipStyle} labelFormatter={(value, items) => {
            const row = record(items?.[0]?.payload);
            const origin = text(row?.origin_timestamp);
            const horizon = number(row?.horizon_bars);
            return `Target ${formatTick(value)} UTC${origin ? ` · origin ${formatTick(origin)} UTC` : ""}${horizon !== null ? ` · ${horizon} bars` : ""}`;
          }} />
          <Legend />
          <Area dataKey="interval" name="95% endpoint interval" stroke="var(--accent)" fill="var(--accent-soft)" connectNulls={false} isAnimationActive={false} />
          <Line dataKey="actual" name="Actual" stroke="var(--text-primary)" dot={false} isAnimationActive={false} />
          <Line dataKey="model" name="Model" stroke="var(--signal-cyan)" dot={false} isAnimationActive={false} />
          <Line dataKey="baseline" name={`Baseline (${text(heldRows[0]?.baseline_name) ?? "backend"})`} stroke="var(--signal-amber)" strokeDasharray="5 3" dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartFrame> : <AnalysisState tone="warning">No valid held-out evaluation chart rows were returned.</AnalysisState>}
    <DownsamplingDisclosure value={heldOut?.downsampling} />
    {futureRows.length ? <ChartFrame title="Future forecast from final fit" meta={`${futureUnit}; x-axis is completed-bar offset, not an invented timestamp. Future rows are not held-out evaluation.`} controls={<Chips label="Future value scale" value={futureScale} options={scaleOptions} onChange={setFutureScale} />}>
      <ResponsiveContainer width="100%" height="100%" minHeight={240}>
        <ComposedChart data={futureRows} margin={{ top: 8, right: 12, bottom: 8, left: 10 }}>
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
          <XAxis dataKey="bar_offset" type="number" allowDecimals={false} label={{ value: "Future completed-bar offset", position: "insideBottom", offset: -4 }} height={42} tick={{ fontSize: 11 }} />
          <YAxis width={70} tickFormatter={formatTick} tick={{ fontSize: 11 }} />
          <Tooltip contentStyle={tooltipStyle} labelFormatter={(value) => `Offset ${value}`} />
          <Legend />
          <Area dataKey="interval" name="95% interval" stroke="none" fill="var(--accent-soft)" connectNulls={false} isAnimationActive={false} />
          <Line dataKey="point" name="Forecast" stroke="var(--signal-cyan)" dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartFrame> : <AnalysisState tone="warning">No valid future-forecast chart rows were returned for the selected scale.</AnalysisState>}
    <DownsamplingDisclosure value={future?.downsampling} />
  </div>;
}

function ProbabilityCharts({ payload }: { payload: RecordValue }) {
  const probability = record(payload.probability_rows);
  const reliability = record(payload.reliability);
  const sourceRows = records(probability?.rows);
  const [selectedModel, setSelectedModel] = useState("logistic_regression");
  const [variant, setVariant] = useState("predicted");
  const probabilityRows = sourceRows.flatMap((row) => {
    const predicted = record(row[variant]);
    const timestamp = text(row.prediction_timestamp);
    const endpoint = text(row.label_endpoint);
    const modelValue = number(predicted?.[selectedModel]);
    const baseline = number(row.baseline);
    const observed = number(row.observed);
    if (!timestamp || !endpoint || modelValue === null || baseline === null || observed === null) return [];
    return [{ ...row, prediction_timestamp: timestamp, label_endpoint: endpoint, model_probability: modelValue, baseline, observed }];
  });
  const variants = [
    { value: "predicted", label: "Reported" },
    { value: "raw", label: "Raw" },
    { value: "calibrated", label: "Calibrated only" },
  ];
  const reliabilityVariant = variant === "calibrated" ? "calibrated_eligible_only" : variant;
  const reliabilityForVariant = records(reliability?.rows).flatMap((row) => {
    if (text(row.model) !== selectedModel || text(row.variant) !== reliabilityVariant) return [];
    const predicted = number(row.mean_probability);
    const observed = number(row.observed_prevalence);
    const count = number(row.count);
    return predicted !== null && observed !== null && count !== null && count > 0 ? [{ ...row, mean_probability: predicted, observed_prevalence: observed, count }] : [];
  });

  if (!sourceRows.length && !records(reliability?.rows).length) return <AnalysisState tone="warning">The probability chart payload is present but contains no probability or reliability rows.</AnalysisState>;
  const controls = <div className={styles.controlStack}><Chips label="Probability model" value={selectedModel} options={[{ value: "logistic_regression", label: "Logistic" }, { value: "hist_gradient_boosting", label: "HistGB" }]} onChange={setSelectedModel} /><Chips label="Probability variant" value={variant} options={variants} onChange={setVariant} /></div>;
  return <div className={styles.chartStack}>
    <div className={styles.toolbar}>{controls}</div>
    {probabilityRows.length ? <ChartFrame title="Common outer-test probabilities" meta={`${text(probability?.probability_unit) ?? "probability unit not reported"}; observed values use ${text(probability?.observed_unit) ?? "an unreported unit"}. Prediction and label endpoint remain distinct.`}>
      <ResponsiveContainer width="100%" height="100%" minHeight={250}>
        <ComposedChart data={probabilityRows} margin={{ top: 8, right: 12, bottom: 8, left: 10 }}>
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
          <XAxis dataKey="prediction_timestamp" minTickGap={32} tickFormatter={formatTick} tick={{ fontSize: 11 }} />
          <YAxis domain={[0, 1]} width={48} tickFormatter={formatTick} tick={{ fontSize: 11 }} />
          <Tooltip contentStyle={tooltipStyle} labelFormatter={(value, items) => {
            const endpoint = text(record(items?.[0]?.payload)?.label_endpoint);
            return `Prediction ${formatTick(value)} UTC${endpoint ? ` · label endpoint ${formatTick(endpoint)} UTC` : ""}`;
          }} />
          <Legend />
          <Line dataKey="model_probability" name={`${selectedModel.replace(/_/g, " ")} · ${variant}`} stroke="var(--signal-cyan)" dot={false} isAnimationActive={false} />
          <Line dataKey="baseline" name="Past-only frequency baseline" stroke="var(--signal-amber)" strokeDasharray="5 3" dot={false} isAnimationActive={false} />
          <Scatter dataKey="observed" name="Observed class" fill="var(--text-primary)" />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartFrame> : <AnalysisState tone="warning">No real common-test rows are available for this model and probability variant.</AnalysisState>}
    <DownsamplingDisclosure value={probability?.downsampling} />
    {reliabilityForVariant.length ? <ChartFrame title="Calibration reliability" meta={`Non-empty backend bins only; x is mean predicted probability and y is observed prevalence. Variant: ${reliabilityVariant.replace(/_/g, " ")}.`}>
      <ResponsiveContainer width="100%" height="100%" minHeight={240}>
        <ComposedChart data={reliabilityForVariant} margin={{ top: 8, right: 12, bottom: 18, left: 10 }}>
          <CartesianGrid stroke="var(--chart-grid)" />
          <XAxis dataKey="mean_probability" type="number" domain={[0, 1]} tickFormatter={formatTick} label={{ value: "Mean predicted probability", position: "insideBottom", offset: -10 }} height={48} tick={{ fontSize: 11 }} />
          <YAxis type="number" domain={[0, 1]} tickFormatter={formatTick} label={{ value: "Observed prevalence", angle: -90, position: "insideLeft" }} width={58} tick={{ fontSize: 11 }} />
          <Tooltip contentStyle={tooltipStyle} />
          <Line dataKey="observed_prevalence" name="Observed prevalence" stroke="var(--accent-strong)" dot={{ r: 4 }} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartFrame> : <AnalysisState tone="warning">No non-empty reliability bins are available for this model and probability variant.</AnalysisState>}
  </div>;
}

export default function ModelResultCharts({ chartPayload, expectedModel }: { chartPayload: unknown; expectedModel: ModelFamily }) {
  if (chartPayload === undefined || chartPayload === null) return <AnalysisState tone="warning">This completed result does not include a chart payload.</AnalysisState>;
  const payload = record(chartPayload);
  if (!payload) return <AnalysisState tone="warning">The chart payload is malformed and cannot be rendered.</AnalysisState>;
  if (payload.schema !== CHART_SCHEMA) return <AnalysisState tone="warning">Unsupported chart schema: {String(payload.schema ?? "missing")}.</AnalysisState>;
  if (payload.version !== CHART_VERSION) return <AnalysisState tone="warning">Unsupported chart payload version: {String(payload.version ?? "missing")}. This UI supports version {CHART_VERSION} only.</AnalysisState>;
  if (payload.model !== expectedModel) return <AnalysisState tone="warning">Chart model discriminator mismatch: expected {expectedModel}, received {String(payload.model ?? "missing")}.</AnalysisState>;

  if (expectedModel === "hmm") return <HmmCharts payload={payload} />;
  if (expectedModel === "outcome_probability") return <ProbabilityCharts payload={payload} />;
  if (["ar", "ma", "arma", "arima", "sarima"].includes(expectedModel)) return <ForecastCharts payload={payload} />;
  return <AnalysisState tone="warning">Charts are not supported for model {expectedModel}.</AnalysisState>;
}
