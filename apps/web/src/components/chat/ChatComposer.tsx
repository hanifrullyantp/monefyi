import { useEffect, useMemo, useRef, useState } from 'react';
import { AtSign, ImagePlus, Loader2, Mic, MicOff, Send, Slash, X } from 'lucide-react';
import { normalizeSpokenIndonesian } from '@agent-core/realization';
import type { ChatAttachmentItem, ChatEntityRef } from '../../lib/chat/chatBlocks';
import type { PageContextDescriptor } from '../../lib/chat/pageContextRegistry';
import {
  MENTION_TYPE_LABEL,
  SLASH_COMMANDS,
  searchLocalMentions,
  searchMentionsWithOrgRls,
  type MentionSearchDataset,
  type SlashCommandItem,
} from '../../services/chatMentionSearchService';
import { cn } from '../../lib/utils';

interface BrowserSpeechRecognitionAlternative {
  transcript: string;
}
interface BrowserSpeechRecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: BrowserSpeechRecognitionAlternative;
}
interface BrowserSpeechRecognitionEvent {
  readonly resultIndex?: number;
  readonly results: ArrayLike<BrowserSpeechRecognitionResult>;
}
interface BrowserSpeechRecognitionErrorEvent {
  readonly error?: string;
}
interface BrowserSpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((ev: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type SpeechRecognitionConstructor = new () => BrowserSpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

async function compressImageFileToDataUrl(file: File, maxSide = 1280, quality = 0.78): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca berkas gambar'));
    reader.readAsDataURL(file);
  });

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return rawDataUrl;
  }

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve(rawDataUrl);
          return;
        }
        const scale = Math.min(1, maxSide / Math.max(w, h));
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve(compressed.length < rawDataUrl.length ? compressed : rawDataUrl);
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

export interface ChatComposerProps {
  value: string;
  onChange: (val: string) => void;
  refs: ChatEntityRef[];
  onRefsChange: (refs: ChatEntityRef[]) => void;
  attachments: ChatAttachmentItem[];
  onAttachmentsChange: (items: ChatAttachmentItem[]) => void;
  contextChip: PageContextDescriptor | null;
  contextChipDismissed: boolean;
  onDismissContextChip: () => void;
  dataset: MentionSearchDataset;
  demoActive: boolean;
  sending: boolean;
  readOnlyMode: boolean;
  onSubmit: (opts?: { fromVoice?: boolean }) => void;
  onSlashCommand: (cmd: SlashCommandItem['command']) => void;
}

