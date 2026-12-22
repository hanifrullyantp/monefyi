import { supabase } from '../../lib/supabase';
import { buildPartyAccounts, findPartyAccount, type PartyAccount } from '../../lib/financeV2/partyLedger';
import { loadPayables, loadPayablesByProject, loadPayablePayments } from './payableService';
import { loadReceivables, loadReceivablesByProject, loadReceivablePayments } from './receivableService';
import { loadCounterparties, type CounterpartyKind, normalizeCounterpartyKind } from './counterpartyService';
import type { DebtPaymentRecord, Payable, Receivable } from '../../types/financeV2';

function isMissingOptionalSchema(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === 'PGRST202' || error.code === 'PGRST205' || error.code === '42883' || error.code === '42P01') {
    return true;
  }
  return /does not exist|schema cache/i.test(error.message || '');
}

export interface PartyDebtSummaryRow {
  partyId: string;
  partyName: string;
  partyKind: CounterpartyKind;
  needsReview: boolean;
  debtType: 'hutang' | 'piutang';
  itemCount: number;
  totalPrincipal: number;
  totalPaid: number;
  remaining: number;
  earliestDueDate: string | null;
  derivedStatus: 'open' | 'partial' | 'paid' | 'overdue';
  aging: {
    current: number;
    d1_30: number;
    d31_60: number;
    d61_90: number;
    over90: number;
  };
}

export interface CounterpartyDetailBundle {
  partyId: string;
  payables: Payable[];
  receivables: Receivable[];
  payablePayments: DebtPaymentRecord[];
  receivablePayments: DebtPaymentRecord[];
}

export async function loadOrgPartyLedger(orgId: string): Promise<PartyAccount[]> {
  const [receivables, payables] = await Promise.all([
    loadReceivables(orgId),
    loadPayables(orgId),
  ]);
  return buildPartyAccounts({ receivables, payables });
}

export async function loadProjectPartyLedger(orgId: string, projectId: string): Promise<PartyAccount[]> {
  const [receivables, payables] = await Promise.all([
    loadReceivablesByProject(orgId, projectId),
    loadPayablesByProject(orgId, projectId),
  ]);
  return buildPartyAccounts({ receivables, payables });
}

export async function loadPartyAccount(
  orgId: string,
  partyNameOrQuery: string | { partyId?: string | null; name?: string | null },
  projectId?: string,
): Promise<PartyAccount | null> {
  const accounts = projectId
    ? await loadProjectPartyLedger(orgId, projectId)
    : await loadOrgPartyLedger(orgId);
  return findPartyAccount(accounts, partyNameOrQuery);
}

/**
 * Muat ringkasan hutang/piutang dikelompokkan per subjek (`v_party_debt_summary`)
 * termasuk aging bucket & status turunan (tanpa status manual).
 */
