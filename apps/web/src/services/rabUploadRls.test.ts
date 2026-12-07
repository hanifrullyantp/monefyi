import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const WORKTREE_ROOT = path.resolve(__dirname, '../../../..');
const MIGRATION_PATH = path.join(
  WORKTREE_ROOT,
  'my-supabase-project/supabase/migrations/20261207120000_rab_upload_and_corpus_consent.sql',
);
const VERIFY_SCRIPT_PATH = path.join(
  WORKTREE_ROOT,
  'scripts/verify-rab-upload-schema.sql',
);

const MIGRATION_SQL = fs.readFileSync(MIGRATION_PATH, 'utf8');
const VERIFY_SQL = fs.readFileSync(VERIFY_SCRIPT_PATH, 'utf8');

function stripSqlComments(sql: string): string {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\r\n]*/g, ' ');
}

function stripSqlCommentsAndLiterals(sql: string): string {
  return stripSqlComments(sql).replace(/'(?:''|[^'])*'/g, "''");
}

function extractTableBlock(sql: string, tableName: string): string {
  const escaped = tableName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(
    `CREATE\\s+TABLE\\s+IF\\s+NOT\\s+EXISTS\\s+(?:public\\.)?${escaped}\\s*\\(([\\s\\S]*?)\\n\\);`,
    'i',
  );
  const match = sql.match(regex);
  if (!match) {
    throw new Error(`Table definition not found for ${tableName}`);
  }
  return match[1];
}

function extractFunctionBlock(sql: string, fnName: string): string {
  const escaped = fnName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(
    `CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+(?:public\\.)?${escaped}\\s*\\([\\s\\S]*?\\$\\$;`,
    'i',
  );
  const match = sql.match(regex);
  if (!match) {
    throw new Error(`Function definition not found for ${fnName}`);
  }
  return match[0];
}

// ============================================================================
// Simulator Kebijakan RLS, Storage, Trigger & RPC (Fase U0)
// ============================================================================

type ActorRole = 'anon' | 'authenticated';

interface SimActor {
  role: ActorRole;
  uid: string | null;
  email: string | null;
  emailVerified: boolean;
}

type LifecycleStatus =
  | 'unggahan'
  | 'terproses'
  | 'kandidat'
  | 'tervalidasi'
  | 'aktif'
  | 'ditolak'
  | 'dicabut';

type ConsentTier = 'private_only' | 'internal_calibration' | 'internal_plus_aggregate';
type CandidateStatus = 'kandidat' | 'tervalidasi' | 'aktif' | 'ditolak' | 'dicabut';
type AssignedSplit = 'kalibrasi' | 'uji';

interface RabUploadRow {
  id: string;
  owner_id: string;
  file_name: string | null;
  file_format: 'csv' | 'xlsx' | 'pdf' | 'pdf_ocr';
  file_size_bytes: number;
  raw_storage_bucket: string;
  raw_storage_path: string | null;
  lifecycle_status: LifecycleStatus;
}

interface RabUploadItemRow {
  id: string;
  upload_id: string;
  owner_id: string;
  row_index: number;
  row_kind: 'section_header' | 'item' | 'subtotal' | 'overhead' | 'ppn' | 'grand_total' | 'note';
  raw_description: string;
  confidence_band: 'tinggi' | 'sedang' | 'rendah' | 'unmapped';
}

interface RabUploadAnalysisRow {
  id: string;
  upload_id: string;
  owner_id: string;
  engine_total: number;
  user_total: number;
  report_payload: Record<string, unknown>;
  honest_disclaimer: Record<string, unknown>;
}

interface RabCorpusConsentRow {
  id: string;
  upload_id: string;
  owner_id: string;
  opted_in: boolean;
  consent_tier: ConsentTier;
  separated_from_tos: boolean;
  consent_text_version: string;
  legal_review_status: string;
  consented_at: string | null;
  revoked_at: string | null;
  revocation_reason: string | null;
}

interface RabCorpusCandidateRow {
  id: string;
  case_id: string;
  upload_id: string | null;
  owner_id: string;
  consent_id: string;
  consent_tier: 'internal_calibration' | 'internal_plus_aggregate';
  status: CandidateStatus;
  doc_type: 'rab_perencanaan' | 'realisasi_lapangan';
  assigned_split: AssignedSplit;
  split_hash: string;
  content_fingerprint: string;
  lokasi_kab_kota: string;
  provinsi: string;
  tahun_harga: number;
  luas_bangunan_m2: number;
  anonymized_payload: Record<string, unknown>;
  pii_leak_count: number;
  validation_passed: boolean;
  moderated_by: string | null;
  moderation_note: string | null;
  moderated_at: string | null;
}

interface RabCorpusAuditLogRow {
  id: string;
  actor_user_id: string | null;
  actor_role: 'owner' | 'super_admin' | 'system_trigger';
  action: string;
  target_table: string;
  target_id: string | null;
  candidate_case_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

interface StorageObjectRow {
  bucket_id: string;
  name: string;
  content: string;
}

class RabUploadRlsSimulator {
  private uploads: RabUploadRow[] = [];
  private items: RabUploadItemRow[] = [];
  private analyses: RabUploadAnalysisRow[] = [];
  private consents: RabCorpusConsentRow[] = [];
  private candidates: RabCorpusCandidateRow[] = [];
  private auditLogs: RabCorpusAuditLogRow[] = [];
  private storageObjects: StorageObjectRow[] = [];
  private seq = 1;
  private moderationRpcActive = false;

  private nextUuid(prefix: string): string {
    const n = String(this.seq++).padStart(12, '0');
    return `${prefix}-0000-4000-8000-${n}`;
  }

  private assertAuthenticated(actor: SimActor): string {
    if (actor.role === 'anon' || !actor.uid) {
      throw new Error('permission denied: anon role has no table privileges');
    }
    return actor.uid;
  }

  private isSuperAdmin(actor: SimActor): boolean {
    return (
      actor.role === 'authenticated' &&
      (actor.email ?? '').trim().toLowerCase() === 'hanif.rullyant@gmail.com' &&
      actor.emailVerified === true
    );
  }

  private isConsentActive(consentId: string): boolean {
    const c = this.consents.find((row) => row.id === consentId);
    return Boolean(
      c &&
        c.opted_in === true &&
        c.revoked_at === null &&
        c.consent_tier !== 'private_only',
    );
  }

  // ---------------- Storage: rab-uploads-private ----------------
  private storageFolderOwner(objectName: string): string {
    return objectName.split('/')[0] ?? '';
  }

