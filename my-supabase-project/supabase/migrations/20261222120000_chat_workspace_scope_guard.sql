-- Guard lingkup organisasi untuk tabel chat workspace.
-- Upsert lokal -> DB memakai `id` sebagai conflict target. Tanpa guard, anggota
-- dua organisasi dapat memindahkan baris antar-org lewat payload upsert yang
-- memalsukan org_id/user_id. Trigger ini menolak perubahan org_id/user_id pada
-- UPDATE sehingga upsert tidak pernah bisa menimpa baris milik org lain.
-- Idempoten, additive, tidak mengubah RLS policy yang sudah ada.

CREATE OR REPLACE FUNCTION public.planner_guard_chat_scope()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.org_id IS DISTINCT FROM OLD.org_id THEN
    RAISE EXCEPTION 'chat_scope_tidak_boleh_diubah' USING ERRCODE = '42501';
  END IF;
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'chat_scope_tidak_boleh_diubah' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.planner_guard_chat_scope() FROM PUBLIC, anon;

DO $$
BEGIN
  IF to_regclass('public.planner_agent_chat_sessions') IS NOT NULL THEN
    EXECUTE 'DROP TRIGGER IF EXISTS trg_planner_agent_chat_sessions_scope_guard ON public.planner_agent_chat_sessions';
    EXECUTE 'CREATE TRIGGER trg_planner_agent_chat_sessions_scope_guard
      BEFORE UPDATE ON public.planner_agent_chat_sessions
      FOR EACH ROW EXECUTE FUNCTION public.planner_guard_chat_scope()';
  END IF;

  IF to_regclass('public.planner_agent_chat_messages') IS NOT NULL THEN
    EXECUTE 'DROP TRIGGER IF EXISTS trg_planner_agent_chat_messages_scope_guard ON public.planner_agent_chat_messages';
    EXECUTE 'CREATE TRIGGER trg_planner_agent_chat_messages_scope_guard
      BEFORE UPDATE ON public.planner_agent_chat_messages
      FOR EACH ROW EXECUTE FUNCTION public.planner_guard_chat_scope()';
  END IF;
END $$;
