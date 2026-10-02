# Frontend UI audit — 2026-10-02

Branch snapshot: `feat/full-ui-audit-20261002`, based on live PR 14 head (`0536a8f`) with PR 13's exact candlestick theme integrated (`adde87b`).

## Scope and acceptance status

- Inventoried **31/31** current `apps/web/src/app/**/page.tsx` routes, their route-owned TSX/SCSS, and the shared authenticated shell, navigation, analysis workflow, charts, forms, tables, modal, loading, empty, and error surfaces they use.
- Source was reviewed at desktop/tablet/mobile breakpoints and in light/night token branches. No browser binary or Playwright package is available in the existing tree, so every row below is **static reviewed; browser visual acceptance pending**.
- This is a bounded consistency/accessibility pass, not a wholesale restyle. Existing calculations, financial semantics, actions, API payloads, auth rules, data, and timestamp contracts are out of scope and must remain unchanged.
- “Current” means present at the final audited source. “Fixed” identifies an implemented change on this branch; browser-only claims remain pending.

## Preserved visual contracts

1. **Candles:** preserve PR 13 exactly through `chart-theme.utils.ts` and `ohlcChart.tsx`; do not substitute generic profit/loss tokens.
2. **Correlation:** preserve live PR 14's compact six-track desktop controls, responsive 1400/900/640 px collapse, and intrinsic `width: max-content` matrix inside one bounded horizontal scroller.
3. **Signed heatmaps:** preserve muted teal → neutral → amber, explicit negative/neutral/positive text, patterned missing values, and subordinate diagonal/self state. Missing values must never become numeric zero.
4. **Seasonality:** preserve `.chart` and its Recharts responsive container at **`min-height: 37.5rem` (600 px)** plus `minHeight={600}` on `ResponsiveContainer`.
5. **Product behavior:** preserve route redirects (`/`, `/trades`, `/directional-flow`), tabs, filters, upload/import flows, scope selection, and every existing response calculation.

## Design-reference evidence

The public `zspinach.com` CSS uses a dark foreground workspace, restrained violet/cyan signal colors, mono uppercase micro-labels, visible `:focus-visible` outlines, bounded 1400 px responsive grids, and subtle one-pixel rails/glows. zTrading should borrow only those restrained accent cues through its existing Sass variables and utilities. It should **not** copy the marketing site's large hero typography, glass-heavy cards, chip density, or parallel token system.

## Route-by-route checklist

Runtime status for all rows: **static reviewed; browser pending**.

### Public and authentication

| Route | Inspected surfaces | Findings / disposition |
|---|---|---|
| `/` | `page.tsx`; auth redirect | Redirect to `/dashboard` is intentional and behavior-only. **No UI change.** |
| `/login` | `login.tsx`, `login.module.scss`, `AuthFrame`, form/error/submitting states | Labels, `aria-busy`, disabled submit, and live error region are current. **Fixed:** the former null Suspense fallback now uses the shared themed live loading state without changing auth flow. |
| `/logout` | `logout/page.tsx`; shared auth frame; error/submitting state | Clear confirmation, reversible return link, disabled/logging-out state, and live error region are current. **No layout change.** Browser verification still required for failure/retry. |
| `/register` | `register.tsx`; shared auth styles; account/workspace steps | Form labels, validation messages, submit disabling, and live status are current. The two-step density remains readable. **No change:** preserve registration payload and optional workspace behavior. |
| `/reset-password` | `resetPassword.tsx`, `page.tsx`; token/request forms | Both modes have labels, disabled/loading buttons, and live errors. **Fixed:** the raw Suspense fallback now reuses the themed auth-frame loading state; token handling is unchanged. |
| `/profiles/[slug]` | `page.tsx`, `publicProfile.module.scss`; avatar/fallback/best-asset/withheld state | Compact public profile, meaningful image alt text, withheld-highlight copy, and responsive card are current. **No change:** preserve deliberately minimal public disclosure. Error/not-found rendering remains framework-owned and browser pending. |

### Trading and performance

