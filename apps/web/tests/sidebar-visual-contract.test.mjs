import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const readSource = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("desktop sidebar uses a subtle warm frame and aligned stripe-free navigation", async () => {
  const [sidebar, tile, shell] = await Promise.all([
    readSource("../src/lib/components/sideBar/sideBar.module.scss"),
    readSource("../src/lib/ui/sideBarTile/sideBarTile.module.scss"),
    readSource("../src/lib/ui/genericLayout/genericLayout.module.scss"),
  ]);

  const sidebarBlock = sidebar.match(/\.sidebar\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
  assert.match(sidebarBlock, /height:\s*var\(--shell-available-height\);/);
  assert.match(sidebarBlock, /max-height:\s*var\(--shell-available-height\);/);
  assert.match(sidebarBlock, /padding:\s*var\.\$smallMargin;/);
  assert.match(sidebarBlock, /border:\s*1px solid color-mix\(in srgb, var\(--color-warning\) 20%, transparent\);/);
  assert.match(sidebarBlock, /box-shadow:\s*none;/);
  assert.doesNotMatch(sidebarBlock, /signal-(?:cyan|violet)|glow|inset/);

  const linkBlock = tile.match(/\.link\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
  const activeBlock = tile.match(/\.active\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
  assert.match(linkBlock, /padding:\s*var\.\$smallMargin calc\(var\.\$smallMargin \+ var\.\$tinyMargin\);/);
  assert.match(activeBlock, /background:\s*color-mix\(in srgb, var\(--surface-2\) 34%, transparent\);/);
  assert.match(activeBlock, /border-color:\s*transparent;/);
  assert.match(activeBlock, /box-shadow:\s*none;/);
  assert.doesNotMatch(activeBlock, /inset|padding|margin-left|border-left/);

  assert.match(sidebar, /\.navDock\s*\{[\s\S]*?min-height:\s*0;[\s\S]*?overflow-y:\s*auto;[\s\S]*?flex:\s*1;/);
  assert.match(sidebar, /\.footerDock\s*\{[\s\S]*?flex:\s*0 0 auto;/);
  assert.match(sidebar, /\.contextSelect\s*\{[\s\S]*?height:\s*2\.5rem;[\s\S]*?max-height:\s*2\.5rem;/);
  assert.match(sidebar, /@media \(max-width: 980px\)\s*\{\s*\.sidebar \{ display: none; \}\s*\}/);
  assert.match(shell, /\.mobileNavLinkActive\s*\{/);
});
