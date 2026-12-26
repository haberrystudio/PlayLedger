BEGIN;

ALTER TABLE center_admins
  ADD COLUMN IF NOT EXISTS has_password BOOLEAN NOT NULL DEFAULT true;

UPDATE center_admins a
SET has_password = false
WHERE a.google_sub IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM email_otps o
    WHERE o.email = a.email
      AND o.purpose = 'center_google_register'
      AND o.used_at IS NOT NULL
  )
  AND NOT EXISTS (
    SELECT 1 FROM audit_events e
    WHERE e.entity_id = a.id
      AND e.action = 'center_admin.password_reset'
  );

ALTER TABLE center_sessions
  ADD COLUMN IF NOT EXISTS step_up_at TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS device_label TEXT,
  ADD COLUMN IF NOT EXISTS ip_prefix TEXT;

UPDATE center_sessions SET step_up_at = started_at WHERE step_up_at IS NULL;

ALTER TABLE platform_sessions
  ADD COLUMN IF NOT EXISTS step_up_at TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS device_label TEXT,
  ADD COLUMN IF NOT EXISTS ip_prefix TEXT;

UPDATE platform_sessions SET step_up_at = started_at WHERE step_up_at IS NULL;

ALTER TABLE login_events
  ADD COLUMN IF NOT EXISTS outcome TEXT NOT NULL DEFAULT 'info',
  ADD COLUMN IF NOT EXISTS tenant_id TEXT,
  ADD COLUMN IF NOT EXISTS venue_id TEXT,
  ADD COLUMN IF NOT EXISTS device_label TEXT,
  ADD COLUMN IF NOT EXISTS ip_prefix TEXT,
  ADD COLUMN IF NOT EXISTS request_id TEXT,
  ADD COLUMN IF NOT EXISTS risk_signals JSONB;

CREATE INDEX IF NOT EXISTS login_events_at_idx ON login_events(at);
CREATE INDEX IF NOT EXISTS login_events_action_at_idx ON login_events(action, at);
CREATE INDEX IF NOT EXISTS login_events_tenant_at_idx ON login_events(tenant_id, at);

ALTER TABLE security_mail
  ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'security',
  ADD COLUMN IF NOT EXISTS dead_lettered BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS last_error TEXT,
  ADD COLUMN IF NOT EXISTS provider TEXT;

CREATE INDEX IF NOT EXISTS security_mail_dead_due_idx ON security_mail(dead_lettered, due);

COMMIT;
