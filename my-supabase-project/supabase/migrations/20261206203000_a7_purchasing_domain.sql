-- Fase A7 (08e): Domain Purchasing Terstruktur Ber-RLS per Org
-- Mencakup PR, Penawaran Vendor (Quote), PO, Penerimaan Barang (GRN), Retur,
-- dan View Variansi RAP vs Realisasi Purchasing (`planner_v_purchasing_rap_variance`).
-- Bersifat strictly additive.

CREATE TABLE IF NOT EXISTS public.planner_purchase_requisitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.planner_projects(id) ON DELETE CASCADE,
  rap_item_id uuid REFERENCES public.planner_rap_items(id) ON DELETE SET NULL,
  inventory_item_id uuid REFERENCES public.planner_inventory_items(id) ON DELETE SET NULL,
  pr_number text NOT NULL,
  item_name text NOT NULL,
  unit text NOT NULL,
  requested_qty numeric NOT NULL CHECK (requested_qty > 0),
  rap_unit_price numeric CHECK (rap_unit_price IS NULL OR rap_unit_price >= 0),
  estimated_total numeric NOT NULL DEFAULT 0 CHECK (estimated_total >= 0),
  needed_by date,
  status text NOT NULL DEFAULT 'draft' CHECK (
    status IN ('draft', 'submitted', 'approved', 'ordered', 'rejected', 'cancelled')
  ),
  requested_by uuid,
  approved_by uuid,
  notes text,
  idempotency_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, pr_number)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_planner_pr_org_idempotency
  ON public.planner_purchase_requisitions (org_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_planner_pr_org_project_status
  ON public.planner_purchase_requisitions (org_id, project_id, status, created_at DESC);

ALTER TABLE public.planner_purchase_requisitions ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.planner_purchase_requisitions TO authenticated;

CREATE TABLE IF NOT EXISTS public.planner_vendor_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  pr_id uuid NOT NULL REFERENCES public.planner_purchase_requisitions(id) ON DELETE CASCADE,
  vendor_party_id uuid REFERENCES public.planner_parties(id) ON DELETE SET NULL,
  vendor_name text NOT NULL,
  unit_price numeric NOT NULL CHECK (unit_price > 0),
  quoted_qty numeric NOT NULL CHECK (quoted_qty > 0),
  total_price numeric NOT NULL CHECK (total_price >= 0),
  lead_time_days integer CHECK (lead_time_days IS NULL OR lead_time_days >= 0),
  payment_terms text,
  valid_until date,
  is_selected boolean NOT NULL DEFAULT false,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_planner_vendor_quotes_org_pr
  ON public.planner_vendor_quotes (org_id, pr_id, created_at DESC);

ALTER TABLE public.planner_vendor_quotes ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.planner_vendor_quotes TO authenticated;

CREATE TABLE IF NOT EXISTS public.planner_purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.planner_projects(id) ON DELETE CASCADE,
  pr_id uuid REFERENCES public.planner_purchase_requisitions(id) ON DELETE SET NULL,
  quote_id uuid REFERENCES public.planner_vendor_quotes(id) ON DELETE SET NULL,
  rap_item_id uuid REFERENCES public.planner_rap_items(id) ON DELETE SET NULL,
  vendor_party_id uuid REFERENCES public.planner_parties(id) ON DELETE SET NULL,
  vendor_name text NOT NULL,
  po_number text NOT NULL,
  item_name text NOT NULL,
  unit text NOT NULL,
  ordered_qty numeric NOT NULL CHECK (ordered_qty > 0),
  unit_price numeric NOT NULL CHECK (unit_price > 0),
  total_amount numeric NOT NULL CHECK (total_amount >= 0),
  rap_budget_amount numeric CHECK (rap_budget_amount IS NULL OR rap_budget_amount >= 0),
  rap_variance_amount numeric,
  status text NOT NULL DEFAULT 'draft' CHECK (
    status IN ('draft', 'approved', 'sent', 'partially_received', 'received', 'cancelled')
  ),
  payable_id uuid REFERENCES public.planner_payables(id) ON DELETE SET NULL,
  idempotency_key text,
  approved_by uuid,
  approved_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, po_number)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_planner_po_org_idempotency
  ON public.planner_purchase_orders (org_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_planner_po_org_project_status
  ON public.planner_purchase_orders (org_id, project_id, status, created_at DESC);

ALTER TABLE public.planner_purchase_orders ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.planner_purchase_orders TO authenticated;

CREATE TABLE IF NOT EXISTS public.planner_purchase_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  po_id uuid NOT NULL REFERENCES public.planner_purchase_orders(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.planner_projects(id) ON DELETE CASCADE,
  inventory_item_id uuid REFERENCES public.planner_inventory_items(id) ON DELETE SET NULL,
  receipt_number text NOT NULL,
  received_qty numeric NOT NULL CHECK (received_qty > 0),
  accepted_qty numeric NOT NULL CHECK (accepted_qty >= 0),
  rejected_qty numeric NOT NULL DEFAULT 0 CHECK (rejected_qty >= 0),
  CHECK (accepted_qty + rejected_qty <= received_qty),
  received_at timestamptz NOT NULL DEFAULT now(),
  received_by uuid,
  delivery_note_ref text,
  photo_path text,
  payable_id uuid REFERENCES public.planner_payables(id) ON DELETE SET NULL,
  cost_realization_id uuid REFERENCES public.planner_cost_realizations(id) ON DELETE SET NULL,
  notes text,
  idempotency_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, receipt_number)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_planner_receipts_org_idempotency
  ON public.planner_purchase_receipts (org_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_planner_receipts_org_po
  ON public.planner_purchase_receipts (org_id, po_id, received_at DESC);

ALTER TABLE public.planner_purchase_receipts ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.planner_purchase_receipts TO authenticated;

CREATE TABLE IF NOT EXISTS public.planner_purchase_returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  po_id uuid NOT NULL REFERENCES public.planner_purchase_orders(id) ON DELETE CASCADE,
  receipt_id uuid REFERENCES public.planner_purchase_receipts(id) ON DELETE SET NULL,
  return_number text NOT NULL,
  returned_qty numeric NOT NULL CHECK (returned_qty > 0),
  unit_price numeric NOT NULL CHECK (unit_price >= 0),
  credit_amount numeric NOT NULL CHECK (credit_amount >= 0),
  reason text,
  status text NOT NULL DEFAULT 'draft' CHECK (
    status IN ('draft', 'approved', 'shipped', 'credited', 'cancelled')
  ),
  created_by uuid,
  approved_by uuid,
  idempotency_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, return_number)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_planner_returns_org_idempotency
  ON public.planner_purchase_returns (org_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_planner_returns_org_po
  ON public.planner_purchase_returns (org_id, po_id, created_at DESC);

ALTER TABLE public.planner_purchase_returns ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.planner_purchase_returns TO authenticated;

DO $$
BEGIN
  -- 1. planner_purchase_requisitions policies
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_purchase_requisitions' AND policyname = 'planner_pr_select'
  ) THEN
    CREATE POLICY planner_pr_select ON public.planner_purchase_requisitions
      FOR SELECT USING (public.is_org_member(org_id, 'worker'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_purchase_requisitions' AND policyname = 'planner_pr_insert'
  ) THEN
    CREATE POLICY planner_pr_insert ON public.planner_purchase_requisitions
      FOR INSERT WITH CHECK (public.is_org_member(org_id, 'worker'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_purchase_requisitions' AND policyname = 'planner_pr_update'
  ) THEN
    CREATE POLICY planner_pr_update ON public.planner_purchase_requisitions
      FOR UPDATE USING (public.is_org_member(org_id, 'manager')) WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;

  -- 2. planner_vendor_quotes policies
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_vendor_quotes' AND policyname = 'planner_vendor_quotes_select'
  ) THEN
    CREATE POLICY planner_vendor_quotes_select ON public.planner_vendor_quotes
      FOR SELECT USING (public.is_org_member(org_id, 'worker'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_vendor_quotes' AND policyname = 'planner_vendor_quotes_insert'
  ) THEN
    CREATE POLICY planner_vendor_quotes_insert ON public.planner_vendor_quotes
      FOR INSERT WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_vendor_quotes' AND policyname = 'planner_vendor_quotes_update'
  ) THEN
    CREATE POLICY planner_vendor_quotes_update ON public.planner_vendor_quotes
      FOR UPDATE USING (public.is_org_member(org_id, 'manager')) WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;

  -- 3. planner_purchase_orders policies
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_purchase_orders' AND policyname = 'planner_po_select'
  ) THEN
    CREATE POLICY planner_po_select ON public.planner_purchase_orders
      FOR SELECT USING (public.is_org_member(org_id, 'worker'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_purchase_orders' AND policyname = 'planner_po_insert'
  ) THEN
    CREATE POLICY planner_po_insert ON public.planner_purchase_orders
      FOR INSERT WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_purchase_orders' AND policyname = 'planner_po_update'
  ) THEN
    CREATE POLICY planner_po_update ON public.planner_purchase_orders
      FOR UPDATE USING (public.is_org_member(org_id, 'manager')) WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;

  -- 4. planner_purchase_receipts policies
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_purchase_receipts' AND policyname = 'planner_receipts_select'
  ) THEN
    CREATE POLICY planner_receipts_select ON public.planner_purchase_receipts
      FOR SELECT USING (public.is_org_member(org_id, 'worker'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_purchase_receipts' AND policyname = 'planner_receipts_insert'
  ) THEN
    CREATE POLICY planner_receipts_insert ON public.planner_purchase_receipts
      FOR INSERT WITH CHECK (public.is_org_member(org_id, 'worker'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_purchase_receipts' AND policyname = 'planner_receipts_update'
  ) THEN
    CREATE POLICY planner_receipts_update ON public.planner_purchase_receipts
      FOR UPDATE USING (public.is_org_member(org_id, 'manager')) WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;

  -- 5. planner_purchase_returns policies
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_purchase_returns' AND policyname = 'planner_returns_select'
  ) THEN
    CREATE POLICY planner_returns_select ON public.planner_purchase_returns
      FOR SELECT USING (public.is_org_member(org_id, 'worker'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_purchase_returns' AND policyname = 'planner_returns_insert'
  ) THEN
    CREATE POLICY planner_returns_insert ON public.planner_purchase_returns
      FOR INSERT WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_purchase_returns' AND policyname = 'planner_returns_update'
  ) THEN
    CREATE POLICY planner_returns_update ON public.planner_purchase_returns
      FOR UPDATE USING (public.is_org_member(org_id, 'manager')) WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;
END;
$$;

CREATE OR REPLACE VIEW public.planner_v_purchasing_rap_variance
WITH (security_invoker = true)
AS
SELECT
  po.id AS po_id,
  po.org_id,
  po.project_id,
  po.pr_id,
  po.rap_item_id,
  po.vendor_party_id,
  po.vendor_name,
  po.po_number,
  po.item_name,
  po.status AS po_status,
  po.ordered_qty,
  po.unit_price,
  po.total_amount AS po_total_amount,
  COALESCE(po.rap_budget_amount, CASE WHEN rap.id IS NOT NULL THEN rap.quantity * rap.unit_price ELSE NULL END) AS rap_budget_amount,
  COALESCE(grn_agg.accepted_qty, 0) AS received_accepted_qty,
  COALESCE(grn_agg.rejected_qty, 0) AS rejected_qty,
  ROUND(COALESCE(grn_agg.accepted_qty, 0) * po.unit_price, 0) AS received_value,
  COALESCE(ret_agg.returned_qty, 0) AS returned_qty,
  COALESCE(ret_agg.returned_credit, 0) AS returned_credit,
  ROUND(COALESCE(grn_agg.accepted_qty, 0) * po.unit_price, 0) - COALESCE(ret_agg.returned_credit, 0) AS net_realized_value,
  CASE
    WHEN COALESCE(po.rap_budget_amount, CASE WHEN rap.id IS NOT NULL THEN rap.quantity * rap.unit_price ELSE NULL END) IS NULL
      THEN NULL
    ELSE (ROUND(COALESCE(grn_agg.accepted_qty, 0) * po.unit_price, 0) - COALESCE(ret_agg.returned_credit, 0))
      - COALESCE(po.rap_budget_amount, rap.quantity * rap.unit_price)
  END AS variance_vs_rap
FROM public.planner_purchase_orders po
LEFT JOIN public.planner_rap_items rap
  ON rap.id = po.rap_item_id
LEFT JOIN (
  SELECT
    org_id,
    po_id,
    SUM(accepted_qty) AS accepted_qty,
    SUM(rejected_qty) AS rejected_qty
  FROM public.planner_purchase_receipts
  GROUP BY org_id, po_id
) grn_agg
  ON grn_agg.org_id = po.org_id AND grn_agg.po_id = po.id
LEFT JOIN (
  SELECT
    org_id,
    po_id,
    SUM(returned_qty) AS returned_qty,
    SUM(credit_amount) AS returned_credit
  FROM public.planner_purchase_returns
  WHERE status IN ('approved', 'shipped', 'credited')
  GROUP BY org_id, po_id
) ret_agg
  ON ret_agg.org_id = po.org_id AND ret_agg.po_id = po.id;

GRANT SELECT ON public.planner_v_purchasing_rap_variance TO authenticated;
