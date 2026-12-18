import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AgentId as CoreAgentId } from '@agent-core/agentSpec';
import {
  buildAgentOfficeViewModel,
  changeOrgAutonomySafe,
  decideInboxItem,
  loadAgentOfficeSnapshot,
  saveOrgPausedAgents,
  toggleOrgAgentKillSwitch,
  undoAgentOfficeAction,
  type AgentInboxItem,
  type AgentOfficeViewModel,
} from '../services/agentOfficeService';
import {
  acknowledgeProactiveReminder,
  approveOrRejectAgentAction,
  approveOrRejectBonRequest,
  buildLocalFallbackOfficeRawData,
  fetchAgentOfficeRawData,
  loadAgentSopConfig,
  loadChecklistOverrides,
  loadCustomAgentTodos,
  type ExtendedAgentOfficeRawData,
} from '../services/hqAgentOfficeService';
import {
  DEFAULT_ORG_MODEL_CONFIG,
  deleteOpenRouterApiKey,
  getOpenRouterKeyStatus,
  loadChatHistory,
  loadOrgModelConfig,
  saveOpenRouterApiKey,
  saveOrgModelConfig,
  sendAgentChatMessage,
  testOpenRouterConnection,
  type AgentRunResponse,
  type ChatAttachment,
  type ChatMessageItem,
  type OpenRouterConnectionTestResult,
  type OpenRouterStatus,
  type OrgModelConfig,
} from '../services/kantorAiService';
import {
  buildAutoSessionTitle,
  buildRollingSummary,
  createChatSession,
  loadChatSessions,
  updateChatSessionMeta,
  type ChatScopeType,
  type ChatSessionItem,
} from '../services/agentChatSessionService';
import { buildAgentOfficeSnapshot } from '../lib/dashboard/agentOfficeModel';
import {
  buildCoreAgentsOverview,
  buildDefaultSopConfig,
  type OrgAgentSopConfig,
} from '../lib/dashboard/coreAgentsModel';
import {
  buildFuturisticDashboardData,
  uiToAutonomyLevel,
  type AgentId as HqAgentId,
  type AgentRuntimeMap,
  type Autonomy as UiAutonomy,
  type Decision,
  type FuturisticDashboardData,
} from '../lib/dashboard/futuristicAdapter';
import type { Project, UserRole } from '../store/appStore';

export interface UseAgentOfficeParams {
  orgId: string;
  tenantName?: string | null;
  demoActive: boolean;
  userId: string;
  userRole: UserRole;
  projects: Project[];
  transactions: Array<{ type: 'income' | 'expense' | 'transfer'; amount: number; date: string }>;
  todos: Array<{ id: string; title: string; status: string; priority: string; due_date?: string | null }>;
  onNavigate: (path: string) => void;
  onNotify: (title: string, desc?: string, kind?: 'info' | 'success' | 'warn' | 'error') => void;
}

export function resolveOrgDisplayName(demoActive: boolean, tenantName?: string | null): string {
  if (demoActive) return 'Demo Workspace (Simulasi)';
  const clean = String(tenantName ?? '').trim();
  return clean || 'Organisasi Anda';
}

const OFFICE_RAW_CACHE_PREFIX = 'froyek.hq.officeRaw.v1:';

