import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Building2,
  Coins,
  Cpu,
  Download,
  Gauge,
  KeyRound,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { DEFAULT_MODEL_FALLBACK_CHAIN } from '@agent-core/llmEngine';
import {
  buildAiUsageCsv,
  fetchSuperAdminAiUsageAnalytics,
  formatIdr,
  formatUsd,
  runSuperAdminModelHealthCheck,
  type AiUsageAnalyticsReport,
  type ModelHealthCheckReport,
} from '../../services/aiUsageAnalyticsService';
import {
  loadPlatformFreeModelConfigMeta,
  savePlatformFreeModelChain,
} from '../../services/kantorAiService';
import { useAppStore } from '../../store/appStore';

export interface SuperAdminAiUsagePanelProps {
  organizations: Array<{ id: string; name: string; slug: string | null }>;
}

const DAY_OPTIONS = [
  { value: 1, label: '24 Jam Terakhir' },
  { value: 7, label: '7 Hari' },
  { value: 30, label: '30 Hari' },
  { value: 0, label: 'Semua Waktu' },
] as const;

export default function SuperAdminAiUsagePanel({
  organizations,
}: SuperAdminAiUsagePanelProps) {
  const [days, setDays] = useState<number>(30);
  const [selectedOrgId, setSelectedOrgId] = useState<string>('');
  const [report, setReport] = useState<AiUsageAnalyticsReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [healthReport, setHealthReport] = useState<ModelHealthCheckReport | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [chainModels, setChainModels] = useState<string[]>(() => [...DEFAULT_MODEL_FALLBACK_CHAIN]);
  const [chainInput, setChainInput] = useState('');
  const [chainMissingTable, setChainMissingTable] = useState(false);
  const [chainSource, setChainSource] = useState<'db' | 'default'>('default');
  const [chainSaving, setChainSaving] = useState(false);
  const [chainFeedback, setChainFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const currentUserId = useAppStore((s) => s.user?.id ?? null);

  const handleRunHealthCheck = useCallback(async () => {
    setHealthLoading(true);
    setHealthError(null);
    try {
      const res = await runSuperAdminModelHealthCheck();
      setHealthReport(res);
    } catch (err) {
      setHealthError(err instanceof Error ? err.message : 'Gagal memeriksa kesehatan model AI.');
    } finally {
      setHealthLoading(false);
    }
  }, []);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchSuperAdminAiUsageAnalytics({
        days,
        orgId: selectedOrgId || null,
        includeOpenRouterBalance: true,
      });
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat analisa biaya AI.');
    } finally {
      setLoading(false);
    }
  }, [days, selectedOrgId]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  useEffect(() => {
    let active = true;
    loadPlatformFreeModelConfigMeta({ forceRefresh: true })
      .then((meta) => {
        if (!active) return;
        setChainModels(meta.models);
        setChainMissingTable(meta.missingTable);
        setChainSource(meta.source);
      })
      .catch(() => {
        // fallback ke default kode
      });
    return () => {
      active = false;
    };
  }, []);

  function handleAddFreeModel() {
    const slug = chainInput.trim();
    if (!slug) return;
    if (!slug.endsWith(':free') || /[\s?#]/.test(slug)) {
      setChainFeedback({
        ok: false,
        text: 'Model ditolak: hanya model gratis berakhiran ":free" tanpa spasi yang diizinkan.',
      });
      return;
    }
    if (chainModels.includes(slug)) {
      setChainFeedback({ ok: false, text: 'Model tersebut sudah ada di daftar.' });
      return;
    }
    setChainModels((prev) => [...prev, slug]);
    setChainInput('');
    setChainFeedback(null);
  }

  function handleMoveFreeModel(idx: number, dir: -1 | 1) {
    setChainModels((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
    setChainFeedback(null);
  }

  function handleRemoveFreeModel(idx: number) {
    setChainModels((prev) => prev.filter((_, i) => i !== idx));
    setChainFeedback(null);
  }

  async function handleSaveFreeModelChain() {
    if (chainMissingTable) return;
    setChainSaving(true);
    setChainFeedback(null);
    const res = await savePlatformFreeModelChain(chainModels, currentUserId);
    setChainSaving(false);
    if (res.ok) {
      setChainModels(res.models);
      setChainSource('db');
      setChainFeedback({ ok: true, text: 'Rantai model gratis platform berhasil disimpan.' });
    } else {
      setChainFeedback({ ok: false, text: res.error || 'Gagal menyimpan rantai model.' });
    }
  }

  function handleExportCsv() {
    if (!report) return;
    const csv = buildAiUsageCsv(report);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `froyek-ai-usage-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  const summary = report?.summary;
  const oa = report?.openrouterAccount;

  return (
    <div className="space-y-5 text-[#0F172A]">
      {/* Header + Filter */}
      <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4 sm:p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-black text-[#0F172A] flex items-center gap-2">
            <Coins className="w-5 h-5 text-[#059669]" />
            Mesin Pencatat &amp; Analisa Pemakaian AI
          </h2>
          <p className="text-xs text-[#5B6B7A] mt-0.5">
            Pantau token, biaya USD/IDR, kuota akun OpenRouter pusat, serta pemakaian per organisasi dan per model.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            aria-label="Rentang waktu pemakaian AI"
            className="h-9 rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] px-3 text-xs font-bold text-[#0F172A]"
          >
            {DAY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            value={selectedOrgId}
            onChange={(e) => setSelectedOrgId(e.target.value)}
            aria-label="Filter organisasi"
            className="h-9 rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] px-3 text-xs font-bold text-[#0F172A] max-w-[200px]"
          >
            <option value="">Semua Organisasi</option>
            {organizations.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void handleRunHealthCheck()}
            disabled={healthLoading}
            className="h-9 px-3 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-xs font-bold text-emerald-900 inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Activity className={`w-3.5 h-3.5 ${healthLoading ? 'animate-pulse' : ''}`} />
            {healthLoading ? 'Menguji Model :free...' : 'Cek Kesehatan Model :free'}
          </button>

          <button
            type="button"
            onClick={() => void loadAnalytics()}
            disabled={loading}
            className="h-9 px-3 rounded-xl border border-[#E5EAE8] bg-white hover:bg-slate-50 text-xs font-bold text-[#0F172A] inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Muat Ulang
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!report || report.recentLogs.length === 0}
            className="h-9 px-3 rounded-xl bg-[#059669] hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5" />
            Ekspor CSV
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {((summary && summary.totalCalls >= 5 && summary.successCalls === 0) ||
        healthReport?.allModelsFailed) && (
        <div className="rounded-2xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-900 font-semibold flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-700" />
          <div>
            <div className="font-black">Peringatan Kritis: Semua Model :free Gagal Merespons</div>
            <p className="mt-0.5 font-normal text-rose-800">
              {healthReport?.allModelsFailed
                ? `Cek kesehatan live pada ${healthReport.totalChecked} model fallback mengembalikan 0 model sehat.`
                : `${summary?.failedCalls ?? 0} dari ${summary?.totalCalls ?? 0} panggilan tercatat gagal (0 sukses).`}{' '}
              Periksa kunci OpenRouter pusat atau aktifkan cadangan model berbayar murah.
            </p>
          </div>
        </div>
      )}

      {healthError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 font-semibold">
          Gagal memeriksa kesehatan model: {healthError}
        </div>
      )}

      {healthReport && (
        <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4 sm:p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-black text-[#0F172A] flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#059669]" />
              Hasil Cek Kesehatan Model :free ({healthReport.healthyCount}/{healthReport.totalChecked} sehat)
            </h3>
            <span className="text-[11px] text-[#5B6B7A] font-mono">
              {new Date(healthReport.checkedAt).toLocaleString('id-ID')}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[#5B6B7A] border-b border-[#E5EAE8]">
                  <th className="pb-2">Model</th>
                  <th className="pb-2">Status</th>
                  <th className="pb-2">JSON</th>
                  <th className="pb-2 text-right">Latensi</th>
                  <th className="pb-2">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {healthReport.results.map((r) => (
                  <tr key={r.model}>
                    <td className="py-2 pr-2 font-mono font-bold text-[11px]">{r.model}</td>
                    <td className="py-2 pr-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          r.ok ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {r.ok ? 'Sehat' : `Gagal (${r.status || 'err'})`}
                      </span>
                    </td>
                    <td className="py-2 pr-2 font-mono">{r.validJson ? 'Valid' : '-'}</td>
                    <td className="py-2 pr-2 text-right font-mono">{r.latencyMs} ms</td>
                    <td className="py-2 text-[11px] text-[#5B6B7A] max-w-[260px] truncate" title={r.error ?? ''}>
                      {r.error ?? 'OK'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Status Akun OpenRouter Pusat */}
      <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4 sm:p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 text-sm font-black text-[#0F172A]">
            <KeyRound className="w-4 h-4 text-[#059669]" />
            Status Akun OpenRouter Pusat (Dipakai Semua User)
          </div>
          <span
            className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
              oa?.configured
                ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                : 'bg-amber-100 text-amber-900 border-amber-200'
            }`}
          >
            {oa?.configured ? `Aktif · ${oa.keyHint || 'Super Admin'}` : 'Belum Terkonfigurasi'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="rounded-xl bg-[#F8FAF9] border border-[#E5EAE8] p-3">
            <div className="text-[#5B6B7A]">Total Tagihan OpenRouter</div>
            <div className="font-mono font-black text-sm mt-1">
              {oa?.usageUsd != null ? formatUsd(oa.usageUsd) : 'perlu_data'}
            </div>
            {oa?.usageUsd != null && (
              <div className="text-[11px] text-[#5B6B7A]">
                ≈ {formatIdr(oa.usageUsd * (summary?.usdToIdrRate ?? 16500))}
              </div>
            )}
          </div>

          <div className="rounded-xl bg-[#F8FAF9] border border-[#E5EAE8] p-3">
            <div className="text-[#5B6B7A]">Pemakaian Hari Ini (OR)</div>
            <div className="font-mono font-black text-sm mt-1">
              {oa?.usageDailyUsd != null ? formatUsd(oa.usageDailyUsd) : 'perlu_data'}
            </div>
            {oa?.freeModelDailyRequests != null && (
              <div className="text-[11px] text-[#5B6B7A]">
                {oa.freeModelDailyRequests.toLocaleString('id-ID')} req gratis/hari
              </div>
            )}
          </div>

          <div className="rounded-xl bg-[#F8FAF9] border border-[#E5EAE8] p-3">
            <div className="text-[#5B6B7A]">Sisa Kredit / Limit</div>
            <div className="font-mono font-black text-sm mt-1">
              {oa?.remainingUsd != null
                ? formatUsd(oa.remainingUsd)
                : oa?.limitUsd != null
                  ? formatUsd(oa.limitUsd)
                  : oa?.isFreeTier
                    ? 'Tier Gratis'
                    : 'Tanpa Batas / N/A'}
            </div>
            <div className="text-[11px] text-[#5B6B7A]">
              Rate: {oa?.rateLimitRequests ?? 20} req/{oa?.rateLimitInterval ?? '1m'}
            </div>
          </div>

          <div className="rounded-xl bg-[#F8FAF9] border border-[#E5EAE8] p-3">
            <div className="text-[#5B6B7A]">Sumber Kunci Aktif</div>
            <div className="font-mono font-bold text-xs mt-1 truncate">
              {oa?.source || 'platform_super_admin'}
            </div>
            {oa?.label && <div className="text-[11px] text-[#5B6B7A] truncate">{oa.label}</div>}
            {oa?.error && <div className="text-[11px] text-rose-700 truncate">{oa.error}</div>}
          </div>
        </div>
      </div>

      {/* 4 Kartu KPI Log Tercatat */}
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs text-[#5B6B7A] font-semibold">
              <span>Total Panggilan AI</span>
              <Activity className="w-4 h-4 text-[#059669]" />
            </div>
            <div className="text-2xl font-black mt-1">
              {summary.totalCalls.toLocaleString('id-ID')}
            </div>
            <div className="text-[11px] text-[#5B6B7A] mt-1">
              Sukses {summary.successCalls} · Gagal {summary.failedCalls} ({summary.errorRatePct}%)
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs text-[#5B6B7A] font-semibold">
              <span>Total Token</span>
              <Cpu className="w-4 h-4 text-sky-700" />
            </div>
            <div className="text-2xl font-black mt-1">
              {summary.totalTokens.toLocaleString('id-ID')}
            </div>
            <div className="text-[11px] text-[#5B6B7A] mt-1">
              Prompt {summary.totalPromptTokens.toLocaleString('id-ID')} · Output{' '}
              {summary.totalCompletionTokens.toLocaleString('id-ID')}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs text-[#5B6B7A] font-semibold">
              <span>Total Biaya Tercatat</span>
              <Coins className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-black mt-1">{formatIdr(summary.totalCostIdr)}</div>
            <div className="text-[11px] text-[#5B6B7A] mt-1">
              {formatUsd(summary.totalCostUsd)} · Gratis {summary.freeCalls} · Berbayar {summary.paidCalls}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs text-[#5B6B7A] font-semibold">
              <span>Latensi Respon</span>
              <Gauge className="w-4 h-4 text-emerald-700" />
            </div>
            <div className="text-2xl font-black mt-1">{summary.avgLatencyMs} ms</div>
            <div className="text-[11px] text-[#5B6B7A] mt-1">
              P95 {summary.p95LatencyMs} ms · Kurs 1 USD = Rp {summary.usdToIdrRate.toLocaleString('id-ID')}
            </div>
          </div>
        </div>
      )}

      {/* Breakdown per Organisasi & Model */}
      {report && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4 sm:p-5 shadow-sm">
            <h3 className="text-sm font-black text-[#0F172A] flex items-center gap-2 mb-3">
              <Building2 className="w-4 h-4 text-[#059669]" />
              Pemakaian per Organisasi
            </h3>
            {report.byOrg.length === 0 ? (
              <p className="text-xs text-[#5B6B7A]">Belum ada data panggilan AI pada rentang waktu ini.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-[#5B6B7A] border-b border-[#E5EAE8]">
                      <th className="pb-2">Organisasi</th>
                      <th className="pb-2 text-right">Panggilan</th>
                      <th className="pb-2 text-right">Token</th>
                      <th className="pb-2 text-right">Biaya</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {report.byOrg.map((org) => (
                      <tr key={org.orgId ?? 'none'}>
                        <td className="py-2 pr-2 font-semibold">
                          <div>{org.orgName}</div>
                          <div className="text-[10px] text-[#5B6B7A]">
                            Sukses {org.successCalls} · Gagal {org.failedCalls}
                          </div>
                        </td>
                        <td className="py-2 text-right font-mono">{org.calls}</td>
                        <td className="py-2 text-right font-mono">
                          {org.totalTokens.toLocaleString('id-ID')}
                        </td>
                        <td className="py-2 text-right font-mono">
                          <div>{formatIdr(org.costIdr)}</div>
                          <div className="text-[10px] text-[#5B6B7A]">{formatUsd(org.costUsd)}</div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4 sm:p-5 shadow-sm">
            <h3 className="text-sm font-black text-[#0F172A] flex items-center gap-2 mb-3">
              <Cpu className="w-4 h-4 text-sky-700" />
              Pemakaian per Model
            </h3>
            {report.byModel.length === 0 ? (
              <p className="text-xs text-[#5B6B7A]">Belum ada data model pada rentang waktu ini.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-[#5B6B7A] border-b border-[#E5EAE8]">
                      <th className="pb-2">Model</th>
                      <th className="pb-2 text-right">Panggilan</th>
                      <th className="pb-2 text-right">Token</th>
                      <th className="pb-2 text-right">Latensi</th>
                      <th className="pb-2 text-right">Biaya</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {report.byModel.map((m) => (
                      <tr key={`${m.provider}-${m.model}`}>
                        <td className="py-2 pr-2">
                          <div className="font-mono font-bold text-[11px] break-all">{m.model}</div>
                          <div className="text-[10px] text-[#5B6B7A]">
                            {m.provider} · {m.isFree ? 'Gratis' : 'Berbayar'} · Gagal {m.failedCalls}
                          </div>
                        </td>
                        <td className="py-2 text-right font-mono">{m.calls}</td>
                        <td className="py-2 text-right font-mono">
                          {m.totalTokens.toLocaleString('id-ID')}
                        </td>
                        <td className="py-2 text-right font-mono">{m.avgLatencyMs} ms</td>
                        <td className="py-2 text-right font-mono">{formatUsd(m.costUsd)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tren Harian */}
      {report && report.byDay.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4 sm:p-5 shadow-sm">
          <h3 className="text-sm font-black text-[#0F172A] mb-3">Ringkasan Harian (WIB)</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[#5B6B7A] border-b border-[#E5EAE8]">
                  <th className="pb-2">Tanggal</th>
                  <th className="pb-2 text-right">Total</th>
                  <th className="pb-2 text-right">Sukses</th>
                  <th className="pb-2 text-right">Gagal</th>
                  <th className="pb-2 text-right">Token</th>
                  <th className="pb-2 text-right">Biaya</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {report.byDay.slice(0, 14).map((d) => (
                  <tr key={d.date}>
                    <td className="py-2 font-mono">{d.date}</td>
                    <td className="py-2 text-right font-mono">{d.calls}</td>
                    <td className="py-2 text-right font-mono text-emerald-700">{d.successCalls}</td>
                    <td className="py-2 text-right font-mono text-rose-700">{d.failedCalls}</td>
                    <td className="py-2 text-right font-mono">{d.totalTokens.toLocaleString('id-ID')}</td>
                    <td className="py-2 text-right font-mono">
                      {formatIdr(d.costIdr)} ({formatUsd(d.costUsd)})
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Rantai Model Gratis Platform (:free) */}
      <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4 sm:p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-black text-[#0F172A]">
              Rantai Model Gratis Platform (:free)
            </h3>
            <p className="text-xs text-[#5B6B7A] mt-0.5">
              Urutan prioritas model gratis OpenRouter untuk klasifikasi &amp; jawaban AI (default kode dipakai bila kosong).
            </p>
          </div>
          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full border bg-slate-50 text-[#334155] border-[#DCE3E1]">
            Sumber: {chainSource === 'db' ? 'Pengaturan DB' : 'Default Kode'}
          </span>
        </div>

        {chainMissingTable && (
          <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
            Belum aktif — menunggu migrasi disetujui pemilik (`20261216090000_platform_ai_config.sql`).
          </div>
        )}

        <div className="space-y-1.5 mb-3">
          {chainModels.map((slug, idx) => (
            <div
              key={slug}
              className="flex items-center justify-between gap-2 rounded-xl border border-[#E5EAE8] bg-[#F8FAFC] px-3 py-2 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono text-[11px] text-[#5B6B7A] w-5">#{idx + 1}</span>
                <span className="font-mono font-semibold text-[#0F172A] truncate">{slug}</span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleMoveFreeModel(idx, -1)}
                  disabled={idx === 0}
                  aria-label="Naikkan model"
                  className="p-1 rounded-lg border border-[#DCE3E1] bg-white text-[#334155] hover:bg-slate-100 disabled:opacity-40"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleMoveFreeModel(idx, 1)}
                  disabled={idx === chainModels.length - 1}
                  aria-label="Turunkan model"
                  className="p-1 rounded-lg border border-[#DCE3E1] bg-white text-[#334155] hover:bg-slate-100 disabled:opacity-40"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoveFreeModel(idx)}
                  aria-label="Hapus model"
                  className="p-1 rounded-lg border border-rose-200 bg-white text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={chainInput}
            onChange={(e) => setChainInput(e.target.value)}
            placeholder="Tambah slug model :free (mis. vendor/nama-model:free)"
            className="flex-1 min-w-[220px] px-3 py-2 rounded-xl border border-[#DCE3E1] bg-white text-xs text-[#0F172A] font-mono"
          />
          <button
            type="button"
            onClick={handleAddFreeModel}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#DCE3E1] bg-white hover:bg-[#F8FAFC] text-xs font-bold text-[#0F172A]"
          >
            <Plus className="w-3.5 h-3.5" /> Tambah
          </button>
          <button
            type="button"
            onClick={() => {
              setChainModels([...DEFAULT_MODEL_FALLBACK_CHAIN]);
              setChainFeedback(null);
            }}
            className="px-3 py-2 rounded-xl border border-[#DCE3E1] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#334155]"
          >
            Reset Default
          </button>
          <button
            type="button"
            onClick={() => void handleSaveFreeModelChain()}
            disabled={chainMissingTable || chainSaving || chainModels.length === 0}
            className="px-4 py-2 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-bold disabled:opacity-50"
          >
            {chainSaving ? 'Menyimpan...' : 'Simpan Rantai Model'}
          </button>
        </div>

        {chainFeedback && (
          <p
            className={`mt-2 text-xs font-semibold ${
              chainFeedback.ok ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {chainFeedback.text}
          </p>
        )}
      </div>

      {/* 50 Log Terbaru */}
      {report && (
        <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4 sm:p-5 shadow-sm">
          <h3 className="text-sm font-black text-[#0F172A] mb-3">
            50 Panggilan AI Terbaru
          </h3>
          {report.recentLogs.length === 0 ? (
            <p className="text-xs text-[#5B6B7A]">Belum ada log tercatat di ai_usage_logs.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-[#5B6B7A] border-b border-[#E5EAE8]">
                    <th className="pb-2">Waktu</th>
                    <th className="pb-2">Organisasi</th>
                    <th className="pb-2">Model</th>
                    <th className="pb-2">Status</th>
                    <th className="pb-2 text-right">Token (In/Out)</th>
                    <th className="pb-2 text-right">Biaya</th>
                    <th className="pb-2 text-right">Latensi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {report.recentLogs.map((row) => (
                    <tr key={row.id}>
                      <td className="py-2 pr-2 font-mono text-[11px] whitespace-nowrap">
                        {new Date(row.createdAt).toLocaleString('id-ID')}
                      </td>
                      <td className="py-2 pr-2 font-semibold">{row.orgName}</td>
                      <td className="py-2 pr-2 font-mono text-[11px]">{row.model}</td>
                      <td className="py-2 pr-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            row.success
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {row.success ? 'Sukses' : 'Gagal'}
                        </span>
                        {row.errorMessage && (
                          <div className="text-[10px] text-rose-700 mt-0.5 max-w-[260px] truncate" title={row.errorMessage}>
                            {row.errorMessage}
                          </div>
                        )}
                      </td>
                      <td className="py-2 text-right font-mono">
                        {row.promptTokens} / {row.completionTokens}
                      </td>
                      <td className="py-2 text-right font-mono">{formatUsd(row.costUsd)}</td>
                      <td className="py-2 text-right font-mono">{row.latencyMs} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
