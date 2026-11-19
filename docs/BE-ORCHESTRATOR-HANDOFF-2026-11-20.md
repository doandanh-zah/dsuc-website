# Backend orchestrator takeover — 2026-11-20

## Mandate

Owner wants a new orchestrator to finish **100% of dsuc.website Backend**, with independent worker sessions/worktrees, continuous PR intake/review/merge, transparent progress checkpoints, and an early **Supabase CLI database setup**. Work on GitHub `doandanh-zah/dsuc-website`. Use `AGENTS.md`, `docs/DECISIONS.md`, `docs/STATUS-be.md`, `docs/STATUS-fe.md`, `docs/BE-FE-B2-CHECKPOINT-2026-11-20.md`, `contracts/openapi.yaml` and `docs/ENDPOINTS.md` as canonical references. Re-read before changing behavior. **Do not make up successful worker sessions or unattended monitoring.** Agents must use a real execution environment capable of creating sessions/worktrees and keep work moving while active.

The most recent verified `main` at handoff is `d42e679aea4fa81272b930950934cedd5abf7154`; re-fetch because it can change.

## What is complete / not complete

- **B0/B0.1**: OpenAPI contract, now 77 operations/57 paths, generated samples and independent validator CI. Recent FE revisions (#63–#66/#70) have been merged.
- **B1 #20**: Node 22/TypeScript `apps/api`, PostgreSQL 23-table initial schema in `apps/api/migrations/0001_initial.sql`, `GET /health`, SQL migration runner, tests, pnpm lock and Render template.
- **B2 #21 / PR #67**: Privy server access token validation, bootstrap `POST /auth/session`, database user upsert, locked-account 403, 500 for DB/identity failures, server-side admin role/position guard, CORS, manual audited first-admin command. Merged at `4f57aa1`; API 15/15 tests, web, OpenAPI and hygiene CI passed. **Not tested with real Privy token or a deployed staging service**.
- Remaining **B3–B6**: no business handler implementation. Profile/Members/Projects, public landing/departments, Academy/graded tests/certificates, Admin role/users/audit, badge grants/history, Admin course drafts, Playground isolated devnet grader. Do not claim features working from API contracts or mock tests.
- **Render #68**: no dedicated API or PostgreSQL service was verified in the selected workspace. Never mutate existing unrelated services. FE production must retain `NEXT_PUBLIC_API_MOCK=1`.

## Very important: router code is saved but not merged

- A preliminary router foundation was authored and API/hygiene CI passed on commit `26846877bf764738bce3851326f95ad48bf5e8a6`.
- **PR #72 was closed WITHOUT MERGE**, and the original `be/router-foundation` branch reset to main; do not claim the route registry is present on main.
- To avoid losing work, code was preserved in branch **`be/router-foundation-saved`**, exactly at `26846877bf764738bce3851326f95ad48bf5e8a6`. Compare to fresh main and review why #72 was closed before creating a new PR. Do not merge blindly; include regression tests for auth/public route dispatch. A route placeholder returning false is not a completed endpoint.
- The saved foundation has modules `routes/{profile,members,public-content,academy,admin-users,badges,admin-courses,playground}.ts`, `routes/index.ts` and `routes/types.ts`. If approved, **coordinator owns router/core only**; all workers own isolated module files after registry merge.

## Priority P0 — replace legacy Supabase project; use CLI BEFORE feature migrations

Owner explicitly identified `dsuc-lab` as the **old legacy** project and wants it deleted and replaced with a new `dsuc-website` database.

**Verified Supabase account:**
- Legacy: `dsuc-lab`, ref `rgmffpbfsibjcocmbabt`, inactive; **NOT DELETED**.
- Separate unrelated active `thezah`, ref `vunhqgzasfxhabyndpbl`: **DO NOT TOUCH**.
- Existing organization `dutsuperteamuniversityclub-2220's projects` (`vercel_icfg_J2eRYgij5xrnJZx4KBsyLOwU`), Free plan. Confirm the **organization** with owner before project creation, check cost, require agreement to any nonzero charge. Suggested new project name `dsuc-website`, Singapore `ap-southeast-1` region, subject to approval.
- Supabase connector exposed no `delete_project` action. Legacy project deletion is **pending**; use the authorized Dashboard Settings → General → Delete project or verified CLI `supabase projects delete` with a trusted operator after confirming backup/discard. Deletion permanently destroys tables, Storage, backups and config. Confirm deletion by re-listing projects. Never delete `thezah`.
- Issue **[#77](https://github.com/doandanh-zah/dsuc-website/issues/77)** tracks exact migration and replacement acceptance. Do not reuse old DB keys, reference or project.

**Required CLI-first build workflow:**

1. Read current Supabase documentation and inspect `supabase --version`, `supabase --help`, `supabase link --help`, `supabase migration new --help`, `supabase db push --help`. The CLI may change flags; do not assume.
2. Create new project after org and cost approval, wait for `ACTIVE_HEALTHY`, record its NEW ref. Store credentials **only** in environment/secret vault with owner approval (not Git/PR/issue/logs). Never ask for a DB password mid-unattended run: have `SUPABASE_ACCESS_TOKEN` and `SUPABASE_DB_PASSWORD` securely preconfigured and fail fast if missing.
3. Recommended preflight:
   ```bash
   set -euo pipefail
   : "${SUPABASE_ACCESS_TOKEN:?Missing Supabase access token: stop before running}"
   : "${SUPABASE_DB_PASSWORD:?Missing Supabase database password: stop before running}"
   : "${SUPABASE_PROJECT_REF:?Missing approved new project ref: stop before running}"
   supabase --version
   supabase link --help
   supabase db push --help
   ```
   This prints no credentials. Read CLI docs/flags before calling `supabase link --project-ref "$SUPABASE_PROJECT_REF"` and `supabase db push`. Use a noninteractive mode only if supported by installed CLI; reject any unanticipated prompt instead of hanging. Never run destructive reset on linked projects unattended.
4. Generate versioned `supabase/migrations` via **`supabase migration new <name>`** and track config in `supabase/config.toml`. **Choose one migration source of truth**: existing `apps/api/migrations/0001_initial.sql` plus the B1 custom runner must be reconciled with Supabase CLI migration history to avoid applying the same tables twice.
5. Privy, not Supabase Auth, is the identity authority. Do NOT let anonymous Data API users read private account/badge/progress/test-answer tables. Supabase exposes `public` via Data API by default: use a **private app schema** with appropriate server `search_path` and grants, or correctly implement RLS/revokes for every exposed table. Never rely on `auth.uid()` for a Privy DID without a secure explicit mapping. Run security advisors, SQL smoke, indexes and migrations on the new project first.
6. Record safe env names and instructions: `DATABASE_URL` is **server-only**, never a `NEXT_PUBLIC_*` value. Avoid storing credentials in CLI transcripts or chat. Build staging API and verify DB connection and auth only after schema is secure. Supabase MCP does not replace the owner's CLI request; persist reproducible CLI migrations and use CLI as the schema release path.

## Session/worktree assignment — start in this dependency order

| Session | Branch (suggested) | Owned files/modules | Gate |
|---|---|---|---|
| DB owner / migration lead | `be/supabase-db` | `supabase/**`, `apps/api/src/db.ts`, schema migration strategy, DB CI only | **P0, first**; unique migration ownership, complete before feature schema writes |
| Router coordinator | `be/router-review` | `apps/api/src/app.ts`, `server.ts`, `routes/index.ts`, `routes/types.ts` | Review saved `be/router-foundation-saved`; merge after CI |
| Profile & own Projects | `be/profile-projects` | `routes/profile.ts`, own tests/repositories | DB schema + router |
| Members & featured directory | `be/member-directory` | `routes/members.ts`, own tests/repositories | DB schema + router |
| Public landing, departments | `be/public-content` | `routes/public-content.ts`, own tests/repositories | DB schema + router |
| Academy learner & certificates | `be/academy` | `routes/academy.ts`, grades/tests/certificate tests | DB schema + router; server-authoritative only |
| Admin users/roles/audit/stats/partners | `be/admin-users-audit` | `routes/admin-users.ts`, audit owner | DB + router, **8 homepage CRUD operations** included |
| Badges/awards | `be/admin-badges` | `routes/badges.ts`, award tests | Admin audit + Profile |
| Admin tracks/courses | `be/admin-courses` | `routes/admin-courses.ts`, draft/published tests | Academy + Admin auth |
| Playground devnet grader | `be/playground-grader` | `routes/playground.ts`, isolated worker/service tests | Academy + real devnet program ID/tests |
| Staging/QA | `be/staging-qa` | infra docs, CI/E2E fixtures, security checks | Owner approves paid resource and secrets |

Existing task briefs: [B3 #51](https://github.com/doandanh-zah/dsuc-website/issues/51), [B4 #52](https://github.com/doandanh-zah/dsuc-website/issues/52), [B5a #53](https://github.com/doandanh-zah/dsuc-website/issues/53), [B5b #54](https://github.com/doandanh-zah/dsuc-website/issues/54), [B5c #55](https://github.com/doandanh-zah/dsuc-website/issues/55), [B6a #56](https://github.com/doandanh-zah/dsuc-website/issues/56), [staging #68](https://github.com/doandanh-zah/dsuc-website/issues/68). Scope slices above can subdivide B3 further if worktrees do not overlap.

## Orchestration loop and review protocol

1. **Fetch fresh main/PRs/issues and statuses every cycle.** Start actual independent coding sessions/worktrees only using tools that can spawn them; never label an issue "in progress" without a real active worker. One branch/worktree/PR per task. Do not impersonate workers or pretend they will work in the background.
2. For each available worker: provide links to `AGENTS.md`, `contracts/openapi.yaml`, exact FE consumer and accepted response examples; reserve owned paths. Keep `apps/web`, Figma and legacy untouched.
3. Poll or inspect actual worker results/PRs; review diff for code correctness, user privacy, API compatibility, auth guards, cross-user ownership, SQL injection/RLS, concurrency and audit. Require tests for success and failure. No AI attribution in commits per repo policy.
4. Do not merge failing/unfinished work. Use required `api` CI (frozen install, typecheck, migration on disposable Postgres, tests, build), `web`, `api-contract`, and `commit-hygiene` as applicable. Merge PR only after dependency/ownership/review checks. No direct push to main.
5. After each merge, update `docs/STATUS-be.md`, API contract if needed, and the FE handoff with *actual runnable* routes. Rebase remaining branches on latest main using safe worktrees, prevent migration number conflicts, and start the next unblocked task.
6. Every cycle, choose the next ready module instead of remaining idle on a blocked one. **If blocked by user authorization, missing secrets or paid service approval, report the exact blocker and continue safe independent modules.** Never silently say "done" or promise 24/7 operation when there is no active background agent.
7. At roughly **60% context consumption**, checkpoint current main SHA, PR status, active sessions/worktrees, branch owners, CI results, current blocker and exact next action in `docs/STATUS-be.md` (or a dedicated short CHECKPOINT file). Start a fresh orchestrator session from this handoff/checkpoint when context is running out. Automatic model context compaction is not guaranteed; explicit checkpointing is the reliable fallback.
8. The finish line is not UI mock or merged schemas: all 77 existing operations must be audited for implemented/explicitly-deferred status; API/FE/DB security tests, real Privy OAuth and cross-device persistence, domain HTTPS, proper Supabase migrations, Admin RBAC, Academy grading and certificates, Playground sandbox safety, production deploy/rollback and FE staging smoke must pass. Only then ask owner to approve production mock-off/rollout.

## Mandatory checkpoint response format

Record **Implemented/merged**, **Open PRs**, **CI evidence**, **Actual database/project**, **Supabase CLI migration status**, **Deployed URL and verified operations**, **FE handoff**, **Risks/blockers** and **Next unblocked actions**. Every claim must be grounded in GitHub/Supabase/Render output.

**Snapshot at creation:** Supabase legacy deletion pending; new project creation pending organization/cost approval; no live Supabase database used for dsuc.website; saved router foundation unmerged. No new BE worker session has been started by this handoff.
