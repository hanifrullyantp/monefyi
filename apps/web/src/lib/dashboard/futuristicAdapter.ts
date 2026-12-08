import type {
  ExtendedAgentOfficeRawData,
  ProjectCompletenessFlags,
  ReceivableLite,
} from '../../services/hqAgentOfficeService';
import {
  OFFICIAL_AGENTS,
  getOfficialAgent,
  type OfficialHqAgentId,
} from '@agent-core/officialAgents';
import {
  humanizeSopOrToolTitle,
  normalizeUnifiedStatus,
  sanitizeOwnerText,
  UNIFIED_STATUS_META,
} from '../agent/workItemLabels';
import { formatHonestIdr } from './honestNumberFormat';
import type { AgentInboxItem, AgentInboxRow, AgentTaskRow } from '../../services/agentOfficeService';
import type { DivisionId } from '../../services/managerAgentService';
import type {
  AgentActionDraftRow,
  AgentOfficeSnapshot,
  AppWideReportModel,
  AutonomyLevel,
  ControlQueueItem,
  DivisionAgentCardModel,
} from './agentOfficeModel';
import type { CoreAgentsOverview } from './coreAgentsModel';

export type AgentId = OfficialHqAgentId;
export type Autonomy = 'manual' | 'terbimbing' | 'semi' | 'penuh';
export type AgentRuntimeMap = Record<AgentId, { online: boolean; autonomy: Autonomy }>;
export type StepStatus = 'done' | 'active' | 'waiting' | 'blocked';
export type StageKey = 'planning' | 'proses' | 'realisasi' | 'laporan' | 'analisa';
export type Tone = 'up' | 'down' | 'flat';
export type AgentIcon = 'manager' | 'project' | 'finance' | 'estimator' | 'hrd' | 'purchasing' | 'cs';

export interface WorkItem {
  title: string;
  stage: StageKey;
  note?: string;
  flag?: 'persetujuan' | 'risiko';
}

export interface TimelineStep {
  title: string;
  time: string;
  detail: string;
  status: StepStatus;
  sop?: string;
  decisionId?: string;
}

export interface CompareRow {
  project: string;
  code: string;
  plan: string;
  real: string;
  delta: number;
  status: 'aman' | 'waspada' | 'kritis';
}

export interface Agent {
  id: AgentId;
  division: DivisionId;
  name: string;
  call: string;
  role: string;
  field: string;
  initials: string;
  icon: AgentIcon;
  accent: string;
  autonomy: Autonomy;
  online: boolean;
  waiting: boolean;
  workItems: WorkItem[];
  phase: string;
  progress: number;
  analysis: string;
  headline: string;
  headlineLabel: string;
  focus: string;
  pending: number;
  lastActive: string;
  mandate: string;
  stats: { label: string; value: string }[];
  timeline: TimelineStep[];
  compare: CompareRow[];
  impacts: { label: string; title: string; body: string; tone: 'emerald' | 'amber' | 'rose' | 'sky' }[];
  recommendation: string;
  risk: number;
  moduleTab: string;
  engineActive: boolean;
  inactiveBadge: string | null;
}

export interface Decision {
  id: string;
  agentId: AgentId;
  kind: ControlQueueItem['kind'];
  title: string;
  detail: string;
  impact: string;
  cost: string;
  priority: 'Tinggi' | 'Normal';
  requested: string;
  sopCode: string;
  sop: string;
  exactAmountRp?: number;
  rawAction?: AgentActionDraftRow;
  inboxItem?: AgentInboxItem;
  evidenceRefs?: string[];
  bonId?: string;
  reminderId?: string;
  projectId?: string;
}

export interface Report {
  id: string;
  title: string;
  module: string;
  moduleTab: string;
  accent: string;
  updated: string;
  headline: string;
  headlineLabel: string;
  delta: string;
  deltaTone: Tone;
  kpis: { label: string; value: string; sub: string; tone?: 'up' | 'down' | 'flat' }[];
  series: number[];
  chartLabel: string;
  chartUnit: string;
  table: { name: string; meta: string; value: string; status: 'aman' | 'waspada' | 'kritis'; progress?: number }[];
  conclusion: string;
  recommendations: string[];
}

export interface ProjectDataAccuracy {
  pct: number;
  completed: number;
  total: 4;
  checks: Array<{
    key: 'rap' | 'realisasi' | 'log' | 'absensi';
    label: string;
    ok: boolean;
  }>;
  missing: string[];
}

export interface ProjectItem {
  id: string;
  name: string;
  code: string;
  agent: AgentId;
  type: string;
  isActive: boolean;
  rawStatus: string;
  progress: number;
  budget: string;
  spent: string;
  deviation: number;
  status: 'aman' | 'waspada' | 'kritis';
  milestone: string;
  crew: string;
  term: string;
  risk: number;
  action: string;
  dataAccuracy: ProjectDataAccuracy;
}

export interface LogEntry {
  id: string;
  time: string;
  agentId: AgentId;
  text: string;
  type: 'done' | 'alert' | 'approve' | 'info';
}

export interface CashflowPoint {
  day: number;
  isoDate: string;
  label: string;
  inflow: number; // dalam juta rupiah (jt)
  outflow: number; // dalam juta rupiah (jt)
  net: number; // dalam juta rupiah (jt)
  inflowRp: number;
  outflowRp: number;
  netRp: number;
}

