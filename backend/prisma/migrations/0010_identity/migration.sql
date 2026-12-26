BEGIN;
CREATE TABLE login_factors (subject TEXT PRIMARY KEY, secret TEXT NOT NULL, counter INTEGER NOT NULL, recovery TEXT[] NOT NULL);
CREATE TABLE login_events (id TEXT PRIMARY KEY, subject TEXT NOT NULL, action TEXT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE INDEX login_events_subject_at_idx ON login_events(subject, at);
CREATE TABLE security_mail (id TEXT PRIMARY KEY, body TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, due TIMESTAMPTZ NOT NULL DEFAULT NOW(), expires TIMESTAMPTZ NOT NULL);
CREATE INDEX security_mail_due_idx ON security_mail(due);
ALTER TABLE center_sessions ADD COLUMN started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), ADD COLUMN last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE platform_sessions ADD COLUMN started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), ADD COLUMN last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW();
-- End pre-MFA platform logins.
DELETE FROM platform_sessions;
COMMIT;
