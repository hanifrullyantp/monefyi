-- Referensi rollback non-destruktif untuk migrasi 20261209130000_i1_i5_i6_backup_audit_tables.sql.
-- CATATAN: Jangan pernah menjalankan DROP/TRUNCATE pada produksi tanpa persetujuan tertulis pemilik.
-- Gunakan skrip ini hanya untuk menonaktifkan job & trigger jika diperlukan isolasi darurat:

DO $$
BEGIN
  IF to_regnamespace('cron') IS NOT NULL THEN
    PERFORM cron.unschedule(jobid)
    FROM cron.job
    WHERE jobname IN ('planner-backup-scheduled-hourly', 'planner-backup-retention-daily');
  END IF;
END $$;

UPDATE public.backup_settings SET scheduled_enabled = false WHERE scheduled_enabled = true;
