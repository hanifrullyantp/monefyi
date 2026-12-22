import { supabase } from '../lib/supabase';
import type {
  ChatEntityRef,
  ChatMessageStatus,
  ChatRichBlock,
  PersistentChatMessage,
  PersistentChatSession,
} from '../lib/chat/chatBlocks';

export const CHAT_SOFT_DELETE_RETENTION_DAYS = 30;
const SOFT_DELETE_RETENTION_MS = CHAT_SOFT_DELETE_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export function buildAutoSessionTitle(firstText: string, contextLabel?: string | null): string {
  const clean = String(firstText ?? '')
    .replace(/@\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) {
    return contextLabel ? `Diskusi ${contextLabel}` : 'Chat baru';
  }
  const clipped = clean.length > 52 ? `${clean.slice(0, 49).trim()}...` : clean;
  if (
    contextLabel &&
    contextLabel !== 'Beranda Kantor Utama' &&
    !clipped.toLowerCase().includes(contextLabel.toLowerCase())
  ) {
    return `${clipped} · ${contextLabel.slice(0, 22)}`;
  }
  return clipped;
}

export function buildServerRollingSummary(
  messages: readonly PersistentChatMessage[],
  priorSummary = '',
): string {
  if (messages.length <= 10) return priorSummary;
  const older = messages.slice(0, messages.length - 8);
  const digest = older
    .slice(-14)
    .map((m) => `${m.role === 'user' ? 'Pemilik' : 'AI'}: ${m.content.replace(/\s+/g, ' ').trim().slice(0, 90)}`)
    .filter(Boolean)
    .join(' | ');
  const combined = [priorSummary.trim(), digest].filter(Boolean).join(' | ');
  return combined.length > 900 ? combined.slice(combined.length - 900) : combined;
}

export function isSoftDeleteExpired(deletedAt: string | null, nowMs = Date.now()): boolean {
  if (!deletedAt) return false;
  const parsed = Date.parse(deletedAt);
  if (!Number.isFinite(parsed)) return false;
  return nowMs - parsed > SOFT_DELETE_RETENTION_MS;
}

export function groupSessionsByRecency(
  sessions: readonly PersistentChatSession[],
  now = new Date(),
): Array<{
  key: 'pinned' | 'today' | 'yesterday' | 'week' | 'older';
  label: string;
  items: PersistentChatSession[];
}> {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const oneDayMs = 24 * 60 * 60 * 1000;
  const startOfYesterday = startOfToday - oneDayMs;
  const startOfWeek = startOfToday - 7 * oneDayMs;

  const active = sessions
    .filter((s) => !s.deletedAt && !s.archived)
    .slice()
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return Date.parse(b.lastMessageAt || b.updatedAt) - Date.parse(a.lastMessageAt || a.updatedAt);
    });

  const pinned = active.filter((s) => s.pinned);
  const unpinned = active.filter((s) => !s.pinned);

  const today: PersistentChatSession[] = [];
  const yesterday: PersistentChatSession[] = [];
  const week: PersistentChatSession[] = [];
  const older: PersistentChatSession[] = [];

  for (const s of unpinned) {
    const ts = Date.parse(s.lastMessageAt || s.updatedAt || s.createdAt);
    if (!Number.isFinite(ts) || ts >= startOfToday) today.push(s);
    else if (ts >= startOfYesterday) yesterday.push(s);
    else if (ts >= startOfWeek) week.push(s);
    else older.push(s);
  }

  return [
    ...(pinned.length > 0 ? [{ key: 'pinned' as const, label: 'Disematkan', items: pinned }] : []),
    ...(today.length > 0 ? [{ key: 'today' as const, label: 'Hari ini', items: today }] : []),
    ...(yesterday.length > 0 ? [{ key: 'yesterday' as const, label: 'Kemarin', items: yesterday }] : []),
    ...(week.length > 0 ? [{ key: 'week' as const, label: '7 hari', items: week }] : []),
    ...(older.length > 0 ? [{ key: 'older' as const, label: 'Lebih lama', items: older }] : []),
  ];
}

export interface SyncDbResult {
  ok: boolean;
  error: string | null;
}

export interface SyncLocalFallbackResult {
  ok: boolean;
  syncedMessages: number;
  syncedMessageIds: string[];
  error: string | null;
}

