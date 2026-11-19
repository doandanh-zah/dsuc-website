# Smoke Frontend với API staging

Ngày đối chiếu hiện hành: 20/11/2026. Source kiểm tra `befcba4`; API staging do điều phối xác nhận đang ở `1ce57c3`, FE ở `180ef4f`. Điều phối báo API đã deploy 50/77 operations, gồm Academy/Admin; lượt smoke này chỉ kiểm health/public3 và không xác nhận các operation có session. Đã có URL staging thật và chạy các GET public; chưa có account/session riêng, nên **B2+, B3 đầy đủ và B4 chưa nghiệm thu**. Các checkpoint 19/11 bên dưới là lịch sử, không thay cho kết quả runtime mới.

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

Hai browser viewport 1440×900 và 390×844 mở `/robots.txt` thật của FE, yêu cầu 200 `text/plain` và đúng origin, rồi fetch health với JSON `Content-Type`, buộc trình duyệt thực hiện preflight. Text document không khởi động SDK của landing; bộ này chỉ xác nhận health/CORS, còn landing và các request SDK phải báo riêng. Không dùng route fulfil hoặc document giả. Nếu entry thiếu/sai content type thì test thất bại. OPTIONS `/auth/session` được kiểm riêng với `Origin`, `Access-Control-Request-Method: POST`, `Access-Control-Request-Headers: authorization,content-type`; không gắn token giả. Browser health và OPTIONS vẫn chưa chứng minh Bearer bootstrap: phần này được kiểm riêng ở mode `auth` với session thật. FE trả CSP/CORS lỗi thì phải sửa staging trước khi nghiệm thu; không tắt bảo vệ TLS hoặc web security để làm test xanh.

## B2 Auth độc lập: không cần fixture B3/B4

Sau khi B2 được merge và deploy lên staging, mode `auth` chỉ yêu cầu HTTPS FE/API đã xác nhận, mock0 trong build staging, một tài khoản test có sẵn với storageState hợp lệ và user ID Backend bàn giao. Không đọc hoặc yêu cầu certificate, handle, ban, course, lesson hay test ID; không chờ nội dung HOME/Profile thành công. FE vẫn giữ cờ mock toàn cục; đây là cấu hình kiểm thử staging, không phải bật riêng Auth trên production.

```bash
export DSUC_STAGING_CONFIRM=staging
export DSUC_STAGING_API_URL=https://api.staging.example.invalid
export DSUC_STAGING_FE_URL=https://web.staging.example.invalid
export NEXT_PUBLIC_API_MOCK=0
export DSUC_STAGING_MODE=auth
export DSUC_STAGING_TEST_ACCOUNT=dedicated
export DSUC_STAGING_USER_ID=backend-provided-user-id
export DSUC_STAGING_STORAGE_STATE=.env.staging-auth/operator.json
pnpm --filter web exec node e2e/staging/login.mjs
pnpm --filter web test:staging
```

Người vận hành tự đăng nhập tài khoản test đã provision trong browser riêng. Helper mở `/profile` để SDK khởi động và chờ bootstrap thật trả 200 đúng account, với `isAdmin` nhất quán role/position; không bắt HOME hoặc các API B3 thành công mới lưu session. Không lấy token riêng ra khỏi storageState, không tạo account hoặc gắn ví. Thay domain `.invalid` và user ID minh hoạ bằng thông tin Issue #68 bàn giao.

Auth suite gồm B1 health riêng, preflight/browser CORS, cùng test `B2-auth-1440` và `B2-auth-390`: SDK phục hồi session → app gửi `POST /auth/session` bằng Bearer thật, không có body danh tính → response 200 đúng `AuthSession`, user ID và CORS origin → kiểm `isAdmin = role member AND position president/vice_president/corelead` → reload document → cùng account, role, position và admin flag. Không sửa role hoặc gọi admin CRUD. Bootstrap là ghi duy nhất được cho phép; các mutation khác vẫn bị chặn.

