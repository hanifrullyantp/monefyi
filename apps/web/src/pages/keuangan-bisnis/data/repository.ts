/**
 * Repository I/O Keuangan Bisnis → Supabase.
 *
 * Semua operasi tulis memakai layanan F1 yang sudah teruji (financeV2 services,
 * incomeService, costService) sehingga setiap mutasi menghasilkan jurnal seimbang
 * lewat RPC `planner_post_journal` dan menghormati kunci periode tutup bulan.
 */
import { supabase } from '../../../lib/supabase';
import { orgToday } from '@domain/dates';
import type { Project as DbProject } from '../../../store/appStore';
import type {
  FinanceAccount, InvestorTransaction, OpexBudget, OpexRealization, DebtPaymentRecord,
} from '../../../types/financeV2';
import { ensureChartOfAccounts, findSystemAccount, loadAccounts } from '../../../services/financeV2/accountService';
import { createJournalEntry } from '../../../services/financeV2/journalService';
import { createKasAccount, transferKas, closeProjectFinance, getOrCreateProjectKasAccount } from '../../../services/financeV2/kasService';
import { loadReceivables, createReceivable, recordReceivablePayment, loadReceivablePayments } from '../../../services/financeV2/receivableService';
import { loadPayables, createPayable, recordPayablePayment, loadPayablePayments } from '../../../services/financeV2/payableService';
import {
  loadCounterparties,
  createExternalCounterparty,
  type CounterpartyOption,
} from '../../../services/financeV2/counterpartyService';
import {
  loadGroupedPartyDebtSummary,
  type PartyDebtSummaryRow,
} from '../../../services/financeV2/partyLedgerService';
import { loadInventoryItems, createInventoryItem, adjustStock } from '../../../services/financeV2/inventoryService';
import { loadFixedAssets, createFixedAsset } from '../../../services/financeV2/fixedAssetService';
import { loadPrepaidItems, createPrepaidItem } from '../../../services/financeV2/prepaidService';
import { loadInvestors, createInvestor, recordInvestorTransaction } from '../../../services/financeV2/investorService';
import { loadOpexCategories, createOpexCategory, upsertOpexBudget, createOpexRealization } from '../../../services/financeV2/opexService';
import { reverseProjectJournal } from '../../../services/financeV2/projectJournalBridge';
import {
  loadProjectCashBalances,
  loadOwnerReviewQueue,
  resolveOwnerReviewItem,
  type FinanceReviewQueueItem,
} from '../../../services/financeV2/projectCashLedgerService';
import { createProjectIncome } from '../../../services/incomeService';
import { createCostRealization } from '../../../services/costService';
import {
  computeLedgerTotals, mapKasAccounts, mapJournalsToCashFlows, mapReceivables, mapPayables,
  mapInventory, mapFixedAssets, mapPrepaid, mapInvestors, mapDividends, mapLabaDitahan,
  mapOpexToPosBiaya, mapProjects, investmentTypeToDb, parsePosBiayaId, computeMonthlyTrend,
  type LedgerTotals, type RawJournalEntry, type MonthlyTrendPoint,
} from './dbAdapter';
import { counterAccountForCategory } from './categories';
import type {
  KasAkun, KasTransaksi, Piutang, StokBahan, Properti, PraBayar, HutangDagang, HutangPajak,
  HutangLainnya, Investor, LabaDitahan, PosBiaya, Project, Dividen, Transaction,
} from '../types';

export interface BizFinanceData {
  accounts: FinanceAccount[];
  journals: RawJournalEntry[];
  ledger: LedgerTotals;
  kasAkun: KasAkun[];
  kasTransaksi: KasTransaksi[];
  transactions: Transaction[];
  piutang: Piutang[];
  stok: StokBahan[];
  properti: Properti[];
  praBayar: PraBayar[];
  hutangDagang: HutangDagang[];
  hutangPajak: HutangPajak[];
  hutangLainnya: HutangLainnya[];
  investor: Investor[];
  labaDitahan: LabaDitahan[];
  posBiaya: PosBiaya[];
  project: Project[];
  dividen: Dividen[];
  trend: MonthlyTrendPoint[];
  reviewQueue: FinanceReviewQueueItem[];
  counterparties: CounterpartyOption[];
  partyDebtSummary: PartyDebtSummaryRow[];
  payablePayments: DebtPaymentRecord[];
  receivablePayments: DebtPaymentRecord[];
  journalCount: number;
  /** true bila jumlah jurnal mencapai batas muat (tren/mutasi lama mungkin terpotong). */
  journalTruncated: boolean;
  loadedAt: string;
}

