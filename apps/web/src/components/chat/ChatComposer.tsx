import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CornerDownLeft,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  ScanSearch,
  Send,
  Sparkles,
  SquarePen,
  X,
} from 'lucide-react';
import { normalizeSpokenIndonesian } from '@agent-core/realization/dictionary';
import type { ChatEntityRef } from '../../lib/chat/chatBlocks';
import {
  MENTION_TYPE_LABEL,
  SLASH_COMMANDS,
  searchLocalMentions,
  type MentionSearchDataset,
} from '../../services/chatMentionSearchService';

export interface ComposerAttachmentItem {
  name: string;
  mimeType: string;
  dataUrl?: string;
}

interface ChatComposerProps {
  draft: string;
  onDraftChange: (text: string) => void;
  refs: ChatEntityRef[];
  onAddRef: (ref: ChatEntityRef) => void;
  onRemoveRef: (id: string) => void;
  attachments: ComposerAttachmentItem[];
  onAddAttachment: (item: ComposerAttachmentItem) => void;
  onRemoveAttachment: (index: number) => void;
  contextChipLabel?: string | null;
  onClearContextChip?: () => void;
  mentionDataset: MentionSearchDataset;
  sending: boolean;
  onSend: () => void;
  onTriggerScan: () => void;
  onTriggerQuickInput: () => void;
  onTriggerNewChat: () => void;
  pendingConflictPrompt?: string | null;
  onInsertConflictPrompt?: () => void;
  onReplaceConflictPrompt?: () => void;
  onDismissConflictPrompt?: () => void;
}