export interface FuturisticDashboardData {
  agents: Agent[];
  decisions: Decision[];
  projects: ProjectItem[];
  receivables: ReceivableLite[];
  reports: Report[];
  cashflow30d: CashflowPoint[];
  cashflow90d: CashflowPoint[];
  cashflowMeta: {
    totalInflowRp: number;
    totalOutflowRp: number;
    netRp: number;
    hasTransactions: boolean;
    error: string | null;
  };
  logs: LogEntry[];
  heroMetrics: {
    activeProjects: number;
    totalProjects: number;
    avgProgress: number;
    inflowRp: number;
    outflowRp: number;
    inflowJt: number;
    outflowJt: number;
    cashflow30dInflowRp: number;
    cashflow30dOutflowRp: number;
    cashflow30dNetRp: number;
    receivablesUnpaidTotalRp: number;
    receivablesUnpaidCount: number;
    receivablesNeedsReviewCount: number;
    attendancePresent: number;
    attendanceTotal: number;
    hasAttendanceRecordsToday: boolean;
    lastAttendanceAt: string | null;
    fetchedAtIso: string;
    pendingDecisions: number;
    sopPendingCount: number;
    financePendingCount: number;
  };
  defaultAutonomy: Autonomy;
}

export const AUTONOMY_LEVELS: { level: Autonomy; name: string; tag: string; short: string; desc: string }[] = [
  { level: 'manual', name: 'Manual', tag: 'Manual', short: 'Semua tindakan perlu persetujuan.', desc: 'Agen hanya mengamati. Tidak ada eksekusi otomatis.' },
  { level: 'terbimbing', name: 'Terbimbing', tag: 'Terbimbing', short: 'Agen mengusulkan, Anda mengeksekusi.', desc: 'Setiap tindakan akhir berada di tangan Anda.' },
  { level: 'semi', name: 'Semi-Otomatis', tag: 'Semi', short: 'Eksekusi rutin, keputusan besar ke Anda.', desc: 'Ambang nilai & risiko memicu human-in-the-loop.' },
  { level: 'penuh', name: 'Otomatis Penuh', tag: 'Penuh', short: 'Eksekusi penuh dengan jejak audit.', desc: 'Agen bertindak sendiri dan melaporkan hasilnya.' },
];

export const REJECT_REASONS = [
  'Belum sesuai dengan kondisi lapangan saat ini',
  'Nominal atau anggaran perlu dicek ulang dulu',
  'Tunda dulu untuk dikerjakan minggu depan',
  'Sudah ditangani langsung oleh tim',
];

export const CORE_TO_HQ_AGENT: Record<string, AgentId> = {
  manager: 'gm',
  gm: 'gm',
  project: 'proyek',
  proyek: 'proyek',
  finance: 'keuangan',
  keuangan: 'keuangan',
  estimator: 'estimator',
  purchasing: 'purchasing',
  pembelian: 'purchasing',
  procurement: 'purchasing',
  hr: 'hrd',
  hrd: 'hrd',
  sdm: 'hrd',
  cs: 'cs',
};

export const HQ_TO_CORE_AGENT: Record<AgentId, 'manager' | 'project' | 'finance' | 'hr' | 'purchasing' | 'cs'> = {
  gm: 'manager',
  proyek: 'project',
  keuangan: 'finance',
  estimator: 'manager',
  hrd: 'hr',
  purchasing: 'purchasing',
  cs: 'cs',
};

export function hqAgentToCoreAgent(id: AgentId): 'manager' | 'project' | 'finance' | 'hr' | 'purchasing' | 'cs' {
  return HQ_TO_CORE_AGENT[id] ?? 'manager';
}

function normalizeCoreAgentKey(raw?: string | null): 'manager' | 'project' | 'finance' | 'hr' | 'purchasing' | 'cs' {
  const clean = String(raw || '').trim().toLowerCase();
  if (clean === 'project' || clean === 'finance' || clean === 'hr' || clean === 'purchasing' || clean === 'cs') {
    return clean;
  }
  return 'manager';
}

function extractRefStrings(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      out.push(item.trim());
    } else if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      const tbl = typeof rec.table === 'string' ? rec.table.trim() : '';
      const id = typeof rec.id === 'string' || typeof rec.id === 'number' ? String(rec.id).trim() : '';
      if (tbl && id) out.push(`${tbl}:${id}`);
    }
  }
  return Array.from(new Set(out));
}

function cleanDraftPrefix(raw: string): string {
  return String(raw || '')
    .replace(/^(?:DRAF|DRAFT)\s+/i, '')
    .replace(/_/g, ' ')
    .trim();
}

function humanImpactForAgent(agentId: AgentId, amount: number): string {
  if (agentId === 'keuangan') {
    return amount > 0
      ? `Menjaga catatan keuangan senilai ${formatHonestIdr(amount, { exact: true })} tetap rapi dan akurat.`
      : 'Menjaga arus kas proyek tetap lancar dan pencatatan keuangan rapi.';
  }
  if (agentId === 'proyek') {
    return 'Data progres lapangan tetap akurat dan keterlambatan bisa segera ditangani sebelum biaya membengkak.';
  }
  if (agentId === 'hrd') {
    return amount > 0
      ? `Membantu kebutuhan tim sebesar ${formatHonestIdr(amount, { exact: true })} dengan potongan gaji tercatat otomatis.`
      : 'Jadwal kerja, kehadiran, dan urusan tim tetap tertib.';
  }
  if (agentId === 'estimator') {
    return 'Perhitungan RAB dan margin keuntungan penawaran tetap terjaga.';
  }
  if (agentId === 'cs') {
    return 'Komunikasi dengan klien maupun vendor berjalan cepat dan jelas.';
  }
  return 'Koordinasi antar bagian berjalan lancar sesuai rencana kerja Anda.';
}

