# STATUS — Backend

Bảng điều phối Backend cho dsuc.website. Chỉ Backend Orchestrator cập nhật file này. Không dùng bảng trạng thái này thay cho việc xem diff, test và CI của từng PR.

Cập nhật: 2026-11-20 (Asia/Ho_Chi_Minh)

## Checkpoint tiếp quản 20/11/2026

- Nền đã fetch và đối chiếu GitHub: `580b1d96940e85f4e8dc6adbac005a546571eca5`. Router lưu ở `be/router-foundation-saved` vẫn đúng `26846877bf764738bce3851326f95ad48bf5e8a6`; PR #72 đóng, chưa merge.
- Supabase connector đã xác minh `dsuc-lab` không còn trong danh sách. Organization được chỉ định đúng tên/ID và Free, giá project $0/tháng. Đã tạo project **`dsuc-website` / `qhjlstvpybbkzfcojthg`**, Singapore, PostgreSQL **17.12.0.000**, kiểm tra lại **ACTIVE_HEALTHY**. Không thay đổi `thezah`.
- CLI **3.2.0** đã tải từ release chính thức và kiểm SHA-256. Help thực tế yêu cầu hosted `db push --remote --yes`; chưa link hoặc apply migration vì môi trường thiếu `SUPABASE_ACCESS_TOKEN`/`SUPABASE_DB_PASSWORD`. Dashboard yêu cầu đăng nhập. **P0 chưa hoàn thành**; không dùng connector SQL để thay cho gate CLI.
- Session đang thực thi riêng: DB-01 (`be/supabase-db`, #77), CORE-01 (`be/router-review`, #73), QA-01 (`be/staging-qa`, #68). Mỗi session có worktree riêng. Chỉ DB-01 sở hữu migration; chỉ CORE-01 sở hữu router/core; QA-01 sở hữu kiểm kê coverage và tài liệu kiểm thử. PR sẽ được bổ sung sau khi worker kiểm tra xong.
- Hiện vẫn chỉ **2/77 operations có handler trên main** (`GET /health`, `POST /auth/session`), **0 operations được xác minh tại staging HTTPS**. Chưa có API deployment/Privy token thật hoặc FE→API→DB smoke. Production giữ `NEXT_PUBLIC_API_MOCK=1`.
- Tiếp theo: review/CI/merge router và schema; sau khi schema thống nhất mới mở Profile/Projects, Members, Public Content trên các module riêng. Blocker secret chỉ chặn hosted CLI và live DB smoke; tiếp tục các tác vụ độc lập.

## Tiến độ router / DB

- Router #82 đã review và merge (`ce3a438`), API/PostgreSQL 16 CI **27/27 test, 0 skip**, hygiene đạt. Chỉ bổ sung registry, chưa thêm nghiệp vụ.
- DB #83 đang review/CI trên nền router: canonical Supabase migration private `dsuc`, 24 bảng (23 nghiệp vụ + guard), local CLI và **36/36 test, 0 skip** trên PostgreSQL 15. Chưa xác nhận hosted apply/API connection.
- QA #80 đã merge; #85 tách inventory và runtime probe đang chờ CI/review. BE-01 đã chạy session đọc/thiết kế, chưa code cho tới khi #83 merge.
- Checkpoint đầy đủ: [BE-TAKEOVER-CHECKPOINT-2026-11-20.md](BE-TAKEOVER-CHECKPOINT-2026-11-20.md). Các trạng thái tiếp quản phía trên là snapshot lịch sử; dùng checkpoint mới và GitHub hiện hành.

## Hosted database acceptance

- DB #83 đã merge tại `d154f16`: **36/36 test, 0 skip** trên PostgreSQL 17.12 CI. CLI đã dry-run/apply migration `20261119175551` lên project mới, history khớp; hosted SQL lint không lỗi.
- API pool Node đã kết nối Supabase thật với TLS certificate/hostname verification, 24 bảng đều RLS; ba role Data API bị từ chối đọc; health local dùng hosted DB trả 200. Chưa phải HTTPS staging hoặc Privy token thật.
- CLI advisor phase thiếu quyền đọc riêng nên fail sau push (không rollback migration). Connector đã kiểm security/performance/health: không WARN/ERROR; chỉ INFO RLS không policy chủ ý chặn mặc định và index chưa dùng trên DB mới.
- QA #85 đã merge (`093bafa`); BE-01/02/03 đang code trên module riêng sau gate DB/router. Đếm handler trên main vẫn 2/77, staging 0; production mock giữ nguyên.

## Task

| # | Task | Branch | Phụ thuộc | Trạng thái | PR / ghi chú |
|---|---|---|---|---|---|
| B0 | OpenAPI 3.1 v1, ví dụ JSON và `docs/ENDPOINTS.md` | `be/contract` | Không | Xong | Issue #13, PR #33; B0.1 #49 PR #50 merge; 77 operations/57 paths; OpenAPI validator + JSON CI đạt |
| B1 | TypeScript HTTP, `pg`, `/health`, migrations, Render template | `be/scaffold` | F0 và B0 đã merge | **Xong** | Issue #20 đóng; PR #61 merge; 23 bảng, CI API/PostgreSQL 16 + FE build đạt; chỉ có `/health` chạy thật |
| B2 | Privy token verification, user upsert, Solana wallet sync, shared RBAC guard | `be/auth` | B1 đã merge | **Code xong, đã merge; staging chưa nghiệm thu** | PR #67 merge tại `4f57aa1`; API CI 15/15, web, OpenAPI, commit-hygiene đều đạt; Issue #68 chờ staging thật |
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
- `apps/api/` đã merge ở PR #61: Node 22/TypeScript HTTP, `pg`, 23-table SQL migration, Postgres connection readiness và tests. **`GET /health` và `POST /auth/session` đã có handler; 75 operations khác vẫn là contract, chưa có nghiệp vụ.** Không sửa `apps/web/`.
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
- B1 PR #61 và B2 PR #67 đã merge. FE #64/#65/#63/#66/#70 đã merge; B2 được đồng bộ lên FE main `35bdb1f`, sửa lỗi DB bootstrap về 500 theo contract, Web CI và API CI đều thành công (15/15 test, 0 skip). Commit merge B2: `4f57aa1`. B3/B4/Admin chưa có handler. Bàn giao FE mới nhất: `docs/BE-FE-B2-CHECKPOINT-2026-11-20.md`. Issue #68 vẫn chờ staging HTTPS + PostgreSQL + Privy thật.
- Domain mục tiêu: `api.dsuc.website`; thao tác DNS và production triển khai cùng chủ dự án. Issue #68 là checklist staging HTTPS/PostgreSQL và thông tin bàn giao FE; chưa tạo service/DB hay được phê duyệt chi phí.
- Đã có migration, build và test API trên Postgres tạm của CI. **Chưa có Render deploy, DB production, DNS/TLS, OAuth thật hoặc giao dịch ví thật được thử.**

## Quy trình nghiệm thu

1. Một session, một worktree, một branch cho mỗi task; không hai worker cùng sửa một nhóm file.
2. Worker mở PR nhỏ vào `main`; orchestrator kiểm tra diff, quyền sở hữu file, test, build, log commit và quy tắc bí mật trước khi đề nghị merge.
3. API đổi phải cập nhật `contracts/openapi.yaml` và `docs/ENDPOINTS.md` cùng PR; frontend nhận thông báo thay đổi hợp đồng.
4. Không push hoặc force-push `main`; không tự viết lại lịch sử đã có.
