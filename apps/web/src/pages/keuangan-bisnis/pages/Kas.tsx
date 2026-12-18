import React, { useEffect, useState } from 'react';
import { Plus, Eye, CheckCircle, ArrowRightLeft, ExternalLink } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatRupiah, formatRupiahShort, formatTanggal } from '../utils/format';
import Modal from '../components/ui/Modal';
import Badge from '../components/ui/Badge';
import type { KasAkun } from '../types';
import { POSTABLE_CATEGORY_IDS } from '../data/categories';

// ─────────────────────────────────────────────────────────
// ADD KAS FORM
// ─────────────────────────────────────────────────────────
const AddKasModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
  const { addKasAkun, busy } = useApp();
  const [form, setForm] = useState({ nama_akun: '', jenis: 'bisnis' as 'bisnis' | 'project', saldo: '' });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await addKasAkun(form.nama_akun, Number(form.saldo) || 0);
    if (!ok) return;
    setForm({ nama_akun: '', jenis: 'bisnis', saldo: '' });
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="➕ Tambah Akun Kas Baru">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">Nama Akun</label>
          <input className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="Contoh: Kas BCA, Kas Tunai, dll"
            value={form.nama_akun} onChange={e => setForm(f => ({ ...f, nama_akun: e.target.value }))} required />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">Jenis Akun</label>
          <div className="w-full border border-gray-100 bg-gray-50 rounded-xl px-4 py-2.5 text-sm text-gray-600">
            Kas Bisnis (Umum). Kas project dibuat otomatis saat project dibuat / transaksi project pertama.
          </div>
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">Saldo Awal (Rp)</label>
          <input type="number" min={0} className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="0"
            value={form.saldo} onChange={e => setForm(f => ({ ...f, saldo: e.target.value }))} />
          <p className="text-[11px] text-gray-400 mt-1">Saldo awal diposting sebagai jurnal pembuka: Kas (D) / Modal Disetor (K).</p>
        </div>
        <div className="flex gap-3 pt-2">
          <button type="button" onClick={onClose} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-600 hover:bg-gray-50">Batal</button>
          <button type="submit" disabled={busy} className="flex-1 py-2.5 bg-[#1E3A5F] text-white rounded-xl text-sm font-semibold hover:bg-[#16304f] disabled:opacity-60">{busy ? 'Menyimpan…' : 'Simpan'}</button>
        </div>
      </form>
    </Modal>
  );
};

