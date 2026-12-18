-- Fase I (I1): Pendaftaran jadwal pg_cron untuk snapshot terjadwal & retensi.
DO $$
BEGIN
  IF to_regnamespace('cron') IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'planner-backup-scheduled-hourly') THEN
      PERFORM cron.schedule('planner-backup-scheduled-hourly', '10 * * * *', 'SELECT public.planner_backup_dispatch_scheduled(now());');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'planner-backup-retention-daily') THEN
      PERFORM cron.schedule('planner-backup-retention-daily', '15 19 * * *', 'SELECT public.planner_backup_run_retention(now());');
    END IF;
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;
