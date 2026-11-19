# DSUC API — B1 scaffold

Node 22 + TypeScript REST service with PostgreSQL. This step implements only **GET /health** and versioned SQL migrations. Auth, learners and Admin remain unimplemented until their separate PRs; do not point the production Frontend at this service.

## Local development
Set `DATABASE_URL` (PostgreSQL 16) in local environment. Copy `.env.example` and load through your own environment tool; source files do **not** auto-load secrets.

From repository root:
```
corepack enable
pnpm install --frozen-lockfile
pnpm --filter api db:migrate
pnpm --filter api dev
```
Health response: 200 `{"status":"ok","service":"dsuc-api"}` only when the database accepts `SELECT 1`; 503 generic envelope if database is unavailable. All other routes return 404 because B2–B6 have not been implemented.

## Validation
```
pnpm --filter api lint
pnpm --filter api typecheck
pnpm --filter api db:migrate
pnpm --filter api test
pnpm --filter api build
```
Migrations apply in one transaction with PostgreSQL advisory transaction lock. Applied file content is SHA-256 checked and never silently rewritten. Do not run on production until B7 deployment planning, backups and approval.

## Render staging
Use the separately owned `apps/api/render.yaml` as an optional blueprint, explicitly imported in Render. No Render resources are created just by adding it to GitHub; verify the workspace before deployment. Set secrets in Render Dashboard, never in this repository. Configure CORS for `https://dsuc-website.vercel.app` and eventual `https://dsuc.website` in B2/B6 before enabling real Frontend mode.

ORM choice is **deferred** by the project owner. B1 uses versioned SQL + `pg` without committing to Drizzle/Prisma. Decide ORM and typed repositories before adding B2–B5 feature data access. SQL migrations must remain forward-only and reversible through DB backup/snapshot if destructive changes are considered.