export async function syncCreateSessionToDbDetailed(session: PersistentChatSession): Promise<SyncDbResult> {
  if (!session.orgId || session.orgId === 'demo') return { ok: true, error: null };
  try {
    const { error } = await supabase.from('planner_agent_chat_sessions').upsert({
      id: session.id,
      org_id: session.orgId,
      user_id: session.userId,
      title: session.title,
      auto_title: session.autoTitle,
      pinned: session.pinned,
      archived: session.archived,
      archived_at: session.archivedAt,
      deleted_at: session.deletedAt,
      initial_context: session.initialContext,
      scope_type: 'global',
      scope_label: session.initialContext?.label ?? 'Chat AI',
      rolling_summary: session.rollingSummary,
      last_message_at: session.lastMessageAt,
      updated_at: session.updatedAt,
    }, { onConflict: 'id' });
    if (error) {
      const { error: fallbackError } = await supabase.from('planner_agent_chat_sessions').upsert({
        id: session.id,
        org_id: session.orgId,
        user_id: session.userId,
        title: session.title,
        pinned: session.pinned,
        archived: session.archived,
        scope_type: 'global',
        scope_label: session.initialContext?.label ?? 'Chat AI',
        rolling_summary: session.rollingSummary,
        last_message_at: session.lastMessageAt,
        updated_at: session.updatedAt,
      }, { onConflict: 'id' });
      if (fallbackError) {
        return {
          ok: false,
          error: fallbackError.message || error.message || 'Gagal menyinkronkan sesi ke server.',
        };
      }
    }
    return { ok: true, error: null };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal menyinkronkan sesi ke server.',
    };
  }
}

export async function syncCreateSessionToDb(session: PersistentChatSession): Promise<void> {
  await syncCreateSessionToDbDetailed(session);
}

