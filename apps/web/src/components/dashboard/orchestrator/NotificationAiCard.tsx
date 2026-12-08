import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Info,
  PauseCircle,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  BUSINESS_HEALTH_FORMULA,
  DOMAIN_LABELS,
  type OperationalDomain,
} from '@agent-core/businessAuditor';
import { PLAN_STAGES } from '@agent-core/planOrchestrator';
import { useState } from 'react';
import { checkMetricSanity, formatHonestIdr } from '../../../lib/dashboard/honestNumberFormat';
import { Metric } from '../Metric';
import type { OrchestratorOverviewData } from '../../../services/agentPlanService';
import type { OpenRouterQuotaInfo } from '../../../services/kantorAiService';

interface NotificationAiCardProps {
  overview: OrchestratorOverviewData;
  quotaInfo: OpenRouterQuotaInfo | null;
  openRouterConfigured: boolean;
  demoActive: boolean;
  scanning: boolean;
  synthesizing: boolean;
  executing: boolean;
  compact?: boolean;
  onScanNow: () => void;
  onSnoozeNotice: () => void;
  onStartOrContinuePlan: (existingPlanId?: string) => void;
  onOpenPlanPage: (planId?: string) => void;
  onOpenExecutionPage: (planId?: string) => void;
  onOpenModelSettings: () => void;
  onOpenCleanupWizard?: () => void;
  cashInflowAllRp?: number;
  canConfigureAi?: boolean;
}

type NoticeVisualState =
  | 'belum_dipindai'
  | 'rapi'
  | 'ada_masalah'
  | 'menyusun'
  | 'rencana_siap'
  | 'berjalan'
  | 'selesai';

function resolveHasMeasuredScore(overview: OrchestratorOverviewData): {
  hasMeasuredScore: boolean;
  activeDomainCount: number;
  score: number | null;
} {
  const plan = overview.activePlan;
  const notice = overview.notice;
  const health = overview.health ?? plan?.analysis.healthBeforeBreakdown ?? null;
  const activeDomainCount =
    health?.domains?.filter((d) => d.status !== 'perlu_data' && d.score !== null).length ?? 0;

  if (health && activeDomainCount > 0) {
    return {
      hasMeasuredScore: true,
      activeDomainCount,
      score: health.totalScore,
    };
  }

  if (notice && typeof notice.healthScore === 'number' && !health) {
    return {
      hasMeasuredScore: true,
      activeDomainCount: notice.affectedDomains?.length ?? 0,
      score: notice.healthScore,
    };
  }

  return {
    hasMeasuredScore: false,
    activeDomainCount,
    score: null,
  };
}

function resolveNoticeState(
  overview: OrchestratorOverviewData,
  synthesizing: boolean,
  executing: boolean,
  hasMeasuredScore: boolean,
): NoticeVisualState {
  const plan = overview.activePlan;
  if (synthesizing || plan?.status === 'menyusun') return 'menyusun';
  if (executing || plan?.status === 'berjalan') return 'berjalan';
  if (plan?.status === 'menunggu_persetujuan' || plan?.status === 'disetujui') return 'rencana_siap';
  if (plan?.status === 'selesai' || plan?.status === 'sebagian') return 'selesai';
  if (plan?.status === 'dijeda') {
    return plan.currentStage === 'finalisasi' ? 'rencana_siap' : 'menyusun';
  }
  if (
    overview.notice &&
    ['baru', 'dilihat', 'ditunda', 'diproses'].includes(overview.notice.status) &&
    overview.notice.findingCount > 0
  ) {
    return 'ada_masalah';
  }
  if (!hasMeasuredScore) {
    return 'belum_dipindai';
  }
  return 'rapi';
}

const STAGE_LABELS: Record<string, string> = {
  pindai: 'Periksa data',
  akar_masalah: 'Penyebab utama',
  urutan: 'Urutan langkah',
  langkah_agen: 'Tugas tiap bidang',
  validasi: 'Cek keamanan',
  finalisasi: 'Siap dijalankan',
};

function formatRp(amount: number): string {
  return formatHonestIdr(amount, { exact: true });
}