function mapInboxRowToDecision(row: AgentInboxRow): Decision {
  const agentKey = normalizeCoreAgentKey(row.agent_id);
  const agentId = CORE_TO_HQ_AGENT[agentKey] ?? 'gm';
  const evidenceRefs = extractRefStrings(row.evidence_refs);
  const amount = Number(row.impact_rupiah ?? 0) || 0;
  const cleanTitle = cleanDraftPrefix(row.title) || 'Tinjau usulan tindakan baru';
  const cleanReason =
    String(row.reason || '').trim() ||
    'Tim menyiapkan usulan tindakan ini agar pekerjaan berjalan lebih lancar.';
  return {
    id: `inbox:${row.id}`,
    agentId,
    kind: 'agent_action',
    title: cleanTitle,
    detail: cleanReason,
    impact: humanImpactForAgent(agentId, amount),
    cost: amount > 0 ? formatHonestIdr(amount, { exact: true }) : AGENT_META[agentId].call,
    exactAmountRp: amount > 0 ? amount : undefined,
    priority: row.priority_score >= 70 ? 'Tinggi' : 'Normal',
    requested: row.created_at ? row.created_at.slice(0, 10) : 'Baru saja',
    sopCode: `INBOX-${agentKey.toUpperCase()}`,
    sop: 'Usulan ini berdampak langsung ke operasional atau keuangan sehingga memerlukan persetujuan Anda terlebih dahulu.',
    evidenceRefs,
    inboxItem: {
      id: row.id,
      taskId: row.task_id ?? null,
      actionId: row.action_id ?? null,
      agentId: agentKey,
      title: row.title,
      reason: row.reason,
      priorityScore: Number(row.priority_score ?? 0) || 0,
      impactRupiah: amount,
      evidenceRefs,
      createdAt: row.created_at,
    },
  };
}

const DIVISION_TO_AGENT: Record<DivisionId, AgentId> = {
  manager: 'gm',
  project: 'proyek',
  finance: 'keuangan',
  estimator: 'estimator',
  hr: 'hrd',
  purchasing: 'purchasing',
  cs: 'cs',
};

const AGENT_META: Record<
  AgentId,
  {
    name: string;
    call: string;
    role: string;
    field: string;
    initials: string;
    icon: AgentIcon;
    accent: string;
    mandate: string;
    moduleTab: string;
    engineActive: boolean;
    inactiveBadge: string | null;
  }
> = {
  gm: {
    name: 'Manajer Umum (GM)',
    call: 'GM',
    role: 'Koordinator tim & ringkasan harian',
    field: 'Lintas Divisi',
    initials: 'GM',
    icon: 'manager',
    accent: '#10b981',
    mandate: 'Menyelaraskan 5 divisi, menjaga batas aman pekerjaan, dan mengeskalasi keputusan penting ke pemilik.',
    moduleTab: 'plan',
    engineActive: true,
    inactiveBadge: null,
  },
  proyek: {
    name: 'Agen Proyek',
    call: 'Proyek',
    role: 'Lapangan, jadwal & progres kerja',
    field: 'Proyek & Lapangan',
    initials: 'PR',
    icon: 'project',
    accent: '#f7b955',
    mandate: 'Memantau deviasi jadwal, progres harian, alokasi tukang, serta konsistensi antara RAB dan realisasi RAP.',
    moduleTab: 'projects',
    engineActive: true,
    inactiveBadge: null,
  },
  keuangan: {
    name: 'Agen Keuangan',
    call: 'Keuangan',
    role: 'Kas, piutang, tagihan & buku besar',
    field: 'Keuangan',
    initials: 'KU',
    icon: 'finance',
    accent: '#7cc9f2',
    mandate: 'Mengawal arus kas masuk/keluar, piutang termin, pengajuan kasbon, dan rekonsiliasi gaji.',
    moduleTab: 'finance',
    engineActive: true,
    inactiveBadge: null,
  },
  hrd: {
    name: 'Agen SDM & Upah',
    call: 'SDM',
    role: 'Absensi, kasbon & draf upah',
    field: 'SDM & Absensi',
    initials: 'HR',
    icon: 'hrd',
    accent: '#6fe6c0',
    mandate: 'Mengonfirmasi absensi harian karyawan, menjaga batas kasbon, dan menyinkronkan data jam kerja.',
    moduleTab: 'hr',
    engineActive: true,
    inactiveBadge: null,
  },
  purchasing: {
    name: 'Agen Pembelian',
    call: 'Pembelian',
    role: 'Belanja material, PO & pemasok',
    field: 'Pembelian & Stok',
    initials: 'PB',
    icon: 'purchasing',
    accent: '#f97316',
    mandate: 'Membandingkan pembelian material terhadap RAP, memeriksa harga pemasok, dan memantau penerimaan barang.',
    moduleTab: 'projects',
    engineActive: true,
    inactiveBadge: null,
  },
  cs: {
    name: 'Agen Layanan Klien',
    call: 'Layanan Klien',
    role: 'Update berkala & pesan klien',
    field: 'Layanan Klien',
    initials: 'CS',
    icon: 'cs',
    accent: '#34d399',
    mandate: 'Menjaga komunikasi progres kepada klien dan menyiapkan balasan pertanyaan dengan izin Anda.',
    moduleTab: 'projects',
    engineActive: true,
    inactiveBadge: null,
  },
  estimator: {
    name: 'Agen Penawaran & RAB',
    call: 'Estimator',
    role: 'Estimasi & kontrol anggaran RAB',
    field: 'Estimasi & RAB',
    initials: 'ES',
    icon: 'estimator',
    accent: '#bcaaff',
    mandate: 'Menghitung volume material & upah berbasis katalog harga terverifikasi. Mesin otomatisnya sedang disiapkan.',
    moduleTab: 'estimator',
    engineActive: false,
    inactiveBadge: 'Belum aktif',
  },
};

