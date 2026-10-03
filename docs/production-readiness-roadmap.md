# Production-readiness audit and bounded roadmap

**Audit date:** 2026-10-03

**Audited local branch:** `feat/production-readiness-import-journal-20261003`

**Audited HEAD:** `a3106f3` (`fix(api): harden profile image uploads`)

**Scope:** repository code, tests, migrations, and tracked configuration at the audited commit. This audit does **not** treat existing roadmap or product copy as proof.

## Verdict

**The application is not production ready as a whole.**

The repository contains useful implemented foundations: explicit source-timezone handling, DST fold/gap rejection, account-scoped duplicate constraints, cookie sessions, normal web-API organization scoping, session revocation on password change/reset, sanitized PNG uploads, live timing/calendar drilldowns, and local health/readiness probes. Those foundations do not close the release-critical gaps below:

- imports have no preview, reconciliation ledger, provenance, or batch rollback;
- fee and partial-close correctness is not verified against authoritative broker fixtures;
- the requested journal feature set is mostly absent;
- password recovery is explicitly development-only, rate limiting is absent, CSV bodies are unbounded, and the shared OHLC import is unauthenticated;
- there is no browser E2E suite, CI workflow, tested backup/restore path, or external monitoring/alerting;
- comprehensive user export and erasure are absent;
- uploaded media is written outside the Compose volume intended to persist it.

The preserved sessions/performance commits remain in history below HEAD (`2b9b6c5`, `9855d30`, `6b2c85c`). The later upload-security commit (`a3106f3`) adds request-size and decoded-PNG checks for avatar/logo uploads; none of those commits closes the other audited readiness gaps.

## Local implementation delta after the audited commit

The matrix below remains the evidence snapshot at audited HEAD `a3106f3`. The same local integration branch now contains these bounded follow-up increments; they narrow specific gaps but do **not** change the whole-application verdict:

| Local commit | Implemented increment | Still open / unverified |
|---|---|---|
| `74a8b1a` | Requires an authenticated user before shared OHLC CSV import parsing or mutation. | An approved admin/service-writer role and transport-level CSV body limit remain missing. |
| `2ad334b`, `bbab304`, `7cbb8b7` | Adds persisted non-writing trade-import previews, immutable normalized snapshots, SHA-256/source-timezone/parser provenance, duplicate and financial reconciliation, expiring hashed one-time confirmation tokens, tenant/account scope reuse, cross-user confirmation denial, and a compact preview/confirm UI. The stale Performance direct importer was removed in favor of the Tradelog flow. | Exact-batch rollback/deletion, correction policy, concurrent duplicate handling, row-level partial acceptance, provider-approved finance fixtures, and executed backend tests remain open. Migration `c7d8e9f0a1b2` is authored only. |
| `372f7e5` | Adds typed per-trade notes, setup tags, mistake tags, plan-adherence status, scoped PATCH authorization, UI editing, and ownership/contract tests. | Screenshots, attachment lifecycle, tag taxonomy governance, daily plan/adherence rules, review state/history/sign-off/reopen behavior, and executed backend tests remain open. Migration `d8e9f0a1b2c3` is authored only. |
| `8f1d51b` | Refines shared chips, native select styling, and the flat Tradelog accordion while preserving financial colors and the candle palette. | Browser visual acceptance is pending because this environment has no browser binary/control path or authenticated fixture runtime. |
| `d806f1f` | Adds streaming ASGI body limits for trade-preview and OHLC CSV JSON requests, including absent/invalid/dishonest `Content-Length`; adds bounded thread-safe rate limits for login, registration, forgot-password, and reset-password with `429`/integer `Retry-After`; ignores proxy headers unless the immediate peer is in an explicit trusted-proxy CIDR. | Rate state is bounded but per API process and resets on restart. A multi-worker/replica deployment still requires an approved shared trusted-edge or durable limiter; Uvicorn/ingress proxy-header ownership must be configured so the socket peer cannot be rewritten before application validation. |
| `458e646` | Restricts shared OHLC import and deletion to an explicit server-managed user-ID/email allowlist. Empty, malformed, or oversized configuration denies all writes; organization admin status grants no shared-feed authority. Adds strict symbol/timeframe/CSV field validation and forbids unknown fields. | Production allowlist membership and deployment configuration require explicit approval. No user-assignment endpoint or production permission change was added; read routes remain unchanged. Compose environment wiring was deliberately not changed in this local-only batch. |
| `e26debe`, `6abddd7` | Replaces plaintext recovery tokens with high-entropy hashed, expiring, one-use tokens; makes responses enumeration-safe and secret-free; enforces the authenticated password-change policy; revokes all sessions on successful reset; updates the web flow to token-only links. The default delivery adapter fails closed with `503` and makes no external call. | No production email/provider adapter exists. Provider selection, credentials, link construction, and deployment wiring remain an explicit provider/deployment blocker. Migration `6a1b2c3d4e5f` is authored only and invalidates outstanding legacy reset tokens when later applied. |
| `67c30b7` | Tightens trade CSV preview fields with byte limits, positive target IDs, and unknown-field rejection; isolates stateful auth-limit windows between API tests so the suite exercises production middleware without cross-test throttling. | Backend behavior tests remain authored but unexecuted in this dependency-free environment. |
| `5874f98`, `2190c6b`, `1bb4777` | Adds a responsive trade-review workspace with direct trade opening, unchanged chart/candle calculations, execution facts, typed journal editing, persisted reviewed actor/time state, exact filtered-order previous/next queues, unsaved-change guards, search/tag/review/order filters, counts/empty states, and server-backed named preset create/apply/rename/delete. Presets are derived and isolated server-side by authenticated personal/combined/organization context; the integration correction aligns the frontend with the implemented route, UUID/config response shape, and separate journal/review mutations. Migration `4f6a8b9c0d1e` is authored only. | Secure screenshots remain deferred: existing image sanitization does not provide trade-attachment ownership, quota, retention/deletion, durable private storage, or a complete bounded upload lifecycle. Browser visual acceptance remains pending because no authenticated browser/fixture capture path is available. Broader P3 plan/state-machine/history and P5 glossary/freshness work remain out of this UX batch. |

