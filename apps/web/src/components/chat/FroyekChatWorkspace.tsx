import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  Copy,
  Check,
  Maximize2,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  ScanSearch,
  ThumbsDown,
  ThumbsUp,
  Wifi,
  X,
} from 'lucide-react';
import type {
  ChatActionCardBlock,
  ChatEntityRef,
  ChatRealizationPreviewBlock,
  ChatScanDecisionBlock,
} from '../../lib/chat/chatBlocks';
import type { ClarificationOption, RealizationCategory, ViewerRole } from '@agent-core/realization/index';
import {
  applyClarificationOptionToPreview,
  applyRowPatchToPreview,
  approveRealizationBatch,
  markRowsApprovedInPreview,
  saveApprovedRealizationRule,
  undoRealizationBatch,
} from '../../services/realizationChatService';
import { resolvePageContext } from '../../lib/chat/pageContextRegistry';
import { useAgentOffice } from '../../hooks/useAgentOffice';
import { useAppStore } from '../../store/appStore';
import { showToast } from '../../store/uiStore';
import {
  bindCrossTabChatSync,
  useChatWorkspaceStore,
} from '../../store/chatWorkspaceStore';
import {
  applyScanDecisionAction,
  executeApprovedChatActionBlock,
  runChatBackgroundFixFlow,
  runChatCommand,
  runChatHealthScanFlow,
  undoFixGroup,
} from '../../services/chatCommandEngine';
import { sendAnswerFeedback } from '../../services/answerEngineService';
import { isTimeMachineActive } from '../../store/timeMachineStore';
import { isDemoOrInvalidUuid } from '../../lib/demo/demoMode';
import { useEntitlement } from '../../hooks/useEntitlement';
import { isAdminFullAccess } from '../../lib/entitlement';
import { ChatAiSettingsDrawer } from './ChatAiSettingsDrawer';
import { ChatComposer, type ComposerAttachmentItem } from './ChatComposer';
import { ChatMessageBlocks } from './ChatMessageBlocks';
import { ChatSidebar } from './ChatSidebar';

interface FroyekChatWorkspaceProps {
  mode: 'full' | 'modal';
  urlSessionId?: string;
  onNavigateRoute: (route: string) => void;
  onOpenQuickInput: () => void;
  onCloseModal?: () => void;
}

const EMPTY_STARTER_CHIPS = [
  'Apa yang perlu dibereskan?',
  'Lihat grafik kas bulan ini',
  'Tampilkan tabel piutang jatuh tempo',
  'Bagaimana cara membuat penawaran?',
];

