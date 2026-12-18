-- Memori pelajaran AI: koreksi pengguna yang harus dipatuhi agen agar tidak mengulangi kesalahan.
CREATE TABLE IF NOT EXISTS public.planner_ai_lessons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  kind text NOT NULL DEFAULT 'koreksi' CHECK (kind IN ('koreksi', 'preferensi', 'glosarium')),
  topic text NULL CHECK (char_length(topic) <= 120),
  rule text NOT NULL CHECK (char_length(rule) <= 320),
  wrong_example text NULL CHECK (char_length(wrong_example) <= 320),
  source text NOT NULL DEFAULT 'koreksi_chat' CHECK (source IN ('koreksi_chat', 'feedback_turun', 'ajarkan_eksplisit')),
  weight integer NOT NULL DEFAULT 1 CHECK (weight >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, rule)
);

CREATE INDEX IF NOT EXISTS planner_ai_lessons_org_updated_idx
  ON public.planner_ai_lessons (org_id, updated_at DESC);

ALTER TABLE public.planner_ai_lessons ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.planner_ai_lessons FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.planner_ai_lessons TO authenticated;
GRANT ALL ON TABLE public.planner_ai_lessons TO service_role;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'planner_ai_lessons' AND policyname = 'planner_ai_lessons_select'
  ) THEN
    CREATE POLICY planner_ai_lessons_select
      ON public.planner_ai_lessons
      FOR SELECT
      TO authenticated
      USING (public.is_org_member(org_id, 'worker') OR public.is_super_admin());
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'planner_ai_lessons' AND policyname = 'planner_ai_lessons_insert'
  ) THEN
    CREATE POLICY planner_ai_lessons_insert
      ON public.planner_ai_lessons
      FOR INSERT
      TO authenticated
      WITH CHECK (public.is_org_member(org_id, 'worker') AND user_id = (select auth.uid()));
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'planner_ai_lessons' AND policyname = 'planner_ai_lessons_update'
  ) THEN
    CREATE POLICY planner_ai_lessons_update
      ON public.planner_ai_lessons
      FOR UPDATE
      TO authenticated
      USING (public.is_org_member(org_id, 'worker'))
      WITH CHECK (public.is_org_member(org_id, 'worker'));
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'planner_ai_lessons' AND policyname = 'planner_ai_lessons_delete'
  ) THEN
    CREATE POLICY planner_ai_lessons_delete
      ON public.planner_ai_lessons
      FOR DELETE
      TO authenticated
      USING (public.is_org_member(org_id, 'worker') OR user_id = (select auth.uid()));
  END IF;
END $$;
