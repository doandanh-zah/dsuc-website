-- Remote MCP agent access (issue #166): an OAuth 2.1 authorization server whose
-- only resource is the Academy authoring MCP endpoint. Every secret (authorization
-- request ids, codes, access and refresh tokens) is stored only as a SHA-256 hash;
-- a database reader can never replay a credential. Additive; no existing table
-- semantics change except one nullable audit attribution column.

CREATE TABLE dsuc.oauth_clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_name text NOT NULL CHECK (char_length(client_name) BETWEEN 1 AND 100),
  redirect_uris jsonb NOT NULL CHECK (
    jsonb_typeof(redirect_uris) = 'array' AND jsonb_array_length(redirect_uris) BETWEEN 1 AND 5
  ),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- A pending authorization request waits for an administrator's decision in the
-- Admin consent page. The opaque request id is handed to the browser, so only
-- its hash is stored.
CREATE TABLE dsuc.oauth_authorization_requests (
  request_hash bytea PRIMARY KEY CHECK (octet_length(request_hash) = 32),
  client_id uuid NOT NULL REFERENCES dsuc.oauth_clients(id) ON DELETE CASCADE,
  redirect_uri text NOT NULL CHECK (char_length(redirect_uri) <= 2000),
  state text NOT NULL CHECK (char_length(state) BETWEEN 1 AND 512),
  code_challenge text NOT NULL CHECK (code_challenge ~ '^[A-Za-z0-9_-]{43}$'),
  scope text NOT NULL CHECK (scope = 'academy:write'),
  resource text NOT NULL CHECK (char_length(resource) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  decided_at timestamptz,
  CHECK (expires_at > created_at)
);
CREATE INDEX oauth_authorization_requests_client ON dsuc.oauth_authorization_requests(client_id);
CREATE INDEX oauth_authorization_requests_expiry ON dsuc.oauth_authorization_requests(expires_at);

-- One approved connection between an administrator and a client. Revoking it
-- (revoked_at) invalidates every code and token that references it.
CREATE TABLE dsuc.oauth_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES dsuc.oauth_clients(id),
  user_id uuid NOT NULL REFERENCES dsuc.users(id),
  scope text NOT NULL CHECK (scope = 'academy:write'),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz,
  revoked_reason text CHECK (revoked_reason IN ('admin', 'client', 'refresh_reuse', 'code_reuse', 'invalid_code', 'account_inactive')),
  CHECK ((revoked_at IS NULL) = (revoked_reason IS NULL))
);
CREATE INDEX oauth_grants_client ON dsuc.oauth_grants(client_id);
CREATE INDEX oauth_grants_user ON dsuc.oauth_grants(user_id);

CREATE TABLE dsuc.oauth_codes (
  code_hash bytea PRIMARY KEY CHECK (octet_length(code_hash) = 32),
  grant_id uuid NOT NULL REFERENCES dsuc.oauth_grants(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES dsuc.oauth_clients(id),
  redirect_uri text NOT NULL CHECK (char_length(redirect_uri) <= 2000),
  code_challenge text NOT NULL CHECK (code_challenge ~ '^[A-Za-z0-9_-]{43}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  CHECK (expires_at > created_at)
);
CREATE INDEX oauth_codes_grant ON dsuc.oauth_codes(grant_id);
CREATE INDEX oauth_codes_client ON dsuc.oauth_codes(client_id);
CREATE INDEX oauth_codes_expiry ON dsuc.oauth_codes(expires_at);

CREATE TABLE dsuc.oauth_tokens (
  token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
  grant_id uuid NOT NULL REFERENCES dsuc.oauth_grants(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('access', 'refresh')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  CHECK (expires_at > created_at),
  CHECK (kind = 'refresh' OR used_at IS NULL)
);
CREATE INDEX oauth_tokens_grant ON dsuc.oauth_tokens(grant_id);
CREATE INDEX oauth_tokens_expiry ON dsuc.oauth_tokens(expires_at);

-- Audit rows written through MCP name the agent client next to the human actor.
ALTER TABLE dsuc.audit_log ADD COLUMN via_client_id uuid REFERENCES dsuc.oauth_clients(id);
ALTER TABLE dsuc.audit_log ADD CONSTRAINT audit_log_via_client_user_check
  CHECK (via_client_id IS NULL OR actor_source = 'user');
CREATE INDEX audit_log_via_client ON dsuc.audit_log(via_client_id);

DO $security$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'oauth_clients', 'oauth_authorization_requests', 'oauth_grants', 'oauth_codes', 'oauth_tokens'
  ] LOOP
    EXECUTE format('ALTER TABLE dsuc.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('REVOKE ALL ON dsuc.%I FROM PUBLIC, anon, authenticated, service_role, dsuc_api', table_name);
  END LOOP;
END;
$security$;

-- Runtime (server-only group) gets exactly what the OAuth service needs.
-- Grants are never deleted (revocation is a flag); clients are only pruned
-- while unreferenced, which the foreign keys enforce.
GRANT SELECT, INSERT, DELETE ON dsuc.oauth_clients TO dsuc_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON dsuc.oauth_authorization_requests TO dsuc_api;
GRANT SELECT, INSERT, UPDATE ON dsuc.oauth_grants TO dsuc_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON dsuc.oauth_codes TO dsuc_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON dsuc.oauth_tokens TO dsuc_api;
DO $policies$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'oauth_clients', 'oauth_authorization_requests', 'oauth_grants', 'oauth_codes', 'oauth_tokens'
  ] LOOP
    EXECUTE format('CREATE POLICY api_runtime_all ON dsuc.%I FOR ALL TO dsuc_api USING (true) WITH CHECK (true)', table_name);
  END LOOP;
END;
$policies$;
