-- Code exercise approval by a person (President / Vice President) in Admin,
-- in addition to the operator allowlists in server settings. An approval pins
-- one exact (program_id, official-test digest) pair; editing the program or the
-- official tests produces a different pair that needs a new approval. Agents
-- (remote MCP) can author exercises but never approve: the API refuses approval
-- outside an interactive Admin session. Revocation is a flag, rows are kept.
-- Additive; no existing table changes.

CREATE TABLE dsuc.exercise_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id text NOT NULL CHECK (program_id ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  test_digest text NOT NULL CHECK (test_digest ~ '^[0-9a-f]{64}$'),
  -- The exercise that was reviewed; informational only (approval is the pair).
  exercise_id uuid REFERENCES dsuc.exercises(id) ON DELETE SET NULL,
  approved_by uuid NOT NULL REFERENCES dsuc.users(id),
  approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  revoked_by uuid REFERENCES dsuc.users(id),
  revoked_at timestamptz,
  CHECK ((revoked_at IS NULL) = (revoked_by IS NULL)),
  CHECK (revoked_at IS NULL OR revoked_at >= approved_at)
);
CREATE UNIQUE INDEX exercise_approvals_active ON dsuc.exercise_approvals(program_id, test_digest) WHERE revoked_at IS NULL;
CREATE INDEX exercise_approvals_exercise ON dsuc.exercise_approvals(exercise_id);
CREATE INDEX exercise_approvals_approved_by ON dsuc.exercise_approvals(approved_by);
CREATE INDEX exercise_approvals_revoked_by ON dsuc.exercise_approvals(revoked_by);

ALTER TABLE dsuc.exercise_approvals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON dsuc.exercise_approvals FROM PUBLIC, anon, authenticated, service_role, dsuc_api;
GRANT SELECT, INSERT, UPDATE ON dsuc.exercise_approvals TO dsuc_api;
CREATE POLICY api_runtime_all ON dsuc.exercise_approvals FOR ALL TO dsuc_api USING (true) WITH CHECK (true);
