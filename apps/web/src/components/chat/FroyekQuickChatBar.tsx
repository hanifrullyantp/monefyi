import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  AtSign,
  Briefcase,
  Check,
  ChevronUp,
  ClipboardList,
  FileSpreadsheet,
  FolderOpen,
  History,
  ImagePlus,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  Package,
  Plus,
  Slash,
  Sparkles,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  normalizeSpokenIndonesian,
} from '@agent-core/realization';
import type { ViewerRole } from '@agent-core/realization';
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
import {
  bindWorkspaceTwinLiveEvents,
  useWorkspaceJsonTwinStore,
} from '../../store/workspaceJsonTwinStore';
import { useEntitlement } from '../../hooks/useEntitlement';
import { useAgentOffice } from '../../hooks/useAgentOffice';
import {
  applyScanDecisionAction,
  executeApprovedChatActionBlock,
  runChatCommand,
  undoFixGroupAsync,
} from '../../services/chatCommandEngine';
import {
  applyClarificationOptionToPreview,
  applyRowPatchToPreview,
  approveRealizationBatch,
  approveRealizationRuleSuggestion,
  undoRealizationBatch,
} from '../../services/realizationChatService';
import {
  MENTION_TYPE_LABEL,
  SLASH_COMMANDS,
  searchLocalMentions,
  searchMentionsWithOrgRls,
  type MentionSearchDataset,
  type SlashCommandItem,
} from '../../services/chatMentionSearchService';
import { ChatMessageBlocks, type ChatMessageBlocksProps } from './ChatMessageBlocks';
import { cn } from '../../lib/utils';

export const QUICK_CHAT_PLACEHOLDER = 'Tanya apapun, @ untuk tag, / untuk perintah';

export type ContextOptionIconKind =
  | 'project'
  | 'estimator'
  | 'finance'
  | 'material'
  | 'hr'
  | 'general';

export interface ContextPickerOption {
  id: string;
  label: string;
  subtitle?: string;
  keywords: string;
  descriptor: PageContextDescriptor;
  icon: ContextOptionIconKind;
}

