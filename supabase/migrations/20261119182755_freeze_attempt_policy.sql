-- Freeze the server-owned grading policy when an attempt starts. Existing
-- attempts deliberately receive {}: the API must fail closed with 409
-- policy_unavailable rather than guessing from a course edited since start.
ALTER TABLE dsuc.test_attempts
  ADD COLUMN policy_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb
  CONSTRAINT test_attempts_policy_snapshot_object
  CHECK (jsonb_typeof(policy_snapshot) = 'object');
