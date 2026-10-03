import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const readSource = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("Sessions reuses one authenticated comparison request for range-break results", async () => {
  const source = await readSource("../src/app/(modules)/sessions/sessions.tsx");

  assert.equal((source.match(/\/api\/v1\/ta\/sessions/g) ?? []).length, 1);
  assert.match(source, /credentials: "include"/);
  assert.match(source, /range_break_taxonomy/);
  assert.match(source, /Range-break \/ reversal taxonomy/);
});

test("Sessions renders frequencies, normalized excursions, completeness and per-day rows", async () => {
  const source = await readSource("../src/app/(modules)/sessions/sessions.tsx");

  assert.match(source, /Frequency/);
  assert.match(source, /average_upper_range_units/);
  assert.match(source, /average_lower_range_units/);
  assert.match(source, /missing_first_window_days/);
  assert.match(source, /unfinished_second_window_days/);
  assert.match(source, /Per-day drilldown/);
  assert.match(source, /first_window_bars/);
  assert.match(source, /second_window_bars/);
});

test("Sessions states strict breach, ambiguous same-bar order, and descriptive ex-post limits", async () => {
  const source = await readSource("../src/app/(modules)/sessions/sessions.tsx");

  assert.match(source, /definitions\.breach/);
  assert.match(source, /definitions\.both_side_order/);
  assert.match(source, /descriptive and ex-post/);
  assert.match(source, /not a live signal or backtest/);
});
