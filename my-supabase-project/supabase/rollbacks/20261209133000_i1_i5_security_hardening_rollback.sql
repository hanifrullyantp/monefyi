-- Rollback non-destruktif untuk 20261209133000_i1_i5_security_hardening.sql
-- Hanya menghapus fungsi verifikasi baru; tidak pernah menjalankan DROP/TRUNCATE terhadap tabel data/jejak.
REVOKE ALL ON FUNCTION public.planner_verify_pg_snapshot_checksum(uuid) FROM PUBLIC, anon, authenticated, service_role;
DROP FUNCTION IF EXISTS public.planner_verify_pg_snapshot_checksum(uuid);