Các GET B3/B4 do UI hiện tại tự gửi sau bootstrap có thể trả 404 khi handler chưa có. Auth suite không kiểm status/schema hoặc DOM của những feature này và không thay phản hồi bằng fixture. Attachment `B2-auth-scope` chỉ ghi PASS/FAIL/NOT RUN của bootstrap, reload, request policy; đếm status ngoài phạm vi B2 và số page error ngoài assertion, không ghi body, user ID hoặc token. Lỗi page chưa xác định nguồn được ghi riêng, không được diễn giải là UI hoạt động đúng. Mode learner/public tiếp tục kiểm các flow feature khi Backend bàn giao đủ.

| Kết quả B2 | Cách ghi nghiệm thu |
|---|---|
| PASS | Chỉ ghi các check thực chạy thành công: Bearer/schema/CORS/RBAC consistency và phục hồi account/role sau reload trên 1440/390. Health PASS vẫn là B1. |
| FAIL | Có staging/session nhưng auth trả sai HTTP/schema/user/RBAC/CORS, reload không phục hồi cùng account, hoặc request vi phạm chính sách ghi. Không quy lỗi B3/B4 404 thành lỗi B2. |
| NOT RUN | Thiếu URL/session/config thì exit 1 trước discovery. Logout/relogin, expired/revoked, account locked và ma trận admin guard vẫn ghi NOT RUN khi chưa có setup hợp lệ và kiểm chứng riêng. B3/B4 luôn ngoài phạm vi mode auth. |

Để hoàn tất gate B2, Backend/operator phải bàn giao thêm account/session hợp lệ cho từng case và ghi kết quả riêng: logout rồi đăng nhập lại cùng account; session thật hết hạn/được thu hồi → 401, refresh/logout đúng; account đã bị khoá bởi operator → 403 `account_locked`; role/position/admin guard theo ma trận. Không tự sửa file session để giả token hết hạn, gửi token giả tới staging, cấp quyền hoặc khoá user. Harness hiện không tự động chạy các case này; positive auth PASS không đồng nghĩa đã nghiệm thu toàn bộ B2. Database persistence và revision/migrations thực tế phải được đối chiếu với handoff deployment của Issue #68; không suy ra từ health.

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

Trong cửa sổ mới, đăng nhập bằng tài khoản test có sẵn và chờ bootstrap đúng account trả 200, rồi nhấn Enter trong terminal. Helper kiểm tra user ID và tính nhất quán quyền rồi lưu storageState gồm cookies/localStorage/IndexedDB bằng API chuẩn của browser. File phải ở thư mục `apps/web/.env.staging-auth/` đã được gitignore bởi quy tắc `.env.*`, quyền 0600; không được trỏ tới profile người dùng hoặc qua symlink. Thư mục session nằm ngoài output test để các lượt a11y hoặc smoke khác không dọn mất phiên. Chưa đăng nhập đúng tài khoản thì không lưu session. Không upload file state lên PR hoặc CI artifact; không in nội dung. Người vận hành tự xoá đúng file này sau khi kiểm thử.

```bash
pnpm --filter web test:staging
```

Learner chạy public suite và hai viewport với session đã lưu: Privy SDK khôi phục phiên → Bearer bootstrap → HOME, Profile, Members có bộ lọc ban và hồ sơ handle được cấp, Academy list/course/lesson/test intro. Dữ liệu đọc phải theo schema học viên hiện có. Tài khoản hết hạn, SDK không khôi phục được từ storageState hoặc bootstrap trả sai user đều là lỗi; đăng nhập thủ công lại trong browser test, không chuyển sang token giả. Chưa thực hiện đăng nhập thủ công thật trong đợt triển khai harness này.

`DSUC_STAGING_DEPARTMENT_KEY` là key opaque: giữ nguyên UTF-8, dấu cách đầu/cuối, dấu tiếng Việt và ký tự đặc biệt, không trim/chuẩn hoá hoặc ép regex slug. Harness encode khi tạo query `dept`, đồng thời kiểm tra query API khôi phục đúng key ban đầu; không thêm query parameter từ nội dung key. Biến rỗng vẫn bị từ chối.