// ─────────────────────────────────────────────────────────
// TRANSFER ANTAR KAS
// ─────────────────────────────────────────────────────────
const TransferModal: React.FC<{ isOpen: boolean; onClose: () => void; fromId?: string }> = ({ isOpen, onClose, fromId }) => {
  const { kasAkun, transferKas, busy } = useApp();
  const active = kasAkun.filter(k => k.is_active);
  const [form, setForm] = useState({ from: fromId || active[0]?.id || '', to: '', jumlah: '', deskripsi: '', tanggal: new Date().toISOString().slice(0, 10) });
  useEffect(() => { if (fromId) setForm(f => ({ ...f, from: fromId })); }, [fromId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await transferKas(form.from, form.to, Number(form.jumlah), form.deskripsi || 'Transfer antar kas', form.tanggal);
    if (!ok) return;
    setForm(f => ({ ...f, to: '', jumlah: '', deskripsi: '' }));
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="🔄 Transfer Antar Kas">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Dari</label>
            <select required className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm" value={form.from} onChange={e => setForm(f => ({ ...f, from: e.target.value }))}>
              {active.map(k => <option key={k.id} value={k.id}>{k.nama_akun} ({formatRupiahShort(k.saldo)})</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Ke</label>
            <select required className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm" value={form.to} onChange={e => setForm(f => ({ ...f, to: e.target.value }))}>
              <option value="">Pilih kas tujuan</option>
              {active.filter(k => k.id !== form.from).map(k => <option key={k.id} value={k.id}>{k.nama_akun}</option>)}
            </select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Jumlah (Rp)</label>
            <input type="number" min={1} required className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm" value={form.jumlah} onChange={e => setForm(f => ({ ...f, jumlah: e.target.value }))} />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Tanggal</label>
            <input type="date" className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm" value={form.tanggal} onChange={e => setForm(f => ({ ...f, tanggal: e.target.value }))} />
          </div>
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">Keterangan</label>
          <input className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm" placeholder="Transfer modal kerja project" value={form.deskripsi} onChange={e => setForm(f => ({ ...f, deskripsi: e.target.value }))} />
        </div>
        <div className="flex gap-3 pt-2">
          <button type="button" onClick={onClose} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-600">Batal</button>
          <button type="submit" disabled={busy} className="flex-1 py-2.5 bg-[#1E3A5F] text-white rounded-xl text-sm font-semibold disabled:opacity-60">{busy ? 'Memposting…' : 'Transfer'}</button>
        </div>
      </form>
    </Modal>
  );
};

// ─────────────────────────────────────────────────────────
// TRANSAKSI MODAL
// ─────────────────────────────────────────────────────────
const TransaksiModal: React.FC<{ isOpen: boolean; onClose: () => void; kasId: string }> = ({ isOpen, onClose, kasId }) => {
  const { addKasTransaksi, transferKas, kasAkun, categories, busy } = useApp();
  const [form, setForm] = useState({ jenis: 'masuk' as 'masuk' | 'keluar', jumlah: '', kategori_id: '', deskripsi: '', tanggal: new Date().toISOString().slice(0, 10) });
  const [autoFundFromMain, setAutoFundFromMain] = useState(false);
  const kas = kasAkun.find(k => k.id === kasId);
  const mainBizKas = kasAkun.find(k => k.jenis === 'bisnis' && k.is_active);
  const amountNum = Number(form.jumlah) || 0;
  const projectedBalance = kas ? kas.saldo - amountNum : 0;
  const willGoNegative = Boolean(kas && kas.jenis === 'project' && form.jenis === 'keluar' && amountNum > 0 && projectedBalance < 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (willGoNegative && autoFundFromMain && mainBizKas && kas) {
      const needed = Math.abs(projectedBalance);
      const funded = await transferKas(mainBizKas.id, kas.id, needed, `Pendanaan otomatis sebelum biaya: ${form.deskripsi}`, form.tanggal);
      if (!funded) return;
    }
    const cat = categories.find(c => c.id === form.kategori_id);
    const ok = await addKasTransaksi({
      kas_id: kasId, jenis: form.jenis, jumlah: amountNum, kategori: cat?.nama || 'Lainnya',
      kategori_id: form.kategori_id, deskripsi: form.deskripsi, tanggal: form.tanggal,
      project_id: kas?.jenis === 'project' ? kas.project_id : undefined,
    });
    if (!ok) return;
    setAutoFundFromMain(false);
    setForm({ jenis: 'masuk', jumlah: '', kategori_id: '', deskripsi: '', tanggal: new Date().toISOString().slice(0, 10) });
    onClose();
  };

  const kasName = kas?.nama_akun || '';
  const catOptions = categories.filter(c => POSTABLE_CATEGORY_IDS.has(c.id) && (c.jenis === form.jenis || c.jenis === 'keduanya'));

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`💰 Catat Transaksi — ${kasName}`}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <button type="button" onClick={() => setForm(f => ({ ...f, jenis: 'masuk' }))}
            className={`py-3 rounded-xl border-2 text-sm font-bold transition-all ${form.jenis === 'masuk' ? 'border-green-500 bg-green-50 text-green-700' : 'border-gray-200 text-gray-500'}`}>
            ⬆️ Uang Masuk
          </button>
          <button type="button" onClick={() => setForm(f => ({ ...f, jenis: 'keluar' }))}
            className={`py-3 rounded-xl border-2 text-sm font-bold transition-all ${form.jenis === 'keluar' ? 'border-red-500 bg-red-50 text-red-700' : 'border-gray-200 text-gray-500'}`}>
            ⬇️ Uang Keluar
          </button>
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">Jumlah (Rp)</label>
          <input type="number" required className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="0" value={form.jumlah} onChange={e => setForm(f => ({ ...f, jumlah: e.target.value }))} />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">Kategori</label>
          <select className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            value={form.kategori_id} onChange={e => setForm(f => ({ ...f, kategori_id: e.target.value }))} required>
            <option value="">Pilih kategori</option>
            {catOptions.map(c => <option key={c.id} value={c.id}>{c.icon} {c.nama}</option>)}
          </select>
          {kas?.jenis === 'project' && (
            <p className="text-[11px] text-blue-600 mt-1">Kas project: pendapatan/biaya proyek dicatat ke modul proyek (pemasukan / realisasi biaya) dan jurnal F1 otomatis.</p>
          )}
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">Keterangan</label>
          <input className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="Deskripsi transaksi" value={form.deskripsi} onChange={e => setForm(f => ({ ...f, deskripsi: e.target.value }))} required />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">Tanggal</label>
          <input type="date" className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            value={form.tanggal} onChange={e => setForm(f => ({ ...f, tanggal: e.target.value }))} />
        </div>
        {willGoNegative && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-2">
            <p className="font-bold">
              Peringatan: Biaya ini membuat kas proyek minus ({formatRupiah(projectedBalance)}).
            </p>
            <p className="text-[11px] text-amber-900">
              Uang masuk proyek tidak mencukupi. Anda dapat sekaligus mencatat pendanaan dari kas utama agar kas proyek tidak minus.
            </p>
            {mainBizKas && (
              <label className="flex items-center gap-2 font-semibold text-amber-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoFundFromMain}
                  onChange={e => setAutoFundFromMain(e.target.checked)}
                  className="rounded border-amber-400"
                />
                <span>Catat pendanaan dari {mainBizKas.nama_akun} (+{formatRupiah(Math.abs(projectedBalance))})</span>
              </label>
            )}
          </div>
        )}
        <div className="flex gap-3 pt-2">
          <button type="button" onClick={onClose} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-600 hover:bg-gray-50">Batal</button>
          <button type="submit" disabled={busy} className="flex-1 py-2.5 bg-[#1E3A5F] text-white rounded-xl text-sm font-semibold hover:bg-[#16304f] disabled:opacity-60">{busy ? 'Memposting…' : 'Simpan ke Buku Besar'}</button>
        </div>
      </form>
    </Modal>
  );
};

