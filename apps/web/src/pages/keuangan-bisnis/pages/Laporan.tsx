import React, { useState, useRef } from 'react';
import { Download, Printer } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  formatRupiah, formatRupiahShort, bulanSekarang,
  tanggalAkhirBulan, tanggalHariIniJakarta,
} from '../utils/format';
import { DEMO_AS_OF_DATE } from '../data/mockData';

const Laporan: React.FC = () => {
  const {
    project, posBiaya, investor, dividen, properti, praBayar,
    kasAkun,
    totalKasBisnis, totalKasProject, totalPiutang, totalStok,
    totalProperti, totalPraBayar, totalHutangDagang, totalHutangPajak,
    totalHutangLainnya, totalModalInvestor, totalLabaDitahan,
    trend, ledger, labaBerjalan, dataSource, businessName,
  } = useApp();
  const isDb = dataSource === 'database';

  const [activeTab, setActiveTab] = useState<'laba_rugi' | 'neraca' | 'arus_kas' | 'per_project' | 'investor_report' | 'budget_eval'>('laba_rugi');
  const [filterBulan, setFilterBulan] = useState(() => trend[trend.length - 1]?.periode ?? bulanSekarang());
  const point = trend.find(t => t.periode === filterBulan) ?? trend[trend.length - 1];
  const periodeLabel = isDb
    ? new Date(`${filterBulan}-01T00:00:00`).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })
    : `${new Date(`${trend[0]?.periode ?? filterBulan}-01T00:00:00`).toLocaleDateString('id-ID', { month: 'short', year: 'numeric' })} – ${new Date(`${filterBulan}-01T00:00:00`).toLocaleDateString('id-ID', { month: 'short', year: 'numeric' })} (kumulatif)`;
  const printRef = useRef<HTMLDivElement>(null);

  const posBulanIni = posBiaya.filter(p => p.bulan === filterBulan);
  const totalOpsBulanIni = posBulanIni.reduce((s, p) => s + p.realisasi, 0);

  // Mode demo: laporan kumulatif sejak awal data (Jul 2026) s.d. bulan terpilih, dari data yang
  // sama dengan neraca (omzet akrual, HPP, opex, penyusutan, amortisasi prabayar, PPh final),
  // sehingga laba bersih − dividen = labaBerjalan (perubahan ekuitas di neraca).
  const trendYtd = trend.filter(t => t.periode <= filterBulan);
  const jumlahBulanYtd = trendYtd.length;
  const omzetYtd = trendYtd.reduce((s, t) => s + t.omzet, 0);
  const hppYtd = trendYtd.reduce((s, t) => s + t.hpp, 0);
  const opexYtd = posBiaya.filter(p => p.bulan <= filterBulan).reduce((s, p) => s + p.realisasi, 0);
  const penyusutanYtd = properti.reduce((s, p) => s + p.penyusutan_per_bulan, 0) * jumlahBulanYtd;
  const periodeTerakhir = trend[trend.length - 1]?.periode;
  const asOfDate = dataSource === 'demo'
    ? (filterBulan === periodeTerakhir ? DEMO_AS_OF_DATE : tanggalAkhirBulan(filterBulan))
    : (filterBulan === tanggalHariIniJakarta().slice(0, 7)
      ? tanggalHariIniJakarta()
      : tanggalAkhirBulan(filterBulan));
  const amortisasiYtd = praBayar.reduce((s, p) => {
    const hari = Math.max(0, Math.min(p.total_hari, Math.floor((Date.parse(`${asOfDate}T00:00:00Z`) - Date.parse(`${p.tanggal_mulai}T00:00:00Z`)) / 86400000)));
    return s + (p.total_bayar * hari) / p.total_hari;
  }, 0);

  // Kalkulasi Laba Rugi
  // Mode database: laba rugi akrual dari buku besar per periode.
  const totalOmzet = isDb ? (point?.omzet ?? 0) : omzetYtd;
  const totalHPP = isDb ? (point?.hpp ?? 0) : hppYtd;
  const profitKotor = totalOmzet - totalHPP;
  const totalOpex = isDb ? totalOpsBulanIni : opexYtd;
  const penyusutan = isDb ? 0 : penyusutanYtd;
  const amortisasi = isDb ? 0 : amortisasiYtd;
  const profitBersih = profitKotor - totalOpex - penyusutan - amortisasi;
  // PPh Final UMKM 0,5% dari omzet (bukan 11% atas laba). Mode DB memakai beban pajak di buku besar.
  const pajakEstimasi = isDb ? 0 : Math.round(omzetYtd * 0.005);
  const profitSetelahPajak = profitBersih - pajakEstimasi;
  // Dividen adalah distribusi ekuitas, bukan beban; laba bersih perusahaan tidak dikurangi dividen.
  const labaBersihPerusahaan = profitSetelahPajak;
  const dividenDibayarYtd = dividen
    .filter(d => d.status === 'dibayar' && d.tanggal_bayar && d.tanggal_bayar.slice(0, 7) <= filterBulan)
    .reduce((s, d) => s + d.jumlah_realisasi, 0);
  const marginKotor = totalOmzet > 0 ? (profitKotor / totalOmzet) * 100 : 0;
  const marginBersih = totalOmzet > 0 ? (profitBersih / totalOmzet) * 100 : 0;

  const opexDetail = isDb
    ? posBulanIni.filter(p => p.realisasi > 0).map(p => ({ id: p.id, icon: p.icon, nama: p.nama, realisasi: p.realisasi }))
    : Object.values(posBiaya.filter(p => p.bulan <= filterBulan).reduce<Record<string, { id: string; icon: string; nama: string; realisasi: number }>>((acc, p) => {
        acc[p.nama] = acc[p.nama]
          ? { ...acc[p.nama], realisasi: acc[p.nama].realisasi + p.realisasi }
          : { id: p.nama, icon: p.icon, nama: p.nama, realisasi: p.realisasi };
        return acc;
      }, {}));

  const pendapatanDiakui = (p: typeof project[number]) => p.hpp_estimasi > 0 ? (p.hpp_realisasi / p.hpp_estimasi) * p.nilai_kontrak : 0;
  const tampilkanRincianProyek = !isDb && filterBulan === periodeTerakhir;

  // Neraca
  const totalAset = ledger ? ledger.totalAktiva : totalKasBisnis + totalKasProject + totalPiutang + totalStok + totalProperti + totalPraBayar;
  const totalKewajiban = totalHutangDagang + totalHutangPajak + totalHutangLainnya;
  // labaBerjalan = laba tahun berjalan dari buku besar (DB) / laba kumulatif setelah dividen (demo),
  // sehingga Total Aset = Kewajiban + Modal + Laba selalu seimbang.
  const labaEstimasi = labaBerjalan;
  const totalModal = totalModalInvestor + totalLabaDitahan + labaEstimasi;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-lg md:text-xl font-black text-gray-900">📊 Laporan Keuangan</h1>
          <p className="text-gray-500 text-sm">Generate dan export laporan keuangan bisnis</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <select value={filterBulan} onChange={e => setFilterBulan(e.target.value)} className="px-3 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-700 bg-white">
            {trend.map(t => <option key={t.periode} value={t.periode}>{new Date(`${t.periode}-01T00:00:00`).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}</option>)}
          </select>
          <button onClick={handlePrint} className="flex items-center gap-2 px-4 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-600 hover:bg-gray-50">
            <Printer size={16} /> Cetak
          </button>
          <button onClick={handlePrint} className="flex items-center gap-2 px-4 py-2.5 bg-[#1E3A5F] text-white rounded-xl text-sm font-semibold hover:bg-[#16304f]">
            <Download size={16} /> Export PDF
          </button>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="flex gap-1 bg-gray-100 rounded-xl p-1 overflow-x-auto">
        {[
          { id: 'laba_rugi', label: '💰 Laba Rugi' },
          { id: 'neraca', label: '📊 Neraca' },
          { id: 'arus_kas', label: '💧 Arus Kas' },
          { id: 'per_project', label: '📁 Per Project' },
          { id: 'budget_eval', label: '🏢 Budgeting' },
          { id: 'investor_report', label: '💼 Investor' },
        ].map(t => (
          <button key={t.id} onClick={() => setActiveTab(t.id as typeof activeTab)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all whitespace-nowrap ${activeTab === t.id ? 'bg-white shadow-sm text-[#1E3A5F]' : 'text-gray-500 hover:text-gray-700'}`}>
            {t.label}
          </button>
        ))}
      </div>

      <div ref={printRef} className="print-content">
        {/* LAPORAN LABA RUGI */}
        {activeTab === 'laba_rugi' && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
            {/* Header */}
            <div className="bg-gradient-to-r from-[#1E3A5F] to-[#2d5b8e] text-white p-6 text-center">
              <p className="text-xs opacity-70 mb-1">LAPORAN KEUANGAN BISNIS</p>
              <h2 className="text-xl font-black">{businessName}</h2>
              <p className="text-blue-200 text-sm mt-1">Periode: {periodeLabel} | Dibuat: {new Date().toLocaleDateString('id-ID')}</p>
            </div>

            <div className="p-6 space-y-1">
              {/* Omzet */}
              <div className="flex items-center justify-between py-2 border-b border-gray-100">
                <span className="font-bold text-gray-800 text-sm flex items-center gap-2">💰 TOTAL OMZET (Pendapatan)</span>
                <span className="font-black text-green-700 text-base">{formatRupiah(totalOmzet)}</span>
              </div>
              {isDb && <p className="pl-6 py-1.5 text-xs text-gray-400">Pendapatan diakui di buku besar periode {periodeLabel} (akun kategori pendapatan).</p>}
              {tampilkanRincianProyek && project.filter(p => p.status !== 'hold').map(p => (
                <div key={p.id} className="flex justify-between py-1.5 pl-6 text-sm">
                  <span className="text-gray-500">├─ {p.nama} ({p.klien}) · kontrak {formatRupiahShort(p.nilai_kontrak)}</span>
                  <span className="text-gray-700 font-medium">{formatRupiah(pendapatanDiakui(p))}</span>
                </div>
              ))}
              {tampilkanRincianProyek && <p className="pl-6 pb-1 text-xs text-gray-400">Pendapatan diakui akrual = HPP realisasi ÷ HPP estimasi × nilai kontrak (bukan nilai kontrak penuh).</p>}

              {/* HPP */}
              <div className="flex items-center justify-between py-2 border-b border-gray-100 mt-3">
                <span className="font-bold text-gray-800 text-sm flex items-center gap-2">🏭 TOTAL BIAYA PRODUKSI (HPP)</span>
                <span className="font-black text-red-600 text-base">({formatRupiah(totalHPP)})</span>
              </div>
              {tampilkanRincianProyek && project.filter(p => p.hpp_realisasi > 0).map(p => (
                <div key={p.id} className="flex justify-between py-1.5 pl-6 text-sm">
                  <span className="text-gray-500">├─ HPP {p.nama}</span>
                  <span className="text-gray-700 font-medium">{formatRupiah(p.hpp_realisasi)}</span>
                </div>
              ))}

              {/* Profit Kotor */}
              <div className="flex items-center justify-between py-3 bg-blue-50 rounded-xl px-4 mt-3">
                <span className="font-bold text-blue-800">🏆 PROFIT KOTOR</span>
                <div className="text-right">
                  <p className="font-black text-blue-800 text-lg">{formatRupiah(profitKotor)}</p>
                  <p className="text-xs text-blue-600">Margin Kotor: {marginKotor.toFixed(1)}%</p>
                </div>
              </div>

              {/* Biaya Operasional */}
              <div className="flex items-center justify-between py-2 border-b border-gray-100 mt-3">
                <span className="font-bold text-gray-800 text-sm">🏢 BIAYA OPERASIONAL</span>
                <span className="font-black text-red-600 text-base">({formatRupiah(totalOpex)})</span>
              </div>
              {opexDetail.map(p => (
                <div key={p.id} className="flex justify-between py-1.5 pl-6 text-sm">
                  <span className="text-gray-500">├─ {p.icon} {p.nama}</span>
                  <span className="text-gray-700 font-medium">{formatRupiah(p.realisasi)}</span>
                </div>
              ))}
              {!isDb && (
                <>
                  <div className="flex justify-between py-2 pl-4 text-sm">
                    <span className="text-gray-500">🏗️ Penyusutan Aset Tetap ({jumlahBulanYtd} bln × {formatRupiahShort(properti.reduce((s, p) => s + p.penyusutan_per_bulan, 0))})</span>
                    <span className="text-red-500 font-medium">({formatRupiah(penyusutan)})</span>
                  </div>
                  <div className="flex justify-between py-2 pl-4 text-sm">
                    <span className="text-gray-500">🛡️ Amortisasi Prabayar (asuransi)</span>
                    <span className="text-red-500 font-medium">({formatRupiah(Math.round(amortisasi))})</span>
                  </div>
                </>
              )}

              {/* Profit Bersih */}
              <div className="flex items-center justify-between py-3 bg-green-50 rounded-xl px-4 mt-3">
                <span className="font-bold text-green-800">💎 PROFIT BERSIH</span>
                <div className="text-right">
                  <p className="font-black text-green-800 text-lg">{formatRupiah(profitBersih)}</p>
                  <p className="text-xs text-green-600">Margin Bersih: {marginBersih.toFixed(1)}%</p>
                </div>
              </div>

              {/* Pajak */}
              {!isDb && (
                <div className="flex justify-between py-2 pl-4 text-sm">
                  <span className="text-gray-500">🧾 PPh Final UMKM 0,5% × omzet</span>
                  <span className="text-red-500 font-medium">({formatRupiah(pajakEstimasi)})</span>
                </div>
              )}

              {/* Profit Setelah Pajak */}
              <div className="flex items-center justify-between py-3 bg-emerald-50 rounded-xl px-4">
                <span className="font-bold text-emerald-800">✨ PROFIT SETELAH PAJAK</span>
                <span className="font-black text-emerald-800 text-lg">{formatRupiah(profitSetelahPajak)}</span>
              </div>

              {/* Laba Bersih */}
              <div className="flex items-center justify-between py-4 bg-gradient-to-r from-green-600 to-emerald-600 rounded-2xl px-5 mt-2">
                <span className="font-black text-white text-base">🏦 LABA BERSIH PERUSAHAAN</span>
                <span className="font-black text-white text-xl">{formatRupiah(labaBersihPerusahaan)}</span>
              </div>

              {/* Distribusi Laba */}
              <div className="bg-gray-50 rounded-xl p-4 mt-3 space-y-2">
                <p className="text-xs font-bold text-gray-600">Distribusi Laba (dividen = distribusi ekuitas, bukan beban):</p>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">Dividen Dibayar (YTD)</span>
                  <span className="font-semibold">({formatRupiah(dividenDibayarYtd)})</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">Ditambah ke Laba Ditahan</span>
                  <span className="font-semibold text-emerald-700">{formatRupiah(labaBersihPerusahaan - dividenDibayarYtd)}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* NERACA */}
        {activeTab === 'neraca' && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="bg-gradient-to-r from-[#1E3A5F] to-[#2d5b8e] text-white p-6 text-center">
              <p className="text-xs opacity-70 mb-1">LAPORAN NERACA (BALANCE SHEET)</p>
              <h2 className="text-xl font-black">{businessName}</h2>
              <p className="text-blue-200 text-sm mt-1">Per {new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}{isDb ? ' · saldo buku besar' : ''}</p>
            </div>
            <div className="p-6 grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Aset */}
              <div>
                <h3 className="font-black text-lg text-gray-800 mb-4" style={{ color: '#B8860B' }}>💰 ASET (Apa yang Kita Punya)</h3>
                <div className="space-y-2">
                  <div className="flex justify-between font-semibold text-sm text-gray-700"><span>Aset Lancar:</span></div>
                  <div className="flex justify-between text-sm pl-3"><span className="text-gray-500">Kas & Bank</span><span>{formatRupiah(totalKasBisnis + totalKasProject)}</span></div>
                  <div className="flex justify-between text-sm pl-3"><span className="text-gray-500">Piutang Usaha</span><span>{formatRupiah(totalPiutang)}</span></div>
                  <div className="flex justify-between text-sm pl-3"><span className="text-gray-500">Stok Bahan</span><span>{formatRupiah(totalStok)}</span></div>
                  <div className="flex justify-between text-sm pl-3"><span className="text-gray-500">Pra Bayar</span><span>{formatRupiah(totalPraBayar)}</span></div>
                  <div className="flex justify-between font-semibold text-sm text-gray-700 mt-2"><span>Aset Tetap:</span></div>
                  <div className="flex justify-between text-sm pl-3"><span className="text-gray-500">Properti & Peralatan</span><span>{formatRupiah(totalProperti)}</span></div>
                  <div className="flex justify-between font-black text-base mt-3 pt-3 border-t-2 border-yellow-400">
                    <span style={{ color: '#B8860B' }}>TOTAL ASET</span>
                    <span style={{ color: '#B8860B' }}>{formatRupiah(totalAset)}</span>
                  </div>
                </div>
              </div>
              {/* Kewajiban & Modal */}
              <div>
                <h3 className="font-black text-lg text-gray-800 mb-4" style={{ color: '#D2691E' }}>⚠️ KEWAJIBAN & MODAL</h3>
                <div className="space-y-2">
                  <div className="flex justify-between font-semibold text-sm text-gray-700"><span>Kewajiban:</span></div>
                  <div className="flex justify-between text-sm pl-3"><span className="text-gray-500">Hutang Dagang</span><span>{formatRupiah(totalHutangDagang)}</span></div>
                  <div className="flex justify-between text-sm pl-3"><span className="text-gray-500">Hutang Pajak</span><span>{formatRupiah(totalHutangPajak)}</span></div>
                  <div className="flex justify-between text-sm pl-3"><span className="text-gray-500">Hutang Lainnya</span><span>{formatRupiah(totalHutangLainnya)}</span></div>
                  <div className="flex justify-between font-semibold text-sm text-gray-700 mt-2"><span>Modal:</span></div>
                  <div className="flex justify-between text-sm pl-3"><span className="text-gray-500">Modal Investor</span><span>{formatRupiah(totalModalInvestor)}</span></div>
                  <div className="flex justify-between text-sm pl-3"><span className="text-gray-500">Laba Ditahan</span><span>{formatRupiah(totalLabaDitahan)}</span></div>
                  <div className="flex justify-between text-sm pl-3"><span className="text-gray-500">Laba Berjalan (setelah dividen)</span><span>{formatRupiah(labaEstimasi)}</span></div>
                  <div className="flex justify-between font-black text-base mt-3 pt-3 border-t-2 border-green-500">
                    <span className="text-green-700">TOTAL KEWAJIBAN + MODAL</span>
                    <span className="text-green-700">{formatRupiah(totalKewajiban + totalModal)}</span>
                  </div>
                </div>
                <div className={`mt-4 p-3 rounded-xl text-sm font-bold text-center ${Math.abs(totalAset - (totalKewajiban + totalModal)) < 1000 ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                  {Math.abs(totalAset - (totalKewajiban + totalModal)) < 1000 ? '✅ Neraca BALANCE!' : `⚠️ Selisih: ${formatRupiahShort(Math.abs(totalAset - (totalKewajiban + totalModal)))}`}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ARUS KAS */}
        {activeTab === 'arus_kas' && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="bg-gradient-to-r from-[#1E3A5F] to-[#2d5b8e] text-white p-6 text-center">
              <p className="text-xs opacity-70 mb-1">LAPORAN ARUS KAS (CASH FLOW)</p>
              <h2 className="text-xl font-black">{businessName}</h2>
              <p className="text-blue-200 text-sm mt-1">Periode: {periodeLabel}</p>
            </div>
            <div className="p-6 space-y-4">
              {point && (
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-xl bg-green-50 p-3"><p className="text-[11px] text-green-700 font-bold">Kas Masuk</p><p className="font-black text-green-800">{formatRupiah(point.kasMasuk)}</p></div>
                  <div className="rounded-xl bg-red-50 p-3"><p className="text-[11px] text-red-700 font-bold">Kas Keluar</p><p className="font-black text-red-800">{formatRupiah(point.kasKeluar)}</p></div>
                  <div className="rounded-xl bg-blue-50 p-3"><p className="text-[11px] text-blue-700 font-bold">Arus Kas Bersih</p><p className="font-black text-blue-800">{formatRupiah(point.kasMasuk - point.kasKeluar)}</p></div>
                </div>
              )}
              {kasAkun.filter(k => k.is_active).map(kas => {
                const isProject = kas.jenis === 'project';
                return (
                  <div key={kas.id} className={`rounded-xl border-2 p-4 ${isProject ? 'border-blue-100 bg-blue-50/20' : 'border-gray-100'}`}>
                    <div className="flex items-center justify-between mb-2">
                      <p className="font-bold text-gray-800">{isProject ? '📁' : '🏦'} {kas.nama_akun}</p>
                      <p className="text-lg font-black text-gray-900">{formatRupiah(kas.saldo)}</p>
                    </div>
                    <div className="text-xs text-gray-400">{kas.jenis === 'bisnis' ? 'Kas Bisnis Umum' : 'Kas Project'}</div>
                  </div>
                );
              })}
              <div className="bg-gradient-to-r from-green-600 to-emerald-600 rounded-2xl p-4 text-white">
                <div className="flex justify-between items-center">
                  <span className="font-bold">💰 TOTAL SALDO KAS</span>
                  <span className="font-black text-xl">{formatRupiah(totalKasBisnis + totalKasProject)}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* PER PROJECT */}
        {activeTab === 'per_project' && (
          <div className="space-y-4">
            {project.map(p => {
              const pendapatan = pendapatanDiakui(p);
              const labaBersih = pendapatan - p.hpp_realisasi;
              const margin = pendapatan > 0 ? (labaBersih / pendapatan) * 100 : 0;
              const progress = p.hpp_estimasi > 0 ? (p.hpp_realisasi / p.hpp_estimasi) * 100 : 0;
              const projDividen = dividen.filter(d => d.project_id === p.id);
              const totalDivProjek = projDividen.reduce((s, d) => s + d.jumlah_estimasi, 0);

              return (
                <div key={p.id} className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                  <div className={`p-4 ${p.status === 'selesai' ? 'bg-green-50' : p.status === 'hold' ? 'bg-yellow-50' : 'bg-blue-50'}`}>
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="font-black text-gray-800">{p.nama}</h3>
                        <p className="text-sm text-gray-500">Klien: {p.klien}</p>
                      </div>
                      <span className={`text-xs px-3 py-1 rounded-full font-bold ${p.status === 'selesai' ? 'bg-green-100 text-green-700' : p.status === 'hold' ? 'bg-yellow-100 text-yellow-700' : 'bg-blue-100 text-blue-700'}`}>
                        {p.status === 'berjalan' ? '🔵 Berjalan' : p.status === 'selesai' ? '✅ Selesai' : '⏸️ Hold'}
                      </span>
                    </div>
                  </div>
                  <div className="p-5">
                    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
                      <div className="text-center"><p className="text-xs text-gray-500">Nilai Kontrak</p><p className="font-black text-gray-900">{formatRupiahShort(p.nilai_kontrak)}</p></div>
                      <div className="text-center"><p className="text-xs text-gray-500">Pendapatan Diakui</p><p className="font-black text-gray-900">{formatRupiahShort(pendapatan)}</p></div>
                      <div className="text-center"><p className="text-xs text-gray-500">HPP Realisasi</p><p className="font-black text-red-600">{formatRupiahShort(p.hpp_realisasi)}</p></div>
                      <div className="text-center"><p className="text-xs text-gray-500">Laba Diakui</p><p className={`font-black ${labaBersih >= 0 ? 'text-green-600' : 'text-red-600'}`}>{formatRupiahShort(labaBersih)}</p></div>
                      <div className="text-center"><p className="text-xs text-gray-500">Margin</p><p className={`font-black ${margin >= 20 ? 'text-green-600' : margin >= 10 ? 'text-yellow-600' : 'text-red-600'}`}>{margin.toFixed(1)}%</p></div>
                    </div>
                    <div className="mb-3">
                      <div className="flex justify-between text-xs mb-1"><span className="text-gray-400">Progres Proyek (HPP realisasi ÷ estimasi)</span><span>{progress.toFixed(0)}%</span></div>
                      <div className="h-2 bg-gray-100 rounded-full overflow-hidden"><div className={`h-full ${progress > 80 ? 'bg-red-500' : 'bg-blue-500'} rounded-full`} style={{ width: `${Math.min(100, progress)}%` }} /></div>
                    </div>
                    {projDividen.length > 0 && (
                      <div className="bg-yellow-50 rounded-xl p-3">
                        <p className="text-xs font-bold text-yellow-700 mb-1">💼 Hak Dividen Investor: {formatRupiah(totalDivProjek)}</p>
                        {projDividen.map(d => {
                          const inv = investor.find(i => i.id === d.investor_id);
                          return <p key={d.id} className="text-xs text-gray-600">{inv?.nama_investor}: {formatRupiah(d.jumlah_estimasi)} {d.status === 'dibayar' ? '✅' : '⏳'}</p>;
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* BUDGET EVALUATION */}
        {activeTab === 'budget_eval' && (() => {
          const totalAnggaran = posBulanIni.reduce((s, p) => s + p.anggaran, 0);
          const totalRealisasi = posBulanIni.reduce((s, p) => s + p.realisasi, 0);

          return (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden p-6">
              <h3 className="text-xl font-black text-slate-900 mb-2 uppercase">Evaluasi Budgeting Operasional</h3>
              <p className="text-sm text-slate-500 mb-6">Analisis varians antara anggaran dan realisasi pengeluaran bulanan.</p>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-100">
                    <tr>
                      <th className="px-4 py-3 text-left font-black text-slate-400 text-[10px] uppercase">Pos Biaya</th>
                      <th className="px-4 py-3 text-right font-black text-slate-400 text-[10px] uppercase">Anggaran</th>
                      <th className="px-4 py-3 text-right font-black text-slate-400 text-[10px] uppercase">Realisasi</th>
                      <th className="px-4 py-3 text-right font-black text-slate-400 text-[10px] uppercase">Selisih</th>
                      <th className="px-4 py-3 text-center font-black text-slate-400 text-[10px] uppercase">Efisiensi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {posBulanIni.map(p => {
                      const diff = p.anggaran - p.realisasi;
                      const efficient = p.anggaran > 0 ? (diff / p.anggaran) * 100 : 0;
                      return (
                        <tr key={p.id}>
                          <td className="px-4 py-4 font-bold text-slate-700">{p.icon} {p.nama}</td>
                          <td className="px-4 py-4 text-right font-medium">{formatRupiah(p.anggaran)}</td>
                          <td className="px-4 py-4 text-right font-medium">{formatRupiah(p.realisasi)}</td>
                          <td className={`px-4 py-4 text-right font-bold ${diff >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                            {diff >= 0 ? '+' : ''}{formatRupiah(diff)}
                          </td>
                          <td className="px-4 py-4 text-center">
                            <span className={`px-2 py-1 rounded-lg text-[10px] font-black ${efficient >= 0 ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
                              {efficient >= 0 ? 'EFISIEN' : 'OVER'} {Math.abs(efficient).toFixed(1)}%
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-slate-900 rounded-2xl p-4 md:p-5 text-white">
                <h4 className="text-lg font-black mb-4 uppercase text-emerald-400">Rekomendasi Perbaikan</h4>
                <div className="space-y-4">
                  {posBulanIni.map(p => {
                    const diff = p.anggaran - p.realisasi;
                    if (diff < -500000) {
                      return (
                        <div key={p.id} className="p-4 bg-white/5 border border-white/10 rounded-2xl">
                          <p className="text-xs font-black text-red-400 uppercase mb-1">Over Budget: {p.nama}</p>
                          <p className="text-xs text-slate-300">Realisasi melebihi anggaran Rp {Math.abs(diff).toLocaleString()}. Disarankan audit pengeluaran atau naikkan plafon budget bulan depan.</p>
                        </div>
                      );
                    }
                    if (diff > 1000000) {
                      return (
                        <div key={p.id} className="p-4 bg-white/5 border border-white/10 rounded-2xl">
                          <p className="text-xs font-black text-emerald-400 uppercase mb-1">Efisien Tinggi: {p.nama}</p>
                          <p className="text-xs text-slate-300">Penghematan Rp {diff.toLocaleString()}. Alokasikan sisa dana ke pos investasi atau laba ditahan.</p>
                        </div>
                      );
                    }
                    return null;
                  })}
                  {posBulanIni.every(p => Math.abs(p.anggaran - p.realisasi) < 500000) && (
                    <p className="text-sm text-slate-400 italic">Budgeting bulan ini sangat presisi. Tidak ada anomali signifikan.</p>
                  )}
                </div>
              </div>

              <div className="bg-white rounded-2xl p-4 md:p-5 border border-slate-100">
                <h4 className="text-lg font-black mb-4 uppercase text-slate-800">Analisis Strategis</h4>
                <div className="space-y-4">
                  <div className="flex gap-4 p-4 bg-blue-50 rounded-2xl border border-blue-100">
                    <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 font-black">?</div>
                    <div>
                      <p className="text-xs font-black text-blue-900 uppercase">Realisasi Anggaran</p>
                      {totalAnggaran > 0 ? (
                        <p className="text-xs text-blue-700">Realisasi bulan ini {((totalRealisasi / totalAnggaran) * 100).toFixed(1)}% dari anggaran operasional.</p>
                      ) : (
                        <p className="text-xs text-blue-700">Belum ada anggaran bulan ini untuk dibandingkan dengan realisasi.</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          );
        })()}

        {/* INVESTOR REPORT */}
        {activeTab === 'investor_report' && (
          <div className="space-y-4">
            {investor.map(inv => {
              const invDividen = dividen.filter(d => d.investor_id === inv.id);
              const totalEst = invDividen.reduce((s, d) => s + d.jumlah_estimasi, 0);
              const totalReal = invDividen.filter(d => d.status === 'dibayar').reduce((s, d) => s + d.jumlah_realisasi, 0);
              const totalMenunggu = invDividen.filter(d => d.status === 'menunggu').reduce((s, d) => s + d.jumlah_estimasi, 0);
              const roi = inv.jumlah_investasi > 0 ? (totalReal / inv.jumlah_investasi) * 100 : 0;

              return (
                <div key={inv.id} className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                  <div className="bg-gradient-to-r from-[#1E3A5F] to-[#2d5b8e] text-white p-5">
                    <h3 className="font-black text-lg">Laporan Investasi — {inv.nama_investor}</h3>
                    <p className="text-blue-200 text-sm">{inv.jenis_investasi === 'bagi_hasil' ? `Bagi Hasil ${inv.persentase_bagi_hasil}%` : inv.jenis_investasi === 'return_tetap' ? `Return Tetap Rp ${(inv.return_tetap || 0).toLocaleString()}/bln` : `${inv.persentase_bagi_hasil}% dari laba`}</p>
                  </div>
                  <div className="p-5 grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="bg-blue-50 rounded-xl p-3 text-center"><p className="text-xs text-blue-600">Total Investasi</p><p className="font-black text-blue-800">{formatRupiahShort(inv.jumlah_investasi)}</p></div>
                    <div className="bg-green-50 rounded-xl p-3 text-center"><p className="text-xs text-green-600">Total Dividen</p><p className="font-black text-green-800">{formatRupiahShort(totalReal)}</p></div>
                    <div className="bg-yellow-50 rounded-xl p-3 text-center"><p className="text-xs text-yellow-600">Menunggu</p><p className="font-black text-yellow-800">{formatRupiahShort(totalMenunggu)}</p></div>
                    <div className="bg-purple-50 rounded-xl p-3 text-center"><p className="text-xs text-purple-600">ROI</p><p className="font-black text-purple-800">{roi.toFixed(1)}%</p></div>
                  </div>
                  <div className="px-5 pb-5">
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-3 py-2 text-left text-xs font-bold text-gray-600">Project / Periode</th>
                          <th className="px-3 py-2 text-right text-xs font-bold text-gray-600">Est. Dividen</th>
                          <th className="px-3 py-2 text-right text-xs font-bold text-gray-600">Realisasi</th>
                          <th className="px-3 py-2 text-center text-xs font-bold text-gray-600">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {invDividen.map(d => {
                          const proj = project.find(p => p.id === d.project_id);
                          return (
                            <tr key={d.id}>
                              <td className="px-3 py-2 text-gray-800 font-medium">{proj?.nama || d.periode || 'Return Tetap'}</td>
                              <td className="px-3 py-2 text-right text-gray-600">{formatRupiah(d.jumlah_estimasi)}</td>
                              <td className="px-3 py-2 text-right font-semibold text-green-600">{formatRupiah(d.jumlah_realisasi)}</td>
                              <td className="px-3 py-2 text-center"><span className={`text-xs px-2 py-1 rounded-full font-semibold ${d.status === 'dibayar' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>{d.status === 'dibayar' ? '✅ Dibayar' : '⏳ Menunggu'}</span></td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="bg-gray-100 font-bold">
                          <td className="px-3 py-2">TOTAL</td>
                          <td className="px-3 py-2 text-right">{formatRupiah(totalEst)}</td>
                          <td className="px-3 py-2 text-right text-green-600">{formatRupiah(totalReal)}</td>
                          <td></td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default Laporan;
