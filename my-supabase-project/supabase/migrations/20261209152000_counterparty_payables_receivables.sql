-- ============================================================================
-- Migration: Counterparty Master, Mandatory Subject FK, Payments & Debt Aging
-- Branch: fix/keuangan-wiring (Fase 3)
-- ============================================================================

BEGIN;

-- 1. Extend planner_parties as Master Counterparty (subjek)
ALTER TABLE public.planner_parties
  ADD COLUMN IF NOT EXISTS source_table text,
  ADD COLUMN IF NOT EXISTS source_id uuid,
  ADD COLUMN IF NOT EXISTS needs_review boolean NOT NULL DEFAULT false;

-- Normalize any legacy party kinds before adding strict check constraint
UPDATE public.planner_parties
SET kind = CASE
  WHEN kind IN ('karyawan', 'proyek', 'pelanggan', 'vendor', 'pemilik', 'pihak_luar') THEN kind
  WHEN kind = 'project' THEN 'proyek'
  WHEN kind IN ('employee', 'worker') THEN 'karyawan'
  WHEN kind = 'owner' THEN 'pemilik'
  WHEN kind = 'client' THEN 'pelanggan'
  ELSE 'pihak_luar'
END;

ALTER TABLE public.planner_parties DROP CONSTRAINT IF EXISTS planner_parties_kind_check;
ALTER TABLE public.planner_parties DROP CONSTRAINT IF EXISTS chk_planner_parties_kind;
ALTER TABLE public.planner_parties
  ADD CONSTRAINT chk_planner_parties_kind
  CHECK (kind IN ('karyawan', 'proyek', 'pelanggan', 'vendor', 'pemilik', 'pihak_luar'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_planner_parties_org_norm_kind
  ON public.planner_parties (org_id, normalized_name, kind);

-- 2. Payment history tables per payable & receivable
CREATE TABLE IF NOT EXISTS public.planner_payable_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id),
  payable_id uuid NOT NULL REFERENCES public.planner_payables(id),
  payment_date date NOT NULL DEFAULT CURRENT_DATE,
  amount numeric NOT NULL CHECK (amount > 0),
  kas_account_id uuid REFERENCES public.planner_finance_accounts(id),
  journal_entry_id uuid REFERENCES public.planner_journal_entries(id),
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.planner_receivable_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id),
  receivable_id uuid NOT NULL REFERENCES public.planner_receivables(id),
  payment_date date NOT NULL DEFAULT CURRENT_DATE,
  amount numeric NOT NULL CHECK (amount > 0),
  kas_account_id uuid REFERENCES public.planner_finance_accounts(id),
  journal_entry_id uuid REFERENCES public.planner_journal_entries(id),
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.planner_payable_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.planner_receivable_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS org_member_all_payable_payments ON public.planner_payable_payments;
CREATE POLICY org_member_all_payable_payments ON public.planner_payable_payments
  FOR ALL TO authenticated
  USING (public.is_org_member(org_id, 'worker'))
  WITH CHECK (public.is_org_member(org_id, 'manager'));

DROP POLICY IF EXISTS org_member_all_receivable_payments ON public.planner_receivable_payments;
CREATE POLICY org_member_all_receivable_payments ON public.planner_receivable_payments
  FOR ALL TO authenticated
  USING (public.is_org_member(org_id, 'worker'))
  WITH CHECK (public.is_org_member(org_id, 'manager'));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.planner_payable_payments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.planner_receivable_payments TO authenticated;

-- 3. Counterparty resolver & backfill helper
CREATE OR REPLACE FUNCTION public.planner_upsert_party(
  p_org_id uuid,
  p_display_name text,
  p_kind text,
  p_source_table text DEFAULT NULL,
  p_source_id uuid DEFAULT NULL,
  p_needs_review boolean DEFAULT false
)
RETURNS uuid
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
  v_clean text := COALESCE(NULLIF(btrim(p_display_name), ''), 'Pihak Luar');
  v_norm text := regexp_replace(lower(v_clean), '\s+', ' ', 'g');
  v_id uuid;