Post-delta frontend evidence: 39 dependency-free Node behavior tests pass. ESLint, semantic TypeScript, Sass compilation, and the Next.js webpack production build pass on the integrated source using a temporary exact-lock dependency tree from another checkout; the link was removed afterward. Python application, test, and migration files compile and the migration graph has one head. FastAPI/SQLAlchemy/Pydantic/Alembic are absent locally and were not installed, so the backend route tests remain authored but unexecuted (`ModuleNotFoundError: fastapi`).

## Security batch 1–3 local configuration and verification boundary

- **Recovery delivery:** keep `PASSWORD_RESET_DELIVERY_PROVIDER=none` until a reviewed provider adapter, credentials path, reset-link origin, and delivery failure behavior are implemented. The current factory intentionally treats every configured value as unavailable; `/forgot-password` returns the same `503` for known and unknown addresses and does not persist a token when delivery is unavailable.
- **Shared OHLC writers:** `OHLC_WRITER_USER_IDS` and `OHLC_WRITER_EMAILS` are empty/default-deny. Adding any identity is a production permission change requiring approval. Organization admins are not implicitly authorized. This batch does not expose an assignment API or UI.
- **Body/rate limits:** body and rate thresholds are documented in `.env.example`. `TRUSTED_PROXY_CIDRS` must remain empty unless the immediate proxy topology and ASGI peer handling are reviewed. The in-process limiter is not a global multi-worker budget; deployment acceptance requires an approved shared edge/durable control and observability for `429` responses.
- **Deployment wiring:** Compose/ingress/service configuration was not modified. New environment values are therefore examples for a later approved deployment change, not claims about production state.
- **Migration:** `6a1b2c3d4e5f` renames `users.reset_token` to `reset_token_hash`, constrains it to a unique SHA-256-sized value, and clears all legacy plaintext reset tokens before the rename. It has not been applied. Review the database backup/change window before running `alembic -c apps/api/alembic.ini upgrade head` from the repository root (or the equivalent command from `apps/api`).
- **Backend tests for an environment with application dependencies:** `cd apps/api && PYTHONPATH=. python3 -m unittest -v tests.test_http_security tests.test_password_recovery tests.test_ohlc_writer_authorization tests.test_ohlc_timestamp_route tests.test_account_security`; run the whole suite with `PYTHONPATH=. python3 -m unittest discover -s tests -p 'test_*.py'`. (`pytest` is not declared by this repository.)
- **Frontend gates:** `cd apps/web && node --test tests/*.test.mjs && npm run lint && NEXT_PUBLIC_API_URL=http://localhost:8000 npm run build`.

The upload Docker-volume/write-path mismatch remains explicitly out of scope and needs separate deployment approval.

## Status method

