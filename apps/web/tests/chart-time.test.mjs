import assert from "node:assert/strict";
import test from "node:test";

import {
  alignInstantToBar,
  buildOhlcQuery,
  buildTradePricePoints,
  formatChartTick,
  formatUnixSeconds,
  normalizeOhlcBars,
  parseApiInstant,
} from "../src/lib/utils/chart-time.utils.ts";

const ENTRY_ISO = "2026-02-24T10:03:14Z";
const ENTRY_SECONDS = Date.parse(ENTRY_ISO) / 1000;

test("trade timestamps preserve Z and offset instants in every process timezone", () => {
  const zulu = parseApiInstant(ENTRY_ISO, "entry_time");
  const offset = parseApiInstant("2026-02-24T11:03:14+01:00", "entry_time");

  assert.equal(zulu.unixSeconds, ENTRY_SECONDS);
  assert.equal(offset.unixSeconds, ENTRY_SECONDS);
  assert.equal(zulu.date.toISOString(), ENTRY_ISO.replace("Z", ".000Z"));
});

test("ambiguous naive and invalid trade timestamps are rejected", () => {
  assert.throws(
    () => parseApiInstant("2026-02-24T10:03:14", "entry_time"),
    /explicit offset/,
  );
  assert.throws(() => parseApiInstant("not-a-date", "entry_time"), /explicit offset/);
});

test("bars are validated, sorted, and deduplicated for lightweight-charts", () => {
  const bars = normalizeOhlcBars([
    { time: 30, open: 3, high: 4, low: 2, close: 3.5 },
    { time: 10, open: 1, high: 2, low: 0, close: 1.5 },
    { time: 30, open: 30, high: 40, low: 20, close: 35 },
    { time: 20, open: 2, high: 3, low: 1, close: 2.5 },
  ]);

  assert.deepEqual(bars.map((bar) => bar.time), [10, 20, 30]);
  assert.equal(bars[2].open, 30);
  assert.throws(
    () => normalizeOhlcBars([{ time: "", open: 1, high: 2, low: 0, close: 1 }]),
    /finite number/,
  );
  assert.throws(
    () => normalizeOhlcBars([{ time: ENTRY_SECONDS * 1000, open: 1, high: 2, low: 0, close: 1 }]),
    /Unix seconds/,
  );
});

test("trade overlays align to existing bars and retain exact entry and exit prices", () => {
  const bars = normalizeOhlcBars([
    { time: ENTRY_SECONDS - 194, open: 6900, high: 6905, low: 6898, close: 6902 },
    { time: ENTRY_SECONDS + 106, open: 6902, high: 6906, low: 6900, close: 6904 },
    { time: ENTRY_SECONDS + 15_106, open: 6910, high: 6915, low: 6908, close: 6912 },
  ]);
  const exitSeconds = ENTRY_SECONDS + 15_285;

  assert.equal(alignInstantToBar(ENTRY_SECONDS, bars, "5m"), ENTRY_SECONDS - 194);
  const points = buildTradePricePoints(
    ENTRY_SECONDS,
    exitSeconds,
    6901.03,
    6913.11,
    bars,
    "5m",
  );

  assert.deepEqual(points, {
    entry: { time: ENTRY_SECONDS - 194, value: 6901.03 },
    exit: { time: ENTRY_SECONDS + 15_106, value: 6913.11 },
  });
  assert.equal(alignInstantToBar(ENTRY_SECONDS + 1_000, bars, "5m"), null);
});

test("OHLC query uses exact Unix-second selection bounds", () => {
  const query = buildOhlcQuery("ES", ENTRY_SECONDS, ENTRY_SECONDS + 15_285, "5m");

  assert.equal(query.get("entry_time"), String(ENTRY_SECONDS));
  assert.equal(query.get("exit_time"), String(ENTRY_SECONDS + 15_285));
  assert.equal(query.get("timeframe"), "5m");
  assert.throws(
    () => buildOhlcQuery("ES", ENTRY_SECONDS, ENTRY_SECONDS - 1, "5m"),
    /before entry/,
  );
});

test("chart ticks preserve year, month, day, and intraday context", () => {
  const firstDay = Date.parse("2026-02-24T10:03:14Z") / 1000;
  const nextDay = Date.parse("2026-02-25T10:03:14Z") / 1000;

  assert.equal(formatChartTick(firstDay, 0, "en-GB"), "2026");
  assert.match(formatChartTick(firstDay, 1, "en-GB"), /Feb/);
  assert.notEqual(
    formatChartTick(firstDay, 2, "en-GB"),
    formatChartTick(nextDay, 2, "en-GB"),
  );
  assert.match(formatChartTick(firstDay, 3, "en-GB"), /^\d{2}:03$/);
  assert.match(formatChartTick(firstDay, 4, "en-GB"), /^\d{2}:03:14$/);
});

test("hourly and daily alignment uses existing bars, including same-bar trades", () => {
  const midnight = Date.parse("2026-02-24T00:00:00Z") / 1000;
  const bars = normalizeOhlcBars([
    { time: midnight, open: 1, high: 2, low: 0, close: 1.5 },
    { time: midnight + 86_400, open: 2, high: 3, low: 1, close: 2.5 },
  ]);

  assert.equal(alignInstantToBar(midnight + 3_599, bars, "1h"), midnight);
  assert.equal(alignInstantToBar(midnight + 86_399, bars, "1d"), midnight);
  assert.deepEqual(
    buildTradePricePoints(midnight + 60, midnight + 120, 10, 11, bars, "1d"),
    {
      entry: { time: midnight, value: 10 },
      exit: { time: midnight, value: 11 },
    },
  );
});

test("timezone formatting is display-only across DST and date boundaries", () => {
  const beforeSpringForward = Date.parse("2026-03-08T06:30:00Z") / 1000;
  const afterSpringForward = Date.parse("2026-03-08T07:30:00Z") / 1000;
  const options = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" };

  const before = formatUnixSeconds(beforeSpringForward, options, "America/New_York");
  const after = formatUnixSeconds(afterSpringForward, options, "America/New_York");
  assert.match(before, /01:30/);
  assert.match(after, /03:30/);

  const utcLate = Date.parse("2026-02-24T23:30:00Z") / 1000;
  const romeDay = formatUnixSeconds(
    utcLate,
    { year: "numeric", month: "2-digit", day: "2-digit" },
    "Europe/Rome",
  );
  assert.match(romeDay, /25/);
  assert.equal(parseApiInstant(ENTRY_ISO).unixSeconds, ENTRY_SECONDS);
});
