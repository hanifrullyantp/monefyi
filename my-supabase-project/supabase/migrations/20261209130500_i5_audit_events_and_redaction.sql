-- Fase I (I5): Jejak audit append-only, auto-redaksi secret, & trigger otomatis pada 20 tabel bisnis + AI.
-- Idempoten penuh, RLS ketat, bebas DROP / TRUNCATE.

CREATE TABLE IF NOT EXISTS public.audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  waktu timestamptz NOT NULL DEFAULT now(),
  aktor text NOT NULL CHECK (aktor IN ('pengguna', 'ai', 'sistem')),
  aktor_id text NULL,
  aksi text NOT NULL,
  entitas text NOT NULL,
  entitas_id text NULL,
  nilai_sebelum jsonb NULL,
  nilai_sesudah jsonb NULL,
  sumber text NOT NULL CHECK (sumber IN ('ui', 'chat', 'plan', 'job', 'db_trigger')),
  sesi_id text NULL,
  rencana_id text NULL,
  hasil text NOT NULL DEFAULT 'berhasil' CHECK (hasil IN ('berhasil', 'gagal', 'ditolak', 'dibatalkan')),
  catatan text NULL,
  merujuk_ke uuid NULL REFERENCES public.audit_events(id)
);

CREATE INDEX IF NOT EXISTS idx_audit_events_org_waktu
  ON public.audit_events (org_id, waktu DESC);

CREATE INDEX IF NOT EXISTS idx_audit_events_org_entitas
  ON public.audit_events (org_id, entitas, entitas_id, waktu DESC);

CREATE INDEX IF NOT EXISTS idx_audit_events_org_aktor
  ON public.audit_events (org_id, aktor, waktu DESC);

CREATE INDEX IF NOT EXISTS idx_audit_events_merujuk_ke
  ON public.audit_events (merujuk_ke)
  WHERE merujuk_ke IS NOT NULL;

ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.audit_events FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.audit_events TO authenticated;
GRANT SELECT, INSERT ON TABLE public.audit_events TO service_role;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'audit_events' AND policyname = 'audit_events_select_owner'
  ) THEN
    CREATE POLICY audit_events_select_owner
      ON public.audit_events
      FOR SELECT
      TO authenticated
      USING (public.is_org_member(org_id, 'owner') OR public.is_super_admin());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'audit_events' AND policyname = 'audit_events_insert_member'
  ) THEN
    CREATE POLICY audit_events_insert_member
      ON public.audit_events
      FOR INSERT
      TO authenticated
      WITH CHECK (
        (public.is_org_member(org_id, 'worker') OR public.is_super_admin())
        AND (
          aktor = 'pengguna'
          OR public.is_super_admin()
        )
      );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.planner_redact_secret_text(p_text text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_text IS NULL THEN NULL
    ELSE regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(
            regexp_replace(
              regexp_replace(
                p_text,
                'sk-or-v1-[A-Za-z0-9_-]{8,}', '[DIREDAKSI]', 'gi'
              ),
              'AIza[0-9A-Za-z_-]{16,}', '[DIREDAKSI]', 'g'
            ),
            '(ghp_|gho_|sb_secret_|sbp_)[A-Za-z0-9_-]{8,}', '[DIREDAKSI]', 'gi'
          ),
          'eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{10,}(\.[A-Za-z0-9_-]{6,})?', '[DIREDAKSI]', 'g'
        ),
        'Bearer\s+[A-Za-z0-9._-]{12,}', 'Bearer [DIREDAKSI]', 'gi'
      ),
      'xox[baprs]-[A-Za-z0-9-]{10,}', '[DIREDAKSI]', 'gi'
    )
  END;
$$;

