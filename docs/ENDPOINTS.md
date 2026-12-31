# DSUC API endpoints — contract v0.1

Canonical machine-readable source: [`contracts/openapi.yaml`](../contracts/openapi.yaml).
Target API: `https://api.dsuc.website`; local `http://localhost:4000`.
Implementation coverage is tracked in [`BE-OPERATION-COVERAGE.md`](BE-OPERATION-COVERAGE.md), with deployment and acceptance evidence in [`STATUS-be.md`](STATUS-be.md).

The Vercel Function entry `apps/api/api/index.js` loads the JavaScript emitted by `build:vercel`. The build checks the TypeScript API before function packaging; the endpoint paths and authentication rules below also apply to that entry.

## Rules shared by every endpoint

- Request and response bodies are JSON. All authenticated requests use `Authorization: Bearer <Privy access token>`; the server verifies the token, expiry and matching Privy application. Never accept a DID, email, role, `isAdmin`, position or wallet address supplied by the client as authentication.
- Public GET operations: `GET /health`, `GET /public/stats`, `GET /public/partners`, `GET /certificates/{code}`, `GET /departments`, and `GET /meet/rooms/{slug}/calendar.ics` (only for finalized meeting rooms, to support direct email links). Every other route requires a valid token; anonymous protected calls return 401.
- **Admin** requires `status='active'`, `role='member'`, and **either** `position` in `president`, `vice_president`, `corelead`, `media_lead` **or** active leadership of any department (`dsuc.departments.lead_user_id = user.id`), looked up server-side. Mentors, community accounts and ordinary members receive 403. All `/admin/*` handlers reuse the same middleware. Privilege changes must be audited. (Code exercise approvals POST/DELETE on `/admin/exercise-approvals` remain restricted to `president` / `vice_president`.)
- User-owned resources (projects, learning, attempts and certificates) must always be constrained by the token's authenticated user ID. Membership is manually approved; first login creates a `community` account. A login refresh never overwrites existing role/position.
- Standard error envelope: `{"error":{"code":"forbidden","message":"Access denied","field":null}}` (`field` optional). Status 400 invalid syntax, 401 invalid/missing token, 403 insufficient permissions / `account_locked` / `lesson_locked`, 404 missing resource, 409 conflict, 422 invalid fields, 429 cooldown/rate limit, 500 unexpected server error. `POST /auth/session` also returns 403 `account_locked` after valid token verification for locked users; a locked account is not an expired token. Never leak secrets, private answer keys, or user data. The `/tests/*` 429 responses include `Retry-After` when relevant.
- The response is **unwrapped** for individual records and arrays, matching current Frontend code. The only paginated shapes are documented separately. 204 has no body. IDs are strings; timestamps are ISO 8601 UTC. Client may sort displayed data, but Backend determines access and canonical order.
- All example values are synthetic and must never be used as real membership statistics, production wallet addresses or deployed program identifiers.

## FE integration invariants (November 19, 2026)

- `POST /auth/session` returns 500 `identity_unavailable` or `service_unavailable` when Privy/DB cannot complete verification, **not** 401. Oversized session requests return 400 `invalid_request`. A valid but locked user returns 403 `account_locked`. Frontend must distinguish a server failure from a bad/expired access token.


- When FE disables its mock, it calls **POST /auth/session** first with a Privy bearer token and waits for 200 `{user,isAdmin}` before any other authenticated request. `isAdmin` is server-derived from `status`, `role`, `position`, and department leadership (`departments.lead_user_id`). A locked user gets 403 `account_locked`, including during bootstrap.
- The frontend refreshes/retries once after 401 and then logs out; do not return 401 for account locks, ownership denial, or chapter locks. The combined token acquisition and HTTP timeout is 15 seconds.
- Serialize only fields declared by the schema. No `{data:...}` envelope, no extra keys where `additionalProperties:false`, and emit required nullable fields as explicit `null`. 204 responses have no body. All timestamps are UTC ISO 8601.
- Cursor pagination is opaque: server-side filters and stable tie-breaking precede pagination; `next_cursor=null` only after the last page. `GET /members` uses query `dept`; `GET /admin/users` uses `department`.
- Error envelope remains `{error:{code,message,field?}}`, not an invented `errors` array. Recognized learner codes include `handle_taken`, `invalid_handle`, `invalid_display_name`, `bio_too_long`, `skills_too_many`, `lesson_locked`, `members_only`, `no_attempts_left`, `cooldown`, `attempt_closed` and `account_locked`.
- Certificates use nonsequential unique codes `DSUC-XX-XXXXXX`; public `GET /certificates/{code}` returns only fields in `VerifiedCertificate`. Revoked codes return 200 with `status=revoked`; absent codes 404. FE share metadata caches for minutes: communicate revocation freshness and avoid caching owner-specific data.
- Do not enable `NEXT_PUBLIC_API_MOCK=0` for production site-wide until **every visible flow required by the release** has a tested real endpoint. FE's fixture-backed smoke tests are not Backend authorization, database persistence, real OAuth or grading tests.

## Auth and Profile

| Method | Path | Access | Request | Response |
|---|---|---|---|---|
| POST | `/auth/session` | Signed in | Bearer token, no user-supplied identity | 200 `{user: Me, isAdmin: boolean}`; idempotent upsert |
| GET | `/me` | Signed in | — | 200 `Me` |
| PATCH | `/me` | Signed in | `MePatch` whitelist | 200 `Me`; 409 `handle_taken` |
| POST | `/me/nft/resolve` | Signed in (`active`, rate-limited) | `AdminNftResolveRequest` (`{ input }`) | 200 `AdminNftResolveResponse` (`{ mint, name, image_url, collection }`); 422 `invalid_nft_input`, 404 `nft_not_found`, 502 `nft_metadata_unavailable` |
| GET | `/me/badges` | Signed in | — | 200 `Badge[]`: all badges, `earned_at=null` means not earned |
| GET | `/me/learning` | Signed in | — | 200 `LearningItem[]`: course, progress, next lesson |
| GET | `/me/certificates` | Signed in | — | 200 `Certificate[]`, issued once per qualifying course |

