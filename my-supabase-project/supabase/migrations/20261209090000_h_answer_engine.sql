-- Fase H5–H6: Tabel jejak, exemplar, cache berperan, antrean celah, & RPC semantik read-only Mesin Jawab.
-- Semua perubahan idempoten, ber-RLS ketat, tanpa penghapusan data (tanpa pernyataan pengubah destruktif).

-- 1. Jejak pertanyaan & jawaban terstruktur
CREATE TABLE IF NOT EXISTS public.planner_ai_answer_traces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  session_id uuid NULL,
  question_redacted text NOT NULL CHECK (char_length(question_redacted) <= 300),
  kelas text NOT NULL,
  confidence numeric NOT NULL DEFAULT 0,
  router_tier text NOT NULL DEFAULT 'pola',
  domain text NULL,
  metric_ids text[] NOT NULL DEFAULT '{}',
  knowledge_ids text[] NOT NULL DEFAULT '{}',
  tool_names text[] NOT NULL DEFAULT '{}',
  fallback_stage text NOT NULL DEFAULT 'none',
  refused boolean NOT NULL DEFAULT false,
  dlp_redactions integer NOT NULL DEFAULT 0,
  verification_ok boolean NOT NULL DEFAULT true,
  verification_problems text[] NOT NULL DEFAULT '{}',
  model_calls integer NOT NULL DEFAULT 0,
  model text NULL,
  tokens_in integer NOT NULL DEFAULT 0,
  tokens_out integer NOT NULL DEFAULT 0,
  cost_usd numeric NOT NULL DEFAULT 0,
  latency_ms integer NOT NULL DEFAULT 0,
  cache_hit boolean NOT NULL DEFAULT false,
  gap_reason text NULL,
  gap_detail text NULL,
  feedback text NULL CHECK (feedback IS NULL OR feedback IN ('up', 'down')),
  feedback_note text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_planner_ai_traces_org_created
  ON public.planner_ai_answer_traces (org_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_planner_ai_traces_user_created
  ON public.planner_ai_answer_traces (user_id, created_at DESC);

ALTER TABLE public.planner_ai_answer_traces ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.planner_ai_answer_traces FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.planner_ai_answer_traces TO authenticated;
GRANT UPDATE (feedback, feedback_note) ON TABLE public.planner_ai_answer_traces TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.planner_ai_answer_traces TO service_role;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'planner_ai_answer_traces' AND policyname = 'planner_ai_traces_select'
  ) THEN
    CREATE POLICY planner_ai_traces_select
      ON public.planner_ai_answer_traces
      FOR SELECT
      TO authenticated
      USING (
        user_id = (select auth.uid())
        OR public.is_super_admin()
      );
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'planner_ai_answer_traces' AND policyname = 'planner_ai_traces_update_feedback'
  ) THEN
    CREATE POLICY planner_ai_traces_update_feedback
      ON public.planner_ai_answer_traces
      FOR UPDATE
      TO authenticated
      USING (user_id = (select auth.uid()))
      WITH CHECK (user_id = (select auth.uid()));
  END IF;
END $$;

-- 2. Perpustakaan contoh (exemplar) tanpa teks jawaban/angka sensitif
CREATE TABLE IF NOT EXISTS public.planner_ai_exemplars (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  trace_id uuid NULL UNIQUE,
  kelas text NOT NULL,
  question_redacted text NOT NULL,
  metric_ids text[] NOT NULL DEFAULT '{}',
  knowledge_ids text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_planner_ai_exemplars_org_kelas
  ON public.planner_ai_exemplars (org_id, kelas, created_at DESC);

ALTER TABLE public.planner_ai_exemplars ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.planner_ai_exemplars FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.planner_ai_exemplars TO authenticated;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'planner_ai_exemplars' AND policyname = 'planner_ai_exemplars_select'
  ) THEN
    CREATE POLICY planner_ai_exemplars_select
      ON public.planner_ai_exemplars
      FOR SELECT
      TO authenticated
      USING (public.is_org_member(org_id, 'worker'::text));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.planner_ai_promote_exemplar()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.feedback = 'up'
     AND COALESCE(OLD.feedback, '') <> 'up'
     AND NEW.verification_ok = true
     AND NEW.refused = false
     AND NEW.user_id IS NOT NULL
     AND char_length(NEW.question_redacted) <= 300
     AND NEW.kelas IN ('cara_pakai', 'data', 'analisa') THEN
    INSERT INTO public.planner_ai_exemplars (
      org_id, trace_id, kelas, question_redacted, metric_ids, knowledge_ids
    )
    VALUES (
      NEW.org_id, NEW.id, NEW.kelas, NEW.question_redacted, NEW.metric_ids, NEW.knowledge_ids
    )
    ON CONFLICT (trace_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.planner_ai_promote_exemplar() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER trg_planner_ai_promote_exemplar
  AFTER UPDATE OF feedback ON public.planner_ai_answer_traces
  FOR EACH ROW
  EXECUTE FUNCTION public.planner_ai_promote_exemplar();

-- 3. Cache jawaban deterministik non-sensitif (berkunci min_role)
CREATE TABLE IF NOT EXISTS public.planner_ai_answer_cache (
  cache_key text PRIMARY KEY,
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  min_role text NOT NULL CHECK (min_role IN ('worker', 'manager', 'owner')),
  result jsonb NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '10 minutes')
);

