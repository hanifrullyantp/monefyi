-- Tahap 2: RPC Health Check Integrasi Keuangan (Baca-Saja, Khusus Super Admin)
-- Dicek di server menggunakan public.is_super_admin(); tidak mengubah data apa pun.

CREATE OR REPLACE FUNCTION public.admin_integration_health_check()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_cost_no_journal_cnt integer := 0;
  v_cost_no_journal_amt numeric := 0;
  v_income_no_journal_cnt integer := 0;
  v_income_no_journal_amt numeric := 0;
  v_opex_no_journal_cnt integer := 0;
  v_opex_no_journal_amt numeric := 0;
  v_transfer_no_journal_cnt integer := 0;
  v_transfer_no_journal_amt numeric := 0;
  v_payroll_no_journal_cnt integer := 0;
  v_payroll_no_journal_amt numeric := 0;
  v_unbalanced_cnt integer := 0;
  v_dangling_cnt integer := 0;
  v_dangling_amt numeric := 0;
  v_completed_unclosed_cnt integer := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'forbidden_super_admin_only' USING ERRCODE = '42501';
  END IF;

  -- 1. Realisasi biaya aktif tanpa jurnal aktif
  SELECT COUNT(*)::int, COALESCE(SUM(c.total_amount), 0)::numeric
  INTO v_cost_no_journal_cnt, v_cost_no_journal_amt
  FROM planner_cost_realizations c
  WHERE c.deleted_at IS NULL
    AND COALESCE(c.status, 'recorded') NOT IN ('cancelled', 'dividend')
    AND NOT EXISTS (
      SELECT 1 FROM planner_journal_entries je
      WHERE je.reference_type = 'project_expense'
        AND je.reference_id = c.id
        AND NOT EXISTS (
          SELECT 1 FROM planner_journal_entries r
          WHERE r.reference_type = 'reversal' AND r.reference_id = je.id
        )
    );

  -- 2. Pemasukan proyek received tanpa jurnal aktif
  SELECT COUNT(*)::int, COALESCE(SUM(i.amount), 0)::numeric
  INTO v_income_no_journal_cnt, v_income_no_journal_amt
  FROM planner_project_incomes i
  WHERE i.deleted_at IS NULL
    AND i.status = 'received'
    AND NOT EXISTS (
      SELECT 1 FROM planner_journal_entries je
      WHERE je.reference_type IN ('project_income', 'revenue_recognition')
        AND je.reference_id = i.id
        AND NOT EXISTS (
          SELECT 1 FROM planner_journal_entries r
          WHERE r.reference_type = 'reversal' AND r.reference_id = je.id
        )
    );

  -- 3. Opex tanpa jurnal aktif
  SELECT COUNT(*)::int, COALESCE(SUM(o.amount), 0)::numeric
  INTO v_opex_no_journal_cnt, v_opex_no_journal_amt
  FROM planner_opex_realizations o
  WHERE NOT EXISTS (
    SELECT 1 FROM planner_journal_entries je
    WHERE je.reference_type = 'opex'
      AND je.reference_id = o.id
      AND NOT EXISTS (
        SELECT 1 FROM planner_journal_entries r
        WHERE r.reference_type = 'reversal' AND r.reference_id = je.id
      )
  );

  -- 4. Transfer antar-proyek / pinjaman proyek tanpa jurnal aktif
  SELECT COUNT(*)::int, COALESCE(SUM(t.amount), 0)::numeric
  INTO v_transfer_no_journal_cnt, v_transfer_no_journal_amt
  FROM planner_project_transfers t
  WHERE NOT EXISTS (
    SELECT 1 FROM planner_journal_entries je
    WHERE je.reference_type IN ('transfer', 'interproject_loan', 'interproject_loan_repayment')
      AND je.reference_id = t.id
      AND NOT EXISTS (
        SELECT 1 FROM planner_journal_entries r
        WHERE r.reference_type = 'reversal' AND r.reference_id = je.id
      )
  );

  -- 5. Payroll berstatus paid tanpa jurnal aktif
  SELECT COUNT(*)::int, COALESCE(SUM(p.net_amount), 0)::numeric
  INTO v_payroll_no_journal_cnt, v_payroll_no_journal_amt
  FROM planner_payroll_entries p
  WHERE p.status = 'paid'
    AND NOT EXISTS (
      SELECT 1 FROM planner_journal_entries je
      WHERE je.reference_type = 'payroll_disbursement'
        AND je.reference_id = p.id
        AND NOT EXISTS (
          SELECT 1 FROM planner_journal_entries r
          WHERE r.reference_type = 'reversal' AND r.reference_id = je.id
        )
    );

  -- 6. Jurnal tidak balance atau tanpa baris jurnal
  SELECT COUNT(*)::int
  INTO v_unbalanced_cnt
  FROM (
    SELECT je.id
    FROM planner_journal_entries je
    LEFT JOIN planner_journal_lines jl ON jl.journal_id = je.id
    GROUP BY je.id
    HAVING ABS(COALESCE(SUM(jl.debit), 0) - COALESCE(SUM(jl.credit), 0)) > 0.01
       OR COUNT(jl.id) = 0
  ) unbalanced;

  -- 7. Jurnal aktif yang merujuk sumber yang hilang
  SELECT COUNT(*)::int, COALESCE(SUM(je.total_amount), 0)::numeric
  INTO v_dangling_cnt, v_dangling_amt
  FROM planner_journal_entries je
  WHERE je.reference_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM planner_journal_entries r
      WHERE r.reference_type = 'reversal' AND r.reference_id = je.id
    )
    AND (
      (
        je.reference_type = 'project_expense'
        AND NOT EXISTS (SELECT 1 FROM planner_cost_realizations c WHERE c.id = je.reference_id AND c.deleted_at IS NULL)
        AND NOT EXISTS (SELECT 1 FROM planner_payables py WHERE py.id = je.reference_id)
        AND NOT EXISTS (SELECT 1 FROM planner_inventory_items inv WHERE inv.id = je.reference_id)
      )
      OR (
        je.reference_type = 'project_income'
        AND NOT EXISTS (SELECT 1 FROM planner_project_incomes inc WHERE inc.id = je.reference_id AND inc.deleted_at IS NULL)
        AND NOT EXISTS (SELECT 1 FROM planner_receivables rc WHERE rc.id = je.reference_id)
      )
      OR (
        je.reference_type = 'opex'
        AND NOT EXISTS (SELECT 1 FROM planner_opex_realizations op WHERE op.id = je.reference_id)
      )
      OR (
        je.reference_type = 'payroll_disbursement'
        AND NOT EXISTS (SELECT 1 FROM planner_payroll_entries pe WHERE pe.id = je.reference_id)
      )
      OR (
        je.reference_type = 'bon_disbursement'
        AND NOT EXISTS (SELECT 1 FROM planner_bon_requests br WHERE br.id = je.reference_id)
      )
    );

  -- 8. Proyek berstatus completed tanpa closed_at atau final_profit
  SELECT COUNT(*)::int
  INTO v_completed_unclosed_cnt
  FROM planner_projects pr
  WHERE pr.deleted_at IS NULL
    AND pr.status = 'completed'
    AND (pr.closed_at IS NULL OR pr.final_profit IS NULL);

  RETURN jsonb_build_object(
    'checked_at', to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD"T"HH24:MI:SS"+07:00"'),
    'cost_without_journal', jsonb_build_object('count', v_cost_no_journal_cnt, 'total_amount', v_cost_no_journal_amt),
    'income_without_journal', jsonb_build_object('count', v_income_no_journal_cnt, 'total_amount', v_income_no_journal_amt),
    'opex_without_journal', jsonb_build_object('count', v_opex_no_journal_cnt, 'total_amount', v_opex_no_journal_amt),
    'transfer_without_journal', jsonb_build_object('count', v_transfer_no_journal_cnt, 'total_amount', v_transfer_no_journal_amt),
    'payroll_paid_without_journal', jsonb_build_object('count', v_payroll_no_journal_cnt, 'total_amount', v_payroll_no_journal_amt),
    'unbalanced_journals', jsonb_build_object('count', v_unbalanced_cnt),
    'dangling_journals', jsonb_build_object('count', v_dangling_cnt, 'total_amount', v_dangling_amt),
    'completed_projects_unclosed', jsonb_build_object('count', v_completed_unclosed_cnt)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_integration_health_check() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_integration_health_check() TO authenticated;
