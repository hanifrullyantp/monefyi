import React, { useEffect, useState } from 'react';
import { Plus, AlertTriangle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatRupiah, formatRupiahShort, formatTanggal, hitungNilaiSisaPraBayar, hitungPersentasePraBayar } from '../utils/format';
import Modal from '../components/ui/Modal';
import Badge from '../components/ui/Badge';

// ─────────────────────────────────────────────────────────
// STOK
// ─────────────────────────────────────────────────────────
const StokTab: React.FC = () => {
  const { stok, addStok, pakaiStok, totalStok, addToast, busy } = useApp();
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ nama_bahan: '', satuan: '', jumlah: '', harga_satuan: '', stok_minimum: '', catatan: '' });
  const [pakaiModal, setPakaiModal] = useState<string | null>(null);
  const [jumlahPakai, setJumlahPakai] = useState('');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await addStok({ nama_bahan: form.nama_bahan, satuan: form.satuan, jumlah: Number(form.jumlah), harga_satuan: Number(form.harga_satuan), total_nilai: Number(form.jumlah) * Number(form.harga_satuan), tanggal_update: new Date().toISOString().slice(0, 10), stok_minimum: Number(form.stok_minimum) || 0, catatan: form.catatan });
    if (!ok) return;
    setForm({ nama_bahan: '', satuan: '', jumlah: '', harga_satuan: '', stok_minimum: '', catatan: '' });
    setShowAdd(false);
  };

  const handlePakai = async (id: string) => {
    const s = stok.find(x => x.id === id);
    if (!s || busy) return;
    const qty = Number(jumlahPakai);
    if (qty <= 0 || qty > s.jumlah) { addToast('error', 'Jumlah tidak valid'); return; }
    const ok = await pakaiStok(id, qty, `Pemakaian ${qty} ${s.satuan} ${s.nama_bahan}`);
    if (!ok) return;
    setPakaiModal(null);
    setJumlahPakai('');
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="bg-gradient-to-r from-amber-500 to-amber-600 rounded-2xl px-5 py-3 text-white">
          <p className="text-xs opacity-80">Total Nilai Stok</p>
          <p className="text-xl font-black">{formatRupiah(totalStok)}</p>
        </div>
        <button onClick={() => setShowAdd(true)} className="flex items-center gap-2 px-4 py-2.5 bg-[#1E3A5F] text-white rounded-xl text-sm font-semibold hover:bg-[#16304f]">
          <Plus size={16} /> Tambah Bahan
        </button>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-bold text-gray-600">Nama Bahan</th>
                <th className="px-4 py-3 text-center text-xs font-bold text-gray-600">Satuan</th>
                <th className="px-4 py-3 text-right text-xs font-bold text-gray-600">Qty</th>
                <th className="px-4 py-3 text-right text-xs font-bold text-gray-600">Harga/Satuan</th>
                <th className="px-4 py-3 text-right text-xs font-bold text-gray-600">Total Nilai</th>
                <th className="px-4 py-3 text-center text-xs font-bold text-gray-600">Status</th>
                <th className="px-4 py-3 text-center text-xs font-bold text-gray-600">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {stok.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-400">
                    Belum ada stok bahan tercatat. Klik <strong>+ Tambah Bahan</strong> untuk mencatat persediaan baru.
                  </td>
                </tr>
              )}
              {stok.map(s => {
                const lowStock = s.jumlah <= s.stok_minimum;
                return (
                  <tr key={s.id} className={`hover:bg-gray-50 transition-colors ${lowStock ? 'bg-red-50/30' : ''}`}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {lowStock && <AlertTriangle size={14} className="text-red-500 flex-shrink-0" />}
                        <div>
                          <p className="font-semibold text-gray-800">{s.nama_bahan}</p>
                          <p className="text-xs text-gray-400">{formatTanggal(s.tanggal_update)}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center text-gray-600">{s.satuan}</td>
                    <td className="px-4 py-3 text-right">
                      <span className={`font-bold ${lowStock ? 'text-red-600' : 'text-gray-800'}`}>{s.jumlah}</span>
                      {lowStock && <p className="text-xs text-red-400">Min: {s.stok_minimum}</p>}
                    </td>
                    <td className="px-4 py-3 text-right text-gray-600">{formatRupiah(s.harga_satuan)}</td>
                    <td className="px-4 py-3 text-right font-semibold text-gray-800">{formatRupiah(s.total_nilai)}</td>
                    <td className="px-4 py-3 text-center">
                      <Badge variant={lowStock ? 'danger' : 'success'}>{lowStock ? 'Stok Rendah' : 'Aman'}</Badge>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button onClick={() => { setPakaiModal(s.id); setJumlahPakai(''); }}
                        className="px-3 py-1.5 bg-orange-100 text-orange-700 rounded-lg text-xs font-semibold hover:bg-orange-200">
                        Pakai
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Modal */}
      <Modal isOpen={showAdd} onClose={() => setShowAdd(false)} title="➕ Tambah Stok Bahan">
        <form onSubmit={handleAdd} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Nama Bahan</label>
              <input required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.nama_bahan} onChange={e => setForm(f => ({ ...f, nama_bahan: e.target.value }))} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Satuan</label>
              <input required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" placeholder="Kg, Liter, Buah..." value={form.satuan} onChange={e => setForm(f => ({ ...f, satuan: e.target.value }))} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Jumlah</label>
              <input type="number" required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.jumlah} onChange={e => setForm(f => ({ ...f, jumlah: e.target.value }))} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Harga/Satuan (Rp)</label>
              <input type="number" required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.harga_satuan} onChange={e => setForm(f => ({ ...f, harga_satuan: e.target.value }))} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Stok Minimum</label>
              <input type="number" className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.stok_minimum} onChange={e => setForm(f => ({ ...f, stok_minimum: e.target.value }))} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Catatan</label>
              <input className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.catatan} onChange={e => setForm(f => ({ ...f, catatan: e.target.value }))} />
            </div>
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={() => setShowAdd(false)} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-600">Batal</button>
            <button type="submit" className="flex-1 py-2.5 bg-[#1E3A5F] text-white rounded-xl text-sm font-semibold">Simpan</button>
          </div>
        </form>
      </Modal>

      {/* Pakai Stok Modal */}
      <Modal isOpen={!!pakaiModal} onClose={() => setPakaiModal(null)} title="🔧 Pakai Stok Bahan" size="sm">
        {pakaiModal && (() => {
          const s = stok.find(x => x.id === pakaiModal);
          return s ? (
            <div className="space-y-4">
              <div className="bg-gray-50 rounded-xl p-3">
                <p className="font-semibold text-gray-800">{s.nama_bahan}</p>
                <p className="text-sm text-gray-500">Stok tersedia: {s.jumlah} {s.satuan}</p>
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Jumlah yang Dipakai</label>
                <input type="number" className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" min="1" max={s.jumlah} value={jumlahPakai} onChange={e => setJumlahPakai(e.target.value)} />
              </div>
              <div className="flex gap-3">
                <button onClick={() => setPakaiModal(null)} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-600">Batal</button>
                <button onClick={() => handlePakai(pakaiModal)} className="flex-1 py-2.5 bg-orange-600 text-white rounded-xl text-sm font-semibold">Pakai Stok</button>
              </div>
            </div>
          ) : null;
        })()}
      </Modal>
    </div>
  );
};

