-- Tambah trigger FOR EACH STATEMENT pada planner_autonomy_promotion_logs agar segala percobaan UPDATE/DELETE (termasuk 0 baris) selalu ditolak dengan 42501.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_a11_reject_promotion_log_stmt'
      AND tgrelid = 'public.planner_autonomy_promotion_logs'::regclass
  ) THEN
    CREATE TRIGGER trg_a11_reject_promotion_log_stmt
      BEFORE UPDATE OR DELETE ON public.planner_autonomy_promotion_logs
      FOR EACH STATEMENT
      EXECUTE FUNCTION public.planner_reject_autonomy_promotion_log_mutation();
  END IF;
END;
$$;
