# STATUS — Backend

Bảng điều phối Backend cho dsuc.website. Chỉ Backend Orchestrator cập nhật file này. Không dùng bảng trạng thái này thay cho việc xem diff, test và CI của từng PR.

Cập nhật: 2026-11-19 (Asia/Ho_Chi_Minh)

## Task

| # | Task | Branch | Phụ thuộc | Trạng thái | PR / ghi chú |
|---|---|---|---|---|---|
| B0 | OpenAPI 3.1 v1, ví dụ JSON và `docs/ENDPOINTS.md` | `be/contract` | Không | Xong | Issue #13, PR #33; B0.1 #49 PR #50 merge; 77 operations/57 paths; OpenAPI validator + JSON CI đạt |
| B1 | TypeScript HTTP, `pg`, `/health`, migrations, Render template | `be/scaffold` | F0 và B0 đã merge | **Xong** | Issue #20 đóng; PR #61 merge; 23 bảng, CI API/PostgreSQL 16 + FE build đạt; chỉ có `/health` chạy thật |
| B2 | Privy token verification, user upsert, Solana wallet sync, shared RBAC guard | `be/auth` | B1 đã merge | **PR đã mở, chưa merge** | Issue #21 / PR #67; API CI 14/14 test + migration/build đạt; FE CI còn lỗi snapshot đã tồn tại trên main, do FE PR #64 sở hữu |
| B3 | Profile, Members, Projects, HOME, public stats/partners/departments | `be/profile-members` | B2 | Brief xong, chưa triển khai | Issue #51; FE Profile/Members/HOME/mock đã merge |
| B4 | Academy, server-graded lesson/tests, chứng chỉ, public verify | `be/academy` | B2 | Brief xong, chưa triển khai | Issue #52; FE Academy/verify/mock đã merge, không tin chấm điểm client |
| B5a | Admin users, duyệt role, ban, schema/CRUD và audit | `be/admin-users-audit` | B2 | Brief xong, chưa triển khai | Issue #53; quyền admin kiểm tra server và mọi ghi audit |
| B5b | Admin badge điều kiện, trao/thu hồi, lịch sử | `be/admin-badges` | B3 + B5a | Brief xong, chưa triển khai | Issue #54; audit trong transaction, tính eligibility server-side |
| B5c | Admin course draft/published, tracks | `be/admin-courses` | B4 | Brief xong, chưa triển khai | Issue #55; tách draft/published, chặn bài ẩn và stale_draft |
| B6a | Playground server-authoritative devnet verification trong worker cách ly | `be/playground-grader` | B4 | Brief xong, chưa triển khai | Issue #56; cần program ID devnet thật và bộ test chính thức |
| B6 | CORS, rate limit, validation, integration/security tests, docs local run | `be/hardening` | B3–B5 | Chưa bắt đầu | Chạy test/build toàn bộ sau khi feature PR merge |
| B7 | Render service + PostgreSQL + migration staging + production DNS/backup | — | B6 | Chưa bắt đầu | Chỉ deploy khi chủ dự án duyệt các bước không thể đảo ngược |

## Trạng thái repository và phối hợp Frontend

