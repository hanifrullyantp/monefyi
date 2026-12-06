-- Manual Rollback for 20261206231000_b2_agent_model_config_and_chat_tables.sql
-- Hanya jalankan manual oleh pemilik jika fase B2 dibatalkan.
DROP TABLE IF EXISTS public.planner_agent_eval_runs;
DROP TABLE IF EXISTS public.planner_agent_test_snapshots;
DROP TABLE IF EXISTS public.planner_agent_chat_messages;
DROP TABLE IF EXISTS public.planner_agent_model_configs;
