# Real API domain and access readiness — 2026-11-20

Tracking [#134](https://github.com/doandanh-zah/dsuc-website/issues/134), release acceptance [#68](https://github.com/doandanh-zah/dsuc-website/issues/68). This checkpoint supersedes the API deployment pin in #127. It does not establish authenticated browser acceptance or production release.

## Verified API and CORS deployment

Existing service only: `srv-dbvjvnf40ujc73dvkov0`, workspace `gimmeidea-test` / `tea-d4jc0iqli9vc738c8gq0`, Free Singapore, one instance, autoDeploy off, health check `/health`. No plan, database, worker, unrelated service or frontend configuration change.

The requested CORS key was updated through the Render connector with merge semantics (`replace=false`), preserving other environment variables. This triggered deployment **`dep-dc07n8mtlv9c739d05rg`**, source **`4fb7930c5244db54af15bfb49c11b40933023387`**, verified LIVE. No additional deploy was triggered manually.

Actual HTTP checks after deployment:

| Request | Result |
|---|---|
| `GET https://dsuc-website-api-staging.onrender.com/health` | 200, JSON identifying `dsuc-api` |
| OPTIONS `/me`, origin `https://dsuc-website-staging.vercel.app` | 204, exact matching allow-origin |
| OPTIONS `/me`, origin `https://dsuc.website` | 204, exact matching allow-origin |
| OPTIONS `/me`, origin `https://admin.dsuc.website` | 204, exact matching allow-origin |
| OPTIONS `/me`, unapproved origin | 403, no allow-origin |

Preflights requested GET with `authorization,content-type`. They establish CORS behavior, not token validity, Admin authorization, successful business writes or frontend rollout. Keep FE on the verified onrender URL until the custom API domain passes its own gates. Historical 21/21 FE smoke at API d235 / FE5c65 is not transferred to this new deployment.

## api.dsuc.website is not ready

Read-only observations:

- Authoritative nameservers are `ns1.vercel-dns.com` and `ns2.vercel-dns.com`.
- Authoritative A answers for `api.dsuc.website` are `216.198.79.1` and `64.29.17.1`, TTL1800. No CNAME or AAAA answer was returned. An unused sibling label returned the same A answers, consistent with a wildcard/default answer; DNS lookup alone does not identify an editable record ID.
- Vercel project-domain inventory for the apex lists `dsuc.website` and `www.dsuc.website`, not `api.dsuc.website`.
- HTTPS `/health` on `api.dsuc.website` failed with connection reset, rather than the verified API response. Do not mark TLS or routing ready.
- Existing task-local Render CLI authentication expired; read attempts returned401. The connector still supports service/env/deploy operations but has no custom-domain inspection or mutation tool. No credential was printed, extracted from browser storage or regenerated.

The browser owner is the FE orchestrator; Backend will not control the browser concurrently. Current Render custom-domain association and workspace allowance require Dashboard inspection or renewed approved operator access before a safe mutation.

## Custom-domain execution and cost gate

[Render's current custom-domain documentation](https://render.com/docs/custom-domains) specifies two included domains on Hobby, fifteen on Pro and twenty-five on Scale. Each domain beyond the workspace allowance costs **$0.25/month**; automatic TLS is provided. This is provider policy, not proof of the current workspace's unused allowance. Under the owner's free-only instruction, do not attach a billable domain or change plans without approval.

When actual allowance and target service association are verified:

1. Inspect all existing DSUC service domains and the workspace allowance. Attach only `api.dsuc.website` to the verified existing API service when the marginal cost is confirmed zero. Preserve the onrender hostname.
2. Read and back up exact current Vercel DNS records and TTLs, including whether the answer comes from wildcard/default routing. Do not replace the whole zone or infer record identity from public resolution.
3. Apply only the scoped `api` CNAME to the exact Render-provided target, expected `dsuc-website-api-staging.onrender.com`; confirm the actual target in Render first. Preserve apex, www, admin, mail, verification and unrelated records. If a conflicting explicit api record exists, change only that record after recording its rollback value.
4. Verify the domain in Render, wait for DNS/TLS issuance, then check certificate hostname/chain, `/health` JSON, allowed and disallowed CORS, missing-token401 and browser access. An accepted DNS edit alone is not success.
5. FE owns API_URL deployment and Admin host routing. Send exact API hostname/source/deploy evidence before FE switches its environment. Recheck authenticated flows after cutover.

## Identity and real data boundary

The owner explicitly requested Admin for their Google account. Backend verified the exact Google OAuth linked account and provider subject through authenticated official Privy server lookups. The target DID remains in a local private0600 file, never Git/chat/FE constants. At that check, the hosted API had zero matching account rows and zero administrators. No import, placeholder account or hosted grant was executed.

A legitimate browser login and `POST /auth/session` must create the existing API user first. Then reverify the Privy target and active database row, execute [first-admin bootstrap](BOOTSTRAP-FIRST-ADMIN.md) with the restricted runtime role, and verify role/member number plus system audit. The user approval is for that exact Google principal; it is not an email-based authorization rule in application code. Browser `/me` and Admin HTTP acceptance remain required after the grant.

[Read-only data audit](BE-REAL-DATA-AUDIT-2026-11-20.md) records all23 business tables empty at its own timestamp, plus one internal guard. No stored demo rows were found to delete. Do not seed courses/content or treat this historical snapshot as permanently current.

## Rollback and remaining gates

Before switching a frontend API_URL, retain the verified onrender URL as the immediate routing fallback. DNS rollback restores only the exact saved api record or removes a newly created api CNAME if no explicit record existed. Preserve other DNS records. CORS currently permits the three approved exact origins; preserve staging during any later restriction. Roll back only the requested key through merge semantics, never replace unrelated secrets.

The previous API artifact is d235 / dep-dbvlb1g8v5cc73b1b5s0. A code rollback does not necessarily restore environment variables; inspect both. Never reset the hosted database, edit applied migration history, replay uncertain mutations automatically or downgrade privileges to make a test pass.

Outstanding: authorized Privy origin action and real test session, existing-user Admin grant/browser acceptance, custom-domain allowance/association/DNS/TLS, FE no-demo and Admin consumers, authenticated persistence, backup/restore and release rollback rehearsal. Playground remains fail closed without an approved isolated worker/program/tests; no paid worker was provisioned. Production mock is not switched by this Backend change.
