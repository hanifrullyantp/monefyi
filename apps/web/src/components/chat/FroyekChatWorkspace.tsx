import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronRight,
  Copy,
  Maximize2,
  PanelLeft,
  Plus,
  RefreshCw,
  Settings2,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  X,
} from 'lucide-react';
import type {
  ChatActionCardBlock,
  ChatAttachmentItem,
  ChatEntityRef,
  ChatRichBlock,
  ChatScanDecisionBlock,
  PersistentChatMessage,
} from '../../lib/chat/chatBlocks';
import { resolvePageContext } from '../../lib/chat/pageContextRegistry';
import { recordAiLesson, reinforceRelevantAiLessons } from '../../lib/chat/aiLessons';
import { useAppStore } from '../../store/appStore';
import { useShellStore } from '../../store/shellStore';
import { showToast } from '../../store/uiStore';
import { bindCrossTabChatSync, useChatWorkspaceStore } from '../../store/chatWorkspaceStore';
import {
  bindWorkspaceTwinLiveEvents,
  useWorkspaceJsonTwinStore,
} from '../../store/workspaceJsonTwinStore';
import { useEntitlement } from '../../hooks/useEntitlement';
import { useAgentOffice } from '../../hooks/useAgentOffice';
import { getOrComputePeriodHealthSnapshot } from '../../services/businessHealthSnapshotService';
import {
  applyScanDecisionAction,
  executeApprovedChatActionBlock,
  runChatBackgroundFixFlow,
  runChatCommand,
  runChatHealthScanFlow,
  undoFixGroupAsync,
} from '../../services/chatCommandEngine';
import { reportAiIncident } from '../../services/aiErrorReportService';
import { sendAnswerFeedback } from '../../services/answerEngineService';
import type {
  ClarificationOption,
  RealizationCategory,
  RuleSuggestion,
  ViewerRole,
} from '@agent-core/realization';
import {
  applyClarificationOptionToPreview,
  applyRowPatchToPreview,
  approveRealizationBatch,
  approveRealizationRuleSuggestion,
  undoRealizationBatch,
} from '../../services/realizationChatService';
import type { MentionSearchDataset } from '../../services/chatMentionSearchService';
import { cn } from '../../lib/utils';
import CommandModal from '../CommandModal';
import { ChatAiSettingsDrawer } from './ChatAiSettingsDrawer';
import { ChatComposer } from './ChatComposer';
import { ChatMessageBlocks } from './ChatMessageBlocks';
import { ChatSidebar } from './ChatSidebar';

export interface FroyekChatWorkspaceProps {
  mode: 'page' | 'modal';
  routeSessionId?: string | null;
  startFreshWhenNoRouteSession?: boolean;
  onRequestCloseModal?: () => void;
}