export function autonomyLevelToUi(level: AutonomyLevel): Autonomy {
  switch (level) {
    case 'L0':
      return 'manual';
    case 'L1':
      return 'terbimbing';
    case 'L2':
      return 'semi';
    case 'L3':
      return 'penuh';
  }
}

export function uiToAutonomyLevel(autonomy: Autonomy): AutonomyLevel {
  switch (autonomy) {
    case 'manual':
      return 'L0';
    case 'terbimbing':
      return 'L1';
    case 'semi':
      return 'L2';
    case 'penuh':
      return 'L3';
  }
}

export function formatRupiah(n: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(n) ? n : 0);
}

export function formatCompactIdr(num: number): string {
  return formatHonestIdr(num);
}

function mapDecision(item: ControlQueueItem): Decision {
  const agentId = DIVISION_TO_AGENT[item.division] ?? 'gm';
  const priority: 'Tinggi' | 'Normal' =
    item.severity === 'critical' || item.severity === 'high' ? 'Tinggi' : 'Normal';
  const sopCode =
    item.rawAction?.impact?.sop_id ||
    item.rawAction?.policy_key ||
    (item.kind === 'bon_request'
      ? 'SOP-KEU-BON'
      : item.kind === 'finance_reminder'
        ? 'SOP-KEU-REM'
        : 'SOP-GM-01');

  const toolName = String(item.rawAction?.tool_name || '').toLowerCase();
  const amountGuess = Number(item.rawAction?.impact?.params?.amount ?? 0) || 0;
  const computedImpact =
    item.kind === 'bon_request'
      ? 'Karyawan terbantu dan potongan kasbon tercatat rapi saat hitung gaji nanti.'
      : item.kind === 'finance_reminder'
        ? 'Tagihan tidak terlewat sehingga uang kas selalu siap untuk belanja material dan upah.'
        : item.kind === 'project_risk'
          ? 'Mencegah proyek terlambat dan menjaga keuntungan proyek tidak tergerus.'
          : toolName.includes('progress')
            ? 'Data progres proyek tetap akurat dan masalah di lapangan bisa segera dibereskan.'
            : humanImpactForAgent(agentId, amountGuess);

  return {
    id: item.id,
    agentId,
    kind: item.kind,
    title: cleanDraftPrefix(item.title),
    detail: item.description,
    impact: computedImpact,
    cost: amountGuess > 0 ? formatHonestIdr(amountGuess, { exact: true }) : item.divisionBadge || AGENT_META[agentId].call,
    exactAmountRp: amountGuess > 0 ? amountGuess : undefined,
    priority,
    requested: 'Baru saja',
    sopCode: String(sopCode).toUpperCase(),
    sop:
      item.sopReason ||
      'Perubahan yang memengaruhi biaya, jadwal proyek, atau data penting selalu menunggu persetujuan Anda sebelum dijalankan.',
    rawAction: item.rawAction,
    bonId: item.bonId,
    reminderId: item.reminderId,
    projectId: item.projectId,
  };
}