export const FroyekChatWorkspace: React.FC<FroyekChatWorkspaceProps> = ({
  mode,
  urlSessionId,
  onNavigateRoute,
  onOpenQuickInput,
  onCloseModal,
}) => {
  const { user, tenant, isDemoMode, platformRole, entitlementPreviewMode, projects, transactions, todos, selectedProjectId } = useAppStore();
  const { canAccessEstimator } = useEntitlement();
  const allowEstimatorInfo =
    canAccessEstimator || isAdminFullAccess(platformRole, user?.email, entitlementPreviewMode);
  const orgId = isDemoMode ? 'demo' : (tenant?.id || user?.tenant_id || 'demo');
  const userId = user?.id || (isDemoMode ? 'demo-owner' : 'anon');
  const demoActive = isDemoMode || isDemoOrInvalidUuid(orgId);
  const userRole = demoActive ? 'owner' : (user?.role || 'worker');

  const memoTransactions = useMemo(
    () =>
      transactions.map((t) => ({
        type: t.type,
        amount: t.amount,
        date: t.date,
      })),
    [transactions]
  );

  const stableOnNotify = useCallback(
    (msg: string, desc?: string, type?: 'info' | 'success' | 'warn' | 'error') => {
      const mapped = type === 'success' || type === 'error' ? type : 'info';
      showToast(desc ? `${msg}: ${desc}` : msg, mapped);
    },
    []
  );

  const stableOnNavigate = useCallback(
    (route: string) => onNavigateRoute(route),
    [onNavigateRoute]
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
    userRole,
    projects,
    transactions: memoTransactions,
    todos,
    onNavigate: stableOnNavigate,
    onNotify: stableOnNotify,
  });

  const {
    sessions,
    messagesBySession,
    activeSessionId,
    sidebarOpen,
    readOnlyAiMode,
    autoApproveRules,
    scrollTopBySession,
    pendingPrefill,
    hydrateWorkspace,
    setSidebarOpen,
    setReadOnlyAiMode,
    setActiveSession,
    setScrollTop,
    createSession,
    renameSession,
    togglePinSession,
    archiveSession,
    softDeleteSession,
    restoreSession,
    appendUserMessage,
    appendAssistantMessage,
    updateMessage,
    setMessageFeedback,
    updateBlockStatus,
    revokeAutoApproveRule,
    setPendingPrefill,
  } = useChatWorkspaceStore();

  const [draft, setDraft] = useState('');
  const [refs, setRefs] = useState<ChatEntityRef[]>([]);
  const [attachments, setAttachments] = useState<ComposerAttachmentItem[]>([]);
  const [sending, setSending] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [contextChipDismissed, setContextChipDismissed] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [conflictPrompt, setConflictPrompt] = useState<string | null>(null);
  const [lastConnectionError, setLastConnectionError] = useState<string | null>(null);
  const [busyRealizationBlockIds, setBusyRealizationBlockIds] = useState<Record<string, boolean>>({});

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const autoScanRanRef = useRef<number>(0);

  // Hydrate workspace & sinkron antar tab
  useEffect(() => {
    void hydrateWorkspace(orgId, userId, demoActive);
    const unbind = bindCrossTabChatSync();
    return unbind;
  }, [orgId, userId, demoActive, hydrateWorkspace]);

  // Sinkron parameter URL :sessionId bila ada
  useEffect(() => {
    if (!urlSessionId) return;
    const exists = sessions.some((s) => s.id === urlSessionId && !s.deletedAt);
    if (exists && activeSessionId !== urlSessionId) {
      setActiveSession(urlSessionId);
    }
  }, [urlSessionId, sessions, activeSessionId, setActiveSession]);

  const activeSession = useMemo(() => {
    const found = sessions.find((s) => s.id === activeSessionId && !s.deletedAt);
    if (found) return found;
    return sessions.find((s) => !s.deletedAt && !s.archived) ?? null;
  }, [sessions, activeSessionId]);

  const currentMessages = useMemo(() => {
    if (!activeSession) return [];
    return messagesBySession[activeSession.id] ?? [];
  }, [activeSession, messagesBySession]);

  const pageContext = useMemo(() => {
    if (typeof window === 'undefined') return null;
    return resolvePageContext({
      pathname: window.location.pathname,
      search: window.location.search,
      projects,
      selectedProjectId,
    });
  }, [projects, selectedProjectId]);

  const activeContextLabel = useMemo(() => {
    if (contextChipDismissed) return null;
    if (activeSession?.initialContext?.label) {
      return `Sedang membahas: ${activeSession.initialContext.label}`;
    }
    return pageContext?.defaultChipLabel ?? null;
  }, [activeSession, pageContext, contextChipDismissed]);

  const mentionDataset = useMemo(
    () => ({
      orgId,
      projects,
      transactions,
      estimations: rawData.estimations.map((e) => ({
        id: e.id,
        org_id: e.org_id || orgId,
        title: e.title || 'Estimasi',
        client_name: e.customer_name ?? undefined,
        updated_at: e.updated_at,
      })),
      materials: rawData.pricelist.map((m) => ({
        id: m.id,
        org_id: m.org_id || orgId,
        name: m.name,
        unit: m.unit,
        unit_price: m.selling_price,
      })),
      employees: rawData.members.map((m) => ({
        id: m.id,
        org_id: m.org_id || orgId,
        name: m.profile?.name || m.user_id,
        role: m.position || m.role,
      })),
    }),
    [orgId, projects, transactions, rawData.estimations, rawData.pricelist, rawData.members]
  );

  // Konsumsi pendingPrefill (baik prefill teks biasa maupun autoStartScan: true)
  useEffect(() => {
    if (!pendingPrefill) return;
    if (pendingPrefill.refs?.length) {
      setRefs((prev) => {
        const merged = [...prev];
        for (const r of pendingPrefill.refs ?? []) {
          if (!merged.some((m) => m.id === r.id)) merged.push(r);
        }
        return merged;
      });
    }
    setContextChipDismissed(false);

    if (pendingPrefill.autoStartScan) {
      if (autoScanRanRef.current === pendingPrefill.createdAt) return;
      autoScanRanRef.current = pendingPrefill.createdAt;
      setPendingPrefill(null);
      void handleRunScan();
      return;
    }

    const incoming = pendingPrefill.prompt;
    setPendingPrefill(null);
    if (incoming) {
      if (draft.trim()) {
        setConflictPrompt(incoming);
      } else {
        setDraft(incoming);
      }
    }
  }, [pendingPrefill]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pulihkan posisi scroll saat berpindah utas atau kembali ke chat
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !activeSession) return;
    const saved = scrollTopBySession[activeSession.id];
    if (typeof saved === 'number' && saved > 0) {
      el.scrollTop = saved;
    } else {
      el.scrollTop = el.scrollHeight;
    }
  }, [activeSession?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const scrollToBottom = () => {
    const run = () => {
      const el = scrollRef.current;
      if (!el) return;
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      setShowScrollBottom(false);
    };
    run();
    if (typeof window !== 'undefined') window.setTimeout(run, 60);
  };

  const ensureActiveSession = (): string => {
    if (activeSession) return activeSession.id;
    const created = createSession({
      initialContext: pageContext
        ? {
            routeKey: pageContext.routeKey,
            label: pageContext.label,
            domain: pageContext.domain,
            entityType: pageContext.entityType,
            entityId: pageContext.entityId,
            entityName: pageContext.entityName,
          }
        : null,
      activate: true,
    });
    return created.id;
  };

  const handleRunScan = async () => {
    const sid = ensureActiveSession();
    setSending(true);
    appendUserMessage({
      sessionId: sid,
      content: 'Scan & perbaiki kondisi bisnis',
    });
    const assistantMsg = appendAssistantMessage({
      sessionId: sid,
      agentName: 'Asisten Froyek',
      content: 'Memeriksa kondisi bisnis Anda…',
      status: 'streaming',
      blocks: [
        {
          v: 1,
          type: 'progres',
          title: 'Memindai data usaha…',
          running: true,
          steps: [
            { label: 'Menghitung kas & piutang', state: 'berjalan' },
            { label: 'Memeriksa anggaran proyek', state: 'menunggu' },
          ],
        },
      ],
    });
    scrollToBottom();

    try {
      const scanRes = await runChatHealthScanFlow({
        sessionId: sid,
        orgId,
        rawData,
        onProgress: (blocks, text) => {
          updateMessage(sid, assistantMsg.id, { content: text, blocks, status: 'streaming' });
        },
      });
      updateMessage(sid, assistantMsg.id, {
        content: scanRes.content,
        blocks: scanRes.blocks,
        toolSteps: scanRes.toolSteps.map((s) => ({ tool: 'Audit', summary: s })),
        status: 'done',
        modelUsed: 'Froyek Audit Deterministik',
      });
      scrollToBottom();
    } finally {
      setSending(false);
    }
  };

  const handleRunBackgroundFix = async () => {
    const sid = ensureActiveSession();
    setSending(true);
    const assistantMsg = appendAssistantMessage({
      sessionId: sid,
      agentName: 'Asisten Froyek',
      content: 'Menjalankan perbaikan aman di latar belakang…',
      status: 'streaming',
      blocks: [
        {
          v: 1,
          type: 'progres',
          title: 'Merapikan item non-keuangan yang aman…',
          running: true,
          steps: [
            { label: 'Menerapkan perbaikan aman & dapat dibatalkan', state: 'berjalan' },
            { label: 'Menghitung ulang skor kesehatan', state: 'menunggu' },
          ],
        },
      ],
    });
    scrollToBottom();

    try {
      const fixRes = await runChatBackgroundFixFlow({
        sessionId: sid,
        orgId,
        rawData,
      });
      updateMessage(sid, assistantMsg.id, {
        content: fixRes.content,
        blocks: fixRes.blocks,
        toolSteps: fixRes.toolSteps.map((s) => ({ tool: 'Perbaikan Aman', summary: s })),
        status: 'done',
        modelUsed: 'Froyek Perbaikan Aman',
      });
      scrollToBottom();
    } finally {
      setSending(false);
    }
  };

  const submitPrompt = async (promptText: string, customRefs = refs, customAttachments = attachments) => {
    const clean = String(promptText ?? '').trim();
    if (!clean && customAttachments.length === 0) return;

    if (clean === '__START_BACKGROUND_FIX__') {
      await handleRunBackgroundFix();
      return;
    }

    const sid = ensureActiveSession();
    setLastConnectionError(null);
    setSending(true);

    appendUserMessage({
      sessionId: sid,
      content: clean || 'Lampiran foto',
      refs: customRefs,
      attachments: customAttachments.map((a) => ({
        name: a.name,
        url: a.dataUrl || '',
        mimeType: a.mimeType,
      })),
    });

    const placeholder = appendAssistantMessage({
      sessionId: sid,
      agentName: 'Asisten Froyek',
      content: 'Sedang memproses…',
      status: 'streaming',
    });
    scrollToBottom();

    try {
      const effectiveCtx = contextChipDismissed
        ? null
        : activeSession?.initialContext
        ? {
            routeKey: activeSession.initialContext.routeKey,
            label: activeSession.initialContext.label,
            domain: activeSession.initialContext.domain as NonNullable<typeof pageContext>['domain'],
            entityType: activeSession.initialContext.entityType,
            entityId: activeSession.initialContext.entityId,
            entityName: activeSession.initialContext.entityName,
            relevantTools: [],
            defaultChipLabel: null,
          }
        : pageContext;

      const prevMsgs = useChatWorkspaceStore.getState().messagesBySession[sid] ?? [];
      const prevAsst = [...prevMsgs].reverse().find((m) => m.role === 'assistant' && m.id !== placeholder.id);
      const isClarificationReply = Boolean(
        prevAsst?.blocks?.some((b) => b.type === 'pertanyaan_dengan_tombol'),
      );

      const reply = await runChatCommand({
        sessionId: sid,
        text: clean,
        refs: customRefs,
        pageContext: effectiveCtx,
        rawData,
        orgId,
        demoActive,
        allowEstimatorInfo,
        viewerRole: userRole as ViewerRole,
        rollingSummary: activeSession?.rollingSummary,
        clarificationAnswered: isClarificationReply,
        onStatus: (statusLabel) => {
          updateMessage(sid, placeholder.id, { content: statusLabel });
        },
      });

      if (reply.errorMessage) {
        setLastConnectionError(reply.errorMessage);
      }

      updateMessage(sid, placeholder.id, {
        content: reply.content,
        blocks: reply.blocks,
        toolSteps: reply.toolSteps.map((s) => ({ tool: 'Asisten', summary: s })),
        modelUsed: reply.modelUsed,
        degraded: reply.degraded,
        errorMessage: reply.errorMessage ?? null,
        traceId: reply.traceId ?? null,
        sourceCitation: reply.sourceCitation ?? null,
        quickReplies: reply.quickReplies,
        status: reply.errorMessage ? 'error' : 'done',
      });
      scrollToBottom();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Terjadi gangguan saat memproses pesan.';
      setLastConnectionError(msg);
      updateMessage(sid, placeholder.id, {
        content: 'Maaf, permintaan belum berhasil diproses. Silakan coba lagi.',
        status: 'error',
        errorMessage: msg,
        blocks: [
          {
            v: 1,
            type: 'teks',
            content: 'Maaf, permintaan belum berhasil diproses. Percakapan Anda tetap aman tersimpan.',
          },
        ],
      });
    } finally {
      setSending(false);
    }
  };

  const handleSendFromComposer = () => {
    const toSend = draft;
    const usedRefs = refs;
    const usedAtts = attachments;
    setDraft('');
    setRefs([]);
    setAttachments([]);
    void submitPrompt(toSend, usedRefs, usedAtts);
  };

  const handleNavigate = (route: string) => {
    if (mode === 'modal') onCloseModal?.();
    onNavigateRoute(route);
  };

  const handleApproveAction = (messageId: string, block: ChatActionCardBlock) => {
    if (!activeSession) return;
    void executeApprovedChatActionBlock({
      sessionId: activeSession.id,
      messageId,
      block,
      orgId,
    }).then((res) => {
      showToast(res.resultText, res.ok ? 'success' : 'error');
    });
  };

  const handleCancelAction = (messageId: string, block: ChatActionCardBlock) => {
    if (!activeSession) return;
    updateBlockStatus(
      activeSession.id,
      messageId,
      (b) => b.type === 'kartu_tindakan' && b.actionId === block.actionId,
      (b) => (b.type === 'kartu_tindakan' ? { ...b, status: 'dibatalkan' } : b)
    );
  };

  const handleDecideScan = (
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
    showToast(res.note, res.ok ? 'success' : 'error');
  };

  const handleUndoGroup = (messageId: string, undoGroupId: string) => {
    if (!activeSession) return;
    const res = undoFixGroup({
      undoGroupId,
      sessionId: activeSession.id,
      messageId,
      orgId,
      rawData,
    });
    showToast(res.note, res.ok ? 'success' : 'error');
  };

  const handleEditRealizationRow = (
    messageId: string,
    blockId: string,
    rowId: string,
    patch: Partial<{
      date: string;
      item: string;
      projectId: string | null;
      projectName: string | null;
      nominal: number;
      category: RealizationCategory;
      fundingType: 'kas' | 'hutang_pihak';
      fundingPartyName: string | null;
    }>,
  ) => {
    if (!activeSession) return;
    useChatWorkspaceStore.getState().updateBlockStatus(
      activeSession.id,
      messageId,
      (b) => b.type === 'pratinjau_realisasi' && b.id === blockId,
      (b) => {
        const rb = b as ChatRealizationPreviewBlock;
        const { preview: nextPreview } = applyRowPatchToPreview(rb.preview, rowId, patch);
        return { ...rb, preview: nextPreview };
      },
    );
  };

  const handleChooseRealizationClarification = (
    messageId: string,
    blockId: string,
    questionId: string,
    option: ClarificationOption,
  ) => {
    if (!activeSession) return;
    useChatWorkspaceStore.getState().updateBlockStatus(
      activeSession.id,
      messageId,
      (b) => b.type === 'pratinjau_realisasi' && b.id === blockId,
      (b) => {
        const rb = b as ChatRealizationPreviewBlock;
        const nextPreview = applyClarificationOptionToPreview(rb.preview, questionId, option, rb.projects);
        return { ...rb, preview: nextPreview };
      },
    );
  };

  const handleApproveRealizationBatch = async (
    messageId: string,
    block: ChatRealizationPreviewBlock,
  ) => {
    if (!activeSession) return;
    if (useChatWorkspaceStore.getState().readOnlyAiMode || isTimeMachineActive()) {
      showToast('Mode baca aktif — matikan mode baca atau keluar dari Mesin Waktu untuk mencatat.', 'error');
      return;
    }
    const blockKey = block.id ?? block.batchId;
    if (busyRealizationBlockIds[blockKey]) return;
    setBusyRealizationBlockIds((prev) => ({ ...prev, [blockKey]: true }));
    try {
      const res = await approveRealizationBatch({
        orgId,
        userId,
        demoActive,
        preview: block.preview,
        mode: 'ready_only',
        ownerConfirmedIntero: !demoActive && userRole === 'owner',
      });
      if (!res.ok) {
        showToast(res.summaryText, 'error');
        return;
      }
      useChatWorkspaceStore.getState().updateBlockStatus(
        activeSession.id,
        messageId,
        (b) => b.type === 'pratinjau_realisasi' && (b.id ?? b.batchId) === blockKey,
        (b) => {
          const rb = b as ChatRealizationPreviewBlock;
          const nextPreview = markRowsApprovedInPreview(rb.preview, res.recordedRowIds);
          return {
            ...rb,
            preview: nextPreview,
            status: res.pendingCount > 0 ? ('sebagian_tercatat' as const) : ('tercatat' as const),
            undoGroupId: res.undoGroupId || rb.undoGroupId || null,
            approvedCount: (rb.approvedCount ?? 0) + res.recordedCount,
            approvedTotalNominal: (rb.approvedTotalNominal ?? 0) + res.recordedTotalNominal,
            pendingCount: res.pendingCount,
            resultSummary: res.summaryText,
          };
        },
      );
      showToast(res.summaryText, 'success');
    } finally {
      setBusyRealizationBlockIds((prev) => ({ ...prev, [blockKey]: false }));
    }
  };

  const handleCancelRealizationBatch = (messageId: string, blockId: string) => {
    if (!activeSession) return;
    useChatWorkspaceStore.getState().updateBlockStatus(
      activeSession.id,
      messageId,
      (b) => b.type === 'pratinjau_realisasi' && b.id === blockId,
      (b) => ({
        ...(b as ChatRealizationPreviewBlock),
        status: 'dibatalkan',
        resultSummary: 'Pratinjau pencatatan dibatalkan. Tidak ada data yang ditulis.',
      }),
    );
    showToast('Pratinjau pencatatan dibatalkan.', 'info');
  };

  const handleUndoRealizationBatch = async (
    messageId: string,
    blockId: string,
    undoGroupId: string,
  ) => {
    if (!activeSession) return;
    if (useChatWorkspaceStore.getState().readOnlyAiMode || isTimeMachineActive()) {
      showToast('Mode baca aktif — pembatalan (Undo) dinonaktifkan sementara.', 'error');
      return;
    }
    if (busyRealizationBlockIds[blockId]) return;
    setBusyRealizationBlockIds((prev) => ({ ...prev, [blockId]: true }));
    try {
      const res = await undoRealizationBatch({
        orgId,
        userId,
        demoActive,
        undoGroupId,
        ownerConfirmedIntero: !demoActive && userRole === 'owner',
      });
      if (!res.ok) {
        showToast(res.summaryText, 'error');
        return;
      }
      useChatWorkspaceStore.getState().updateBlockStatus(
        activeSession.id,
        messageId,
        (b) => b.type === 'pratinjau_realisasi' && b.id === blockId,
        (b) => ({
          ...(b as ChatRealizationPreviewBlock),
          status: 'diurungkan',
          resultSummary: res.summaryText,
        }),
      );
      showToast(res.summaryText, 'success');
    } finally {
      setBusyRealizationBlockIds((prev) => ({ ...prev, [blockId]: false }));
    }
  };

  const handleApproveRealizationRule = async (
    messageId: string,
    blockId: string,
    ruleId: string,
    rule: { ruleType: 'category' | 'unit' | 'project_alias' | 'party_alias'; pattern: string; targetValue: string },
  ) => {
    if (!activeSession) return;
    if (useChatWorkspaceStore.getState().readOnlyAiMode || isTimeMachineActive()) {
      showToast('Mode baca aktif — penyimpanan aturan baru dinonaktifkan sementara.', 'error');
      return;
    }
    if (busyRealizationBlockIds[blockId]) return;
    setBusyRealizationBlockIds((prev) => ({ ...prev, [blockId]: true }));
    try {
      const res = await saveApprovedRealizationRule({
        orgId,
        userId,
        demoActive,
        rule: { ...rule, isActive: true },
        ownerConfirmedIntero: !demoActive && userRole === 'owner',
      });
      if (!res.ok) {
        showToast(res.message, 'error');
        return;
      }
      useChatWorkspaceStore.getState().updateBlockStatus(
        activeSession.id,
        messageId,
        (b) => b.type === 'pratinjau_realisasi' && b.id === blockId,
        (b) => {
          const rb = b as ChatRealizationPreviewBlock;
          const currentRules = rb.approvedRuleIds ?? [];
          return {
            ...rb,
            approvedRuleIds: currentRules.includes(ruleId)
              ? currentRules
              : [...currentRules, ruleId],
          };
        },
      );
      showToast(res.message, 'success');
    } finally {
      setBusyRealizationBlockIds((prev) => ({ ...prev, [blockId]: false }));
    }
  };

  const connectionConnected = Boolean(openRouterStatus.configured || demoActive || connectionTestResult?.ok);
  const connectionSummary = demoActive
    ? 'Mode Demo aktif — asisten data & pengetahuan aplikasi berjalan langsung di browser.'
    : openRouterStatus.configured
    ? `Kunci AI aktif (${openRouterStatus.hint || 'tersimpan'}) untuk jawaban cerdas.`
    : 'Belum terhubung ke OpenRouter live. Fitur hitungan data & panduan aplikasi tetap berjalan lokal.';

  return (
    <div className="flex h-full min-h-0 w-full overflow-hidden bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Sidebar Desktop */}
      {sidebarOpen && (
        <div className="hidden h-full lg:block">
          <ChatSidebar
            sessions={sessions}
            activeSessionId={activeSession?.id ?? null}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onSelectSession={(sid) => {
              setActiveSession(sid);
              if (mode === 'full') onNavigateRoute(`/app/chat/${sid}`);
            }}
            onNewChat={() => {
              const created = createSession({ activate: true });
              if (mode === 'full') onNavigateRoute(`/app/chat/${created.id}`);
            }}
            onRenameSession={renameSession}
            onTogglePin={togglePinSession}
            onArchiveSession={archiveSession}
            onSoftDeleteSession={softDeleteSession}
            onRestoreSession={restoreSession}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        </div>
      )}

      {/* Sidebar Mobile Drawer */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-slate-900/40 lg:hidden"
          onClick={() => setMobileSidebarOpen(false)}
        >
          <div className="h-full" onClick={(e) => e.stopPropagation()}>
            <ChatSidebar
              sessions={sessions}
              activeSessionId={activeSession?.id ?? null}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              onSelectSession={(sid) => {
                setActiveSession(sid);
                if (mode === 'full') onNavigateRoute(`/app/chat/${sid}`);
              }}
              onNewChat={() => {
                const created = createSession({ activate: true });
                if (mode === 'full') onNavigateRoute(`/app/chat/${created.id}`);
              }}
              onRenameSession={renameSession}
              onTogglePin={togglePinSession}
              onArchiveSession={archiveSession}
              onSoftDeleteSession={softDeleteSession}
              onRestoreSession={restoreSession}
              onOpenSettings={() => {
                setMobileSidebarOpen(false);
                setSettingsOpen(true);
              }}
              onCloseMobile={() => setMobileSidebarOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Kolom Percakapan Utama */}
      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* Header 1 Baris Tipis */}
        <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-3 dark:border-slate-800">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Buka daftar percakapan"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Menu className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              aria-label={sidebarOpen ? 'Sembunyikan sidebar' : 'Tampilkan sidebar'}
              className="hidden h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 lg:inline-flex dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {sidebarOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
            </button>
            <h1 className="truncate text-sm font-semibold text-slate-900 dark:text-white">
              {activeSession?.title || 'Chat AI Froyek'}
            </h1>
            <span
              title={connectionConnected ? 'Asisten siap' : 'Sambungan AI belum teruji'}
              className={`inline-block h-2 w-2 shrink-0 rounded-full ${
                lastConnectionError
                  ? 'bg-rose-500'
                  : connectionConnected
                  ? 'bg-emerald-500'
                  : 'bg-amber-400'
              }`}
            />
          </div>

          <div className="flex items-center gap-1.5">
            {mode === 'modal' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const sid = activeSession?.id;
                    onCloseModal?.();
                    onNavigateRoute(sid ? `/app/chat/${sid}` : '/app/chat');
                  }}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Buka penuh</span>
                </button>
                {onCloseModal && (
                  <button
                    type="button"
                    onClick={onCloseModal}
                    aria-label="Tutup jendela chat"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </>
            )}
          </div>
        </header>

        {/* Banner Error Koneksi HANYA muncul bila memang gagal koneksi */}
        {lastConnectionError && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{lastConnectionError}</span>
            </div>
            <button
              type="button"
              onClick={() => void testConnection()}
              disabled={testingConnection}
              className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-rose-900 ring-1 ring-rose-200 hover:bg-rose-100"
            >
              <Wifi className="h-3.5 w-3.5" />
              Tes Koneksi
            </button>
          </div>
        )}

        {/* Thread Pesan Tunggal */}
        <div
          ref={scrollRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            if (activeSession) {
              setScrollTop(activeSession.id, el.scrollTop);
            }
            const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
            setShowScrollBottom(distanceFromBottom > 140);
          }}
          className="relative flex-1 overflow-y-auto px-3 py-5 sm:px-6"
        >
          <div className="mx-auto max-w-3xl space-y-5">
            {currentMessages.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                  <ScanSearch className="h-5 w-5" />
                </div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Halo, ada yang bisa saya bantu hari ini?
                </h2>
                <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                  Tanyakan sisa anggaran proyek, minta grafik kas, pindai masalah usaha, atau tanyakan cara memakai fitur Froyek.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {EMPTY_STARTER_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => void submitPrompt(chip)}
                      className="inline-flex min-h-[38px] items-center rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 shadow-sm hover:border-blue-300 hover:bg-blue-50/60 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-blue-800"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              currentMessages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const prevUserPrompt =
                  !isUser && idx > 0
                    ? [...currentMessages]
                        .slice(0, idx)
                        .reverse()
                        .find((m) => m.role === 'user')?.content || ''
                    : '';

                if (isUser) {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[85%] rounded-2xl bg-slate-900 px-4 py-2.5 text-sm text-white dark:bg-blue-600">
                        {msg.refs && msg.refs.length > 0 && (
                          <div className="mb-1 flex flex-wrap gap-1">
                            {msg.refs.map((r) => (
                              <span
                                key={`${r.tipe}-${r.id}`}
                                className="rounded-full bg-white/15 px-2 py-0.5 text-[11px]"
                              >
                                @{r.nama}
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="whitespace-pre-line">{msg.content}</div>
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={msg.id} className="flex flex-col items-start gap-2">
                    <div className="w-full rounded-2xl border border-slate-200/80 bg-slate-50/50 px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/40">
                      <ChatMessageBlocks
                        messageId={msg.id}
                        blocks={
                          msg.blocks && msg.blocks.length > 0
                            ? msg.blocks
                            : [{ v: 1, type: 'teks', content: msg.content }]
                        }
                        toolSteps={msg.toolSteps}
                        sourceCitation={msg.sourceCitation}
                        onNavigateRoute={handleNavigate}
                        onSendPrompt={(p) => void submitPrompt(p)}
                        onApproveAction={handleApproveAction}
                        onCancelAction={handleCancelAction}
                        onDecideScan={handleDecideScan}
                        onPrefillCommand={(txt) => setDraft(txt)}
                        onUndoGroup={handleUndoGroup}
                        onEditRealizationRow={handleEditRealizationRow}
                        onChooseRealizationClarification={handleChooseRealizationClarification}
                        onApproveRealizationBatch={(mId, blk) => void handleApproveRealizationBatch(mId, blk)}
                        onCancelRealizationBatch={handleCancelRealizationBatch}
                        onUndoRealizationBatch={(mId, bId, uId) => void handleUndoRealizationBatch(mId, bId, uId)}
                        onApproveRealizationRule={(mId, bId, rId, rule) =>
                          void handleApproveRealizationRule(mId, bId, rId, rule)
                        }
                        busyRealizationBlockIds={busyRealizationBlockIds}
                      />

                      {msg.status !== 'streaming' && (
                        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-200/70 pt-2 text-[11px] text-slate-500 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(msg.content);
                              setCopiedId(msg.id);
                              setTimeout(() => setCopiedId(null), 1500);
                            }}
                            aria-label="Salin jawaban"
                            className="inline-flex items-center gap-1 rounded px-1.5 py-1 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                          >
                            {copiedId === msg.id ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                            <span>{copiedId === msg.id ? 'Disalin' : 'Salin'}</span>
                          </button>

                          {prevUserPrompt && (
                            <button
                              type="button"
                              onClick={() => void submitPrompt(prevUserPrompt)}
                              aria-label="Ulangi jawaban"
                              className="inline-flex items-center gap-1 rounded px-1.5 py-1 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>Ulangi</span>
                            </button>
                          )}

                          {activeSession && (
                            <div className="ml-auto flex items-center gap-1">
                              <button
                                type="button"
                                aria-label="Bermanfaat"
                                onClick={() => {
                                  const next = msg.feedback === 'up' ? null : 'up';
                                  setMessageFeedback(activeSession.id, msg.id, next);
                                  if (next && msg.traceId) void sendAnswerFeedback(msg.traceId, next);
                                }}
                                className={`rounded p-1 hover:bg-slate-200/70 dark:hover:bg-slate-800 ${
                                  msg.feedback === 'up' ? 'text-emerald-600' : ''
                                }`}
                              >
                                <ThumbsUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label="Kurang membantu"
                                onClick={() => {
                                  const next = msg.feedback === 'down' ? null : 'down';
                                  setMessageFeedback(activeSession.id, msg.id, next);
                                  if (next && msg.traceId) void sendAnswerFeedback(msg.traceId, next);
                                }}
                                className={`rounded p-1 hover:bg-slate-200/70 dark:hover:bg-slate-800 ${
                                  msg.feedback === 'down' ? 'text-rose-600' : ''
                                }`}
                              >
                                <ThumbsDown className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {msg.quickReplies && msg.quickReplies.length > 0 && msg.status === 'done' && (
                      <div className="flex flex-wrap gap-1.5">
                        {msg.quickReplies.slice(0, 3).map((qr) => (
                          <button
                            key={qr}
                            type="button"
                            onClick={() => void submitPrompt(qr)}
                            className="inline-flex min-h-[34px] items-center rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50/70 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                          >
                            {qr}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Pill Lompat ke Pesan Terbaru */}
        {showScrollBottom && (
          <button
            type="button"
            onClick={scrollToBottom}
            className="absolute bottom-24 right-4 z-20 inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-lg hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <ArrowDown className="h-3.5 w-3.5" />
            <span>Pesan terbaru</span>
          </button>
        )}

        {/* Composer */}
        <ChatComposer
          draft={draft}
          onDraftChange={setDraft}
          refs={refs}
          onAddRef={(r) =>
            setRefs((prev) => (prev.some((x) => x.id === r.id) ? prev : [...prev, r]))
          }
          onRemoveRef={(id) => setRefs((prev) => prev.filter((r) => r.id !== id))}
          attachments={attachments}
          onAddAttachment={(att) => setAttachments((prev) => [...prev, att])}
          onRemoveAttachment={(idx) =>
            setAttachments((prev) => prev.filter((_, i) => i !== idx))
          }
          contextChipLabel={activeContextLabel}
          onClearContextChip={() => setContextChipDismissed(true)}
          mentionDataset={mentionDataset}
          sending={sending}
          onSend={handleSendFromComposer}
          onTriggerScan={() => void handleRunScan()}
          onTriggerQuickInput={onOpenQuickInput}
          onTriggerNewChat={() => {
            const created = createSession({ activate: true });
            if (mode === 'full') onNavigateRoute(`/app/chat/${created.id}`);
          }}
          pendingConflictPrompt={conflictPrompt}
          onInsertConflictPrompt={() => {
            if (conflictPrompt) setDraft((prev) => `${prev.trim()} ${conflictPrompt}`.trim());
            setConflictPrompt(null);
          }}
          onReplaceConflictPrompt={() => {
            if (conflictPrompt) setDraft(conflictPrompt);
            setConflictPrompt(null);
          }}
          onDismissConflictPrompt={() => setConflictPrompt(null)}
        />
      </div>

      <ChatAiSettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        readOnlyAiMode={readOnlyAiMode}
        onToggleReadOnly={setReadOnlyAiMode}
        autoApproveRules={autoApproveRules}
        onRevokeRule={revokeAutoApproveRule}
        connectionConnected={connectionConnected}
        connectionSummary={connectionSummary}
        testingConnection={testingConnection}
        onTestConnection={() => void testConnection()}
      />
    </div>
  );
};