| Status | Meaning in this audit |
|---|---|
| **Implemented** | An executable code path exists and has relevant repository evidence. This is not a claim that the whole feature is production-ready or deployed. |
| **Unverified** | Some implementation exists, but correctness, authorization, provider semantics, runtime behavior, or operational behavior is not established by available tests/evidence. |
| **Missing** | No complete executable capability exists. Documentation, labels, comments, or generic JSON storage do not count as implementation. |

## Evidence-based matrix

### 1. Trade import integrity and reversibility

| Capability | Status | Code/test evidence | Production-readiness finding |
|---|---|---|---|
| Import preview | **Missing** | `apps/api/app/api/v1/routes_trades.py:22-149` has one POST that parses, inserts, and commits. `apps/web/src/app/(modules)/tradelog/tradelog.tsx:335-360` calls it directly. | The UI says “review and import” (`tradelog.tsx:386-389`), but there is no non-writing preview response, parsed-row review, or confirm step. This is product copy, not behavior. |
| Explicit source timezone | **Implemented** | Required/validated by `TradeCsvImport` in `apps/api/app/schemas/trade.py:71-85`; passed through the route at `routes_trades.py:59-64`; required by the parser at `apps/api/app/libs/helpers/tradelog.py:334-352`; entered/submitted by the main Tradelog UI at `tradelog.tsx:315-345,442-467`. Tests: `test_new_york_naive_wall_times_use_standard_and_daylight_offsets`, `test_utc_and_other_iana_zones_are_supported`, `test_aware_and_unix_timestamps_keep_their_instants`, and `test_import_contract_requires_a_valid_explicit_iana_timezone` in `apps/api/tests/test_trade_import_timezone.py`. | The primary path has the correct explicit-zone contract. **Release defect:** the Performance/calendar importer still posts no `source_timezone` (`apps/web/src/lib/ui/genericCalendar/genericCalendar.tsx:518-538`), so that visible path now fails validation. Provider documentation is still needed to establish each export's actual timestamp convention. |
| DST nonexistent/ambiguous errors | **Implemented** | `apps/api/app/libs/helpers/timestamps.py:36-66` evaluates both folds and emits distinct gap/fold errors; `tradelog.py:87-95` adds the column context; `routes_trades.py:65-69` returns HTTP 400. Test: parameterized `test_dst_transition_wall_times_are_rejected` in `test_trade_import_timezone.py:63-75`, using both checked-in DST fixtures. | Correctly rejects rather than guesses. Errors abort the whole request and do not identify a source row number; row-level UX remains part of reconciliation work. Runtime pytest execution was not available in this audit environment. |
| Duplicate prevention | **Implemented** | Same-file IDs are collapsed in `tradelog.py:471-473` (CMC: `:328-331`); persisted IDs are skipped per account in `routes_trades.py:98-107`; `Trade.__table_args__` enforces `(account_id,id)` uniqueness in `apps/api/app/models/trade.py:25-29`, created by `apps/api/migrations/versions/b8c1d2e3f4a5_org_owned_accounts_and_trade_operators.py:179-186`. | Duplicate persistence is constrained, but there is no route/concurrency test, no duplicate report, and no policy for corrected records. The pre-check/insert race can still reach an unhandled constraint error. |
| Import reconciliation | **Missing** | `routes_trades.py:71-107` silently drops incomplete rows, unknown types, and existing duplicates; the response contains only created trades. | There is no source-row total, accepted/rejected/skipped breakdown, reason list, checksum, or broker-total comparison. `docs/repair-trade-import-timestamps.md` is a manual repair note, not application reconciliation. |
| Import provenance | **Missing** | `apps/api/app/models/trade.py:25-96` has account/operator ownership but no import batch, source file/hash, source zone, broker/parser version, source row, or imported-at field. The request-only metadata in `apps/api/app/schemas/trade.py:71-85` is not persisted. | Ownership attribution is not import provenance. Imports cannot be audited back to one source artifact or parser version. |
| Reversible scoped imports | **Missing** | `routes_trades.py` exposes import/list only; there is no trade/import-batch rollback route. The model has no batch key by which to select one exact import. | No atomic personal/account/organization-scoped reversal exists. Current recovery would require separately authorized database work and cannot prove exact batch scope. |

### 2. Financial correctness and broker evidence

