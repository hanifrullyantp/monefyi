import {
  BUSINESS_HEALTH_FORMULA,
  computeFindingsReconciliation,
  DOMAIN_LABELS,
  IMPACT_KIND_META,
  resolveDetectorImpactKind,
  runBusinessAudit,
  summarizeImpactByKind,
  type AuditFindingDraft,
  type BusinessAuditSnapshot,
  type BusinessHealthReport,
  type CandidateDetectorProposal,
  type FindingsReconciliationResult,
  type ImpactKind,
  type OperationalDomain,
  type PriorityTier,
} from '@agent-core/businessAuditor';
import {
  applyStepDirectiveAndComputeDiff,
  buildPlanFromFindings,
  coreIdToOwnerAgent,
  OWNER_AGENT_LABELS,
  ownerAgentToCoreId,
  PLAN_REQUEST_BUDGET,
  type FixClass,
  type KanbanColumn,
  type OwnerAgentKey,
  type PlanStage,
  type PlanStatus,
  type RootCauseCluster,
  type StepRisk,
  type StepStatus,
  type UntouchedItem,
} from '@agent-core/planOrchestrator';
import { supabase } from '../lib/supabase';
import type { Project } from '../store/appStore';

export type ClusterDecisionOption = 'A' | 'B' | 'C' | 'D';

export type ClusterChoiceEntry = {
  option: ClusterDecisionOption;
  ignoreReason?: string | null;
  directive?: string | null;
  updatedBy?: string | null;
  updatedAt?: string | null;
};

export type AgentFindingRecord = {
  id: string;
  orgId: string;
  domain: string;
  detector: string;
  severity: AuditFindingDraft['severity'];
  title: string;
  description: string;
  rupiahImpact: number;
  impactKind: ImpactKind;
  entityType: string;
  entityId: string;
  entityDisplayName: string;
  eventDate: string | null;
  ageDays: number;
  reasonFlagged: string;
  suggestedFix: string;
  appRoute: string;
  priorityTier: PriorityTier;
  planId: string | null;
  evidenceRefs: string[];
  metadata: Record<string, unknown>;
  dedupeKey: string;
  status: 'baru' | 'ditriase' | 'dalam_rencana' | 'dikerjakan' | 'selesai' | 'diabaikan' | 'dieskalasi';
  rootCauseKey: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  resolvedAt: string | null;
};

export type AgentNoticeRecord = {
  id: string;
  orgId: string;
  kind: string;
  severity: AuditFindingDraft['severity'];
  title: string;
  summary: string;
  findingCount: number;
  rupiahImpact: number;
  healthScore: number | null;
  affectedDomains: OperationalDomain[];
  planId: string | null;
  status: 'baru' | 'dilihat' | 'ditunda' | 'diproses' | 'ditutup';
  snoozedUntil: string | null;
  dedupeKey: string;
  createdAt: string;
  updatedAt: string;
};

export type DomainTargetRecord = {
  domain: OperationalDomain;
  currentScore: number | null;
  targetScore: number | null;
};

export type AgentPlanRecord = {
  id: string;
  orgId: string;
  version: number;
  parentPlanId: string | null;
  title: string;
  status: PlanStatus;
  trigger: 'klik_pemilik' | 'jadwal' | 'notifikasi' | 'revisi_chat';
  currentStage: PlanStage | string;
  summary: string;
  healthBefore: number | null;
  healthAfter: number | null;
  modelUsed: string | null;
  tokens: number;
  cost: number;
  requestCount: number;
  requestBudget: number;
  createdBy: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  stalledReason: string | null;
  stageStartedAt: string | null;
  lastHeartbeatAt: string | null;
  reconciliation: FindingsReconciliationResult | null;
  clusterChoices: Record<string, ClusterChoiceEntry>;
  analysis: {
    healthBeforeBreakdown?: BusinessHealthReport;
    healthAfterBreakdown?: BusinessHealthReport;
    clusters?: RootCauseCluster[];
    untouchedItems?: UntouchedItem[];
    domainTargets?: DomainTargetRecord[];
    candidateDetectors?: CandidateDetectorProposal[];
    projectedTotalScore?: number | null;
    revisionInstruction?: string;
    [key: string]: unknown;
  };
};

