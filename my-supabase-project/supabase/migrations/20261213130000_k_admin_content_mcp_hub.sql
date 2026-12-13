-- Migrasi Fase K: Pusat Konten Multi-Platform, Google Drive Storage & Otomasi MCP
-- Aditif, idempoten, bebas pernyataan destruktif, dan dikunci RLS khusus app_super_admins.

CREATE TABLE IF NOT EXISTS public.admin_content_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform text NOT NULL CHECK (platform IN ('tiktok', 'youtube', 'instagram', 'facebook')),
  account_label text NOT NULL,
  external_account_id text,
  handle text NOT NULL,
  avatar_url text,
  auth_mode text NOT NULL DEFAULT 'official_api' CHECK (auth_mode IN ('official_api', 'studio_session')),
  connection_status text NOT NULL DEFAULT 'disconnected' CHECK (connection_status IN ('connected', 'expiring_soon', 'needs_reauth', 'disconnected')),
  scopes text[] NOT NULL DEFAULT '{}'::text[],
  token_expires_at timestamptz,
  last_checked_at timestamptz,
  meta_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_content_account_secrets (
  account_id uuid PRIMARY KEY REFERENCES public.admin_content_accounts(id) ON DELETE CASCADE,
  encrypted_access_token text,
  encrypted_refresh_token text,
  session_storage_path text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_content_mcp_workers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_name text NOT NULL UNIQUE,
  host_label text NOT NULL,
  status text NOT NULL DEFAULT 'online',
  capabilities_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  drive_root_folder_id text,
  last_heartbeat_at timestamptz NOT NULL DEFAULT now(),
  version text NOT NULL DEFAULT '1.0.0'
);

CREATE TABLE IF NOT EXISTS public.admin_content_research (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform text NOT NULL CHECK (platform IN ('tiktok', 'youtube', 'instagram', 'facebook')),
  query_or_source text NOT NULL,
  angle_category text NOT NULL,
  hook_text text NOT NULL,
  format_pattern text,
  reference_url text,
  metrics_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  hashtags text[] NOT NULL DEFAULT '{}'::text[],
  status text NOT NULL DEFAULT 'saved' CHECK (status IN ('saved', 'converted_to_draft', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_content_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code_slug text NOT NULL UNIQUE,
  drive_file_id text,
  sidecar_schema_version text NOT NULL DEFAULT 'froyek.content.v1',
  wave_number integer NOT NULL DEFAULT 1 CHECK (wave_number BETWEEN 1 AND 10),
  sequence_number integer NOT NULL DEFAULT 1,
  clip_number integer NOT NULL DEFAULT 0,
  angle_label text NOT NULL,
  title text NOT NULL,
  cover_headline text,
  cover_second integer NOT NULL DEFAULT 6,
  duration_sec integer NOT NULL DEFAULT 34,
  width integer NOT NULL DEFAULT 1080,
  height integer NOT NULL DEFAULT 1920,
  beats_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  audit_safe_zone_ok boolean NOT NULL DEFAULT true,
  audit_no_overclaim_ok boolean NOT NULL DEFAULT true,
  platform_variants_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('idea', 'draft', 'ready', 'scheduled', 'published', 'partial_failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_content_publishes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  content_id uuid NOT NULL REFERENCES public.admin_content_items(id) ON DELETE CASCADE,
  account_id uuid REFERENCES public.admin_content_accounts(id) ON DELETE SET NULL,
  platform text NOT NULL CHECK (platform IN ('tiktok', 'youtube', 'instagram', 'facebook')),
  publish_mode text NOT NULL DEFAULT 'official_api' CHECK (publish_mode IN ('official_api', 'studio_session')),
  scheduled_date date NOT NULL,
  slot_wib text NOT NULL,
  published_at timestamptz,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'uploading', 'scheduled_remote', 'published', 'failed', 'cancelled')),
  idempotency_key text NOT NULL UNIQUE,
  external_post_id text,
  external_post_url text,
  retry_count integer NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_content_analytics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  publish_id uuid NOT NULL REFERENCES public.admin_content_publishes(id) ON DELETE CASCADE,
  platform text NOT NULL,
  captured_at timestamptz NOT NULL DEFAULT now(),
  views bigint NOT NULL DEFAULT 0,
  watch_time_sec bigint NOT NULL DEFAULT 0,
  avg_retention_pct numeric(5,2) NOT NULL DEFAULT 0,
  likes integer NOT NULL DEFAULT 0,
  comments integer NOT NULL DEFAULT 0,
  shares integer NOT NULL DEFAULT 0,
  saves integer NOT NULL DEFAULT 0,
  profile_clicks integer NOT NULL DEFAULT 0
);

ALTER TABLE public.admin_content_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_content_account_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_content_mcp_workers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_content_research ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_content_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_content_publishes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_content_analytics ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.admin_content_accounts FROM PUBLIC, anon;
REVOKE ALL ON public.admin_content_account_secrets FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.admin_content_mcp_workers FROM PUBLIC, anon;
REVOKE ALL ON public.admin_content_research FROM PUBLIC, anon;
REVOKE ALL ON public.admin_content_items FROM PUBLIC, anon;
REVOKE ALL ON public.admin_content_publishes FROM PUBLIC, anon;
REVOKE ALL ON public.admin_content_analytics FROM PUBLIC, anon;

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'admin_content_accounts',
    'admin_content_mcp_workers',
    'admin_content_research',
    'admin_content_items',
    'admin_content_publishes',
    'admin_content_analytics'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl AND policyname = tbl || '_super_admin_all'
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.app_super_admins sa WHERE sa.user_id = (select auth.uid()))) WITH CHECK (EXISTS (SELECT 1 FROM public.app_super_admins sa WHERE sa.user_id = (select auth.uid())))',
        tbl || '_super_admin_all',
        tbl
      );
    END IF;
  END LOOP;
END $$;
