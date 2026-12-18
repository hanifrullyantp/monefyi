import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft, CheckCircle2, AlertTriangle, RefreshCw, Sparkles,
  Wallet, Layers, ArrowRightLeft, FileCheck2, Loader2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatRupiah } from '../utils/format';
import {
  buildProjectFundingDraft,
  buildRealCashAdjustmentDraft,
  loadOrphanProjectJournals,
  loadUnsyncedItems,
  postCashAdjustmentDraft,
  postOwnerWithdrawalForCompletedProject,
  postProjectFundingDraft,
  reverseOrphanJournals,
  syncAllUnsyncedTransactions,
  type CashOffsetKind,
  type FundingSourceKind,
  type OrphanProjectJournalItem,
  type UnsyncedTransactionItem,
} from '../data/cleanupWizardService';

interface SnapshotMetrics {
  totalKas: number;
  activeKas: number;
  labaBerjalan: number;
  negativeWalletsCount: number;
  invariantsOk: boolean | null;
}

const RapikanKeuanganWizard: React.FC = () => {
  const {
    orgId,
    userId,
    dataSource,
    kasAkun,
    project,
    cashPosition,
    labaBerjalan,
    invariants,
    refresh,
    selesaikanProject,
    setActivePage,
    addToast,
  } = useApp();

  const [beforeSnap] = useState<SnapshotMetrics>(() => ({
    totalKas: cashPosition.all.totalKas,
    activeKas: cashPosition.active.totalKas,
    labaBerjalan,
    negativeWalletsCount: cashPosition.negativeWallets.length,
    invariantsOk: invariants?.ok ?? null,
  }));

  const kasBisnisList = useMemo(() => kasAkun.filter(k => k.jenis === 'bisnis' && k.is_active), [kasAkun]);
  const [selectedKasId, setSelectedKasId] = useState<string>(() => kasBisnisList[0]?.id ?? '');
  useEffect(() => {
    if (!selectedKasId && kasBisnisList[0]?.id) setSelectedKasId(kasBisnisList[0].id);
  }, [kasBisnisList, selectedKasId]);

  const selectedKas = kasBisnisList.find(k => k.id === selectedKasId) ?? kasBisnisList[0];
  const [realCashInput, setRealCashInput] = useState<string>('');
  const [cutOffDate, setCutOffDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [offsetKind, setOffsetKind] = useState<CashOffsetKind>('modal_disetor');
  const [postingStep1, setPostingStep1] = useState(false);

  const [unsynced, setUnsynced] = useState<UnsyncedTransactionItem[]>([]);
  const [loadingUnsynced, setLoadingUnsynced] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);

  const [orphans, setOrphans] = useState<OrphanProjectJournalItem[]>([]);
  const [loadingOrphans, setLoadingOrphans] = useState(false);
  const [reversingProjKey, setReversingProjKey] = useState<string | null>(null);

  const [fundingSource, setFundingSource] = useState<FundingSourceKind>('kas_utama');
  const [postingFundingId, setPostingFundingId] = useState<string | null>(null);
  const [closingProjId, setClosingProjId] = useState<string | null>(null);
  const [withdrawingProjId, setWithdrawingProjId] = useState<string | null>(null);

  const fetchUnsynced = async () => {
    if (dataSource !== 'database' || !orgId) return;
    setLoadingUnsynced(true);
    setLoadingOrphans(true);
    try {
      const [rows, orphanRows] = await Promise.all([
        loadUnsyncedItems(orgId),
        loadOrphanProjectJournals(orgId),
      ]);
      setUnsynced(rows);
      setOrphans(orphanRows);
    } catch (e) {
      addToast('error', e instanceof Error ? e.message : 'Gagal memuat transaksi/jurnal tertunda');
    } finally {
      setLoadingUnsynced(false);
      setLoadingOrphans(false);
    }
  };

  useEffect(() => {
    void fetchUnsynced();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgId, dataSource]);

  const cashDraft = useMemo(() => {
    if (!selectedKas || realCashInput.trim() === '') return null;
    const real = Number(realCashInput);
    if (!Number.isFinite(real)) return null;
    return buildRealCashAdjustmentDraft({
      kasAccountId: selectedKas.id,
      kasAccountName: selectedKas.nama_akun,
      bookBalance: selectedKas.saldo,
      realBalance: real,
      offsetKind,
      entryDate: cutOffDate,
    });
  }, [selectedKas, realCashInput, offsetKind, cutOffDate]);

  const handlePostCashDraft = async () => {
    if (!orgId || !cashDraft) return;
    setPostingStep1(true);
    try {
      await postCashAdjustmentDraft({ orgId, userId: userId ?? undefined, draft: cashDraft });
      addToast('success', `Penyesuaian saldo ${cashDraft.kasAccountName} berhasil diposting ke buku besar.`);
      setRealCashInput('');
      await refresh();
    } catch (e) {
      addToast('error', e instanceof Error ? e.message : 'Gagal memposting penyesuaian saldo');
    } finally {
      setPostingStep1(false);
    }
  };

  const handleSyncAll = async () => {
    if (!orgId) return;
    setSyncingAll(true);
    try {
      const res = await syncAllUnsyncedTransactions(orgId, userId ?? undefined);
      addToast('success', `Sinkron selesai: ${res.incomesPosted} pemasukan & ${res.costsPosted} biaya terposting ke jurnal.`);
      await Promise.all([refresh(), fetchUnsynced()]);
    } catch (e) {
      addToast('error', e instanceof Error ? e.message : 'Gagal menyinkronkan transaksi ke jurnal');
    } finally {
      setSyncingAll(false);
    }
  };

  const orphansByProject = useMemo(() => {
    const map = new Map<string, { projectId: string; projectName: string; costCount: number; costSum: number; incCount: number; incSum: number; journalIds: string[] }>();
    for (const o of orphans) {
      const pid = o.projectId || 'unknown';
      const cur = map.get(pid) ?? {
        projectId: pid,
        projectName: o.projectName,
        costCount: 0,
        costSum: 0,
        incCount: 0,
        incSum: 0,
        journalIds: [],
      };
      if (o.referenceType === 'project_expense') {
        cur.costCount += 1;
        cur.costSum += o.amount;
      } else {
        cur.incCount += 1;
        cur.incSum += o.amount;
      }
      cur.journalIds.push(o.journalId);
      map.set(pid, cur);
    }
    return [...map.values()].sort((a, b) => (b.costSum + b.incSum) - (a.costSum + a.incSum));
  }, [orphans]);

  const handleReverseOrphans = async (key: string, journalIds: string[], label: string) => {
    if (journalIds.length === 0) return;
    setReversingProjKey(key);
    try {
      const count = await reverseOrphanJournals(journalIds, `Jurnal pembalik transaksi terhapus (${label})`);
      addToast('success', `${count} jurnal yatim berhasil dibalik (append-only).`);
      await Promise.all([refresh(), fetchUnsynced()]);
    } catch (e) {
      addToast('error', e instanceof Error ? e.message : 'Gagal membalik jurnal yatim');
    } finally {
      setReversingProjKey(null);
    }
  };

  const handleOwnerWithdrawal = async (projId: string, projName: string, kasId: string, kasName: string, amount: number) => {
    if (!orgId) return;
    setWithdrawingProjId(projId);
    try {
      await postOwnerWithdrawalForCompletedProject({
        orgId,
        userId: userId ?? undefined,
        kasAccountId: kasId,
        kasAccountName: kasName,
        projectId: projId,
        projectName: projName,
        amount,
        entryDate: cutOffDate,
      });
      addToast('success', `Pengambilan pemilik ${formatRupiah(amount)} untuk ${projName} berhasil dicatat.`);
      await refresh();
    } catch (e) {
      addToast('error', e instanceof Error ? e.message : 'Gagal mencatat pengambilan pemilik');
    } finally {
      setWithdrawingProjId(null);
    }
  };

  const completedWithBalance = useMemo(
    () =>
      project
        .filter(p => p.status === 'selesai')
        .map(p => ({ ...p, kas: kasAkun.find(k => k.id === p.kas_id) }))
        .filter(p => p.kas && p.kas.saldo !== 0),
    [project, kasAkun],
  );

  const negativeProjectWallets = useMemo(
    () => kasAkun.filter(k => k.jenis === 'project' && k.saldo < 0),
    [kasAkun],
  );

  const handleCloseCompletedProject = async (projectId: string) => {
    if (!kasBisnisList[0]) {
      addToast('error', 'Kas Bisnis utama belum tersedia.');
      return;
    }
    setClosingProjId(projectId);
    try {
      const ok = await selesaikanProject(projectId, kasBisnisList[0].id);
      if (ok) await refresh();
    } finally {
      setClosingProjId(null);
    }
  };

  const handlePostFunding = async (kasId: string, kasName: string, projectId: string | undefined, deficitAbs: number) => {
    if (!orgId) return;
    const draft = buildProjectFundingDraft({
      kasProyekId: kasId,
      kasProyekName: kasName,
      projectId: projectId ?? null,
      amount: deficitAbs,
      sourceKind: fundingSource,
      sourceAccountId: fundingSource === 'kas_utama' ? kasBisnisList[0]?.id : undefined,
      sourceAccountName: fundingSource === 'kas_utama' ? kasBisnisList[0]?.nama_akun : 'Pinjaman Pemilik',
      entryDate: cutOffDate,
    });
    setPostingFundingId(kasId);
    try {
      await postProjectFundingDraft({ orgId, userId: userId ?? undefined, draft });
      addToast('success', `Pendanaan ${kasName} sebesar ${formatRupiah(deficitAbs)} diposting.`);
      await refresh();
    } catch (e) {
      addToast('error', e instanceof Error ? e.message : 'Gagal memposting pendanaan proyek');
    } finally {
      setPostingFundingId(null);
    }
  };

  return (
    <div className="space-y-3 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setActivePage('dashboard')}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft size={13} /> Kembali
          </button>
          <div>
            <h1 className="text-sm sm:text-base font-bold text-slate-900 uppercase tracking-tight flex items-center gap-1.5">
              <Sparkles size={15} className="text-emerald-600" /> Wizard Rapikan Keuangan Lama
            </h1>
            <p className="text-[11px] text-slate-500">Semua koreksi membuat draf jurnal baru (append-only) dan hanya diposting setelah Anda setujui.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => { void refresh(); void fetchUnsynced(); }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
        >
          <RefreshCw size={12} /> Muat Ulang
        </button>
      </div>

      {/* LANGKAH 1: SALDO RIIL & CUT-OFF */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs space-y-3">
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center justify-center">1</span>
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900">Saldo Uang Riil Perusahaan &amp; Tanggal Cut-Off</h2>
            <p className="text-[11px] text-slate-500">Masukkan saldo rekening/kas utama riil hari ini untuk menyusun draf jurnal saldo awal tanpa mengubah jurnal lama.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Akun Kas Utama</label>
            <select
              value={selectedKas?.id ?? ''}
              onChange={(e) => setSelectedKasId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
            >
              {kasBisnisList.map(k => (
                <option key={k.id} value={k.id}>{k.nama_akun} ({formatRupiah(k.saldo)})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Saldo Riil Hari Ini (Rp)</label>
            <input
              type="number"
              placeholder="Contoh: 25000000"
              value={realCashInput}
              onChange={(e) => setRealCashInput(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Tanggal Mulai / Cut-Off</label>
            <input
              type="date"
              value={cutOffDate}
              onChange={(e) => setCutOffDate(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Sumber Selisih</label>
            <select
              value={offsetKind}
              onChange={(e) => setOffsetKind(e.target.value as CashOffsetKind)}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
            >
              <option value="modal_disetor">Modal Disetor Pemilik</option>
              <option value="hutang_lain">Pinjaman Pemilik</option>
              <option value="dividen">Penyesuaian Saldo / Prive</option>
            </select>
          </div>
        </div>

        {cashDraft && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-emerald-950">DRAF Jurnal Penyesuaian (Belum Diposting)</p>
              <span className="text-[11px] font-bold text-emerald-800 tabular-nums">
                Dr {cashDraft.debitAccountName} / Cr {cashDraft.creditAccountName} · {formatRupiah(Math.abs(cashDraft.diff))}
              </span>
            </div>
            <p className="text-[11px] text-emerald-900 leading-snug">{cashDraft.explanation}</p>
            <p className="text-[11px] text-slate-700 font-medium">Dampak laporan: {cashDraft.impactSummary}</p>
            <button
              type="button"
              disabled={postingStep1 || dataSource !== 'database'}
              onClick={handlePostCashDraft}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
            >
              {postingStep1 ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
              Setujui &amp; Posting Penyesuaian
            </button>
          </div>
        )}
      </div>

      {/* LANGKAH 2: SINKRON TRANSAKSI BELUM TERSINKRON */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-800 text-xs font-bold flex items-center justify-center">2</span>
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                Sinkronkan Transaksi Belum Masuk Jurnal ({unsynced.length} item)
              </h2>
              <p className="text-[11px] text-slate-500">Pemasukan/biaya proyek dengan `journal_entry_id = NULL` akan diposting lewat jalur atomik F1.</p>
            </div>
          </div>
          {unsynced.length > 0 && (
            <button
              type="button"
              disabled={syncingAll || dataSource !== 'database'}
              onClick={handleSyncAll}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
            >
              {syncingAll ? <Loader2 size={13} className="animate-spin" /> : <FileCheck2 size={13} />}
              Sinkronkan Semua ({unsynced.length}) dengan 1 Klik
            </button>
          )}
        </div>

        {loadingUnsynced ? (
          <p className="text-xs text-slate-500 py-2">Memeriksa transaksi belum tersinkron…</p>
        ) : unsynced.length === 0 ? (
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
            <CheckCircle2 size={14} /> Semua pemasukan &amp; biaya proyek sudah tersinkron ke buku besar.
          </div>
        ) : (
          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {unsynced.map(item => (
              <div key={item.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 truncate">
                    [{item.kind === 'income' ? 'Pemasukan' : 'Biaya'}] {item.projectName} — {item.description}
                  </p>
                  <p className="text-[10.5px] text-slate-500">{item.date} · Status: {item.status}</p>
                </div>
                <span className={`font-bold tabular-nums shrink-0 ${item.kind === 'income' ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {formatRupiah(item.amount)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* LANGKAH 2B: JURNAL YATIM (BIAYA / PEMASUKAN TERHAPUS DI PROYEK) */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-rose-100 text-rose-800 text-xs font-bold flex items-center justify-center">2b</span>
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                Jurnal Yatim dari Biaya/Pemasukan Terhapus ({orphans.length} jurnal)
              </h2>
              <p className="text-[11px] text-slate-500">
                Data proyek lama yang sudah dihapus sebelum fitur pembalik otomatis aktif. Membuat saldo kas &amp; proyek berbeda — balikkan dengan jurnal pembalik aman (append-only).
              </p>
            </div>
          </div>
          {orphans.length > 0 && (
            <button
              type="button"
              disabled={reversingProjKey === 'ALL' || dataSource !== 'database'}
              onClick={() => void handleReverseOrphans('ALL', orphans.map(o => o.journalId), 'Semua Proyek')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
            >
              {reversingProjKey === 'ALL' ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
              Balikkan Semua ({orphans.length})
            </button>
          )}
        </div>

        {loadingOrphans ? (
          <p className="text-xs text-slate-500 py-2">Memindai jurnal yatim di buku besar…</p>
        ) : orphansByProject.length === 0 ? (
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
            <CheckCircle2 size={14} /> Tidak ada jurnal biaya/pemasukan yatim pada proyek.
          </div>
        ) : (
          <div className="space-y-1.5 max-h-60 overflow-y-auto">
            {orphansByProject.map(grp => (
              <div key={grp.projectId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200/80 bg-rose-50/40 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 truncate">{grp.projectName}</p>
                  <p className="text-[10.5px] text-slate-600">
                    {grp.costCount > 0 ? `${grp.costCount} biaya terhapus (${formatRupiah(grp.costSum)})` : ''}
                    {grp.costCount > 0 && grp.incCount > 0 ? ' · ' : ''}
                    {grp.incCount > 0 ? `${grp.incCount} pemasukan terhapus/ganda (${formatRupiah(grp.incSum)})` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={reversingProjKey === grp.projectId || dataSource !== 'database'}
                  onClick={() => void handleReverseOrphans(grp.projectId, grp.journalIds, grp.projectName)}
                  className="rounded-lg bg-slate-900 hover:bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-50"
                >
                  {reversingProjKey === grp.projectId ? 'Membalik…' : 'Balikkan Proyek Ini'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* LANGKAH 3: PROYEK LAMA / SELESAI */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs space-y-2.5">
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-full bg-slate-200 text-slate-800 text-xs font-bold flex items-center justify-center">3</span>
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900">
              Proyek Selesai yang Masih Memiliki Saldo Kas ({completedWithBalance.length})
            </h2>
            <p className="text-[11px] text-slate-500">
              Jika uang proyek selesai masih ada di rekening usaha, pindahkan ke Kas Bisnis. Jika uang tersebut adalah omzet/laba yang sudah dipakai/diambil pemilik, pilih <strong>Sudah Diambil Pemilik</strong>.
            </p>
          </div>
        </div>
        {completedWithBalance.length === 0 ? (
          <p className="text-xs text-slate-500">Tidak ada proyek selesai bersaldo kas terbuka.</p>
        ) : (
          <div className="space-y-1.5 max-h-64 overflow-y-auto">
            {completedWithBalance.map(p => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 truncate">{p.nama}</p>
                  <p className="text-[10.5px] text-slate-500">
                    Klien: {p.klien} · HPP di Proyek: {formatRupiah(p.hpp_realisasi)} · Kas Buku Besar: <strong className="text-slate-700">{formatRupiah(p.kas?.saldo ?? 0)}</strong>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <span className={`font-bold tabular-nums mr-1 ${(p.kas?.saldo ?? 0) < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                    {formatRupiah(p.kas?.saldo ?? 0)}
                  </span>
                  {(p.kas?.saldo ?? 0) > 0 && p.kas && (
                    <>
                      <button
                        type="button"
                        disabled={closingProjId === p.id || withdrawingProjId === p.id}
                        onClick={() => void handleCloseCompletedProject(p.id)}
                        className="rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-50"
                      >
                        {closingProjId === p.id ? 'Menutup…' : 'Pindahkan ke Kas Bisnis'}
                      </button>
                      <button
                        type="button"
                        disabled={withdrawingProjId === p.id || closingProjId === p.id}
                        onClick={() => void handleOwnerWithdrawal(p.id, p.nama, p.kas!.id, p.kas!.nama_akun, p.kas!.saldo)}
                        className="rounded-lg border border-slate-300 bg-white hover:bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-800 disabled:opacity-50"
                      >
                        {withdrawingProjId === p.id ? 'Mencatat…' : 'Sudah Diambil Pemilik'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* LANGKAH 4: PENDANAAN PROYEK MINUS */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-amber-100 text-amber-800 text-xs font-bold flex items-center justify-center">4</span>
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                Tutup Defisit Kas Proyek dengan Pendanaan ({negativeProjectWallets.length})
              </h2>
              <p className="text-[11px] text-slate-500">Selesaikan Langkah 2 &amp; 2b lebih dulu agar Anda tidak menutup minus palsu dari pemasukan belum sinkron atau biaya terhapus.</p>
            </div>
          </div>
          <select
            value={fundingSource}
            onChange={(e) => setFundingSource(e.target.value as FundingSourceKind)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800"
          >
            <option value="kas_utama">Sumber: Kas Utama ({kasBisnisList[0]?.nama_akun ?? 'Kas Bisnis'})</option>
            <option value="pinjaman_owner">Sumber: Pinjaman Pemilik (Hutang Lainnya)</option>
          </select>
        </div>

        {negativeProjectWallets.length === 0 ? (
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
            <CheckCircle2 size={14} /> Tidak ada akun kas proyek bersaldo negatif.
          </div>
        ) : (
          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {negativeProjectWallets.map(k => {
              const deficit = Math.abs(k.saldo);
              const hasPendingUnsynced = unsynced.some(u => u.projectId === k.project_id);
              const hasOrphans = orphans.some(o => o.projectId === k.project_id);
              return (
                <div key={k.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200/80 bg-rose-50/40 px-3 py-2 text-xs">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-900 truncate">{k.nama_akun}</p>
                    <p className="text-[10.5px] text-slate-600">
                      Draf: Dr {k.nama_akun} / Cr {fundingSource === 'kas_utama' ? (kasBisnisList[0]?.nama_akun ?? 'Kas Bisnis') : 'Pinjaman Pemilik'}
                    </p>
                    {(hasPendingUnsynced || hasOrphans) && (
                      <p className="text-[10.5px] font-bold text-amber-800 mt-0.5">
                        Peringatan: Proyek ini masih punya {hasPendingUnsynced ? 'pemasukan belum sinkron' : ''}{hasPendingUnsynced && hasOrphans ? ' & ' : ''}{hasOrphans ? 'jurnal yatim terhapus' : ''}. Selesaikan Langkah 2/2b dulu!
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-bold text-rose-700 tabular-nums">{formatRupiah(k.saldo)}</span>
                    <button
                      type="button"
                      disabled={postingFundingId === k.id || dataSource !== 'database'}
                      onClick={() => void handlePostFunding(k.id, k.nama_akun, k.project_id, deficit)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-50"
                    >
                      <ArrowRightLeft size={11} />
                      {postingFundingId === k.id ? 'Memposting…' : 'Posting Pendanaan'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* RINGKASAN SEBELUM VS SESUDAH */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs space-y-2.5">
        <div className="flex items-center gap-2">
          <Wallet size={15} className="text-emerald-600" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900">Ringkasan Verifikasi: Sebelum vs Sesudah</h2>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
            <p className="text-[10px] font-bold text-slate-500 uppercase">Total Kas</p>
            <p className="text-[11px] text-slate-500 mt-0.5">Sebelum: {formatRupiah(beforeSnap.totalKas)}</p>
            <p className={`text-xs font-bold tabular-nums mt-0.5 ${cashPosition.all.totalKas < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
              Sesudah: {formatRupiah(cashPosition.all.totalKas)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
            <p className="text-[10px] font-bold text-slate-500 uppercase">Kas Aktif Sekarang</p>
            <p className="text-[11px] text-slate-500 mt-0.5">Sebelum: {formatRupiah(beforeSnap.activeKas)}</p>
            <p className={`text-xs font-bold tabular-nums mt-0.5 ${cashPosition.active.totalKas < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
              Sesudah: {formatRupiah(cashPosition.active.totalKas)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
            <p className="text-[10px] font-bold text-slate-500 uppercase">Akun Kas Negatif</p>
            <p className="text-[11px] text-slate-500 mt-0.5">Sebelum: {beforeSnap.negativeWalletsCount} akun</p>
            <p className={`text-xs font-bold mt-0.5 ${cashPosition.negativeWallets.length > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
              Sesudah: {cashPosition.negativeWallets.length} akun
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
            <p className="text-[10px] font-bold text-slate-500 uppercase">Invarian K1</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Sebelum: {beforeSnap.invariantsOk ? 'Lulus' : 'Perlu Cek'}
            </p>
            <p className={`text-xs font-bold mt-0.5 flex items-center gap-1 ${invariants?.ok ? 'text-emerald-700' : 'text-rose-600'}`}>
              {invariants?.ok ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
              {invariants?.ok ? 'Lulus' : `Perlu Cek (${invariants?.failedChecks.length ?? 0})`}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RapikanKeuanganWizard;

