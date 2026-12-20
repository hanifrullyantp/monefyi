/**
 * BizFinance AppContext — versi Froyek terhubung database.
 *
 * Kontrak hook `useApp()` dipertahankan dari paket bizfinance-erp-development-plan
 * agar halaman modul tetap bisa dipakai, namun:
 * - Sumber data = Supabase (F1 COA + tabel planner_*) lewat `data/repository.ts`.
 * - Semua aksi tulis bersifat async, memposting jurnal seimbang, lalu memuat ulang.
 * - Mode demo (tenant demo / tanpa org) memakai data contoh dan bersifat read-only.
 */
import React, { createContext, useContext, useState, useCallback, useEffect, useMemo, useRef } from 'react';
import type {
  KasAkun, KasTransaksi, Piutang, StokBahan, Properti, PraBayar,
  HutangDagang, HutangPajak, HutangLainnya, Investor, LabaDitahan,
  PosBiaya, Project, Notifikasi, Dividen, Transaction, TransactionCategory,
} from '../types';
import {
  kasAkunData, kasTransaksiData, piutangData, stokData, propertiData,
  praBayarData, hutangDagangData, hutangPajakData, hutangLainnyaData,
  investorData, labaDitahanData, posBiayaData, projectData,
  notifikasiData, dividenData, initialTransactions, grafikOmzetData,
} from '../data/mockData';
import { BIZ_CATEGORIES, categoryIdFromLabel } from '../data/categories';
import { buildNotifications, type GroupedFinanceNotif, type LedgerTotals, type MonthlyTrendPoint, type RawJournalEntry } from '../data/dbAdapter';
import {
  BIZFIN_NOTIF_READ_EVENT,
  BIZFIN_READ_KEY,
  loadReadFinanceNotificationIds,
  markFinanceNotificationIdsRead,
  syncFinanceNotificationsToAppStore,
} from '../data/financeNotificationBridge';
import * as repo from '../data/repository';
import type { FinanceReviewQueueItem } from '../../../services/financeV2/projectCashLedgerService';
import type { CounterpartyOption } from '../../../services/financeV2/counterpartyService';
import type { PartyDebtSummaryRow } from '../../../services/financeV2/partyLedgerService';
import type { DebtPaymentRecord } from '../../../types/financeV2';
import {
  getBusinessCashPosition,
  type BusinessCashPositionResult,
} from '@domain/cashPosition';
import {
  evaluateReportInvariants,
  type ReportInvariantsSummary,
} from '@domain/reportInvariants';
import type { LedgerReportLine } from '@domain/ledgerReportEngine';
import type { FinanceAccount } from '../../../types/financeV2';
import type { Project as DbProject } from '../../../store/appStore';
import { createProject, updateProject } from '../../../services/projectService';

interface Toast {
  id: string;
  tipe: 'success' | 'error' | 'warning' | 'info';
  pesan: string;
}

export type BizDataSource = 'database' | 'demo';

export interface NewCashInput {
  kas_id: string;
  jenis: 'masuk' | 'keluar';
  jumlah: number;
  kategori: string;
  kategori_id?: string;
  deskripsi: string;
  tanggal: string;
  project_id?: string;
  rap_item_id?: string;
}

export interface PageFocus {
  page: string;
  subTab?: string;
  itemId?: string;
}

interface AppContextType {
  // Data
  accounts: FinanceAccount[];
  journals: RawJournalEntry[];
  cashPosition: BusinessCashPositionResult;
  invariants: ReportInvariantsSummary | null;
  orgId: string | null | undefined;
  userId: string | null | undefined;
  kasAkun: KasAkun[];
  kasTransaksi: KasTransaksi[];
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
  notifikasi: Notifikasi[];
  dividen: Dividen[];
  transactions: Transaction[];
  categories: TransactionCategory[];
  reviewQueue: FinanceReviewQueueItem[];
  resolveReviewItem: (itemId: string, status: 'resolved' | 'dismissed') => Promise<boolean>;
  counterparties: CounterpartyOption[];
  partyDebtSummary: PartyDebtSummaryRow[];
  payablePayments: DebtPaymentRecord[];
  receivablePayments: DebtPaymentRecord[];

