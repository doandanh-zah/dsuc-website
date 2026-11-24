# Hướng dẫn Frontend: soạn nội dung bài học trong Admin

Backend **đã có** đủ endpoint để Admin soạn nội dung bài học; không cần endpoint mới. Nội dung bài (video, bài đọc, slide, quiz), câu hỏi, chính sách bài kiểm tra và bài tập code đều đi qua các bảng generic `/admin/tables/{chapters|lessons|questions|tests|exercises}` (danh sách field lấy từ `GET /admin/schema`). Cấu trúc khoá học lưu bằng `PATCH /admin/courses/{id}`, và `POST /admin/courses/{id}/publish` chụp snapshot cho học viên.

Mọi ví dụ dưới đây được kiểm chứng bằng `apps/api/src/academy-authoring.test.ts` (chạy trên PostgreSQL thật, chỉ dùng HTTP). Hợp đồng gốc: `contracts/openapi.yaml`, `docs/ENDPOINTS.md`.

Quy ước chung: header `Authorization: Bearer <token Privy>`, `Content-Type: application/json`. Lỗi luôn có dạng:

```json
{ "error": { "code": "invalid_course", "message": "…", "field": "lessons.<lessonId>" } }
```

`field` chỉ có khi lỗi gắn với một trường/bài cụ thể.

## 1. Quyền

- Chỉ admin (`role = member` và `position ∈ {president, vice_president, corelead}`, tài khoản `active`) được ghi. Người khác: **403** `forbidden`; chưa đăng nhập: **401**. Kiểm tra ở backend cho mọi `/admin/*`; ẩn nút ở UI chỉ là UX.
- Mỗi lần ghi thành công tạo đúng một audit event cho đối tượng đích (xem `GET /admin/audit-log`). Ghi lỗi không để lại thay đổi nào (transaction rollback).

## 2. Luồng từng bước

### Bước 1. Tạo khoá

`POST /admin/courses` → **201** `AdminCourse`

```json
{ "title": "Solana từ con số 0", "slug": "solana-tu-con-so-0", "track_key": "<key của track>" }
```

`track_key` phải tồn tại (`POST /admin/tracks` {title, description} → trả `key`). Slug: chữ thường/số/gạch ngang, ≤ 60 ký tự; trùng → 409 `slug_taken`.

Phản hồi (rút gọn):

```json
{
  "id": "<courseId>", "status": "draft", "updated_at": "2026-11-22T09:00:00.123Z",
  "published_at": null, "learner_count": 0, "pending_changes": 1,
  "draft": { "slug": "…", "title": "…", "track_key": "…", "description": "", "cover_url": null,
             "certificate": true, "sequential": true, "members_only": false, "chapters": [] },
  "published": null
}
```

### Bước 2. Lưu cấu trúc chương/bài

`PATCH /admin/courses/{id}` → 200 `AdminCourse`. **Bắt buộc** `base_updated_at` = `updated_at` mới nhất của khoá (đúng định dạng `YYYY-MM-DDTHH:mm:ss.sssZ`). Các field khác tuỳ chọn: `slug, title, track_key, description (≤300), cover_url, certificate, sequential, members_only, chapters`. `chapters` thay **toàn bộ** cấu trúc:

```json
{
  "base_updated_at": "2026-11-22T09:00:00.123Z",
  "certificate": true,
  "chapters": [
    {
      "id": "<uuid client tự sinh>", "title": "Nhập môn",
      "lessons": [
        { "id": "<uuid>", "title": "Video giới thiệu", "kind": "video", "visible": true, "duration_minutes": 8, "question_count": null },
        { "id": "<uuid>", "title": "Bài đọc", "kind": "reading", "visible": true, "duration_minutes": 5, "question_count": null }
      ]
    },
    {
      "id": "<uuid>", "title": "Kiểm tra cuối khoá",
      "lessons": [ { "id": "<uuid>", "title": "Bài kiểm tra cuối", "kind": "test", "visible": true, "duration_minutes": 15, "question_count": null } ]
    }
  ]
}
```

