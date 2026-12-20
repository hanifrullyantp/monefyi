import { useCallback, useEffect, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, ClipboardCopy, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';
import { showToast } from '../../store/uiStore';
import {
  fetchIntegrationHealthCheck,
  HealthCheckRpcUnavailableError,
  verifySuperAdminServer,
  type IntegrationHealthSnapshot,
} from '../../services/integrationMapService';
import { copyToClipboard } from './developer-workspace/workspaceUi';

export const ADMIN_HEALTH_CHECK_SQL_GUIDE = [
  '-- Panduan deploy RPC Live DB Health Check (jalankan di Supabase SQL Editor sebagai Super Admin):',
  '-- 1) Terapkan file migrasi berikut di database produksi:',
  '--    my-supabase-project/supabase/migrations/20261209121000_admin_integration_health_check_rpc.sql',
  '-- 2) Verifikasi fungsi tersedia:',
  "SELECT public.admin_integration_health_check();",
  '-- 3) Fungsi bersifat read-only, SECURITY DEFINER, dan hanya mengizinkan public.is_super_admin().',
  '-- 4) Setelah 0 error, kembali ke halaman ini dan tekan "Cek Kesehatan Live DB".',
].join('\n');

interface HealthMetricRow {
  key: keyof Omit<IntegrationHealthSnapshot, 'checkedAt'>;
  label: string;
  description: string;
}

const HEALTH_ROWS: HealthMetricRow[] = [
  { key: 'costWithoutJournal', label: 'Biaya tanpa jurnal', description: 'Realisasi biaya aktif yang belum punya jurnal aktif.' },
  { key: 'incomeWithoutJournal', label: 'Pemasukan tanpa jurnal', description: 'Pemasukan berstatus received tanpa jurnal aktif.' },
  { key: 'opexWithoutJournal', label: 'Opex tanpa jurnal', description: 'Realisasi opex yang belum dijurnal.' },
  { key: 'transferWithoutJournal', label: 'Transfer tanpa jurnal', description: 'Transfer/pinjaman antar-proyek tanpa jurnal aktif.' },
  { key: 'payrollPaidWithoutJournal', label: 'Payroll paid tanpa jurnal', description: 'Payroll berstatus paid tanpa jurnal disbursement.' },
  { key: 'unbalancedJournals', label: 'Jurnal tidak balance', description: 'Jurnal dengan debit ≠ kredit atau tanpa baris.' },
  { key: 'danglingJournals', label: 'Jurnal menggantung', description: 'Jurnal aktif yang merujuk sumber yang sudah hilang.' },
  { key: 'completedProjectsUnclosed', label: 'Proyek selesai belum tutup', description: 'Proyek completed yang belum ditutup pembukuannya.' },
];

function formatRupiah(value: number): string {
  try {
    return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value);
  } catch {
    return `Rp ${Math.round(value).toLocaleString('id-ID')}`;
  }
}

