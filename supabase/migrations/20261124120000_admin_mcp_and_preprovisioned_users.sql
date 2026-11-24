-- Expand remote MCP OAuth scopes with full Admin access (`admin:write`) while
-- keeping legacy `academy:write` grants scoped to Academy, and allow Admin-created
-- pre-provisioned member accounts (identified by club email until their first Privy
-- sign-in links `privy_did`). Additive: existing rows, grants, RLS policies, and
-- dsuc_api privileges remain valid.

ALTER TABLE dsuc.oauth_authorization_requests
  DROP CONSTRAINT oauth_authorization_requests_scope_check,
  ADD CONSTRAINT oauth_authorization_requests_scope_check CHECK (scope IN ('academy:write', 'admin:write'));

ALTER TABLE dsuc.oauth_grants
  DROP CONSTRAINT oauth_grants_scope_check,
  ADD CONSTRAINT oauth_grants_scope_check CHECK (scope IN ('academy:write', 'admin:write'));

ALTER TABLE dsuc.users
  ALTER COLUMN privy_did DROP NOT NULL,
  ADD CONSTRAINT users_identity_present CHECK (privy_did IS NOT NULL OR (email IS NOT NULL AND btrim(email) <> ''));
