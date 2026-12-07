import { toRupiah } from './journal';

export type OrphanSourceTable =
  | 'planner_cost_realizations'
  | 'planner_project_incomes'
  | 'planner_payroll_entries'
  | 'planner_payables'
  | 'planner_receivables';

export type OrphanSourceRecordInput = {
  id: string;
  table: OrphanSourceTable;
  orgId: string;
  projectId?: string | null;
  entryDate: string;
  amount: number;
  status?: string | null;
  deletedAt?: string | null;
  journalEntryId?: string | null;
  description?: string | null;
};

export type JournalBalanceMeta = {
  id: string;
  orgId: string;
  totalDebit: number;
  totalCredit: number;
};

export type OrphanAnomalyReason =
  | 'missing_journal_entry_id'
  | 'journal_entry_not_found'
  | 'linked_journal_unbalanced';

export type OrphanTransactionItem = {
  sourceTable: OrphanSourceTable;
  sourceId: string;
  projectId: string | null;
  entryDate: string;
  amountRupiah: number;
  reason: OrphanAnomalyReason;
  description: string | null;
  repairProposal: {
    action: 'post_append_only_journal' | 'repost_balanced_adjustment';
    requiresOwnerApproval: true;
    suggestedSummary: string;
  };
};

export type OrphanDetectionReport = {
  orgId: string;
  checkedAt: string;
  totalInspected: number;
  totalSkippedInactive: number;
  orphanCount: number;
  totalOrphanAmountRupiah: number;
  byTable: Record<OrphanSourceTable, number>;
  orphans: OrphanTransactionItem[];
};

const EXCLUDED_COST_STATUSES = new Set(['cancelled', 'dividend']);
const EXCLUDED_INCOME_STATUSES = new Set(['cancelled']);
const EXCLUDED_GENERAL_STATUSES = new Set(['cancelled', 'void', 'draft', 'rejected']);

function isInactiveSourceRow(row: OrphanSourceRecordInput): boolean {
  if (row.deletedAt) return true;
  const st = String(row.status ?? '').trim().toLowerCase();
  if (row.table === 'planner_cost_realizations') return EXCLUDED_COST_STATUSES.has(st);
  if (row.table === 'planner_project_incomes') return EXCLUDED_INCOME_STATUSES.has(st);
  if (row.table === 'planner_payroll_entries') {
    // Hanya payroll/akrual yang sudah disetujui/diproses ('approved' | 'awaiting_payment_confirmation' | 'paid') wajib berjurnal
    return st !== 'approved' && st !== 'awaiting_payment_confirmation' && st !== 'paid';
  }
  return EXCLUDED_GENERAL_STATUSES.has(st);
}

/**
 * Orphan Detector harian deterministik:
 * Memindai seluruh transaksi sumber (biaya proyek, pemasukan proyek, gaji/akrual SDM,
 * hutang/PO, & piutang termin) untuk menemukan baris aktif yang tidak memiliki jurnal
 * valid & seimbang di buku besar. Hanya menerbitkan usulan perbaikan (tidak pernah mutasi otomatis).
 */
export function detectOrphanSourceTransactions(input: {
  orgId: string;
  checkedAt: string;
  records: OrphanSourceRecordInput[];
  existingJournals: JournalBalanceMeta[];
}): OrphanDetectionReport {
  const orgId = String(input.orgId ?? '').trim();
  const journalMap = new Map<string, JournalBalanceMeta>();
  for (const j of input.existingJournals) {
    if (j.orgId === orgId) {
      journalMap.set(j.id, j);
    }
  }

  const byTable: Record<OrphanSourceTable, number> = {
    planner_cost_realizations: 0,
    planner_project_incomes: 0,
    planner_payroll_entries: 0,
    planner_payables: 0,
    planner_receivables: 0,
  };

  const orphans: OrphanTransactionItem[] = [];
  let totalSkippedInactive = 0;
  let totalInspected = 0;
  let totalOrphanAmountRupiah = 0;

  for (const rec of input.records) {
    if (rec.orgId !== orgId) continue;
    if (isInactiveSourceRow(rec)) {
      totalSkippedInactive += 1;
      continue;
    }

    const amt = toRupiah(rec.amount);
    if (amt <= 0) {
      totalSkippedInactive += 1;
      continue;
    }

    totalInspected += 1;
    const jid = rec.journalEntryId ? String(rec.journalEntryId).trim() : '';
    let reason: OrphanAnomalyReason | null = null;

    if (!jid) {
      reason = 'missing_journal_entry_id';
    } else {
      const linked = journalMap.get(jid);
      if (!linked) {
        reason = 'journal_entry_not_found';
      } else if (toRupiah(linked.totalDebit) !== toRupiah(linked.totalCredit) || toRupiah(linked.totalDebit) <= 0) {
        reason = 'linked_journal_unbalanced';
      }
    }

    if (reason) {
      byTable[rec.table] += 1;
      totalOrphanAmountRupiah = toRupiah(totalOrphanAmountRupiah + amt);
      orphans.push({
        sourceTable: rec.table,
        sourceId: rec.id,
        projectId: rec.projectId ?? null,
        entryDate: rec.entryDate,
        amountRupiah: amt,
        reason,
        description: rec.description ?? null,
        repairProposal: {
          action: reason === 'linked_journal_unbalanced' ? 'repost_balanced_adjustment' : 'post_append_only_journal',
          requiresOwnerApproval: true,
          suggestedSummary: `Posting jurnal append-only untuk ${rec.table} (${rec.id}) senilai Rp ${amt.toLocaleString('id-ID')} tertanggal ${rec.entryDate}.`,
        },
      });
    }
  }

  return {
    orgId,
    checkedAt: input.checkedAt,
    totalInspected,
    totalSkippedInactive,
    orphanCount: orphans.length,
    totalOrphanAmountRupiah,
    byTable,
    orphans,
  };
}

