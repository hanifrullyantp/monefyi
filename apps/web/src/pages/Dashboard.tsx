import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  Sparkles,
  Activity,
  Calendar,
  X,
  Plus,
} from 'lucide-react';
import { useAppStore, type Project } from '../store/appStore';
import { showToast } from '../store/uiStore';
import { getProjectStats } from '../services/projectService';
import { getTodayAttendanceSummary } from '../services/dashboardService';
import { aggregateNetCashflow } from '../services/projectFinanceService';
import DashboardInteractiveCards from '../components/dashboard/DashboardInteractiveCards';
import DashboardProjectList from '../components/dashboard/DashboardProjectList';
import { loadRecentLogs } from '../services/dailyLogService';
import {
  analyzeProject,
  loadLatestAnalysisSnapshot,
  type AnalyzeResult,
} from '../services/analyzeService';
import {
  getAgentBriefingLead,
  matchesDashboardHealthFilter,
} from '../lib/dashboard/dashboardHelpers';
import { isDemoOrInvalidUuid } from '../lib/demo/demoMode';
import {
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Area,
  AreaChart,
} from 'recharts';
import {
  GradientStatCard,
  HealthChips,
  ToolRow,
  ListCard,
  HealthPill,
  StatusPill,
} from '../components/common';
import type { HealthFilterType } from '../components/common/HealthChips';
import { formatRupiah, STATUS_LABEL } from '../utils/projectUi';
import ProjectTransactionModals, { type ModalKind } from '../components/projects/v2/ProjectTransactionModals';
import { PROJECT_THRESHOLDS } from '../lib/projectThresholds';

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Selamat pagi';
  if (hour < 15) return 'Selamat siang';
  if (hour < 18) return 'Selamat sore';
  return 'Selamat malam';
}

function formatCompact(num: number): string {
  const abs = Math.abs(num);
  if (abs >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(1)}M`;
  if (abs >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}jt`;
  if (abs >= 1_000) return `${(num / 1_000).toFixed(0)}rb`;
  return String(num);
}

