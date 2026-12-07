-- Rollback untuk migrasi 20261206110000_k2_atomic_period_close.sql
REVOKE ALL ON FUNCTION public.planner_finance_close_period_atomic(uuid, date, uuid, jsonb, boolean) FROM authenticated;
DROP FUNCTION IF EXISTS public.planner_finance_close_period_atomic(uuid, date, uuid, jsonb, boolean);

