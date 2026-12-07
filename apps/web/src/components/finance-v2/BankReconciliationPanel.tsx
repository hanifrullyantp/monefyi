import { useCallback, useEffect, useState } from 'react';
import { Upload, CheckCircle2, AlertTriangle, RefreshCw, FileSpreadsheet } from 'lucide-react';
import { todayWib } from '@domain/dates';
import type { BankStatementFormatInput } from '@domain/bankStatement';
import { showToast } from '../../store/uiStore';
import { formatFinanceRupiah } from '../../lib/financeV2Calc';
import type { FinanceAccount } from '../../types/financeV2';
import {
  importAndMatchBankStatement,
  loadBankReconciliations,
  loadBankStatementRows,
  runCashBankReconciliation,
  type BankReconciliationRecord,
  type BankStatementRowRecord,
  type ImportAndMatchBankStatementResult,
} from '../../services/financeV2/bankReconciliationService';

interface Props {
  orgId: string;
  userId?: string;
  accounts: FinanceAccount[];
  onReconciled?: () => void;
}

const BANK_FORMATS: { value: BankStatementFormatInput; label: string }[] = [
  { value: 'auto', label: 'Deteksi Otomatis' },
  { value: 'bca', label: 'BCA' },
  { value: 'mandiri', label: 'Mandiri' },
  { value: 'bri', label: 'BRI' },
  { value: 'bni', label: 'BNI' },
  { value: 'generic', label: 'CSV Umum (Tanggal, Keterangan, Masuk, Keluar)' },
];