- Mỗi bài có đủ 6 field. `kind ∈ video | reading | slide | quiz | test`. Id chương/bài là UUID do client sinh, duy nhất trong khoá (cả hai loại chung một không gian id).
- Lưu cấu trúc tạo sẵn dòng bài học (nội dung rỗng) và, với bài `test`, một dòng `tests` mặc định (15 phút, đạt 70%, 3 lần, nghỉ 30 phút, không phải bài cuối).
- Tiêu đề chương/bài ≤ 120 ký tự; tối đa 100 chương, 1000 bài.
- `question_count` ở cấu trúc chỉ là gợi ý UI; khi publish, backend ghi số câu thật.

### Bước 3. Ghi nội dung từng bài

`PATCH /admin/tables/lessons/{lessonId}` → 200 (dòng `lessons`, có `content`). Body chỉ cần `{ "content": {...} }`. Đặt `null` để xoá nội dung. Backend lưu object JSON (≤ 180 000 ký tự, sâu ≤ 12, ≤ 10 000 nút) nhưng **chỉ kiểm tra đúng-sai theo loại bài lúc publish** (mục 5). Vì vậy frontend nên tự kiểm tra trước theo mục 3.

Đọc lại nội dung để nạp editor: `GET /admin/tables/lessons?filter[course_id]=<courseId>&limit=100` (mỗi item có `content`, `kind`, `chapter_id`, `sort_order`, `visible`). Câu hỏi: `GET /admin/tables/questions?filter[lesson_id]=<lessonId>` (có `correct_answer`, `explanation`; chỉ admin thấy).

> Ghi nội dung hoặc câu hỏi **làm tăng `updated_at` của khoá**. Sau mỗi lần ghi bảng, hãy `GET /admin/courses/{id}` lại để lấy `updated_at` mới trước khi `PATCH` cấu trúc; dùng giá trị cũ → 409 `stale_draft`.

### Bước 4. Tạo câu hỏi

`POST /admin/tables/questions` → **201** (dòng `questions`).

```json
{
  "lesson_id": "<quiz hoặc test lessonId>",
  "prompt": "Chương trình Solana được viết bằng gì?",
  "kind": "choice",
  "options": [ { "id": "a", "text": "Python" }, { "id": "b", "text": "Rust" } ],
  "correct_answer": "b",
  "explanation": "Giải thích hiển thị sau khi nộp (hiện chưa trả cho học viên).",
  "sort_order": 1,
  "shuffle_options": false
}
```

`shuffle_options` (bool, mặc định `false`, chỉ cho `kind = choice` hoặc `kind = multi_choice`; `true` với loại khác hoặc không phải bool → 422 `field: "shuffle_options"`): khi `true`, server trả các phương án cho học viên theo thứ tự ngẫu nhiên. Bài quiz: xáo mỗi lần gọi `GET /lessons/{id}`. Bài test: xáo một lần khi bắt đầu lượt và lưu cùng lượt đó, nên tiếp tục/tải lại lượt giữ nguyên thứ tự. Chấm theo `id` phương án nên không đổi, payload không lộ đáp án. Snapshot đã publish trước đây không có trường này được coi là `false`.

Sửa: `PATCH /admin/tables/questions/{id}` (gộp lên dòng hiện có). Xoá: `DELETE /admin/tables/questions/{id}` → 204. `lesson_id` không đổi được sau khi tạo (409 `id_conflict`).

### Bước 5. Chính sách bài kiểm tra

`PATCH /admin/tables/tests/{testLessonId}` (id của bài `kind = test`) → 200:

```json
{ "time_limit_minutes": 20, "pass_percent": 70, "max_attempts": 2, "cooldown_minutes": 0, "is_final": true }
```

