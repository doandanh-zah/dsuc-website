# STATUS — Backend

Cập nhật 2026-12-01 (Asia/Ho_Chi_Minh). Bàn giao điều phối: [BE-ORCHESTRATOR-HANDOFF-2026-11-23.md](BE-ORCHESTRATOR-HANDOFF-2026-11-23.md). **Backend chưa đạt nghiệm thu 100%.** Code đã review, test PostgreSQL và từng flow hosted là các mức bằng chứng riêng.

## Hẹn lịch gửi email Admin (issue #284) · 31/12/2026

- Migration `20261231180000_email_broadcast_scheduling.sql` bổ sung `scheduled_at`, `cancelled_by`, trạng thái `'scheduled'` và partial index `email_broadcasts_scheduled_due_idx` trên `dsuc.email_broadcasts`.
- Mở rộng `POST /admin/emails/send` (và MCP `send_email_broadcast`) hỗ trợ `scheduled_at` (ISO 8601, tương lai > 60s và ≤ 90 ngày, chặn đi kèm `test_only: true`); khi có `scheduled_at` sẽ lưu `status = 'scheduled'`, ghi `audit_log` và chưa đẩy Resend.
- Cập nhật `POST /internal/email/tick` (`runEmailOutboxTick`, tương thích pool `max: 1`) quét broadcast `status = 'scheduled' AND scheduled_at <= now()`, kiểm tra lại quyền Admin sống của người tạo, resolve danh sách người nhận tại thời điểm gửi (loại suppression & user khoá) rồi chuyển vào outbox gửi Resend chống gửi trùng.
- Bổ sung `PATCH /admin/emails/{id}` (`adminUpdateScheduledEmail`) và mở rộng `POST /admin/emails/{id}/cancel` (`adminCancelEmailBroadcast`, trả `409 broadcast_not_scheduled` khi không còn huỷ được, lưu `cancelled_at` / `cancelled_by`) cùng query `?status=` trên `GET /admin/emails`.

## Self-service NFT Avatar & MCP `resolve_nft` (issue #275) · 11/12/2026

- Mở rộng `PATCH /me` (`MePatch`) nhận thêm `nft_avatar_url?: string | null` và `nft_mint?: string | null`, dùng chung luật validate từ PR #273 (tự clear `nft_mint = null` khi `nft_avatar_url = null` mà không truyền `nft_mint`).
- Bổ sung `POST /me/nft/resolve` (`operationId: resolveMyNft`) cho mọi tài khoản đã đăng nhập (`status = active`, rate-limit nhóm `expensive`), tái sử dụng 100% logic & mã lỗi của `POST /admin/nft/resolve`.
- Bổ sung MCP tool `resolve_nft` (scope `admin:write`, read-only) để agent MCP có thể resolve NFT metadata onchain trước khi gọi `update_user`.

## Admin Avatar & Solana NFT Avatar (issue #271) · 11/12/2026

- Migration `20261211120000_user_nft_avatar.sql` bổ sung `nft_avatar_url` và `nft_mint` (nullable, check constraint) trên `dsuc.users`, trả về đầy đủ trong `Me`, `AdminUser`, `FeaturedMember`, `MemberSummary`, `MemberDetail`.
- Mở rộng `PATCH /admin/users/{id}` (và MCP `update_user`) cho phép Admin cập nhật `avatar_url`, `nft_avatar_url`, `nft_mint` (validate `https://`, ≤ 2048 ký tự, chặn `.svg`/userinfo/`javascript:`/`data:`/`blob:`, validate base58 mint 32 byte, tự clear `nft_mint` khi `nft_avatar_url = null`, ghi `before`/`after` vào `audit_log`).
- Bổ sung `POST /admin/nft/resolve` (Admin-only, nhóm rate limit `expensive`): trích xuất mint từ base58 hoặc link Solscan / Tensor / Magic Eden / Solana Explorer, resolve metadata onchain (ưu tiên DAS `getAsset`, fallback Metaplex Token Metadata PDA `getAccountInfo` + decode Borsh + fetch JSON), chuẩn hoá `ipfs://` & `ar://`, có SSRF guard (chặn private IP/DNS, giới hạn 512 KiB & timeout 6s, chặn `.svg`).

## Hệ thống gửi email qua Resend (issue #249) · 01/12/2026

- Migration `20261201160000_email_broadcasts.sql` bổ sung bảng `dsuc.email_broadcasts` (49 bảng, 50 RLS policies, append-only `SELECT, INSERT` cho `dsuc_api`).
- **Tự động khi xuất bản khoá học**: `POST /admin/courses/{id}/publish` nhận body optional `{ notify_learners?: boolean }`, gửi batch qua Resend (`/emails/batch`, 100 mail/lô) theo `visibility` (`public` → `all`, `member_only` → `members_and_mentors`) sau khi transaction publish đã commit (lỗi Resend không làm fail publish), lưu lịch sử `kind='course_published'` + trả `email_notification`.
- **Thủ công trong Admin**: `GET /admin/emails`, `POST /admin/emails/preview`, `POST /admin/emails/send` (hỗ trợ `test_only`, 4 nhóm `audience`, template HTML DSUC escape XSS an toàn, ghi `audit_log`, rate limit nhóm `expensive`).
- **Remote MCP (`admin:write` / `academy:write`)**: bổ sung 3 tool Admin `list_email_broadcasts`, `preview_email_audience`, `send_email_broadcast` (ghi `audit_log` kèm `via_agent`, áp rate-limit `expensive`) và tham số tuỳ chọn `notify_learners` trên `publish_course`.

