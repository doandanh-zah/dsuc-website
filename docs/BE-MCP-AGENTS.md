# Backend: MCP server từ xa cho agent soạn và xuất bản khoá học (issue #166)

Agent (Claude, Codex…) soạn **và xuất bản** khoá học Academy qua một MCP server từ xa, thêm bằng URL. Server nằm trong chính API (`apps/api`), dùng lại đúng các service/adapter của API Admin nên validation, khoá bản ghi và audit giống hệt soạn tay. Hợp đồng: `contracts/openapi.yaml` (tag `Agents`), bảng route: `docs/ENDPOINTS.md`.

## 1. Thêm server vào claude.ai (hoặc client MCP bất kỳ)

1. Vào Settings → Connectors → *Add custom connector*, nhập URL: `https://api.dsuc.website/mcp`.
2. Client tự đọc metadata, tự đăng ký (dynamic client registration) và mở trình duyệt tới `admin.dsuc.website/oauth/consent`.
3. Một **admin** (role `member` và position `president`/`vice_president`/`corelead`) đăng nhập Privy rồi bấm *Cho phép*. Người không phải admin không cấp được quyền.
4. Client nhận token và gọi các tool theo scope được duyệt:
   - `academy:write`: 22 tool soạn + xuất bản Academy (tương thích ngược với các grant cũ).
   - `admin:write`: toàn bộ 65 tool — mọi năng lực Admin trong DSUC Website (Academy đầy đủ kể cả xoá/sắp xếp track & khoá học, duyệt/thu hồi code exercise khi grantor là President/VP, quản lý & tạo sẵn user theo email, duyệt role request, ban, huy hiệu & trao/thu hồi, nội dung trang chủ `site_stats`/`partners`, CRUD bảng allowlist, audit log, quản lý kết nối agent).

Cấu hình (biến môi trường, có mặc định an toàn): `API_PUBLIC_URL` (mặc định `https://api.dsuc.website`, là issuer và gốc của `resource`), `ADMIN_APP_URL` (mặc định `https://admin.dsuc.website`, trang consent), `AGENT_DEFAULT_SCOPE` (mặc định `academy:write`, đổi sang `admin:write` sau khi FE cập nhật trang consent cho `admin:write`). Chỉ chấp nhận origin https (http chỉ cho loopback). Không cần secret ký mới.

## 2. Luồng OAuth 2.1 (theo đặc tả auth của MCP)

