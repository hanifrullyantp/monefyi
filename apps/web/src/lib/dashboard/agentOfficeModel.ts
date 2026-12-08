import type { Project } from '../../store/appStore';
import type { BonRequest } from '../../services/payrollService';
import type { Estimation, PricelistItem } from '../../types/estimator';
import type { PlannerTodo } from '../../types/plannerTodo';
import type { AnalyzeResult } from '../../services/analyzeService';
import { DIVISIONS, type DivisionId } from '../../services/managerAgentService';
import { buildAttentionItems } from '../../services/dashboardService';
import { getAgentBriefingLead } from './dashboardHelpers';
import { formatHonestIdr } from './honestNumberFormat';

export type OfficeStageId = 'planning' | 'process' | 'realization' | 'reporting' | 'analysis';
export type AutonomyLevel = 'L0' | 'L1' | 'L2' | 'L3';
export type AgentBehaviorMode = 'otonom' | 'progresif' | 'proaktif';
export type AgentWorkStatus = 'working' | 'needs_approval' | 'attention' | 'standby' | 'paused';
export type OfficeFocusSection = 'all' | 'agents' | 'control' | 'reports' | 'projects';
export type OfficeBadgeTone = 'green' | 'amber' | 'red' | 'blue' | 'violet' | 'neutral';

export interface AgentActionDraftRow {
  id: string;
  run_id?: string | null;
  status: string;
  tool_name: string;
  sop_step: string;
  policy_key: string | null;
  created_at?: string;
  impact: {
    text?: string;
    sop_id?: string;
    intent?: string;
    params?: Record<string, unknown>;
    division?: DivisionId;
  } | null;
}

export interface AgentReportRow {
  id?: string;
  report_date: string;
  body: string;
  created_at?: string;
}

export interface AgentRunRow {
  id: string;
  sop_id: string | null;
  tier: string;
  autonomy: string;
  status: string;
  created_at: string;
}

export interface AgentUsageRow {
  usage_date: string;
  runs: number;
  tokens: number;
}

export interface FinanceReminderLite {
  id: string;
  reminder_type: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | string;
  entity_id: string;
  title: string;
  detail_json?: Record<string, unknown>;
  status: string;
  created_at?: string;
}

export interface ProactiveAuditLite {
  id: string;
  actor_type: string;
  action: string;
  target_table: string;
  payload_json?: Record<string, unknown>;
  created_at: string;
}

export interface AgentGovernanceState {
  killSwitch: boolean;
  autonomy: AutonomyLevel;
  runsToday: number;
  tokensToday: number;
  dailyRunLimit: number;
}

export interface OfficeStageSummary {
  id: OfficeStageId;
  stepNumber: string;
  label: string;
  tag: string;
  tagTone: OfficeBadgeTone;
  primaryValue: string;
  subText: string;
  focusSection: OfficeFocusSection;
}

export interface ProcessTimelineStep {
  id: string;
  title: string;
  detail: string;
  timestampLabel: string;
  status: 'done' | 'waiting' | 'alert';
  sopReason?: string;
  actionDraftId?: string;
  rawAction?: AgentActionDraftRow;
  bonId?: string;
  reminderId?: string;
  projectId?: string;
}

export interface PlanningVsRealizationRow {
  label: string;
  planText: string;
  actualText: string;
  secondaryText: string;
  statusLabel: string;
  tone: OfficeBadgeTone;
  projectId?: string;
}

export interface DivisionAgentCardModel {
  division: DivisionId;
  monogram: string;
  name: string;
  headName: string;
  role: string;
  accentColor: string;
  status: AgentWorkStatus;
  statusLabel: string;
  statusTone: OfficeBadgeTone;
  behaviors: AgentBehaviorMode[];
  tags: string[];
  frontAnalysis: {
    badge: string;
    tone: 'ai' | 'warn' | 'neutral';
    headline: string;
    summary: string;
  };
  frontProcess: {
    label: string;
    progressPct: number;
    leftMeta: string;
    rightMeta: string;
    pendingCount: number;
  };
  processReport: {
    kpis: Array<{
      label: string;
      value: string;
      sub: string;
      tone?: 'default' | 'green' | 'amber' | 'red' | 'blue';
    }>;
    timeline: ProcessTimelineStep[];
    planVsActual: PlanningVsRealizationRow[];
    insights: string[];
    quickPrompts: string[];
    moduleTab: string;
    moduleLabel: string;
  };
}

export interface ControlQueueItem {
  id: string;
  kind: 'agent_action' | 'bon_request' | 'finance_reminder' | 'project_risk';
  division: DivisionId;
  divisionBadge: string;
  severity: 'critical' | 'high' | 'medium' | 'info';
  title: string;
  description: string;
  sopReason?: string;
  rawAction?: AgentActionDraftRow;
  bonId?: string;
  reminderId?: string;
  projectId?: string;
}

export interface AppWideReportModel {
  id:
    | 'executive_gm'
    | 'project_evm'
    | 'finance_cashflow'
    | 'estimator_pipeline'
    | 'hr_attendance_payroll'
    | 'purchasing_pricelist';
  category: string;
  title: string;
  authorLabel: string;
  kpiValue: string;
  kpiTone: 'green' | 'blue' | 'violet' | 'amber';
  subMeta: string;
  periodLabel: string;
  summaryKpis: Array<{ label: string; value: string; tone?: 'default' | 'green' | 'amber' | 'red' | 'blue' }>;
  tableHeaders: string[];
  tableRows: string[][];
  aiConclusion: string;
  shareText: string;
  moduleTab: string;
  moduleLabel: string;
}

export interface AgentOfficeRawInput {
  orgName?: string;
  projects: Project[];
  stats: {
    totalProjects: number;
    activeProjects: number;
    totalBudget: number;
    totalSpent: number;
    atRisk: number;
    avgProgress: number;
  };
  attendance: {
    present: number;
    working: number;
    checkedOut: number;
    absent: number;
    total: number;
  };
  cashflow30d: Array<{ date: string; inflow: number; outflow: number; net: number }>;
  financeTotals: { totalInflow: number; totalOutflow: number; netCash: number };
  recentLogs: Array<{ description: string; date: string; workers_present?: number }>;
  pendingBons: BonRequest[];
  todos: PlannerTodo[];
  estimations: Estimation[];
  pricelist: PricelistItem[];
  analysisSnapshot: AnalyzeResult | null;
  governance: AgentGovernanceState;
  agentReports: AgentReportRow[];
  agentActions: AgentActionDraftRow[];
  agentRuns: AgentRunRow[];
  financeReminders: FinanceReminderLite[];
  proactiveAuditLogs: ProactiveAuditLite[];
  demoActive: boolean;
}

export interface AgentOfficeSnapshot {
  headline: {
    totalProjects: number;
    activeProjects: number;
    avgProgress: number;
    attentionCount: number;
    pendingDecisionsCount: number;
    activeAgentsCount: number;
  };
  governance: AgentGovernanceState;
  stages: OfficeStageSummary[];
  divisions: DivisionAgentCardModel[];
  controlQueue: ControlQueueItem[];
  appReports: AppWideReportModel[];
  recentLogs: Array<{ description: string; date: string; source: 'lapangan' | 'agent' }>;
  cashflow30d: Array<{ date: string; inflow: number; outflow: number; net: number }>;
}

const DIVISION_ACCENT_HEX: Record<DivisionId, string> = {
  manager: '#157F5F',
  project: '#F59E0B',
  finance: '#1D4ED8',
  estimator: '#7C3AED',
  hr: '#10B981',
  purchasing: '#0D9488',
  cs: '#34D399',
};

const DIVISION_MONOGRAM: Record<DivisionId, string> = {
  manager: 'GM',
  project: 'PR',
  finance: 'BS',
  estimator: 'PD',
  hr: 'BN',
  purchasing: 'PH',
  cs: 'CS',
};

export const AUTONOMY_LEVEL_META: Record<
  AutonomyLevel,
  { short: string; label: string; description: string }
> = {
  L0: {
    short: 'L0 Manual',
    label: 'L0 · Manual Penuh',
    description: 'Agen hanya memantau & memberi laporan; tidak membuat draf aksi otomatis.',
  },
  L1: {
    short: 'L1 Draf',
    label: 'L1 · Asisten Draf',
    description: 'Agen menyiapkan analisa & draf eksekusi; User menyetujui sebelum dijalankan.',
  },
  L2: {
    short: 'L2 Semi',
    label: 'L2 · Semi-Otonom',
    description: 'Aksi rutin berisiko rendah berjalan otomatis; transaksi bernilai besar tetap minta izin.',
  },
  L3: {
    short: 'L3 Proaktif',
    label: 'L3 · Proaktif Terjaga',
    description: 'Orkestrasi harian, pengingat lapangan & eskalasi risiko berjalan proaktif sesuai SOP.',
  },
};