## Phân quyền khoá học Academy `public` vs `member_only` (issue #241) · 30/11/2026

- Hỗ trợ `visibility: "public" | "member_only"` (mặc định `"public"`, đồng bộ 2 chiều với `members_only` theo quy trình `draft → publish`, ghi audit log) trên `POST /admin/courses`, `PATCH /admin/courses/{id}`, `AdminCourse`/`CourseDraft` và MCP `create_course`/`update_course`.
- `GET /courses` trả toàn bộ khoá `published` kèm `visibility` và `access_locked`; `GET /courses/{slug}` trả syllabus với mọi chương `status: "locked"` (không lộ nội dung) cho `community` trên khoá `member_only`; mọi endpoint bài học/subtitle/test/exercise đều chặn `403 members_only`.

## Mở quyền Admin cho Trưởng các ban (issue #232) & `media_id` subtitle (issue #234) · 28/11/2026

- **Issue #234**: bổ sung query param tuỳ chọn `media_id` (slug của `ReadingMediaItem.id`) trên `GET /lessons/{id}/subtitles` để phân biệt chính xác nhiều đoạn `media[]` dùng chung một `video_asset_id` khi `clip=true`, đưa `(media_id, start_seconds, end_seconds)` vào `ETag`, giữ tương thích ngược 100% khi không truyền `media_id`.
- **Issue #232** (`e6cd11a`, `dpl_nL2TB5NqExjiV3usg7HVQ9hzEUrx`): mở rộng `isAdmin` trên server (`POST /auth/session`, middleware `/admin/*`, `withAdminTransaction`, `GET /admin/users?admin=true`, OAuth MCP `/oauth/requests/*` & `authenticateAccessToken`): `status = 'active'` VÀ `role = 'member'` VÀ (`position ∈ {president, vice_president, corelead, media_lead}` HOẶC `EXISTS (SELECT 1 FROM departments WHERE lead_user_id = user.id)`).
- Giữ nguyên duyệt/thu hồi bài code (`/admin/exercise-approvals`) chỉ cho `president` / `vice_president`; cập nhật `lead_has_admin_position` chỉ chặn core admin (`president`/`vice_president`/`corelead`) khi gán Media lead và đồng bộ `protectLastAdmin`.

## Hồ sơ provider đã xác minh (issue #227) · 27/11/2026

- Privy user lookup server-side chuyển tên, ảnh thực có và username từ Google/GitHub/X theo thứ tự ổn định. Dùng validation hồ sơ hiện hữu; không fetch ảnh hoặc giả lập ảnh/names từ địa chỉ ví.
- Bootstrap tạo/link hoặc bổ sung từng trường null/blank của tài khoản active hiện có. Giữ dữ liệu User/Admin đã đặt và toàn bộ dữ liệu thành viên/featured/badges. Handle ưu tiên email như #223, fallback username provider, tránh `featured`, giữ unique-constraint retry và khoá đồng thời. Không có dữ liệu provider thì vẫn cho đăng nhập để FE hoàn thiện; không thêm field bắt buộc hoặc gate API.
- Không migration, không chạy backfill production. Kiểm thử metadata giả và PostgreSQL không thay cho nghiệm thu OAuth X/GitHub/wallet thật; bằng chứng CI/deploy được ghi tại PR/Issue #227.

## Admin handle và handle đăng nhập đầu (issue #223) · 27/11/2026

- HTTP Admin PATCH và MCP `update_user` nhận handle canonical không null, lỗi `invalid_handle`/`handle_taken` tại field handle. Cho sửa handle chính mình, giữ guard quyền và audit transaction; sửa riêng handle giữ member number/featured.
- Tạo/link hồ sơ lần đầu sinh handle từ email đã xác thực bởi Privy, giữ handle pre-provisioned. Chuẩn hoá và suffix collision được ghi tại ENDPOINTS; unique constraint/savepoint xử lý race. Đăng nhập lặp và wallet không email không đổi handle; không backfill user cũ, không chọn featured tự động, không cần migration.

## Admin chọn thành viên nổi bật (issue #219) · 27/11/2026

