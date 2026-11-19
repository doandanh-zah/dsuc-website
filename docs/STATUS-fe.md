# STATUS — Frontend

Bảng tiến độ phía Frontend (`apps/web/`, khung monorepo, `legacy/`, deploy Vercel). Chỉ orchestrator Frontend cập nhật file này.

Cập nhật: 2026-11-17 17:40 UTC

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
| F5 | Academy | `fe/academy-catalog`, `fe/academy-lesson`, `fe/academy-test` | F1, D0 duyệt | Đang làm | PR A: danh sách + chi tiết khoá (mock). PR B: trang bài học. PR C: bài test chương |
| F6 | Admin (trừ Khoá học, Huy hiệu) | `fe/admin-roles`, `fe/admin-users`, `fe/admin-data`, `fe/admin-audit` | F1, API admin, D0 duyệt | Đang làm | PR 1 `fe/admin-roles` (#34) merge 2026-11-18. PR 2 `fe/admin-users` (#39) merge 2026-11-18. PR 3 `fe/admin-data`: Dữ liệu (CRUD) theo `/admin/schema` + `/admin/tables/*` (mock). Tiếp: Audit log |
| F11 | Admin · Khoá học (`/admin/courses`): khoá/track, sửa khoá (nháp/xuất bản), sửa bài Đọc/Video/Slide, ngân hàng câu hỏi + bài test, cấu hình Playground + Xem như học viên | `fe/admin-courses`, `fe/admin-lessons`, `fe/admin-questions`, `fe/admin-playground` | F5, F8a | Đang làm | PR 1 `fe/admin-courses`: danh sách khoá + track, sửa khoá (chương/bài, nháp/xuất bản), mock dùng chung với Academy |
| D2 | Mock thiết kế social.dsuc.website (team Media + Ban chủ nhiệm, agent đăng bài) | — | — | Đang làm | Chỉ thiết kế, build sau |
| F7 | Song ngữ VI/EN, SEO/OG, hiệu năng, a11y | `fe/polish` | F2–F6 | Chưa bắt đầu | Tách: F7a (SEO + a11y + hiệu năng), song ngữ làm sau |
| F7a | SEO/OG (metadata, ảnh OG `next/og`, robots, sitemap, JSON-LD, noindex trang cần đăng nhập); a11y (axe, bàn phím, reduced-motion) và hiệu năng landing (Privy nạp trễ, font tự host) | `fe/seo`, `fe/a11y-perf` | F2–F6 | Đang làm | PR 1 `fe/seo` (#30) merge 2026-11-18. PR 2 `fe/a11y-perf`: LCP landing (Lighthouse mobile, throttle thật) 2,2 s → 1,7 s; PR #31 merge 2026-11-18. Tương phản: `fe/contrast` (placeholder, số dòng code, huy hiệu chưa đạt sang `--dim`) |
| F8a | Playground Academy (`/playground?exercise=<id>`): editor CodeMirror nhiều tab, chạy client + test TypeScript trong iframe sandbox, terminal, ví playground riêng (devnet), airdrop, gợi ý, nộp bài | `fe/playground` | F5 | Xong (mock) | PR mở 2026-11-18. Devnet thật chưa thử (chưa có chương trình counter deploy) |
| F10 | Xác minh chứng chỉ công khai `/verify/<mã>` (hợp lệ / không hợp lệ, thẻ share OG theo tên + khoá, noindex) + link "Xem chứng chỉ" từ trang khoá và Profile | `fe/verify` | F5 | Xong (mock) | PR mở 2026-11-18 |
| F8 | Deploy production Vercel, domain `dsuc.website` | — | tất cả | Chưa bắt đầu | Làm cùng chủ dự án |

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
