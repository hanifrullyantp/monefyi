-- Migrasi F4c: Konfigurasi Rantai Model Gratis Platform & Kolom Purpose Log AI
-- Aditif & idempoten. Belum diterapkan ke produksi sebelum disetujui pemilik.
--
-- Rollback manual (bila diperlukan):
--   DROP TRIGGER IF EXISTS trg_validate_platform_free_models ON public.planner_platform_ai_config;
--   DROP FUNCTION IF EXISTS public.validate_platform_free_models();
--   DROP TABLE IF EXISTS public.planner_platform_ai_config;
--   ALTER TABLE public.ai_usage_logs DROP COLUMN IF EXISTS purpose;

CREATE TABLE IF NOT EXISTS public.planner_platform_ai_config (
  id text PRIMARY KEY DEFAULT 'global' CHECK (id = 'global'),
  free_model_chain text[] NOT NULL DEFAULT '{}'::text[],
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.planner_platform_ai_config (id, free_model_chain)
VALUES ('global', '{}'::text[])
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.validate_platform_free_models()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  item text;
BEGIN
  IF NEW.free_model_chain IS NULL THEN
    NEW.free_model_chain := '{}'::text[];
  END IF;
  FOREACH item IN ARRAY NEW.free_model_chain LOOP
    IF item IS NULL OR btrim(item) = '' OR right(btrim(item), 5) <> ':free' THEN
      RAISE EXCEPTION 'Setiap model dalam free_model_chain wajib berakhiran :free (nilai tidak valid: %)', coalesce(item, '<null>');
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_platform_free_models ON public.planner_platform_ai_config;
CREATE TRIGGER trg_validate_platform_free_models
  BEFORE INSERT OR UPDATE ON public.planner_platform_ai_config
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_platform_free_models();

ALTER TABLE public.planner_platform_ai_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS platform_ai_config_select_authenticated ON public.planner_platform_ai_config;
CREATE POLICY platform_ai_config_select_authenticated
  ON public.planner_platform_ai_config
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS platform_ai_config_insert_super_admin ON public.planner_platform_ai_config;
CREATE POLICY platform_ai_config_insert_super_admin
  ON public.planner_platform_ai_config
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS platform_ai_config_update_super_admin ON public.planner_platform_ai_config;
CREATE POLICY platform_ai_config_update_super_admin
  ON public.planner_platform_ai_config
  FOR UPDATE
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

ALTER TABLE public.ai_usage_logs
  ADD COLUMN IF NOT EXISTS purpose text;