export default function BankReconciliationPanel({ orgId, userId, accounts, onReconciled }: Props) {
  const [walletId, setWalletId] = useState('');
  const [periodMonth, setPeriodMonth] = useState(todayWib().slice(0, 7));
  const [bankFormat, setBankFormat] = useState<BankStatementFormatInput>('auto');
  const [bankEndingBalance, setBankEndingBalance] = useState('');
  const [csvText, setCsvText] = useState('');
  const [busy, setBusy] = useState(false);
  const [importResult, setImportResult] = useState<ImportAndMatchBankStatementResult | null>(null);
  const [statementRows, setStatementRows] = useState<BankStatementRowRecord[]>([]);
  const [history, setHistory] = useState<BankReconciliationRecord[]>([]);

  useEffect(() => {
    if (!walletId && accounts.length > 0) {
      setWalletId(accounts[0].id);
    }
  }, [accounts, walletId]);

  const loadData = useCallback(async () => {
    if (!orgId || !walletId) return;
    try {
      const [rows, recs] = await Promise.all([
        loadBankStatementRows(orgId, walletId).catch(() => []),
        loadBankReconciliations(orgId, walletId).catch(() => []),
      ]);
      setStatementRows(rows);
      setHistory(recs);
    } catch {
      // tetap aman bila tabel belum aktif di lokal
    }
  }, [orgId, walletId]);

  useEffect(() => { loadData(); }, [loadData]);

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
    showToast(`CSV "${file.name}" dimuat (${text.split(/\r?\n/).length} baris).`, 'success');
  };

  const handleImportAndMatch = async () => {
    if (!walletId || !csvText.trim()) {
      showToast('Pilih akun kas dan unggah/tempel isi CSV mutasi bank terlebih dahulu.', 'error');
      return;
    }
    setBusy(true);
    try {
      const yearHint = Number(periodMonth.slice(0, 4)) || undefined;
      const res = await importAndMatchBankStatement({
        orgId,
        walletAccountId: walletId,
        csvText,
        bankFormat,
        yearHint,
        importedBy: userId || null,
      });
      setImportResult(res);
      const lastRunning = res.parsed.rows.at(-1)?.runningBalance;
      if (lastRunning != null && !bankEndingBalance) {
        setBankEndingBalance(String(lastRunning));
      }
      showToast(
        `Impor selesai: ${res.matchResult.matches.length} cocok, ${res.matchResult.unmatchedBankRows.length} belum cocok, ${res.matchResult.ambiguousMatches.length} ambigu.`,
        'success',
      );
      await loadData();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal mengimpor CSV mutasi bank', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRunReconciliation = async () => {
    const endingVal = Number(bankEndingBalance.replace(/[^\d-]/g, ''));
    if (!walletId || !Number.isFinite(endingVal)) {
      showToast('Isi saldo akhir rekening koran bank (angka rupiah) terlebih dahulu.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await runCashBankReconciliation({
        orgId,
        walletAccountId: walletId,
        periodMonth: `${periodMonth}-01`,
        bankEndingBalance: endingVal,
        createdBy: userId || null,
      });
      if (res.reconciliation.status === 'reconciled') {
        showToast('Rekonsiliasi COCOK (selisih tak terjelaskan Rp 0)!', 'success');
      } else {
        showToast(
          `Rekonsiliasi butuh tinjauan: selisih tak terjelaskan ${formatFinanceRupiah(res.reconciliation.unexplainedDifference)}`,
          'error',
        );
      }
      await loadData();
      onReconciled?.();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal menjalankan rekonsiliasi bank', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="bg-white rounded-2xl border border-slate-100 p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-slate-900 flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            Rekonsiliasi Mutasi Bank (CSV) — Gerbang Tutup Bulan
          </h3>
          <p className="text-xs text-slate-500">
            Impor rekening koran BCA/Mandiri/BRI/BNI, cocokkan ke buku besar kas, dan verifikasi selisih Rp 0 sebelum tutup bulan.
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="self-start sm:self-auto px-3 py-1.5 border rounded-xl text-xs font-semibold text-slate-600 flex items-center gap-1 hover:bg-slate-50"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Muat Ulang
        </button>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2 text-sm">
        <div>
          <label className="text-xs font-semibold text-slate-500 mb-1 block">Dompet Kas / Bank</label>
          <select value={walletId} onChange={e => setWalletId(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm">
            {accounts.map(a => (
              <option key={a.id} value={a.id}>{a.name} ({formatFinanceRupiah(a.current_balance)})</option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-500 mb-1 block">Bulan Rekonsiliasi</label>
          <input type="month" value={periodMonth} onChange={e => setPeriodMonth(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm" />
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-500 mb-1 block">Format Bank</label>
          <select value={bankFormat} onChange={e => setBankFormat(e.target.value as BankStatementFormatInput)} className="w-full px-3 py-2 rounded-xl border text-sm">
            {BANK_FORMATS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-500 mb-1 block">Saldo Akhir Rekening Koran</label>
          <input
            type="text"
            inputMode="numeric"
            value={bankEndingBalance}
            onChange={e => setBankEndingBalance(e.target.value)}
            placeholder="cth: 125000000"
            className="w-full px-3 py-2 rounded-xl border text-sm"
          />
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-semibold text-slate-600">Unggah File CSV atau Tempel Baris Mutasi:</label>
          <label className="cursor-pointer inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl hover:bg-emerald-100">
            <Upload className="w-3.5 h-3.5" /> Pilih File CSV
            <input type="file" accept=".csv,text/csv" className="hidden" onChange={e => handleFileUpload(e.target.files?.[0])} />
          </label>
        </div>
        <textarea
          rows={4}
          value={csvText}
          onChange={e => setCsvText(e.target.value)}
          placeholder="Tempel CSV mutasi rekening di sini..."
          className="w-full rounded-xl border border-slate-200 p-3 text-xs font-mono"
        />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={handleImportAndMatch}
            className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold disabled:opacity-50"
          >
            1. Impor &amp; Cocokkan Otomatis
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleRunReconciliation}
            className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold disabled:opacity-50"
          >
            2. Hitung &amp; Simpan Rekonsiliasi
          </button>
        </div>
      </div>

      {importResult && (
        <div className="bg-slate-50 rounded-xl p-3 text-xs grid sm:grid-cols-4 gap-2">
          <div>Terbaca: <strong>{importResult.parsed.rows.length}</strong> baris ({importResult.parsed.bankFormat})</div>
          <div className="text-emerald-700">Cocok: <strong>{importResult.matchResult.matches.length}</strong></div>
          <div className="text-amber-700">Ambigu: <strong>{importResult.matchResult.ambiguousMatches.length}</strong></div>
          <div className="text-rose-700">Belum Cocok: <strong>{importResult.matchResult.unmatchedBankRows.length}</strong></div>
        </div>
      )}

      {statementRows.length > 0 && (
        <div className="text-xs text-slate-600">
          Baris mutasi tersimpan untuk dompet ini: <strong>{statementRows.length}</strong> baris ({statementRows.filter(r => r.match_status === 'matched').length} matched, {statementRows.filter(r => r.match_status === 'unmatched' || r.match_status === 'ambiguous').length} perlu review).
        </div>
      )}

      {history.length > 0 && (
        <div className="space-y-2 pt-2 border-t">
          <div className="text-xs font-bold text-slate-700">Riwayat Rekonsiliasi Terakhir</div>
          <div className="space-y-2">
            {history.slice(0, 5).map(rec => (
              <div key={rec.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border p-3 text-xs">
                <div className="flex items-center gap-2">
                  {rec.status === 'reconciled'
                    ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    : <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />}
                  <div>
                    <div className="font-bold text-slate-800">{String(rec.period_month).slice(0, 7)} — {rec.status === 'reconciled' ? 'Cocok (Rp 0 selisih)' : 'Perlu Tinjauan'}</div>
                    <div className="text-slate-500">
                      Buku {formatFinanceRupiah(rec.book_balance_rupiah)} | Bank {formatFinanceRupiah(rec.bank_balance_rupiah)}
                    </div>
                  </div>
                </div>
                <div className={`font-bold ${rec.unexplained_diff_rupiah === 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                  Selisih: {formatFinanceRupiah(rec.unexplained_diff_rupiah)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

