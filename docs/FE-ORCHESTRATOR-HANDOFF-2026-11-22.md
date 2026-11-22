# Handoff Frontend Orchestrator — 22/11/2026

## Điểm dừng và mục tiêu

Chủ dự án yêu cầu tạm dừng triển khai, đẩy phần đã hoàn tất và bàn giao cho người điều phối khác. Không có quyền mới cho tài nguyên trả phí. Báo cáo tiếng Việt, ngắn; giữ đúng Figma hiện có, không thiết kế lại.

Mục tiêu còn phải hoàn tất: public website dùng API/Supabase thật, không runtime demo; Admin ở `admin.dsuc.website`; kiểm tra thực tế desktop 1440 và mobile 390 rồi phát hành có kiểm soát. Code FE đã merge, **public production vẫn mock1**, chưa được coi hoàn thành sản phẩm.

Đọc trước: `AGENTS.md`, quyết định liên quan trong `docs/DECISIONS.md`, `docs/DESIGN.md`, mục mới nhất của `docs/STATUS-fe.md`, `docs/STATUS-be.md`, `contracts/openapi.yaml`, `docs/ENDPOINTS.md` và checkpoint BE mới nhất. Fetch GitHub trước mọi hành động; không lấy trạng thái trong tài liệu làm bằng chứng live.

## Code đã lên main

| PR | Nội dung | Commit merge |
| --- | --- | --- |
| #137 | Transport/bootstrap `/auth/session` rồi `/me`, reset tài khoản, loại provider test khỏi production, nullable system actor và course concurrency | `9df6c1e3ce47993025ec80a0ba412e5b2a6327c5` |
| #140 | Academy chỉ dùng API; lỗi khác rỗng; retry đúng URL; loại media/chứng chỉ/grader/demo Playground khỏi bản real | `1ec96dbae3315ad43e331fd2745be252ff480bc3` |
| #141 | Admin clean paths theo host, cross-domain links, 404 Figma desktop/mobile | `aea9011cdc1cd58fa9aee0f684d01cb94e9f4c55` |
| #148 | Bỏ bốn ban mặc định giả; loading/empty/error/retry; giữ ban đề nghị và chặn submit khi chưa xác minh | `7b6cefd1e8f7b614510f7887214fe2fcbf50ff8e` |

Main khi bàn giao: `7b6cefd`. Cây `apps/web`: `7f6fc717295f7d8619c1813e542671887bd9e99b`, trùng bản đã kiểm. Không cần viết lại hoặc cherry-pick các feature trên.

### Kiểm thử bản ghép cuối

- Frozen install, lint, typecheck: pass.
- Unit: **665 pass**; HTTP fixture: **12 pass**.
- Full accessibility: **62 pass, 2 skip có sẵn**, exit 0.
- API0 browser ở 1440/390: loading, empty, error, retry, approve trước/sau khi API ban trả về; 12 ảnh, không page error/overflow hoặc mutation nghiệp vụ trong capture này.
- Hai production build có public Privy App ID, mock1 và API0: pass.
- API0 artifact scan: transport/auth 694 files; Academy 567 JavaScript/39 traces; không thấy marker/fixture được kiểm hoặc media demo public. Cùng compiled build: 11 URL media cũ và POST mock grader đều 404.
- Web CI, commit hygiene và hai preview xanh tại HEAD cuối #148 `aa68db17eafdbfa7550bd5bee9e492309bc9b99c` trước squash.

Ảnh/report/provenance: `docs/qa/admin-real-data/`, `docs/qa/admin-domain-system-pages/`, `docs/qa/academy-real-data/`. Fixture/build pass không thay thế hosted E2E. Chỉ chạy lại khi code, môi trường hoặc failure mới yêu cầu.

## Trạng thái provider phải giữ đúng

Vercel team: `lilzahs-projects`, ID `team_9E6AAwzWXtFfvsZLYOqOdraL`.