Thêm các tuỳ chọn sau (đều tuỳ chọn trong `PATCH`):

| Trường | Kiểu / mặc định | Ý nghĩa |
|---|---|---|
| `shuffle_questions` | bool, `false` | Server xáo thứ tự câu cho **mỗi lượt mới**; thứ tự lưu cùng lượt. |
| `questions_per_attempt` | int ≥ 1 hoặc `null` (= tất cả), `null` | Mỗi lượt mới rút ngẫu nhiên N câu từ các câu của test. Bộ câu đã rút (kèm thứ tự và thứ tự phương án) lưu trong lượt: tiếp tục, lưu, nộp, chấm điểm và xem lại dùng đúng bộ này; `score`, `total`, `percent` tính trên bộ đã rút. `TestInfo.question_count` = N. Giá trị ≤ 0, không nguyên hoặc > 200 → 422 `field: "questions_per_attempt"`. Lớn hơn số câu hiện có thì lưu nháp được nhưng **publish** trả 422 `invalid_course`, `field = lessons.{testId}`. |
| `attempt_count` | int, **chỉ đọc** | Số lượt học viên đã làm (trong danh sách `GET /admin/tables/tests`, và trong kết quả `PATCH`). Gửi trường này → 422 `unknown_field`. Dùng để cảnh báo khi đổi chính sách. |

Snapshot cũ không có hai trường đầu được coi là `false` / `null`.

Giới hạn: `time_limit_minutes` 1–1440, `pass_percent` 0–100, `max_attempts` 1–100, `cooldown_minutes` 0–10080, vượt → 422 `invalid_field` + `field`. Câu hỏi của bài test tạo ở bước 4 với `lesson_id` = id bài test. Không xoá được dòng `tests` (409 `record_in_use`): muốn bỏ bài test thì bỏ bài khỏi cấu trúc (bước 2).

Khoá `certificate = true` cần **đúng một** bài test hiển thị có `is_final = true`; nếu không publish trả 422 `invalid_course` (không có `field`). Mỗi chương tối đa một bài test.

### Bước 6. Publish

`POST /admin/courses/{id}/publish` (không body) → 200 `AdminCourse` với `status = "published"`, `pending_changes = 0`. Backend chụp snapshot nội dung quan hệ, câu hỏi, chính sách test; học viên chỉ thấy snapshot này.

### Bước 7. Học viên đọc

- `GET /courses/{slug}`: cây chương/bài, `question_count`, tiến độ.
- `GET /lessons/{id}` (video/reading/slide/quiz): `content` (đúng dạng mục 3, trường tuỳ chọn không có → `null`), `questions` công khai, `answers` đã nộp. Bài `test` đọc qua `GET /tests/{id}`, bắt đầu `POST /tests/{id}/attempts`, lưu nháp `PATCH /tests/attempts/{id}`, nộp `POST /tests/attempts/{id}/submit`.
- `POST /lessons/{id}/answers` `{ "question_id", "answer" }` chấm phía server.
- Payload học viên **không bao giờ** có `correct_answer`/`explanation` có giá trị (luôn `null`), không có `official_tests`, `program_id`, `_academy`, `draft`.

## 3. `content` theo loại bài

Chuỗi hợp lệ: không có ký tự NUL/surrogate lẻ. URL: chỉ `http`/`https`, không có user/password, ≤ 4000 ký tự.

**video**

```json
{
  "type": "video",
  "video_url": "https://cdn.example.com/intro.mp4",
  "poster_url": "https://cdn.example.com/intro.jpg",
  "summary": "Tóm tắt (≤ 20000 ký tự, tuỳ chọn)",
  "resources": [ { "title": "Slide PDF", "url": "https://example.com/deck.pdf", "kind": "pdf" } ]
}
```

`resources[].kind ∈ pdf | github | link`; `title` ≤ 1000. `resources` bắt buộc (có thể `[]`); `poster_url`, `summary` tuỳ chọn.

