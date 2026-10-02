import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const readSource = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("mobile Performance toolbar cannot inherit a vertical 30rem flex basis", async () => {
  const styles = await readSource("../src/lib/components/filterBar/filterBar.module.scss");

  assert.match(styles, /@media only screen and \(max-width: 1200px\)[\s\S]*?\.toolbar\s*\{[\s\S]*?flex:\s*0 1 auto;/);
  assert.match(styles, /@media only screen and \(max-width: 560px\)[\s\S]*?\.toolbar\s*\{[\s\S]*?flex-direction:\s*column;/);
  assert.match(styles, /\.toolbar \.filters\s*\{[\s\S]*?grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\);/);
});

test("mobile Performance cards pair compact chart slots with compact renderers", async () => {
  const [statsStyles, statsComponent, lineChart, barChart] = await Promise.all([
    readSource("../src/lib/ui/genericStats/genericStats.module.scss"),
    readSource("../src/lib/ui/genericStats/genericStats.tsx"),
    readSource("../src/lib/ui/charts/lineChart.tsx"),
    readSource("../src/lib/ui/charts/barChart.tsx"),
  ]);

  assert.match(statsStyles, /\.performanceOverviewChart\s*\{[\s\S]*?min-height:\s*13rem;[\s\S]*?max-height:\s*13rem;/);
  assert.match(statsStyles, /@media only screen and \(max-width: 600px\)[\s\S]*?grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\);/);
  assert.match(statsComponent, /GenericLineChart data=\{lineData\} compact=\{isPerformanceOverview\}/);
  assert.match(statsComponent, /GenericBarChart data=\{barData\} compact=\{isPerformanceOverview\}/);
  assert.match(lineChart, /minHeight=\{compact \? 190 : 250\}/);
  assert.match(barChart, /minHeight=\{compact \? 190 : 250\}/);
});

test("mobile navigation clearance and safe-area offset share one contract", async () => {
  const [layoutStyles, rootLayout] = await Promise.all([
    readSource("../src/lib/ui/genericLayout/genericLayout.module.scss"),
    readSource("../src/app/layout.tsx"),
  ]);

  assert.match(layoutStyles, /--mobile-nav-height:\s*4\.75rem;/);
  assert.match(layoutStyles, /--mobile-nav-offset:\s*max\(var\.\$smallMargin, env\(safe-area-inset-bottom\)\);/);
  assert.match(layoutStyles, /padding:\s*var\.\$mediumMargin 0 calc\(var\(--mobile-nav-height\) \+ var\(--mobile-nav-offset\) \+ var\.\$mediumMargin\);/);
  assert.match(layoutStyles, /bottom:\s*var\(--mobile-nav-offset\);/);
  assert.match(rootLayout, /viewportFit:\s*"cover"/);
});

test("protected candle palette and Seasonality 600px plot contract remain intact", async () => {
  const [theme, seasonalityStyles, seasonalityComponent] = await Promise.all([
    readSource("../src/lib/utils/chart-theme.utils.ts"),
    readSource("../src/app/(modules)/seasonality/seasonality.module.scss"),
    readSource("../src/app/(modules)/seasonality/seasonality.tsx"),
  ]);

  assert.match(theme, /upColor:\s*"rgba\(255,225,202,0\.81\)"/);
  assert.match(theme, /downColor:\s*"rgba\(99,99,99,0\.91\)"/);
  assert.match(theme, /upColor:\s*"#eee0d5"/);
  assert.match(seasonalityStyles, /min-height:\s*37\.5rem;/);
  assert.match(seasonalityStyles, /flex-shrink:\s*0;/);
  assert.match(seasonalityComponent, /minHeight=\{600\}/);
});
