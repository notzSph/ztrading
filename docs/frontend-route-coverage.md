# Frontend route coverage

Durable ownership and validation checklist for every Next.js `page.tsx` route under `apps/web/src/app`.

Validation legend:

- **Reviewed**: source hierarchy, states, overflow, focus, responsive rules, and behavior were inspected on that feature branch.
- **Pass**: the branch reports the repository checks named in the column passing with existing dependencies.
- **Pending**: work or branch-local validation has not been reconciled here yet.
- **Turbopack blocked; webpack pass**: `npm run build` reached Next.js 16.2.9, then Turbopack rejected the worktree's external `node_modules` symlink as outside its filesystem root. The no-install fallback `npx next build --webpack` compiled, typechecked, and generated all 31 routes successfully.
- **Browser pending**: no authenticated desktop/mobile browser capture was available; code-complete is not visual acceptance.
- Route groups in parentheses do not change the public URL.

## `feat/unified-performance-daily`

| Route | `page.tsx` | Source / responsive review | Lint · typecheck · build | Desktop / mobile browser |
|---|---|---|---|---|
| `/performance` | `apps/web/src/app/(modules)/performance/page.tsx` | Pending on owning branch | Pending on owning branch | Browser pending |
| `/daily` | `apps/web/src/app/(modules)/daily/page.tsx` | Pending on owning branch | Pending on owning branch | Browser pending |
| `/accounts/[identifier]` | `apps/web/src/app/accounts/[identifier]/page.tsx` | Pending on owning branch | Pending on owning branch | Browser pending |
| `/instruments/[identifier]` | `apps/web/src/app/instruments/[identifier]/page.tsx` | Pending on owning branch | Pending on owning branch | Browser pending |
| `/markets/[identifier]` | `apps/web/src/app/markets/[identifier]/page.tsx` | Pending on owning branch | Pending on owning branch | Browser pending |

## `feat/models-ui-refresh`

| Route | `page.tsx` | Source / responsive review | Lint · typecheck · build | Desktop / mobile browser |
|---|---|---|---|---|
| `/correlations` | `apps/web/src/app/(modules)/correlations/page.tsx` | Pending on owning branch | Pending on owning branch | Browser pending |
| `/cot` | `apps/web/src/app/(modules)/cot/page.tsx` | Pending on owning branch | Pending on owning branch | Browser pending |
| `/directional-bars` | `apps/web/src/app/(modules)/directional-bars/page.tsx` | Pending on owning branch | Pending on owning branch | Browser pending |
| `/directional-flow` | `apps/web/src/app/(modules)/directional-flow/page.tsx` | Pending on owning branch | Pending on owning branch | Browser pending |
| `/key-level-flow` | `apps/web/src/app/(modules)/key-level-flow/page.tsx` | Pending on owning branch | Pending on owning branch | Browser pending |
| `/models` | `apps/web/src/app/(modules)/models/page.tsx` | Pending on owning branch | Pending on owning branch | Browser pending |
| `/seasonality` | `apps/web/src/app/(modules)/seasonality/page.tsx` | Pending on owning branch | Pending on owning branch | Browser pending |
| `/sequence` | `apps/web/src/app/(modules)/sequence/page.tsx` | Pending on owning branch | Pending on owning branch | Browser pending |
| `/sessions` | `apps/web/src/app/(modules)/sessions/page.tsx` | Pending on owning branch | Pending on owning branch | Browser pending |
| `/sweep-reclaim` | `apps/web/src/app/(modules)/sweep-reclaim/page.tsx` | Pending on owning branch | Pending on owning branch | Browser pending |

## `feat/account-admin-ui-refresh`

| Route | `page.tsx` | Source / responsive review | Lint · typecheck · build | Desktop / mobile browser |
|---|---|---|---|---|
| `/accounts` | `apps/web/src/app/(modules)/accounts/page.tsx` | Pending on owning branch | Pending on owning branch | Browser pending |
| `/businesses` | `apps/web/src/app/businesses/page.tsx` | Pending on owning branch | Pending on owning branch | Browser pending |
| `/profile` | `apps/web/src/app/(modules)/profile/page.tsx` | Pending on owning branch | Pending on owning branch | Browser pending |
| `/settings` | `apps/web/src/app/(modules)/settings/page.tsx` | Pending on owning branch | Pending on owning branch | Browser pending |
| `/users` | `apps/web/src/app/(modules)/users/page.tsx` | Pending on owning branch | Pending on owning branch | Browser pending |

## `feat/core-auth-ui-refresh`

| Route | `page.tsx` | Source / responsive review | Lint · typecheck · build | Desktop / mobile browser |
|---|---|---|---|---|
| `/` | `apps/web/src/app/page.tsx` | Reviewed; authenticated redirect preserved | Pass · Pass · Turbopack blocked; webpack pass | Browser pending |
| `/login` | `apps/web/src/app/(auth)/login/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; webpack pass | Browser pending |
| `/logout` | `apps/web/src/app/(auth)/logout/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; webpack pass | Browser pending |
| `/register` | `apps/web/src/app/(auth)/register/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; webpack pass | Browser pending |
| `/reset-password` | `apps/web/src/app/(auth)/reset-password/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; webpack pass | Browser pending |
| `/dashboard` | `apps/web/src/app/(modules)/dashboard/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; webpack pass | Browser pending |
| `/datafeed` | `apps/web/src/app/(modules)/datafeed/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; webpack pass | Browser pending |
| `/dev` | `apps/web/src/app/(modules)/dev/page.tsx` | Reviewed; developer utility retained | Pass · Pass · Turbopack blocked; webpack pass | Browser pending |
| `/test` | `apps/web/src/app/(modules)/test/page.tsx` | Reviewed; test functionality retained | Pass · Pass · Turbopack blocked; webpack pass | Browser pending |
| `/tradelog` | `apps/web/src/app/(modules)/tradelog/page.tsx` | Reviewed | Pass · Pass · Turbopack blocked; webpack pass | Browser pending |
| `/trades` | `apps/web/src/app/(modules)/trades/page.tsx` | Reviewed; `/tradelog` redirect preserved | Pass · Pass · Turbopack blocked; webpack pass | Browser pending |

## Reconciliation gate

Before merging the four feature branches together:

- [ ] Re-run the route inventory and confirm every `page.tsx` appears exactly once above.
- [ ] Resolve shared-shell conflicts in favor of the final reviewed `feat/core-auth-ui-refresh` shell while retaining route-specific feature work.
- [ ] Run `npm run lint`, `npx tsc --noEmit`, `npm run build`, and `git diff --check` after reconciliation.
- [ ] Exercise every route at representative desktop and mobile widths in both light and night themes.
- [ ] Capture authenticated loading, empty, populated, and error states where each route supports them.
- [ ] Replace **Browser pending** only after the corresponding route and state have been observed.
