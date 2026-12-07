import { supabase } from '../lib/supabase';
import type { ChatMessageItem } from './kantorAiService';

export type ChatScopeType = 'global' | 'proyek' | 'domain' | 'rencana' | 'langkah' | 'temuan';

export type ChatSessionItem = {
  id: string;
  orgId: string;
  userId: string;
  title: string;
  scopeType: ChatScopeType;
  scopeId: string | null;
  scopeLabel: string | null;
  pinned: boolean;
  archived: boolean;
  rollingSummary: string;
  parentSessionId: string | null;
  forkedFromMessageId: string | null;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
};

export function buildAutoSessionTitle(firstText: string, scopeLabel?: string | null): string {
  const clean = String(firstText ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) {
    return scopeLabel ? `Diskusi ${scopeLabel}` : 'Percakapan Kantor AI';
  }
  const clipped = clean.length > 48 ? `${clean.slice(0, 45).trim()}...` : clean;
  return scopeLabel && !clipped.toLowerCase().includes(scopeLabel.toLowerCase())
    ? `${clipped} (${scopeLabel.slice(0, 18)})`
    : clipped;
}

export function buildRollingSummary(messages: readonly ChatMessageItem[], priorSummary = ''): string {
  const highlights = messages
    .slice(-12)
    .map((m) => `${m.role === 'user' ? 'Pemilik' : 'AI'}: ${m.content.replace(/\s+/g, ' ').trim().slice(0, 95)}`)
    .filter(Boolean);
  const combined = [priorSummary.trim(), ...highlights].filter(Boolean).join(' | ');
  return combined.length > 680 ? combined.slice(combined.length - 680) : combined;
}

export function filterAndSortSessions(
  sessions: readonly ChatSessionItem[],
  query: string,
  includeArchived = false,
): ChatSessionItem[] {
  const q = query.trim().toLowerCase();
  return sessions
    .filter((s) => (includeArchived ? true : !s.archived))
    .filter((s) => {
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        (s.scopeLabel ?? '').toLowerCase().includes(q) ||
        s.rollingSummary.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return Date.parse(b.lastMessageAt || b.updatedAt || '') - Date.parse(a.lastMessageAt || a.updatedAt || '');
    });
}

function mapSessionRow(r: Record<string, unknown>): ChatSessionItem {
  return {
    id: String(r.id || ''),
    orgId: String(r.org_id || ''),
    userId: String(r.user_id || ''),
    title: String(r.title || 'Percakapan Kantor AI'),
    scopeType: (r.scope_type as ChatScopeType) || 'global',
    scopeId: r.scope_id ? String(r.scope_id) : null,
    scopeLabel: r.scope_label ? String(r.scope_label) : null,
    pinned: Boolean(r.pinned),
    archived: Boolean(r.archived),
    rollingSummary: String(r.rolling_summary || ''),
    parentSessionId: r.parent_session_id ? String(r.parent_session_id) : null,
    forkedFromMessageId: r.forked_from_message_id ? String(r.forked_from_message_id) : null,
    lastMessageAt: String(r.last_message_at || r.created_at || ''),
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || ''),
  };
}

export async function loadChatSessions(
  orgId: string,
  includeArchived = true,
): Promise<ChatSessionItem[]> {
  if (!orgId || orgId === 'demo') {
    const now = new Date().toISOString();
    return [
      {
        id: 'demo-session-1',
        orgId: 'demo',
        userId: 'demo-owner',
        title: 'Evaluasi Data Proyek & Kas',
        scopeType: 'global',
        scopeId: null,
        scopeLabel: null,
        pinned: true,
        archived: false,
        rollingSummary: 'Sesi awal peninjauan Skor Kerapian Bisnis & rencana perbaikan demo.',
        parentSessionId: null,
        forkedFromMessageId: null,
        lastMessageAt: now,
        createdAt: now,
        updatedAt: now,
      },
    ];
  }

  let query = supabase
    .from('planner_agent_chat_sessions')
    .select('*')
    .eq('org_id', orgId)
    .order('pinned', { ascending: false })
    .order('last_message_at', { ascending: false })
    .limit(60);

  if (!includeArchived) {
    query = query.eq('archived', false);
  }

  const { data, error } = await query;
  if (error || !Array.isArray(data)) return [];
  return data.map((row) => mapSessionRow(row as Record<string, unknown>));
}

export async function createChatSession(params: {
  orgId: string;
  userId: string;
  title?: string;
  scopeType?: ChatScopeType;
  scopeId?: string | null;
  scopeLabel?: string | null;
  rollingSummary?: string;
  parentSessionId?: string | null;
  forkedFromMessageId?: string | null;
}): Promise<ChatSessionItem | null> {
  const now = new Date().toISOString();
  const title = params.title?.trim() || buildAutoSessionTitle('', params.scopeLabel);
  if (!params.orgId || params.orgId === 'demo') {
    return {
      id: `demo-session-${Date.now()}`,
      orgId: 'demo',
      userId: params.userId || 'demo-owner',
      title,
      scopeType: params.scopeType ?? 'global',
      scopeId: params.scopeId ?? null,
      scopeLabel: params.scopeLabel ?? null,
      pinned: false,
      archived: false,
      rollingSummary: params.rollingSummary ?? '',
      parentSessionId: params.parentSessionId ?? null,
      forkedFromMessageId: params.forkedFromMessageId ?? null,
      lastMessageAt: now,
      createdAt: now,
      updatedAt: now,
    };
  }

  const { data, error } = await supabase
    .from('planner_agent_chat_sessions')
    .insert({
      org_id: params.orgId,
      user_id: params.userId,
      title,
      scope_type: params.scopeType ?? 'global',
      scope_id: params.scopeId ?? null,
      scope_label: params.scopeLabel ?? null,
      rolling_summary: params.rollingSummary ?? '',
      parent_session_id: params.parentSessionId ?? null,
      forked_from_message_id: params.forkedFromMessageId ?? null,
      last_message_at: now,
    })
    .select('*')
    .single();

  if (error || !data) return null;
  return mapSessionRow(data as Record<string, unknown>);
}

export async function updateChatSessionMeta(
  sessionId: string,
  patch: Partial<{ title: string; pinned: boolean; archived: boolean; rollingSummary: string; scopeType: ChatScopeType; scopeId: string | null; scopeLabel: string | null }>,
): Promise<boolean> {
  if (!sessionId || sessionId.startsWith('demo-')) return true;
  const { error } = await supabase
    .from('planner_agent_chat_sessions')
    .update({
      ...(patch.title !== undefined ? { title: patch.title.trim().slice(0, 96) } : {}),
      ...(patch.pinned !== undefined ? { pinned: patch.pinned } : {}),
      ...(patch.archived !== undefined ? { archived: patch.archived } : {}),
      ...(patch.rollingSummary !== undefined ? { rolling_summary: patch.rollingSummary } : {}),
      ...(patch.scopeType !== undefined ? { scope_type: patch.scopeType } : {}),
      ...(patch.scopeId !== undefined ? { scope_id: patch.scopeId } : {}),
      ...(patch.scopeLabel !== undefined ? { scope_label: patch.scopeLabel } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq('id', sessionId);
  return !error;
}