| Môi trường | Project / deployment lúc đọc lại | Trạng thái |
| --- | --- | --- |
| Public FE | `dsuc-website`, `prj_LgHcLKcoRqvzXx4xqijRGFnMzdeQ`; `dpl_HkmTWrZtwPApQBGMd4qaW8NTaKic`, SHA `366ab00b89f8d2a951ecd773c505bbb673445eee` | Ba alias `dsuc.website`, `www.dsuc.website`, `dsuc-website.vercel.app` đều giữ pin này; mock1 |
| FE staging | `prj_PrhQRt0opE9pgX05OqcWpRbpDR42`; `dpl_2JHgYeJWprqiFxuSPEWG2BKk8nFh`, SHA `7b6cefd1e8f7b614510f7887214fe2fcbf50ff8e` | READY tại `dsuc-website-staging.vercel.app`; chưa có hosted E2E tại pin mới này |
| API pilot | `prj_icSND71qEnS2sZ010O3UwNLil3jM`; `dpl_5mWjNqvN3zJ9bJPiUvxDiwNKanrz`, SHA `a13962d49e6fca690fe9d7eae5cee6b79112e96a` | READY tại `dsuc-website-api-pilot.vercel.app`; CORS gần nhất chỉ staging |
| API canonical | `api.dsuc.website` → Render `srv-dbvjvnf40ujc73dvkov0` | DNS/TLS đã xác minh; chưa chuyển canonical sang Vercel; URL onrender giữ làm fallback |
| Database | Supabase `qhjlstvpybbkzfcojthg`, private schema `dsuc` | Database thật hiện hữu; không reset/seed demo; BE sở hữu migration/privilege |

### Hold production — quan trọng

- Đã tắt `autoAssignCustomDomains` của public FE và rollback alias về bản ổn định `366ab00` để code bỏ demo/routing mới không phát hành khi mock1/domain chưa sẵn sàng. Đây không phải Git revert. Nhiều production build mới có thể READY mà **chưa phục vụ public**.
- Biến `NEXT_PUBLIC_API_MOCK` của main project vẫn **1 trên production/preview/development**, ID `GUCiC46dtCiZ6BSX`. Chưa split/sửa biến này thành 0.
- Main `NEXT_PUBLIC_API_URL=https://api.dsuc.website`, ID `tzIy4JZZVprNFe8t`, production/preview. App ID public `cmu6mjv3n02cn0djsqaw1tgw6`.
- **Chưa tạo API0 production candidate; chưa gắn `admin.dsuc.website`; chưa assign admin alias hoặc promote.** Lượt cuối chỉ đọc metadata, chưa thực hiện các mutation này.
- Staging riêng: API_MOCK0 trên cả ba target. API_URL production-label của **project staging** là pilot Vercel, ID `fR2iofsLCQ7tRLCs`; preview/development giữ onrender, ID `EkOVInko2KoNYZQs`. Không nhầm production-label của staging với public production.
- Khi xong release phải explicit promote deployment production API0 đã kiểm và khôi phục auto-assignment phù hợp. Không bật lại tự động khi còn build mới chưa nghiệm thu. Nếu dừng tiếp, ghi rõ hold vẫn còn.

### Domain/Privy/chi phí

- Chủ dự án đã duyệt và đã thêm đúng `https://dsuc-website-staging.vercel.app`, `https://admin.dsuc.website` vào Privy; giữ năm origin cũ. Không thêm các www suggestion hoặc đổi protection switch.
- Main Vercel project đọc lại chưa có domain Admin. DNS parent trên Vercel; trước đó admin domain config không báo conflict. Phải kiểm lại trước add/TLS.
- Không duyệt Render compute 7 USD/tháng, không tạo keepalive/monitor/cron. Render Free từng cold start 43,492 giây, vượt FE timeout15 giây. Pilot quan sát health đầu khoảng1,13 giây, không phải cam kết cold-start.
- Vercel/Supabase vẫn Free/Hobby hiện hữu. Không tạo dịch vụ trả phí, credential hoặc tài khoản mới.

