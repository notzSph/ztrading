import assert from "node:assert/strict";
import test from "node:test";

import { buildOhlcQuery } from "../src/lib/utils/chart-time.utils.ts";
import {
  MICRO_FUTURES_UNDERLYINGS,
  resolveInstrumentIdentity,
} from "../src/lib/utils/instrument-symbol.utils.ts";

const variants = {
  MES: ["MESH2026", "mesh26", "/MESH6", "CME_MINI:MESZ2027", "MES1!", "MESH2026.CME"],
  MNQ: ["MNQH2026", "mnqz26", "/MNQM6", "CME_MINI:MNQU2027", "MNQ1!", "MNQH2026.CME"],
  M2K: ["M2KH2026", "m2kz26", "/M2KM6", "CME_MINI:M2KU2027", "M2K1!", "M2KH2026.CME"],
  MYM: ["MYMH2026", "mymz26", "/MYMM6", "CBOT_MINI:MYMU2027", "MYM1!", "MYMH2026.CBOT"],
};

test("MESH2026 resolves to the ES logo and chart feed", () => {
  assert.deepEqual(resolveInstrumentIdentity("MESH2026"), {
    chartSymbol: "ES",
    logoSymbol: "ES",
  });
});

test("every supported micro root accepts contract and continuous variants", () => {
  assert.deepEqual(MICRO_FUTURES_UNDERLYINGS, {
    M2K: "RTY",
    MES: "ES",
    MNQ: "NQ",
    MYM: "YM",
  });

  for (const [root, symbols] of Object.entries(variants)) {
    const expected = MICRO_FUTURES_UNDERLYINGS[root];
    for (const symbol of symbols) {
      const identity = resolveInstrumentIdentity(`  ${symbol}  `);
      assert.equal(identity.chartSymbol, expected, symbol);
      assert.equal(identity.logoSymbol, expected, symbol);
    }
  }
});

test("normal minis and unknown or malformed tickers are not mangled", () => {
  for (const symbol of ["ESH2026", "NQ1!", "MSFT", "MCLH2026", "MESH026", "MESA2026"])
    assert.deepEqual(resolveInstrumentIdentity(symbol), {
      chartSymbol: symbol,
      logoSymbol: symbol,
    });
});

test("chart request target equals the logo target without mutating trade finance fields", () => {
  const trade = Object.freeze({
    ticker: "MESH2026",
    symbol: "MES",
    quantity: 3,
    tickSize: 0.25,
    tickValue: 1.25,
    multiplier: 5,
    fees: 6.42,
    grossPnl: 187.5,
    netPnl: 181.08,
    entryUnix: 1_768_000_000,
    exitUnix: 1_768_000_300,
  });
  const before = { ...trade };
  const identity = resolveInstrumentIdentity(trade.ticker);
  const query = buildOhlcQuery(identity.chartSymbol, trade.entryUnix, trade.exitUnix, "5m");

  assert.equal(query.get("symbol"), identity.logoSymbol);
  assert.equal(query.get("symbol"), "ES");
  assert.deepEqual(trade, before);
  assert.equal(trade.ticker, "MESH2026");
  assert.equal(trade.quantity, 3);
  assert.equal(trade.tickSize, 0.25);
  assert.equal(trade.tickValue, 1.25);
  assert.equal(trade.multiplier, 5);
  assert.equal(trade.fees, 6.42);
  assert.equal(trade.grossPnl, 187.5);
  assert.equal(trade.netPnl, 181.08);
  assert.equal(trade.entryUnix, 1_768_000_000);
  assert.equal(trade.exitUnix, 1_768_000_300);
});
