-- Fase A5 (08c Agen Keuangan):
-- 1. Idempotensi level-database pada planner_journal_entries (tetap 100% immutable: tanpa ubah/hapus baris jurnal).
-- 2. RPC planner_agent_commit_finance_entry ber-RLS (SECURITY INVOKER), menolak non-manager, menolak aksi terlarang non-owner, mengunci idempotency_key, dan memverifikasi debit = kredit > 0.
-- 3. View planner_v_party_debt_detail (security_invoker = true) & RPC planner_get_party_debt untuk breakdown hutang/piutang per pihak per proyek.

ALTER TABLE public.planner_journal_entries
  ADD COLUMN IF NOT EXISTS idempotency_key text;

CREATE UNIQUE INDEX IF NOT EXISTS uq_planner_journal_entries_org_idempotency
  ON public.planner_journal_entries (org_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE OR REPLACE FUNCTION public.planner_agent_commit_finance_entry(
  p_org_id uuid,
  p_idempotency_key text,
  p_prepare_token text,
  p_intent text,
  p_entry_date date,
  p_description text,
  p_reference_type text,
  p_reference_id uuid,
  p_lines jsonb,
  p_model text DEFAULT 'gemini-2.5-flash-lite',
  p_created_by uuid DEFAULT auth.uid()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $function$
DECLARE
  v_key text := NULLIF(btrim(COALESCE(p_idempotency_key, '')), '');
  v_token text := NULLIF(btrim(COALESCE(p_prepare_token, '')), '');
  v_intent text := lower(btrim(COALESCE(p_intent, '')));
  v_existing_id uuid;
  v_existing_token text;
  v_existing_total bigint;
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
  v_line_count integer := 0;
  v_party uuid;
  v_project uuid;
  v_needs_review boolean;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_org_member(p_org_id, 'manager') THEN
    RAISE EXCEPTION 'bukan_pengelola' USING ERRCODE = '42501';
  END IF;

  IF v_key IS NULL OR char_length(v_key) > 120 THEN
    RAISE EXCEPTION 'idempotency_wajib' USING ERRCODE = '22023';
  END IF;

  IF v_token IS NULL OR char_length(v_token) > 256 THEN
    RAISE EXCEPTION 'token_tidak_sah' USING ERRCODE = '22023';
  END IF;

  -- Aturan Besi #4: aksi keuangan berisiko kritis wajib persetujuan pemilik
  IF v_intent IN ('dividen', 'payroll_final', 'refund', 'transfer_rekening_baru', 'transfer_pihak_baru')
     AND NOT public.is_org_member(p_org_id, 'owner') THEN
    RAISE EXCEPTION 'butuh_persetujuan_pemilik' USING ERRCODE = '42501';
  END IF;

  -- Lock transaksi per (org_id, idempotency_key) untuk mencegah race condition commit ganda
  PERFORM pg_advisory_xact_lock(hashtext('fin_idem:' || p_org_id::text || ':' || v_key));

  SELECT e.id, e.prepare_token, e.total_amount
    INTO v_existing_id, v_existing_token, v_existing_total
  FROM public.planner_journal_entries e
  WHERE e.org_id = p_org_id
    AND e.idempotency_key = v_key
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    IF v_existing_token IS NOT DISTINCT FROM v_token THEN
      RETURN jsonb_build_object(
        'ok', true,
        'status', 'idempotent_replay',
        'journal_id', v_existing_id,
        'total_amount', v_existing_total
      );
    END IF;
    RAISE EXCEPTION 'idempotency_konflik' USING ERRCODE = '23505';
  END IF;

  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) < 2 THEN
    RAISE EXCEPTION 'baris_jurnal_tidak_valid' USING ERRCODE = '22023';
  END IF;

  IF COALESCE(p_reference_type, '') <> 'period_close' AND EXISTS (
    SELECT 1
    FROM public.planner_finance_period_snapshots s
    WHERE s.org_id = p_org_id
      AND s.period_month = date_trunc('month', COALESCE(p_entry_date, CURRENT_DATE))::date
  ) THEN
    RAISE EXCEPTION 'periode_terkunci' USING ERRCODE = 'P0001';
  END IF;

  FOR v_line IN SELECT value FROM jsonb_array_elements(p_lines)
  LOOP
    v_line_count := v_line_count + 1;
    v_debit := ROUND(COALESCE((v_line->>'debit')::numeric, 0))::bigint;
    v_credit := ROUND(COALESCE((v_line->>'credit')::numeric, 0))::bigint;
    IF v_debit < 0 OR v_credit < 0 OR (v_debit > 0 AND v_credit > 0) OR (v_debit = 0 AND v_credit = 0) THEN
      RAISE EXCEPTION 'baris_jurnal_tidak_valid' USING ERRCODE = '22023';
    END IF;
    v_sum_debit := v_sum_debit + v_debit;
    v_sum_credit := v_sum_credit + v_credit;
  END LOOP;

  IF v_line_count < 2 OR v_sum_debit <> v_sum_credit OR v_sum_debit <= 0 THEN
    RAISE EXCEPTION 'jurnal_tidak_seimbang' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.planner_journal_entries (
    org_id,
    entry_date,
    description,
    reference_type,
    reference_id,
    total_amount,
    created_by,
    source,
    model,
    prepare_token,
    idempotency_key
  ) VALUES (
    p_org_id,
    COALESCE(p_entry_date, CURRENT_DATE),
    NULLIF(btrim(COALESCE(p_description, '')), ''),
    COALESCE(NULLIF(btrim(COALESCE(p_reference_type, '')), ''), 'agent_entry'),
    p_reference_id,
    v_sum_debit,
    COALESCE(p_created_by, auth.uid()),
    'agent',
    COALESCE(NULLIF(btrim(COALESCE(p_model, '')), ''), 'gemini-2.5-flash-lite'),
    v_token,
    v_key
  ) RETURNING id INTO v_id;

  FOR v_line IN SELECT value FROM jsonb_array_elements(p_lines)
  LOOP
    v_account := (v_line->>'account_id')::uuid;
    v_debit := ROUND(COALESCE((v_line->>'debit')::numeric, 0))::bigint;
    v_credit := ROUND(COALESCE((v_line->>'credit')::numeric, 0))::bigint;
    v_party := NULLIF(v_line->>'party_id', '')::uuid;
    v_project := NULLIF(v_line->>'project_id', '')::uuid;
    v_needs_review := COALESCE((v_line->>'needs_review')::boolean, false);

    SELECT type INTO v_type
    FROM public.planner_finance_accounts
    WHERE id = v_account AND org_id = p_org_id;

    IF v_type IS NULL THEN
      RAISE EXCEPTION 'akun_bukan_org' USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.planner_journal_lines (
      journal_id, account_id, debit, credit, notes, project_id, party_id, needs_review
    ) VALUES (
      v_id, v_account, v_debit, v_credit, NULLIF(btrim(COALESCE(v_line->>'notes', '')), ''), v_project, v_party, v_needs_review
    ) RETURNING id INTO v_line_id;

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

  RETURN jsonb_build_object(
    'ok', true,
    'status', 'committed',
    'journal_id', v_id,
    'total_amount', v_sum_debit
  );
END;
$function$;

CREATE OR REPLACE VIEW public.planner_v_party_debt_detail
WITH (security_invoker = true) AS
WITH raw_rows AS (
  SELECT
    pay.org_id,
    pay.party_id,
    COALESCE(pt.display_name, NULLIF(btrim(pay.creditor_name), ''), 'Pihak') AS party_name,
    pay.creditor_project_id AS project_id,
    GREATEST(ROUND(pay.amount - pay.paid_amount), 0)::bigint AS payable_rupiah,
    0::bigint AS receivable_rupiah,
    0::bigint AS ledger_allocation_rupiah
  FROM public.planner_payables pay
  LEFT JOIN public.planner_parties pt
    ON pt.id = pay.party_id AND pt.org_id = pay.org_id
  WHERE COALESCE(pay.status, 'unpaid') NOT IN ('paid', 'cancelled')

  UNION ALL

  SELECT
    rec.org_id,
    rec.party_id,
    COALESCE(pt.display_name, NULLIF(btrim(rec.debtor_name), ''), 'Pihak') AS party_name,
    rec.debtor_project_id AS project_id,
    0::bigint AS payable_rupiah,
    GREATEST(ROUND(rec.amount - rec.paid_amount), 0)::bigint AS receivable_rupiah,
    0::bigint AS ledger_allocation_rupiah
  FROM public.planner_receivables rec
  LEFT JOIN public.planner_parties pt
    ON pt.id = rec.party_id AND pt.org_id = rec.org_id
  WHERE COALESCE(rec.status, 'unpaid') NOT IN ('paid', 'cancelled')

  UNION ALL

  SELECT
    ja.org_id,
    ja.party_id,
    COALESCE(pt.display_name, 'Pihak') AS party_name,
    ja.project_id,
    0::bigint AS payable_rupiah,
    0::bigint AS receivable_rupiah,
    COALESCE(ja.amount_rupiah, 0)::bigint AS ledger_allocation_rupiah
  FROM public.planner_journal_allocations ja
  LEFT JOIN public.planner_parties pt
    ON pt.id = ja.party_id AND pt.org_id = ja.org_id
)
SELECT
  org_id,
  party_id,
  party_name,
  project_id,
  SUM(payable_rupiah)::bigint AS payable_rupiah,
  SUM(receivable_rupiah)::bigint AS receivable_rupiah,
  SUM(ledger_allocation_rupiah)::bigint AS ledger_allocation_rupiah,
  (SUM(receivable_rupiah) - SUM(payable_rupiah))::bigint AS net_position_rupiah
FROM raw_rows
GROUP BY org_id, party_id, party_name, project_id;

CREATE OR REPLACE FUNCTION public.planner_get_party_debt(
  p_org_id uuid,
  p_party_id uuid DEFAULT NULL,
  p_project_id uuid DEFAULT NULL
)
RETURNS TABLE (
  org_id uuid,
  party_id uuid,
  party_name text,
  project_id uuid,
  payable_rupiah bigint,
  receivable_rupiah bigint,
  ledger_allocation_rupiah bigint,
  net_position_rupiah bigint
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_org_member(p_org_id, 'worker') THEN
    RAISE EXCEPTION 'bukan_anggota' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    d.org_id,
    d.party_id,
    d.party_name,
    d.project_id,
    d.payable_rupiah,
    d.receivable_rupiah,
    d.ledger_allocation_rupiah,
    d.net_position_rupiah
  FROM public.planner_v_party_debt_detail d
  WHERE d.org_id = p_org_id
    AND (p_party_id IS NULL OR d.party_id = p_party_id)
    AND (p_project_id IS NULL OR d.project_id = p_project_id)
  ORDER BY GREATEST(d.receivable_rupiah, d.payable_rupiah) DESC, d.party_name ASC;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.planner_agent_commit_finance_entry(
  uuid, text, text, text, date, text, text, uuid, jsonb, text, uuid
) TO authenticated;

GRANT EXECUTE ON FUNCTION public.planner_get_party_debt(
  uuid, uuid, uuid
) TO authenticated;
