# Admin users, membership and homepage content

This module implements the 25 B5a OpenAPI operation routes. Twenty-two operations are complete. The three generic mutation operations support `site_stats` and `partners`; other tables remain read-only until their domain services provide reviewed adapters.

## Transactions and membership

`withAdminTransaction` acquires the shared `dsuc:membership` transaction advisory lock before any user/department row locks, then reloads the active administrator. Profile uses the same lock. Concurrent demotions cannot authorize a write using a stale account snapshot. Membership changes preserve one active site administrator and forbid self review, self lock and self role/position changes. Every business write and its audit records commit or roll back together.

Approved members and mentors receive a unique positive membership number when missing. Assigning a Media lead synchronizes both the user position and department lead. The exact stable Media key is `Media`; other new keys are UUIDs and remain opaque through rename. A site administrator cannot become Media lead through the department endpoint. Locking preserves role/position/department; reads use the account status.

`writeAudit(client, {actorId, action, table, recordId, before, after})` accepts the caller's transaction. Snapshots contain the fields affected by the operation; the helper does not log bodies or credentials. A user-triggered operation uses the initiating user ID. Background system actors require a separately reviewed identity policy.

## Generic table adapter boundary

`table-adapters.ts` owns the central typed registry. Domain owners export adapters from their own feature folders. Wire imports only after those modules merge. `fields` describes actual dedicated service input, and `mutate` must call the same validated, authorized, audited domain workflow used by the dedicated routes. Raw field-to-SQL updates are not an adapter implementation.

The fixed allowlist has eleven tables: badges, user_badges, site_stats, partners, tracks, courses, chapters, lessons, questions, tests and exercises. Missing adapters advertise non-editable fields and reject mutations with `409 table_read_only`. Users, roles, departments, attempts, answers and audit records are never generic mutation resources. Course publication, grading snapshots, badge award/revoke history and eligibility must retain their domain constraints.

Homepage dedicated and generic writes call one content service. The database guard caps visible statistics at six under concurrency. URLs accept HTTP(S), reject credentials and SVG paths, and are stored without fetching them. All SQL values are bound parameters; resource and column identifiers come from fixed metadata. List cursors preserve microsecond ordering and bind to filters.

## Verification

`admin-users.test.ts` creates and drops only a randomly named loopback UTF8 fixture database, initializes it through the pinned Supabase CLI, and exercises actual HTTP handlers as the restricted `dsuc_api` role against PostgreSQL. Fixture setup uses the local database owner; API queries use the runtime role. It requires a local `DATABASE_URL` with database creation rights and `SUPABASE_CLI_PATH` when `supabase` is not on PATH. Identity verification is replaced with a fixture verifier; account/RBAC, persistence, transactions and SQL are real. Actual Privy token and hosted staging verification belong to the integration session.
