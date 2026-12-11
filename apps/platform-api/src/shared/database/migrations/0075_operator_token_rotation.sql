ALTER TABLE identity_operator_sessions
  ADD COLUMN refresh_hash text UNIQUE,
  ADD COLUMN refresh_expires_at timestamptz,
  ADD COLUMN refresh_family uuid,
  ADD COLUMN refresh_used_at timestamptz,
  ADD CHECK (
    (refresh_hash IS NULL AND refresh_family IS NULL AND refresh_expires_at IS NULL AND refresh_used_at IS NULL)
    OR (refresh_hash IS NOT NULL AND refresh_family IS NOT NULL AND refresh_expires_at >= expires_at
        AND refresh_expires_at IS NOT NULL AND (refresh_used_at IS NULL OR revoked_at IS NOT NULL))
  );

CREATE UNIQUE INDEX identity_operator_one_active_refresh_family
  ON identity_operator_sessions (refresh_family) WHERE revoked_at IS NULL AND refresh_family IS NOT NULL;

ALTER TABLE identity_operator_audit DROP CONSTRAINT identity_operator_audit_action_check;
ALTER TABLE identity_operator_audit ADD CHECK (action IN ('bootstrap','login','step-up','logout','revoke-all','recover','refresh'));
