import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  HelpCircle,
  Lock,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  computeIntegrationSummary,
  INTEGRATION_ARROWS,
  INTEGRATION_FLOW_META,
  type IntegrationArrow,
  type IntegrationFlow,
  type IntegrationStatus,
} from '../../data/integrationMapData';
import {
  fetchIntegrationHealthCheck,
  HealthCheckRpcUnavailableError,
  verifySuperAdminServer,
  type IntegrationHealthSnapshot,
} from '../../services/integrationMapService';

const STATUS_STYLE: Record<
  IntegrationStatus,
  { label: string; badge: string; arrowBg: string; border: string }
> = {
  SIAP: {
    label: 'SIAP',
    badge: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    arrowBg: 'bg-emerald-50 hover:bg-emerald-100 border-emerald-300 text-emerald-900',
    border: 'border-emerald-300',
  },
  SEBAGIAN: {
    label: 'SEBAGIAN',
    badge: 'bg-amber-100 text-amber-900 border-amber-300',
    arrowBg: 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900',
    border: 'border-amber-300',
  },
  BELUM_RUSAK: {
    label: 'BELUM/RUSAK',
    badge: 'bg-rose-100 text-rose-900 border-rose-300',
    arrowBg: 'bg-rose-50 hover:bg-rose-100 border-rose-300 text-rose-900',
    border: 'border-rose-300',
  },
  BELUM_DICEK: {
    label: 'BELUM DICEK',
    badge: 'bg-slate-200 text-slate-800 border-slate-300',
    arrowBg: 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-800',
    border: 'border-slate-300',
  },
};

