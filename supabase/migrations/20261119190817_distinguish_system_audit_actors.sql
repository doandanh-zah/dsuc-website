-- Automated events have an explicit system principal; never invent a Privy
-- user or attribute an unattended operation to a human administrator.
ALTER TABLE dsuc.audit_log ADD COLUMN actor_source text NOT NULL DEFAULT 'user';
ALTER TABLE dsuc.audit_log ALTER COLUMN actor_user_id DROP NOT NULL;
ALTER TABLE dsuc.audit_log ADD CONSTRAINT audit_log_actor_source_check CHECK (
  (actor_source = 'user' AND actor_user_id IS NOT NULL) OR
  (actor_source = 'system' AND actor_user_id IS NULL)
);
-- Existing records retain their user attribution. The private discriminator is
-- deliberately absent from the HTTP DTO; a required null actor denotes system.
-- Existing append-only triggers, FK, RLS and runtime grants remain in force.
