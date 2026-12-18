import React, { useEffect, useMemo, useState } from 'react';
import { Plus, AlertTriangle, CheckCircle, ChevronRight, Clock } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatRupiah, formatTanggal } from '../utils/format';
import Modal from '../components/ui/Modal';
import Badge from '../components/ui/Badge';
import CounterpartySelect from '../../../components/finance-v2/CounterpartySelect';
import {
  counterpartyKindLabel,
  type CounterpartyOption,
} from '../../../services/financeV2/counterpartyService';
import type { PartyDebtSummaryRow } from '../../../services/financeV2/partyLedgerService';

type DebtTabKind = 'piutang' | 'hutang';

function statusBadge(status: PartyDebtSummaryRow['derivedStatus'] | string) {
  switch (status) {
    case 'paid':
    case 'lunas':
      return <Badge variant="success">Lunas</Badge>;
    case 'partial':
      return <Badge variant="info">Sebagian</Badge>;
    case 'overdue':
      return <Badge variant="danger">Jatuh Tempo</Badge>;
    default:
      return <Badge variant="warning">Belum Dibayar</Badge>;
  }
}

const SubjectDetailModal: React.FC<{
  summary: PartyDebtSummaryRow | null;
  onClose: () => void;
}> = ({ summary, onClose }) => {
  const {
    piutang,
    hutangDagang,
    hutangPajak,
    hutangLainnya,
    payablePayments,
    receivablePayments,
    kasAkun,
    lunaskanPiutang,
    bayarHutangDagang,
    bayarHutangLain,
    busy,
  } = useApp();

  const [payItemId, setPayItemId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payKasId, setPayKasId] = useState('');
  const [payError, setPayError] = useState<string | null>(null);

  const activeKas = kasAkun.filter(k => k.is_active);
  useEffect(() => {
    setPayItemId(null);
    setPayAmount('');
    setPayError(null);
    setPayKasId(activeKas.find(k => k.jenis === 'bisnis')?.id || activeKas[0]?.id || '');
  }, [summary?.partyId, summary?.debtType]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!summary) return null;

  const isPiutang = summary.debtType === 'piutang';

  // Items matching this counterparty (by party_id when linked, or fallback normalized name)
  const items = isPiutang
    ? piutang
        .filter(p => p.party_id === summary.partyId || p.nama_peminjam.trim().toLowerCase() === summary.partyName.trim().toLowerCase())
        .map(p => ({
          id: p.id,
          title: p.catatan || `Tagihan ${p.nama_peminjam}`,
          date: p.tanggal_pinjam,
          dueDate: p.tanggal_jatuh_tempo,
          principal: p.pokok ?? p.jumlah,
          paid: p.dibayar ?? 0,
          remaining: Math.max(0, p.jumlah),
          status: p.status === 'lunas' ? 'paid' : (p.dibayar ?? 0) > 0 ? 'partial' : 'open',
          kind: 'piutang' as const,
        }))
    : [
        ...hutangDagang
          .filter(h => h.party_id === summary.partyId || h.nama_kreditur.trim().toLowerCase() === summary.partyName.trim().toLowerCase())
          .map(h => ({
            id: h.id,
            title: h.catatan || `Hutang ${h.nama_kreditur}`,
            date: h.tanggal_hutang,
            dueDate: h.jatuh_tempo,
            principal: h.pokok ?? h.jumlah,
            paid: h.dibayar ?? 0,
            remaining: Math.max(0, h.jumlah),
            status: h.status === 'lunas' ? 'paid' : (h.dibayar ?? 0) > 0 ? 'partial' : 'open',
            kind: 'dagang' as const,
          })),
        ...hutangPajak
          .filter(h => h.party_id === summary.partyId || `${h.jenis_pajak} (${h.periode})`.trim().toLowerCase() === summary.partyName.trim().toLowerCase())
          .map(h => ({
            id: h.id,
            title: `${h.jenis_pajak} (${h.periode})`,
            date: h.periode,
            dueDate: h.periode,
            principal: h.pokok ?? h.jumlah,
            paid: h.dibayar ?? 0,
            remaining: Math.max(0, h.jumlah),
            status: h.status === 'sudah_bayar' ? 'paid' : (h.dibayar ?? 0) > 0 ? 'partial' : 'open',
            kind: 'lain' as const,
          })),
        ...hutangLainnya
          .filter(h => h.party_id === summary.partyId || h.nama_pemberi_pinjaman.trim().toLowerCase() === summary.partyName.trim().toLowerCase())
          .map(h => ({
            id: h.id,
            title: `Pinjaman ${h.nama_pemberi_pinjaman}`,
            date: h.tanggal_pinjam,
            dueDate: h.jatuh_tempo,
            principal: h.jumlah,
            paid: h.dibayar ?? Math.max(0, h.jumlah - h.sisa_hutang),
            remaining: Math.max(0, h.sisa_hutang),
            status: h.status === 'lunas' ? 'paid' : (h.dibayar ?? 0) > 0 ? 'partial' : 'open',
            kind: 'lain' as const,
          })),
      ];

  const itemIds = new Set(items.map(i => i.id));
  const payments = (isPiutang ? receivablePayments : payablePayments).filter(pm => itemIds.has(pm.debt_id));

  const handleSubmitPay = async (item: typeof items[number]) => {
    const amt = Math.round(Number(payAmount) || 0);
    if (amt <= 0) {
      setPayError('Nominal pembayaran harus lebih dari 0.');
      return;
    }
    if (amt > item.remaining + 0.01) {
      setPayError(`Pembayaran (${formatRupiah(amt)}) melebihi sisa (${formatRupiah(item.remaining)}).`);
      return;
    }
    if (!payKasId) {
      setPayError('Pilih sumber/tujuan kas terlebih dahulu.');
      return;
    }
    setPayError(null);
    const ok = isPiutang
      ? await lunaskanPiutang(item.id, payKasId, amt)
      : item.kind === 'dagang'
        ? await bayarHutangDagang(item.id, payKasId, amt)
        : await bayarHutangLain(item.id, payKasId, amt);
    if (ok) {
      setPayItemId(null);
      setPayAmount('');
    }
  };

  return (
    <Modal isOpen={true} onClose={onClose} title={`Rincian ${isPiutang ? 'Piutang' : 'Hutang'} — ${summary.partyName}`} size="lg">
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
            <p className="text-[11px] text-slate-500">Total Pokok</p>
            <p className="text-sm font-bold text-slate-900 tabular-nums">{formatRupiah(summary.totalPrincipal)}</p>
          </div>
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
            <p className="text-[11px] text-emerald-700">Total Dibayar</p>
            <p className="text-sm font-bold text-emerald-800 tabular-nums">{formatRupiah(summary.totalPaid)}</p>
          </div>
          <div className={`rounded-xl border p-3 ${isPiutang ? 'bg-blue-50 border-blue-200' : 'bg-rose-50 border-rose-200'}`}>
            <p className="text-[11px] text-slate-600">Sisa Saldo</p>
            <p className={`text-sm font-black tabular-nums ${isPiutang ? 'text-blue-800' : 'text-rose-700'}`}>
              {formatRupiah(summary.remaining)}
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">Daftar Tagihan / Kewajiban ({items.length})</h4>
          {items.length === 0 && <p className="text-xs text-slate-500">Tidak ada item terbuka pada filter ini.</p>}
          {items.map(it => (
            <div key={it.id} className="rounded-xl border border-slate-200 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-slate-900">{it.title}</p>
                  <p className="text-[11px] text-slate-500">
                    Tanggal: {formatTanggal(it.date)} · Jatuh tempo: {it.dueDate ? formatTanggal(it.dueDate) : '—'}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-bold text-slate-900 tabular-nums">Sisa {formatRupiah(it.remaining)}</p>
                  <div className="mt-0.5 flex items-center justify-end gap-2">
                    {statusBadge(it.status)}
                    {it.remaining > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPayItemId(it.id);
                          setPayAmount(String(Math.round(it.remaining)));
                          setPayError(null);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#1E3A5F] text-white text-[11px] font-semibold hover:bg-[#16304f]"
                      >
                        Catat Pembayaran
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {payItemId === it.id && (
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-2">
                  <div className="grid sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">Nominal Pembayaran (maks {formatRupiah(it.remaining)})</label>
                      <input
                        type="number"
                        min={1}
                        max={it.remaining}
                        value={payAmount}
                        onChange={e => { setPayAmount(e.target.value); setPayError(null); }}
                        className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">{isPiutang ? 'Masuk ke Kas' : 'Dibayar dari Kas'}</label>
                      <select
                        value={payKasId}
                        onChange={e => setPayKasId(e.target.value)}
                        className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-sm"
                      >
                        {activeKas.map(k => (
                          <option key={k.id} value={k.id}>{k.nama_akun} ({formatRupiah(k.saldo)})</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  {payError && <p className="text-xs font-semibold text-rose-700">{payError}</p>}
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setPayItemId(null)} className="px-3 py-1.5 rounded-lg border text-xs font-semibold text-slate-600">Batal</button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSubmitPay(it)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {busy ? 'Memposting Jurnal...' : 'Simpan Pembayaran'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">Riwayat Pembayaran ({payments.length})</h4>
          {payments.length === 0 ? (
            <p className="text-xs text-slate-500">Belum ada pembayaran tercatat untuk subjek ini.</p>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {payments.map(pm => {
                const kas = kasAkun.find(k => k.id === pm.kas_account_id);
                return (
                  <div key={pm.id} className="px-3 py-2 flex items-center justify-between text-xs bg-white">
                    <div>
                      <p className="font-semibold text-slate-800">{formatTanggal(pm.payment_date)}</p>
                      <p className="text-[11px] text-slate-500">{kas?.nama_akun || 'Kas Perusahaan'}{pm.notes ? ` · ${pm.notes}` : ''}</p>
                    </div>
                    <span className="font-bold text-emerald-700 tabular-nums">{formatRupiah(pm.amount)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};

const PiutangHutang: React.FC = () => {
  const {
    orgId,
    pageFocus,
    clearPageFocus,
    partyDebtSummary,
    counterparties,
    kasAkun,
    addPiutang,
    addHutangDagang,
    totalPiutang,
    totalHutangDagang,
    totalHutangPajak,
    totalHutangLainnya,
    busy,
    refresh,
  } = useApp();

  const [tab, setTab] = useState<DebtTabKind>('piutang');
  const [selectedSummary, setSelectedSummary] = useState<PartyDebtSummaryRow | null>(null);
  const [showAdd, setShowAdd] = useState(false);

  // Add form state (strict counterparty selection — NO free text!)
  const [selectedParty, setSelectedParty] = useState<CounterpartyOption | null>(null);
  const [hutangCategory, setHutangCategory] = useState<'dagang' | 'pajak' | 'lain'>('dagang');
  const [contraMode, setContraMode] = useState<'accrual' | 'kas'>('accrual');
  const [kasId, setKasId] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [formErr, setFormErr] = useState<string | null>(null);

  useEffect(() => {
    if (pageFocus?.page !== 'piutang-hutang') return;
    if (pageFocus.subTab === 'piutang' || pageFocus.subTab === 'hutang') {
      setTab(pageFocus.subTab);
    }
    clearPageFocus();
  }, [pageFocus, clearPageFocus]);

  const activeKas = kasAkun.filter(k => k.is_active);
  useEffect(() => {
    if (!kasId && activeKas.length > 0) {
      setKasId(activeKas.find(k => k.jenis === 'bisnis')?.id || activeKas[0].id);
    }
  }, [activeKas, kasId]);

  const rows = useMemo(
    () => partyDebtSummary.filter(r => r.debtType === tab),
    [partyDebtSummary, tab],
  );

  const agingTotals = useMemo(() => {
    return rows.reduce(
      (acc, r) => ({
        remaining: acc.remaining + r.remaining,
        current: acc.current + r.aging.current,
        d1_30: acc.d1_30 + r.aging.d1_30,
        d31_60: acc.d31_60 + r.aging.d31_60,
        d61_90: acc.d61_90 + r.aging.d61_90,
        over90: acc.over90 + r.aging.over90,
      }),
      { remaining: 0, current: 0, d1_30: 0, d31_60: 0, d61_90: 0, over90: 0 },
    );
  }, [rows]);

  const totalHutang = totalHutangDagang + totalHutangPajak + totalHutangLainnya;

  const handleOpenAdd = () => {
    setSelectedParty(null);
    setContraMode('accrual');
    setAmount('');
    setDueDate('');
    setNotes('');
    setFormErr(null);
    setShowAdd(true);
  };

  const handleSubmitAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedParty) {
      setFormErr('Subjek wajib dipilih dari dropdown (atau tambahkan via "Lainnya (pihak luar)").');
      return;
    }
    const amt = Math.round(Number(amount) || 0);
    if (amt <= 0) {
      setFormErr('Nominal harus lebih dari 0.');
      return;
    }
    setFormErr(null);
    let ok = false;
    if (tab === 'piutang') {
      ok = await addPiutang({
        nama_peminjam: selectedParty.displayName,
        jenis: selectedParty.kind === 'proyek' ? 'project' : selectedParty.kind === 'karyawan' || selectedParty.kind === 'pemilik' ? 'orang' : 'instansi',
        jumlah: amt,
        tanggal_pinjam: new Date().toISOString().slice(0, 10),
        tanggal_jatuh_tempo: dueDate,
        status: 'belum_lunas',
        catatan: notes,
        party_id: selectedParty.id,
        party_kind: selectedParty.kind,
        contra_account_type: contraMode === 'kas' ? 'kas' : 'pendapatan_proyek',
        kas_id: contraMode === 'kas' ? kasId : undefined,
        project_id: selectedParty.sourceTable === 'planner_projects' && selectedParty.sourceId ? selectedParty.sourceId : undefined,
      });
    } else {
      ok = await addHutangDagang(
        {
          nama_kreditur: selectedParty.displayName,
          jumlah: amt,
          tanggal_hutang: new Date().toISOString().slice(0, 10),
          jatuh_tempo: dueDate,
          status: 'belum_lunas',
          catatan: notes,
          party_id: selectedParty.id,
          party_kind: selectedParty.kind,
          contra_account_type: contraMode === 'kas' ? 'kas' : 'beban_opex',
          kas_id: contraMode === 'kas' ? kasId : undefined,
          project_id: selectedParty.sourceTable === 'planner_projects' && selectedParty.sourceId ? selectedParty.sourceId : undefined,
        },
        hutangCategory,
      );
    }
    if (ok) {
      setShowAdd(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg md:text-xl font-black text-gray-900">Piutang &amp; Hutang Per Subjek</h1>
          <p className="text-gray-500 text-xs sm:text-sm">
            Setiap transaksi wajib memilih subjek (counterparty) resmi dan otomatis memposting jurnal seimbang ke neraca.
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenAdd}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#1E3A5F] text-white rounded-xl text-xs sm:text-sm font-semibold hover:bg-[#16304f]"
        >
          <Plus size={15} /> {tab === 'piutang' ? 'Catat Piutang' : 'Catat Hutang'}
        </button>
      </div>

      {/* Tab & Totals */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 bg-gray-100 rounded-xl p-1 w-fit">
          <button
            type="button"
            onClick={() => setTab('piutang')}
            className={`px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all ${tab === 'piutang' ? 'bg-white shadow-sm text-blue-700' : 'text-gray-500'}`}
          >
            Piutang ({formatRupiah(totalPiutang)})
          </button>
          <button
            type="button"
            onClick={() => setTab('hutang')}
            className={`px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all ${tab === 'hutang' ? 'bg-white shadow-sm text-rose-700' : 'text-gray-500'}`}
          >
            Hutang ({formatRupiah(totalHutang)})
          </button>
        </div>
      </div>

      {/* Ringkasan Umur (Aging) & Total */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div className={`rounded-xl p-3 text-white ${tab === 'piutang' ? 'bg-blue-600' : 'bg-rose-600'}`}>
          <p className="text-[11px] opacity-85">Total Sisa {tab === 'piutang' ? 'Piutang' : 'Hutang'}</p>
          <p className="text-sm sm:text-base font-black tabular-nums">{formatRupiah(agingTotals.remaining)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-[11px] text-slate-500 flex items-center gap-1"><Clock size={11} /> Belum Jatuh Tempo</p>
          <p className="text-sm font-bold text-slate-900 tabular-nums">{formatRupiah(agingTotals.current)}</p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
          <p className="text-[11px] text-amber-800">Telat 1–30 Hari</p>
          <p className="text-sm font-bold text-amber-950 tabular-nums">{formatRupiah(agingTotals.d1_30)}</p>
        </div>
        <div className="rounded-xl border border-orange-200 bg-orange-50/60 p-3">
          <p className="text-[11px] text-orange-800">Telat 31–60 Hari</p>
          <p className="text-sm font-bold text-orange-950 tabular-nums">{formatRupiah(agingTotals.d31_60)}</p>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3">
          <p className="text-[11px] text-rose-800">Telat 61–90 Hari</p>
          <p className="text-sm font-bold text-rose-950 tabular-nums">{formatRupiah(agingTotals.d61_90)}</p>
        </div>
        <div className="rounded-xl border border-rose-300 bg-rose-100/70 p-3">
          <p className="text-[11px] text-rose-900 font-semibold">Telat &gt; 90 Hari</p>
          <p className="text-sm font-bold text-rose-950 tabular-nums">{formatRupiah(agingTotals.over90)}</p>
        </div>
      </div>

      {/* Daftar Ringkas Per Subjek */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Ringkasan {tab === 'piutang' ? 'Piutang' : 'Hutang'} Dikelompokkan Per Subjek ({rows.length} Subjek)
          </h2>
          <span className="text-[11px] text-slate-500">Klik baris untuk melihat rincian &amp; catat pembayaran</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-2.5 text-left font-bold">Subjek</th>
                <th className="px-3 py-2.5 text-center font-bold">Kategori</th>
                <th className="px-3 py-2.5 text-right font-bold">Pokok</th>
                <th className="px-3 py-2.5 text-right font-bold">Dibayar</th>
                <th className="px-3 py-2.5 text-right font-bold">Sisa</th>
                <th className="px-3 py-2.5 text-center font-bold">Status</th>
                <th className="px-3 py-2.5 text-center font-bold">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map(r => (
                <tr
                  key={`${r.debtType}:${r.partyId}`}
                  onClick={() => setSelectedSummary(r)}
                  className="hover:bg-slate-50 cursor-pointer transition-colors"
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      {r.derivedStatus === 'overdue' && <AlertTriangle size={14} className="text-rose-500 shrink-0" />}
                      {r.derivedStatus === 'paid' && <CheckCircle size={14} className="text-emerald-500 shrink-0" />}
                      <div>
                        <p className="font-bold text-slate-900">{r.partyName}</p>
                        <p className="text-[11px] text-slate-500">
                          {r.itemCount} catatan{r.earliestDueDate ? ` · Jatuh tempo ${formatTanggal(r.earliestDueDate)}` : ''}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-center">
                    <div className="inline-flex flex-col items-center gap-0.5">
                      <Badge variant="neutral">{counterpartyKindLabel(r.partyKind)}</Badge>
                      {r.needsReview && <span className="text-[10px] font-semibold text-amber-700">Perlu Ditinjau</span>}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-slate-700">{formatRupiah(r.totalPrincipal)}</td>
                  <td className="px-3 py-3 text-right tabular-nums text-emerald-700">{formatRupiah(r.totalPaid)}</td>
                  <td className={`px-3 py-3 text-right font-bold tabular-nums ${tab === 'piutang' ? 'text-blue-700' : 'text-rose-700'}`}>
                    {formatRupiah(r.remaining)}
                  </td>
                  <td className="px-3 py-3 text-center">{statusBadge(r.derivedStatus)}</td>
                  <td className="px-3 py-3 text-center">
                    <ChevronRight size={15} className="inline text-slate-400" />
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Belum ada catatan {tab} untuk subjek mana pun.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Modal (NO free text — CounterpartySelect mandatory) */}
      <Modal isOpen={showAdd} onClose={() => setShowAdd(false)} title={tab === 'piutang' ? 'Catat Piutang Baru' : 'Catat Hutang Baru'}>
        <form onSubmit={handleSubmitAdd} className="space-y-3.5">
          {orgId && (
            <CounterpartySelect
              orgId={orgId}
              options={counterparties}
              value={selectedParty?.id || ''}
              onChange={setSelectedParty}
              onExternalCreated={() => { void refresh(); }}
              label="Subjek (Dari Data Master / Pihak Luar)"
            />
          )}

          {tab === 'hutang' && (
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Jenis Hutang</label>
              <select
                value={hutangCategory}
                onChange={e => setHutangCategory(e.target.value as 'dagang' | 'pajak' | 'lain')}
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
              >
                <option value="dagang">Hutang Dagang / Supplier</option>
                <option value="pajak">Hutang Pajak</option>
                <option value="lain">Hutang Pemilik / Pinjaman Lainnya</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">
              {tab === 'hutang' ? 'Sumber Timbulnya Hutang (Jurnal Otomatis)' : 'Sumber Timbulnya Piutang (Jurnal Otomatis)'}
            </label>
            <select
              value={contraMode}
              onChange={e => setContraMode(e.target.value as 'accrual' | 'kas')}
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
            >
              {tab === 'hutang' ? (
                <>
                  <option value="accrual">Pembelian Material / Beban Operasional (Dr Beban / Cr Hutang)</option>
                  <option value="kas">Menerima Uang / Pinjaman Masuk ke Kas (Dr Kas / Cr Hutang)</option>
                </>
              ) : (
                <>
                  <option value="accrual">Tagihan Pekerjaan / Pendapatan (Dr Piutang / Cr Pendapatan)</option>
                  <option value="kas">Uang Keluar dari Kas / Kasbon (Dr Piutang / Cr Kas)</option>
                </>
              )}
            </select>
          </div>

          {contraMode === 'kas' && (
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Akun Kas</label>
              <select
                value={kasId}
                onChange={e => setKasId(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
              >
                {activeKas.map(k => (
                  <option key={k.id} value={k.id}>{k.nama_akun} ({formatRupiah(k.saldo)})</option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Nominal (Rp)</label>
            <input
              type="number"
              min={1}
              required
              value={amount}
              onChange={e => setAmount(e.target.value)}
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Jatuh Tempo</label>
              <input
                type="date"
                value={dueDate}
                onChange={e => setDueDate(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Catatan</label>
              <input
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Keterangan singkat"
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
              />
            </div>
          </div>

          {formErr && <p className="text-xs font-semibold text-rose-700">{formErr}</p>}

          <div className="flex gap-3 pt-1">
            <button type="button" onClick={() => setShowAdd(false)} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-600">Batal</button>
            <button type="submit" disabled={busy} className="flex-1 py-2.5 bg-[#1E3A5F] text-white rounded-xl text-sm font-semibold disabled:opacity-60">
              {busy ? 'Memposting Jurnal...' : 'Simpan & Posting Jurnal'}
            </button>
          </div>
        </form>
      </Modal>

      <SubjectDetailModal summary={selectedSummary} onClose={() => setSelectedSummary(null)} />
    </div>
  );
};

export default PiutangHutang;