  storageUpload(actor: SimActor, objectName: string, content: string): StorageObjectRow {
    const uid = this.assertAuthenticated(actor);
    if (this.storageFolderOwner(objectName) !== uid) {
      throw new Error('new row violates row-level security policy for table "objects"');
    }
    const obj: StorageObjectRow = {
      bucket_id: 'rab-uploads-private',
      name: objectName,
      content,
    };
    this.storageObjects.push(obj);
    return { ...obj };
  }

  storageSelect(actor: SimActor, objectName?: string): StorageObjectRow[] {
    const uid = this.assertAuthenticated(actor);
    return this.storageObjects
      .filter(
        (obj) =>
          obj.bucket_id === 'rab-uploads-private' &&
          this.storageFolderOwner(obj.name) === uid &&
          (!objectName || obj.name === objectName),
      )
      .map((obj) => ({ ...obj }));
  }

  storageUpdate(actor: SimActor, objectName: string, content: string): StorageObjectRow {
    const uid = this.assertAuthenticated(actor);
    const idx = this.storageObjects.findIndex(
      (obj) =>
        obj.bucket_id === 'rab-uploads-private' &&
        obj.name === objectName &&
        this.storageFolderOwner(obj.name) === uid,
    );
    if (idx < 0) {
      throw new Error('new row violates row-level security policy for table "objects"');
    }
    this.storageObjects[idx] = { ...this.storageObjects[idx], content };
    return { ...this.storageObjects[idx] };
  }

  storageDelete(actor: SimActor, objectName: string): number {
    const uid = this.assertAuthenticated(actor);
    const before = this.storageObjects.length;
    this.storageObjects = this.storageObjects.filter(
      (obj) =>
        !(
          obj.bucket_id === 'rab-uploads-private' &&
          obj.name === objectName &&
          this.storageFolderOwner(obj.name) === uid
        ),
    );
    return before - this.storageObjects.length;
  }

  // ---------------- 1. rab_upload ----------------
  insertUpload(
    actor: SimActor,
    input: Partial<RabUploadRow> & Pick<RabUploadRow, 'file_format' | 'file_size_bytes'>,
  ): RabUploadRow {
    const uid = this.assertAuthenticated(actor);
    const ownerId = input.owner_id ?? uid;
    if (ownerId !== uid) {
      throw new Error('new row violates row-level security policy for table "rab_upload"');
    }
    if (input.file_size_bytes < 0) {
      throw new Error('violates check constraint "rab_upload_file_size_bytes_check"');
    }
    const row: RabUploadRow = {
      id: input.id ?? this.nextUuid('11111111'),
      owner_id: ownerId,
      file_name: input.file_name ?? 'rab-proyek.xlsx',
      file_format: input.file_format,
      file_size_bytes: input.file_size_bytes,
      raw_storage_bucket: input.raw_storage_bucket ?? 'rab-uploads-private',
      raw_storage_path: input.raw_storage_path ?? `${uid}/rab-proyek.xlsx`,
      lifecycle_status: input.lifecycle_status ?? 'unggahan',
    };
    this.uploads.push(row);
    return { ...row };
  }

  selectUploads(actor: SimActor): RabUploadRow[] {
    const uid = this.assertAuthenticated(actor);
    return this.uploads.filter((r) => r.owner_id === uid).map((r) => ({ ...r }));
  }

  updateUpload(actor: SimActor, id: string, patch: Partial<RabUploadRow>): number {
    const uid = this.assertAuthenticated(actor);
    let count = 0;
    this.uploads = this.uploads.map((r) => {
      if (r.id === id && r.owner_id === uid) {
        count++;
        return { ...r, ...patch, owner_id: patch.owner_id ?? r.owner_id };
      }
      return r;
    });
    return count;
  }

  deleteUpload(actor: SimActor, id: string): number {
    const uid = this.assertAuthenticated(actor);
    const before = this.uploads.length;
    this.uploads = this.uploads.filter((r) => !(r.id === id && r.owner_id === uid));
    return before - this.uploads.length;
  }

  // ---------------- 2. rab_upload_item ----------------
  insertUploadItem(
    actor: SimActor,
    input: Partial<RabUploadItemRow> & Pick<RabUploadItemRow, 'upload_id' | 'raw_description'>,
  ): RabUploadItemRow {
    const uid = this.assertAuthenticated(actor);
    const ownerId = input.owner_id ?? uid;
    if (ownerId !== uid) {
      throw new Error('new row violates row-level security policy for table "rab_upload_item"');
    }
    const row: RabUploadItemRow = {
      id: input.id ?? this.nextUuid('22222222'),
      upload_id: input.upload_id,
      owner_id: ownerId,
      row_index: input.row_index ?? 1,
      row_kind: input.row_kind ?? 'item',
      raw_description: input.raw_description,
      confidence_band: input.confidence_band ?? 'tinggi',
    };
    this.items.push(row);
    return { ...row };
  }

  selectUploadItems(actor: SimActor): RabUploadItemRow[] {
    const uid = this.assertAuthenticated(actor);
    return this.items.filter((r) => r.owner_id === uid).map((r) => ({ ...r }));
  }

  updateUploadItem(actor: SimActor, id: string, patch: Partial<RabUploadItemRow>): number {
    const uid = this.assertAuthenticated(actor);
    let count = 0;
    this.items = this.items.map((r) => {
      if (r.id === id && r.owner_id === uid) {
        count++;
        return { ...r, ...patch };
      }
      return r;
    });
    return count;
  }

  // ---------------- 3. rab_upload_analysis ----------------
  insertUploadAnalysis(
    actor: SimActor,
    input: Partial<RabUploadAnalysisRow> & Pick<RabUploadAnalysisRow, 'upload_id' | 'engine_total' | 'user_total'>,
  ): RabUploadAnalysisRow {
    const uid = this.assertAuthenticated(actor);
    const ownerId = input.owner_id ?? uid;
    if (ownerId !== uid) {
      throw new Error('new row violates row-level security policy for table "rab_upload_analysis"');
    }
    const row: RabUploadAnalysisRow = {
      id: input.id ?? this.nextUuid('33333333'),
      upload_id: input.upload_id,
      owner_id: ownerId,
      engine_total: input.engine_total,
      user_total: input.user_total,
      report_payload: input.report_payload ?? {},
      honest_disclaimer: input.honest_disclaimer ?? { note: 'Estimasi deterministik' },
    };
    this.analyses.push(row);
    return { ...row };
  }

