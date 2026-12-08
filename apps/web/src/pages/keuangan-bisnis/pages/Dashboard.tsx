import React from 'react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  CartesianGrid
} from 'recharts';
import { 
  TrendingUp, TrendingDown, AlertTriangle, CheckCircle, 
  Trophy, Wallet, Package, FileText, 
  Building, LayoutGrid, ArrowRight, Bot
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatRupiahFull, formatRupiahCompact, formatTanggal } from '../utils/format';
import { BalanceSheetV2 } from '../components/balance-sheet/BalanceSheetV2';
import { OPEN_AGENT_EVENT } from '../components/ai/FinanceAgent';

const pctChange = (cur: number, prev: number): string | undefined => {
  if (!prev) return undefined;
  const pct = Math.round(((cur - prev) / Math.abs(prev)) * 100);
  return `${pct >= 0 ? '+' : ''}${pct}%`;
};

// ───── SUMMARY CARDS ─────
const SummaryCards: React.FC = () => {
  const { totalKasBisnis, totalKasProject, totalStok, totalHutangDagang, totalHutangPajak, totalHutangLainnya, posBiaya, setActivePage, trend, stok } = useApp();
  
  const totalKas = totalKasBisnis + totalKasProject;
  const totalHutang = totalHutangDagang + totalHutangPajak + totalHutangLainnya;
  const cur = trend[trend.length - 1];
  const prev = trend[trend.length - 2];
  const bulanIni = cur?.periode ?? new Date().toISOString().slice(0, 7);
  const posBulanIni = posBiaya.filter(p => p.bulan === bulanIni);
  const totalOps = posBulanIni.reduce((s, p) => s + p.realisasi, 0);
  const totalAnggaran = posBulanIni.reduce((s, p) => s + p.anggaran, 0);
  const opsPct = totalAnggaran > 0 ? Math.round((totalOps / totalAnggaran) * 100) : undefined;
  const omzet = cur?.omzet ?? 0;
  const profit = cur?.profit ?? 0;
  const margin = omzet > 0 ? ((profit / omzet) * 100).toFixed(1).replace('.', ',') : '0';

  const cards = [
    { label: 'Total Kas', value: totalKas, sub: `Bisnis: ${formatRupiahCompact(totalKasBisnis)} | Proyek: ${formatRupiahCompact(totalKasProject)}`, accent: '#10B981', icon: Wallet, page: 'kas' },
    { label: 'Omzet Bulan Ini', value: omzet, sub: prev ? `${pctChange(omzet, prev.omzet) ?? '–'} dari bulan lalu` : 'Pendapatan diakui (buku besar)', accent: '#3B82F6', icon: TrendingUp, growth: pctChange(omzet, prev?.omzet ?? 0), page: 'laporan' },
    { label: 'Profit Bulan Ini', value: profit, sub: `Margin Bersih ${margin}%`, accent: profit >= 0 ? '#10B981' : '#EF4444', icon: Trophy, growth: pctChange(profit, prev?.profit ?? 0), page: 'laporan' },
    { label: 'Nilai Stok', value: totalStok, sub: `${stok.length} jenis bahan`, accent: '#8B5CF6', icon: Package, page: 'aset' },
    { label: 'Total Hutang', value: totalHutang, sub: 'Kewajiban aktif tertunda', accent: '#64748B', icon: FileText, page: 'piutang-hutang' },
    { label: 'Biaya Operasional', value: totalOps, sub: opsPct !== undefined ? `${opsPct}% dari anggaran bulan ini` : 'Belum ada anggaran bulan ini', accent: '#F97316', icon: Building, progress: opsPct !== undefined ? Math.min(100, opsPct) : undefined, page: 'operasional' },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-3 gap-2 md:gap-5 mb-4 scroll-reveal">
       {cards.map((c, i) => (
         <div key={i} className="bg-white border border-slate-200 rounded-2xl p-3 md:p-6 shadow-sm flex flex-col hover:shadow-md transition-all group relative overflow-hidden min-h-[120px] md:min-h-0" style={{ borderLeft: `4px solid ${c.accent}` }}>
            <div className="flex items-start justify-between mb-2 md:mb-4">
               <div className="p-1.5 md:p-2.5 rounded-xl bg-slate-50 text-slate-400 group-hover:text-white transition-all group-hover:bg-slate-900" style={{ color: c.accent }}>
                  <c.icon size={15} className="md:hidden" />
                  <c.icon size={20} className="hidden md:block" />
               </div>
               {c.growth && (
                 <span className={`${(c.growth.startsWith('-') ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700')} text-[9px] md:text-[10px] font-black px-1.5 md:px-2 py-0.5 rounded-full flex items-center gap-0.5`}>
                   {c.growth} {c.growth.startsWith('-') ? '↓' : '↑'}
                 </span>
               )}
            </div>
            <p className="text-[9.5px] md:text-[11px] font-black text-slate-400 uppercase tracking-widest mb-0.5 md:mb-1 truncate">{c.label}</p>
            <p className="text-[14px] md:text-2xl font-black text-slate-900 mb-0.5 md:mb-2 leading-tight truncate">{formatRupiahFull(c.value)}</p>
            <div className="mt-auto pt-2 md:pt-4 border-t border-slate-50 flex items-center justify-between gap-2">
               <p className="text-[9.5px] md:text-[11px] text-slate-500 font-bold line-clamp-1 leading-tight uppercase tracking-tighter">{c.sub}</p>
               <button onClick={() => setActivePage(c.page)} className="text-[10px] font-black uppercase text-emerald-600 hover:underline">
                  <ArrowRight size={14} className="md:hidden" />
                  <span className="hidden md:inline">Detail →</span>
               </button>
            </div>
            {c.progress !== undefined && (
               <div className="absolute bottom-0 left-0 h-1 bg-slate-100 w-full">
                  <div className="h-full transition-all duration-1000" style={{ width: `${c.progress}%`, backgroundColor: c.accent }} />
               </div>
            )}
         </div>
       ))}
    </div>
  );
};