function mapCardToAgent(
  card: DivisionAgentCardModel | undefined,
  id: AgentId,
  raw: ExtendedAgentOfficeRawData,
  decisions: Decision[],
  defaultAutonomy: Autonomy,
  coreOverview?: CoreAgentsOverview,
): Agent {
  const meta = AGENT_META[id];
  const agentDecisions = decisions.filter((d) => d.agentId === id);
  const activeProjs = raw.projects.filter((p) => p.status === 'active');
  const fallbackActiveAvg = activeProjs.length
    ? Math.round(activeProjs.reduce((s, p) => s + (Number(p.progress_percentage) || 0), 0) / activeProjs.length)
    : 0;
  const official = getOfficialAgent(id);
  const progress =
    !meta.engineActive
      ? 0
      : id === 'cs' && !card
        ? 0
        : card?.frontProcess.progressPct ?? (id === 'proyek' ? fallbackActiveAvg : 0);
  const pausedSet = new Set(
    (raw.pausedAgents ?? []).map((p) => String(p || '').trim().toLowerCase()),
  );
  const coreAgentId = hqAgentToCoreAgent(id);
  const online =
    meta.engineActive &&
    !raw.governance.killSwitch &&
    !pausedSet.has(coreAgentId) &&
    card?.status !== 'paused';

  const coreCard =
    id === 'proyek'
      ? coreOverview?.agents.find((c) => c.id === 'project')
      : id === 'keuangan'
        ? coreOverview?.agents.find((c) => c.id === 'finance')
        : id === 'hrd'
          ? coreOverview?.agents.find((c) => c.id === 'hr')
          : undefined;
  void official;

  const timeline: TimelineStep[] = (card?.processReport.timeline ?? []).slice(0, 6).map((step, idx) => ({
    title: step.title,
    time: step.timestampLabel || 'Hari ini',
    detail: step.detail,
    status:
      step.status === 'done'
        ? 'done'
        : step.status === 'waiting'
          ? 'waiting'
          : step.status === 'alert'
            ? 'blocked'
            : idx === 0
              ? 'active'
              : 'done',
    sop: step.sopReason,
    decisionId: agentDecisions[0]?.id,
  }));

  if (timeline.length === 0) {
    timeline.push({
      title: `${meta.name} aktif memantau`,
      time: 'Live',
      detail: card?.frontAnalysis.summary || meta.mandate,
      status: 'active',
    });
  }

  const workItems: WorkItem[] = [];
  if (coreCard?.checklist?.length) {
    coreCard.checklist.slice(0, 8).forEach((chk) => {
      const stage: StageKey =
        chk.status === 'done'
          ? 'laporan'
          : chk.status === 'proses'
            ? 'proses'
            : 'planning';
      workItems.push({
        title: chk.title,
        stage,
        note: chk.whyReason || chk.resultSummary,
        flag: chk.status === 'waiting' ? 'persetujuan' : undefined,
      });
    });
  } else {
    (card?.processReport.timeline ?? []).slice(0, 6).forEach((t) => {
      workItems.push({
        title: t.title,
        stage: t.status === 'done' ? 'realisasi' : t.status === 'waiting' ? 'proses' : 'analisa',
        note: t.detail,
        flag: t.status === 'waiting' ? 'persetujuan' : t.status === 'alert' ? 'risiko' : undefined,
      });
    });
  }

  if (agentDecisions.length > 0 && !workItems.some((w) => w.flag === 'persetujuan')) {
    workItems.unshift({
      title: agentDecisions[0].title,
      stage: 'proses',
      note: agentDecisions[0].sopCode,
      flag: 'persetujuan',
    });
  }

  // Suntikkan tugas backend nyata (planner_agent_tasks) ke workItems & timeline agen terkait dengan bahasa manusiawi
  const matchingTasks: AgentTaskRow[] = (raw.agentTasks ?? []).filter(
    (t) => (CORE_TO_HQ_AGENT[String(t.assigned_agent || '').toLowerCase()] ?? 'gm') === id,
  );
  matchingTasks.slice(0, 6).forEach((t) => {
    const itemHint =
      typeof t.payload?.item_name === 'string' && t.payload.item_name.trim()
        ? t.payload.item_name.trim()
        : typeof t.payload?.project_name === 'string' && t.payload.project_name.trim()
          ? t.payload.project_name.trim()
          : null;
    const taskTitle =
      typeof t.payload?.title === 'string' && t.payload.title.trim()
        ? sanitizeOwnerText(t.payload.title)
        : humanizeSopOrToolTitle(t.sop_id || 'Tugas lapangan', itemHint);
    const unifiedStatus = normalizeUnifiedStatus(t.status, { sourceTable: 'task' });
    const statusLabel = UNIFIED_STATUS_META[unifiedStatus].label;
    const stage: StageKey =
      unifiedStatus === 'selesai'
        ? 'laporan'
        : unifiedStatus === 'perlu_anda'
          ? 'realisasi'
          : 'proses';
    if (!workItems.some((w) => w.title === taskTitle)) {
      workItems.unshift({
        title: taskTitle,
        stage,
        note: t.last_error ? sanitizeOwnerText(t.last_error) : statusLabel,
        flag: t.status === 'failed' ? 'risiko' : unifiedStatus === 'perlu_anda' ? 'persetujuan' : undefined,
      });
    }
    timeline.unshift({
      title: taskTitle,
      time: t.created_at ? t.created_at.slice(11, 16) : 'Hari ini',
      detail: `${meta.name} · ${statusLabel}`,
      status:
        unifiedStatus === 'selesai'
          ? 'done'
          : t.status === 'failed'
            ? 'blocked'
            : unifiedStatus === 'perlu_anda'
              ? 'waiting'
              : 'active',
      sop: undefined,
    });
  });

  const compare: CompareRow[] = (card?.processReport.planVsActual ?? []).slice(0, 5).map((row, idx) => ({
    project: row.label,
    code: `R-${String(idx + 1).padStart(2, '0')}`,
    plan: row.planText,
    real: row.actualText,
    delta: 0,
    status: row.tone === 'red' ? 'kritis' : row.tone === 'amber' ? 'waspada' : 'aman',
  }));

  if (compare.length === 0) {
    raw.projects.slice(0, 3).forEach((p, idx) => {
      const prog = Math.round(Number(p.progress_percentage) || 0);
      const planned = Number(p.total_budget_planned) || 0;
      const spent = Number(p.spent_amount) || 0;
      const computedDev =
        planned > 0 && spent > 0 ? Math.round(((planned - spent) / planned) * 100) : 0;
      compare.push({
        project: p.name,
        code: p.code || `P-${String(idx + 101)}`,
        plan: planned > 0 ? formatCompactIdr(planned) : 'Belum ada RAB',
        real: spent > 0 ? formatCompactIdr(spent) : `${prog}%`,
        delta: computedDev,
        status: p.health_status === 'behind' ? 'kritis' : p.health_status === 'at_risk' ? 'waspada' : 'aman',
      });
    });
  }

  const kpis = card?.processReport.kpis ?? [];
  const stats =
    kpis.length >= 3
      ? kpis.slice(0, 3).map((k) => ({ label: k.label, value: k.value }))
      : [
          { label: 'Capaian', value: `${progress}%` },
          { label: 'Antrean', value: `${agentDecisions.length}` },
          { label: 'Proyek', value: `${raw.stats.activeProjects}` },
        ];

  const insights = card?.processReport.insights ?? [];
  const impacts: Agent['impacts'] =
    insights.length > 0
      ? insights.slice(0, 3).map((body, idx) => ({
          label: idx === 0 ? 'TEMUAN UTAMA' : idx === 1 ? 'SINKRONISASI' : 'MITIGASI',
          title: idx === 0 ? card?.frontAnalysis.headline || meta.role : `Koordinasi ${meta.call}`,
          body,
          tone:
            idx === 0 && agentDecisions.length > 0
              ? 'amber'
              : idx === 0
                ? 'emerald'
                : idx === 1
                  ? 'sky'
                  : 'emerald',
        }))
      : [
          {
            label: 'STATUS OPERASIONAL',
            title: card?.frontAnalysis.headline || `${meta.name} berjalan normal`,
            body: card?.frontAnalysis.summary || meta.mandate,
            tone: 'emerald',
          },
        ];

  const riskScore =
    agentDecisions.length > 0
      ? Math.min(100, agentDecisions.length * 25)
      : Math.min(100, raw.stats.atRisk * 20);

  const lastRunStamp = raw.agentRuns?.[0]?.created_at
    ? raw.agentRuns[0].created_at.slice(11, 16)
    : raw.demoActive
      ? 'Simulasi'
      : 'Belum dipindai';

  return {
    id,
    division: card?.division ?? 'manager',
    name: id === 'cs' ? meta.name : card?.name || meta.name,
    call: meta.call,
    role: id === 'cs' ? meta.role : card?.role || meta.role,
    field: meta.field,
    initials: meta.initials,
    icon: meta.icon,
    accent: meta.accent,
    autonomy: defaultAutonomy,
    online,
    waiting: agentDecisions.length > 0,
    workItems,
    phase: card?.frontProcess.label || 'Operasional aktif',
    progress,
    analysis: card?.frontAnalysis.summary || meta.mandate,
    headline: coreCard?.bigNumber || stats[0]?.value || `${progress}%`,
    headlineLabel: coreCard?.bigNumberSub || stats[0]?.label || 'Capaian divisi',
    focus: card?.frontAnalysis.headline || meta.role,
    pending: agentDecisions.length,
    lastActive: lastRunStamp,
    mandate: meta.mandate,
    stats,
    timeline,
    compare,
    impacts,
    recommendation:
      !meta.engineActive
        ? 'Agen Penawaran & RAB masih dalam tahap persiapan sebelum diaktifkan penuh.'
        : card?.processReport.insights?.[0] ||
          `Pertahankan prosedur kerja ${meta.call} dan tinjau item yang menunggu persetujuan Anda.`,
    risk: riskScore,
    moduleTab: meta.moduleTab,
    engineActive: meta.engineActive,
    inactiveBadge: meta.inactiveBadge,
  };
}