  selectUploadAnalyses(actor: SimActor): RabUploadAnalysisRow[] {
    const uid = this.assertAuthenticated(actor);
    return this.analyses.filter((r) => r.owner_id === uid).map((r) => ({ ...r }));
  }

  updateUploadAnalysis(actor: SimActor, id: string, patch: Partial<RabUploadAnalysisRow>): number {
    const uid = this.assertAuthenticated(actor);
    let count = 0;
    this.analyses = this.analyses.map((r) => {
      if (r.id === id && r.owner_id === uid) {
        count++;
        return { ...r, ...patch };
      }
      return r;
    });
    return count;
  }

  // ---------------- 4. rab_corpus_consent ----------------
  insertConsent(
    actor: SimActor,
    input: Partial<RabCorpusConsentRow> & Pick<RabCorpusConsentRow, 'upload_id'>,
  ): RabCorpusConsentRow {
    const uid = this.assertAuthenticated(actor);
    const ownerId = input.owner_id ?? uid;
    if (ownerId !== uid) {
      throw new Error('new row violates row-level security policy for table "rab_corpus_consent"');
    }
    const separatedFromTos = input.separated_from_tos ?? true;
    if (separatedFromTos !== true) {
      throw new Error('violates check constraint "rab_corpus_consent_separated_from_tos_check"');
    }
    if (this.consents.some((c) => c.upload_id === input.upload_id)) {
      throw new Error('duplicate key value violates unique constraint "rab_corpus_consent_upload_id_key"');
    }
    const row: RabCorpusConsentRow = {
      id: input.id ?? this.nextUuid('44444444'),
      upload_id: input.upload_id,
      owner_id: ownerId,
      opted_in: input.opted_in ?? false,
      consent_tier: input.consent_tier ?? 'private_only',
      separated_from_tos: separatedFromTos,
      consent_text_version: input.consent_text_version ?? 'v1-draft',
      legal_review_status: input.legal_review_status ?? 'DRAFT_BELUM_DITINJAU_HUKUM',
      consented_at: input.consented_at ?? null,
      revoked_at: input.revoked_at ?? null,
      revocation_reason: input.revocation_reason ?? null,
    };
    this.consents.push(row);
    return { ...row };
  }

  selectConsents(actor: SimActor): RabCorpusConsentRow[] {
    const uid = this.assertAuthenticated(actor);
    return this.consents.filter((r) => r.owner_id === uid).map((r) => ({ ...r }));
  }

  updateConsent(actor: SimActor, id: string, patch: Partial<RabCorpusConsentRow>): number {
    const uid = this.assertAuthenticated(actor);
    let count = 0;
    let revokedTriggered: RabCorpusConsentRow | null = null;
    let prevRevokedAt: string | null = null;

    this.consents = this.consents.map((r) => {
      if (r.id === id && r.owner_id === uid) {
        if (patch.separated_from_tos === false) {
          throw new Error('violates check constraint "rab_corpus_consent_separated_from_tos_check"');
        }
        prevRevokedAt = r.revoked_at;
        const updated = { ...r, ...patch };
        count++;
        if (updated.revoked_at !== null && prevRevokedAt === null) {
          revokedTriggered = updated;
        }
        return updated;
      }
      return r;
    });

    // Trigger: trg_rab_consent_revoke_cascade
    if (revokedTriggered) {
      const revoked = revokedTriggered as RabCorpusConsentRow;
      let candidatesRevoked = 0;
      let caseId: string | null = null;
      this.candidates = this.candidates.map((cand) => {
        if (cand.consent_id === revoked.id) {
          if (!caseId) caseId = cand.case_id;
          if (cand.status !== 'dicabut') {
            candidatesRevoked++;
            return { ...cand, status: 'dicabut' };
          }
        }
        return cand;
      });
      this.uploads = this.uploads.map((u) => {
        if (u.id === revoked.upload_id && u.lifecycle_status !== 'dicabut') {
          return { ...u, lifecycle_status: 'dicabut' };
        }
        return u;
      });
      this.auditLogs.push({
        id: this.nextUuid('66666666'),
        actor_user_id: uid,
        actor_role: 'system_trigger',
        action: 'consent_revoked_cascade',
        target_table: 'rab_corpus_consent',
        target_id: revoked.id,
        candidate_case_id: caseId,
        details: {
          upload_id: revoked.upload_id,
          revoked_at: revoked.revoked_at,
          revocation_reason: revoked.revocation_reason,
          candidates_revoked: candidatesRevoked,
        },
        created_at: new Date().toISOString(),
      });
    }

    return count;
  }

  // ---------------- 5. rab_corpus_candidate ----------------
  private runGuardAktifTrigger(row: RabCorpusCandidateRow): void {
    if (row.pii_leak_count !== 0) {
      throw new Error('violates check constraint "rab_corpus_candidate_pii_leak_count_check"');
    }
    if (row.luas_bangunan_m2 <= 0) {
      throw new Error('violates check constraint "rab_corpus_candidate_luas_bangunan_m2_check"');
    }
    if (row.status === 'aktif') {
      if (!row.validation_passed) {
        throw new Error('kandidat_belum_lolos_validasi');
      }
      if (row.pii_leak_count > 0) {
        throw new Error('kandidat_terdeteksi_pii_leak');
      }
      if (!this.isConsentActive(row.consent_id)) {
        throw new Error('consent_tidak_aktif_atau_dicabut');
      }
    }
  }

  insertCandidate(
    actor: SimActor,
    input: Partial<RabCorpusCandidateRow> &
      Pick<
        RabCorpusCandidateRow,
        'case_id' | 'consent_id' | 'consent_tier' | 'assigned_split' | 'split_hash' | 'content_fingerprint'
      >,
  ): RabCorpusCandidateRow {
    const uid = this.assertAuthenticated(actor);
    const ownerId = input.owner_id ?? uid;
    if (ownerId !== uid) {
      throw new Error('new row violates row-level security policy for table "rab_corpus_candidate"');
    }
    const row: RabCorpusCandidateRow = {
      id: input.id ?? this.nextUuid('55555555'),
      case_id: input.case_id,
      upload_id: input.upload_id ?? null,
      owner_id: ownerId,
      consent_id: input.consent_id,
      consent_tier: input.consent_tier,
      status: input.status ?? 'kandidat',
      doc_type: input.doc_type ?? 'rab_perencanaan',
      assigned_split: input.assigned_split,
      split_hash: input.split_hash,
      content_fingerprint: input.content_fingerprint,
      lokasi_kab_kota: input.lokasi_kab_kota ?? 'Kota Bandung',
      provinsi: input.provinsi ?? 'Jawa Barat',
      tahun_harga: input.tahun_harga ?? 2026,
      luas_bangunan_m2: input.luas_bangunan_m2 ?? 120,
      anonymized_payload: input.anonymized_payload ?? { items: [] },
      pii_leak_count: input.pii_leak_count ?? 0,
      validation_passed: input.validation_passed ?? false,
      moderated_by: input.moderated_by ?? null,
      moderation_note: input.moderation_note ?? null,
      moderated_at: input.moderated_at ?? null,
    };
    this.runGuardAktifTrigger(row);
    this.candidates.push(row);
    return { ...row };
  }