| Route | Inspected surfaces | Findings / disposition |
|---|---|---|
| `/dashboard` | `dashboard.tsx/.module.scss`; KPI, quick links, zInsider, charts, entity lists, loading/error/empty | Hierarchy and responsive 3→2→1 grids are current. **Fixed:** optional zInsider failure is isolated and visibly reported without blanking successful performance analytics; initial loading now hides data placeholders while retaining quick access. Endpoints, payloads, and metrics are unchanged. |
| `/datafeed` | `datafeed.tsx/.module.scss`, shared upload-file surface; CSV selection/preview, upload and clear confirmation/status | File, symbol, and destructive-clear errors remain visible; upload/clear actions expose busy/disabled states and responsive form layout. **No visual change:** preserve CSV parsing and data-clear contracts; browser-check native file control and confirmation flow. The unused legacy `ohlcUploader.tsx` inline-red style is not mounted and should not drive route churn. |
| `/tradelog` | `tradelog.tsx/.module.scss`; scope filters, CSV import, trade list, chart; shared `TradeTile`/OHLC | Loading, import validation, empty, and API errors are visible; list overflows horizontally when needed. Exact PR 13 candle palette is current. **Fixed:** residual inline red unexpected-state styling now uses the existing alert class/semantics; import timezone/account contracts are unchanged. |
| `/trades` | redirect page | Intentional alias to `/tradelog`. **No UI change.** |
| `/performance` | `performance.tsx/.module.scss`; Overview/Breakdown tabs; generic calendar; charts/tables/states | Consolidated two-tab workflow, scope/CSV behavior, loading/empty/error content, focus styles, and responsive layout are current. Tab roles/IDs are present; browser keyboard behavior still needs validation. **No structural change:** preserve calculations and retired standalone Daily route. |
| `/accounts` | route plus reused `settings.module.scss`; account count/list/empty | **Fixed:** markup now applies the existing flex/alignment utilities required by `.page`, `.hero`, `.heroCopy`, `.panel`, `.panelHeader`, and `.row`, restoring intended spacing and responsive alignment without a new style system. |
| `/accounts/[identifier]` | `accountDetail.tsx`, `account.module.scss`; overview, KPI/chart, loading/error/no-trades | Explicit status/alert states, readable metric hierarchy, bounded responsive chart, and empty copy are current. **No change:** preserve scoped account fetch and performance semantics. |
| `/instruments/[identifier]` | `instrumentDetail.tsx/.module.scss`; KPI, timing chart/table, states | Loading/error/empty states are explicit; timing table has a bounded horizontal scroller. **No change:** retain instrument canonicalization and chart contracts. |
| `/markets/[identifier]` | `marketDetail.tsx/.module.scss`; KPI, timing chart/table, states | Mirrors instrument detail with bounded overflow and visible states. **No change:** preserve grouped market response and links. |

### Research and model workflows