function mapReport(
  r: AppWideReportModel,
  _idx: number,
  cashflowSeries: number[],
): Report {
  const accentMap: Record<AppWideReportModel['kpiTone'], string> = {
    green: '#10b981',
    blue: '#7cc9f2',
    violet: '#bcaaff',
    amber: '#f7b955',
  };
  const moduleTabMap: Record<AppWideReportModel['id'], string> = {
    executive_gm: 'home',
    project_evm: 'projects',
    finance_cashflow: 'finance',
    estimator_pipeline: 'estimator',
    hr_attendance_payroll: 'hr',
    purchasing_pricelist: 'database',
  };

  return {
    id: r.id,
    title: r.title,
    module: r.authorLabel || r.category,
    moduleTab: moduleTabMap[r.id] || r.moduleTab || 'home',
    accent: accentMap[r.kpiTone] ?? '#10b981',
    updated: r.periodLabel || 'Langsung dari data',
    headline: r.kpiValue,
    headlineLabel: r.subMeta,
    delta: r.periodLabel || 'Data langsung',
    deltaTone: 'flat',
    kpis: r.summaryKpis.slice(0, 4).map((k) => ({
      label: k.label,
      value: k.value,
      sub: r.periodLabel || 'Periode berjalan',
      tone: k.tone === 'green' ? 'up' : k.tone === 'red' || k.tone === 'amber' ? 'down' : 'flat',
    })),
    series: r.id === 'finance_cashflow' ? cashflowSeries : [],
    chartLabel: `Tren ${r.category}`,
    chartUnit: 'index',
    table: r.tableRows.slice(0, 5).map((row) => ({
      name: row[0] || '-',
      meta: row[1] || r.category,
      value: row[2] || '-',
      status:
        (row[3] || '').toLowerCase().includes('risiko') || (row[3] || '').toLowerCase().includes('kritis')
          ? 'kritis'
          : (row[3] || '').toLowerCase().includes('waspada') || (row[3] || '').toLowerCase().includes('tunggu')
            ? 'waspada'
            : 'aman',
    })),
    conclusion: r.aiConclusion,
    recommendations: [
      `Pantau tindak lanjut di modul ${r.moduleLabel || r.category}.`,
      'Kunci persetujuan yang masih tertunda agar progres tidak terhambat.',
    ],
  };
}

export function computeProjectDataAccuracy(
  flags: ProjectCompletenessFlags,
): ProjectDataAccuracy {
  const checks: ProjectDataAccuracy['checks'] = [
    { key: 'rap', label: 'RAP terisi', ok: Boolean(flags.hasRap) },
    { key: 'realisasi', label: 'Biaya keluar tercatat', ok: Boolean(flags.hasRealization) },
    { key: 'log', label: 'Catatan harian', ok: Boolean(flags.hasDailyLog) },
    { key: 'absensi', label: 'Absensi', ok: Boolean(flags.hasAttendance) },
  ];
  const completed = checks.filter((c) => c.ok).length;
  const pct = Math.round((completed / 4) * 100);
  const missing = checks.filter((c) => !c.ok).map((c) => c.label);
  return { pct, completed, total: 4, checks, missing };
}

