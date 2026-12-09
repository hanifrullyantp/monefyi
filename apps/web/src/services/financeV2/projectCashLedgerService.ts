import { supabase } from '../../lib/supabase';

export interface ProjectCashLedgerBalance {
  projectId: string;
  accountId: string | null;
  projectName: string;
  projectStatus: string;
  financeStatus: string;
  totalDebit: number;
  totalCredit: number;
  liveCashRupiah: number;
  entryCount: number;
}

export interface ProjectCashMutationRow {
  journalLineId: string;
  journalId: string;
  entryDate: string;
  description: string | null;
  referenceType: string | null;
  referenceId: string | null;
  debit: number;
  credit: number;
  signedAmount: number;
  notes: string | null;
  createdAt: string;
}

export interface FinanceReviewQueueItem {
  id: string;
  orgId: string;
  projectId: string | null;
  sourceTable: string;
  sourceId: string;
  journalEntryId: string | null;
  category: string;
  amountRupiah: number;
  reason: string;
  status: 'pending' | 'resolved' | 'dismissed';
  createdAt: string;
}

function isRpcOrViewMissing(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === 'PGRST202'
    || error.code === '42883'
    || error.code === '42P01'
    || /does not exist|not found|unknown rpc|schema cache/i.test(error.message || '')
  );
}

/**
 * Single source of truth for project cash balances directly from ledger journal lines
 * via `get_project_cash_balance` RPC (falls back cleanly to `v_project_cash_ledger` or account sum).
 */
export async function loadProjectCashBalances(
  orgId: string,
  projectId?: string,
): Promise<ProjectCashLedgerBalance[]> {
  const { data, error } = await supabase.rpc('get_project_cash_balance', {
    p_org_id: orgId,
    p_project_id: projectId ?? null,
  });

  if (!error && Array.isArray(data)) {
    return data.map((row: Record<string, unknown>) => ({
      projectId: String(row.project_id),
      accountId: (row.account_id as string) || null,
      projectName: String(row.project_name || ''),
      projectStatus: String(row.project_status || 'active'),
      financeStatus: String(row.finance_status || 'active'),
      totalDebit: Math.round(Number(row.total_debit) || 0),
      totalCredit: Math.round(Number(row.total_credit) || 0),
      liveCashRupiah: Math.round(Number(row.live_cash_rupiah) || 0),
      entryCount: Number(row.entry_count) || 0,
    }));
  }

  if (error && !isRpcOrViewMissing(error)) {
    throw new Error(error.message);
  }

  // Fallback to view `v_project_cash_ledger` or `planner_v_project_cash`
  let q = supabase
    .from('v_project_cash_ledger')
    .select('*')
    .eq('org_id', orgId);
  if (projectId) q = q.eq('project_id', projectId);

  const viewRes = await q;
  if (!viewRes.error && Array.isArray(viewRes.data)) {
    return viewRes.data.map((row: Record<string, unknown>) => ({
      projectId: String(row.project_id),
      accountId: (row.account_id as string) || null,
      projectName: String(row.project_name || ''),
      projectStatus: String(row.project_status || 'active'),
      financeStatus: String(row.finance_status || 'active'),
      totalDebit: Math.round(Number(row.total_debit) || 0),
      totalCredit: Math.round(Number(row.total_credit) || 0),
      liveCashRupiah: Math.round(Number(row.live_cash_rupiah) || 0),
      entryCount: Number(row.entry_count) || 0,
    }));
  }

  return [];
}