export type AgentPlanStepRecord = {
  id: string;
  orgId: string;
  planId: string;
  seq: number;
  ownerAgent: OwnerAgentKey;
  domain: OperationalDomain | string;
  title: string;
  description: string;
  findingIds: string[];
  fixClass: FixClass;
  risk: StepRisk;
  rupiahImpact: number;
  toolName: string | null;
  intent: string | null;
  params: Record<string, unknown>;
  dependsOn: string[];
  verification: string | null;
  rollbackNote: string | null;
  status: StepStatus;
  requiresApproval: boolean;
  directive: string | null;
  previousSnapshot: Record<string, unknown> | null;
  kanbanColumn: KanbanColumn;
  result: Record<string, unknown> | null;
  reversibleActionId: string | null;
  evidenceRefs: string[];
  idempotencyKey: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  executedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AgentPlanEventRecord = {
  id: string;
  orgId: string;
  planId: string;
  stepId: string | null;
  stage: string;
  message: string;
  level: 'info' | 'sukses' | 'peringatan' | 'galat';
  payload: Record<string, unknown>;
  createdAt: string;
};

export type SystemLimitationRecord = {
  id: string;
  orgId: string;
  planId: string | null;
  ownerAgent: OwnerAgentKey;
  domain: string;
  feature: string;
  hambatan: string;
  penyebab: string;
  usulan: string;
  contohTemuan: string[];
  jumlahTerdampak: number;
  severity: 'kritis' | 'tinggi' | 'sedang' | 'rendah';
  status: 'baru' | 'ditinjau' | 'diterima' | 'ditolak' | 'selesai';
  reviewerNote: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  dedupeKey: string;
  createdAt: string;
  updatedAt: string;
};

export type OrchestratorOverviewData = {
  notice: AgentNoticeRecord | null;
  health: BusinessHealthReport | null;
  plans: AgentPlanRecord[];
  activePlan: AgentPlanRecord | null;
  steps: AgentPlanStepRecord[];
  events: AgentPlanEventRecord[];
  findings: AgentFindingRecord[];
  limitations: SystemLimitationRecord[];
};

export type PlanAgentProgressSummary = {
  agent: OwnerAgentKey;
  label: string;
  total: number;
  done: number;
  waitingApproval: number;
  failed: number;
  running: number;
};

export type SafeKanbanMoveResult =
  | { allowed: true; targetStatus?: StepStatus; reason?: string }
  | { allowed: false; reason: string };

/**
 * Validasi aturan keamanan perpindahan kartu Kanban pada Popup Agen (D4).
 * Worker tidak bisa menyetujui atau memaksa selesai; Kelas B & 29 intent terkunci
 * tidak dapat melewati `menunggu_persetujuan` tanpa persetujuan pemilik.
 */
export function validateKanbanTransition(
  step: Pick<AgentPlanStepRecord, 'fixClass' | 'status' | 'kanbanColumn' | 'approvedBy'> & {
    risk?: AgentPlanStepRecord['risk'];
  },
  targetColumn: KanbanColumn,
  userRole: string,
): SafeKanbanMoveResult {
  if (step.kanbanColumn === targetColumn) {
    return { allowed: true };
  }
  if (step.status === 'selesai' || step.status === 'ditolak' || step.status === 'diurungkan') {
    return {
      allowed: false,
      reason: `Langkah berstatus "${step.status}" terkunci dan tidak dapat dipindahkan manual.`,
    };
  }
  if (targetColumn === 'dikerjakan' || targetColumn === 'selesai') {
    return {
      allowed: false,
      reason: 'Kolom Dikerjakan & Selesai hanya diperbarui otomatis oleh eksekutor server setelah verifikasi.',
    };
  }
  if (step.fixClass === 'D_keterbatasan_sistem') {
    return {
      allowed: false,
      reason: 'Langkah Kelas D terikat pada antrean Keluhan Sistem, bukan antrean eksekusi agen.',
    };
  }
  if (targetColumn === 'direncanakan') {
    if (step.risk === 'kritis' && userRole !== 'owner') {
      return {
        allowed: false,
        reason: 'Langkah kritis / 29 intent terlarang hanya boleh disetujui langsung oleh Owner.',
      };
    }
    if (step.fixClass === 'B_draf_persetujuan' && userRole !== 'owner' && userRole !== 'manager') {
      return {
        allowed: false,
        reason: 'Persetujuan langkah Kelas B membutuhkan otorisasi owner/manager.',
      };
    }
    return { allowed: true, targetStatus: 'disetujui', reason: 'Disetujui masuk antrean eksekusi.' };
  }
  if (targetColumn === 'menunggu_persetujuan') {
    return { allowed: true, targetStatus: 'diusulkan', reason: 'Dikembalikan ke antrean tinjauan.' };
  }
  if (targetColumn === 'gagal_dibatalkan') {
    return { allowed: true, targetStatus: 'ditolak', reason: 'Ditandai ditolak dari antrean.' };
  }
  return {
    allowed: false,
    reason: 'Perpindahan ke kolom ini tidak diizinkan demi menjaga urutan ketergantungan rencana.',
  };
}

export function summarizePlanByAgents(steps: readonly AgentPlanStepRecord[]): PlanAgentProgressSummary[] {
  const agents: OwnerAgentKey[] = ['manager', 'proyek', 'keuangan', 'sdm', 'purchasing', 'cs'];
  return agents.map((agent) => {
    const owned = steps.filter((s) => s.ownerAgent === agent);
    return {
      agent,
      label: OWNER_AGENT_LABELS[agent],
      total: owned.length,
      done: owned.filter((s) => s.status === 'selesai').length,
      waitingApproval: owned.filter((s) => s.status === 'diusulkan' && s.fixClass !== 'D_keterbatasan_sistem').length,
      failed: owned.filter((s) => s.status === 'gagal').length,
      running: owned.filter((s) => s.status === 'berjalan' || s.status === 'antre' || s.status === 'disetujui').length,
    };
  });
}

export {
  BUSINESS_HEALTH_FORMULA,
  computeFindingsReconciliation,
  coreIdToOwnerAgent,
  DOMAIN_LABELS,
  IMPACT_KIND_META,
  OWNER_AGENT_LABELS,
  ownerAgentToCoreId,
  PLAN_REQUEST_BUDGET,
  resolveDetectorImpactKind,
  summarizeImpactByKind,
};

function mapNoticeRow(r: Record<string, unknown>): AgentNoticeRecord {
  return {
    id: String(r.id || ''),
    orgId: String(r.org_id || ''),
    kind: String(r.kind || 'data_tidak_rapi'),
    severity: (r.severity as AgentNoticeRecord['severity']) || 'sedang',
    title: String(r.title || ''),
    summary: String(r.summary || ''),
    findingCount: Number(r.finding_count ?? 0) || 0,
    rupiahImpact: Number(r.rupiah_impact ?? 0) || 0,
    healthScore: r.health_score != null ? Number(r.health_score) : null,
    affectedDomains: Array.isArray(r.affected_domains) ? (r.affected_domains as OperationalDomain[]) : [],
    planId: r.plan_id ? String(r.plan_id) : null,
    status: (r.status as AgentNoticeRecord['status']) || 'baru',
    snoozedUntil: r.snoozed_until ? String(r.snoozed_until) : null,
    dedupeKey: String(r.dedupe_key || ''),
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || ''),
  };
}

function mapPlanRow(r: Record<string, unknown>): AgentPlanRecord {
  const rawAnalysis = (r.analysis ?? {}) as Record<string, unknown>;
  return {
    id: String(r.id || ''),
    orgId: String(r.org_id || ''),
    version: Number(r.version ?? 1) || 1,
    parentPlanId: r.parent_plan_id ? String(r.parent_plan_id) : null,
    title: String(r.title || ''),
    status: (r.status as PlanStatus) || 'menyusun',
    trigger: (r.trigger as AgentPlanRecord['trigger']) || 'klik_pemilik',
    currentStage: String(r.current_stage || 'pindai'),
    summary: String(r.summary || ''),
    healthBefore: r.health_before != null ? Number(r.health_before) : null,
    healthAfter: r.health_after != null ? Number(r.health_after) : null,
    modelUsed: r.model_used ? String(r.model_used) : null,
    tokens: Number(r.tokens ?? 0) || 0,
    cost: Number(r.cost ?? 0) || 0,
    requestCount: Number(r.request_count ?? 0) || 0,
    requestBudget: Number(r.request_budget ?? PLAN_REQUEST_BUDGET) || PLAN_REQUEST_BUDGET,
    createdBy: r.created_by ? String(r.created_by) : null,
    approvedBy: r.approved_by ? String(r.approved_by) : null,
    approvedAt: r.approved_at ? String(r.approved_at) : null,
    startedAt: r.started_at ? String(r.started_at) : null,
    finishedAt: r.finished_at ? String(r.finished_at) : null,
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || ''),
    stalledReason: r.stalled_reason ? String(r.stalled_reason) : null,
    stageStartedAt: r.stage_started_at ? String(r.stage_started_at) : null,
    lastHeartbeatAt: r.last_heartbeat_at ? String(r.last_heartbeat_at) : null,
    reconciliation: (r.reconciliation as FindingsReconciliationResult | null) ?? null,
    clusterChoices: ((r.cluster_choices ?? {}) as Record<string, ClusterChoiceEntry>),
    analysis: {
      ...rawAnalysis,
      healthBeforeBreakdown: (rawAnalysis.health_before_breakdown ?? rawAnalysis.healthBeforeBreakdown) as BusinessHealthReport | undefined,
      healthAfterBreakdown: (rawAnalysis.health_after_breakdown ?? rawAnalysis.healthAfterBreakdown) as BusinessHealthReport | undefined,
      clusters: Array.isArray(rawAnalysis.clusters) ? (rawAnalysis.clusters as RootCauseCluster[]) : [],
      projectedTotalScore:
        typeof rawAnalysis.projected_total_score === 'number'
          ? rawAnalysis.projected_total_score
          : typeof rawAnalysis.projectedTotalScore === 'number'
            ? rawAnalysis.projectedTotalScore
            : null,
      untouchedItems: Array.isArray(rawAnalysis.untouched_items)
        ? (rawAnalysis.untouched_items as UntouchedItem[])
        : Array.isArray(rawAnalysis.untouchedItems)
          ? (rawAnalysis.untouchedItems as UntouchedItem[])
          : [],
      domainTargets: Array.isArray(rawAnalysis.domain_targets)
        ? (rawAnalysis.domain_targets as DomainTargetRecord[])
        : Array.isArray(rawAnalysis.domainTargets)
          ? (rawAnalysis.domainTargets as DomainTargetRecord[])
          : [],
      candidateDetectors: Array.isArray(rawAnalysis.candidate_detectors)
        ? (rawAnalysis.candidate_detectors as CandidateDetectorProposal[])
        : Array.isArray(rawAnalysis.candidateDetectors)
          ? (rawAnalysis.candidateDetectors as CandidateDetectorProposal[])
          : [],
      revisionInstruction:
        typeof rawAnalysis.revision_instruction === 'string'
          ? rawAnalysis.revision_instruction
          : undefined,
    },
  };
}