export function FroyekChatWorkspace({
  mode,
  routeSessionId,
  startFreshWhenNoRouteSession = false,
  onRequestCloseModal,
}: FroyekChatWorkspaceProps) {
  const navigate = useNavigate();
  const location = useLocation();

  const user = useAppStore((s) => s.user);
  const tenant = useAppStore((s) => s.tenant);
  const isDemoMode = useAppStore((s) => s.isDemoMode);
  const projects = useAppStore((s) => s.projects);
  const transactions = useAppStore((s) => s.transactions);
  const todos = useAppStore((s) => s.todos);
  const entitlement = useEntitlement();
  const estimatorLicensed = Boolean(entitlement.isEstimator);
  const selectedProjectId = useAppStore((s) => s.selectedProjectId);
  const activeEstimation = useShellStore((s) => s.activeEstimation);

  const orgId = isDemoMode ? 'demo' : tenant?.id || user?.tenant_id || 'demo';
  const demoActive = isDemoMode || orgId === 'demo';
  const userId = demoActive ? 'demo-owner' : user?.id || 'owner';

  const handleAgentNavigate = useCallback(
    (path: string) => {
      if (onRequestCloseModal) onRequestCloseModal();
      navigate(path);
    },
    [navigate, onRequestCloseModal],
  );
  const handleAgentNotify = useCallback(
    (title: string, desc?: string, kind?: 'info' | 'success' | 'warn' | 'error') => {
      showToast(desc ? `${title}: ${desc}` : title, kind === 'error' ? 'error' : kind === 'success' ? 'success' : 'info');
    },
    [],
  );

  const {
    rawData,
    openRouterStatus,
    testingConnection,
    connectionTestResult,
    testConnection,
  } = useAgentOffice({
    orgId,
    tenantName: tenant?.name,
    demoActive,
    userId,
    userRole: user?.role || 'owner',
    projects,
    transactions,
    todos,
    onNavigate: handleAgentNavigate,
    onNotify: handleAgentNotify,
  });

  const sessions = useChatWorkspaceStore((s) => s.sessions);
  const messagesBySession = useChatWorkspaceStore((s) => s.messagesBySession);
  const activeSessionId = useChatWorkspaceStore((s) => s.activeSessionId);
  const sidebarOpen = useChatWorkspaceStore((s) => s.sidebarOpen);
  const readOnlyAiMode = useChatWorkspaceStore((s) => s.readOnlyAiMode);
  const autoApproveRules = useChatWorkspaceStore((s) => s.autoApproveRules);
  const scrollTopBySession = useChatWorkspaceStore((s) => s.scrollTopBySession);
  const backgroundScanRunning = useChatWorkspaceStore((s) => s.backgroundScanRunning);
  const backgroundFixRunning = useChatWorkspaceStore((s) => s.backgroundFixRunning);
  const pendingPrefill = useChatWorkspaceStore((s) => s.pendingPrefill);

  const hydrateWorkspace = useChatWorkspaceStore((s) => s.hydrateWorkspace);
  const setSidebarOpen = useChatWorkspaceStore((s) => s.setSidebarOpen);
  const setReadOnlyAiMode = useChatWorkspaceStore((s) => s.setReadOnlyAiMode);
  const setActiveSession = useChatWorkspaceStore((s) => s.setActiveSession);
  const setScrollTop = useChatWorkspaceStore((s) => s.setScrollTop);
  const createSession = useChatWorkspaceStore((s) => s.createSession);
  const renameSession = useChatWorkspaceStore((s) => s.renameSession);
  const togglePinSession = useChatWorkspaceStore((s) => s.togglePinSession);
  const archiveSession = useChatWorkspaceStore((s) => s.archiveSession);
  const softDeleteSession = useChatWorkspaceStore((s) => s.softDeleteSession);
  const restoreSession = useChatWorkspaceStore((s) => s.restoreSession);
  const appendUserMessage = useChatWorkspaceStore((s) => s.appendUserMessage);
  const appendAssistantMessage = useChatWorkspaceStore((s) => s.appendAssistantMessage);
  const updateMessage = useChatWorkspaceStore((s) => s.updateMessage);
  const setMessageFeedback = useChatWorkspaceStore((s) => s.setMessageFeedback);
  const revokeAutoApproveRule = useChatWorkspaceStore((s) => s.revokeAutoApproveRule);
  const setPendingPrefill = useChatWorkspaceStore((s) => s.setPendingPrefill);

  const [inputText, setInputText] = useState('');
  const [refs, setRefs] = useState<ChatEntityRef[]>([]);
  const [attachments, setAttachments] = useState<ChatAttachmentItem[]>([]);
  const [contextChipDismissed, setContextChipDismissed] = useState(false);
  const [sending, setSending] = useState(false);
  const [realizationBusy, setRealizationBusy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lessonDraftFor, setLessonDraftFor] = useState<string | null>(null);
  const [lessonDraftText, setLessonDraftText] = useState('');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [quickFormOpen, setQuickFormOpen] = useState(false);
  const [sidebarSearch, setSidebarSearch] = useState('');
  const [syncBusyMessageId, setSyncBusyMessageId] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const lastRestoredSessionRef = useRef<string | null>(null);
  const activeSendSeqRef = useRef(0);

  useEffect(() => {
    void hydrateWorkspace(orgId, userId, demoActive);
  }, [orgId, userId, demoActive, hydrateWorkspace]);

  useEffect(() => {
    return bindCrossTabChatSync();
  }, []);

  useEffect(() => {
    return bindWorkspaceTwinLiveEvents(demoActive);
  }, [demoActive]);

  useEffect(() => {
    if (
      routeSessionId &&
      sessions.some((s) => s.id === routeSessionId && !s.deletedAt) &&
      activeSessionId !== routeSessionId
    ) {
      setActiveSession(routeSessionId);
    }
  }, [routeSessionId, sessions, activeSessionId, setActiveSession]);

  const pageContext = useMemo(
    () =>
      resolvePageContext({
        pathname: location.pathname,
        search: location.search,
        projects,
        estimations: rawData.estimations,
        activeEstimation,
        selectedProjectId,
      }),
    [location.pathname, location.search, projects, rawData.estimations, activeEstimation, selectedProjectId]
  );

  useEffect(() => {
    setContextChipDismissed(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    useWorkspaceJsonTwinStore.getState().syncFromRuntime({
      orgId,
      orgName: tenant?.name ?? null,
      viewerRole: user?.role || 'owner',
      pageContext,
      pathname: `${location.pathname}${location.search}`,
      projects,
      estimations: rawData.estimations,
      rawData,
      todos,
      transactions,
    });
  }, [
    orgId,
    tenant?.name,
    user?.role,
    pageContext,
    location.pathname,
    location.search,
    projects,
    rawData,
    todos,
    transactions,
  ]);

  const activeSession = useMemo(() => {
    if (routeSessionId) {
      return sessions.find((s) => s.id === routeSessionId && !s.deletedAt) ?? null;
    }
    if (startFreshWhenNoRouteSession && !activeSessionId) {
      return null;
    }
    const found = sessions.find((s) => s.id === activeSessionId && !s.deletedAt);
    if (found) return found;
    return sessions.find((s) => !s.deletedAt && !s.archived) ?? null;
  }, [sessions, activeSessionId, routeSessionId, startFreshWhenNoRouteSession]);

  const activeMessages: PersistentChatMessage[] = useMemo(() => {
    if (!activeSession) return [];
    return messagesBySession[activeSession.id] ?? [];
  }, [activeSession, messagesBySession]);

  const ensureSessionId = useCallback((): string => {
    if (activeSession) return activeSession.id;
    const created = createSession({
      initialContext: {
        routeKey: pageContext.routeKey,
        label: pageContext.label,
        domain: pageContext.domain,
        entityType: pageContext.entityType,
        entityId: pageContext.entityId,
        entityName: pageContext.entityName,
      },
      activate: true,
    });
    if (mode === 'page') {
      navigate(`/app/chat/${created.id}`, { replace: true });
    }
    return created.id;
  }, [activeSession, createSession, pageContext, mode, navigate]);

  const healthSnapshot = useMemo(
    () => getOrComputePeriodHealthSnapshot({ orgId, rawData }),
    [orgId, rawData]
  );

  const mentionDataset: MentionSearchDataset = useMemo(
    () => ({
      orgId,
      projects: rawData.projects,
      transactions: transactions.map((t) => ({
        ...t,
        org_id: orgId,
      })),
      estimations: rawData.estimations.map((e) => ({
        id: String(e.id || ''),
        org_id: orgId,
        code: e.code ? String(e.code) : undefined,
        title: String(e.title || 'Estimasi'),
        customer_name: e.customer_name ? String(e.customer_name) : undefined,
        client_name: e.customer_name ? String(e.customer_name) : undefined,
        project_id: (e.project_id || e.converted_project_id)
          ? String(e.project_id || e.converted_project_id)
          : undefined,
        updated_at: e.updated_at ? String(e.updated_at) : undefined,
      })),
      materials: rawData.pricelist.map((m) => ({
        id: String(m.id || ''),
        org_id: orgId,
        name: String(m.name || 'Material'),
        unit: m.unit ? String(m.unit) : undefined,
        unit_price: typeof m.selling_price === 'number' ? m.selling_price : undefined,
      })),
      employees: rawData.members.map((m, idx) => ({
        id: String(m.id || m.user_id || `emp-${idx}`),
        org_id: orgId,
        name: m.profile?.name || m.user_id,
        role: m.position || m.role,
      })),
    }),
    [orgId, rawData, transactions]
  );

  const scrollToBottom = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
    });
  }, []);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || !activeSession) return;
    if (lastRestoredSessionRef.current === activeSession.id) return;
    lastRestoredSessionRef.current = activeSession.id;
    const saved = scrollTopBySession[activeSession.id];
    requestAnimationFrame(() => {
      if (typeof saved === 'number' && saved > 0) {
        el.scrollTop = saved;
      } else {
        el.scrollTop = el.scrollHeight;
      }
    });
  }, [activeSession, scrollTopBySession]);

  const handleNavigateRoute = useCallback(
    (route: string) => {
      if (onRequestCloseModal) onRequestCloseModal();
      navigate(route);
    },
    [navigate, onRequestCloseModal]
  );

  const executeHealthScan = useCallback(
    async (targetSessionId?: string) => {
      const sid = targetSessionId || ensureSessionId();
      appendUserMessage({
        sessionId: sid,
        content: 'Scan & periksa kesehatan bisnis saya sekarang',
      });
      const pendingMsg = appendAssistantMessage({
        sessionId: sid,
        agentName: 'Asisten Froyek',
        content: 'Sedang memindai kondisi bisnis Anda…',
        status: 'streaming',
        blocks: [
          {
            v: 1,
            type: 'progres',
            title: 'Memeriksa kondisi bisnis Anda…',
            running: true,
            steps: [
              { label: 'Memeriksa kas & piutang jatuh tempo', state: 'berjalan' },
              { label: 'Memeriksa anggaran & progres proyek', state: 'menunggu' },
              { label: 'Menghitung skor kesehatan periode ini', state: 'menunggu' },
            ],
          },
        ],
      });
      scrollToBottom();

      const res = await runChatHealthScanFlow({
        sessionId: sid,
        orgId,
        rawData,
      });

      updateMessage(sid, pendingMsg.id, {
        content: res.content,
        blocks: res.blocks,
        toolSteps: res.toolSteps,
        status: 'done',
        modelUsed: 'Froyek Audit Deterministik',
      });
      scrollToBottom();
    },
    [
      ensureSessionId,
      appendUserMessage,
      appendAssistantMessage,
      orgId,
      rawData,
      updateMessage,
      scrollToBottom,
    ]
  );

  const executeBackgroundFix = useCallback(
    async (targetSessionId?: string) => {
      const sid = targetSessionId || ensureSessionId();
      const pendingMsg = appendAssistantMessage({
        sessionId: sid,
        agentName: 'Asisten Froyek',
        content: 'Merapikan hal-hal yang aman di latar belakang…',
        status: 'streaming',
        blocks: [
          {
            v: 1,
            type: 'progres',
            title: 'Merapikan item non-keuangan yang aman…',
            running: true,
            steps: [
              { label: 'Menjalankan perbaikan otomatis yang aman', state: 'berjalan' },
              { label: 'Menghitung ulang skor kesehatan bisnis', state: 'menunggu' },
              { label: 'Menyiapkan kartu keputusan untuk Anda', state: 'menunggu' },
            ],
          },
        ],
      });
      scrollToBottom();

      const res = await runChatBackgroundFixFlow({
        sessionId: sid,
        orgId,
        rawData,
      });

      updateMessage(sid, pendingMsg.id, {
        content: res.content,
        blocks: res.blocks,
        toolSteps: res.toolSteps,
        status: 'done',
        modelUsed: 'Froyek Perbaikan Aman',
      });
      scrollToBottom();
    },
    [ensureSessionId, appendAssistantMessage, orgId, rawData, updateMessage, scrollToBottom]
  );

  const sendPrompt = useCallback(
    async (
      rawPrompt: string,
      customRefs?: ChatEntityRef[],
      customAttachments?: ChatAttachmentItem[],
      opts?: { fromVoice?: boolean }
    ) => {
      const clean = rawPrompt.trim();
      const attList = customAttachments ?? [];
      if (!clean && attList.length === 0) return;

      const lowerCmd = clean.toLowerCase();
      if (lowerCmd === '/baru') {
        lastRestoredSessionRef.current = null;
        const created = createSession({
          initialContext: {
            routeKey: pageContext.routeKey,
            label: pageContext.label,
            domain: pageContext.domain,
            entityType: pageContext.entityType,
            entityId: pageContext.entityId,
            entityName: pageContext.entityName,
          },
        });
        setMobileDrawerOpen(false);
        if (mode === 'page') {
          navigate(`/app/chat/${created.id}`);
        }
        return;
      }
      if (lowerCmd === '/catat') {
        setQuickFormOpen(true);
        return;
      }
      if (lowerCmd === '/foto') {
        showToast('Klik tombol (+) lalu pilih "Upload gambar / foto" untuk mengunggah foto.', 'info');
        return;
      }
      if (lowerCmd === '/scan' || clean === '__START_BACKGROUND_FIX__' || /^perbaiki(\s+sekarang)?$/i.test(clean)) {
        if (lowerCmd === '/scan') {
          await executeHealthScan();
        } else {
          await executeBackgroundFix();
        }
        return;
      }

      const sid = ensureSessionId();
      const activeRefs = customRefs ?? refs;
      const effectiveText =
        clean || `Lampirkan ${attList.length} foto (${attList.map((a) => a.name).join(', ')})`;

      const sendSeq = ++activeSendSeqRef.current;
      setSending(true);
      appendUserMessage({
        sessionId: sid,
        content: effectiveText,
        refs: activeRefs,
        attachments: attList,
      });

      const assistantPlaceholder = appendAssistantMessage({
        sessionId: sid,
        agentName: 'Asisten Froyek',
        content: 'Memeriksa data…',
        status: 'streaming',
        blocks: [
          {
            v: 1,
            type: 'progres',
            title: 'Menyiapkan jawaban dari data organisasi Anda…',
            running: true,
            steps: [{ label: 'Membaca konteks & data bisnis', state: 'berjalan' }],
          },
        ],
      });
      scrollToBottom();

      try {
        const currentSess = useChatWorkspaceStore
          .getState()
          .sessions.find((s) => s.id === sid);
        const effectiveContext = contextChipDismissed
          ? {
              routeKey: 'home',
              label: 'Ringkasan Bisnis',
              domain: 'umum' as const,
              relevantTools: [],
              defaultChipLabel: null,
            }
          : pageContext;

        const viewerRole: ViewerRole =
          (user?.role as ViewerRole | undefined) ?? 'owner';

        const recentHistory = (messagesBySession[sid] ?? [])
          .filter((m) => m.id !== assistantPlaceholder.id && m.status !== 'streaming')
          .slice(-8)
          .map((m) => ({ role: m.role, content: m.content }));

        const res = await Promise.race([
          runChatCommand({
            sessionId: sid,
            text: effectiveText,
            refs: activeRefs,
            attachments: attList,
            pageContext: effectiveContext,
            rawData,
            orgId,
            demoActive,
            viewerRole,
            isVoiceTranscript: opts?.fromVoice,
            allowEstimatorInfo: Boolean(estimatorLicensed) || demoActive,
            rollingSummary: currentSess?.rollingSummary,
            recentMessages: recentHistory,
            onStatus: (label) => {
              updateMessage(sid, assistantPlaceholder.id, {
                content: label,
                blocks: [
                  {
                    v: 1,
                    type: 'progres',
                    title: label,
                    running: true,
                    steps: [{ label, state: 'berjalan' }],
                  },
                ],
              });
            },
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Permintaan AI melebihi batas waktu 42 detik. Silakan coba lagi.')), 42000)
          ),
        ]);

        updateMessage(sid, assistantPlaceholder.id, {
          content: res.content,
          blocks: res.blocks,
          toolSteps: res.toolSteps,
          modelUsed: res.modelUsed,
          degraded: res.degraded,
          status: res.errorMessage ? 'error' : 'done',
          errorMessage: res.errorMessage ?? null,
          sourceCitation: res.sourceCitation ?? null,
          quickReplies: res.quickReplies,
          traceId: res.traceId ?? null,
        });

        // Jalankan aksi kontrol aplikasi langsung (navigasi halaman, buka proyek, mulai scan, atau form input cepat)
        if (res.appControlActions && res.appControlActions.length > 0) {
          for (const act of res.appControlActions) {
            if (act.kind === 'trigger_scan') {
              void executeHealthScan(sid);
            } else if (act.kind === 'open_quick_input') {
              setQuickFormOpen(true);
            } else if ((act.kind === 'navigate' || act.kind === 'open_project') && act.route) {
              handleNavigateRoute(act.route);
            }
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Terjadi kendala saat memproses pesan.';
        updateMessage(sid, assistantPlaceholder.id, {
          content: msg,
          blocks: [{ v: 1, type: 'teks', content: msg }],
          status: 'error',
          errorMessage: msg,
        });
      } finally {
        if (activeSendSeqRef.current === sendSeq) {
          setSending(false);
        }
        scrollToBottom();
      }
    },
    [
      refs,
      ensureSessionId,
      appendUserMessage,
      appendAssistantMessage,
      contextChipDismissed,
      pageContext,
      user?.role,
      rawData,
      orgId,
      demoActive,
      estimatorLicensed,
      updateMessage,
      scrollToBottom,
      executeBackgroundFix,
      executeHealthScan,
      handleNavigateRoute,
    ]
  );

  // Konsumsi prefill dari openChat()
  useEffect(() => {
    if (!pendingPrefill) return;
    const item = pendingPrefill;
    setPendingPrefill(null);

    if (item.autoStartScan) {
      void executeHealthScan();
      return;
    }
    if (item.refs && item.refs.length > 0) {
      setRefs(item.refs);
    }
    if (item.prompt) {
      setInputText(item.prompt);
    }
  }, [pendingPrefill, setPendingPrefill, executeHealthScan]);

  const handleComposerSubmit = (opts?: { fromVoice?: boolean }) => {
    const text = inputText;
    const currentRefs = refs;
    const currentAtts = attachments;
    setInputText('');
    setRefs([]);
    setAttachments([]);
    void sendPrompt(text, currentRefs, currentAtts, opts);
  };

  const handleEditRealizationRow = (
    messageId: string,
    batchId: string,
    rowId: string,
    patch: Partial<{
      date: string;
      item: string;
      nominal: number;
      projectId: string | null;
      projectName: string | null;
      rapItemId: string | null;
      rapItemName: string | null;
      category: RealizationCategory;
      fundingType: 'kas' | 'hutang_pihak';
      fundingPartyName: string | null;
      quantity: number | null;
      unit: string | null;
    }>
  ) => {
    if (!activeSession) return;
    useChatWorkspaceStore.getState().updateBlockStatus(
      activeSession.id,
      messageId,
      (b) => b.type === 'pratinjau_realisasi' && b.batchId === batchId,
      (b): ChatRichBlock =>
        b.type === 'pratinjau_realisasi'
          ? {
              ...b,
              preview: applyRowPatchToPreview(b.preview, rowId, patch, b.projects, b.rapItems),
            }
          : b
    );
    // AUD-017: pengguna mengoreksi baris pratinjau → simpan sebagai pelajaran agar tidak mengulang.
    if (orgId && orgId !== 'demo') {
      if (patch.projectId !== undefined && patch.projectName) {
        recordAiLesson({
          orgId,
          kind: 'preferensi',
          rule: `Baris "${patch.item ?? rowId}" harus masuk ke proyek ${patch.projectName}.`,
          topic: patch.item ?? null,
          source: 'koreksi_chat',
        });
      }
      if (patch.rapItemId !== undefined) {
        recordAiLesson({
          orgId,
          kind: 'preferensi',
          rule: patch.rapItemId
            ? `Baris "${patch.item ?? rowId}" dicentang ke pos RAP "${patch.rapItemName ?? patch.rapItemId}".`
            : `Baris "${patch.item ?? rowId}" tidak dicentang ke pos RAP mana pun.`,
          topic: patch.item ?? null,
          source: 'koreksi_chat',
        });
      }
    }
  };

  const handleRealizationClarifyOption = (
    messageId: string,
    batchId: string,
    questionId: string,
    option: ClarificationOption
  ) => {
    if (!activeSession) return;
    useChatWorkspaceStore.getState().updateBlockStatus(
      activeSession.id,
      messageId,
      (b) => b.type === 'pratinjau_realisasi' && b.batchId === batchId,
      (b): ChatRichBlock =>
        b.type === 'pratinjau_realisasi'
          ? {
              ...b,
              preview: applyClarificationOptionToPreview(
                b.preview,
                questionId,
                option,
                b.projects,
                b.rapItems,
              ),
            }
          : b
    );
  };

  const handleApproveRealizationBatch = async (messageId: string, batchId: string) => {
    if (!activeSession) return;
    const msg = (messagesBySession[activeSession.id] ?? []).find((m) => m.id === messageId);
    const block = msg?.blocks.find(
      (b) => b.type === 'pratinjau_realisasi' && b.batchId === batchId
    );
    if (!block || block.type !== 'pratinjau_realisasi') return;

    setRealizationBusy(true);
    try {
      const viewerRole: ViewerRole = (user?.role as ViewerRole | undefined) ?? 'owner';
      const res = await approveRealizationBatch({
        orgId,
        userId: user?.id ?? null,
        viewerRole,
        demoActive,
        preview: block.preview,
        onlyReadyRows: true,
        ownerConfirmedIntero: true,
        readOnly: readOnlyAiMode,
      });

      if (!res.ok) {
        showToast(res.message, 'info');
        return;
      }

      const approvedSet = new Set(res.approvedRowIds ?? []);
      useChatWorkspaceStore.getState().updateBlockStatus(
        activeSession.id,
        messageId,
        (b) => b.type === 'pratinjau_realisasi' && b.batchId === batchId,
        (b): ChatRichBlock => {
          if (b.type !== 'pratinjau_realisasi') return b;
          const updatedRows = b.preview.rows.map((r) =>
            approvedSet.has(r.rowId) ? { ...r, approved: true } : r
          );
          const unapprovedRows = updatedRows.filter((r) => !r.approved);
          const unapprovedReady = unapprovedRows.filter((r) => r.readyToApprove);
          const prevRecordedCount = b.recordedCount ?? 0;
          const prevRecordedTotal = b.recordedTotal ?? 0;
          const nextStatus = unapprovedRows.length === 0 ? 'tercatat' : 'sebagian_tercatat';
          return {
            ...b,
            preview: {
              ...b.preview,
              rows: updatedRows,
              readyCount: unapprovedReady.length,
              readyTotalNominal: unapprovedReady.reduce((s, r) => s + r.nominal, 0),
              needsCheckCount: unapprovedRows.filter((r) => r.needsCheck).length,
            },
            status: nextStatus,
            undoGroupId: res.undoGroupId ?? b.undoGroupId,
            recordedCount: prevRecordedCount + res.recordedCount,
            recordedTotal: prevRecordedTotal + res.recordedTotal,
            resultNote:
              nextStatus === 'sebagian_tercatat'
                ? `${res.message} Sisa ${unapprovedRows.length} baris masih bisa Anda lengkapi dan setujui di bawah.`
                : res.message,
          };
        }
      );
      showToast(res.message, 'success');
      if (orgId && orgId !== 'demo') {
        const rowText = block.preview.rows.map((r) => r.item ?? '').join(' ').slice(0, 400);
        reinforceRelevantAiLessons(orgId, rowText || msg?.content || 'realisasi');
      }
    } finally {
      setRealizationBusy(false);
    }
  };

  const handleCancelRealizationBatch = (messageId: string, batchId: string) => {
    if (!activeSession) return;
    useChatWorkspaceStore.getState().updateBlockStatus(
      activeSession.id,
      messageId,
      (b) => b.type === 'pratinjau_realisasi' && b.batchId === batchId,
      (b): ChatRichBlock =>
        b.type === 'pratinjau_realisasi' ? { ...b, status: 'dibatalkan' } : b
    );
  };

  const handleUndoRealizationBatch = async (
    messageId: string,
    batchId: string,
    undoGroupId: string
  ) => {
    if (!activeSession) return;
    setRealizationBusy(true);
    try {
      const res = await undoRealizationBatch({
        orgId,
        userId: user?.id ?? null,
        demoActive,
        undoGroupId,
      });
      if (!res.ok) {
        showToast(res.message, 'info');
        return;
      }
      useChatWorkspaceStore.getState().updateBlockStatus(
        activeSession.id,
        messageId,
        (b) => b.type === 'pratinjau_realisasi' && b.batchId === batchId,
        (b): ChatRichBlock =>
          b.type === 'pratinjau_realisasi'
            ? { ...b, status: 'diurungkan', resultNote: res.message }
            : b
      );
      showToast(res.message, 'success');
    } finally {
      setRealizationBusy(false);
    }
  };

  const handleApproveRealizationRule = async (
    messageId: string,
    batchId: string,
    rule: RuleSuggestion
  ) => {
    if (!activeSession) return;
    const res = await approveRealizationRuleSuggestion({
      orgId,
      userId: user?.id ?? null,
      demoActive,
      suggestion: rule,
    });
    if (!res.ok) {
      showToast(res.message, 'info');
      return;
    }
    useChatWorkspaceStore.getState().updateBlockStatus(
      activeSession.id,
      messageId,
      (b) => b.type === 'pratinjau_realisasi' && b.batchId === batchId,
      (b): ChatRichBlock =>
        b.type === 'pratinjau_realisasi'
          ? {
              ...b,
              preview: {
                ...b.preview,
                suggestedRules: b.preview.suggestedRules.filter((r) => r.id !== rule.id),
              },
            }
          : b
    );
    showToast(res.message, 'success');
  };

  const handleSlashCommand = (cmd: '/catat' | '/scan' | '/foto' | '/baru') => {
    if (cmd === '/catat') {
      setQuickFormOpen(true);
    } else if (cmd === '/scan') {
      void executeHealthScan();
    } else if (cmd === '/baru') {
      activeSendSeqRef.current += 1;
      setSending(false);
      const created = createSession({
        initialContext: {
          routeKey: pageContext.routeKey,
          label: pageContext.label,
          domain: pageContext.domain,
          entityType: pageContext.entityType,
          entityId: pageContext.entityId,
          entityName: pageContext.entityName,
        },
      });
      if (mode === 'page') navigate(`/app/chat/${created.id}`);
    }
  };

  const handleSelectSession = (sessionId: string) => {
    lastRestoredSessionRef.current = null;
    setActiveSession(sessionId);
    setMobileDrawerOpen(false);
    if (mode === 'page') {
      navigate(`/app/chat/${sessionId}`);
    }
  };

  const handleNewChat = () => {
    activeSendSeqRef.current += 1;
    setSending(false);
    lastRestoredSessionRef.current = null;
    const created = createSession({
      initialContext: {
        routeKey: pageContext.routeKey,
        label: pageContext.label,
        domain: pageContext.domain,
        entityType: pageContext.entityType,
        entityId: pageContext.entityId,
        entityName: pageContext.entityName,
      },
    });
    setMobileDrawerOpen(false);
    if (mode === 'page') {
      navigate(`/app/chat/${created.id}`);
    }
  };

  const handleApproveActionCard = (messageId: string, block: ChatActionCardBlock) => {
    if (!activeSession) return;
    void executeApprovedChatActionBlock({
      sessionId: activeSession.id,
      messageId,
      block,
      orgId,
      demoActive,
    }).then((res) => {
      showToast(res.resultText, res.ok ? 'success' : 'info');
      scrollToBottom();
    });
  };

  const handleCancelActionCard = (messageId: string, actionId: string) => {
    if (!activeSession) return;
    useChatWorkspaceStore
      .getState()
      .updateBlockStatus(
        activeSession.id,
        messageId,
        (b) => b.type === 'kartu_tindakan' && b.actionId === actionId,
        (b): ChatRichBlock => (b.type === 'kartu_tindakan' ? { ...b, status: 'dibatalkan' } : b)
      );
  };

  const handleScanDecision = (
    messageId: string,
    block: ChatScanDecisionBlock,
    decision: 'setuju' | 'selalu_setuju' | 'tunda_besok' | 'tunda_minggu'
  ) => {
    if (!activeSession) return;
    const res = applyScanDecisionAction({
      sessionId: activeSession.id,
      messageId,
      block,
      decision,
      orgId,
      rawData,
    });
    showToast(res.note, res.ok ? 'success' : 'info');
  };

  const handleUndoGroup = (messageId: string, undoGroupId: string) => {
    if (!activeSession) return;
    void undoFixGroupAsync({
      undoGroupId,
      sessionId: activeSession.id,
      messageId,
      orgId,
      rawData,
    }).then((res) => {
      showToast(res.note, res.ok ? 'success' : 'error');
      scrollToBottom();
    });
  };

  const handleRetryFailedMessage = (failedAssistantMsg: PersistentChatMessage) => {
    if (!activeSession) return;
    const list = messagesBySession[activeSession.id] ?? [];
    const idx = list.findIndex((m) => m.id === failedAssistantMsg.id);
    for (let i = idx - 1; i >= 0; i--) {
      if (list[i].role === 'user') {
        void sendPrompt(list[i].content, list[i].refs, list[i].attachments);
        return;
      }
    }
  };

  const handleSyncLocalFallback = useCallback(async (messageId: string, sessionId: string) => {
    setSyncBusyMessageId(messageId);
    setSyncError(null);
    try {
      const res = await useChatWorkspaceStore.getState().syncLocalFallbackMessages(sessionId);
      if (!res.ok) {
        const msg = res.error || 'Gagal menyinkronkan pesan ke server.';
        setSyncError(msg);
        showToast(msg, 'error');
        return;
      }
      if (res.syncedMessages > 0) {
        showToast(`${res.syncedMessages} pesan tersinkron ke server.`, 'success');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyinkronkan pesan ke server.';
      setSyncError(msg);
      showToast(msg, 'error');
    } finally {
      setSyncBusyMessageId(null);
    }
  }, []);

  const topQuestions = useMemo(
    () => [
      {
        id: 'q1',
        label: 'Apa yang perlu dibereskan?',
        prompt: 'Lihat rinciannya',
      },
      {
        id: 'q2',
        label: 'Lihat grafik kas bulan ini',
        prompt: 'Lihat grafik kas bulan ini',
      },
      {
        id: 'q3',
        label: 'Piutang jatuh tempo',
        prompt: 'Tampilkan tabel piutang jatuh tempo',
      },
    ],
    []
  );

  return (
    <div
      data-testid={mode === 'page' ? 'froyek-chat-page' : 'froyek-chat-modal-workspace'}
      style={{ colorScheme: 'light' }}
      className="relative flex h-full w-full overflow-hidden bg-slate-50 text-slate-900"
    >
      {sidebarOpen && (
        <div className="hidden lg:block w-72 shrink-0 h-full">
          <ChatSidebar
            sessions={sessions}
            activeSessionId={activeSession?.id ?? null}
            searchQuery={sidebarSearch}
            onSearchChange={setSidebarSearch}
            onSelectSession={handleSelectSession}
            onNewChat={handleNewChat}
            onRenameSession={(id, title) => renameSession(id, title, false)}
            onTogglePin={togglePinSession}
            onArchiveSession={archiveSession}
            onSoftDeleteSession={softDeleteSession}
            onRestoreSession={restoreSession}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        </div>
      )}

      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw] h-full bg-white shadow-2xl">
            <ChatSidebar
              sessions={sessions}
              activeSessionId={activeSession?.id ?? null}
              searchQuery={sidebarSearch}
              onSearchChange={setSidebarSearch}
              onSelectSession={handleSelectSession}
              onNewChat={handleNewChat}
              onRenameSession={(id, title) => renameSession(id, title, false)}
              onTogglePin={togglePinSession}
              onArchiveSession={archiveSession}
              onSoftDeleteSession={softDeleteSession}
              onRestoreSession={restoreSession}
              onOpenSettings={() => {
                setMobileDrawerOpen(false);
                setSettingsOpen(true);
              }}
              onCloseMobile={() => setMobileDrawerOpen(false)}
            />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col h-full">
        <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              aria-label="Buka daftar riwayat percakapan"
              data-testid="chat-toggle-sidebar-btn"
              onClick={() => {
                if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                  setMobileDrawerOpen(true);
                } else {
                  setSidebarOpen(!sidebarOpen);
                }
              }}
              className="grid h-8 w-8 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
            >
              <PanelLeft className="h-4 w-4" />
            </button>

            <div className="min-w-0">
              <h1 className="truncate text-xs sm:text-sm font-bold text-slate-900">
                {activeSession?.title || 'Chat AI Froyek'}
              </h1>
            </div>

            {(backgroundScanRunning || backgroundFixRunning) && (
              <span
                data-testid="chat-background-running-pill"
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 animate-ping" />
                <span>{backgroundFixRunning ? 'Merapikan…' : 'Memindai…'}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleNewChat}
              title="Mulai chat baru"
              data-testid="chat-header-new-btn"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:border-emerald-500"
            >
              <Plus className="h-3.5 w-3.5 text-emerald-700" />
              <span className="hidden sm:inline">Baru</span>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              title="Pengaturan AI"
              aria-label="Pengaturan AI"
              data-testid="chat-header-settings-btn"
              className="grid h-8 w-8 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              <Settings2 className="h-4 w-4" />
            </button>

            {mode === 'modal' && (
              <>
                <button
                  type="button"
                  title="Buka halaman penuh"
                  aria-label="Buka halaman penuh"
                  data-testid="chat-open-fullpage-btn"
                  onClick={() => {
                    const sid = activeSession?.id;
                    if (onRequestCloseModal) onRequestCloseModal();
                    navigate(sid ? `/app/chat/${sid}` : '/app/chat');
                  }}
                  className="grid h-8 w-8 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                >
                  <Maximize2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  title="Tutup"
                  aria-label="Tutup jendela chat"
                  data-testid="chat-close-modal-btn"
                  onClick={onRequestCloseModal}
                  className="grid h-8 w-8 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                >
                  <X className="h-4 w-4" />
                </button>
              </>
            )}
          </div>
        </header>

        {syncError && (
          <div
            role="alert"
            className="mx-3 mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-800 sm:mx-6"
          >
            {syncError}
          </div>
        )}

        <div
          ref={scrollContainerRef}
          onScroll={(e) => {
            if (activeSession) {
              setScrollTop(activeSession.id, e.currentTarget.scrollTop);
            }
          }}
          className="flex-1 overflow-y-auto px-3 py-4 sm:px-6"
        >
          <div className="mx-auto max-w-3xl space-y-4">
            {activeMessages.length === 0 ? (
              <div
                data-testid="chat-empty-welcome"
                className="py-4 sm:py-8 space-y-5"
              >
                <div className="space-y-1.5 text-center">
                  <div className="mx-auto grid h-11 w-11 place-items-center rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <Sparkles className="h-5 w-5" />
                  </div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900">
                    Halo{user?.name ? `, ${user.name.split(' ')[0]}` : ''}! Apa yang ingin kita bereskan?
                  </h2>
                  <p className="text-xs text-slate-600 max-w-md mx-auto">
                    Tempel catatan pengeluaran WA, bicara lewat mikrofon, tanya data usaha, atau minta AI membuka halaman & proyek (bisa sebut nama proyek, owner, atau lokasi).
                  </p>
                </div>

                <div
                  data-testid="chat-health-welcome-card"
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                      Kesehatan Bisnis Periode {healthSnapshot.periode}
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span className="text-xl font-extrabold text-slate-900 tabular-nums">
                        {healthSnapshot.skor ?? '—'}/100
                      </span>
                      <span className="text-xs text-slate-600">
                        · {healthSnapshot.jumlahPerluPerhatian} hal perlu perhatian
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="chat-welcome-scan-btn"
                    onClick={() => void executeHealthScan()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 shrink-0"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Scan & perbaiki</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {topQuestions.map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      data-testid={`chat-starter-${q.id}`}
                      onClick={() => void sendPrompt(q.prompt)}
                      className="rounded-xl border border-slate-200 bg-white p-3 text-left text-xs font-semibold text-slate-800 hover:border-emerald-500 hover:bg-emerald-50/40 transition-colors"
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              activeMessages.map((msg, mIdx) => {
                const isUser = msg.role === 'user';
                const isLastAssistant =
                  !isUser && mIdx === activeMessages.length - 1 && msg.status === 'done';

                return (
                  <div
                    key={msg.id}
                    data-testid={`chat-msg-${msg.role}`}
                    className={cn('flex flex-col', isUser ? 'items-end' : 'items-start')}
                  >
                    {isUser ? (
                      <div className="max-w-[88%] sm:max-w-[78%] rounded-2xl rounded-tr-sm bg-emerald-600 px-3.5 py-2.5 text-[13px] text-white shadow-sm space-y-1.5">
                        {msg.refs.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {msg.refs.map((r) => (
                              <span
                                key={`${r.tipe}:${r.id}`}
                                className="rounded bg-black/15 px-1.5 py-0.5 text-[10px] font-semibold"
                              >
                                @{r.nama}
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="whitespace-pre-wrap leading-relaxed">{msg.content}</div>
                        {msg.attachments.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {msg.attachments.map((att) =>
                              att.dataUrl ? (
                                <img
                                  key={att.id}
                                  src={att.dataUrl}
                                  alt={att.name}
                                  className="h-16 w-16 rounded-lg object-cover border border-white/25"
                                />
                              ) : (
                                <span key={att.id} className="text-[11px] underline">
                                  {att.name}
                                </span>
                              )
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="w-full max-w-full space-y-2 rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 shadow-xs">
                        <ChatMessageBlocks
                          messageId={msg.id}
                          blocks={msg.blocks}
                          readOnlyMode={readOnlyAiMode}
                          realizationBusy={realizationBusy}
                          onNavigate={handleNavigateRoute}
                          onSendPrompt={(p) => void sendPrompt(p)}
                          onApproveActionCard={handleApproveActionCard}
                          onCancelActionCard={handleCancelActionCard}
                          onScanDecision={handleScanDecision}
                          onUndoGroup={handleUndoGroup}
                          onEditRealizationRow={handleEditRealizationRow}
                          onRealizationClarifyOption={handleRealizationClarifyOption}
                          onApproveRealizationBatch={(mId, bId) =>
                            void handleApproveRealizationBatch(mId, bId)
                          }
                          onCancelRealizationBatch={handleCancelRealizationBatch}
                          onUndoRealizationBatch={(mId, bId, uId) =>
                            void handleUndoRealizationBatch(mId, bId, uId)
                          }
                          onApproveRealizationRule={(mId, bId, rule) =>
                            void handleApproveRealizationRule(mId, bId, rule)
                          }
                        />

                        {msg.status === 'error' && (
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              data-testid="chat-retry-btn"
                              onClick={() => handleRetryFailedMessage(msg)}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                            >
                              <RefreshCw className="h-3 w-3" />
                              <span>Coba lagi</span>
                            </button>
                          </div>
                        )}

                        {msg.toolSteps && msg.toolSteps.length > 0 && msg.status !== 'streaming' && (
                          <details className="group pt-1 text-[11px] text-slate-600">
                            <summary className="inline-flex cursor-pointer list-none items-center gap-1 font-medium hover:text-slate-900">
                              <ChevronRight className="h-3 w-3 transition-transform group-open:rotate-90" />
                              <span>Lihat langkah AI ({msg.toolSteps.length})</span>
                            </summary>
                            <ul className="mt-1.5 space-y-1 border-l-2 border-slate-200 pl-3 text-[11px]">
                              {msg.toolSteps.map((step, sIdx) => (
                                <li key={sIdx}>{step}</li>
                              ))}
                            </ul>
                          </details>
                        )}

                        {msg.status === 'done' && (
                          <div className="flex items-center justify-between gap-2 pt-1 text-slate-600">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                title="Salin jawaban"
                                aria-label="Salin jawaban"
                                onClick={() => {
                                  if (typeof navigator !== 'undefined' && navigator.clipboard) {
                                    void navigator.clipboard.writeText(msg.content);
                                    showToast('Jawaban disalin.', 'success');
                                  }
                                }}
                                className="rounded p-1 hover:bg-slate-100 hover:text-slate-900"
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Jawaban membantu"
                                aria-label="Jawaban membantu"
                                onClick={() => {
                                  if (!activeSession) return;
                                  const next = msg.feedback === 'up' ? null : 'up';
                                  setMessageFeedback(activeSession.id, msg.id, next);
                                  if (next) {
                                    if (msg.traceId) void sendAnswerFeedback(msg.traceId, next);
                                    if (orgId && orgId !== 'demo') reinforceRelevantAiLessons(orgId, msg.content);
                                  }
                                }}
                                className={cn(
                                  'rounded p-1 hover:bg-slate-100',
                                  msg.feedback === 'up' ? 'text-emerald-700' : 'hover:text-slate-900'
                                )}
                              >
                                <ThumbsUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Kurang tepat"
                                aria-label="Kurang tepat"
                                onClick={() => {
                                  if (!activeSession) return;
                                  const next = msg.feedback === 'down' ? null : 'down';
                                  setMessageFeedback(activeSession.id, msg.id, next);
                                  if (next && msg.traceId) void sendAnswerFeedback(msg.traceId, next);
                                  if (next === 'down') {
                                    const undoBlk = msg.blocks?.find(
                                      (b) => b.type === 'hasil_dengan_undo' && !b.undone,
                                    );
                                    reportAiIncident({
                                      orgId,
                                      orgName: tenant?.name ?? null,
                                      userId,
                                      sessionId: activeSession.id,
                                      messageId: msg.id,
                                      kind: 'salah_pekerjaan',
                                      errorCode: 'USER_FLAGGED_WRONG_WORK',
                                      title: 'Pengguna menandai jawaban/pekerjaan AI kurang tepat (👎)',
                                      detail: msg.content.slice(0, 280),
                                      undoGroupId:
                                        undoBlk && undoBlk.type === 'hasil_dengan_undo'
                                          ? undoBlk.undoGroupId
                                          : null,
                                      recoveryStatus: 'perlu_ditinjau',
                                    });
                                    showToast(
                                      'Laporan tercatat di Super Admin (Laporan Kesalahan AI).',
                                      'info',
                                    );
                                  }
                                }}
                                className={cn(
                                  'rounded p-1 hover:bg-slate-100',
                                  msg.feedback === 'down' ? 'text-rose-700' : 'hover:text-slate-900'
                                )}
                              >
                                <ThumbsDown className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            {msg.feedback === 'down' && (
                              <div className="mt-1.5 rounded-lg border border-rose-200 bg-rose-50/60 p-2 space-y-1.5">
                                {lessonDraftFor === msg.id ? (
                                  <>
                                    <textarea
                                      value={lessonDraftText}
                                      onChange={(e) => setLessonDraftText(e.target.value)}
                                      rows={2}
                                      maxLength={280}
                                      placeholder="Apa yang seharusnya? Contoh: 'Dewi itu proyek Kc Karet Verita' atau 'selalu sebut harga setelah PPN'"
                                      className="w-full rounded border border-rose-200 bg-white p-1.5 text-xs text-slate-800 outline-none focus:border-rose-400"
                                    />
                                    <div className="flex gap-1.5">
                                      <button
                                        type="button"
                                        disabled={lessonDraftText.trim().length < 4}
                                        onClick={() => {
                                          if (!activeSession) return;
                                          const rule = lessonDraftText.trim();
                                          if (rule.length < 4) return;
                                          const prevUser = activeMessages
                                            .slice(0, mIdx)
                                            .reverse()
                                            .find((m) => m.role === 'user');
                                          recordAiLesson({
                                            orgId,
                                            kind: /^(selalu|jangan|utamakan|pakai)\b/i.test(rule)
                                              ? 'preferensi'
                                              : 'koreksi',
                                            rule,
                                            topic: prevUser?.content ?? null,
                                            wrongExample: msg.content,
                                            source: 'feedback_turun',
                                          });
                                          setLessonDraftFor(null);
                                          setLessonDraftText('');
                                          showToast('Pelajaran disimpan — AI akan mengingatnya.', 'success');
                                        }}
                                        className="rounded bg-rose-700 px-2 py-1 text-[11px] font-semibold text-white disabled:opacity-40"
                                      >
                                        Simpan pelajaran
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setLessonDraftFor(null);
                                          setLessonDraftText('');
                                        }}
                                        className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-600"
                                      >
                                        Batal
                                      </button>
                                    </div>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setLessonDraftFor(msg.id);
                                      setLessonDraftText('');
                                    }}
                                    className="text-[11px] font-semibold text-rose-800 hover:underline"
                                  >
                                    Ajari AI: apa yang seharusnya? →
                                  </button>
                                )}
                              </div>
                            )}
                            {msg.sourceCitation && (
                              <span className="truncate text-[10px]">{msg.sourceCitation}</span>
                            )}
                            {msg.localFallback && (
                              <span className="inline-flex items-center gap-1">
                                <span
                                  className="rounded-full border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900"
                                  title="Pesan tersimpan lokal di browser ini karena koneksi ke server sempat terputus"
                                >
                                  Tersimpan di perangkat
                                </span>
                                <button
                                  type="button"
                                  disabled={syncBusyMessageId === msg.id}
                                  onClick={() => void handleSyncLocalFallback(msg.id, msg.sessionId)}
                                  className="rounded-full border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                                >
                                  {syncBusyMessageId === msg.id ? 'Menyinkronkan...' : 'Sinkronkan'}
                                </button>
                              </span>
                            )}
                          </div>
                        )}

                        {isLastAssistant && msg.quickReplies && msg.quickReplies.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {msg.quickReplies.map((qr) => (
                              <button
                                key={qr}
                                type="button"
                                onClick={() => void sendPrompt(qr)}
                                className="rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-800 hover:border-emerald-500 hover:text-emerald-800 transition-colors"
                              >
                                {qr}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        <ChatComposer
          value={inputText}
          onChange={setInputText}
          refs={refs}
          onRefsChange={setRefs}
          attachments={attachments}
          onAttachmentsChange={setAttachments}
          contextChip={pageContext}
          contextChipDismissed={contextChipDismissed}
          onDismissContextChip={() => setContextChipDismissed(true)}
          dataset={mentionDataset}
          demoActive={demoActive}
          sending={sending}
          readOnlyMode={readOnlyAiMode}
          onSubmit={handleComposerSubmit}
          onSlashCommand={handleSlashCommand}
        />
      </div>

      <ChatAiSettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        readOnlyAiMode={readOnlyAiMode}
        onToggleReadOnly={setReadOnlyAiMode}
        autoApproveRules={autoApproveRules}
        onRevokeRule={revokeAutoApproveRule}
        connectionConnected={Boolean(connectionTestResult?.ok || openRouterStatus?.configured)}
        connectionSummary={
          connectionTestResult?.error ||
          connectionTestResult?.replyPreview ||
          (openRouterStatus?.configured
            ? `Kunci OpenRouter aktif (${openRouterStatus.hint || 'tersimpan'})`
            : 'Belum ada kunci OpenRouter — menggunakan mesin deterministik lokal')
        }
        testingConnection={testingConnection}
        onTestConnection={() => {
          void testConnection();
        }}
        isOwner={(user?.role || 'owner') === 'owner'}
      />

      {quickFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3">
          <div className="relative w-full max-w-xl max-h-[88vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <h3 className="text-sm font-bold text-slate-900">Formulir Input Cepat (/catat)</h3>
              <button
                type="button"
                onClick={() => setQuickFormOpen(false)}
                className="rounded-lg p-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-2">
              <CommandModal forceQuickMode onSwitchToChat={() => setQuickFormOpen(false)} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
