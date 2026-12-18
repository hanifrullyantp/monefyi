-- Fase J6 & J4: Tabel aturan kamus fleksibel (ber-persetujuan pemilik/pengelola) & jejak batch catat realisasi chat ber-idempotensi.
-- Semua perubahan bersifat aditif, idempoten, ber-RLS ketat per organisasi, tanpa kata kunci penghapusan.

-- 1. Aturan kamus & klasifikasi fleksibel per organisasi (hanya aktif setelah disetujui)
CREATE TABLE IF NOT EXISTS public.planner_realization_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  rule_type text NOT NULL CHECK (rule_type IN ('category', 'unit', 'project_alias', 'party_alias')),
  pattern text NOT NULL CHECK (char_length(trim(pattern)) BETWEEN 2 AND 120),
  target_value text NOT NULL CHECK (char_length(trim(target_value)) BETWEEN 1 AND 120),
  approved_by uuid NOT NULL DEFAULT auth.uid(),
  approved_at timestamptz NOT NULL DEFAULT now(),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, rule_type, pattern)
);

CREATE INDEX IF NOT EXISTS idx_planner_realization_rules_org
  ON public.planner_realization_rules (org_id, is_active, rule_type);

ALTER TABLE public.planner_realization_rules ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.planner_realization_rules FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.planner_realization_rules TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.planner_realization_rules TO service_role;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'planner_realization_rules' AND policyname = 'planner_realization_rules_select'
  ) THEN
    CREATE POLICY planner_realization_rules_select
      ON public.planner_realization_rules
      FOR SELECT
      TO authenticated
      USING (public.is_org_member(org_id, 'worker'::text));
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'planner_realization_rules' AND policyname = 'planner_realization_rules_insert'
  ) THEN
    CREATE POLICY planner_realization_rules_insert
      ON public.planner_realization_rules
      FOR INSERT
      TO authenticated
      WITH CHECK (
        approved_by = (select auth.uid())
        AND public.is_org_member(org_id, 'manager'::text)
      );
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'planner_realization_rules' AND policyname = 'planner_realization_rules_update'
  ) THEN
    CREATE POLICY planner_realization_rules_update
      ON public.planner_realization_rules
      FOR UPDATE
      TO authenticated
      USING (public.is_org_member(org_id, 'manager'::text))
      WITH CHECK (
        approved_by = (select auth.uid())
        AND public.is_org_member(org_id, 'manager'::text)
      );
  END IF;
END $$;

-- 2. Jejak batch persetujuan catat realisasi via chat (anti kirim ganda & ringkasan Admin)
CREATE TABLE IF NOT EXISTS public.planner_realization_chat_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  idempotency_hash text NOT NULL CHECK (char_length(idempotency_hash) BETWEEN 4 AND 120),
  actor_id uuid NOT NULL DEFAULT auth.uid(),
  row_count integer NOT NULL DEFAULT 0 CHECK (row_count >= 0),
  total_rupiah bigint NOT NULL DEFAULT 0 CHECK (total_rupiah >= 0),
  rap_matched_count integer NOT NULL DEFAULT 0 CHECK (rap_matched_count >= 0),
  needs_check_count integer NOT NULL DEFAULT 0 CHECK (needs_check_count >= 0),
  undo_group_id text NULL,
  created_records_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_payable_ids_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'recorded', 'undone', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, idempotency_hash)
);

CREATE INDEX IF NOT EXISTS idx_planner_realization_batches_org_created
  ON public.planner_realization_chat_batches (org_id, created_at DESC);

ALTER TABLE public.planner_realization_chat_batches ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.planner_realization_chat_batches FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.planner_realization_chat_batches TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.planner_realization_chat_batches TO service_role;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'planner_realization_chat_batches' AND policyname = 'planner_realization_batches_select'
  ) THEN
    CREATE POLICY planner_realization_batches_select
      ON public.planner_realization_chat_batches
      FOR SELECT
      TO authenticated
      USING (
        public.is_org_member(org_id, 'manager'::text)
        OR (actor_id = (select auth.uid()) AND public.is_org_member(org_id, 'worker'::text))
      );
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'planner_realization_chat_batches' AND policyname = 'planner_realization_batches_insert'
  ) THEN
    CREATE POLICY planner_realization_batches_insert
      ON public.planner_realization_chat_batches
      FOR INSERT
      TO authenticated
      WITH CHECK (
        actor_id = (select auth.uid())
        AND public.is_org_member(org_id, 'worker'::text)
      );
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'planner_realization_chat_batches' AND policyname = 'planner_realization_batches_update'
  ) THEN
    CREATE POLICY planner_realization_batches_update
      ON public.planner_realization_chat_batches
      FOR UPDATE
      TO authenticated
      USING (
        public.is_org_member(org_id, 'manager'::text)
        OR (actor_id = (select auth.uid()) AND public.is_org_member(org_id, 'worker'::text))
      )
      WITH CHECK (
        public.is_org_member(org_id, 'manager'::text)
        OR (actor_id = (select auth.uid()) AND public.is_org_member(org_id, 'worker'::text))
      );
  END IF;
END $$;
