import { create } from 'zustand';
import type {
  ChatEntityRef,
  ChatMessageStatus,
  ChatRichBlock,
  PersistentChatMessage,
  PersistentChatSession,
} from '../lib/chat/chatBlocks';
import {
  buildAutoSessionTitle,
  buildServerRollingSummary,
  fetchWorkspaceFromDb,
  isSoftDeleteExpired,
  syncCreateSessionToDb,
  syncLocalFallbackWorkspaceToDb,
  syncPatchSessionToDb,
  syncUpsertMessageToDb,
  type SyncLocalFallbackResult,
} from '../services/chatWorkspaceService';

export interface AutoApproveRule {
  id: string;
  actionType: string;
  label: string;
  createdAt: string;
}

export interface ChatPrefillPending {
  prompt: string;
  contextLabel?: string;
  refs?: ChatEntityRef[];
  autoStartScan?: boolean;
  initialContext?: PersistentChatSession['initialContext'];
  createdAt: number;
}

interface WorkspacePersistedPayload {
  sessions: PersistentChatSession[];
  messagesBySession: Record<string, PersistentChatMessage[]>;
  activeSessionId: string | null;
  sidebarOpen: boolean;
  readOnlyAiMode: boolean;
  autoApproveRules: AutoApproveRule[];
  snoozedUntilByKey: Record<string, string>;
  scrollTopBySession: Record<string, number>;
  updatedAt: number;
}

const STORAGE_PREFIX = 'froyek.chat.workspace.v1:';
const MAX_PERSISTED_DATA_URL_CHARS = 180_000;

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Fallback RFC-4122 UUID v4 valid agar kolom uuid Postgres tidak pernah menolak insert
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function getWorkspaceStorageKey(orgId: string, userId: string): string {
  return `${STORAGE_PREFIX}${orgId || 'demo'}:${userId || 'owner'}`;
}

function readLocalWorkspace(orgId: string, userId: string): WorkspacePersistedPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(getWorkspaceStorageKey(orgId, userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WorkspacePersistedPayload;
    if (!parsed || !Array.isArray(parsed.sessions)) return null;
    const now = Date.now();
    const cleanedSessions = parsed.sessions.filter((s) => !isSoftDeleteExpired(s.deletedAt, now));
    return {
      ...parsed,
      sessions: cleanedSessions,
      messagesBySession: parsed.messagesBySession ?? {},
      autoApproveRules: parsed.autoApproveRules ?? [],
      snoozedUntilByKey: parsed.snoozedUntilByKey ?? {},
      scrollTopBySession: parsed.scrollTopBySession ?? {},
      sidebarOpen: typeof parsed.sidebarOpen === 'boolean' ? parsed.sidebarOpen : true,
      readOnlyAiMode: Boolean(parsed.readOnlyAiMode),
    };
  } catch {
    return null;
  }
}

function stripHeavyAttachmentsForStorage(
  messagesBySession: Record<string, PersistentChatMessage[]>,
  dropAllDataUrls = false,
): Record<string, PersistentChatMessage[]> {
  const out: Record<string, PersistentChatMessage[]> = {};
  for (const [sid, list] of Object.entries(messagesBySession)) {
    out[sid] = list.map((m) => {
      if (!m.attachments || m.attachments.length === 0) return m;
      return {
        ...m,
        attachments: m.attachments.map((att) =>
          dropAllDataUrls || (att.dataUrl && att.dataUrl.length > MAX_PERSISTED_DATA_URL_CHARS)
            ? { id: att.id, name: att.name, mimeType: att.mimeType, sizeBytes: att.sizeBytes }
            : att,
        ),
      };
    });
  }
  return out;
}

