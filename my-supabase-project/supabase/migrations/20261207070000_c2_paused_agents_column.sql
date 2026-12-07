-- Fase C1/C2: Persist per-agent pause list on planner_agent_settings
ALTER TABLE public.planner_agent_settings
  ADD COLUMN IF NOT EXISTS paused_agents text[] NOT NULL DEFAULT '{}'::text[];

COMMENT ON COLUMN public.planner_agent_settings.paused_agents IS
  'Daftar id agen (manager, project, finance, hr, purchasing, cs) yang dijeda pemilik/admin secara persisten.';
