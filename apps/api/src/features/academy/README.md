# Academy publication and grading

The Academy module implements fourteen operations in the current contract. Tests inject an identity verifier only; domain queries, transactions, attempt state, grading and certificate persistence use PostgreSQL. This does not establish live Privy authentication or HTTPS staging acceptance.

## Immutable published content

`courses.published` contains the public `CourseDraft` metadata and a private `_academy` object:

```text
_academy: {
  version: 1,
  level: beginner | intermediate | advanced,
  mentor: {handle: string|null, display_name: string} | null,
  tags: string[],
  prerequisites: courseSlug[],
  lessons: { [lessonId]: { content: LessonContent, questions: PrivateQuestion[] } },
  tests: { [testLessonId]: {
    description: string|null, time_limit_minutes, pass_percent,
    max_attempts, cooldown_minutes, is_final, questions: PrivateQuestion[]
  } }
}
```

A private choice/text question has `id`, `type`, `prompt`, choice `options` when applicable, and `correct_answer` as a string or accepted string array. `explanation` may be stored but is never returned to learners. A code question has a private `exercise_id` UUID plus public `playground_url` and `test_count` metadata. The exact exercise must have a trusted accepted submission for that user, lesson and question; client answers cannot establish code correctness. Completion additionally requires the current immutable exercise bundle and operator approval manifest, a graded private result bound to bundle/source/test digests, devnet genesis, program, question and lesson, and every official test passing. Legacy accepted bits or proofs from a changed publication fail closed; mutable draft exercise metadata cannot redirect the published proof. GET lesson derives a redacted accepted result from this proof.

The publisher must validate referenced lesson/question/test IDs and their course/chapter ownership. A visible test lesson uses the same ID as its `tests` row. Preserve relational identities used by the current publication, attempts or progress even when a draft removes an item. Draft edits must not overwrite published JSON. The Admin course API must project only `CourseDraft` fields and omit `_academy` from its public DTO.

The learner never falls back to mutable relational lesson content or answer keys. An absent/invalid versioned publication is inaccessible. Every response reconstructs explicit public fields; hidden lessons and private answer material are excluded. Readiness of this format is separate from validating the Admin publish writer.

## Attempt and completion rules

All protected Academy operations re-read and lock the authenticated user row. Course rows are share-locked while evaluating published access, preventing a concurrent publication/visibility change from racing a mutation. Future publishers should acquire actor/user locks before the course write lock. This serializes one user's concurrent starts/submissions and keeps certificate/audit changes in the same transaction.

An attempt stores its private questions and a versioned `policy_snapshot`: course/chapter/lesson identity, threshold, maximum attempts, cooldown, time limit, final-test status and certificate setting. A later publication cannot change an open attempt's questions or grading policy. Legacy empty policy objects fail closed with `attempt_policy_unavailable`; no policy is inferred from mutable tables.

Server time is read with `clock_timestamp()` after obtaining the user lock and refreshed after publication locks before any attempt deadline decision. No extra deadline grace is applied. An expired attempt is graded from persisted answers on test/attempt reads, start, autosave or submit. Late autosave first commits automatic closure and then returns 409; it never accepts the late answer. Start enforces exhaustion and the persisted cooldown, including `Retry-After` on 429. Repeated submission returns the stored redacted result.

Lesson completion requires every published question to be server-correct. Saved noncode answers are regraded against the current publication on read and before new completion, so republishing an answer key cannot reuse stale correctness. Existing completed progress is retained. Code questions require the exact accepted exercise proof. Empty-question lessons may complete when accessible. Text grading uses NFC, trim, collapsed whitespace and Unicode 17 default full case folding (C/F, excluding Turkic overrides); static Unicode data and its license are included locally.

Certificates require an enabled current publication, all visible lessons/tests complete, and a passed final attempt whose pinned policy also enabled final certification. A holder display name or handle is required; no email or invented holder identity is substituted. The final assessment may precede other visible items: every passing test rechecks eligibility, so the last nonfinal test can issue the certificate. Courses without a final assessment cannot issue certificates. The unique user/course constraint and user lock prevent duplicates; issuance writes an audit event atomically. This is a database certificate, not a cryptocurrency mint. Public verification projects only the contracted certificate fields, including valid/revoked status.

## Verification

Apply canonical Supabase CLI migrations to a fresh disposable UTF-8 PostgreSQL database, then run the API test suite with its `DATABASE_URL`. The Academy tests cover published reads, private answer absence, locks and membership, real grading and progress, IDOR, concurrent start/submit, frozen policy, expiration/cooldown/exhaustion, code proof, disabled/final certification, issuance/revocation and invalid payloads. No hosted user fixtures are inserted by these tests.

## Controlled certificate revocation

The current HTTP contract has no Admin certificate-revoke operation. A trusted operator can run `node --experimental-strip-types apps/api/src/features/academy/revoke.ts` (or the built JS file) with server-only database configuration and the preconfigured environment keys `DSUC_CERTIFICATE_REVOKE_CONFIRM=operator-approved`, `DSUC_OPERATOR_USER_ID`, `DSUC_CERTIFICATE_CODE` and `DSUC_CERTIFICATE_REASON`. This is an explicit operator procedure, not an interactive Admin UI or public endpoint.

The utility exits before database access when required configuration/confirmation is absent. It verifies an existing active administrator from PostgreSQL, takes the shared membership lock before actor/certificate row locks, and commits revocation plus its reason/audit atomically. A repeated revoke returns `already_revoked` without changing the timestamp or adding another audit event. No credential or private holder data is printed. No hosted revocation is executed by the test task.
