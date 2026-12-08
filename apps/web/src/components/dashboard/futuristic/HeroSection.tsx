import type { ReactNode } from 'react';
import {
  BellRing,
  Calendar,
  HelpCircle,
  Lock,
  PlusCircle,
  Receipt,
  Sparkles,
} from 'lucide-react';
import type {
  Agent,
  AgentId,
  AgentRuntimeMap,
  Autonomy,
  Decision,
  ProjectItem,
} from '../../../lib/dashboard/futuristicAdapter';
import type {
  DashboardPeriodKey,
  DashboardPeriodOption,
  PeriodBusinessSnapshot,
} from '../../../lib/dashboard/dashboardPeriodMetrics';
import {
  formatFriendlyUserName,
  formatHonestIdr,
} from '../../../lib/dashboard/honestNumberFormat';
import { Metric } from '../Metric';
import { AtomOffice } from './AtomOffice';
import { ProjectPortfolioCard } from './ProjectPortfolioCard';
import { LiveDot } from './primitives';

export type HeroKpiKey = 'projects' | 'cashflow' | 'receivables' | 'hrd' | 'pending';

export function HeroSection({
  userName,
  orgName,
  periodSnapshot,
  periodOptions,
  selectedPeriod,
  onChangePeriod,
  hasTransactions = true,
  agents,
  projects,
  runtime,
  systemActive,
  decisions,
  businessHealthSlot,
  onSelectAgent,
  onSelectProject,
  onSelectKpi,
  onViewAllProjects,
  onOpenQuickExpense,
  onOpenReceivables,
  onOpenCommand,
  onOpenMonitor,
  onOpenProjectsModule,
}: {
  userName: string;
  orgName: string;
  periodSnapshot: PeriodBusinessSnapshot;
  periodOptions: DashboardPeriodOption[];
  selectedPeriod: DashboardPeriodKey;
  onChangePeriod: (period: DashboardPeriodKey) => void;
  hasTransactions?: boolean;
  agents: Agent[];
  projects: ProjectItem[];
  runtime: AgentRuntimeMap;
  systemActive: boolean;
  autonomy?: Autonomy;
  decisions: Decision[];
  businessHealthSlot?: ReactNode;
  onSelectAgent?: (id: AgentId) => void;
  onSelectProject?: (project: ProjectItem) => void;
  onSelectKpi: (kpi: HeroKpiKey) => void;
  onViewAllProjects?: () => void;
  onOpenQuickExpense?: () => void;
  onOpenReceivables?: () => void;
  onOpenCommand: () => void;
  onOpenMonitor?: () => void;
  onOpenProjectsModule?: () => void;
}) {
  const friendlyName = formatFriendlyUserName(userName);
  const pendingIds = new Set(decisions.map((d) => d.agentId));

  const todayLabel = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const isBrandNewOrg = periodSnapshot.totalProjects === 0 && !hasTransactions;

  return (
    <section aria-label="Ringkasan Kantor Utama">
      <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1.18fr)_minmax(0,0.82fr)]">
        {/* KARTU 1 (KIRI): Filter Periode + Kondisi Bisnis Anda (ringkas) + 6 Agent + Kerapian Data Usaha + CTA */}
        <div
          data-testid="hero-left-card"
          className="panel panel-accent flex min-w-0 flex-col justify-between gap-3.5 p-4 sm:p-5"
        >
          {/* Baris 1: Identitas usaha + tanggal di kiri, Filter Periode di kanan atas Card 1 */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-1.5 text-[12px] font-medium text-mist">
                <LiveDot color={systemActive ? '#10b981' : '#f7b955'} />
                <span className="truncate font-semibold text-bone">
                  {orgName || 'Usaha Anda'}
                </span>
                <span className="hidden sm:inline text-muted">·</span>
                <span className="hidden sm:inline truncate">{todayLabel}</span>
              </div>

              {/* Filter Dropdown Periode di kanan atas Card 1 */}
              <label className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-line bg-[var(--lift)] px-2.5 py-1 text-[12px] text-mist focus-within:border-emerald/50">
                <Calendar size={13} className="shrink-0 text-emerald" />
                <span className="sr-only">Pilih periode kondisi bisnis</span>
                <select
                  data-testid="business-period-select"
                  aria-label="Pilih periode kondisi bisnis"
                  value={selectedPeriod}
                  onChange={(e) => onChangePeriod(e.target.value as DashboardPeriodKey)}
                  className="cursor-pointer bg-transparent font-semibold text-bone outline-none pr-1"
                >
                  {periodOptions.map((opt) => (
                    <option
                      key={opt.key}
                      value={opt.key}
                      className="bg-panel text-bone"
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Sapaan sederhana */}
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h1 className="display text-[22px] sm:text-[25px] font-bold text-bone leading-tight">
                  Selamat datang, {friendlyName}.
                </h1>
                <p className="mt-0.5 text-[13px] text-mist">
                  Kondisi bisnis Anda · {periodSnapshot.shortPeriodLabel} (klik kartu untuk rincian)
                </p>
              </div>
              {decisions.length > 0 && (
                <button
                  type="button"
                  onClick={() => onSelectKpi('pending')}
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber/40 bg-amber/15 px-2.5 py-1 text-[12px] font-semibold text-amber hover:bg-amber/20"
                >
                  <Lock size={12} />
                  <span>{decisions.length} perlu izin Anda</span>
                </button>
              )}
            </div>

            {/* Panduan pengguna baru bila belum ada data sama sekali */}
            {isBrandNewOrg && (
              <div
                data-testid="empty-org-onboarding-card"
                className="rounded-xl border border-emerald/35 bg-emerald/[0.06] p-3 space-y-2"
              >
                <div className="flex items-center gap-1.5 text-[13.5px] font-bold text-bone">
                  <Sparkles size={15} className="text-emerald shrink-0" />
                  <span>Baru mulai? Isi 1 data pertama agar laporan bisnis berjalan otomatis:</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {onOpenProjectsModule && (
                    <button
                      type="button"
                      onClick={onOpenProjectsModule}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald px-3 py-1.5 text-[12.5px] font-semibold text-on-accent hover:bg-[#34d399]"
                    >
                      <PlusCircle size={14} /> 1. Tambah proyek pertama
                    </button>
                  )}
                  {onOpenQuickExpense && (
                    <button
                      type="button"
                      onClick={onOpenQuickExpense}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-panel px-3 py-1.5 text-[12.5px] font-semibold text-bone hover:border-emerald/45"
                    >
                      <Receipt size={14} /> 2. Catat belanja pertama
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* 4 Kartu Kondisi Bisnis Ringkas (Di atas Agent, klik = popup detail + link halaman) */}
            <div
              aria-label="Kondisi Bisnis Anda"
              data-testid="layer-2-business-health"
              className="grid grid-cols-2 gap-2 lg:grid-cols-4"
            >
              <Metric
                variant="compact"
                id="projects_active"
                compactTitleOverride="Proyek Aktif"
                compactValueOverride={`${periodSnapshot.activeProjects}/${periodSnapshot.totalProjects}`}
                value={periodSnapshot.activeProjects}
                total={periodSnapshot.totalProjects}
                progressPct={periodSnapshot.avgProgress}
                progressLabel={`Progress proyek ${periodSnapshot.avgProgress}%`}
                updatedAtIso={periodSnapshot.fetchedAtIso}
                tone="emerald"
                onClick={() => onSelectKpi('projects')}
              />

              <Metric
                variant="compact"
                id="cash_net_30d"
                compactTitleOverride="Uang Bersih"
                periodLabelOverride={periodSnapshot.periodLabel}
                value={periodSnapshot.netRp}
                updatedAtIso={periodSnapshot.fetchedAtIso}
                tone={periodSnapshot.netRp >= 0 ? 'emerald' : 'rose'}
                subLabel={`Masuk ${formatHonestIdr(periodSnapshot.inflowRp)} · Keluar ${formatHonestIdr(periodSnapshot.outflowRp)}`}
                onClick={() => onSelectKpi('cashflow')}
              />

              <Metric
                variant="compact"
                id="receivables_overdue_total"
                compactTitleOverride="Belum Bayar"
                periodLabelOverride={periodSnapshot.periodLabel}
                value={periodSnapshot.unpaidTotalRp}
                updatedAtIso={periodSnapshot.fetchedAtIso}
                tone={periodSnapshot.unpaidTotalRp > 0 ? 'amber' : 'emerald'}
                subLabel={
                  periodSnapshot.unpaidCount > 0
                    ? `${periodSnapshot.unpaidCount} tagihan${periodSnapshot.unpaidDueInPeriodCount > 0 ? ` (${periodSnapshot.unpaidDueInPeriodCount} periode ini)` : ''}`
                    : 'Semua lunas'
                }
                onClick={() => onSelectKpi('receivables')}
              />

              <Metric
                variant="compact"
                id="attendance_today"
                compactTitleOverride="Kehadiran Tim"
                value={
                  periodSnapshot.hasAttendanceRecordsToday
                    ? periodSnapshot.attendancePresent
                    : null
                }
                total={periodSnapshot.attendanceTotal}
                updatedAtIso={periodSnapshot.lastAttendanceAt ?? periodSnapshot.fetchedAtIso}
                tone={periodSnapshot.hasAttendanceRecordsToday ? 'emerald' : 'neutral'}
                subLabel={
                  periodSnapshot.hasAttendanceRecordsToday
                    ? `${periodSnapshot.attendancePresent} dari ${periodSnapshot.attendanceTotal} anggota hadir`
                    : 'Belum ada data hari ini'
                }
                onClick={() => onSelectKpi('hrd')}
              />
            </div>
          </div>

          {/* Tengah: Baris 6 Asisten Bidang Usaha */}
          <AtomOffice
            embedded
            agents={agents}
            runtime={runtime}
            systemActive={systemActive}
            pendingAgentIds={pendingIds}
            onSelectAgent={(id) => onSelectAgent?.(id)}
            onOpenMonitor={onOpenMonitor}
          />

          {/* Bawah Agent: Kerapian Data Usaha ringkas (pengganti Data Kerapian Bisnis) */}
          {businessHealthSlot}

          {/* Baris tombol cepat di dasar Kartu 1 */}
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {onOpenQuickExpense && (
              <button
                type="button"
                onClick={onOpenQuickExpense}
                data-testid="quick-expense-open-btn"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald px-3.5 py-2 text-[13px] font-semibold text-on-accent hover:bg-[#34d399]"
              >
                <Receipt size={15} />
                <span>Catat belanja</span>
              </button>
            )}
            {onOpenReceivables && (
              <button
                type="button"
                onClick={onOpenReceivables}
                data-testid="open-receivables-btn"
                className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-[var(--lift)] px-3.5 py-2 text-[13px] font-semibold text-bone hover:border-emerald/45"
              >
                <BellRing size={15} className="text-amber" />
                <span>Siapa belum bayar?</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenCommand}
              data-testid="ask-ai-helper-btn"
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald/35 bg-emerald/10 px-3.5 py-2 text-[13px] font-semibold text-emerald hover:bg-emerald/20"
            >
              <HelpCircle size={15} />
              <span>Tanya Asisten AI</span>
            </button>
          </div>
        </div>

        {/* KARTU 2 (KANAN): Daftar Proyek matching tinggi Kartu 1 seperti froyek.com/app */}
        <div
          data-testid="hero-right-card"
          className="min-w-0 min-h-[420px] max-h-[560px] xl:max-h-none xl:h-0 xl:min-h-full"
        >
          <ProjectPortfolioCard
            projects={projects}
            onSelectProject={(proj) => onSelectProject?.(proj)}
            onViewAllProjects={() => onViewAllProjects?.()}
          />
        </div>
      </div>
    </section>
  );
}