export async function loadProjectCashMutations(
  orgId: string,
  projectId: string,
): Promise<ProjectCashMutationRow[]> {
  const { data, error } = await supabase.rpc('get_project_cash_mutations', {
    p_org_id: orgId,
    p_project_id: projectId,
  });

  if (!error && Array.isArray(data)) {
    return data.map((row: Record<string, unknown>) => ({
      journalLineId: String(row.journal_line_id),
      journalId: String(row.journal_id),
      entryDate: String(row.entry_date || '').slice(0, 10),
      description: (row.description as string) || null,
      referenceType: (row.reference_type as string) || null,
      referenceId: (row.reference_id as string) || null,
      debit: Math.round(Number(row.debit) || 0),
      credit: Math.round(Number(row.credit) || 0),
      signedAmount: Math.round(Number(row.signed_amount) || 0),
      notes: (row.notes as string) || null,
      createdAt: String(row.created_at || ''),
    }));
  }

  if (error && !isRpcOrViewMissing(error)) {
    throw new Error(error.message);
  }
  return [];
}

export async function closeProjectCashAtomic(input: {
  orgId: string;
  projectId: string;
  entryDate?: string;
  createdBy?: string;
}): Promise<{ projectId: string; transferredRupiah: number; journalId: string | null }> {
  const { data, error } = await supabase.rpc('planner_close_project_cash', {
    p_org_id: input.orgId,
    p_project_id: input.projectId,
    p_entry_date: input.entryDate ?? new Date().toISOString().slice(0, 10),
    p_created_by: input.createdBy ?? null,
  });
  if (error) throw new Error(error.message);
  const res = (data || {}) as Record<string, unknown>;
  return {
    projectId: String(res.project_id || input.projectId),
    transferredRupiah: Math.round(Number(res.transferred_rupiah) || 0),
    journalId: (res.journal_id as string) || null,
  };
}

export async function reopenProjectCashAtomic(input: {
  orgId: string;
  projectId: string;
  entryDate?: string;
  createdBy?: string;
}): Promise<{ projectId: string; reversedJournalId: string | null; reversalJournalId: string | null }> {
  const { data, error } = await supabase.rpc('planner_reopen_project_cash', {
    p_org_id: input.orgId,
    p_project_id: input.projectId,
    p_entry_date: input.entryDate ?? new Date().toISOString().slice(0, 10),
    p_created_by: input.createdBy ?? null,
  });
  if (error) throw new Error(error.message);
  const res = (data || {}) as Record<string, unknown>;
  return {
    projectId: String(res.project_id || input.projectId),
    reversedJournalId: (res.reversed_journal_id as string) || null,
    reversalJournalId: (res.reversal_journal_id as string) || null,
  };
}

export async function loadOwnerReviewQueue(
  orgId: string,
  status: 'pending' | 'resolved' | 'dismissed' | 'all' = 'pending',
): Promise<FinanceReviewQueueItem[]> {
  let q = supabase
    .from('planner_finance_review_queue')
    .select('*')
    .eq('org_id', orgId)
    .order('created_at', { ascending: false })
    .limit(200);
  if (status !== 'all') q = q.eq('status', status);

  const { data, error } = await q;
  if (error) {
    if (isRpcOrViewMissing(error)) return [];
    throw new Error(error.message);
  }
  return (data || []).map((r: Record<string, unknown>) => ({
    id: String(r.id),
    orgId: String(r.org_id),
    projectId: (r.project_id as string) || null,
    sourceTable: String(r.source_table || ''),
    sourceId: String(r.source_id || ''),
    journalEntryId: (r.journal_entry_id as string) || null,
    category: String(r.category || ''),
    amountRupiah: Math.round(Number(r.amount_rupiah) || 0),
    reason: String(r.reason || ''),
    status: (r.status as FinanceReviewQueueItem['status']) || 'pending',
    createdAt: String(r.created_at || ''),
  }));
}

export async function resolveOwnerReviewItem(
  orgId: string,
  itemId: string,
  status: 'resolved' | 'dismissed',
  resolvedBy?: string,
): Promise<void> {
  const { error } = await supabase
    .from('planner_finance_review_queue')
    .update({
      status,
      resolved_at: new Date().toISOString(),
      resolved_by: resolvedBy ?? null,
    })
    .eq('org_id', orgId)
    .eq('id', itemId);
  if (error) throw new Error(error.message);
}
