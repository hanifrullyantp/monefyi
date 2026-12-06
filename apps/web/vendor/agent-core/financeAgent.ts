/**
 * Agen Keuangan (`08c`) — lapisan orkestrasi deterministik untuk 13 intent keuangan,
 * breakdown hutang/piutang per pihak per proyek, draf penagihan proaktif berstatus L1 draft,
 * rekonsiliasi kas harian & deteksi ganda, proyeksi arus kas 13 minggu, dan draf gaji tukang.
 */
import {
  detectDuplicateEntry,
  type DuplicateDetectionResult,
  type ExistingDuplicateEntry,
} from '../../packages/domain/src/anomalyDetection.ts';
import {
  matchBankStatementToLedger,
  parseBankStatementCsv,
  reconcileCashVsBank,
  type BankReconciliationItem,
  type BankStatementFormatInput,
  type LedgerCashLine,
} from '../../packages/domain/src/bankStatement.ts';
import {
  forecastCashFlow13Weeks,
  type ForecastCashFlowInput,
  type ForecastCashFlow13WeeksResult,
} from '../../packages/domain/src/financialAdvisor.ts';
import {
  linesAreBalanced,
  projectLaborAccrual,
  toRupiah,
  type TemplateLine,
} from '../../packages/domain/src/journal.ts';
import {
  buildCollectionMessageDraft,
  buildTenantProactiveReminders,
  type BuildTenantRemindersOptions,
  type CollectionChannel,
  type CollectionMessageDraft,
  type TenantProactiveReminderInput,
} from '../../packages/domain/src/reminderScheduler.ts';
import { structuredError, type StructuredError } from '../../packages/domain/src/errors.ts';
import { buildAdvisorBriefTool, type AdvisorBriefToolResult } from './advisorTools.ts';
import {
  commitEntry,
  prepareEntry,
  type CommitEntryResult,
  type CommittedFinanceEntry,
  type FinanceAgentIntent,
  type PrepareEntryInput,
  type PrepareEntryResult,
} from './financeEntryEngine.ts';
import {
  buildFinanceSnapshot,
  estimateJsonTokens,
  type CompactFinanceSnapshot,
  type FinanceSnapshotInput,
} from './financeSnapshot.ts';
import { checkProfilePrerequisites, type ProfileQuestion } from './profileBootstrap.ts';
import type { CompanyProfile } from './profileCore.ts';
import {
  admitRun,
  decideActionStatus,
  isNeverAutonomousAction,
  type ActionStatus,
  type Autonomy,
} from './runtime.ts';
import type { SopDefinition } from './sopSchema.ts';

export type EvidenceRef = {
  table: string;
  id: string;
};

export type JournalBalanceTotals = {
  debitTotal: number;
  creditTotal: number;
  balanceDiff: number;
  isBalanced: boolean;
};

export function summarizeJournalBalance(lines: readonly TemplateLine[]): JournalBalanceTotals {
  const debitTotal = lines.reduce((sum, l) => sum + toRupiah(l.debit), 0);
  const creditTotal = lines.reduce((sum, l) => sum + toRupiah(l.credit), 0);
  const balanceDiff = debitTotal - creditTotal;
  return {
    debitTotal,
    creditTotal,
    balanceDiff,
    isBalanced: lines.length >= 2 && linesAreBalanced([...lines]),
  };
}

function resolveCanonicalActionKey(intent: FinanceAgentIntent, input: PrepareEntryInput): string {
  if (input.isNewParty) return 'transfer_pihak_baru';
  if (input.isNewAccount) return 'transfer_rekening_baru';
  if (input.isFinalPayroll) return 'payroll_final';
  if (intent === 'dividen') return 'dividen';
  return intent;
}

export type RunFinanceIntentLoopInput = {
  runId: string;
  autonomy: Autonomy;
  killSwitch: boolean;
  planType: string;
  usedRuns: number;
  usedTokens: number;
  approvalLimitRupiah: number;
  dailyCapRupiah?: number | null;
  dailyUsedRupiah?: number;
  gatePassed?: boolean;
  ownerApproved?: boolean;
  idempotencyKey?: string;
  sop?: SopDefinition | null;
  profile?: CompanyProfile | null;
  enforceProfile?: boolean;
  snapshotInput?: FinanceSnapshotInput | null;
  snapshotEvidenceRefs?: EvidenceRef[];
  entryInput: PrepareEntryInput;
};

