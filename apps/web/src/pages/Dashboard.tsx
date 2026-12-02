import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, GitCompareArrows, Plus, RefreshCw, X } from 'lucide-react';
import { useAppStore, type Project } from '../store/appStore';
import { showToast } from '../store/uiStore';
import {
  acknowledgeProactiveReminder,
  approveOrRejectAgentAction,
  approveOrRejectBonRequest,
  fetchAgentOfficeRawData,
  loadAgentSopConfig,
  loadChecklistOverrides,
  loadCustomAgentTodos,
  saveAgentGovernanceSettings,
  saveAgentSopConfig,
  saveChecklistOverrides,
  saveCustomAgentTodos,
  type ExtendedAgentOfficeRawData,
} from '../services/agentOfficeService';
import {
  buildAgentOfficeSnapshot,
  type AgentActionDraftRow,
  type AppWideReportModel,
  type AutonomyLevel,
} from '../lib/dashboard/agentOfficeModel';
import {
  buildCoreAgentsOverview,
  buildDefaultSopConfig,
  statusBadgeMeta,
  type AgentChecklistItem,
  type CoreAgentId,
  type CoreAgentStatus,
  type OrgAgentSopConfig,
} from '../lib/dashboard/coreAgentsModel';
import { matchesDashboardHealthFilter } from '../lib/dashboard/dashboardHelpers';
import DashboardAiCommandHero from '../components/dashboard/DashboardAiCommandHero';
import CoreAgentCardsGrid, { nextStatus } from '../components/dashboard/CoreAgentCardsGrid';
import AgentSopDetailDrawer, {
  type AgentDetailTab,
} from '../components/dashboard/AgentSopDetailDrawer';
import ActiveControlCenter from '../components/dashboard/ActiveControlCenter';
import AppWideReportsHub from '../components/dashboard/AppWideReportsHub';
import { HealthChips, HealthPill, ListCard, ToolRow } from '../components/common';
import type { HealthFilterType } from '../components/common/HealthChips';
import {
  StudioBadge,
  StudioButton,
  StudioCard,
  StudioEyebrow,
} from '../components/ui/StudioPrimitives';
import ProjectTransactionModals, {
  type ModalKind,
} from '../components/projects/v2/ProjectTransactionModals';
import { PROJECT_THRESHOLDS } from '../lib/projectThresholds';
import { STATUS_LABEL } from '../utils/projectUi';
import { cn } from '../utils/cn';

function formatCompact(num: number): string {
  const abs = Math.abs(num);
  if (abs >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(1)}M`;
  if (abs >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}jt`;
  if (abs >= 1_000) return `${(num / 1_000).toFixed(0)}rb`;
  return String(num);
}

const EMPTY_RAW: ExtendedAgentOfficeRawData = {
  projects: [],
  stats: {
    totalProjects: 0,
    activeProjects: 0,
    totalBudget: 0,
    totalSpent: 0,
    atRisk: 0,
    avgProgress: 0,
  },
  attendance: { present: 0, working: 0, checkedOut: 0, absent: 0, total: 0 },
  cashflow30d: [],
  financeTotals: { totalInflow: 0, totalOutflow: 0, netCash: 0 },
  recentLogs: [],
  pendingBons: [],
  todos: [],
  estimations: [],
  pricelist: [],
  analysisSnapshot: null,
  governance: {
    killSwitch: false,
    autonomy: 'L1',
    runsToday: 0,
    tokensToday: 0,
    dailyRunLimit: 100,
  },
  agentReports: [],
  agentActions: [],
  agentRuns: [],
  financeReminders: [],
  proactiveAuditLogs: [],
  demoActive: false,
  members: [],
  absentMemberNames: [],
};