| Route | Inspected surfaces | Findings / disposition |
|---|---|---|
| `/models` | `models.tsx/.module.scss`; model navigation cards | Compact navigational index, meaningful descriptions, visible card focus, and responsive auto-fit grid are current. **No change:** avoid adding decorative cards/chips. |
| `/correlations` | `correlation.tsx/.module.scss`; universe dialog, controls, legend, matrix, states | PR 14 controls, one bounded intrinsic matrix scroller, signed legend, patterned missing cells, subdued diagonal, focus, disabled/loading/empty/error states all pass source review. **No change:** this is a preservation gate. Browser dialog focus/escape behavior remains unverified. |
| `/seasonality` | `seasonality.tsx/.module.scss`; mode/filter details, stats, heatmap, actual/average plot, states | Muted signed heatmap, missing pattern, readable legend, responsive filters, and actual plot minimum 600 px are current. **No change:** preservation gate; verify rendered SVG height and color contrast in both themes later. |
| `/cot` | `cot.tsx/.module.scss`; market selector, positioning cards, loading/error/empty | Compact controls, explicit states, and responsive card grid are current. **No change:** retain positioning interpretation and data source behavior. |
| `/directional-bars` | `directionalBars.tsx/.module.scss`; PO3 configuration, bucket comparisons, metric tables, states | Content-sized selectors, disabled prerequisites, loading copy, comparison tables with bounded overflow, and visible focus are current. **No change:** preserve PO3 definitions and all percentages. |
| `/directional-flow` | redirect page; dormant `directionalFlow.tsx/.module.scss` inspected for dead-surface risk | Public route intentionally redirects to `/directional-bars`; dormant legacy client is unlabeled and visually inconsistent but is not mounted. **No change:** do not revive or restyle dead code during this pass. |
| `/key-level-flow` | `keyLevelFlow.tsx/.module.scss`; compact filters, level tabs, comparison tables, states | Labels, pressed state, loading/error state, readable help, and bounded table overflow are current. **No change:** preserve key-level definitions and outcome semantics. |
| `/sequence` | `sequence.tsx/.module.scss`; sequence clock, controls, result cards/table, states | Compact workflow and bounded table are current. **Fixed:** run control now explicitly uses `type="button"`; PO3 sequence math is unchanged. |
| `/sessions` | `sessions.tsx/.module.scss`; feed selectors, session-window controls, result table/states | Disabled prerequisites, content-sized controls, result hierarchy, and horizontal table frame are current. **No change:** preserve feed/timeframe/session definitions and query payload. |
| `/sweep-reclaim` | `sweepReclaim.tsx/.module.scss`; compact filters, definitions, comparisons/table/states | Labels, disabled/loading behavior, visible focus, and bounded comparison table are current. **No change:** preserve event-study calculations. |
| `/test` | `xotxTest.tsx`, `test.module.scss`; XOTX controls, feed states, callouts/table/empty | Developer research surface exposes feed loading/error, disables unavailable choices, and bounds the result table. **No visual churn:** retain explicit “No export flow” and utility status; browser test dense mobile table. |
| `/dev` | `dev.tsx/.module.scss`; session-time utility loading/error/data | Small developer utility has live loading/error and wrapped technical values. It does not use the route auth guard used by other module pages; that is a product/security decision, not a cosmetic fix. **No UI change; owner review required if exposure is unintended.** |

### Account and organization

| Route | Inspected surfaces | Findings / disposition |
|---|---|---|
| `/profile` | `profileClient.tsx`; shared settings styles; identity/avatar/public-profile forms and notices | Personal/workspace separation, labels, live success/error, global pending disable, and public-sharing explanation are current. **No change:** preserve media/privacy contracts and best-asset visibility switch. |
| `/settings` | `settingsClient.tsx/.module.scss`; theme/context/password controls and notices | Theme pressed state, password labels, live notices, and disabled/loading behavior are current. **No change:** preserve preference and password contracts. |
| `/users` | `usersClient.tsx`; shared settings styles; roster roles/loading/error | Read-only membership scope and role hierarchy are compact. **Fixed:** roster fetch failure now uses the existing error styling and alert semantics without changing membership behavior. |
| `/businesses` | `businesses.tsx/.module.scss`; org identity/logo, member/account administration, loading/error/success/forms | Dense administrative surface has explicit labels, per-action busy/disabled states, destructive copy, responsive lists/forms, and visible messages. **No layout rewrite:** preserve all permission gates/actions; browser verify mobile action wrapping and destructive confirmations. |

## Shared-surface audit

