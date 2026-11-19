-- Canonical fresh-database baseline. Supabase CLI is the only migration writer.
-- Never expose this application schema to PostgREST or map Privy to auth.uid().
CREATE SCHEMA dsuc;
REVOKE ALL ON SCHEMA dsuc FROM PUBLIC;
SET LOCAL search_path = dsuc, pg_catalog;
ALTER DEFAULT PRIVILEGES IN SCHEMA dsuc REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA dsuc REVOKE ALL ON SEQUENCES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA dsuc REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  privy_did text NOT NULL UNIQUE,
  email text,
  handle text UNIQUE CHECK (handle ~ '^[a-z0-9_]{3,20}$'),
  display_name text CHECK (display_name IS NULL OR char_length(display_name) <= 60),
  avatar_url text,
  solana_address text,
  role text NOT NULL DEFAULT 'community' CHECK (role IN ('community','member','mentor')),
  position text,
  department text,
  title text,
  bio text CHECK (bio IS NULL OR char_length(bio) <= 160),
  skills jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(skills) = 'array'),
  socials jsonb DEFAULT '{"x":null,"github":null,"telegram":null,"website":null}'::jsonb,
  show_wallet boolean NOT NULL DEFAULT false,
  member_number integer UNIQUE CHECK (member_number > 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','locked')),
  lock_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT position_requires_member CHECK (position IS NULL OR role = 'member')
);
CREATE UNIQUE INDEX users_email_nonempty ON users (lower(email)) WHERE email IS NOT NULL;
CREATE INDEX users_role_department ON users(role, department, id);

CREATE TABLE departments (
  key text PRIMARY KEY,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
  lead_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  sort_order integer NOT NULL DEFAULT 1 CHECK (sort_order > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX departments_name_unique ON departments(lower(name));
ALTER TABLE users ADD CONSTRAINT users_department_fk
  FOREIGN KEY (department) REFERENCES departments(key) DEFERRABLE INITIALLY IMMEDIATE;

CREATE TABLE role_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  from_role text NOT NULL CHECK (from_role IN ('community','member','mentor')),
  requested_role text NOT NULL CHECK (requested_role IN ('member','mentor')),
  department text REFERENCES departments(key),
  message text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  decided_by uuid REFERENCES users(id),
  decided_at timestamptz,
  decision_note text,
  decided_role text CHECK (decided_role IN ('member','mentor')),
  decided_department text REFERENCES departments(key),
  decided_position text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX role_requests_pending_once ON role_requests(user_id) WHERE status = 'pending';
CREATE INDEX role_requests_status_created ON role_requests(status, created_at DESC, id);

CREATE TABLE projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 80),
  result text CHECK (result IS NULL OR char_length(result) <= 40),
  description text CHECK (description IS NULL OR char_length(description) <= 160),
  image_url text,
  tags jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(tags) = 'array'),
  repo_url text,
  demo_url text,
  sort_order integer NOT NULL DEFAULT 1 CHECK (sort_order >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX projects_owner_sort ON projects(user_id, sort_order, id);

CREATE TABLE featured_members (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  sort_order integer NOT NULL CHECK (sort_order > 0)
);
CREATE UNIQUE INDEX featured_members_order ON featured_members(sort_order, user_id);

CREATE TABLE badges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
  description text CHECK (description IS NULL OR char_length(description) <= 160),
  icon_url text,
  icon text NOT NULL DEFAULT 'award' CHECK (icon IN ('award','sparkle','users','code','star')),
  tone text NOT NULL DEFAULT 'blue' CHECK (tone IN ('blue','purple','gold','teal','graphite')),
  mode text NOT NULL DEFAULT 'manual' CHECK (mode IN ('manual','auto')),
  conditions jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(conditions) = 'array'),
  award_existing boolean NOT NULL DEFAULT false,
  default_note text,
  public boolean NOT NULL DEFAULT true,
  notify boolean NOT NULL DEFAULT false,
  hidden boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE user_badges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  badge_id uuid NOT NULL REFERENCES badges(id),
  user_id uuid NOT NULL REFERENCES users(id),
  awarded_at timestamptz NOT NULL DEFAULT now(),
  awarded_by uuid REFERENCES users(id),
  note text,
  revoked_at timestamptz,
  revoked_by uuid REFERENCES users(id),
  revoke_reason text
);
CREATE UNIQUE INDEX one_active_badge_per_user ON user_badges(user_id,badge_id) WHERE revoked_at IS NULL;
CREATE INDEX user_badges_history ON user_badges(badge_id,awarded_at DESC,id);

