import React, { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import { 
  Table as TableIcon, LayoutList, Plus, 
  Download, Upload, Search, Columns, 
  X, ChevronRight, Send, Undo2
} from 'lucide-react';
import { AgGridReact } from 'ag-grid-react';
import { 
  ColDef, 
  GridReadyEvent, 
  GridApi, 
  CellValueChangedEvent,
  ICellRendererParams,
  ValueFormatterParams,
  SelectionChangedEvent
} from 'ag-grid-community';
import { useApp } from '../context/AppContext';
import { formatRupiah, formatTanggal, formatRupiahShort } from '../utils/format';
import type { Transaction } from '../types';
import * as XLSX from 'xlsx';
import { POSTABLE_CATEGORY_IDS, categoryIdFromLabel } from '../data/categories';

// ─────────────────────────────────────────────────────────
// AG GRID CUSTOM RENDERERS
// ─────────────────────────────────────────────────────────
const StatusBadge = ({ status }: { status: Transaction['status'] }) => {
  const colors = {
    aktif: 'bg-green-100 text-green-700',
    pending: 'bg-yellow-100 text-yellow-700',
    batal: 'bg-red-100 text-red-700 line-through'
  };
  return (
    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${colors[status] || ''}`}>
      {status === 'aktif' ? '✓ Terposting' : status === 'pending' ? 'Draft' : 'Dibalik'}
    </span>
  );
};

const StatusRenderer = (params: ICellRendererParams) => {
  return params.value ? <StatusBadge status={params.value as Transaction['status']} /> : null;
};

const KategoriRenderer = (params: ICellRendererParams) => {
  const categories = params.context?.categories || [];
  const cat = categories.find((c: any) => c.id === params.value);
  if (!cat) return params.value;
  return (
    <div className="flex items-center gap-1.5 h-full">
       <span className="text-xs">{cat.icon}</span>
       <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold text-white`} style={{ backgroundColor: cat.warna }}>
         {cat.nama}
       </span>
    </div>
  );
};

