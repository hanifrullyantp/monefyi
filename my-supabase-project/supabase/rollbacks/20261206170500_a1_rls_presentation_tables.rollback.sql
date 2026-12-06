-- Rollback Plan untuk 20261206170500_a1_rls_presentation_tables.sql
-- Pulihkan tabel presentasi jika aplikasi mengalami kendala setelah RLS diaktifkan:

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['attendees', 'questions', 'rt_events', 'scores', 'sessions', 'stage_state']
  LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_service_role_all', tbl);
      EXECUTE format('ALTER TABLE public.%I DISABLE ROW LEVEL SECURITY', tbl);
    END IF;
  END LOOP;
END $$;
