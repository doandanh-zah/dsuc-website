# Backend release checkpoint — 2026-11-20

## Repository và trạng thái đã xác minh

Main `d521d1d1c6a4cdaaa32103df590d71ed173172bf`; 72/77 reviewed complete handlers. #101 courses/tracks12ops CI117/117, root16/16; #109 badges10ops CI114/114, root13/13; #113 proof/certificate fixes CI116/116. #102 immutable exercise/protocol foundation và #108 isolated Public Content fixtures đã merge. Cả API/hygiene gate đạt đúng head; Vercel previews bị provider build-rate-limit, không nâng gói. FE #103/#104/#110 được FE owner merge, không có backend edit trong apps/web.

Inventory chỉ khai báo handler đã review, không chứng minh live success. Ba generic mutations còn thiếu central adapter integration; hai Playground operations còn thiếu actual trusted grader/program/tests, không tính hoàn chỉnh.

## Supabase và secrets boundary

Project mới `dsuc-website` / `qhjlstvpybbkzfcojthg`, org `vercel_icfg_J2eRYgij5xrnJZx4KBsyLOwU`, Singapore, Free0USD, PostgreSQL17.12. Old dsuc-lab absent, unrelated thezah untouched. P0#77 đã đóng.

Official CLI3.2.0 canonical versions applied unattended: `20261119175551`, `20261119182755`, `20261119184021`, `20261119190817`. History khớp, SQL lint không lỗi. CLI advisor phase thiếu quyền riêng sau push, connector fallback security/health0finding, performance36INFOunusedindex. No hosted reset/history repair. Schema dsuc private24tables RLS, Data API identities no grants/runtime membership.

API uses separate LOGIN inheriting dsuc_api, verified TLS/hostname, transaction DML/audit rollback and denied persistentDDL/auditUPDATE/history3/3. Runtime role owns no objects, no credential in Git; migration operator credential separate. System audit private discriminator enforces human/non-null versus system/null, immutable history unchanged. FE contract required actor_user_id string|null; no discriminator DTO field.

## Active execution mapping

| Session | Worktree | Branch / issue / PR | Next acceptance |
|---|---|---|---|
| BE-05 | work/domain-integration | be/domain-integration / #53 | Wire all reviewed adapters, course row projection, atomic generic award/revoke row DTOs, actual-time audit, membership + Academy automation hooks; isolated runtime-role HTTP tests |
| BE-08 | work/be-08 | be/playground-submissions / #56 / #111 | Review fixes: reject malformed cached proof and mutable draft mapping dependency, rebase latest main, fullPGsuite/CI; still PARTIAL real grader |
| QA-01 | work/api-hardening | be/api-hardening / #100 | Ingress/body/deadline/rate limits with deterministic HTTP tests, no untrusted proxy headers, documented per-instance boundary |
| Orchestrator | work/release-checkpoint | be/release-checkpoint | Review exact heads, CI, merge, keep inventory/status and deploy/FE handoff current |

BE-04/06/07 have handed off. Only the orchestrator currently owns migrations; no worker may introduce schema changes independently. BE-05 Academy hook ownership is released after #113; preserve its proof/deadline/certificate fixes. Generic registry must use domain validators/audit, not raw SQL writes. user_badges delete remains immutable-history guard, updates use audited revoke with reason.

## Staging pin and frontend coordination

API `https://dsuc-website-api-staging.onrender.com`, service `srv-dbvjvnf40ujc73dvkov0`, workspace gimmeidea-test, Free Singapore, auto deploy disabled. LIVE `dep-dbvkep0n74is739rsut0` at `1ce57c35c7d34f08e4d32aea5a2517291dc940b7` with restricted runtime DB login.

FE `https://dsuc-website-staging.vercel.app`, separate project `prj_PrhQRt0opE9pgX05OqcWpRbpDR42`, active `dpl_Doa382z4Q8dLQrQxXfzK4mHbFqjF` SHA180ef4f. FE owner reports21/21 real smoke at these exact pins, including health/CORS/public/landing1440+390; arrays empty. Earlier guard failure was diagnosed and narrowly corrected in FE#103. Positive Privy, populated-data privacy/cursors, persistence and learner/admin E2E are NOT RUN.

Privy embedded-wallet iframe CSP lacks exact staging FE origin; Dashboard currently login page, official SDK exposes no settings mutation. No dedicated operator test session/storageState/userID. Keep current protections; authorized operator must add exact origin and verify OAuth callbacks. Do not infer authentication readiness from public config200.

FE session “Bàn giao frontend dsuc.website” ID `01a1f239-ce64-7771-bc34-e4c6c4d9970b` coordinates directly under user authorization. Preserve explicit FE ownership/paused owners. Pending F6/F11 consumers: required nullable audit actor currently gets dropped by parser, and generic courses PATCH must always include base_updated_at even unchanged. No replacement of stale guard or fake human actor. FE110 skip-build is opt-in/not activated and cannot clear current deployment quota. Production mock stays1.

## Next actions and external blockers

1. Review/merge integration and hardening after fresh combined PostgreSQL/CI; update generic3 declarations only after real domain-route tests pass.
2. Playground#111 remains partial until actual isolated worker, approved devnet program and official tests/E2E. Render Sandbox plan quotes nonzero compute; no resource has been provisioned and cost approval is required before creation. Never execute untrusted code in HTTP process or claim a child process is a sandbox.
3. Coordinate next API deploy window with FE, send exact deployed SHA/ID and4migration versions; rerun smoke on new pins. Do not reuse21/21 old-pin evidence.
4. Resolve Privy operator access/origin/test session and F6/F11 consumer ownership; then run authenticated persistence/RBAC/Academy/certificate/Admin flows. Production rollout, DNS/backups/rollback acceptance remain separate.

No process is guaranteed to run unattended indefinitely. Continue from this checkpoint and actual GitHub/session state, not stale SHA assumptions.
