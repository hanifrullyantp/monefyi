-- Manual Rollback for 20261206222000_a11_autonomy_safety_hardening.sql
DROP TRIGGER IF EXISTS trg_a11_auto_demote_on_critical_shadow ON public.planner_shadow_evaluations;
DROP TRIGGER IF EXISTS trg_a11_auto_demote_on_incident ON public.planner_incident_postmortems;
DROP TRIGGER IF EXISTS trg_a11_reject_promotion_log_mutation ON public.planner_autonomy_promotion_logs;
DROP FUNCTION IF EXISTS public.planner_auto_demote_on_critical_shadow();
DROP FUNCTION IF EXISTS public.planner_auto_demote_on_incident();
DROP FUNCTION IF EXISTS public.planner_reject_autonomy_promotion_log_mutation();
ALTER TABLE public.planner_autonomy_promotion_logs DROP CONSTRAINT IF EXISTS chk_planner_autonomy_promotion_logs_canonical_keys;
ALTER TABLE public.planner_autonomy_policies DROP CONSTRAINT IF EXISTS chk_planner_autonomy_policies_canonical_keys;
DROP FUNCTION IF EXISTS public.planner_canonical_intent(text);
