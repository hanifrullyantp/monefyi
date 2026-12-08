import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Bot, MessageSquare, Sparkles, Wand2, X } from 'lucide-react';
import { useAppStore } from '../../store/appStore';
import { showToast, useUiStore } from '../../store/uiStore';
import { useAgentOffice } from '../../hooks/useAgentOffice';
import { useAgentPlans } from '../../hooks/useAgentPlans';
import { isPlatformAdmin } from '../../services/adminService';
import { createOwnerCommandWorkItem } from '../../services/workItemsService';
import { showWorkerShell } from '../../utils/platformUi';
import KantorAiChatPanel from './KantorAiChatPanel';
import CommandModal from '../CommandModal';

export default function FroyekAiChatModal() {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    user,
    tenant,
    isDemoMode,
    projects,
    transactions,
    todos,
    platformRole,
    uiViewMode,
    setCommandModalOpen,
  } = useAppStore();

  const screenContextLabel = useMemo(() => {
    const search = new URLSearchParams(location.search);
    const view = search.get('view');
    const tab = search.get('tab');
    if (location.pathname.startsWith('/app/kantor-agen')) return 'Kantor Agen';
    if (location.pathname.startsWith('/app/finance-v2')) return 'Keuangan Bisnis';
    if (location.pathname.startsWith('/app/projects')) return 'Rincian Proyek';
    if (location.pathname.startsWith('/app/estimator')) return 'Estimator & Penawaran';
    if (view === 'monitor') return 'Sarang 7 Agen AI';
    if (view === 'rencana') return 'Rencana Perbaikan';
    if (view === 'perbaikan') return 'Hasil Perbaikan & Undo';
    if (tab === 'projects') return 'Manajemen Proyek';
    if (tab === 'hr') return 'HR & Karyawan';
    return 'Beranda Kantor Utama';
  }, [location.pathname, location.search]);

  const { aiChatPrefill, aiChatQuote, clearAiChatDraft } = useUiStore();
  const isWorker = showWorkerShell(user?.role, platformRole, user?.email, uiViewMode);
  const isSuperAdmin = isPlatformAdmin(platformRole, user?.email);

  const [modalMode, setModalMode] = useState<'chat' | 'quick'>(() =>
    isWorker ? 'quick' : 'chat',
  );

  useEffect(() => {
    if (aiChatPrefill || aiChatQuote) {
      setModalMode('chat');
    }
  }, [aiChatPrefill, aiChatQuote]);

  const handleClose = useCallback(() => {
    clearAiChatDraft();
    setCommandModalOpen(false);
  }, [clearAiChatDraft, setCommandModalOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleClose]);

  const orgId = tenant?.id ?? 'demo';
  const demoActive = Boolean(isDemoMode || !tenant?.id || tenant.id === 'demo');
  const userId = user?.id ?? 'demo-user';
  const userRole = user?.role ?? 'staff';
  const canUndo = !demoActive && (userRole === 'owner' || userRole === 'admin' || userRole === 'manager');

  const memoTransactions = useMemo(
    () =>
      (transactions ?? []).map((t) => ({
        type: t.type,
        amount: t.amount,
        date: t.date,
      })),
    [transactions],
  );

  const memoTodos = useMemo(
    () =>
      (todos ?? []).map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
        priority: t.priority,
        due_date: t.due_date ?? null,
      })),
    [todos],
  );

  const notify = useCallback(
    (title: string, desc?: string, kind: 'info' | 'success' | 'warn' | 'error' = 'info') => {
      const toastKind = kind === 'error' ? 'error' : kind === 'success' ? 'success' : 'info';
      showToast(desc ? `${title} — ${desc}` : title, toastKind);
    },
    [],
  );

  const {
    officeVm,
    chatMessages,
    chatSessions,
    activeSessionId,
    openRouterStatus,
    sendingChat,
    testingConnection,
    connectionTestResult,
    busyInboxId,
    busyUndoId,
    sendChat,
    selectChatSession,
    createNewChatSession,
    renameChatSession,
    togglePinChatSession,
    archiveChatSession,
    decideInbox,
    undoAction,
    testConnection,
  } = useAgentOffice({
    orgId,
    tenantName: tenant?.name,
    demoActive,
    userId,
    userRole,
    projects: projects ?? [],
    transactions: memoTransactions,
    todos: memoTodos,
    onNavigate: (path) => {
      handleClose();
      navigate(path);
    },
    onNotify: notify,
  });

  const {
    overview: planOverview,
    revisePlanVersion,
    runPlanExecution,
  } = useAgentPlans({
    orgId,
    demoActive,
    userRole,
    projects: projects ?? [],
    onNotify: notify,
  });

  if (modalMode === 'quick') {
    return (
      <CommandModal
        forceQuickMode
        onSwitchToChat={() => setModalMode('chat')}
      />
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      role="dialog"
      aria-modal="true"
      aria-label="Popup Chat Froyek AI"
      data-testid="froyek-ai-chat-modal"
      className="fixed inset-0 z-[92] flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <motion.div
        initial={{ y: 36, opacity: 0, scale: 0.98 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        exit={{ y: 36, opacity: 0, scale: 0.98 }}
        transition={{ duration: 0.18 }}
        className="flex h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-[#E5EAE8] bg-[#F4F7F5] shadow-2xl sm:h-[86vh] sm:max-w-5xl sm:rounded-3xl"
      >
        {/* 1-Row Popup Header */}
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[#E5EAE8] bg-white px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-600 to-emerald-800 text-white shadow-xs">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-black text-[#0F172A]">
                Froyek AI · Ruang Kerja GM
              </h2>
              <p className="hidden text-[11px] text-[#5B6B7A] sm:block truncate">
                Konsultasi proyek, arus kas, dan koordinasi tim 7 agen resmi
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <div className="inline-flex items-center rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-0.5">
              <button
                type="button"
                onClick={() => setModalMode('chat')}
                className="inline-flex items-center gap-1 rounded-lg bg-[#059669] px-2.5 py-1 text-[11px] font-bold text-white shadow-2xs"
              >
                <MessageSquare className="h-3 w-3" />
                <span>Chat AI</span>
              </button>
              <button
                type="button"
                onClick={() => setModalMode('quick')}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold text-[#5B6B7A] hover:text-[#0F172A]"
              >
                <Wand2 className="h-3 w-3" />
                <span>Input Cepat</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleClose}
              aria-label="Tutup popup Chat AI"
              data-testid="close-froyek-ai-chat-modal"
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#E5EAE8] bg-white text-[#5B6B7A] hover:bg-slate-100 hover:text-[#0F172A]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Chat Panel (tanpa duplikasi panel log/undo kanan) */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4">
          <KantorAiChatPanel
            hideSideWidgets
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
            initialDraft={aiChatPrefill}
            sessions={chatSessions}
            activeSessionId={activeSessionId}
            onSelectSession={(sid) => void selectChatSession(sid)}
            onCreateSession={(opts) => void createNewChatSession(opts)}
            onRenameSession={(sid, title) => void renameChatSession(sid, title)}
            onPinSession={(sess) => void togglePinChatSession(sess)}
            onArchiveSession={(sess, arch) => void archiveChatSession(sess, arch)}
            quotedDraft={aiChatQuote}
            onClearQuotedDraft={clearAiChatDraft}
            activePlan={planOverview.activePlan}
            onOpenPlanPage={(pid) => {
              handleClose();
              navigate(`/app?tab=home&view=rencana&plan=${encodeURIComponent(pid)}`);
            }}
            onRunActivePlan={(pid) => {
              void runPlanExecution(pid, 'execute_batch');
              handleClose();
              navigate(`/app?tab=home&view=perbaikan&plan=${encodeURIComponent(pid)}`);
            }}
            onReviseActivePlan={(pid, instr) => {
              void revisePlanVersion(pid, instr).then((nid) => {
                if (nid) {
                  handleClose();
                  navigate(`/app?tab=home&view=rencana&plan=${encodeURIComponent(nid)}`);
                }
              });
            }}
            projects={projects}
            findings={planOverview.findings}
            screenContextLabel={screenContextLabel}
            onCreateOwnerCommand={async (agentId, instruction) => {
              const res = await createOwnerCommandWorkItem({
                orgId,
                demoActive,
                agentId,
                instruction,
                chatSessionId: activeSessionId,
              });
              showToast(
                `Perintah dicatat untuk ${res.item.agentName} (${res.item.originLabel})`,
                'success',
              );
            }}
            onSendMessage={async (payload) => {
              clearAiChatDraft();
              await sendChat(payload);
            }}
            onDecideInbox={async (item, decision) => {
              await decideInbox(item, decision);
            }}
            onUndoAction={async (actionId) => {
              await undoAction(actionId);
            }}
            onOpenSettingsTab={() => {
              if (isSuperAdmin) {
                handleClose();
                navigate('/app?tab=settings&st=model_ai');
              } else {
                showToast('Pengaturan Model & AI hanya dapat diakses oleh Super Admin.', 'info');
              }
            }}
            onOpenLegacyModal={() => setModalMode('quick')}
            onTestConnection={() => testConnection()}
          />
          {demoActive && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px] text-emerald-900">
              <Bot className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
              <span>
                Mode Demo aktif: percakapan dengan GM disimulasikan secara lokal tanpa mengubah database.
              </span>
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
