/**
 * Penyusun & Eksekutor Rencana Orkestrator Bertahap (Fase D3 & D6 Backend).
 * Self-contained TypeScript murni — hanya mengimpor modul saudara di agent-core/src (atau _shared/agent/).
 *
 * Prinsip keras:
 * - Anggaran permintaan LLM <= PLAN_REQUEST_BUDGET (60) per rencana penuh.
 * - Nominal rupiah & evidence_refs selalu berasal dari kode / DB, bukan karangan LLM.
 * - Setiap langkah yang mengubah data tervalidasi oleh TOOLS + validateToolArgs atau allowlist Kelas A.
 * - 29 intent terlarang (isNeverAutonomousAction) selalu dipaksa ke B_draf_persetujuan (khusus pemilik).
 * - Keterbatasan tool/skema otomatis diturunkan ke D_keterbatasan_sistem + antrean Keluhan Sistem.
 */

import {
  computeBusinessHealthScore,
  DOMAIN_LABELS,
  IMPACT_KIND_META,
  resolveDetectorImpactKind,
  type AuditFindingDraft,
  type BusinessAuditSnapshot,
  type BusinessHealthReport,
  type ImpactKind,
  type OperationalDomain,
} from './businessAuditor.ts';
import { validateToolArgs } from './loop.ts';
import { TOOLS, type OrgRole } from './registry.ts';
import { canonicalizeActionKey, isNeverAutonomousAction, type Autonomy } from './runtime.ts';

export const PLAN_REQUEST_BUDGET = 60;

export const PLAN_STAGES = [
  'pindai',
  'akar_masalah',
  'urutan',
  'langkah_agen',
  'validasi',
  'finalisasi',
] as const;

export type PlanStage = (typeof PLAN_STAGES)[number];

export type PlanStatus =
  | 'menyusun'
  | 'tertunda'
  | 'siap'
  | 'menunggu_persetujuan'
  | 'disetujui'
  | 'berjalan'
  | 'dijeda'
  | 'selesai'
  | 'sebagian'
  | 'dibatalkan'
  | 'gagal';

export type FixClass =
  | 'A_otomatis_reversible'
  | 'B_draf_persetujuan'
  | 'C_tanya_manusia'
  | 'D_keterbatasan_sistem';

export type OwnerAgentKey = 'manager' | 'proyek' | 'keuangan' | 'sdm' | 'purchasing' | 'cs';
export type CoreAgentId = 'manager' | 'project' | 'finance' | 'hr' | 'purchasing' | 'cs';

export type StepRisk = 'rendah' | 'sedang' | 'tinggi' | 'kritis';

export type StepStatus =
  | 'diusulkan'
  | 'disetujui'
  | 'ditolak'
  | 'antre'
  | 'berjalan'
  | 'selesai'
  | 'gagal'
  | 'dilewati'
  | 'diurungkan';

export type KanbanColumn =
  | 'temuan'
  | 'direncanakan'
  | 'menunggu_persetujuan'
  | 'dikerjakan'
  | 'selesai'
  | 'gagal_dibatalkan';

export const CLASS_A_ALLOWLIST_TOOLS = [
  'create_field_followup_task',
  'recalc_project_derived_totals',
  'mark_portal_token_expired',
  'propose_notification',
] as const;

export const CLASS_A_INTERNAL_TOOL_SET = new Set<string>(CLASS_A_ALLOWLIST_TOOLS);

export const OWNER_AGENT_LABELS: Record<OwnerAgentKey, string> = {
  manager: 'General Manager',
  proyek: 'Agen Proyek',
  keuangan: 'Agen Keuangan',
  sdm: 'Agen SDM',
  purchasing: 'Agen Purchasing',
  cs: 'Agen CS & Klien',
};

export const DOMAIN_TO_OWNER_AGENT: Record<OperationalDomain, OwnerAgentKey> = {
  proyek: 'proyek',
  keuangan: 'keuangan',
  sdm: 'sdm',
  purchasing: 'purchasing',
  cs: 'cs',
  kualitas_data: 'manager',
};

export function ownerAgentToCoreId(agent: OwnerAgentKey): CoreAgentId {
  switch (agent) {
    case 'proyek':
      return 'project';
    case 'keuangan':
      return 'finance';
    case 'sdm':
      return 'hr';
    default:
      return agent;
  }
}

export function coreIdToOwnerAgent(core: string): OwnerAgentKey {
  const norm = String(core || '').trim().toLowerCase();
  if (norm === 'project' || norm === 'proyek') return 'proyek';
  if (norm === 'finance' || norm === 'keuangan') return 'keuangan';
  if (norm === 'hr' || norm === 'sdm') return 'sdm';
  if (norm === 'purchasing') return 'purchasing';
  if (norm === 'cs') return 'cs';
  return 'manager';
}

export const DOMAIN_DEPENDENCY_RANK: Record<string, number> = {
  kualitas_data: 1,
  kelengkapan_master_proyek: 2,
  master_pihak_belum_terbentuk: 2,
  validasi_tanggal_master: 2,
  duplikasi_master_data: 2,
  integritas_relasi_data: 2,
  sdm_absensi: 3,
  integritas_absensi_sdm: 3,
  onboarding_aktivasi_tim: 3,
  kepatuhan_absensi_lapangan: 3,
  kontrol_rap_realisasi: 4,
  disiplin_update_proyek: 4,
  disiplin_bukti_lapangan: 4,
  keterlambatan_jadwal_proyek: 4,
  sinkronisasi_status_proyek: 4,
  rekonsiliasi_payroll_absensi: 5,
  penyelesaian_kasbon_sdm: 5,
  integritas_buku_besar: 6,
  duplikasi_pencatatan_transaksi: 6,
  disiplin_bukti_keuangan: 6,
  sinkronisasi_total_turunan: 6,
  anomali_input_nominal: 6,
  antrean_pengadaan_vendor: 7,
  penerimaan_barang_proyek: 7,
  manajemen_hutang_vendor: 7,
  penagihan_piutang_terlambat: 8,
  retensi_komunikasi_klien: 9,
  sla_layanan_klien: 9,
  followup_penawaran_klien: 9,
};

export type RootCauseCluster = {
  rootCauseKey: string;
  domain: OperationalDomain;
  ownerAgent: OwnerAgentKey;
  title: string;
  findingCount: number;
  maxSeverity: AuditFindingDraft['severity'];
  totalRupiahImpact: number;
  primaryImpactKind: ImpactKind;
  impactSummaryByKind: Record<ImpactKind, number>;
  oldestAgeDays: number;
  detectors: string[];
  findingKeys: string[];
  sampleEvidenceRefs: string[];
  dependencyRank: number;
  reviewStatus: 'ok' | 'perlu_ditinjau';
  llmSummary?: string;
};

export type PlanStepDraft = {
  seq: number;
  ownerAgent: OwnerAgentKey;
  domain: OperationalDomain;
  title: string;
  description: string;
  findingKeys: string[];
  rootCauseKey: string;
  fixClass: FixClass;
  risk: StepRisk;
  rupiahImpact: number;
  toolName: string | null;
  intent: string | null;
  params: Record<string, unknown>;
  dependsOnSeqs: number[];
  verification: string;
  rollbackNote: string;
  status: StepStatus;
  requiresApproval: boolean;
  kanbanColumn: KanbanColumn;
  evidenceRefs: string[];
  lockedReason?: string;
};