// ─────────────────────────────────────────────────────────
// MUTASI MODAL
// ─────────────────────────────────────────────────────────
const MutasiModal: React.FC<{ isOpen: boolean; onClose: () => void; kasId: string }> = ({ isOpen, onClose, kasId }) => {
  const { kasTransaksi, kasAkun } = useApp();
  const [filter, setFilter] = useState({ mulai: '', selesai: '' });

  const kas = kasAkun.find(k => k.id === kasId);
  const mutasi = kasTransaksi
    .filter(t => t.kas_id === kasId)
    .filter(t => !filter.mulai || t.tanggal >= filter.mulai)
    .filter(t => !filter.selesai || t.tanggal <= filter.selesai)
    .sort((a, b) => b.tanggal.localeCompare(a.tanggal));

  const totalMasuk = mutasi.filter(t => t.jenis === 'masuk').reduce((s, t) => s + t.jumlah, 0);
  const totalKeluar = mutasi.filter(t => t.jenis === 'keluar').reduce((s, t) => s + t.jumlah, 0);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`📋 Mutasi Kas — ${kas?.nama_akun}`} size="lg">
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-blue-50 rounded-xl p-3 text-center">
            <p className="text-xs text-blue-600 font-medium">Saldo Saat Ini</p>
            <p className="text-sm font-bold text-blue-800">{formatRupiah(kas?.saldo || 0)}</p>
          </div>
          <div className="bg-green-50 rounded-xl p-3 text-center">
            <p className="text-xs text-green-600 font-medium">Total Masuk</p>
            <p className="text-sm font-bold text-green-800">{formatRupiah(totalMasuk)}</p>
          </div>
          <div className="bg-red-50 rounded-xl p-3 text-center">
            <p className="text-xs text-red-600 font-medium">Total Keluar</p>
            <p className="text-sm font-bold text-red-800">{formatRupiah(totalKeluar)}</p>
          </div>
        </div>
        <div className="flex gap-2">
          <input type="date" className="flex-1 border border-gray-200 rounded-xl px-3 py-2 text-sm"
            value={filter.mulai} onChange={e => setFilter(f => ({ ...f, mulai: e.target.value }))} />
          <span className="self-center text-gray-400">s/d</span>
          <input type="date" className="flex-1 border border-gray-200 rounded-xl px-3 py-2 text-sm"
            value={filter.selesai} onChange={e => setFilter(f => ({ ...f, selesai: e.target.value }))} />
        </div>
        <div className="space-y-2 max-h-72 overflow-y-auto">
          {mutasi.map(t => (
            <div key={t.id} className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs flex-shrink-0 font-bold
                ${t.jenis === 'masuk' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                {t.jenis === 'masuk' ? '▲' : '▼'}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-gray-800 truncate">{t.deskripsi}</p>
                <p className="text-xs text-gray-400">{t.kategori} • {formatTanggal(t.tanggal)}</p>
              </div>
              <p className={`text-sm font-bold ${t.jenis === 'masuk' ? 'text-green-600' : 'text-red-600'}`}>
                {t.jenis === 'masuk' ? '+' : '-'}{formatRupiah(t.jumlah)}
              </p>
            </div>
          ))}
          {mutasi.length === 0 && <p className="text-center text-gray-400 py-4 text-sm">Tidak ada mutasi</p>}
        </div>
      </div>
    </Modal>
  );
};

