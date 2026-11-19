# PostgreSQL migrations

Supabase CLI **3.2.0** owns the canonical history in `supabase_migrations.schema_migrations`. SQL lives only in `supabase/migrations/`. The former B1 SQL copy has been removed; `apps/api/src/migrate.ts` is now a read-only migration readiness check and never executes DDL. Do not run a second migration system.

The approved project is **dsuc-website**, ref `qhjlstvpybbkzfcojthg`, Singapore `ap-southeast-1`, PostgreSQL 17. Organization: `vercel_icfg_J2eRYgij5xrnJZx4KBsyLOwU`. Never target retired `dsuc-lab` or unrelated `thezah`. Creation and health are separate from migration acceptance; hosted application remains pending credentials and verification.

## Hosted deployment without prompts

Install the official CLI pinned to 3.2.0. Configure `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` and `SUPABASE_PROJECT_REF` in a trusted secret environment beforehand. Never paste them into chat, commit them, or pass a password as a command-line argument. Optionally set `SUPABASE_CLI_PATH` to the verified executable.

From the repository root:

```sh
node supabase/scripts/migrate.mjs preflight
node supabase/scripts/migrate.mjs dry-run
node supabase/scripts/migrate.mjs apply
```

The script fails before network access if a required variable is missing or the project is not the approved ref. It checks exact CLI version and command help, closes stdin and limits each command to 120 seconds. v3 requires `--remote` for hosted targets and `--yes` for hosted mutation; `--skip-vault` avoids unrelated vault changes. Apply runs dry-run first, then push, history listing, SQL lint and security advisors. A later verification failure does not undo an already completed push; inspect the reported phase and history before retrying. Hosted commands force `PGSSLMODE=verify-full`; if the provider CA is not in the trust store, configure `PGSSLROOTCERT` to its trusted certificate file before running. CLI output is redacted against configured credentials. Do not enable debug logging.

A token lacking advisor permissions may fail after push; record this separately and run security/performance advisors through the approved connector. Stock PostgreSQL may lack the `plpgsql_check` extension needed by CLI lint: absence is a validation limitation, not a passing lint result. Never run hosted reset, repair migration history or drop schemas automatically.

## Application boundary

The 23 business tables and internal `write_guards` table live in private `dsuc`. Never add it to Data API exposed schemas. Local config disables Data API, Supabase Auth, Storage, Realtime and edge services; this file does not itself change hosted service settings. Privy remains the identity authority.

The migration revokes schema and object access, including default grants, from PUBLIC and any existing `anon`, `authenticated` and `service_role` roles. Every app table has RLS enabled with no Data API policies. Internal functions use a fixed search path and lack public EXECUTE grants. Audit and badge event history reject UPDATE, DELETE and TRUNCATE.

The Node API uses a **server-only** PostgreSQL `DATABASE_URL` and `search_path=dsuc,pg_catalog`, without public fallback. Remote connections always verify TLS certificates and hostname; supply `DATABASE_CA_CERT` as the provider PEM CA when the default trust store cannot verify it. Never disable certificate verification. For initial deployment the privileged DB connection must remain server-only; provision and verify a dedicated least-privilege API login before production. Never expose database or service-role credentials to frontend variables.

The schema owns referential integrity, unique active badge/attempt constraints, six visible stats, FK indexes, JSON shapes and immutable history. The visible-stat trigger updates one internal guard row: concurrent READ COMMITTED writes serialize, and a stale REPEATABLE READ writer fails with 40001 rather than inserting a seventh visible row. Handler transactions still own authorization, admin/last-admin decisions, publication, eligibility and atomic mutation plus audit. Handle serialization failure as a conflict/retry of the whole transaction.

## Disposable PostgreSQL verification

CI uses PostgreSQL 17 and creates NOLOGIN Data API roles before applying canonical migrations with the actual CLI. No cloud credentials are required:

```sh
# DATABASE_URL must point only to a disposable test database.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c 'CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;'
supabase db push --remote="$DATABASE_URL" --skip-vault --yes
supabase db push --remote="$DATABASE_URL" --skip-vault --yes
pnpm --filter api db:check
pnpm --filter api test
```

The second push must report up to date. Tests cover all 24 tables/RLS, absence of public tables and duplicate history, Data API denied reads/mutations/functions, RLS after accidental grants, cross-course FK rejection, active badge uniqueness, immutable audit/events, transaction rollback, concurrent visible stats under READ COMMITTED and REPEATABLE READ, and unattended preflight guards. Tests require a fresh database; skipped DB tests are not acceptance evidence.

Create migrations with `supabase migration new descriptive_name`, never invent timestamps. One database owner reserves migration names. After remote application, never edit a version: add a forward migration. Rollback means reverting the API deployment to a prior compatible version; database changes need reviewed forward corrective SQL and backups. This baseline targets the new empty project only, never a populated legacy database.

## Attempt policy forward migration

`20261119182755_freeze_attempt_policy.sql` adds the private `test_attempts.policy_snapshot` JSON object. The server records a versioned copy of the grading policy when an attempt starts, alongside its existing question snapshot. Current course edits must not determine the grading or certificate policy of an already started attempt.

Old rows receive `{}` deliberately. They retain questions and submitted answers, but their original policy cannot be reconstructed reliably. Academy handlers must reject resume/save/submit with 409 `policy_unavailable` for an unknown/invalid snapshot, without guessing or issuing a certificate. The database guarantees a nonnull JSON object; handlers validate required versioned policy fields and use only server-owned values. The old applied baseline remains unchanged.