| Capability | Status | Code/test evidence | Production-readiness finding |
|---|---|---|---|
| Fee/net-PnL correctness | **Unverified** | Finance fields are persisted in `apps/api/app/models/trade.py:88-96`, copied during import in `routes_trades.py:109-128`, and aggregated in performance. Broker calculations differ in `apps/api/app/libs/helpers/tradelog.py:388-418`: Topstep adds exported gross/swap/fees; PrimeXBT sets net=gross; CMC hard-codes fees to zero and subtracts swap at `:269-287`. | No authoritative test establishes broker sign conventions, whether broker net is authoritative, or rounding/reconciliation rules. CMC says swap is a positive cost but does not normalize the source sign; negative financing would increase net PnL. |
| Partial-close correctness | **Unverified** | CMC emits exit rows and prorates financing by close quantity in `tradelog.py:134-148,203-290`. Generic imports deduplicate by external ID, backed by `(account_id,id)` uniqueness. | No fixture proves execution-vs-order-vs-position IDs, multi-leg closes, open residuals, truncated exports, zero quantities, or financing allocation. If a provider reuses an ID across close legs, generic deduplication can discard legs. |
| Broker fixtures/reconciliation tests | **Missing** | `apps/api/tests/fixtures/` contains only four small Tradovate timestamp fixtures. `apps/api/tests/test_trade_import_timezone.py` tests timestamps, not finance. No checked-in CMC, T4Trade, Topstep, PrimeXBT, or Bybit finance fixture exists. | Six parser branches are advertised in `apps/api/app/libs/helpers/utils.py:62-165`, but there is no broker-by-broker row-count/gross/fee/swap/net/cumulative/partial-close reconciliation suite. |

### 3. Journal product capability

| Capability | Status | Code/test evidence | Production-readiness finding |
|---|---|---|---|
| Notes | **Missing** | No note field exists in `apps/api/app/models/trade.py` or `apps/api/app/schemas/trade.py`; no Tradelog editor exists in `apps/web/src/app/(modules)/tradelog/tradelog.tsx`. `TradingDay.plan/review` are untyped JSON (`apps/api/app/models/trading_day.py:18-19`). | Arbitrary JSON is not a supported note contract: it has no scope, schema, ownership, UI, history, filtering, or tests. |
| Screenshots | **Missing** | No trade/day screenshot relation, route, managed upload lifecycle, or UI exists. | Avatar/logo upload controls cannot be assumed to implement journal attachments. Storage, authorization, quota, retention, and deletion are undefined. |
| Setup tags | **Missing** | No model/schema/route/UI or validated key exists. | Generic plan/review dictionaries do not provide taxonomy, filtering, analytics, or migration guarantees. |
| Mistake tags | **Missing** | No model/schema/route/UI exists; trade/performance payloads expose no mistake dimension. | Product taxonomy and visibility rules are absent. |
| Plan adherence | **Missing** | Daily plans store max loss, execution cap, status, and arbitrary JSON in `apps/api/app/schemas/agent.py:33-37` and `apps/api/app/api/v1/routes_agent.py:71-84`. Context computes count/net PnL/cap reached only at `routes_agent.py:102-123`. | There is no adherence rule engine, attestation, score, exception handling, or UI. The context buckets days by UTC entry date (`routes_agent.py:111-113`), not a declared trading-day zone. |
| Review workflow | **Unverified** | `PUT /api/v1/agent/days/{trade_date}/review` persists a per-user/day JSON review (`routes_agent.py:87-99`); storage/migration exist in `models/trading_day.py` and `migrations/versions/e1b2c3d4e5f6_add_trading_day_agent_api.py`. | This is a minimal write primitive, not a verified workflow: no tests, frontend, state-transition enforcement, reviewer identity, sign-off, revision history, reopen rule, or organization/account ownership model. |

### 4. Analytics usability and trust

