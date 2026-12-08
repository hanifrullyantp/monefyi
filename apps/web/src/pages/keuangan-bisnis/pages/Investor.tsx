import React, { useState } from 'react';
import { Plus, TrendingUp } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatRupiah, formatRupiahShort, formatTanggal } from '../utils/format';
import Modal from '../components/ui/Modal';
import Badge from '../components/ui/Badge';
import type { Investor as InvestorType } from '../types';

const Investor: React.FC = () => {
  const { investor, addInvestor, dividen, bayarDividen, project, totalModalInvestor } = useApp();
  const [showAdd, setShowAdd] = useState(false);
  const [selectedInvestor, setSelectedInvestor] = useState<InvestorType | null>(null);
  const [form, setForm] = useState({
    nama_investor: '', jenis_investasi: 'bagi_hasil' as InvestorType['jenis_investasi'],
    jumlah_investasi: '', persentase_bagi_hasil: '', return_tetap: '',
    tanggal_masuk: new Date().toISOString().slice(0, 10), catatan: ''
  });

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    addInvestor({
      nama_investor: form.nama_investor,
      jenis_investasi: form.jenis_investasi,
      jumlah_investasi: Number(form.jumlah_investasi),
      persentase_bagi_hasil: Number(form.persentase_bagi_hasil) || 0,
      return_tetap: Number(form.return_tetap) || 0,
      tanggal_masuk: form.tanggal_masuk,
      status_aktif: true,
      catatan: form.catatan
    });
    setShowAdd(false);
  };

  const getInvestorDividen = (invId: string) => dividen.filter(d => d.investor_id === invId);
  const getInvestorProjects = (inv: InvestorType) => project.filter(p => p.investor_ids.includes(inv.id));

  const jenisLabel = (j: InvestorType['jenis_investasi']) => {
    const map = { bagi_hasil: 'Bagi Hasil per Project', per_tahun: 'Dividen Tahunan', per_project: 'Return per Project', return_tetap: 'Return Tetap' };
    return map[j];
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg md:text-xl font-black text-gray-900">💼 Manajemen Investor</h1>
          <p className="text-gray-500 text-sm">Kelola investasi dan distribusi dividen</p>
        </div>
        <button onClick={() => setShowAdd(true)} className="flex items-center gap-2 px-4 py-2.5 bg-[#1E3A5F] text-white rounded-xl text-sm font-semibold">
          <Plus size={16} /> Tambah Investor
        </button>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-gradient-to-br from-blue-500 to-blue-700 rounded-2xl p-4 text-white">
          <p className="text-xs opacity-80">Total Modal Investor</p>
          <p className="text-xl font-black">{formatRupiahShort(totalModalInvestor)}</p>
        </div>
        <div className="bg-white border border-gray-100 rounded-2xl p-4">
          <p className="text-xs text-gray-500">Investor Aktif</p>
          <p className="text-xl font-bold text-gray-900">{investor.filter(i => i.status_aktif).length}</p>
        </div>
        <div className="bg-white border border-gray-100 rounded-2xl p-4">
          <p className="text-xs text-gray-500">Dividen Menunggu</p>
          <p className="text-xl font-bold text-yellow-600">{dividen.filter(d => d.status === 'menunggu').length}</p>
        </div>
        <div className="bg-white border border-gray-100 rounded-2xl p-4">
          <p className="text-xs text-gray-500">Total Dividen Dibayar</p>
          <p className="text-xl font-bold text-green-600">{formatRupiahShort(dividen.filter(d => d.status === 'dibayar').reduce((s, d) => s + d.jumlah_realisasi, 0))}</p>
        </div>
      </div>

      {/* Investor Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {investor.length === 0 && (
          <div className="col-span-full bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-400">
            Belum ada investor terdaftar pada organisasi ini. Klik <strong>+ Tambah Investor</strong> untuk mencatat modal &amp; skema bagi hasil.
          </div>
        )}
        {investor.map(inv => {
          const invDividen = getInvestorDividen(inv.id);
          const invProjects = getInvestorProjects(inv);
          const totalEstimasi = invDividen.reduce((s, d) => s + d.jumlah_estimasi, 0);
          const totalDibayar = invDividen.filter(d => d.status === 'dibayar').reduce((s, d) => s + d.jumlah_realisasi, 0);
          const totalMenunggu = invDividen.filter(d => d.status === 'menunggu').reduce((s, d) => s + d.jumlah_estimasi, 0);

          return (
            <div key={inv.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 bg-gradient-to-br from-blue-500 to-blue-700 rounded-2xl flex items-center justify-center text-white font-black text-lg">
                    {inv.nama_investor.charAt(0)}
                  </div>
                  <div>
                    <p className="font-bold text-gray-800">{inv.nama_investor}</p>
                    <p className="text-xs text-gray-400">{jenisLabel(inv.jenis_investasi)}</p>
                  </div>
                </div>
                <Badge variant={inv.status_aktif ? 'success' : 'neutral'}>
                  {inv.status_aktif ? '🟢 Aktif' : '⚫ Tidak Aktif'}
                </Badge>
              </div>

              <div className="grid grid-cols-2 gap-3 mb-4">
                <div className="bg-blue-50 rounded-xl p-3">
                  <p className="text-xs text-blue-600 font-medium">💰 Total Investasi</p>
                  <p className="text-sm font-black text-blue-800">{formatRupiah(inv.jumlah_investasi)}</p>
                </div>
                <div className="bg-gray-50 rounded-xl p-3">
                  <p className="text-xs text-gray-600 font-medium">
                    {inv.jenis_investasi === 'return_tetap' ? '🔄 Return/Bulan' : '📊 Bagi Hasil'}
                  </p>
                  <p className="text-sm font-black text-gray-800">
                    {inv.jenis_investasi === 'return_tetap'
                      ? formatRupiah(inv.return_tetap || 0)
                      : `${inv.persentase_bagi_hasil}% dari laba`}
                  </p>
                </div>
              </div>

              {/* Project yang diikuti */}
              {invProjects.length > 0 && (
                <div className="mb-4">
                  <p className="text-xs font-bold text-gray-600 mb-2">📁 Project yang Diikuti:</p>
                  <div className="space-y-1.5">
                    {invProjects.map(p => {
                      const labaBersih = p.nilai_kontrak - p.hpp_realisasi;
                      const estimasiDividen = (labaBersih * inv.persentase_bagi_hasil) / 100;
                      const projDiv = invDividen.find(d => d.project_id === p.id);
                      return (
                        <div key={p.id} className="flex items-center justify-between bg-gray-50 rounded-lg px-3 py-2">
                          <div>
                            <p className="text-xs font-semibold text-gray-700">{p.nama}</p>
                            <p className="text-xs text-gray-400">Est. dividen: {formatRupiahShort(estimasiDividen)}</p>
                          </div>
                          <Badge variant={projDiv?.status === 'dibayar' ? 'success' : 'warning'}>
                            {projDiv?.status === 'dibayar' ? '✅ Dibayar' : '⏳ Menunggu'}
                          </Badge>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Dividen Summary */}
              <div className="border-t border-gray-100 pt-4 mb-4">
                <div className="flex justify-between text-xs mb-1"><span className="text-gray-500">Estimasi Total Dividen</span><span className="font-semibold">{formatRupiah(totalEstimasi)}</span></div>
                <div className="flex justify-between text-xs mb-1"><span className="text-green-600">✅ Sudah Dibayar</span><span className="font-semibold text-green-600">{formatRupiah(totalDibayar)}</span></div>
                <div className="flex justify-between text-xs"><span className="text-yellow-600">⏳ Menunggu</span><span className="font-semibold text-yellow-600">{formatRupiah(totalMenunggu)}</span></div>
              </div>

              <div className="flex gap-2">
                <button onClick={() => setSelectedInvestor(inv)} className="flex-1 py-2 border border-gray-200 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-50">
                  Lihat Detail
                </button>
                {invDividen.filter(d => d.status === 'menunggu').length > 0 && (
                  <button onClick={() => {
                    const firstPending = invDividen.find(d => d.status === 'menunggu');
                    if (firstPending) bayarDividen(firstPending.id);
                  }} className="flex-1 py-2 bg-green-600 text-white rounded-xl text-xs font-semibold hover:bg-green-700">
                    💰 Bayar Dividen
                  </button>
                )}
              </div>

              <p className="text-xs text-gray-400 mt-3">Bergabung: {formatTanggal(inv.tanggal_masuk)}</p>
            </div>
          );
        })}
      </div>

      {/* Detail Modal */}
      <Modal isOpen={!!selectedInvestor} onClose={() => setSelectedInvestor(null)} title={`👤 Detail — ${selectedInvestor?.nama_investor}`} size="lg">
        {selectedInvestor && (() => {
          const invDividen = getInvestorDividen(selectedInvestor.id);
          const invProjects = getInvestorProjects(selectedInvestor);
          const totalEst = invDividen.reduce((s, d) => s + d.jumlah_estimasi, 0);
          const totalReal = invDividen.filter(d => d.status === 'dibayar').reduce((s, d) => s + d.jumlah_realisasi, 0);

          return (
            <div className="space-y-5">
              {/* Info Investasi */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-blue-50 rounded-xl p-4">
                  <p className="text-xs text-blue-600 font-medium">Total Investasi</p>
                  <p className="text-lg font-black text-blue-800">{formatRupiah(selectedInvestor.jumlah_investasi)}</p>
                </div>
                <div className="bg-gray-50 rounded-xl p-4">
                  <p className="text-xs text-gray-600 font-medium">Jenis Investasi</p>
                  <p className="text-sm font-bold text-gray-800">{jenisLabel(selectedInvestor.jenis_investasi)}</p>
                  <p className="text-xs text-gray-500">{selectedInvestor.jenis_investasi === 'return_tetap' ? formatRupiah(selectedInvestor.return_tetap || 0) + '/bln' : `${selectedInvestor.persentase_bagi_hasil}% dari laba`}</p>
                </div>
              </div>

              {/* Project */}
              <div>
                <h3 className="font-bold text-gray-800 mb-3">📁 Project & Estimasi Dividen</h3>
                <div className="space-y-2">
                  {invProjects.map(p => {
                    const labaBersih = p.nilai_kontrak - p.hpp_realisasi;
                    const estimasiDividen = (labaBersih * selectedInvestor.persentase_bagi_hasil) / 100;
                    const projDiv = invDividen.find(d => d.project_id === p.id);
                    return (
                      <div key={p.id} className="bg-gray-50 rounded-xl p-4">
                        <div className="flex justify-between items-start">
                          <div>
                            <p className="font-semibold text-gray-800">{p.nama}</p>
                            <p className="text-xs text-gray-400">Klien: {p.klien}</p>
                          </div>
                          <Badge variant={projDiv?.status === 'dibayar' ? 'success' : p.status === 'selesai' ? 'warning' : 'info'}>
                            {p.status === 'selesai' && projDiv?.status !== 'dibayar' ? '💳 Perlu Dibayar' : projDiv?.status === 'dibayar' ? '✅ Dibayar' : '🔄 Berjalan'}
                          </Badge>
                        </div>
                        <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                          <div><p className="text-gray-400">Nilai Kontrak</p><p className="font-semibold">{formatRupiahShort(p.nilai_kontrak)}</p></div>
                          <div><p className="text-gray-400">Est. Laba</p><p className="font-semibold">{formatRupiahShort(labaBersih)}</p></div>
                          <div><p className="text-gray-400">Hak Dividen ({selectedInvestor.persentase_bagi_hasil}%)</p><p className="font-semibold text-green-600">{formatRupiahShort(estimasiDividen)}</p></div>
                        </div>
                        {projDiv?.status === 'menunggu' && p.status === 'selesai' && (
                          <button onClick={() => { bayarDividen(projDiv.id); setSelectedInvestor(null); }}
                            className="mt-3 w-full py-2 bg-green-600 text-white rounded-lg text-xs font-semibold">
                            💰 Bayar Dividen {formatRupiah(estimasiDividen)}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Summary */}
              <div className="bg-gradient-to-br from-green-50 to-emerald-50 rounded-2xl p-4 border border-green-100">
                <h3 className="font-bold text-gray-800 mb-3 flex items-center gap-2"><TrendingUp size={16} className="text-green-600" /> Ringkasan Return</h3>
                <div className="space-y-2">
                  <div className="flex justify-between text-sm"><span className="text-gray-600">Estimasi Total Dividen</span><span className="font-bold">{formatRupiah(totalEst)}</span></div>
                  <div className="flex justify-between text-sm"><span className="text-green-600">✅ Sudah Diterima</span><span className="font-bold text-green-600">{formatRupiah(totalReal)}</span></div>
                  <div className="flex justify-between text-sm border-t border-green-200 pt-2"><span className="font-bold text-gray-700">💰 ROI Efektif</span><span className="font-black text-green-700">{selectedInvestor.jumlah_investasi > 0 ? ((totalReal / selectedInvestor.jumlah_investasi) * 100).toFixed(1) : 0}%</span></div>
                </div>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Add Investor Modal */}
      <Modal isOpen={showAdd} onClose={() => setShowAdd(false)} title="➕ Tambah Investor Baru" size="md">
        <form onSubmit={handleAdd} className="space-y-4">
          <div><label className="block text-sm font-semibold text-gray-700 mb-1">Nama Investor</label><input required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.nama_investor} onChange={e => setForm(f => ({ ...f, nama_investor: e.target.value }))} /></div>
          <div><label className="block text-sm font-semibold text-gray-700 mb-1">Jenis Investasi</label>
            <div className="grid grid-cols-2 gap-2">
              {([['bagi_hasil', 'Bagi Hasil per Project'], ['per_tahun', 'Dividen Tahunan'], ['return_tetap', 'Return Tetap/Bulan'], ['per_project', 'Return per Project']] as const).map(([val, label]) => (
                <button key={val} type="button" onClick={() => setForm(f => ({ ...f, jenis_investasi: val }))}
                  className={`py-2 rounded-xl border-2 text-xs font-semibold transition-all ${form.jenis_investasi === val ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-gray-200 text-gray-500'}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-sm font-semibold text-gray-700 mb-1">Jumlah Investasi (Rp)</label><input type="number" required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.jumlah_investasi} onChange={e => setForm(f => ({ ...f, jumlah_investasi: e.target.value }))} /></div>
            {form.jenis_investasi === 'return_tetap'
              ? <div><label className="block text-sm font-semibold text-gray-700 mb-1">Return/Bulan (Rp)</label><input type="number" className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.return_tetap} onChange={e => setForm(f => ({ ...f, return_tetap: e.target.value }))} /></div>
              : <div><label className="block text-sm font-semibold text-gray-700 mb-1">Persentase Bagi Hasil (%)</label><input type="number" className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" placeholder="30" value={form.persentase_bagi_hasil} onChange={e => setForm(f => ({ ...f, persentase_bagi_hasil: e.target.value }))} /></div>
            }
          </div>
          <div><label className="block text-sm font-semibold text-gray-700 mb-1">Tanggal Bergabung</label><input type="date" className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.tanggal_masuk} onChange={e => setForm(f => ({ ...f, tanggal_masuk: e.target.value }))} /></div>
          <div><label className="block text-sm font-semibold text-gray-700 mb-1">Catatan</label><textarea className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm h-20 resize-none" value={form.catatan} onChange={e => setForm(f => ({ ...f, catatan: e.target.value }))} /></div>
          <div className="flex gap-3"><button type="button" onClick={() => setShowAdd(false)} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-600">Batal</button><button type="submit" className="flex-1 py-2.5 bg-[#1E3A5F] text-white rounded-xl text-sm font-semibold">Simpan</button></div>
        </form>
      </Modal>
    </div>
  );
};

export default Investor;
