# Kiểm kê dữ liệu Backend thật — 2026-11-20

Theo dõi: [#68](https://github.com/doandanh-zah/dsuc-website/issues/68), [#132](https://github.com/doandanh-zah/dsuc-website/issues/132). Source đối chiếu: `4fb7930c5244db54af15bfb49c11b40933023387`.

## Kết quả tại thời điểm kiểm tra

Project được kiểm: **dsuc-website**, ref `qhjlstvpybbkzfcojthg`. Snapshot database: **2026-11-20 16:54:17.780352 UTC**, tương ứng **23:54:17.780352 Asia/Ho_Chi_Minh**. Truy vấn trả về `transaction_read_only=on` trong một transaction REPEATABLE READ.

**Cả 23 bảng nghiệp vụ đều có 0 dòng.** Chưa có tài khoản, quyền admin lưu trong bảng users, nội dung Academy, dự án, dữ liệu danh bạ hoặc dữ liệu học tập tại snapshot này. Không có dòng nghiệp vụ để phân loại thật/demo. Đây là kết luận về dữ liệu hiện đang lưu trong schema `dsuc`, không xác nhận lịch sử dữ liệu, nội dung trình duyệt, mock của Frontend hay các project khác.

Một dòng trong `write_guards` là guard nội bộ được baseline migration tạo; không phải dữ liệu demo hoặc học viên.

| Bảng nghiệp vụ | Số dòng |
|---|---:|
| `users` | 0 |
| `departments` | 0 |
| `role_requests` | 0 |
| `projects` | 0 |
| `featured_members` | 0 |
| `badges` | 0 |
| `user_badges` | 0 |
| `badge_award_events` | 0 |
| `tracks` | 0 |
| `courses` | 0 |
| `chapters` | 0 |
| `lessons` | 0 |
| `questions` | 0 |
| `tests` | 0 |
| `test_attempts` | 0 |
| `lesson_progress` | 0 |
| `lesson_answers` | 0 |
| `certificates` | 0 |
| `exercises` | 0 |
| `exercise_submissions` | 0 |
| `site_stats` | 0 |
| `partners` | 0 |
| `audit_log` | 0 |

| Bảng nội bộ | Số dòng |
|---|---:|
| `write_guards` | 1 |

## Mức sẵn sàng nội dung

Các aggregate dưới đây đều bằng **0**:

- Courses: status draft, published, hidden; draft khác object rỗng; published snapshot; snapshot `_academy.version=1`; published_at hiện diện.
- Nội dung hiển thị: visible stats, partners, chapters, lessons; public badges và hidden badges.
- Tài khoản: active, locked, community, member, mentor, active admin; profile member/mentor đủ điều kiện danh bạ hiện hành.
- Học tập: open/submitted attempts, valid/revoked certificates, accepted exercise submissions.

Vì vậy, kết nối Backend thật không tự tạo danh bạ, thống kê, đối tác hay khoá học. Các list hợp lệ có thể rỗng. Chủ nội dung cần cung cấp dữ liệu đã duyệt qua workflow thực; không có seed, fixture giả hay thao tác xoá/reset nào được thực hiện trong đợt kiểm kê này. Tài khoản và cấp admin do orchestrator xử lý riêng sau xác minh danh tính được chủ dự án cho phép; báo cáo này không cấp quyền.

## Migration và advisors

Lịch sử được đọc qua connector operator, chỉ lấy cột version; khớp bốn file canonical tại source đối chiếu:

1. `20261119175551_initial_private_schema`
2. `20261119182755_freeze_attempt_policy`
3. `20261119184021_restrict_api_runtime_role`
4. `20261119190817_distinguish_system_audit_actors`

Catalog trả về đúng **24 bảng dsuc**, tất cả `relrowsecurity=true`. Đây là quan sát trạng thái RLS, không thay thế kiểm thử phân quyền runtime/Data API.

Advisors đọc riêng sau snapshot, lúc khoảng **16:54:28 UTC**:

| Loại | Kết quả |
|---|---|
| Security | 0 finding |
| Health | 0 finding |
| Performance | 36 finding `unused_index`, mức INFO; không có WARNING/ERROR trong kết quả |

[Giải thích advisory unused index](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index). Bảng đang trống và index chưa được sử dụng không phải bằng chứng để tự xoá index; không thay đổi schema.

## Phạm vi và giới hạn xác minh

- Chỉ dùng connector operator của project nêu trên để chạy SELECT trong transaction chỉ đọc và đọc advisors. Không mở credential local, không truy cập project cũ hoặc project khác.
- Không truy vấn giá trị email, DID, ví, tên người dùng, câu trả lời, đáp án, JSON nội dung hay raw audit payload. Chỉ lấy count, metadata schema, migration version và boolean cấu hình.
- Không chạy API business mutation, seed, reset, DELETE hoặc schema/migration apply. Không chạy bộ integration test lên hosted database.
- Không dùng runtime login để đọc migration history; quyền operator đọc history không chứng minh runtime login có quyền đó. Runtime/API/TLS và OAuth cần bằng chứng riêng của orchestrator.
- Dữ liệu có thể thay đổi ngay sau snapshot, đặc biệt khi tài khoản Google được đăng nhập/cấp quyền hoặc nội dung được nhập. Không dùng số 0 này như trạng thái hiện hành vô thời hạn.
- Không kết luận Backend hoàn tất, admin đã được cấp, OAuth thật đạt hoặc Playground grader đã được nghiệm thu từ báo cáo count.

## SQL chỉ đọc đã thực thi

Đây là query aggregate của snapshot trên. CTE chỉ liệt kê bảng cố định từ canonical schema; không đọc raw row hay nội dung riêng tư. Timeout áp dụng trong transaction; COMMIT kết thúc transaction chỉ đọc.

```sql
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '5000ms';
SET LOCAL lock_timeout = '2000ms';
WITH counts AS (
  SELECT 'users' AS table_name, count(*) AS row_count FROM dsuc.users
  UNION ALL
  SELECT 'departments' AS table_name, count(*) AS row_count FROM dsuc.departments
  UNION ALL
  SELECT 'role_requests' AS table_name, count(*) AS row_count FROM dsuc.role_requests
  UNION ALL
  SELECT 'projects' AS table_name, count(*) AS row_count FROM dsuc.projects
  UNION ALL
  SELECT 'featured_members' AS table_name, count(*) AS row_count FROM dsuc.featured_members
  UNION ALL
  SELECT 'badges' AS table_name, count(*) AS row_count FROM dsuc.badges
  UNION ALL
  SELECT 'user_badges' AS table_name, count(*) AS row_count FROM dsuc.user_badges
  UNION ALL
  SELECT 'badge_award_events' AS table_name, count(*) AS row_count FROM dsuc.badge_award_events
  UNION ALL
  SELECT 'tracks' AS table_name, count(*) AS row_count FROM dsuc.tracks
  UNION ALL
  SELECT 'courses' AS table_name, count(*) AS row_count FROM dsuc.courses
  UNION ALL
  SELECT 'chapters' AS table_name, count(*) AS row_count FROM dsuc.chapters
  UNION ALL
  SELECT 'lessons' AS table_name, count(*) AS row_count FROM dsuc.lessons
  UNION ALL
  SELECT 'questions' AS table_name, count(*) AS row_count FROM dsuc.questions
  UNION ALL
  SELECT 'tests' AS table_name, count(*) AS row_count FROM dsuc.tests
  UNION ALL
  SELECT 'test_attempts' AS table_name, count(*) AS row_count FROM dsuc.test_attempts
  UNION ALL
  SELECT 'lesson_progress' AS table_name, count(*) AS row_count FROM dsuc.lesson_progress
  UNION ALL
  SELECT 'lesson_answers' AS table_name, count(*) AS row_count FROM dsuc.lesson_answers
  UNION ALL
  SELECT 'certificates' AS table_name, count(*) AS row_count FROM dsuc.certificates
  UNION ALL
  SELECT 'exercises' AS table_name, count(*) AS row_count FROM dsuc.exercises
  UNION ALL
  SELECT 'exercise_submissions' AS table_name, count(*) AS row_count FROM dsuc.exercise_submissions
  UNION ALL
  SELECT 'site_stats' AS table_name, count(*) AS row_count FROM dsuc.site_stats
  UNION ALL
  SELECT 'partners' AS table_name, count(*) AS row_count FROM dsuc.partners
  UNION ALL
  SELECT 'audit_log' AS table_name, count(*) AS row_count FROM dsuc.audit_log
)
SELECT jsonb_build_object(
  'snapshot_at', current_timestamp,
  'read_only', current_setting('transaction_read_only'),
  'business_counts', (SELECT jsonb_object_agg(table_name, row_count ORDER BY table_name) FROM counts),
  'internal_guard_count', (SELECT count(*) FROM dsuc.write_guards),
  'schema_tables', (SELECT jsonb_agg(jsonb_build_object('table_name',c.relname,'rls_enabled',c.relrowsecurity) ORDER BY c.relname) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='dsuc' AND c.relkind='r'),
  'migration_versions', (SELECT jsonb_agg(version ORDER BY version) FROM supabase_migrations.schema_migrations),
  'course_readiness', (SELECT jsonb_build_object('draft_status',count(*) FILTER (WHERE status='draft'),'published_status',count(*) FILTER (WHERE status='published'),'hidden_status',count(*) FILTER (WHERE status='hidden'),'nonempty_draft',count(*) FILTER (WHERE draft <> '{}'::jsonb),'published_snapshot',count(*) FILTER (WHERE published IS NOT NULL),'published_version_1',count(*) FILTER (WHERE published->'_academy'->>'version'='1'),'published_at_present',count(*) FILTER (WHERE published_at IS NOT NULL)) FROM dsuc.courses),
  'content_visibility', jsonb_build_object('visible_stats',(SELECT count(*) FROM dsuc.site_stats WHERE visible),'visible_partners',(SELECT count(*) FROM dsuc.partners WHERE visible),'visible_chapters',(SELECT count(*) FROM dsuc.chapters WHERE visible),'visible_lessons',(SELECT count(*) FROM dsuc.lessons WHERE visible),'public_badges',(SELECT count(*) FROM dsuc.badges WHERE public),'hidden_badges',(SELECT count(*) FROM dsuc.badges WHERE hidden)),
  'account_readiness', (SELECT jsonb_build_object('active',count(*) FILTER (WHERE status='active'),'locked',count(*) FILTER (WHERE status='locked'),'community',count(*) FILTER (WHERE role='community'),'member',count(*) FILTER (WHERE role='member'),'mentor',count(*) FILTER (WHERE role='mentor'),'active_admin',count(*) FILTER (WHERE status='active' AND role='member' AND position IN ('president','vice_president','corelead')),'publishable_directory_member',count(*) FILTER (WHERE status='active' AND role IN ('member','mentor') AND handle ~ '^[a-z0-9_]{3,20}$' AND member_number IS NOT NULL)) FROM dsuc.users),
  'learning_readiness',jsonb_build_object('open_attempts',(SELECT count(*) FROM dsuc.test_attempts WHERE submitted_at IS NULL),'submitted_attempts',(SELECT count(*) FROM dsuc.test_attempts WHERE submitted_at IS NOT NULL),'valid_certificates',(SELECT count(*) FROM dsuc.certificates WHERE revoked_at IS NULL),'revoked_certificates',(SELECT count(*) FROM dsuc.certificates WHERE revoked_at IS NOT NULL),'accepted_submissions',(SELECT count(*) FROM dsuc.exercise_submissions WHERE accepted))
) AS audit;
COMMIT;
```

Một lượt SELECT chỉ đọc trước đó xác nhận cùng bốn version history; lượt aggregate trên là nguồn nhất quán cho counts, catalog và metrics trong báo cáo. Kiểm tra tài liệu chỉ gồm đối chiếu 23 tên bảng, 24 catalog rows, bốn migration, scope diff và `git diff --check`; không chạy lại unit/integration suite cho thay đổi tài liệu này.