// ─────────────────────────────────────────────────────────
// PROPERTI
// ─────────────────────────────────────────────────────────
const PropertiTab: React.FC = () => {
  const { properti, addProperti, totalProperti } = useApp();
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ nama_aset: '', kategori: 'Peralatan', nilai_beli: '', umur_pakai_bulan: '', tanggal_beli: new Date().toISOString().slice(0, 10), kondisi: 'Baik' as 'Baik' | 'Perlu Servis' | 'Rusak', catatan: '' });

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const nilaiBeli = Number(form.nilai_beli);
    const umur = Number(form.umur_pakai_bulan);
    const penyusutan = nilaiBeli / umur;
    const bulanBerlalu = Math.floor((Date.now() - new Date(form.tanggal_beli).getTime()) / (30 * 86400000));
    const nilaiSekarang = Math.max(0, nilaiBeli - penyusutan * bulanBerlalu);
    addProperti({ nama_aset: form.nama_aset, kategori: form.kategori, nilai_beli: nilaiBeli, nilai_sekarang: nilaiSekarang, tanggal_beli: form.tanggal_beli, umur_pakai_bulan: umur, penyusutan_per_bulan: penyusutan, kondisi: form.kondisi, catatan: form.catatan });
    setShowAdd(false);
  };

  const kondisiColor = (k: string) => k === 'Baik' ? 'success' : k === 'Perlu Servis' ? 'warning' : 'danger';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="bg-gradient-to-r from-purple-500 to-purple-600 rounded-2xl px-5 py-3 text-white">
          <p className="text-xs opacity-80">Total Nilai Properti</p>
          <p className="text-xl font-black">{formatRupiah(totalProperti)}</p>
        </div>
        <button onClick={() => setShowAdd(true)} className="flex items-center gap-2 px-4 py-2.5 bg-[#1E3A5F] text-white rounded-xl text-sm font-semibold">
          <Plus size={16} /> Tambah Aset
        </button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {properti.length === 0 && (
          <div className="col-span-full bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-400">
            Belum ada aset tetap / peralatan tercatat. Klik <strong>+ Tambah Aset</strong> untuk mulai mencatat penyusutan.
          </div>
        )}
        {properti.map(p => {
          const pct = ((p.nilai_beli - p.nilai_sekarang) / p.nilai_beli) * 100;
          return (
            <div key={p.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
              <div className="flex items-start justify-between mb-3">
                <div>
                  <p className="font-bold text-gray-800">{p.nama_aset}</p>
                  <p className="text-xs text-gray-400">{p.kategori}</p>
                </div>
                <Badge variant={kondisiColor(p.kondisi) as 'success' | 'warning' | 'danger'}>{p.kondisi}</Badge>
              </div>
              <div className="space-y-1.5 mb-3">
                <div className="flex justify-between text-xs"><span className="text-gray-500">💰 Nilai Beli</span><span className="font-semibold">{formatRupiah(p.nilai_beli)}</span></div>
                <div className="flex justify-between text-xs"><span className="text-gray-500">📉 Nilai Sekarang</span><span className="font-semibold text-blue-600">{formatRupiah(p.nilai_sekarang)}</span></div>
                <div className="flex justify-between text-xs"><span className="text-gray-500">⬇️ Penyusutan/Bln</span><span className="font-semibold text-red-500">-{formatRupiahShort(p.penyusutan_per_bulan)}</span></div>
                <div className="flex justify-between text-xs"><span className="text-gray-500">📅 Dibeli</span><span>{formatTanggal(p.tanggal_beli)}</span></div>
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1"><span className="text-gray-400">Penyusutan</span><span className="font-medium">{pct.toFixed(1)}%</span></div>
                <div className="h-2 bg-gray-100 rounded-full"><div className="h-full bg-red-400 rounded-full" style={{ width: `${Math.min(100, pct)}%` }} /></div>
              </div>
            </div>
          );
        })}
      </div>
      <Modal isOpen={showAdd} onClose={() => setShowAdd(false)} title="➕ Tambah Aset">
        <form onSubmit={handleAdd} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-sm font-semibold text-gray-700 mb-1">Nama Aset</label><input required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.nama_aset} onChange={e => setForm(f => ({ ...f, nama_aset: e.target.value }))} /></div>
            <div><label className="block text-sm font-semibold text-gray-700 mb-1">Kategori</label>
              <select className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.kategori} onChange={e => setForm(f => ({ ...f, kategori: e.target.value }))}>
                <option>Peralatan</option><option>Kendaraan</option><option>Elektronik</option><option>Furnitur</option><option>Bangunan</option>
              </select>
            </div>
            <div><label className="block text-sm font-semibold text-gray-700 mb-1">Nilai Beli (Rp)</label><input type="number" required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.nilai_beli} onChange={e => setForm(f => ({ ...f, nilai_beli: e.target.value }))} /></div>
            <div><label className="block text-sm font-semibold text-gray-700 mb-1">Umur Pakai (bulan)</label><input type="number" required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.umur_pakai_bulan} onChange={e => setForm(f => ({ ...f, umur_pakai_bulan: e.target.value }))} /></div>
            <div><label className="block text-sm font-semibold text-gray-700 mb-1">Tanggal Beli</label><input type="date" className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.tanggal_beli} onChange={e => setForm(f => ({ ...f, tanggal_beli: e.target.value }))} /></div>
            <div><label className="block text-sm font-semibold text-gray-700 mb-1">Kondisi</label>
              <select className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.kondisi} onChange={e => setForm(f => ({ ...f, kondisi: e.target.value as 'Baik' | 'Perlu Servis' | 'Rusak' }))}>
                <option>Baik</option><option>Perlu Servis</option><option>Rusak</option>
              </select>
            </div>
          </div>
          <div><label className="block text-sm font-semibold text-gray-700 mb-1">Catatan</label><input className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.catatan} onChange={e => setForm(f => ({ ...f, catatan: e.target.value }))} /></div>
          <div className="flex gap-3">
            <button type="button" onClick={() => setShowAdd(false)} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-600">Batal</button>
            <button type="submit" className="flex-1 py-2.5 bg-[#1E3A5F] text-white rounded-xl text-sm font-semibold">Simpan</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