**reading**

```json
{
  "type": "reading",
  "markdown": "# Tiêu đề\n\nNội dung (≤ 100000 ký tự)",
  "files": [ { "name": "lib.rs", "path": "programs/demo/src/lib.rs", "language": "rust", "code": "pub fn hello() {}", "highlight": [[1, 3]] } ]
}
```

`files` bắt buộc (có thể `[]`). Mỗi file: `name` ≤ 200, `path` tuỳ chọn ≤ 1000, `language` ≤ 100, `code` ≤ 100000, `highlight` là mảng các mảng số dòng (số nguyên 0–100000).

**slide**

```json
{
  "type": "slide",
  "pages": [ { "image_url": "https://cdn.example.com/s1.png", "alt": "Trang 1" } ],
  "pdf_url": "https://cdn.example.com/deck.pdf"
}
```

`pages` bắt buộc; `alt` ≤ 2000; `pdf_url` tuỳ chọn.

**quiz**

```json
{ "type": "quiz", "intro": "Lời dẫn (tuỳ chọn, ≤ 20000)" }
```

Câu hỏi của quiz nằm ở bảng `questions`, không nằm trong `content`.

**test**: không dùng `content`; dùng dòng `tests` (bước 5) và `questions`.

`content.type` phải bằng `kind` của bài, nếu không publish báo lỗi cho bài đó.

## 4. Câu hỏi theo loại

Mọi loại: `prompt` bắt buộc ≤ 20000; `explanation` tuỳ chọn ≤ 20000; tối đa 200 câu mỗi bài; không có `lesson_id` hợp lệ → 422 `invalid_field`.

| `kind` | `options` | `correct_answer` |
|---|---|---|
| `choice` | **Bắt buộc**, 2–20 phần tử `{id, text}`; `id` ≤ 100 và duy nhất, `text` ≤ 4000 | Chuỗi là `id` của một option, hoặc mảng các `id` (≤ 20). Mảng nghĩa là **nhiều đáp án đều được chấp nhận** (không phải chọn nhiều đáp án cùng lúc). `id` không thuộc options → 422 `field: "options"` |
| `multi_choice` | **Bắt buộc**, 2–20 phần tử `{id, text}`; `id` ≤ 100 và duy nhất, `text` ≤ 4000 | **Bắt buộc là mảng** 1–20 `id` duy nhất thuộc `options` (không nhận chuỗi đơn, rỗng, trùng `id`, hoặc `id` ngoài `options` → 422 `field: "correct_answer"`). Hỗ trợ `shuffle_options`. Học viên gửi mảng các `id` duy nhất hợp lệ (ở `POST /lessons/{id}/answers` cần ≥ 1 phần tử; ở `PATCH /tests/attempts/{id}` cho phép `[]` để bỏ chọn); chỉ chấm đúng khi khớp **chính xác toàn bộ** tập `correct_answer` (không phụ thuộc thứ tự) |
| `text` | Phải bỏ trống/`null` (có giá trị → 422 `field: "options"`) | Chuỗi hoặc mảng chuỗi (≤ 20, mỗi chuỗi không rỗng ≤ 4000). So khớp bỏ khoảng trắng đầu/cuối, gộp khoảng trắng, không phân biệt hoa/thường (case-fold Unicode); khớp bất kỳ khoá nào là đúng |
| `code` | `null` | Phải `null` (gửi giá trị → 422 `field: "correct_answer"`) |

`correct_answer` rỗng/`[]`/chuỗi toàn khoảng trắng → 422 `field: "correct_answer"`. Với `choice`, học viên gửi `answer` = `id` option (chuỗi); với `multi_choice`, học viên gửi `answer` = mảng các `id` option duy nhất; `id` không có, trùng lặp hoặc sai kiểu → 422.

### Câu hỏi code và exercise (Playground vẫn PARTIAL)

