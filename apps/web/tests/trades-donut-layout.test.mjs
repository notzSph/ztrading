import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const readSource = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("TradesDonut renders exact whole, fractional, and missing win-rate states", async () => {
  const component = await readSource("../src/lib/ui/charts/tradesDonut.tsx");
  const formatterBody = component.match(
    /function formatWinRate\(value: unknown\) \{([\s\S]*?)\n\}/,
  )?.[1];

  assert.ok(formatterBody, "formatWinRate should remain a focused pure formatter");
  const formatWinRate = new Function("value", formatterBody);

  assert.equal(formatWinRate(0), "0%");
  assert.equal(formatWinRate(37.19), "37.19%");
  assert.equal(formatWinRate(100), "100%");
  assert.equal(formatWinRate(undefined), "—");
  assert.equal(formatWinRate(Number.NaN), "—");
  assert.match(component, /const accessibleWinRate = displayedWinRate === "—" \? "unavailable" : displayedWinRate;/);
  assert.match(component, /Win rate: \$\{accessibleWinRate\}\./);
});

test("TradesDonut center follows the real 66-percent donut opening without clipping", async () => {
  const [component, styles] = await Promise.all([
    readSource("../src/lib/ui/charts/tradesDonut.tsx"),
    readSource("../src/lib/ui/charts/tradesDonut.module.scss"),
  ]);

  assert.match(component, /innerRadius="66%"/);
  assert.match(component, /<ResponsiveContainer width="100%" height="100%">/);
  assert.doesNotMatch(component, /minWidth=|minHeight=/);
  assert.match(component, /<div className=\{styles\.donutCenter\} aria-hidden="true">/);

  assert.match(styles, /\.donutChart\s*\{[\s\S]*?container-type:\s*inline-size;[\s\S]*?aspect-ratio:\s*1;/);
  assert.match(styles, /\.donutCenter\s*\{[\s\S]*?width:\s*66cqi;[\s\S]*?height:\s*66cqi;/);
  assert.match(styles, /\.donutCenter strong\s*\{[\s\S]*?font-size:\s*clamp\(var\.\$fsSmall, 14cqi, var\.\$fsXL\);/);
  assert.match(styles, /\.donutCenter strong,[\s\S]*?\.donutCenter span\s*\{[\s\S]*?max-width:\s*100%;[\s\S]*?white-space:\s*nowrap;/);
  assert.doesNotMatch(styles, /text-overflow:\s*ellipsis|overflow:\s*hidden/);
  assert.match(styles, /@media \(max-width: 600px\)[\s\S]*?\.donutChart\s*\{[\s\S]*?width:\s*min\(100%, 9rem\);/);
});

test("TradesDonut legend remains centered, wrapped, and canvas-bounded", async () => {
  const styles = await readSource("../src/lib/ui/charts/tradesDonut.module.scss");
  const legend = styles.match(/\.donutLegend\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";

  assert.match(legend, /display:\s*flex;/);
  assert.match(legend, /justify-content:\s*center;/);
  assert.match(legend, /flex-wrap:\s*wrap;/);
  assert.match(legend, /width:\s*100%;/);
  assert.match(legend, /max-width:\s*100%;/);
  assert.match(legend, /min-width:\s*0;/);
  assert.match(styles, /\.donutLegend i\s*\{[\s\S]*?flex:\s*0 0 auto;/);
});
