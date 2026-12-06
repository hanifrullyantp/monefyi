-- Fase A9 Safety Hardening (Strictly Additive — Menindaklanjuti Audit Independen A9):
-- 1. Menambah GRANT INSERT, UPDATE & RLS policy INSERT/UPDATE pada `planner_agent_reports` untuk manager/owner.
-- 2. Menambah tabel khusus `planner_manager_weekly_briefs` ber-RLS agar `weekly_brief` tidak pernah menimpa `daily_brief` di tanggal sama.
-- 3. Menambah validator JSONB `planner_valid_evidence_refs(jsonb)` untuk menolak `[null]`/`[""]`/`["  "]` di semua CHECK & RPC.
-- 4. Mengunci `created_by = auth.uid()` lewat RESTRICTIVE policy pada `planner_agent_correction_memory`.

CREATE OR REPLACE FUNCTION public.planner_valid_evidence_refs(p_refs jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT
    p_refs IS NOT NULL
    AND jsonb_typeof(p_refs) = 'array'
    AND jsonb_array_length(p_refs) >= 1
    AND NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(p_refs) AS elem
      WHERE jsonb_typeof(elem) <> 'string'
         OR btrim(elem #>> '{}') = ''
    );
$$;

GRANT EXECUTE ON FUNCTION public.planner_valid_evidence_refs(jsonb) TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_planner_agent_reports_evidence_non_empty_elems'
  ) THEN
    ALTER TABLE public.planner_agent_reports
      ADD CONSTRAINT chk_planner_agent_reports_evidence_non_empty_elems
      CHECK (
        report_kind = 'legacy_placeholder'
        OR public.planner_valid_evidence_refs(evidence_refs)
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_planner_correction_memory_evidence_non_empty_elems'
  ) THEN
    ALTER TABLE public.planner_agent_correction_memory
      ADD CONSTRAINT chk_planner_correction_memory_evidence_non_empty_elems
      CHECK (public.planner_valid_evidence_refs(evidence_refs));
  END IF;
END;
$$;

GRANT INSERT, UPDATE ON public.planner_agent_reports TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'planner_agent_reports'
      AND policyname = 'planner_agent_reports_insert_manager'
  ) THEN
    CREATE POLICY planner_agent_reports_insert_manager
      ON public.planner_agent_reports
      FOR INSERT
      WITH CHECK (
        public.is_org_member(org_id, 'manager')
        AND report_kind IN ('evidence_bound', 'daily_brief')
        AND public.planner_valid_evidence_refs(evidence_refs)
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'planner_agent_reports'
      AND policyname = 'planner_agent_reports_update_manager'
  ) THEN
    CREATE POLICY planner_agent_reports_update_manager
      ON public.planner_agent_reports
      FOR UPDATE
      USING (public.is_org_member(org_id, 'manager'))
      WITH CHECK (
        public.is_org_member(org_id, 'manager')
        AND report_kind IN ('evidence_bound', 'daily_brief')
        AND public.planner_valid_evidence_refs(evidence_refs)
      );
  END IF;
END;
$$;

ALTER TABLE public.planner_agent_correction_memory
  ALTER COLUMN created_by SET DEFAULT auth.uid();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'planner_agent_correction_memory'
      AND policyname = 'planner_correction_memory_bind_creator_insert'
  ) THEN
    CREATE POLICY planner_correction_memory_bind_creator_insert
      ON public.planner_agent_correction_memory
      AS RESTRICTIVE
      FOR INSERT
      TO authenticated
      WITH CHECK (created_by = auth.uid());
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.planner_manager_weekly_briefs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  week_end_date date NOT NULL,
  body text NOT NULL CHECK (
    btrim(body) <> ''
    AND body <> 'Laporan pagi: antrean persetujuan dan proyek aktif.'
  ),
  metrics_json jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(metrics_json) = 'array'),
  evidence_refs jsonb NOT NULL CHECK (public.planner_valid_evidence_refs(evidence_refs)),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, week_end_date)
);

