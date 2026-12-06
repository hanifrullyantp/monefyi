-- Rencana Urungkan Manual Fase A9 Safety Hardening

DROP POLICY IF EXISTS planner_weekly_briefs_update ON public.planner_manager_weekly_briefs;
DROP POLICY IF EXISTS planner_weekly_briefs_insert ON public.planner_manager_weekly_briefs;
DROP POLICY IF EXISTS planner_weekly_briefs_select ON public.planner_manager_weekly_briefs;
DROP TABLE IF EXISTS public.planner_manager_weekly_briefs;

DROP POLICY IF EXISTS planner_correction_memory_bind_creator_insert ON public.planner_agent_correction_memory;
DROP POLICY IF EXISTS planner_agent_reports_update_manager ON public.planner_agent_reports;
DROP POLICY IF EXISTS planner_agent_reports_insert_manager ON public.planner_agent_reports;

ALTER TABLE public.planner_agent_correction_memory
  DROP CONSTRAINT IF EXISTS chk_planner_correction_memory_evidence_non_empty_elems;
ALTER TABLE public.planner_agent_reports
  DROP CONSTRAINT IF EXISTS chk_planner_agent_reports_evidence_non_empty_elems;

DROP FUNCTION IF EXISTS public.planner_valid_evidence_refs(jsonb);
