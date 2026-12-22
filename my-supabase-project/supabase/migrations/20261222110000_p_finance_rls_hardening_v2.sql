-- ============================================================================
-- Migration: Hardening RLS & Peran Tabel Keuangan v2 (Fase P, lanjutan)
-- Alasan: 20261220100000_p_finance_rls_hardening.sql SUDAH diterapkan ke
--   produksi (workflow Patch Supabase Finance RLS, run 50572637278). Perubahan
--   lanjutan tidak boleh mengedit migrasi yang sudah terpasang; migrasi ini
--   additive & idempoten sehingga aman dijalankan setelah versi pertama.
-- Tujuan:
--   1. Perluas cakupan tabel ledger (party, wallet, alokasi/attachment jurnal,
--      review queue, pajak, pinjaman, snapshot periode, report run, forecast,
--      reminder, transfer proyek) dengan policy finance_* berbasis peran.
--   2. Buang seluruh policy legacy non-finance_* pada tabel ledger agar tidak
--      ada policy permisif yang tertinggal.
--   3. Cabut hak akses role anon atas seluruh tabel ledger.
-- Idempoten: aman dijalankan berulang (DROP POLICY IF EXISTS / to_regclass).
-- Tidak menyentuh tabel absensi, daily log, work item, maupun bon.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.planner_role_rank(p_role text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE p_role
    WHEN 'owner' THEN 30
    WHEN 'admin' THEN 25
    WHEN 'manager' THEN 20
    WHEN 'finance' THEN 20
    WHEN 'worker' THEN 10
    ELSE 0
  END;
$$;

DO $$
BEGIN
  IF to_regclass('public.planner_org_members') IS NOT NULL THEN
    ALTER TABLE public.planner_org_members DROP CONSTRAINT IF EXISTS planner_org_members_role_check;
    ALTER TABLE public.planner_org_members
      ADD CONSTRAINT planner_org_members_role_check
      CHECK (role IN ('owner', 'admin', 'manager', 'finance', 'worker'));
  END IF;
END $$;

DO $$
DECLARE
  t text;
  pol record;
  has_org_id boolean;
  writer_tables text[] := ARRAY[
    'planner_finance_accounts','planner_journal_entries','planner_opex_categories',
    'planner_opex_budgets','planner_opex_realizations','planner_inventory_items',
    'planner_fixed_assets','planner_prepaid_items','planner_receivables','planner_payables',
    'planner_investors','planner_investor_transactions','planner_receivable_payments',
    'planner_payable_payments','planner_parties','planner_wallets','planner_journal_allocations',
    'planner_journal_attachments','planner_revenue_recognition_schedules',
    'planner_finance_review_queue','planner_org_tax_configs','planner_financing_loans',
    'planner_finance_period_snapshots','planner_finance_report_runs',
    'planner_finance_revenue_forecasts','planner_finance_reminders','planner_project_transfers'
  ];
  revoke_tables text[] := ARRAY[
    'planner_finance_accounts','planner_journal_entries','planner_journal_lines','planner_journal_allocations',
    'planner_journal_attachments','planner_parties','planner_wallets','planner_opex_categories',
    'planner_opex_budgets','planner_opex_realizations','planner_inventory_items','planner_fixed_assets',
    'planner_prepaid_items','planner_receivables','planner_payables','planner_investors',
    'planner_investor_transactions','planner_receivable_payments','planner_payable_payments',
    'planner_revenue_recognition_schedules','planner_finance_review_queue','planner_org_tax_configs',
    'planner_financing_loans','planner_finance_period_snapshots','planner_finance_report_runs',
    'planner_finance_revenue_forecasts','planner_finance_reminders','planner_project_transfers'
  ];
BEGIN
  FOREACH t IN ARRAY revoke_tables LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', t);
    END IF;
  END LOOP;

  FOREACH t IN ARRAY writer_tables LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      CONTINUE;
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = t AND column_name = 'org_id'
    ) INTO has_org_id;

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_all', t);
    IF t IN ('planner_receivable_payments', 'planner_payable_payments') THEN
      EXECUTE format(
        'DROP POLICY IF EXISTS %I ON public.%I',
        'org_member_all_' || replace(t, 'planner_', ''), t
      );
    END IF;

    -- Buang seluruh policy legacy non-finance_* agar tidak ada policy permisif yang tertinggal.
    FOR pol IN
      SELECT policyname
      FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = t
        AND policyname NOT LIKE 'finance\_%'
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, t);
    END LOOP;

    IF NOT has_org_id THEN
      CONTINUE;
    END IF;

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'finance_read_' || t, t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'finance_insert_' || t, t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'finance_update_' || t, t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'finance_delete_' || t, t);

    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.is_org_member(org_id, ''manager''))',
      'finance_read_' || t, t
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (public.is_org_member(org_id, ''manager''))',
      'finance_insert_' || t, t
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (public.is_org_member(org_id, ''manager'')) WITH CHECK (public.is_org_member(org_id, ''manager''))',
      'finance_update_' || t, t
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.is_org_member(org_id, ''manager''))',
      'finance_delete_' || t, t
    );
  END LOOP;

  -- planner_journal_lines tidak memiliki kolom org_id; gating lewat jurnal induk.
  IF to_regclass('public.planner_journal_lines') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.planner_journal_lines ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS planner_journal_lines_all ON public.planner_journal_lines';
    EXECUTE 'DROP POLICY IF EXISTS planner_journal_lines_read ON public.planner_journal_lines';
    EXECUTE 'DROP POLICY IF EXISTS planner_journal_lines_write ON public.planner_journal_lines';
    EXECUTE 'DROP POLICY IF EXISTS planner_journal_lines_insert ON public.planner_journal_lines';
    EXECUTE 'DROP POLICY IF EXISTS finance_read_planner_journal_lines ON public.planner_journal_lines';
    EXECUTE 'DROP POLICY IF EXISTS finance_insert_planner_journal_lines ON public.planner_journal_lines';
    EXECUTE 'DROP POLICY IF EXISTS finance_update_planner_journal_lines ON public.planner_journal_lines';
    EXECUTE 'DROP POLICY IF EXISTS finance_delete_planner_journal_lines ON public.planner_journal_lines';

    EXECUTE $p$
      CREATE POLICY finance_read_planner_journal_lines ON public.planner_journal_lines
      FOR SELECT TO authenticated
      USING (EXISTS (
        SELECT 1 FROM public.planner_journal_entries e
        WHERE e.id = planner_journal_lines.journal_id
          AND public.is_org_member(e.org_id, 'manager')
      ))
    $p$;
    EXECUTE $p$
      CREATE POLICY finance_insert_planner_journal_lines ON public.planner_journal_lines
      FOR INSERT TO authenticated
      WITH CHECK (EXISTS (
        SELECT 1 FROM public.planner_journal_entries e
        WHERE e.id = planner_journal_lines.journal_id
          AND public.is_org_member(e.org_id, 'manager')
      ))
    $p$;
    EXECUTE $p$
      CREATE POLICY finance_update_planner_journal_lines ON public.planner_journal_lines
      FOR UPDATE TO authenticated
      USING (EXISTS (
        SELECT 1 FROM public.planner_journal_entries e
        WHERE e.id = planner_journal_lines.journal_id
          AND public.is_org_member(e.org_id, 'manager')
      ))
      WITH CHECK (EXISTS (
        SELECT 1 FROM public.planner_journal_entries e
        WHERE e.id = planner_journal_lines.journal_id
          AND public.is_org_member(e.org_id, 'manager')
      ))
    $p$;
    EXECUTE $p$
      CREATE POLICY finance_delete_planner_journal_lines ON public.planner_journal_lines
      FOR DELETE TO authenticated
      USING (EXISTS (
        SELECT 1 FROM public.planner_journal_entries e
        WHERE e.id = planner_journal_lines.journal_id
          AND public.is_org_member(e.org_id, 'manager')
      ))
    $p$;
  END IF;
END $$;

-- Verifikasi cepat (dijalankan juga oleh scripts/patch-supabase-finance-rls.sh):
--   SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public'
--   AND tablename LIKE 'planner_%' AND policyname LIKE 'finance_%';
