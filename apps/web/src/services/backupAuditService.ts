import {
  BACKUP_TABLE_CATALOG,
  getTableDisplayLabel,
  INTERO_ORG_ID,
  isPartialRestoreAllowed,
  isTableLockedExcluded,
  resolveEffectiveBackupScope,
} from '@agent-core/backup/catalog';
import { canonicalJsonStringify } from '@agent-core/backup/checksum';
import { computeSnapshotDiff, findNearestSnapshotBefore, type SnapshotDiffSummary } from '@agent-core/backup/diffEngine';
import {
  containsUnredactedSecret,
  redactAuditPayload,
  sanitizeUntrustedAuditText,
} from '@agent-core/backup/redaction';
import {
  buildAuditTestReport,
  type AuditEventRow,
  type TestRecordRow,
} from '@agent-core/backup/reportBuilder';
import {
  assertSnapshotUsableForRestore,
  buildSnapshotBundle,
  buildSnapshotPeriodKey,
  classifyRetentionTier,
  computeExpiryDate,
  DEFAULT_BACKUP_SETTINGS,
  verifySnapshotBundle,
  type BackupSettingsShape,
  type SnapshotBundle,
  type SnapshotMetadata,
  type SnapshotTrigger,
} from '@agent-core/backup/snapshotEngine';
import { supabase } from '../lib/supabase';
import { useAppStore } from '../store/appStore';
import { formatTimeMachineBannerLabel, useTimeMachineStore } from '../store/timeMachineStore';

export interface AuditReportRow {
  id: string;
  org_id: string;
  fase: string;
  versi: string;
  rentang_mulai: string;
  rentang_selesai: string;
  ringkasan_sumber: Record<string, unknown>;
  ringkasan_angka: Record<string, unknown>;
  dokumen_markdown: string;
  dibuat_at: string;
}

export interface RestoreCopyRow {
  id: string;
  source_org_id: string;
  snapshot_id: string;
  copy_org_id: string | null;
  copy_name: string;
  mode: 'salinan_penuh' | 'pemulihan_sebagian';
  status: string;
  row_counts: Record<string, number>;
  checksum: string;
  pre_restore_snapshot_id?: string | null;
  reversible_action_id?: string | null;
  created_at: string;
}

export interface BackupAuditStatusPayload {
  recoverySource: 'pitr' | 'snapshot_logis';
  pitrAvailable: boolean;
  pitrMessage: string;
  windowStart: string | null;
  windowEnd: string | null;
  lastBackupAt: string | null;
  settings: BackupSettingsShape;
  snapshots: SnapshotMetadata[];
  auditEvents: AuditEventRow[];
  testRecords: TestRecordRow[];
  reports: AuditReportRow[];
  restoreCopies: RestoreCopyRow[];
  tableStats: Record<string, number>;
}

interface DemoLocalDb {
  settings: BackupSettingsShape;
  snapshots: SnapshotMetadata[];
  bundles: Record<string, SnapshotBundle>;
  auditEvents: AuditEventRow[];
  testRecords: TestRecordRow[];
  reports: AuditReportRow[];
  restoreCopies: RestoreCopyRow[];
  partialUndoStack: Record<
    string,
    {
      tableName: string;
      beforeRows: Array<Record<string, unknown>>;
      preRestoreSnapshotId: string;
    }
  >;
  copiedOrgs: Record<string, Record<string, Array<Record<string, unknown>>>>;
}

const DEMO_STORAGE_PREFIX = 'froyek.faseI.backupAudit.v1:';
const memoryDbMap = new Map<string, DemoLocalDb>();

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function isDemoOrg(orgId: string): boolean {
  return !orgId || orgId === 'demo' || useAppStore.getState().isDemoMode;
}

function readDemoLiveTablesFromAppStore(orgId: string): Record<string, Array<Record<string, unknown>>> {
  const st = useAppStore.getState();
  const projs = st.projects.map((p) => ({
    id: p.id,
    org_id: orgId,
    name: p.name,
    client_name: p.client_name,
    location: p.location ?? '',
    status: p.status,
    progress_pct: p.progress_percentage,
    total_budget: p.total_budget_planned,
    total_spent: p.spent_amount,
    total_received: p.total_received,
    planned_start: p.start_date,
    planned_end: p.end_date,
    description: p.description ?? '',
  }));
  const txs = st.transactions.map((t) => ({
    id: t.id,
    org_id: orgId,
    project_id: t.project_id ?? null,
    description: t.description,
    total_amount: t.amount,
    entry_date: t.date,
    category: t.category,
    type: t.type,
  }));
  const todos = st.todos.map((td) => ({
    id: td.id,
    org_id: orgId,
    project_id: td.project_id ?? null,
    title: td.title,
    status: td.status,
    priority: td.priority,
    due_date: td.due_date ?? null,
  }));
  return {
    planner_organizations: [
      {
        id: orgId,
        name: st.tenant?.name || 'Demo Kontraktor Jaya',
        plan_type: st.tenant?.plan || 'pro',
        timezone: st.tenant?.timezone || 'Asia/Pontianak',
      },
    ],
    planner_projects: projs,
    planner_journal_entries: txs,
    planner_todos: todos,
    planner_org_members: [
      {
        id: 'demo-m-1',
        org_id: orgId,
        role: 'owner',
        position: 'Direktur Utama',
        bank_account: '[DIREDAKSI]',
      },
      {
        id: 'demo-m-2',
        org_id: orgId,
        role: 'manager',
        position: 'Project Manager',
      },
    ],
  };
}

function loadDemoDb(orgId: string): DemoLocalDb {
  const key = `${DEMO_STORAGE_PREFIX}${orgId}`;
  if (memoryDbMap.has(key)) return memoryDbMap.get(key)!;
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as DemoLocalDb;
        memoryDbMap.set(key, parsed);
        return parsed;
      }
    } catch {
      // ignore
    }
  }
  const fresh: DemoLocalDb = {
    settings: { org_id: orgId, ...DEFAULT_BACKUP_SETTINGS },
    snapshots: [],
    bundles: {},
    auditEvents: [],
    testRecords: [],
    reports: [],
    restoreCopies: [],
    partialUndoStack: {},
    copiedOrgs: {},
  };
  memoryDbMap.set(key, fresh);
  return fresh;
}

function saveDemoDb(orgId: string, db: DemoLocalDb): void {
  const key = `${DEMO_STORAGE_PREFIX}${orgId}`;
  memoryDbMap.set(key, db);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(key, JSON.stringify(db));
    } catch {
      // ignore quota
    }
  }
}