## Những luồng thật đã chứng minh

Tài khoản Google do chủ dự án chỉ định đã được BE xác minh bằng SDK và cấp Admin đúng policy: active member/president, số thành viên1, đúng một system bootstrap audit. **Không bootstrap/cấp lại, không hardcode email trong FE.** Chủ dự án chọn handle `doandanh_zah`, không yêu cầu hỗ trợ dấu gạch ngang nữa.

| Bằng chứng | Pin và phạm vi |
| --- | --- |
| Google login, bootstrap, Profile, Admin users | Baseline staging `8c03167`, sau bootstrap reload có quyền Chủ nhiệm và đọc1/1 user |
| Lưu tên/handle thật, reload Profile/Member detail/Members | FE `f9fc82b`, `dpl_AowkmnSwPkUFczavWyMdtnDAsTJh`; BE xác nhận database thật |
| Lưu qua pilot Vercel và restore đúng tên cuối | FE `1ec96db`/`dpl_EHyqFyVWTfrSQsfiGtb5DkSbV8tv`, API `366ab00`/`dpl_CcM59TmJz8vntCNaNCzyy7NS4V82`; hai alias giữ pin trước/sau. Form lưu thay đổi khoảng trắng rồi restore đúng tên; edit và reload phản ánh dữ liệu; Admin users đọc đúng owner |
| Đọc có token sau header fix | FE `a13962d`/`dpl_6jYx1dZ7YKWAK5vj5swnBjvJv1Ts`, API `a13962d`/`dpl_5mWjNqvN3zJ9bJPiUvxDiwNKanrz`; full reload Admin vẫn đúng quyền và user1/1; hai alias giữ pin |

BE SELECT readonly xác nhận exact tên/handle, active member/president, number1; `updated_at=2026-11-21T20:21:15.434Z`. Chỉnh tên/handle bình thường hiện không tạo update audit; không tuyên bố audit coverage đạt. Không xuất bearer, cookie, storage state hoặc làm giao dịch ví. Native UI không thu trực tiếp Network/access-log status cho từng request; không biến UI pass thành số HTTP status đã capture.

Một tab Members cũ từng xám/trống sau reload/hard reload; HTTP cùng URL trả200/markup loading, tab mới và Profile/Admin reload sau đó bình thường. Chưa xác định nguyên nhân; cần kiểm lại foreground/tab ngủ trong lượt QA cuối. Không tự gán lỗi cho API hoặc sửa code theo giả thuyết.

## Việc phải tiếp tục, theo thứ tự

1. Fetch main, đọc status BE/Issue149/146 và verify provider pin/env/hold. Backend có thể tiếp tục độc lập; lần tạm dừng này không xác nhận đã dừng các phiên BE.
2. BE đóng P0 shared admission/rate budget khi API scale nhiều instance. Issue149 đã chọn Postgres hiện hữu, không tiếp tục kéo dài WAF research. Theo handoff cuối: app target37/37, SQL/security/concurrency đang kiểm; chưa hosted apply. Backup146 đã có local drill base bốn migration, chưa suy ra đã bao gồm migration shared counter mới. BE sở hữu toàn bộ `apps/api`, `contracts`, migration và API DNS.
3. Có thể chuẩn bị Admin-only candidate với API canonical Render hiện có trong lúc chờ: split main API_MOCK để production0 nhưng preview/dev giữ1, build đúng main đã kiểm với App ID, giữ auto-assignment tắt. Gắn Admin vào cùng MAIN project rồi assign riêng admin alias vào candidate; public ba alias vẫn bản ổn định. Không transfer domain qua project khác hoặc promote public sớm.
4. Verify TLS/Privy/Admin login + read, 1440/390, sạch đường dẫn; `/admin/*` public redirect đúng; root/deep link/reload/query/hash, profile/home/row-menu recovery và 404. Đọc API ban thật rỗng không còn bốn ban giả. Không đổi role để test hoặc tạo khoá học demo.
5. BE đóng P0/CORS exact public+admin/domain/TLS, chuẩn bị rollback, rồi mới cutover đúng API DNS record nếu chọn Vercel. Candidate dùng canonical URL thì không cần đổi origin trong code, nhưng phải repin/retest sau DNS cutover.
6. Chạy lượt acceptance cuối trên bản ghép được pin, promote đúng production API0 candidate, verify public và Admin rồi khôi phục auto-assignment có kiểm soát. Cập nhật STATUS/handoff với SHA/deployment/env và phần chưa kiểm chứng. Không báo toàn bộ sản phẩm hoàn thành chỉ từ fixture.

