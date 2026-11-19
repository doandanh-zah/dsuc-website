# Member directory

The three Members GET operations run after the shared Privy/account guard. They read only active `member`/`mentor` profiles with a canonical handle and an assigned membership number, because those identifiers are required by the response contract. An incomplete approved record is unpublished rather than receiving a fabricated number. Approval/profile workflows must supply those identifiers before directory publication.

Directory pages order by membership number and UUID. The cursor carries a version, the last ordering key and a digest of the normalized search/role/exact department filters. SQL always reapplies those filters; a cursor cannot grant access. Department keys retain their original Unicode, whitespace and symbols. Search folds Vietnamese accents and case without treating `%` or `_` as wildcards. Query limits are 1–100 (default 8).

Directory and member-detail reads use a read-only repeatable-read transaction for a consistent snapshot. Responses project declared fields explicitly. Social objects discard unknown keys; member detail hides the wallet unless `show_wallet`, and only includes active public badge awards. A hidden badge already earned remains visible when public; revoked/private badges are omitted. Featured order is board-curated through `featured_members`.

`src/members.test.ts` runs the actual HTTP listener with the module and a disposable PostgreSQL database migrated by the canonical Supabase CLI path. Identity verification is injected locally; these tests do not establish real Privy token or staging acceptance. Use a fresh UTF8 database for Vietnamese search coverage, then run the API test/lint/build commands. No cloud data is seeded by this module.