export type RunFinanceIntentLoopResult =
  | {
      ok: true;
      status: 'read_snapshot';
      intent: 'tanya_saldo';
      snapshot: CompactFinanceSnapshot;
      estimatedTokens: number;
      evidenceRefs: EvidenceRef[];
    }
  | {
      ok: true;
      status: 'perlu_data';
      intent: 'tanya_saldo';
      reason: string;
      evidenceRefs: EvidenceRef[];
    }
  | {
      ok: true;
      status: 'awaiting_approval';
      intent: FinanceAgentIntent;
      actionKey: string;
      actionStatus: 'draft';
      prepareToken: string;
      prepared: Extract<PrepareEntryResult, { ok: true; status: 'prepared' }>;
      balance: JournalBalanceTotals;
      warnings: string[];
      evidenceRefs: EvidenceRef[];
      reason: string;
    }
  | {
      ok: true;
      status: 'committed' | 'idempotent_replay';
      intent: FinanceAgentIntent;
      actionKey: string;
      actionStatus: ActionStatus;
      entry: CommittedFinanceEntry;
      balance: JournalBalanceTotals;
      warnings: string[];
      evidenceRefs: EvidenceRef[];
    }
  | {
      ok: false;
      status: 'blocked' | 'profile_incomplete' | 'ask_back' | 'needs_choice' | 'rejected' | 'commit_error';
      error: StructuredError | { code: string; next: string };
      nextQuestion?: ProfileQuestion | null;
      preparedError?: Extract<PrepareEntryResult, { ok: false }>;
      commitError?: Extract<CommitEntryResult, { ok: false }>;
    };

/** Menjalankan salah satu dari 13 intent keuangan melalui gerbang kuota/profil, prepare, keseimbangan jurnal, kebijakan L0-L3, dan commit idempoten. */
export function runFinanceIntentThroughLoop(input: RunFinanceIntentLoopInput): RunFinanceIntentLoopResult {
  const gate = admitRun({
    killSwitch: input.killSwitch,
    planType: input.planType,
    usedRuns: input.usedRuns,
    usedTokens: input.usedTokens,
    iteration: 1,
    tokens: 32,
    costIdr: 0,
  });
  if (!gate.ok) {
    return { ok: false, status: 'blocked', error: gate.error };
  }

  if (input.sop && (input.enforceProfile === true || input.profile === null)) {
    const prereq = checkProfilePrerequisites(input.sop, input.profile ?? null);
    if (!prereq.ok) {
      return {
        ok: false,
        status: 'profile_incomplete',
        error: prereq.error,
        nextQuestion: prereq.nextQuestion,
      };
    }
  }

  const prep = prepareEntry(input.entryInput);
  if (!prep.ok) {
    return {
      ok: false,
      status: prep.status,
      error: prep.error,
      preparedError: prep,
    };
  }

  if (prep.status === 'read_snapshot') {
    if (!input.snapshotInput) {
      return {
        ok: true,
        status: 'perlu_data',
        intent: 'tanya_saldo',
        reason: 'Snapshot buku besar belum tersedia; tampilkan status perlu_data tanpa angka tebakan.',
        evidenceRefs: [],
      };
    }
    const snapshot = buildFinanceSnapshot(input.snapshotInput);
    const evidenceRefs: EvidenceRef[] = input.snapshotEvidenceRefs && input.snapshotEvidenceRefs.length > 0
      ? input.snapshotEvidenceRefs
      : input.snapshotInput.wallets.map((w) => ({ table: 'planner_wallets', id: w.id }));
    return {
      ok: true,
      status: 'read_snapshot',
      intent: 'tanya_saldo',
      snapshot,
      estimatedTokens: estimateJsonTokens(snapshot),
      evidenceRefs,
    };
  }

  const balance = summarizeJournalBalance(prep.lines);
  if (!balance.isBalanced) {
    return {
      ok: false,
      status: 'rejected',
      error: structuredError('jurnal_tidak_seimbang', 'Template jurnal tidak seimbang debit vs kredit.'),
    };
  }

  const actionKey = resolveCanonicalActionKey(prep.intent, input.entryInput);
  const neverAutonomous = isNeverAutonomousAction(actionKey) || prep.requiresOwnerApproval;
  const risk = neverAutonomous ? 'critical' : 'commit';
  const actionStatus = decideActionStatus(
    input.autonomy,
    risk,
    prep.amount,
    input.approvalLimitRupiah,
    Boolean(input.gatePassed),
    {
      actionKey,
      dailyCapRupiah: input.dailyCapRupiah ?? null,
      dailyUsedRupiah: input.dailyUsedRupiah ?? 0,
    },
  );

  const evidenceRefs: EvidenceRef[] = [];
  if (prep.projectId) evidenceRefs.push({ table: 'planner_projects', id: prep.projectId });
  if (prep.partyId) evidenceRefs.push({ table: 'planner_parties', id: prep.partyId });
  if (prep.walletId) evidenceRefs.push({ table: 'planner_wallets', id: prep.walletId });
  if (prep.targetWalletId) evidenceRefs.push({ table: 'planner_wallets', id: prep.targetWalletId });
  if (evidenceRefs.length === 0) {
    evidenceRefs.push({ table: 'planner_agent_runs', id: input.runId });
  }

  const warnings = prep.warnings ?? [];

  if (actionStatus !== 'executed' && input.ownerApproved !== true) {
    return {
      ok: true,
      status: 'awaiting_approval',
      intent: prep.intent,
      actionKey,
      actionStatus: 'draft',
      prepareToken: prep.prepareToken,
      prepared: prep,
      balance,
      warnings,
      evidenceRefs,
      reason: neverAutonomous
        ? `Aksi ${actionKey} wajib persetujuan eksplisit pemilik (tidak pernah otonom).`
        : `Autonomi ${input.autonomy} atau plafon nominal menahan aksi sebagai draft menunggu persetujuan pemilik.`,
    };
  }

  const idempotencyKey = (input.idempotencyKey || `${input.runId}:${prep.intent}:${prep.prepareToken.slice(0, 16)}`).trim();
  const committed = commitEntry({
    prepareToken: prep.prepareToken,
    idempotencyKey,
    now: input.entryInput.now,
    ownerApproved: input.ownerApproved === true || (!neverAutonomous && actionStatus === 'executed'),
  });

  if (!committed.ok) {
    return {
      ok: false,
      status: 'commit_error',
      error: committed.error,
      commitError: committed,
    };
  }

  return {
    ok: true,
    status: committed.status,
    intent: prep.intent,
    actionKey,
    actionStatus: input.ownerApproved ? 'approved' : actionStatus,
    entry: committed.entry,
    balance,
    warnings,
    evidenceRefs: [...evidenceRefs, { table: 'planner_journal_entries', id: committed.entry.id }],
  };
}

