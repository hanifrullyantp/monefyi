-- Migration for UX Data Cleanup Snapshots & Undo (Phase P2)
-- HARD INVARIANT: NO DELETE policies on cleanup snapshot tables.

CREATE TABLE IF NOT EXISTS public.planner_data_cleanup_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  actor_user_id uuid NOT NULL,
  mode text NOT NULL CHECK (mode IN ('dry_run', 'safe_auto', 'guided')),
  score_before integer NOT NULL CHECK (score_before BETWEEN 0 AND 100),
  score_after integer NOT NULL CHECK (score_after BETWEEN 0 AND 100),
  item_count integer NOT NULL DEFAULT 0 CHECK (item_count >= 0),
  status text NOT NULL DEFAULT 'applied' CHECK (status IN ('applied', 'undone')),
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  undone_at timestamptz NULL
);

CREATE TABLE IF NOT EXISTS public.planner_data_cleanup_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES public.planner_data_cleanup_runs(id) ON DELETE RESTRICT,
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  action_kind text NOT NULL,
  before_snapshot jsonb NOT NULL,
  after_snapshot jsonb NOT NULL,
  status text NOT NULL DEFAULT 'applied' CHECK (status IN ('applied', 'undone')),
  created_at timestamptz NOT NULL DEFAULT now(),
  undone_at timestamptz NULL
);

CREATE INDEX IF NOT EXISTS idx_planner_data_cleanup_runs_org_created
  ON public.planner_data_cleanup_runs(org_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_planner_data_cleanup_items_run
  ON public.planner_data_cleanup_items(run_id);

CREATE INDEX IF NOT EXISTS idx_planner_data_cleanup_items_org_id
  ON public.planner_data_cleanup_items(org_id);

ALTER TABLE public.planner_data_cleanup_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.planner_data_cleanup_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS planner_data_cleanup_runs_select ON public.planner_data_cleanup_runs;
CREATE POLICY planner_data_cleanup_runs_select
  ON public.planner_data_cleanup_runs
  FOR SELECT
  TO authenticated
  USING (public.is_org_member(org_id, 'manager'));

DROP POLICY IF EXISTS planner_data_cleanup_runs_insert ON public.planner_data_cleanup_runs;
CREATE POLICY planner_data_cleanup_runs_insert
  ON public.planner_data_cleanup_runs
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_org_member(org_id, 'manager'));

DROP POLICY IF EXISTS planner_data_cleanup_runs_update ON public.planner_data_cleanup_runs;
CREATE POLICY planner_data_cleanup_runs_update
  ON public.planner_data_cleanup_runs
  FOR UPDATE
  TO authenticated
  USING (public.is_org_member(org_id, 'manager'))
  WITH CHECK (public.is_org_member(org_id, 'manager'));

DROP POLICY IF EXISTS planner_data_cleanup_items_select ON public.planner_data_cleanup_items;
CREATE POLICY planner_data_cleanup_items_select
  ON public.planner_data_cleanup_items
  FOR SELECT
  TO authenticated
  USING (public.is_org_member(org_id, 'manager'));

DROP POLICY IF EXISTS planner_data_cleanup_items_insert ON public.planner_data_cleanup_items;
CREATE POLICY planner_data_cleanup_items_insert
  ON public.planner_data_cleanup_items
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_org_member(org_id, 'manager'));

DROP POLICY IF EXISTS planner_data_cleanup_items_update ON public.planner_data_cleanup_items;
CREATE POLICY planner_data_cleanup_items_update
  ON public.planner_data_cleanup_items
  FOR UPDATE
  TO authenticated
  USING (public.is_org_member(org_id, 'manager'))
  WITH CHECK (public.is_org_member(org_id, 'manager'));