export type LimitationDraft = {
  ownerAgent: OwnerAgentKey;
  domain: OperationalDomain;
  feature: string;
  hambatan: string;
  penyebab: string;
  usulan: string;
  contohTemuan: string[];
  jumlahTerdampak: number;
  severity: 'kritis' | 'tinggi' | 'sedang' | 'rendah';
  dedupeKey: string;
};

export type UntouchedItem = {
  title: string;
  domain: OperationalDomain;
  reason: string;
  evidenceRefs: string[];
};

const SEV_RANK: Record<AuditFindingDraft['severity'], number> = {
  info: 0,
  rendah: 1,
  sedang: 2,
  tinggi: 3,
  kritis: 4,
};

function higherSeverity(
  a: AuditFindingDraft['severity'],
  b: AuditFindingDraft['severity'],
): AuditFindingDraft['severity'] {
  return SEV_RANK[a] >= SEV_RANK[b] ? a : b;
}

const ROOT_CAUSE_TITLES: Record<string, string> = {
  kelengkapan_master_proyek: 'Kelengkapan data inti & penanggung jawab proyek',
  master_pihak_belum_terbentuk: 'Master pihak (supplier/klien) belum terhubung di transaksi',
  validasi_tanggal_master: 'Tanggal mulai/selesai proyek & transaksi tidak valid',
  duplikasi_master_data: 'Duplikasi master proyek atau pihak',
  integritas_relasi_data: 'Referensi relasi yatim antar-tabel',
  integritas_absensi_sdm: 'Validasi absensi geofence & catatan ganda',
  onboarding_aktivasi_tim: 'Aktivasi akun anggota organisasi tertunda',
  kepatuhan_absensi_lapangan: 'Pekerja aktif belum memiliki log absen rutin',
  kelengkapan_data_sdm: 'Data kontak/rekening karyawan belum lengkap',
  tata_kelola_akses_sdm: 'Ketidakwajaran peran/akses anggota',
  kontrol_rap_realisasi: 'Realisasi & PO melebihi atau terlepas dari RAP',
  disiplin_update_proyek: 'Proyek aktif stagnan tanpa log harian baru',
  disiplin_bukti_lapangan: 'Klaim progres belum dilengkapi foto bukti',
  keterlambatan_jadwal_proyek: 'Tenggat proyek & item kerja terlewati',
  sinkronisasi_status_proyek: 'Status proyek tidak selaras persentase progres',
  rekonsiliasi_payroll_absensi: 'Selisih perhitungan gaji & hari absensi',
  penyelesaian_kasbon_sdm: 'Kasbon menggantung tanpa penyelesaian payroll/jurnal',
  integritas_buku_besar: 'Jurnal tidak seimbang atau saldo kas negatif',
  duplikasi_pencatatan_transaksi: 'Dugaan duplikasi pencatatan realisasi biaya',
  disiplin_bukti_keuangan: 'Pengeluaran proyek/opex tanpa lampiran nota',
  sinkronisasi_total_turunan: 'Total biaya/pemasukan/estimasi tidak cocok dengan komponen',
  anomali_input_nominal: 'Outlier nominal ekstrem pada realisasi biaya',
  antrean_pengadaan_vendor: 'PR pengadaan menggantung belum menjadi PO',
  penerimaan_barang_proyek: 'PO belum memiliki catatan penerimaan barang (GRN)',
  manajemen_hutang_vendor: 'Hutang vendor tanpa jadwal atau lewat jatuh tempo',
  penagihan_piutang_terlambat: 'Piutang klien jatuh tempo perlu tindak lanjut tagihan',
  retensi_komunikasi_klien: 'Token portal klien kadaluarsa masih terbuka',
  sla_layanan_klien: 'Tiket pertanyaan klien melewati batas SLA respons',
  followup_penawaran_klien: 'Penawaran terkirim belum ditindaklanjuti',
};

export function clusterFindingsDeterministic(findings: readonly AuditFindingDraft[]): RootCauseCluster[] {
  const map = new Map<string, RootCauseCluster & { _entityByKind: Map<string, number> }>();

  for (const f of findings) {
    if (f.domain === 'kandidat_detektor') continue;
    const dom = f.domain as OperationalDomain;
    const rcKey = f.rootCauseKey || `${dom}:${f.detector}`;
    const clusterId = `${dom}::${rcKey}`;
    const kind = f.impactKind ?? resolveDetectorImpactKind(f.detector);
    const moneyRp = IMPACT_KIND_META[kind].countsAsMoney ? Math.max(0, Math.round(f.rupiahImpact || 0)) : 0;
    const entityKey = `${kind}::${f.entityType}:${f.entityId}`;
    const existing = map.get(clusterId);

    if (!existing) {
      const entityByKind = new Map<string, number>();
      entityByKind.set(entityKey, moneyRp);
      map.set(clusterId, {
        rootCauseKey: rcKey,
        domain: dom,
        ownerAgent: DOMAIN_TO_OWNER_AGENT[dom],
        title: ROOT_CAUSE_TITLES[rcKey] || `Kelompok ${rcKey.replace(/_/g, ' ')}`,
        findingCount: 1,
        maxSeverity: f.severity,
        totalRupiahImpact: moneyRp,
        primaryImpactKind: kind,
        impactSummaryByKind: {
          uang_bisa_ditagih: kind === 'uang_bisa_ditagih' ? moneyRp : 0,
          uang_keluar_tanpa_bukti: kind === 'uang_keluar_tanpa_bukti' ? moneyRp : 0,
          selisih_saldo: kind === 'selisih_saldo' ? moneyRp : 0,
          nilai_pekerjaan_terancam: kind === 'nilai_pekerjaan_terancam' ? moneyRp : 0,
          kelebihan_biaya: kind === 'kelebihan_biaya' ? moneyRp : 0,
          non_nominal: 0,
        },
        oldestAgeDays: Math.max(0, Math.round(f.ageDays || 0)),
        detectors: [f.detector],
        findingKeys: [f.dedupeKey],
        sampleEvidenceRefs: f.evidenceRefs.slice(0, 4),
        dependencyRank: DOMAIN_DEPENDENCY_RANK[rcKey] ?? DOMAIN_DEPENDENCY_RANK[dom] ?? 5,
        reviewStatus: 'ok',
        _entityByKind: entityByKind,
      });
    } else {
      existing.findingCount += 1;
      existing.maxSeverity = higherSeverity(existing.maxSeverity, f.severity);
      existing.oldestAgeDays = Math.max(existing.oldestAgeDays, Math.round(f.ageDays || 0));
      const prevEntityRp = existing._entityByKind.get(entityKey) ?? 0;
      if (moneyRp > prevEntityRp) {
        existing._entityByKind.set(entityKey, moneyRp);
      }
      if (!existing.detectors.includes(f.detector)) existing.detectors.push(f.detector);
      existing.findingKeys.push(f.dedupeKey);
      for (const ref of f.evidenceRefs) {
        if (existing.sampleEvidenceRefs.length < 6 && !existing.sampleEvidenceRefs.includes(ref)) {
          existing.sampleEvidenceRefs.push(ref);
        }
      }
    }
  }

  return Array.from(map.values())
    .map(({ _entityByKind, ...c }) => {
      const sumByKind: Record<ImpactKind, number> = {
        uang_bisa_ditagih: 0,
        uang_keluar_tanpa_bukti: 0,
        selisih_saldo: 0,
        nilai_pekerjaan_terancam: 0,
        kelebihan_biaya: 0,
        non_nominal: 0,
      };
      const maxPerEntityAcrossKinds = new Map<string, number>();
      for (const [key, val] of _entityByKind.entries()) {
        const [kindStr, entKey] = key.split('::');
        const k = (kindStr as ImpactKind) || 'non_nominal';
        sumByKind[k] = (sumByKind[k] ?? 0) + val;
        const prev = maxPerEntityAcrossKinds.get(entKey) ?? 0;
        if (val > prev) maxPerEntityAcrossKinds.set(entKey, val);
      }
      let totalDeduped = 0;
      for (const v of maxPerEntityAcrossKinds.values()) totalDeduped += v;
      let topKind: ImpactKind = 'non_nominal';
      let topVal = 0;
      for (const k of ['uang_bisa_ditagih', 'selisih_saldo', 'nilai_pekerjaan_terancam', 'kelebihan_biaya', 'uang_keluar_tanpa_bukti'] as ImpactKind[]) {
        if (sumByKind[k] > topVal) {
          topVal = sumByKind[k];
          topKind = k;
        }
      }
      return {
        ...c,
        totalRupiahImpact: totalDeduped,
        primaryImpactKind: topKind,
        impactSummaryByKind: sumByKind,
      };
    })
    .sort((a, b) => {
      if (a.dependencyRank !== b.dependencyRank) return a.dependencyRank - b.dependencyRank;
      if (SEV_RANK[a.maxSeverity] !== SEV_RANK[b.maxSeverity]) return SEV_RANK[b.maxSeverity] - SEV_RANK[a.maxSeverity];
      return b.totalRupiahImpact - a.totalRupiahImpact;
    });
}

