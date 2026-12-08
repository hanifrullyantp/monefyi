import { useCallback, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  FlaskConical,
  KeyRound,
  LayoutGrid,
  MessageSquare,
  Power,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { getOfficialAgent } from '@agent-core/officialAgents';
import { AtomOffice3d } from '../components/dashboard/futuristic/AtomOffice3d';
import { AgentDrawer, type DrawerTab } from '../components/dashboard/futuristic/Overlays';
import { AgentOfficePanel } from '../components/dashboard/agent/AgentOfficePanel';
import { WorkItemDetailModal } from '../components/dashboard/agent/WorkItemDetailModal';
import KantorAiChatPanel from '../components/agent/KantorAiChatPanel';
import OpenRouterSettingsPanel from '../components/agent/OpenRouterSettingsPanel';
import { useAgentOffice } from '../hooks/useAgentOffice';
import { useAgentPlans } from '../hooks/useAgentPlans';
import {
  DEFAULT_ORG_MODEL_CONFIG,
  deleteOpenRouterApiKey,
  getOpenRouterKeyStatus,
  saveOpenRouterApiKey,
  saveOrgModelConfig,
  type OrgModelConfig,
} from '../services/kantorAiService';
import {
  buildUnifiedWorkItems,
  computeAgentWorkSummaries,
  createOwnerCommandWorkItem,
  type AgentWorkItem,
} from '../services/workItemsService';
import {
  hqAgentToCoreAgent,
  type AgentId as HqAgentId,
} from '../lib/dashboard/futuristicAdapter';
import { formatHonestIdr } from '../lib/dashboard/honestNumberFormat';
import { humanizeAutonomyLabel } from '../lib/agent/workItemLabels';
import { useAppStore } from '../store/appStore';
import { showToast } from '../store/uiStore';
import { showWorkerShell } from '../utils/platformUi';
import { useUiFeatureFlags } from '../lib/chat/uiFeatureFlags';
import { openChat } from '../lib/chat/openChat';

export type OfficeTab = 'chat' | 'monitor' | 'settings';

export function resolveOfficeTab(rawTab: string | null): OfficeTab {
  if (rawTab === 'monitor' || rawTab === 'office') return 'monitor';
  if (rawTab === 'settings' || rawTab === 'models') return 'settings';
  return 'chat';
}

export default function AgentOfficePage() {
  const navigate = useNavigate();
  const { user, tenant, isDemoMode, platformRole, uiViewMode, projects, transactions, todos, setCommandModalOpen } = useAppStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeOfficeTab: OfficeTab = resolveOfficeTab(searchParams.get('tab'));

  const setOfficeTab = (next: OfficeTab) => {
    setSearchParams({ tab: next }, { replace: true });
  };

  const orgId = isDemoMode ? 'demo' : (tenant?.id || user?.tenant_id || '');
  const { flags } = useUiFeatureFlags(orgId || 'demo');
  const demoActive = isDemoMode || !orgId || orgId === 'demo';
  const userId = user?.id ?? 'demo-user';
  const userRole = user?.role ?? 'staff';
  const isWorker = showWorkerShell(user?.role, platformRole, user?.email, uiViewMode);
  const canControlKillSwitch = !demoActive && (user?.role === 'owner' || user?.role === 'admin');
  const canEditModelConfig = !demoActive && user?.role === 'owner';
  const canUndo = !demoActive && (userRole === 'owner' || userRole === 'admin' || userRole === 'manager');

  const notify = useCallback(
    (title: string, desc?: string, kind: 'info' | 'success' | 'warn' | 'error' = 'info') => {
      const toastKind = kind === 'error' ? 'error' : kind === 'success' ? 'success' : 'info';
      showToast(desc ? `${title} — ${desc}` : title, toastKind);
    },
    [],
  );

  const memoTransactions = useMemo(
    () => transactions.map((t) => ({ type: t.type, amount: t.amount, date: t.date })),
    [transactions],
  );

  const {
    rawData,
    hqData,
    officeVm,
    chatMessages,
    chatSessions,
    activeSessionId,
    openRouterStatus,
    modelConfig,
    runtime,
    systemActive,
    loading,
    refreshing,
    sendingChat,
    testingConnection,
    connectionTestResult,
    busyInboxId,
    busyUndoId,
    killBusy,
    refresh,
    toggleKillSwitch,
    toggleAgentPause,
    decideInbox,
    decideHqDecision,
    undoAction,
    sendChat,
    selectChatSession,
    createNewChatSession,
    renameChatSession,
    togglePinChatSession,
    archiveChatSession,
    testConnection,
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
    realtimeConnected,
    snoozeActiveNotice,
    approveBatch,
    rejectStep,
    reviseStep,
    revisePlanVersion,
    runPlanExecution,
  } = useAgentPlans({
    orgId,
    demoActive,
    userRole,
    projects,
    onNotify: notify,
  });

  const [selectedMonitorAgent, setSelectedMonitorAgent] = useState<HqAgentId>('gm');
  const [drawerAgentId, setDrawerAgentId] = useState<HqAgentId | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('rencana');
  const [selectedWorkItem, setSelectedWorkItem] = useState<AgentWorkItem | null>(null);
  const [workItemBusy, setWorkItemBusy] = useState(false);
  const [localCommands, setLocalCommands] = useState<AgentWorkItem[]>([]);

  const [savingKey, setSavingKey] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [localOrStatus, setLocalOrStatus] = useState(openRouterStatus);
  const [localModelConfig, setLocalModelConfig] = useState<OrgModelConfig>({
    ...DEFAULT_ORG_MODEL_CONFIG,
    ...modelConfig,
  });

  const workSummary = useMemo(() => {
    const unified = buildUnifiedWorkItems({
      orgId,
      decisions: hqData?.decisions ?? [],
      inboxRows: rawData?.inboxItems ?? [],
      taskRows: rawData?.agentTasks ?? [],
      planSteps: planOverview.steps,
      notices: planOverview.notice ? [planOverview.notice] : [],
      localCommands,
    });
    return computeAgentWorkSummaries(
      unified,
      (rawData?.pausedAgents ?? []) as ReturnType<typeof hqAgentToCoreAgent>[],
      systemActive,
    );
  }, [orgId, hqData?.decisions, rawData?.inboxItems, rawData?.agentTasks, rawData?.pausedAgents, planOverview.steps, planOverview.notice, localCommands, systemActive]);

  const pendingAgentIds = useMemo(() => {
    const set = new Set<HqAgentId>();
    workSummary.perluAndaItems.forEach((i) => set.add(i.hqAgentId));
    return set;
  }, [workSummary.perluAndaItems]);

  const drawerAgentObj = drawerAgentId && hqData
    ? hqData.agents.find((a) => a.id === drawerAgentId) ?? null
    : null;

  const activeMonitorSpec = getOfficialAgent(selectedMonitorAgent);
  const monitorCoreNode = officeVm.agents.find((a) => a.id === activeMonitorSpec.coreId);

  if (!flags['ui.kantorAi']) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <span className="inline-flex rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
            Pengalaman AI Baru (Fase G)
          </span>
          <h1 className="mt-3 text-lg font-bold text-slate-900 dark:text-white">
            Semua pekerjaan AI kini terpusat di Chat AI Froyek
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
            Anda tidak perlu membuka kantor terpisah lagi. Tanyakan data proyek, minta grafik kas, atau jalankan pemindaian masalah langsung lewat satu percakapan.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={() => openChat({ fullPage: true, navigateFn: (p) => navigate(p) })}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <MessageSquare size={15} />
              <span>Buka Chat AI Pusat</span>
            </button>
            <Link
              to="/app?tab=home"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <ArrowLeft size={14} /> Kembali ke Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="froyek-agentic-hq light min-h-[calc(100vh-4rem)] rounded-2xl overflow-x-hidden">
      <div className="mx-auto w-full max-w-[1380px] space-y-5 px-3 py-4 sm:px-5 sm:py-5 pb-24">
        {/* Header Ringkas Satu Pintu */}
        <header className="panel p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/app?tab=home"
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-[var(--lift)] px-2.5 py-1 text-xs font-semibold text-bone hover:border-emerald/45"
              >
                <ArrowLeft size={13} /> Beranda
              </Link>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald/35 bg-emerald/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald">
                Kantor Agen Terpadu
              </span>
              {workSummary.perluAndaCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber/35 bg-amber/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber">
                  {workSummary.perluAndaCount} perlu Anda
                </span>
              )}
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-bone">
              Ruang Kerja 7 Agen AI
            </h1>
            <p className="text-xs text-mist">
              Memakai data, rincian pekerjaan, dan aturan aman yang sama persis dengan Dashboard Beranda.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-line bg-[var(--wash)] p-1">
              {[
                { id: 'monitor' as const, label: 'Sarang 7 Agen', icon: LayoutGrid },
                { id: 'chat' as const, label: 'Obrolan AI', icon: MessageSquare },
                { id: 'settings' as const, label: 'Teknis', icon: KeyRound },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setOfficeTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    activeOfficeTab === t.id
                      ? 'bg-emerald text-on-accent shadow-2xs'
                      : 'text-mist hover:text-bone'
                  }`}
                >
                  <t.icon size={13} />
                  <span>{t.label}</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={refreshing}
              onClick={() => void refresh(true)}
              aria-label="Segarkan data kantor agen"
              className="grid h-9 w-9 place-items-center rounded-xl border border-line bg-[var(--lift)] text-mist hover:text-bone disabled:opacity-50"
            >
              <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
            </button>
          </div>
        </header>

        {loading || !hqData ? (
          <div className="panel p-8 text-center text-xs text-mist">
            Memuat Ruang Kerja 7 Agen AI...
          </div>
        ) : activeOfficeTab === 'chat' ? (
          <KantorAiChatPanel
            messages={chatMessages}
            agentTasks={officeVm.tasks}
            agentMessages={officeVm.messages}
            ownerQueue={officeVm.ownerQueue}
            reversibleUndoList={officeVm.reversibleUndoList}
            isWorker={isWorker}
            demoActive={demoActive}
            openRouterConfigured={openRouterStatus.configured}
            sending={sendingChat}
            testingConnection={testingConnection}
            connectionTestResult={connectionTestResult}
            busyInboxId={busyInboxId}
            busyUndoId={busyUndoId}
            canUndo={canUndo}
            sessions={chatSessions}
            activeSessionId={activeSessionId}
            onSelectSession={(sid) => void selectChatSession(sid)}
            onCreateSession={(opts) => void createNewChatSession(opts)}
            onRenameSession={(sid, title) => void renameChatSession(sid, title)}
            onPinSession={(sess) => void togglePinChatSession(sess)}
            onArchiveSession={(sess, arch) => void archiveChatSession(sess, arch)}
            activePlan={planOverview.activePlan}
            onOpenPlanPage={(pid) => navigate(`/app?tab=home&view=rencana&plan=${encodeURIComponent(pid)}`)}
            onRunActivePlan={(pid) => {
              void runPlanExecution(pid, 'execute_batch');
              navigate(`/app?tab=home&view=perbaikan&plan=${encodeURIComponent(pid)}`);
            }}
            onReviseActivePlan={(pid, instr) => {
              void revisePlanVersion(pid, instr).then((nid) => {
                if (nid) navigate(`/app?tab=home&view=rencana&plan=${encodeURIComponent(nid)}`);
              });
            }}
            projects={projects}
            findings={planOverview.findings}
            screenContextLabel="Kantor Agen Terpadu"
            onCreateOwnerCommand={async (agentId, instruction) => {
              const res = await createOwnerCommandWorkItem({
                orgId,
                demoActive,
                agentId,
                instruction,
                chatSessionId: activeSessionId,
              });
              setLocalCommands((prev) => [res.item, ...prev]);
              notify('Perintah dibuat', `Tugas untuk ${res.item.agentName} masuk antrean.`, 'success');
            }}
            onSendMessage={async (payload) => {
              await sendChat(payload);
            }}
            onDecideInbox={async (item, dec) => {
              await decideInbox(item, dec);
            }}
            onUndoAction={async (actionId) => {
              await undoAction(actionId);
            }}
            onOpenSettingsTab={() => setOfficeTab('settings')}
            onOpenLegacyModal={() => setCommandModalOpen(true)}
            onTestConnection={() => testConnection()}
          />
        ) : activeOfficeTab === 'monitor' ? (
          <div className="space-y-4">
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7">
                <AtomOffice3d
                  agents={hqData.agents}
                  runtime={runtime}
                  systemActive={systemActive}
                  pendingAgentIds={pendingAgentIds}
                  pendingDecisionsCount={workSummary.perluAndaCount}
                  workSummaries={workSummary.byHqAgent}
                  selectedAgentId={selectedMonitorAgent}
                  onSelectAgent={(id) => setSelectedMonitorAgent(id)}
                />
              </div>
              <div className="lg:col-span-5 min-w-0">
                <AgentOfficePanel
                  coreAgentId={activeMonitorSpec.coreId}
                  summary={workSummary.byAgent[activeMonitorSpec.coreId]}
                  workItems={workSummary.groupedItems.filter((i) => i.agentId === activeMonitorSpec.coreId)}
                  recentActions={monitorCoreNode?.recentActions ?? []}
                  paused={Boolean(monitorCoreNode?.paused)}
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
                  onOpenDrawer={() => {
                    setDrawerAgentId(activeMonitorSpec.hqId);
                    setDrawerTab('rencana');
                  }}
                  onDiscussInChat={() => setOfficeTab('chat')}
                  onOpenRelatedModule={(moduleTab) => navigate(`/app?tab=${encodeURIComponent(moduleTab)}`)}
                  onOpenAuditView={() => navigate('/app?tab=home&view=audit')}
                />
              </div>
            </section>
          </div>
        ) : (
          /* Tab Teknis & Pengaturan: Terlipat rapi untuk kebutuhan lanjutan */
          <div className="space-y-4">
            <div className="panel p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-bone">Penghentian Darurat Tim AI (Kill Switch)</h2>
                <p className="text-xs text-mist">
                  Saat diaktifkan, seluruh agen berhenti menjalankan pekerjaan baru hingga dinyalakan kembali.
                </p>
              </div>
              <button
                type="button"
                disabled={killBusy || demoActive || !canControlKillSwitch}
                onClick={() => void toggleKillSwitch()}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold border disabled:opacity-45 ${
                  officeVm.killSwitch
                    ? 'bg-emerald text-on-accent border-emerald'
                    : 'bg-rose/10 text-rose border-rose/40'
                }`}
              >
                <Power size={13} />
                {officeVm.killSwitch ? 'Aktifkan Kembali Semua Agen' : 'Jeda Semua Agen'}
              </button>
            </div>

            <OpenRouterSettingsPanel
              openRouterStatus={localOrStatus.configured ? localOrStatus : openRouterStatus}
              modelConfig={localModelConfig}
              canEdit={canEditModelConfig}
              demoActive={demoActive}
              savingKey={savingKey}
              savingConfig={savingConfig}
              onSaveKey={async (apiKey) => {
                setSavingKey(true);
                try {
                  await saveOpenRouterApiKey(apiKey);
                  const st = await getOpenRouterKeyStatus();
                  setLocalOrStatus(st);
                  showToast('Kunci OpenRouter disimpan aman.', 'success');
                  return true;
                } finally {
                  setSavingKey(false);
                }
              }}
              onDeleteKey={async () => {
                setSavingKey(true);
                try {
                  await deleteOpenRouterApiKey();
                  setLocalOrStatus({ configured: false, hint: null });
                  showToast('Kunci OpenRouter dihapus.', 'info');
                } finally {
                  setSavingKey(false);
                }
              }}
              onSaveConfig={async (next) => {
                setSavingConfig(true);
                try {
                  await saveOrgModelConfig(orgId, userId, next);
                  setLocalModelConfig(next);
                  showToast('Pengaturan model AI disimpan.', 'success');
                } finally {
                  setSavingConfig(false);
                }
              }}
            />

            <details className="panel p-4 text-xs text-mist">
              <summary className="cursor-pointer select-none font-bold text-bone inline-flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-emerald" /> Detail teknis otonomi &amp; pemakaian AI
              </summary>
              <div className="mt-3 grid gap-3 md:grid-cols-2 border-t border-line/60 pt-3">
                <div className="panel-flat p-3 space-y-1">
                  <div className="font-bold text-bone flex items-center gap-1.5">
                    <Activity size={13} /> Pemakaian &amp; Biaya AI
                  </div>
                  <p>
                    {officeVm.aiUsage.status === 'perlu_data'
                      ? 'Belum ada catatan pemakaian AI berbayar atau gratis di server.'
                      : `${officeVm.aiUsage.logCount} kali jalan · ${officeVm.aiUsage.totalTokens.toLocaleString('id-ID')} token · $${officeVm.aiUsage.totalCostUsd.toFixed(4)}`}
                  </p>
                </div>
                <div className="panel-flat p-3 space-y-1">
                  <div className="font-bold text-bone">Aturan Izin Bawaan</div>
                  <p>
                    {humanizeAutonomyLabel(officeVm.defaultAutonomy)} (<code className="font-mono">{officeVm.defaultAutonomy}</code>)
                  </p>
                  <Link
                    to="/app/uji-agen"
                    className="inline-flex items-center gap-1 text-emerald font-semibold hover:underline pt-1"
                  >
                    <FlaskConical size={12} /> Buka Halaman Uji Skenario Agen →
                  </Link>
                </div>
              </div>
            </details>
          </div>
        )}
      </div>

      {drawerAgentObj && (
        <AgentDrawer
          agent={drawerAgentObj}
          runtime={runtime[drawerAgentObj.id]}
          systemActive={systemActive}
          tab={drawerTab}
          onTab={setDrawerTab}
          onClose={() => setDrawerAgentId(null)}
          decision={hqData?.decisions.find((d) => d.agentId === drawerAgentObj.id)}
          workItems={workSummary.groupedItems.filter((i) => i.hqAgentId === drawerAgentObj.id)}
          workSummary={workSummary.byHqAgent[drawerAgentObj.id]}
          realtimeConnected={realtimeConnected}
          demoActive={demoActive}
          onSelectWorkItem={(item) => setSelectedWorkItem(item)}
          onApprove={(id) => {
            const dec = hqData?.decisions.find((d) => d.id === id);
            if (dec) void decideHqDecision(dec, 'approved');
          }}
          onReject={(id, rsn) => {
            const dec = hqData?.decisions.find((d) => d.id === id);
            if (dec) void decideHqDecision(dec, 'rejected', rsn);
          }}
          onCommand={() => {
            setDrawerAgentId(null);
            setOfficeTab('chat');
          }}
          onToggleOnline={(id, online) => {
            void toggleAgentPause(hqAgentToCoreAgent(id), !online);
          }}
          onOpenModule={(tab) => {
            setDrawerAgentId(null);
            navigate(`/app?tab=${encodeURIComponent(tab)}`);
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
            if (item.decision) await decideHqDecision(item.decision, 'approved');
            else if (item.planStep) await approveBatch(item.planStep.planId, [item.planStep.id]);
            else notify('Disetujui', `"${item.title}" siap dijalankan.`, 'success');
            setSelectedWorkItem(null);
          } finally {
            setWorkItemBusy(false);
          }
        }}
        onRevise={async (item, directive) => {
          setWorkItemBusy(true);
          try {
            if (item.planStep) {
              await reviseStep({ step: item.planStep, directive, approveAfterRevise: true });
            } else {
              notify('Arahan dicatat', `Instruksi "${directive}" siap dibahas di obrolan.`, 'info');
            }
            setSelectedWorkItem(null);
          } finally {
            setWorkItemBusy(false);
          }
        }}
        onSnooze={async (item) => {
          setWorkItemBusy(true);
          try {
            if (item.sourceTable === 'notice') await snoozeActiveNotice(24);
            else notify('Ditunda 24 jam', `"${item.title}" akan diingatkan besok.`, 'info');
            setSelectedWorkItem(null);
          } finally {
            setWorkItemBusy(false);
          }
        }}
        onReject={async (item, rsn) => {
          setWorkItemBusy(true);
          try {
            if (item.decision) await decideHqDecision(item.decision, 'rejected', rsn);
            else if (item.planStep) await rejectStep(item.planStep.id, rsn);
            else notify('Diabaikan', `"${item.title}" ditandai diabaikan.`, 'info');
            setSelectedWorkItem(null);
          } finally {
            setWorkItemBusy(false);
          }
        }}
        onAskAi={() => {
          setSelectedWorkItem(null);
          setOfficeTab('chat');
        }}
        onOpenModule={(tab) => {
          setSelectedWorkItem(null);
          navigate(`/app?tab=${encodeURIComponent(tab)}`);
        }}
      />
    </div>
  );
}

void formatHonestIdr;
