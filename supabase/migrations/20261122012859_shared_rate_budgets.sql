-- Shared, bounded operational counters; no Privy or Supabase Auth identity rule.
-- The runtime may execute one narrow function, never read/reset its state.
CREATE TABLE dsuc.rate_budget_secret (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
  salt text NOT NULL DEFAULT (gen_random_uuid()::text || gen_random_uuid()::text)
    CHECK (length(salt) = 72)
);
INSERT INTO dsuc.rate_budget_secret (singleton) VALUES (true);

CREATE TABLE dsuc.rate_budgets (
  bucket_key bytea PRIMARY KEY CHECK (octet_length(bucket_key) = 32),
  group_name text NOT NULL CHECK (group_name IN ('public', 'auth', 'protected', 'account', 'expensive')),
  used integer NOT NULL CHECK (used BETWEEN 1 AND 600),
  expires_at timestamptz NOT NULL
);
CREATE INDEX rate_budgets_expiry_idx ON dsuc.rate_budgets (expires_at);
ALTER TABLE dsuc.rate_budget_secret ENABLE ROW LEVEL SECURITY;
ALTER TABLE dsuc.rate_budgets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON dsuc.rate_budget_secret, dsuc.rate_budgets
  FROM PUBLIC, anon, authenticated, service_role, dsuc_api;

-- Definer privileges deliberately encapsulate only these operational counters.
-- A fixed private search path, runtime-only EXECUTE, fixed quotas, DB clock and
-- non-exported salt prevent callers from reading state or choosing policy/time.
CREATE FUNCTION dsuc.take_rate_budget(p_group text, p_subject text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, dsuc, pg_temp
SET lock_timeout = '250ms'
AS $budget$
DECLARE
  quota integer;
  subject text;
  secret text;
  key_hash bytea;
  current_time_value timestamptz;
  row_used integer;
  row_expiry timestamptz;
BEGIN
  IF NOT pg_has_role(session_user, 'dsuc_api', 'MEMBER') THEN
    RAISE EXCEPTION 'Rate budget access denied' USING ERRCODE = '42501';
  END IF;
  IF p_group IS NULL OR p_subject IS NULL OR octet_length(p_subject) NOT BETWEEN 1 AND 256
     OR p_subject ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Invalid rate budget request' USING ERRCODE = '22023';
  END IF;
  quota := CASE p_group
    WHEN 'public' THEN 600 WHEN 'auth' THEN 300 WHEN 'protected' THEN 600
    WHEN 'account' THEN 120 WHEN 'expensive' THEN 30 ELSE NULL END;
  IF quota IS NULL THEN
    RAISE EXCEPTION 'Invalid rate budget request' USING ERRCODE = '22023';
  END IF;

  -- Proxy socket addresses are not stable client identities across instances.
  -- Transport groups therefore have a coarse fleet aggregate, not a per-IP cap.
  subject := CASE WHEN p_group IN ('public', 'auth', 'protected') THEN 'ingress' ELSE p_subject END;
  SELECT salt INTO secret FROM dsuc.rate_budget_secret WHERE singleton;
  IF secret IS NULL THEN
    RAISE EXCEPTION 'Rate budget unavailable' USING ERRCODE = '55000';
  END IF;
  key_hash := sha256(convert_to(secret || E'\n' || p_group || E'\n' || subject, 'UTF8'));

  SELECT used, expires_at INTO row_used, row_expiry
    FROM dsuc.rate_budgets WHERE bucket_key = key_hash FOR UPDATE;
  IF FOUND THEN
    current_time_value := clock_timestamp();
    IF row_expiry <= current_time_value THEN
      UPDATE dsuc.rate_budgets SET used = 1, expires_at = current_time_value + interval '1 minute'
        WHERE bucket_key = key_hash;
      RETURN NULL;
    ELSIF row_used >= quota THEN
      RETURN greatest(1, ceil(extract(epoch FROM row_expiry - current_time_value))::integer);
    END IF;
    UPDATE dsuc.rate_budgets SET used = used + 1 WHERE bucket_key = key_hash;
    RETURN NULL;
  END IF;

  -- Serialize only new-key admission/pruning. A separate two-int advisory key
  -- does not overlap the application's existing single-bigint advisory locks.
  -- The function lock_timeout bounds both row and capacity-lock waits.
  PERFORM pg_advisory_xact_lock(1146312019, 149);
  -- A real write makes stale REPEATABLE READ/SERIALIZABLE snapshots fail with
  -- serialization_failure instead of using an obsolete capacity count.
  UPDATE dsuc.rate_budget_secret SET revision = revision + 1 WHERE singleton;
  SELECT used, expires_at INTO row_used, row_expiry
    FROM dsuc.rate_budgets WHERE bucket_key = key_hash FOR UPDATE;
  IF FOUND THEN
    current_time_value := clock_timestamp();
    IF row_expiry <= current_time_value THEN
      UPDATE dsuc.rate_budgets SET used = 1, expires_at = current_time_value + interval '1 minute'
        WHERE bucket_key = key_hash;
      RETURN NULL;
    ELSIF row_used >= quota THEN
      RETURN greatest(1, ceil(extract(epoch FROM row_expiry - current_time_value))::integer);
    END IF;
    UPDATE dsuc.rate_budgets SET used = used + 1 WHERE bucket_key = key_hash;
    RETURN NULL;
  END IF;
  current_time_value := clock_timestamp();
  DELETE FROM dsuc.rate_budgets WHERE expires_at <= current_time_value;
  IF (SELECT count(*) FROM dsuc.rate_budgets) >= 10000 THEN
    RETURN 60;
  END IF;
  INSERT INTO dsuc.rate_budgets (bucket_key, group_name, used, expires_at)
    VALUES (key_hash, p_group, 1, current_time_value + interval '1 minute');
  RETURN NULL;
END;
$budget$;
REVOKE ALL ON FUNCTION dsuc.take_rate_budget(text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION dsuc.take_rate_budget(text, text) TO dsuc_api;
