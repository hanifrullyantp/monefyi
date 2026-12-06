-- Manual rollback for 20261206194000_a5_finance_agent_safety_hardening.sql
REVOKE SELECT ON public.planner_v_party_debt_detail FROM authenticated;
-- Re-apply 20261206193000_a5_finance_agent_party_debt_and_idempotency.sql if reverting function body.