| Capability | Status | Code/test evidence | Production-readiness finding |
|---|---|---|---|
| Saved filters | **Missing** | Performance filters live only in component state (`apps/web/src/app/(modules)/performance/performance.tsx:62-73`). `apps/web/src/lib/components/filterBar/filterBar.tsx:20-80` has change/refresh only. Local storage is used for theme, not filters (`apps/web/src/lib/hooks/useTheme.ts:23-31`). | Filters work only for the mounted view; there are no named/default presets or user/org persistence. |
| Timing/calendar metric drilldown | **Implemented** | `apps/web/src/lib/ui/genericCalendar/genericCalendar.tsx:296-304,384-438` fetches real scoped APIs; `:659-777,901-940` wires bar selections; `:1022-1077` shows filtered trades and chart navigation. `routes_performance.py:64-157` computes scoped groups. | Working code exists for timing bars and calendar days. This is not a universal KPI drilldown: `apps/web/src/lib/ui/statTile/statsTile.tsx:4-10` is display-only. Browser acceptance remains unverified. |
| Metric definitions | **Missing** | `apps/web/src/lib/utils/const.utils.ts:19-70` provides labels/card group/chart type only. Stat tiles show title/value only. Formula docstrings remain internal under `apps/api/app/libs/performance/`. | No user-facing glossary, units, period, sampling basis, annualization, assumptions, or null rules. Quant review is required: risk code documents CAGR inputs while the performance pipeline passes a net-PnL sum. |
| Trade/performance data freshness | **Missing** | Performance uses `cache: "no-store"` and manual refresh (`performance.tsx:115-154,305-315`), but `routes_performance.py:57-157` returns metrics without an as-of time, source watermark, latest import, or calculation version. `Trade` has no imported/created timestamp. | A live HTTP request does not establish source freshness. Users cannot tell whether the latest provider data was imported or what dataset produced a metric. The COT module's `updated_at` is separate and does not prove trade freshness. |
| Actionable import errors | **Missing** | Tradelog shows one global error and prerequisites (`tradelog.tsx:315-365,397`); parser `ValueError` becomes one HTTP 400 (`routes_trades.py:59-69`). The route silently omits incomplete/unknown/duplicate rows, and the frontend ignores a successful import response. | Top-level failure visibility exists, but row-level reasons, partial-success counts, duplicate explanations, correction/retry flow, and durable history do not. The stale Performance importer produces raw 422 text because it omits the required timezone. |

### 5. Authentication, isolation, abuse resistance, and uploads

| Capability | Status | Code/test evidence | Production-readiness finding |
|---|---|---|---|
| Core authentication | **Implemented** | Salted scrypt and constant-time verification: `apps/api/app/core/security.py:16-64`; random hashed DB session tokens: `:69-111`; login cookie: `apps/api/app/api/v1/routes_auth.py:108-154`; session validation/expiry: `apps/api/app/deps.py:48-108`; cookie-mutation origin check: `apps/api/app/main.py:48-64`. | Real backend controls exist. Production must enforce HTTPS/`COOKIE_SECURE=true`; `.env.example` defaults it false. Registration/reset password policy is weaker than authenticated password change, and MFA/email verification/lockout are absent. |
| Normal web-API organization isolation | **Implemented** | Active context validates exact membership (`apps/api/app/libs/helpers/users.py:173-216`); scope construction rejects out-of-org selected users (`:255-318`); trade queries apply account/org scope (`:321-377`); imports authorize the exact organization account (`apps/api/app/libs/helpers/accounts.py:155-199`). Security tests include cross-tenant member mutation and avatar denial in `apps/api/tests/test_account_security.py:280-330`. | The main scoping design is concrete, but coverage is narrow: no route-level matrix covers trade list/import, performance, account detail, account mutation, and every role/context combination. Agent API context is a separate unverified risk because it may include all accounts for any org membership (`routes_agent.py:102-123`). |
| Session revocation | **Implemented** | Logout deletes the current session (`routes_auth.py:157-174`); password change revokes other sessions (`routes_account_security.py:140-160`), tested by `test_password_requires_current_password_and_revokes_other_sessions`; password reset deletes all sessions (`routes_auth.py:228-235`). | Basic revocation works. There is no device/session inventory, revoke-one/revoke-all UI/API, idle timeout, or expired-session cleanup. |
| Password recovery | **Missing** | `routes_auth.py:176-205` returns 404 for unknown email and returns the reset token/user ID in the response; comments explicitly mark production email as TODO. The token is stored plaintext (`apps/api/app/models/user.py:24-26`). `ResetPasswordRequest` has no password length bound. | This is an insecure development helper, not production recovery. It leaks account existence and bearer secrets, lacks delivery, hashing, abuse controls, tests, and notification/audit behavior. |
| Rate limits/abuse controls | **Missing** | No limiter middleware/dependency, reverse-proxy rule, lockout counter, CAPTCHA, 429 handling, or rate configuration exists in `apps/api/app`, `infra/docker-compose.yml`, or `.env.example`. | Login, registration, recovery, public capability URLs, and expensive uploads/analytics are unthrottled. CORS/CSRF do not address credential stuffing, enumeration, or resource exhaustion. |
| Avatar/logo upload controls | **Implemented** | `apps/api/app/libs/helpers/media.py` bounds multipart requests and decoded files, limits dimensions/pixels/decompression, validates PNG structure/CRC, strips unsafe chunks, and uses random names; middleware registration is in `apps/api/app/main.py:28-36`. `apps/api/tests/test_account_security.py` includes `test_upload_requires_authentication`, `test_upload_caps_request_and_file_size`, `test_upload_caps_streamed_request_without_content_length`, `test_upload_validates_decoded_content_and_accepts_sanitized_png`, and `test_organization_logo_upload_requires_admin_in_active_tenant`. | Strong application controls for these image types. Production still needs quotas, orphan cleanup, retention, backup, and the volume-path fix described below. |
| CSV/data upload controls | **Missing** | `TradeCsvImport.csv_data` and OHLC request models have no size limit. More critically, `POST /api/v1/ohlc/import-csv` in `apps/api/app/api/v1/routes_ohlc.py:49-60` has no authentication dependency; global feed deletion at `:63-69` is authenticated but not admin-scoped. | Unbounded CSV bodies create memory/CPU risk; unauthenticated shared-feed writes create integrity risk. Frontend route protection does not protect the API. |

