import assert from "node:assert/strict";
import test from "node:test";

import {
  collectTradeTags,
  DEFAULT_TRADE_REVIEW_FILTERS,
  filterAndOrderTrades,
  getTradeNavigation,
  materializeTradeReviewQueue,
  shouldBlockTradeNavigation,
} from "../src/lib/utils/trade-review.utils.ts";
import {
  buildPresetCollectionUrl,
  buildPresetCreateRequest,
  buildPresetItemUrl,
  buildPresetUpdateRequest,
  decodeTradeReviewFilters,
  encodeTradeReviewFilters,
  normalizePresetName,
  removePreset,
  replacePreset,
} from "../src/lib/utils/trade-filter-presets.utils.ts";

const trades = [
  { pk: 1, id: "alpha", account: "Main", market: "CME", ticker: "NQ", symbol: "NQZ6", name: "Nasdaq", entryUnix: 100, netPnl: 20, setupTags: ["Breakout"], mistakeTags: [], reviewed: true },
  { pk: 2, id: "beta", account: "Eval", market: "CME", ticker: "ES", symbol: "ESZ6", name: "S&P", entryUnix: 300, netPnl: -5, setupTags: ["Pullback"], mistakeTags: ["Late entry"], reviewed: false },
  { pk: 3, id: "gamma", account: "Main", market: "COMEX", ticker: "GC", symbol: "GCZ6", name: "Gold", entryUnix: 200, netPnl: 50, setupTags: ["breakout"], mistakeTags: ["Oversized"], reviewed: false },
];

test("filters combine search, tags, and review status without mutating the source", () => {
  const source = [...trades];
  const result = filterAndOrderTrades(trades, { ...DEFAULT_TRADE_REVIEW_FILTERS, search: "main", setup: "BREAKOUT", reviewed: "unreviewed" });
  assert.deepEqual(result.map((trade) => trade.pk), [3]);
  assert.deepEqual(trades, source);
});

test("orders exact filtered results deterministically", () => {
  assert.deepEqual(filterAndOrderTrades(trades, { ...DEFAULT_TRADE_REVIEW_FILTERS, order: "newest" }).map((trade) => trade.pk), [2, 3, 1]);
  assert.deepEqual(filterAndOrderTrades(trades, { ...DEFAULT_TRADE_REVIEW_FILTERS, order: "oldest" }).map((trade) => trade.pk), [1, 3, 2]);
  assert.deepEqual(filterAndOrderTrades(trades, { ...DEFAULT_TRADE_REVIEW_FILTERS, order: "pnl_high" }).map((trade) => trade.pk), [3, 1, 2]);
  assert.deepEqual(filterAndOrderTrades(trades, { ...DEFAULT_TRADE_REVIEW_FILTERS, order: "pnl_low" }).map((trade) => trade.pk), [2, 1, 3]);
});

test("navigation follows the currently filtered and ordered list", () => {
  const ordered = filterAndOrderTrades(trades, { ...DEFAULT_TRADE_REVIEW_FILTERS, reviewed: "unreviewed", order: "oldest" });
  const navigation = getTradeNavigation(ordered, 3);
  assert.equal(navigation.position, 1);
  assert.equal(navigation.total, 2);
  assert.equal(navigation.previous, null);
  assert.equal(navigation.next?.pk, 2);
});

test("review queue retains its opening order after a reviewed filter changes", () => {
  const opened = filterAndOrderTrades(trades, { ...DEFAULT_TRADE_REVIEW_FILTERS, reviewed: "unreviewed" });
  const updated = trades.map((trade) => trade.pk === 3 ? { ...trade, reviewed: true } : trade);
  const queue = materializeTradeReviewQueue(updated, opened.map((trade) => trade.pk));
  assert.deepEqual(queue.map((trade) => trade.pk), [2, 3]);
  assert.equal(getTradeNavigation(queue, 3).previous?.pk, 2);
});

test("unsaved navigation blocks only when discard is rejected", () => {
  assert.equal(shouldBlockTradeNavigation(false, () => false), false);
  assert.equal(shouldBlockTradeNavigation(true, () => false), true);
  assert.equal(shouldBlockTradeNavigation(true, () => true), false);
});

test("tag options are case-insensitive, unique, and sorted", () => {
  assert.deepEqual(collectTradeTags(trades, "setupTags"), ["Breakout", "Pullback"]);
  assert.deepEqual(collectTradeTags(trades, "mistakeTags"), ["Late entry", "Oversized"]);
});

test("preset contract matches the server-owned scope and normalized config", () => {
  assert.equal(buildPresetCollectionUrl("https://api.example.test/"), "https://api.example.test/api/v1/trades/filter-presets");
  assert.equal(buildPresetItemUrl("https://api.example.test/", "preset/id"), "https://api.example.test/api/v1/trades/filter-presets/preset%2Fid");
  assert.equal(normalizePresetName("  Morning   review "), "Morning review");
  const filters = { ...DEFAULT_TRADE_REVIEW_FILTERS, setup: "Breakout" };
  const config = encodeTradeReviewFilters(filters);
  const request = buildPresetCreateRequest(" Morning  review ", filters);
  assert.deepEqual(request, { name: "Morning review", config });
  assert.deepEqual(decodeTradeReviewFilters(config), filters);
  filters.setup = "changed later";
  assert.deepEqual(request.config.setup_tags, ["Breakout"]);
  assert.deepEqual(buildPresetUpdateRequest({ name: " Renamed ", config: request.config }), { name: "Renamed", config: request.config });
  assert.throws(() => buildPresetCreateRequest("  ", DEFAULT_TRADE_REVIEW_FILTERS), /required/);
});

test("preset lifecycle replaces, inserts, sorts, and deletes by server id", () => {
  const first = { id: "one", name: "Zeta", config: encodeTradeReviewFilters(DEFAULT_TRADE_REVIEW_FILTERS), created_at: "a", updated_at: "a" };
  const second = { ...first, id: "two", name: "Alpha" };
  const renamed = { ...first, name: "Beta", updated_at: "b" };
  assert.deepEqual(replacePreset([first], second).map((preset) => preset.id), ["two", "one"]);
  assert.deepEqual(replacePreset([first, second], renamed).map((preset) => preset.name), ["Alpha", "Beta"]);
  assert.deepEqual(removePreset([first, second], "one").map((preset) => preset.id), ["two"]);
});
