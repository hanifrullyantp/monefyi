-- Fase A1: Tandai 775 baris laporan pagi statis lama sebagai legacy_placeholder
-- dan hentikan generator/cron laporan pagi statis hingga Fase A9 (evidence-bound brief).
-- Bersifat aditif: tidak ada DELETE, DROP, atau TRUNCATE.

ALTER TABLE public.planner_agent_reports
  ADD COLUMN IF NOT EXISTS report_kind text NOT NULL DEFAULT 'legacy_placeholder',
  ADD COLUMN IF NOT EXISTS evidence_refs jsonb NOT NULL DEFAULT '[]'::jsonb;

UPDATE public.planner_agent_reports
SET report_kind = 'legacy_placeholder'
WHERE body = 'Laporan pagi: antrean persetujuan dan proyek aktif.'
  AND report_kind IS DISTINCT FROM 'legacy_placeholder';

ALTER TABLE public.planner_agent_reports
  ALTER COLUMN report_kind SET DEFAULT 'evidence_bound';

DO $$
DECLARE
  v_job_id bigint;
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'cron' AND table_name = 'job'
  ) THEN
    SELECT jobid INTO v_job_id
    FROM cron.job
    WHERE jobname = 'planner-agent-morning' AND active IS TRUE
    LIMIT 1;
    IF v_job_id IS NOT NULL THEN
      PERFORM cron.alter_job(job_id := v_job_id, active := false);
    END IF;
  END IF;
EXCEPTION
  WHEN insufficient_privilege OR undefined_table THEN
    -- Tetap aman karena fungsi planner_agent_dispatch_morning diubah ke no-op 0 baris.
    NULL;
END $$;

CREATE OR REPLACE FUNCTION public.planner_agent_dispatch_morning(
  p_now timestamptz DEFAULT now()
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  -- Dihentikan di Fase A1 sampai generator brief berbasis evidence_refs (Fase A9) aktif.
  RETURN 0;
END;
$function$;