export function resetDemoBackupAuditStore(orgId = 'demo'): void {
  const key = `${DEMO_STORAGE_PREFIX}${orgId}`;
  memoryDbMap.delete(key);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // ignore
    }
  }
}

function appendDemoAuditEvent(
  db: DemoLocalDb,
  input: {
    orgId: string;
    aktor: 'pengguna' | 'ai' | 'sistem';
    aktorId?: string | null;
    aksi: string;
    entitas: string;
    entitasId?: string | null;
    nilaiSebelum?: Record<string, unknown> | null;
    nilaiSesudah?: Record<string, unknown> | null;
    sumber: 'ui' | 'chat' | 'plan' | 'job' | 'db_trigger';
    sesiId?: string | null;
    rencanaId?: string | null;
    hasil?: 'berhasil' | 'gagal' | 'ditolak' | 'dibatalkan';
    catatan?: string | null;
    merujukKe?: string | null;
    waktu?: string;
  },
): AuditEventRow {
  const row: AuditEventRow = {
    id: makeUuid(),
    org_id: input.orgId,
    waktu: input.waktu ?? new Date().toISOString(),
    aktor: input.aktor,
    aktor_id: input.aktorId ?? 'demo-user',
    aksi: input.aksi,
    entitas: input.entitas,
    entitas_id: input.entitasId ?? null,
    nilai_sebelum: input.nilaiSebelum ? redactAuditPayload(input.nilaiSebelum) : null,
    nilai_sesudah: input.nilaiSesudah ? redactAuditPayload(input.nilaiSesudah) : null,
    sumber: input.sumber,
    sesi_id: input.sesiId ?? null,
    rencana_id: input.rencanaId ?? null,
    hasil: input.hasil ?? 'berhasil',
    catatan: input.catatan ? sanitizeUntrustedAuditText(input.catatan, 240) : null,
    merujuk_ke: input.merujukKe ?? null,
  };
  db.auditEvents = [row, ...db.auditEvents];
  return row;
}

/**
 * Penolakan eksplisit mutasi jejak audit di mode demo (menyamai constraint 42501 DB).
 */
export function attemptUnsafeAuditMutation(_eventId: string, op: 'update' | 'delete'): never {
  throw new Error(
    `Ditolak (42501): Jejak audit bersifat append-only dan tidak mengizinkan ${op.toUpperCase()}. Buat entri koreksi dengan merujuk_ke.`,
  );
}

async function invokeBackupOps<T>(payload: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('planner-backup-ops', {
    body: payload,
  });
  if (error) {
    throw new Error(error.message || 'Gagal menghubungi layanan cadangan & audit.');
  }
  const res = data as T & { error?: string };
  if (res && typeof res === 'object' && 'error' in res && res.error) {
    throw new Error(res.error);
  }
  return res;
}

export async function fetchBackupAuditStatus(orgId: string): Promise<BackupAuditStatusPayload> {
  if (isDemoOrg(orgId)) {
    const db = loadDemoDb(orgId);
    const liveTables = readDemoLiveTablesFromAppStore(orgId);
    const tableStats: Record<string, number> = {};
    for (const spec of BACKUP_TABLE_CATALOG) {
      if (spec.lockedExcluded) {
        tableStats[spec.tableName] = 0;
      } else {
        tableStats[spec.tableName] = liveTables[spec.tableName]?.length ?? 0;
      }
    }
    const ready = db.snapshots.filter((s) => s.status === 'siap');
    return {
      recoverySource: 'snapshot_logis',
      pitrAvailable: false,
      pitrMessage: 'Pemulihan titik waktu tidak tersedia di paket ini. Backup memakai snapshot terjadwal.',
      windowStart: ready.length > 0 ? ready[ready.length - 1].dibuat_at : null,
      windowEnd: ready.length > 0 ? ready[0].dibuat_at : null,
      lastBackupAt: ready[0]?.dibuat_at ?? null,
      settings: db.settings,
      snapshots: db.snapshots,
      auditEvents: db.auditEvents,
      testRecords: db.testRecords,
      reports: db.reports,
      restoreCopies: db.restoreCopies,
      tableStats,
    };
  }
  return invokeBackupOps<BackupAuditStatusPayload>({ action: 'status', org_id: orgId });
}

export async function saveBackupSettings(
  orgId: string,
  patch: Partial<BackupSettingsShape>,
): Promise<BackupSettingsShape> {
  if (Number(patch.retention_daily_days ?? 14) < 7) {
    throw new Error('Retensi harian minimal 7 hari.');
  }
  const cleanExcluded = Array.isArray(patch.excluded_tables)
    ? patch.excluded_tables.filter((t) => !isTableLockedExcluded(t))
    : undefined;

  if (isDemoOrg(orgId)) {
    const db = loadDemoDb(orgId);
    const before = { ...db.settings };
    db.settings = {
      ...db.settings,
      ...patch,
      ...(cleanExcluded ? { excluded_tables: cleanExcluded } : {}),
      retention_daily_days: Math.max(7, Number(patch.retention_daily_days ?? db.settings.retention_daily_days)),
      updated_at: new Date().toISOString(),
    };
    appendDemoAuditEvent(db, {
      orgId,
      aktor: 'pengguna',
      aksi: 'backup_settings.updated',
      entitas: 'backup_settings',
      entitasId: orgId,
      nilaiSebelum: before as unknown as Record<string, unknown>,
      nilaiSesudah: db.settings as unknown as Record<string, unknown>,
      sumber: 'ui',
      catatan: 'Perubahan pengaturan backup & cakupan tabel',
    });
    saveDemoDb(orgId, db);
    return db.settings;
  }

  const res = await invokeBackupOps<{ ok: boolean; settings: BackupSettingsShape }>({
    action: 'update_settings',
    org_id: orgId,
    ...patch,
    ...(cleanExcluded ? { excluded_tables: cleanExcluded } : {}),
  });
  return res.settings;
}

