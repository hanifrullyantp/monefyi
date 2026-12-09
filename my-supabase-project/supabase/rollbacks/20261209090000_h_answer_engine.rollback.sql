-- Rollback Fase H5–H6 (Mesin Jawab)
DROP TRIGGER IF EXISTS trg_planner_ai_promote_exemplar ON public.planner_ai_answer_traces;
DROP FUNCTION IF EXISTS public.planner_ai_promote_exemplar();
DROP FUNCTION IF EXISTS public.planner_ai_weekly_summary();
DROP FUNCTION IF EXISTS public.planner_ai_cluster_gaps();
DROP FUNCTION IF EXISTS public.planner_ai_metric(uuid, text, date, date, uuid, integer);

DROP POLICY IF EXISTS planner_ai_gaps_super_admin_update ON public.planner_ai_gap_proposals;
DROP POLICY IF EXISTS planner_ai_gaps_super_admin_select ON public.planner_ai_gap_proposals;
DROP POLICY IF EXISTS planner_ai_cache_rls ON public.planner_ai_answer_cache;
DROP POLICY IF EXISTS planner_ai_exemplars_select ON public.planner_ai_exemplars;
DROP POLICY IF EXISTS planner_ai_traces_update_feedback ON public.planner_ai_answer_traces;
DROP POLICY IF EXISTS planner_ai_traces_select ON public.planner_ai_answer_traces;
DROP POLICY IF EXISTS planner_ai_traces_insert ON public.planner_ai_answer_traces;

-- hanya jalankan setelah ekspor; tidak dijalankan otomatis:
-- DROP TABLE IF EXISTS public.planner_ai_gap_proposals;
-- DROP TABLE IF EXISTS public.planner_ai_answer_cache;
-- DROP TABLE IF EXISTS public.planner_ai_exemplars;
-- DROP TABLE IF EXISTS public.planner_ai_answer_traces;
