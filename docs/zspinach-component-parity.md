# zSpinach → zTrading component parity

Reference source: `/work/ztrading/utils/zspinach` (semantic source selectors; no generated class names).
Target: `apps/web` in `fix/zspinach-ledger-source-parity-20261004`.

| zSpinach source | zTrading target | Direct parity applied | Intentional remaining difference |
|---|---|---|---|
| `src/lib/styles/variables.scss`, `colors.scss`, `spacing.scss`, `display.scss`, `flex.scss` | `src/lib/styles/variables.scss`, `colors.scss`, `margin-padding.scss`, `display.scss`, `flex.scss` | Source variables, palette, 1–6 spacing/gap utilities, display/grid helpers, text casing, and flex utilities are direct ports. | Three compatibility aliases remain for existing trading modules: `$fsMIN`, `$ultraLargeMargin`, `$defaultShadow`.
| `genericSection.module.scss .wrapper` (`min(100%, 1400px)`, centered, `1.5rem`/`2.5rem` gutters) | `genericLayout.module.scss .contentWrapper` | Authenticated page child is centered at `min(100%, 1400px)` with the same responsive horizontal gutters. | zTrading keeps independent content scrolling inside the authenticated viewport; public-site `6rem`/`8rem` vertical section padding is not applied to dense trading workflows.
| `genericSectionHeader` (`container`, 12-column `7/5`, eyebrow/title/description) | `analysisWorkflow` `AnalysisHeader`; dashboard `.hero` | Semantic title/description split, 12-column 7/5 desktop layout, `2.25rem`→`3rem` title, source spacing and weight. | Breadcrumbs, scope metadata, and dashboard shortcut navigation remain because they are trading navigation/state, not decorative reference content.
| `genericCard` `.card.capability` (`glow`, `rail`, `signal`, `topline`, `index`, `content`, `title`) | dashboard analytics cards | JSX structure and semantic class names are direct equivalents; exact `1.5rem` padding, `1rem` radius, `2.5rem` gap, source gradients/border/blur, three equal-height cards, and six stats in 2 columns × 3 rows. | Heavy source hover shadow and motion lift are omitted per screenshot QA; the subtle source glow/rail/signal remain. Financial charts and empty states replace marketing body/detail/chips.
| `genericChips` `.chips/.chip` | global `.ui-chip`, `Chip`, trade direction chip | Exact pill padding, radius, mono 10px type, 0.16em uppercase tracking, regular weight, and translucent signal tone. | Long/short use profit/loss CSS variables rather than categorical accent colors so financial semantics survive both themes; bold descendants inherit regular chip weight.
| `genericForm` `.field/.control` inputs/selects and `.button` | global controls, `GenericFilter`, `FilterBar` | `3rem` controls, `0.625rem` radius, source padding, mono uppercase labels, white primary pill button, and source focus-ring geometry. | Trading filters omit decorative leading icons when no icon exists in the data contract; checkbox/file/native select semantics and ≥44px touch targets are preserved.
| `genericIcon` `.icon` | `sideBarTile .iconWrap` | Exact `2.25rem` square and `0.75rem` radius. | React Icons replace Lucide because zTrading already owns that dependency; no package was added.
| `header .mark` | sidebar/mobile zTrading brand marks | Desktop sidebar brand mark uses the source `1.75rem` square and `0.25rem` radius. | Public fixed header is not copied: authenticated zTrading requires a desktop sidebar and mobile top/bottom navigation. Brand artwork remains the existing zTrading mark.
| `header`/`GenericActionButton` controls | sidebar utilities, mobile topbar, shared buttons | Source pill button typography/colors and focus behavior are global; icon-only controls retain explicit square dimensions. | Theme/logout/settings controls remain icon buttons with accessible names; magnetic motion is omitted because `motion` is not a zTrading dependency and adding dependencies was excluded.
| `genericAccordion` | expandable `TradeTile` rows | Accessible button semantics, expanded state, keyboard toggle, and bounded details are retained. | Rows intentionally remain flat table/list rows: the explicit QA scope says not to card every row, and financial column alignment is more important than marketing accordion chrome.
| `pageSection` / `genericSection` outer separation | route sections and dashboard top-entity catalogue | Outer page stays background-level; capability cards are separated from flat entity/list/table content. | Marketing radial section glows and 7rem vertical bands are not used in the dense authenticated application.
| No source equivalent | charts, calendar, trade ledger, contributor identity review | Existing product semantics, permissions, exact decimals, signed P&L colors, tooltips, and responsive overflow remain authoritative. | These are product-specific components; no reference-match claim is made beyond the shared shell/control/card primitives listed above.

## Complete reference-component disposition

- **Mapped above:** `genericButton`, `genericCard`, `genericChips`, `genericDetailHeader`, `genericForm`, `genericHero`, `genericIcon`, `genericSection`, `genericSectionHeader`, and `pageSection`.
- **Mapped with an explicit product deviation:** `genericAccordion` → expandable trade rows; `statusDot` → live/status indicators without copying its decorative ping into financial states.
- **No corresponding authenticated-app primitive, so not invented:** `accessibilityWidget`, `cookieConsent`, `genericCTA`, `genericIndex`, `genericList`, `genericRoadmapStep`, `legalPage`, `motionPolicy`, `reveal`, `signalField`, and `terminal`.
- **zTrading-only shared components:** clocks, mobile topbar/bottom navigation, upload, charts, calendar, trading filters/stats, profile avatar, ticker label, and trade tiles. They consume the mapped source tokens and utilities while retaining their data/accessibility contracts.

## Acceptance limits

- Source parity was checked against semantic TSX/SCSS source selectors, not generated CSS hashes.
- Browser rendering is not available in this environment; screenshot-level visual acceptance remains pending.
- No dependency, package, deployment, database migration, or live-trade mutation is part of this patch.