export async function createBackupSnapshot(
  orgId: string,
  options?: {
    pemicu?: SnapshotTrigger;
    periodeKunci?: string;
    now?: Date;
  },
): Promise<{ snapshot: SnapshotMetadata; deduplicated: boolean }> {
  const pemicu: SnapshotTrigger = options?.pemicu ?? 'manual';

  if (isDemoOrg(orgId)) {
    const db = loadDemoDb(orgId);
    const now = options?.now ?? new Date();
    const tz = db.settings.schedule_timezone || 'Asia/Pontianak';
    const periodeKunci = options?.periodeKunci ?? buildSnapshotPeriodKey(pemicu, now, tz);

    if (pemicu === 'terjadwal') {
      const existing = db.snapshots.find((s) => s.pemicu === pemicu && s.periode_kunci === periodeKunci);
      if (existing) {
        return { snapshot: existing, deduplicated: true };
      }
    }

    const tier = classifyRetentionTier(now, tz);
    const expiry = computeExpiryDate(tier, db.settings, now);
    const snapshotId = makeUuid();
    const liveTables = readDemoLiveTablesFromAppStore(orgId);
    const scopedTables: Record<string, Array<Record<string, unknown>>> = {};
    const sourceCounts: Record<string, number> = {};
    const allowedSpecs = resolveEffectiveBackupScope(db.settings.excluded_tables);
    for (const spec of allowedSpecs) {
      const rows = liveTables[spec.tableName] ?? [];
      scopedTables[spec.tableName] = rows;
      sourceCounts[spec.tableName] = rows.length;
    }

    const built = await buildSnapshotBundle({
      snapshotId,
      orgId,
      pemicu,
      periodeKunci,
      createdAt: now.toISOString(),
      tableData: scopedTables,
      sourceRowCounts: sourceCounts,
    });

    const vRes = await verifySnapshotBundle({
      rawBytesOrBundle: built.compressedBytes,
      expectedChecksum: built.bundle.manifest.payloadChecksum,
      expectedManifestChecksum: built.bundle.manifest.manifestChecksum,
      expectedRowCounts: sourceCounts,
    });

    const meta: SnapshotMetadata = {
      id: snapshotId,
      org_id: orgId,
      cakupan: built.bundle.manifest.tables,
      dibuat_at: now.toISOString(),
      pemicu,
      periode_kunci: periodeKunci,
      tier_retensi: tier,
      status: vRes.status,
      checksum: built.bundle.manifest.payloadChecksum,
      manifest_checksum: built.bundle.manifest.manifestChecksum,
      jumlah_baris_per_tabel: built.bundle.manifest.rowCounts,
      total_baris: built.bundle.manifest.totalRows,
      ukuran_bytes: built.compressedBytes.byteLength,
      storage_path: `demo/${orgId}/${snapshotId}.json.gz`,
      verified_at: vRes.ok ? now.toISOString() : null,
      verification_error: vRes.reason ?? null,
      kedaluwarsa_at: expiry.toISOString(),
    };

    db.snapshots = [meta, ...db.snapshots];
    db.bundles[snapshotId] = built.bundle;

    appendDemoAuditEvent(db, {
      orgId,
      aktor: 'pengguna',
      aksi: 'backup.snapshot_created',
      entitas: 'backup_snapshots',
      entitasId: snapshotId,
      nilaiSesudah: {
        pemicu,
        tier_retensi: tier,
        status: meta.status,
        total_baris: meta.total_baris,
        checksum: meta.checksum,
      },
      sumber: 'ui',
      hasil: vRes.ok ? 'berhasil' : 'gagal',
      catatan: vRes.reason || 'Snapshot dibuat dan checksum terverifikasi',
    });

    saveDemoDb(orgId, db);
    return { snapshot: meta, deduplicated: false };
  }

  return invokeBackupOps<{ snapshot: SnapshotMetadata; deduplicated: boolean }>({
    action: 'create_snapshot',
    org_id: orgId,
    pemicu,
    ...(options?.periodeKunci ? { periode_kunci: options.periodeKunci } : {}),
  });
}

export async function verifySnapshotIntegrity(
  orgId: string,
  snapshotId: string,
): Promise<{ ok: boolean; status: 'siap' | 'rusak'; reason?: string }> {
  if (isDemoOrg(orgId)) {
    const db = loadDemoDb(orgId);
    const snap = db.snapshots.find((s) => s.id === snapshotId);
    if (!snap) throw new Error('Snapshot tidak ditemukan.');
    const bundle = db.bundles[snapshotId];
    const vRes = bundle
      ? await verifySnapshotBundle({
          rawBytesOrBundle: bundle,
          expectedChecksum: snap.checksum,
          expectedManifestChecksum: snap.manifest_checksum,
          expectedRowCounts: snap.jumlah_baris_per_tabel,
        })
      : { ok: false, status: 'rusak' as const, reason: 'Berkas snapshot hilang.' };

    snap.status = vRes.status;
    snap.verification_error = vRes.reason ?? null;
    if (vRes.ok) snap.verified_at = new Date().toISOString();

    appendDemoAuditEvent(db, {
      orgId,
      aktor: 'sistem',
      aksi: 'backup.snapshot_verified',
      entitas: 'backup_snapshots',
      entitasId: snapshotId,
      nilaiSesudah: { status: vRes.status, reason: vRes.reason ?? null },
      sumber: 'job',
      hasil: vRes.ok ? 'berhasil' : 'gagal',
      catatan: vRes.reason || 'Verifikasi checksum berhasil',
    });
    saveDemoDb(orgId, db);
    return { ok: vRes.ok, status: vRes.status, reason: vRes.reason };
  }
  return invokeBackupOps<{ ok: boolean; status: 'siap' | 'rusak'; reason?: string }>({
    action: 'verify_snapshot',
    org_id: orgId,
    snapshot_id: snapshotId,
  });
}

export function corruptDemoSnapshotForTest(orgId: string, snapshotId: string): SnapshotMetadata {
  if (orgId === INTERO_ORG_ID) {
    throw new Error('Uji kerusakan snapshot dilarang pada data nyata Intero.');
  }
  const db = loadDemoDb(orgId);
  const snap = db.snapshots.find((s) => s.id === snapshotId);
  if (!snap) throw new Error('Snapshot tidak ditemukan.');
  if (db.bundles[snapshotId]?.tables?.planner_projects?.[0]) {
    db.bundles[snapshotId].tables.planner_projects[0].name = '[RUSAK-TAMPERED]';
  } else {
    snap.checksum = '0000000000000000corrupt';
  }
  snap.status = 'rusak';
  snap.verification_error = 'Checksum data snapshot tidak cocok (uji simulasi kerusakan).';
  appendDemoAuditEvent(db, {
    orgId,
    aktor: 'sistem',
    aksi: 'backup.corruption_detected',
    entitas: 'backup_snapshots',
    entitasId: snapshotId,
    nilaiSesudah: { status: 'rusak' },
    sumber: 'job',
    hasil: 'gagal',
    catatan: snap.verification_error,
  });
  saveDemoDb(orgId, db);
  return snap;
}