1. `POST /mcp` không token → **401** với `WWW-Authenticate: Bearer resource_metadata="https://api.dsuc.website/.well-known/oauth-protected-resource"`.
2. `GET /.well-known/oauth-protected-resource` (cũng ở hậu tố `/mcp`) → `resource=https://api.dsuc.website/mcp`, `authorization_servers=["https://api.dsuc.website"]`. `GET /.well-known/oauth-authorization-server` mô tả các endpoint dưới đây.
3. `POST /oauth/register` (RFC 7591): chỉ public client (`token_endpoint_auth_method=none`), `client_name` bắt buộc ≤ 100 ký tự, 1–5 `redirect_uris` (https, hoặc http tới `localhost`/`127.0.0.1`/`[::1]`, không fragment, ≤ 2000 ký tự). Trả `client_id`.
4. `GET /oauth/authorize?response_type=code&client_id&redirect_uri&code_challenge&code_challenge_method=S256&state[&scope=academy:write|admin:write][&resource=https://api.dsuc.website/mcp]`. PKCE S256 và `state` bắt buộc (1–4096 ký tự, vì ChatGPT gửi `state` dài; quá 4096 ký tự hoặc không phải văn bản hợp lệ → **400 JSON**, không redirect); `scope` chấp nhận `academy:write`, `admin:write` hoặc tổ hợp cách nhau bằng dấu cách (có chứa `admin:write` sẽ chuẩn hoá thành `admin:write`, không gửi thì dùng `AGENT_DEFAULT_SCOPE`); `resource` nếu có phải bằng MCP resource. Hợp lệ → lưu *pending request* sống 10 phút rồi **302** tới `https://admin.dsuc.website/oauth/consent?request=<id>`. `client_id` lạ hoặc `redirect_uri` chưa đăng ký → **400 JSON**, không bao giờ redirect. Các lỗi khác (thiếu PKCE, sai scope/resource…) redirect về `redirect_uri` đã đăng ký kèm `error`, `state` (luôn echo khi hợp lệ), `iss` (không kèm `error_description`, để không phản chiếu chữ tuỳ ý lên URI do client ẩn danh khai).
5. Trang consent (Frontend) gọi hợp đồng ở mục 3. Approve → trình duyệt đi tới `redirect_to` (có `code`, `state`, `iss`).
6. `POST /oauth/token` (form-urlencoded): `grant_type=authorization_code` với `code, redirect_uri, client_id, code_verifier`; hoặc `grant_type=refresh_token` với `refresh_token, client_id`. Trả `access_token` (1 giờ), `refresh_token` (30 ngày, **xoay vòng** mỗi lần dùng), `scope`. Mỗi grant có hạn **tuyệt đối 90 ngày** kể từ lúc admin đồng ý; sau đó refresh và access đều bị từ chối, agent phải xin consent lại.
   - Code dùng một lần, sống 5 phút, gắn `redirect_uri` + PKCE. Dùng lại code, hoặc sai `code_verifier` → `invalid_grant` và **thu hồi grant**.
   - Dùng lại refresh token đã xoay (reuse) → `invalid_grant` và thu hồi toàn bộ grant (mọi token vô hiệu).
   - Refresh token gắn với client; client khác dùng → `invalid_grant`.
7. `POST /oauth/revoke` (RFC 7009, form `token, client_id`): thu hồi cả grant, luôn 200 (kể cả token lạ), có audit khi thật sự thu hồi.

Token là chuỗi ngẫu nhiên ≥ 32 byte (base64url); DB chỉ lưu SHA-256 (cả request id, code, access, refresh).

## 3. Hợp đồng chuyển giao cho trang consent (Frontend, `admin.dsuc.website/oauth/consent`)

Trang nhận `?request=<id>` (id mờ, 43 ký tự `[A-Za-z0-9_-]`). Mọi lời gọi dùng `Authorization: Bearer <Privy token>` của người đang đăng nhập (cơ chế auth hiện có). Nếu chưa đăng nhập, yêu cầu đăng nhập Privy rồi quay lại cùng URL.

1. **`GET /oauth/requests/{id}`** → 200
   ```json
   { "client": { "id": "…", "name": "Claude" }, "redirect_origin": "https://claude.ai", "redirect_origin_known": true,
     "scope": "academy:write", "resource": "https://api.dsuc.website/mcp", "expires_at": "2026-11-22T12:10:00.000Z" }
   ```
   - 403 `forbidden`: người dùng không phải admin → hiển thị "Chỉ Ban điều hành mới cấp được quyền này".
   - 404 `not_found`: id sai, hết hạn (10 phút) hoặc đã được quyết định → hiển thị "Yêu cầu đã hết hạn, hãy thử kết nối lại từ ứng dụng".
2. **Màn hình cần hiển thị (theo `request.scope`)**:
   - Khi `scope = "academy:write"`: *"Cho phép **{client.name}** soạn và xuất bản khoá học Academy"*, nêu rõ agent **không** truy cập thành viên, vai trò, huy hiệu hay dữ liệu khác.
   - Khi `scope = "admin:write"`: hiển thị rõ cảnh báo **toàn quyền DSUC Admin** — agent sẽ hành động **với danh nghĩa và quyền hiện tại của bạn** trên toàn bộ hệ thống (người dùng, tạo sẵn thành viên theo email, duyệt role, ban, huy hiệu & trao/thu hồi, nội dung trang chủ, dữ liệu CRUD, khoá học & duyệt bài code nếu bạn là President/VP, audit log, quản lý kết nối agent); **chỉ không** chạm ví cá nhân hay tài sản on-chain của bạn.
   - Trong mọi scope: mọi thao tác ghi vào Audit log kèm tên agent; có thể thu hồi ở Admin → Kết nối agent; `redirect_origin` là nơi trình duyệt sẽ quay về. Tên client do client tự khai nên phải render dạng **văn bản thuần** (escape), không phải HTML.
