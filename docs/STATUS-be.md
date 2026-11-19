# STATUS — Backend

Cập nhật 2026-11-20 (Asia/Ho_Chi_Minh). Backend Orchestrator sở hữu tài liệu này. Trạng thái dưới đây phân biệt handler đã merge, kiểm thử PostgreSQL và nghiệm thu staging thật.

## Mốc hiện tại

- Main đã đối chiếu GitHub: `d521d1d1c6a4cdaaa32103df590d71ed173172bf` (sau #101/#109/#113 và FE #110). Router #82, database #83, public content #87, Members #89, Profile/Projects #88, attempt policy #91 và fixture isolation #93 đã merge. PR #72 đóng và chưa merge; code router được review lại qua #82.
- **72/77 operations đã có implementation được review**: health/auth session (2), Profile/Projects (6), Members (3), public stats/partners/departments (3), Academy (14), Admin users/departments/content/audit/read-schema (22), Badges (10), Admin Courses/Tracks (12). Ba generic mutations chưa có đầy đủ domain adapters nên chưa tính hoàn chỉnh. Xem [inventory](BE-OPERATION-COVERAGE.md); inventory không chứng minh live success.
- Supabase mới `dsuc-website` / `qhjlstvpybbkzfcojthg`, Singapore, Free $0/tháng, PostgreSQL 17.12, đã ACTIVE_HEALTHY. `dsuc-lab` không còn; không thay đổi `thezah`.
- Canonical Supabase CLI 3.2.0 đã apply `20261119175551_initial_private_schema` và `20261119182755_freeze_attempt_policy`; history khớp, hosted SQL lint đạt. Private schema `dsuc`: 23 bảng nghiệp vụ + guard, toàn bộ RLS; Data API không expose schema. Node kết nối PostgreSQL thật với xác minh TLS/hostname và health 200.
- CLI advisor phase thiếu quyền đọc riêng sau push; không phải migration thất bại. Connector đã kiểm security/performance/health: không WARN/ERROR; INFO default-deny RLS và index mới chưa dùng được ghi nhận. Forward runtime-role #96 đã merge (`6eac909`), CLI apply `20261119184021`, history/lint đạt. Runtime login riêng đã xác minh TLS, DML/audit rollback và từ chối DDL/audit update/migration history 3/3; đang đổi staging deployment. Connector security và health không có finding; performance còn 36 INFO unused-index.
- API staging [Render](https://dsuc-website-api-staging.onrender.com), service `srv-dbvjvnf40ujc73dvkov0`, workspace `gimmeidea-test`, Free Singapore, deploy thủ công. Deployment LIVE đã xác minh: `dep-dbvjvnn40ujc73dvkqhg`, SHA `180ef4f4d022414e670b86851c1d6474cfd2d451`. Deployment cập nhật `dep-dbvk96740ujc73e0gli0` / `e287db5` đã LIVE và HTTP/CORS đạt. Deployment runtime credential `dep-dbvkbue1egvs73ai57p0` / `6eac909` đã LIVE; bốn public GET200 và runtime PostgreSQL sessions đã được xác minh. Academy/Admin đã deploy LIVE `dep-dbvkep0n74is739rsut0` / `1ce57c3`; public HTTP/CORS và missing-bearer guards đạt, positive authenticated flows chưa chạy.
- FE staging riêng [Vercel](https://dsuc-website-staging.vercel.app), project `prj_PrhQRt0opE9pgX05OqcWpRbpDR42`, active deployment `dpl_Doa382z4Q8dLQrQxXfzK4mHbFqjF`, SHA `180ef4f`. Cấu hình mock=0 chỉ ở project staging riêng. Không sửa cấu hình mock hoặc alias production.
- Harness staging health/CORS desktop + mobile từng 5/5 đạt trên build180. Chạy lại sau deploy e287db5: **4/5 đạt**, mobile health bị request guard `outside_staging_target` trước send; FE đang điều tra, chưa công bố nghiệm thu browser mới. HTTPS health, stats, partners, departments đều 200; origin không được phép 403, thiếu bearer `/me` 401. Đây là 4 public operations được kiểm tra live; chưa có phiên Privy thật để nghiệm thu auth hoặc các flow có đăng nhập. Không seed nội dung giả để nhận nghiệm thu.

Main kết hợp sau #94/#98 đã chạy fresh UTF8 PostgreSQL: **92/92 test đạt, 0 skip**, build đạt. Issue #77 P0 database đã đóng với bằng chứng; #68 vẫn mở cho Privy/FE staging nghiệm thu. Vercel preview bị provider build-rate-limit; API/hygiene CI vẫn đạt, không nâng gói.

## Công việc và session

| Session | Branch / issue / PR | Trạng thái |
|---|---|---|
| CORE-01 | `be/router-review` / #73 / #82 | Đã merge; CI 27/27 tại mốc router |
| DB-01 | `be/supabase-db` / #77 / #83, #91 | Baseline và policy đã merge/apply; session đang sở hữu duy nhất forward migration runtime role |
| BE-01 | `be/profile-projects` / #51 / #88 | Đã merge; CI 52/52 không skip |
| BE-02 | `be/member-directory` / #51 / #89; fixture #93 | Đã merge; Members 8/8 domain; full CI đạt sau cô lập fixture |
| BE-03 | `be/public-content` / #51 / #87 | Đã merge; CI 42/42 tại mốc public content |
| BE-04 | `be/academy` / #52 / #94 | Đã merge #94; CI PG17 80/80, root 15/15 domain tests đạt |
| BE-05 | `be/admin-users-audit` / #53 | Đã merge #98; CI PG17 77/77, root 12/12 domain tests đạt; 3 generic mutations chỉ hỗ trợ content |
| BE-06 | `be/admin-badges` / #54 | Đã merge #109; CI114/114 PG17, root13/13 domain; immediate hooks/central registry đang tích hợp |
| BE-07 | `be/admin-courses` / #55 | Đã merge #101; CI117/117 PG17, root16/16 domain; central registry đang tích hợp |
| BE-08 | `be/playground-grader` / #56 | Foundation #102 và fixture fix #108 đã merge; PR111 đang review, 2 ops vẫn PARTIAL thiếu worker/program/tests thật |
| QA-01 | `be/staging-qa` / #68 / #80, #85 | Inventory và acceptance đã merge; full integration/release còn tiếp tục |

Chỉ DB-01 sửa migration. Worker nghiệp vụ không sửa shared router/core, contract hoặc frontend ngoài phạm vi được điều phối. Các PR mới phải rebase main và CI đúng head trước squash merge.

## Điều kiện còn thiếu

- Real Privy OAuth/token, wallet sync, refresh/revocation và tài khoản bị khóa chưa được nghiệm thu staging. App secret có mặt không thay thế kiểm thử token thật. Chưa có dedicated operator storageState/userID; không dùng tài khoản cá nhân hoặc hạ allowed-origin protection.
- Playground và generic cross-domain mutation chưa hoàn thành đầy đủ trên main. Badge/Course/Track handlers đã merge; immediate automation hooks và central adapters đang tích hợp. Academy/HOME learning và Admin users/audit đã merge, chưa nghiệm thu flow staging có token thật. Generic mutation phải fail closed khi chưa có domain adapter.
- Runtime login kế thừa role tối thiểu đã được tạo ngoài Git và verify với hosted PostgreSQL; Render DATABASE_URL đã chuyển riêng staging, deployment mới đã LIVE và health/HTTP công khai đạt. Không ghi password, access token hay connection string có mật khẩu vào Git.
- Full FE → API → PostgreSQL flow, security/E2E, rollback, production DNS/TLS/backup và rollout còn chờ. Không bật production mock=0.

## Phối hợp FE và tiếp tục

Chủ dự án đã cho phép phối hợp trực tiếp với session “Bàn giao frontend dsuc.website”. FE xác minh active staging deployment và chạy lại health/CORS/public 3; FE sở hữu `apps/web`, `docs/STATUS-fe.md`, `docs/DESIGN.md`. Backend sẽ gửi riêng API SHA/deploy ID sau khi LIVE, migration versions và fixture IDs đã được duyệt. Không thay contract shape trong các PR nghiệp vụ đã merge.

Checkpoint tiếp tục: [BE-INTEGRATION-CHECKPOINT-2026-11-20.md](BE-INTEGRATION-CHECKPOINT-2026-11-20.md). Issue #51 và #68 giữ mở vì còn các điều kiện chức năng và auth thật.

## Checkpoint release tiếp theo

- Forward `20261119190817_distinguish_system_audit_actors` (#106) đã merge/apply bằng CLI; hosted history4versions khớp, SQL lint đạt. Security/health advisors không có finding; performance36INFOunusedindex. Required `AdminAudit.actor_user_id` nay string|null cho hệ thống; private actor_source không trả HTTP. FE F6 consumer chưa được sửa/accept do owner chưa sẵn sàng.
- #113 đã merge: code completion yêu cầu proof gắn current published bundle/source/test/program/devnet/lesson/question và operator manifest; legacy accepted-bit fail closed. Chứng chỉ vẫn cấp đúng khi final không phải bài cuối; không cấp ngược từ policy chưa cho phép. CI116/116 không skip.
- FE đã chốt21/21 staging checks tại API1ce57c3 + FE180ef4f: public/CORS/landing ở1440/390; dữ liệu hiện[]; positive auth/persistence NOT RUN. Privy wallet iframe CSP thiếu đúng staging origin; Dashboard chưa đăng nhập. Không gán kết quả21/21 cho main mới chưa deploy.
- Sessions thực thi: BE-05 `be/domain-integration` (adapters/hook), BE-08 `be/playground-submissions` / #56 / PR111 (proof/cache hardening), QA-01 `be/api-hardening` / #100 (ingress/rate/security). BE-04/06/07 đã bàn giao; không coi đang chạy.
- FE consumer còn chờ F6/F11 owner: `lib/admin/audit.ts` phải giữ required nullable actor và hiển thị hệ thống; generic course PATCH phải luôn gửi base_updated_at dù timestamp không đổi. Server không tự lấy latest timestamp để bỏ qua stale guard.
- Render Sandbox có chi phí lớn hơn0; chưa provision. Cần báo giá/duyệt trước worker thật, cùng program devnet và official tests được duyệt. Hai operation Playground chưa được tính hoàn chỉnh. Không nâng gói hoặc đổi production mock.

Chi tiết tiếp tục: [BE-RELEASE-CHECKPOINT-2026-11-20.md](BE-RELEASE-CHECKPOINT-2026-11-20.md).
