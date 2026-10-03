import type { TradeReviewFilters } from "./trade-review.utils";

export type TradeFilterPreset = {
  id: number;
  name: string;
  scope_key?: string | null;
  filters: TradeReviewFilters;
  created_at: string;
  updated_at: string;
};

export type TradeFilterPresetCreate = {
  name: string;
  scope_key?: string | null;
  filters: TradeReviewFilters;
};

export type TradeFilterPresetUpdate = Partial<Pick<TradeFilterPresetCreate, "name" | "filters">>;

export function normalizePresetName(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

export function buildPresetCollectionUrl(apiBase: string, scopeKey?: string | null) {
  const url = new URL(`${apiBase.replace(/\/+$/, "")}/api/v1/trade-filter-presets`);
  if (scopeKey) url.searchParams.set("scope_key", scopeKey);
  return url.toString();
}

export function buildPresetCreateRequest(
  name: string,
  scopeKey: string | null,
  filters: TradeReviewFilters,
): TradeFilterPresetCreate {
  const normalizedName = normalizePresetName(name);
  if (!normalizedName) throw new Error("Preset name is required.");
  return { name: normalizedName, scope_key: scopeKey, filters: { ...filters } };
}

export function buildPresetUpdateRequest(input: TradeFilterPresetUpdate): TradeFilterPresetUpdate {
  const request: TradeFilterPresetUpdate = {};
  if (input.name !== undefined) {
    const name = normalizePresetName(input.name);
    if (!name) throw new Error("Preset name is required.");
    request.name = name;
  }
  if (input.filters !== undefined) request.filters = { ...input.filters };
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

export function removePreset(presets: TradeFilterPreset[], id: number) {
  return presets.filter((preset) => preset.id !== id);
}
