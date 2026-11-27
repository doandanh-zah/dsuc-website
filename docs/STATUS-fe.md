# STATUS — Frontend

Bảng tiến độ phía Frontend (`apps/web/`, khung monorepo, `legacy/`, deploy Vercel). Chỉ orchestrator Frontend cập nhật file này.

Cập nhật: 2026-11-25

Tiến độ tích hợp mới nhất ở mục **Bàn giao điều phối · 22/11/2026** cuối file; xem thêm [handoff tiếp tục](FE-ORCHESTRATOR-HANDOFF-2026-11-22.md). Bảng task và các checkpoint trước giữ lịch sử triển khai; trạng thái mock, môi trường và blocker cũ phải đọc cùng checkpoint mới. `contracts/openapi.yaml` hiện hành là nguồn chuẩn; số operation có code không thay thế nghiệm thu nghiệp vụ thật.

## Task

| # | Task | Branch | Phụ thuộc | Trạng thái | PR / ghi chú |
|---|------|--------|-----------|------------|--------------|
| D0 | Figma chốt style (foundation, component, màn desktop + mobile) → chủ dự án duyệt → `docs/DESIGN.md` | `fe/design-doc` | — | Đang làm | Style đã duyệt; `docs/DESIGN.md` merge (PR #11). Còn thiết kế: HOME, Profile, Members, Academy, Admin còn lại, 403/404 (chờ chủ dự án duyệt quyền ghi Figma) |
| F0 | `legacy/`, khung `apps/web` (Next.js + TS + Tailwind), workspace, `.env.example`, `AGENTS.md`, hook + Action chặn commit, preview Vercel | `fe/scaffold` | — | Xong | PR #2 merge. Vercel project `dsuc-website` (team `lilzahs-projects`, root `apps/web`, Node 22.x) chạy ở https://dsuc-website.vercel.app |
| F1 | Privy provider, đăng nhập, ví Solana nhúng, guard, client API + mock | `fe/auth` | F0, `contracts/` v0 | Xong | PR #4 merge. Vercel đặt `NEXT_PUBLIC_API_MOCK=1` cho tới khi API thật chạy. Kiểu `Me` tạm, thay khi có `contracts/openapi.yaml`. Đăng nhập OAuth thật cần chủ dự án thử trên dsuc-website.vercel.app |
| F2 | Layout + nav + landing khách (hero, sea, sứ mệnh, bốn chương, hoạt động, hỏi đáp, footer; số liệu/đối tác có điều kiện) | `fe/landing` | F0, D0 duyệt | Xong | PR #7 merge 2026-11-17 |
| F2b | Admin · Nội dung trang chủ (`/admin/content`: số liệu, đối tác; mock CRUD) + layout admin | `fe/admin-content` | F2 | Xong (mock) | PR #9 merge 2026-11-17. Hợp đồng API tạm, chờ Backend thêm `site_stats`, `partners` |
| F3 | HOME đã đăng nhập (member/mentor nổi bật, lối vào Academy, link Event/Hackathon) | `fe/home` | F1, F2 | Xong (mock) | PR #16 merge 2026-11-17 |
| F4 | Profile (xem/sửa, upload ảnh imgbb) + Members (danh bạ, hồ sơ, lọc) + Dự án | `fe/profile`, `fe/members`, `fe/projects` | F1, D0 duyệt | Xong (mock) | Profile PR #19, Members PR #22, Dự án PR #23 merge 2026-11-17. Màu thẻ phương án B + ảnh giữ chỗ dự án: `fe/card-colors-polish` |
| F9 | Ví nhúng (drawer/sheet): số dư SOL + USDC, ≈ USD, Nạp (địa chỉ + QR), Rút SOL/USDC (user tự ký, mainnet), lịch sử; mở từ dòng Ví ở Profile và menu người dùng | `fe/wallet` | F1, F4 | Xong | PR #25 merge 2026-11-17. Chưa thử giao dịch mainnet thật |
| F5 | Academy | `fe/academy-catalog`, `fe/academy-lesson`, `fe/academy-test` | F1, D0 duyệt | Xong (mock) | Danh sách, chi tiết khoá, video/đọc/slide, đánh dấu đã học, bài test và kết quả đã có trên main. Flow bấm từ HOME, lưu tiến độ và reload đã kiểm chứng trên 1440/390. Chưa xác nhận API production |
| F6 | Admin (trừ Khoá học, Huy hiệu) | `fe/admin-roles`, `fe/admin-users`, `fe/admin-data`, `fe/admin-audit` | F1, API admin, D0 duyệt | Đang làm | PR 1 `fe/admin-roles` (#34) merge 2026-11-18. PR 2 `fe/admin-users` (#39) merge 2026-11-18. PR 3 `fe/admin-data`: Dữ liệu (CRUD) theo `/admin/schema` + `/admin/tables/*` (mock). PR `fe/admin-audit`: màn Audit log (mock + API thật, lọc phía client) |
| F11 | Admin · Khoá học (`/admin/courses`): khoá/track, sửa khoá (nháp/xuất bản), sửa bài Đọc/Video/Slide, ngân hàng câu hỏi + bài test, cấu hình Playground + Xem như học viên | `fe/admin-courses`, `fe/admin-lessons`, `fe/admin-questions`, `fe/admin-playground` | F5, F8a | Đang làm | PR 1 `fe/admin-courses`: danh sách khoá + track, sửa khoá (chương/bài, nháp/xuất bản), mock dùng chung với Academy |
| D2 | Mock thiết kế social.dsuc.website (team Media + Ban chủ nhiệm, agent đăng bài) | — | — | Đang làm | Chỉ thiết kế, build sau |
| F7 | Song ngữ VI/EN, SEO/OG, hiệu năng, a11y | `fe/polish` | F2–F6 | Chưa bắt đầu | Tách: F7a (SEO + a11y + hiệu năng), song ngữ làm sau |
| F7a | SEO/OG (metadata, ảnh OG `next/og`, robots, sitemap, JSON-LD, noindex trang cần đăng nhập); a11y (axe, bàn phím, reduced-motion) và hiệu năng landing (Privy nạp trễ, font tự host) | `fe/seo`, `fe/a11y-perf` | F2–F6 | Đang làm | PR 1 `fe/seo` (#30) merge 2026-11-18. PR 2 `fe/a11y-perf`: LCP landing (Lighthouse mobile, throttle thật) 2,2 s → 1,7 s; PR #31 merge 2026-11-18. Tương phản: `fe/contrast` (placeholder, số dòng code, huy hiệu chưa đạt sang `--dim`) |
| F8a | Playground Academy (`/playground?exercise=<id>`): editor CodeMirror nhiều tab, chạy client + test TypeScript trong iframe sandbox, terminal, ví playground riêng (devnet), airdrop, gợi ý, nộp bài | `fe/playground` | F5 | Xong (mock) | PR mở 2026-11-18. Devnet thật chưa thử (chưa có chương trình counter deploy) |
| F10 | Xác minh chứng chỉ công khai `/verify/<mã>` (hợp lệ / không hợp lệ, thẻ share OG theo tên + khoá, noindex) + link "Xem chứng chỉ" từ trang khoá và Profile | `fe/verify` | F5 | Xong (mock) | PR mở 2026-11-18 |
| F8 | Deploy production Vercel, domain `dsuc.website` | — | tất cả | Xong | Production đã chạy ở `dsuc.website`, Git main tự deploy. Đang dùng API mock; OAuth/API production và giao dịch ví vẫn cần kiểm chứng riêng |

## Cần chủ dự án cung cấp

- [x] Privy app đã tạo, có App ID (đưa vào biến môi trường Vercel). App Secret: chủ dự án đặt trên Render cho Backend; cần xoay lại vì đã lộ trong chat
- [x] Thêm `http://localhost:3000` và `https://dsuc-website.vercel.app` vào domain được phép của Privy
- [ ] Xác nhận trong dashboard Privy đã bật Google / X / GitHub / ví ngoài và ví Solana nhúng tạo khi đăng nhập
- [x] Ứng tuyển: `NEXT_PUBLIC_APPLY_FORM_URL=https://hire.dsuc.fun`
- [x] Vercel: tài khoản đang kết nối, team `lilzahs-projects`
- [x] Figma: đặt trong team của chủ dự án
- [x] Tác giả commit: `doandanh-zah` với email noreply của GitHub
- [ ] Duyệt style Figma (D0)

## Phối hợp với Backend

- Cần Backend (2026-11-18): Admin · Khoá học. Hợp đồng tạm ở `docs/DECISIONS.md` và `apps/web/lib/admin/courses.ts`: `/admin/tracks` (CRUD + `PUT /admin/tracks/order`), `/admin/courses` (list theo track, tạo, `GET`, `PATCH` nháp với `base_updated_at`, `POST …/publish`, `POST …/unpublish`, `DELETE`). Mỗi khoá lưu **bản nháp và bản đã xuất bản**; endpoint học viên chỉ đọc bản đã xuất bản, bỏ bài đang ẩn, bỏ khoá nháp/ẩn; `members_only` chặn community (403 `members_only`); `sequential` = khoá chương theo test; `certificate` = cấp chứng chỉ. Số bài tính theo thứ tự, không lưu. Ghi audit `course.*`, `track.*`. Các endpoint admin này chưa có trong `contracts/openapi.yaml`; schema học viên giữ nguyên tên trường. Đề nghị thêm vào `CourseDetail.certificate` một trạng thái "khoá không cấp chứng chỉ" (vd `enabled: false` hoặc cho phép `null`); hiện mock trả `requirement: "Khoá này không cấp chứng chỉ."`, `earned_at: null`.
- Cần Backend (2026-11-18): Admin · Dữ liệu (CRUD) đã theo `contracts/openapi.yaml`. Để khớp Figma `74:1169`, đề nghị thêm vào `AdminSchema`: field `options` (giá trị enum), `unique`, `label`; bảng `row_count`; trang `total`; tham số list `q` (tìm) và `filter[<field>]=<value>`, sắp xếp mặc định `updated_at` giảm dần. Lỗi 422/409 nên có `field` để hiện lỗi ngay dưới ô. Frontend đọc các trường này nếu có, không có vẫn chạy.
- Lệch hợp đồng (2026-11-18): đã xử lý ở `fe/admin-openapi-align` — `/admin/users` và audit theo `contracts/openapi.yaml`. Cần Backend bổ sung vào openapi: `/admin/role-requests*` (PR #34), `/admin/departments*`, `/admin/users/{id}/lock|unlock` (PR #39, shape trong `apps/web/lib/admin/*`), và tham số lọc tuỳ chọn của `GET /admin/users` (`q`, `role`, `admin`, `status`, `department`), trường `note` tuỳ chọn trong `AdminUserPatch`, `status`/`lock_reason` trong user trả về.
- Agent soạn khoá học qua MCP (2026-11-23, `fe/agent-access`, PR #171): Frontend đã **khớp hợp đồng thật của Backend PR #169** (`contracts/openapi.yaml` tag Agents, `docs/BE-MCP-AGENTS.md`), gom ở `apps/web/lib/admin/agent-access.ts`; hợp đồng tạm cũ trong #166 bỏ. Trang consent ở `admin.dsuc.website/oauth/consent?request=<id 43 ký tự>`: `GET /oauth/requests/{id}` (`client {id,name}`, `redirect_origin`, `redirect_origin_known`, `scope`, `resource`, `expires_at`), `POST …/approve` / `POST …/deny` (không body) → `{ redirect_to }`; 403 `forbidden` = không phải admin, 403 `account_locked`, 404 `not_found` = hết hạn/đã quyết định. Trang chỉ điều hướng tới `redirect_to` khi URL tuyệt đối cùng origin với `redirect_origin` (https, hoặc http loopback cho agent chạy máy local như Backend cho phép). Chống lừa consent theo §3: tên client ghi "chưa xác minh", origin quay về luôn hiện; `redirect_origin_known = false` → cảnh báo đỏ + phải tick xác nhận host mới bật Cho phép. Admin: `GET /admin/agent-connections` → `{ items }` (≤ 200, không cursor), `DELETE …/{id}` (404 / 409 `already_revoked` coi như đã thu hồi). Audit: `via_agent: { client_id, client_name } | null`; nhãn "Cấp quyền agent" / "Thu hồi agent" cho `oauth_grants`. Khi #169 chưa deploy, API trả 404 `not_found` chung, trùng mã với "hết hạn": trang consent hỏi `GET /.well-known/oauth-authorization-server` một lần (404 = "Chưa sẵn sàng", có = hết hạn); màn Kết nối agent hiện rỗng + "Máy chủ MCP đang được xây dựng". Cần Backend: tham số lọc `GET /admin/audit-log?via_agent=1` (chip "Do agent" đang lọc phía client); khi `forbidden`/`account_locked` ở trang consent, client chỉ thấy người dùng không quay về (FE không gửi `deny` được) — có thể cân nhắc để request hết hạn tự báo `access_denied`.
- Cần Backend (2026-11-22): Admin · Audit log (`fe/admin-audit`). `GET /admin/audit-log` trong `contracts/openapi.yaml` chỉ có `cursor`, `limit`, nên bộ lọc của Figma `74:2001` đang lọc phía client trên các trang đã tải. Đề nghị thêm tham số tuỳ chọn: `actor_user_id` (id, hoặc `system` cho dòng actor null), `table_name`, `action` (lặp được, vd `action=create&action=update`), `since` / `until` (ISO 8601), và ghi rõ thứ tự `created_at` giảm dần + cursor ổn định. Frontend gửi được ngay khi openapi có. Tên người làm hiện tra qua `GET /admin/users` (tối đa 5 trang × 100); nếu Backend trả kèm `actor` {id, display_name, handle, avatar_url} trong `AdminAudit` thì không cần tra.
- Cần Backend (2026-11-18): từ chối `logo_url` SVG của đối tác (`/admin/partners`, `/admin/tables/partners`), như frontend đã chặn.

- Cần Backend (2026-11-18): Admin · Người dùng & ban. Hợp đồng tạm ở `docs/DECISIONS.md` và `apps/web/lib/admin/users.ts`, `lib/admin/departments.ts`: `GET /admin/users` (q, filter gồm `admin`/`locked`, department, offset/limit, trả `total`), `PATCH /admin/users/:id`, `POST /admin/users/:id/lock|unlock`; `GET/POST /admin/departments`, `PATCH/DELETE /admin/departments/:key`. Server chặn: `self_change`, `self_lock`, `last_admin`, `position_requires_member`, `media_lead_requires_media`, `lead_not_in_department`, `lead_has_admin_position`, `department_not_empty`, `department_exists`; đồng bộ trưởng ban Media ⇔ `media_lead`; user bị khoá bị từ chối ở mọi endpoint (403 `account_locked`). Cần thêm endpoint đọc ban công khai để Profile/Members thôi dùng danh sách cố định.
- Cần Backend (2026-11-18): Xác minh chứng chỉ. Thiếu endpoint công khai `GET /certificates/{code}` (không token) trong `contracts/openapi.yaml`; hợp đồng tạm ở `docs/DECISIONS.md` và `apps/web/lib/academy/certificate.ts`: trường của `Certificate` (`id`, `course_slug`, `course_title`, `issued_at`, `certificate_url`) + `holder_name`, `issuer`, `status` valid/revoked, `revoked_at`; 404 khi không có; **chỉ trả các trường này** (không email, ví). Web dùng `Certificate.id` làm mã công khai `DSUC-XX-XXXXXX` (duy nhất, khó đoán) và `certificate_url` = `https://dsuc.website/verify/<id>`: cần Backend xác nhận hoặc thêm trường `code`. Thu hồi do admin (ghi audit log).

- Cần Backend (2026-11-18): Admin · Duyệt role + audit log. Hợp đồng tạm ở `docs/DECISIONS.md` và `apps/web/lib/admin/role-requests.ts`, `lib/admin/audit.ts`: `GET /admin/role-requests?status=&cursor=` (kèm `counts`), `POST /admin/role-requests/:id/approve` {role, department, position, note}, `POST /admin/role-requests/:id/reject` {note}. Server chặn: không phải admin (403), position cho người không phải member (400 `position_requires_member`), yêu cầu đã xử lý (409 `already_decided`), tự xử lý yêu cầu của mình (403 `self_review`); ghi audit cho mỗi thao tác. Thêm `media_lead` vào danh sách position (không phải admin).

- Cần Backend (2026-11-18): Playground. Hợp đồng tạm ở `docs/DECISIONS.md` và `apps/web/lib/playground/exercise.ts`: `GET /exercises/:id` (file mẫu, IDL rút gọn có discriminator, tên test, gợi ý, bài đã nộp), `POST /exercises/:id/submissions`. **Server tự chấm** (chạy bộ test chính thức với file client user nộp trên devnet, hoặc kiểm tra on-chain), không tin `client_results`; nộp đạt thì đánh dấu câu "bài code" trong `answers` của bài học. Cần mentor/Backend deploy chương trình counter mẫu lên devnet và điền Program Id thật (Program Id trong mock là địa chỉ giả).

- Cần Backend (2026-11-17): Academy. Hợp đồng tạm ở `docs/DECISIONS.md` và `apps/web/lib/academy/*`: `GET /tracks`, `GET /courses` (kèm `progress` của user), `GET /courses/:slug` (chương, bài, trạng thái khoá, kết quả test). Server tính khoá chương và không trả nội dung của chương đang khoá. Bài học: `GET /lessons/:id` (403 `lesson_locked`), `POST /lessons/:id/complete`, `POST /lessons/:id/answers` (server chấm, không gửi đáp án trong GET). Video chỉ YouTube/Vimeo/file; slide là ảnh trang + PDF. Bài test: `GET /tests/:id`, `POST /tests/:id/attempts`, `GET`/`PATCH /tests/attempts/:id`, `POST /tests/attempts/:id/submit`; **server chấm**, không gửi đáp án trước khi nộp, tự kiểm thời gian, giới hạn lượt, thời gian chờ.

- Cần Backend (2026-11-17): user thêm `bio`, `skills` (mảng), `socials` {x, github, telegram, website}, `show_wallet` (bool), `avatar_url` (URL imgbb); **không** có trường khoá. Bảng huy hiệu (`badges`: tên, mô tả, icon_url, tiêu chí) và `user_badges` (cấp/thu hồi, ngày đạt), có trong allowlist admin + audit log. Upload ảnh do web làm (`/api/upload` → imgbb), Backend chỉ lưu URL. Đã nhờ chủ dự án chuyển lời.

- Cần Backend: hai bảng nội dung trang chủ (số liệu, đối tác) trong allowlist CRUD admin + endpoint đọc công khai cho landing (xem `docs/DECISIONS.md`, 2026-11-16). Đã nhờ chủ dự án chuyển lời.

- F1 cần `contracts/openapi.yaml` v0 (Backend). Backend chờ F0 merge rồi mới tạo `apps/api/`.


## Đối chiếu openapi

Rà ngày 2026-11-19 trên `fe/learner-openapi-align`. Kiểu học viên và snapshot runtime được đồng bộ từ `contracts/openapi.yaml` bằng `apps/web/scripts/sync-learner-contract.mjs`; unit test chặn snapshot cũ. Request/response của API thật được kiểm tra trước khi đưa qua parser hiển thị; parser vẫn lọc URL và chuẩn hoá nội dung cho UI. Không thay bố cục hoặc token.

| Endpoint | Kết quả | Ghi chú |
|---|---|---|
| `POST /auth/session` | đã sửa | Mock trả `{user, isAdmin}`; đầy đủ schema `Me`. |
| `GET/PATCH /me` | đã sửa | Trường bắt buộc/nullable theo `Me`; `title`, `member_number`; body sửa hồ sơ theo `MePatch`, không gửi role/ví. |
| `GET /me/badges` | khớp | `Badge`; kiểm tra mock từ kho huy hiệu hiện có, không sửa phần admin. |
| `GET /me/learning` | đã sửa | `course` chỉ chứa trường `Course`, không lẫn `CourseSummary`; thời gian ISO hợp lệ. |
| `GET /me/certificates` | khớp | `Certificate`; mã/link xác minh vẫn theo quyết định đã chốt. |
| `GET/POST /me/projects`, `PATCH/DELETE /me/projects/{id}` | đã sửa | POST chỉ yêu cầu title/tags; mock điền các trường nullable và sort_order mặc định. |
| `GET /members` | đã sửa | `{items, next_cursor, total}`; items chỉ có trường summary, member/mentor; giữ cursor không diễn giải trong UI. |
| `GET /members/featured` | đã sửa | Loại community trong type và parser. |
| `GET /members/{handle}` | đã sửa | `show_wallet`; chỉ trả ví khi bật; mock badge đủ trường nullable. |
| `GET /tracks`, `GET /courses`, `GET /courses/{slug}` | khớp | Type theo schema; asset mock thành URI tuyệt đối; không sửa kho `dsuc.mockAcademyCatalog`. |
| `GET /lessons/{id}` | đã sửa | prev/next đủ `duration_minutes`; public mock không chứa kho đáp án. |
| `POST /lessons/{id}/answers`, `POST /lessons/{id}/complete` | đã sửa | Giữ schema; chấm bài mẫu trên server, `correct_answer`/`explanation` trả null. |
| `GET /tests/{id}`, `POST /tests/{id}/attempts`, `GET/PATCH /tests/attempts/{id}`, `POST /tests/attempts/{id}/submit` | đã sửa | Tham chiếu bài mở đủ duration; đáp án mẫu chỉ ở server; review không trả đáp án đúng. |
| `GET /exercises/{id}`, `POST /exercises/{id}/submissions` | đã sửa | File mock có `readonly`, `language`; kiểu submission theo schema. Bộ test công khai mẫu không phải test ẩn. |
| `GET /public/stats`, `GET /public/partners` | khớp | Mảng, ẩn khi rỗng/lỗi; URI ảnh mock tuyệt đối. |
| `GET /certificates/{code}` | thiếu ở Backend | Giữ hợp đồng tạm hiện có cho `/verify`; chưa có trong openapi. |

Cần Backend còn lại phía học viên: xác nhận mã chứng chỉ và endpoint công khai ở trên; trạng thái khoá không cấp chứng chỉ trong `CourseDetail.certificate`; endpoint danh sách ban để thay danh sách cố định. Các yêu cầu Academy/Profile/nội dung trang chủ cũ phía trên đã có schema học viên trong openapi; chưa kết luận API triển khai thực tế đã hoạt động. `ErrorEnvelope.error` chỉ cho phép `code`, `message`: chưa có vị trí ô nhập (`field`) hoặc danh sách lỗi từng ô; web có thể ánh xạ các mã đã biết như `handle_taken`, cần Backend chuẩn hoá các mã còn lại.

Kiểm chứng: contract test phủ mock mặc định của toàn bộ nhóm trên, cursor nhiều trang, thiếu/dư trường, số nguyên và payload câu hỏi không lộ đáp án. Mock grading qua route `/api/mock-academy` chỉ bật khi `NEXT_PUBLIC_API_MOCK=1`; kết quả không chứng minh chấm bài thật, thời hạn/lượt thi hoặc chống giả mạo ở Backend. Chưa gọi API production, chưa thử OAuth/ví thật. Không thay file của F6/F11/F12.

## Sẵn sàng kết nối API thật

2026-11-19 · `fe/real-api-ready` · phụ thuộc phần đối chiếu học viên ở draft PR #47. Nhánh tạo từ main hiện tại và giữ nguyên commit tiên quyết; PR vẫn vào main, chờ review/merge theo thứ tự, không tạo commit merge.

- Khi `NEXT_PUBLIC_API_MOCK=0`, `MeProvider` gọi `POST /auth/session` để bootstrap user bằng Bearer access token của session Privy; không gửi danh tính từ trình duyệt. HOME và các trang bảo vệ chờ bootstrap xong mới gửi request học viên; fixture trì hoãn bootstrap và từ chối request đến sớm để kiểm tra thứ tự. Mock nội bộ giữ luồng `/me` cũ để không đổi quy trình dev login.
- `apiFetch`: timeout 15 giây bao trùm lấy token, HTTP và đọc body; giữ abort của caller; gom refresh đồng thời khi gặp 401, thử token thêm một lần, sau 401 tiếp theo gọi logout một lần. Chỉ gửi Bearer tới API base đã cấu hình; từ chối URL tuyệt đối do caller truyền. Lỗi mạng/HTTP được chuyển sang thông báo tiếng Việt, giữ `status`/`code` cho UI.
- Cursor Members giữ nguyên chuỗi opaque, kể cả khoảng trắng hoặc token rỗng; query được URL-encode, chỉ null mới kết thúc danh sách.
- 403 dùng ô thông báo hiện có trong guard hoặc phần lỗi hiện có của Members/Academy; không tạo trang 403 mới. 409/422 với mã hồ sơ đã nhận biết hiện ngay tại ô nhập, sửa ô sẽ xoá lỗi và có thể lưu lại. Không suy đoán mọi conflict đều là trùng handle. Mã lỗi chưa biết hiển thị tại form vì contract chưa có `field`.
- `pnpm --filter web test:api`: server fixture Node bind loopback + Next dev với mock nội bộ tắt. Đã qua 12 smoke test (1440 và 390): landing → đăng nhập token test → HOME/Profile/Members/hồ sơ member/Academy/khoá/bài/test/nộp; verify công khai; 401 retry/logout; 403 tài khoản và khoá riêng; 409/422/sửa lại/lưu.
- `NEXT_PUBLIC_E2E_AUTH=1` chỉ bật ở development, mock nội bộ tắt và API HTTP loopback. Cờ không có hiệu lực trong production hoặc khi trỏ API từ xa; không tạo tài khoản, không gắn ví, không thay guard `NEXT_PUBLIC_DEV_LOGIN`. Unit test kiểm tra các điều kiện chặn này.
- `DSUC_TEST_NO_CACHE=1` trong cấu hình test chỉ tắt cache dev Turbopack trên đĩa để tránh đầy ổ trong lúc chạy nhiều bộ test; không đổi mặc định của dev bình thường. Hai cấu hình Playwright chạy tuần tự vì dùng chung `.next`.

Contract hiện chưa có ví dụ `example`/`examples`; fixture được viết từ schema và kiểm định khi server test khởi động. Hướng dẫn, phạm vi fixture và giới hạn ở `apps/web/e2e/README.md`. Ảnh Profile lấy từ luồng HTTP: `docs/qa/real-api/profile-1440.png`, `profile-390.png`.

Cần kiểm chứng với `api.dsuc.website` thật: HTTPS/DNS/CORS cho production/preview, Privy OAuth + token thật/refresh/revoke, bootstrap lần đầu, tài khoản bị khoá, dữ liệu và cursor thật, quy tắc chấm/khóa bài/deadline, endpoint chứng chỉ công khai. Smoke dùng fixture kết quả cố định, không chứng minh Backend đã chấm đúng hoặc đã enforce phân quyền/transaction. Cần Backend chuẩn hoá mã lỗi từng ô hoặc bổ sung shape lỗi hợp lệ vào openapi. Không sửa Backend, contract, Figma, token/bố cục hay phần admin của các worker khác.

Kiểm tra trước PR T2: frozen install, lint, typecheck và build với Privy App ID đều qua; 329 unit test qua; a11y 54 qua, 2 bài bàn phím mobile skip theo cấu hình; 12 smoke HTTP qua. Build bổ sung mock tắt + cờ test login bật cũng qua ở production; unit test xác nhận cờ không chọn login giả trong production. Regression cuối giữ địa chỉ ví null cả nhánh mock hồ sơ có danh sách dự án riêng khi `show_wallet=false`.

## Review và tích hợp Frontend · 2026-11-19

### Xác minh chứng chỉ khi SDK đã nạp

- Production: sau khi mở/đóng hộp đăng nhập rồi dùng form xác minh, có trường hợp URL đã đổi nhưng phần kết quả trống quá 30 giây. Mở URL trực tiếp vẫn trả kết quả; không có lỗi JavaScript. Các test guest cũ chạy không có App ID nên chưa phủ tương tác với SDK đã nạp.
- Form mã hợp lệ và chuẩn hoá mã chữ thường dùng điều hướng document tới URL công khai chuẩn; kết quả và metadata share được tải cùng tài liệu mới. Giữ kiểm tra định dạng tại ô nhập, không đổi giao diện hoặc API, không chuyển sang login giả.
- Regression trình duyệt kiểm tra request document 200, URL chuẩn, kết quả hợp lệ và OG title sau khi nhập mã; chạy cả 1440 và 390.
- Kiểm chứng bổ sung: frozen install, lint/typecheck, 349 unit, 62 a11y/flow (2 skip có sẵn), 12 smoke HTTP và build có Privy App ID đều qua. Chạy thêm 4 test certificate trên chính build production có App ID cũng qua. Ảnh `docs/qa/verify-navigation/verify-1440.png`, `verify-390.png`. OAuth/tài khoản và API thật chưa được thử.

### Sửa phiên đăng nhập khi chuyển trang

- Ghi nhận production: SDK đã đăng nhập và có địa chỉ ví, nhưng request dữ liệu trả 401 `Chưa đăng nhập (mock)`. Đã tái hiện trong test DOM của provider thật với SDK thay thế: khi SDK đổi callback cùng lúc trang con mount, cleanup effect cũ xoá auth trước khi request của trang con chạy.
- `PrivyBridge` gửi session và auth cùng một callback; root cài auth trước khi công bố session. Không xoá auth trong cleanup khi chỉ đổi callback; đăng xuất vẫn xoá auth. Guard chờ danh tính/hồ sơ, giữ các trang cần dữ liệu phía sau ô lỗi và cho thử lại nếu bootstrap thất bại.
- Thêm test DOM chạy provider thực, thay SDK và ví bằng fixture, kiểm tra chuyển trang/cập nhật callback, đổi tài khoản, đăng xuất, Strict Mode và khôi phục bootstrap. Không thêm login giả vào production, không thay quyền, không chạm ví người dùng.
- Backend vừa cập nhật hợp đồng trên main (`446c65f`): đã có `/certificates/{code}`, `/departments`, `Error.field`, `Me.status`/`lock_reason` và `CourseDetail.certificate.enabled`. Những ghi chú "thiếu trong contract" tương ứng phía trên là lịch sử; chưa xác nhận các endpoint trên API production. Snapshot/type học viên được đồng bộ lại từ nguồn chuẩn, không sửa contract.
- Kiểm chứng: frozen install, lint/typecheck, 349 unit test; `test:a11y` 62 qua, 2 skip có sẵn; smoke HTTP 12 qua; build có Privy App ID + mock bật qua. Sau rebase và đồng bộ snapshot, đã chạy lại unit, lint/typecheck, 12 smoke HTTP, build và 4 flow học viên trên 1440/390. Ảnh tại `docs/qa/session-navigation/`: Academy, hồ sơ member, hồ sơ đã lưu (mỗi màn 1440/390). Chưa xác minh lại OAuth bằng tài khoản production hoặc giao dịch ví; không đổi chế độ mock.

- #47 đã merge (đối chiếu hợp đồng học viên); #48 đã merge (bootstrap, transport, smoke HTTP). Không tạo commit merge.
- #46 đã được đối chiếu Figma chỉ đọc và rebase cùng hai phần trên. Sửa ô tìm người nhận sang cursor; audit trao/thu hồi theo `AdminAudit` (`award`/`revoke`, bảng `user_badges`, snapshot trước/sau), giữ phần F6 hiện có. Giữ snapshot thời gian lọc khi phân trang lịch sử; chặn cursor lặp khi xuất CSV; không để request tải thêm cũ ghi đè bộ lọc mới.
- Bản ghép kiểm tra: lint/typecheck qua, 343 unit test qua; a11y + flow 58 qua, 2 skip mobile theo cấu hình; 12 smoke HTTP qua; build có Privy App ID + mock bật qua. Flow mới kiểm tra trao → hồ sơ công khai có huy hiệu → thu hồi → hồ sơ mất huy hiệu → lịch sử → CSV chống công thức, trên 1440/390.
- Ảnh tại `docs/qa/badge-awards/award-1440.png`, `award-390.png`, `history-1440.png`, `history-390.png`. API trao/thu hồi/lịch sử vẫn là hợp đồng tạm cần Backend triển khai; lần kiểm tra này dùng dữ liệu giả, không tạo tài khoản hoặc thử giao dịch ví thật.

## Đồng bộ Frontend với B2 · 2026-11-19

Mục này lưu kết quả tại thời điểm bàn giao ngày 19/11; trạng thái PR và môi trường hiện hành xem checkpoint 20/11 bên dưới.

- PR #64 đã được review, rebase lên `3933c059` và squash-merge thành `024742142a96ea77eb1517aa089c3b38c240afa9`. Dùng script sinh contract hiện có; `--check` đạt, không sửa OpenAPI hay Backend. Giữ `ApiError.field`, thông báo lỗi Việt, reset hồ sơ giữa các phiên đăng nhập và từ chối đáp án/lời giải trong payload học viên.
- Kiểm chứng #64 tại HEAD `b0a019a`: frozen install, lint/typecheck, 49 test liên quan, 371 unit, 62 a11y/flow, 12 smoke HTTP và build có App ID + mock1 đều đạt; 2 ca bàn phím mobile skip có sẵn; không có lỗi. Web CI và commit-hygiene đều xanh trước merge. Ảnh tại `docs/qa/api-contract-errors/profile-1440.png`, `profile-390.png`.
- PR #65 đã rebase sau #64, review và merge thành `f42005a870bfa4c1b3c899f343f1535af49be35b`, từ HEAD `71c716ea`. Profile/Members lấy ban từ `GET /departments`, giữ key/cursor opaque, giữ lựa chọn cũ khi ban bị xoá/tải lỗi và ưu tiên lỗi theo `field`. Range-diff xác nhận code tính năng không đổi. Frozen install, lint/typecheck, 387 unit, 62 a11y/flow, 12 HTTP smoke và build App ID + mock1 đạt; 2 skip mobile có sẵn. CI của đúng HEAD xanh trước merge. Ảnh tại `apps/web/test/evidence/profile-members-api/` (Profile và Members, 1440/390).
- PR #63 đã rebase trên nền có #64 và #65, review và merge thành `11721b66263280e410a35b3509b5b7d6b5ab29cb`, từ HEAD `8044d087`. `certificate.enabled=false` chặn CTA/link/lookup chứng chỉ, giữ “Ôn lại khoá”; cờ thiếu giữ tương thích, không suy diễn từ requirement hoặc tự cấp chứng chỉ. Frozen install, lint/typecheck, 400 unit, 62 a11y/flow, 12 HTTP smoke và build App ID + mock1 đạt; 2 skip mobile có sẵn; CI xanh trước merge. Lượt browser bị ngắt đã được chạy lại đầy đủ. Ảnh `docs/qa/certificate-policy/disabled-1440.png`, `disabled-390.png`. Shared mock Academy còn thiếu cờ thuộc F11, chưa sửa chồng.
- PR #66 đã review và merge thành `e59e1099228be6681f706f95f7b92d2704180e4a`, từ HEAD `82c860fe` trên nền `11721b6`. Mode `auth` riêng B2 không yêu cầu fixture B3/B4, kiểm Bearer/CORS/schema/quyền và reload; key ban giữ nguyên UTF-8/khoảng trắng/ký tự đặc biệt. Hướng dẫn tại `docs/FE-STAGING.md`.
- Review #66 từng tái hiện request bootstrap nhầm production được gửi qua policy cũ. Session đã sửa boundary dùng chung cho browser/manual-login, chặn sai origin/base path trước network, giới hạn redirect của API fetch trong context kiểm thử và giữ allowlist hẹp. Kiểm chứng hiện hành: frozen install (bỏ lifecycle scripts tại local), lint/typecheck, 400 unit, 62 a11y/flow, 12 HTTP fixture smoke và build App ID + mock1 đạt; 2 skip mobile có sẵn. 20 Node harness/boundary checks và original repro 1/1 đều đạt; CI của đúng HEAD xanh trước merge. Không network/token thật trong các regression boundary. Chưa nghiệm thu OAuth/CDN/staging, đăng xuất/đăng nhập lại, token hết hạn hoặc tài khoản khoá bằng dịch vụ thật.
- Đã thông báo trên BE PR #67 rằng snapshot đã merge, yêu cầu BE rebase `be/auth` lên main và chạy lại CI. Không sửa/merge Backend. Tại mốc này BE chưa cập nhật nhánh; Web CI còn hiển thị lần thất bại cũ, không được coi là đã xanh.
- Điểm cần BE đối chiếu: tại `eb025e7`, `apps/api/src/app.ts:145` trả 503 khi lỗi DB trong nhánh auth, trong khi OpenAPI `/auth/session` không khai báo 503 và mô tả PR ghi 500. BE quyết định sửa handler hoặc thống nhất contract trong PR của mình; FE không đổi contract để làm kiểm tra đạt.
- Issue #68 tiếp tục là cổng bàn giao HTTPS API URL, FE origins/CORS, Privy App ID/môi trường, SHA deploy, migrations và cách chuẩn bị account test. Chưa có URL/session thật nên Browser → API → PostgreSQL chưa chạy. B3/B4/Admin/Playground chưa được xác nhận triển khai; production giữ `NEXT_PUBLIC_API_MOCK=1`, không tự deploy hay đổi cờ tổng.

## Checkpoint tích hợp staging · 2026-11-20

Mốc này lưu kết quả API `1ce57c3` / FE `180ef4f`; xem checkpoint public staging mới ở cuối tài liệu cho cặp bản đã kiểm tiếp theo.

- P0 đã gỡ: snapshot học viên đồng bộ bằng script hiện có qua #64, không sửa OpenAPI. BE #67 đã rebase, API/Web/validation/commit-hygiene đều đạt và merge thành `4f57aa1563e1bacbcb8f77e6b42c81e92647e9a5`. Các ghi chú #67 còn đỏ và auth trả 503 phía trên là lịch sử; BE đã sửa nhánh lỗi auth thành 500.
- FE #64, #65, #63, #66 đã merge và có kiểm thử tại đúng HEAD như mục trước. Những kết quả 400 unit, 62 a11y/flow, 12 HTTP fixture và build App ID + mock1 không thay thế nghiệm thu API/PostgreSQL thật.
- Mốc API `1ce57c35c7d34f08e4d32aea5a2517291dc940b7` đã có Profile/Projects/Members/public, Academy #94 và Admin #98; BE báo 50/77 operation đầy đủ tại mốc đó. Sau đó BE báo tại main `4cc58dfc` có 75/77 operation đầy đủ, hai Playground operation còn partial vì thiếu worker/devnet E2E. Đây là trạng thái code theo BE, không phải 75 flow staging đã đạt. FE chưa nghiệm thu các flow có đăng nhập; không dùng số operation để suy ra phần trăm hoàn thiện giao diện.

| Môi trường | URL / bản dùng cho checkpoint này | Mức xác nhận |
| --- | --- | --- |
| FE staging riêng | `https://dsuc-website-staging.vercel.app`, SHA `180ef4f4d022414e670b86851c1d6474cfd2d451`, deployment `dpl_Doa382z4Q8dLQrQxXfzK4mHbFqjF` | Metadata Vercel READY và alias đã kiểm; project riêng `dsuc-website-staging`, không phải production `dsuc.website` |
| API staging | `https://dsuc-website-api-staging.onrender.com`, SHA `1ce57c35c7d34f08e4d32aea5a2517291dc940b7`, deployment `dep-dbvkep0n74is739rsut0` | BE xác nhận LIVE; health/CORS và public smoke theo pin này đạt như bảng dưới |
| Production | Giữ `NEXT_PUBLIC_API_MOCK=1` | Không đổi môi trường hoặc tự deploy |

### Đối chiếu OpenAPI và triển khai

| Endpoint / nhóm | Kết quả đối chiếu | Kiểm chứng còn thiếu |
| --- | --- | --- |
| `POST /auth/session`, transport | Snapshot, Bearer, `error.field`, phân biệt 401/403 và reset account đã sửa phía FE | Privy token thật, locked/revoke/refresh, logout/relogin và đổi account trên staging |
| `GET/PATCH /me`, Projects CRUD, Members, `GET /departments` | Rà tĩnh shape/nullable/department key/cursor khớp; hai lỗi UX FE đã sửa và merge #118 | Token thật và dữ liệu lưu qua reload/thiết bị khác; populated rows, cursor và quyền |
| `/public/stats`, `/public/partners`, `/departments` | Khớp; browser smoke tại API `1ce57c3` / FE `180ef4f` đạt ở 1440/390, ba danh sách đều rỗng | Dữ liệu có nội dung, các projection/cursor và quyền; public smoke không xác nhận đăng nhập |
| Academy, tests, chứng chỉ và public verify | Shape/method/nullable và `certificate.enabled=false` khớp khi rà tĩnh; bốn lỗi FE đã giao session sửa | Chưa có account/fixture thật để học, chấm, resume, cấp chứng chỉ và verify |
| Admin | BE #106 đổi `AdminAudit.actor_user_id` sang required nullable; parser FE hiện bỏ row actor null, cần F6 đồng bộ type/parser và hiển thị “Hệ thống” | Chờ owner F6; không sửa chồng phần được giao. Chưa nghiệm thu role/lock/mutations/audit thật |
| Playground grading | Không tự chấm hoặc đưa đáp án/test ẩn về học viên | Worker chấm độc lập và chương trình devnet thật còn chờ BE |

### Các checkpoint FE đang xử lý

- PR #103 đã review/rebase và merge thành `921fff36649cff8efc49ab1184e83e8cc12bd146`, từ HEAD `1fd512279c702511baafe82681c7ad43d55457f2`; range-diff không đổi patch, 400 unit và 23 boundary chạy lại đạt, Web/hygiene CI đúng HEAD đạt. Hai Vercel checks fail do quota deployment 24 giờ, không có preview mới; không đổi cấu hình/deploy hoặc nâng gói.
- Smoke trên API `1ce57c3` / FE `180ef4f` đạt 21/21: health/CORS 15 qua ba lượt, public3/app-config 4 và landing public reads 2; viewport 1440/390. Có 23 kiểm tra boundary đạt. Ngoại lệ SDK giới hạn đúng host/path/method/frame, CSP report giới hạn thêm loại nội dung; guard sai origin/Bearer vẫn giữ. Health/CORS dùng `/robots.txt` thật để tách SDK; landing được kiểm riêng. Kết quả này không chứng minh OAuth hoặc ví nhúng hoạt động.
- Academy #115 đã review và merge thành `8506f65b3a76b88362f79cd88a80dd24a6f0012f`, từ HEAD `f630680337815e33ef096d09bb5df54eac5ccd72` sau Web/hygiene CI đạt. Giữ đầy đủ câu hỏi/lựa chọn, tuần tự autosave và chặn nộp tay nếu chưa lưu thành công; hết hạn chỉ yêu cầu BE chấm dữ liệu đã lưu, retry lấy kết quả cùng attempt và không cho sửa đáp án sau khi đã gửi submit. Kết quả test dùng thông báo chứng chỉ trung tính, giữ `certificate.enabled=false`; BE quyết định cấp chứng chỉ. Lint/typecheck và 450 unit đạt trên nền cuối; a11y 62 +2 skip, 12 HTTP fixture, build App ID +mock1 và browser 6/6 ở 1440/390 đạt trên các nền ghi riêng trong PR. Ảnh/evidence `docs/qa/academy-submission-integrity/`; chưa nghiệm thu Academy thật.
- Profile #118 đã review và merge thành `020948e958cf67f0e762fbee91d9e3f796e75ca8`, từ HEAD `d182136463ec86c102c798e46468e56c1367ce90`, Web/hygiene CI đạt. Ẩn link công khai khi chưa có số thành viên, giữ nullable và nhãn `#—`; gắn lỗi 409/422 vào ô hợp lệ, focus/aria đúng và cho sửa rồi lưu lại. URL khớp policy BE, không credentials. Trên bản ghép có Academy #115 và config #110: frozen install, lint/typecheck, 491 unit, a11y 62 +2 skip có sẵn, 12 HTTP fixture và build App ID +mock1 đều đạt. Loopback HTTP tại 1440/390 kiểm chứng Profile chưa xuất bản và lỗi 409/422/sửa lại lưu được, không JS error/cuộn ngang. Ảnh/report `apps/web/test/evidence/profile-project-readiness/`. Full checks tại nền `8506f65b`; rebase cuối lên `4cc58dfc` chỉ đổi BE, hash toàn cây FE không đổi và lint/typecheck chạy lại đạt. Chưa kiểm chứng token Privy hoặc lưu PostgreSQL thật.
- Build staging #110 đã merge thành `88cec168cc5059fb15f8750d57208930f4e24210`, từ HEAD `0c0955163776da3314048f8a09e7f0ecc1fab99e`; Web/hygiene CI đạt. Có 34 Git fixture, 434 unit, lint/typecheck/build, a11y 62 +2 skip và 12 HTTP đạt theo checkpoint của PR. Script và `vercel.staging.json` là opt-in, chưa kích hoạt: thiếu baseline đã xác minh, shallow clone hoặc có input build thay đổi thì build. Chưa xác minh được Root Directory/ignore setting qua connector; không thay setting live hoặc alias, ignored build vẫn tính quota deployment.

### Cần Backend / môi trường

- Issue #68 tiếp tục mở. Cần tài khoản Privy test riêng và state do người vận hành chuẩn bị, role/fixture được thống nhất, endpoint triển khai và SHA/migration đang chạy. Không lấy profile trình duyệt cá nhân hoặc tự tạo account.
- Đã kiểm CSP response iframe `auth.privy.io/.../embedded-wallets`: `frame-ancestors` thiếu `https://dsuc-website-staging.vercel.app`, browser chặn iframe. Cần người vận hành bổ sung đúng staging FE origin trong Privy và kiểm tra OAuth providers; không hạ origin protection. Public app-config 200 không xác nhận đăng nhập/ví sẵn sàng. BE đã thử quyền hiện có nhưng dashboard chưa đăng nhập, SDK không có update origins; chưa thay setting.
- Thông báo trước khi đổi API staging để FE không gán 21 kết quả đạt ở pin `1ce57c3` cho bản mới. Migration và deploy window vẫn do BE quản lý.
- Owner Admin còn cần giữ `base_updated_at` của row gốc trong generic courses PATCH (`lib/admin/data.ts` / `components/admin/data/row-drawer.tsx`); hiện helper chỉ gửi field thay đổi có thể bỏ baseline không sửa. BE giữ 409 stale guard, không lấy timestamp mới để ghi đè đồng thời. Việc này và nullable audit actor thuộc bàn giao Admin, chưa sửa chồng F6/F11.
- BE đã merge PR #99, chỉ sửa `AdminUserPatch.member_number` minimum 0 thành 1; learner `Me`/`MemberSummary` không đổi nên chưa cần sinh lại snapshot học viên. Không sửa chồng phần Admin F6.
- Authenticated Browser → API → PostgreSQL, reload/persistence, lỗi quyền và Academy/certificate thật đều **chưa chạy**. Không báo hoàn thành từ fixture hoặc chuyển production sang mock0.

## Public smoke trên staging mới · 2026-11-20

| Thành phần | Bản đã kiểm | Deployment |
| --- | --- | --- |
| API `https://dsuc-website-api-staging.onrender.com` | `d2358e3bff0fd66c6edfd0e4839003a00a3500fb` | `dep-dbvlb1g8v5cc73b1b5s0`, BE xác nhận LIVE; HTTP readiness `/health`, Free và auto-deploy off |
| FE `https://dsuc-website-staging.vercel.app` | `5c65e689e75195c5b6d84960533db0c7dbe94274` | `dpl_9aztxMYALXHWb4Wr4yFa6Hoo41vZ`, READY; alias đọc trực tiếp trước và sau lượt chạy vẫn trỏ cùng deployment của project staging riêng |

- Lượt fresh theo đúng cặp pin trên đạt **21/21**: health/CORS/JSON preflight/auth OPTIONS 15 qua ba lượt, browser health/public3 + app-config 4, landing public reads/DOM 2; viewport 1440/390. Không gửi Authorization hoặc mutation nghiệp vụ DSUC. HTTP không công bố SHA API nên provenance lấy từ bàn giao LIVE của BE; FE pin được kiểm trực tiếp bằng metadata alias/deployment.
- `/public/stats`, `/public/partners`, `/departments` trả 200 đúng schema nhưng đều `[]`. Kết quả chưa chứng minh populated rows, cursor, quyền riêng tư hoặc lưu dữ liệu qua PostgreSQL/thiết bị khác. Không cộng 16 check riêng của BE hoặc 21/21 ở cặp pin cũ.
- Ban đầu metadata dự kiến FE `180ef4f` đã bị phát hiện stale khi kiểm alias; lượt đó được giữ riêng và không dùng làm chứng cứ. Lượt fresh ghi đúng cả SHA/deploy ID của API và FE, không sửa nhãn lượt cũ để thay thế kiểm thử.
- Đây là main deployment của **project staging**; các sửa lỗi Academy/Profile đã có trong source FE đang phục vụ. Không suy ra production `dsuc.website` hoặc PR preview đã được kiểm chứng. Các lỗi quota Vercel ở PR trước là kết quả lịch sử; không đồng nghĩa alias staging vẫn phục vụ FE180. Không tự deploy hoặc đổi cấu hình production; config #110 chưa kích hoạt.
- Blocker Privy vẫn còn: root đọc lại header CSP của iframe ví (HTTP 200), xác nhận staging FE origin chưa có trong `frame-ancestors`; browser vẫn gửi CSP report. Public app-config 200 không nghiệm thu OAuth/ví. Auth positive/expired/revoked/locked/logout/account switch, Profile/Members/Academy có token và persistence/chứng chỉ thật **chưa chạy**. Cần origin được người vận hành cấu hình và tài khoản/state/fixture test riêng theo #68.
- Không đổi source FE, OpenAPI hoặc Backend trong lượt runtime này. Blob của request boundary/browser helper tại harness `1fd5122` khớp main; không cần chạy lại full local build/unit cho cập nhật trạng thái tài liệu.

## Kết nối dữ liệu thật · checkpoint 21/11/2026

Mục này cập nhật các blocker môi trường trong những checkpoint cũ phía trước; không thay thế kết quả kiểm thử theo từng SHA.

- PR #137 đã review tại `a2060efbd8aaa2e9ac1dfef3766e09db2f98be97` và merge thành `9df6c1e3ce47993025ec80a0ba412e5b2a6327c5`. Bootstrap chờ `POST /auth/session`, sau đó đọc `/me`; đổi tài khoản loại bỏ response cũ. Bản real API không nạp provider đăng nhập phát triển hoặc mock transport. Nullable actor của system audit và baseline đồng thời khi sửa course đã được sửa phía FE; BE không cần nới hợp đồng hay bỏ kiểm tra 409.
- Kiểm tra của #137: frozen install, lint/typecheck, 560 unit, 12 HTTP fixture, build production với App ID và mock0 đạt; a11y 62 đạt, 2 skip có sẵn. Web/hygiene và hai preview đạt tại đúng HEAD. Đây chưa phải nghiệm thu toàn bộ nghiệp vụ trên database thật.
- Đã thêm đúng hai origin được chủ dự án duyệt vào Privy, giữ nguyên các origin cũ: `https://dsuc-website-staging.vercel.app`, `https://admin.dsuc.website`. Không còn dùng blocker thiếu hai origin này như kết luận hiện tại.
- Cốc Cốc đăng nhập bằng Google thật trên staging FE `8c031670486d95fe2d4ce3479fe2bed70f129122`, deployment `dpl_4uHy2abigZwAhT4ejFP6zPasQ68W`, dùng API thật. Profile/HOME đọc dữ liệu rỗng từ API, không tự điền khoá học, dự án hoặc huy hiệu mẫu. Sau bootstrap Admin do BE xác minh và thực hiện, reload giữ trạng thái thành viên; menu Admin, shell Chủ nhiệm và danh sách người dùng 1/1 hoạt động. BE xác nhận bản ghi `member/president`, số thành viên dương và đúng một system audit. Không suy ra các mutation khác đã đạt từ lượt đọc này.
- Lượt tiếp theo tại staging FE `f9fc82ba8249f8cd36e19e03f3cb40b77cf7afff`, deployment `dpl_AowkmnSwPkUFczavWyMdtnDAsTJh`, đã lưu tên/handle thật do chủ dự án cung cấp bằng form `/profile/edit`. Sau thông báo lưu thành công, full reload Profile, hồ sơ Member và danh sách Members đều đọc đúng tên/handle và số thành viên `#001`. Alias trước/sau vẫn cùng deployment READY. Không đổi role, không xuất token hoặc ghi thông tin mẫu. Đối chiếu database chỉ đọc phía BE được yêu cầu riêng.
- API canonical `https://api.dsuc.website` đã có DNS/TLS hợp lệ; URL onrender được giữ để rollback. Lần thức dậy Render Free do BE đo mất 43,492 giây, dài hơn timeout 15 giây của FE. Chưa cam kết phản hồi mượt ở lần truy cập đầu.
- Production vẫn giữ `NEXT_PUBLIC_API_MOCK=1`; chưa gắn domain Admin hoặc chuyển production sang mock0 tại checkpoint này. Hai nhánh Academy bỏ demo và Admin domain/404 còn đang hoàn tất kiểm tra. Figma đã có 404 desktop `77:78`, mobile `77:121`; ghi chú cũ rằng chưa có thiết kế không còn đúng.

| Flow | Bằng chứng hiện tại | Còn cần kiểm chứng |
| --- | --- | --- |
| Google → bootstrap → `/me` → reload | Đạt bằng phiên thật và đối chiếu database ở baseline staging trên | Bản ghép cuối; logout/relogin, account switch và locked/expired/revoked thật |
| Admin RBAC, `/admin/users` đọc dữ liệu | Đạt bằng owner đã được BE cấp quyền; reload vẫn có quyền | Domain Admin riêng, mutation, lỗi quyền với tài khoản khác |
| Profile, Projects, Members | Lưu tên/handle thật, reload Profile, Member detail và Members list đạt ở staging `f9fc82b`; fixtures của #137 đạt | Projects CRUD, trường hồ sơ khác, cursor có nhiều bản ghi và thiết bị khác |
| Academy, bài/test/chứng chỉ | Database chưa có nội dung thực; bản bỏ demo đang kiểm tra | Nội dung do Admin tạo thật, học/chấm/lưu tiến độ/cấp và verify chứng chỉ |
| Audit UI | Parser giữ actor nullable sau #137; màn `/admin/audit` đã code ở `fe/admin-audit` (mock, build API0) | Chưa nghiệm thu với dữ liệu audit thật trên staging |
| Playground | Không dùng ví Privy hoặc tự công nhận kết quả chấm | Worker chấm độc lập, chương trình/test devnet được duyệt; real mode phải đóng khi thiếu |

### Bàn giao Backend / vận hành

- Không bootstrap lại Admin đã tạo. BE giữ xác minh Privy, quyền Admin phía server, lỗi `account_locked`, response không bọc `data`, nullable bắt buộc, cursor opaque và đáp án/hidden tests không xuất cho học viên.
- Giữ Free: chưa duyệt compute trả phí, chưa tạo monitor/ping định kỳ. Dashboard hiện có quota khả dụng nhưng dùng chung workspace/team, không phải bảo đảm luôn bật. Phương án Vercel Node Functions đang thử cục bộ qua Issue #138; chưa deploy API hoặc chuyển DNS sang Vercel.
- Trước cutover cần chốt SHA/migration/API origin, kiểm bản ghép thật ở 1440/390 và xác minh lưu dữ liệu. Chưa tuyên bố toàn bộ website hoàn thành từ kiểm tra fixture hay các flow đọc ở trên.


## API Vercel và bản ghép FE · checkpoint 22/11/2026

- PR #140 đã review tại `d299015beef6b2256f83ca157a1eb9971aa81e00`, merge `1ec96dbae3315ad43e331fd2745be252ff480bc3`: runtime API thật không nạp chứng chỉ mẫu, mô phỏng Playground hoặc media demo. Quét build API0: 554 JavaScript, 38 traces không có các marker/fixture được kiểm; 11 media và API chấm giả trả 404 trên bản production cục bộ. Frozen install, lint/typecheck, 591 unit, 12 HTTP fixture, browser API0 1440/390, App ID build đạt; full a11y cuối đạt 62, hai skip có sẵn. Bản build và HEAD bằng chứng có cùng cây `apps/web`.
- PR #141 đã review tại `f319d84be01afd9d42955b6e5ab433850541a069`, merge `aea9011cdc1cd58fa9aee0f684d01cb94e9f4c55`: Admin host dùng path sạch; link hồ sơ, trang chủ, menu thao tác và recovery giữ đúng origin. 404 dùng Figma `77:78` / `77:121`. Bản ghép Academy + UI đạt lint/typecheck, 642 unit, full a11y 62 + hai skip có sẵn và production App ID build. Web/hygiene/hai preview đạt đúng HEAD. [Ảnh 1440/390 và kết quả routing](qa/admin-domain-system-pages/README.md).
- Phát hiện và đang chốt nhánh `fe/admin-real-data`: Admin tự thay response ban rỗng/lỗi bằng bốn ban mẫu. Patch bỏ fallback này, giữ loading/empty/error/retry trung thực và không mở drawer từ row đã mất hiệu lực. Review còn phát hiện duyệt role trước khi danh sách ban trả về có thể gửi `department: null`; đã sửa giữ ban đề nghị đến khi API xác minh. 51 kiểm tra tập trung đạt; lượt required checks cho bản ghép cuối đang chạy. Chưa coi nhánh này đã merge hoặc nghiệm thu hosted.

### Luồng thật trên API pilot

FE staging riêng dùng `NEXT_PUBLIC_API_MOCK=0`, App ID hiện có, trỏ tới API pilot Vercel do BE xác minh. Không xuất token/cookie hoặc thêm dữ liệu demo. Backend vẫn dùng Supabase project hiện hữu, schema riêng `dsuc`; không tạo database mới hoặc reset dữ liệu.

| Lượt | Pin trước/sau và mức xác nhận |
| --- | --- |
| Google, Profile đọc/lưu/khôi phục tên, reload, Admin users | FE `1ec96db` / `dpl_EHyqFyVWTfrSQsfiGtb5DkSbV8tv`; API `366ab00` / `dpl_CcM59TmJz8vntCNaNCzyy7NS4V82`. Alias hai phía không đổi trong lượt. Form lưu thành công; mở lại phản ánh thay đổi khoảng trắng, sau đó đã lưu về đúng tên/handle chủ dự án cung cấp và tải lại. Admin đọc đúng một user Member/PRESIDENT, số thành viên 1. BE chỉ đọc đối chiếu đúng tên/handle, trạng thái active và `updated_at=2026-11-21T20:21:15.434Z`. |
| Đọc có đăng nhập sau bản sửa giới hạn header | FE/API `a13962d`; FE `dpl_6jYx1dZ7YKWAK5vj5swnBjvJv1Ts`, API `dpl_5mWjNqvN3zJ9bJPiUvxDiwNKanrz`. Hai alias giữ cùng pin; full reload Admin users vẫn đọc đúng chủ tài khoản/quyền. Đây là read-only, không gán lượt ghi cũ sang source mới. |

- Các kết quả browser trên là luồng UI thật và đối chiếu database; không thu Network/access-log để khẳng định từng HTTP status trực tiếp. Bootstrap và request bảo vệ phải qua transport thật. Nhật ký bootstrap hệ thống vẫn đúng một event; chỉnh tên/handle thông thường hiện không có update audit theo implementation BE, không nhận là audit coverage đạt.
- Một tab Members để từ phiên trước hiện trống sau reload/hard reload. HTTP cùng URL trả 200 và markup loading; tab QA mới, Profile reload và Admin reload hoạt động. Chưa tái hiện nguyên nhân, chưa quy kết Backend hoặc đóng finding này. Cần kiểm tra lại tab cũ khi foreground trong lượt QA cuối.
- Pilot header limit đã có bản sửa riêng: BE báo 25 HTTPS regression và bốn kiểm tra độc lập đạt trên pin mới. Không cộng các lượt này vào số case UI hoặc gán 23 public/denied checks ở source cũ sang source mới.

### Trạng thái phát hành

- Production public vẫn mock1 và được giữ tại deployment `dpl_HkmTWrZtwPApQBGMd4qaW8NTaKic` / source `366ab00b89f8d2a951ecd773c505bbb673445eee`; ba alias public đã đối chiếu cùng pin. Auto-assign custom production domains đã tạm tắt để code routing mới không phát hành trước domain/API thật. Đây là giữ deployment, không revert Git.
- Domain Admin chưa gắn tại checkpoint này. Sau bản ghép cuối và API readiness, điều phối sẽ tạo production API0 candidate, gắn domain Admin vào cùng app và kiểm riêng alias Admin trước khi promote public. Phải kết thúc hold bằng explicit promotion và khôi phục cấu hình auto-assignment phù hợp; không bật lại khi còn deployment chưa nghiệm thu.
- API canonical vẫn trên Render, DNS chưa chuyển sang Vercel. API pilot dùng gói Hobby hiện hữu, CORS chỉ staging; production/admin origin đang bị từ chối có chủ ý. Cần BE chốt các P0 vận hành, CORS/domain/TLS và rollback trước cutover. Không nâng gói Render, tạo lịch ping, worker trả phí hoặc tài nguyên tính phí.
- Các phần chưa nghiệm thu vẫn gồm Projects CRUD thật, dữ liệu nhiều trang/cursor, học và chấm trên nội dung do Admin tạo thật, cấp/verify chứng chỉ thật, Audit UI còn placeholder và Playground chưa có worker/program/test được duyệt. Không tạo khoá học demo để làm bằng chứng hoặc tuyên bố toàn bộ website đã hoàn thành.


## Bàn giao điều phối · 22/11/2026

Chủ dự án yêu cầu tạm dừng triển khai và bàn giao cho người điều phối tiếp theo. Code của toàn bộ ba nhánh FE đã merge; chưa phát hành API0 trên public production.

- PR #148 đã review và merge từ `aa68db17eafdbfa7550bd5bee9e492309bc9b99c` thành `7b6cefd1e8f7b614510f7887214fe2fcbf50ff8e`. Danh sách ban chỉ lấy từ API; không thay loading/rỗng/lỗi bằng bốn ban mẫu. Đã sửa cả trường hợp duyệt role trước khi ban trả về làm mất lựa chọn đề nghị.
- Cây `apps/web` trên main `7b6cefd` là `7f6fc717295f7d8619c1813e542671887bd9e99b`, khớp đúng bản ghép đã kiểm. Frozen install, lint/typecheck, 665 unit, 12 HTTP fixture, full a11y 62 + hai skip có sẵn, browser API0 1440/390 và cả build App ID mock1/API0 đều đạt. Quét transport/auth 694 files và Academy 567 JavaScript/39 traces đạt; 11 media và API mock grader trả 404 trên cùng bản build cục bộ. Web/hygiene/hai preview đạt đúng HEAD cuối. [Ảnh và provenance](qa/admin-real-data/README.md).
- Production public ba alias vẫn giữ `dpl_HkmTWrZtwPApQBGMd4qaW8NTaKic` / `366ab00`, mock1. Domain Admin chưa gắn. Chưa sửa biến production thành mock0, chưa tạo production API0 candidate và chưa promote. Auto-assignment đang tắt; đây là trạng thái cần bàn giao rõ để người tiếp theo không tưởng main tự phát hành.
- Staging API0 đã dùng pilot thật và đã có các bằng chứng Google/Profile/DB theo từng pin ở trên. Chưa gọi bản ghép cuối `7b6cefd` đã qua hosted E2E hoặc Admin-origin OAuth. API canonical vẫn Render; pilot chưa nhận production/admin CORS ở checkpoint gần nhất.
- Backend đang xử lý shared admission/rate budget bằng Postgres ở Issue #149 và backup/restore ở #146. Cần đọc trạng thái mới nhất trực tiếp, không tự đổi code Backend hoặc DNS để vượt gate.
- Không có server hoặc build riêng của lượt FE còn chạy khi bàn giao. Các worktree và bằng chứng được giữ nguyên. Không mở thêm session hoặc chạy lại bộ kiểm tra đã đạt khi code/môi trường không đổi.

Các bước tiếp tục, trạng thái provider, nhánh/worktree, phiên được giao và giới hạn kiểm chứng được ghi đầy đủ trong [handoff điều phối](FE-ORCHESTRATOR-HANDOFF-2026-11-22.md).

## Phát hành API thật · 22/11/2026

Chủ dự án đã thử Admin trên dữ liệu thật và yêu cầu mở public để test đa thiết bị. Hold production đã kết thúc.

- Biến `NEXT_PUBLIC_API_MOCK` tách hai: production `0` (ID `JYNQ9J9KmHECWKyT`), preview/development `1` (ID `GUCiC46dtCiZ6BSX`). `NEXT_PUBLIC_API_URL` production/preview vẫn `https://api.dsuc.website` (Render).
- Deployment `dpl_8angrcueQPDtbRCMGiVyERjoqW9V`, source main `602d9354f325b60562be9ab592744964452c5152`, build lại với API0. Gắn `admin.dsuc.website` (domain mới của project chính) rồi `dsuc.website` và `dsuc-website.vercel.app`; `www.dsuc.website` vẫn 308 về apex.
- Kiểm tra sau khi gắn: landing gọi `/public/stats`, `/public/partners` 200; `/members`, `/academy`, `/verify/<mã>` 200; `/admin` trên public 308 sang `https://admin.dsuc.website/`; Admin `/`, `/users`, `/audit`, `/users?page=2` 200, đường dẫn lạ 404, Admin noindex; khung Privy đăng nhập hiện ở 1440/390, không lỗi trang, không tràn ngang. CORS của API trả đúng origin cho `admin.dsuc.website` và `dsuc.website`. Chủ dự án đăng nhập Google trên Admin và xác nhận ổn.
- Auto-assign custom domains đã bật lại: từ nay merge vào `main` sẽ lên production.
- Rollback: gán lại `dsuc.website`, `dsuc-website.vercel.app` (và `admin.dsuc.website` nếu cần) về `dpl_HkmTWrZtwPApQBGMd4qaW8NTaKic` (mock1, `366ab00`) rồi tắt auto-assign.
- Hạn chế đã biết:
  - Render Free ngủ khi rảnh; lần gọi đầu đo được ~42 s, vượt timeout 15 s của FE. Đang sửa ở `fe/api-cold-start` (chờ + thông báo, không keepalive).
  - Ví: `https://api.mainnet-beta.solana.com` trả 403 cho request từ trình duyệt. Cần chủ dự án tạo RPC mainnet có key (gói miễn phí, giới hạn domain `dsuc.website`, `admin.dsuc.website`) và đặt `NEXT_PUBLIC_SOLANA_RPC_URL` trên Vercel, sau đó build lại.
  - Academy rỗng trên database thật; Admin chưa có màn soạn nội dung bài (Figma đang làm ở `fe/design-admin-lesson-editor`, Backend chưa có endpoint). Audit log đang làm ở `fe/admin-audit`.
  - #150 (giới hạn tần suất dùng chung) chưa merge; Render chạy một instance nên giới hạn theo instance hiện có vẫn áp dụng.
- 22/11/2026 · `fe/api-cold-start`: chịu khởi động lạnh Render Free (~45 s). Request đọc (GET) và `POST /auth/session` đầu phiên hoặc sau ≥ 10 phút không gọi API thử lại có backoff tối đa ~75 s khi timeout/lỗi mạng/502/503/504; request ghi không tự lặp. Sau 5 s các màn chờ đăng nhập/quyền hiện "Máy chủ đang khởi động…"; mỗi lần tải trang gửi một `GET /health` không chặn (không ở mock, không interval). Chưa đo lại trên API thật.

## API trên Vercel · 22/11/2026

- Backend chuyển `api.dsuc.website` từ Render sang Vercel (PR #156, deploy `dpl_2xdSGfR1GDwRFarZRP1pCbvvwyyh`, chỉ đổi record DNS `api`; Render giữ làm đường lui). Frontend không đổi biến: `NEXT_PUBLIC_API_URL` vẫn `https://api.dsuc.website`.
- Kiểm tra từ FE: `/health` 200 trong 1,6 s lần đầu rồi 0,7 s (`server: Vercel`, vùng `sin1`); CORS trả đúng origin cho `https://dsuc.website` và `https://admin.dsuc.website`; landing gọi `/health`, `/public/stats`, `/public/partners` đều 200 ở 1440/390.
- Chủ dự án đăng nhập Google trên `dsuc.website` và `admin.dsuc.website` sau cutover: Profile và Admin hiện đúng tên. Đây là phần BE ghi "FE sẽ làm" trong checkpoint cutover.
- Đã merge sau cutover: #154 Audit log, #157 chờ API khi khởi động lạnh (chỉ thử lại GET và `/auth/session`, không lặp request ghi). Mỗi lần merge tự lên production (auto-assign), đã kiểm `dsuc.website`, `admin.dsuc.website` sau phát hành.
- Còn mở: RPC Solana có key cho ví (`NEXT_PUBLIC_SOLANA_RPC_URL`, chủ dự án tạo), màn soạn nội dung bài (Figma đang làm ở `fe/design-admin-lesson-editor`, sau đó cần endpoint Backend), thử các thao tác ghi Admin/Projects trên dữ liệu thật.

## Admin · Soạn nội dung bài (PR 1: Đọc, Video, Slide) · 22/11/2026

Branch `fe/admin-lesson-content`. Màn `/admin/courses/:course/lessons/:lesson` (admin host: `/courses/:course/lessons/:lesson`), mở từ tên bài trong trình sửa khoá (chỉ bài đã lưu, loại video / reading / slide).

- Nội dung: `PATCH /admin/tables/lessons/{id}` `{ content }` đúng JSON mục 3 `BE-ACADEMY-AUTHORING.md` (không gửi trường thừa, trường tuỳ chọn rỗng thì bỏ). Tiêu đề, thời lượng, hiện/ẩn: `PATCH /admin/courses/{id}` với `chapters` lấy từ bản nháp mới nhất + `base_updated_at`; sau mỗi lần ghi nội dung nạp lại `GET /admin/courses/{id}`. 409 `stale_draft` → banner, giữ sửa đổi, "Tải lại bản nháp".
- Kiểm tra trước ở trình duyệt theo mục 3 (URL http(s), độ dài, ký tự, `files` ≤ 6 vì trang học viên chỉ hiện 6 tab). Slide bắt buộc alt (backend cho phép rỗng; DSUC chặn vì trình đọc màn hình).
- Publish 422 `invalid_course` + `field = lessons.{id}`: màn bài và trình sửa khoá hiện tên bài kèm link "Mở bài để sửa".
- Sửa lỗi có sẵn: id chương/bài mới sinh dạng `l-<uuid>` / `ch-<uuid>`, API thật chỉ nhận UUID → thêm chương/bài trên production bị 422. Nay `newId()` trả UUID thuần.
- Mock: `/admin/tables/lessons` đọc/ghi theo catalog khoá; `pending_changes` theo luật backend (chưa xuất bản = 1, có sửa nội dung +1); publish kiểm tra nội dung bài đã sửa trong Admin hoặc bài mới; học viên mock thấy nội dung đã xuất bản.
- Lệch frame: tóm tắt video hiện chữ thường (trang học viên không render Markdown ở đó); mobile bỏ nút "Xem như học viên" ở thanh dưới (dùng tab Xem trước, 390px không đủ chỗ ba nút); không có công tắc split view; không có tab YouTube / Link file (một ô link tự nhận diện).
- Chưa kiểm chứng: ghi thật trên `api.dsuc.website` (chỉ build với API thật, không thao tác dữ liệu production); tải ảnh thật lên imgbb (dev dùng ảnh mẫu).
- Tiếp: PR 2 `fe/admin-lesson-questions` (câu hỏi, sao chép câu, chính sách bài test).

## Admin · Câu hỏi và bài test (PR 2) · 22/11/2026

Branch `fe/admin-lesson-questions` (dựng trên PR 1 `fe/admin-lesson-content`). Mọi loại bài có khối câu hỏi; bài quiz thêm lời dẫn (`content = {type: "quiz", intro}`), bài test thêm cài đặt (`PATCH /admin/tables/tests/{id}`).

- Câu hỏi: `GET/POST/PATCH/DELETE /admin/tables/questions` đúng mục 4 `BE-ACADEMY-AUTHORING.md`. Một đáp án = `choice` với `correct_answer` là một id; Điền = `text` với một chuỗi hoặc mảng chuỗi; Bài code = `options`/`correct_answer` null, liên kết bài Playground của bài bằng `PATCH /admin/tables/exercises/{id}` `{ public_config: {..., question_id} }`. Không có chọn nhiều đáp án (#162).
- Sao chép câu từ bài khác: `POST` câu mới với `lesson_id` của bài hiện tại; không có ngân hàng dùng chung.
- Đổi thứ tự: chỉ `PATCH sort_order` các câu có vị trí đổi. Mỗi lần ghi bảng xong nạp lại `GET /admin/courses/{id}` (`updated_at`, `pending_changes`).
- Xoá câu code: gỡ `question_id` khỏi exercise trước rồi `DELETE` (backend trả 409 `record_in_use` nếu còn tham chiếu). Chưa kiểm chứng trên API thật rằng exercise không có `question_id` vẫn hợp lệ khi publish (bài đó không còn câu code nào trỏ tới).
- Publish 422 `invalid_course` trên bài có câu code: thông báo cần vận hành duyệt program + bộ test chính thức.
- Ô chờ Backend (#162): xáo phương án, xáo câu, số câu mỗi lượt hiện tắt kèm "Chờ Backend", không gửi. Bỏ "Hết giờ tự nộp" (server luôn tự nộp) và cảnh báo số lượt đã làm (API chưa có `attempt_count`). Cấu hình Playground đầy đủ chưa làm. (Cập nhật 23/11: các ô này đã bật ở `fe/admin-authoring-options`.)
- Mock: `questions` / `tests` / `exercises` theo catalog khoá (đáp án chỉ ở phía admin; câu hỏi phía học viên mock vẫn lấy từ nội dung mẫu, không lấy từ bảng admin), kiểm tra như backend (422 `invalid_field` theo field, `unknown_field`, 409 `id_conflict` / `record_in_use`), publish luôn 422 cho câu code (mock không có duyệt vận hành).
- Chưa kiểm chứng: ghi thật trên `api.dsuc.website`.
## RPC ví qua server · 22/11/2026

- Chủ dự án chọn giữ credential RPC trên server. Thay thế hướng dẫn RPC công khai ở các checkpoint trước: đặt `SOLANA_RPC_URL` dạng secret trên Vercel, không đặt URL có key vào `NEXT_PUBLIC_SOLANA_RPC_URL`. Secret đã có ở target production của cả project web chính và staging, thêm preview chỉ cho nhánh `fe/wallet-server-rpc`; không đổi cờ mock, domain hoặc database.
- Các lệnh đọc của drawer chuyển sang `POST /api/wallet/rpc` cùng origin, có Bearer token Privy được xác minh bằng JWKS hiện có. Chỉ cho tám lệnh đọc với tham số giới hạn; chặn batch, scan, simulation và gửi giao dịch. Request tối đa 4 KB, response tối đa 1 MB, deadline 7 s; lỗi upstream được làm sạch, response không cache. Giới hạn 120 request/phút/user chỉ theo instance, không phải quota phân tán. Không gọi Supabase.
- Đã sửa mint USDC sai trong code cũ: RPC thật trả `-32602 could not find mint`, làm cả Promise tải SOL/USDC thất bại. Dùng đúng [mint mainnet do Circle công bố](https://developers.circle.com/stablecoins/usdc-contract-addresses). Giữ quy tắc chỉ tính ATA USDC của ví và kiểm tra người nhận thuộc Token Program.
- RPC công khai không có credential của SDK Privy và WebSocket giữ riêng; proxy không ký, giữ khoá hoặc gửi giao dịch. Chưa nghiệm thu giao dịch mainnet hay số dư ví của chủ dự án sau OAuth.
- Smoke handler với Helius thật trên địa chỉ System Program công khai: SOL 200/355 ms; token accounts USDC sau sửa mint 200/289 ms, đúng kiểu dữ liệu. Bộ xác minh token trong smoke này được thay bằng dependency test; không coi là Browser → Privy → proxy E2E thật. Cần kiểm lại drawer sau đăng nhập, tải lại và đổi account khi bản sửa được phát hành.
- Kiểm tra: frozen install, lint/typecheck, 735 unit test, 12 HTTP fixture smoke và hai build có Privy App ID (mock0/mock1) đạt. A11y desktop/mobile 64 qua, hai keyboard mobile skip theo cấu hình có sẵn; lần a11y này dùng fixture, trước thay đổi cuối chỉ sửa hằng mint. Quét 250 file browser của build API0 không thấy secret sentinel. HTTP trên `next start`: chưa đăng nhập/token sai 401, origin sai 403, content type sai 415, GET 405. JWKS thật của app trả 200, hai khoá ES256; chưa dùng access token thật để gọi proxy mới.
- Phạm vi là sửa RPC ví sau bàn giao điều phối; không tự tiếp tục phát hành tổng thể. Code cần review/merge rồi build mới để production dùng proxy; chỉ thêm secret chưa thay đổi JavaScript đang chạy. Không cần Backend sửa hợp đồng API.

## Cần Backend · Nội dung bài trong Admin · 22/11/2026

Đối chiếu 7 màn soạn bài (Figma, bảng route ↔ node trong `docs/DESIGN.md`) với [`BE-ACADEMY-AUTHORING.md`](BE-ACADEMY-AUTHORING.md). Chủ dự án đã duyệt thiết kế ngày 22/11 và chốt các điểm lệch; Figma đã sửa theo quyết định. Backend **đã có** đường lưu cho phần lớn thiết kế: cấu trúc + thời lượng + hiện/ẩn qua `PATCH /admin/courses/{id}`; `content` từng bài qua `PATCH /admin/tables/lessons/{id}`; câu hỏi qua `/admin/tables/questions`; chính sách test qua `PATCH /admin/tables/tests/{id}`; bài code qua `/admin/tables/exercises`; publish qua `POST /admin/courses/{id}/publish` (422 `invalid_course`, `field = lessons.{id}`). Ảnh dùng `POST /api/upload` của web (JPG/PNG/WebP, `MAX_UPLOAD_BYTES` = 2 MB).

Quyết định của chủ dự án (22/11), FE tự làm, không cần Backend:

- Không có ngân hàng câu hỏi dùng chung: **"Sao chép câu từ bài khác"** (đọc câu gốc, `POST` câu mới với `lesson_id` bài đích). Bài test chọn câu cũng bằng sao chép.
- Loại câu bản đầu: **Một đáp án** (`choice`, `correct_answer` một id), **Điền** (`text`, 1–20 khoá), **Bài code** (`code`). Không làm "chọn nhiều đáp án" (theo dõi ở issue #162). Giới hạn UI 2–6 phương án (API cho 2–20).
- PDF slide và video file là **URL** (`pdf_url`, `video_url`); không tải file lên. Thời lượng video nhập tay. Bỏ công tắc split view.
- Bỏ công tắc "Hết giờ tự nộp" (server luôn tự nộp). Điểm đạt 0–100 theo API.
- Bài code: nhãn "Cần vận hành duyệt"; publish câu code chưa duyệt → 422, editor dùng `field` để tới bài.
- Banner 409 `stale_draft` chỉ khi lưu cấu trúc khoá; sau mỗi lần ghi bảng FE nạp lại `updated_at` của khoá.
- "Xem như học viên" dựng ở trình duyệt từ dữ liệu admin bằng component học viên.

**Còn cần Backend (issue #162).** Xáo phương án, xáo câu, số câu mỗi lượt, `attempt_count` và lời giải mẫu đã có từ backend #170 và đã bật ở `fe/admin-authoring-options` (xem mục dưới). Còn lại:

| Màn | Ô trên frame | Đề nghị trường |
|---|---|---|
| Câu hỏi (sau) | Chọn nhiều đáp án | Kiểu câu mới, chấm khớp đủ tập đáp án |

Frontend không sửa `contracts/` hay `apps/api/`.

## Admin · Cấu hình Playground (PR 3) · 22/11/2026

Branch `fe/admin-lesson-playground`. Màn `/admin/courses/:course/lessons/:lesson/exercises/:id` (hoặc `new?question=<id>`), mở từ câu Bài code trong màn sửa bài ("Cấu hình Playground" / "Tạo bài Playground mới cho câu này").

- Ghi: `POST` / `PATCH` / `DELETE /admin/tables/exercises/{id}` với `title`, `program_id`, `public_config` (`question_id`, `title`, `description`, `program {name, idl}`, `files[] {path, content, readonly, language}`, `entry`, `test_files`, `tests[] {name}`, `hints`), `official_tests` (`{ name, ...dữ liệu JSON }`). Đọc: `GET /admin/tables/exercises?filter[id]=`.
- Kiểm tra trước ở trình duyệt theo luật `bundle` của backend (đường dẫn an toàn, ≤ 16 file, 32 KB/file, 64 KB tổng, entry sửa được, file test và .rs/.toml khoá, tên test duy nhất, ≤ 10 gợi ý, Program Id base58 32 byte, số test ẩn = số test công khai). Lưu nháp chỉ cần tên, Program Id hợp lệ hoặc trống, JSON hợp lệ.
- Program Id: kiểm tra bằng RPC devnet (`createDevnetChain`, đã chặn genesis khác devnet), account phải executable. Mock: mô phỏng.
- **Sửa PR 2:** backend không cho đổi hoặc gỡ `public_config.question_id` một khi đã gắn (409 `id_conflict`). Màn câu hỏi giờ chỉ gắn bài Playground chưa có câu; không còn "gỡ liên kết". Xoá câu code đang gắn bài Playground thì xoá bài Playground trước (hộp xác nhận nói rõ). Mock cũng chặn như backend.
- "Lời giải mẫu" / "Chạy test với lời giải mẫu": đã bật ở `fe/admin-authoring-options` (`solution_files`, backend #170).
- Chưa kiểm chứng: ghi thật trên `api.dsuc.website`; RPC devnet thật từ trình duyệt (sandbox không gọi ra ngoài; logic dùng chung với Playground học viên đã chạy production).

## Admin · Tuỳ chọn soạn câu, bài test và lời giải mẫu · 23/11/2026

Branch `fe/admin-authoring-options`, theo backend #170 (issue #162; `contracts/openapi.yaml`, `docs/BE-ACADEMY-AUTHORING.md`). Bỏ các nhãn "Chờ Backend #162" trên màn soạn câu, bài test và Cấu hình Playground.

- Câu Một đáp án: công tắc **Xáo thứ tự phương án** → `questions.shuffle_options`. FE chỉ gửi `true` cho `kind=choice`; câu Điền / Bài code luôn gửi `false` (PATCH được ghép lên dòng cũ, `true` ở loại khác là 422). Sao chép câu giữ giá trị.
- Bài test: **Số câu mỗi lượt** (trống = tất cả, 1–200 → `tests.questions_per_attempt`, null khi trống), **Xáo thứ tự câu** (`tests.shuffle_questions`), cùng tự lưu với cài đặt test. Số câu mỗi lượt lớn hơn số câu của bài: lưu được nhưng báo lỗi tại ô và chặn xuất bản (backend 422 `invalid_course` `lessons.{id}`). Xáo phương án đặt ở từng câu, không ở cấp bài test. Tóm tắt hiện "N/M mỗi lượt" và thứ tự.
- `attempt_count` (chỉ đọc) đọc từ dòng `tests`; > 0 thì màn sửa bài hiện "Đã có N lượt làm. Sửa câu, điểm đạt hay cách bốc câu chỉ áp dụng cho lượt mới sau khi xuất bản; kết quả cũ giữ nguyên." FE không bao giờ gửi `attempt_count`.
- Cấu hình Playground: tab **Code mẫu / Lời giải** cho file sửa được; lời giải lưu cùng "Lưu nháp" thành `exercises.solution_files` (`{ path: source }`, chỉ file sửa được có nội dung, `null` khi không còn), kiểm trước giới hạn 16 file / 32 KB / 64 KB / đường dẫn an toàn. Đổi tên file chuyển lời giải theo, xoá file xoá lời giải. `solution_files` không vào `public_config`, "Xem như học viên" hay dữ liệu học viên (unit test).
- **Chạy test với lời giải mẫu**: mở Playground học viên (chế độ xem trước, không nộp) với file sửa được thay bằng lời giải, tự chạy `npm test` khi ví playground sẵn sàng; sandbox và chain devnet như Playground hiện có (mock: chain mô phỏng). Không ghi gì lên máy chủ.
- Mock: kiểm `shuffle_options` (chỉ choice), `shuffle_questions`, `questions_per_attempt` (1–200 hoặc null), `attempt_count` gửi lên → `unknown_field`, seed 31 lượt cho `l-2-t`; `solution_files` theo giới hạn, che trong audit; publish từ chối số câu mỗi lượt lớn hơn số câu.
- Chưa kiểm chứng: ghi thật trên `api.dsuc.website`; chạy lời giải trên devnet thật từ trình duyệt (sandbox ở đây không gọi ra ngoài).
## Agent soạn khoá học qua MCP · 23/11/2026

Branch `fe/agent-access` (PR #171), theo Figma đã duyệt (`160:6347`/`160:6517`, `160:6423`/`160:6591`, `161:6474`/`161:7173`, `161:6716`, `161:6925`, `161:7288`, `161:7411`/`161:7623`) và **hợp đồng Backend PR #169** (mục "Phối hợp với Backend" ở trên).

- `admin.dsuc.website/oauth/consent?request=<id>` (`app/oauth/consent`, ngoài layout Admin): khách → đăng nhập Privy tại chỗ; thiếu/sai `request`, hết hạn hoặc đã quyết định, không phải admin, tài khoản khoá, "Chưa sẵn sàng", lỗi + Thử lại, đang chuyển về. Origin quay về luôn hiện; origin lạ → cảnh báo + ô xác nhận. `proxy.ts`: admin host phục vụ nguyên đường (không rewrite sang `/admin`), thêm `Cache-Control: private, no-store`, `X-Robots-Tag: noindex`, `Referrer-Policy: no-referrer`; public host 308 sang admin origin cố định. Metadata noindex, `robots.txt` chặn `/oauth`. Không có trong menu.
- Admin · Kết nối agent (`/agents`, mục sidebar cuối): bảng (desktop) / thẻ (mobile), Thu hồi có xác nhận (bottom sheet dưới 768px), ô URL MCP + Sao chép, Hướng dẫn kết nối, rỗng/tải/lỗi + Thử lại; "Tải thêm" chỉ hiện nếu Backend trả cursor sau này.
- Audit log: chip "Agent · <client>" cạnh người cấp (`via_agent`), chip lọc "Do agent", cột Agent trong CSV.
- Mock: `apps/web/lib/api/mock-agent-access.ts` (`MOCK_REQUESTS` known / unknown / locked / expired, id 43 ký tự; `dsuc.mockAgentApi` = `missing`/`error`). Tên client mẫu trung tính.
- Lệch Figma: ba nút Google / X / GitHub đều mở hộp đăng nhập Privy; trạng thái "không phải admin" không ghi "Đã báo Từ chối về client"; thêm khối "trình duyệt quay về" + cảnh báo origin lạ (yêu cầu bảo mật của #169, Figma chưa có); tên client lấy từ API, dòng phụ "MCP client · tên chưa xác minh" thay host (hợp đồng không có `uri`).
- Chưa kiểm chứng: luồng OAuth thật (#169 chưa merge/deploy), header no-store qua Vercel CDN.

## Soạn bài và agent · 23/11/2026

- Admin soạn nội dung bài đã đủ trên production: #164 (Đọc/Video/Slide, trạng thái lưu, Xem như học viên), #165 (câu hỏi Một đáp án/Điền/Bài code, sao chép câu, chính sách test), #168 (Cấu hình Playground; sửa lỗi 409 khi đổi/xoá câu code đã gắn bài), #173 (xáo phương án/câu, số câu mỗi lượt, cảnh báo số lượt đã làm, lời giải mẫu chỉ Admin; theo Backend #170). Còn để sau: câu chọn nhiều đáp án.
- Ví: #163 đọc số dư/lịch sử qua `/api/wallet/rpc` (key RPC chỉ ở server `SOLANA_RPC_URL`), sửa mint USDC. Chủ dự án xác nhận số dư hiện đúng. Rút tiền vẫn gửi qua RPC công khai; cần `NEXT_PUBLIC_SOLANA_RPC_URL` là key giới hạn domain.
- Agent soạn khoá học qua MCP: Backend #169 (MCP `https://api.dsuc.website/mcp`, OAuth 2.1 + PKCE, DCR) đã deploy; FE #174 (thay #171) có trang `admin.dsuc.website/oauth/consent`, màn Admin `/agents` (danh sách, thu hồi), chip agent trong Audit log (`via_agent`). Trang consent chỉ điều hướng tới URL Backend trả, cùng origin với yêu cầu; origin lạ phải tích xác nhận. Kiểm tra sau phát hành: `/agents`, `/oauth/consent`, `/audit` 200; public `/oauth/consent` 308 sang admin; consent có `no-store`, `noindex`, `no-referrer`; metadata OAuth 200; `/mcp` không token trả 401 kèm `WWW-Authenticate`.
- Chưa kiểm chứng: kết nối một agent thật qua OAuth và soạn/xuất bản khoá học thật; nhập khoá học bằng tay trên production; Playground devnet thật từ trình duyệt.

## Admin · Duyệt bài code · 23/11/2026

Branch `fe/admin-exercise-approvals`, theo backend #179 (`GET/POST /admin/exercise-approvals`, `DELETE /admin/exercise-approvals/{id}`) và thiết kế PR #180 (Figma `163:6769`, `164:7232`, `163:6937`, `164:7313`, `163:7207`, `164:6948`, `164:7393`).

- Màn `/admin/exercise-approvals` (admin host `/exercise-approvals`), mục sidebar "Duyệt bài code" sau Khoá học, số chờ = bài `pending` (mọi admin thấy). Tab Chờ duyệt (`pending` + `incomplete`) / Đã duyệt (+ lịch sử bản duyệt đã thu hồi).
- Chi tiết (`?exercise=<id>`; desktop drawer, mobile trang riêng): đề bài và file mẫu đọc thêm qua `GET /admin/tables/exercises?filter[id]=`, test công khai, **bộ test chính thức** hiện nguyên dạng JSON text thuần (không render HTML), digest SHA-256 + sao chép, Program Id + link explorer devnet.
- Duyệt: chỉ khi `can_approve` và `pending`; hộp xác nhận bắt tick "Tôi đã đọc program và bộ test chính thức", gửi `{exercise_id, test_digest}` đúng digest đang đọc. 409 `stale_exercise` → banner "Bài đã thay đổi trong lúc bạn đọc" + Tải lại; nút Duyệt tắt tới khi tải lại. 422 `invalid_exercise`, 403 báo tại chỗ. `can_approve = false` → Duyệt tắt + giải thích chỉ Chủ nhiệm / Phó chủ nhiệm. Chưa đủ → dẫn tới Cấu hình Playground.
- Thu hồi (bản duyệt `source = admin`) có xác nhận; bản duyệt của vận hành (allowlist) không thu hồi ở đây. 409 `already_revoked` → tải lại.
- Cấu hình Playground: banner "Cần duyệt · đang chờ / chưa đủ" hoặc "Đã duyệt" theo hàng chờ (tải lại sau mỗi lần lưu) + nút **Mở Duyệt bài code**. Lời nhắc "vận hành duyệt" ở màn sửa bài / câu hỏi đổi thành Chủ nhiệm / Phó chủ nhiệm duyệt ở Duyệt bài code.
- Mock: hàng chờ dựng từ các bài Playground của catalog mock (thêm `ex-mint-cpi` đã duyệt, `ex-sol-transfer` chưa đủ), digest SHA-256 như backend (khoá sắp xếp), duyệt / 409 / 422 / 403 / thu hồi / audit; publish câu code trong mock giờ qua được khi bài đã duyệt.
- Chưa kiểm chứng: gọi thật `api.dsuc.website` (duyệt, thu hồi, 409).

**Cần Backend (hàng chờ duyệt bài code).** Frame có nhưng `ExerciseApprovalItem` chưa có, FE không hiện:

| Ô trên frame | Đề nghị trường |
|---|---|
| Người tạo (tên + chip "Agent · tên client" nếu agent tạo) | `created_by { id, display_name }`, `created_via_agent { client_name } \| null` |
| Cập nhật (thời điểm sửa gần nhất) | `updated_at` |
| Đề bài, file mẫu (đang đọc thêm qua `/admin/tables/exercises`) | `description`, `files` trong item (tuỳ chọn, bớt một request) |

## Cập nhật tích hợp · 25/11/2026

Các đợt phát hành mới nhất đã merge lên `main` và deploy production (`dsuc.website`, `admin.dsuc.website`, `social.dsuc.website`):

- **Đồng bộ hợp đồng** (PR #194 `52b6fd5`, PR #202 `97a952b`): cập nhật `apps/web/lib/api/learner-contract.json` và `learner-types.ts` qua `sync-learner-contract.mjs` theo `contracts/openapi.yaml` mới nhất (PR #188, #192, #196, #197, #200).
- **DSUC Social (`social.dsuc.website`)** (PR #190 `e57cd93`, PR #202 `97a952b`):
  - Dựng đủ toàn bộ màn theo Figma `Screens · Social` (`70:2`), gắn domain `https://social.dsuc.website` trên Vercel (`verified: true`), định tuyến host trong `proxy.ts`, phân quyền `SocialGuard` (`president`, `vice_president`, `media_lead`, thành viên ban Media, `corelead`).
  - Rà khớp toàn bộ 19 endpoint Pha 1 (`PR #197`) cho `API_MOCK=0` (bỏ ngày/ID/bộ đếm mock cứng, khoá sửa bài `published`/`publishing`, chặn `Huỷ lên lịch` cho người không có quyền duyệt, đủ thông báo lỗi tiếng Việt cho mã lỗi Social).
  - Nối 2 endpoint AI server-side Pha 2 (`PR #200`): `POST /social/agents/draft-caption` (panel soạn caption AI, điền `caption_shared` + `caption_overrides`, hiện `model` + `checks`, xử lý rõ `503 llm_not_configured` và `409 agent_paused`) và `POST /social/agents/suggest-schedule` (gợi ý khung giờ không trùng + hiện `rationale` và nguồn `LLM` / `Quy tắc lịch (fallback)`).
  - Ảnh kiểm chứng 1440/390: `docs/qa/fe-social-app/`, `docs/qa/fe-social-live-ai/`.
- **Song ngữ VI/EN & màn 403 hệ thống** (PR #193 `df537dd`): bật chuyển đổi VI/EN toàn site chính (`LocaleProvider` + `LocaleToggle`) và màn 403 theo Figma `77:2` / `77:49` gắn vào `AdminGuard`. Ảnh kiểm chứng: `docs/qa/fe-i18n-403/`.
- **Admin · Duyệt bài code & câu chọn nhiều đáp án** (PR #199 `30b69c4`): nối Backend #187 (cột Người tạo + chip `Agent · <client>`, cột Cập nhật, đọc thẳng `description`/`files` từ item) và Backend #188 (`multi_choice` ở Admin soạn câu, bài học, bài test và kết quả). Ảnh kiểm chứng: `docs/qa/fe-academy-187-188/`.
- **Admin · MCP `admin:write` & tạo sẵn thành viên** (PR #198 `10d9ee4`): cập nhật `/oauth/consent` và `/admin/agents` cho scope `admin:write` ("Toàn quyền Admin", giữ cảnh báo chống lừa consent và thu hẹp mục "Không được" còn "Ví và tài sản của bạn") khớp `AGENT_DEFAULT_SCOPE=admin:write` live; thêm badge "Chưa đăng nhập" (`privy_did === null`) và ngăn kéo "Thêm thành viên" (`POST /admin/users`) trên `/admin/users`. Ảnh kiểm chứng: `docs/qa/fe-admin-mcp-users/`.
- **Admin · Audit log lọc phía server** (PR #203 `f77fa7c`): nối Backend PR #196, gửi query `via_agent` (`1`/`0`), `actor_user_id`, `table_name`, `action`, `since`, `until` (ISO 8601) lên `GET /admin/audit-log` kèm giữ nguyên phân trang cursor và xuất CSV theo bộ lọc hiện hành; mock phản chiếu cùng tham số.
- **Kiểm tra sau phát hành**: `dsuc.website`, `dsuc.website/forbidden`, `admin.dsuc.website`, `/audit`, `/agents`, `/oauth/consent` (đủ `no-store`, `no-referrer`, `noindex`), `/exercise-approvals`, `social.dsuc.website`, `/posts/new`, `/agents` trả HTTP/2 200; CORS preflight `OPTIONS https://api.dsuc.website/social/workspace` từ `https://social.dsuc.website` trả 204.
- **Còn chờ nghiệm thu thực tế trên production**: đăng nhập Privy và test toàn bộ luồng ghi thật trên `social.dsuc.website` (cần chủ dự án thêm `https://social.dsuc.website` vào Privy Allowed Origins nếu chưa thêm), Profile Projects CRUD, rút 0.001 SOL, hoàn thành 1 khoá + `/verify`, duyệt bài code và kết nối agent MCP `admin:write`. Playground grader (#56) tiếp tục giữ `grader_unavailable` theo chốt $0; gas/phí SOL ví nhúng để sau.

## Social · Đăng nhập tại chỗ · 26/11/2026

- Nghiệm thu phát hiện khách trên Social bị chuyển tới `/?login=1`, nhưng host này vẫn phục vụ trang được bảo vệ nên không có `LoginIntent` của landing public để tự mở hộp đăng nhập. Dòng "Đang kiểm tra đăng nhập…" còn hiện cùng nút Đăng nhập dù dịch vụ đã sẵn sàng và chưa có phiên.
- `AuthGuard` dùng lại cách mở đăng nhập tại chỗ của Admin cho `social.dsuc.website` / `social.localhost`: mở một lần khi sẵn sàng, giữ nguyên URL (kể cả query/hash callback kênh), giữ nút thử lại sau khi huỷ. Luồng redirect landing trên host public, kiểm tra hồ sơ và quyền Social không đổi.
- Kiểm tra: 6 regression Social thất bại trước bản sửa; sau bản sửa, 56/56 test liên quan Social/Public/Admin/routing/callback đạt. ESLint toàn web, sinh route types và TypeScript đạt. Build production Turbopack đạt với App ID công khai, `API_MOCK=0` và API canonical; build chạy trên bản sao nguồn APFS đã đối chiếu SHA-256 của guard/test/config/package vì Turbopack không giải quyết được dependency symlink ngoài workspace ExFAT. Không đổi cấu hình build.
- Chưa nghiệm thu: đăng nhập Google hoàn tất trên Social, OAuth kết nối kênh → tạo bài → duyệt → đăng thật. Bản sửa chỉ xử lý entry đăng nhập và bảo toàn URL; chưa xác định nguyên nhân luồng Google quay lại trạng thái khách.

## Admin · Chọn thành viên nổi bật · 27/11/2026

- Theo Backend #220 (Issue #219): đọc `AdminUser.featured` và `member_number`, ghi riêng `{featured: true|false}` qua `PATCH /admin/users/{id}`. Màn Người dùng & ban thêm chip "Nổi bật" cạnh tên và menu "Thêm vào nổi bật" / "Gỡ khỏi nổi bật"; Figma desktop `181:7292`, mobile `181:7460`, các biến thể `183:7475`, `184:7494`, `184:7510`, `184:7526`.
- Chỉ bật Thêm khi trạng thái nổi bật đã rõ và người dùng là Member/Mentor đang hoạt động, có handle hợp lệ, có số thành viên; hiện lý do khi chưa đủ điều kiện. Vẫn cho gỡ người đã được chọn sau khi mất điều kiện, kể cả chính admin đang dùng. Không đổi role, position hay ban. Chặn thao tác lặp trong khi lưu, hiện trạng thái trên hàng, chỉ đổi chip sau phản hồi xác nhận; lỗi `422 featured_ineligible` có giải thích và Thử lại. Bỏ qua phản hồi danh sách cũ nếu nó về sau một lần lưu mới.
- Homepage tiếp tục đọc danh sách tuyển chọn `/members/featured`. Mock dùng cùng ID người dùng giữa Admin và homepage, lưu thứ tự tuyển chọn, kiểm điều kiện, audit và tính idempotent; dữ liệu homepage mẫu cũ được giữ tới lần chọn/gỡ đầu tiên.
- Kiểm tra: 98/98 test trong 8 tệp liên quan đạt (parser, điều kiện, quyền/self guard, pending/lỗi/retry, phản hồi cũ, mock Admin/homepage, role/ban/menu). ESLint toàn web, route typegen, TypeScript và build production Turbopack đạt với App ID công khai, `API_MOCK=0`, API canonical. Build trên bản sao nguồn APFS; SHA-256 của các tệp tính năng, test và cấu hình trùng worktree ExFAT. Bộ sinh learner contract chạy không tạo diff vì hợp đồng Admin nằm ngoài snapshot learner.
- Nghiệm thu trình duyệt desktop 1440×900 và mobile 390×844 bằng HTTP fixture nội bộ với tài khoản giả: chọn người đủ điều kiện, đang lưu/tắt thao tác/không đổi chip sớm, timeout → Thử lại, lỗi 422 tiếng Việt → Thử lại thành công, tải lại giữ lựa chọn; homepage chỉ hiện người được chọn còn đủ điều kiện. Gỡ trên mobile giữ sau tải lại và cập nhật homepage; gỡ người đã chọn nhưng đang khoá vẫn thành công. PATCH quan sát được chỉ chứa boolean `featured`. Ảnh và phạm vi kiểm chứng: `apps/web/test/evidence/admin-featured-members/`.
- Chưa kiểm chứng: ghi lựa chọn thành viên thật trên production; chưa thay đổi tuyển chọn người dùng thật. HTTP fixture không thay thế kiểm chứng Backend production.

## Home · Rút gọn khối Member nổi bật · 27/11/2026

- Bỏ dòng mô tả phụ dưới tiêu đề Member nổi bật ở cả VI/EN theo yêu cầu chủ dự án. Đồng bộ Figma desktop/mobile (`45:930` / `45:1740`), bỏ hai lớp chữ mô tả; giữ tiêu đề, thẻ, nút và chuyển động hàng thẻ.
- Kiểm tra: 30/30 test Home và song ngữ hiện có, ESLint toàn web, route typegen, TypeScript và build production Turbopack đạt (`API_MOCK=0`, API canonical). Build từ bản sao APFS đã đối chiếu SHA-256 mã nguồn/cấu hình. Trình duyệt với mock session hiện có đạt desktop 1440×900, mobile 390×844 và cả VI/EN: không còn mô tả, tiêu đề/thẻ/link còn, không tràn ngang. Ảnh: `apps/web/test/evidence/remove-featured-description/`.

## Home · Số liệu và Đối tác sau đăng nhập · 27/11/2026

- API vẫn có dữ liệu đang bật; nguyên nhân thiếu giao diện là HOME sau đăng nhập chưa dựng hai section. Đưa `HomeContentProvider` lên ngoài `HomeGate` để khách và người đã đăng nhập dùng cùng dữ liệu, không tải lại hai endpoint công khai khi chuyển phiên. Dùng lại `HomeStats` sau cảnh sea và `HomePartners` sau Event/Hackathon; giữ lọc visible, thứ tự, VI/EN và ẩn độc lập khi rỗng/lỗi.
- Nav của riêng HOME thêm Tác động/Đối tác khi section tương ứng có dữ liệu; hero, menu và footer dùng cùng trạng thái. Nav các trang thành viên khác giữ nguyên mặc định. Figma HOME `45:2` / `45:1395` dùng lại component Số liệu/Đối tác (`191:10105`, `191:10203`, `191:10178`, `191:10276`).
- Sửa handle cho người đã có và tự cấp handle từ email lần đầu đăng nhập đang chờ Backend #223. Drawer tạo thành viên hiện đã có Handle. Thiết kế sửa handle sẵn: desktop `192:7558`, mobile `192:7753`, menu `192:7855`, trạng thái `193:7738`; chưa gọi endpoint chưa hỗ trợ.
- Kiểm tra: 40/40 test trong 4 tệp liên quan đạt, gồm 7 regression mới cho section/nav, chuyển khách → đăng nhập → đăng xuất không lặp request hoặc ID, loading/rỗng/lỗi độc lập và VI/EN. ESLint toàn web, route typegen, TypeScript và build production Turbopack đạt (`API_MOCK=0`, API canonical, App ID công khai); SHA-256 của 558 tệp nguồn/cấu hình/test trên bản sao APFS trùng worktree. Rà React, trạng thái dẫn xuất và phạm vi tải dữ liệu không có điểm chặn.
- Trình duyệt qua HTTP fixture nội bộ: 4 chỉ số, 7 đối tác (mọi logo tải thành công), ID mỗi section đúng một, VI/EN và không tràn ngang. Link Tác động ở hero / Đối tác ở footer cuộn tới section; menu mobile đóng rồi cuộn đúng. Link fragment dùng anchor gốc, link chuyển trang giữ Next Link. Viewport kiểm tra 1440×1000 và 390×844; kích thước ảnh thực tế và phạm vi fixture ghi tại `apps/web/test/evidence/home-public-content/README.md`. Chưa thay đổi dữ liệu production.


## Admin · Sửa handle · 27/11/2026

- Backend #225 đã phát hành hợp đồng Issue #223. Màn Người dùng & ban có Sửa handle trong menu từng người, bao gồm chính Admin. Drawer theo Figma `192:7558` / `192:7753`, menu `192:7855`, trạng thái `193:7738`; dùng Field/DrawerFrame/Sheet hiện có. Handle chưa có là ô trống bắt buộc, không có thao tác xoá/null.
- Gửi riêng `{handle}` qua `PATCH /admin/users/{id}`, giữ role/position/ban/số thành viên/nổi bật. Chỉ cập nhật hàng và link hồ sơ sau response xác nhận; bỏ phản hồi danh sách cũ, tải lại `/me` khi sửa chính mình. Pending chặn gửi lặp và đóng drawer; lỗi `409 handle_taken` / `422 invalid_handle` đặt ở field và focus lại, lỗi mạng giữ bản nháp với Thử lại.
- Mock kiểm điều kiện/duy nhất trước mọi ghi kết hợp, giữ các rào tự sửa quyền/tự khoá/last-admin, audit handle và đồng bộ projection hồ sơ/homepage; không tự chọn featured. Tự cấp handle từ email lúc tạo/link đăng nhập đầu thuộc Backend #225, không lặp thuật toán hay backfill ở frontend.
- Kiểm tra: 65/65 test trong 6 tệp liên quan đạt, gồm 14 test mới cho PATCH handle-only, field errors/validation, pending và gửi lặp, chặn đóng, retry, phản hồi chưa xác nhận, tự sửa và refresh `/me`, danh sách cũ, uniqueness/audit/projection mock. ESLint toàn web, route typegen, TypeScript và production build Turbopack đạt (`API_MOCK=0`, API canonical, App ID công khai); SHA-256 của 572 tệp nguồn/cấu hình/test/ảnh trên bản sao APFS trùng worktree. Rà React không có điểm chặn mới.
- Nghiệm thu trình duyệt bằng HTTP fixture nội bộ, tài khoản giả: desktop 1440×900 và mobile 390×844, 409/422 tại field, delay khoá input/Lưu/đóng/Huỷ và Escape, 503 giữ bản nháp rồi retry thành công, reload giữ handle. Thành công cập nhật link `/members/<handle>` và điều kiện nổi bật; không tự chọn featured; tự sửa Admin vẫn giữ Member/President. Ảnh và phạm vi kiểm chứng tại `apps/web/test/evidence/admin-user-handle/`. Chưa ghi thay đổi handle người thật trên production; không kiểm chứng tạo tài khoản Privy thật trong đợt frontend này.
- Đồng bộ snapshot learner bằng bộ sinh hiện có theo Backend #225: cập nhật mô tả chính sách handle trong `POST /auth/session`; schema và `learner-types.ts` không đổi. `sync-learner-contract.mjs --check` và `sync-public-lessons.mjs --check` đạt; 72/72 test learner-contract cùng các test Admin liên quan đạt.

## Admin · Thao tác nhiều người · 27/11/2026

- Theo yêu cầu mở đủ thao tác quản lý: chọn từng người hoặc cả trang đang hiển thị (tối đa 20), header chọn một phần, toolbar số người đã chọn và bỏ chọn. Đổi tìm kiếm/bộ lọc/trang bỏ lựa chọn; danh sách chọn được giao với các hàng hiện hữu mỗi lần dựng giao diện, không gửi người đang ẩn. Figma desktop/mobile `196:7768` / `196:7936`, drawer `197:8007` / `197:8183`, trạng thái `201:8296`.
- Drawer xem trước từng người áp dụng/bỏ qua/cảnh báo, đủ đổi role/position, chuyển ban, từng handle riêng, thêm/gỡ nổi bật, khoá/mở khoá. Không tự sửa role/position hay tự khoá; giữ rào last-admin tại Backend. Cấp/gỡ quyền Admin cần xác nhận riêng bằng checkbox; Media lead chỉ một người đủ điều kiện. Chọn ban ban đầu trung tính và chặn khi đang tải/lỗi; gỡ khỏi ban cần chọn rõ. Handle bắt buộc riêng từng người, kiểm định dạng/trùng trong lựa chọn/đổi chéo và vẫn để server kiểm tra duy nhất.
- Dùng endpoint từng người hiện có, chạy tuần tự và chỉ cập nhật hàng sau response xác nhận ID/các trường yêu cầu. Thân drawer mobile cuộn riêng, chân nút giữ trong màn; đang lưu chặn gửi lặp, Escape/đóng và thao tác xung đột. Kết quả một phần giữ người thành công, thử lại riêng lỗi từ chối xác định; timeout/mất kết nối/mọi lỗi 5xx/phản hồi sai là Chưa xác nhận, yêu cầu tải lại, không gửi lại mù. Đổi phiên/quyền toàn cục dừng phần còn lại. Giữ kết quả tới khi đóng; tải lại danh sách/ban một lần, refresh hồ sơ của chính mình sau khi đóng nếu đã cập nhật.
- Kiểm tra: 50/50 test trong hai tệp mới (36 logic, 14 UI), toàn bộ web 1.086/1.086 test trong 87 tệp đạt. ESLint toàn web, route typegen, TypeScript và production build Turbopack đạt (`API_MOCK=0`, API canonical, App ID công khai); SHA-256 của 577 tệp nguồn/cấu hình/test/tài nguyên/ảnh trên bản sao APFS trùng worktree. Mutation parser chỉ siết response ghi theo chính trường đã gửi và status, giữ parser danh sách tương thích.
- Nghiệm thu desktop native và Chromium headless chỉ localhost ở 1440×900 / 390×844 qua HTTP fixture: chọn nhiều/chọn một phần, đổi tìm kiếm bỏ lựa chọn, chuyển ban chưa chọn đích bị chặn, từng handle riêng/trùng/cập nhật/tải lại giữ dữ liệu, khoá có lý do/xác nhận/self bỏ qua và mở khoá, đổi role cần xác nhận quyền, self/no-op bỏ qua, delay tuần tự/Escape bị chặn. Kết quả 2 thành công/1 lỗi 422/2 bỏ qua thử lại đúng người lỗi thành 3 thành công; ca 503 riêng hiện Chưa xác nhận, không nút thử lại và không gửi thêm sau tải lại. Cả hai viewport không tràn ngang/lỗi runtime ứng dụng/yêu cầu trang tới host ngoài loopback; footer mobile luôn trong màn, thân cuộn riêng. Ảnh và phạm vi: `apps/web/test/evidence/admin-bulk-users/`. Fallback headless được chủ dự án đồng ý khi điều khiển cửa sổ native không ổn định. Chưa ghi dữ liệu người dùng thật trên production; cập nhật cả nhóm không phải giao dịch nguyên khối.

## Profile · Hoàn thiện hồ sơ bắt buộc · 27/11/2026

- Bắt buộc họ tên, handle hợp lệ và ảnh đại diện cho hồ sơ thiếu dữ liệu sau đăng nhập; email tuỳ chọn. Áp dụng cả tài khoản đã có trên HOME, các trang thành viên, Admin, Social và consent; giữ nguyên URL để callback tiếp tục sau khi hoàn thiện. Tài khoản đủ hồ sơ đi thẳng; dữ liệu provider được Backend xác minh/đồng bộ riêng trong Issue #227.
- Chỉ ghi `{display_name, handle, avatar_url}` qua `PATCH /me`. Tên tối đa 60 Unicode codepoint, handle chuẩn 3–20 ký tự và không dùng featured, ảnh là URL HTTP(S) tuyệt đối. Không mở ứng dụng từ phản hồi ghi sai tài khoản/không khớp; xác nhận lại hồ sơ lưu bằng `/me`. Giữ bản nháp khi lỗi mạng/xác nhận, thử đọc lại không gửi PATCH thừa. Chặn lưu lặp, xung đột logout/upload, phản hồi cũ sau đổi tài khoản và dùng lại ảnh cũ sau tải ảnh thay thế thất bại.
- Kiểm tra sau tích hợp PR #228 (`e12e414`): 1.112/1.112 test trong 90 tệp đạt, gồm 26 test mới cho policy, UI, xác nhận, đổi tài khoản, logout và upload; ESLint toàn web, route typegen, TypeScript và production build Turbopack đạt (`API_MOCK=0`, API canonical, App ID công khai; test login tắt). Build trên bản sao nguồn APFS; SHA-256 549 tệp nguồn/cấu hình/tài liệu được theo dõi khớp worktree, loại ảnh/tài liệu bằng chứng khỏi phép đếm. Điều chỉnh fixture E2E/session hiện hành để các luồng đã hoàn thiện hồ sơ vẫn kiểm đúng chức năng ban đầu.
- Nghiệm thu trình duyệt headless bằng tài khoản giả đạt desktop 1440×900 và mobile 390×844: đủ ba trường bắt buộc, tải ảnh/giữ ảnh cũ khi thay thất bại, lỗi 409 tại handle và focus, 503 giữ bản nháp rồi thử lại, lỗi xác nhận đọc lại rồi Kiểm tra lại không gửi PATCH thừa, tiếp tục HOME và tải lại giữ hồ sơ. Kiểm tra entry Admin/Social callback/consent và trang public đã đăng nhập: chưa mount nội dung được bảo vệ khi thiếu hồ sơ, URL/query/hash giữ nguyên. Không có lỗi runtime trong các lượt đạt; không tràn ngang ở các trạng thái chụp. Ảnh và phạm vi fixture tại `apps/web/test/evidence/profile-completion/README.md`. Fixture upload dùng kho ảnh giả local qua reverse proxy, không thay auth production; kiểm tra thật handler upload nằm trong bộ test hiện có. Không ghi hồ sơ người thật trên production và chưa nghiệm thu tạo/link tài khoản X/GitHub/wallet thật trong đợt frontend này.
- Smoke tích hợp sau PR #228: Admin giả đủ hồ sơ thấy checkbox và drawer handle nhiều người, chưa đổi dữ liệu thì không cho áp dụng; thiếu ảnh thì chặn cả DOM lẫn request Admin, giữ query/hash. Không gửi PATCH hồ sơ hay mutation Admin, không có lỗi runtime/yêu cầu ngoài loopback. Fixture bulk dùng ảnh local đang được Next phục vụ để chủ thể kiểm thử tiếp tục là hồ sơ hoàn chỉnh.
