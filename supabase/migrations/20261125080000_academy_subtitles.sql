-- DSUC Academy multi-language subtitle system (issue #201):
-- Shared video_assets, per-language subtitle_tracks (draft + published pointer),
-- append-only immutable subtitle_revisions, and idempotent staged chunked import
-- (subtitle_import_sessions + subtitle_import_chunks).
-- Private to schema dsuc with role-only RLS for dsuc_api; zero Data API access.

CREATE TABLE dsuc.video_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL CHECK (provider IN ('youtube', 'html5')),
  external_id text NOT NULL CHECK (char_length(external_id) BETWEEN 1 AND 512),
  source_url text NOT NULL CHECK (char_length(source_url) BETWEEN 1 AND 4096),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  duration_seconds integer CHECK (duration_seconds IS NULL OR duration_seconds > 0),
  default_lang text CHECK (default_lang IS NULL OR default_lang ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$'),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, external_id)
);
CREATE INDEX video_assets_updated ON dsuc.video_assets(updated_at DESC, id DESC);

CREATE TABLE dsuc.subtitle_tracks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  video_asset_id uuid NOT NULL REFERENCES dsuc.video_assets(id) ON DELETE CASCADE,
  lang text NOT NULL CHECK (lang ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$'),
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 80),
  is_default boolean NOT NULL DEFAULT false,
  draft_cues jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(draft_cues) = 'array'),
  draft_cue_count integer NOT NULL DEFAULT 0 CHECK (draft_cue_count BETWEEN 0 AND 10000),
  draft_source_format text NOT NULL DEFAULT 'manual' CHECK (draft_source_format IN ('manual', 'srt', 'vtt', 'transcript', 'cues_json')),
  draft_metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(draft_metadata) = 'object'),
  published_revision_id uuid,
  latest_version integer NOT NULL DEFAULT 0 CHECK (latest_version >= 0),
  pending_changes boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES dsuc.users(id) ON DELETE SET NULL,
  UNIQUE (video_asset_id, lang)
);
CREATE INDEX subtitle_tracks_video ON dsuc.subtitle_tracks(video_asset_id);
CREATE UNIQUE INDEX subtitle_tracks_one_default ON dsuc.subtitle_tracks(video_asset_id) WHERE is_default;

CREATE TABLE dsuc.subtitle_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  track_id uuid NOT NULL REFERENCES dsuc.subtitle_tracks(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version >= 1),
  cues jsonb NOT NULL CHECK (jsonb_typeof(cues) = 'array'),
  cue_count integer NOT NULL CHECK (cue_count BETWEEN 0 AND 10000),
  content_sha256 text NOT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
  source_format text NOT NULL CHECK (source_format IN ('manual', 'srt', 'vtt', 'transcript', 'cues_json', 'rollback')),
  change_note text CHECK (change_note IS NULL OR char_length(change_note) <= 500),
  rolled_back_from_version integer CHECK (rolled_back_from_version IS NULL OR rolled_back_from_version >= 1),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES dsuc.users(id),
  via_client_id uuid REFERENCES dsuc.oauth_clients(id),
  UNIQUE (track_id, version)
);
CREATE INDEX subtitle_revisions_track_version ON dsuc.subtitle_revisions(track_id, version DESC);

ALTER TABLE dsuc.subtitle_tracks
  ADD CONSTRAINT subtitle_tracks_published_revision_fk
  FOREIGN KEY (published_revision_id) REFERENCES dsuc.subtitle_revisions(id)
  DEFERRABLE INITIALLY IMMEDIATE;

CREATE TABLE dsuc.subtitle_import_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  track_id uuid NOT NULL REFERENCES dsuc.subtitle_tracks(id) ON DELETE CASCADE,
  format text NOT NULL CHECK (format IN ('srt', 'vtt', 'transcript', 'cues_json')),
  expected_chunks integer NOT NULL CHECK (expected_chunks BETWEEN 1 AND 200),
  expected_sha256 text CHECK (expected_sha256 IS NULL OR expected_sha256 ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'committed', 'aborted', 'expired')),
  expires_at timestamptz NOT NULL,
  created_by uuid NOT NULL REFERENCES dsuc.users(id),
  via_client_id uuid REFERENCES dsuc.oauth_clients(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at > created_at)
);
CREATE INDEX subtitle_import_sessions_track ON dsuc.subtitle_import_sessions(track_id, created_at DESC);
CREATE INDEX subtitle_import_sessions_expiry ON dsuc.subtitle_import_sessions(expires_at);

CREATE TABLE dsuc.subtitle_import_chunks (
  session_id uuid NOT NULL REFERENCES dsuc.subtitle_import_sessions(id) ON DELETE CASCADE,
  chunk_index integer NOT NULL CHECK (chunk_index >= 0),
  payload text NOT NULL,
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, chunk_index)
);

DO $security$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'video_assets',
    'subtitle_tracks',
    'subtitle_revisions',
    'subtitle_import_sessions',
    'subtitle_import_chunks'
  ] LOOP
    EXECUTE format('ALTER TABLE dsuc.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('REVOKE ALL ON dsuc.%I FROM PUBLIC, anon, authenticated, service_role, dsuc_api', table_name);
    EXECUTE format('CREATE POLICY api_runtime_all ON dsuc.%I FOR ALL TO dsuc_api USING (true) WITH CHECK (true)', table_name);
  END LOOP;
END;
$security$;

GRANT SELECT, INSERT, UPDATE, DELETE ON dsuc.video_assets TO dsuc_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON dsuc.subtitle_tracks TO dsuc_api;
GRANT SELECT, INSERT ON dsuc.subtitle_revisions TO dsuc_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON dsuc.subtitle_import_sessions TO dsuc_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON dsuc.subtitle_import_chunks TO dsuc_api;
