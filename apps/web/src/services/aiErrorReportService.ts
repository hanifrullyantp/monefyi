import {
  containsUnredactedSecret,
  redactAuditPayload,
  sanitizeUntrustedAuditText,
} from '@agent-core/backup/redaction';
import type { SnapshotMetadata } from '@agent-core/backup/snapshotEngine';
import { supabase } from '../lib/supabase';
import { useAppStore } from '../store/appStore';
import {
  createBackupSnapshot,
  fetchBackupAuditStatus,
  recordAuditActionEvent,
  type BackupAuditStatusPayload,
} from './backupAuditService';
import { fetchRuntimeTraces, isValidUuid, logTrace } from './runtimeTracer';

export type AiIncidentKind = 'salah_pekerjaan' | 'gagal_eksekusi' | 'dicegah_firewall';

export type AiRecoveryStatus =
  | 'aman_dicegah'
  | 'perlu_ditinjau'
  | 'sudah_di_undo'
  | 'dipulihkan_backup';

export interface AiIncidentRecord {
  id: string;
  orgId: string;
  orgName?: string | null;
  userId?: string | null;
  sessionId?: string | null;
  messageId?: string | null;
  createdAt: string;
  kind: AiIncidentKind;
  severity: 'warning' | 'error' | 'critical';
  errorCode: string;
  title: string;
  detail: string;
  userPrompt?: string | null;
  targetPaths: string[];
  baseRev?: string | null;
  undoGroupId?: string | null;
  safetySnapshotId?: string | null;
  safetySnapshotAt?: string | null;
  recoveryStatus: AiRecoveryStatus;
  recoveredAt?: string | null;
  recoveryNote?: string | null;
}

export interface PreWriteSafetyBackupResult {
  snapshotId: string | null;
  snapshotAt: string | null;
  checksum: string | null;
  reusedRecent: boolean;
}

const INCIDENT_STORAGE_KEY = 'froyek.ai.incidentReports.v1';
const MAX_LOCAL_INCIDENTS = 200;
const RECENT_SNAPSHOT_WINDOW_MS = 10 * 60_000; // 10 menit

const memoryIncidents: AiIncidentRecord[] = [];
let hydratedFromStorage = false;
const recentSafetySnapshotByOrg = new Map<
  string,
  { snapshotId: string; snapshotAt: string; checksum: string; cachedAtMs: number }
>();

