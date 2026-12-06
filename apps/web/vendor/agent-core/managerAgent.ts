import { toRupiah } from '../../packages/domain/src/journal.ts';
import {
  decideActionStatus,
  isNeverAutonomousAction,
  type ActionRisk,
  type ActionStatus,
  type Autonomy,
} from './runtime.ts';

export const LEGACY_PLACEHOLDER_REPORT_BODY =
  'Laporan pagi: antrean persetujuan dan proyek aktif.';
export const DEFAULT_MAX_OWNER_QUEUE_ITEMS = 5;

function uniqueStrings(items: Array<string | null | undefined>): string[] {
  return Array.from(
    new Set(
      items
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map((x) => x.trim()),
    ),
  );
}

function isFiniteNonNeg(n: number | null | undefined): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0;
}

function finiteRupiah(n: number | null | undefined): number | null {
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  return toRupiah(n);
}

export type SpecialistAgentId = 'project' | 'finance' | 'hr' | 'purchasing' | 'cs';

export interface BlackboardTaskItem {
  id: string;
  orgId: string;
  assignedAgent: SpecialistAgentId;
  sopId: string;
  targetRef?: string | null;
  status: 'pending' | 'claimed' | 'done' | 'failed';
  priority: number;
  idempotencyKey?: string | null;
  title: string;
  evidenceRefs: string[];
}

export interface BlackboardEventItem {
  id: string;
  orgId: string;
  eventType: string;
  sourceTable: string;
  sourceRowId: string;
  createdAt: string;
}

export interface BlackboardMessageItem {
  id: string;
  orgId: string;
  fromAgent: string;
  toAgent: string;
  body: string;
  evidenceRefs: string[];
}

export interface BlackboardSynthesisResult {
  ok: true;
  orgId: string;
  tasks: BlackboardTaskItem[];
  events: BlackboardEventItem[];
  messages: BlackboardMessageItem[];
  dedupedDuplicatesCount: number;
  crossOrgBlockedCount: number;
  byAgentTaskCount: Record<SpecialistAgentId, number>;
  evidenceRefs: string[];
}

/** Menggabungkan blackboard lintas spesialis secara terisolasi per org dan mendepublikasi tugas kembar (baik via idempotencyKey maupun signature targetRef). */
export function synthesizeBlackboardAndDedupeTasks(input: {
  orgId: string;
  tasks: BlackboardTaskItem[];
  events?: BlackboardEventItem[];
  messages?: BlackboardMessageItem[];
}): BlackboardSynthesisResult {
  let crossOrgBlockedCount = 0;

  const orgTasks = input.tasks.filter((t) => {
    const keep = t.orgId === input.orgId;
    if (!keep) crossOrgBlockedCount += 1;
    return keep;
  });
  const orgEvents = (input.events ?? []).filter((e) => {
    const keep = e.orgId === input.orgId;
    if (!keep) crossOrgBlockedCount += 1;
    return keep;
  });
  const orgMessages = (input.messages ?? []).filter((m) => {
    const keep = m.orgId === input.orgId;
    if (!keep) crossOrgBlockedCount += 1;
    return keep;
  });

  const seenKeys = new Set<string>();
  const seenSigs = new Set<string>();
  const dedupedTasks: BlackboardTaskItem[] = [];
  let dedupedDuplicatesCount = 0;

  // Prioritas lebih tinggi diproses dulu sehingga entri terbaik dipertahankan saat duplikat.
  const sorted = [...orgTasks].sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return a.id.localeCompare(b.id);
  });

  for (const t of sorted) {
    const cleanKey = t.idempotencyKey?.trim()
      ? `${t.orgId}:${t.idempotencyKey.trim().toLowerCase()}`
      : null;
    const cleanSig = t.targetRef?.trim()
      ? `${t.orgId}:${t.assignedAgent}:${t.sopId}:${t.targetRef.trim().toLowerCase()}`
      : `${t.orgId}:${t.assignedAgent}:${t.sopId}:id:${t.id}`;

    if ((cleanKey && seenKeys.has(cleanKey)) || seenSigs.has(cleanSig)) {
      dedupedDuplicatesCount += 1;
      continue;
    }
    if (cleanKey) seenKeys.add(cleanKey);
    seenSigs.add(cleanSig);
    dedupedTasks.push(t);
  }

  const byAgentTaskCount: Record<SpecialistAgentId, number> = {
    project: 0,
    finance: 0,
    hr: 0,
    purchasing: 0,
    cs: 0,
  };
  for (const t of dedupedTasks) {
    byAgentTaskCount[t.assignedAgent] += 1;
  }

  const evidenceRefs = uniqueStrings([
    ...dedupedTasks.flatMap((t) => [`planner_agent_tasks:${t.id}`, ...t.evidenceRefs]),
    ...orgEvents.map((e) => `${e.sourceTable}:${e.sourceRowId}`),
    ...orgMessages.flatMap((m) => [`planner_agent_messages:${m.id}`, ...m.evidenceRefs]),
  ]);

  return {
    ok: true,
    orgId: input.orgId,
    tasks: dedupedTasks,
    events: orgEvents,
    messages: orgMessages,
    dedupedDuplicatesCount,
    crossOrgBlockedCount,
    byAgentTaskCount,
    evidenceRefs,
  };
}

