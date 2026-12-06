-- Manual Rollback for 20261206220500_a11_autonomy_promotion_audit_and_rpc.sql
DROP TRIGGER IF EXISTS trg_a11_guard_autonomy_policy_l2 ON public.planner_autonomy_policies;
DROP FUNCTION IF EXISTS public.planner_agent_evaluate_autonomy_transition(uuid, text, text, text, text, jsonb, text);
DROP FUNCTION IF EXISTS public.planner_guard_autonomy_policy_l2();
DROP FUNCTION IF EXISTS public.planner_is_locked_autonomy_intent(text);
DROP TABLE IF EXISTS public.planner_autonomy_promotion_logs;
