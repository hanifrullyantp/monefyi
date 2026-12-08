import React, { useState } from 'react';
import { Plus, ChevronDown, ChevronUp, Save, Trash2 } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid } from 'recharts';
import { useApp } from '../context/AppContext';
import { formatRupiah, formatRupiahShort, formatTanggal, getBulanOptions } from '../utils/format';
import Modal from '../components/ui/Modal';
import Badge from '../components/ui/Badge';

const Operasional: React.FC = () => {
  const { posBiaya, addPosBiaya, realisasiPosBiaya, kasAkun, addToast } = useApp();
  const [bulanFilter, setBulanFilter] = useState(() => new Date().toISOString().slice(0, 7));
  const [showAddPos, setShowAddPos] = useState(false);
  const [showRealisasi, setShowRealisasi] = useState<string | null>(null);
  const [expandedPos, setExpandedPos] = useState<string | null>(null);
  const [formPos, setFormPos] = useState({ nama: '', icon: '💼', anggaran: '' });
  const [formRealisasi, setFormRealisasi] = useState({ jumlah: '', kas_id: '', tanggal: new Date().toISOString().slice(0, 10), catatan: '' });

  // Template State (Local Storage persistent)
  const [templates, setTemplates] = useState<{ id: string; name: string; items: any[] }[]>(() => {
    const saved = localStorage.getItem('budget_templates');
    return saved ? JSON.parse(saved) : [];
  });

  const kasBisnis = kasAkun.filter(k => k.jenis === 'bisnis' && k.is_active);
  const bulanOptions = getBulanOptions();

  const posBulanIni = posBiaya.filter(p => p.bulan === bulanFilter);
  const totalAnggaran = posBulanIni.reduce((s, p) => s + p.anggaran, 0);
  const totalRealisasi = posBulanIni.reduce((s, p) => s + p.realisasi, 0);
  const pctTotal = totalAnggaran > 0 ? (totalRealisasi / totalAnggaran) * 100 : 0;
  const selisih = totalAnggaran - totalRealisasi;

  const handleAddPos = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await addPosBiaya({ nama: formPos.nama, icon: formPos.icon, anggaran: Number(formPos.anggaran), realisasi: 0, bulan: bulanFilter });
    if (!ok) return;
    setFormPos({ nama: '', icon: '💼', anggaran: '' });
    setShowAddPos(false);
  };

  const handleRealisasi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showRealisasi || !formRealisasi.kas_id) return;
    const ok = await realisasiPosBiaya(showRealisasi, Number(formRealisasi.jumlah), formRealisasi.kas_id, formRealisasi.tanggal, formRealisasi.catatan);
    if (!ok) return;
    setFormRealisasi({ jumlah: '', kas_id: '', tanggal: new Date().toISOString().slice(0, 10), catatan: '' });
    setShowRealisasi(null);
  };

  const handleSaveTemplate = () => {
    if (posBulanIni.length === 0) {
      addToast('error', 'Belum ada pos biaya untuk dijadikan template');
      return;
    }
    const name = prompt("Masukkan nama template budgeting ini:");
    if (!name) return;
    
    const newTemplate = {
      id: Date.now().toString(),
      name,
      items: posBulanIni.map(({ nama, icon, anggaran }) => ({ nama, icon, anggaran }))
    };
    
    const updated = [...templates, newTemplate];
    setTemplates(updated);
    localStorage.setItem('budget_templates', JSON.stringify(updated));
    addToast('success', `Template "${name}" berhasil disimpan`);
  };

  const applyTemplate = async (templateId: string) => {
    const template = templates.find(t => t.id === templateId);
    if (!template) return;
    
    for (const item of template.items) {
      if (!posBulanIni.find(x => x.nama === item.nama)) {
        await addPosBiaya({ ...item, realisasi: 0, bulan: bulanFilter });
      }
    }
    addToast('success', `Template "${template.name}" diterapkan ke ${bulanFilter}`);
  };

  const deleteTemplate = (id: string) => {
    if (!confirm("Hapus template ini?")) return;
    const updated = templates.filter(t => t.id !== id);
    setTemplates(updated);
    localStorage.setItem('budget_templates', JSON.stringify(updated));
    addToast('info', 'Template dihapus');
  };

  // Data untuk grafik perbandingan
  const chartData = bulanOptions.slice(0, 5).map(b => {
    const pos = posBiaya.filter(p => p.bulan === b.value);
    return {
      bulan: b.label.split(' ')[0],
      anggaran: pos.reduce((s, p) => s + p.anggaran, 0),
      realisasi: pos.reduce((s, p) => s + p.realisasi, 0),
    };
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const fmtTooltip = (v: any) => [formatRupiah(Number(v))];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-lg md:text-xl font-black text-gray-900 uppercase">🏢 Budgeting Operasional</h1>
          <p className="text-gray-500 text-sm font-medium">Perencanaan Anggaran & Monitoring Realisasi</p>
        </div>
        <div className="flex gap-2 flex-wrap items-center">
          {templates.length > 0 && (
            <div className="flex items-center gap-2">
              <select 
                className="border-2 border-emerald-100 rounded-xl px-3 py-2 text-xs font-black bg-white outline-none focus:border-emerald-500 transition-all text-emerald-700"
                onChange={(e) => applyTemplate(e.target.value)}
                defaultValue=""
              >
                <option value="" disabled>Pilih Template...</option>
                {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <button 
                onClick={() => {
                  const select = document.querySelector('select[defaultValue=""]') as HTMLSelectElement;
                  if (select && select.value) deleteTemplate(select.value);
                }}
                className="p-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                title="Hapus template terpilih"
              >
                <Trash2 size={16} />
              </button>
            </div>
          )}
          <select className="border border-gray-200 rounded-xl px-4 py-2.5 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            value={bulanFilter} onChange={e => setBulanFilter(e.target.value)}>
            {bulanOptions.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}
          </select>
          <button onClick={handleSaveTemplate} className="flex items-center gap-2 px-4 py-2.5 bg-emerald-50 text-emerald-700 border-2 border-emerald-100 rounded-xl text-sm font-black hover:bg-emerald-100 transition-all">
            <Save size={16} /> Simpan Template
          </button>
          <button onClick={() => setShowAddPos(true)} className="flex items-center gap-2 px-4 py-2.5 bg-[#1E3A5F] text-white rounded-xl text-sm font-black shadow-lg shadow-blue-900/20">
            <Plus size={16} /> Tambah Pos
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-gradient-to-br from-blue-500 to-blue-600 rounded-2xl p-4 text-white">
          <p className="text-xs opacity-80">Total Anggaran</p>
          <p className="text-xl font-black">{formatRupiahShort(totalAnggaran)}</p>
        </div>
        <div className="bg-gradient-to-br from-green-500 to-green-600 rounded-2xl p-4 text-white">
          <p className="text-xs opacity-80">Sudah Direalisasi</p>
          <p className="text-xl font-black">{formatRupiahShort(totalRealisasi)}</p>
        </div>
        <div className={`bg-gradient-to-br rounded-2xl p-4 text-white ${selisih >= 0 ? 'from-emerald-500 to-emerald-600' : 'from-red-500 to-red-600'}`}>
          <p className="text-xs opacity-80">{selisih >= 0 ? 'Sisa Anggaran' : 'Over Budget'}</p>
          <p className="text-xl font-black">{formatRupiahShort(Math.abs(selisih))}</p>
        </div>
        <div className={`rounded-2xl p-4 ${pctTotal >= 100 ? 'bg-red-50 border-2 border-red-200' : pctTotal >= 80 ? 'bg-yellow-50 border-2 border-yellow-200' : 'bg-green-50 border-2 border-green-200'}`}>
          <p className="text-xs text-gray-500">Progress Realisasi</p>
          <p className={`text-lg md:text-xl font-black ${pctTotal >= 100 ? 'text-red-600' : pctTotal >= 80 ? 'text-yellow-600' : 'text-green-600'}`}>{pctTotal.toFixed(0)}%</p>
        </div>
      </div>

      {/* Tabel Anggaran */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-bold text-gray-600">Pos Biaya</th>
                <th className="px-4 py-3 text-right text-xs font-bold text-gray-600">Anggaran</th>
                <th className="px-4 py-3 text-right text-xs font-bold text-gray-600">Realisasi</th>
                <th className="px-4 py-3 text-right text-xs font-bold text-gray-600">Selisih</th>
                <th className="px-4 py-3 text-center text-xs font-bold text-gray-600">Progress</th>
                <th className="px-4 py-3 text-center text-xs font-bold text-gray-600">Status</th>
                <th className="px-4 py-3 text-center text-xs font-bold text-gray-600">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {posBulanIni.map(p => {
                const pct = p.anggaran > 0 ? (p.realisasi / p.anggaran) * 100 : 0;
                const sel = p.anggaran - p.realisasi;
                const isDone = pct >= 100;
                const isPending = pct === 0;
                const isExpanded = expandedPos === p.id;

                return (
                  <React.Fragment key={p.id}>
                    <tr className="hover:bg-gray-50 cursor-pointer" onClick={() => setExpandedPos(isExpanded ? null : p.id)}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="text-lg">{p.icon}</span>
                          <span className="font-semibold text-gray-800">{p.nama}</span>
                          {isExpanded ? <ChevronUp size={14} className="text-gray-400" /> : <ChevronDown size={14} className="text-gray-400" />}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-gray-700">{formatRupiah(p.anggaran)}</td>
                      <td className="px-4 py-3 text-right font-semibold text-gray-800">{formatRupiah(p.realisasi)}</td>
                      <td className={`px-4 py-3 text-right font-semibold ${sel >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                        {sel >= 0 ? '+' : ''}{formatRupiah(sel)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
                            <div className={`h-full rounded-full ${isDone ? 'bg-green-500' : pct > 80 ? 'bg-yellow-500' : 'bg-blue-500'}`} style={{ width: `${Math.min(100, pct)}%` }} />
                          </div>
                          <span className="text-xs text-gray-500 w-8 text-right">{pct.toFixed(0)}%</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <Badge variant={isDone ? 'success' : isPending ? 'neutral' : 'warning'}>
                          {isDone ? '✅' : isPending ? '⏳' : '🔄'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-center" onClick={e => e.stopPropagation()}>
                        <button onClick={() => { setShowRealisasi(p.id); setFormRealisasi({ jumlah: '', kas_id: kasBisnis[0]?.id || '', tanggal: new Date().toISOString().slice(0, 10), catatan: '' }); }}
                          className="px-3 py-1.5 bg-blue-100 text-blue-700 rounded-lg text-xs font-semibold hover:bg-blue-200">Catat Bayar</button>
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr>
                        <td colSpan={7} className="px-6 pb-4 bg-blue-50/30">
                          <div className="pt-3">
                            <p className="text-xs font-bold text-gray-600 mb-2">📋 Riwayat Pembayaran:</p>
                            {p.pembayaran.length === 0 ? (
                              <p className="text-xs text-gray-400">Belum ada pembayaran</p>
                            ) : (
                              <div className="space-y-1.5">
                                {p.pembayaran.map(pay => (
                                  <div key={pay.id} className="flex items-center justify-between bg-white rounded-lg px-3 py-2 text-xs">
                                    <span className="text-gray-600">{formatTanggal(pay.tanggal)} — {pay.catatan}</span>
                                    <span className="font-bold text-gray-800">{formatRupiah(pay.jumlah)}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
              {posBulanIni.length === 0 && (
                <tr><td colSpan={7} className="text-center py-12 text-gray-400">
                  <p className="text-sm">Belum ada pos biaya untuk bulan ini</p>
                  <p className="text-xs mt-1">Klik "Tambah Pos" atau terapkan template budget untuk memulai</p>
                </td></tr>
              )}
            </tbody>
            {posBulanIni.length > 0 && (
              <tfoot>
                <tr className="bg-gray-100 font-bold border-t-2 border-gray-200">
                  <td className="px-4 py-3 text-gray-800">TOTAL</td>
                  <td className="px-4 py-3 text-right text-gray-800">{formatRupiah(totalAnggaran)}</td>
                  <td className="px-4 py-3 text-right text-gray-800">{formatRupiah(totalRealisasi)}</td>
                  <td className={`px-4 py-3 text-right ${selisih >= 0 ? 'text-green-600' : 'text-red-600'}`}>{selisih >= 0 ? '+' : ''}{formatRupiah(selisih)}</td>
                  <td className="px-4 py-3" colSpan={3}>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-3 bg-gray-200 rounded-full overflow-hidden">
                        <div className={`h-full rounded-full ${pctTotal >= 100 ? 'bg-red-500' : 'bg-green-500'}`} style={{ width: `${Math.min(100, pctTotal)}%` }} />
                      </div>
                      <span className="text-sm font-bold text-gray-700">{pctTotal.toFixed(0)}%</span>
                    </div>
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Chart Perbandingan Multi Bulan */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5">
        <h3 className="font-bold text-gray-800 mb-4">📊 Perbandingan Anggaran vs Realisasi (5 Bulan Terakhir)</h3>
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={chartData} margin={{ top: 5, right: 5, bottom: 5, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis dataKey="bulan" tick={{ fontSize: 11 }} />
            <YAxis tickFormatter={v => `${(v / 1000000).toFixed(0)}jt`} tick={{ fontSize: 10 }} />
            <Tooltip formatter={fmtTooltip} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <Bar dataKey="anggaran" name="Anggaran" fill="#3B82F6" radius={[4, 4, 0, 0]} />
            <Bar dataKey="realisasi" name="Realisasi" fill="#10B981" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Modal Tambah Pos */}
      <Modal isOpen={showAddPos} onClose={() => setShowAddPos(false)} title="➕ Tambah Pos Biaya" size="sm">
        <form onSubmit={handleAddPos} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Icon Emoji</label>
              <input className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={formPos.icon} onChange={e => setFormPos(f => ({ ...f, icon: e.target.value }))} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Nama Pos</label>
              <input required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" placeholder="Gaji, Sewa, Listrik..." value={formPos.nama} onChange={e => setFormPos(f => ({ ...f, nama: e.target.value }))} />
            </div>
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Anggaran (Rp)</label>
            <input type="number" required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={formPos.anggaran} onChange={e => setFormPos(f => ({ ...f, anggaran: e.target.value }))} />
          </div>
          <div className="flex gap-3">
            <button type="button" onClick={() => setShowAddPos(false)} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-600">Batal</button>
            <button type="submit" className="flex-1 py-2.5 bg-[#1E3A5F] text-white rounded-xl text-sm font-semibold">Simpan</button>
          </div>
        </form>
      </Modal>

      {/* Modal Catat Realisasi */}
      <Modal isOpen={!!showRealisasi} onClose={() => setShowRealisasi(null)} title="💳 Catat Realisasi Pembayaran" size="sm">
        <form onSubmit={handleRealisasi} className="space-y-4">
          {showRealisasi && (() => {
            const pos = posBiaya.find(p => p.id === showRealisasi);
            return pos ? (
              <>
                <div className="bg-blue-50 rounded-xl p-3">
                  <p className="font-semibold text-gray-800">{pos.icon} {pos.nama}</p>
                  <p className="text-xs text-gray-500">Anggaran: {formatRupiah(pos.anggaran)} | Sudah: {formatRupiah(pos.realisasi)}</p>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Jumlah Bayar (Rp)</label>
                  <input type="number" required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={formRealisasi.jumlah} onChange={e => setFormRealisasi(f => ({ ...f, jumlah: e.target.value }))} />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Bayar dari Kas</label>
                  <select required className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={formRealisasi.kas_id} onChange={e => setFormRealisasi(f => ({ ...f, kas_id: e.target.value }))}>
                    <option value="">Pilih akun kas</option>
                    {kasBisnis.map(k => <option key={k.id} value={k.id}>{k.nama_akun}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Tanggal Bayar</label>
                  <input type="date" className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={formRealisasi.tanggal} onChange={e => setFormRealisasi(f => ({ ...f, tanggal: e.target.value }))} />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Keterangan</label>
                  <input className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" value={formRealisasi.catatan} onChange={e => setFormRealisasi(f => ({ ...f, catatan: e.target.value }))} />
                </div>
                <div className="flex gap-3">
                  <button type="button" onClick={() => setShowRealisasi(null)} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-600">Batal</button>
                  <button type="submit" className="flex-1 py-2.5 bg-green-600 text-white rounded-xl text-sm font-semibold">Catat Pembayaran</button>
                </div>
              </>
            ) : null;
          })()}
        </form>
      </Modal>
    </div>
  );
};

export default Operasional;
