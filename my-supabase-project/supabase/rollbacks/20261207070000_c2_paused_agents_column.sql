-- Manual rollback only (do NOT run automatically):
ALTER TABLE public.planner_agent_settings
  DROP COLUMN IF EXISTS paused_agents;
