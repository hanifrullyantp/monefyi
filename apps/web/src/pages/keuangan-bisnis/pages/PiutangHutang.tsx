import React, { useEffect, useState } from 'react';
import { Plus, AlertTriangle, CheckCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatRupiah, formatTanggal, selisihHari } from '../utils/format';
import Modal from '../components/ui/Modal';
import Badge from '../components/ui/Badge';

// ─────────────────────────────────────────────────────────
// PIUTANG TAB
// ─────────────────────────────────────────────────────────
const PiutangTab: React.FC = () => {
  const { piutang, addPiutang, lunaskanPiutang, kasAkun, totalPiutang } = useApp();
  const [showAdd, setShowAdd] = useState(false);
  const [lunasModal, setLunasModal] = useState<string | null>(null);
  const [targetKas, setTargetKas] = useState('');
  const [form, setForm] = useState({ nama_peminjam: '', jenis: 'orang' as 'orang' | 'instansi' | 'project', jumlah: '', tanggal_pinjam: new Date().toISOString().slice(0, 10), tanggal_jatuh_tempo: '', catatan: '' });

  const kasBisnis = kasAkun.filter(k => k.jenis === 'bisnis' && k.is_active);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await addPiutang({ nama_peminjam: form.nama_peminjam, jenis: form.jenis, jumlah: Number(form.jumlah), tanggal_pinjam: form.tanggal_pinjam, tanggal_jatuh_tempo: form.tanggal_jatuh_tempo, status: 'belum_lunas', catatan: form.catatan });
    if (ok) setShowAdd(false);
  };

  const handleLunas = async () => {
    if (lunasModal && targetKas) {
      const ok = await lunaskanPiutang(lunasModal, targetKas);
      if (ok) setLunasModal(null);
    }
  };

  const piutangAktif = piutang.filter(p => p.status === 'belum_lunas');
  const piutangLunas = piutang.filter(p => p.status === 'lunas');

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex gap-3">
          <div className="bg-gradient-to-r from-blue-500 to-blue-600 rounded-2xl px-5 py-3 text-white">
            <p className="text-xs opacity-80">Total Piutang Aktif</p>
            <p className="text-xl font-black">{formatRupiah(totalPiutang)}</p>
          </div>
          <div className="bg-white border border-gray-100 rounded-2xl px-5 py-3">
            <p className="text-xs text-gray-500">Piutang Aktif</p>
            <p className="text-xl font-bold text-gray-900">{piutangAktif.length}</p>
          </div>
        </div>
        <button onClick={() => setShowAdd(true)} className="flex items-center gap-2 px-4 py-2.5 bg-[#1E3A5F] text-white rounded-xl text-sm font-semibold">
          <Plus size={16} /> Catat Piutang
        </button>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="px-5 py-3 border-b border-gray-100 font-bold text-sm text-gray-700">📋 Piutang Aktif (Uang yang Belum Dibayar ke Kita)</div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-bold text-gray-600">Nama Peminjam</th>
                <th className="px-4 py-3 text-center text-xs font-bold text-gray-600">Jenis</th>
                <th className="px-4 py-3 text-right text-xs font-bold text-gray-600">Jumlah</th>
                <th className="px-4 py-3 text-center text-xs font-bold text-gray-600">Jatuh Tempo</th>
                <th className="px-4 py-3 text-center text-xs font-bold text-gray-600">Status</th>
                <th className="px-4 py-3 text-center text-xs font-bold text-gray-600">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {piutangAktif.map(p => {
                const sisa = selisihHari(p.tanggal_jatuh_tempo);
                const isOverdue = sisa < 0;
                const isWarning = sisa >= 0 && sisa <= 7;
                return (
                  <tr key={p.id} className={`hover:bg-gray-50 ${isOverdue ? 'bg-red-50/30' : isWarning ? 'bg-yellow-50/30' : ''}`}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {isOverdue && <AlertTriangle size={14} className="text-red-500 flex-shrink-0" />}
                        {isWarning && !isOverdue && <AlertTriangle size={14} className="text-yellow-500 flex-shrink-0" />}
                        <div>
                          <p className="font-semibold text-gray-800">{p.nama_peminjam}</p>
                          {p.catatan && <p className="text-xs text-gray-400">{p.catatan}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <Badge variant={p.jenis === 'orang' ? 'info' : p.jenis === 'instansi' ? 'warning' : 'neutral'}>
                        {p.jenis === 'orang' ? '👤 Orang' : p.jenis === 'instansi' ? '🏢 Instansi' : '📁 Project'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-blue-600">{formatRupiah(p.jumlah)}</td>
                    <td className="px-4 py-3 text-center">
                      <p className={`text-xs font-medium ${isOverdue ? 'text-red-600' : isWarning ? 'text-yellow-600' : 'text-gray-600'}`}>
                        {formatTanggal(p.tanggal_jatuh_tempo)}
                      </p>
                      <p className={`text-xs ${isOverdue ? 'text-red-500 font-bold' : 'text-gray-400'}`}>
                        {isOverdue ? `Terlambat ${Math.abs(sisa)} hari!` : `${sisa} hari lagi`}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-center"><Badge variant="warning">Belum Lunas</Badge></td>
                    <td className="px-4 py-3 text-center">
                      <button onClick={() => { setLunasModal(p.id); setTargetKas(kasBisnis[0]?.id || ''); }}
                        className="px-3 py-1.5 bg-green-100 text-green-700 rounded-lg text-xs font-semibold hover:bg-green-200 flex items-center gap-1 mx-auto">
                        <CheckCircle size={12} /> Lunas
                      </button>
                    </td>
                  </tr>
                );
              })}
              {piutangAktif.length === 0 && <tr><td colSpan={6} className="text-center py-4 text-gray-400 text-sm">Tidak ada piutang aktif</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {piutangLunas.length > 0 && (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="px-5 py-3 border-b border-gray-100 font-bold text-sm text-gray-700">✅ Riwayat Piutang Lunas</div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-gray-50">
                {piutangLunas.map(p => (
                  <tr key={p.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3"><p className="font-semibold text-gray-600">{p.nama_peminjam}</p></td>
                    <td className="px-4 py-3 text-right font-semibold text-gray-500">{formatRupiah(p.jumlah)}</td>
                    <td className="px-4 py-3 text-center"><Badge variant="success">✅ Lunas</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal isOpen={showAdd} onClose={() => setShowAdd(false)} title="➕ Catat Piutang Baru">
        <form onSubmit={handleAdd} className="space-y-4">
          <div><label className="block text-sm font-semibold text-gray-700 mb-1">Nama Peminjam</label><input required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.nama_peminjam} onChange={e => setForm(f => ({ ...f, nama_peminjam: e.target.value }))} /></div>
          <div><label className="block text-sm font-semibold text-gray-700 mb-1">Jenis</label>
            <select className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.jenis} onChange={e => setForm(f => ({ ...f, jenis: e.target.value as 'orang' | 'instansi' | 'project' }))}>
              <option value="orang">👤 Orang/Individu</option><option value="instansi">🏢 Instansi/Perusahaan</option><option value="project">📁 Project</option>
            </select>
          </div>
          <div><label className="block text-sm font-semibold text-gray-700 mb-1">Jumlah (Rp)</label><input type="number" required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.jumlah} onChange={e => setForm(f => ({ ...f, jumlah: e.target.value }))} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-sm font-semibold text-gray-700 mb-1">Tanggal Pinjam</label><input type="date" className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.tanggal_pinjam} onChange={e => setForm(f => ({ ...f, tanggal_pinjam: e.target.value }))} /></div>
            <div><label className="block text-sm font-semibold text-gray-700 mb-1">Jatuh Tempo</label><input type="date" required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.tanggal_jatuh_tempo} onChange={e => setForm(f => ({ ...f, tanggal_jatuh_tempo: e.target.value }))} /></div>
          </div>
          <div><label className="block text-sm font-semibold text-gray-700 mb-1">Catatan</label><input className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.catatan} onChange={e => setForm(f => ({ ...f, catatan: e.target.value }))} /></div>
          <div className="flex gap-3"><button type="button" onClick={() => setShowAdd(false)} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-600">Batal</button><button type="submit" className="flex-1 py-2.5 bg-[#1E3A5F] text-white rounded-xl text-sm font-semibold">Simpan</button></div>
        </form>
      </Modal>

      <Modal isOpen={!!lunasModal} onClose={() => setLunasModal(null)} title="✅ Tandai Piutang Lunas" size="sm">
        <div className="space-y-4">
          {lunasModal && (() => {
            const p = piutang.find(x => x.id === lunasModal);
            return p ? (
              <>
                <div className="bg-green-50 rounded-xl p-3">
                  <p className="font-semibold text-gray-800">{p.nama_peminjam}</p>
                  <p className="text-lg font-black text-green-700">{formatRupiah(p.jumlah)}</p>
                </div>
                <div><label className="block text-sm font-semibold text-gray-700 mb-1">Masuk ke Akun Kas</label>
                  <select className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={targetKas} onChange={e => setTargetKas(e.target.value)}>
                    {kasBisnis.map(k => <option key={k.id} value={k.id}>{k.nama_akun}</option>)}
                  </select>
                </div>
                <div className="flex gap-3"><button onClick={() => setLunasModal(null)} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-600">Batal</button><button onClick={handleLunas} className="flex-1 py-2.5 bg-green-600 text-white rounded-xl text-sm font-semibold">Konfirmasi Lunas</button></div>
              </>
            ) : null;
          })()}
        </div>
      </Modal>
    </div>
  );
};

// ─────────────────────────────────────────────────────────
// HUTANG TAB
// ─────────────────────────────────────────────────────────
const HutangTab: React.FC = () => {
  const { hutangDagang, hutangPajak, hutangLainnya, addHutangDagang, bayarHutangDagang, bayarHutangLain, kasAkun, totalHutangDagang, totalHutangPajak, totalHutangLainnya, busy } = useApp();
  const [showAdd, setShowAdd] = useState(false);
  const [bayarModal, setBayarModal] = useState<string | null>(null);
  const [targetKas, setTargetKas] = useState('');
  const [form, setForm] = useState({ nama_kreditur: '', jumlah: '', tanggal_hutang: new Date().toISOString().slice(0, 10), jatuh_tempo: '', catatan: '', kategori: 'dagang' as 'dagang' | 'pajak' | 'lain' });

  const kasBisnis = kasAkun.filter(k => k.jenis === 'bisnis' && k.is_active);
  const totalHutang = totalHutangDagang + totalHutangPajak + totalHutangLainnya;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await addHutangDagang({ nama_kreditur: form.nama_kreditur, jumlah: Number(form.jumlah), tanggal_hutang: form.tanggal_hutang, jatuh_tempo: form.jatuh_tempo, status: 'belum_lunas', catatan: form.catatan }, form.kategori);
    if (ok) setShowAdd(false);
  };

  // Semua kategori hutang (dagang/pajak/lain) dibayar via recordPayablePayment → jurnal Hutang (D) / Kas (K).
  const bayarItem = bayarModal ? (() => {
    const d = hutangDagang.find(x => x.id === bayarModal);
    if (d) return { nama: d.nama_kreditur, jumlah: d.jumlah, dagang: true };
    const p = hutangPajak.find(x => x.id === bayarModal);
    if (p) return { nama: `${p.jenis_pajak} (${p.periode})`, jumlah: p.jumlah, dagang: false };
    const l = hutangLainnya.find(x => x.id === bayarModal);
    if (l) return { nama: l.nama_pemberi_pinjaman, jumlah: l.sisa_hutang, dagang: false };
    return null;
  })() : null;

  const handleBayar = async () => {
    if (!bayarModal || !targetKas || !bayarItem) return;
    const ok = bayarItem.dagang ? await bayarHutangDagang(bayarModal, targetKas) : await bayarHutangLain(bayarModal, targetKas);
    if (ok) setBayarModal(null);
  };
  const openBayar = (id: string) => { setBayarModal(id); setTargetKas(kasBisnis[0]?.id || kasAkun[0]?.id || ''); };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex gap-3 flex-wrap">
          <div className="bg-gradient-to-r from-red-500 to-red-600 rounded-2xl px-5 py-3 text-white">
            <p className="text-xs opacity-80">Total Semua Hutang</p>
            <p className="text-xl font-black">{formatRupiah(totalHutang)}</p>
          </div>
          <div className="bg-white border border-gray-100 rounded-2xl px-4 py-3"><p className="text-xs text-gray-500">H. Dagang</p><p className="text-lg font-bold text-gray-900">{formatRupiah(totalHutangDagang)}</p></div>
          <div className="bg-white border border-gray-100 rounded-2xl px-4 py-3"><p className="text-xs text-gray-500">H. Pajak</p><p className="text-lg font-bold text-gray-900">{formatRupiah(totalHutangPajak)}</p></div>
          <div className="bg-white border border-gray-100 rounded-2xl px-4 py-3"><p className="text-xs text-gray-500">H. Lainnya</p><p className="text-lg font-bold text-gray-900">{formatRupiah(totalHutangLainnya)}</p></div>
        </div>
        <button onClick={() => setShowAdd(true)} className="flex items-center gap-2 px-4 py-2.5 bg-[#1E3A5F] text-white rounded-xl text-sm font-semibold">
          <Plus size={16} /> Catat Hutang
        </button>
      </div>

      {/* Hutang Dagang */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="px-5 py-3 border-b border-gray-100 font-bold text-sm text-gray-700">🏪 Hutang Dagang (Belum Bayar ke Supplier)</div>
        <table className="w-full text-sm">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-bold text-gray-600">Kreditur</th>
              <th className="px-4 py-3 text-right text-xs font-bold text-gray-600">Jumlah</th>
              <th className="px-4 py-3 text-center text-xs font-bold text-gray-600">Jatuh Tempo</th>
              <th className="px-4 py-3 text-center text-xs font-bold text-gray-600">Status</th>
              <th className="px-4 py-3 text-center text-xs font-bold text-gray-600">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {hutangDagang.map(h => {
              const sisa = selisihHari(h.jatuh_tempo);
              const isOverdue = sisa < 0;
              const isWarning = sisa >= 0 && sisa <= 7;
              return (
                <tr key={h.id} className={`hover:bg-gray-50 ${isOverdue && h.status === 'belum_lunas' ? 'bg-red-50/30' : ''}`}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      {isOverdue && h.status === 'belum_lunas' && <AlertTriangle size={14} className="text-red-500" />}
                      <div>
                        <p className="font-semibold text-gray-800">{h.nama_kreditur}</p>
                        {h.catatan && <p className="text-xs text-gray-400">{h.catatan}</p>}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-red-600">{formatRupiah(h.jumlah)}</td>
                  <td className="px-4 py-3 text-center">
                    <p className={`text-xs font-medium ${isOverdue && h.status === 'belum_lunas' ? 'text-red-600' : isWarning && h.status === 'belum_lunas' ? 'text-yellow-600' : 'text-gray-600'}`}>{formatTanggal(h.jatuh_tempo)}</p>
                    {h.status === 'belum_lunas' && <p className={`text-xs ${isOverdue ? 'text-red-500 font-bold' : 'text-gray-400'}`}>{isOverdue ? `Terlambat ${Math.abs(sisa)} hari!` : `${sisa} hari lagi`}</p>}
                  </td>
                  <td className="px-4 py-3 text-center"><Badge variant={h.status === 'lunas' ? 'success' : isOverdue ? 'danger' : 'warning'}>{h.status === 'lunas' ? '✅ Lunas' : isOverdue ? '🔴 Terlambat' : '⏳ Belum Lunas'}</Badge></td>
                  <td className="px-4 py-3 text-center">
                    {h.status === 'belum_lunas' && (
                      <button onClick={() => openBayar(h.id)}
                        className="px-3 py-1.5 bg-blue-100 text-blue-700 rounded-lg text-xs font-semibold hover:bg-blue-200">Bayar</button>
                    )}
                    {h.status === 'lunas' && <span className="text-xs text-gray-400">—</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Hutang Pajak */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="px-5 py-3 border-b border-gray-100 font-bold text-sm text-gray-700">📑 Hutang Pajak (Kewajiban Pajak)</div>
        <table className="w-full text-sm">
          <thead className="bg-gray-50"><tr><th className="px-4 py-3 text-left text-xs font-bold text-gray-600">Jenis Pajak</th><th className="px-4 py-3 text-center text-xs font-bold text-gray-600">Periode</th><th className="px-4 py-3 text-right text-xs font-bold text-gray-600">Jumlah</th><th className="px-4 py-3 text-center text-xs font-bold text-gray-600">Status</th><th className="px-4 py-3 text-center text-xs font-bold text-gray-600">Aksi</th></tr></thead>
          <tbody className="divide-y divide-gray-50">
            {hutangPajak.length === 0 && <tr><td colSpan={5} className="px-4 py-4 text-center text-xs text-gray-400">Tidak ada hutang pajak.</td></tr>}
            {hutangPajak.map(h => (
              <tr key={h.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 font-semibold text-gray-800">{h.jenis_pajak}</td>
                <td className="px-4 py-3 text-center text-gray-600">{h.periode}</td>
                <td className="px-4 py-3 text-right font-bold text-red-600">{formatRupiah(h.jumlah)}</td>
                <td className="px-4 py-3 text-center"><Badge variant={h.status === 'sudah_bayar' ? 'success' : 'danger'}>{h.status === 'sudah_bayar' ? '✅ Sudah Bayar' : '⏳ Belum Bayar'}</Badge></td>
                <td className="px-4 py-3 text-center">{h.status === 'belum_bayar' ? <button onClick={() => openBayar(h.id)} className="px-3 py-1.5 bg-blue-100 text-blue-700 rounded-lg text-xs font-semibold hover:bg-blue-200">Setor</button> : <span className="text-xs text-gray-400">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Hutang Lainnya */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="px-5 py-3 border-b border-gray-100 font-bold text-sm text-gray-700">🏦 Hutang Lainnya (Pinjaman & Kredit)</div>
        <table className="w-full text-sm">
          <thead className="bg-gray-50"><tr><th className="px-4 py-3 text-left text-xs font-bold text-gray-600">Pemberi Pinjaman</th><th className="px-4 py-3 text-right text-xs font-bold text-gray-600">Total Pinjaman</th><th className="px-4 py-3 text-right text-xs font-bold text-gray-600">Sisa Hutang</th><th className="px-4 py-3 text-right text-xs font-bold text-gray-600">Cicilan/Bln</th><th className="px-4 py-3 text-center text-xs font-bold text-gray-600">Status</th><th className="px-4 py-3 text-center text-xs font-bold text-gray-600">Aksi</th></tr></thead>
          <tbody className="divide-y divide-gray-50">
            {hutangLainnya.length === 0 && <tr><td colSpan={6} className="px-4 py-4 text-center text-xs text-gray-400">Tidak ada pinjaman aktif.</td></tr>}
            {hutangLainnya.map(h => (
              <tr key={h.id} className="hover:bg-gray-50">
                <td className="px-4 py-3"><p className="font-semibold text-gray-800">{h.nama_pemberi_pinjaman}</p><p className="text-xs text-gray-400">Bunga: {h.bunga}% | Jatuh tempo: {formatTanggal(h.jatuh_tempo)}</p></td>
                <td className="px-4 py-3 text-right text-gray-600">{formatRupiah(h.jumlah)}</td>
                <td className="px-4 py-3 text-right font-bold text-red-600">{formatRupiah(h.sisa_hutang)}</td>
                <td className="px-4 py-3 text-right text-gray-600">{formatRupiah(h.cicilan_per_bulan)}</td>
                <td className="px-4 py-3 text-center"><Badge variant={h.status === 'lunas' ? 'success' : 'warning'}>{h.status === 'lunas' ? '✅ Lunas' : '🔄 Aktif'}</Badge></td>
                <td className="px-4 py-3 text-center">{h.status === 'aktif' ? <button onClick={() => openBayar(h.id)} className="px-3 py-1.5 bg-blue-100 text-blue-700 rounded-lg text-xs font-semibold hover:bg-blue-200">Bayar</button> : <span className="text-xs text-gray-400">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal isOpen={showAdd} onClose={() => setShowAdd(false)} title="➕ Catat Hutang">
        <form onSubmit={handleAdd} className="space-y-4">
          <div><label className="block text-sm font-semibold text-gray-700 mb-1">Jenis Hutang</label>
            <select className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.kategori} onChange={e => setForm(f => ({ ...f, kategori: e.target.value as 'dagang' | 'pajak' | 'lain' }))}>
              <option value="dagang">Hutang Dagang (supplier)</option>
              <option value="pajak">Hutang Pajak</option>
              <option value="lain">Hutang Lainnya / Pinjaman</option>
            </select>
          </div>
          <div><label className="block text-sm font-semibold text-gray-700 mb-1">Nama Supplier/Kreditur</label><input required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.nama_kreditur} onChange={e => setForm(f => ({ ...f, nama_kreditur: e.target.value }))} /></div>
          <div><label className="block text-sm font-semibold text-gray-700 mb-1">Jumlah Hutang (Rp)</label><input type="number" required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.jumlah} onChange={e => setForm(f => ({ ...f, jumlah: e.target.value }))} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-sm font-semibold text-gray-700 mb-1">Tanggal Hutang</label><input type="date" className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.tanggal_hutang} onChange={e => setForm(f => ({ ...f, tanggal_hutang: e.target.value }))} /></div>
            <div><label className="block text-sm font-semibold text-gray-700 mb-1">Jatuh Tempo</label><input type="date" required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.jatuh_tempo} onChange={e => setForm(f => ({ ...f, jatuh_tempo: e.target.value }))} /></div>
          </div>
          <div><label className="block text-sm font-semibold text-gray-700 mb-1">Catatan</label><input className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.catatan} onChange={e => setForm(f => ({ ...f, catatan: e.target.value }))} /></div>
          <div className="flex gap-3"><button type="button" onClick={() => setShowAdd(false)} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-600">Batal</button><button type="submit" disabled={busy} className="flex-1 py-2.5 bg-[#1E3A5F] text-white rounded-xl text-sm font-semibold disabled:opacity-60">{busy ? 'Menyimpan…' : 'Simpan'}</button></div>
        </form>
      </Modal>

      <Modal isOpen={!!bayarModal} onClose={() => setBayarModal(null)} title="💳 Bayar Hutang" size="sm">
        <div className="space-y-4">
          {bayarModal && (() => {
            const h = bayarItem;
            return h ? (
              <>
                <div className="bg-red-50 rounded-xl p-3">
                  <p className="font-semibold text-gray-800">{h.nama}</p>
                  <p className="text-lg font-black text-red-700">{formatRupiah(h.jumlah)}</p>
                </div>
                <div><label className="block text-sm font-semibold text-gray-700 mb-1">Bayar dari Akun Kas</label>
                  <select className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={targetKas} onChange={e => setTargetKas(e.target.value)}>
                    {kasAkun.filter(k => k.is_active).map(k => <option key={k.id} value={k.id}>{k.nama_akun} ({formatRupiah(k.saldo)})</option>)}
                  </select>
                </div>
                <div className="flex gap-3"><button onClick={() => setBayarModal(null)} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-600">Batal</button><button onClick={handleBayar} disabled={busy} className="flex-1 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-semibold disabled:opacity-60">{busy ? 'Memposting…' : 'Konfirmasi Bayar'}</button></div>
              </>
            ) : null;
          })()}
        </div>
      </Modal>
    </div>
  );
};

// ─────────────────────────────────────────────────────────
// PIUTANG HUTANG PAGE
// ─────────────────────────────────────────────────────────
const PiutangHutang: React.FC = () => {
  const { pageFocus, clearPageFocus } = useApp();
  const [tab, setTab] = useState<'piutang' | 'hutang'>('piutang');

  useEffect(() => {
    if (pageFocus?.page !== 'piutang-hutang') return;
    if (pageFocus.subTab === 'piutang' || pageFocus.subTab === 'hutang') {
      setTab(pageFocus.subTab);
    }
    clearPageFocus();
  }, [pageFocus, clearPageFocus]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg md:text-xl font-black text-gray-900">↔️ Piutang & Hutang</h1>
        <p className="text-gray-500 text-sm">Kelola uang yang dipinjam dan hutang ke pihak lain</p>
      </div>
      <div className="flex gap-1 bg-gray-100 rounded-xl p-1 w-fit">
        <button onClick={() => setTab('piutang')} className={`px-5 py-2 rounded-lg text-sm font-semibold transition-all ${tab === 'piutang' ? 'bg-white shadow-sm text-blue-700' : 'text-gray-500'}`}>
          📋 Piutang (Orang Belum Bayar ke Kita)
        </button>
        <button onClick={() => setTab('hutang')} className={`px-5 py-2 rounded-lg text-sm font-semibold transition-all ${tab === 'hutang' ? 'bg-white shadow-sm text-red-700' : 'text-gray-500'}`}>
          💳 Hutang (Kita Belum Bayar)
        </button>
      </div>
      {tab === 'piutang' ? <PiutangTab /> : <HutangTab />}
    </div>
  );
};

export default PiutangHutang;
