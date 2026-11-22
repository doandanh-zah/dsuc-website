# Sao lưu và khôi phục PostgreSQL (restore drill)

## Mục đích

Tài liệu này mô tả cách diễn tập khôi phục (restore drill) trên cluster PostgreSQL cục bộ, dùng một lần, và cách lấy bản sao lưu logic thủ công cho dự án Supabase đang chạy. Backend sở hữu file này.

## Drill chứng minh gì, và không chứng minh gì

`supabase/scripts/restore-drill.mjs` chạy trên cluster loopback dùng một lần:

1. Tạo database nguồn mới, áp dụng đúng các migration chuẩn bằng Supabase CLI 3.2.0.
2. Thêm dữ liệu tổng hợp (không phải dữ liệu thật), kể cả bản ghi audit.
3. `pg_dump` định dạng custom, rồi `pg_restore` vào database đích mới.
4. So sánh nguồn và đích: bảng, dữ liệu, lịch sử migration, ràng buộc, index, hàm, trigger, ACL, RLS, actor audit; kiểm tra việc từ chối quyền và vi phạm ràng buộc.
5. Chỉ xoá các database do chính lần chạy đó tạo.

Drill **không** chứng minh:

- Khôi phục thành công trên PostgreSQL 17 của dự án Supabase đang chạy.
- Khôi phục lên cluster mới: các global role (`dsuc_api`, `anon`, `authenticated`, `service_role`) không nằm trong `pg_dump`, phải tạo sẵn.
- Point-in-time recovery (PITR). Supabase Free không có PITR.
- Khả năng phục hồi thảm hoạ (DR) của nhà cung cấp.
- Hành vi của default privileges trên cluster đích: drill restore trong cùng một cluster không có `ALTER DEFAULT PRIVILEGES`; trên Supabase hosted, object không có ACL tường minh có thể nhận thêm grant mặc định. Bảng/hàm `dsuc` hiện đều có `REVOKE` tường minh.
- Owner của object (kể cả owner hàm `SECURITY DEFINER`): restore dùng `--no-owner` và một superuser duy nhất nên không so sánh owner. Drill dừng với lỗi nếu schema `dsuc` có sequence, vì trạng thái sequence chưa được so sánh.

## Điều kiện cần

- Máy chủ PostgreSQL cục bộ dùng một lần, chỉ lắng nghe loopback, người dùng superuser riêng, xác thực trust.
- `psql`, `pg_dump`, `pg_restore` **cùng major version** với máy chủ (script từ chối nếu lệch).
- Supabase CLI đúng 3.2.0 (`SUPABASE_CLI_PATH` nếu không nằm trong `PATH`).
- Role toàn cục tạo sẵn trước (script không tự tạo), giống `.github/workflows/api.yml`:

```sql
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE ROLE dsuc_api NOLOGIN NOINHERIT NOBYPASSRLS;
```

`dsuc_api` phải tồn tại ở dạng NOLOGIN, không đặc quyền, không là thành viên role khác. Xem migration `restrict_api_runtime_role` để biết định nghĩa.

## Chạy drill cục bộ

```bash
export RESTORE_DRILL_DATABASE_URL='postgresql://drill_admin@127.0.0.1:55432/postgres'
export RESTORE_DRILL_CONFIRM=disposable-local-cluster
# tuỳ chọn:
# export RESTORE_DRILL_PG_BIN=/usr/lib/postgresql/17/bin
# export SUPABASE_CLI_PATH=/path/to/supabase

node supabase/scripts/restore-drill.mjs
```

URI phải không có mật khẩu, trỏ `127.0.0.1`/`localhost`/`[::1]`, có username, port và `/postgres`. Script không đọc `.env`, không dùng `DATABASE_URL`. Kết quả mong đợi: một dòng JSON `"status":"PASS"` và `"cleanup":"complete"`. Khi lỗi, script không in output của công cụ con.

## Diễn tập tự động trong CI

Job `restore-drill` trong `.github/workflows/api.yml` chạy trên mọi PR đụng `apps/api/**` hoặc `supabase/**`. Job cài PostgreSQL 17 (server + client cùng major, từ kho PGDG chính thức) và Supabase CLI 3.2.0, khởi tạo cluster dùng một lần chỉ nghe `127.0.0.1:55432` với xác thực trust, tạo sẵn bốn global role (`anon`, `authenticated`, `service_role`, `dsuc_api` NOLOGIN NOINHERIT). Sau đó:

1. Kiểm tra các target không an toàn (URI có mật khẩu, host ngoài loopback, có query, rỗng, thiếu `RESTORE_DRILL_CONFIRM`) đều bị từ chối và không tạo database nào.
2. Chạy drill đầy đủ trên toàn bộ migration chuẩn hiện có; job fail nếu dòng JSON cuối không phải `status: PASS`, `cleanup: complete` hoặc số migration trong lịch sử khác số file migration.
3. Xác nhận không còn database `dsuc_drill_*` sau khi chạy.

Đây vẫn là bằng chứng local trên PostgreSQL 17 dùng một lần, không thay cho khôi phục hosted hay DR của nhà cung cấp.

## Sao lưu logic thủ công cho dự án đang chạy

**Chỉ thực hiện khi chủ dự án đã phê duyệt.** Không chạy tự động hay theo lịch.

- Dùng URL quản trị lưu trong file riêng quyền `0600`, nằm ngoài Git, không dán vào chat/log/lịch sử shell.
- Kết nối TLS đã xác minh (`sslmode=verify-full` với CA của nhà cung cấp), khai báo trong file service.
- `pg_dump` phải cùng major version với server hosted (hiện PostgreSQL 17).
- Định dạng custom, chỉ các schema ứng dụng:

```bash
umask 077
# Thông tin kết nối nằm trong file service/pgpass riêng (0600), không đưa URL có mật khẩu vào argv.
PGSERVICEFILE=/đường/dẫn/riêng/pg_service.conf PGPASSFILE=/đường/dẫn/riêng/pgpass \
pg_dump --format=custom --schema=dsuc --schema=supabase_migrations \
  --no-password --file dsuc-YYYYMMDD.dump "service=dsuc_hosted"
```

- Lưu bản sao lưu ngoài Git, mã hoá khi lưu (at rest), hạn chế người truy cập.
- Gợi ý lưu giữ: giữ vài bản gần nhất (ví dụ 7 bản hằng ngày + 4 hằng tuần), xoá bản cũ an toàn; bản sao lưu chứa dữ liệu cá nhân nên không giữ lâu hơn cần thiết.
- Supabase Free **không có PITR**: bản sao lưu logic thủ công là biện pháp chính, nên RPO phụ thuộc tần suất bạn chạy.

## Nguyên tắc khôi phục

- Không bao giờ tự động khôi phục đè lên dự án đang chạy.
- Khôi phục vào dự án/database mới, dùng một lần hoặc dự án thay thế, đã tạo sẵn global role.
- Kiểm tra thủ công theo cùng các nhóm so sánh của drill (bảng, dữ liệu, lịch sử migration, ràng buộc, index, hàm, trigger, ACL, RLS, actor audit); helper chỉ chạy trên cluster loopback dùng một lần nên không dùng trực tiếp cho hosted.
- Mọi khôi phục hosted hoặc thay đổi phá huỷ cần chủ dự án phê duyệt trước.
- Không reset database, không sửa lịch sử migration đã áp dụng.

## Rollback

Migration mới chỉ thêm (additive). Artifact API trước đó vẫn chạy được trên schema đã mở rộng, nên rollback ứng dụng không cần hạ cấp schema.
