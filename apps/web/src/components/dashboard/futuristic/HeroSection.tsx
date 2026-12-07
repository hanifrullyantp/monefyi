import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Lock,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  AUTONOMY_LEVELS,
  formatCompactIdr,
  type Agent,
  type AgentId,
  type AgentRuntimeMap,
  type Autonomy,
  type Decision,
  type FuturisticDashboardData,
  type ProjectItem,
} from '../../../lib/dashboard/futuristicAdapter';
import { AtomOffice } from './AtomOffice';
import { ProjectPortfolioCard } from './ProjectPortfolioCard';
import { Chip, LiveDot, useCountUp } from './primitives';

export type HeroKpiKey = 'projects' | 'cashflow' | 'hrd' | 'pending';

function KpiCardButton({
  label,
  valueText,
  sub,
  toneColor,
  onClick,
}: {
  label: string;
  valueText: string;
  sub: string;
  toneColor?: string;
  onClick: (triggerEl: HTMLElement) => void;
}) {
  return (
    <button
      type="button"
      onClick={(e) => onClick(e.currentTarget)}
      className="panel-flat panel-hover group flex min-w-0 flex-col justify-between px-2 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald/60 sm:px-2.5"
      aria-label={`${label}: ${valueText}. ${sub}. Klik untuk ringkasan`}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="whitespace-nowrap text-[11px] font-semibold tracking-[-0.01em] text-muted" title={label}>
          {label}
        </span>
        <ChevronRight
          size={11}
          className="shrink-0 text-muted opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:text-emerald group-hover:opacity-100"
        />
      </div>
      <div
        className="num mt-1.5 whitespace-nowrap font-medium leading-none tracking-[-0.03em] text-bone tabular-nums text-[clamp(15px,1.4vw,21px)]"
        style={toneColor ? { color: toneColor } : undefined}
      >
        {valueText}
      </div>
      <div
        className="mt-1.5 truncate text-[11px] font-medium text-mist/90"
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
  autonomy,
  decisions,
  onApprove,
  onSelectAgent,
  onSelectProject,
  onSelectKpi,
  onViewAllProjects,
  onOpenCommand,
}: {
  userName: string;
  orgName: string;
  metrics: FuturisticDashboardData['heroMetrics'];
  agents: Agent[];
  projects: ProjectItem[];
  runtime: AgentRuntimeMap;
  systemActive: boolean;
  autonomy: Autonomy;
  decisions: Decision[];
  onApprove: (id: string) => void;
  onSelectAgent: (id: AgentId, triggerEl?: HTMLElement | null) => void;
  onSelectProject: (project: ProjectItem, triggerEl?: HTMLElement | null) => void;
  onSelectKpi: (kpi: HeroKpiKey, triggerEl?: HTMLElement | null) => void;
  onViewAllProjects: () => void;
  onOpenCommand: () => void;
}) {
  const pendingIds = new Set(decisions.map((d) => d.agentId));
  const topDecision = decisions[0];
  const autoMeta =
    AUTONOMY_LEVELS.find((l) => l.level === autonomy) ?? AUTONOMY_LEVELS[2];

  const todayLabel = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const animatedActive = Math.round(useCountUp(metrics.activeProjects, 650));
  const animatedHrd = Math.round(useCountUp(metrics.attendancePresent, 650));
  const animatedPending = Math.round(useCountUp(decisions.length, 650));

  const pendingSub =
    decisions.length > 0
      ? `SOP ${metrics.sopPendingCount} · Draf ${metrics.financePendingCount}`
      : 'Semua SOP aman';

  const cashOutSub = `Keluar ${formatCompactIdr(metrics.outflowRp)}`;
  const projectsSub = `Progres: ${metrics.avgProgress}%`;

  return (
    <section aria-label="Ringkasan Kantor Utama">
      <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1.18fr)_minmax(0,0.82fr)]">
        {/* Left command card: greeting + 4 KPI + embedded 3D AtomOffice + approval */}
        <div
          data-testid="hero-left-card"
          className="panel noise panel-accent relative flex flex-col justify-between gap-4 overflow-hidden p-5 sm:p-6"
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Chip color={systemActive ? 'var(--color-emerald)' : 'var(--color-amber)'}>
                  <LiveDot color={systemActive ? 'var(--color-emerald)' : 'var(--color-amber)'} />
                  {systemActive ? 'Sistem aktif' : 'Sistem dijeda'}
                </Chip>
                <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
                  {orgName || 'FROYEK HQ'} · {todayLabel}
                </span>
              </div>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.06em] text-mint">
                <ShieldCheck size={12} /> Mode {autoMeta.tag}
              </span>
            </div>

            <div>
              <h1 className="display text-[25px] text-bone sm:text-[31px]">
                Selamat datang, {userName}.
              </h1>
              <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-mist">
                Kantor utama memantau{' '}
                <span className="font-medium text-bone">{agents.length} agen otonom</span>{' '}
                dari proses SOP, koordinasi proyek, keuangan, hingga eksekusi lintas modul.
              </p>
            </div>

            {/* 4 live clickable KPIs */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <KpiCardButton
                label="Proyek aktif"
                valueText={`${animatedActive}/${metrics.totalProjects}`}
                sub={projectsSub}
                toneColor="var(--color-emerald)"
                onClick={(el) => onSelectKpi('projects', el)}
              />
              <KpiCardButton
                label="Kas masuk"
                valueText={formatCompactIdr(metrics.inflowRp)}
                sub={cashOutSub}
                toneColor="var(--color-sky)"
                onClick={(el) => onSelectKpi('cashflow', el)}
              />
              <KpiCardButton
                label="SDM hadir"
                valueText={`${animatedHrd}/${metrics.attendanceTotal}`}
                sub="Hadir hari ini"
                toneColor="var(--color-mint)"
                onClick={(el) => onSelectKpi('hrd', el)}
              />
              <KpiCardButton
                label="Menunggu Anda"
                valueText={`${animatedPending}`}
                sub={pendingSub}
                toneColor={
                  decisions.length > 0 ? 'var(--color-amber)' : 'var(--color-emerald)'
                }
                onClick={(el) => onSelectKpi('pending', el)}
              />
            </div>
          </div>

          {/* Embedded 3D Atom Hive filling remaining space inside Hero Card */}
          <div className="flex flex-1 flex-col min-h-[290px]">
            <AtomOffice
              embedded
              agents={agents}
              runtime={runtime}
              systemActive={systemActive}
              pendingAgentIds={pendingIds}
              pendingDecisionsCount={decisions.length}
              onSelectAgent={onSelectAgent}
            />
          </div>

          {/* Bottom command bar & top pending decision */}
          <div className="space-y-2.5">
            {topDecision ? (
              <div className="rounded-xl border border-amber/30 bg-amber/[0.06] p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-amber">
                      <AlertTriangle size={12} /> Butuh tanda tangan · {topDecision.sopCode}
                    </div>
                    <p
                      className="mt-1 truncate text-[12.5px] font-medium text-bone"
                      title={topDecision.title}
                    >
                      {topDecision.title}
                    </p>
                    <p
                      className="mt-0.5 truncate text-[11.5px] text-mist"
                      title={topDecision.impact}
                    >
                      {topDecision.impact}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onApprove(topDecision.id)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald px-3 py-1.5 text-[11.5px] font-medium text-on-accent transition-colors hover:bg-[#34d399]"
                  >
                    <Check size={12} strokeWidth={2.5} /> Setujui
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 rounded-xl border border-emerald/25 bg-emerald/[0.05] px-3 py-2.5">
                <CheckCircle2 size={15} className="shrink-0 text-emerald" />
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-medium text-bone">
                    Tidak ada eskalasi tertunda
                  </p>
                  <p className="text-[11px] text-muted">
                    Seluruh agen menjalankan SOP rutin sesuai batas kewenangan.
                  </p>
                </div>
                <Lock size={13} className="shrink-0 text-emerald/70" />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenCommand}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald px-4 py-2.5 text-[12px] font-medium text-on-accent transition-all hover:bg-[#34d399] hover:shadow-[0_10px_28px_-10px_rgba(16,185,129,0.65)] sm:flex-none"
              >
                <Send size={13} /> Perintahkan Ruang GM
              </button>
              <a
                href="#kendali"
                className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-[var(--lift)] px-3.5 py-2.5 text-[12px] text-mist transition-colors hover:border-emerald/35 hover:text-bone"
              >
                <Sparkles size={13} className="text-emerald" /> Ringkasan & Laporan
                <ChevronRight size={13} />
              </a>
              <button
                type="button"
                onClick={(e) => onSelectAgent('gm', e.currentTarget)}
                className="ml-auto hidden items-center gap-1 font-mono text-[11px] uppercase tracking-[0.06em] text-muted hover:text-emerald sm:inline-flex"
              >
                Audit GM <ArrowUpRight size={12} />
              </button>
            </div>
          </div>
        </div>

        {/* Right Project Portfolio Card matching height of Left Card */}
        <div
          data-testid="hero-right-card"
          className="relative flex min-h-[520px] flex-col xl:min-h-0"
        >
          <div className="flex-1 min-h-0 xl:absolute xl:inset-0">
            <ProjectPortfolioCard
              projects={projects}
              onSelectProject={onSelectProject}
              onViewAllProjects={onViewAllProjects}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
