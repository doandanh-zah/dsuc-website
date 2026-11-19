# Playground grading foundation

This module defines immutable exercise validation and an authenticated remote grading protocol. It does not create a sandbox, run submitted code, implement the two HTTP operations yet, or establish a real devnet pass. Issue #56 remains open. Local tests use an injected transport and a protocol fixture program address; they are not isolation or on-chain E2E evidence.

## Published exercise bundle

The publisher stores `_academy.exercises[exerciseId]` inside `courses.published`:

```text
{
  version: 1,
  program_id: base58Address,
  public_config: {
    question_id: UUID,
    title: string,
    description: string,
    program: { name: string, idl: object },
    files: [{ path, content, readonly, language }],
    entry: string,
    test_files: string[],
    tests: [{ name: string }],
    hints: string[]
  },
  official_tests: nonemptyArray
}
```

`bundle(value)` validates this versioned shape. `approvedBundle(exercise, env)` separately checks the operator program/test-digest manifests without needing credentials or network access; the publisher and grader must share this gate. Drafts may retain unapproved metadata, but publishing a visible code challenge must reject it with 422 `invalid_course`. The publisher must additionally verify relational exercise/lesson/question ownership and pin the code question's exact `exercise_id`. It copies `exercises.title` to `public_config.title` before validation. Missing, malformed or unapproved publication must fail closed; never fall back to mutable exercise rows. Learner DTOs must explicitly project public fields and omit `official_tests` and all private publication keys.

Paths are bounded relative ASCII segments with no traversal, backslashes, encoded paths or prototype-sensitive segments. File limits are 16 files, 32 KiB each and 64 KiB total. The complete bundle is at most 256 KiB. Test files and Rust/TOML are readonly; Rust compilation is outside the agreed product scope. Submission inputs contain exactly editable files, exclude official/public tests and ignore client pass hints. The generic Admin publisher must preserve these constraints too.

## Trusted control-plane protocol

`configuredGrader()` remains disabled unless all four server-only settings exist:

- `DSUC_PLAYGROUND_GRADER_URL`: fixed HTTPS control-plane endpoint, no credentials/query/fragment or redirects.
- `DSUC_PLAYGROUND_GRADER_KEY`: at least 32 bytes of secret key, shared only by API and trusted control plane, never by the code guest.
- `DSUC_PLAYGROUND_PROGRAM_ALLOWLIST`: approved deployed devnet program addresses.
- `DSUC_PLAYGROUND_TEST_DIGEST_ALLOWLIST`: approved SHA-256 digests of canonical official-test JSON.

The API creates a fresh request with version, nonce, submission/exercise/user IDs, canonical source, full-bundle and test digests, expected program and devnet genesis. It signs the exact JSON bytes with HMAC-SHA256 in `X-DSUC-Signature`. No database, Privy, Render or wallet credential is included. The remote endpoint must reject stale/replayed nonce/submission IDs and independently validate the allowlists and input constraints before starting work.

A response repeats every binding field plus `passed`, `total` and nullable `message`, signed over its exact JSON bytes with the same header. The API checks identity, source/bundle/test digests, nonce, program/genesis, signature and exact nonzero total. Only all official tests passing may become accepted. Arbitrary worker message text is never returned to the learner. Calls have a 17-second caller deadline, abort signal and 16 KiB response cap. This authenticates the control plane; it does not prove the underlying sandbox or test harness is secure.

## Deployment plan requiring separate approval

The proposed target is Render Sandboxes with a separate HTTPS control plane. Current [overview](https://render.com/docs/sandboxes), [compute plans](https://render.com/docs/compute-plans) and [limits/pricing](https://render.com/docs/sandboxes-limits) were retrieved on 2026-11-20. Current docs require CLI 2.34.0+ or SDK 1.9.0+, superseding older client examples. No SDK is added to the HTTP API by this foundation.

The smallest sandbox plan is `1c-2g`. Its published compute rates are $0.12 per actual CPU-hour plus $0.038 per provisioned-memory hour. Ten CPU seconds and fifteen wall seconds would therefore cost approximately $0.000492 of sandbox compute per submission, excluding startup/lifecycle, snapshots, networking and control-plane hosting. This is not a $0 quote or a workspace-specific bill. Sandboxes are currently Oregon-only; workspace eligibility and all additional charges still need verification. No sandbox or paid control plane has been created. Owner cost approval is required before provisioning.

After approval, prepare a pinned Linux image with dependencies installed before any user source is uploaded. Each submission gets a fresh microVM, no credentials, no home/repository mount and deny-all networking. The trusted control plane must provide a narrow devnet-only broker: fixed genesis and approved program, typed allowlisted operations, at most 50 RPC calls, no arbitrary URLs or mainnet. Render's current beta has no general credential brokering, private networking or public guest URL; this custom broker is a required unimplemented component, not a native feature assumed to exist.

Keep official assertions and final pass/fail outside the student-controlled process. Never accept guest stdout, a guest-produced JSON result, or a student's monkeypatched test runner as authoritative. The trusted harness should drive bounded guest calls and independently verify expected devnet transactions/state through the broker. Wallet material, Render keys and HMAC signing stay in the trusted control plane. Use an ephemeral devnet-only grader identity, not the user's Privy wallet.

Enforce guest wall/CPU/memory limits (15 seconds/10 CPU seconds/128 MiB) with concrete OS controls as well as the provider boundary; passing budget numbers in a request is not enforcement. Record creation IDs before polling, terminate every disposable VM in a bounded cleanup path, and verify termination even when a stream drops or a test times out. Quarantine unknown cleanup outcomes and stop new grading until resolved. Review malicious loops, memory bombs, filesystem/network/credential probes, forged result output and replay attempts against the real isolation boundary before enabling the API settings.

A real deployed counter program, reviewed official test manifest, safe broker/worker implementation and positive/negative devnet E2E are still missing. None is replaced by the mock fixture or transport unit tests.

Persist the full `bundle_digest` with every grading result. Academy code proof must match the current immutable published bundle digest, exercise, question and lesson before counting an accepted submission. Old results without these bindings fail closed; changing an approved publication cannot reuse a pass for different code/tests.