// ============================================================================
// 2. Breakdown Hutang / Piutang per Pihak per Proyek (get_party_debt)
// ============================================================================

export type PartyDebtPayableRow = {
  id: string;
  partyId?: string | null;
  partyName: string;
  projectId?: string | null;
  amount: number;
  paidAmount?: number;
  dueDate?: string | null;
  status?: string | null;
};

export type PartyDebtReceivableRow = {
  id: string;
  partyId?: string | null;
  partyName: string;
  projectId?: string | null;
  amount: number;
  paidAmount?: number;
  dueDate?: string | null;
  status?: string | null;
};

export type PartyDebtAllocationRow = {
  id: string;
  partyId: string;
  projectId?: string | null;
  amountRupiah: number;
};

export type PartyProjectDebtItem = {
  projectId: string | null;
  payableRupiah: number;
  receivableRupiah: number;
  ledgerAllocationRupiah: number;
  netPositionRupiah: number;
  overduePayableRupiah: number;
  overdueReceivableRupiah: number;
  evidenceRefs: EvidenceRef[];
};

export type PartyDebtSummaryItem = {
  partyKey: string;
  partyId: string | null;
  partyName: string;
  payableRupiah: number;
  receivableRupiah: number;
  ledgerAllocationRupiah: number;
  netPositionRupiah: number;
  overduePayableRupiah: number;
  overdueReceivableRupiah: number;
  byProject: PartyProjectDebtItem[];
  evidenceRefs: EvidenceRef[];
};

export type PartyDebtBreakdownResult = {
  asOfDate: string;
  dataStatus: 'ok' | 'perlu_data';
  partyCount: number;
  totalPayableRupiah: number;
  totalReceivableRupiah: number;
  totalNetPositionRupiah: number;
  items: PartyDebtSummaryItem[];
  evidenceRefs: EvidenceRef[];
};

