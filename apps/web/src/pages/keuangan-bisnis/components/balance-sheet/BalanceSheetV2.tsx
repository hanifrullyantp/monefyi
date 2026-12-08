import React, { useState, useEffect } from 'react';
import { 
  Wallet, FileText, Package, Home, Calendar, ShoppingBag, 
  Percent, ClipboardList, Landmark, PiggyBank, TrendingUp,
  RefreshCw, CheckCircle, History, AlertTriangle, ArrowRight, ChevronRight, Briefcase
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatRupiah, formatRupiahShort } from '../../utils/format';
import { cn } from '../../utils/cn';
import Modal from '../ui/Modal';
import { NeracaScale } from './NeracaScale';

// ───── HELPERS ─────

function fmtCompact(v: number): string {
  if (v === 0) return '–';
  const jt = v / 1_000_000;
  return jt.toFixed(1).replace('.', ',');
}

// ───── ANIMATED NUMBER ─────
const AnimatedNumber = ({ value, colorClass = "text-slate-900" }: { value: number, colorClass?: string }) => {
  const [displayValue, setDisplayValue] = useState(0);
  
  useEffect(() => {
    let start = 0;
    const end = value;
    const duration = 1200;
    const startTime = performance.now();

    const update = (currentTime: number) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const easeProgress = 1 - Math.pow(2, -10 * progress);
      const current = start + (end - start) * easeProgress;
      setDisplayValue(current);
      if (progress < 1) requestAnimationFrame(update);
    };

    requestAnimationFrame(update);
  }, [value]);

  return (
    <div className={`flex items-baseline justify-end gap-1 font-black ${colorClass}`}>
       <span className="text-[15px] sm:text-[20px] tracking-tighter">{fmtCompact(displayValue)}</span>
       <span className="text-[9px] sm:text-[11px] font-bold text-slate-400 uppercase">JT</span>
    </div>
  );
};

// ───── ROW COMPONENT ─────
const BalanceRow = ({ icon: Icon, iconColor, label, value, isZero, onClick }: any) => (
  <button onClick={onClick} className="w-full flex items-center justify-between py-3.5 sm:py-5 px-3 sm:px-8 border-b border-slate-100/50 last:border-0 hover:bg-slate-50 transition-all duration-300 group">
    <div className="flex items-center gap-3 sm:gap-6 min-w-0">
      <div className="w-8 h-8 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center bg-white shadow-sm border border-slate-100 group-hover:scale-110 transition-transform">
        <Icon size={16} className="sm:hidden" style={{ color: iconColor }} strokeWidth={2.5} />
        <Icon size={20} className="hidden sm:block" style={{ color: iconColor }} strokeWidth={2.5} />
      </div>
      <span className="text-[10.5px] sm:text-[13px] font-black text-slate-700 uppercase tracking-widest leading-none truncate">{label}</span>
    </div>
    <div className="flex items-center gap-1 sm:gap-3 shrink-0">
      {isZero ? (
        <span className="text-[12px] sm:text-[14px] text-slate-300 font-bold uppercase tracking-widest">Rp –</span>
      ) : (
        <AnimatedNumber value={value} />
      )}
      <ChevronRight size={16} className="hidden sm:block text-slate-200 group-hover:text-emerald-500 opacity-0 group-hover:opacity-100 transition-all translate-x-2 group-hover:translate-x-0" />
    </div>
  </button>
);