- Mở rộng `AdminUser` với boolean `featured` và `AdminUserPatch` với `featured?: boolean`; áp dụng cho HTTP Admin và tool `update_user` của MCP. Admin được chọn/gỡ chính mình nhưng các rào self role/position, self-lock và last-admin giữ nguyên.
- `featured=true` chỉ nhận user active, role member/mentor, handle hợp lệ và có `member_number`; lỗi trả 422 `featured_ineligible`, field `featured`. `featured=false` vẫn gỡ được user đã mất eligibility. Request lặp là no-op; thêm lại append cuối theo `sort_order` ổn định.
- Mỗi thay đổi thật ghi audit `create`/`delete` trên `featured_members` cùng transaction. Public `GET /members/featured` tiếp tục lọc eligibility nên role/status/profile thay đổi không làm lộ user không hợp lệ.
- Không cần migration: dùng bảng `dsuc.featured_members` hiện hữu; không seed hoặc tự chọn user production.

## Kiểu Fetch trong bước đóng gói Function · 26/11/2026

- Tái hiện chẩn đoán `Response` của bộ biên dịch Function: language-service host không phân giải realpath của symlink pnpm nên không tìm thấy `undici-types` gián tiếp dưới `@types/node`; cùng chương trình với realpath có 0 chẩn đoán.
- Entry `api/index.js` nạp `dist/vercel/src/vercel-handler.js` do `build:vercel` tạo; giữ kiểm tra kiểu Node 22 của repo trước khi đóng gói và dùng JavaScript đã biên dịch trong Function. Giữ cổng cấu hình bắt buộc, rewrite, vùng `sin1`, thời lượng 60 giây và lịch publisher.
- Regression test biên dịch vào thư mục tạm, nạp entry thật với TypeScript loader bị tắt và xác nhận HTTP `503 service_unavailable` khi cổng cấu hình chưa bật. Kết quả test/CI và deployment được ghi trong PR tương ứng.

## DSUC Social Pha 3 (`social.dsuc.website`, issue #191) · 26/11/2026

- **OAuth 2.0 + PKCE + mã hoá token AES-256-GCM**: bổ sung `POST /social/channels/{key}/oauth/start` và `POST /social/channels/{key}/oauth/callback` (Approver-only) cho 6 kênh (`x`, `facebook`, `instagram`, `linkedin`, `tiktok`, `threads`). Token được mã hoá AES-256-GCM với `SOCIAL_TOKEN_ENCRYPTION_KEY` (AAD gắn theo kênh) vào `dsuc.social_channels.encrypted_credentials` (không cần migration mới); tuyệt đối không trả token hay ghi vào `audit_log`.
- **Bộ đăng bài tự động (Scheduled Publisher)**: bổ sung `POST /social/publisher/run` (Approver chạy tay) và `POST /internal/social/publish` (xác thực `Bearer SOCIAL_CRON_SECRET` / `CRON_SECRET` bằng `timingSafeEqual`) kèm Vercel static schedule `social-publisher` (`*/15 * * * *`, `Asia/Ho_Chi_Minh`) trong `apps/api/vercel.json`. Dùng `pg_try_advisory_xact_lock`, tôn trọng `emergency_paused`, trạng thái `enabled` và khung giờ/`active_days` của agent `publisher`, tự đánh dấu kênh `disconnected` khi provider trả 401/403.

## DSUC Academy Multi-Language Subtitles (issue #201) · 26/11/2026

- **PR #207 (`f65d2e5`) + PR #208 (`d1f40d4`)**: đã áp migration `20261125080000_academy_subtitles.sql` lên Supabase hosted (`qhjlstvpybbkzfcojthg`) — **13 migration**, **48 bảng** `dsuc`, **49 RLS policies**; triển khai 19 endpoint Learner/Admin (`ETag`/`304`, `clip=true`, 2 MB `PUT`, CORS `If-None-Match`/`ETag`) + 15 tool Academy MCP (tổng 37 tool Academy / 80 tool `admin:write`).
- **Deploy production (`dsuc-website-api-pilot`)**: `dpl_7XFyfLgRLPuDX2L8FwCKxmgjEXm9` (`READY`, source `d1f40d4`, `sin1`), 0 runtime errors.

## DSUC Social Pha 1 & Pha 2 (`social.dsuc.website`, issue #191) + bộ lọc Audit log · 25/11/2026

- **CORS `social.dsuc.website` + PR #196 (`e1cab12`)**: đã thêm `https://social.dsuc.website` vào `CORS_ORIGINS` của `dsuc-website-api-pilot` và bổ sung bộ lọc server-side cho `GET /admin/audit-log` (`via_agent`, `actor_user_id`, `table_name`, `action`, `since`, `until`) + MCP `list_audit_log`; deploy `dpl_63GGDqix1v2xT5ve85MsLPgjqGKg` xanh, preflight `OPTIONS` từ `social.dsuc.website` trả `204`.
- **PR #197 (`9ef7f98`) — Social Pha 1**: đã áp migration `20261125030000_social_workspace.sql` lên Supabase hosted (`qhjlstvpybbkzfcojthg`) — **12 migration**, **43 bảng** `dsuc`, **44 RLS policies**, 0 bảng thiếu RLS, 0 grant Data API, security advisor sạch; seed 6 kênh và 3 agent (`gpt-4.1-mini`). Toàn bộ 19 endpoint `/social/*` + RBAC (`canAccessSocial`, `isSocialApprover`) + audit log đã deploy live (`dpl_GEKXPFz8XYH9TgzVVjARudsXYgDb`).
- **Social Pha 2 (LLM phía server)**: bổ sung `POST /social/agents/draft-caption` và `POST /social/agents/suggest-schedule` (giới hạn tốc độ nhóm tác vụ nặng, tôn trọng trạng thái pause của agent, cấu hình bằng `SOCIAL_LLM_API_KEY` / `SOCIAL_LLM_BASE_URL` / `SOCIAL_LLM_MODEL` server-only).
- **Đồng bộ FE**: FE đã merge PR #198 (`10d9ee4`, `/oauth/consent` + `/agents` + `/users`) và PR #199 (`30b69c4`, #187 + #188) → chuyển `AGENT_DEFAULT_SCOPE=admin:write` trên Vercel.

