# Free staging shutdown boundary

The API uses a fixed **25-second application shutdown budget**. On SIGTERM/SIGINT it stops accepting HTTP connections, waits for active HTTP responses, then closes PostgreSQL pool admissions. The same deadline covers both stages. Expiry closes remaining HTTP connections and exits unsuccessfully; it does not prove an already-started database mutation was cancelled or rolled back.

Render documents a **30-second default** between SIGTERM and forced SIGKILL. The 25-second application budget leaves five seconds of headroom. [Render deployment and graceful shutdown documentation](https://render.com/docs/deploys#graceful-shutdown).

Deployment compatibility handoff, 20/11/2026: the operator's request for a 40-second shutdown delay on DSUC's existing Free staging service was rejected with HTTP 400, `max shutdown delay is not supported for free tier services`. No service-plan upgrade was performed. Generic documentation describing a longer configurable delay does not establish that the current plan supports it. Leave the provider's Free default in place; do not repeatedly attempt the rejected setting or change plans without cost approval.

## Long-request limitation

The normal submission response deadline remains 30 seconds. **A 25-second termination budget cannot guarantee completion of every submission during a deployment or restart.** This fallback makes application shutdown fit the existing Free infrastructure; it is not acceptance of a long-running production grader.

The trusted deployed grader/program and official-test release gates remain separate. If a request is interrupted, inspect persisted submission/attempt/progress/audit state before retrying. Use only the domain's supported retry procedure; do not assume a missing HTTP response means no write happened, fabricate a pass, reset an attempt or repeat a mutation automatically.

Before enabling production grading, obtain approval for any required provider plan/cost changes, verify a supported provider grace window and align the reviewed application budget below it. Then exercise real grading across a deployment/restart with a dedicated approved fixture and confirm resulting persistence and retry behavior. A future longer timeout requires an explicit configuration/code review; there is no environment override that silently assumes the Free service has changed.

## Verification scope

Deterministic timer tests verify the actual default expires at 25 seconds and invalid override values fail before shutdown starts. Existing real HTTP tests retain the two-phase handler's late database access until HTTP drains and enforce a bounded failure for stuck work. Full PostgreSQL tests and exact-head CI remain required. These local tests do not demonstrate a Render deployment/restart, real Privy session, paid-plan capability or trusted production grader.