CREATE INDEX IF NOT EXISTS idx_planner_ai_cache_org_exp
  ON public.planner_ai_answer_cache (org_id, expires_at);

ALTER TABLE public.planner_ai_answer_cache ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.planner_ai_answer_cache FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.planner_ai_answer_cache TO service_role;

-- 4. Antrean celah & usulan perbaikan (menunggu persetujuan super admin)
CREATE TABLE IF NOT EXISTS public.planner_ai_gap_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cluster_key text NOT NULL UNIQUE,
  gap_reason text NOT NULL,
  proposal_type text NOT NULL CHECK (
    proposal_type IN (
      'tambah_panduan',
      'metrik_baru',
      'permintaan_fitur',
      'kebijakan_batas',
      'aturan_router',
      'perbaiki_jawaban'
    )
  ),
  occurrences integer NOT NULL DEFAULT 1,
  sample_questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  proposal_text text NOT NULL,
  status text NOT NULL DEFAULT 'menunggu_persetujuan' CHECK (
    status IN ('menunggu_persetujuan', 'disetujui', 'ditolak')
  ),
  decided_by uuid NULL,
  decided_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.planner_ai_gap_proposals ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.planner_ai_gap_proposals FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON TABLE public.planner_ai_gap_proposals TO authenticated;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'planner_ai_gap_proposals' AND policyname = 'planner_ai_gaps_super_admin_select'
  ) THEN
    CREATE POLICY planner_ai_gaps_super_admin_select
      ON public.planner_ai_gap_proposals
      FOR SELECT
      TO authenticated
      USING (public.is_super_admin());
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'planner_ai_gap_proposals' AND policyname = 'planner_ai_gaps_super_admin_update'
  ) THEN
    CREATE POLICY planner_ai_gaps_super_admin_update
      ON public.planner_ai_gap_proposals
      FOR UPDATE
      TO authenticated
      USING (public.is_super_admin())
      WITH CHECK (public.is_super_admin());
  END IF;
END $$;