// ─────────────────────────────────────────────────────────
// PRA BAYAR
// ─────────────────────────────────────────────────────────
const PraBayarTab: React.FC = () => {
  const { praBayar, addPraBayar, totalPraBayar } = useApp();
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ nama_item: '', total_bayar: '', tanggal_mulai: '', tanggal_selesai: '', catatan: '' });

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const mulai = new Date(form.tanggal_mulai);
    const selesai = new Date(form.tanggal_selesai);
    const totalHari = Math.ceil((selesai.getTime() - mulai.getTime()) / 86400000);
    const totalBayar = Number(form.total_bayar);
    addPraBayar({ nama_item: form.nama_item, total_bayar: totalBayar, tanggal_mulai: form.tanggal_mulai, tanggal_selesai: form.tanggal_selesai, total_hari: totalHari, nilai_per_hari: totalBayar / totalHari, catatan: form.catatan });
    setShowAdd(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="bg-gradient-to-r from-teal-500 to-teal-600 rounded-2xl px-5 py-3 text-white">
          <p className="text-xs opacity-80">Total Pra Bayar Tersisa</p>
          <p className="text-xl font-black">{formatRupiah(totalPraBayar)}</p>
        </div>
        <button onClick={() => setShowAdd(true)} className="flex items-center gap-2 px-4 py-2.5 bg-[#1E3A5F] text-white rounded-xl text-sm font-semibold">
          <Plus size={16} /> Tambah Pra Bayar
        </button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {praBayar.length === 0 && (
          <div className="col-span-full bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-400">
            Belum ada biaya pra-bayar (sewa, asuransi, atau kontrak) yang aktif. Klik <strong>+ Tambah Pra Bayar</strong> untuk menambah.
          </div>
        )}
        {praBayar.map(p => {
          const nilaiSisa = hitungNilaiSisaPraBayar(p.total_bayar, p.total_hari, p.tanggal_mulai);
          const pctTerpakai = hitungPersentasePraBayar(p.total_hari, p.tanggal_mulai);
          const today = new Date();
          const mulai = new Date(p.tanggal_mulai);
          const hariTerpakai = Math.max(0, Math.floor((today.getTime() - mulai.getTime()) / 86400000));
          const sisaHari = Math.max(0, p.total_hari - hariTerpakai);
          const isHabis = sisaHari === 0;
          const isWarning = sisaHari <= 3 && !isHabis;

          return (
            <div key={p.id} className={`bg-white rounded-2xl border-2 shadow-sm p-5 ${isHabis ? 'border-red-200' : isWarning ? 'border-yellow-200' : 'border-gray-100'}`}>
              <div className="flex items-start justify-between mb-3">
                <div>
                  <p className="font-bold text-gray-800">{p.nama_item}</p>
                  <p className="text-xs text-gray-400">{formatTanggal(p.tanggal_mulai)} — {formatTanggal(p.tanggal_selesai)}</p>
                </div>
                {isWarning && <span className="text-xs bg-yellow-100 text-yellow-700 px-2 py-1 rounded-full font-medium">⚠️ Hampir Habis</span>}
                {isHabis && <span className="text-xs bg-red-100 text-red-700 px-2 py-1 rounded-full font-medium">❌ Habis</span>}
              </div>
              <div className="space-y-1.5 mb-4">
                <div className="flex justify-between text-xs"><span className="text-gray-500">💰 Total Bayar</span><span className="font-semibold">{formatRupiah(p.total_bayar)}</span></div>
                <div className="flex justify-between text-xs"><span className="text-gray-500">📅 Nilai/Hari</span><span className="font-semibold">{formatRupiah(p.nilai_per_hari)}</span></div>
                <div className="flex justify-between text-xs"><span className="text-gray-500">🕐 Hari Ke</span><span className="font-semibold">{hariTerpakai} dari {p.total_hari} hari</span></div>
                <div className="flex justify-between text-sm font-bold"><span className="text-gray-700">💎 Nilai Tersisa</span><span className="text-blue-600">{formatRupiah(nilaiSisa)}</span></div>
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1"><span className="text-gray-400">Terpakai: {pctTerpakai.toFixed(0)}%</span><span className="text-gray-400">Sisa: {(100 - pctTerpakai).toFixed(0)}%</span></div>
                <div className="h-2.5 bg-gray-100 rounded-full overflow-hidden">
                  <div className={`h-full rounded-full transition-all ${pctTerpakai >= 100 ? 'bg-red-500' : pctTerpakai >= 80 ? 'bg-yellow-500' : 'bg-teal-500'}`} style={{ width: `${Math.min(100, pctTerpakai)}%` }} />
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <Modal isOpen={showAdd} onClose={() => setShowAdd(false)} title="➕ Tambah Pra Bayar">
        <form onSubmit={handleAdd} className="space-y-4">
          <div><label className="block text-sm font-semibold text-gray-700 mb-1">Nama Item</label><input required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" placeholder="Voucher Listrik, Sewa Gedung..." value={form.nama_item} onChange={e => setForm(f => ({ ...f, nama_item: e.target.value }))} /></div>
          <div><label className="block text-sm font-semibold text-gray-700 mb-1">Total Bayar (Rp)</label><input type="number" required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.total_bayar} onChange={e => setForm(f => ({ ...f, total_bayar: e.target.value }))} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-sm font-semibold text-gray-700 mb-1">Tanggal Mulai</label><input type="date" required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.tanggal_mulai} onChange={e => setForm(f => ({ ...f, tanggal_mulai: e.target.value }))} /></div>
            <div><label className="block text-sm font-semibold text-gray-700 mb-1">Tanggal Selesai</label><input type="date" required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.tanggal_selesai} onChange={e => setForm(f => ({ ...f, tanggal_selesai: e.target.value }))} /></div>
          </div>
          <div><label className="block text-sm font-semibold text-gray-700 mb-1">Catatan</label><input className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.catatan} onChange={e => setForm(f => ({ ...f, catatan: e.target.value }))} /></div>
          <div className="flex gap-3"><button type="button" onClick={() => setShowAdd(false)} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-600">Batal</button><button type="submit" className="flex-1 py-2.5 bg-[#1E3A5F] text-white rounded-xl text-sm font-semibold">Simpan</button></div>
        </form>
      </Modal>
    </div>
  );
};

// ─────────────────────────────────────────────────────────
// ASET PAGE
// ─────────────────────────────────────────────────────────
const Aset: React.FC = () => {
  const { pageFocus, clearPageFocus } = useApp();
  const [tab, setTab] = useState<'stok' | 'properti' | 'prabayar'>('stok');

  useEffect(() => {
    if (pageFocus?.page !== 'aset') return;
    if (pageFocus.subTab === 'stok' || pageFocus.subTab === 'properti' || pageFocus.subTab === 'prabayar') {
      setTab(pageFocus.subTab);
    }
    clearPageFocus();
  }, [pageFocus, clearPageFocus]);
  const tabs = [
    { id: 'stok' as const, label: '📦 Stok Bahan' },
    { id: 'properti' as const, label: '🏗️ Properti & Peralatan' },
    { id: 'prabayar' as const, label: '⏰ Pra Bayar' },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg md:text-xl font-black text-gray-900">📦 Manajemen Aset</h1>
        <p className="text-gray-500 text-sm">Kelola stok bahan, peralatan, dan pembayaran di muka</p>
      </div>
      <div className="flex gap-1 bg-gray-100 rounded-xl p-1 w-fit">
        {tabs.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${tab === t.id ? 'bg-white shadow-sm text-[#1E3A5F]' : 'text-gray-500 hover:text-gray-700'}`}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'stok' && <StokTab />}
      {tab === 'properti' && <PropertiTab />}
      {tab === 'prabayar' && <PraBayarTab />}
    </div>
  );
};

export default Aset;