Mặc định chỉ đọc/điều hướng, ngoài bootstrap bắt buộc. Bộ test không bấm lưu hồ sơ, hoàn thành bài, trả lời câu hỏi hoặc bắt đầu/nộp bài test. Lớp kiểm soát request chặn các mutation còn lại, mọi route admin, fixture control và mock API. Khi một request bị chặn, test thất bại, không thay phản hồi bằng fixture. Không chụp trace, video hoặc screenshot tự động khi lỗi; ảnh chỉ chụp ở checkpoint UI thành công, có thể chứa tên công khai của tài khoản test nên cần duyệt trước khi chia sẻ.

## Ranh giới request và allowlist đăng nhập

`request-boundary.cjs` là interceptor dùng chung cho smoke và manual login. Mỗi request nghiệp vụ phải khớp **origin và base path** của API staging đã xác nhận trước khi cho gửi; production, host/port khác, prefix tương tự và đường dẫn thoát base đều bị abort. Request có tên header Authorization ngoài API được chặn, ngoại trừ các route SDK xác định dưới đây. Chỉ kiểm tra tên header và metadata, không lấy giá trị token hoặc ghi URL/query/body vào lỗi. Auth/manual-login đang chờ sẽ FAIL ngay với lý do policy đã rút gọn; helper không lưu state sau vi phạm.