Một câu `kind = code` cần **đúng một** dòng `exercises` có `public_config.question_id` = id câu hỏi (tạo bằng `POST /admin/tables/exercises` với `lesson_id`, `title`, `program_id`, `public_config`, `official_tests`; `cluster` mặc định devnet; agent tạo bằng tool MCP `create_exercise`). Khi publish, backend đòi **cặp program + bộ test chính thức đã được duyệt** theo một trong hai cách: (1) allowlist của vận hành `DSUC_PLAYGROUND_PROGRAM_ALLOWLIST` + `DSUC_PLAYGROUND_TEST_DIGEST_ALLOWLIST` (digest tính từ `official_tests`); (2) **President hoặc Vice President duyệt trong Admin**: `GET /admin/exercise-approvals` (hàng chờ, mọi admin xem được, có `official_tests` để đọc, `test_digest`, `created_by`, `created_via_agent`, `updated_at`, `description`, `files` mẫu công khai — không bao giờ kèm `solution_files`), `POST /admin/exercise-approvals` `{exercise_id, test_digest}` (digest phải khớp bản đang lưu, lệch → 409 `stale_exercise`), `DELETE /admin/exercise-approvals/{id}` để thu hồi. Corelead và agent không duyệt được (403). Bản duyệt gắn đúng cặp `program_id` + digest: sửa `program_id` hay `official_tests` là cần duyệt lại. Chưa duyệt → 422 `invalid_course`, `field = lessons.{lessonId}`, message nhắc duyệt. Học viên chỉ đọc exercise khi cặp đó còn được duyệt; thu hồi → `exercise_unavailable`. Grader Playground thật vẫn chưa có (PARTIAL): duyệt xong học viên xem được đề nhưng nộp bài trả `grader_unavailable` cho tới khi grader được triển khai. Học viên không tự chấm code qua `/answers` (403 `grader_required`). `official_tests` và `program_id` không bao giờ trả cho học viên.

`solution_files` (tuỳ chọn, chỉ admin): lời giải mẫu để Admin chạy thử test, dạng `{ "<path>": "<source>" }` với cùng giới hạn như bài nộp của học viên (1–16 file, `path` an toàn như `client.ts` hay `src/a.ts`, mỗi file ≤ 32768 byte, tổng ≤ 65536; sai → 422 `field: "solution_files"`; `null` để xoá). Chỉ lưu ở dòng `exercises`: **không** vào snapshot publish (kể cả `_academy`), không vào payload học viên, `audit_log` ghi `"[redacted]"`, không log.

Xoá: gỡ exercise trước (`DELETE /admin/tables/exercises/{id}`), rồi mới xoá câu hỏi (còn exercise tham chiếu → 409 `record_in_use`).

## 5. Lỗi publish: 422 `invalid_course`

Publish chạy lại toàn bộ kiểm tra; không đạt thì khoá giữ nguyên trạng thái trước (chưa xuất bản vẫn là `draft`). `field = lessons.{lessonId}` trỏ bài đầu tiên không hợp lệ, để editor cuộn tới đúng bài:

| Tình huống | `field` |
|---|---|
| Bài hiển thị chưa có `content`, sai `type`, thiếu `files`/`pages`/`resources`, URL không phải http(s), sai kiểu/độ dài | `lessons.{id}` |
| Bài test không có câu hỏi hoặc sai chính sách | `lessons.{id}` |
| Câu hỏi sai dạng; câu code thiếu exercise hoặc exercise không hợp lệ; exercise chưa được operator duyệt | `lessons.{id}` |
| Chưa chọn track; không có bài hiển thị nào; chương không tên; bài không tên; hơn một test/chương; `certificate = true` mà không có đúng một test cuối; bài trong draft không khớp chủ sở hữu/loại trong DB; một câu hỏi xuất hiện hai lần | không có `field` (đọc `message`) |

Bài `visible = false` không bị kiểm tra và không vào snapshot.