export function buildDomainClusterPrompt(domain: OperationalDomain, clusters: readonly RootCauseCluster[]): {
  systemPrompt: string;
  userPrompt: string;
} {
  const compact = clusters.map((c) => ({
    rootCauseKey: c.rootCauseKey,
    title: c.title,
    findingCount: c.findingCount,
    maxSeverity: c.maxSeverity,
    totalRupiahImpact: c.totalRupiahImpact,
    detectors: c.detectors,
    evidence: c.sampleEvidenceRefs.slice(0, 2),
  }));

  return {
    systemPrompt: [
      `Anda General Manager Froyek menganalisa akar masalah domain ${DOMAIN_LABELS[domain]}.`,
      'Bahasa Indonesia ringkas, faktual. DILARANG mengarang angka atau menambah temuan baru.',
      'Keluarkan HANYA 1 JSON valid: {"summary":string,"clusters":[{"root_cause_key":string,"explanation":string,"recommended_priority":number}]}',
    ].join('\n'),
    userPrompt: `Statistik klaster domain ${domain}: ${JSON.stringify(compact).slice(0, 2800)}`,
  };
}

export function buildAgentStepsPrompt(
  agent: OwnerAgentKey,
  clusters: readonly RootCauseCluster[],
): { systemPrompt: string; userPrompt: string } {
  const compact = clusters.map((c) => ({
    rootCauseKey: c.rootCauseKey,
    title: c.title,
    findingCount: c.findingCount,
    rupiahImpact: c.totalRupiahImpact,
    detectors: c.detectors,
  }));

  return {
    systemPrompt: [
      `Anda ${OWNER_AGENT_LABELS[agent]} menyusun ringkasan arahan tindakan di Froyek.`,
      'Bahasa Indonesia jelas untuk pemilik bisnis. DILARANG mengarang nominal baru.',
      'Keluarkan HANYA 1 JSON valid: {"steps":[{"root_cause_key":string,"title":string,"verification":string}]}',
    ].join('\n'),
    userPrompt: `Klaster tanggung jawab ${agent}: ${JSON.stringify(compact).slice(0, 2400)}`,
  };
}

