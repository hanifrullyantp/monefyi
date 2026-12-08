import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Bot,
  Check,
  FileText,
  FlaskConical,
  KeyRound,
  LayoutGrid,
  Lock,
  MessageSquare,
  Moon,
  Pause,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { useUiStore } from '../store/uiStore';
import { useAgentOffice } from '../hooks/useAgentOffice';
import { useAgentPlans } from '../hooks/useAgentPlans';
import { isPlatformAdmin } from '../services/adminService';
import {
  formatCompactIdr,
  hqAgentToCoreAgent,
  type AgentId as HqAgentId,
  type LogEntry,
  type ProjectItem,
} from '../lib/dashboard/futuristicAdapter';
import {
  resolveDashboardView,
  type DashboardView,
} from '../lib/dashboard/dashboardView';
import {
  readInitialHqTheme,
  saveHqTheme,
  type HqTheme,
} from '../lib/dashboard/hqTheme';
import { showWorkerShell } from '../utils/platformUi';
import NotificationAiCard from '../components/dashboard/orchestrator/NotificationAiCard';
import OrchestratorPlanCard from '../components/dashboard/orchestrator/OrchestratorPlanCard';
import OrchestratorPlanPage from '../components/dashboard/orchestrator/OrchestratorPlanPage';
import PlanExecutionResultPage from '../components/dashboard/orchestrator/PlanExecutionResultPage';
import { AtomOffice3d } from '../components/dashboard/futuristic/AtomOffice3d';
import {
  DataQuickPopover,
  type DataQuickPopoverPayload,
} from '../components/dashboard/futuristic/DataQuickPopover';
import {
  HeroSection,
  type HeroKpiKey,
} from '../components/dashboard/futuristic/HeroSection';
import { KendaliSection } from '../components/dashboard/futuristic/Workspace';
import {
  computePeriodBusinessSnapshot,
  getDashboardPeriodOptions,
  type DashboardPeriodKey,
} from '../lib/dashboard/dashboardPeriodMetrics';
import type {
  DecisionActionOption,
  StructuredDecisionView,
} from '../lib/dashboard/decisionCardModel';
import type { BusinessAuditSnapshot } from '@agent-core/businessAuditor';
import { MorningCheckInCard } from '../components/dashboard/MorningCheckInCard';
import {
  generateMorningCheckInItems,
  loadProactiveState,
  saveProactiveState,
} from '../lib/dashboard/proactiveGuard';
import { RapikanBisnisWizard } from '../components/dashboard/cleanup/RapikanBisnisWizard';
import {
  QuickExpenseModal,
  type QuickExpenseSubmission,
} from '../components/dashboard/QuickExpenseModal';
import { UnpaidReceivablesDrawer } from '../components/dashboard/UnpaidReceivablesDrawer';
import { formatHonestIdr } from '../lib/dashboard/honestNumberFormat';
import type { ReversibleUndoItem } from '../services/agentOfficeService';
import {
  AgentDrawer,
  ReportSheet,
  ToastStack,
  type DrawerTab,
  type ToastItem,
  type ToastKind,
} from '../components/dashboard/futuristic/Overlays';
import { LiveDot } from '../components/dashboard/futuristic/primitives';
import { cn } from '../utils/cn';

