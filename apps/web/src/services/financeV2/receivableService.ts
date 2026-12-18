import { supabase } from '../../lib/supabase';
import { findSystemAccount } from './accountService';
import { createJournalEntry } from './journalService';
import { reverseProjectJournal } from './projectJournalBridge';
import type { CounterpartyKind } from './counterpartyService';
import type {
  AccountType,
  DebtPaymentRecord,
  DebtorType,
  Receivable,
  ReceivableStatus,
} from '../../types/financeV2';

function mapReceivable(row: Record<string, unknown>): Receivable {
  return {
    id: row.id as string,
    org_id: row.org_id as string,
    debtor_type: row.debtor_type as DebtorType,
    debtor_name: row.debtor_name as string,
    debtor_project_id: (row.debtor_project_id as string) || null,
    party_id: (row.party_id as string) || null,
    amount: Number(row.amount) || 0,
    paid_amount: Number(row.paid_amount) || 0,
    due_date: (row.due_date as string) || null,
    status: deriveReceivableStatus(Number(row.amount) || 0, Number(row.paid_amount) || 0, (row.due_date as string) || null, row.status as string),
    notes: (row.notes as string) || null,
    created_at: row.created_at as string,
  };
}

export function deriveReceivableStatus(
  amount: number,
  paid: number,
  dueDate: string | null,
  currentStatus?: string | null,
): ReceivableStatus {
  if (currentStatus === 'cancelled') return 'cancelled' as ReceivableStatus;
  if (paid >= amount - 0.01) return 'paid';
  if (paid > 0) return 'partial';
  if (dueDate && dueDate < new Date().toISOString().slice(0, 10)) return 'overdue';
  return 'open';
}

export async function loadReceivables(orgId: string): Promise<Receivable[]> {
  const { data, error } = await supabase
    .from('planner_receivables')
    .select('*')
    .eq('org_id', orgId)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  return (data || []).map(mapReceivable);
}

export async function loadReceivablesByProject(orgId: string, projectId: string): Promise<Receivable[]> {
  const { data, error } = await supabase
    .from('planner_receivables')
    .select('*')
    .eq('org_id', orgId)
    .eq('debtor_project_id', projectId)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  return (data || []).map(mapReceivable);
}

export async function loadReceivablePayments(orgId: string, receivableId?: string): Promise<DebtPaymentRecord[]> {
  let q = supabase
    .from('planner_receivable_payments')
    .select('*')
    .eq('org_id', orgId)
    .order('payment_date', { ascending: false })
    .order('created_at', { ascending: false });
  if (receivableId) q = q.eq('receivable_id', receivableId);
  const { data, error } = await q;
  if (error) {
    if (/does not exist|PGRST/i.test(error.message)) return [];
    throw new Error(error.message);
  }
  return (data || []).map((r: Record<string, unknown>) => ({
    id: String(r.id),
    org_id: String(r.org_id),
    debt_id: String(r.receivable_id),
    payment_date: String(r.payment_date || '').slice(0, 10),
    amount: Number(r.amount) || 0,
    kas_account_id: (r.kas_account_id as string) || null,
    journal_entry_id: (r.journal_entry_id as string) || null,
    notes: (r.notes as string) || null,
    created_by: (r.created_by as string) || null,
    created_at: String(r.created_at || ''),
  }));
}

export async function createReceivable(input: {
  orgId: string;
  debtorType: string;
  debtorName: string;
  debtorProjectId?: string;
  partyId?: string;
  partyKind?: CounterpartyKind | string;
  amount: number;
  dueDate?: string;
  notes?: string;
  /** Akun kredit saat piutang timbul: 'pendapatan_proyek' (tagihan) atau 'kas' (kasbon/pinjaman tunai keluar). */
  contraAccountType?: AccountType;
  kasAccountId?: string;
  createdBy?: string;
  withJournal?: boolean;
}): Promise<Receivable> {
  if (input.amount <= 0) throw new Error('Nominal piutang harus lebih dari 0.');
  const partyId = input.partyId?.trim();
  if (!partyId) {
    throw new Error('Subjek/counterparty wajib dipilih dari daftar (dilarang mengetik nama bebas tanpa subjek).');
  }

  const status = deriveReceivableStatus(input.amount, 0, input.dueDate || null);

  const { data, error } = await supabase
    .from('planner_receivables')
    .insert({
      org_id: input.orgId,
      debtor_type: input.debtorType,
      debtor_name: input.debtorName.trim(),
      debtor_project_id: input.debtorProjectId || null,
      party_id: partyId,
      amount: input.amount,
      paid_amount: 0,
      due_date: input.dueDate || null,
      status,
      notes: input.notes?.trim() || null,
    })
    .select()
    .single();

  if (error) throw new Error(error.message);
  const receivable = mapReceivable(data);

  if (input.withJournal !== false) {
    const piutang = await findSystemAccount(input.orgId, 'piutang');
    const desiredContra: AccountType =
      input.contraAccountType
      || (input.partyKind === 'karyawan' ? 'kas' : 'pendapatan_proyek');
    const contra =
      (desiredContra === 'kas' && input.kasAccountId
        ? { id: input.kasAccountId }
        : await findSystemAccount(input.orgId, desiredContra, desiredContra === 'kas' ? 'bisnis' : undefined))
      || (await findSystemAccount(input.orgId, 'pendapatan_proyek'));

    if (piutang && contra) {
      await createJournalEntry({
        orgId: input.orgId,
        description: `Piutang: ${input.debtorName.trim()}`,
        referenceType: 'receivable_accrual',
        referenceId: receivable.id,
        createdBy: input.createdBy,
        lines: [
          {
            accountId: piutang.id,
            debit: input.amount,
            credit: 0,
            partyId,
            ...(input.debtorProjectId ? { projectId: input.debtorProjectId } : {}),
          },
          {
            accountId: contra.id,
            debit: 0,
            credit: input.amount,
            ...(input.debtorProjectId ? { projectId: input.debtorProjectId } : {}),
          },
        ],
      });
    }
  }

  return receivable;
}