export default function Dashboard({
  onOpenProject,
}: {
  onOpenProject?: (id: string) => void;
}) {
  const navigate = useNavigate();
  const { user, projects, tenant, isDemoMode, setActiveTab, setProjectsListFilter } = useAppStore();
  const demoActive = isDemoMode || tenant?.id === 'demo';
  const canCreate = user?.role === 'owner' || user?.role === 'manager';

  const navigateToTab = (tab: string) => {
    setActiveTab(tab);
    navigate(`/app?tab=${tab}`);
  };

  const [cashflowData, setCashflowData] = useState<
    { date: string; inflow: number; outflow: number; net: number }[]
  >([]);
  const [recentLogs, setRecentLogs] = useState<Array<{ description: string; date: string }>>([]);
  const [recommendations, setRecommendations] = useState<AnalyzeResult['recommendations']>([]);
  const [aiEmptyMessage, setAiEmptyMessage] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [stats, setStats] = useState({ atRisk: 0, avgProgress: 0 });
  const [attendanceSummary, setAttendanceSummary] = useState({ present: 0, total: 0 });

  // Mobile list interactive state
  const [healthFilter, setHealthFilter] = useState<HealthFilterType>('all');
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(5);
  const [txModal, setTxModal] = useState<{
    open: boolean;
    kind: ModalKind;
    project: Project | null;
  }>({ open: false, kind: null, project: null });

  // Quick Daily Log Simple Modal
  const [logModalProj, setLogModalProj] = useState<Project | null>(null);
  const [logText, setLogText] = useState('');

  const firstActive = projects.find(p => p.status === 'active') || projects[0];

  useEffect(() => {
    if (!tenant?.id || demoActive) {
      if (demoActive) {
        // Mode demo memakai data lokal tanpa query UUID ke Supabase ('demo' -> 22P02).
        const atRisk = projects.filter(
          p => p.status === 'active' && (p.health_status === 'at_risk' || p.health_status === 'behind'),
        ).length;
        const avgProgress =
          projects.length > 0
            ? Math.round(projects.reduce((s, p) => s + (p.progress_percentage || 0), 0) / projects.length)
            : 0;
        setStats({ atRisk, avgProgress });
      }
      return;
    }
    getProjectStats(tenant.id)
      .then(s => setStats({ atRisk: s.atRisk, avgProgress: s.avgProgress }))
      .catch(console.error);
    getTodayAttendanceSummary(tenant.id)
      .then(s => setAttendanceSummary({ present: s.present, total: s.total }))
      .catch(console.error);
    aggregateNetCashflow(tenant.id, 30).then(setCashflowData).catch(console.error);
    loadRecentLogs(tenant.id)
      .then(logs => setRecentLogs(logs.map(l => ({ description: l.description, date: l.date }))))
      .catch(console.error);
  }, [tenant?.id, projects.length, demoActive]);

  useEffect(() => {
    if (!firstActive?.id || isDemoOrInvalidUuid(firstActive.id, demoActive)) {
      setRecommendations([]);
      setAiEmptyMessage(null);
      return;
    }
    let cancelled = false;
    setAiEmptyMessage(null);
    loadLatestAnalysisSnapshot(firstActive.id)
      .then(snapshot => {
        if (cancelled) return;
        if (snapshot?.recommendations?.length) {
          setRecommendations(snapshot.recommendations.slice(0, 3));
        } else {
          setRecommendations([]);
        }
      })
      .catch(() => {
        /* snapshot bersifat opsional saat mount */
      });
    return () => {
      cancelled = true;
    };
  }, [firstActive?.id, demoActive]);

  const handleLoadAiRecommendations = async () => {
    if (!firstActive || aiLoading) return;
    if (demoActive) {
      showToast('Analisa AI tidak tersedia di mode demo', 'info');
      return;
    }
    setAiLoading(true);
    setAiEmptyMessage(null);
    try {
      const r = await analyzeProject(firstActive.id);
      const recs = (r?.recommendations ?? []).slice(0, 3);
      setRecommendations(recs);
      if (recs.length === 0) {
        const hasEvmInputs =
          (r?.evm?.total_budget ?? firstActive.total_budget_planned ?? 0) > 0 ||
          (r?.evm?.ac ?? firstActive.spent_amount ?? 0) > 0;
        const msg = hasEvmInputs
          ? 'Analisa selesai — belum ada temuan risiko untuk proyek ini.'
          : 'Isi RAP & transaksi dulu untuk analisa EVM.';
        setAiEmptyMessage(msg);
        showToast(msg, 'info');
      }
    } catch (e) {
      console.error(e);
      showToast(e instanceof Error ? e.message : 'Gagal memuat rekomendasi AI', 'error');
    } finally {
      setAiLoading(false);
    }
  };

  const onTrackCount = projects.filter(p => p.health_status === 'on_track').length;
  const atRiskCount = projects.filter(p => p.health_status === 'at_risk').length;
  const behindCount = projects.filter(p => p.health_status === 'behind').length;
  const aheadCount = projects.filter(p => p.health_status === 'ahead').length;
  const activeProjectsCount = projects.filter(p => p.status === 'active').length;
  const attentionCount = atRiskCount + behindCount;

  // Cashflow totals
  const totalInflow = cashflowData.reduce((acc, c) => acc + (c.inflow || 0), 0) * 1_000_000;
  const totalOutflow = cashflowData.reduce((acc, c) => acc + (c.outflow || 0), 0) * 1_000_000;
  const netCash = totalInflow - totalOutflow;

  // Filtered projects for mobile list
  const filteredProjects = useMemo(() => {
    return projects
      .filter(p => p.status !== 'archived')
      .filter(p => {
        if (!matchesDashboardHealthFilter(p.health_status, healthFilter)) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          const matchName = p.name.toLowerCase().includes(q);
          const matchClient = p.client_name?.toLowerCase().includes(q);
          const matchCode = p.code?.toLowerCase().includes(q);
          if (!matchName && !matchClient && !matchCode) return false;
        }
        return true;
      });
  }, [projects, healthFilter, search]);

  const displayedProjects = filteredProjects.slice(0, visibleCount);
  const remainingCount = filteredProjects.length - visibleCount;

  const goAtRiskProjects = () => {
    setHealthFilter('attention');
  };

  const handleOpenProject = (id: string) => {
    if (onOpenProject) {
      onOpenProject(id);
    } else {
      navigateToTab('projects');
    }
  };

  const handleSaveQuickLog = async () => {
    if (!logModalProj || !logText.trim() || !user || !tenant) return;
    if (demoActive) {
      setRecentLogs(prev => [
        { description: logText.trim(), date: new Date().toISOString().slice(0, 10) },
        ...prev,
      ]);
      setLogModalProj(null);
      setLogText('');
      showToast('Log harian disimpan sementara (mode demo)', 'info');
      return;
    }
    try {
      const { createDailyLog } = await import('../services/dailyLogService');
      await createDailyLog({
        project_id: logModalProj.id,
        recorded_by: user.id,
        date: new Date().toISOString().slice(0, 10),
        description: logText.trim(),
      });
      setLogModalProj(null);
      setLogText('');
      // Reload logs
      loadRecentLogs(tenant.id).then(logs =>
        setRecentLogs(logs.map(l => ({ description: l.description, date: l.date }))),
      );
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="min-h-full pb-28 md:pb-20">
      {/* ─── MOBILE VIEW (Design Redesign Mobile) ─── */}
      <div className="md:hidden px-4 py-3.5 space-y-3 max-w-[420px] mx-auto">
        {/* Top greeting + Alert button */}
        <div className="flex items-start justify-between gap-2.5">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold text-[#71847A] tracking-[0.14em] uppercase">
              <span className="h-[2px] w-3.5 rounded-full bg-[#68A485]" aria-hidden="true" />
              {new Date().toLocaleDateString('id-ID', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              })}
            </div>
            <h1 className="text-[22px] font-extrabold tracking-[-0.03em] text-[#162B23] mt-0.5 leading-tight truncate">
              {getGreeting()}, {user?.name?.split(' ')[0] || 'User'}
            </h1>
            <div className="text-xs text-[#5B6B7A] mt-0.5 tabular-nums">
              Rata-rata progress {Math.round(stats.avgProgress)}%
            </div>
          </div>

          {stats.atRisk > 0 && (
            <button
              type="button"
              onClick={goAtRiskProjects}
              aria-label={`${stats.atRisk} alert, tampilkan proyek yang perlu perhatian`}
              className="shrink-0 h-11 px-3.5 rounded-full border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] font-bold text-xs flex items-center gap-1.5 active:scale-95 transition-transform"
            >
              <AlertCircle className="w-4 h-4 shrink-0 text-[#EF4444]" />
              <span>{stats.atRisk} alert</span>
            </button>
          )}
        </div>

        {/* 4 Gradient Stat Cards (2x2 Grid) */}
        <div className="grid grid-cols-2 gap-2.5">
          {/* 1. Proyek */}
          <GradientStatCard
            label="PROYEK"
            value={`${activeProjectsCount} / ${projects.length}`}
            subInfo="aktif dari total"
            variant="green"
            onClick={() => navigateToTab('projects')}
            ariaLabel={`Proyek: ${activeProjectsCount} aktif dari ${projects.length} total`}
          />

          {/* 2. Keuangan */}
          <GradientStatCard
            label="KEUANGAN"
            value={formatCompact(netCash)}
            subInfo={`masuk ${formatCompact(totalInflow)} · keluar ${formatCompact(totalOutflow)}`}
            variant="blue"
            onClick={() => navigateToTab('finance')}
            ariaLabel={`Keuangan: Kas bersih ${formatRupiah(netCash)}`}
          />

          {/* 3. Perhatian */}
          <GradientStatCard
            label="PERHATIAN"
            value={attentionCount}
            subInfo="perlu ditindak"
            variant="orange"
            active={healthFilter === 'attention'}
            onClick={() => setHealthFilter(prev => (prev === 'attention' ? 'all' : 'attention'))}
            ariaLabel={`Perhatian: ${attentionCount} proyek perlu ditindak`}
          />

          {/* 4. Karyawan */}
          <GradientStatCard
            label="KARYAWAN"
            value={`${attendanceSummary.present} / ${attendanceSummary.total}`}
            subInfo="hadir hari ini"
            variant="teal"
            onClick={() => navigateToTab('hr')}
            ariaLabel="Karyawan: kehadiran hari ini"
          />
        </div>

        {/* Kartu Agen Hari Ini */}
        <div className="bg-[#F5F3FF] border border-[#DDD6FE] rounded-[16px] p-4">
          <div className="flex items-center gap-2 text-[10px] font-extrabold text-[#6D28D9] tracking-[0.13em] uppercase">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#EDE9FE] text-[#6D28D9]">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
            AGEN HARI INI
          </div>
          <div className="text-[13px] font-semibold text-[#162B23] mt-2 leading-snug">
            {getAgentBriefingLead()} antrean persetujuan dan proyek aktif.
          </div>
          <div className="text-xs text-[#4C3E68] mt-1">
            {stats.atRisk > 0
              ? `${stats.atRisk} proyek memerlukan perhatian dan konfirmasi status.`
              : 'Semua proyek berjalan sesuai rencana. Antrean persetujuan kosong.'}
          </div>
        </div>

        {/* Health Chips Filter */}
        <HealthChips
          counts={{
            onTrack: onTrackCount,
            atRisk: atRiskCount,
            behind: behindCount,
          }}
          activeFilter={healthFilter}
          onSelectFilter={setHealthFilter}
        />

        {/* Tool Row */}
        <ToolRow
          title={
            healthFilter === 'attention' || healthFilter === 'at_risk' || healthFilter === 'behind'
              ? 'Perlu perhatian'
              : healthFilter === 'on_track'
                ? 'Proyek On track'
                : 'Daftar Proyek'
          }
          count={filteredProjects.length}
          search={search}
          searchOpen={searchOpen}
          onSearchOpen={() => setSearchOpen(true)}
          onSearchClose={() => {
            setSearchOpen(false);
            setSearch('');
          }}
          onSearchChange={setSearch}
          searchPlaceholder="Cari nama, klien, atau kode..."
          showResetFilter={healthFilter !== 'all' || search.length > 0}
          onResetFilter={() => {
            setHealthFilter('all');
            setSearch('');
          }}
          onViewAll={() => navigateToTab('projects')}
          viewAllLabel="Lihat Semua →"
        />

        {/* Project List with Expandable ListCards */}
        <div className="space-y-2">
          {displayedProjects.length === 0 ? (
            <div className="bg-white border border-[#E5EAE8] rounded-2xl p-6 text-center text-sm text-[#5B6B7A]">
              Tidak ada proyek yang cocok dengan filter.
            </div>
          ) : (
            displayedProjects.map(proj => {
              const budgetPlanned = proj.total_budget_planned || 0;
              const budgetSpent = proj.spent_amount || 0;
              const budgetPct = budgetPlanned > 0 ? (budgetSpent / budgetPlanned) * 100 : 0;
              const isOver = budgetPct > PROJECT_THRESHOLDS.budgetOverPercent;
              const isNear = budgetPct > PROJECT_THRESHOLDS.budgetWarningPercent;

              // Health indicator strip
              const stripColor =
                proj.health_status === 'behind'
                  ? '#EF4444'
                  : proj.health_status === 'at_risk'
                    ? '#F59E0B'
                    : '#10B981';

              const barColor = isOver ? '#EF4444' : isNear ? '#F59E0B' : '#059669';

              return (
                <ListCard
                  key={proj.id}
                  id={proj.id}
                  indicatorColor={stripColor}
                  title={proj.name}
                  subtitle={`${proj.client_name || 'Klien'} · ${proj.location || 'Lokasi'}`}
                  pill={
                    <div className="flex items-center gap-1">
                      <HealthPill status={proj.health_status} />
                    </div>
                  }
                  valueText={formatCompact(budgetPlanned)}
                  progressText={`${Math.round(proj.progress_percentage)}%`}
                  onClick={() => handleOpenProject(proj.id)}
                  metrics={[
                    {
                      label: 'PROGRESS',
                      value: `${Math.round(proj.progress_percentage)}%`,
                    },
                    {
                      label: 'REALISASI',
                      value: formatCompact(budgetSpent),
                    },
                    {
                      label: 'STATUS',
                      value: STATUS_LABEL[proj.status] || proj.status,
                    },
                  ]}
                  progressPercent={budgetPct}
                  progressBarColor={barColor}
                  progressLabel="Budget terpakai"
                  progressDetailText={`${Math.round(budgetPct)}%`}
                  alertNote={
                    proj.health_status === 'at_risk' || proj.health_status === 'behind'
                      ? `Perlu update progres atau review biaya (${PROJECT_THRESHOLDS.freshDays} hari tanpa progres baru)`
                      : undefined
                  }
                  actions={
                    <>
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          handleOpenProject(proj.id);
                        }}
                        className="flex-1 h-11 rounded-xl bg-[#157F5F] hover:bg-[#11694F] text-white font-bold text-xs flex items-center justify-center active:scale-95 transition-all"
                      >
                        Buka proyek
                      </button>
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          if (demoActive) {
                            showToast('Catat biaya tidak tersedia di mode demo', 'info');
                            return;
                          }
                          setTxModal({ open: true, kind: 'cost', project: proj });
                        }}
                        className="flex-1 h-11 rounded-xl border border-[#E5EAE8] hover:border-[#CBD7D2] bg-white text-[#0F172A] font-semibold text-xs flex items-center justify-center active:scale-95 transition-all"
                      >
                        Catat biaya
                      </button>
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          setLogModalProj(proj);
                        }}
                        className="flex-1 h-11 rounded-xl border border-[#E5EAE8] hover:border-[#CBD7D2] bg-white text-[#0F172A] font-semibold text-xs flex items-center justify-center active:scale-95 transition-all"
                      >
                        Log harian
                      </button>
                    </>
                  }
                />
              );
            })
          )}

          {remainingCount > 0 && (
            <button
              type="button"
              onClick={() => setVisibleCount(prev => prev + 5)}
              className="w-full h-11 border-0 bg-transparent text-[#047857] font-bold text-sm flex items-center justify-center active:scale-95 transition-transform"
            >
              Tampilkan {remainingCount} proyek lainnya
            </button>
          )}
        </div>
      </div>

      {/* ─── DESKTOP VIEW (Preserve full graphs & panels on md+) ─── */}
      <div className="hidden md:block p-6 space-y-6 max-w-7xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center justify-between gap-3"
        >
          <div>
            <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold text-[#71847A] tracking-[0.14em] uppercase mb-1">
              <span className="h-[2px] w-4 rounded-full bg-[#68A485]" aria-hidden="true" />
              FROYEK · RUANG KERJA
            </div>
            <h1 className="text-[26px] font-extrabold tracking-[-0.035em] text-[#162B23]">
              {getGreeting()}, {user?.name?.split(' ')[0]}
            </h1>
            <p className="text-[13px] text-[#5B6B7A] mt-0.5 tabular-nums">
              {new Date().toLocaleDateString('id-ID', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              })}
              {stats.avgProgress > 0 && (
                <span className="text-[#5B6B7A]">
                  {' '}
                  · Rata-rata progress {Math.round(stats.avgProgress)}%
                </span>
              )}
            </p>
          </div>
          {stats.atRisk > 0 && (
            <button
              type="button"
              onClick={() => {
                setProjectsListFilter('at_risk');
                navigateToTab('projects');
              }}
              className="flex items-center gap-2 px-4 h-11 bg-[#FEF2F2] border border-[#FECACA] rounded-full hover:bg-[#FEE2E2] transition-colors"
            >
              <AlertCircle className="w-4 h-4 text-[#EF4444]" />
              <span className="text-xs font-bold text-[#B91C1C]">{stats.atRisk} alert</span>
            </button>
          )}
        </motion.div>

        {/* 4 Kartu Gradien Ringkasan Dashboard (Desktop) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <GradientStatCard
            label="PROYEK"
            value={`${activeProjectsCount} / ${projects.length}`}
            subInfo="aktif dari total"
            variant="green"
            onClick={() => navigateToTab('projects')}
            ariaLabel={`Proyek: ${activeProjectsCount} aktif dari ${projects.length} total`}
          />
          <GradientStatCard
            label="KEUANGAN"
            value={formatCompact(netCash)}
            subInfo={`masuk ${formatCompact(totalInflow)} · keluar ${formatCompact(totalOutflow)}`}
            variant="blue"
            onClick={() => navigateToTab('finance')}
            ariaLabel={`Keuangan: Kas bersih ${formatRupiah(netCash)}`}
          />
          <GradientStatCard
            label="PERHATIAN"
            value={attentionCount}
            subInfo="perlu ditindak"
            variant="orange"
            active={healthFilter === 'attention'}
            onClick={() => setHealthFilter(prev => (prev === 'attention' ? 'all' : 'attention'))}
            ariaLabel={`Perhatian: ${attentionCount} proyek perlu ditindak`}
          />
          <GradientStatCard
            label="KARYAWAN"
            value={`${attendanceSummary.present} / ${attendanceSummary.total}`}
            subInfo="hadir hari ini"
            variant="teal"
            onClick={() => navigateToTab('hr')}
            ariaLabel="Karyawan: kehadiran hari ini"
          />
        </div>

        {/* Kartu Agen Hari Ini */}
        <div className="bg-[#F5F3FF] border border-[#DDD6FE] rounded-[16px] p-4">
          <div className="flex items-center gap-2 text-[10px] font-extrabold text-[#6D28D9] tracking-[0.13em] uppercase">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#EDE9FE] text-[#6D28D9]">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
            AGEN HARI INI
          </div>
          <div className="text-sm font-bold text-[#162B23] mt-2 leading-snug">
            {getAgentBriefingLead()} antrean persetujuan dan proyek aktif.
          </div>
          <div className="text-xs text-[#4C3E68] mt-1">
            {stats.atRisk > 0
              ? `${stats.atRisk} proyek memerlukan perhatian dan konfirmasi status.`
              : 'Semua proyek berjalan sesuai rencana. Antrean persetujuan kosong.'}
          </div>
        </div>

        {/* Health Chips Filter */}
        <HealthChips
          counts={{
            onTrack: onTrackCount,
            atRisk: atRiskCount,
            behind: behindCount,
          }}
          activeFilter={healthFilter}
          onSelectFilter={setHealthFilter}
        />

        <DashboardProjectList
          projects={filteredProjects}
          onOpenProject={onOpenProject}
          onViewAll={() => navigateToTab('projects')}
          onCreateProject={() => navigateToTab('projects')}
          canCreate={canCreate}
        />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="bg-white rounded-[18px] p-5 border border-[#E5EAE8] soft-shadow">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-[#162B23] text-sm tracking-[-0.015em]">Arus Kas 30 Hari</h2>
              <span className="text-[11px] text-[#5B6B7A] font-medium">jt Rp</span>
            </div>
            <ResponsiveContainer width="100%" height={170}>
              <AreaChart data={cashflowData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F4F7F5" />
                <XAxis dataKey="date" tick={{ fontSize: 9, fill: '#5B6B7A' }} />
                <YAxis tick={{ fontSize: 9, fill: '#5B6B7A' }} />
                <Tooltip
                  formatter={(v: any, n: any) => [
                    `Rp ${Number(v || 0).toFixed(1)} jt`,
                    n === 'inflow' ? 'Masuk' : n === 'outflow' ? 'Keluar' : 'Net',
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="inflow"
                  stroke="#157F5F"
                  fill="#157F5F18"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="outflow"
                  stroke="#EF4444"
                  fill="#EF444412"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </section>

          <section className="bg-white rounded-[18px] p-5 border border-[#E5EAE8] soft-shadow">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-[#162B23] text-sm tracking-[-0.015em] flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#157F5F]" /> Log Terbaru
              </h2>
              <span className="text-xs text-[#5B6B7A] flex items-center gap-1 font-medium tabular-nums">
                <Calendar className="w-3.5 h-3.5" />
                {recentLogs.length}
              </span>
            </div>
            <div className="space-y-2 max-h-[170px] overflow-y-auto">
              {recentLogs.length === 0 ? (
                <p className="text-sm text-[#5B6B7A] text-center py-6">Belum ada log</p>
              ) : (
                recentLogs.slice(0, 6).map((log, i) => (
                  <div
                    key={i}
                    className="text-xs text-[#0F172A] py-2 border-b border-[#EEF2F0] last:border-0 flex justify-between gap-2"
                  >
                    <span className="truncate">{log.description}</span>
                    <span className="text-[#5B6B7A] shrink-0 font-medium tabular-nums">{log.date}</span>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

        {firstActive && (
          <section className="bg-white rounded-[18px] p-5 border border-[#E5EAE8] soft-shadow">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#157F5F]" />
                <h2 className="font-bold text-[#162B23] text-sm tracking-[-0.015em]">
                  Rekomendasi AI ({firstActive.name})
                </h2>
              </div>
              <button
                type="button"
                onClick={handleLoadAiRecommendations}
                disabled={aiLoading}
                className="text-xs font-bold px-3.5 min-h-[38px] rounded-xl bg-[#EAF7F1] text-[#0D6B50] border border-[#A7D7C6] hover:bg-[#DCF3E9] disabled:opacity-50 transition-colors"
              >
                {aiLoading
                  ? 'Menganalisa...'
                  : recommendations.length > 0
                    ? 'Analisa Ulang'
                    : 'Jalankan Analisa AI'}
              </button>
            </div>
            {recommendations.length === 0 ? (
              <p className="text-xs text-[#5B6B7A]">
                {aiEmptyMessage ||
                  'Klik \u201cJalankan Analisa AI\u201d untuk mendapatkan rekomendasi efisiensi biaya & jadwal pada proyek aktif.'}
              </p>
            ) : (
              <div className="space-y-2">
                {recommendations.map((rec, i) => (
                  <div
                    key={i}
                    className="p-3 bg-[#F4F7F5] rounded-xl text-xs space-y-1 border border-[#E5EAE8]"
                  >
                    <div className="font-bold text-[#0F172A]">{rec.title || rec.action}</div>
                    <div className="text-[#5B6B7A]">{rec.description || rec.message}</div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Quick Cost Realization Modal from ListCard action */}
      {!demoActive && txModal.open && txModal.project && tenant?.id && user?.id && (
        <ProjectTransactionModals
          open={txModal.open}
          kind={txModal.kind}
          onClose={() => setTxModal({ open: false, kind: null, project: null })}
          project={txModal.project}
          orgId={tenant.id}
          userId={user.id}
          canManage={canCreate}
          onUpdated={() => {
            setTxModal({ open: false, kind: null, project: null });
          }}
        />
      )}

      {/* Quick Daily Log Modal from ListCard action */}
      {logModalProj && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white rounded-2xl w-full max-w-sm p-4 space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-[#0F172A]">Log Harian: {logModalProj.name}</h3>
              <button
                type="button"
                onClick={() => setLogModalProj(null)}
                aria-label="Tutup"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              value={logText}
              onChange={e => setLogText(e.target.value)}
              placeholder="Catat aktivitas atau progres hari ini..."
              rows={3}
              className="w-full p-3 rounded-xl border border-[#E5EAE8] text-sm outline-none focus:border-[#059669]"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setLogModalProj(null)}
                className="flex-1 h-11 rounded-xl border border-[#D5DDDA] font-semibold text-xs"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveQuickLog}
                disabled={!logText.trim()}
                className="flex-1 h-11 rounded-xl bg-[#059669] text-white font-bold text-xs disabled:opacity-50"
              >
                Simpan Log
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
