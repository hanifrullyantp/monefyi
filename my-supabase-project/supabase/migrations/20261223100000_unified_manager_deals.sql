-- UM-06: tenant-scoped deal context and one-time Studio handoff.
-- Handoff secrets are opaque values held by the caller; only their SHA-256
-- digests are persisted. The Edge Function is the only handoff table client.

CREATE TABLE IF NOT EXISTS public.planner_deal_contexts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  estimation_id uuid NULL REFERENCES public.planner_estimations(id) ON DELETE CASCADE,
  session_id uuid NULL REFERENCES public.planner_agent_chat_sessions(id) ON DELETE SET NULL,
  envelope jsonb NOT NULL,
  design jsonb NULL,
  revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, estimation_id)
);

CREATE TABLE IF NOT EXISTS public.planner_studio_handoffs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  deal_id uuid NOT NULL REFERENCES public.planner_deal_contexts(id) ON DELETE CASCADE,
  code_hash text NOT NULL UNIQUE,
  target_origin text NOT NULL CHECK (target_origin IN (
    'https://3d.froyek.com',
    'https://3d.intero.id'
  )),
  expires_at timestamptz NOT NULL,
  used_at timestamptz NULL,
  session_hash text NULL UNIQUE,
  session_expires_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_planner_deal_contexts_org
  ON public.planner_deal_contexts(org_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_planner_studio_handoffs_expiry
  ON public.planner_studio_handoffs(expires_at)
  WHERE used_at IS NULL;

ALTER TABLE public.planner_deal_contexts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.planner_studio_handoffs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.planner_deal_contexts FROM PUBLIC, anon;
REVOKE ALL ON public.planner_studio_handoffs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.planner_deal_contexts TO authenticated;
GRANT ALL ON public.planner_deal_contexts TO service_role;
GRANT ALL ON public.planner_studio_handoffs TO service_role;

DROP POLICY IF EXISTS planner_deal_contexts_select ON public.planner_deal_contexts;
CREATE POLICY planner_deal_contexts_select ON public.planner_deal_contexts
  FOR SELECT TO authenticated
  USING (org_id IN (SELECT public.planner_auth_org_ids()));

DROP POLICY IF EXISTS planner_deal_contexts_insert ON public.planner_deal_contexts;
CREATE POLICY planner_deal_contexts_insert ON public.planner_deal_contexts
  FOR INSERT TO authenticated
  WITH CHECK (
    org_id IN (SELECT public.planner_auth_org_ids())
    AND (
      estimation_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.planner_estimations e
        WHERE e.id = estimation_id AND e.org_id = planner_deal_contexts.org_id
      )
    )
    AND (
      session_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.planner_agent_chat_sessions s
        WHERE s.id = session_id AND s.org_id = planner_deal_contexts.org_id
      )
    )
  );

DROP POLICY IF EXISTS planner_deal_contexts_update ON public.planner_deal_contexts;
CREATE POLICY planner_deal_contexts_update ON public.planner_deal_contexts
  FOR UPDATE TO authenticated
  USING (org_id IN (SELECT public.planner_auth_org_ids()))
  WITH CHECK (
    org_id IN (SELECT public.planner_auth_org_ids())
    AND (
      estimation_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.planner_estimations e
        WHERE e.id = estimation_id AND e.org_id = planner_deal_contexts.org_id
      )
    )
    AND (
      session_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.planner_agent_chat_sessions s
        WHERE s.id = session_id AND s.org_id = planner_deal_contexts.org_id
      )
    )
  );

CREATE OR REPLACE FUNCTION public.planner_guard_deal_org_scope()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.org_id IS DISTINCT FROM OLD.org_id THEN
    RAISE EXCEPTION 'deal_org_scope_tidak_boleh_diubah' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.planner_guard_deal_org_scope() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_planner_deal_contexts_org_scope ON public.planner_deal_contexts;
CREATE TRIGGER trg_planner_deal_contexts_org_scope
  BEFORE UPDATE ON public.planner_deal_contexts
  FOR EACH ROW EXECUTE FUNCTION public.planner_guard_deal_org_scope();