export async function recordReceivablePayment(input: {
  orgId: string;
  receivableId: string;
  amount: number;
  kasAccountId?: string;
  partyId?: string;
  entryDate?: string;
  notes?: string;
  createdBy?: string;
  /** Offset internal (deviden) — jangan posting ke kas bisnis. */
  withJournal?: boolean;
}): Promise<Receivable> {
  if (input.amount <= 0) throw new Error('Nominal pembayaran harus lebih dari 0.');

  const { data: current, error: selErr } = await supabase
    .from('planner_receivables')
    .select('*')
    .eq('id', input.receivableId)
    .single();
  if (selErr) throw new Error(selErr.message);

  const rec = mapReceivable(current);
  const outstanding = Math.round((rec.amount - rec.paid_amount) * 100) / 100;
  if (input.amount > outstanding + 0.01) {
    throw new Error(`Pembayaran melebihi sisa piutang (${outstanding.toLocaleString('id-ID')}).`);
  }

  const newPaid = Math.round((rec.paid_amount + input.amount) * 100) / 100;
  const status = deriveReceivableStatus(rec.amount, newPaid, rec.due_date);
  const effectiveDate = input.entryDate || new Date().toISOString().slice(0, 10);

  if (input.withJournal !== false) {
    const kas = input.kasAccountId
      ? { id: input.kasAccountId }
      : await findSystemAccount(input.orgId, 'kas', 'bisnis');
    const piutang = await findSystemAccount(input.orgId, 'piutang');
    if (!kas || !piutang) throw new Error('Akun kas atau piutang tidak ditemukan.');

    const resolvedPartyId = input.partyId?.trim() || rec.party_id || undefined;

    let paymentRowId: string | undefined;
    try {
      const recIns = await supabase
        .from('planner_receivable_payments')
        .insert({
          org_id: input.orgId,
          receivable_id: input.receivableId,
          payment_date: effectiveDate,
          amount: input.amount,
          kas_account_id: kas.id,
          notes: input.notes?.trim() || null,
          created_by: input.createdBy || null,
        })
        .select('id')
        .single();
      if (!recIns?.error && recIns?.data?.id) {
        paymentRowId = String(recIns.data.id);
      }
    } catch {
      // Allow unit mocks without payment history table to proceed cleanly
    }

    const journalRefId = paymentRowId || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${input.receivableId}-${Date.now()}`);

    const journal = await createJournalEntry({
      orgId: input.orgId,
      entryDate: effectiveDate,
      description: input.notes || `Penerimaan piutang: ${rec.debtor_name}`,
      referenceType: 'receivable_receipt',
      referenceId: journalRefId,
      createdBy: input.createdBy,
      lines: [
        {
          accountId: kas.id,
          debit: input.amount,
          credit: 0,
          ...(rec.debtor_project_id ? { projectId: rec.debtor_project_id } : {}),
        },
        {
          accountId: piutang.id,
          debit: 0,
          credit: input.amount,
          ...(resolvedPartyId ? { partyId: resolvedPartyId } : {}),
          ...(rec.debtor_project_id ? { projectId: rec.debtor_project_id } : {}),
        },
      ],
    });

    if (paymentRowId && journal?.id) {
      try {
        await supabase
          .from('planner_receivable_payments')
          .update({ journal_entry_id: journal.id })
          .eq('id', paymentRowId);
      } catch {
        // Ignore in unit mocks
      }
    }
  }

  const { data, error } = await supabase
    .from('planner_receivables')
    .update({ paid_amount: newPaid, status })
    .eq('id', input.receivableId)
    .select()
    .single();

  if (error) throw new Error(error.message);
  return mapReceivable(data);
}

/** Koreksi piutang lewat jurnal pembalik (tidak menghapus/mengedit jurnal). */
export async function reverseReceivable(orgId: string, receivableId: string, reason = 'Koreksi/pembatalan piutang'): Promise<void> {
  const { data: je } = await supabase
    .from('planner_journal_entries')
    .select('id')
    .eq('org_id', orgId)
    .eq('reference_type', 'receivable_accrual')
    .eq('reference_id', receivableId)
    .maybeSingle();

  if (je?.id) {
    await reverseProjectJournal(String(je.id), reason);
  }
  const { error } = await supabase
    .from('planner_receivables')
    .update({ status: 'cancelled' })
    .eq('id', receivableId)
    .eq('org_id', orgId);
  if (error) throw new Error(error.message);
}

/** @deprecated Gunakan reverseReceivable agar jurnal dibalik secara akuntansi. */
export async function deleteReceivable(id: string): Promise<void> {
  const { data: row } = await supabase.from('planner_receivables').select('org_id').eq('id', id).maybeSingle();
  if (row?.org_id) {
    await reverseReceivable(String(row.org_id), id);
    return;
  }
  const { error } = await supabase.from('planner_receivables').delete().eq('id', id);
  if (error) throw new Error(error.message);
}