- Repo: `doandanh-zah/dsuc-website` (private, main); Backend đã kiểm tra quyền đọc/ghi.
- F0 PR #2 đã merge: `AGENTS.md`, `apps/web`, `legacy`, workspace, CI đều có trên `main`.
- Đã kiểm tra các PR FE #34, #38–#48: tất cả đã merge ngày 18–19/11. FE gồm HOME/landing, Privy, Profile, Members, Projects, ví, Academy/Playground, xác minh chứng chỉ, Admin role/users/departments/data, badge CRUD và awards, quản lý khoá học. Nhiều phân hệ dùng mock; PR #47 đồng bộ learner với OpenAPI; #48 chuẩn bị HTTP transport + 12 smoke test bằng fixture, chưa phải API thật. Admin Course editor đã có nhưng F11 các màn biên tập chuyên sâu vẫn tiếp tục làm.
- `apps/api/` đã merge ở PR #61: Node 22/TypeScript HTTP, `pg`, 23-table SQL migration, Postgres connection readiness và tests. **Chỉ `/health` có handler; 76 operations khác mới là contract, chưa có handler.** Không sửa `apps/web/`.
- B0 PR #33 và đồng bộ FE/BE PR #50 đều merge; hợp đồng hiện 77 operations/57 paths. OpenAPI 3.1 + JSON validator trên GitHub Actions đạt, gồm nhóm route Admin, badges, course publish, public verify. PR #36 đã merge workflow `api` với PostgreSQL 16 test service, dùng `pnpm --filter api` để lint, typecheck, `db:migrate`, test và build khi có `apps/api/package.json`. CI PR #61 thực sự chạy frozen install, API lint/typecheck, migration trên PostgreSQL 16, API tests, API build và FE build, đều thành công.
- B0 cần đọc `docs/DECISIONS.md` và các API type/mock ở `apps/web/lib/api/`, giữ tương thích với `GET /public/stats`, `GET /public/partners`, `/admin/site_stats`, `/admin/partners`, `GET /members/featured`, `GET /me/learning` và `GET /courses?limit=3`.
- Quyết định mới: profile có `bio`, `skills`, `show_wallet`, `member_number`; có `badges`/`user_badges` (cấp và thu hồi theo Admin, có audit); avatar/logo/ảnh khoá học dùng URL ảnh từ server upload route của Frontend. Academy có bài đọc, video, slide, quiz và bài tập. Playground có mock Frontend và hợp đồng server-grade ở B0 nhưng chưa có Backend hay devnet program thật; `social.dsuc.website` hiện chỉ thiết kế, chưa làm API.
- Ví Solana cho phép client tự ký rút SOL/USDC; DSUC API không giữ private key/seed phrase và không ký giao dịch thay người dùng.
- Luật role/position, whitelist profile, server-side Solana wallet derivation, admin allowlist, audit log và HTTP 401/403 là các yêu cầu bảo mật cần test.
- Frontend đang dùng cấu hình tạo ví nhúng cho người chưa có ví; yêu cầu sản phẩm là mọi tài khoản có ví Solana nhúng, kể cả người dùng đăng nhập bằng ví ngoài. Cần phối hợp Frontend để xử lý trước khi xác nhận E2E.

## Quyết định hạ tầng

- Privy: app đã tạo; App ID dùng trong cấu hình thích hợp. Secret đã được chia sẻ qua chat và cần được xoay vòng trước production; không đặt giá trị bí mật trong repo hay PR.
- Render workspace: `gimmeidea-test`. Tại lần kiểm tra, đã có service các dự án khác; chưa có database Postgres và chưa có service `dsuc-website-api`. Không động tới service cũ.
- ORM: chủ dự án chưa chọn; B1 đề xuất trước khi chốt và ghi vào `docs/DECISIONS.md`. Issue #20 đã bổ sung yêu cầu schema/migration tương thích FE mới nhất.
- Issue #20 được hoàn thành bằng PR #61. PR #67 đã viết Auth và RBAC cho B2 nhưng **chưa được merge**. API CI có 14/14 test đạt, không skip. Web CI fail vì snapshot `apps/web/lib/api/learner-contract.json` cũ sẵn trên main sau PR #60; FE PR #64 đang xử lý. B3/B4/Admin chưa được triển khai. PR #60 đã sửa hợp đồng 403 `account_locked` ở bootstrap và chính sách không tiết lộ đáp án, PR report FE đã cập nhật các bước tích hợp.
- Domain mục tiêu: `api.dsuc.website`; thao tác DNS và production triển khai cùng chủ dự án. Issue #68 là checklist staging HTTPS/PostgreSQL và thông tin bàn giao FE; chưa tạo service/DB hay được phê duyệt chi phí.
- Đã có migration, build và test API trên Postgres tạm của CI. **Chưa có Render deploy, DB production, DNS/TLS, OAuth thật hoặc giao dịch ví thật được thử.**

## Quy trình nghiệm thu

1. Một session, một worktree, một branch cho mỗi task; không hai worker cùng sửa một nhóm file.
2. Worker mở PR nhỏ vào `main`; orchestrator kiểm tra diff, quyền sở hữu file, test, build, log commit và quy tắc bí mật trước khi đề nghị merge.
3. API đổi phải cập nhật `contracts/openapi.yaml` và `docs/ENDPOINTS.md` cùng PR; frontend nhận thông báo thay đổi hợp đồng.
4. Không push hoặc force-push `main`; không tự viết lại lịch sử đã có.
