import { toRupiah } from '@domain/journal';
import { supabase } from '../../../lib/supabase';
import { findSystemAccount } from '../../../services/financeV2/accountService';
import { createJournalEntry } from '../../../services/financeV2/journalService';
import { backfillProjectJournalsForOrg, reverseProjectJournal } from '../../../services/financeV2/projectJournalBridge';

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

export interface OrphanProjectJournalItem {
  journalId: string;
  entryDate: string;
  referenceType: 'project_expense' | 'project_income';
  projectId: string | null;
  projectName: string;
  amount: number;
  description: string;
}

/**
 * Fungsi murni untuk menyaring jurnal proyek yang baris sumbernya sudah dihapus/tidak valid
 * serta belum pernah dibuatkan jurnal pembalik (`reversal`).
 */
export function findOrphanProjectJournalsFromRows(input: {
  entries: Array<{
    id: string;
    entry_date: string;
    reference_type: string | null;
    reference_id: string | null;
    total_amount: number;
    description: string | null;
  }>;
  linesByJournal: Map<string, Array<{ account_id: string; project_id: string | null }>>;
  accountProjectMap: Map<string, string | null>;
  projectNames: Map<string, string>;
  validCostIds: Set<string>;
  validIncomeIds: Set<string>;
}): OrphanProjectJournalItem[] {
  const reversedOriginIds = new Set<string>();
  for (const e of input.entries) {
    if (e.reference_type === 'reversal' && e.reference_id) {
      reversedOriginIds.add(e.reference_id);
    }
  }

  const out: OrphanProjectJournalItem[] = [];
  for (const e of input.entries) {
    if (e.reference_type !== 'project_expense' && e.reference_type !== 'project_income') continue;
    if (reversedOriginIds.has(e.id)) continue;

    const isCostOrphan = e.reference_type === 'project_expense' && (!e.reference_id || !input.validCostIds.has(e.reference_id));
    const isIncOrphan = e.reference_type === 'project_income' && (!e.reference_id || !input.validIncomeIds.has(e.reference_id));
    if (!isCostOrphan && !isIncOrphan) continue;

    const lines = input.linesByJournal.get(e.id) || [];
    let projectId: string | null = null;
    for (const l of lines) {
      projectId = l.project_id ?? input.accountProjectMap.get(l.account_id) ?? null;
      if (projectId) break;
    }
    if (!projectId) continue;

    out.push({
      journalId: e.id,
      entryDate: String(e.entry_date || '').slice(0, 10),
      referenceType: e.reference_type,
      projectId,
      projectName: input.projectNames.get(projectId) || 'Proyek',
      amount: toRupiah(e.total_amount),
      description: e.description || (e.reference_type === 'project_expense' ? 'Biaya proyek terhapus' : 'Pemasukan proyek terhapus'),
    });
  }
  return out.sort((a, b) => b.entryDate.localeCompare(a.entryDate));
}

/**
 * Muat jurnal `project_expense` / `project_income` yatim yang baris sumbernya sudah dihapus
 * di halaman Proyek namun jurnalnya belum pernah dibalik.
 */