3. **Chống lừa consent (bắt buộc)**: đăng ký client là ẩn danh, nên ai cũng có thể tạo client tên "Claude" với `redirect_uri` của họ rồi gửi link consent cho admin. Payload có `redirect_origin_known`: `true` chỉ khi callback là loopback hoặc thuộc allow-list `AGENT_REDIRECT_ORIGINS` của server (mặc định `https://claude.ai`, `https://claude.com`). Trang consent phải:
   - luôn ghi rõ tên client là **chưa xác minh** và hiển thị `redirect_origin` nổi bật (host là thông tin đáng tin duy nhất);
   - khi `redirect_origin_known = false`: hiện cảnh báo đỏ "Trang này sẽ gửi quyền truy cập tới {redirect_origin}, không phải ứng dụng đã biết", và bắt admin gõ lại host hoặc tick xác nhận riêng trước khi nút Cho phép bật;
   - không tự động approve, không nhớ lựa chọn.
3. **Cho phép**: `POST /oauth/requests/{id}/approve` (không body) → 200 `{ "redirect_to": "https://claude.ai/…?code=…&state=…&iss=https://api.dsuc.website" }`. FE điều hướng trình duyệt tới `redirect_to` (`window.location.assign`). 403 nếu không phải admin; 404 nếu request đã đóng. Mỗi request chỉ quyết định được một lần.
4. **Từ chối**: `POST /oauth/requests/{id}/deny` → 200 `{ "redirect_to": "…?error=access_denied&state=…&iss=…" }`; điều hướng tương tự.
5. Không lưu `request` hay `redirect_to` ở nơi bền (log, analytics): `redirect_to` chứa code dùng-một-lần.

CORS: các endpoint này gọi từ `admin.dsuc.website` nên origin đó phải nằm trong `CORS_ORIGINS`, như mọi API Admin.

## 4. Quản lý kết nối (Admin → "Kết nối agent")

- `GET /admin/agent-connections` → `{ items: [{ id, client: {id, name}, granted_by: {id, display_name, handle}, scope, created_at, last_used_at }] }` (tối đa 200 kết nối chưa thu hồi, mới nhất trước; `last_used_at` cập nhật tối đa mỗi phút).
- `DELETE /admin/agent-connections/{id}` → 204, thu hồi grant và xoá mọi code/token của nó; 404 không tồn tại; 409 `already_revoked`. Có audit (`action=revoke`, `table_name=oauth_grants`).
- Cả hai chỉ dành cho admin (403 nếu không).

## 5. Audit: "agent của X"

- Mọi thao tác ghi qua MCP đi qua cùng service như API Admin, nên mỗi lần ghi tạo đúng các audit event như soạn tay, với `actor_user_id` = admin đã cấp quyền và thêm cột `audit_log.via_client_id` (FK tới `oauth_clients`).
- `GET /admin/audit-log` trả thêm `via_agent: { client_id, client_name } | null` (luôn có mặt). FE hiển thị nhãn "agent {client_name} của {actor}" khi khác `null`.
- Cấp quyền (`create` `oauth_grants`) và thu hồi bởi admin được audit với actor là admin, `via_agent = null`; thu hồi do chính client (`/oauth/revoke`) có `via_agent` là client đó. Audit vẫn append-only; quy tắc actor người/hệ thống không đổi (`via_client_id` chỉ đi với actor người).

## 6. Tool MCP