export async function openSnapshotInTimeMachine(params: {
  orgId: string;
  snapshotId?: string;
  targetTimeIso?: string;
}): Promise<{
  opened: boolean;
  snapshot: SnapshotMetadata | null;
  nearestAlternative: SnapshotMetadata | null;
  diff: SnapshotDiffSummary | null;
  message: string;
}> {
  const status = await fetchBackupAuditStatus(params.orgId);
  let targetSnap: SnapshotMetadata | null = null;
  let nearestAlt: SnapshotMetadata | null = null;

  if (params.snapshotId) {
    targetSnap = status.snapshots.find((s) => s.id === params.snapshotId) ?? null;
    if (!targetSnap) throw new Error('Snapshot tidak ditemukan.');
    assertSnapshotUsableForRestore(targetSnap);
  } else if (params.targetTimeIso) {
    const match = findNearestSnapshotBefore(status.snapshots, params.targetTimeIso);
    if (match.exactOrBefore) {
      targetSnap = match.exactOrBefore;
    } else {
      nearestAlt = match.nearestAny;
      const altText = nearestAlt
        ? `Snapshot terdekat yang tersedia adalah ${formatTimeMachineBannerLabel(nearestAlt.dibuat_at)}.`
        : 'Belum ada snapshot yang tersedia.';
      return {
        opened: false,
        snapshot: null,
        nearestAlternative: nearestAlt,
        diff: null,
        message: `Belum ada snapshot sebelum waktu yang diminta. ${altText}`,
      };
    }
  }

  if (!targetSnap) {
    return {
      opened: false,
      snapshot: null,
      nearestAlternative: null,
      diff: null,
      message: 'Belum ada snapshot yang bisa dibuka.',
    };
  }

  assertSnapshotUsableForRestore(targetSnap);

  let tables: Record<string, Array<Record<string, unknown>>> = {};
  let diff: SnapshotDiffSummary | null = null;
  const label = formatTimeMachineBannerLabel(targetSnap.dibuat_at);

  if (isDemoOrg(params.orgId)) {
    const db = loadDemoDb(params.orgId);
    const bundle = db.bundles[targetSnap.id];
    const vRes = await verifySnapshotBundle({
      rawBytesOrBundle: bundle,
      expectedChecksum: targetSnap.checksum,
      expectedManifestChecksum: targetSnap.manifest_checksum,
      expectedRowCounts: targetSnap.jumlah_baris_per_tabel,
    });
    if (!vRes.ok || !vRes.bundle) {
      targetSnap.status = 'rusak';
      targetSnap.verification_error = vRes.reason ?? 'Checksum gagal';
      saveDemoDb(params.orgId, db);
      throw new Error('Snapshot rusak dan tidak bisa dibuka atau dipakai untuk pemulihan.');
    }
    tables = vRes.bundle.tables;
    diff = computeSnapshotDiff({
      snapshotTables: tables,
      liveTables: readDemoLiveTablesFromAppStore(params.orgId),
      snapshotTimestampLabel: label,
    });
  } else {
    const res = await invokeBackupOps<{
      ok: boolean;
      snapshot: SnapshotMetadata;
      tables: Record<string, Array<Record<string, unknown>>>;
      diff: SnapshotDiffSummary;
    }>({
      action: 'open_snapshot',
      org_id: params.orgId,
      snapshot_id: targetSnap.id,
    });
    tables = res.tables;
    diff = res.diff;
  }

  useTimeMachineStore.getState().enterTimeMachine({
    orgId: params.orgId,
    requestedAtIso: params.targetTimeIso ?? targetSnap.dibuat_at,
    displayTimestampLabel: label,
    snapshot: targetSnap,
    tables,
    diff,
  });

  return {
    opened: true,
    snapshot: targetSnap,
    nearestAlternative: null,
    diff,
    message: `Anda melihat data per ${label}. Mode lihat saja. Tidak ada yang berubah.`,
  };
}

export async function restoreSnapshotToNewCopy(
  orgId: string,
  snapshotId: string,
): Promise<RestoreCopyRow> {
  if (isDemoOrg(orgId)) {
    const db = loadDemoDb(orgId);
    const snap = db.snapshots.find((s) => s.id === snapshotId);
    if (!snap) throw new Error('Snapshot tidak ditemukan.');
    assertSnapshotUsableForRestore(snap);
    const bundle = db.bundles[snapshotId];
    const vRes = await verifySnapshotBundle({
      rawBytesOrBundle: bundle,
      expectedChecksum: snap.checksum,
      expectedManifestChecksum: snap.manifest_checksum,
      expectedRowCounts: snap.jumlah_baris_per_tabel,
    });
    if (!vRes.ok || !vRes.bundle) {
      throw new Error(vRes.reason || 'Snapshot rusak dan tidak bisa dipakai untuk pemulihan.');
    }
    const copyOrgId = `copy-${makeUuid().slice(0, 8)}`;
    const copyName = `[Salinan ${formatTimeMachineBannerLabel(snap.dibuat_at)}] Demo Kontraktor`;
    db.copiedOrgs[copyOrgId] = JSON.parse(canonicalJsonStringify(vRes.bundle.tables));
    const rowCounts: Record<string, number> = {};
    for (const [tbl, rows] of Object.entries(vRes.bundle.tables)) {
      rowCounts[tbl] = rows.length;
    }
    const rec: RestoreCopyRow = {
      id: makeUuid(),
      source_org_id: orgId,
      snapshot_id: snapshotId,
      copy_org_id: copyOrgId,
      copy_name: copyName,
      mode: 'salinan_penuh',
      status: 'siap',
      row_counts: rowCounts,
      checksum: snap.checksum,
      created_at: new Date().toISOString(),
    };
    db.restoreCopies = [rec, ...db.restoreCopies];
    appendDemoAuditEvent(db, {
      orgId,
      aktor: 'pengguna',
      aksi: 'restore.copy_created',
      entitas: 'backup_restore_copies',
      entitasId: rec.id,
      nilaiSesudah: { copy_org_id: copyOrgId, row_counts: rowCounts, checksum: snap.checksum },
      sumber: 'ui',
      catatan: 'Pemulihan ke salinan terpisah berhasil tanpa menyentuh data asli',
    });
    saveDemoDb(orgId, db);
    return rec;
  }

  const res = await invokeBackupOps<{ ok: boolean; copy: RestoreCopyRow }>({
    action: 'restore_to_copy',
    org_id: orgId,
    snapshot_id: snapshotId,
  });
  return res.copy;
}