export async function syncPatchSessionToDb(
  sessionId: string,
  orgId: string,
  patch: Partial<PersistentChatSession>,
  userId?: string,
): Promise<void> {
  if (!orgId || orgId === 'demo' || !sessionId) return;
  try {
    const payload: Record<string, unknown> = {
      updated_at: patch.updatedAt ?? new Date().toISOString(),
    };
    if (patch.title !== undefined) payload.title = patch.title;
    if (patch.autoTitle !== undefined) payload.auto_title = patch.autoTitle;
    if (patch.pinned !== undefined) payload.pinned = patch.pinned;
    if (patch.archived !== undefined) payload.archived = patch.archived;
    if (patch.archivedAt !== undefined) payload.archived_at = patch.archivedAt;
    if (patch.deletedAt !== undefined) payload.deleted_at = patch.deletedAt;
    if (patch.rollingSummary !== undefined) payload.rolling_summary = patch.rollingSummary;
    if (patch.lastMessageAt !== undefined) payload.last_message_at = patch.lastMessageAt;

    let q = supabase
      .from('planner_agent_chat_sessions')
      .update(payload)
      .eq('id', sessionId)
      .eq('org_id', orgId);
    if (userId) q = q.eq('user_id', userId);
    const { error } = await q;

    if (error && (patch.title !== undefined || patch.pinned !== undefined || patch.archived !== undefined)) {
      let fb = supabase
        .from('planner_agent_chat_sessions')
        .update({
          ...(patch.title !== undefined ? { title: patch.title } : {}),
          ...(patch.pinned !== undefined ? { pinned: patch.pinned } : {}),
          ...(patch.archived !== undefined ? { archived: patch.archived } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq('id', sessionId)
        .eq('org_id', orgId);
      if (userId) fb = fb.eq('user_id', userId);
      await fb;
    }
  } catch {
    // Non-blocking
  }
}

export async function syncUpsertMessageToDbDetailed(msg: PersistentChatMessage): Promise<SyncDbResult> {
  if (!msg.orgId || msg.orgId === 'demo') return { ok: true, error: null };
  try {
    const lightAttachments = (msg.attachments ?? []).map((att) => ({
      id: att.id,
      name: att.name,
      mimeType: att.mimeType,
      sizeBytes: att.sizeBytes,
    }));
    const { error } = await supabase.from('planner_agent_chat_messages').upsert({
      id: msg.id,
      session_id: msg.sessionId,
      org_id: msg.orgId,
      user_id: msg.userId,
      role: msg.role,
      agent_id: msg.agentName ?? 'manager',
      content: msg.content,
      blocks: msg.blocks,
      refs: msg.refs,
      attachments: lightAttachments,
      status: msg.status,
      error_message: msg.errorMessage ?? null,
      feedback: msg.feedback ?? null,
      model_used: msg.modelUsed ?? null,
      degraded: Boolean(msg.degraded),
      created_at: msg.createdAt,
    }, { onConflict: 'id' });
    if (error) {
      const { error: fallbackError } = await supabase.from('planner_agent_chat_messages').upsert({
        id: msg.id,
        session_id: msg.sessionId,
        org_id: msg.orgId,
        user_id: msg.userId,
        role: msg.role,
        agent_id: msg.agentName ?? 'manager',
        content: msg.content,
        attachments: lightAttachments,
        model_used: msg.modelUsed ?? null,
        degraded: Boolean(msg.degraded),
        created_at: msg.createdAt,
      }, { onConflict: 'id' });
      if (fallbackError) {
        return {
          ok: false,
          error: fallbackError.message || error.message || 'Gagal menyinkronkan pesan ke server.',
        };
      }
    }
    return { ok: true, error: null };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal menyinkronkan pesan ke server.',
    };
  }
}

export async function syncUpsertMessageToDb(msg: PersistentChatMessage): Promise<boolean> {
  return (await syncUpsertMessageToDbDetailed(msg)).ok;
}

export async function syncLocalFallbackWorkspaceToDb(params: {
  orgId: string;
  userId: string;
  sessions: readonly PersistentChatSession[];
  messagesBySession: Record<string, PersistentChatMessage[]>;
  sessionId?: string | null;
}): Promise<SyncLocalFallbackResult> {
  const { orgId, userId, sessionId } = params;
  if (!orgId || orgId === 'demo') {
    return {
      ok: false,
      syncedMessages: 0,
      syncedMessageIds: [],
      error: 'Sinkronisasi hanya tersedia untuk organisasi produksi.',
    };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      syncedMessages: 0,
      syncedMessageIds: [],
      error: 'Perangkat sedang offline. Sambungkan internet lalu coba lagi.',
    };
  }
  const fallbackMessages = Object.values(params.messagesBySession)
    .flat()
    .filter(
      (msg) =>
        Boolean(msg.localFallback) &&
        msg.orgId === orgId &&
        msg.userId === userId &&
        (!sessionId || msg.sessionId === sessionId),
    );
  if (fallbackMessages.length === 0) {
    return { ok: true, syncedMessages: 0, syncedMessageIds: [], error: null };
  }

  const neededSessionIds = new Set(fallbackMessages.map((msg) => msg.sessionId));
  const sessionsToSync = params.sessions.filter(
    (session) =>
      neededSessionIds.has(session.id) &&
      session.orgId === orgId &&
      session.userId === userId,
  );
  const missingSessionId = Array.from(neededSessionIds).find(
    (id) => !sessionsToSync.some((session) => session.id === id),
  );
  if (missingSessionId) {
    return {
      ok: false,
      syncedMessages: 0,
      syncedMessageIds: [],
      error: 'Sesi lokal untuk pesan ini tidak ditemukan sehingga belum dapat disinkronkan.',
    };
  }

  const syncedMessageIds: string[] = [];
  try {
    for (const session of sessionsToSync) {
      const result = await syncCreateSessionToDbDetailed(session);
      if (!result.ok) {
        return {
          ok: false,
          syncedMessages: syncedMessageIds.length,
          syncedMessageIds,
          error: result.error || 'Gagal menyinkronkan sesi ke server.',
        };
      }
    }
    for (const msg of fallbackMessages) {
      const result = await syncUpsertMessageToDbDetailed(msg);
      if (!result.ok) {
        return {
          ok: false,
          syncedMessages: syncedMessageIds.length,
          syncedMessageIds,
          error: result.error || 'Gagal menyinkronkan pesan ke server.',
        };
      }
      syncedMessageIds.push(msg.id);
    }
    return {
      ok: true,
      syncedMessages: syncedMessageIds.length,
      syncedMessageIds,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      syncedMessages: syncedMessageIds.length,
      syncedMessageIds,
      error: err instanceof Error ? err.message : 'Gagal menyinkronkan pesan ke server.',
    };
  }
}

export async function syncLocalFallbackChatMessageToDb(params: {
  orgId: string;
  userId: string;
  sessionId: string;
  message: {
    id: string;
    role: 'user' | 'assistant' | 'system';
    agentId: string;
    content: string;
    attachments: Array<{ name: string; url: string; mimeType?: string }>;
    modelUsed: string | null;
    degraded: boolean;
    status?: string;
    createdAt: string;
  };
}): Promise<SyncDbResult> {
  const { orgId, userId, sessionId, message } = params;
  if (!orgId || orgId === 'demo') {
    return {
      ok: false,
      error: 'Sinkronisasi hanya tersedia untuk organisasi produksi.',
    };
  }
  if (!sessionId) {
    return { ok: false, error: 'Sesi chat tidak ditemukan untuk pesan ini.' };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      error: 'Perangkat sedang offline. Sambungkan internet lalu coba lagi.',
    };
  }
  try {
    const lightAttachments = (message.attachments ?? []).map((att, idx) => ({
      id: `${message.id}-att-${idx}`,
      name: att.name,
      mimeType: att.mimeType ?? 'application/octet-stream',
    }));
    const { error } = await supabase.from('planner_agent_chat_messages').upsert({
      id: message.id,
      session_id: sessionId,
      org_id: orgId,
      user_id: userId,
      role: message.role,
      agent_id: message.agentId || 'manager',
      content: message.content,
      blocks: [{ v: 1, type: 'teks', content: message.content }],
      refs: [],
      attachments: lightAttachments,
      status: message.status || 'done',
      model_used: message.modelUsed ?? null,
      degraded: Boolean(message.degraded),
      created_at: message.createdAt,
    }, { onConflict: 'id' });
    if (error) {
      const { error: fallbackError } = await supabase.from('planner_agent_chat_messages').upsert({
        id: message.id,
        session_id: sessionId,
        org_id: orgId,
        user_id: userId,
        role: message.role,
        agent_id: message.agentId || 'manager',
        content: message.content,
        attachments: lightAttachments,
        model_used: message.modelUsed ?? null,
        degraded: Boolean(message.degraded),
        created_at: message.createdAt,
      }, { onConflict: 'id' });
      if (fallbackError) {
        return {
          ok: false,
          error: fallbackError.message || error.message || 'Gagal menyinkronkan pesan ke server.',
        };
      }
    }
    return { ok: true, error: null };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal menyinkronkan pesan ke server.',
    };
  }
}