export default function AdminIntegrationMapPanel() {
  const [authState, setAuthState] = useState<'checking' | 'allowed' | 'denied'>('checking');
  const [authError, setAuthError] = useState('');
  const [health, setHealth] = useState<IntegrationHealthSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [rpcUnavailable, setRpcUnavailable] = useState(false);
  const [guideCopied, setGuideCopied] = useState(false);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    setError('');
    setRpcUnavailable(false);
    try {
      const snap = await fetchIntegrationHealthCheck();
      setHealth(snap);
    } catch (err) {
      setHealth(null);
      if (err instanceof HealthCheckRpcUnavailableError) {
        setRpcUnavailable(true);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Gagal menjalankan health check live DB.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setAuthState('checking');
      const result = await verifySuperAdminServer();
      if (cancelled) return;
      if (!result.allowed) {
        setAuthState('denied');
        setAuthError(result.error || 'Akses ditolak di server.');
        return;
      }
      setAuthState('allowed');
      await loadHealth();
    })();
    return () => {
      cancelled = true;
    };
  }, [loadHealth]);

  const copyGuide = async () => {
    const ok = await copyToClipboard(ADMIN_HEALTH_CHECK_SQL_GUIDE);
    if (ok) {
      setGuideCopied(true);
      showToast('Panduan deploy SQL disalin ke clipboard', 'success');
      window.setTimeout(() => setGuideCopied(false), 2200);
    } else {
      showToast('Gagal menyalin panduan deploy SQL', 'error');
    }
  };

  const problemCount = health
    ? HEALTH_ROWS.reduce((acc, row) => acc + (health[row.key]?.count || 0), 0)
    : 0;

  return (
    <section className="rounded-2xl border border-slate-300 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Activity className="h-4 w-4" aria-hidden="true" /> Live DB Health Check
          </h2>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-600">
            Memanggil RPC read-only <code className="rounded bg-slate-100 px-1 py-0.5 text-xs">admin_integration_health_check()</code>{' '}
            langsung ke database produksi. Hanya Super Admin terverifikasi server yang boleh menjalankannya; tidak ada data yang diubah.
          </p>
        </div>
        {authState === 'allowed' ? (
          <button
            type="button"
            onClick={loadHealth}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            {loading ? 'Memeriksa…' : 'Cek Kesehatan Live DB'}
          </button>
        ) : null}
      </div>

      {authState === 'checking' ? (
        <p className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
          Memeriksa otoritas Super Admin di server…
        </p>
      ) : null}

      {authState === 'denied' ? (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-950">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-bold">Akses ditolak</p>
            <p className="mt-0.5 text-xs leading-relaxed">{authError}</p>
          </div>
        </div>
      ) : null}

      {authState === 'allowed' && rpcUnavailable ? (
        <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-amber-950">RPC belum aktif di server produksi</p>
              <p className="mt-0.5 text-xs leading-relaxed text-amber-950/90">{error}</p>
            </div>
          </div>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-3 text-[11px] leading-relaxed text-slate-100">
            {ADMIN_HEALTH_CHECK_SQL_GUIDE}
          </pre>
          <button
            type="button"
            onClick={copyGuide}
            className={`mt-2 inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold ${
              guideCopied ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-white hover:bg-slate-700'
            }`}
          >
            {guideCopied ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />}
            {guideCopied ? 'Panduan Disalin' : 'Salin Panduan Deploy SQL'}
          </button>
        </div>
      ) : null}

      {authState === 'allowed' && error && !rpcUnavailable ? (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-950">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{error}</p>
        </div>
      ) : null}

      {authState === 'allowed' && health ? (
        <div className="mt-4 space-y-3">
          <div
            className={`flex flex-wrap items-center gap-2 rounded-xl border p-3 text-sm ${
              problemCount === 0
                ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                : 'border-amber-300 bg-amber-50 text-amber-950'
            }`}
          >
            {problemCount === 0 ? (
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            )}
            <span className="font-bold">
              {problemCount === 0
                ? 'Semua pemeriksaan live DB bersih (0 temuan).'
                : `${problemCount} temuan lintas ${HEALTH_ROWS.filter((r) => (health[r.key]?.count || 0) > 0).length} pemeriksaan.`}
            </span>
            <span className="text-xs opacity-80">Diperiksa: {health.checkedAt}</span>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {HEALTH_ROWS.map((row) => {
              const metric = health[row.key];
              const count = metric?.count || 0;
              const ok = count === 0;
              return (
                <div
                  key={row.key}
                  className={`rounded-xl border p-3 ${ok ? 'border-emerald-200 bg-emerald-50/40' : 'border-rose-300 bg-rose-50'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-800">{row.label}</p>
                    {ok ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
                    )}
                  </div>
                  <p className={`mt-1 text-2xl font-black ${ok ? 'text-slate-900' : 'text-rose-900'}`}>{count}</p>
                  {metric?.totalAmount !== undefined ? (
                    <p className="text-[11px] font-semibold text-slate-700">{formatRupiah(metric.totalAmount)}</p>
                  ) : null}
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{row.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </section>
  );
}
