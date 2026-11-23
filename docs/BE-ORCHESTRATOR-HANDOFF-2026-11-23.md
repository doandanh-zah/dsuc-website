# Backend orchestrator handoff — 2026-11-23

Chủ dự án yêu cầu bàn giao điều phối Backend. File này thay các checkpoint cũ ([2026-11-22](BE-ORCHESTRATOR-HANDOFF-2026-11-22.md), [2026-11-20](BE-ORCHESTRATOR-HANDOFF-2026-11-20.md)) về **trạng thái hiện tại**. Làm mới trạng thái GitHub, Vercel và Supabase trước khi hành động; không suy ra rằng Backend đã nghiệm thu 100%.

## Bắt đầu từ đây

1. Đọc `AGENTS.md`, `docs/DECISIONS.md`, file này, `docs/STATUS-be.md`, `docs/STATUS-fe.md`, `contracts/openapi.yaml`, `docs/ENDPOINTS.md`, `docs/BE-MCP-AGENTS.md`, `docs/BE-ACADEMY-AUTHORING.md`, `docs/BE-API-CUTOVER-2026-11-22.md`, `docs/BE-BACKUP-RESTORE.md`, `apps/api/src/features/playground/README.md`.
2. Fetch `main`. Main lúc bàn giao: `79def98` (FE: màn duyệt bài code). Backend mới nhất trên main: `3aba1d9` (#179).
3. Không có PR Backend nào đang mở, không có worker nào đang chạy, không có migration đang dở.

## Quy tắc làm việc (chủ dự án đã chốt)

- Session build/review mở mới dùng model mà chủ dự án chỉ định trong prompt bàn giao. Orchestrator tự nhắn tin và nhận phản hồi với các session mình mở; xong mỗi việc báo chủ dự án bằng **bảng xong/chưa xong, tiếng Việt**.
- Orchestrator được tự review và squash merge PR Backend sau khi CI exact head xanh, khớp đúng head đã review. Không push thẳng `main`, không force-push `main`.
- Áp migration lên hosted qua **connector Supabase** (container không tới được Postgres bằng TCP): một `BEGIN … COMMIT` gồm đúng nội dung file migration **và** `INSERT INTO supabase_migrations.schema_migrations(version,name,statements)` cùng version/name, **trước** khi merge PR. Sau đó kiểm số migration, số bảng, RLS, grant.
- Deploy API: connector Vercel `create_deployment` với `gitSource` `{type: github, org: doandanh-zah, repo: dsuc-website, ref: main, sha: <merge sha>}`, project `prj_icSND71qEnS2sZ010O3UwNLil3jM`, team `team_9E6AAwzWXtFfvsZLYOqOdraL`, target production. Build có thể xếp hàng sau build FE (Hobby). Chờ READY, alias `api.dsuc.website` tự chuyển, rồi smoke `/health`, `/public/stats`, endpoint mới không token → 401.
- Commit và PR theo `AGENTS.md`: không dấu vết công cụ, tác giả là danh tính git của chủ dự án, commit message tiếng Anh, mệnh lệnh. Session worker trong môi trường cloud **không commit được** (danh tính git bị chặn). Cách đã dùng: worker in diff thành từng khúc ~15000 byte kèm sha256; orchestrator ghép lại từ transcript (có khúc bị mất khoảng trắng cuối dòng, phải đệm cho khớp sha), kiểm sha, apply, test, rồi commit dưới danh tính chủ dự án. Việc nhỏ thì orchestrator tự làm nhanh hơn.
- Không sửa thư mục Frontend. Ngoại lệ duy nhất: snapshot hợp đồng học viên `apps/web/lib/api/learner-contract.json` / `learner-types.ts` **chỉ** sinh bằng `node apps/web/scripts/sync-learner-contract.mjs` (job CI `web` chạy `--check`) mỗi khi đổi path không thuộc `/admin` trong `contracts/openapi.yaml`.
- Không secret trong Git/chat. Không đổi DNS, backup, Render, gói trả phí khi chưa có chủ dự án duyệt. Không bao giờ đụng project Supabase thezah `vunhqgzasfxhabyndpbl`; không dùng lại dsuc-lab.

## Đã xong trong đợt 22–23/11

| Việc | PR / merge | Hosted |
|---|---|---|
| Ngân sách rate chung PostgreSQL `dsuc.take_rate_budget` | #150 `dc8fb03` | migration 5 |
| Cutover `api.dsuc.website` sang Vercel (Render giữ làm đường lui) | xem `BE-API-CUTOVER-2026-11-22.md` | DNS record `rec_e3d440080d65e5b01984dd7f` |
| Diễn tập restore + job CI `restore-drill` | #151 | chỉ local/CI |
| Tuỳ chọn câu hỏi/test (#162): `shuffle_options`, `shuffle_questions`, `questions_per_attempt`, `attempt_count`, `solution_files` | #170 `0d99cf2` | migration 6 |
| MCP server `POST /mcp` + OAuth 2.1 (DCR, PKCE S256, refresh xoay vòng, grant tối đa 90 ngày, consent chỉ admin, `redirect_origin_known`, audit `via_client_id`) (#166) | #169 `c98f6a5` | migration 7 |
| `state` OAuth dài tới 4096 ký tự (#176) | #177 `1b0c7d2` | migration 8, đã kiểm live |
| MCP `create_track`, `update_track` | #178 `948deb0` | không migration |
| Code exercise qua MCP (`get/create/update/delete_exercise`) + **duyệt bởi President/VP** trong Admin (`/admin/exercise-approvals`, bảng `exercise_approvals`); agent không duyệt được | #179 `3aba1d9` | migration 9 |

MCP hiện có **22 tool**, chỉ chạm Academy. Chủ dự án đã kết nối agent thật và đang dùng để soạn khoá (ví dụ "Solana 101").

FE đã merge các màn từng chờ Backend: trang consent `/oauth/consent`, `/admin/agents` (kết nối agent), nhãn agent trong Audit log, ô tuỳ chọn câu hỏi/test và lời giải mẫu, trình sửa Playground exercise, `/admin/exercise-approvals`.

## Trạng thái hosted hiện tại

- Supabase `dsuc-website`, ref `qhjlstvpybbkzfcojthg`, Singapore, PostgreSQL 17, Free. **9 migration** (`20261119175551`, `20261119182755`, `20261119184021`, `20261119190817`, `20261122012859`, `20261122120000`, `20261122200100`, `20261123084000`, `20261123150000`), **32 bảng** trong schema `dsuc`, tất cả bật RLS; Data API roles không có grant. Runtime chỉ qua group `dsuc_api`.
- API production: Vercel `dsuc-website-api-pilot`, deployment `dpl_D4oHUcJWsnyJ42JS4KhMXog3BjsC` (source `3aba1d9`), sin1, alias `api.dsuc.website`. Rollback gần nhất: `dpl_F4QnL222cV6zh7JhNSZtKWJP7SBr` (`948deb0`); mọi migration đều chỉ thêm nên bản cũ vẫn chạy được trên schema mới.
- Render `srv-dbvjvnf40ujc73dvkov0` vẫn chạy (Free, autoDeploy tắt, source cũ `4fb7930`), không nhận traffic qua `api.dsuc.website`. Rollback DNS: sửa riêng record trên về CNAME `dsuc-website-api-staging.onrender.com.` TTL 60.
- Playground grader: **chưa có**. Biến `DSUC_PLAYGROUND_GRADER_URL/KEY` chưa đặt, nên nộp bài code luôn trả `grader_unavailable`.

## Việc còn lại (theo thứ tự đề xuất)

| # | Việc | Ai quyết | Ghi chú |
|---|---|---|---|
| 1 | Nghiệm thu thật luồng agent trên production: kết nối, soạn khoá có track mới, câu code + exercise, President duyệt trong `/admin/exercise-approvals`, validate, publish, học viên mở bài | Backend + chủ dự án (phiên trình duyệt thật) | Chưa ai chạy trọn luồng này trên host thật. Ghi kết quả vào `STATUS-be.md`, không suy rộng. |
| 2 | Khai báo 12 thao tác OAuth/MCP đã review trong `apps/api/scripts/audit-operations.py` (`IMPLEMENTED`), chạy `--write`, kiểm `--check` | Backend | Bảng `docs/BE-OPERATION-COVERAGE.md` đang ghi "Awaiting implementation review" cho các thao tác này. |
| 3 | Nghiệm thu nghiệp vụ có token Privy thật cho #51/#53/#54/#55 và #144 (Profile, Members, Admin users/roles/badges/courses, audit) | Backend + FE/chủ dự án | Chỉ có bằng chứng thật cho Profile và đọc Admin users. Không seed dữ liệu demo lên hosted, không xuất bearer. |
| 4 | Backup hosted thật | **Chủ dự án** | Free plan không có PITR. Có runbook `BE-BACKUP-RESTORE.md` và helper restore local; một bản dump logic hoặc nâng gói cần chủ dự án duyệt. |
| 5 | Tắt Render | **Chủ dự án** | Chỉ sau một thời gian Vercel chạy ổn. |
| 6 | Playground #56: grader control plane cô lập, program counter thật trên devnet, bộ test chính thức đã review | **Chủ dự án** (chi phí sandbox) + Backend | Xem README Playground. Mới trong #179: request chấm có trường `approval`; với bản duyệt admin, control plane không đọc DB được nên phải tin chứng nhận HMAC của API, vẫn phải tự ép devnet-only, program binding và mọi giới hạn cô lập. Không chạy code học viên trong API, không bịa program ID hay điểm. |
| 7 | (Tuỳ chọn) Loại câu hỏi chọn nhiều đáp án, ưu tiên 2 của #162 | Backend khi chủ dự án yêu cầu | Đổi hợp đồng → cập nhật openapi + ENDPOINTS trong cùng PR, báo FE. |
| 8 | Hạn chế đã biết, ghi nhận chứ chưa sửa | — | Ngân sách chung `public` 600/phút có thể bị cạn bởi GET ẩn danh; sửa Profile thông thường không ghi audit update; cold start Vercel Hobby. |

## Chạy test local (đã dùng trong đợt này)

- PostgreSQL 16 local (CI dùng 17): cluster riêng, user `dsuc_test` trust, cổng không mặc định; tạo một lần các role `anon`, `authenticated`, `service_role` (NOLOGIN, `service_role` BYPASSRLS).
- Supabase CLI **3.2.0** (cùng bản CI), đặt `SUPABASE_CLI_PATH` hoặc PATH. Mỗi lượt dùng **database mới**: `supabase db push --remote=<url> --skip-vault --yes`, rồi `DATABASE_URL=<url> NODE_ENV=test pnpm --filter api test`. Lượt cuối: **264/264 pass, 0 skip**. Thêm `pnpm --filter api lint`, `typecheck`, `openapi-spec-validator==0.9.0 contracts/openapi.yaml`.
- Test chỉ chấp nhận DB loopback; không bao giờ chạy test vào hosted.
- Khi thêm bảng: cập nhật số bảng/policy trong `schema.test.ts`, `db-policy.test.ts`, `db-runtime-role.test.ts`.

## Ghi chú cho người tiếp quản

- Chi tiết MCP/OAuth và hợp đồng consent ở [BE-MCP-AGENTS.md](BE-MCP-AGENTS.md); luồng soạn bài và duyệt bài code ở [BE-ACADEMY-AUTHORING.md](BE-ACADEMY-AUTHORING.md).
- Client agent thường nhớ danh sách tool cũ: sau khi thêm tool, nhắc chủ dự án ngắt và kết nối lại connector.
- Có một smoke client OAuth đăng ký từ đợt kiểm #176 (tên "DSUC 176 smoke test", chưa từng được duyệt); store tự xoá client chưa duyệt sau 7 ngày.
