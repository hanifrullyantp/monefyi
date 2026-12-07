-- Fase K1: Satu Sumber Kebenaran Buku Besar, Agregasi Skala Besar (>5.000 entri), & Reklasifikasi 'laba' Legacy
-- STATUS: BLOCKED remote — JANGAN jalankan otomatis ke produksi; lihat docs/finance/DEPLOY-RUNBOOK.md.
-- Prinsip: 100% append-only (TANPA UPDATE/DELETE pada planner_journal_entries / planner_journal_lines).

-- 1. Tambah 'reclassification' ke constraint reference_type (append-only journal)
ALTER TABLE planner_journal_entries DROP CONSTRAINT IF EXISTS planner_journal_entries_reference_type_check;
ALTER TABLE planner_journal_entries ADD CONSTRAINT planner_journal_entries_reference_type_check
  CHECK (reference_type IS NULL OR reference_type IN (
    'project_expense', 'project_income', 'opex', 'transfer', 'manual',
    'amortize', 'depreciation', 'opening',
    'project_close', 'payroll_disbursement', 'bon_disbursement', 'payroll_accrual', 'period_close',
    'reversal', 'payable_payment', 'receivable_receipt', 'dividend', 'f1_migration',
    'revenue_recognition', 'reclassification'
  ));

-- 2. Kebijakan default Q-05 K1 untuk proyek baru ber-RAP (progresif, kecuali dipilih termin eksplisit)
ALTER TABLE planner_projects
  ALTER COLUMN revenue_recognition_method SET DEFAULT 'progress_pct';

-- 3. Indeks komposit untuk mempercepat paginasi & agregasi buku besar > 5.000 entri
CREATE INDEX IF NOT EXISTS idx_planner_journal_entries_org_date_id
  ON planner_journal_entries(org_id, entry_date, id);

