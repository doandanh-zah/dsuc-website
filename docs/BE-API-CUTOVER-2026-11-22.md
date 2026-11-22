# API cutover sang Vercel — 2026-11-22

Chủ dự án duyệt cutover trong phiên điều phối Backend. Tài liệu này ghi đúng những gì đã làm và đã quan sát; không suy rộng thành nghiệm thu77 operations.

## Thứ tự đã thực hiện

1. **Review #150**: reviewer độc lập đọc exact head `a1487f0`, tìm một lỗi MAJOR: ngân sách chung `protected`/`auth` bị tiêu trước khi xác thực nên client không token có thể khoá cả hệ thống. Head sửa `1a7a2164adf0027d22baaaebaef10ddae4fd799a` chỉ tiêu `auth` sau khi Privy token hợp lệ và `protected` sau ngân sách theo account; reviewer duyệt delta. CI `api` exact head (Supabase CLI push hai lần, `db:check`, PostgreSQL17) **219/219 PASS, 0 skip**.
2. **Migration thứ5 trên hosted**, trước khi merge, để bản deploy mới không gặp hàm thiếu. Container điều phối không tới được Postgres bằng TCP nên không chạy được CLI; chủ dự án duyệt dùng connector Supabase. Chạy đúng file `20261122012859_shared_rate_budgets.sql` (sha256 `afced70daa846a997a1021366fc9af1685cc724f654b2da2c4a13288c81a03ed`) và bản ghi `supabase_migrations.schema_migrations` cùng version/name trong một transaction, role `postgres` như bốn migration trước.
   - Kiểm tra sau: lịch sử5 version khớp repo; 26 bảng `dsuc`, 0 bảng thiếu RLS; hai bảng mới không có grant cho `anon`/`authenticated`/`service_role`/`dsuc_api`; `take_rate_budget` owner `postgres`, security definer, `search_path=pg_catalog, dsuc, pg_temp`, `lock_timeout=250ms`, EXECUTE chỉ `dsuc_api`.
   - Security advisors: 2 INFO `rls_enabled_no_policy` cho `rate_budgets` và `rate_budget_secret`. Chủ ý: không ai đọc trực tiếp, chỉ qua hàm definer; thêm policy sẽ mở quyền.
3. **Squash merge #150** khớp head đã review: main `dc8fb03d5fd6104f038e57bbe8388fd9a9e76a35`.
4. **Pilot**: `CORS_ORIGINS` (production) thêm `https://dsuc.website`, `https://admin.dsuc.website`, giữ staging. Gắn domain `api.dsuc.website` vào project `dsuc-website-api-pilot` (verified). Deploy production `dpl_2xdSGfR1GDwRFarZRP1pCbvvwyyh` từ `dc8fb03`, READY, sin1.
   - Trên pilot: `/health`200, `/public/stats`200. DB chỉ có một counter `public used=1`: health không ghi, `/me` không token trả401 và không ghi counter `protected`.
5. **DNS**: chỉ đổi bản ghi `api` (CNAME, TTL60) từ `dsuc-website-api-staging.onrender.com.` sang `331744a1db866e50.vercel-dns-017.com.` (giá trị Vercel đề xuất). Vercel tạo lại record, ID mới `rec_e3d440080d65e5b01984dd7f`. Các record apex/wildcard ALIAS và ba CAA không đổi.

## Kiểm tra sau cutover trên `https://api.dsuc.website`

Kiểm tra từ container điều phối, TLS xác minh chuẩn (`ssl_verify_result=0`), response có `server: Vercel` / `x-vercel-id …sin1…`:

| Kiểm tra | Kết quả |
|---|---|
| `GET /health`, `/public/stats`, `/public/partners`, `/departments` | 200 |
| `GET /certificates/<mã không tồn tại>` | 404 |
| Preflight `/me` từ `dsuc.website`, `admin.dsuc.website`, staging | 204, ACAO đúng từng origin |
| Preflight từ origin lạ | 403 |
| `GET /public/stats` có Origin `dsuc.website` | ACAO đúng origin |
| `/me`, `/admin/users` không token; `/me` token rác; route lạ không token | 401 |
| Header 24KiB | 431 |

Chưa kiểm: request có token Privy thật trên host mới (FE cần reload Profile/Admin thật), 429 chung khi vượt ngân sách trên hosted, độ trễ cold start đo nhiều lần.

## Rollback

- DNS: sửa record `rec_e3d440080d65e5b01984dd7f` về CNAME `dsuc-website-api-staging.onrender.com.` TTL60. Không thay cả zone.
- Render `srv-dbvjvnf40ujc73dvkov0` vẫn chạy (Free, autoDeploy tắt, source `4fb7930`), CORS gồm staging/public/Admin, dùng cùng database; giữ làm đường lui, chưa tắt.
- Artifact: promote lại `dpl_5mWjNqvN3zJ9bJPiUvxDiwNKanrz` (source `a13962d`) nếu bản mới lỗi; schema mở rộng chỉ thêm bảng nên bản cũ vẫn chạy được. Không xoá bảng hosted để rollback.
- CORS: giá trị cũ của pilot chỉ có `https://dsuc-website-staging.vercel.app`.

## Giới hạn còn lại

- Ngân sách chung `public` 600/phút toàn hệ thống vẫn có thể bị cạn bởi GET không đăng nhập (không có IP client tin cậy); `protected` 600/phút có thể bị cạn bởi khoảng5 account hợp lệ chạy kịch trần120/phút. Đánh đổi đã ghi trong [BE-VERCEL-ADAPTER-PILOT.md](BE-VERCEL-ADAPTER-PILOT.md).
- Vercel Hobby có quota và cold start riêng; không hứa zero cold start.
- Render không còn nhận traffic qua `api.dsuc.website`; tắt hẳn là quyết định riêng sau một thời gian chạy ổn.
