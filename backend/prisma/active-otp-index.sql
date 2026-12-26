CREATE UNIQUE INDEX IF NOT EXISTS email_otps_active_key ON email_otps(email,purpose)
 WHERE used_at IS NULL AND purpose IN ('center_password_reset','center_register','center_password_reset_token','center_google_register');

