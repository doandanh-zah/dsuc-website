-- MCP clients such as ChatGPT connectors send OAuth state values longer than
-- 512 characters (issue #176). Widen only the pending-request state check to
-- match the API limit; existing rows already satisfy the wider bound.
ALTER TABLE dsuc.oauth_authorization_requests
  DROP CONSTRAINT oauth_authorization_requests_state_check,
  ADD CONSTRAINT oauth_authorization_requests_state_check CHECK (char_length(state) BETWEEN 1 AND 4096);