CREATE TABLE badge_award_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type text NOT NULL CHECK (event_type IN ('award','auto','revoke')),
  badge_id uuid NOT NULL REFERENCES badges(id),
  badge_snapshot jsonb NOT NULL,
  actor_user_id uuid REFERENCES users(id),
  recipients_snapshot jsonb NOT NULL,
  note text,
  event_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX badge_award_events_cursor ON badge_award_events(event_at DESC,id);

CREATE TABLE tracks (
  key text PRIMARY KEY,
  title text NOT NULL,
  description text,
  sort_order integer NOT NULL DEFAULT 1 CHECK (sort_order > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  track_key text REFERENCES tracks(key),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','hidden')),
  draft jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(draft) = 'object'),
  published jsonb CHECK (published IS NULL OR jsonb_typeof(published) = 'object'),
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX courses_track_status ON courses(track_key,status,updated_at DESC,id);
CREATE TABLE chapters (
  id uuid PRIMARY KEY,
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title text NOT NULL,
  sort_order integer NOT NULL CHECK (sort_order > 0),
  visible boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chapters_course_sort ON chapters(course_id,sort_order,id);
CREATE TABLE lessons (
  id uuid PRIMARY KEY,
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  chapter_id uuid NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  title text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('video','reading','slide','quiz','test')),
  content jsonb,
  sort_order integer NOT NULL CHECK (sort_order > 0),
  visible boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lessons_chapter_sort ON lessons(chapter_id,sort_order,id);
CREATE TABLE questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id uuid REFERENCES lessons(id),
  prompt text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('choice','text','code')),
  options jsonb,
  correct_answer jsonb,
  explanation text,
  sort_order integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX questions_lesson_sort ON questions(lesson_id,sort_order,id);
CREATE TABLE tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES courses(id),
  chapter_id uuid REFERENCES chapters(id),
  title text NOT NULL,
  time_limit_minutes integer NOT NULL DEFAULT 15 CHECK (time_limit_minutes > 0),
  pass_percent integer NOT NULL DEFAULT 70 CHECK (pass_percent BETWEEN 0 AND 100),
  max_attempts integer NOT NULL DEFAULT 3 CHECK (max_attempts > 0),
  cooldown_minutes integer NOT NULL DEFAULT 30 CHECK (cooldown_minutes >= 0),
  is_final boolean NOT NULL DEFAULT false,
  questions_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE test_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  test_id uuid NOT NULL REFERENCES tests(id),
  attempt_number integer NOT NULL CHECK (attempt_number > 0),
  started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  questions_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  flagged jsonb NOT NULL DEFAULT '[]'::jsonb,
  saved_at timestamptz,
  submitted_at timestamptz,
  result jsonb,
  UNIQUE(user_id,test_id,attempt_number)
);
CREATE INDEX test_attempts_owner_test ON test_attempts(user_id,test_id,attempt_number DESC);
CREATE UNIQUE INDEX test_attempts_one_open ON test_attempts(user_id,test_id) WHERE submitted_at IS NULL;

CREATE TABLE lesson_progress (
  user_id uuid NOT NULL REFERENCES users(id),
  lesson_id uuid NOT NULL REFERENCES lessons(id),
  completed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id,lesson_id)
);
CREATE TABLE lesson_answers (
  user_id uuid NOT NULL REFERENCES users(id),
  question_id uuid NOT NULL REFERENCES questions(id),
  answer text NOT NULL,
  correct boolean NOT NULL,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id,question_id)
);
CREATE TABLE certificates (
  id text PRIMARY KEY CHECK (id ~ '^DSUC-[A-Z0-9]{2}-[A-Z0-9]{6}$'),
  user_id uuid NOT NULL REFERENCES users(id),
  course_id uuid NOT NULL REFERENCES courses(id),
  course_slug text NOT NULL,
  course_title text NOT NULL,
  holder_name text NOT NULL,
  issuer text NOT NULL DEFAULT 'DUT Superteam University Club',
  issued_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  UNIQUE(user_id,course_id)
);
CREATE INDEX certificates_user_issued ON certificates(user_id,issued_at DESC,id);