export type CrossSpecialistConflictCode =
  | 'progress_vs_cost_conflict'
  | 'po_vs_cash_conflict'
  | 'payroll_vs_attendance_conflict'
  | 'client_promise_vs_field_delay_conflict';

export interface CrossSpecialistConflict {
  id: string;
  orgId: string;
  projectId: string;
  conflictCode: CrossSpecialistConflictCode;
  involvedAgents: [SpecialistAgentId, SpecialistAgentId];
  severity: 'high' | 'critical';
  title: string;
  reason: string;
  impactRupiah: number;
  evidenceRefs: string[];
}

export interface ManagerConflictSignalsInput {
  orgId: string;
  projects: Array<{
    id: string;
    orgId: string;
    name: string;
    progressPct: number;
    realizedCostRupiah: number;
    rapBudgetRupiah: number;
    cashBalanceRupiah: number;
    overdueDays?: number;
  }>;
  openPos?: Array<{
    id: string;
    orgId: string;
    projectId: string;
    poNumber: string;
    totalAmountRupiah: number;
  }>;
  payrollClaims?: Array<{
    id: string;
    orgId: string;
    projectId: string;
    workerId: string;
    claimedDays: number;
    verifiedAttendanceDays: number;
    hasOpenAttendanceAnomaly?: boolean;
    amountRupiah: number;
  }>;
  clientPromises?: Array<{
    id: string;
    orgId: string;
    projectId: string;
    ticketNumber: string;
    dueInDays: number;
  }>;
}