/** Menghitung rincian hutang dan piutang per pihak dan per proyek lengkap dengan evidence_refs atau perlu_data jika sumber tidak tersedia. */
export function buildPartyDebtBreakdown(input: {
  asOfDate: string;
  partyId?: string;
  projectId?: string;
  payables?: PartyDebtPayableRow[];
  receivables?: PartyDebtReceivableRow[];
  allocations?: PartyDebtAllocationRow[];
}): PartyDebtBreakdownResult {
  if (!input.payables && !input.receivables && !input.allocations) {
    return {
      asOfDate: input.asOfDate,
      dataStatus: 'perlu_data',
      partyCount: 0,
      totalPayableRupiah: 0,
      totalReceivableRupiah: 0,
      totalNetPositionRupiah: 0,
      items: [],
      evidenceRefs: [],
    };
  }

  const partyMap = new Map<string, {
    partyId: string | null;
    partyName: string;
    projects: Map<string, PartyProjectDebtItem>;
  }>();
  const rootEvidence: EvidenceRef[] = [];

  const ensureBucket = (partyId: string | null, partyName: string, projectId: string | null): PartyProjectDebtItem => {
    const cleanName = String(partyName || '').trim() || 'Pihak';
    const partyKey = partyId || `name:${cleanName.toLowerCase()}`;
    let partyEntry = partyMap.get(partyKey);
    if (!partyEntry) {
      partyEntry = { partyId, partyName: cleanName, projects: new Map() };
      partyMap.set(partyKey, partyEntry);
    }
    const projKey = projectId ?? '__non_proyek__';
    let projBucket = partyEntry.projects.get(projKey);
    if (!projBucket) {
      projBucket = {
        projectId,
        payableRupiah: 0,
        receivableRupiah: 0,
        ledgerAllocationRupiah: 0,
        netPositionRupiah: 0,
        overduePayableRupiah: 0,
        overdueReceivableRupiah: 0,
        evidenceRefs: [],
      };
      partyEntry.projects.set(projKey, projBucket);
    }
    return projBucket;
  };

  for (const row of input.payables ?? []) {
    const st = String(row.status ?? 'unpaid').toLowerCase();
    if (st === 'paid' || st === 'cancelled') continue;
    if (input.partyId && row.partyId !== input.partyId) continue;
    if (input.projectId && (row.projectId ?? null) !== input.projectId) continue;
    const outstanding = Math.max(0, toRupiah(row.amount) - toRupiah(row.paidAmount ?? 0));
    if (outstanding <= 0) continue;

    const bucket = ensureBucket(row.partyId ?? null, row.partyName, row.projectId ?? null);
    bucket.payableRupiah += outstanding;
    if (row.dueDate && row.dueDate <= input.asOfDate) {
      bucket.overduePayableRupiah += outstanding;
    }
    const ref: EvidenceRef = { table: 'planner_payables', id: row.id };
    bucket.evidenceRefs.push(ref);
    rootEvidence.push(ref);
  }

  for (const row of input.receivables ?? []) {
    const st = String(row.status ?? 'unpaid').toLowerCase();
    if (st === 'paid' || st === 'cancelled') continue;
    if (input.partyId && row.partyId !== input.partyId) continue;
    if (input.projectId && (row.projectId ?? null) !== input.projectId) continue;
    const outstanding = Math.max(0, toRupiah(row.amount) - toRupiah(row.paidAmount ?? 0));
    if (outstanding <= 0) continue;

    const bucket = ensureBucket(row.partyId ?? null, row.partyName, row.projectId ?? null);
    bucket.receivableRupiah += outstanding;
    if (row.dueDate && row.dueDate <= input.asOfDate) {
      bucket.overdueReceivableRupiah += outstanding;
    }
    const ref: EvidenceRef = { table: 'planner_receivables', id: row.id };
    bucket.evidenceRefs.push(ref);
    rootEvidence.push(ref);
  }

  for (const alloc of input.allocations ?? []) {
    if (input.partyId && alloc.partyId !== input.partyId) continue;
    if (input.projectId && (alloc.projectId ?? null) !== input.projectId) continue;
    const bucket = ensureBucket(alloc.partyId, alloc.partyId, alloc.projectId ?? null);
    bucket.ledgerAllocationRupiah += toRupiah(alloc.amountRupiah);
    const ref: EvidenceRef = { table: 'planner_journal_allocations', id: alloc.id };
    bucket.evidenceRefs.push(ref);
    rootEvidence.push(ref);
  }

  const items: PartyDebtSummaryItem[] = [];
  let totalPayableRupiah = 0;
  let totalReceivableRupiah = 0;

  for (const [partyKey, entry] of partyMap.entries()) {
    const byProject = Array.from(entry.projects.values()).map((b) => ({
      ...b,
      netPositionRupiah: b.receivableRupiah - b.payableRupiah,
    }));
    const payableRupiah = byProject.reduce((s, p) => s + p.payableRupiah, 0);
    const receivableRupiah = byProject.reduce((s, p) => s + p.receivableRupiah, 0);
    const ledgerAllocationRupiah = byProject.reduce((s, p) => s + p.ledgerAllocationRupiah, 0);
    const overduePayableRupiah = byProject.reduce((s, p) => s + p.overduePayableRupiah, 0);
    const overdueReceivableRupiah = byProject.reduce((s, p) => s + p.overdueReceivableRupiah, 0);
    const evidenceRefs = byProject.flatMap((p) => p.evidenceRefs);

    totalPayableRupiah += payableRupiah;
    totalReceivableRupiah += receivableRupiah;

    items.push({
      partyKey,
      partyId: entry.partyId,
      partyName: entry.partyName,
      payableRupiah,
      receivableRupiah,
      ledgerAllocationRupiah,
      netPositionRupiah: receivableRupiah - payableRupiah,
      overduePayableRupiah,
      overdueReceivableRupiah,
      byProject,
      evidenceRefs,
    });
  }

  items.sort((a, b) => Math.max(b.receivableRupiah, b.payableRupiah) - Math.max(a.receivableRupiah, a.payableRupiah));

  return {
    asOfDate: input.asOfDate,
    dataStatus: 'ok',
    partyCount: items.length,
    totalPayableRupiah,
    totalReceivableRupiah,
    totalNetPositionRupiah: totalReceivableRupiah - totalPayableRupiah,
    items,
    evidenceRefs: rootEvidence,
  };
}

