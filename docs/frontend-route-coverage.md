# Frontend route coverage

Durable ownership and validation checklist for every Next.js `page.tsx` route under `apps/web/src/app`.

Validation legend:

- **Reviewed**: source hierarchy, states, overflow, focus, responsive rules, and behavior were inspected on that feature branch.
- **Pass**: the named repository check passed with the existing dependency tree.
- **Webpack pass**: `npx next build --webpack` compiled and generated every route.
- **Turbopack blocked**: `npm run build` reached Next.js 16.2.9, then Turbopack rejected the isolated worktree's external `node_modules` symlink as outside its filesystem root. The Performance branch, which owns the physical dependency tree, passed the actual `npm run build` script.
- **Browser pending**: no authenticated desktop/mobile browser capture was available; code-complete is not visual acceptance.
- Route groups in parentheses do not change the public URL.

## `feat/unified-performance-daily`

| Route | `page.tsx` | Source / responsive review | Lint · typecheck · build | Desktop / mobile browser |
|---|---|---|---|---|
| `/performance` | `apps/web/src/app/(modules)/performance/page.tsx` | Reviewed; Daily calendar and drill-down consolidated here | Pass · Pass · Pass | Browser pending |

## `feat/models-ui-refresh`

| Route | `page.tsx` | Source / responsive review | Lint · typecheck · build | Desktop / mobile browser |
|---|---|---|---|---|
| `/correlations` | `apps/web/src/app/(modules)/correlations/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/cot` | `apps/web/src/app/(modules)/cot/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/directional-bars` | `apps/web/src/app/(modules)/directional-bars/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/directional-flow` | `apps/web/src/app/(modules)/directional-flow/page.tsx` | Reviewed; redirect preserved | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/key-level-flow` | `apps/web/src/app/(modules)/key-level-flow/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/models` | `apps/web/src/app/(modules)/models/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/seasonality` | `apps/web/src/app/(modules)/seasonality/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/sequence` | `apps/web/src/app/(modules)/sequence/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/sessions` | `apps/web/src/app/(modules)/sessions/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/sweep-reclaim` | `apps/web/src/app/(modules)/sweep-reclaim/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |

## `feat/account-admin-ui-refresh`

| Route | `page.tsx` | Source / responsive review | Lint · typecheck · build | Desktop / mobile browser |
|---|---|---|---|---|
| `/accounts` | `apps/web/src/app/(modules)/accounts/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/accounts/[identifier]` | `apps/web/src/app/accounts/[identifier]/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/businesses` | `apps/web/src/app/businesses/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/instruments/[identifier]` | `apps/web/src/app/instruments/[identifier]/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/markets/[identifier]` | `apps/web/src/app/markets/[identifier]/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/profile` | `apps/web/src/app/(modules)/profile/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/settings` | `apps/web/src/app/(modules)/settings/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/users` | `apps/web/src/app/(modules)/users/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |

## `feat/core-auth-ui-refresh`

| Route | `page.tsx` | Source / responsive review | Lint · typecheck · build | Desktop / mobile browser |
|---|---|---|---|---|
| `/` | `apps/web/src/app/page.tsx` | Reviewed; authenticated redirect preserved | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/profiles/[slug]` | `apps/web/src/app/profiles/[slug]/page.tsx` | Reviewed; intentionally minimal public disclosure preserved | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/login` | `apps/web/src/app/(auth)/login/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/logout` | `apps/web/src/app/(auth)/logout/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/register` | `apps/web/src/app/(auth)/register/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/reset-password` | `apps/web/src/app/(auth)/reset-password/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/dashboard` | `apps/web/src/app/(modules)/dashboard/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/datafeed` | `apps/web/src/app/(modules)/datafeed/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/dev` | `apps/web/src/app/(modules)/dev/page.tsx` | Reviewed; developer utility retained | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/test` | `apps/web/src/app/(modules)/test/page.tsx` | Reviewed; test functionality retained | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/tradelog` | `apps/web/src/app/(modules)/tradelog/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |
| `/trades` | `apps/web/src/app/(modules)/trades/page.tsx` | Reviewed; `/tradelog` redirect preserved | Pass · Pass · Turbopack blocked; Webpack pass | Browser pending |

## `feat/frontend-workspace-iteration` follow-up

Approved follow-up coverage on 2026-10-02:

- **Performance context:** `/performance` now uses Overview and Breakdown only. Overview contains the compact daily summary, calendar, and day drilldown; the standalone `/daily` route and navigation links are retired by explicit request. Shared filters, scope selection, CSV flow, and existing metric calculations remain unchanged.
- **Models workflow:** `/models`, `/correlations`, `/cot`, `/directional-bars`, `/key-level-flow`, `/seasonality`, `/sequence`, `/sessions`, and `/sweep-reclaim` use compact configuration/run controls above first-class results. The `/directional-flow` redirect remains unchanged.
- **Personal versus workspace:** `/profile` and `/settings` contain personal account information; `/businesses` and `/users` retain organization context, memberships, and roles. Sidebar routes remain grouped by responsibility with Daily consolidated into Performance.
- **Integrated checks:** `npm run lint`, `npx tsc --noEmit`, the actual Turbopack `npm run build` (30/30 routes), and `git diff --check` passed after the final source edit.
- **Visual status:** browser validation remains pending because no browser binary or Playwright package is available in the existing dependency tree.

## Reconciliation gate

Before merging the four feature branches together:

- [x] Re-run the route inventory and confirm every current `page.tsx` appears exactly once above (31/31).
- [x] Reconcile all four branches without conflicts while retaining route-specific work and the reviewed shared shell.
- [x] Run `npm run lint`, `npx tsc --noEmit`, `npm run build`, and `git diff --check` on the combined source tree.
- [ ] Exercise every route at representative desktop and mobile widths in both light and night themes.
- [ ] Capture authenticated loading, empty, populated, and error states where each route supports them.
- [ ] Replace **Browser pending** only after the corresponding route and state have been observed.
