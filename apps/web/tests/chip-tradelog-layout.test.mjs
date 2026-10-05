import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const readSource = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("the shared chip contract owns weight, tone, borderless chrome, and button interaction", async () => {
  const [chip, globals, performance, performanceStyles, tradelog, tradelogStyles, tradeTile] = await Promise.all([
    readSource("../src/lib/ui/chip/chip.tsx"),
    readSource("../src/lib/styles/globals.scss"),
    readSource("../src/app/(modules)/performance/performance.tsx"),
    readSource("../src/app/(modules)/performance/performance.module.scss"),
    readSource("../src/app/(modules)/tradelog/tradelog.tsx"),
    readSource("../src/app/(modules)/tradelog/tradelog.module.scss"),
    readSource("../src/lib/ui/tradeTile/tradeTile.tsx"),
  ]);

  assert.match(chip, /as\?: "span"/);
  assert.match(chip, /as: "button"/);
  assert.match(chip, /ui-chip ui-chip--\$\{tone\}/);
  assert.match(globals, /\.ui-chip\s*\{[\s\S]*?border:\s*0;[\s\S]*?font-weight:\s*var\.\$fw300;[\s\S]*?letter-spacing:\s*0\.1em;/);
  assert.match(globals, /\.ui-chip,\s*\.ui-chip \*\s*\{\s*font-weight:\s*var\.\$fw300 !important;/);
  assert.match(globals, /button\.ui-chip:focus-visible\s*\{[\s\S]*?outline:/);

  assert.match(performance, /<Chip[\s\S]*?as="button"[\s\S]*?tone="violet"[\s\S]*?Review \$\{stat\.title\}/);
  assert.match(tradelog, /<Chip[\s\S]*?tone=\{trade\.reviewed \? "teal" : "amber"\}[\s\S]*?Needs review/);
  assert.match(tradeTile, /<Chip tone=\{trade\.type === "Long" \? "profit" : "loss"\}/);
  assert.doesNotMatch(performanceStyles, /\.metricChip\s*\{[^}]*(?:border:|border-radius:|font-weight:|background:|color:)/s);
  assert.doesNotMatch(tradelogStyles, /\.reviewStatus\s*\{[^}]*(?:border:|border-radius:|font-weight:|background:|color:|position:\s*absolute)/s);
});

test("tradelog reserves a discrete review column and labels numeric columns without overlap positioning", async () => {
  const [tradelog, tradelogStyles, tile, tileStyles] = await Promise.all([
    readSource("../src/app/(modules)/tradelog/tradelog.tsx"),
    readSource("../src/app/(modules)/tradelog/tradelog.module.scss"),
    readSource("../src/lib/ui/tradeTile/tradeTile.tsx"),
    readSource("../src/lib/ui/tradeTile/tradeTile.module.scss"),
  ]);

  assert.match(tradelog, /className=\{styles\.tradeListHeader\}[\s\S]*?>Quantity<[\s\S]*?>Net P&amp;L<[\s\S]*?>Aggregate P&amp;L<[\s\S]*?>Review</);
  assert.match(tradelog, /summaryAccessory=\{\([\s\S]*?<Chip/);
  assert.match(tile, /summaryAccessory\?: ReactNode/);
  assert.match(tile, /styles\.summaryNumeric/);
  assert.match(tileStyles, /\.summaryAccessory\s*\{[\s\S]*?width:\s*7rem;[\s\S]*?flex:\s*0 0 7rem;[\s\S]*?min-width:\s*7rem;/);
  assert.match(tradelogStyles, /\.reviewHeader\s*\{[\s\S]*?width:\s*7rem;[\s\S]*?flex:\s*0 0 7rem;[\s\S]*?min-width:\s*7rem;/);
  const compactTracks = "minmax(7rem, 1fr) max-content minmax(7ch, max-content) minmax(9ch, max-content) minmax(13ch, max-content)";
  assert.match(tileStyles, new RegExp(`\\.summaryStats\\s*\\{[\\s\\S]*?grid-template-columns:\\s*${compactTracks.replace(/[()]/g, "\\$&")};`));
  assert.match(tradelogStyles, new RegExp(`\\.tradeStatsHeader\\s*\\{[\\s\\S]*?grid-template-columns:\\s*${compactTracks.replace(/[()]/g, "\\$&")};`));
  assert.match(tileStyles, /\.summaryNumeric\s*\{[\s\S]*?min-width:\s*max-content;[\s\S]*?overflow:\s*visible;[\s\S]*?text-overflow:\s*clip;[\s\S]*?text-align:\s*right;/);
  assert.match(tileStyles, /font-variant-numeric:\s*tabular-nums;/);
  assert.doesNotMatch(tradelogStyles, /\.reviewStatus\s*\{[^}]*position:\s*absolute/s);
  assert.match(tradelogStyles, /@media \(max-width: 920px\)[\s\S]*?\.tradeListHeader\s*\{\s*display:\s*none;/);
  assert.match(tileStyles, /@media only screen and \(max-width: 560px\)[\s\S]*?\.summaryStats\s*\{[\s\S]*?grid-template-columns:\s*minmax\(0, 1fr\);/);
});

test("shown performance and tradelog separators are spacing-led rather than decorative borders", async () => {
  const [performanceStyles, statsStyles, statTileStyles, tradelogStyles, tradeTileStyles] = await Promise.all([
    readSource("../src/app/(modules)/performance/performance.module.scss"),
    readSource("../src/lib/ui/genericStats/genericStats.module.scss"),
    readSource("../src/lib/ui/statTile/statsTile.module.scss"),
    readSource("../src/app/(modules)/tradelog/tradelog.module.scss"),
    readSource("../src/lib/ui/tradeTile/tradeTile.module.scss"),
  ]);

  for (const selector of ["hero", "analysisToolbar", "groupSection", "groupHeader"]) {
    const block = performanceStyles.match(new RegExp(`\\.${selector}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
    assert.doesNotMatch(block, /border/);
  }
  assert.doesNotMatch(statsStyles.match(/\.header\s*\{([^}]*)\}/)?.[1] ?? "", /border/);
  assert.doesNotMatch(statTileStyles.match(/\.card\s*\{([^}]*)\}/)?.[1] ?? "", /border-(?:top|bottom)/);
  assert.doesNotMatch(tradelogStyles.match(/\.filterWorkspace\s*\{([^}]*)\}/)?.[1] ?? "", /border/);
  assert.doesNotMatch(tradeTileStyles.match(/\.tile\s*\{([^}]*)\}/)?.[1] ?? "", /border-bottom/);
});
