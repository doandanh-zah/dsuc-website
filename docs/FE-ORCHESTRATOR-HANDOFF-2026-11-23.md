# Handoff Frontend Orchestrator · 23/11/2026

Bàn giao cho người điều phối Frontend tiếp theo. Bản này thay `docs/FE-ORCHESTRATOR-HANDOFF-2026-11-22.md` về trạng thái hiện tại; bản cũ giữ làm lịch sử. Luôn fetch GitHub và đọc lại provider trước khi hành động: tài liệu không phải bằng chứng live.

## 1. Vai trò và cách làm việc

- Bạn là orchestrator Frontend: không tự viết code ứng dụng; giao việc cho worker (mỗi việc một phiên, một branch `fe/<việc>`), review, rebase, merge, kiểm tra production, báo cáo chủ dự án.
- Phạm vi: `apps/web/`, `legacy/`, `docs/DESIGN.md`, `docs/STATUS-fe.md`, Vercel project frontend. **Không sửa** `apps/api/`, `contracts/`, `supabase/`, `docs/ENDPOINTS.md`, `docs/STATUS-be.md`. Việc Backend: mở issue có tái hiện + đề xuất sửa, chủ dự án chuyển cho orchestrator Backend.
- Figma trước, code sau: file `22qHF6vq8Wjn9BSruAQZKe` (page Components `1:3`, Public `1:4`, Member `1:5`, Academy `1:6`, Admin `1:7`, System `1:8`). Bảng route ↔ node trong `docs/DESIGN.md`. Chủ dự án đã uỷ quyền orchestrator tự duyệt thiết kế khi bám style và component có sẵn; vẫn gửi ảnh cho chủ dự án xem.
- Báo cáo cho chủ dự án: tiếng Việt, ngắn, tập trung tiến độ, **luôn kèm bảng** `Phần | Giao diện | Chạy thật | Ghi chú` với các dòng: Landing/đăng nhập, HOME/Profile, Dự án, Members, Ví, Academy, Playground, /verify, Admin (các màn), Admin soạn nội dung bài, Agent soạn bài (MCP), Song ngữ/403/social; cộng ước lượng % (dùng được thật / giao diện).
- Gặp câu hỏi khi chủ dự án vắng: chọn phương án an toàn được đề xuất, ghi lại, báo sau.

## 2. Quy tắc bắt buộc (AGENTS.md)

- Không để dấu vết công cụ AI trong commit, tác giả, PR title, branch, code, docs (`claude`, `codex`, `anthropic`, `openai`, `co-authored-by`, `generated with`, emoji robot). Kể cả tên client mẫu trong mock: dùng tên trung tính.
- Tác giả commit: `git -c user.name="doandanh-zah" -c user.email="253045264+doandanh-zah@users.noreply.github.com" -c commit.gpgsign=false commit -m "..."`.
- Không push/force-push `main`; không merge commit. Cập nhật branch bằng rebase + `--force-with-lease` trên branch của mình. Nếu môi trường chặn force-push của worker: worker push sang branch mới và mở PR thay thế (đóng PR cũ).
- Không commit secret; không tạo tài khoản/điền secret thay chủ dự án trừ khi được yêu cầu rõ.
- GitHub GraphQL bị chặn trong môi trường: tạo PR bằng `gh api repos/doandanh-zah/dsuc-website/pulls -f ...`, ready bằng `POST /pulls/{n}/ccr/ready_for_review`, merge bằng `PUT /pulls/{n}/merge -f merge_method=rebase -f sha=<head đúng>`.

## 3. Quy trình review một PR worker

1. Lấy branch, `git rebase origin/main` (xung đột docs ở cuối `DESIGN.md`/`STATUS-fe.md` thường giữ cả hai phần).
2. `pnpm install --frozen-lockfile && pnpm lint && pnpm typecheck && pnpm --filter web test` (hiện 864 test) và khi đổi UI thì `pnpm --filter web test:a11y`.
3. Build **hai lần, luôn có Privy App ID** (thiếu App ID sẽ bỏ sót lỗi prerender):
   - `NEXT_PUBLIC_PRIVY_APP_ID=cmu6mjv3n02cn0djsqaw1tgw6 NEXT_PUBLIC_API_MOCK=1 pnpm --filter web build`
   - `NEXT_PUBLIC_PRIVY_APP_ID=cmu6mjv3n02cn0djsqaw1tgw6 NEXT_PUBLIC_API_MOCK=0 NEXT_PUBLIC_API_URL=https://api.dsuc.website pnpm --filter web build`
