# Backend integration checkpoint — 2026-11-20

## Nền đã xác minh

Main `1ce57c3`; 50/77 reviewed operations sau Academy #94 và Admin #98; generic mutations chưa hoàn chỉnh không được tính. #82/#83/#85/#87/#88/#89/#91/#93 đã merge, API/hygiene đúng head đạt trước merge. #88 CI 52/52 không skip. #93 dùng database UUID riêng cho Members, giữ Unicode locale trên PostgreSQL 17; không bỏ qua assertion hoặc gộp fixture với public tests.

Supabase ref mới `qhjlstvpybbkzfcojthg`, Singapore PG17.12, Free, ACTIVE_HEALTHY. CLI canonical migration versions `20261119175551`, `20261119182755`, `20261119184021` đã apply. #96 merge tại6eac909, hosted history/lint đạt; runtime login riêng verify TLS, DML/audit rollback và denied DDL/audit update/history3/3. Connector security/health0finding, performance36INFOunusedindex. Private `dsuc`, 24 bảng RLS, Data API không expose; Node PostgreSQL/TLS/hostname đã xác minh. CLI advisor quyền đọc thiếu được ghi rõ; connector advisor không WARN/ERROR. Không lưu credential trong tài liệu.

## Phiên thực thi thực tế

- DB-01: #96 đã merge/apply, 65/65 CI; session đã bàn giao. Root giữ sole migration ownership cho tác vụ sau.
- BE-04: #94 đã merge, CI80/80 và root15/15 domain test đạt; session đã bàn giao. Published snapshot là nguồn learner; attempt policy pinned; không expose correct answers.
- BE-05: #98 đã merge, CI77/77 và root12/12 domain test đạt; session đã bàn giao. 3 generic mutations giới hạn content và chưa tính hoàn chỉnh.
- BE-06 / be/admin-badges / #54, BE-07 / be/admin-courses / #55, BE-08 / be/playground-grader / #56 đang thực thi trong worktree riêng; chưa có PR tại checkpoint.
- Orchestrator: branch `be/integration-checkpoint`, cập nhật inventory/status, review, CI, staging và phối hợp FE. CORE-01/DB-01/BE-01/BE-02/BE-03/BE-04/BE-05/QA-01 đã bàn giao; không báo là đang chạy.

## Staging và kiểm thử thật

API: `https://dsuc-website-api-staging.onrender.com`, service `srv-dbvjvnf40ujc73dvkov0`, Free Singapore trong `gimmeidea-test`, auto deploy tắt. LIVE đã xác minh `dep-dbvjvnn40ujc73dvkqhg` tại SHA `180ef4f4d022414e670b86851c1d6474cfd2d451`. Deploy `dep-dbvk96740ujc73e0gli0` tại `e287db5` đã LIVE và HTTP/CORS đạt. Runtime credential deploy `dep-dbvkbue1egvs73ai57p0` / `6eac909` đã LIVE; HTTPS4public200 và runtime database sessions xác minh. Academy/Admin deploy `dep-dbvkep0n74is739rsut0` / `1ce57c3` đã LIVE, HTTP public/CORS và missing-bearer guards đạt; positive auth NOT RUN.

FE: `https://dsuc-website-staging.vercel.app`, project riêng `prj_PrhQRt0opE9pgX05OqcWpRbpDR42`, active `dpl_Doa382z4Q8dLQrQxXfzK4mHbFqjF` READY SHA180ef4f. Có latest build canceled không thay active alias. FE/API SHA báo riêng. Production project và mock flag giữ nguyên.

Harness health/CORS desktop+mobile từng 5/5 đạt build180; lần mới trên e287db5 là 4/5, mobile guard outside_staging_target trước send, đã giao FE điều tra; HTTP health/stats/partners/departments 200, origin lạ403, `/me` thiếu bearer401. Chưa có login Privy/token thật hoặc operator storageState: auth/learner/admin acceptance NOT RUN. Không tạo session giả để báo đạt. Inventory --check không thực thi runtime; baseline --probe cần domain fixtures riêng trước khi dùng làm gate tính năng.

FE session “Bàn giao frontend dsuc.website” đã xác nhận phối hợp hai chiều theo quyền chủ dự án. Session ID `01a1f239-ce64-7771-bc34-e4c6c4d9970b`; latest compact wait cursor `d26f05ea-ebce-4869-8fa2-59c12d38bc22:1`. FE đang kiểm health/CORS/public reads, không thay BE/contracts.

Main kết hợp local fresh UTF8 PostgreSQL đạt 92/92, 0 skip, build đạt. P0 #77 đã đóng; staging #68 vẫn mở. Vercel previews bị giới hạn build của provider, không tự nâng gói.

## Bước kế tiếp

1. Poll deployment mới, verify public/CORS/missing-token rồi gửi FE exact deployed SHA/ID.
2. Review #94 và runtime-role PR với real PostgreSQL suite; merge đúng head, CLI apply forward migration; tạo runtime login ngoài Git, chuyển riêng staging và kiểm kết nối/TLS/quyền.
3. Review BE-05 audit/transaction/RBAC trước mở BE-06 badges và BE-07 publishing theo owned files. Không cho worker chỉnh schema riêng.
4. Hoàn thiện me/learning, my badges, generic adapters, trusted Playground, real Privy and FE integration; cập nhật inventory theo implementation đã review, giữ production mock gate.

Blocker cần external input: chưa có dedicated real Privy test session, program devnet/bộ test Playground chính thức, production approvals. Các blocker này không chặn việc triển khai/review module độc lập. Không có tiến trình bảo đảm chạy nền vô hạn; tiếp tục bằng checkpoint và các session thực tế.