  // Sumber data & status
  dataSource: BizDataSource;
  loading: boolean;
  busy: boolean;
  error: string | null;
  errorInfo: repo.FinanceLoadErrorInfo | null;
  hasData: boolean;
  isEmpty: boolean;
  loadedAt: string | null;
  journalCount: number;
  journalTruncated: boolean;
  trend: MonthlyTrendPoint[];
  ledger: LedgerTotals | null;
  businessName: string;
  refresh: () => Promise<void>;

  // UI State
  activePage: string;
  setActivePage: (page: string) => void;
  pageFocus: PageFocus | null;
  navigateTo: (page: string, focus?: { subTab?: string; itemId?: string }) => void;
  clearPageFocus: () => void;
  toasts: Toast[];
  addToast: (tipe: Toast['tipe'], pesan: string) => void;
  removeToast: (id: string) => void;
  darkMode: boolean;
  toggleDarkMode: () => void;
  navMode: 'sidebar' | 'tabs';
  setNavMode: (mode: 'sidebar' | 'tabs') => void;
  density: 'compact' | 'comfortable' | 'large';
  setDensity: (density: 'compact' | 'comfortable' | 'large') => void;

  // Kas
  addKasAkun: (nama: string, saldoAwal: number) => Promise<boolean>;
  addKasTransaksi: (t: NewCashInput) => Promise<boolean>;
  transferKas: (fromId: string, toId: string, jumlah: number, deskripsi: string, tanggal: string) => Promise<boolean>;
  postTransaction: (t: Transaction) => Promise<boolean>;
  reverseTransaction: (t: Transaction) => Promise<boolean>;

  // Piutang & Hutang
  addPiutang: (p: Omit<Piutang, 'id'> & { party_id: string; party_kind?: string; contra_account_type?: 'pendapatan_proyek' | 'kas'; kas_id?: string }) => Promise<boolean>;
  lunaskanPiutang: (id: string, kasId: string, jumlah?: number) => Promise<boolean>;
  addHutangDagang: (h: Omit<HutangDagang, 'id'> & { party_id: string; party_kind?: string; contra_account_type?: 'kas' | 'beban_opex' | 'hpp_uncategorized'; kas_id?: string }, kategori?: 'dagang' | 'pajak' | 'lain') => Promise<boolean>;
  bayarHutangDagang: (id: string, kasId: string, jumlah?: number) => Promise<boolean>;
  bayarHutangLain: (id: string, kasId: string, jumlah?: number) => Promise<boolean>;
  createExternalParty: (displayName: string) => Promise<CounterpartyOption | null>;

  // Aset
  addStok: (s: Omit<StokBahan, 'id'>) => Promise<boolean>;
  pakaiStok: (id: string, qty: number, keterangan: string) => Promise<boolean>;
  addProperti: (p: Omit<Properti, 'id'>) => Promise<boolean>;
  addPraBayar: (p: Omit<PraBayar, 'id'>) => Promise<boolean>;

  // Investor
  addInvestor: (inv: Omit<Investor, 'id'>) => Promise<boolean>;
  bayarDividen: (id: string) => Promise<boolean>;

  // Budget operasional
  addPosBiaya: (p: Omit<PosBiaya, 'id' | 'pembayaran'>) => Promise<boolean>;
  realisasiPosBiaya: (posId: string, jumlah: number, kasId: string, tanggal: string, catatan: string) => Promise<boolean>;

  // Project
  addProject: (p: Omit<Project, 'id'>) => Promise<boolean>;
  selesaikanProject: (id: string, transferKasId: string) => Promise<boolean>;
  loadRapItems: (projectId: string) => Promise<{ id: string; name: string; type: string }[]>;

  // Notifikasi
  bacaNotifikasi: (id: string) => void;
  bacaSemuaNotifikasi: () => void;

  // Computed
  totalKasBisnis: number;
  totalKasProject: number;
  totalPiutang: number;
  totalStok: number;
  totalProperti: number;
  totalPraBayar: number;
  totalHutangDagang: number;
  totalHutangPajak: number;
  totalHutangLainnya: number;
  totalModalInvestor: number;
  totalLabaDitahan: number;
  labaBerjalan: number;
  unreadNotifikasi: number;
}

const AppContext = createContext<AppContextType | null>(null);