`MePatch` permits only `display_name`, `handle`, `avatar_url`, `nft_avatar_url`, `nft_mint`, `department`, `title`, `bio`, `skills`, `socials`, `show_wallet`. `nft_avatar_url` requires `https://` ≤ 2048 chars and blocks `.svg`/userinfo/`javascript:`/`data:`/`blob:`; `nft_mint` requires a 32-byte base58 Solana mint; setting `nft_avatar_url: null` without `nft_mint` automatically clears `nft_mint = null`. Canonical handle must be 3–20 lowercase letters/numbers/underscores and unique; name ≤60 chars, bio ≤160, skills ≤10 entries of ≤30 chars. Reject unknown fields (including `role`, `position`, `member_number`, `privy_did`, `solana_address`, `isAdmin`). `show_wallet=false` conceals the address in public member details; `GET /me` may return it for the owner.

Privy linked accounts and embedded Solana wallet address must be verified/synchronized by the Backend. An external Solana login wallet is **not automatically** the embedded wallet address. The Frontend currently creates embedded wallets for users without a wallet; ensure people signing in with an external wallet also receive the product-required embedded wallet. Never send wallet signing material to the API. SOL/USDC withdrawal is **client signed**, not a server transaction.

## Members and Projects

| Method | Path | Access | Request | Response |
|---|---|---|---|---|
| GET | `/members?q=&role=&dept=&cursor=&limit=` | Signed in | Search/role/department, opaque cursor, 1–100 limit | 200 `MembersPage {items, next_cursor, total}` |
| GET | `/members/featured` | Signed in | — | 200 `FeaturedMember[]` |
| GET | `/members/{handle}` | Signed in | Handle | 200 `MemberDetail`; 404 for community |
| GET | `/me/projects` | Owner | — | 200 `Project[]` |
| POST | `/me/projects` | Owner | `ProjectInput` | 201 `Project` |
| PATCH | `/me/projects/{id}` | Owner | `ProjectPatch` (partial fields including `sort_order`) | 200 `Project` |
| DELETE | `/me/projects/{id}` | Owner | — | 204 |

The directory contains only approved `member`/`mentor` profiles. Featured members are selected by the board, not ranked automatically. In a public member detail, `projects` and earned `badges` are arrays and `solana_address` is null unless the owner has explicitly enabled `show_wallet`. Project title ≤80 characters, result ≤40, description ≤160, at most 6 tags ≤24 characters; repo and demo links must be HTTPS. Owner isolation applies to every project mutation.

## Academy and Tests

| Method | Path | Access | Request | Response |
|---|---|---|---|---|
| GET | `/tracks` | Signed in | — | 200 `Track[]` |
| GET | `/courses?limit=&status=&track=` | Signed in | Optional limit/status/track | 200 `CourseSummary[]` (gồm cả `public` và `member_only` kèm `visibility`, `access_locked`) |
| GET | `/courses/{slug}` | Signed in | Slug | 200 `CourseDetail`: chapters, lessons, lock state, `visibility`, `access_locked` (với `community` trên khoá `member_only`, mọi chương `status="locked"`, không lộ nội dung bài học) |
| GET | `/lessons/{id}` | Signed in, unlocked | Lesson ID | 200 `LessonDetail`; 403 `members_only` / `lesson_locked` |
| POST | `/lessons/{id}/answers` | Signed in, unlocked | `{question_id, answer}` | 200 `AnswerResult` (server-graded) |
| POST | `/lessons/{id}/complete` | Signed in, unlocked | No body | 200 `{completed, course_progress}`; idempotent |
| GET | `/tests/{id}` | Signed in, unlocked | Test ID | 200 `TestInfo`; no answers |
| POST | `/tests/{id}/attempts` | Signed in, unlocked | No body | 200 `Attempt` (new or resumed); 409 `no_attempts_left`; 429 `cooldown` |
| GET | `/tests/attempts/{id}` | Attempt owner | Attempt ID | 200 `Attempt` |
| PATCH | `/tests/attempts/{id}` | Attempt owner | `{answers?, flagged?}` | 200 `{saved_at}`; 409 if submitted/expired |
| POST | `/tests/attempts/{id}/submit` | Attempt owner | No body | 200 `TestResult`; idempotent, including unlock/review |
| GET | `/exercises/{id}` | Signed in, unlocked | Exercise ID | 200 `Exercise`, devnet-only |
| POST | `/exercises/{id}/submissions` | Signed in, unlocked | `{files, client_results?}` | 201 `ExerciseSubmission`: accepted/passed/total/time/message |

Courses support video, reading (Markdown plus code files), slide (page images plus optional PDF), quiz and chapter tests. Server calculates locks and progress, never exposes an answer key inside a learner payload. `GET /lessons/{id}` can include **already graded** past results owned by the caller, but never correct answers or explanatory answer keys. Text answer comparison uses NFC + trim, whitespace collapse and case-folding.

A new test attempt may return an existing open attempt; the server controls `expires_at`, max attempts, cooldown and auto-submission using saved answers. The server grades independently of Frontend; on pass, the next chapter unlocks and the final certificate is issued **idempotently** (unique user/course). **Never return the answer key or hidden tests to learners, before or after final submission.** `correct_answer` and `explanation` in learner `AnswerResult`/`ReviewItem` are `null`; send correctness, score, the submitted answer and the related lesson for review. Chapter locks always apply server-side.

Playground sample code is executed in the isolated client devnet environment for learning. `client_results` are advisory and must **never** determine official pass/fail. The Backend grades submissions using its own trusted tests and a bounded sandbox/on-chain verification; the backend must not execute arbitrary user code in the main API process. The program ID in mock data is not a verified deployed counter program.

## Landing content (public)

