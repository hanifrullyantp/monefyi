-- Fase A8 (08f): Domain Agen CS Internal & Klien Baca-Saja
-- Mencakup Token Portal Klien Baca-Saja (`planner_client_portal_tokens`),
-- Tiket Komplain & Lead Estimator (`planner_cs_tickets`), serta
-- Antrean Draft Pesan Keluar Klien (`planner_cs_outbound_drafts`).
-- Bersifat strictly additive.

CREATE TABLE IF NOT EXISTS public.planner_client_portal_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.planner_projects(id) ON DELETE CASCADE,
  client_name text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  allowed_sections jsonb NOT NULL DEFAULT '["progress","milestones","photos"]'::jsonb CHECK (
    jsonb_typeof(allowed_sections) = 'array'
  ),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_planner_client_portal_tokens_org_proj
  ON public.planner_client_portal_tokens (org_id, project_id, expires_at DESC);

ALTER TABLE public.planner_client_portal_tokens ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.planner_client_portal_tokens TO authenticated;

CREATE TABLE IF NOT EXISTS public.planner_cs_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  project_id uuid REFERENCES public.planner_projects(id) ON DELETE SET NULL,
  estimation_id uuid REFERENCES public.planner_estimations(id) ON DELETE SET NULL,
  ticket_number text NOT NULL,
  channel text NOT NULL CHECK (
    channel IN ('portal_web', 'email', 'in_app', 'telegram', 'whatsapp_official')
  ),
  category text NOT NULL CHECK (
    category IN ('complaint', 'status_inquiry', 'lead_estimator', 'revision_request', 'billing_question')
  ),
  priority text NOT NULL DEFAULT 'medium' CHECK (
    priority IN ('low', 'medium', 'high', 'urgent')
  ),
  status text NOT NULL DEFAULT 'open' CHECK (
    status IN ('open', 'in_progress', 'awaiting_owner_approval', 'resolved', 'closed')
  ),
  client_name text,
  subject text NOT NULL,
  description text,
  evidence_refs jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (
    jsonb_typeof(evidence_refs) = 'array'
  ),
  idempotency_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  UNIQUE (org_id, ticket_number)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_planner_cs_tickets_org_idempotency
  ON public.planner_cs_tickets (org_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_planner_cs_tickets_org_status_prio
  ON public.planner_cs_tickets (org_id, status, priority, created_at DESC);

ALTER TABLE public.planner_cs_tickets ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.planner_cs_tickets TO authenticated;

CREATE TABLE IF NOT EXISTS public.planner_cs_outbound_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  ticket_id uuid REFERENCES public.planner_cs_tickets(id) ON DELETE SET NULL,
  project_id uuid REFERENCES public.planner_projects(id) ON DELETE SET NULL,
  estimation_id uuid REFERENCES public.planner_estimations(id) ON DELETE SET NULL,
  channel text NOT NULL CHECK (
    channel IN ('portal_web', 'email', 'in_app', 'telegram', 'whatsapp_official')
  ),
  recipient_label text NOT NULL,
  draft_kind text NOT NULL CHECK (
    draft_kind IN (
      'status_update',
      'complaint_reply',
      'lead_followup',
      'kirim_harga_klien',
      'kirim_penawaran_klien'
    )
  ),
  body_text text NOT NULL,
  contains_price_or_quote boolean NOT NULL DEFAULT false,
  action_status text NOT NULL DEFAULT 'draft' CHECK (
    action_status IN ('draft', 'approved', 'rejected', 'sent')
  ),
  evidence_refs jsonb NOT NULL CHECK (
    jsonb_typeof(evidence_refs) = 'array' AND jsonb_array_length(evidence_refs) >= 1
  ),
  approved_by uuid,
  approved_at timestamptz,
  sent_at timestamptz,
  idempotency_key text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_planner_cs_outbound_drafts_org_idempotency
  ON public.planner_cs_outbound_drafts (org_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_planner_cs_outbound_drafts_org_status
  ON public.planner_cs_outbound_drafts (org_id, action_status, created_at DESC);

ALTER TABLE public.planner_cs_outbound_drafts ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.planner_cs_outbound_drafts TO authenticated;

DO $$
BEGIN
  -- 1. planner_client_portal_tokens policies
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_client_portal_tokens' AND policyname = 'planner_portal_tokens_select'
  ) THEN
    CREATE POLICY planner_portal_tokens_select ON public.planner_client_portal_tokens
      FOR SELECT USING (public.is_org_member(org_id, 'worker'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_client_portal_tokens' AND policyname = 'planner_portal_tokens_insert'
  ) THEN
    CREATE POLICY planner_portal_tokens_insert ON public.planner_client_portal_tokens
      FOR INSERT WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_client_portal_tokens' AND policyname = 'planner_portal_tokens_update'
  ) THEN
    CREATE POLICY planner_portal_tokens_update ON public.planner_client_portal_tokens
      FOR UPDATE USING (public.is_org_member(org_id, 'manager')) WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;

  -- 2. planner_cs_tickets policies
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_cs_tickets' AND policyname = 'planner_cs_tickets_select'
  ) THEN
    CREATE POLICY planner_cs_tickets_select ON public.planner_cs_tickets
      FOR SELECT USING (public.is_org_member(org_id, 'worker'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_cs_tickets' AND policyname = 'planner_cs_tickets_insert'
  ) THEN
    CREATE POLICY planner_cs_tickets_insert ON public.planner_cs_tickets
      FOR INSERT WITH CHECK (public.is_org_member(org_id, 'worker'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_cs_tickets' AND policyname = 'planner_cs_tickets_update'
  ) THEN
    CREATE POLICY planner_cs_tickets_update ON public.planner_cs_tickets
      FOR UPDATE USING (public.is_org_member(org_id, 'manager')) WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;

  -- 3. planner_cs_outbound_drafts policies
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_cs_outbound_drafts' AND policyname = 'planner_cs_outbound_drafts_select'
  ) THEN
    CREATE POLICY planner_cs_outbound_drafts_select ON public.planner_cs_outbound_drafts
      FOR SELECT USING (public.is_org_member(org_id, 'worker'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_cs_outbound_drafts' AND policyname = 'planner_cs_outbound_drafts_insert'
  ) THEN
    CREATE POLICY planner_cs_outbound_drafts_insert ON public.planner_cs_outbound_drafts
      FOR INSERT WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_cs_outbound_drafts' AND policyname = 'planner_cs_outbound_drafts_update'
  ) THEN
    CREATE POLICY planner_cs_outbound_drafts_update ON public.planner_cs_outbound_drafts
      FOR UPDATE USING (public.is_org_member(org_id, 'manager')) WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;
END;
$$;