Mỗi tool có mô tả và JSON schema đầy đủ (`tools/list`); tham số được kiểm tra ở server (trường lạ bị từ chối, trừ `create_question`/`update_question`/`set_test_policy` chuyển tiếp trường bổ sung cho adapter Academy, ví dụ các trường của #162 khi có).

| Nhóm (scope) | Tool |
|---|---|
| Academy đọc (`academy:write`) | `list_tracks`, `list_courses`, `get_course`, `get_lesson`, `list_questions`, `get_test`, `get_exercise` |
| Academy ghi & xuất bản (`academy:write`) | `create_track`, `update_track`, `create_course`, `update_course`, `set_lesson_content`, `create_question`, `update_question`, `delete_question`, `create_exercise`, `update_exercise`, `delete_exercise`, `set_test_policy`, `validate_course`, `publish_course`, `unpublish_course` |
| Academy Admin (`admin:write`) | `delete_track`, `reorder_tracks`, `delete_course`, `list_exercise_approvals`, `approve_exercise` (chỉ President/VP), `revoke_exercise_approval` (chỉ President/VP) |
| Người dùng & Role (`admin:write`) | `list_users`, `create_user` (tạo sẵn theo email, tự liên kết khi đăng nhập Privy), `update_user`, `lock_user`, `unlock_user`, `list_role_requests`, `approve_role_request`, `reject_role_request` |
| Ban (`admin:write`) | `list_departments`, `create_department`, `update_department`, `delete_department` |
| Huy hiệu (`admin:write`) | `list_badges`, `get_badge`, `create_badge`, `update_badge`, `delete_badge`, `list_badge_holders`, `award_badge`, `list_badge_awards`, `revoke_badge_award` |
| Nội dung trang chủ (`admin:write`) | `list_site_stats`, `create_site_stat`, `update_site_stat`, `delete_site_stat`, `list_partners`, `create_partner`, `update_partner`, `delete_partner` |
| Dữ liệu CRUD, Audit & Agent (`admin:write`) | `get_admin_schema`, `list_table_records`, `create_table_record`, `update_table_record`, `delete_table_record`, `list_audit_log`, `list_agent_connections`, `revoke_agent_connection` |

- Grant `academy:write` chỉ nhìn thấy và gọi được 22 tool Academy (gọi tool `admin:write` trả `isError: true`, `code = insufficient_scope`). Grant `admin:write` nhìn thấy và gọi được toàn bộ 65 tool theo đúng quyền hiện tại của admin đã cấp grant.
- Ảnh/tệp: chỉ nhận URL hợp lệ (không có tool upload; từ chối `.svg` ở logo đối tác / icon huy hiệu).
- Lỗi tool là kết quả MCP `isError: true`, nội dung `{"error":{"code","message","field?"}}` với mã của API Admin (`insufficient_scope`, `stale_draft`, `slug_taken`, `email_taken`, `invalid_field`, `invalid_course`, `record_in_use`, `not_found`, `forbidden`…). Lỗi không lường trước chỉ trả `service_unavailable`, không bao giờ có stack trace hay SQL.
- Câu hỏi `code`: agent tạo câu hỏi (`create_question`, `kind: "code"`) rồi `create_exercise`. Duyệt/thu hồi bài code (`approve_exercise`, `revoke_exercise_approval`) chỉ khả dụng với scope `admin:write` **và** admin cấp grant phải là President hoặc Vice President (`corelead` bị 403 `forbidden`). Sửa `program_id`/`official_tests` → `pending` lại.

## 7. Giới hạn tần suất

- Mọi request `/mcp` đi qua cổng giới hạn chung (#150 `sharedRateLimit`) bằng ngân sách **tài khoản admin đã cấp quyền** (`account`, `protected`), cộng bộ giới hạn trong instance. `publish_course` và `validate_course` (cùng chi phí) còn tiêu ngân sách `expensive` của admin đó.
- Endpoint OAuth ẩn danh có ngân sách riêng theo route, tính theo socket peer (không bao giờ tin header forward): register 10/phút, authorize 30/phút, token 60/phút, revoke 30/phút, metadata 120/phút; thêm tổng hợp `public` toàn fleet. Bảng `oauth_clients` tối đa 5000 dòng (client chưa từng được duyệt bị dọn sau 1 giờ), pending request tối đa 2000.

## 8. Mô hình bảo mật

- Mỗi request `/mcp` giải token → grant → user và **kiểm tra lại trực tiếp**: grant chưa thu hồi, tài khoản `active` (không bị khoá) và vẫn là admin; nếu không → 401 `invalid_token`. Grant của người mất quyền bị thu hồi ngay tại thời điểm phát hiện nên được thăng chức lại cũng không "sống lại". Refresh/đổi code cũng kiểm tra lại.
- Mọi ghi chạy trong `withAdminTransaction` (khoá thành viên, kiểm tra admin lần nữa trong transaction).
- Origin: có `Origin` thì phải thuộc `CORS_ORIGINS`, nếu không 403; không có `Origin` (client server-to-server) được phép.
- Bảng OAuth nằm schema `dsuc`, bật RLS, không cấp gì cho `anon`/`authenticated`/`service_role`; nhóm `dsuc_api` chỉ có quyền cần thiết (grant không bị DELETE; audit vẫn chỉ SELECT/INSERT). Chỉ lưu hash.
- Server MCP stateless (SDK `@modelcontextprotocol/sdk` 1.32.2, chế độ JSON, không session, không SSE), phù hợp Vercel function.
- Không secret mới trong Git; không cần khoá ký.

## 9. Chưa kiểm chứng

- Chưa chạy với claude.ai thật hay Claude Desktop/Code thật (cần deploy + trang consent của Frontend); mới kiểm chứng bằng test HTTP trên PostgreSQL thật và client `fetch`.
- Migration `20261122200100_mcp_oauth_agents.sql` được tạo thủ công vì không chạy được Supabase CLI trong môi trường phát triển; cần `supabase db push` thật (CI `api` làm việc này) trước khi dùng. Chưa áp lên Supabase/Vercel đã deploy.
- Chưa kiểm tra hành vi thực của endpoint OAuth khi client là trình duyệt (CORS cho `/oauth/token` từ origin lạ bị từ chối theo allowlist hiện có), chưa kiểm tra tải/đồng thời lớn, và bộ giới hạn theo route là theo từng instance (không phân tán).
- Hai request refresh đồng thời cùng một token được coi là reuse (chặt chẽ theo OAuth 2.1) và sẽ thu hồi grant; client phải tuần tự hoá refresh.
- Biến `API_PUBLIC_URL` / `ADMIN_APP_URL` chưa đặt trên Vercel (dùng mặc định production).

## 9. Ghi chú sau review bảo mật

- Agent được xuất bản trực tiếp (chủ dự án đã chốt). Nội dung agent viết (markdown, code) có độ tin cậy thấp hơn admin gõ tay: Frontend học viên phải tiếp tục sanitize markdown/link như hiện tại (không `rehype-raw`, `safeUrl`). Nếu sau này muốn có bước duyệt người, có thể tách scope `academy:publish`.
- Annotation MCP: `update_course`, `delete_question`, `publish_course`, `unpublish_course` có `destructiveHint: true` để client hỏi lại người dùng.
- `validate_course` chạy thử trong transaction và luôn rollback; wrapper từ chối mọi lệnh kết thúc transaction khác ngoài `COMMIT` được đổi thành `ROLLBACK`.
- Endpoint OAuth ẩn danh dùng ngân sách theo socket peer; sau proxy Vercel đây gần như một bucket chung mỗi instance, nên flood có thể làm chậm đăng ký/đổi token (chỉ ảnh hưởng khả dụng, grant hiện có không bị ảnh hưởng).
- Client MCP chạy trong trình duyệt từ origin lạ sẽ bị 403 ở metadata/token (chỉ origin trong `CORS_ORIGINS`); client server-to-server như claude.ai không gửi `Origin` nên không bị ảnh hưởng.