/** Mendeteksi 4 konflik lintas-spesialis berbukti minimal >=2 evidence_refs. */
export function detectCrossSpecialistConflicts(input: ManagerConflictSignalsInput): {
  conflicts: CrossSpecialistConflict[];
  crossOrgBlockedCount: number;
} {
  let crossOrgBlockedCount = 0;
  const conflicts: CrossSpecialistConflict[] = [];

  const projects = input.projects.filter((p) => {
    const keep = p.orgId === input.orgId;
    if (!keep) crossOrgBlockedCount += 1;
    return keep;
  });
  const projectMap = new Map(projects.map((p) => [p.id, p]));

  for (const p of projects) {
    if (p.progressPct >= 75 && p.realizedCostRupiah <= 0) {
      conflicts.push({
        id: `conflict:progress_vs_cost:${p.id}`,
        orgId: input.orgId,
        projectId: p.id,
        conflictCode: 'progress_vs_cost_conflict',
        involvedAgents: ['project', 'finance'],
        severity: 'high',
        title: `Konflik Progres Tinggi Tanpa Biaya di ${p.name}`,
        reason: `Progres tercatat ${p.progressPct}% namun realisasi biaya tercatat Rp 0.`,
        impactRupiah: toRupiah(p.rapBudgetRupiah),
        evidenceRefs: [`planner_projects:${p.id}`, `planner_cost_realizations:${p.id}:empty`],
      });
    } else if (p.rapBudgetRupiah > 0 && p.realizedCostRupiah > p.rapBudgetRupiah && p.progressPct < 80) {
      const overrun = toRupiah(p.realizedCostRupiah - p.rapBudgetRupiah);
      conflicts.push({
        id: `conflict:progress_vs_cost:${p.id}`,
        orgId: input.orgId,
        projectId: p.id,
        conflictCode: 'progress_vs_cost_conflict',
        involvedAgents: ['project', 'finance'],
        severity: 'critical',
        title: `Biaya Melebihi RAP Saat Progres Masih ${p.progressPct}% (${p.name})`,
        reason: `Realisasi melampaui RAP sebesar Rp ${overrun.toLocaleString('id-ID')}.`,
        impactRupiah: overrun,
        evidenceRefs: [`planner_projects:${p.id}`, `planner_rap_items:${p.id}`],
      });
    }
  }

  for (const po of input.openPos ?? []) {
    if (po.orgId !== input.orgId) {
      crossOrgBlockedCount += 1;
      continue;
    }
    const proj = projectMap.get(po.projectId);
    if (proj && toRupiah(po.totalAmountRupiah) > toRupiah(proj.cashBalanceRupiah)) {
      const shortfall = toRupiah(po.totalAmountRupiah) - toRupiah(proj.cashBalanceRupiah);
      conflicts.push({
        id: `conflict:po_vs_cash:${po.id}`,
        orgId: input.orgId,
        projectId: proj.id,
        conflictCode: 'po_vs_cash_conflict',
        involvedAgents: ['purchasing', 'finance'],
        severity: 'critical',
        title: `PO ${po.poNumber} Melebihi Kas ${proj.name}`,
        reason: `Nilai PO Rp ${toRupiah(po.totalAmountRupiah).toLocaleString('id-ID')} melampaui saldo kas proyek (kurang Rp ${shortfall.toLocaleString('id-ID')}).`,
        impactRupiah: shortfall,
        evidenceRefs: [`planner_purchase_orders:${po.id}`, `planner_v_project_cash:${proj.id}`],
      });
    }
  }

  for (const pay of input.payrollClaims ?? []) {
    if (pay.orgId !== input.orgId) {
      crossOrgBlockedCount += 1;
      continue;
    }
    if (pay.claimedDays > pay.verifiedAttendanceDays || pay.hasOpenAttendanceAnomaly) {
      conflicts.push({
        id: `conflict:payroll_vs_attendance:${pay.id}`,
        orgId: input.orgId,
        projectId: pay.projectId,
        conflictCode: 'payroll_vs_attendance_conflict',
        involvedAgents: ['hr', 'project'],
        severity: 'high',
        title: `Selisih Klaim Upah vs Absensi Terverifikasi`,
        reason: `Klaim ${pay.claimedDays} hari vs absensi valid ${pay.verifiedAttendanceDays} hari.`,
        impactRupiah: toRupiah(pay.amountRupiah),
        evidenceRefs: [
          `planner_payroll_entries:${pay.id}`,
          `planner_attendance_records:${pay.workerId}`,
        ],
      });
    }
  }

  for (const promise of input.clientPromises ?? []) {
    if (promise.orgId !== input.orgId) {
      crossOrgBlockedCount += 1;
      continue;
    }
    const proj = projectMap.get(promise.projectId);
    if (proj && (proj.overdueDays ?? 0) > 0) {
      conflicts.push({
        id: `conflict:client_vs_delay:${promise.id}`,
        orgId: input.orgId,
        projectId: proj.id,
        conflictCode: 'client_promise_vs_field_delay_conflict',
        involvedAgents: ['cs', 'project'],
        severity: 'high',
        title: `Tiket ${promise.ticketNumber} Berbenturan Dengan Keterlambatan ${proj.name}`,
        reason: `Tenggat janji klien ${promise.dueInDays} hari sementara progres lapangan terlambat ${proj.overdueDays} hari.`,
        impactRupiah: toRupiah(proj.rapBudgetRupiah * 0.05),
        evidenceRefs: [`planner_cs_tickets:${promise.id}`, `planner_projects:${proj.id}`],
      });
    }
  }

  return { conflicts, crossOrgBlockedCount };
}

export interface CorrectionMemoryEntry {
  id: string;
  orgId: string;
  agentId: SpecialistAgentId | 'manager';
  sopId?: string | null;
  actionKey: string;
  patternKey: string;
  rejectionReason: string;
  correctionRule: string;
  evidenceRefs: string[];
  active: boolean;
  createdAt: string;
}