export async function loadGroupedPartyDebtSummary(orgId: string): Promise<PartyDebtSummaryRow[]> {
  const { data, error } = await supabase
    .from('v_party_debt_summary')
    .select('*')
    .eq('org_id', orgId);

  if (!error && Array.isArray(data)) {
    return data.map((r: Record<string, unknown>) => ({
      partyId: String(r.party_id),
      partyName: String(r.party_name || 'Subjek'),
      partyKind: normalizeCounterpartyKind(r.party_kind as string),
      needsReview: Boolean(r.party_needs_review),
      debtType: r.debt_type === 'hutang' ? 'hutang' : 'piutang',
      itemCount: Number(r.item_count) || 0,
      totalPrincipal: Math.round(Number(r.total_principal) || 0),
      totalPaid: Math.round(Number(r.total_paid) || 0),
      remaining: Math.round(Number(r.remaining) || 0),
      earliestDueDate: (r.earliest_due_date as string) || null,
      derivedStatus: (r.derived_status as PartyDebtSummaryRow['derivedStatus']) || 'open',
      aging: {
        current: Math.round(Number(r.bucket_current) || 0),
        d1_30: Math.round(Number(r.bucket_1_30) || 0),
        d31_60: Math.round(Number(r.bucket_31_60) || 0),
        d61_90: Math.round(Number(r.bucket_61_90) || 0),
        over90: Math.round(Number(r.bucket_over_90) || 0),
      },
    }));
  }

  if (error && !isMissingOptionalSchema(error)) {
    const failure = new Error(error.message) as Error & { code?: string };
    failure.code = error.code;
    throw failure;
  }

  // Fallback JS grouping bila view belum tersedia pada mock test
  const [payables, receivables, counterparties] = await Promise.all([
    loadPayables(orgId),
    loadReceivables(orgId),
    loadCounterparties(orgId).catch(() => []),
  ]);
  const partyById = new Map(counterparties.map(c => [c.id, c]));
  const today = new Date().toISOString().slice(0, 10);
  const grouped = new Map<string, PartyDebtSummaryRow>();

  const ingest = (
    debtType: 'hutang' | 'piutang',
    partyId: string | null | undefined,
    fallbackName: string,
    principal: number,
    paid: number,
    dueDate: string | null,
    status: string,
  ) => {
    if (status === 'cancelled') return;
    const pid = partyId || `${debtType}:${fallbackName.toLowerCase()}`;
    const key = `${debtType}:${pid}`;
    const meta = partyById.get(pid);
    const rem = Math.max(0, Math.round(principal - paid));
    const entry = grouped.get(key) || {
      partyId: pid,
      partyName: meta?.displayName || fallbackName,
      partyKind: meta?.kind || 'pihak_luar',
      needsReview: meta?.needsReview ?? false,
      debtType,
      itemCount: 0,
      totalPrincipal: 0,
      totalPaid: 0,
      remaining: 0,
      earliestDueDate: null,
      derivedStatus: 'open' as const,
      aging: { current: 0, d1_30: 0, d31_60: 0, d61_90: 0, over90: 0 },
    };
    entry.itemCount += 1;
    entry.totalPrincipal += Math.round(principal);
    entry.totalPaid += Math.round(paid);
    entry.remaining += rem;
    if (rem > 0 && dueDate && (!entry.earliestDueDate || dueDate < entry.earliestDueDate)) {
      entry.earliestDueDate = dueDate;
    }
    if (rem > 0) {
      if (!dueDate || dueDate >= today) {
        entry.aging.current += rem;
      } else {
        const diffDays = Math.floor((Date.parse(today) - Date.parse(dueDate)) / 86400000);
        if (diffDays <= 30) entry.aging.d1_30 += rem;
        else if (diffDays <= 60) entry.aging.d31_60 += rem;
        else if (diffDays <= 90) entry.aging.d61_90 += rem;
        else entry.aging.over90 += rem;
      }
    }
    if (entry.remaining === 0) entry.derivedStatus = 'paid';
    else if (entry.aging.d1_30 + entry.aging.d31_60 + entry.aging.d61_90 + entry.aging.over90 > 0) entry.derivedStatus = 'overdue';
    else if (entry.totalPaid > 0) entry.derivedStatus = 'partial';
    else entry.derivedStatus = 'open';
    grouped.set(key, entry);
  };

  for (const p of payables) ingest('hutang', p.party_id, p.creditor_name, p.amount, p.paid_amount, p.due_date, p.status);
  for (const r of receivables) ingest('piutang', r.party_id, r.debtor_name, r.amount, r.paid_amount, r.due_date, r.status);

  return Array.from(grouped.values()).sort((a, b) => b.remaining - a.remaining);
}

export async function loadCounterpartyDetail(
  orgId: string,
  partyId: string,
): Promise<CounterpartyDetailBundle> {
  const [payables, receivables, payablePayments, receivablePayments] = await Promise.all([
    loadPayables(orgId),
    loadReceivables(orgId),
    loadPayablePayments(orgId),
    loadReceivablePayments(orgId),
  ]);
  const pRows = payables.filter(p => p.party_id === partyId);
  const rRows = receivables.filter(r => r.party_id === partyId);
  const pIds = new Set(pRows.map(p => p.id));
  const rIds = new Set(rRows.map(r => r.id));
  return {
    partyId,
    payables: pRows,
    receivables: rRows,
    payablePayments: payablePayments.filter(pm => pIds.has(pm.debt_id)),
    receivablePayments: receivablePayments.filter(pm => rIds.has(pm.debt_id)),
  };
}
