-- Fase A9 (Fix Aditif): Menyelaraskan RPC `planner_manager_write_evidence_brief`
-- dengan constraint existing `planner_agent_reports_org_id_report_date_key` (`(org_id, report_date)`)
-- agar brief bukti-terikat baru dapat menggantikan baris `legacy_placeholder` di tanggal yang sama
-- tanpa pernah melanggar keunikan tanggal ataupun memakai DROP CONSTRAINT.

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
