# Admin users, membership and homepage content

This module implements the 25 B5a OpenAPI operation routes. All eleven generic resources now use reviewed domain adapters or the shared homepage content service. Resource-specific restrictions still apply: award history cannot be deleted, test identities are created with test lessons, and published/history-backed content is retained.

## Transactions and membership

`withAdminTransaction` acquires the shared `dsuc:membership` transaction advisory lock before any user/department row locks, then reloads the active administrator. Profile uses the same lock. Concurrent demotions cannot authorize a write using a stale account snapshot. Membership changes preserve one active site administrator and forbid self review, self lock and self role/position changes. Every business write and its audit records commit or roll back together.

Approved members and mentors receive a unique positive membership number when missing. Assigning a Media lead synchronizes both the user position and department lead. The exact stable Media key is `Media`; other new keys are UUIDs and remain opaque through rename. A site administrator cannot become Media lead through the department endpoint. Locking preserves role/position/department; reads use the account status.

`writeAudit(client, {actorId, action, table, recordId, before, after})` accepts the caller's transaction. Snapshots contain the fields affected by the operation; the helper does not log bodies or credentials. A user-triggered operation uses the initiating user ID. Automatic badge audits use the reviewed `actor_source=system` identity with no fabricated user actor. Audit timestamps use the actual database clock after lock waits, so a membership transition is not backdated to transaction start.

## Generic table adapter boundary

`table-adapters.ts` owns the central typed registry. Domain owners export adapters from their own feature folders. Wire imports only after those modules merge. `fields` describes actual dedicated service input, and `mutate` must call the same validated, authorized, audited domain workflow used by the dedicated routes. Raw field-to-SQL updates are not an adapter implementation.

The fixed allowlist has eleven tables: badges, user_badges, site_stats, partners, tracks, courses, chapters, lessons, questions, tests and exercises. The registry wires badge and Academy services; a future missing adapter remains read-only (`409 table_read_only`). Users, roles, departments, attempts, answers and audit records are never generic mutation resources. Course publication, grading snapshots, badge award/revoke history and eligibility must retain their domain constraints.

Homepage dedicated and generic writes call one content service. The database guard caps visible statistics at six under concurrency. URLs accept HTTP(S), reject credentials and SVG paths, and are stored without fetching them. All SQL values are bound parameters; resource and column identifiers come from fixed metadata. List cursors preserve microsecond ordering and bind to filters.

## Verification

`admin-users.test.ts` creates and drops only a randomly named loopback UTF8 fixture database, initializes it through the pinned Supabase CLI, and exercises actual HTTP handlers as the restricted `dsuc_api` role against PostgreSQL. Fixture setup uses the local database owner; API queries use the runtime role. It requires a local `DATABASE_URL` with database creation rights and `SUPABASE_CLI_PATH` when `supabase` is not on PATH. Identity verification is replaced with a fixture verifier; account/RBAC, persistence, transactions and SQL are real. `domain-integration.test.ts` also verifies all generic resources and immediate automatic badge reconciliation in membership, unlock and Academy transactions, including rollback and intentional committed errors. Actual Privy token and hosted staging verification belong to the integration session.

## Form and automation integration

Course rows are flattened to editable draft fields with `base_updated_at`; every course update must send that base timestamp even if the user did not edit it. The Frontend generic form needs to retain this concurrency token. Generic track creation normalizes an omitted optional description to null; the dedicated track contract remains unchanged.

User-badge creation requires badge/user/note and returns the exact award row from the same transaction. Updates accept only a nonempty revoke reason and return that same row identity; DELETE remains forbidden. Shared schema labels distinguish creation-only fields from the revoke reason, and note is not marked globally required because automatic historical awards may have null notes.

Membership changes and unlock reconcile badges after their user audit, inside the existing user lock and transaction. Academy reconciles after a successful action, including an intentionally returned error that commits automatic expiry grading. Thrown failures roll back progress, badge history and audit together. The lock order remains user, published courses in ID order, then badges in ID order. Publishing does not run reconciliation while holding a course update lock. Explicit revocation suppresses future automatic awards.
