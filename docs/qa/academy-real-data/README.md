# Academy real-data release boundary

Academy catalog, course, lesson, test and certificate views read API responses. An empty published catalog stays empty; no default track, course, lesson or exercise is inserted. Previously stored mock catalog/progress/badge state is not read by these views. The existing API transport owns mode selection and authentication.

## Changes

- Catalog track failures are visible and retryable independently of successful course data. An empty catalog no longer claims that mentors are currently preparing lessons.
- HOME Academy distinguishes failed reads from successful empty lists. Retry refetches both endpoints; successful API data remains visible when the other endpoint fails, without invented progress.
- HOME and Academy retries use a hook refresh key and keep the exact contracted request URLs. No cache-busting query is added. Pending refreshes hide stale data/errors, and an older response cannot replace a newer read.
- Server certificate metadata imports sample certificates only inside the explicit development mock branch. Production uses the public certificate API or returns no certificate; a 404, outage or malformed response never becomes a sample certificate.
- The mock grading route imports its grader only after the development/mock guard and request validation. Production returns 404 before loading grading content, including when a mock flag was supplied.
- Eleven demo images/PDFs moved unchanged from `public/images/mock` to `test/fixtures/media/mock`. Their legacy URLs are served by a closed-list route only in explicit development mock mode; production/API=0 returns 404 without reading files. No landing asset or shared catalog mapping changed. `mock-media-inventory.json` records every asset's byte count and SHA-256.
- The simulated Playground editor is a separate module loaded only outside production with explicit mock mode. In real mode, missing IDs, loading, 403, 404 and errors retain their existing states. Even a valid exercise response does not enable execution, wallet creation, airdrop or submission. The real view uses the existing unavailable-message layout.
- Exercise parsing rejects non-devnet data instead of relabeling it. Submission results require actual integer counts and a valid server timestamp; missing values are not replaced with zero/current time, and contradictory acceptance is rejected.
- Lesson answers and test reviews retain the user's answer and server outcome but discard solution keys and explanations defensively. This does not grade answers in the browser.

Certificate enablement, course/chapter access, timing, attempts, completion, official grading and issuance remain server-owned. Existing explicit `certificate.enabled=false` behavior is retained. A final test pass does not manufacture a certificate.

## Playground integration blocker

The backend documents that the approved deployed devnet program, reviewed official test manifest, trusted worker/broker and positive/negative devnet E2E remain outstanding. The current exercise contract has no trusted-grading readiness signal. A syntactically valid exercise alone does not establish those prerequisites, so this release keeps real execution closed. No worker is provisioned and no new configuration or readiness contract is invented here. Opening execution later requires a separately approved, verified integration.

The frontend does not inspect the database or seed business data. Backend owns the actual empty-database audit, publication policy and trusted grading readiness.

## Verification

`academy-real-data.test.tsx` covers empty/error/loading/retry and partial API responses with poisoned persisted mock data; Playground missing/loading/denied/not-found/unavailable/valid-response states without execution; answer-key redaction; devnet enforcement; and submission-result integrity. `certificate-server-real.test.ts` checks API-only production certificates, no sample fallback on 404/outage, malformed-code handling and explicit development fixtures. Existing certificate-policy tests cover enabled=false and absence of a certificate at complete progress.

`mock-academy-route.test.ts` and `mock-media-route.test.ts` check that real/production requests never load grading or filesystem fixtures, including a production mock flag, and that development fixtures still work without changing their bytes. Unknown and traversal paths are denied before filesystem access.

After a clean production API=0 build, run `node test/academy-release.check.mjs` from `apps/web` to inspect emitted server/static JavaScript, file traces and public assets. It fails on demo state keys, sample certificate/exercise data, mock grading exports or traced fixture files. With that compiled app running locally, `ACADEMY_RELEASE_HTTP=http://127.0.0.1:3521 node test/academy-release.check.mjs` also verifies all eleven legacy media URLs and mock grading return 404. These checks record artifact/HTTP JSON evidence; they do not use a hosted app.