// ─────────────────────────────────────────────────────────
// SELESAIKAN PROJECT MODAL
// ─────────────────────────────────────────────────────────
const SelesaikanProjectModal: React.FC<{ isOpen: boolean; onClose: () => void; projectId: string }> = ({ isOpen, onClose, projectId }) => {
  const { project, kasAkun, selesaikanProject, busy } = useApp();
  const proj = project.find(p => p.id === projectId);
  const kasProj = kasAkun.find(k => k.id === proj?.kas_id);
  const kasbisnisOptions = kasAkun.filter(k => k.jenis === 'bisnis' && k.is_active);
  const [targetKasId] = useState(kasbisnisOptions[0]?.id || '');

  if (!proj || !kasProj) return null;

  const handleSelesaikan = async () => {
    const ok = await selesaikanProject(projectId, targetKasId);
    if (ok) onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`✅ Selesaikan Project — ${proj.nama}`} size="md">
      <div className="space-y-4">
        <div className="bg-blue-50 rounded-2xl p-4 space-y-2">
          <h3 className="font-bold text-gray-800 text-sm">Ringkasan Akhir Project</h3>
          <div className="space-y-1.5">
            <div className="flex justify-between text-sm"><span className="text-gray-600">💰 Total Nilai Kontrak</span><span className="font-semibold">{formatRupiah(proj.nilai_kontrak)}</span></div>
            <div className="flex justify-between text-sm"><span className="text-gray-600">🏭 Total HPP Realisasi</span><span className="font-semibold text-red-600">-{formatRupiah(proj.hpp_realisasi)}</span></div>
            <div className="flex justify-between text-sm font-bold border-t border-blue-200 pt-2"><span>🏆 Laba Project</span><span className="text-green-600">{formatRupiah(proj.nilai_kontrak - proj.hpp_realisasi)}</span></div>
            <div className="flex justify-between text-sm"><span className="text-gray-600">💵 Sisa Kas Project</span><span className="font-semibold">{formatRupiah(kasProj.saldo)}</span></div>
          </div>
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Transfer Sisa Kas</label>
          <div className="w-full border border-gray-100 bg-gray-50 rounded-xl px-4 py-2.5 text-sm text-gray-600">
            Otomatis ke Kas Bisnis utama melalui jurnal tutup project (<code>project_close</code>).
          </div>
        </div>
        <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-3">
          <p className="text-xs text-yellow-700">⚠️ Sisa kas <strong>{formatRupiah(kasProj.saldo)}</strong> akan dipindahkan dan keuangan project dikunci. Penutupan ditolak bila masih ada piutang, retensi, hutang proyek, atau pinjaman antar-proyek terbuka — selesaikan dulu atau gunakan wizard tutup project di Suite Klasik (persetujuan owner).</p>
        </div>
        <div className="flex gap-3 pt-2">
          <button onClick={onClose} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-600 hover:bg-gray-50">Batal</button>
          <button onClick={handleSelesaikan} disabled={busy} className="flex-1 py-2.5 bg-green-600 text-white rounded-xl text-sm font-semibold hover:bg-green-700 disabled:opacity-60">{busy ? 'Memproses…' : 'Selesaikan Project'}</button>
        </div>
      </div>
    </Modal>
  );
};