export default function NotificationAiCard({
  overview,
  quotaInfo,
  openRouterConfigured,
  demoActive,
  scanning,
  synthesizing,
  executing,
  compact = false,
  onScanNow,
  onSnoozeNotice,
  onStartOrContinuePlan,
  onOpenPlanPage,
  onOpenExecutionPage,
  onOpenModelSettings,
  onOpenCleanupWizard,
  cashInflowAllRp,
  canConfigureAi = true,
}: NotificationAiCardProps) {
  const [showFormula, setShowFormula] = useState(false);

  const plan = overview.activePlan;
  const notice = overview.notice;
  const health = overview.health ?? plan?.analysis.healthBeforeBreakdown ?? null;
  const { hasMeasuredScore, activeDomainCount, score } = resolveHasMeasuredScore(overview);
  const state = resolveNoticeState(overview, synthesizing, executing, hasMeasuredScore);
  const findingCount = notice?.findingCount ?? health?.openFindingCount ?? overview.findings.length;
  const rupiahImpact = notice?.rupiahImpact ?? health?.totalRupiahImpact ?? 0;
  const affectedDomains: OperationalDomain[] =
    (notice?.affectedDomains?.length ? notice.affectedDomains : health?.affectedDomains) ?? [];

  const toneMap: Record<
    NoticeVisualState,
    { border: string; bg: string; badgeBg: string; badgeText: string; label: string; dotColor: string }
  > = {
    belum_dipindai: {
      border: 'border-slate-300',
      bg: 'bg-slate-50',
      badgeBg: 'bg-slate-700 text-white',
      badgeText: 'Belum Ada Data',
      label: 'Belum ada data operasional untuk dinilai',
      dotColor: '#94a3b8',
    },
    rapi: {
      border: 'border-emerald-300',
      bg: 'bg-[#F0FDF4]',
      badgeBg: 'bg-emerald-700 text-white',
      badgeText: 'Rapi & Terkendali',
      label: `Data bisnis rapi di ${activeDomainCount || 6} domain aktif`,
      dotColor: '#10b981',
    },
    ada_masalah: {
      border: 'border-amber-300',
      bg: 'bg-[#FFFBEB]',
      badgeBg: 'bg-amber-800 text-white',
      badgeText: 'Perlu Perhatian',
      label: notice?.title || `Ditemukan ${findingCount} masalah data bisnis`,
      dotColor: '#f7b955',
    },
    menyusun: {
      border: 'border-sky-300',
      bg: 'bg-[#F0F9FF]',
      badgeBg: 'bg-sky-700 text-white',
      badgeText: 'Menyusun Rencana',
      label: 'General Manager sedang menganalisa akar masalah secara bertahap',
      dotColor: '#7cc9f2',
    },
    rencana_siap: {
      border: 'border-emerald-400',
      bg: 'bg-white',
      badgeBg: 'bg-emerald-700 text-white',
      badgeText: 'Rencana Siap Ditinjau',
      label: plan?.title || 'Rencana Orkestrasi siap persetujuan pemilik',
      dotColor: '#10b981',
    },
    berjalan: {
      border: 'border-indigo-300',
      bg: 'bg-[#EEF2FF]',
      badgeBg: 'bg-indigo-700 text-white',
      badgeText: 'Sedang Berjalan',
      label: `Menjalankan langkah perbaikan (${overview.steps.filter((s) => s.status === 'selesai').length}/${overview.steps.length})`,
      dotColor: '#818cf8',
    },
    selesai: {
      border: 'border-emerald-400',
      bg: 'bg-[#F0FDF4]',
      badgeBg: 'bg-emerald-700 text-white',
      badgeText: plan?.status === 'sebagian' ? 'Selesai Sebagian' : 'Perbaikan Selesai',
      label:
        plan?.healthBefore != null && plan?.healthAfter != null
          ? `Skor Kerapian Bisnis ${plan.healthBefore} → ${plan.healthAfter}/100`
          : 'Rencana perbaikan telah dijalankan',
      dotColor: '#10b981',
    },
  };

  const tone = toneMap[state];

  const doneCount = overview.steps.filter((s) => s.status === 'selesai').length;
  const totalSteps = overview.steps.length;
  const latestEvent = overview.events[0];
  const scoreDisplay = hasMeasuredScore && score !== null ? `${score}/100` : 'Belum ada data';
  const rawSummary =
    state === 'belum_dipindai'
      ? 'Belum ada catatan proyek, belanja, atau absensi yang cukup. Isi transaksi pertama agar kondisi usaha bisa diukur.'
      : state === 'ada_masalah' && notice?.summary
        ? notice.summary
        : state === 'rencana_siap' && plan?.summary
          ? plan.summary
          : state === 'menyusun' && latestEvent
            ? latestEvent.message
            : `Dihitung dari ${activeDomainCount} bagian usaha aktif (${findingCount} hal perlu dirapikan).`;
  const summaryText = rawSummary
    .replace(/Simulasi Demo dari (\d+) akar masalah:\s*/i, 'Simulasi dari $1 catatan perbaikan: ')
    .replace(/\bKelas A\b/g, 'otomatis aman')
    .replace(/\bKelas B\b/g, 'perlu izin Anda')
    .replace(/\bKelas C\b/g, 'perlu jawaban singkat')
    .replace(/Keluhan Sistem \(Kelas D\)/g, 'perlu bantuan teknis');

  if (compact) {
    const impactSanity = checkMetricSanity(
      rupiahImpact > 0 ? rupiahImpact : null,
      cashInflowAllRp,
      'Nilai catatan perlu dicek',
    );
    return (
      <section
        aria-label="Kerapian Data Usaha"
        data-testid="notification-ai-card"
        data-notice-state={state}
        className="panel-flat p-3 sm:p-3.5 text-bone space-y-2"
      >
        {/* Baris 1: Judul ringkas + status + pill skor & dampak terpadu */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: tone.dotColor }}
            />
            <h2 className="text-[13.5px] font-bold text-bone">
              Kerapian Data Usaha
            </h2>
            <span className="rounded-full border border-line bg-panel px-2 py-0.5 text-[11px] font-semibold text-mist">
              {tone.badgeText}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Metric
              variant="pill"
              id="business_tidiness_score"
              compactTitleOverride="Skor"
              value={hasMeasuredScore && score !== null ? score : null}
              tone={
                score == null
                  ? 'neutral'
                  : score >= 75
                    ? 'emerald'
                    : score >= 50
                      ? 'amber'
                      : 'rose'
              }
            />
            <Metric
              variant="pill"
              id="business_tidiness_impact_rp"
              compactTitleOverride="Risiko"
              value={rupiahImpact > 0 ? rupiahImpact : null}
              sanityParentValue={cashInflowAllRp}
              tone={rupiahImpact > 0 ? 'rose' : 'emerald'}
            />
          </div>
        </div>

        {/* Ringkasan 1-2 baris bahasa awam */}
        <p className="text-[12px] leading-relaxed text-mist line-clamp-2">
          {summaryText}
        </p>

        {!impactSanity.ok && impactSanity.warning && (
          <div
            role="status"
            className="flex items-start gap-1.5 rounded-lg border border-amber/35 bg-amber/[0.07] px-2.5 py-1.5 text-[11.5px] text-amber"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{impactSanity.warning}</span>
          </div>
        )}

        {/* Baris aksi kompak agar muat tepat di bawah Asisten Bidang Usaha */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-line/60">
          <div className="flex flex-wrap items-center gap-1.5">
            {onOpenCleanupWizard && (
              <button
                type="button"
                onClick={onOpenCleanupWizard}
                data-testid="open-cleanup-wizard-btn"
                className="inline-flex items-center gap-1 rounded-lg bg-emerald px-2.5 py-1 text-[12px] font-semibold text-on-accent hover:bg-[#34d399]"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Rapikan Data
              </button>
            )}

            {state === 'ada_masalah' && !onOpenCleanupWizard && (
              <button
                type="button"
                disabled={synthesizing}
                onClick={() => onStartOrContinuePlan()}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald px-2.5 py-1 text-[12px] font-semibold text-on-accent hover:bg-[#34d399] disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {synthesizing ? 'Menyusun...' : 'Buat Rencana'}
              </button>
            )}

            {state === 'menyusun' && plan && (
              <button
                type="button"
                disabled={synthesizing}
                onClick={() => onStartOrContinuePlan(plan.id)}
                className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-[12px] font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${synthesizing ? 'animate-spin' : ''}`} />
                {synthesizing ? 'Menjalankan...' : 'Lanjutkan'}
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenPlanPage(plan?.id)}
              data-testid="card-rencana-btn"
              className="inline-flex items-center gap-1 rounded-lg border border-emerald/35 bg-emerald/10 px-2.5 py-1 text-[12px] font-semibold text-emerald hover:bg-emerald/20"
            >
              Rencana{plan ? ` (v${plan.version})` : ''}
              <ArrowRight className="w-3 h-3" />
            </button>

            <button
              type="button"
              onClick={() => onOpenExecutionPage(plan?.id)}
              data-testid="card-perbaikan-btn"
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-panel px-2.5 py-1 text-[12px] font-medium text-bone hover:border-emerald/40 hover:text-emerald"
            >
              Hasil{totalSteps > 0 ? ` (${doneCount}/${totalSteps})` : ''}
            </button>

            <button
              type="button"
              disabled={scanning}
              onClick={onScanNow}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-panel px-2.5 py-1 text-[12px] font-medium text-mist hover:text-bone disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${scanning ? 'animate-spin' : ''}`} />
              {scanning ? 'Cek...' : 'Periksa ulang'}
            </button>

            {canConfigureAi && !openRouterConfigured && !demoActive && (
              <button
                type="button"
                onClick={onOpenModelSettings}
                className="inline-flex items-center gap-1 rounded-lg border border-amber/35 bg-amber/10 px-2 py-1 text-[11.5px] font-medium text-amber"
              >
                Hubungkan AI
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowFormula((v) => !v)}
            className="inline-flex items-center gap-1 text-[12px] font-medium text-mist hover:text-bone"
          >
            <Info className="w-3.5 h-3.5" />
            {showFormula ? 'Tutup rumus' : 'Cara hitung'}
          </button>
        </div>

        {showFormula && (
          <div className="rounded-xl border border-line/70 bg-panel p-3 text-[12.5px] space-y-2">
            <p className="font-semibold text-bone">Cara menghitung Skor Kerapian Data (0–100):</p>
            <p className="text-mist leading-relaxed">{BUSINESS_HEALTH_FORMULA}</p>
            {health?.domains && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {health.domains.map((d) => (
                  <div
                    key={d.domain}
                    className="rounded-lg border border-line/60 bg-[var(--wash)] px-2.5 py-1.5"
                  >
                    <div className="font-semibold text-bone truncate text-[12px]">{d.label}</div>
                    <div className="text-[11.5px] text-mist">
                      {d.status === 'perlu_data' || d.score === null ? (
                        <span className="text-amber">Belum ada data</span>
                      ) : (
                        <span>{d.score}/100 ({d.findingCount} catatan)</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    );
  }

  return (
    <section
      aria-label="Data Kerapian Bisnis"
      data-testid="notification-ai-card"
      data-notice-state={state}
      className={`rounded-2xl border-2 ${tone.border} ${tone.bg} p-4 sm:p-5 shadow-sm text-[#0F172A] space-y-3`}
    >
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
        <div className="space-y-1.5 min-w-0 w-full flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${tone.badgeBg}`}>
              {state === 'ada_masalah' && <AlertTriangle className="w-3.5 h-3.5" />}
              {state === 'rapi' && <CheckCircle2 className="w-3.5 h-3.5" />}
              {state === 'belum_dipindai' && <Info className="w-3.5 h-3.5" />}
              {(state === 'menyusun' || state === 'berjalan') && <Activity className="w-3.5 h-3.5 animate-pulse" />}
              {(state === 'rencana_siap' || state === 'selesai') && <Sparkles className="w-3.5 h-3.5" />}
              Notifikasi AI · {tone.badgeText}
            </span>

            <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#0F172A]">
              Skor Kerapian Bisnis: {scoreDisplay}
            </span>

            {rupiahImpact > 0 && (
              <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 font-mono text-[11px] font-bold text-rose-900">
                Dampak {formatRp(rupiahImpact)}
              </span>
            )}
          </div>

          <h2 className="text-base sm:text-lg font-black text-[#0F172A] leading-snug">
            {tone.label}
          </h2>

          <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">
            {summaryText}
          </p>

          {affectedDomains.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {affectedDomains.map((dom) => (
                <span
                  key={dom}
                  className="text-[11px] font-semibold px-2 py-0.5 rounded-md border border-slate-200 bg-white text-[#1E293B]"
                >
                  {DOMAIN_LABELS[dom] ?? dom}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Meter Kuota OpenRouter */}
        <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs w-full lg:w-auto lg:min-w-[220px] space-y-1 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-[#0F172A]">Kuota OpenRouter</span>
            <span className="font-mono text-[11px] text-[#475569]">
              {demoActive
                ? 'DEMO'
                : openRouterConfigured
                  ? quotaInfo?.isFreeTier
                    ? ':free 1000/hr'
                    : 'Aktif'
                  : 'Belum diset'}
            </span>
          </div>
          {demoActive ? (
            <p className="text-[11px] text-[#475569]">Simulasi 0 panggilan LLM berbayar.</p>
          ) : !openRouterConfigured ? (
            <button
              type="button"
              onClick={onOpenModelSettings}
              className="text-[11px] font-bold text-amber-800 hover:underline inline-flex items-center gap-1"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              MENUNGGU_KUNCI_OPENROUTER →
            </button>
          ) : (
            <div className="text-[11px] text-[#334155] font-mono">
              {quotaInfo?.limitRemaining != null
                ? `Sisa kuota: ${quotaInfo.limitRemaining}`
                : 'Batas aman: ≤20 req/mnt'}
              {quotaInfo?.usageDaily != null ? ` · Pakai hari ini: ${quotaInfo.usageDaily}` : ''}
            </div>
          )}
        </div>
      </div>

      {/* Progress Stage untuk status 'menyusun' */}
      {state === 'menyusun' && plan && (
        <div className="rounded-xl border border-sky-200 bg-white p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-[#0F172A]">
              Tahap Penyusunan ({plan.requestCount}/{plan.requestBudget} permintaan AI)
            </span>
            {plan.status === 'dijeda' && (
              <span className="inline-flex items-center gap-1 text-amber-800 font-bold">
                <PauseCircle className="w-3.5 h-3.5" /> Dijeda menunggu kuota
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PLAN_STAGES.map((st, idx) => {
              const curIdx = PLAN_STAGES.indexOf(plan.currentStage as (typeof PLAN_STAGES)[number]);
              const isDone = curIdx > idx;
              const isCur = curIdx === idx;
              return (
                <span
                  key={st}
                  className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold border ${
                    isDone
                      ? 'bg-emerald-100 border-emerald-300 text-emerald-900'
                      : isCur
                        ? 'bg-sky-700 border-sky-800 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  {idx + 1}. {STAGE_LABELS[st] ?? st}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Bar Aksi */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/80">
        <div className="flex flex-wrap items-center gap-2">
          {state === 'ada_masalah' && (
            <>
              <button
                type="button"
                disabled={synthesizing}
                onClick={() => onStartOrContinuePlan()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-2 text-xs font-bold text-white shadow-xs disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {synthesizing ? 'Menyusun rencana...' : 'Susun rencana perbaikan'}
              </button>
              <button
                type="button"
                onClick={onSnoozeNotice}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-[#1E293B]"
              >
                <Clock className="w-3.5 h-3.5" />
                Tinjau nanti (24 jam)
              </button>
            </>
          )}

          {state === 'menyusun' && plan && (
            <button
              type="button"
              disabled={synthesizing}
              onClick={() => onStartOrContinuePlan(plan.id)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-700 hover:bg-sky-800 px-3.5 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${synthesizing ? 'animate-spin' : ''}`} />
              {synthesizing ? 'Menjalankan tahap...' : 'Lanjutkan penyusunan'}
            </button>
          )}

          {state === 'rencana_siap' && plan && (
            <button
              type="button"
              onClick={() => onOpenPlanPage(plan.id)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-2 text-xs font-bold text-white shadow-xs"
            >
              Buka Halaman Rencana (v{plan.version})
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}

          {(state === 'berjalan' || state === 'selesai') && plan && (
            <button
              type="button"
              onClick={() => onOpenExecutionPage(plan.id)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-2 text-xs font-bold text-white shadow-xs"
            >
              Buka Halaman Perbaikan ({doneCount}/{totalSteps})
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}

          {state === 'selesai' && (
            <button
              type="button"
              disabled={synthesizing}
              onClick={() => onStartOrContinuePlan()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-bold text-[#0F172A]"
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
              Susun rencana baru
            </button>
          )}

          <button
            type="button"
            disabled={scanning}
            onClick={onScanNow}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-[#1E293B] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
            {scanning ? 'Memindai...' : 'Pindai ulang'}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowFormula((v) => !v)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#475569] hover:text-[#0F172A]"
        >
          <Info className="w-3.5 h-3.5" />
          {showFormula ? 'Tutup rumus skor' : 'Cara hitung skor'}
        </button>
      </div>

      {showFormula && (
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs space-y-2">
          <p className="font-semibold text-[#0F172A]">Rumus Transparan Skor Kerapian Bisnis (0–100):</p>
          <p className="text-[#475569] leading-relaxed">{BUSINESS_HEALTH_FORMULA}</p>
          {health?.domains && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-1">
              {health.domains.map((d) => (
                <div
                  key={d.domain}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 space-y-0.5"
                >
                  <div className="font-bold text-[#0F172A] truncate">{d.label}</div>
                  <div className="font-mono text-[11px] text-[#334155]">
                    {d.status === 'perlu_data' || d.score === null ? (
                      <span className="text-amber-800 font-semibold">Perlu data</span>
                    ) : (
                      <span>{d.score}/100 ({d.findingCount} temuan)</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