function mapStepRow(r: Record<string, unknown>): AgentPlanStepRecord {
  return {
    id: String(r.id || ''),
    orgId: String(r.org_id || ''),
    planId: String(r.plan_id || ''),
    seq: Number(r.seq ?? 0) || 0,
    ownerAgent: coreIdToOwnerAgent(String(r.owner_agent || 'manager')),
    domain: String(r.domain || 'kualitas_data'),
    title: String(r.title || ''),
    description: String(r.description || ''),
    findingIds: Array.isArray(r.finding_ids) ? r.finding_ids.map(String) : [],
    fixClass: (r.fix_class as FixClass) || 'C_tanya_manusia',
    risk: (r.risk as StepRisk) || 'sedang',
    rupiahImpact: Number(r.rupiah_impact ?? 0) || 0,
    toolName: r.tool_name ? String(r.tool_name) : null,
    intent: r.intent ? String(r.intent) : null,
    params: (r.params ?? {}) as Record<string, unknown>,
    dependsOn: Array.isArray(r.depends_on) ? r.depends_on.map(String) : [],
    verification: r.verification ? String(r.verification) : null,
    rollbackNote: r.rollback_note ? String(r.rollback_note) : null,
    status: (r.status as StepStatus) || 'diusulkan',
    requiresApproval: r.requires_approval !== false,
    directive: r.directive ? String(r.directive) : null,
    previousSnapshot: (r.previous_snapshot as Record<string, unknown> | null) ?? null,
    kanbanColumn: (r.kanban_column as KanbanColumn) || 'direncanakan',
    result: (r.result as Record<string, unknown> | null) ?? null,
    reversibleActionId: r.reversible_action_id ? String(r.reversible_action_id) : null,
    evidenceRefs: Array.isArray(r.evidence_refs) ? r.evidence_refs.map(String) : [],
    idempotencyKey: r.idempotency_key ? String(r.idempotency_key) : null,
    approvedBy: r.approved_by ? String(r.approved_by) : null,
    approvedAt: r.approved_at ? String(r.approved_at) : null,
    executedAt: r.executed_at ? String(r.executed_at) : null,
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || ''),
  };
}

function mapEventRow(r: Record<string, unknown>): AgentPlanEventRecord {
  return {
    id: String(r.id || ''),
    orgId: String(r.org_id || ''),
    planId: String(r.plan_id || ''),
    stepId: r.step_id ? String(r.step_id) : null,
    stage: String(r.stage || 'pindai'),
    message: String(r.message || ''),
    level: (r.level as AgentPlanEventRecord['level']) || 'info',
    payload: (r.payload ?? {}) as Record<string, unknown>,
    createdAt: String(r.created_at || ''),
  };
}

function mapFindingRow(r: Record<string, unknown>): AgentFindingRecord {
  const detector = String(r.detector || '');
  const severity = (r.severity as AgentFindingRecord['severity']) || 'sedang';
  const domain = String(r.domain || '');
  const entityId = String(r.entity_id || '');
  return {
    id: String(r.id || ''),
    orgId: String(r.org_id || ''),
    domain,
    detector,
    severity,
    title: String(r.title || ''),
    description: String(r.description || ''),
    rupiahImpact: Number(r.rupiah_impact ?? 0) || 0,
    impactKind: (r.impact_kind as ImpactKind) || resolveDetectorImpactKind(detector),
    entityType: String(r.entity_type || ''),
    entityId,
    entityDisplayName: r.entity_display_name ? String(r.entity_display_name) : entityId,
    eventDate: r.event_date ? String(r.event_date) : null,
    ageDays: Math.max(0, Number(r.age_days ?? 0) || 0),
    reasonFlagged: r.reason_flagged ? String(r.reason_flagged) : String(r.description || ''),
    suggestedFix: r.suggested_fix ? String(r.suggested_fix) : 'Periksa catatan terkait pada halaman modul.',
    appRoute: r.app_route ? String(r.app_route) : '/app?tab=home',
    priorityTier:
      (r.priority_tier as PriorityTier) ||
      (severity === 'kritis' || severity === 'tinggi'
        ? 'mendesak'
        : severity === 'rendah' || severity === 'info'
          ? 'catatan'
          : 'penting'),
    planId: r.plan_id ? String(r.plan_id) : null,
    evidenceRefs: Array.isArray(r.evidence_refs) ? r.evidence_refs.map(String) : [],
    metadata: (r.metadata ?? {}) as Record<string, unknown>,
    dedupeKey: String(r.dedupe_key || ''),
    status: (r.status as AgentFindingRecord['status']) || 'baru',
    rootCauseKey: r.root_cause_key ? String(r.root_cause_key) : null,
    firstSeenAt: String(r.first_seen_at || ''),
    lastSeenAt: String(r.last_seen_at || ''),
    resolvedAt: r.resolved_at ? String(r.resolved_at) : null,
  };
}