## MCP toàn quyền Admin (`admin:write`, 65 tool) + tạo sẵn thành viên theo email · 25/11/2026

- **PR #192** (`c30d190`): đã áp migration `20261124120000_admin_mcp_and_preprovisioned_users` lên Supabase hosted (`qhjlstvpybbkzfcojthg`) qua connector trước khi squash merge (head `fb9f9ad`, CI PG17 `api` + `restore-drill` + `api-contract` + `commit-hygiene` xanh 100%).
- **Supabase sau migration**: **11 migration**, **32 bảng** `dsuc`, 0 bảng thiếu RLS, 0 grant Data API, `users.privy_did` nullable kèm `users_identity_present`, `oauth_grants`/`oauth_authorization_requests` cho phép `academy:write` và `admin:write`; security advisor sạch (chỉ 2 mục `INFO` thiết kế sẵn của `rate_budgets`).
- **Tính năng mới**:
  - `POST /admin/users` tạo sẵn thành viên theo email (`privy_did = null`), tự cấp `member_number`, giữ nguyên mọi invariant + `protectLastAdmin` chỉ tính admin active đã có `privy_did`; khi user đăng nhập Privy lần đầu bằng email đó, `POST /auth/session` tự liên kết `privy_did` nguyên tử kèm system audit `link_privy`.
  - MCP mở rộng lên **65 tool** dưới scope `admin:write` (22 tool Academy + 43 tool Admin phủ 100% API Admin, kể cả `approve_exercise`/`revoke_exercise_approval` cho President/VP và quản lý kết nối agent). Grant `academy:write` cũ giữ tách biệt (22 tool Academy). `AGENT_DEFAULT_SCOPE` giữ `academy:write` cho tới khi FE cập nhật màn `/oauth/consent`.
- **Deploy production (`dsuc-website-api-pilot`)**: deployment `dpl_8B8ZfNyzgr17oetXgrwrdHWNmsKV` (`READY`, source `c30d190`, `sin1`) đang giữ alias `https://api.dsuc.website`. Rollback gần nhất: `dpl_GG6FoeDYVVHetJ7jESw8oNQCwfrr` (`653dca8`).
- **Smoke test live sau deploy**: `GET /health` 200, `GET /public/stats` 200, `GET /.well-known/oauth-protected-resource` & `/.well-known/oauth-authorization-server` 200 với `scopes_supported: ["academy:write","admin:write"]` và `resource_name: "DSUC Admin (MCP)"`, `POST /admin/users` (không token) 401, `POST /mcp` (không token) 401 kèm `WWW-Authenticate`; Vercel runtime errors (1h): 0.
- **Chờ FE**: cập nhật `/oauth/consent` & `/admin/agents` cho scope `admin:write` (sau đó bật `AGENT_DEFAULT_SCOPE=admin:write` trên Vercel) và chạy `node apps/web/scripts/sync-learner-contract.mjs`.

## Multi-choice, metadata duyệt bài code và deploy production · 24/11/2026

