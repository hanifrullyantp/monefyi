-- ============================================================================
-- Migration: Append-Only Backfill for Unsynced & Orphan Project Journals
-- Branch: fix/keuangan-wiring (Fase 2)
-- NOTE: Executed on local database; production deploy requires explicit owner approval + dry-run.
-- ============================================================================

BEGIN;

-- Helper: return original date if period is unlocked, else CURRENT_DATE (respecting locked periods)
CREATE OR REPLACE FUNCTION public.planner_backfill_safe_entry_date(
  p_org_id uuid,
  p_orig_date date
)
RETURNS date
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
  SELECT CASE
    WHEN EXISTS (
      SELECT 1 FROM public.planner_finance_period_snapshots s
      WHERE s.org_id = p_org_id
        AND s.period_month = date_trunc('month', COALESCE(p_orig_date, CURRENT_DATE))::date
    ) THEN CURRENT_DATE
    ELSE COALESCE(p_orig_date, CURRENT_DATE)
  END;
$$;

CREATE OR REPLACE FUNCTION public.planner_run_orphan_reconciliation_backfill(
  p_org_id uuid,
  p_dry_run boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_rec RECORD;
  v_project_kas_id uuid;
  v_contra_id uuid;
  v_je_id uuid;
  v_rev_lines jsonb;
  v_lines jsonb;
  v_synced_incomes integer := 0;
  v_synced_incomes_rp bigint := 0;
  v_synced_costs integer := 0;
  v_reversed_orphans integer := 0;
  v_reversed_orphans_rp bigint := 0;
  v_fixed_dup_lines integer := 0;
  v_fixed_dup_lines_rp bigint := 0;
  v_queued_review integer := 0;
BEGIN
  PERFORM public.planner_assert_org_role(p_org_id, 'manager');

  -- A1. Unsynced active project incomes (status='received', deleted_at IS NULL, journal_entry_id IS NULL)
  FOR v_rec IN
    SELECT i.*, p.name AS project_name
    FROM public.planner_project_incomes i
    JOIN public.planner_projects p ON p.id = i.project_id
    WHERE p.org_id = p_org_id
      AND i.deleted_at IS NULL
      AND i.status = 'received'
      AND i.journal_entry_id IS NULL
      AND ROUND(i.amount) > 0
    ORDER BY i.date ASC, i.created_at ASC
  LOOP
    -- Skip if already referenced by an active unreversed project_income journal
    IF EXISTS (
      SELECT 1 FROM public.planner_journal_entries e
      WHERE e.org_id = p_org_id
        AND e.reference_type = 'project_income'
        AND e.reference_id = v_rec.id
        AND NOT EXISTS (
          SELECT 1 FROM public.planner_journal_entries rev
          WHERE rev.org_id = p_org_id
            AND rev.reference_type IN ('reversal', 'project_close_reversal')
            AND rev.reference_id = e.id
        )
    ) THEN
      CONTINUE;
    END IF;

    v_synced_incomes := v_synced_incomes + 1;
    v_synced_incomes_rp := v_synced_incomes_rp + ROUND(v_rec.amount)::bigint;

    IF NOT p_dry_run THEN
      SELECT id INTO v_project_kas_id
      FROM public.planner_finance_accounts
      WHERE org_id = p_org_id AND project_id = v_rec.project_id AND type = 'kas'
      LIMIT 1;

      IF v_project_kas_id IS NULL THEN
        INSERT INTO public.planner_finance_accounts (org_id, type, category, name, project_id, is_system, is_active)
        VALUES (p_org_id, 'kas', 'aktiva', 'Kas ' || v_rec.project_name, v_rec.project_id, false, true)
        RETURNING id INTO v_project_kas_id;
      END IF;

      SELECT id INTO v_contra_id
      FROM public.planner_finance_accounts
      WHERE org_id = p_org_id
        AND type = CASE
          WHEN v_rec.category = 'dp' THEN 'uang_muka_klien'
          WHEN v_rec.category = 'retensi' THEN 'piutang_retensi'
          ELSE 'pendapatan_proyek'
        END
        AND is_active = true
      ORDER BY is_system DESC, created_at ASC
      LIMIT 1;

      IF v_contra_id IS NULL THEN
        SELECT id INTO v_contra_id
        FROM public.planner_finance_accounts
        WHERE org_id = p_org_id AND type = 'pendapatan_proyek'
        LIMIT 1;
      END IF;
      IF v_contra_id IS NULL THEN
        CONTINUE;
      END IF;

      v_lines := jsonb_build_array(
        jsonb_build_object('account_id', v_project_kas_id, 'debit', ROUND(v_rec.amount)::bigint, 'credit', 0, 'project_id', v_rec.project_id),
        jsonb_build_object('account_id', v_contra_id, 'debit', 0, 'credit', ROUND(v_rec.amount)::bigint, 'project_id', v_rec.project_id)
      );

      v_je_id := public.planner_post_journal(
        p_org_id,
        public.planner_backfill_safe_entry_date(p_org_id, v_rec.date),
        '[Backfill] Pemasukan proyek: ' || COALESCE(v_rec.description, v_rec.category),
        'project_income',
        v_rec.id,
        v_lines,
        v_rec.recorded_by
      );

      UPDATE public.planner_project_incomes
      SET journal_entry_id = v_je_id,
          synced_at = now()
      WHERE id = v_rec.id;
    END IF;
  END LOOP;

  -- A2. Zero-amount or ambiguous unsynced costs go to owner review queue; positive ones sync
  FOR v_rec IN
    SELECT c.*, p.name AS project_name
    FROM public.planner_cost_realizations c
    JOIN public.planner_projects p ON p.id = c.project_id
    WHERE p.org_id = p_org_id
      AND c.deleted_at IS NULL
      AND c.journal_entry_id IS NULL
  LOOP
    IF ROUND(v_rec.total_amount) <= 0 THEN
      v_queued_review := v_queued_review + 1;
      IF NOT p_dry_run THEN
        INSERT INTO public.planner_finance_review_queue (
          org_id, project_id, source_table, source_id, category, amount_rupiah, reason
        ) VALUES (
          p_org_id, v_rec.project_id, 'planner_cost_realizations', v_rec.id,
          'zero_amount_unsynced_cost', 0,
          'Realisasi biaya bernilai Rp 0 belum memiliki jurnal: ' || COALESCE(v_rec.description, '-')
        )
        ON CONFLICT (org_id, source_table, source_id, category) DO NOTHING;
      END IF;
    ELSE
      v_synced_costs := v_synced_costs + 1;
      IF NOT p_dry_run THEN
        SELECT id INTO v_project_kas_id
        FROM public.planner_finance_accounts
        WHERE org_id = p_org_id AND project_id = v_rec.project_id AND type = 'kas'
        LIMIT 1;
        SELECT id INTO v_contra_id
        FROM public.planner_finance_accounts
        WHERE org_id = p_org_id AND type = 'hpp_uncategorized'
        LIMIT 1;
        IF v_project_kas_id IS NOT NULL AND v_contra_id IS NOT NULL THEN
          v_lines := jsonb_build_array(
            jsonb_build_object('account_id', v_contra_id, 'debit', ROUND(v_rec.total_amount)::bigint, 'credit', 0, 'project_id', v_rec.project_id),
            jsonb_build_object('account_id', v_project_kas_id, 'debit', 0, 'credit', ROUND(v_rec.total_amount)::bigint, 'project_id', v_rec.project_id)
          );
          v_je_id := public.planner_post_journal(
            p_org_id,
            public.planner_backfill_safe_entry_date(p_org_id, v_rec.date),
            '[Backfill] Biaya proyek: ' || COALESCE(v_rec.description, 'realisasi'),
            'project_expense',
            v_rec.id,
            v_lines,
            v_rec.recorded_by
          );
          UPDATE public.planner_cost_realizations
          SET journal_entry_id = v_je_id,
              synced_at = now()
          WHERE id = v_rec.id;
        END IF;
      END IF;
    END IF;
  END LOOP;

  -- B. Reverse unreversed orphan project_income & project_expense journals tied to project kas accounts
  --    where source row no longer exists (or is soft-deleted/cancelled)
  FOR v_rec IN
    SELECT DISTINCT je.id, je.entry_date, je.description, je.reference_type, je.reference_id, je.total_amount
    FROM public.planner_journal_entries je
    JOIN public.planner_journal_lines jl ON jl.journal_id = je.id
    JOIN public.planner_finance_accounts a ON a.id = jl.account_id
    WHERE je.org_id = p_org_id
      AND je.reference_type IN ('project_income', 'project_expense')
      AND a.org_id = p_org_id
      AND a.type = 'kas'
      AND a.project_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.planner_journal_entries rev
        WHERE rev.org_id = p_org_id
          AND rev.reference_type IN ('reversal', 'backfill_orphan_reversal')
          AND rev.reference_id = je.id
      )
      AND (
        (je.reference_type = 'project_income' AND NOT EXISTS (
          SELECT 1 FROM public.planner_project_incomes i
          WHERE i.id = je.reference_id AND i.deleted_at IS NULL AND i.status <> 'cancelled'
        ))
        OR
        (je.reference_type = 'project_expense' AND NOT EXISTS (
          SELECT 1 FROM public.planner_cost_realizations c
          WHERE c.id = je.reference_id AND c.deleted_at IS NULL
        ))
      )
    ORDER BY je.entry_date ASC, je.id ASC
  LOOP
    v_reversed_orphans := v_reversed_orphans + 1;
    v_reversed_orphans_rp := v_reversed_orphans_rp + COALESCE(v_rec.total_amount, 0);

    IF NOT p_dry_run THEN
      SELECT jsonb_agg(
        jsonb_build_object(
          'account_id', l.account_id,
          'debit', l.credit,
          'credit', l.debit,
          'project_id', l.project_id,
          'party_id', l.party_id,
          'notes', 'Pembalik otomatis jurnal yatim (baris asal dihapus)'
        )
      )
      INTO v_rev_lines
      FROM public.planner_journal_lines l
      WHERE l.journal_id = v_rec.id;

      IF v_rev_lines IS NOT NULL THEN
        PERFORM public.planner_post_journal(
          p_org_id,
          public.planner_backfill_safe_entry_date(p_org_id, v_rec.entry_date),
          '[Backfill Pembalik Yatim] ' || COALESCE(v_rec.description, v_rec.reference_type),
          'reversal',
          v_rec.id,
          v_rev_lines,
          NULL
        );
      END IF;
    END IF;
  END LOOP;

  -- C. Fix duplicate journal line anomalies inside a single active project JE (e.g. PRJ-07 4-line 495k JE)
  FOR v_rec IN
    WITH dup_je AS (
      SELECT
        je.id AS journal_id,
        je.entry_date,
        je.description,
        je.total_amount,
        MAX(CASE WHEN a.type = 'kas' THEN jl.id::text END)::uuid AS dup_kas_line_id,
        MAX(CASE WHEN a.type = 'kas' THEN jl.project_id::text END)::uuid AS project_id
      FROM public.planner_journal_entries je
      JOIN public.planner_journal_lines jl ON jl.journal_id = je.id
      JOIN public.planner_finance_accounts a ON a.id = jl.account_id
      WHERE je.org_id = p_org_id
        AND je.reference_type IN ('project_expense', 'project_income')
        AND NOT EXISTS (
          SELECT 1 FROM public.planner_journal_entries rev
          WHERE rev.org_id = p_org_id
            AND rev.reference_type IN ('reversal', 'reclassification', 'backfill_duplicate_line_fix')
            AND rev.reference_id = je.id
        )
      GROUP BY je.id, je.entry_date, je.description, je.total_amount
      HAVING COUNT(jl.id) > 2
         AND COUNT(*) FILTER (WHERE a.type = 'kas' AND a.project_id IS NOT NULL) > 1
         AND COALESCE(SUM(jl.debit) FILTER (WHERE a.type = 'kas'), 0) + COALESCE(SUM(jl.credit) FILTER (WHERE a.type = 'kas'), 0) > je.total_amount
    )
    SELECT * FROM dup_je
  LOOP
    v_fixed_dup_lines := v_fixed_dup_lines + 1;
    v_fixed_dup_lines_rp := v_fixed_dup_lines_rp + v_rec.total_amount;

    IF NOT p_dry_run THEN
      -- Reverse only ONE redundant pair of lines (1 kas line + 1 contra line matching total_amount)
      WITH ranked_lines AS (
        SELECT
          l.*,
          a.type AS acct_type,
          ROW_NUMBER() OVER (PARTITION BY (a.type = 'kas'), (l.debit > 0) ORDER BY l.id DESC) AS rn
        FROM public.planner_journal_lines l
        JOIN public.planner_finance_accounts a ON a.id = l.account_id
        WHERE l.journal_id = v_rec.journal_id
      )
      SELECT jsonb_agg(
        jsonb_build_object(
          'account_id', account_id,
          'debit', credit,
          'credit', debit,
          'project_id', project_id,
          'party_id', party_id,
          'notes', 'Koreksi baris duplikat pada jurnal ' || v_rec.journal_id::text
        )
      )
      INTO v_rev_lines
      FROM ranked_lines
      WHERE rn = 2;

      IF v_rev_lines IS NOT NULL THEN
        PERFORM public.planner_post_journal(
          p_org_id,
          public.planner_backfill_safe_entry_date(p_org_id, v_rec.entry_date),
          '[Backfill Koreksi Baris Ganda] ' || COALESCE(v_rec.description, ''),
          'reclassification',
          v_rec.journal_id,
          v_rev_lines,
          NULL
        );
      END IF;
    END IF;
  END LOOP;

  -- D. Ambiguous legacy orphan journals NOT tied to project kas -> route to Owner Review Queue
  FOR v_rec IN
    SELECT DISTINCT je.id AS journal_entry_id, je.reference_type, je.reference_id, je.total_amount, je.description
    FROM public.planner_journal_entries je
    WHERE je.org_id = p_org_id
      AND je.reference_type IN ('project_income', 'project_expense')
      AND NOT EXISTS (
        SELECT 1 FROM public.planner_journal_lines jl
        JOIN public.planner_finance_accounts a ON a.id = jl.account_id
        WHERE jl.journal_id = je.id AND a.type = 'kas' AND a.project_id IS NOT NULL
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.planner_journal_entries rev
        WHERE rev.org_id = p_org_id AND rev.reference_type = 'reversal' AND rev.reference_id = je.id
      )
      AND (
        (je.reference_type = 'project_income' AND NOT EXISTS (SELECT 1 FROM public.planner_project_incomes i WHERE i.id = je.reference_id AND i.deleted_at IS NULL AND i.status <> 'cancelled'))
        OR
        (je.reference_type = 'project_expense' AND NOT EXISTS (SELECT 1 FROM public.planner_cost_realizations c WHERE c.id = je.reference_id AND c.deleted_at IS NULL))
      )
  LOOP
    v_queued_review := v_queued_review + 1;
    IF NOT p_dry_run THEN
      INSERT INTO public.planner_finance_review_queue (
        org_id, project_id, source_table, source_id, journal_entry_id, category, amount_rupiah, reason
      ) VALUES (
        p_org_id, NULL, 'planner_journal_entries', v_rec.journal_entry_id, v_rec.journal_entry_id,
        'ambiguous_legacy_orphan', COALESCE(v_rec.total_amount, 0),
        'Jurnal lama (' || v_rec.reference_type || ') tanpa akun kas proyek dan baris sumbernya sudah tidak ada: ' || COALESCE(v_rec.description, '-')
      )
      ON CONFLICT (org_id, source_table, source_id, category) DO NOTHING;
    END IF;
  END LOOP;

  -- E. Also queue un-journaled legacy project_transfers for visibility so owner is aware
  FOR v_rec IN
    SELECT t.id, COALESCE(t.to_project_id, t.from_project_id) AS project_id, ROUND(t.amount)::bigint AS amt, t.type, t.description
    FROM public.planner_project_transfers t
    WHERE t.org_id = p_org_id
      AND NOT EXISTS (
        SELECT 1 FROM public.planner_journal_entries je
        WHERE je.org_id = p_org_id AND je.reference_id = t.id
      )
  LOOP
    v_queued_review := v_queued_review + 1;
    IF NOT p_dry_run THEN
      INSERT INTO public.planner_finance_review_queue (
        org_id, project_id, source_table, source_id, category, amount_rupiah, reason
      ) VALUES (
        p_org_id, v_rec.project_id, 'planner_project_transfers', v_rec.id,
        'unjournaled_legacy_transfer', v_rec.amt,
        'Catatan transfer proyek (' || v_rec.type || ') sebelum sistem jurnal tunggal: ' || COALESCE(v_rec.description, '-')
      )
      ON CONFLICT (org_id, source_table, source_id, category) DO NOTHING;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'org_id', p_org_id,
    'dry_run', p_dry_run,
    'synced_incomes', v_synced_incomes,
    'synced_incomes_rp', v_synced_incomes_rp,
    'synced_costs', v_synced_costs,
    'reversed_project_orphans', v_reversed_orphans,
    'reversed_project_orphans_rp', v_reversed_orphans_rp,
    'fixed_duplicate_line_journals', v_fixed_dup_lines,
    'fixed_duplicate_line_rp', v_fixed_dup_lines_rp,
    'queued_for_owner_review', v_queued_review
  );
END;
$$;

REVOKE ALL ON FUNCTION public.planner_backfill_safe_entry_date(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planner_backfill_safe_entry_date(uuid, date) TO authenticated;
REVOKE ALL ON FUNCTION public.planner_run_orphan_reconciliation_backfill(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planner_run_orphan_reconciliation_backfill(uuid, boolean) TO authenticated;

-- Execute backfill cleanly across restored organizations on local execution
DO $$
DECLARE
  v_org RECORD;
BEGIN
  FOR v_org IN SELECT id FROM public.planner_organizations LOOP
    PERFORM public.planner_run_orphan_reconciliation_backfill(v_org.id, false);
  END LOOP;
END $$;

COMMIT;
