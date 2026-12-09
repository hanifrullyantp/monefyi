-- ============================================================================
-- Migration: Single-Ledger Project Cash Truth, Project Close/Reopen & Guards
-- Branch: fix/keuangan-wiring (Fase 2)
-- ============================================================================

-- 1. Helper auth guard supporting both Supabase authenticated JWT & postgres/service_role migrations
BEGIN;

CREATE OR REPLACE FUNCTION public.planner_assert_org_role(p_org_id uuid, p_min_role text DEFAULT 'worker')
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path TO 'public'
AS $$
BEGIN
  IF current_user IN ('postgres', 'service_role') AND auth.uid() IS NULL THEN
    RETURN;
  END IF;
  IF auth.uid() IS NULL OR NOT public.is_org_member(p_org_id, p_min_role) THEN
    RAISE EXCEPTION 'bukan_anggota_atau_hak_kurang' USING ERRCODE = '42501';
  END IF;
END;
$$;

-- 2. Single source of truth view for live project cash computed ONLY from planner_journal_lines
CREATE OR REPLACE VIEW public.v_project_cash_ledger
WITH (security_invoker = true) AS
SELECT
  p.org_id,
  p.id AS project_id,
  p.name AS project_name,
  p.status AS project_status,
  COALESCE(p.finance_status, 'active') AS finance_status,
  a.id AS account_id,
  a.name AS account_name,
  a.is_active AS account_active,
  COALESCE(SUM(jl.debit), 0)::bigint AS total_debit,
  COALESCE(SUM(jl.credit), 0)::bigint AS total_credit,
  COALESCE(SUM(jl.debit - jl.credit), 0)::bigint AS live_cash_rupiah,
  COUNT(jl.id)::bigint AS entry_count
FROM public.planner_projects p
LEFT JOIN public.planner_finance_accounts a
  ON a.org_id = p.org_id
 AND a.project_id = p.id
 AND a.type = 'kas'
LEFT JOIN public.planner_journal_lines jl
  ON jl.account_id = a.id
WHERE p.deleted_at IS NULL
GROUP BY p.org_id, p.id, p.name, p.status, p.finance_status, a.id, a.name, a.is_active;

-- Keep legacy view pointing at the same live ledger calculation (no drift from stored column)
DROP VIEW IF EXISTS public.planner_v_project_cash;
CREATE VIEW public.planner_v_project_cash
WITH (security_invoker = true) AS
SELECT
  v.org_id,
  v.project_id,
  w.id AS wallet_id,
  v.account_id,
  v.live_cash_rupiah AS cash_rupiah
FROM public.v_project_cash_ledger v
LEFT JOIN public.planner_wallets w
  ON w.account_id = v.account_id
WHERE v.account_id IS NOT NULL;

