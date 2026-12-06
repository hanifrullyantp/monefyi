-- Fase A1: Aktifkan RLS minimum aman pada 6 tabel aplikasi presentasi
-- (`interactive-luxury-presentation-app` memakai koneksi server-side `pg.Pool` via `DATABASE_URL`).
-- Tidak mengaktifkan FORCE ROW LEVEL SECURITY agar owner/postgres pool tetap berjalan lancar;
-- hanya role `service_role` yang diberi policy eksplisit sehingga akses `anon` & `authenticated` otomatis ditolak RLS.

DO $$
DECLARE
  tbl text;
  pol_name text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['attendees', 'questions', 'rt_events', 'scores', 'sessions', 'stage_state']
  LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      pol_name := tbl || '_service_role_all';
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public' AND tablename = tbl AND policyname = pol_name
      ) THEN
        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)',
          pol_name,
          tbl
        );
      END IF;
    END IF;
  END LOOP;
END $$;
