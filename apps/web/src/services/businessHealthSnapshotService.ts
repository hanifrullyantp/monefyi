import {
  DOMAIN_LABELS,
  computeBusinessHealthScore,
  runBusinessAudit,
  type AuditFindingDraft,
  type BusinessAuditSnapshot,
  type OperationalDomain,
} from '@agent-core/businessAuditor';
import { isNeverAutonomousAction } from '@agent-core/runtime';
import { supabase } from '../lib/supabase';
import type { ExtendedAgentOfficeRawData } from './hqAgentOfficeService';

export interface HealthClusterItem {
  clusterKey: string;
  title: string;
  explanation: string;
  domain: OperationalDomain;
  domainLabel: string;
  itemCount: number;
  autoFixable: boolean;
  actionType: string;
  reversible: boolean;
  isNeverAutonomous: boolean;
  isMoneyAction: boolean;
  impactScore: number;
  impactText?: string;
  route?: string;
}

export interface BusinessHealthPeriodSnapshot {
  id: string;
  orgId: string;
  periode: string;
  skor: number | null;
  previousSkor: number | null;
  trendDelta: number | null;
  skorPerDomain: Record<string, number | null>;
  jumlahPerluPerhatian: number;
  jumlahBisaDibereskanAi: number;
  jumlahButuhKeputusan: number;
  klasterRingkas: HealthClusterItem[];
  sumberScan: 'manual' | 'rescan_pasca_perbaikan' | 'terjadwal_lokal';
  dibuatAt: string;
}

/**
 * Daftar tindakan aman NON-UANG & REVERSIBLE yang boleh menawarkan tombol "Selalu setuju".
 * Tidak pernah mencakup intent never-autonomous atau transaksi uang/piutang/gaji/hapus data.
 */
export const SAFE_AUTO_APPROVE_ACTION_TYPES = new Set<string>([
  'update_empty_metadata',
  'propose_field_followup_task',
  'recalc_project_progress_cache',
  'expire_stale_portal_tokens',
  'group_duplicate_notifications',
]);

export function isEligibleForAlwaysApprove(params: {
  actionType: string;
  intentKey?: string;
  isMoneyAction?: boolean;
  reversible?: boolean;
}): boolean {
  if (params.isMoneyAction) return false;
  if (!params.reversible) return false;
  const intent = String(params.intentKey || params.actionType || '').trim();
  if (isNeverAutonomousAction(intent)) return false;
  return SAFE_AUTO_APPROVE_ACTION_TYPES.has(params.actionType);
}

export function getCurrentPeriodKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getPreviousPeriodKey(periode: string): string {
  const match = periode.match(/^(\d{4})-(\d{2})$/);
  if (!match) return periode;
  const y = Number(match[1]);
  const m = Number(match[2]);
  if (m === 1) return `${y - 1}-12`;
  return `${y}-${String(m - 1).padStart(2, '0')}`;
}

const HEALTH_SNAPSHOT_STORAGE_PREFIX = 'froyek.health.snapshot.v1:';