| Surface | Current evidence | Disposition |
|---|---|---|
| Authenticated shell | `genericLayout` uses one scroll owner, `minmax(0,1fr)`, stable desktop gutters, mobile safe-area padding, and a fixed five-item bottom nav. | Current. Browser-check 980 px transition, long-page bottom clearance, and zoom. |
| Desktop sidebar | Grouped Analytics/Research/Workspace/Account nav, active route handling, labeled context selector, disabled switching state, theme/logout controls. | Current. Context-switch failure is silently swallowed; visible error is a remaining non-visual behavior gap. |
| Mobile topbar/nav | Labeled icon actions, disabled/busy logout, current-page nav, safe-area placement. | Current. Verify 320–420 px labels and focus visibility in browser. |
| Global tokens/theme | Shared surfaces/text/accent/focus/profit/loss/warning/table tokens exist for default, night, and light; reduced-motion rules and checkbox/radio resets are global. | Current. Keep zSpinach-inspired accents restrained; do not create parallel tokens. |
| Analysis workflow | Shared header/sections/state/table frame provide hierarchy, live loading/error semantics, and one bounded scroller. | Current; prefer this for any touched research state instead of route-specific duplication. |
| Tables/matrices | Correlation, sessions, sequence, key-level, sweep, XOTX, detail timing tables all have route or shared horizontal frames. | Current source pass. Browser-check sticky/legibility and keyboard scroll at narrow widths. |
| Trade rows | `TradeTile` supports Enter/Space expansion, visible focus, explicit links, and responsive details. | Current. A native button could improve semantics later, but changing the nested-link structure is outside this bounded pass. |
| Calendar modals | Dialog roles, `aria-modal`, labels, close/back actions, overlay dismissal, and bounded mobile overflow exist. | **Remaining accessibility gap:** no source evidence of focus capture/return or Escape handling. Do not call modal acceptance complete until keyboard-tested/fixed. |
| Loading/empty/error | Most data routes expose status/alert/empty text and retain API messages; no errors are hidden. | Normalize auth Suspense and residual inline error styling only; preserve detailed failures. |
| Forms/actions | Labels, disabled/busy buttons, and focus tokens are broadly present. | Browser-check native date/select/file controls in light/night; do not shrink touch targets globally. |

## Implemented changes on this branch

1. Restored `/accounts` layout using existing global flex/alignment utilities.
2. Made dashboard initial loading coherent and prevented optional zInsider failure from discarding successful performance data, without endpoint/payload changes.
3. Added authenticated-shell skip navigation plus a focus target and shared summary focus visibility.
4. Replaced raw/null auth Suspense fallbacks with a shared themed live status.
5. Normalized residual inline error presentation and small semantic gaps (`type="button"`, roster error alert) using existing classes/tokens.
6. Preserved PR 13/14 and Seasonality constraints exactly; no backend, API, calculation, auth, data, or timestamp changes were made.

## Verification checklist

### Static/integration gate

- [x] Route inventory: **31/31** `page.tsx` entrypoints represented above.
- [x] Shared shell, desktop/mobile navigation, forms, tables, dialogs, loading, empty, and error states inspected in source.
- [x] PR 13 candle-theme commit present in branch history.
- [x] PR 14 compact controls, intrinsic matrix overflow, signed heatmaps, and Seasonality 600 px source constraints confirmed.
- [x] `npm run lint` passed with the verified exact-lock dependency tree.
- [x] `tsc --noEmit --incremental false` passed with the verified exact-lock dependency tree.
- [x] `node --experimental-strip-types --test tests/*.test.mjs` passed: 14/14.
- [x] Production Webpack fallback build passed and generated 30/30 build routes. The requested Turbopack `npm run build` is environment-blocked because the temporary exact-lock `node_modules` symlink points outside the isolated worktree filesystem root.
- [x] `git diff --check`, preserved-contract greps, route count, and the final changed-file list passed independent inspection.

### Browser/visual gate

No browser/runtime was available at audit time. Status is therefore **code/static reviewed; visual acceptance pending**, not production-ready.

- [ ] Exercise all changed routes at representative desktop, tablet, and mobile widths.
- [ ] Check both light and night themes, keyboard focus order, disabled/loading states, table horizontal scrolling, and safe-area chrome.
- [ ] Capture populated, empty, loading, and error states where supported.
- [ ] Verify correlation/missing/diagonal distinctions and strongest-cell text contrast.
- [ ] Verify Seasonality's rendered responsive container/SVG is at least 600 px tall.
- [ ] Verify calendar modal focus capture, Escape close, and focus return.
- [ ] Verify PR 13 candlesticks visually against the exact palette after all integration work.