export async function loadOrphanProjectJournals(orgId: string): Promise<OrphanProjectJournalItem[]> {
  const [projRes, accRes, entRes] = await Promise.all([
    supabase.from('planner_projects').select('id, name').eq('org_id', orgId),
    supabase.from('planner_finance_accounts').select('id, project_id').eq('org_id', orgId),
    supabase
      .from('planner_journal_entries')
      .select('id, entry_date, reference_type, reference_id, total_amount, description')
      .eq('org_id', orgId)
      .in('reference_type', ['project_expense', 'project_income', 'reversal'])
      .order('entry_date', { ascending: false })
      .limit(3000),
  ]);
  if (projRes.error) throw new Error(projRes.error.message);
  if (accRes.error) throw new Error(accRes.error.message);
  if (entRes.error) throw new Error(entRes.error.message);

  const projectNames = new Map<string, string>();
  const projIds: string[] = [];
  for (const p of projRes.data || []) {
    projectNames.set(p.id as string, (p.name as string) || 'Proyek');
    projIds.push(p.id as string);
  }
  if (projIds.length === 0) return [];

  const accountProjectMap = new Map<string, string | null>();
  for (const a of accRes.data || []) {
    accountProjectMap.set(a.id as string, (a.project_id as string) ?? null);
  }

  const [costRes, incRes] = await Promise.all([
    supabase
      .from('planner_cost_realizations')
      .select('id, status, deleted_at')
      .in('project_id', projIds),
    supabase
      .from('planner_project_incomes')
      .select('id, status, deleted_at')
      .in('project_id', projIds),
  ]);
  if (costRes.error) throw new Error(costRes.error.message);
  if (incRes.error) throw new Error(incRes.error.message);

  const validCostIds = new Set<string>();
  for (const c of costRes.data || []) {
    const st = String(c.status || '');
    if (!c.deleted_at && st !== 'cancelled' && st !== 'dividend') {
      validCostIds.add(c.id as string);
    }
  }
  const validIncomeIds = new Set<string>();
  for (const i of incRes.data || []) {
    const st = String(i.status || '');
    if (!i.deleted_at && st !== 'cancelled' && st !== 'dividend') {
      validIncomeIds.add(i.id as string);
    }
  }

  const candidateIds = (entRes.data || [])
    .filter(e => e.reference_type === 'project_expense' || e.reference_type === 'project_income')
    .map(e => e.id as string);

  const linesByJournal = new Map<string, Array<{ account_id: string; project_id: string | null }>>();
  for (let i = 0; i < candidateIds.length; i += 250) {
    const chunk = candidateIds.slice(i, i + 250);
    const { data: lines, error: lErr } = await supabase
      .from('planner_journal_lines')
      .select('journal_id, account_id, project_id')
      .in('journal_id', chunk);
    if (lErr) throw new Error(lErr.message);
    for (const l of lines || []) {
      const jid = l.journal_id as string;
      const arr = linesByJournal.get(jid) ?? [];
      arr.push({ account_id: l.account_id as string, project_id: (l.project_id as string) ?? null });
      linesByJournal.set(jid, arr);
    }
  }

  return findOrphanProjectJournalsFromRows({
    entries: (entRes.data || []).map(e => ({
      id: e.id as string,
      entry_date: String(e.entry_date || ''),
      reference_type: (e.reference_type as string) ?? null,
      reference_id: (e.reference_id as string) ?? null,
      total_amount: Number(e.total_amount) || 0,
      description: (e.description as string) ?? null,
    })),
    linesByJournal,
    accountProjectMap,
    projectNames,
    validCostIds,
    validIncomeIds,
  });
}

/** Buat jurnal pembalik append-only untuk daftar jurnal yatim yang disetujui user. */
export async function reverseOrphanJournals(
  journalIds: string[],
  reason = 'Jurnal pembalik transaksi proyek yang sudah dihapus',
): Promise<number> {
  let reversed = 0;
  for (const jid of journalIds) {
    const res = await reverseProjectJournal(jid, reason);
    if (res) reversed++;
  }
  return reversed;
}

/**
 * Catat pengeluaran/pengambilan omzet/laba pemilik dari kas proyek selesai (`Dr Dividen / Cr Kas Proyek`)
 * bila dana proyek sudah tidak berada di kas usaha.
 */
export async function postOwnerWithdrawalForCompletedProject(input: {
  orgId: string;
  userId?: string;
  kasAccountId: string;
  kasAccountName: string;
  projectId: string;
  projectName: string;
  amount: number;
  entryDate: string;
}): Promise<string> {
  const amt = toRupiah(input.amount);
  if (amt <= 0) throw new Error('Nominal pengambilan harus > Rp 0');

  const divAcc =
    (await findSystemAccount(input.orgId, 'dividen')) ||
    (await findSystemAccount(input.orgId, 'modal_disetor'));
  if (!divAcc) {
    throw new Error('Akun Dividen / Penarikan Pemilik tidak ditemukan di COA.');
  }

  const entry = await createJournalEntry({
    orgId: input.orgId,
    entryDate: input.entryDate,
    description: `Penarikan omzet/laba pemilik (proyek selesai) — ${input.projectName}`,
    referenceType: 'dividend',
    referenceId: input.projectId,
    createdBy: input.userId,
    lines: [
      {
        accountId: divAcc.id,
        debit: amt,
        credit: 0,
        projectId: input.projectId,
        notes: `Pengambilan pemilik dari ${input.kasAccountName}`,
      },
      {
        accountId: input.kasAccountId,
        debit: 0,
        credit: amt,
        projectId: input.projectId,
        notes: `Kas proyek ${input.projectName} sudah dicairkan/digunakan`,
      },
    ],
  });
  return entry.id;
}