export function normalizeCashflowPoints(
  rawPoints: Array<{
    date?: string;
    isoDate?: string;
    inflow?: number;
    outflow?: number;
    net?: number;
    inflowRp?: number;
    outflowRp?: number;
    netRp?: number;
  }>,
): CashflowPoint[] {
  if (!Array.isArray(rawPoints) || rawPoints.length === 0) {
    return [];
  }
  return rawPoints.map((c, i) => {
    const hasExactRp = typeof c.inflowRp === 'number' || typeof c.outflowRp === 'number';
    let inflowRp: number;
    let outflowRp: number;

    if (hasExactRp) {
      inflowRp = Math.round(Number(c.inflowRp) || 0);
      outflowRp = Math.round(Number(c.outflowRp) || 0);
    } else {
      const rawIn = Number(c.inflow) || 0;
      const rawOut = Number(c.outflow) || 0;
      const isRupiahMagnitude = Math.abs(rawIn) >= 10_000 || Math.abs(rawOut) >= 10_000;
      inflowRp = isRupiahMagnitude ? Math.round(rawIn) : Math.round(rawIn * 1_000_000);
      outflowRp = isRupiahMagnitude ? Math.round(rawOut) : Math.round(rawOut * 1_000_000);
    }

    const netRp =
      typeof c.netRp === 'number'
        ? Math.round(c.netRp)
        : inflowRp - outflowRp;
    const inflow = Number((inflowRp / 1_000_000).toFixed(2));
    const outflow = Number((outflowRp / 1_000_000).toFixed(2));
    const net = Number((netRp / 1_000_000).toFixed(2));

    const rawDate = (c.date || c.isoDate || '').trim();
    const isoDate = c.isoDate || (/^\d{4}-\d{2}-\d{2}/.test(rawDate) ? rawDate.slice(0, 10) : '');
    let label = rawDate;
    if (/^\d{4}-\d{2}-\d{2}/.test(rawDate)) {
      const parsed = new Date(`${rawDate.slice(0, 10)}T00:00:00Z`);
      label = Number.isNaN(parsed.getTime())
        ? rawDate.slice(5, 10)
        : new Intl.DateTimeFormat('id-ID', {
            day: 'numeric',
            month: 'short',
            timeZone: 'UTC',
          }).format(parsed);
    } else if (!label && isoDate) {
      const parsed = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
      label = Number.isNaN(parsed.getTime())
        ? isoDate.slice(5, 10)
        : new Intl.DateTimeFormat('id-ID', {
            day: 'numeric',
            month: 'short',
            timeZone: 'UTC',
          }).format(parsed);
    } else if (!label) {
      label = `H-${rawPoints.length - i}`;
    }

    return {
      day: i + 1,
      isoDate,
      label,
      inflow,
      outflow,
      net,
      inflowRp,
      outflowRp,
      netRp,
    };
  });
}

