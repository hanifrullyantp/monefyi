import type { OrgMember } from '../../types/onboarding';
import type { AgentOfficeRawInput, AgentActionDraftRow, OfficeBadgeTone } from './agentOfficeModel';
import { buildAttentionItems } from '../../services/dashboardService';

export type CoreAgentId = 'project' | 'finance' | 'hr';
export type CoreAgentStatus = 'waiting' | 'proses' | 'done';

export interface AgentSopRule {
  id: string;
  title: string;
  detail: string;
  schedule: string;
  enabled: boolean;
  collaborationTag?: string;
  isDefault?: boolean;
}

export interface AgentChecklistItem {
  id: string;
  sopId?: string;
  title: string;
  detail: string;
  whyReason: string;
  resultSummary: string;
  status: CoreAgentStatus;
  collaborationTag?: string;
  autoDerived?: boolean;
  promptHint: string;
}

export type OrgAgentSopConfig = Record<
  CoreAgentId,
  {
    coordinatorName: string;
    coordinatorMemberId?: string;
    rules: AgentSopRule[];
  }
>;

export interface CoreAgentCardModel {
  id: CoreAgentId;
  monogram: 'PM' | 'FN' | 'HR';
  title: string;
  subtitle: string;
  accentColor: string;
  status: CoreAgentStatus;
  statusLabel: 'Waiting' | 'Proses' | 'Done';
  statusTone: OfficeBadgeTone;
  bigNumber: string;
  bigNumberUnit: string;
  bigNumberSub: string;
  secondaryMetrics: Array<{
    label: string;
    value: string;
    tone?: 'default' | 'green' | 'amber' | 'red' | 'blue';
  }>;
  coordinatorName: string;
  coordinatorMemberId?: string;
  checklist: AgentChecklistItem[];
  doneCount: number;
  totalCount: number;
  progressPct: number;
  sopRules: AgentSopRule[];
  collaborationNote: string;
  moduleTab: 'projects' | 'finance' | 'hr';
  moduleLabel: string;
  tableHeaders: string[];
  tableRows: string[][];
  shareText: string;
}

export interface AgentCollaborationRow {
  id: string;
  from: string;
  to: string;
  title: string;
  status: CoreAgentStatus;
  detail: string;
}

export interface CoreAgentsOverview {
  agents: CoreAgentCardModel[];
  collaborations: AgentCollaborationRow[];
}

function fmtCompactRp(num: number): string {
  const n = Number.isFinite(num) ? num : 0;
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs >= 1_000_000_000) return `${sign}Rp ${(abs / 1_000_000_000).toFixed(1).replace('.', ',')} M`;
  if (abs >= 1_000_000) return `${sign}Rp ${Math.round(abs / 1_000_000)} jt`;
  if (abs >= 1_000) return `${sign}Rp ${Math.round(abs / 1_000)} rb`;
  return `${sign}Rp ${Math.round(abs).toLocaleString('id-ID')}`;
}

export function statusBadgeMeta(status: CoreAgentStatus): {
  label: 'Waiting' | 'Proses' | 'Done';
  tone: OfficeBadgeTone;
} {
  if (status === 'done') return { label: 'Done', tone: 'green' };
  if (status === 'proses') return { label: 'Proses', tone: 'blue' };
  return { label: 'Waiting', tone: 'amber' };
}

/**
 * Mendeteksi koordinator nyata dari daftar anggota organisasi (`members`).
 * Contoh: pada produksi nyata, nama PM seperti "Indra" otomatis terpasang ke SOP Project Manager.
 */
export function resolveDefaultCoordinator(
  agentId: CoreAgentId,
  members: OrgMember[],
  demoActive: boolean,
): { name: string; memberId?: string } {
  const active = (members || []).filter(m => m.status !== 'removed');
  const named = active.filter(m => Boolean(m.profile?.name?.trim()));

  if (agentId === 'project') {
    const pmMatch =
      named.find(m => /project|pm|site|lapangan|manager/i.test(`${m.position || ''} ${m.department || ''}`)) ||
      named.find(m => m.role === 'manager') ||
      named.find(m => /indra/i.test(m.profile?.name || '')) ||
      named[0];
    if (pmMatch?.profile?.name) {
      return { name: pmMatch.profile.name.trim(), memberId: pmMatch.user_id };
    }
    return { name: demoActive ? 'Indra' : 'Project Manager' };
  }

  if (agentId === 'finance') {
    const finMatch = named.find(m => /fin|keuang|akun|kasir|bendahara/i.test(`${m.position || ''} ${m.department || ''}`));
    if (finMatch?.profile?.name) {
      return { name: finMatch.profile.name.trim(), memberId: finMatch.user_id };
    }
    return { name: demoActive ? 'Bu Sinta' : 'Tim Keuangan' };
  }

  const hrMatch = named.find(m => /hr|sdm|payroll|admin|personalia/i.test(`${m.position || ''} ${m.department || ''}`));
  if (hrMatch?.profile?.name) {
    return { name: hrMatch.profile.name.trim(), memberId: hrMatch.user_id };
  }
  return { name: demoActive ? 'Bu Nadia' : 'Tim HRD' };
}

