BEGIN;
-- Some existing environments created this table through Prisma db push.
CREATE TABLE IF NOT EXISTS email_otps (
  id TEXT PRIMARY KEY, email TEXT NOT NULL, purpose TEXT NOT NULL DEFAULT 'center_register',
  code_hash TEXT NOT NULL, payload JSONB NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL, used_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS email_otps_lookup_idx ON email_otps(email, purpose);
ALTER TABLE center_admins ADD COLUMN google_sub TEXT;
-- Only link legacy registrations when the original provisioning session still
-- corroborates the exact timestamp recorded by the registration transaction.
WITH verified AS (
  SELECT a.id, o.payload->>'googleSub' AS subject
  FROM center_admins a
  JOIN center_sessions s ON s.admin_id = a.id
  JOIN email_otps o ON o.email = a.email
    AND o.used_at + INTERVAL '12 hours' = s.expires_at
  WHERE o.purpose = 'center_google_register' AND o.used_at IS NOT NULL
    AND o.payload->>'email' = a.email AND length(o.payload->>'googleSub') > 0
), unambiguous AS (
  SELECT *, count(*) OVER (PARTITION BY id) AS accounts,
            count(*) OVER (PARTITION BY subject) AS identities FROM verified
)
UPDATE center_admins a SET google_sub = v.subject FROM unambiguous v
WHERE a.id = v.id AND v.accounts = 1 AND v.identities = 1;
CREATE UNIQUE INDEX center_admins_google_sub_key ON center_admins(google_sub);
CREATE TABLE auth_throttles (key TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires_at TIMESTAMPTZ NOT NULL);
CREATE INDEX auth_throttles_expires_at_idx ON auth_throttles(expires_at);
-- Retire challenges issued by the previous verification implementation.
UPDATE email_otps SET used_at = NOW() WHERE used_at IS NULL AND purpose IN
 ('center_password_reset','center_register','center_password_reset_token','center_google_register');
CREATE UNIQUE INDEX email_otps_active_key ON email_otps(email,purpose)
 WHERE used_at IS NULL AND purpose IN ('center_password_reset','center_register','center_password_reset_token','center_google_register');
COMMIT;