### 6. Delivery, recovery, and operations

| Capability | Status | Code/test evidence | Production-readiness finding |
|---|---|---|---|
| Browser E2E | **Missing** | No Playwright/Cypress config, root dependency, E2E specs, isolated browser data lifecycle, or command exists. Existing docs mark browser verification pending. | The critical register/login/scope/import/performance/journal/privacy paths are not exercised in a browser. |
| CI/enforced gates | **Missing** | No `.github/workflows`, GitLab CI, Jenkinsfile, or other pipeline is tracked. `apps/web/package.json` has lint/build but no test script. `setup.sh` creates only a local, bypassable pre-push hook. | No server-side gate runs tests, lint, build, migrations, image builds, E2E, or deployment checks. The README “build-passing” badge is static, not workflow evidence. |
| Backup/restore | **Missing** | Compose named volumes exist (`infra/docker-compose.yml:14-15,98-100`) but no `pg_dump`/WAL/snapshot job, encrypted off-host destination, retention policy, restore script, file backup, or restore test exists. | Persistence is not backup. RPO/RTO and restoration correctness are unknown. |
| Health/readiness | **Implemented** | `/health` and DB-aware `/ready` are in `apps/api/app/main.py:67-79`; Compose checks PostgreSQL, API readiness, and web root in `infra/docker-compose.yml:16-20,51-55,73-77`. | Useful local probes exist, but they were not runtime-tested here and have no external observer or alert route. |
| Monitoring/alerting | **Missing** | No Prometheus/OpenTelemetry/Sentry/Datadog/Loki or equivalent configuration exists. Named Python loggers and stdout logs exist, but no shipping, retention, correlation, dashboard, threshold, or paging destination is configured. | Health probes plus container logs are not production monitoring. Failures, error rates, resource pressure, sync failures, and backup failures can remain unseen. |
| Durable uploaded-media storage | **Missing** | Upload code resolves to `/app/apps/api/uploads` from `routes_account_security.py:33-34` and `routes_organizations.py:35-37`; Compose mounts `api_uploads` at `/app/apps/api/app/uploads` (`infra/docker-compose.yml:46-47`); `.dockerignore` excludes `apps/api/uploads`. | The mounted volume and write path differ. Media can land in the container writable layer and be lost when the container is replaced. |
| Compose/deployment validation | **Unverified** | Compose defines db/api/web/cot-sync, startup migrations, health checks, restart policies, loopback binds, and an external `jayzoo_default` network. | Docker was unavailable here. Builds, migration startup, service health, ingress/TLS, rollback, provider topology, and the externally managed network are unverified. API and cot-sync both applying migrations at startup is also untested. |

### 7. Privacy, portability, and erasure

| Capability | Status | Code/test evidence | Production-readiness finding |
|---|---|---|---|
| User data export | **Missing** | No backend export/download service or frontend workflow exists. `GET /api/v1/trades` returns one scoped resource only. | There is no comprehensive, re-authenticated export of profile, memberships, accounts, trades, journal, preferences, tokens/sessions, and media; no large-export delivery/expiry contract exists. |
| Account/data deletion | **Missing** | Narrow avatar/logo, membership, organization-account, and shared OHLC deletion routes exist, but there is no self-service user/organization/personal-account/trade/journal erasure endpoint or workflow. `Trade.account_id` uses `ON DELETE SET NULL` (`apps/api/app/models/trade.py:67-73`), so deleting an organization account can retain orphaned trade rows. Physical media deletion failures are suppressed in `apps/api/app/libs/helpers/media.py:135-143`, with no cleanup job. | Comprehensive deletion, retention exceptions, ownership transfer, backup expiry, audit evidence, and verified cascades are undefined. |