`academy-real-data.browser.mjs` uses the existing loopback HTTP API fixture with API mocking disabled and the development test-session configuration. It checks desktop/mobile loading, empty/error/retry, absent course/lesson/test/exercise responses and unavailable real execution with poisoned mock storage. It records scoped screenshots, serious/critical axe results and unexpected business/mock-asset/RPC requests.

The existing Academy (`57:2`) and HOME Academy (`45:765`) Figma frames were read before UI edits. The recorded Playground node `94:1618` could not be found through design context or screenshot tools; its existing message component is reused without a new design or asset change.

Hosted authenticated API/DB acceptance, actual worker execution and personal-browser acceptance are separate from local fixtures and remain outside this patch's evidence.

## Validation checkpoint

The clean release build and artifact/HTTP evidence use code commit `31def932e928b23346693c7008f47be17c8e969d` on base `bc13121398fd9b9790e4963e86b9645714e15d1c`, including transport cutover #137. The build ID is `HrMFbnKXBEx9bOiNBE6Pa`. Later evidence-only commits do not change runtime code.

- Frozen install, workspace lint/typecheck and all 591 web unit tests passed. The subsequent harness/scanner files passed focused lint; the final production build also passed TypeScript. The rebase from main #137 onto the later backend documentation-only commit preserved every patch.
- API=0 browser checks passed at 1440/390. Ten screenshots were visually inspected. There were no page errors, unexpected business mutations, mock asset/RPC requests, undocumented refresh queries, serious/critical axe violations or horizontal overflow.
- The existing 12-case HTTP smoke run completed successfully. Its retained last-run result reports no failed tests; the process handle/final console were unavailable after the session interruption, so the successful run was not repeated.
- The initial 64-case accessibility run had 58 passes, two existing mobile keyboard skips and four certificate metadata failures. Those failures exposed the old production harness's reliance on sample certificate imports. The harness now runs its guest build with API=0 against a separate public loopback certificate fixture, including SSR metadata and browser reads. No runtime guard was relaxed and no test was removed. After the 20-case guest rerun passed (18 passes, two existing skips), a fresh full `pnpm --filter web test:a11y` run completed on `eac515d61a645578b476eb1d11905cc574f8c59a`: **62 passed, two existing skips, zero failures in 2.6 minutes**. This is the complete final-harness run, not an aggregate of subsets. Its raw [full log](a11y-final.txt), [summary](a11y-final-results.json) and [last-run metadata](a11y-final-last-run.json) are retained. The original process handle expired after the session limit; the complete log and passed metadata were recovered without repeating successful tests.
- A clean production build with API=0, the verified onrender API URL and supplied public app ID passed, including all 35 static pages. The artifact scan inspected 554 emitted JavaScript files and 38 NFT traces with no targeted demo/grader markers or fixture traces. `public/images/mock` is absent. This is a bounded inspection of the emitted artifacts, not a claim about hosted release acceptance.
- The same compiled app ran only on loopback port 3521. All eleven legacy media URLs and POST `/api/mock-academy` returned 404. Build/source IDs and exact statuses are retained in the release JSON reports.

The production guest test harness uses `e2e/certificate-api.mjs` and `e2e/fixtures/certificates.json`; these are test-only API responses, not production seed data or runtime imports. Existing signed-in development fixtures remain development-only.

All local validation servers were stopped, this worktree's generated `.next` cache was removed and the shared mutex was released. Source, fixtures, images and validation reports were retained; no other worktree's cache or data was removed.

| Case | Desktop 1440 | Mobile 390 |
| --- | --- | --- |
| Empty catalog | [Image](catalog-empty-1440.png) | [Image](catalog-empty-390.png) |
| Catalog errors | [Image](catalog-error-1440.png) | [Image](catalog-error-390.png) |
| Empty HOME Academy | [Image](home-empty-1440.png) | [Image](home-empty-390.png) |
| HOME Academy error | [Image](home-error-1440.png) | [Image](home-error-390.png) |
| Unavailable real Playground | [Image](playground-unavailable-1440.png) | [Image](playground-unavailable-390.png) |
