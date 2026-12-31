-- DSUC Admin Email Scheduling (Issue #284):
-- Add scheduled_at, cancelled_by, 'scheduled' status, and partial index for due scheduled broadcasts.

ALTER TABLE dsuc.email_broadcasts
  ADD COLUMN IF NOT EXISTS scheduled_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_by uuid REFERENCES dsuc.users(id) ON DELETE SET NULL;

UPDATE dsuc.email_broadcasts
SET scheduled_at = scheduled_for
WHERE scheduled_at IS NULL AND scheduled_for IS NOT NULL;

ALTER TABLE dsuc.email_broadcasts
  DROP CONSTRAINT IF EXISTS email_broadcasts_status_check;

ALTER TABLE dsuc.email_broadcasts
  ADD CONSTRAINT email_broadcasts_status_check
  CHECK (status IN ('scheduled', 'queued', 'processing', 'accepted', 'sent', 'partial', 'failed', 'cancelled'));

CREATE INDEX IF NOT EXISTS email_broadcasts_scheduled_due_idx
  ON dsuc.email_broadcasts (scheduled_at)
  WHERE status = 'scheduled';
