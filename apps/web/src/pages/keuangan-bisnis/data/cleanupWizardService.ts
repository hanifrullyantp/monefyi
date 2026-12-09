import { toRupiah } from '@domain/journal';
import { supabase } from '../../../lib/supabase';
import { findSystemAccount } from '../../../services/financeV2/accountService';
import { createJournalEntry } from '../../../services/financeV2/journalService';
import { backfillProjectJournalsForOrg } from '../../../services/financeV2/projectJournalBridge';

export interface UnsyncedTransactionItem {
  kind: 'income' | 'cost';
  id: string;
  projectId: string;
  projectName: string;
  date: string;
  amount: number;
  status: string;
  description: string;
}

export type CashOffsetKind = 'modal_disetor' | 'hutang_lain' | 'dividen';

export interface CashAdjustmentDraft {
  kasAccountId: string;
  kasAccountName: string;
  bookBalance: number;
  realBalance: number;
  diff: number;
  offsetKind: CashOffsetKind;
  entryDate: string;
  debitAccountName: string;
  creditAccountName: string;
  explanation: string;
  impactSummary: string;
}

export type FundingSourceKind = 'kas_utama' | 'pinjaman_owner';

export interface ProjectFundingDraft {
  kasProyekId: string;
  kasProyekName: string;
  projectId: string | null;
  sourceKind: FundingSourceKind;
  sourceAccountId?: string;
  sourceAccountName: string;
  amount: number;
  entryDate: string;
  explanation: string;
  impactSummary: string;
}

/**
 * Muat transaksi proyek aktif yang belum memiliki journal_entry_id (read-only).
 */