export interface AppProviderProps {
  children: React.ReactNode;
  orgId?: string | null;
  userId?: string | null;
  businessName?: string;
  projects?: DbProject[];
  demo?: boolean;
  activePage?: string;
  onNavigate?: (page: string) => void;
  onProjectsChanged?: () => void | Promise<void>;
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const DEMO_DATA: repo.BizFinanceData = {
  accounts: [],
  journals: [],
  ledger: null as unknown as LedgerTotals,
  kasAkun: kasAkunData, kasTransaksi: kasTransaksiData, transactions: initialTransactions,
  piutang: piutangData, stok: stokData, properti: propertiData, praBayar: praBayarData,
  hutangDagang: hutangDagangData, hutangPajak: hutangPajakData, hutangLainnya: hutangLainnyaData,
  investor: investorData, labaDitahan: labaDitahanData, posBiaya: posBiayaData,
  project: projectData, dividen: dividenData, reviewQueue: [], counterparties: [], partyDebtSummary: [], payablePayments: [], receivablePayments: [], journalCount: 0, loadedAt: '',
  journalTruncated: false,
  trend: grafikOmzetData.map(g => {
    const rows = kasTransaksiData.filter(t => t.tanggal.startsWith(g.periode));
    const sum = (jenis: 'masuk' | 'keluar') => rows.filter(t => t.jenis === jenis).reduce((s, t) => s + t.jumlah, 0);
    return {
      periode: g.periode,
      bulan: g.bulan,
      omzet: g.omzet, hpp: g.hpp,
      opex: g.opex, profit: g.profit, kasMasuk: sum('masuk'), kasKeluar: sum('keluar'),
    };
  }),
};

export const AppProvider: React.FC<AppProviderProps> = ({
  children, orgId, userId, businessName = 'Froyek', projects = [], demo = false,
  activePage: controlledPage, onNavigate, onProjectsChanged,
}) => {
  const dataSource: BizDataSource = demo ? 'demo' : 'database';
  const [data, setData] = useState<repo.BizFinanceData | null>(demo ? DEMO_DATA : null);
  const [loading, setLoading] = useState(!demo);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorInfo, setErrorInfo] = useState<repo.FinanceLoadErrorInfo | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [localPage, setLocalPage] = useState('dashboard');
  const [pageFocus, setPageFocus] = useState<PageFocus | null>(null);
  const [darkMode, setDarkMode] = useState(false);
  const [navMode, setNavMode] = useState<'sidebar' | 'tabs'>('tabs');
  const [density, setDensityState] = useState<'compact' | 'comfortable' | 'large'>(
    () => (localStorage.getItem('froyek-density') as 'compact' | 'comfortable' | 'large') || 'comfortable',
  );
  const [readIds, setReadIds] = useState<Set<string>>(() => loadReadFinanceNotificationIds());
  const projectsRef = useRef(projects);
  projectsRef.current = projects;

  const activePage = controlledPage ?? localPage;
  const setActivePage = useCallback((page: string) => {
    setPageFocus(null);
    if (onNavigate) onNavigate(page); else setLocalPage(page);
  }, [onNavigate]);

  const navigateTo = useCallback((page: string, focus?: { subTab?: string; itemId?: string }) => {
    setPageFocus(focus ? { page, ...focus } : null);
    if (onNavigate) onNavigate(page); else setLocalPage(page);
  }, [onNavigate]);

  const clearPageFocus = useCallback(() => setPageFocus(null), []);

  const setDensity = (next: 'compact' | 'comfortable' | 'large') => {
    setDensityState(next);
    localStorage.setItem('froyek-density', next);
  };
  const toggleDarkMode = () => setDarkMode(d => !d);

