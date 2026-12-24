-- Content Hub Drive shared-folder/API-key + OAuth refresh-token hardening.
-- Additive and safe to apply more than once.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE EXTENSION IF NOT EXISTS vault;

CREATE TABLE IF NOT EXISTS public.admin_content_settings (
  id text PRIMARY KEY DEFAULT 'default'
);

INSERT INTO public.admin_content_settings (id) VALUES ('default')
ON CONFLICT (id) DO NOTHING;

-- The encrypted value is stored in admin_content_vault by the existing RPC.
-- These comments document the supported keys without storing plaintext secrets.
COMMENT ON TABLE public.admin_content_vault IS
  'Content Hub encrypted secrets. Drive OAuth keys: gdrive_oauth_client_id, gdrive_oauth_client_secret, gdrive_oauth_refresh_token, gdrive_oauth_access_token.';

CREATE OR REPLACE FUNCTION public.froyek_content_tick_dispatch()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  target_url text;
  cron_secret text;
BEGIN
  SELECT decrypted_secret INTO STRICT target_url
  FROM vault.decrypted_secrets
  WHERE name = 'froyek_content_tick_url';
  IF target_url IS DISTINCT FROM 'https://froyek.com/api/cron/content-tick' THEN
    RAISE EXCEPTION 'Vault secret froyek_content_tick_url must be the fixed production Content Hub URL';
  END IF;
  SELECT decrypted_secret INTO STRICT cron_secret
  FROM vault.decrypted_secrets
  WHERE name = 'froyek_content_cron_secret';
  PERFORM net.http_post(
    url := target_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || cron_secret
    ),
    body := jsonb_build_object('source', 'supabase_pg_cron', 'timestamp', now())
  );
END;
$$;

DO $$
DECLARE
  tick_url text;
  cron_secret text;
BEGIN
  SELECT decrypted_secret INTO tick_url
  FROM vault.decrypted_secrets
  WHERE name = 'froyek_content_tick_url';
  SELECT decrypted_secret INTO cron_secret
  FROM vault.decrypted_secrets
  WHERE name = 'froyek_content_cron_secret';
  IF tick_url IS DISTINCT FROM 'https://froyek.com/api/cron/content-tick' THEN
    RAISE EXCEPTION 'Missing or invalid Vault secret froyek_content_tick_url; run scripts/setup-content-autopilot-cron.sql first';
  END IF;
  IF cron_secret IS NULL OR length(cron_secret) < 32 THEN
    RAISE EXCEPTION 'Missing or too-short Vault secret froyek_content_cron_secret; run scripts/setup-content-autopilot-cron.sql first';
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.froyek_content_tick_dispatch() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.froyek_content_tick_dispatch() TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'froyek-content-tick') THEN
    PERFORM cron.unschedule('froyek-content-tick');
  END IF;
  PERFORM cron.schedule('froyek-content-tick', '*/10 * * * *',
    'SELECT public.froyek_content_tick_dispatch();');
END $$;
