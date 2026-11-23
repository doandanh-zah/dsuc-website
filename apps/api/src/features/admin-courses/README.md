# Admin course publication

The module implements the twelve track/course operations in the current HTTP contract. Every read and mutation reloads an active administrator through the common membership transaction boundary. Lock order is membership advisory lock, actor row, then course row; publishing cannot race learner course-share locks or another admin content write. Every mutation and its audit event commit together.

## Drafts, identities and history

The public Admin DTO reconstructs exactly `CourseDraft` metadata and never includes private `_academy` answer material. Structural saves require `base_updated_at`; each successful mutation advances the stored millisecond timestamp monotonically. Concurrent saves from the same timestamp yield one success and one `stale_draft` conflict. Draft slug reservations also cover historical/current published slugs, preventing two learner courses from sharing the live slug while one editor renames a draft.

Draft saves materialize chapter/lesson/test identities but never replace published JSON. A test lesson and its `tests` row share one UUID. Cross-course or cross-type identity reuse fails with `id_conflict`. Removed chapters/lessons remain relational tombstones with visibility off, preserving existing publications, answers, attempts, progress and certificate references. Reusing a retained identity is restricted to its original course. A lesson with referenced questions, tests, exercises or progress cannot change kind.

A previously published course cannot be physically deleted; use unpublish. A never-published course is deletable only without learner history or submissions. Unpublish preserves its draft and immutable last publication. Track deletion checks both draft assignments and retained publication references. Track keys are server-generated opaque UUID strings and remain stable when renamed; reorder requires the complete current key set.

## Authored content and publication

CourseDraft edits contain structure and public settings only. The separately exported generic table adapters validate owned chapter, lesson, question, test and exercise inputs, lock the owning course and audit each change. Course/track adapters call the same dedicated services. The central adapter registry is intentionally wired by the coordinator after review; exporting these adapters alone does not enable generic HTTP mutation.

Question/exercise ownership cannot move between lessons. Once assigned, an exercise question identity cannot be changed or removed. Retained historical content is read-only. Published/answered questions and published/submitted exercises cannot be physically deleted. Test identities are materialized by structural lesson creation; the test adapter configures their policy, and removal goes through the draft lesson structure rather than deleting an FK target. Raw `status`, `published`, private publication objects and arbitrary SQL assignments are never accepted by generic course mutations.

Visible content is snapshotted from relational lesson bodies, questions and test policy. Publishing rejects missing content, incomplete answer keys, wrong ownership, invalid URLs/policies, invalid final assessments. Certificate courses require exactly one visible final test; certificate-disabled snapshots clear final status. Question counts in the snapshot are derived from actual authored questions, overriding UI metadata. The learner reads only the validated immutable snapshot. Course-level level/mentor/tags/prerequisites default to beginner/null/empty arrays because the current CourseDraft contract has no authoring fields for them; no private answer key or program/test configuration is invented.

Private draft `_content_revision` and publication `_academy.authoring_revision` track generic body/question/policy changes independently of the visible structural diff. Such edits contribute one pending change until the next successful publication. Structural HTTP saves preserve the private revision; DTO projections omit both fields.

## Code exercise approval

Visible code questions require exactly one exercise with matching lesson/question ownership. Publishing copies the exercise title, program ID, public configuration and private official tests into `_academy.exercises[exerciseId]`. It reuses the shared Playground `bundle()` validator and the `approvalFor()` gate (operator manifests, or a President/Vice President approval of the exact program + official-test digest in `exercise_approvals`). Missing/invalid content or unapproved program/test digests return 422 `invalid_course` with the affected lesson field; draft authoring can retain incomplete or unapproved metadata for review.

Operator approval uses the server-only `DSUC_PLAYGROUND_PROGRAM_ALLOWLIST` and `DSUC_PLAYGROUND_TEST_DIGEST_ALLOWLIST`, with the latter containing canonical digests of private official-test arrays. Publishing requires neither grader credentials nor a network request and never executes student code. Grading has its own infrastructure/readiness gate. These checks do not establish that an unreviewed devnet program or test suite is trustworthy.

The generic course adapter supports complete optional draft settings on creation in the same transaction, while the dedicated create endpoint keeps its three-field contract. `projectCourseTableRow` is exported for coordinator generic-list projection: it flattens public draft inputs and includes `base_updated_at` without exposing private publication material.

## Validation boundary

The domain suite runs real HTTP handlers against a fresh UUID database using the canonical Supabase CLI migrations, with the API restricted to `dsuc_api`. It covers all twelve auth boundaries, track CRUD/order, optimistic concurrent saves, exact DTOs, ID conflicts, generic ownership, publication isolation, no learner answer leaks, member-only settings, retained references, private-content dirty state, invalid republish rollback, mutation/audit rollback and locked/demoted administrators.

These tests use an injected identity verifier and disposable local PostgreSQL. They do not establish live Privy OAuth, deployed operator permissions, a trusted Playground grader or FE authenticated staging acceptance.
