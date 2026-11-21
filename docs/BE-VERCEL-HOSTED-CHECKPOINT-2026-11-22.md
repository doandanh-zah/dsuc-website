# Hosted API pilot checkpoint — 2026-11-22

Tracking #144, #143, #134 and #68. Main observed before this checkpoint: `aea9011cdc1cd58fa9aee0f684d01cb94e9f4c55` (#141). Fetch GitHub and provider state before continuing. Backend is not accepted for production.

## Infrastructure and source

The isolated Hobby project `dsuc-website-api-pilot` (`prj_icSND71qEnS2sZ010O3UwNLil3jM`) runs Node22 / Fluid in Singapore `sin1`, with a 60-second requested function budget. Its first build at `f9fc82b` completed compilation but failed because the static output directory was absent. Reviewed PR #142 added an explicit empty `public` output directory. The next deployment, `dpl_CcM59TmJz8vntCNaNCzyy7NS4V82`, reached READY at source `366ab00b89f8d2a951ecd773c505bbb673445eee` and served [the pilot alias](https://dsuc-website-api-pilot.vercel.app). After header fix #145, the current READY pilot is `dpl_5mWjNqvN3zJ9bJPiUvxDiwNKanrz`, source `a13962d49e6fca690fe9d7eae5cee6b79112e96a`, same project/region/alias. No production API domain moved.

Both required opt-ins are configured. Database and Privy credentials are sensitive production-scope variables on this isolated project; preview has neither credential. Its database URL uses the existing restricted runtime login through transaction pooler6543 with verified TLS. The only pilot CORS origin is `https://dsuc-website-staging.vercel.app`; denial of public/Admin production origins is intentional. No operator token or database administrator credential was installed on the API project.