function mapClusterToTemplate(cluster: RootCauseCluster, findings: readonly AuditFindingDraft[]): {
  fixClass: FixClass;
  toolName: string | null;
  intent: string | null;
  params: Record<string, unknown>;
  title: string;
  description: string;
  verification: string;
  rollbackNote: string;
  limitation?: Omit<LimitationDraft, 'dedupeKey'>;
} {
  const clusterFindings = findings.filter((f) => cluster.findingKeys.includes(f.dedupeKey));
  const first = clusterFindings[0];
  const sampleProjectId = first?.evidenceRefs.find((r) => r.startsWith('planner_projects:'))?.split(':')[1] || first?.entityId || 'org';

  switch (cluster.rootCauseKey) {
    case 'sinkronisasi_total_turunan':
      return {
        fixClass: 'A_otomatis_reversible',
        toolName: 'recalc_project_derived_totals',
        intent: 'recalc_project_derived_totals',
        params: { project_id: sampleProjectId, scope: 'cost_and_income' },
        title: `Hitung ulang total turunan biaya/pemasukan (${cluster.findingCount} entitas)`,
        description: 'Menyelaraskan total_spent dan total_received proyek terhadap penjumlahan baris realisasi/pemasukan nyata.',
        verification: 'Bandingkan total_spent & total_received dengan SUM(realisasi/pemasukan) -> selisih Rp 0.',
        rollbackNote: 'Nilai lama total_spent/total_received disimpan di planner_reversible_actions (Undo 1-klik 7 hari).',
      };

    case 'disiplin_update_proyek':
    case 'disiplin_bukti_lapangan':
    case 'keterlambatan_jadwal_proyek':
    case 'kepatuhan_absensi_lapangan':
      return {
        fixClass: 'A_otomatis_reversible',
        toolName: 'create_field_followup_task',
        intent: 'create_field_followup_task',
        params: {
          project_id: sampleProjectId,
          title: `Tindak lanjut: ${cluster.title}`,
          detectors: cluster.detectors,
          finding_count: cluster.findingCount,
        },
        title: `Buat tugas tindak lanjut lapangan (${cluster.findingCount} temuan)`,
        description: `Menjadwalkan tugas di papan agen (${cluster.detectors.join(', ')}) tanpa mengubah nominal keuangan.`,
        verification: 'Tugas berstatus open tercatat di planner_agent_tasks dengan evidence_refs lengkap.',
        rollbackNote: 'Tugas papan agen dapat dibatalkan otomatis lewat planner_reversible_actions.',
      };

    case 'retensi_komunikasi_klien':
      return {
        fixClass: 'A_otomatis_reversible',
        toolName: 'mark_portal_token_expired',
        intent: 'mark_portal_token_expired',
        params: { token_ids: clusterFindings.map((f) => f.entityId).slice(0, 20) },
        title: `Tutup akses token portal klien kadaluarsa (${cluster.findingCount} token)`,
        description: 'Menandai revoked_at pada token portal klien yang telah melewati tanggal kadaluarsa.',
        verification: 'Seluruh token kadaluarsa memiliki revoked_at terisi dan tidak bisa dipakai lagi.',
        rollbackNote: 'revoked_at sebelumnya disimpan di planner_reversible_actions untuk dipulihkan jika perlu.',
      };

    case 'penagihan_piutang_terlambat':
    case 'followup_penawaran_klien':
      return {
        fixClass: 'B_draf_persetujuan',
        toolName: 'prepare_entry',
        intent: 'terima_piutang',
        params: {
          intent: 'terima_piutang',
          text: `Siapkan draf tindak lanjut tagihan jatuh tempo untuk ${cluster.findingCount} item (Rp ${cluster.totalRupiahImpact.toLocaleString('id-ID')})`,
          total_rupiah: cluster.totalRupiahImpact,
          receivable_ids: clusterFindings.map((f) => f.entityId).slice(0, 20),
        },
        title: `Draf batch pengingat & rekonsiliasi piutang (${cluster.findingCount} item)`,
        description: 'Menyusun draf penagihan di antrean persetujuan tanpa mengirim pesan keluar otomatis.',
        verification: 'Draf muncul di planner_collection_drafts / inbox berstatus pending persetujuan pemilik.',
        rollbackNote: 'Hanya draf antrean; tidak ada uang berubah atau pesan terkirim sebelum disetujui pemilik.',
      };

    case 'rekonsiliasi_payroll_absensi':
    case 'penyelesaian_kasbon_sdm':
      return {
        fixClass: 'B_draf_persetujuan',
        toolName: 'prepare_entry',
        intent: 'payroll_final',
        params: {
          intent: 'payroll_final',
          text: `Tinjau ulang & siapkan koreksi payroll/kasbon (${cluster.findingCount} item)`,
          affected_ids: clusterFindings.map((f) => f.entityId).slice(0, 20),
        },
        title: `Draf verifikasi selisih payroll & kasbon (${cluster.findingCount} entri)`,
        description: 'Memerlukan persetujuan eksplisit pemilik (intent terkunci payroll_final).',
        verification: 'Seluruh entri gaji bersih = base + bonus - potongan dan cocok dengan absensi.',
        rollbackNote: 'Draf payroll tidak memposting jurnal atau mengubah saldo sebelum disetujui pemilik.',
      };

    case 'kontrol_rap_realisasi':
    case 'manajemen_hutang_vendor':
    case 'penerimaan_barang_proyek':
    case 'antrean_pengadaan_vendor':
    case 'sla_layanan_klien':
    case 'kelengkapan_master_proyek':
    case 'kelengkapan_data_sdm':
    case 'disiplin_bukti_keuangan':
    case 'duplikasi_pencatatan_transaksi':
    case 'anomali_input_nominal':
    case 'sinkronisasi_status_proyek':
    case 'onboarding_aktivasi_tim':
    case 'tata_kelola_akses_sdm':
    case 'validasi_tanggal_master':
    case 'duplikasi_master_data':
    case 'integritas_absensi_sdm':
      return {
        fixClass: 'C_tanya_manusia',
        toolName: null,
        intent: null,
        params: {
          entity_ids: clusterFindings.map((f) => f.entityId).slice(0, 15),
          detectors: cluster.detectors,
        },
        title: `Konfirmasi pemilik/tim: ${cluster.title} (${cluster.findingCount})`,
        description: 'Nilai/keputusan diisi manusia (unggah bukti, konfirmasi duplikat, atau keputusan jadwal/nilai kontrak).',
        verification: 'Setelah pemilik/tim melengkapi di modul terkait, pindai ulang menutup temuan.',
        rollbackNote: 'Tidak ada mutasi database otomatis; murni permintaan verifikasi/isian manusia.',
      };

    case 'integritas_buku_besar':
    case 'integritas_relasi_data':
    case 'master_pihak_belum_terbentuk':
    default: {
      const featureName =
        cluster.rootCauseKey === 'integritas_buku_besar'
          ? 'Jurnal Penyeimbang & Koreksi Saldo Kas Otomatis'
          : cluster.rootCauseKey === 'master_pihak_belum_terbentuk'
            ? 'Normalisasi Otomatis Master Pihak (planner_parties)'
            : 'Perbaikan Referensi Yatim & Integritas Skema';
      return {
        fixClass: 'D_keterbatasan_sistem',
        toolName: null,
        intent: null,
        params: {
          finding_count: cluster.findingCount,
          detectors: cluster.detectors,
        },
        title: `Keluhan Sistem (Kelas D): ${cluster.title}`,
        description: 'Agen tidak dapat mengeksekusi aman karena keterbatasan tool/data sumber dan mengajukan usulan fitur.',
        verification: 'Keluhan tercatat di planner_agent_limitations untuk ditinjau developer/pemilik.',
        rollbackNote: 'Tidak ada perubahan data dilakukan oleh agen.',
        limitation: {
          ownerAgent: cluster.ownerAgent,
          domain: cluster.domain,
          feature: featureName,
          hambatan: `${cluster.title} (${cluster.findingCount} kasus, dampak Rp ${cluster.totalRupiahImpact.toLocaleString('id-ID')}) tidak punya tool mutasi aman tanpa voucher/pemetaan master manusia.`,
          penyebab: 'Buku besar dan relasi master terkunci oleh aturan immutability / belum ada endpoint pemetaan pihak & jurnal koreksi berbukti.',
          usulan: 'Tambahkan wizard pemetaan pihak terverifikasi & modul jurnal koreksi dua-pihak dengan bukti wajib di Developer Admin / Keuangan.',
          contohTemuan: cluster.sampleEvidenceRefs.slice(0, 5),
          jumlahTerdampak: cluster.findingCount,
          severity: cluster.maxSeverity === 'info' ? 'rendah' : cluster.maxSeverity,
        },
      };
    }
  }
}