-- 3. RPCs reading strictly from the same single ledger view/lines
CREATE OR REPLACE FUNCTION public.get_project_cash_balance(
  p_org_id uuid,
  p_project_id uuid DEFAULT NULL
)
RETURNS TABLE(
  project_id uuid,
  account_id uuid,
  project_name text,
  project_status text,
  finance_status text,
  total_debit bigint,
  total_credit bigint,
  live_cash_rupiah bigint,
  entry_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  PERFORM public.planner_assert_org_role(p_org_id, 'worker');
  RETURN QUERY
  SELECT
    v.project_id,
    v.account_id,
    v.project_name,
    v.project_status,
    v.finance_status,
    v.total_debit,
    v.total_credit,
    v.live_cash_rupiah,
    v.entry_count
  FROM public.v_project_cash_ledger v
  WHERE v.org_id = p_org_id
    AND (p_project_id IS NULL OR v.project_id = p_project_id)
  ORDER BY v.project_name ASC;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_project_cash_mutations(
  p_org_id uuid,
  p_project_id uuid
)
RETURNS TABLE(
  journal_line_id uuid,
  journal_id uuid,
  entry_date date,
  description text,
  reference_type text,
  reference_id uuid,
  debit bigint,
  credit bigint,
  signed_amount bigint,
  notes text,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  PERFORM public.planner_assert_org_role(p_org_id, 'worker');
  RETURN QUERY
  SELECT
    jl.id AS journal_line_id,
    je.id AS journal_id,
    je.entry_date,
    je.description,
    je.reference_type,
    je.reference_id,
    jl.debit,
    jl.credit,
    (jl.debit - jl.credit)::bigint AS signed_amount,
    jl.notes,
    je.created_at
  FROM public.planner_journal_lines jl
  JOIN public.planner_journal_entries je ON je.id = jl.journal_id
  JOIN public.planner_finance_accounts a ON a.id = jl.account_id
  WHERE je.org_id = p_org_id
    AND a.org_id = p_org_id
    AND a.type = 'kas'
    AND a.project_id = p_project_id
  ORDER BY je.entry_date DESC, je.created_at DESC, jl.id DESC;
END;
$$;

-- 4. Owner Review Queue table ("Perlu ditinjau pemilik") for ambiguous legacy items
CREATE TABLE IF NOT EXISTS public.planner_finance_review_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id),
  project_id uuid REFERENCES public.planner_projects(id),
  source_table text NOT NULL,
  source_id uuid NOT NULL,
  journal_entry_id uuid REFERENCES public.planner_journal_entries(id),
  category text NOT NULL,
  amount_rupiah bigint NOT NULL DEFAULT 0,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'resolved', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid,
  UNIQUE (org_id, source_table, source_id, category)
);

ALTER TABLE public.planner_finance_review_queue ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS org_member_select_review_queue ON public.planner_finance_review_queue;
CREATE POLICY org_member_select_review_queue ON public.planner_finance_review_queue
  FOR SELECT TO authenticated
  USING (public.is_org_member(org_id, 'worker'));

DROP POLICY IF EXISTS org_manager_write_review_queue ON public.planner_finance_review_queue;
CREATE POLICY org_manager_write_review_queue ON public.planner_finance_review_queue
  FOR ALL TO authenticated
  USING (public.is_org_member(org_id, 'manager'))
  WITH CHECK (public.is_org_member(org_id, 'manager'));