Existing Render service `srv-dbvjvnf40ujc73dvkov0` stays Free in `gimmeidea-test`, autoDeploy off, source `4fb7930c5244db54af15bfb49c11b40933023387`, deployment `dep-dc07n8mtlv9c739d05rg`. [Canonical API](https://api.dsuc.website) and [onrender fallback](https://dsuc-website-api-staging.onrender.com) remain on Render; the api CNAME was not moved. Render retains session pooler5432. No paid resource, plan change or keepalive schedule was created.

The replacement Supabase project remains `qhjlstvpybbkzfcojthg` with the same four applied canonical migrations ending at `20261119190817_distinguish_system_audit_actors`. No migration, reset, demo seed or business-data deletion accompanied this pilot. Runtime max1 is per warm function instance, not a fleet-wide connection cap.

## Verified boundary

At 2026-11-21T15:18:55Z, source366/deploymentCcM59 passed 23 bounded normal-DNS, strict-HTTPS checks: four public SQL reads; missing/malformed bearer and encoded Admin denial; session requests without a bearer; approved preflight/public CORS and disallowed origins; raw and chunked UTF-8 body bounds; missing certificate; and refusal to expose source/compiled/package paths. Alias/source were checked around the run. No bearer was exported and this run made no authenticated business write. These results belong to that exact deployment.

An independent front-door review made 15 additional requests. Twelve were rejected as expected. A 24KiB header reached `/health` with200, demonstrating that the function bypassed the standalone Node parser's16KiB limit. Issue #143 owned the application-level fix, merged under #145 and now verified on the new deployment below. The old source was not retroactively marked as passing. Two other observations were an unfollowed308 for `//admin/users` and401 for identical duplicate Content-Length0. Neither alone establishes authentication bypass or request smuggling. No500 or sensitive error was observed in this bounded review. Do not add these runs into a single pass count.

At2026-11-21T20:28:58Z, new sourcea139/deployment5mWj passed25/25 affected strict-HTTPS checks: the original24KiB and aggregate-header cases now return exact sanitized431, and the previous23 public/denied/CORS/body/artifact cases remain correct. Alias/source/READY matched before and after. A separate independent4-request run confirmed24KiB431, health200, same-host Location `/admin/users` on raw//308 without following, and identicalCL0/me401. This documents actual normalization/auth denial, not a strict duplicate-framing policy or broad smuggling proof. Issue143 was closed only after these results. [Case metadata](qa/vercel-header-bound-2026-11-22.json) contains no bearer or business response data.

The first observed pilot health request took1132ms; warm samples were90–596ms. These are samples, not guaranteed cold latency or quota forecasts. Historical shared Hobby usage and limitations are recorded in [the adapter document](BE-VERCEL-ADAPTER-PILOT.md). No assertion of zero cold starts or zero database egress is made.

## Real identity and persistence

Before the Vercel pilot, the owner completed legitimate Google/Privy staging sign-in. The approved existing account was reverified through the Privy server API and then the first-admin CLI granted member/president with membership number1 and exactly one system bootstrap audit. FE reloaded the real session and read the Admin users list. Do not rerun bootstrap.

The owner selected the existing supported underscore handle. FE saved the owner-provided display name and handle through the authenticated UI. A strict-TLS read-only database check confirmed both values, active member/president status, membership number1 and `updated_at=2026-11-21T10:28:18.828Z`. Identity identifiers and credentials remain outside Git. Ordinary profile name/handle updates currently create no audit-update row; only the first-admin system event is proven here. No audit was backfilled.

The prior empty23-business-table snapshot in #133 is historical: the legitimate owner and bootstrap audit now exist. Public content can still legitimately be empty. Do not seed departments to hide a Frontend fallback bug.

FE completed the owner-approved real-browser window with the pair unchanged: staging `1ec96db` / `dpl_EHyqFyVWTfrSQsfiGtb5DkSbV8tv`, API `366ab00` / `dpl_CcM59TmJz8vntCNaNCzyy7NS4V82`. The actual Google session loaded Profile, saved a reversible spacing change in the owner's name, read it back in the editor, restored the exact owner-provided name/handle, and retained it after a full Profile reload. The Admin users page read the real owner as member/president. No bearer was exported, role changed or demo account seeded. A stale Members tab showed a blank screen; a fresh tab and subsequent Profile reload worked. Its cause remains unverified and belongs to FE follow-up, not an asserted API failure.

After that window, Backend independently used `BEGIN READ ONLY` through verified TLS: exact name/handle matches, active member/president, membership number1, fresh `updated_at=2026-11-21T20:21:15.434Z`, one bootstrap system event and zero ordinary profile-update audit events. There were no Backend profile/audit writes. A bounded15-minute error/fatal runtime-log count query returned no groups; this is not a complete HTTP-status log or proof of no runtime failures. The token and browser remain FE-owned. This proves those specific positive pilot flows, not all75 reviewed operations or the remaining pooling/lifecycle/security gates.

After the header deployment, FE performed a separate authenticated read-only browser check: full reload of Admin users still read the actual owner, correct name/handle and member/president#1. FE alias before/after was `dpl_6jYx1dZ7YKWAK5vj5swnBjvJv1Ts`, API alias before/after was `dpl_5mWjNqvN3zJ9bJPiUvxDiwNKanrz`, both source `a13962d49e6fca690fe9d7eae5cee6b79112e96a`. Backend independently confirmed the FE deployment was READY on that source in the staging project. No new Profile write or network/access-log HTTP-status capture was performed. This closes the narrow fresh-token read regression without reattributing the earlier write to the new source.

## Ownership and continuation

| Session | Branch / issue / PR | Actual state at this checkpoint |
|---|---|---|
| BE-05 | `be/header-byte-bound` / #143 | PR #145 merged at a13962d; exact-head CI204/204; now local restore drill #146 on be/db-restore-drill |
| BE-02 | independent review of #143 | Completed exact-head dac1f45 review with24/24 independent target checks and no actionable finding |
| QA-01 | #144 hosted review | Completed15 original requests and separate fresh-pin4-case retest; no source/provider/data mutation |
| Backend lead | `be/vercel-hosted-checkpoint` / #144 | This checkpoint; provider deployment and final verification remain coordinated here |
| Frontend lead | #140 and #141 merged | Owns real-browser QA, Frontend source/environment/aliases and live Admin-domain/OAuth/release acceptance |

During the owner-approved browser QA window, keep API alias/source and main unchanged so no deployment invalidates its pins. FE confirmed the window ended and released the hold. PR #145 was reviewed at exact head dac1f45c94c146d1a495dfcbe736261acd123312, passed PostgreSQL CI204/204 with no skips, and merged at a13962d49e6fca690fe9d7eae5cee6b79112e96a. The isolated pilot then reached READY at deployment5mWj/sourcea139 and passed the hosted retests recorded above;143 is closed. Keep canonical API DNS on Render. Earlier smoke results must not be relabeled as results from the new source.

Remaining release gates include real-token/persistence acceptance on the new host, pooled transactions/audit under real function lifecycle and multiple instances, deadline/termination behavior, quota observation and rollback, and combined FE acceptance. The75/77 reviewed handler inventory remains distinct from actual positive live endpoint coverage. Both Playground operations remain PARTIAL until an approved isolated worker, deployed devnet program and official tests are available; no untrusted code runs in the HTTP API.

Rollback of the pilot means returning only the staging Frontend API_URL to the existing Render API and checking the corresponding Frontend deployment. Coordinate this with FE; Backend must not mutate FE aliases or environment. Keep the existing database and Render credentials/service unchanged. Do not reset PostgreSQL or automatically replay uncertain mutations. Production mock remains enabled until its release gates are satisfied.
