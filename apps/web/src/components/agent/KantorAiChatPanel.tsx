import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  AtSign,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
  GitBranch,
  Hash,
  ImagePlus,
  KeyRound,
  Layers,
  PanelLeft,
  Pin,
  Play,
  PlugZap,
  Plus,
  Quote,
  RotateCcw,
  Search,
  Send,
  Slash,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { getCommandQuickList } from '../CommandModal';
import { resolveChatStarterContext } from '../../lib/dashboard/chatClarificationBank';
import type {
  AgentInboxItem,
  AgentInterAgentMessageRow,
  AgentTaskRow,
  ReversibleUndoItem,
} from '../../services/agentOfficeService';
import {
  filterAndSortSessions,
  type ChatScopeType,
  type ChatSessionItem,
} from '../../services/agentChatSessionService';
import type {
  AgentFindingRecord,
  AgentPlanRecord,
} from '../../services/agentPlanService';
import type {
  ChatAttachment,
  ChatMessageItem,
  OpenRouterConnectionTestResult,
} from '../../services/kantorAiService';
import { syncLocalFallbackChatMessageToDb } from '../../services/chatWorkspaceService';
import type { Project } from '../../store/appStore';
import {
  OFFICIAL_AGENTS,
  getOfficialAgent,
  type OfficialCoreAgentId,
} from '@agent-core/officialAgents';
import {
  UNIFIED_STATUS_META,
  humanizeSopOrToolTitle,
  normalizeUnifiedStatus,
  sanitizeOwnerText,
} from '../../lib/agent/workItemLabels';

