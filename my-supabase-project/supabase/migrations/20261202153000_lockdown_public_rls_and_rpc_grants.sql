-- ============================================================================
-- Fase 1 Production Hardening:
-- 1. Aktifkan RLS + policy eksplisit pada 9 tabel public yang sebelumnya terbuka
--    (orders, lynk_webhook_events, app_super_admins, planner_finance_*, rpp_*)
-- 2. Cabut hak eksekusi publik (anon/authenticated) pada RPC SECURITY DEFINER
--    internal mutasi privilese yang hanya boleh dipanggil server/service_role
-- ============================================================================

-- 1. public.orders (mutasi lewat API server/webhook service_role; user hanya baca miliknya sendiri)
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS orders_select_own_or_super_admin ON public.orders;
CREATE POLICY orders_select_own_or_super_admin
  ON public.orders
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_super_admin());

-- 2. public.lynk_webhook_events (audit payload webhook; tulis oleh service_role, baca oleh super admin)
ALTER TABLE public.lynk_webhook_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lynk_webhook_events_super_admin_select ON public.lynk_webhook_events;
CREATE POLICY lynk_webhook_events_super_admin_select
  ON public.lynk_webhook_events
  FOR SELECT
  TO authenticated
  USING (public.is_super_admin());

-- 3. public.app_super_admins (daftar email super admin; user terautentikasi hanya boleh cek email sendiri atau super admin)
ALTER TABLE public.app_super_admins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS app_super_admins_select_self_or_admin ON public.app_super_admins;
CREATE POLICY app_super_admins_select_self_or_admin
  ON public.app_super_admins
  FOR SELECT
  TO authenticated
  USING (
    lower(email) = lower(coalesce((SELECT auth.jwt()) ->> 'email', ''))
    OR public.is_super_admin()
  );

-- 4. public.planner_finance_period_snapshots (isolasi per organisasi aktif)
ALTER TABLE public.planner_finance_period_snapshots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS planner_finance_period_snapshots_select ON public.planner_finance_period_snapshots;
CREATE POLICY planner_finance_period_snapshots_select
  ON public.planner_finance_period_snapshots
  FOR SELECT
  TO authenticated
  USING (org_id IN (SELECT public.planner_auth_org_ids()));

DROP POLICY IF EXISTS planner_finance_period_snapshots_insert ON public.planner_finance_period_snapshots;
CREATE POLICY planner_finance_period_snapshots_insert
  ON public.planner_finance_period_snapshots
  FOR INSERT
  TO authenticated
  WITH CHECK (org_id IN (SELECT public.planner_auth_org_ids()));

DROP POLICY IF EXISTS planner_finance_period_snapshots_update ON public.planner_finance_period_snapshots;
CREATE POLICY planner_finance_period_snapshots_update
  ON public.planner_finance_period_snapshots
  FOR UPDATE
  TO authenticated
  USING (org_id IN (SELECT public.planner_auth_org_ids()))
  WITH CHECK (org_id IN (SELECT public.planner_auth_org_ids()));

DROP POLICY IF EXISTS planner_finance_period_snapshots_delete ON public.planner_finance_period_snapshots;
CREATE POLICY planner_finance_period_snapshots_delete
  ON public.planner_finance_period_snapshots
  FOR DELETE
  TO authenticated
  USING (org_id IN (SELECT public.planner_auth_admin_org_ids()));

-- 5. public.planner_finance_report_runs (isolasi per organisasi aktif)
ALTER TABLE public.planner_finance_report_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS planner_finance_report_runs_select ON public.planner_finance_report_runs;
CREATE POLICY planner_finance_report_runs_select
  ON public.planner_finance_report_runs
  FOR SELECT
  TO authenticated
  USING (org_id IN (SELECT public.planner_auth_org_ids()));

DROP POLICY IF EXISTS planner_finance_report_runs_insert ON public.planner_finance_report_runs;
CREATE POLICY planner_finance_report_runs_insert
  ON public.planner_finance_report_runs
  FOR INSERT
  TO authenticated
  WITH CHECK (org_id IN (SELECT public.planner_auth_org_ids()));

DROP POLICY IF EXISTS planner_finance_report_runs_update ON public.planner_finance_report_runs;
CREATE POLICY planner_finance_report_runs_update
  ON public.planner_finance_report_runs
  FOR UPDATE
  TO authenticated
  USING (org_id IN (SELECT public.planner_auth_org_ids()))
  WITH CHECK (org_id IN (SELECT public.planner_auth_org_ids()));

DROP POLICY IF EXISTS planner_finance_report_runs_delete ON public.planner_finance_report_runs;
CREATE POLICY planner_finance_report_runs_delete
  ON public.planner_finance_report_runs
  FOR DELETE
  TO authenticated
  USING (org_id IN (SELECT public.planner_auth_admin_org_ids()));

