import React, { useMemo, useState } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from 'recharts';
import {
  TrendingUp, TrendingDown, AlertTriangle, CheckCircle,
  LayoutGrid, ChevronRight, Archive, Calendar, Layers, ArrowRight,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { computeLedgerTotalsForMonth } from '../data/dbAdapter';
import {
  formatRupiahFull, formatRupiahCompact, formatTanggal, getBulanOptions, bulanSekarang,
  tanggalAkhirBulan, tanggalHariIniJakarta,
} from '../utils/format';
import { DEMO_AS_OF_DATE } from '../data/mockData';
import { BalanceSheetV2, type NeracaViewMode } from '../components/balance-sheet/BalanceSheetV2';

const pctChange = (cur: number, prev: number): string | undefined => {
  if (!prev || cur === 0) return undefined;
  const pct = Math.round(((cur - prev) / Math.abs(prev)) * 100);
  return `${pct >= 0 ? '+' : ''}${pct}%`;
};

const SummaryCards: React.FC<{
  viewMode: NeracaViewMode;
  selectedMonth: string;
}> = ({ viewMode, selectedMonth }) => {
  const {
    accounts, journals, cashPosition, totalStok, totalHutangDagang, totalHutangPajak, totalHutangLainnya,
    posBiaya, setActivePage, trend, stok, dataSource,
  } = useApp();

  const monthLedger = useMemo(() => {
    if (viewMode !== 'monthly' || dataSource !== 'database') return null;
    return computeLedgerTotalsForMonth(accounts, journals, selectedMonth);
  }, [viewMode, dataSource, accounts, journals, selectedMonth]);

  const totalKasShown =
    viewMode === 'active'
      ? cashPosition.active.totalKas
      : viewMode === 'archived'
        ? cashPosition.archived.totalKas
        : (monthLedger?.totalKasBisnis ?? 0) + (monthLedger?.totalKasProject ?? 0);

  const kasSub =
    viewMode === 'active'
      ? `Bisnis ${formatRupiahCompact(cashPosition.active.kasBisnis)} · Proyek Aktif ${formatRupiahCompact(cashPosition.active.kasProyek)}`
      : viewMode === 'archived'
        ? `${cashPosition.archived.wallets.length} proyek selesai/arsip (historis)`
        : `Posisi kas s.d. akhir ${selectedMonth}`;

  const totalHutang = monthLedger
    ? monthLedger.totalHutangDagang + monthLedger.totalHutangPajak + monthLedger.totalHutangLainnya
    : totalHutangDagang + totalHutangPajak + totalHutangLainnya;

  const cur = trend.find(t => t.periode === selectedMonth) ?? trend[trend.length - 1];
  const curIdx = trend.findIndex(t => t.periode === cur?.periode);
  const prev = curIdx > 0 ? trend[curIdx - 1] : undefined;
  const bulanIni = viewMode === 'monthly' ? selectedMonth : (cur?.periode ?? bulanSekarang());
  const posBulanIni = posBiaya.filter(p => p.bulan === bulanIni);
  const totalOps = posBulanIni.reduce((s, p) => s + p.realisasi, 0);
  const totalAnggaran = posBulanIni.reduce((s, p) => s + p.anggaran, 0);
  const opsPct = totalAnggaran > 0 ? Math.round((totalOps / totalAnggaran) * 100) : undefined;
  const omzet = monthLedger ? monthLedger.totalPendapatan : (cur?.omzet ?? 0);
  const profit = monthLedger ? monthLedger.labaBerjalan : (cur?.profit ?? 0);
  const margin = omzet > 0 ? ((profit / omzet) * 100).toFixed(1).replace('.', ',') : '0';

  const cards = [
    {
      label: viewMode === 'active' ? 'Kas Aktif Sekarang' : viewMode === 'archived' ? 'Kas Selesai / Arsip' : `Kas (${selectedMonth})`,
      value: totalKasShown,
      sub: kasSub,
      toneClass: totalKasShown < 0 ? 'text-rose-600' : 'text-slate-900',
      page: 'kas',
    },
    {
      label: viewMode === 'monthly' ? `Omzet (${selectedMonth})` : 'Omzet Bulan Ini',
      value: omzet,
      sub: prev && omzet !== 0 ? `${pctChange(omzet, prev.omzet) ?? '–'} dari bulan lalu` : 'Pendapatan diakui (buku besar)',
      growth: pctChange(omzet, prev?.omzet ?? 0),
      page: 'laporan',
    },
    {
      label: viewMode === 'monthly' ? `Profit (${selectedMonth})` : 'Profit Bulan Ini',
      value: profit,
      sub: `Margin bersih ${margin}%`,
      toneClass: profit < 0 ? 'text-rose-600' : 'text-slate-900',
      growth: pctChange(profit, prev?.profit ?? 0),
      page: 'laporan',
    },
    {
      label: 'Nilai Stok',
      value: monthLedger ? monthLedger.totalStok : totalStok,
      sub: `${stok.length} jenis material`,
      page: 'aset',
    },
    {
      label: 'Total Kewajiban',
      value: totalHutang,
      sub: 'Termasuk uang muka & hutang',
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
  const { accounts, journals, kasTransaksi, kasAkun, cashPosition, notifikasi, bacaNotifikasi, reviewQueue, resolveReviewItem, setActivePage, navigateTo, trend, project, dataSource } = useApp();
  const bulanOptions = useMemo(() => getBulanOptions(), []);
  const [viewMode, setViewMode] = useState<NeracaViewMode>('active');
  const [selectedMonth, setSelectedMonth] = useState<string>(
    () => trend[trend.length - 1]?.periode ?? bulanSekarang(),
  );
  const asOfDate = useMemo(() => {
    if (viewMode === 'monthly' && selectedMonth) {
      if (dataSource === 'demo') {
        const demoLastMonth = trend[trend.length - 1]?.periode ?? '2026-12';
        return selectedMonth < demoLastMonth ? tanggalAkhirBulan(selectedMonth) : DEMO_AS_OF_DATE;
      }
      const todayJakarta = tanggalHariIniJakarta();
      const currentMonth = todayJakarta.slice(0, 7);
      return selectedMonth === currentMonth ? todayJakarta : tanggalAkhirBulan(selectedMonth);
    }
    return dataSource === 'demo' ? DEMO_AS_OF_DATE : tanggalHariIniJakarta();
  }, [viewMode, selectedMonth, dataSource, trend]);

  const latestActivities = [...kasTransaksi].sort((a, b) => b.tanggal.localeCompare(a.tanggal)).slice(0, 5);
  const urgentAlerts = notifikasi.filter(n => !n.dibaca).slice(0, 4);

  const runningProjects = project
    .filter(p => (viewMode === 'archived' ? p.status === 'selesai' : p.status === 'berjalan'))
    .map(p => ({ ...p, kas: kasAkun.find(k => k.id === p.kas_id)?.saldo ?? 0 }))
    .sort((a, b) => b.nilai_kontrak - a.nilai_kontrak)
    .slice(0, 4);

  const showNegativeBanner =
    (viewMode === 'active' && cashPosition.hasNegativeActiveCash) ||
    (viewMode !== 'active' && cashPosition.hasNegativeAnyCash);

  return (
    <div className="space-y-3">
      {/* Pemilih 3 Pandangan: Aktif Sekarang | Selesai/Arsip | Per Bulan */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-2xs">
          <button
            type="button"
            onClick={() => setViewMode('active')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${viewMode === 'active' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
          >
            <Layers size={12} /> Aktif Sekarang
          </button>
          <button
            type="button"
            onClick={() => setViewMode('archived')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${viewMode === 'archived' ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
          >
            <Archive size={12} /> Selesai / Arsip ({cashPosition.archived.wallets.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('monthly')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${viewMode === 'monthly' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
          >
            <Calendar size={12} /> Per Bulan
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
          {viewMode === 'monthly' && (
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 outline-none"
            >
              {bulanOptions.map(b => (
                <option key={b.value} value={b.value}>{b.label}</option>
              ))}
            </select>
          )}
          {viewMode === 'active' && cashPosition.archived.wallets.length > 0 && (
            <button
              type="button"
              onClick={() => setViewMode('archived')}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-slate-300"
            >
              Arsip historis terpisah: <span className="font-bold text-slate-800 tabular-nums">{formatRupiahCompact(cashPosition.archived.totalKas)}</span>
            </button>
          )}
        </div>
      </div>

      {/* Lencana Kas Negatif Jujur */}
      {showNegativeBanner && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-amber-950">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs font-bold">Kas negatif — data belum lengkap</p>
              <p className="text-[11px] text-amber-900 mt-0.5 leading-snug">
                Saldo kas minus menandakan ada pemasukan belum tersinkron ke jurnal, saldo awal kas belum diisi, atau biaya proyek dibayar dari kas utama/pemilik tanpa transfer tercatat.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigateTo('rapikan')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 px-3 py-1.5 text-xs font-bold text-white shrink-0 transition-colors"
          >
            Lengkapi <ArrowRight size={13} />
          </button>
        </div>
      )}

      {/* 6 KPI cards bergaya dashboard Froyek, maksimal 1 baris di desktop, di atas Neraca */}
      <SummaryCards viewMode={viewMode} selectedMonth={selectedMonth} />

      {viewMode === 'archived' && (
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs space-y-2.5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">Daftar Kas Proyek Selesai / Arsip (Historis)</h3>
              <p className="text-[11px] text-slate-500">Angka historis di bawah ini dipisahkan dari Kas Aktif Sekarang agar fokus operasional hari ini tetap bersih.</p>
            </div>
            <button
              type="button"
              onClick={() => navigateTo('rapikan')}
              className="rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700"
            >
              Tutup &amp; Rapikan →
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {cashPosition.archived.wallets.length === 0 && (
              <p className="text-xs text-slate-500 col-span-full py-2">Tidak ada akun kas proyek berstatus selesai/arsip.</p>
            )}
            {cashPosition.archived.wallets.map(w => (
              <button
                key={w.accountId}
                type="button"
                onClick={() => navigateTo('kas', { subTab: 'project', itemId: w.accountId })}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/60 hover:bg-emerald-50/60 px-3 py-2 text-left transition-colors"
              >
                <span className="text-xs font-semibold text-slate-800 truncate">{w.name}</span>
                <span className={`text-xs font-bold tabular-nums shrink-0 ${w.balance < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                  {formatRupiahFull(w.balance)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <BalanceSheetV2 viewMode={viewMode} selectedMonth={selectedMonth} asOfDate={asOfDate} />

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
            <h3 className="font-bold text-xs uppercase tracking-wider text-slate-800">
              {viewMode === 'archived' ? 'Proyek Selesai / Arsip' : 'Project Berjalan'}
            </h3>
            <button type="button" onClick={() => navigateTo('kas', { subTab: 'project' })} className="text-[11px] font-bold text-emerald-700 hover:underline">Semua Project →</button>
          </div>
          <div className="space-y-2.5">
            {runningProjects.length === 0 && <p className="text-xs text-slate-500">Tidak ada project pada tampilan ini.</p>}
            {runningProjects.map((p) => {
              const accById = new Map(accounts.map(a => [a.id, a]));
              let revProj = 0;
              let expProj = 0;
              if (dataSource === 'database' && journals.length > 0) {
                for (const j of journals) {
                  for (const l of j.lines || []) {
                    if (l.project_id !== p.id) continue;
                    const acc = accById.get(l.account_id);
                    if (acc?.category === 'pendapatan') revProj += (Number(l.credit) || 0) - (Number(l.debit) || 0);
                    if (acc?.category === 'beban') expProj += (Number(l.debit) || 0) - (Number(l.credit) || 0);
                  }
                }
              } else {
                revProj = Math.round(p.nilai_kontrak * ((p.progress ?? 0) / 100));
                expProj = p.hpp_realisasi;
              }
              const labaAkuntansi = Math.round(revProj - expProj);
              return (
                <div key={p.id} className="space-y-1 border-b border-slate-100 pb-2 last:border-none last:pb-0">
                  <div className="flex justify-between items-start gap-2">
                    <div className="min-w-0">
                      <a
                        href={`/app/projects/${p.id}?tab=keuangan`}
                        className="text-xs font-bold text-slate-900 hover:text-emerald-700 hover:underline truncate block"
                      >
                        {p.nama}
                      </a>
                      <p className="text-[10.5px] font-medium text-slate-600">
                        {p.klien}{p.tanggal_selesai ? ` · Deadline: ${formatTanggal(p.tanggal_selesai)}` : ''} · Progres {p.progress ?? 0}%
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className={`text-xs font-bold tabular-nums ${p.kas < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                        {formatRupiahCompact(p.kas)}
                      </p>
                      <p className="text-[10px] text-slate-500">Posisi Kas (DP − biaya)</p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-slate-600">
                    <span>Laba Akuntansi: <strong className={labaAkuntansi < 0 ? 'text-rose-600' : 'text-slate-800'}>{formatRupiahCompact(labaAkuntansi)}</strong></span>
                    <span className="text-slate-400">DP belum diakui tetap di Pasiva</span>
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-emerald-500" style={{ width: `${Math.min(100, Math.max(0, p.progress ?? 0))}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {reviewQueue.length > 0 && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3.5 shadow-2xs text-slate-900">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div>
              <h3 className="font-bold text-xs uppercase tracking-wider text-amber-950">
                Perlu Ditinjau Pemilik ({reviewQueue.length})
              </h3>
              <p className="text-[11px] text-amber-900">
                Catatan lama ambigu yang tidak ditebak otomatis agar integritas buku besar tetap terjaga.
              </p>
            </div>
          </div>
          <div className="space-y-1.5 max-h-52 overflow-y-auto">
            {reviewQueue.slice(0, 10).map(item => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-800 truncate">{item.reason}</p>
                  <p className="text-[10.5px] text-slate-500">{item.category} · {item.sourceTable}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-bold tabular-nums text-slate-900">{formatRupiahFull(item.amountRupiah)}</span>
                  <button
                    type="button"
                    onClick={() => resolveReviewItem(item.id, 'resolved')}
                    className="rounded-md bg-emerald-600 hover:bg-emerald-700 px-2 py-1 text-[10.5px] font-semibold text-white"
                  >
                    Tandai Selesai
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;
