-- DSUC Email Broadcasts history (issue #249):
-- Stores both manual Admin broadcasts and automatic course-published notifications.
-- Private to schema dsuc with role-only RLS for dsuc_api; zero Data API access.

CREATE TABLE dsuc.email_broadcasts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('manual', 'course_published')),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 200),
  body_markdown text NOT NULL CHECK (char_length(body_markdown) BETWEEN 1 AND 20000),
  cta_label text CHECK (cta_label IS NULL OR char_length(cta_label) BETWEEN 1 AND 80),
  cta_url text CHECK (cta_url IS NULL OR char_length(cta_url) BETWEEN 1 AND 2048),
  audience text NOT NULL CHECK (audience IN ('all', 'members_and_mentors', 'community', 'department')),
  department_key text REFERENCES dsuc.departments(key) ON DELETE SET NULL,
  course_id uuid REFERENCES dsuc.courses(id) ON DELETE SET NULL,
  recipient_count integer NOT NULL DEFAULT 0 CHECK (recipient_count >= 0),
  sent_count integer NOT NULL DEFAULT 0 CHECK (sent_count >= 0),
  failed_count integer NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
  status text NOT NULL CHECK (status IN ('sent', 'partial', 'failed')),
  error_summary text CHECK (error_summary IS NULL OR char_length(error_summary) <= 1000),
  created_by uuid NOT NULL REFERENCES dsuc.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX email_broadcasts_created_idx
  ON dsuc.email_broadcasts (created_at DESC, id DESC);

ALTER TABLE dsuc.email_broadcasts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON dsuc.email_broadcasts FROM PUBLIC, anon, authenticated, service_role, dsuc_api;
CREATE POLICY api_runtime_all ON dsuc.email_broadcasts FOR ALL TO dsuc_api USING (true) WITH CHECK (true);
GRANT SELECT, INSERT ON dsuc.email_broadcasts TO dsuc_api;