// ============================================================================
// 3. Penagihan Proaktif (Selalu Draft L1 -> planner_collection_drafts)
// ============================================================================

export type ProactiveCollectionDraftEntry = {
  partyId: string;
  partyName: string;
  status: 'draft';
  autonomyLevel: 'L1';
  requiresOwnerApproval: true;
  autoSendAllowed: false;
  draft: CollectionMessageDraft;
  evidenceRefs: EvidenceRef[];
};

export type ProactiveCollectionDraftsResult = {
  asOfDate: string;
  reminderCount: number;
  draftCount: number;
  drafts: ProactiveCollectionDraftEntry[];
  evidenceRefs: EvidenceRef[];
};

/** Menyusun pengingat piutang/hutang dan draf penagihan proaktif berstatus draft (L1, wajib ACC pemilik, never auto-send). */
export function prepareProactiveCollectionDrafts(input: {
  orgId: string;
  asOfDate: string;
  createdBy: string;
  companyName?: string;
  channel?: CollectionChannel;
  reminderInput: TenantProactiveReminderInput;
  options?: BuildTenantRemindersOptions;
}): ProactiveCollectionDraftsResult {
  const channel: CollectionChannel = input.channel ?? 'whatsapp';
  const reminders = buildTenantProactiveReminders(input.orgId, input.reminderInput, input.asOfDate, input.options);

  const overdueByParty = new Map<string, {
    partyId: string;
    partyName: string;
    invoices: Array<{
      id: string;
      orgId: string;
      invoiceNumber: string;
      dueDate: string;
      outstandingAmount: number;
      daysOverdue: number;
    }>;
  }>();

  for (const r of reminders.reminders) {
    if (r.reminderType !== 'receivable_overdue') continue;
    const partyId = String(r.detail.partyId ?? '').trim() || `party:${r.entityId}`;
    const partyName = String(r.detail.partyName ?? 'Klien').trim() || 'Klien';
    let group = overdueByParty.get(partyId);
    if (!group) {
      group = { partyId, partyName, invoices: [] };
      overdueByParty.set(partyId, group);
    }
    group.invoices.push({
      id: r.entityId,
      orgId: input.orgId,
      invoiceNumber: String(r.detail.invoiceNumber ?? r.entityId),
      dueDate: String(r.detail.dueDate ?? input.asOfDate),
      outstandingAmount: toRupiah(r.amountRupiah),
      daysOverdue: Number(r.detail.daysOverdue ?? 0),
    });
  }

  const drafts: ProactiveCollectionDraftEntry[] = [];
  const allRefs: EvidenceRef[] = [];

  for (const group of overdueByParty.values()) {
    const maxDays = Math.max(0, ...group.invoices.map((i) => i.daysOverdue));
    const riskBand = maxDays >= 30 ? 'critical' : maxDays >= 14 ? 'high' : maxDays >= 1 ? 'medium' : 'low';
    const rawDraft = buildCollectionMessageDraft({
      orgId: input.orgId,
      partyId: group.partyId,
      partyName: group.partyName,
      channel,
      invoices: group.invoices,
      riskBand,
      // Paksa L1: draf penagihan ke klien tidak pernah auto-send (Aturan Besi #4)
      autonomyLevel: 'L1',
      createdBy: input.createdBy,
      asOfDate: input.asOfDate,
      companyName: input.companyName,
    });
    const evidenceRefs: EvidenceRef[] = group.invoices.map((inv) => ({
      table: 'planner_receivables',
      id: inv.id,
    }));
    allRefs.push(...evidenceRefs);
    drafts.push({
      partyId: group.partyId,
      partyName: group.partyName,
      status: 'draft',
      autonomyLevel: 'L1',
      requiresOwnerApproval: true,
      autoSendAllowed: false,
      draft: {
        ...rawDraft,
        status: 'pending_approval',
        autoSendAllowed: false,
        requiresHumanApproval: true,
      },
      evidenceRefs,
    });
  }

  return {
    asOfDate: input.asOfDate,
    reminderCount: reminders.reminders.length,
    draftCount: drafts.length,
    drafts,
    evidenceRefs: allRefs,
  };
}

// ============================================================================
// 4. Rekonsiliasi Kas Harian & Deteksi Transaksi Ganda
// ============================================================================

export type DailyCashReconciliationAlert = {
  code:
    | 'unmatched_bank_row'
    | 'ambiguous_bank_match'
    | 'duplicate_entry_suspected'
    | 'cash_variance'
    | 'bank_ending_balance_missing';
  title: string;
  amountRupiah: number;
  evidenceRefs: EvidenceRef[];
};