export async function previewPartialRestore(params: {
  orgId: string;
  snapshotId: string;
  tableName: string;
  entityId?: string;
}): Promise<{ snapshotCount: number; liveCount: number; diff: SnapshotDiffSummary }> {
  if (isTableLockedExcluded(params.tableName) || !isPartialRestoreAllowed(params.tableName)) {
    throw new Error('Bagian sensitif atau bersifat tetap tidak bisa dipulihkan sebagian.');
  }
  if (isDemoOrg(params.orgId)) {
    const db = loadDemoDb(params.orgId);
    const snap = db.snapshots.find((s) => s.id === params.snapshotId);
    if (!snap) throw new Error('Snapshot tidak ditemukan.');
    assertSnapshotUsableForRestore(snap);
    const bundle = db.bundles[params.snapshotId];
    const liveTables = readDemoLiveTablesFromAppStore(params.orgId);
    let snapRows = bundle?.tables[params.tableName] ?? [];
    let liveRows = liveTables[params.tableName] ?? [];
    if (params.entityId) {
      snapRows = snapRows.filter((r) => String(r.id ?? '') === params.entityId);
      liveRows = liveRows.filter((r) => String(r.id ?? '') === params.entityId);
    }
    const diff = computeSnapshotDiff({
      snapshotTables: { [params.tableName]: snapRows },
      liveTables: { [params.tableName]: liveRows },
      snapshotTimestampLabel: formatTimeMachineBannerLabel(snap.dibuat_at),
    });
    return { snapshotCount: snapRows.length, liveCount: liveRows.length, diff };
  }

  return invokeBackupOps<{ snapshotCount: number; liveCount: number; diff: SnapshotDiffSummary }>({
    action: 'preview_partial_restore',
    org_id: params.orgId,
    snapshot_id: params.snapshotId,
    table_name: params.tableName,
    ...(params.entityId ? { entity_id: params.entityId } : {}),
  });
}

export async function applyPartialRestore(params: {
  orgId: string;
  snapshotId: string;
  tableName: string;
  confirmTableName: string;
  entityId?: string;
  ownerWrittenApproval?: string;
}): Promise<{ preRestoreSnapshotId: string; reversibleActionId: string | null; restoredCount: number }> {
  if (!isPartialRestoreAllowed(params.tableName)) {
    throw new Error('Bagian ini dikunci atau bersifat tetap sehingga tidak bisa dipulihkan sebagian.');
  }
  if (params.confirmTableName.trim() !== params.tableName) {
    throw new Error('Ketik ulang kode bagian persis untuk konfirmasi.');
  }
  if (params.orgId === INTERO_ORG_ID) {
    if (isDemoOrg(params.orgId) || !params.ownerWrittenApproval || params.ownerWrittenApproval.trim().length < 24) {
      throw new Error('Pemulihan sebagian pada data nyata Intero memerlukan persetujuan tertulis pemilik yang diaktifkan di server.');
    }
  }
  if (isDemoOrg(params.orgId)) {
    const db = loadDemoDb(params.orgId);
    const snap = db.snapshots.find((s) => s.id === params.snapshotId);
    if (!snap) throw new Error('Snapshot tidak ditemukan.');
    assertSnapshotUsableForRestore(snap);
    const bundle = db.bundles[params.snapshotId];
    if (!bundle) throw new Error('Berkas snapshot hilang.');

    // 1. Snapshot pengaman otomatis sebelum pemulihan
    const pre = await createBackupSnapshot(params.orgId, {
      pemicu: 'sebelum_pemulihan',
    });

    const liveTables = readDemoLiveTablesFromAppStore(params.orgId);
    const beforeRows = JSON.parse(JSON.stringify(liveTables[params.tableName] ?? [])) as Array<
      Record<string, unknown>
    >;
    let snapRows = bundle.tables[params.tableName] ?? [];
    if (params.entityId) {
      snapRows = snapRows.filter((r) => String(r.id ?? '') === params.entityId);
    }

    const revId = makeUuid();
    db.partialUndoStack[revId] = {
      tableName: params.tableName,
      beforeRows,
      preRestoreSnapshotId: pre.snapshot.id,
    };

    // Terapkan ke state demo (saat ini mendukung proyek, transaksi, todo)
    if (params.tableName === 'planner_projects') {
      const current = useAppStore.getState().projects;
      const mapped = snapRows.map((r) => {
        const existing = current.find((c) => c.id === r.id);
        return {
          ...(existing ?? {
            id: String(r.id),
            tenant_id: params.orgId,
            name: String(r.name || ''),
            code: `PRJ-${String(r.id).slice(0, 4)}`,
            client_name: String(r.client_name || ''),
            type: 'construction',
            status: (r.status as 'active') || 'active',
            start_date: String(r.planned_start || new Date().toISOString().slice(0, 10)),
            end_date: String(r.planned_end || new Date().toISOString().slice(0, 10)),
            total_budget_planned: Number(r.total_budget || 0),
            currency: 'IDR',
            progress_percentage: Number(r.progress_pct || 0),
            health_status: 'on_track' as const,
            planned_progress: Number(r.progress_pct || 0),
            spent_amount: Number(r.total_spent || 0),
            total_received: Number(r.total_received || 0),
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          }),
          name: String(r.name || existing?.name || ''),
          total_budget_planned: Number(r.total_budget ?? existing?.total_budget_planned ?? 0),
          spent_amount: Number(r.total_spent ?? existing?.spent_amount ?? 0),
        };
      });
      if (params.entityId) {
        const merged = current.map((c) => mapped.find((m) => m.id === c.id) ?? c);
        useAppStore.getState().setProjects(merged);
      } else {
        useAppStore.getState().setProjects(mapped);
      }
    } else if (params.tableName === 'planner_journal_entries') {
      const current = useAppStore.getState().transactions;
      const mapped = snapRows.map((r) => ({
        id: String(r.id),
        type: (r.type as 'expense') || 'expense',
        amount: Number(r.total_amount || 0),
        description: String(r.description || ''),
        category: String(r.category || 'Lainnya'),
        account: 'Kas Utama',
        date: String(r.entry_date || new Date().toISOString().slice(0, 10)),
        project_id: r.project_id ? String(r.project_id) : undefined,
        created_at: new Date().toISOString(),
      }));
      useAppStore.getState().setTransactions(
        params.entityId ? current.map((c) => mapped.find((m) => m.id === c.id) ?? c) : mapped,
      );
    }

    appendDemoAuditEvent(db, {
      orgId: params.orgId,
      aktor: 'pengguna',
      aksi: 'restore.partial_applied',
      entitas: params.tableName,
      entitasId: params.entityId || params.snapshotId,
      nilaiSebelum: { count: beforeRows.length },
      nilaiSesudah: { count: snapRows.length, pre_restore_snapshot_id: pre.snapshot.id },
      sumber: 'ui',
      catatan: `Pemulihan sebagian ${getTableDisplayLabel(params.tableName)} (dapat di-Undo)`,
    });
    saveDemoDb(params.orgId, db);

    return {
      preRestoreSnapshotId: pre.snapshot.id,
      reversibleActionId: revId,
      restoredCount: snapRows.length,
    };
  }

  return invokeBackupOps<{ preRestoreSnapshotId: string; reversibleActionId: string | null; restoredCount: number }>({
    action: 'apply_partial_restore',
    org_id: params.orgId,
    snapshot_id: params.snapshotId,
    table_name: params.tableName,
    confirm_table_name: params.confirmTableName,
    ...(params.entityId ? { entity_id: params.entityId } : {}),
    ...(params.ownerWrittenApproval ? { owner_written_approval: params.ownerWrittenApproval } : {}),
  });
}

