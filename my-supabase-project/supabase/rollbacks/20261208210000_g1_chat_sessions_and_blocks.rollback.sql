-- Rollback Fase G1
DROP INDEX IF EXISTS public.idx_planner_chat_messages_session_created;
DROP INDEX IF EXISTS public.idx_planner_chat_sessions_user_active;

ALTER TABLE public.planner_agent_chat_messages
  DROP CONSTRAINT IF EXISTS planner_agent_chat_messages_feedback_check,
  DROP CONSTRAINT IF EXISTS planner_agent_chat_messages_status_check,
  DROP COLUMN IF EXISTS feedback,
  DROP COLUMN IF EXISTS error_message,
  DROP COLUMN IF EXISTS status,
  DROP COLUMN IF EXISTS refs,
  DROP COLUMN IF EXISTS blocks;

ALTER TABLE public.planner_agent_chat_sessions
  DROP COLUMN IF EXISTS initial_context,
  DROP COLUMN IF EXISTS deleted_at,
  DROP COLUMN IF EXISTS archived_at,
  DROP COLUMN IF EXISTS auto_title;