## Documentation and UI claims that are not working-code evidence

- README's “Trading journal” positioning does not implement notes, screenshots, tags, adherence, or a human review workflow.
- Tradelog's “review and import” copy does not implement an import preview.
- `docs/repair-trade-import-timestamps.md` is a manual operational procedure, not provenance, reconciliation, rollback, or backup automation.
- Frontend audit/route-coverage documents explicitly leave browser verification pending; they do not prove browser behavior.
- The README “build-passing” badge is not linked to an actual CI workflow.
- `.env.example` and Compose defaults show intended configuration, not deployed TLS, secret, cookie, firewall, backup, or monitoring state.

## Verification performed in this audit

- **Passed:** `node --test tests/*.test.mjs` from `apps/web` — 22 passed, 0 failed.
- **Blocked by missing local dependencies:** `python3 -m pytest -q` — `No module named pytest`. The repository does not declare a test dependency set or backend test command.
- **Blocked by missing local dependencies:** `npm run lint` — `eslint: not found`.
- **Blocked by missing local dependencies:** `npm run build` — `next: not found`.
- **Not installed or changed:** dependencies, app code, infrastructure, tests, remotes, and production state.
- **Static evidence:** Python application/test/migration files were parseable during the audit; the migration set has one root and one head according to the read-only inventory. This is not a substitute for PostgreSQL migration tests.

## Blockers requiring providers, product/legal authority, or deployment authority

| Decision/authority | Needed to unblock |
|---|---|
| Broker/provider evidence | Redacted authoritative exports and field/sign/ID documentation for every supported broker; expected row counts and statement totals; timezone convention; execution/order/position identity; partial-close and funding semantics. |
| Product/accounting authority | Source-of-truth rule for gross/fees/swap/net, rounding, corrected duplicate records, partial imports, reconciliation invariants, and partial-close financing allocation. |
| Journal product authority | Note and attachment scope, tag taxonomies, privacy/organization visibility, plan/adherence rules, trading-day timezone, review states, reviewer roles, sign-off/reopen/history behavior. |
| Quant authority | Canonical metric formulas, units, annualization/risk-free assumptions, return-vs-PnL basis, and the current CAGR/net-PnL semantic mismatch. |
| Security/product authority | Password/MFA/email-verification/session policy; rate thresholds; OHLC writer/admin model; CSV/body limits; agent-context scope; upload quota/retention. |
| Legal/privacy authority | Export scope and response process; erasure/retention exceptions for shared/financial records; organization ownership transfer; backup/media deletion timelines and audit evidence. |
| Provider/deployment authority | Production host/provider, ingress/DNS/TLS, secrets, database roles, CI/deploy credentials, backup destination/encryption/retention/RPO/RTO, monitoring vendor, alert thresholds, and on-call destination. |
| GitHub repository authority | CI installation, protected branches, required checks, and release/deployment permissions; none can be inferred from local files. |

## Ordered bounded roadmap

This roadmap closes the audited blockers in dependency order. It deliberately does **not** claim that completion alone makes the entire application production ready; a final deployment-specific security, data, and operational acceptance review is still required.

### P0 — Stop unsafe or broken paths before broader release

1. **Remove or repair the stale Performance import control.** Send explicit `source_timezone` and the same account context as Tradelog, or hide the control until the shared import flow is used.
2. **Protect shared OHLC mutations.** Require an explicit admin/service role for import and clear; add application and ingress body limits.
3. **Align the upload volume path.** Mount the named volume at the actual `/app/apps/api/uploads` write root; add a replacement-container persistence check.
4. **Disable the development password-recovery response in production.** Do not return reset secrets or account-existence signals.

**Exit evidence:** focused API tests for auth/role/body limits; browser check for the surviving import path; container replacement preserves media; production config cannot expose the dev recovery response.

### P1 — Make imports auditable, reconcilable, and reversible