function writeLocalWorkspace(
  orgId: string,
  userId: string,
  payload: WorkspacePersistedPayload,
): void {
  if (typeof window === 'undefined') return;
  const key = getWorkspaceStorageKey(orgId, userId);
  try {
    window.localStorage.setItem(
      key,
      JSON.stringify({
        ...payload,
        messagesBySession: stripHeavyAttachmentsForStorage(payload.messagesBySession, false),
      }),
    );
  } catch {
    // Bila kuota hampir penuh, simpan ulang tanpa base64 dataUrl agar teks & blok chat tetap aman 100%
    try {
      window.localStorage.setItem(
        key,
        JSON.stringify({
          ...payload,
          messagesBySession: stripHeavyAttachmentsForStorage(payload.messagesBySession, true),
        }),
      );
    } catch {
      // Abaikan kuota penuh ekstrem
    }
  }
}

let scrollPersistTimer: ReturnType<typeof setTimeout> | null = null;

export interface ChatWorkspaceState {
  orgId: string;
  userId: string;
  hydratedKey: string | null;
  sessions: PersistentChatSession[];
  messagesBySession: Record<string, PersistentChatMessage[]>;
  activeSessionId: string | null;
  sidebarOpen: boolean;
  readOnlyAiMode: boolean;
  autoApproveRules: AutoApproveRule[];
  snoozedUntilByKey: Record<string, string>;
  scrollTopBySession: Record<string, number>;
  backgroundScanRunning: boolean;
  backgroundFixRunning: boolean;
  pendingPrefill: ChatPrefillPending | null;
  hydrateSync: (orgId: string, userId: string) => void;
  hydrateWorkspace: (orgId: string, userId: string, demoActive: boolean) => Promise<void>;
  syncFromStorageEvent: (key: string | null, newValue: string | null) => void;
  setSidebarOpen: (open: boolean) => void;
  setReadOnlyAiMode: (readOnly: boolean) => void;
  setActiveSession: (sessionId: string | null) => void;
  setScrollTop: (sessionId: string, scrollTop: number) => void;
  createSession: (opts?: {
    title?: string;
    initialContext?: PersistentChatSession['initialContext'];
    activate?: boolean;
  }) => PersistentChatSession;
  renameSession: (sessionId: string, title: string, isAuto?: boolean) => void;
  togglePinSession: (sessionId: string) => void;
  archiveSession: (sessionId: string, archived?: boolean) => void;
  softDeleteSession: (sessionId: string) => void;
  restoreSession: (sessionId: string) => void;
  appendUserMessage: (args: {
    sessionId: string;
    content: string;
    refs?: ChatEntityRef[];
    attachments?: PersistentChatMessage['attachments'];
  }) => PersistentChatMessage;
  appendAssistantMessage: (args: {
    id?: string;
    sessionId: string;
    agentName?: string;
    content: string;
    blocks?: ChatRichBlock[];
    toolSteps?: PersistentChatMessage['toolSteps'];
    status?: ChatMessageStatus;
    modelUsed?: string | null;
    degraded?: boolean;
    errorMessage?: string | null;
    sourceCitation?: string | null;
    quickReplies?: string[];
  }) => PersistentChatMessage;
  updateMessage: (
    sessionId: string,
    messageId: string,
    patch: Partial<PersistentChatMessage>,
  ) => void;
  setMessageFeedback: (sessionId: string, messageId: string, feedback: 'up' | 'down' | null) => void;
  updateBlockStatus: (
    sessionId: string,
    messageId: string,
    blockMatcher: (block: ChatRichBlock) => boolean,
    updater: (block: ChatRichBlock) => ChatRichBlock,
  ) => void;
  addAutoApproveRule: (actionType: string, label: string) => void;
  revokeAutoApproveRule: (ruleId: string) => void;
  snoozeKey: (key: string, untilIso: string) => void;
  setBackgroundFlags: (flags: { scanRunning?: boolean; fixRunning?: boolean }) => void;
  setPendingPrefill: (prefill: ChatPrefillPending | null) => void;
  syncLocalFallbackMessages: (sessionId?: string | null) => Promise<SyncLocalFallbackResult>;
  searchWorkspace: (query: string, opts?: { includeArchived?: boolean; includeDeleted?: boolean }) => PersistentChatSession[];
}