| Method | Path | Access | Request | Response |
|---|---|---|---|---|
| GET | `/health` | Public | — | 200 `{status:"ok", service:"dsuc-api"}` when PostgreSQL responds; 503 `service_unavailable` when DB unavailable |
| GET | `/public/stats` | Public | — | 200 `SiteStat[]`: only visible, sorted, max 6 |
| GET | `/public/partners` | Public | — | 200 `Partner[]`: only visible, sorted |

Empty arrays are valid; Frontend hides empty landing sections. Never insert guessed club statistics or partners.

## Administration

| Method | Path | Access | Request | Response |
|---|---|---|---|---|
| GET | `/admin/users` | Admin | `q?, role?, admin?, status?, department?, sort? (created_desc\|last_seen_desc), cursor, limit` | 200 `{items:AdminUser[],next_cursor,total}`; mỗi user có `featured` và `last_seen_at` (ISO 8601 UTC hoặc `null`, throttle ~5 phút theo Privy caller thật; không lộ ở `/members*`) |
| POST | `/admin/users` | Admin | `AdminUserCreate` (`email` bắt buộc) | 201 `AdminUser` (`privy_did: null`, `featured:false`) + audit; tự khớp khi user đăng nhập Privy bằng email đó |
| PATCH | `/admin/users/{id}` | Admin | `AdminUserPatch`, gồm `handle?: string`, `featured?: boolean`, `avatar_url?: string\|null`, `nft_avatar_url?: string\|null`, `nft_mint?: string\|null` | 200 `AdminUser` + audit cho mỗi thay đổi thật (set `nft_avatar_url: null` không kèm `nft_mint` tự clear `nft_mint = null`) |
| POST | `/admin/nft/resolve` | Admin | `{input: string}` (Solana mint base58 hoặc link Solscan/Tensor/Magic Eden/Solana Explorer) | 200 `{mint, name, image_url, collection}` (422 `invalid_nft_input`, 404 `nft_not_found`, 502 `nft_metadata_unavailable`; SSRF guard, chuẩn hoá `ipfs://`/`ar://`, chặn `.svg`) |
| GET | `/admin/schema` | Admin | — | 200 `AdminSchema`, allowlisted tables and fields |
| GET | `/admin/tables/{table}` | Admin | `cursor, limit` | 200 `{items,next_cursor}` |
| POST | `/admin/tables/{table}` | Admin | `AdminRecord` | 201 `AdminRecord` + audit |
| PATCH | `/admin/tables/{table}/{id}` | Admin | Table-validated partial record | 200 `AdminRecord` + audit |
| DELETE | `/admin/tables/{table}/{id}` | Admin | — | 204 + audit |
| GET | `/admin/audit-log` | Admin | `cursor, limit, via_agent?, actor_user_id?, table_name?, action?, since?, until?` | 200 `AdminAuditPage` |
| GET | `/admin/emails` | Admin | `cursor?, limit?, status?` | 200 `{configured, from_email, items: EmailBroadcast[], next_cursor}` (kèm `scheduled_at`, `cancelled_at`, `cancelled_by`; lọc theo `status=scheduled\|...`) |
| POST | `/admin/emails/preview` | Admin | `{audience: "all"\|"members_and_mentors"\|"community"\|"department", department_key?}` | 200 `{recipient_count, audience_digest, suppressed_excluded_count, configured}` |
| POST | `/admin/emails/send` | Admin | `{subject, body_markdown, cta_label?, cta_url?, audience, department_key?, test_only?, scheduled_at?}` | 200 `{test_only, sent_to, broadcast}` (khi có `scheduled_at` > now()+60s & ≤ 90 ngày, lưu `status='scheduled'`, không gửi kèm `test_only:true`; 503 `email_not_configured` nếu thiếu `RESEND_API_KEY`; giới hạn rate nhóm expensive) |
| PATCH | `/admin/emails/{id}` | Admin | `{subject?, body_markdown?, cta_label?, cta_url?, audience?, department_key?, scheduled_at?}` | 200 `EmailBroadcast` + audit (`409 broadcast_not_scheduled` nếu không còn `scheduled`) |
| POST | `/admin/emails/{id}/cancel` | Admin | — | 200 `{cancelled, cancelled_deliveries, broadcast}` + audit (`409 broadcast_not_scheduled` nếu không còn `scheduled`/`queued`/`processing`) |
| GET / POST | `/admin/site_stats` | Admin | List / `SiteStatInput` | 200 `SiteStat[]` / 201 `SiteStat` |
| PATCH / DELETE | `/admin/site_stats/{id}` | Admin | `SiteStatPatch` / — | 200 `SiteStat` / 204 |
| GET / POST | `/admin/partners` | Admin | List / `PartnerInput` | 200 `Partner[]` / 201 `Partner` |
| PATCH / DELETE | `/admin/partners/{id}` | Admin | `PartnerPatch` / — | 200 `Partner` / 204 |

Lesson-content authoring flow (HTTP steps, JSON shapes, errors) for the Admin editor: [BE-ACADEMY-AUTHORING.md](BE-ACADEMY-AUTHORING.md).

