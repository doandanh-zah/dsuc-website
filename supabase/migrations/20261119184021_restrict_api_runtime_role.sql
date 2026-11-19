-- A server-only privilege group. Provision a separate LOGIN credential outside
-- migrations and grant it this group; never grant it to Data API identities.
DO $role$
DECLARE existing record;
BEGIN
  SELECT * INTO existing FROM pg_roles WHERE rolname = 'dsuc_api';
  IF FOUND THEN
    IF existing.rolcanlogin OR existing.rolsuper OR existing.rolcreatedb OR
       existing.rolcreaterole OR existing.rolreplication OR existing.rolbypassrls OR
       existing.rolinherit OR EXISTS (
         SELECT 1 FROM pg_auth_members WHERE member = existing.oid
       ) THEN
      RAISE EXCEPTION 'existing dsuc_api role is not the restricted privilege group';
    END IF;
  ELSE
    CREATE ROLE dsuc_api NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER
      NOCREATEDB NOCREATEROLE NOREPLICATION;
  END IF;
END;
$role$;

-- Keep platform-wide PUBLIC schema/database ACLs unchanged. Temporary objects
-- are harmless when pg_temp is explicitly last in both the API and internal
-- function search paths; never put a caller's temp schema before app relations.
ALTER FUNCTION dsuc.max_six_visible_stats() SET search_path = pg_catalog, dsuc, pg_temp;
ALTER FUNCTION dsuc.prevent_audit_mutation() SET search_path = pg_catalog, dsuc, pg_temp;

GRANT USAGE ON SCHEMA dsuc TO dsuc_api;
REVOKE CREATE ON SCHEMA dsuc FROM dsuc_api;
REVOKE ALL ON ALL TABLES IN SCHEMA dsuc FROM dsuc_api;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA dsuc FROM dsuc_api;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA dsuc FROM dsuc_api;

DO $tables$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'users', 'departments', 'role_requests', 'projects', 'featured_members',
    'badges', 'user_badges', 'tracks', 'courses', 'chapters', 'lessons',
    'questions', 'tests', 'test_attempts', 'lesson_progress', 'lesson_answers',
    'certificates', 'exercises', 'exercise_submissions', 'site_stats', 'partners'
  ] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON dsuc.%I TO dsuc_api', table_name);
    EXECUTE format('CREATE POLICY api_runtime_all ON dsuc.%I FOR ALL TO dsuc_api USING (true) WITH CHECK (true)', table_name);
  END LOOP;
  FOREACH table_name IN ARRAY ARRAY['audit_log', 'badge_award_events'] LOOP
    EXECUTE format('GRANT SELECT, INSERT ON dsuc.%I TO dsuc_api', table_name);
    EXECUTE format('CREATE POLICY api_runtime_read ON dsuc.%I FOR SELECT TO dsuc_api USING (true)', table_name);
    EXECUTE format('CREATE POLICY api_runtime_insert ON dsuc.%I FOR INSERT TO dsuc_api WITH CHECK (true)', table_name);
  END LOOP;
END;
$tables$;

-- The visible-stat trigger is invoker code and needs exactly these guard rights.
GRANT SELECT ON dsuc.write_guards TO dsuc_api;
GRANT UPDATE (revision) ON dsuc.write_guards TO dsuc_api;
CREATE POLICY api_runtime_read ON dsuc.write_guards FOR SELECT TO dsuc_api USING (true);
CREATE POLICY api_runtime_update ON dsuc.write_guards FOR UPDATE TO dsuc_api USING (true) WITH CHECK (true);

-- Future application objects fail closed until their migration explicitly adds
-- both the minimal grant and a server-role policy. No blanket future grants.
ALTER DEFAULT PRIVILEGES IN SCHEMA dsuc REVOKE ALL ON TABLES FROM dsuc_api;
ALTER DEFAULT PRIVILEGES IN SCHEMA dsuc REVOKE ALL ON SEQUENCES FROM dsuc_api;
ALTER DEFAULT PRIVILEGES IN SCHEMA dsuc REVOKE EXECUTE ON FUNCTIONS FROM dsuc_api;