export function validateStepAgainstRegistryAndPolicy(
  step: Omit<PlanStepDraft, 'seq' | 'dependsOnSeqs'>,
  role: OrgRole = 'owner',
): {
  step: Omit<PlanStepDraft, 'seq' | 'dependsOnSeqs'>;
  limitation: LimitationDraft | null;
} {
  let out: Omit<PlanStepDraft, 'seq' | 'dependsOnSeqs'> = {
    ...step,
    rupiahImpact: Math.max(0, Math.round(Number(step.rupiahImpact) || 0)),
    evidenceRefs: Array.from(new Set(step.evidenceRefs.filter((r) => typeof r === 'string' && r.trim().length > 0))),
  };

  if (out.evidenceRefs.length === 0) {
    out.evidenceRefs = [`root_cause:${out.rootCauseKey}`];
  }

  // Aturan Besi: 29 intent terlarang SELALU dipaksa Kelas B & butuh persetujuan pemilik
  const rawAction = canonicalizeActionKey(out.intent || out.toolName || String(out.params?.intent || ''));
  if (isNeverAutonomousAction(rawAction)) {
    out = {
      ...out,
      fixClass: 'B_draf_persetujuan',
      risk: 'kritis',
      requiresApproval: true,
      status: 'diusulkan',
      kanbanColumn: 'menunggu_persetujuan',
      lockedReason: `Intent terkunci (${rawAction}): wajib disetujui langsung oleh pemilik.`,
    };
    return { step: out, limitation: null };
  }

  // Kelas C atau D tidak memakai tool commit
  if (out.fixClass === 'C_tanya_manusia') {
    out.requiresApproval = true;
    out.status = 'diusulkan';
    out.kanbanColumn = 'menunggu_persetujuan';
    return { step: out, limitation: null };
  }
  if (out.fixClass === 'D_keterbatasan_sistem') {
    out.requiresApproval = false;
    out.status = 'diusulkan';
    out.kanbanColumn = 'temuan';
    return {
      step: out,
      limitation: {
        ownerAgent: out.ownerAgent,
        domain: out.domain,
        feature: out.title,
        hambatan: out.description || out.title,
        penyebab: 'Belum ada tool terverifikasi yang dapat mengeksekusi langkah ini secara aman.',
        usulan: 'Tinjau kebutuhan tool atau skema data baru melalui antrean Keluhan Sistem.',
        contohTemuan: out.evidenceRefs.slice(0, 5),
        jumlahTerdampak: Math.max(1, out.findingKeys.length),
        severity: out.risk,
        dedupeKey: `lim:${out.domain}:${out.rootCauseKey}`,
      },
    };
  }

  // Jika menggunakan tool pada registry TOOLS, wajib lolos validateToolArgs
  if (out.toolName && !CLASS_A_INTERNAL_TOOL_SET.has(out.toolName)) {
    const toolDef = TOOLS.find((t) => t.name === out.toolName);
    if (!toolDef) {
      const lim: LimitationDraft = {
        ownerAgent: out.ownerAgent,
        domain: out.domain,
        feature: `Tool tidak terdaftar (${out.toolName})`,
        hambatan: `Langkah "${out.title}" merujuk tool "${out.toolName}" yang tidak ada di registry.`,
        penyebab: 'Model/penyusun mengusulkan nama tool yang belum tersedia di server.',
        usulan: `Ganti ke tool resmi di registry atau tambahkan tool "${out.toolName}" beserta skema argumennya.`,
        contohTemuan: out.evidenceRefs.slice(0, 5),
        jumlahTerdampak: Math.max(1, out.findingKeys.length),
        severity: 'sedang',
        dedupeKey: `lim:missing_tool:${out.toolName}`,
      };
      out = {
        ...out,
        fixClass: 'D_keterbatasan_sistem',
        toolName: null,
        requiresApproval: false,
        status: 'diusulkan',
        kanbanColumn: 'temuan',
      };
      return { step: out, limitation: lim };
    }

    if (out.fixClass === 'A_otomatis_reversible') {
      // Kelas A non-internal tidak boleh memakai tool finansial commit_*
      out.fixClass = 'B_draf_persetujuan';
      out.requiresApproval = true;
    }

    // Validasi argumen jika bukan hanya ringkasan batch prepare_entry
    if (out.toolName === 'prepare_entry') {
      const intentVal = String(out.params?.intent || '');
      const textVal = String(out.params?.text || '');
      const checkArgs = { intent: intentVal, text: textVal };
      const valid = validateToolArgs(toolDef, checkArgs);
      if (!valid.ok) {
        const lim: LimitationDraft = {
          ownerAgent: out.ownerAgent,
          domain: out.domain,
          feature: `Argumen ${out.toolName} tidak valid`,
          hambatan: valid.error.message_id || 'Argumen gagal validasi.',
          penyebab: 'Parameter tidak memenuhi skema validateToolArgs.',
          usulan: 'Lengkapi parameter valid atau tangani manual sebagai Kelas C/D.',
          contohTemuan: out.evidenceRefs.slice(0, 5),
          jumlahTerdampak: Math.max(1, out.findingKeys.length),
          severity: 'sedang',
          dedupeKey: `lim:invalid_args:${out.toolName}:${out.rootCauseKey}`,
        };
        out = {
          ...out,
          fixClass: 'D_keterbatasan_sistem',
          requiresApproval: false,
          status: 'diusulkan',
          kanbanColumn: 'temuan',
        };
        return { step: out, limitation: lim };
      }
    }
  }

  // Cek allowlist untuk Kelas A
  if (out.fixClass === 'A_otomatis_reversible') {
    if (!out.toolName || !CLASS_A_INTERNAL_TOOL_SET.has(out.toolName)) {
      out.fixClass = 'B_draf_persetujuan';
      out.requiresApproval = true;
      out.kanbanColumn = 'menunggu_persetujuan';
    } else if (role === 'worker') {
      out.requiresApproval = true;
      out.kanbanColumn = 'menunggu_persetujuan';
    } else {
      out.requiresApproval = true; // di Halaman Rencana pemilik bisa "Setujui semua kelas A" 1 klik
      out.kanbanColumn = 'direncanakan';
    }
  } else {
    out.requiresApproval = true;
    out.kanbanColumn = 'menunggu_persetujuan';
  }

  return { step: out, limitation: null };
}

export function projectHealthAfterSteps(input: {
  findings: readonly AuditFindingDraft[];
  healthBefore: BusinessHealthReport;
  steps: ReadonlyArray<{
    fixClass: FixClass;
    status: StepStatus;
    findingKeys?: readonly string[];
    findingIds?: readonly string[];
    domain: OperationalDomain | string;
  }>;
  planStatus?: PlanStatus | string;
  snapshot?: BusinessAuditSnapshot;
}): {
  projectedTotalScore: number | null;
  domainTargets: Array<{ domain: OperationalDomain; currentScore: number | null; targetScore: number | null }>;
} {
  if (
    input.steps.length === 0 ||
    input.planStatus === 'menyusun' ||
    input.planStatus === 'tertunda'
  ) {
    return {
      projectedTotalScore: null,
      domainTargets: input.healthBefore.domains.map((d) => ({
        domain: d.domain,
        currentScore: d.score,
        targetScore: null,
      })),
    };
  }

  const resolvedKeys = new Set<string>();
  for (const s of input.steps) {
    if (s.fixClass === 'D_keterbatasan_sistem' || s.status === 'ditolak' || s.status === 'dilewati' || s.status === 'gagal') {
      continue;
    }
    for (const k of s.findingKeys ?? []) resolvedKeys.add(k);
    for (const k of s.findingIds ?? []) resolvedKeys.add(k);
  }

  const remainingFindings = input.findings.filter((f) => !resolvedKeys.has(f.dedupeKey));
  if (input.snapshot) {
    const projectedReport = computeBusinessHealthScore(remainingFindings, input.snapshot);
    return {
      projectedTotalScore: projectedReport.totalScore,
      domainTargets: input.healthBefore.domains.map((d) => {
        const afterDom = projectedReport.domains.find((x) => x.domain === d.domain);
        return {
          domain: d.domain,
          currentScore: d.score,
          targetScore: afterDom?.score ?? null,
        };
      }),
    };
  }

  const domainTargets = input.healthBefore.domains.map((d) => {
    if (d.score === null) return { domain: d.domain, currentScore: null, targetScore: null };
    const beforeCount = Math.max(0, d.findingCount);
    if (beforeCount === 0) return { domain: d.domain, currentScore: d.score, targetScore: d.score };
    const afterCount = remainingFindings.filter((f) => f.domain === d.domain).length;
    if (resolvedKeys.size > 0 && afterCount < beforeCount) {
      const remainingRatio = afterCount / beforeCount;
      const estimatedPenalty = (100 - d.score) * remainingRatio;
      const targetScore = Math.max(d.score, Math.min(100, Math.round(100 - estimatedPenalty)));
      return { domain: d.domain, currentScore: d.score, targetScore };
    }
    return { domain: d.domain, currentScore: d.score, targetScore: d.score };
  });

  const activeWeightSum = input.healthBefore.domains
    .filter((d) => d.status === 'aktif' && d.score !== null)
    .reduce((acc, d) => acc + d.rawWeight, 0);
  let weightedAfter = 0;
  for (const d of input.healthBefore.domains) {
    const tgt = domainTargets.find((t) => t.domain === d.domain)?.targetScore ?? d.score;
    if (d.status === 'aktif' && activeWeightSum > 0 && tgt !== null) {
      weightedAfter += tgt * (d.rawWeight / activeWeightSum);
    }
  }
  const projectedTotalScore =
    activeWeightSum > 0 ? Math.max(0, Math.min(100, Math.round(weightedAfter))) : null;

  return { projectedTotalScore, domainTargets };
}

