-- Manual Rollback for 20261206223000_a11_org_id_lock_and_canonical_parity.sql
DROP TRIGGER IF EXISTS trg_a11_guard_promotion_log_insert ON public.planner_autonomy_promotion_logs;
DROP FUNCTION IF EXISTS public.planner_guard_autonomy_promotion_log_insert();
-- Kembalikan definisi fungsi ke versi 20261206222000_a11_autonomy_safety_hardening.sql bila rollback diperlukan.