export function getCleanContextDomainLabel(domain: PageContextDescriptor['domain']): string {
  switch (domain) {
    case 'proyek':
    case 'proyek_detail':
      return 'Proyek & RAP';
    case 'estimator':
      return 'Estimator';
    case 'keuangan':
      return 'Keuangan Bisnis';
    case 'master':
      return 'Material & Pricelist';
    case 'sdm':
      return 'SDM & Absensi';
    default:
      return 'Tugas & Umum';
  }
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
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca gambar'));
    reader.readAsDataURL(file);
  });
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return rawDataUrl;
  }
  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxSide = 1400;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round((img.width || 1) * scale));
        const height = Math.max(1, Math.round((img.height || 1) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

/**
 * Menyusun opsi dropdown konteks domain yang bersih (TANPA daftar panjang nama proyek/estimasi)
 * agar pengguna cukup memilih ranah kerja AI (Proyek & RAP, Estimator, Keuangan Bisnis, dst.)
 * sambil tetap mempertahankan pengaitan entitas halaman aktif di balik layar.
 */
export function buildContextPickerOptions(params: {
  activeContext: PageContextDescriptor;
  projects?: ReadonlyArray<{ id: string; name: string; client_name?: string | null; location?: string | null }>;
  estimations?: ReadonlyArray<EstimationSummaryForContext>;
}): ContextPickerOption[] {
  const active = params.activeContext;
  const activeProjectId =
    active.entityType === 'proyek'
      ? active.entityId ?? active.linkedProjectId ?? null
      : active.linkedProjectId ?? null;
  const activeProjectObj = activeProjectId
    ? (params.projects ?? []).find((p) => p.id === activeProjectId) ?? null
    : null;
  const activeProjectName =
    active.entityType === 'proyek'
      ? active.entityName ?? activeProjectObj?.name
      : activeProjectObj?.name;
  const activeCustomerName =
    active.customerName ?? activeProjectObj?.client_name ?? null;

  const domainDefinitions: Array<{
    id: string;
    routeKey: string;
    label: string;
    subtitle: string;
    domain: PageContextDescriptor['domain'];
    icon: ContextOptionIconKind;
    keywords: string;
    relevantTools: string[];
  }> = [
    {
      id: 'ctx-domain-proyek',
      routeKey: 'proyek',
      label: 'Proyek & RAP',
      subtitle: 'Proyek, anggaran RAP, tahapan pekerjaan & progres',
      domain: 'proyek',
      icon: 'project',
      keywords: 'proyek project rap anggaran tahapan jadwal gantt progres lapangan',
      relevantTools: ['find_project', 'get_project_cash', 'prepare_progress_update', 'buat_proyek_draf'],
    },
    {
      id: 'ctx-domain-estimator',
      routeKey: 'estimator',
      label: 'Estimator',
      subtitle: 'Penawaran harga, rincian estimasi & RAB klien',
      domain: 'estimator',
      icon: 'estimator',
      keywords: 'estimator estimasi penawaran rab sph quotation harga jual klien',
      relevantTools: ['find_project', 'buat_estimasi_draf', 'cari_pengetahuan_aplikasi'],
    },
    {
      id: 'ctx-domain-keuangan',
      routeKey: 'keuangan',
      label: 'Keuangan Bisnis',
      subtitle: 'Realisasi biaya, kas, termin masuk, hutang & piutang',
      domain: 'keuangan',
      icon: 'finance',
      keywords: 'keuangan bisnis realisasi biaya pengeluaran pemasukan kas termin dp hutang piutang',
      relevantTools: ['get_finance_snapshot', 'get_party_debt', 'prepare_entry', 'prepare_record_cost'],
    },
    {
      id: 'ctx-domain-master',
      routeKey: 'master',
      label: 'Material & Pricelist',
      subtitle: 'Katalog harga satuan (pricelist), material & vendor',
      domain: 'master',
      icon: 'material',
      keywords: 'material pricelist harga satuan katalog barang stok purchasing vendor',
      relevantTools: ['find_party', 'cari_barang_material'],
    },
    {
      id: 'ctx-domain-sdm',
      routeKey: 'sdm',
      label: 'SDM & Absensi',
      subtitle: 'Kehadiran tim, upah tukang, karyawan & kasbon',
      domain: 'sdm',
      icon: 'hr',
      keywords: 'sdm hr absensi kehadiran karyawan tukang upah gaji kasbon bon',
      relevantTools: ['cek_absensi_sdm', 'cek_kasbon_menunggu'],
    },
    {
      id: 'ctx-domain-umum',
      routeKey: 'home',
      label: 'Tugas & Umum',
      subtitle: 'To-do kerja, ringkasan bisnis & pertanyaan umum',
      domain: 'umum',
      icon: 'general',
      keywords: 'tugas todo pengingat umum ringkasan beranda kesehatan bisnis',
      relevantTools: ['scan_kesehatan', 'get_finance_snapshot', 'find_project'],
    },
  ];

  return domainDefinitions.map((def) => {
    const isEstimatorActive =
      def.domain === 'estimator' && active.domain === 'estimator' && active.entityType === 'estimasi';
    const isProyekActive =
      def.domain === 'proyek' && Boolean(activeProjectId);

    const descriptor: PageContextDescriptor = isEstimatorActive
      ? {
          ...active,
          label: def.label,
          domain: 'estimator',
          shortBadgeLabel: def.label,
        }
      : isProyekActive
        ? {
            routeKey: active.domain === 'proyek_detail' ? 'proyek_detail' : def.routeKey,
            label: def.label,
            domain: active.domain === 'proyek_detail' ? 'proyek_detail' : 'proyek',
            entityType: 'proyek',
            entityId: activeProjectId ?? undefined,
            entityName: activeProjectName ?? undefined,
            customerName: activeCustomerName,
            linkedProjectId: activeProjectId,
            shortBadgeLabel: def.label,
            relevantTools: def.relevantTools,
            defaultChipLabel: def.label,
          }
        : {
            routeKey: def.routeKey,
            label: def.label,
            domain: def.domain,
            linkedProjectId: activeProjectId,
            customerName: activeCustomerName,
            shortBadgeLabel: def.label,
            relevantTools: def.relevantTools,
            defaultChipLabel: def.label,
          };

    return {
      id: def.id,
      label: def.label,
      subtitle: def.subtitle,
      keywords: def.keywords,
      descriptor,
      icon: def.icon,
    };
  });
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
  sessions?: ReadonlyArray<{
    id: string;
    title: string;
    updatedAt: string;
    messageCount: number;
    archived?: boolean;
    deletedAt?: string | null;
    lastContext?: { label?: string } | null;
  }>;
  activeSessionId?: string | null;
  onSelectHistorySession?: (sessionId: string) => void;
  onNewSession?: () => void;
  defaultContextMenuOpen?: boolean;
  defaultHistoryMenuOpen?: boolean;
  realizationBusy?: boolean;
  onScanDecision?: ChatMessageBlocksProps['onScanDecision'];
  onEditRealizationRow?: ChatMessageBlocksProps['onEditRealizationRow'];
  onRealizationClarifyOption?: ChatMessageBlocksProps['onRealizationClarifyOption'];
  onApproveRealizationBatch?: ChatMessageBlocksProps['onApproveRealizationBatch'];
  onCancelRealizationBatch?: ChatMessageBlocksProps['onCancelRealizationBatch'];
  onUndoRealizationBatch?: ChatMessageBlocksProps['onUndoRealizationBatch'];
  onApproveRealizationRule?: ChatMessageBlocksProps['onApproveRealizationRule'];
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
  sessions,
  activeSessionId = null,
  onSelectHistorySession,
  onNewSession,
  defaultContextMenuOpen = false,
  defaultHistoryMenuOpen = false,
  realizationBusy = false,
  onScanDecision,
  onEditRealizationRow,
  onRealizationClarifyOption,
  onApproveRealizationBatch,
  onCancelRealizationBatch,
  onUndoRealizationBatch,
  onApproveRealizationRule,
}: FroyekQuickChatBarViewProps) {
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const threadScrollRef = useRef<HTMLDivElement | null>(null);
  const speechRef = useRef<SpeechRecognitionInst | null>(null);
  const voicePrefixRef = useRef<string>('');

  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [contextMenuOpen, setContextMenuOpen] = useState(defaultContextMenuOpen);
  const [historyMenuOpen, setHistoryMenuOpen] = useState(defaultHistoryMenuOpen);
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

  const renderContextIcon = (icon: ContextOptionIconKind, className = 'h-3.5 w-3.5 shrink-0 text-emerald-600') => {
    switch (icon) {
      case 'project':
        return <FolderOpen className={className} />;
      case 'estimator':
        return <FileSpreadsheet className={className} />;
      case 'finance':
        return <Wallet className={className} />;
      case 'material':
        return <Package className={className} />;
      case 'hr':
        return <Users className={className} />;
      default:
        return <ClipboardList className={className} />;
    }
  };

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

  const handleFilesSelected = async (fileList: FileList | File[] | null) => {
    const arr = fileList ? Array.from(fileList) : [];
    if (arr.length === 0) return;
    const added: ChatAttachmentItem[] = [];
    for (const file of arr.slice(0, 4)) {
      if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|gif|heic)$/i.test(file.name)) {
        continue;
      }
      try {
        const dataUrl = await readImagePreviewDataUrl(file);
        added.push({
          id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name || `lampiran-${added.length + 1}.jpg`,
          mimeType: dataUrl.startsWith('data:image/jpeg') ? 'image/jpeg' : file.type || 'image/jpeg',
          sizeBytes: Math.round((dataUrl.length * 3) / 4),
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

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const imageFiles: File[] = [];
    const items = e.clipboardData?.items;
    if (items && items.length > 0) {
      for (const item of Array.from(items)) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) imageFiles.push(f);
        }
      }
    } else if (e.clipboardData?.files?.length) {
      for (const f of Array.from(e.clipboardData.files)) {
        if (f.type.startsWith('image/')) imageFiles.push(f);
      }
    }
    if (imageFiles.length > 0) {
      e.preventDefault();
      void handleFilesSelected(imageFiles);
    }
  };

  const visibleHistorySessions = useMemo(
    () => (sessions ?? []).filter((s) => !s.deletedAt && !s.archived && s.messageCount > 0).slice(0, 12),
    [sessions],
  );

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
    const cleanCmd = value.trim().toLowerCase();
    setSlashQuery(null);
    setMentionQuery(null);
    setPlusMenuOpen(false);
    setContextMenuOpen(false);
    setHistoryMenuOpen(false);
    const matchedSlash = SLASH_COMMANDS.find((c) => c.command === cleanCmd);
    if (matchedSlash) {
      if (matchedSlash.command === '/foto') {
        onChange('');
        fileInputRef.current?.click();
        return;
      }
      onChange('');
      onSlashCommand(matchedSlash.command);
      return;
    }
    const wasVoice = voiceDraftReady;
    setVoiceDraftReady(false);
    onSubmit({ fromVoice: wasVoice });
  };

  const activeBadgeLabel = getCleanContextDomainLabel(selectedContext.domain);
  const activeDomainIcon: ContextOptionIconKind =
    selectedContext.domain === 'proyek' || selectedContext.domain === 'proyek_detail'
      ? 'project'
      : selectedContext.domain === 'estimator'
        ? 'estimator'
        : selectedContext.domain === 'keuangan'
          ? 'finance'
          : selectedContext.domain === 'master'
            ? 'material'
            : selectedContext.domain === 'sdm'
              ? 'hr'
              : 'general';

  return (
    <div
      data-testid="froyek-quick-chat-bar"
      style={{ colorScheme: 'light' }}
      className="relative w-full max-w-2xl rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-[0_20px_60px_-15px_rgba(15,23,42,0.22)]"
    >
      {/* Area percakapan muncul hanya setelah ada pesan agar awal klik murni 1 baris */}
      {messages.length > 0 && (
        <div className="border-b border-slate-200 bg-white rounded-t-2xl">
          <div className="flex items-center justify-between px-4 py-2 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
              <Sparkles className="h-3.5 w-3.5" />
              Asisten Froyek
            </span>
            <div className="flex items-center gap-1">
              {onNewSession && (
                <button
                  type="button"
                  data-testid="froyek-quick-new-chat-btn"
                  onClick={onNewSession}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Plus className="h-3 w-3" />
                  <span>Chat baru</span>
                </button>
              )}
              {onOpenFullWorkspace && (
                <button
                  type="button"
                  onClick={onOpenFullWorkspace}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Maximize2 className="h-3 w-3" />
                  <span className="hidden sm:inline">Layar penuh</span>
                </button>
              )}
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup chat"
                  className="grid h-7 w-7 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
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
            {messages.map((m, idx) => {
              const isUser = m.role === 'user';
              const isLastAssistant = !isUser && idx === messages.length - 1;
              return (
                <div
                  key={m.id}
                  className={cn(
                    'flex flex-col gap-1.5',
                    isUser ? 'items-end' : 'items-start',
                  )}
                >
                  {isUser ? (
                    <div className="max-w-[85%] space-y-1.5 rounded-2xl bg-emerald-600 px-3.5 py-2 text-xs text-white shadow-xs">
                      {m.attachments && m.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {m.attachments.map((att) =>
                            att.dataUrl ? (
                              <img
                                key={att.id}
                                src={att.dataUrl}
                                alt={att.name}
                                className="h-14 w-14 rounded-lg border border-white/30 object-cover"
                              />
                            ) : null,
                          )}
                        </div>
                      )}
                      <div className="whitespace-pre-wrap">{m.content}</div>
                    </div>
                  ) : (
                    <div className="w-full space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-slate-900">
                      <ChatMessageBlocks
                        messageId={m.id}
                        blocks={
                          m.blocks.length > 0
                            ? m.blocks
                            : [{ v: 1, type: 'teks', content: m.content }]
                        }
                        readOnlyMode={readOnlyMode}
                        realizationBusy={realizationBusy}
                        onNavigate={onNavigate}
                        onSendPrompt={onSendPrompt}
                        onApproveActionCard={onApproveActionCard}
                        onCancelActionCard={onCancelActionCard}
                        onScanDecision={onScanDecision}
                        onUndoGroup={onUndoGroup}
                        onEditRealizationRow={onEditRealizationRow}
                        onRealizationClarifyOption={onRealizationClarifyOption}
                        onApproveRealizationBatch={onApproveRealizationBatch}
                        onCancelRealizationBatch={onCancelRealizationBatch}
                        onUndoRealizationBatch={onUndoRealizationBatch}
                        onApproveRealizationRule={onApproveRealizationRule}
                      />
                      {isLastAssistant && m.quickReplies && m.quickReplies.length > 0 && onSendPrompt && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {m.quickReplies.map((qr) => (
                            <button
                              key={qr}
                              type="button"
                              onClick={() => onSendPrompt(qr)}
                              className="rounded-full border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-800 transition-colors"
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
            })}
          </div>
        </div>
      )}

      {/* Popup @mention */}
      {mentionQuery !== null && mentionResults.length > 0 && (
        <div
          data-testid="froyek-quick-mention-menu"
          className="absolute bottom-full left-0 right-0 mb-2 max-h-60 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl"
        >
          {mentionResults.map((item) => (
            <button
              key={`${item.tipe}:${item.id}`}
              type="button"
              onClick={() => handlePickMention(item)}
              className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs hover:bg-emerald-50"
            >
              <div className="min-w-0">
                <div className="truncate font-semibold text-slate-900">
                  {item.nama}
                </div>
                {item.subtitle && (
                  <div className="truncate text-[11px] text-slate-600">{item.subtitle}</div>
                )}
              </div>
              <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700">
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
          className="absolute bottom-full left-0 right-0 mb-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl"
        >
          {slashResults.map((cmd) => (
            <button
              key={cmd.command}
              type="button"
              onClick={() => handlePickSlash(cmd)}
              className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs hover:bg-emerald-50"
            >
              <span className="font-mono font-bold text-emerald-700">
                {cmd.command}
              </span>
              <span className="flex-1 truncate text-slate-700">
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
          className="absolute bottom-full left-2 mb-2 w-60 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl"
        >
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100"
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
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100"
          >
            <AtSign className="h-4 w-4 text-slate-600" />
            <span>Tag proyek / estimator (@)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPlusMenuOpen(false);
              handleTextChange('/');
              inputRef.current?.focus();
            }}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100"
          >
            <Slash className="h-4 w-4 text-slate-600" />
            <span>Perintah cepat (/)</span>
          </button>
          {onOpenQuickInput && (
            <button
              type="button"
              onClick={() => {
                setPlusMenuOpen(false);
                onOpenQuickInput();
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100"
            >
              <FileSpreadsheet className="h-4 w-4 text-slate-600" />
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
            setHistoryMenuOpen(false);
            setPlusMenuOpen((v) => !v);
          }}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors"
        >
          <Plus className="h-4 w-4" />
        </button>

        <textarea
          ref={inputRef}
          rows={1}
          data-testid="froyek-quick-chat-input"
          value={value}
          onChange={(e) => handleTextChange(e.target.value)}
          onPaste={handlePaste}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              submitNow();
            }
          }}
          placeholder={QUICK_CHAT_PLACEHOLDER}
          className="max-h-32 min-h-[36px] flex-1 resize-none bg-transparent py-1.5 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none"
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
              : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800',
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
              : 'bg-slate-100 text-slate-500 cursor-not-allowed',
          )}
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
        </button>
      </div>

      {/* BARIS BAWAH: Dropdown Konteks Domain (Ke Atas) + Riwayat (Ke Atas) + Layar Penuh */}
      <div className="relative flex items-center justify-between gap-2 border-t border-slate-200 px-3 py-2">
        <button
          type="button"
          data-testid="froyek-context-dropdown"
          aria-expanded={contextMenuOpen}
          onClick={() => {
            setPlusMenuOpen(false);
            setHistoryMenuOpen(false);
            setContextMenuOpen((v) => !v);
          }}
          className="inline-flex max-w-[60%] items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100 border border-slate-200 transition-colors"
        >
          {renderContextIcon(activeDomainIcon)}
          <span className="truncate">{activeBadgeLabel}</span>
          <ChevronUp
            className={cn(
              'h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform',
              contextMenuOpen ? 'rotate-180 text-emerald-700' : '',
            )}
          />
        </button>

        <div className="flex items-center gap-1">
          {onSelectHistorySession && (
            <button
              type="button"
              data-testid="froyek-quick-history-btn"
              aria-expanded={historyMenuOpen}
              onClick={() => {
                setPlusMenuOpen(false);
                setContextMenuOpen(false);
                setHistoryMenuOpen((v) => !v);
              }}
              title="Buka riwayat percakapan sebelumnya"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              <History className="h-3 w-3" />
              <span>Riwayat</span>
              <ChevronUp
                className={cn(
                  'h-3 w-3 text-slate-500 transition-transform',
                  historyMenuOpen ? 'rotate-180 text-emerald-700' : '',
                )}
              />
            </button>
          )}
          {messages.length === 0 && onOpenFullWorkspace && (
            <button
              type="button"
              onClick={onOpenFullWorkspace}
              title="Buka tampilan Chat lengkap"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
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
              className="grid h-6 w-6 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Popover Riwayat Percakapan — Membuka KE ATAS di luar kotak bar agar tidak menutupi area ketik */}
      {historyMenuOpen && onSelectHistorySession && (
        <div
          data-testid="froyek-quick-history-menu"
          className="absolute right-2 bottom-full z-40 mb-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl"
        >
          <div className="mb-1.5 flex items-center justify-between px-2 py-1">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
              Riwayat Percakapan
            </span>
            {activeSessionId && onNewSession && (
              <button
                type="button"
                onClick={() => {
                  setHistoryMenuOpen(false);
                  onNewSession();
                }}
                className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50"
              >
                <Plus className="h-3 w-3" />
                Chat baru
              </button>
            )}
          </div>
          <div className="max-h-[min(16rem,calc(100dvh-11rem))] space-y-0.5 overflow-y-auto">
            {visibleHistorySessions.map((s) => {
              const isSelected = s.id === activeSessionId;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setHistoryMenuOpen(false);
                    onSelectHistorySession(s.id);
                  }}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors',
                    isSelected
                      ? 'bg-emerald-50 text-emerald-900'
                      : 'text-slate-800 hover:bg-slate-50',
                  )}
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{s.title || 'Percakapan'}</div>
                    <div className="truncate text-[10px] text-slate-500">
                      {s.lastContext?.label ? `${s.lastContext.label} · ` : ''}
                      {s.messageCount} pesan
                    </div>
                  </div>
                  {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />}
                </button>
              );
            })}
            {visibleHistorySessions.length === 0 && (
              <div className="px-2.5 py-3 text-center text-xs text-slate-500">
                Belum ada riwayat percakapan tersimpan.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Popover Pilihan Konteks Domain — Membuka KE ATAS di luar kotak bar agar tidak menutupi area ketik */}
      {contextMenuOpen && (
        <div
          data-testid="froyek-context-menu"
          className="absolute left-2 bottom-full z-40 mb-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl"
        >
          <div className="mb-1 flex items-center justify-between px-2.5 py-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-600">
              <Briefcase className="h-3 w-3 text-emerald-600" />
              Konteks Kerja AI
            </span>
            <span className="text-[10px] text-slate-500">Gunakan @ untuk tag nama</span>
          </div>
          <div className="max-h-[min(19rem,calc(100dvh-11rem))] space-y-0.5 overflow-y-auto">
            {contextOptions.map((opt) => {
              const isSelected = getCleanContextDomainLabel(opt.descriptor.domain) === activeBadgeLabel;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onSelectContext(opt.descriptor);
                    setContextMenuOpen(false);
                  }}
                  className={cn(
                    'flex w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs transition-colors',
                    isSelected
                      ? 'bg-emerald-50 text-emerald-900'
                      : 'hover:bg-slate-50 text-slate-800',
                  )}
                >
                  <div className="flex min-w-0 items-start gap-2">
                    <span className="mt-0.5">
                      {renderContextIcon(
                        opt.icon,
                        cn(
                          'h-3.5 w-3.5 shrink-0',
                          isSelected ? 'text-emerald-700' : 'text-slate-600',
                        ),
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{opt.label}</div>
                      {opt.subtitle && (
                        <div className="truncate text-[10px] text-slate-600">{opt.subtitle}</div>
                      )}
                    </div>
                  </div>
                  {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export interface FroyekQuickChatBarProps {
  popupSessionId?: string | null;
  onPopupSessionChange?: (sessionId: string | null) => void;
  onClose: () => void;
  onExpandFullWorkspace: () => void;
  onOpenQuickInput?: () => void;
}

export function FroyekQuickChatBar({
  popupSessionId = null,
  onPopupSessionChange,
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

  const handleQuickBarNavigate = useCallback((path: string) => navigate(path), [navigate]);
  const handleQuickBarNotify = useCallback(
    (title: string, desc?: string, kind?: 'info' | 'success' | 'warn' | 'error') => {
      showToast(desc ? `${title}: ${desc}` : title, kind === 'error' ? 'error' : kind === 'success' ? 'success' : 'info');
    },
    [],
  );

  const { rawData } = useAgentOffice({
    orgId,
    tenantName: tenant?.name,
    demoActive,
    userId,
    userRole: user?.role || 'owner',
    projects,
    transactions,
    todos,
    onNavigate: handleQuickBarNavigate,
    onNotify: handleQuickBarNotify,
  });

  const sessions = useChatWorkspaceStore((s) => s.sessions);
  const messagesBySession = useChatWorkspaceStore((s) => s.messagesBySession);
  const readOnlyAiMode = useChatWorkspaceStore((s) => s.readOnlyAiMode);
  const hydrateWorkspace = useChatWorkspaceStore((s) => s.hydrateWorkspace);
  const createSession = useChatWorkspaceStore((s) => s.createSession);
  const setActiveSession = useChatWorkspaceStore((s) => s.setActiveSession);
  const appendUserMessage = useChatWorkspaceStore((s) => s.appendUserMessage);
  const appendAssistantMessage = useChatWorkspaceStore((s) => s.appendAssistantMessage);
  const updateMessage = useChatWorkspaceStore((s) => s.updateMessage);
  const updateBlockStatus = useChatWorkspaceStore((s) => s.updateBlockStatus);
  const viewerRole = ((user?.role || 'owner') as ViewerRole);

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
  const [realizationBusy, setRealizationBusy] = useState(false);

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
    useWorkspaceJsonTwinStore.getState().syncFromRuntime({
      orgId,
      orgName: tenant?.name ?? null,
      viewerRole,
      pageContext: selectedContext,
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
    viewerRole,
    selectedContext,
    location.pathname,
    location.search,
    projects,
    rawData,
    todos,
    transactions,
  ]);

  // Popup navbar selalu mulai kosong & baru sampai user mengirim pesan pertama atau membuka Riwayat
  const activeSession = useMemo(() => {
    if (!popupSessionId) return null;
    return sessions.find((s) => s.id === popupSessionId && !s.deletedAt) ?? null;
  }, [sessions, popupSessionId]);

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
    onPopupSessionChange?.(created.id);
    return created.id;
  }, [activeSession, createSession, selectedContext, onPopupSessionChange]);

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
      const priorMessages = (useChatWorkspaceStore.getState().messagesBySession[sid] ?? [])
        .slice(-8)
        .map((m) => ({ role: m.role, content: m.content }));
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
          recentMessages: priorMessages,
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

  const handleStartNewPopupChat = useCallback(() => {
    setInputText('');
    setRefs([]);
    setAttachments([]);
    onPopupSessionChange?.(null);
  }, [onPopupSessionChange]);

  const handleSelectHistorySession = useCallback(
    (sessionId: string) => {
      setActiveSession(sessionId);
      onPopupSessionChange?.(sessionId);
    },
    [setActiveSession, onPopupSessionChange],
  );

  const historySessions = useMemo(
    () =>
      sessions.map((s) => ({
        id: s.id,
        title: s.title,
        updatedAt: s.updatedAt,
        messageCount: (messagesBySession[s.id] ?? []).length,
        archived: s.archived,
        deletedAt: s.deletedAt,
        lastContext: s.initialContext ? { label: s.initialContext.label } : null,
      })),
    [sessions, messagesBySession],
  );

  const handleSlash = (cmd: SlashCommandItem['command']) => {
    if (cmd === '/baru') {
      handleStartNewPopupChat();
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
      sessions={historySessions}
      activeSessionId={activeSession?.id ?? null}
      onSelectHistorySession={handleSelectHistorySession}
      onNewSession={handleStartNewPopupChat}
      realizationBusy={realizationBusy}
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
        updateBlockStatus(
          activeSession.id,
          messageId,
          (b) => b.type === 'kartu_tindakan' && b.actionId === actionId,
          (b): ChatRichBlock => (b.type === 'kartu_tindakan' ? { ...b, status: 'dibatalkan' } : b),
        );
      }}
      onUndoGroup={(messageId, undoGroupId) => {
        if (!activeSession) return;
        void undoFixGroupAsync({
          undoGroupId,
          sessionId: activeSession.id,
          messageId,
          orgId,
          rawData,
        }).then((res) => {
          showToast(res.note, res.ok ? 'success' : 'error');
        });
      }}
      onScanDecision={(messageId, block, decision) => {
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
      }}
      onEditRealizationRow={(messageId, batchId, rowId, patch) => {
        if (!activeSession) return;
        updateBlockStatus(
          activeSession.id,
          messageId,
          (b) => b.type === 'pratinjau_realisasi' && b.batchId === batchId,
          (b): ChatRichBlock => {
            if (b.type !== 'pratinjau_realisasi') return b;
            return {
              ...b,
              preview: applyRowPatchToPreview(b.preview, rowId, patch, b.projects, b.rapItems),
            };
          },
        );
      }}
      onRealizationClarifyOption={(messageId, batchId, questionId, option) => {
        if (!activeSession) return;
        updateBlockStatus(
          activeSession.id,
          messageId,
          (b) => b.type === 'pratinjau_realisasi' && b.batchId === batchId,
          (b): ChatRichBlock => {
            if (b.type !== 'pratinjau_realisasi') return b;
            return {
              ...b,
              preview: applyClarificationOptionToPreview(
                b.preview,
                questionId,
                option,
                b.projects,
                b.rapItems,
              ),
            };
          },
        );
      }}
      onApproveRealizationBatch={(messageId, batchId) => {
        if (!activeSession) return;
        const msg = (messagesBySession[activeSession.id] ?? []).find((m) => m.id === messageId);
        const block = msg?.blocks.find((b) => b.type === 'pratinjau_realisasi' && b.batchId === batchId);
        if (!block || block.type !== 'pratinjau_realisasi') return;
        setRealizationBusy(true);
        void approveRealizationBatch({
          orgId,
          userId,
          viewerRole,
          demoActive,
          preview: block.preview,
          onlyReadyRows: true,
          ownerConfirmedIntero: true,
          readOnly: readOnlyAiMode,
        })
          .then((res) => {
            const approvedSet = new Set(res.approvedRowIds ?? []);
            updateBlockStatus(
              activeSession.id,
              messageId,
              (b) => b.type === 'pratinjau_realisasi' && b.batchId === batchId,
              (b): ChatRichBlock => {
                if (b.type !== 'pratinjau_realisasi') return b;
                if (!res.ok) return { ...b, resultNote: res.message };
                const updatedRows = b.preview.rows.map((r) =>
                  approvedSet.has(r.rowId) ? { ...r, approved: true } : r,
                );
                const remainingReady = updatedRows.filter((r) => !r.approved && r.readyToApprove).length;
                const remainingCheck = updatedRows.filter((r) => !r.approved && !r.readyToApprove).length;
                const nextStatus = remainingReady === 0 && remainingCheck === 0 ? 'tercatat' : 'sebagian_tercatat';
                return {
                  ...b,
                  preview: { ...b.preview, rows: updatedRows },
                  status: nextStatus,
                  recordedCount: (b.recordedCount ?? 0) + res.recordedCount,
                  recordedTotal: (b.recordedTotal ?? 0) + res.recordedTotal,
                  undoGroupId: res.undoGroupId ?? b.undoGroupId,
                  resultNote: res.message,
                };
              },
            );
            showToast(res.message, res.ok ? 'success' : 'error');
          })
          .finally(() => {
            setRealizationBusy(false);
          });
      }}
      onCancelRealizationBatch={(messageId, batchId) => {
        if (!activeSession) return;
        updateBlockStatus(
          activeSession.id,
          messageId,
          (b) => b.type === 'pratinjau_realisasi' && b.batchId === batchId,
          (b): ChatRichBlock =>
            b.type === 'pratinjau_realisasi'
              ? { ...b, status: 'dibatalkan', resultNote: 'Draf dibatalkan sebelum masuk database.' }
              : b,
        );
      }}
      onUndoRealizationBatch={(messageId, batchId, undoGroupId) => {
        if (!activeSession) return;
        setRealizationBusy(true);
        void undoRealizationBatch({ orgId, userId, demoActive, undoGroupId })
          .then((res) => {
            if (res.ok) {
              updateBlockStatus(
                activeSession.id,
                messageId,
                (b) => b.type === 'pratinjau_realisasi' && b.batchId === batchId,
                (b): ChatRichBlock =>
                  b.type === 'pratinjau_realisasi'
                    ? {
                        ...b,
                        status: 'diurungkan',
                        resultNote: res.message,
                        preview: {
                          ...b.preview,
                          rows: b.preview.rows.map((r) => ({ ...r, approved: false })),
                        },
                      }
                    : b,
              );
            }
            showToast(res.message, res.ok ? 'success' : 'info');
          })
          .finally(() => {
            setRealizationBusy(false);
          });
      }}
      onApproveRealizationRule={(_messageId, _batchId, rule) => {
        void approveRealizationRuleSuggestion({
          orgId,
          userId,
          demoActive,
          suggestion: rule,
        }).then((res) => {
          showToast(res.message, res.ok ? 'success' : 'info');
        });
      }}
      onSendPrompt={(prompt) => {
        void sendPrompt(prompt, [], []);
      }}
    />
  );
}
