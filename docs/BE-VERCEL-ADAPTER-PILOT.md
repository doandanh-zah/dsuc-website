# Vercel Node adapter pilot

Issue #138 prepares a separate Node22 Functions entry for the existing API. It retains Privy authentication, the private PostgreSQL schema and domain routes. Local acceptance proves the adapter contract; hosted Vercel acceptance is still pending. Existing Render service, API DNS, Frontend configuration and live database URL remain operational decisions outside this change.

## Opt-in and entry

The Vercel project root for the isolated pilot is `apps/api`. Its single native entry is `api/index.ts`; `vercel.json` routes incoming paths to it, requests a 60-second function budget and pins the intended single region `sin1` near the Singapore database. The existing package engine remains Node >=22 <23. Account/region availability and actual runtime selection must be confirmed before deployment.

The first hosted build at source `f9fc82b` completed Node22/pnpm and `build:vercel`, then failed with `STATIC_BUILD_NO_OUT_DIR` because `public` was absent. The configuration now explicitly sets [outputDirectory](https://vercel.com/docs/project-configuration/vercel-json#outputdirectory) to `public`, tracked by an empty `.gitkeep`. This directory intentionally contains no static application content; the API remains the native function entry. Keep source, server, test and compiled files outside this static output. The next hosted build must verify the emitted function and static artifact before runtime acceptance continues.

Every invocation requires both `DSUC_VERCEL_PILOT=enabled` and `NODEJS_HELPERS=0`. Neither opt-in is automatically set by repository configuration. Missing gates or incomplete configuration return a sanitized 503 before initializing Privy or a database pool. Supply `DATABASE_URL`, `DATABASE_CA_CERT` when required, `PRIVY_APP_ID`, `PRIVY_APP_SECRET` and exact approved `CORS_ORIGINS` through the separately approved secure provider environment. Configuration errors never return their values.

[Vercel's advanced Node configuration](https://vercel.com/docs/functions/runtimes/node-js/advanced-node-configuration) specifies `NODEJS_HELPERS=0` for environments where helpers should be disabled. Official helper source reads, serializes and restores the body; helpers do not necessarily discard stream bytes. Disabling them keeps their body buffering/parsing from running before DSUC's bounded raw ingress. No unverified `bodyParser` export is used.

The handler passes the original native request/response unchanged: URL, query, raw body stream, headers and socket. It does not trust client-supplied original-path or matched-path headers. A rewrite's browser URL remaining unchanged is **not proof** that the native function receives the same `req.url`; hosted path delivery is an explicit acceptance gate below.

## Application header budget

Hosted front-door review for issue #143 confirmed that a 24KiB header could reach `/health` successfully when the function bypassed the standalone server's native 16KiB parser limit. The application now bounds the aggregate header block before origin, identity, account/database or route work. The budget is 16,384 bytes of the application-visible `rawHeaders`: UTF-8 name bytes, `: `, UTF-8 value bytes and CRLF for each pair, plus the final CRLF; the request line is excluded. The count is incremental and never joins untrusted header values into a large string.

This is a conservative canonical representation of the delivered headers, including any proxy-added fields. It does not reconstruct whitespace or encoding normalized by an upstream parser/proxy. Oversized input returns sanitized `431 invalid_request` without logging or returning header values or tokens. Existing 64-pair, duplicate-header and malformed-target checks retain their behavior, and the standalone native parser guard remains enabled. Local regression uses a 64KiB native parser to prove the application rejects 24KiB and aggregate small fields, accepts exactly 16,384 canonical bytes, rejects one byte more and retains normal behavior. The coordinator must redeploy the reviewed source and rerun the failed hosted case.

## Lifecycle and connections

`createApp` now returns its full request Promise. The native server may continue ignoring that return value as before. The function adapter both awaits it and registers that same work with `waitUntil`, including when a response deadline ends HTTP before already-started work settles. This does not cancel SQL, guarantee rollback after a provider termination, or extend the platform's hard execution limit.

One lazy app, identity verifier and pool are reused per warm module instance. The pilot pool has `max=1`, 5-second idle timeout and 5-second connection timeout. [The pinned `@vercel/functions` helper](https://vercel.com/docs/functions/functions-api-reference/vercel-functions-package) attaches pool cleanup to request lifecycle. Version `3.11.3` was verified against the package registry and supports Node >=20. An idle cleanup wait can extend invocation lifetime; measure actual consumption. Render's pool defaults remain max10/idle30s/connect5s, and its server/shutdown entry is unchanged.

TLS certificate verification, host-override rejection and `search_path=dsuc,pg_catalog,pg_temp` remain in place. Transaction clients still span BEGIN, row/advisory locks, business writes, audit and COMMIT/ROLLBACK. Queries do not introduce named prepared statements. The coordinator independently performed a bounded read-only probe against the existing transaction pooler on port6543: TLS, restricted role, private context and transaction advisory serialization passed. That observation does not prove every future pooling/session/load behavior or change the live connection URL.

Rate-limit Maps and in-flight counters remain per app instance. Multiple instances multiply their budgets; restarts reset them. Socket-peer budgets remain coarse behind proxies, and arbitrary forwarded headers remain untrusted. PostgreSQL-backed Playground submission quotas and history continue to apply across instances. Shared fleet admission/rate enforcement is a separate acceptance requirement.

## Local verification

Run the API workspace's `lint`, `typecheck`, `build`, `typecheck:vercel` and `build:vercel` scripts. The adapter build uses `tsconfig.vercel.json` and writes under ignored `dist/vercel`. A targeted test compiles the native entry, so existing API test CI also validates its type surface.

`vercel-adapter.test.ts` exercises explicit gates before initialization, warm app reuse, fixed/chunked UTF-8 bodies, unchanged local raw paths/query, header-spoof refusal, origin/auth/size denials, delayed success, outstanding work after an HTTP deadline, configuration and pool bounds, TLS/private context and unchanged Render defaults.

`vercel-persistence.test.ts` creates a disposable loopback UTF8 database through the canonical Supabase CLI and a transient local LOGIN inheriting `dsuc_api`. It uses the real small attached pool and authenticated HTTP routes with an **injected fixture identity verifier**. It verifies persisted profile changes, validation/RBAC/locked-account refusal and connection reuse, then drops its own database/login. It does not establish real Privy token verification, OAuth or hosted Vercel behavior. The canonical API test runner requires a loopback database target; never point it at hosted staging or production.

## Hosting and release gates

Official [Hobby plan](https://vercel.com/docs/plans/hobby) facts checked for this pilot: 4 active CPU-hours, 360 GB-hours provisioned memory and 1 million function invocations per month. The [Functions limits](https://vercel.com/docs/functions/limitations) provide a 300-second maximum duration on Hobby, 2GB memory / 1vCPU and one function region. This pilot requests 60 seconds. A read-only browser snapshot on 2026-11-21 verified that `lilzahs-projects` uses Hobby. Its shared Last 30 Days view showed active CPU 39m4s / 4h, provisioned memory 19.8GBh / 360GBh, Fast Data Transfer 2.4GB / 100GB and CDN requests 104K / 1M. These are rounded historical team-wide observations, not current or future remaining-capacity guarantees; CDN requests do not establish function-invocation usage. The earlier account API 403 limited that metadata path and does not negate the browser plan verification. Refresh actual plan/usage and availability of the intended [Singapore region](https://vercel.com/docs/functions/configuring-functions/region) before creating any pilot project. Review current terms and quota-exhaustion behavior at that time. Functions can scale to zero and cold-start; no latency or unlimited-free guarantee is made.

A separately approved hosted pilot must verify:

1. Refresh the browser-verified account plan/usage; confirm Node22, Fluid/lifecycle support, `sin1`, the one-function artifact, both gates, raw helpers disabled and all relevant environment scopes. Confirm real build/bundling and platform front-door header/body protections.
2. Delivered native paths/method/query for `/health`, `/me`, `/admin/users`, `/%61dmin/users` and encoded/duplicate query values. Capture sanitized observations from real requests, without adding a client-controlled path override to make tests pass.
3. Real Privy bearer verification and session bootstrap, approved FE CORS/OPTIONS, current locked/demoted account denial and PostgreSQL persistence through the proposed host. Existing Render/FE real-login acceptance remains separate evidence and is not a Vercel result.
4. Connection context and lock/audit correctness under the actual pooled endpoint, two function instances, checkout queues, warm reuse, DB idle disconnect/restart and scale-down. Observe connection count and consumption with max1 per instance; it is not a fleet cap.
5. Ordinary 15s and submission 30s app deadlines, 3s DB health, the 17s external grader exchange, response-close with outstanding work and platform hard termination. The trusted isolated grader and devnet proof chain still require their own infrastructure and release acceptance.
6. Measured cold and warm end-to-end latency, quota usage and rollback to the existing API before changing traffic. Keep the production mock/release and DNS decisions with their owners.

This PR neither deploys a provider project nor changes the live API host, secrets, database schema, Frontend or production traffic. No keep-alive schedule is included.