-- 5. Idempotent & Reversible Project Cash Close / Reopen RPCs
CREATE OR REPLACE FUNCTION public.planner_close_project_cash(
  p_org_id uuid,
  p_project_id uuid,
  p_entry_date date DEFAULT CURRENT_DATE,
  p_created_by uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_proj RECORD;
  v_project_kas_id uuid;
  v_business_kas_id uuid;
  v_live_cash bigint := 0;
  v_existing_close_je uuid;
  v_je_id uuid;
  v_lines jsonb;
BEGIN
  PERFORM public.planner_assert_org_role(p_org_id, 'manager');

  SELECT id, name, finance_status, status
  INTO v_proj
  FROM public.planner_projects
  WHERE id = p_project_id AND org_id = p_org_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'proyek_tidak_ditemukan';
  END IF;

  IF COALESCE(v_proj.finance_status, 'active') = 'finance_closed' THEN
    RAISE EXCEPTION 'proyek_sudah_ditutup';
  END IF;

  SELECT e.id INTO v_existing_close_je
  FROM public.planner_journal_entries e
  WHERE e.org_id = p_org_id
    AND e.reference_type = 'project_close'
    AND e.reference_id = p_project_id
    AND NOT EXISTS (
      SELECT 1 FROM public.planner_journal_entries rev
      WHERE rev.org_id = p_org_id
        AND rev.reference_type IN ('reversal', 'project_close_reversal')
        AND rev.reference_id = e.id
    )
  LIMIT 1;

  IF v_existing_close_je IS NOT NULL THEN
    RAISE EXCEPTION 'proyek_sudah_ditutup';
  END IF;

  SELECT v.account_id, v.live_cash_rupiah
  INTO v_project_kas_id, v_live_cash
  FROM public.v_project_cash_ledger v
  WHERE v.org_id = p_org_id AND v.project_id = p_project_id;

  IF v_project_kas_id IS NULL THEN
    INSERT INTO public.planner_finance_accounts (org_id, type, category, name, project_id, is_system, is_active)
    VALUES (p_org_id, 'kas', 'aktiva', 'Kas ' || v_proj.name, p_project_id, false, true)
    RETURNING id INTO v_project_kas_id;
    v_live_cash := 0;
  END IF;

  SELECT id INTO v_business_kas_id
  FROM public.planner_finance_accounts
  WHERE org_id = p_org_id
    AND type = 'kas'
    AND project_id IS NULL
    AND is_active = true
  ORDER BY is_system DESC, created_at ASC
  LIMIT 1;

  IF v_business_kas_id IS NULL THEN
    RAISE EXCEPTION 'kas_bisnis_tidak_ditemukan';
  END IF;

  IF v_live_cash > 0 THEN
    v_lines := jsonb_build_array(
      jsonb_build_object('account_id', v_business_kas_id, 'debit', v_live_cash, 'credit', 0, 'notes', 'Penerimaan sisa kas tutup proyek'),
      jsonb_build_object('account_id', v_project_kas_id, 'debit', 0, 'credit', v_live_cash, 'project_id', p_project_id, 'notes', 'Tutup kas proyek ke Kas Bisnis')
    );
    v_je_id := public.planner_post_journal(
      p_org_id,
      COALESCE(p_entry_date, CURRENT_DATE),
      'Tutup kas proyek ' || v_proj.name || ' -> Kas Bisnis',
      'project_close',
      p_project_id,
      v_lines,
      COALESCE(p_created_by, auth.uid())
    );
  ELSIF v_live_cash < 0 THEN
    v_lines := jsonb_build_array(
      jsonb_build_object('account_id', v_project_kas_id, 'debit', ABS(v_live_cash), 'credit', 0, 'project_id', p_project_id, 'notes', 'Penyelesaian defisit kas proyek dari Kas Bisnis'),
      jsonb_build_object('account_id', v_business_kas_id, 'debit', 0, 'credit', ABS(v_live_cash), 'notes', 'Penutupan defisit kas proyek')
    );
    v_je_id := public.planner_post_journal(
      p_org_id,
      COALESCE(p_entry_date, CURRENT_DATE),
      'Tutup defisit kas proyek ' || v_proj.name || ' dari Kas Bisnis',
      'project_close',
      p_project_id,
      v_lines,
      COALESCE(p_created_by, auth.uid())
    );
  END IF;

  UPDATE public.planner_projects
  SET finance_status = 'finance_closed',
      status = 'completed',
      closed_at = now(),
      updated_at = now()
  WHERE id = p_project_id AND org_id = p_org_id;

  RETURN jsonb_build_object(
    'project_id', p_project_id,
    'transferred_rupiah', v_live_cash,
    'journal_id', v_je_id,
    'remaining_project_cash', 0
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.planner_reopen_project_cash(
  p_org_id uuid,
  p_project_id uuid,
  p_entry_date date DEFAULT CURRENT_DATE,
  p_created_by uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_proj RECORD;
  v_close_je uuid;
  v_rev_lines jsonb;
  v_rev_id uuid;
BEGIN
  PERFORM public.planner_assert_org_role(p_org_id, 'manager');

  SELECT id, name, finance_status
  INTO v_proj
  FROM public.planner_projects
  WHERE id = p_project_id AND org_id = p_org_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'proyek_tidak_ditemukan';
  END IF;

  IF COALESCE(v_proj.finance_status, 'active') <> 'finance_closed' THEN
    RAISE EXCEPTION 'proyek_belum_ditutup';
  END IF;

  SELECT e.id INTO v_close_je
  FROM public.planner_journal_entries e
  WHERE e.org_id = p_org_id
    AND e.reference_type = 'project_close'
    AND e.reference_id = p_project_id
    AND NOT EXISTS (
      SELECT 1 FROM public.planner_journal_entries rev
      WHERE rev.org_id = p_org_id
        AND rev.reference_type IN ('reversal', 'project_close_reversal')
        AND rev.reference_id = e.id
    )
  ORDER BY e.created_at DESC
  LIMIT 1;

  IF v_close_je IS NOT NULL THEN
    SELECT jsonb_agg(
      jsonb_build_object(
        'account_id', l.account_id,
        'debit', l.credit,
        'credit', l.debit,
        'project_id', l.project_id,
        'party_id', l.party_id,
        'notes', 'Pembalik tutup kas proyek'
      )
    )
    INTO v_rev_lines
    FROM public.planner_journal_lines l
    WHERE l.journal_id = v_close_je;

    IF v_rev_lines IS NOT NULL THEN
      v_rev_id := public.planner_post_journal(
        p_org_id,
        COALESCE(p_entry_date, CURRENT_DATE),
        'Pembalik tutup kas proyek ' || v_proj.name,
        'reversal',
        v_close_je,
        v_rev_lines,
        COALESCE(p_created_by, auth.uid())
      );
    END IF;
  END IF;

  UPDATE public.planner_projects
  SET finance_status = 'active',
      status = 'active',
      closed_at = NULL,
      updated_at = now()
  WHERE id = p_project_id AND org_id = p_org_id;

  RETURN jsonb_build_object(
    'project_id', p_project_id,
    'reversed_journal_id', v_close_je,
    'reversal_journal_id', v_rev_id
  );
END;
$$;

-- Also update planner_post_journal to respect postgres/service_role when auth.uid() IS NULL
CREATE OR REPLACE FUNCTION public.planner_post_journal(
  p_org_id uuid, p_entry_date date, p_description text, p_reference_type text,
  p_reference_id uuid, p_lines jsonb, p_created_by uuid
) RETURNS uuid LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE
  v_existing uuid;
  v_id uuid;
  v_line jsonb;
  v_account uuid;
  v_debit bigint;
  v_credit bigint;
  v_line_id uuid;
  v_type text;
  v_signed bigint;
  v_sum_debit bigint := 0;
  v_sum_credit bigint := 0;
  v_party uuid;
  v_project uuid;
  v_needs_review boolean;
BEGIN
  PERFORM public.planner_assert_org_role(p_org_id, 'manager');
  IF NULLIF(btrim(COALESCE(p_reference_type, '')), '') IS NULL THEN
    RAISE EXCEPTION 'sumber_jurnal_wajib';
  END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) < 2 THEN
    RAISE EXCEPTION 'jurnal_kosong';
  END IF;
  IF p_reference_type IS DISTINCT FROM 'period_close' AND EXISTS (
    SELECT 1 FROM public.planner_finance_period_snapshots s
    WHERE s.org_id = p_org_id
      AND s.period_month = date_trunc('month', COALESCE(p_entry_date, CURRENT_DATE))::date
  ) THEN
    RAISE EXCEPTION 'periode_terkunci';
  END IF;
  IF p_reference_id IS NOT NULL THEN
    SELECT e.id INTO v_existing
    FROM public.planner_journal_entries e
    WHERE e.org_id = p_org_id
      AND e.reference_type = p_reference_type
      AND e.reference_id = p_reference_id
      AND NOT EXISTS (
        SELECT 1 FROM public.planner_journal_entries rev
        WHERE rev.org_id = p_org_id
          AND rev.reference_type IN ('reversal', 'project_close_reversal')
          AND rev.reference_id = e.id
      )
    LIMIT 1;
    IF v_existing IS NOT NULL THEN
      RETURN v_existing;
    END IF;
  END IF;
  FOR v_line IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
    v_debit := ROUND(COALESCE((v_line->>'debit')::numeric, 0))::bigint;
    v_credit := ROUND(COALESCE((v_line->>'credit')::numeric, 0))::bigint;
    IF v_debit < 0 OR v_credit < 0 OR (v_debit > 0 AND v_credit > 0) OR (v_debit = 0 AND v_credit = 0) THEN
      RAISE EXCEPTION 'baris_jurnal_tidak_valid';
    END IF;
    v_sum_debit := v_sum_debit + v_debit;
    v_sum_credit := v_sum_credit + v_credit;
  END LOOP;
  IF v_sum_debit <> v_sum_credit OR v_sum_debit <= 0 THEN
    RAISE EXCEPTION 'jurnal_tidak_seimbang';
  END IF;
  INSERT INTO public.planner_journal_entries (org_id, entry_date, description, reference_type, reference_id, total_amount, created_by)
  VALUES (p_org_id, COALESCE(p_entry_date, CURRENT_DATE), NULLIF(btrim(COALESCE(p_description, '')), ''), p_reference_type, p_reference_id, v_sum_debit, COALESCE(p_created_by, auth.uid()))
  RETURNING id INTO v_id;
  FOR v_line IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
    v_account := (v_line->>'account_id')::uuid;
    v_debit := ROUND(COALESCE((v_line->>'debit')::numeric, 0))::bigint;
    v_credit := ROUND(COALESCE((v_line->>'credit')::numeric, 0))::bigint;
    v_party := NULLIF(v_line->>'party_id', '')::uuid;
    v_project := NULLIF(v_line->>'project_id', '')::uuid;
    v_needs_review := COALESCE((v_line->>'needs_review')::boolean, false);
    SELECT type INTO v_type FROM public.planner_finance_accounts WHERE id = v_account AND org_id = p_org_id;
    IF v_type IS NULL THEN
      RAISE EXCEPTION 'akun_bukan_org';
    END IF;
    INSERT INTO public.planner_journal_lines (journal_id, account_id, debit, credit, notes, project_id, party_id, needs_review)
    VALUES (v_id, v_account, v_debit, v_credit, NULLIF(btrim(COALESCE(v_line->>'notes', '')), ''), v_project, v_party, v_needs_review)
    RETURNING id INTO v_line_id;
    IF v_party IS NOT NULL AND v_project IS NOT NULL THEN
      v_signed := NULL;
      IF v_type LIKE 'hutang%' AND v_credit > 0 THEN v_signed := v_credit; END IF;
      IF v_type LIKE 'hutang%' AND v_debit > 0 THEN v_signed := -v_debit; END IF;
      IF (v_type = 'piutang' OR v_type = 'piutang_retensi') AND v_debit > 0 THEN v_signed := v_debit; END IF;
      IF (v_type = 'piutang' OR v_type = 'piutang_retensi') AND v_credit > 0 THEN v_signed := -v_credit; END IF;
      IF v_signed IS NOT NULL THEN
        INSERT INTO public.planner_journal_allocations (org_id, journal_line_id, party_id, project_id, amount_rupiah)
        VALUES (p_org_id, v_line_id, v_party, v_project, v_signed);
      END IF;
    END IF;
  END LOOP;
  RETURN v_id;
END;
$$;

-- 6. Database Constraints & Triggers preventing recurrence at DB layer
-- A. Deferred constraint trigger: EVERY journal entry must balance (SUM debit = SUM credit > 0, >= 2 lines)
CREATE OR REPLACE FUNCTION public.planner_check_journal_balanced_trg()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
  v_sum_debit bigint;
  v_sum_credit bigint;
  v_cnt integer;
BEGIN
  SELECT COALESCE(SUM(debit), 0), COALESCE(SUM(credit), 0), COUNT(*)
  INTO v_sum_debit, v_sum_credit, v_cnt
  FROM public.planner_journal_lines
  WHERE journal_id = NEW.journal_id;

  IF v_cnt < 2 OR v_sum_debit <= 0 OR v_sum_debit <> v_sum_credit THEN
    RAISE EXCEPTION 'jurnal_tidak_seimbang (journal_id=%, debit=%, credit=%, lines=%)',
      NEW.journal_id, v_sum_debit, v_sum_credit, v_cnt
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_planner_journal_lines_balanced ON public.planner_journal_lines;
CREATE CONSTRAINT TRIGGER trg_planner_journal_lines_balanced
  AFTER INSERT ON public.planner_journal_lines
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.planner_check_journal_balanced_trg();

-- B. Row-level trigger on planner_journal_lines:
--    1) kas lines MUST have non-empty journal reference_type
--    2) any project_id on a line MUST belong to a valid planner_projects row in same org
--    3) project_income/project_expense/project_close on a kas project account MUST have valid project_id
CREATE OR REPLACE FUNCTION public.planner_validate_journal_line_trg()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
  v_je RECORD;
  v_acc RECORD;
  v_effective_project uuid;