export type DailyCashReconciliationResult = {
  asOfDate: string;
  dataStatus: 'ok' | 'perlu_data';
  bankFormat: string;
  matchedCount: number;
  ambiguousCount: number;
  unmatchedBankCount: number;
  unmatchedLedgerCount: number;
  duplicateAlerts: Array<{ candidateEntryId: string; detection: DuplicateDetectionResult }>;
  unexplainedVarianceRupiah: number | null;
  isReconciled: boolean;
  inboxAlerts: DailyCashReconciliationAlert[];
  evidenceRefs: EvidenceRef[];
};

/** Menjalankan pencocokan mutasi bank 1-to-1, rekonsiliasi saldo kas vs bank, dan deteksi duplikasi entri. */
export function runDailyCashReconciliation(input: {
  asOfDate: string;
  csvText: string;
  bankFormat?: BankStatementFormatInput;
  yearHint?: number;
  ledgerCashLines: LedgerCashLine[];
  bookCashBalance: number;
  bankEndingBalance?: number;
  reconciliationItems?: BankReconciliationItem[];
  walletAccountId?: string;
  existingEntries?: ExistingDuplicateEntry[];
  candidateEntries?: Array<{
    entryId: string;
    attachmentHash?: string | null;
    invoiceNumber?: string | null;
    partyId?: string | null;
    projectId?: string | null;
    amount: number;
    entryDate: string;
  }>;
}): DailyCashReconciliationResult {
  const parsed = parseBankStatementCsv(input.csvText, {
    bankFormat: input.bankFormat ?? 'auto',
    yearHint: input.yearHint,
  });
  const matched = matchBankStatementToLedger(parsed.rows, input.ledgerCashLines);
  const rawEnding = input.bankEndingBalance ?? parsed.endingBalance;

  const duplicateAlerts: Array<{ candidateEntryId: string; detection: DuplicateDetectionResult }> = [];
  const existing = input.existingEntries ?? [];
  for (const cand of input.candidateEntries ?? []) {
    const det = detectDuplicateEntry(cand, existing);
    if (det.isDuplicate) {
      duplicateAlerts.push({ candidateEntryId: cand.entryId, detection: det });
    }
  }

  const inboxAlerts: DailyCashReconciliationAlert[] = [];
  const evidenceRefs: EvidenceRef[] = matched.matches.map((m) => ({
    table: 'planner_journal_lines',
    id: m.ledgerLine.id,
  }));

  if (matched.stats.unmatchedBankCount > 0) {
    inboxAlerts.push({
      code: 'unmatched_bank_row',
      title: `${matched.stats.unmatchedBankCount} baris mutasi bank belum cocok dengan buku kas`,
      amountRupiah: matched.unmatchedBankRows.reduce((s, r) => s + r.amountRupiah, 0),
      evidenceRefs: input.walletAccountId ? [{ table: 'planner_finance_accounts', id: input.walletAccountId }] : [],
    });
  }
  if (matched.stats.ambiguousCount > 0) {
    inboxAlerts.push({
      code: 'ambiguous_bank_match',
      title: `${matched.stats.ambiguousCount} mutasi bank memiliki lebih dari 1 kandidat jurnal`,
      amountRupiah: matched.ambiguousMatches.reduce((s, r) => s + r.bankRow.amountRupiah, 0),
      evidenceRefs: matched.ambiguousMatches.flatMap((a) =>
        a.candidates.map((c) => ({ table: 'planner_journal_lines', id: c.ledgerLine.id })),
      ),
    });
  }
  for (const dup of duplicateAlerts) {
    const refs = dup.detection.matches.map((m) => ({ table: 'planner_journal_entries', id: m.entryId }));
    evidenceRefs.push(...refs);
    inboxAlerts.push({
      code: 'duplicate_entry_suspected',
      title: `Kemungkinan transaksi ganda untuk entri ${dup.candidateEntryId}`,
      amountRupiah: 0,
      evidenceRefs: refs,
    });
  }

  if (rawEnding == null || !Number.isFinite(rawEnding)) {
    const ref: EvidenceRef[] = input.walletAccountId
      ? [{ table: 'planner_finance_accounts', id: input.walletAccountId }]
      : [];
    inboxAlerts.push({
      code: 'bank_ending_balance_missing',
      title: 'Saldo akhir mutasi bank belum tersedia (perlu_data)',
      amountRupiah: 0,
      evidenceRefs: ref,
    });
    return {
      asOfDate: input.asOfDate,
      dataStatus: 'perlu_data',
      bankFormat: parsed.bankFormat,
      matchedCount: matched.stats.matchedCount,
      ambiguousCount: matched.stats.ambiguousCount,
      unmatchedBankCount: matched.stats.unmatchedBankCount,
      unmatchedLedgerCount: matched.stats.unmatchedLedgerCount,
      duplicateAlerts,
      unexplainedVarianceRupiah: null,
      isReconciled: false,
      inboxAlerts,
      evidenceRefs,
    };
  }

  const bankEnding = toRupiah(rawEnding);
  const recon = reconcileCashVsBank({
    bookCashBalance: toRupiah(input.bookCashBalance),
    bankEndingBalance: bankEnding,
    items: input.reconciliationItems ?? [],
    walletAccountId: input.walletAccountId,
    matchedCount: matched.stats.matchedCount,
    ambiguousCount: matched.stats.ambiguousCount,
    unmatchedBankCount: matched.stats.unmatchedBankCount,
    unmatchedLedgerCount: matched.stats.unmatchedLedgerCount,
  });

  if (recon.unexplainedDifference !== 0) {
    const ref: EvidenceRef[] = input.walletAccountId
      ? [{ table: 'planner_finance_accounts', id: input.walletAccountId }]
      : [];
    evidenceRefs.push(...ref);
    inboxAlerts.push({
      code: 'cash_variance',
      title: `Selisih kas vs mutasi bank belum dijelaskan Rp${Math.abs(recon.unexplainedDifference).toLocaleString('id-ID')}`,
      amountRupiah: recon.unexplainedDifference,
      evidenceRefs: ref,
    });
  }

  return {
    asOfDate: input.asOfDate,
    dataStatus: 'ok',
    bankFormat: parsed.bankFormat,
    matchedCount: matched.stats.matchedCount,
    ambiguousCount: matched.stats.ambiguousCount,
    unmatchedBankCount: matched.stats.unmatchedBankCount,
    unmatchedLedgerCount: matched.stats.unmatchedLedgerCount,
    duplicateAlerts,
    unexplainedVarianceRupiah: recon.unexplainedDifference,
    isReconciled: recon.status === 'reconciled' && duplicateAlerts.length === 0 && matched.stats.unmatchedBankCount === 0,
    inboxAlerts,
    evidenceRefs,
  };
}

