# STATUS — Backend

Cập nhật 2026-11-20 (Asia/Ho_Chi_Minh). **Backend chưa đạt nghiệm thu 100%.** Handler đã review, kiểm thử PostgreSQL và flow staging thật là các mức bằng chứng riêng.

## Mốc hiện tại

- GitHub main trước PR tài liệu này: `7be6c9ed7b94d808f90354761c9a3021c7746248` (FE #126); API source mới nhất `f021c62e179f5eb461deee6ca6090eb68092ab00` (#124/#125).
- **75/77 operations có implementation được review**: health/auth 2, Profile/Projects 6, Members 3, public 3, Academy 14, Admin users/departments/content/audit/read-schema 22, Badges 10, Courses/Tracks 12, generic mutations 3. [Inventory](BE-OPERATION-COVERAGE.md) không chứng minh live success. Hai operation Playground vẫn PARTIAL.
- #116 đã tích hợp 11 generic resources và badge hooks cùng transaction: domain validators/audit, course projection/stale guard, exact award/revoke row; không xóa lịch sử award. #111 merge proof/cache/transport nhưng chưa có actual trusted worker/program/tests hoặc devnet E2E.
- #117 merge ingress/body/deadline/rate/concurrency hardening. #121 shutdown25s phù hợp Free staging; có thể ngắt submission30s khi restart. #124 sửa first-admin bootstrap có membership lock/audit/hooks; chưa cấp quyền hosted. #125 chặn bộ chạy test tiêu chuẩn dùng database ngoài loopback trước discovery.
- Fresh combined API source f021c62: **191/191 tests PASS, 0 skip**, build PASS, PostgreSQL15 UTF8 loopback tạm với canonical CLI migrations. CI PostgreSQL17 đúng head trước merge: #116: 143/143, #111: 146/146, #117: 174/174, #121: 176/176, #124: 186/186, #125: 181/181. Số khác nhau do base từng branch, không cộng các lượt test.

## Database

Supabase mới `dsuc-website` / `qhjlstvpybbkzfcojthg`, org `vercel_icfg_J2eRYgij5xrnJZx4KBsyLOwU`, Singapore, PostgreSQL17.12, Free báo giá0USD/tháng, đã ACTIVE_HEALTHY. Old dsuc-lab absent; thezah không đổi. P0 #77 đã đóng.

Official CLI3.2.0 đã link/push không tương tác, hosted history khớp, SQL lint không lỗi. Bốn migrations đã apply:

1. `20261119175551_initial_private_schema`
2. `20261119182755_freeze_attempt_policy`
3. `20261119184021_restrict_api_runtime_role`
4. `20261119190817_distinguish_system_audit_actors`

Private schema dsuc:23 bảng nghiệp vụ+guard, toàn bộ RLS, không expose Data API. anon/authenticated/service_role không app grants/runtime membership. Runtime login riêng quyền tối thiểu đã kiểm client TLS/hostname, transaction DML/audit rollback; deny DDL/audit UPDATE/migration history3/3. System audit null actor hợp lệ, null human actor bị từ chối, không lưu fixture giả. CLI advisor thiếu quyền đọc riêng sau successful migration; connector fallback security/health0 finding, performance36 INFO unused-index. Không reset hosted hoặc sửa applied history. Chỉ orchestrator sở hữu migration.

## Staging thực tế

| Thành phần | Pin đã xác minh |
|---|---|
| [API Render](https://dsuc-website-api-staging.onrender.com) | LIVE `dep-dbvlb1g8v5cc73b1b5s0` / `d2358e3bff0fd66c6edfd0e4839003a00a3500fb` |
| [FE Vercel](https://dsuc-website-staging.vercel.app) | READY `dpl_9aztxMYALXHWb4Wr4yFa6Hoo41vZ` / `5c65e689e75195c5b6d84960533db0c7dbe94274` |

Render service srv-dbvjvnf40ujc73dvkov0, workspace gimmeidea-test, Free Singapore, autoDeploy off, healthCheck /health. FE project staging riêng prj_PrhQRt0opE9pgX05OqcWpRbpDR42, mock=0 chỉ ở staging; production không đổi.

FE #126 ghi fresh **21/21 PASS** đúng cặp này, alias kiểm trước/sau: health/CORS/OPTIONS/public/app-config/landing1440+390. Ba public lists đều[], không Authorization/business writes. Backend độc lập đạt16 HTTPS public/denied/validation checks; không cộng với21 FE. Bốn public operations được kiểm trực tiếp live; không nhận75 positive live successes. #124/#125 chỉ operator/test code, không đổi HTTP modules; deployment API vẫn ghim d235. Pin180/1ce và kết quả cũ là lịch sử.

## Sessions và ownership

Tất cả coding workers đã bàn giao; không có worker được ghi nhận đang thực thi tại checkpoint. Không cam kết chạy nền vô hạn.

| Session | Branch / issue / PR chính | Kết quả |
|---|---|---|
| CORE-01 | be/router-review / #73 / #82 | Merge; PR72 đóng chưa merge |
| DB-01 | be/supabase-db / #77 / #83,#91,#96,#106 | Four migrations applied/security verified |
| BE-01 | be/profile-projects / #51 / #88 | Merge |
| BE-02 | be/member-directory / #51 / #89,#93; be/test-target-guard / #123/#125 | Merge |
| BE-03 | be/public-content / #51 / #87 | Merge |
| BE-04 | be/academy / #52 / #94,#113 | Merge |
| BE-05 | be/admin-users-audit / #53/#98; be/domain-integration/#116; be/bootstrap-policy / #122/#124 | Merge |
| BE-06 | be/admin-badges / #54 / #109 | Merge |
| BE-07 | be/admin-courses / #55 / #101 | Merge |
| BE-08 | be/playground-grader / #56 / #102,#108,#111 | Merge foundation/handlers; actual grader PARTIAL |
| QA-01 | be/staging-qa / #68/#80,#85; be/api-hardening/#100/#117; #121 | Merge |

Chủ dự án cho phép phối hợp chat “Bàn giao frontend dsuc.website”. FE sở hữu apps/web, STATUS-fe, DESIGN; Backend không sửa thay paused F6/F11 owner. Audit parser cần giữ required nullable actor/system label; generic course PATCH cần luôn gửi base_updated_at kể cả không đổi.

## Blocker và tiếp tục

- Privy app credential readonly official SDK lookup200 đúng app; chưa phải JWT/OAuth thật. Wallet iframe CSP thiếu exact staging origin; Dashboard chưa có authorized admin session. Cần operator thêm origin/kiểm callbacks và dedicated test session, không dùng personal state/giả JWT/hạ protection.
- Chỉ chạy [first-admin bootstrap](BOOTSTRAP-FIRST-ADMIN.md) sau khi chủ dự án duyệt existing active Privy DID. Chưa có DID/chưa hosted grant. Sau đó nghiệm thu FE→API→PostgreSQL, auth/refresh/revocation, RBAC/persistence/Academy/Admin. #51/#53/#54/#55/#68 giữ mở cho nghiệm thu.
- Playground cần approved actual deployed devnet program + official tests/manifest + isolated worker. Render Sandbox có phí lớn hơn0; chưa provision, cần approval chi phí trước. Không thực thi untrusted code trong API.
- Production DNS/TLS, backup/restore, rollback và authenticated E2E còn chờ. Không chuyển production mock=0.

Checkpoint tiếp tục và báo giá: [BE-STAGING-ACCEPTANCE-2026-11-20.md](BE-STAGING-ACCEPTANCE-2026-11-20.md). Các checkpoint #97/#114 giữ nguyên như bằng chứng lịch sử.

## Real-data cutover tiếp tục

Chủ dự án yêu cầu phối hợp FE để dùng dữ liệu thật, bỏ demo và cấp Admin cho tài khoản Google đã chỉ định. PR #133 đã merge kiểm kê chỉ đọc: 23 bảng nghiệp vụ rỗng tại snapshot, không seed/xoá/reset. Target Google đã được Privy server xác minh riêng; chưa có API user row nên chưa chạy bootstrap, chờ real `/auth/session` từ browser.

CORS đã cập nhật giữ staging và thêm exact `https://dsuc.website`, `https://admin.dsuc.website`, bằng connector merge-only. Deployment mới **LIVE `dep-dc07n8mtlv9c739d05rg` / `4fb7930c5244db54af15bfb49c11b40933023387`**; ba preflight204 khớp origin, origin lạ403 và onrender health200. Không gán smoke21 cũ cho deployment mới. `api.dsuc.website` còn DNS về Vercel/TLS reset, chưa được công bố hoạt động. Giữ Free, không sửa production mock hoặc frontend environment.

Chi tiết readiness/cost/rollback: [BE-API-DOMAIN-READINESS-2026-11-20.md](BE-API-DOMAIN-READINESS-2026-11-20.md), issue #134. Worker DB đã bàn giao PR133; worker domain bị gián đoạn trước khi viết report, orchestrator hoàn thiện từ bằng chứng chỉ đọc. FE giữ browser và source/domain/env frontend; Backend giữ API/Supabase/bootstrap. Không có schema change trong đợt này.

## API domain và Free-only checkpoint 2026-11-21

Render đã gắn `api.dsuc.website` trong quota miễn phí, trạng thái Verified / Certificate Issued. Backend chỉ thêm api CNAME TTL60 tới service onrender đã xác minh; authoritative và Google/Cloudflare DNS đạt. Mười kiểm tra canonical host qua địa chỉ Render mới đạt với strict TLS; resolver mặc định trên máy còn trả địa chỉ Vercel cũ, nên không coi normal-host/browser cutover đã đạt. Không sửa DNS zone khác hoặc tắt onrender fallback.

Chủ dự án không duyệt $7 always-on; giữ Free và nghiên cứu Vercel Functions/Fluid cho API Node22, chưa chuyển hosting/DNS. Privy origins đang được FE xác nhận và chuẩn bị login thật; bootstrap vẫn chờ existing API user. Chi tiết và rollback: [BE-REAL-API-CUTOVER-2026-11-21.md](BE-REAL-API-CUTOVER-2026-11-21.md).

Kiểm tra tiếp theo: normal DNS đã trả địa chỉ Render và canonical HTTPS health200, lượt cold request mất43.492s. Bộ10 kiểm tra strict TLS/public/CORS/401 bằng normal DNS đạt; không thay thế auth/persistence. Transaction pooler6543 đã kiểm chỉ đọc với runtime role: TLS/private search_path, noCREATE và transaction advisory lock giữa hai clients đạt;0 persistent writes, chưa đổi runtime environment.

Sau real staging login, Backend đã reverify đúng Google target và existing active Community row, xác nhận0admin trước grant, rồi chạy first-admin CLI thành công. Post-check: member/president, member_number dương, đúng1system bootstrap audit; không placeholder/import hoặc email authorization rule. FE đang reload để kiểm Admin HTTP bằng token thật; chưa nhận nghiệm thu browser Admin. Không chạy lại bootstrap.

FE đã reload phiên Google thật trên staging8c03167: Profile thành viên, menu/Admin shell đúng quyền và users list1/1 là owner Member/PRESIDENT, reload giữ role. Browser Admin/users read và membership persistence đạt; Audit route còn placeholder, không nhận Audit UI hoặc toàn bộ CRUD/E2E đã đạt.
