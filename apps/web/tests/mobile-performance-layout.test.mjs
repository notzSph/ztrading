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

test("mobile navigation is a bottom-fixed five-column safe-area bar", async () => {
  const [layoutStyles, navigation, shell, rootLayout] = await Promise.all([
    readSource("../src/lib/ui/genericLayout/genericLayout.module.scss"),
    readSource("../src/lib/ui/genericLayout/mobileNavigation.tsx"),
    readSource("../src/lib/ui/genericLayout/genericLayout.tsx"),
    readSource("../src/app/layout.tsx"),
  ]);

  assert.match(layoutStyles, /\.mobileNav\s*\{\s*display:\s*none;/);
  assert.match(layoutStyles, /--mobile-nav-height:\s*calc\(4rem \+ env\(safe-area-inset-bottom, 0px\)\);/);
  assert.match(layoutStyles, /\.mobileNav\s*\{[\s\S]*?position:\s*fixed;[\s\S]*?right:\s*0;[\s\S]*?bottom:\s*0;[\s\S]*?left:\s*0;[\s\S]*?grid-template-columns:\s*repeat\(5, minmax\(0, 1fr\)\);[\s\S]*?width:\s*100%;[\s\S]*?max-width:\s*100vw;/);
  assert.match(layoutStyles, /padding:[^;]*env\(safe-area-inset-right, 0px\)[^;]*env\(safe-area-inset-bottom, 0px\)[^;]*env\(safe-area-inset-left, 0px\)[^;]*;/);
  assert.match(navigation, /MOBILE_ROUTES = \["\/dashboard", "\/tradelog", "\/performance", "\/datafeed", "\/models"\]/);
  assert.match(navigation, /aria-current=\{active \? "page" : undefined\}/);
  assert.equal((shell.match(/<MobileNavigation\s*\/>/g) ?? []).length, 1);
  assert.match(rootLayout, /viewportFit:\s*"cover"/);
});

test("mobile navigation items share touch geometry, focus treatment, and content clearance", async () => {
  const [layoutStyles, shell, topbarStyles] = await Promise.all([
    readSource("../src/lib/ui/genericLayout/genericLayout.module.scss"),
    readSource("../src/lib/ui/genericLayout/genericLayout.tsx"),
    readSource("../src/lib/components/mobileTopbar/mobileTopbar.module.scss"),
  ]);

  assert.match(layoutStyles, /\.mobileNavLink\s*\{[\s\S]*?grid-template-rows:\s*1\.25rem 1rem;[\s\S]*?min-height:\s*3\.5rem;/);
  assert.match(layoutStyles, /padding:\s*var\.\$mediumMargin 0 calc\(var\(--mobile-nav-height\) \+ var\.\$mediumMargin\);/);
  assert.match(layoutStyles, /scroll-padding-block-end:\s*calc\(var\(--mobile-nav-height\) \+ var\.\$mediumMargin\);/);
  assert.match(layoutStyles, /\.mobileNavLink:focus-visible\s*\{[\s\S]*?outline:/);
  assert.doesNotMatch(layoutStyles.match(/\.mobileNavLinkActive\s*\{[^}]*\}/)?.[0] ?? "", /(?:height|padding|margin):/);
  assert.match(layoutStyles, /@supports \(height: 100svh\)[\s\S]*?min-height:\s*100svh;/);
  assert.match(layoutStyles, /\.appShell\s*\{[\s\S]*?padding:\s*0 max\(var\.\$smallMargin, env\(safe-area-inset-right, 0px\)\)/);
  assert.match(topbarStyles, /@media \(max-width: 980px\)[\s\S]*?\.bar\s*\{[\s\S]*?top:\s*0;[\s\S]*?padding:\s*max\(var\.\$smallMargin, env\(safe-area-inset-top, 0px\)\)/);
  assert.equal((shell.match(/<MobileTopbar\s*\/>/g) ?? []).length, 1);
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
