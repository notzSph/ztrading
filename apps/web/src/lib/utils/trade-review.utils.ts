export type ReviewedFilter = "all" | "reviewed" | "unreviewed";
export type TradeOrder = "newest" | "oldest" | "pnl_high" | "pnl_low";

export type TradeReviewFilters = {
  search: string;
  setup: string;
  mistake: string;
  reviewed: ReviewedFilter;
  order: TradeOrder;
};

export const DEFAULT_TRADE_REVIEW_FILTERS: TradeReviewFilters = {
  search: "",
  setup: "",
  mistake: "",
  reviewed: "all",
  order: "newest",
};

export type FilterableTrade = {
  pk: number;
  id: string | number;
  account: string;
  market?: string | null;
  ticker: string;
  symbol?: string | null;
  name?: string | null;
  entryUnix: number;
  netPnl: number;
  setupTags: string[];
  mistakeTags: string[];
  reviewed: boolean;
};

const normalized = (value: string) => value.trim().toLocaleLowerCase();

export function collectTradeTags<T extends Pick<FilterableTrade, "setupTags" | "mistakeTags">>(
  trades: T[],
  field: "setupTags" | "mistakeTags",
): string[] {
  const values = new Map<string, string>();
  for (const trade of trades) {
    for (const tag of trade[field]) {
      const key = normalized(tag);
      if (key && !values.has(key)) values.set(key, tag.trim());
    }
  }
  return [...values.values()].sort((left, right) => left.localeCompare(right));
}

export function filterAndOrderTrades<T extends FilterableTrade>(
  trades: T[],
  filters: TradeReviewFilters,
): T[] {
  const query = normalized(filters.search);
  const setup = normalized(filters.setup);
  const mistake = normalized(filters.mistake);
  const filtered = trades.filter((trade) => {
    const haystack = [trade.id, trade.ticker, trade.symbol, trade.name, trade.market, trade.account]
      .filter((value) => value != null)
      .join(" ")
      .toLocaleLowerCase();
    return (!query || haystack.includes(query))
      && (!setup || trade.setupTags.some((tag) => normalized(tag) === setup))
      && (!mistake || trade.mistakeTags.some((tag) => normalized(tag) === mistake))
      && (filters.reviewed === "all" || trade.reviewed === (filters.reviewed === "reviewed"));
  });

  return [...filtered].sort((left, right) => {
    if (filters.order === "oldest") return left.entryUnix - right.entryUnix || left.pk - right.pk;
    if (filters.order === "pnl_high") return right.netPnl - left.netPnl || right.entryUnix - left.entryUnix;
    if (filters.order === "pnl_low") return left.netPnl - right.netPnl || right.entryUnix - left.entryUnix;
    return right.entryUnix - left.entryUnix || right.pk - left.pk;
  });
}

export function getTradeNavigation<T extends { pk: number }>(trades: T[], selectedPk: number) {
  const index = trades.findIndex((trade) => trade.pk === selectedPk);
  return {
    index,
    position: index < 0 ? 0 : index + 1,
    total: trades.length,
    previous: index > 0 ? trades[index - 1] : null,
    next: index >= 0 && index < trades.length - 1 ? trades[index + 1] : null,
  };
}

export function materializeTradeReviewQueue<T extends { pk: number }>(trades: T[], orderedPks: number[]) {
  const byPk = new Map(trades.map((trade) => [trade.pk, trade]));
  return orderedPks.map((pk) => byPk.get(pk)).filter((trade): trade is T => Boolean(trade));
}

export function shouldBlockTradeNavigation(isDirty: boolean, confirmDiscard: () => boolean) {
  return isDirty && !confirmDiscard();
}

export function equalTradeReviewFilters(left: TradeReviewFilters, right: TradeReviewFilters) {
  return left.search === right.search
    && left.setup === right.setup
    && left.mistake === right.mistake
    && left.reviewed === right.reviewed
    && left.order === right.order;
}