function fmtCompactRp(num: number): string {
  return formatHonestIdr(num);
}

function fmtCompactSigned(num: number): string {
  const n = Number.isFinite(num) ? num : 0;
  if (n > 0) return `+${fmtCompactRp(n)}`;
  return fmtCompactRp(n);
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function inferDivisionFromTool(toolName: string): DivisionId {
  const t = (toolName || '').toLowerCase();
  if (t.includes('cost') || t.includes('income') || t.includes('transfer') || t.includes('tagih') || t.includes('kas')) {
    return 'finance';
  }
  if (t.includes('progress') || t.includes('rap') || t.includes('work') || t.includes('project')) {
    return 'project';
  }
  if (t.includes('estimat') || t.includes('rab')) {
    return 'estimator';
  }
  if (t.includes('bon') || t.includes('payroll') || t.includes('todo') || t.includes('employ') || t.includes('attend')) {
    return 'hr';
  }
  if (t.includes('price') || t.includes('material') || t.includes('stok')) {
    return 'purchasing';
  }
  return 'manager';
}

function safeExplainSop(action: AgentActionDraftRow): string {
  const sopId = String(action.impact?.sop_id || '').toLowerCase();
  const tool = String(action.tool_name || '').toLowerCase();
  if (sopId.includes('kasbon') || tool.includes('bon')) {
    return 'Setiap pengajuan uang muka atau kasbon karyawan perlu persetujuan Anda sebelum dicairkan.';
  }
  if (sopId.includes('penagihan') || sopId.includes('termin') || tool.includes('income') || tool.includes('cost')) {
    return 'Tindakan yang menyangkut uang masuk, tagihan klien, atau pengeluaran proyek selalu menunggu persetujuan Anda.';
  }
  if (sopId.includes('proyek') || tool.includes('progress') || tool.includes('work')) {
    return 'Perubahan catatan progres dan jadwal lapangan perlu Anda tinjau agar laporan tetap sesuai kondisi nyata.';
  }
  return 'Usulan tindakan ini berdampak ke data kerja tim sehingga perlu konfirmasi Anda sebelum dijalankan.';
}

function fmtShortTime(iso?: string): string {
  if (!iso) return 'Hari ini';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';
}

/**
 * Menyusun snapshot lengkap Kantor Utama & Monitor Agen AI dari data lintas modul.
 * Fungsi murni ini memetakan hierarki Level 1 (Umum) -> Level 2 (Khusus Bidang) -> Level 3 (Mendetail).
 */
export function buildAgentOfficeSnapshot(input: AgentOfficeRawInput): AgentOfficeSnapshot {
  const liveProjects = (input.projects || []).filter(p => p.status !== 'archived');
  const activeProjects = liveProjects.filter(p => p.status === 'active');
  const planningProjects = liveProjects.filter(p => p.status === 'planning' || p.status === 'draft');

  const activeAvgProgress = activeProjects.length
    ? Math.round(
        activeProjects.reduce((s, p) => s + (Number(p.progress_percentage) || 0), 0) / activeProjects.length,
      )
    : 0;
  const avgProgress = liveProjects.length
    ? Math.round(
        input.stats.avgProgress ?? activeAvgProgress,
      )
    : 0;
  const avgTargetProgress = liveProjects.length
    ? Math.round(
        liveProjects.reduce((s, p) => s + (Number(p.planned_progress) || 0), 0) / liveProjects.length,
      )
    : 0;

  const totalBudget =
    input.stats.totalBudget ||
    liveProjects.reduce((s, p) => s + (Number(p.total_budget_planned) || 0), 0);
  const totalSpent =
    input.stats.totalSpent ||
    liveProjects.reduce((s, p) => s + (Number(p.spent_amount) || 0), 0);
  const rapPct = totalBudget > 0 ? Math.round((totalSpent / totalBudget) * 100) : 0;

  const attentionItems = buildAttentionItems(liveProjects);
  const riskyProjects = liveProjects.filter(
    p => p.health_status === 'at_risk' || p.health_status === 'behind',
  );
  const attentionCount = Math.max(input.stats.atRisk || 0, riskyProjects.length);

  // Hitung arus kas 30 hari: prioritaskan financeTotals jika > 0, fallback ke seri 30 hari
  const cfInflow = (input.cashflow30d || []).reduce((s, d) => s + (Number(d.inflow) || 0), 0) * 1_000_000;
  const cfOutflow = (input.cashflow30d || []).reduce((s, d) => s + (Number(d.outflow) || 0), 0) * 1_000_000;
  const totalInflow = input.financeTotals.totalInflow > 0 ? input.financeTotals.totalInflow : cfInflow;
  const totalOutflow = input.financeTotals.totalOutflow > 0 ? input.financeTotals.totalOutflow : cfOutflow;
  const netCash = totalInflow - totalOutflow;

  // Sintesis draf demo realistis agar halaman Preview Mode Demo tetap hidup & interaktif
  const effectiveActions: AgentActionDraftRow[] = [...(input.agentActions || [])];
  if (input.demoActive && effectiveActions.length === 0 && liveProjects.length > 0) {
    const targetProj = riskyProjects[0] || liveProjects[0];
    const projLabel = targetProj.name || 'proyek aktif';
    effectiveActions.push(
      {
        id: 'demo-action-project-check',
        status: 'draft',
        tool_name: 'update_progress',
        sop_step: 'Minta update progres & foto lapangan',
        policy_key: 'progres_tertinggal_atau_rap_tinggi',
        created_at: new Date().toISOString(),
        impact: {
          division: 'project',
          sop_id: 'sop_kontrol_proyek',
          text: `Minta mandor kirim update progres terbaru & foto pekerjaan ${projLabel}`,
          intent: 'check_progress',
          params: { projectName: targetProj.name },
        },
      },
      {
        id: 'demo-action-finance-reminder',
        status: 'draft',
        tool_name: 'record_income',
        sop_step: 'Siapkan pengingat tagihan termin klien',
        policy_key: 'pengingat_termin_proaktif',
        created_at: new Date().toISOString(),
        impact: {
          division: 'finance',
          sop_id: 'sop_penagihan_termin',
          text: `Siapkan pengingat tagihan termin & cek kas masuk proyek ${liveProjects[0].name}`,
          intent: 'check_budget',
          params: { projectName: liveProjects[0].name },
        },
      },
    );
  }

  const draftActions = effectiveActions.filter(a => a.status === 'draft');
  const executedActions = effectiveActions.filter(a => a.status === 'approved' || a.status === 'executed');
  const pendingBons = input.pendingBons || [];
  const openReminders = (input.financeReminders || []).filter(r => r.status === 'open');
  const openTodos = (input.todos || []).filter(t => t.status === 'pending' || t.status === 'in_progress');
  const doneTodos = (input.todos || []).filter(t => t.status === 'done');

  const activeEstimations = (input.estimations || []).filter(e => !e.deleted_at);
  const estPipelineValue = activeEstimations.reduce(
    (s, e) => s + (Number(e.total_selling_price) || 0),
    0,
  );
  const avgMarginPct = activeEstimations.length
    ? Math.round(
        (activeEstimations.reduce((s, e) => s + (Number(e.margin_pct) || 0), 0) / activeEstimations.length) * 10,
      ) / 10
    : 0;

  const pricelistItems = (input.pricelist || []).filter(i => i.is_active !== false);
  const latestReport = input.agentReports?.[0] ?? null;

  const pendingDecisionsCount = draftActions.length + pendingBons.length + openReminders.length;
  const activeAgentsCount = input.governance.killSwitch ? 0 : 6;

  // Build Control Queue sorted by urgency dengan bahasa yang jelas & manusiawi
  const controlQueue: ControlQueueItem[] = [];
  for (const act of draftActions) {
    const div = act.impact?.division || inferDivisionFromTool(act.tool_name);
    const paramProj =
      typeof act.impact?.params?.projectName === 'string' && act.impact.params.projectName.trim()
        ? act.impact.params.projectName.trim()
        : null;
    const cleanStep = String(act.sop_step || '').replace(/_/g, ' ').trim();
    const isProgressAction =
      act.tool_name.includes('progress') || act.impact?.intent === 'check_progress';
    const isFinanceAction =
      div === 'finance' || act.tool_name.includes('income') || act.tool_name.includes('cost');

    const title =
      act.impact?.text ||
      (cleanStep
        ? cleanStep.charAt(0).toUpperCase() + cleanStep.slice(1)
        : `Tinjau usulan dari tim ${DIVISIONS[div].label}`);

    const description = isProgressAction
      ? `Catatan progres di ${paramProj || 'proyek aktif'} perlu dicocokkan dengan kondisi terbaru di lapangan agar jadwal tidak meleset.`
      : isFinanceAction
        ? `Ada jadwal tagihan termin atau arus kas pada ${paramProj || 'proyek aktif'} yang perlu dipastikan agar keuangan tetap lancar.`
        : cleanStep
          ? `Tim ${DIVISIONS[div].headName} menyiapkan usulan "${cleanStep}" dan menunggu persetujuan Anda untuk dijalankan.`
          : `Tim ${DIVISIONS[div].headName} menyiapkan usulan tindakan baru dan menunggu persetujuan Anda.`;

    controlQueue.push({
      id: `act:${act.id}`,
      kind: 'agent_action',
      division: div,
      divisionBadge: `Tim ${DIVISIONS[div].label.replace(/^Agen\s+/i, '')}`,
      severity: 'high',
      title,
      description,
      sopReason: safeExplainSop(act),
      rawAction: act,
    });
  }

  for (const bon of pendingBons) {
    const empName = bon.profiles?.name || 'Karyawan';
    const amountLabel = fmtCompactRp(bon.amount);
    controlQueue.push({
      id: `bon:${bon.id}`,
      kind: 'bon_request',
      division: 'hr',
      divisionBadge: amountLabel,
      severity: 'medium',
      title: `Setujui pencairan kasbon ${empName} (${amountLabel}) dan potong otomatis di gaji berikutnya`,
      description: bon.reason
        ? `${empName} mengajukan kasbon sebesar ${amountLabel} untuk keperluan: "${bon.reason}".`
        : `${empName} mengajukan kasbon sebesar ${amountLabel} dan menunggu persetujuan Anda.`,
      bonId: bon.id,
    });
  }

  for (const rem of openReminders) {
    const cleanRemType = rem.reminder_type.replace(/_/g, ' ').trim();
    controlQueue.push({
      id: `rem:${rem.id}`,
      kind: 'finance_reminder',
      division: 'finance',
      divisionBadge: 'Divisi Keuangan',
      severity: rem.severity === 'critical' ? 'critical' : rem.severity === 'high' ? 'high' : 'medium',
      title: `Tindak lanjuti pengingat: ${rem.title}`,
      description: `Terdapat pengingat jadwal keuangan (${cleanRemType}) yang mendekati batas waktu atau perlu konfirmasi.`,
      reminderId: rem.id,
    });
  }

  for (const att of attentionItems.slice(0, 3)) {
    controlQueue.push({
      id: `risk:${att.projectId || att.title}`,
      kind: 'project_risk',
      division: 'project',
      divisionBadge: 'Perlu Perhatian',
      severity: att.severity,
      title: `Evaluasi jadwal & biaya pada proyek ${att.projectName || 'aktif'}`,
      description: `${att.title}: ${att.message}`,
      projectId: att.projectId,
    });
  }

  const sevRank: Record<ControlQueueItem['severity'], number> = {
    critical: 0,
    high: 1,
    medium: 2,
    info: 3,
  };
  controlQueue.sort((a, b) => sevRank[a.severity] - sevRank[b.severity]);

  // ── 1. LEVEL 1: 5 STAGE LIFECYCLE ──
  const evm = input.analysisSnapshot?.evm;
  const stages: OfficeStageSummary[] = [
    {
      id: 'planning',
      stepNumber: '01 · Planning',
      label: 'Planning',
      tag: planningProjects.length > 0 || activeEstimations.length > 0 ? 'Terencana' : 'Siaga',
      tagTone: 'green',
      primaryValue: totalBudget > 0 ? fmtCompactRp(totalBudget) : `${liveProjects.length} Proyek`,
      subText: `${activeProjects.length} aktif · ${activeEstimations.length} RAB · ${openTodos.length} tugas`,
      focusSection: 'projects',
    },
    {
      id: 'process',
      stepNumber: '02 · Proses',
      label: 'Proses',
      tag: input.governance.killSwitch
        ? 'Dijeda'
        : pendingDecisionsCount > 0
          ? `${pendingDecisionsCount} Izin`
          : 'Berjalan',
      tagTone: input.governance.killSwitch ? 'neutral' : pendingDecisionsCount > 0 ? 'amber' : 'green',
      primaryValue: input.governance.killSwitch
        ? '0 Aktif'
        : `${activeAgentsCount} Agen`,
      subText: `${draftActions.length} draf agen · ${pendingBons.length} kasbon · ${input.attendance.working} di site`,
      focusSection: 'agents',
    },
    {
      id: 'realization',
      stepNumber: '03 · Realisasi',
      label: 'Realisasi',
      tag: avgProgress >= avgTargetProgress ? 'Sesuai' : 'Kejar',
      tagTone: avgProgress >= avgTargetProgress ? 'green' : 'amber',
      primaryValue: `${avgProgress}% Fisik`,
      subText: `Biaya ${fmtCompactRp(totalSpent)} · Net ${fmtCompactSigned(netCash)}`,
      focusSection: 'projects',
    },
    {
      id: 'reporting',
      stepNumber: '04 · Laporan',
      label: 'Laporan',
      tag: '6 Bidang',
      tagTone: 'blue',
      primaryValue: '6 Modul Siap',
      subText: `${input.recentLogs.length} log lapangan · ${executedActions.length + input.proactiveAuditLogs.length} audit`,
      focusSection: 'reports',
    },
    {
      id: 'analysis',
      stepNumber: '05 · Analisa',
      label: 'Analisa',
      tag: attentionCount > 0 ? `${attentionCount} Risiko` : 'Sehat',
      tagTone: attentionCount > 0 ? 'amber' : 'green',
      primaryValue:
        evm && (evm.cpi > 0 || evm.spi > 0)
          ? `CPI ${evm.cpi.toFixed(2)} · SPI ${evm.spi.toFixed(2)}`
          : attentionCount > 0
            ? `${attentionCount} Perlu Aksi`
            : 'Semua Aman',
      subText: input.analysisSnapshot?.recommendations?.length
        ? `${input.analysisSnapshot.recommendations.length} temuan AI siap ditinjau`
        : 'Deteksi dini deviasi & margin',
      focusSection: 'control',
    },
  ];

  // Helper to resolve agent work status consistently when killSwitch is on or off
  const paused = input.governance.killSwitch;
  const resolveStatus = (
    pendingForDiv: number,
    attentionForDiv: number,
    hasLiveActivity: boolean,
  ): { status: AgentWorkStatus; label: string; tone: OfficeBadgeTone } => {
    if (paused) return { status: 'paused', label: 'Dijeda User', tone: 'neutral' };
    if (pendingForDiv > 0) return { status: 'needs_approval', label: `${pendingForDiv} Menunggu Izin`, tone: 'blue' };
    if (attentionForDiv > 0) return { status: 'attention', label: `${attentionForDiv} Perlu Atensi`, tone: 'amber' };
    if (hasLiveActivity) return { status: 'working', label: 'Aktif Memantau', tone: 'green' };
    return { status: 'standby', label: 'Siaga', tone: 'neutral' };
  };

  // Actions grouped by division
  const actionsByDiv = (div: DivisionId) =>
    effectiveActions.filter(a => (a.impact?.division || inferDivisionFromTool(a.tool_name)) === div);

  // ── 2. LEVEL 2 & 3: 6 DIVISION AGENTS ──
  const buildGmCard = (): DivisionAgentCardModel => {
    const divActions = effectiveActions;
    const st = resolveStatus(pendingDecisionsCount, attentionCount, liveProjects.length > 0);
    const totalTodoCount = openTodos.length + doneTodos.length;
    // Persentase nyata: tugas selesai dari total tugas, tanpa konstanta tambahan palsu (+25/+45)
    const orchestrationPct = paused
      ? 0
      : totalTodoCount > 0
        ? clampPct((doneTodos.length / totalTodoCount) * 100)
        : 0;

    return {
      division: 'manager',
      monogram: DIVISION_MONOGRAM.manager,
      name: DIVISIONS.manager.label,
      headName: DIVISIONS.manager.headName,
      role: DIVISIONS.manager.role,
      accentColor: DIVISION_ACCENT_HEX.manager,
      status: st.status,
      statusLabel: st.label,
      statusTone: st.tone,
      behaviors: ['otonom', 'proaktif'],
      tags: [AUTONOMY_LEVEL_META[input.governance.autonomy].short, latestReport ? `Briefing ${latestReport.report_date}` : 'Orkestrasi Pagi'],
      frontAnalysis: {
        badge: attentionCount > 0 ? `${attentionCount} Prioritas` : 'Operasional Stabil',
        tone: attentionCount > 0 ? 'warn' : 'ai',
        headline: `${getAgentBriefingLead()} ringkasan lintas 5 divisi`,
        summary: latestReport?.body
          ? latestReport.body
          : attentionCount > 0
            ? `${liveProjects.length} proyek dipantau; ${attentionCount} proyek perlu atensi dan ${pendingDecisionsCount} keputusan menunggu otorisasi Anda.`
            : `Seluruh ${liveProjects.length} proyek berada di jalur target dengan arus kas bersih ${fmtCompactSigned(netCash)}.`,
      },
      frontProcess: {
        label: 'Orkestrasi 5 Divisi & Sinkronisasi SOP',
        progressPct: orchestrationPct,
        leftMeta: `${input.agentRuns.length || 1} siklus pantau · ${executedActions.length} aksi selesai`,
        rightMeta: pendingDecisionsCount > 0 ? `${pendingDecisionsCount} antre izin` : 'Antrean bersih',
        pendingCount: pendingDecisionsCount,
      },
      processReport: {
        kpis: [
          { label: 'Agen Berjalan', value: `${activeAgentsCount} / 6`, sub: `Otonomi ${input.governance.autonomy}`, tone: paused ? 'amber' : 'green' },
          { label: 'Run Hari Ini', value: `${input.governance.runsToday} / ${input.governance.dailyRunLimit}`, sub: `${input.governance.tokensToday.toLocaleString('id-ID')} token terpakai` },
          { label: 'Keputusan Antre', value: String(pendingDecisionsCount), sub: 'Siap diputuskan Owner/Manager', tone: pendingDecisionsCount > 0 ? 'amber' : 'green' },
        ],
        timeline: [
          {
            id: 'gm-step-1',
            title: 'Kumpulkan Snapshot Lintas Modul (Proyek, Kas, RAB, HR, Master)',
            detail: `Mengindeks ${liveProjects.length} proyek, ${activeEstimations.length} estimasi, ${input.attendance.total} personel, dan ${pricelistItems.length} item harga master.`,
            timestampLabel: 'Otomatis',
            status: 'done',
          },
          ...divActions.slice(0, 3).map(act => ({
            id: `gm-act-${act.id}`,
            title: act.impact?.text || act.tool_name,
            detail: `Divisi: ${DIVISIONS[act.impact?.division || inferDivisionFromTool(act.tool_name)].headName} · Status: ${act.status}`,
            timestampLabel: fmtShortTime(act.created_at),
            status: (act.status === 'draft' ? 'waiting' : 'done') as 'waiting' | 'done',
            sopReason: safeExplainSop(act),
            actionDraftId: act.status === 'draft' ? act.id : undefined,
            rawAction: act.status === 'draft' ? act : undefined,
          })),
        ],
        planVsActual: stages.map(s => ({
          label: s.label,
          planText: s.stepNumber,
          actualText: s.primaryValue,
          secondaryText: s.subText,
          statusLabel: s.tag,
          tone: s.tagTone,
        })),
        insights: [
          latestReport?.body ||
            `GM AI terus mengorelasikan progres lapangan Pak Raka dengan realisasi kas Bu Sinta untuk mendeteksi kebocoran margin lebih awal.`,
          pendingDecisionsCount > 0
            ? `Ada ${pendingDecisionsCount} keputusan lintas divisi di Pusat Kendali Aktif yang dapat langsung Anda setujui atau tolak.`
            : `Tidak ada kemacetan izin; seluruh draf proaktif sudah ditinjau.`,
        ],
        quickPrompts: [
          'Briefing kondisi semua proyek hari ini & prioritas kerja kita',
          'Proyek mana yang paling berisiko rugi bulan ini?',
          'Buat ringkasan eksekutif untuk laporan pemilik proyek',
        ],
        moduleTab: 'home',
        moduleLabel: 'Dashboard Utama',
      },
    };
  };

  const buildProjectCard = (): DivisionAgentCardModel => {
    const divActs = actionsByDiv('project');
    const draftDiv = divActs.filter(a => a.status === 'draft');
    const st = resolveStatus(draftDiv.length, attentionCount, activeProjects.length > 0);
    const deviasi = avgProgress - avgTargetProgress;

    return {
      division: 'project',
      monogram: DIVISION_MONOGRAM.project,
      name: `Pak Raka · ${DIVISIONS.project.label}`,
      headName: DIVISIONS.project.headName,
      role: DIVISIONS.project.role,
      accentColor: DIVISION_ACCENT_HEX.project,
      status: st.status,
      statusLabel: st.label,
      statusTone: st.tone,
      behaviors: ['progresif', 'proaktif'],
      tags: ['Pantau RAP', 'Gantt & EVM'],
      frontAnalysis: {
        badge: attentionCount > 0 ? `Deviasi ${deviasi >= 0 ? `+${deviasi}` : deviasi}%` : `Fisik ${avgProgress}%`,
        tone: attentionCount > 0 ? 'warn' : 'neutral',
        headline: attentionCount > 0 ? `${attentionCount} proyek perlu perhatian` : 'Progres lapangan sesuai target',
        summary: riskyProjects[0]
          ? `${riskyProjects[0].name} progres ${Math.round(riskyProjects[0].progress_percentage)}% (target ${Math.round(riskyProjects[0].planned_progress)}%), serapan RAP ${riskyProjects[0].total_budget_planned > 0 ? Math.round((riskyProjects[0].spent_amount / riskyProjects[0].total_budget_planned) * 100) : 0}%.`
          : liveProjects.length > 0
            ? `${activeProjects.length} proyek aktif bergerak rata-rata ${avgProgress}% fisik vs target rencana ${avgTargetProgress}%.`
            : 'Belum ada proyek aktif. Pak Raka siap memantau begitu proyek dibuat.',
      },
      frontProcess: {
        label: `Pantau ${liveProjects.length} Proyek & Realisasi RAP`,
        progressPct: avgProgress,
        leftMeta: `Serapan RAP ${rapPct}% (${fmtCompactRp(totalSpent)})`,
        rightMeta: draftDiv.length > 0 ? `${draftDiv.length} draf izin` : `${input.recentLogs.length} log lapangan`,
        pendingCount: draftDiv.length,
      },
      processReport: {
        kpis: [
          { label: 'Rata-rata Fisik', value: `${avgProgress}%`, sub: `Target rencana ${avgTargetProgress}%`, tone: deviasi < 0 ? 'amber' : 'green' },
          { label: 'Serapan RAP', value: `${rapPct}%`, sub: `${fmtCompactRp(totalSpent)} / ${fmtCompactRp(totalBudget)}`, tone: rapPct > 90 ? 'red' : 'default' },
          { label: 'Proyek Berisiko', value: String(attentionCount), sub: `${activeProjects.length} proyek aktif`, tone: attentionCount > 0 ? 'amber' : 'green' },
        ],
        timeline: [
          {
            id: 'proj-step-1',
            title: 'Evaluasi Progres Fisik vs Kurva Rencana Proyek',
            detail: `Membandingkan progres aktual rata-rata (${avgProgress}%) terhadap jadwal target (${avgTargetProgress}%) di ${liveProjects.length} proyek.`,
            timestampLabel: 'Otomatis',
            status: 'done',
          },
          ...draftDiv.map(act => ({
            id: `proj-act-${act.id}`,
            title: act.impact?.text || act.tool_name,
            detail: 'Draf aksi divisi proyek menunggu konfirmasi Manager/Owner.',
            timestampLabel: fmtShortTime(act.created_at),
            status: 'waiting' as const,
            sopReason: safeExplainSop(act),
            actionDraftId: act.id,
            rawAction: act,
          })),
          ...attentionItems.slice(0, 2).map((att, idx) => ({
            id: `proj-att-${idx}`,
            title: `${att.title}: ${att.projectName || ''}`,
            detail: att.message,
            timestampLabel: 'Deteksi Dini',
            status: 'alert' as const,
            projectId: att.projectId,
          })),
        ],
        planVsActual: liveProjects.slice(0, 6).map(p => {
          const pBudgetPct = p.total_budget_planned > 0 ? Math.round((p.spent_amount / p.total_budget_planned) * 100) : 0;
          const isBad = p.health_status === 'behind' || p.health_status === 'at_risk';
          return {
            label: p.name,
            planText: `Target ${Math.round(p.planned_progress)}%`,
            actualText: `Fisik ${Math.round(p.progress_percentage)}%`,
            secondaryText: `RAP ${pBudgetPct}%`,
            statusLabel: p.health_status === 'behind' ? 'Terlambat' : p.health_status === 'at_risk' ? 'Berisiko' : 'On Track',
            tone: p.health_status === 'behind' ? 'red' : isBad ? 'amber' : 'green',
            projectId: p.id,
          };
        }),
        insights:
          input.analysisSnapshot?.recommendations?.slice(0, 3).map(r => `${r.title}: ${r.message}`) ||
          (attentionItems.length > 0
            ? attentionItems.slice(0, 3).map(a => `${a.title} — ${a.message}`)
            : ['Seluruh item pekerjaan berjalan sesuai jadwal & batas anggaran RAP.']),
        quickPrompts: [
          'Pak Raka, proyek mana yang progres lapangannya paling tertinggal?',
          'Cek perbandingan serapan RAP vs progres fisik semua proyek aktif',
          'Jadwalkan pengecekan mandor untuk item pekerjaan kritis minggu ini',
        ],
        moduleTab: 'projects',
        moduleLabel: 'Buka Modul Proyek',
      },
    };
  };

  const buildFinanceCard = (): DivisionAgentCardModel => {
    const divActs = actionsByDiv('finance');
    const draftDiv = divActs.filter(a => a.status === 'draft');
    const pendingFin = draftDiv.length + openReminders.length;
    const st = resolveStatus(pendingFin, netCash < 0 ? 1 : 0, totalInflow > 0 || totalOutflow > 0);
    const finTotalMove = totalInflow + totalOutflow;
    const finProgress = finTotalMove > 0 ? clampPct((totalInflow / finTotalMove) * 100) : 0;

    return {
      division: 'finance',
      monogram: DIVISION_MONOGRAM.finance,
      name: `Bu Sinta · ${DIVISIONS.finance.label}`,
      headName: DIVISIONS.finance.headName,
      role: DIVISIONS.finance.role,
      accentColor: DIVISION_ACCENT_HEX.finance,
      status: st.status,
      statusLabel: st.label,
      statusTone: st.tone,
      behaviors: ['otonom', 'proaktif'],
      tags: ['Arus Kas 30H', 'Penagihan Termin'],
      frontAnalysis: {
        badge: `Net ${fmtCompactSigned(netCash)}`,
        tone: netCash < 0 ? 'warn' : 'neutral',
        headline: openReminders.length > 0 ? `${openReminders.length} tagihan/pengingat proaktif` : 'Posisi likuiditas terpantau',
        summary:
          openReminders[0]?.title ||
          `Dana masuk ${fmtCompactRp(totalInflow)} vs keluar ${fmtCompactRp(totalOutflow)}. ${draftDiv.length > 0 ? `${draftDiv.length} draf aksi keuangan siap ditinjau.` : 'Rekonsiliasi kas & buku proyek sinkron.'}`,
      },
      frontProcess: {
        label: 'Rekonsiliasi Kas & Penagihan Proaktif',
        progressPct: finProgress,
        leftMeta: `${input.cashflow30d.length} hari data kas tercatat`,
        rightMeta: pendingFin > 0 ? `${pendingFin} draf & pengingat` : 'Kas seimbang',
        pendingCount: pendingFin,
      },
      processReport: {
        kpis: [
          { label: 'Dana Masuk', value: fmtCompactRp(totalInflow), sub: 'Termin & pemasukan tercatat', tone: 'green' },
          { label: 'Realisasi Keluar', value: fmtCompactRp(totalOutflow), sub: 'Belanja material, upah & opex', tone: 'red' },
          { label: 'Kas Bersih', value: fmtCompactSigned(netCash), sub: 'Saldo arus kas bersih periode', tone: netCash >= 0 ? 'blue' : 'red' },
        ],
        timeline: [
          {
            id: 'fin-step-1',
            title: 'Agregasi Arus Kas 30 Hari & Saldo Proyek',
            detail: `Menghitung pemasukan (${fmtCompactRp(totalInflow)}) dan pengeluaran (${fmtCompactRp(totalOutflow)}) lintas proyek.`,
            timestampLabel: 'Otomatis',
            status: 'done',
          },
          ...draftDiv.map(act => ({
            id: `fin-act-${act.id}`,
            title: act.impact?.text || act.tool_name,
            detail: 'Draf aksi keuangan disiapkan agen.',
            timestampLabel: fmtShortTime(act.created_at),
            status: 'waiting' as const,
            sopReason: safeExplainSop(act),
            actionDraftId: act.id,
            rawAction: act,
          })),
          ...openReminders.slice(0, 3).map(rem => ({
            id: `fin-rem-${rem.id}`,
            title: rem.title,
            detail: `Pengingat proaktif (${rem.reminder_type}) · tingkat ${rem.severity}.`,
            timestampLabel: fmtShortTime(rem.created_at),
            status: 'waiting' as const,
            reminderId: rem.id,
          })),
        ],
        planVsActual: liveProjects.slice(0, 5).map(p => {
          const pNet = (p.total_received || 0) - (p.spent_amount || 0);
          return {
            label: p.name,
            planText: `Kontrak ${fmtCompactRp(p.contract_value ?? p.total_budget_planned)}`,
            actualText: `Masuk ${fmtCompactRp(p.total_received)}`,
            secondaryText: `Keluar ${fmtCompactRp(p.spent_amount)}`,
            statusLabel: fmtCompactSigned(pNet),
            tone: pNet >= 0 ? 'green' : 'red',
            projectId: p.id,
          };
        }),
        insights: [
          netCash >= 0
            ? `Arus kas bersih positif (${fmtCompactSigned(netCash)}) menjaga operasional proyek tetap likuid.`
            : `Defisit kas bersih (${fmtCompactSigned(netCash)}): prioritaskan penagihan termin klien & tahan belanja non-mendesak.`,
          openReminders.length > 0
            ? `Bu Sinta mendeteksi ${openReminders.length} pengingat penagihan yang perlu ditinjau.`
            : 'Belum ada tagihan jatuh tempo yang tertunda tanpa tindak lanjut.',
        ],
        quickPrompts: [
          'Bu Sinta, bagaimana posisi arus kas tiap proyek & termin yang belum cair?',
          'Siapkan daftar prioritas penagihan piutang minggu ini',
          'Cek proyek mana yang pengeluaran aktualnya paling tinggi',
        ],
        moduleTab: 'finance',
        moduleLabel: 'Buka Keuangan Bisnis',
      },
    };
  };

  const buildEstimatorCard = (): DivisionAgentCardModel => {
    const divActs = actionsByDiv('estimator');
    const draftDiv = divActs.filter(a => a.status === 'draft');
    const convertedCount = activeEstimations.filter(e => Boolean(e.project_id) || e.status === 'converted').length;
    const st = resolveStatus(draftDiv.length, 0, activeEstimations.length > 0);
    const estPct = activeEstimations.length > 0 ? clampPct((convertedCount / activeEstimations.length) * 100) : 0;

    return {
      division: 'estimator',
      monogram: DIVISION_MONOGRAM.estimator,
      name: `Pak Dimas · ${DIVISIONS.estimator.label}`,
      headName: DIVISIONS.estimator.headName,
      role: DIVISIONS.estimator.role,
      accentColor: DIVISION_ACCENT_HEX.estimator,
      status: st.status,
      statusLabel: st.label,
      statusTone: st.tone,
      behaviors: ['progresif'],
      tags: ['Kalkulasi RAB', 'AHSP & Margin'],
      frontAnalysis: {
        badge: activeEstimations.length > 0 ? `Margin ${avgMarginPct}%` : 'Pipeline Siap',
        tone: 'ai',
        headline: `${activeEstimations.length} dokumen estimasi RAB`,
        summary:
          activeEstimations.length > 0
            ? `Total nilai penawaran ${fmtCompactRp(estPipelineValue)} dengan rata-rata margin ${avgMarginPct}%. ${convertedCount} RAB sudah dikonversi ke proyek aktif.`
            : 'Siap membantu penyusunan RAB, simulasi margin profit, dan konversi penawaran menjadi proyek.',
      },
      frontProcess: {
        label: 'Validasi AHSP, Margin & Pipeline RAB',
        progressPct: estPct,
        leftMeta: `${convertedCount} dikonversi · ${Math.max(0, activeEstimations.length - convertedCount)} penawaran`,
        rightMeta: `${fmtCompactRp(estPipelineValue)}`,
        pendingCount: draftDiv.length,
      },
      processReport: {
        kpis: [
          { label: 'Total Penawaran', value: fmtCompactRp(estPipelineValue), sub: `${activeEstimations.length} estimasi aktif`, tone: 'blue' },
          { label: 'Rata-rata Margin', value: `${avgMarginPct}%`, sub: 'Margin jual vs HPP', tone: avgMarginPct >= 15 ? 'green' : 'amber' },
          { label: 'Konversi Proyek', value: `${convertedCount} RAB`, sub: 'Sudah terhubung ke RAP', tone: 'green' },
        ],
        timeline: [
          {
            id: 'est-step-1',
            title: 'Audit Kelengkapan HPP, Overhead & Pajak Penawaran',
            detail: `Memverifikasi ${activeEstimations.length} estimasi RAB dengan engine kalkulasi deterministik.`,
            timestampLabel: 'Otomatis',
            status: 'done',
          },
          ...draftDiv.map(act => ({
            id: `est-act-${act.id}`,
            title: act.impact?.text || act.tool_name,
            detail: 'Draf estimasi/konversi menunggu persetujuan.',
            timestampLabel: fmtShortTime(act.created_at),
            status: 'waiting' as const,
            sopReason: safeExplainSop(act),
            actionDraftId: act.id,
            rawAction: act,
          })),
        ],
        planVsActual: activeEstimations.slice(0, 5).map(e => ({
          label: `${e.code} · ${e.title}`,
          planText: `HPP ${fmtCompactRp(e.subtotal_hpp)}`,
          actualText: `Jual ${fmtCompactRp(e.total_selling_price)}`,
          secondaryText: `Margin ${Number(e.margin_pct || 0).toFixed(1)}%`,
          statusLabel: e.project_id ? 'Dikonversi' : e.status,
          tone: e.project_id ? 'green' : 'violet',
        })),
        insights: [
          activeEstimations.length > 0
            ? `Pipeline penawaran mencapai ${fmtCompactRp(estPipelineValue)} dengan rata-rata margin ${avgMarginPct}%.`
            : 'Buat estimasi baru di Estimator atau perintah GM untuk langsung menghitung HPP & margin.',
          'Gunakan simulasi kenaikan harga material bersama Pak Dimas untuk menjaga margin minimal 15–20%.',
        ],
        quickPrompts: [
          'Pak Dimas, simulasi kalau harga material naik 10% dampaknya ke margin kita?',
          'Daftar estimasi RAB mana yang paling siap dikonversi ke proyek?',
          'Buatkan draf estimasi RAB baru untuk rumah tipe 60',
        ],
        moduleTab: 'estimator',
        moduleLabel: 'Buka Estimator & RAB',
      },
    };
  };

  const buildHrCard = (): DivisionAgentCardModel => {
    const divActs = actionsByDiv('hr');
    const draftDiv = divActs.filter(a => a.status === 'draft');
    const pendingHr = draftDiv.length + pendingBons.length;
    const attPct = input.attendance.total > 0 ? Math.round((input.attendance.present / input.attendance.total) * 100) : 0;
    const st = resolveStatus(pendingHr, 0, input.attendance.total > 0 || openTodos.length > 0);

    return {
      division: 'hr',
      monogram: DIVISION_MONOGRAM.hr,
      name: `Bu Nadia · ${DIVISIONS.hr.label}`,
      headName: DIVISIONS.hr.headName,
      role: DIVISIONS.hr.role,
      accentColor: DIVISION_ACCENT_HEX.hr,
      status: st.status,
      statusLabel: st.label,
      statusTone: st.tone,
      behaviors: ['proaktif'],
      tags: [`Hadir ${input.attendance.present}/${input.attendance.total}`, `${openTodos.length} Tugas`],
      frontAnalysis: {
        badge: input.attendance.total > 0 ? `Hadir ${attPct}%` : 'Rekap Harian',
        tone: pendingBons.length > 0 ? 'warn' : 'neutral',
        headline: pendingBons.length > 0 ? `${pendingBons.length} pengajuan kasbon menunggu` : 'Absensi & tugas tim terpantau',
        summary:
          input.attendance.total > 0
            ? `${input.attendance.present} dari ${input.attendance.total} personel hadir hari ini (${input.attendance.working} sedang di lapangan). ${pendingBons.length > 0 ? `${pendingBons.length} kasbon perlu keputusan.` : `${openTodos.length} tugas tim aktif.`}`
            : `Memantau ${openTodos.length} tugas tim aktif dan ${pendingBons.length} pengajuan kasbon karyawan.`,
      },
      frontProcess: {
        label: 'Rekap Kehadiran, Kasbon & Tugas Tim',
        progressPct: input.attendance.total > 0 && input.attendance.present > 0 ? attPct : 0,
        leftMeta: `${doneTodos.length} selesai · ${openTodos.length} tugas berjalan`,
        rightMeta: pendingBons.length > 0 ? `${pendingBons.length} kasbon antre` : 'Kasbon bersih',
        pendingCount: pendingHr,
      },
      processReport: {
        kpis: [
          { label: 'Kehadiran Hari Ini', value: `${input.attendance.present} / ${input.attendance.total}`, sub: `${input.attendance.working} sedang bertugas`, tone: attPct >= 80 ? 'green' : 'amber' },
          { label: 'Kasbon Menunggu', value: String(pendingBons.length), sub: fmtCompactRp(pendingBons.reduce((s, b) => s + (b.amount || 0), 0)), tone: pendingBons.length > 0 ? 'amber' : 'green' },
          { label: 'Tugas Tim Aktif', value: String(openTodos.length), sub: `${doneTodos.length} tugas selesai`, tone: 'default' },
        ],
        timeline: [
          {
            id: 'hr-step-1',
            title: 'Pantau Check-In & Produktivitas Tim Harian',
            detail: `${input.attendance.present} personel tercatat hadir hari ini; ${input.attendance.absent} belum check-in.`,
            timestampLabel: 'Otomatis',
            status: 'done',
          },
          ...pendingBons.slice(0, 3).map(bon => ({
            id: `hr-bon-${bon.id}`,
            title: `Persetujuan Kasbon — ${bon.profiles?.name || 'Karyawan'} (${fmtCompactRp(bon.amount)})`,
            detail: bon.reason || 'Menunggu keputusan untuk dimasukkan ke potongan payroll.',
            timestampLabel: fmtShortTime(bon.created_at),
            status: 'waiting' as const,
            bonId: bon.id,
          })),
        ],
        planVsActual: openTodos.slice(0, 5).map(t => ({
          label: t.title,
          planText: t.due_date ? `Tenggat ${t.due_date}` : 'Tanpa tenggat',
          actualText: t.assignee_name || 'Belum ditugaskan',
          secondaryText: `Prioritas ${t.priority}`,
          statusLabel: t.status === 'in_progress' ? 'Dikerjakan' : 'Menunggu',
          tone: t.priority === 'urgent' || t.priority === 'high' ? 'amber' : 'neutral',
        })),
        insights: [
          pendingBons.length > 0
            ? `Setujui atau tolak ${pendingBons.length} pengajuan kasbon di Pusat Kendali Aktif agar perhitungan payroll mingguan tetap akurat.`
            : 'Seluruh pengajuan kasbon sudah diputuskan dan siap disinkronkan ke payroll.',
          `Tingkat kehadiran hari ini ${attPct}% (${input.attendance.present} dari ${input.attendance.total} anggota).`,
        ],
        quickPrompts: [
          'Bu Nadia, cek siapa yang belum absen hari ini dan daftar kasbon menunggu',
          'Buatkan ringkasan persiapan payroll periode berjalan',
          'Bagikan tugas pengecekan lapangan ke tim yang aktif hari ini',
        ],
        moduleTab: 'hr',
        moduleLabel: 'Buka HR & Karyawan',
      },
    };
  };

  const buildPurchasingCard = (): DivisionAgentCardModel => {
    const divActs = actionsByDiv('purchasing');
    const draftDiv = divActs.filter(a => a.status === 'draft');
    const st = resolveStatus(draftDiv.length, 0, pricelistItems.length > 0);
    const catalogReadiness = pricelistItems.length > 0 ? 100 : 0;

    return {
      division: 'purchasing',
      monogram: DIVISION_MONOGRAM.purchasing,
      name: `Pak Hendra · ${DIVISIONS.purchasing.label}`,
      headName: DIVISIONS.purchasing.headName,
      role: DIVISIONS.purchasing.role,
      accentColor: DIVISION_ACCENT_HEX.purchasing,
      status: st.status,
      statusLabel: st.label,
      statusTone: st.tone,
      behaviors: ['otonom'],
      tags: [`${pricelistItems.length} Item Master`, 'Audit Pricelist'],
      frontAnalysis: {
        badge: `${pricelistItems.length} Item Aktif`,
        tone: 'neutral',
        headline: pricelistItems.length > 0 ? 'Katalog harga & material terkendali' : 'Database harga siap diisi',
        summary:
          pricelistItems.length > 0
            ? `${pricelistItems.length} item harga master aktif menjadi referensi HPP Estimator & kontrol belanja proyek agar harga beli tetap kompetitif.`
            : 'Belum ada item di Database Master Harga. Tambahkan atau impor daftar material/upah untuk mengaktifkan audit harga.',
      },
      frontProcess: {
        label: 'Sinkronisasi Master Harga & Belanja Proyek',
        progressPct: catalogReadiness,
        leftMeta: `${pricelistItems.length} material/jasa terdaftar`,
        rightMeta: draftDiv.length > 0 ? `${draftDiv.length} usulan update` : 'Referensi AHSP sinkron',
        pendingCount: draftDiv.length,
      },
      processReport: {
        kpis: [
          { label: 'Item Master Aktif', value: String(pricelistItems.length), sub: 'Material, jasa & upah standar', tone: 'green' },
          { label: 'Margin Default', value: pricelistItems.length ? `${Math.round(pricelistItems.reduce((s, i) => s + (i.default_margin_pct || 0), 0) / pricelistItems.length)}%` : '0%', sub: 'Rata-rata margin katalog' },
          { label: 'Usulan Update', value: String(draftDiv.length), sub: 'Perubahan harga menunggu izin', tone: draftDiv.length > 0 ? 'amber' : 'default' },
        ],
        timeline: [
          {
            id: 'pur-step-1',
            title: 'Validasi Harga Dasar vs Harga Jual Master Pricelist',
            detail: `Memeriksa ${pricelistItems.length} item aktif pada Database Master Harga.`,
            timestampLabel: 'Otomatis',
            status: 'done',
          },
          ...draftDiv.map(act => ({
            id: `pur-act-${act.id}`,
            title: act.impact?.text || act.tool_name,
            detail: 'Usulan pembaruan master harga menunggu otorisasi.',
            timestampLabel: fmtShortTime(act.created_at),
            status: 'waiting' as const,
            sopReason: safeExplainSop(act),
            actionDraftId: act.id,
            rawAction: act,
          })),
        ],
        planVsActual: pricelistItems.slice(0, 6).map(item => ({
          label: item.name,
          planText: `HPP ${fmtCompactRp(item.base_cost)}/${item.unit}`,
          actualText: `Jual ${fmtCompactRp(item.selling_price)}`,
          secondaryText: `Margin ${item.default_margin_pct}%`,
          statusLabel: item.category || 'umum',
          tone: 'green',
        })),
        insights: [
          pricelistItems.length > 0
            ? `Database Master (${pricelistItems.length} item) menjaga konsistensi harga antara tim Estimator dan belanja lapangan.`
            : 'Unggah CSV/templat harga material agar Pak Hendra bisa membandingkan harga beli proyek terhadap standar pasar.',
        ],
        quickPrompts: [
          'Pak Hendra, cek item harga material & upah di database master kita',
          'Update harga material utama di pricelist berdasarkan belanja terbaru',
        ],
        moduleTab: 'database',
        moduleLabel: 'Buka Database Master',
      },
    };
  };

  const divisions: DivisionAgentCardModel[] = [
    buildGmCard(),
    buildProjectCard(),
    buildFinanceCard(),
    buildEstimatorCard(),
    buildHrCard(),
    buildPurchasingCard(),
  ];

  // ── 3. LEVEL 2 -> 3: 6 APP-WIDE REPORTS ──
  const hasRealExecData =
    liveProjects.length > 0 ||
    input.financeTotals.totalInflow > 0 ||
    input.financeTotals.totalOutflow > 0;
  const execScore: number | null = hasRealExecData
    ? Math.max(
        40,
        Math.min(100, Math.round(70 + (avgProgress - avgTargetProgress) * 0.5 - attentionCount * 6 + (netCash >= 0 ? 10 : -5))),
      )
    : null;

  const appReports: AppWideReportModel[] = [
    {
      id: 'executive_gm',
      category: 'Eksekutif GM',
      title: 'Laporan Harian Kantor Utama',
      authorLabel: 'Disusun GM AI',
      kpiValue: execScore !== null ? `Skor ${execScore} / 100` : 'Belum ada data',
      kpiTone: attentionCount > 0 ? 'amber' : 'green',
      subMeta: `${liveProjects.length} proyek · ${attentionCount} atensi`,
      periodLabel: 'Hari ini · Real-time',
      summaryKpis: [
        {
          label: 'Skor Kantor',
          value: execScore !== null ? `${execScore}/100` : 'Belum ada data',
          tone: execScore === null ? 'default' : execScore >= 75 ? 'green' : 'amber',
        },
        { label: 'Proyek Aktif', value: `${activeProjects.length}/${liveProjects.length}` },
        { label: 'Keputusan Antre', value: String(pendingDecisionsCount), tone: pendingDecisionsCount > 0 ? 'amber' : 'green' },
        { label: 'Net Kas 30H', value: fmtCompactSigned(netCash), tone: netCash >= 0 ? 'blue' : 'red' },
      ],
      tableHeaders: ['Divisi AI', 'Status', 'Fokus Temuan', 'Proses (%)'],
      tableRows: divisions.map(d => [d.headName, d.statusLabel, d.frontAnalysis.badge, `${d.frontProcess.progressPct}%`]),
      aiConclusion:
        latestReport?.body ||
        `Kantor utama memantau ${liveProjects.length} proyek dengan progres fisik rata-rata ${avgProgress}% dan kas bersih ${fmtCompactSigned(netCash)}. ${pendingDecisionsCount > 0 ? `Ada ${pendingDecisionsCount} keputusan yang menunggu konfirmasi Anda.` : 'Seluruh operasional terkendali.'}`,
      shareText: `*LAPORAN HARIAN KANTOR UTAMA — ${input.orgName || 'Froyek'}*\n• Proyek: ${activeProjects.length}/${liveProjects.length} aktif (rata-rata ${avgProgress}%)\n• Arus Kas Net: ${fmtCompactSigned(netCash)}\n• Perlu Atensi: ${attentionCount} proyek\n• Antrean Izin Agen: ${pendingDecisionsCount}`,
      moduleTab: 'home',
      moduleLabel: 'Tetap di Dashboard',
    },
    {
      id: 'project_evm',
      category: 'Proyek & EVM',
      title: 'Progres Fisik vs Realisasi RAP',
      authorLabel: 'Disusun Pak Raka AI',
      kpiValue: `${avgProgress}% Fisik`,
      kpiTone: attentionCount > 0 ? 'amber' : 'green',
      subMeta: `RAP ${fmtCompactRp(totalSpent)} / ${fmtCompactRp(totalBudget)}`,
      periodLabel: `${liveProjects.length} proyek terpantau`,
      summaryKpis: [
        { label: 'Progres Fisik', value: `${avgProgress}%`, tone: avgProgress >= avgTargetProgress ? 'green' : 'amber' },
        { label: 'Target Rencana', value: `${avgTargetProgress}%` },
        { label: 'Total RAP', value: fmtCompactRp(totalBudget) },
        { label: 'Realisasi RAP', value: `${rapPct}%`, tone: rapPct > 90 ? 'red' : 'default' },
      ],
      tableHeaders: ['Proyek', 'Rencana', 'Fisik', 'Serapan RAP', 'Kondisi'],
      tableRows: liveProjects.length
        ? liveProjects.slice(0, 8).map(p => {
            const bPct = p.total_budget_planned > 0 ? Math.round((p.spent_amount / p.total_budget_planned) * 100) : 0;
            return [
              p.name,
              `${Math.round(p.planned_progress)}%`,
              `${Math.round(p.progress_percentage)}%`,
              `${bPct}% (${fmtCompactRp(p.spent_amount)})`,
              p.health_status,
            ];
          })
        : [['Belum ada proyek', '-', '-', '-', '-']],
      aiConclusion:
        attentionItems[0]?.message ||
        `Rata-rata progres fisik berada di ${avgProgress}% dengan total serapan RAP ${rapPct}%.`,
      shareText: `*LAPORAN PROYEK & RAP — ${input.orgName || 'Froyek'}*\n• Rata-rata Fisik: ${avgProgress}% (Target ${avgTargetProgress}%)\n• Serapan RAP: ${fmtCompactRp(totalSpent)} dari ${fmtCompactRp(totalBudget)} (${rapPct}%)\n• Proyek Berisiko: ${attentionCount}`,
      moduleTab: 'projects',
      moduleLabel: 'Buka Modul Proyek',
    },
    {
      id: 'finance_cashflow',
      category: 'Keuangan Bisnis',
      title: 'Arus Kas, Termin & Profitabilitas',
      authorLabel: 'Disusun Bu Sinta AI',
      kpiValue: fmtCompactSigned(netCash),
      kpiTone: 'blue',
      subMeta: `Masuk ${fmtCompactRp(totalInflow)} · Keluar ${fmtCompactRp(totalOutflow)}`,
      periodLabel: 'Periode 30 hari & proyek aktif',
      summaryKpis: [
        { label: 'Total Masuk', value: fmtCompactRp(totalInflow), tone: 'green' },
        { label: 'Realisasi Keluar', value: fmtCompactRp(totalOutflow), tone: 'red' },
        { label: 'Surplus Kas Bersih', value: fmtCompactSigned(netCash), tone: netCash >= 0 ? 'blue' : 'red' },
        { label: 'Pengingat Aktif', value: String(openReminders.length), tone: openReminders.length > 0 ? 'amber' : 'green' },
      ],
      tableHeaders: ['Proyek', 'Dana Masuk', 'Realisasi Biaya', 'Saldo Bersih'],
      tableRows: liveProjects.length
        ? liveProjects.slice(0, 8).map(p => [
            p.name,
            fmtCompactRp(p.total_received),
            fmtCompactRp(p.spent_amount),
            fmtCompactSigned((p.total_received || 0) - (p.spent_amount || 0)),
          ])
        : [['Belum ada mutasi proyek', fmtCompactRp(0), fmtCompactRp(0), fmtCompactRp(0)]],
      aiConclusion:
        netCash >= 0
          ? `Arus kas dalam kondisi surplus ${fmtCompactSigned(netCash)}. Pantau ${openReminders.length} pengingat tagihan agar likuiditas tetap terjaga.`
          : `Arus kas bersih defisit ${fmtCompactSigned(netCash)}. Percepat pencairan termin proyek & tinjau pos biaya terbesar.`,
      shareText: `*LAPORAN ARUS KAS — ${input.orgName || 'Froyek'}*\n• Dana Masuk: ${fmtCompactRp(totalInflow)}\n• Realisasi Keluar: ${fmtCompactRp(totalOutflow)}\n• Net Kas: ${fmtCompactSigned(netCash)}`,
      moduleTab: 'finance',
      moduleLabel: 'Buka Keuangan Bisnis',
    },
    {
      id: 'estimator_pipeline',
      category: 'Estimator & RAB',
      title: 'Pipeline Penawaran & Margin',
      authorLabel: 'Disusun Pak Dimas AI',
      kpiValue: fmtCompactRp(estPipelineValue),
      kpiTone: 'violet',
      subMeta: `${activeEstimations.length} RAB · Avg margin ${avgMarginPct}%`,
      periodLabel: 'Semua penawaran aktif',
      summaryKpis: [
        { label: 'Total Nilai Jual', value: fmtCompactRp(estPipelineValue), tone: 'blue' },
        { label: 'Jumlah Estimasi', value: String(activeEstimations.length) },
        { label: 'Rata-rata Margin', value: `${avgMarginPct}%`, tone: avgMarginPct >= 15 ? 'green' : 'amber' },
        { label: 'Dikonversi Proyek', value: String(activeEstimations.filter(e => Boolean(e.project_id)).length), tone: 'green' },
      ],
      tableHeaders: ['Kode & Judul RAB', 'Klien', 'HPP', 'Nilai Jual', 'Margin'],
      tableRows: activeEstimations.length
        ? activeEstimations.slice(0, 8).map(e => [
            `${e.code} · ${e.title}`,
            e.customer_name || '-',
            fmtCompactRp(e.subtotal_hpp),
            fmtCompactRp(e.total_selling_price),
            `${Number(e.margin_pct || 0).toFixed(1)}%`,
          ])
        : [['Belum ada dokumen estimasi', '-', '-', '-', '-']],
      aiConclusion:
        activeEstimations.length > 0
          ? `Total pipeline penawaran ${fmtCompactRp(estPipelineValue)} dengan rata-rata margin ${avgMarginPct}%.`
          : 'Belum ada dokumen RAB dibuat; gunakan Estimator & RAB atau perintah GM untuk menyusun penawaran.',
      shareText: `*LAPORAN PIPELINE ESTIMATOR RAB — ${input.orgName || 'Froyek'}*\n• Dokumen Aktif: ${activeEstimations.length}\n• Total Penawaran: ${fmtCompactRp(estPipelineValue)}\n• Rata-rata Margin: ${avgMarginPct}%`,
      moduleTab: 'estimator',
      moduleLabel: 'Buka Estimator & RAB',
    },
    {
      id: 'hr_attendance_payroll',
      category: 'HRD & Payroll',
      title: 'Kehadiran, Tugas & Kasbon',
      authorLabel: 'Disusun Bu Nadia AI',
      kpiValue: `${input.attendance.present} / ${input.attendance.total} Hadir`,
      kpiTone: pendingBons.length > 0 ? 'amber' : 'green',
      subMeta: `${pendingBons.length} kasbon menunggu · ${openTodos.length} tugas`,
      periodLabel: 'Hari ini & antrean periode',
      summaryKpis: [
        { label: 'Hadir Hari Ini', value: `${input.attendance.present}/${input.attendance.total}`, tone: 'green' },
        { label: 'Di Lapangan', value: String(input.attendance.working) },
        { label: 'Kasbon Pending', value: String(pendingBons.length), tone: pendingBons.length > 0 ? 'amber' : 'green' },
        { label: 'Tugas Terbuka', value: String(openTodos.length) },
      ],
      tableHeaders: ['Jenis', 'Personel / Judul', 'Nilai / Tenggat', 'Status'],
      tableRows: [
        ...pendingBons.slice(0, 4).map(b => ['Kasbon', b.profiles?.name || 'Karyawan', fmtCompactRp(b.amount), 'Menunggu']),
        ...openTodos.slice(0, 4).map(t => ['Tugas', t.title, t.due_date || '-', t.status]),
      ].length
        ? [
            ...pendingBons.slice(0, 4).map(b => ['Kasbon', b.profiles?.name || 'Karyawan', fmtCompactRp(b.amount), 'Menunggu']),
            ...openTodos.slice(0, 4).map(t => ['Tugas', t.title, t.due_date || '-', t.status]),
          ]
        : [['Info', 'Tidak ada kasbon/tugas terbuka', '-', 'Bersih']],
      aiConclusion: `${input.attendance.present} dari ${input.attendance.total} personel tercatat hadir hari ini. ${pendingBons.length > 0 ? `${pendingBons.length} pengajuan kasbon siap diputuskan.` : 'Tidak ada antrean kasbon.'}`,
      shareText: `*LAPORAN HRD & KEHADIRAN — ${input.orgName || 'Froyek'}*\n• Hadir: ${input.attendance.present}/${input.attendance.total}\n• Kasbon Menunggu: ${pendingBons.length}\n• Tugas Tim Aktif: ${openTodos.length}`,
      moduleTab: 'hr',
      moduleLabel: 'Buka HR & Karyawan',
    },
    {
      id: 'purchasing_pricelist',
      category: 'Purchasing & Master',
      title: 'Audit Harga Material & Upah',
      authorLabel: 'Disusun Pak Hendra AI',
      kpiValue: `${pricelistItems.length} Item`,
      kpiTone: 'green',
      subMeta: 'Referensi katalog & AHSP',
      periodLabel: 'Master aktif organisasi',
      summaryKpis: [
        { label: 'Total Item Aktif', value: String(pricelistItems.length), tone: 'green' },
        { label: 'Kategori', value: String(new Set(pricelistItems.map(i => i.category || 'umum')).size) },
        { label: 'Avg Margin Jual', value: pricelistItems.length ? `${Math.round(pricelistItems.reduce((s, i) => s + (i.default_margin_pct || 0), 0) / pricelistItems.length)}%` : '0%' },
        { label: 'Aksi Menunggu', value: String(actionsByDiv('purchasing').filter(a => a.status === 'draft').length) },
      ],
      tableHeaders: ['Material / Jasa', 'Satuan', 'Harga Dasar', 'Harga Jual', 'Margin'],
      tableRows: pricelistItems.length
        ? pricelistItems.slice(0, 8).map(item => [
            item.name,
            item.unit,
            fmtCompactRp(item.base_cost),
            fmtCompactRp(item.selling_price),
            `${item.default_margin_pct}%`,
          ])
        : [['Belum ada item pricelist', '-', '-', '-', '-']],
      aiConclusion:
        pricelistItems.length > 0
          ? `Tersedia ${pricelistItems.length} item master aktif yang terintegrasi ke Estimator & RAP Proyek.`
          : 'Isi Database Master Harga agar estimasi RAB dan kontrol belanja selalu akurat.',
      shareText: `*LAPORAN MASTER HARGA — ${input.orgName || 'Froyek'}*\n• Item Aktif: ${pricelistItems.length}\n• Siap digunakan oleh Estimator & Proyek.`,
      moduleTab: 'database',
      moduleLabel: 'Buka Database Master',
    },
  ];

  // Combine recent field logs + proactive agent audit logs
  const mergedLogs: Array<{ description: string; date: string; source: 'lapangan' | 'agent' }> = [
    ...(input.recentLogs || []).map(l => ({
      description: l.description,
      date: l.date,
      source: 'lapangan' as const,
    })),
    ...(input.proactiveAuditLogs || []).slice(0, 6).map(a => ({
      description: `Agen · ${a.action.replace(/_/g, ' ')} (${a.target_table.replace('planner_', '')})`,
      date: a.created_at.slice(0, 10),
      source: 'agent' as const,
    })),
  ].slice(0, 10);

  return {
    headline: {
      totalProjects: liveProjects.length,
      activeProjects: activeProjects.length,
      avgProgress,
      attentionCount,
      pendingDecisionsCount,
      activeAgentsCount,
    },
    governance: input.governance,
    stages,
    divisions,
    controlQueue,
    appReports,
    recentLogs: mergedLogs,
    cashflow30d: input.cashflow30d || [],
  };
}