/** Merekam koreksi penolakan pemilik dengan normalisasi penuh agar tidak terjadi bypass huruf besar/spasi. */
export function recordOwnerRejectionMemory(input: {
  id?: string;
  orgId: string;
  agentId: SpecialistAgentId | 'manager';
  sopId?: string | null;
  actionKey: string;
  patternKey: string;
  rejectionReason: string;
  correctionRule: string;
  evidenceRefs: string[];
  createdAt?: string;
}): CorrectionMemoryEntry {
  const evidenceRefs = uniqueStrings(input.evidenceRefs);
  if (evidenceRefs.length === 0) {
    throw new Error('Memori koreksi wajib menyertakan minimal 1 evidence_refs non-kosong.');
  }
  const normalizedAction = input.actionKey.trim().toLowerCase();
  const normalizedPattern = input.patternKey.trim().toLowerCase();
  return {
    id: input.id ?? `mem:${input.orgId}:${normalizedPattern}`,
    orgId: input.orgId,
    agentId: input.agentId,
    sopId: input.sopId ?? null,
    actionKey: normalizedAction,
    patternKey: normalizedPattern,
    rejectionReason: input.rejectionReason.trim(),
    correctionRule: input.correctionRule.trim(),
    evidenceRefs,
    active: true,
    createdAt: input.createdAt ?? new Date().toISOString(),
  };
}

/** Mencocokkan kandidat keputusan terhadap memori aktif secara case-insensitive + blokir wildcard `(agentId:actionKey)`. */
export function matchCorrectionMemory(
  candidate: {
    orgId: string;
    agentId: SpecialistAgentId | 'manager';
    actionKey: string;
    patternKey?: string | null;
  },
  memories: CorrectionMemoryEntry[],
): CorrectionMemoryEntry | null {
  const candAgent = String(candidate.agentId).trim().toLowerCase();
  const candAction = candidate.actionKey.trim().toLowerCase();
  const candPattern = candidate.patternKey?.trim().toLowerCase() ?? '';
  const wildcardKey = `${candAgent}:${candAction}`;

  for (const mem of memories) {
    if (!mem.active || mem.orgId !== candidate.orgId) continue;
    const memAgent = String(mem.agentId).trim().toLowerCase();
    const memAction = mem.actionKey.trim().toLowerCase();
    const memPattern = mem.patternKey.trim().toLowerCase();

    // 1. Kecocokan eksak pada patternKey
    if (candPattern && memPattern === candPattern) {
      return mem;
    }
    // 2. Aturan larangan umum level `(agentId, actionKey)` berlaku meski kandidat membawa patternKey spesifik
    if (memAgent === candAgent && memAction === candAction && memPattern === wildcardKey) {
      return mem;
    }
  }
  return null;
}

export interface OwnerDecisionCandidate {
  id: string;
  orgId: string;
  agentId: SpecialistAgentId | 'manager';
  actionKey: string;
  patternKey?: string | null;
  risk: ActionRisk;
  title: string;
  reason: string;
  impactRupiah: number;
  dueInDays?: number | null;
  isConflict?: boolean;
  evidenceRefs: string[];
}

export interface PrioritizedOwnerQueueItem extends OwnerDecisionCandidate {
  priorityScore: number;
  actionStatus: ActionStatus;
  requiresOwnerApproval: boolean;
}

export interface OwnerQueueResult {
  ok: true;
  ownerQueue: PrioritizedOwnerQueueItem[];
  deferredQueue: PrioritizedOwnerQueueItem[];
  suppressedByMemory: Array<{ candidate: OwnerDecisionCandidate; matchedMemory: CorrectionMemoryEntry }>;
  rejectedMissingEvidence: OwnerDecisionCandidate[];
  crossOrgBlockedCount: number;
}