  selectCandidates(actor: SimActor): RabCorpusCandidateRow[] {
    const uid = this.assertAuthenticated(actor);
    const superAdmin = this.isSuperAdmin(actor);
    return this.candidates
      .filter((r) => {
        if (r.owner_id === uid) return true;
        if (
          superAdmin &&
          ['kandidat', 'tervalidasi', 'aktif', 'ditolak'].includes(r.status) &&
          this.isConsentActive(r.consent_id)
        ) {
          return true;
        }
        return false;
      })
      .map((r) => ({ ...r }));
  }

  updateCandidateDirect(
    actor: SimActor,
    id: string,
    patch: Partial<RabCorpusCandidateRow>,
  ): number {
    const uid = this.assertAuthenticated(actor);
    const superAdmin = this.isSuperAdmin(actor);
    let count = 0;

    this.candidates = this.candidates.map((oldRow) => {
      const canOwnerUpdate = oldRow.owner_id === uid;
      const canAdminModerateUpdate =
        superAdmin &&
        this.moderationRpcActive &&
        ['kandidat', 'tervalidasi', 'aktif', 'ditolak'].includes(oldRow.status) &&
        this.isConsentActive(oldRow.consent_id);

      if (!canOwnerUpdate && !canAdminModerateUpdate) {
        return oldRow;
      }

      const nextRow: RabCorpusCandidateRow = { ...oldRow, ...patch };

      if (!canOwnerUpdate && canAdminModerateUpdate) {
        if (!['aktif', 'ditolak'].includes(nextRow.status)) {
          throw new Error('new row violates row-level security policy for table "rab_corpus_candidate"');
        }
      }

      // Trigger: trg_rab_corpus_candidate_immutable_split
      if (
        nextRow.assigned_split !== oldRow.assigned_split ||
        nextRow.split_hash !== oldRow.split_hash
      ) {
        throw new Error('assigned_split_dan_split_hash_immutable');
      }

      // Trigger: trg_rab_corpus_candidate_guard_aktif
      this.runGuardAktifTrigger(nextRow);
      count++;
      return nextRow;
    });

    return count;
  }

  // ---------------- 6. rab_corpus_audit_log ----------------
  insertAuditLog(
    actor: SimActor,
    input: Omit<RabCorpusAuditLogRow, 'id' | 'created_at'>,
  ): RabCorpusAuditLogRow {
    const uid = this.assertAuthenticated(actor);
    const superAdmin = this.isSuperAdmin(actor);
    if (input.actor_user_id !== uid && !superAdmin) {
      throw new Error('new row violates row-level security policy for table "rab_corpus_audit_log"');
    }
    if (input.actor_role === 'super_admin' && !superAdmin) {
      throw new Error('new row violates row-level security policy for table "rab_corpus_audit_log"');
    }
    const row: RabCorpusAuditLogRow = {
      ...input,
      id: this.nextUuid('66666666'),
      created_at: new Date().toISOString(),
    };
    this.auditLogs.push(row);
    return { ...row };
  }

  selectAuditLogs(actor: SimActor): RabCorpusAuditLogRow[] {
    const uid = this.assertAuthenticated(actor);
    const superAdmin = this.isSuperAdmin(actor);
    return this.auditLogs
      .filter((r) => r.actor_user_id === uid || superAdmin)
      .map((r) => ({ ...r }));
  }

  updateAuditLog(_actor: SimActor): never {
    throw new Error('permission denied for table rab_corpus_audit_log (append-only)');
  }

  deleteAuditLog(_actor: SimActor): never {
    throw new Error('permission denied for table rab_corpus_audit_log (append-only)');
  }

  // ---------------- RPCs (SECURITY INVOKER) ----------------
  rpcAdminViewCandidate(actor: SimActor, candidateId: string): RabCorpusCandidateRow | null {
    const uid = this.assertAuthenticated(actor);
    if (!this.isSuperAdmin(actor)) {
      throw new Error('akses_ditolak');
    }
    const row = this.selectCandidates(actor).find(
      (c) =>
        c.id === candidateId &&
        ['kandidat', 'tervalidasi', 'aktif', 'ditolak'].includes(c.status) &&
        this.isConsentActive(c.consent_id),
    );
    if (!row) {
      return null;
    }
    this.insertAuditLog(actor, {
      actor_user_id: uid,
      actor_role: 'super_admin',
      action: 'admin_view_candidate',
      target_table: 'rab_corpus_candidate',
      target_id: row.id,
      candidate_case_id: row.case_id,
      details: {
        status: row.status,
        consent_tier: row.consent_tier,
        assigned_split: row.assigned_split,
      },
    });
    return { ...row };
  }

