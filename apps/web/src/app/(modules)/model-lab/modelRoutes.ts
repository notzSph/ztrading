import { isForecastFamily, type ForecastFamily, type ModelFamily } from "./modelLabContract";

export type ModelLabScope = "hmm" | "ar-family" | "prediction";
export type ModelSearchParams = Record<string, string | string[] | undefined>;
export type InitialModelScope = {
  symbol?: string;
  timeframe?: string;
  startDate?: string;
  endDate?: string;
  asOf?: string;
  marketCalendar?: "unknown" | "24/7" | "XNYS" | "CMES";
};

export const AR_FAMILIES: ReadonlyArray<{ id: ForecastFamily; label: string }> = [
  { id: "ar", label: "AR" },
  { id: "ma", label: "MA" },
  { id: "arma", label: "ARMA" },
  { id: "arima", label: "ARIMA" },
  { id: "sarima", label: "SARIMA" },
];

const MODEL_FAMILY_IDS = new Set<ModelFamily>([
  "hmm",
  "outcome_probability",
  ...AR_FAMILIES.map(({ id }) => id),
]);
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const SYMBOL_PATTERN = /^[A-Za-z0-9._:/-]{1,64}$/;
const TIMEFRAME_PATTERN = /^[1-9][0-9]{0,5}[smhdw]$/;
const MARKET_CALENDARS = new Set<InitialModelScope["marketCalendar"]>(["unknown", "24/7", "XNYS", "CMES"]);

function first(value: string | string[] | undefined) {
  return typeof value === "string" ? value : undefined;
}

function validDate(value: string | undefined) {
  if (!value || !DATE_PATTERN.test(value)) return undefined;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? value : undefined;
}

export function requestedModelFamily(params: ModelSearchParams): ModelFamily | null {
  for (const requested of [first(params.family), first(params.model)]) {
    if (requested && MODEL_FAMILY_IDS.has(requested as ModelFamily)) return requested as ModelFamily;
  }
  return null;
}

export function extractInitialModelScope(params: ModelSearchParams): InitialModelScope {
  const symbol = first(params.symbol);
  const timeframe = first(params.timeframe);
  const startDate = first(params.start) ?? first(params.start_date);
  const endDate = first(params.end) ?? first(params.end_date);
  const asOf = first(params.as_of) ?? first(params.asOf);
  const marketCalendar = first(params.market_calendar);

  return {
    symbol: symbol && SYMBOL_PATTERN.test(symbol) ? symbol : undefined,
    timeframe: timeframe && TIMEFRAME_PATTERN.test(timeframe) ? timeframe : undefined,
    startDate: validDate(startDate),
    endDate: validDate(endDate),
    asOf: validDate(asOf),
    marketCalendar: MARKET_CALENDARS.has(marketCalendar as InitialModelScope["marketCalendar"])
      ? marketCalendar as InitialModelScope["marketCalendar"]
      : undefined,
  };
}

function appendScopeQuery(search: URLSearchParams, scope: InitialModelScope) {
  if (scope.symbol) search.set("symbol", scope.symbol);
  if (scope.timeframe) search.set("timeframe", scope.timeframe);
  if (scope.startDate) search.set("start", scope.startDate);
  if (scope.endDate) search.set("end", scope.endDate);
  if (scope.asOf) search.set("as_of", scope.asOf);
  if (scope.marketCalendar) search.set("market_calendar", scope.marketCalendar);
}

export function dedicatedModelHref(params: ModelSearchParams, fallback: ModelFamily | null = "arima") {
  const family = requestedModelFamily(params) ?? fallback;
  if (!family) return "/models";

  const search = new URLSearchParams();
  appendScopeQuery(search, extractInitialModelScope(params));

  let pathname: string;
  if (family === "hmm") pathname = "/models/hmm";
  else if (family === "outcome_probability") pathname = "/models/prediction";
  else {
    pathname = "/models/ar-family";
    search.set("family", isForecastFamily(family) ? family : "arima");
  }

  const query = search.toString();
  return query ? `${pathname}?${query}` : pathname;
}