## 6. Nháp, đã xuất bản và `pending_changes`

- Mọi chỉnh sửa (cấu trúc, `content`, câu hỏi, chính sách test) là **nháp**. Học viên chỉ thấy snapshot lần publish gần nhất cho đến khi publish lại. Lượt làm test đang có giữ chính sách lúc bắt đầu.
- `AdminCourse.draft` và `published` chỉ là phần cấu trúc (chapters/lessons); không chứa nội dung bài hay đáp án.
- `pending_changes` = số khác biệt cấu trúc giữa nháp và bản xuất bản, cộng 1 nếu có sửa nội dung/câu hỏi/test kể từ lần publish (chưa xuất bản bao giờ: luôn 1). Sau publish thành công = 0. Dùng nó để hiện "N thay đổi chưa xuất bản"; backend không liệt kê chi tiết thay đổi nội dung.
- `unpublish` ẩn khoá (`status = hidden`), giữ snapshot.

## 7. Quy tắc sở hữu và nội dung được giữ lại

- Id chương/bài/câu hỏi/exercise là bất biến và thuộc đúng một khoá; không chuyển khoá được (409 `id_conflict`); `POST` với id đã tồn tại cũng 409 `id_conflict`.
- Một bài đã có tiến độ, câu hỏi, test hay exercise không đổi `kind` được (409 `record_in_use`).
- Câu hỏi/exercise đã nằm trong snapshot đã xuất bản hoặc đã có bài nộp không xoá được (409 `record_in_use`); hãy sửa nội dung hoặc ẩn bài.
- Bài/câu hỏi đã bị gỡ khỏi cấu trúc nháp trở thành lịch sử chỉ đọc: sửa → 409 `content_retained`.
- Khoá đã xuất bản hoặc đã có học viên không xoá được (409 `course_in_use`); dùng unpublish.

## 7b. Bảng mã lỗi

| HTTP | `code` | Khi nào |
|---|---|---|
| 401 | `unauthorized` | Không có/sai token |
| 403 | `forbidden` | Không phải admin |
| 404 | `not_found` | Id không tồn tại hoặc không phải UUID (với bảng nội dung) |
| 409 | `stale_draft` | `base_updated_at` cũ/null khi `PATCH /admin/courses/{id}` — tải lại rồi gộp |
| 409 | `id_conflict` | Id đã dùng; chuyển khoá; đổi `lesson_id` câu hỏi |
| 409 | `content_retained` | Sửa/xoá nội dung đã gỡ khỏi nháp |
| 409 | `record_in_use` | Xoá/đổi loại thứ đang được tham chiếu hoặc đã xuất bản |
| 409 | `slug_taken`, `course_in_use`, `not_published` | Slug trùng; xoá khoá đã dùng; unpublish khoá chưa xuất bản |
| 422 | `invalid_field` | Giá trị sai; `field` là tên trường (`options`, `correct_answer`, `pass_percent`, `content`, …) |
| 422 | `unknown_field` | Body có trường không thuộc danh sách cho phép của bảng |
| 422 | `invalid_course` | Publish không đạt (mục 5) |

## 8. Gợi ý dựng editor

1. Nạp: `GET /admin/courses/{id}` + `GET /admin/tables/lessons?filter[course_id]=…` + câu hỏi theo bài khi mở bài.
2. Mỗi thao tác lưu bảng xong: nạp lại `updated_at` của khoá trước khi lưu cấu trúc.
3. Dùng id UUID sinh ở client cho chương/bài; để backend sinh id cho câu hỏi (đọc từ phản hồi 201).
4. Trước khi bấm Publish, tự kiểm tra theo mục 3–5; khi nhận 422 `invalid_course`, dùng `field` để tới đúng bài.
5. Không bao giờ hiển thị `correct_answer`/`explanation` ở giao diện học viên; chúng chỉ có trong API admin.