Admin generic table access is allowlisted to `badges`, `user_badges`, `site_stats`, `partners`, `tracks`, `courses`, `chapters`, `lessons`, `questions`, `tests`, `exercises`; **not** arbitrary SQL or user privilege tables. Backend enforces field-level validation per table. Authoring options (#162, #186): `questions.kind` supports `choice`, `multi_choice` (options required, `correct_answer` is a non-empty array of unique option IDs; learner submits an array of option IDs and passes only on an exact order-independent set match; `PATCH /tests/attempts/{id}` accepts `[]` to clear), `text`, and `code`; `questions.shuffle_options` (bool, `choice` and `multi_choice` only), `tests.shuffle_questions` (bool), `tests.questions_per_attempt` (int ≥ 1 or null = all; publish 422 `invalid_course` / `lessons.{id}` if larger than the question count), read-only `tests.attempt_count` (derived; writing it is 422 `unknown_field`), admin-only `exercises.solution_files` (path→source map, submission limits; never in publications, learner payloads, audit or logs). Learner payloads only change by option/question order and the drawn question count (`TestInfo.question_count` = questions per attempt); the drawn set is stored on the attempt. Every admin write and badge award/revocation produces an immutable audit event with actor, action, before, after, target and timestamp in the same DB transaction. Bootstrap of the first administrator must use a controlled, documented operator action; self-registration cannot create an admin. Protect against deletion/demotion of the last administrator.

Landing admin lists include hidden rows. At most six statistics may have `visible=true` at a time: enforce inside a transaction, including concurrent requests. Each stat value is 1–12 characters and Vietnamese label is mandatory. Partner URLs/logo URLs require http(s). Sort order is integer ≥1; the existing Frontend issues individual `PATCH {sort_order}` requests after drag/drop. Define a deterministic tie-breaker (e.g. creation timestamp and ID) and either serialize reorders transactionally or report 409 for conflicting concurrent changes. Do not let the generic CRUD route bypass these invariants.

## Open questions before implementation

1. **Admin bootstrap:** who grants `president` to the first account? Needs a one-time authenticated operator process, not a public endpoint.
2. **Solana embedded wallet:** confirm that external-wallet login also provisions an embedded wallet (current Frontend setting may skip it).
3. **Playground grading:** choose a safe external isolated worker/on-chain verifier; never run arbitrary code in Render API process. A real devnet program ID and approved official tests are still missing.
4. **DB ownership:** B1 selects ORM (Drizzle/Prisma) and migration strategy; Backend is not deployed yet.

For sample payloads, see `contracts/examples/`. The contract is intended to be reviewed before B1 begins.

## Contract validation

The repository's `api-contract` GitHub Actions workflow independently checks `contracts/openapi.yaml` with `openapi-spec-validator` 0.9.0 and parses all JSON examples. Contract changes must pass this job before merge. API implementation is tracked separately in B1; successful contract validation does not mean an API server has been built or deployed.

## Frontend integration additions (November 19, 2026)

The following paths extend the B0 contract to match merged Frontend screens. **This is a contract only**, not a server implementation. All admin routes require `role=member` and `position` in `president|vice_president|corelead`; every mutation writes an immutable audit entry in the same transaction.

| Methods | Endpoint | Request / response | Rules |
|---|---|---|---|
| GET | `/certificates/{code}` | Public `VerifiedCertificate` | 404 unknown code, valid/revoked status; return no email, Privy DID, wallet, or internal user ID |
| GET | `/departments` | Public `Department[]` | Member/Profile department options; no secret staff information |
| GET | `/admin/role-requests?status=&cursor=` | `RoleRequestPage` including status counts | Pending/approved/rejected; counts over all statuses |
| POST | `/admin/role-requests/{id}/approve` | `ApproveRoleRequest` → `RoleRequest` | Server applies requested role/department/position; 403 self_review, 409 already_decided |
| POST | `/admin/role-requests/{id}/reject` | `RejectRoleRequest` → `RoleRequest` | Audit rejection; 403 self_review, 409 already_decided |
| GET/POST | `/admin/departments` | `Department[]` / `DepartmentCreate` → `Department` | Department names unique; system generates key |
| PATCH/DELETE | `/admin/departments/{key}` | `DepartmentPatch` → `Department` / 204 | Lead must be member of ban; Media lead ↔ media_lead position sync; 409 nonempty delete |
| POST | `/admin/users/{id}/lock`, `/unlock` | `LockUserInput` / `UnlockUserInput` → `Me` | 403 self_lock and account_locked, 409 last_admin; lock reason stored in audit |
| GET/POST | `/admin/badges` | `AdminBadgePage` / `BadgeInput` → `AdminBadge` | Public/hidden/notify flags, manual/automatic rules with AND conditions, eligible counts |
| GET/PATCH/DELETE | `/admin/badges/{id}` | `AdminBadge` / `BadgePatch` → `AdminBadge` / 204 | 409 badge_has_holders on destructive delete; hide badge instead |
| GET/POST | `/admin/badges/{id}/holders`, `/awards` | `BadgeHolders` / `AwardInput` → `AwardResult` | Award to 1–50, skip already holders, hidden badges 409; audit every recipient |
| GET | `/admin/badge-awards?cursor=&type=&badge=&since=` | `AwardPage` | Newest first; immutable snapshot of badge name/icon, actor and recipients |
| POST | `/admin/badge-awards/{id}/revoke` | `RevokeAwardInput` → `AwardEvent` | Preserve history, 409 already_revoked; atomic audit |
| GET/POST | `/admin/tracks` | `AdminTrack[]` / `TrackInput` → `AdminTrack` | Ordered; no raw SQL |
| PATCH/DELETE | `/admin/tracks/{key}` | `TrackPatch` → `AdminTrack` / 204 | 409 track_not_empty when a course uses track |
| PUT | `/admin/tracks/order` | `TrackOrder` → `AdminTrack[]` | Validate all keys, apply atomic reorder, audit |
| GET | `/admin/exercise-approvals` | → `ExerciseApprovalQueue` | Mọi admin: hàng chờ duyệt code exercise (`status` approved/pending/incomplete, `program_id`, `test_digest`, `official_tests` để đọc, `created_by`, `created_via_agent`, `updated_at`, `description`, `files` công khai — không kèm `solution_files`) + lịch sử duyệt; `can_approve` |
| POST | `/admin/exercise-approvals` | `ExerciseApprovalRequest` {`exercise_id`, `test_digest`} → `ExerciseApproval` 201/200 | **Chỉ President/Vice President** (qua Admin UI hoặc MCP grant `admin:write` do President/VP cấp). Duyệt đúng cặp program + bộ test hiện tại; digest lệch → 409 `stale_exercise`; chưa đủ nội dung → 422 `invalid_exercise`; audit |
| DELETE | `/admin/exercise-approvals/{id}` | → `ExerciseApproval` | Chỉ President/VP (Admin UI hoặc MCP `admin:write`). Thu hồi (giữ lịch sử); bài đã xuất bản dựa vào bản duyệt này trả `exercise_unavailable`; 409 `already_revoked`; audit |
| GET/POST | `/admin/courses?track=` | `AdminCourseRow[]` / `CourseCreate` → `AdminCourse` | Draft/published/hidden states; 409 slug_taken |
| GET/PATCH/DELETE | `/admin/courses/{id}` | `AdminCourse` / `CourseDraftPatch` → `AdminCourse` / 204 | Optimistic check base_updated_at, 409 stale_draft; update draft only |
| POST | `/admin/courses/{id}/publish`, `/unpublish` | `AdminCourse` | On publish 422 `invalid_course` with `field` = `lessons.{lessonId}` when that lesson's body, questions, test policy or code exercise is invalid; student APIs read published snapshot only |

### Additional schema and policy notes

- `AdminAudit.actor_user_id` remains required and accepts string or null. A null actor denotes an automated system event, never a fabricated Privy user or human administrator. The database privately enforces user/non-null versus system/null attribution; `actor_source` is not a response field. Audit history remains append-only.

- `AdminUserPatch.handle` (also MCP `update_user`) accepts only canonical `^[a-z0-9_]{3,20}$`; null/invalid values return 422 `invalid_handle`, duplicates return 409 `handle_taken`, both with `error.field=handle`. Admin may edit their own handle; role/position, self-lock and last-admin guards remain. Handle-only edits preserve member number and curated featured state and audit the change in the same transaction. Handle and featured may be set atomically.
- At `POST /auth/session`, missing (null/blank) `display_name`, `avatar_url` and `handle` are filled on creation, pre-provisioned linking and authenticated bootstrap of an existing active account. Nonblank stored values are never overwritten. This is per-account bootstrap, not a bulk backfill; role, position, department, member number, badges and curated featured state are unchanged. Locked accounts do not receive profile autofill. Wallet-only users remain able to sign in with missing fields for FE completion. Me/PATCH /me fields and all API authorization gates are unchanged.
- Provider profile metadata comes only from the authenticated server-side Privy user lookup after access-token verification. Each field independently uses the first usable value in Google → GitHub → X order, then lexicographic provider subject for multiple accounts of one provider. Display name uses `name` (trimmed, nonempty, at most 60 Unicode characters); username is used only for the handle. Avatar uses `profile_picture_url` when actually supplied by Privy, validated through the same HTTP/HTTPS, Unicode and no-URL-credentials policy as PATCH /me. Invalid values are skipped; the server never fetches these URLs or synthesizes provider images. The pinned SDK does not declare an avatar for GitHub/Google, so these can remain missing when no linked provider supplies one. Wallet labels/addresses and browser-submitted profile/identity claims are never used as provider metadata. Email uses direct email → Google → GitHub → X precedence, then the same stable subject/address ordering.
- A missing handle prefers the verified email local-part: lowercase, NFKD accents removed, runs outside `a-z0-9_` become `_`, edge underscores removed, fewer than three characters prefixed with `user_` (empty becomes `user_mail`), truncated to 20. Example: `abc@gmail.com` becomes `abc`; `Ab.C+Tag@example.com` becomes `ab_c_tag`. Without email, apply the same algorithm to the verified provider username (empty normalized username becomes `user_profile`). With neither source, leave handle missing. Generated `featured` is skipped. Collisions append `_` plus the first eight SHA-256 hex characters of the verified DID, truncating the base to fit; further collisions append `_2` through `_99`. Unique-constraint retries use savepoints, including concurrent Profile/Admin edits; DID/email and row locks serialize repeated bootstrap. After 100 unavailable candidates sign-in succeeds with a missing handle. Existing handles are preserved, including on repeated sign-in. No automatic featured selection.
- `AdminUserPatch.member_number` accepts null or a positive integer (minimum 1), matching database membership-number uniqueness and validation. Zero is rejected with 422 and `error.field=member_number`. This corrects the Admin write constraint only; learner response schemas are unchanged.
- `AdminUser.featured` phản ánh bản ghi curated trong `featured_members`, kể cả khi user hiện không còn đủ điều kiện public. `AdminUserPatch.featured=true` chỉ nhận user `active`, role `member|mentor`, handle hợp lệ và `member_number` khác null; vi phạm trả 422 `featured_ineligible` với `error.field=featured`. `featured=false` luôn được phép, kể cả khi user đã mất eligibility. Thêm lại sau khi gỡ được append cuối danh sách; request lặp không đổi thứ tự và không tạo audit thừa. Homepage tiếp tục chỉ đọc `GET /members/featured` và lọc eligibility hiện hành.
- `Me` accepts optional response fields `status=active|locked` and `lock_reason`. A locked account cannot access any protected endpoint: 403 `account_locked`. `AdminUserPatch.note` is optional for audit. The error envelope also supports optional `error.field` for associating validation failures with form controls.
- `BadgeInput` and `BadgePatch` differ: the latter accepts a subset of fields. Badges must never be automatically awarded based only on client-provided signals; all course progress and role conditions must be checked server-side. Hidden badges are not awarded again; `public=false` badges are never returned on another member's profile.
- Uploaded partner logo URLs containing `.svg` as the path extension are rejected by the Backend validation. Do not fetch arbitrary URL content server-side without SSRF controls.
- Course edits preserve separate draft/published copies; `published` learners are filtered by course visibility, chapter sequence, lesson visibility, and `members_only`. Do not expose draft-only lessons, tests or answer keys.
- The existing generic CRUD endpoints remain. Their server-side validators must enforce the **same rules** as these dedicated routes, never bypass them. The existing `/admin/users` cursor pagination and `/admin/audit-log` schemas remain authoritative.
- Backend issue #20 must plan migrations for new tables (role requests, departments, badge award events, course draft and publication), even if individual implementations arrive in B3–B5. The FE remains on mock until real endpoints pass integration tests.

## Remote MCP server cho agent soạn khoá học (issue #166)

Chi tiết luồng, hợp đồng chuyển giao cho trang consent và mô hình bảo mật: [BE-MCP-AGENTS.md](BE-MCP-AGENTS.md). Cấu hình: `API_PUBLIC_URL` (mặc định `https://api.dsuc.website`) và `ADMIN_APP_URL` (mặc định `https://admin.dsuc.website`).

| Method | Path | Access | Request | Response |
|---|---|---|---|---|
| POST | `/mcp` | Bearer `academy:write` hoặc `admin:write` do API cấp | JSON-RPC (Streamable HTTP, stateless, không SSE) | 200 JSON-RPC; 401 + `WWW-Authenticate: Bearer resource_metadata=…`; GET → 405 |
| GET | `/.well-known/oauth-protected-resource` (và `/mcp`) | Public | — | 200 `OAuthProtectedResource` |
| GET | `/.well-known/oauth-authorization-server` | Public | — | 200 `OAuthServerMetadata` |
| POST | `/oauth/register` | Public (10/phút/peer) | `OAuthClientRegistration` | 201 `OAuthClient`; 400 `invalid_redirect_uri` / `invalid_client_metadata` |
| GET | `/oauth/authorize` | Public (30/phút/peer) | query: `response_type=code, client_id, redirect_uri, code_challenge (S256), state, scope?, resource?` | 302 tới `ADMIN_APP_URL/oauth/consent?request=<id>`; client/redirect sai → 400 JSON, không redirect |
| POST | `/oauth/token` | Public (60/phút/peer) | form `OAuthTokenRequest` | 200 `OAuthTokenResponse`; 400 `invalid_grant`… |
| POST | `/oauth/revoke` | Public (30/phút/peer) | form `OAuthRevokeRequest` | 200 `{}` |
| GET | `/oauth/requests/{request_id}` | Admin (Privy) | — | 200 `AgentConsentRequest`; 404 |
| POST | `/oauth/requests/{request_id}/approve` | Admin (Privy) | — | 200 `AgentConsentRedirect` + audit tạo grant |
| POST | `/oauth/requests/{request_id}/deny` | Admin (Privy) | — | 200 `AgentConsentRedirect` (`error=access_denied`) |
| GET | `/admin/agent-connections` | Admin | — | 200 `AgentConnectionList` |
| DELETE | `/admin/agent-connections/{id}` | Admin | — | 204 + audit; 409 `already_revoked` |

- `AdminAudit.via_agent` (mới, luôn có mặt): `{client_id, client_name}` khi thao tác được agent thực hiện qua MCP thay mặt `actor_user_id`; `null` với thao tác của người và hệ thống.
- Tool MCP:
  - Scope `academy:write` (22 tool Academy): `list_tracks, list_courses, get_course, get_lesson, list_questions, get_test, get_exercise, create_track, update_track, create_course, update_course, set_lesson_content, create_question, update_question, delete_question, create_exercise, update_exercise, delete_exercise, set_test_policy, validate_course, publish_course, unpublish_course`.
  - Scope `admin:write` (toàn bộ 65 tool = 22 tool Academy + 43 tool Admin): thêm `delete_track, reorder_tracks, delete_course, list_exercise_approvals, approve_exercise, revoke_exercise_approval, list_users, create_user, update_user, lock_user, unlock_user, list_role_requests, approve_role_request, reject_role_request, list_departments, create_department, update_department, delete_department, list_badges, get_badge, create_badge, update_badge, delete_badge, list_badge_holders, award_badge, list_badge_awards, revoke_badge_award, list_site_stats, create_site_stat, update_site_stat, delete_site_stat, list_partners, create_partner, update_partner, delete_partner, get_admin_schema, list_table_records, create_table_record, update_table_record, delete_table_record, list_audit_log, list_agent_connections, revoke_agent_connection`.
  - Lỗi tool là kết quả MCP `isError: true` với `{error:{code,message,field?}}` dùng đúng mã lỗi của API Admin (thiếu scope → `insufficient_scope`).

## DSUC Social Workspace (issue #191, Pha 1)

Công cụ nội bộ tại `https://social.dsuc.website`. Mọi endpoint `/social/*` yêu cầu tài khoản `status = active`, `role = member` và thuộc một trong hai nhóm quyền:
- **Truy cập (`canAccessSocial`)**: `department` (không phân biệt hoa/thường) = `media`, hoặc `position ∈ {president, vice_president, media_lead, corelead}`.
- **Duyệt & cấu hình (`isSocialApprover`)**: `position ∈ {president, vice_president, media_lead}` (bắt buộc cho duyệt/yêu cầu sửa, duyệt hàng loạt, đổi giờ/huỷ lịch bài đã duyệt, cấu hình agent, tạm dừng/bật lại agent, kết nối/ngắt kết nối kênh).

| Method | Path | Quyền | Ghi chú |
|---|---|---|---|
| GET | `/social/workspace` | Social | Trả toàn bộ snapshot workspace (`plans`, `posts`, `submissions`, `media`, `agents`, `channels`, `approval_history`, trạng thái pause). |
| POST | `/social/plans` | Social | Tạo kế hoạch ở trạng thái `draft`. |
| PATCH | `/social/plans/{id}` | Social | Cập nhật kế hoạch. |
| POST | `/social/plans/{id}/submit` | Social | Gửi duyệt kế hoạch (`pending_review`). |
| POST | `/social/plans/{id}/approve` | Approver | Duyệt kế hoạch (`approved`) + ghi `social_approval_history`. |
| POST | `/social/plans/{id}/request-changes` | Approver | Yêu cầu sửa (bắt buộc `note`). |
| POST | `/social/posts` | Social | Tạo bài đăng mới (`draft` hoặc `pending_review` khi `submit_for_review=true`). |
| PATCH | `/social/posts/{id}` | Social | Cập nhật bài đăng (409 nếu đã/đang đăng). |
| POST | `/social/posts/{id}/unschedule` | Social / Approver | Chuyển về `draft` (bài `scheduled` yêu cầu Approver). |
| POST | `/social/posts/{id}/reschedule` | Social / Approver | Đổi ngày/giờ đăng (kiểm tra quá khứ & khung giờ agent; bài `scheduled` yêu cầu Approver và chuyển về `pending_review` khi `require_approval=true`). |
| POST | `/social/posts/{id}/approve` | Approver | Duyệt bài đăng (`scheduled`). |
| POST | `/social/posts/{id}/request-changes` | Approver | Yêu cầu sửa bài đăng (bắt buộc `note`). |
| POST | `/social/approvals/batch-approve` | Approver | Duyệt nguyên tử danh sách `items: [{kind, id}]`. |
| POST | `/social/submissions` | Social | Nộp media + brief cho kế hoạch (tự tạo bản ghi `social_media_assets`; chặn URL `.svg`). |
| PATCH | `/social/agents/{id}` | Approver | Cập nhật cấu hình agent (`scheduler`, `publisher`, `reporter`). |
| POST | `/social/agents/emergency-pause` | Approver | Tạm dừng khẩn cấp toàn bộ 3 agent (bắt buộc `reason`). |
| POST | `/social/agents/resume-all` | Approver | Bật lại toàn bộ 3 agent. |
| POST | `/social/agents/draft-caption` | Social | Gọi LLM phía server (`SOCIAL_LLM_API_KEY`, mặc định model theo `social_agents.llm_model` / `gpt-4.1-mini`) để soạn `caption_shared`, `caption_overrides`, `checks` + ghi `social_agent_logs` & `audit_log`. Trả 503 nếu chưa đặt key, 409 nếu agent đang tạm dừng. |
| POST | `/social/agents/suggest-schedule` | Social | Đề xuất khung giờ đăng không trùng (cách tối thiểu 4 giờ trên cùng kênh, nằm trong `window_start..window_end` & `active_days`); dùng LLM chọn và giải thích khi có key hoặc fallback quy tắc xác định. Trả 409 nếu agent đang tạm dừng. |
| POST | `/social/channels/{key}/connect` | Approver | Kết nối / gia hạn kênh (`facebook`, `x`, `instagram`, `tiktok`, `linkedin`, `threads`). |
| POST | `/social/channels/{key}/disconnect` | Approver | Ngắt kết nối kênh và tự động chuyển bài `scheduled` trên kênh đó về `draft`. |
| POST | `/social/channels/{key}/oauth/start` | Approver | Khởi tạo OAuth 2.0 + PKCE (S256) và `state` ký HMAC-SHA256 (hết hạn 10 phút) cho kênh. Trả 503 nếu chưa đặt `SOCIAL_OAUTH_<PROVIDER>_CLIENT_ID`/`_SECRET` hoặc `SOCIAL_TOKEN_ENCRYPTION_KEY`. |
| POST | `/social/channels/{key}/oauth/callback` | Approver | Đổi `code` + `code_verifier` lấy token, mã hoá AES-256-GCM (AAD gắn `channelKey`) lưu vào `social_channels.encrypted_credentials`, tự khôi phục bài `failed` sang `scheduled`, không ghi token vào `audit_log` hay response. |
| POST | `/social/publisher/run` | Approver | Chạy thủ công bộ đăng bài cho các bài `scheduled` đã đến hạn (`force_outside_window?`, `limit?`). |
| POST | `/internal/social/publish` | Cron (`Bearer SOCIAL_CRON_SECRET` / `CRON_SECRET`) | Endpoint nội bộ cho Vercel Schedules (`*/15 * * * *`, `Asia/Ho_Chi_Minh`) chạy bộ đăng bài tự động với khóa advisory PostgreSQL, tôn trọng `emergency_paused`, `enabled`, khung giờ và `active_days`. |

## DSUC Academy Multi-Language Subtitles (issue #201)

Tài nguyên video dùng chung (`video_assets`) và phụ đề nhiều ngôn ngữ (`subtitle_tracks`) với lịch sử phiên bản bất biến (`subtitle_revisions`) và staged chunked import (`subtitle_import_sessions`, `subtitle_import_chunks`).

- Mở rộng `VideoContent`: thêm trường optional `video_asset_id`, `start_seconds`, `end_seconds`, `subtitles: SubtitleTrackSummary[]`.
- Mở rộng `ReadingContent`: thêm trường optional `media: ReadingMediaItem[]` (tối đa 6 video/bài đọc, mỗi item có `id` duy nhất và `subtitles: SubtitleTrackSummary[]`).
- CORS hỗ trợ `If-None-Match` (request) và `ETag` (expose) cho `GET /lessons/{id}/subtitles`.
- Body limit: `PUT /admin/videos/{id}/subtitles/{lang}` chấp nhận tối đa **2 MB** (tối đa 10.000 cue); `POST /mcp` giữ **256 KB** (dùng staged import với chunk ≤ 150 KB).

| Method | Path | Access | Ghi chú |
|---|---|---|---|
| GET | `/lessons/{id}/subtitles` | Learner | Query `video_asset_id?`, `media_id?` (slug của `ReadingMediaItem.id` để phân biệt nhiều đoạn `media[]` dùng chung 1 `video_asset_id`), `langs?`, `clip?` (`false` mặc định). Hỗ trợ `ETag`/`If-None-Match` (`304`, tính theo `media_id` + `[start_seconds, end_seconds]`). |
| GET / POST | `/admin/videos` | Admin | Danh sách / tạo hoặc resolve theo `(provider, external_id)`. |
| GET / PATCH / DELETE | `/admin/videos/{id}` | Admin | Chi tiết (kèm tracks & `usages[]`), sửa metadata, xoá (`409 record_in_use` nếu còn tham chiếu). |
| GET / PUT / PATCH / DELETE | `/admin/videos/{id}/subtitles/{lang}` | Admin | Đọc (lọc/phân trang cue), ghi đè draft (tối đa 2 MB, hỗ trợ `cues[]` hoặc `raw_content` + `format`, `split_options`, `align_with_lang`), sửa cục bộ / `shift_ms`, xoá track. |
| POST | `/admin/videos/{id}/subtitles/{lang}/validate` | Admin | Kiểm tra cấu trúc cue, trả danh sách errors & warnings. |
| POST | `/admin/videos/{id}/subtitles/{lang}/publish` | Admin | Publish draft thành revision bất biến mới (`base_updated_at`, `change_note?`). |
| GET | `/admin/videos/{id}/subtitles/{lang}/revisions` | Admin | Danh sách lịch sử phiên bản. |
| GET | `/admin/videos/{id}/subtitles/{lang}/revisions/{version}` | Admin | Chi tiết 1 phiên bản (có phân trang `offset`/`limit`). |
| POST | `/admin/videos/{id}/subtitles/{lang}/rollback` | Admin | Append revision mới quay lại `target_version` (`sync_draft?`, `change_note?`). |
| POST | `/admin/videos/{id}/subtitles/{lang}/imports` | Admin | Mở phiên staged chunked import. |
| PUT | `/admin/videos/{id}/subtitles/{lang}/imports/{sessionId}/chunks/{chunkIndex}` | Admin | Tải 1 chunk (idempotent theo `(sessionId, chunkIndex)`). |
| POST | `/admin/videos/{id}/subtitles/{lang}/imports/{sessionId}/commit` | Admin | Ghép chunk, parse/validate và ghi nguyên tử vào draft. |
| DELETE | `/admin/videos/{id}/subtitles/{lang}/imports/{sessionId}` | Admin | Huỷ phiên import và xoá các chunk tạm. |

## DSUC Meet — Hẹn lịch họp (issue #256)

Tính năng chọn khung giờ rảnh kiểu When2Meet dành riêng cho **Member & Mentor** (`status = 'active'` và `role ∈ {'member', 'mentor'}`). Tài khoản `community` nhận `403 members_only`. Riêng `GET /meet/rooms/{slug}/calendar.ics` là public GET (chỉ trả file khi room đã `finalized`, trả `409 room_not_finalized` nếu còn `open`) để mở trực tiếp từ email.

| Method | Path | Access | Request | Response |
|---|---|---|---|---|
| GET | `/meet/rooms` | Member / Mentor | — | 200 `MeetRoomSummary[]`: room mình tạo, được mời, hoặc `is_club_visible = true` |
| POST | `/meet/rooms` | Member / Mentor | `MeetRoomCreateInput` (`title`, `room_kind?` `availability`/`exam`/`busy` mặc định `availability`, `auto_finalize?` mặc định `true` với `availability` và `false` với `exam`/`busy`, `mode`, `dates` 1–31 ngày, `start_minute`, `end_minute`, `slot_minutes?` 15/30/60 mặc định 30, `duration_minutes`, `timezone?` mặc định `Asia/Ho_Chi_Minh`, `voting_deadline`, `is_club_visible?`, `invite_user_ids?`, `invite_department_key?`, `invite_all_members?`) | 201 `MeetRoomDetail` + `email_notification`; gửi email Resend mời chọn lịch kèm link `https://dsuc.website/meet/{slug}` (lỗi Resend không làm fail tạo room) |
| GET | `/meet/rooms/{slug}` | Member / Mentor | Slug | 200 `MeetRoomDetail`: thông tin room (`room_kind`, `auto_finalize`), `invites[]`, `votes[]` (kèm `display_name`, `handle`, `avatar_url`, `department`), `my_slots[]`, `top_windows[]` (tối đa 10 khung giờ liên tiếp đủ `duration_minutes` xếp theo đông người rảnh/trống nhất → sớm nhất), `google_calendar_url` & `ics_path` khi `finalized` |
| PATCH | `/meet/rooms/{slug}` | Chủ room | `MeetRoomUpdateInput` (`room_kind?`, `auto_finalize?`, ít nhất 1 trường) | 200 `MeetRoomDetail` (giữ nguyên `meet_votes`, tính lại `top_windows`); `403 forbidden` nếu không phải chủ room, `409 room_finalized` nếu phòng đã chốt |
| POST | `/meet/rooms/{slug}/invites` | Chủ room | `MeetInvitesAddInput` (`invite_user_ids?`, `invite_department_key?`, `invite_all_members?`) | 200 `{added_count, invites, email_notification}`; chỉ gửi email Resend cho người mới được thêm |
| PUT | `/meet/rooms/{slug}/availability` | Member / Mentor | `{slots: string[]}` (`YYYY-MM-DDTHH:mm` khớp lưới room) | 200 `MeetRoomDetail` (với `exam`/`busy`, lưu `slots: []` vẫn ghi nhận đã phản hồi và trống hoàn toàn); `409 room_finalized` nếu đã chốt, `409 voting_closed` nếu quá `voting_deadline`, `422 invalid_slot` nếu slot ngoài lưới |
| POST | `/meet/rooms/{slug}/finalize` | Chủ room | `{start_at?, end_at?}` (bỏ trống → chọn `top_windows[0]`, trả `409 no_votes_available` nếu chưa có vote) | 200 `MeetRoomDetail` + `email_notification`; gửi email Resend đính kèm `.ics` + link Google Calendar cho toàn bộ người được mời, người đã vote & chủ room |
| DELETE | `/meet/rooms/{slug}` | Chủ room | — | 204 (cascade xoá `meet_invites` và `meet_votes`) |
| GET | `/meet/rooms/{slug}/calendar.ics` | Public (khi `finalized`) | Slug | 200 `text/calendar; charset=utf-8` (RFC 5545); `409 room_not_finalized` nếu còn `open` |
| POST | `/internal/meet/tick` | Cron (`Bearer MEET_CRON_SECRET` / `CRON_SECRET`) | — | 200 `MeetTickReport`; chạy mỗi 15 phút qua Vercel Schedules (`Asia/Ho_Chi_Minh`): auto-finalize room `open` có `auto_finalize = true` quá `voting_deadline` (gửi mail `.ics` + Google Calendar) và xoá hẳn room đã qua hết ngày chốt lịch (`Asia/Ho_Chi_Minh`) hoặc quá `voting_deadline + 24h` mà không có phản hồi nào |




