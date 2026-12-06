-- Fase B1: Hardening keamanan EXECUTE privileges untuk fungsi SECURITY DEFINER & agen sensitif.
-- Strictly additive/idempotent: ZERO DROP / TRUNCATE / data deletion.
-- 1. Cabut EXECUTE dari PUBLIC & anon pada seluruh fungsi SECURITY DEFINER non-RLS/non-promo (termasuk trigger functions)
--    serta 3 fungsi agen SECURITY INVOKER agar anon tidak dapat memanggilnya.
-- 2. Pisahkan GRANT khusus service_role untuk cron/backfill/amortize/migrasi/cleanup.
-- 3. Perketat search_path + guard auth pada planner_find_user_id_by_email & seed_default_chart_of_accounts.
-- Catatan: RLS helpers (is_org_member, is_platform_admin, planner_auth_*, planner_can_write_project,
--          user_has_bonus_app_access, user_has_product) & get_estimator_standard_launch_promo
--          sengaja dipertahankan karena dipakai evaluasi kebijakan RLS / banner promo publik.

CREATE OR REPLACE FUNCTION public.planner_find_user_id_by_email(p_email text)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user_id uuid;
BEGIN
  IF coalesce(auth.role(), '') = 'anon'
     OR (auth.uid() IS NULL AND current_user NOT IN ('postgres', 'service_role', 'supabase_admin') AND coalesce(auth.role(), '') <> 'service_role')
  THEN
    RAISE EXCEPTION 'akses_ditolak' USING ERRCODE = '42501';
  END IF;

  SELECT u.id INTO v_user_id
  FROM auth.users u
  WHERE lower(u.email) = lower(p_email)
  LIMIT 1;

  RETURN v_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.seed_default_chart_of_accounts(p_org_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_org_id IS NULL THEN
    RAISE EXCEPTION 'org_id required';
  END IF;

  IF coalesce(auth.role(), '') = 'anon' THEN
    RAISE EXCEPTION 'akses_ditolak' USING ERRCODE = '42501';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_org_member(p_org_id, 'owner') THEN
    RAISE EXCEPTION 'di_luar_wewenang' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.planner_finance_accounts (org_id, type, category, name, is_system)
  SELECT p_org_id, v.acc_type, v.acc_category, v.acc_name, true
  FROM (VALUES
    ('kas', 'aktiva', 'Kas Bisnis'),
    ('piutang', 'aktiva', 'Piutang Usaha'),
    ('piutang_retensi', 'aktiva', 'Piutang Retensi'),
    ('stok', 'aktiva', 'Persediaan Barang'),
    ('aset_tetap', 'aktiva', 'Properti & Peralatan'),
    ('akumulasi_penyusutan', 'pasiva', 'Akumulasi Penyusutan'),
    ('prabayar', 'aktiva', 'Biaya Dibayar Dimuka'),
    ('uang_muka_klien', 'pasiva', 'Uang Muka Klien'),
    ('hutang_dagang', 'pasiva', 'Hutang Dagang'),
    ('hutang_gaji', 'pasiva', 'Hutang Gaji & Upah'),
    ('hutang_pajak', 'pasiva', 'Hutang Pajak'),
    ('hutang_lain', 'pasiva', 'Hutang Lain-lain'),
    ('modal_disetor', 'pasiva', 'Modal Disetor'),
    ('dividen', 'pasiva', 'Dividen / Prive'),
    ('laba_ditahan', 'pasiva', 'Laba Ditahan'),
    ('pendapatan_proyek', 'pendapatan', 'Pendapatan Proyek'),
    ('hpp_material', 'beban', 'HPP Proyek - Material'),
    ('hpp_labor', 'beban', 'HPP Proyek - Tenaga Kerja'),
    ('hpp_equipment', 'beban', 'HPP Proyek - Peralatan'),
    ('hpp_overhead', 'beban', 'HPP Proyek - Overhead'),
    ('hpp_other', 'beban', 'HPP Proyek - Lainnya'),
    ('hpp_uncategorized', 'beban', 'HPP Proyek - Belum Dikategorikan'),
    ('beban_opex', 'beban', 'Beban Operasional'),
    ('beban_penyusutan', 'beban', 'Beban Penyusutan'),
    ('laba', 'pasiva', 'Laba Periode Berjalan')
  ) AS v(acc_type, acc_category, acc_name)
  WHERE NOT EXISTS (
    SELECT 1 FROM public.planner_finance_accounts a
    WHERE a.org_id = p_org_id AND a.type = v.acc_type AND a.is_system = true AND a.project_id IS NULL
  );
END;
$$;

-- Kelompok A: Cron, backfill, amortisasi, migrasi & maintenance -> service_role SAJA
REVOKE ALL ON FUNCTION public.planner_agent_dispatch_morning(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.planner_agent_dispatch_morning(timestamptz) TO service_role;

REVOKE ALL ON FUNCTION public.planner_backfill_cost_journals() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.planner_backfill_cost_journals() TO service_role;

REVOKE ALL ON FUNCTION public.planner_finance_daily_amortize() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.planner_finance_daily_amortize() TO service_role;

REVOKE ALL ON FUNCTION public.planner_migrate_f1_ledger(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.planner_migrate_f1_ledger(uuid, boolean) TO service_role;

REVOKE ALL ON FUNCTION public.cleanup_email_snippets() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_email_snippets() TO service_role;

REVOKE ALL ON FUNCTION public.cleanup_old_parse_events() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_old_parse_events() TO service_role;

-- Kelompok B: Fungsi agen, profil, keuangan, household & app -> authenticated & service_role SAJA
REVOKE ALL ON FUNCTION public.planner_agent_claim_next_task(uuid, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planner_agent_claim_next_task(uuid, text, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.planner_agent_consume_quota(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planner_agent_consume_quota(uuid, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.planner_agent_log_usage(uuid, uuid, uuid, text, text, boolean, integer, double precision, integer, integer, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planner_agent_log_usage(uuid, uuid, uuid, text, text, boolean, integer, double precision, integer, integer, numeric, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.planner_company_profile_upsert(uuid, jsonb, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planner_company_profile_upsert(uuid, jsonb, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.planner_find_user_id_by_email(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planner_find_user_id_by_email(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.seed_default_chart_of_accounts(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seed_default_chart_of_accounts(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.planner_agent_commit_finance_entry(uuid, text, text, text, date, text, text, uuid, jsonb, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planner_agent_commit_finance_entry(uuid, text, text, text, date, text, text, uuid, jsonb, text, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.planner_agent_evaluate_autonomy_transition(uuid, text, text, text, text, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planner_agent_evaluate_autonomy_transition(uuid, text, text, text, text, jsonb, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.planner_manager_write_evidence_brief(uuid, date, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planner_manager_write_evidence_brief(uuid, date, text, text, jsonb) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.asfin_saldo_upto(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.asfin_saldo_upto(date) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.create_household(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_household(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.create_household_invite(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_household_invite(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.join_household_by_code(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_household_by_code(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.generate_import_address(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_import_address(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_benchmark_cohort_stats(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_benchmark_cohort_stats(text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.increment_template_edit(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.increment_template_edit(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.increment_template_success(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.increment_template_success(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.promote_template_to_community(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.promote_template_to_community(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.recalc_community_score(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recalc_community_score(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.stay_current_tenant_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stay_current_tenant_id() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.stay_next_transaction_number(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stay_next_transaction_number(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.stay_post_journal(uuid, text, date, text, text, text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stay_post_journal(uuid, text, date, text, text, text, uuid, jsonb) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.stay_seed_default_chart_of_accounts(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stay_seed_default_chart_of_accounts(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.stay_seed_finance_for_tenant(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stay_seed_finance_for_tenant(uuid) TO authenticated, service_role;

-- Kelompok C: Fungsi trigger SECURITY DEFINER -> cabut EXECUTE dari PUBLIC & anon (trigger tetap berjalan via pemilik tabel)
REVOKE ALL ON FUNCTION public.planner_apply_line_balance() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.planner_emit_agent_event() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.planner_ensure_wallet() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.planner_fill_derived_project_totals() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.planner_guard_org_privileged_cols() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.planner_guard_profile_privileged_cols() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.planner_sync_investor_total_invested() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.planner_touch_member_active() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.planner_validate_attendance_geofence() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.stay_trigger_payment_paid_update() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.stay_trigger_push_dispatch() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.track_planner_estimation_creation() FROM PUBLIC, anon;
