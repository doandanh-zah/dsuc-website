# BE → FE B2 integration checkpoint — 20/11/2026

**Status:** B2 authentication code **merged into `main`**, but **no staging deployment or live Privy/OAuth acceptance**. Production FE must keep `NEXT_PUBLIC_API_MOCK=1`.

## Verified GitHub references

| Item | Verified state |
|---|---|
| FE baseline used for B2 integration | `35bdb1f264451a9bba2697694f933607a6decc1e` (FE PRs #64/#65/#63/#66/#70 merged) |
| B2 PR | [#67](https://github.com/doandanh-zah/dsuc-website/pull/67) — **merged** |
| B2 merged implementation commit | `4f57aa1563e1bacbcb8f77e6b42c81e92647e9a5` |
| Final B2 PR head validated by CI | `6a2af994b83cc18edbcf173010e10dea31a4999d` |
| GitHub Actions at final head | `api` **success**; `web` **success**; `api-contract` **success**; `commit-hygiene` **success** |
| API tests | **15 passed, 0 failed, 0 skipped**, including database bootstrap failure regression |
| Environment | **None deployed**: no `dsuc-website-api` or dedicated PostgreSQL in selected Render workspace |
| Next requirement | [Staging issue #68](https://github.com/doandanh-zah/dsuc-website/issues/68) — owner-approved HTTPS API + isolated PostgreSQL, real Privy session checks |
| Canonical contracts | `contracts/openapi.yaml`, `docs/ENDPOINTS.md` and `docs/FE-STAGING.md` |

## FE blocker resolution

- FE has merged PRs #64, #65, #63, #66 and #70. The learner contract snapshot and `error.field` are synchronized; **no additional FE snapshot change is needed for B2**.
- Backend rebased its changes onto this FE baseline, without touching `apps/web/`, and added a regression test for the mismatch raised by FE.
- **`POST /auth/session` now returns HTTP 500** `service_unavailable` for database failures, matching OpenAPI, and HTTP 500 `identity_unavailable` for Privy identity service failures. An invalid/expired token is 401; a valid but locked account is 403 `account_locked`. `GET /health` keeps HTTP 503 for database unavailability. Oversized bootstrap requests respond 400 `invalid_request`.
- The new B2 commit passed Web CI against the merged FE snapshot, so the earlier red Web CI on PR #67 has been resolved. No merge commit or direct push to `main` was used.

## Actual API surface after B2

The code implements **two operations**; the remaining OpenAPI endpoints are contracts for B3–B6, **not** runnable business handlers.

| Method and path | Auth | Verified implementation | Response / limitation |
|---|---|---|---|
| `GET /health` | None | B1 implemented + B2 unchanged | 200 `{status:"ok",service:"dsuc-api"}` if Postgres reachable; 503 otherwise |
| `POST /auth/session` | Verified Privy Bearer | B2 merged, unit/CI tested | 200 **`{user:Me,isAdmin:boolean}`**, 401 invalid token, 403 account_locked, 500 identity/database failure; **not tested against real Privy yet** |
| `GET /public/stats`, `GET /public/partners`, `GET /departments`, `GET /certificates/{code}` | None | **Not implemented** | 404 until public B3/B4 handlers merge |
| `GET/PATCH /me`, Members, Projects, HOME, Academy, Admin CRUD, badges, Playground | Privy Bearer / Admin as required | **Business handlers not implemented** | Shared Auth/RBAC boundary exists; an initialized, authorized user reaches 404; unauthorized users get 401/403 as applicable |

Auth rules on the server:

- Only the Bearer token is trusted for identity. Backend verifies Privy App ID, expiry and token before retrieving linked accounts from the Privy server API.
- First login creates a `community` user in PostgreSQL; repeat login preserves existing approved role and position. Client-sent DID, email, role, `isAdmin`, and wallet address cannot grant privileges.
- `isAdmin` is true only when `role=member` **and** `position` is `president`, `vice_president` or `corelead`. Mentors and `media_lead` are not admin.
- Only a verified **embedded Solana wallet** is stored as `solana_address`; external-wallet sign-in alone yields `null` until a genuine embedded wallet exists. Provisioning for external-wallet logins still needs an E2E check with FE.
- Locked users get 403 `account_locked` at session bootstrap and protected routes. Backend has exact-origin CORS and OPTIONS preflight with Authorization and Content-Type allowed.
- A trusted operator-only command can bootstrap the **first** administrator with an audit record; this was tested using disposable DB fixtures, never run against a live account.

## Backend verification versus real-world verification

| Check | Verified on B2 PR | Still missing |
|---|---|---|
| Node 22/pnpm frozen install, lint/typecheck and API build | PASS | — |
| PostgreSQL 16 migration, concurrent user upsert, audit bootstrap | PASS on ephemeral CI DB | Staging migrations, real users, persistence across devices |
| 401/403/500 boundaries, roles, CORS and account state | PASS with injected fake Privy verifier | Real signed/expired/revoked token, actual frozen account, browser/CORS under HTTPS |
| Frontend Web CI and OpenAPI snapshot compatibility | PASS | Browser → real API → PostgreSQL end-to-end |
| Privy embedded Solana wallet selection | Unit-tested classification | Actual wallet provisioning after external-wallet sign-in |
| Render staging, DNS/TLS and secret rotation | NOT RUN | Owner/infra operator must approve and provision staging |

## Action requested from FE

**Nothing further is required to fix PR #67 or the snapshot.** Prepare staging `auth` mode already documented in `docs/FE-STAGING.md`; do not claim that it has run yet.

After Issue #68 supplies an **actual** HTTPS FE staging origin, API URL, public Privy App ID/environment, deployed commit SHA, CORS allowlist, migrated database and an approved test-account procedure:

1. Build **staging only** with `NEXT_PUBLIC_API_MOCK=0` and the verified staging API origin. Keep production `NEXT_PUBLIC_API_MOCK=1` (global flag).
2. Run `DSUC_STAGING_MODE=health`; verify browser CORS/OPTIONS. Health passing does **not** establish authentication.
3. Use `DSUC_STAGING_MODE=auth` with an operator-provisioned valid Privy test session and user ID. Test bootstrap 200 `{user,isAdmin}`, 1440/390, reload, and stable account/role. The existing FE harness does not create tokens, modify roles or fake responses.
4. Record manual/operator checks separately for expiry/revocation → 401; locked account → 403 `account_locked`; logout/relogin/account-switch and admin role matrix. Do not fabricate or export tokens.
5. **Do not enable** the learner/public/Admin/Playground staging suites until B3/B4/B5/B6 deliver actual endpoints and verified fixture data; 404 in those modules after B2 is expected.

## Next Backend task ownership

- **B3 [#51]:** `/me`, Profile, Members, Projects, HOME, public stats/partners/departments.
- **B4 [#52]:** published Academy, lessons, progress, tests, certificate issue/verify, server-authoritative grading.
- **B5a [#53]:** Admin users, role requests, departments, audit, and all **eight** `/admin/site_stats` and `/admin/partners` management operations.
- **B5b [#54], B5c [#55], B6a [#56]:** badges, course drafts/publish, isolated Playground grader.
- **Staging [#68]:** missing deploy URL/DB/CORS/test account handoff. No production feature switch is authorized by the B2 code merge.

**Release guard:** `NEXT_PUBLIC_API_MOCK=0` is a whole-site switch. Its deployment is unsafe until all release-visible B3–B6 flows have real handler coverage and successful browser/DB tests.