export async function loadUnsyncedItems(orgId: string): Promise<UnsyncedTransactionItem[]> {
  const { data: projects, error: pErr } = await supabase
    .from('planner_projects')
    .select('id, name')
    .eq('org_id', orgId);
  if (pErr) throw new Error(pErr.message);

  const projMap = new Map<string, string>();
  const projIds: string[] = [];
  for (const p of projects || []) {
    projMap.set(p.id as string, (p.name as string) || 'Proyek');
    projIds.push(p.id as string);
  }
  if (projIds.length === 0) return [];

  const [incRes, costRes] = await Promise.all([
    supabase
      .from('planner_project_incomes')
      .select('id, project_id, date, amount, status, description')
      .in('project_id', projIds)
      .is('journal_entry_id', null)
      .is('deleted_at', null),
    supabase
      .from('planner_cost_realizations')
      .select('id, project_id, date, total_amount, status, description')
      .in('project_id', projIds)
      .is('journal_entry_id', null)
      .is('deleted_at', null),
  ]);

  if (incRes.error) throw new Error(incRes.error.message);
  if (costRes.error) throw new Error(costRes.error.message);

  const out: UnsyncedTransactionItem[] = [];
  for (const row of incRes.data || []) {
    const status = String(row.status || 'received');
    if (status === 'cancelled' || status === 'dividend') continue;
    out.push({
      kind: 'income',
      id: row.id as string,
      projectId: row.project_id as string,
      projectName: projMap.get(row.project_id as string) || 'Proyek',
      date: String(row.date || '').slice(0, 10),
      amount: toRupiah(Number(row.amount) || 0),
      status,
      description: (row.description as string) || 'Pemasukan proyek',
    });
  }
  for (const row of costRes.data || []) {
    const status = String(row.status || 'recorded');
    if (status === 'cancelled' || status === 'dividend') continue;
    out.push({
      kind: 'cost',
      id: row.id as string,
      projectId: row.project_id as string,
      projectName: projMap.get(row.project_id as string) || 'Proyek',
      date: String(row.date || '').slice(0, 10),
      amount: toRupiah(Number(row.total_amount) || 0),
      status,
      description: (row.description as string) || 'Biaya proyek',
    });
  }

  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Susun DRAF jurnal penyesuaian saldo awal/riil kas (tidak memposting apa pun sebelum disetujui).
 */
export function buildRealCashAdjustmentDraft(input: {
  kasAccountId: string;
  kasAccountName: string;
  bookBalance: number;
  realBalance: number;
  offsetKind: CashOffsetKind;
  entryDate: string;
}): CashAdjustmentDraft | null {
  const book = toRupiah(input.bookBalance);
  const real = toRupiah(input.realBalance);
  const diff = toRupiah(real - book);
  if (diff === 0) return null;

  const isPositive = diff > 0;
  const offsetLabel =
    input.offsetKind === 'modal_disetor'
      ? 'Modal Disetor Pemilik'
      : input.offsetKind === 'hutang_lain'
        ? 'Pinjaman Pemilik (Hutang Lainnya)'
        : 'Penyesuaian Saldo Awal / Prive';

  return {
    kasAccountId: input.kasAccountId,
    kasAccountName: input.kasAccountName,
    bookBalance: book,
    realBalance: real,
    diff,
    offsetKind: input.offsetKind,
    entryDate: input.entryDate,
    debitAccountName: isPositive ? input.kasAccountName : offsetLabel,
    creditAccountName: isPositive ? offsetLabel : input.kasAccountName,
    explanation: isPositive
      ? `Saldo riil ${input.kasAccountName} (Rp ${real.toLocaleString('id-ID')}) lebih tinggi Rp ${diff.toLocaleString('id-ID')} dibanding buku besar (Rp ${book.toLocaleString('id-ID')}). Selisih dicatat sebagai penambahan kas dari ${offsetLabel} per tanggal cut-off ${input.entryDate}.`
      : `Saldo riil ${input.kasAccountName} (Rp ${real.toLocaleString('id-ID')}) lebih rendah Rp ${Math.abs(diff).toLocaleString('id-ID')} dibanding buku besar (Rp ${book.toLocaleString('id-ID')}). Selisih dicatat sebagai pengurangan kas terhadap ${offsetLabel}.`,
    impactSummary: isPositive
      ? `Kas & Aktiva naik +Rp ${diff.toLocaleString('id-ID')}; ${input.offsetKind === 'hutang_lain' ? 'Kewajiban' : 'Modal'} naik +Rp ${diff.toLocaleString('id-ID')}. Laba/Rugi tidak terdistorsi.`
      : `Kas & Aktiva turun -Rp ${Math.abs(diff).toLocaleString('id-ID')}; Modal/Ekuitas menyesuaikan -Rp ${Math.abs(diff).toLocaleString('id-ID')}.`,
  };
}

/** Posting DRAF penyesuaian kas (append-only via createJournalEntry). */
export async function postCashAdjustmentDraft(input: {
  orgId: string;
  userId?: string;
  draft: CashAdjustmentDraft;
}): Promise<string> {
  const absDiff = Math.abs(input.draft.diff);
  if (absDiff <= 0) throw new Error('Selisih saldo adalah Rp 0');

  const targetType =
    input.draft.diff < 0 && input.draft.offsetKind === 'modal_disetor'
      ? 'dividen'
      : input.draft.offsetKind;
  const offsetAcc =
    (await findSystemAccount(input.orgId, targetType)) ||
    (await findSystemAccount(input.orgId, 'modal_disetor'));
  if (!offsetAcc) {
    throw new Error(`Akun lawan (${targetType}) tidak ditemukan di COA organisasi.`);
  }

  const isPositive = input.draft.diff > 0;
  const entry = await createJournalEntry({
    orgId: input.orgId,
    entryDate: input.draft.entryDate,
    description: `Penyesuaian Saldo Riil (Cut-off) — ${input.draft.kasAccountName}`,
    referenceType: 'manual',
    createdBy: input.userId,
    lines: isPositive
      ? [
        { accountId: input.draft.kasAccountId, debit: absDiff, credit: 0, notes: 'Saldo riil kas cut-off' },
        { accountId: offsetAcc.id, debit: 0, credit: absDiff, notes: input.draft.creditAccountName },
      ]
      : [
        { accountId: offsetAcc.id, debit: absDiff, credit: 0, notes: input.draft.debitAccountName },
        { accountId: input.draft.kasAccountId, debit: 0, credit: absDiff, notes: 'Penyesuaian turun saldo riil' },
      ],
  });
  return entry.id;
}

/**
 * Susun DRAF pendanaan proyek negatif (Dr Kas Proyek / Cr Kas Utama atau Pinjaman Owner).
 */
export function buildProjectFundingDraft(input: {
  kasProyekId: string;
  kasProyekName: string;
  projectId: string | null;
  amount: number;
  sourceKind: FundingSourceKind;
  sourceAccountId?: string;
  sourceAccountName?: string;
  entryDate: string;
}): ProjectFundingDraft {
  const amt = Math.max(0, toRupiah(input.amount));
  const srcName =
    input.sourceKind === 'kas_utama'
      ? input.sourceAccountName || 'Kas Bisnis'
      : 'Pinjaman Pemilik (Hutang Lainnya)';
  return {
    kasProyekId: input.kasProyekId,
    kasProyekName: input.kasProyekName,
    projectId: input.projectId,
    sourceKind: input.sourceKind,
    sourceAccountId: input.sourceAccountId,
    sourceAccountName: srcName,
    amount: amt,
    entryDate: input.entryDate,
    explanation: `Menutup defisit ${input.kasProyekName} sebesar Rp ${amt.toLocaleString('id-ID')} melalui pendanaan dari ${srcName}.`,
    impactSummary:
      input.sourceKind === 'kas_utama'
        ? `${input.kasProyekName} naik +Rp ${amt.toLocaleString('id-ID')}, ${srcName} turun -Rp ${amt.toLocaleString('id-ID')} (Total Kas Bisnis tidak berubah).`
        : `${input.kasProyekName} naik +Rp ${amt.toLocaleString('id-ID')}, Pinjaman Pemilik naik +Rp ${amt.toLocaleString('id-ID')}.`,
  };
}

/** Posting DRAF pendanaan proyek (append-only). */
export async function postProjectFundingDraft(input: {
  orgId: string;
  userId?: string;
  draft: ProjectFundingDraft;
}): Promise<string> {
  if (input.draft.amount <= 0) throw new Error('Nominal pendanaan harus > Rp 0');
  let creditAccountId = input.draft.sourceAccountId;
  if (input.draft.sourceKind === 'pinjaman_owner' || !creditAccountId) {
    const loanAcc = await findSystemAccount(input.orgId, 'hutang_lain');
    if (!loanAcc) throw new Error('Akun Hutang Lainnya (Pinjaman Pemilik) tidak ditemukan.');
    creditAccountId = loanAcc.id;
  }

  const entry = await createJournalEntry({
    orgId: input.orgId,
    entryDate: input.draft.entryDate,
    description: `Pendanaan proyek dari ${input.draft.sourceAccountName} — ${input.draft.kasProyekName}`,
    referenceType: input.draft.sourceKind === 'kas_utama' ? 'transfer' : 'manual',
    createdBy: input.userId,
    lines: [
      {
        accountId: input.draft.kasProyekId,
        debit: input.draft.amount,
        credit: 0,
        projectId: input.draft.projectId ?? undefined,
        notes: `Pendanaan masuk dari ${input.draft.sourceAccountName}`,
      },
      {
        accountId: creditAccountId,
        debit: 0,
        credit: input.draft.amount,
        notes: `Pendanaan untuk ${input.draft.kasProyekName}`,
      },
    ],
  });
  return entry.id;
}

/** Jalankan backfill 1-klik untuk transaksi proyek yang belum tersinkron ke jurnal. */
export async function syncAllUnsyncedTransactions(orgId: string, userId?: string) {
  return backfillProjectJournalsForOrg(orgId, userId);
}