function makeIncidentId(): string {
  return `ai-inc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function hydrateLocalIncidents(): AiIncidentRecord[] {
  if (hydratedFromStorage) return memoryIncidents;
  hydratedFromStorage = true;
  if (typeof localStorage === 'undefined') return memoryIncidents;
  try {
    const raw = localStorage.getItem(INCIDENT_STORAGE_KEY);
    if (!raw) return memoryIncidents;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      memoryIncidents.splice(0, memoryIncidents.length, ...(parsed as AiIncidentRecord[]));
    }
  } catch {
    // abaikan bila storage terbatas
  }
  return memoryIncidents;
}

function persistLocalIncidents(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      INCIDENT_STORAGE_KEY,
      JSON.stringify(memoryIncidents.slice(0, MAX_LOCAL_INCIDENTS)),
    );
  } catch {
    // abaikan bila kuota penuh
  }
}

export function resetAiIncidentStoreForTest(): void {
  memoryIncidents.splice(0, memoryIncidents.length);
  recentSafetySnapshotByOrg.clear();
  hydratedFromStorage = true;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(INCIDENT_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
}

/**
 * Mengambil atau membuat Snapshot Backup Pengaman Otomatis (Fase I `backupAuditService`)
 * tepat sebelum AI menulis perubahan data, sehingga bila terjadi salah pekerjaan,
 * data selalu bisa dikembalikan lewat Undo instan maupun Mesin Waktu Backup.
 */
export async function ensurePreWriteSafetyBackup(params: {
  orgId: string;
  demoActive: boolean;
  reason?: string;
}): Promise<PreWriteSafetyBackupResult> {
  const orgKey = params.orgId || 'demo';
  const nowMs = Date.now();
  const cached = recentSafetySnapshotByOrg.get(orgKey);
  if (cached && nowMs - cached.cachedAtMs < RECENT_SNAPSHOT_WINDOW_MS) {
    return {
      snapshotId: cached.snapshotId,
      snapshotAt: cached.snapshotAt,
      checksum: cached.checksum,
      reusedRecent: true,
    };
  }

  try {
    const status = await fetchBackupAuditStatus(orgKey);
    const latestReady: SnapshotMetadata | undefined = status.snapshots.find(
      (s) => s.status === 'siap',
    );
    if (latestReady) {
      const snapMs = new Date(latestReady.dibuat_at).getTime();
      if (Number.isFinite(snapMs) && nowMs - snapMs < RECENT_SNAPSHOT_WINDOW_MS) {
        recentSafetySnapshotByOrg.set(orgKey, {
          snapshotId: latestReady.id,
          snapshotAt: latestReady.dibuat_at,
          checksum: latestReady.checksum,
          cachedAtMs: nowMs,
        });
        return {
          snapshotId: latestReady.id,
          snapshotAt: latestReady.dibuat_at,
          checksum: latestReady.checksum,
          reusedRecent: true,
        };
      }
    }

    const created = await createBackupSnapshot(orgKey, {
      pemicu: 'sebelum_perubahan_besar',
    });
    if (created?.snapshot?.id) {
      recentSafetySnapshotByOrg.set(orgKey, {
        snapshotId: created.snapshot.id,
        snapshotAt: created.snapshot.dibuat_at,
        checksum: created.snapshot.checksum,
        cachedAtMs: nowMs,
      });
      return {
        snapshotId: created.snapshot.id,
        snapshotAt: created.snapshot.dibuat_at,
        checksum: created.snapshot.checksum,
        reusedRecent: Boolean(created.deduplicated),
      };
    }
  } catch {
    // Jangan memblokir persetujuan user bila jaringan Edge backup lambat; snapshot Undo lokal + reversible_actions tetap aktif.
  }

  return {
    snapshotId: null,
    snapshotAt: null,
    checksum: null,
    reusedRecent: false,
  };
}

export function getLatestCachedSafetySnapshot(orgId: string): {
  snapshotId: string | null;
  snapshotAt: string | null;
} {
  const hit = recentSafetySnapshotByOrg.get(orgId || 'demo');
  return {
    snapshotId: hit?.snapshotId ?? null,
    snapshotAt: hit?.snapshotAt ?? null,
  };
}

/**
 * Mencatat laporan kesalahan / blokir firewall / salah pekerjaan AI ke:
 * 1) Penyimpanan persisten lokal (instan & bekerja di Mode Demo / offline)
 * 2) Jejak Audit Fase I (`audit_events` append-only ber-redaksi secret)
 * 3) Runtime Tracer Super Admin (`runtime_traces`)
 */
export function reportAiIncident(input: {
  orgId: string;
  orgName?: string | null;
  userId?: string | null;
  sessionId?: string | null;
  messageId?: string | null;
  kind: AiIncidentKind;
  severity?: 'warning' | 'error' | 'critical';
  errorCode: string;
  title: string;
  detail: string;
  userPrompt?: string | null;
  targetPaths?: readonly string[];
  baseRev?: string | null;
  undoGroupId?: string | null;
  safetySnapshotId?: string | null;
  safetySnapshotAt?: string | null;
  recoveryStatus?: AiRecoveryStatus;
}): AiIncidentRecord {
  hydrateLocalIncidents();
  const appState = useAppStore.getState();
  const orgId = input.orgId || appState.tenant?.id || 'demo';
  const cachedSnap = getLatestCachedSafetySnapshot(orgId);
  const safetySnapshotId = input.safetySnapshotId ?? cachedSnap.snapshotId;
  const safetySnapshotAt = input.safetySnapshotAt ?? cachedSnap.snapshotAt;

  const defaultRecovery: AiRecoveryStatus =
    input.recoveryStatus ??
    (input.kind === 'dicegah_firewall' ? 'aman_dicegah' : 'perlu_ditinjau');

  const safeTitle = sanitizeUntrustedAuditText(input.title, 160) || 'Laporan Insiden AI';
  const safeDetail = sanitizeUntrustedAuditText(input.detail, 400) || '-';
  const safePrompt = input.userPrompt
    ? sanitizeUntrustedAuditText(input.userPrompt, 240)
    : null;

  const record: AiIncidentRecord = {
    id: makeIncidentId(),
    orgId,
    orgName: input.orgName ?? appState.tenant?.name ?? null,
    userId: input.userId ?? appState.user?.id ?? null,
    sessionId: input.sessionId ?? null,
    messageId: input.messageId ?? null,
    createdAt: new Date().toISOString(),
    kind: input.kind,
    severity:
      input.severity ??
      (input.kind === 'gagal_eksekusi'
        ? 'error'
        : input.kind === 'salah_pekerjaan'
          ? 'warning'
          : 'warning'),
    errorCode: sanitizeUntrustedAuditText(input.errorCode, 64) || 'AI_INCIDENT',
    title: safeTitle,
    detail: safeDetail,
    userPrompt: safePrompt,
    targetPaths: (input.targetPaths ?? []).map((p) => sanitizeUntrustedAuditText(p, 140)),
    baseRev: input.baseRev ?? null,
    undoGroupId: input.undoGroupId ?? null,
    safetySnapshotId,
    safetySnapshotAt,
    recoveryStatus: defaultRecovery,
    recoveredAt:
      defaultRecovery === 'sudah_di_undo' || defaultRecovery === 'dipulihkan_backup'
        ? new Date().toISOString()
        : null,
  };

  memoryIncidents.unshift(record);
  if (memoryIncidents.length > MAX_LOCAL_INCIDENTS) {
    memoryIncidents.length = MAX_LOCAL_INCIDENTS;
  }
  persistLocalIncidents();

  // Sinkronkan ke jejak audit append-only Fase I (demo & live)
  void recordAuditActionEvent({
    orgId,
    aktorId: record.userId,
    aksi: `ai_incident.${record.kind}`,
    entitas: record.targetPaths[0] || 'chat_ai_agent',
    entitasId: record.undoGroupId || record.id,
    nilaiSebelum: redactAuditPayload({
      baseRev: record.baseRev,
      safetySnapshotId: record.safetySnapshotId,
      userPrompt: record.userPrompt,
    }),
    nilaiSesudah: redactAuditPayload({
      errorCode: record.errorCode,
      recoveryStatus: record.recoveryStatus,
      targetPaths: record.targetPaths,
    }),
    sumber: 'chat',
    sesiId: record.sessionId,
    hasil:
      record.kind === 'dicegah_firewall'
        ? 'ditolak'
        : record.kind === 'salah_pekerjaan'
          ? 'dibatalkan'
          : 'gagal',
    catatan: `[${record.errorCode}] ${record.title} — ${record.detail}`,
  }).catch(() => {
    // non-blocking
  });

  // Sinkronkan ke runtime_traces Super Admin bila dalam sesi live
  logTrace(
    `ai_incident_${record.kind}`,
    {
      component: 'aiErrorReportService',
      message: `[${record.errorCode}] ${record.title}: ${record.detail}`,
      tenant_id: isValidUuid(orgId) ? orgId : undefined,
      user_id: isValidUuid(record.userId) ? record.userId! : undefined,
      metadata: {
        incident_id: record.id,
        kind: record.kind,
        error_code: record.errorCode,
        undo_group_id: record.undoGroupId,
        safety_snapshot_id: record.safetySnapshotId,
        base_rev: record.baseRev,
        recovery_status: record.recoveryStatus,
        target_paths: record.targetPaths,
      },
    },
    record.severity === 'error' ? 'error' : 'warning',
  );

  return record;
}

export function markAiIncidentRecovered(params: {
  incidentId?: string;
  undoGroupId?: string;
  status: 'sudah_di_undo' | 'dipulihkan_backup';
  note?: string;
}): number {
  hydrateLocalIncidents();
  let updatedCount = 0;
  const nowIso = new Date().toISOString();

  for (const item of memoryIncidents) {
    const matchById = Boolean(params.incidentId && item.id === params.incidentId);
    const matchByUndo = Boolean(params.undoGroupId && item.undoGroupId === params.undoGroupId);
    if (matchById || matchByUndo) {
      item.recoveryStatus = params.status;
      item.recoveredAt = nowIso;
      if (params.note) {
        item.recoveryNote = sanitizeUntrustedAuditText(params.note, 200);
      }
      updatedCount += 1;
    }
  }

  if (updatedCount > 0) {
    persistLocalIncidents();
  }
  return updatedCount;
}

export function listLocalAiIncidents(orgId?: string): AiIncidentRecord[] {
  const all = hydrateLocalIncidents();
  if (!orgId || orgId === 'all') return [...all];
  return all.filter((x) => x.orgId === orgId);
}

/**
 * Memuat gabungan laporan insiden AI untuk Super Admin dari:
 * - Memori persisten lokal
 * - Tabel `audit_events` (baris gagal / ditolak / dibatalkan / ai_incident.*)
 * - Tabel `runtime_traces` (`ai_incident_*`)
 * serta menyertakan status snapshot backup otomatis Fase I.
 */
export async function fetchSuperAdminAiIncidentDashboard(params?: {
  orgId?: string;
}): Promise<{
  incidents: AiIncidentRecord[];
  backupStatus: BackupAuditStatusPayload | null;
  activeReversibleUndoIds: Set<string>;
}> {
  const appState = useAppStore.getState();
  const targetOrgId =
    params?.orgId || appState.tenant?.id || (appState.isDemoMode ? 'demo' : 'demo');
  const mergedMap = new Map<string, AiIncidentRecord>();

  for (const local of listLocalAiIncidents(params?.orgId)) {
    mergedMap.set(local.id, { ...local });
  }

  let backupStatus: BackupAuditStatusPayload | null = null;
  try {
    backupStatus = await fetchBackupAuditStatus(targetOrgId);
    for (const ev of backupStatus.auditEvents ?? []) {
      const isAiIncident =
        ev.aksi.startsWith('ai_incident.') ||
        ev.hasil === 'gagal' ||
        ev.hasil === 'ditolak' ||
        (ev.sumber === 'chat' && ev.hasil === 'dibatalkan');
      if (!isAiIncident) continue;

      const undoId = ev.entitas_id && ev.entitas_id.startsWith('ws-undo-')
        ? ev.entitas_id
        : ev.entitas_id && ev.entitas_id.startsWith('undo-')
          ? ev.entitas_id
          : null;
      const alreadyExists = Array.from(mergedMap.values()).some(
        (m) => (undoId && m.undoGroupId === undoId && m.createdAt.slice(0, 16) === ev.waktu.slice(0, 16)) || m.id === ev.id,
      );
      if (alreadyExists) continue;

      const kind: AiIncidentKind =
        ev.hasil === 'ditolak'
          ? 'dicegah_firewall'
          : ev.hasil === 'dibatalkan'
            ? 'salah_pekerjaan'
            : 'gagal_eksekusi';
      const beforeObj = (ev.nilai_sebelum ?? {}) as Record<string, unknown>;
      const afterObj = (ev.nilai_sesudah ?? {}) as Record<string, unknown>;
      mergedMap.set(`audit-${ev.id}`, {
        id: `audit-${ev.id}`,
        orgId: ev.org_id,
        userId: ev.aktor_id,
        sessionId: ev.sesi_id,
        createdAt: ev.waktu,
        kind,
        severity: kind === 'gagal_eksekusi' ? 'error' : 'warning',
        errorCode: String(afterObj.errorCode || ev.aksi).slice(0, 64),
        title: sanitizeUntrustedAuditText(ev.catatan || ev.aksi, 140),
        detail: sanitizeUntrustedAuditText(ev.catatan || `Sumber: ${ev.sumber}`, 320),
        userPrompt: beforeObj.userPrompt ? String(beforeObj.userPrompt) : null,
        targetPaths: Array.isArray(afterObj.targetPaths)
          ? afterObj.targetPaths.map(String)
          : [ev.entitas],
        baseRev: beforeObj.baseRev ? String(beforeObj.baseRev) : null,
        undoGroupId: undoId,
        safetySnapshotId: beforeObj.safetySnapshotId ? String(beforeObj.safetySnapshotId) : null,
        recoveryStatus:
          (afterObj.recoveryStatus as AiRecoveryStatus | undefined) ||
          (kind === 'dicegah_firewall'
            ? 'aman_dicegah'
            : kind === 'salah_pekerjaan'
              ? 'sudah_di_undo'
              : 'perlu_ditinjau'),
      });
    }
  } catch {
    // tetap tampilkan data lokal bila offline
  }

  const activeReversibleUndoIds = new Set<string>();
  if (!appState.isDemoMode && isValidUuid(targetOrgId)) {
    try {
      const [traces, revRes] = await Promise.all([
        fetchRuntimeTraces({ limit: 80, hours: 72 }).catch(() => []),
        supabase
          .from('planner_reversible_actions')
          .select('entity_id, status')
          .eq('org_id', targetOrgId)
          .order('created_at', { ascending: false })
          .limit(50),
      ]);

      for (const r of revRes.data ?? []) {
        const eid = String((r as { entity_id?: string }).entity_id || '');
        const st = String((r as { status?: string }).status || '');
        if (eid && st === 'active') {
          activeReversibleUndoIds.add(eid);
        } else if (eid && st === 'undone') {
          for (const item of mergedMap.values()) {
            if (item.undoGroupId === eid && item.recoveryStatus === 'perlu_ditinjau') {
              item.recoveryStatus = 'sudah_di_undo';
            }
          }
        }
      }

      for (const tr of traces) {
        if (!tr.event_type.startsWith('ai_incident_')) continue;
        const meta = (tr.metadata ?? {}) as Record<string, unknown>;
        const incId = String(meta.incident_id || `trace-${tr.id}`);
        if (mergedMap.has(incId)) continue;
        const kind = (meta.kind as AiIncidentKind) || 'gagal_eksekusi';
        mergedMap.set(incId, {
          id: incId,
          orgId: tr.tenant_id || targetOrgId,
          userId: tr.user_id ?? null,
          createdAt: tr.created_at,
          kind,
          severity: tr.severity === 'error' || tr.severity === 'critical' ? 'error' : 'warning',
          errorCode: String(meta.error_code || tr.event_type),
          title: sanitizeUntrustedAuditText(tr.message || tr.event_type, 140),
          detail: sanitizeUntrustedAuditText(tr.message || '', 320),
          targetPaths: Array.isArray(meta.target_paths) ? meta.target_paths.map(String) : [],
          baseRev: meta.base_rev ? String(meta.base_rev) : null,
          undoGroupId: meta.undo_group_id ? String(meta.undo_group_id) : null,
          safetySnapshotId: meta.safety_snapshot_id ? String(meta.safety_snapshot_id) : null,
          recoveryStatus:
            (meta.recovery_status as AiRecoveryStatus) ||
            (kind === 'dicegah_firewall' ? 'aman_dicegah' : 'perlu_ditinjau'),
        });
      }
    } catch {
      // non-blocking
    }
  }

  const incidents = Array.from(mergedMap.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );

  return {
    incidents,
    backupStatus,
    activeReversibleUndoIds,
  };
}

export function buildAiIncidentMarkdownReport(params: {
  orgId: string;
  incidents: readonly AiIncidentRecord[];
  backupStatus: BackupAuditStatusPayload | null;
}): string {
  const latestSnap = params.backupStatus?.snapshots.find((s) => s.status === 'siap') ?? null;
  const blockedCount = params.incidents.filter((i) => i.kind === 'dicegah_firewall').length;
  const wrongWorkCount = params.incidents.filter((i) => i.kind === 'salah_pekerjaan').length;
  const execErrCount = params.incidents.filter((i) => i.kind === 'gagal_eksekusi').length;
  const pendingCount = params.incidents.filter((i) => i.recoveryStatus === 'perlu_ditinjau').length;

  const lines: string[] = [
    `# Laporan Kesalahan, Blokir Firewall & Pemulihan Backup AI — Froyek`,
    ``,
    `- **Organisasi:** \`${params.orgId}\``,
    `- **Dibuat Pada:** ${new Date().toISOString()}`,
    `- **Snapshot Backup Pengaman Terakhir:** ${
      latestSnap
        ? `\`${latestSnap.id}\` (${latestSnap.status.toUpperCase()} · ${latestSnap.total_baris} baris · ${latestSnap.dibuat_at})`
        : 'Belum ada snapshot'
    }`,
    `- **Ringkasan Insiden:** Total ${params.incidents.length} · Salah Pekerjaan ${wrongWorkCount} · Gagal Eksekusi ${execErrCount} · Dicegah 8-Gate Firewall ${blockedCount} · Menunggu Tinjauan ${pendingCount}`,
    ``,
    `## Rincian Kejadian`,
    ``,
  ];

  if (params.incidents.length === 0) {
    lines.push(`Tidak ada kesalahan atau insiden AI yang tercatat.`);
  } else {
    for (const inc of params.incidents.slice(0, 100)) {
      lines.push(
        `- **[${inc.createdAt}] [${inc.kind.toUpperCase()}] \`${inc.errorCode}\`** — ${inc.title}`,
        `  - Detail: ${inc.detail}`,
        `  - Alamat/Entitas: ${inc.targetPaths.join(', ') || '-'} · Revisi: \`${inc.baseRev || '-'}\` · Undo ID: \`${inc.undoGroupId || '-'}\` · Backup ID: \`${inc.safetySnapshotId || '-'}\` · Status: **${inc.recoveryStatus}**`,
      );
    }
  }

  const md = lines.join('\n');
  if (containsUnredactedSecret(md)) {
    throw new Error('Laporan ditolak karena terdeteksi pola kunci rahasia.');
  }
  return md;
}