export const BalanceSheetV2: React.FC = () => {
  const {
    kasAkun, piutang: piutangList, stok: stokList, properti: propertiList, praBayar: praBayarList,
    hutangDagang: hutangDagangList, hutangPajak: hutangPajakList, hutangLainnya: hutangLainnyaList, investor: investorList, labaDitahan: labaDitahanList,
    totalKasBisnis, totalKasProject, totalPiutang, totalStok,
    totalProperti, totalPraBayar, totalHutangDagang, totalHutangPajak,
    totalHutangLainnya, totalModalInvestor, totalLabaDitahan,
    setActivePage, ledger, labaBerjalan, refresh, dataSource
  } = useApp();

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [detailModal, setDetailModal] = useState<{ isOpen: boolean; title: string; total: number; count: number; page: string; color: string; items: any[] }>({
    isOpen: false, title: '', total: 0, count: 0, page: '', color: '', items: []
  });

  // Mode database: angka dari buku besar F1 (double-entry) — TANPA plug.
  // Mode demo: perilaku asli paket (laba = aset − kewajiban − modal).
  const totalAset = ledger ? ledger.totalAktiva : totalKasBisnis + totalKasProject + totalPiutang + totalStok + totalProperti + totalPraBayar;
  const totalKewajiban = totalHutangDagang + totalHutangPajak + totalHutangLainnya;
  const labaPlug = ledger ? labaBerjalan : totalAset - (totalModalInvestor + totalLabaDitahan + totalKewajiban);
  const totalPasiva = ledger ? ledger.totalPasiva : totalKewajiban + totalModalInvestor + totalLabaDitahan + labaPlug;
  const isBalanced = ledger ? ledger.isBalanced : Math.abs(totalAset - totalPasiva) < 1000;

  // Physical Tilting logic
  const tiltAngle = isBalanced ? 0 : Math.max(-4, Math.min(4, (totalAset - totalPasiva) / 10000000));

  const openDetail = (title: string, total: number, count: number, page: string, color: string, items: any[]) => {
    setDetailModal({ isOpen: true, title, total, count, page, color, items });
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try { await refresh(); } finally { setIsRefreshing(false); }
  };

  return (
    <div className="w-full space-y-5">
      {/* HEADER */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-1">
        <div className="flex flex-col">
          <h2 className="text-lg md:text-xl font-black text-slate-900 tracking-tighter uppercase">Neraca Keuangan</h2>
          <p className="text-[11px] text-slate-400 font-medium italic">{dataSource === 'database' ? 'Saldo buku besar F1 · double-entry tanpa angka penyeimbang' : 'Sistem posisi keuangan seimbang V2.0 (data contoh)'}</p>
        </div>
        <div className="flex items-center gap-2">
           <button onClick={() => setActivePage('lanjutan')} className="hidden md:flex items-center gap-2 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-[10px] font-black uppercase hover:bg-slate-50 transition-all text-slate-600 shadow-sm">
              <History size={12} /> Tutup Bulan
           </button>
           <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-lg border border-slate-200 shadow-sm">
             <div className={cn("w-1.5 h-1.5 rounded-full animate-pulse", dataSource === 'database' ? 'bg-emerald-500' : 'bg-amber-500')} />
             <span className="text-[10px] font-black text-slate-600 uppercase">{dataSource === 'database' ? 'Live Data' : 'Demo'}</span>
           </div>
           <button onClick={handleRefresh} className={cn("p-1.5 text-slate-400 hover:text-emerald-500 transition-all", isRefreshing && "animate-spin text-emerald-500")}>
              <RefreshCw size={16} />
           </button>
        </div>
      </div>

      {/* SYMMETRICAL 6-ROW TABLE */}
      <div className="grid grid-cols-2 gap-4">
        {/* AKTIVA (ASET) */}
        <div 
          className="bg-white rounded-[24px] border border-slate-200 shadow-xl shadow-slate-200/20 flex flex-col transition-transform duration-1000 ease-in-out"
          style={{ transform: `translateY(${tiltAngle > 0 ? tiltAngle * 4 : 0}px)` }}
        >
           <div className="px-6 py-4 text-center font-black text-white text-[12px] tracking-[0.2em] uppercase shadow-inner rounded-t-[23px]" style={{ background: 'linear-gradient(135deg, #F59E0B, #D97706)' }}>
              AKTIVA (ASET)
           </div>
           <div className="grid grid-cols-2 border-b border-slate-100 bg-slate-50/50">
             <div className="px-6 py-2 text-[9px] font-black text-slate-400 uppercase tracking-widest">KATEGORI</div>
             <div className="px-6 py-2 text-[9px] font-black text-slate-400 uppercase tracking-widest text-right">NILAI (RP)</div>
           </div>
           <div className="flex-1">
              <BalanceRow icon={Wallet} iconColor="#F59E0B" label="KAS UTAMA" value={totalKasBisnis} isZero={totalKasBisnis === 0} 
                onClick={() => openDetail('KAS UTAMA', totalKasBisnis, kasAkun.filter(k=>k.jenis==='bisnis').length, 'kas', 'emerald', kasAkun.filter(k=>k.jenis==='bisnis').map(k=>({label:k.nama_akun, value:k.saldo})))} />
              
              <BalanceRow icon={Briefcase} iconColor="#F59E0B" label="KAS PROYEK" value={totalKasProject} isZero={totalKasProject === 0} 
                onClick={() => openDetail('KAS PROYEK', totalKasProject, kasAkun.filter(k=>k.jenis==='project').length, 'kas', 'emerald', kasAkun.filter(k=>k.jenis==='project').map(k=>({label:k.nama_akun, value:k.saldo})))} />
              
              <BalanceRow icon={FileText} iconColor="#F59E0B" label="PIUTANG" value={totalPiutang} isZero={totalPiutang === 0} 
                onClick={() => openDetail('PIUTANG', totalPiutang, piutangList.length, 'piutang-hutang', 'emerald', piutangList.map(p=>({label:p.nama_peminjam, value:p.jumlah})))} />
              
              <BalanceRow icon={Package} iconColor="#F59E0B" label="STOK" value={totalStok} isZero={totalStok === 0} 
                onClick={() => openDetail('STOK BAHAN', totalStok, stokList.length, 'aset', 'emerald', stokList.map(s=>({label:s.nama_bahan, value:s.total_nilai})))} />
              
              <BalanceRow icon={Home} iconColor="#F59E0B" label="PROPERTI" value={totalProperti} isZero={totalProperti === 0} 
                onClick={() => openDetail('PROPERTI', totalProperti, propertiList.length, 'aset', 'emerald', propertiList.map(p=>({label:p.nama_aset, value:p.nilai_sekarang})))} />
              
              <BalanceRow icon={Calendar} iconColor="#F59E0B" label="PRA BAYAR" value={totalPraBayar} isZero={totalPraBayar === 0} 
                onClick={() => openDetail('PRA BAYAR', totalPraBayar, praBayarList.length, 'aset', 'emerald', praBayarList.map(p=>({label:p.nama_item, value:p.total_bayar})))} />
           </div>
           <div className="px-5 py-5 flex items-center justify-between text-white font-black uppercase rounded-b-[23px] shadow-inner" style={{ background: '#D97706' }}>
              <span className="text-[10px] tracking-widest opacity-80">Total Aktiva</span>
              <span className="text-base tracking-tighter">Rp {totalAset.toLocaleString('id-ID')}</span>
           </div>
        </div>

        {/* PASIVA (KEWAJIBAN & MODAL) */}
        <div 
          className="bg-white rounded-[24px] border border-slate-200 shadow-xl shadow-slate-200/20 flex flex-col transition-transform duration-1000 ease-in-out"
          style={{ transform: `translateY(${tiltAngle < 0 ? Math.abs(tiltAngle) * 4 : 0}px)` }}
        >
           <div className="px-6 py-4 text-center font-black text-white text-[12px] tracking-[0.2em] uppercase shadow-inner rounded-t-[23px]" style={{ background: 'linear-gradient(135deg, #EF4444, #DC2626)' }}>
              PASIVA (SUMBER)
           </div>
           <div className="grid grid-cols-2 border-b border-slate-100 bg-slate-50/50">
             <div className="px-6 py-2 text-[9px] font-black text-slate-400 uppercase tracking-widest">KATEGORI</div>
             <div className="px-6 py-2 text-[9px] font-black text-slate-400 uppercase tracking-widest text-right">NILAI (RP)</div>
           </div>
           <div className="flex-1">
              <BalanceRow icon={ShoppingBag} iconColor="#EF4444" label="DAGANG" value={totalHutangDagang} isZero={totalHutangDagang === 0} 
                onClick={() => openDetail('HUTANG DAGANG', totalHutangDagang, hutangDagangList.length, 'piutang-hutang', 'red', hutangDagangList.map(h=>({label:h.nama_kreditur, value:h.jumlah})))} />
              
              <BalanceRow icon={Percent} iconColor="#EF4444" label="PAJAK" value={totalHutangPajak} isZero={totalHutangPajak === 0} 
                onClick={() => openDetail('HUTANG PAJAK', totalHutangPajak, hutangPajakList.length, 'tax-center', 'red', hutangPajakList.map(p=>({label:p.jenis_pajak, value:p.jumlah})))} />
              
              <BalanceRow icon={ClipboardList} iconColor="#EF4444" label="LAINNYA" value={totalHutangLainnya} isZero={totalHutangLainnya === 0} 
                onClick={() => openDetail('HUTANG LAIN', totalHutangLainnya, hutangLainnyaList.length, 'piutang-hutang', 'red', hutangLainnyaList.map(h=>({label:h.nama_pemberi_pinjaman, value:h.sisa_hutang})))} />
              
              <BalanceRow icon={Landmark} iconColor="#10B981" label="MODAL" value={totalModalInvestor} isZero={totalModalInvestor === 0} 
                onClick={() => openDetail('MODAL INVESTOR', totalModalInvestor, investorList.length, 'investor', 'emerald', investorList.map(i=>({label:i.nama_investor, value:i.jumlah_investasi})))} />
              
              <BalanceRow icon={PiggyBank} iconColor="#10B981" label="SIMPANAN" value={totalLabaDitahan} isZero={totalLabaDitahan === 0} 
                onClick={() => openDetail('LABA DITAHAN', totalLabaDitahan, labaDitahanList.length, 'dashboard', 'emerald', labaDitahanList.map(l=>({label:l.periode, value:l.jumlah})))} />
              
              <BalanceRow icon={TrendingUp} iconColor="#10B981" label="LABA" value={labaPlug} isZero={labaPlug === 0} 
                onClick={() => openDetail('LABA BERJALAN', labaPlug, 1, 'laporan', 'emerald', [{label: dataSource === 'database' ? 'Laba berjalan (pendapatan − beban, buku besar)' : 'Estimasi Laba Berjalan', value: labaPlug}])} />
           </div>
           <div className="px-6 py-5 flex items-center justify-between text-white font-black uppercase rounded-b-[23px] shadow-inner" style={{ background: '#DC2626' }}>
              <span className="text-[10px] tracking-widest opacity-80">Total Pasiva</span>
              <span className="text-base tracking-tighter">Rp {totalPasiva.toLocaleString('id-ID')}</span>
           </div>
        </div>
      </div>

      {/* SCALE & KEYNOTE */}
      <div className="flex flex-col items-center pt-10 pb-6">
          <NeracaScale totalAktiva={totalAset} totalPasiva={totalPasiva} className="mb-6" />
          
          <div className={cn(
            "flex items-center gap-3 px-5 py-5 rounded-full shadow-2xl transition-all border-2",
            isBalanced ? "bg-slate-900 border-slate-700 text-white" : "bg-red-600 border-red-400 text-white"
          )}>
            {isBalanced ? <CheckCircle size={22} className="text-emerald-400" /> : <AlertTriangle size={22} className="text-white" />}
            <span className="font-black text-[14px] tracking-[0.25em] uppercase">
               {isBalanced ? 'Neraca Seimbang' : 'Neraca Tidak Seimbang'}
            </span>
          </div>

          <div className="mt-5 text-center">
            {isBalanced ? (
               <p className="text-[12px] font-black text-emerald-600 tracking-widest uppercase">
                 {formatRupiahShort(totalAset)} = {formatRupiahShort(totalPasiva)}
               </p>
            ) : (
               <p className="text-[12px] font-black text-red-600 tracking-widest uppercase">
                 SELISIH: {formatRupiah(Math.abs(totalAset - totalPasiva))}
               </p>
            )}
          </div>
      </div>

      {/* DETAIL MODAL */}
      <Modal isOpen={detailModal.isOpen} onClose={() => setDetailModal(prev => ({ ...prev, isOpen: false }))} title={`DETAIL ${detailModal.title}`}>
         <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
               <div className={`p-5 rounded-2xl border-2 flex flex-col items-center text-center ${detailModal.color === 'emerald' ? 'bg-emerald-50 border-emerald-100' : 'bg-red-50 border-red-100'}`}>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Total Nilai</p>
                  <p className={`text-xl font-black ${detailModal.color === 'emerald' ? 'text-emerald-700' : 'text-red-700'}`}>{formatRupiah(detailModal.total)}</p>
               </div>
               <div className="p-5 rounded-2xl border-2 border-slate-100 bg-slate-50 flex flex-col items-center text-center">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Jumlah Item</p>
                  <p className="text-xl font-black text-slate-800">{detailModal.count} Item</p>
               </div>
            </div>
            
            <div className="space-y-2 max-h-[300px] overflow-y-auto pr-2 custom-scrollbar">
               {detailModal.items.map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between p-4 bg-gray-50 border border-gray-100 rounded-2xl group hover:border-emerald-200 hover:bg-white transition-all">
                     <div className="min-w-0 flex-1">
                        <p className="text-xs font-black text-gray-800 truncate uppercase tracking-tight">{item.label}</p>
                     </div>
                     <p className="text-sm font-black text-gray-900 ml-4 shrink-0">{formatRupiah(item.value)}</p>
                  </div>
               ))}
            </div>

            <button onClick={() => { setActivePage(detailModal.page); setDetailModal(prev => ({ ...prev, isOpen: false })); }}
               className={`w-full py-4 rounded-2xl font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 shadow-lg hover:scale-[1.02] active:scale-95 transition-all ${detailModal.color === 'emerald' ? 'bg-emerald-600 shadow-emerald-200 text-white' : 'bg-red-600 shadow-red-200 text-white'}`}>
               Kelola Selengkapnya <ArrowRight size={16} />
            </button>
         </div>
      </Modal>
    </div>
  );
};
