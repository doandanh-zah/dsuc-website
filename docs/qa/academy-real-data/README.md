# Academy real-data release boundary

Academy catalog, course, lesson, test and certificate views read API responses. An empty published catalog stays empty; no default track, course, lesson or exercise is inserted. Previously stored mock catalog/progress/badge state is not read by these views. The existing API transport owns mode selection and authentication.

## Changes

- Catalog track failures are visible and retryable independently of successful course data. An empty catalog no longer claims that mentors are currently preparing lessons.
- HOME Academy distinguishes failed reads from successful empty lists. Retry refetches both endpoints; successful API data remains visible when the other endpoint fails, without invented progress.
- Server certificate metadata imports sample certificates only inside the explicit development mock branch. Production uses the public certificate API or returns no certificate; a 404, outage or malformed response never becomes a sample certificate.
- The simulated Playground editor is a separate module loaded only outside production with explicit mock mode. In real mode, missing IDs, loading, 403, 404 and errors retain their existing states. Even a valid exercise response does not enable execution, wallet creation, airdrop or submission. The real view uses the existing unavailable-message layout.
- Exercise parsing rejects non-devnet data instead of relabeling it. Submission results require actual integer counts and a valid server timestamp; missing values are not replaced with zero/current time, and contradictory acceptance is rejected.
- Lesson answers and test reviews retain the user's answer and server outcome but discard solution keys and explanations defensively. This does not grade answers in the browser.

Certificate enablement, course/chapter access, timing, attempts, completion, official grading and issuance remain server-owned. Existing explicit `certificate.enabled=false` behavior is retained. A final test pass does not manufacture a certificate.

## Playground integration blocker

The backend documents that the approved deployed devnet program, reviewed official test manifest, trusted worker/broker and positive/negative devnet E2E remain outstanding. The current exercise contract has no trusted-grading readiness signal. A syntactically valid exercise alone does not establish those prerequisites, so this release keeps real execution closed. No worker is provisioned and no new configuration or readiness contract is invented here. Opening execution later requires a separately approved, verified integration.

The frontend does not inspect the database or seed business data. Backend owns the actual empty-database audit, publication policy and trusted grading readiness.

## Verification

`academy-real-data.test.tsx` covers empty/error/loading/retry and partial API responses with poisoned persisted mock data; Playground missing/loading/denied/not-found/unavailable/valid-response states without execution; answer-key redaction; devnet enforcement; and submission-result integrity. `certificate-server-real.test.ts` checks API-only production certificates, no sample fallback on 404/outage, malformed-code handling and explicit development fixtures. Existing certificate-policy tests cover enabled=false and absence of a certificate at complete progress.

The existing Academy (`57:2`) and HOME Academy (`45:765`) Figma frames were read before UI edits. The recorded Playground node `94:1618` could not be found through design context or screenshot tools; its existing message component is reused without a new design or asset change.

Hosted authenticated API/DB acceptance, actual worker execution and personal-browser acceptance are separate from local fixtures and remain outside this patch's evidence.
