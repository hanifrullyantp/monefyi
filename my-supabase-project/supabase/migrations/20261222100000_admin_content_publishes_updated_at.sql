-- Additive local migration: admin_content_publishes.updated_at untuk pemulihan job studio stale.
-- Idempoten, tanpa perubahan RLS.

DO $$
DECLARE
  v_had_column boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'admin_content_publishes'
      AND column_name = 'updated_at'
  ) INTO v_had_column;

  ALTER TABLE public.admin_content_publishes
    ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

  IF NOT v_had_column THEN
    UPDATE public.admin_content_publishes
    SET updated_at = created_at
    WHERE created_at IS NOT NULL;
  END IF;
END $$;

UPDATE public.admin_content_publishes
SET updated_at = created_at
WHERE updated_at IS NULL
  AND created_at IS NOT NULL;

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_admin_content_publishes_set_updated_at ON public.admin_content_publishes;
CREATE TRIGGER trg_admin_content_publishes_set_updated_at
  BEFORE UPDATE ON public.admin_content_publishes
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_admin_content_publishes_status_updated_at
  ON public.admin_content_publishes (status, updated_at);