BEGIN
  SELECT id INTO v_id
  FROM public.planner_parties
  WHERE org_id = p_org_id AND normalized_name = v_norm AND kind = p_kind
  LIMIT 1;

  IF v_id IS NULL THEN
    INSERT INTO public.planner_parties (org_id, display_name, normalized_name, kind, source_table, source_id, needs_review)
    VALUES (p_org_id, v_clean, v_norm, p_kind, p_source_table, p_source_id, p_needs_review)
    RETURNING id INTO v_id;
  END IF;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.planner_backfill_counterparties(p_org_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_rec RECORD;
  v_matched_id uuid;
  v_kind text;
  v_src_table text;
  v_src_id uuid;
  v_review boolean;
  v_norm text;
  v_pay_mapped integer := 0;
  v_rec_mapped integer := 0;
  v_need_review integer := 0;
BEGIN
  PERFORM public.planner_assert_org_role(p_org_id, 'manager');

  -- Backfill payables
  FOR v_rec IN
    SELECT * FROM public.planner_payables
    WHERE org_id = p_org_id AND party_id IS NULL
  LOOP
    v_norm := regexp_replace(lower(COALESCE(NULLIF(btrim(v_rec.creditor_name), ''), 'Pihak Luar')), '\s+', ' ', 'g');
    v_src_table := NULL;
    v_src_id := NULL;
    v_review := false;

    IF v_rec.creditor_type = 'project' AND v_rec.creditor_project_id IS NOT NULL THEN
      v_kind := 'proyek';
      v_src_table := 'planner_projects';
      v_src_id := v_rec.creditor_project_id;
    ELSIF EXISTS (
      SELECT 1 FROM public.planner_org_members m
      WHERE m.org_id = p_org_id AND regexp_replace(lower(COALESCE(m.employee_id, m.position, '')), '\s+', ' ', 'g') = v_norm
    ) THEN
      v_kind := 'karyawan';
      v_src_table := 'planner_org_members';
    ELSIF EXISTS (
      SELECT 1 FROM public.planner_projects p
      WHERE p.org_id = p_org_id AND regexp_replace(lower(p.name), '\s+', ' ', 'g') = v_norm
    ) THEN
      SELECT id INTO v_src_id FROM public.planner_projects
      WHERE org_id = p_org_id AND regexp_replace(lower(name), '\s+', ' ', 'g') = v_norm LIMIT 1;
      v_kind := 'proyek';
      v_src_table := 'planner_projects';
    ELSIF v_rec.creditor_type IN ('vendor', 'supplier') THEN
      v_kind := 'vendor';
      v_review := (v_rec.creditor_project_id IS NULL);
    ELSIF v_rec.creditor_type = 'owner' THEN
      v_kind := 'pemilik';
    ELSE
      v_kind := 'pihak_luar';
      v_review := true;
    END IF;

    v_matched_id := public.planner_upsert_party(p_org_id, v_rec.creditor_name, v_kind, v_src_table, v_src_id, v_review);
    UPDATE public.planner_payables SET party_id = v_matched_id WHERE id = v_rec.id;
    v_pay_mapped := v_pay_mapped + 1;

    IF v_review THEN
      v_need_review := v_need_review + 1;
      INSERT INTO public.planner_finance_review_queue (
        org_id, project_id, source_table, source_id, category, amount_rupiah, reason
      ) VALUES (
        p_org_id, v_rec.creditor_project_id, 'planner_payables', v_rec.id,
        'counterparty_needs_review', ROUND(v_rec.amount)::bigint,
        'Subjek hutang lama dipetakan sementara dan perlu konfirmasi pemilik'
      )
      ON CONFLICT (org_id, source_table, source_id, category) DO NOTHING;
    END IF;
  END LOOP;

  -- Backfill receivables
  FOR v_rec IN
    SELECT * FROM public.planner_receivables
    WHERE org_id = p_org_id AND party_id IS NULL
  LOOP
    v_norm := regexp_replace(lower(COALESCE(NULLIF(btrim(v_rec.debtor_name), ''), 'Pihak Luar')), '\s+', ' ', 'g');
    v_src_table := NULL;
    v_src_id := NULL;
    v_review := false;

    IF v_rec.debtor_project_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.planner_projects p
      WHERE p.id = v_rec.debtor_project_id
        AND p.org_id = p_org_id
        AND (
          regexp_replace(lower(COALESCE(p.client_name, '')), '\s+', ' ', 'g') = v_norm
          OR v_norm LIKE '%' || regexp_replace(lower(COALESCE(NULLIF(p.client_name, ''), '__none__')), '\s+', ' ', 'g') || '%'
        )
    ) THEN
      v_kind := 'pelanggan';
      v_src_table := 'planner_projects';
      v_src_id := v_rec.debtor_project_id;
    ELSIF EXISTS (
      SELECT 1 FROM public.planner_projects p
      WHERE p.org_id = p_org_id AND regexp_replace(lower(p.name), '\s+', ' ', 'g') = v_norm
    ) THEN
      SELECT id INTO v_src_id FROM public.planner_projects
      WHERE org_id = p_org_id AND regexp_replace(lower(name), '\s+', ' ', 'g') = v_norm LIMIT 1;
      v_kind := 'proyek';
      v_src_table := 'planner_projects';
    ELSIF v_rec.debtor_type = 'project' AND v_rec.debtor_project_id IS NOT NULL THEN
      v_kind := 'proyek';
      v_src_table := 'planner_projects';
      v_src_id := v_rec.debtor_project_id;
    ELSIF v_rec.debtor_project_id IS NOT NULL THEN
      -- Client/agency receivable attached to an existing project: auto-classify as pelanggan,
      -- mark review only if name doesn't match project client_name directly
      v_kind := 'pelanggan';
      v_src_table := 'planner_projects';
      v_src_id := v_rec.debtor_project_id;
      v_review := true;
    ELSE
      v_kind := 'pihak_luar';
      v_review := true;
    END IF;

    v_matched_id := public.planner_upsert_party(p_org_id, v_rec.debtor_name, v_kind, v_src_table, v_src_id, v_review);
    UPDATE public.planner_receivables SET party_id = v_matched_id WHERE id = v_rec.id;
    v_rec_mapped := v_rec_mapped + 1;

    IF v_review THEN
      v_need_review := v_need_review + 1;
      INSERT INTO public.planner_finance_review_queue (
        org_id, project_id, source_table, source_id, category, amount_rupiah, reason
      ) VALUES (
        p_org_id, v_rec.debtor_project_id, 'planner_receivables', v_rec.id,
        'counterparty_needs_review', ROUND(v_rec.amount)::bigint,
        'Subjek piutang lama perlu verifikasi kecocokan counterparty'
      )
      ON CONFLICT (org_id, source_table, source_id, category) DO NOTHING;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'org_id', p_org_id,
    'payables_mapped', v_pay_mapped,
    'receivables_mapped', v_rec_mapped,
    'flagged_needs_review', v_need_review
  );
