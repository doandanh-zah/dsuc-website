# Backend orchestrator handoff — 2026-11-22

**Paused at the owner's explicit request, 08:38 Asia/Ho_Chi_Minh.** Preserve work and transfer orchestration; do not infer that Backend is complete. This document supersedes older continuation checkpoints for current state. Refresh GitHub/provider state before taking action.

## Start here

1. Read `AGENTS.md`, `docs/DECISIONS.md`, this handoff, `docs/STATUS-be.md`, `docs/STATUS-fe.md`, `docs/BE-VERCEL-HOSTED-CHECKPOINT-2026-11-22.md`, `contracts/openapi.yaml`, `docs/ENDPOINTS.md` and `docs/FE-STAGING.md`.
2. Fetch main. Last observed main: **`7b6cefd1e8f7b614510f7887214fe2fcbf50ff8e`**, Frontend #148. Do not assume the pins below remain current.
3. Continue the two draft PRs below, preserving their existing branches/worktrees. Review exact heads and current CI. Do not recreate their implementation or repeat passed checks unless changes/failures justify it.
4. Close the specific shared-rate and backup preparation tasks, then coordinate API domain/CORS cutover and representative Frontend release acceptance. Production DNS/mock gates remain in force.

The owner permits available workers and requires real independent sessions, scoped branches/issues/PRs, review and CI. No direct main push. Squash merge only after review/checks, matching the reviewed head. No secret, account identifier, password-bearing URL or bearer belongs in Git or chat. Use the owner's existing Git identity; observe commit/document hygiene.

## Work saved on GitHub

| Work | Branch / issue / PR | Exact pushed head | Current evidence / remaining work |
|---|---|---|---|
| Shared PostgreSQL rate budgets | `be/shared-rate-budgets`, #149, [draft #150](https://github.com/doandanh-zah/dsuc-website/pull/150) | `a1487f0cdc23c7018123d6266203d46ff8e6eca0` | Full local217/217 PASS,0skip; normal/pilot typechecks/builds PASS. Root DB target16/16, app target37/37 and restricted PostgreSQL app acceptance8/8 are separate runs. Exact-head independent final review/CI/merge and hosted application still pending. |
| Local backup/restore rehearsal | `be/db-restore-drill`, #146, [draft #151](https://github.com/doandanh-zah/dsuc-website/pull/151) | `225706a3ec1473d7d8517cf4ecce68e670f3b137` | Existing293-line helper only.21 unsafe-target denials, actual local restore PASS and failure/signal cleanup PASS. Runbook **not written**; final review/CI and combined5-migration rehearsal pending. |

Both remote branch heads were verified after push. Neither PR was merged. #150 branches from main6b775a8 and #151 from a13962d; current main later includes Frontend #148. No pause-time rebase was performed. Inspect differences and integrate main without overwriting work.

At freeze, #150 API CI run `44972296590` and #151 API CI run `44972307816` were running; both hygiene checks passed and Frontend previews were pending. These are snapshots, not failed or completed CI claims. Use current GitHub results. Hosted tests are not acceptance of these unmerged heads.

## Shared-rate implementation: what exists

Migration owner created `20261122012859_shared_rate_budgets.sql` with the official CLI3.2.0 `migration new`. It exists **only in draft #150 and disposable local databases**. Hosted Supabase still has four migrations. Do not mark the fifth applied.

New private tables `dsuc.rate_budgets` and `dsuc.rate_budget_secret` are RLS protected with no runtime/Data API direct grants. The runtime can only execute `dsuc.take_rate_budget(text,text)`. The database owns time, quotas, non-exported salt/hash, atomic row counters and a10,000-key storage cap. A guarded revision write under the new-key advisory lock forces stale repeatable-read/serializable capacity snapshots to fail rather than over-allocate. No raw IP/DID is persisted in these tables. The deliberate definer function has a fixed private search path, runtime membership check, input validation and revoked public/Data API execution. Privy remains the identity authority; no `auth.uid()` mapping is introduced.

Shared public/auth/protected budgets are **fleet aggregates**600/300/600 per minute with fixed `ingress` subject. They are not per-IP guarantees. Verified account/expensive budgets are120/30 per minute per server-resolved account. Existing fast per-instance socket-peer caps remain; arbitrary forwarded headers stay untrusted. The Vercel entry installs the shared gate mandatorily; native Render remains unchanged when the optional application gate is absent. Header/path/origin and bounded-body guards precede the counter calls; health adds no counter write. Gate failure is sanitized and fails closed before domain dispatch. Pending work remains awaited after an HTTP deadline; late route dispatch is refused.

