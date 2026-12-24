-- Run this setup separately, after the admin_content_vault/settings migrations
-- and before applying 20261224100000_content_hub_drive_oauth_cron.sql.
-- Replace both values locally. They are stored in Supabase Vault, never in a table.
-- The migration intentionally fails when either named secret is absent.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE EXTENSION IF NOT EXISTS vault;

-- Use psql variables or replace the two values in this file before execution.
-- The guards prevent an accidental placeholder from being stored.
DO $$
DECLARE
  tick_url text := 'REPLACE_WITH_https://froyek.com/api/cron/content-tick';
  cron_secret text := 'REPLACE_WITH_VERCEL_CRON_SECRET';
  tick_secret_id uuid;
  cron_secret_id uuid;
BEGIN
  IF tick_url <> 'https://froyek.com/api/cron/content-tick' THEN
    RAISE EXCEPTION 'Set tick_url to the fixed production URL before running setup SQL';
  END IF;
  IF cron_secret LIKE 'REPLACE_WITH_%' OR length(cron_secret) < 32 THEN
    RAISE EXCEPTION 'Set a generated CRON_SECRET of at least 32 characters before running setup SQL';
  END IF;

  SELECT id INTO tick_secret_id FROM vault.secrets WHERE name = 'froyek_content_tick_url' LIMIT 1;
  IF tick_secret_id IS NOT NULL THEN
    PERFORM vault.update_secret(tick_secret_id, tick_url, 'froyek_content_tick_url', 'Fixed production Content Hub cron destination');
  ELSE
    PERFORM vault.create_secret(tick_url, 'froyek_content_tick_url', 'Fixed production Content Hub cron destination');
  END IF;
  SELECT id INTO cron_secret_id FROM vault.secrets WHERE name = 'froyek_content_cron_secret' LIMIT 1;
  IF cron_secret_id IS NOT NULL THEN
    PERFORM vault.update_secret(cron_secret_id, cron_secret, 'froyek_content_cron_secret', 'Bearer secret for Content Hub cron');
  ELSE
    PERFORM vault.create_secret(cron_secret, 'froyek_content_cron_secret', 'Bearer secret for Content Hub cron');
  END IF;
END $$;
