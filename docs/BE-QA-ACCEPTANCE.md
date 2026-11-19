# Backend QA acceptance gates

QA baseline: `580b1d96940e85f4e8dc6adbac005a546571eca5`, checked 20/11/2026 (Asia/Ho_Chi_Minh). This document prepares acceptance for staging gate [#68](https://github.com/doandanh-zah/dsuc-website/issues/68). It does not deploy infrastructure or authorize production mock-off.

## Evidence boundaries

The [operation inventory](BE-OPERATION-COVERAGE.md) distinguishes reviewed implementation declarations from operations awaiting review. Inventory `--check`/`--write` do not execute application code. Its separate `--probe` uses the actual HTTP listener with injected identity, account and database doubles; this B1/B2 fixture lane must not be made a feature-wide CI gate before domain fixtures exist. A route registry entry or an authentication denial cannot promote an operation to implemented status. A valid business request and its persistence, ownership and failure tests must be reviewed before promotion.

| Layer | Baseline evidence | Still required |
|---|---|---|
| Contract inventory | All 77 operations enumerated; 2 declared handlers, 75 deliberate `404 not_found` dispatches | Update the declaration and success fixtures with each reviewed domain implementation |
| Shared HTTP guard | 267 local requests exercise declared success, missing-token 401, locked-account 403 and nonadmin 403 where applicable | Signed real Privy tokens, issuer/audience/expiry/revocation, real account state and deployed CORS |
| API compile | API lint and build passed using Node 22 and frozen API dependencies | Exact PR-head CI and post-merge validation |
| FE staging harness | 20 Node precondition/request-boundary checks passed | Actual HTTPS FE/API staging, operator login and browser flow results |
| Database | No live database acceptance performed by this QA task | Canonical CLI migrations, advisors, restricted grants, real API-to-PostgreSQL queries and persistence |
| Deployment | No staging URL or live deployment verified by this QA task | Revision, TLS, origins, health and rollback evidence from deployment owner |

Passing inventory checks says the reviewed declarations match the table and contract. Passing the explicit baseline probe separately confirms only its injected local dispatch expectations. Neither is an endpoint completion percentage, a JWT verification result, a database test, a production check or a successful staging smoke.

## Domain acceptance matrix

Every row below is an acceptance requirement, not a claim it has passed. Tests use disposable fixtures in an isolated database; real-service checks have separate evidence and no production account mutations.

| Scope / owner | Required positive evidence | Required negative / concurrency evidence |
|---|---|---|
| Database / DB-01 | CLI dry-run then apply to approved new ref; migration history matches; all required tables, foreign keys, indexes and unique constraints; actual API readiness and persisted user read | Fail fast on missing secrets/wrong ref; no password prompt; anonymous/authenticated Data API cannot access users, Privy identifiers, answers, attempts, roles or audit; advisors reviewed; no legacy runner double-apply |
| Core / CORE-01 | Exact method/path dispatch after shared auth; public access limited to five GET operations; UTF-8 path/query handling | Wrong method, unknown path, encoded separators and malformed encoding cannot broaden public/admin access; account lock and role/position checked before handlers; exceptions return sanitized errors |
| Profile and projects / BE-01 | Me whitelist, stable nullable fields, project CRUD and order persist across reload/API restart | Cross-user reads/mutations rejected; privilege/DID/wallet fields rejected; handle unique under concurrent claims; bad URL/tag/length and unknown fields rejected |
| Members / BE-02 | Member/mentor directory search, filters, stable opaque cursor, curated featured members | Never include community or locked accounts; no email/DID/hidden badge leakage; wallet null when show_wallet false; cursor filters and tie-breaking do not leak or duplicate rows |
| Public content / BE-03 | Visible ordered statistics/partners, maximum six stats, valid department options, empty arrays supported | Hidden rows absent; public `Department.lead.email` must be `null` (or `lead` itself `null`) even when the staff account has an email; no private staff contacts; invalid logo URLs/SVG rejected at write boundaries |
| Academy / BE-04 | Published catalogue, lesson access, NFC/text normalization, server-side grading, progress and unique course certificate | Draft/hidden/members-only/locked content inaccessible through every direct ID path; correct answers, explanations and hidden tests absent before and after submission; forged correctness/progress/client_results ignored |
| Attempts / BE-04 | Resume, autosave, reload, server deadline, cooldown, retry and idempotent submit | Other user's attempt inaccessible; concurrent start yields one open attempt; concurrent submit cannot double-count progress/certificate; expiry uses saved answers/server clock; exhaustion and Retry-After correct |
| Certificates / BE-04 | Opaque unique code, valid/revoked/unknown cases, certificate.enabled=false honored | Public projection contains no email, wallet, Privy DID or internal user ID; repeated final pass cannot issue duplicates; revocation behavior and FE cache freshness documented |
| Users/roles/departments / BE-05 | Admin member+authorized position, approval/rejection, lock/unlock, Media lead synchronization, read-only audit | No self-review/self-lock/self privilege change; last-admin protection survives concurrent demotion/locks; stale decision 409; department constraints; every write and audit commit or roll back together |
| Generic/admin content / BE-05 | Fixed table/column allowlists, typed validation, stable pagination, exact eight homepage CRUD operations | SQL/table/filter injection rejected; generic CRUD cannot bypass course/badge/content rules; concurrent visible-stat writes preserve six-row cap; deterministic reorder and sanitized errors |
| Badges / BE-06 | Server eligibility with AND conditions; atomic award/revoke, duplicate skip, immutable event snapshots | Hidden badge cannot be awarded; private badge absent from other member profiles; delete with history rejected; concurrent award/revoke cannot double-grant or alter history; audit rollback tested |
| Courses / BE-07 | Draft edits isolated from published snapshot, publish/unpublish, track order, optimistic version | Stale draft 409; cross-course lesson/chapter IDs rejected; invalid publish 422; deleting referenced course/track preserves integrity; all changes audit atomically |
| Playground / BE-08 | Trusted official tests, verified devnet genesis/program/deployment, isolated bounded worker, accepted result persists in Academy | Never execute submitted code in HTTP process; forged client test results and submitted test files ignored; network/filesystem/CPU/memory/time restrictions, worker crash/timeout/replay, mainnet rejection, concurrency and queue bounds |
| API hardening / QA-01 | Contract-shaped JSON, exact-origin CORS/preflight, request limits/timeouts, rate limits, reproducible tests and safe logs | No stack/secret/connection string leakage, request-body exhaustion, auth-header exfiltration or unintended redirect; real 401/403/404/409/422/429/5xx matrix; no skipped tests reported as passes |

## Staging handoff and execution

The deployment owner must supply the exact FE/API **staging HTTPS** URLs, deployed revisions, API base path, approved new database ref and applied migration version, CORS origins, public Privy App ID/environment, approved test account IDs and fixture identifiers. A Supabase project being healthy alone does not prove migrations, secure grants or API connectivity.

Follow [FE-STAGING.md](FE-STAGING.md) without modifying its harness or weakening its request boundary. Build the separate staging Frontend with `NEXT_PUBLIC_API_MOCK=0` and the confirmed API URL; runtime test env cannot change values already embedded in a build. Production stays `NEXT_PUBLIC_API_MOCK=1`.

| Gate | Command / prerequisites | Acceptance scope |
|---|---|---|
| Inventory | `python3 apps/api/scripts/audit-operations.py --check` after PyYAML setup | Contract/table freshness and reviewed declaration evidence paths only; runtime NOT RUN |
| Local baseline probe | `python3 apps/api/scripts/audit-operations.py --probe` after frozen API install, Node 22 and PyYAML setup | B1/B2 injected dispatch only; new domains require their own reviewed success/persistence/ownership tests and fixtures |
| Harness self-check | `node --test apps/web/e2e/staging/harness.check.mjs apps/web/e2e/staging/origin-boundary.check.mjs` | Local preconditions and abort-before-network behavior only |
| Health | `DSUC_STAGING_MODE=health pnpm --filter web test:staging`; `DSUC_STAGING_CONFIRM=staging`, approved API URL; FE URL and mock0 for browser CORS | Readiness 200 plus browser health/OPTIONS at 1440/390 when configured; does not prove authentication |
| B2 auth | `DSUC_STAGING_MODE=auth pnpm --filter web test:staging`; approved FE/API URLs, dedicated existing account, backend user ID, private operator-created storageState | Real SDK Bearer bootstrap/schema/CORS/admin consistency and same account/role after reload on 1440/390 |
| Public | `DSUC_STAGING_MODE=public pnpm --filter web test:staging`; real valid/revoked/confirmed-missing certificate fixtures and real public endpoints | Landing reads and public certificate projection/state without login |
| Learner | `DSUC_STAGING_MODE=learner pnpm --filter web test:staging`; approved account, member handle, exact department key, published course, accessible lesson/test IDs | Real read/navigation flows and owner session; no automatic grading/persistence acceptance from read-only smoke |
| Disposable submit | Only after explicit separate approval in FE-STAGING; `DSUC_STAGING_MODE=submit` and allow-submit marker, nonfinal test with disposable attempt | Consumes one approved attempt; no automatic retry or repeated run, no certificate/mint/admin mutation |

The operator logs into a dedicated provisioned test account through the existing helper. Do not extract a token from the user's browser, print/copy it into arguments, fabricate one, weaken auth or use the personal wallet. Store state only in the existing ignored 0600 staging session directory and never attach it to CI/PR artifacts. Logout/relogin, real expired/revoked tokens, locked account and the admin role matrix require their own operator fixtures/results; positive B2 smoke does not cover them.

## Release evidence and rollback

Record each run's FE/API SHAs, migration version, scope, viewport, passed/failed/NOT RUN counts and reviewed evidence paths. If URL/session/fixture/permission is missing, retain **NOT RUN** and continue independent local work. Do not infer success from test discovery, mock responses, fixtures, contract validity or a green health check.

Before proposing production rollout, review all release-visible operations, real Privy flows, persistence, admin audit transactions, grading/isolation and FE smoke. The deployment handoff must identify the previous API revision, a tested rollback path, database backup/restore procedure and migration compatibility. Do not treat reverting an API deployment as a database rollback, reset a linked database, or run destructive down migrations unattended. Production cost, permissions, credentials and final whole-site mock-off remain explicit owner gates.
