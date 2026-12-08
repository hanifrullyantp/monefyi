import type { ReactNode } from 'react';
import {
  ArrowUpRight,
  ChevronRight,
  HelpCircle,
  Info,
  Send,
  Sparkles,
} from 'lucide-react';
import {
  formatCompactIdr,
  type Agent,
  type AgentId,
  type AgentRuntimeMap,
  type Autonomy,
  type Decision,
  type FuturisticDashboardData,
  type ProjectItem,
} from '../../../lib/dashboard/futuristicAdapter';
import type { AgentWorkSummary } from '../../../services/workItemsService';
import { AtomOffice } from './AtomOffice';
import { ProjectPortfolioCard } from './ProjectPortfolioCard';
import { Chip, LiveDot, useCountUp } from './primitives';

export type HeroKpiKey = 'projects' | 'cashflow' | 'hrd' | 'pending';

function KpiCardButton({
  label,
  periodTag,
  valueText,
  sub,
  infoTooltip,
  toneColor,
  onClick,
}: {
  label: string;
  periodTag?: string;
  valueText: string;
  sub: string;
  infoTooltip?: string;
  toneColor?: string;
  onClick: (triggerEl: HTMLElement) => void;
}) {
  return (
    <button
      type="button"
      onClick={(e) => onClick(e.currentTarget)}
      className="panel-flat panel-hover group flex min-w-0 flex-col justify-between px-2 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald/60 sm:px-2.5"
      aria-label={`${label}${periodTag ? ` (${periodTag})` : ''}: ${valueText}. ${sub}. Klik untuk ringkasan`}
      title={infoTooltip}
    >
      <div className="flex items-center justify-between gap-1">
        <span
          className="inline-flex items-center gap-1 whitespace-nowrap text-[11.5px] font-semibold tracking-[-0.01em] text-muted"
          title={infoTooltip || label}
        >
          <span>{label}</span>
          {infoTooltip && <Info size={11} className="shrink-0 opacity-65" aria-hidden="true" />}
        </span>
        <ChevronRight
          size={12}
          className="shrink-0 text-muted opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:text-emerald group-hover:opacity-100"
        />
      </div>
      <div className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
        <div
          className="num whitespace-nowrap font-bold leading-tight tracking-[-0.02em] text-bone tabular-nums text-[18px] sm:text-[20px]"
          style={toneColor ? { color: toneColor } : undefined}
        >
          {valueText}
        </div>
        {periodTag && (
          <span className="whitespace-nowrap text-[10px] font-medium text-muted">{periodTag}</span>
        )}
      </div>
      <div
        className="mt-1 truncate text-[11.5px] font-medium text-mist/90"
        title={sub}
      >
        {sub}
      </div>
    </button>
  );
}

