-- Rencana Urungkan Manual Fase A9 (hanya dijalankan secara eksplisit oleh pemilik bila rollback dibutuhkan)

DROP FUNCTION IF EXISTS public.planner_manager_write_evidence_brief(uuid, date, text, text, jsonb);

DROP POLICY IF EXISTS planner_correction_memory_update ON public.planner_agent_correction_memory;
DROP POLICY IF EXISTS planner_correction_memory_insert ON public.planner_agent_correction_memory;
DROP POLICY IF EXISTS planner_correction_memory_select ON public.planner_agent_correction_memory;
DROP TABLE IF EXISTS public.planner_agent_correction_memory;

DROP INDEX IF EXISTS public.uq_planner_agent_reports_org_date_kind;
ALTER TABLE public.planner_agent_reports
  DROP CONSTRAINT IF EXISTS chk_planner_agent_reports_evidence_required,
  DROP CONSTRAINT IF EXISTS chk_planner_agent_reports_kind;
