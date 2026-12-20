import React, { useState, useEffect } from 'react';
import {
  Wallet, FileText, Package, Home, Calendar, ShoppingBag,
  Percent, ClipboardList, Landmark, PiggyBank, TrendingUp,
  RefreshCw, CheckCircle, History, AlertTriangle, ArrowRight, ChevronRight, Briefcase,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { computeLedgerTotalsForMonth } from '../../data/dbAdapter';
import { formatRupiah } from '../../utils/format';
import { cn } from '../../utils/cn';
import Modal from '../ui/Modal';
import { NeracaScale } from './NeracaScale';
import type { FinanceAccount } from '../../../../types/financeV2';

interface NeracaDetailItem {
  label: string;
  subLabel?: string;
  value: number;
  targetPage: string;
  targetSubTab?: string;
  targetItemId?: string;
}

const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  uang_muka_klien: 'Uang Muka Klien (DP Proyek)',
  hutang_gaji: 'Hutang Gaji & Upah',
  hutang_lain: 'Hutang Lainnya',
  hutang_dagang: 'Hutang Dagang',
  hutang_pajak: 'Hutang Pajak',
  modal_disetor: 'Modal Disetor',
  dividen: 'Dividen',
  laba_ditahan: 'Laba Ditahan',
  piutang: 'Piutang Usaha',
  piutang_retensi: 'Piutang Retensi',
  stok: 'Persediaan Material',
  aset_tetap: 'Aset Tetap',
  akumulasi_penyusutan: 'Akumulasi Penyusutan',
  prabayar: 'Biaya Dibayar Di Muka',
};

function mergeLedgerItems(
  operationalItems: NeracaDetailItem[],
  accounts: FinanceAccount[],
  accountTypes: string[],
  defaultPage: string,
  defaultSubTab?: string,
): NeracaDetailItem[] {
  const nonZeroAccounts = accounts.filter(
    a => accountTypes.includes(a.type) && Math.round(Number(a.current_balance) || 0) !== 0,
  );
  if (operationalItems.length === 0) {
    return nonZeroAccounts.map(a => ({
      label: a.name,
      subLabel: ACCOUNT_TYPE_LABELS[a.type] ?? a.type,
      value: Math.round(Number(a.current_balance) || 0),
      targetPage: a.project_id ? 'kas' : defaultPage,
      targetSubTab: a.project_id ? 'project' : defaultSubTab,
      targetItemId: a.project_id ? undefined : a.id,
    }));
  }

  // Jika nilai buku besar berbeda dari penjumlahan item operasional (mis. uang_muka_klien dari termin DP),
  // tampilkan seluruh komponen buku besar agar total modal selalu konsisten dengan angka Neraca.
  const opSum = operationalItems.reduce((s, x) => s + x.value, 0);
  const accSum = nonZeroAccounts.reduce((s, a) => s + Math.round(Number(a.current_balance) || 0), 0);
  if (nonZeroAccounts.length > 0 && Math.abs(accSum - opSum) > 100) {
    const ledgerItems: NeracaDetailItem[] = nonZeroAccounts.map(a => ({
      label: a.name,
      subLabel: ACCOUNT_TYPE_LABELS[a.type] ?? a.type,
      value: Math.round(Number(a.current_balance) || 0),
      targetPage: a.type === 'uang_muka_klien' ? 'transaksi' : defaultPage,
      targetSubTab: a.type === 'uang_muka_klien' ? undefined : defaultSubTab,
      targetItemId: a.id,
    }));
    // Sertakan rincian item operasional sebagai sub-referensi bila bukan sekadar duplikat
    return ledgerItems;
  }
  return operationalItems;
}

const AnimatedRupiah = ({ value, colorClass = 'text-slate-900' }: { value: number; colorClass?: string }) => {
  const [displayValue, setDisplayValue] = useState(value);

  useEffect(() => {
    const start = 0;
    const end = value;
    const duration = 350;
    const startTime = performance.now();

    const update = (currentTime: number) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const easeProgress = 1 - Math.pow(2, -10 * progress);
      setDisplayValue(Math.round(start + (end - start) * easeProgress));
      if (progress < 1) requestAnimationFrame(update);
    };

    requestAnimationFrame(update);
  }, [value]);

  return (
    <span className={cn('text-[11px] sm:text-xs font-bold tabular-nums tracking-tight whitespace-nowrap', colorClass)}>
      {formatRupiah(displayValue)}
    </span>
  );
};