CREATE OR REPLACE FUNCTION public.planner_redact_audit_jsonb(p_data jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_obj jsonb := '{}'::jsonb;
  v_arr jsonb := '[]'::jsonb;
  v_key text;
  v_val jsonb;
  v_elem jsonb;
BEGIN
  IF p_data IS NULL THEN
    RETURN NULL;
  END IF;

  IF jsonb_typeof(p_data) = 'object' THEN
    FOR v_key, v_val IN SELECT key, value FROM jsonb_each(p_data) LOOP
      IF v_key ~* '(secret|token|password|passwd|ciphertext|api_key|private_key|server_key|client_key|credential|auth_key|bank_account|rekening|webhook|bearer|cookie|session_token|prepare_token|lock_token|verification_token|code_hash|token_hash|external_payment_id)' THEN
        v_obj := v_obj || jsonb_build_object(v_key, '[DIREDAKSI]');
      ELSE
        v_obj := v_obj || jsonb_build_object(v_key, public.planner_redact_audit_jsonb(v_val));
      END IF;
    END LOOP;
    RETURN v_obj;
  ELSIF jsonb_typeof(p_data) = 'array' THEN
    FOR v_elem IN SELECT value FROM jsonb_array_elements(p_data) LOOP
      v_arr := v_arr || jsonb_build_array(public.planner_redact_audit_jsonb(v_elem));
    END LOOP;
    RETURN v_arr;
  ELSIF jsonb_typeof(p_data) = 'string' THEN
    RETURN to_jsonb(public.planner_redact_secret_text(p_data #>> '{}'));
  END IF;

  RETURN p_data;
END;
$$;

CREATE OR REPLACE FUNCTION public.planner_audit_events_redact_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.nilai_sebelum := public.planner_redact_audit_jsonb(NEW.nilai_sebelum);
  NEW.nilai_sesudah := public.planner_redact_audit_jsonb(NEW.nilai_sesudah);
  NEW.catatan := public.planner_redact_secret_text(NEW.catatan);
  RETURN NEW;
END;
$$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_i5_audit_events_redact_before_insert'
      AND tgrelid = 'public.audit_events'::regclass
  ) THEN
    CREATE TRIGGER trg_i5_audit_events_redact_before_insert
      BEFORE INSERT ON public.audit_events
      FOR EACH ROW
      EXECUTE FUNCTION public.planner_audit_events_redact_before_insert();
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.planner_reject_audit_events_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'audit_events bersifat append-only dan tidak dapat diubah atau dihapus'
    USING ERRCODE = '42501';
END;
$$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_i5_audit_events_no_mut_row'
      AND tgrelid = 'public.audit_events'::regclass
  ) THEN
    CREATE TRIGGER trg_i5_audit_events_no_mut_row
      BEFORE UPDATE OR DELETE ON public.audit_events
      FOR EACH ROW
      EXECUTE FUNCTION public.planner_reject_audit_events_mutation();
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_i5_audit_events_no_mut_stmt'
      AND tgrelid = 'public.audit_events'::regclass
  ) THEN
    CREATE TRIGGER trg_i5_audit_events_no_mut_stmt
      BEFORE UPDATE OR DELETE ON public.audit_events
      FOR EACH STATEMENT
      EXECUTE FUNCTION public.planner_reject_audit_events_mutation();
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.planner_trg_audit_business_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row jsonb;
  v_old jsonb;
  v_new jsonb;
  v_org_id uuid;
  v_project_id uuid;
  v_journal_id uuid;
  v_estimation_id uuid;
  v_entitas_id text;
  v_aksi text;
  v_aktor text;
  v_aktor_id text;
  v_sumber text;
  v_sesi_id text;
  v_rencana_id text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_old := NULL;
    v_new := to_jsonb(NEW);
    v_row := v_new;
    v_aksi := TG_TABLE_NAME || '.created';
  ELSIF TG_OP = 'UPDATE' THEN
    v_old := to_jsonb(OLD);
    v_new := to_jsonb(NEW);
    v_row := v_new;
    v_aksi := TG_TABLE_NAME || '.updated';
  ELSE
    v_old := to_jsonb(OLD);
    v_new := NULL;
    v_row := v_old;
    v_aksi := TG_TABLE_NAME || '.deleted';
  END IF;

  IF v_row ? 'org_id' AND NULLIF(v_row->>'org_id', '') IS NOT NULL THEN
    v_org_id := (v_row->>'org_id')::uuid;
  ELSIF TG_TABLE_NAME = 'planner_organizations' AND NULLIF(v_row->>'id', '') IS NOT NULL THEN
    v_org_id := (v_row->>'id')::uuid;
  ELSIF v_row ? 'project_id' AND NULLIF(v_row->>'project_id', '') IS NOT NULL THEN
    v_project_id := (v_row->>'project_id')::uuid;
    SELECT p.org_id INTO v_org_id FROM public.planner_projects p WHERE p.id = v_project_id;
  ELSIF v_row ? 'journal_id' AND NULLIF(v_row->>'journal_id', '') IS NOT NULL THEN
    v_journal_id := (v_row->>'journal_id')::uuid;
    SELECT j.org_id INTO v_org_id FROM public.planner_journal_entries j WHERE j.id = v_journal_id;
  ELSIF v_row ? 'estimation_id' AND NULLIF(v_row->>'estimation_id', '') IS NOT NULL THEN
    v_estimation_id := (v_row->>'estimation_id')::uuid;
    SELECT e.org_id INTO v_org_id FROM public.planner_estimations e WHERE e.id = v_estimation_id;
  END IF;

  IF v_org_id IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.planner_organizations o WHERE o.id = v_org_id) THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  v_entitas_id := COALESCE(NULLIF(v_row->>'id', ''), NULLIF(v_row->>'org_id', ''));

  v_aktor := NULLIF(current_setting('app.audit_actor', true), '');
  IF v_aktor IS NULL OR v_aktor NOT IN ('pengguna', 'ai', 'sistem') THEN
    IF TG_TABLE_NAME LIKE 'planner_agent_%' THEN
      v_aktor := 'ai';
    ELSIF auth.uid() IS NOT NULL THEN
      v_aktor := 'pengguna';
    ELSE
      v_aktor := 'sistem';
    END IF;
  END IF;

  v_aktor_id := COALESCE(
    NULLIF(current_setting('app.audit_actor_id', true), ''),
    auth.uid()::text,
    v_row->>'updated_by',
    v_row->>'created_by',
    v_row->>'recorded_by',
    'sistem'
  );

  v_sumber := NULLIF(current_setting('app.audit_source', true), '');
  IF v_sumber IS NULL OR v_sumber NOT IN ('ui', 'chat', 'plan', 'job', 'db_trigger') THEN
    v_sumber := CASE
      WHEN TG_TABLE_NAME IN ('planner_agent_plans', 'planner_agent_plan_steps') THEN 'plan'
      WHEN TG_TABLE_NAME LIKE 'planner_agent_%' THEN 'chat'
      ELSE 'db_trigger'
    END;
  END IF;

  v_sesi_id := COALESCE(NULLIF(current_setting('app.audit_session_id', true), ''), v_row->>'session_id', v_row->>'run_id');
  v_rencana_id := COALESCE(NULLIF(current_setting('app.audit_plan_id', true), ''), v_row->>'plan_id');

  INSERT INTO public.audit_events (
    org_id, aktor, aktor_id, aksi, entitas, entitas_id,
    nilai_sebelum, nilai_sesudah, sumber, sesi_id, rencana_id, hasil, catatan
  ) VALUES (
    v_org_id, v_aktor, v_aktor_id, v_aksi, TG_TABLE_NAME, v_entitas_id,
    v_old, v_new, v_sumber, v_sesi_id, v_rencana_id, 'berhasil',
    'Otomatis dari perubahan ' || TG_TABLE_NAME
  );

  RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION public.planner_trg_audit_business_change() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.planner_trg_audit_business_change() TO service_role;

DO $$
DECLARE
  v_tbl text;
  v_trg text;
  v_tables text[] := ARRAY[
    'planner_projects',
    'planner_work_items',
    'planner_rap_items',
    'planner_cost_realizations',
    'planner_project_incomes',
    'planner_journal_entries',
    'planner_receivables',
    'planner_payables',
    'planner_org_members',
    'planner_attendance_records',
    'planner_payroll_entries',
    'planner_bon_requests',
    'planner_estimations',
    'planner_opex_realizations',
    'planner_project_transfers',
    'planner_agent_plans',
    'planner_agent_plan_steps',
    'planner_agent_actions',
    'planner_agent_tasks',
    'backup_settings'
  ];
BEGIN
  FOREACH v_tbl IN ARRAY v_tables LOOP
    v_trg := 'trg_i5_audit_' || v_tbl;
    IF to_regclass('public.' || v_tbl) IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM pg_trigger
      WHERE tgname = v_trg
        AND tgrelid = ('public.' || v_tbl)::regclass
    ) THEN
      EXECUTE format(
        'CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.planner_trg_audit_business_change()',
        v_trg, v_tbl
      );
    END IF;
  END LOOP;
END $$;
