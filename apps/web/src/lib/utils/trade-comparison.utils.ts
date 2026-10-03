export type ComparisonDimension = "setup" | "mistake" | "instrument" | "session" | "plan_adherence";

export type ComparisonIdentity = {
  pk: number;
  account_id: number;
  trade_id: string;
};

export type ComparisonMetrics = {
  net_pnl: string | number | null;
  expectancy: string | number | null;
  win_rate: string | number | null;
  trade_count: number;
  pnl_sample_size: number;
  sample_size_caveat: string | null;
};

export type ComparisonChange = {
  net_pnl: string | number | null;
  net_pnl_percent: string | number | null;
  expectancy: string | number | null;
  expectancy_percent: string | number | null;
  win_rate_percentage_points: string | number | null;
  trade_count: number;
  pnl_sample_size: number;
};

export type ComparisonGroup = {
  account_id: number;
  account: string;
  key: string;
  label: string;
  metrics: ComparisonMetrics;
  previous_metrics: ComparisonMetrics | null;
  change: ComparisonChange | null;
  members: ComparisonIdentity[];
};

export type TradeComparisonResponse = {
  dimension: ComparisonDimension;
  period: {
    start_date: string | null;
    end_date: string | null;
    previous_start_date: string | null;
    previous_end_date: string | null;
    timezone: string;
    session_definition: string;
  };
  money_partition: "account";
  money_note: string;
  memberships_non_additive: boolean;
  membership_note: string | null;
  account_ids: number[];
  groups: ComparisonGroup[];
};

export type ReviewSelection = {
  label: string;
  members: ComparisonIdentity[];
  user_id: number | null;
};

export const REVIEW_SELECTION_STORAGE_KEY = "ztrading:comparison-review-selection:v1";

function requireRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label} is invalid`);
  return value as Record<string, unknown>;
}

function nullableMetric(value: unknown, label: string): string | number | null {
  if (value == null || typeof value === "string" || (typeof value === "number" && Number.isFinite(value))) return value as string | number | null;
  throw new Error(`${label} is invalid`);
}

function parseMetrics(value: unknown): ComparisonMetrics {
  const data = requireRecord(value, "Comparison metrics");
  if (!Number.isInteger(data.trade_count) || !Number.isInteger(data.pnl_sample_size)) throw new Error("Comparison sample counts are invalid");
  return {
    net_pnl: nullableMetric(data.net_pnl, "Net P&L"),
    expectancy: nullableMetric(data.expectancy, "Expectancy"),
    win_rate: nullableMetric(data.win_rate, "Win rate"),
    trade_count: data.trade_count as number,
    pnl_sample_size: data.pnl_sample_size as number,
    sample_size_caveat: typeof data.sample_size_caveat === "string" ? data.sample_size_caveat : null,
  };
}

function parseIdentity(value: unknown): ComparisonIdentity {
  const data = requireRecord(value, "Trade identity");
  if (!Number.isInteger(data.pk) || !Number.isInteger(data.account_id) || typeof data.trade_id !== "string") throw new Error("Trade identity is invalid");
  return { pk: data.pk as number, account_id: data.account_id as number, trade_id: data.trade_id };
}

export function parseTradeComparison(value: unknown): TradeComparisonResponse {
  const data = requireRecord(value, "Trade comparison");
  const period = requireRecord(data.period, "Comparison period");
  if (!Array.isArray(data.groups) || !Array.isArray(data.account_ids)) throw new Error("Comparison groups are invalid");
  const groups = data.groups.map((raw): ComparisonGroup => {
    const group = requireRecord(raw, "Comparison group");
    if (!Number.isInteger(group.account_id) || typeof group.account !== "string" || typeof group.key !== "string" || typeof group.label !== "string" || !Array.isArray(group.members)) throw new Error("Comparison group is invalid");
    return {
      account_id: group.account_id as number,
      account: group.account,
      key: group.key,
      label: group.label,
      metrics: parseMetrics(group.metrics),
      previous_metrics: group.previous_metrics == null ? null : parseMetrics(group.previous_metrics),
      change: group.change == null ? null : group.change as ComparisonChange,
      members: group.members.map(parseIdentity),
    };
  });
  return {
    dimension: data.dimension as ComparisonDimension,
    period: {
      start_date: typeof period.start_date === "string" ? period.start_date : null,
      end_date: typeof period.end_date === "string" ? period.end_date : null,
      previous_start_date: typeof period.previous_start_date === "string" ? period.previous_start_date : null,
      previous_end_date: typeof period.previous_end_date === "string" ? period.previous_end_date : null,
      timezone: String(period.timezone ?? ""),
      session_definition: String(period.session_definition ?? ""),
    },
    money_partition: "account",
    money_note: String(data.money_note ?? ""),
    memberships_non_additive: Boolean(data.memberships_non_additive),
    membership_note: typeof data.membership_note === "string" ? data.membership_note : null,
    account_ids: data.account_ids.filter(Number.isInteger) as number[],
    groups,
  };
}

export function buildComparisonRequest(input: { dimension: ComparisonDimension; startDate: string; endDate: string; userId: number | null }) {
  const hasStart = Boolean(input.startDate);
  const hasEnd = Boolean(input.endDate);
  if (hasStart !== hasEnd) throw new Error("Choose both comparison dates or clear both.");
  if (hasStart && input.endDate < input.startDate) throw new Error("End date must not be before start date.");
  return {
    dimension: input.dimension,
    start_date: input.startDate || null,
    end_date: input.endDate || null,
    user_id: input.userId,
  };
}

export function storeReviewSelection(storage: Pick<Storage, "setItem">, selection: ReviewSelection) {
  if (!selection.members.length) throw new Error("The comparison group has no trades.");
  storage.setItem(REVIEW_SELECTION_STORAGE_KEY, JSON.stringify(selection));
}

export function readReviewSelection(storage: Pick<Storage, "getItem">): ReviewSelection | null {
  const raw = storage.getItem(REVIEW_SELECTION_STORAGE_KEY);
  if (!raw) return null;
  try {
    const data = requireRecord(JSON.parse(raw), "Review selection");
    if (typeof data.label !== "string" || !Array.isArray(data.members) || (data.user_id != null && !Number.isInteger(data.user_id))) return null;
    const members = data.members.map(parseIdentity);
    return members.length ? { label: data.label, members, user_id: data.user_id as number | null } : null;
  } catch {
    return null;
  }
}

export function formatComparisonNumber(value: string | number | null, suffix = "") {
  if (value == null) return "—";
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(number)}${suffix}`;
}
