import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  AtSign,
  Check,
  ChevronDown,
  FileSpreadsheet,
  FolderOpen,
  ImagePlus,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  Plus,
  Search,
  Slash,
  Sparkles,
  X,
} from 'lucide-react';
import { normalizeSpokenIndonesian } from '@agent-core/realization';
import type {
  ChatActionCardBlock,
  ChatAttachmentItem,
  ChatEntityRef,
  ChatRichBlock,
  PersistentChatMessage,
} from '../../lib/chat/chatBlocks';
import {
  resolvePageContext,
  type EstimationSummaryForContext,
  type PageContextDescriptor,
} from '../../lib/chat/pageContextRegistry';
import { useAppStore } from '../../store/appStore';
import { useShellStore } from '../../store/shellStore';
import { showToast } from '../../store/uiStore';
import { bindCrossTabChatSync, useChatWorkspaceStore } from '../../store/chatWorkspaceStore';
import { useEntitlement } from '../../hooks/useEntitlement';
import { useAgentOffice } from '../../hooks/useAgentOffice';
import {
  executeApprovedChatActionBlock,
  runChatCommand,
  undoFixGroup,
} from '../../services/chatCommandEngine';
import {
  MENTION_TYPE_LABEL,
  SLASH_COMMANDS,
  searchLocalMentions,
  searchMentionsWithOrgRls,
  type MentionSearchDataset,
  type SlashCommandItem,
} from '../../services/chatMentionSearchService';
import { ChatMessageBlocks } from './ChatMessageBlocks';
import { cn } from '../../lib/utils';

export const QUICK_CHAT_PLACEHOLDER = 'Tanya apapun, @ untuk tag, / untuk perintah';

export interface ContextPickerOption {
  id: string;
  label: string;
  subtitle?: string;
  keywords: string;
  descriptor: PageContextDescriptor;
  icon: 'estimator' | 'project' | 'page';
}

interface SpeechRecognitionAlt {
  transcript: string;
}
interface SpeechRecognitionRes {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlt;
}
interface SpeechRecognitionEv {
  readonly resultIndex?: number;
  readonly results: ArrayLike<SpeechRecognitionRes>;
}
interface SpeechRecognitionInst {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEv) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type SpeechCtor = new () => SpeechRecognitionInst;

function getSpeechCtor(): SpeechCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

async function readImagePreviewDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca gambar'));
    reader.readAsDataURL(file);
  });
}

