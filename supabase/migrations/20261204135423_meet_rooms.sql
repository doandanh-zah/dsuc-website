-- DSUC Meet — Member & Mentor Meeting Scheduler (issue #256):
-- When2Meet-style availability polling, Resend invites & finalized .ics notifications,
-- and automated finalization + cleanup cron.
-- Private to schema dsuc with role-only RLS for dsuc_api; zero Data API access.

CREATE TABLE dsuc.meet_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{3,47}$'),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  description text CHECK (description IS NULL OR char_length(description) <= 4000),
  location text CHECK (location IS NULL OR char_length(location) <= 500),
  mode text NOT NULL CHECK (mode IN ('day', 'week', 'month')),
  dates text[] NOT NULL CHECK (cardinality(dates) BETWEEN 1 AND 31),
  start_minute integer NOT NULL CHECK (start_minute >= 0 AND start_minute < 1440),
  end_minute integer NOT NULL CHECK (end_minute > start_minute AND end_minute <= 1440),
  slot_minutes integer NOT NULL DEFAULT 30 CHECK (slot_minutes IN (15, 30, 60)),
  duration_minutes integer NOT NULL CHECK (
    duration_minutes >= slot_minutes
    AND duration_minutes <= (end_minute - start_minute)
    AND (duration_minutes % slot_minutes) = 0
  ),
  timezone text NOT NULL DEFAULT 'Asia/Ho_Chi_Minh' CHECK (char_length(timezone) BETWEEN 1 AND 64),
  voting_deadline timestamptz NOT NULL,
  is_club_visible boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'finalized')),
  finalized_start_at timestamptz,
  finalized_end_at timestamptz,
  finalized_by uuid REFERENCES dsuc.users(id) ON DELETE SET NULL,
  created_by uuid NOT NULL REFERENCES dsuc.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (status = 'open' AND finalized_start_at IS NULL AND finalized_end_at IS NULL)
    OR (
      status = 'finalized'
      AND finalized_start_at IS NOT NULL
      AND finalized_end_at IS NOT NULL
      AND finalized_end_at > finalized_start_at
    )
  )
);

CREATE INDEX meet_rooms_status_deadline_idx
  ON dsuc.meet_rooms (status, voting_deadline);

CREATE INDEX meet_rooms_created_by_idx
  ON dsuc.meet_rooms (created_by, created_at DESC);

CREATE INDEX meet_rooms_club_visible_idx
  ON dsuc.meet_rooms (created_at DESC)
  WHERE is_club_visible = true;

CREATE INDEX meet_rooms_finalized_end_idx
  ON dsuc.meet_rooms (finalized_end_at)
  WHERE status = 'finalized';

CREATE TABLE dsuc.meet_invites (
  room_id uuid NOT NULL REFERENCES dsuc.meet_rooms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES dsuc.users(id) ON DELETE CASCADE,
  notified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, user_id)
);

CREATE INDEX meet_invites_user_idx
  ON dsuc.meet_invites (user_id, room_id);

CREATE TABLE dsuc.meet_votes (
  room_id uuid NOT NULL REFERENCES dsuc.meet_rooms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES dsuc.users(id) ON DELETE CASCADE,
  slots text[] NOT NULL DEFAULT '{}'::text[],
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, user_id)
);

CREATE INDEX meet_votes_user_idx
  ON dsuc.meet_votes (user_id, room_id);

ALTER TABLE dsuc.meet_rooms ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON dsuc.meet_rooms FROM PUBLIC, anon, authenticated, service_role, dsuc_api;
CREATE POLICY api_runtime_all ON dsuc.meet_rooms FOR ALL TO dsuc_api USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON dsuc.meet_rooms TO dsuc_api;

ALTER TABLE dsuc.meet_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON dsuc.meet_invites FROM PUBLIC, anon, authenticated, service_role, dsuc_api;
CREATE POLICY api_runtime_all ON dsuc.meet_invites FOR ALL TO dsuc_api USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON dsuc.meet_invites TO dsuc_api;

ALTER TABLE dsuc.meet_votes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON dsuc.meet_votes FROM PUBLIC, anon, authenticated, service_role, dsuc_api;
CREATE POLICY api_runtime_all ON dsuc.meet_votes FOR ALL TO dsuc_api USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON dsuc.meet_votes TO dsuc_api;
