import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const readSource = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("profitability grouping remains stateful and shares the overview with the calendar", async () => {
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
  assert.match(performance, /density="compact"\s*content="all"/);
  assert.equal((performance.match(/<DailyCalendar/g) ?? []).length, 1);
  assert.doesNotMatch(performance, /content="timing"/);
  assert.doesNotMatch(performance, /content="calendar"/);
});

test("compact calendar uses the wide column and performance metrics remain two-column", async () => {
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
  assert.match(categories, /title:\s*"Returns",\s*keys:\s*\["Avg Win", "Max Win", "Avg Loss", "Max Loss"\]/);
  assert.match(categories, /title:\s*"Drawdown Stats",\s*keys:\s*\["Max Drawdown", "Average Drawdown", "Drawdown Duration", "Ulcer Index"\]/);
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

test("Returns restores a chart slot while distribution stats remain compact data-only", async () => {
  const [component, styles, categories, distributions, drawdown] = await Promise.all([
    readSource("../src/lib/ui/genericStats/genericStats.tsx"),
    readSource("../src/lib/ui/genericStats/genericStats.module.scss"),
    readSource("../src/lib/utils/const.utils.ts"),
    readSource("../../api/app/libs/performance/distributions.py"),
    readSource("../../api/app/libs/performance/drawdown.py"),
  ]);

  assert.match(component, /const isDataOnly = isDistributionStats;/);
  assert.match(component, /isDistributionStats \? styles\.dataOnlyCard : ""/);
  assert.match(component, /\{!isDataOnly \? \([\s\S]*?className=\{`\$\{styles\.chartArea\}/);
  assert.match(component, /isReturnsStats \? \([\s\S]*?Per-trade P&amp;L[\s\S]*?tradePnlData\?\.length/);
  assert.match(component, /\) : null\}[\s\S]*?styles\.distributionStats/);
  assert.match(styles, /\.dataOnlyCard\s*\{[\s\S]*?align-self:\s*start;[\s\S]*?height:\s*auto;/);
  const distributionStats = styles.match(/\.distributionStats\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
  assert.match(distributionStats, /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\);/);
  assert.doesNotMatch(styles, /\.distributionStats\s*\{[^}]*grid-template-columns:\s*(?:repeat\((?:3|5)|minmax)/s);
  assert.match(categories, /title:\s*"Distribution Stats",\s*keys:\s*\["Mean", "Std", "Median", "skewness"\]/);
  assert.match(categories, /skewness:\s*"Skewness"/);
  assert.doesNotMatch(categories, /keys:\s*\[[^\]]*"25%"/);
  assert.doesNotMatch(categories, /keys:\s*\[[^\]]*"75%"/);
  assert.match(distributions, /"skewness":\s*round\(get_skewness\(_returns\),2\)/);
  assert.match(drawdown, /"Ulcer Index":\s*float\(round\(get_ulcer_index\(_drawdowns\), 2\)\)/);
});

test("overview keeps the requested calendar composition and metric order", async () => {
  const [calendar, calendarStyles, performance, categories] = await Promise.all([
    readSource("../src/lib/ui/genericCalendar/genericCalendar.tsx"),
    readSource("../src/lib/ui/genericCalendar/genericCalendar.module.scss"),
    readSource("../src/app/(modules)/performance/performance.tsx"),
    readSource("../src/lib/utils/const.utils.ts"),
  ]);

  assert.match(calendar, /\{isCompact \? null : <span className=\{styles\.sectionLabel\}>Calendar<\/span>\}/);
  assert.match(calendar, /id=\{showCalendar \? "daily-calendar" : "profitability"\}/);
  assert.match(calendarStyles, /\.compact \.calendarOverview\s*\{[\s\S]*?row-gap:\s*var\.\$mediumMargin;/);
  assert.match(calendarStyles, /\.compact \.calendarOverview \.calendarSection\s*\{[\s\S]*?grid-row:\s*1 \/ span 2;[\s\S]*?height:\s*auto;/);
  assert.doesNotMatch(calendarStyles, /\.compact \.calendarSection \.calendarPanel,[\s\S]*?height:\s*100%;/);
  assert.match(performance, /"Trades Overview",\s*"P&L Stats",\s*"Returns",\s*"Drawdown Stats"/);
  assert.ok(categories.indexOf('title: "Returns"') < categories.indexOf('title: "Drawdown Stats"'));
});

test("react-calendar inline flex geometry is replaced by one responsive seven-column contract", async () => {
  const calendarStyles = await readSource("../src/lib/ui/genericCalendar/genericCalendar.module.scss");

  assert.match(calendarStyles, /\.calendar\s*\{[\s\S]*?width:\s*100% !important;[\s\S]*?min-width:\s*0;[\s\S]*?max-width:\s*none !important;/);
  assert.match(calendarStyles, /react-calendar__month-view__weekdays\)\s*\{[\s\S]*?display:\s*grid !important;[\s\S]*?repeat\(7, minmax\(0, 1fr\)\)/);
  assert.match(calendarStyles, /react-calendar__month-view__days\)\s*\{[\s\S]*?display:\s*grid !important;[\s\S]*?repeat\(7, minmax\(0, 1fr\)\)/);
  assert.match(calendarStyles, /react-calendar__tile\)\s*\{[\s\S]*?flex:\s*0 0 auto !important;[\s\S]*?width:\s*100% !important;[\s\S]*?padding:\s*var\.\$smallMargin !important;/);
  assert.match(calendarStyles, /@media only screen and \(max-width: 900px\)[\s\S]*?\.calendar\s*\{[\s\S]*?min-width:\s*0;/);
  assert.doesNotMatch(calendarStyles, /min-width:\s*44rem/);
  assert.match(calendarStyles, /react-calendar__navigation__prev2-button[\s\S]*?display:\s*none;/);
  assert.match(calendarStyles, /\.analyticsChartShell\s*\{[\s\S]*?height:\s*18rem;[\s\S]*?max-height:\s*18rem;/);
});

test("toolbar group and compact controls use scoped soft-glow chip styling", async () => {
  const [bar, filter, styles] = await Promise.all([
    readSource("../src/lib/components/filterBar/filterBar.tsx"),
    readSource("../src/lib/ui/genericFilter/genericFilter.tsx"),
    readSource("../src/lib/ui/genericFilter/genericFilter.module.scss"),
  ]);

  assert.match(bar, /appearance=\{variant === "toolbar" \? "chip" : "default"\}/);
  assert.match(filter, /appearance\?: "default" \| "chip"/);
  assert.match(styles, /\.chipField \.select\s*\{[\s\S]*?border-radius:\s*var\.\$infiniteRadius;[\s\S]*?box-shadow:/);
  assert.match(styles, /\.chipCheckboxField\s*\{[\s\S]*?border-radius:\s*var\.\$infiniteRadius;[\s\S]*?box-shadow:/);
  assert.match(styles, /\.checkbox\s*\{[\s\S]*?padding:\s*0;[\s\S]*?box-shadow:\s*none;/);
});
