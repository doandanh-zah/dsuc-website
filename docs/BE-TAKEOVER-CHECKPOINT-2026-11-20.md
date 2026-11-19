# Backend takeover checkpoint — 20/11/2026

This is a resumable execution checkpoint, not Backend release acceptance. Re-fetch GitHub/Supabase before acting.

## Repository and merged work

- Verified main: `ce3a438` (full commit obtainable from origin/main). No direct main push.
- PR #81 merged as `335be2d11047a206c350e8f12b158d9bde259da3`: owner-approved available-session exception, new Supabase ref and takeover gates.
- PR #80 merged as `6fe73f1980fd7700a017e4a7ba6c22cb9fa906ec`: 77-operation inventory and QA acceptance matrix. Exact-head API/hygiene passed; parent independently reran 267 local injected HTTP checks.
- PR #82 merged as `ce3a438`: reviewed modular router, typed query/transaction interface, malformed/encoded admin path guards. Exact-head API CI on PostgreSQL 16: **27 passed, 0 skipped**, lint/typecheck/migration/build passed, hygiene passed. No new business operation.
- PR #72 remains closed without merge; saved branch stays `26846877bf764738bce3851326f95ad48bf5e8a6`. Issue #73 records its procedural abandoned/unreviewed status; no technical rejection reason was recorded. Do not restore it over reviewed #82.

## Actual sessions and file ownership

| Session | State at checkpoint | Branch / issue / PR | Ownership |
|---|---|---|---|
| CORE-01 | Completed, merged | `be/router-review`, #73, #82 | app/server/security and route registry/types; no longer editing |
| DB-01 | Active, local validated, exact-head CI pending | `be/supabase-db`, #77, #83, HEAD `7ca092bddc00483dfdb450296046287fae5c0ebd` | Sole migration owner, DB pool, migration readiness, DB tests and API DB CI |
| QA-01 | Active, follow-up PR open | `be/qa-coverage-modes`, #84, #85, HEAD `de82705ae17eab3f67472cc35193db63b1372ddf` | Coverage scripts/docs; no domain or DB edits |
| BE-01 | Active, reading/design only until #83 merge | `be/profile-projects`, #75, PR not yet opened | profile module/features/tests; authorized isolated auth.test.ts fixture update |

Each active task has a real independent execution session and worktree. No other feature worker is claimed active. Module workers must not edit app/server/routes index/types or shared migrations.

## Database and CLI

- New **dsuc-website**, ref **`qhjlstvpybbkzfcojthg`**, organization `vercel_icfg_J2eRYgij5xrnJZx4KBsyLOwU`, Singapore `ap-southeast-1`, PostgreSQL **17.12.0.000**, independently ACTIVE_HEALTHY. Organization Free quoted **$0/month**.
- `dsuc-lab` independently absent from project list. Unrelated `thezah` has not been modified. Privy remains identity authority.
- CLI **3.2.0** downloaded from official release and SHA-256 verified. v3 hosted commands require `--remote` and `--yes`; stdin closed, phase timeouts and output redaction in DB PR.
- Scoped token created with explicit owner approval: only new project, seven-day lifetime, Project Settings and Connection Pooling read capabilities. Saved outside Git with file 0600 and directory 0700. API token read against exact new project returned 200. Credentials never belong in this document.
- Owner chose to retain the database password provided in the takeover conversation; configure only the private runtime environment. No password rotation was performed by the session. Treat production credential rotation as a remaining acceptance item.
- Canonical migration under review: `20261119175551_initial_private_schema.sql`. **23 business tables + internal write_guards table**, private `dsuc`, all RLS, no Data API role schema/object access; fixed function search paths, immutable audit/award history including TRUNCATE. Old runner becomes read-only CLI history check; no duplicate SQL source.
- QA independently reproduced a seven-visible-stats race at REPEATABLE READ in B1; singleton row update fixed RC/RR/Serializable, and regression added. QA also reproduced effective host-query override disabling remote TLS; DB PR now rejects routing overrides and tests effective pg.Client options.
- DB #83 integrated local verification: actual CLI apply/no-op on fresh PostgreSQL 15, **36/36 tests, 0 skips**, API lint/typecheck/build passed. Hosted application and actual API connection are still **NOT VERIFIED** at this checkpoint. Hosted dry-run is being attempted separately; record its actual result before proceeding.

## API / FE / release boundary

- Main has **2/77 implemented operations**, `GET /health` and `POST /auth/session`; **0 operations verified at staging HTTPS**. Empty registered modules do not count as handlers.
- No Render API deployment, live Privy token/OAuth acceptance, FE browser→API→database smoke or Playground devnet program has been verified. Production FE stays `NEXT_PUBLIC_API_MOCK=1`.
- Issue #68 received the factual new-project/coverage checkpoint. Existing FE staging auth harness is ready only once real HTTPS origins, migrated DB, deployed SHA and approved operator account/session are supplied.
- QA #85 separates inventory freshness from the strict injected runtime probe so future handlers cannot be promoted based on errors or declarations alone. Domain tests and reviewed persistence/ownership behavior remain required.

## Exact next actions

1. Finish hosted CLI dry-run with private configured credentials; fail fast without terminal prompts. Do not apply until migration review and exact-head CI pass.
2. Review #83 final diff and CI; merge only when green. Then apply via CLI to new ref, verify history/tables/grants/advisors and API PostgreSQL connection. Do not close #77 before this acceptance.
3. Signal BE-01 to rebase latest main and implement six Profile/Projects operations only. Update auth tests via injected false registry rather than changing shared tests for every feature.
4. Review/merge QA #85; then launch Members (#76) and Public Content (#74) in new worktrees as slots free. No feature schema changes without DB-01.
5. Continue Academy #52, Admin #53, badges #54, courses #55 and isolated Playground #56 by dependencies; all77 operations need audit.
6. Choose/confirm staging infrastructure as needed, quote any nonzero cost and stop that action for owner approval. Never modify unrelated services or claim live test success from local fixtures.

Rollback: revert API deployment to a known compatible revision; schema changes need reviewed forward correction and backups. No hosted reset, destructive history repair or production mock switch is authorized by this checkpoint.
