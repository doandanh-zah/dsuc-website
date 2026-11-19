# Backend takeover checkpoint — 20/11/2026

This is a resumable execution checkpoint, not Backend release acceptance. Re-fetch GitHub/Supabase before acting.

## Repository and merged work

- Verified main: `093bafa95fc04126c1d3871956f309a69ed79cdd`. No direct main push.
- PR #81 merged as `335be2d11047a206c350e8f12b158d9bde259da3`: owner-approved available-session exception, new Supabase ref and takeover gates.
- PR #80 merged as `6fe73f1980fd7700a017e4a7ba6c22cb9fa906ec`: 77-operation inventory and QA acceptance matrix. Exact-head API/hygiene passed; parent independently reran 267 local injected HTTP checks.
- PR #82 merged as `ce3a438`: reviewed modular router, typed query/transaction interface, malformed/encoded admin path guards. Exact-head API CI on PostgreSQL 16: **27 passed, 0 skipped**, lint/typecheck/migration/build passed, hygiene passed. No new business operation.
- PR #72 remains closed without merge; saved branch stays `26846877bf764738bce3851326f95ad48bf5e8a6`. Issue #73 records its procedural abandoned/unreviewed status; no technical rejection reason was recorded. Do not restore it over reviewed #82.

## Actual sessions and file ownership

| Session | State at checkpoint | Branch / issue / PR | Ownership |
|---|---|---|---|
| CORE-01 | Completed, merged | `be/router-review`, #73, #82 | app/server/security and route registry/types; no longer editing |
| DB-01 | Completed and merged; retained sole migration ownership for future changes | `be/supabase-db`, #77, #83, HEAD `7ca092bddc00483dfdb450296046287fae5c0ebd` | Sole migration owner, DB pool, migration readiness, DB tests and API DB CI |
| QA-01 | Completed, #85 merged | `be/qa-coverage-modes`, #84, #85, HEAD `de82705ae17eab3f67472cc35193db63b1372ddf` | Coverage scripts/docs; no domain or DB edits |
| BE-01 | Active implementation after #83 merged | `be/profile-projects`, #75, PR not yet opened | profile module/features/tests; authorized isolated auth.test.ts fixture update |

| BE-02 | Active implementation | `be/member-directory`, #76, PR pending | Members module/helpers/tests only |
| BE-03 | Active implementation | `be/public-content`, #74, PR pending | Public content module/helpers/tests only |

Each active task has a real independent execution session and worktree. The three active feature sessions cannot edit shared schema/core files. Module workers must not edit app/server/routes index/types or shared migrations.

## Database and CLI

- New **dsuc-website**, ref **`qhjlstvpybbkzfcojthg`**, organization `vercel_icfg_J2eRYgij5xrnJZx4KBsyLOwU`, Singapore `ap-southeast-1`, PostgreSQL **17.12.0.000**, independently ACTIVE_HEALTHY. Organization Free quoted **$0/month**.
- `dsuc-lab` independently absent from project list. Unrelated `thezah` has not been modified. Privy remains identity authority.
- CLI **3.2.0** downloaded from official release and SHA-256 verified. v3 hosted commands require `--remote` and `--yes`; stdin closed, phase timeouts and output redaction in DB PR.
- Scoped token created with explicit owner approval: only new project, seven-day lifetime, Project Settings and Connection Pooling read capabilities. Saved outside Git with file 0600 and directory 0700. API token read against exact new project returned 200. Credentials never belong in this document.
- Owner chose to retain the database password provided in the takeover conversation; configure only the private runtime environment. No password rotation was performed by the session. Treat production credential rotation as a remaining acceptance item.
- Canonical migration under review: `20261119175551_initial_private_schema.sql`. **23 business tables + internal write_guards table**, private `dsuc`, all RLS, no Data API role schema/object access; fixed function search paths, immutable audit/award history including TRUNCATE. Old runner becomes read-only CLI history check; no duplicate SQL source.
- QA independently reproduced a seven-visible-stats race at REPEATABLE READ in B1; singleton row update fixed RC/RR/Serializable, and regression added. QA also reproduced effective host-query override disabling remote TLS; DB PR now rejects routing overrides and tests effective pg.Client options.
- DB #83 integrated local verification: actual CLI apply/no-op on fresh PostgreSQL 15, **36/36 tests, 0 skips**, API lint/typecheck/build passed. Exact-head CI on **PostgreSQL 17.12** independently confirmed the same 36/36 result before #83 merge at `d154f167b32e01c21c690a0e60d70ba17a1b9242`.
- **Hosted CLI dry-run, apply and migration history comparison passed**, using verified TLS and closed stdin. Version `20261119175551` is present on the new project. Hosted CLI SQL lint: no schema errors. CLI advisor phase returned a structured permission error (token deliberately lacks advisors_read); wrapper correctly returned nonzero and identified that the push had already completed.
- Security/performance/health advisors were then run through the approved connector: **no WARN/ERROR**, 24 security INFO for intentionally policy-free deny-by-default RLS, 38 performance INFO for fresh unused indexes, no health finding. Keep the private schema unexposed and do not add permissive policies to silence INFO. Reference: https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy .
- Real Node API pool connected through the new project's pooler with certificate/hostname verification; inspected encrypted and authorized TLS socket, PostgreSQL 17.12, 24/24 RLS tables, matching migration. SET ROLE read denial passed for anon/authenticated/service_role. Actual createApp health over loopback backed by hosted PostgreSQL returned exact 200 health response. This is **not** HTTPS staging or real Privy acceptance.

## API / FE / release boundary

- Main has **2/77 implemented operations**, `GET /health` and `POST /auth/session`; **0 operations verified at staging HTTPS**. Empty registered modules do not count as handlers.
- No Render API deployment, live Privy token/OAuth acceptance, FE browser→API→database smoke or Playground devnet program has been verified. Production FE stays `NEXT_PUBLIC_API_MOCK=1`.
- Issue #68 received the factual new-project/coverage checkpoint. Existing FE staging auth harness is ready only once real HTTPS origins, migrated DB, deployed SHA and approved operator account/session are supplied.
- QA #85 separates inventory freshness from the strict injected runtime probe so future handlers cannot be promoted based on errors or declarations alone. Domain tests and reviewed persistence/ownership behavior remain required.

## Exact next actions

1. Record final hosted no-op/dry-run and actual Data API HTTP denial results, then close #77 only with the complete P0 evidence (CLI advisor permission limitation remains documented).
2. Intake feature PRs from BE-01/02/03, inspect exact-head CI and real PostgreSQL success/privacy/ownership tests, then merge and update operation declarations.
3. Keep shared auth tests isolated via false route registry. Membership-changing handlers use `pg_advisory_xact_lock(hashtextextended('dsuc:membership',0))` before row locks; Admin must use the same lock ordering.
4. Missing handle/member_number means an approved profile is not published to the directory; never invent a member number. Reserve handle `featured` because it collides with the contracted featured-list route. Public department leads return email:null and active approved counts. No feature schema changes without DB-01.
5. Continue Academy #52, Admin #53, badges #54, courses #55 and isolated Playground #56 by dependencies; all77 operations need audit.
6. Choose/confirm staging infrastructure as needed, quote any nonzero cost and stop that action for owner approval. Never modify unrelated services or claim live test success from local fixtures.

Rollback: revert API deployment to a known compatible revision; schema changes need reviewed forward correction and backups. No hosted reset, destructive history repair or production mock switch is authorized by this checkpoint.