function mapLimitationRow(r: Record<string, unknown>): SystemLimitationRecord {
  return {
    id: String(r.id || ''),
    orgId: String(r.org_id || ''),
    planId: r.plan_id ? String(r.plan_id) : null,
    ownerAgent: coreIdToOwnerAgent(String(r.owner_agent || 'manager')),
    domain: String(r.domain || 'kualitas_data'),
    feature: String(r.feature || ''),
    hambatan: String(r.hambatan || ''),
    penyebab: String(r.penyebab || ''),
    usulan: String(r.usulan || ''),
    contohTemuan: Array.isArray(r.contoh_temuan) ? r.contoh_temuan.map(String) : [],
    jumlahTerdampak: Number(r.jumlah_terdampak ?? 1) || 1,
    severity: (r.severity as SystemLimitationRecord['severity']) || 'sedang',
    status: (r.status as SystemLimitationRecord['status']) || 'baru',
    reviewerNote: r.reviewer_note ? String(r.reviewer_note) : null,
    reviewedBy: r.reviewed_by ? String(r.reviewed_by) : null,
    reviewedAt: r.reviewed_at ? String(r.reviewed_at) : null,
    dedupeKey: String(r.dedupe_key || ''),
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || ''),
  };
}

// ---------- Demo State Simulator (Zero DB side-effect) ----------
export function createDemoAuditFixture(projects: Project[] = []): OrchestratorOverviewData {
  const todayIso = new Date().toISOString().slice(0, 10);
  const p1 = projects[0];
  const p2 = projects[1];
  const p1Id = p1?.id || 'demo-proj-1';
  const p2Id = p2?.id || 'demo-proj-2';
  const p1Name = p1?.name || 'Ruko Kemang Lt. 3';
  const p2Name = p2?.name || 'Interior Kitchen Set Menteng';

  const snapshot: BusinessAuditSnapshot = {
    orgId: 'demo',
    todayIso,
    projects: [
      {
        id: p1Id,
        name: p1Name,
        client_name: 'PT Kemang Jaya',
        planned_start: '2026-10-01',
        planned_end: '2026-11-20',
        status: 'active',
        progress_pct: 64,
        total_budget: 240_000_000,
        total_spent: 195_000_000,
        total_received: 160_000_000,
        updated_at: '2026-11-24T08:00:00Z',
      },
      {
        id: p2Id,
        name: p2Name,
        client_name: null,
        planned_start: '2026-11-10',
        planned_end: '2026-12-28',
        status: 'active',
        progress_pct: 32,
        total_budget: 85_000_000,
        total_spent: 22_000_000,
        total_received: 35_000_000,
        updated_at: '2026-12-06T08:00:00Z',
      },
    ],
    workItems: [
      {
        id: 'demo-wi-1',
        project_id: p1Id,
        name: 'Pasang plafon gypsum Lt. 3',
        planned_start: '2026-11-01',
        planned_end: '2026-11-22',
        weight: 0,
        progress_pct: 60,
        status: 'active',
      },
    ],
    rapItems: [
      { id: 'demo-rap-1', project_id: p1Id, name: 'Material Besi & Baja', quantity: 100, unit_price: 150_000 },
    ],
    costRealizations: [
      {
        id: 'demo-cost-1',
        project_id: p1Id,
        rap_item_id: 'demo-rap-1',
        date: '2026-11-15',
        description: 'Besi beton 12mm batch 1',
        total_amount: 18_500_000,
        receipt_url: '',
      },
      {
        id: 'demo-cost-2',
        project_id: p1Id,
        rap_item_id: null,
        date: '2026-11-18',
        description: 'Sewa scaffolding tambahan',
        total_amount: 7_200_000,
        receipt_url: 'https://example.com/nota-1.jpg',
      },
      {
        id: 'demo-cost-3',
        project_id: p1Id,
        rap_item_id: null,
        date: '2026-11-18',
        description: 'Sewa scaffolding tambahan',
        total_amount: 7_200_000,
        receipt_url: 'https://example.com/nota-1.jpg',
      },
    ],
    dailyLogs: [{ id: 'demo-log-1', project_id: p1Id, date: '2026-11-24', photo_urls: [] }],
    projectIncomes: [{ id: 'demo-inc-1', project_id: p1Id, date: '2026-11-02', amount: 150_000_000 }],
    receivables: [
      {
        id: 'demo-rec-1',
        debtor_name: 'PT Kemang Jaya (Termin 2)',
        debtor_project_id: p1Id,
        amount: 65_000_000,
        paid_amount: 0,
        due_date: '2026-11-15',
        status: 'unpaid',
        party_id: null,
      },
    ],
    payables: [],
    journalEntries: [{ id: 'demo-je-1', entry_date: '2026-11-18', description: 'Jurnal sample tidak seimbang' }],
    journalLines: [
      { id: 'demo-jl-1', journal_id: 'demo-je-1', account_id: 'demo-acc-1', debit: 5_000_000, credit: 0 },
      { id: 'demo-jl-2', journal_id: 'demo-je-1', account_id: 'demo-acc-1', debit: 0, credit: 4_500_000 },
    ],
    financeAccounts: [{ id: 'demo-acc-1', type: 'asset', name: 'Kas Operasional', current_balance: 145_000_000 }],
    opexRealizations: [],
    parties: [],
    orgMembers: [
      { id: 'demo-mem-1', user_id: 'demo-worker-1', role: 'worker', position: 'Mandor Sipil', phone: '', bank_account: '' },
    ],
    attendanceRecords: [
      { id: 'demo-att-1', user_id: 'demo-worker-1', type: 'checkin', recorded_at: '2026-11-28T08:05:00Z', is_offsite: false },
    ],
    payrollEntries: [],
    bonRequests: [{ id: 'demo-bon-1', user_id: 'demo-worker-1', amount: 2_500_000, status: 'pending', created_at: '2026-11-20' }],
    purchaseRequisitions: [],
    purchaseOrders: [],
    purchaseReceipts: [],
    clientPortalTokens: [
      { id: 'demo-tok-1', project_id: p1Id, client_name: 'PT Kemang Jaya', expires_at: '2026-11-01', revoked_at: null },
    ],
    csTickets: [],
    estimations: [],
  };

  const audit = runBusinessAudit(snapshot, { killSwitch: false });
  const nowIso = new Date().toISOString();
  const built = buildPlanFromFindings({ findings: audit.findings, health: audit.health, role: 'owner' });

  const planId = 'demo-plan-v1';
  const findings: AgentFindingRecord[] = audit.findings.map((f, i) => ({
    id: `demo-finding-${i + 1}`,
    orgId: 'demo',
    domain: f.domain,
    detector: f.detector,
    severity: f.severity,
    title: f.title,
    description: f.description,
    rupiahImpact: f.rupiahImpact,
    impactKind: f.impactKind ?? resolveDetectorImpactKind(f.detector),
    entityType: f.entityType,
    entityId: f.entityId,
    entityDisplayName: f.entityDisplayName ?? f.entityId,
    eventDate: f.eventDate ?? null,
    ageDays: f.ageDays ?? 0,
    reasonFlagged: f.reasonFlagged ?? f.description,
    suggestedFix: f.suggestedFix ?? 'Periksa catatan terkait.',
    appRoute: f.appRoute ?? '/app?tab=home',
    priorityTier: f.priorityTier ?? 'penting',
    planId,
    evidenceRefs: f.evidenceRefs,
    metadata: f.metadata ?? {},
    dedupeKey: f.dedupeKey,
    status: 'dalam_rencana',
    rootCauseKey: f.rootCauseKey,
    firstSeenAt: nowIso,
    lastSeenAt: nowIso,
    resolvedAt: null,
  }));

  const steps: AgentPlanStepRecord[] = built.steps.map((s) => ({
    id: `demo-step-${s.seq}`,
    orgId: 'demo',
    planId,
    seq: s.seq,
    ownerAgent: s.ownerAgent,
    domain: s.domain,
    title: s.title,
    description: s.description,
    findingIds: s.findingKeys,
    fixClass: s.fixClass,
    risk: s.risk,
    rupiahImpact: s.rupiahImpact,
    toolName: s.toolName,
    intent: s.intent,
    params: s.params,
    dependsOn: s.dependsOnSeqs.map((d) => `demo-step-${d}`),
    verification: s.verification,
    rollbackNote: s.rollbackNote,
    status: s.status,
    requiresApproval: s.requiresApproval,
    directive: null,
    previousSnapshot: null,
    kanbanColumn: s.kanbanColumn,
    result: null,
    reversibleActionId: null,
    evidenceRefs: s.evidenceRefs,
    idempotencyKey: `demo:${planId}:seq:${s.seq}`,
    approvedBy: null,
    approvedAt: null,
    executedAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  }));

  const limitations: SystemLimitationRecord[] = built.limitations.map((l, i) => ({
    id: `demo-lim-${i + 1}`,
    orgId: 'demo',
    planId,
    ownerAgent: l.ownerAgent,
    domain: l.domain,
    feature: l.feature,
    hambatan: l.hambatan,
    penyebab: l.penyebab,
    usulan: l.usulan,
    contohTemuan: l.contohTemuan,
    jumlahTerdampak: l.jumlahTerdampak,
    severity: l.severity,
    status: 'baru',
    reviewerNote: null,
    reviewedBy: null,
    reviewedAt: null,
    dedupeKey: l.dedupeKey,
    createdAt: nowIso,
    updatedAt: nowIso,
  }));

  const notice: AgentNoticeRecord = {
    id: 'demo-notice-1',
    orgId: 'demo',
    kind: 'data_tidak_rapi',
    severity: audit.notice.severity,
    title: audit.notice.title,
    summary: audit.notice.summary,
    findingCount: audit.notice.findingCount,
    rupiahImpact: audit.notice.rupiahImpact,
    healthScore: audit.notice.healthScore,
    affectedDomains: audit.notice.affectedDomains,
    planId,
    status: 'baru',
    snoozedUntil: null,
    dedupeKey: audit.notice.dedupeKey,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const activePlan: AgentPlanRecord = {
    id: planId,
    orgId: 'demo',
    version: 1,
    parentPlanId: null,
    title: `Rencana Orkestrasi Perbaikan Demo (${audit.findings.length} temuan)`,
    status: 'menunggu_persetujuan',
    trigger: 'klik_pemilik',
    currentStage: 'finalisasi',
    summary: `Simulasi Demo dari ${built.clusters.length} akar masalah: ${steps.filter((s) => s.fixClass === 'A_otomatis_reversible').length} Kelas A, ${steps.filter((s) => s.fixClass === 'B_draf_persetujuan').length} Kelas B, ${steps.filter((s) => s.fixClass === 'C_tanya_manusia').length} Kelas C, ${limitations.length} Keluhan Sistem (Kelas D).`,
    healthBefore: audit.health.totalScore,
    healthAfter: null,
    modelUsed: 'google/gemma-3-27b-it:free (Simulasi Demo)',
    tokens: 0,
    cost: 0,
    requestCount: 0,
    requestBudget: PLAN_REQUEST_BUDGET,
    createdBy: 'demo-owner',
    approvedBy: null,
    approvedAt: null,
    startedAt: nowIso,
    finishedAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
    stalledReason: null,
    stageStartedAt: nowIso,
    lastHeartbeatAt: nowIso,
    reconciliation: computeFindingsReconciliation({
      findings: audit.findings,
      clustersCountBySum: built.clusters.reduce((s, c) => s + c.findingCount, 0),
      listRowCount: findings.length,
      domainBreakdown: audit.health.domains,
    }),
    clusterChoices: {},
    analysis: {
      healthBeforeBreakdown: audit.health,
      clusters: built.clusters,
      untouchedItems: built.untouchedItems,
      domainTargets: built.domainTargets,
      projectedTotalScore: built.projectedTotalScore,
      candidateDetectors: audit.candidateDetectors,
    },
  };

  const events: AgentPlanEventRecord[] = [
    {
      id: 'demo-ev-1',
      orgId: 'demo',
      planId,
      stepId: null,
      stage: 'pindai',
      message: `Pindai deterministik selesai: ${audit.findings.length} temuan ditemukan (Skor Kerapian ${audit.health.totalScore}/100).`,
      level: 'sukses',
      payload: {},
      createdAt: nowIso,
    },
    {
      id: 'demo-ev-2',
      orgId: 'demo',
      planId,
      stepId: null,
      stage: 'finalisasi',
      message: `Rencana v1 siap ditinjau pemilik (${steps.length} langkah lintas 6 agen).`,
      level: 'info',
      payload: {},
      createdAt: nowIso,
    },
  ];

  return {
    notice,
    health: audit.health,
    plans: [activePlan],
    activePlan,
    steps,
    events,
    findings,
    limitations,
  };
}

async function fetchClientChunks<T>(
  ids: string[],
  chunkSize: number,
  loader: (chunk: string[]) => Promise<T[]>,
): Promise<T[]> {
  if (ids.length === 0) return [];
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += chunkSize) {
    const rows = await loader(ids.slice(i, i + chunkSize));
    out.push(...rows);
  }
  return out;
}

