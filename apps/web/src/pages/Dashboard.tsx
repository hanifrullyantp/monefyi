import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Lock,
  MessageSquare,
  Moon,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Settings,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useAppStore } from '../store/appStore';
import {
  acknowledgeProactiveReminder,
  approveOrRejectAgentAction,
  approveOrRejectBonRequest,
  fetchAgentOfficeRawData,
  loadAgentSopConfig,
  loadChecklistOverrides,
  loadCustomAgentTodos,
  saveAgentGovernanceSettings,
  type ExtendedAgentOfficeRawData,
} from '../services/hqAgentOfficeService';
import {
  decideInboxItem,
  toggleOrgAgentKillSwitch,
  undoAgentOfficeAction,
} from '../services/agentOfficeService';
import {
  getOpenRouterKeyStatus,
  sendAgentChatMessage,
  type OpenRouterStatus,
} from '../services/kantorAiService';
import { buildAgentOfficeSnapshot } from '../lib/dashboard/agentOfficeModel';
import {
  buildCoreAgentsOverview,
  buildDefaultSopConfig,
  type OrgAgentSopConfig,
} from '../lib/dashboard/coreAgentsModel';
import {
  buildFuturisticDashboardData,
  uiToAutonomyLevel,
  type AgentId,
  type AgentRuntimeMap,
  type Autonomy,
  type LogEntry,
} from '../lib/dashboard/futuristicAdapter';
import { runNeverFailPipeline } from '../lib/commandPipeline';
import { executeIntent } from '../lib/intentExecutor';
import { loadWorkItems } from '../services/workItemService';
import { HeroSection } from '../components/dashboard/futuristic/HeroSection';
import { KendaliSection } from '../components/dashboard/futuristic/Workspace';
import {
  AgentDrawer,
  CommandModal,
  ReportSheet,
  SettingsModal,
  ToastStack,
  type DrawerTab,
  type ToastItem,
  type ToastKind,
} from '../components/dashboard/futuristic/Overlays';
import { LiveDot } from '../components/dashboard/futuristic/primitives';
import { cn } from '../utils/cn';

const THEME_STORAGE_KEY = 'froyek.hq.theme';