export async function fetchWorkspaceFromDb(
  orgId: string,
  userId: string,
): Promise<{
  sessions: PersistentChatSession[];
  messagesBySession: Record<string, PersistentChatMessage[]>;
} | null> {
  if (!orgId || orgId === 'demo' || !userId) return null;
  try {
    const { data: sessRows, error: sessErr } = await supabase
      .from('planner_agent_chat_sessions')
      .select('*')
      .eq('org_id', orgId)
      .eq('user_id', userId)
      .order('last_message_at', { ascending: false })
      .limit(80);
    if (sessErr || !Array.isArray(sessRows)) return null;

    const sessions: PersistentChatSession[] = sessRows.map((r) => {
      const row = r as Record<string, unknown>;
      return {
        id: String(row.id || ''),
        orgId: String(row.org_id || orgId),
        userId: String(row.user_id || userId),
        title: String(row.title || 'Chat baru'),
        autoTitle: row.auto_title === undefined ? true : Boolean(row.auto_title),
        pinned: Boolean(row.pinned),
        archived: Boolean(row.archived),
        archivedAt: row.archived_at ? String(row.archived_at) : null,
        deletedAt: row.deleted_at ? String(row.deleted_at) : null,
        initialContext:
          row.initial_context && typeof row.initial_context === 'object'
            ? (row.initial_context as PersistentChatSession['initialContext'])
            : row.scope_label
              ? {
                  routeKey: String(row.scope_type || 'global'),
                  label: String(row.scope_label),
                  domain: String(row.scope_type || 'umum'),
                }
              : null,
        rollingSummary: String(row.rolling_summary || ''),
        lastMessageAt: String(row.last_message_at || row.created_at || new Date().toISOString()),
        createdAt: String(row.created_at || new Date().toISOString()),
        updatedAt: String(row.updated_at || new Date().toISOString()),
      };
    });

    const sessionIds = sessions.map((s) => s.id).filter(Boolean);
    const messagesBySession: Record<string, PersistentChatMessage[]> = {};
    if (sessionIds.length > 0) {
      const { data: msgRows } = await supabase
        .from('planner_agent_chat_messages')
        .select('*')
        .eq('org_id', orgId)
        .eq('user_id', userId)
        .in('session_id', sessionIds.slice(0, 40))
        .order('created_at', { ascending: true })
        .limit(400);

      if (Array.isArray(msgRows)) {
        for (const rawRow of msgRows) {
          const row = rawRow as Record<string, unknown>;
          const sid = String(row.session_id || '');
          if (!sid) continue;
          const blocks = Array.isArray(row.blocks)
            ? (row.blocks as ChatRichBlock[])
            : [{ v: 1 as const, type: 'teks' as const, content: String(row.content || '') }];
          const refs = Array.isArray(row.refs) ? (row.refs as ChatEntityRef[]) : [];
          const msg: PersistentChatMessage = {
            id: String(row.id || ''),
            sessionId: sid,
            orgId: String(row.org_id || orgId),
            userId: String(row.user_id || userId),
            role: row.role === 'user' || row.role === 'system' ? row.role : 'assistant',
            agentName: row.agent_id ? String(row.agent_id) : undefined,
            content: String(row.content || ''),
            blocks,
            refs,
            attachments: Array.isArray(row.attachments) ? (row.attachments as PersistentChatMessage['attachments']) : [],
            modelUsed: row.model_used ? String(row.model_used) : null,
            degraded: Boolean(row.degraded),
            status: (row.status as ChatMessageStatus) || 'done',
            errorMessage: row.error_message ? String(row.error_message) : null,
            feedback: row.feedback === 'up' || row.feedback === 'down' ? row.feedback : null,
            createdAt: String(row.created_at || new Date().toISOString()),
          };
          messagesBySession[sid] = [...(messagesBySession[sid] ?? []), msg];
        }
      }
    }
    return { sessions, messagesBySession };
  } catch {
    return null;
  }
}