async function safeQueryRows(
  queryPromise: PromiseLike<{ data: unknown[] | null; error: unknown }>,
): Promise<Record<string, unknown>[]> {
  try {
    const res = await queryPromise;
    return Array.isArray(res.data) ? (res.data as Record<string, unknown>[]) : [];
  } catch {
    return [];
  }
}

export async function runLiveClientBusinessAudit(orgId: string): Promise<{
  health: BusinessHealthReport;
  notice: AgentNoticeRecord | null;
  findings: AgentFindingRecord[];
  activeDomainCount: number;
}> {
  const [
    projects,
    receivables,
    payables,
    journalEntries,
    financeAccounts,
    opexRealizations,
    parties,
    orgMembers,
    attendanceRecords,
    payrollEntries,
    bonRequests,
    purchaseRequisitions,
    purchaseOrders,
    purchaseReceipts,
    clientPortalTokens,
    csTickets,
    estimations,
    inventoryItems,
  ] = await Promise.all([
    safeQueryRows(
      supabase
        .from('planner_projects')
        .select('id, name, client_name, planned_start, planned_end, actual_start, actual_end, status, progress_pct, total_budget, total_spent, total_received, finance_status, updated_at, deleted_at')
        .eq('org_id', orgId)
        .is('deleted_at', null)
        .order('updated_at', { ascending: false })
        .limit(200),
    ),
    safeQueryRows(
      supabase
        .from('planner_receivables')
        .select('id, debtor_name, debtor_project_id, amount, paid_amount, due_date, status, party_id')
        .eq('org_id', orgId)
        .limit(400),
    ),
    safeQueryRows(
      supabase
        .from('planner_payables')
        .select('id, creditor_name, creditor_project_id, amount, paid_amount, due_date, status, party_id')
        .eq('org_id', orgId)
        .limit(400),
    ),
    safeQueryRows(
      supabase
        .from('planner_journal_entries')
        .select('id, entry_date, description, reference_type, total_amount, source')
        .eq('org_id', orgId)
        .order('created_at', { ascending: false })
        .limit(300),
    ),
    safeQueryRows(
      supabase
        .from('planner_finance_accounts')
        .select('id, type, category, name, current_balance, is_active')
        .eq('org_id', orgId)
        .limit(200),
    ),
    safeQueryRows(
      supabase
        .from('planner_opex_realizations')
        .select('id, category_id, paid_date, amount, attachment_url, notes')
        .eq('org_id', orgId)
        .order('paid_date', { ascending: false })
        .limit(300),
    ),
    safeQueryRows(
      supabase
        .from('planner_parties')
        .select('id, display_name, normalized_name, kind')
        .eq('org_id', orgId)
        .limit(400),
    ),
    safeQueryRows(
      supabase
        .from('planner_org_members')
        .select('id, user_id, role, status, position, phone, bank_account, last_active_at, joined_at, removed_at')
        .eq('org_id', orgId)
        .is('removed_at', null)
        .limit(200),
    ),
    safeQueryRows(
      supabase
        .from('planner_attendance_records')
        .select('id, user_id, type, recorded_at, project_id, is_offsite, geofence_status')
        .eq('org_id', orgId)
        .order('recorded_at', { ascending: false })
        .limit(500),
    ),
    safeQueryRows(
      supabase
        .from('planner_payroll_entries')
        .select('id, user_id, period_month, days_present, base_amount, bonus_amount, deduction_amount, net_amount, status')
        .eq('org_id', orgId)
        .order('period_month', { ascending: false })
        .limit(200),
    ),
    safeQueryRows(
      supabase
        .from('planner_bon_requests')
        .select('id, user_id, amount, status, created_at, payroll_entry_id, journal_entry_id')
        .eq('org_id', orgId)
        .limit(200),
    ),
    safeQueryRows(
      supabase
        .from('planner_purchase_requisitions')
        .select('id, project_id, pr_number, estimated_total, status, created_at')
        .eq('org_id', orgId)
        .limit(300),
    ),
    safeQueryRows(
      supabase
        .from('planner_purchase_orders')
        .select('id, project_id, rap_item_id, vendor_party_id, vendor_name, po_number, total_amount, rap_budget_amount, status, created_at')
        .eq('org_id', orgId)
        .limit(300),
    ),
    safeQueryRows(
      supabase
        .from('planner_purchase_receipts')
        .select('id, po_id, received_qty, accepted_qty, delivery_note_ref, photo_path')
        .eq('org_id', orgId)
        .limit(300),
    ),
    safeQueryRows(
      supabase
        .from('planner_client_portal_tokens')
        .select('id, project_id, client_name, expires_at, revoked_at, created_at')
        .eq('org_id', orgId)
        .limit(200),
    ),
    safeQueryRows(
      supabase
        .from('planner_cs_tickets')
        .select('id, project_id, ticket_number, priority, status, client_name, created_at, updated_at')
        .eq('org_id', orgId)
        .limit(300),
    ),
    safeQueryRows(
      supabase
        .from('planner_estimations')
        .select('id, code, title, customer_name, total_selling_price, discount_amount, tax_pct, status, updated_at, deleted_at')
        .eq('org_id', orgId)
        .is('deleted_at', null)
        .order('updated_at', { ascending: false })
        .limit(200),
    ),
    safeQueryRows(
      supabase
        .from('planner_inventory_items')
        .select('id, name, qty, min_stock')
        .eq('org_id', orgId)
        .limit(300),
    ),
  ]);

  const projectIds = projects.map((p) => String(p.id)).filter(Boolean);
  const journalIds = journalEntries.map((j) => String(j.id)).filter(Boolean);

  const [workItems, rapItems, costRealizations, dailyLogs, projectIncomes, journalLines] = await Promise.all([
    fetchClientChunks(projectIds, 50, (ids) =>
      safeQueryRows(
        supabase
          .from('planner_work_items')
          .select('id, project_id, name, planned_start, planned_end, weight, progress_pct, status, assigned_member_id, updated_at')
          .in('project_id', ids)
          .limit(800),
      ),
    ),
    fetchClientChunks(projectIds, 50, (ids) =>
      safeQueryRows(
        supabase
          .from('planner_rap_items')
          .select('id, project_id, name, quantity, unit_price, is_critical')
          .in('project_id', ids)
          .limit(1000),
      ),
    ),
    fetchClientChunks(projectIds, 50, (ids) =>
      safeQueryRows(
        supabase
          .from('planner_cost_realizations')
          .select('id, project_id, rap_item_id, date, description, quantity, unit_price, total_amount, receipt_url, supplier, party_id, status, journal_entry_id, deleted_at')
          .in('project_id', ids)
          .is('deleted_at', null)
          .limit(1000),
      ),
    ),
    fetchClientChunks(projectIds, 50, (ids) =>
      safeQueryRows(
        supabase
          .from('planner_daily_logs')
          .select('id, project_id, work_item_id, date, description, progress_increment, photo_urls')
          .in('project_id', ids)
          .limit(500),
      ),
    ),
    fetchClientChunks(projectIds, 50, (ids) =>
      safeQueryRows(
        supabase
          .from('planner_project_incomes')
          .select('id, project_id, date, amount, status, deleted_at')
          .in('project_id', ids)
          .is('deleted_at', null)
          .limit(500),
      ),
    ),
    fetchClientChunks(journalIds, 80, (ids) =>
      safeQueryRows(
        supabase
          .from('planner_journal_lines')
          .select('id, journal_id, account_id, debit, credit, project_id, party_id, needs_review')
          .in('journal_id', ids)
          .limit(1200),
      ),
    ),
  ]);

  const snapshot: BusinessAuditSnapshot = {
    orgId,
    todayIso: new Date().toISOString().slice(0, 10),
    projects: projects as BusinessAuditSnapshot['projects'],
    workItems: workItems as BusinessAuditSnapshot['workItems'],
    rapItems: rapItems as BusinessAuditSnapshot['rapItems'],
    costRealizations: costRealizations as BusinessAuditSnapshot['costRealizations'],
    dailyLogs: dailyLogs as BusinessAuditSnapshot['dailyLogs'],
    projectIncomes: projectIncomes as BusinessAuditSnapshot['projectIncomes'],
    receivables: receivables as BusinessAuditSnapshot['receivables'],
    payables: payables as BusinessAuditSnapshot['payables'],
    journalEntries: journalEntries as BusinessAuditSnapshot['journalEntries'],
    journalLines: journalLines as BusinessAuditSnapshot['journalLines'],
    financeAccounts: financeAccounts as BusinessAuditSnapshot['financeAccounts'],
    opexRealizations: opexRealizations as BusinessAuditSnapshot['opexRealizations'],
    parties: parties as BusinessAuditSnapshot['parties'],
    orgMembers: orgMembers as BusinessAuditSnapshot['orgMembers'],
    attendanceRecords: attendanceRecords as BusinessAuditSnapshot['attendanceRecords'],
    payrollEntries: payrollEntries as BusinessAuditSnapshot['payrollEntries'],
    bonRequests: bonRequests as BusinessAuditSnapshot['bonRequests'],
    purchaseRequisitions: purchaseRequisitions as BusinessAuditSnapshot['purchaseRequisitions'],
    purchaseOrders: purchaseOrders as BusinessAuditSnapshot['purchaseOrders'],
    purchaseReceipts: purchaseReceipts as BusinessAuditSnapshot['purchaseReceipts'],
    clientPortalTokens: clientPortalTokens as BusinessAuditSnapshot['clientPortalTokens'],
    csTickets: csTickets as BusinessAuditSnapshot['csTickets'],
    estimations: estimations as BusinessAuditSnapshot['estimations'],
    inventoryItems: inventoryItems as BusinessAuditSnapshot['inventoryItems'],
  };

  const audit = runBusinessAudit(snapshot, { killSwitch: false });
  const nowIso = new Date().toISOString();
  const activeDomainCount = audit.health.domains.filter(
    (d) => d.status !== 'perlu_data' && d.score !== null,
  ).length;

  const findings: AgentFindingRecord[] = audit.findings.map((f, i) => ({
    id: `live-client-finding-${i + 1}`,
    orgId,
    domain: f.domain,
    detector: f.detector,
    severity: f.severity,
    title: f.title,
    description: f.description,
    rupiahImpact: f.rupiahImpact,
    impactKind: f.impactKind ?? resolveDetectorImpactKind(f.detector),
    entityType: f.entityType,
    entityId: f.entityId,
    entityDisplayName: f.entityDisplayName ?? f.entityId,
    eventDate: f.eventDate ?? null,
    ageDays: f.ageDays ?? 0,
    reasonFlagged: f.reasonFlagged ?? f.description,
    suggestedFix: f.suggestedFix ?? 'Periksa catatan terkait.',
    appRoute: f.appRoute ?? '/app?tab=home',
    priorityTier: f.priorityTier ?? 'penting',
    planId: null,
    evidenceRefs: f.evidenceRefs,
    metadata: f.metadata ?? {},
    dedupeKey: f.dedupeKey,
    status: 'baru',
    rootCauseKey: f.rootCauseKey,
    firstSeenAt: nowIso,
    lastSeenAt: nowIso,
    resolvedAt: null,
  }));

  const notice: AgentNoticeRecord | null =
    activeDomainCount > 0 && audit.notice
      ? {
          id: `live-client-notice-${orgId}`,
          orgId,
          kind: audit.notice.kind,
          severity: audit.notice.severity,
          title: audit.notice.title,
          summary: audit.notice.summary,
          findingCount: audit.notice.findingCount,
          rupiahImpact: audit.notice.rupiahImpact,
          healthScore: audit.health.totalScore,
          affectedDomains: audit.health.affectedDomains,
          planId: null,
          status: 'baru',
          snoozedUntil: null,
          dedupeKey: `live-client:${orgId}`,
          createdAt: nowIso,
          updatedAt: nowIso,
        }
      : null;

  return { health: audit.health, notice, findings, activeDomainCount };
}