export function buildContextPickerOptions(params: {
  activeContext: PageContextDescriptor;
  projects?: ReadonlyArray<{ id: string; name: string; client_name?: string | null; location?: string | null }>;
  estimations?: ReadonlyArray<EstimationSummaryForContext>;
}): ContextPickerOption[] {
  const options: ContextPickerOption[] = [];
  const seen = new Set<string>();

  const activeLabel = params.activeContext.shortBadgeLabel || params.activeContext.label;
  const activeKey = `${params.activeContext.routeKey}:${params.activeContext.entityId || 'none'}`;
  seen.add(activeKey);
  options.push({
    id: `ctx-active-${activeKey}`,
    label: activeLabel,
    subtitle: params.activeContext.customerName
      ? `Halaman aktif · Owner: ${params.activeContext.customerName}`
      : 'Konteks halaman aktif',
    keywords: `${activeLabel} ${params.activeContext.label} ${params.activeContext.customerName || ''}`.toLowerCase(),
    descriptor: { ...params.activeContext, shortBadgeLabel: activeLabel },
    icon:
      params.activeContext.domain === 'estimator'
        ? 'estimator'
        : params.activeContext.domain === 'proyek_detail' || params.activeContext.domain === 'proyek'
          ? 'project'
          : 'page',
  });

  for (const est of params.estimations ?? []) {
    const estTitle = String(est.title || est.code || '').trim();
    if (!estTitle) continue;
    const key = `estimator_detail:${est.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const owner = String(est.customer_name || est.client_name || '').trim();
    const label = `Estimator @${estTitle}`;
    options.push({
      id: `ctx-est-${est.id}`,
      label,
      subtitle: owner ? `Estimator · Owner: ${owner}` : 'Estimator & Penawaran',
      keywords: `${estTitle} ${owner} ${est.code || ''} estimator`.toLowerCase(),
      descriptor: {
        routeKey: 'estimator_detail',
        label,
        domain: 'estimator',
        entityType: 'estimasi',
        entityId: est.id,
        entityName: estTitle,
        customerName: owner || null,
        linkedProjectId: est.converted_project_id || est.project_id || null,
        shortBadgeLabel: label,
        relevantTools: ['find_project', 'cari_pengetahuan_aplikasi', 'buat_estimasi_draf'],
        defaultChipLabel: label,
      },
      icon: 'estimator',
    });
  }

  for (const p of params.projects ?? []) {
    const key = `proyek_detail:${p.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const owner = String(p.client_name || '').trim();
    const label = `Proyek @${p.name}`;
    options.push({
      id: `ctx-proj-${p.id}`,
      label,
      subtitle: owner ? `Proyek · Owner: ${owner}` : 'Detail Proyek',
      keywords: `${p.name} ${owner} ${p.location || ''} proyek`.toLowerCase(),
      descriptor: {
        routeKey: 'proyek_detail',
        label: p.name,
        domain: 'proyek_detail',
        entityType: 'proyek',
        entityId: p.id,
        entityName: p.name,
        customerName: owner || null,
        linkedProjectId: p.id,
        shortBadgeLabel: label,
        relevantTools: ['get_project_cash', 'get_finance_snapshot', 'prepare_record_cost'],
        defaultChipLabel: label,
      },
      icon: 'project',
    });
  }

  const staticPages: Array<{ routeKey: string; label: string; domain: PageContextDescriptor['domain'] }> = [
    { routeKey: 'estimator', label: 'Estimator', domain: 'estimator' },
    { routeKey: 'proyek', label: 'Daftar Proyek', domain: 'proyek' },
    { routeKey: 'keuangan', label: 'Keuangan Bisnis', domain: 'keuangan' },
    { routeKey: 'sdm', label: 'HR & Karyawan', domain: 'sdm' },
    { routeKey: 'home', label: 'Beranda Utama', domain: 'umum' },
  ];
  for (const sp of staticPages) {
    const key = `${sp.routeKey}:none`;
    if (seen.has(key)) continue;
    seen.add(key);
    options.push({
      id: `ctx-page-${sp.routeKey}`,
      label: sp.label,
      subtitle: 'Halaman aplikasi',
      keywords: sp.label.toLowerCase(),
      descriptor: {
        routeKey: sp.routeKey,
        label: sp.label,
        domain: sp.domain,
        shortBadgeLabel: sp.label,
        relevantTools: [],
        defaultChipLabel: sp.label,
      },
      icon: sp.domain === 'estimator' ? 'estimator' : sp.domain === 'proyek' ? 'project' : 'page',
    });
  }

  return options;
}

export interface FroyekQuickChatBarViewProps {
  value: string;
  onChange: (val: string) => void;
  refs: ChatEntityRef[];
  onRefsChange: (refs: ChatEntityRef[]) => void;
  attachments: ChatAttachmentItem[];
  onAttachmentsChange: (items: ChatAttachmentItem[]) => void;
  selectedContext: PageContextDescriptor;
  contextOptions: ContextPickerOption[];
  onSelectContext: (ctx: PageContextDescriptor) => void;
  messages: PersistentChatMessage[];
  sending: boolean;
  readOnlyMode?: boolean;
  dataset: MentionSearchDataset;
  demoActive: boolean;
  onSubmit: (opts?: { fromVoice?: boolean }) => void;
  onSlashCommand: (cmd: SlashCommandItem['command']) => void;
  onNavigate?: (route: string) => void;
  onOpenFullWorkspace?: () => void;
  onOpenQuickInput?: () => void;
  onClose?: () => void;
  onApproveActionCard?: (messageId: string, block: ChatActionCardBlock) => void;
  onCancelActionCard?: (messageId: string, actionId: string) => void;
  onUndoGroup?: (messageId: string, undoGroupId: string) => void;
  onSendPrompt?: (prompt: string) => void;
}

/**
 * Tampilan murni 1-baris Quick Chat AI Froyek + tombol (+), mic abu halus,
 * panah kirim abu→hijau saat terisi, & dropdown konteks otomatis di bagian bawah.
 */
export function FroyekQuickChatBarView({
  value,
  onChange,
  refs,
  onRefsChange,
  attachments,
  onAttachmentsChange,
  selectedContext,
  contextOptions,
  onSelectContext,
  messages,
  sending,
  readOnlyMode = false,
  dataset,
  demoActive,
  onSubmit,
  onSlashCommand,
  onNavigate,
  onOpenFullWorkspace,
  onOpenQuickInput,
  onClose,
  onApproveActionCard,
  onCancelActionCard,
  onUndoGroup,
  onSendPrompt,
}: FroyekQuickChatBarViewProps) {
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const threadScrollRef = useRef<HTMLDivElement | null>(null);
  const speechRef = useRef<SpeechRecognitionInst | null>(null);
  const voicePrefixRef = useRef<string>('');

  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [contextMenuOpen, setContextMenuOpen] = useState(false);
  const [contextSearch, setContextSearch] = useState('');
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [slashQuery, setSlashQuery] = useState<string | null>(null);
  const [remoteMentions, setRemoteMentions] = useState<ChatEntityRef[] | null>(null);
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceDraftReady, setVoiceDraftReady] = useState(false);

  const hasContent = value.trim().length > 0 || attachments.length > 0;
  const speechSupported = useMemo(() => Boolean(getSpeechCtor()), []);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(132, Math.max(36, el.scrollHeight))}px`;
  }, [value]);

  useEffect(() => {
    const el = threadScrollRef.current;
    if (!el || messages.length === 0) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length, sending]);

  useEffect(() => {
    return () => {
      try {
        speechRef.current?.stop();
      } catch {
        // ignore cleanup error
      }
    };
  }, []);

  const localMentions = useMemo(() => {
    if (mentionQuery === null) return [];
    return searchLocalMentions(mentionQuery, dataset, 10);
  }, [mentionQuery, dataset]);

  useEffect(() => {
    let cancelled = false;
    if (mentionQuery === null || demoActive || mentionQuery.trim().length < 2) {
      setRemoteMentions(null);
      return;
    }
    void searchMentionsWithOrgRls(mentionQuery, dataset, demoActive).then((res) => {
      if (!cancelled) setRemoteMentions(res);
    });
    return () => {
      cancelled = true;
    };
  }, [mentionQuery, dataset, demoActive]);

  const mentionResults = remoteMentions ?? localMentions;

  const slashResults = useMemo(() => {
    if (slashQuery === null) return [];
    const q = slashQuery.toLowerCase();
    return SLASH_COMMANDS.filter(
      (c) => !q || c.command.includes(q) || c.label.toLowerCase().includes(q),
    );
  }, [slashQuery]);

  const filteredContextOptions = useMemo(() => {
    const q = contextSearch.trim().toLowerCase();
    if (!q) return contextOptions;
    return contextOptions.filter(
      (o) => o.label.toLowerCase().includes(q) || o.keywords.includes(q),
    );
  }, [contextOptions, contextSearch]);

  const handleTextChange = (next: string) => {
    onChange(next);
    if (voiceDraftReady) setVoiceDraftReady(false);

    const mentionMatch = next.match(/(?:^|\s)@([^\s@]{0,30})$/);
    if (mentionMatch) {
      setMentionQuery(mentionMatch[1] ?? '');
      setSlashQuery(null);
      return;
    }
    setMentionQuery(null);

    const slashMatch = next.match(/^\/([a-z]{0,20})$/i);
    if (slashMatch) {
      setSlashQuery(slashMatch[1] ?? '');
      return;
    }
    setSlashQuery(null);
  };

  const handlePickMention = (item: ChatEntityRef) => {
    if (!refs.some((r) => r.tipe === item.tipe && r.id === item.id)) {
      onRefsChange([...refs, item]);
    }
    const replaced = value.replace(/(^|\s)@[^\s@]{0,30}$/, `$1@${item.nama} `);
    onChange(replaced);
    setMentionQuery(null);
    inputRef.current?.focus();
  };

  const handlePickSlash = (cmd: SlashCommandItem) => {
    setSlashQuery(null);
    if (cmd.command === '/foto') {
      fileInputRef.current?.click();
      return;
    }
    onChange('');
    onSlashCommand(cmd.command);
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const added: ChatAttachmentItem[] = [];
    for (const file of Array.from(fileList).slice(0, 4)) {
      try {
        const dataUrl = await readImagePreviewDataUrl(file);
        added.push({
          id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          mimeType: file.type || 'image/jpeg',
          sizeBytes: file.size,
          dataUrl,
        });
      } catch {
        // skip unreadable image
      }
    }
    if (added.length > 0) {
      onAttachmentsChange([...attachments, ...added]);
    }
    setPlusMenuOpen(false);
  };

  const toggleVoice = () => {
    if (voiceListening) {
      try {
        speechRef.current?.stop();
      } catch {
        // ignore
      }
      setVoiceListening(false);
      return;
    }
    const Ctor = getSpeechCtor();
    if (!Ctor) return;
    try {
      const rec = new Ctor();
      rec.lang = 'id-ID';
      rec.continuous = true;
      rec.interimResults = true;
      voicePrefixRef.current = value.trim();
      rec.onresult = (ev) => {
        const parts: string[] = [];
        for (let i = 0; i < ev.results.length; i += 1) {
          const t = ev.results[i]?.[0]?.transcript ?? '';
          if (t.trim()) parts.push(t.trim());
        }
        const spoken = normalizeSpokenIndonesian(parts.join(' ').trim());
        if (!spoken) return;
        const prefix = voicePrefixRef.current;
        onChange(prefix ? `${prefix}\n${spoken}` : spoken);
        setVoiceDraftReady(true);
      };
      rec.onerror = () => setVoiceListening(false);
      rec.onend = () => setVoiceListening(false);
      speechRef.current = rec;
      setVoiceListening(true);
      rec.start();
    } catch {
      setVoiceListening(false);
    }
  };

  const submitNow = () => {
    if (sending || !hasContent) return;
    if (voiceListening) {
      try {
        speechRef.current?.stop();
      } catch {
        // ignore
      }
      setVoiceListening(false);
    }
    const wasVoice = voiceDraftReady;
    setVoiceDraftReady(false);
    onSubmit({ fromVoice: wasVoice });
  };

  const activeBadgeLabel =
    selectedContext.shortBadgeLabel || selectedContext.label || 'Beranda Utama';

  return (
    <div
      data-testid="froyek-quick-chat-bar"
      className="relative w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-[0_20px_60px_-15px_rgba(15,23,42,0.28)] dark:border-slate-700 dark:bg-slate-900"
    >
      {/* Area percakapan muncul hanya setelah ada pesan agar awal klik murni 1 baris */}
      {messages.length > 0 && (
        <div className="border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between px-4 py-2 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
              <Sparkles className="h-3.5 w-3.5" />
              Asisten Froyek
            </span>
            <div className="flex items-center gap-1.5">
              {onOpenFullWorkspace && (
                <button
                  type="button"
                  onClick={onOpenFullWorkspace}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Maximize2 className="h-3 w-3" />
                  <span>Layar penuh</span>
                </button>
              )}
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup chat"
                  className="grid h-7 w-7 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div
            ref={threadScrollRef}
            className="max-h-[54dvh] space-y-3 overflow-y-auto px-4 pb-3 pt-1"
          >
            {messages.map((m) => {
              const isUser = m.role === 'user';
              return (
                <div
                  key={m.id}
                  className={cn(
                    'flex flex-col gap-1.5',
                    isUser ? 'items-end' : 'items-start',
                  )}
                >
                  {isUser ? (
                    <div className="max-w-[85%] rounded-2xl bg-emerald-600 px-3.5 py-2 text-xs text-white shadow-xs whitespace-pre-wrap">
                      {m.content}
                    </div>
                  ) : (
                    <div className="w-full space-y-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                      <ChatMessageBlocks
                        messageId={m.id}
                        blocks={
                          m.blocks.length > 0
                            ? m.blocks
                            : [{ v: 1, type: 'teks', content: m.content }]
                        }
                        readOnlyMode={readOnlyMode}
                        onNavigate={onNavigate}
                        onSendPrompt={onSendPrompt}
                        onApproveActionCard={onApproveActionCard}
                        onCancelActionCard={onCancelActionCard}
                        onUndoGroup={onUndoGroup}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Popup @mention */}
      {mentionQuery !== null && mentionResults.length > 0 && (
        <div
          data-testid="froyek-quick-mention-menu"
          className="absolute bottom-full left-0 right-0 mb-2 max-h-60 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
        >
          {mentionResults.map((item) => (
            <button
              key={`${item.tipe}:${item.id}`}
              type="button"
              onClick={() => handlePickMention(item)}
              className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs hover:bg-emerald-50 dark:hover:bg-slate-800"
            >
              <div className="min-w-0">
                <div className="truncate font-semibold text-slate-900 dark:text-slate-100">
                  {item.nama}
                </div>
                {item.subtitle && (
                  <div className="truncate text-[11px] text-slate-500">{item.subtitle}</div>
                )}
              </div>
              <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {MENTION_TYPE_LABEL[item.tipe] || item.tipe}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Popup /perintah */}
      {slashQuery !== null && slashResults.length > 0 && (
        <div
          data-testid="froyek-quick-slash-menu"
          className="absolute bottom-full left-0 right-0 mb-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
        >
          {slashResults.map((cmd) => (
            <button
              key={cmd.command}
              type="button"
              onClick={() => handlePickSlash(cmd)}
              className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs hover:bg-emerald-50 dark:hover:bg-slate-800"
            >
              <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                {cmd.command}
              </span>
              <span className="flex-1 truncate text-slate-600 dark:text-slate-300">
                {cmd.label} — {cmd.description}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Menu tombol (+) */}
      {plusMenuOpen && (
        <div
          data-testid="froyek-quick-plus-menu"
          className="absolute bottom-full left-2 mb-2 w-60 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
        >
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ImagePlus className="h-4 w-4 text-emerald-600" />
            <span>Upload gambar / foto</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPlusMenuOpen(false);
              const next = value.endsWith(' ') || value.length === 0 ? `${value}@` : `${value} @`;
              handleTextChange(next);
              inputRef.current?.focus();
            }}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <AtSign className="h-4 w-4 text-slate-500" />
            <span>Tag proyek / estimator (@)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPlusMenuOpen(false);
              handleTextChange('/');
              inputRef.current?.focus();
            }}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Slash className="h-4 w-4 text-slate-500" />
            <span>Perintah cepat (/)</span>
          </button>
          {onOpenQuickInput && (
            <button
              type="button"
              onClick={() => {
                setPlusMenuOpen(false);
                onOpenQuickInput();
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet className="h-4 w-4 text-slate-500" />
              <span>Formulir catat cepat</span>
            </button>
          )}
        </div>
      )}

      {/* Preview lampiran gambar atau @tag yang dipilih */}
      {(attachments.length > 0 || refs.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5 px-3 pt-2.5">
          {refs.map((r) => (
            <span
              key={`${r.tipe}:${r.id}`}
              className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 border border-emerald-200"
            >
              <span>@{r.nama}</span>
              <button
                type="button"
                onClick={() => onRefsChange(refs.filter((x) => !(x.tipe === r.tipe && x.id === r.id)))}
                aria-label={`Hapus tag ${r.nama}`}
                className="text-emerald-600 hover:text-emerald-900"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          {attachments.map((att) => (
            <div
              key={att.id}
              className="relative inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1 text-[11px]"
            >
              {att.dataUrl && (
                <img
                  src={att.dataUrl}
                  alt={att.name}
                  className="h-6 w-6 rounded object-cover"
                />
              )}
              <span className="max-w-[120px] truncate text-slate-700">{att.name}</span>
              <button
                type="button"
                onClick={() => onAttachmentsChange(attachments.filter((a) => a.id !== att.id))}
                aria-label={`Hapus gambar ${att.name}`}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* BARIS UTAMA: [+] [Tanya apapun, @ untuk tag, / untuk perintah] [Mic abu] [Panah kanan] */}
      <div className="flex items-center gap-2 px-3 py-2.5">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            void handleFilesSelected(e.target.files);
            e.target.value = '';
          }}
        />

        <button
          type="button"
          data-testid="froyek-quick-plus-btn"
          aria-label="Tambah gambar, tag, atau perintah"
          title="Tambah gambar, @tag, atau /perintah"
          onClick={() => {
            setContextMenuOpen(false);
            setPlusMenuOpen((v) => !v);
          }}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
        >
          <Plus className="h-4 w-4" />
        </button>

        <textarea
          ref={inputRef}
          rows={1}
          data-testid="froyek-quick-chat-input"
          value={value}
          onChange={(e) => handleTextChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              submitNow();
            }
          }}
          placeholder={QUICK_CHAT_PLACEHOLDER}
          className="max-h-32 min-h-[36px] flex-1 resize-none bg-transparent py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
        />

        <button
          type="button"
          data-testid="froyek-quick-mic-btn"
          aria-label={voiceListening ? 'Hentikan rekam suara' : 'Rekam suara'}
          title={
            speechSupported
              ? voiceListening
                ? 'Hentikan rekam suara'
                : 'Bicara ke Froyek AI'
              : 'Browser belum mendukung input suara'
          }
          onClick={toggleVoice}
          className={cn(
            'grid h-9 w-9 shrink-0 place-items-center rounded-full transition-colors',
            voiceListening
              ? 'bg-rose-500 text-white animate-pulse'
              : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-300',
          )}
        >
          {voiceListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>

        <button
          type="button"
          data-testid="froyek-quick-send-btn"
          aria-label="Kirim pesan"
          disabled={sending || !hasContent}
          onClick={submitNow}
          className={cn(
            'grid h-9 w-9 shrink-0 place-items-center rounded-full transition-all',
            hasContent
              ? 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm'
              : 'bg-slate-100 text-slate-400 cursor-not-allowed dark:bg-slate-800 dark:text-slate-500',
          )}
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
        </button>
      </div>

      {/* BARIS BAWAH: Dropdown Konteks Proyek / Halaman Otomatis + Tombol Layar Penuh */}
      <div className="relative flex items-center justify-between gap-2 border-t border-slate-100 px-3 py-2 dark:border-slate-800">
        <button
          type="button"
          data-testid="froyek-context-dropdown"
          onClick={() => {
            setPlusMenuOpen(false);
            setContextMenuOpen((v) => !v);
          }}
          className="inline-flex max-w-[78%] items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 border border-slate-200/80 transition-colors dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700"
        >
          {selectedContext.domain === 'estimator' ? (
            <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          ) : (
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          )}
          <span className="truncate">{activeBadgeLabel}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        </button>

        <div className="flex items-center gap-1.5">
          {messages.length === 0 && onOpenFullWorkspace && (
            <button
              type="button"
              onClick={onOpenFullWorkspace}
              title="Buka tampilan Chat lengkap"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <Maximize2 className="h-3 w-3" />
              <span className="hidden sm:inline">Layar penuh</span>
            </button>
          )}
          {messages.length === 0 && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="grid h-6 w-6 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Popover Pilihan Konteks */}
        {contextMenuOpen && (
          <div
            data-testid="froyek-context-menu"
            className="absolute left-2 top-full z-30 mt-1.5 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="mb-1.5 flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800">
              <Search className="h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={contextSearch}
                onChange={(e) => setContextSearch(e.target.value)}
                placeholder="Cari proyek, estimator, atau owner..."
                className="w-full bg-transparent text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
              />
            </div>
            <div className="max-h-60 space-y-0.5 overflow-y-auto">
              {filteredContextOptions.map((opt) => {
                const isSelected =
                  opt.descriptor.routeKey === selectedContext.routeKey &&
                  (opt.descriptor.entityId || '') === (selectedContext.entityId || '') &&
                  opt.label === activeBadgeLabel;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onSelectContext(opt.descriptor);
                      setContextMenuOpen(false);
                      setContextSearch('');
                    }}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors',
                      isSelected
                        ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-900/30 dark:text-emerald-200'
                        : 'hover:bg-slate-50 text-slate-700 dark:hover:bg-slate-800 dark:text-slate-200',
                    )}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{opt.label}</div>
                      {opt.subtitle && (
                        <div className="truncate text-[10px] text-slate-500">{opt.subtitle}</div>
                      )}
                    </div>
                    {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />}
                  </button>
                );
              })}
              {filteredContextOptions.length === 0 && (
                <div className="px-2.5 py-3 text-center text-xs text-slate-400">
                  Tidak ada proyek atau halaman yang cocok.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export interface FroyekQuickChatBarProps {
  onClose: () => void;
  onExpandFullWorkspace: () => void;
  onOpenQuickInput?: () => void;
}

export function FroyekQuickChatBar({
  onClose,
  onExpandFullWorkspace,
  onOpenQuickInput,
}: FroyekQuickChatBarProps) {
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

  const { rawData } = useAgentOffice({
    orgId,
    tenantName: tenant?.name,
    demoActive,
    userId,
    userRole: user?.role || 'owner',
    projects,
    transactions,
    todos,
    onNavigate: (path) => navigate(path),
    onNotify: (title, desc, kind) =>
      showToast(desc ? `${title}: ${desc}` : title, kind === 'error' ? 'error' : kind === 'success' ? 'success' : 'info'),
  });

  const sessions = useChatWorkspaceStore((s) => s.sessions);
  const messagesBySession = useChatWorkspaceStore((s) => s.messagesBySession);
  const activeSessionId = useChatWorkspaceStore((s) => s.activeSessionId);
  const readOnlyAiMode = useChatWorkspaceStore((s) => s.readOnlyAiMode);
  const hydrateWorkspace = useChatWorkspaceStore((s) => s.hydrateWorkspace);
  const createSession = useChatWorkspaceStore((s) => s.createSession);
  const appendUserMessage = useChatWorkspaceStore((s) => s.appendUserMessage);
  const appendAssistantMessage = useChatWorkspaceStore((s) => s.appendAssistantMessage);
  const updateMessage = useChatWorkspaceStore((s) => s.updateMessage);

  const detectedContext = useMemo(
    () =>
      resolvePageContext({
        pathname: location.pathname,
        search: location.search,
        projects,
        estimations: rawData.estimations,
        activeEstimation,
        selectedProjectId,
      }),
    [location.pathname, location.search, projects, rawData.estimations, activeEstimation, selectedProjectId],
  );

  const [manualContext, setManualContext] = useState<PageContextDescriptor | null>(null);
  useEffect(() => {
    setManualContext(null);
  }, [location.pathname, location.search, activeEstimation?.id, activeEstimation?.title]);

  const selectedContext = manualContext ?? detectedContext;

  const [inputText, setInputText] = useState('');
  const [refs, setRefs] = useState<ChatEntityRef[]>([]);
  const [attachments, setAttachments] = useState<ChatAttachmentItem[]>([]);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    void hydrateWorkspace(orgId, userId, demoActive);
  }, [orgId, userId, demoActive, hydrateWorkspace]);

  useEffect(() => {
    return bindCrossTabChatSync();
  }, []);

  const activeSession = useMemo(() => {
    const found = sessions.find((s) => s.id === activeSessionId && !s.deletedAt);
    if (found) return found;
    return sessions.find((s) => !s.deletedAt && !s.archived) ?? null;
  }, [sessions, activeSessionId]);

  const activeMessages: PersistentChatMessage[] = useMemo(() => {
    if (!activeSession) return [];
    return messagesBySession[activeSession.id] ?? [];
  }, [activeSession, messagesBySession]);

  const ensureSessionId = useCallback((): string => {
    if (activeSession) return activeSession.id;
    const created = createSession({
      initialContext: {
        routeKey: selectedContext.routeKey,
        label: selectedContext.shortBadgeLabel || selectedContext.label,
        domain: selectedContext.domain,
        entityType: selectedContext.entityType,
        entityId: selectedContext.entityId,
        entityName: selectedContext.entityName,
      },
      activate: true,
    });
    return created.id;
  }, [activeSession, createSession, selectedContext]);

  const contextOptions = useMemo(
    () =>
      buildContextPickerOptions({
        activeContext: detectedContext,
        projects: rawData.projects,
        estimations: rawData.estimations.map((e) => ({
          id: String(e.id || ''),
          code: e.code ? String(e.code) : null,
          title: e.title ? String(e.title) : null,
          customer_name: e.customer_name ? String(e.customer_name) : null,
          client_name: e.customer_name ? String(e.customer_name) : null,
          project_id: e.project_id ? String(e.project_id) : null,
          converted_project_id: e.converted_project_id ? String(e.converted_project_id) : null,
        })),
      }),
    [detectedContext, rawData.projects, rawData.estimations],
  );

  const mentionDataset: MentionSearchDataset = useMemo(
    () => ({
      orgId,
      projects: rawData.projects,
      transactions: transactions.map((t) => ({ ...t, org_id: orgId })),
      estimations: rawData.estimations.map((e) => ({
        id: String(e.id || ''),
        org_id: orgId,
        code: e.code ? String(e.code) : undefined,
        title: String(e.title || 'Estimasi'),
        customer_name: e.customer_name ? String(e.customer_name) : undefined,
        client_name: e.customer_name ? String(e.customer_name) : undefined,
        project_id: e.project_id ? String(e.project_id) : undefined,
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
    [orgId, rawData, transactions],
  );

  const sendPrompt = useCallback(
    async (
      rawPrompt: string,
      customRefs?: ChatEntityRef[],
      customAtts?: ChatAttachmentItem[],
      opts?: { fromVoice?: boolean },
    ) => {
      const clean = rawPrompt.trim();
      const attList = customAtts ?? [];
      if (!clean && attList.length === 0) return;

      const sid = ensureSessionId();
      const activeRefs = customRefs ?? refs;
      const effectiveText =
        clean || `Lampirkan ${attList.length} foto (${attList.map((a) => a.name).join(', ')})`;

      setSending(true);
      appendUserMessage({
        sessionId: sid,
        content: effectiveText,
        refs: activeRefs,
        attachments: attList,
      });

      const placeholder = appendAssistantMessage({
        sessionId: sid,
        agentName: 'Asisten Froyek',
        content: 'Memeriksa data…',
        status: 'streaming',
        blocks: [
          {
            v: 1,
            type: 'progres',
            title: 'Memproses permintaan Anda…',
            running: true,
            steps: [{ label: 'Membaca konteks & data organisasi', state: 'berjalan' }],
          },
        ],
      });

      try {
        const res = await runChatCommand({
          sessionId: sid,
          text: effectiveText,
          refs: activeRefs,
          attachments: attList,
          pageContext: selectedContext,
          rawData,
          orgId,
          demoActive,
          isVoiceTranscript: opts?.fromVoice,
          allowEstimatorInfo: Boolean(estimatorLicensed) || demoActive,
        });

        updateMessage(sid, placeholder.id, {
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

        if (res.appControlActions?.length) {
          for (const act of res.appControlActions) {
            if ((act.kind === 'navigate' || act.kind === 'open_project') && act.route) {
              onClose();
              navigate(act.route);
            } else if (act.kind === 'open_quick_input') {
              onOpenQuickInput?.();
            }
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Terjadi kendala saat memproses pesan.';
        updateMessage(sid, placeholder.id, {
          content: msg,
          blocks: [{ v: 1, type: 'teks', content: msg }],
          status: 'error',
          errorMessage: msg,
        });
      } finally {
        setSending(false);
      }
    },
    [
      ensureSessionId,
      refs,
      appendUserMessage,
      appendAssistantMessage,
      selectedContext,
      rawData,
      orgId,
      demoActive,
      estimatorLicensed,
      updateMessage,
      onClose,
      navigate,
      onOpenQuickInput,
    ],
  );

  const handleSlash = (cmd: SlashCommandItem['command']) => {
    if (cmd === '/baru') {
      createSession({
        initialContext: {
          routeKey: selectedContext.routeKey,
          label: selectedContext.shortBadgeLabel || selectedContext.label,
          domain: selectedContext.domain,
          entityType: selectedContext.entityType,
          entityId: selectedContext.entityId,
          entityName: selectedContext.entityName,
        },
        activate: true,
      });
      return;
    }
    if (cmd === '/catat') {
      onOpenQuickInput?.();
      return;
    }
    if (cmd === '/scan') {
      void sendPrompt('Scan & periksa kesehatan bisnis saya sekarang', [], []);
    }
  };

  return (
    <FroyekQuickChatBarView
      value={inputText}
      onChange={setInputText}
      refs={refs}
      onRefsChange={setRefs}
      attachments={attachments}
      onAttachmentsChange={setAttachments}
      selectedContext={selectedContext}
      contextOptions={contextOptions}
      onSelectContext={setManualContext}
      messages={activeMessages}
      sending={sending}
      readOnlyMode={readOnlyAiMode}
      dataset={mentionDataset}
      demoActive={demoActive}
      onSubmit={(opts) => {
        const text = inputText;
        const curRefs = refs;
        const curAtts = attachments;
        setInputText('');
        setRefs([]);
        setAttachments([]);
        void sendPrompt(text, curRefs, curAtts, opts);
      }}
      onSlashCommand={handleSlash}
      onNavigate={(route) => {
        onClose();
        navigate(route);
      }}
      onOpenFullWorkspace={onExpandFullWorkspace}
      onOpenQuickInput={onOpenQuickInput}
      onClose={onClose}
      onApproveActionCard={(messageId, block) => {
        if (!activeSession) return;
        void executeApprovedChatActionBlock({
          sessionId: activeSession.id,
          messageId,
          block,
          orgId,
          demoActive,
        }).then((res) => {
          showToast(res.resultText, res.ok ? 'success' : 'info');
        });
      }}
      onCancelActionCard={(messageId, actionId) => {
        if (!activeSession) return;
        useChatWorkspaceStore.getState().updateBlockStatus(
          activeSession.id,
          messageId,
          (b) => b.type === 'kartu_tindakan' && b.actionId === actionId,
          (b): ChatRichBlock => (b.type === 'kartu_tindakan' ? { ...b, status: 'dibatalkan' } : b),
        );
      }}
      onUndoGroup={(messageId, undoGroupId) => {
        if (!activeSession) return;
        const res = undoFixGroup({
          undoGroupId,
          sessionId: activeSession.id,
          messageId,
          orgId,
          rawData,
        });
        showToast(res.note, res.ok ? 'success' : 'error');
      }}
      onSendPrompt={(prompt) => {
        void sendPrompt(prompt, [], []);
      }}
    />
  );
}