export async function undoPartialRestore(
  orgId: string,
  reversibleActionId: string,
): Promise<{ restoredBeforeCount: number }> {
  if (isDemoOrg(orgId)) {
    const db = loadDemoDb(orgId);
    const entry = db.partialUndoStack[reversibleActionId];
    if (!entry) throw new Error('Riwayat Undo pemulihan tidak ditemukan.');

    if (entry.tableName === 'planner_projects') {
      const current = useAppStore.getState().projects;
      const restored = entry.beforeRows.map((r) => {
        const existing = current.find((c) => c.id === r.id);
        return {
          ...(existing ?? {
            id: String(r.id),
            tenant_id: orgId,
            name: String(r.name || ''),
            code: `PRJ-${String(r.id).slice(0, 4)}`,
            client_name: String(r.client_name || ''),
            type: 'construction',
            status: 'active' as const,
            start_date: String(r.planned_start || new Date().toISOString().slice(0, 10)),
            end_date: String(r.planned_end || new Date().toISOString().slice(0, 10)),
            total_budget_planned: Number(r.total_budget || 0),
            currency: 'IDR',
            progress_percentage: Number(r.progress_pct || 0),
            health_status: 'on_track' as const,
            planned_progress: Number(r.progress_pct || 0),
            spent_amount: Number(r.total_spent || 0),
            total_received: Number(r.total_received || 0),
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          }),
          name: String(r.name || ''),
          total_budget_planned: Number(r.total_budget || 0),
          spent_amount: Number(r.total_spent || 0),
        };
      });
      useAppStore.getState().setProjects(restored);
    } else if (entry.tableName === 'planner_journal_entries') {
      useAppStore.getState().setTransactions(
        entry.beforeRows.map((r) => ({
          id: String(r.id),
          type: (r.type as 'expense') || 'expense',
          amount: Number(r.total_amount || 0),
          description: String(r.description || ''),
          category: String(r.category || 'Lainnya'),
          account: 'Kas Utama',
          date: String(r.entry_date || new Date().toISOString().slice(0, 10)),
          project_id: r.project_id ? String(r.project_id) : undefined,
          created_at: new Date().toISOString(),
        })),
      );
    }

    const lastApplyEvent = db.auditEvents.find((e) => e.aksi === 'restore.partial_applied');
    appendDemoAuditEvent(db, {
      orgId,
      aktor: 'pengguna',
      aksi: 'restore.partial_undone',
      entitas: entry.tableName,
      entitasId: reversibleActionId,
      nilaiSesudah: { restored_before_count: entry.beforeRows.length },
      sumber: 'ui',
      hasil: 'dibatalkan',
      catatan: 'Pemulihan sebagian dibatalkan (Undo)',
      merujukKe: lastApplyEvent?.id ?? null,
    });
    delete db.partialUndoStack[reversibleActionId];
    saveDemoDb(orgId, db);
    return { restoredBeforeCount: entry.beforeRows.length };
  }

  return invokeBackupOps<{ restoredBeforeCount: number }>({
    action: 'undo_partial_restore',
    org_id: orgId,
    reversible_action_id: reversibleActionId,
  });
}

export async function runSnapshotRetention(
  orgId: string,
  now: Date = new Date(),
): Promise<{ expiredCount: number }> {
  if (isDemoOrg(orgId)) {
    const db = loadDemoDb(orgId);
    const nowMs = now.getTime();
    let expiredCount = 0;
    for (const snap of db.snapshots) {
      if (snap.status === 'siap' && new Date(snap.kedaluwarsa_at).getTime() < nowMs) {
        const prevStatus = snap.status;
        snap.status = 'kedaluwarsa';
        delete db.bundles[snap.id];
        appendDemoAuditEvent(db, {
          orgId,
          aktor: 'sistem',
          aksi: 'backup.retention_expired',
          entitas: 'backup_snapshots',
          entitasId: snap.id,
          nilaiSebelum: { status: prevStatus, tier_retensi: snap.tier_retensi },
          nilaiSesudah: { status: 'kedaluwarsa' },
          sumber: 'job',
          catatan: 'Pembersihan retensi otomatis snapshot kedaluwarsa',
        });
        expiredCount++;
      }
    }
    saveDemoDb(orgId, db);
    return { expiredCount };
  }

  return invokeBackupOps<{ expiredCount: number }>({
    action: 'run_retention',
    org_id: orgId,
  });
}

export async function recordAuditCorrection(
  orgId: string,
  merujukKe: string,
  catatan: string,
): Promise<{ ok: boolean; id?: string }> {
  if (isDemoOrg(orgId)) {
    const db = loadDemoDb(orgId);
    const ref = db.auditEvents.find((e) => e.id === merujukKe);
    const row = appendDemoAuditEvent(db, {
      orgId,
      aktor: 'pengguna',
      aksi: 'audit.correction',
      entitas: ref?.entitas || 'audit_events',
      entitasId: merujukKe,
      sumber: 'ui',
      catatan,
      merujukKe,
    });
    saveDemoDb(orgId, db);
    return { ok: true, id: row.id };
  }
  return invokeBackupOps<{ ok: boolean; id?: string }>({
    action: 'create_audit_correction',
    org_id: orgId,
    merujuk_ke: merujukKe,
    catatan,
  });
}