BEGIN
  SELECT org_id, reference_type, reference_id INTO v_je
  FROM public.planner_journal_entries
  WHERE id = NEW.journal_id;

  SELECT org_id, type, project_id INTO v_acc
  FROM public.planner_finance_accounts
  WHERE id = NEW.account_id;

  IF v_acc.org_id IS DISTINCT FROM v_je.org_id THEN
    RAISE EXCEPTION 'akun_bukan_org';
  END IF;

  IF v_acc.type = 'kas' AND NULLIF(btrim(COALESCE(v_je.reference_type, '')), '') IS NULL THEN
    RAISE EXCEPTION 'baris_kas_wajib_punya_sumber' USING ERRCODE = '23514';
  END IF;

  v_effective_project := COALESCE(NEW.project_id, v_acc.project_id);
  IF v_acc.type = 'kas' AND v_acc.project_id IS NOT NULL AND NEW.project_id IS NULL THEN
    NEW.project_id := v_acc.project_id;
  END IF;

  IF NEW.project_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.planner_projects pr
      WHERE pr.id = NEW.project_id AND pr.org_id = v_je.org_id
    ) THEN
      RAISE EXCEPTION 'project_id_tidak_valid' USING ERRCODE = '23503';
    END IF;
  END IF;

  IF v_je.reference_type IN ('project_income', 'project_expense', 'project_close')
     AND v_acc.type = 'kas'
     AND v_acc.project_id IS NOT NULL
     AND v_effective_project IS NULL THEN
    RAISE EXCEPTION 'transaksi_kas_proyek_wajib_project_id' USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_planner_journal_line_validate ON public.planner_journal_lines;
