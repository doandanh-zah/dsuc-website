-- Track last authenticated activity timestamp for Admin visibility (issue #242).
-- Nullable timestamptz (metadata-only instant ADD COLUMN in PostgreSQL) with
-- a DESC NULLS LAST composite index for Admin Users sorting.

ALTER TABLE dsuc.users
  ADD COLUMN last_seen_at timestamptz;

CREATE INDEX users_last_seen_idx
  ON dsuc.users (last_seen_at DESC NULLS LAST, id DESC);