SQL/static review found no blocker after the revision fix. It was not a final exact-head review of the complete PR. `lock_timeout=250ms` bounds each lock wait, not total SQL time. Keep every budget call a separate pool autocommit before business checkout; caller-controlled multi-call transactions can form lock cycles and fail closed. Do not claim deadlock-free arbitrary transactions, fleet-wide request concurrency, cancelled SQL on response timeout or hard-termination acceptance. Pool max1 is per function instance; the dedicated hosted runtime login has connection limit12.

Root-owned commit `0a8fec0ba2ec61793f13250a18eeeb23b46c12ea` contains migration, new `db-shared-rate.test.ts` and the three existing schema/security-test updates for26 private tables. The following app commit forms head a1487f0. Root database tests cover null/input/execute-only grants, RLS despite accidental grants, temp-schema shadowing, concurrent quotas, new-pool persistence, expiry, transport aggregation,10k capacity/reclaim, stale snapshots and lock timeout. App tests use two independent pools/apps and a real restricted local LOGIN. Full217 passes include these and prior API tests; do not add overlapping counts together.

Before merge/apply: finish exact-head source/security review and inspect CI. After merge, use official noninteractive Supabase CLI preflight/link/dry-run/push against **only** the replacement project, review that only the new migration is pending, then validate history/private grants/advisors. No reset or applied-history edit. Deploy only the reviewed API source after successful migration; a missing function must remain fail-closed. Additive rollback can run the previous API artifact against the expanded schema; do not drop hosted tables as an automatic rollback.

## Backup/restore implementation: actual boundary

Draft #151 accepts only an explicit password-free loopback maintenance URI plus `RESTORE_DRILL_CONFIRM=disposable-local-cluster`, never loads a hosted `.env` or falls back to `DATABASE_URL`. It isolates CLI configuration, uses fresh uniquely owned source/destination databases, private0700 directory/0600 custom archive, canonical CLI migrations and supported PostgreSQL dump/restore. It compares dynamic tables/data/history/catalog constraints/indexes/functions/triggers/ACL/RLS, audit actors and effective privilege/constraint denials. Cleanup checks database ownership/markers, preserves unrelated databases and does not force-drop on uncertainty.

Actual rehearsal: PostgreSQL15.15 / CLI3.2.0, four migrations and24 tables from sourcea13962d. Two truthful synthetic audit events existed only in the disposable local fixture. Restore into the separate database, source/destination comparison and privilege/constraint probes passed. Forced pg_restore failure exits1, SIGTERM143 and SIGINT130 all cleaned owned databases/artifact; a bystander database survived.21 unsafe targets were denied before tools/artifacts. [Saved sanitized evidence](qa/restore-drill-handoff-2026-11-22.json).

No hosted backup or restore was taken. The worker cluster was stopped and removed; no rehearsal database/archive remains. Runbook `docs/BE-BACKUP-RESTORE.md` remains to write. Review helper and CI, then rehearse the combined five-migration/26-table schema after #150 integration; the helper discovers tables dynamically but that combined run has not occurred. Local same-cluster logical restore does not prove hosted PostgreSQL17 recovery, new-cluster global roles, PITR or provider disaster recovery. The helper requires matching PostgreSQL client/server major versions and precreated safe global roles; global roles are outside pg_dump. Hosted restore/destructive changes require explicit approval; no automatic reset/replay.

## Existing hosted database: preserve

- Supabase **dsuc-website**, ref **`qhjlstvpybbkzfcojthg`**, org `vercel_icfg_J2eRYgij5xrnJZx4KBsyLOwU`, Singapore, PostgreSQL17.12, Free0USD. Previously ACTIVE_HEALTHY; refresh before mutation.
- Applied canonical versions: `20261119175551_initial_private_schema`, `20261119182755_freeze_attempt_policy`, `20261119184021_restrict_api_runtime_role`, `20261119190817_distinguish_system_audit_actors`.
- Hosted private schema currently23 business tables +guard, all RLS; no Data API app grants/membership. Group `dsuc_api`; dedicated LOGIN `dsuc_api_staging`, restricted rights, verified TLS/hostname/private search path, audit append-only. No application Supabase Auth.
- The old dsuc-lab project is deleted. Never reuse its URLs/credentials. **Never modify unrelated thezah `vunhqgzasfxhabyndpbl`.** Only one migration session at a time.
- Last recorded security/health advisors0 findings; performance36INFO unused-index. CLI token lacked advisor-read but connector fallback succeeded. These are historical observations, not a new scan.

