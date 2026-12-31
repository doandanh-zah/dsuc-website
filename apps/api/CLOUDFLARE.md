# Deploy the DSUC API to Cloudflare Workers

Install the workspace with Node 22 and the pinned pnpm. From the repository root, run:

```sh
pnpm --filter api build
pnpm --filter api exec wrangler deploy --dry-run
```

Use the existing DSUC Cloudflare account and configure the `dsuc-api` Worker there. Build and test on its `workers.dev` address before attaching `api.dsuc.website`. Keep the current API and database configuration available for rollback.

- Configure Hyperdrive for the existing Supabase session pooler using the restricted runtime login, the Supabase CA, full hostname verification and query caching disabled. The Worker applies the private search path within each transaction so the setting is present regardless of which origin connection Hyperdrive selects. Set `PRIVY_APP_SECRET` as a Worker secret. The Worker enforces the existing shared Postgres rate budgets. Apply normal migrations separately if the release requires newer schema.
- Set `PRIVY_APP_ID`, `CORS_ORIGINS`, and the other runtime settings from the existing API deployment. Include the exact public, admin and social origins in production CORS. Use the existing Social token encryption key to maintain access to connected accounts. Add the Social, Meet and email cron secrets (or their existing shared `CRON_SECRET`) before enabling the schedule.
- Verify `/health`, public stats and partners, CORS from the real frontend origins, unauthorized `/me` and admin requests, and a signed-in Privy session. For the signed-in smoke, use a controlled account. Verify Resend and external services if those features are enabled.
- After the production API passes smoke, migrate any job that depends on session-level advisory locks before enabling the schedule with Hyperdrive. Disable the old scheduler and enable one Cloudflare Cron Trigger with `*/15 * * * *`. Cloudflare schedules use UTC. The Worker dispatches the three existing jobs and the Social publisher still enforces its own Vietnam-time policy. Check the next execution in the Worker logs. Configure the trigger after deployment or add it under `triggers.crons` when committing the production deployment configuration.
- Attach `api.dsuc.website` as a Worker Custom Domain once the Cloudflare DNS zone is active. Keep the public API URL stable so the frontend, Privy, OAuth and API consumers continue using their existing origins. Check production health and repeat the smoke after DNS switches.