-- 6. public.planner_finance_revenue_forecasts (isolasi per organisasi aktif)
ALTER TABLE public.planner_finance_revenue_forecasts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS planner_finance_revenue_forecasts_select ON public.planner_finance_revenue_forecasts;
CREATE POLICY planner_finance_revenue_forecasts_select
  ON public.planner_finance_revenue_forecasts
  FOR SELECT
  TO authenticated
  USING (org_id IN (SELECT public.planner_auth_org_ids()));

DROP POLICY IF EXISTS planner_finance_revenue_forecasts_insert ON public.planner_finance_revenue_forecasts;
CREATE POLICY planner_finance_revenue_forecasts_insert
  ON public.planner_finance_revenue_forecasts
  FOR INSERT
  TO authenticated
  WITH CHECK (org_id IN (SELECT public.planner_auth_org_ids()));

DROP POLICY IF EXISTS planner_finance_revenue_forecasts_update ON public.planner_finance_revenue_forecasts;
CREATE POLICY planner_finance_revenue_forecasts_update
  ON public.planner_finance_revenue_forecasts
  FOR UPDATE
  TO authenticated
  USING (org_id IN (SELECT public.planner_auth_org_ids()))
  WITH CHECK (org_id IN (SELECT public.planner_auth_org_ids()));

DROP POLICY IF EXISTS planner_finance_revenue_forecasts_delete ON public.planner_finance_revenue_forecasts;
CREATE POLICY planner_finance_revenue_forecasts_delete
  ON public.planner_finance_revenue_forecasts
  FOR DELETE
  TO authenticated
  USING (org_id IN (SELECT public.planner_auth_admin_org_ids()));

-- 7. Tabel prototipe legacy RPP (0 pemanggil di aplikasi -> batasi ke super admin)
ALTER TABLE public.rpp_projects ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rpp_projects_super_admin_only ON public.rpp_projects;
CREATE POLICY rpp_projects_super_admin_only
  ON public.rpp_projects
  FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

ALTER TABLE public.rpp_transactions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rpp_transactions_super_admin_only ON public.rpp_transactions;
CREATE POLICY rpp_transactions_super_admin_only
  ON public.rpp_transactions
  FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

ALTER TABLE public.rpp_business_accounts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rpp_business_accounts_super_admin_only ON public.rpp_business_accounts;
CREATE POLICY rpp_business_accounts_super_admin_only
  ON public.rpp_business_accounts
  FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- 8. Cabut hak eksekusi publik (anon/authenticated) pada RPC SECURITY DEFINER sensitif
DO $$
BEGIN
  REVOKE EXECUTE ON FUNCTION public.activate_subscription(uuid, text, text, text, bigint, timestamptz, text, jsonb) FROM PUBLIC, anon, authenticated;
  GRANT EXECUTE ON FUNCTION public.activate_subscription(uuid, text, text, text, bigint, timestamptz, text, jsonb) TO service_role;
EXCEPTION WHEN undefined_function THEN NULL;
END $$;

DO $$
BEGIN
  REVOKE EXECUTE ON FUNCTION public.grant_product_entitlement(uuid, text, text, jsonb) FROM PUBLIC, anon, authenticated;
  GRANT EXECUTE ON FUNCTION public.grant_product_entitlement(uuid, text, text, jsonb) TO service_role;
EXCEPTION WHEN undefined_function THEN NULL;
END $$;

DO $$
BEGIN
  REVOKE EXECUTE ON FUNCTION public.trigger_monefyi_engine_endpoint(text) FROM PUBLIC, anon, authenticated;
  GRANT EXECUTE ON FUNCTION public.trigger_monefyi_engine_endpoint(text) TO service_role;
EXCEPTION WHEN undefined_function THEN NULL;
END $$;

DO $$
BEGIN
  REVOKE EXECUTE ON FUNCTION public.trigger_monefyi_winning_engine_tick() FROM PUBLIC, anon, authenticated;
  GRANT EXECUTE ON FUNCTION public.trigger_monefyi_winning_engine_tick() TO service_role;
EXCEPTION WHEN undefined_function THEN NULL;
END $$;

-- grant_refund_request_access dipanggil dari admin page terautentikasi (cek admin di dalam fungsi), cabut hanya dari anon
DO $$
BEGIN
  REVOKE EXECUTE ON FUNCTION public.grant_refund_request_access(uuid, boolean) FROM PUBLIC, anon;
  GRANT EXECUTE ON FUNCTION public.grant_refund_request_access(uuid, boolean) TO authenticated, service_role;
EXCEPTION WHEN undefined_function THEN NULL;
END $$;