/** Menyusun antrean keputusan pemilik <= maxItemsPerDay (bawaan 5), memfilter tanpa bukti, memori koreksi, akumulasi dailyCap, & Aturan Besi #4. */
export function buildOwnerDecisionQueue(input: {
  orgId: string;
  candidates: OwnerDecisionCandidate[];
  memories?: CorrectionMemoryEntry[];
  autonomy?: Autonomy;
  approvalLimitRupiah?: number;
  dailyCapRupiah?: number | null;
  dailyUsedRupiah?: number;
  maxItemsPerDay?: number;
}): OwnerQueueResult {
  const rawMax = input.maxItemsPerDay ?? DEFAULT_MAX_OWNER_QUEUE_ITEMS;
  const maxItems = Number.isFinite(rawMax)
    ? Math.max(1, Math.min(DEFAULT_MAX_OWNER_QUEUE_ITEMS, Math.floor(rawMax)))
    : DEFAULT_MAX_OWNER_QUEUE_ITEMS;
  const autonomy: Autonomy = input.autonomy ?? 'L1';
  const approvalLimit = input.approvalLimitRupiah ?? 0;

  let crossOrgBlockedCount = 0;
  const rejectedMissingEvidence: OwnerDecisionCandidate[] = [];
  const suppressedByMemory: OwnerQueueResult['suppressedByMemory'] = [];
  const preScored: Array<Omit<PrioritizedOwnerQueueItem, 'actionStatus' | 'requiresOwnerApproval'>> = [];
  const seenIds = new Set<string>();

  for (const c of input.candidates) {
    if (c.orgId !== input.orgId) {
      crossOrgBlockedCount += 1;
      continue;
    }
    if (seenIds.has(c.id)) continue;
    seenIds.add(c.id);

    const cleanRefs = uniqueStrings(c.evidenceRefs);
    if (cleanRefs.length === 0) {
      rejectedMissingEvidence.push(c);
      continue;
    }

    const mem = matchCorrectionMemory(c, input.memories ?? []);
    if (mem) {
      suppressedByMemory.push({ candidate: c, matchedMemory: mem });
      continue;
    }

    const impact = Math.max(0, finiteRupiah(c.impactRupiah) ?? 0);
    const riskWeight =
      c.risk === 'critical' ? 300 : c.risk === 'commit' ? 180 : c.risk === 'prepare' ? 80 : 10;
    const urgencyWeight =
      c.dueInDays != null && Number.isFinite(c.dueInDays) && c.dueInDays <= 1
        ? 150
        : c.dueInDays != null && Number.isFinite(c.dueInDays) && c.dueInDays <= 3
          ? 80
          : 0;
    const conflictBonus = c.isConflict ? 120 : 0;
    const impactWeight = Math.min(500, Math.round(impact / 1_000_000));
    const priorityScore = riskWeight + urgencyWeight + conflictBonus + impactWeight;

    preScored.push({
      ...c,
      evidenceRefs: cleanRefs,
      impactRupiah: impact,
      priorityScore,
    });
  }

  preScored.sort((a, b) => {
    if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
    return a.id.localeCompare(b.id);
  });

  // Hitung actionStatus setelah diurutkan prioritas sambil mengakumulasi runningDailyUsed untuk batch yang sama.
  let runningDailyUsed = Math.max(0, finiteRupiah(input.dailyUsedRupiah) ?? 0);
  const scored: PrioritizedOwnerQueueItem[] = preScored.map((c) => {
    const lockedDraft = isNeverAutonomousAction(c.actionKey) || c.risk === 'critical';
    const actionStatus: ActionStatus = lockedDraft
      ? 'draft'
      : decideActionStatus(autonomy, c.risk, c.impactRupiah, approvalLimit, true, {
          actionKey: c.actionKey,
          dailyCapRupiah: input.dailyCapRupiah,
          dailyUsedRupiah: runningDailyUsed,
        });

    if (actionStatus === 'approved' || actionStatus === 'executed') {
      runningDailyUsed += c.impactRupiah;
    }

    return {
      ...c,
      actionStatus,
      requiresOwnerApproval: actionStatus === 'draft',
    };
  });

  return {
    ok: true,
    ownerQueue: scored.slice(0, maxItems),
    deferredQueue: scored.slice(maxItems),
    suppressedByMemory,
    rejectedMissingEvidence,
    crossOrgBlockedCount,
  };
}

export interface ManagerBriefMetric {
  key: string;
  label: string;
  value: number;
  unit: string;
  evidenceRefs: string[];
}

export interface ManagerBriefSnapshotInput {
  orgId: string;
  reportDate: string; // YYYY-MM-DD
  projects: Array<{
    id: string;
    orgId: string;
    name: string;
    status: string;
    progressPct: number;
    cashBalanceRupiah: number;
    rapBudgetRupiah: number;
    realizedCostRupiah: number;
  }>;
  receivables: Array<{ id: string; orgId: string; amountRupiah: number; paidRupiah: number; status: string }>;
  payables: Array<{ id: string; orgId: string; amountRupiah: number; paidRupiah: number; status: string }>;
  attendanceCheckInsToday?: Array<{ id: string; orgId: string; workerId: string }>;
  openTickets?: Array<{ id: string; orgId: string }>;
  conflicts?: CrossSpecialistConflict[];
  ownerQueueCount?: number | null;
  ownerQueueEvidenceRefs?: string[];
  weeklyExtra?: {
    progressDeltaPct: number;
    weeklySpendRupiah: number;
    weeklyEvidenceRefs: string[];
  };
}

