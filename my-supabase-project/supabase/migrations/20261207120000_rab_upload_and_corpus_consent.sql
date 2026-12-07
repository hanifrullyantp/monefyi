-- Fase U0: Skema Unggahan RAB Pengguna, Persetujuan Korpus (UU PDP), Kandidat Korpus, Audit Log, & Storage Privat
-- Catatan: JANGAN jalankan langsung ke cloud live tanpa persetujuan pemilik & tinjauan hukum (U7/U8).
-- Bergantung pada helper is_super_admin() yang didefinisikan pada 20261127010000_rab_schema.sql.

-- ============================================================================
-- 1. TABEL UTAMA (6 TABEL)
-- ============================================================================

-- 1a. rab_upload: metadata unggahan RAB pengguna (privat milik owner)
CREATE TABLE IF NOT EXISTS public.rab_upload (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL DEFAULT auth.uid(),
  file_name TEXT,
  file_format TEXT CHECK (file_format IN ('csv', 'xlsx', 'pdf', 'pdf_ocr')),
  file_size_bytes BIGINT CHECK (file_size_bytes >= 0),
  raw_storage_bucket TEXT NOT NULL DEFAULT 'rab-uploads-private',
  raw_storage_path TEXT,
  raw_deleted_at TIMESTAMPTZ,
  retention_expires_at TIMESTAMPTZ,
  parse_method TEXT,
  parse_accuracy_hint NUMERIC(5, 4),
  project_params JSONB NOT NULL DEFAULT '{}'::jsonb,
  lifecycle_status TEXT NOT NULL DEFAULT 'unggahan'
    CHECK (lifecycle_status IN ('unggahan', 'terproses', 'kandidat', 'tervalidasi', 'aktif', 'ditolak', 'dicabut')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1b. rab_upload_item: item baris hasil parsing & pemetaan AHSP
CREATE TABLE IF NOT EXISTS public.rab_upload_item (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  upload_id UUID NOT NULL REFERENCES public.rab_upload(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL DEFAULT auth.uid(),
  row_index INT,
  row_kind TEXT CHECK (row_kind IN ('section_header', 'item', 'subtotal', 'overhead', 'ppn', 'grand_total', 'note')),
  section_heading TEXT,
  raw_description TEXT,
  raw_unit TEXT,
  normalized_unit TEXT,
  volume NUMERIC(14, 4),
  unit_price NUMERIC(16, 2),
  total_price NUMERIC(18, 2),
  mapped_work_item_id TEXT,
  mapped_analisis_id TEXT,
  confidence_score NUMERIC(5, 4),
  confidence_band TEXT CHECK (confidence_band IN ('tinggi', 'sedang', 'rendah', 'unmapped')),
  needs_confirmation BOOLEAN NOT NULL DEFAULT true,
  user_confirmed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1c. rab_upload_analysis: hasil perbandingan/audit deterministik terhadap engine Froyek
CREATE TABLE IF NOT EXISTS public.rab_upload_analysis (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  upload_id UUID NOT NULL REFERENCES public.rab_upload(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL DEFAULT auth.uid(),
  linked_project_id TEXT,
  engine_total NUMERIC(18, 2),
  engine_p10 NUMERIC(18, 2),
  engine_p90 NUMERIC(18, 2),
  user_total NUMERIC(18, 2),
  diff_rp NUMERIC(18, 2),
  diff_pct NUMERIC(8, 3),
  report_payload JSONB NOT NULL,
  honest_disclaimer JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1d. rab_corpus_consent: catatan persetujuan eksplisit opt-in 3 tingkat (terpisah dari ToS)
CREATE TABLE IF NOT EXISTS public.rab_corpus_consent (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  upload_id UUID NOT NULL REFERENCES public.rab_upload(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL DEFAULT auth.uid(),
  opted_in BOOLEAN NOT NULL DEFAULT false,
  consent_tier TEXT NOT NULL DEFAULT 'private_only'
    CHECK (consent_tier IN ('private_only', 'internal_calibration', 'internal_plus_aggregate')),
  separated_from_tos BOOLEAN NOT NULL DEFAULT true
    CHECK (separated_from_tos = true),
  consent_text_version TEXT NOT NULL,
  legal_review_status TEXT NOT NULL DEFAULT 'DRAFT_BELUM_DITINJAU_HUKUM',
  preview_payload_sha256 TEXT,
  consented_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  revocation_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (upload_id)
);

-- 1e. rab_corpus_candidate: kandidat korpus teranonimkan (bebas PII, split deterministik immutable)
CREATE TABLE IF NOT EXISTS public.rab_corpus_candidate (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id TEXT UNIQUE NOT NULL,
  upload_id UUID UNIQUE REFERENCES public.rab_upload(id) ON DELETE SET NULL,
  owner_id UUID NOT NULL DEFAULT auth.uid(),
  consent_id UUID NOT NULL REFERENCES public.rab_corpus_consent(id) ON DELETE CASCADE,
  consent_tier TEXT NOT NULL
    CHECK (consent_tier IN ('internal_calibration', 'internal_plus_aggregate')),
  status TEXT NOT NULL DEFAULT 'kandidat'
    CHECK (status IN ('kandidat', 'tervalidasi', 'aktif', 'ditolak', 'dicabut')),
  doc_type TEXT NOT NULL DEFAULT 'rab_perencanaan'
    CHECK (doc_type IN ('rab_perencanaan', 'realisasi_lapangan')),
  assigned_split TEXT NOT NULL
    CHECK (assigned_split IN ('kalibrasi', 'uji')),
  split_hash TEXT NOT NULL,
  content_fingerprint TEXT NOT NULL,
  lokasi_kab_kota TEXT NOT NULL,
  provinsi TEXT NOT NULL,
  tahun_harga INT NOT NULL,
  luas_bangunan_m2 NUMERIC(10, 2) NOT NULL CHECK (luas_bangunan_m2 > 0),
  anonymized_payload JSONB NOT NULL,
  pii_leak_count INT NOT NULL DEFAULT 0 CHECK (pii_leak_count = 0),
  validation_passed BOOLEAN NOT NULL DEFAULT false,
  validation_report JSONB NOT NULL DEFAULT '{}'::jsonb,
  duplicate_of_case_id TEXT,
  moderated_by UUID,
  moderation_note TEXT,
  moderated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1f. rab_corpus_audit_log: log audit append-only untuk akses, moderasi, dan pencabutan
CREATE TABLE IF NOT EXISTS public.rab_corpus_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID,
  actor_role TEXT NOT NULL CHECK (actor_role IN ('owner', 'super_admin', 'system_trigger')),
  action TEXT NOT NULL,
  target_table TEXT NOT NULL,
  target_id UUID,
  candidate_case_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- 2. INDEKS PERFORMA & KETERKAITAN FK
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_rab_upload_owner_status
  ON public.rab_upload (owner_id, lifecycle_status);

CREATE INDEX IF NOT EXISTS idx_rab_upload_item_upload_row
  ON public.rab_upload_item (upload_id, row_index);

CREATE INDEX IF NOT EXISTS idx_rab_upload_item_owner
  ON public.rab_upload_item (owner_id);

CREATE INDEX IF NOT EXISTS idx_rab_upload_analysis_upload
  ON public.rab_upload_analysis (upload_id);

CREATE INDEX IF NOT EXISTS idx_rab_upload_analysis_owner
  ON public.rab_upload_analysis (owner_id);

CREATE INDEX IF NOT EXISTS idx_rab_corpus_consent_owner
  ON public.rab_corpus_consent (owner_id);

CREATE INDEX IF NOT EXISTS idx_rab_corpus_candidate_owner
  ON public.rab_corpus_candidate (owner_id);

CREATE INDEX IF NOT EXISTS idx_rab_corpus_candidate_consent
  ON public.rab_corpus_candidate (consent_id);

CREATE INDEX IF NOT EXISTS idx_rab_corpus_candidate_status_split
  ON public.rab_corpus_candidate (status, assigned_split);

CREATE INDEX IF NOT EXISTS idx_rab_corpus_candidate_fingerprint
  ON public.rab_corpus_candidate (content_fingerprint);

CREATE INDEX IF NOT EXISTS idx_rab_corpus_audit_log_actor_created
  ON public.rab_corpus_audit_log (actor_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_rab_corpus_audit_log_target
  ON public.rab_corpus_audit_log (target_table, target_id);

-- ============================================================================
-- 3. STORAGE BUCKET PRIVAT & RLS storage.objects
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'rab-uploads-private',
  'rab-uploads-private',
  false,
  15728640,
  ARRAY[
    'text/csv',
    'application/csv',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/pdf'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Hanya pemilik folder (<auth.uid()>/...) yang dapat mengakses berkas mentah.
-- Super admin TIDAK diberi akses baca/tulis ke bucket berkas mentah.
DROP POLICY IF EXISTS rab_uploads_private_select ON storage.objects;
CREATE POLICY rab_uploads_private_select
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'rab-uploads-private'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS rab_uploads_private_insert ON storage.objects;
CREATE POLICY rab_uploads_private_insert
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'rab-uploads-private'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS rab_uploads_private_update ON storage.objects;
CREATE POLICY rab_uploads_private_update
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'rab-uploads-private'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'rab-uploads-private'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS rab_uploads_private_delete ON storage.objects;
CREATE POLICY rab_uploads_private_delete
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'rab-uploads-private'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ============================================================================
-- 4. ROW LEVEL SECURITY & PRIVILEGE REVOCATION (6 TABEL)
-- ============================================================================

ALTER TABLE public.rab_upload ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rab_upload_item ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rab_upload_analysis ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rab_corpus_consent ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rab_corpus_candidate ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rab_corpus_audit_log ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.rab_upload FROM anon;
REVOKE ALL ON public.rab_upload_item FROM anon;
REVOKE ALL ON public.rab_upload_analysis FROM anon;
REVOKE ALL ON public.rab_corpus_consent FROM anon;
REVOKE ALL ON public.rab_corpus_candidate FROM anon;
REVOKE ALL ON public.rab_corpus_audit_log FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.rab_upload TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rab_upload_item TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rab_upload_analysis TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rab_corpus_consent TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rab_corpus_candidate TO authenticated;

-- Audit log bersifat append-only: authenticated hanya boleh SELECT & INSERT (tanpa UPDATE/DELETE).
REVOKE UPDATE, DELETE ON public.rab_corpus_audit_log FROM authenticated;
GRANT SELECT, INSERT ON public.rab_corpus_audit_log TO authenticated;

-- Helper SECURITY DEFINER hanya mengembalikan boolean status aktif consent untuk evaluasi RLS kandidat
-- tanpa membuka akses tabel rab_corpus_consent kepada super admin.
CREATE OR REPLACE FUNCTION public.rab_corpus_consent_is_active(p_consent_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.rab_corpus_consent c
    WHERE c.id = p_consent_id
      AND c.opted_in = true
      AND c.revoked_at IS NULL
      AND c.consent_tier <> 'private_only'
  );
$$;

REVOKE ALL ON FUNCTION public.rab_corpus_consent_is_active(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rab_corpus_consent_is_active(UUID) TO authenticated, service_role;

-- 4a-4d. Kebijakan owner-only murni pada rab_upload, rab_upload_item, rab_upload_analysis, rab_corpus_consent
DROP POLICY IF EXISTS rab_upload_owner_all ON public.rab_upload;
CREATE POLICY rab_upload_owner_all
  ON public.rab_upload
  FOR ALL
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS rab_upload_item_owner_all ON public.rab_upload_item;
CREATE POLICY rab_upload_item_owner_all
  ON public.rab_upload_item
  FOR ALL
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (
    owner_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.rab_upload u
      WHERE u.id = upload_id
        AND u.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS rab_upload_analysis_owner_all ON public.rab_upload_analysis;
CREATE POLICY rab_upload_analysis_owner_all
  ON public.rab_upload_analysis
  FOR ALL
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (
    owner_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.rab_upload u
      WHERE u.id = upload_id
        AND u.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS rab_corpus_consent_owner_all ON public.rab_corpus_consent;
CREATE POLICY rab_corpus_consent_owner_all
  ON public.rab_corpus_consent
  FOR ALL
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (
    owner_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.rab_upload u
      WHERE u.id = upload_id
        AND u.owner_id = auth.uid()
    )
  );

-- 4e. Kebijakan rab_corpus_candidate:
-- - Pemilik boleh SELECT & DELETE miliknya
-- - Pemilik hanya boleh INSERT dengan status = 'kandidat', validation_passed = false, moderated_by/at/note IS NULL,
--   serta upload_id (jika ada) & consent_id milik auth.uid()
-- - Pemilik hanya boleh UPDATE miliknya untuk memperbarui muatan teranonimisasi atau pencabutan (status IN ('kandidat', 'dicabut')),
--   serta upload_id (jika ada) & consent_id milik auth.uid()
-- - Super admin hanya boleh SELECT baris yang berstatus valid & consent aktif (bukan dicabut / private_only)
-- - Super admin TIDAK boleh UPDATE status lewat SQL bebas (hanya via RPC moderasi yang menyetel GUC transaksi)
DROP POLICY IF EXISTS rab_corpus_candidate_owner_all ON public.rab_corpus_candidate;
DROP POLICY IF EXISTS rab_corpus_candidate_owner_select ON public.rab_corpus_candidate;
CREATE POLICY rab_corpus_candidate_owner_select
  ON public.rab_corpus_candidate
  FOR SELECT
  TO authenticated
  USING (owner_id = auth.uid());

DROP POLICY IF EXISTS rab_corpus_candidate_owner_insert ON public.rab_corpus_candidate;
CREATE POLICY rab_corpus_candidate_owner_insert
  ON public.rab_corpus_candidate
  FOR INSERT
  TO authenticated
  WITH CHECK (
    owner_id = auth.uid()
    AND status = 'kandidat'
    AND validation_passed = false
    AND moderated_by IS NULL
    AND moderated_at IS NULL
    AND moderation_note IS NULL
    AND (
      upload_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.rab_upload u
        WHERE u.id = upload_id
          AND u.owner_id = auth.uid()
      )
    )
    AND EXISTS (
      SELECT 1
      FROM public.rab_corpus_consent c
      WHERE c.id = consent_id
        AND c.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS rab_corpus_candidate_owner_update ON public.rab_corpus_candidate;
CREATE POLICY rab_corpus_candidate_owner_update
  ON public.rab_corpus_candidate
  FOR UPDATE
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (
    owner_id = auth.uid()
    AND status IN ('kandidat', 'dicabut')
    AND (
      upload_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.rab_upload u
        WHERE u.id = upload_id
          AND u.owner_id = auth.uid()
      )
    )
    AND EXISTS (
      SELECT 1
      FROM public.rab_corpus_consent c
      WHERE c.id = consent_id
        AND c.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS rab_corpus_candidate_owner_delete ON public.rab_corpus_candidate;
CREATE POLICY rab_corpus_candidate_owner_delete
  ON public.rab_corpus_candidate
  FOR DELETE
  TO authenticated
  USING (owner_id = auth.uid());

DROP POLICY IF EXISTS rab_corpus_candidate_super_admin_select ON public.rab_corpus_candidate;
CREATE POLICY rab_corpus_candidate_super_admin_select
  ON public.rab_corpus_candidate
  FOR SELECT
  TO authenticated
  USING (
    public.is_super_admin()
    AND status IN ('kandidat', 'tervalidasi', 'aktif', 'ditolak')
    AND public.rab_corpus_consent_is_active(consent_id)
  );

DROP POLICY IF EXISTS rab_corpus_candidate_super_admin_moderate_update ON public.rab_corpus_candidate;
CREATE POLICY rab_corpus_candidate_super_admin_moderate_update
  ON public.rab_corpus_candidate
  FOR UPDATE
  TO authenticated
  USING (
    public.is_super_admin()
    AND current_setting('app.rab_corpus_moderation_rpc', true) = 'on'
    AND status IN ('kandidat', 'tervalidasi', 'aktif', 'ditolak')
    AND public.rab_corpus_consent_is_active(consent_id)
  )
  WITH CHECK (
    public.is_super_admin()
    AND current_setting('app.rab_corpus_moderation_rpc', true) = 'on'
    AND status IN ('aktif', 'ditolak')
  );

-- 4f. Kebijakan rab_corpus_audit_log (append-only: SELECT & INSERT saja)
DROP POLICY IF EXISTS rab_corpus_audit_log_select ON public.rab_corpus_audit_log;
CREATE POLICY rab_corpus_audit_log_select
  ON public.rab_corpus_audit_log
  FOR SELECT
  TO authenticated
  USING (actor_user_id = auth.uid() OR public.is_super_admin());

DROP POLICY IF EXISTS rab_corpus_audit_log_insert ON public.rab_corpus_audit_log;
CREATE POLICY rab_corpus_audit_log_insert
  ON public.rab_corpus_audit_log
  FOR INSERT
  TO authenticated
  WITH CHECK (
    actor_user_id = auth.uid()
    AND (
      actor_role = 'owner'
      OR (actor_role = 'super_admin' AND public.is_super_admin())
    )
  );

-- ============================================================================
-- 5. TRIGGERS PENEGAK INVARIANT DB (3 TRIGGER UTAMA + UPDATED_AT)
-- ============================================================================

-- 5a. Trigger 1: Immutabilitas assigned_split & split_hash pada UPDATE rab_corpus_candidate
CREATE OR REPLACE FUNCTION public.fn_rab_corpus_candidate_immutable_split()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.assigned_split IS DISTINCT FROM OLD.assigned_split
     OR NEW.split_hash IS DISTINCT FROM OLD.split_hash THEN
    RAISE EXCEPTION 'assigned_split_dan_split_hash_immutable'
      USING ERRCODE = '22000';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_rab_corpus_candidate_immutable_split() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_rab_corpus_candidate_immutable_split ON public.rab_corpus_candidate;
CREATE TRIGGER trg_rab_corpus_candidate_immutable_split
  BEFORE UPDATE ON public.rab_corpus_candidate
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_rab_corpus_candidate_immutable_split();

-- 5b. Trigger 2: Guard status 'aktif' (wajib tervalidasi, pii_leak_count = 0, & consent aktif)
CREATE OR REPLACE FUNCTION public.fn_rab_corpus_candidate_guard_aktif()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_consent public.rab_corpus_consent%ROWTYPE;
BEGIN
  IF NEW.status = 'aktif' THEN
    IF COALESCE(NEW.validation_passed, false) = false THEN
      RAISE EXCEPTION 'kandidat_belum_lolos_validasi'
        USING ERRCODE = '22000';
    END IF;

    IF COALESCE(NEW.pii_leak_count, 0) > 0 THEN
      RAISE EXCEPTION 'kandidat_terdeteksi_pii_leak'
        USING ERRCODE = '22000';
    END IF;

    IF NEW.consent_tier = 'private_only' THEN
      RAISE EXCEPTION 'consent_private_only_tidak_boleh_aktif'
        USING ERRCODE = '22000';
    END IF;

    SELECT * INTO v_consent
    FROM public.rab_corpus_consent c
    WHERE c.id = NEW.consent_id;

    IF NOT FOUND
       OR v_consent.opted_in IS NOT TRUE
       OR v_consent.revoked_at IS NOT NULL
       OR v_consent.consent_tier = 'private_only' THEN
      RAISE EXCEPTION 'consent_tidak_aktif_atau_dicabut'
        USING ERRCODE = '22000';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_rab_corpus_candidate_guard_aktif() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_rab_corpus_candidate_guard_aktif ON public.rab_corpus_candidate;
CREATE TRIGGER trg_rab_corpus_candidate_guard_aktif
  BEFORE INSERT OR UPDATE ON public.rab_corpus_candidate
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_rab_corpus_candidate_guard_aktif();

-- 5b-2. Trigger guard field moderasi & validation_passed pada UPDATE rab_corpus_candidate:
-- Perubahan status ke ('tervalidasi', 'aktif', 'ditolak') atau perubahan validation_passed / moderated_* / moderation_note
-- HANYA diizinkan jika app.rab_corpus_moderation_rpc = 'on' (oleh super_admin) atau oleh peran service_role.
CREATE OR REPLACE FUNCTION public.fn_rab_corpus_candidate_guard_moderation_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_is_moderation_rpc BOOLEAN := (
    current_setting('app.rab_corpus_moderation_rpc', true) = 'on'
    AND public.is_super_admin()
  );
  v_is_service_role BOOLEAN := (
    COALESCE(auth.role(), '') = 'service_role'
    OR current_user IN ('service_role', 'postgres', 'supabase_admin')
  );
BEGIN
  IF NOT (v_is_moderation_rpc OR v_is_service_role) THEN
    IF NEW.status IN ('tervalidasi', 'aktif', 'ditolak') THEN
      RAISE EXCEPTION 'perubahan_status_moderasi_ditolak'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.validation_passed IS DISTINCT FROM OLD.validation_passed THEN
      RAISE EXCEPTION 'perubahan_validation_passed_ditolak'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.moderated_by IS DISTINCT FROM OLD.moderated_by
       OR NEW.moderated_at IS DISTINCT FROM OLD.moderated_at
       OR NEW.moderation_note IS DISTINCT FROM OLD.moderation_note THEN
      RAISE EXCEPTION 'perubahan_field_moderasi_ditolak'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_rab_corpus_candidate_guard_moderation_fields() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_rab_corpus_candidate_guard_moderation_fields ON public.rab_corpus_candidate;
CREATE TRIGGER trg_rab_corpus_candidate_guard_moderation_fields
  BEFORE UPDATE ON public.rab_corpus_candidate
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_rab_corpus_candidate_guard_moderation_fields();

-- 5c. Trigger 3: Cascade pencabutan persetujuan (revoked_at diisi, opted_in -> false, atau consent_tier -> 'private_only')
CREATE OR REPLACE FUNCTION public.fn_rab_consent_revoke_cascade()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_case_id TEXT;
  v_candidates_updated INT := 0;
  v_revoked_by_timestamp BOOLEAN := (
    NEW.revoked_at IS NOT NULL
    AND (TG_OP = 'INSERT' OR OLD.revoked_at IS NULL)
  );
  v_revoked_by_opt_out BOOLEAN := (
    TG_OP = 'UPDATE'
    AND OLD.opted_in IS TRUE
    AND NEW.opted_in IS FALSE
  );
  v_revoked_by_tier_downgrade BOOLEAN := (
    TG_OP = 'UPDATE'
    AND OLD.consent_tier <> 'private_only'
    AND NEW.consent_tier = 'private_only'
  );
BEGIN
  IF v_revoked_by_timestamp OR v_revoked_by_opt_out OR v_revoked_by_tier_downgrade THEN
    SELECT c.case_id INTO v_case_id
    FROM public.rab_corpus_candidate c
    WHERE c.consent_id = NEW.id
    LIMIT 1;

    UPDATE public.rab_corpus_candidate
    SET status = 'dicabut',
        updated_at = now()
    WHERE consent_id = NEW.id
      AND status <> 'dicabut';

    GET DIAGNOSTICS v_candidates_updated = ROW_COUNT;

    UPDATE public.rab_upload
    SET lifecycle_status = 'dicabut',
        updated_at = now()
    WHERE id = NEW.upload_id
      AND lifecycle_status <> 'dicabut';

    INSERT INTO public.rab_corpus_audit_log (
      actor_user_id,
      actor_role,
      action,
      target_table,
      target_id,
      candidate_case_id,
      details
    ) VALUES (
      COALESCE(auth.uid(), NEW.owner_id),
      'system_trigger',
      'consent_revoked_cascade',
      'rab_corpus_consent',
      NEW.id,
      v_case_id,
      jsonb_build_object(
        'upload_id', NEW.upload_id,
        'revoked_at', NEW.revoked_at,
        'revocation_reason', NEW.revocation_reason,
        'opted_in', NEW.opted_in,
        'consent_tier', NEW.consent_tier,
        'candidates_revoked', v_candidates_updated
      )
    );
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_rab_consent_revoke_cascade() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_rab_consent_revoke_cascade ON public.rab_corpus_consent;
CREATE TRIGGER trg_rab_consent_revoke_cascade
  AFTER INSERT OR UPDATE OF revoked_at, opted_in, consent_tier ON public.rab_corpus_consent
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_rab_consent_revoke_cascade();

-- 5d. Touch updated_at helper (non-intrusif)
CREATE OR REPLACE FUNCTION public.fn_rab_upload_touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_rab_upload_touch_updated_at() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_rab_upload_touch_updated_at ON public.rab_upload;
CREATE TRIGGER trg_rab_upload_touch_updated_at
  BEFORE UPDATE ON public.rab_upload
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_rab_upload_touch_updated_at();

DROP TRIGGER IF EXISTS trg_rab_corpus_consent_touch_updated_at ON public.rab_corpus_consent;
CREATE TRIGGER trg_rab_corpus_consent_touch_updated_at
  BEFORE UPDATE ON public.rab_corpus_consent
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_rab_upload_touch_updated_at();

DROP TRIGGER IF EXISTS trg_rab_corpus_candidate_touch_updated_at ON public.rab_corpus_candidate;
CREATE TRIGGER trg_rab_corpus_candidate_touch_updated_at
  BEFORE UPDATE ON public.rab_corpus_candidate
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_rab_upload_touch_updated_at();

-- ============================================================================
-- 6. RPC MODERASI & INSPEKSI SUPER ADMIN (SECURITY INVOKER)
-- ============================================================================

-- 6a. admin_view_rab_corpus_candidate(p_candidate_id UUID)
CREATE OR REPLACE FUNCTION public.admin_view_rab_corpus_candidate(p_candidate_id UUID)
RETURNS SETOF public.rab_corpus_candidate
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.rab_corpus_candidate%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'akses_ditolak' USING ERRCODE = '42501';
  END IF;

  SELECT c.* INTO v_row
  FROM public.rab_corpus_candidate c
  WHERE c.id = p_candidate_id
    AND c.status IN ('kandidat', 'tervalidasi', 'aktif', 'ditolak')
    AND public.rab_corpus_consent_is_active(c.consent_id);

  IF NOT FOUND THEN
    RETURN;
  END IF;

  INSERT INTO public.rab_corpus_audit_log (
    actor_user_id,
    actor_role,
    action,
    target_table,
    target_id,
    candidate_case_id,
    details
  ) VALUES (
    auth.uid(),
    'super_admin',
    'admin_view_candidate',
    'rab_corpus_candidate',
    v_row.id,
    v_row.case_id,
    jsonb_build_object(
      'status', v_row.status,
      'consent_tier', v_row.consent_tier,
      'assigned_split', v_row.assigned_split
    )
  );

  RETURN NEXT v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_view_rab_corpus_candidate(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_view_rab_corpus_candidate(UUID) TO authenticated;

-- 6b. admin_moderate_rab_corpus_candidate(p_candidate_id UUID, p_decision TEXT, p_note TEXT)
CREATE OR REPLACE FUNCTION public.admin_moderate_rab_corpus_candidate(
  p_candidate_id UUID,
  p_decision TEXT,
  p_note TEXT DEFAULT NULL
)
RETURNS public.rab_corpus_candidate
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_decision TEXT := lower(btrim(COALESCE(p_decision, '')));
  v_existing public.rab_corpus_candidate%ROWTYPE;
  v_updated public.rab_corpus_candidate%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'akses_ditolak' USING ERRCODE = '42501';
  END IF;

  IF v_decision NOT IN ('aktif', 'ditolak') THEN
    RAISE EXCEPTION 'keputusan_moderasi_tidak_valid: %', p_decision
      USING ERRCODE = '22023';
  END IF;

  SELECT c.* INTO v_existing
  FROM public.rab_corpus_candidate c
  WHERE c.id = p_candidate_id
    AND c.status IN ('kandidat', 'tervalidasi', 'aktif', 'ditolak')
    AND public.rab_corpus_consent_is_active(c.consent_id);

  IF NOT FOUND THEN
    RAISE EXCEPTION 'kandidat_tidak_ditemukan_atau_consent_dicabut'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_decision = 'aktif' THEN
    IF v_existing.status <> 'tervalidasi' THEN
      RAISE EXCEPTION 'transisi_status_tidak_valid: hanya tervalidasi->aktif yang diizinkan (saat ini: %)', v_existing.status
        USING ERRCODE = '22000';
    END IF;
    IF COALESCE(v_existing.validation_passed, false) = false OR COALESCE(v_existing.pii_leak_count, 0) > 0 THEN
      RAISE EXCEPTION 'kandidat_tidak_memenuhi_syarat_aktif'
        USING ERRCODE = '22000';
    END IF;
  ELSIF v_decision = 'ditolak' THEN
    IF v_existing.status NOT IN ('kandidat', 'tervalidasi') THEN
      RAISE EXCEPTION 'transisi_status_tidak_valid: hanya kandidat/tervalidasi->ditolak yang diizinkan (saat ini: %)', v_existing.status
        USING ERRCODE = '22000';
    END IF;
  END IF;

  PERFORM set_config('app.rab_corpus_moderation_rpc', 'on', true);

  UPDATE public.rab_corpus_candidate
  SET status = v_decision,
      moderated_by = auth.uid(),
      moderation_note = NULLIF(btrim(COALESCE(p_note, '')), ''),
      moderated_at = now(),
      updated_at = now()
  WHERE id = p_candidate_id
  RETURNING * INTO v_updated;

  PERFORM set_config('app.rab_corpus_moderation_rpc', '', true);

  IF NOT FOUND THEN
    RAISE EXCEPTION 'gagal_memperbarui_kandidat'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.rab_corpus_audit_log (
    actor_user_id,
    actor_role,
    action,
    target_table,
    target_id,
    candidate_case_id,
    details
  ) VALUES (
    auth.uid(),
    'super_admin',
    CASE WHEN v_decision = 'aktif' THEN 'admin_moderate_aktif' ELSE 'admin_moderate_ditolak' END,
    'rab_corpus_candidate',
    v_updated.id,
    v_updated.case_id,
    jsonb_build_object(
      'previous_status', v_existing.status,
      'new_status', v_updated.status,
      'moderation_note', v_updated.moderation_note
    )
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_moderate_rab_corpus_candidate(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_moderate_rab_corpus_candidate(UUID, TEXT, TEXT) TO authenticated;
