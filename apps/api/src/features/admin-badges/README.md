# Badges and award history

The module owns ten contracted operations: current-user badges and the dedicated Admin badge CRUD, holders, manual awards, revocation and event history. PostgreSQL remains private; Privy authentication and the shared server authorization boundary apply before handlers. Mutations recheck the active administrator inside the shared transaction helper.

Manual awards deduplicate up to fifty recipients, skip active holders and reject hidden badges. Each recipient's `user_badges` mutation and audit event commit with one immutable batch history event. Revocation updates one award row and appends its own history/audit; it never deletes or rewrites prior events. Badges with any historical award cannot be deleted. Event badge/recipient/actor names are stored snapshots, including a private `actor_snapshot` inside the stored badge JSON. Public DTOs reconstruct only the contracted fields.

Current-user reads return all visible badges, including unearned and private badges. Hidden badges appear only while that user actively holds them. Another member's public badge privacy is enforced by the Members module. No private identity, award note, actor or audit fields appear in `/me/badges`.

## Eligibility and automation

Automatic rules combine all conditions with AND and use current server data. Published course snapshots define eligible lessons/tests, owner progress supplies completion, and submitted final attempts must carry matching course/lesson policy identities. Hidden/draft content and fabricated client counts are not eligibility evidence. `member_days` derives the continuous approved-role interval from immutable user audits: member↔mentor retains continuity, leaving approved roles resets it. Account creation is never a membership timestamp. Legacy approved users without a consistent auditable transition fail closed for membership-day rules.

`award_existing=true` awards currently eligible active accounts while saving an automatic visible badge. With `award_existing=false`, eligibility must have a server achievement timestamp later than the private `_auto_since` baseline written in the badge create/mode/condition-change audit. Metadata-only edits retain that baseline. An unknown legacy role timestamp does not trigger a guessed retroactive award. Explicit revocation suppresses all future automatic re-awards for that user/badge; an administrator can perform a new manual audited award.

`reconcileForUser(client,userId,now)` is a transaction-scoped integration hook. The caller must already hold the user's row lock. It acquires published course SHARE locks in ID order before badge locks in ID order, and never acquires membership or actor locks. Its caller must not hold a badge lock first. Admin award-existing paths lock recipient users before courses and badges. This prevents user→badge/badge→user deadlocks when Academy and Admin mutations overlap.

The module invokes reconciliation on `/me/badges` and exports `reconcileAutomaticBadges` for an operator sweep. Parent integration must connect the transaction-scoped hook to verified membership/Academy changes before claiming immediate automation across the application. The explicit command `node --experimental-strip-types apps/api/src/features/admin-badges/reconcile.ts` requires server database configuration and `DSUC_BADGE_SWEEP_CONFIRM=operator-approved`; optional `DSUC_BADGE_USER_ID` narrows the sweep. It has no scheduler, grants no administrator rights and prints no account/credential data.

Automatic audits use `actor_source=system`, nullable `actor_user_id`, and `after.source=badge_automation`; manual audits retain real user attribution. The actor-source forward migration is a prerequisite. Automatic history events have `actor:null`. The `notify` flag is retained as configuration; no notification is reported delivered because no delivery provider is configured.

## Generic adapters and verification

The module exports validated badge and user-badge adapters. Badge writes reuse dedicated validation and transactions. Generic award creation accepts only badge/user/note and reuses manual award semantics. An award can be updated only through the revoke input with a reason; destructive DELETE is rejected in favor of the audited workflow. The coordinator wires adapters into the shared registry after review; this module does not edit that registry.

Tests run HTTP handlers with the restricted `dsuc_api` role in a UUID-isolated disposable PostgreSQL database initialized by the actual canonical Supabase CLI. Privileged connections only prepare fixtures and deliberate fault injection. Tests cover access, validation, privacy, persistence, immutable snapshots, duplicates, concurrent award/revoke, transactional rollback, all AND conditions, continuous membership, baseline/no-retrogrant, revoke suppression, hooks and cursor scope. They do not establish real Privy tokens, hosted fixtures, staging or notification delivery.