export function buildDefaultSopConfig(
  members: OrgMember[],
  demoActive: boolean,
): OrgAgentSopConfig {
  const pmCoord = resolveDefaultCoordinator('project', members, demoActive);
  const finCoord = resolveDefaultCoordinator('finance', members, demoActive);
  const hrCoord = resolveDefaultCoordinator('hr', members, demoActive);

  return {
    project: {
      coordinatorName: pmCoord.name,
      coordinatorMemberId: pmCoord.memberId,
      rules: [
        {
          id: 'pm-sop-coord',
          title: `Koordinasi progres proyek dengan ${pmCoord.name}`,
          detail: `Tanyakan update progres fisik harian, kendala lapangan, & foto bukti pekerjaan kepada ${pmCoord.name}.`,
          schedule: 'Harian · 09:00 WIB',
          enabled: true,
          collaborationTag: `PIC: ${pmCoord.name}`,
          isDefault: true,
        },
        {
          id: 'pm-sop-report',
          title: 'Pastikan laporan proyek rapi & data tidak out-of-date',
          detail: 'Deteksi proyek yang belum diperbarui >3 hari, rapikan catatan harian, dan sesuaikan status kesehatan.',
          schedule: 'Otomatis · >3 hari stagnan',
          enabled: true,
          collaborationTag: 'Audit Data',
          isDefault: true,
        },
        {
          id: 'pm-sop-estimator',
          title: 'Hubungkan penawaran Estimator & RAB dengan RAP Proyek',
          detail: 'Sinkronkan item RAB closing dari Estimator menjadi pos anggaran RAP & target jadwal kerja.',
          schedule: 'Saat penawaran closing',
          enabled: true,
          collaborationTag: '⇄ Estimator / RAB',
          isDefault: true,
        },
        {
          id: 'pm-sop-budget',
          title: 'Monitor serapan RAP vs progres fisik & kirim warning Finance',
          detail: 'Beri peringatan jika realisasi belanja >85% sementara progres fisik belum sebanding.',
          schedule: 'Mingguan & real-time',
          enabled: true,
          collaborationTag: '⇄ Finance',
          isDefault: true,
        },
      ],
    },
    finance: {
      coordinatorName: finCoord.name,
      coordinatorMemberId: finCoord.memberId,
      rules: [
        {
          id: 'fin-sop-payroll',
          title: 'Hitung & validasi draf gaji hasil kolaborasi Agent HRD',
          detail: 'Terima rekap hari hadir, lembur, dan potongan kasbon dari HRD lalu siapkan draf pencairan payroll.',
          schedule: 'Mingguan / H-2 gajian',
          enabled: true,
          collaborationTag: '⇄ Kolaborasi HRD',
          isDefault: true,
        },
        {
          id: 'fin-sop-cashflow',
          title: 'Pantau omzet proyek, dana masuk & realisasi biaya keluar',
          detail: 'Rekonsiliasi pemasukan termin terhadap total pengeluaran material, upah tukang, & opex.',
          schedule: 'Harian · Real-time',
          enabled: true,
          collaborationTag: 'Arus Kas',
          isDefault: true,
        },
        {
          id: 'fin-sop-termin',
          title: 'Siapkan draf penagihan termin & piutang jatuh tempo',
          detail: 'Buat draf pengingat WhatsApp/kuitansi klien untuk termin mendekati jatuh tempo agar kas surplus.',
          schedule: 'H-3 jatuh tempo',
          enabled: true,
          collaborationTag: 'Proaktif',
          isDefault: true,
        },
        {
          id: 'fin-sop-guard',
          title: 'Verifikasi transaksi keluar di atas ambang pagu RAP',
          detail: 'Tahan dan minta persetujuan Owner jika biaya proyek mendekati batas anggaran RAP.',
          schedule: 'Saat transaksi tercatat',
          enabled: true,
          collaborationTag: '⇄ Project Manager',
          isDefault: true,
        },
      ],
    },
    hr: {
      coordinatorName: hrCoord.name,
      coordinatorMemberId: hrCoord.memberId,
      rules: [
        {
          id: 'hr-sop-attendance',
          title: 'Konfirmasi absensi ke karyawan yang belum masuk',
          detail: 'Deteksi karyawan yang belum check-in lalu kirim konfirmasi alasan (izin, sakit, dinas luar, atau lembur).',
          schedule: 'Harian · 08:45 WIB',
          enabled: true,
          collaborationTag: 'Proaktif',
          isDefault: true,
        },
        {
          id: 'hr-sop-bon',
          title: 'Verifikasi pengajuan kasbon terhadap plafon upah',
          detail: 'Periksa sisa hak upah periode berjalan sebelum kasbon diajukan ke persetujuan Owner.',
          schedule: 'Saat pengajuan masuk',
          enabled: true,
          collaborationTag: 'Cek Plafon',
          isDefault: true,
        },
        {
          id: 'hr-sop-payroll-sync',
          title: 'Rekap hari kerja, lembur & kirim data gaji ke Agent Finance',
          detail: 'Finalisasi total jam kerja, kehadiran, dan kasbon agar Agent Finance bisa menghitung nominal gaji.',
          schedule: 'Mingguan / H-2 gajian',
          enabled: true,
          collaborationTag: '⇄ Kirim ke Finance',
          isDefault: true,
        },
        {
          id: 'hr-sop-tasks',
          title: 'Pantau penyelesaian todo & beban kerja karyawan proyek',
          detail: `Koordinasikan penugasan lapangan terbuka bersama ${pmCoord.name} agar tidak ada pekerjaan menumpuk.`,
          schedule: 'Harian · 17:00 WIB',
          enabled: true,
          collaborationTag: `⇄ ${pmCoord.name}`,
          isDefault: true,
        },
      ],
    },
  };
}

