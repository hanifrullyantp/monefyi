-- Migrasi Fase K2: Pengaturan Global Hub Konten, Vault Kredensial Terenkripsi,
-- Kolom Tambahan Google Drive & RPC Terproteksi Super Admin.
-- Aditif, idempoten, bebas pernyataan destruktif.

-- 1. Hardening public.is_super_admin() dengan search_path tetap
CREATE OR REPLACE FUNCTION public.is_super_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path = public
AS $function$
  SELECT (
    lower(coalesce(auth.jwt()->>'email', '')) = lower('hanif.rullyant@gmail.com')
    AND coalesce(auth.jwt()->>'email_verified', 'false') = 'true'
  )
  OR EXISTS (
    SELECT 1 FROM public.app_super_admins a
    WHERE lower(a.email) = lower(coalesce(auth.jwt()->>'email', ''))
      AND a.email_verified = true
  );
$function$;

-- 2. Tabel Pengaturan Global Hub Konten (Folder Drive, Kill Switch, Slot WIB)
CREATE TABLE IF NOT EXISTS public.admin_content_settings (
  id text PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  drive_root_folder_name text NOT NULL DEFAULT 'Froyek_Content_Hub_2026',
  drive_root_folder_id text NOT NULL DEFAULT '',
  drive_subfolders_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  drive_service_account_email text NOT NULL DEFAULT '',
  drive_poll_interval_min integer NOT NULL DEFAULT 5 CHECK (drive_poll_interval_min BETWEEN 1 AND 1440),
  drive_last_synced_at timestamptz,
  drive_last_sync_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  queue_paused boolean NOT NULL DEFAULT false,
  wib_slots text[] NOT NULL DEFAULT ARRAY['07:30','11:30','15:30','18:30','20:30']::text[],
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.admin_content_settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.admin_content_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_content_settings FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.admin_content_settings TO authenticated, service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'admin_content_settings'
      AND policyname = 'admin_content_settings_super_admin_all'
  ) THEN
    CREATE POLICY admin_content_settings_super_admin_all
      ON public.admin_content_settings
      FOR ALL TO authenticated
      USING ((SELECT public.is_super_admin()))
      WITH CHECK ((SELECT public.is_super_admin()));
  END IF;
END $$;

-- 3. Tabel Vault Server-Only untuk Kredensial Global Terenkripsi AES-256-GCM
CREATE TABLE IF NOT EXISTS public.admin_content_vault (
  secret_key text PRIMARY KEY,
  ciphertext text NOT NULL,
  key_hint text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_content_vault ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_content_vault FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.admin_content_vault TO service_role;

-- 4. Kolom Aditif pada admin_content_items untuk Sinkronisasi Google Drive Nyata
ALTER TABLE public.admin_content_items
  ADD COLUMN IF NOT EXISTS drive_sidecar_file_id text,
  ADD COLUMN IF NOT EXISTS drive_cover_file_id text,
  ADD COLUMN IF NOT EXISTS drive_folder_stage text NOT NULL DEFAULT '01_INBOX_RAW',
  ADD COLUMN IF NOT EXISTS ui_card_metric text,
  ADD COLUMN IF NOT EXISTS ui_card_sub text,
  ADD COLUMN IF NOT EXISTS preferred_slot_wib text NOT NULL DEFAULT '11:30',
  ADD COLUMN IF NOT EXISTS validation_errors jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 5. Indeks Unik Akun (platform, lower(handle)) untuk upsert OAuth idempoten
CREATE UNIQUE INDEX IF NOT EXISTS admin_content_accounts_platform_handle_idx
  ON public.admin_content_accounts (platform, lower(handle));

-- 6. RPC Terproteksi untuk Akses Vault & Token Akun (aman untuk service_role & fallback JWT Super Admin)
CREATE OR REPLACE FUNCTION public.admin_content_list_vault_hints()
RETURNS TABLE(secret_key text, key_hint text, updated_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     AND current_user NOT IN ('postgres', 'service_role')
     AND NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Super Admin.';
  END IF;

  RETURN QUERY
  SELECT v.secret_key, v.key_hint, v.updated_at
  FROM public.admin_content_vault v
  ORDER BY v.secret_key;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_content_upsert_vault_entry(
  p_secret_key text,
  p_ciphertext text,
  p_key_hint text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     AND current_user NOT IN ('postgres', 'service_role')
     AND NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Super Admin.';
  END IF;

  INSERT INTO public.admin_content_vault (secret_key, ciphertext, key_hint, updated_at)
  VALUES (p_secret_key, p_ciphertext, COALESCE(p_key_hint, ''), now())
  ON CONFLICT (secret_key) DO UPDATE
    SET ciphertext = EXCLUDED.ciphertext,
        key_hint = EXCLUDED.key_hint,
        updated_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_content_read_vault_ciphertext(
  p_secret_key text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ct text;
BEGIN
  IF COALESCE(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     AND current_user NOT IN ('postgres', 'service_role')
     AND NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Super Admin.';
  END IF;

  SELECT v.ciphertext INTO v_ct
  FROM public.admin_content_vault v
  WHERE v.secret_key = p_secret_key;

  RETURN v_ct;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_content_upsert_account_secret(
  p_account_id uuid,
  p_enc_access text,
  p_enc_refresh text,
  p_session_path text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     AND current_user NOT IN ('postgres', 'service_role')
     AND NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Super Admin.';
  END IF;

  INSERT INTO public.admin_content_account_secrets (
    account_id,
    encrypted_access_token,
    encrypted_refresh_token,
    session_storage_path,
    updated_at
  )
  VALUES (p_account_id, p_enc_access, p_enc_refresh, p_session_path, now())
  ON CONFLICT (account_id) DO UPDATE
    SET encrypted_access_token = COALESCE(EXCLUDED.encrypted_access_token, admin_content_account_secrets.encrypted_access_token),
        encrypted_refresh_token = COALESCE(EXCLUDED.encrypted_refresh_token, admin_content_account_secrets.encrypted_refresh_token),
        session_storage_path = COALESCE(EXCLUDED.session_storage_path, admin_content_account_secrets.session_storage_path),
        updated_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_content_read_account_secret(
  p_account_id uuid
)
RETURNS TABLE(encrypted_access_token text, encrypted_refresh_token text, session_storage_path text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     AND current_user NOT IN ('postgres', 'service_role')
     AND NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Super Admin.';
  END IF;

  RETURN QUERY
  SELECT s.encrypted_access_token, s.encrypted_refresh_token, s.session_storage_path
  FROM public.admin_content_account_secrets s
  WHERE s.account_id = p_account_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_content_list_vault_hints() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_content_upsert_vault_entry(text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_content_read_vault_ciphertext(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_content_upsert_account_secret(uuid, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_content_read_account_secret(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.admin_content_list_vault_hints() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_content_upsert_vault_entry(text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_content_read_vault_ciphertext(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_content_upsert_account_secret(uuid, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_content_read_account_secret(uuid) TO authenticated, service_role;

