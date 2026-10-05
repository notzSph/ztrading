import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const readSource = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("shared single-line controls are borderless, light, and capped at 2.5rem", async () => {
  const [globals, genericFilter, filterBar, auth, modelLab, sequence, settings, sidebar, charts] = await Promise.all([
    readSource("../src/lib/styles/globals.scss"),
    readSource("../src/lib/ui/genericFilter/genericFilter.module.scss"),
    readSource("../src/lib/components/filterBar/filterBar.module.scss"),
    readSource("../src/app/(auth)/login/login.module.scss"),
    readSource("../src/app/(modules)/model-lab/modelLab.module.scss"),
    readSource("../src/app/(modules)/sequence/sequence.module.scss"),
    readSource("../src/app/(modules)/settings/settings.module.scss"),
    readSource("../src/lib/components/sideBar/sideBar.module.scss"),
    readSource("../src/lib/ui/charts/charts.module.scss"),
  ]);

  const sharedBlock = globals.match(/:is\(\s*input:not\(\[type\]\)[\s\S]*?select:not\(\[multiple\]\)\s*\)\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
  for (const type of ["text", "search", "number", "date", "datetime", "datetime-local", "time", "password", "email"]) {
    assert.match(globals, new RegExp(`input\\[type="${type}"\\]`));
  }
  for (const declaration of [
    /height:\s*2\.5rem;/,
    /max-height:\s*2\.5rem;/,
    /max-block-size:\s*2\.5rem;/,
    /border:\s*0;/,
    /box-shadow:\s*none;/,
    /font-weight:\s*var\.\$fw300;/,
  ]) {
    assert.match(sharedBlock, declaration);
  }
  assert.doesNotMatch(sharedBlock, /textarea|type="(?:checkbox|radio|file|hidden|range)"/);
  assert.match(globals, /textarea\s*\{[\s\S]*?min-height:\s*var\.\$textareaMinHeight;/);
  assert.match(globals, /:is\(input, select, textarea\):focus-visible\s*\{[\s\S]*?outline:\s*3px solid var\(--signal-cyan\);/);
  assert.match(globals, /aria-invalid="true"[\s\S]*?outline:\s*2px solid/);
  assert.match(globals, /option\s*\{[^}]*font-weight:\s*var\.\$fw300;/);
  assert.match(globals, /input::placeholder,[\s\S]*?font-weight:\s*var\.\$fw300;/);

  const auditedControlBlocks = [
    genericFilter.match(/\.input,\s*\.select\s*\{([^}]*)\}/)?.[1] ?? "",
    filterBar.match(/\.toolbar :is\(select,[^{]+\)\s*\{([^}]*)\}/)?.[1] ?? "",
    auth.match(/\.form input,\s*\.form select\s*\{([^}]*)\}/)?.[1] ?? "",
    modelLab.match(/\.field :is\(input, select\)\s*\{([^}]*)\}/)?.[1] ?? "",
    sequence.match(/\.panel input,\s*\.panel select\s*\{([^}]*)\}/)?.[1] ?? "",
    settings.match(/\.form input:not\([^{]+\{([^}]*)\}/)?.[1] ?? "",
    sidebar.match(/\.contextSelect\s*\{([^}]*)\}/)?.[1] ?? "",
    charts.match(/\.chartFilter select\s*\{([^}]*)\}/)?.[1] ?? "",
  ];
  for (const block of auditedControlBlocks) {
    assert.notEqual(block, "");
    assert.match(block, /border:\s*0;/);
    assert.match(block, /box-shadow:\s*none;/);
    assert.match(block, /font-weight:\s*var\.\$fw300;/);
    assert.doesNotMatch(block, /min-height:\s*(?:2\.75|3)rem/);
  }
});

test("Tradelog rows remain keyboard-accessible accordions with explicit review entry points", async () => {
  const [tile, tileStyles, tradelog, tradelogStyles] = await Promise.all([
    readSource("../src/lib/ui/tradeTile/tradeTile.tsx"),
    readSource("../src/lib/ui/tradeTile/tradeTile.module.scss"),
    readSource("../src/app/(modules)/tradelog/tradelog.tsx"),
    readSource("../src/app/(modules)/tradelog/tradelog.module.scss"),
  ]);

  assert.match(tile, /role="button"[\s\S]*?tabIndex=\{0\}[\s\S]*?aria-expanded=\{expanded\}/);
  assert.match(tile, /event\.key !== "Enter" && event\.key !== " "/);
  assert.match(tile, /setExpanded\(\(current\) => !current\)/);
  assert.doesNotMatch(tile, /openOnSummary/);
  assert.match(tile, /\{expanded \? \([\s\S]*?className=\{styles\.detailPanel\}[\s\S]*?type="button"[\s\S]*?\{label\}/);
  assert.match(tradelog, /summaryAccessory=\{\([\s\S]*?<Chip[\s\S]*?className=\{styles\.reviewStatus\}[\s\S]*?event\.stopPropagation\(\);[\s\S]*?openTrade\(trade\)/);
  assert.match(tradelog, /label="Review trade"/);
  assert.match(tile, /summaryAccessory\?: ReactNode/);
  assert.match(tile, /className=\{styles\.summaryAccessory\}/);
  assert.match(tileStyles, /\.tile\s*\{[\s\S]*?border:\s*0;/);
  assert.doesNotMatch(tileStyles, /\.tile\s*\{[^}]*border-bottom/s);
  assert.doesNotMatch(tileStyles, /\.detailPanel\s*\{[^}]*border-top/s);
  assert.doesNotMatch(tradelogStyles, /\.reviewStatus\s*\{[^}]*(?:position:\s*absolute|pointer-events:\s*none)/s);
});

test("analysis configuration controls are flat, bounded, and explicitly sized", async () => {
  const [sessions, sessionStyles, correlationStyles, po3Styles, sequenceStyles] = await Promise.all([
    readSource("../src/app/(modules)/sessions/sessions.tsx"),
    readSource("../src/app/(modules)/sessions/sessions.module.scss"),
    readSource("../src/app/(modules)/correlations/correlation.module.scss"),
    readSource("../src/app/(modules)/directional-bars/directionalBars.module.scss"),
    readSource("../src/app/(modules)/sequence/sequence.module.scss"),
  ]);

  assert.doesNotMatch(sessions, /Loaded feed/);
  assert.match(sessions, /aria-label="Start trading date"/);
  assert.match(sessions, /aria-label="Window 1 start time"/);
  assert.match(sessionStyles, /\.controlPair input\[type="date"\]\s*\{\s*width:\s*9\.5rem;/);
  assert.match(sessionStyles, /\.controlPair input\[type="time"\]\s*\{\s*width:\s*7\.25rem;/);
  assert.match(correlationStyles, /\.symbolField\s*\{[\s\S]*?max-width:\s*24rem;/);
  assert.match(correlationStyles, /\.controlsGrid\s*\{[\s\S]*?flex-wrap:\s*wrap;/);
  assert.match(po3Styles, /input\.fieldInput\[type="date"\]\s*\{\s*width:\s*9\.5rem;/);
  assert.match(sequenceStyles, /\.dateField input\s*\{\s*width:\s*9\.5rem;/);
  assert.match(sequenceStyles, /\.panel\s*\{[\s\S]*?flex-wrap:\s*wrap;[\s\S]*?box-shadow:\s*none;/);
  assert.match(sequenceStyles, /\.panel, \.metricCard, \.distributionCard, \.tableCard, \.summary\s*\{[\s\S]*?border:\s*0;[\s\S]*?background:\s*transparent;/);
});