1. Add an immutable import-batch model with owner/account/org scope, provider, source timezone, original filename/hash, parser version, timestamps, actor, and status.
2. Add a non-writing preview endpoint that returns normalized rows, validation results, duplicate/correction decisions, and totals.
3. Replace silent drops with an explicit reconciliation result: source, accepted, rejected, duplicate, and skipped counts plus row-level reason codes.
4. Commit accepted rows atomically against the batch; catch duplicate races and return deterministic outcomes.
5. Add an authorized batch rollback endpoint with personal/org role checks, downstream-reference rules, audit trail, and restore/reimport guidance.

**Exit evidence:** route and PostgreSQL integration tests cover preview non-mutation, partial/atomic policy, concurrent duplicates, cross-tenant denial, exact-batch rollback, and count/amount reconciliation.

### P2 — Prove broker and PnL correctness

1. Define the supported-broker matrix; mark other parsers experimental or remove them from production selection.
2. Check in redacted, provider-authorized fixtures for normal trades, fees/commissions, funding/swap, multi-leg partial closes, still-open residuals, corrections, unsorted exports, malformed rows, and DST boundaries.
3. For every provider, assert output row identity, quantity, entry/exit instants, gross, each cost component, net, cumulative order, and totals against the authoritative statement.
4. Resolve CMC financing sign/allocation and the provider-ID model before enabling production use.

**Exit evidence:** broker-by-broker fixture tests and signed-off reconciliation totals; no silent coercion of malformed finance data to zero.

### P3 — Build the journal as a typed product

1. Model notes, setup tags, mistake tags, and screenshot attachments with explicit user/account/org ownership and authorization.
2. Reuse hardened media principles, but add journal-specific quota, storage, retention, deletion, and backup behavior.
3. Define trading-day timezone/session boundaries and typed plan fields.
4. Implement adherence rules/attestations and a review state machine with reviewer identity, history, sign-off, and reopen semantics.
5. Add a human-facing create/read/update/review UI and scoped analytics/filtering.

**Exit evidence:** API authorization/history tests, attachment lifecycle tests, timezone-boundary tests, and browser E2E for plan → execution review → signed review.

### P4 — Close account, privacy, and abuse-control gaps

1. Replace recovery with hashed one-time tokens, enumeration-safe responses, approved email delivery, expiry/reuse/concurrency tests, password policy, session revocation, and notifications/audit.
2. Enforce rate limits for login, registration, recovery, public profiles, imports, and expensive analytics; define proxy/application ownership and observable 429 behavior.
3. Add session/device inventory and revoke-one/revoke-all if approved by policy.
4. Add comprehensive, re-authenticated export with scoped manifests and expiring delivery.
5. Add deletion/erasure workflows with shared-data ownership transfer, retention exceptions, media cleanup, backup expiry, and PostgreSQL cascade/orphan tests.
6. Resolve agent-context authorization to the approved assigned-account/operator/all-org policy.

**Exit evidence:** abuse tests, security route matrix, export manifest tests, deletion reconciliation, PostgreSQL integration tests, and legal/product sign-off.

### P5 — Make analytics explainable and fresh

1. Publish approved metric definitions/formulas/units/assumptions in an API/UI glossary; fix formula/label mismatches first.
2. Add import/calculation provenance and freshness metadata by account/scope.
3. Implement saved-filter presets with approved user/org sharing semantics.
4. Extend drilldown only for explicitly approved KPI dimensions; preserve the working timing/calendar path.

**Exit evidence:** quant-approved golden tests, freshness watermark tests, saved-filter authorization tests, and browser interaction tests.

### P6 — Establish release and recovery operations

1. Declare pinned backend test dependencies and commands; add a frontend test script.
2. Add CI gates for backend tests, web tests, lint, production build, migration graph/up/down checks on disposable PostgreSQL, container builds, and authenticated browser smoke/E2E.
3. Implement encrypted off-host PostgreSQL and media backups with retention, failure alerts, and a documented restore procedure.
4. Perform and record a full destructive restore drill that reconciles database rows and media.
5. Add structured/correlated logging, metrics/tracing/error capture, external health polling, dashboards, SLOs, actionable alerts, and an owned on-call route.
6. Validate Compose/provider topology, the external network, TLS/ingress, secrets, least-privilege DB roles, migration ownership, rollback, and production cookie settings.

**Exit evidence:** required green CI checks, a successful timestamped restore drill meeting approved RPO/RTO, externally observed alerts, and deployment-owner sign-off.

## Release boundary

Until at least P0, P1, P2, P4, and P6 exit evidence is complete, the application should not be represented as production-ready for broker import, financial records, account recovery, privacy obligations, or recoverable operations. Journal readiness additionally requires P3; explainable analytics requires P5.