// ============================================================================
// 5. Proyeksi Kas 13 Minggu & Brief Advisor <= 400 Token
// ============================================================================

export type CashForecast13WeeksBriefResult =
  | {
      status: 'perlu_data';
      asOfDate: string;
      reason: string;
      evidenceRefs: EvidenceRef[];
    }
  | {
      status: 'ok';
      asOfDate: string;
      forecast: ForecastCashFlow13WeeksResult;
      advisorBrief: AdvisorBriefToolResult;
      briefTokens: number;
      evidenceRefs: EvidenceRef[];
    };

/** Menyusun proyeksi kas 13 minggu dan ringkasan advisor <= 400 token berbasis bukti baris hutang/piutang/termin. */
export function buildCashForecast13WeeksBrief(input: {
  asOfDate: string;
  forecastInput?: ForecastCashFlowInput | null;
}): CashForecast13WeeksBriefResult {
  if (!input.forecastInput) {
    return {
      status: 'perlu_data',
      asOfDate: input.asOfDate,
      reason: 'Data kas awal, piutang, dan hutang belum tersedia untuk proyeksi 13 minggu.',
      evidenceRefs: [],
    };
  }

  const forecast = forecastCashFlow13Weeks(input.forecastInput);
  const advisorBrief = buildAdvisorBriefTool({
    asOfDate: input.asOfDate,
    focus: 'kas_13_minggu',
    forecastInput: input.forecastInput,
  });

  const evidenceRefs: EvidenceRef[] = [
    ...input.forecastInput.receivables.map((r) => ({ table: 'planner_receivables', id: r.id })),
    ...input.forecastInput.payables.map((p) => ({ table: 'planner_payables', id: p.id })),
  ];

  return {
    status: 'ok',
    asOfDate: input.asOfDate,
    forecast,
    advisorBrief,
    briefTokens: estimateJsonTokens(advisorBrief),
    evidenceRefs,
  };
}

// ============================================================================
// 6. Draf Gaji Tukang Mingguan/Bulanan (Selalu Draft, Balanced Double-Entry)
// ============================================================================

export type WorkerPayrollSplitInput = {
  attendanceId: string;
  workerId: string;
  workerName: string;
  partyId: string;
  projectId: string;
  workDate: string;
  dayFraction: number;
  dailyRateRupiah: number;
  overtimeHours?: number;
  overtimeHourlyRateRupiah?: number;
  kasbonBalanceRupiah?: number;
  maxKasbonDeductionPct?: number;
};

export type WorkerPayrollLineBreakdown = {
  workerId: string;
  workerName: string;
  partyId: string;
  projectId: string;
  totalDays: number;
  grossWageRupiah: number;
  overtimeRupiah: number;
  kasbonDeductionRupiah: number;
  netPayRupiah: number;
  evidenceRefs: EvidenceRef[];
};

