-- Durable email outbox, per-recipient delivery tracking, idempotency & suppressions.
-- Private to schema dsuc with role-only RLS for dsuc_api; zero Data API access.

ALTER TABLE dsuc.email_broadcasts
  ADD COLUMN idempotency_key text UNIQUE,
  ADD COLUMN audience_digest text,
  ADD COLUMN scheduled_for timestamptz,
  ADD COLUMN cancelled_at timestamptz,
  ADD COLUMN provider_accepted_count integer NOT NULL DEFAULT 0 CHECK (provider_accepted_count >= 0),
  ADD COLUMN delivered_count integer NOT NULL DEFAULT 0 CHECK (delivered_count >= 0),
  ADD COLUMN bounced_count integer NOT NULL DEFAULT 0 CHECK (bounced_count >= 0),
  ADD COLUMN complained_count integer NOT NULL DEFAULT 0 CHECK (complained_count >= 0),
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE dsuc.email_broadcasts
  DROP CONSTRAINT email_broadcasts_status_check;

ALTER TABLE dsuc.email_broadcasts
  ADD CONSTRAINT email_broadcasts_status_check
  CHECK (status IN ('queued', 'processing', 'accepted', 'sent', 'partial', 'failed', 'cancelled'));

GRANT UPDATE ON dsuc.email_broadcasts TO dsuc_api;

CREATE TABLE dsuc.email_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  broadcast_id uuid NOT NULL REFERENCES dsuc.email_broadcasts(id) ON DELETE CASCADE,
  recipient_email text NOT NULL CHECK (char_length(recipient_email) BETWEEN 3 AND 320),
  idempotency_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'processing', 'accepted', 'delivered', 'delayed', 'bounced', 'complained', 'failed', 'cancelled')),
  provider_message_id text,
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  next_retry_at timestamptz,
  last_error text CHECK (last_error IS NULL OR char_length(last_error) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX email_deliveries_broadcast_status_idx
  ON dsuc.email_deliveries (broadcast_id, status);

CREATE INDEX email_deliveries_due_idx
  ON dsuc.email_deliveries (status, next_retry_at)
  WHERE status IN ('queued', 'processing');

CREATE INDEX email_deliveries_provider_msg_idx
  ON dsuc.email_deliveries (provider_message_id)
  WHERE provider_message_id IS NOT NULL;

ALTER TABLE dsuc.email_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON dsuc.email_deliveries FROM PUBLIC, anon, authenticated, service_role, dsuc_api;
CREATE POLICY api_runtime_all ON dsuc.email_deliveries FOR ALL TO dsuc_api USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ON dsuc.email_deliveries TO dsuc_api;

CREATE TABLE dsuc.email_suppressions (
  email text PRIMARY KEY CHECK (char_length(email) BETWEEN 3 AND 320),
  reason text NOT NULL CHECK (reason IN ('bounced', 'complained', 'manual')),
  provider_message_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE dsuc.email_suppressions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON dsuc.email_suppressions FROM PUBLIC, anon, authenticated, service_role, dsuc_api;
CREATE POLICY api_runtime_all ON dsuc.email_suppressions FOR ALL TO dsuc_api USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ON dsuc.email_suppressions TO dsuc_api;