Trong browser context test, fetch tới đúng API base dùng `redirect: error`, giữ nguyên body/header/signal và phản hồi từ native fetch. Đây là hạn chế egress của harness; không sửa app client hoặc giả phản hồi API. API XHR/document chưa được hỗ trợ và bị chặn. Lý do: [tài liệu network của Playwright](https://playwright.dev/docs/network#redirects) xác nhận route handler chỉ chạy ở URL đầu của chuỗi redirect. Các request đọc API trực tiếp của runner vốn dùng `maxRedirects: 0`.

Allowlist được đối chiếu primary sources, không mở wildcard cho mọi endpoint cùng thương hiệu:

- SDK pin hiện có: `@privy-io/react-auth` 3.51.0, `@privy-io/js-sdk-core` 0.79.1 (`dist/cjs/index.js`: default base `https://auth.privy.io`, embedded iframe `/apps/<id>/embedded-wallets`) và `@privy-io/routes` 0.4.5 (`dist/cjs/index.js`: path/method của oauth init/authenticate, sessions, app config, user và MFA). Chỉ cho route/method đăng nhập, refresh, config, analytics và iframe đã liệt kê trong policy; không cho wallet RPC/sign hoặc CRUD tuỳ ý.
- [CSP chính thức của Privy](https://docs.privy.io/security/implementation-guide/content-security-policy) liệt kê `auth.privy.io` cho connect/frame và `challenges.cloudflare.com` cho script/frame. Policy giữ HTTPS origin chính xác; challenge chỉ dưới `/cdn-cgi/challenge-platform/`, không Authorization, POST chỉ từ chính challenge frame. Không mở relay/RPC ví vì không thuộc smoke này.
- [Cấu hình OAuth chính thức](https://docs.privy.io/basics/get-started/dashboard/configure-login-methods#configure-your-oauth-credentials) xác nhận callback `https://auth.privy.io/api/v1/oauth/callback`; policy chỉ cho GET/HEAD document không Authorization tại path này. Google/GitHub/X/Twitter chỉ được mở document hoặc dùng request từ chính provider frame, không được dùng ngoại lệ này cho FE-origin business request. Authorization trên provider self-frame vẫn bị chặn: chưa có bằng chứng primary cụ thể để phân biệt và cho phép thêm credential đó mà không mở rộng egress. Không giải mã token để phân loại.
- Guest landing của SDK pin 3.51.0 tự đọc `https://explorer-api.walletconnect.com/v3/wallets`: `dist/cjs/guards-Be3h1l16.js` tạo URL này và gọi native `fetch` lấy listings. Host cũng có trong [CSP chính thức của Privy](https://docs.privy.io/security/implementation-guide/content-security-policy). Ngoại lệ chỉ GET, resource type fetch, từ đúng FE frame, sau chặn Authorization. Không cho HEAD/OPTIONS/POST, document/XHR, host/port/path khác, ví RPC hoặc frame khác. Query không được ghi vào evidence. Đây là đọc catalog công khai, không xác nhận kết nối hoặc giao dịch ví.
- Response document thật `https://auth.privy.io/apps/<app-id>/embedded-wallets` trả CSP `report-uri` tới chính `https://csp-report.browser-intake-datadoghq.com/api/v2/logs`; đã đối chiếu target sau khi bỏ query. Browser gửi POST tới target này, resource type `other`, FE frame, không Authorization, content type `application/csp-report`. Ngoại lệ yêu cầu đúng tất cả điều kiện này; không cho fetch/XHR/beacon/document, `application/json`/`application/reports+json`, host/port/path/frame khác hoặc Authorization. Không đọc body report, không mở generic telemetry POST. Regression kiểm cả report được phân loại đúng lẫn POST thiếu/sai metadata đến trước và sau khi API hoàn tất.
- Cho gửi report không giải quyết lỗi CSP gốc: `frame-ancestors` của Privy iframe hiện cho production/localhost nhưng thiếu `https://dsuc-website-staging.vercel.app`. Iframe bị browser chặn; không bypass CSP, đổi Privy dashboard hay coi app-config 200 là wallet/OAuth readiness. Operator cần thêm đúng staging origin vào cấu hình Privy rồi nghiệm thu riêng với tài khoản dành riêng.
- Cần operator cấu hình [OAuth redirect URL chính xác](https://docs.privy.io/recipes/react/allowed-oauth-redirects) trong dashboard; harness không thay dashboard hoặc production. OAuth thật vẫn **chưa chạy**; endpoint SDK/provider phát sinh ngoài allowlist cần được đối chiếu và review trước khi thêm, không tự nới để làm test xanh.
- Video theo `videoEmbed` trong `apps/web/lib/academy/lesson.ts`: `https://www.youtube-nocookie.com/embed/<id>` (6–20 ký tự ASCII hợp lệ) và `https://player.vimeo.com/video/<digits>`, chỉ GET/HEAD document không Authorization. Không cho generic fetch/document tới provider. Chính sách này không chứng minh playback hoặc các subrequest của player đã được nghiệm thu.

Regression ở `origin-boundary.check.mjs` dùng Context/Route giả và renderer fetch giả trong VM, không có network, tài khoản, token thật hay token giả. Chúng kiểm tra abort-before-send cho production/wrong host/base, SDK exceptions, provider isolation, embed read-only và redirect mode. Không diễn giải kết quả này thành nghiệm thu Backend/CORS/OAuth thật.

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

Smoke cung cấp scope health, auth B2 độc lập, CORS, happy-path feature reads và verify states. Bảng error matrix, locked roles và token refresh/revoke là danh sách bàn giao/nghiệm thu tiếp theo, chưa được tự động hoá hoặc xác nhận bằng API thật trong harness này.

## Kiểm tra harness và báo cáo

```bash
node --test apps/web/e2e/staging/harness.check.mjs
node --test apps/web/e2e/staging/origin-boundary.check.mjs
pnpm --filter web test:staging --list
```

Node checks kiểm tra preconditions, ranh giới production/session, health shape và mutation policy bằng dữ liệu riêng trong bộ test; không khởi động server và không tích hợp Backend. `--list` chỉ discovery, không chứng minh staging chạy. Cấu hình staging bật marker nội bộ trước discovery; khi `test:a11y` hiện hữu tìm thấy file staging, file không đăng ký remote test và không yêu cầu URL/session. Đây không phải skip trong lượt `test:staging`: config staging luôn kiểm tra đủ env trước khi đăng ký test.

Báo cáo mỗi lần phải ghi scope, revision FE/API, viewport, checks thực chạy, số test thành công/thất bại/chưa chạy, đường dẫn ảnh và điều chưa kiểm chứng. Không trộn kết quả unit/a11y/local fixture với staging thật. Chỉ health xanh hoặc chỉ list thành công thì vẫn ghi **B2+ chưa nghiệm thu**.

Chỉ đề xuất chuyển production khỏi mock khi B2/B3/B4 đã có handler, checklist bàn giao đáp ứng, auth thật và các flow 1440/390 hoàn tất, error/privacy/lock/grade/retry được xác nhận riêng, không còn lỗi chặn và chủ dự án duyệt deployment. Tài liệu và smoke này không đổi env hoặc tự deploy.

## Kiểm chứng checkpoint ban đầu 19/11/2026

- Nền `bdcfd499`: frozen install đạt (bỏ lifecycle scripts để không đổi git config); `pnpm lint`, `pnpm typecheck` đạt.
- Unit hiện hữu: 348 đạt, 1 lỗi snapshot học viên cũ trên nền main. Snapshot thiếu phản hồi 403 bootstrap mới và mô tả cập nhật ở lesson/answer/submit; các schema thành công mà harness dùng không đổi. Chưa sửa snapshot vì thuộc phạm vi worker khác; lỗi này cần được xử lý trước khi merge.
- Tám Node harness checks đạt. Discovery staging liệt kê được 1 health hoặc 13 public/CORS tests; lệnh staging không có cấu hình trả exit 1 với `NOT RUN`, không gửi request từ xa.
- `test:a11y`: 62 đạt, 2 bài bàn phím mobile skip có sẵn. Đã xem ảnh Academy mock 1440/390 trong `apps/web/test-results/learner-flows-HOME-links-o-68c05--completion-survives-reload-{desktop,mobile}/academy.png`; ảnh local không phải bằng chứng staging.
- Build đạt với App ID được giao và `NEXT_PUBLIC_API_MOCK=1`. Chưa chạy OAuth/session thật, health từ xa, CORS staging, dữ liệu B2+ hoặc submit từ xa; **B2+ chưa nghiệm thu**.

Checkpoint trên là lịch sử của bản đầu PR #66, không phải full checks cho phần review sửa mode auth/key opaque. Tại checkpoint `8036b75`, đợt sửa còn chờ PR #64 merge và điều phối cấp lượt full checks. Những điều kiện chờ đó đã được giải quyết ở checkpoint hiện hành bên dưới.

Kiểm tra nhỏ tại checkpoint lịch sử `8036b75`: 11 Node harness checks đạt; lint và TypeScript chỉ trên các file staging đạt. Auth discovery liệt kê 7 test (1 B1, 4 CORS, 2 B2 bootstrap/reload) khi không có env fixture B3/B4; chỉ chạy `--list`, không mở browser hoặc gọi từ xa. Discovery a11y cũ vẫn 64 test trong 3 file. Lúc đó full checks chưa chạy lại; không dùng trạng thái lịch sử này thay cho kết quả hiện hành.

## Checkpoint lịch sử trên main `11721b6`

Sau khi #64, #65 và #63 merge, code tại `5a58fc9` đã rebase lên `11721b66263280e410a35b3509b5b7d6b5ab29cb`. Lượt full checks dùng atomic lock riêng và chạy tuần tự:

| Kiểm tra đã chạy | Kết quả |
|---|---|
| Frozen install | Đạt; bỏ lifecycle scripts để không đổi git config; không đổi lockfile/dependency |
| `pnpm lint` / `pnpm typecheck` | Đạt |
| `pnpm --filter web test` | 400/400 đạt; lỗi snapshot cũ đã được giải quyết trên main |
| `pnpm --filter web test:a11y` | 62 đạt, 2 bài bàn phím mobile skip có sẵn |
| `pnpm --filter web test:api` | 12/12 đạt bằng HTTP fixture loopback; không chứng minh Backend thật |
| Build với App ID được giao và `NEXT_PUBLIC_API_MOCK=1` | Đạt |
| Hai bộ Node harness standalone | 20/20 đạt: 11 cấu hình/auth/key opaque + 9 boundary; không network/token |
| Original repro sai production origin do điều phối cung cấp | 1/1 đạt sau rebase; Context/Route giả, không network/token |

Đã xem ảnh Academy mock 1440/390 và giữ bản sao local trong `apps/web/.env.staging-evidence/academy-1440.png`, `academy-390.png` ngoài output mà runner có thể dọn. Không dùng ảnh mock, native fetch stub/VM hoặc fixture HTTP để xác nhận staging/CORS/OAuth thật. `redirect: error` chỉ là bảo vệ trong browser context của harness; production không được đổi hoặc kiểm chứng bởi bước này.

**Tại checkpoint lịch sử này, B2+ chưa nghiệm thu:** chưa có URL/session staging hợp lệ để chạy health từ xa, real OAuth/Bearer/CORS, locked/expired/logout-relogin, media/CDN thật hoặc remote submit. Các hạn chế allowlist/provider đã ghi ở mục ranh giới request vẫn cần kiểm chứng khi operator bàn giao môi trường. PR giữ draft để review, không tự merge/deploy; không sửa `STATUS-fe.md` chung.


## Runtime staging 20/11/2026

Pin do điều phối deployment bàn giao: API `1ce57c35c7d34f08e4d32aea5a2517291dc940b7`, deployment `dep-dbvkep0n74is739rsut0`; FE `180ef4f`, alias `https://dsuc-website-staging.vercel.app`; API base `https://dsuc-website-api-staging.onrender.com`. HTTP không trả source SHA, nên không diễn giải các pin này thành giá trị tự đọc từ response. Source harness là `befcba4` cộng thay đổi của branch `fe/staging-runtime-smoke`.

| Scope đã chạy, 1440/390 | Kết quả và giới hạn |
|---|---|
| B1 health, browser CORS từ `/robots.txt`, auth OPTIONS | 15/15 đạt trong 3 lượt read-only; không gửi Bearer hoặc POST bootstrap |
| Browser GET `/health`, `/public/stats`, `/public/partners`, `/departments` từ text document thật | 2/2 test đạt; JSON/schema, CORS exact FE và response hoàn tất; public3 đều 200 mảng rỗng; không Authorization hoặc mutation |
| Public app-config GET của Privy từ cùng FE origin | 2/2 đạt, HTTP 200; chỉ endpoint/status. Không xác nhận OAuth origin, login, refresh hoặc session |
| Landing thật: public3 và DOM | 2/2 public-read test đạt; cả 1440/390 đọc được 3 endpoint đúng schema, 0 dòng, không Authorization/mutation tới DSUC; main/nút đăng nhập hiển thị, đã chụp ảnh. Chỉ xác nhận guest public reads/DOM; Privy iframe vẫn bị CSP chặn, chưa wallet/OAuth acceptance |
| Hai bộ Node standalone | 23/23 đạt; có catalog scope và CSP report được phân loại đúng/sai đến sớm/muộn; hoàn toàn không network/token |
| Auth bootstrap, logout/relogin, locked/expiry/revoked, Profile/Members có session, Academy và chứng chỉ | NOT RUN: chưa có tài khoản/session và fixtures dành riêng; không tự signup/seed hoặc tạo token |

Kết quả app-config `status=null` trong hai lượt chẩn đoán đầu là lỗi đoạn probe ngoài repo gọi native `Response.status()` như method; đã sửa đọc thuộc tính `status` rồi chạy lại 200 ở cả viewport. Không dùng lỗi probe này làm bằng chứng CORS/SDK bất ổn. Kết quả 5/5 ban đầu ở API `180ef4f`, các lượt API `e287db5`/`6eac909`, và 2/2 landing FAIL trước khi xác minh CSP report cũng giữ riêng; không thay cho lượt pin `1ce57c3` hiện hành. Lượt provenance trong thời gian redeploy chỉ dùng đối chiếu CSP của FE/Privy, không dùng xác nhận revision API.

Mảng rỗng chỉ chứng minh shape mảng và đường đọc/CORS; chưa kiểm hàng dữ liệu đầy đủ, privacy ví, phân trang hoặc quyền tài khoản. Không đổi cấu hình production, không deploy, không ghi dữ liệu và không nghiệm thu đầy đủ B3/B4. Full local checks được ghi riêng trong PR; fixture HTTP, mock build và a11y local không xác nhận Backend thật.


Privy readiness vẫn bị chặn độc lập với public reads: response iframe 200 có `frame-ancestors` gồm self, localhost:3000, các origin production DSUC và auth.privy.io; không có FE staging. Browser frame bị chặn và đã quan sát Privy analytics 403; không suy ra nguyên nhân của status analytics khi chưa kiểm riêng. Chưa thay dashboard hoặc nới origin. CSP report được cho phép là thông báo của browser tới target đã xác minh, không phải DSUC business mutation và không chứng minh iframe đã hoạt động.