END;
$$;

-- Run backfill before adding NOT NULL constraints
DO $$
DECLARE
  v_org RECORD;
BEGIN
  FOR v_org IN SELECT id FROM public.planner_organizations LOOP
    PERFORM public.planner_backfill_counterparties(v_org.id);
  END LOOP;
END $$;

-- 4. Enforce DB constraints: mandatory counterparty FK, positive amount, paid <= amount
ALTER TABLE public.planner_payables
  ALTER COLUMN party_id SET NOT NULL;

ALTER TABLE public.planner_receivables
  ALTER COLUMN party_id SET NOT NULL;

ALTER TABLE public.planner_payables DROP CONSTRAINT IF EXISTS chk_payables_amount_pos;
ALTER TABLE public.planner_payables
  ADD CONSTRAINT chk_payables_amount_pos CHECK (amount > 0) NOT VALID;

ALTER TABLE public.planner_payables DROP CONSTRAINT IF EXISTS chk_payables_paid_not_exceed;
ALTER TABLE public.planner_payables
  ADD CONSTRAINT chk_payables_paid_not_exceed CHECK (paid_amount >= 0 AND paid_amount <= amount) NOT VALID;

ALTER TABLE public.planner_receivables DROP CONSTRAINT IF EXISTS chk_receivables_amount_pos;
ALTER TABLE public.planner_receivables
  ADD CONSTRAINT chk_receivables_amount_pos CHECK (amount > 0) NOT VALID;

ALTER TABLE public.planner_receivables DROP CONSTRAINT IF EXISTS chk_receivables_paid_not_exceed;
ALTER TABLE public.planner_receivables
  ADD CONSTRAINT chk_receivables_paid_not_exceed CHECK (paid_amount >= 0 AND paid_amount <= amount) NOT VALID;

-- 5. Enforce derived status strictly from payments & due_date (cannot arbitrarily flip status)
CREATE OR REPLACE FUNCTION public.planner_sync_debt_derived_status()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.status = 'cancelled' THEN
    RETURN NEW;
  END IF;
  IF COALESCE(NEW.paid_amount, 0) >= NEW.amount THEN
    NEW.status := 'paid';
  ELSIF COALESCE(NEW.paid_amount, 0) > 0 THEN
    NEW.status := 'partial';
  ELSIF NEW.due_date IS NOT NULL AND NEW.due_date < CURRENT_DATE THEN
    NEW.status := 'overdue';
  ELSE
    NEW.status := 'open';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_planner_payables_status ON public.planner_payables;