-- 4. RPC Reklasifikasi Satu Kali Akun 'laba' Legacy (Append-Only & Idempoten)
-- Memindahkan sisa saldo operasional 'laba' yang belum tereklasifikasi ke 'laba_ditahan' / 'pendapatan_proyek' / 'hpp_uncategorized'
-- tanpa pernah mengubah atau menghapus baris jurnal lama.
CREATE OR REPLACE FUNCTION public.planner_finance_reclassify_legacy_laba(
  p_org_id uuid,
  p_actor_id uuid DEFAULT NULL,
  p_entry_date date DEFAULT (now() AT TIME ZONE 'Asia/Jakarta')::date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_idem_key text := 'k1_legacy_laba_reclass:' || p_org_id::text;
  v_existing_journal uuid;
  v_laba_id uuid;
  v_laba_ditahan_id uuid;
  v_pendapatan_id uuid;
  v_hpp_uncat_id uuid;
  v_opex_id uuid;
  v_depr_id uuid;
  v_rev_net bigint := 0;
  v_hpp_net bigint := 0;
  v_opex_net bigint := 0;
  v_other_net bigint := 0;
  v_actual_residual bigint := 0;
  v_unmatched_diff bigint := 0;
  v_total_residual bigint := 0;
  v_journal_id uuid;
  v_gross_amount bigint := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_org_member(p_org_id, 'manager') THEN
    RAISE EXCEPTION 'bukan_pengelola' USING ERRCODE = '42501';
  END IF;

  SELECT id INTO v_existing_journal
  FROM planner_journal_entries
  WHERE org_id = p_org_id AND idempotency_key = v_idem_key
  LIMIT 1;

  IF v_existing_journal IS NOT NULL THEN
    RETURN jsonb_build_object('status', 'already_reclassified', 'journal_id', v_existing_journal);
  END IF;

  SELECT id INTO v_laba_id
  FROM planner_finance_accounts
  WHERE org_id = p_org_id AND type = 'laba' AND is_active = true
  LIMIT 1;

  IF v_laba_id IS NULL THEN
    RETURN jsonb_build_object('status', 'no_legacy_laba_account');
  END IF;

  SELECT COALESCE(SUM(ROUND(jl.credit - jl.debit)), 0)
  INTO v_actual_residual
  FROM planner_journal_lines jl
  JOIN planner_journal_entries je ON je.id = jl.journal_id
  WHERE je.org_id = p_org_id
    AND jl.account_id = v_laba_id
    AND COALESCE(je.reference_type, '') NOT IN ('project_close', 'period_close', 'dividend');

  SELECT
    COALESCE(SUM(CASE WHEN COALESCE(je.reference_type, '') = 'project_income' THEN ROUND(jl.credit - jl.debit) ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN COALESCE(je.reference_type, '') IN ('project_expense', 'payable_payment') THEN ROUND(jl.debit - jl.credit) ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN COALESCE(je.reference_type, '') IN ('opex', 'bon_disbursement') THEN ROUND(jl.debit - jl.credit) ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN COALESCE(je.reference_type, '') IN ('amortize', 'depreciation') THEN ROUND(jl.debit - jl.credit) ELSE 0 END), 0)
  INTO v_rev_net, v_hpp_net, v_opex_net, v_other_net
  FROM planner_journal_lines jl
  JOIN planner_journal_entries je ON je.id = jl.journal_id
  WHERE je.org_id = p_org_id
    AND jl.account_id = v_laba_id
    AND COALESCE(je.reference_type, '') NOT IN ('project_close', 'period_close', 'dividend', 'f1_migration', 'reclassification')
    AND NOT EXISTS (
      SELECT 1
      FROM planner_journal_entries fm
      WHERE fm.org_id = p_org_id
        AND fm.reference_type IN ('f1_migration', 'reclassification')
        AND fm.reference_id IS NOT NULL
        AND (
          fm.reference_id = je.id
          OR (je.reference_id IS NOT NULL AND fm.reference_id = je.reference_id)
        )
    );

  IF v_actual_residual = 0 AND v_rev_net = 0 AND v_hpp_net = 0 AND v_opex_net = 0 AND v_other_net = 0 THEN
    RETURN jsonb_build_object('status', 'clean_zero_residual');
  END IF;

  v_total_residual := v_rev_net - v_hpp_net - v_opex_net - v_other_net;
  v_unmatched_diff := v_actual_residual - v_total_residual;

  SELECT id INTO v_pendapatan_id FROM planner_finance_accounts WHERE org_id = p_org_id AND type = 'pendapatan_proyek' AND is_active = true LIMIT 1;
  SELECT id INTO v_hpp_uncat_id FROM planner_finance_accounts WHERE org_id = p_org_id AND type = 'hpp_uncategorized' AND is_active = true LIMIT 1;
  SELECT id INTO v_opex_id FROM planner_finance_accounts WHERE org_id = p_org_id AND type = 'beban_opex' AND is_active = true LIMIT 1;
  SELECT id INTO v_depr_id FROM planner_finance_accounts WHERE org_id = p_org_id AND type = 'beban_penyusutan' AND is_active = true LIMIT 1;
  SELECT id INTO v_laba_ditahan_id FROM planner_finance_accounts WHERE org_id = p_org_id AND type = 'laba_ditahan' AND is_active = true LIMIT 1;

  v_gross_amount := ABS(v_rev_net) + ABS(v_hpp_net) + ABS(v_opex_net) + ABS(v_other_net) + ABS(v_unmatched_diff);
  IF v_gross_amount = 0 THEN
    RETURN jsonb_build_object('status', 'clean_zero_residual');
  END IF;

  INSERT INTO planner_journal_entries (
    org_id, entry_date, description, reference_type, reference_id, total_amount, created_by, idempotency_key, source
  ) VALUES (
    p_org_id,
    p_entry_date,
    'Reklasifikasi satu kali K1: pindah sisa akun laba legacy ke COA F1 kategori pendapatan/beban',
    'reclassification',
    NULL,
    v_gross_amount,
    COALESCE(p_actor_id, auth.uid()),
    v_idem_key,
    'system'
  ) RETURNING id INTO v_journal_id;

  -- Pendapatan dipindah: Dr laba, Cr pendapatan_proyek (bila negatif: kebalikannya)
  IF v_rev_net <> 0 AND v_pendapatan_id IS NOT NULL THEN
    INSERT INTO planner_journal_lines(journal_id, account_id, debit, credit, notes) VALUES
      (v_journal_id, v_laba_id, GREATEST(v_rev_net, 0), GREATEST(-v_rev_net, 0), 'K1 reklasifikasi pendapatan dari laba legacy'),
      (v_journal_id, v_pendapatan_id, GREATEST(-v_rev_net, 0), GREATEST(v_rev_net, 0), 'K1 reklasifikasi pendapatan ke pendapatan_proyek');
  END IF;

  -- HPP dipindah: Dr hpp_uncategorized, Cr laba
  IF v_hpp_net <> 0 AND v_hpp_uncat_id IS NOT NULL THEN
    INSERT INTO planner_journal_lines(journal_id, account_id, debit, credit, needs_review, notes) VALUES
      (v_journal_id, v_hpp_uncat_id, GREATEST(v_hpp_net, 0), GREATEST(-v_hpp_net, 0), true, 'K1 reklasifikasi HPP dari laba legacy'),
      (v_journal_id, v_laba_id, GREATEST(-v_hpp_net, 0), GREATEST(v_hpp_net, 0), false, 'K1 reklasifikasi HPP keluar dari laba legacy');
  END IF;

  -- Opex dipindah: Dr beban_opex, Cr laba
  IF v_opex_net <> 0 AND v_opex_id IS NOT NULL THEN
    INSERT INTO planner_journal_lines(journal_id, account_id, debit, credit, notes) VALUES
      (v_journal_id, v_opex_id, GREATEST(v_opex_net, 0), GREATEST(-v_opex_net, 0), 'K1 reklasifikasi Opex dari laba legacy'),
      (v_journal_id, v_laba_id, GREATEST(-v_opex_net, 0), GREATEST(v_opex_net, 0), 'K1 reklasifikasi Opex keluar dari laba legacy');
  END IF;

  -- Beban penyusutan/amortisasi dipindah: Dr beban_penyusutan, Cr laba
  IF v_other_net <> 0 AND v_depr_id IS NOT NULL THEN
    INSERT INTO planner_journal_lines(journal_id, account_id, debit, credit, notes) VALUES
      (v_journal_id, v_depr_id, GREATEST(v_other_net, 0), GREATEST(-v_other_net, 0), 'K1 reklasifikasi penyusutan dari laba legacy'),
      (v_journal_id, v_laba_id, GREATEST(-v_other_net, 0), GREATEST(v_other_net, 0), 'K1 reklasifikasi penyusutan keluar dari laba legacy');
  END IF;

  -- Sisa residual historis (mis. efek reversal/parsial pasca f1_migration) diseimbangkan ke laba_ditahan
  IF v_unmatched_diff <> 0 AND v_laba_ditahan_id IS NOT NULL THEN
    INSERT INTO planner_journal_lines(journal_id, account_id, debit, credit, notes) VALUES
      (v_journal_id, v_laba_id, GREATEST(v_unmatched_diff, 0), GREATEST(-v_unmatched_diff, 0), 'K1 penyeimbang sisa laba legacy ke laba ditahan'),
      (v_journal_id, v_laba_ditahan_id, GREATEST(-v_unmatched_diff, 0), GREATEST(v_unmatched_diff, 0), 'K1 penyeimbang sisa laba legacy dari akun laba');
  END IF;

  RETURN jsonb_build_object(
    'status', 'reclassified',
    'journal_id', v_journal_id,
    'net_residual', v_actual_residual,
    'unmatched_diff', v_unmatched_diff
  );
END;
$$;

-- 5. RPC Agregasi Buku Besar Skala Besar per Periode, Akun, Proyek, & Bulan (>5.000 entri bebas batas 1.000 PostgREST)
CREATE OR REPLACE FUNCTION public.planner_finance_period_summary(
  p_org_id uuid,
  p_date_from date,
  p_date_to date,
  p_project_id uuid DEFAULT NULL
)
RETURNS TABLE (
  account_id uuid,
  account_name text,
  account_type text,
  account_category text,
  project_id uuid,
  month_ym text,
  debit_total bigint,
  credit_total bigint
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_org_member(p_org_id, 'worker') THEN
    RAISE EXCEPTION 'bukan_anggota_organisasi' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    a.id AS account_id,
    a.name::text AS account_name,
    a.type::text AS account_type,
    a.category::text AS account_category,
    COALESCE(jl.project_id, a.project_id) AS project_id,
    to_char(je.entry_date, 'YYYY-MM')::text AS month_ym,
    ROUND(COALESCE(SUM(jl.debit), 0))::bigint AS debit_total,
    ROUND(COALESCE(SUM(jl.credit), 0))::bigint AS credit_total
  FROM planner_journal_lines jl
  JOIN planner_journal_entries je ON je.id = jl.journal_id
  JOIN planner_finance_accounts a ON a.id = jl.account_id
  WHERE je.org_id = p_org_id
    AND je.entry_date >= p_date_from
    AND je.entry_date <= p_date_to
    AND COALESCE(je.reference_type, '') NOT IN ('period_close', 'project_close', 'dividend')
    AND (p_project_id IS NULL OR COALESCE(jl.project_id, a.project_id) = p_project_id)
  GROUP BY a.id, a.name, a.type, a.category, COALESCE(jl.project_id, a.project_id), to_char(je.entry_date, 'YYYY-MM')
  ORDER BY month_ym ASC, a.type ASC;
END;
$$;

-- 6. RPC Cek Invarian (e): Drift current_balance vs replay jurnal penuh per akun
CREATE OR REPLACE FUNCTION public.planner_finance_account_balance_drift(p_org_id uuid)
RETURNS TABLE (
  account_id uuid,
  account_name text,
  account_type text,
  account_category text,
  current_balance_rp bigint,
  replay_balance_rp bigint,
  drift_rp bigint
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_org_member(p_org_id, 'worker') THEN
    RAISE EXCEPTION 'bukan_anggota_organisasi' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH replay AS (
    SELECT
      jl.account_id,
      COALESCE(SUM(jl.debit), 0) AS dr,
      COALESCE(SUM(jl.credit), 0) AS cr
    FROM planner_journal_lines jl
    JOIN planner_journal_entries je ON je.id = jl.journal_id
    WHERE je.org_id = p_org_id
    GROUP BY jl.account_id
  )
  SELECT
    a.id AS account_id,
    a.name::text AS account_name,
    a.type::text AS account_type,
    a.category::text AS account_category,
    ROUND(COALESCE(a.current_balance, 0))::bigint AS current_balance_rp,
    ROUND(
      CASE
        WHEN a.category IN ('aktiva', 'beban') THEN COALESCE(r.dr, 0) - COALESCE(r.cr, 0)
        ELSE COALESCE(r.cr, 0) - COALESCE(r.dr, 0)
      END
    )::bigint AS replay_balance_rp,
    ROUND(
      COALESCE(a.current_balance, 0) - CASE
        WHEN a.category IN ('aktiva', 'beban') THEN COALESCE(r.dr, 0) - COALESCE(r.cr, 0)
        ELSE COALESCE(r.cr, 0) - COALESCE(r.dr, 0)
      END
    )::bigint AS drift_rp
  FROM planner_finance_accounts a
  LEFT JOIN replay r ON r.account_id = a.id
  WHERE a.org_id = p_org_id
    AND a.is_active = true
  ORDER BY ABS(
    COALESCE(a.current_balance, 0) - CASE
      WHEN a.category IN ('aktiva', 'beban') THEN COALESCE(r.dr, 0) - COALESCE(r.cr, 0)
      ELSE COALESCE(r.cr, 0) - COALESCE(r.dr, 0)
    END
  ) DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.planner_finance_reclassify_legacy_laba(uuid, uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planner_finance_reclassify_legacy_laba(uuid, uuid, date) TO authenticated;
REVOKE ALL ON FUNCTION public.planner_finance_period_summary(uuid, date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planner_finance_period_summary(uuid, date, date, uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.planner_finance_account_balance_drift(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planner_finance_account_balance_drift(uuid) TO authenticated;