// ───── DASHBOARD MAIN ─────
const Dashboard: React.FC = () => {
  const { kasTransaksi, kasAkun, notifikasi, bacaNotifikasi, setActivePage, trend, project } = useApp();

  const latestActivities = [...kasTransaksi].sort((a,b) => b.tanggal.localeCompare(a.tanggal)).slice(0, 5);
  const urgentAlerts = notifikasi.filter(n => n.tipe === 'urgent' && !n.dibaca).slice(0, 3);
  const runningProjects = project
    .filter(p => p.status === 'berjalan')
    .map(p => ({ ...p, kas: kasAkun.find(k => k.id === p.kas_id)?.saldo ?? 0 }))
    .sort((a, b) => b.nilai_kontrak - a.nilai_kontrak)
    .slice(0, 4);

  return (
    <div className="space-y-4">
      <BalanceSheetV2 />

      {/* AI Agent proactive strip */}
      <button
        onClick={() => window.dispatchEvent(new Event(OPEN_AGENT_EVENT))}
        className="w-full flex items-center gap-3 bg-slate-900 hover:bg-slate-800 transition-colors rounded-xl px-4 py-2.5 text-left no-print"
      >
        <span className="w-7 h-7 rounded-lg bg-emerald-500/15 flex items-center justify-center shrink-0">
          <Bot size={15} className="text-emerald-400" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-black text-white leading-none">Froyek AI Agent</span>
          <span className="block text-[10px] text-slate-400 mt-1 truncate">
            {urgentAlerts.length > 0
              ? `${urgentAlerts.length} isu keuangan terdeteksi — minta agent menganalisa & menindaklanjuti`
              : 'Minta agent membaca data, menghitung, mencatat transaksi, atau audit keuangan'}
          </span>
        </span>
        <span className="text-[9px] font-black uppercase tracking-widest text-emerald-400 shrink-0">Tanya AI</span>
      </button>

      <SummaryCards />
      
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 scroll-reveal">
         <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-4 shadow-sm text-slate-900">
            <div className="flex items-center justify-between mb-5">
               <h3 className="font-black text-sm uppercase tracking-widest">Tren Keuangan (6 Bulan)</h3>
               <div className="flex items-center gap-4 text-[10px] font-black text-slate-400 uppercase">
                  <div className="flex items-center gap-2"><div className="w-2.5 h-2.5 bg-blue-500 rounded-full" /> Omzet</div>
                  <div className="flex items-center gap-2"><div className="w-2.5 h-2.5 bg-emerald-500 rounded-full" /> Profit</div>
               </div>
            </div>
            <div className="h-[230px]">
               <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={trend} margin={{ top: 0, right: 0, bottom: 0, left: -20 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis dataKey="bulan" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#94a3b8', fontWeight: 800 }} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#94a3b8', fontWeight: 800 }} tickFormatter={v => `${v/1000000} Jt`} />
                    <Tooltip 
                      cursor={{ fill: '#f8fafc' }}
                      // eslint-disable-next-line @typescript-eslint/no-explicit-any
                      formatter={(v: any) => [formatRupiahFull(Number(v))]} 
                      contentStyle={{ borderRadius: '24px', border: 'none', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)' }} 
                    />
                    <Bar dataKey="omzet" fill="#3B82F6" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="profit" fill="#10B981" radius={[6, 6, 0, 0]} />
                  </BarChart>
               </ResponsiveContainer>
            </div>
         </div>

         <div className="lg:col-span-4 space-y-4">
            <div className="bg-slate-900 rounded-[28px] md:rounded-[32px] p-4 md:p-5 text-white shadow-xl shadow-slate-200 h-full flex flex-col">
               <div className="flex items-center justify-between mb-4">
                  <h3 className="font-black text-white text-xs uppercase tracking-widest">Aktivitas Terkini</h3>
                  <LayoutGrid size={18} className="text-slate-500" />
               </div>
               <div className="space-y-4 flex-1">
                  {latestActivities.length === 0 && <p className="text-xs text-slate-500">Belum ada mutasi kas.</p>}
                  {latestActivities.map((t, i) => {
                    const kas = kasAkun.find(k => k.id === t.kas_id);
                    return (
                      <div key={i} className="flex gap-4 group">
                         <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 border border-white/10 ${t.jenis === 'masuk' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'}`}>
                            {t.jenis === 'masuk' ? <TrendingUp size={18} /> : <TrendingDown size={18} />}
                         </div>
                         <div className="flex-1 min-w-0 border-b border-white/5 pb-4 group-last:border-none">
                            <p className="text-[13px] font-black text-white truncate group-hover:text-emerald-500 transition-colors">{t.deskripsi}</p>
                            <div className="flex items-center justify-between mt-1">
                               <p className="text-[9px] text-slate-500 font-bold uppercase tracking-wider">{kas?.nama_akun} • {formatTanggal(t.tanggal)}</p>
                               <p className={`text-[11px] font-black ${t.jenis === 'masuk' ? 'text-emerald-400' : 'text-red-400'}`}>
                                  {t.jenis === 'masuk' ? '+' : '-'}{formatRupiahCompact(t.jumlah)}
                               </p>
                            </div>
                         </div>
                      </div>
                    );
                  })}
               </div>
               <button onClick={() => setActivePage('transaksi')} className="w-full mt-4 py-4 bg-white/5 border border-white/10 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-emerald-500 hover:text-slate-900 transition-all">
                  Lihat Semua Transaksi
               </button>
            </div>
         </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 scroll-reveal">
         <div className="bg-white border border-slate-200 rounded-2xl p-4 md:p-5 shadow-sm">
            <h3 className="font-black text-slate-900 text-xs uppercase tracking-widest mb-6">⚠️ Perlu Perhatian</h3>
            <div className="space-y-4">
               {urgentAlerts.map(alert => (
                 <div key={alert.id} className="flex items-start gap-4 p-4 bg-red-50 border border-red-100 rounded-2xl group hover:bg-red-100/50 transition-colors">
                    <AlertTriangle className="text-red-500 shrink-0 mt-0.5" size={20} />
                    <div className="flex-1">
                       <p className="text-xs font-bold text-red-800 leading-relaxed">{alert.pesan}</p>
                       <div className="flex items-center gap-3 mt-3">
                          <button onClick={() => bacaNotifikasi(alert.id)} className="text-[10px] font-black text-red-600 uppercase hover:underline">Selesaikan</button>
                          <div className="w-1 h-1 bg-red-300 rounded-full" />
                          <span className="text-[9px] text-red-400 font-bold uppercase">{formatTanggal(alert.tanggal)}</span>
                       </div>
                    </div>
                 </div>
               ))}
               {urgentAlerts.length === 0 && (
                 <div className="text-center py-5">
                    <CheckCircle className="text-emerald-500 mx-auto mb-3" size={32} />
                    <p className="text-xs font-bold text-slate-500">Semua operasional berjalan aman.</p>
                 </div>
               )}
            </div>
         </div>

         <div className="bg-white border border-slate-200 rounded-2xl p-4 md:p-5 shadow-sm text-slate-900">
            <div className="flex items-center justify-between mb-4">
               <h3 className="font-black text-xs uppercase tracking-widest">📁 Project Berjalan</h3>
               <button onClick={() => setActivePage('kas')} className="text-[10px] font-black text-blue-600 uppercase hover:underline">Semua Project →</button>
            </div>
            <div className="space-y-4">
               {runningProjects.length === 0 && <p className="text-xs text-slate-400">Tidak ada project berjalan.</p>}
               {runningProjects.map((p) => (
                 <div key={p.id} className="space-y-3">
                    <div className="flex justify-between items-start">
                       <div>
                          <p className="text-sm font-black">{p.nama}</p>
                          <p className="text-[10px] font-bold text-slate-400 uppercase">{p.klien}{p.tanggal_selesai ? ` • Deadline: ${formatTanggal(p.tanggal_selesai)}` : ''} • Progres {p.progress ?? 0}%</p>
                       </div>
                       <div className="text-right">
                          <p className="text-xs font-black">{formatRupiahCompact(p.kas)}</p>
                          <p className="text-[10px] font-black text-slate-400 uppercase tracking-tighter">Kas Project</p>
                       </div>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                       <div className="h-full bg-emerald-500" style={{ width: `${Math.min(100, Math.max(0, p.progress ?? 0))}%` }} />
                    </div>
                 </div>
               ))}
            </div>
         </div>
      </div>
    </div>
  );
};

export default Dashboard;
