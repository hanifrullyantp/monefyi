import React, { useState, useEffect } from 'react';
import {
  Wallet, FileText, Package, Home, Calendar, ShoppingBag,
  Percent, ClipboardList, Landmark, PiggyBank, TrendingUp,
  RefreshCw, CheckCircle, History, AlertTriangle, ArrowRight, ChevronRight, Briefcase,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatRupiah, formatRupiahShort } from '../../utils/format';
import { cn } from '../../utils/cn';
import Modal from '../ui/Modal';
import { NeracaScale } from './NeracaScale';

function fmtCompact(v: number): string {
  if (v === 0) return '–';
  const jt = v / 1_000_000;
  return jt.toFixed(1).replace('.', ',');
}

const AnimatedNumber = ({ value, colorClass = 'text-slate-900' }: { value: number; colorClass?: string }) => {
  const [displayValue, setDisplayValue] = useState(0);

  useEffect(() => {
    const start = 0;
    const end = value;
    const duration = 500;
    const startTime = performance.now();

    const update = (currentTime: number) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const easeProgress = 1 - Math.pow(2, -10 * progress);
      setDisplayValue(start + (end - start) * easeProgress);
      if (progress < 1) requestAnimationFrame(update);
    };

    requestAnimationFrame(update);
  }, [value]);

  return (
    <div className={`flex items-baseline justify-end gap-1 font-extrabold tabular-nums ${colorClass}`}>
      <span className="text-sm sm:text-[15px] tracking-tight">{fmtCompact(displayValue)}</span>
      <span className="text-[10px] font-bold text-slate-400 uppercase">JT</span>
    </div>
  );
};

const BalanceRow = ({ icon: Icon, iconColor, label, value, isZero, onClick }: any) => (
  <button
    type="button"
    onClick={onClick}
    className="w-full flex items-center justify-between py-2.5 px-3.5 sm:px-4 border-b border-slate-100 last:border-0 hover:bg-slate-50 transition-colors group"
  >
    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
      <div className="w-7 h-7 rounded-lg flex items-center justify-center bg-slate-50 border border-slate-100 shrink-0 group-hover:scale-105 transition-transform">
        <Icon size={14} style={{ color: iconColor }} strokeWidth={2.3} />
      </div>
      <span className="text-[11px] sm:text-xs font-bold text-slate-700 uppercase tracking-wide truncate">{label}</span>
    </div>
    <div className="flex items-center gap-1.5 shrink-0">
      {isZero ? (
        <span className="text-xs text-slate-300 font-semibold">Rp –</span>
      ) : (
        <AnimatedNumber value={value} />
      )}
      <ChevronRight size={14} className="hidden sm:block text-slate-300 group-hover:text-emerald-600 transition-colors" />
    </div>
  </button>
);