export function mergeSopConfigWithDefaults(
  saved: Partial<OrgAgentSopConfig> | null | undefined,
  members: OrgMember[],
  demoActive: boolean,
): OrgAgentSopConfig {
  const defaults = buildDefaultSopConfig(members, demoActive);
  if (!saved) return defaults;

  const mergeOne = (id: CoreAgentId) => {
    const s = saved[id];
    const d = defaults[id];
    if (!s) return d;
    return {
      coordinatorName: s.coordinatorName?.trim() || d.coordinatorName,
      coordinatorMemberId: s.coordinatorMemberId ?? d.coordinatorMemberId,
      rules: Array.isArray(s.rules) && s.rules.length > 0 ? s.rules : d.rules,
    };
  };

  return {
    project: mergeOne('project'),
    finance: mergeOne('finance'),
    hr: mergeOne('hr'),
  };
}

function inferChecklistStatus(params: {
  agentId: CoreAgentId;
  rule: AgentSopRule;
  index: number;
  killSwitch: boolean;
  overrides: Record<string, CoreAgentStatus>;
  pmAtRiskCount: number;
  pmHasEstimationsUnlinked: boolean;
  pmTotalProjects: number;
  finHasPendingActionsOrReminders: boolean;
  finNetCashPositive: boolean;
  finTotalFlow: number;
  hrAbsentCount: number;
  hrPendingBonCount: number;
  hrOpenTodosCount: number;
  hrTotalEmployees: number;
}): CoreAgentStatus {
  if (params.killSwitch) return 'waiting';
  const override = params.overrides[params.rule.id];
  if (override) return override;

  const id = params.rule.id;
  if (params.agentId === 'project') {
    if (params.pmTotalProjects === 0) return 'waiting';
    if (id === 'pm-sop-coord') return params.pmAtRiskCount > 0 ? 'proses' : 'done';
    if (id === 'pm-sop-report') return params.pmAtRiskCount > 0 ? 'proses' : 'done';
    if (id === 'pm-sop-estimator') return params.pmHasEstimationsUnlinked ? 'proses' : 'done';
    if (id === 'pm-sop-budget') return params.pmAtRiskCount > 0 ? 'waiting' : 'done';
    return params.index % 2 === 0 ? 'proses' : 'waiting';
  }

  if (params.agentId === 'finance') {
    if (id === 'fin-sop-payroll') {
      return params.hrAbsentCount > 0 || params.hrPendingBonCount > 0 ? 'waiting' : 'proses';
    }
    if (id === 'fin-sop-cashflow') return params.finTotalFlow > 0 ? 'done' : 'waiting';
    if (id === 'fin-sop-termin') return params.finHasPendingActionsOrReminders ? 'proses' : 'done';
    if (id === 'fin-sop-guard') return params.finNetCashPositive ? 'done' : 'proses';
    return 'proses';
  }

  // hr
  if (params.hrTotalEmployees === 0 && params.hrOpenTodosCount === 0 && params.hrPendingBonCount === 0) {
    return 'waiting';
  }
  if (id === 'hr-sop-attendance') return params.hrAbsentCount > 0 ? 'proses' : 'done';
  if (id === 'hr-sop-bon') return params.hrPendingBonCount > 0 ? 'proses' : 'done';
  if (id === 'hr-sop-payroll-sync') return params.hrAbsentCount > 0 || params.hrPendingBonCount > 0 ? 'waiting' : 'proses';
  if (id === 'hr-sop-tasks') return params.hrOpenTodosCount > 0 ? 'proses' : 'done';
  return 'proses';
}