export function buildPlanFromFindings(input: {
  findings: readonly AuditFindingDraft[];
  health: BusinessHealthReport;
  clusterSummaries?: Record<string, { explanation?: string; reviewStatus?: 'ok' | 'perlu_ditinjau' }>;
  stepOverrides?: Record<string, { title?: string; verification?: string }>;
  role?: OrgRole;
  snapshot?: BusinessAuditSnapshot;
}): {
  clusters: RootCauseCluster[];
  steps: PlanStepDraft[];
  limitations: LimitationDraft[];
  untouchedItems: UntouchedItem[];
  domainTargets: Array<{ domain: OperationalDomain; currentScore: number | null; targetScore: number | null }>;
  projectedTotalScore: number | null;
} {
  const rawClusters = clusterFindingsDeterministic(input.findings);
  const clusters = rawClusters.map((c) => {
    const extra = input.clusterSummaries?.[c.rootCauseKey];
    return extra
      ? {
          ...c,
          llmSummary: extra.explanation,
          reviewStatus: extra.reviewStatus ?? 'ok',
        }
      : c;
  });

  const limitationsMap = new Map<string, LimitationDraft>();
  const preliminarySteps: Array<Omit<PlanStepDraft, 'seq' | 'dependsOnSeqs'> & { depRank: number }> = [];

  for (const cluster of clusters) {
    const tpl = mapClusterToTemplate(cluster, input.findings);
    const override = input.stepOverrides?.[cluster.rootCauseKey];
    const sevToRisk: Record<AuditFindingDraft['severity'], StepRisk> = {
      kritis: 'kritis',
      tinggi: 'tinggi',
      sedang: 'sedang',
      rendah: 'rendah',
      info: 'rendah',
    };

    const candidate: Omit<PlanStepDraft, 'seq' | 'dependsOnSeqs'> = {
      ownerAgent: cluster.ownerAgent,
      domain: cluster.domain,
      title: override?.title?.trim() || tpl.title,
      description: cluster.llmSummary ? `${tpl.description} Analisa: ${cluster.llmSummary}` : tpl.description,
      findingKeys: cluster.findingKeys,
      rootCauseKey: cluster.rootCauseKey,
      fixClass: tpl.fixClass,
      risk: sevToRisk[cluster.maxSeverity],
      rupiahImpact: cluster.totalRupiahImpact,
      toolName: tpl.toolName,
      intent: tpl.intent,
      params: tpl.params,
      verification: override?.verification?.trim() || tpl.verification,
      rollbackNote: tpl.rollbackNote,
      status: 'diusulkan',
      requiresApproval: true,
      kanbanColumn: 'direncanakan',
      evidenceRefs: cluster.sampleEvidenceRefs,
    };

    const { step: validated, limitation } = validateStepAgainstRegistryAndPolicy(candidate, input.role ?? 'owner');

    if (tpl.limitation) {
      const limKey = `lim:${cluster.domain}:${cluster.rootCauseKey}`;
      limitationsMap.set(limKey, { ...tpl.limitation, dedupeKey: limKey });
    } else if (limitation) {
      limitationsMap.set(limitation.dedupeKey, limitation);
    }

    preliminarySteps.push({ ...validated, depRank: cluster.dependencyRank });
  }

  // Urutkan deterministik per dependencyRank, lalu assign seq 1..N dan dependsOnSeqs acyclic
  preliminarySteps.sort((a, b) => a.depRank - b.depRank);

  const steps: PlanStepDraft[] = [];
  const lastSeqByRank = new Map<number, number[]>();

  preliminarySteps.forEach((raw, index) => {
    const seq = index + 1;
    // Ketergantungan acyclic: langkah pada rank >= 4 bergantung pada langkah pendahulu langsung di rank lebih kecil yg relevan
    const deps: number[] = [];
    if (raw.depRank >= 4 && raw.fixClass !== 'D_keterbatasan_sistem') {
      if (raw.rootCauseKey === 'rekonsiliasi_payroll_absensi' || raw.rootCauseKey === 'penyelesaian_kasbon_sdm') {
        deps.push(...(lastSeqByRank.get(3) ?? []));
      }
      if (raw.domain === 'keuangan' && raw.depRank >= 6) {
        deps.push(...(lastSeqByRank.get(1) ?? []), ...(lastSeqByRank.get(2) ?? []));
      }
      if (raw.rootCauseKey === 'kontrol_rap_realisasi') {
        deps.push(...(lastSeqByRank.get(2) ?? []));
      }
    }

    const uniqueDeps = Array.from(new Set(deps)).filter((d) => d < seq);
    const { depRank: _ignored, ...rest } = raw;
    steps.push({
      ...rest,
      seq,
      dependsOnSeqs: uniqueDeps,
    });

    if (raw.fixClass !== 'D_keterbatasan_sistem') {
      const arr = lastSeqByRank.get(raw.depRank) ?? [];
      arr.push(seq);
      lastSeqByRank.set(raw.depRank, arr);
    }
  });

  const untouchedItems: UntouchedItem[] = [
    {
      title: 'Jurnal akuntansi historis & saldo awal terkunci',
      domain: 'keuangan',
      reason: 'Prinsip buku besar immutable: tidak pernah diedit/hapus otomatis; koreksi wajib lewat jurnal balik disetujui pemilik.',
      evidenceRefs: ['policy:journal_immutability'],
    },
    {
      title: 'Pesan keluar WhatsApp/Email ke pihak eksternal',
      domain: 'cs',
      reason: 'Agen hanya menyusun draf internal; pengiriman ke klien/vendor menunggu persetujuan & aksi eksplisit pemilik.',
      evidenceRefs: ['policy:no_autonomous_outbound'],
    },
  ];

  for (const s of steps) {
    if (s.fixClass === 'D_keterbatasan_sistem') {
      untouchedItems.push({
        title: s.title,
        domain: s.domain,
        reason: 'Masuk antrean Keluhan Sistem (Kelas D) karena butuh pemetaan/keputusan manusia atau tool baru.',
        evidenceRefs: s.evidenceRefs,
      });
    }
  }

  const projection = projectHealthAfterSteps({
    findings: input.findings,
    healthBefore: input.health,
    steps,
    planStatus: 'menunggu_persetujuan',
    snapshot: input.snapshot,
  });

  return {
    clusters,
    steps,
    limitations: Array.from(limitationsMap.values()),
    untouchedItems,
    domainTargets: projection.domainTargets,
    projectedTotalScore: projection.projectedTotalScore,
  };
}

