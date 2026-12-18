-- Rollback Fase J6 & J4
DROP POLICY IF EXISTS planner_realization_batches_update ON public.planner_realization_chat_batches;
DROP POLICY IF EXISTS planner_realization_batches_insert ON public.planner_realization_chat_batches;
DROP POLICY IF EXISTS planner_realization_batches_select ON public.planner_realization_chat_batches;

DROP POLICY IF EXISTS planner_realization_rules_update ON public.planner_realization_rules;
DROP POLICY IF EXISTS planner_realization_rules_insert ON public.planner_realization_rules;
DROP POLICY IF EXISTS planner_realization_rules_select ON public.planner_realization_rules;

-- hanya jalankan setelah ekspor data; tidak otomatis:
-- DROP TABLE IF EXISTS public.planner_realization_chat_batches;
-- DROP TABLE IF EXISTS public.planner_realization_rules;
