-- Rollback manual untuk Fase A3 RPC profil perusahaan (TIDAK dijalankan otomatis)
DROP FUNCTION IF EXISTS public.planner_company_profile_upsert(uuid, jsonb, integer);