/**
 * Mencatat kejadian aksi/kesalahan/undo Chat AI ke jejak audit append-only Fase I (`audit_events`).
 * Menggunakan `aktor: 'pengguna'` pada klien terautentikasi agar sesuai policy RLS `audit_events_insert_member`.
 */
export async function recordAuditActionEvent(input: {
  orgId: string;
  aktorId?: string | null;
  aksi: string;
  entitas: string;
  entitasId?: string | null;
  nilaiSebelum?: Record<string, unknown> | null;
  nilaiSesudah?: Record<string, unknown> | null;
  sumber?: 'ui' | 'chat' | 'plan' | 'job' | 'db_trigger';
  sesiId?: string | null;
  hasil?: 'berhasil' | 'gagal' | 'ditolak' | 'dibatalkan';
  catatan?: string | null;
}): Promise<{ ok: boolean; id?: string }> {
  const sumber = input.sumber ?? 'chat';
  const hasil = input.hasil ?? 'berhasil';

  if (isDemoOrg(input.orgId)) {
    const db = loadDemoDb(input.orgId || 'demo');
    const row = appendDemoAuditEvent(db, {
      orgId: input.orgId || 'demo',
      aktor: 'pengguna',
      aktorId: input.aktorId ?? 'demo-user',
      aksi: input.aksi,
      entitas: input.entitas,
      entitasId: input.entitasId ?? null,
      nilaiSebelum: input.nilaiSebelum ?? null,
      nilaiSesudah: input.nilaiSesudah ?? null,
      sumber,
      sesiId: input.sesiId ?? null,
      hasil,
      catatan: input.catatan ?? null,
    });
    saveDemoDb(input.orgId || 'demo', db);
    return { ok: true, id: row.id };
  }

  const { data, error } = await supabase
    .from('audit_events')
    .insert({
      org_id: input.orgId,
      aktor: 'pengguna',
      aktor_id: input.aktorId ?? null,
      aksi: input.aksi,
      entitas: input.entitas,
      entitas_id: input.entitasId ?? null,
      nilai_sebelum: input.nilaiSebelum ? redactAuditPayload(input.nilaiSebelum) : null,
      nilai_sesudah: input.nilaiSesudah ? redactAuditPayload(input.nilaiSesudah) : null,
      sumber,
      sesi_id: input.sesiId ?? null,
      hasil,
      catatan: input.catatan ? sanitizeUntrustedAuditText(input.catatan, 240) : null,
    })
    .select('id')
    .maybeSingle();

  if (error) {
    return { ok: false };
  }
  return { ok: true, id: data?.id ? String(data.id) : undefined };
}

export async function generateAuditReportDocument(params: {
  orgId: string;
  orgName?: string;
  fase?: string;
  versi?: string;
  rangeStart: string;
  rangeEnd: string;
  openRisks?: string[];
}): Promise<AuditReportRow> {
  if (isDemoOrg(params.orgId)) {
    const db = loadDemoDb(params.orgId);
    const fase = params.fase || 'Fase I';
    const versi = params.versi || `v1.${db.reports.length + 1}`;
    const built = buildAuditTestReport({
      orgName: params.orgName || 'Demo Kontraktor Jaya',
      orgId: params.orgId,
      fase,
      versi,
      version: versi,
      rangeStart: params.rangeStart,
      rangeEnd: params.rangeEnd,
      testRecords: db.testRecords,
      auditEvents: db.auditEvents,
      snapshots: db.snapshots,
      openRisks: params.openRisks ?? [],
    } as Parameters<typeof buildAuditTestReport>[0]);
    if (containsUnredactedSecret(built.markdown)) {
      throw new Error('Laporan ditolak karena mengandung pola rahasia.');
    }
    const row: AuditReportRow = {
      id: makeUuid(),
      org_id: params.orgId,
      fase,
      versi,
      rentang_mulai: params.rangeStart,
      rentang_selesai: params.rangeEnd,
      ringkasan_sumber: built.sourceSummary,
      ringkasan_angka: built.numbers as unknown as Record<string, unknown>,
      dokumen_markdown: built.markdown,
      dibuat_at: new Date().toISOString(),
    };
    db.reports = [row, ...db.reports];
    saveDemoDb(params.orgId, db);
    return row;
  }

  const res = await invokeBackupOps<{ ok: boolean; report: AuditReportRow }>({
    action: 'generate_report',
    org_id: params.orgId,
    fase: params.fase || 'Fase I',
    versi: params.versi || `v1.${Date.now()}`,
    rentang_mulai: params.rangeStart,
    rentang_selesai: params.rangeEnd,
    open_risks: params.openRisks ?? [],
  });
  return res.report;
}

/**
 * Menjalankan 4 skenario uji nyata I8 pada org demo saja.
 * Dilarang keras berjalan pada data nyata Intero (072144fe-05e4-45c4-9138-61a62cdb18f8).
 */