-- 5. RPC semantik read-only tervalidasi (SECURITY INVOKER, memakai JWT pengguna)
CREATE OR REPLACE FUNCTION public.planner_ai_metric(
  p_org_id uuid,
  p_metric text,
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL,
  p_project_id uuid DEFAULT NULL,
  p_limit integer DEFAULT 20
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
SET statement_timeout = '4s'
AS $$
DECLARE
  v_min text;
  v_lim integer := GREATEST(1, LEAST(50, COALESCE(p_limit, 20)));
  v_today date := (now() AT TIME ZONE 'Asia/Pontianak')::date;
  v_from date := COALESCE(p_from, date_trunc('month', v_today)::date);
  v_to date := COALESCE(p_to, v_today);
  v_rows jsonb := '[]'::jsonb;
  v_total numeric := 0;
  v_count integer := 0;
  v_trunc boolean := false;
BEGIN
  v_min := CASE p_metric
    WHEN 'ringkasan_proyek' THEN 'worker'
    WHEN 'proyek_terlambat' THEN 'worker'
    WHEN 'pekerjaan_telat' THEN 'worker'
    WHEN 'progres_tanpa_bukti' THEN 'worker'
    WHEN 'sisa_anggaran_proyek' THEN 'manager'
    WHEN 'piutang_jatuh_tempo' THEN 'manager'
    WHEN 'hutang_jatuh_tempo' THEN 'manager'
    WHEN 'arus_kas_periode' THEN 'manager'
    WHEN 'kehadiran_periode' THEN 'manager'
    WHEN 'margin_proyek' THEN 'owner'
    ELSE NULL
  END;

  IF v_min IS NULL THEN
    RAISE EXCEPTION 'metrik_tidak_dikenal: %', p_metric USING ERRCODE = '22023';
  END IF;

  IF NOT public.is_org_member(p_org_id, v_min) THEN
    RAISE EXCEPTION 'izin_ditolak' USING ERRCODE = '42501';
  END IF;

  IF p_metric = 'ringkasan_proyek' THEN
    WITH q AS (
      SELECT
        COALESCE(NULLIF(status, ''), 'tanpa_status') AS status,
        count(*)::integer AS jumlah,
        round(avg(COALESCE(progress_pct, 0)), 1) AS rata_progres
      FROM public.planner_projects
      WHERE org_id = p_org_id
        AND deleted_at IS NULL
        AND (p_project_id IS NULL OR id = p_project_id)
      GROUP BY 1
      ORDER BY 2 DESC
    )
    SELECT
      COALESCE((SELECT jsonb_agg(to_jsonb(s)) FROM (SELECT * FROM q LIMIT v_lim) s), '[]'::jsonb),
      COALESCE((SELECT sum(jumlah) FROM q), 0),
      (SELECT count(*)::integer FROM q)
    INTO v_rows, v_total, v_count;

  ELSIF p_metric = 'proyek_terlambat' THEN
    WITH q AS (
      SELECT
        name AS nama,
        planned_end::text AS tenggat,
        round(COALESCE(progress_pct, 0), 1) AS progres,
        GREATEST(0, (v_today - planned_end))::integer AS hari_telat
      FROM public.planner_projects
      WHERE org_id = p_org_id
        AND deleted_at IS NULL
        AND planned_end IS NOT NULL
        AND planned_end < v_today
        AND COALESCE(progress_pct, 0) < 100
        AND COALESCE(status, '') NOT IN ('completed', 'cancelled')
        AND (p_project_id IS NULL OR id = p_project_id)
      ORDER BY hari_telat DESC, name ASC
    )
    SELECT
      COALESCE((SELECT jsonb_agg(to_jsonb(s)) FROM (SELECT * FROM q LIMIT v_lim) s), '[]'::jsonb),
      (SELECT count(*)::numeric FROM q),
      (SELECT count(*)::integer FROM q)
    INTO v_rows, v_total, v_count;

  ELSIF p_metric = 'pekerjaan_telat' THEN
    WITH q AS (
      SELECT
        p.name AS proyek,
        w.name AS pekerjaan,
        w.planned_end::text AS tenggat,
        round(COALESCE(w.progress_pct, 0), 1) AS progres
      FROM public.planner_work_items w
      JOIN public.planner_projects p ON p.id = w.project_id
      WHERE p.org_id = p_org_id
        AND p.deleted_at IS NULL
        AND w.planned_end IS NOT NULL
        AND w.planned_end < v_today
        AND COALESCE(w.progress_pct, 0) < 100
        AND (p_project_id IS NULL OR p.id = p_project_id)
      ORDER BY w.planned_end ASC
    )
    SELECT
      COALESCE((SELECT jsonb_agg(to_jsonb(s)) FROM (SELECT * FROM q LIMIT v_lim) s), '[]'::jsonb),
      (SELECT count(*)::numeric FROM q),
      (SELECT count(*)::integer FROM q)
    INTO v_rows, v_total, v_count;

  ELSIF p_metric = 'progres_tanpa_bukti' THEN
    WITH q AS (
      SELECT
        p.name AS proyek,
        w.name AS pekerjaan,
        round(COALESCE(w.progress_pct, 0), 1) AS progres
      FROM public.planner_work_items w
      JOIN public.planner_projects p ON p.id = w.project_id
      WHERE p.org_id = p_org_id
        AND p.deleted_at IS NULL
        AND COALESCE(w.progress_pct, 0) > 0
        AND (w.attachments IS NULL OR jsonb_typeof(w.attachments) <> 'array' OR jsonb_array_length(w.attachments) = 0)
        AND (p_project_id IS NULL OR p.id = p_project_id)
      ORDER BY w.progress_pct DESC, p.name ASC
    )
    SELECT
      COALESCE((SELECT jsonb_agg(to_jsonb(s)) FROM (SELECT * FROM q LIMIT v_lim) s), '[]'::jsonb),
      (SELECT count(*)::numeric FROM q),
      (SELECT count(*)::integer FROM q)
    INTO v_rows, v_total, v_count;

  ELSIF p_metric = 'sisa_anggaran_proyek' THEN
    WITH q AS (
      SELECT
        name AS nama,
        round(COALESCE(total_budget, 0)) AS anggaran,
        round(COALESCE(total_spent, 0)) AS terpakai,
        round(COALESCE(total_budget, 0) - COALESCE(total_spent, 0)) AS sisa,
        CASE WHEN COALESCE(total_budget, 0) > 0
          THEN round((COALESCE(total_spent, 0) / total_budget) * 100, 1)
          ELSE 0
        END AS persen_terpakai
      FROM public.planner_projects
      WHERE org_id = p_org_id
        AND deleted_at IS NULL
        AND COALESCE(total_budget, 0) > 0
        AND (p_project_id IS NULL OR id = p_project_id)
      ORDER BY sisa ASC, anggaran DESC
    )
    SELECT
      COALESCE((SELECT jsonb_agg(to_jsonb(s)) FROM (SELECT * FROM q LIMIT v_lim) s), '[]'::jsonb),
      COALESCE((SELECT sum(sisa) FROM q), 0),
      (SELECT count(*)::integer FROM q)
    INTO v_rows, v_total, v_count;

  ELSIF p_metric = 'margin_proyek' THEN
    WITH q AS (
      SELECT
        name AS nama,
        round(COALESCE(total_received, 0)) AS diterima,
        round(COALESCE(total_spent, 0)) AS terpakai,
        round(COALESCE(total_received, 0) - COALESCE(total_spent, 0)) AS margin
      FROM public.planner_projects
      WHERE org_id = p_org_id
        AND deleted_at IS NULL
        AND (p_project_id IS NULL OR id = p_project_id)
      ORDER BY margin DESC, nama ASC
    )
    SELECT
      COALESCE((SELECT jsonb_agg(to_jsonb(s)) FROM (SELECT * FROM q LIMIT v_lim) s), '[]'::jsonb),
      COALESCE((SELECT sum(margin) FROM q), 0),
      (SELECT count(*)::integer FROM q)
    INTO v_rows, v_total, v_count;

  ELSIF p_metric = 'piutang_jatuh_tempo' THEN
    WITH q AS (
      SELECT
        COALESCE(NULLIF(debtor_name, ''), 'Tanpa nama') AS pihak,
        round(GREATEST(0, COALESCE(amount, 0) - COALESCE(paid_amount, 0))) AS sisa,
        due_date::text AS jatuh_tempo,
        GREATEST(0, (v_today - due_date))::integer AS hari_lewat
      FROM public.planner_receivables
      WHERE org_id = p_org_id
        AND GREATEST(0, COALESCE(amount, 0) - COALESCE(paid_amount, 0)) > 0
        AND due_date IS NOT NULL
        AND due_date < v_today
        AND COALESCE(status, 'open') NOT IN ('paid', 'settled', 'cancelled', 'closed', 'void')
        AND (p_project_id IS NULL OR debtor_project_id = p_project_id)
      ORDER BY sisa DESC, hari_lewat DESC
    )
    SELECT
      COALESCE((SELECT jsonb_agg(to_jsonb(s)) FROM (SELECT * FROM q LIMIT v_lim) s), '[]'::jsonb),
      COALESCE((SELECT sum(sisa) FROM q), 0),
      (SELECT count(*)::integer FROM q)
    INTO v_rows, v_total, v_count;

  ELSIF p_metric = 'hutang_jatuh_tempo' THEN
    WITH q AS (
      SELECT
        COALESCE(NULLIF(creditor_name, ''), 'Tanpa nama') AS pihak,
        round(GREATEST(0, COALESCE(amount, 0) - COALESCE(paid_amount, 0))) AS sisa,
        due_date::text AS jatuh_tempo,
        GREATEST(0, (v_today - due_date))::integer AS hari_lewat
      FROM public.planner_payables
      WHERE org_id = p_org_id
        AND GREATEST(0, COALESCE(amount, 0) - COALESCE(paid_amount, 0)) > 0
        AND due_date IS NOT NULL
        AND due_date < v_today
        AND COALESCE(status, 'open') NOT IN ('paid', 'settled', 'cancelled', 'closed', 'void')
        AND (p_project_id IS NULL OR creditor_project_id = p_project_id)
      ORDER BY sisa DESC, hari_lewat DESC
    )
    SELECT
      COALESCE((SELECT jsonb_agg(to_jsonb(s)) FROM (SELECT * FROM q LIMIT v_lim) s), '[]'::jsonb),
      COALESCE((SELECT sum(sisa) FROM q), 0),
      (SELECT count(*)::integer FROM q)
    INTO v_rows, v_total, v_count;

  ELSIF p_metric = 'arus_kas_periode' THEN
    WITH q AS (
      SELECT
        je.entry_date::text AS tanggal,
        COALESCE(sum(jl.debit), 0)::bigint AS masuk,
        COALESCE(sum(jl.credit), 0)::bigint AS keluar,
        (COALESCE(sum(jl.debit), 0) - COALESCE(sum(jl.credit), 0))::bigint AS bersih
      FROM public.planner_journal_lines jl
      JOIN public.planner_journal_entries je ON je.id = jl.journal_id
      JOIN public.planner_finance_accounts fa ON fa.id = jl.account_id
      WHERE je.org_id = p_org_id
        AND fa.org_id = p_org_id
        AND fa.type = 'kas'
        AND je.entry_date BETWEEN v_from AND v_to
        AND (p_project_id IS NULL OR jl.project_id = p_project_id)
      GROUP BY je.entry_date
      ORDER BY je.entry_date ASC
    )
    SELECT
      COALESCE((SELECT jsonb_agg(to_jsonb(s)) FROM (SELECT * FROM q LIMIT v_lim) s), '[]'::jsonb),
      COALESCE((SELECT sum(bersih) FROM q), 0),
      (SELECT count(*)::integer FROM q)
    INTO v_rows, v_total, v_count;

  ELSIF p_metric = 'kehadiran_periode' THEN
    -- Sengaja hanya mengembalikan nama tampil (bukan user_id, phone, address, atau rekening).
    WITH q AS (
      SELECT
        COALESCE(NULLIF(trim(pr.name), ''), NULLIF(trim(om.employee_id), ''), 'Anggota') AS anggota,
        count(DISTINCT (ar.recorded_at AT TIME ZONE 'Asia/Pontianak')::date)::integer AS hari_hadir,
        max((ar.recorded_at AT TIME ZONE 'Asia/Pontianak')::date)::text AS terakhir
      FROM public.planner_attendance_records ar
      LEFT JOIN public.profiles pr ON pr.id = ar.user_id
      LEFT JOIN public.planner_org_members om ON om.org_id = ar.org_id AND om.user_id = ar.user_id
      WHERE ar.org_id = p_org_id
        AND ar.type = 'check_in'
        AND (ar.recorded_at AT TIME ZONE 'Asia/Pontianak')::date BETWEEN v_from AND v_to
        AND (p_project_id IS NULL OR ar.project_id = p_project_id)
      GROUP BY 1
      ORDER BY 2 DESC, 1 ASC
    )
    SELECT
      COALESCE((SELECT jsonb_agg(to_jsonb(s)) FROM (SELECT * FROM q LIMIT v_lim) s), '[]'::jsonb),
      COALESCE((SELECT sum(hari_hadir) FROM q), 0),
      (SELECT count(*)::integer FROM q)
    INTO v_rows, v_total, v_count;
  END IF;

  v_trunc := COALESCE(v_count, 0) > v_lim;

  RETURN jsonb_build_object(
    'rows', COALESCE(v_rows, '[]'::jsonb),
    'total', v_total,
    'row_count', COALESCE(v_count, 0),
    'truncated', v_trunc
  );
END;
$$;

REVOKE ALL ON FUNCTION public.planner_ai_metric(uuid, text, date, date, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planner_ai_metric(uuid, text, date, date, uuid, integer) TO authenticated;

-- 6. Pengelompok celah gagal menjadi usulan menunggu persetujuan super admin
CREATE OR REPLACE FUNCTION public.planner_ai_cluster_gaps()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clusters integer := 0;
  r record;
  v_prop_type text;
  v_prop_text text;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'izin_ditolak' USING ERRCODE = '42501';
  END IF;

  FOR r IN
    SELECT
      COALESCE(NULLIF(gap_reason, ''), NULLIF(fallback_stage, ''), 'keluhan_pengguna') AS reason,
      COALESCE(gap_reason, '') || ':' || left(lower(regexp_replace(question_redacted, '\s+', ' ', 'g')), 40) AS ckey,
      count(*)::integer AS occ,
      (array_agg(DISTINCT question_redacted))[1:5] AS samples
    FROM public.planner_ai_answer_traces
    WHERE created_at >= now() - interval '30 days'
      AND (
        fallback_stage IN ('d_belum_bisa', 'c_parsial', 'galat_model')
        OR feedback = 'down'
      )
    GROUP BY 1, 2
  LOOP
    v_prop_type := CASE
      WHEN r.reason = 'tidak_ada_panduan' THEN 'tambah_panduan'
      WHEN r.reason = 'metrik_tidak_ada' THEN 'metrik_baru'
      WHEN r.reason IN ('alat_tidak_ada', 'di_luar_cakupan') THEN 'permintaan_fitur'
      WHEN r.reason = 'izin_menolak' THEN 'kebijakan_batas'
      WHEN r.reason = 'router_salah_kelas' THEN 'aturan_router'
      ELSE 'perbaiki_jawaban'
    END;

    v_prop_text := format(
      'Usulan (%s): ditemukan %s kejadian terkait "%s". Contoh: "%s".',
      replace(v_prop_type, '_', ' '),
      r.occ,
      r.reason,
      COALESCE(r.samples[1], '-')
    );

    INSERT INTO public.planner_ai_gap_proposals (
      cluster_key, gap_reason, proposal_type, occurrences, sample_questions, proposal_text, status
    )
    VALUES (
      r.ckey,
      r.reason,
      v_prop_type,
      r.occ,
      to_jsonb(COALESCE(r.samples, '{}'::text[])),
      v_prop_text,
      'menunggu_persetujuan'
    )
    ON CONFLICT (cluster_key) DO UPDATE SET
      occurrences = GREATEST(public.planner_ai_gap_proposals.occurrences, EXCLUDED.occurrences),
      sample_questions = EXCLUDED.sample_questions,
      proposal_text = EXCLUDED.proposal_text,
      updated_at = now();

    v_clusters := v_clusters + 1;
  END LOOP;

  RETURN v_clusters;
END;
$$;

REVOKE ALL ON FUNCTION public.planner_ai_cluster_gaps() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planner_ai_cluster_gaps() TO authenticated;

-- 7. Ringkasan mingguan (super admin saja, tanpa mengubah izin atau panduan)
CREATE OR REPLACE FUNCTION public.planner_ai_weekly_summary()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total integer := 0;
  v_tuntas integer := 0;
  v_ditolak integer := 0;
  v_fallback jsonb := '{}'::jsonb;
  v_top3 jsonb := '[]'::jsonb;
  v_pending integer := 0;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'izin_ditolak' USING ERRCODE = '42501';
  END IF;

  SELECT
    count(*)::integer,
    count(*) FILTER (WHERE fallback_stage IN ('none', 'a_reformulasi') AND NOT refused AND verification_ok)::integer,
    count(*) FILTER (WHERE refused)::integer
  INTO v_total, v_tuntas, v_ditolak
  FROM public.planner_ai_answer_traces
  WHERE created_at >= now() - interval '7 days';

  SELECT COALESCE(jsonb_object_agg(fallback_stage, cnt), '{}'::jsonb)
  INTO v_fallback
  FROM (
    SELECT fallback_stage, count(*)::integer AS cnt
    FROM public.planner_ai_answer_traces
    WHERE created_at >= now() - interval '7 days'
    GROUP BY fallback_stage
  ) s;

  SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
  INTO v_top3
  FROM (
    SELECT cluster_key, gap_reason, proposal_type, occurrences, proposal_text, status
    FROM public.planner_ai_gap_proposals
    ORDER BY occurrences DESC, updated_at DESC
    LIMIT 3
  ) t;

  SELECT count(*)::integer INTO v_pending
  FROM public.planner_ai_gap_proposals
  WHERE status = 'menunggu_persetujuan';

  RETURN jsonb_build_object(
    'total', v_total,
    'tuntas', v_tuntas,
    'ditolak', v_ditolak,
    'fallback_per_tahap', v_fallback,
    'top3_celah', v_top3,
    'menunggu_persetujuan', v_pending
  );
END;
$$;

REVOKE ALL ON FUNCTION public.planner_ai_weekly_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planner_ai_weekly_summary() TO authenticated;
