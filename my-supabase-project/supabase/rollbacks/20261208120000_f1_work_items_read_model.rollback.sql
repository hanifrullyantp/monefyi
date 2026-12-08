-- Rollback Fase F1: hapus view planner_v_agent_work_items dan indeks tambahan (data tabel dasar tetap utuh)
DROP VIEW IF EXISTS public.planner_v_agent_work_items;
DROP INDEX IF EXISTS public.idx_planner_agent_inbox_org_status_created;
DROP INDEX IF EXISTS public.idx_planner_agent_tasks_org_agent_status;
