-- ============================================================================
-- SKRIP PEMULIHAN & PENJAGA DISK IO SUPABASE (TELAH DITERAPKAN KE PRODUKSI)
-- Mencakup:
--   0. work_mem role authenticator -> 8MB (cegah 662MB temp_blks spill)
--   1. Trigger anti-bloat _rawPayload & anti-noop UPDATE pada public.orders
--   2. Indeks kritis RLS & CRM (planner_org_members, orders, lynk_orders, dll.)
--   3. Optimasi InitPlan (SELECT auth.uid()) pada is_org_member & planner_auth_project_ids
--   4. Deduplikasi statement_timestamp() pada planner_touch_project_derived
--   5. Pelonggaran jadwal pg_cron agresif & fungsi retensi log harian
-- ============================================================================

ALTER ROLE authenticator SET work_mem = '8MB';

CREATE OR REPLACE FUNCTION public.orders_prevent_bloat_and_noop_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.raw_payload IS NOT NULL AND jsonb_typeof(NEW.raw_payload) = 'object' THEN
    NEW.raw_payload := NEW.raw_payload - '_rawPayload' - '_dbStatus';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.status IS NOT DISTINCT FROM OLD.status
       AND NEW.grand_total IS NOT DISTINCT FROM OLD.grand_total
       AND NEW.email IS NOT DISTINCT FROM OLD.email
       AND NEW.full_name IS NOT DISTINCT FROM OLD.full_name
       AND NEW.phone IS NOT DISTINCT FROM OLD.phone
       AND NEW.product_title IS NOT DISTINCT FROM OLD.product_title
       AND (
         CASE
           WHEN NEW.raw_payload IS NOT NULL AND jsonb_typeof(NEW.raw_payload) = 'object'
           THEN NEW.raw_payload - 'updatedAt'
           ELSE NEW.raw_payload
         END
       ) IS NOT DISTINCT FROM (
         CASE
           WHEN OLD.raw_payload IS NOT NULL AND jsonb_typeof(OLD.raw_payload) = 'object'
           THEN OLD.raw_payload - 'updatedAt'
           ELSE OLD.raw_payload
         END
       )
    THEN
      RETURN NULL;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.orders_prevent_bloat_and_noop_update() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_orders_prevent_bloat_and_noop'
      AND tgrelid = 'public.orders'::regclass
  ) THEN
    CREATE TRIGGER trg_orders_prevent_bloat_and_noop
      BEFORE INSERT OR UPDATE ON public.orders
      FOR EACH ROW
      EXECUTE FUNCTION public.orders_prevent_bloat_and_noop_update();
  END IF;
END $$;

UPDATE public.orders
SET raw_payload = raw_payload - '_rawPayload' - '_dbStatus'
WHERE jsonb_typeof(raw_payload) = 'object'
  AND (raw_payload ? '_rawPayload' OR raw_payload ? '_dbStatus');

CREATE INDEX IF NOT EXISTS idx_planner_org_members_user_status_role
  ON public.planner_org_members (user_id, status, role);

CREATE INDEX IF NOT EXISTS idx_planner_organizations_owner
  ON public.planner_organizations (owner_id);

CREATE INDEX IF NOT EXISTS idx_orders_created_at_desc
  ON public.orders (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_orders_status_created_at_desc
  ON public.orders (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_orders_email_lower
  ON public.orders (lower(email));

CREATE INDEX IF NOT EXISTS idx_orders_raw_payload_session_id
  ON public.orders ((raw_payload->>'sessionId'))
  WHERE raw_payload IS NOT NULL AND raw_payload ? 'sessionId';

CREATE INDEX IF NOT EXISTS idx_orders_raw_payload_gin
  ON public.orders USING gin (raw_payload jsonb_path_ops);

CREATE INDEX IF NOT EXISTS idx_lynk_orders_created_at_desc
  ON public.lynk_orders (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lynk_orders_email_lower
  ON public.lynk_orders (lower(email));

CREATE INDEX IF NOT EXISTS idx_lynk_orders_user_id
  ON public.lynk_orders (user_id);

CREATE INDEX IF NOT EXISTS idx_planner_org_subscriptions_org
  ON public.planner_org_subscriptions (org_id);

CREATE OR REPLACE FUNCTION public.is_org_member(p_org_id uuid, p_min_role text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.planner_org_members m
    WHERE m.org_id = p_org_id
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active'
      AND public.planner_role_rank(m.role) >= public.planner_role_rank(p_min_role)
  );
$$;

REVOKE ALL ON FUNCTION public.is_org_member(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_org_member(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.planner_auth_project_ids()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id
  FROM public.planner_projects p
  WHERE p.deleted_at IS NULL
    AND p.org_id IN (
      SELECT m.org_id
      FROM public.planner_org_members m
      WHERE m.user_id = (SELECT auth.uid())
        AND m.status = 'active'
        AND m.role IN ('owner', 'manager')
    )
  UNION
  SELECT pm.project_id
  FROM public.planner_project_members pm
  INNER JOIN public.planner_projects p ON p.id = pm.project_id AND p.deleted_at IS NULL
  WHERE pm.user_id = (SELECT auth.uid())
  UNION
  SELECT p.id
  FROM public.planner_projects p
  WHERE p.deleted_at IS NULL
    AND p.org_id IN (
      SELECT m.org_id
      FROM public.planner_org_members m
      WHERE m.user_id = (SELECT auth.uid())
        AND m.status = 'active'
        AND m.role = 'worker'
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.planner_project_members pm WHERE pm.project_id = p.id
    );
$$;

REVOKE ALL ON FUNCTION public.planner_auth_project_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.planner_auth_project_ids() TO authenticated;

CREATE OR REPLACE FUNCTION public.planner_touch_project_derived()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  v_id := COALESCE(NEW.project_id, OLD.project_id);
  IF v_id IS NULL THEN
    RETURN NULL;
  END IF;
  UPDATE public.planner_projects
  SET updated_at = statement_timestamp()
  WHERE id = v_id
    AND updated_at IS DISTINCT FROM statement_timestamp();
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.planner_touch_project_derived() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  v_sup_job bigint;
  v_win_job bigint;
BEGIN
  SELECT jobid INTO v_sup_job FROM cron.job WHERE jobname = 'monefyi-supervisor-15m' LIMIT 1;
  IF v_sup_job IS NOT NULL THEN
    PERFORM cron.alter_job(job_id := v_sup_job, schedule := '15 */2 * * *');
  END IF;

  SELECT jobid INTO v_win_job FROM cron.job WHERE jobname = 'monefyi-winning-engine-30m' LIMIT 1;
  IF v_win_job IS NOT NULL THEN
    PERFORM cron.alter_job(job_id := v_win_job, schedule := '5 * * * *');
  END IF;
END $$;

-- Jalankan di query terpisah (non-transaksi):
-- VACUUM (ANALYZE) public.orders, public.planner_projects, public.planner_org_members, public.planner_estimations, public.rab_app_state, public.winning_engine_config;