function summarizeCardStatus(items: AgentChecklistItem[], killSwitch: boolean): CoreAgentStatus {
  if (killSwitch || items.length === 0) return 'waiting';
  const doneCount = items.filter(i => i.status === 'done').length;
  if (doneCount === items.length) return 'done';
  const hasProses = items.some(i => i.status === 'proses');
  if (hasProses || doneCount > 0) return 'proses';
  return 'waiting';
}

function decorateRuleDetail(params: {
  rule: AgentSopRule;
  coordinatorName: string;
  absentMemberNames: string[];
  riskyProjectNames: string[];
  unlinkedEstCount: number;
  pendingBonCount: number;
  openReminderCount: number;
  openTodoCount: number;
}): string {
  const { rule } = params;
  if (rule.id === 'pm-sop-coord') {
    return params.riskyProjectNames.length > 0
      ? `Koordinasi dengan ${params.coordinatorName} untuk update ${params.riskyProjectNames[0]}.`
      : `Sinkron harian bersama ${params.coordinatorName} berjalan aman.`;
  }
  if (rule.id === 'pm-sop-report') {
    return params.riskyProjectNames.length > 0
      ? `${params.riskyProjectNames.length} proyek butuh perapian laporan & update progres terkini.`
      : 'Seluruh laporan proyek mutakhir & rapi.';
  }
  if (rule.id === 'pm-sop-estimator') {
    return params.unlinkedEstCount > 0
      ? `${params.unlinkedEstCount} penawaran RAB di Estimator siap dihubungkan ke proyek/RAP.`
      : 'Estimator RAB & RAP proyek sudah terhubung.';
  }
  if (rule.id === 'hr-sop-attendance') {
    if (params.absentMemberNames.length > 0) {
      const sample = params.absentMemberNames.slice(0, 3).join(', ');
      const rest = params.absentMemberNames.length > 3 ? ` (+${params.absentMemberNames.length - 3})` : '';
      return `Konfirmasi alasan absen: ${sample}${rest}.`;
    }
    return 'Seluruh karyawan terjadwal sudah melakukan check-in.';
  }
  if (rule.id === 'hr-sop-bon') {
    return params.pendingBonCount > 0
      ? `${params.pendingBonCount} pengajuan kasbon sedang dicek terhadap plafon upah.`
      : 'Tidak ada kasbon menunggu pengecekan.';
  }
  if (rule.id === 'fin-sop-termin') {
    return params.openReminderCount > 0
      ? `${params.openReminderCount} pengingat termin menunggu review & kirim ke klien.`
      : 'Seluruh jadwal termin termonitor.';
  }
  if (rule.id === 'hr-sop-tasks') {
    return params.openTodoCount > 0
      ? `${params.openTodoCount} tugas aktif sedang dipantau penyelesaiaannya.`
      : 'Semua tugas harian tim selesai.';
  }
  return rule.detail;
}

/**
 * Membangun model 3 Agent Utama Dashboard: Project Manager, Finance, dan HRD.
 * Setiap kartu menampilkan Status (Waiting/Proses/Done), Big Number ringkas,
 * dan Checklist dinamis rencana + progres kerja termasuk kolaborasi lintas agent.
 */