function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Rp ${safe.toLocaleString('id-ID')}`;
}

function formatDateTime(iso: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function nodeStateBadge(state: 'idle' | 'working' | 'alert' | 'killed', paused: boolean) {
  if (state === 'killed') {
    return { text: 'Dimatikan', cls: 'bg-rose-100 text-rose-800 border-rose-200' };
  }
  if (paused) {
    return { text: 'Dijeda', cls: 'bg-slate-200 text-slate-800 border-slate-300' };
  }
  switch (state) {
    case 'working':
      return { text: 'Bekerja', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
    case 'alert':
      return { text: 'Butuh Pemilik', cls: 'bg-amber-100 text-amber-800 border-amber-200' };
    default:
      return { text: 'Siaga', cls: 'bg-sky-100 text-sky-800 border-sky-200' };
  }
}

export default function Dashboard({
  onOpenProject,
}: {
  onOpenProject: (id: string) => void;
}) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    user,
    tenant,
    projects,
    transactions,
    todos,
    isDemoMode,
    platformRole,
    uiViewMode,
    syncStatus,
    pendingSyncCount,
    setActiveTab,
    setCommandModalOpen,
  } = useAppStore();

  const orgId = isDemoMode ? 'demo' : (tenant?.id || user?.tenant_id || 'demo');
  const demoActive = isDemoMode || orgId === 'demo';
  const userId = user?.id ?? '';
  const userRole = user?.role ?? 'worker';
  const userName = user?.name || user?.email?.split('@')[0] || 'Owner';
  const isWorker = showWorkerShell(user?.role, platformRole, user?.email, uiViewMode);
  const isSuperAdmin = isPlatformAdmin(platformRole, user?.email);

  const canControlKillSwitch = !demoActive && (userRole === 'owner' || userRole === 'admin');
  const canUndo = !demoActive && (userRole === 'owner' || userRole === 'admin' || userRole === 'manager');

  const activeView: DashboardView = resolveDashboardView(searchParams.get('view'));
  const selectedPlanId = searchParams.get('plan');

  const setDashboardView = useCallback(
    (next: DashboardView, extra?: { planId?: string | null }) => {
      const nextParams = new URLSearchParams(searchParams);
      if (!nextParams.get('tab')) nextParams.set('tab', 'home');
      if (next === 'ringkasan') {
        nextParams.delete('view');
        nextParams.delete('plan');
      } else {
        nextParams.set('view', next);
        if (extra?.planId) nextParams.set('plan', extra.planId);
        else if (next !== 'rencana' && next !== 'perbaikan') nextParams.delete('plan');
      }
      setSearchParams(nextParams, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const [theme, setTheme] = useState<HqTheme>(() => readInitialHqTheme());
  const [selectedAgent, setSelectedAgent] = useState<HqAgentId | null>(null);
  const [agentTab, setAgentTab] = useState<DrawerTab>('proses');
  const [monitorAgentId, setMonitorAgentId] = useState<HqAgentId>('gm');
  const [reportId, setReportId] = useState<string | null>(null);

  const [handledIds, setHandledIds] = useState<Set<string>>(() => new Set());
  const [handledCount, setHandledCount] = useState(0);
  const [extraLogs, setExtraLogs] = useState<LogEntry[]>([]);
  const [rejectDraftId, setRejectDraftId] = useState<string | null>(null);
  const [correctionText, setCorrectionText] = useState('');
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [quickPopover, setQuickPopover] = useState<DataQuickPopoverPayload | null>(null);
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const [selectedPeriod, setSelectedPeriod] = useState<DashboardPeriodKey>('this_month');
  const [quickExpenseOpen, setQuickExpenseOpen] = useState(false);
  const [receivablesOpen, setReceivablesOpen] = useState(false);
  const [cleanupWizardOpen, setCleanupWizardOpen] = useState(false);
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [proactiveState, setProactiveState] = useState(() =>
    loadProactiveState(orgId || 'demo', new Date().toISOString().slice(0, 10)),
  );
  const [localQuickExpenses, setLocalQuickExpenses] = useState<QuickExpenseSubmission[]>([]);
  const [localUndoItems, setLocalUndoItems] = useState<ReversibleUndoItem[]>([]);
  const actionsMenuRef = useRef<HTMLDivElement>(null);
  const toastSeq = useRef(1);

  useEffect(() => {
    if (!actionsMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target as Node)) {
        setActionsMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActionsMenuOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [actionsMenuOpen]);

  const notify = useCallback(
    (title: string, desc?: string, kind: ToastKind = 'info') => {
      const id = toastSeq.current++;
      setToasts((prev) => [...prev.slice(-3), { id, title, desc, kind }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    [],
  );

  const memoTransactions = useMemo(
    () =>
      transactions.map((t) => ({
        type: t.type,
        amount: t.amount,
        date: t.date,
      })),
    [transactions],
  );

  const {
    orgDisplayName,
    rawData,
    hqData,
    officeVm,
    openRouterStatus,
    runtime,
    systemActive,
    autonomy,
    loading,
    refreshing,
    killBusy,
    killLatencyMs,
    busyInboxId,
    busyUndoId,
    refresh,
    toggleKillSwitch,
    toggleAgentPause,
    changeAutonomy,
    decideInbox,
    decideHqDecision,
    undoAction,
  } = useAgentOffice({
    orgId,
    tenantName: tenant?.name,
    demoActive,
    userId,
    userRole,
    projects,
    transactions: memoTransactions,
    todos,
    onNavigate: (path) => navigate(path),
    onNotify: notify,
  });

  const {
    overview: planOverview,
    quotaInfo,
    scanning: planScanning,
    synthesizing: planSynthesizing,
    executing: planExecuting,
    busyStepId,
    runScan,
    snoozeActiveNotice,
    synthesizePlan,
    approveBatch,
    rejectStep,
    reviseStep,
    revisePlanVersion,
    runPlanExecution,
    undoStep,
    moveStepKanbanSafe,
    reviewLimitation,
  } = useAgentPlans({
    orgId,
    demoActive,
    userRole,
    projects,
    selectedPlanId,
    onNotify: notify,
  });

  const selectedPlanRecord = useMemo(
    () =>
      (selectedPlanId ? planOverview.plans.find((p) => p.id === selectedPlanId) : null) ??
      planOverview.activePlan,
    [planOverview.activePlan, planOverview.plans, selectedPlanId],
  );

  useEffect(() => {
    saveHqTheme(theme);
  }, [theme]);

  const periodOptions = useMemo(() => getDashboardPeriodOptions(), []);
  const periodSnapshot = useMemo(() => {
    if (!hqData) return null;
    return computePeriodBusinessSnapshot({
      period: selectedPeriod,
      cashflow90d: hqData.cashflow90d,
      heroMetrics: hqData.heroMetrics,
      projects: hqData.projects,
      receivables: hqData.receivables,
    });
  }, [hqData, selectedPeriod]);

  const visibleDecisions = useMemo(
    () => (hqData?.decisions ?? []).filter((d) => !handledIds.has(d.id)),
    [hqData, handledIds],
  );

  const combinedLogs = useMemo(
    () => [...extraLogs, ...(hqData?.logs ?? [])].slice(0, 24),
    [extraLogs, hqData],
  );

  const appendLog = useCallback(
    (agentId: HqAgentId, text: string, type: LogEntry['type']) => {
      const now = new Date();
      const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      setExtraLogs((prev) => [
        { id: `live-${Date.now()}-${Math.random()}`, time, agentId, text, type },
        ...prev,
      ]);
    },
    [],
  );

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  const openDashboardChat = useCallback(
    (prefill?: string, quote?: { text: string; scopeLabel?: string; scopeId?: string }) => {
      setSelectedAgent(null);
      useUiStore.getState().openAiChatPopup({ prefill, quote: quote ?? null });
      setCommandModalOpen(true);
    },
    [setCommandModalOpen],
  );

  useEffect(() => {
    if (activeView === 'chat') {
      useUiStore.getState().openAiChatPopup();
      setCommandModalOpen(true);
      setDashboardView('ringkasan');
    } else if (activeView === 'model') {
      if (isSuperAdmin) {
        navigate('/app?tab=settings&st=model_ai', { replace: true });
      } else {
        setDashboardView('ringkasan');
      }
    }
  }, [activeView, isSuperAdmin, navigate, setCommandModalOpen, setDashboardView]);

  const openPlanPage = useCallback(
    (planId?: string) => {
      setSelectedAgent(null);
      const targetId = planId || planOverview.activePlan?.id || planOverview.plans[0]?.id || null;
      setDashboardView('rencana', { planId: targetId });
    },
    [planOverview.activePlan?.id, planOverview.plans, setDashboardView],
  );

  const openExecutionPage = useCallback(
    (planId?: string) => {
      setSelectedAgent(null);
      const targetId = planId || planOverview.activePlan?.id || planOverview.plans[0]?.id || null;
      setDashboardView('perbaikan', { planId: targetId });
    },
    [planOverview.activePlan?.id, planOverview.plans, setDashboardView],
  );

  const handleApprove = async (id: string, selectedOption?: DecisionActionOption) => {
    const decision = visibleDecisions.find((d) => d.id === id);
    if (!decision) return;
    setHandledIds((prev) => new Set(prev).add(id));
    setHandledCount((c) => c + 1);
    const ok = await decideHqDecision(decision, 'approved');
    if (ok) {
      const actionNote = selectedOption ? ` (${selectedOption.label})` : '';
      appendLog(decision.agentId, `Disetujui${actionNote}: ${decision.title}`, 'approve');
    }
  };

  const handleReject = async (id: string, reason: string) => {
    const decision = visibleDecisions.find((d) => d.id === id);
    if (!decision) return;
    setHandledIds((prev) => new Set(prev).add(id));
    setHandledCount((c) => c + 1);
    await decideHqDecision(decision, 'rejected', reason);
    appendLog(decision.agentId, `Ditolak (${reason}): ${decision.title}`, 'alert');
  };

  const handleOpenModule = useCallback(
    (moduleTab: string) => {
      setReportId(null);
      setSelectedAgent(null);
      if (moduleTab === 'estimator') {
        navigate('/app/estimator');
      } else if (moduleTab === 'finance') {
        navigate('/app/finance-v2');
      } else if (moduleTab === 'projects') {
        setActiveTab('projects');
        navigate('/app?tab=projects');
      } else if (moduleTab === 'database') {
        navigate('/app/database');
      } else if (moduleTab === 'hr') {
        setActiveTab('hr');
        navigate('/app?tab=hr');
      } else {
        navigate('/app?tab=home');
      }
    },
    [navigate, setActiveTab],
  );

  const handleExportCsv = () => {
    if (!hqData) return;
    const rows = [
      ['Modul', 'Judul', 'Metrik', 'Keterangan', 'Delta'],
      ...hqData.reports.map((r) => [
        r.module,
        r.title,
        r.headline,
        r.headlineLabel,
        r.delta,
      ]),
    ];
    const csv = rows
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `froyek-laporan-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify('CSV diekspor', 'Ringkasan 6 modul berhasil diunduh.', 'success');
  };

  const openAgentDrawer = (id: HqAgentId, tab: DrawerTab = 'proses') => {
    setSelectedAgent(id);
    setAgentTab(tab);
  };

  const handleOpenDecisionSource = useCallback(
    (view: StructuredDecisionView) => {
      if (view.openSourceKind === 'receivables') {
        setReceivablesOpen(true);
        return;
      }
      if (view.openSourceKind === 'project') {
        if (view.projectId) {
          onOpenProject(view.projectId);
        } else {
          handleOpenModule('projects');
        }
        return;
      }
      if (view.openSourceKind === 'hr') {
        handleOpenModule('hr');
        return;
      }
      handleOpenModule('finance');
    },
    [handleOpenModule, onOpenProject],
  );

  const handleSelectKpi = useCallback(
    (kpi: HeroKpiKey) => {
      if (!hqData || !periodSnapshot) return;
      const m = hqData.heroMetrics;
      if (kpi === 'projects') {
        setQuickPopover({
          id: 'kpi-projects',
          eyebrow: 'Ringkasan Proyek',
          title: 'Proyek Aktif & Kesiapan Data',
          statusLabel: `${periodSnapshot.activeProjects}/${periodSnapshot.totalProjects} berjalan`,
          statusColor: periodSnapshot.atRiskProjects > 0 ? '#f7b955' : '#10b981',
          rows: [
            { label: 'Sedang berjalan', value: `${periodSnapshot.activeProjects} proyek`, tone: 'emerald' },
            { label: 'Sudah selesai', value: `${periodSnapshot.completedProjects} proyek` },
            { label: 'Rata-rata progres berjalan', value: `${periodSnapshot.avgProgress}%`, tone: 'sky' },
            {
              label: 'Butuh perhatian jadwal/biaya',
              value: `${periodSnapshot.atRiskProjects} proyek`,
              tone: periodSnapshot.atRiskProjects > 0 ? 'amber' : 'emerald',
            },
            { label: 'Rata-rata kelengkapan data', value: `${periodSnapshot.avgDataCompletenessPct}%` },
          ],
          note: 'Klik proyek di kartu kanan atas untuk melihat kelengkapan dokumen, realisasi biaya, dan progresnya.',
          primaryLabel: 'Buka halaman Proyek',
          onPrimaryAction: () => {
            setQuickPopover(null);
            handleOpenModule('projects');
          },
        });
        return;
      }

      if (kpi === 'cashflow') {
        setQuickPopover({
          id: 'kpi-cashflow',
          eyebrow: `Arus Kas · ${periodSnapshot.periodLabel}`,
          title: `Uang Bersih — ${periodSnapshot.shortPeriodLabel}`,
          statusLabel: periodSnapshot.netRp >= 0 ? 'Surplus' : 'Keluar lebih besar',
          statusColor: periodSnapshot.netRp >= 0 ? '#10b981' : '#ff8181',
          rows: [
            { label: `Uang masuk (${periodSnapshot.shortPeriodLabel})`, value: formatHonestIdr(periodSnapshot.inflowRp, { exact: true }), tone: 'emerald' },
            { label: `Uang keluar (${periodSnapshot.shortPeriodLabel})`, value: formatHonestIdr(periodSnapshot.outflowRp, { exact: true }), tone: 'sky' },
            { label: `Uang bersih (${periodSnapshot.shortPeriodLabel})`, value: formatHonestIdr(periodSnapshot.netRp, { exact: true }), tone: periodSnapshot.netRp >= 0 ? 'emerald' : 'rose' },
            { label: 'Total kas masuk (sejak awal)', value: formatHonestIdr(periodSnapshot.allTimeInflowRp) },
            { label: 'Total kas keluar (sejak awal)', value: formatHonestIdr(periodSnapshot.allTimeOutflowRp) },
          ],
          note: 'Menghitung penerimaan proyek dikurangi belanja proyek dan biaya operasional kantor pada periode terpilih.',
          primaryLabel: 'Buka halaman Keuangan',
          onPrimaryAction: () => {
            setQuickPopover(null);
            handleOpenModule('finance');
          },
        });
        return;
      }

      if (kpi === 'receivables') {
        setQuickPopover({
          id: 'kpi-receivables',
          eyebrow: 'Tagihan Belum Dibayar',
          title: 'Daftar Piutang & Tagihan Terbuka',
          statusLabel: periodSnapshot.unpaidCount > 0 ? `${periodSnapshot.unpaidCount} tagihan` : 'Semua lunas',
          statusColor: periodSnapshot.unpaidTotalRp > 0 ? '#f7b955' : '#10b981',
          rows: [
            { label: 'Total belum dibayar', value: formatHonestIdr(periodSnapshot.unpaidTotalRp, { exact: true }), tone: periodSnapshot.unpaidTotalRp > 0 ? 'amber' : 'emerald' },
            { label: `Jatuh tempo (${periodSnapshot.shortPeriodLabel})`, value: `${periodSnapshot.unpaidDueInPeriodCount} tagihan (${formatHonestIdr(periodSnapshot.unpaidDueInPeriodRp, { exact: true })})` },
            { label: 'Tampak internal / perlu dicek', value: `${periodSnapshot.unpaidNeedsReviewCount} catatan`, tone: periodSnapshot.unpaidNeedsReviewCount > 0 ? 'amber' : 'default' },
          ],
          note: 'Jika ada tagihan bernama WORKSHOP/Owner atau belanja internal, Anda bisa memilahnya terlebih dahulu sebelum menagih klien.',
          primaryLabel: 'Lihat daftar belum bayar',
          onPrimaryAction: () => {
            setQuickPopover(null);
            setReceivablesOpen(true);
          },
          secondaryLabel: 'Buka halaman Keuangan',
          onSecondaryAction: () => {
            setQuickPopover(null);
            handleOpenModule('finance');
          },
        });
        return;
      }

      if (kpi === 'hrd') {
        const pct = m.attendanceTotal > 0 ? Math.round((m.attendancePresent / m.attendanceTotal) * 100) : 0;
        setQuickPopover({
          id: 'kpi-hrd',
          eyebrow: 'Absensi Tim Hari Ini',
          title: m.hasAttendanceRecordsToday ? 'Kehadiran Tim Hari Ini' : 'Belum Ada Data Absensi Hari Ini',
          statusLabel: m.hasAttendanceRecordsToday ? `${pct}% hadir` : 'Belum ada data',
          statusColor: m.hasAttendanceRecordsToday ? '#10b981' : '#94a3b8',
          rows: [
            { label: 'Personel hadir', value: m.hasAttendanceRecordsToday ? `${m.attendancePresent} orang` : 'Belum ada data', tone: 'emerald' },
            { label: 'Total terdaftar', value: `${m.attendanceTotal} orang` },
          ],
          note: 'Rekap absensi harian membantu memastikan data tukang/pekerja terhubung dengan upah mingguan.',
          primaryLabel: 'Buka halaman HR & Absensi',
          onPrimaryAction: () => {
            setQuickPopover(null);
            handleOpenModule('hr');
          },
        });
        return;
      }

      setQuickPopover({
        id: 'kpi-pending',
        eyebrow: 'Antrean Konfirmasi Pemilik',
        title: 'Tugas yang Menunggu Izin Anda',
        statusLabel: `${visibleDecisions.length} menunggu`,
        statusColor: visibleDecisions.length > 0 ? '#f7b955' : '#10b981',
        rows: [
          { label: 'Total menunggu konfirmasi', value: `${visibleDecisions.length} item`, tone: visibleDecisions.length > 0 ? 'amber' : 'emerald' },
          { label: 'Usulan asisten bidang', value: `${m.sopPendingCount} item` },
          { label: 'Kasbon & pengingat keuangan', value: `${m.financePendingCount} item` },
          { label: 'Sudah diproses sesi ini', value: `${handledCount} keputusan`, tone: 'emerald' },
        ],
        note: 'Setiap tindakan menampilkan alasan, dampak, dan bisa dibatalkan kapan saja.',
        primaryLabel: 'Lihat di Antrean Bawah',
        onPrimaryAction: () => {
          setQuickPopover(null);
          document.getElementById('keputusan')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        },
        secondaryLabel: 'Buka Audit Lengkap',
        onSecondaryAction: () => {
          setQuickPopover(null);
          setDashboardView('audit');
        },
      });
    },
    [hqData, periodSnapshot, visibleDecisions.length, handledCount, handleOpenModule, setDashboardView],
  );

  const handleSelectAgentQuick = useCallback(
    (id: HqAgentId) => {
      if (!hqData) {
        openAgentDrawer(id, 'proses');
        return;
      }
      const agent = hqData.agents.find((a) => a.id === id);
      if (!agent) {
        openAgentDrawer(id, 'proses');
        return;
      }
      const rt = runtime[id];
      const agentActive = systemActive && (rt?.online ?? true);
      const agentPending = visibleDecisions.filter((d) => d.agentId === id);

      const moduleActionMap: Record<
        HqAgentId,
        { label: string; run: () => void }
      > = {
        proyek: { label: 'Buka halaman Proyek', run: () => handleOpenModule('projects') },
        keuangan: { label: 'Buka halaman Keuangan', run: () => handleOpenModule('finance') },
        hrd: { label: 'Buka halaman HRD', run: () => handleOpenModule('hr') },
        estimator: { label: 'Buka halaman Estimator', run: () => handleOpenModule('estimator') },
        cs: {
          label: 'Buka halaman CS / Chat Agen',
          run: () => openDashboardChat('Status tindak lanjut CS & respon klien terbaru:'),
        },
        gm: {
          label: 'Buka Ruang GM (Chat Utama)',
          run: () => openDashboardChat(),
        },
      };

      const targetAction = moduleActionMap[id];

      setQuickPopover({
        id: `agent-${id}`,
        eyebrow: `${agent.role} · PIC ${agent.call}`,
        title: agent.name,
        statusLabel: !agentActive
          ? 'Dijeda'
          : agentPending.length > 0
            ? `${agentPending.length} menunggu`
            : 'Aktif',
        statusColor: !agentActive ? '#ff8181' : agentPending.length > 0 ? '#f7b955' : '#10b981',
        rows: [
          {
            label: 'Kelengkapan data agent',
            value: `${agent.progress}%`,
            tone: agent.progress >= 70 ? 'emerald' : 'amber',
          },
          {
            label: 'Tugas aktif & antrean',
            value: `${agent.workItems.length} item · ${agentPending.length} menunggu`,
          },
          {
            label: 'Fokus eksekusi',
            value: agent.focus || agent.phase || 'Siaga memantau modul',
          },
          {
            label: agent.headlineLabel || 'Metrik utama',
            value: agent.headline || agent.stats[0]?.value || '-',
            tone: 'sky',
          },
        ],
        note: agent.analysis || agent.mandate,
        primaryLabel: targetAction.label,
        onPrimaryAction: () => {
          setQuickPopover(null);
          targetAction.run();
        },
        secondaryLabel: 'Detail Proses & Analisa',
        onSecondaryAction: () => {
          setQuickPopover(null);
          openAgentDrawer(id, 'proses');
        },
      });
    },
    [hqData, runtime, systemActive, visibleDecisions, handleOpenModule, openDashboardChat],
  );

  const handleSelectProjectQuick = useCallback(
    (project: ProjectItem) => {
      setQuickPopover({
        id: `project-${project.id}`,
        eyebrow: `Proyek · ${project.code}`,
        title: project.name,
        statusLabel: project.isActive ? 'Aktif' : `Tidak aktif (${project.rawStatus})`,
        statusColor: project.isActive ? '#10b981' : '#94a3b8',
        rows: [
          { label: 'Progres fisik', value: `${project.progress}%`, tone: 'emerald' },
            { label: 'Kelengkapan data', value: `${project.dataAccuracy.pct}% (${project.dataAccuracy.completed}/${project.dataAccuracy.total} bagian)` },
          { label: 'Anggaran / Realisasi', value: `${project.budget} · ${project.spent}` },
          { label: 'Tim / PIC', value: project.crew },
        ],
        warningListTitle:
          project.dataAccuracy.missing.length > 0
            ? 'Bagian kelengkapan data yang masih kurang'
            : undefined,
        warningItems: project.dataAccuracy.missing,
        note: project.action,
        primaryLabel: 'Buka halaman Proyek',
        onPrimaryAction: () => {
          setQuickPopover(null);
          onOpenProject(project.id);
        },
        secondaryLabel: 'Lihat semua proyek',
        onSecondaryAction: () => {
          setQuickPopover(null);
          handleOpenModule('projects');
        },
      });
    },
    [onOpenProject, handleOpenModule],
  );

  const handleSelectCashflowQuick = useCallback(
    (range: '7' | '30') => {
      if (!hqData) return;
      const slice =
        range === '7' ? hqData.cashflow30d.slice(-7) : hqData.cashflow30d;
      const inRp = slice.reduce(
        (s, d) => s + (d.inflowRp ?? Math.round(d.inflow * 1_000_000)),
        0,
      );
      const outRp = slice.reduce(
        (s, d) => s + (d.outflowRp ?? Math.round(d.outflow * 1_000_000)),
        0,
      );
      const netRp = inRp - outRp;
      const activeDays = slice.filter(
        (d) =>
          (d.inflowRp ?? d.inflow) > 0 || (d.outflowRp ?? d.outflow) > 0,
      ).length;

      setQuickPopover({
        id: `cashflow-${range}`,
        eyebrow: `Arus Kas · ${range} Hari Terakhir`,
        title: `Ringkasan Kas ${range} Hari`,
        statusLabel: netRp >= 0 ? 'Arus positif' : 'Defisit kas',
        statusColor: netRp >= 0 ? '#10b981' : '#ff8181',
        rows: [
          { label: `Total kas masuk (${range}h)`, value: formatCompactIdr(inRp), tone: 'emerald' },
          { label: `Total kas keluar (${range}h)`, value: formatCompactIdr(outRp), tone: 'sky' },
          { label: `Arus kas bersih (${range}h)`, value: formatCompactIdr(netRp), tone: netRp >= 0 ? 'emerald' : 'rose' },
          { label: 'Hari dengan transaksi', value: `${activeDays} dari ${slice.length} hari` },
        ],
        note: 'Mencakup penerimaan termin, realisasi biaya proyek, serta biaya opex perusahaan.',
        primaryLabel: 'Buka halaman Keuangan',
        onPrimaryAction: () => {
          setQuickPopover(null);
          handleOpenModule('finance');
        },
      });
    },
    [hqData, handleOpenModule],
  );

  const activeAgentObj =
    selectedAgent && hqData
      ? hqData.agents.find((a) => a.id === selectedAgent) ?? null
      : null;
  const activeReport =
    reportId && hqData
      ? hqData.reports.find((r) => r.id === reportId) ?? null
      : null;

  const monitorCoreId = hqAgentToCoreAgent(monitorAgentId);
  const monitorCoreNode =
    officeVm.agents.find((a) => a.id === monitorCoreId) ?? officeVm.agents[0];
  const monitorHqObj =
    hqData?.agents.find((a) => a.id === monitorAgentId) ?? hqData?.agents[0] ?? null;

  const cleanupSnapshot = useMemo<BusinessAuditSnapshot>(
    () => ({
      orgId: orgId || 'demo',
      todayIso: new Date().toISOString().slice(0, 10),
      projects: projects.map((p) => ({
        id: p.id,
        name: p.name,
        status: p.status,
        progress_pct: p.progress_percentage ?? 0,
        planned_start: p.start_date || null,
        planned_end: p.end_date || null,
        total_budget: p.total_budget_planned ?? 0,
        client_name: p.client_name || null,
      })),
      workItems: [],
      rapItems: [],
      costRealizations: [],
      dailyLogs: [],
      receivables: (hqData?.receivables ?? []).map((r) => ({
        id: r.id,
        debtor_name: r.debtor_name,
        debtor_project_id: r.debtor_project_id,
        amount: r.amount,
        paid_amount: r.paid_amount,
        due_date: r.due_date,
        status: r.status,
      })),
      payables: [],
      journalEntries: [],
      journalLines: [],
      financeAccounts: [],
      parties: [],
      orgMembers: [],
      attendanceRecords: [],
      payrollEntries: [],
      bonRequests: [],
      purchaseRequisitions: [],
      purchaseOrders: [],
      purchaseReceipts: [],
      clientPortalTokens: [],
      csTickets: [],
      estimations: [],
    }),
    [hqData?.receivables, orgId, projects],
  );

  const morningCheckIn = useMemo(() => {
    const projs = hqData?.projects ?? [];
    const missingRap = projs.filter((p) =>
      p.dataAccuracy.missing.some((m) => m.toUpperCase().includes('RAP')),
    ).length;
    const overdueCount = projs.filter((p) => p.isActive && p.status === 'kritis').length;
    return generateMorningCheckInItems({
      orgId: orgId || 'demo',
      todayIso,
      projectsMissingRapCount: missingRap,
      overdueProjectsCount: overdueCount,
      unpaidNeedsReviewCount: hqData?.heroMetrics.receivablesNeedsReviewCount ?? 0,
      hasAttendanceToday: hqData?.heroMetrics.hasAttendanceRecordsToday ?? false,
      stateOverride: proactiveState,
    });
  }, [hqData, orgId, proactiveState, todayIso]);

  const combinedReversibleUndoList = useMemo(
    () => [...localUndoItems, ...officeVm.reversibleUndoList],
    [localUndoItems, officeVm.reversibleUndoList],
  );

  const handleSubmitQuickExpense = useCallback(
    (entry: QuickExpenseSubmission) => {
      setLocalQuickExpenses((prev) => [entry, ...prev]);
      const undoId = `local-expense-${entry.id}`;
      setLocalUndoItems((prev) => [
        {
          id: undoId,
          kind: 'reversible_undo',
          actionType: 'bon_review',
          label: `Catat belanja: ${entry.itemName} (${formatHonestIdr(entry.amountRp, { exact: true })})`,
          entityType: 'quick_expense',
          entityId: entry.id,
          createdAt: entry.createdAtIso,
          expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
        },
        ...prev,
      ]);
      appendLog(
        'keuangan',
        `Mencatat belanja ${entry.itemName} (${formatHonestIdr(entry.amountRp, { exact: true })}) untuk ${entry.projectName}`,
        'done',
      );
      notify(
        'Belanja dicatat',
        `${entry.itemName} (${formatHonestIdr(entry.amountRp, { exact: true })}) berhasil disimpan dan bisa dibatalkan di Riwayat Aktivitas.`,
        'success',
      );
    },
    [appendLog, notify],
  );

  const handleUnifiedUndoAction = useCallback(
    async (actionId: string) => {
      if (actionId.startsWith('local-')) {
        setLocalUndoItems((prev) => prev.filter((u) => u.id !== actionId));
        const expId = actionId.replace('local-expense-', '');
        setLocalQuickExpenses((prev) => prev.filter((e) => e.id !== expId));
        appendLog('gm', 'Membatalkan catatan belanja terbaru', 'info');
        notify('Perubahan dibatalkan', 'Catatan berhasil dikembalikan seperti semula.', 'info');
        return true;
      }
      return undoAction(actionId);
    },
    [appendLog, notify, undoAction],
  );

  const pendingAgentIds = useMemo(
    () => new Set(visibleDecisions.map((d) => d.agentId)),
    [visibleDecisions],
  );

  return (
    <div
      className={cn(
        'froyek-agentic-hq app-bg relative min-h-[calc(100vh-4rem)] rounded-2xl transition-colors duration-300 overflow-x-hidden',
        theme === 'light' && 'light',
      )}
    >
      <div
        className="grid-fade pointer-events-none absolute inset-0 rounded-2xl"
        aria-hidden
      />

      <div className="relative z-10 mx-auto max-w-[1380px] space-y-4 px-3 pt-4 pb-24 sm:px-5 sm:pt-5 sm:pb-20">
        {/* Bar atas ringkas bergaya froyek.com/app dengan bahasa awam */}
        <header
          data-testid="hq-top-command-bar"
          className="panel px-3 py-2 sm:px-4 sm:py-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              {activeView !== 'ringkasan' && (
                <button
                  type="button"
                  onClick={() => setDashboardView('ringkasan')}
                  data-testid="hq-back-summary-btn"
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-line bg-[var(--lift)] px-2.5 py-1 text-[12px] font-semibold text-bone transition-colors hover:border-emerald/40 hover:text-emerald"
                >
                  <ArrowLeft size={13} />
                  <span>Beranda</span>
                </button>
              )}
              <LiveDot color={systemActive ? '#10b981' : '#f7b955'} />
              <span className="truncate text-[13px] font-bold text-bone">
                {orgDisplayName || 'Kantor Usaha'}
              </span>
              <span
                data-testid="hq-unified-sync-badge"
                className="hidden sm:inline-flex shrink-0 items-center rounded-full border border-line bg-[var(--lift)] px-2.5 py-0.5 text-[11px] font-medium text-mist"
              >
                {demoActive
                  ? 'Mode simulasi'
                  : syncStatus === 'synced'
                    ? 'Data terhubung'
                    : pendingSyncCount > 0
                      ? `Menyimpan (${pendingSyncCount})`
                      : 'Menyinkronkan'}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {visibleDecisions.length > 0 && (
                <button
                  type="button"
                  data-testid="hq-header-pending-btn"
                  onClick={() => {
                    if (activeView !== 'ringkasan') {
                      setDashboardView('ringkasan');
                    }
                    window.setTimeout(() => {
                      document.getElementById('keputusan')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }, 80);
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber/35 bg-amber/10 px-2.5 text-[12px] font-semibold text-amber hover:bg-amber/15"
                >
                  <Lock size={12} />
                  <span>{visibleDecisions.length} Menunggu</span>
                </button>
              )}

              <button
                type="button"
                data-testid="hq-header-monitor-btn"
                onClick={() => setDashboardView(activeView === 'monitor' ? 'ringkasan' : 'monitor')}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium transition-colors',
                  activeView === 'monitor'
                    ? 'border-emerald bg-emerald text-on-accent font-semibold'
                    : 'border-line bg-[var(--lift)] text-mist hover:border-emerald/40 hover:text-emerald',
                )}
              >
                <LayoutGrid size={13} />
                <span className="hidden sm:inline">6 Bidang</span>
              </button>

              <button
                type="button"
                disabled={refreshing}
                onClick={() => void refresh(true)}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-[var(--lift)] px-2.5 text-[12px] font-medium text-mist transition-colors hover:border-emerald/40 hover:text-emerald disabled:opacity-50"
              >
                <RefreshCw size={13} className={cn(refreshing && 'animate-spin')} />
                <span className="hidden md:inline">Segarkan</span>
              </button>

              <button
                type="button"
                onClick={handleToggleTheme}
                aria-label={theme === 'light' ? 'Ganti ke Mode Gelap' : 'Ganti ke Mode Terang'}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-[var(--lift)] px-2.5 text-[12px] font-medium text-mist transition-colors hover:border-emerald/40 hover:text-emerald"
              >
                {theme === 'light' ? <Moon size={13} /> : <Sun size={13} />}
                <span className="hidden md:inline">{theme === 'light' ? 'Gelap' : 'Terang'}</span>
              </button>

              <div ref={actionsMenuRef} className="relative">
                <button
                  type="button"
                  data-testid="hq-actions-menu-btn"
                  aria-expanded={actionsMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => setActionsMenuOpen((v) => !v)}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-[var(--lift)] px-2.5 text-[12px] font-medium text-bone transition-colors hover:border-emerald/40 hover:text-emerald"
                >
                  <Settings size={13} />
                  <span className="hidden sm:inline">Menu</span>
                </button>

                {actionsMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Menu Tambahan"
                    className="force-dark overlay-dark panel modal-in absolute right-0 top-[calc(100%+6px)] z-[60] w-64 overflow-hidden rounded-xl border border-line bg-panel p-1.5 shadow-2xl"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setActionsMenuOpen(false);
                        setDashboardView('audit');
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-[12.5px] text-bone hover:bg-[var(--lift)] hover:text-emerald"
                    >
                      <span className="flex items-center gap-2">
                        <ShieldCheck size={14} className="text-sky" /> Audit &amp; Riwayat
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setActionsMenuOpen(false);
                        openPlanPage();
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-[12.5px] text-bone hover:bg-[var(--lift)] hover:text-emerald"
                    >
                      <span className="flex items-center gap-2">
                        <FileText size={14} className="text-emerald" /> Rencana Perbaikan Data
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setActionsMenuOpen(false);
                        handleExportCsv();
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-[12.5px] text-bone hover:bg-[var(--lift)] hover:text-emerald"
                    >
                      <span className="flex items-center gap-2">
                        <RotateCcw size={14} className="text-mist" /> Unduh Ringkasan CSV
                      </span>
                    </button>

                    <Link
                      to="/app/uji-agen"
                      role="menuitem"
                      onClick={() => setActionsMenuOpen(false)}
                      className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-[12.5px] text-bone hover:bg-[var(--lift)] hover:text-emerald"
                    >
                      <span className="flex items-center gap-2">
                        <FlaskConical size={14} className="text-emerald" /> Ruang Uji Simulasi
                      </span>
                    </Link>

                    <button
                      type="button"
                      role="menuitem"
                      disabled={killBusy || (!demoActive && !canControlKillSwitch)}
                      onClick={() => {
                        setActionsMenuOpen(false);
                        void toggleKillSwitch();
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-[12.5px] text-bone hover:bg-[var(--lift)] disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2">
                        {systemActive ? <Pause size={14} className="text-amber" /> : <Play size={14} className="text-emerald" />}
                        <span>Asisten: {systemActive ? 'Aktif' : 'Dijeda'}</span>
                      </span>
                    </button>

                    {isSuperAdmin && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setActionsMenuOpen(false);
                          navigate('/app?tab=settings&st=model_ai');
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-[12.5px] text-bone hover:bg-[var(--lift)] hover:text-emerald"
                      >
                        <span className="flex items-center gap-2">
                          <KeyRound size={14} className="text-mint" /> Pengaturan Kunci AI
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        {loading || !hqData || !periodSnapshot ? (
          <div className="panel grid min-h-[360px] place-items-center p-8 text-center">
            <div className="space-y-2">
              <RefreshCw
                size={22}
                className="mx-auto animate-spin text-emerald"
              />
              <p className="text-[15px] font-medium text-mist">
                Sedang memuat data usaha Anda…
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* VIEW: BERANDA UTAMA (UI ASLI 2 KOLOM froyek.com/app + KONTEN BARU) */}
            {activeView === 'ringkasan' && (
              <>
                <HeroSection
                  userName={userName}
                  orgName={orgDisplayName}
                  periodSnapshot={periodSnapshot}
                  periodOptions={periodOptions}
                  selectedPeriod={selectedPeriod}
                  onChangePeriod={setSelectedPeriod}
                  hasTransactions={hqData.cashflowMeta.hasTransactions}
                  agents={hqData.agents}
                  projects={hqData.projects}
                  runtime={runtime}
                  systemActive={systemActive}
                  autonomy={autonomy}
                  decisions={visibleDecisions}
                  onSelectAgent={(id) => handleSelectAgentQuick(id)}
                  onSelectProject={(proj) => handleSelectProjectQuick(proj)}
                  onViewAllProjects={() => handleOpenModule('projects')}
                  onOpenQuickExpense={() => setQuickExpenseOpen(true)}
                  onOpenReceivables={() => setReceivablesOpen(true)}
                  onOpenProjectsModule={() => handleOpenModule('projects')}
                  onOpenMonitor={() => setDashboardView('monitor')}
                  businessHealthSlot={
                    <NotificationAiCard
                      compact
                      overview={planOverview}
                      quotaInfo={quotaInfo}
                      openRouterConfigured={openRouterStatus.configured}
                      demoActive={demoActive}
                      scanning={planScanning}
                      synthesizing={planSynthesizing}
                      executing={planExecuting}
                      onScanNow={() => void runScan()}
                      onSnoozeNotice={() => void snoozeActiveNotice(24)}
                      onStartOrContinuePlan={(existingId) => {
                        void synthesizePlan(existingId).then((pid) => {
                          if (pid && !existingId) {
                            openPlanPage(pid);
                          }
                        });
                      }}
                      onOpenCleanupWizard={() => setCleanupWizardOpen(true)}
                      cashInflowAllRp={hqData.heroMetrics.inflowRp}
                      onOpenPlanPage={openPlanPage}
                      onOpenExecutionPage={openExecutionPage}
                      canConfigureAi={isSuperAdmin}
                      onOpenModelSettings={() => navigate('/app?tab=settings&st=model_ai')}
                    />
                  }
                  onSelectKpi={(kpi) => handleSelectKpi(kpi)}
                  onOpenCommand={() => openDashboardChat()}
                />

                {localQuickExpenses.length > 0 && (
                  <div className="panel border-emerald/35 bg-emerald/[0.06] p-3.5 space-y-1.5">
                    <div className="text-[14px] font-semibold text-emerald">
                      Belanja cepat yang baru Anda catat ({localQuickExpenses.length}):
                    </div>
                    {localQuickExpenses.slice(0, 3).map((exp) => (
                      <div
                        key={exp.id}
                        className="flex flex-wrap items-center justify-between gap-2 text-[14px] text-bone"
                      >
                        <span>
                          {exp.itemName} · {exp.projectName}
                        </span>
                        <span className="font-semibold tabular-nums">
                          {formatHonestIdr(exp.amountRp, { exact: true })}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <KendaliSection
                  agents={hqData.agents}
                  projects={hqData.projects}
                  decisions={visibleDecisions}
                  reports={hqData.reports}
                  cashflow={hqData.cashflow30d}
                  cashflowMeta={hqData.cashflowMeta}
                  logs={combinedLogs}
                  auditLog={officeVm.auditLog}
                  reversibleUndoList={combinedReversibleUndoList}
                  canUndo={canUndo || demoActive}
                  busyUndoId={busyUndoId}
                  onUndoAction={handleUnifiedUndoAction}
                  onOpenAuditDetail={() => setDashboardView('audit')}
                  handledCount={handledCount}
                  onApprove={handleApprove}
                  onReject={handleReject}
                  onAskAi={(d) =>
                    openDashboardChat(
                      `Tolong jelaskan dengan bahasa sederhana apa arti persetujuan ini: "${d.title}"`,
                      {
                        text: `${d.title}\nNilai: ${d.exactAmountRp ? formatHonestIdr(d.exactAmountRp, { exact: true }) : '-'}\nAlasan: ${d.sop}`,
                        scopeLabel: 'Persetujuan',
                        scopeId: d.id,
                      },
                    )
                  }
                  onOpenPlan={() => openPlanPage()}
                  onOpenSource={(view) => handleOpenDecisionSource(view)}
                  onInstruct={(d, instruction) =>
                    openDashboardChat(
                      `Penyesuaian untuk usulan "${d.title}": ${instruction}`,
                      {
                        text: `Kondisi: ${d.detail}\nUsulan: ${d.title}\nArahan Anda: ${instruction}`,
                        scopeLabel: 'Keputusan',
                        scopeId: d.id,
                      },
                    )
                  }
                  onOpenReport={(id) => setReportId(id)}
                  onOpenAgent={(id) => handleSelectAgentQuick(id)}
                  onExport={handleExportCsv}
                  onSelectCashflow={(range) => handleSelectCashflowQuick(range)}
                  onRetryCashflow={() => void refresh(true)}
                  onOpenFinance={() => handleOpenModule('finance')}
                  topLeftSlot={
                    <MorningCheckInCard
                      items={morningCheckIn.items}
                      onTriggerAction={(item) => {
                        if (item.targetAction === 'cleanup_wizard') {
                          setCleanupWizardOpen(true);
                        } else if (item.targetAction === 'open_receivables') {
                          setReceivablesOpen(true);
                        } else if (item.targetAction === 'open_hr') {
                          handleOpenModule('hr');
                        } else {
                          handleOpenModule('projects');
                        }
                      }}
                      onDismissItem={(id) => {
                        const next = {
                          ...proactiveState,
                          dismissedIds: [...proactiveState.dismissedIds, id],
                        };
                        setProactiveState(next);
                        saveProactiveState(orgId || 'demo', todayIso, next);
                      }}
                      onSnoozeToday={() => {
                        const next = {
                          ...proactiveState,
                          snoozedDate: todayIso,
                        };
                        setProactiveState(next);
                        saveProactiveState(orgId || 'demo', todayIso, next);
                        notify('Ditunda ke besok', 'Pertanyaan pagi tidak akan muncul lagi hari ini.', 'info');
                      }}
                    />
                  }
                />
              </>
            )}

            {/* VIEW: HALAMAN RENCANA ORKESTRATOR (D5) */}
            {activeView === 'rencana' && (
              <OrchestratorPlanPage
                overview={planOverview}
                selectedPlan={selectedPlanRecord}
                demoActive={demoActive}
                synthesizing={planSynthesizing}
                executing={planExecuting}
                busyStepId={busyStepId}
                onSelectPlanId={(id) => setDashboardView('rencana', { planId: id })}
                onBackToSummary={() => setDashboardView('ringkasan')}
                onOpenExecutionPage={openExecutionPage}
                onContinuePlan={(id) => void synthesizePlan(id)}
                onApproveBatch={approveBatch}
                onRejectStep={rejectStep}
                onReviseStep={reviseStep}
                onCreateRevision={async (pid, instr) => {
                  const nextId = await revisePlanVersion(pid, instr);
                  if (nextId) openPlanPage(nextId);
                }}
                onExecuteAction={async (pid, mode) => {
                  await runPlanExecution(pid, mode);
                  if (mode === 'execute_batch') {
                    openExecutionPage(pid);
                  }
                }}
                onSendQuoteToChat={(quoteText, scopeLabel, scopeId) =>
                  openDashboardChat('Analisa dan beri arahan untuk bagian ini:', {
                    text: quoteText,
                    scopeLabel,
                    scopeId,
                  })
                }
              />
            )}

            {/* VIEW: HALAMAN HASIL PERBAIKAN, UNDO & KELUHAN SISTEM (D6 + D7) */}
            {activeView === 'perbaikan' && (
              <PlanExecutionResultPage
                overview={planOverview}
                selectedPlan={selectedPlanRecord}
                busyStepId={busyStepId}
                onSelectPlanId={(id) => setDashboardView('perbaikan', { planId: id })}
                onOpenPlanPage={openPlanPage}
                onBackToSummary={() => setDashboardView('ringkasan')}
                onUndoStep={undoStep}
                onReviewLimitation={reviewLimitation}
              />
            )}

            {/* VIEW: MONITOR 6 AGEN & KONTROL PER-AGEN PERSISTEN */}
            {activeView === 'monitor' && (
              <div className="space-y-4">
                {planOverview.activePlan && (
                  <OrchestratorPlanCard
                    plan={planOverview.activePlan}
                    steps={planOverview.steps.filter((s) => s.planId === planOverview.activePlan?.id)}
                    onOpenPlan={openPlanPage}
                    onOpenExecution={openExecutionPage}
                    onDiscussPlan={(p) =>
                      openDashboardChat(`Bahas rencana v${p.version}:`, {
                        text: `${p.title} — ${p.summary}`,
                        scopeLabel: `Rencana v${p.version}`,
                        scopeId: p.id,
                      })
                    }
                  />
                )}

                <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-7">
                    <AtomOffice3d
                      agents={hqData.agents}
                      runtime={runtime}
                      systemActive={systemActive}
                      pendingAgentIds={pendingAgentIds}
                      onSelectAgent={(id) => setMonitorAgentId(id)}
                    />
                  </div>

                  <div className="lg:col-span-5 panel p-4 sm:p-5 flex flex-col justify-between gap-4">
                    {monitorCoreNode && monitorHqObj ? (
                      <div className="space-y-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <Bot className="w-5 h-5 text-emerald shrink-0" />
                              <h2 className="text-lg font-bold text-bone">
                                {monitorHqObj.name}
                              </h2>
                            </div>
                            <p className="text-xs text-mist mt-0.5">
                              {monitorCoreNode.roleLabel} · Core <code className="font-mono">{monitorCoreNode.id}</code>
                            </p>
                          </div>
                          {(() => {
                            const badge = nodeStateBadge(monitorCoreNode.state, monitorCoreNode.paused);
                            return (
                              <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border shrink-0 ${badge.cls}`}>
                                {badge.text}
                              </span>
                            );
                          })()}
                        </div>

                        <div className="panel-flat p-3 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-xs font-semibold text-bone">
                              Status Agen di Server ({monitorCoreNode.id})
                            </div>
                            <div className="text-[11px] text-mist">
                              {monitorCoreNode.paused
                                ? 'Dijeda di planner_agent_settings.paused_agents (HTTP 423 di Edge Function).'
                                : 'Aktif melayani permintaan & SOP sesuai otonomi.'}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={demoActive || !canControlKillSwitch}
                            onClick={() =>
                              void toggleAgentPause(monitorCoreNode.id, !monitorCoreNode.paused)
                            }
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold disabled:opacity-45',
                              monitorCoreNode.paused
                                ? 'border-emerald/40 bg-emerald text-on-accent hover:bg-emerald-deep'
                                : 'border-rose/40 bg-rose/10 text-rose hover:bg-rose/20',
                            )}
                          >
                            <Power size={12} />
                            {monitorCoreNode.paused ? 'Aktifkan Agen' : 'Jeda Agen'}
                          </button>
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div className="panel-flat p-2.5">
                            <div className="text-lg font-black text-bone">
                              {monitorCoreNode.activeTasks}
                            </div>
                            <div className="text-[11px] text-mist">Tugas Aktif</div>
                          </div>
                          <div className="panel-flat p-2.5">
                            <div className="text-lg font-black text-amber">
                              {monitorCoreNode.pendingInboxCount}
                            </div>
                            <div className="text-[11px] text-mist">Antrean Draft</div>
                          </div>
                          <div className="panel-flat p-2.5">
                            <div className="text-lg font-black text-rose">
                              {monitorCoreNode.failedTasks}
                            </div>
                            <div className="text-[11px] text-mist">Kendala/Gagal</div>
                          </div>
                        </div>

                        <div className="space-y-2">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-mist">
                            Aktivitas Terbaru ({monitorCoreNode.recentActionsCount})
                          </h3>
                          {monitorCoreNode.recentActions.length === 0 ? (
                            <p className="text-xs text-mist rounded-xl border border-dashed border-line p-3">
                              Status: <span className="font-mono font-semibold text-bone">perlu_data</span> — belum ada tindakan tercatat di <code className="font-mono">planner_agent_actions</code>.
                            </p>
                          ) : (
                            <ul className="space-y-2 max-h-[210px] overflow-y-auto pr-1">
                              {monitorCoreNode.recentActions.map((act) => (
                                <li key={act.id} className="panel-flat p-2.5 text-xs space-y-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-bone truncate">{act.summary}</span>
                                    <span className="text-[11px] font-mono px-1.5 py-0.5 rounded border border-line bg-[var(--lift)] shrink-0 text-mist">
                                      {act.status}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-mist">{act.explanation}</p>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => openAgentDrawer(monitorHqObj.id)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-[var(--lift)] px-3 py-2 text-xs font-semibold text-bone hover:border-emerald/40"
                          >
                            Buka Laporan Detail
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openDashboardChat(`Status terkini dan prioritas divisi ${monitorHqObj.call}`)
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald px-3 py-2 text-xs font-semibold text-on-accent hover:bg-emerald-deep"
                          >
                            <MessageSquare size={12} /> Diskusikan di Chat
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </section>

                {/* Pesan Antar-Agen & Tugas Backend */}
                <section className="panel p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-bone">
                      Koordinasi Antar-Agen &amp; Antrean Tugas Server
                    </h2>
                    <span className="text-[11px] font-mono text-mist">
                      {officeVm.messages.length} pesan · {officeVm.tasks.length} tugas
                    </span>
                  </div>
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="panel-flat p-3 space-y-2">
                      <div className="font-mono text-[11px] uppercase tracking-wider text-mist">
                        Komunikasi Antar-Agen
                      </div>
                      {officeVm.messages.length === 0 ? (
                        <p className="text-xs text-muted">
                          Belum ada komunikasi antar-agen tercatat.
                        </p>
                      ) : (
                        <ul className="space-y-1.5 max-h-[200px] overflow-y-auto pr-1 text-xs">
                          {officeVm.messages.slice(0, 8).map((m) => (
                            <li key={m.id} className="rounded-lg border border-line/60 bg-[var(--panel)] p-2">
                              <div className="font-mono text-[11px] font-bold text-emerald uppercase">
                                {m.from_agent} → {m.to_agent} ({m.message_type})
                              </div>
                              <p className="text-bone mt-0.5">{m.body}</p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="panel-flat p-3 space-y-2">
                      <div className="font-mono text-[11px] uppercase tracking-wider text-mist">
                        Tugas Delegasi SOP
                      </div>
                      {officeVm.tasks.length === 0 ? (
                        <p className="text-xs text-muted">
                          Belum ada tugas delegasi aktif di <code className="font-mono">planner_agent_tasks</code>.
                        </p>
                      ) : (
                        <ul className="space-y-1.5 max-h-[200px] overflow-y-auto pr-1 text-xs">
                          {officeVm.tasks.slice(0, 8).map((t) => (
                            <li key={t.id} className="rounded-lg border border-line/60 bg-[var(--panel)] p-2 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="font-semibold text-bone truncate">
                                  {typeof t.payload?.title === 'string' && t.payload.title
                                    ? t.payload.title
                                    : t.sop_id || 'Tugas SOP'}
                                </div>
                                <div className="text-[11px] font-mono text-mist">
                                  Agen: {t.assigned_agent}{t.last_error ? ` · ${t.last_error}` : ''}
                                </div>
                              </div>
                              <span className="shrink-0 font-mono text-[11px] px-2 py-0.5 rounded border border-line text-mist uppercase">
                                {t.status}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </section>
              </div>
            )}

            {/* VIEW: AUDIT, ANTREAN PEMILIK, UNDO 7 HARI, AI USAGE & KEBIJAKAN */}
            {activeView === 'audit' && (
              <div className="space-y-4">
                {/* Baris 1: Antrean Keputusan Pemilik (dengan Catatan Koreksi) & Brief Bukti-Terikat */}
                <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-6 rounded-2xl border border-[#E5EAE8] bg-white p-4 sm:p-5 shadow-sm space-y-3 text-[#0F172A]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-base font-black text-[#0F172A]">
                          Antrean Keputusan Pemilik (Maks. 5)
                        </h2>
                        <p className="text-xs text-[#5B6B7A]">
                          Urut prioritas &amp; dampak rupiah. Penolakan dapat menyimpan aturan koreksi agen.
                        </p>
                      </div>
                      {officeVm.overflowInboxCount > 0 && (
                        <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                          +{officeVm.overflowInboxCount} antrean lain di server
                        </span>
                      )}
                    </div>

                    {officeVm.ownerQueue.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#E5EAE8] p-4 text-xs text-[#5B6B7A]">
                        Antrean keputusan pemilik kosong. Tidak ada draft tertunda saat ini.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {officeVm.ownerQueue.map((item) => {
                          const isRejectOpen = rejectDraftId === item.id;
                          const busy = busyInboxId === item.id;
                          return (
                            <div
                              key={item.id}
                              className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 space-y-2"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="space-y-0.5 min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-900 text-white">
                                      {item.agentId}
                                    </span>
                                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                                      Prioritas {item.priorityScore}
                                    </span>
                                    {item.impactRupiah > 0 && (
                                      <span className="text-[11px] font-bold text-[#0F172A]">
                                        {formatRupiah(item.impactRupiah)}
                                      </span>
                                    )}
                                  </div>
                                  <h3 className="text-sm font-bold text-[#0F172A]">{item.title}</h3>
                                </div>
                                <span className="text-[11px] text-[#5B6B7A] shrink-0">
                                  {formatDateTime(item.createdAt)}
                                </span>
                              </div>

                              <p className="text-xs text-slate-700">{item.reason}</p>

                              <div className="flex flex-wrap gap-1">
                                {item.evidenceRefs.length > 0 ? (
                                  item.evidenceRefs.map((ref) => (
                                    <span
                                      key={ref}
                                      className="text-[11px] font-mono px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700"
                                    >
                                      {ref}
                                    </span>
                                  ))
                                ) : (
                                  <span className="text-[11px] font-mono text-rose-700">
                                    evidence_refs: perlu_data
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  disabled={busy || demoActive}
                                  onClick={() => void decideInbox(item, 'approved')}
                                  className="min-h-[34px] px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1 disabled:opacity-45"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  Setujui 1-Ketuk
                                </button>
                                <button
                                  type="button"
                                  disabled={busy || demoActive}
                                  onClick={() => {
                                    setRejectDraftId(isRejectOpen ? null : item.id);
                                    setCorrectionText('');
                                  }}
                                  className="min-h-[34px] px-3 py-1.5 rounded-lg border border-rose-300 bg-white hover:bg-rose-50 text-rose-700 text-xs font-bold inline-flex items-center gap-1 disabled:opacity-45"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  Tolak
                                </button>
                              </div>

                              {isRejectOpen && (
                                <div className="pt-2 border-t border-amber-200/80 space-y-2">
                                  <label className="block text-[11px] font-semibold text-slate-700">
                                    Aturan koreksi opsional (disimpan ke memori agen):
                                    <input
                                      type="text"
                                      value={correctionText}
                                      onChange={(e) => setCorrectionText(e.target.value)}
                                      placeholder="Contoh: Biaya lembur wajib dilampiri bukti foto mandor"
                                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-rose-500 focus:outline-none"
                                    />
                                  </label>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={async () => {
                                      const ok = await decideInbox(item, 'rejected', correctionText);
                                      if (ok) {
                                        setRejectDraftId(null);
                                        setCorrectionText('');
                                      }
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-45"
                                  >
                                    Konfirmasi Tolak &amp; Simpan Aturan
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Brief Harian & Mingguan Bukti-Terikat */}
                  <div className="lg:col-span-6 rounded-2xl border border-[#E5EAE8] bg-white p-4 sm:p-5 shadow-sm space-y-4 text-[#0F172A]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-emerald-700" />
                        <h2 className="text-base font-black text-[#0F172A]">Brief Harian &amp; Mingguan</h2>
                      </div>
                      {officeVm.dailyReport.filteredLegacyCount > 0 && (
                        <span className="text-[11px] font-mono text-[#5B6B7A]">
                          {officeVm.dailyReport.filteredLegacyCount} placeholder lama disaring
                        </span>
                      )}
                    </div>

                    <div className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-[#5B6B7A]">
                          Brief Harian Pemilik
                        </h3>
                        <span className="text-[11px] font-mono text-[#5B6B7A]">
                          {officeVm.dailyReport.status === 'ready' && officeVm.dailyReport.report
                            ? officeVm.dailyReport.report.reportDate
                            : 'perlu_data'}
                        </span>
                      </div>
                      {officeVm.dailyReport.status === 'ready' && officeVm.dailyReport.report ? (
                        <>
                          <p className="text-xs sm:text-sm text-[#0F172A] whitespace-pre-line">
                            {officeVm.dailyReport.report.body}
                          </p>
                          <div className="flex flex-wrap gap-1 pt-1">
                            {officeVm.dailyReport.report.evidenceRefs.map((ref) => (
                              <span
                                key={ref}
                                className="text-[11px] font-mono px-2 py-0.5 rounded bg-white border border-emerald-200 text-emerald-800"
                              >
                                {ref}
                              </span>
                            ))}
                          </div>
                        </>
                      ) : (
                        <p className="text-xs text-[#5B6B7A]">
                          Status: <span className="font-mono font-bold">perlu_data</span> — belum ada laporan harian bukti-terikat yang sah.
                        </p>
                      )}
                    </div>

                    <div className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-[#5B6B7A]">
                          Brief Eksekutif Mingguan
                        </h3>
                        <span className="text-[11px] font-mono text-[#5B6B7A]">
                          {officeVm.weeklyBrief.status === 'ready' && officeVm.weeklyBrief.brief
                            ? `s.d. ${officeVm.weeklyBrief.brief.weekEndDate}`
                            : 'perlu_data'}
                        </span>
                      </div>
                      {officeVm.weeklyBrief.status === 'ready' && officeVm.weeklyBrief.brief ? (
                        <>
                          <p className="text-xs sm:text-sm text-[#0F172A] whitespace-pre-line">
                            {officeVm.weeklyBrief.brief.body}
                          </p>
                          <div className="flex flex-wrap gap-1 pt-1">
                            {officeVm.weeklyBrief.brief.evidenceRefs.map((ref) => (
                              <span
                                key={ref}
                                className="text-[11px] font-mono px-2 py-0.5 rounded bg-white border border-emerald-200 text-emerald-800"
                              >
                                {ref}
                              </span>
                            ))}
                          </div>
                        </>
                      ) : (
                        <p className="text-xs text-[#5B6B7A]">
                          Status: <span className="font-mono font-bold">perlu_data</span> — belum ada ringkasan mingguan bukti-terikat di <code className="font-mono">planner_manager_weekly_briefs</code>.
                        </p>
                      )}
                    </div>
                  </div>
                </section>

                {/* Baris 2: Audit Aksi & Undo 7 Hari Penuh */}
                <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-6 rounded-2xl border border-[#E5EAE8] bg-white p-4 sm:p-5 shadow-sm space-y-3 text-[#0F172A]">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-700" />
                      <h2 className="text-base font-black text-[#0F172A]">Log Audit Tindakan Agen</h2>
                    </div>
                    {officeVm.auditLog.length === 0 ? (
                      <p className="text-xs text-[#5B6B7A] rounded-xl border border-dashed border-[#E5EAE8] p-3">
                        Belum ada catatan tindakan di <code className="font-mono">planner_agent_actions</code>.
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                        {officeVm.auditLog.slice(0, 15).map((item) => (
                          <div key={item.id} className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-3 text-xs space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[11px]">
                                  {item.agentId}
                                </span>
                                <span className="font-bold text-[#0F172A] truncate">{item.summary}</span>
                              </div>
                              <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-white border border-slate-200">
                                {item.status}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#5B6B7A]">{item.explanation}</p>
                            <div className="flex items-center justify-between text-[11px] text-[#5B6B7A]">
                              <span>Tool: <code className="font-mono">{item.toolName}</code></span>
                              <span>
                                {item.amountRupiah != null && item.amountRupiah > 0
                                  ? formatRupiah(item.amountRupiah)
                                  : formatDateTime(item.createdAt)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="lg:col-span-6 rounded-2xl border border-[#E5EAE8] bg-white p-4 sm:p-5 shadow-sm space-y-3 text-[#0F172A]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <RotateCcw className="w-4 h-4 text-sky-700" />
                        <h2 className="text-base font-black text-[#0F172A]">Mutasi Dapat Dibatalkan (Undo 7 Hari)</h2>
                      </div>
                      <span className="text-[11px] font-mono text-[#5B6B7A]">planner_reversible_actions</span>
                    </div>
                    {officeVm.reversibleUndoList.length === 0 ? (
                      <p className="text-xs text-[#5B6B7A] rounded-xl border border-dashed border-[#E5EAE8] p-3">
                        Tidak ada riwayat mutasi aktif dalam jendela pembatalan 7 hari.
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                        {officeVm.reversibleUndoList.map((u) => (
                          <div
                            key={u.id}
                            className="rounded-xl border border-sky-200 bg-sky-50/50 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div className="space-y-0.5 min-w-0">
                              <div className="font-bold text-[#0F172A]">{u.label}</div>
                              <div className="text-[11px] text-[#5B6B7A] font-mono truncate">
                                {u.entityType}:{u.entityId} · Berlaku s.d. {formatDateTime(u.expiresAt)}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={!canUndo || busyUndoId === u.id}
                              onClick={() => void undoAction(u.id)}
                              className="min-h-[34px] px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold inline-flex items-center gap-1 disabled:opacity-45 shrink-0"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              {busyUndoId === u.id ? 'Membatalkan...' : 'Batalkan (Undo)'}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>

                {/* Baris 3: Pemakaian & Biaya AI Nyata + Kebijakan Otonomi per Intent */}
                <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-6 rounded-2xl border border-[#E5EAE8] bg-white p-4 sm:p-5 shadow-sm space-y-3 text-[#0F172A]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Activity className="w-4 h-4 text-emerald-700" />
                        <h2 className="text-base font-black text-[#0F172A]">Pemakaian &amp; Biaya AI Nyata</h2>
                      </div>
                      <span className="text-[11px] font-mono text-[#5B6B7A]">ai_usage_logs</span>
                    </div>

                    {officeVm.aiUsage.status === 'perlu_data' ? (
                      <p className="text-xs text-[#5B6B7A] rounded-xl border border-dashed border-[#E5EAE8] p-3">
                        Status: <span className="font-mono font-bold">perlu_data</span> — belum ada log pemakaian LLM pada <code className="font-mono">ai_usage_logs</code>.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                          <div className="rounded-xl bg-[#F4F7F5] p-2.5 border border-[#E5EAE8]">
                            <div className="text-base font-black">{officeVm.aiUsage.logCount}</div>
                            <div className="text-[11px] text-[#5B6B7A]">Total Run</div>
                          </div>
                          <div className="rounded-xl bg-[#F4F7F5] p-2.5 border border-[#E5EAE8]">
                            <div className="text-base font-black">{officeVm.aiUsage.totalTokens.toLocaleString('id-ID')}</div>
                            <div className="text-[11px] text-[#5B6B7A]">Total Token</div>
                          </div>
                          <div className="rounded-xl bg-[#F4F7F5] p-2.5 border border-[#E5EAE8]">
                            <div className="text-base font-black">${officeVm.aiUsage.totalCostUsd.toFixed(4)}</div>
                            <div className="text-[11px] text-[#5B6B7A]">Biaya USD</div>
                          </div>
                          <div className="rounded-xl bg-[#F4F7F5] p-2.5 border border-[#E5EAE8]">
                            <div className="text-base font-black">
                              {officeVm.aiUsage.avgLatencyMs !== null ? `${officeVm.aiUsage.avgLatencyMs} ms` : '-'}
                            </div>
                            <div className="text-[11px] text-[#5B6B7A]">Rata-rata Latensi</div>
                          </div>
                        </div>

                        {officeVm.aiUsage.byModel.length > 0 && (
                          <div className="space-y-1">
                            {officeVm.aiUsage.byModel.map((m) => (
                              <div key={m.model} className="flex items-center justify-between text-xs px-3 py-1.5 rounded-lg bg-[#F8FAF9] border border-[#E5EAE8]">
                                <span className="font-mono font-semibold text-[#0F172A] truncate">{m.model}</span>
                                <span className="text-[#5B6B7A] shrink-0">
                                  {m.calls}x · {m.tokens.toLocaleString('id-ID')} tok · ${m.costUsd.toFixed(4)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="lg:col-span-6 rounded-2xl border border-[#E5EAE8] bg-white p-4 sm:p-5 shadow-sm space-y-3 text-[#0F172A]">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-base font-black text-[#0F172A]">Kebijakan Otonomi per Intent</h2>
                      <span className="text-[11px] font-mono text-[#5B6B7A]">planner_autonomy_policies</span>
                    </div>
                    {officeVm.autonomySummary.length === 0 ? (
                      <p className="text-xs text-[#5B6B7A] rounded-xl border border-dashed border-[#E5EAE8] p-3">
                        Semua intent memakai standar aman bawaan: <strong className="text-[#0F172A]">{officeVm.defaultAutonomy}</strong> (semua mutasi berupa draft sampai disetujui pemilik).
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
                        {officeVm.autonomySummary.map((pol) => (
                          <div
                            key={pol.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-2.5 text-xs"
                          >
                            <div>
                              <div className="font-mono font-bold text-[#0F172A]">{pol.intent}</div>
                              <div className="text-[11px] text-[#5B6B7A]">
                                Cap harian: {pol.daily_cap_rupiah != null ? formatRupiah(pol.daily_cap_rupiah) : 'Tidak diset'}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 font-bold text-[11px]">
                                {pol.current_level}
                              </span>
                              {pol.kill_switch_enabled && (
                                <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold text-[11px]">
                                  Dimatikan
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              </div>
            )}
          </>
        )}
      </div>

      {activeAgentObj && (
        <AgentDrawer
          agent={activeAgentObj}
          runtime={runtime[activeAgentObj.id]}
          systemActive={systemActive}
          tab={agentTab}
          onTab={setAgentTab}
          onClose={() => setSelectedAgent(null)}
          decision={visibleDecisions.find((d) => d.agentId === activeAgentObj.id)}
          onApprove={handleApprove}
          onReject={handleReject}
          onCommand={(id) => openDashboardChat(`Arahan untuk ${id.toUpperCase()}: `)}
          onToggleOnline={(id, online) => {
            void toggleAgentPause(hqAgentToCoreAgent(id), !online);
          }}
          onChangeAutonomy={(next) => {
            void changeAutonomy(next);
          }}
          onOpenModule={(moduleTab) => {
            setSelectedAgent(null);
            handleOpenModule(moduleTab);
          }}
        />
      )}

      {activeReport && (
        <ReportSheet
          report={activeReport}
          onClose={() => setReportId(null)}
          onNotify={notify}
          onOpenModule={handleOpenModule}
          onOpenSettings={() => {
            setReportId(null);
            if (isSuperAdmin) {
              navigate('/app?tab=settings&st=model_ai');
            } else {
              navigate('/app?tab=settings');
            }
          }}
        />
      )}

      <QuickExpenseModal
        open={quickExpenseOpen}
        projects={hqData?.projects ?? []}
        onClose={() => setQuickExpenseOpen(false)}
        onSubmitExpense={handleSubmitQuickExpense}
        onOpenFinanceModule={() => handleOpenModule('finance')}
      />

      <UnpaidReceivablesDrawer
        open={receivablesOpen}
        receivables={hqData?.receivables ?? []}
        onClose={() => setReceivablesOpen(false)}
        onCreateReminderTask={(item) => {
          const undoId = `local-recv-${item.id}-${Date.now()}`;
          setLocalUndoItems((prev) => [
            {
              id: undoId,
              kind: 'reversible_undo',
              actionType: 'bon_review',
              label: `Tugas tagih disiapkan: ${item.debtor_name}`,
              entityType: 'receivable_reminder',
              entityId: item.id,
              createdAt: new Date().toISOString(),
              expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
            },
            ...prev,
          ]);
          appendLog(
            'cs',
            `Menyiapkan pengingat tagihan ${item.debtor_name} (${formatHonestIdr(item.remaining_amount, { exact: true })}) tanpa mengirim pesan`,
            'done',
          );
          notify(
            'Tugas tagih dibuat',
            `Pengingat untuk ${item.debtor_name} dicatat (tidak mengirim pesan otomatis).`,
            'success',
          );
        }}
        onMarkNeedsReview={(item) => {
          notify(
            'Ditandai untuk diperiksa',
            `Catatan "${item.debtor_name}" ditandai untuk dicek di Keuangan karena mirip belanja/internal.`,
            'info',
          );
        }}
        onOpenFinanceModule={() => handleOpenModule('finance')}
      />

      <RapikanBisnisWizard
        open={cleanupWizardOpen}
        initialSnapshot={cleanupSnapshot}
        actorUserId={userId || 'owner'}
        onClose={() => setCleanupWizardOpen(false)}
        onCompletedRun={({ scoreBefore, scoreAfter, itemCount }) => {
          appendLog(
            'gm',
            `Merapikan ${itemCount} data usaha (Skor Kerapian ${scoreBefore} -> ${scoreAfter}/100)`,
            'done',
          );
          notify(
            'Data dirapikan dengan aman',
            `Skor kerapian naik dari ${scoreBefore} menjadi ${scoreAfter}/100 (0 penghapusan, bisa dibatalkan).`,
            'success',
          );
        }}
        onUndoneRun={({ scoreRestored }) => {
          appendLog('gm', `Membatalkan perapian data (skor kembali ${scoreRestored}/100)`, 'info');
          notify(
            'Perubahan perapian dibatalkan',
            `Data dikembalikan seperti semula (skor ${scoreRestored}/100).`,
            'info',
          );
        }}
      />

      <DataQuickPopover
        data={quickPopover}
        onClose={() => setQuickPopover(null)}
      />

      <ToastStack
        toasts={toasts}
        onDismiss={(id) =>
          setToasts((prev) => prev.filter((t) => t.id !== id))
        }
      />
    </div>
  );
}
