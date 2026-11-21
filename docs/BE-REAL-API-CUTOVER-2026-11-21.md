# Real API cutover checkpoint — 2026-11-21

Tracking #134 and #68. Main before this checkpoint: `8c031670486d95fe2d4ce3479fe2bed70f129122` (#133 data audit and #135 access/domain readiness). Fetch current GitHub/provider state before continuing. This is a checkpoint, not production acceptance.

## Completed infrastructure changes

- Existing Supabase project remains `qhjlstvpybbkzfcojthg`, Singapore, Free, with the four canonical migrations recorded in #127. No new project, schema change, seed, reset or business-data deletion.
- Existing Render service `srv-dbvjvnf40ujc73dvkov0`, workspace `gimmeidea-test`, remains Free Singapore, one instance, autoDeploy off. LIVE deployment `dep-dc07n8mtlv9c739d05rg` at `4fb7930c5244db54af15bfb49c11b40933023387`. Only CORS was merged into existing environment variables, retaining all other keys. Exact staging/public/Admin origins pass; foreign origin is denied.
- The FE browser owner verified Hobby workspace custom-domain usage **0/2 before creation**, then attached only `api.dsuc.website` to this service. Dashboard later showed **Verified / Certificate Issued**. The onrender hostname stays enabled for staging and rollback. No paid plan or new worker was created.
- Backend read the complete five-record Vercel zone and found no explicit api record. The baseline contains apex/wildcard ALIAS and three CAA records. It was backed up privately. Only **api CNAME → dsuc-website-api-staging.onrender.com, TTL60** was added, record **`rec_0aa3cec99bc1f81300d96be5`**. Readback contains exactly the original five records plus this new record; unrelated records were not edited.
- Both authoritative nameservers and Google/Cloudflare DNS-over-HTTPS return the new CNAME and Render IPv4 chain; no AAAA address. No CAA or wildcard rewrite was required.

## Verification boundary

**10/10 canonical-host checks passed using the freshly resolved Render edge address while retaining strict CA and hostname verification**: health/public stats/partners/departments200, three exact-origin preflights204, unapproved origin403, missing-bearer me/admin401. No TLS verification bypass, Authorization token or business write was used.

Earlier, the machine resolver cached old Vercel addresses; no DNS settings, hosts file, proxy or browser state were changed. On the next continuation, ordinary DNS resolved Render correctly and normal HTTPS health returned200 after43.492s. A separate normal-DNS strict-TLS run then passed the same10 checks. DNS/TLS/public/denied behavior is now verified through the normal hostname; that cold-request latency is still a real Free-tier limitation. Do not transfer historical FE21 checks or claim positive authenticated/browser acceptance. FE controls any API_URL rollout; onrender remains the fallback.

## Identity and Admin gate

Official Privy server lookups verified the exact owner-approved Google OAuth account and provider subject; private DID is outside Git in a0600 secret file. The initial API check had no matching user row and no administrator. After the legitimate FE staging login, a fresh check found exactly one active Community row matching the server-verified Google account and zero existing administrators. No account import or placeholder was created.

The FE operator added the two specifically approved Privy origins, staging and Admin, and confirmed persistence before normal sign-in. The FE real login loaded HOME/Profile through its API session. Backend then repeated trusted Google identity verification and ran the merged first-admin CLI with restricted runtime credentials and explicit confirmation. Post-verification confirms member/president, positive membership number and exactly one bootstrap system audit with null human actor. FE reloaded the real Google session on staging8c03167: Profile showed DSUC membership, the user menu exposed Admin, the Admin shell showed the president role, and the users page loaded the one real owner account as Member/PRESIDENT. Reload retained the session and role. This verifies persisted membership and browser Admin/users read; the Audit route on that FE build is still a placeholder, not accepted Audit UI. No DID/token was exported and no email-based authorization rule was added to application code. Do not rerun the grant: an administrator now exists.

## Free-only decision and new research

The owner **did not approve** the proposed$7/month always-on API plan. Keep Render and database Free. Free Render can sleep after15 idle minutes and take about a minute to restart; it does not satisfy a promise of smooth cold requests within the frontend15s timeout. Do not use artificial keepalive.

Current research priority is a Vercel Functions Node22/Fluid adapter retaining the existing API contracts, Privy authority, PostgreSQL transactions and Supabase database. This is research/isolated prototype scope only: no API DNS switch, frontend environment change, paid project or production migration. Verify actual account plan/quotas, raw Node request handling, invocation lifetime, pg pool lifecycle/search_path and concurrency/rate-state behavior. Do not promise zero cold starts or production safety from a local happy-path adapter.

## Ownership, rollback and continuation

FE owns browser, apps/web, frontend/Admin domain and environment, no-demo UI, Figma404 and Admin consumers. Backend owns API/Supabase/first-admin/CORS and API DNS. DB audit worker completed #133; domain worker stopped before reporting and its remaining documentation was completed under #135. A read-only Backend worker now reviews serverless source compatibility. No schema worker is active; migrations remain single-owner.

For DNS rollback, remove only newly created api record `rec_0aa3cec99bc1f81300d96be5` if required, restoring baseline wildcard behavior. Do not replace the zone. Restore only the CORS key if reverting that policy; artifact rollback alone does not restore environment values. Never reset hosted PostgreSQL or replay uncertain mutations automatically.

Next: additional authenticated CRUD/persistence and Audit UI acceptance; free serverless feasibility report; FE real persistence/no-demo release. Production mock and API_URL are not changed by this Backend checkpoint. Actual isolated Playground worker/program/tests, authenticated E2E and backup/rollback release acceptance remain open.
