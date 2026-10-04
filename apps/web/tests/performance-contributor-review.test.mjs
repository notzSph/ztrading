import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const readSource = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("contributor review states bounded coverage without presenting the cap as the population", async () => {
  const performance = await readSource("../src/app/(modules)/performance/performance.tsx");

  assert.match(performance, /<dt>Defined contributors<\/dt>/);
  assert.match(performance, /<dt>Verified for review<\/dt>/);
  assert.match(performance, /<dt>Selection coverage<\/dt>/);
  assert.match(performance, /Limit-truncated at/);
  assert.match(performance, /not the full defined contributor population/);
  assert.match(performance, /Coverage details and omissions/);
  assert.doesNotMatch(performance, /className=\{styles\.summaryChips\}/);
});

test("contributor chart and table retain signed P&L context with readable identities", async () => {
  const [performance, chart, styles] = await Promise.all([
    readSource("../src/app/(modules)/performance/performance.tsx"),
    readSource("../src/lib/ui/charts/barChart.tsx"),
    readSource("../src/app/(modules)/performance/performance.module.scss"),
  ]);

  assert.match(performance, /<h3>Net P&amp;L context<\/h3>/);
  assert.match(performance, /axisLabel: `#\$\{index \+ 1\}`/);
  assert.match(performance, /tooltipLabel: `\$\{trade\.symbol \?\? trade\.ticker\}.*Trade \$\{trade\.id\}`/);
  assert.match(performance, /seriesLabel="Net P&L"/);
  assert.match(performance, /<th>Trade<\/th><th>Instrument<\/th><th>Date<\/th><th>Account<\/th><th>P&amp;L<\/th>/);
  assert.match(chart, /payload\[0\]\?\.payload\?\.tooltipLabel \?\? label/);
  assert.match(styles, /\.tableScroll\s*\{[\s\S]*?height:\s*16rem;[\s\S]*?overflow:\s*auto;/);
  assert.match(styles, /\.contributorChartFrame\s*\{[\s\S]*?height:\s*16rem;[\s\S]*?min-height:\s*0;/);
});