function formatRp(amount?: number): string {
  if (amount === undefined || amount === null) return '';
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

export default function AdminIntegrationMapPanel() {
  const [authState, setAuthState] = useState<'checking' | 'allowed' | 'denied'>('checking');
  const [authError, setAuthError] = useState<string>('');
  const [flowFilter, setFlowFilter] = useState<'ALL' | IntegrationFlow>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | IntegrationStatus>('ALL');
  const [selectedArrowId, setSelectedArrowId] = useState<string>(INTEGRATION_ARROWS[0]?.id || 'A1');

  const [health, setHealth] = useState<IntegrationHealthSnapshot | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthNote, setHealthNote] = useState<string>('');
  const [lastLocalCheck, setLastLocalCheck] = useState<string>('');

  const runHealthCheck = useCallback(async () => {
    setHealthLoading(true);
    setHealthNote('');
    try {
      const snap = await fetchIntegrationHealthCheck();
      setHealth(snap);
      setLastLocalCheck(snap.checkedAt);
    } catch (err) {
      if (err instanceof HealthCheckRpcUnavailableError) {
        setHealthNote(
          'RPC server admin_integration_health_check() belum di-deploy ke database produksi, sehingga metrik live DB belum bisa diambil langsung dari browser.',
        );
      } else {
        setHealthNote(err instanceof Error ? err.message : 'Gagal mengambil health check server.');
      }
      setLastLocalCheck(new Date().toLocaleString('id-ID'));
    } finally {
      setHealthLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await verifySuperAdminServer();
      if (cancelled) return;
      if (!res.allowed) {
        setAuthState('denied');
        setAuthError(res.error || 'Akses ditolak di server (hanya Super Admin).');
        return;
      }
      setAuthState('allowed');
      void runHealthCheck();
    })();
    return () => {
      cancelled = true;
    };
  }, [runHealthCheck]);

  const summary = useMemo(() => computeIntegrationSummary(INTEGRATION_ARROWS), []);

  const visibleFlows = useMemo(
    () => INTEGRATION_FLOW_META.filter((f) => flowFilter === 'ALL' || f.id === flowFilter),
    [flowFilter],
  );

  const selectedArrow: IntegrationArrow | undefined = useMemo(
    () => INTEGRATION_ARROWS.find((a) => a.id === selectedArrowId) || INTEGRATION_ARROWS[0],
    [selectedArrowId],
  );

  if (authState === 'checking') {
    return (
      <div className="rounded-3xl bg-white border border-[#E5EAE8] p-8 flex items-center justify-center gap-3 text-sm text-[#5B6B7A]">
        <RefreshCw className="w-4 h-4 animate-spin text-[#059669]" />
        <span>Memverifikasi otoritas Super Admin di server (is_super_admin)…</span>
      </div>
    );
  }

  if (authState === 'denied') {
    return (
      <div className="rounded-3xl bg-rose-50 border border-rose-200 p-6 flex items-start gap-3 text-rose-900">
        <Lock className="w-5 h-5 shrink-0 mt-0.5 text-rose-700" />
        <div className="space-y-1">
          <div className="font-extrabold text-sm">Akses Ditolak di Server (403)</div>
          <p className="text-xs leading-relaxed text-rose-800">{authError}</p>
        </div>
      </div>
    );
  }

  const healthCards = health
    ? [
        { label: 'Realisasi Biaya Tanpa Jurnal', count: health.costWithoutJournal.count, amount: health.costWithoutJournal.totalAmount },
        { label: 'Pemasukan Received Tanpa Jurnal', count: health.incomeWithoutJournal.count, amount: health.incomeWithoutJournal.totalAmount },
        { label: 'Opex Tanpa Jurnal', count: health.opexWithoutJournal.count, amount: health.opexWithoutJournal.totalAmount },
        { label: 'Transfer Proyek Tanpa Jurnal', count: health.transferWithoutJournal.count, amount: health.transferWithoutJournal.totalAmount },
        { label: 'Payroll Paid Tanpa Jurnal', count: health.payrollPaidWithoutJournal.count, amount: health.payrollPaidWithoutJournal.totalAmount },
        { label: 'Jurnal Tidak Balance', count: health.unbalancedJournals.count },
        { label: 'Jurnal Merujuk Data Hilang', count: health.danglingJournals.count, amount: health.danglingJournals.totalAmount },
        { label: 'Proyek Completed Belum Tutup', count: health.completedProjectsUnclosed.count },
      ]
    : [];

  return (
    <div className="space-y-5">
      {/* Header + Ringkasan Otomatis */}
      <section className="bg-white rounded-3xl border border-[#E5EAE8] p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-700">
              <ShieldCheck className="w-3.5 h-3.5" /> Diverifikasi Server (`is_super_admin`) · Sumber Data Tunggal
            </div>
            <h3 className="text-base sm:text-lg font-extrabold text-[#0F172A] mt-0.5">
              Peta Integrasi Froyek ({summary.total} Panah · {summary.persentaseSiap}% Siap)
            </h3>
          </div>
          <div className="flex items-center gap-2 text-xs text-[#5B6B7A]">
            <Clock className="w-3.5 h-3.5" />
            <span>Pengecekan terakhir: <strong className="text-[#0F172A]">{lastLocalCheck || '2026-12-09'}</strong></span>
          </div>
        </div>

        {/* KPI Cards dihitung otomatis dari daftar INTEGRATION_ARROWS */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
            <div className="text-[11px] font-bold text-slate-600">Total Panah</div>
            <div className="text-2xl font-black text-[#0F172A] tabular-nums">{summary.total}</div>
            <div className="text-[11px] text-slate-500 font-semibold">{summary.persentaseSiap}% siap</div>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3">
            <div className="text-[11px] font-bold text-emerald-800 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> SIAP
            </div>
            <div className="text-2xl font-black text-emerald-900 tabular-nums">{summary.siap}</div>
            <div className="text-[11px] text-emerald-700">
              {summary.total > 0 ? Math.round((summary.siap / summary.total) * 100) : 0}%
            </div>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3">
            <div className="text-[11px] font-bold text-amber-800 flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" /> SEBAGIAN
            </div>
            <div className="text-2xl font-black text-amber-900 tabular-nums">{summary.sebagian}</div>
            <div className="text-[11px] text-amber-700">
              {summary.total > 0 ? Math.round((summary.sebagian / summary.total) * 100) : 0}%
            </div>
          </div>
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3">
            <div className="text-[11px] font-bold text-rose-800 flex items-center gap-1">
              <XCircle className="w-3.5 h-3.5" /> BELUM/RUSAK
            </div>
            <div className="text-2xl font-black text-rose-900 tabular-nums">{summary.belumRusak}</div>
            <div className="text-[11px] text-rose-700">
              {summary.total > 0 ? Math.round((summary.belumRusak / summary.total) * 100) : 0}%
            </div>
          </div>
          <div className="rounded-2xl border border-slate-300 bg-slate-100 p-3 col-span-2 sm:col-span-1">
            <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
              <HelpCircle className="w-3.5 h-3.5" /> BELUM DICEK
            </div>
            <div className="text-2xl font-black text-slate-800 tabular-nums">{summary.belumDicek}</div>
            <div className="text-[11px] text-slate-600">
              {summary.total > 0 ? Math.round((summary.belumDicek / summary.total) * 100) : 0}%
            </div>
          </div>
        </div>

        {/* Filter Alur & Status */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-[11px] font-bold text-slate-500">Alur:</span>
          {(['ALL', 'A', 'B', 'C', 'D', 'E'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFlowFilter(f)}
              className={`min-h-9 px-3 py-1 rounded-xl text-xs font-extrabold border transition ${
                flowFilter === f
                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                  : 'bg-white text-slate-600 border-[#E5EAE8] hover:bg-slate-50'
              }`}
            >
              {f === 'ALL' ? 'Semua A–E' : `Alur ${f} (${summary.byFlow[f].total})`}
            </button>
          ))}
          <span className="text-[11px] font-bold text-slate-500 sm:ml-3">Status:</span>
          {(
            [
              { id: 'ALL', label: 'Semua' },
              { id: 'SIAP', label: 'SIAP' },
              { id: 'SEBAGIAN', label: 'SEBAGIAN' },
              { id: 'BELUM_RUSAK', label: 'BELUM/RUSAK' },
              { id: 'BELUM_DICEK', label: 'BELUM DICEK' },
            ] as const
          ).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStatusFilter(s.id)}
              className={`min-h-9 px-3 py-1 rounded-xl text-xs font-extrabold border transition ${
                statusFilter === s.id
                  ? 'bg-[#059669] text-white border-[#059669]'
                  : 'bg-white text-slate-600 border-[#E5EAE8] hover:bg-slate-50'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </section>

      {/* Diagram Alur Horizontal A–E + Detail Panel */}
      <div className="grid lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-7 space-y-3">
          {visibleFlows.map((flow) => {
            const arrows = INTEGRATION_ARROWS.filter(
              (a) => a.alur === flow.id && (statusFilter === 'ALL' || a.status === statusFilter),
            );
            if (arrows.length === 0) return null;
            const flowStat = summary.byFlow[flow.id];
            return (
              <section key={flow.id} className="bg-white rounded-3xl border border-[#E5EAE8] p-4 shadow-xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-extrabold text-sm text-[#0F172A]">{flow.title}</h4>
                    <p className="text-[11px] text-[#5B6B7A]">{flow.subtitle}</p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-black bg-slate-100 text-slate-700">
                    {flowStat.siap}/{flowStat.total} SIAP ({flowStat.persentaseSiap}%)
                  </span>
                </div>

                {/* Strip Diagram Alur Horizontal Responsif */}
                <div className="overflow-x-auto pb-2">
                  <div className="flex flex-col gap-2 min-w-[460px]">
                    {arrows.map((arrow) => {
                      const st = STATUS_STYLE[arrow.status];
                      const isSelected = selectedArrow?.id === arrow.id;
                      return (
                        <div key={arrow.id} className="flex items-center gap-2">
                          <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-[#0F172A] min-w-[140px] max-w-[170px] truncate">
                            {arrow.dari}
                          </div>

                          <button
                            type="button"
                            onClick={() => setSelectedArrowId(arrow.id)}
                            className={`flex-1 min-h-11 px-3 py-1.5 rounded-xl border text-left transition flex items-center justify-between gap-2 ${
                              st.arrowBg
                            } ${isSelected ? 'ring-2 ring-[#0F172A] shadow-xs' : ''}`}
                          >
                            <span className="text-[11px] font-black">{arrow.id}</span>
                            <span className="text-[10.5px] font-extrabold">{st.label}</span>
                            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                          </button>

                          <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-[#0F172A] min-w-[145px] max-w-[180px] truncate">
                            {arrow.ke}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>
            );
          })}
        </div>

        {/* Panel Detail Panah Terpilih */}
        <aside className="lg:col-span-5 lg:sticky lg:top-4 bg-white rounded-3xl border border-[#E5EAE8] p-4 sm:p-5 shadow-xs space-y-3">
          {selectedArrow ? (
            <>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-[#0F172A] text-white text-xs font-black">
                    {selectedArrow.id} · Alur {selectedArrow.alur}
                  </span>
                  <span className={`px-2.5 py-1 rounded-lg border text-xs font-extrabold ${STATUS_STYLE[selectedArrow.status].badge}`}>
                    {STATUS_STYLE[selectedArrow.status].label}
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-bold">
                  Prioritas {selectedArrow.prioritas} · {selectedArrow.tanggalCek}
                </span>
              </div>

              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 flex items-center gap-2 text-xs font-extrabold text-[#0F172A]">
                <span>{selectedArrow.dari}</span>
                <ArrowRight className="w-4 h-4 text-slate-500 shrink-0" />
                <span>{selectedArrow.ke}</span>
              </div>

              <div className="space-y-1">
                <div className="text-[11px] font-black uppercase tracking-wider text-slate-500">Bukti (File:Baris & Uji)</div>
                <p className="text-xs text-[#0F172A] leading-relaxed bg-slate-50 rounded-xl p-3 border border-slate-200">
                  {selectedArrow.bukti}
                </p>
              </div>

              <div className="space-y-1">
                <div className="text-[11px] font-black uppercase tracking-wider text-rose-700">Kekurangan</div>
                <p className="text-xs text-[#0F172A] leading-relaxed bg-rose-50/70 rounded-xl p-3 border border-rose-200">
                  {selectedArrow.kekurangan}
                </p>
              </div>

              <div className="space-y-1">
                <div className="text-[11px] font-black uppercase tracking-wider text-emerald-700">Langkah Perbaikan</div>
                <p className="text-xs text-[#0F172A] leading-relaxed bg-emerald-50/70 rounded-xl p-3 border border-emerald-200">
                  {selectedArrow.langkahPerbaikan}
                </p>
              </div>
            </>
          ) : (
            <div className="text-xs text-slate-500">Klik salah satu panah di diagram untuk melihat detailnya.</div>
          )}
        </aside>
      </div>

      {/* Health Check Langsung (Baca-Saja) */}
      <section className="bg-white rounded-3xl border border-[#E5EAE8] p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-[#059669]">
              <Activity className="w-3.5 h-3.5" /> Health Check Langsung Server (Baca-Saja)
            </div>
            <div className="text-xs text-[#5B6B7A] mt-0.5">
              Pengecekan terakhir: <strong>{health?.checkedAt || lastLocalCheck || 'Belum dijalankan'}</strong>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void runHealthCheck()}
            disabled={healthLoading}
            className="min-h-11 px-4 py-2 rounded-xl bg-[#0F172A] text-white text-xs font-extrabold flex items-center gap-2 hover:bg-slate-800 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${healthLoading ? 'animate-spin' : ''}`} />
            {healthLoading ? 'Memeriksa…' : 'Cek Ulang Live DB'}
          </button>
        </div>

        {healthNote && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 leading-relaxed">
            {healthNote}
          </div>
        )}

        {healthCards.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {healthCards.map((c) => {
              const healthy = c.count === 0;
              return (
                <div
                  key={c.label}
                  className={`rounded-2xl border p-3 ${
                    healthy ? 'border-emerald-200 bg-emerald-50/60' : 'border-rose-200 bg-rose-50/70'
                  }`}
                >
                  <div className="text-[11px] font-bold text-slate-700 leading-snug">{c.label}</div>
                  <div className={`text-2xl font-black mt-1 tabular-nums ${healthy ? 'text-emerald-800' : 'text-rose-800'}`}>
                    {c.count}
                  </div>
                  {c.amount !== undefined && (
                    <div className="text-[11px] font-semibold text-slate-600 mt-0.5">{formatRp(c.amount)}</div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