4. Xem ảnh 1440/390 trong `docs/qa/<branch>/`, so với Figma. Kiểm an toàn: không render HTML thô, đáp án/test ẩn/`solution_files` chỉ ở Admin, Playground chỉ devnet, chuyển hướng OAuth chỉ tới URL Backend trả.
5. Push bản rebase (force-with-lease), chờ CI `web` + `commit-hygiene` xanh, ready, rebase-merge đúng head SHA.
6. Merge vào `main` **tự lên production** (auto-assign đang bật): chờ khoảng 1–3 phút rồi kiểm `dsuc.website`, `admin.dsuc.website` và route vừa đổi.

Chạy thử cục bộ bằng mock: `cd apps/web && rm -rf .next && NEXT_PUBLIC_API_MOCK=1 NEXT_PUBLIC_DEV_LOGIN=1 pnpm exec next dev` (dev login chỉ chạy với `next dev`). Admin mock: `localStorage.setItem('dsuc.mockMe', JSON.stringify({role:'member',position:'president',display_name:'Trần Minh Khoa',handle:'minhkhoa',department:'technical'}))`.

## 4. Production hiện tại

| Thứ | Giá trị |
|---|---|
| Vercel team | `team_9E6AAwzWXtFfvsZLYOqOdraL` (`lilzahs-projects`) |
| Project web | `dsuc-website`, `prj_LgHcLKcoRqvzXx4xqijRGFnMzdeQ`, root `apps/web`, Node 22, **auto-assign custom domains: bật** |
| Domain | `dsuc.website` (public), `www` 308 về apex, `admin.dsuc.website` (Admin, cùng deployment), `dsuc-website.vercel.app` |
| API | `https://api.dsuc.website` trên Vercel project Backend `prj_icSND71qEnS2sZ010O3UwNLil3jM` (Backend sở hữu; Render chỉ là đường lui). MCP: `https://api.dsuc.website/mcp` |
| Database | Supabase `qhjlstvpybbkzfcojthg` (Backend sở hữu, không đụng) |
| Rollback FE | Vercel → gán lại alias về deployment trước (Instant Rollback), rồi tắt auto-assign nếu cần giữ |

Biến môi trường project web (giá trị thật chỉ ở Vercel):
- `NEXT_PUBLIC_API_MOCK`: production `0`, preview/development `1`.
- `NEXT_PUBLIC_API_URL`: `https://api.dsuc.website`.
- `NEXT_PUBLIC_PRIVY_APP_ID`: `cmu6mjv3n02cn0djsqaw1tgw6` (công khai).
- `SOLANA_RPC_URL`: secret, chỉ server, cho `/api/wallet/rpc` (đọc số dư/lịch sử).
- `NEXT_PUBLIC_SOLANA_RPC_URL`: RPC Helius cho SDK ký/gửi giao dịch trên trình duyệt; key đã giới hạn domain `dsuc.website`, `admin.dsuc.website`.
- `IMGBB_API_KEY`: secret, chỉ server, cho `/api/upload`.
- Liên kết ngoài: `NEXT_PUBLIC_APPLY_FORM_URL`, `NEXT_PUBLIC_LUMA_URL`, `NEXT_PUBLIC_EARN_URL`.

## 5. Đã xong và đang chạy production

