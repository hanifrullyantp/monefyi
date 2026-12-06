-- Fase B2: Tabel konfigurasi rantai model LLM per org, riwayat chat Kantor AI,
-- snapshot uji pra-penulisan, dan evaluasi benchmark/skenario untuk Developer Admin.
-- Strictly additive & idempotent: ZERO DROP / TRUNCATE / DELETE.

CREATE TABLE IF NOT EXISTS public.planner_agent_model_configs (
  org_id uuid PRIMARY KEY REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  primary_model text NOT NULL DEFAULT 'baidu/ernie-5.5-flash-preview:free',
  fallback_models jsonb NOT NULL DEFAULT '["baidu/ernie-5.5-flash-preview:free","particle-ai/particle-1:free","nvidia/nemotron-3-ultra-550b-a55b:free","nvidia/nemotron-3.5-lightning:free","nvidia/nemotron-3.5-super-vl:free"]'::jsonb,
  vision_model text NOT NULL DEFAULT 'nvidia/nemotron-3.5-super-vl:free',
  max_retries integer NOT NULL DEFAULT 1 CHECK (max_retries BETWEEN 0 AND 3),
  temperature numeric(3, 2) NOT NULL DEFAULT 0.10 CHECK (temperature >= 0 AND temperature <= 1.5),
  updated_by uuid REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.planner_agent_model_configs ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.planner_agent_model_configs TO authenticated;
GRANT ALL ON public.planner_agent_model_configs TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_agent_model_configs' AND policyname = 'planner_agent_model_configs_select'
  ) THEN
    CREATE POLICY planner_agent_model_configs_select
      ON public.planner_agent_model_configs FOR SELECT TO authenticated
      USING (public.is_org_member(org_id, 'worker'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_agent_model_configs' AND policyname = 'planner_agent_model_configs_insert'
  ) THEN
    CREATE POLICY planner_agent_model_configs_insert
      ON public.planner_agent_model_configs FOR INSERT TO authenticated
      WITH CHECK (public.is_org_member(org_id, 'owner'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_agent_model_configs' AND policyname = 'planner_agent_model_configs_update'
  ) THEN
    CREATE POLICY planner_agent_model_configs_update
      ON public.planner_agent_model_configs FOR UPDATE TO authenticated
      USING (public.is_org_member(org_id, 'owner'))
      WITH CHECK (public.is_org_member(org_id, 'owner'));
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.planner_agent_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id),
  run_id uuid REFERENCES public.planner_agent_runs(id) ON DELETE SET NULL,
  role text NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  agent_id text NOT NULL DEFAULT 'manager',
  content text NOT NULL,
  attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
  tool_trace jsonb NOT NULL DEFAULT '[]'::jsonb,
  evidence_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  model_used text,
  degraded boolean NOT NULL DEFAULT false,
  prompt_tokens integer NOT NULL DEFAULT 0 CHECK (prompt_tokens >= 0),
  completion_tokens integer NOT NULL DEFAULT 0 CHECK (completion_tokens >= 0),
  cost_usd numeric(12, 6) NOT NULL DEFAULT 0 CHECK (cost_usd >= 0),
  latency_ms integer NOT NULL DEFAULT 0 CHECK (latency_ms >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_planner_agent_chat_messages_org_created
  ON public.planner_agent_chat_messages (org_id, created_at DESC);

ALTER TABLE public.planner_agent_chat_messages ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.planner_agent_chat_messages TO authenticated;
GRANT ALL ON public.planner_agent_chat_messages TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_agent_chat_messages' AND policyname = 'planner_agent_chat_messages_select'
  ) THEN
    CREATE POLICY planner_agent_chat_messages_select
      ON public.planner_agent_chat_messages FOR SELECT TO authenticated
      USING (public.is_org_member(org_id, 'worker'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_agent_chat_messages' AND policyname = 'planner_agent_chat_messages_insert'
  ) THEN
    CREATE POLICY planner_agent_chat_messages_insert
      ON public.planner_agent_chat_messages FOR INSERT TO authenticated
      WITH CHECK (
        public.is_org_member(org_id, 'worker')
        AND (user_id IS NULL OR user_id = auth.uid())
      );
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.planner_agent_test_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  phase text NOT NULL,
  table_name text NOT NULL,
  snapshot_payload jsonb NOT NULL,
  row_count integer NOT NULL DEFAULT 0 CHECK (row_count >= 0),
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_planner_agent_test_snapshots_org_phase
  ON public.planner_agent_test_snapshots (org_id, phase, created_at DESC);

ALTER TABLE public.planner_agent_test_snapshots ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.planner_agent_test_snapshots TO authenticated;
GRANT ALL ON public.planner_agent_test_snapshots TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_agent_test_snapshots' AND policyname = 'planner_agent_test_snapshots_select'
  ) THEN
    CREATE POLICY planner_agent_test_snapshots_select
      ON public.planner_agent_test_snapshots FOR SELECT TO authenticated
      USING (public.is_org_member(org_id, 'manager') OR public.is_platform_admin());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_agent_test_snapshots' AND policyname = 'planner_agent_test_snapshots_insert'
  ) THEN
    CREATE POLICY planner_agent_test_snapshots_insert
      ON public.planner_agent_test_snapshots FOR INSERT TO authenticated
      WITH CHECK (public.is_org_member(org_id, 'owner') OR public.is_platform_admin());
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.planner_agent_eval_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  phase text NOT NULL,
  suite_name text NOT NULL,
  model_id text NOT NULL,
  status text NOT NULL CHECK (status IN ('passed', 'failed', 'partial', 'waiting_key')),
  passed_count integer NOT NULL DEFAULT 0 CHECK (passed_count >= 0),
  failed_count integer NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
  total_count integer NOT NULL DEFAULT 0 CHECK (total_count >= 0),
  avg_latency_ms integer NOT NULL DEFAULT 0 CHECK (avg_latency_ms >= 0),
  p95_latency_ms integer NOT NULL DEFAULT 0 CHECK (p95_latency_ms >= 0),
  json_valid_rate numeric(6, 4) NOT NULL DEFAULT 0 CHECK (json_valid_rate >= 0 AND json_valid_rate <= 1),
  retry_rate numeric(6, 4) NOT NULL DEFAULT 0 CHECK (retry_rate >= 0 AND retry_rate <= 1),
  hallucination_count integer NOT NULL DEFAULT 0 CHECK (hallucination_count >= 0),
  total_tokens integer NOT NULL DEFAULT 0 CHECK (total_tokens >= 0),
  total_cost_usd numeric(12, 6) NOT NULL DEFAULT 0 CHECK (total_cost_usd >= 0),
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_planner_agent_eval_runs_org_phase
  ON public.planner_agent_eval_runs (org_id, phase, created_at DESC);

ALTER TABLE public.planner_agent_eval_runs ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.planner_agent_eval_runs TO authenticated;
GRANT ALL ON public.planner_agent_eval_runs TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_agent_eval_runs' AND policyname = 'planner_agent_eval_runs_select'
  ) THEN
    CREATE POLICY planner_agent_eval_runs_select
      ON public.planner_agent_eval_runs FOR SELECT TO authenticated
      USING (public.is_org_member(org_id, 'manager') OR public.is_platform_admin());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_agent_eval_runs' AND policyname = 'planner_agent_eval_runs_insert'
  ) THEN
    CREATE POLICY planner_agent_eval_runs_insert
      ON public.planner_agent_eval_runs FOR INSERT TO authenticated
      WITH CHECK (public.is_org_member(org_id, 'owner') OR public.is_platform_admin());
  END IF;
END;
$$;