async function fetchAllActiveFindings(orgId: string): Promise<Record<string, unknown>[]> {
  const allRows: Record<string, unknown>[] = [];
  const pageSize = 500;
  for (let page = 0; page < 20; page += 1) {
    const { data, error } = await supabase
      .from('planner_agent_findings')
      .select('*')
      .eq('org_id', orgId)
      .neq('domain', 'kandidat_detektor')
      .not('status', 'in', '(selesai,diabaikan)')
      .order('rupiah_impact', { ascending: false })
      .range(page * pageSize, (page + 1) * pageSize - 1);
    if (error || !Array.isArray(data)) break;
    allRows.push(...(data as Record<string, unknown>[]));
    if (data.length < pageSize) break;
  }
  return allRows;
}

// ---------- Supabase Live API ----------
export async function loadOrchestratorOverview(
  orgId: string,
  selectedPlanId?: string | null,
): Promise<OrchestratorOverviewData> {
  if (!orgId || orgId === 'demo') {
    return createDemoAuditFixture();
  }

  const [noticeRes, plansRes, findingsRows, limRes] = await Promise.all([
    supabase
      .from('planner_agent_notices')
      .select('*')
      .eq('org_id', orgId)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('planner_agent_plans')
      .select('*')
      .eq('org_id', orgId)
      .order('created_at', { ascending: false })
      .limit(20),
    fetchAllActiveFindings(orgId),
    supabase
      .from('planner_agent_limitations')
      .select('*')
      .eq('org_id', orgId)
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  let notice = noticeRes.data ? mapNoticeRow(noticeRes.data as Record<string, unknown>) : null;
  const plans = Array.isArray(plansRes.data)
    ? plansRes.data.map((r) => mapPlanRow(r as Record<string, unknown>))
    : [];

  const initialNoticePlanId = notice?.planId ?? null;
  const targetPlan =
    (selectedPlanId ? plans.find((p) => p.id === selectedPlanId) : null) ??
    (initialNoticePlanId ? plans.find((p) => p.id === initialNoticePlanId) : null) ??
    plans[0] ??
    null;

  let steps: AgentPlanStepRecord[] = [];
  let events: AgentPlanEventRecord[] = [];
  if (targetPlan) {
    const [stepsRes, eventsRes] = await Promise.all([
      supabase
        .from('planner_agent_plan_steps')
        .select('*')
        .eq('plan_id', targetPlan.id)
        .order('seq', { ascending: true }),
      supabase
        .from('planner_agent_plan_events')
        .select('*')
        .eq('plan_id', targetPlan.id)
        .order('created_at', { ascending: false })
        .limit(80),
    ]);
    steps = Array.isArray(stepsRes.data)
      ? stepsRes.data.map((r) => mapStepRow(r as Record<string, unknown>))
      : [];
    events = Array.isArray(eventsRes.data)
      ? eventsRes.data.map((r) => mapEventRow(r as Record<string, unknown>))
      : [];
  }

  let health = targetPlan?.analysis.healthAfterBreakdown ?? targetPlan?.analysis.healthBeforeBreakdown ?? null;
  let findings = findingsRows.map((r) => mapFindingRow(r));

  if (!health || !notice) {
    const liveAudit = await runLiveClientBusinessAudit(orgId).catch(() => null);
    if (liveAudit) {
      if (!health) health = liveAudit.health;
      if (!notice && liveAudit.notice) notice = liveAudit.notice;
      if (findings.length === 0 && liveAudit.findings.length > 0) findings = liveAudit.findings;
    }
  }

  return {
    notice,
    health,
    plans,
    activePlan: targetPlan,
    steps,
    events,
    findings,
    limitations: Array.isArray(limRes.data)
      ? limRes.data.map((r) => mapLimitationRow(r as Record<string, unknown>))
      : [],
  };
}

export async function triggerBusinessScan(orgId: string) {
  return supabase.functions.invoke('planner-agent-plan', {
    body: { action: 'scan_only', org_id: orgId },
  });
}

export async function snoozeNotice(orgId: string, noticeId: string, hours = 24) {
  return supabase.functions.invoke('planner-agent-plan', {
    body: { action: 'snooze_notice', org_id: orgId, notice_id: noticeId, hours },
  });
}

export async function startPlanSynthesis(orgId: string, trigger: 'klik_pemilik' | 'notifikasi' | 'revisi_chat' = 'klik_pemilik') {
  return supabase.functions.invoke('planner-agent-plan', {
    body: { action: 'start_plan', org_id: orgId, trigger },
  });
}

export async function continuePlanSynthesis(orgId: string, planId: string) {
  return supabase.functions.invoke('planner-agent-plan', {
    body: { action: 'continue_plan', org_id: orgId, plan_id: planId },
  });
}

export async function checkPlanWatchdog(orgId: string, planId?: string) {
  return supabase.functions.invoke('planner-agent-plan', {
    body: { action: 'check_watchdog', org_id: orgId, ...(planId ? { plan_id: planId } : {}) },
  });
}

export async function saveAuditPolicy(
  orgId: string,
  policyKey: string,
  policyValue: Record<string, unknown>,
  answerLabel?: string,
) {
  return supabase.functions.invoke('planner-agent-plan', {
    body: {
      action: 'save_audit_policy',
      org_id: orgId,
      policy_key: policyKey,
      policy_value: policyValue,
      answer_label: answerLabel,
    },
  });
}

export async function saveClusterChoice(params: {
  orgId: string;
  planId: string;
  rootCauseKey: string;
  option: ClusterDecisionOption;
  ignoreReason?: string;
  directive?: string;
}) {
  return supabase.functions.invoke('planner-agent-plan', {
    body: {
      action: 'save_cluster_choice',
      org_id: params.orgId,
      plan_id: params.planId,
      root_cause_key: params.rootCauseKey,
      option: params.option,
      ignore_reason: params.ignoreReason,
      directive: params.directive,
    },
  });
}

export function exportFindingsToCsv(findings: readonly AgentFindingRecord[]): string {
  const escapeCell = (v: unknown) => {
    const s = String(v ?? '').replace(/\r?\n/g, ' ');
    return `"${s.replace(/"/g, '""')}"`;
  };
  const header = [
    'Bidang',
    'Jenis Masalah',
    'Prioritas',
    'Nama Item/Transaksi',
    'Tanggal',
    'Umur (Hari)',
    'Nominal (Rp)',
    'Jenis Dampak',
    'Alasan Ditandai',
    'Saran Perbaikan',
    'Halaman Tujuan',
    'Status',
  ];
  const rows = findings.map((f) => [
    DOMAIN_LABELS[f.domain as OperationalDomain] || f.domain,
    f.detector,
    f.priorityTier,
    f.entityDisplayName || f.title,
    f.eventDate || '',
    f.ageDays,
    f.rupiahImpact,
    IMPACT_KIND_META[f.impactKind]?.shortLabel || f.impactKind,
    f.reasonFlagged || f.description,
    f.suggestedFix,
    f.appRoute,
    f.status,
  ]);
  return [header, ...rows].map((row) => row.map(escapeCell).join(',')).join('\n');
}

export async function revisePlanStep(params: {
  orgId: string;
  stepId: string;
  directive?: string;
  newTitle?: string;
  newParams?: Record<string, unknown>;
  rememberRule?: boolean;
  approveAfterRevise?: boolean;
}) {
  return supabase.functions.invoke('planner-agent-plan', {
    body: {
      action: 'revise_step',
      org_id: params.orgId,
      step_id: params.stepId,
      directive: params.directive,
      title: params.newTitle,
      params: params.newParams,
      remember_rule: params.rememberRule,
      approve_after_revise: params.approveAfterRevise,
    },
  });
}

export async function createPlanRevision(orgId: string, planId: string, instruction: string) {
  return supabase.functions.invoke('planner-agent-plan', {
    body: { action: 'revise_plan', org_id: orgId, plan_id: planId, instruction },
  });
}

export async function approvePlanStepsBatch(params: {
  orgId: string;
  planId: string;
  stepIds?: string[];
  classFilter?: FixClass;
}) {
  return supabase.functions.invoke('planner-agent-execute-plan', {
    body: {
      action: 'approve_batch',
      org_id: params.orgId,
      plan_id: params.planId,
      ...(params.stepIds ? { step_ids: params.stepIds } : {}),
      ...(params.classFilter ? { class_filter: params.classFilter } : {}),
    },
  });
}

export async function rejectPlanStep(orgId: string, stepId: string, reason?: string) {
  return supabase.functions.invoke('planner-agent-execute-plan', {
    body: { action: 'reject_step', org_id: orgId, step_id: stepId, reason },
  });
}

export async function executePlanBatchAction(params: {
  orgId: string;
  planId: string;
  mode?: 'execute_batch' | 'pause' | 'resume' | 'cancel';
  maxSteps?: number;
}) {
  return supabase.functions.invoke('planner-agent-execute-plan', {
    body: {
      action: 'execute_batch',
      org_id: params.orgId,
      plan_id: params.planId,
      mode: params.mode ?? 'execute_batch',
      max_steps: params.maxSteps ?? 10,
    },
  });
}

export async function undoPlanStepAction(orgId: string, stepId: string) {
  return supabase.functions.invoke('planner-agent-execute-plan', {
    body: { action: 'undo_step', org_id: orgId, step_id: stepId },
  });
}

export async function reviewSystemLimitation(params: {
  orgId: string;
  limitationId: string;
  status: 'ditinjau' | 'diterima' | 'ditolak' | 'selesai';
  reviewerNote?: string;
}) {
  return supabase.functions.invoke('planner-agent-execute-plan', {
    body: {
      action: 'review_limitation',
      org_id: params.orgId,
      limitation_id: params.limitationId,
      status: params.status,
      reviewer_note: params.reviewerNote,
    },
  });
}

export { applyStepDirectiveAndComputeDiff };