export function buildCoreAgentsOverview(
  input: AgentOfficeRawInput & {
    members: OrgMember[];
    absentMemberNames: string[];
    sopConfig: OrgAgentSopConfig;
    checklistOverrides: Record<string, CoreAgentStatus>;
    customTodosByAgent?: Partial<Record<CoreAgentId, AgentChecklistItem[]>>;
  },
): CoreAgentsOverview {
  const liveProjects = (input.projects || []).filter(p => p.status !== 'archived');
  const activeProjects = liveProjects.filter(p => p.status === 'active');
  const attentionItems = buildAttentionItems(liveProjects);
  const riskyProjects = liveProjects.filter(
    p => p.health_status === 'at_risk' || p.health_status === 'behind',
  );
  const avgProgress = liveProjects.length
    ? Math.round(
        input.stats.avgProgress ||
          liveProjects.reduce((s, p) => s + (Number(p.progress_percentage) || 0), 0) / liveProjects.length,
      )
    : 0;

  const totalBudget =
    input.stats.totalBudget ||
    liveProjects.reduce((s, p) => s + (Number(p.total_budget_planned) || 0), 0);
  const totalSpent =
    input.stats.totalSpent ||
    liveProjects.reduce((s, p) => s + (Number(p.spent_amount) || 0), 0);

  // Hitung omzet dari contract_value (atau total_budget_planned / totalInflow)
  const contractSum = liveProjects.reduce(
    (s, p) => s + (Number(p.contract_value) || Number(p.total_budget_planned) || 0),
    0,
  );
  const cfInflow = (input.cashflow30d || []).reduce((s, d) => s + (Number(d.inflow) || 0), 0) * 1_000_000;
  const cfOutflow = (input.cashflow30d || []).reduce((s, d) => s + (Number(d.outflow) || 0), 0) * 1_000_000;
  const totalInflow = input.financeTotals.totalInflow > 0 ? input.financeTotals.totalInflow : cfInflow;
  const totalOutflow = input.financeTotals.totalOutflow > 0 ? input.financeTotals.totalOutflow : cfOutflow || totalSpent;
  const omzet = contractSum > 0 ? contractSum : totalInflow;

  const activeEstimations = (input.estimations || []).filter(e => !e.deleted_at);
  const unlinkedEstCount = activeEstimations.filter(e => !e.project_id && e.status !== 'converted').length;
  const openReminders = (input.financeReminders || []).filter(r => r.status === 'open');
  const openTodos = (input.todos || []).filter(t => t.status === 'pending' || t.status === 'in_progress');
  const pendingBons = input.pendingBons || [];

  const totalEmp = input.attendance.total || input.members.filter(m => m.status !== 'removed').length;
  const presentEmp = input.attendance.present || 0;
  const absentCount = Math.max(0, totalEmp - presentEmp);
  const killSwitch = input.governance.killSwitch;

  const pmCoordName = input.sopConfig.project.coordinatorName;

  const buildChecklist = (agentId: CoreAgentId): AgentChecklistItem[] => {
    const cfg = input.sopConfig[agentId];
    const enabledRules = cfg.rules.filter(r => r.enabled);
    const derived: AgentChecklistItem[] = enabledRules.map((rule, idx) => {
      const status = inferChecklistStatus({
        agentId,
        rule,
        index: idx,
        killSwitch,
        overrides: input.checklistOverrides,
        pmAtRiskCount: Math.max(riskyProjects.length, attentionItems.length),
        pmHasEstimationsUnlinked: unlinkedEstCount > 0,
        pmTotalProjects: liveProjects.length,
        finHasPendingActionsOrReminders: openReminders.length > 0,
        finNetCashPositive: totalInflow - totalOutflow >= 0,
        finTotalFlow: totalInflow + totalOutflow,
        hrAbsentCount: Math.max(absentCount, input.absentMemberNames.length),
        hrPendingBonCount: pendingBons.length,
        hrOpenTodosCount: openTodos.length,
        hrTotalEmployees: totalEmp,
      });

      const title =
        rule.id === 'pm-sop-coord' && !rule.title.includes(cfg.coordinatorName)
          ? `Koordinasi progres proyek dengan ${cfg.coordinatorName}`
          : rule.title;

      return {
        id: rule.id,
        sopId: rule.id,
        title,
        detail: decorateRuleDetail({
          rule,
          coordinatorName: cfg.coordinatorName,
          absentMemberNames: input.absentMemberNames,
          riskyProjectNames: riskyProjects.map(p => p.name),
          unlinkedEstCount,
          pendingBonCount: pendingBons.length,
          openReminderCount: openReminders.length,
          openTodoCount: openTodos.length,
        }),
        whyReason: `${rule.detail} (${rule.schedule})`,
        resultSummary:
          status === 'done'
            ? 'Selesai dijalankan & data sinkron.'
            : status === 'proses'
              ? decorateRuleDetail({
                  rule,
                  coordinatorName: cfg.coordinatorName,
                  absentMemberNames: input.absentMemberNames,
                  riskyProjectNames: riskyProjects.map(p => p.name),
                  unlinkedEstCount,
                  pendingBonCount: pendingBons.length,
                  openReminderCount: openReminders.length,
                  openTodoCount: openTodos.length,
                })
              : 'Menunggu giliran proses / konfirmasi.',
        status,
        collaborationTag:
          rule.id === 'pm-sop-coord' ? `PIC: ${cfg.coordinatorName}` : rule.collaborationTag,
        autoDerived: true,
        promptHint: `${title} — periksa status dan siapkan tindak lanjut`,
      };
    });

    const customs = (input.customTodosByAgent?.[agentId] || []).map(item => ({
      ...item,
      status: input.checklistOverrides[item.id] ?? item.status,
    }));

    return [...derived, ...customs];
  };

  // 1. PROJECT MANAGER
  const pmChecklist = buildChecklist('project');
  const pmStatus = summarizeCardStatus(pmChecklist, killSwitch);
  const pmDone = pmChecklist.filter(c => c.status === 'done').length;
  const pmMeta = statusBadgeMeta(pmStatus);

  const projectCard: CoreAgentCardModel = {
    id: 'project',
    monogram: 'PM',
    title: 'Agent Project',
    subtitle: `RAP, Progres & Estimator ⇄ Proyek · ${pmCoordName}`,
    accentColor: '#157F5F',
    status: pmStatus,
    statusLabel: pmMeta.label,
    statusTone: pmMeta.tone,
    bigNumber: `${activeProjects.length}/${liveProjects.length}`,
    bigNumberUnit: 'proyek aktif',
    bigNumberSub:
      riskyProjects.length > 0
        ? `Progres rata-rata ${avgProgress}% · ${riskyProjects.length} butuh update`
        : `Progres rata-rata ${avgProgress}% · Semua rapi`,
    secondaryMetrics: [
      { label: 'Total RAP', value: fmtCompactRp(totalBudget) },
      { label: 'Terpakai', value: fmtCompactRp(totalSpent), tone: totalBudget > 0 && totalSpent > totalBudget * 0.85 ? 'amber' : 'default' },
      { label: 'RAB Terhubung', value: `${activeEstimations.length - unlinkedEstCount}/${activeEstimations.length}`, tone: 'green' },
    ],
    coordinatorName: pmCoordName,
    coordinatorMemberId: input.sopConfig.project.coordinatorMemberId,
    checklist: pmChecklist,
    doneCount: pmDone,
    totalCount: pmChecklist.length,
    progressPct: pmChecklist.length > 0 ? Math.round((pmDone / pmChecklist.length) * 100) : 0,
    sopRules: input.sopConfig.project.rules,
    collaborationNote: `Koordinasi rutin dengan ${pmCoordName} & sinkronisasi RAB Estimator ke RAP proyek.`,
    moduleTab: 'projects',
    moduleLabel: 'Buka Manajemen Proyek',
    tableHeaders: ['Proyek', 'Fisik', 'Target', 'Serapan RAP', 'Status'],
    tableRows: liveProjects.length
      ? liveProjects.slice(0, 8).map(p => {
          const rapPct = p.total_budget_planned > 0 ? Math.round((p.spent_amount / p.total_budget_planned) * 100) : 0;
          return [
            p.name,
            `${Math.round(p.progress_percentage)}%`,
            `${Math.round(p.planned_progress)}%`,
            `${rapPct}% (${fmtCompactRp(p.spent_amount)})`,
            p.health_status,
          ];
        })
      : [['Belum ada proyek', '-', '-', '-', '-']],
    shareText: `*AGENT PROJECT — Froyek*\n• Proyek: ${activeProjects.length}/${liveProjects.length} aktif (avg ${avgProgress}%)\n• PIC Koordinasi: ${pmCoordName}\n• Checklist Selesai: ${pmDone}/${pmChecklist.length}`,
  };

  // 2. FINANCE
  const finChecklist = buildChecklist('finance');
  const finStatus = summarizeCardStatus(finChecklist, killSwitch);
  const finDone = finChecklist.filter(c => c.status === 'done').length;
  const finMeta = statusBadgeMeta(finStatus);
  const netCash = totalInflow - totalOutflow;

  const financeCard: CoreAgentCardModel = {
    id: 'finance',
    monogram: 'FN',
    title: 'Agent Finance',
    subtitle: 'Arus Kas, Omzet, Termin & Gaji Hasil Kolaborasi HRD',
    accentColor: '#1D4ED8',
    status: finStatus,
    statusLabel: finMeta.label,
    statusTone: finMeta.tone,
    bigNumber: fmtCompactRp(omzet),
    bigNumberUnit: 'omzet',
    bigNumberSub: `Masuk ${fmtCompactRp(totalInflow)} · Keluar ${fmtCompactRp(totalOutflow)}`,
    secondaryMetrics: [
      { label: 'Net Kas', value: `${netCash >= 0 ? '+' : ''}${fmtCompactRp(netCash)}`, tone: netCash >= 0 ? 'green' : 'red' },
      { label: 'Data Gaji HRD', value: absentCount > 0 ? 'Tunggu Absen' : 'Siap Hitung', tone: absentCount > 0 ? 'amber' : 'blue' },
      { label: 'Pengingat', value: `${openReminders.length} antre`, tone: openReminders.length > 0 ? 'amber' : 'default' },
    ],
    coordinatorName: input.sopConfig.finance.coordinatorName,
    coordinatorMemberId: input.sopConfig.finance.coordinatorMemberId,
    checklist: finChecklist,
    doneCount: finDone,
    totalCount: finChecklist.length,
    progressPct: finChecklist.length > 0 ? Math.round((finDone / finChecklist.length) * 100) : 0,
    sopRules: input.sopConfig.finance.rules,
    collaborationNote: 'Menghitung pencairan gaji karyawan berdasarkan rekap kehadiran & kasbon dari Agent HRD.',
    moduleTab: 'finance',
    moduleLabel: 'Buka Keuangan Bisnis',
    tableHeaders: ['Proyek', 'Masuk', 'Keluar', 'Net Kas'],
    tableRows: liveProjects.length
      ? liveProjects.slice(0, 8).map(p => [
          p.name,
          fmtCompactRp(p.total_received),
          fmtCompactRp(p.spent_amount),
          fmtCompactRp((p.total_received || 0) - (p.spent_amount || 0)),
        ])
      : [['Belum ada transaksi proyek', fmtCompactRp(0), fmtCompactRp(0), fmtCompactRp(0)]],
    shareText: `*AGENT FINANCE — Froyek*\n• Omzet: ${fmtCompactRp(omzet)}\n• Masuk: ${fmtCompactRp(totalInflow)} | Keluar: ${fmtCompactRp(totalOutflow)}\n• Checklist Selesai: ${finDone}/${finChecklist.length}`,
  };

  // 3. HRD
  const hrChecklist = buildChecklist('hr');
  const hrStatus = summarizeCardStatus(hrChecklist, killSwitch);
  const hrDone = hrChecklist.filter(c => c.status === 'done').length;
  const hrMeta = statusBadgeMeta(hrStatus);

  const hrCard: CoreAgentCardModel = {
    id: 'hr',
    monogram: 'HR',
    title: 'Agent HRD',
    subtitle: 'Absensi, Konfirmasi Karyawan, Kasbon & Kirim Payroll → Finance',
    accentColor: '#7C3AED',
    status: hrStatus,
    statusLabel: hrMeta.label,
    statusTone: hrMeta.tone,
    bigNumber: `${presentEmp} dari ${totalEmp}`,
    bigNumberUnit: 'karyawan masuk',
    bigNumberSub:
      absentCount > 0
        ? `${absentCount} belum masuk · ${pendingBons.length} kasbon menunggu`
        : `Semua hadir · ${openTodos.length} tugas tim aktif`,
    secondaryMetrics: [
      { label: 'Di Lapangan', value: `${input.attendance.working} org`, tone: 'green' },
      { label: 'Belum Masuk', value: `${absentCount} org`, tone: absentCount > 0 ? 'amber' : 'default' },
      { label: 'Kasbon', value: `${pendingBons.length} antre`, tone: pendingBons.length > 0 ? 'amber' : 'default' },
    ],
    coordinatorName: input.sopConfig.hr.coordinatorName,
    coordinatorMemberId: input.sopConfig.hr.coordinatorMemberId,
    checklist: hrChecklist,
    doneCount: hrDone,
    totalCount: hrChecklist.length,
    progressPct: hrChecklist.length > 0 ? Math.round((hrDone / hrChecklist.length) * 100) : 0,
    sopRules: input.sopConfig.hr.rules,
    collaborationNote: 'Mengonfirmasi alasan karyawan yang belum masuk lalu mengirim data hari kerja ke Agent Finance untuk hitung gaji.',
    moduleTab: 'hr',
    moduleLabel: 'Buka HR & Karyawan',
    tableHeaders: ['Kategori', 'Nama / Item', 'Keterangan', 'Status'],
    tableRows: [
      ...input.absentMemberNames.slice(0, 4).map(name => ['Belum Check-In', name, 'Perlu konfirmasi alasan absen', 'Proses']),
      ...pendingBons.slice(0, 3).map(b => ['Kasbon', b.profiles?.name || 'Karyawan', fmtCompactRp(b.amount), 'Pending']),
      ...openTodos.slice(0, 3).map(t => ['Tugas Tim', t.title, t.assignee_name || 'Tim', t.status]),
    ].length
      ? [
          ...input.absentMemberNames.slice(0, 4).map(name => ['Belum Check-In', name, 'Perlu konfirmasi alasan absen', 'Proses']),
          ...pendingBons.slice(0, 3).map(b => ['Kasbon', b.profiles?.name || 'Karyawan', fmtCompactRp(b.amount), 'Pending']),
          ...openTodos.slice(0, 3).map(t => ['Tugas Tim', t.title, t.assignee_name || 'Tim', t.status]),
        ]
      : [['Kehadiran', `${presentEmp}/${totalEmp} hadir`, 'Semua absensi & kasbon bersih', 'Done']],
    shareText: `*AGENT HRD — Froyek*\n• Masuk: ${presentEmp} dari ${totalEmp} karyawan\n• Belum Masuk: ${absentCount} | Kasbon Antre: ${pendingBons.length}\n• Checklist Selesai: ${hrDone}/${hrChecklist.length}`,
  };

  const collaborations: AgentCollaborationRow[] = [
    {
      id: 'collab-hr-fin',
      from: 'Agent HRD',
      to: 'Agent Finance',
      title: 'Konfirmasi Absensi & Perhitungan Gaji',
      status: absentCount > 0 || pendingBons.length > 0 ? 'proses' : 'done',
      detail:
        absentCount > 0
          ? `HRD sedang mengonfirmasi ${absentCount} karyawan yang belum masuk sebelum mengirim rekap final hari kerja & potongan kasbon ke Finance untuk hitung gaji.`
          : `Rekap kehadiran ${presentEmp}/${totalEmp} personel & potongan kasbon siap dihitung menjadi draf gaji oleh Agent Finance.`,
    },
    {
      id: 'collab-est-pm',
      from: 'Estimator / RAB',
      to: 'Agent Project',
      title: `Koneksi RAB ke RAP & Koordinasi ${pmCoordName}`,
      status: unlinkedEstCount > 0 || riskyProjects.length > 0 ? 'proses' : 'done',
      detail:
        riskyProjects.length > 0
          ? `PM menyinkronkan ${riskyProjects[0].name} bersama ${pmCoordName} agar laporan rapi & selisih RAP-realisasi langsung terpantau.`
          : `Item Estimator RAB terhubung ke ${activeProjects.length} proyek aktif di bawah koordinasi ${pmCoordName}.`,
    },
    {
      id: 'collab-pm-fin',
      from: 'Agent Project',
      to: 'Agent Finance',
      title: 'Validasi Realisasi Biaya Proyek vs Omzet & RAP',
      status: openReminders.length > 0 ? 'proses' : 'done',
      detail: `Omzet ${fmtCompactRp(omzet)} · Realisasi keluar ${fmtCompactRp(totalOutflow)} terhadap total pagu RAP ${fmtCompactRp(totalBudget)}.`,
    },
  ];

  return {
    agents: [projectCard, financeCard, hrCard],
    collaborations,
  };
}