export const ChatComposer: React.FC<ChatComposerProps> = ({
  draft,
  onDraftChange,
  refs,
  onAddRef,
  onRemoveRef,
  attachments,
  onAddAttachment,
  onRemoveAttachment,
  contextChipLabel,
  onClearContextChip,
  mentionDataset,
  sending,
  onSend,
  onTriggerScan,
  onTriggerQuickInput,
  onTriggerNewChat,
  pendingConflictPrompt,
  onInsertConflictPrompt,
  onReplaceConflictPrompt,
  onDismissConflictPrompt,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const [plusOpen, setPlusOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [debouncedMentionQ, setDebouncedMentionQ] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // noop
      }
    };
  }, []);

  const toggleVoiceInput = () => {
    setVoiceNote(null);
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // noop
      }
      setListening(false);
      return;
    }

    const win = typeof window !== 'undefined' ? (window as unknown as Record<string, unknown>) : {};
    const SR = (win.SpeechRecognition || win.webkitSpeechRecognition) as
      | (new () => {
          lang: string;
          interimResults: boolean;
          continuous: boolean;
          onresult: ((ev: { results: ArrayLike<{ 0?: { transcript?: string }; isFinal?: boolean }> }) => void) | null;
          onerror: ((ev: { error?: string }) => void) | null;
          onend: (() => void) | null;
          start: () => void;
          stop: () => void;
        })
      | undefined;

    if (!SR) {
      setVoiceNote('Browser ini belum mendukung pengenal suara. Anda tetap bisa mengetik atau menempel catatan.');
      return;
    }

    try {
      const rec = new SR();
      rec.lang = 'id-ID';
      rec.interimResults = true;
      rec.continuous = false;
      const baseDraft = draft.trim();
      rec.onresult = (ev) => {
        const chunks: string[] = [];
        for (let i = 0; i < ev.results.length; i += 1) {
          const item = ev.results[i];
          const text = item?.[0]?.transcript?.trim();
          if (text) chunks.push(text);
        }
        const spokenRaw = chunks.join(' ').trim();
        if (!spokenRaw) return;
        const normalized = normalizeSpokenIndonesian(spokenRaw);
        const combined = baseDraft ? `${baseDraft}\n${normalized}` : normalized;
        onDraftChange(combined);
      };
      rec.onerror = (ev) => {
        setListening(false);
        const err = ev?.error || '';
        setVoiceNote(
          err === 'not-allowed'
            ? 'Izin mikrofon belum aktif. Aktifkan mikrofon di browser atau langsung ketik catatan Anda.'
            : 'Pengenal suara sedang tidak tersedia. Anda tetap bisa mengetik langsung.',
        );
      };
      rec.onend = () => {
        setListening(false);
      };
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      setVoiceNote('Gagal menyalakan mikrofon. Silakan ketik catatan langsung di kotak ini.');
    }
  };

  // Deteksi @mention atau /command di akhir kursor / teks
  const triggerState = useMemo(() => {
    const slashMatch = draft.match(/(?:^|\s)\/([a-z0-9_-]*)$/i);
    if (slashMatch) {
      return { type: 'slash' as const, query: slashMatch[1].toLowerCase(), rawMatch: slashMatch[0] };
    }
    const atMatch = draft.match(/(?:^|\s)@([^\s@]{0,40})$/);
    if (atMatch) {
      return { type: 'mention' as const, query: atMatch[1], rawMatch: atMatch[0] };
    }
    return null;
  }, [draft]);

  useEffect(() => {
    if (triggerState?.type !== 'mention') {
      setDebouncedMentionQ(null);
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setDebouncedMentionQ(triggerState.query);
    }, 100);
    return () => window.clearTimeout(timer);
  }, [triggerState]);

  const mentionResults = useMemo(() => {
    if (triggerState?.type !== 'mention') return [];
    const q = debouncedMentionQ ?? triggerState.query;
    return searchLocalMentions(q, mentionDataset, 8);
  }, [triggerState, debouncedMentionQ, mentionDataset]);

  const slashResults = useMemo(() => {
    if (triggerState?.type !== 'slash') return [];
    const q = triggerState.query;
    return SLASH_COMMANDS.filter(
      (c) => c.command.slice(1).includes(q) || c.label.toLowerCase().includes(q)
    );
  }, [triggerState]);

  useEffect(() => {
    setActiveIndex(0);
  }, [triggerState?.type, triggerState?.query]);

  // Auto-resize tinggi textarea hingga maks 150px
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(150, Math.max(40, el.scrollHeight))}px`;
  }, [draft]);

  const selectMention = (ref: ChatEntityRef) => {
    const stripped = draft.replace(/(?:^|\s)@[^\s@]*$/, (full) => (full.startsWith(' ') ? ' ' : ''));
    onDraftChange(stripped.trimStart());
    onAddRef(ref);
    textareaRef.current?.focus();
  };

  const selectSlash = (cmd: (typeof SLASH_COMMANDS)[number]['command']) => {
    const stripped = draft.replace(/(?:^|\s)\/[a-z0-9_-]*$/i, '').trim();
    onDraftChange(stripped);
    if (cmd === '/catat') {
      onTriggerQuickInput();
    } else if (cmd === '/scan') {
      onTriggerScan();
    } else if (cmd === '/foto') {
      fileInputRef.current?.click();
    } else if (cmd === '/baru') {
      onTriggerNewChat();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (triggerState?.type === 'mention' && mentionResults.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % mentionResults.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (prev - 1 + mentionResults.length) % mentionResults.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        selectMention(mentionResults[activeIndex] ?? mentionResults[0]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        onDraftChange(draft.replace(/@([^\s@]*)$/, '$1'));
        return;
      }
    }

    if (triggerState?.type === 'slash' && slashResults.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % slashResults.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (prev - 1 + slashResults.length) % slashResults.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        selectSlash((slashResults[activeIndex] ?? slashResults[0]).command);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        onDraftChange(draft.replace(/\/([a-z0-9_-]*)$/i, '$1'));
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if ((draft.trim() || attachments.length > 0) && !sending) {
        onSend();
      }
    }
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      onAddAttachment({
        name: file.name,
        mimeType: file.type || 'image/jpeg',
        dataUrl: typeof reader.result === 'string' ? reader.result : undefined,
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const canSend = (draft.trim().length > 0 || attachments.length > 0 || refs.length > 0) && !sending;

  return (
    <div className="relative border-t border-slate-200 bg-white px-3 pb-3 pt-2 dark:border-slate-800 dark:bg-slate-950">
      {voiceNote && (
        <div
          role="status"
          className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <span>{voiceNote}</span>
          <button type="button" onClick={() => setVoiceNote(null)} aria-label="Tutup info suara">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {listening && (
        <div
          role="status"
          className="mb-2 flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-900 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200"
        >
          <span className="h-2 w-2 animate-pulse rounded-full bg-rose-600" />
          <span>Mendengarkan bahasa Indonesia… Hasil suara masuk ke kotak ketik agar bisa dicek dulu.</span>
        </div>
      )}
      {/* Banner non-destruktif saat ada prefill tapi draf masih terisi */}
      {pendingConflictPrompt && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-100">
          <span className="truncate">Ada perintah baru dari halaman lain. Pilih tindakan untuk draf Anda:</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onInsertConflictPrompt}
              className="rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-700"
            >
              Sisipkan ke draf
            </button>
            <button
              type="button"
              onClick={onReplaceConflictPrompt}
              className="rounded-lg border border-blue-300 bg-white px-2.5 py-1 text-[11px] font-medium text-blue-800 hover:bg-blue-100 dark:border-blue-700 dark:bg-slate-900 dark:text-blue-200"
            >
              Ganti draf
            </button>
            <button
              type="button"
              onClick={onDismissConflictPrompt}
              className="rounded p-1 text-blue-700 hover:bg-blue-100 dark:text-blue-300"
              aria-label="Abaikan sisipan"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Popover @mention */}
      {triggerState?.type === 'mention' && mentionResults.length > 0 && (
        <div
          role="listbox"
          aria-label="Pilih data untuk disebut"
          className="absolute bottom-full left-3 right-3 z-30 mb-2 max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="px-2 py-1 text-[11px] font-medium text-slate-400">
            Pilih proyek, transaksi, atau karyawan:
          </div>
          {mentionResults.map((item, idx) => (
            <button
              key={`${item.tipe}-${item.id}`}
              type="button"
              role="option"
              aria-selected={idx === activeIndex}
              onClick={() => selectMention(item)}
              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs ${
                idx === activeIndex
                  ? 'bg-blue-50 text-blue-900 dark:bg-blue-950/70 dark:text-blue-100'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <div className="min-w-0">
                <div className="truncate font-medium">{item.nama}</div>
                {item.subtitle && (
                  <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">{item.subtitle}</div>
                )}
              </div>
              <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {MENTION_TYPE_LABEL[item.tipe]}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Popover /command */}
      {triggerState?.type === 'slash' && slashResults.length > 0 && (
        <div
          role="listbox"
          aria-label="Perintah cepat"
          className="absolute bottom-full left-3 right-3 z-30 mb-2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
        >
          {slashResults.map((cmd, idx) => (
            <button
              key={cmd.command}
              type="button"
              role="option"
              aria-selected={idx === activeIndex}
              onClick={() => selectSlash(cmd.command)}
              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs ${
                idx === activeIndex
                  ? 'bg-blue-50 text-blue-900 dark:bg-blue-950/70 dark:text-blue-100'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <div>
                <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">{cmd.command}</span>
                <span className="ml-2 font-medium">{cmd.label}</span>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{cmd.description}</div>
              </div>
              <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            </button>
          ))}
        </div>
      )}

      {/* Konteks & lampiran aktif sebagai chip yang dapat dihapus */}
      {(contextChipLabel || refs.length > 0 || attachments.length > 0) && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          {contextChipLabel && (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <span>{contextChipLabel}</span>
              {onClearContextChip && (
                <button
                  type="button"
                  onClick={onClearContextChip}
                  aria-label="Lepas konteks halaman"
                  className="rounded-full p-0.5 hover:bg-slate-200 dark:hover:bg-slate-700"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </span>
          )}
          {refs.map((r) => (
            <span
              key={`${r.tipe}-${r.id}`}
              className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-800 ring-1 ring-blue-200 dark:bg-blue-950/60 dark:text-blue-200 dark:ring-blue-800"
            >
              <span>@{r.nama}</span>
              <button
                type="button"
                onClick={() => onRemoveRef(r.id)}
                aria-label={`Hapus referensi ${r.nama}`}
                className="rounded-full p-0.5 hover:bg-blue-200/70 dark:hover:bg-blue-900"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          {attachments.map((att, idx) => (
            <span
              key={`${att.name}-${idx}`}
              className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800 ring-1 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200"
            >
              <Paperclip className="h-3 w-3" />
              <span className="max-w-[140px] truncate">{att.name}</span>
              <button
                type="button"
                onClick={() => onRemoveAttachment(idx)}
                aria-label={`Hapus lampiran ${att.name}`}
                className="rounded-full p-0.5 hover:bg-emerald-200/70"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Satu kotak input bersih */}
      <div className="relative flex items-end gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-1.5 focus-within:border-blue-500 focus-within:bg-white dark:border-slate-700 dark:bg-slate-900 dark:focus-within:bg-slate-900">
        <div className="relative">
          <button
            type="button"
            aria-label="Menu lampiran dan alat"
            onClick={() => setPlusOpen(!plusOpen)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-200/80 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
          </button>

          {plusOpen && (
            <div className="absolute bottom-12 left-0 z-30 w-44 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => {
                  setPlusOpen(false);
                  fileInputRef.current?.click();
                }}
                className="flex min-h-[38px] w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Camera className="h-4 w-4 text-slate-500" />
                <span>Foto / struk</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlusOpen(false);
                  onTriggerQuickInput();
                }}
                className="flex min-h-[38px] w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <SquarePen className="h-4 w-4 text-slate-500" />
                <span>Input Cepat (/catat)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlusOpen(false);
                  onTriggerScan();
                }}
                className="flex min-h-[38px] w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ScanSearch className="h-4 w-4 text-blue-600" />
                <span>Scan &amp; perbaiki</span>
              </button>
            </div>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFilePick}
          className="hidden"
          aria-hidden="true"
        />

        <textarea
          ref={textareaRef}
          rows={1}
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ketik pengeluaran, tanya AI, atau ketik / …"
          aria-label="Tulis pesan untuk AI Froyek"
          className="max-h-[150px] min-h-[40px] flex-1 resize-none bg-transparent py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
        />

        <button
          type="button"
          onClick={toggleVoiceInput}
          aria-label={listening ? 'Hentikan rekam suara' : 'Ketik dengan suara'}
          title="Ketik dengan suara (Bahasa Indonesia)"
          className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition ${
            listening
              ? 'bg-rose-100 text-rose-700 ring-1 ring-rose-300'
              : 'text-slate-600 hover:bg-slate-200/80 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={onSend}
          disabled={!canSend}
          aria-label="Kirim pesan"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800"
        >
          {sending ? <Sparkles className="h-4 w-4 animate-pulse" /> : <Send className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
};