export default function Dashboard({
  onOpenProject,
}: {
  onOpenProject?: (id: string) => void;
}) {
  const navigate = useNavigate();
  const {
    user,
    projects,
    todos,
    transactions,
    tenant,
    isDemoMode,
    setActiveTab,
    setCommandModalOpen,
    setCommandPrefill,
    refreshData,
  } = useAppStore();

  const demoActive = isDemoMode || tenant?.id === 'demo';
  const orgKey = tenant?.id || (demoActive ? 'demo' : '');
  const canCreate = user?.role === 'owner' || user?.role === 'manager';
  const canEditGovernance = user?.role === 'owner' || demoActive;

  const firstActive = useMemo(
    () => projects.find(p => p.status === 'active') || projects[0],
    [projects],
  );

  const [rawData, setRawData] = useState<ExtendedAgentOfficeRawData>(() => ({
    ...EMPTY_RAW,
    projects,
    demoActive,
  }));
  const [sopConfig, setSopConfig] = useState<OrgAgentSopConfig>(() =>
    buildDefaultSopConfig([], demoActive),
  );
  const [checklistOverrides, setChecklistOverrides] = useState<Record<string, CoreAgentStatus>>(() =>
    loadChecklistOverrides(orgKey),
  );
  const [customTodosByAgent, setCustomTodosByAgent] = useState<
    Partial<Record<CoreAgentId, AgentChecklistItem[]>>
  >(() => loadCustomAgentTodos(orgKey));

  const [officeLoading, setOfficeLoading] = useState(false);
  const [governanceBusy, setGovernanceBusy] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

  // Drill-down drawers
  const [drawerAgentId, setDrawerAgentId] = useState<CoreAgentId | null>(null);
  const [drawerTab, setDrawerTab] = useState<AgentDetailTab>('checklist');
  const [selectedReportId, setSelectedReportId] = useState<AppWideReportModel['id'] | null>(null);

  // Portfolio Filter & Modals
  const [healthFilter, setHealthFilter] = useState<HealthFilterType>('all');
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(6);
  const [txModal, setTxModal] = useState<{
    open: boolean;
    kind: ModalKind;
    project: Project | null;
  }>({ open: false, kind: null, project: null });
  const [logModalProj, setLogModalProj] = useState<Project | null>(null);
  const [logText, setLogText] = useState('');

  const navigateToTab = useCallback(
    (tab: string) => {
      if (tab === 'rab') {
        setActiveTab('rab');
        navigate('/app/rab');
        return;
      }
      setActiveTab(tab);
      navigate(`/app?tab=${tab}`);
    },
    [setActiveTab, navigate],
  );

  const openGmWithPrompt = useCallback(
    (prompt?: string) => {
      try {
        localStorage.setItem('froyek_ai_mode', 'manager');
        localStorage.setItem('monefyi_ai_mode', 'manager');
      } catch {
        /* ignore */
      }
      if (prompt) setCommandPrefill(prompt);
      setCommandModalOpen(true);
    },
    [setCommandPrefill, setCommandModalOpen],
  );

  const loadOffice = useCallback(async () => {
    if (!orgKey) return;
    setOfficeLoading(true);
    try {
      const next = await fetchAgentOfficeRawData({
        orgId: orgKey,
        orgName: tenant?.name,
        demoActive,
        projects,
        transactions,
        todos,
        firstActiveProjectId: firstActive?.id,
      });
      setRawData(next);
      const loadedSop = await loadAgentSopConfig(orgKey, next.members, demoActive);
      setSopConfig(loadedSop);
      setChecklistOverrides(loadChecklistOverrides(orgKey));
      setCustomTodosByAgent(loadCustomAgentTodos(orgKey));
    } catch (err) {
      console.error('Gagal memuat monitor Dashboard:', err);
    } finally {
      setOfficeLoading(false);
    }
  }, [orgKey, tenant?.name, demoActive, projects, transactions, todos, firstActive?.id]);

  useEffect(() => {
    void loadOffice();
  }, [loadOffice]);

  const officeSnapshot = useMemo(() => buildAgentOfficeSnapshot(rawData), [rawData]);

  const coreOverview = useMemo(
    () =>
      buildCoreAgentsOverview({
        ...rawData,
        sopConfig,
        checklistOverrides,
        customTodosByAgent,
      }),
    [rawData, sopConfig, checklistOverrides, customTodosByAgent],
  );

  const drawerAgent = useMemo(
    () => coreOverview.agents.find(a => a.id === drawerAgentId) ?? null,
    [coreOverview.agents, drawerAgentId],
  );

  const drawerQueueItems = useMemo(() => {
    if (!drawerAgentId) return [];
    if (drawerAgentId === 'hr') {
      return officeSnapshot.controlQueue.filter(q => q.division === 'hr');
    }
    if (drawerAgentId === 'finance') {
      return officeSnapshot.controlQueue.filter(q => q.division === 'finance');
    }
    return officeSnapshot.controlQueue.filter(
      q => q.division === 'project' || q.division === 'estimator',
    );
  }, [officeSnapshot.controlQueue, drawerAgentId]);

  const selectedReport = useMemo(
    () => officeSnapshot.appReports.find(r => r.id === selectedReportId) ?? null,
    [officeSnapshot.appReports, selectedReportId],
  );

  // Checklist interactions
  const handleCycleChecklistStatus = (
    _agentId: CoreAgentId,
    itemId: string,
    currentStatus: CoreAgentStatus,
  ) => {
    const nxt = nextStatus(currentStatus);
    const updated = { ...checklistOverrides, [itemId]: nxt };
    setChecklistOverrides(updated);
    if (orgKey) saveChecklistOverrides(orgKey, updated);
  };

  const handleAddCustomTodo = (
    agentId: CoreAgentId,
    title: string,
    collaborationTag?: string,
  ) => {
    const newItem: AgentChecklistItem = {
      id: `custom-todo-${Date.now()}`,
      title,
      detail: 'Tugas tambahan yang ditetapkan langsung oleh User di Dashboard.',
      status: 'waiting',
      collaborationTag,
      autoDerived: false,
      promptHint: title,
    };
    const nextMap: Partial<Record<CoreAgentId, AgentChecklistItem[]>> = {
      ...customTodosByAgent,
      [agentId]: [...(customTodosByAgent[agentId] || []), newItem],
    };
    setCustomTodosByAgent(nextMap);
    if (orgKey) saveCustomAgentTodos(orgKey, nextMap);
    showToast('Tugas ditambahkan ke checklist agent', 'success');
  };

  const handleRemoveCustomTodo = (agentId: CoreAgentId, itemId: string) => {
    const nextMap: Partial<Record<CoreAgentId, AgentChecklistItem[]>> = {
      ...customTodosByAgent,
      [agentId]: (customTodosByAgent[agentId] || []).filter(t => t.id !== itemId),
    };
    setCustomTodosByAgent(nextMap);
    if (orgKey) saveCustomAgentTodos(orgKey, nextMap);
  };

  const handleSaveSopConfig = async (
    agentId: CoreAgentId,
    nextSlice: OrgAgentSopConfig[CoreAgentId],
  ) => {
    const nextConfig: OrgAgentSopConfig = {
      ...sopConfig,
      [agentId]: nextSlice,
    };
    setSopConfig(nextConfig);
    const res = await saveAgentSopConfig(orgKey, nextConfig, demoActive);
    showToast(
      res.syncedRemote
        ? 'Setting SOP & PIC koordinasi tersimpan ke organisasi'
        : 'Setting SOP & PIC koordinasi tersimpan',
      'success',
    );
  };

  // Governance & Control Queue actions
  const handleToggleKillSwitch = async (nextKillSwitch: boolean) => {
    if (!canEditGovernance) {
      showToast('Hanya Owner yang dapat menjeda atau menyalakan mesin agen', 'info');
      return;
    }
    if (demoActive) {
      setRawData(prev => ({
        ...prev,
        governance: { ...prev.governance, killSwitch: nextKillSwitch },
      }));
      showToast(
        nextKillSwitch ? 'Simulasi: Mesin agen dijeda sementara' : 'Simulasi: Mesin agen aktif',
        'info',
      );
      return;
    }
    if (!tenant?.id) return;
    setGovernanceBusy(true);
    const res = await saveAgentGovernanceSettings(tenant.id, { kill_switch: nextKillSwitch });
    setGovernanceBusy(false);
    if (!res.ok) {
      showToast(res.error || 'Gagal mengubah saklar agen', 'error');
      return;
    }
    setRawData(prev => ({
      ...prev,
      governance: { ...prev.governance, killSwitch: nextKillSwitch },
    }));
    showToast(nextKillSwitch ? 'Mesin agen dijeda' : 'Mesin agen aktif kembali', 'success');
  };

  const handleChangeAutonomy = async (level: AutonomyLevel) => {
    if (!canEditGovernance) {
      showToast('Hanya Owner yang dapat mengubah tingkat otonomi agen', 'info');
      return;
    }
    if (demoActive) {
      setRawData(prev => ({
        ...prev,
        governance: { ...prev.governance, autonomy: level },
      }));
      showToast(`Simulasi: Tingkat otonomi diubah ke ${level}`, 'info');
      return;
    }
    if (!tenant?.id) return;
    setGovernanceBusy(true);
    const res = await saveAgentGovernanceSettings(tenant.id, { autonomy: level });
    setGovernanceBusy(false);
    if (!res.ok) {
      showToast(res.error || 'Gagal menyimpan tingkat otonomi', 'error');
      return;
    }
    setRawData(prev => ({
      ...prev,
      governance: { ...prev.governance, autonomy: level },
    }));
    showToast(`Tingkat otonomi diperbarui ke ${level}`, 'success');
  };

  const handleActionDecision = async (
    item: AgentActionDraftRow,
    decision: 'approved' | 'rejected',
  ) => {
    if (demoActive || item.id.startsWith('demo-')) {
      setRawData(prev => ({
        ...prev,
        agentActions: (prev.agentActions.length ? prev.agentActions : [item]).map(a =>
          a.id === item.id ? { ...a, status: decision } : a,
        ),
      }));
      showToast(
        decision === 'approved'
          ? 'Simulasi: Draf aksi agen disetujui'
          : 'Simulasi: Draf aksi agen ditolak',
        'info',
      );
      return;
    }
    if (!user?.id || !tenant?.id) return;
    setBusyItemId(item.id);
    const res = await approveOrRejectAgentAction({
      item,
      decision,
      userId: user.id,
      orgId: tenant.id,
      projects,
      onNavigate: p => navigate(p),
      onRefreshProjects: async () => {
        await refreshData();
      },
    });
    setBusyItemId(null);
    if (!res.ok) {
      showToast(res.message, 'error');
      return;
    }
    setRawData(prev => ({
      ...prev,
      agentActions: prev.agentActions.map(a =>
        a.id === item.id ? { ...a, status: decision } : a,
      ),
    }));
    showToast(res.message, decision === 'approved' ? 'success' : 'info');
  };

  const handleBonDecision = async (bonId: string, decision: 'approved' | 'rejected') => {
    if (demoActive) {
      setRawData(prev => ({
        ...prev,
        pendingBons: prev.pendingBons.filter(b => b.id !== bonId),
      }));
      showToast(`Simulasi: Kasbon ${decision === 'approved' ? 'disetujui' : 'ditolak'}`, 'info');
      return;
    }
    if (!user?.id) return;
    setBusyItemId(bonId);
    const res = await approveOrRejectBonRequest({
      bonId,
      decision,
      reviewerId: user.id,
    });
    setBusyItemId(null);
    if (!res.ok) {
      showToast(res.message, 'error');
      return;
    }
    setRawData(prev => ({
      ...prev,
      pendingBons: prev.pendingBons.filter(b => b.id !== bonId),
    }));
    showToast(res.message, decision === 'approved' ? 'success' : 'info');
  };

  const handleAcknowledgeReminder = async (reminderId: string) => {
    if (demoActive) {
      setRawData(prev => ({
        ...prev,
        financeReminders: prev.financeReminders.filter(r => r.id !== reminderId),
      }));
      showToast('Pengingat ditandai ditinjau (mode demo)', 'info');
      return;
    }
    setBusyItemId(reminderId);
    const res = await acknowledgeProactiveReminder(reminderId);
    setBusyItemId(null);
    if (!res.ok) {
      showToast(res.message, 'error');
      return;
    }
    setRawData(prev => ({
      ...prev,
      financeReminders: prev.financeReminders.filter(r => r.id !== reminderId),
    }));
    showToast(res.message, 'success');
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
      setRawData(prev => ({
        ...prev,
        recentLogs: [
          { description: logText.trim(), date: new Date().toISOString().slice(0, 10) },
          ...prev.recentLogs,
        ],
      }));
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
      showToast('Log harian lapangan tersimpan', 'success');
      void loadOffice();
    } catch (err) {
      console.error(err);
      showToast('Gagal menyimpan log harian', 'error');
    }
  };

  // Portfolio filters
  const onTrackCount = projects.filter(p => p.health_status === 'on_track').length;
  const atRiskCount = projects.filter(p => p.health_status === 'at_risk').length;
  const behindCount = projects.filter(p => p.health_status === 'behind').length;

  const filteredProjects = useMemo(() => {
    return projects
      .filter(p => p.status !== 'archived')
      .filter(p => {
        if (!matchesDashboardHealthFilter(p.health_status, healthFilter)) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          if (
            !p.name.toLowerCase().includes(q) &&
            !p.client_name?.toLowerCase().includes(q) &&
            !p.code?.toLowerCase().includes(q)
          ) {
            return false;
          }
        }
        return true;
      });
  }, [projects, healthFilter, search]);

  const displayedProjects = filteredProjects.slice(0, visibleCount);
  const remainingCount = filteredProjects.length - visibleCount;

  const financeAgent = coreOverview.agents.find(a => a.id === 'finance');

  return (
    <div className="min-h-full pb-28 md:pb-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-5 sm:space-y-6">
        {/* TOP HEADER + REFRESH */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <StudioEyebrow tone="muted" dash>
              FROYEK · RUANG KENDALI KANTOR
            </StudioEyebrow>
            <p className="text-[12px] text-[#5B6B7A] mt-0.5 tabular-nums">
              {tenant?.name || 'Workspace'} ·{' '}
              {new Date().toLocaleDateString('id-ID', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadOffice()}
            disabled={officeLoading}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl border border-[#E5EAE8] bg-white hover:bg-[#F8FAF9] text-[11.5px] font-semibold text-[#5B6B7A] transition-colors disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${officeLoading ? 'animate-spin text-[#157F5F]' : ''}`} />
            <span>{officeLoading ? 'Menyinkronkan...' : 'Segarkan Data'}</span>
          </button>
        </div>

        {/* 2A. TOP CARD GAYA RAB: INPUT PERINTAH AI & PARSER */}
        <DashboardAiCommandHero
          governance={officeSnapshot.governance}
          estimations={rawData.estimations}
          members={rawData.members}
          absentMemberNames={rawData.absentMemberNames}
          omzetLabel={financeAgent?.bigNumber || 'Rp 0'}
          onSearchProjectsFilter={q => {
            setSearch(q);
            if (q) setSearchOpen(true);
          }}
          onOpenProject={handleOpenProject}
          onNavigateTab={navigateToTab}
          onOpenGmModal={prefill => openGmWithPrompt(prefill)}
          onRefreshOffice={loadOffice}
        />

        {/* 2B. 3 CARD AGENT UTAMA (PROJECT MANAGER, FINANCE, HRD) */}
        <CoreAgentCardsGrid
          agents={coreOverview.agents}
          selectedAgentId={drawerAgentId}
          onOpenDetail={(agentId, tab = 'checklist') => {
            setDrawerTab(tab);
            setDrawerAgentId(agentId);
          }}
          onCycleChecklistStatus={handleCycleChecklistStatus}
        />

        {/* 2D. STRIP KOLABORASI ANTAR-AGEN */}
        <StudioCard className="p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <StudioEyebrow tone="ai" dash>
                Orkestrasi &amp; Kolaborasi Antar-Agen
              </StudioEyebrow>
              <h2 className="text-[15.5px] sm:text-[16.5px] font-extrabold tracking-[-0.02em] text-[#162B23] mt-0.5">
                Alur Kerja Terhubung Lintas Bidang
              </h2>
            </div>
            <StudioBadge tone="violet">Sinkron Real-Time</StudioBadge>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {coreOverview.collaborations.map((col, idx) => {
              const badge = statusBadgeMeta(col.status);
              const targetAgent: CoreAgentId =
                idx === 0 ? 'hr' : idx === 1 ? 'project' : 'finance';
              return (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => {
                    setDrawerTab('checklist');
                    setDrawerAgentId(targetAgent);
                  }}
                  className="text-left rounded-[14px] border border-[#E5EAE8] hover:border-[#C9D9CC] bg-[#FBFDFC] hover:bg-white p-3.5 space-y-2 transition-all"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-[#6D28D9]">
                      <GitCompareArrows className="w-3.5 h-3.5" />
                      <span>
                        {col.from} <ArrowRight className="inline w-2.5 h-2.5" /> {col.to}
                      </span>
                    </span>
                    <StudioBadge tone={badge.tone}>{badge.label}</StudioBadge>
                  </div>
                  <div className="text-[12.5px] font-bold text-[#162B23]">{col.title}</div>
                  <p className="text-[11px] text-[#5B6B7A] leading-relaxed">{col.detail}</p>
                </button>
              );
            })}
          </div>
        </StudioCard>

        {/* 2D. SPLIT DECK: PUSAT KENDALI AKTIF + LAPORAN KESELURUHAN APLIKASI */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5">
            <ActiveControlCenter
              governance={officeSnapshot.governance}
              canEditGovernance={canEditGovernance}
              governanceBusy={governanceBusy}
              controlQueue={officeSnapshot.controlQueue}
              busyItemId={busyItemId}
              onToggleKillSwitch={v => void handleToggleKillSwitch(v)}
              onChangeAutonomy={lvl => void handleChangeAutonomy(lvl)}
              onApproveAction={act => void handleActionDecision(act, 'approved')}
              onRejectAction={act => void handleActionDecision(act, 'rejected')}
              onDecideBon={(id, dec) => void handleBonDecision(id, dec)}
              onAcknowledgeReminder={id => void handleAcknowledgeReminder(id)}
              onOpenProject={handleOpenProject}
              onNavigateModule={navigateToTab}
              onOpenGmCommand={() => openGmWithPrompt()}
            />
          </div>

          <div className="lg:col-span-7">
            <AppWideReportsHub
              reports={officeSnapshot.appReports}
              cashflow30d={officeSnapshot.cashflow30d}
              recentLogs={officeSnapshot.recentLogs}
              selectedReport={selectedReport}
              onSelectReport={rep => setSelectedReportId(rep?.id ?? null)}
              onNavigateModule={navigateToTab}
            />
          </div>
        </div>

        {/* 2D. PORTOFOLIO PROYEK OPERASIONAL & AKSI CEPAT LAPANGAN */}
        <StudioCard className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <StudioEyebrow tone="muted" dash>
                Operasional Proyek Aktif
              </StudioEyebrow>
              <div className="flex flex-wrap items-center gap-2 mt-0.5">
                <h2 className="text-[16px] sm:text-[17px] font-extrabold tracking-[-0.025em] text-[#162B23]">
                  Portofolio Proyek &amp; Aksi Cepat Lapangan
                </h2>
                <StudioBadge tone="neutral" className="tabular-nums">
                  {filteredProjects.length} proyek
                </StudioBadge>
              </div>
            </div>

            {canCreate && (
              <StudioButton size="sm" onClick={() => navigateToTab('projects')}>
                <Plus className="w-3.5 h-3.5" />
                <span>Kelola / Buat Proyek</span>
              </StudioButton>
            )}
          </div>

          <HealthChips
            counts={{
              onTrack: onTrackCount,
              atRisk: atRiskCount,
              behind: behindCount,
            }}
            activeFilter={healthFilter}
            onSelectFilter={setHealthFilter}
          />

          <ToolRow
            title={
              healthFilter === 'attention' ||
              healthFilter === 'at_risk' ||
              healthFilter === 'behind'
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

          {displayedProjects.length === 0 ? (
            <div className="rounded-[14px] border border-dashed border-[#D7E1DC] bg-[#FBFDFC] p-6 text-center text-[13px] text-[#5B6B7A]">
              Tidak ada proyek yang cocok dengan filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {displayedProjects.map(proj => {
                const budgetPlanned = proj.total_budget_planned || 0;
                const budgetSpent = proj.spent_amount || 0;
                const budgetPct = budgetPlanned > 0 ? (budgetSpent / budgetPlanned) * 100 : 0;
                const isOver = budgetPct > PROJECT_THRESHOLDS.budgetOverPercent;
                const isNear = budgetPct > PROJECT_THRESHOLDS.budgetWarningPercent;

                const stripColor =
                  proj.health_status === 'behind'
                    ? '#EF4444'
                    : proj.health_status === 'at_risk'
                      ? '#F59E0B'
                      : '#10B981';

                const barColor = isOver ? '#EF4444' : isNear ? '#F59E0B' : '#157F5F';

                return (
                  <ListCard
                    key={proj.id}
                    id={proj.id}
                    indicatorColor={stripColor}
                    title={proj.name}
                    subtitle={`${proj.client_name || 'Klien'} · ${proj.location || 'Lokasi'}`}
                    pill={<HealthPill status={proj.health_status} />}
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
              })}
            </div>
          )}

          {remainingCount > 0 && (
            <button
              type="button"
              onClick={() => setVisibleCount(prev => prev + 6)}
              className={cn(
                'w-full h-11 rounded-xl border border-dashed border-[#A7D7C6] bg-[#FBFDFC] hover:bg-[#EAF7F1]',
                'text-[#0D6B50] font-bold text-xs flex items-center justify-center transition-colors',
              )}
            >
              Tampilkan {remainingCount} proyek lainnya
            </button>
          )}
        </StudioCard>
      </div>

      {/* 2C. DRAWER DETAIL + SETTING SOP AGENT */}
      <AgentSopDetailDrawer
        agent={drawerAgent}
        initialTab={drawerTab}
        members={rawData.members}
        demoActive={demoActive}
        sopConfig={sopConfig}
        agentQueueItems={drawerQueueItems}
        busyActionId={busyItemId}
        onClose={() => setDrawerAgentId(null)}
        onCycleChecklistStatus={handleCycleChecklistStatus}
        onAddCustomTodo={handleAddCustomTodo}
        onRemoveCustomTodo={handleRemoveCustomTodo}
        onSaveSopConfig={handleSaveSopConfig}
        onApproveAction={act => void handleActionDecision(act, 'approved')}
        onRejectAction={act => void handleActionDecision(act, 'rejected')}
        onDecideBon={(id, dec) => void handleBonDecision(id, dec)}
        onAcknowledgeReminder={id => void handleAcknowledgeReminder(id)}
        onRunAgentPrompt={prompt => openGmWithPrompt(prompt)}
        onNavigateModule={navigateToTab}
      />

      {/* Quick Cost Realization Modal */}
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
            void loadOffice();
          }}
        />
      )}

      {/* Quick Daily Log Modal */}
      {logModalProj && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/45 backdrop-blur-[2px]">
          <div className="bg-white border border-[#E5EAE8] rounded-[18px] w-full max-w-sm p-4 space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-[#162B23]">Log Harian: {logModalProj.name}</h3>
              <button
                type="button"
                onClick={() => setLogModalProj(null)}
                aria-label="Tutup"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#5B6B7A] hover:bg-[#F4F7F5]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              value={logText}
              onChange={e => setLogText(e.target.value)}
              placeholder="Catat aktivitas atau progres hari ini..."
              rows={3}
              className="w-full p-3 rounded-xl border border-[#E5EAE8] text-sm outline-none focus:border-[#157F5F]"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setLogModalProj(null)}
                className="flex-1 h-11 rounded-xl border border-[#E5EAE8] font-semibold text-xs text-[#0F172A] hover:bg-[#F8FAF9]"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveQuickLog}
                disabled={!logText.trim()}
                className="flex-1 h-11 rounded-xl bg-[#157F5F] hover:bg-[#11694F] text-white font-bold text-xs disabled:opacity-50"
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