export function HeroSection({
  userName,
  orgName,
  metrics,
  agents,
  projects,
  runtime,
  systemActive,
  decisions,
  workSummaries,
  workSummaryTotalPending,
  businessHealthSlot,
  topRecommendationsSlot,
  showAgentStrip = true,
  onSelectAgent,
  onSelectProject,
  onSelectKpi,
  onViewAllProjects,
  onOpenCommand,
  onOpenMonitor,
  onOpenHelpTour,
}: {
  userName: string;
  orgName: string;
  metrics: FuturisticDashboardData['heroMetrics'];
  agents: Agent[];
  projects: ProjectItem[];
  runtime: AgentRuntimeMap;
  systemActive: boolean;
  autonomy?: Autonomy;
  decisions: Decision[];
  workSummaries?: Record<AgentId, AgentWorkSummary>;
  workSummaryTotalPending?: number;
  businessHealthSlot?: ReactNode;
  topRecommendationsSlot?: ReactNode;
  showAgentStrip?: boolean;
  onSelectAgent: (id: AgentId, triggerEl?: HTMLElement | null) => void;
  onSelectProject: (project: ProjectItem, triggerEl?: HTMLElement | null) => void;
  onSelectKpi: (kpi: HeroKpiKey, triggerEl?: HTMLElement | null) => void;
  onViewAllProjects: () => void;
  onOpenCommand: () => void;
  onOpenMonitor?: () => void;
  onOpenHelpTour?: () => void;
}) {
  const pendingIds = new Set(decisions.map((d) => d.agentId));

  const todayLabel = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const effectivePendingCount =
    typeof workSummaryTotalPending === 'number' ? workSummaryTotalPending : decisions.length;
  const animatedActive = Math.round(useCountUp(metrics.activeProjects, 650));
  const animatedHrd = Math.round(useCountUp(metrics.attendancePresent, 650));
  const animatedPending = Math.round(useCountUp(effectivePendingCount, 650));

  const pendingSub =
    effectivePendingCount > 0
      ? 'Perlu izin Anda'
      : 'Semua aman terkendali';

  const cashOutSub = `Keluar ${formatCompactIdr(metrics.outflowRp)}`;
  const projectsSub = `Rata-rata aktif: ${metrics.avgProgress}%`;

  return (
    <section aria-label="Ringkasan Kantor Utama" className="min-w-0">
      <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-[minmax(0,1.18fr)_minmax(0,0.82fr)]">
        {/* Left command card: greeting + 4 KPI + 1-row Agent Froyek + Data Kerapian Bisnis + command CTA */}
        <div
          data-testid="hero-left-card"
          className="panel noise panel-accent relative flex min-w-0 flex-col justify-between gap-4 overflow-hidden p-3.5 sm:p-6"
        >
          <div className="space-y-4">
            <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <Chip color={systemActive ? 'var(--color-emerald)' : 'var(--color-amber)'}>
                  <LiveDot color={systemActive ? 'var(--color-emerald)' : 'var(--color-amber)'} />
                  {systemActive ? 'Sistem aktif' : 'Sistem dijeda'}
                </Chip>
                <span className="text-[11.5px] font-medium text-muted truncate">
                  {orgName || 'Usaha Anda'} · {todayLabel}
                </span>
              </div>
              {onOpenHelpTour && (
                <button
                  type="button"
                  onClick={onOpenHelpTour}
                  data-testid="dashboard-bantuan-btn"
                  className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1 rounded-full border border-line bg-panel px-3 py-1.5 sm:px-2.5 sm:py-1 text-[11.5px] font-semibold text-mist hover:border-emerald/45 hover:text-bone"
                >
                  <HelpCircle size={13} className="text-emerald" />
                  <span>Bantuan</span>
                </button>
              )}
            </div>

            <div className="min-w-0">
              <h1 className="display break-words text-[22px] leading-tight text-bone sm:text-[26px]">
                Selamat datang, {userName}.
              </h1>
              <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-mist">
                Ringkasan proyek, arus kas, dan aktivitas tim Anda hari ini.
              </p>
            </div>

            {/* 4 live clickable KPIs */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <KpiCardButton
                label="Proyek aktif"
                periodTag="Saat ini"
                valueText={`${animatedActive}/${metrics.totalProjects}`}
                sub={projectsSub}
                infoTooltip="Jumlah proyek berstatus Aktif dibanding total proyek. Progres rata-rata dihitung dari seluruh proyek aktif."
                toneColor="var(--color-emerald)"
                onClick={(el) => onSelectKpi('projects', el)}
              />
              <KpiCardButton
                label="Kas masuk"
                periodTag="Sejak awal"
                valueText={formatCompactIdr(metrics.inflowRp)}
                sub={cashOutSub}
                infoTooltip="Total seluruh uang masuk dan biaya keluar proyek sejak awal tercatat di Froyek."
                toneColor="var(--color-sky)"
                onClick={(el) => onSelectKpi('cashflow', el)}
              />
              <KpiCardButton
                label="Tim hadir"
                periodTag="Hari ini"
                valueText={`${animatedHrd}/${metrics.attendanceTotal}`}
                sub="Tercatat absen hari ini"
                infoTooltip="Jumlah anggota tim yang tercatat hadir hari ini dibanding total anggota aktif terdaftar."
                toneColor="var(--color-mint)"
                onClick={(el) => onSelectKpi('hrd', el)}
              />
              <KpiCardButton
                label="Menunggu Anda"
                periodTag="Perlu dicek"
                valueText={`${animatedPending}`}
                sub={pendingSub}
                infoTooltip="Jumlah usulan atau draf dari AI yang menunggu Anda setujui atau tolak."
                toneColor={
                  effectivePendingCount > 0 ? 'var(--color-amber)' : 'var(--color-emerald)'
                }
                onClick={(el) => onSelectKpi('pending', el)}
              />
            </div>

            {businessHealthSlot}

            {topRecommendationsSlot}
          </div>

          {showAgentStrip && (
            <AtomOffice
              embedded
              agents={agents}
              runtime={runtime}
              systemActive={systemActive}
              pendingAgentIds={pendingIds}
              workSummaries={workSummaries}
              onSelectAgent={onSelectAgent}
              onOpenChat={onOpenCommand}
              onOpenMonitor={onOpenMonitor}
            />
          )}

          {/* Data Kerapian Bisnis ringkas & tombol komando */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenCommand}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald px-4 py-2.5 text-[12px] font-medium text-on-accent transition-all hover:bg-[#34d399] hover:shadow-[0_10px_28px_-10px_rgba(16,185,129,0.65)] sm:flex-none"
              >
                <Send size={13} /> Minta bantuan AI
              </button>
              <a
                href="#kendali"
                className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-[var(--lift)] px-3.5 py-2.5 text-[12px] text-mist transition-colors hover:border-emerald/35 hover:text-bone"
              >
                <Sparkles size={13} className="text-emerald" /> Ringkasan &amp; Laporan
                <ChevronRight size={13} />
              </a>
              {showAgentStrip && (
                <button
                  type="button"
                  onClick={(e) => onSelectAgent('gm', e.currentTarget)}
                  className="ml-auto hidden items-center gap-1 font-mono text-[11px] uppercase tracking-[0.06em] text-muted hover:text-emerald sm:inline-flex"
                >
                  Lihat catatan kerja AI <ArrowUpRight size={12} />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right Proyek Card matching height of Left Card */}
        <div
          data-testid="hero-right-card"
          className="relative flex min-h-[260px] min-w-0 flex-col xl:min-h-0"
        >
          <div className="flex-1 min-h-0 xl:absolute xl:inset-0">
            <ProjectPortfolioCard
              projects={projects}
              onSelectProject={onSelectProject}
              onViewAllProjects={onViewAllProjects}
              onSelectSummary={() => onSelectKpi('projects')}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
