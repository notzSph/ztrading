import type { TradeReviewFilters } from "./trade-review.utils";

export type TradeFilterPreset = {
  id: string;
  name: string;
  config: TradeFilterConfig;
  created_at: string;
  updated_at: string;
};

export type TradeFilterConfig = {
  search: string | null;
  setup_tags: string[];
  mistake_tags: string[];
  reviewed: boolean | null;
  ordering: "entry_time_desc" | "entry_time_asc" | "net_pnl_desc" | "net_pnl_asc";
};

export type TradeFilterPresetCreate = {
  name: string;
  config: TradeFilterConfig;
};

export type TradeFilterPresetUpdate = Partial<Pick<TradeFilterPresetCreate, "name" | "config">>;

export function normalizePresetName(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

export function buildPresetCollectionUrl(apiBase: string) {
  return `${apiBase.replace(/\/+$/, "")}/api/v1/trades/filter-presets`;
}

export function buildPresetItemUrl(apiBase: string, id: string) {
  return `${buildPresetCollectionUrl(apiBase)}/${encodeURIComponent(id)}`;
}

export function encodeTradeReviewFilters(filters: TradeReviewFilters): TradeFilterConfig {
  const ordering: TradeFilterConfig["ordering"] = {
    newest: "entry_time_desc",
    oldest: "entry_time_asc",
    pnl_high: "net_pnl_desc",
    pnl_low: "net_pnl_asc",
  }[filters.order] as TradeFilterConfig["ordering"];
  return {
    search: filters.search.trim() || null,
    setup_tags: filters.setup ? [filters.setup] : [],
    mistake_tags: filters.mistake ? [filters.mistake] : [],
    reviewed: filters.reviewed === "all" ? null : filters.reviewed === "reviewed",
    ordering,
  };
}

export function decodeTradeReviewFilters(config: TradeFilterConfig): TradeReviewFilters {
  const order: TradeReviewFilters["order"] = {
    entry_time_desc: "newest",
    entry_time_asc: "oldest",
    net_pnl_desc: "pnl_high",
    net_pnl_asc: "pnl_low",
  }[config.ordering] as TradeReviewFilters["order"];
  return {
    search: config.search ?? "",
    setup: config.setup_tags[0] ?? "",
    mistake: config.mistake_tags[0] ?? "",
    reviewed: config.reviewed == null ? "all" : config.reviewed ? "reviewed" : "unreviewed",
    order,
  };
}

export function buildPresetCreateRequest(
  name: string,
  filters: TradeReviewFilters,
): TradeFilterPresetCreate {
  const normalizedName = normalizePresetName(name);
  if (!normalizedName) throw new Error("Preset name is required.");
  return { name: normalizedName, config: encodeTradeReviewFilters(filters) };
}

export function buildPresetUpdateRequest(input: TradeFilterPresetUpdate): TradeFilterPresetUpdate {
  const request: TradeFilterPresetUpdate = {};
  if (input.name !== undefined) {
    const name = normalizePresetName(input.name);
    if (!name) throw new Error("Preset name is required.");
    request.name = name;
  }
  if (input.config !== undefined) request.config = { ...input.config };
  return request;
}

export function replacePreset(
  presets: TradeFilterPreset[],
  updated: TradeFilterPreset,
): TradeFilterPreset[] {
  const exists = presets.some((preset) => preset.id === updated.id);
  const next = exists
    ? presets.map((preset) => preset.id === updated.id ? updated : preset)
    : [...presets, updated];
  return next.sort((left, right) => left.name.localeCompare(right.name));
}

export function removePreset(presets: TradeFilterPreset[], id: string) {
  return presets.filter((preset) => preset.id !== id);
}
