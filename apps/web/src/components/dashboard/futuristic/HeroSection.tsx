import type { ReactNode } from 'react';
import {
  BellRing,
  ChevronDown,
  HelpCircle,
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
  FuturisticDashboardData,
  ProjectItem,
} from '../../../lib/dashboard/futuristicAdapter';
import { formatFriendlyUserName, formatHonestIdr } from '../../../lib/dashboard/honestNumberFormat';
import { Metric } from '../Metric';

export type HeroKpiKey = 'projects' | 'cashflow' | 'hrd' | 'pending';

export function HeroSection({
  userName,
  orgName,
  metrics,
  hasTransactions = true,
  decisions,
  decisionsSlot,
  businessHealthSlot,
  morningCheckInSlot,
  detailsSlot,
  detailsOpen = false,
  onToggleDetails,
  onSelectKpi,
  onOpenQuickExpense,
  onOpenReceivables,
  onOpenCleanupWizard,
  onOpenCommand,
  onOpenProjectsModule,
}: {
  userName: string;
  orgName: string;
  metrics: FuturisticDashboardData['heroMetrics'];
  hasTransactions?: boolean;
  agents: Agent[];
  projects: ProjectItem[];
  runtime: AgentRuntimeMap;
  systemActive: boolean;
  autonomy?: Autonomy;
  decisions: Decision[];
  decisionsSlot?: ReactNode;
  businessHealthSlot?: ReactNode;
  morningCheckInSlot?: ReactNode;
  detailsSlot?: ReactNode;
  detailsOpen?: boolean;
  onToggleDetails?: () => void;
  onSelectAgent?: (id: AgentId, triggerEl?: HTMLElement | null) => void;
  onSelectProject?: (project: ProjectItem, triggerEl?: HTMLElement | null) => void;
  onSelectKpi: (kpi: HeroKpiKey, triggerEl?: HTMLElement | null) => void;
  onViewAllProjects?: () => void;
  onOpenQuickExpense?: () => void;
  onOpenReceivables?: () => void;
  onOpenCleanupWizard?: () => void;
  onOpenCommand: () => void;
  onOpenMonitor?: () => void;
  onOpenProjectsModule?: () => void;
}) {
  const friendlyName = formatFriendlyUserName(userName);

  const todayLabel = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const isBrandNewOrg = metrics.totalProjects === 0 && !hasTransactions;

  return (
    <div className="space-y-5">
      {/* Sapaan sederhana + aksi 1-klik yang paling sering dicari pemilik usaha */}
      <section
        aria-label="Ringkasan Utama Pemilik Usaha"
        data-testid="hero-left-card"
        className="panel panel-accent p-4 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-[14px] font-medium text-mist">
              {orgName || 'Usaha Anda'} · {todayLabel}
            </p>
            <h1 className="display text-[24px] sm:text-[28px] font-bold text-bone leading-tight">
              Selamat datang, {friendlyName}.
            </h1>
            <p className="text-[14px] leading-relaxed text-mist">
              Lihat kesehatan usaha, siapa yang belum bayar, dan hal yang perlu dikerjakan hari ini.
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenCommand}
            data-testid="ask-ai-helper-btn"
            className="inline-flex items-center gap-2 rounded-xl border border-emerald/40 bg-emerald/15 px-3.5 py-2.5 text-[14px] font-semibold text-emerald hover:bg-emerald/25"
          >
            <HelpCircle size={16} />
            <span>Tanya Asisten AI</span>
          </button>
        </div>

        {/* 3 tombol cepat ramah pemula */}
        <div className="flex flex-wrap gap-2.5">
          {onOpenQuickExpense && (
            <button
              type="button"
              onClick={onOpenQuickExpense}
              data-testid="quick-expense-open-btn"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald px-4 py-2.5 text-[14px] font-semibold text-on-accent hover:bg-[#34d399]"
            >
              <Receipt size={16} />
              <span>Catat belanja</span>
            </button>
          )}
          {onOpenReceivables && (
            <button
              type="button"
              onClick={onOpenReceivables}
              data-testid="open-receivables-btn"
              className="inline-flex items-center gap-2 rounded-xl border border-line bg-[var(--lift)] px-4 py-2.5 text-[14px] font-semibold text-bone hover:border-emerald/45"
            >
              <BellRing size={16} className="text-amber" />
              <span>Siapa belum bayar?</span>
            </button>
          )}
          {onOpenCleanupWizard && (
            <button
              type="button"
              onClick={onOpenCleanupWizard}
              data-testid="quick-cleanup-open-btn"
              className="inline-flex items-center gap-2 rounded-xl border border-line bg-[var(--lift)] px-4 py-2.5 text-[14px] font-semibold text-bone hover:border-emerald/45"
            >
              <Sparkles size={16} className="text-emerald" />
              <span>Rapikan data bisnis</span>
            </button>
          )}
        </div>
      </section>

      {/* B8 / T8: Panduan ramah bila usaha masih kosong (pengguna baru) */}
      {isBrandNewOrg && (
        <section
          aria-label="Panduan Pengguna Baru"
          data-testid="empty-org-onboarding-card"
          className="panel border-emerald/35 bg-emerald/[0.06] p-5 space-y-3"
        >
          <h2 className="text-[17px] font-bold text-bone">
            Baru pertama kali memakai Froyek? Mulai dari 2 langkah mudah ini:
          </h2>
          <p className="text-[14px] leading-relaxed text-mist">
            Belum ada data proyek atau transaksi belanja yang tercatat. Isi satu data dulu agar laporan kondisi bisnis langsung berjalan otomatis.
          </p>
          <div className="flex flex-wrap gap-2.5">
            {onOpenProjectsModule && (
              <button
                type="button"
                onClick={onOpenProjectsModule}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald px-4 py-2.5 text-[14px] font-semibold text-on-accent hover:bg-[#34d399]"
              >
                <PlusCircle size={16} />
                <span>1. Tambah proyek pertama</span>
              </button>
            )}
            {onOpenQuickExpense && (
              <button
                type="button"
                onClick={onOpenQuickExpense}
                className="inline-flex items-center gap-2 rounded-xl border border-line bg-panel px-4 py-2.5 text-[14px] font-semibold text-bone hover:border-emerald/45"
              >
                <Receipt size={16} />
                <span>2. Catat belanja pertama</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* LAPIS 1: Yang perlu Anda lakukan hari ini */}
      <section aria-label="Yang perlu Anda lakukan hari ini" data-testid="layer-1-actions" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[18px] font-bold text-bone">
              1. Yang perlu Anda lakukan hari ini
            </h2>
            <p className="text-[14px] text-mist">
              Semua perubahan aman, disertai pratinjau hasil, dan bisa dibatalkan kapan saja.
            </p>
          </div>
          {decisions.length > 0 && (
            <button
              type="button"
              onClick={() => onSelectKpi('pending')}
              className="rounded-full border border-amber/40 bg-amber/15 px-3 py-1 text-[13px] font-semibold text-amber"
            >
              {decisions.length} menunggu izin Anda
            </button>
          )}
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
          <div id="keputusan" className="scroll-mt-24">
            {decisionsSlot}
          </div>
          <div>{businessHealthSlot}</div>
        </div>

        {morningCheckInSlot}
      </section>

      {/* LAPIS 2: Kondisi bisnis (4 angka kunci jujur & sumber terpadu) */}
      <section aria-label="Kondisi bisnis" data-testid="layer-2-business-health" className="space-y-3">
        <div>
          <h2 className="text-[18px] font-bold text-bone">
            2. Kondisi bisnis Anda
          </h2>
          <p className="text-[14px] text-mist">
            Klik tanda informasi (ⓘ) di tiap kotak untuk melihat dari mana angka berasal.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Metric
            id="cash_net_30d"
            value={metrics.cashflow30dNetRp}
            updatedAtIso={metrics.fetchedAtIso}
            tone={metrics.cashflow30dNetRp >= 0 ? 'emerald' : 'rose'}
            subLabel={`Masuk ${formatHonestIdr(metrics.cashflow30dInflowRp)} · Keluar ${formatHonestIdr(metrics.cashflow30dOutflowRp)}`}
            ctaLabel="Lihat grafik kas"
            onClick={() => onSelectKpi('cashflow')}
          />

          <Metric
            id="projects_active"
            value={metrics.activeProjects}
            total={metrics.totalProjects}
            updatedAtIso={metrics.fetchedAtIso}
            tone="emerald"
            subLabel={`Rata-rata kemajuan proyek berjalan: ${metrics.avgProgress}%`}
            ctaLabel="Lihat daftar proyek"
            onClick={() => onSelectKpi('projects')}
          />

          <Metric
            id="receivables_overdue_total"
            value={metrics.receivablesUnpaidTotalRp}
            updatedAtIso={metrics.fetchedAtIso}
            tone={metrics.receivablesUnpaidTotalRp > 0 ? 'amber' : 'emerald'}
            subLabel={
              metrics.receivablesUnpaidCount > 0
                ? `${metrics.receivablesUnpaidCount} tagihan belum dibayar${metrics.receivablesNeedsReviewCount > 0 ? ` (${metrics.receivablesNeedsReviewCount} perlu dicek)` : ''}`
                : 'Semua tagihan sudah dibayar'
            }
            ctaLabel="Lihat siapa belum bayar"
            onClick={() => onOpenReceivables?.()}
          />

          <Metric
            id="attendance_today"
            value={metrics.hasAttendanceRecordsToday ? metrics.attendancePresent : null}
            total={metrics.attendanceTotal}
            updatedAtIso={metrics.lastAttendanceAt ?? metrics.fetchedAtIso}
            tone={metrics.hasAttendanceRecordsToday ? 'emerald' : 'neutral'}
            subLabel={
              metrics.hasAttendanceRecordsToday
                ? `${metrics.attendancePresent} dari ${metrics.attendanceTotal} karyawan tercatat hadir`
                : 'Belum ada data absensi hari ini'
            }
            ctaLabel="Buka absensi"
            onClick={() => onSelectKpi('hrd')}
          />
        </div>
      </section>

      {/* LAPIS 3: Rincian usaha (dilipat secara default agar beranda tetap bersih) */}
      <section aria-label="Rincian usaha" data-testid="layer-3-details" className="panel overflow-hidden">
        <button
          type="button"
          onClick={onToggleDetails}
          aria-expanded={detailsOpen}
          data-testid="toggle-rincian-btn"
          className="flex w-full items-center justify-between gap-3 px-4 py-4 sm:px-6 text-left hover:bg-[var(--lift)]/60 transition-colors"
        >
          <div className="space-y-0.5">
            <h2 className="text-[17px] font-bold text-bone">
              3. Rincian usaha (Proyek, Grafik Kas, Bidang Kerja &amp; Riwayat Aktivitas)
            </h2>
            <p className="text-[14px] text-mist">
              {detailsOpen
                ? 'Klik untuk melipat rincian di bawah.'
                : 'Klik untuk melihat daftar proyek lengkap, grafik kas, 6 bidang usaha, dan pembatalan (Undo).'}
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-line bg-[var(--lift)] px-3.5 py-2 text-[14px] font-semibold text-bone">
            <span>{detailsOpen ? 'Tutup rincian' : 'Buka rincian'}</span>
            <ChevronDown
              size={16}
              className={`transition-transform ${detailsOpen ? 'rotate-180' : ''}`}
            />
          </span>
        </button>

        {detailsOpen && (
          <div
            data-testid="layer-3-details-content"
            className="border-t border-line/70 p-4 sm:p-6 space-y-5"
          >
            {detailsSlot}
          </div>
        )}
      </section>
    </div>
  );
}