  const addToast = useCallback((tipe: Toast['tipe'], pesan: string) => {
    const id = Date.now().toString() + Math.random().toString(36).slice(2, 6);
    setToasts(prev => [...prev, { id, tipe, pesan }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4500);
  }, []);
  const removeToast = useCallback((id: string) => setToasts(prev => prev.filter(t => t.id !== id)), []);

  const refresh = useCallback(async () => {
    if (dataSource !== 'database') return;
    if (!orgId) {
      // Tunggu hidrasi sesi & organisasi aktif; jangan query dengan org_id kosong.
      setLoading(true);
      return;
    }
    setLoading(prev => prev || !data);
    try {
      const next = await repo.loadBizFinanceData(orgId, projectsRef.current);
      setData(next);
      setError(null);
      setErrorInfo(null);
    } catch (e) {
      if (e instanceof repo.FinanceLoadError) {
        setError(e.message);
        setErrorInfo({ stage: e.stage, code: e.code, detail: e.message });
      } else {
        const detail = e instanceof Error ? e.message : String(e);
        setError(detail);
        setErrorInfo({ stage: 'mapping', code: null, detail });
      }
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataSource, orgId]);

  useEffect(() => {
    if (dataSource === 'demo') {
      setData(DEMO_DATA);
      setError(null);
      setErrorInfo(null);
      setLoading(false);
      return;
    }
    setData(null);
    setError(null);
    setErrorInfo(null);
    setLoading(true);
    if (orgId) {
      void refresh();
      return;
    }
    const timer = setTimeout(() => {
      setError('Organisasi aktif tidak ditemukan untuk akun ini. Pastikan akun tergabung dalam organisasi, lalu muat ulang halaman.');
      setErrorInfo({ stage: 'org', code: null, detail: 'orgId kosong setelah 10 detik menunggu hidrasi sesi & tenant.' });
      setLoading(false);
    }, 10000);
    return () => clearTimeout(timer);
  }, [dataSource, orgId, refresh]);

  // Proyek dari store berubah → petakan ulang tanpa round-trip penuh.
  useEffect(() => {
    if (dataSource !== 'database' || !data) return;
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projects.length]);

  const ctx: repo.ActorCtx = useMemo(() => ({ orgId: orgId || '', userId: userId || undefined }), [orgId, userId]);

  /** Pembungkus aksi tulis: guard demo, busy state, toast, refresh. */
  const run = useCallback(async (label: string, fn: () => Promise<void>, opts?: { reloadProjects?: boolean }) => {
    if (dataSource === 'demo') {
      addToast('info', 'Mode demo: data contoh tidak disimpan. Masuk ke organisasi untuk mencatat transaksi nyata.');
      return false;
    }
    if (!orgId) {
      addToast('error', 'Organisasi aktif belum selesai dimuat. Tunggu sebentar lalu coba lagi.');
      return false;
    }
    setBusy(true);
    try {
      await fn();
      if (opts?.reloadProjects && onProjectsChanged) await onProjectsChanged();
      await refresh();
      addToast('success', label);
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      addToast('error', msg.replace(/^periode_terkunci:\s*/, '🔒 '));
      return false;
    } finally {
      setBusy(false);
    }
  }, [dataSource, addToast, refresh, onProjectsChanged]);

  const d = data ?? (dataSource === 'demo' ? DEMO_DATA : repo.emptyBizFinanceData());

  // ============ KAS ============
  const addKasAkun = useCallback((nama: string, saldoAwal: number) =>
    run(`Akun kas "${nama}" berhasil dibuat`, async () => { await repo.createKasWithOpening(ctx, { nama, saldoAwal }); }),
    [run, ctx]);

  const addKasTransaksi = useCallback((t: NewCashInput) =>
    run(`${t.jenis === 'masuk' ? 'Pemasukan' : 'Pengeluaran'} tercatat di buku besar`, () => repo.postCashTransaction(ctx, {
      kasId: t.kas_id,
      jenis: t.jenis,
      amount: t.jumlah,
      categoryId: t.kategori_id || categoryIdFromLabel(t.kategori, t.jenis),
      description: t.deskripsi,
      date: t.tanggal,
      projectId: t.project_id,
      rapItemId: t.rap_item_id,
    })),
    [run, ctx]);

  const transferKas = useCallback((fromId: string, toId: string, jumlah: number, deskripsi: string, tanggal: string) =>
    run('Transfer antar kas tercatat', () => repo.postTransfer(ctx, { fromId, toId, amount: jumlah, description: deskripsi, date: tanggal })),
    [run, ctx]);

  const postTransaction = useCallback((t: Transaction) => {
    const jenis: 'masuk' | 'keluar' = (t.jumlah_masuk || 0) > 0 ? 'masuk' : 'keluar';
    return run('Transaksi diposting ke buku besar', () => repo.postCashTransaction(ctx, {
      kasId: t.akun_kas_id,
      jenis,
      amount: jenis === 'masuk' ? t.jumlah_masuk : t.jumlah_keluar,
      categoryId: t.kategori_id,
      description: t.keterangan,
      date: t.tanggal,
      projectId: t.project_id || undefined,
      rapItemId: t.rap_item_id || undefined,
    }));
  }, [run, ctx]);

  const reverseTransaction = useCallback((t: Transaction) => {
    if (!t.journal_id) return Promise.resolve(false);
    return run('Jurnal pembalik berhasil diposting', () => repo.reverseTransaction(t.journal_id as string, `Pembatalan: ${t.keterangan}`));
  }, [run]);

  // ============ PIUTANG & HUTANG ============
  const createExternalParty = useCallback(async (displayName: string) => {
    if (dataSource === 'demo' || !orgId) {
      addToast('info', 'Mode demo: counterparty baru hanya tersedia saat terhubung organisasi.');
      return null;
    }
    try {
      const created = await repo.createExternalCounterparty(orgId, displayName);
      await refresh();
      return created;
    } catch (e) {
      addToast('error', e instanceof Error ? e.message : 'Gagal menambah pihak luar');
      return null;
    }
  }, [dataSource, orgId, addToast, refresh]);

  const addPiutang = useCallback((p: Omit<Piutang, 'id'> & { party_id: string; party_kind?: string; contra_account_type?: 'pendapatan_proyek' | 'kas'; kas_id?: string }) =>
    run(`Piutang ${p.nama_peminjam} tercatat`, () => repo.addReceivable(ctx, p)), [run, ctx]);

  const lunaskanPiutang = useCallback((id: string, kasId: string, jumlah?: number) => {
    const p = d.piutang.find(x => x.id === id);
    if (!p) return Promise.resolve(false);
    return run(`Pembayaran piutang dari ${p.nama_peminjam} tercatat`, () => repo.settleReceivable(ctx, p, kasId, jumlah));
  }, [run, ctx, d.piutang]);

  const addHutangDagang = useCallback((h: Omit<HutangDagang, 'id'> & { party_id: string; party_kind?: string; contra_account_type?: 'kas' | 'beban_opex' | 'hpp_uncategorized'; kas_id?: string }, kategori: 'dagang' | 'pajak' | 'lain' = 'dagang') =>
    run(`Hutang ke ${h.nama_kreditur} tercatat`, () => repo.addPayable(ctx, h, kategori)), [run, ctx]);

  const bayarHutangDagang = useCallback((id: string, kasId: string, jumlah?: number) => {
    const h = d.hutangDagang.find(x => x.id === id);
    if (!h) return Promise.resolve(false);
    const payAmt = jumlah && jumlah > 0 ? jumlah : h.jumlah;
    return run(`Pembayaran hutang ke ${h.nama_kreditur} tercatat`, () => repo.settlePayable(ctx, id, payAmt, kasId, h.nama_kreditur));
  }, [run, ctx, d.hutangDagang]);

  const bayarHutangLain = useCallback((id: string, kasId: string, jumlah?: number) => {
    const pajak = d.hutangPajak.find(x => x.id === id);
    const lain = d.hutangLainnya.find(x => x.id === id);
    const amount = jumlah ?? pajak?.jumlah ?? lain?.sisa_hutang ?? 0;
    const label = pajak?.jenis_pajak ?? lain?.nama_pemberi_pinjaman ?? 'hutang';
    return run(`Pembayaran ${label} tercatat`, () => repo.settlePayable(ctx, id, amount, kasId, label));
  }, [run, ctx, d.hutangPajak, d.hutangLainnya]);

  // ============ ASET ============
  const addStok = useCallback((s: Omit<StokBahan, 'id'>) =>
    run(`Stok ${s.nama_bahan} berhasil ditambahkan`, () => repo.addStock(ctx, s)), [run, ctx]);
  const pakaiStok = useCallback((id: string, qty: number, keterangan: string) =>
    run('Pemakaian stok tercatat', () => repo.useStock(ctx, id, qty, keterangan)), [run, ctx]);
  const addProperti = useCallback((p: Omit<Properti, 'id'>) =>
    run(`Aset ${p.nama_aset} berhasil ditambahkan`, () => repo.addFixedAsset(ctx, p)), [run, ctx]);
  const addPraBayar = useCallback((p: Omit<PraBayar, 'id'>) =>
    run(`Pra bayar ${p.nama_item} berhasil ditambahkan`, () => repo.addPrepaid(ctx, p)), [run, ctx]);

  // ============ INVESTOR ============
  const addInvestor = useCallback((inv: Omit<Investor, 'id'>) =>
    run(`Investor ${inv.nama_investor} berhasil ditambahkan`, () => repo.addInvestor(ctx, inv)), [run, ctx]);
  const bayarDividen = useCallback((id: string) => {
    const dv = d.dividen.find(x => x.id === id);
    if (!dv || dv.status === 'dibayar') return Promise.resolve(false);
    return run('Dividen berhasil dibayar', () => repo.payDividend(ctx, dv));
  }, [run, ctx, d.dividen]);

  // ============ BUDGET OPERASIONAL ============
  const addPosBiaya = useCallback((p: Omit<PosBiaya, 'id' | 'pembayaran'>) =>
    run(`Pos biaya ${p.nama} berhasil disimpan`, () => repo.addBudgetPos(ctx, { nama: p.nama, anggaran: p.anggaran, bulan: p.bulan })),
    [run, ctx]);
  const realisasiPosBiaya = useCallback((posId: string, jumlah: number, kasId: string, tanggal: string, catatan: string) =>
    run('Realisasi biaya berhasil dicatat', () => repo.realizeBudgetPos(ctx, posId, jumlah, kasId, tanggal, catatan)),
    [run, ctx]);

  // ============ PROJECT ============
  const addProject = useCallback((p: Omit<Project, 'id'>) =>
    run(`Project ${p.nama} berhasil dibuat`, async () => {
      if (!userId) throw new Error('Sesi pengguna tidak ditemukan.');
      const start = p.tanggal_mulai || today();
      const end = p.tanggal_selesai || new Date(Date.parse(start) + 90 * 86_400_000).toISOString().slice(0, 10);
      const created = await createProject({
        name: p.nama, client_name: p.klien, description: p.catatan, start_date: start, end_date: end,
        status: 'active', org_id: ctx.orgId, created_by: userId, total_budget: p.hpp_estimasi,
      });
      if (p.nilai_kontrak > 0) await updateProject(created.id, { contract_value: p.nilai_kontrak });
      await repo.ensureProjectKas(ctx, created.id, created.name);
    }, { reloadProjects: true }),
    [run, ctx, userId]);

  const selesaikanProject = useCallback((id: string, _transferKasId: string) => {
    const proj = d.project.find(p => p.id === id);
    return run(`Keuangan project ${proj?.nama ?? ''} ditutup`, () => repo.closeProject(ctx, id), { reloadProjects: true });
  }, [run, ctx, d.project]);

  const loadRapItems = useCallback((projectId: string) =>
    dataSource === 'database' ? repo.loadRapItemsForProject(projectId) : Promise.resolve([]), [dataSource]);

  const resolveReviewItem = useCallback((itemId: string, status: 'resolved' | 'dismissed') =>
    run(
      status === 'resolved' ? 'Item ditandai selesai ditinjau' : 'Item diarsipkan dari daftar tinjau',
      async () => { await repo.resolveOwnerReviewItem(ctx.orgId, itemId, status, ctx.userId); },
    ),
    [run, ctx.orgId, ctx.userId]);

  // ============ NOTIFIKASI ============
  useEffect(() => {
    const handler = () => setReadIds(loadReadFinanceNotificationIds());
    window.addEventListener(BIZFIN_NOTIF_READ_EVENT, handler);
    return () => window.removeEventListener(BIZFIN_NOTIF_READ_EVENT, handler);
  }, []);

  const persistRead = (next: Set<string>) => {
    setReadIds(next);
    try {
      localStorage.setItem(BIZFIN_READ_KEY, JSON.stringify(Array.from(next).slice(-200)));
    } catch {
      // Ignore storage quota errors
    }
  };
  const groupedNotifs: GroupedFinanceNotif[] | null = useMemo(() => {
    if (dataSource === 'demo' || !data?.ledger) return null;
    return buildNotifications({
      piutang: data.piutang, hutangDagang: data.hutangDagang, hutangPajak: data.hutangPajak,
      stok: data.stok, kas: data.kasAkun, posBiaya: data.posBiaya, ledger: data.ledger,
      today: today(), readIds,
    });
  }, [dataSource, data, readIds]);
  const notifikasi: Notifikasi[] = groupedNotifs ?? notifikasiData;

  useEffect(() => {
    if (dataSource !== 'database' || !groupedNotifs) return;
    syncFinanceNotificationsToAppStore(groupedNotifs);
  }, [dataSource, groupedNotifs]);

  const bacaNotifikasi = useCallback((id: string) => {
    const next = markFinanceNotificationIdsRead([id]);
    next.add(id);
    persistRead(new Set(next));
  }, []);
  const bacaSemuaNotifikasi = useCallback(() => {
    const ids = notifikasi.map(n => n.id);
    const next = markFinanceNotificationIdsRead(ids);
    ids.forEach(id => next.add(id));
    persistRead(new Set(next));
  }, [notifikasi]);

  // ============ COMPUTED ============
  const ledger = dataSource === 'database' ? data?.ledger ?? null : null;
  const now = new Date();
  const demoTotals = useMemo(() => {
    const totalPraBayar = d.praBayar.reduce((s, p) => {
      const hari = Math.max(0, Math.min(Math.floor((now.getTime() - new Date(p.tanggal_mulai).getTime()) / 86400000), p.total_hari));
      return s + Math.max(0, ((p.total_hari - hari) / p.total_hari) * p.total_bayar);
    }, 0);
    return {
      totalKasBisnis: d.kasAkun.filter(k => k.jenis === 'bisnis' && k.is_active).reduce((s, k) => s + k.saldo, 0),
      totalKasProject: d.kasAkun.filter(k => k.jenis === 'project' && k.is_active).reduce((s, k) => s + k.saldo, 0),
      totalPiutang: d.piutang.filter(p => p.status === 'belum_lunas').reduce((s, p) => s + p.jumlah, 0),
      totalStok: d.stok.reduce((s, x) => s + x.total_nilai, 0),
      totalProperti: d.properti.reduce((s, p) => s + p.nilai_sekarang, 0),
      totalPraBayar,
      totalHutangDagang: d.hutangDagang.filter(h => h.status === 'belum_lunas').reduce((s, h) => s + h.jumlah, 0),
      totalHutangPajak: d.hutangPajak.filter(h => h.status === 'belum_bayar').reduce((s, h) => s + h.jumlah, 0),
      totalHutangLainnya: d.hutangLainnya.filter(h => h.status === 'aktif').reduce((s, h) => s + h.sisa_hutang, 0),
      totalModalInvestor: d.investor.filter(i => i.status_aktif).reduce((s, i) => s + i.jumlah_investasi, 0),
      totalLabaDitahan: d.labaDitahan.reduce((s, l) => s + l.jumlah, 0),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d]);
  const totals = ledger ?? demoTotals;
  const labaBerjalan = ledger
    ? ledger.labaBerjalan
    : (demoTotals.totalKasBisnis + demoTotals.totalKasProject + demoTotals.totalPiutang + demoTotals.totalStok
      + demoTotals.totalProperti + demoTotals.totalPraBayar)
    - (demoTotals.totalHutangDagang + demoTotals.totalHutangPajak + demoTotals.totalHutangLainnya
      + demoTotals.totalModalInvestor + demoTotals.totalLabaDitahan);

  const cashPosition = useMemo<BusinessCashPositionResult>(() => {
    const accountsForCash =
      dataSource === 'database' && d.accounts.length > 0
        ? d.accounts
        : d.kasAkun.map(k => ({
          id: k.id,
          name: k.nama_akun,
          type: 'kas',
          current_balance: k.saldo,
          is_active: k.is_active,
          project_id: k.jenis === 'project' ? (k.project_id ?? k.id) : null,
        }));
    const projMeta = d.project.map(p => ({
      id: p.id,
      name: p.nama,
      status: p.status === 'selesai' ? 'completed' : 'active',
    }));
    return getBusinessCashPosition({ accounts: accountsForCash, projects: projMeta });
  }, [dataSource, d.accounts, d.kasAkun, d.project]);

  const invariants = useMemo<ReportInvariantsSummary | null>(() => {
    if (dataSource !== 'database' || !ledger) return null;
    const accMap = new Map(d.accounts.map(a => [a.id, a]));
    const allLines: LedgerReportLine[] = [];
    for (const j of d.journals ?? []) {
      for (const l of j.lines || []) {
        const acc = accMap.get(l.account_id);
        allLines.push({
          journalId: j.id,
          entryDate: j.entry_date,
          description: j.description ?? null,
          referenceType: j.reference_type ?? null,
          referenceId: j.reference_id ?? null,
          accountId: l.account_id,
          accountName: acc?.name ?? 'Akun Tidak Dikenal',
          accountType: acc?.type ?? 'unknown',
          accountCategory: acc?.category ?? 'aktiva',
          projectId: l.project_id ?? acc?.project_id ?? null,
          debit: Number(l.debit) || 0,
          credit: Number(l.credit) || 0,
        });
      }
    }
    return evaluateReportInvariants({
      periodLines: allLines,
      reportedNetProfit: ledger.labaBerjalan,
      totalAktiva: ledger.totalAktiva,
      totalPasiva: ledger.totalPasiva,
      accountsLive: d.accounts.map(a => ({
        id: a.id,
        name: a.name,
        type: a.type,
        is_active: a.is_active,
        current_balance: a.current_balance,
      })),
      allLinesReplay: allLines,
      kasAccounts: d.accounts
        .filter(a => a.type === 'kas')
        .map(a => ({ id: a.id, name: a.name, current_balance: a.current_balance, is_active: a.is_active })),
    });
  }, [dataSource, ledger, d.accounts, d.journals]);

  const value: AppContextType = {
    accounts: d.accounts ?? [],
    journals: d.journals ?? [],
    cashPosition,
    invariants,
    orgId,
    userId,
    kasAkun: d.kasAkun, kasTransaksi: d.kasTransaksi, piutang: d.piutang, stok: d.stok,
    properti: d.properti, praBayar: d.praBayar, hutangDagang: d.hutangDagang, hutangPajak: d.hutangPajak,
    hutangLainnya: d.hutangLainnya, investor: d.investor, labaDitahan: d.labaDitahan, posBiaya: d.posBiaya,
    project: d.project, notifikasi, dividen: d.dividen, transactions: d.transactions, categories: BIZ_CATEGORIES,
    reviewQueue: d.reviewQueue ?? [], resolveReviewItem,
    counterparties: d.counterparties ?? [],
    partyDebtSummary: d.partyDebtSummary ?? [],
    payablePayments: d.payablePayments ?? [],
    receivablePayments: d.receivablePayments ?? [],
    createExternalParty,
    dataSource, loading, busy, error, errorInfo,
    hasData: data !== null,
    isEmpty: dataSource === 'database' && data !== null && repo.isFinanceDataEmpty(data),
    loadedAt: data?.loadedAt || null, journalCount: data?.journalCount || 0,
    journalTruncated: data?.journalTruncated || false, trend: d.trend,
    ledger, businessName, refresh,
    activePage, setActivePage, pageFocus, navigateTo, clearPageFocus, toasts, addToast, removeToast,
    darkMode, toggleDarkMode, navMode, setNavMode, density, setDensity,
    addKasAkun, addKasTransaksi, transferKas, postTransaction, reverseTransaction,
    addPiutang, lunaskanPiutang, addHutangDagang, bayarHutangDagang, bayarHutangLain,
    addStok, pakaiStok, addProperti, addPraBayar,
    addInvestor, bayarDividen,
    addPosBiaya, realisasiPosBiaya,
    addProject, selesaikanProject, loadRapItems,
    bacaNotifikasi, bacaSemuaNotifikasi,
    totalKasBisnis: totals.totalKasBisnis, totalKasProject: totals.totalKasProject,
    totalPiutang: totals.totalPiutang, totalStok: totals.totalStok, totalProperti: totals.totalProperti,
    totalPraBayar: totals.totalPraBayar, totalHutangDagang: totals.totalHutangDagang,
    totalHutangPajak: totals.totalHutangPajak, totalHutangLainnya: totals.totalHutangLainnya,
    totalModalInvestor: totals.totalModalInvestor, totalLabaDitahan: totals.totalLabaDitahan,
    labaBerjalan,
    unreadNotifikasi: notifikasi.filter(n => !n.dibaca).length,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export const useApp = () => {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
};
