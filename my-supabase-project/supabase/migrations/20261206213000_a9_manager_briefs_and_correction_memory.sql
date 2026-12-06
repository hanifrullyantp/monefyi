-- Fase A9 (08g): Guard Brief Bukti-Terikat, Memori Koreksi Penolakan Pemilik,
-- dan RPC `planner_manager_write_evidence_brief`.
-- Bersifat strictly additive. Tidak mengaktifkan ulang cron morning statis.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_planner_agent_reports_kind'
  ) THEN
    ALTER TABLE public.planner_agent_reports
      ADD CONSTRAINT chk_planner_agent_reports_kind
      CHECK (
        report_kind IN ('legacy_placeholder', 'evidence_bound', 'daily_brief', 'weekly_brief')
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_planner_agent_reports_evidence_required'
  ) THEN
    ALTER TABLE public.planner_agent_reports
      ADD CONSTRAINT chk_planner_agent_reports_evidence_required
      CHECK (
        report_kind = 'legacy_placeholder'
        OR (
          jsonb_typeof(evidence_refs) = 'array'
          AND jsonb_array_length(evidence_refs) >= 1
          AND body <> 'Laporan pagi: antrean persetujuan dan proyek aktif.'
        )
      );
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_planner_agent_reports_org_date_kind
  ON public.planner_agent_reports (org_id, report_date, report_kind)
  WHERE report_kind <> 'legacy_placeholder';

CREATE TABLE IF NOT EXISTS public.planner_agent_correction_memory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  agent_id text NOT NULL,
  sop_id text,
  action_key text NOT NULL,
  pattern_key text NOT NULL,
  rejection_reason text NOT NULL,
  correction_rule text NOT NULL,
  evidence_refs jsonb NOT NULL CHECK (
    jsonb_typeof(evidence_refs) = 'array' AND jsonb_array_length(evidence_refs) >= 1
  ),
  active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, pattern_key)
);

CREATE INDEX IF NOT EXISTS idx_planner_agent_correction_memory_org_active
  ON public.planner_agent_correction_memory (org_id, active, agent_id, created_at DESC);

ALTER TABLE public.planner_agent_correction_memory ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.planner_agent_correction_memory TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'planner_agent_correction_memory'
      AND policyname = 'planner_correction_memory_select'
  ) THEN
    CREATE POLICY planner_correction_memory_select
      ON public.planner_agent_correction_memory
      FOR SELECT
      USING (public.is_org_member(org_id, 'worker'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'planner_agent_correction_memory'
      AND policyname = 'planner_correction_memory_insert'
  ) THEN
    CREATE POLICY planner_correction_memory_insert
      ON public.planner_agent_correction_memory
      FOR INSERT
      WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'planner_agent_correction_memory'
      AND policyname = 'planner_correction_memory_update'
  ) THEN
    CREATE POLICY planner_correction_memory_update
      ON public.planner_agent_correction_memory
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

  IF p_evidence_refs IS NULL OR jsonb_typeof(p_evidence_refs) <> 'array' OR jsonb_array_length(p_evidence_refs) < 1 THEN
    RAISE EXCEPTION 'Brief wajib menyertakan minimal 1 evidence_refs yang valid.';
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
  ON CONFLICT (org_id, report_date, report_kind)
    WHERE report_kind <> 'legacy_placeholder'
  DO UPDATE SET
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
