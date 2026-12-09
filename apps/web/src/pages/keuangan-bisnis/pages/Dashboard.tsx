import React from 'react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from 'recharts';
import {
  TrendingUp, TrendingDown, AlertTriangle, CheckCircle,
  LayoutGrid, ChevronRight,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatRupiahFull, formatRupiahCompact, formatTanggal } from '../utils/format';
import { BalanceSheetV2 } from '../components/balance-sheet/BalanceSheetV2';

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
    {
      label: 'Total Kas',
      value: totalKas,
      sub: `Bisnis ${formatRupiahCompact(totalKasBisnis)} · Proyek ${formatRupiahCompact(totalKasProject)}`,
      page: 'kas',
    },
    {
      label: 'Omzet Bulan Ini',
      value: omzet,
      sub: prev && omzet !== 0 ? `${pctChange(omzet, prev.omzet) ?? '–'} dari bulan lalu` : 'Pendapatan diakui (buku besar)',
      growth: pctChange(omzet, prev?.omzet ?? 0),
      page: 'laporan',
    },
    {
      label: 'Profit Bulan Ini',
      value: profit,
      sub: `Margin bersih ${margin}%`,
      toneClass: profit < 0 ? 'text-rose-600' : 'text-slate-900',
      growth: pctChange(profit, prev?.profit ?? 0),
      page: 'laporan',
    },
    {
      label: 'Nilai Stok',
      value: totalStok,
      sub: `${stok.length} jenis material`,
      page: 'aset',
    },
    {
      label: 'Total Hutang',
      value: totalHutang,
      sub: 'Kewajiban aktif tertunda',
      page: 'piutang-hutang',
    },
    {
      label: 'Biaya Operasional',
      value: totalOps,
      sub: opsPct !== undefined ? `${opsPct}% dari anggaran` : 'Belum ada anggaran',
      progress: opsPct !== undefined ? Math.min(100, opsPct) : undefined,
      page: 'operasional',
    },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2">
      {cards.map((c, i) => (
        <button
          key={i}
          type="button"
          onClick={() => setActivePage(c.page)}
          className="group relative flex min-w-0 flex-col justify-between overflow-hidden rounded-xl border border-slate-200 bg-white px-2.5 py-2.5 text-left shadow-2xs transition-colors hover:border-emerald-300 hover:bg-slate-50/40"
        >
          <div className="flex items-center justify-between gap-1 w-full">
            <span className="truncate text-[11px] font-semibold tracking-[-0.01em] text-slate-500">
              {c.label}
            </span>
            <ChevronRight
              size={12}
              className="shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-emerald-600"
            />
          </div>

          <div className="mt-1.5 flex items-baseline justify-between gap-1.5 w-full min-w-0">
            <span className={`truncate text-[15px] sm:text-base font-bold tracking-tight tabular-nums ${c.toneClass ?? 'text-slate-900'}`}>
              {formatRupiahCompact(c.value)}
            </span>
            {c.growth && (
              <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9.5px] font-bold ${c.growth.startsWith('-') ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>
                {c.growth}
              </span>
            )}
          </div>

          <div className="mt-1 w-full truncate text-[11px] font-medium text-slate-500" title={c.sub}>
            {c.sub}
          </div>

          {c.progress !== undefined && (
            <div className="absolute bottom-0 left-0 h-0.5 w-full bg-slate-100">
              <div className="h-full bg-amber-500 transition-all duration-500" style={{ width: `${c.progress}%` }} />
            </div>
          )}
        </button>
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

  return (
    <div className="space-y-3">
      {/* 6 KPI cards bergaya dashboard Froyek, maksimal 1 baris di desktop, di atas Neraca */}
      <SummaryCards />

      <BalanceSheetV2 />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs text-slate-900">
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="font-bold text-xs uppercase tracking-wider text-slate-800">Tren Keuangan (6 Bulan)</h3>
            <div className="flex items-center gap-3 text-[10px] font-bold text-slate-500 uppercase">
              <div className="flex items-center gap-1.5"><div className="w-2 h-2 bg-blue-500 rounded-full" /> Omzet</div>
              <div className="flex items-center gap-1.5"><div className="w-2 h-2 bg-emerald-500 rounded-full" /> Profit</div>
            </div>
          </div>
          <div className="h-[190px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trend} margin={{ top: 4, right: 4, bottom: 0, left: -16 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="bulan" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#475569', fontWeight: 600 }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#475569', fontWeight: 600 }} tickFormatter={v => `${Math.round(v / 1_000_000)} Jt`} />
                <Tooltip
                  cursor={{ fill: '#f8fafc' }}
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  formatter={(v: any) => [formatRupiahFull(Number(v))]}
                  contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 8px 20px -8px rgba(0,0,0,0.12)' }}
                />
                <Bar dataKey="omzet" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="profit" fill="#10B981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Aktivitas Terkini: tema light dengan kontras warna font tinggi */}
        <div className="lg:col-span-4">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 text-slate-900 shadow-2xs h-full flex flex-col">
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="font-bold text-slate-800 text-xs uppercase tracking-wider">Aktivitas Terkini</h3>
              <LayoutGrid size={14} className="text-slate-400" />
            </div>
            <div className="space-y-2 flex-1">
              {latestActivities.length === 0 && <p className="text-xs text-slate-500">Belum ada mutasi kas.</p>}
              {latestActivities.map((t, i) => {
                const kas = kasAkun.find(k => k.id === t.kas_id);
                return (
                  <div key={i} className="flex gap-2.5 group">
                    <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border ${t.jenis === 'masuk' ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-rose-50 border-rose-200 text-rose-700'}`}>
                      {t.jenis === 'masuk' ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
                    </div>
                    <div className="flex-1 min-w-0 border-b border-slate-100 pb-2 group-last:border-none">
                      <p className="text-xs font-semibold text-slate-900 truncate">{t.deskripsi}</p>
                      <div className="flex items-center justify-between mt-0.5">
                        <p className="text-[10.5px] text-slate-600 truncate">{kas?.nama_akun} · {formatTanggal(t.tanggal)}</p>
                        <p className={`text-[11px] font-bold tabular-nums shrink-0 ml-2 ${t.jenis === 'masuk' ? 'text-emerald-700' : 'text-rose-700'}`}>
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
              className="w-full mt-2.5 py-2 bg-slate-100 hover:bg-emerald-600 hover:text-white border border-slate-200 rounded-lg text-[11px] font-bold text-slate-800 uppercase tracking-wider transition-colors"
            >
              Lihat Semua Transaksi
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs">
          <h3 className="font-bold text-slate-800 text-xs uppercase tracking-wider mb-2.5">Perlu Perhatian</h3>
          <div className="space-y-2">
            {urgentAlerts.map(alert => (
              <div
                key={alert.id}
                className={`flex items-start gap-2.5 p-2.5 rounded-xl border ${alert.tipe === 'urgent' ? 'bg-rose-50/70 border-rose-200' : 'bg-amber-50/70 border-amber-200'}`}
              >
                <AlertTriangle className={alert.tipe === 'urgent' ? 'text-rose-600 shrink-0 mt-0.5' : 'text-amber-600 shrink-0 mt-0.5'} size={14} />
                <div className="flex-1 min-w-0">
                  <p className={`text-xs font-semibold leading-snug ${alert.tipe === 'urgent' ? 'text-rose-900' : 'text-amber-950'}`}>{alert.pesan}</p>
                  <div className="flex items-center gap-2 mt-1">
                    <button type="button" onClick={() => bacaNotifikasi(alert.id)} className="text-[10px] font-bold text-slate-700 uppercase hover:underline">Tandai Dibaca</button>
                    <span className="text-slate-300">·</span>
                    <span className="text-[10px] text-slate-600 font-medium">{formatTanggal(alert.tanggal)}</span>
                  </div>
                </div>
              </div>
            ))}
            {urgentAlerts.length === 0 && (
              <div className="text-center py-4">
                <CheckCircle className="text-emerald-500 mx-auto mb-1.5" size={22} />
                <p className="text-xs font-semibold text-slate-600">Semua operasional berjalan aman.</p>
              </div>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs text-slate-900">
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="font-bold text-xs uppercase tracking-wider text-slate-800">Project Berjalan</h3>
            <button type="button" onClick={() => setActivePage('kas')} className="text-[11px] font-bold text-emerald-700 hover:underline">Semua Project →</button>
          </div>
          <div className="space-y-2.5">
            {runningProjects.length === 0 && <p className="text-xs text-slate-500">Tidak ada project berjalan.</p>}
            {runningProjects.map((p) => (
              <div key={p.id} className="space-y-1">
                <div className="flex justify-between items-start gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">{p.nama}</p>
                    <p className="text-[10.5px] font-medium text-slate-600">{p.klien}{p.tanggal_selesai ? ` · Deadline: ${formatTanggal(p.tanggal_selesai)}` : ''} · Progres {p.progress ?? 0}%</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-bold text-slate-900 tabular-nums">{formatRupiahCompact(p.kas)}</p>
                    <p className="text-[10px] text-slate-500">Kas Project</p>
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