  rpcAdminModerateCandidate(
    actor: SimActor,
    candidateId: string,
    decision: 'aktif' | 'ditolak',
    note?: string,
  ): RabCorpusCandidateRow {
    const uid = this.assertAuthenticated(actor);
    if (!this.isSuperAdmin(actor)) {
      throw new Error('akses_ditolak');
    }
    const existing = this.selectCandidates(actor).find(
      (c) =>
        c.id === candidateId &&
        ['kandidat', 'tervalidasi', 'aktif', 'ditolak'].includes(c.status) &&
        this.isConsentActive(c.consent_id),
    );
    if (!existing) {
      throw new Error('kandidat_tidak_ditemukan_atau_consent_dicabut');
    }
    if (decision === 'aktif') {
      if (existing.status !== 'tervalidasi') {
        throw new Error('transisi_status_tidak_valid: hanya tervalidasi->aktif yang diizinkan');
      }
      if (!existing.validation_passed || existing.pii_leak_count > 0) {
        throw new Error('kandidat_tidak_memenuhi_syarat_aktif');
      }
    } else if (!['kandidat', 'tervalidasi'].includes(existing.status)) {
      throw new Error('transisi_status_tidak_valid: hanya kandidat/tervalidasi->ditolak yang diizinkan');
    }

    this.moderationRpcActive = true;
    try {
      const updatedCount = this.updateCandidateDirect(actor, candidateId, {
        status: decision,
        moderated_by: uid,
        moderation_note: note ?? null,
        moderated_at: new Date().toISOString(),
      });
      if (updatedCount !== 1) {
        throw new Error('gagal_memperbarui_kandidat');
      }
    } finally {
      this.moderationRpcActive = false;
    }

    const updated = this.candidates.find((c) => c.id === candidateId)!;
    this.insertAuditLog(actor, {
      actor_user_id: uid,
      actor_role: 'super_admin',
      action: decision === 'aktif' ? 'admin_moderate_aktif' : 'admin_moderate_ditolak',
      target_table: 'rab_corpus_candidate',
      target_id: updated.id,
      candidate_case_id: updated.case_id,
      details: {
        previous_status: existing.status,
        new_status: updated.status,
        moderation_note: updated.moderation_note,
      },
    });
    return { ...updated };
  }
}

// ============================================================================
// SUITE 1: Verifikasi Kelengkapan SQL Migrasi & Skrip Verifikasi Read-Only
// ============================================================================

describe('Fase U0 SQL Migration & Read-Only Verify Script Completeness', () => {
  const tables = [
    'rab_upload',
    'rab_upload_item',
    'rab_upload_analysis',
    'rab_corpus_consent',
    'rab_corpus_candidate',
    'rab_corpus_audit_log',
  ];

  it('mendefinisikan 6 tabel utama beserta constraint inti', () => {
    for (const table of tables) {
      const block = extractTableBlock(MIGRATION_SQL, table);
      expect(block.length).toBeGreaterThan(20);
    }

    const rabUpload = extractTableBlock(MIGRATION_SQL, 'rab_upload');
    expect(rabUpload).toContain("CHECK (file_format IN ('csv', 'xlsx', 'pdf', 'pdf_ocr'))");
    expect(rabUpload).toContain('CHECK (file_size_bytes >= 0)');
    expect(rabUpload).toContain("DEFAULT 'rab-uploads-private'");
    expect(rabUpload).toContain(
      "CHECK (lifecycle_status IN ('unggahan', 'terproses', 'kandidat', 'tervalidasi', 'aktif', 'ditolak', 'dicabut'))",
    );

    const rabUploadItem = extractTableBlock(MIGRATION_SQL, 'rab_upload_item');
    expect(rabUploadItem).toContain('REFERENCES public.rab_upload(id) ON DELETE CASCADE');
    expect(rabUploadItem).toContain(
      "CHECK (row_kind IN ('section_header', 'item', 'subtotal', 'overhead', 'ppn', 'grand_total', 'note'))",
    );
    expect(rabUploadItem).toContain(
      "CHECK (confidence_band IN ('tinggi', 'sedang', 'rendah', 'unmapped'))",
    );

    const rabUploadAnalysis = extractTableBlock(MIGRATION_SQL, 'rab_upload_analysis');
    expect(rabUploadAnalysis).toContain('report_payload JSONB NOT NULL');
    expect(rabUploadAnalysis).toContain('honest_disclaimer JSONB NOT NULL');

    const rabConsent = extractTableBlock(MIGRATION_SQL, 'rab_corpus_consent');
    expect(rabConsent).toContain('opted_in BOOLEAN NOT NULL DEFAULT false');
    expect(rabConsent).toContain("consent_tier TEXT NOT NULL DEFAULT 'private_only'");
    expect(rabConsent).toContain(
      "CHECK (consent_tier IN ('private_only', 'internal_calibration', 'internal_plus_aggregate'))",
    );
    expect(rabConsent).toContain('separated_from_tos BOOLEAN NOT NULL DEFAULT true');
    expect(rabConsent).toContain('CHECK (separated_from_tos = true)');
    expect(rabConsent).toContain("DEFAULT 'DRAFT_BELUM_DITINJAU_HUKUM'");
    expect(rabConsent).toContain('UNIQUE (upload_id)');

    const rabCandidate = extractTableBlock(MIGRATION_SQL, 'rab_corpus_candidate');
    expect(rabCandidate).toContain('case_id TEXT UNIQUE NOT NULL');
    expect(rabCandidate).toContain("CHECK (consent_tier IN ('internal_calibration', 'internal_plus_aggregate'))");
    expect(rabCandidate).toContain(
      "CHECK (status IN ('kandidat', 'tervalidasi', 'aktif', 'ditolak', 'dicabut'))",
    );
    expect(rabCandidate).toContain("CHECK (doc_type IN ('rab_perencanaan', 'realisasi_lapangan'))");
    expect(rabCandidate).toContain("CHECK (assigned_split IN ('kalibrasi', 'uji'))");
    expect(rabCandidate).toContain('CHECK (luas_bangunan_m2 > 0)');
    expect(rabCandidate).toContain('pii_leak_count INT NOT NULL DEFAULT 0 CHECK (pii_leak_count = 0)');

    const rabAuditLog = extractTableBlock(MIGRATION_SQL, 'rab_corpus_audit_log');
    expect(rabAuditLog).toContain(
      "CHECK (actor_role IN ('owner', 'super_admin', 'system_trigger'))",
    );
  });

  it('mengaktifkan RLS dan mencabut hak akses anon pada semua 6 tabel', () => {
    for (const table of tables) {
      expect(MIGRATION_SQL).toMatch(
        new RegExp(`ALTER\\s+TABLE\\s+public\\.${table}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY;`, 'i'),
      );
      expect(MIGRATION_SQL).toMatch(
        new RegExp(`REVOKE\\s+ALL\\s+ON\\s+public\\.${table}\\s+FROM\\s+anon;`, 'i'),
      );
    }
    expect(MIGRATION_SQL).toMatch(
      /REVOKE\s+UPDATE,\s*DELETE\s+ON\s+public\.rab_corpus_audit_log\s+FROM\s+authenticated;/i,
    );
  });

  it('mengkonfigurasi bucket privat rab-uploads-private (15MB) & RLS storage.objects owner-only tanpa super admin', () => {
    expect(MIGRATION_SQL).toContain("'rab-uploads-private'");
    expect(MIGRATION_SQL).toContain('15728640');
    expect(MIGRATION_SQL).toContain('text/csv');
    expect(MIGRATION_SQL).toContain('application/vnd.ms-excel');
    expect(MIGRATION_SQL).toContain(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(MIGRATION_SQL).toContain('application/pdf');

    for (const op of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
      const regex = new RegExp(
        `CREATE\\s+POLICY\\s+rab_uploads_private_${op.toLowerCase()}[\\s\\S]*?FOR\\s+${op}[\\s\\S]*?\\(storage\\.foldername\\(name\\)\\)\\[1\\]\\s*=\\s*auth\\.uid\\(\\)::text`,
        'i',
      );
      const match = MIGRATION_SQL.match(regex);
      expect(match).not.toBeNull();
      expect(match![0].toLowerCase()).not.toContain('is_super_admin');
    }
  });

  it('mendefinisikan 3 trigger invariant DB dan 2 RPC SECURITY INVOKER dengan pencabutan anon', () => {
    expect(MIGRATION_SQL).toContain('TRIGGER trg_rab_corpus_candidate_immutable_split');
    expect(MIGRATION_SQL).toContain('TRIGGER trg_rab_corpus_candidate_guard_aktif');
    expect(MIGRATION_SQL).toContain('TRIGGER trg_rab_consent_revoke_cascade');

    const viewRpc = extractFunctionBlock(MIGRATION_SQL, 'admin_view_rab_corpus_candidate');
    expect(viewRpc).toContain('SECURITY INVOKER');
    expect(viewRpc).not.toContain('SECURITY DEFINER');
    expect(viewRpc).toContain('is_super_admin()');
    expect(viewRpc).toContain('INSERT INTO public.rab_corpus_audit_log');

    const modRpc = extractFunctionBlock(MIGRATION_SQL, 'admin_moderate_rab_corpus_candidate');
    expect(modRpc).toContain('SECURITY INVOKER');
    expect(modRpc).not.toContain('SECURITY DEFINER');
    expect(modRpc).toContain('is_super_admin()');
    expect(modRpc).toContain('INSERT INTO public.rab_corpus_audit_log');

    expect(MIGRATION_SQL).toMatch(
      /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.admin_view_rab_corpus_candidate\(UUID\)\s+FROM\s+PUBLIC,\s*anon;/i,
    );
    expect(MIGRATION_SQL).toMatch(
      /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.admin_moderate_rab_corpus_candidate\(UUID,\s*TEXT,\s*TEXT\)\s+FROM\s+PUBLIC,\s*anon;/i,
    );
  });

  it('memastikan scripts/verify-rab-upload-schema.sql murni baca-saja dan memeriksa seluruh artefak Fase U0', () => {
    const cleanSql = stripSqlCommentsAndLiterals(VERIFY_SQL);
    expect(cleanSql).not.toMatch(
      /\b(INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|GRANT|REVOKE|TRUNCATE)\b/i,
    );
    const statements = cleanSql
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    expect(statements.length).toBeGreaterThanOrEqual(5);
    for (const stmt of statements) {
      expect(stmt).toMatch(/^(WITH|SELECT)\b/i);
    }

    for (const table of tables) {
      expect(VERIFY_SQL).toContain(`'${table}'`);
    }
    expect(VERIFY_SQL).toContain('relrowsecurity');
    expect(VERIFY_SQL).toContain('pg_policies');
    expect(VERIFY_SQL).toContain('trg_rab_corpus_candidate_immutable_split');
    expect(VERIFY_SQL).toContain('trg_rab_corpus_candidate_guard_aktif');
    expect(VERIFY_SQL).toContain('trg_rab_consent_revoke_cascade');
    expect(VERIFY_SQL).toContain('admin_view_rab_corpus_candidate');
    expect(VERIFY_SQL).toContain('admin_moderate_rab_corpus_candidate');
    expect(VERIFY_SQL).toContain("'rab-uploads-private'");
    expect(VERIFY_SQL).toContain('has_table_privilege');
    expect(VERIFY_SQL).toContain('has_function_privilege');
  });
});

// ============================================================================
// SUITE 2: Simulasi Isolasi Lintas Pengguna, Privasi Admin, Trigger & RPC
// ============================================================================

describe('Fase U0 RLS, Storage, Trigger & RPC Isolation Simulator', () => {
  const anon: SimActor = {
    role: 'anon',
    uid: null,
    email: null,
    emailVerified: false,
  };
  const userA: SimActor = {
    role: 'authenticated',
    uid: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    email: 'user.a@kontraktor.id',
    emailVerified: true,
  };
  const userB: SimActor = {
    role: 'authenticated',
    uid: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    email: 'user.b@arsitek.id',
    emailVerified: true,
  };
  const superAdmin: SimActor = {
    role: 'authenticated',
    uid: '99999999-9999-4999-8999-999999999999',
    email: 'hanif.rullyant@gmail.com',
    emailVerified: true,
  };
  const unverifiedSuperAdmin: SimActor = {
    role: 'authenticated',
    uid: '88888888-8888-4888-8888-888888888888',
    email: 'hanif.rullyant@gmail.com',
    emailVerified: false,
  };

  function seedUserBPrivateWorkspace(sim: RabUploadRlsSimulator) {
    const upload = sim.insertUpload(userB, {
      file_name: 'rab-user-b.xlsx',
      file_format: 'xlsx',
      file_size_bytes: 20480,
      raw_storage_path: `${userB.uid}/rab-user-b.xlsx`,
    });
    sim.storageUpload(userB, `${userB.uid}/rab-user-b.xlsx`, 'binary-b');
    const item = sim.insertUploadItem(userB, {
      upload_id: upload.id,
      raw_description: 'Pekerjaan Pondasi Batu Kali',
    });
    const analysis = sim.insertUploadAnalysis(userB, {
      upload_id: upload.id,
      engine_total: 150_000_000,
      user_total: 162_000_000,
    });
    const consent = sim.insertConsent(userB, {
      upload_id: upload.id,
      opted_in: false,
      consent_tier: 'private_only',
    });
    return { upload, item, analysis, consent };
  }

  it('menolak anon pada seluruh 6 tabel, bucket storage, dan RPC', () => {
    const sim = new RabUploadRlsSimulator();
    seedUserBPrivateWorkspace(sim);

    expect(() => sim.selectUploads(anon)).toThrow(/permission denied/);
    expect(() => sim.selectUploadItems(anon)).toThrow(/permission denied/);
    expect(() => sim.selectUploadAnalyses(anon)).toThrow(/permission denied/);
    expect(() => sim.selectConsents(anon)).toThrow(/permission denied/);
    expect(() => sim.selectCandidates(anon)).toThrow(/permission denied/);
    expect(() => sim.selectAuditLogs(anon)).toThrow(/permission denied/);
    expect(() => sim.storageSelect(anon)).toThrow(/permission denied/);
    expect(() => sim.rpcAdminViewCandidate(anon, 'any-id')).toThrow(/permission denied/);
  });

  it('mengisolasi penuh userA dari seluruh data userB di 6 tabel & bucket rab-uploads-private', () => {
    const sim = new RabUploadRlsSimulator();
    const b = seedUserBPrivateWorkspace(sim);

    const consentBOpted = sim.insertUpload(userB, {
      file_format: 'csv',
      file_size_bytes: 1024,
    });
    const consentB = sim.insertConsent(userB, {
      upload_id: consentBOpted.id,
      opted_in: true,
      consent_tier: 'internal_calibration',
      consented_at: '2026-12-07T01:00:00Z',
    });
    const candB = sim.insertCandidate(userB, {
      case_id: 'CASE-B-001',
      upload_id: consentBOpted.id,
      consent_id: consentB.id,
      consent_tier: 'internal_calibration',
      assigned_split: 'kalibrasi',
      split_hash: 'hash-b-001',
      content_fingerprint: 'fp-b-001',
    });
    sim.insertAuditLog(userB, {
      actor_user_id: userB.uid,
      actor_role: 'owner',
      action: 'consent_opted_in',
      target_table: 'rab_corpus_consent',
      target_id: consentB.id,
      candidate_case_id: candB.case_id,
      details: {},
    });

    // userA tidak bisa membaca data userB di 6 tabel maupun bucket
    expect(sim.selectUploads(userA)).toHaveLength(0);
    expect(sim.selectUploadItems(userA)).toHaveLength(0);
    expect(sim.selectUploadAnalyses(userA)).toHaveLength(0);
    expect(sim.selectConsents(userA)).toHaveLength(0);
    expect(sim.selectCandidates(userA)).toHaveLength(0);
    expect(sim.selectAuditLogs(userA)).toHaveLength(0);
    expect(sim.storageSelect(userA)).toHaveLength(0);

    // userA tidak bisa menyisipkan dengan owner_id = userB atau folder userB
    expect(() =>
      sim.insertUpload(userA, {
        owner_id: userB.uid!,
        file_format: 'pdf',
        file_size_bytes: 100,
      }),
    ).toThrow(/row-level security/);
    expect(() => sim.storageUpload(userA, `${userB.uid}/hack.pdf`, 'x')).toThrow(
      /row-level security/,
    );

    // userA tidak bisa mengubah/menghapus baris maupun file milik userB
    expect(sim.updateUpload(userA, b.upload.id, { file_name: 'hijacked.xlsx' })).toBe(0);
    expect(sim.deleteUpload(userA, b.upload.id)).toBe(0);
    expect(sim.updateUploadItem(userA, b.item.id, { raw_description: 'hijack' })).toBe(0);
    expect(sim.updateUploadAnalysis(userA, b.analysis.id, { user_total: 1 })).toBe(0);
    expect(sim.updateConsent(userA, b.consent.id, { opted_in: true })).toBe(0);
    expect(sim.updateCandidateDirect(userA, candB.id, { status: 'ditolak' })).toBe(0);
    expect(() => sim.storageUpdate(userA, `${userB.uid}/rab-user-b.xlsx`, 'hijack')).toThrow(
      /row-level security/,
    );
    expect(sim.storageDelete(userA, `${userB.uid}/rab-user-b.xlsx`)).toBe(0);
  });

  it('menolak separated_from_tos = false dan menetapkan default opt-in mati (U2/U3)', () => {
    const sim = new RabUploadRlsSimulator();
    const u = sim.insertUpload(userA, {
      file_format: 'csv',
      file_size_bytes: 512,
    });

    const defaultConsent = sim.insertConsent(userA, { upload_id: u.id });
    expect(defaultConsent.opted_in).toBe(false);
    expect(defaultConsent.consent_tier).toBe('private_only');
    expect(defaultConsent.separated_from_tos).toBe(true);
    expect(defaultConsent.legal_review_status).toBe('DRAFT_BELUM_DITINJAU_HUKUM');

    const u2 = sim.insertUpload(userA, {
      file_format: 'xlsx',
      file_size_bytes: 512,
    });
    expect(() =>
      sim.insertConsent(userA, {
        upload_id: u2.id,
        separated_from_tos: false,
      }),
    ).toThrow(/separated_from_tos/);
  });

  it('memblokir superAdmin dari rab_upload/storage privat serta kandidat non-opt-in/private_only', () => {
    const sim = new RabUploadRlsSimulator();
    const u = sim.insertUpload(userA, {
      file_name: 'rahasia-klien.pdf',
      file_format: 'pdf',
      file_size_bytes: 4096,
      raw_storage_path: `${userA.uid}/rahasia-klien.pdf`,
    });
    sim.storageUpload(userA, `${userA.uid}/rahasia-klien.pdf`, 'pdf-raw');
    sim.insertUploadItem(userA, {
      upload_id: u.id,
      raw_description: 'Item privat',
    });
    sim.insertUploadAnalysis(userA, {
      upload_id: u.id,
      engine_total: 100_000_000,
      user_total: 105_000_000,
    });
    const consent = sim.insertConsent(userA, {
      upload_id: u.id,
      opted_in: false,
      consent_tier: 'private_only',
    });

    // Super admin tidak pernah melihat unggahan privat, item, analisis, consent, atau berkas mentah
    expect(sim.selectUploads(superAdmin)).toHaveLength(0);
    expect(sim.selectUploadItems(superAdmin)).toHaveLength(0);
    expect(sim.selectUploadAnalyses(superAdmin)).toHaveLength(0);
    expect(sim.selectConsents(superAdmin)).toHaveLength(0);
    expect(sim.storageSelect(superAdmin)).toHaveLength(0);

    // Bahkan jika ada baris kandidat terhubung ke consent yang opted_in = false, superAdmin tidak melihatnya
    const cand = sim.insertCandidate(userA, {
      case_id: 'CASE-A-001',
      upload_id: u.id,
      consent_id: consent.id,
      consent_tier: 'internal_calibration',
      assigned_split: 'kalibrasi',
      split_hash: 'split-hash-1',
      content_fingerprint: 'fp-1',
    });
    expect(sim.selectCandidates(superAdmin)).toHaveLength(0);
    expect(sim.rpcAdminViewCandidate(superAdmin, cand.id)).toBeNull();
  });

  it('menegakkan immutabilitas assigned_split/split_hash dan guard status aktif', () => {
    const sim = new RabUploadRlsSimulator();
    const u = sim.insertUpload(userA, {
      file_format: 'xlsx',
      file_size_bytes: 8192,
    });
    const consent = sim.insertConsent(userA, {
      upload_id: u.id,
      opted_in: true,
      consent_tier: 'internal_plus_aggregate',
      consented_at: '2026-12-07T01:10:00Z',
    });

    // Tidak boleh membuat kandidat dengan pii_leak_count > 0
    expect(() =>
      sim.insertCandidate(userA, {
        case_id: 'CASE-PII',
        upload_id: u.id,
        consent_id: consent.id,
        consent_tier: 'internal_plus_aggregate',
        assigned_split: 'uji',
        split_hash: 'hash-pii',
        content_fingerprint: 'fp-pii',
        pii_leak_count: 1,
      }),
    ).toThrow(/pii_leak_count/);

    const cand = sim.insertCandidate(userA, {
      case_id: 'CASE-A-002',
      upload_id: u.id,
      consent_id: consent.id,
      consent_tier: 'internal_plus_aggregate',
      assigned_split: 'kalibrasi',
      split_hash: 'hash-immutable',
      content_fingerprint: 'fp-a-002',
      validation_passed: false,
    });

    // Split dan hash tidak boleh diubah setelah tercatat
    expect(() =>
      sim.updateCandidateDirect(userA, cand.id, { assigned_split: 'uji' }),
    ).toThrow(/immutable/);
    expect(() =>
      sim.updateCandidateDirect(userA, cand.id, { split_hash: 'hash-baru' }),
    ).toThrow(/immutable/);

    // Tidak boleh masuk status 'aktif' sebelum validation_passed = true
    expect(() =>
      sim.updateCandidateDirect(userA, cand.id, { status: 'aktif' }),
    ).toThrow(/kandidat_belum_lolos_validasi/);
  });

  it('mewajibkan RPC moderasi superAdmin + audit log, serta langsung mencabut akses saat revoked_at diisi', () => {
    const sim = new RabUploadRlsSimulator();
    const u = sim.insertUpload(userA, {
      file_format: 'xlsx',
      file_size_bytes: 12000,
      lifecycle_status: 'tervalidasi',
    });
    const consent = sim.insertConsent(userA, {
      upload_id: u.id,
      opted_in: true,
      consent_tier: 'internal_calibration',
      consented_at: '2026-12-07T01:15:00Z',
    });
    const cand = sim.insertCandidate(userA, {
      case_id: 'CASE-A-003',
      upload_id: u.id,
      consent_id: consent.id,
      consent_tier: 'internal_calibration',
      status: 'tervalidasi',
      assigned_split: 'kalibrasi',
      split_hash: 'hash-a-003',
      content_fingerprint: 'fp-a-003',
      validation_passed: true,
      pii_leak_count: 0,
    });

    // Non-admin & unverified admin ditolak pada RPC
    expect(() => sim.rpcAdminViewCandidate(userA, cand.id)).toThrow(/akses_ditolak/);
    expect(() => sim.rpcAdminViewCandidate(unverifiedSuperAdmin, cand.id)).toThrow(
      /akses_ditolak/,
    );
    expect(() =>
      sim.rpcAdminModerateCandidate(userA, cand.id, 'aktif', 'coba-bypass'),
    ).toThrow(/akses_ditolak/);

    // Super admin tidak boleh langsung UPDATE SQL bebas tanpa RPC moderasi
    expect(sim.updateCandidateDirect(superAdmin, cand.id, { status: 'aktif' })).toBe(0);

    // Super admin melihat kandidat lewat RPC -> tercatat di audit log
    const viewed = sim.rpcAdminViewCandidate(superAdmin, cand.id);
    expect(viewed?.case_id).toBe('CASE-A-003');
    expect(
      sim
        .selectAuditLogs(superAdmin)
        .some((log) => log.action === 'admin_view_candidate' && log.target_id === cand.id),
    ).toBe(true);

    // Super admin memoderasi tervalidasi -> aktif lewat RPC -> tercatat di audit log
    const moderated = sim.rpcAdminModerateCandidate(
      superAdmin,
      cand.id,
      'aktif',
      'Lolos audit agregat',
    );
    expect(moderated.status).toBe('aktif');
    expect(moderated.moderated_by).toBe(superAdmin.uid);
    expect(
      sim
        .selectAuditLogs(superAdmin)
        .some((log) => log.action === 'admin_moderate_aktif' && log.target_id === cand.id),
    ).toBe(true);

    // Audit log append-only: tidak bisa diubah/dihapus siapa pun
    expect(() => sim.updateAuditLog(superAdmin)).toThrow(/append-only/);
    expect(() => sim.deleteAuditLog(userA)).toThrow(/append-only/);

    // User A mencabut persetujuan (revoked_at diisi) -> cascade otomatis ke candidate, upload, & audit log
    sim.updateConsent(userA, consent.id, {
      revoked_at: '2026-12-07T02:00:00Z',
      revocation_reason: 'Pengguna menarik kontribusi',
    });

    const ownerUploads = sim.selectUploads(userA);
    expect(ownerUploads[0].lifecycle_status).toBe('dicabut');

    const ownerCands = sim.selectCandidates(userA);
    expect(ownerCands[0].status).toBe('dicabut');

    // Super admin langsung kehilangan akses ke kandidat yang dicabut
    expect(sim.selectCandidates(superAdmin)).toHaveLength(0);
    expect(sim.rpcAdminViewCandidate(superAdmin, cand.id)).toBeNull();
    expect(() =>
      sim.rpcAdminModerateCandidate(superAdmin, cand.id, 'ditolak', 'terlambat'),
    ).toThrow(/kandidat_tidak_ditemukan_atau_consent_dicabut/);

    // Cascade pencabutan tercatat pada audit log
    expect(
      sim
        .selectAuditLogs(userA)
        .some(
          (log) =>
            log.action === 'consent_revoked_cascade' &&
            log.actor_role === 'system_trigger' &&
            log.candidate_case_id === 'CASE-A-003',
        ),
    ).toBe(true);
  });
});