function renderInlineMarkdown(text: string, isUser = false): ReactNode[] {
  if (!text) return [text];
  const tokenRe = /(\*\*[^*\n]+?\*\*|`[^`\n]+?`|\*[^\s*\n](?:[^*\n]*?[^\s*\n])?\*)/g;
  const nodes: ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIdx) nodes.push(text.slice(lastIdx, match.index));
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(<strong key={`b-${key++}`} className="font-bold">{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`c-${key++}`}
          className={`px-1 py-0.5 rounded font-mono text-[11px] ${
            isUser ? 'bg-emerald-800 text-emerald-100' : 'bg-slate-100 text-slate-800'
          }`}
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(<em key={`i-${key++}`} className="italic">{token.slice(1, -1)}</em>);
    } else {
      nodes.push(token);
    }
    lastIdx = tokenRe.lastIndex;
  }
  if (lastIdx < text.length) nodes.push(text.slice(lastIdx));
  return nodes;
}

export function renderChatMarkdown(content: string, isUser = false): ReactNode {
  const lines = String(content || '').split('\n');
  return (
    <div className="space-y-1">
      {lines.map((line, i) => {
        const trimmed = line.trimStart();
        if (trimmed.startsWith('- ') || trimmed.startsWith('• ')) {
          return (
            <div key={i} className="flex items-start gap-1.5 pl-1">
              <span className="mt-0.5 select-none">•</span>
              <span>{renderInlineMarkdown(trimmed.slice(2), isUser)}</span>
            </div>
          );
        }
        return (
          <div key={i} className={line === '' ? 'h-1.5' : undefined}>
            {line ? renderInlineMarkdown(line, isUser) : null}
          </div>
        );
      })}
    </div>
  );
}

const AGENT_BADGE: Record<string, { label: string; cls: string }> = {
  manager: { label: 'Asisten Utama', cls: 'bg-emerald-900 text-white' },
  project: { label: 'Bagian Proyek', cls: 'bg-sky-800 text-white' },
  finance: { label: 'Bagian Keuangan', cls: 'bg-amber-800 text-white' },
  hr: { label: 'Bagian Tim & Gaji', cls: 'bg-indigo-800 text-white' },
  purchasing: { label: 'Bagian Belanja Bahan', cls: 'bg-teal-800 text-white' },
  cs: { label: 'Bagian Pelanggan', cls: 'bg-slate-800 text-white' },
};

function agentBadgeFor(agentId: string) {
  return AGENT_BADGE[agentId] ?? { label: agentId, cls: 'bg-slate-800 text-white' };
}

export interface KantorAiChatPanelProps {
  messages: ChatMessageItem[];
  agentTasks?: AgentTaskRow[];
  agentMessages?: AgentInterAgentMessageRow[];
  ownerQueue: AgentInboxItem[];
  reversibleUndoList: ReversibleUndoItem[];
  isWorker: boolean;
  demoActive: boolean;
  openRouterConfigured: boolean;
  sending: boolean;
  testingConnection?: boolean;
  connectionTestResult?: OpenRouterConnectionTestResult | null;
  busyInboxId: string | null;
  busyUndoId: string | null;
  canUndo: boolean;
  onSendMessage: (payload: {
    text: string;
    mode: 'dry_run' | 'execute';
    attachments: ChatAttachment[];
    scopeType?: ChatScopeType;
    scopeId?: string | null;
    scopeLabel?: string | null;
  }) => Promise<void> | void;
  onDecideInbox: (item: AgentInboxItem, decision: 'approved' | 'rejected') => Promise<void> | void;
  onUndoAction: (actionId: string) => Promise<void> | void;
  onOpenSettingsTab: () => void;
  onOpenLegacyModal: () => void;
  onTestConnection?: () => Promise<unknown> | void;
  initialDraft?: string;
  // Multi-Sesi & Orkestrasi (D7)
  sessions?: ChatSessionItem[];
  activeSessionId?: string | null;
  onSelectSession?: (sessionId: string) => void;
  onCreateSession?: (opts?: {
    withRollingSummary?: boolean;
    forkFromMessage?: ChatMessageItem;
    scopeType?: ChatScopeType;
    scopeId?: string | null;
    scopeLabel?: string | null;
  }) => void;
  onRenameSession?: (sessionId: string, title: string) => void;
  onPinSession?: (session: ChatSessionItem) => void;
  onArchiveSession?: (session: ChatSessionItem, archived?: boolean) => void;
  quotedDraft?: { text: string; scopeLabel?: string; scopeId?: string } | null;
  onClearQuotedDraft?: () => void;
  activePlan?: AgentPlanRecord | null;
  onOpenPlanPage?: (planId: string) => void;
  onRunActivePlan?: (planId: string) => void;
  onReviseActivePlan?: (planId: string, instruction: string) => void;
  projects?: Project[];
  findings?: AgentFindingRecord[];
  hideSideWidgets?: boolean;
  screenContextLabel?: string;
  onCreateOwnerCommand?: (agentId: OfficialCoreAgentId, instruction: string) => Promise<void> | void;
  onSyncLocalFallback?: (message: ChatMessageItem) => Promise<{ ok: boolean; error?: string | null }>;
}

export default function KantorAiChatPanel({
  messages,
  agentTasks = [],
  agentMessages = [],
  ownerQueue,
  reversibleUndoList,
  isWorker,
  demoActive,
  openRouterConfigured,
  sending,
  testingConnection = false,
  connectionTestResult = null,
  busyInboxId,
  busyUndoId,
  canUndo,
  onSendMessage,
  onDecideInbox,
  onUndoAction,
  onOpenSettingsTab,
  onOpenLegacyModal,
  onTestConnection,
  initialDraft,
  sessions = [],
  activeSessionId = null,
  onSelectSession,
  onCreateSession,
  onRenameSession,
  onPinSession,
  onArchiveSession,
  quotedDraft = null,
  onClearQuotedDraft,
  activePlan = null,
  onOpenPlanPage,
  onRunActivePlan,
  onReviseActivePlan,
  projects = [],
  findings = [],
  hideSideWidgets = false,
  screenContextLabel,
  onCreateOwnerCommand,
  onSyncLocalFallback,
}: KantorAiChatPanelProps) {
  const [innerTab, setInnerTab] = useState<'chat' | 'quick'>('chat');
  const [draftText, setDraftText] = useState(initialDraft ?? '');
  const [selectedCommandAgent, setSelectedCommandAgent] = useState<OfficialCoreAgentId>('manager');
  const [pendingOwnerCommand, setPendingOwnerCommand] = useState<{
    agentId: OfficialCoreAgentId;
    instruction: string;
  } | null>(null);
  const [creatingCommand, setCreatingCommand] = useState(false);
  const [mode, setMode] = useState<'execute' | 'dry_run'>('dry_run');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [expandedTraceIds, setExpandedTraceIds] = useState<Record<string, boolean>>({});
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    !hideSideWidgets && (typeof window !== 'undefined' ? window.innerWidth >= 1024 : true),
  );
  const [sessionSearch, setSessionSearch] = useState('');
  const [showArchivedSessions, setShowArchivedSessions] = useState(false);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [scopeOverride, setScopeOverride] = useState<{
    scopeType: ChatScopeType;
    scopeId: string | null;
    scopeLabel: string | null;
  } | null>(null);
  const [reviseInputOpen, setReviseInputOpen] = useState(false);
  const [reviseDraft, setReviseDraft] = useState('');
  const [syncingFallbackId, setSyncingFallbackId] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<{ messageId: string; text: string } | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const lastMessageId = messages[messages.length - 1]?.id ?? '';

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? sessions[0] ?? null,
    [activeSessionId, sessions],
  );
  const starterContext = useMemo(
    () =>
      resolveChatStarterContext({
        quotedText: quotedDraft?.text ?? null,
        scopeLabel: scopeOverride?.scopeLabel ?? quotedDraft?.scopeLabel ?? activeSession?.scopeLabel ?? null,
        scopeId: scopeOverride?.scopeId ?? quotedDraft?.scopeId ?? activeSession?.scopeId ?? null,
        activePlan,
        findings,
      }),
    [activePlan, activeSession?.scopeId, activeSession?.scopeLabel, findings, quotedDraft, scopeOverride],
  );
  const visibleSessions = useMemo(
    () => filterAndSortSessions(sessions, sessionSearch, showArchivedSessions),
    [sessionSearch, sessions, showArchivedSessions],
  );

  // Chip autocomplete ketika user mengetik @, #, atau /
  const activeTriggerMatch = draftText.match(/(?:^|\s)([@#/][^\s]*)$/);
  const triggerPrefix = activeTriggerMatch?.[1]?.[0] ?? null;
  const triggerQuery = (activeTriggerMatch?.[1]?.slice(1) ?? '').toLowerCase();

  useEffect(() => {
    if (typeof initialDraft === 'string' && initialDraft.trim().length > 0) {
      setInnerTab('chat');
      setDraftText(initialDraft);
    }
  }, [initialDraft]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length, lastMessageId, sending]);

  function handleComposerKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!sending && draftText.trim()) {
        void submitDraft();
      }
    }
  }

  const quickCommands = getCommandQuickList(isWorker);

  function toggleTrace(id: string) {
    setExpandedTraceIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    setAttachmentError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setAttachmentError('Ukuran foto maksimal 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAttachments((prev) => [
          ...prev.slice(0, 3),
          { name: file.name, url: reader.result as string, mimeType: file.type },
        ]);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  async function submitDraft() {
    const clean = draftText.trim();
    if (!clean || sending) return;
    const textWithQuote = quotedDraft?.text
      ? `[Konteks Kutipan: ${quotedDraft.text}]\n${clean}`
      : clean;
    setDraftText('');
    onClearQuotedDraft?.();
    const currentAttachments = [...attachments];
    setAttachments([]);
    await onSendMessage({
      text: textWithQuote,
      mode,
      attachments: currentAttachments,
      scopeType: scopeOverride?.scopeType ?? activeSession?.scopeType,
      scopeId: scopeOverride?.scopeId ?? activeSession?.scopeId,
      scopeLabel: scopeOverride?.scopeLabel ?? activeSession?.scopeLabel,
    });
  }

  function applyChipCompletion(token: string, newScope?: { scopeType: ChatScopeType; scopeId: string; scopeLabel: string }) {
    setDraftText((prev) => prev.replace(/([@#/][^\s]*)$/, `${token} `));
    if (newScope) {
      setScopeOverride(newScope);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    await submitDraft();
  }

  async function handleSyncLocalFallback(msg: ChatMessageItem) {
    if (syncingFallbackId) return;
    setSyncingFallbackId(msg.id);
    setSyncError(null);
    try {
      const sessionId = msg.sessionId ?? activeSession?.id ?? null;
      const session = sessions.find((item) => item.id === sessionId) ?? activeSession;
      let result: { ok: boolean; error?: string | null };
      if (onSyncLocalFallback) {
        result = await onSyncLocalFallback(msg);
      } else if (!session || !session.orgId || session.orgId === 'demo' || !session.userId) {
        result = {
          ok: false,
          error: 'Sinkronisasi hanya tersedia untuk sesi organisasi produksi.',
        };
      } else if (!sessionId) {
        result = { ok: false, error: 'Sesi chat tidak ditemukan untuk pesan ini.' };
      } else {
        result = await syncLocalFallbackChatMessageToDb({
          orgId: session.orgId,
          userId: session.userId,
          sessionId,
          message: msg,
        });
      }
      if (!result.ok) {
        setSyncError({
          messageId: msg.id,
          text: result.error || 'Gagal menyinkronkan pesan ke server.',
        });
      }
    } catch (err) {
      setSyncError({
        messageId: msg.id,
        text: err instanceof Error ? err.message : 'Gagal menyinkronkan pesan ke server.',
      });
    } finally {
      setSyncingFallbackId(null);
    }
  }

  function handleQuickSelect(template: string) {
    setInnerTab('chat');
    setDraftText(template);
  }

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-4" data-testid="kantor-ai-chat-panel">
      {/* Kolom Kiri (hanya tampil bila sudah ada sesi percakapan tersimpan / arsip): Sidebar Sesi Chat */}
      {(visibleSessions.length > 0 || showArchivedSessions) && sidebarOpen && (
        <aside className="lg:col-span-3 self-start rounded-2xl border border-[#E5EAE8] bg-white shadow-sm p-3 flex flex-col gap-2.5 max-h-[680px]">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-xs font-black text-[#0F172A]">Sesi Percakapan ({visibleSessions.length})</span>
            {onCreateSession && (
              <button
                type="button"
                onClick={() => onCreateSession()}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 px-2.5 py-1 text-[11px] font-bold text-white"
              >
                <Plus className="w-3 h-3" /> Baru
              </button>
            )}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={sessionSearch}
              onChange={(e) => setSessionSearch(e.target.value)}
              placeholder="Cari riwayat sesi..."
              className="w-full rounded-lg border border-slate-200 bg-[#F8FAF9] pl-8 pr-2.5 py-1 text-xs text-[#0F172A] outline-none"
            />
          </div>

          {onCreateSession && messages.length > 0 && (
            <button
              type="button"
              onClick={() => onCreateSession({ withRollingSummary: true })}
              className="w-full text-left rounded-lg border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 px-2.5 py-1.5 text-[11px] font-bold text-emerald-900"
            >
              + Sesi baru dengan ringkasan sesi ini
            </button>
          )}

          <div className="flex-1 overflow-y-auto space-y-1.5 pr-0.5">
            {visibleSessions.map((sess) => {
              const isAct = activeSession?.id === sess.id;
              const isEditingTitle = editingSessionId === sess.id;
              return (
                <div
                  key={sess.id}
                  className={`rounded-xl border p-2 text-xs transition ${
                    isAct ? 'border-emerald-500 bg-emerald-50/60' : 'border-slate-200 bg-[#F8FAF9] hover:border-slate-300'
                  }`}
                >
                  {isEditingTitle ? (
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        className="flex-1 rounded border border-slate-300 px-1.5 py-0.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          onRenameSession?.(sess.id, renameDraft);
                          setEditingSessionId(null);
                        }}
                        className="px-1.5 py-0.5 rounded bg-emerald-700 text-white text-[10px] font-bold"
                      >
                        OK
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => onSelectSession?.(sess.id)}
                        className="text-left flex-1 min-w-0"
                      >
                        <div className="font-bold text-[#0F172A] truncate">
                          {sess.pinned ? '📌 ' : ''}
                          {sess.title}
                        </div>
                        <div className="text-[10px] text-[#5B6B7A] truncate">
                          {sess.scopeLabel || 'Global'} {sess.archived ? '· Diarsipkan' : ''}
                        </div>
                      </button>
                      <div className="flex items-center gap-0.5 shrink-0">
                        {onPinSession && (
                          <button
                            type="button"
                            onClick={() => onPinSession(sess)}
                            title={sess.pinned ? 'Lepas sematan' : 'Sematkan'}
                            className="p-1 text-slate-500 hover:text-emerald-700"
                          >
                            <Pin className="w-3 h-3" />
                          </button>
                        )}
                        {onRenameSession && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSessionId(sess.id);
                              setRenameDraft(sess.title);
                            }}
                            title="Ubah judul sesi"
                            className="p-1 text-slate-500 hover:text-slate-900"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                        )}
                        {onArchiveSession && (
                          <button
                            type="button"
                            onClick={() => onArchiveSession(sess, !sess.archived)}
                            title={sess.archived ? 'Keluarkan dari arsip' : 'Arsipkan (riwayat tetap aman)'}
                            className="p-1 text-slate-500 hover:text-amber-700"
                          >
                            <Archive className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowArchivedSessions((v) => !v)}
            className="text-[11px] font-semibold text-[#475569] hover:text-[#0F172A] text-left"
          >
            {showArchivedSessions ? 'Sembunyikan sesi arsip' : 'Tampilkan sesi diarsipkan'}
          </button>
        </aside>
      )}

      {/* Kolom Tengah: Percakapan Utama Manusia <-> GM */}
      <div
        className={`${
          hideSideWidgets
            ? (visibleSessions.length > 0 || showArchivedSessions) && sidebarOpen
              ? 'lg:col-span-9'
              : 'lg:col-span-12'
            : (visibleSessions.length > 0 || showArchivedSessions) && sidebarOpen
              ? 'lg:col-span-6'
              : 'lg:col-span-8'
        } rounded-2xl border border-[#E5EAE8] bg-white shadow-sm flex flex-col overflow-hidden`}
      >
        <div className="px-4 py-3 border-b border-[#E5EAE8] bg-[#F8FAF9] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {(visibleSessions.length > 0 || showArchivedSessions) && (
              <button
                type="button"
                onClick={() => setSidebarOpen((v) => !v)}
                aria-label="Tampilkan/sembunyikan daftar sesi chat"
                className="w-8 h-8 rounded-xl border border-slate-200 bg-white flex items-center justify-center text-slate-700"
              >
                <PanelLeft className="w-4 h-4" />
              </button>
            )}
            <div className="w-8 h-8 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-black text-[#0F172A]">Asisten AI Usaha</h2>
              <p className="text-[11px] text-[#5B6B7A]">
                Tanya apa saja soal proyek, uang masuk/keluar, belanja bahan, dan pekerja.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onTestConnection && (
              <button
                type="button"
                disabled={demoActive || testingConnection}
                onClick={() => void onTestConnection()}
                className="px-2.5 py-1.5 rounded-xl border border-[#E5EAE8] bg-white hover:bg-emerald-50 hover:border-emerald-300 text-xs font-bold text-[#0F172A] inline-flex items-center gap-1.5 transition-colors disabled:opacity-45"
              >
                <PlugZap className={`w-3.5 h-3.5 text-emerald-700 ${testingConnection ? 'animate-pulse' : ''}`} />
                {testingConnection ? 'Menguji...' : 'Tes Koneksi'}
              </button>
            )}
            <div className="flex items-center gap-1.5 bg-white border border-[#E5EAE8] rounded-xl p-1">
              <button
                type="button"
                onClick={() => setInnerTab('chat')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                  innerTab === 'chat'
                    ? 'bg-emerald-700 text-white'
                    : 'text-[#5B6B7A] hover:text-[#0F172A]'
                }`}
              >
                Chat Manager
              </button>
              <button
                type="button"
                onClick={() => setInnerTab('quick')}
                className={`px-3 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition-colors ${
                  innerTab === 'quick'
                    ? 'bg-emerald-700 text-white'
                    : 'text-[#5B6B7A] hover:text-[#0F172A]'
                }`}
              >
                <Wand2 className="w-3 h-3" />
                Perintah Cepat
              </button>
            </div>
          </div>
        </div>

        {connectionTestResult && (
          <div
            className={`mx-4 mt-3 rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
              connectionTestResult.ok
                ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                : connectionTestResult.keyValid
                  ? 'border-amber-200 bg-amber-50 text-amber-950'
                  : 'border-rose-200 bg-rose-50 text-rose-950'
            }`}
          >
            <div className="space-y-0.5 min-w-0">
              <div className="font-bold flex flex-wrap items-center gap-2">
                <span>
                  {connectionTestResult.ok
                    ? `Koneksi OpenRouter OK (${connectionTestResult.model})`
                    : connectionTestResult.keyValid
                      ? `Kunci valid, model ${connectionTestResult.model} belum merespons`
                      : 'Koneksi OpenRouter gagal'}
                </span>
                <span className="font-mono text-[10px] opacity-80">
                  {connectionTestResult.latencyMs} ms
                  {connectionTestResult.hint ? ` · hint ${connectionTestResult.hint}` : ''}
                </span>
              </div>
              {connectionTestResult.ok && connectionTestResult.replyPreview ? (
                <div className="text-[11px] opacity-90">
                  Balasan uji: <code className="font-mono">{connectionTestResult.replyPreview}</code>
                </div>
              ) : connectionTestResult.error ? (
                <div className="text-[11px] opacity-95">{connectionTestResult.error}</div>
              ) : null}
            </div>
            {!connectionTestResult.ok && (
              <button
                type="button"
                onClick={onOpenSettingsTab}
                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-950 text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
              >
                <KeyRound className="w-3 h-3" />
                Atur Kunci
              </button>
            )}
          </div>
        )}

        {!openRouterConfigured && (
          <div className="mx-4 mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                Asisten AI pintar belum diaktifkan oleh admin. Penghitungan data tetap berjalan, tetapi tanya-jawab AI perlu diaktifkan di Pengaturan.
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenSettingsTab}
              className="px-2.5 py-1 rounded-lg bg-amber-900 hover:bg-amber-950 text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
            >
              <KeyRound className="w-3 h-3" />
              Aktifkan di Pengaturan
            </button>
          </div>
        )}

        {/* Kartu Rencana Tersinkron di Dalam Chat (D7) */}
        {activePlan && (
          <div className="mx-4 mt-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-[#0F172A] inline-flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-emerald-700" />
                {activePlan.title} (v{activePlan.version} · {activePlan.status.replace(/_/g, ' ')})
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {onOpenPlanPage && (
                  <button
                    type="button"
                    onClick={() => onOpenPlanPage(activePlan.id)}
                    className="px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-900 font-bold text-[11px]"
                  >
                    Buka Rencana
                  </button>
                )}
                {onRunActivePlan && activePlan.status === 'menunggu_persetujuan' && (
                  <button
                    type="button"
                    onClick={() => onRunActivePlan(activePlan.id)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white font-bold text-[11px] inline-flex items-center gap-1"
                  >
                    <Play className="w-3 h-3" /> Jalankan
                  </button>
                )}
                {onReviseActivePlan && (
                  <button
                    type="button"
                    onClick={() => setReviseInputOpen((v) => !v)}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-[#0F172A] font-bold text-[11px]"
                  >
                    Revisi
                  </button>
                )}
              </div>
            </div>
            {reviseInputOpen && onReviseActivePlan && (
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={reviseDraft}
                  onChange={(e) => setReviseDraft(e.target.value)}
                  placeholder="Instruksi revisi ke General Manager..."
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                />
                <button
                  type="button"
                  disabled={!reviseDraft.trim()}
                  onClick={() => {
                    onReviseActivePlan(activePlan.id, reviseDraft.trim());
                    setReviseDraft('');
                    setReviseInputOpen(false);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-bold text-[11px]"
                >
                  Buat v{activePlan.version + 1}
                </button>
              </div>
            )}
          </div>
        )}

        {innerTab === 'quick' ? (
          <div className="p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#0F172A]">Contoh Pertanyaan &amp; Perintah Cepat</h3>
                <p className="text-xs text-[#5B6B7A]">
                  Pilih contoh di bawah untuk langsung dikirim ke Asisten AI, atau buka formulir perintah singkat.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenLegacyModal}
                className="px-3 py-1.5 rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] hover:bg-slate-100 text-xs font-bold text-[#0F172A]"
              >
                Buka Formulir Perintah Singkat
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {quickCommands.map((cmd) => (
                <button
                  key={cmd.intent}
                  type="button"
                  onClick={() => handleQuickSelect(cmd.template)}
                  className="text-left rounded-xl border border-[#E5EAE8] hover:border-emerald-400 bg-[#F8FAF9] hover:bg-emerald-50/40 p-3 transition flex items-start gap-3"
                >
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${cmd.color}`}>
                    <cmd.icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#0F172A]">{cmd.label}</div>
                    <div className="text-[11px] font-mono text-[#5B6B7A] truncate mt-0.5">{cmd.template}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {/* Alur Pesan Chat — Chat terbaru selalu menempel di bagian bawah */}
            <div
              ref={scrollContainerRef}
              className="flex-1 min-h-[400px] max-h-[560px] overflow-y-auto bg-[#F4F7F5]/60 flex flex-col"
            >
              {messages.length === 0 && !sending ? (
                <div className="my-auto p-4">
                  <div className="rounded-xl border border-emerald-200 bg-white p-5 text-center space-y-3 shadow-xs">
                    <Bot className="w-8 h-8 text-emerald-700 mx-auto" />
                    <div className="space-y-1">
                      <div className="text-sm font-black text-[#0F172A]">
                        {starterContext.greetingTitle}
                      </div>
                      <p className="text-xs text-[#475569] max-w-lg mx-auto leading-relaxed">
                        {starterContext.greetingSubtitle}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      {starterContext.chips.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => setDraftText(prompt)}
                          className="min-h-[44px] px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-950 text-left"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                    {starterContext.nextActions.length > 0 && activePlan && onOpenPlanPage && (
                      <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                        {starterContext.nextActions.map((act) => (
                          <button
                            key={act.label}
                            type="button"
                            onClick={() => {
                              if (act.action === 'open_plan') onOpenPlanPage(activePlan.id);
                              else if (act.prefillText) setDraftText(act.prefillText);
                            }}
                            className="min-h-[44px] px-3 py-1.5 rounded-xl border border-slate-300 bg-[#F8FAF9] hover:bg-slate-100 text-xs font-bold text-[#0F172A]"
                          >
                            {act.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="mt-auto p-4 space-y-3">
                  {messages.map((msg) => {
                    const isUser = msg.role === 'user';
                    const badge = agentBadgeFor(msg.agentId);
                    const traceOpen = Boolean(expandedTraceIds[msg.id]);
                    const totalTokens = msg.promptTokens + msg.completionTokens;
                    const needsKeyFixShortcut =
                      !isUser &&
                      (msg.llmStatus === 'kunci_openrouter_belum_diatur' ||
                        /401|missing authentication|kunci api openrouter|format kunci openrouter/i.test(
                          msg.content,
                        ));
                    return (
                      <div
                        key={msg.id}
                        className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[92%] sm:max-w-[82%] rounded-2xl p-3.5 text-xs space-y-2 border ${
                            isUser
                              ? 'bg-emerald-700 text-white border-emerald-800'
                              : 'bg-white text-[#0F172A] border-[#E5EAE8] shadow-2xs'
                          }`}
                        >
                          {!isUser && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${badge.cls}`}>
                                {badge.label}
                              </span>
                              {msg.degraded && (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                                  Mode ringkas (hitungan otomatis)
                                </span>
                              )}
                              {msg.localFallback && (
                                <span className="inline-flex flex-wrap items-center gap-1">
                                  <span
                                    className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-900"
                                    title="Pesan tersimpan lokal di browser ini karena koneksi ke server sempat terputus"
                                  >
                                    Tersimpan di perangkat
                                  </span>
                                  <button
                                    type="button"
                                    disabled={syncingFallbackId === msg.id}
                                    onClick={() => void handleSyncLocalFallback(msg)}
                                    className="text-[10px] font-bold px-2 py-0.5 rounded border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                                  >
                                    {syncingFallbackId === msg.id ? 'Menyinkronkan...' : 'Sinkronkan'}
                                  </button>
                                  {syncError?.messageId === msg.id && (
                                    <span role="alert" className="text-[10px] font-semibold text-rose-700">
                                      {syncError.text}
                                    </span>
                                  )}
                                </span>
                              )}
                              {msg.llmStatus === 'kunci_openrouter_belum_diatur' && (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                                  Asisten AI belum aktif
                                </span>
                              )}
                            </div>
                          )}

                          <div className="text-xs sm:text-sm leading-relaxed">
                            {renderChatMarkdown(msg.content, isUser)}
                          </div>

                          {msg.attachments.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {msg.attachments.map((att, idx) => (
                                <span
                                  key={`${msg.id}-att-${idx}`}
                                  className={`text-[10px] font-mono px-2 py-0.5 rounded ${
                                    isUser ? 'bg-emerald-800 text-emerald-100' : 'bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  Lampiran: {att.name}
                                </span>
                              ))}
                            </div>
                          )}

                          {!isUser && msg.evidenceRefs.length > 0 && (
                            <div className="flex flex-wrap gap-1 pt-0.5">
                              <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-900">
                                Sumber: {msg.evidenceRefs.length} catatan usaha terkait
                              </span>
                            </div>
                          )}

                          {needsKeyFixShortcut && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              {onTestConnection && (
                                <button
                                  type="button"
                                  disabled={demoActive || testingConnection}
                                  onClick={() => void onTestConnection()}
                                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-bold text-[#0F172A] inline-flex items-center gap-1 disabled:opacity-45"
                                >
                                  <PlugZap className="w-3 h-3 text-emerald-700" />
                                  {testingConnection ? 'Menguji...' : 'Tes Koneksi'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={onOpenSettingsTab}
                                className="px-2.5 py-1 rounded-lg bg-amber-900 hover:bg-amber-950 text-white text-[11px] font-bold inline-flex items-center gap-1"
                              >
                                <KeyRound className="w-3 h-3" />
                                Aktifkan di Pengaturan
                              </button>
                            </div>
                          )}

                          {!isUser && (
                            <div className="pt-1.5 border-t border-slate-100 flex flex-wrap items-center gap-2">
                              {activePlan && onOpenPlanPage && (
                                <button
                                  type="button"
                                  onClick={() => onOpenPlanPage(activePlan.id)}
                                  className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-900"
                                >
                                  <Layers className="w-3 h-3" /> Buka Rencana Perbaikan
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setDraftText('Apa langkah paling aman yang bisa saya lakukan sekarang untuk hal ini?')}
                                className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-[#F8FAF9] hover:bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-[#0F172A]"
                              >
                                Langkah selanjutnya →
                              </button>
                              {onCreateSession && (
                                <button
                                  type="button"
                                  onClick={() => onCreateSession({ forkFromMessage: msg })}
                                  className="inline-flex items-center gap-1 text-[10.5px] font-bold text-slate-600 hover:text-emerald-800 ml-auto"
                                >
                                  <GitBranch className="w-3 h-3" /> Buat cabang diskusi
                                </button>
                              )}
                            </div>
                          )}

                          {!isUser && msg.toolTrace.length > 0 && (
                            <div className="pt-1 border-t border-slate-100">
                              <button
                                type="button"
                                onClick={() => toggleTrace(msg.id)}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#5B6B7A] hover:text-[#0F172A]"
                              >
                                {traceOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                Riwayat Langkah Prosedur ({msg.toolTrace.length})
                              </button>
                              {traceOpen && (
                                <ul className="mt-1.5 space-y-1">
                                  {msg.toolTrace.map((t, i) => (
                                    <li
                                      key={`${msg.id}-tr-${i}`}
                                      className="rounded-lg bg-[#F8FAF9] border border-[#E5EAE8] px-2.5 py-1.5 text-[11px] flex flex-wrap justify-between gap-2"
                                    >
                                      <span>
                                        Langkah #{i + 1}: {(t.tool || 'pemeriksaan').replace(/_/g, ' ')}
                                      </span>
                                      <span className="text-[#475569]">
                                        {t.outcome || 'selesai'}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {sending && (
                    <div className="flex justify-start">
                      <div className="rounded-2xl border border-emerald-200 bg-white px-3.5 py-2.5 text-xs text-emerald-900 shadow-2xs flex items-center gap-2">
                        <Sparkles className="w-3.5 h-3.5 text-emerald-600 animate-pulse" />
                        <span>General Manager &amp; tim agen sedang berkoordinasi...</span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Form Input Chat + Konteks + Pil Cepat + Konfirmasi Perintah Pemilik */}
            <form onSubmit={handleSubmit} className="p-3.5 border-t border-[#E5EAE8] bg-white space-y-2.5">
              {screenContextLabel && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1 text-[11px] text-emerald-950">
                  <span>
                    Konteks layar: <strong>{screenContextLabel}</strong>
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    {OFFICIAL_AGENTS.filter((a) => a.engineActive).map((ag) => (
                      <button
                        key={ag.coreId}
                        type="button"
                        onClick={() => setSelectedCommandAgent(ag.coreId)}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition-colors ${
                          selectedCommandAgent === ag.coreId
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-400'
                        }`}
                      >
                        {ag.shortName}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(quotedDraft || scopeOverride || activeSession?.scopeLabel) && (
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  {(scopeOverride?.scopeLabel || activeSession?.scopeLabel) && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-sky-50 border border-sky-200 px-2 py-0.5 font-bold text-sky-900">
                      Konteks: {scopeOverride?.scopeLabel || activeSession?.scopeLabel}
                      {scopeOverride && (
                        <button type="button" onClick={() => setScopeOverride(null)} aria-label="Hapus konteks">
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  )}
                  {quotedDraft && (
                    <div className="w-full space-y-1.5">
                      <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-semibold text-emerald-900 max-w-full">
                        <Quote className="w-3 h-3 shrink-0" />
                        <span className="truncate">{quotedDraft.text}</span>
                        {onClearQuotedDraft && (
                          <button type="button" onClick={onClearQuotedDraft} aria-label="Hapus kutipan">
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </span>
                      {starterContext.chips.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {starterContext.chips.slice(0, 3).map((chip) => (
                            <button
                              key={chip}
                              type="button"
                              onClick={() => setDraftText(chip)}
                              className="rounded-lg border border-slate-200 bg-[#F8FAF9] hover:border-emerald-400 px-2.5 py-1 text-[11px] font-semibold text-[#0F172A]"
                            >
                              {chip}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {triggerPrefix && (
                <div className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-2 flex flex-wrap gap-1.5 text-[11px]">
                  {triggerPrefix === '@' &&
                    projects
                      .filter((p) => p.name.toLowerCase().includes(triggerQuery))
                      .slice(0, 5)
                      .map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() =>
                            applyChipCompletion(`@${p.name.replace(/\s+/g, '_')}`, {
                              scopeType: 'proyek',
                              scopeId: p.id,
                              scopeLabel: p.name,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-300 px-2 py-1 font-bold text-[#0F172A] hover:border-emerald-500"
                        >
                          <AtSign className="w-3 h-3 text-emerald-700" /> {p.name}
                        </button>
                      ))}
                  {triggerPrefix === '#' &&
                    findings
                      .filter((f) => f.title.toLowerCase().includes(triggerQuery) || f.detector.toLowerCase().includes(triggerQuery))
                      .slice(0, 5)
                      .map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() =>
                            applyChipCompletion(`#${f.detector}`, {
                              scopeType: 'temuan',
                              scopeId: f.id,
                              scopeLabel: f.title.slice(0, 32),
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-300 px-2 py-1 font-bold text-[#0F172A] hover:border-amber-500"
                        >
                          <Hash className="w-3 h-3 text-amber-700" /> {f.title.slice(0, 34)}
                        </button>
                      ))}
                  {triggerPrefix === '/' &&
                    quickCommands
                      .filter((c) => c.label.toLowerCase().includes(triggerQuery))
                      .slice(0, 5)
                      .map((c) => (
                        <button
                          key={c.intent}
                          type="button"
                          onClick={() => applyChipCompletion(c.template)}
                          className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-300 px-2 py-1 font-bold text-[#0F172A] hover:border-sky-500"
                        >
                          <Slash className="w-3 h-3 text-sky-700" /> {c.label}
                        </button>
                      ))}
                </div>
              )}

              {attachmentError && (
                <div className="text-[11px] text-rose-700 font-semibold">{attachmentError}</div>
              )}

              {attachments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {attachments.map((att, idx) => (
                    <div
                      key={`${att.name}-${idx}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[11px]"
                    >
                      <span className="truncate max-w-[140px]">{att.name}</span>
                      <button
                        type="button"
                        onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-slate-500 hover:text-rose-700"
                        aria-label={`Hapus lampiran ${att.name}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {pendingOwnerCommand && onCreateOwnerCommand && (
                <div
                  data-testid="owner-command-confirm-card"
                  className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2 text-xs text-amber-950"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold">
                      Konfirmasi Perintah ke {getOfficialAgent(pendingOwnerCommand.agentId).name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPendingOwnerCommand(null)}
                      aria-label="Tutup konfirmasi perintah"
                      className="text-amber-700 hover:text-amber-950"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-[11.5px] text-slate-900">
                    “{pendingOwnerCommand.instruction}”
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {OFFICIAL_AGENTS.filter((a) => a.engineActive).map((ag) => (
                      <button
                        key={ag.coreId}
                        type="button"
                        onClick={() =>
                          setPendingOwnerCommand((prev) =>
                            prev ? { ...prev, agentId: ag.coreId } : prev,
                          )
                        }
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${
                          pendingOwnerCommand.agentId === ag.coreId
                            ? 'bg-amber-800 text-white border-amber-800'
                            : 'bg-white text-slate-700 border-amber-200'
                        }`}
                      >
                        {ag.shortName}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setDraftText(pendingOwnerCommand.instruction);
                        setPendingOwnerCommand(null);
                      }}
                      className="px-2.5 py-1 rounded-lg border border-amber-300 bg-white text-[11px] font-semibold"
                    >
                      Ubah arahan
                    </button>
                    <button
                      type="button"
                      disabled={creatingCommand}
                      onClick={async () => {
                        setCreatingCommand(true);
                        try {
                          await onCreateOwnerCommand(
                            pendingOwnerCommand.agentId,
                            pendingOwnerCommand.instruction,
                          );
                          setPendingOwnerCommand(null);
                          setDraftText('');
                        } finally {
                          setCreatingCommand(false);
                        }
                      }}
                      className="px-3 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-50"
                    >
                      <Check className="w-3 h-3" />
                      {creatingCommand ? 'Menyimpan...' : 'Konfirmasi & Buat Pekerjaan'}
                    </button>
                  </div>
                </div>
              )}

              {/* 4 pil balasan cepat / perintah agen aktif */}
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  ...getOfficialAgent(selectedCommandAgent).quickPrompts,
                  'Ringkas yang paling mendesak hari ini',
                  'Susun langkah perbaikan yang aman',
                ]
                  .slice(0, 4)
                  .map((pill) => (
                    <button
                      key={pill}
                      type="button"
                      onClick={() => setDraftText(pill)}
                      className="rounded-full border border-[#E5EAE8] bg-[#F8FAF9] hover:border-emerald-400 hover:bg-emerald-50/50 px-2.5 py-1 text-[10.5px] font-semibold text-[#334155]"
                    >
                      {pill}
                    </button>
                  ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Mode asisten AI"
                  value={mode}
                  onChange={(e) => setMode(e.target.value === 'dry_run' ? 'dry_run' : 'execute')}
                  className="h-10 rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] px-2.5 text-xs font-bold text-[#0F172A] outline-none focus:border-emerald-600"
                >
                  <option value="execute">Siapkan Draf Usulan (Tetap Minta Izin)</option>
                  <option value="dry_run">Tanya &amp; Cek Saja (Aman, Tanpa Ubah Data)</option>
                </select>

                <label className="h-10 px-2.5 rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] hover:bg-slate-100 text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1.5 cursor-pointer">
                  <ImagePlus className="w-4 h-4 text-emerald-700" />
                  <span className="hidden sm:inline">Foto</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </label>

                <textarea
                  rows={2}
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  onKeyDown={handleComposerKeyDown}
                  disabled={sending}
                  placeholder={`Ngobrol atau beri perintah ke ${getOfficialAgent(selectedCommandAgent).shortName}: tanya proyek, kas, atau buat draf... (Enter kirim)`}
                  className="flex-1 min-w-[200px] rounded-xl border border-[#E5EAE8] px-3.5 py-2 text-xs sm:text-sm text-[#0F172A] outline-none focus:border-emerald-600 resize-none leading-snug"
                />

                {onCreateOwnerCommand && (
                  <button
                    type="button"
                    disabled={!draftText.trim() || sending}
                    onClick={() =>
                      setPendingOwnerCommand({
                        agentId: selectedCommandAgent,
                        instruction: draftText.trim(),
                      })
                    }
                    className="h-10 px-3 rounded-xl border border-emerald-600 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-bold inline-flex items-center gap-1 disabled:opacity-45 shrink-0"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Jadikan Pekerjaan</span>
                  </button>
                )}

                <button
                  type="submit"
                  disabled={sending || !draftText.trim()}
                  className="h-10 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45 shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  {sending ? 'Memproses...' : 'Kirim'}
                </button>
              </div>

              {hideSideWidgets && reversibleUndoList.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-1.5 text-[11px] text-sky-950">
                  <span className="truncate font-medium">
                    {reversibleUndoList.length} perubahan agen dapat dibatalkan ·{' '}
                    <span className="font-bold">{reversibleUndoList[0].label}</span>
                  </span>
                  <button
                    type="button"
                    disabled={!canUndo || busyUndoId === reversibleUndoList[0].id}
                    onClick={() => void onUndoAction(reversibleUndoList[0].id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-sky-700 hover:bg-sky-800 px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-45 shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" /> Urungkan
                  </button>
                </div>
              )}
            </form>
          </>
        )}
      </div>

      {/* Kolom Kanan: Progres Antar-Agen, Persetujuan Cepat & Undo Inline (disembunyikan saat mode popup agar tidak tumpang tindih dengan Log & Undo Dashboard) */}
      {!hideSideWidgets && (
        <div className={`${sessions.length > 0 && sidebarOpen ? 'lg:col-span-3' : 'lg:col-span-4'} space-y-4`}>
        <div className="rounded-2xl border border-[#E5EAE8] bg-white p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-black text-[#0F172A] inline-flex items-center gap-1.5">
              <Activity className="w-4 h-4 text-emerald-700" />
              Progres &amp; Koordinasi Agen
            </h3>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
              {agentTasks.length} tugas
            </span>
          </div>
          {agentTasks.length === 0 && agentMessages.length === 0 ? (
            <p className="text-xs text-[#5B6B7A] rounded-xl border border-dashed border-[#E5EAE8] p-3">
              Belum ada koordinasi antar-agen atau tugas aktif.
            </p>
          ) : (
            <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1 text-xs">
              {agentMessages.slice(0, 4).map((m) => (
                <div key={m.id} className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-2.5 space-y-0.5">
                  <div className="text-[10px] font-mono font-bold text-indigo-900 uppercase">
                    {m.from_agent} → {m.to_agent}
                  </div>
                  <p className="text-[11px] text-[#0F172A] line-clamp-2">{m.body}</p>
                </div>
              ))}
              {agentTasks.slice(0, 5).map((t) => {
                const itemHint =
                  typeof t.payload?.item_name === 'string' && t.payload.item_name
                    ? t.payload.item_name
                    : undefined;
                const taskTitle =
                  typeof t.payload?.title === 'string' && t.payload.title
                    ? sanitizeOwnerText(t.payload.title)
                    : humanizeSopOrToolTitle(t.sop_id || 'Tugas lapangan', itemHint);
                const statusInfo = UNIFIED_STATUS_META[normalizeUnifiedStatus(t.status, { sourceTable: 'task' })];
                return (
                  <div key={t.id} className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-[#0F172A] truncate">
                        {taskTitle}
                      </div>
                      <div className="text-[11px] text-[#5B6B7A]">
                        {getOfficialAgent(t.assigned_agent).name}
                      </div>
                    </div>
                    <span className="shrink-0 text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700">
                      {statusInfo.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[#E5EAE8] bg-white p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-black text-[#0F172A]">Menunggu Persetujuan Anda</h3>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
              {ownerQueue.length} menunggu
            </span>
          </div>
          {ownerQueue.length === 0 ? (
            <p className="text-xs text-[#5B6B7A] rounded-xl border border-dashed border-[#E5EAE8] p-3">
              Belum ada usulan yang menunggu izin Anda.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1">
              {ownerQueue.map((item) => (
                <div key={item.id} className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 space-y-2 text-xs">
                  <div className="font-bold text-[#0F172A]">{item.title}</div>
                  <p className="text-[11px] text-[#5B6B7A] line-clamp-2">{item.reason}</p>
                  <div className="flex flex-wrap gap-1">
                    {item.evidenceRefs.slice(0, 2).map((ref) => (
                      <span key={ref} className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white border border-slate-200">
                        {ref}
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      disabled={demoActive || busyInboxId === item.id}
                      onClick={() => void onDecideInbox(item, 'approved')}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-45"
                    >
                      <Check className="w-3 h-3" /> Setujui
                    </button>
                    <button
                      type="button"
                      disabled={demoActive || busyInboxId === item.id}
                      onClick={() => void onDecideInbox(item, 'rejected')}
                      className="px-2.5 py-1 rounded-lg border border-rose-300 bg-white hover:bg-rose-50 text-rose-700 text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-45"
                    >
                      <X className="w-3 h-3" /> Tolak
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[#E5EAE8] bg-white p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-black text-[#0F172A]">Batalkan Perubahan Terakhir</h3>
            <span className="text-[10px] text-[#5B6B7A]">Bisa dikembalikan</span>
          </div>
          {reversibleUndoList.length === 0 ? (
            <p className="text-xs text-[#5B6B7A] rounded-xl border border-dashed border-[#E5EAE8] p-3">
              Belum ada perubahan aktif yang dapat dibatalkan.
            </p>
          ) : (
            <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
              {reversibleUndoList.slice(0, 4).map((u) => (
                <div
                  key={u.id}
                  className="rounded-xl border border-sky-200 bg-sky-50/50 p-2.5 text-xs flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-[#0F172A] truncate">{u.label}</div>
                    <div className="text-[10px] text-[#5B6B7A] truncate">
                      Dapat dikembalikan ke data sebelum diubah
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!canUndo || busyUndoId === u.id}
                    onClick={() => void onUndoAction(u.id)}
                    className="px-2.5 py-1 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-45 shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Urungkan
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      )}
    </section>
  );
}