CREATE INDEX IF NOT EXISTS idx_planner_manager_weekly_briefs_org_date
  ON public.planner_manager_weekly_briefs (org_id, week_end_date DESC);

ALTER TABLE public.planner_manager_weekly_briefs ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.planner_manager_weekly_briefs TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'planner_manager_weekly_briefs'
      AND policyname = 'planner_weekly_briefs_select'
  ) THEN
    CREATE POLICY planner_weekly_briefs_select
      ON public.planner_manager_weekly_briefs
      FOR SELECT
      USING (public.is_org_member(org_id, 'worker'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'planner_manager_weekly_briefs'
      AND policyname = 'planner_weekly_briefs_insert'
  ) THEN
    CREATE POLICY planner_weekly_briefs_insert
      ON public.planner_manager_weekly_briefs
      FOR INSERT
      WITH CHECK (
        public.is_org_member(org_id, 'manager')
        AND created_by = auth.uid()
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'planner_manager_weekly_briefs'
      AND policyname = 'planner_weekly_briefs_update'
  ) THEN
    CREATE POLICY planner_weekly_briefs_update
      ON public.planner_manager_weekly_briefs
      FOR UPDATE
      USING (public.is_org_member(org_id, 'manager'))
      WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.planner_manager_write_evidence_brief(
  p_org_id uuid,
  p_report_date date,
  p_report_kind text,
  p_body text,
  p_evidence_refs jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id uuid;
  v_trimmed_body text;
BEGIN
  IF auth.role() = 'anon' OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autentikasi pengguna diperlukan untuk menulis brief.';
  END IF;

  IF NOT public.is_org_member(p_org_id, 'manager') THEN
    RAISE EXCEPTION 'Hanya manajer atau pemilik organisasi yang berhak menulis brief.';
  END IF;

  IF p_report_kind NOT IN ('evidence_bound', 'daily_brief', 'weekly_brief') THEN
    RAISE EXCEPTION 'report_kind brief tidak valid: %', COALESCE(p_report_kind, '<null>');
  END IF;

  v_trimmed_body := btrim(COALESCE(p_body, ''));
  IF v_trimmed_body = '' OR v_trimmed_body = 'Laporan pagi: antrean persetujuan dan proyek aktif.' THEN
    RAISE EXCEPTION 'Isi brief tidak boleh kosong atau memakai teks placeholder statis.';
  END IF;

  IF NOT public.planner_valid_evidence_refs(p_evidence_refs) THEN
    RAISE EXCEPTION 'Brief wajib menyertakan minimal 1 evidence_refs string non-kosong.';
  END IF;

  IF p_report_kind = 'weekly_brief' THEN
    INSERT INTO public.planner_manager_weekly_briefs (
      org_id,
      week_end_date,
      body,
      evidence_refs,
      created_by
    )
    VALUES (
      p_org_id,
      p_report_date,
      v_trimmed_body,
      p_evidence_refs,
      auth.uid()
    )
    ON CONFLICT (org_id, week_end_date)
    DO UPDATE SET
      body = EXCLUDED.body,
      evidence_refs = EXCLUDED.evidence_refs,
      updated_at = now()
    RETURNING id INTO v_id;

    RETURN v_id;
  END IF;

  INSERT INTO public.planner_agent_reports (
    org_id,
    report_date,
    report_kind,
    body,
    evidence_refs
  )
  VALUES (
    p_org_id,
    p_report_date,
    p_report_kind,
    v_trimmed_body,
    p_evidence_refs
  )
  ON CONFLICT (org_id, report_date)
  DO UPDATE SET
    report_kind = EXCLUDED.report_kind,
    body = EXCLUDED.body,
    evidence_refs = EXCLUDED.evidence_refs
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.planner_manager_write_evidence_brief(
  uuid,
  date,
  text,
  text,
  jsonb
) TO authenticated;