export type ManagerBriefResult =
  | {
      ok: false;
      status: 'perlu_data';
      reportKind: 'daily_brief' | 'weekly_brief';
      reportDate: string;
      bodyText: string;
      metrics: [];
      evidenceRefs: [];
      crossOrgBlockedCount: number;
    }
  | {
      ok: true;
      status: 'ready';
      reportKind: 'daily_brief' | 'weekly_brief';
      reportDate: string;
      bodyText: string;
      metrics: ManagerBriefMetric[];
      evidenceRefs: string[];
      crossOrgBlockedCount: number;
    };

function buildBriefMetricsFromSnapshot(
  input: ManagerBriefSnapshotInput,
  reportKind: 'daily_brief' | 'weekly_brief',
): ManagerBriefResult {
  let crossOrgBlockedCount = 0;

  const projects = input.projects.filter((p) => {
    const keep = p.orgId === input.orgId;
    if (!keep) crossOrgBlockedCount += 1;
    return keep;
  });
  const receivables = input.receivables.filter((r) => {
    const keep = r.orgId === input.orgId;
    if (!keep) crossOrgBlockedCount += 1;
    return keep;
  });
  const payables = input.payables.filter((p) => {
    const keep = p.orgId === input.orgId;
    if (!keep) crossOrgBlockedCount += 1;
    return keep;
  });
  const attendance = (input.attendanceCheckInsToday ?? []).filter((a) => {
    const keep = a.orgId === input.orgId;
    if (!keep) crossOrgBlockedCount += 1;
    return keep;
  });
  const tickets = (input.openTickets ?? []).filter((t) => {
    const keep = t.orgId === input.orgId;
    if (!keep) crossOrgBlockedCount += 1;
    return keep;
  });
  const conflicts = (input.conflicts ?? []).filter((c) => {
    const keep = c.orgId === input.orgId;
    if (!keep) crossOrgBlockedCount += 1;
    return keep;
  });

  function returnPerluData(reason: string): ManagerBriefResult {
    return {
      ok: false,
      status: 'perlu_data',
      reportKind,
      reportDate: input.reportDate,
      bodyText: reason,
      metrics: [],
      evidenceRefs: [],
      crossOrgBlockedCount,
    };
  }

  const totalSignalRows =
    projects.length +
    receivables.length +
    payables.length +
    attendance.length +
    tickets.length +
    conflicts.length;

  if (totalSignalRows === 0) {
    return returnPerluData(
      'Data operasional organisasi belum mencukupi untuk menyusun ringkasan; status perlu_data tanpa angka tebakan.',
    );
  }

  const metrics: ManagerBriefMetric[] = [];
  const projRefs = uniqueStrings(projects.map((p) => `planner_projects:${p.id}`));

  if (projects.length > 0) {
    let sumProgress = 0;
    let sumCash = 0;
    for (const p of projects) {
      if (!Number.isFinite(p.progressPct) || !Number.isFinite(p.cashBalanceRupiah)) {
        return returnPerluData(
          'Terdapat angka progres atau kas proyek tidak valid; status perlu_data tanpa angka tebakan.',
        );
      }
      sumProgress += p.progressPct;
      sumCash += toRupiah(p.cashBalanceRupiah);
    }
    const avgProgress = Math.round(sumProgress / projects.length);
    metrics.push(
      {
        key: 'active_projects',
        label: 'Proyek Aktif',
        value: projects.length,
        unit: 'proyek',
        evidenceRefs: projRefs,
      },
      {
        key: 'avg_progress_pct',
        label: 'Rata-rata Progres',
        value: avgProgress,
        unit: '%',
        evidenceRefs: projRefs,
      },
      {
        key: 'total_cash_rupiah',
        label: 'Total Kas Proyek',
        value: sumCash,
        unit: 'IDR',
        evidenceRefs: uniqueStrings(projects.map((p) => `planner_v_project_cash:${p.id}`)),
      },
    );
  }

  if (receivables.length > 0) {
    let openAr = 0;
    for (const r of receivables) {
      if (!Number.isFinite(r.amountRupiah) || !Number.isFinite(r.paidRupiah)) {
        return returnPerluData(
          'Terdapat nominal piutang tidak valid; status perlu_data tanpa angka tebakan.',
        );
      }
      if (r.status !== 'paid' && r.status !== 'lunas') {
        openAr += Math.max(0, toRupiah(r.amountRupiah) - toRupiah(r.paidRupiah));
      }
    }
    metrics.push({
      key: 'open_ar_rupiah',
      label: 'Piutang Terbuka',
      value: openAr,
      unit: 'IDR',
      evidenceRefs: uniqueStrings(receivables.map((r) => `planner_receivables:${r.id}`)),
    });
  }

  if (payables.length > 0) {
    let openAp = 0;
    for (const p of payables) {
      if (!Number.isFinite(p.amountRupiah) || !Number.isFinite(p.paidRupiah)) {
        return returnPerluData(
          'Terdapat nominal hutang vendor tidak valid; status perlu_data tanpa angka tebakan.',
        );
      }
      if (p.status !== 'paid' && p.status !== 'lunas') {
        openAp += Math.max(0, toRupiah(p.amountRupiah) - toRupiah(p.paidRupiah));
      }
    }
    metrics.push({
      key: 'open_ap_rupiah',
      label: 'Hutang Terbuka',
      value: openAp,
      unit: 'IDR',
      evidenceRefs: uniqueStrings(payables.map((p) => `planner_payables:${p.id}`)),
    });
  }

  if (attendance.length > 0) {
    metrics.push({
      key: 'workers_checked_in',
      label: 'Pekerja Hadir',
      value: new Set(attendance.map((a) => a.workerId)).size,
      unit: 'orang',
      evidenceRefs: uniqueStrings(attendance.map((a) => `planner_attendance_records:${a.id}`)),
    });
  }

  if (tickets.length > 0) {
    metrics.push({
      key: 'open_tickets_count',
      label: 'Tiket CS Terbuka',
      value: tickets.length,
      unit: 'tiket',
      evidenceRefs: uniqueStrings(tickets.map((t) => `planner_cs_tickets:${t.id}`)),
    });
  }

  if (conflicts.length > 0) {
    metrics.push({
      key: 'cross_specialist_conflicts',
      label: 'Konflik Lintas Divisi',
      value: conflicts.length,
      unit: 'item',
      evidenceRefs: uniqueStrings(conflicts.flatMap((c) => c.evidenceRefs)),
    });
  }

  const cleanQueueRefs = uniqueStrings(input.ownerQueueEvidenceRefs ?? []);
  if (isFiniteNonNeg(input.ownerQueueCount) && cleanQueueRefs.length > 0) {
    metrics.push({
      key: 'owner_queue_count',
      label: 'Antrean Keputusan Pemilik',
      value: Math.min(DEFAULT_MAX_OWNER_QUEUE_ITEMS, Math.floor(input.ownerQueueCount)),
      unit: 'item',
      evidenceRefs: cleanQueueRefs,
    });
  }

  if (reportKind === 'weekly_brief' && input.weeklyExtra) {
    const cleanWeeklyRefs = uniqueStrings(input.weeklyExtra.weeklyEvidenceRefs);
    if (
      cleanWeeklyRefs.length > 0 &&
      Number.isFinite(input.weeklyExtra.progressDeltaPct) &&
      Number.isFinite(input.weeklyExtra.weeklySpendRupiah)
    ) {
      metrics.push(
        {
          key: 'weekly_progress_delta',
          label: 'Kenaikan Progres Mingguan',
          value: Math.round(input.weeklyExtra.progressDeltaPct),
          unit: '%',
          evidenceRefs: cleanWeeklyRefs,
        },
        {
          key: 'weekly_spend_rupiah',
          label: 'Belanja Minggu Ini',
          value: toRupiah(input.weeklyExtra.weeklySpendRupiah),
          unit: 'IDR',
          evidenceRefs: cleanWeeklyRefs,
        },
      );
    }
  }

  const allRefs = uniqueStrings(metrics.flatMap((m) => m.evidenceRefs));
  if (metrics.length === 0 || allRefs.length === 0) {
    return returnPerluData(
      'Bukti data organisasi belum mencukupi untuk menyusun ringkasan; status perlu_data tanpa angka tebakan.',
    );
  }

  const summaryParts = metrics.map((m) =>
    m.unit === 'IDR'
      ? `${m.label} Rp ${m.value.toLocaleString('id-ID')}`
      : m.unit === '%'
        ? `${m.label} ${m.value}%`
        : `${m.label} ${m.value} ${m.unit}`,
  );
  const titlePrefix = reportKind === 'weekly_brief' ? 'Brief Mingguan' : 'Brief Pagi';
  const bodyText = `[${input.reportDate}] ${titlePrefix}: ${summaryParts.join(' | ')}.`;

  return {
    ok: true,
    status: 'ready',
    reportKind,
    reportDate: input.reportDate,
    bodyText,
    metrics,
    evidenceRefs: allRefs,
    crossOrgBlockedCount,
  };
}

