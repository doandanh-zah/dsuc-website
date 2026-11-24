-- DSUC Social workspace (issue #191, Phase 1): plans, posts, submissions,
-- media assets, agent configuration, channel status, and approval history.
-- Private to schema dsuc with role-only RLS for dsuc_api; zero Data API access.

CREATE TABLE dsuc.social_settings (
  id smallint PRIMARY KEY CHECK (id = 1),
  emergency_paused boolean NOT NULL DEFAULT false,
  emergency_pause_reason text CHECK (emergency_pause_reason IS NULL OR char_length(emergency_pause_reason) <= 500),
  updated_by uuid REFERENCES dsuc.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE dsuc.social_channels (
  key text PRIMARY KEY CHECK (key IN ('facebook', 'x', 'instagram', 'tiktok', 'linkedin', 'threads')),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 64),
  account_name text CHECK (account_name IS NULL OR char_length(account_name) <= 160),
  account_subtitle text NOT NULL DEFAULT 'Chưa có tài khoản nào' CHECK (char_length(account_subtitle) <= 200),
  status text NOT NULL DEFAULT 'not_connected' CHECK (status IN ('connected', 'expiring', 'disconnected', 'not_connected')),
  token_label text NOT NULL DEFAULT '—' CHECK (char_length(token_label) <= 160),
  token_tone text NOT NULL DEFAULT 'normal' CHECK (token_tone IN ('normal', 'warning', 'danger')),
  token_expires_at timestamptz,
  encrypted_credentials bytea,
  last_posted_at timestamptz,
  revoked_at timestamptz,
  updated_by uuid REFERENCES dsuc.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE dsuc.social_agents (
  id text PRIMARY KEY CHECK (id IN ('scheduler', 'publisher', 'reporter')),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  description text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 400),
  summary_line text NOT NULL DEFAULT '' CHECK (char_length(summary_line) <= 300),
  enabled boolean NOT NULL DEFAULT true,
  channels text[] NOT NULL DEFAULT ARRAY['facebook', 'instagram', 'x', 'threads', 'linkedin']::text[],
  llm_model text NOT NULL DEFAULT 'gpt-4.1-mini' CHECK (char_length(llm_model) BETWEEN 1 AND 100),
  tone text NOT NULL DEFAULT 'Chuyên nghiệp, súc tích' CHECK (char_length(tone) <= 300),
  language text NOT NULL DEFAULT 'Tiếng Việt' CHECK (char_length(language) <= 200),
  rules text NOT NULL DEFAULT '' CHECK (char_length(rules) <= 4000),
  window_start text NOT NULL DEFAULT '07:00' CHECK (window_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  window_end text NOT NULL DEFAULT '22:30' CHECK (window_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  active_days text[] NOT NULL DEFAULT ARRAY['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']::text[],
  require_approval boolean NOT NULL DEFAULT true,
  auto_retry boolean NOT NULL DEFAULT true,
  notify_on_error boolean NOT NULL DEFAULT true,
  auto_shorten_caption boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES dsuc.users(id) ON DELETE SET NULL,
  updated_by_name text NOT NULL DEFAULT 'Hệ thống' CHECK (char_length(updated_by_name) <= 160),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE dsuc.social_agent_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id text NOT NULL REFERENCES dsuc.social_agents(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('published', 'failed', 'approved', 'paused', 'running')),
  text text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX social_agent_logs_agent_created ON dsuc.social_agent_logs(agent_id, created_at DESC);

CREATE TABLE dsuc.social_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  goal text NOT NULL DEFAULT '' CHECK (char_length(goal) <= 2000),
  start_date date NOT NULL,
  end_date date NOT NULL,
  channels text[] NOT NULL CHECK (cardinality(channels) >= 1),
  owner_user_id uuid NOT NULL REFERENCES dsuc.users(id),
  event_url text CHECK (event_url IS NULL OR char_length(event_url) <= 2048),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending_review', 'approved', 'changes_requested')),
  submitted_at timestamptz,
  review_feedback jsonb CHECK (review_feedback IS NULL OR jsonb_typeof(review_feedback) = 'object'),
  approved_by jsonb CHECK (approved_by IS NULL OR jsonb_typeof(approved_by) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date)
);
CREATE INDEX social_plans_status_created ON dsuc.social_plans(status, created_at DESC);
CREATE INDEX social_plans_owner ON dsuc.social_plans(owner_user_id);

CREATE TABLE dsuc.social_plan_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES dsuc.social_plans(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('created', 'submitted', 'approved', 'changes_requested', 'updated')),
  actor_user_id uuid REFERENCES dsuc.users(id) ON DELETE SET NULL,
  actor_name text NOT NULL CHECK (char_length(actor_name) BETWEEN 1 AND 160),
  actor_role text CHECK (actor_role IS NULL OR char_length(actor_role) <= 120),
  summary text NOT NULL CHECK (char_length(summary) BETWEEN 1 AND 400),
  note text CHECK (note IS NULL OR char_length(note) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX social_plan_events_plan_created ON dsuc.social_plan_events(plan_id, created_at DESC);

CREATE TABLE dsuc.social_media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 300),
  kind text NOT NULL CHECK (kind IN ('image', 'video')),
  dimensions text CHECK (dimensions IS NULL OR char_length(dimensions) <= 64),
  duration text CHECK (duration IS NULL OR char_length(duration) <= 32),
  size_label text NOT NULL DEFAULT '—' CHECK (char_length(size_label) <= 64),
  url text CHECK (url IS NULL OR char_length(url) <= 2048),
  uploaded_by_user_id uuid NOT NULL REFERENCES dsuc.users(id),
  uploaded_by_name text NOT NULL CHECK (char_length(uploaded_by_name) BETWEEN 1 AND 160),
  usage_status text NOT NULL DEFAULT 'unused' CHECK (usage_status IN ('unused', 'processing', 'used')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX social_media_assets_created ON dsuc.social_media_assets(created_at DESC);

CREATE TABLE dsuc.social_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 240),
  plan_id uuid REFERENCES dsuc.social_plans(id) ON DELETE SET NULL,
  channels text[] NOT NULL CHECK (cardinality(channels) >= 1),
  primary_channel text NOT NULL CHECK (primary_channel IN ('facebook', 'x', 'instagram', 'tiktok', 'linkedin', 'threads')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending_review', 'scheduled', 'publishing', 'published', 'failed', 'changes_requested')),
  scheduled_date date NOT NULL,
  scheduled_time text NOT NULL CHECK (scheduled_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  auto_schedule boolean NOT NULL DEFAULT false,
  caption_shared text NOT NULL DEFAULT '' CHECK (char_length(caption_shared) <= 10000),
  caption_overrides jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(caption_overrides) = 'object'),
  media_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  author_user_id uuid NOT NULL REFERENCES dsuc.users(id),
  media_by text CHECK (media_by IS NULL OR char_length(media_by) <= 160),
  approved_by jsonb CHECK (approved_by IS NULL OR jsonb_typeof(approved_by) = 'object'),
  submitted_at timestamptz,
  published_at timestamptz,
  error_message text CHECK (error_message IS NULL OR char_length(error_message) <= 1000),
  recovered_message text CHECK (recovered_message IS NULL OR char_length(recovered_message) <= 1000),
  review_note text CHECK (review_note IS NULL OR char_length(review_note) <= 2000),
  agent_checks jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(agent_checks) = 'array'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX social_posts_schedule ON dsuc.social_posts(scheduled_date, scheduled_time);
CREATE INDEX social_posts_plan ON dsuc.social_posts(plan_id);
CREATE INDEX social_posts_status ON dsuc.social_posts(status);

CREATE TABLE dsuc.social_post_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES dsuc.social_posts(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('schedule', 'approve', 'agent', 'edit', 'upload', 'error', 'changes')),
  text text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX social_post_history_post_created ON dsuc.social_post_history(post_id, created_at DESC);

CREATE TABLE dsuc.social_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 300),
  summary text NOT NULL CHECK (char_length(summary) <= 200),
  plan_id uuid NOT NULL REFERENCES dsuc.social_plans(id) ON DELETE CASCADE,
  post_id uuid REFERENCES dsuc.social_posts(id) ON DELETE SET NULL,
  media_kind text NOT NULL CHECK (media_kind IN ('image', 'video', 'mixed')),
  brief text NOT NULL CHECK (char_length(brief) BETWEEN 1 AND 4000),
  needed_before text NOT NULL DEFAULT 'Trong tuần này' CHECK (char_length(needed_before) <= 120),
  submitted_by_user_id uuid NOT NULL REFERENCES dsuc.users(id),
  status text NOT NULL DEFAULT 'processing' CHECK (status IN ('received', 'processing', 'changes_requested', 'used')),
  feedback text CHECK (feedback IS NULL OR char_length(feedback) <= 2000),
  used_in_note text CHECK (used_in_note IS NULL OR char_length(used_in_note) <= 400),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX social_submissions_created ON dsuc.social_submissions(created_at DESC);
CREATE INDEX social_submissions_plan ON dsuc.social_submissions(plan_id);

CREATE TABLE dsuc.social_approval_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('plan', 'post')),
  target_id uuid NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 300),
  approved_by_user_id uuid NOT NULL REFERENCES dsuc.users(id),
  approved_by_name text NOT NULL CHECK (char_length(approved_by_name) BETWEEN 1 AND 160),
  approved_by_role text NOT NULL CHECK (char_length(approved_by_role) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX social_approval_history_created ON dsuc.social_approval_history(created_at DESC);

-- Seed singleton settings, 6 channels, and 3 default agents (idempotent).
INSERT INTO dsuc.social_settings (id, emergency_paused, emergency_pause_reason)
VALUES (1, false, NULL)
ON CONFLICT (id) DO NOTHING;

INSERT INTO dsuc.social_channels (key, name)
VALUES
  ('facebook', 'Facebook'),
  ('x', 'X'),
  ('instagram', 'Instagram'),
  ('tiktok', 'TikTok'),
  ('linkedin', 'LinkedIn'),
  ('threads', 'Threads')
ON CONFLICT (key) DO NOTHING;

INSERT INTO dsuc.social_agents (
  id, name, description, summary_line, enabled, channels, llm_model, tone, language, rules,
  window_start, window_end, active_days, require_approval, auto_retry, notify_on_error, auto_shorten_caption
)
VALUES
  (
    'scheduler',
    'Agent Lên lịch',
    'Xếp bài đã duyệt vào khung giờ, tránh trùng lịch',
    'Sẵn sàng xếp lịch tự động',
    true,
    ARRAY['facebook', 'instagram', 'x', 'threads', 'linkedin']::text[],
    'gpt-4.1-mini',
    'Chuyên nghiệp, súc tích',
    'Tiếng Việt',
    'Không xếp 2 bài cùng kênh cách nhau dưới 4 giờ. Ưu tiên khung 12:00 và 19:00–20:00 cho sinh viên.',
    '07:00',
    '22:30',
    ARRAY['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']::text[],
    true,
    true,
    true,
    false
  ),
  (
    'publisher',
    'Agent Đăng bài',
    'Đăng đúng giờ, đúng nội dung lên từng kênh',
    'Sẵn sàng đăng bài theo lịch',
    true,
    ARRAY['facebook', 'instagram', 'x', 'threads', 'linkedin']::text[],
    'gpt-4.1-mini',
    'Thân thiện, trẻ, xưng "DSUC"',
    'Tiếng Việt · LinkedIn thêm tiếng Anh',
    'Tối đa 2 bài/kênh/ngày. Bài sự kiện luôn kèm link Luma, bài hackathon kèm link superteam.fun/earn. Không gắn thẻ cá nhân khi chưa được đồng ý. Hashtag: #DSUC #Solana #SuperteamVN.',
    '07:00',
    '22:30',
    ARRAY['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']::text[],
    true,
    true,
    true,
    false
  ),
  (
    'reporter',
    'Agent Báo cáo',
    'Tổng hợp lượt xem, tương tác mỗi tuần',
    'Báo cáo tuần · CN 21:00',
    true,
    ARRAY['facebook', 'instagram', 'x', 'threads', 'linkedin']::text[],
    'gpt-4.1-mini',
    'Chuyên nghiệp, súc tích',
    'Tiếng Việt',
    'Tổng hợp lượt tiếp cận, tương tác và tỉ lệ bấm link Luma/Academy lúc 21:00 Chủ nhật hàng tuần.',
    '08:00',
    '22:00',
    ARRAY['CN']::text[],
    false,
    true,
    true,
    false
  )
ON CONFLICT (id) DO NOTHING;

-- Lock down every new table to dsuc_api via RLS.
DO $security$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'social_settings',
    'social_channels',
    'social_agents',
    'social_agent_logs',
    'social_plans',
    'social_plan_events',
    'social_media_assets',
    'social_posts',
    'social_post_history',
    'social_submissions',
    'social_approval_history'
  ] LOOP
    EXECUTE format('ALTER TABLE dsuc.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('REVOKE ALL ON dsuc.%I FROM PUBLIC, anon, authenticated, service_role, dsuc_api', table_name);
    EXECUTE format('CREATE POLICY api_runtime_all ON dsuc.%I FOR ALL TO dsuc_api USING (true) WITH CHECK (true)', table_name);
  END LOOP;
END;
$security$;

GRANT SELECT, UPDATE ON dsuc.social_settings TO dsuc_api;
GRANT SELECT, UPDATE ON dsuc.social_channels TO dsuc_api;
GRANT SELECT, UPDATE ON dsuc.social_agents TO dsuc_api;
GRANT SELECT, INSERT ON dsuc.social_agent_logs TO dsuc_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON dsuc.social_plans TO dsuc_api;
GRANT SELECT, INSERT ON dsuc.social_plan_events TO dsuc_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON dsuc.social_media_assets TO dsuc_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON dsuc.social_posts TO dsuc_api;
GRANT SELECT, INSERT ON dsuc.social_post_history TO dsuc_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON dsuc.social_submissions TO dsuc_api;
GRANT SELECT, INSERT ON dsuc.social_approval_history TO dsuc_api;