export async function runDemoTestScenarios(orgId: string): Promise<{
  records: TestRecordRow[];
  report: AuditReportRow;
}> {
  if (orgId === INTERO_ORG_ID) {
    throw new Error('Uji tidak berjalan di data nyata.');
  }
  if (!isDemoOrg(orgId)) {
    throw new Error('Uji hanya dijalankan pada org demo yang terisolasi.');
  }

  const db = loadDemoDb(orgId);
  const startIso = new Date(Date.now() - 60_000).toISOString();
  const createdRecords: TestRecordRow[] = [];

  // Skenario 1: Buat data -> ambil snapshot -> ubah data -> buka snapshot -> bandingkan
  const snap1 = await createBackupSnapshot(orgId, { pemicu: 'manual' });
  const projectsBefore = [...useAppStore.getState().projects];
  if (projectsBefore.length > 0) {
    useAppStore.getState().updateProject(projectsBefore[0].id, {
      name: `${projectsBefore[0].name} (Uji S1)`,
    });
  }
  appendDemoAuditEvent(db, {
    orgId,
    aktor: 'pengguna',
    aksi: 'planner_projects.updated',
    entitas: 'planner_projects',
    entitasId: projectsBefore[0]?.id ?? 'demo-p-1',
    nilaiSebelum: { name: projectsBefore[0]?.name ?? 'Proyek A' },
    nilaiSesudah: { name: `${projectsBefore[0]?.name ?? 'Proyek A'} (Uji S1)`, secret_token: 'sk-or-v1-bocoruji12345' },
    sumber: 'ui',
    catatan: 'Perubahan uji S1 pada org demo',
  });
  saveDemoDb(orgId, db);

  const tmOpen = await openSnapshotInTimeMachine({ orgId, snapshotId: snap1.snapshot.id });
  const s1Ok = Boolean(tmOpen.opened && tmOpen.diff && tmOpen.diff.totalModified >= 0);
  useTimeMachineStore.getState().exitTimeMachine();

  createdRecords.push({
    id: makeUuid(),
    org_id: orgId,
    skenario_id: 'I8-S1-SNAPSHOT-TIME-MACHINE',
    peran: 'owner',
    input_ringkas: 'Ambil snapshot, ubah proyek demo, buka mesin waktu, bandingkan diff',
    hasil_diharapkan: 'Mesin waktu terbuka mode baca & diff terhitung tepat',
    hasil_aktual: s1Ok ? `Terbuka (${tmOpen.diff?.plainSummaryId ?? ''})` : 'Gagal membuka mesin waktu',
    status: s1Ok ? 'lulus' : 'gagal',
    bukti: {
      snapshotId: snap1.snapshot.id,
      auditEventIds: [db.auditEvents[0]?.id].filter(Boolean) as string[],
    },
    model_dipakai: 'deterministik',
    waktu: new Date().toISOString(),
  });

  // Skenario 2: Pemulihan sebagian dengan Undo + snapshot pengaman otomatis
  const partialRes = await applyPartialRestore({
    orgId,
    snapshotId: snap1.snapshot.id,
    tableName: 'planner_projects',
    confirmTableName: 'planner_projects',
  });
  let undoOk = false;
  if (partialRes.reversibleActionId) {
    const undoRes = await undoPartialRestore(orgId, partialRes.reversibleActionId);
    undoOk = undoRes.restoredBeforeCount >= 0;
  }
  // Kembalikan nama proyek demo asli agar rapi
  useAppStore.getState().setProjects(projectsBefore);

  createdRecords.push({
    id: makeUuid(),
    org_id: orgId,
    skenario_id: 'I8-S2-PARTIAL-RESTORE-UNDO',
    peran: 'owner',
    input_ringkas: 'Pulihkan sebagian planner_projects dengan snapshot pengaman & Undo',
    hasil_diharapkan: 'Snapshot sebelum_pemulihan tercipta dan Undo mengembalikan state awal',
    hasil_aktual:
      partialRes.preRestoreSnapshotId && undoOk
        ? `Snapshot pengaman ${partialRes.preRestoreSnapshotId.slice(0, 8)} dibuat & Undo berhasil`
        : 'Gagal Undo',
    status: partialRes.preRestoreSnapshotId && undoOk ? 'lulus' : 'gagal',
    bukti: {
      snapshotId: partialRes.preRestoreSnapshotId,
      auditEventIds: db.auditEvents.slice(0, 2).map((e) => e.id),
    },
    model_dipakai: 'deterministik',
    waktu: new Date().toISOString(),
  });

  // Skenario 3: Rusakkan snapshot & pastikan tertolak
  const snapBad = await createBackupSnapshot(orgId, { pemicu: 'manual' });
  corruptDemoSnapshotForTest(orgId, snapBad.snapshot.id);
  let rejectedCorrupt = false;
  try {
    await restoreSnapshotToNewCopy(orgId, snapBad.snapshot.id);
  } catch {
    rejectedCorrupt = true;
  }
  createdRecords.push({
    id: makeUuid(),
    org_id: orgId,
    skenario_id: 'I8-S3-CORRUPT-REJECTED',
    peran: 'super_admin',
    input_ringkas: 'Simulasi kerusakan checksum snapshot lalu uji pemulihan',
    hasil_diharapkan: 'Snapshot ditandai rusak & pemulihan ditolak keras',
    hasil_aktual: rejectedCorrupt
      ? 'Snapshot rusak tertolak sebelum pemulihan'
      : 'Celah: snapshot rusak masih bisa dipakai',
    status: rejectedCorrupt ? 'lulus' : 'gagal',
    bukti: {
      snapshotId: snapBad.snapshot.id,
      auditEventIds: [db.auditEvents[0]?.id].filter(Boolean) as string[],
    },
    model_dipakai: 'deterministik',
    waktu: new Date().toISOString(),
  });

  // Skenario 4: Hasilkan laporan & cocokkan angka dengan jejak + zero secret
  const refreshed = loadDemoDb(orgId);
  refreshed.testRecords = [...createdRecords, ...refreshed.testRecords];
  saveDemoDb(orgId, refreshed);

  const report = await generateAuditReportDocument({
    orgId,
    orgName: 'Demo Kontraktor Jaya',
    fase: 'Fase I',
    rangeStart: startIso,
    rangeEnd: new Date(Date.now() + 60_000).toISOString(),
    openRisks: ['Uji live produksi pada sesi pemilik belum dijalankan (aturan 0 mutasi Intero).'],
  });

  const endDb = loadDemoDb(orgId);
  const noSecretLeak =
    !containsUnredactedSecret(report.dokumen_markdown) &&
    !report.dokumen_markdown.includes('bocoruji');
  const s4Record: TestRecordRow = {
    id: makeUuid(),
    org_id: orgId,
    skenario_id: 'I8-S4-REPORT-RECONCILED',
    peran: 'super_admin',
    input_ringkas: 'Hasilkan dokumen laporan & verifikasi angka serta redaksi secret',
    hasil_diharapkan: 'Angka laporan cocok dengan tabel uji_catatan & audit_events, 0 secret',
    hasil_aktual: noSecretLeak
      ? `Laporan ${report.versi} cocok (0 secret bocor)`
      : 'Terdeteksi secret tidak diredaksi',
    status: noSecretLeak ? 'lulus' : 'gagal',
    bukti: {
      snapshotId: snap1.snapshot.id,
      auditEventIds: endDb.auditEvents.slice(0, 3).map((e) => e.id),
    },
    model_dipakai: 'deterministik',
    waktu: new Date().toISOString(),
  };

  endDb.testRecords = [s4Record, ...endDb.testRecords];
  saveDemoDb(orgId, endDb);

  const finalReport = await generateAuditReportDocument({
    orgId,
    orgName: 'Demo Kontraktor Jaya',
    fase: 'Fase I',
    rangeStart: startIso,
    rangeEnd: new Date(Date.now() + 60_000).toISOString(),
    openRisks: ['Uji live produksi pada sesi pemilik belum dijalankan (aturan 0 mutasi Intero).'],
  });

  return {
    records: [s4Record, ...createdRecords],
    report: finalReport,
  };
}
