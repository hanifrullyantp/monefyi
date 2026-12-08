import React from 'react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from 'recharts';
import {
  TrendingUp, TrendingDown, AlertTriangle, CheckCircle,
  Trophy, Wallet, Package, FileText, Building, LayoutGrid, ArrowRight, Bot,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatRupiahFull, formatRupiahCompact, formatTanggal } from '../utils/format';
import { BalanceSheetV2 } from '../components/balance-sheet/BalanceSheetV2';
import { openChat } from '../../../lib/chat/openChat';

const pctChange = (cur: number, prev: number): string | undefined => {
  if (!prev || cur === 0) return undefined;
  const pct = Math.round(((cur - prev) / Math.abs(prev)) * 100);
  return `${pct >= 0 ? '+' : ''}${pct}%`;
};

const SummaryCards: React.FC = () => {
  const {
    totalKasBisnis, totalKasProject, totalStok, totalHutangDagang, totalHutangPajak, totalHutangLainnya,
    posBiaya, setActivePage, trend, stok,
  } = useApp();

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
    { label: 'Omzet Bulan Ini', value: omzet, sub: prev && omzet !== 0 ? `${pctChange(omzet, prev.omzet) ?? '–'} dari bulan lalu` : 'Pendapatan diakui (buku besar)', accent: '#3B82F6', icon: TrendingUp, growth: pctChange(omzet, prev?.omzet ?? 0), page: 'laporan' },
    { label: 'Profit Bulan Ini', value: profit, sub: `Margin Bersih ${margin}%`, accent: profit >= 0 ? '#10B981' : '#EF4444', icon: Trophy, growth: pctChange(profit, prev?.profit ?? 0), page: 'laporan' },
    { label: 'Nilai Stok', value: totalStok, sub: `${stok.length} jenis bahan`, accent: '#8B5CF6', icon: Package, page: 'aset' },
    { label: 'Total Hutang', value: totalHutang, sub: 'Kewajiban aktif tertunda', accent: '#64748B', icon: FileText, page: 'piutang-hutang' },
    { label: 'Biaya Operasional', value: totalOps, sub: opsPct !== undefined ? `${opsPct}% dari anggaran bulan ini` : 'Belum ada anggaran bulan ini', accent: '#F97316', icon: Building, progress: opsPct !== undefined ? Math.min(100, opsPct) : undefined, page: 'operasional' },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 md:gap-3 scroll-reveal">
      {cards.map((c, i) => (
        <div
          key={i}
          className="bg-white border border-slate-200 rounded-xl p-3 md:p-3.5 shadow-xs flex flex-col hover:shadow-sm transition-all group relative overflow-hidden"
          style={{ borderLeft: `3px solid ${c.accent}` }}
        >
          <div className="flex items-start justify-between mb-1.5">
            <div className="p-1.5 rounded-lg bg-slate-50" style={{ color: c.accent }}>
              <c.icon size={15} />
            </div>
            {c.growth && (
              <span className={`${c.growth.startsWith('-') ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'} text-[10px] font-bold px-1.5 py-0.5 rounded-full`}>
                {c.growth} {c.growth.startsWith('-') ? '↓' : '↑'}
              </span>
            )}
          </div>
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider truncate">{c.label}</p>
          <p className="text-sm md:text-lg font-extrabold text-slate-900 mt-0.5 mb-1.5 leading-tight truncate tabular-nums">
            {formatRupiahFull(c.value)}
          </p>
          <div className="mt-auto pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
            <p className="text-[10px] text-slate-500 font-medium line-clamp-1">{c.sub}</p>
            <button type="button" onClick={() => setActivePage(c.page)} className="text-[10px] font-bold text-emerald-600 hover:underline shrink-0">
              <ArrowRight size={13} className="md:hidden" />
              <span className="hidden md:inline">Detail →</span>
            </button>
          </div>
          {c.progress !== undefined && (
            <div className="absolute bottom-0 left-0 h-0.5 bg-slate-100 w-full">
              <div className="h-full transition-all duration-700" style={{ width: `${c.progress}%`, backgroundColor: c.accent }} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
};

const Dashboard: React.FC = () => {
  const { kasTransaksi, kasAkun, notifikasi, bacaNotifikasi, setActivePage, trend, project } = useApp();

  const latestActivities = [...kasTransaksi].sort((a, b) => b.tanggal.localeCompare(a.tanggal)).slice(0, 5);
  const urgentAlerts = notifikasi.filter(n => !n.dibaca).slice(0, 4);
  const runningProjects = project
    .filter(p => p.status === 'berjalan')
    .map(p => ({ ...p, kas: kasAkun.find(k => k.id === p.kas_id)?.saldo ?? 0 }))
    .sort((a, b) => b.nilai_kontrak - a.nilai_kontrak)
    .slice(0, 4);

  const handleAskMainAi = () => {
    openChat({
      konteks: {
        routeKey: 'keuangan',
        label: 'Keuangan Bisnis · Dashboard',
        domain: 'keuangan',
      },
      promptAwal: urgentAlerts.length > 0
        ? 'Analisa kesehatan keuangan bisnis saya'
        : 'Tampilkan posisi neraca keuangan bisnis saya',
    });
  };

  return (
    <div className="space-y-3.5">
      <BalanceSheetV2 />

      {/* Strip proaktif terhubung ke Chat AI utama Froyek */}
      <button
        type="button"
        onClick={handleAskMainAi}
        className="w-full flex items-center gap-3 bg-slate-900 hover:bg-slate-800 transition-colors rounded-xl px-3.5 py-2 text-left no-print"
      >
        <span className="w-7 h-7 rounded-lg bg-emerald-500/15 flex items-center justify-center shrink-0">
          <Bot size={15} className="text-emerald-400" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-bold text-white leading-none">Froyek AI · Asisten Keuangan</span>
          <span className="block text-[10px] text-slate-400 mt-1 truncate">
            {urgentAlerts.length > 0
              ? `${urgentAlerts.length} perhatian keuangan terdeteksi — tanya Froyek AI untuk analisa neraca, kas, piutang & pajak`
              : 'Tanya Froyek AI tentang neraca, saldo kas, piutang jatuh tempo, hutang, budget, atau PPh Final'}
          </span>
        </span>
        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 shrink-0">Buka Chat AI →</span>
      </button>

      <SummaryCards />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 scroll-reveal">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs text-slate-900">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold text-xs uppercase tracking-wider text-slate-700">Tren Keuangan (6 Bulan)</h3>
            <div className="flex items-center gap-3 text-[10px] font-bold text-slate-400 uppercase">
              <div className="flex items-center gap-1.5"><div className="w-2 h-2 bg-blue-500 rounded-full" /> Omzet</div>
              <div className="flex items-center gap-1.5"><div className="w-2 h-2 bg-emerald-500 rounded-full" /> Profit</div>
            </div>
          </div>
          <div className="h-[195px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trend} margin={{ top: 4, right: 4, bottom: 0, left: -16 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="bulan" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#64748b', fontWeight: 600 }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#64748b', fontWeight: 600 }} tickFormatter={v => `${Math.round(v / 1_000_000)} Jt`} />
                <Tooltip
                  cursor={{ fill: '#f8fafc' }}
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  formatter={(v: any) => [formatRupiahFull(Number(v))]}
                  contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 8px 20px -8px rgba(0,0,0,0.15)' }}
                />
                <Bar dataKey="omzet" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="profit" fill="#10B981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4">
          <div className="bg-slate-900 rounded-xl p-3.5 text-white shadow-xs h-full flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-white text-xs uppercase tracking-wider">Aktivitas Terkini</h3>
              <LayoutGrid size={15} className="text-slate-400" />
            </div>
            <div className="space-y-2.5 flex-1">
              {latestActivities.length === 0 && <p className="text-xs text-slate-400">Belum ada mutasi kas.</p>}
              {latestActivities.map((t, i) => {
                const kas = kasAkun.find(k => k.id === t.kas_id);
                return (
                  <div key={i} className="flex gap-2.5 group">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border border-white/10 ${t.jenis === 'masuk' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'}`}>
                      {t.jenis === 'masuk' ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                    </div>
                    <div className="flex-1 min-w-0 border-b border-white/5 pb-2 group-last:border-none">
                      <p className="text-xs font-semibold text-white truncate">{t.deskripsi}</p>
                      <div className="flex items-center justify-between mt-0.5">
                        <p className="text-[10px] text-slate-400 truncate">{kas?.nama_akun} • {formatTanggal(t.tanggal)}</p>
                        <p className={`text-[11px] font-bold tabular-nums shrink-0 ml-2 ${t.jenis === 'masuk' ? 'text-emerald-400' : 'text-red-400'}`}>
                          {t.jenis === 'masuk' ? '+' : '-'}{formatRupiahCompact(t.jumlah)}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setActivePage('transaksi')}
              className="w-full mt-3 py-2 bg-white/10 border border-white/10 rounded-lg text-[11px] font-bold uppercase tracking-wider hover:bg-emerald-500 hover:text-slate-900 transition-colors"
            >
              Lihat Semua Transaksi
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 scroll-reveal">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs">
          <h3 className="font-bold text-slate-800 text-xs uppercase tracking-wider mb-3">⚠️ Perlu Perhatian</h3>
          <div className="space-y-2.5">
            {urgentAlerts.map(alert => (
              <div
                key={alert.id}
                className={`flex items-start gap-2.5 p-2.5 rounded-xl border ${alert.tipe === 'urgent' ? 'bg-red-50/70 border-red-100' : 'bg-amber-50/70 border-amber-100'}`}
              >
                <AlertTriangle className={alert.tipe === 'urgent' ? 'text-red-500 shrink-0 mt-0.5' : 'text-amber-500 shrink-0 mt-0.5'} size={15} />
                <div className="flex-1 min-w-0">
                  <p className={`text-xs font-semibold leading-snug ${alert.tipe === 'urgent' ? 'text-red-800' : 'text-amber-900'}`}>{alert.pesan}</p>
                  <div className="flex items-center gap-2.5 mt-1.5">
                    <button type="button" onClick={() => bacaNotifikasi(alert.id)} className="text-[10px] font-bold text-slate-600 uppercase hover:underline">Tandai Dibaca</button>
                    <span className="text-slate-300">•</span>
                    <span className="text-[10px] text-slate-400 font-medium">{formatTanggal(alert.tanggal)}</span>
                  </div>
                </div>
              </div>
            ))}
            {urgentAlerts.length === 0 && (
              <div className="text-center py-4">
                <CheckCircle className="text-emerald-500 mx-auto mb-2" size={24} />
                <p className="text-xs font-semibold text-slate-500">Semua operasional berjalan aman.</p>
              </div>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs text-slate-900">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold text-xs uppercase tracking-wider text-slate-800">📁 Project Berjalan</h3>
            <button type="button" onClick={() => setActivePage('kas')} className="text-[11px] font-bold text-emerald-600 hover:underline">Semua Project →</button>
          </div>
          <div className="space-y-3">
            {runningProjects.length === 0 && <p className="text-xs text-slate-400">Tidak ada project berjalan.</p>}
            {runningProjects.map((p) => (
              <div key={p.id} className="space-y-1.5">
                <div className="flex justify-between items-start gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-800 truncate">{p.nama}</p>
                    <p className="text-[10px] font-medium text-slate-400">{p.klien}{p.tanggal_selesai ? ` • Deadline: ${formatTanggal(p.tanggal_selesai)}` : ''} • Progres {p.progress ?? 0}%</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-bold tabular-nums">{formatRupiahCompact(p.kas)}</p>
                    <p className="text-[10px] text-slate-400">Kas Project</p>
                  </div>
                </div>
                <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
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
