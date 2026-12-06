-- Manual Rollback for 20261206230000_b1_revoke_anon_security_definer.sql
-- Catatan: Hanya memulihkan GRANT jika diperlukan untuk debugging darurat; tidak disarankan membuka anon kembali.
GRANT EXECUTE ON FUNCTION public.planner_agent_claim_next_task(uuid, text, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.planner_agent_consume_quota(uuid, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.planner_agent_log_usage(uuid, uuid, uuid, text, text, boolean, integer, double precision, integer, integer, numeric, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.planner_company_profile_upsert(uuid, jsonb, integer) TO authenticated, service_role;
