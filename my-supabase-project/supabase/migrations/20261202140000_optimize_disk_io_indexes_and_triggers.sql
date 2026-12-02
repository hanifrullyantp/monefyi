-- ============================================================================
-- Migrasi Optimasi Disk IO Supabase (Indeks RLS/CRM, Pembersihan JSONB Bloat,
-- Statement-Level Project Triggers, work_mem PostgREST, & Retensi Log/Cron)
-- Idempoten & aman dijalankan berulang.
-- ============================================================================

-- 0. Naikkan work_mem role authenticator ke 8MB agar query introspeksi PostgREST
--    dan parsing JSONB rab_app_state (~2.1MB) tidak tumpah ke disk (temp_blks: 84.752 blok / ~662MB)
DO $$
BEGIN
  EXECUTE 'ALTER ROLE authenticator SET work_mem = ''8MB''';
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- 1. Bersihkan rekursi _rawPayload / _dbStatus & pasang trigger pelindung anti-noop UPDATE pada public.orders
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
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'orders'
      AND column_name = 'raw_payload'
  ) THEN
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

    UPDATE public.orders
    SET raw_payload = raw_payload - '_rawPayload' - '_dbStatus'
    WHERE jsonb_typeof(raw_payload) = 'object'
      AND (raw_payload ? '_rawPayload' OR raw_payload ? '_dbStatus');
  END IF;
END $$;

-- Hapus indeks duplikat pada receipt_templates (temuan Supabase Advisor 0009_duplicate_index)
DROP INDEX IF EXISTS public.idx_templates_user;

-- 2. Indeks kritis yang sebelumnya hilang pada jalur RLS & query frekuensi tinggi
--    planner_org_members sebelumnya mengalami 681.384 Sequential Scan karena UNIQUE(org_id, user_id) berawalan org_id
CREATE INDEX IF NOT EXISTS idx_planner_org_members_user_status_role
  ON public.planner_org_members (user_id, status, role);

CREATE INDEX IF NOT EXISTS idx_planner_organizations_owner
  ON public.planner_organizations (owner_id);

DO $$
BEGIN
  IF to_regclass('public.orders') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_orders_created_at_desc ON public.orders (created_at DESC)';
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_orders_status_created_at_desc ON public.orders (status, created_at DESC)';
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'email'
    ) THEN
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_orders_email_lower ON public.orders (lower(email))';
    END IF;
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'raw_payload'
    ) THEN
      EXECUTE $idx$
        CREATE INDEX IF NOT EXISTS idx_orders_raw_payload_session_id
          ON public.orders ((raw_payload->>'sessionId'))
          WHERE raw_payload IS NOT NULL AND raw_payload ? 'sessionId'
      $idx$;
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_orders_raw_payload_gin ON public.orders USING gin (raw_payload jsonb_path_ops)';
    END IF;
  END IF;

  IF to_regclass('public.lynk_orders') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_lynk_orders_created_at_desc ON public.lynk_orders (created_at DESC)';
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_lynk_orders_email_lower ON public.lynk_orders (lower(email))';
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_lynk_orders_user_id ON public.lynk_orders (user_id)';
  END IF;

  IF to_regclass('public.planner_org_subscriptions') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_planner_org_subscriptions_org ON public.planner_org_subscriptions (org_id)';
  END IF;
END $$;

-- 3. Optimasi fungsi RLS inti dengan InitPlan caching (SELECT auth.uid()) + penguncian hak akses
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

