ALTER TABLE user_alert_preferences
  ALTER COLUMN in_app_enabled SET DEFAULT true;

UPDATE user_alert_preferences
SET in_app_enabled = true
WHERE in_app_enabled = false;
