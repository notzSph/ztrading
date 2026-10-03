import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const readSource = (path) => readFile(new URL(path, import.meta.url), "utf8");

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
  assert.match(tradelog, /className=\{`\$\{styles\.reviewStatus\}[\s\S]*?event\.stopPropagation\(\); openTrade\(trade\)/);
  assert.match(tradelog, /label="Review trade"/);
  assert.match(tileStyles, /\.tile\s*\{[\s\S]*?border:\s*0;[\s\S]*?border-bottom:\s*1px solid var\(--panel-border\)/);
  assert.match(tileStyles, /\.detailPanel\s*\{[\s\S]*?border-top:\s*1px solid var\(--panel-border\)/);
  assert.doesNotMatch(tradelogStyles, /\.reviewStatus\s*\{[^}]*pointer-events:\s*none/s);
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
  assert.match(sequenceStyles, /\.panel\s*\{[\s\S]*?border-block:\s*1px solid var\(--panel-border\);[\s\S]*?box-shadow:\s*none;/);
});