function readLocalHealthSnapshots(orgId: string): BusinessHealthPeriodSnapshot[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${HEALTH_SNAPSHOT_STORAGE_PREFIX}${orgId || 'demo'}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as BusinessHealthPeriodSnapshot[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalHealthSnapshots(orgId: string, list: BusinessHealthPeriodSnapshot[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${HEALTH_SNAPSHOT_STORAGE_PREFIX}${orgId || 'demo'}`,
      JSON.stringify(list.slice(0, 24)),
    );
  } catch {
    // Abaikan storage penuh
  }
}

function buildAuditSnapshotFromRaw(
  orgId: string,
  raw: ExtendedAgentOfficeRawData | null,
  resolvedFindingKeys: ReadonlySet<string>,
): BusinessAuditSnapshot {
  const projects = (raw?.projects ?? [])
    .filter((p) => !resolvedFindingKeys.has(`proj:${p.id}`))
    .map((p) => ({
      id: p.id,
      name: p.name,
      client_name: p.client_name || '',
      status: p.status,
      planned_start: p.start_date || '',
      planned_end: p.end_date || '',
      total_budget: Number(p.total_budget_planned || 0),
      progress_pct: Number(p.progress_percentage || 0),
      total_spent: Number(p.spent_amount || 0),
    }));

  const reminders = (raw?.financeReminders ?? []).filter(
    (r) => !resolvedFindingKeys.has(`rem:${r.id}`),
  );
  const rawReceivables = (raw?.receivables ?? []).filter(
    (r) => !resolvedFindingKeys.has(`rec:${r.id}`),
  );
  const bons = (raw?.pendingBons ?? []).filter(
    (b) => !resolvedFindingKeys.has(`bon:${b.id}`),
  );

  return {
    orgId,
    todayIso: new Date().toISOString().slice(0, 10),
    projects,
    workItems: [],
    rapItems: [],
    costRealizations: [],
    dailyLogs: [],
    projectIncomes: [],
    receivables: [
      ...rawReceivables.map((r) => ({
        id: r.id,
        party_name: r.debtor_name || 'Pelanggan',
        project_id: r.debtor_project_id ?? null,
        amount: Number(r.amount || 0),
        paid_amount: Number(r.paid_amount || 0),
        due_date: r.due_date || '2026-11-01',
        status: r.status || 'overdue',
      })),
      ...reminders.map((r, idx) => {
        const det = (r.detail_json ?? {}) as Record<string, unknown>;
        return {
          id: r.id || `rem-${idx}`,
          party_name: String(det.partner_name || r.title || 'Pelanggan'),
          project_id: det.project_id ? String(det.project_id) : null,
          amount: Number(det.amount_rp || 0),
          paid_amount: 0,
          due_date: String(det.due_date || '2026-11-01'),
          status: 'overdue',
        };
      }),
    ],
    payables: [],
    journalEntries: [],
    journalLines: [],
    financeAccounts: [],
    opexRealizations: [],
    parties: [],
    orgMembers: (raw?.members ?? []).map((m, idx) => ({
      id: m.id || `mem-${idx}`,
      user_id: m.user_id ?? null,
      role: m.role || 'worker',
      status: 'active',
    })),
    attendanceRecords: [],
    payrollEntries: [],
    bonRequests: bons.map((b, idx) => ({
      id: b.id || `bon-${idx}`,
      user_id: b.user_id ?? null,
      amount: Number(b.amount || 0),
      status: 'pending',
    })),
    purchaseRequisitions: [],
    purchaseOrders: [],
    purchaseReceipts: [],
    clientPortalTokens: [],
    csTickets: [],
    estimations: (raw?.estimations ?? []).map((e, idx) => ({
      id: String(e.id || `est-${idx}`),
      title: String(e.title || 'Estimasi'),
      status: String(e.status || 'draft'),
    })),
    inventoryItems: (raw?.pricelist ?? []).map((p, idx) => ({
      id: String(p.id || `mat-${idx}`),
      name: String(p.name || 'Material'),
    })),
  };
}

function humanizeAuditFieldText(text: string): string {
  return String(text ?? '')
    .replace(/\bposition\b/gi, 'jabatan')
    .replace(/\bphone\b/gi, 'nomor telepon')
    .replace(/\bclient_name\b/gi, 'nama klien')
    .replace(/\bplanned_start\b/gi, 'tanggal mulai')
    .replace(/\bplanned_end\b/gi, 'target selesai')
    .replace(/\btotal_budget_planned\b/gi, 'anggaran proyek')
    .replace(/\bprogress_percentage\b/gi, 'progres proyek')
    .replace(/\bplanner_daily_logs\b/gi, 'catatan harian proyek');
}

function classifyCluster(rootKey: string, items: readonly AuditFindingDraft[]): Omit<HealthClusterItem, 'impactScore'> {
  const first = items[0];
  const domainNormalized: OperationalDomain =
    first.domain === 'kandidat_detektor' ? 'proyek' : first.domain;
  const domainLabel = DOMAIN_LABELS[domainNormalized] ?? 'Usaha';
  const count = items.length;
  const maxImpactRp = Math.max(0, ...items.map((i) => Number(i.rupiahImpact || 0)));

  if (
    rootKey === 'tenggat_terlewat' ||
    rootKey === 'proyek_stagnan_n_hari' ||
    rootKey === 'keterlambatan_jadwal_proyek' ||
    rootKey === 'disiplin_update_proyek' ||
    rootKey === 'disiplin_bukti_lapangan'
  ) {
    return {
      clusterKey: rootKey,
      title: `${count} proyek perlu cek jadwal & progres lapangan`,
      explanation: 'Proyek mendekati/melewati target atau belum ada pembaruan progres terbaru.',
      domain: domainNormalized,
      domainLabel,
      itemCount: count,
      autoFixable: true,
      actionType: 'propose_field_followup_task',
      reversible: true,
      isNeverAutonomous: false,
      isMoneyAction: false,
      route: '/app?tab=projects',
    };
  }

  if (
    rootKey === 'pihak_master_kosong' ||
    rootKey === 'data_proyek_kurang' ||
    rootKey === 'master_pihak_belum_terbentuk' ||
    rootKey === 'kelengkapan_master_proyek' ||
    rootKey === 'sinkronisasi_status_proyek' ||
    rootKey === 'kualitas_data'
  ) {
    return {
      clusterKey: rootKey,
      title: `${count} data proyek atau kontak belum lengkap`,
      explanation: 'Kolom keterangan kosong bisa dilengkapi otomatis dari catatan tanpa mengubah angka uang.',
      domain: domainNormalized,
      domainLabel,
      itemCount: count,
      autoFixable: true,
      actionType: 'update_empty_metadata',
      reversible: true,
      isNeverAutonomous: false,
      isMoneyAction: false,
      route: '/app/database',
    };
  }

  if (rootKey === 'piutang_jatuh_tempo' || rootKey === 'penagihan_piutang_terlambat') {
    return {
      clusterKey: rootKey,
      title: `${count} tagihan klien sudah lewat jatuh tempo`,
      explanation: 'Keputusan menagih atau menandai lunas berdampak ke piutang sehingga butuh izin Anda setiap kali.',
      domain: domainNormalized,
      domainLabel,
      itemCount: count,
      autoFixable: false,
      actionType: 'prepare_receivable_reminder',
      reversible: false,
      isNeverAutonomous: true,
      isMoneyAction: true,
      impactText: maxImpactRp > 0 ? `Nilai piutang Rp ${Math.round(maxImpactRp).toLocaleString('id-ID')}` : undefined,
      route: '/app/finance-v2',
    };
  }

  if (
    rootKey === 'kasbon_menunggu' ||
    rootKey === 'saldo_janggal' ||
    rootKey === 'realisasi_tanpa_rap' ||
    rootKey === 'transaksi_tanpa_bukti_atau_ref' ||
    rootKey === 'kontrol_rap_realisasi' ||
    rootKey === 'manajemen_hutang_vendor' ||
    rootKey === 'jurnal_tidak_seimbang'
  ) {
    return {
      clusterKey: rootKey,
      title: `${count} catatan keuangan atau kasbon perlu keputusan Anda`,
      explanation: 'Berkaitan dengan kas/biaya sehingga tidak pernah diubah tanpa persetujuan pemilik.',
      domain: domainNormalized,
      domainLabel,
      itemCount: count,
      autoFixable: false,
      actionType: 'review_finance_approval',
      reversible: true,
      isNeverAutonomous: false,
      isMoneyAction: true,
      impactText: maxImpactRp > 0 ? `Dampak keuangan Rp ${Math.round(maxImpactRp).toLocaleString('id-ID')}` : undefined,
      route: '/app/finance-v2',
    };
  }

  return {
    clusterKey: rootKey,
    title: `${count} hal perlu diperiksa di ${domainLabel}`,
    explanation: humanizeAuditFieldText(
      first.description || 'Memerlukan konfirmasi singkat Anda agar data usaha tetap akurat.'
    ),
    domain: domainNormalized,
    domainLabel,
    itemCount: count,
    autoFixable: false,
    actionType: 'review_domain_finding',
    reversible: true,
    isNeverAutonomous: false,
    isMoneyAction: domainNormalized === 'keuangan',
    impactText: maxImpactRp > 0 ? `Perlu cek senilai Rp ${Math.round(maxImpactRp).toLocaleString('id-ID')}` : undefined,
    route: domainNormalized === 'sdm' ? '/app?tab=hr' : '/app?tab=projects',
  };
}

/**
 * Menjalankan scan kesehatan bisnis deterministik untuk periode tertentu (default bulanan)
 * dan mengembalikan 1 snapshot yang dipakai seragam oleh Dashboard dan Chat.
 */
export function runDeterministicHealthScan(params: {
  orgId: string;
  rawData: ExtendedAgentOfficeRawData | null;
  periode?: string;
  resolvedClusterKeys?: ReadonlySet<string> | readonly string[];
  sumberScan?: BusinessHealthPeriodSnapshot['sumberScan'];
}): BusinessHealthPeriodSnapshot {
  const periode = params.periode || getCurrentPeriodKey();
  const resolved = new Set<string>(params.resolvedClusterKeys ? Array.from(params.resolvedClusterKeys) : []);
  const auditSnap = buildAuditSnapshotFromRaw(params.orgId, params.rawData, resolved);
  const auditResult = runBusinessAudit(auditSnap);

  const activeFindings = auditResult.findings.filter((f) => !resolved.has(f.rootCauseKey));
  const grouped = new Map<string, AuditFindingDraft[]>();
  for (const f of activeFindings) {
    const k = f.rootCauseKey || f.detector;
    grouped.set(k, [...(grouped.get(k) ?? []), f]);
  }

  const clusters: HealthClusterItem[] = [];
  for (const [rootKey, list] of grouped.entries()) {
    const base = classifyCluster(rootKey, list);
    const maxSev = list.some((i) => i.severity === 'kritis')
      ? 4
      : list.some((i) => i.severity === 'tinggi')
        ? 3
        : list.some((i) => i.severity === 'sedang')
          ? 2
          : 1;
    const impactScore = maxSev * 100 + list.length * 10;
    clusters.push({ ...base, impactScore });
  }

  clusters.sort((a, b) => b.impactScore - a.impactScore);
  const topClusters = clusters.slice(0, 7);

  const jumlahPerluPerhatian = topClusters.reduce((s, c) => s + c.itemCount, 0);
  const jumlahBisaDibereskanAi = topClusters
    .filter((c) => c.autoFixable)
    .reduce((s, c) => s + c.itemCount, 0);
  const jumlahButuhKeputusan = Math.max(0, jumlahPerluPerhatian - jumlahBisaDibereskanAi);

  const recomputedHealth = computeBusinessHealthScore(activeFindings, auditSnap);

  const skorPerDomain: Record<string, number | null> = {};
  for (const d of recomputedHealth.domains) {
    skorPerDomain[d.domain] = d.score;
  }

  const prevHistory = readLocalHealthSnapshots(params.orgId);
  const prevPeriodKey = getPreviousPeriodKey(periode);
  const prevSnap =
    prevHistory.find((h) => h.periode === prevPeriodKey) ??
    prevHistory.find((h) => h.skor !== null && h.dibuatAt) ??
    null;

  const currentSkor = recomputedHealth.totalScore;

  const trendDelta =
    currentSkor !== null && prevSnap?.skor !== null && prevSnap?.skor !== undefined
      ? currentSkor - prevSnap.skor
      : null;

  const snap: BusinessHealthPeriodSnapshot = {
    id: `bhs-${Date.now()}`,
    orgId: params.orgId,
    periode,
    skor: currentSkor,
    previousSkor: prevSnap?.skor ?? null,
    trendDelta,
    skorPerDomain,
    jumlahPerluPerhatian,
    jumlahBisaDibereskanAi,
    jumlahButuhKeputusan,
    klasterRingkas: topClusters,
    sumberScan: params.sumberScan ?? 'manual',
    dibuatAt: new Date().toISOString(),
  };

  const nextList = [snap, ...prevHistory.filter((x) => x.id !== snap.id)];
  writeLocalHealthSnapshots(params.orgId, nextList);

  if (params.orgId && params.orgId !== 'demo') {
    void persistSnapshotToDb(snap);
  }

  return snap;
}

async function persistSnapshotToDb(snap: BusinessHealthPeriodSnapshot): Promise<void> {
  try {
    await supabase.from('planner_business_health_snapshots').insert({
      org_id: snap.orgId,
      periode: snap.periode,
      skor: snap.skor,
      skor_per_domain: snap.skorPerDomain,
      jumlah_perlu_perhatian: snap.jumlahPerluPerhatian,
      jumlah_bisa_dibereskan_ai: snap.jumlahBisaDibereskanAi,
      jumlah_butuh_keputusan: snap.jumlahButuhKeputusan,
      klaster_ringkas: snap.klasterRingkas,
      sumber_scan: snap.sumberScan,
      dibuat_at: snap.dibuatAt,
    });
  } catch {
    // Aman bila migrasi G6 belum dipasang ke DB produksi
  }
}

export function getLatestHealthSnapshot(
  orgId: string,
  periode = getCurrentPeriodKey(),
): BusinessHealthPeriodSnapshot | null {
  const list = readLocalHealthSnapshots(orgId);
  return list.find((s) => s.periode === periode) ?? list[0] ?? null;
}

/**
 * Mengembalikan snapshot saat ini untuk Dashboard & Chat agar angka selalu 100% sama.
 */
export function getOrComputePeriodHealthSnapshot(params: {
  orgId: string;
  rawData: ExtendedAgentOfficeRawData | null;
  periode?: string;
}): BusinessHealthPeriodSnapshot {
  const periode = params.periode || getCurrentPeriodKey();
  const existing = getLatestHealthSnapshot(params.orgId, periode);
  if (existing) return existing;
  return runDeterministicHealthScan({
    orgId: params.orgId,
    rawData: params.rawData,
    periode,
    sumberScan: 'manual',
  });
}