export function buildFuturisticDashboardData(
  raw: ExtendedAgentOfficeRawData,
  snapshot: AgentOfficeSnapshot,
  coreOverview?: CoreAgentsOverview,
): FuturisticDashboardData {
  const defaultAutonomy = autonomyLevelToUi(raw.governance.autonomy);
  const inboxDecisions = (raw.inboxItems ?? []).map(mapInboxRowToDecision);
  const queueDecisions = snapshot.controlQueue.map(mapDecision);
  const seenDecisionKeys = new Set<string>(inboxDecisions.map((d) => d.title));
  const extraQueueDecisions = queueDecisions.filter((d) => !seenDecisionKeys.has(d.title));
  const decisions: Decision[] = [...inboxDecisions, ...extraQueueDecisions];

  const byDiv = new Map<DivisionId, DivisionAgentCardModel>();
  snapshot.divisions.forEach((d) => byDiv.set(d.division, d));

  const divByHq: Record<AgentId, DivisionId> = {
    gm: 'manager',
    proyek: 'project',
    keuangan: 'finance',
    hrd: 'hr',
    purchasing: 'purchasing',
    cs: 'cs',
    estimator: 'estimator',
  };

  const agents = OFFICIAL_AGENTS.map((spec) =>
    mapCardToAgent(byDiv.get(divByHq[spec.hqId]), spec.hqId, raw, decisions, defaultAutonomy, coreOverview),
  );

  const projects: ProjectItem[] = raw.projects.map((p, idx) => {
    const budgetVal = Number(p.total_budget_planned) || 0;
    const spentVal = Number(p.spent_amount) || 0;
    const prog = Math.round(Number(p.progress_percentage) || 0);
    const dev =
      budgetVal > 0 && spentVal > 0 ? Math.round(((budgetVal - spentVal) / budgetVal) * 100) : 0;
    const status: ProjectItem['status'] =
      p.health_status === 'behind' ? 'kritis' : p.health_status === 'at_risk' ? 'waspada' : 'aman';

    const compFlags: ProjectCompletenessFlags = raw.projectCompletenessById?.[p.id] ?? {
      hasRap: budgetVal > 0,
      hasRealization: spentVal > 0,
      hasDailyLog: false,
      hasAttendance: false,
    };

    return {
      id: p.id,
      name: p.name,
      code: p.code || `P-${String(idx + 101)}`,
      agent: p.status === 'planning' ? 'estimator' : 'proyek',
      type: `${p.status === 'planning' ? 'Pra-tender / RAB' : p.status === 'active' ? 'Proyek Aktif' : 'Non-aktif'} · ${p.location || 'Indonesia'}`,
      isActive: p.status === 'active',
      rawStatus: p.status,
      progress: prog,
      budget: budgetVal > 0 ? formatCompactIdr(budgetVal) : 'Belum ada RAB',
      spent: spentVal > 0 ? formatCompactIdr(spentVal) : 'Rp 0',
      deviation: dev,
      status,
      milestone: p.end_date
        ? `Target ${new Intl.DateTimeFormat('id-ID', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          }).format(new Date(`${p.end_date.slice(0, 10)}T00:00:00Z`))}`
        : 'Belum ada tanggal target',
      crew: p.client_name ? `Klien: ${p.client_name}` : 'Belum ada nama klien',
      term: `Progres ${prog}%`,
      risk: status === 'kritis' ? 100 : status === 'waspada' ? 50 : 0,
      action:
        status === 'kritis'
          ? 'Perlu peninjauan jadwal & pengeluaran biaya segera bersama Agen Proyek.'
          : status === 'waspada'
            ? 'Pantau pemakaian bahan dan konfirmasi catatan harian lapangan.'
            : 'Pertahankan ritme pelaksanaan sesuai target.',
      dataAccuracy: computeProjectDataAccuracy(compFlags),
    };
  });

  const cashflow90d = normalizeCashflowPoints(raw.cashflowSeries90d ?? raw.cashflow30d);
  const cashflow30d =
    cashflow90d.length > 30 ? cashflow90d.slice(-30) : normalizeCashflowPoints(raw.cashflow30d);
  const cfTotalInflowRp = cashflow30d.reduce((s, c) => s + c.inflowRp, 0);
  const cfTotalOutflowRp = cashflow30d.reduce((s, c) => s + c.outflowRp, 0);
  const hasTransactions = cashflow30d.some((c) => c.inflowRp > 0 || c.outflowRp > 0);

  const trendSeries = cashflow30d.map((c) => Math.max(0, c.inflow));
  const reports = snapshot.appReports.map((r, idx) => mapReport(r, idx, trendSeries));

  const messageLogs: LogEntry[] = (raw.agentMessages ?? []).slice(0, 8).map((m) => ({
    id: `msg-${m.id}`,
    time: m.created_at ? m.created_at.slice(11, 16) : 'Live',
    agentId: CORE_TO_HQ_AGENT[String(m.from_agent || '').toLowerCase()] ?? 'gm',
    text: `${String(m.from_agent || 'gm').toUpperCase()} → ${String(m.to_agent || 'manager').toUpperCase()}: ${m.body}`,
    type: m.message_type === 'escalation' ? 'alert' : 'info',
  }));

  const taskLogs: LogEntry[] = (raw.agentTasks ?? []).slice(0, 6).map((t) => ({
    id: `task-${t.id}`,
    time: t.created_at ? t.created_at.slice(11, 16) : 'Live',
    agentId: CORE_TO_HQ_AGENT[String(t.assigned_agent || '').toLowerCase()] ?? 'gm',
    text: `${typeof t.payload?.title === 'string' && t.payload.title ? t.payload.title : t.sop_id || 'Tugas prosedur'} (${t.status})`,
    type: t.status === 'done' ? 'done' : t.status === 'failed' ? 'alert' : 'info',
  }));

  const logs: LogEntry[] = [
    ...messageLogs,
    ...taskLogs,
    ...snapshot.recentLogs.map((l, idx) => ({
      id: `log-${idx}-${l.date}`,
      time: l.date ? l.date.slice(0, 10) : 'Hari ini',
      agentId: (l.source === 'lapangan' ? 'proyek' : 'gm') as AgentId,
      text: l.description,
      type: (l.source === 'lapangan' ? 'done' : 'info') as LogEntry['type'],
    })),
  ].slice(0, 20);

  const inflowRp = Number(raw.financeTotals.totalInflow) || 0;
  const outflowRp = Number(raw.financeTotals.totalOutflow) || 0;
  const inflowJt = Math.round(inflowRp / 1_000_000);
  const outflowJt = Math.round(outflowRp / 1_000_000);
  const receivablesList = raw.receivables ?? [];
  const receivablesUnpaidTotalRp = receivablesList.reduce((s, r) => s + Math.max(0, Number(r.remaining_amount) || 0), 0);
  const receivablesNeedsReviewCount = receivablesList.filter((r) => Boolean(r.needsReviewReason)).length;
  const hasAttendanceRecordsToday =
    typeof raw.hasAttendanceRecordsToday === 'boolean'
      ? raw.hasAttendanceRecordsToday
      : raw.attendance.present > 0;

  return {
    agents,
    decisions,
    projects,
    receivables: receivablesList,
    reports,
    cashflow30d,
    cashflow90d,
    cashflowMeta: {
      totalInflowRp: cfTotalInflowRp,
      totalOutflowRp: cfTotalOutflowRp,
      netRp: cfTotalInflowRp - cfTotalOutflowRp,
      hasTransactions,
      error: raw.cashflowError ?? null,
    },
    logs,
    heroMetrics: {
      activeProjects: raw.stats.activeProjects,
      totalProjects: raw.stats.totalProjects,
      avgProgress: Math.round(raw.stats.avgProgress || 0),
      inflowRp,
      outflowRp,
      inflowJt,
      outflowJt,
      cashflow30dInflowRp: cfTotalInflowRp,
      cashflow30dOutflowRp: cfTotalOutflowRp,
      cashflow30dNetRp: cfTotalInflowRp - cfTotalOutflowRp,
      receivablesUnpaidTotalRp,
      receivablesUnpaidCount: receivablesList.length,
      receivablesNeedsReviewCount,
      attendancePresent: raw.attendance.present,
      attendanceTotal: raw.attendance.total,
      hasAttendanceRecordsToday,
      lastAttendanceAt: raw.lastAttendanceAt ?? null,
      fetchedAtIso: raw.fetchedAtIso ?? new Date().toISOString(),
      pendingDecisions: decisions.length,
      sopPendingCount: inboxDecisions.length,
      financePendingCount: extraQueueDecisions.length,
    },
    defaultAutonomy,
  };
}

