-- Manual rollback for 20261206193000_a5_finance_agent_party_debt_and_idempotency.sql
REVOKE EXECUTE ON FUNCTION public.planner_get_party_debt(uuid, uuid, uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.planner_agent_commit_finance_entry(
  uuid, text, text, text, date, text, text, uuid, jsonb, text, uuid
) FROM authenticated;

DROP FUNCTION IF EXISTS public.planner_get_party_debt(uuid, uuid, uuid);
DROP VIEW IF EXISTS public.planner_v_party_debt_detail;
DROP FUNCTION IF EXISTS public.planner_agent_commit_finance_entry(
  uuid, text, text, text, date, text, text, uuid, jsonb, text, uuid
);
DROP INDEX IF EXISTS public.uq_planner_journal_entries_org_idempotency;
ALTER TABLE public.planner_journal_entries
  DROP COLUMN IF EXISTS idempotency_key;