## Actual API/Frontend acceptance and source pins

Reviewed handlers implement **75/77 operations**, with57 paths/77 operations retained in the contract. Both Playground operations remain PARTIAL. Code inventory is not75 positive live successes.

**Vercel API pilot**: project `prj_icSND71qEnS2sZ010O3UwNLil3jM`, team `team_9E6AAwzWXtFfvsZLYOqOdraL`, Hobby, Node22/Fluid/sin1/60s. Alias [dsuc-website-api-pilot.vercel.app](https://dsuc-website-api-pilot.vercel.app) was rechecked at pause and still points to **`dpl_5mWjNqvN3zJ9bJPiUvxDiwNKanrz`**, source **`a13962d49e6fca690fe9d7eae5cee6b79112e96a`**. This is the merged header fix #145, not draft #150. The project uses sensitive production-only DB/Privy variables, transaction pooler6543, helpers disabled and explicit pilot gate. Preview has no DB/Privy credentials. CORS currently permits **only** exact FE staging origin; production/Admin origins intentionally403 until the controlled release update.

At sourcea139,25 affected strict-HTTPS checks passed, plus a separate independent4-case review. Header24KiB and aggregate over-budget headers now return sanitized431; normal health/public/CORS/auth denials/body/chunked/artifact checks pass. Raw `//admin/users` yields same-host308 Location `/admin/users` without being followed; identical duplicate Content-Length0 `/me` remains401. Issue143 was closed only after hosted verification. See [committed case metadata](qa/vercel-header-bound-2026-11-22.json). #145 exact-head PostgreSQL CI204/204 passed before merge.

Real Privy evidence: owner Google sign-in, Profile save/readback/restore/full reload and Admin users read succeeded on unchanged FE1ec96db / API366ab00. Backend independent `BEGIN READ ONLY` strict-TLS check confirmed exact owner-provided name/handle, active member/president#1, `updated_at=2026-11-21T20:21:15.434Z`, one system bootstrap event and zero ordinary Profile update-audit events. Do not fabricate/backfill ordinary Profile audit. Do not rerun first-admin bootstrap: an administrator already exists. No bearer was exported.

After #145, FE separately full-reloaded Admin users successfully on API5mWj/a139 and FE `dpl_6jYx1dZ7YKWAK5vj5swnBjvJv1Ts`/a139, aliases stable before/after. This proves a narrow fresh-source authenticated read, not a new write or captured per-endpoint HTTP access log. Stale Members-tab blank state was not reproduced in a fresh tab/Profile/Admin reload; cause unconfirmed, FE follow-up. The old empty23-table audit is historical: actual owner/audit data now exists. Do not seed fake departments/content to mask empty-state bugs.

Frontend #140/#141/#148 are merged. FE owns browser, `apps/web`, `STATUS-fe`, DESIGN, frontend/Admin domains/environment/aliases. Its provider release work may advance independently; re-read exact FE pins before a new joint test. Do not mutate Frontend resources. Public aliases were held on source366 with automatic custom-domain assignment disabled; Admin-only candidate/domain preparation is FE-owned, not declared completed by this handoff. Owner now asks to avoid routine messages to the Frontend chat to conserve usage; coordinate only an essential release gate and send concise metadata, never dump thread history.

**Existing Render/canonical API**: `srv-dbvjvnf40ujc73dvkov0`, workspace gimmeidea-test, FreeSingapore, autoDeploy off, source `4fb7930c5244db54af15bfb49c11b40933023387`, deploy `dep-dc07n8mtlv9c739d05rg`. [api.dsuc.website](https://api.dsuc.website) remains on Render with the [onrender fallback](https://dsuc-website-api-staging.onrender.com) enabled, session pooler5432 and exact staging/public/Admin CORS. Normal DNS/strictTLS/public/CORS/401 checks previously passed10/10; observed cold health43.492s exceeded Frontend15s timeout. No plan upgrade or API DNS switch was made during the pause.

Only api CNAME TTL60 was added to the original Vercel zone, record `rec_0aa3cec99bc1f81300d96be5`, value `dsuc-website-api-staging.onrender.com`; original apex/wildcard ALIAS and3CAA records stayed intact. Preserve the rollback baseline; never replace the full zone. Before future cutover, verify certificate/domain and approved CORS, stage exact-record rollback, change only the API record, and check normal DNS/strictTLS and actual Admin-origin flow. Existing onrender stays available.

## Local recovery and secrets

Task workspace has clones under `work/`: `dsuc-website`, `shared-rate-budgets`, `db-restore-drill`, `orchestrator-handoff-nov22`. The first folder is the main checkout; preserve any existing worktrees. #150 has an untracked `apps/api/node_modules` dependency symlink, not source and not pushed. Install dependencies properly on a new machine; never commit the symlink.

All workers are stopped. Root-owned PostgreSQL15 on port55449 at `work/rate-postgres` was stopped after all clients/tests finished; directory retained for local recovery. Worker restore cluster was removed. No intentionally running application/test child remains; GitHub CI can finish remotely after handoff. Do not claim ongoing worker execution.

Existing private0600 files outside Git: `work/secrets/supabase.env` (scoped CLI token/ref/admin DB password), `api.env` (Privy), `runtime.env` (restricted DB URL), `bootstrap-target.json` (private identity), `dns-before-api.json` (rollback snapshot). Public CA: `work/tools/supabase/prod-ca-2021.crt`; CLI3.2.0: `work/tools/supabase/supabase`. Do not print/source with tracing or copy secrets into a PR. The scoped token was issued for7 days around Nov20; verify expiry/scope before use. Existing Render CLI auth had expired; use the connector, do not repeatedly retry login or create credentials. Vercel CLI team-read403 was not proof of a paid plan.

Local evidence retained outside Git: `work/shared-rate-full.log`, `shared-rate-pg.log`, `shared-rate-db-target.log`, `restore-drill-validation.json`, `restore-drill-validation.py`, `owner-pilot-persistence-result.json`, `vercel-post-header-checks.json`, `vercel-header-fix-recheck.md`. Do not upload arbitrary logs or secret files; sanitized restore evidence and hosted case metadata are linked above. Canonical local tests reject non-loopback targets before discovery; never run them against hosted Supabase.

## Release priorities and boundaries

1. Resume #150 at its saved head: exact review/CI, merge, official CLI dry-run/apply/validate fifth migration, deploy reviewed API and confirm shared-budget readiness/fail-closed behavior plus necessary real-session regression. Do not repeat unrelated accepted suites or pretend local tests prove hosted scale behavior.
2. Finish #151 runbook/review/CI and combined-schema local restore. Decide/prepare a safe actual backup before expanding production writes. No paid PITR/provider DR is automatically required or authorized; actual hosted restore needs approval.
3. With FE, complete exact production/Admin CORS and canonical Vercel API domain/TLS/DNS/rollback, then Admin-only candidate and selected real flows before public promotion. Keep production mock enabled until release gates pass. No premature DNS change.
4. Broader Academy/Admin/badges/courses/Projects/RBAC/audit acceptance remains open under #51/#53/#54/#55/#68/#134/#144. Use actual owner-provided content or disposable local fixtures, never hosted demo seed. Keep acceptance claims bounded to real observations.
5. Playground #56 needs an approved actual deployed devnet program, official test manifest and isolated trusted worker. No untrusted JS/Rust execution inside HTTP API, invented program IDs/fake grades or mainnet transactions. No paid worker/sandbox has been provisioned.

The owner rejected Render$7/month. Keep Supabase/Render/Vercel Free; any nonzero quote or plan change requires approval. No keepalive ping, monitor, cron or automatic upgrade was authorized/activated. No zero-cold-start/zero-egress/unlimited-free promise. The concrete shared-rate task is the current ingress release gate; do not restart an open-ended firewall research project. Lifecycle Promise/waitUntil local tests and real persisted hosted writes already exist; rare hard-termination behavior remains a stated limitation, not a new destructive production experiment. Backend100% and full77-operation live E2E have **not** been achieved.