export function ChatComposer({
  value,
  onChange,
  refs,
  onRefsChange,
  attachments,
  onAttachmentsChange,
  contextChip,
  contextChipDismissed,
  onDismissContextChip,
  dataset,
  demoActive,
  sending,
  readOnlyMode,
  onSubmit,
  onSlashCommand,
}: ChatComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const speechRef = useRef<BrowserSpeechRecognitionInstance | null>(null);
  const voicePrefixRef = useRef<string>('');
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [slashQuery, setSlashQuery] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [remoteMentions, setRemoteMentions] = useState<ChatEntityRef[] | null>(null);
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceDraftReady, setVoiceDraftReady] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);

  useEffect(() => {
    return () => {
      try {
        speechRef.current?.stop();
      } catch {
        // ignore cleanup error
      }
    };
  }, []);

  const toggleVoiceRecording = () => {
    setVoiceError(null);
    if (voiceListening) {
      try {
        speechRef.current?.stop();
      } catch {
        // ignore
      }
      setVoiceListening(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError('Browser Anda belum mendukung input suara. Silakan ketik langsung di kotak pesan.');
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = 'id-ID';
      // Continuous = true agar jeda napas saat membaca beberapa item pengeluaran tidak langsung mematikan mikrofon
      rec.continuous = true;
      rec.interimResults = true;
      voicePrefixRef.current = value.trim();

      rec.onresult = (ev: BrowserSpeechRecognitionEvent) => {
        const finalParts: string[] = [];
        const interimParts: string[] = [];
        for (let i = 0; i < ev.results.length; i += 1) {
          const r = ev.results[i];
          const t = r?.[0]?.transcript ?? '';
          if (!t.trim()) continue;
          if (r.isFinal) {
            finalParts.push(t.trim());
          } else {
            interimParts.push(t.trim());
          }
        }
        const rawFinal = finalParts.join(' ').trim();
        const normalizedFinal = rawFinal ? normalizeSpokenIndonesian(rawFinal) : '';
        const interimRaw = interimParts.join(' ').trim();
        const spokenCombined = [normalizedFinal, interimRaw].filter(Boolean).join(' ').trim();
        if (!spokenCombined) return;

        const prefix = voicePrefixRef.current;
        const nextVal = prefix ? `${prefix}\n${spokenCombined}` : spokenCombined;
        onChange(nextVal);
        setVoiceDraftReady(true);
        textareaRef.current?.focus();
      };
      rec.onerror = (ev: BrowserSpeechRecognitionErrorEvent) => {
        const code = ev?.error || 'unknown';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setVoiceError('Izin mikrofon ditolak browser. Anda tetap bisa mengetik catatan seperti biasa.');
        } else if (code === 'no-speech') {
          setVoiceError('Suara belum terdengar. Tekan tombol mikrofon untuk mencoba lagi atau ketik langsung.');
        } else {
          setVoiceError('Input suara terhenti. Silakan periksa teks di kotak ketik atau coba lagi.');
        }
        setVoiceListening(false);
      };
      rec.onend = () => {
        setVoiceListening(false);
      };

      speechRef.current = rec;
      setVoiceListening(true);
      rec.start();
    } catch {
      setVoiceListening(false);
      setVoiceError('Mikrofon tidak dapat dijalankan di perangkat ini. Silakan ketik catatan Anda.');
    }
  };

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(156, Math.max(42, el.scrollHeight))}px`;
  }, [value]);

  const localMentions = useMemo(() => {
    if (mentionQuery === null) return [];
    return searchLocalMentions(mentionQuery, dataset, 12);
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

  const groupedMentions = useMemo(() => {
    const groups = new Map<string, ChatEntityRef[]>();
    for (const item of mentionResults) {
      const label = MENTION_TYPE_LABEL[item.tipe] || item.tipe;
      groups.set(label, [...(groups.get(label) ?? []), item]);
    }
    return Array.from(groups.entries());
  }, [mentionResults]);

  const filteredSlash = useMemo(() => {
    if (slashQuery === null) return [];
    const q = slashQuery.toLowerCase();
    return SLASH_COMMANDS.filter(
      (s) => s.command.slice(1).startsWith(q) || s.label.toLowerCase().includes(q)
    );
  }, [slashQuery]);

  const handleTextChange = (next: string) => {
    onChange(next);
    if (!next.trim()) setVoiceDraftReady(false);
    const caret = textareaRef.current?.selectionStart ?? next.length;
    const before = next.slice(0, caret);

    const slashMatch = before.match(/(?:^|\s)\/([a-zA-Z0-9_-]*)$/);
    if (slashMatch) {
      setSlashQuery(slashMatch[1] ?? '');
      setMentionQuery(null);
      setActiveIndex(0);
      return;
    }

    const atMatch = before.match(/(?:^|\s)@([^\s@]{0,36})$/);
    if (atMatch) {
      setMentionQuery(atMatch[1] ?? '');
      setSlashQuery(null);
      setActiveIndex(0);
      return;
    }

    setMentionQuery(null);
    setSlashQuery(null);
  };

  const selectMention = (item: ChatEntityRef) => {
    const el = textareaRef.current;
    const caret = el?.selectionStart ?? value.length;
    const before = value.slice(0, caret);
    const after = value.slice(caret);
    const replacedBefore = before.replace(/(^|\s)@([^\s@]{0,36})$/, `$1@${item.nama} `);
    onChange(`${replacedBefore}${after}`);
    if (!refs.some((r) => r.tipe === item.tipe && r.id === item.id)) {
      onRefsChange([...refs, item]);
    }
    setMentionQuery(null);
    setTimeout(() => el?.focus(), 0);
  };

  const selectSlash = (item: SlashCommandItem) => {
    const cleaned = value.replace(/(?:^|\s)\/[a-zA-Z0-9_-]*$/, '').trim();
    onChange(cleaned);
    setSlashQuery(null);
    if (item.command === '/foto') {
      fileInputRef.current?.click();
      return;
    }
    onSlashCommand(item.command);
  };

  const handleFilesSelected = async (files: FileList | File[] | null) => {
    const arr = files ? Array.from(files) : [];
    if (arr.length === 0) return;
    const picked = arr.slice(0, 3);
    const converted: ChatAttachmentItem[] = [];
    for (const file of picked) {
      if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|gif|heic)$/i.test(file.name)) {
        continue;
      }
      try {
        const dataUrl = await compressImageFileToDataUrl(file);
        converted.push({
          id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name || `lampiran-${converted.length + 1}.jpg`,
          mimeType: 'image/jpeg',
          sizeBytes: Math.round((dataUrl.length * 3) / 4),
          dataUrl,
        });
      } catch {
        // skip unreadable file
      }
    }
    if (converted.length > 0) {
      onAttachmentsChange([...attachments, ...converted]);
    }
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

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionQuery !== null && mentionResults.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => (i + 1) % mentionResults.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => (i - 1 + mentionResults.length) % mentionResults.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const target = mentionResults[activeIndex] ?? mentionResults[0];
        if (target) selectMention(target);
        return;
      }
      if (e.key === 'Escape') {
        setMentionQuery(null);
        return;
      }
    }

    if (slashQuery !== null && filteredSlash.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => (i + 1) % filteredSlash.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => (i - 1 + filteredSlash.length) % filteredSlash.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const target = filteredSlash[activeIndex] ?? filteredSlash[0];
        if (target) selectSlash(target);
        return;
      }
      if (e.key === 'Escape') {
        setSlashQuery(null);
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!sending && (value.trim() || attachments.length > 0)) {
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
      }
    }
  };

  return (
    <div className="relative border-t border-slate-200 bg-white px-3 py-2.5 sm:px-4">
      {mentionQuery !== null && (
        <div
          data-testid="chat-mention-popover"
          role="listbox"
          aria-label="Referensi data organisasi"
          className="absolute bottom-full left-3 right-3 sm:right-auto sm:w-96 mb-2 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl z-30"
        >
          {groupedMentions.length === 0 ? (
            <div className="px-3 py-2 text-xs text-slate-600">
              Tidak ditemukan data untuk &ldquo;@{mentionQuery}&rdquo;
            </div>
          ) : (
            groupedMentions.map(([groupLabel, items]) => (
              <div key={groupLabel} className="mb-1 last:mb-0">
                <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                  {groupLabel}
                </div>
                {items.map((item) => {
                  const flatIdx = mentionResults.findIndex(
                    (x) => x.tipe === item.tipe && x.id === item.id
                  );
                  const active = flatIdx === activeIndex;
                  return (
                    <button
                      key={`${item.tipe}:${item.id}`}
                      type="button"
                      role="option"
                      aria-selected={active}
                      data-testid={`mention-item-${item.tipe}-${item.id}`}
                      onClick={() => selectMention(item)}
                      className={cn(
                        'w-full rounded-lg px-2.5 py-1.5 text-left transition-colors flex items-center justify-between gap-2',
                        active ? 'bg-emerald-50 text-slate-900' : 'hover:bg-slate-50 text-slate-900'
                      )}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold">{item.nama}</div>
                        {item.subtitle && (
                          <div className="truncate text-[10px] text-slate-600">{item.subtitle}</div>
                        )}
                      </div>
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-700 border border-slate-200">
                        @{item.tipe}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>
      )}

      {slashQuery !== null && filteredSlash.length > 0 && (
        <div
          data-testid="chat-slash-popover"
          role="listbox"
          aria-label="Perintah cepat"
          className="absolute bottom-full left-3 right-3 sm:right-auto sm:w-80 mb-2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl z-30"
        >
          {filteredSlash.map((item, idx) => (
            <button
              key={item.command}
              type="button"
              role="option"
              aria-selected={idx === activeIndex}
              data-testid={`slash-cmd-${item.command.slice(1)}`}
              onClick={() => selectSlash(item)}
              className={cn(
                'w-full rounded-lg px-2.5 py-1.5 text-left transition-colors',
                idx === activeIndex ? 'bg-emerald-50 text-slate-900' : 'hover:bg-slate-50 text-slate-900'
              )}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-700">{item.command}</span>
                <span className="text-[11px] font-medium text-slate-900">{item.label}</span>
              </div>
              <div className="text-[10px] text-slate-600">{item.description}</div>
            </button>
          ))}
        </div>
      )}

      {((contextChip?.defaultChipLabel && !contextChipDismissed) ||
        refs.length > 0 ||
        attachments.length > 0 ||
        readOnlyMode) && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          {readOnlyMode && (
            <span
              data-testid="chat-readonly-badge"
              className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800"
            >
              Mode hanya menjawab (tanpa ubah data)
            </span>
          )}

          {contextChip?.defaultChipLabel && !contextChipDismissed && (
            <span
              data-testid="chat-context-chip"
              className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800"
            >
              <span>Konteks: {contextChip.defaultChipLabel}</span>
              <button
                type="button"
                aria-label="Hapus konteks halaman"
                onClick={onDismissContextChip}
                className="rounded-full p-0.5 hover:bg-emerald-100"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}

          {refs.map((r) => (
            <span
              key={`${r.tipe}:${r.id}`}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-800"
            >
              <span>@{r.nama}</span>
              <button
                type="button"
                aria-label={`Hapus referensi ${r.nama}`}
                onClick={() =>
                  onRefsChange(refs.filter((x) => !(x.tipe === r.tipe && x.id === r.id)))
                }
                className="text-slate-500 hover:text-slate-900"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}

          {attachments.map((att) => (
            <span
              key={att.id}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-800"
            >
              <span className="max-w-[140px] truncate">{att.name}</span>
              <button
                type="button"
                aria-label={`Hapus lampiran ${att.name}`}
                onClick={() => onAttachmentsChange(attachments.filter((a) => a.id !== att.id))}
                className="text-slate-500 hover:text-slate-900"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {(voiceListening || voiceDraftReady || voiceError) && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px]">
          {voiceListening ? (
            <div data-testid="chat-voice-listening-banner" className="flex items-center gap-2 text-emerald-700 font-semibold">
              <span className="inline-block h-2 w-2 rounded-full bg-rose-500 animate-ping" />
              <span>Mendengarkan Bahasa Indonesia (terus aktif saat jeda)… Ucapkan nominal, barang & nama proyek/owner.</span>
            </div>
          ) : voiceError ? (
            <div data-testid="chat-voice-error-banner" className="text-amber-800 font-medium">
              {voiceError}
            </div>
          ) : (
            <div data-testid="chat-voice-draft-banner" className="text-slate-700">
              Hasil suara sudah ditaruh di kotak ketik. <strong className="text-slate-900">Periksa atau sunting dulu</strong>, lalu tekan Kirim.
            </div>
          )}
          {voiceListening && (
            <button
              type="button"
              onClick={toggleVoiceRecording}
              className="rounded-md bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-800 hover:bg-rose-200"
            >
              Selesai bicara
            </button>
          )}
        </div>
      )}

      <div className="flex items-end gap-2 rounded-2xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 focus-within:border-emerald-600 focus-within:bg-white transition-colors">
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
          title="Lampirkan foto nota atau lapangan"
          aria-label="Lampirkan foto"
          onClick={() => fileInputRef.current?.click()}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-xl text-slate-600 hover:bg-white hover:text-slate-900 transition-colors"
        >
          <ImagePlus className="h-4 w-4" />
        </button>

        <button
          type="button"
          title="Sebut proyek, karyawan, atau transaksi (@)"
          aria-label="Sebut data dengan @"
          onClick={() => {
            const next = value.endsWith(' ') || value.length === 0 ? `${value}@` : `${value} @`;
            handleTextChange(next);
            textareaRef.current?.focus();
          }}
          className="hidden sm:grid h-8 w-8 shrink-0 place-items-center rounded-xl text-slate-600 hover:bg-white hover:text-slate-900 transition-colors"
        >
          <AtSign className="h-4 w-4" />
        </button>

        <button
          type="button"
          title="Perintah cepat (/)"
          aria-label="Perintah cepat /"
          onClick={() => {
            const next = value.endsWith(' ') || value.length === 0 ? `${value}/` : `${value} /`;
            handleTextChange(next);
            textareaRef.current?.focus();
          }}
          className="hidden sm:grid h-8 w-8 shrink-0 place-items-center rounded-xl text-slate-600 hover:bg-white hover:text-slate-900 transition-colors"
        >
          <Slash className="h-4 w-4" />
        </button>

        <textarea
          ref={textareaRef}
          rows={1}
          data-testid="chat-composer-input"
          value={value}
          onChange={(e) => handleTextChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Tanya data, tempel catatan WA, bicara via mikrofon, atau suruh AI buka halaman/proyek…"
          onPaste={handlePaste}
          className="max-h-40 min-h-[36px] flex-1 resize-none bg-transparent py-1.5 text-[13px] text-slate-900 placeholder:text-slate-500 focus:outline-none"
        />

        <button
          type="button"
          data-testid="chat-voice-mic-btn"
          title={
            speechSupported
              ? voiceListening
                ? 'Hentikan dikte suara'
                : 'Bicara dalam Bahasa Indonesia (dikte ke kotak ketik)'
              : 'Browser belum mendukung input suara'
          }
          aria-label={voiceListening ? 'Hentikan input suara' : 'Rekam input suara Bahasa Indonesia'}
          onClick={toggleVoiceRecording}
          className={cn(
            'grid h-8 w-8 shrink-0 place-items-center rounded-xl transition-colors',
            voiceListening
              ? 'bg-rose-500 text-white animate-pulse'
              : speechSupported
                ? 'text-slate-600 hover:bg-white hover:text-emerald-700'
                : 'text-slate-400 cursor-not-allowed',
          )}
        >
          {voiceListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>

        <button
          type="button"
          data-testid="chat-composer-send"
          disabled={sending || (!value.trim() && attachments.length === 0)}
          onClick={() => {
            setSlashQuery(null);
            setMentionQuery(null);
            if (voiceListening) {
              try {
                speechRef.current?.stop();
              } catch {
                // ignore
              }
              setVoiceListening(false);
            }
            const cleanCmd = value.trim().toLowerCase();
            const matchedSlash = SLASH_COMMANDS.find((c) => c.command === cleanCmd);
            if (matchedSlash) {
              onChange('');
              onSlashCommand(matchedSlash.command);
              return;
            }
            const wasVoice = voiceDraftReady;
            setVoiceDraftReady(false);
            onSubmit({ fromVoice: wasVoice });
          }}
          aria-label="Kirim pesan"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-35 transition-opacity"
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
}
