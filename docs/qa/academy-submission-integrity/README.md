# Academy question and submission integrity

Lesson parsing retains every valid question; test parsing retains every valid choice. Passing a final test no longer implies that a certificate exists: the result card links to the course for its conditions and server-provided status. Course-level `certificate.enabled=false` behavior is unchanged.

## Submission behavior

- Saves run sequentially. Submission waits for an active write and all newer edits to be acknowledged.
- A failed save blocks manual submission and keeps the answers available for editing and an explicit retry.
- Once a submit request has been sent, edits remain frozen even if its response is lost. An explicit retry requests the result for the same attempt; server idempotency remains authoritative.
- At the deadline, no new answer writes start. An active write is awaited, then submission requests grading of persisted answers only. The notice explicitly excludes unsaved edits.
- A failed timeout submission does not retry automatically every second. The existing retry control requests the result again without writing late answers.

## Regression checks

`apps/web/test/academy-submission-integrity.test.tsx` exercises 21 rendered lesson questions, the last of 7/20 test choices, failed-save/manual retry, overlapping saves and newer edits, duplicate clicks, keyboard/pointer editing locks, lost submit responses, unmount, exact deadline handling, timeout failure/retry and neutral certificate copy. Existing certificate-policy tests cover explicit false, optional omission and earned certificates.

`apps/web/test/academy-submission.browser.mjs` uses the existing HTTP fixture and development test-session configuration. From `apps/web`, start `node e2e/api-server.mjs` on loopback port 3410, then start the web development server on 127.0.0.1:3411 with the same local-only environment as `playwright.api.config.ts`. Run:

```sh
node test/academy-submission.browser.mjs
```

The runner overrides only local fixture responses. At 1440 and 390 it checks the last lesson question, the twentieth test choice, failed-save submission blocking, retry, neutral certificate copy, disabled certification on the course, and timeout result recovery without repeated writes/submissions. Screenshots and `browser-results.json` record these local cases.

## Validation checkpoint

On base `921fff36649cff8efc49ab1184e83e8cc12bd146`:

- Frozen install, workspace lint and typecheck: passed.
- Web unit suite: 416 passed, including 16 new behavioral regressions.
- Accessibility and existing flows: 62 passed; 2 existing mobile keyboard skips.
- Existing HTTP smoke suite: 12 passed.
- Production build with the supplied public app ID and `NEXT_PUBLIC_API_MOCK=1`: passed.
- Separate browser regressions: all 6 cases passed across 1440/390 with no JavaScript errors or horizontal page overflow. Each timeout case has one automatic submit plus one explicit result retry; no extra writes occur after expiry.

Screenshots were visually inspected against the existing test/result layout. No token, layout or static asset changes were made.

After rebase onto `88cec168cc5059fb15f8750d57208930f4e24210`, workspace lint/typecheck and all 450 web unit tests passed. The only intervening web files were the opt-in staging build configuration, its script and 34 tests; Academy runtime code and dependencies were unchanged. Browser, accessibility, HTTP-smoke and build evidence above remains tied to the earlier base and was not rerun for those build-configuration-only changes.

## Acceptance boundary

Real Academy staging: **NOT RUN**. No real auth token, account creation, hosted data writes or certificate issuance were used. The production build keeps `NEXT_PUBLIC_API_MOCK=1`; internal mock-off flags are used only for loopback fixture checks. Backend authorization, grading, clock enforcement, certificate issuance/idempotency and public verification privacy still need their separate acceptance.