function readCachedOfficeRawData(orgId: string): ExtendedAgentOfficeRawData | null {
  if (!orgId || orgId === 'demo' || typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(`${OFFICE_RAW_CACHE_PREFIX}${orgId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ExtendedAgentOfficeRawData;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.projects)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedOfficeRawData(orgId: string, data: ExtendedAgentOfficeRawData): void {
  if (!orgId || orgId === 'demo' || typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(`${OFFICE_RAW_CACHE_PREFIX}${orgId}`, JSON.stringify(data));
  } catch {
    // Abaikan kuota penyimpanan sesi penuh
  }
}

export function useAgentOffice(params: UseAgentOfficeParams) {
  const {
    orgId,
    tenantName,
    demoActive,
    userId,
    userRole,
    projects,
    transactions,
    todos,
    onNavigate,
    onNotify,
  } = params;

  const orgDisplayName = resolveOrgDisplayName(demoActive, tenantName);

  const [rawData, setRawData] = useState<ExtendedAgentOfficeRawData>(() => {
    const cached = !demoActive ? readCachedOfficeRawData(orgId) : null;
    if (cached) return cached;
    return buildLocalFallbackOfficeRawData({
      orgId,
      orgName: orgDisplayName,
      demoActive,
      projects,
      transactions,
      todos,
    });
  });
  const [decisionsLoading, setDecisionsLoading] = useState<boolean>(
    () => !demoActive && Boolean(orgId && orgId !== 'demo') && !readCachedOfficeRawData(orgId),
  );
  const [sopConfig, setSopConfig] = useState<OrgAgentSopConfig | null>(null);
  const [officeVm, setOfficeVm] = useState<AgentOfficeViewModel>(() =>
    buildAgentOfficeViewModel({
      orgId,
      killSwitch: false,
      defaultAutonomy: 'L1',
      pausedAgents: [],
      policies: [],
      tasks: [],
      inbox: [],
      actions: [],
      reports: [],
      weeklyBriefs: [],
      reversibleActions: [],
      usageLogs: [],
    }),
  );
  const [chatMessages, setChatMessages] = useState<ChatMessageItem[]>([]);
  const [chatSessions, setChatSessions] = useState<ChatSessionItem[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(() => {
    try {
      return typeof window !== 'undefined' ? window.localStorage.getItem(`froyek.chat.activeSession:${orgId}`) : null;
    } catch {
      return null;
    }
  });
  const [openRouterStatus, setOpenRouterStatus] = useState<OpenRouterStatus>({
    configured: false,
    hint: null,
  });
  const [modelConfig, setModelConfig] = useState<OrgModelConfig>({ ...DEFAULT_ORG_MODEL_CONFIG });
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [sendingChat, setSendingChat] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionTestResult, setConnectionTestResult] =
    useState<OpenRouterConnectionTestResult | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
  const [killBusy, setKillBusy] = useState(false);
  const [killLatencyMs, setKillLatencyMs] = useState<number | null>(null);
  const [busyInboxId, setBusyInboxId] = useState<string | null>(null);
  const [busyUndoId, setBusyUndoId] = useState<string | null>(null);

  const loadInFlightRef = useRef(false);
  const latestInputRef = useRef({
    orgDisplayName,
    projects,
    transactions,
    todos,
    activeSessionId,
    chatMessages,
    onNotify,
    onNavigate,
  });
  latestInputRef.current = {
    orgDisplayName,
    projects,
    transactions,
    todos,
    activeSessionId,
    chatMessages,
    onNotify,
    onNavigate,
  };

  const loadData = useCallback(
    async (silent = false) => {
      if (loadInFlightRef.current) return;
      loadInFlightRef.current = true;
      setRefreshing(true);
      const {
        orgDisplayName: snapOrgName,
        projects: snapProjects,
        transactions: snapTransactions,
        todos: snapTodos,
        activeSessionId: snapActiveSessionId,
        chatMessages: snapChatMessages,
        onNotify: snapNotify,
      } = latestInputRef.current;

      const cached = !demoActive ? readCachedOfficeRawData(orgId) : null;
      if (!silent && !demoActive && orgId && orgId !== 'demo' && !cached) {
        setDecisionsLoading(true);
      } else if (cached && !silent) {
        setRawData((prev) => (prev.orgName === cached.orgName ? prev : cached));
      }

      try {
        const activeProj = snapProjects.find((p) => p.status === 'active') ?? snapProjects[0];

        // Jalur cepat: muat data kartu Dashboard & Persetujuan segera tanpa tertahan Edge Function / riwayat chat
        const coreDashboardPromise = Promise.all([
          fetchAgentOfficeRawData({
            orgId,
            orgName: snapOrgName,
            demoActive,
            projects: snapProjects,
            transactions: snapTransactions,
            todos: snapTodos.map((t) => ({
              id: t.id,
              title: t.title,
              status: t.status,
              priority: t.priority,
              due_date: t.due_date ?? undefined,
            })),
            firstActiveProjectId: activeProj?.id,
          }),
          loadAgentOfficeSnapshot(orgId),
        ]).then(async ([data, nextVm]) => {
          setRawData(data);
          setOfficeVm(nextVm);
          setDecisionsLoading(false);
          if (!demoActive && orgId && orgId !== 'demo') {
            writeCachedOfficeRawData(orgId, data);
          }
          const sop = await loadAgentSopConfig(orgId, data.members, demoActive);
          setSopConfig(sop);
        });

        // Jalur latar belakang: sesi chat & status OpenRouter tidak memblokir render kartu Persetujuan
        const chatAndConfigPromise = Promise.all([
          loadChatSessions(orgId, true),
          demoActive || !orgId || orgId === 'demo'
            ? Promise.resolve<OpenRouterStatus>({ configured: false, hint: null })
            : getOpenRouterKeyStatus(),
          loadOrgModelConfig(orgId),
        ]).then(async ([sessionList, orStatus, cfg]) => {
          const chosenSession =
            (snapActiveSessionId ? sessionList.find((s) => s.id === snapActiveSessionId) : null) ??
            sessionList.find((s) => !s.archived) ??
            sessionList[0] ??
            null;
          const resolvedSessionId = chosenSession?.id ?? null;
          if (resolvedSessionId && resolvedSessionId !== snapActiveSessionId) {
            setActiveSessionId(resolvedSessionId);
          }

          const history =
            demoActive || !orgId || orgId === 'demo'
              ? []
              : await loadChatHistory(orgId, 60, resolvedSessionId);

          setChatSessions(sessionList);
          if (!demoActive || snapChatMessages.length === 0) {
            setChatMessages(history);
          }
          setOpenRouterStatus(orStatus);
          setModelConfig(cfg);
        });

        await Promise.all([coreDashboardPromise, chatAndConfigPromise]);
      } catch (err) {
        snapNotify(
          'Gagal memuat data Kantor AI',
          err instanceof Error ? err.message : 'Menggunakan state terakhir.',
          'warn',
        );
      } finally {
        loadInFlightRef.current = false;
        setDecisionsLoading(false);
        setLoading(false);
        setRefreshing(false);
      }
    },
    [demoActive, orgId],
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const hqData: FuturisticDashboardData | null = useMemo(() => {
    if (!rawData) return null;
    const snapshot = buildAgentOfficeSnapshot(rawData);
    const core = buildCoreAgentsOverview({
      ...rawData,
      sopConfig: sopConfig ?? buildDefaultSopConfig(rawData.members, demoActive),
      checklistOverrides: loadChecklistOverrides(orgId),
      customTodosByAgent: loadCustomAgentTodos(orgId),
    });
    return buildFuturisticDashboardData(rawData, snapshot, core);
  }, [demoActive, orgId, rawData, sopConfig]);

  const systemActive = rawData ? !rawData.governance.killSwitch : !officeVm.killSwitch;
  const autonomy: UiAutonomy = hqData?.defaultAutonomy ?? 'terbimbing';

  const runtime: AgentRuntimeMap = useMemo(() => {
    const pausedSet = new Set(officeVm.pausedAgents);
    return {
      gm: { online: systemActive && !pausedSet.has('manager'), autonomy },
      proyek: { online: systemActive && !pausedSet.has('project'), autonomy },
      keuangan: { online: systemActive && !pausedSet.has('finance'), autonomy },
      estimator: { online: false, autonomy },
      hrd: { online: systemActive && !pausedSet.has('hr'), autonomy },
      purchasing: { online: systemActive && !pausedSet.has('purchasing'), autonomy },
      cs: { online: systemActive && !pausedSet.has('cs'), autonomy },
    };
  }, [autonomy, officeVm.pausedAgents, systemActive]);

  const toggleKillSwitch = useCallback(async () => {
    if (!rawData) return;
    if (demoActive || !orgId || orgId === 'demo') {
      onNotify('Saklar darurat hanya aktif pada organisasi produksi.', undefined, 'info');
      return;
    }
    const nextKillSwitch = !rawData.governance.killSwitch;
    setKillBusy(true);
    setRawData({
      ...rawData,
      governance: { ...rawData.governance, killSwitch: nextKillSwitch },
    });
    try {
      const res = await toggleOrgAgentKillSwitch(orgId, nextKillSwitch);
      setKillLatencyMs(res.latencyMs);
      if (!res.ok) {
        await loadData(true);
        onNotify('Gagal mengubah saklar darurat', res.error, 'error');
        return;
      }
      onNotify(
        nextKillSwitch ? `Semua agen dijeda (${res.latencyMs} ms)` : `Semua agen aktif (${res.latencyMs} ms)`,
        'Status kill switch tersinkron dengan server.',
        nextKillSwitch ? 'warn' : 'success',
      );
      await loadData(true);
    } finally {
      setKillBusy(false);
    }
  }, [demoActive, loadData, onNotify, orgId, rawData]);

  const toggleAgentPause = useCallback(
    async (coreAgentId: CoreAgentId, nextPaused: boolean) => {
      if (demoActive || !orgId || orgId === 'demo') {
        onNotify('Jeda agen per-peran tersimpan hanya di organisasi nyata.', undefined, 'info');
        return false;
      }
      const prevPaused = officeVm.pausedAgents;
      const nextList: CoreAgentId[] = nextPaused
        ? Array.from(new Set([...prevPaused, coreAgentId]))
        : prevPaused.filter((id) => id !== coreAgentId);

      setOfficeVm((prev) => ({
        ...prev,
        pausedAgents: nextList,
        agents: prev.agents.map((a) => (a.id === coreAgentId ? { ...a, paused: nextPaused } : a)),
      }));
      if (rawData) {
        setRawData({ ...rawData, pausedAgents: nextList });
      }

      const res = await saveOrgPausedAgents(orgId, nextList);
      if (!res.ok) {
        setOfficeVm((prev) => ({ ...prev, pausedAgents: prevPaused }));
        if (rawData) setRawData({ ...rawData, pausedAgents: prevPaused });
        onNotify('Gagal memperbarui status jeda agen', res.error, 'error');
        return false;
      }

      onNotify(
        nextPaused ? `Agen ${coreAgentId} dijeda di server` : `Agen ${coreAgentId} aktif kembali`,
        'Status jeda diterapkan langsung oleh planner-agent-run.',
        nextPaused ? 'warn' : 'success',
      );
      return true;
    },
    [demoActive, officeVm.pausedAgents, onNotify, orgId, rawData],
  );

  const changeAutonomy = useCallback(
    async (nextUi: UiAutonomy) => {
      if (!rawData) return false;
      const targetLevel = uiToAutonomyLevel(nextUi);
      const currentLevel = rawData.governance.autonomy;
      if (demoActive || !orgId || orgId === 'demo') {
        if (targetLevel === 'L3') {
          onNotify(
            'Otonomi Penuh (L3) dikunci platform',
            'Maksimal L2 untuk 4 intent aman non-finansial yang lolos gerbang bukti.',
            'warn',
          );
          return false;
        }
        setRawData({
          ...rawData,
          governance: { ...rawData.governance, autonomy: targetLevel },
        });
        onNotify(`Pratinjau otonomi: ${targetLevel}`, 'Simulasi demo saja.', 'info');
        return true;
      }

      const res = await changeOrgAutonomySafe({
        orgId,
        currentAutonomy: currentLevel,
        targetAutonomy: targetLevel,
      });

      if (!res.ok) {
        onNotify('Perubahan otonomi ditahan guardrail', res.error, 'warn');
        return false;
      }

      setRawData({
        ...rawData,
        governance: { ...rawData.governance, autonomy: res.appliedLevel },
      });
      onNotify(
        `Otonomi ${res.mode === 'promoted' ? 'dinaikkan' : 'diturunkan'} ke ${res.appliedLevel}`,
        'Kebijakan disimpan dan dicatat ke log promosi.',
        'success',
      );
      await loadData(true);
      return true;
    },
    [demoActive, loadData, onNotify, orgId, rawData],
  );

  const selectChatSession = useCallback(
    async (sessionId: string) => {
      setActiveSessionId(sessionId);
      try {
        window.localStorage.setItem(`froyek.chat.activeSession:${orgId}`, sessionId);
      } catch {
        // abaikan storage
      }
      if (demoActive || !orgId || orgId === 'demo') return;
      const rows = await loadChatHistory(orgId, 60, sessionId);
      setChatMessages(rows);
    },
    [demoActive, orgId],
  );

  const createNewChatSession = useCallback(
    async (opts?: {
      title?: string;
      scopeType?: ChatScopeType;
      scopeId?: string | null;
      scopeLabel?: string | null;
      withRollingSummary?: boolean;
      forkFromMessage?: ChatMessageItem | null;
    }): Promise<ChatSessionItem | null> => {
      const currentSess = chatSessions.find((s) => s.id === activeSessionId) ?? null;
      const summary =
        opts?.withRollingSummary || opts?.forkFromMessage
          ? buildRollingSummary(
              opts?.forkFromMessage
                ? chatMessages.slice(
                    0,
                    Math.max(1, chatMessages.findIndex((m) => m.id === opts.forkFromMessage?.id) + 1),
                  )
                : chatMessages,
              currentSess?.rollingSummary ?? '',
            )
          : '';
      const created = await createChatSession({
        orgId,
        userId: userId || 'owner',
        title:
          opts?.title ||
          (opts?.forkFromMessage
            ? `Cabang: ${opts.forkFromMessage.content.slice(0, 34)}...`
            : opts?.withRollingSummary
              ? `Lanjutan: ${currentSess?.title || 'Ringkasan Sesi'}`
              : 'Sesi Baru Kantor AI'),
        scopeType: opts?.scopeType ?? currentSess?.scopeType ?? 'global',
        scopeId: opts?.scopeId ?? currentSess?.scopeId ?? null,
        scopeLabel: opts?.scopeLabel ?? currentSess?.scopeLabel ?? null,
        rollingSummary: summary,
        parentSessionId: opts?.forkFromMessage || opts?.withRollingSummary ? currentSess?.id ?? null : null,
        forkedFromMessageId: opts?.forkFromMessage?.id ?? null,
      });
      if (!created) return null;
      setChatSessions((prev) => [created, ...prev]);
      setActiveSessionId(created.id);
      setChatMessages([]);
      try {
        window.localStorage.setItem(`froyek.chat.activeSession:${orgId}`, created.id);
      } catch {
        // abaikan
      }
      return created;
    },
    [activeSessionId, chatMessages, chatSessions, orgId, userId],
  );

  const renameChatSession = useCallback(async (sessionId: string, title: string) => {
    const clean = title.trim();
    if (!clean) return;
    setChatSessions((prev) => prev.map((s) => (s.id === sessionId ? { ...s, title: clean } : s)));
    await updateChatSessionMeta(sessionId, { title: clean });
  }, []);

  const togglePinChatSession = useCallback(async (session: ChatSessionItem) => {
    const nextPinned = !session.pinned;
    setChatSessions((prev) => prev.map((s) => (s.id === session.id ? { ...s, pinned: nextPinned } : s)));
    await updateChatSessionMeta(session.id, { pinned: nextPinned });
  }, []);

  const archiveChatSession = useCallback(
    async (session: ChatSessionItem, archived = true) => {
      setChatSessions((prev) => prev.map((s) => (s.id === session.id ? { ...s, archived } : s)));
      await updateChatSessionMeta(session.id, { archived });
      if (archived && activeSessionId === session.id) {
        const nextOpen = chatSessions.find((s) => s.id !== session.id && !s.archived);
        if (nextOpen) {
          await selectChatSession(nextOpen.id);
        } else {
          setActiveSessionId(null);
          setChatMessages([]);
          try {
            if (orgId) window.localStorage.removeItem(`froyek.chat.activeSession:${orgId}`);
          } catch {
            // abaikan
          }
        }
      }
    },
    [activeSessionId, chatSessions, orgId, selectChatSession],
  );

  const sendChat = useCallback(
    async (payload: {
      text: string;
      mode: 'dry_run' | 'execute';
      attachments: ChatAttachment[];
      scopeType?: ChatScopeType;
      scopeId?: string | null;
      scopeLabel?: string | null;
    }): Promise<AgentRunResponse | null> => {
      if (demoActive || !orgId || orgId === 'demo') {
        const now = new Date().toISOString();
        const userMsg: ChatMessageItem = {
          id: `demo-user-${Date.now()}`,
          runId: null,
          role: 'user',
          agentId: 'manager',
          content: payload.text,
          attachments: payload.attachments,
          toolTrace: [],
          evidenceRefs: [],
          modelUsed: null,
          degraded: false,
          promptTokens: 0,
          completionTokens: 0,
          costUsd: 0,
          latencyMs: null,
          sessionId: activeSessionId,
          mode: payload.mode,
          createdAt: now,
        };
        const aiMsg: ChatMessageItem = {
          id: `demo-ai-${Date.now() + 1}`,
          runId: 'demo-run',
          role: 'assistant',
          agentId: 'manager',
          content:
            `[Mode Demo · ${payload.mode}] Permintaan "${payload.text.slice(0, 80)}" diterima${payload.scopeLabel ? ` dalam konteks **${payload.scopeLabel}**` : ''}. Gunakan Halaman Rencana untuk simulasi penuh perbaikan lintas 6 agen tanpa menyentuh DB riil.`,
          attachments: [],
          toolTrace: [],
          evidenceRefs: [{ table: 'demo_mode', id: 'simulasi' }],
          modelUsed: 'demo-simulator',
          degraded: false,
          promptTokens: 0,
          completionTokens: 0,
          costUsd: 0,
          latencyMs: 12,
          sessionId: activeSessionId,
          mode: payload.mode,
          createdAt: now,
        };
        setChatMessages((prev) => [...prev, userMsg, aiMsg]);
        return null;
      }

      let targetSessionId = activeSessionId;
      let targetSession = chatSessions.find((s) => s.id === targetSessionId) ?? null;
      if (!targetSessionId) {
        const created = await createNewChatSession({
          title: buildAutoSessionTitle(payload.text, payload.scopeLabel),
          scopeType: payload.scopeType ?? 'global',
          scopeId: payload.scopeId ?? null,
          scopeLabel: payload.scopeLabel ?? null,
        });
        targetSessionId = created?.id ?? null;
        targetSession = created;
      } else if (targetSession && (targetSession.title === 'Sesi Baru Kantor AI' || targetSession.title === 'Percakapan Kantor AI')) {
        const autoTitle = buildAutoSessionTitle(payload.text, payload.scopeLabel);
        void renameChatSession(targetSessionId, autoTitle);
      }

      const optimisticId = `local-user-${Date.now()}`;
      setChatMessages((prev) => [
        ...prev,
        {
          id: optimisticId,
          runId: null,
          role: 'user',
          agentId: 'manager',
          content: payload.text,
          attachments: payload.attachments,
          toolTrace: [],
          evidenceRefs: [],
          modelUsed: null,
          degraded: false,
          promptTokens: 0,
          completionTokens: 0,
          costUsd: 0,
          latencyMs: null,
          sessionId: targetSessionId,
          mode: payload.mode,
          createdAt: new Date().toISOString(),
        },
      ]);
      setSendingChat(true);
      try {
        const res = await sendAgentChatMessage({
          text: payload.text,
          mode: payload.mode,
          attachments: payload.attachments,
          sessionId: targetSessionId,
          scopeType: payload.scopeType ?? targetSession?.scopeType,
          scopeId: payload.scopeId ?? targetSession?.scopeId,
          scopeLabel: payload.scopeLabel ?? targetSession?.scopeLabel,
          rollingSummary: targetSession?.rollingSummary || undefined,
        });
        const resolvedSid = res.sessionId ?? targetSessionId;
        if (resolvedSid && resolvedSid !== activeSessionId) {
          setActiveSessionId(resolvedSid);
          try {
            window.localStorage.setItem(`froyek.chat.activeSession:${orgId}`, resolvedSid);
          } catch {
            // abaikan
          }
        }
        setChatMessages((prev) => {
          const nextMsgs: ChatMessageItem[] = [
            ...prev,
            {
              id: `local-assistant-${Date.now()}`,
              runId: res.runId,
              role: 'assistant',
              agentId: res.agentId,
              content: res.explanation,
              attachments: [],
              toolTrace: res.toolTrace,
              evidenceRefs: res.evidenceRefs,
              modelUsed: res.modelUsed,
              degraded: res.degraded,
              promptTokens: res.telemetry.promptTokens,
              completionTokens: res.telemetry.completionTokens,
              costUsd: res.telemetry.costUsd,
              latencyMs: res.telemetry.latencyMs,
              llmStatus: res.llmStatus,
              status: res.status,
              sessionId: resolvedSid,
              mode: payload.mode,
              createdAt: new Date().toISOString(),
            },
          ];
          if (resolvedSid) {
            const nextSummary = buildRollingSummary(nextMsgs, targetSession?.rollingSummary ?? '');
            void updateChatSessionMeta(resolvedSid, { rollingSummary: nextSummary });
            setChatSessions((ss) =>
              ss.map((s) =>
                s.id === resolvedSid
                  ? { ...s, rollingSummary: nextSummary, lastMessageAt: new Date().toISOString() }
                  : s,
              ),
            );
          }
          return nextMsgs;
        });
        if (!res.ok && res.errorCode && res.errorCode !== 'kunci_openrouter_belum_diatur') {
          onNotify('Respon agen perlu perhatian', res.explanation, 'warn');
        } else if (payload.mode === 'execute') {
          void loadData(true);
        }
        return res;
      } finally {
        setSendingChat(false);
      }
    },
    [activeSessionId, chatSessions, createNewChatSession, demoActive, loadData, onNotify, orgId, renameChatSession],
  );

  const decideInbox = useCallback(
    async (item: AgentInboxItem, decision: 'approved' | 'rejected', correctionNote?: string) => {
      if (demoActive || !userId || !orgId || orgId === 'demo') {
        onNotify('Persetujuan antrean agen hanya aktif pada organisasi produksi.', undefined, 'info');
        return false;
      }
      setBusyInboxId(item.id);
      try {
        const res = await decideInboxItem({
          orgId,
          userId,
          item,
          decision,
          correctionNote,
        });
        if (!res.ok) {
          onNotify('Gagal memproses antrean', res.error, 'error');
          return false;
        }
        onNotify(
          decision === 'approved' ? 'Keputusan disetujui' : 'Keputusan ditolak & aturan koreksi dicatat',
          item.title,
          decision === 'approved' ? 'success' : 'warn',
        );
        await loadData(true);
        return true;
      } finally {
        setBusyInboxId(null);
      }
    },
    [demoActive, loadData, onNotify, orgId, userId],
  );

  const decideHqDecision = useCallback(
    async (decision: Decision, outcome: 'approved' | 'rejected', reason = '') => {
      if (decision.inboxItem) {
        return decideInbox(decision.inboxItem, outcome, outcome === 'rejected' ? reason : undefined);
      }
      let result = { ok: true, message: outcome === 'approved' ? 'Keputusan disetujui.' : 'Keputusan ditolak.' };
      if (decision.kind === 'agent_action' && decision.rawAction) {
        result = await approveOrRejectAgentAction({
          item: decision.rawAction,
          decision: outcome,
          userId: userId || 'owner',
          orgId,
          projects,
          onNavigate,
          onRefreshProjects: () => loadData(true),
        });
      } else if (decision.kind === 'bon_request' && decision.bonId) {
        result = await approveOrRejectBonRequest({
          bonId: decision.bonId,
          decision: outcome,
          reviewerId: userId || 'owner',
        });
      } else if (decision.kind === 'finance_reminder' && decision.reminderId && outcome === 'approved') {
        result = await acknowledgeProactiveReminder(decision.reminderId);
      }
      onNotify(
        result.ok ? (outcome === 'approved' ? 'Keputusan dieksekusi' : 'Keputusan ditolak') : 'Gagal memproses',
        result.message,
        result.ok ? (outcome === 'approved' ? 'success' : 'warn') : 'error',
      );
      await loadData(true);
      return result.ok;
    },
    [decideInbox, loadData, onNavigate, onNotify, orgId, projects, userId],
  );

  const undoAction = useCallback(
    async (actionId: string) => {
      if (demoActive || !userId || !orgId || orgId === 'demo') {
        onNotify('Undo hanya tersedia di organisasi produksi.', undefined, 'info');
        return false;
      }
      setBusyUndoId(actionId);
      try {
        await undoAgentOfficeAction(actionId, userId, userRole);
        onNotify('Mutasi berhasil dibatalkan (Undo)', undefined, 'success');
        await loadData(true);
        return true;
      } catch (err) {
        onNotify(
          'Gagal menjalankan undo',
          err instanceof Error ? err.message : 'Coba ulangi.',
          'error',
        );
        return false;
      } finally {
        setBusyUndoId(null);
      }
    },
    [demoActive, loadData, onNotify, orgId, userId, userRole],
  );

  const handleSaveOpenRouterKey = useCallback(
    async (apiKey: string): Promise<boolean> => {
      setSavingKey(true);
      try {
        const res = await saveOpenRouterApiKey(apiKey);
        if (!res.ok) {
          onNotify('Gagal menyimpan kunci OpenRouter', res.error, 'error');
          return false;
        }
        setOpenRouterStatus({ configured: true, hint: res.hint });
        setConnectionTestResult(null);
        onNotify('Kunci OpenRouter disimpan terenkripsi di server', undefined, 'success');
        return true;
      } finally {
        setSavingKey(false);
      }
    },
    [onNotify],
  );

  const handleDeleteOpenRouterKey = useCallback(async () => {
    setSavingKey(true);
    try {
      const res = await deleteOpenRouterApiKey();
      if (!res.ok) {
        onNotify('Gagal menghapus kunci OpenRouter', res.error, 'error');
        return;
      }
      setOpenRouterStatus({ configured: false, hint: null });
      setConnectionTestResult(null);
      onNotify('Kunci OpenRouter dihapus dari server', undefined, 'info');
    } finally {
      setSavingKey(false);
    }
  }, [onNotify]);

  const handleTestConnection = useCallback(
    async (opts?: { model?: string; apiKey?: string }): Promise<OpenRouterConnectionTestResult | null> => {
      if (demoActive || !orgId || orgId === 'demo') {
        onNotify('Tes koneksi OpenRouter hanya tersedia pada organisasi produksi.', undefined, 'info');
        return null;
      }
      setTestingConnection(true);
      try {
        const res = await testOpenRouterConnection({
          model: opts?.model || modelConfig.primaryModel,
          apiKey: opts?.apiKey,
        });
        setConnectionTestResult(res);
        if (res.ok) {
          onNotify(
            `Koneksi OpenRouter tersambung (${res.model})`,
            `Latensi ${res.latencyMs} ms · ${res.usage?.promptTokens ?? 0}+${res.usage?.completionTokens ?? 0} tok`,
            'success',
          );
        } else {
          onNotify(
            res.keyValid ? 'Kunci valid, model belum merespons' : 'Tes koneksi OpenRouter gagal',
            res.error,
            res.keyValid ? 'warn' : 'error',
          );
        }
        return res;
      } finally {
        setTestingConnection(false);
      }
    },
    [demoActive, modelConfig.primaryModel, onNotify, orgId],
  );

  const handleSaveModelConfig = useCallback(
    async (next: OrgModelConfig) => {
      if (!userId || !orgId || demoActive) return;
      setSavingConfig(true);
      try {
        const res = await saveOrgModelConfig(orgId, userId, next);
        if (!res.ok) {
          onNotify('Gagal menyimpan konfigurasi model', res.error, 'error');
          return;
        }
        setModelConfig(res.config);
        onNotify('Prioritas & fallback 5 model diperbarui', undefined, 'success');
      } finally {
        setSavingConfig(false);
      }
    },
    [demoActive, onNotify, orgId, userId],
  );

  return {
    orgDisplayName,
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
    autonomy,
    loading,
    decisionsLoading,
    refreshing,
    sendingChat,
    savingKey,
    testingConnection,
    connectionTestResult,
    savingConfig,
    killBusy,
    killLatencyMs,
    busyInboxId,
    busyUndoId,
    refresh: loadData,
    toggleKillSwitch,
    toggleAgentPause,
    changeAutonomy,
    sendChat,
    selectChatSession,
    createNewChatSession,
    renameChatSession,
    togglePinChatSession,
    archiveChatSession,
    decideInbox,
    decideHqDecision,
    undoAction,
    saveOpenRouterKey: handleSaveOpenRouterKey,
    deleteOpenRouterKey: handleDeleteOpenRouterKey,
    testConnection: handleTestConnection,
    saveModelConfig: handleSaveModelConfig,
  };
}
