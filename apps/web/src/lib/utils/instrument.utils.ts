function buildScopedEntityHref(
  basePath: string,
  identifier: string,
  userId?: number | null,
): string {
  const path = `${basePath}/${encodeURIComponent(identifier)}`;
  if (userId == null) {
    return path;
  }

  const params = new URLSearchParams({ user_id: String(userId) });
  return `${path}?${params.toString()}`;
}

export function buildInstrumentHref(
  identifier: string,
  userId?: number | null,
): string {
  return buildScopedEntityHref("/instruments", identifier, userId);
}

export function buildMarketHref(
  identifier: string,
  userId?: number | null,
): string {
  return buildScopedEntityHref("/markets", identifier, userId);
}

export function buildAccountHref(
  identifier: string,
  userId?: number | null,
): string {
  return buildScopedEntityHref("/accounts", identifier, userId);
}
