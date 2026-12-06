-- Rollback Plan untuk 20261206170000_a1_agent_reports_legacy_flag_and_stop_static_cron.sql
-- Catatan: Kolom aditif (report_kind, evidence_refs) aman dibiarkan agar data tetap utuh (tanpa DROP).
-- Rollback hanya mengaktifkan kembali cron/fungsi lama jika darurat dibutuhkan sebelum A9.

DO $$
DECLARE
  v_job_id bigint;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables WHERE table_schema = 'cron' AND table_name = 'job'
  ) THEN
    SELECT jobid INTO v_job_id FROM cron.job WHERE jobname = 'planner-agent-morning' LIMIT 1;
    IF v_job_id IS NOT NULL THEN
      PERFORM cron.alter_job(job_id := v_job_id, active := true);
    END IF;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.planner_agent_dispatch_morning(
  p_now timestamp with time zone DEFAULT now()
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_count integer := 0;
BEGIN
  WITH due AS (
    SELECT o.id, COALESCE(NULLIF(o.timezone, ''), 'Asia/Jakarta') AS tz
    FROM planner_organizations o
    WHERE EXTRACT(HOUR FROM (p_now AT TIME ZONE COALESCE(NULLIF(o.timezone, ''), 'Asia/Jakarta'))) = 7
  ),
  inserted AS (
    INSERT INTO planner_agent_reports (org_id, report_date, body)
    SELECT d.id, (p_now AT TIME ZONE d.tz)::date, 'Laporan pagi: antrean persetujuan dan proyek aktif.'
    FROM due d
    ON CONFLICT (org_id, report_date) DO NOTHING
    RETURNING org_id, report_date
  ),
  noted AS (
    INSERT INTO planner_notifications (user_id, org_id, type, title, message, data)
    SELECT m.user_id, i.org_id, 'agent_report', 'Laporan pagi',
      'Ringkasan agen untuk hari ini siap.',
      jsonb_build_object('report_date', i.report_date)
    FROM inserted i
    JOIN planner_org_members m
      ON m.org_id = i.org_id AND m.role = 'owner' AND m.status = 'active'
    RETURNING 1
  )
  SELECT count(*) INTO v_count FROM noted;
  RETURN v_count;
END;
$function$;