| Phần | Trạng thái | PR chính |
|---|---|---|
| Landing, đăng nhập Privy (Google/X/GitHub/ví), HOME, Profile, sửa hồ sơ | Chạy thật, chủ dự án đã thử | #7, #16, #19, #131 |
| Members, hồ sơ công khai | Chạy thật (ít thành viên) | #22, #65 |
| Ví nhúng: số dư/lịch sử qua proxy server, Nạp, Rút SOL/USDC do user tự ký | Số dư đã thử thật; rút chưa thử | #25, #130, #163 |
| Academy học viên: khoá, bài video/đọc/slide, câu hỏi, test, chứng chỉ | Học thật được (khoá do agent tạo) | #26–#28, #140 |
| Playground (devnet, ví playground riêng) | Xem đề sau khi duyệt; nộp bài chờ grader Backend | #29, #168 |
| `/verify/<mã>` | Có, chưa thử với chứng chỉ thật | #38, #40 |
| Admin: nội dung trang chủ, duyệt role, người dùng & ban, dữ liệu CRUD, huy hiệu (trao/thu hồi/lịch sử), khoá học, audit log | Có; đọc đã kiểm, nhiều thao tác ghi chưa thử thật | #9, #34, #39, #41–#46, #154 |
| Admin soạn nội dung bài (Đọc/Video/Slide, câu hỏi Một đáp án/Điền/Bài code, sao chép câu, chính sách test, Cấu hình Playground, xáo/rút câu, lời giải mẫu) | Có; agent đã soạn và xuất bản thật | #164, #165, #168, #173 |
| Admin Duyệt bài code (President/VP) | Có | #181 |
| Agent soạn khoá qua MCP: trang `admin.dsuc.website/oauth/consent`, Admin `/agents`, chip agent trong Audit log | Chạy thật, đã kết nối từ agent | #174 (Backend #169, #177) |
| Chờ API khởi động lạnh, trang 404, SEO/a11y/hiệu năng | Có | #157, #141, #30–#32 |

## 6. Việc còn lại (theo thứ tự đề xuất)

1. **Phí SOL cho ví mới** (chờ chủ dự án quyết): ví nhúng mới không có SOL nên không rút được USDC. Đề xuất: bật tính năng trả phí thay (gas sponsorship) của Privy nếu tài khoản có, rồi sửa màn Rút hiển thị "Phí: DSUC trả". Phương án khác cần Backend làm fee payer và sửa quy tắc "server không gửi giao dịch thay user" trong AGENTS.md.
2. **Nghiệm thu thật** cùng chủ dự án (cần tài khoản thật): thêm/sửa/xoá Dự án trong Profile; rút 0,001 SOL; học xong một khoá có chứng chỉ rồi mở `/verify`; thao tác ghi Admin (số liệu/đối tác trang chủ, tạo và trao huy hiệu, duyệt role); duyệt một bài code. Lỗi nào thì giao worker sửa.
3. **Chờ Backend rồi bật ở FE** (mục "Cần Backend" trong `docs/STATUS-fe.md`): người tạo/agent và `updated_at` trong `ExerciseApprovalItem`; kiểu câu chọn nhiều đáp án (giai đoạn 2 của #162); grader Playground (khi có thì kiểm luồng nộp bài, hiện kết quả chấm).
4. **Theo dõi:** lỗi tab Members cũ hiện trống sau reload (chưa tái hiện được, ghi trong handoff 22/11).
5. **Để sau, chỉ làm khi chủ dự án yêu cầu:** song ngữ VI/EN; trang 403 (chưa có Figma); `social.dsuc.website` (đã có thiết kế D2, build sau).
6. **Dọn dẹp do chủ dự án quyết:** tên app trong dashboard Privy vẫn là "DSUC.FUN"; các frame soạn bài nháp cũ trong Figma (liệt kê trong `docs/DESIGN.md`) xoá hay đưa vào Archive.

## 7. Bẫy đã gặp

- Build không có Privy App ID đi nhánh code khác và bỏ sót lỗi prerender (`usePathname` ngoài `Suspense` từng suýt hỏng production).
- Route động trên Admin/Academy dùng rewrite sang trang tĩnh (`next.config.ts`, `proxy.ts`); làm route mới theo đúng mẫu đó.
- Mint USDC mainnet đúng: `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`.
- RPC công khai `api.mainnet-beta.solana.com` trả 403 cho request từ trình duyệt; đọc ví luôn qua `/api/wallet/rpc`.
- Backend không cho đổi/gỡ `public_config.question_id` của exercise đã gắn (409 `id_conflict`); xoá câu code thì xoá exercise trước.
- Merge vào `main` là phát hành ngay: chỉ merge khi đủ kiểm tra ở mục 3.

## 8. Phiên worker

Các phiên worker trước (F13–F16, D3) đã xong việc. Mở phiên mới cho việc mới thay vì đánh thức phiên cũ, trừ khi việc nối tiếp đúng phạm vi phiên đó.
