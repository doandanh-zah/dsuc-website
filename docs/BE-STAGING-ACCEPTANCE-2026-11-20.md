# Backend staging acceptance checkpoint — 2026-11-20

Backend chưa đạt100%. Mốc main trước PR này:7be6c9ed7b94d808f90354761c9a3021c7746248; API source f021c62e179f5eb461deee6ca6090eb68092ab00. Fetch GitHub và đọc AGENTS/DECISIONS/STATUS hai bên trước khi tiếp tục; không coi pin/session trong checkpoint luôn hiện hành.

## Kết quả và pin

75/77 reviewed operations,57paths. Ba generic mutations promotion sau #116 với HTTP/PostgreSQL domain tests thành công, ownership/stale guards/audit/hooks; inventory --check không chạy runtime. Hai Playground operations vẫn PARTIAL dù handlers #111 đã merge. Fresh combined suite191/191 PASS,0skip và API build PASS trên source f021; local PostgreSQL15 UTF8 tạm+CLI migrations, CI từng PR PostgreSQL17. Không chạy destructive tests trên hosted. Standard runner chặn remote target trước discovery; không claim chặn mọi manual Node command.

#116 domain integration, #111 proof/cache, #117 hardening, #121 Free shutdown, #124 bootstrap và #125 test guard đã merge sau exact-head CI/review. #126 là FE smoke checkpoint. [STATUS-be](STATUS-be.md) ghi mapping worker↔branch↔issue↔PR; tất cả đã bàn giao, không worker nào đang thực thi. Orchestrator worktree work/staging-release, branch be/staging-release, tracking #68. Chỉ orchestrator sở hữu migration; giữ WIP/worktree không liên quan.

Supabase qhjlstvpybbkzfcojthg Singapore Free0USD, ACTIVE_HEALTHY; old dsuc-lab absent, thezah untouched. CLI3.2.0 applied versions20261119175551/20261119182755/20261119184021/20261119190817, history/lint đạt. Private24tables RLS/DataAPI deny; restricted runtime TLS/DML-audit rollback/deny3/3 verified. Security/health advisors0, performance36INFO unused-index. CLI token thiếu advisor-read dùng connector fallback, không coi push thất bại. Không ghi password/token/credential URL trong Git.

| Thành phần | Pin đã xác minh |
|---|---|
| API | https://dsuc-website-api-staging.onrender.com |
| Render | srv-dbvjvnf40ujc73dvkov0, gimmeidea-test, Free Singapore, autoDeploy off, /health |
| LIVE | dep-dbvlb1g8v5cc73b1b5s0 / d2358e3bff0fd66c6edfd0e4839003a00a3500fb |
| FE | https://dsuc-website-staging.vercel.app |
| Separate project | prj_PrhQRt0opE9pgX05OqcWpRbpDR42 |
| READY | dpl_9aztxMYALXHWb4Wr4yFa6Hoo41vZ / 5c65e689e75195c5b6d84960533db0c7dbe94274 |

Backend16 HTTPS readonly/rejected checks PASS; FE independently fresh21/21 PASS on this pair, alias checked before/after (#126). FE checks health/CORS/OPTIONS/public/app-config/landing1440+390; no Authorization/business writes, public lists[]. Do not add counts or reuse historical API1ce/FE180 evidence. #124/#125 operator/test only, not HTTP module changes; actual API remainsd235. Production mock/project untouched.

## External gates và nhiệm vụ cụ thể tiếp theo

1. Privy server app credential readonly lookup200 and public config200 are not real auth acceptance. Wallet iframe CSP lacks exact https://dsuc-website-staging.vercel.app; Dashboard lacks authorized operator session. Operator must add exact origin/verify callbacks and supply dedicated test state. Do not weaken origins, forge tokens or use personal account state.
2. Approve an existing active Privy DID before [first-admin bootstrap](BOOTSTRAP-FIRST-ADMIN.md). No hosted grant executed. Build merged operator code; older deployed artifact does not contain #124. No credential output or CI secret logging.
3. FE paused F6/F11 owner must fix apps/web/lib/admin/audit.ts required nullable actor/system label and lib/admin/data.ts unchanged base_updated_at on generic course PATCH. Do not invent a human actor, replace owner or bypass stale guard. Direct coordination authorized with “Bàn giao frontend dsuc.website”, id01a1f239-ce64-7771-bc34-e4c6c4d9970b.
4. With dedicated approved user/admin/fixtures, run FE→API→PostgreSQL profile/projects/member privacy+cursor, Academy immutable snapshots/grading/deadlines/certificates, admin last-admin/RBAC/audit/badges/publish, refresh/revocation and persistence after restart. Positive authenticated/populated-data staging E2E is NOT RUN.
5. Playground needs approved actual deployed devnet program ID, official tests/manifest and isolated trusted worker, proving source/bundle/tests/program/genesis/user/exercise/submission bindings. Current signed HTTPS transport fails closed; no untrusted code executes in API. No deployed reliable grader or devnet E2E claimed.

## Cost gate

Current Render Sandbox quote: **$0.12 per CPU-hour actual CPU usage plus $0.038/hour provisioned memory for 1 CPU/2GB**. Example10CPU-seconds+15provisioned wall-seconds ≈ **$0.000492 compute only**, excluding startup/lifecycle/snapshots/control-plane/network charges. This is not a total bill or approved spending limit. No Free compute plan; Oregon-only availability, not Singapore co-location. [Official pricing/limits](https://render.com/docs/sandboxes-limits.md).

No paid worker/sandbox provisioned. Before creation obtain owner approval for concrete design/budget/plan changes; program/tests and worker acceptance still required. Preserve Free API; rejected40s shutdown setting is not authorization to upgrade.

## Deployment, rollback và production

Keep autoDeploy off; coordinate API changes with FE, record actual SHA/ID and rerun smoke. Keep verified pin unless a reviewed runtime change justifies deployment. For regression select a previously verified compatible API build through Render controls, verify health/runtime TLS and affected flows. Older pins can omit hardening; review risk before rollback. No automatic replay of uncertain writes.

Database rollback uses reviewed forward migration under single owner: no hosted reset/applied-history edit. Verify schema compatibility before code rollback. [Free shutdown](BE-FREE-DEPLOYMENT.md):25s budget versus30s provider default can interrupt30s submission; inspect persisted attempts/submissions/progress/audit before domain-supported retry. Missing HTTP response does not prove rollback.

Production requires authenticated E2E, actual worker/devnet acceptance, reviewed DNS/TLS/secrets, backup/restore drill and rollback rehearsal. Keep production mock=1. No indefinite background process is promised; resume from current GitHub/provider state and explicit gates rather than reapplying migrations or silently provisioning paid infrastructure.
