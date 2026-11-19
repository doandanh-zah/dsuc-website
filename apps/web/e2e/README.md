# HTTP smoke test

Chạy `pnpm --filter web test:api` với Node 22. Cấu hình khởi động hai server chỉ bind `127.0.0.1`:

- `3410`: API fixture HTTP trong `api-server.mjs`, kiểm tra fixture bằng schema contract khi khởi động.
- `3411`: Next dev, `NEXT_PUBLIC_API_MOCK=0`, trỏ `NEXT_PUBLIC_API_URL` vào API trên.

Openapi hiện chưa có `example`/`examples`. `fixtures/learner.json` là dữ liệu giả đủ trường theo schema, không phải dữ liệu production. Test kiểm tra đăng nhập qua nút hiện có, bootstrap `POST /auth/session`, Bearer token, HOME/Profile/Members/Academy/bài/test và verify công khai; có lỗi 401/403/409/422. Không dùng `page.route` để thay phản hồi API. Server cố ý trì hoãn bootstrap 50 ms và trả 409 cho request bảo vệ đến trước bootstrap; test kiểm tra không có request nào đến sớm.

`NEXT_PUBLIC_E2E_AUTH=1` chỉ chọn provider giả khi `NODE_ENV=development`, mock nội bộ tắt và API URL là HTTP loopback. Cờ bị bỏ qua trong production hoặc khi trỏ API từ xa. Token test chỉ nằm trong sessionStorage của phiên test; không gọi Privy, không tạo tài khoản, không gắn ví. Khi server trả 401 hai lần, provider giả xoá token và ngăn tự đăng nhập lại qua `?login=1` trong cùng test. Mỗi test dùng browser context mới.

API fixture nhận đúng token mẫu, ghi nhận đường dẫn/phương thức và boolean xác nhận Bearer để test kiểm tra. Route điều khiển `/__test/*` chỉ nằm trong server test này, không có trong ứng dụng web. Kết quả bài test là fixture cố định để kiểm tra luồng nộp/hiển thị, không chứng minh thuật toán chấm, giới hạn thời gian/lượt thi, transaction DB hay phân quyền production.

Hai cấu hình Playwright không chạy đồng thời trên cùng worktree: chúng dùng chung `.next`. `DSUC_TEST_NO_CACHE=1` chỉ tắt cache Turbopack trên đĩa trong các server test; dev bình thường giữ mặc định.

Cần kiểm tra tiếp với API thật: CORS cho domain production/preview; HTTPS/DNS; token Privy thật, refresh/revoke và tài khoản bị khoá; bootstrap user lần đầu; dữ liệu/phân trang thực tế; quy tắc chấm/khóa bài và deadline; endpoint xác minh chứng chỉ công khai. Contract mới đã bổ sung endpoint này và `Error.field`; việc triển khai trên API production chưa được xác nhận. Web hiện ánh xạ một số code sang ô hồ sơ, mã không nhận biết hiển thị ở lỗi chung của form.

## Phiên đăng nhập và thao tác học viên

`pnpm --filter web test` chạy thêm `test/session-provider.test.tsx` trong DOM jsdom. Test mount provider thật, thay SDK đăng nhập và ví bằng fixture; kiểm tra bootstrap, cập nhật callback lúc chuyển trang, đổi tài khoản, đăng xuất, Strict Mode và thử lại sau lỗi. Dev login không đi qua bridge SDK nên các bài Playwright mock trước đây không bắt được việc cleanup làm mất auth. jsdom chỉ là dependency kiểm thử, không được nạp vào ứng dụng.

`pnpm --filter web test:a11y` bao gồm `learner-flows.spec.ts` trên 1440/390: bấm từ HOME tới Academy (mobile qua Menu sau hero), mở khoá và bài, đánh dấu đã học rồi reload; Members tìm kiếm và mở hồ sơ; Profile lưu thay đổi, thêm/sửa/xoá dự án. Có ảnh trong output của từng test. Đây là thao tác với API mock trên local, không thay thế xác minh OAuth và API production.
