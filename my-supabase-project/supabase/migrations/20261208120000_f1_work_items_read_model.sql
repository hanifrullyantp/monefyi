-- Fase F1: Read-model terpadu "Pekerjaan AI" (non-destruktif, idempoten, RLS ketat lewat security_invoker)

CREATE INDEX IF NOT EXISTS idx_planner_agent_inbox_org_status_created
  ON public.planner_agent_inbox (org_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_planner_agent_tasks_org_agent_status
  ON public.planner_agent_tasks (org_id, assigned_agent, status, updated_at DESC);

CREATE OR REPLACE VIEW public.planner_v_agent_work_items
WITH (security_invoker = true) AS
SELECT
  i.id::text AS id,
  i.org_id,
  'inbox'::text AS source_table,
  i.id AS source_id,
  CASE LOWER(COALESCE(NULLIF(TRIM(i.agent_id), ''), 'manager'))
    WHEN 'gm' THEN 'manager'
    WHEN 'proyek' THEN 'project'
    WHEN 'keuangan' THEN 'finance'
    WHEN 'hrd' THEN 'hr'
    WHEN 'sdm' THEN 'hr'
    WHEN 'pembelian' THEN 'purchasing'
    WHEN 'procurement' THEN 'purchasing'
    ELSE LOWER(COALESCE(NULLIF(TRIM(i.agent_id), ''), 'manager'))
  END AS agent_id,
  i.title AS raw_title,
  COALESCE(i.reason, '') AS raw_subtitle,
  i.status AS raw_status,
  CASE
    WHEN i.status = 'pending' THEN 'perlu_anda'
    WHEN i.status IN ('approved', 'executed', 'done') THEN 'selesai'
    ELSE 'ditunda_diabaikan'
  END AS unified_status,
  CASE
    WHEN COALESCE(i.evidence_refs::text, '') ILIKE '%perintah_pemilik%' THEN 'perintah_pemilik'
    ELSE 'inisiatif_ai'
  END AS origin,
  COALESCE(i.impact_rupiah, 0)::bigint AS rupiah_impact,
  COALESCE(i.priority_score, 50)::integer AS priority_score,
  i.task_id AS parent_task_id,
  NULL::uuid AS plan_id,
  COALESCE(i.evidence_refs, '[]'::jsonb) AS evidence_refs,
  i.created_at,
  COALESCE(i.decided_at, i.created_at) AS updated_at
FROM public.planner_agent_inbox i

UNION ALL

SELECT
  s.id::text AS id,
  s.org_id,
  'plan_step'::text AS source_table,
  s.id AS source_id,
  CASE LOWER(COALESCE(NULLIF(TRIM(s.owner_agent), ''), 'manager'))
    WHEN 'gm' THEN 'manager'
    WHEN 'proyek' THEN 'project'
    WHEN 'keuangan' THEN 'finance'
    WHEN 'hrd' THEN 'hr'
    WHEN 'sdm' THEN 'hr'
    WHEN 'pembelian' THEN 'purchasing'
    WHEN 'procurement' THEN 'purchasing'
    ELSE LOWER(COALESCE(NULLIF(TRIM(s.owner_agent), ''), 'manager'))
  END AS agent_id,
  s.title AS raw_title,
  COALESCE(s.description, '') AS raw_subtitle,
  s.status AS raw_status,
  CASE
    WHEN s.status IN ('diusulkan', 'gagal', 'tertunda')
      OR (s.requires_approval AND s.status NOT IN ('disetujui', 'selesai', 'diurungkan', 'ditolak', 'dilewati'))
      THEN 'perlu_anda'
    WHEN s.status IN ('disetujui', 'antre') THEN 'menunggu_giliran'
    WHEN s.status = 'berjalan' THEN 'sedang_dikerjakan'
    WHEN s.status = 'selesai' THEN 'selesai'
    ELSE 'ditunda_diabaikan'
  END AS unified_status,
  'inisiatif_ai'::text AS origin,
  COALESCE(s.rupiah_impact, 0)::bigint AS rupiah_impact,
  CASE LOWER(COALESCE(s.risk, 'sedang'))
    WHEN 'kritis' THEN 95
    WHEN 'tinggi' THEN 80
    WHEN 'sedang' THEN 60
    ELSE 40
  END AS priority_score,
  NULL::uuid AS parent_task_id,
  s.plan_id,
  COALESCE(s.evidence_refs, '[]'::jsonb) AS evidence_refs,
  s.created_at,
  COALESCE(s.updated_at, s.executed_at, s.created_at) AS updated_at
FROM public.planner_agent_plan_steps s

UNION ALL

SELECT
  t.id::text AS id,
  t.org_id,
  'task'::text AS source_table,
  t.id AS source_id,
  CASE LOWER(COALESCE(NULLIF(TRIM(t.assigned_agent), ''), 'manager'))
    WHEN 'gm' THEN 'manager'
    WHEN 'proyek' THEN 'project'
    WHEN 'keuangan' THEN 'finance'
    WHEN 'hrd' THEN 'hr'
    WHEN 'sdm' THEN 'hr'
    WHEN 'pembelian' THEN 'purchasing'
    WHEN 'procurement' THEN 'purchasing'
    ELSE LOWER(COALESCE(NULLIF(TRIM(t.assigned_agent), ''), 'manager'))
  END AS agent_id,
  COALESCE(
    NULLIF(TRIM(t.payload->>'title'), ''),
    NULLIF(TRIM(t.payload->>'item_name'), ''),
    NULLIF(TRIM(t.sop_id), ''),
    'Tugas lapangan'
  ) AS raw_title,
  COALESCE(
    NULLIF(TRIM(t.payload->>'subtitle'), ''),
    NULLIF(TRIM(t.payload->>'project_name'), ''),
    NULLIF(TRIM(t.last_error), ''),
    ''
  ) AS raw_subtitle,
  t.status AS raw_status,
  CASE
    WHEN t.status IN ('failed', 'blocked', 'needs_owner', 'pending_owner') THEN 'perlu_anda'
    WHEN t.status IN ('queued', 'pending', 'pending_review') THEN 'menunggu_giliran'
    WHEN t.status IN ('running', 'claimed', 'in_progress') THEN 'sedang_dikerjakan'
    WHEN t.status IN ('done', 'executed', 'completed', 'succeeded') THEN 'selesai'
    ELSE 'ditunda_diabaikan'
  END AS unified_status,
  CASE
    WHEN COALESCE(t.payload->>'origin', '') IN ('perintah_pemilik', 'jadwal_rutin', 'inisiatif_ai')
      THEN t.payload->>'origin'
    ELSE 'inisiatif_ai'
  END AS origin,
  CASE
    WHEN COALESCE(t.payload->>'impact_rupiah', '') ~ '^-?[0-9]+$'
      THEN (t.payload->>'impact_rupiah')::bigint
    ELSE 0
  END AS rupiah_impact,
  COALESCE(t.priority, 50)::integer AS priority_score,
  t.id AS parent_task_id,
  NULL::uuid AS plan_id,
  COALESCE(t.evidence_refs, '[]'::jsonb) AS evidence_refs,
  t.created_at,
  COALESCE(t.updated_at, t.created_at) AS updated_at
FROM public.planner_agent_tasks t

UNION ALL

SELECT
  n.id::text AS id,
  n.org_id,
  'notice'::text AS source_table,
  n.id AS source_id,
  'manager'::text AS agent_id,
  n.title AS raw_title,
  COALESCE(n.summary, '') AS raw_subtitle,
  n.status AS raw_status,
  CASE
    WHEN n.status IN ('baru', 'dilihat') THEN 'perlu_anda'
    WHEN n.status = 'diproses' THEN 'sedang_dikerjakan'
    ELSE 'ditunda_diabaikan'
  END AS unified_status,
  'inisiatif_ai'::text AS origin,
  COALESCE(n.rupiah_impact, 0)::bigint AS rupiah_impact,
  CASE LOWER(COALESCE(n.severity, 'sedang'))
    WHEN 'kritis' THEN 95
    WHEN 'tinggi' THEN 85
    WHEN 'sedang' THEN 65
    ELSE 45
  END AS priority_score,
  NULL::uuid AS parent_task_id,
  n.plan_id,
  '[]'::jsonb AS evidence_refs,
  n.created_at,
  COALESCE(n.updated_at, n.created_at) AS updated_at
FROM public.planner_agent_notices n
WHERE n.status <> 'ditutup';

REVOKE ALL ON public.planner_v_agent_work_items FROM PUBLIC, anon;
GRANT SELECT ON public.planner_v_agent_work_items TO authenticated;
GRANT ALL ON public.planner_v_agent_work_items TO service_role;