## Scope và phần còn thiếu

- Không đổi Figma, token hay bố cục. Figma file duy nhất `22qHF6vq8Wjn9BSruAQZKe`; 404 desktop `77:78`, mobile `77:121`.
- Không sửa Backend/contracts/legacy. Không push main, không tạo merge commit; draft PR, exact-head checks rồi squash khi có quyền. Tác giả commit là chủ dự án theo AGENTS; không thêm trailer công cụ.
- Projects CRUD thật, nhiều bản ghi/cursor, logout/account switch/expired/locked thật, nội dung học và grading/certificate thật chưa được nghiệm thu đầy đủ. Academy hiện rỗng đúng database, không seed lesson demo.
- Audit UI vẫn “Sắp có”; parser nullable đã sửa nhưng màn chưa xây. Playground production đóng vì chưa có worker/program/test được duyệt; không ví Privy cho Playground và không trả đáp án/hidden tests cho học viên.
- Ví mainnet do user tự ký; không dùng giao dịch thật làm test tự động. Social/song ngữ và các scope hoãn khác giữ nguyên quyết định.

## Phiên/worktree đã có — không mở trùng

Các đường dẫn dưới đây tương đối workspace điều phối; giữ WIP, không reset local main cũ hoặc xoá cache của owner khác.

| Phiên | Thread ID (host local) | Worktree / branch | Tình trạng |
| --- | --- | --- | --- |
| API FE | `01a1f3a7-d896-7fa0-af4b-bf069b2b3168` | `work/fe-real-api-cutover`, `fe/admin-real-data` | #148 đã merge; source/evidence giữ nguyên, không còn server riêng |
| UI/domain | `01a1f3a7-daa7-7e41-8666-c353b58169d1` | `work/fe-admin-domain-system-pages`, branch cùng tên | #141 đã merge |
| Academy | `01a1f3a7-dd55-7b42-852c-fda19c6e60ae` | `work/fe-academy-real-data`, branch cùng tên | #140 đã merge |
| Backend điều phối | `01a1f4ef-b60d-7d11-956a-b9543cce457c` | Workspace Backend riêng | Issue149/146; chỉ liên hệ khi có checkpoint, blocker hoặc hành động cần phối hợp |
| Handoff hiện tại | — | `work/fe-real-api-release-integration`, `fe/real-api-release-integration` | Chỉ STATUS và handoff; draft PR, không feature mới |

Chủ dự án yêu cầu tránh gửi tin tuỳ tiện sang phiên Backend để tiết kiệm context. Dùng status/PR/compact snapshot trước; không dump toàn bộ lịch sử. Chỉ dùng native browser khi cần account thật, giữ tab của chủ dự án, không gửi mật khẩu/OTP. Nếu có thao tác đồng thời, dừng phần browser và phối hợp availability.

Chi tiết cục bộ chưa đưa lên repo: `outputs/REAL-API-RELEASE-2026-11-20/CHECKPOINT.md`, `outputs/admin-real-data/final-combined/command-status.json` và logs. Không có process frontend dev/start/build còn chạy tại thời điểm kiểm tra bàn giao. Ổ đĩa còn ít chỗ: chỉ dọn cache build riêng đã dừng, không xoá source, report, process hoặc lock của người khác. Mutex dùng chung `work/fe-full-check.lock`; xác minh owner trước khi lấy.