- **PR #184** (`ed1fda2`): đã merge — khai báo 12 thao tác OAuth/MCP vào `apps/api/scripts/audit-operations.py` (coverage 90/92).
- **PR #187** (`032cb56`, đóng #185): đã merge — bổ sung `created_by`, `created_via_agent`, `updated_at`, `description`, `files` (không gồm `solution_files`) vào `GET /admin/exercise-approvals`. Không có migration.
- **PR #188** (`653dca8`, đóng #186): đã áp migration `20261123190000_multi_choice_questions` lên Supabase hosted (`qhjlstvpybbkzfcojthg`) qua connector trước khi squash merge (head `0411dfc`, review độc lập APPROVE, CI exact head xanh toàn bộ). Đã kiểm tra sau migration: **10 migration**, **32 bảng** trong `dsuc`, 0 bảng thiếu RLS, 0 grant cho `anon`/`authenticated`/`service_role`, `questions_kind_check` cho phép `multi_choice`, `lesson_answers.answer_json` (`jsonb`, check array), `dsuc_api` giữ đủ quyền CRUD; security advisor chỉ còn 2 mục `INFO` thiết kế sẵn (`rate_budget_secret`, `rate_budgets`).
- **Deploy production (`dsuc-website-api-pilot`)**: deployment `dpl_GG6FoeDYVVHetJ7jESw8oNQCwfrr` (`READY`, source `653dca8`, region `sin1`) đã tự gắn alias `https://api.dsuc.website` (bao gồm cả #185 và #186). Rollback gần nhất: `dpl_D4oHUcJWsnyJ42JS4KhMXog3BjsC` (`3aba1d9`).
- **Smoke test live sau deploy** trên `https://api.dsuc.website`: `GET /health` 200, `GET /public/stats` 200, `GET /.well-known/oauth-protected-resource` 200, `GET /me` 401, `GET /admin/exercise-approvals` không token 401, `POST /lessons/{id}/answers` không token 401, `POST /mcp` không token 401 kèm `WWW-Authenticate`, `OPTIONS /admin/exercise-approvals` (`Origin: https://admin.dsuc.website`) 204 với CORS header khớp; Vercel runtime errors (1h): 0.
- **Phối hợp FE (#185/#186)**: PR #188 chủ ý không sửa `apps/web/lib/api/learner-types.ts` để tránh vỡ web typecheck; sau khi API đã live, bên FE chạy `node apps/web/scripts/sync-learner-contract.mjs` cùng lúc bật UI #185/#186.
- **Quyết định vận hành chủ dự án đã chốt**: ưu tiên Free ($0) toàn dự án — backup hosted chạy `pg_dump` thủ công theo [BE-BACKUP-RESTORE.md](BE-BACKUP-RESTORE.md); giữ Render `srv-dbvjvnf40ujc73dvkov0` làm standby ($0), không đổi DNS/Render; Playground #56 không mở Render Sandboxes trả phí, tạm giữ `grader_unavailable`.

## Code exercise qua MCP + duyệt bởi President/VP · 23/11/2026

- Agent tạo/sửa/xoá exercise của câu `code` qua MCP (`get_exercise`, `create_exercise`, `update_exercise`, `delete_exercise`; tổng 22 tool). Agent không duyệt được.
- Duyệt: migration `20261123150000_exercise_approvals` (bảng thứ 32), `GET/POST /admin/exercise-approvals`, `DELETE /admin/exercise-approvals/{id}`; chỉ President/VP duyệt/thu hồi, mọi admin xem hàng chờ. Publish, đọc bài của học viên, chứng nhận hoàn thành bài code và grader dùng chung một cổng kiểm tra.
- FE đã merge màn `/admin/exercise-approvals` (`79def98`). Còn chờ chủ dự án: grader Playground thật (#56), nên học viên chưa được chấm bài code. Chưa chạy trọn luồng agent → duyệt → publish trên production.

## Agent MCP và tuỳ chọn câu hỏi/test · 23/11/2026

- #170 (issue #162) đã merge `0d99cf2`: `shuffle_options`, `shuffle_questions`, `questions_per_attempt` (bộ câu rút được lưu theo lượt), `attempt_count` chỉ đọc, `solution_files` chỉ admin. Migration `20261122120000` đã apply hosted qua connector, kiểm cột/grant/RLS. Review độc lập APPROVE WITH NITS; CI exact head xanh.
- #169 (issue #166) đã merge `c98f6a5`: MCP server `POST /mcp` (16 tool chỉ Academy; thêm `create_track`/`update_track` sau đó → 18) + OAuth 2.1 (DCR, PKCE S256, refresh xoay vòng + phát hiện dùng lại, grant tối đa 90 ngày, consent chỉ admin, `redirect_origin_known` chống lừa consent), quản lý kết nối agent, audit `via_client_id`. Review bảo mật độc lập 2 vòng, đã sửa toàn bộ điểm chính; CI exact head xanh (api, web, restore-drill, validate). Migration `20261122200100` đã apply hosted; dấu vân tay cấu trúc hosted khớp local CLI. Hướng dẫn: [BE-MCP-AGENTS.md](BE-MCP-AGENTS.md).
- Deploy `dpl_Aa7KhaC2RwYP3MFRFEm97286M9RE` (source `c98f6a5`) giữ `api.dsuc.website`. Đã kiểm trên host thật: metadata OAuth đúng issuer/resource, `/mcp` không token và token sai trả 401 kèm `WWW-Authenticate`, đăng ký client + authorize chuyển tới `admin.dsuc.website/oauth/consent` (client thử đã xoá).
- FE đã merge trang consent `/oauth/consent`, `/admin/agents`, nhãn agent trong Audit log và các ô tuỳ chọn câu hỏi/test. Chủ dự án đã kết nối agent thật.

## Cutover API sang Vercel · 22/11/2026

Chi tiết và rollback: [BE-API-CUTOVER-2026-11-22.md](BE-API-CUTOVER-2026-11-22.md).

- #150 đã squash merge ở main `dc8fb03d5fd6104f038e57bbe8388fd9a9e76a35` sau review độc lập và CI exact head `1a7a216` **219/219 PASS, 0 skip**. Ngân sách chung `auth`/`protected` chỉ bị tiêu sau khi xác thực.
- Hosted Supabase có **5 migration / 26 bảng**, migration `20261122012859_shared_rate_budgets` áp dụng qua connector Supabase (chủ dự án duyệt), grant/RLS đã kiểm.
- `https://api.dsuc.website` giờ chạy trên Vercel project `dsuc-website-api-pilot`, deployment `dpl_2xdSGfR1GDwRFarZRP1pCbvvwyyh`, CORS staging/public/Admin. Kiểm tra sau cutover đạt (health/public/preflight3origin/403/401/431, TLS chuẩn). Render vẫn chạy làm đường lui.
- #151 đã merge (`84d1d29`): helper diễn tập restore + job CI `restore-drill` chạy trên PostgreSQL 17 cho mọi PR đụng API/schema; lượt CI cuối PASS 5 migration / 26 bảng. Runbook: [BE-BACKUP-RESTORE.md](BE-BACKUP-RESTORE.md). Chưa lấy backup hosted.
- #159 đã merge (`aa0604e`): test HTTP end-to-end cho luồng soạn bài Admin (16 case) + hướng dẫn cho FE [BE-ACADEMY-AUTHORING.md](BE-ACADEMY-AUTHORING.md); publish lỗi `invalid_course` giờ kèm `field = lessons.{lessonId}`. CI exact head **235/235 PASS, 0 skip**. Deploy `dpl_H9Tg8X9uQCxEqZosvqKSVfvsHSde` (source `aa0604e`) đang giữ `api.dsuc.website`; health/public/departments 200, `/me` không token 401.
- Đã đóng issue đã xong trên thực tế: #149 (rate limit chung), #146 (restore drill), #105 (audit actor hệ thống, #106), #134 (domain/CORS API), #68 (staging API).
- Còn mở: FE xác nhận đăng nhập thật và dựng màn soạn bài theo hướng dẫn mới; nội dung Academy thật; backup hosted (cần chủ dự án duyệt); Playground #56 (cần program devnet + test chính thức); nghiệm thu luồng thật #51/#53/#54/#55/#144; tắt Render sau thời gian chạy ổn.

## Đã tạm dừng và bàn giao theo yêu cầu chủ dự án

Mốc tiếp quản mới: [BE-ORCHESTRATOR-HANDOFF-2026-11-22.md](BE-ORCHESTRATOR-HANDOFF-2026-11-22.md). Main đã đối chiếu `7b6cefd1e8f7b614510f7887214fe2fcbf50ff8e` (#148). Tất cả worker dừng; PostgreSQL tạm port55449 đã dừng, cluster restore riêng đã dừng/xoá. Không có hosted migration/deploy/DNS change trong lúc chốt bàn giao. Các mục phía dưới là checkpoint trước pause; trạng thái mới trong handoff được ưu tiên.

- [Draft PR150](https://github.com/doandanh-zah/dsuc-website/pull/150), `be/shared-rate-budgets`, head `a1487f0cdc23c7018123d6266203d46ff8e6eca0`: local217/217 PASS,0skip, normal/pilot typecheck/build đạt. Có migration thứ5 và shared gate; **chưa merge/apply hosted/deploy**. Hosted vẫn4migrations/24tables, local draft26tables. Cần final review/CI trước khi tiếp tục.
- [Draft PR151](https://github.com/doandanh-zah/dsuc-website/pull/151), `be/db-restore-drill`, head `225706a3ec1473d7d8517cf4ecce68e670f3b137`: helper local restore đã push,21guarddenials/restore/failure+signalcleanup đạt trên4migrations/24tables; **runbook chưa viết**, chưa hosted backup/restore, chưa combined5migration drill.
- #145 và #147 đã merge; #143 đóng sau hosted retest. API pilot vẫn deployment5mWj/sourcea139; canonical API vẫn Render. Không nhận Backend100% hoặc production release đã đạt.

## Mốc hiện tại

- Main đối chiếu trước checkpoint: `aea9011cdc1cd58fa9aee0f684d01cb94e9f4c55` (#141). Router #82, các module nghiệp vụ và hardening đã merge; PR72 cũ đóng chưa merge không được dùng làm bằng chứng router trên main.
- **75/77 operations có implementation được review**, xem [inventory](BE-OPERATION-COVERAGE.md). Hai Playground operation vẫn PARTIAL. Không đồng nghĩa75 positive live successes; hợp đồng vẫn77 operations/57paths.
- #139 đã merge native Node22 Vercel adapter: opt-in riêng, raw ingress, full request Promise/waitUntil, lazy restricted pool max1/instance, verified TLS/private context. Local và exact-head CI **199/199 PASS,0skip**. #142 sửa empty static output; hosted pilot đã READY. Render entry/default pool không đổi.
- Hosted review tìm thấy header24KiB vẫn tới health200. PR #145 đã merge application guard16KiB trước Origin/auth/DB tại `a13962d49e6fca690fe9d7eae5cee6b79112e96a`; exact-head CI PostgreSQL **204/204 PASS,0skip**, independent target **24/24 PASS** ở head `dac1f45c94c146d1a495dfcbe736261acd123312`. Issue #143 đã đóng sau fresh hosted retest25/25 và independent4/4 đạt, đúng pin trước/sau.

## Database

Supabase `dsuc-website` / `qhjlstvpybbkzfcojthg`, org `vercel_icfg_J2eRYgij5xrnJZx4KBsyLOwU`, Singapore, PostgreSQL17.12, Free0USD/tháng; đã ACTIVE_HEALTHY. Old dsuc-lab absent; thezah không đổi. P0 #77 đóng.

Official CLI3.2.0 link/push không tương tác, hosted history khớp và lint đạt. Bốn canonical migrations:

1. `20261119175551_initial_private_schema`
2. `20261119182755_freeze_attempt_policy`
3. `20261119184021_restrict_api_runtime_role`
4. `20261119190817_distinguish_system_audit_actors`

Private dsuc có23bảng nghiệp vụ+guard, toàn bộ RLS; anon/authenticated/service_role không app grants/runtime membership. Runtime LOGIN riêng quyền tối thiểu, TLS/hostname verified, không DDL/BYPASSRLS/rolecreate/dbcreate; audit append-only. System audit null actor hợp lệ; human null actor bị từ chối. Security/health advisors0 finding, performance36INFO unused-index tại lần kiểm đã ghi. CLI thiếu quyền advisor-read riêng được xử lý bằng connector fallback; không phải migration failure. Không reset hosted hoặc sửa applied history. Chỉ Backend lead sở hữu migration.

Transaction pooler6543 đã kiểm chỉ đọc: strictTLS, runtime role/search_path đúng trên hai clients và sau rollback, noCREATE, advisory lock transaction serialization PASS,0persistent writes. Vercel pilot dùng6543; Render giữ session5432. Không suy ra full multi-instance/lifecycle acceptance.

## Hosted staging và pilot

| Thành phần | Pin đã xác minh |
|---|---|
| [Canonical API](https://api.dsuc.website), [Render fallback](https://dsuc-website-api-staging.onrender.com) | LIVE `dep-dc07n8mtlv9c739d05rg` / `4fb7930c5244db54af15bfb49c11b40933023387` |
| [API pilot](https://dsuc-website-api-pilot.vercel.app) | READY `dpl_5mWjNqvN3zJ9bJPiUvxDiwNKanrz` / `a13962d49e6fca690fe9d7eae5cee6b79112e96a` |
| [FE staging](https://dsuc-website-staging.vercel.app) | Fresh authenticated read pair `dpl_6jYx1dZ7YKWAK5vj5swnBjvJv1Ts` / `a13962d`, mock0, API_URL pilot |

Render Free Singapore service `srv-dbvjvnf40ujc73dvkov0`, workspace gimmeidea-test, autoDeploy off. Domain Verified/CertificateIssued. Chỉ thêm api CNAME TTL60 tới service hiện hữu; normal DNS/strictTLS/public/CORS/401 đạt10checks. Lượt cold health thực tế43.492s là giới hạn còn tồn tại của Free Render. Ba exact staging/public/Admin origins được phép trên Render; không sửa DNS zone khác.

Pilot project `prj_icSND71qEnS2sZ010O3UwNLil3jM` ở team Hobby hiện hữu, Node22/Fluid/sin1/60s. Credential DB/Privy chỉ sensitive production scope của project này; preview không có hai secret. CORS chỉ exact FE staging origin; production/Admin origin403 là chủ ý. Không cài operator token/admin password. Không đổi API custom domain, Render plan, production mock hoặc tạo keepalive schedule.

Pilot source366 đạt **23/23 normal-DNS strictHTTPS** public/denied/CORS/raw-body/chunked/artifact checks. QA độc lập15request:12expected rejections, header24KiB200 là gap143, `//admin/users`308 và duplicate identical Content-Length0→401 là observations chưa chứng minh bypass/smuggling. Không cộng thành một pass count. Sau #145, fresh sourcea139/deployment5mWj đạt **25/25** affected checks, gồm original24KiB431 +aggregate header431. QA độc lập4/4 xác nhận24KiB431, health200, raw//308 Location cùng host/admin/users (không follow), identicalCL0/me401. Alias/source/READY khớp trước/sau;143đã đóng. First observed health1132ms, warm90–596ms của source366 chỉ là mẫu đo, không đảm bảo cold latency/quota.

## Real Privy, Profile và Admin

Chủ dự án đã đăng nhập Google thật qua FE. Backend xác minh lại đúng Privy Google identity + existing active API row trước khi chạy first-admin CLI được duyệt. Kết quả: member/president, member_number1, đúng1system bootstrap audit với null human actor. FE reload đọc Admin users1/1 và giữ quyền. **Không chạy lại bootstrap**; không account import/placeholder/email authorization rule.

Owner chọn handle underscore theo contract hiện hành. FE đã save tên/handle thật và reload Profile, member detail/directory#001; Backend chỉ đọc xác nhận persistence. Không seed demo. Snapshot23bảng rỗng #133 là lịch sử: hiện đã có owner/audit thật.

Trong cửa sổ QA do owner duyệt, FE kiểm đúng cặp source1ec/API366 không đổi: real Privy Profile read → save thay đổi spacing tên → đọc lại → restore exact owner name/handle → full reload giữ dữ liệu/quyền; Admin users đọc owner. Backend SELECT transaction READ ONLY độc lập xác nhận name/handle khớp, active member/president#1, `updated_at=2026-11-21T20:21:15.434Z`, bootstrap audit1. Sau header fix, FE full reload Admin users trên fresh pair API5mWj/a139 và FE6jYx/a139 vẫn đọc đúng owner member/president#1, tên/handle; alias giữ trước/sau. Backend đối chiếu provider xác nhận FE deployment6jYx READY/sourcea139 đúng project staging. Đây là positive authenticated read trên source mới; không có write mới hoặc Network/access-log status capture. Normal profile name/handle update hiện không tạo audit-update row; không backfill. Tab Members cũ bị blank nhưng tab mới/Profile reload chạy; FE đang theo dõi, chưa kết luận nguyên nhân.

Không xuất token khỏi browser. Chưa nghiệm thu toàn bộ Admin mutations/Audit UI, Academy hoặc77operations bằng JWT thật. Những flow cụ thể trên không thay thế remaining hosted pooling/lifecycle/security và combined FE gates.

## Sessions và ownership

| Session | Branch / issue / PR chính | Trạng thái |
|---|---|---|
| CORE-01 | be/router-review / #73/#82 | Merge |
| DB-01 | be/supabase-db / #77/#83,#91,#96,#106 | Four migrations applied/security verified; single migration owner |
| BE-01 | be/profile-projects / #51/#88 | Merge; release acceptance mở |
| BE-02 | be/member-directory / #51/#89,#93; #123/#125 | Merge; review143 hoàn tất đúng head |
| BE-03 | be/public-content / #51/#87 | Merge |
| BE-04 | be/academy / #52/#94,#113 | Merge; real learner flows chưa đủ |
| BE-05 | be/admin-users-audit / #53/#98; #116,#124; be/header-byte-bound/#143 | Domain/bootstrap merge; header145 merge; đang local restore drill146 |
| BE-06 | be/admin-badges / #54/#109 | Merge; acceptance mở |
| BE-07 | be/admin-courses / #55/#101 | Merge; acceptance mở |
| BE-08 | be/playground-grader / #56/#102,#108,#111 | Foundation merge, actual grader PARTIAL |
| QA-01 | be/staging-qa / #68/#80,#85,#117,#121; #144 | Hosted15request review hoàn tất; release gates mở |

BE-05 đang làm local restore drill #146; QA-01 đã bàn giao fresh hosted4-case retest, review143 đã bàn giao. Các worker module khác đã bàn giao. Không cam kết background vô hạn. FE sở hữu apps/web, STATUS-fe, DESIGN, browser, Frontend env/aliases/domains; Backend không sửa thay. Audit parser giữ nullable system actor; generic course PATCH gửi base_updated_at. FE #140 no-demo Academy và #141 Admin domain/404 đã merge. Live Admin-domain/OAuth/release acceptance vẫn do FE nghiệm thu riêng.

## Blocker và bước tiếp theo

1. Review/CI/merge145 và pilot deploy/retest đã đạt;143đóng. Real-token write/save/reload trên source366 vẫn là bằng chứng riêng; fresh Admin authenticated read trên sourcea139 đã được FE kiểm, không gán write cũ cho source mới.
2. #144/#134/#68 giữ mở cho hosted lifecycle/pooled transaction/audit, multi-instance admission/quota, hard termination, rollback và combined FE acceptance. Production mock vẫn bật; API DNS giữ Render.
3. Real Academy progress/grading/certificates, Admin mutation/RBAC/audit/badges/content flows cần nghiệm thu thêm. Dữ liệu rỗng hợp lệ không được thay bằng demo hoặc fake department fallback.
4. Playground cần approved actual devnet program + official tests/manifest + isolated worker. Không thực thi untrusted code trong HTTP API. Chưa provision paid sandbox; mọi chi phí lớn hơn0 cần owner duyệt.
5. Worker #146 đang diễn tập local-only backup/restore và viết runbook riêng; đây chưa phải hosted disaster recovery. Production backup/restore, rollback và release acceptance còn mở. Owner không duyệt Render$7; giữ Free, không auto-upgrade hoặc ping schedule. Hobby shared quotas/cold starts vẫn có giới hạn; không hứa zero egress.

Checkpoint mới: [BE-VERCEL-HOSTED-CHECKPOINT-2026-11-22.md](BE-VERCEL-HOSTED-CHECKPOINT-2026-11-22.md). Hồ sơ lịch sử/rollback: [BE-REAL-API-CUTOVER-2026-11-21.md](BE-REAL-API-CUTOVER-2026-11-21.md), [BE-API-DOMAIN-READINESS-2026-11-20.md](BE-API-DOMAIN-READINESS-2026-11-20.md), [BE-STAGING-ACCEPTANCE-2026-11-20.md](BE-STAGING-ACCEPTANCE-2026-11-20.md).