export const JOURNAL_PAGE_SIZE = 1000;
export const JOURNAL_MAX_ROWS = 3000;

/** Bulan aktif modul (−5 s.d. +1 dari bulan berjalan), format YYYY-MM. */
export function bizMonths(today = orgToday()): string[] {
  const [y, m] = today.split('-').map(Number);
  const out: string[] = [];
  for (let i = -5; i <= 1; i++) {
    const d = new Date(Date.UTC(y, m - 1 + i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}

async function loadJournals(orgId: string): Promise<RawJournalEntry[]> {
  const out: RawJournalEntry[] = [];
  for (let from = 0; from < JOURNAL_MAX_ROWS; from += JOURNAL_PAGE_SIZE) {
    const { data, error } = await supabase
      .from('planner_journal_entries')
      .select('id, entry_date, description, reference_type, reference_id, created_at, lines:planner_journal_lines(id, account_id, debit, credit, notes, project_id)')
      .eq('org_id', orgId)
      .order('entry_date', { ascending: false })
      .order('created_at', { ascending: false })
      .range(from, from + JOURNAL_PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    const rows = (data || []) as unknown as RawJournalEntry[];
    out.push(...rows.map(r => ({
      ...r,
      lines: (r.lines || []).map(l => ({ ...l, debit: Number(l.debit) || 0, credit: Number(l.credit) || 0 })),
    })));
    if (rows.length < JOURNAL_PAGE_SIZE) break;
  }
  return out;
}

async function loadOpexRange(orgId: string, months: string[]) {
  const first = `${months[0]}-01`;
  const last = months[months.length - 1];
  const [ly, lm] = last.split('-').map(Number);
  const endExclusive = lm === 12 ? `${ly + 1}-01-01` : `${ly}-${String(lm + 1).padStart(2, '0')}-01`;
  const years = Array.from(new Set(months.map(m => Number(m.slice(0, 4)))));

  const [budgetsRes, realRes] = await Promise.all([
    supabase.from('planner_opex_budgets').select('*').eq('org_id', orgId).in('period_year', years),
    supabase.from('planner_opex_realizations').select('*').eq('org_id', orgId)
      .gte('paid_date', first).lt('paid_date', endExclusive),
  ]);
  if (budgetsRes.error) throw new Error(budgetsRes.error.message);
  if (realRes.error) throw new Error(realRes.error.message);
  const budgets = (budgetsRes.data || []).map(b => ({
    ...b, planned_amount: Number(b.planned_amount) || 0,
    period_month: Number(b.period_month), period_year: Number(b.period_year),
  })) as OpexBudget[];
  const realizations = (realRes.data || []).map(r => ({ ...r, amount: Number(r.amount) || 0 })) as OpexRealization[];
  return { budgets, realizations };
}

async function loadInvestorTransactions(investorIds: string[]): Promise<InvestorTransaction[]> {
  if (investorIds.length === 0) return [];
  const { data, error } = await supabase
    .from('planner_investor_transactions')
    .select('*')
    .in('investor_id', investorIds)
    .order('trans_date', { ascending: false });
  if (error) throw new Error(error.message);
  return (data || []).map(t => ({ ...t, amount: Number(t.amount) || 0 })) as InvestorTransaction[];
}

/** Muat seluruh data modul untuk satu organisasi. */
export type FinanceLoadStage =
  | 'org' | 'coa' | 'accounts' | 'journals' | 'receivables' | 'payables' | 'inventory'
  | 'fixed_assets' | 'prepaid' | 'investors' | 'opex' | 'project_cash' | 'review_queue'
  | 'counterparties' | 'party_debt' | 'debt_payments' | 'mapping';

export const FINANCE_LOAD_STAGE_LABELS: Record<FinanceLoadStage, string> = {
  org: 'Organisasi',
  coa: 'Chart of Accounts',
  accounts: 'Akun Keuangan',
  journals: 'Jurnal Buku Besar',
  receivables: 'Piutang',
  payables: 'Hutang',
  inventory: 'Persediaan',
  fixed_assets: 'Aset Tetap',
  prepaid: 'Biaya Dibayar Di Muka',
  investors: 'Investor',
  opex: 'Biaya Operasional',
  project_cash: 'Kas Proyek',
  review_queue: 'Antrean Tinjauan Pemilik',
  counterparties: 'Pihak Terkait',
  party_debt: 'Ringkasan Hutang/Piutang Pihak',
  debt_payments: 'Pembayaran Hutang/Piutang',
  mapping: 'Pemetaan Data',
};

const OPTIONAL_SCHEMA_ERROR_CODES = new Set(['PGRST202', 'PGRST205', '42883', '42P01']);

function isMissingOptionalSchemaError(error: unknown): boolean {
  const candidate = error as { code?: unknown; message?: unknown } | null;
  const code = typeof candidate?.code === 'string' ? candidate.code : null;
  if (code && OPTIONAL_SCHEMA_ERROR_CODES.has(code)) return true;
  const message = typeof candidate?.message === 'string'
    ? candidate.message
    : error instanceof Error
      ? error.message
      : String(error ?? '');
  return /does not exist|schema cache/i.test(message);
}

function trackOptionalSchema<T>(stage: FinanceLoadStage, promise: Promise<T>): Promise<T> {
  return promise.catch((error: unknown) => {
    if (isMissingOptionalSchemaError(error)) return [] as unknown as T;
    throw new FinanceLoadError(stage, error);
  });
}

export interface FinanceLoadErrorInfo {
  stage: FinanceLoadStage;
  code: string | null;
  detail: string;
}

export class FinanceLoadError extends Error {
  readonly stage: FinanceLoadStage;
  readonly code: string | null;

  constructor(stage: FinanceLoadStage, cause: unknown) {
    const detail = cause instanceof Error ? cause.message : String(cause);
    super(detail);
    this.name = 'FinanceLoadError';
    this.stage = stage;
    const rawCode = (cause as { code?: unknown } | null)?.code;
    this.code = typeof rawCode === 'string' ? rawCode : null;
  }
}

export async function loadBizFinanceData(orgId: string, projects: DbProject[]): Promise<BizFinanceData> {
  try {
    return await loadBizFinanceDataInner(orgId, projects);
  } catch (e) {
    if (e instanceof FinanceLoadError) throw e;
    throw new FinanceLoadError('mapping', e);
  }
}

/** Organisasi baru dianggap kosong bila belum ada jurnal maupun data operasional apa pun. */
export function isFinanceDataEmpty(data: BizFinanceData): boolean {
  return data.journals.length === 0
    && data.piutang.length === 0
    && data.hutangDagang.length === 0
    && data.hutangPajak.length === 0
    && data.hutangLainnya.length === 0
    && data.stok.length === 0
    && data.properti.length === 0
    && data.praBayar.length === 0
    && data.investor.length === 0
    && data.posBiaya.length === 0;
}

/** Data kosong (bukan mock) untuk state loading/empty pada mode database. */
export function emptyBizFinanceData(): BizFinanceData {
  return {
    accounts: [],
    journals: [],
    ledger: {
      totalKasBisnis: 0, totalKasProject: 0, totalPiutang: 0, totalStok: 0, totalProperti: 0,
      totalPraBayar: 0, totalHutangDagang: 0, totalHutangPajak: 0, totalHutangLainnya: 0,
      totalModalInvestor: 0, totalLabaDitahan: 0,
      labaBerjalan: 0, totalPendapatan: 0, totalBeban: 0, totalAktiva: 0, totalPasiva: 0,
      selisih: 0, isBalanced: true,
    },
    kasAkun: [], kasTransaksi: [], transactions: [], piutang: [], stok: [], properti: [],
    praBayar: [], hutangDagang: [], hutangPajak: [], hutangLainnya: [], investor: [],
    labaDitahan: [], posBiaya: [], project: [], dividen: [], trend: [], reviewQueue: [],
    counterparties: [], partyDebtSummary: [], payablePayments: [], receivablePayments: [],
    journalCount: 0, journalTruncated: false, loadedAt: '',
  };
}

async function loadBizFinanceDataInner(orgId: string, projects: DbProject[]): Promise<BizFinanceData> {
  try {
    await ensureChartOfAccounts(orgId);
  } catch (e) {
    throw new FinanceLoadError('coa', e);
  }
  const months = bizMonths();
  const track = <T>(stage: FinanceLoadStage, p: Promise<T>): Promise<T> =>
    p.catch(e => { throw new FinanceLoadError(stage, e); });
  const [rawAccounts, journals, receivables, payables, inventory, assets, prepaid, investorsDb, opexCats, opexRange, projectBalances, reviewQueue, counterparties, partyDebtSummary, payablePayments, receivablePayments] =
    await Promise.all([
      track('accounts', loadAccounts(orgId)),
      track('journals', loadJournals(orgId)),
      track('receivables', loadReceivables(orgId)),
      track('payables', loadPayables(orgId)),
      track('inventory', loadInventoryItems(orgId)),
      track('fixed_assets', loadFixedAssets(orgId)),
      track('prepaid', loadPrepaidItems(orgId)),
      track('investors', loadInvestors(orgId)),
      track('opex', loadOpexCategories(orgId)),
      track('opex', loadOpexRange(orgId, months)),
      trackOptionalSchema('project_cash', loadProjectCashBalances(orgId)),
      trackOptionalSchema('review_queue', loadOwnerReviewQueue(orgId, 'pending')),
      trackOptionalSchema('counterparties', loadCounterparties(orgId)),
      trackOptionalSchema('party_debt', loadGroupedPartyDebtSummary(orgId)),
      trackOptionalSchema('debt_payments', loadPayablePayments(orgId)),
      trackOptionalSchema('debt_payments', loadReceivablePayments(orgId)),
    ]);

  // Satu sumber kebenaran kas proyek: sinkronkan nilai kas proyek langsung dari v_project_cash_ledger
  const balanceByProjectId = new Map(projectBalances.map(b => [b.projectId, b.liveCashRupiah]));
  const accounts = rawAccounts.map(a => {
    if (a.type === 'kas' && a.project_id && balanceByProjectId.has(a.project_id)) {
      return { ...a, current_balance: balanceByProjectId.get(a.project_id)! };
    }
    return a;
  });

  const ledger = computeLedgerTotals(accounts);
  const kasAkun = mapKasAccounts(accounts);
  const { kasTransaksi, transactions } = mapJournalsToCashFlows(journals, accounts);
  const investor = mapInvestors(investorsDb);
  const investorTx = await loadInvestorTransactions(investorsDb.map(i => i.id));
  const { hutangDagang, hutangPajak, hutangLainnya } = mapPayables(payables);

  return {
    accounts,
    journals,
    ledger,
    kasAkun,
    kasTransaksi,
    transactions,
    piutang: mapReceivables(receivables),
    stok: mapInventory(inventory),
    properti: mapFixedAssets(assets),
    praBayar: mapPrepaid(prepaid),
    hutangDagang,
    hutangPajak,
    hutangLainnya,
    investor,
    labaDitahan: mapLabaDitahan(accounts),
    posBiaya: mapOpexToPosBiaya(opexCats, opexRange.budgets, opexRange.realizations, months),
    project: mapProjects(projects, kasAkun),
    dividen: mapDividends(
      investor,
      investorTx,
      computeMonthlyTrend(journals, accounts, months.slice(0, 6)).find(t => t.periode === orgToday().slice(0, 7))?.profit ?? 0,
      orgToday().slice(0, 7),
    ),
    trend: computeMonthlyTrend(journals, accounts, months.slice(0, 6)),
    reviewQueue,
    counterparties,
    partyDebtSummary,
    payablePayments,
    receivablePayments,
    journalCount: journals.length,
    journalTruncated: journals.length >= JOURNAL_MAX_ROWS,
    loadedAt: new Date().toISOString(),
  };
}

/** Muat ringan khusus kewajiban/hutang (1 query `planner_payables`, tanpa 17-query fan-out). */
export async function loadBizPayablesOnly(orgId: string): Promise<{
  hutangDagang: HutangDagang[];
  hutangPajak: HutangPajak[];
  hutangLainnya: HutangLainnya[];
}> {
  const payables = await loadPayables(orgId);
  return mapPayables(payables);
}

/** Muat ringan khusus stok material (1 query `planner_inventory_items`, opsional aset/prabayar bila diminta). */
export async function loadBizStockOnly(
  orgId: string,
  opts?: { includeFixedAssets?: boolean; includePrepaid?: boolean },
): Promise<{
  stok: StokBahan[];
  properti: Properti[];
  praBayar: PraBayar[];
  totalStok: number;
  totalProperti: number;
  totalPraBayar: number;
}> {
  const [inventory, assets, prepaid] = await Promise.all([
    loadInventoryItems(orgId),
    opts?.includeFixedAssets
      ? trackOptionalSchema('fixed_assets', loadFixedAssets(orgId))
      : Promise.resolve([]),
    opts?.includePrepaid
      ? trackOptionalSchema('prepaid', loadPrepaidItems(orgId))
      : Promise.resolve([]),
  ]);
  const stok = mapInventory(inventory);
  const properti = mapFixedAssets(assets);
  const praBayar = mapPrepaid(prepaid);
  const totalStok = stok.reduce(
    (s, x) => s + Math.round(Number(x.total_nilai) || (Number(x.jumlah) || 0) * (Number(x.harga_satuan) || 0)),
    0,
  );
  const totalProperti = properti.reduce((s, p) => s + Math.round(Number(p.nilai_sekarang ?? p.nilai_beli) || 0), 0);
  const totalPraBayar = praBayar.reduce((s, p) => s + Math.round(Number(p.total_bayar) || 0), 0);
  return { stok, properti, praBayar, totalStok, totalProperti, totalPraBayar };
}

// ───────────────────────── AKSI TULIS ─────────────────────────

export { resolveOwnerReviewItem, createExternalCounterparty };

export interface ActorCtx {
  orgId: string;
  userId?: string;
}

async function requireAccount(orgId: string, type: Parameters<typeof findSystemAccount>[1], fallback?: Parameters<typeof findSystemAccount>[1]) {
  const acc = await findSystemAccount(orgId, type) || (fallback ? await findSystemAccount(orgId, fallback) : null);
  if (!acc) throw new Error(`Akun sistem '${type}' belum tersedia di Chart of Accounts.`);
  return acc;
}

export async function createKasWithOpening(ctx: ActorCtx, input: { nama: string; saldoAwal: number; tanggal?: string }) {
  const kas = await createKasAccount({ orgId: ctx.orgId, name: input.nama });
  if (input.saldoAwal > 0) {
    const modal = await requireAccount(ctx.orgId, 'modal_disetor');
    await createJournalEntry({
      orgId: ctx.orgId,
      entryDate: input.tanggal,
      description: `Saldo awal ${input.nama}`,
      referenceType: 'opening',
      referenceId: kas.id,
      createdBy: ctx.userId,
      lines: [
        { accountId: kas.id, debit: input.saldoAwal, credit: 0 },
        { accountId: modal.id, debit: 0, credit: input.saldoAwal },
      ],
    });
  }
  return kas;
}

export async function ensureProjectKas(ctx: ActorCtx, projectId: string, projectName: string) {
  return getOrCreateProjectKasAccount(ctx.orgId, projectId, projectName);
}

/**
 * Catat transaksi kas.
 * - Pendapatan project + project → `createProjectIncome` (RPC atomik, jurnal ke Kas Proyek).
 * - Biaya material/tenaga/HPP + project → `createCostRealization` (RPC atomik, RAP opsional).
 * - Selain itu → jurnal manual kas ↔ akun lawan sesuai kategori.
 */
export async function postCashTransaction(ctx: ActorCtx, input: {
  kasId: string;
  jenis: 'masuk' | 'keluar';
  amount: number;
  categoryId: string;
  description: string;
  date: string;
  projectId?: string;
  rapItemId?: string;
}): Promise<void> {
  const amount = Math.round(input.amount);
  if (!(amount > 0)) throw new Error('Nominal harus lebih dari 0.');
  if (!input.description.trim()) throw new Error('Keterangan wajib diisi.');
  const rule = counterAccountForCategory(input.categoryId, input.jenis);
  const actor = ctx.userId || 'bizfinance';

  if (input.projectId && input.jenis === 'masuk' && rule.projectIncome) {
    await createProjectIncome({
      project_id: input.projectId,
      date: input.date,
      amount,
      category: 'termin',
      description: input.description.trim(),
      payment_method: 'transfer',
      status: 'received',
      recorded_by: actor,
    });
    return;
  }
  if (input.projectId && input.jenis === 'keluar' && rule.projectCost) {
    await createCostRealization({
      project_id: input.projectId,
      rap_item_id: input.rapItemId || null,
      date: input.date,
      description: input.description.trim(),
      total_amount: amount,
      payment_method: 'cash',
      status: 'recorded',
      recorded_by: actor,
    });
    return;
  }

  const counter = await requireAccount(ctx.orgId, rule.type, rule.type.startsWith('hpp_') ? 'hpp_uncategorized' : undefined);
  const kasLine = input.jenis === 'masuk'
    ? { accountId: input.kasId, debit: amount, credit: 0 }
    : { accountId: input.kasId, debit: 0, credit: amount };
  const counterLine = input.jenis === 'masuk'
    ? { accountId: counter.id, debit: 0, credit: amount, needsReview: rule.needsReview }
    : { accountId: counter.id, debit: amount, credit: 0, needsReview: rule.needsReview };
  await createJournalEntry({
    orgId: ctx.orgId,
    entryDate: input.date,
    description: input.description.trim(),
    referenceType: 'manual',
    createdBy: ctx.userId,
    lines: [
      { ...kasLine, projectId: input.projectId },
      { ...counterLine, projectId: input.projectId },
    ],
  });
}

export async function postTransfer(ctx: ActorCtx, input: { fromId: string; toId: string; amount: number; description?: string; date?: string }) {
  await transferKas({
    orgId: ctx.orgId,
    fromAccountId: input.fromId,
    toAccountId: input.toId,
    amount: Math.round(input.amount),
    description: input.description,
    entryDate: input.date,
    createdBy: ctx.userId,
  });
}

export async function reverseTransaction(journalId: string, reason?: string) {
  const id = await reverseProjectJournal(journalId, reason);
  if (!id) throw new Error('Jurnal tidak dapat dibalik (tidak ditemukan atau sudah dibalik).');
}

export async function addReceivable(
  ctx: ActorCtx,
  p: Omit<Piutang, 'id'> & {
    party_id: string;
    party_kind?: string;
    contra_account_type?: 'pendapatan_proyek' | 'kas';
    kas_id?: string;
  },
) {
  await createReceivable({
    orgId: ctx.orgId,
    debtorType: p.jenis === 'orang' ? 'person' : p.jenis === 'project' ? 'project' : 'company',
    debtorName: p.nama_peminjam,
    debtorProjectId: p.project_id,
    partyId: p.party_id,
    partyKind: p.party_kind,
    amount: p.jumlah,
    dueDate: p.tanggal_jatuh_tempo || undefined,
    notes: p.catatan,
    contraAccountType: p.contra_account_type,
    kasAccountId: p.kas_id,
    createdBy: ctx.userId,
  });
}

export async function settleReceivable(ctx: ActorCtx, p: Piutang, kasId: string, amount?: number) {
  const payAmount = amount && amount > 0 ? amount : p.jumlah;
  await recordReceivablePayment({
    orgId: ctx.orgId,
    receivableId: p.id,
    amount: payAmount,
    kasAccountId: kasId,
    notes: `Pembayaran piutang ${p.nama_peminjam}`,
    createdBy: ctx.userId,
  });
}

export async function addPayable(
  ctx: ActorCtx,
  h: Omit<HutangDagang, 'id'> & {
    party_id: string;
    party_kind?: string;
    contra_account_type?: 'kas' | 'beban_opex' | 'hpp_uncategorized';
    kas_id?: string;
  },
  category: 'dagang' | 'pajak' | 'lain' = 'dagang',
) {
  await createPayable({
    orgId: ctx.orgId,
    creditorType: h.party_kind || 'vendor',
    creditorName: h.nama_kreditur,
    creditorProjectId: h.project_id,
    partyId: h.party_id,
    partyKind: h.party_kind,
    category,
    amount: h.jumlah,
    dueDate: h.jatuh_tempo || undefined,
    notes: h.catatan,
    contraAccountType: h.contra_account_type,
    kasAccountId: h.kas_id,
    createdBy: ctx.userId,
  });
}

export async function settlePayable(ctx: ActorCtx, payableId: string, amount: number, kasId: string, label: string) {
  await recordPayablePayment({
    orgId: ctx.orgId, payableId, amount, kasAccountId: kasId,
    notes: `Pembayaran hutang ${label}`, createdBy: ctx.userId,
  });
}

export async function addStock(ctx: ActorCtx, s: Omit<StokBahan, 'id'>, kasId?: string) {
  const item = await createInventoryItem({
    orgId: ctx.orgId, name: s.nama_bahan, unit: s.satuan, qty: 0,
    unitCost: s.harga_satuan, minStock: s.stok_minimum, location: s.catatan,
  });
  if (s.jumlah > 0) {
    await adjustStock({
      orgId: ctx.orgId, itemId: item.id, qtyDelta: s.jumlah, unitCost: s.harga_satuan,
      reason: `Pembelian stok ${s.nama_bahan}`, kasAccountId: kasId, createdBy: ctx.userId,
    });
  }
}

export async function useStock(ctx: ActorCtx, itemId: string, qty: number, reason: string) {
  await adjustStock({ orgId: ctx.orgId, itemId, qtyDelta: -Math.abs(qty), reason, createdBy: ctx.userId });
}

export async function addFixedAsset(ctx: ActorCtx, p: Omit<Properti, 'id'>) {
  await createFixedAsset({
    orgId: ctx.orgId, name: p.nama_aset, category: p.kategori, purchaseDate: p.tanggal_beli,
    purchaseValue: p.nilai_beli, usefulLifeMonths: p.umur_pakai_bulan || undefined,
    depreciationMethod: p.umur_pakai_bulan > 0 ? 'straight' : 'none',
    notes: [p.kondisi !== 'Baik' ? `Kondisi: ${p.kondisi}` : '', p.catatan].filter(Boolean).join(' · '),
    createdBy: ctx.userId,
  });
}

export async function addPrepaid(ctx: ActorCtx, p: Omit<PraBayar, 'id'>) {
  await createPrepaidItem({
    orgId: ctx.orgId, name: p.nama_item, totalAmount: p.total_bayar,
    startDate: p.tanggal_mulai, endDate: p.tanggal_selesai, notes: p.catatan, createdBy: ctx.userId,
  });
}

export async function addInvestor(ctx: ActorCtx, inv: Omit<Investor, 'id'>) {
  const created = await createInvestor({
    orgId: ctx.orgId, name: inv.nama_investor, investmentType: investmentTypeToDb(inv.jenis_investasi) ?? undefined,
    sharePct: inv.persentase_bagi_hasil, joinedDate: inv.tanggal_masuk, notes: inv.catatan,
  });
  if (inv.jumlah_investasi > 0) {
    await recordInvestorTransaction({
      orgId: ctx.orgId, investorId: created.id, type: 'invest', amount: inv.jumlah_investasi,
      transDate: inv.tanggal_masuk, notes: 'Setoran modal awal', createdBy: ctx.userId,
    });
  }
}

export async function payDividend(ctx: ActorCtx, d: Dividen) {
  await recordInvestorTransaction({
    orgId: ctx.orgId, investorId: d.investor_id, type: 'dividend', amount: d.jumlah_estimasi,
    projectId: d.project_id, notes: `Dividen periode ${d.periode ?? ''}`.trim(), createdBy: ctx.userId,
  });
}

export async function addBudgetPos(ctx: ActorCtx, p: { nama: string; anggaran: number; bulan: string }) {
  const existing = (await loadOpexCategories(ctx.orgId))
    .find(c => c.name.trim().toLowerCase() === p.nama.trim().toLowerCase());
  const categoryId = existing?.id || (await createOpexCategory(ctx.orgId, p.nama)).id;
  const [year, month] = p.bulan.split('-').map(Number);
  await upsertOpexBudget({ orgId: ctx.orgId, categoryId, month, year, plannedAmount: p.anggaran });
}

export async function realizeBudgetPos(ctx: ActorCtx, posId: string, amount: number, kasId: string, date: string, notes: string) {
  const { categoryId } = parsePosBiayaId(posId);
  await createOpexRealization({
    orgId: ctx.orgId, categoryId, amount, paidDate: date, sourceAccountId: kasId || undefined,
    notes, createdBy: ctx.userId,
  });
}

export async function closeProject(ctx: ActorCtx, projectId: string) {
  await closeProjectFinance({ orgId: ctx.orgId, projectId, createdBy: ctx.userId });
}

export async function loadRapItemsForProject(projectId: string): Promise<{ id: string; name: string; type: string }[]> {
  const { data, error } = await supabase
    .from('planner_rap_items')
    .select('id, name, type')
    .eq('project_id', projectId)
    .order('sort_order', { ascending: true });
  if (error) return [];
  return (data || []) as { id: string; name: string; type: string }[];
}