function persistSnapshot(state: ChatWorkspaceState): void {
  writeLocalWorkspace(state.orgId, state.userId, {
    sessions: state.sessions,
    messagesBySession: state.messagesBySession,
    activeSessionId: state.activeSessionId,
    sidebarOpen: state.sidebarOpen,
    readOnlyAiMode: state.readOnlyAiMode,
    autoApproveRules: state.autoApproveRules,
    snoozedUntilByKey: state.snoozedUntilByKey,
    scrollTopBySession: state.scrollTopBySession,
    updatedAt: Date.now(),
  });
}

function markLocalFallback(messageId: string): void {
  useChatWorkspaceStore.setState((s) => ({
    messagesBySession: Object.fromEntries(
      Object.entries(s.messagesBySession).map(([sid, list]) => [
        sid,
        list.map((m) => (m.id === messageId ? { ...m, localFallback: true } : m)),
      ]),
    ),
  }));
  persistSnapshot(useChatWorkspaceStore.getState());
}

export const useChatWorkspaceStore = create<ChatWorkspaceState>((set, get) => ({
  orgId: 'demo',
  userId: 'demo-owner',
  hydratedKey: null,
  sessions: [],
  messagesBySession: {},
  activeSessionId: null,
  sidebarOpen: typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  readOnlyAiMode: false,
  autoApproveRules: [],
  snoozedUntilByKey: {},
  scrollTopBySession: {},
  backgroundScanRunning: false,
  backgroundFixRunning: false,
  pendingPrefill: null,

  hydrateSync: (orgId, userId) => {
    const cleanOrg = orgId || 'demo';
    const cleanUser = userId || 'owner';
    const key = `${cleanOrg}:${cleanUser}`;
    if (get().hydratedKey === key) return;
    const local = readLocalWorkspace(cleanOrg, cleanUser);
    if (local) {
      set({
        orgId: cleanOrg,
        userId: cleanUser,
        hydratedKey: key,
        sessions: local.sessions,
        messagesBySession: local.messagesBySession,
        activeSessionId:
          local.activeSessionId && local.sessions.some((s) => s.id === local.activeSessionId && !s.deletedAt)
            ? local.activeSessionId
            : local.sessions.find((s) => !s.deletedAt && !s.archived)?.id ?? null,
        sidebarOpen: local.sidebarOpen,
        readOnlyAiMode: local.readOnlyAiMode,
        autoApproveRules: local.autoApproveRules,
        snoozedUntilByKey: local.snoozedUntilByKey,
        scrollTopBySession: local.scrollTopBySession,
      });
    } else {
      set({ orgId: cleanOrg, userId: cleanUser, hydratedKey: key });
    }
  },

  hydrateWorkspace: async (orgId, userId, demoActive) => {
    const cleanOrg = orgId || 'demo';
    const cleanUser = userId || 'owner';
    const key = `${cleanOrg}:${cleanUser}`;
    if (get().hydratedKey === key && demoActive) return;

    const local = readLocalWorkspace(cleanOrg, cleanUser);
    if (local) {
      const memSessions = get().hydratedKey === key ? get().sessions : [];
      const mergedSessionMap = new Map<string, PersistentChatSession>();
      for (const s of local.sessions) mergedSessionMap.set(s.id, s);
      for (const s of memSessions) mergedSessionMap.set(s.id, s);
      const mergedSessions = Array.from(mergedSessionMap.values());
      set({
        orgId: cleanOrg,
        userId: cleanUser,
        hydratedKey: key,
        sessions: mergedSessions,
        messagesBySession: { ...local.messagesBySession, ...(get().hydratedKey === key ? get().messagesBySession : {}) },
        activeSessionId:
          get().activeSessionId && mergedSessions.some((s) => s.id === get().activeSessionId && !s.deletedAt)
            ? get().activeSessionId
            : local.activeSessionId && mergedSessions.some((s) => s.id === local.activeSessionId && !s.deletedAt)
            ? local.activeSessionId
            : mergedSessions.find((s) => !s.deletedAt && !s.archived)?.id ?? null,
        sidebarOpen: local.sidebarOpen,
        readOnlyAiMode: local.readOnlyAiMode,
        autoApproveRules: local.autoApproveRules,
        snoozedUntilByKey: local.snoozedUntilByKey,
        scrollTopBySession: local.scrollTopBySession,
      });
    } else if (get().hydratedKey !== key) {
      set({
        orgId: cleanOrg,
        userId: cleanUser,
        hydratedKey: key,
        sessions: [],
        messagesBySession: {},
        activeSessionId: null,
      });
    }

    if (!demoActive && cleanOrg !== 'demo' && cleanUser !== 'demo-owner') {
      const remote = await fetchWorkspaceFromDb(cleanOrg, cleanUser);
      if (remote && remote.sessions.length > 0) {
        const mergedMap = new Map<string, PersistentChatSession>();
        for (const s of get().sessions) mergedMap.set(s.id, s);
        for (const s of remote.sessions) {
          const existing = mergedMap.get(s.id);
          if (!existing || Date.parse(s.updatedAt) >= Date.parse(existing.updatedAt)) {
            mergedMap.set(s.id, s);
          }
        }
        const mergedSessions = Array.from(mergedMap.values()).filter(
          (s) => !isSoftDeleteExpired(s.deletedAt),
        );
        const mergedMsgs: Record<string, PersistentChatMessage[]> = { ...get().messagesBySession };
        for (const [sid, list] of Object.entries(remote.messagesBySession)) {
          const existingList = mergedMsgs[sid] ?? [];
          const byId = new Map<string, PersistentChatMessage>();
          for (const m of existingList) byId.set(m.id, m);
          for (const m of list) byId.set(m.id, m);
          mergedMsgs[sid] = Array.from(byId.values()).sort(
            (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
          );
        }
        const currentActive = get().activeSessionId;
        const resolvedActive =
          currentActive && mergedSessions.some((s) => s.id === currentActive && !s.deletedAt)
            ? currentActive
            : mergedSessions.find((s) => !s.deletedAt && !s.archived)?.id ?? null;

        set({
          sessions: mergedSessions,
          messagesBySession: mergedMsgs,
          activeSessionId: resolvedActive,
        });
        persistSnapshot(get());
      }
    }
  },

  syncFromStorageEvent: (key, newValue) => {
    const state = get();
    const expected = getWorkspaceStorageKey(state.orgId, state.userId);
    if (!key || key !== expected || !newValue) return;
    try {
      const parsed = JSON.parse(newValue) as WorkspacePersistedPayload;
      if (!parsed || !Array.isArray(parsed.sessions)) return;
      set({
        sessions: parsed.sessions.filter((s) => !isSoftDeleteExpired(s.deletedAt)),
        messagesBySession: parsed.messagesBySession ?? state.messagesBySession,
        sidebarOpen: typeof parsed.sidebarOpen === 'boolean' ? parsed.sidebarOpen : state.sidebarOpen,
        readOnlyAiMode: Boolean(parsed.readOnlyAiMode),
        autoApproveRules: parsed.autoApproveRules ?? state.autoApproveRules,
        snoozedUntilByKey: parsed.snoozedUntilByKey ?? state.snoozedUntilByKey,
      });
    } catch {
      // Abaikan JSON rusak
    }
  },

  setSidebarOpen: (open) => {
    set({ sidebarOpen: open });
    persistSnapshot(get());
  },

  setReadOnlyAiMode: (readOnly) => {
    set({ readOnlyAiMode: readOnly });
    persistSnapshot(get());
  },

  setActiveSession: (sessionId) => {
    set({ activeSessionId: sessionId });
    persistSnapshot(get());
  },

  setScrollTop: (sessionId, scrollTop) => {
    set((s) => ({
      scrollTopBySession: { ...s.scrollTopBySession, [sessionId]: scrollTop },
    }));
    if (scrollPersistTimer) clearTimeout(scrollPersistTimer);
    scrollPersistTimer = setTimeout(() => {
      scrollPersistTimer = null;
      persistSnapshot(get());
    }, 220);
  },

  createSession: (opts) => {
    const state = get();
    const now = new Date().toISOString();
    const title = opts?.title?.trim() || 'Chat baru';
    const session: PersistentChatSession = {
      id: makeUuid(),
      orgId: state.orgId,
      userId: state.userId,
      title,
      autoTitle: !opts?.title,
      pinned: false,
      archived: false,
      archivedAt: null,
      deletedAt: null,
      initialContext: opts?.initialContext ?? null,
      rollingSummary: '',
      lastMessageAt: now,
      createdAt: now,
      updatedAt: now,
    };
    set((s) => ({
      sessions: [session, ...s.sessions],
      messagesBySession: { ...s.messagesBySession, [session.id]: [] },
      activeSessionId: opts?.activate === false ? s.activeSessionId : session.id,
    }));
    persistSnapshot(get());
    void syncCreateSessionToDb(session);
    return session;
  },

  renameSession: (sessionId, title, isAuto = false) => {
    const clean = title.trim().slice(0, 96);
    if (!clean) return;
    const now = new Date().toISOString();
    set((s) => ({
      sessions: s.sessions.map((sess) =>
        sess.id === sessionId ? { ...sess, title: clean, autoTitle: isAuto, updatedAt: now } : sess,
      ),
    }));
    persistSnapshot(get());
    void syncPatchSessionToDb(sessionId, get().orgId, {
      title: clean,
      autoTitle: isAuto,
      updatedAt: now,
    }, get().userId);
  },

  togglePinSession: (sessionId) => {
    const target = get().sessions.find((s) => s.id === sessionId);
    if (!target) return;
    const nextPinned = !target.pinned;
    const now = new Date().toISOString();
    set((s) => ({
      sessions: s.sessions.map((sess) =>
        sess.id === sessionId ? { ...sess, pinned: nextPinned, updatedAt: now } : sess,
      ),
    }));
    persistSnapshot(get());
    void syncPatchSessionToDb(sessionId, get().orgId, { pinned: nextPinned, updatedAt: now }, get().userId);
  },

  archiveSession: (sessionId, archived = true) => {
    const now = new Date().toISOString();
    const archivedAt = archived ? now : null;
    set((s) => {
      const nextSessions = s.sessions.map((sess) =>
        sess.id === sessionId ? { ...sess, archived, archivedAt, updatedAt: now } : sess,
      );
      const nextActive =
        archived && s.activeSessionId === sessionId
          ? nextSessions.find((x) => !x.archived && !x.deletedAt)?.id ?? null
          : s.activeSessionId;
      return { sessions: nextSessions, activeSessionId: nextActive };
    });
    persistSnapshot(get());
    void syncPatchSessionToDb(sessionId, get().orgId, { archived, archivedAt, updatedAt: now }, get().userId);
  },

  softDeleteSession: (sessionId) => {
    const now = new Date().toISOString();
    set((s) => {
      const nextSessions = s.sessions.map((sess) =>
        sess.id === sessionId ? { ...sess, deletedAt: now, pinned: false, updatedAt: now } : sess,
      );
      const nextActive =
        s.activeSessionId === sessionId
          ? nextSessions.find((x) => !x.archived && !x.deletedAt)?.id ?? null
          : s.activeSessionId;
      return { sessions: nextSessions, activeSessionId: nextActive };
    });
    persistSnapshot(get());
    void syncPatchSessionToDb(sessionId, get().orgId, {
      deletedAt: now,
      pinned: false,
      updatedAt: now,
    }, get().userId);
  },

  restoreSession: (sessionId) => {
    const now = new Date().toISOString();
    set((s) => ({
      sessions: s.sessions.map((sess) =>
        sess.id === sessionId
          ? { ...sess, deletedAt: null, archived: false, archivedAt: null, updatedAt: now }
          : sess,
      ),
      activeSessionId: sessionId,
    }));
    persistSnapshot(get());
    void syncPatchSessionToDb(sessionId, get().orgId, {
      deletedAt: null,
      archived: false,
      archivedAt: null,
      updatedAt: now,
    }, get().userId);
  },

  appendUserMessage: ({ sessionId, content, refs = [], attachments = [] }) => {
    const state = get();
    const now = new Date().toISOString();
    const msg: PersistentChatMessage = {
      id: makeUuid(),
      sessionId,
      orgId: state.orgId,
      userId: state.userId,
      role: 'user',
      content,
      blocks: [{ v: 1, type: 'teks', content }],
      refs,
      attachments,
      status: 'done',
      createdAt: now,
    };
    const existingList = state.messagesBySession[sessionId] ?? [];
    const nextList = [...existingList, msg];
    const targetSess = state.sessions.find((s) => s.id === sessionId);
    const shouldAutoTitle =
      targetSess &&
      (targetSess.autoTitle || targetSess.title === 'Chat baru') &&
      existingList.length === 0;
    const nextTitle = shouldAutoTitle
      ? buildAutoSessionTitle(content, targetSess?.initialContext?.label)
      : targetSess?.title;
    const nextSummary = buildServerRollingSummary(nextList, targetSess?.rollingSummary ?? '');

    set((s) => ({
      messagesBySession: { ...s.messagesBySession, [sessionId]: nextList },
      sessions: s.sessions.map((sess) =>
        sess.id === sessionId
          ? {
              ...sess,
              title: nextTitle ?? sess.title,
              rollingSummary: nextSummary,
              lastMessageAt: now,
              updatedAt: now,
            }
          : sess,
      ),
    }));
    persistSnapshot(get());
    void syncUpsertMessageToDb(msg).then((ok) => {
      if (!ok) markLocalFallback(msg.id);
    });
    void syncPatchSessionToDb(sessionId, state.orgId, {
      ...(shouldAutoTitle ? { title: nextTitle } : {}),
      rollingSummary: nextSummary,
      lastMessageAt: now,
      updatedAt: now,
    }, state.userId);
    return msg;
  },

  appendAssistantMessage: ({
    id,
    sessionId,
    agentName = 'Manajer Umum',
    content,
    blocks,
    toolSteps,
    status = 'done',
    modelUsed = null,
    degraded = false,
    errorMessage = null,
    sourceCitation = null,
    quickReplies,
  }) => {
    const state = get();
    const now = new Date().toISOString();
    const normalizedBlocks: ChatRichBlock[] =
      blocks && blocks.length > 0 ? blocks : [{ v: 1, type: 'teks', content }];
    const msg: PersistentChatMessage = {
      id: id ?? makeUuid(),
      sessionId,
      orgId: state.orgId,
      userId: state.userId,
      role: 'assistant',
      agentName,
      content,
      blocks: normalizedBlocks,
      refs: [],
      attachments: [],
      toolSteps,
      modelUsed,
      degraded,
      status,
      errorMessage,
      sourceCitation,
      quickReplies,
      createdAt: now,
    };
    const nextList = [...(state.messagesBySession[sessionId] ?? []), msg];
    const targetSess = state.sessions.find((s) => s.id === sessionId);
    const nextSummary = buildServerRollingSummary(nextList, targetSess?.rollingSummary ?? '');

    set((s) => ({
      messagesBySession: { ...s.messagesBySession, [sessionId]: nextList },
      sessions: s.sessions.map((sess) =>
        sess.id === sessionId
          ? { ...sess, rollingSummary: nextSummary, lastMessageAt: now, updatedAt: now }
          : sess,
      ),
    }));
    persistSnapshot(get());
    void syncUpsertMessageToDb(msg).then((ok) => {
      if (!ok) markLocalFallback(msg.id);
    });
    void syncPatchSessionToDb(sessionId, state.orgId, {
      rollingSummary: nextSummary,
      lastMessageAt: now,
      updatedAt: now,
    }, state.userId);
    return msg;
  },

  updateMessage: (sessionId, messageId, patch) => {
    const now = new Date().toISOString();
    set((s) => {
      const list = s.messagesBySession[sessionId] ?? [];
      const nextList = list.map((m) => (m.id === messageId ? { ...m, ...patch } : m));
      return {
        messagesBySession: { ...s.messagesBySession, [sessionId]: nextList },
        sessions: s.sessions.map((sess) =>
          sess.id === sessionId ? { ...sess, lastMessageAt: now, updatedAt: now } : sess,
        ),
      };
    });
    persistSnapshot(get());
    const updatedMsg = (get().messagesBySession[sessionId] ?? []).find((m) => m.id === messageId);
    if (updatedMsg) {
      void syncUpsertMessageToDb(updatedMsg).then((ok) => {
        if (!ok) markLocalFallback(updatedMsg.id);
      });
    }
  },

  setMessageFeedback: (sessionId, messageId, feedback) => {
    get().updateMessage(sessionId, messageId, { feedback });
  },

  updateBlockStatus: (sessionId, messageId, blockMatcher, updater) => {
    const list = get().messagesBySession[sessionId] ?? [];
    const target = list.find((m) => m.id === messageId);
    if (!target) return;
    const nextBlocks = target.blocks.map((b) => (blockMatcher(b) ? updater(b) : b));
    get().updateMessage(sessionId, messageId, { blocks: nextBlocks });
  },

  addAutoApproveRule: (actionType, label) => {
    const exists = get().autoApproveRules.some((r) => r.actionType === actionType);
    if (exists) return;
    const rule: AutoApproveRule = {
      id: makeUuid(),
      actionType,
      label,
      createdAt: new Date().toISOString(),
    };
    set((s) => ({ autoApproveRules: [rule, ...s.autoApproveRules] }));
    persistSnapshot(get());
  },

  revokeAutoApproveRule: (ruleId) => {
    set((s) => ({
      autoApproveRules: s.autoApproveRules.filter((r) => r.id !== ruleId),
    }));
    persistSnapshot(get());
  },

  snoozeKey: (key, untilIso) => {
    set((s) => ({
      snoozedUntilByKey: { ...s.snoozedUntilByKey, [key]: untilIso },
    }));
    persistSnapshot(get());
  },

  setBackgroundFlags: ({ scanRunning, fixRunning }) => {
    set((s) => ({
      ...(scanRunning !== undefined ? { backgroundScanRunning: scanRunning } : {}),
      ...(fixRunning !== undefined ? { backgroundFixRunning: fixRunning } : {}),
    }));
  },

  setPendingPrefill: (prefill) => set({ pendingPrefill: prefill }),

  syncLocalFallbackMessages: async (sessionId) => {
    const state = get();
    const result = await syncLocalFallbackWorkspaceToDb({
      orgId: state.orgId,
      userId: state.userId,
      sessions: state.sessions,
      messagesBySession: state.messagesBySession,
      sessionId: sessionId ?? null,
    });
    if (result.syncedMessageIds.length > 0) {
      const syncedIds = new Set(result.syncedMessageIds);
      set((s) => ({
        messagesBySession: Object.fromEntries(
          Object.entries(s.messagesBySession).map(([sid, list]) => [
            sid,
            list.map((msg) => (syncedIds.has(msg.id) ? { ...msg, localFallback: false } : msg)),
          ]),
        ),
      }));
      persistSnapshot(get());
    }
    return result;
  },

  searchWorkspace: (query, opts) => {
    const q = query.trim().toLowerCase();
    const state = get();
    const now = Date.now();
    return state.sessions
      .filter((s) => {
        if (isSoftDeleteExpired(s.deletedAt, now)) return false;
        if (!opts?.includeDeleted && s.deletedAt) return false;
        if (opts?.includeDeleted && !s.deletedAt) return false;
        if (!opts?.includeArchived && s.archived) return false;
        if (!q) return true;
        if (s.title.toLowerCase().includes(q)) return true;
        if ((s.initialContext?.label ?? '').toLowerCase().includes(q)) return true;
        const msgs = state.messagesBySession[s.id] ?? [];
        return msgs.some((m) => m.content.toLowerCase().includes(q));
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return Date.parse(b.lastMessageAt || b.updatedAt) - Date.parse(a.lastMessageAt || a.updatedAt);
      });
  },
}));

export function bindCrossTabChatSync(): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (e: StorageEvent) => {
    useChatWorkspaceStore.getState().syncFromStorageEvent(e.key, e.newValue);
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}
