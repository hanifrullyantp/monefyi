-- Fase K2: Tutup Bulan Atomik dalam Satu Transaksi SQL, Wajib Bulan Sebelumnya Tertutup, & Saldo As-Of Akhir Bulan
-- STATUS: BLOCKED remote — JANGAN jalankan otomatis ke produksi; lihat docs/finance/DEPLOY-RUNBOOK.md.
-- Prinsip: 100% append-only (TANPA UPDATE/DELETE pada planner_journal_entries / planner_journal_lines).

CREATE OR REPLACE FUNCTION public.planner_finance_close_period_atomic(
  p_org_id uuid,
  p_period_month date,
  p_closed_by uuid DEFAULT NULL,
  p_snapshot_json jsonb DEFAULT '{}'::jsonb,
  p_require_prior_closed boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := COALESCE(p_closed_by, auth.uid());
  v_period_start date;
  v_period_end date;
  v_prev_month date;
  v_existing_id uuid;
  v_has_prior_entries boolean := false;
  v_prev_closed boolean := false;
  v_needs_review_count bigint := 0;
  v_unbalanced_count bigint := 0;
  v_pendapatan_period bigint := 0;
  v_beban_period bigint := 0;
  v_net_profit bigint := 0;
  v_project_closed_profit bigint := 0;
  v_remaining_profit bigint := 0;
  v_kas_as_of bigint := 0;
  v_piutang_as_of bigint := 0;
  v_hutang_as_of bigint := 0;
  v_snapshot_id uuid;
  v_closing_journal_id uuid;
  v_laba_id uuid;
  v_laba_ditahan_id uuid;
  v_enriched_snapshot jsonb;
  v_abs_remaining bigint := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_org_member(p_org_id, 'manager') THEN
    RAISE EXCEPTION 'bukan_pengelola' USING ERRCODE = '42501';
  END IF;

  v_period_start := date_trunc('month', p_period_month)::date;
  v_period_end := (v_period_start + interval '1 month - 1 day')::date;
  v_prev_month := (v_period_start - interval '1 month')::date;

  -- 1. Kunci baris snapshot bila sudah ada (idempoten / UNIQUE org_id, period_month)
  SELECT id INTO v_existing_id
  FROM planner_finance_period_snapshots
  WHERE org_id = p_org_id AND period_month = v_period_start
  FOR UPDATE;

  IF v_existing_id IS NOT NULL THEN
    RAISE EXCEPTION 'periode_sudah_ditutup:%', to_char(v_period_start, 'YYYY-MM')
      USING ERRCODE = '23505';
  END IF;

  -- 2. Gerbang wajib bulan sebelumnya sudah ditutup (bila ada transaksi lebih awal dari v_period_start)
  IF p_require_prior_closed THEN
    SELECT EXISTS(
      SELECT 1 FROM planner_journal_entries
      WHERE org_id = p_org_id AND entry_date < v_period_start
      LIMIT 1
    ) INTO v_has_prior_entries;

    IF v_has_prior_entries THEN
      SELECT EXISTS(
        SELECT 1 FROM planner_finance_period_snapshots
        WHERE org_id = p_org_id AND period_month = v_prev_month
      ) INTO v_prev_closed;

      IF NOT v_prev_closed THEN
        RAISE EXCEPTION 'bulan_sebelumnya_belum_ditutup:%', to_char(v_prev_month, 'YYYY-MM')
          USING ERRCODE = 'P0001';
      END IF;
    END IF;
  END IF;

  -- 3. Cek invarian inti di periode target: 0 jurnal tak seimbang & 0 baris needs_review
  SELECT COUNT(*) INTO v_unbalanced_count
  FROM (
    SELECT je.id
    FROM planner_journal_entries je
    JOIN planner_journal_lines jl ON jl.journal_id = je.id
    WHERE je.org_id = p_org_id
      AND je.entry_date <= v_period_end
    GROUP BY je.id
    HAVING ABS(COALESCE(SUM(jl.debit), 0) - COALESCE(SUM(jl.credit), 0)) > 0.009
  ) bad_j;

  IF v_unbalanced_count > 0 THEN
    RAISE EXCEPTION 'jurnal_tidak_seimbang:%', v_unbalanced_count USING ERRCODE = 'P0001';
  END IF;

  SELECT COUNT(*) INTO v_needs_review_count
  FROM planner_journal_lines jl
  JOIN planner_journal_entries je ON je.id = jl.journal_id
  WHERE je.org_id = p_org_id
    AND je.entry_date >= v_period_start
    AND je.entry_date <= v_period_end
    AND COALESCE(jl.needs_review, false) = true;

  IF v_needs_review_count > 0 THEN
    RAISE EXCEPTION 'masih_ada_baris_needs_review:%', v_needs_review_count USING ERRCODE = 'P0001';
  END IF;

  -- 4. Hitung saldo as-of v_period_end murni dari replay baris jurnal (BUKAN saldo live!)
  SELECT
    COALESCE(SUM(CASE WHEN a.type = 'kas' THEN ROUND(jl.debit - jl.credit) ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN a.type IN ('piutang', 'piutang_retensi') THEN ROUND(jl.debit - jl.credit) ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN a.type IN ('hutang_dagang', 'hutang_gaji') THEN ROUND(jl.credit - jl.debit) ELSE 0 END), 0)
  INTO v_kas_as_of, v_piutang_as_of, v_hutang_as_of
  FROM planner_journal_lines jl
  JOIN planner_journal_entries je ON je.id = jl.journal_id
  JOIN planner_finance_accounts a ON a.id = jl.account_id
  WHERE je.org_id = p_org_id
    AND je.entry_date <= v_period_end;

  -- 5. Hitung laba bersih periode berjalan dari kategori pendapatan - beban (bebas transfer ekuitas)
  SELECT
    COALESCE(SUM(CASE WHEN (a.category = 'pendapatan' OR a.type = 'pendapatan_proyek') THEN ROUND(jl.credit - jl.debit) ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN (a.category = 'beban' OR a.type LIKE 'hpp\_%' ESCAPE '\' OR a.type IN ('beban_opex', 'beban_penyusutan')) THEN ROUND(jl.debit - jl.credit) ELSE 0 END), 0)
  INTO v_pendapatan_period, v_beban_period
  FROM planner_journal_lines jl
  JOIN planner_journal_entries je ON je.id = jl.journal_id
  JOIN planner_finance_accounts a ON a.id = jl.account_id
  WHERE je.org_id = p_org_id
    AND je.entry_date >= v_period_start
    AND je.entry_date <= v_period_end
    AND COALESCE(je.reference_type, '') NOT IN ('project_close', 'period_close', 'dividend');

  v_net_profit := v_pendapatan_period - v_beban_period;

  SELECT COALESCE(SUM(ROUND(jl.debit - jl.credit)), 0)
  INTO v_project_closed_profit
  FROM planner_journal_lines jl
  JOIN planner_journal_entries je ON je.id = jl.journal_id
  JOIN planner_finance_accounts a ON a.id = jl.account_id
  WHERE je.org_id = p_org_id
    AND je.entry_date >= v_period_start
    AND je.entry_date <= v_period_end
    AND je.reference_type = 'project_close'
    AND a.type = 'laba';

  v_remaining_profit := v_net_profit - v_project_closed_profit;

  -- Gabungkan saldo as-of SQL ke snapshot JSON agar snapshot tidak pernah memakai saldo live
  v_enriched_snapshot := COALESCE(p_snapshot_json, '{}'::jsonb) || jsonb_build_object(
    'period', v_period_start::text,
    'asOfDate', v_period_end::text,
    'totalKasAsOf', v_kas_as_of,
    'totalPiutangAsOf', v_piutang_as_of,
    'totalHutangAsOf', v_hutang_as_of,
    'ledgerPeriodRevenue', v_pendapatan_period,
    'ledgerPeriodExpense', v_beban_period,
    'ledgerNetProfit', v_net_profit,
    'closedAt', to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD"T"HH24:MI:SS"+07:00"')
  );

  -- 6. Sisipkan snapshot + log report run + jurnal penutup dalam SATU transaksi atomik
  INSERT INTO planner_finance_period_snapshots (
    org_id, period_month, snapshot_json, closed_by
  ) VALUES (
    p_org_id, v_period_start, v_enriched_snapshot, v_actor
  )
  RETURNING id INTO v_snapshot_id;

  INSERT INTO planner_finance_report_runs (
    org_id, period_from, period_to, report_kind, generated_by, metadata
  ) VALUES (
    p_org_id, v_period_start, v_period_end, 'period_close', v_actor,
    jsonb_build_object('snapshot_id', v_snapshot_id, 'atomic', true)
  );

  IF v_remaining_profit <> 0 THEN
    SELECT id INTO v_laba_id
    FROM planner_finance_accounts
    WHERE org_id = p_org_id AND type = 'laba' AND is_active = true
    LIMIT 1;

    SELECT id INTO v_laba_ditahan_id
    FROM planner_finance_accounts
    WHERE org_id = p_org_id AND type = 'laba_ditahan' AND is_active = true
    LIMIT 1;

    IF v_laba_id IS NOT NULL AND v_laba_ditahan_id IS NOT NULL THEN
      v_abs_remaining := ABS(v_remaining_profit);
      INSERT INTO planner_journal_entries (
        org_id, entry_date, description, reference_type, reference_id, total_amount, created_by, idempotency_key, source
      ) VALUES (
        p_org_id,
        v_period_end,
        'Tutup periode atomik ' || to_char(v_period_start, 'YYYY-MM'),
        'period_close',
        v_snapshot_id,
        v_abs_remaining,
        v_actor,
        'period_close:' || p_org_id::text || ':' || to_char(v_period_start, 'YYYY-MM'),
        'system'
      )
      RETURNING id INTO v_closing_journal_id;

      IF v_remaining_profit > 0 THEN
        INSERT INTO planner_journal_lines(journal_id, account_id, debit, credit, notes) VALUES
          (v_closing_journal_id, v_laba_id, v_abs_remaining, 0, 'Pemindahan laba periode ke laba ditahan'),
          (v_closing_journal_id, v_laba_ditahan_id, 0, v_abs_remaining, 'Penambahan laba ditahan tutup periode');
      ELSE
        INSERT INTO planner_journal_lines(journal_id, account_id, debit, credit, notes) VALUES
          (v_closing_journal_id, v_laba_ditahan_id, v_abs_remaining, 0, 'Pengurangan laba ditahan atas defisit periode'),
          (v_closing_journal_id, v_laba_id, 0, v_abs_remaining, 'Penutupan defisit periode berjalan');
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'snapshot_id', v_snapshot_id,
    'closing_journal_id', v_closing_journal_id,
    'period_month', v_period_start::text,
    'total_kas_as_of', v_kas_as_of,
    'total_hutang_as_of', v_hutang_as_of,
    'net_profit', v_net_profit
  );
END;
$$;

REVOKE ALL ON FUNCTION public.planner_finance_close_period_atomic(uuid, date, uuid, jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planner_finance_close_period_atomic(uuid, date, uuid, jsonb, boolean) TO authenticated;

