# STATUS — Backend

Bảng điều phối Backend cho dsuc.website. Chỉ Backend Orchestrator cập nhật file này. Không dùng bảng trạng thái này thay cho việc xem diff, test và CI của từng PR.

Cập nhật: 2026-11-17 (Asia/Ho_Chi_Minh)

## Task

| # | Task | Branch | Phụ thuộc | Trạng thái | PR / ghi chú |
|---|---|---|---|---|---|
| B0 | OpenAPI 3.1 v1, ví dụ JSON và `docs/ENDPOINTS.md` | `be/contract` | Không | Đã mở brief; chờ session thực hiện | Issue #13; contract cần bao gồm public stats/partners và admin homepage content đang được Frontend mock |
| B1 | `apps/api`: TypeScript framework, lint/test, `/health`, PostgreSQL, migration, Render config | `be/scaffold` | F0 đã merge; B0 contract | Chưa bắt đầu | F0 PR #2 đã merge; ORM chưa chốt |
| B2 | Privy token verification, user upsert, Solana wallet server-side sync, shared RBAC guard + tests | `be/auth` | B1 | Chưa bắt đầu | Quyền admin: role member + position president/vice_president/corelead |
| B3 | `/me`, Members, Projects | `be/profile-members` | B2 | Chưa bắt đầu | Cần khóa schema và migration để không xung đột |
| B4 | Academy: courses, lessons, progress, quiz/submissions, certificates + sample seed | `be/academy` | B2 | Chưa bắt đầu | Chứng chỉ idempotent; không lộ đáp án quiz |
| B5 | Admin users/roles, allowlisted CRUD, landing content, audit log | `be/admin` | B2 | Chưa bắt đầu | Có hai bảng `site_stats`, `partners`; mọi ghi admin có audit |
| B6 | CORS, rate limit, validation, integration/security tests, docs local run | `be/hardening` | B3–B5 | Chưa bắt đầu | Chạy test/build toàn bộ sau khi feature PR merge |
| B7 | Render service + PostgreSQL + migration staging + production DNS/backup | — | B6 | Chưa bắt đầu | Chỉ deploy khi chủ dự án duyệt các bước không thể đảo ngược |

## Trạng thái repository và phối hợp Frontend

- Repo: `doandanh-zah/dsuc-website` (private, main); Backend đã kiểm tra quyền đọc/ghi.
- F0 PR #2 đã merge: `AGENTS.md`, `apps/web`, `legacy`, workspace, CI đều có trên `main`.
- Frontend F1 PR #4, landing PR #7 và admin content PR #9 đã merge. Frontend đang dùng mock và hợp đồng tạm.
- Không có `apps/api/` hoặc `contracts/` trên `main` tại lần kiểm tra này; không sửa `apps/web/`.
- B0 cần đọc `docs/DECISIONS.md` và các API type/mock ở `apps/web/lib/api/`, giữ tương thích với `GET /public/stats`, `GET /public/partners`, và các endpoint `/admin/site_stats`, `/admin/partners`.
- Luật role/position, whitelist profile, server-side Solana wallet derivation, admin allowlist, audit log và HTTP 401/403 là các yêu cầu bảo mật cần test.
- Frontend đang dùng cấu hình tạo ví nhúng cho người chưa có ví; yêu cầu sản phẩm là mọi tài khoản có ví Solana nhúng, kể cả người dùng đăng nhập bằng ví ngoài. Cần phối hợp Frontend để xử lý trước khi xác nhận E2E.

## Quyết định hạ tầng

- Privy: app đã tạo; App ID dùng trong cấu hình thích hợp. Secret đã được chia sẻ qua chat và cần được xoay vòng trước production; không đặt giá trị bí mật trong repo hay PR.
- Render workspace: `gimmeidea-test`. Tại lần kiểm tra, đã có service các dự án khác; chưa có database Postgres và chưa có service `dsuc-website-api`. Không động tới service cũ.
- ORM: chủ dự án chưa chọn; B1 đề xuất trước khi chốt và ghi vào `docs/DECISIONS.md`.
- Domain mục tiêu: `api.dsuc.website`; thao tác DNS và production triển khai cùng chủ dự án.
- Chưa có migration, build, test API hay deployment Backend nào được thực hiện.

## Quy trình nghiệm thu

1. Một session, một worktree, một branch cho mỗi task; không hai worker cùng sửa một nhóm file.
2. Worker mở PR nhỏ vào `main`; orchestrator kiểm tra diff, quyền sở hữu file, test, build, log commit và quy tắc bí mật trước khi đề nghị merge.
3. API đổi phải cập nhật `contracts/openapi.yaml` và `docs/ENDPOINTS.md` cùng PR; frontend nhận thông báo thay đổi hợp đồng.
4. Không push hoặc force-push `main`; không tự viết lại lịch sử đã có.
