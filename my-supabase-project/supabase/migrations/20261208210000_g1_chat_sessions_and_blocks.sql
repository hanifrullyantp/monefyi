-- Fase G1 (Lokal / Preview): Perluasan aditif sesi & pesan chat terstruktur (tanpa duplikasi tabel, RLS ketat)
-- JANGAN dijalankan di produksi sebelum pemilik meninjau & menyetujui pratinjau lokal.

ALTER TABLE public.planner_agent_chat_sessions
  ADD COLUMN IF NOT EXISTS auto_title boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS initial_context jsonb NULL;

ALTER TABLE public.planner_agent_chat_messages
  ADD COLUMN IF NOT EXISTS blocks jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'done',
  ADD COLUMN IF NOT EXISTS error_message text NULL,
  ADD COLUMN IF NOT EXISTS feedback text NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'planner_agent_chat_messages_status_check'
  ) THEN
    ALTER TABLE public.planner_agent_chat_messages
      ADD CONSTRAINT planner_agent_chat_messages_status_check
      CHECK (status IN ('pending', 'streaming', 'done', 'error', 'cancelled'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'planner_agent_chat_messages_feedback_check'
  ) THEN
    ALTER TABLE public.planner_agent_chat_messages
      ADD CONSTRAINT planner_agent_chat_messages_feedback_check
      CHECK (feedback IS NULL OR feedback IN ('up', 'down'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_planner_chat_sessions_user_active
  ON public.planner_agent_chat_sessions (org_id, user_id, deleted_at, archived, pinned DESC, last_message_at DESC);

CREATE INDEX IF NOT EXISTS idx_planner_chat_messages_session_created
  ON public.planner_agent_chat_messages (session_id, created_at ASC);

-- Perketat RLS agar sesi & pesan selalu terikat anggota org + pemilik user sesi
DROP POLICY IF EXISTS planner_agent_chat_sessions_user_rls ON public.planner_agent_chat_sessions;
CREATE POLICY planner_agent_chat_sessions_user_rls
  ON public.planner_agent_chat_sessions
  FOR ALL
  TO authenticated
  USING (
    public.is_org_member(org_id, 'worker'::text)
    AND (user_id = auth.uid() OR public.is_org_member(org_id, 'owner'::text))
  )
  WITH CHECK (
    public.is_org_member(org_id, 'worker'::text)
    AND user_id = auth.uid()
  );

DROP POLICY IF EXISTS planner_agent_chat_messages_user_rls ON public.planner_agent_chat_messages;
CREATE POLICY planner_agent_chat_messages_user_rls
  ON public.planner_agent_chat_messages
  FOR ALL
  TO authenticated
  USING (
    public.is_org_member(org_id, 'worker'::text)
    AND (user_id = auth.uid() OR public.is_org_member(org_id, 'owner'::text))
  )
  WITH CHECK (
    public.is_org_member(org_id, 'worker'::text)
    AND user_id = auth.uid()
  );

REVOKE ALL ON public.planner_agent_chat_sessions FROM PUBLIC, anon;
REVOKE ALL ON public.planner_agent_chat_messages FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.planner_agent_chat_sessions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.planner_agent_chat_messages TO authenticated;
