import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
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
import { formatHonestIdr } from '../../../lib/dashboard/honestNumberFormat';
import type { OrchestratorOverviewData } from '../../../services/agentPlanService';
import type { OpenRouterQuotaInfo } from '../../../services/kantorAiService';

export type HealthSubCardKey = 'score' | 'impact' | 'progress';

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
  onSelectHealthCard?: (key: HealthSubCardKey) => void;
  onOpenGuidedWizard?: () => void;
  canConfigureAi?: boolean;
}

type NoticeVisualState =
  | 'belum_dipindai'
  | 'rapi'
  | 'ada_masalah'
  | 'menyusun'
  | 'tertunda'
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
    health?.domains?.filter((d) => d.status === 'aktif' && d.score !== null).length ?? 0;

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
  if (plan?.status === 'tertunda') return 'tertunda';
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
  pindai: 'Pindai',
  akar_masalah: 'Akar Masalah',
  urutan: 'Urutan',
  langkah_agen: 'Langkah Agen',
  validasi: 'Validasi',
  finalisasi: 'Finalisasi',
};

function formatRp(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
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
  onSelectHealthCard,
  onOpenGuidedWizard,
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
      label: `Data usaha rapi di ${activeDomainCount || 6} bidang usaha`,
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
      label: 'AI sedang menyusun rencana perbaikan bertahap',
      dotColor: '#7cc9f2',
    },
    tertunda: {
      border: 'border-amber-400',
      bg: 'bg-[#FFFBEB]',
      badgeBg: 'bg-amber-800 text-white',
      badgeText: 'Tertunda · Perlu Dilanjutkan',
      label: 'Penyusunan rencana sempat terhenti',
      dotColor: '#f59e0b',
    },
    rencana_siap: {
      border: 'border-emerald-400',
      bg: 'bg-white',
      badgeBg: 'bg-emerald-700 text-white',
      badgeText: 'Rencana Siap Ditinjau',
      label: plan?.title || 'Rencana perbaikan data siap Anda tinjau',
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
  const summaryText =
    state === 'belum_dipindai'
      ? 'Belum ada data proyek, rencana anggaran (RAP), pengeluaran, atau absensi tim yang masuk. Isi data atau periksa ulang agar nilai kerapian usaha bisa dihitung.'
      : state === 'tertunda'
        ? plan?.stalledReason || 'Penyusunan terhenti karena batas waktu atau kuota. Klik Coba lagi untuk melanjutkan tanpa mengulang dari awal.'
        : state === 'ada_masalah' && notice?.summary
        ? notice.summary
        : state === 'rencana_siap' && plan?.summary
          ? plan.summary
          : state === 'menyusun' && latestEvent
            ? latestEvent.message
            : `Dihitung langsung dari ${activeDomainCount} bidang usaha (${findingCount} catatan perlu dirapikan).`;

  if (compact) {
    const domainsPreview =
      affectedDomains.length > 0
        ? affectedDomains
            .map((dom) => DOMAIN_LABELS[dom] ?? dom)
            .slice(0, 2)
            .join(' · ')
        : '';

    return (
      <section
        aria-label="Data Kerapian Bisnis"
        data-testid="notification-ai-card"
        data-notice-state={state}
        className="panel-flat p-3.5 sm:p-4 text-bone space-y-3"
      >
        {/* Header Data Kerapian Bisnis + 1 tombol Mulai Perbaiki */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: tone.dotColor }}
            />
            <h2 className="text-[13.5px] font-semibold text-bone">
              Data Kerapian Bisnis
            </h2>
            <span className="rounded-full border border-line/70 bg-panel px-2.5 py-0.5 text-[11.5px] font-medium text-mist">
              {tone.badgeText}
            </span>
          </div>

          <button
            type="button"
            onClick={() => onOpenPlanPage(plan?.id)}
            data-testid="mulai-perbaiki-btn"
            className="inline-flex min-h-[44px] sm:min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg bg-emerald px-3 py-1.5 text-[12px] font-semibold text-on-accent transition-colors hover:bg-[#34d399]"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Mulai Perbaiki</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 3 kartu ringkas klik-untuk-detail: Nilai Data Usaha, Catatan Perlu Dicek, & Tahap Perbaikan */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <button
            type="button"
            data-testid="health-card-score"
            onClick={() =>
              onSelectHealthCard ? onSelectHealthCard('score') : onOpenPlanPage(plan?.id)
            }
            className="panel-hover group flex min-w-0 flex-col justify-between rounded-xl border border-line bg-panel px-3 py-2.5 text-left transition-colors hover:border-emerald/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald/60"
          >
            <div className="flex w-full items-center justify-between gap-1">
              <span className="text-[11.5px] font-semibold tracking-[-0.01em] text-muted">
                Nilai Data Usaha
              </span>
              <ChevronRight
                size={12}
                className="shrink-0 text-muted opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:text-emerald group-hover:opacity-100"
              />
            </div>
            <div
              className="num mt-1.5 whitespace-nowrap text-[18px] sm:text-[20px] font-bold leading-tight tracking-[-0.02em] text-bone tabular-nums"
              style={hasMeasuredScore ? { color: tone.dotColor } : undefined}
            >
              {scoreDisplay}
            </div>
            <div className="mt-1 text-[11.5px] font-medium leading-snug text-mist/90">
              {findingCount > 0
                ? `${findingCount} hal perlu dirapikan`
                : hasMeasuredScore
                  ? `Rapi di ${activeDomainCount || 6} bidang`
                  : 'Belum cukup data'}
            </div>
          </button>

          <button
            type="button"
            data-testid="health-card-impact"
            onClick={() =>
              onSelectHealthCard ? onSelectHealthCard('impact') : onOpenPlanPage(plan?.id)
            }
            className="panel-hover group flex min-w-0 flex-col justify-between rounded-xl border border-line bg-panel px-3 py-2.5 text-left transition-colors hover:border-emerald/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald/60"
          >
            <div className="flex w-full items-center justify-between gap-1">
              <span className="text-[11.5px] font-semibold tracking-[-0.01em] text-muted">
                Catatan Perlu Dicek
              </span>
              <ChevronRight
                size={12}
                className="shrink-0 text-muted opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:text-emerald group-hover:opacity-100"
              />
            </div>
            <div
              className="num mt-1.5 whitespace-nowrap text-[18px] sm:text-[20px] font-bold leading-tight tracking-[-0.02em] tabular-nums"
              style={{
                color:
                  rupiahImpact > 0
                    ? 'var(--color-rose)'
                    : 'var(--color-emerald)',
              }}
            >
              {rupiahImpact > 0 ? formatHonestIdr(rupiahImpact) : 'Rp 0'}
            </div>
            <div className="num mt-1 text-[11.5px] font-medium leading-snug text-mist/90 tabular-nums">
              {rupiahImpact > 0
                ? formatHonestIdr(rupiahImpact, { exact: true })
                : 'Tanpa selisih nilai'}
            </div>
          </button>

          <button
            type="button"
            data-testid="health-card-progress"
            onClick={() =>
              onSelectHealthCard ? onSelectHealthCard('progress') : onOpenPlanPage(plan?.id)
            }
            className="panel-hover group flex min-w-0 flex-col justify-between rounded-xl border border-line bg-panel px-3 py-2.5 text-left transition-colors hover:border-emerald/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald/60"
          >
            <div className="flex w-full items-center justify-between gap-1">
              <span className="text-[11.5px] font-semibold tracking-[-0.01em] text-muted">
                Tahap Perbaikan
              </span>
              <ChevronRight
                size={12}
                className="shrink-0 text-muted opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:text-emerald group-hover:opacity-100"
              />
            </div>
            <div className="num mt-1.5 whitespace-nowrap text-[18px] sm:text-[20px] font-bold leading-tight tracking-[-0.02em] text-bone tabular-nums">
              {totalSteps > 0
                ? `${doneCount}/${totalSteps} langkah`
                : affectedDomains.length > 0
                  ? `${affectedDomains.length} bidang`
                  : `${activeDomainCount || 0}/6 bidang`}
            </div>
            <div
              className="mt-1 truncate text-[11.5px] font-medium leading-snug text-mist/90"
              title={domainsPreview || summaryText}
            >
              {affectedDomains.length > 0
                ? `${affectedDomains.length} bidang usaha terkait`
                : plan
                  ? `Rencana v${plan.version} siap`
                  : 'Lihat detail perbaikan'}
            </div>
          </button>
        </div>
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
                Perlu dicek {formatRp(rupiahImpact)}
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

        {/* Status Asisten AI (bahasa awam) */}
        <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs w-full lg:w-auto lg:min-w-[220px] space-y-1 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-[#0F172A]">Status Asisten AI</span>
            <span className="font-mono text-[11px] text-[#475569]">
              {demoActive
                ? 'Mode Latihan'
                : openRouterConfigured
                  ? 'Aktif'
                  : 'Belum aktif'}
            </span>
          </div>
          {demoActive ? (
            <p className="text-[11px] text-[#475569]">Mode latihan aman tanpa mengubah data asli.</p>
          ) : !openRouterConfigured ? (
            <button
              type="button"
              onClick={onOpenModelSettings}
              className="text-[11px] font-bold text-amber-800 hover:underline inline-flex items-center gap-1"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              Belum Diaktifkan (Atur di Pengaturan) →
            </button>
          ) : (
            <div className="text-[11px] text-[#334155]">
              {quotaInfo?.limitRemaining != null
                ? `Sisa kuota harian: ${quotaInfo.limitRemaining}`
                : 'Asisten AI siap digunakan'}
              {quotaInfo?.usageDaily != null ? ` · Terpakai hari ini: ${quotaInfo.usageDaily}` : ''}
            </div>
          )}
        </div>
      </div>

      {/* Progress Stage untuk status 'menyusun' */}
      {state === 'menyusun' && plan && (
        <div className="rounded-xl border border-sky-200 bg-white p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-[#0F172A]">
              Sedang Menyusun Rencana (Tahap {Math.max(1, PLAN_STAGES.indexOf(plan.currentStage as (typeof PLAN_STAGES)[number]) + 1)} dari {PLAN_STAGES.length})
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

          {(state === 'menyusun' || state === 'tertunda') && plan && (
            <button
              type="button"
              disabled={synthesizing}
              onClick={() => onStartOrContinuePlan(plan.id)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-sky-700 hover:bg-sky-800 px-3.5 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${synthesizing ? 'animate-spin' : ''}`} />
              {synthesizing ? 'Menjalankan tahap...' : state === 'tertunda' ? 'Coba lagi' : 'Lanjutkan penyusunan'}
            </button>
          )}

          {(state === 'ada_masalah' || state === 'rencana_siap') && onOpenGuidedWizard && (
            <button
              type="button"
              onClick={onOpenGuidedWizard}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-emerald-600 bg-emerald-50 hover:bg-emerald-100 px-3.5 py-2 text-xs font-bold text-emerald-900"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Bimbing saya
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
                    {d.status === 'perlu_data' || d.status === 'belum_dipindai' || d.score === null ? (
                      <span className="text-amber-800 font-semibold">Belum dipindai</span>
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