export const BalanceSheetV2: React.FC = () => {
  const {
    kasAkun, piutang: piutangList, stok: stokList, properti: propertiList, praBayar: praBayarList,
    hutangDagang: hutangDagangList, hutangPajak: hutangPajakList, hutangLainnya: hutangLainnyaList,
    investor: investorList, labaDitahan: labaDitahanList,
    totalKasBisnis, totalKasProject, totalPiutang, totalStok,
    totalProperti, totalPraBayar, totalHutangDagang, totalHutangPajak,
    totalHutangLainnya, totalModalInvestor, totalLabaDitahan,
    setActivePage, ledger, labaBerjalan, refresh, dataSource,
  } = useApp();

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [detailModal, setDetailModal] = useState<{
    isOpen: boolean; title: string; total: number; count: number; page: string; color: string; items: any[];
  }>({ isOpen: false, title: '', total: 0, count: 0, page: '', color: '', items: [] });

  const totalAset = ledger ? ledger.totalAktiva : totalKasBisnis + totalKasProject + totalPiutang + totalStok + totalProperti + totalPraBayar;
  const totalKewajiban = totalHutangDagang + totalHutangPajak + totalHutangLainnya;
  const labaPlug = ledger ? labaBerjalan : totalAset - (totalModalInvestor + totalLabaDitahan + totalKewajiban);
  const totalPasiva = ledger ? ledger.totalPasiva : totalKewajiban + totalModalInvestor + totalLabaDitahan + labaPlug;
  const isBalanced = ledger ? ledger.isBalanced : Math.abs(totalAset - totalPasiva) < 1000;

  const openDetail = (title: string, total: number, count: number, page: string, color: string, items: any[]) => {
    setDetailModal({ isOpen: true, title, total, count, page, color, items });
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try { await refresh(); } finally { setIsRefreshing(false); }
  };

  return (
    <div className="w-full space-y-3">
      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm md:text-base font-extrabold text-slate-900 tracking-tight uppercase">Neraca Keuangan</h2>
          <p className="text-[11px] text-slate-500">
            {dataSource === 'database' ? 'Saldo buku besar F1 · double-entry tanpa angka penyeimbang' : 'Simulasi posisi keuangan (data contoh)'}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActivePage('lanjutan')}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-[10px] font-bold uppercase hover:bg-slate-50 text-slate-600"
          >
            <History size={12} /> Tutup Bulan
          </button>
          <div className="flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-lg border border-slate-200">
            <div className={cn('w-1.5 h-1.5 rounded-full animate-pulse', dataSource === 'database' ? 'bg-emerald-500' : 'bg-amber-500')} />
            <span className="text-[10px] font-bold text-slate-600 uppercase">{dataSource === 'database' ? 'Live' : 'Demo'}</span>
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            className={cn('p-1.5 text-slate-400 hover:text-emerald-600 rounded-lg hover:bg-slate-100', isRefreshing && 'animate-spin text-emerald-600')}
            title="Muat ulang neraca"
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {/* SYMMETRICAL 6-ROW TABLE */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* AKTIVA (ASET) */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs flex flex-col overflow-hidden">
          <div className="px-4 py-2.5 text-center font-extrabold text-white text-[11px] tracking-[0.15em] uppercase" style={{ background: 'linear-gradient(135deg, #F59E0B, #D97706)' }}>
            AKTIVA (ASET)
          </div>
          <div className="grid grid-cols-2 border-b border-slate-100 bg-slate-50/70 px-4 py-1.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
            <div>Kategori</div>
            <div className="text-right">Nilai (Rp)</div>
          </div>
          <div className="flex-1 divide-y divide-slate-50">
            <BalanceRow
              icon={Wallet} iconColor="#F59E0B" label="KAS UTAMA" value={totalKasBisnis} isZero={totalKasBisnis === 0}
              onClick={() => openDetail('KAS UTAMA BISNIS', totalKasBisnis, kasAkun.filter(k => k.jenis === 'bisnis').length, 'kas', 'emerald', kasAkun.filter(k => k.jenis === 'bisnis').map(k => ({ label: k.nama_akun, value: k.saldo })))}
            />
            <BalanceRow
              icon={Briefcase} iconColor="#F59E0B" label="KAS PROYEK" value={totalKasProject} isZero={totalKasProject === 0}
              onClick={() => openDetail('KAS PROYEK', totalKasProject, kasAkun.filter(k => k.jenis === 'project').length, 'kas', 'emerald', kasAkun.filter(k => k.jenis === 'project').map(k => ({ label: k.nama_akun, value: k.saldo })))}
            />
            <BalanceRow
              icon={FileText} iconColor="#F59E0B" label="PIUTANG" value={totalPiutang} isZero={totalPiutang === 0}
              onClick={() => openDetail('PIUTANG USAHA', totalPiutang, piutangList.filter(p => p.status === 'belum_lunas').length, 'piutang-hutang', 'emerald', piutangList.filter(p => p.status === 'belum_lunas').map(p => ({ label: p.nama_peminjam, value: p.jumlah })))}
            />
            <BalanceRow
              icon={Package} iconColor="#F59E0B" label="STOK" value={totalStok} isZero={totalStok === 0}
              onClick={() => openDetail('STOK MATERIAL', totalStok, stokList.length, 'aset', 'emerald', stokList.map(s => ({ label: `${s.nama_bahan} (${s.jumlah} ${s.satuan})`, value: s.total_nilai })))}
            />
            <BalanceRow
              icon={Home} iconColor="#F59E0B" label="PROPERTI" value={totalProperti} isZero={totalProperti === 0}
              onClick={() => openDetail('ASET PROPERTI & ALAT', totalProperti, propertiList.length, 'aset', 'emerald', propertiList.map(p => ({ label: p.nama_aset, value: p.nilai_sekarang })))}
            />
            <BalanceRow
              icon={Calendar} iconColor="#F59E0B" label="PRA BAYAR" value={totalPraBayar} isZero={totalPraBayar === 0}
              onClick={() => openDetail('BIAYA PRA BAYAR', totalPraBayar, praBayarList.length, 'aset', 'emerald', praBayarList.map(p => ({ label: p.nama_item, value: p.total_bayar })))}
            />
          </div>
          <div className="px-4 py-2.5 flex items-center justify-between text-white font-extrabold uppercase text-xs" style={{ background: '#D97706' }}>
            <span className="text-[10px] tracking-wider opacity-85">Total Aktiva</span>
            <span className="text-sm tabular-nums">Rp {totalAset.toLocaleString('id-ID')}</span>
          </div>
        </div>

        {/* PASIVA (SUMBER) */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs flex flex-col overflow-hidden">
          <div className="px-4 py-2.5 text-center font-extrabold text-white text-[11px] tracking-[0.15em] uppercase" style={{ background: 'linear-gradient(135deg, #EF4444, #DC2626)' }}>
            PASIVA (SUMBER)
          </div>
          <div className="grid grid-cols-2 border-b border-slate-100 bg-slate-50/70 px-4 py-1.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
            <div>Kategori</div>
            <div className="text-right">Nilai (Rp)</div>
          </div>
          <div className="flex-1 divide-y divide-slate-50">
            <BalanceRow
              icon={ShoppingBag} iconColor="#EF4444" label="DAGANG" value={totalHutangDagang} isZero={totalHutangDagang === 0}
              onClick={() => openDetail('HUTANG DAGANG', totalHutangDagang, hutangDagangList.filter(h => h.status === 'belum_lunas').length, 'piutang-hutang', 'red', hutangDagangList.filter(h => h.status === 'belum_lunas').map(h => ({ label: h.nama_kreditur, value: h.jumlah })))}
            />
            <BalanceRow
              icon={Percent} iconColor="#EF4444" label="PAJAK" value={totalHutangPajak} isZero={totalHutangPajak === 0}
              onClick={() => openDetail('HUTANG PAJAK', totalHutangPajak, hutangPajakList.filter(h => h.status === 'belum_bayar').length, 'tax-center', 'red', hutangPajakList.filter(h => h.status === 'belum_bayar').map(h => ({ label: `${h.jenis_pajak} (${h.periode})`, value: h.jumlah })))}
            />
            <BalanceRow
              icon={ClipboardList} iconColor="#EF4444" label="LAINNYA" value={totalHutangLainnya} isZero={totalHutangLainnya === 0}
              onClick={() => openDetail('HUTANG LAINNYA', totalHutangLainnya, hutangLainnyaList.filter(h => h.status === 'aktif').length, 'piutang-hutang', 'red', hutangLainnyaList.filter(h => h.status === 'aktif').map(h => ({ label: h.nama_pemberi_pinjaman, value: h.sisa_hutang })))}
            />
            <BalanceRow
              icon={Landmark} iconColor="#10B981" label="MODAL" value={totalModalInvestor} isZero={totalModalInvestor === 0}
              onClick={() => openDetail('MODAL INVESTOR', totalModalInvestor, investorList.filter(i => i.status_aktif).length, 'investor', 'emerald', investorList.filter(i => i.status_aktif).map(i => ({ label: i.nama_investor, value: i.jumlah_investasi })))}
            />
            <BalanceRow
              icon={PiggyBank} iconColor="#10B981" label="SIMPANAN" value={totalLabaDitahan} isZero={totalLabaDitahan === 0}
              onClick={() => openDetail('LABA DITAHAN', totalLabaDitahan, labaDitahanList.length, 'dashboard', 'emerald', labaDitahanList.map(l => ({ label: l.periode, value: l.jumlah })))}
            />
            <BalanceRow
              icon={TrendingUp} iconColor="#10B981" label="LABA" value={labaPlug} isZero={labaPlug === 0}
              onClick={() => openDetail('LABA BERJALAN', labaPlug, 1, 'laporan', 'emerald', [{ label: dataSource === 'database' ? 'Laba berjalan (pendapatan − beban, buku besar)' : 'Estimasi Laba Berjalan', value: labaPlug }])}
            />
          </div>
          <div className="px-4 py-2.5 flex items-center justify-between text-white font-extrabold uppercase text-xs" style={{ background: '#DC2626' }}>
            <span className="text-[10px] tracking-wider opacity-85">Total Pasiva</span>
            <span className="text-sm tabular-nums">Rp {totalPasiva.toLocaleString('id-ID')}</span>
          </div>
        </div>
      </div>

      {/* BAR STATUS NERACA RINGKAS */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-4 py-2.5">
        <div className="flex items-center gap-3">
          <NeracaScale totalAktiva={totalAset} totalPasiva={totalPasiva} />
          <div
            className={cn(
              'inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider',
              isBalanced ? 'bg-emerald-50 border border-emerald-200 text-emerald-800' : 'bg-red-600 text-white',
            )}
          >
            {isBalanced ? <CheckCircle size={14} className="text-emerald-600" /> : <AlertTriangle size={14} className="text-white" />}
            <span>{isBalanced ? 'Neraca Seimbang' : 'Neraca Tidak Seimbang'}</span>
          </div>
        </div>
        <div className="text-right">
          {isBalanced ? (
            <p className="text-xs font-bold text-emerald-700 tabular-nums">
              {formatRupiahShort(totalAset)} = {formatRupiahShort(totalPasiva)}
            </p>
          ) : (
            <p className="text-xs font-bold text-red-600 tabular-nums">
              Selisih: {formatRupiah(Math.abs(totalAset - totalPasiva))}
            </p>
          )}
        </div>
      </div>

      {/* DETAIL MODAL */}
      <Modal isOpen={detailModal.isOpen} onClose={() => setDetailModal(prev => ({ ...prev, isOpen: false }))} title={`Detail ${detailModal.title}`}>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className={`p-3.5 rounded-xl border flex flex-col items-center text-center ${detailModal.color === 'emerald' ? 'bg-emerald-50 border-emerald-100' : 'bg-red-50 border-red-100'}`}>
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">Total Nilai</p>
              <p className={`text-base font-extrabold tabular-nums ${detailModal.color === 'emerald' ? 'text-emerald-700' : 'text-red-700'}`}>{formatRupiah(detailModal.total)}</p>
            </div>
            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex flex-col items-center text-center">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">Jumlah Item</p>
              <p className="text-base font-extrabold text-slate-800">{detailModal.count} Item</p>
            </div>
          </div>

          <div className="space-y-1.5 max-h-[280px] overflow-y-auto pr-1">
            {detailModal.items.length === 0 && (
              <p className="text-xs text-slate-400 text-center py-4">Belum ada rincian item.</p>
            )}
            {detailModal.items.map((item, idx) => (
              <div key={idx} className="flex items-center justify-between p-3 bg-slate-50 border border-slate-100 rounded-xl">
                <p className="text-xs font-semibold text-slate-800 truncate flex-1">{item.label}</p>
                <p className="text-xs font-bold text-slate-900 ml-3 shrink-0 tabular-nums">{formatRupiah(item.value)}</p>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => { setActivePage(detailModal.page); setDetailModal(prev => ({ ...prev, isOpen: false })); }}
            className={`w-full py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors ${detailModal.color === 'emerald' ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'bg-red-600 hover:bg-red-700 text-white'}`}
          >
            Kelola Selengkapnya <ArrowRight size={14} />
          </button>
        </div>
      </Modal>
    </div>
  );
};