-- 4. Ganti trigger FOR EACH ROW ke FOR EACH STATEMENT (transition tables) pada tabel anak proyek
CREATE OR REPLACE FUNCTION public.planner_touch_project_derived_ins()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.planner_projects
  SET updated_at = now()
  WHERE id IN (
    SELECT DISTINCT project_id
    FROM new_rows
    WHERE project_id IS NOT NULL
  );
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.planner_touch_project_derived_upd()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.planner_projects
  SET updated_at = now()
  WHERE id IN (
    SELECT DISTINCT project_id
    FROM (
      SELECT project_id FROM new_rows
      UNION ALL
      SELECT project_id FROM old_rows
    ) affected
    WHERE project_id IS NOT NULL
  );
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.planner_touch_project_derived_del()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.planner_projects
  SET updated_at = now()
  WHERE id IN (
    SELECT DISTINCT project_id
    FROM old_rows
    WHERE project_id IS NOT NULL
  );
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.planner_touch_project_derived_ins() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.planner_touch_project_derived_upd() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.planner_touch_project_derived_del() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  child_tbl text;
BEGIN
  FOREACH child_tbl IN ARRAY ARRAY[
    'planner_rap_items',
    'planner_cost_realizations',
    'planner_work_items',
    'planner_project_incomes'
  ]
  LOOP
    IF to_regclass('public.' || child_tbl) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS planner_rap_touch_derived ON public.%I', child_tbl);
      EXECUTE format('DROP TRIGGER IF EXISTS planner_cost_touch_derived ON public.%I', child_tbl);
      EXECUTE format('DROP TRIGGER IF EXISTS planner_work_touch_derived ON public.%I', child_tbl);
      EXECUTE format('DROP TRIGGER IF EXISTS planner_income_touch_derived ON public.%I', child_tbl);
      EXECUTE format('DROP TRIGGER IF EXISTS %I_touch_derived_ins ON public.%I', child_tbl, child_tbl);
      EXECUTE format('DROP TRIGGER IF EXISTS %I_touch_derived_upd ON public.%I', child_tbl, child_tbl);
      EXECUTE format('DROP TRIGGER IF EXISTS %I_touch_derived_del ON public.%I', child_tbl, child_tbl);

      EXECUTE format(
        'CREATE TRIGGER %I_touch_derived_ins AFTER INSERT ON public.%I REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.planner_touch_project_derived_ins()',
        child_tbl, child_tbl
      );
      EXECUTE format(
        'CREATE TRIGGER %I_touch_derived_upd AFTER UPDATE ON public.%I REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.planner_touch_project_derived_upd()',
        child_tbl, child_tbl
      );
      EXECUTE format(
        'CREATE TRIGGER %I_touch_derived_del AFTER DELETE ON public.%I REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION public.planner_touch_project_derived_del()',
        child_tbl, child_tbl
      );
    END IF;
  END LOOP;
END $$;

-- 5. Pembersihan berkala tabel log/trace efemeral & pelonggaran jadwal cron agresif
CREATE OR REPLACE FUNCTION public.planner_cleanup_ephemeral_logs()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF to_regclass('public.runtime_traces') IS NOT NULL THEN
    DELETE FROM public.runtime_traces
    WHERE created_at < now() - interval '14 days';
  END IF;

  IF to_regclass('public.engine_supervisor_reports') IS NOT NULL THEN
    DELETE FROM public.engine_supervisor_reports
    WHERE created_at < now() - interval '14 days';
  END IF;

  IF to_regclass('public.engine_runs') IS NOT NULL THEN
    DELETE FROM public.engine_runs
    WHERE started_at < now() - interval '14 days';
  END IF;

  IF to_regclass('cron.job_run_details') IS NOT NULL THEN
    EXECUTE $c$
      DELETE FROM cron.job_run_details
      WHERE end_time < now() - interval '3 days'
    $c$;
  END IF;

  IF to_regclass('net._http_response') IS NOT NULL THEN
    EXECUTE $n$
      DELETE FROM net._http_response
      WHERE created < now() - interval '1 day'
    $n$;
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.planner_cleanup_ephemeral_logs() FROM PUBLIC, anon, authenticated;

SELECT public.planner_cleanup_ephemeral_logs();

DO $$
DECLARE
  v_sup_job bigint;
  v_win_job bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    -- Longgarkan cron supervisor dari tiap 15 menit (96x/hari) ke tiap 2 jam (12x/hari)
    SELECT jobid INTO v_sup_job FROM cron.job WHERE jobname = 'monefyi-supervisor-15m' LIMIT 1;
    IF v_sup_job IS NOT NULL THEN
      PERFORM cron.alter_job(job_id := v_sup_job, schedule := '15 */2 * * *');
    END IF;

    -- Longgarkan cron winning-engine dari tiap 30 menit (48x/hari) ke tiap 1 jam (24x/hari)
    SELECT jobid INTO v_win_job FROM cron.job WHERE jobname = 'monefyi-winning-engine-30m' LIMIT 1;
    IF v_win_job IS NOT NULL THEN
      PERFORM cron.alter_job(job_id := v_win_job, schedule := '5 * * * *');
    END IF;

    PERFORM cron.unschedule(jobid)
    FROM cron.job
    WHERE jobname = 'planner-cleanup-ephemeral-logs-daily';

    PERFORM cron.schedule(
      'planner-cleanup-ephemeral-logs-daily',
      '30 3 * * *',
      $cron$SELECT public.planner_cleanup_ephemeral_logs();$cron$
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;