CREATE TRIGGER trg_planner_payables_status
  BEFORE INSERT OR UPDATE ON public.planner_payables
  FOR EACH ROW EXECUTE FUNCTION public.planner_sync_debt_derived_status();

DROP TRIGGER IF EXISTS trg_planner_receivables_status ON public.planner_receivables;
CREATE TRIGGER trg_planner_receivables_status
  BEFORE INSERT OR UPDATE ON public.planner_receivables
  FOR EACH ROW EXECUTE FUNCTION public.planner_sync_debt_derived_status();

-- 6. Grouped-by-subject summary & aging view
CREATE OR REPLACE VIEW public.v_party_debt_summary
WITH (security_invoker = true) AS
WITH items AS (
  SELECT
    p.org_id,
    p.party_id,
    pt.display_name AS party_name,
    pt.kind AS party_kind,
    pt.needs_review AS party_needs_review,
    'hutang'::text AS debt_type,
    ROUND(p.amount)::bigint AS principal,
    ROUND(p.paid_amount)::bigint AS paid,
    GREATEST(ROUND(p.amount - p.paid_amount), 0)::bigint AS remaining,
    p.due_date,
    p.status
  FROM public.planner_payables p
  JOIN public.planner_parties pt ON pt.id = p.party_id
  WHERE p.status <> 'cancelled'
  UNION ALL
  SELECT
    r.org_id,
    r.party_id,
    pt.display_name AS party_name,
    pt.kind AS party_kind,
    pt.needs_review AS party_needs_review,
    'piutang'::text AS debt_type,
    ROUND(r.amount)::bigint AS principal,
    ROUND(r.paid_amount)::bigint AS paid,
    GREATEST(ROUND(r.amount - r.paid_amount), 0)::bigint AS remaining,
    r.due_date,
    r.status
  FROM public.planner_receivables r
  JOIN public.planner_parties pt ON pt.id = r.party_id
  WHERE r.status <> 'cancelled'
)
SELECT
  org_id,
  party_id,
  party_name,
  party_kind,
  bool_or(party_needs_review) AS party_needs_review,
  debt_type,
  COUNT(*)::bigint AS item_count,
  COALESCE(SUM(principal), 0)::bigint AS total_principal,
  COALESCE(SUM(paid), 0)::bigint AS total_paid,
  COALESCE(SUM(remaining), 0)::bigint AS remaining,
  MIN(due_date) FILTER (WHERE remaining > 0) AS earliest_due_date,
  CASE
    WHEN COALESCE(SUM(remaining), 0) = 0 THEN 'paid'
    WHEN bool_or(due_date IS NOT NULL AND due_date < CURRENT_DATE AND remaining > 0) THEN 'overdue'
    WHEN COALESCE(SUM(paid), 0) > 0 THEN 'partial'
    ELSE 'open'
  END AS derived_status,
  COALESCE(SUM(remaining) FILTER (WHERE due_date IS NULL OR due_date >= CURRENT_DATE), 0)::bigint AS bucket_current,
  COALESCE(SUM(remaining) FILTER (WHERE due_date < CURRENT_DATE AND (CURRENT_DATE - due_date) BETWEEN 1 AND 30), 0)::bigint AS bucket_1_30,
  COALESCE(SUM(remaining) FILTER (WHERE due_date < CURRENT_DATE AND (CURRENT_DATE - due_date) BETWEEN 31 AND 60), 0)::bigint AS bucket_31_60,
  COALESCE(SUM(remaining) FILTER (WHERE due_date < CURRENT_DATE AND (CURRENT_DATE - due_date) BETWEEN 61 AND 90), 0)::bigint AS bucket_61_90,
  COALESCE(SUM(remaining) FILTER (WHERE due_date < CURRENT_DATE AND (CURRENT_DATE - due_date) > 90), 0)::bigint AS bucket_over_90
FROM items
GROUP BY org_id, party_id, party_name, party_kind, debt_type;

REVOKE ALL ON public.v_party_debt_summary FROM PUBLIC, anon;
GRANT SELECT ON public.v_party_debt_summary TO authenticated;
REVOKE ALL ON FUNCTION public.planner_upsert_party(uuid, text, text, text, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planner_upsert_party(uuid, text, text, text, uuid, boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.planner_backfill_counterparties(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planner_backfill_counterparties(uuid) TO authenticated;

COMMIT;
