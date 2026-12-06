-- Rollback manual Fase A4 (TIDAK dijalankan otomatis)
DROP TABLE IF EXISTS public.planner_field_anomalies;
DROP TABLE IF EXISTS public.planner_channel_outbox;
ALTER TABLE public.planner_channel_questions DROP COLUMN IF EXISTS voice_path;