export function applyStepDirectiveAndComputeDiff(
  currentStep: {
    title: string;
    description: string;
    fixClass: FixClass;
    rupiahImpact: number;
    params: Record<string, unknown>;
    intent: string | null;
    toolName: string | null;
  },
  input: {
    directive?: string;
    newParams?: Record<string, unknown>;
    newTitle?: string;
  },
): {
  ok: true;
  previousSnapshot: Record<string, unknown>;
  updatedParams: Record<string, unknown>;
  updatedTitle: string;
  updatedDescription: string;
  diffs: Array<{ field: string; before: unknown; after: unknown }>;
  nominalChanged: boolean;
} | {
  ok: false;
  error: string;
} {
  const newParams = input.newParams ? { ...currentStep.params, ...input.newParams } : { ...currentStep.params };
  const newTitle = input.newTitle?.trim() || currentStep.title;

  if (currentStep.toolName && !CLASS_A_INTERNAL_TOOL_SET.has(currentStep.toolName)) {
    const toolDef = TOOLS.find((t) => t.name === currentStep.toolName);
    if (toolDef && input.newParams && currentStep.toolName === 'prepare_entry') {
      const checkArgs = {
        intent: String(newParams.intent || currentStep.intent || ''),
        text: String(newParams.text || ''),
      };
      const valid = validateToolArgs(toolDef, checkArgs);
      if (!valid.ok) {
        return { ok: false, error: valid.error.message_id || 'Parameter tidak valid.' };
      }
    }
  }

  const beforeNominal = Number(currentStep.params.total_rupiah ?? currentStep.params.amount ?? currentStep.rupiahImpact ?? 0) || 0;
  const afterNominal = Number(newParams.total_rupiah ?? newParams.amount ?? currentStep.rupiahImpact ?? 0) || 0;
  if (afterNominal < 0) {
    return { ok: false, error: 'Nominal rupiah tidak boleh negatif.' };
  }

  const diffs: Array<{ field: string; before: unknown; after: unknown }> = [];
  if (newTitle !== currentStep.title) diffs.push({ field: 'title', before: currentStep.title, after: newTitle });
  if (input.directive?.trim()) diffs.push({ field: 'directive', before: null, after: input.directive.trim() });
  for (const k of new Set([...Object.keys(currentStep.params), ...Object.keys(newParams)])) {
    if (JSON.stringify(currentStep.params[k]) !== JSON.stringify(newParams[k])) {
      diffs.push({ field: `params.${k}`, before: currentStep.params[k], after: newParams[k] });
    }
  }

  const updatedDescription = input.directive?.trim()
    ? `${currentStep.description}\n[Arahan pemilik: ${input.directive.trim()}]`
    : currentStep.description;

  return {
    ok: true,
    previousSnapshot: {
      title: currentStep.title,
      description: currentStep.description,
      params: currentStep.params,
      captured_at: new Date().toISOString(),
    },
    updatedParams: newParams,
    updatedTitle: newTitle,
    updatedDescription,
    diffs,
    nominalChanged: beforeNominal !== afterNominal,
  };
}

export type ExecutableStepInput = {
  id: string;
  seq: number;
  ownerAgent: OwnerAgentKey;
  title: string;
  fixClass: FixClass;
  risk: StepRisk;
  rupiahImpact: number;
  toolName: string | null;
  intent: string | null;
  params: Record<string, unknown>;
  dependsOnStepIds: string[];
  status: StepStatus;
  approvedBy: string | null;
  idempotencyKey: string | null;
};

export type StepExecutionOutcome = {
  ok: boolean;
  quotaExceeded?: boolean;
  criticalError?: boolean;
  errorMessage?: string;
  beforeState?: Record<string, unknown>;
  afterState?: Record<string, unknown>;
  resultPayload?: Record<string, unknown>;
  evidenceRefs?: string[];
  reversibleEntityType?: string;
  reversibleEntityId?: string;
};

export type BatchExecutionResult = {
  planStatus: PlanStatus;
  haltReason: 'none' | 'kill_switch' | 'quota_exceeded' | 'batch_limit';
  autoDemoteRecommended: boolean;
  executedCount: number;
  skippedCount: number;
  failedCount: number;
  pausedAgentSkippedCount: number;
  stepUpdates: Array<{
    stepId: string;
    nextStatus: StepStatus;
    kanbanColumn: KanbanColumn;
    idempotencyKey: string;
    outcome?: StepExecutionOutcome;
    reason?: string;
  }>;
  events: Array<{ stepId: string | null; stage: string; level: 'info' | 'sukses' | 'peringatan' | 'galat'; message: string }>;
};

