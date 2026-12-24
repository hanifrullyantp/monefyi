-- Track D: Super Admin Developer Command Center persistence.
-- Additive and idempotent. Do not deploy without the owner's release gate.

CREATE TABLE IF NOT EXISTS public.admin_dev_kanban_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  card_code text NOT NULL UNIQUE,
  feature_node_id text NOT NULL,
  module_code text NOT NULL,
  layer text NOT NULL CHECK (layer IN ('frontend', 'backend', 'database', 'system', 'ai', 'product')),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  acceptance_criteria jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(acceptance_criteria) = 'array'),
  target_paths jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(target_paths) = 'array'),
  doc_paths jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(doc_paths) = 'array'),
  column_status text NOT NULL DEFAULT 'mvp_target' CHECK (column_status IN (
    'mvp_target', 'planned', 'in_progress', 'needs_audit', 'human_gate', 'done_live'
  )),
  assigned_team text NOT NULL DEFAULT 'unassigned' CHECK (assigned_team IN (
    'team_1', 'team_2', 'ai_agent', 'owner', 'unassigned'
  )),
  assignee_name text,
  priority text NOT NULL DEFAULT 'P2_POLISH' CHECK (priority IN (
    'P0_BLOCKER', 'P1_MVP', 'P2_POLISH', 'P3_LATER'
  )),
  honest_score_before integer CHECK (honest_score_before IS NULL OR honest_score_before BETWEEN 0 AND 100),
  target_score_after integer CHECK (target_score_after IS NULL OR target_score_after BETWEEN 0 AND 100),
  agent_execution_prompt text NOT NULL DEFAULT '',
  last_agent_summary text,
  last_commit_sha text,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_dev_agent_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_team text NOT NULL CHECK (actor_team IN ('team_1', 'team_2', 'ai_agent', 'owner', 'unassigned')),
  agent_name text NOT NULL,
  commit_sha text,
  branch_name text,
  touched_nodes jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(touched_nodes) = 'array'),
  gate_results jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(gate_results) = 'object'),
  honest_findings text NOT NULL,
  next_targets jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(next_targets) = 'array'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_dev_kanban_cards_status_order
  ON public.admin_dev_kanban_cards (column_status, sort_order, priority);
CREATE INDEX IF NOT EXISTS idx_admin_dev_kanban_cards_module
  ON public.admin_dev_kanban_cards (module_code, priority);
CREATE INDEX IF NOT EXISTS idx_admin_dev_agent_reports_created
  ON public.admin_dev_agent_reports (created_at DESC);

ALTER TABLE public.admin_dev_kanban_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_dev_agent_reports ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.admin_dev_kanban_cards FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.admin_dev_agent_reports FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.admin_dev_kanban_cards TO service_role;
GRANT ALL ON TABLE public.admin_dev_agent_reports TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.admin_dev_kanban_cards TO authenticated;
GRANT SELECT, INSERT ON TABLE public.admin_dev_agent_reports TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'admin_dev_kanban_cards'
      AND policyname = 'admin_dev_kanban_cards_super_admin'
  ) THEN
    CREATE POLICY admin_dev_kanban_cards_super_admin
      ON public.admin_dev_kanban_cards
      FOR ALL TO authenticated
      USING ((SELECT public.is_super_admin()))
      WITH CHECK ((SELECT public.is_super_admin()));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'admin_dev_kanban_cards'
      AND policyname = 'admin_dev_kanban_cards_service_role'
  ) THEN
    CREATE POLICY admin_dev_kanban_cards_service_role
      ON public.admin_dev_kanban_cards
      FOR ALL TO service_role
      USING (true)
      WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'admin_dev_agent_reports'
      AND policyname = 'admin_dev_agent_reports_super_admin'
  ) THEN
    CREATE POLICY admin_dev_agent_reports_super_admin
      ON public.admin_dev_agent_reports
      FOR ALL TO authenticated
      USING ((SELECT public.is_super_admin()))
      WITH CHECK ((SELECT public.is_super_admin()));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'admin_dev_agent_reports'
      AND policyname = 'admin_dev_agent_reports_service_role'
  ) THEN
    CREATE POLICY admin_dev_agent_reports_service_role
      ON public.admin_dev_agent_reports
      FOR ALL TO service_role
      USING (true)
      WITH CHECK (true);
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.admin_dev_cards_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_dev_cards_set_updated_at() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_admin_dev_kanban_cards_updated_at ON public.admin_dev_kanban_cards;
CREATE TRIGGER trg_admin_dev_kanban_cards_updated_at
  BEFORE UPDATE ON public.admin_dev_kanban_cards
  FOR EACH ROW EXECUTE FUNCTION public.admin_dev_cards_set_updated_at();

CREATE OR REPLACE FUNCTION public.admin_dev_agent_reports_append_only_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'admin_dev_agent_reports_append_only'
    USING ERRCODE = '55000',
          HINT = 'Developer agent reports are append-only.';
END;
$$;

REVOKE ALL ON FUNCTION public.admin_dev_agent_reports_append_only_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_admin_dev_agent_reports_append_only ON public.admin_dev_agent_reports;
CREATE TRIGGER trg_admin_dev_agent_reports_append_only
  BEFORE UPDATE OR DELETE ON public.admin_dev_agent_reports
  FOR EACH ROW EXECUTE FUNCTION public.admin_dev_agent_reports_append_only_guard();
