import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  cumulativeNetPnlByPk,
  decimalToFiniteNumber,
} from "../src/lib/utils/trade-ledger.utils.ts";
import {
  DEFAULT_TRADE_REVIEW_FILTERS,
  filterAndOrderTrades,
} from "../src/lib/utils/trade-review.utils.ts";

const fixture = JSON.parse(readFileSync(new URL("../../api/tests/fixtures/trade_ledger_semantics.json", import.meta.url), "utf8"));
const rows = fixture.rows.map((row) => ({
  ...row,
  entryUnix: Date.parse(row.entry_time) / 1000,
  exitUnix: Date.parse(row.exit_time) / 1000,
  netPnl: row.net_pnl,
}));

test("cumulative net P&L uses exact numeric/string normalization and deterministic chronology", () => {
  const cumulative = cumulativeNetPnlByPk([...rows, rows[0]]);
  const chronological = [...rows].sort((left, right) =>
    left.exitUnix - right.exitUnix || left.entryUnix - right.entryUnix || left.pk - right.pk,
  );
  assert.deepEqual(chronological.map((row) => row.id), fixture.chronological_ids);
  assert.deepEqual(chronological.map((row) => cumulative.get(row.pk)?.exact), fixture.cumulative_pnl);
  assert.equal(cumulative.get(40)?.exact, "7.005");
  assert.equal(decimalToFiniteNumber("1234567890.123456", "value"), 1234567890.123456);
  assert.throws(() => decimalToFiniteNumber("NaN", "value"), /decimal number/);
});

test("display filtering, P&L sorting, and paging never rebase cumulative values", () => {
  const cumulative = cumulativeNetPnlByPk(rows);
  const trades = rows.map((row) => ({
    ...row,
    market: "CME",
    ticker: row.id,
    symbol: row.id,
    name: row.id,
    setupTags: [],
    mistakeTags: [],
    reviewed: false,
    netPnl: decimalToFiniteNumber(row.net_pnl, "net_pnl"),
    cumulativePnl: cumulative.get(row.pk)?.numeric,
  }));
  const filtered = trades.filter((trade) => trade.account === "Main");
  assert.deepEqual(
    [...filtered].sort((left, right) => left.exitUnix - right.exitUnix).map((trade) => trade.id),
    fixture.filtered_main_ids,
  );
  assert.equal(filtered.find((trade) => trade.id === "late-tie")?.cumulativePnl, 7);

  const newestPage = filterAndOrderTrades(filtered, DEFAULT_TRADE_REVIEW_FILTERS).slice(0, 2);
  assert.deepEqual(newestPage.map((trade) => trade.id), fixture.newest_page_ids);
  assert.deepEqual(newestPage.map((trade) => trade.cumulativePnl), [7.005, 7]);

  const pnlSorted = filterAndOrderTrades(filtered, { ...DEFAULT_TRADE_REVIEW_FILTERS, order: "pnl_low" });
  assert.deepEqual(pnlSorted.map((trade) => trade.cumulativePnl), [7.005, 1.1, 7]);
  const independentlyNet = rows.reduce((sum, row) => sum + Number(row.gross_pnl) - Number(row.fees), 0);
  assert.ok(Math.abs(independentlyNet - 7.005) < 1e-12);
  assert.equal(cumulative.get(40)?.numeric, 7.005, "net_pnl is authoritative; fees are not subtracted twice");
});
