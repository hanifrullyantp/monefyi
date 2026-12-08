import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Bot,
  Check,
  ChevronRight,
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
  Sparkles,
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
import NotificationAiCard, {
  type HealthSubCardKey,
} from '../components/dashboard/orchestrator/NotificationAiCard';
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
import {
  KendaliSection,
  type CashflowFocusKey,
} from '../components/dashboard/futuristic/Workspace';
import { DOMAIN_LABELS } from '@agent-core/businessAuditor';
import { UnpaidReceivablesDrawer } from '../components/dashboard/UnpaidReceivablesDrawer';
import { AgentOfficePanel } from '../components/dashboard/agent/AgentOfficePanel';
import { WorkItemDetailModal } from '../components/dashboard/agent/WorkItemDetailModal';
import {
  buildUnifiedWorkItems,
  computeAgentWorkSummaries,
  type AgentWorkItem,
} from '../services/workItemsService';
import OnboardingTourModal, {
  TOUR_STORAGE_KEY,
} from '../components/dashboard/OnboardingTourModal';
import { BusinessHealthSummaryCard } from '../components/dashboard/BusinessHealthSummaryCard';
import { useUiFeatureFlags } from '../lib/chat/uiFeatureFlags';
import { openChat } from '../lib/chat/openChat';
import { formatHonestIdr } from '../lib/dashboard/honestNumberFormat';
import { getOfficialAgent } from '@agent-core/officialAgents';
import { humanizeSopOrToolTitle, sanitizeOwnerText } from '../lib/agent/workItemLabels';
import type {
  DecisionActionOption,
  StructuredDecisionView,
} from '../lib/dashboard/decisionCardModel';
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
  const { flags } = useUiFeatureFlags(orgId);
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
  const [selectedWorkItem, setSelectedWorkItem] = useState<AgentWorkItem | null>(null);
  const [workItemBusy, setWorkItemBusy] = useState(false);
  const [reportId, setReportId] = useState<string | null>(null);

  const [handledIds, setHandledIds] = useState<Set<string>>(() => new Set());
  const [handledCount, setHandledCount] = useState(0);
  const [extraLogs, setExtraLogs] = useState<LogEntry[]>([]);
  const [rejectDraftId, setRejectDraftId] = useState<string | null>(null);
  const [correctionText, setCorrectionText] = useState('');
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [quickPopover, setQuickPopover] = useState<DataQuickPopoverPayload | null>(null);
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const [receivablesOpen, setReceivablesOpen] = useState(false);
  const [showAllTopRecs, setShowAllTopRecs] = useState(false);
  const [tourOpen, setTourOpen] = useState(() => {
    try {
      if (typeof window === 'undefined') return false;
      const params = new URLSearchParams(window.location.search);
      if (params.get('tour') === '0') return false;
      return !window.localStorage.getItem(TOUR_STORAGE_KEY);
    } catch {
      return false;
    }
  });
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
    decisionsLoading,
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
    realtimeConnected,
    runScan,
    snoozeActiveNotice,
    synthesizePlan,
    approveBatch,
    rejectStep,
    reviseStep,
    revisePlanVersion,
    runPlanExecution,
    runSafeClassABatch,
    undoStep,
    moveStepKanbanSafe,
    reviewLimitation,
    saveOrgAuditPolicy,
    savePlanClusterChoice,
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

  const visibleDecisions = useMemo(
    () => (hqData?.decisions ?? []).filter((d) => !handledIds.has(d.id)),
    [hqData, handledIds],
  );

  const workSummary = useMemo(() => {
    const unified = buildUnifiedWorkItems({
      orgId,
      decisions: visibleDecisions,
      inboxRows: rawData?.inboxItems ?? [],
      taskRows: rawData?.agentTasks ?? [],
      planSteps: planOverview.steps,
      notices: planOverview.notice ? [planOverview.notice] : [],
    });
    return computeAgentWorkSummaries(
      unified,
      (rawData?.pausedAgents ?? []) as ReturnType<typeof hqAgentToCoreAgent>[],
      systemActive,
    );
  }, [orgId, visibleDecisions, rawData?.inboxItems, rawData?.agentTasks, rawData?.pausedAgents, planOverview.steps, planOverview.notice, systemActive]);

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
      openChat({
        promptAwal: prefill,
        konteks: quote?.scopeLabel
          ? {
              label: quote.scopeLabel,
              routeKey: 'home',
              domain: 'umum',
              entityId: quote.scopeId,
            }
          : undefined,
      });
    },
    [],
  );

  useEffect(() => {
    if (activeView === 'chat') {
      openChat({ continueCurrentSession: true });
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
      const suffix = selectedOption ? ` (${selectedOption.label})` : '';
      appendLog(decision.agentId, `Disetujui${suffix}: ${decision.title}`, 'approve');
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
      } else if (moduleTab === 'plan') {
        openPlanPage();
      } else {
        navigate('/app?tab=home');
      }
    },
    [navigate, openPlanPage, setActiveTab],
  );

  const handleOpenAgentModule = useCallback(
    (agentId: HqAgentId) => {
      if (agentId === 'proyek' || agentId === 'cs') {
        handleOpenModule('projects');
      } else if (agentId === 'keuangan') {
        handleOpenModule('finance');
      } else if (agentId === 'hrd') {
        handleOpenModule('hr');
      } else if (agentId === 'estimator') {
        handleOpenModule('estimator');
      } else {
        openPlanPage();
      }
    },
    [handleOpenModule, openPlanPage],
  );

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
    if (!flags['ui.agentDrawer']) {
      openDashboardChat();
      return;
    }
    setSelectedAgent(id);
    setAgentTab(tab);
  };

  const handleSelectKpi = useCallback(
    (kpi: HeroKpiKey) => {
      if (!hqData) return;
      const m = hqData.heroMetrics;
      if (kpi === 'projects') {
        const activeList = hqData.projects.filter((p) => p.isActive);
        const inactiveList = hqData.projects.filter((p) => !p.isActive);
        const avgAccuracy =
          hqData.projects.length > 0
            ? Math.round(
                hqData.projects.reduce((s, p) => s + p.dataAccuracy.pct, 0) /
                  hqData.projects.length,
              )
            : 0;
        setQuickPopover({
          id: 'kpi-projects',
          eyebrow: 'Ringkasan Portofolio',
          title: 'Proyek Aktif & Kesiapan Data',
          statusLabel: `${activeList.length} aktif`,
          statusColor: '#10b981',
          rows: [
            { label: 'Proyek aktif', value: `${activeList.length} proyek`, tone: 'emerald' },
            { label: 'Tidak aktif / arsip', value: `${inactiveList.length} proyek` },
            { label: 'Progres fisik rata-rata', value: `${m.avgProgress}%`, tone: 'sky' },
            { label: 'Akurasi data rata-rata', value: `${avgAccuracy}%`, tone: avgAccuracy >= 75 ? 'emerald' : 'amber' },
          ],
          note: 'Klik salah satu baris pada kartu Proyek untuk melihat detail kelengkapan RAP, realisasi, log harian, dan absensi.',
          primaryLabel: 'Buka halaman Proyek',
          onPrimaryAction: () => {
            setQuickPopover(null);
            handleOpenModule('projects');
          },
        });
        return;
      }

      if (kpi === 'cashflow') {
        const netRp = m.inflowRp - m.outflowRp;
        const net30dRp = hqData.cashflowMeta.netRp;
        setQuickPopover({
          id: 'kpi-cashflow',
          eyebrow: 'Keuangan Kantor & Arus Kas',
          title: 'Kas Masuk, Keluar & Bersih',
          statusLabel: netRp >= 0 ? 'Surplus' : 'Defisit',
          statusColor: netRp >= 0 ? '#10b981' : '#ff8181',
          rows: [
            { label: 'Total kas masuk', value: formatCompactIdr(m.inflowRp), tone: 'emerald' },
            { label: 'Total kas keluar', value: formatCompactIdr(m.outflowRp), tone: 'sky' },
            { label: 'Arus bersih (30h)', value: formatCompactIdr(net30dRp), tone: net30dRp >= 0 ? 'emerald' : 'rose' },
            { label: 'Status data kas', value: hqData.cashflowMeta.error ? 'Perlu sinkron ulang' : hqData.cashflowMeta.hasTransactions ? 'Tersinkron' : 'Belum ada transaksi' },
          ],
          note: 'Agregasi otomatis dari penerimaan termin proyek, realisasi biaya lapangan, dan pengeluaran opex.',
          primaryLabel: 'Buka halaman Keuangan',
          onPrimaryAction: () => {
            setQuickPopover(null);
            handleOpenModule('finance');
          },
        });
        return;
      }

      if (kpi === 'hrd') {
        const pct = m.attendanceTotal > 0 ? Math.round((m.attendancePresent / m.attendanceTotal) * 100) : 0;
        const hrdAgent = hqData.agents.find((a) => a.id === 'hrd');
        setQuickPopover({
          id: 'kpi-hrd',
          eyebrow: 'SDM & Lapangan',
          title: 'Kehadiran Tim Hari Ini',
          statusLabel: `${pct}% hadir`,
          statusColor: pct >= 70 ? '#10b981' : '#f7b955',
          rows: [
            { label: 'Personel hadir', value: `${m.attendancePresent} orang`, tone: 'emerald' },
            { label: 'Total terdaftar', value: `${m.attendanceTotal} orang` },
            { label: 'Persentase kehadiran', value: `${pct}%`, tone: pct >= 70 ? 'emerald' : 'amber' },
            { label: 'Kelengkapan data HRD', value: `${hrdAgent?.progress ?? 0}%` },
          ],
          note: 'Rekap absensi harian terhubung dengan validasi lembur, kasbon pekerja, dan penggajian mingguan.',
          primaryLabel: 'Buka halaman HRD',
          onPrimaryAction: () => {
            setQuickPopover(null);
            handleOpenModule('hr');
          },
        });
        return;
      }

      setQuickPopover({
        id: 'kpi-pending',
        eyebrow: 'Aturan Prosedur & Keuangan',
        title: 'Antrean Menunggu Keputusan Anda',
        statusLabel: `${visibleDecisions.length} menunggu`,
        statusColor: visibleDecisions.length > 0 ? '#f7b955' : '#10b981',
        rows: [
          { label: 'Total antrean aktif', value: `${visibleDecisions.length} item`, tone: visibleDecisions.length > 0 ? 'amber' : 'emerald' },
          { label: 'Persetujuan prosedur agen', value: `${m.sopPendingCount} item` },
          { label: 'Draf finance / bon', value: `${m.financePendingCount} item` },
          { label: 'Dieksekusi sesi ini', value: `${handledCount} keputusan`, tone: 'emerald' },
        ],
        note: 'Angka pada header dan monitor agen selalu disinkronkan dari satu antrean persetujuan yang sama.',
        primaryLabel: 'Buka Antrean Audit & Prosedur',
        onPrimaryAction: () => {
          setQuickPopover(null);
          setDashboardView('audit');
        },
      });
    },
    [hqData, visibleDecisions.length, handledCount, handleOpenModule, setDashboardView],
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
        purchasing: { label: 'Buka halaman Pembelian & Proyek', run: () => handleOpenModule('projects') },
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
        secondaryLabel: 'Detail Rencana & Proses',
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
          {
            label: 'Akurasi data',
            value: `${project.dataAccuracy.pct}% (${project.dataAccuracy.completed}/${project.dataAccuracy.total} komponen)`,
            tone:
              project.dataAccuracy.pct >= 75
                ? 'emerald'
                : project.dataAccuracy.pct >= 50
                  ? 'amber'
                  : 'rose',
          },
          { label: 'Anggaran / Realisasi', value: `${project.budget} · ${project.spent}` },
          { label: 'Tim / PIC', value: project.crew },
        ],
        warningListTitle:
          project.dataAccuracy.missing.length > 0
            ? 'Komponen akurasi data yang masih kurang'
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

  const handleSelectHealthCard = useCallback(
    (key: HealthSubCardKey) => {
      const plan = planOverview.activePlan;
      const notice = planOverview.notice;
      const health = planOverview.health ?? plan?.analysis.healthBeforeBreakdown ?? null;
      const activeDomains =
        health?.domains?.filter((d) => d.status !== 'perlu_data' && d.score !== null) ?? [];
      const score =
        activeDomains.length > 0
          ? health?.totalScore ?? null
          : typeof notice?.healthScore === 'number'
            ? notice.healthScore
            : null;
      const findingCount =
        notice?.findingCount ?? health?.openFindingCount ?? planOverview.findings.length;
      const rupiahImpact = notice?.rupiahImpact ?? health?.totalRupiahImpact ?? 0;
      const affectedDomains =
        (notice?.affectedDomains?.length ? notice.affectedDomains : health?.affectedDomains) ?? [];
      const doneSteps = planOverview.steps.filter((s) => s.status === 'selesai').length;
      const totalSteps = planOverview.steps.length;

      if (key === 'score') {
        const domainRows = activeDomains.slice(0, 3).map((d) => ({
          label: `Bidang ${DOMAIN_LABELS[d.domain] ?? d.domain}`,
          value: `${d.score}/100`,
          tone: ((d.score ?? 0) >= 75 ? 'emerald' : (d.score ?? 0) >= 50 ? 'amber' : 'rose') as
            | 'emerald'
            | 'amber'
            | 'rose',
        }));

        setQuickPopover({
          id: 'health-score',
          eyebrow: 'Data Kerapian Bisnis',
          title: 'Analisa Nilai Data Usaha',
          statusLabel: score !== null ? `${score}/100` : 'Belum cukup data',
          statusColor: score !== null && score >= 75 ? '#10b981' : '#f7b955',
          rows: [
            {
              label: 'Skor kerapian saat ini',
              value: score !== null ? `${score}/100` : 'Belum ada data',
              tone: score !== null && score >= 75 ? 'emerald' : 'amber',
            },
            {
              label: 'Catatan perlu dirapikan',
              value: `${findingCount} hal`,
              tone: findingCount > 0 ? 'amber' : 'emerald',
            },
            ...domainRows,
          ],
          note: 'Nilai dihitung otomatis dari kelengkapan data proyek, anggaran RAP, realisasi kas/biaya, piutang, dan absensi tim tanpa mengubah data asli sebelum Anda setujui.',
          primaryLabel: 'Mulai Perbaiki Data',
          onPrimaryAction: () => {
            setQuickPopover(null);
            openPlanPage(plan?.id);
          },
          secondaryLabel: 'Buka Halaman Proyek',
          onSecondaryAction: () => {
            setQuickPopover(null);
            handleOpenModule('projects');
          },
        });
        return;
      }

      if (key === 'impact') {
        const domainNames =
          affectedDomains.length > 0
            ? affectedDomains.map((d) => DOMAIN_LABELS[d] ?? d).join(', ')
            : 'Keuangan & Proyek';

        setQuickPopover({
          id: 'health-impact',
          eyebrow: 'Analisa Dampak Keuangan',
          title: 'Catatan Perlu Dicek & Nilai Dampaknya',
          statusLabel: rupiahImpact > 0 ? formatHonestIdr(rupiahImpact) : 'Rp 0',
          statusColor: rupiahImpact > 0 ? '#ff8181' : '#10b981',
          rows: [
            {
              label: 'Nilai dampak tepat',
              value: formatHonestIdr(rupiahImpact, { exact: true }),
              tone: rupiahImpact > 0 ? 'rose' : 'emerald',
            },
            {
              label: 'Jumlah catatan terkait',
              value: `${findingCount} catatan`,
              tone: findingCount > 0 ? 'amber' : 'emerald',
            },
            {
              label: 'Bidang terdampak',
              value: domainNames,
            },
          ],
          note: 'Angka ini menjumlahkan nilai unik catatan yang perlu dicek (seperti piutang lewat jatuh tempo, realisasi biaya belum lengkap, atau proyek tanpa anggaran) tanpa hitung ganda.',
          primaryLabel: 'Buka Halaman Keuangan',
          onPrimaryAction: () => {
            setQuickPopover(null);
            handleOpenModule('finance');
          },
          secondaryLabel: 'Buka Detail Perbaikan',
          onSecondaryAction: () => {
            setQuickPopover(null);
            openPlanPage(plan?.id);
          },
        });
        return;
      }

      setQuickPopover({
        id: 'health-progress',
        eyebrow: 'Rencana Perapian Bertahap',
        title: 'Tahap Perbaikan Data Usaha',
        statusLabel:
          totalSteps > 0 ? `${doneSteps}/${totalSteps} selesai` : 'Siap disusun',
        statusColor: doneSteps > 0 ? '#10b981' : '#7cc9f2',
        rows: [
          {
            label: 'Langkah selesai',
            value: totalSteps > 0 ? `${doneSteps} dari ${totalSteps} langkah` : 'Belum dimulai',
            tone: doneSteps > 0 ? 'emerald' : 'sky',
          },
          {
            label: 'Bidang usaha terkait',
            value: `${affectedDomains.length || activeDomains.length || 0} bidang`,
          },
          {
            label: 'Versi rencana aktif',
            value: plan ? `Rencana v${plan.version}` : 'Siap dibuat otomatis',
          },
          {
            label: 'Jaminan keamanan',
            value: 'Tanpa hapus data · Bisa dibatalkan',
            tone: 'emerald',
          },
        ],
        note: 'Setiap langkah perapian ditampilkan jelas alasan serta dampaknya, tidak pernah menghapus catatan lama, dan dapat dibatalkan kapan saja.',
        primaryLabel: 'Buka Detail Perbaikan',
        onPrimaryAction: () => {
          setQuickPopover(null);
          openPlanPage(plan?.id);
        },
        secondaryLabel: 'Hasil & Pembatalan',
        onSecondaryAction: () => {
          setQuickPopover(null);
          openExecutionPage(plan?.id);
        },
      });
    },
    [handleOpenModule, openExecutionPage, openPlanPage, planOverview],
  );

  const handleSelectCashflowQuick = useCallback(
    (range: '7' | '30', focusKey: CashflowFocusKey = 'all') => {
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
      const daysCount = Math.max(1, slice.length);
      const activeDays = slice.filter(
        (d) =>
          (d.inflowRp ?? d.inflow) > 0 || (d.outflowRp ?? d.outflow) > 0,
      ).length;

      const titleByFocus: Record<CashflowFocusKey, string> = {
        all: `Ringkasan Kas ${range} Hari`,
        inflow: `Rincian Kas Masuk (${range} Hari)`,
        outflow: `Rincian Kas Keluar (${range} Hari)`,
        net: `Selisih Kas Bersih (${range} Hari)`,
      };
      const noteByFocus: Record<CashflowFocusKey, string> = {
        all: 'Mencakup penerimaan termin proyek, realisasi biaya lapangan, serta pengeluaran operasional perusahaan.',
        inflow: `Rata-rata kas masuk sekitar ${formatHonestIdr(Math.round(inRp / daysCount))}/hari dari pembayaran termin klien dan pemasukan usaha.`,
        outflow: `Rata-rata kas keluar sekitar ${formatHonestIdr(Math.round(outRp / daysCount))}/hari untuk belanja material, upah pekerja, dan biaya operasional.`,
        net:
          netRp >= 0
            ? 'Kas masuk lebih besar daripada kas keluar pada periode ini (kondisi kas surplus).'
            : 'Kas keluar lebih besar daripada kas masuk pada periode ini. Cek piutang jatuh tempo dan pengeluaran proyek di halaman Keuangan.',
      };

      setQuickPopover({
        id: `cashflow-${range}-${focusKey}`,
        eyebrow: `Arus Kas · ${range} Hari Terakhir`,
        title: titleByFocus[focusKey],
        statusLabel: netRp >= 0 ? 'Arus positif' : 'Defisit kas',
        statusColor: netRp >= 0 ? '#10b981' : '#ff8181',
        rows: [
          {
            label: `Kas masuk (${range}h)`,
            value: formatHonestIdr(inRp, { exact: true }),
            tone: 'emerald',
          },
          {
            label: `Kas keluar (${range}h)`,
            value: formatHonestIdr(outRp, { exact: true }),
            tone: 'sky',
          },
          {
            label: `Selisih bersih (${range}h)`,
            value: formatHonestIdr(netRp, { exact: true }),
            tone: netRp >= 0 ? 'emerald' : 'rose',
          },
          { label: 'Hari dengan transaksi', value: `${activeDays} dari ${slice.length} hari` },
        ],
        note: noteByFocus[focusKey],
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

  const pendingAgentIds = useMemo(() => {
    const set = new Set(visibleDecisions.map((d) => d.agentId));
    workSummary.perluAndaItems.forEach((i) => set.add(i.hqAgentId));
    return set;
  }, [visibleDecisions, workSummary.perluAndaItems]);

  void monitorCoreNode;
  void monitorHqObj;
  void nodeStateBadge;

  const topRecommendations = useMemo(() => {
    const items: Array<{
      id: string;
      title: string;
      meta: string;
      tone: 'amber' | 'sky' | 'emerald';
      onClick: () => void;
    }> = [];

    for (const d of visibleDecisions.slice(0, 3)) {
      const headline = d.title;
      const nominal =
        typeof d.exactAmountRp === 'number' && d.exactAmountRp > 0
          ? formatHonestIdr(d.exactAmountRp)
          : d.cost || (d.impact ? String(d.impact) : 'Perlu keputusan Anda');
      items.push({
        id: `dec-${d.id}`,
        title: headline,
        meta: nominal,
        tone: 'amber',
        onClick: () => {
          if (d.projectId) {
            onOpenProject(d.projectId);
          } else if (d.kind === 'finance_reminder' || d.reminderId) {
            setReceivablesOpen(true);
          } else if (d.kind === 'bon_request') {
            handleOpenModule('hr');
          } else if (d.kind === 'project_risk') {
            handleOpenModule('projects');
          } else {
            openPlanPage();
          }
        },
      });
    }

    const seenKeys = new Set<string>();
    const urgentFindings = planOverview.findings.filter(
      (f) => f.priorityTier === 'mendesak' || f.severity === 'kritis',
    );
    for (const f of urgentFindings) {
      if (items.length >= 6) break;
      const key = f.rootCauseKey || f.detector;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      items.push({
        id: `fnd-${f.id}`,
        title: f.title,
        meta:
          f.rupiahImpact > 0
            ? formatHonestIdr(f.rupiahImpact)
            : f.entityDisplayName
              ? `Periksa ${f.entityDisplayName}`
              : 'Perlu dicek',
        tone: 'sky',
        onClick: () => openPlanPage(planOverview.activePlan?.id),
      });
    }

    return items;
  }, [
    visibleDecisions,
    planOverview.findings,
    planOverview.activePlan?.id,
    onOpenProject,
    handleOpenModule,
    openPlanPage,
  ]);

  const syncBadgeLabel = demoActive
    ? 'Mode Demo · Simulasi'
    : syncStatus === 'synced'
      ? 'Supabase Live · Tersinkron'
      : syncStatus === 'syncing'
        ? 'Supabase Live · Menyinkron…'
        : syncStatus === 'error'
          ? 'Supabase Live · Error Sync'
          : `Supabase Live · Offline${pendingSyncCount > 0 ? ` (${pendingSyncCount})` : ''}`;

  const pendingBreakdownTitle = `Prosedur Agen: ${hqData?.heroMetrics.sopPendingCount ?? 0} · Draf Keuangan/Bon: ${hqData?.heroMetrics.financePendingCount ?? 0}`;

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

      <div className="relative z-10 mx-auto w-full max-w-[1380px] min-w-0 space-y-5 px-3 pt-4 pb-24 sm:px-5 sm:pt-5 sm:pb-20">
        {/* 1-Row Top Command Strip (tanpa sub-tab navigasi) */}
        <header
          data-testid="hq-top-command-bar"
          className="panel px-3 py-2 sm:px-4 sm:py-2.5"
        >
          <div className="flex flex-nowrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
              {activeView !== 'ringkasan' && (
                <button
                  type="button"
                  onClick={() => setDashboardView('ringkasan')}
                  data-testid="hq-back-summary-btn"
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-line bg-[var(--lift)] px-2 py-1 text-[11px] font-semibold text-bone transition-colors hover:border-emerald/40 hover:text-emerald"
                >
                  <ArrowLeft size={12} />
                  <span>Ringkasan</span>
                </button>
              )}
              <LiveDot color={systemActive ? '#10b981' : '#f7b955'} />
              <span
                className={cn(
                  'truncate font-mono text-[11px] font-semibold uppercase tracking-[0.11em] text-bone',
                  activeView !== 'ringkasan' && 'hidden sm:inline',
                )}
              >
                <span className="sm:hidden">Pusat AI</span>
                <span className="hidden sm:inline">PUSAT KENDALI FROYEK</span>
              </span>
              <span
                data-testid="hq-unified-sync-badge"
                className="hidden md:inline-flex shrink-0 items-center gap-1 rounded-full border border-line bg-[var(--lift)] px-2.5 py-0.5 font-mono text-[10.5px] uppercase text-mint"
              >
                {syncBadgeLabel}
              </span>
              <span
                className="hidden sm:inline-flex md:hidden shrink-0 items-center rounded-full border border-line bg-[var(--lift)] px-2 py-0.5 font-mono text-[10px] uppercase text-mint"
              >
                {demoActive ? 'Demo' : syncStatus === 'synced' ? 'Live' : 'Sync'}
              </span>
              {killLatencyMs !== null && (
                <span className="hidden xl:inline-flex shrink-0 items-center rounded-full border border-line bg-[var(--lift)] px-2 py-0.5 font-mono text-[10.5px] text-mist">
                  {killLatencyMs} ms
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {workSummary.perluAndaCount > 0 && (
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
                  title={pendingBreakdownTitle}
                  aria-label={`${workSummary.perluAndaCount} pekerjaan menunggu keputusan Anda`}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber/35 bg-amber/10 px-2 font-mono text-[11px] font-semibold text-amber hover:bg-amber/15"
                >
                  <Lock size={12} />
                  <span>{workSummary.perluAndaCount}</span>
                </button>
              )}

              {flags['ui.agentStrip'] && (
                <button
                  type="button"
                  data-testid="hq-header-monitor-btn"
                  onClick={() => setDashboardView(activeView === 'monitor' ? 'ringkasan' : 'monitor')}
                  title={activeView === 'monitor' ? 'Kembali ke Ringkasan' : 'Lihat semua agen'}
                  aria-label="Lihat semua agen"
                  className={cn(
                    'grid h-8 w-8 place-items-center rounded-lg border transition-colors',
                    activeView === 'monitor'
                      ? 'border-emerald bg-emerald text-on-accent'
                      : 'border-line bg-[var(--lift)] text-mist hover:border-emerald/40 hover:text-emerald',
                  )}
                >
                  <LayoutGrid size={14} />
                </button>
              )}

              <button
                type="button"
                disabled={refreshing}
                onClick={() => void refresh(true)}
                title="Segarkan data kantor"
                aria-label="Segarkan data kantor"
                className="grid h-8 w-8 place-items-center rounded-lg border border-line bg-[var(--lift)] text-mist transition-colors hover:border-emerald/40 hover:text-emerald disabled:opacity-50"
              >
                <RefreshCw size={13} className={cn(refreshing && 'animate-spin')} />
              </button>

              <button
                type="button"
                onClick={handleToggleTheme}
                title={theme === 'light' ? 'Mode Gelap' : 'Mode Terang'}
                aria-label={theme === 'light' ? 'Ganti ke Mode Gelap' : 'Ganti ke Mode Terang'}
                className="grid h-8 w-8 place-items-center rounded-lg border border-line bg-[var(--lift)] text-mist transition-colors hover:border-emerald/40 hover:text-emerald"
              >
                {theme === 'light' ? <Moon size={13} /> : <Sun size={13} />}
              </button>

              <div ref={actionsMenuRef} className="relative">
                <button
                  type="button"
                  data-testid="hq-actions-menu-btn"
                  aria-expanded={actionsMenuOpen}
                  aria-haspopup="menu"
                  aria-label="Menu Aksi Dashboard"
                  title="Menu Aksi & Audit"
                  onClick={() => setActionsMenuOpen((v) => !v)}
                  className="grid h-8 w-8 place-items-center rounded-lg border border-line bg-[var(--lift)] text-bone transition-colors hover:border-emerald/40 hover:text-emerald"
                >
                  <Settings size={14} />
                </button>

                {actionsMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Menu Aksi Dashboard"
                    className="force-dark overlay-dark panel modal-in absolute right-0 top-[calc(100%+6px)] z-[60] w-72 overflow-hidden rounded-xl border border-line bg-panel p-1.5 shadow-2xl"
                  >
                    <Link
                      to="/app/uji-agen"
                      role="menuitem"
                      onClick={() => setActionsMenuOpen(false)}
                      className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-[12px] text-bone transition-colors hover:bg-[var(--lift)] hover:text-emerald"
                    >
                      <span className="flex items-center gap-2">
                        <FlaskConical size={13} className="text-emerald" /> Uji Agen & Simulasi
                      </span>
                      <span className="font-mono text-[11px] text-muted">Buka</span>
                    </Link>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setActionsMenuOpen(false);
                        setDashboardView('audit');
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-[12px] text-bone transition-colors hover:bg-[var(--lift)] hover:text-emerald"
                    >
                      <span className="flex items-center gap-2">
                        <RotateCcw size={13} className="text-sky" /> Detail Audit, Brief &amp; Kuota
                      </span>
                      <span className="font-mono text-[11px] text-muted">Buka</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      disabled={killBusy || (!demoActive && !canControlKillSwitch)}
                      onClick={() => {
                        setActionsMenuOpen(false);
                        void toggleKillSwitch();
                      }}
                      className="flex w-full flex-col gap-0.5 rounded-lg px-3 py-2 text-left transition-colors hover:bg-[var(--lift)] disabled:opacity-50"
                    >
                      <span className="flex items-center justify-between gap-2 text-[12px] text-bone">
                        <span className="flex items-center gap-2">
                          {systemActive ? (
                            <Pause size={13} className="text-amber" />
                          ) : (
                            <Play size={13} className="text-emerald" />
                          )}
                          Status Agen: {systemActive ? 'Aktif' : 'Dimatikan'}
                        </span>
                        <span
                          className={cn(
                            'rounded px-1.5 py-0.5 font-mono text-[11px] uppercase',
                            systemActive
                              ? 'bg-emerald/15 text-emerald'
                              : 'bg-rose/15 text-rose',
                          )}
                        >
                          {systemActive ? 'Aktif' : 'Dijeda'}
                        </span>
                      </span>
                      <span className="pl-5 text-[11px] leading-snug text-muted">
                        {systemActive
                          ? 'Aktif berarti agen berjalan sesuai batas prosedur & tetap meminta tanda tangan Anda.'
                          : 'Dimatikan berarti seluruh eksekusi agen dijeda sementara.'}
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
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-[12px] text-bone transition-colors hover:bg-[var(--lift)] hover:text-emerald"
                      >
                        <span className="flex items-center gap-2">
                          <KeyRound size={13} className="text-mint" /> Model &amp; Kunci AI
                        </span>
                        {!openRouterStatus.configured ? (
                          <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                            Belum Diatur
                          </span>
                        ) : (
                          <span className="font-mono text-[11px] text-muted">Pengaturan</span>
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        {demoActive && (
          <div className="panel-flat px-4 py-2.5 text-xs text-mist flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong className="text-bone">Mode Demo / Simulasi:</strong> data perusahaan nyata belum dimuat. Angka pemeriksaan, antrean, dan pemakaian AI tampil apa adanya tanpa angka rekayasa.
            </span>
          </div>
        )}

        {loading || !hqData ? (
          <div className="panel grid min-h-[360px] place-items-center p-8 text-center">
            <div className="space-y-2">
              <RefreshCw
                size={22}
                className="mx-auto animate-spin text-emerald"
              />
              <p className="text-xs font-medium text-mist">
                Menyinkronkan tim 7 agen AI, obrolan &amp; data proyek…
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* VIEW: RINGKASAN HQ */}
            {activeView === 'ringkasan' && (
              <>
                <HeroSection
                  userName={userName}
                  orgName={orgDisplayName}
                  metrics={hqData.heroMetrics}
                  agents={hqData.agents}
                  projects={hqData.projects}
                  runtime={runtime}
                  systemActive={systemActive}
                  autonomy={autonomy}
                  decisions={visibleDecisions}
                  workSummaries={workSummary.byHqAgent}
                  workSummaryTotalPending={workSummary.perluAndaCount}
                  onOpenHelpTour={() => setTourOpen(true)}
                  showAgentStrip={flags['ui.agentStrip']}
                  topRecommendationsSlot={
                    topRecommendations.length > 0 ? (
                      <div
                        data-testid="top-recommendations-card"
                        className="rounded-xl border border-emerald/25 bg-emerald/5 px-3 py-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-bone">
                            <Sparkles size={13} className="text-emerald shrink-0" />
                            <span>Apa yang sebaiknya saya lakukan sekarang?</span>
                          </div>
                          {topRecommendations.length > 3 && (
                            <button
                              type="button"
                              onClick={() => setShowAllTopRecs((prev) => !prev)}
                              className="text-[11px] font-semibold text-emerald hover:underline"
                            >
                              {showAllTopRecs ? 'Ringkas' : 'Lihat lainnya'}
                            </button>
                          )}
                        </div>
                        <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                          {(showAllTopRecs
                            ? topRecommendations
                            : topRecommendations.slice(0, 3)
                          ).map((rec, idx) => (
                            <button
                              key={rec.id}
                              type="button"
                              onClick={rec.onClick}
                              className="flex min-h-[44px] items-center justify-between gap-2 rounded-lg border border-line bg-panel px-2.5 py-2 text-left transition-colors hover:border-emerald/45"
                            >
                              <div className="min-w-0">
                                <div className="truncate text-[11.5px] font-semibold text-bone">
                                  {idx + 1}. {rec.title}
                                </div>
                                <div className="truncate text-[10.5px] text-mist">
                                  {rec.meta}
                                </div>
                              </div>
                              <ChevronRight size={13} className="shrink-0 text-mist" />
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null
                  }
                  businessHealthSlot={
                    flags['ui.notifikasiAiCard'] ? (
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
                        onOpenPlanPage={openPlanPage}
                        onOpenExecutionPage={openExecutionPage}
                        onOpenGuidedWizard={() => openPlanPage()}
                        onSelectHealthCard={handleSelectHealthCard}
                        canConfigureAi={isSuperAdmin}
                        onOpenModelSettings={() => navigate('/app?tab=settings&st=model_ai')}
                      />
                    ) : (
                      <BusinessHealthSummaryCard
                        orgId={orgId}
                        rawData={rawData}
                        onScanAndFix={() => openChat({ autoStartScan: true })}
                        onAskDetail={() => openChat({ promptAwal: 'Lihat rinciannya' })}
                      />
                    )
                  }
                  onSelectAgent={(id) => openAgentDrawer(id, 'proses')}
                  onSelectProject={(proj) => handleSelectProjectQuick(proj)}
                  onSelectKpi={(kpi) => handleSelectKpi(kpi)}
                  onViewAllProjects={() => handleOpenModule('projects')}
                  onOpenCommand={() => openDashboardChat()}
                  onOpenMonitor={() => setDashboardView('monitor')}
                />

                <KendaliSection
                  agents={hqData.agents}
                  projects={hqData.projects}
                  decisions={visibleDecisions}
                  decisionsLoading={decisionsLoading}
                  reports={hqData.reports}
                  cashflow={hqData.cashflow30d}
                  cashflowMeta={hqData.cashflowMeta}
                  logs={combinedLogs}
                  auditLog={officeVm.auditLog}
                  reversibleUndoList={officeVm.reversibleUndoList}
                  canUndo={canUndo}
                  busyUndoId={busyUndoId}
                  onUndoAction={undoAction}
                  onOpenAuditDetail={() => setDashboardView('audit')}
                  onSelectQueueSummary={() => handleSelectKpi('pending')}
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
                      `Penyesuaian untuk rekomendasi "${d.title}": ${instruction}`,
                      {
                        text: `Situasi: ${d.detail}\nRekomendasi: ${d.title}\nArahan Anda: ${instruction}`,
                        scopeLabel: `Keputusan`,
                        scopeId: d.id,
                      },
                    )
                  }
                  onOpenReport={(id) => setReportId(id)}
                  onOpenAgent={(id) => handleSelectAgentQuick(id)}
                  onOpenRelatedModule={handleOpenAgentModule}
                  onExport={handleExportCsv}
                  onSelectCashflow={(range, _el, focusKey) =>
                    handleSelectCashflowQuick(range, focusKey)
                  }
                  onRetryCashflow={() => void refresh(true)}
                  onOpenFinance={() => handleOpenModule('finance')}
                />
              </>
            )}

            {/* VIEW: HALAMAN RENCANA ORKESTRATOR (D5, ditahan di belakang flag G7) */}
            {activeView === 'rencana' && (
              flags['ui.rencanaPage'] ? (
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
                  onStartNewPlan={() => {
                    void synthesizePlan().then((pid) => {
                      if (pid) openPlanPage(pid);
                    });
                  }}
                  onScanNow={() => void runScan()}
                  scanning={planScanning}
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
                  onSaveClusterChoice={savePlanClusterChoice}
                  onSaveAuditPolicy={saveOrgAuditPolicy}
                  onRunSafeClassABatch={runSafeClassABatch}
                  onNavigateRoute={(route) => navigate(route)}
                />
              ) : (
                <div className="panel p-6 text-center space-y-3">
                  <h2 className="text-base font-bold text-bone">Persetujuan &amp; Rencana kini ada di Chat AI</h2>
                  <p className="text-xs text-mist max-w-lg mx-auto">
                    Seluruh pemindaian, perbaikan aman, dan tombol persetujuan sekarang langsung muncul di dalam Chat AI Froyek agar lebih mudah digunakan.
                  </p>
                  <div className="flex justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => openChat({ fullPage: true, navigateFn: (p) => navigate(p) })}
                      className="rounded-xl bg-emerald px-4 py-2 text-xs font-semibold text-on-accent"
                    >
                      Buka Chat AI
                    </button>
                    <button
                      type="button"
                      onClick={() => setDashboardView('ringkasan')}
                      className="rounded-xl border border-line bg-panel px-4 py-2 text-xs font-medium text-mist"
                    >
                      Kembali ke Ringkasan
                    </button>
                  </div>
                </div>
              )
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
                {flags['ui.rencanaCard'] && planOverview.activePlan && (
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
                  {flags['ui.agentStrip'] && (
                    <div className="lg:col-span-7">
                      <AtomOffice3d
                        agents={hqData.agents}
                        runtime={runtime}
                        systemActive={systemActive}
                        pendingAgentIds={pendingAgentIds}
                        pendingDecisionsCount={workSummary.perluAndaCount}
                        workSummaries={workSummary.byHqAgent}
                        selectedAgentId={monitorAgentId}
                        onSelectAgent={(id) => setMonitorAgentId(id)}
                      />
                    </div>
                  )}

                  <div className={flags['ui.agentStrip'] ? 'lg:col-span-5 min-w-0' : 'lg:col-span-12 min-w-0'}>
                    {(() => {
                      const activeMonitorSpec = getOfficialAgent(monitorAgentId);
                      const monitorNode = officeVm.agents.find((a) => a.id === activeMonitorSpec.coreId);
                      const agentWorkItems = workSummary.groupedItems.filter(
                        (item) => item.agentId === activeMonitorSpec.coreId,
                      );
                      return (
                        <AgentOfficePanel
                          coreAgentId={activeMonitorSpec.coreId}
                          summary={workSummary.byAgent[activeMonitorSpec.coreId]}
                          workItems={agentWorkItems}
                          recentActions={monitorNode?.recentActions ?? []}
                          paused={Boolean(monitorNode?.paused)}
                          systemActive={systemActive}
                          autonomyLevel={officeVm.defaultAutonomy}
                          canControlPause={canControlKillSwitch}
                          demoActive={demoActive}
                          onTogglePause={(coreId, nextPaused) => {
                            if (coreId !== 'estimator') {
                              void toggleAgentPause(coreId, nextPaused);
                            }
                          }}
                          onSelectWorkItem={(item) => setSelectedWorkItem(item)}
                          onOpenDrawer={() => openAgentDrawer(activeMonitorSpec.hqId)}
                          onDiscussInChat={() =>
                            openDashboardChat(
                              `Bahas prioritas dan pekerjaan untuk ${activeMonitorSpec.name}:`,
                            )
                          }
                          onOpenRelatedModule={handleOpenModule}
                          onOpenAuditView={() => setDashboardView('audit')}
                        />
                      );
                    })()}
                  </div>
                </section>

                <section className="panel p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-bone">
                      Daftar Pekerjaan AI Terpadu
                    </h2>
                    <span className="text-xs font-medium text-mist">
                      {workSummary.perluAndaCount} perlu Anda · {workSummary.menungguGiliranCount + workSummary.sedangDikerjakanCount} berjalan · {workSummary.selesaiCount} selesai
                    </span>
                  </div>
                  {workSummary.groupedItems.length === 0 ? (
                    <p className="text-xs text-muted">
                      Belum ada pekerjaan terbuka saat ini. Anda bisa memberi perintah lewat obrolan atau memindai data usaha.
                    </p>
                  ) : (
                    <div className="grid gap-2.5 md:grid-cols-2">
                      {workSummary.groupedItems.slice(0, 8).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setSelectedWorkItem(item)}
                          className="panel-flat p-3 text-left transition-colors hover:border-emerald/45 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-emerald truncate">
                              {item.agentName} · {item.originLabel}
                            </span>
                            <span className="shrink-0 rounded-full border border-line bg-[var(--panel)] px-2 py-0.5 text-[10.5px] font-semibold text-bone">
                              {item.statusLabel}
                            </span>
                          </div>
                          <div className="text-xs font-semibold text-bone line-clamp-2">
                            {item.title}
                          </div>
                          <div className="text-[11px] text-mist truncate">{item.subtitle}</div>
                        </button>
                      ))}
                    </div>
                  )}

                  <details className="rounded-xl border border-line/70 bg-[var(--wash)] px-3 py-2 text-xs text-mist">
                    <summary className="cursor-pointer select-none font-semibold text-bone">
                      Detail teknis koordinasi internal ({officeVm.messages.length} pesan · {officeVm.tasks.length} baris antrean)
                    </summary>
                    <div className="mt-2 grid gap-3 md:grid-cols-2 pt-2 border-t border-line/50">
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold text-bone">Pesan antar agen</div>
                        {officeVm.messages.length === 0 ? (
                          <p className="text-[11px] text-muted">Belum ada catatan pesan antar agen.</p>
                        ) : (
                          <ul className="space-y-1 max-h-[160px] overflow-y-auto text-[11px]">
                            {officeVm.messages.slice(0, 6).map((m) => (
                              <li key={m.id} className="rounded border border-line/60 bg-[var(--panel)] p-2">
                                <div className="font-mono font-bold text-emerald">
                                  {m.from_agent} → {m.to_agent}
                                </div>
                                <p className="text-bone mt-0.5">{sanitizeOwnerText(m.body)}</p>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold text-bone">Antrean latar belakang</div>
                        {officeVm.tasks.length === 0 ? (
                          <p className="text-[11px] text-muted">Belum ada tugas latar belakang.</p>
                        ) : (
                          <ul className="space-y-1 max-h-[160px] overflow-y-auto text-[11px]">
                            {officeVm.tasks.slice(0, 6).map((t) => (
                              <li key={t.id} className="rounded border border-line/60 bg-[var(--panel)] p-2">
                                <div className="font-semibold text-bone truncate">
                                  {typeof t.payload?.title === 'string' && t.payload.title
                                    ? sanitizeOwnerText(t.payload.title)
                                    : humanizeSopOrToolTitle(t.sop_id || 'Tugas lapangan')}
                                </div>
                                <div className="font-mono text-[10px] text-mist">
                                  {t.assigned_agent} · {t.status}
                                </div>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  </details>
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

      {flags['ui.agentDrawer'] && activeAgentObj && (
        <AgentDrawer
          agent={activeAgentObj}
          runtime={runtime[activeAgentObj.id]}
          systemActive={systemActive}
          tab={agentTab}
          onTab={setAgentTab}
          onClose={() => setSelectedAgent(null)}
          decision={visibleDecisions.find((d) => d.agentId === activeAgentObj.id)}
          workItems={workSummary.groupedItems.filter(
            (i) => i.hqAgentId === activeAgentObj.id,
          )}
          workSummary={workSummary.byHqAgent[activeAgentObj.id]}
          realtimeConnected={realtimeConnected}
          demoActive={demoActive}
          onSelectWorkItem={(item) => setSelectedWorkItem(item)}
          onApprove={handleApprove}
          onReject={handleReject}
          onCommand={(id) => openDashboardChat(`Arahan untuk ${getOfficialAgent(id).name}: `)}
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

      <WorkItemDetailModal
        item={selectedWorkItem}
        busy={workItemBusy}
        demoActive={demoActive}
        onClose={() => setSelectedWorkItem(null)}
        onSelectChildItem={(child) => setSelectedWorkItem(child)}
        onApprove={async (item) => {
          setWorkItemBusy(true);
          try {
            if (item.decision) {
              await handleApprove(item.decision.id);
            } else if (item.planStep) {
              await approveBatch(item.planStep.planId, [item.planStep.id]);
            } else {
              notify('Disetujui', `"${item.title}" siap dijalankan agen.`, 'success');
            }
            setSelectedWorkItem(null);
          } finally {
            setWorkItemBusy(false);
          }
        }}
        onRevise={async (item, directive) => {
          setWorkItemBusy(true);
          try {
            if (item.planStep) {
              await reviseStep({
                step: item.planStep,
                directive,
                approveAfterRevise: true,
              });
              setSelectedWorkItem(null);
            } else {
              setSelectedWorkItem(null);
              openDashboardChat(`Penyesuaian untuk "${item.title}": ${directive}`, {
                text: `${item.title}\n${item.reasonText}`,
                scopeLabel: item.agentName,
                scopeId: item.id,
              });
            }
          } finally {
            setWorkItemBusy(false);
          }
        }}
        onSnooze={async (item) => {
          setWorkItemBusy(true);
          try {
            if (item.sourceTable === 'notice') {
              await snoozeActiveNotice(24);
            } else {
              notify('Ditunda 24 jam', `"${item.title}" diingatkan kembali besok.`, 'info');
            }
            setSelectedWorkItem(null);
          } finally {
            setWorkItemBusy(false);
          }
        }}
        onReject={async (item, reason) => {
          setWorkItemBusy(true);
          try {
            if (item.decision) {
              await handleReject(item.decision.id, reason);
            } else if (item.planStep) {
              await rejectStep(item.planStep.id, reason);
            } else {
              notify('Diabaikan', `"${item.title}" ditandai diabaikan (${reason}).`, 'info');
            }
            setSelectedWorkItem(null);
          } finally {
            setWorkItemBusy(false);
          }
        }}
        onAskAi={(item) => {
          setSelectedWorkItem(null);
          openDashboardChat(`Tolong jelaskan dengan sederhana mengenai pekerjaan ini: "${item.title}"`, {
            text: `${item.title}\nAlasan: ${item.reasonText}`,
            scopeLabel: item.agentName,
            scopeId: item.id,
          });
        }}
        onOpenModule={(moduleTab) => {
          setSelectedWorkItem(null);
          handleOpenModule(moduleTab);
        }}
      />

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

      <DataQuickPopover
        data={quickPopover}
        onClose={() => setQuickPopover(null)}
      />

      <UnpaidReceivablesDrawer
        open={receivablesOpen}
        receivables={hqData?.receivables ?? []}
        onClose={() => setReceivablesOpen(false)}
        onCreateReminderTask={(item) => {
          appendLog(
            'cs',
            `Menyiapkan pengingat tagihan ${item.debtor_name} (${formatHonestIdr(item.remaining_amount, { exact: true })}) tanpa mengirim pesan`,
            'done',
          );
          notify(
            'Pengingat disiapkan',
            `Tugas tagih untuk ${item.debtor_name} disimpan tanpa mengirim pesan ke pelanggan.`,
            'success',
          );
        }}
        onMarkNeedsReview={(item) => {
          appendLog(
            'keuangan',
            `Menandai catatan ${item.debtor_name} perlu dicek sebelum penagihan`,
            'info',
          );
          notify('Ditandai perlu dicek', `${item.debtor_name} masuk daftar pemeriksaan admin.`, 'info');
        }}
        onOpenFinanceModule={() => {
          setReceivablesOpen(false);
          handleOpenModule('finance');
        }}
      />

      <OnboardingTourModal
        open={tourOpen}
        onClose={() => setTourOpen(false)}
        onStartGuidedCleanup={() =>
          flags['ui.rencanaPage'] ? openPlanPage() : openChat({ autoStartScan: true })
        }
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