CREATE TRIGGER trg_planner_journal_line_validate
  BEFORE INSERT ON public.planner_journal_lines
  FOR EACH ROW
  EXECUTE FUNCTION public.planner_validate_journal_line_trg();

-- C. Ensure operational project rows cannot exist with NULL project_id (already NOT NULL, reinforce check)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_journal_entry_reference_type_not_blank'
  ) THEN
    ALTER TABLE public.planner_journal_entries
      ADD CONSTRAINT chk_journal_entry_reference_type_not_blank
      CHECK (reference_type IS NOT NULL AND btrim(reference_type) <> '') NOT VALID;
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.get_project_cash_balance(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_project_cash_balance(uuid, uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.get_project_cash_mutations(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_project_cash_mutations(uuid, uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.planner_close_project_cash(uuid, uuid, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planner_close_project_cash(uuid, uuid, date, uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.planner_reopen_project_cash(uuid, uuid, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planner_reopen_project_cash(uuid, uuid, date, uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.planner_assert_org_role(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planner_assert_org_role(uuid, text) TO authenticated;

REVOKE ALL ON public.v_project_cash_ledger FROM PUBLIC, anon;
GRANT SELECT ON public.v_project_cash_ledger TO authenticated;
REVOKE ALL ON public.planner_v_project_cash FROM PUBLIC, anon;
GRANT SELECT ON public.planner_v_project_cash TO authenticated;
REVOKE ALL ON public.planner_finance_review_queue FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.planner_finance_review_queue TO authenticated;

COMMIT;
