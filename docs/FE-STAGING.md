# Smoke Frontend với API staging

Ngày đối chiếu: 19/11/2026. B1 đã có handler `GET /health`; B2 Auth (#21), B3 Profile/Members và B4 Academy chưa có handler tại thời điểm này. Chưa được cung cấp URL staging hoặc session thật. **Chưa nghiệm thu B2+.** Có hợp đồng hoặc test fixture đạt không có nghĩa Backend đã triển khai.

`pnpm --filter web test:staging` dùng `apps/web/playwright.staging.config.ts`. Cấu hình không khởi động server, không nạp fixture HTTP và không tạo token. `test:api` giữ nguyên bộ kiểm tra HTTP loopback hiện hữu; kết quả của hai bộ phải báo riêng.

## Điều kiện trước khi chạy

- Chủ dự án cung cấp và xác nhận URL HTTPS của API staging, FE staging. Không dùng production; các hostname production đã biết, HTTP, loopback, IP literal, URL chứa credentials/query/fragment bị từ chối.
- FE staging đã build với `NEXT_PUBLIC_API_MOCK=0`, `NEXT_PUBLIC_API_URL` đúng API staging và Privy App ID đúng môi trường. Đặt env ở lệnh kiểm thử không thay được biến đã đóng vào build. Các test phải thấy phản hồi thật từ API đã khai báo; mock bật hoặc API URL khác sẽ làm test thất bại.
- Không bật `NEXT_PUBLIC_E2E_AUTH` hoặc `NEXT_PUBLIC_DEV_LOGIN`. Không đổi cấu hình production; production tiếp tục `NEXT_PUBLIC_API_MOCK=1` cho tới khi chủ dự án duyệt chuyển đổi.
- Dùng Node 22 và dependencies đã cài bằng frozen lockfile. Không chạy install/build/a11y đồng thời với session khác khi máy thiếu dung lượng.
- Không cung cấp token trên command line, không lấy token từ profile trình duyệt của người dùng. Không thêm bypass auth vào ứng dụng. Không tạo tài khoản, thao tác ví, đổi role, ban user hoặc mint trong smoke.

## B1: chỉ health, không kết luận B2+

Thay URL dưới đây bằng staging do chủ dự án bàn giao; domain `.invalid` chỉ minh hoạ, không phải môi trường đã deploy.

```bash
export DSUC_STAGING_CONFIRM=staging
export DSUC_STAGING_API_URL=https://api.staging.example.invalid
DSUC_STAGING_MODE=health pnpm --filter web test:staging
```

Test yêu cầu HTTP 200, JSON content type và body **chỉ** có `{"status":"ok","service":"dsuc-api"}`. Trường thừa như connection string, cấu hình hoặc secret đều làm thất bại; không in response body ra log.

Thiếu cấu hình bắt buộc làm lỗi ngay trước discovery, exit khác 0 với nhãn `NOT RUN`; không skip toàn bộ để tạo kết quả xanh. Health mode không cần session. Health đạt chỉ xác nhận B1 tại URL đã chạy; không xác nhận auth, dữ liệu học viên, CORS hay chấm bài.

Để kiểm tra thêm CORS khi đã có FE staging mock0:

```bash
export DSUC_STAGING_FE_URL=https://web.staging.example.invalid
export NEXT_PUBLIC_API_MOCK=0
DSUC_STAGING_MODE=health pnpm --filter web test:staging
```

Hai browser viewport 1440×900 và 390×844 mở FE origin rồi fetch health với JSON `Content-Type`, buộc trình duyệt thực hiện preflight. OPTIONS `/auth/session` được kiểm riêng với `Origin`, `Access-Control-Request-Method: POST`, `Access-Control-Request-Headers: authorization,content-type`; không gắn token giả. Browser health và OPTIONS vẫn chưa chứng minh Bearer bootstrap: phần này chỉ được xác nhận khi learner suite thực sự hoàn thành với session thật. FE trả CSP/CORS lỗi thì phải sửa staging trước khi nghiệm thu; không tắt bảo vệ TLS hoặc web security để làm test xanh.

## Public: landing và verify, không cần session

```bash
export DSUC_STAGING_MODE=public
export DSUC_STAGING_CERT_VALID=DSUC-ST-000001
export DSUC_STAGING_CERT_REVOKED=DSUC-ST-000002
export DSUC_STAGING_CERT_MISSING=DSUC-ST-000003
pnpm --filter web test:staging
```

Thay cả ba mã minh hoạ bằng fixtures Backend đã bàn giao: một mã hợp lệ, một mã đã thu hồi, một mã đúng định dạng được xác nhận không tồn tại. Không lấy course seed hoặc mã mock mặc định làm kỳ vọng. Bộ public gồm health/CORS, landing gọi stats/partners thật, verify valid/revoked/404 ở context trống không session. Verify phải gọi API từ trình duyệt, hiển thị đúng trạng thái và không bootstrap đăng nhập. Schema public certificate phải không tiết lộ email, địa chỉ ví hay user id. Ảnh public 1440/390 lưu trong output từng test.

## Learner: người vận hành đăng nhập hợp lệ

Backend phải chuẩn bị sẵn tài khoản staging dành kiểm thử, đã có user id và quyền học các fixture. Bootstrap `POST /auth/session` do FE thực hiện là ngoại lệ ghi cần thiết trong phạm vi này; không dùng bootstrap để tự tạo tài khoản mới. Session phải thuộc đúng user id khai báo. Người vận hành tự nhập OAuth trong browser riêng do helper mở; helper không đọc trình duyệt đang dùng, không điền mật khẩu, không đọc/in token và không truy cập ví.

Đặt các env public ở trên rồi khai báo dữ liệu Backend đã bàn giao:

```bash
export DSUC_STAGING_MODE=learner
export DSUC_STAGING_TEST_ACCOUNT=dedicated
export DSUC_STAGING_USER_ID=backend-provided-user-id
export DSUC_STAGING_MEMBER_HANDLE=backend_provided_handle
export DSUC_STAGING_DEPARTMENT_KEY=backend_provided_department
export DSUC_STAGING_COURSE_SLUG=backend-provided-course
export DSUC_STAGING_LESSON_ID=backend-provided-lesson
export DSUC_STAGING_TEST_ID=backend-provided-test
export DSUC_STAGING_STORAGE_STATE=.env.staging-auth/operator.json
pnpm --filter web exec node e2e/staging/login.mjs
```

Trong cửa sổ mới, đăng nhập bằng tài khoản test có sẵn và chờ HOME đã tải. Chỉ sau khi HOME xuất hiện, nhấn Enter trong terminal. Helper kiểm tra bootstrap trả đúng user id rồi lưu storageState gồm cookies/localStorage/IndexedDB bằng API chuẩn của browser. File phải ở thư mục `apps/web/.env.staging-auth/` đã được gitignore bởi quy tắc `.env.*`, quyền 0600; không được trỏ tới profile người dùng hoặc qua symlink. Thư mục session nằm ngoài output test để các lượt a11y hoặc smoke khác không dọn mất phiên. Chưa đăng nhập đúng tài khoản thì không lưu session. Không upload file state lên PR hoặc CI artifact; không in nội dung. Người vận hành tự xoá đúng file này sau khi kiểm thử.

```bash
pnpm --filter web test:staging
```

Learner chạy public suite và hai viewport với session đã lưu: Privy SDK khôi phục phiên → Bearer bootstrap → HOME, Profile, Members có bộ lọc ban và hồ sơ handle được cấp, Academy list/course/lesson/test intro. Dữ liệu đọc phải theo schema học viên hiện có. Tài khoản hết hạn, SDK không khôi phục được từ storageState hoặc bootstrap trả sai user đều là lỗi; đăng nhập thủ công lại trong browser test, không chuyển sang token giả. Chưa thực hiện đăng nhập thủ công thật trong đợt triển khai harness này.

Mặc định chỉ đọc/điều hướng, ngoài bootstrap bắt buộc. Bộ test không bấm lưu hồ sơ, hoàn thành bài, trả lời câu hỏi hoặc bắt đầu/nộp bài test. Lớp kiểm soát request chặn các mutation còn lại, mọi route admin, fixture control và mock API. Khi một request bị chặn, test thất bại, không thay phản hồi bằng fixture. Không chụp trace, video hoặc screenshot tự động khi lỗi; ảnh chỉ chụp ở checkpoint UI thành công, có thể chứa tên công khai của tài khoản test nên cần duyệt trước khi chia sẻ.

## Submit: chỉ bật khi được xác nhận riêng

Không chạy scope này trong quá trình chuẩn bị harness. Backend và chủ dự án phải xác nhận đây là staging, tài khoản test dành riêng và cho phép tiêu thụ một lượt thi. Cấp một **test không phải cuối khoá**, chưa đạt, không có attempt đang mở, có câu hỏi, điểm đạt > 0 và còn lượt; `course_slug` phải cùng khoá fixture. Test ID phải khác bài dùng cho navigation. Không dùng scope này để cấp chứng chỉ hoặc thử mint.

```bash
export DSUC_STAGING_MODE=submit
export DSUC_STAGING_ALLOW_SUBMIT=consume-disposable-attempt
export DSUC_STAGING_SUBMIT_TEST_ID=backend-provided-disposable-test
pnpm --filter web test:staging
```

Chỉ project desktop chạy mutation, một worker, không retry. Luồng bắt đầu bài disposable, không chọn đáp án, xác nhận nộp rỗng, kiểm tra `TestResult` và trạng thái Chưa đạt. Chỉ cho phép POST tạo attempt của ID đã cấp và POST nộp đúng attempt vừa tạo; không cho phép autosave/PATCH, thao tác bài khác hay mutation admin. Lượt đã tiêu thụ không được hoàn tác tự động. Không dùng `--repeat-each`, retry hoặc tự rerun scope submit; nếu lỗi sau khi bắt đầu, Backend phải kiểm tra trạng thái trước khi người vận hành cho phép lượt mới. Chấm điểm đúng, deadline, retry, transaction và thu hồi chứng chỉ cần bộ nghiệm thu Backend riêng.

## Checklist Backend bàn giao

| Nhóm | Cần bàn giao và kiểm chứng |
|---|---|
| Địa chỉ | FE/API staging HTTPS, DNS/TLS hợp lệ, revision đang deploy và API base path; xác nhận tách production |
| CORS | Origins FE staging/preview chính xác, OPTIONS không yêu cầu login, allow `Authorization`, `Content-Type`, GET/POST/PATCH theo contract; không phản chiếu origin tuỳ ý |
| Privy | App ID đúng môi trường, allowed origins, callback OAuth; token thật có aud/iss/expiry hợp lệ, refresh/revoke và account switch; không gửi secret cho FE |
| Tài khoản | User id dành kiểm thử đã provision, community/member/mentor/admin riêng và account locked; không dùng tài khoản cá nhân; role/position do server giữ |
| Members | Department key có thật; handle member/mentor, query/cursor/empty page; privacy ví theo show_wallet |
| Academy | Slug khoá published, quyền học; lesson ID đọc được và lesson locked riêng; test intro, cooldown/retry/exhausted/expired, bài disposable không final nếu cho submit |
| Chứng chỉ | Mã valid/revoked/missing; expected holder/course/status; chỉ trường public; certificate.enabled=false; không gửi email/ví/user id |
| Error matrix | 401 missing/expired/revoked (refresh một lần rồi logout); 403 account_locked/members_only/lesson_locked; 404; 409 stale/attempt state và handle_taken; 422 field validation; 429 cooldown/rate-limit; 5xx/timeout. Mỗi tình huống có fixture/account và kỳ vọng cụ thể |
| Ghi dữ liệu | Xác nhận cho từng mutation, tài khoản và ID disposable, điều kiện dọn dữ liệu do Backend thực hiện; không chạy role/ban/mint trong FE smoke |

Smoke hiện thực thi health, CORS, happy-path reads và verify states; bảng error matrix, locked roles và token refresh/revoke là danh sách bàn giao/nghiệm thu tiếp theo, chưa được tự động hoá hoặc xác nhận bằng API thật trong harness này.

## Kiểm tra harness và báo cáo

```bash
node --test apps/web/e2e/staging/harness.check.mjs
pnpm --filter web test:staging --list
```

Node checks kiểm tra preconditions, ranh giới production/session, health shape và mutation policy bằng dữ liệu riêng trong bộ test; không khởi động server và không tích hợp Backend. `--list` chỉ discovery, không chứng minh staging chạy. Cấu hình staging bật marker nội bộ trước discovery; khi `test:a11y` hiện hữu tìm thấy file staging, file không đăng ký remote test và không yêu cầu URL/session. Đây không phải skip trong lượt `test:staging`: config staging luôn kiểm tra đủ env trước khi đăng ký test.

Báo cáo mỗi lần phải ghi scope, revision FE/API, viewport, checks thực chạy, số test thành công/thất bại/chưa chạy, đường dẫn ảnh và điều chưa kiểm chứng. Không trộn kết quả unit/a11y/local fixture với staging thật. Chỉ health xanh hoặc chỉ list thành công thì vẫn ghi **B2+ chưa nghiệm thu**.

Chỉ đề xuất chuyển production khỏi mock khi B2/B3/B4 đã có handler, checklist bàn giao đáp ứng, auth thật và các flow 1440/390 hoàn tất, error/privacy/lock/grade/retry được xác nhận riêng, không còn lỗi chặn và chủ dự án duyệt deployment. Tài liệu và smoke này không đổi env hoặc tự deploy.

## Kiểm chứng đợt chuẩn bị 19/11/2026

- Nền `bdcfd499`: frozen install đạt (bỏ lifecycle scripts để không đổi git config); `pnpm lint`, `pnpm typecheck` đạt.
- Unit hiện hữu: 348 đạt, 1 lỗi snapshot học viên cũ trên nền main. Snapshot thiếu phản hồi 403 bootstrap mới và mô tả cập nhật ở lesson/answer/submit; các schema thành công mà harness dùng không đổi. Chưa sửa snapshot vì thuộc phạm vi worker khác; lỗi này cần được xử lý trước khi merge.
- Tám Node harness checks đạt. Discovery staging liệt kê được 1 health hoặc 13 public/CORS tests; lệnh staging không có cấu hình trả exit 1 với `NOT RUN`, không gửi request từ xa.
- `test:a11y`: 62 đạt, 2 bài bàn phím mobile skip có sẵn. Đã xem ảnh Academy mock 1440/390 trong `apps/web/test-results/learner-flows-HOME-links-o-68c05--completion-survives-reload-{desktop,mobile}/academy.png`; ảnh local không phải bằng chứng staging.
- Build đạt với App ID được giao và `NEXT_PUBLIC_API_MOCK=1`. Chưa chạy OAuth/session thật, health từ xa, CORS staging, dữ liệu B2+ hoặc submit từ xa; **B2+ chưa nghiệm thu**.
