import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const readSource = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("profitability grouping remains stateful in the chart header", async () => {
  const [component, performance] = await Promise.all([
    readSource("../src/lib/ui/genericCalendar/genericCalendar.tsx"),
    readSource("../src/app/(modules)/performance/performance.tsx"),
  ]);

  assert.match(component, /<h2>Profitability<\/h2>[\s\S]*?<select[\s\S]*?className=\{styles\.timingChip\}/);
  assert.match(component, /aria-label="Group profitability by"/);
  assert.match(component, /value=\{timingDimension\}/);
  assert.match(component, /setTimingDimension\(event\.target\.value as TimingDimension\)/);
  assert.deepEqual(
    [...component.matchAll(/<option value="([^"]+)">By ([^<]+)<\/option>/g)].map((match) => match.slice(1)),
    [
      ["hour", "Hour"],
      ["dayofweek", "Weekday"],
      ["month", "Month"],
      ["duration_bucket", "Trade Duration"],
    ],
  );
  assert.match(component, /<GenericBarChart[\s\S]*?data=\{timingView\.data\}[\s\S]*?onBarClick=\{openDrilldown\}/);
  assert.doesNotMatch(component, /styles\.timingToolbar/);
  assert.doesNotMatch(component, /Timing Analysis/);
  assert.match(component, /if \(!showTiming\) \{[\s\S]*?return;/);
  assert.match(performance, /categories\.some\(\(\{ title \}\) => title === "Returns Metrics"\)/);
  assert.match(performance, /density="compact"\s*content="timing"/);
  assert.match(performance, /density="compact"\s*content="calendar"/);
  assert.equal((performance.match(/content="timing"/g) ?? []).length, 1);
});

test("compact calendar shares width and performance metrics remain two-column", async () => {
  const [calendarStyles, statsStyles, performanceStyles, categories] = await Promise.all([
    readSource("../src/lib/ui/genericCalendar/genericCalendar.module.scss"),
    readSource("../src/lib/ui/genericStats/genericStats.module.scss"),
    readSource("../src/app/(modules)/performance/performance.module.scss"),
    readSource("../src/lib/utils/const.utils.ts"),
  ]);

  assert.match(calendarStyles, /\.compact \.calendarOverview\s*\{\s*grid-template-columns:\s*minmax\(22rem, 2fr\) minmax\(0, 3fr\);/);
  const performanceStats = statsStyles.match(/\.performanceStats\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
  assert.match(performanceStats, /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\);/);
  assert.doesNotMatch(performanceStats, /border-top/);
  assert.doesNotMatch(statsStyles, /\.pnlOverviewCard \.performanceOverviewStats/);
  assert.doesNotMatch(statsStyles, /\.drawdownOverviewCard \.performanceOverviewStats/);
  assert.match(performanceStyles, /\.overviewCards\s*\{\s*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\);/);
  assert.match(categories, /title:\s*"Trades Overview",\s*keys:\s*\["Won Trades", "Lost Trades", "Total Trades", "Win Rate \(%\)"\]/);
  assert.match(categories, /title:\s*"P&L Stats",\s*keys:\s*\["Gross PnL", "Fees", "Swap", "Net PnL"\]/);
  assert.match(categories, /title:\s*"Drawdown Stats",\s*keys:\s*\["Max Drawdown", "Average Drawdown", "Drawdown Duration"\]/);
});