interface BalanceRowProps {
  icon: React.ComponentType<{ size?: number; style?: React.CSSProperties; strokeWidth?: number }>;
  iconColor: string;
  label: string;
  value: number;
  isZero: boolean;
  onClick: () => void;
}

const BalanceRow: React.FC<BalanceRowProps> = ({ icon: Icon, iconColor, label, value, isZero, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="w-full flex flex-col items-start gap-0.5 sm:flex-row sm:items-center sm:justify-between py-1.5 px-2.5 sm:py-1.5 sm:px-3 border-b border-slate-100 last:border-0 hover:bg-slate-50 transition-colors group text-left"
  >
    <div className="flex items-center gap-2 min-w-0">
      <div className="hidden sm:flex w-5 h-5 rounded-md items-center justify-center bg-slate-50 border border-slate-100 shrink-0 group-hover:scale-105 transition-transform">
        <Icon size={12} style={{ color: iconColor }} strokeWidth={2.2} />
      </div>
      <span className="text-[10px] sm:text-[11px] font-bold text-slate-700 uppercase tracking-wide leading-tight">
        {label}
      </span>
    </div>
    <div className="flex items-center justify-between sm:justify-end gap-1 w-full sm:w-auto shrink-0">
      {isZero ? (
        <span className="text-[11px] sm:text-xs text-slate-300 font-semibold">Rp –</span>
      ) : (
        <AnimatedRupiah value={value} />
      )}
      <ChevronRight size={12} className="text-slate-300 group-hover:text-emerald-600 transition-colors shrink-0" />
    </div>
  </button>
);

export type NeracaViewMode = 'active' | 'archived' | 'monthly';

export const BalanceSheetV2: React.FC<{
  viewMode?: NeracaViewMode;
  selectedMonth?: string;
}> = ({ viewMode = 'active', selectedMonth }) => {
  const {
    accounts, journals, cashPosition, invariants, kasAkun, piutang: piutangList, stok: stokList, properti: propertiList, praBayar: praBayarList,
    hutangDagang: hutangDagangList, hutangPajak: hutangPajakList, hutangLainnya: hutangLainnyaList,
    investor: investorList, labaDitahan: labaDitahanList,
    totalKasBisnis: ctxKasBisnis, totalKasProject: ctxKasProject, totalPiutang: ctxPiutang, totalStok: ctxStok,
    totalProperti: ctxProperti, totalPraBayar: ctxPraBayar, totalHutangDagang: ctxHutangDagang, totalHutangPajak: ctxHutangPajak,
    totalHutangLainnya: ctxHutangLainnya, totalModalInvestor: ctxModalInvestor, totalLabaDitahan: ctxLabaDitahan,
    setActivePage, navigateTo, ledger: ctxLedger, labaBerjalan: ctxLabaBerjalan, refresh, dataSource,
  } = useApp();

  const monthlyLedger = React.useMemo(() => {
    if (viewMode !== 'monthly' || !selectedMonth || dataSource !== 'database') return null;
    return computeLedgerTotalsForMonth(accounts, journals, selectedMonth);
  }, [viewMode, selectedMonth, dataSource, accounts, journals]);

  const activeLedger = monthlyLedger ?? ctxLedger;
  const totalKasBisnis = monthlyLedger ? monthlyLedger.totalKasBisnis : ctxKasBisnis;
  const totalKasProject = monthlyLedger ? monthlyLedger.totalKasProject : ctxKasProject;
  const totalPiutang = monthlyLedger ? monthlyLedger.totalPiutang : ctxPiutang;
  const totalStok = monthlyLedger ? monthlyLedger.totalStok : ctxStok;
  const totalProperti = monthlyLedger ? monthlyLedger.totalProperti : ctxProperti;
  const totalPraBayar = monthlyLedger ? monthlyLedger.totalPraBayar : ctxPraBayar;
  const totalHutangDagang = monthlyLedger ? monthlyLedger.totalHutangDagang : ctxHutangDagang;
  const totalHutangPajak = monthlyLedger ? monthlyLedger.totalHutangPajak : ctxHutangPajak;
  const totalHutangLainnya = monthlyLedger ? monthlyLedger.totalHutangLainnya : ctxHutangLainnya;
  const totalModalInvestor = monthlyLedger ? monthlyLedger.totalModalInvestor : ctxModalInvestor;
  const totalLabaDitahan = monthlyLedger ? monthlyLedger.totalLabaDitahan : ctxLabaDitahan;
  const labaBerjalan = monthlyLedger ? monthlyLedger.labaBerjalan : ctxLabaBerjalan;
  const ledger = activeLedger;

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [detailModal, setDetailModal] = useState<{
    isOpen: boolean;
    title: string;
    total: number;
    count: number;
    page: string;
    subTab?: string;
    color: string;
    note?: string;
    items: NeracaDetailItem[];
  }>({ isOpen: false, title: '', total: 0, count: 0, page: '', color: '', items: [] });

  const totalAset = ledger ? ledger.totalAktiva : totalKasBisnis + totalKasProject + totalPiutang + totalStok + totalProperti + totalPraBayar;
  const totalKewajiban = totalHutangDagang + totalHutangPajak + totalHutangLainnya;
  const labaPlug = labaBerjalan;
  const totalPasiva = ledger ? ledger.totalPasiva : totalKewajiban + totalModalInvestor + totalLabaDitahan + labaPlug;
  const isBalanced = ledger ? ledger.isBalanced : Math.abs(totalAset - totalPasiva) < 1000;

  const openDetail = (
    title: string,
    total: number,
    page: string,
    color: string,
    items: NeracaDetailItem[],
    subTab?: string,
    note?: string,
  ) => {
    setDetailModal({
      isOpen: true,
      title,
      total,
      count: items.length,
      page,
      subTab,
      color,
      note,
      items,
    });
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try { await refresh(); } finally { setIsRefreshing(false); }
  };

  const handleItemClick = (item: NeracaDetailItem) => {
    setDetailModal(prev => ({ ...prev, isOpen: false }));
    navigateTo(item.targetPage, {
      subTab: item.targetSubTab,
      itemId: item.targetItemId,
    });
  };

  // Rincian untuk baris-baris Neraca (menggabungkan daftar operasional + akun buku besar F1)
  const kasBisnisItems: NeracaDetailItem[] = kasAkun
    .filter(k => k.jenis === 'bisnis')
    .map(k => ({
      label: k.nama_akun,
      subLabel: 'Kas Utama Bisnis · Klik untuk buka akun & mutasi',
      value: k.saldo,
      targetPage: 'kas',
      targetSubTab: 'bisnis',
      targetItemId: k.id,
    }));

  const kasProjectItems: NeracaDetailItem[] = kasAkun
    .filter(k => k.jenis === 'project')
    .map(k => ({
      label: k.nama_akun,
      subLabel: 'Kas Proyek · Klik untuk buka halaman kas proyek',
      value: k.saldo,
      targetPage: 'kas',
      targetSubTab: 'project',
      targetItemId: k.id,
    }));

  const piutangItems = mergeLedgerItems(
    piutangList
      .filter(p => p.status === 'belum_lunas')
      .map(p => ({
        label: p.nama_peminjam,
        subLabel: p.catatan || 'Piutang aktif',
        value: p.jumlah,
        targetPage: 'piutang-hutang',
        targetSubTab: 'piutang',
        targetItemId: p.id,
      })),
    accounts,
    ['piutang', 'piutang_retensi'],
    'piutang-hutang',
    'piutang',
  );

  const stokItems = mergeLedgerItems(
    stokList.map(s => ({
      label: `${s.nama_bahan} (${s.jumlah} ${s.satuan})`,
      value: s.total_nilai,
      targetPage: 'aset',
      targetSubTab: 'stok',
      targetItemId: s.id,
    })),
    accounts,
    ['stok'],
    'aset',
    'stok',
  );

  const propertiItems = mergeLedgerItems(
    propertiList.map(p => ({
      label: p.nama_aset,
      subLabel: p.kategori,
      value: p.nilai_sekarang,
      targetPage: 'aset',
      targetSubTab: 'properti',
      targetItemId: p.id,
    })),
    accounts,
    ['aset_tetap', 'akumulasi_penyusutan'],
    'aset',
    'properti',
  );

  const praBayarItems = mergeLedgerItems(
    praBayarList.map(p => {
      const hari = Math.max(0, Math.min(Math.floor((Date.now() - new Date(p.tanggal_mulai).getTime()) / 86400000), p.total_hari));
      return {
        label: p.nama_item,
        value: Math.max(0, ((p.total_hari - hari) / p.total_hari) * p.total_bayar),
        targetPage: 'aset' as const,
        targetSubTab: 'prabayar' as const,
        targetItemId: p.id,
      };
    }),
    accounts,
    ['prabayar'],
    'aset',
    'prabayar',
  );

  const hutangDagangItems = mergeLedgerItems(
    hutangDagangList
      .filter(h => h.status === 'belum_lunas')
      .map(h => ({
        label: h.nama_kreditur,
        subLabel: h.catatan || 'Hutang dagang belum lunas',
        value: h.jumlah,
        targetPage: 'piutang-hutang',
        targetSubTab: 'hutang',
        targetItemId: h.id,
      })),
    accounts,
    ['hutang_dagang'],
    'piutang-hutang',
    'hutang',
  );

  const hutangPajakItems = mergeLedgerItems(
    hutangPajakList
      .filter(h => h.status === 'belum_bayar')
      .map(h => ({
        label: `${h.jenis_pajak} (${h.periode})`,
        value: h.jumlah,
        targetPage: 'tax-center',
        targetItemId: h.id,
      })),
    accounts,
    ['hutang_pajak'],
    'tax-center',
  );

  const knownPasivaTypes = new Set(['hutang_dagang', 'hutang_pajak', 'modal_disetor', 'dividen', 'laba_ditahan', 'laba']);
  const pasivaLainnyaAccounts = accounts.filter(
    a => a.category === 'pasiva' && !knownPasivaTypes.has(a.type) && Math.round(Number(a.current_balance) || 0) !== 0,
  );
  const hutangLainnyaOperational: NeracaDetailItem[] = hutangLainnyaList
    .filter(h => h.status === 'aktif')
    .map(h => ({
      label: h.nama_pemberi_pinjaman,
      subLabel: 'Pinjaman / kewajiban lainnya',
      value: h.sisa_hutang,
      targetPage: 'piutang-hutang',
      targetSubTab: 'hutang',
      targetItemId: h.id,
    }));
  const hutangLainnyaItems: NeracaDetailItem[] =
    pasivaLainnyaAccounts.length > 0
      ? pasivaLainnyaAccounts.map(a => ({
          label: a.name,
          subLabel:
            a.type === 'uang_muka_klien'
              ? 'Uang Muka Klien (DP Termin Proyek) · Klik untuk cek mutasi'
              : ACCOUNT_TYPE_LABELS[a.type] ?? a.type,
          value: Math.round(Number(a.current_balance) || 0),
          targetPage: a.type === 'uang_muka_klien' ? 'transaksi' : 'piutang-hutang',
          targetSubTab: a.type === 'uang_muka_klien' ? undefined : 'hutang',
          targetItemId: a.id,
        }))
      : hutangLainnyaOperational;

  const hasOnlyUangMuka =
    pasivaLainnyaAccounts.length > 0 &&
    pasivaLainnyaAccounts.every(a => a.type === 'uang_muka_klien');
  const hasAnyUangMuka = pasivaLainnyaAccounts.some(a => a.type === 'uang_muka_klien');
  const pasivaLainnyaLabel = hasOnlyUangMuka
    ? 'UANG MUKA KLIEN'
    : hasAnyUangMuka
      ? 'UANG MUKA & LAIN'
      : 'HUTANG LAINNYA';

  const modalItems = mergeLedgerItems(
    investorList
      .filter(i => i.status_aktif)
      .map(i => ({
        label: i.nama_investor,
        value: i.jumlah_investasi,
        targetPage: 'investor',
        targetItemId: i.id,
      })),
    accounts,
    ['modal_disetor', 'dividen'],
    'investor',
  );

  const labaDitahanItems: NeracaDetailItem[] = labaDitahanList.map(l => ({
    label: l.periode,
    subLabel: 'Saldo laba ditahan periode lalu',
    value: l.jumlah,
    targetPage: 'laporan',
  }));

  return (
    <div className="w-full space-y-2">
      {/* HEADER RINGKAS NERACA */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-xs sm:text-sm font-bold text-slate-900 tracking-tight uppercase">Neraca Keuangan</h2>
          <span className="hidden sm:inline text-[11px] text-slate-500">
            · {dataSource === 'database' ? 'Buku besar F1 (double-entry)' : 'Simulasi'}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActivePage('lanjutan')}
            className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 bg-white border border-slate-200 rounded-md text-[10px] font-semibold uppercase hover:bg-slate-50 text-slate-600"
          >
            <History size={11} /> Tutup Bulan
          </button>
          <div className="flex items-center gap-1 bg-white px-2 py-0.5 rounded-md border border-slate-200">
            <div className={cn('w-1.5 h-1.5 rounded-full', dataSource === 'database' ? 'bg-emerald-500' : 'bg-amber-500')} />
            <span className="text-[10px] font-semibold text-slate-600 uppercase">{dataSource === 'database' ? 'Live' : 'Demo'}</span>
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            className={cn('p-1 text-slate-400 hover:text-emerald-600 rounded-md hover:bg-slate-100', isRefreshing && 'animate-spin text-emerald-600')}
            title="Muat ulang neraca"
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      {/* NERACA 2 KOLOM BERDAMPINGAN (AKTIVA KIRI, PASIVA KANAN) PADA MOBILE & DESKTOP */}
      <div className="grid grid-cols-2 gap-1.5 sm:gap-3">
        {/* AKTIVA (ASET) */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs flex flex-col overflow-hidden min-w-0">
          <div
            className="px-2 sm:px-3 py-1.5 text-center font-bold text-white text-[10px] sm:text-[11px] tracking-[0.12em] uppercase"
            style={{ background: 'linear-gradient(135deg, #F59E0B, #D97706)' }}
          >
            AKTIVA (ASET)
          </div>
          <div className="hidden sm:grid grid-cols-2 border-b border-slate-100 bg-slate-50/70 px-3 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
            <div>Kategori</div>
            <div className="text-right">Nilai (Rp)</div>
          </div>
          <div className="flex-1 divide-y divide-slate-50">
            <BalanceRow
              icon={Wallet} iconColor="#F59E0B" label="KAS UTAMA" value={totalKasBisnis} isZero={totalKasBisnis === 0}
              onClick={() => openDetail('KAS UTAMA BISNIS', totalKasBisnis, 'kas', 'emerald', kasBisnisItems, 'bisnis')}
            />
            <BalanceRow
              icon={Briefcase} iconColor="#F59E0B" label="KAS PROYEK" value={totalKasProject} isZero={totalKasProject === 0}
              onClick={() => openDetail('KAS PROYEK', totalKasProject, 'kas', 'emerald', kasProjectItems, 'project')}
            />
            <BalanceRow
              icon={FileText} iconColor="#F59E0B" label="PIUTANG" value={totalPiutang} isZero={totalPiutang === 0}
              onClick={() => openDetail('PIUTANG USAHA', totalPiutang, 'piutang-hutang', 'emerald', piutangItems, 'piutang')}
            />
            <BalanceRow
              icon={Package} iconColor="#F59E0B" label="STOK" value={totalStok} isZero={totalStok === 0}
              onClick={() => openDetail('STOK MATERIAL', totalStok, 'aset', 'emerald', stokItems, 'stok')}
            />
            <BalanceRow
              icon={Home} iconColor="#F59E0B" label="PROPERTI" value={totalProperti} isZero={totalProperti === 0}
              onClick={() => openDetail('ASET PROPERTI & ALAT', totalProperti, 'aset', 'emerald', propertiItems, 'properti')}
            />
            <BalanceRow
              icon={Calendar} iconColor="#F59E0B" label="PRA BAYAR" value={totalPraBayar} isZero={totalPraBayar === 0}
              onClick={() => openDetail('BIAYA PRA BAYAR', totalPraBayar, 'aset', 'emerald', praBayarItems, 'prabayar')}
            />
          </div>
          <div className="px-2.5 sm:px-3 py-1.5 sm:py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 text-white font-bold uppercase" style={{ background: '#D97706' }}>
            <span className="text-[9px] sm:text-[10px] tracking-wider opacity-90">Total Aktiva</span>
            <span className="text-[11px] sm:text-xs tabular-nums whitespace-nowrap">{formatRupiah(totalAset)}</span>
          </div>
        </div>

        {/* PASIVA (SUMBER) */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs flex flex-col overflow-hidden min-w-0">
          <div
            className="px-2 sm:px-3 py-1.5 text-center font-bold text-white text-[10px] sm:text-[11px] tracking-[0.12em] uppercase"
            style={{ background: 'linear-gradient(135deg, #EF4444, #DC2626)' }}
          >
            PASIVA (SUMBER)
          </div>
          <div className="hidden sm:grid grid-cols-2 border-b border-slate-100 bg-slate-50/70 px-3 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
            <div>Kategori</div>
            <div className="text-right">Nilai (Rp)</div>
          </div>
          <div className="flex-1 divide-y divide-slate-50">
            <BalanceRow
              icon={ShoppingBag} iconColor="#EF4444" label="DAGANG" value={totalHutangDagang} isZero={totalHutangDagang === 0}
              onClick={() => openDetail('HUTANG DAGANG', totalHutangDagang, 'piutang-hutang', 'red', hutangDagangItems, 'hutang')}
            />
            <BalanceRow
              icon={Percent} iconColor="#EF4444" label="PAJAK" value={totalHutangPajak} isZero={totalHutangPajak === 0}
              onClick={() => openDetail('HUTANG PAJAK', totalHutangPajak, 'tax-center', 'red', hutangPajakItems)}
            />
            <BalanceRow
              icon={ClipboardList} iconColor="#EF4444" label={pasivaLainnyaLabel} value={totalHutangLainnya} isZero={totalHutangLainnya === 0}
              onClick={() => openDetail(
                hasOnlyUangMuka ? 'UANG MUKA KLIEN (DP BELUM DIAKUI)' : 'UANG MUKA KLIEN & KEWAJIBAN LAINNYA',
                totalHutangLainnya,
                'piutang-hutang',
                'red',
                hutangLainnyaItems,
                'hutang',
                'DP dari klien dicatat sebagai Uang Muka Klien (kewajiban) sampai proyek diselesaikan/diakui pendapatannya, ditambah hutang gaji atau kewajiban non-dagang lainnya.',
              )}
            />
            <BalanceRow
              icon={Landmark} iconColor="#10B981" label="MODAL" value={totalModalInvestor} isZero={totalModalInvestor === 0}
              onClick={() => openDetail('MODAL INVESTOR', totalModalInvestor, 'investor', 'emerald', modalItems)}
            />
            <BalanceRow
              icon={PiggyBank} iconColor="#10B981" label={viewMode === 'monthly' ? 'LABA DITAHAN' : 'SIMPANAN'} value={totalLabaDitahan} isZero={totalLabaDitahan === 0}
              onClick={() => openDetail('LABA DITAHAN', totalLabaDitahan, 'laporan', 'emerald', labaDitahanItems)}
            />
            <BalanceRow
              icon={TrendingUp} iconColor="#10B981" label={viewMode === 'monthly' ? 'LABA BULAN INI' : 'LABA BERJALAN'} value={labaPlug} isZero={labaPlug === 0}
              onClick={() => openDetail(viewMode === 'monthly' ? `LABA BULAN ${selectedMonth}` : 'LABA BERJALAN', labaPlug, 'laporan', 'emerald', [{
                label: dataSource === 'database'
                  ? viewMode === 'monthly'
                    ? `Laba bersih bulan ${selectedMonth} (pendapatan − beban)`
                    : 'Laba berjalan kumulatif (pendapatan − beban, buku besar)'
                  : 'Estimasi Laba Berjalan',
                subLabel: 'Klik untuk membuka laporan Laba Rugi',
                value: labaPlug,
                targetPage: 'laporan',
              }])}
            />
          </div>
          <div className="px-2.5 sm:px-3 py-1.5 sm:py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 text-white font-bold uppercase" style={{ background: '#DC2626' }}>
            <span className="text-[9px] sm:text-[10px] tracking-wider opacity-90">Total Pasiva</span>
            <span className="text-[11px] sm:text-xs tabular-nums whitespace-nowrap">{formatRupiah(totalPasiva)}</span>
          </div>
        </div>
      </div>

      {/* BAR STATUS NERACA & INVARIAN K1 JUJUR */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <NeracaScale totalAktiva={totalAset} totalPasiva={totalPasiva} />
          <div
            className={cn(
              'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider',
              isBalanced ? 'bg-emerald-50 border border-emerald-200 text-emerald-800' : 'bg-red-600 text-white',
            )}
          >
            {isBalanced ? <CheckCircle size={12} className="text-emerald-600" /> : <AlertTriangle size={12} className="text-white" />}
            <span>{isBalanced ? 'Neraca Seimbang' : 'Neraca Tidak Seimbang'}</span>
          </div>
          {invariants && (
            <div
              title={invariants.bannerMessage || 'Seluruh 7 invarian akuntansi & kas positif terpenuhi'}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider',
                invariants.ok
                  ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border border-rose-200 text-rose-800',
              )}
            >
              {invariants.ok ? <CheckCircle size={11} className="text-emerald-600" /> : <AlertTriangle size={11} className="text-rose-600" />}
              <span>{invariants.ok ? 'Invarian K1 Lulus' : `Perlu Cek K1 (${invariants.failedChecks.length})`}</span>
            </div>
          )}
          {cashPosition.hasNegativeAnyCash && (
            <button
              type="button"
              onClick={() => navigateTo('rapikan')}
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 hover:bg-amber-200 border border-amber-300 text-[10px] font-bold text-amber-900 uppercase tracking-wider transition-colors"
            >
              <span>Lengkapi Data Kas</span>
              <ArrowRight size={10} />
            </button>
          )}
        </div>
        <div className="text-right">
          {isBalanced ? (
            <p className="text-[11px] font-bold text-emerald-700 tabular-nums">
              {formatRupiah(totalAset)} = {formatRupiah(totalPasiva)}
            </p>
          ) : (
            <p className="text-[11px] font-bold text-red-600 tabular-nums">
              Selisih: {formatRupiah(Math.abs(totalAset - totalPasiva))}
            </p>
          )}
        </div>
      </div>

      {/* DETAIL MODAL */}
      <Modal isOpen={detailModal.isOpen} onClose={() => setDetailModal(prev => ({ ...prev, isOpen: false }))} title={`Detail ${detailModal.title}`}>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div className={`p-3 rounded-xl border flex flex-col items-center text-center ${detailModal.color === 'emerald' ? 'bg-emerald-50 border-emerald-100' : 'bg-red-50 border-red-100'}`}>
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">Total Nilai</p>
              <p className={`text-sm font-extrabold tabular-nums ${detailModal.color === 'emerald' ? 'text-emerald-700' : 'text-red-700'}`}>{formatRupiah(detailModal.total)}</p>
            </div>
            <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex flex-col items-center text-center">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">Jumlah Item</p>
              <p className="text-sm font-extrabold text-slate-800">{detailModal.count} Item</p>
            </div>
          </div>

          {detailModal.note && (
            <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 leading-relaxed">
              {detailModal.note}
            </p>
          )}

          <div className="space-y-1.5 max-h-[280px] overflow-y-auto pr-1">
            {detailModal.items.length === 0 && (
              <p className="text-xs text-slate-400 text-center py-4">Belum ada rincian item.</p>
            )}
            {detailModal.items.map((item, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleItemClick(item)}
                className="w-full flex items-center justify-between gap-2 p-2.5 bg-slate-50 hover:bg-emerald-50/70 border border-slate-200/80 hover:border-emerald-300 rounded-xl text-left transition-colors group"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-800 group-hover:text-emerald-800 truncate">{item.label}</p>
                  {item.subLabel && (
                    <p className="text-[10px] text-slate-500 truncate mt-0.5">{item.subLabel}</p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <p className="text-xs font-bold text-slate-900 tabular-nums">{formatRupiah(item.value)}</p>
                  <ChevronRight size={14} className="text-slate-400 group-hover:text-emerald-600 transition-colors" />
                </div>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              navigateTo(detailModal.page, { subTab: detailModal.subTab });
              setDetailModal(prev => ({ ...prev, isOpen: false }));
            }}
            className={`w-full py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors ${detailModal.color === 'emerald' ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'bg-red-600 hover:bg-red-700 text-white'}`}
          >
            Kelola Selengkapnya <ArrowRight size={14} />
          </button>
        </div>
      </Modal>
    </div>
  );
};