export default function Dashboard({
  onOpenProject,
}: {
  onOpenProject: (id: string) => void;
}) {
  const navigate = useNavigate();
  const {
    user,
    tenant,
    projects,
    transactions,
    todos,
    isDemoMode,
    setActiveTab,
  } = useAppStore();

  const orgId = tenant?.id ?? 'demo';
  const orgName = tenant?.name ?? 'Intero Studio';
  const userName =
    user?.name ||
    user?.email?.split('@')[0] ||
    'Owner';

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const [rawData, setRawData] = useState<ExtendedAgentOfficeRawData | null>(null);
  const [sopConfig, setSopConfig] = useState<OrgAgentSopConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [selectedAgent, setSelectedAgent] = useState<AgentId | null>(null);
  const [agentTab, setAgentTab] = useState<DrawerTab>('proses');
  const [reportId, setReportId] = useState<string | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandTarget, setCommandTarget] = useState<AgentId | 'all'>('all');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [handledIds, setHandledIds] = useState<Set<string>>(() => new Set());
  const [handledCount, setHandledCount] = useState(0);
  const [extraLogs, setExtraLogs] = useState<LogEntry[]>([]);
  const [openRouterStatus, setOpenRouterStatus] = useState<OpenRouterStatus>({ configured: false, hint: null });
  const [busyUndoId, setBusyUndoId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeq = useRef(1);

  const [runtimeOverrides, setRuntimeOverrides] = useState<
    Partial<AgentRuntimeMap>
  >({});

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

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      try {
        const activeProj = projects.find((p) => p.status === 'active') ?? projects[0];
        const data = await fetchAgentOfficeRawData({
          orgId,
          orgName,
          demoActive: isDemoMode,
          projects,
          transactions: transactions.map((t) => ({
            type: t.type,
            amount: t.amount,
            date: t.date,
          })),
          todos: todos.map((t) => ({
            id: t.id,
            title: t.title,
            status: t.status,
            priority: t.priority,
            due_date: t.due_date,
          })),
          firstActiveProjectId: activeProj?.id,
        });
        setRawData(data);
        const cfg = await loadAgentSopConfig(orgId, data.members, isDemoMode);
        setSopConfig(cfg);
        if (!isDemoMode && orgId && orgId !== 'demo') {
          getOpenRouterKeyStatus().then(setOpenRouterStatus).catch(() => undefined);
        }
      } catch (err) {
        notify(
          'Gagal memuat data kantor',
          err instanceof Error ? err.message : 'Menggunakan cache terakhir.',
          'warn',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [orgId, orgName, isDemoMode, projects, transactions, todos, notify],
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const hqData = useMemo(() => {
    if (!rawData) return null;
    const snapshot = buildAgentOfficeSnapshot(rawData);
    const core = buildCoreAgentsOverview({
      ...rawData,
      sopConfig: sopConfig ?? buildDefaultSopConfig(rawData.members, isDemoMode),
      checklistOverrides: loadChecklistOverrides(orgId),
      customTodosByAgent: loadCustomAgentTodos(orgId),
    });
    return buildFuturisticDashboardData(rawData, snapshot, core);
  }, [rawData, sopConfig, orgId]);

  const systemActive = rawData ? !rawData.governance.killSwitch : true;
  const autonomy: Autonomy = hqData?.defaultAutonomy ?? 'semi';

  const runtime: AgentRuntimeMap = useMemo(() => {
    const base: AgentRuntimeMap = {
      gm: { online: systemActive, autonomy },
      proyek: { online: systemActive, autonomy },
      keuangan: { online: systemActive, autonomy },
      estimator: { online: systemActive, autonomy },
      hrd: { online: systemActive, autonomy },
      cs: { online: systemActive, autonomy },
    };
    (Object.keys(runtimeOverrides) as AgentId[]).forEach((k) => {
      const ov = runtimeOverrides[k];
      if (ov) base[k] = { ...base[k], ...ov };
    });
    return base;
  }, [systemActive, autonomy, runtimeOverrides]);

  const visibleDecisions = useMemo(
    () => (hqData?.decisions ?? []).filter((d) => !handledIds.has(d.id)),
    [hqData, handledIds],
  );

  const combinedLogs = useMemo(
    () => [...extraLogs, ...(hqData?.logs ?? [])].slice(0, 24),
    [extraLogs, hqData],
  );

  const appendLog = useCallback(
    (agentId: AgentId, text: string, type: LogEntry['type']) => {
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
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
  };

  const handleToggleSystem = async () => {
    if (!rawData) return;
    const nextKillSwitch = !rawData.governance.killSwitch;
    setRawData({
      ...rawData,
      governance: { ...rawData.governance, killSwitch: nextKillSwitch },
    });
    const res =
      !isDemoMode && orgId && orgId !== 'demo'
        ? await toggleOrgAgentKillSwitch(orgId, nextKillSwitch)
        : await saveAgentGovernanceSettings(orgId, { kill_switch: nextKillSwitch });
    notify(
      nextKillSwitch ? 'Sistem agen dijeda' : 'Sistem agen diaktifkan',
      res.error ?? 'Pengaturan tata kelola agen diperbarui.',
      nextKillSwitch ? 'warn' : 'success',
    );
  };

  const handleChangeAutonomy = async (next: Autonomy) => {
    if (!rawData) return;
    const level = uiToAutonomyLevel(next);
    setRawData({
      ...rawData,
      governance: { ...rawData.governance, autonomy: level },
    });
    const res = await saveAgentGovernanceSettings(orgId, {
      autonomy: level,
    });
    notify(
      `Mode otonomi: ${next}`,
      res.error ?? 'Level otonomi organisasi diperbarui.',
      res.ok ? 'success' : 'warn',
    );
  };

  const handleApprove = async (id: string) => {
    const decision = visibleDecisions.find((d) => d.id === id);
    if (!decision) return;
    setHandledIds((prev) => new Set(prev).add(id));
    setHandledCount((c) => c + 1);

    let result = { ok: true, message: 'Keputusan disetujui.' };
    if (decision.inboxItem) {
      const r = await decideInboxItem({
        orgId,
        userId: user?.id ?? 'owner',
        item: decision.inboxItem,
        decision: 'approved',
      });
      result = {
        ok: r.ok,
        message: r.ok ? 'Draf antrean disetujui & dicatat ke ledger agen.' : r.error || 'Gagal menyetujui draf.',
      };
    } else if (decision.kind === 'agent_action' && decision.rawAction) {
      result = await approveOrRejectAgentAction({
        item: decision.rawAction,
        decision: 'approved',
        userId: user?.id ?? 'owner',
        orgId,
        projects,
        onNavigate: (path) => navigate(path),
        onRefreshProjects: () => loadData(true),
      });
    } else if (decision.kind === 'bon_request' && decision.bonId) {
      result = await approveOrRejectBonRequest({
        bonId: decision.bonId,
        decision: 'approved',
        reviewerId: user?.id ?? 'owner',
      });
    } else if (decision.kind === 'finance_reminder' && decision.reminderId) {
      result = await acknowledgeProactiveReminder(decision.reminderId);
    }

    appendLog(decision.agentId, `Disetujui: ${decision.title}`, 'approve');
    notify(
      result.ok ? 'Keputusan dieksekusi' : 'Gagal mengeksekusi',
      result.message,
      result.ok ? 'success' : 'error',
    );
  };

  const handleReject = async (id: string, reason: string) => {
    const decision = visibleDecisions.find((d) => d.id === id);
    if (!decision) return;
    setHandledIds((prev) => new Set(prev).add(id));
    setHandledCount((c) => c + 1);

    if (decision.inboxItem) {
      await decideInboxItem({
        orgId,
        userId: user?.id ?? 'owner',
        item: decision.inboxItem,
        decision: 'rejected',
        correctionNote: reason,
      });
    } else if (decision.kind === 'agent_action' && decision.rawAction) {
      await approveOrRejectAgentAction({
        item: decision.rawAction,
        decision: 'rejected',
        userId: user?.id ?? 'owner',
        orgId,
        projects,
        onNavigate: (path) => navigate(path),
        onRefreshProjects: () => loadData(true),
      });
    } else if (decision.kind === 'bon_request' && decision.bonId) {
      await approveOrRejectBonRequest({
        bonId: decision.bonId,
        decision: 'rejected',
        reviewerId: user?.id ?? 'owner',
      });
    }

    appendLog(
      decision.agentId,
      `Ditolak (${reason}): ${decision.title}`,
      'alert',
    );
    notify('Keputusan ditolak & dicatat SOP', reason, 'warn');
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
        navigate('/app');
      }
    },
    [navigate, setActiveTab],
  );

  const handleCommandSubmit = async (payload: {
    target: AgentId | 'all';
    instruction: string;
    priority: 'normal' | 'urgent';
    report: boolean;
  }) => {
    const targetAgent: AgentId = payload.target === 'all' ? 'gm' : payload.target;
    try {
      if (!isDemoMode && orgId && orgId !== 'demo') {
        const aiRes = await sendAgentChatMessage({
          text: payload.instruction,
          mode: 'execute',
        });
        appendLog(
          targetAgent,
          `${payload.instruction} → [${aiRes.agentId.toUpperCase()}${aiRes.modelUsed ? ` · ${aiRes.modelUsed}` : ''}] ${aiRes.explanation}`,
          aiRes.ok ? 'done' : 'alert',
        );
        notify(
          aiRes.llmStatus === 'kunci_openrouter_belum_diatur'
            ? 'MENUNGGU_KUNCI_OPENROUTER'
            : aiRes.ok
              ? 'Dijalankan oleh ' + aiRes.agentId.toUpperCase()
              : 'Perlu perhatian agen',
          aiRes.explanation,
          aiRes.llmStatus === 'kunci_openrouter_belum_diatur'
            ? 'warn'
            : aiRes.ok
              ? 'success'
              : 'warn',
        );
        setCommandOpen(false);
        await loadData(true);
        return;
      }

      const pipeline = await runNeverFailPipeline(
        payload.instruction,
        {
          orgId,
          projects: projects.map((p) => ({
            id: p.id,
            name: p.name,
            status: p.status,
          })),
          current_project: projects[0]?.name ?? null,
          work_items: [],
        },
        [],
      );

      if (pipeline.intent && pipeline.intent !== 'unknown') {
        const res = await executeIntent(
          {
            intent: pipeline.intent,
            params: pipeline.params,
            confidence: pipeline.confidence,
            raw: payload.instruction,
          },
          {
            userId: user?.id ?? 'owner',
            orgId,
            projects,
            currentProject: projects[0] ?? null,
            workItems: [],
            onNavigate: (path) => navigate(path),
            onRefreshProjects: async () => {
              await loadData(true);
            },
            loadWorkItemsForProject: (pid) => loadWorkItems(pid),
          },
        );
        appendLog(targetAgent, `${payload.instruction} → ${res.message}`, res.success ? 'done' : 'alert');
        notify(
          res.success ? 'Perintah dijalankan' : 'Perlu detail tambahan',
          res.message,
          res.success ? 'success' : 'warn',
        );
      } else {
        appendLog(
          targetAgent,
          `Arahan [${payload.priority.toUpperCase()}]: ${payload.instruction}`,
          'info',
        );
        notify(
          'Perintah diteruskan ke Ruang GM',
          `${targetAgent.toUpperCase()} mencatat instruksi Anda.`,
          'success',
        );
      }
      setCommandOpen(false);
      await loadData(true);
    } catch (err) {
      notify(
        'Gagal menjalankan perintah',
        err instanceof Error ? err.message : 'Coba ulangi instruksi.',
        'error',
      );
    }
  };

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

  const openAgent = (id: AgentId, tab: DrawerTab = 'proses') => {
    setSelectedAgent(id);
    setAgentTab(tab);
  };

  const activeAgentObj =
    selectedAgent && hqData
      ? hqData.agents.find((a) => a.id === selectedAgent) ?? null
      : null;
  const activeAgentDecision = activeAgentObj
    ? visibleDecisions.find((d) => d.agentId === activeAgentObj.id)
    : undefined;
  const activeReport =
    reportId && hqData
      ? hqData.reports.find((r) => r.id === reportId) ?? null
      : null;

  return (
    <div
      className={cn(
        'froyek-agentic-hq app-bg relative min-h-[calc(100vh-4rem)] rounded-2xl transition-colors duration-300',
        theme === 'light' && 'light',
      )}
    >
      <div
        className="grid-fade pointer-events-none absolute inset-0 rounded-2xl"
        aria-hidden
      />

      <div className="relative z-10 mx-auto max-w-[1380px] space-y-6 px-3 py-4 sm:px-5 sm:py-5">
        {/* Compact Command Strip */}
        <div className="panel flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <span className="h-2 w-2 rounded-full bg-emerald" />
            <span className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-bone">
              FROYEK COMMAND OS
            </span>
            <span className="hidden items-center gap-1 rounded-full border border-line bg-[var(--lift)] px-2 py-0.5 font-mono text-[8.5px] uppercase text-mint sm:inline-flex">
              <LiveDot color={systemActive ? '#10b981' : '#f7b955'} />
              {isDemoMode ? 'mode demo' : 'supabase live'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => navigate('/app/kantor-agen?tab=chat')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald/40 bg-emerald/15 px-2.5 py-1.5 font-mono text-[9px] font-medium uppercase tracking-[0.06em] text-emerald hover:bg-emerald/25"
            >
              <MessageSquare size={11} />
              <span>Command Center Chat</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/app/kantor-agen?tab=settings')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[9px] uppercase tracking-[0.06em]',
                openRouterStatus.configured
                  ? 'border-emerald/35 bg-emerald/10 text-mint hover:bg-emerald/20'
                  : 'border-amber/35 bg-amber/10 text-amber hover:bg-amber/20',
              )}
            >
              <Sparkles size={11} />
              <span>{openRouterStatus.configured ? 'OpenRouter Aktif' : 'Atur Kunci AI'}</span>
            </button>
            {visibleDecisions.length > 0 && (
              <a
                href="#keputusan"
                className="inline-flex items-center gap-1 rounded-lg border border-amber/35 bg-amber/10 px-2.5 py-1.5 font-mono text-[9px] uppercase tracking-[0.06em] text-amber hover:bg-amber/15"
              >
                <Lock size={10} /> {visibleDecisions.length} menunggu
              </a>
            )}
            <button
              type="button"
              onClick={() => void loadData(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-[var(--lift)] px-2.5 py-1.5 font-mono text-[9px] uppercase tracking-[0.06em] text-mist hover:border-emerald/35 hover:text-emerald disabled:opacity-60"
            >
              <RefreshCw
                size={11}
                className={refreshing ? 'animate-spin' : undefined}
              />
              <span className="hidden sm:inline">Segarkan</span>
            </button>
            <button
              type="button"
              onClick={handleToggleSystem}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-[var(--lift)] px-2.5 py-1.5 font-mono text-[9px] uppercase tracking-[0.06em] text-mist hover:border-emerald/35 hover:text-bone"
              title={systemActive ? 'Jeda semua agen' : 'Aktifkan semua agen'}
            >
              {systemActive ? <Pause size={11} /> : <Play size={11} />}
              <span className="hidden sm:inline">
                {systemActive ? 'Aktif' : 'Dijeda'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label="Ganti tema gelap/terang"
              className="grid h-7 w-7 place-items-center rounded-lg border border-line bg-[var(--lift)] text-mist hover:border-emerald/35 hover:text-emerald"
            >
              {theme === 'dark' ? <Sun size={12} /> : <Moon size={12} />}
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Pengaturan AI"
              className="grid h-7 w-7 place-items-center rounded-lg border border-line bg-[var(--lift)] text-mist hover:border-emerald/35 hover:text-emerald"
            >
              <Settings size={12} />
            </button>
          </div>
        </div>

        {loading || !hqData ? (
          <div className="panel grid min-h-[360px] place-items-center p-8 text-center">
            <div className="space-y-2">
              <RefreshCw
                size={22}
                className="mx-auto animate-spin text-emerald"
              />
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-mist">
                Menyinkronkan 6 agen & data proyek…
              </p>
            </div>
          </div>
        ) : (
          <>
            <HeroSection
              userName={userName}
              orgName={orgName}
              metrics={hqData.heroMetrics}
              agents={hqData.agents}
              runtime={runtime}
              systemActive={systemActive}
              autonomy={autonomy}
              decisions={visibleDecisions}
              onApprove={handleApprove}
              onSelectAgent={(id) => openAgent(id, 'proses')}
              onOpenCommand={() => {
                setCommandTarget('all');
                setCommandOpen(true);
              }}
            />

            {/* Orkestrasi Skill AI, Brief GM & Panel Undo 1-Ketuk */}
            <section className="panel px-4 py-3.5 sm:px-5 space-y-3" aria-label="Orkestrasi Multi-Agen & Undo">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles size={14} className="text-emerald" />
                  <div>
                    <h2 className="text-[12.5px] font-semibold text-bone">
                      Orkestrasi Skill AI · Brief GM &amp; Undo Reversible
                    </h2>
                    <p className="text-[10px] text-mist">
                      Tugas aktif ({rawData?.agentTasks?.length ?? 0}) · Pesan antar-agen ({rawData?.agentMessages?.length ?? 0}) · Mutasi bisa dibatalkan ({rawData?.reversibleActions?.length ?? 0})
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => navigate('/app/kantor-agen?tab=chat')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald px-3 py-1.5 text-[10.5px] font-medium text-on-accent hover:bg-[#34d399]"
                  >
                    <MessageSquare size={12} /> Buka Chat LLM Antar-Agen
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/app/kantor-agen?tab=monitor')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-[var(--lift)] px-3 py-1.5 text-[10.5px] text-mist hover:text-bone"
                  >
                    Monitor 6 Agen Atom 3D
                  </button>
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-3">
                <div className="rounded-xl border border-line/70 bg-[var(--wash)] p-3 space-y-1.5">
                  <div className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-emerald">
                    Brief Harian &amp; Mingguan GM
                  </div>
                  <p className="text-[11px] leading-relaxed text-bone">
                    {rawData?.agentReports?.[0]?.body ||
                      'Brief harian menunggu dispatch atau data aktif organisasi.'}
                  </p>
                  {rawData?.weeklyBriefs?.[0]?.body && (
                    <p className="text-[10px] text-mist border-t border-line/50 pt-1.5">
                      Mingguan: {rawData.weeklyBriefs[0].body}
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-line/70 bg-[var(--wash)] p-3 space-y-1.5">
                  <div className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-sky-300">
                    Progres Tugas &amp; Kolaborasi Agen
                  </div>
                  {(rawData?.agentTasks?.length ?? 0) === 0 ? (
                    <p className="text-[10.5px] text-muted">
                      Belum ada tugas delegasi aktif saat ini.
                    </p>
                  ) : (
                    <ul className="space-y-1 text-[10.5px] text-mist">
                      {(rawData?.agentTasks ?? []).slice(0, 4).map((t) => (
                        <li key={t.id} className="flex items-center justify-between gap-2">
                          <span className="truncate text-bone">
                            {typeof t.payload?.title === 'string' && t.payload.title
                              ? t.payload.title
                              : t.sop_id || 'Tugas SOP'}
                          </span>
                          <span className="shrink-0 font-mono text-[8.5px] uppercase text-emerald">
                            {t.assigned_agent} · {t.status}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl border border-line/70 bg-[var(--wash)] p-3 space-y-1.5">
                  <div className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-amber">
                    Undo 1-Ketuk (Otonomi L2)
                  </div>
                  {(rawData?.reversibleActions?.length ?? 0) === 0 ? (
                    <p className="text-[10.5px] text-muted">
                      Tidak ada mutasi L2 yang perlu dibatalkan.
                    </p>
                  ) : (
                    <ul className="space-y-1.5 text-[10.5px]">
                      {(rawData?.reversibleActions ?? []).slice(0, 3).map((act) => (
                        <li key={act.id} className="flex items-center justify-between gap-2">
                          <span className="truncate text-bone">
                            {act.action_type} · {act.entity_type}
                          </span>
                          <button
                            type="button"
                            disabled={busyUndoId === act.id || isDemoMode}
                            onClick={async () => {
                              setBusyUndoId(act.id);
                              try {
                                await undoAgentOfficeAction(
                                  act.id,
                                  user?.id ?? '',
                                  user?.role ?? 'owner',
                                );
                                notify('Mutasi dibatalkan', `Aksi ${act.action_type} diurungkan.`, 'success');
                                await loadData(true);
                              } catch (e) {
                                notify(
                                  'Gagal membatalkan mutasi',
                                  e instanceof Error ? e.message : 'Coba ulangi.',
                                  'error',
                                );
                              } finally {
                                setBusyUndoId(null);
                              }
                            }}
                            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-line bg-[var(--lift)] px-2 py-0.5 font-mono text-[8.5px] text-sky-300 hover:border-sky-400/50 disabled:opacity-50"
                          >
                            <RotateCcw size={9} /> Undo
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </section>

            <KendaliSection
              projects={hqData.projects}
              agents={hqData.agents}
              decisions={visibleDecisions}
              reports={hqData.reports}
              cashflow={hqData.cashflow30d}
              logs={combinedLogs}
              handledCount={handledCount}
              onApprove={handleApprove}
              onReject={handleReject}
              onOpenReport={(id) => setReportId(id)}
              onOpenAgent={(id) => openAgent(id, 'proses')}
              onOpenProject={onOpenProject}
              onExport={handleExportCsv}
            />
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
          decision={activeAgentDecision}
          onApprove={handleApprove}
          onReject={handleReject}
          onCommand={(id) => {
            setSelectedAgent(null);
            setCommandTarget(id);
            setCommandOpen(true);
          }}
          onToggleOnline={(id, online) => {
            setRuntimeOverrides((prev) => ({
              ...prev,
              [id]: {
                autonomy: prev[id]?.autonomy ?? autonomy,
                online,
              },
            }));
            notify(
              online ? `${activeAgentObj.name} aktif` : `${activeAgentObj.name} dijeda`,
              undefined,
              online ? 'success' : 'warn',
            );
          }}
          onChangeAutonomy={handleChangeAutonomy}
          onOpenModule={handleOpenModule}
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
            setSettingsOpen(true);
          }}
        />
      )}

      {commandOpen && hqData && (
        <CommandModal
          agents={hqData.agents}
          defaultTarget={commandTarget}
          onClose={() => setCommandOpen(false)}
          onSubmit={handleCommandSubmit}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          onClose={() => setSettingsOpen(false)}
          onNotify={notify}
        />
      )}

      <ToastStack
        toasts={toasts}
        onDismiss={(id) =>
          setToasts((prev) => prev.filter((t) => t.id !== id))
        }
      />
    </div>
  );
}