export async function executePlanBatchPure(input: {
  planId: string;
  steps: readonly ExecutableStepInput[];
  killSwitch: boolean;
  pausedAgents: readonly string[];
  autonomy?: Autonomy;
  dailyCapRupiah: number | null;
  dailyUsedRupiah: number;
  alreadyExecutedKeys?: ReadonlySet<string>;
  maxSteps?: number;
  runner: (step: ExecutableStepInput, idempotencyKey: string) => Promise<StepExecutionOutcome>;
}): Promise<BatchExecutionResult> {
  const events: BatchExecutionResult['events'] = [];
  const stepUpdates: BatchExecutionResult['stepUpdates'] = [];

  if (input.killSwitch) {
    events.push({
      stepId: null,
      stage: 'eksekusi',
      level: 'peringatan',
      message: 'Kill switch organisasi aktif — seluruh eksekusi rencana dihentikan seketika.',
    });
    return {
      planStatus: 'dijeda',
      haltReason: 'kill_switch',
      autoDemoteRecommended: false,
      executedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      pausedAgentSkippedCount: 0,
      stepUpdates,
      events,
    };
  }

  const pausedSet = new Set(input.pausedAgents.map((a) => String(a).trim().toLowerCase()));
  const executedKeys = new Set(input.alreadyExecutedKeys ?? []);
  const maxSteps = input.maxSteps ?? 10;

  const sorted = [...input.steps].sort((a, b) => a.seq - b.seq);
  const statusMap = new Map<string, StepStatus>(sorted.map((s) => [s.id, s.status]));

  let executedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  let pausedAgentSkippedCount = 0;
  let autoDemoteRecommended = false;
  let remainingDailyRupiah = input.dailyCapRupiah != null ? Math.max(0, input.dailyCapRupiah - input.dailyUsedRupiah) : null;
  let haltReason: BatchExecutionResult['haltReason'] = 'none';

  for (const step of sorted) {
    if (step.status === 'selesai' || step.status === 'ditolak' || step.status === 'dilewati' || step.status === 'diurungkan') {
      continue;
    }

    // 1. Cek status persetujuan (tidak boleh mengeksekusi langkah yang belum disetujui atau intent terkunci tanpa owner approval)
    const rawIntent = canonicalizeActionKey(step.intent || step.toolName || String(step.params?.intent || ''));
    if (step.status !== 'disetujui' && step.status !== 'antre') {
      continue;
    }
    if ((isNeverAutonomousAction(rawIntent) || step.fixClass === 'B_draf_persetujuan') && !step.approvedBy) {
      skippedCount += 1;
      statusMap.set(step.id, 'dilewati');
      stepUpdates.push({
        stepId: step.id,
        nextStatus: 'dilewati',
        kanbanColumn: 'menunggu_persetujuan',
        idempotencyKey: step.idempotencyKey || `plan:${input.planId}:step:${step.id}`,
        reason: 'Membutuhkan persetujuan eksplisit pemilik (belum approvedBy).',
      });
      events.push({
        stepId: step.id,
        stage: 'eksekusi',
        level: 'peringatan',
        message: `Langkah #${step.seq} (${step.title}) dilewati karena belum memiliki persetujuan pemilik.`,
      });
      continue;
    }

    // 2. Cek agen sedang dijeda di server
    const coreId = ownerAgentToCoreId(step.ownerAgent);
    if (pausedSet.has(coreId) || pausedSet.has(step.ownerAgent)) {
      pausedAgentSkippedCount += 1;
      events.push({
        stepId: step.id,
        stage: 'eksekusi',
        level: 'peringatan',
        message: `Langkah #${step.seq} dilewati sementara karena agen ${OWNER_AGENT_LABELS[step.ownerAgent]} sedang dijeda.`,
      });
      continue;
    }

    // 3. Cek ketergantungan (dependsOnStepIds)
    const depBlocked = step.dependsOnStepIds.some((depId) => {
      const dst = statusMap.get(depId);
      return dst === 'gagal' || dst === 'ditolak' || dst === 'dilewati';
    });
    if (depBlocked) {
      skippedCount += 1;
      statusMap.set(step.id, 'dilewati');
      const idemKey = step.idempotencyKey || `plan:${input.planId}:step:${step.id}`;
      stepUpdates.push({
        stepId: step.id,
        nextStatus: 'dilewati',
        kanbanColumn: 'gagal_dibatalkan',
        idempotencyKey: idemKey,
        reason: 'Langkah prasyarat gagal/ditolak/dilewati.',
      });
      events.push({
        stepId: step.id,
        stage: 'eksekusi',
        level: 'peringatan',
        message: `Langkah #${step.seq} dilewati karena langkah prasyarat tidak selesai.`,
      });
      continue;
    }

    const depNotReady = step.dependsOnStepIds.some((depId) => statusMap.get(depId) !== 'selesai');
    if (depNotReady) continue;

    // 4. Cek batas kuota rupiah harian
    if (remainingDailyRupiah !== null && step.rupiahImpact > 0 && step.fixClass === 'B_draf_persetujuan' && step.rupiahImpact > remainingDailyRupiah) {
      skippedCount += 1;
      statusMap.set(step.id, 'dilewati');
      stepUpdates.push({
        stepId: step.id,
        nextStatus: 'dilewati',
        kanbanColumn: 'menunggu_persetujuan',
        idempotencyKey: step.idempotencyKey || `plan:${input.planId}:step:${step.id}`,
        reason: `Melampaui sisa batas harian Rp ${remainingDailyRupiah.toLocaleString('id-ID')}.`,
      });
      events.push({
        stepId: step.id,
        stage: 'eksekusi',
        level: 'peringatan',
        message: `Langkah #${step.seq} ditahan karena melampaui sisa batas harian rupiah.`,
      });
      continue;
    }

    // 5. Cek idempotency key agar tidak menggandakan eksekusi
    const idemKey = step.idempotencyKey || `plan:${input.planId}:step:${step.id}`;
    if (executedKeys.has(idemKey)) {
      statusMap.set(step.id, 'selesai');
      stepUpdates.push({
        stepId: step.id,
        nextStatus: 'selesai',
        kanbanColumn: 'selesai',
        idempotencyKey: idemKey,
        reason: 'Sudah dieksekusi sebelumnya (idempotent skip).',
      });
      continue;
    }

    if (executedCount >= maxSteps) {
      haltReason = 'batch_limit';
      break;
    }

    // 6. Jalankan eksekutor
    const outcome = await input.runner(step, idemKey);
    if (outcome.quotaExceeded) {
      haltReason = 'quota_exceeded';
      events.push({
        stepId: step.id,
        stage: 'eksekusi',
        level: 'peringatan',
        message: `Menunggu kuota OpenRouter (429/402) pada langkah #${step.seq}. Progres langkah sebelumnya tersimpan aman.`,
      });
      break;
    }

    if (!outcome.ok) {
      failedCount += 1;
      if (outcome.criticalError) autoDemoteRecommended = true;
      statusMap.set(step.id, 'gagal');
      stepUpdates.push({
        stepId: step.id,
        nextStatus: 'gagal',
        kanbanColumn: 'gagal_dibatalkan',
        idempotencyKey: idemKey,
        outcome,
        reason: outcome.errorMessage || 'Eksekusi langkah gagal.',
      });
      events.push({
        stepId: step.id,
        stage: 'eksekusi',
        level: 'galat',
        message: `Langkah #${step.seq} gagal: ${outcome.errorMessage || 'galat tidak diketahui'}`,
      });
      continue;
    }

    executedCount += 1;
    executedKeys.add(idemKey);
    if (remainingDailyRupiah !== null && step.rupiahImpact > 0 && step.fixClass === 'B_draf_persetujuan') {
      remainingDailyRupiah = Math.max(0, remainingDailyRupiah - step.rupiahImpact);
    }
    statusMap.set(step.id, 'selesai');
    stepUpdates.push({
      stepId: step.id,
      nextStatus: 'selesai',
      kanbanColumn: 'selesai',
      idempotencyKey: idemKey,
      outcome,
    });
    events.push({
      stepId: step.id,
      stage: 'eksekusi',
      level: 'sukses',
      message: `Langkah #${step.seq} (${step.title}) selesai & terverifikasi.`,
    });
  }

  const statuses = Array.from(statusMap.values());
  const hasRemainingApproved = statuses.some((s) => s === 'disetujui' || s === 'antre');
  let planStatus: PlanStatus = 'selesai';
  if (haltReason === 'quota_exceeded') {
    planStatus = 'dijeda';
  } else if (haltReason === 'batch_limit' || hasRemainingApproved) {
    planStatus = 'berjalan';
  } else if (failedCount > 0 && executedCount === 0) {
    planStatus = 'gagal';
  } else if (failedCount > 0 || skippedCount > 0 || pausedAgentSkippedCount > 0) {
    planStatus = 'sebagian';
  }

  return {
    planStatus,
    haltReason,
    autoDemoteRecommended,
    executedCount,
    skippedCount,
    failedCount,
    pausedAgentSkippedCount,
    stepUpdates,
    events,
  };
}
