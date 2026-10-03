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

test("gauge labels and values stay inside a height that includes their title slot", async () => {
  const [gauge, stats] = await Promise.all([
    readSource("../src/lib/ui/charts/gaugeChart.tsx"),
    readSource("../src/lib/ui/genericStats/genericStats.tsx"),
  ]);

  assert.match(gauge, /const chartHeight = Math\.max\(190, size \+ 20\);/);
  assert.match(gauge, /const titleY = 24;/);
  assert.match(gauge, /minHeight: chartHeight,[\s\S]*?height: chartHeight/);
  assert.match(gauge, /aria-label=\{`\$\{title\}: \$\{normalized\.toFixed\(2\)\}`\}/);
  assert.match(gauge, /y=\{titleY\}[\s\S]*?dominantBaseline="middle"[\s\S]*?\{title\}/);
  assert.match(gauge, /y=\{cy \+ offsetY \+ 70\}[\s\S]*?\{normalized\.toFixed\(2\)\}/);
  assert.deepEqual(
    [...stats.matchAll(/chartTitle = "([^"]+)";/g)].map((match) => match[1]),
    ["Avg. RR", "Profit Factor", "Sterling Ratio", "Avg. Drawdown"],
  );
});

test("distribution stats use a compact two-column data-only card", async () => {
  const [component, styles, categories] = await Promise.all([
    readSource("../src/lib/ui/genericStats/genericStats.tsx"),
    readSource("../src/lib/ui/genericStats/genericStats.module.scss"),
    readSource("../src/lib/utils/const.utils.ts"),
  ]);

  assert.match(component, /isDistributionStats \? styles\.distributionCard : ""/);
  assert.match(component, /\{!isDistributionStats \? \([\s\S]*?className=\{`\$\{styles\.chartArea\}/);
  assert.match(component, /\) : null\}[\s\S]*?styles\.distributionStats/);
  assert.match(styles, /\.distributionCard\s*\{[\s\S]*?align-self:\s*start;[\s\S]*?height:\s*auto;/);
  const distributionStats = styles.match(/\.distributionStats\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
  assert.match(distributionStats, /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\);/);
  assert.doesNotMatch(styles, /\.distributionStats\s*\{[^}]*grid-template-columns:\s*(?:repeat\((?:3|5)|minmax)/s);
  assert.match(categories, /title:\s*"Distribution Stats",\s*keys:\s*\[\s*"Mean",\s*"Std",\s*"25%",\s*"Median",\s*"75%",?\s*\]/);
});
