# First administrator operator procedure

This procedure grants `member` / `president` to one existing active Privy account only when the database has no administrator. It refuses if any president, vice president or core lead already exists, including a locked account. Existing-administrator recovery requires a separately reviewed procedure.

Before execution, the owner must approve the exact target account and environment. Verify the DID through trusted Privy/account access after a real sign-in; do not infer it from email, create a placeholder account or assume the operator owns a personal account. Verify the approved database and all canonical migrations, including explicit system audit actors. Supply database credentials only through the configured secure environment, with the restricted server database role.

Set `BOOTSTRAP_ADMIN_DID` to that verified existing account identifier and `BOOTSTRAP_ADMIN_CONFIRM` to the exact value `grant-first-admin`, then run `pnpm --filter api bootstrap:admin` once. The command is noninteractive. Without both inputs it exits before creating a database pool. It prints a generic success/refusal message and does not print the target DID or database configuration.

The transaction uses the same membership lock as the API before locking the target row. It assigns a unique positive membership number if missing, preserves an existing number and clears an incompatible Media lead relationship. User and department audit snapshots record the actual previous state. The grant is attributed to `actor_source=system`, with no fabricated human actor; its audit metadata names the operator procedure and target user ID. Automatic badge reconciliation runs inside the same transaction after the role audit. Any failure rolls back the grant and related state together.

After an approved execution, verify the target through trusted operator access and its real API session, including `isAdmin`, membership number and audit provenance. Re-running the command must refuse because an administrator now exists. A successful local test does not authorize or establish a hosted grant.
