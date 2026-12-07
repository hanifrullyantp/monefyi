-- Rollback untuk migrasi lokal UX Data Cleanup Snapshots (20261207180000)
DROP TABLE IF EXISTS public.planner_data_cleanup_items;
DROP TABLE IF EXISTS public.planner_data_cleanup_runs;
