# DSUC API — B2 access control and local/staging setup

Source of truth: `contracts/openapi.yaml` and `docs/ENDPOINTS.md`.

## Implemented routes

- `GET /health`: 200 only if Postgres responds, 503 otherwise. No bearer.
- `POST /auth/session`: verifies signed Privy app access token, fetches linked accounts from Privy server-side, upserts user with default community role, and returns `{user,isAdmin}`. Account lock returns 403 `account_locked`; invalid/expired/wrong-app tokens return 401. Never trust browser-provided identity/role/wallet.
- For **other** protected API routes, a shared auth boundary enforces bearer validity, initialized user, account lock and admin role+position. Handler business logic is **not implemented**, and authorized callers receive 404. The other four public GET routes are also not implemented.
- `OPTIONS` preflight with exact allowed CORS Origin returns 204 with `Authorization`/`Content-Type` and required methods. Unknown origins get 403.

## Local setup

Use Node 22 and the workspace's pnpm version. Ensure PostgreSQL 16 is running and set `DATABASE_URL`, `PRIVY_APP_ID`, `PRIVY_APP_SECRET` and comma-separated exact `CORS_ORIGINS` in the **process environment**. Only placeholders live in `.env.example`; server doesn't auto-load .env files. Rotating the previously exposed app secret is required before real rollout.

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm --filter api db:migrate
pnpm --filter api dev
```

```bash
pnpm --filter api lint
pnpm --filter api typecheck
pnpm --filter api test
pnpm --filter api build
```

To exercise a real login, obtain a short-lived access token through a legitimate FE Privy session; send `Authorization: Bearer <token>` to `POST /auth/session` with **no request identity body**. This requires the Privy app's credentials to be configured in the service. Do not paste tokens or secrets into tickets/logs.

The wallet address sync only accepts a linked `wallet` with chain `solana`, `wallet_client_type=privy`, and `connector_type=embedded`. External-wallet login does not by itself provision a new embedded wallet. FE must verify provisioning independently; a missing embedded wallet is represented as null, **not** as a guessed external address.

## Operator-controlled first administrator

After a **real, verified** user has first completed `POST /auth/session`, a trusted operator with DB privileges can explicitly bootstrap **one** initial administrator:

```bash
BOOTSTRAP_ADMIN_DID="did:privy:<verified user ID>" \
BOOTSTRAP_ADMIN_CONFIRM="grant-first-admin" \
pnpm --filter api bootstrap:admin
```

Run only from the trusted server/operator shell with `DATABASE_URL` set. The CLI requires an existing **active** account, refuses if any administrator already exists, uses a database lock, and inserts an append-only audit event. Do not run on production without owner approval, DB backup and confirmation of the intended account. It must never be exposed as an HTTP endpoint.

## Staging checklist (not deployed by this PR)

1. Choose an actual staging host and PostgreSQL database, with explicit owner approval; importing `apps/api/render.yaml` is a separate action and does not happen automatically.
2. Configure `DATABASE_URL`, `PRIVY_APP_ID`, `PRIVY_APP_SECRET`, `CORS_ORIGINS` as service-only environment variables. Include exact FE preview and production origins, not wildcard `*.vercel.app`.
3. Run `db:migrate` on staging with a backup plan before starting the service. Verify public `GET /health`, CORS preflight and real `POST /auth/session` with a Privy access token.
4. Complete tests for invalid, expired, wrong-app and locked accounts, role transition, logout/login, reloading and switching account. Check browser network tab but never expose tokens in logs/reports.
5. Handoff to FE: **actual HTTPS API URL**, FE origin allowlist, environment/app identifier (not secret), deployed commit SHA, applied migrations, test account role setup instructions and a list of **running** routes. If any are missing, mark them unverified.
6. Keep `NEXT_PUBLIC_API_MOCK=1` on production until every visible release flow is implemented in B3–B6 and full browser → API → Postgres tests pass. FE uses a single global mock flag, not per-module toggles.

The API process never holds wallet signing keys and never signs SOL/USDC withdrawals. Privy identities are not a substitute for per-resource owner checks in B3/B4. Server-SDK identity lookups and actual OAuth have not been exercised without staging credentials.