// ─────────────────────────────────────────────────────────
// SUB-COMPONENT: SLIDE-OVER TRANSACTION FORM
// ─────────────────────────────────────────────────────────
const TransactionForm = ({ isOpen, onClose, trx, onSave, onReverse }: {
  isOpen: boolean;
  onClose: () => void;
  trx: Transaction | null;
  onSave: (t: Transaction) => Promise<boolean> | boolean;
  onReverse?: (t: Transaction) => Promise<boolean>;
}) => {
  const { categories, kasAkun, project, loadRapItems, busy } = useApp();
  const blank = (): Partial<Transaction> => ({
    tanggal: new Date().toISOString().split('T')[0],
    keterangan: '',
    kategori_id: 'cat-7',
    akun_kas_id: kasAkun.find(k => k.jenis === 'bisnis' && k.is_active)?.id || kasAkun[0]?.id || '',
    jumlah_masuk: 0,
    jumlah_keluar: 0,
    jenis: 'keluar',
    status: 'pending',
  });
  const [form, setForm] = useState<Partial<Transaction>>(trx || blank());
  const [rapItems, setRapItems] = useState<{ id: string; name: string; type: string }[]>([]);

  useEffect(() => { if (isOpen) setForm(trx || blank()); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [isOpen, trx]);
  useEffect(() => {
    let cancelled = false;
    if (form.project_id) loadRapItems(form.project_id).then(r => { if (!cancelled) setRapItems(r); });
    else setRapItems([]);
    return () => { cancelled = true; };
  }, [form.project_id, loadRapItems]);

  if (!isOpen) return null;

  const posted = Boolean(trx && trx.status !== 'pending');
  const isMasuk = form.jenis === 'masuk';
  const catOptions = categories.filter(c => POSTABLE_CATEGORY_IDS.has(c.id) && (c.jenis === (isMasuk ? 'masuk' : 'keluar') || c.jenis === 'keduanya'));
  const projectCostCat = ['cat-3', 'cat-4', 'cat-15'].includes(form.kategori_id || '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (posted) return;
    const ok = await onSave({ ...form, id: trx?.id || 'draft-' + Date.now() } as Transaction);
    if (ok) onClose();
  };

  const inputCls = 'w-full border border-slate-200 rounded-xl px-3 py-2 font-semibold text-xs outline-none focus:border-emerald-500 disabled:bg-slate-50 disabled:text-slate-500';

  return (
    <div className="fixed inset-0 z-[100] flex justify-end">
       <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
       <div className="relative w-full max-w-md bg-white h-screen shadow-xl flex flex-col animate-in slide-in-from-right duration-200">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
             <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-tight">
               {posted ? 'Detail Transaksi (Terposting)' : trx ? 'Edit Draft' : 'Tambah Transaksi'}
             </h2>
             <button onClick={onClose} className="p-1.5 hover:bg-slate-100 rounded-lg transition-colors"><X size={18} className="text-slate-400" /></button>
          </div>
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 space-y-3">
             {posted && (
               <div className="rounded-xl bg-blue-50 border border-blue-100 p-2.5 text-xs text-blue-800">
                 Transaksi sudah terposting di buku besar (jurnal <span className="font-mono font-bold">{trx?.no_referensi}</span>, tipe <b>{trx?.reference_type || 'manual'}</b>).
                 Jurnal tidak dapat diedit — koreksi dilakukan dengan <b>jurnal pembalik</b> lalu catat ulang.
               </div>
             )}
             <div className="flex bg-slate-100 rounded-xl p-1">
                <button type="button" disabled={posted} onClick={() => setForm(f => ({ ...f, jenis: 'masuk', jumlah_masuk: f.jumlah_keluar || f.jumlah_masuk || 0, jumlah_keluar: 0, kategori_id: 'cat-1' }))} className={`flex-1 py-2 rounded-lg text-[11px] font-bold uppercase transition-all ${isMasuk ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-500'}`}>💚 Masuk</button>
                <button type="button" disabled={posted} onClick={() => setForm(f => ({ ...f, jenis: 'keluar', jumlah_keluar: f.jumlah_masuk || f.jumlah_keluar || 0, jumlah_masuk: 0, kategori_id: 'cat-7' }))} className={`flex-1 py-2 rounded-lg text-[11px] font-bold uppercase transition-all ${!isMasuk ? 'bg-red-600 text-white shadow-xs' : 'text-slate-500'}`}>❤️ Keluar</button>
             </div>

             <div className="space-y-3">
                <div className="space-y-1">
                   <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Tanggal</label>
                   <input type="date" disabled={posted} className={inputCls} value={form.tanggal} onChange={e => setForm(f => ({ ...f, tanggal: e.target.value }))} />
                </div>
                <div className="space-y-1">
                   <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Keterangan</label>
                   <textarea disabled={posted} required className={`${inputCls} h-20 resize-none`} value={form.keterangan} onChange={e => setForm(f => ({ ...f, keterangan: e.target.value }))} placeholder="Pembelian material..." />
                </div>
                <div className="space-y-1">
                   <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Jumlah (Rp)</label>
                   <input type="number" min={1} disabled={posted} className={`${inputCls} font-extrabold text-sm tabular-nums`} value={isMasuk ? form.jumlah_masuk : form.jumlah_keluar} onChange={e => setForm(f => ({ ...f, [isMasuk ? 'jumlah_masuk' : 'jumlah_keluar']: Number(e.target.value) }))} />
                </div>
                <div className="grid grid-cols-2 gap-4">
                   <div className="space-y-1">
                      <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Kategori</label>
                      <select disabled={posted} className={`${inputCls} text-xs`} value={form.kategori_id} onChange={e => setForm(f => ({ ...f, kategori_id: e.target.value }))}>
                        {(posted ? categories : catOptions).map(c => <option key={c.id} value={c.id}>{c.icon} {c.nama}</option>)}
                      </select>
                   </div>
                   <div className="space-y-1">
                      <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Akun Kas</label>
                      <select disabled={posted} className={`${inputCls} text-xs`} value={form.akun_kas_id} onChange={e => setForm(f => ({ ...f, akun_kas_id: e.target.value }))}>
                        {kasAkun.map(k => <option key={k.id} value={k.id}>{k.nama_akun}</option>)}
                      </select>
                   </div>
                </div>
                <div className="space-y-1">
                   <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Project (opsional)</label>
                   <select disabled={posted} className={`${inputCls} text-xs`} value={form.project_id || ''} onChange={e => setForm(f => ({ ...f, project_id: e.target.value || undefined, rap_item_id: undefined }))}>
                     <option value="">— Tanpa project (kas bisnis) —</option>
                     {project.filter(p => p.status !== 'selesai').map(p => <option key={p.id} value={p.id}>{p.nama}</option>)}
                   </select>
                   {form.project_id && !posted && (
                     <p className="text-[11px] text-blue-600">
                       {isMasuk && form.kategori_id === 'cat-1'
                         ? 'Dicatat sebagai pemasukan proyek (termin) → Kas Proyek otomatis.'
                         : projectCostCat
                           ? 'Dicatat sebagai realisasi biaya proyek → Kas Proyek & HPP sesuai item RAP.'
                           : 'Jurnal manual dengan dimensi project.'}
                     </p>
                   )}
                </div>
                {form.project_id && projectCostCat && !posted && (
                  <div className="space-y-1">
                     <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Item RAP (disarankan)</label>
                     <select className={`${inputCls} text-xs`} value={form.rap_item_id || ''} onChange={e => setForm(f => ({ ...f, rap_item_id: e.target.value || undefined }))}>
                       <option value="">— Tanpa item RAP (HPP perlu review) —</option>
                       {rapItems.map(r => <option key={r.id} value={r.id}>{r.name} · {r.type}</option>)}
                     </select>
                  </div>
                )}
             </div>
          </form>
          <div className="px-4 py-3 border-t border-slate-100 bg-slate-50 flex gap-3">
             <button type="button" onClick={onClose} className="flex-1 py-2.5 bg-white border border-slate-200 text-slate-600 rounded-xl font-bold text-xs uppercase hover:bg-slate-100 transition-colors">Tutup</button>
             {posted ? (
               trx?.reversible && onReverse ? (
                 <button disabled={busy} onClick={async () => { if (trx && window.confirm('Posting jurnal pembalik untuk transaksi ini?')) { const ok = await onReverse(trx); if (ok) onClose(); } }} className="flex-1 py-2.5 bg-red-600 text-white rounded-xl font-bold text-xs uppercase hover:bg-red-700 transition-colors disabled:opacity-60">
                   <span className="inline-flex items-center gap-1.5"><Undo2 size={14} /> Jurnal Pembalik</span>
                 </button>
               ) : (
                 <span className="flex-1 py-2.5 text-center text-[10px] font-bold text-slate-400 uppercase">{trx?.status === 'batal' ? 'Sudah dibalik' : 'Dikelola di modul asal'}</span>
               )
             ) : (
               <button disabled={busy} onClick={handleSubmit} className="flex-1 py-2.5 bg-emerald-600 text-white rounded-xl font-bold text-xs uppercase hover:bg-emerald-700 transition-colors disabled:opacity-60">
                 {busy ? 'Memposting…' : trx ? 'Simpan Draft' : 'Posting ke Buku Besar'}
               </button>
             )}
          </div>
       </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────
// MAIN TRANSACTION PAGE
// ─────────────────────────────────────────────────────────
const Transaksi: React.FC = () => {
  const { transactions, postTransaction, reverseTransaction, categories, kasAkun, project, addToast, busy, dataSource } = useApp();
  const [viewMode, setViewMode] = useState<'grid' | 'form' | 'card'>('grid');
  const [searchText, setSearchText] = useState('');
  const [selectedRows, setSelectedRows] = useState<Transaction[]>([]);
  const [drafts, setDrafts] = useState<Transaction[]>([]);
  const gridApiRef = useRef<GridApi | null>(null);
  const defaultKasId = kasAkun.find(k => k.jenis === 'bisnis' && k.is_active)?.id || kasAkun[0]?.id || '';

  const rows = useMemo(() => [...drafts, ...transactions], [drafts, transactions]);

  // Computed totals for footer (draft & batal tidak dihitung)
  const summary = useMemo(() => {
    const data = (selectedRows.length > 0 ? selectedRows : rows).filter(t => t.status === 'aktif');
    const masuk = data.reduce((s, t) => s + (t.jumlah_masuk || 0), 0);
    const keluar = data.reduce((s, t) => s + (t.jumlah_keluar || 0), 0);
    return {
      masuk,
      keluar,
      bersih: masuk - keluar,
      count: data.length
    };
  }, [rows, selectedRows]);

  const isDraft = (p: { data?: Transaction }) => p.data?.status === 'pending';

  // AG Grid Column Definitions
  const columnDefs = useMemo<ColDef[]>(() => [
    {
      headerName: '#',
      valueGetter: 'node.rowIndex + 1',
      width: 52,
      pinned: 'left',
      suppressMovable: true,
      editable: false,
      cellClass: 'bg-gray-50 text-gray-400 font-bold text-xs'
    },
    {
      field: 'tanggal',
      headerName: 'TANGGAL',
      width: 115,
      editable: isDraft,
      sortable: true,
      filter: 'agDateColumnFilter',
      valueFormatter: (p: ValueFormatterParams) => p.value ? formatTanggal(p.value) : ''
    },
    {
      field: 'keterangan',
      headerName: 'KETERANGAN',
      minWidth: 230,
      flex: 1,
      editable: isDraft,
      filter: 'agTextColumnFilter',
      cellEditor: 'agLargeTextCellEditor',
      cellEditorParams: { maxLength: 200 }
    },
    {
      field: 'kategori_id',
      headerName: 'KATEGORI',
      width: 195,
      editable: isDraft,
      cellRenderer: KategoriRenderer,
      cellEditor: 'agSelectCellEditor',
      cellEditorParams: {
        values: categories.filter(c => POSTABLE_CATEGORY_IDS.has(c.id)).map(c => c.id),
        formatValue: (v: string) => categories.find(c => c.id === v)?.nama || v
      }
    },
    {
      field: 'akun_kas_id',
      headerName: 'AKUN KAS',
      width: 170,
      editable: isDraft,
      cellEditor: 'agSelectCellEditor',
      cellEditorParams: {
        values: kasAkun.map(k => k.id),
        formatValue: (v: string) => kasAkun.find(k => k.id === v)?.nama_akun || v
      },
      valueFormatter: (p: ValueFormatterParams) => kasAkun.find(k => k.id === p.value)?.nama_akun || p.value
    },
    {
      field: 'project_id',
      headerName: 'PROJECT',
      width: 150,
      editable: isDraft,
      cellEditor: 'agSelectCellEditor',
      cellEditorParams: {
        values: ['', ...project.map(p => p.id)],
        formatValue: (v: string) => project.find(p => p.id === v)?.nama || '—'
      },
      valueFormatter: (p: ValueFormatterParams) => project.find(x => x.id === p.value)?.nama || ''
    },
    {
      field: 'jumlah_masuk',
      headerName: 'KAS MASUK',
      width: 135,
      editable: isDraft,
      cellClass: 'text-green-700 font-bold tabular-nums',
      valueParser: p => Number(p.newValue) || 0,
      valueFormatter: (p: ValueFormatterParams) => p.value ? formatRupiah(p.value) : ''
    },
    {
      field: 'jumlah_keluar',
      headerName: 'KAS KELUAR',
      width: 135,
      editable: isDraft,
      cellClass: 'text-red-600 font-bold tabular-nums',
      valueParser: p => Number(p.newValue) || 0,
      valueFormatter: (p: ValueFormatterParams) => p.value ? formatRupiah(p.value) : ''
    },
    {
      field: 'no_referensi',
      headerName: 'JURNAL',
      width: 100,
      editable: false,
      cellClass: 'font-mono text-[11px] text-gray-500'
    },
    {
      field: 'status',
      headerName: 'STATUS',
      width: 112,
      editable: false,
      cellRenderer: StatusRenderer,
    }
  ], [categories, kasAkun, project]);

  const onGridReady = (params: GridReadyEvent) => {
    gridApiRef.current = params.api;
  };

  const onCellValueChanged = useCallback((event: CellValueChangedEvent) => {
    const t = event.data as Transaction;
    if (t.status !== 'pending') return;
    const jenis: Transaction['jenis'] = (t.jumlah_masuk || 0) > 0 ? 'masuk' : 'keluar';
    setDrafts(prev => prev.map(x => x.id === t.id ? { ...t, jenis, project_id: t.project_id || undefined } : x));
  }, []);

  const onSelectionChanged = (event: SelectionChangedEvent) => {
    setSelectedRows(event.api.getSelectedRows());
  };

  const newDraft = (partial?: Partial<Transaction>): Transaction => ({
    id: 'draft-' + Date.now() + Math.random().toString(36).slice(2, 6),
    tanggal: new Date().toISOString().split('T')[0],
    keterangan: '',
    kategori_id: 'cat-7',
    akun_kas_id: defaultKasId,
    jumlah_masuk: 0,
    jumlah_keluar: 0,
    jenis: 'keluar',
    status: 'pending',
    created_by: 'Draft',
    ...partial,
  });

  const addRow = () => {
    setDrafts(prev => [newDraft({ keterangan: 'Transaksi baru...' }), ...prev]);
    addToast('info', 'Baris draft ditambahkan. Edit sel lalu klik "Posting Draft".');
  };

  /** Posting draft terpilih (atau semua draft) satu per satu ke buku besar. */
  const postDrafts = async () => {
    const selectedDrafts = selectedRows.filter(r => r.status === 'pending');
    const targets = selectedDrafts.length > 0 ? selectedDrafts : drafts;
    const valid = targets.filter(t => t.keterangan.trim() && ((t.jumlah_masuk || 0) > 0) !== ((t.jumlah_keluar || 0) > 0));
    if (valid.length === 0) {
      addToast('warning', 'Tidak ada draft valid. Isi keterangan dan salah satu nominal (masuk ATAU keluar).');
      return;
    }
    let posted = 0;
    for (const t of valid) {
      const ok = await postTransaction(t);
      if (!ok) break;
      posted += 1;
      setDrafts(prev => prev.filter(x => x.id !== t.id));
    }
    if (posted > 0) addToast('success', `${posted} draft diposting ke buku besar`);
  };

  const reverseSelected = async () => {
    const targets = selectedRows.filter(r => r.reversible);
    if (targets.length === 0) {
      addToast('warning', 'Pilih transaksi manual/transfer yang sudah terposting untuk dibalik.');
      return;
    }
    if (!window.confirm(`Posting ${targets.length} jurnal pembalik?`)) return;
    const seen = new Set<string>();
    for (const t of targets) {
      if (!t.journal_id || seen.has(t.journal_id)) continue;
      seen.add(t.journal_id);
      const ok = await reverseTransaction(t);
      if (!ok) break;
    }
  };

  const exportToExcel = () => {
    const ws = XLSX.utils.json_to_sheet(rows.map(t => ({
      tanggal: t.tanggal,
      keterangan: t.keterangan,
      kategori: categories.find(c => c.id === t.kategori_id)?.nama || t.kategori_id,
      akun_kas: kasAkun.find(k => k.id === t.akun_kas_id)?.nama_akun || t.akun_kas_id,
      project: project.find(p => p.id === t.project_id)?.nama || '',
      jumlah_masuk: t.jumlah_masuk,
      jumlah_keluar: t.jumlah_keluar,
      status: t.status,
      jurnal: t.journal_id || '',
    })));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Transaksi");
    XLSX.writeFile(wb, `Transaksi_Froyek_${new Date().toISOString().split('T')[0]}.xlsx`);
    addToast('success', 'Export Excel berhasil');
  };

  const importFromExcel = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      const bstr = evt.target?.result;
      const wb = XLSX.read(bstr, { type: 'binary' });
      const wsname = wb.SheetNames[0];
      const ws = wb.Sheets[wsname];
      const data = XLSX.utils.sheet_to_json(ws) as Record<string, unknown>[];

      const findCat = (label: unknown, jenis: 'masuk' | 'keluar') => {
        const l = String(label || '').toLowerCase();
        const exact = categories.find(c => c.nama.toLowerCase() === l || c.id === l);
        return exact?.id || categoryIdFromLabel(l, jenis);
      };
      const findKas = (label: unknown) => kasAkun.find(k => k.nama_akun.toLowerCase() === String(label || '').toLowerCase())?.id || defaultKasId;

      const importedTrx: Transaction[] = data.map((item) => {
        const masuk = Number(item.jumlah_masuk) || 0;
        const keluar = Number(item.jumlah_keluar) || 0;
        const jenis = masuk > 0 ? 'masuk' as const : 'keluar' as const;
        return newDraft({
          tanggal: String(item.tanggal || new Date().toISOString().split('T')[0]).slice(0, 10),
          keterangan: String(item.keterangan || 'Imported Transaction'),
          kategori_id: findCat(item.kategori, jenis),
          akun_kas_id: findKas(item.akun_kas),
          jumlah_masuk: masuk,
          jumlah_keluar: keluar,
          jenis,
          created_by: 'Import',
        });
      });

      setDrafts(prev => [...importedTrx, ...prev]);
      addToast('success', `${importedTrx.length} baris diimport sebagai DRAFT — periksa lalu klik "Posting Draft".`);
    };
    reader.readAsBinaryString(file);
    e.target.value = '';
  };

  const [showDrawer, setShowDrawer] = useState(false);
  const [editingTrx, setEditingTrx] = useState<Transaction | null>(null);
  const [quickInput, setQuickInput] = useState({ ket: '', amt: '', type: 'keluar' as 'masuk' | 'keluar' });

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(quickInput.amt);
    if (!quickInput.ket || !amount) {
      addToast('error', 'Keterangan dan jumlah wajib diisi');
      return;
    }
    if (!defaultKasId) {
      addToast('error', 'Belum ada akun kas. Buat akun kas di menu Kas.');
      return;
    }

    const newTrx = newDraft({
      keterangan: quickInput.ket,
      kategori_id: categoryIdFromLabel(quickInput.ket, quickInput.type) === 'cat-16'
        ? (quickInput.type === 'masuk' ? 'cat-2' : 'cat-7')
        : categoryIdFromLabel(quickInput.ket, quickInput.type),
      jumlah_masuk: quickInput.type === 'masuk' ? amount : 0,
      jumlah_keluar: quickInput.type === 'keluar' ? amount : 0,
      jenis: quickInput.type,
    });

    const ok = await postTransaction(newTrx);
    if (ok) setQuickInput({ ket: '', amt: '', type: 'keluar' });
  };

  return (
    <div className="flex flex-col h-full space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
           <h1 className="text-sm md:text-base font-extrabold text-slate-900 uppercase tracking-tight">Manajemen Transaksi</h1>
           <p className="text-[11px] text-slate-500 font-medium">Tabel &amp; mutasi buku besar F1 · {dataSource === 'database' ? 'tersinkron database' : 'data contoh'}</p>
        </div>
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
           <button type="button" onClick={() => setViewMode('grid')} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all ${viewMode === 'grid' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'}`}>
              <TableIcon size={13} /> Tabel Grid
           </button>
           <button type="button" onClick={() => setViewMode('card')} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all ${viewMode === 'card' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'}`}>
              <LayoutList size={13} /> Kartu
           </button>
        </div>
      </div>

      {/* QUICK INPUT BAR */}
      <form onSubmit={handleQuickAdd} className="bg-white rounded-xl p-2 border border-slate-200 shadow-xs flex items-center gap-2">
         <div className="flex bg-slate-100 rounded-lg p-0.5 shrink-0">
            <button type="button" onClick={() => setQuickInput(s => ({ ...s, type: 'masuk' }))} className={`px-3 py-1.5 rounded-md text-[10px] font-bold uppercase transition-all ${quickInput.type === 'masuk' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'}`}>Masuk</button>
            <button type="button" onClick={() => setQuickInput(s => ({ ...s, type: 'keluar' }))} className={`px-3 py-1.5 rounded-md text-[10px] font-bold uppercase transition-all ${quickInput.type === 'keluar' ? 'bg-red-600 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'}`}>Keluar</button>
         </div>
         <input
           placeholder="Catat cepat: keterangan transaksi..."
           className="flex-1 bg-transparent border-none px-2 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 outline-none font-medium"
           value={quickInput.ket}
           onChange={e => setQuickInput(s => ({ ...s, ket: e.target.value }))}
         />
         <div className="relative w-32 md:w-44 shrink-0">
            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-[11px] font-bold">Rp</span>
            <input
              type="number"
              placeholder="0"
              className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-300 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:bg-white font-bold tabular-nums"
              value={quickInput.amt}
              onChange={e => setQuickInput(s => ({ ...s, amt: e.target.value }))}
            />
         </div>
         <button type="submit" disabled={busy} className="hidden sm:flex items-center px-3.5 py-1.5 bg-emerald-600 text-white rounded-lg font-bold text-[11px] uppercase hover:bg-emerald-700 transition-colors disabled:opacity-60">
            {busy ? 'Memposting…' : '+ Simpan'}
         </button>
         <button type="submit" disabled={busy} className="sm:hidden p-1.5 bg-emerald-600 text-white rounded-lg">
            <Plus size={16} />
         </button>
      </form>

      {/* TOOLBAR */}
      <div className="bg-white rounded-xl border border-slate-200 p-2.5 shadow-xs flex items-center justify-between flex-wrap gap-2">
         <div className="flex items-center gap-1.5 flex-wrap">
            <button type="button" onClick={() => { setEditingTrx(null); setShowDrawer(true); }} className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white rounded-lg font-bold text-[11px] hover:bg-blue-700 transition-colors">
               <Plus size={13} /> Form Detail
            </button>
            <button type="button" onClick={addRow} className="flex items-center gap-1.5 px-3 py-1.5 border border-blue-200 text-blue-700 rounded-lg font-bold text-[11px] hover:bg-blue-50 transition-colors">
               + Baris Draft
            </button>
            <button type="button" onClick={() => void postDrafts()} disabled={busy || drafts.length === 0} className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white rounded-lg font-bold text-[11px] hover:bg-emerald-700 transition-colors disabled:opacity-40">
               <Send size={13} /> Posting Draft ({drafts.length})
            </button>
            <button type="button" onClick={() => void reverseSelected()} disabled={busy || !selectedRows.some(r => r.reversible)} className="flex items-center gap-1.5 px-3 py-1.5 border border-red-200 text-red-600 rounded-lg font-bold text-[11px] hover:bg-red-50 transition-colors disabled:opacity-40">
               <Undo2 size={13} /> Balik Jurnal
            </button>
            <div className="h-5 w-[1px] bg-slate-200 mx-1 hidden sm:block" />
            <div className="relative">
               <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" size={13} />
               <input
                 placeholder="Cari transaksi..."
                 className="pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs w-52 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                 value={searchText}
                 onChange={(e) => setSearchText(e.target.value)}
               />
            </div>
         </div>
         <div className="flex items-center gap-1.5">
            <button type="button" onClick={exportToExcel} className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 text-slate-700 rounded-lg font-bold text-[11px] hover:bg-slate-50 transition-colors">
               <Download size={13} /> Export
            </button>
            <label className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 text-slate-700 rounded-lg font-bold text-[11px] hover:bg-slate-50 transition-colors cursor-pointer">
               <Upload size={13} /> Import
               <input type="file" className="hidden" accept=".xlsx,.xls,.csv" onChange={importFromExcel} />
            </label>
         </div>
      </div>

      {/* GRID CONTAINER */}
      <div className="flex-1 bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden flex flex-col relative">
        {viewMode === 'grid' ? (
          <div className="ag-theme-quartz w-full font-sans overflow-hidden" style={{ height: '480px', minHeight: '420px' }}>
            <AgGridReact
              rowData={rows}
              getRowId={p => p.data.id}
              columnDefs={columnDefs}
              onGridReady={onGridReady}
              rowSelection={{ mode: 'multiRow', checkboxes: true, headerCheckbox: true }}
              onSelectionChanged={onSelectionChanged}
              onCellValueChanged={onCellValueChanged}
              quickFilterText={searchText}
              headerHeight={38}
              rowHeight={40}
              context={{ categories }}
              defaultColDef={{
                resizable: true,
                sortable: true,
                filter: true,
                minWidth: 85,
                editable: false
              }}
              getRowClass={p => p.data?.status === 'pending' ? 'bg-amber-50/60' : p.data?.status === 'batal' ? 'opacity-60' : ''}
              domLayout="normal"
              undoRedoCellEditing={true}
              undoRedoCellEditingLimit={20}
              animateRows={true}
              pagination={true}
              paginationPageSize={20}
              paginationPageSizeSelector={[20, 50, 100]}
            />
          </div>
        ) : (
          <div className="p-3.5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 overflow-y-auto max-h-[520px]">
             {rows.filter(t => t.keterangan.toLowerCase().includes(searchText.toLowerCase())).map(t => {
               const cat = categories.find(c => c.id === t.kategori_id);
               const kas = kasAkun.find(k => k.id === t.akun_kas_id);
               return (
                  <div key={t.id} onClick={() => { setEditingTrx(t); setShowDrawer(true); }} className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 hover:bg-white hover:border-emerald-300 transition-all group cursor-pointer">
                     <div className="flex justify-between items-start mb-2">
                        <div className="flex items-center gap-2 min-w-0">
                           <div className="w-7 h-7 rounded-lg bg-white flex items-center justify-center text-xs border border-slate-100 shrink-0">{cat?.icon}</div>
                           <div className="min-w-0">
                              <p className="text-[10px] font-bold text-slate-400">{formatTanggal(t.tanggal)}</p>
                              <p className="text-[10px] font-bold text-blue-600 truncate">{kas?.nama_akun}</p>
                           </div>
                        </div>
                        <StatusBadge status={t.status} />
                     </div>
                     <h4 className="font-semibold text-slate-800 text-xs mb-3 leading-snug line-clamp-2 min-h-[32px]">{t.keterangan}</h4>
                     <div className="flex justify-between items-end border-t border-slate-200/70 pt-2.5">
                        <div>
                           <p className="text-[10px] text-slate-400">{cat?.nama}</p>
                           <p className={`text-sm font-extrabold tabular-nums ${t.jumlah_masuk > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                              {t.jumlah_masuk > 0 ? '+' : '-'}{formatRupiahShort(t.jumlah_masuk || t.jumlah_keluar)}
                           </p>
                        </div>
                        <div className="flex items-center gap-1 text-emerald-600 opacity-0 group-hover:opacity-100 transition-opacity">
                           <span className="text-[10px] font-bold uppercase">{t.status === 'pending' ? 'Edit' : 'Detail'}</span>
                           <ChevronRight size={13} />
                        </div>
                     </div>
                  </div>
               );
             })}
          </div>
        )}

        {/* Slide-over Component */}
        <TransactionForm
          isOpen={showDrawer}
          onClose={() => setShowDrawer(false)}
          trx={editingTrx}
          onReverse={reverseTransaction}
          onSave={async (t) => {
            if (editingTrx && editingTrx.status === 'pending') {
              const jenis: Transaction['jenis'] = (t.jumlah_masuk || 0) > 0 ? 'masuk' : 'keluar';
              setDrafts(prev => prev.map(x => x.id === t.id ? { ...t, jenis, status: 'pending' } : x));
              addToast('success', 'Draft diperbarui');
              return true;
            }
            return postTransaction({ ...t, status: 'pending' });
          }}
        />
      </div>

      {/* STICKY FOOTER */}
      <div className="bg-slate-900 rounded-xl px-4 py-3 text-white flex flex-wrap items-center justify-between gap-3 shadow-xs">
         <div className="flex flex-wrap items-center gap-4">
            <div className="space-y-0.5 border-r border-white/10 pr-4">
               <p className="text-[9px] font-bold text-blue-400 uppercase tracking-wider">Transaksi Aktif (tanpa draft &amp; dibalik)</p>
               <p className="text-xs font-bold">{summary.count} {selectedRows.length > 0 ? `(${selectedRows.length} terpilih)` : 'Baris'}</p>
            </div>
            <div className="space-y-0.5">
               <p className="text-[9px] font-bold text-emerald-400 uppercase tracking-wider">Total Masuk</p>
               <p className="text-xs font-bold text-emerald-400 tabular-nums">{formatRupiah(summary.masuk)}</p>
            </div>
            <div className="space-y-0.5">
               <p className="text-[9px] font-bold text-red-400 uppercase tracking-wider">Total Keluar</p>
               <p className="text-xs font-bold text-red-400 tabular-nums">{formatRupiah(summary.keluar)}</p>
            </div>
         </div>
         <div className="text-right">
            <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Saldo Bersih</p>
            <p className={`text-base font-extrabold tabular-nums ${summary.bersih >= 0 ? 'text-blue-400' : 'text-red-400'}`}>
               {formatRupiah(summary.bersih)}
            </p>
         </div>
      </div>
    </div>
  );
};

export default Transaksi;