CREATE TABLE exercises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id uuid REFERENCES lessons(id),
  title text NOT NULL,
  cluster text NOT NULL DEFAULT 'devnet' CHECK (cluster = 'devnet'),
  program_id text,
  public_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  official_tests jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE exercise_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exercise_id uuid NOT NULL REFERENCES exercises(id),
  user_id uuid NOT NULL REFERENCES users(id),
  submitted_files jsonb NOT NULL,
  result jsonb,
  accepted boolean NOT NULL DEFAULT false,
  submitted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX exercise_submissions_user ON exercise_submissions(user_id,exercise_id,submitted_at DESC);

-- A real row write serializes counting and raises serialization_failure for stale
-- REPEATABLE READ snapshots. An advisory lock alone cannot refresh that snapshot.
CREATE TABLE write_guards (
  key text PRIMARY KEY,
  revision bigint NOT NULL DEFAULT 0
);
INSERT INTO write_guards(key) VALUES ('visible_stats');

CREATE TABLE site_stats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  value text NOT NULL CHECK (char_length(value) BETWEEN 1 AND 12),
  label_vi text NOT NULL CHECK (char_length(trim(label_vi)) > 0),
  label_en text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 1 CHECK (sort_order > 0),
  visible boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX site_stats_visible_order ON site_stats(visible,sort_order,id);
CREATE FUNCTION max_six_visible_stats() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, dsuc AS $$
BEGIN
  IF NEW.visible THEN
    UPDATE write_guards SET revision = revision + 1 WHERE key = 'visible_stats';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'visible stats guard missing' USING ERRCODE = '55000';
    END IF;
    IF (SELECT count(*) FROM site_stats WHERE visible AND id <> NEW.id) >= 6 THEN
      RAISE EXCEPTION 'max_visible_stats' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER enforce_max_six_visible_stats
  BEFORE INSERT OR UPDATE OF visible ON site_stats FOR EACH ROW
  EXECUTE FUNCTION max_six_visible_stats();

CREATE TABLE partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  logo_url text NOT NULL CHECK (logo_url ~* '^https?://' AND lower(split_part(split_part(logo_url,'?',1),'#',1)) !~ '\.svg$'),
  url text NOT NULL CHECK (url ~* '^https?://'),
  sort_order integer NOT NULL DEFAULT 1 CHECK (sort_order > 0),
  visible boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX partners_visible_order ON partners(visible,sort_order,id);

CREATE TABLE audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid NOT NULL REFERENCES users(id),
  action text NOT NULL,
  table_name text NOT NULL,
  record_id text NOT NULL,
  before jsonb,
  after jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_cursor ON audit_log(created_at DESC,id);
CREATE FUNCTION prevent_audit_mutation() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, dsuc AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append only';
END;
$$;
CREATE TRIGGER prevent_audit_update_delete
  BEFORE UPDATE OR DELETE ON audit_log FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_mutation();

-- Composite keys prevent a lesson/test from pointing to a chapter in another course.
ALTER TABLE chapters ADD CONSTRAINT chapters_course_identity UNIQUE (id, course_id);
ALTER TABLE lessons ADD CONSTRAINT lessons_chapter_course_fk
  FOREIGN KEY (chapter_id, course_id) REFERENCES chapters(id, course_id) ON DELETE CASCADE;
ALTER TABLE tests ADD CONSTRAINT tests_chapter_course_fk
  FOREIGN KEY (chapter_id, course_id) REFERENCES chapters(id, course_id);
ALTER TABLE test_attempts ADD CONSTRAINT attempts_expiry_order CHECK (expires_at > started_at);
ALTER TABLE test_attempts ADD CONSTRAINT attempts_answers_object CHECK (jsonb_typeof(answers) = 'object');
ALTER TABLE test_attempts ADD CONSTRAINT attempts_flags_array CHECK (jsonb_typeof(flagged) = 'array');
ALTER TABLE tests ADD CONSTRAINT tests_questions_array CHECK (jsonb_typeof(questions_snapshot) = 'array');
ALTER TABLE test_attempts ADD CONSTRAINT attempts_questions_array CHECK (jsonb_typeof(questions_snapshot) = 'array');
ALTER TABLE users ADD CONSTRAINT users_socials_object CHECK (socials IS NULL OR jsonb_typeof(socials) = 'object');
ALTER TABLE users ADD CONSTRAINT users_skills_limit CHECK (jsonb_array_length(skills) <= 10);
ALTER TABLE projects ADD CONSTRAINT projects_tags_limit CHECK (jsonb_array_length(tags) <= 6);
ALTER TABLE badges ADD CONSTRAINT badge_conditions_limit CHECK (jsonb_array_length(conditions) <= 5);
ALTER TABLE user_badges ADD CONSTRAINT badge_revocation_order CHECK (revoked_at IS NULL OR revoked_at >= awarded_at);