export type WorkerPayrollDraftResult = {
  status: 'draft' | 'perlu_data';
  actionKey: 'payroll_final';
  requiresOwnerApproval: true;
  periodLabel: string;
  totalGrossRupiah: number;
  totalKasbonDeductionRupiah: number;
  totalNetPayRupiah: number;
  workers: WorkerPayrollLineBreakdown[];
  lines: TemplateLine[];
  balance: JournalBalanceTotals;
  evidenceRefs: EvidenceRef[];
};

/** Menyusun draf gaji tukang dari absensi dan tarif kompensasi (selalu draft menunggu persetujuan pemilik, debit === kredit). */
export function prepareWorkerPayrollDraft(input: {
  periodLabel: string;
  splits: WorkerPayrollSplitInput[];
}): WorkerPayrollDraftResult {
  if (!input.splits || input.splits.length === 0) {
    return {
      status: 'perlu_data',
      actionKey: 'payroll_final',
      requiresOwnerApproval: true,
      periodLabel: input.periodLabel,
      totalGrossRupiah: 0,
      totalKasbonDeductionRupiah: 0,
      totalNetPayRupiah: 0,
      workers: [],
      lines: [],
      balance: { debitTotal: 0, creditTotal: 0, balanceDiff: 0, isBalanced: false },
      evidenceRefs: [],
    };
  }

  const byWorker = new Map<string, {
    workerId: string;
    workerName: string;
    partyId: string;
    projectId: string;
    totalDays: number;
    grossWageRupiah: number;
    overtimeRupiah: number;
    kasbonBalanceRupiah: number;
    maxPct: number;
    refs: EvidenceRef[];
  }>();

  for (const s of input.splits) {
    const key = `${s.workerId}:${s.projectId}`;
    const basePay = toRupiah(s.dayFraction * s.dailyRateRupiah);
    const otPay = toRupiah((s.overtimeHours ?? 0) * (s.overtimeHourlyRateRupiah ?? 0));
    let cur = byWorker.get(key);
    if (!cur) {
      cur = {
        workerId: s.workerId,
        workerName: s.workerName,
        partyId: s.partyId,
        projectId: s.projectId,
        totalDays: 0,
        grossWageRupiah: 0,
        overtimeRupiah: 0,
        kasbonBalanceRupiah: toRupiah(s.kasbonBalanceRupiah ?? 0),
        maxPct: Math.min(100, Math.max(0, s.maxKasbonDeductionPct ?? 50)),
        refs: [],
      };
      byWorker.set(key, cur);
    }
    cur.totalDays += s.dayFraction;
    cur.grossWageRupiah += basePay;
    cur.overtimeRupiah += otPay;
    cur.refs.push({ table: 'planner_attendance_records', id: s.attendanceId });
  }

  const workers: WorkerPayrollLineBreakdown[] = [];
  const allRefs: EvidenceRef[] = [];
  let totalGrossRupiah = 0;
  let totalKasbonDeductionRupiah = 0;
  let totalNetPayRupiah = 0;

  for (const w of byWorker.values()) {
    const grossTotal = toRupiah(w.grossWageRupiah + w.overtimeRupiah);
    const maxDeduct = toRupiah((grossTotal * w.maxPct) / 100);
    const kasbonDeductionRupiah = Math.min(w.kasbonBalanceRupiah, maxDeduct);
    const netPayRupiah = Math.max(0, grossTotal - kasbonDeductionRupiah);

    totalGrossRupiah += grossTotal;
    totalKasbonDeductionRupiah += kasbonDeductionRupiah;
    totalNetPayRupiah += netPayRupiah;
    allRefs.push(...w.refs);

    workers.push({
      workerId: w.workerId,
      workerName: w.workerName,
      partyId: w.partyId,
      projectId: w.projectId,
      totalDays: Math.round(w.totalDays * 100) / 100,
      grossWageRupiah: w.grossWageRupiah,
      overtimeRupiah: w.overtimeRupiah,
      kasbonDeductionRupiah,
      netPayRupiah,
      evidenceRefs: w.refs,
    });
  }

  const lines = totalGrossRupiah > 0 ? projectLaborAccrual(totalGrossRupiah) : [];
  const balance = summarizeJournalBalance(lines);

  return {
    status: totalGrossRupiah > 0 && balance.isBalanced ? 'draft' : 'perlu_data',
    actionKey: 'payroll_final',
    requiresOwnerApproval: true,
    periodLabel: input.periodLabel,
    totalGrossRupiah,
    totalKasbonDeductionRupiah,
    totalNetPayRupiah,
    workers,
    lines,
    balance,
    evidenceRefs: allRefs,
  };
}