// ─────────────────────────────────────────────────────────
// KAS CARD
// ─────────────────────────────────────────────────────────
const KasCard: React.FC<{ kas: KasAkun; highlighted?: boolean }> = ({ kas, highlighted }) => {
  const { project } = useApp();
  const [showMutasi, setShowMutasi] = useState(false);
  const [showTransaksi, setShowTransaksi] = useState(false);
  const [showSelesaikan, setShowSelesaikan] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);

  const proj = kas.jenis === 'project' ? project.find(p => p.id === kas.project_id) : null;
  const statusColor = proj?.status === 'berjalan' ? 'text-blue-600 bg-blue-100' : proj?.status === 'selesai' ? 'text-green-600 bg-green-100' : 'text-yellow-600 bg-yellow-100';
  const statusLabel = proj?.status === 'berjalan' ? '🔵 Berjalan' : proj?.status === 'selesai' ? '✅ Selesai' : '⏸️ Hold';

  return (
    <>
      <div
        id={`kas-card-${kas.id}`}
        className={`bg-white rounded-xl border p-4 shadow-2xs transition-all ${highlighted ? 'border-emerald-500 ring-2 ring-emerald-400/50 bg-emerald-50/20' : kas.jenis === 'project' ? 'border-blue-200/80' : 'border-slate-200'}`}
      >
        <div className="flex items-start justify-between mb-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-lg md:text-xl">{kas.jenis === 'bisnis' ? '🏦' : '📁'}</span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="font-bold text-gray-800 text-sm truncate">{kas.nama_akun}</p>
                {kas.jenis === 'project' && kas.project_id && (
                  <a
                    href={`/app/projects/${kas.project_id}?tab=keuangan`}
                    title="Buka halaman keuangan proyek"
                    className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-blue-600 hover:text-blue-800 shrink-0"
                  >
                    <ExternalLink size={11} /> Buka
                  </a>
                )}
              </div>
              {proj && <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusColor}`}>{statusLabel}</span>}
            </div>
          </div>
          <Badge variant={kas.is_active ? 'success' : 'neutral'} size="sm">{kas.is_active ? 'Aktif' : 'Nonaktif'}</Badge>
        </div>
        <p className="text-lg md:text-xl font-black text-gray-900 mb-1">{formatRupiah(kas.saldo)}</p>
        {proj && (
          <div className="text-xs text-gray-500 mb-3">
            <span>Kontrak: {formatRupiahShort(proj.nilai_kontrak)}</span>
            <span className="mx-2">•</span>
            <span>HPP: {formatRupiahShort(proj.hpp_realisasi)}</span>
          </div>
        )}
        <div className="flex gap-2 mt-3">
          <button onClick={() => setShowMutasi(true)} className="flex-1 flex items-center justify-center gap-1.5 py-2 border border-gray-200 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-50">
            <Eye size={12} /> Mutasi
          </button>
          <button onClick={() => setShowTransaksi(true)} className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-[#1E3A5F] text-white rounded-xl text-xs font-semibold hover:bg-[#16304f]">
            <Plus size={12} /> Transaksi
          </button>
          <button onClick={() => setShowTransfer(true)} title="Transfer antar kas" className="flex items-center justify-center gap-1.5 px-3 py-2 border border-gray-200 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-50">
            <ArrowRightLeft size={12} />
          </button>
          {proj && proj.status === 'berjalan' && (
            <button onClick={() => setShowSelesaikan(true)} className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-green-600 text-white rounded-xl text-xs font-semibold hover:bg-green-700">
              <CheckCircle size={12} /> Selesai
            </button>
          )}
        </div>
      </div>
      <MutasiModal isOpen={showMutasi} onClose={() => setShowMutasi(false)} kasId={kas.id} />
      <TransaksiModal isOpen={showTransaksi} onClose={() => setShowTransaksi(false)} kasId={kas.id} />
      <TransferModal isOpen={showTransfer} onClose={() => setShowTransfer(false)} fromId={kas.id} />
      {proj && <SelesaikanProjectModal isOpen={showSelesaikan} onClose={() => setShowSelesaikan(false)} projectId={proj.id} />}
    </>
  );
};

// ─────────────────────────────────────────────────────────
// ADD PROJECT MODAL
// ─────────────────────────────────────────────────────────
const AddProjectModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
  const { addProject, investor, busy } = useApp();
  const [form, setForm] = useState({ nama: '', klien: '', nilai_kontrak: '', hpp_estimasi: '', tanggal_mulai: new Date().toISOString().slice(0, 10), catatan: '', investor_id: '' });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await addProject({
      nama: form.nama, klien: form.klien,
      nilai_kontrak: Number(form.nilai_kontrak),
      hpp_estimasi: Number(form.hpp_estimasi),
      hpp_realisasi: 0,
      tanggal_mulai: form.tanggal_mulai,
      status: 'berjalan',
      kas_id: '', // will be set in addProject
      investor_ids: form.investor_id ? [form.investor_id] : [],
      catatan: form.catatan,
    });
    if (ok) onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="➕ Tambah Project Baru">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Nama Project</label>
            <input required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" placeholder="Renovasi Gedung A" value={form.nama} onChange={e => setForm(f => ({ ...f, nama: e.target.value }))} />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Nama Klien</label>
            <input required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" placeholder="Pak Budi" value={form.klien} onChange={e => setForm(f => ({ ...f, klien: e.target.value }))} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Nilai Kontrak (Rp)</label>
            <input type="number" required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.nilai_kontrak} onChange={e => setForm(f => ({ ...f, nilai_kontrak: e.target.value }))} />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Estimasi HPP (Rp)</label>
            <input type="number" required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.hpp_estimasi} onChange={e => setForm(f => ({ ...f, hpp_estimasi: e.target.value }))} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Tanggal Mulai</label>
            <input type="date" className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.tanggal_mulai} onChange={e => setForm(f => ({ ...f, tanggal_mulai: e.target.value }))} />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Investor (opsional)</label>
            <select className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={form.investor_id} onChange={e => setForm(f => ({ ...f, investor_id: e.target.value }))}>
              <option value="">Tanpa investor</option>
              {investor.filter(i => i.status_aktif).map(i => <option key={i.id} value={i.id}>{i.nama_investor}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">Catatan</label>
          <textarea className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm h-20 resize-none" value={form.catatan} onChange={e => setForm(f => ({ ...f, catatan: e.target.value }))} />
        </div>
        <div className="flex gap-3 pt-2">
          <button type="button" onClick={onClose} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-600">Batal</button>
          <button type="submit" disabled={busy} className="flex-1 py-2.5 bg-[#1E3A5F] text-white rounded-xl text-sm font-semibold disabled:opacity-60">{busy ? 'Membuat…' : 'Buat Project'}</button>
        </div>
      </form>
    </Modal>
  );
};

// ─────────────────────────────────────────────────────────
// KAS PAGE
// ─────────────────────────────────────────────────────────
const Kas: React.FC = () => {
  const { kasAkun, totalKasBisnis, totalKasProject, pageFocus, clearPageFocus } = useApp();
  const [showAddKas, setShowAddKas] = useState(false);
  const [showAddProject, setShowAddProject] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [tab, setTab] = useState<'bisnis' | 'project'>('bisnis');
  const [highlightedKasId, setHighlightedKasId] = useState<string | null>(null);

  useEffect(() => {
    if (pageFocus?.page !== 'kas') return;
    if (pageFocus.subTab === 'bisnis' || pageFocus.subTab === 'project') {
      setTab(pageFocus.subTab);
    }
    if (pageFocus.itemId) {
      const target = kasAkun.find(k => k.id === pageFocus.itemId);
      if (target) setTab(target.jenis);
      setHighlightedKasId(pageFocus.itemId);
      setTimeout(() => {
        document.getElementById(`kas-card-${pageFocus.itemId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
    }
    clearPageFocus();
  }, [pageFocus, kasAkun, clearPageFocus]);

  const kasBisnis = kasAkun.filter(k => k.jenis === 'bisnis');
  const kasProject = kasAkun.filter(k => k.jenis === 'project');

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg md:text-xl font-black text-gray-900">💰 Kas & Akun</h1>
          <p className="text-gray-500 text-sm">Kelola semua rekening dan dompet bisnis Anda</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button onClick={() => setShowTransfer(true)} className="flex items-center gap-2 px-4 py-2.5 border-2 border-gray-200 text-gray-600 rounded-xl text-sm font-semibold hover:bg-gray-50">
            <ArrowRightLeft size={16} /> Transfer
          </button>
          <button onClick={() => setShowAddProject(true)} className="flex items-center gap-2 px-4 py-2.5 border-2 border-[#1E3A5F] text-[#1E3A5F] rounded-xl text-sm font-semibold hover:bg-blue-50">
            <Plus size={16} /> Project Baru
          </button>
          <button onClick={() => setShowAddKas(true)} className="flex items-center gap-2 px-4 py-2.5 bg-[#1E3A5F] text-white rounded-xl text-sm font-semibold hover:bg-[#16304f]">
            <Plus size={16} /> Akun Kas
          </button>
        </div>
      </div>

      {/* Total Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="bg-gradient-to-br from-blue-500 to-blue-700 rounded-2xl p-4 text-white col-span-2 lg:col-span-1">
          <p className="text-white/80 text-sm font-medium">Total Semua Kas</p>
          <p className="text-lg md:text-xl font-black">{formatRupiah(totalKasBisnis + totalKasProject)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 p-4">
          <p className="text-gray-500 text-xs font-medium">🏦 Kas Bisnis</p>
          <p className="text-xl font-bold text-gray-900">{formatRupiah(totalKasBisnis)}</p>
          <p className="text-xs text-gray-400">{kasBisnis.length} akun aktif</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 p-4">
          <p className="text-gray-500 text-xs font-medium">📁 Kas Project</p>
          <p className="text-xl font-bold text-gray-900">{formatRupiah(totalKasProject)}</p>
          <p className="text-xs text-gray-400">{kasProject.filter(k => k.is_active).length} project aktif</p>
        </div>
      </div>

      {/* Tab */}
      <div className="flex gap-1 bg-gray-100 rounded-xl p-1 w-fit">
        {(['bisnis', 'project'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-5 py-2 rounded-lg text-sm font-semibold transition-all capitalize ${tab === t ? 'bg-white shadow-sm text-[#1E3A5F]' : 'text-gray-500'}`}>
            {t === 'bisnis' ? '🏦 Kas Bisnis' : '📁 Kas Project'}
          </button>
        ))}
      </div>

      {/* Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {(tab === 'bisnis' ? kasBisnis : kasProject).map(kas => (
          <KasCard key={kas.id} kas={kas} highlighted={highlightedKasId === kas.id} />
        ))}
      </div>

      <AddKasModal isOpen={showAddKas} onClose={() => setShowAddKas(false)} />
      <AddProjectModal isOpen={showAddProject} onClose={() => setShowAddProject(false)} />
      <TransferModal isOpen={showTransfer} onClose={() => setShowTransfer(false)} />
    </div>
  );
};

export default Kas;