-- Cover all referencing columns, including operator/admin audit/history lookups.
CREATE INDEX users_department ON users(department);
CREATE INDEX departments_lead ON departments(lead_user_id);
CREATE INDEX role_requests_user ON role_requests(user_id);
CREATE INDEX role_requests_department ON role_requests(department);
CREATE INDEX role_requests_decider ON role_requests(decided_by);
CREATE INDEX role_requests_decided_department ON role_requests(decided_department);
CREATE INDEX user_badges_user ON user_badges(user_id);
CREATE INDEX user_badges_badge ON user_badges(badge_id);
CREATE INDEX user_badges_awarder ON user_badges(awarded_by);
CREATE INDEX user_badges_revoker ON user_badges(revoked_by);
CREATE INDEX badge_award_events_badge ON badge_award_events(badge_id);
CREATE INDEX badge_award_events_actor ON badge_award_events(actor_user_id);
CREATE INDEX lessons_course ON lessons(course_id);
CREATE INDEX lessons_chapter_course ON lessons(chapter_id, course_id);
CREATE INDEX tests_course ON tests(course_id);
CREATE INDEX tests_chapter_course ON tests(chapter_id, course_id);
CREATE INDEX test_attempts_test ON test_attempts(test_id);
CREATE INDEX lesson_progress_lesson ON lesson_progress(lesson_id);
CREATE INDEX lesson_answers_question ON lesson_answers(question_id);
CREATE INDEX certificates_course ON certificates(course_id);
CREATE INDEX exercises_lesson ON exercises(lesson_id);
CREATE INDEX exercise_submissions_exercise ON exercise_submissions(exercise_id);
CREATE INDEX audit_log_actor ON audit_log(actor_user_id);

-- Badge history has the same append-only rule as the audit trail.
CREATE TRIGGER prevent_award_event_update_delete
  BEFORE UPDATE OR DELETE ON badge_award_events FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_mutation();
CREATE TRIGGER prevent_audit_truncate
  BEFORE TRUNCATE ON audit_log FOR EACH STATEMENT
  EXECUTE FUNCTION prevent_audit_mutation();
CREATE TRIGGER prevent_award_event_truncate
  BEFORE TRUNCATE ON badge_award_events FOR EACH STATEMENT
  EXECUTE FUNCTION prevent_audit_mutation();

-- Defense in depth: no Data API role has schema/object access or an RLS policy.
-- The API connects through a trusted server-only PostgreSQL connection. Privy/RBAC
-- and resource ownership are enforced by Node, never by Supabase Auth claims.
DO $security$
DECLARE table_name text; denied_role text;
BEGIN
  FOR table_name IN SELECT tablename FROM pg_tables WHERE schemaname = 'dsuc' LOOP
    EXECUTE format('ALTER TABLE dsuc.%I ENABLE ROW LEVEL SECURITY', table_name);
  END LOOP;
  FOR denied_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role') LOOP
    EXECUTE format('REVOKE ALL ON SCHEMA dsuc FROM %I', denied_role);
    EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA dsuc FROM %I', denied_role);
    EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA dsuc FROM %I', denied_role);
    EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA dsuc FROM %I', denied_role);
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA dsuc REVOKE ALL ON TABLES FROM %I', denied_role);
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA dsuc REVOKE ALL ON SEQUENCES FROM %I', denied_role);
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA dsuc REVOKE EXECUTE ON FUNCTIONS FROM %I', denied_role);
  END LOOP;
END;
$security$;
REVOKE ALL ON ALL TABLES IN SCHEMA dsuc FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA dsuc FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA dsuc FROM PUBLIC;
