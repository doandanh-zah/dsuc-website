# Backend → Frontend integration handoff — 19/11/2026

> **Cập nhật ngày 20/11/2026:** B2 Auth/RBAC đã **merge** qua [PR #67](https://github.com/doandanh-zah/dsuc-website/pull/67), commit `4f57aa1`; cả API (15/15 tests), Web, OpenAPI và commit-hygiene đều đạt. Các mô tả “B2 chưa merge” bên dưới là *lịch sử của bản 19/11*. Đọc [checkpoint B2 mới nhất](BE-FE-B2-CHECKPOINT-2026-11-20.md) trước khi tích hợp. Staging #68 và OAuth thật vẫn chưa thực hiện; production giữ mock.


Repository: `doandanh-zah/dsuc-website` · target UI: `apps/web` · target service: `apps/api`. **Use `contracts/openapi.yaml` and `docs/ENDPOINTS.md` as the canonical API contract**, not temporary mock comments.

## Verified implementation state

| Layer | State | Evidence |
|---|---|---|
| FE navigation, Auth UI, HOME, Profile, Members, Projects, Academy, tests, Playground, certificate verify, Admin | Built primarily against mocks and HTTP fixtures | FE merged PRs #34, #38–#48, #58–#59; `docs/STATUS-fe.md` |
| API contract | **77 operations / 57 paths**; schema validation CI passed | PRs #33, #50, **#60** |
| B1 API runtime | **Merged**; `apps/api/`, Node 22/TypeScript, `pg`, 23-table PostgreSQL migration, initial tests | **PR #61**, issue #20 closed |
| API and database CI | **Passed** frozen install, typecheck, migration, tests, API build and web build | PR #61 GitHub Actions (`api`, `web`, `commit-hygiene`) |
| Real API endpoints | **Only `GET /health` implemented** (200 when database works; 503 when DB is down) | `apps/api/src/app.ts`; all other paths return 404 |
| B2 Auth/RBAC and B3–B6 feature handlers | **Not implemented** | Issues #21, #51–#56 remain the next execution steps |
| Render deployment / `api.dsuc.website` | **Not verified or deployed from this task** | `apps/api/render.yaml` is optional only; DNS, TLS, DB secrets and staging still require setup |

Do **not** claim the 77 contract operations are available. Do **not** set `NEXT_PUBLIC_API_MOCK=0` site-wide on production yet; FE's 12 HTTP smoke tests use a fixture, not a real Privy-verifying or database-backed API. The B1 migration was tested only with **disposable PostgreSQL 16 in GitHub Actions**, not production.

## Current executable behavior

| Request | HTTP | Exact JSON result |
|---|---|---|
| `GET /health` with DB available | 200 | `{"status":"ok","service":"dsuc-api"}` |
| `GET /health` with DB unavailable | 503 | `{"error":{"code":"service_unavailable","message":"Service unavailable"}}` |
| `POST /health` | 405 | `{"error":{"code":"method_not_allowed","message":"Method not allowed"}}` |
| Any **not-yet-implemented** path, including `/auth/session` | 404 | `{"error":{"code":"not_found","message":"Resource not found"}}` |

API health intentionally requires a working database. Until B2, do **not** use the 404 from `POST /auth/session` as an authentication result; the handler is simply absent.

## Contract to preserve when B2/B3 go live

1. **Bootstrap first:** FE sends `Authorization: Bearer <Privy access token>` to `POST /auth/session` with no client-provided identity. Return HTTP **200** with **`{user: Me, isAdmin: boolean}`**; FE waits for this before other protected requests. Verify token signature, expiry and correct Privy App ID; first login creates `community`, subsequent login preserves approved role/position. Never trust role, DID, member number or wallet in request body. 
2. **Admin authorization:** `role=member` **AND** `position` is `president`, `vice_president` or `corelead`. `mentor`, `community`, `media_lead` and ordinary member are **not** admin. `isAdmin` in bootstrap must match the server-derived user; every `/admin/*` endpoint enforces this again server-side.
3. **Error policy:** invalid/missing token → **401**; a valid but locked account → **403 `account_locked`**, including `POST /auth/session`; authorization denial / locked chapters → **403** with specific codes. FE retries one token refresh on 401, not on 403. The contract for `POST /auth/session` now declares **403** (PR #60).
4. **Response fidelity:** no `{data:...}` wrapper. Required nullable fields must be present as `null`; do not send extra keys where schemas say `additionalProperties: false`; timestamps are UTC ISO 8601, counters are integers; `DELETE` 204 returns an empty body. Error envelope is `{error:{code,message,field?}}`.
5. **Cursor fidelity:** `next_cursor` is an opaque string or `null`, never page/offset; server filters before paginating and orders with stable tie breakers. `GET /members` filter is **`dept`**, while `GET /admin/users` filter is **`department`**.
6. **Privacy:** `GET /members` lists approved `member` or `mentor` only; public member detail has `solana_address=null` when `show_wallet=false` and excludes private badges. All project/progress/attempt/certificate requests are owner-bound to the verified bearer identity.
7. **Academy:** `GET /courses` and lesson routes expose only published/visible content, respect `members_only`, progress and chapter locks. Server grades attempts and limits timing, retries and cooldown; certificates are issued exactly once per eligible user/course. **Correct answers, explanations and hidden official tests are never returned to learner APIs, including after submit; nullable `correct_answer`/`explanation` are `null`.** PR #60 updates both the contract and docs.
8. **Public operations:** exactly five GET routes require **no bearer**: `/health`, `/public/stats`, `/public/partners`, `/departments` and `/certificates/{code}`. `/members` and Academy stay protected. For public certs, respond only with `VerifiedCertificate` fields; code `DSUC-XX-XXXXXX`, unknown 404, revoked 200 + `status=revoked`. FE verification metadata/share cache should account for revocation latency.
9. **HOME composition:** `GET /members/featured` (curated), `GET /courses?limit=3`, `GET /me/learning`. The nested `LearningItem.course` is exactly `Course`, not `CourseSummary` with extras.
10. **Transport:** FE times out after 15 seconds including token acquisition. Do not put long-running Playground grading inside a normal request until an asynchronous status/polling contract has been approved. Backends never hold or sign with embedded wallet private keys; SOL/USDC withdrawals are client-signed.

## Staging acceptance gates and suggested FE reconnect sequence

| Gate | Backend must prove with real PostgreSQL + token/fixtures | FE action |
|---|---|---|
| B1 (complete) | API build, migrations repeatable, `GET /health` 200/503 | **No FE production switch**; optional infrastructure-only health check once staging exists |
| B2 (#21) | Privy token verification (valid/invalid/expired/wrong app), first-login upsert, locked-account 403, admin guard | Run FE auth bootstrap against **staging**, verify 401 refresh/logout and 403 locked flow; keep other UI mocked |
| B3 (#51) | `/me`, project owner isolation, Members/featured/privacy, public stats/partners/departments, pagination | Connect Profile/Members/Projects/HOME subsets in a controlled staging configuration; test multi-device persistence |
| B4 (#52) | Published courses, lesson answer grading, timed attempts/cooldowns, progress, certificate issue and public verify | Switch Academy/verify only after server checks pass; don't accept fixture-only correctness |
| B5a/b/c (#53–#55) | Admin roles/user locks/departments/audit, badge awards/history, draft/published course isolation | Enable Admin after transactions, RBAC and audit have passing tests |
| B6a (#56) | Isolated devnet grader with real program ID and official tests | Enable Playground submit only with server-authoritative acceptance |
| Release | CORS/HTTPS/DNS, Render DB backups, secrets rotation, realistic E2E | Switch production `NEXT_PUBLIC_API_MOCK=0` only when every visible release flow works; have rollback to mock/maintenance |

### FE staging configuration (not active yet)

- Set `NEXT_PUBLIC_API_URL` to an **actually verified** HTTPS staging API origin (do not assume `https://api.dsuc.website` works before deployed and TLS checked).
- Only in a controlled staging build, set `NEXT_PUBLIC_API_MOCK=0` **after** its required handlers exist. Client must never send a Privy bearer token to an arbitrary caller-provided URL.
- Backend CORS allowlist should explicitly include the staging/production FE origins and headers `Authorization`, `Content-Type`; avoid wildcard with credentials.
- Test signed-in HOME → Profile edit → Members → own Projects → Academy complete/submit → certificate verify, plus 401 refresh, 403 account_locked, 403 lesson_locked and Admin deny, 409 handle collision and 422 field errors. Test desktop/mobile, re-login and a second device.
- A real OAuth/Privy app, wallet linking/embedded Solana provisioning, Render production DB, DNS and mainnet withdrawals were **not** tested in B1. Rotate the previously shared Privy secret before production.

## Remaining FE ↔ BE coordination

- **B2**: implement the documented `POST /auth/session` contract and locked user behavior before real login testing; synchronize embedded Solana wallet address server-side with verified Privy linked accounts (never trust external wallet alone).
- **B3/B5a boundary**: B3 owns GET public stats/partners; B5a should own the **eight** Admin CRUD operations under `/admin/site_stats` and `/admin/partners` and enforce the same constraints as generic table CRUD. This is explicitly highlighted in the FE handoff; do not leave eight routes unassigned.
- **Certificate revocation**: reading revoked status exists in OpenAPI, but an Admin revocation endpoint/UI is **not yet approved**. Do not invent or claim it exists; agree on operator audit and FE cache invalidation before supporting revocation.
- **Answer disclosure**: the uploaded FE handoff takes the stricter policy of never returning solutions; PR #60 resolves the older `docs/ENDPOINTS.md` contradiction.
- **OpenAPI health 503**: B1 runtime uses 503 on DB outage; documentation/contract should declare this response. Additive contract fix required (see accompanying PR).
- **Privy/FE smoke**: FE PRs #58/#59 changed session and navigation, but GitHub CI B1 only validated compilation, DB migration and local health; real OAuth, Admin authorization, timeout, data persistence across devices and Playground grading require additional acceptance tests.

Source note: the uploaded FE handoff file ends at the heading “4.4 Admin, nội dung trang chủ và audit” and contains no subsequent section text. For those Admin requirements this report also refers to `docs/STATUS-fe.md`, `docs/DECISIONS.md` and the checked-in FE client types under `apps/web/lib/admin/`.

**Status:** B1 merged, B2–B6 implementation outstanding; FE production remains mock. This report should be updated per module PR before enabling real integration.

## B2 implementation checkpoint — 19/11/2026

This section is an update **after** the B1 handoff above. **PR #67 is open, not merged or deployed.**

- Backend code on `be/auth` now implements `POST /auth/session` using the official server-side Privy SDK pinned to `@privy-io/node@0.34.0`, fetches trusted linked accounts, performs PostgreSQL `privy_did` upsert and returns direct `{user,isAdmin}`. It never trusts DID, email, role, position or wallet from request body. It only syncs `solana_address` from a Privy embedded **Solana** wallet, not an external wallet. Missing embedded wallet remains null.
- The B2 boundary validates bearer tokens, refuses locked accounts (403 `account_locked`), distinguishes invalid/expired tokens (401) from Privy/DB failure (500), requires admin role **and** position, and supports OPTIONS/CORS for an exact origin allowlist. Only `GET /health` exists on `main`; business endpoints remain unimplemented until subsequent PRs.
- The B2 API GitHub Action passed **14/14 tests, 0 skip**, including real disposable PostgreSQL 16 migration/upsert/concurrency/first-admin audit, HTTP auth/permissions/CORS tests, lint/typecheck/build. The identity verifier is injected as a fake during tests; **no real Privy OAuth/token, production CORS, or live Render DB was used**. The operator bootstrap command was tested on a disposable account, not run against production.
- B2 PR #67 has not passed the overall required checks: the `web` job fails on the pre-existing stale `apps/web/lib/api/learner-contract.json` snapshot on `main` following contract PR #60. It is not changed by B2. The owning FE transport PR #64 is a **draft** and reports the snapshot synchronized; the FE team has been notified via PR comments. Backend will not edit `apps/web` or claim B2 merged until review/checks are resolved.
- Render workspace `gimmeidea-test` was checked: unrelated services exist, but no dsuc-website-api or PostgreSQL instance is provisioned. **Issue #68** tracks owner-approved staging setup and exact handoff fields (HTTPS URL, CORS allowlist, Privy App ID/environment, deploy SHA, migration status, safe test roles and running endpoints). No service, DB or paid plan was created during B2.
- FE should keep production `NEXT_PUBLIC_API_MOCK=1`. After FE snapshot PR merges and B2 CI is rechecked/merged, the first staging acceptance is a real bearer `POST /auth/session` and protected-route 401/403 matrix. B3 Profile/Members and B4 Academy remain separate gates.

B2 links: [Implementation PR #67](https://github.com/doandanh-zah/dsuc-website/pull/67), [Auth issue #21](https://github.com/doandanh-zah/dsuc-website/issues/21), [FE snapshot PR #64](https://github.com/doandanh-zah/dsuc-website/pull/64), [Staging issue #68](https://github.com/doandanh-zah/dsuc-website/issues/68).