/** Menghasilkan brief harian terikat evidence_refs (pengganti laporan placeholder statis lama). */
export function generateDailyBrief(input: ManagerBriefSnapshotInput): ManagerBriefResult {
  return buildBriefMetricsFromSnapshot(input, 'daily_brief');
}

/** Menghasilkan brief mingguan terikat evidence_refs beserta ringkasan tren 7 hari. */
export function generateWeeklyBrief(input: ManagerBriefSnapshotInput): ManagerBriefResult {
  return buildBriefMetricsFromSnapshot(input, 'weekly_brief');
}

export interface BriefEvidenceAuditResult {
  passed: boolean;
  isPlaceholder: boolean;
  metricsMissingEvidence: string[];
  orphanNumericClaims: string[];
  checkedNumericTokensCount: number;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Auditor ketat: menolak placeholder (substring), NaN/Infinity, ref spasi, tanggal liar, jam, singkatan (5jt), dan format titik ribuan palsu. */
export function auditBriefEvidenceIntegrity(brief: ManagerBriefResult): BriefEvidenceAuditResult {
  const lowerBody = brief.bodyText.toLowerCase();
  const isPlaceholder = lowerBody.includes(LEGACY_PLACEHOLDER_REPORT_BODY.toLowerCase());
  const hasNanOrInf = /\b(?:nan|infinity)\b/i.test(brief.bodyText);

  // Hapus HANYA tanggal laporan asli `[YYYY-MM-DD]`; tanggal karangan tetap dianggap orphan token.
  const dateHeaderPattern = brief.reportDate
    ? new RegExp(`\\[${escapeRegExp(brief.reportDate)}\\]`, 'g')
    : null;
  const bodyWithoutHeaderDate = dateHeaderPattern
    ? brief.bodyText.replace(dateHeaderPattern, ' ')
    : brief.bodyText;

  const suspectNonStandardTokens: string[] = [];
  if (hasNanOrInf) {
    suspectNonStandardTokens.push('NaN/Infinity');
  }
  const abbrevMatches = bodyWithoutHeaderDate.match(/-?\d+(?:[.,]\d+)?(?:jt|juta|rb|ribu|k|m)\b/gi) ?? [];
  const timeMatches = bodyWithoutHeaderDate.match(/\b\d{1,2}:\d{2}\b/g) ?? [];
  suspectNonStandardTokens.push(...abbrevMatches, ...timeMatches);

  const numericMatches = bodyWithoutHeaderDate.match(/-?\d(?:[\d.,]*\d)?/g) ?? [];

  if (!brief.ok) {
    const allOrphans = Array.from(new Set([...suspectNonStandardTokens, ...numericMatches]));
    return {
      passed: !isPlaceholder && !hasNanOrInf && allOrphans.length === 0 && brief.metrics.length === 0,
      isPlaceholder,
      metricsMissingEvidence: [],
      orphanNumericClaims: allOrphans,
      checkedNumericTokensCount: allOrphans.length,
    };
  }

  const metricsMissingEvidence = brief.metrics
    .filter((m) => uniqueStrings(m.evidenceRefs).length === 0 || !Number.isFinite(m.value))
    .map((m) => m.key);

  const allowedExactRepresentations = new Set<string>();
  for (const m of brief.metrics) {
    if (uniqueStrings(m.evidenceRefs).length === 0 || !Number.isFinite(m.value)) continue;
    const rounded = Math.round(m.value);
    allowedExactRepresentations.add(String(rounded));
    allowedExactRepresentations.add(rounded.toLocaleString('id-ID'));
    allowedExactRepresentations.add(String(m.value));
  }

  const orphanNumericClaims = [...suspectNonStandardTokens];
  for (const tok of numericMatches) {
    if (!allowedExactRepresentations.has(tok)) {
      orphanNumericClaims.push(tok);
    }
  }

  const validTopLevelRefs = uniqueStrings(brief.evidenceRefs);

  return {
    passed:
      !isPlaceholder &&
      !hasNanOrInf &&
      validTopLevelRefs.length >= 1 &&
      metricsMissingEvidence.length === 0 &&
      orphanNumericClaims.length === 0,
    isPlaceholder,
    metricsMissingEvidence,
    orphanNumericClaims,
    checkedNumericTokensCount: numericMatches.length + suspectNonStandardTokens.length,
  };
}
