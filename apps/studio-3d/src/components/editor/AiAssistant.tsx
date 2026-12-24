import { useEffect, useRef, useState } from 'react';
import { Bot, Check, Mic, MicOff, RotateCcw, Send, Sparkles, Wand2, X } from 'lucide-react';
import { applyArchGatewayCommands, applyGatewayCommands, requestArchAiGateway } from '../../ai/client';
import { contextChips } from '../../ai/context';
import { executeAiWithLlmFallback } from '../../engine/ai-assistant';
import type { Command } from '../../projectdoc/commands';
import { canUndo } from '../../projectdoc/session';
import { useStore } from '../../store';
import { toast } from '../ui';
import { archContextChips, executeLocalArchAiCommand } from '../../architecture/aiArchitect';
import type { ArchCommand } from '../../architecture/commands';
import { saveActiveDealDecision } from '../../architecture/bridgeRuntime';

interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  actions?: string[];
  chips?: string[];
  tier?: string;
  lines?: string[];
  violations?: string[];
  commands?: Command[];
  archCommands?: ArchCommand[];
  archBaseRevision?: number;
  archBaseGeometryHash?: string;
}

const ARCH_QUICK_PROMPTS = [
  { label: 'Perbesar Kamar Utama', prompt: 'Perbesar kamar utama menjadi 4x4.5m' },
  { label: 'Tambah Lantai 2', prompt: 'Tambah lantai 2 dengan tangga otomatis' },
  { label: 'Atap Limasan + Kanopi', prompt: 'Ubah atap ke limasan dan pasang kanopi serta teras' },
  { label: 'Isi Furnitur Otomatis', prompt: 'Isi furnitur otomatis untuk seluruh ruangan' },
  { label: 'Optimalkan Budget 450jt', prompt: 'Optimalkan desain agar masuk budget 450 juta' },
];

const QUICK_PROMPTS = [
  { label: 'Pasang Cornice / Topi Semua', prompt: 'Aktifkan cornice / topi pada semua kabinet atas, kulkas, dan hood' },
  { label: 'Atas Putih · Bawah Oak', prompt: 'Ubah warna kabinet atas jadi putih dan kabinet bawah jadi kayu muda oak' },
  { label: 'Tinggi Plafon 260 cm', prompt: 'Ubah tinggi total kabinet menjadi 260 cm' },
  { label: 'Handle Gola + LED On', prompt: 'Ganti handle semua kabinet jadi Gola dan nyalakan semua lampu LED' },
  { label: 'Double Stack 2 Tingkat', prompt: 'Buat kabinet atas menjadi double stack 2 tingkat' },
  { label: 'Top Table Marmer Putih', prompt: 'Ganti countertop jadi marmer putih carrara' },
];

export function AiAssistant({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useStore();
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [applied, setApplied] = useState<string[]>([]);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Halo! Saya Asisten AI Desain Studio 3D. Klik elemen atau ruang di kanvas agar menjadi konteks, lalu ketik atau ucapkan perintah desain Anda.',
    },
  ]);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, open]);

  if (!open) return null;

  const isArch = s.designDomain === 'architecture' && Boolean(s.houseScene);
  const chips = isArch ? archContextChips(s.houseScene, s.selectedArchIds) : contextChips(s.items, s.selectedIds);
  const activeQuickPrompts = isArch ? ARCH_QUICK_PROMPTS : QUICK_PROMPTS;

  const startVoice = () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => { lang: string; interimResults: boolean; onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void; start: () => void };
      webkitSpeechRecognition?: new () => { lang: string; interimResults: boolean; onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void; start: () => void };
    };
    const Rec = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Rec) {
      toast('Browser ini belum mendukung voice input (Web Speech API)', 'info');
      return;
    }
    const rec = new Rec();
    rec.lang = 'id-ID';
    rec.interimResults = false;
    setListening(true);
    rec.onresult = (ev) => {
      const txt = ev.results?.[0]?.[0]?.transcript;
      if (txt) setInput((prev) => (prev ? `${prev} ${txt}` : txt));
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    rec.start();
  };

  const sendPrompt = async (promptText: string) => {
    const q = promptText.trim();
    if (!q || busy) return;
    const st = useStore.getState();
    const inArch = st.designDomain === 'architecture' && Boolean(st.houseScene);
    const sent = inArch ? archContextChips(st.houseScene, st.selectedArchIds) : contextChips(st.items, st.selectedIds);
    const userMsg: ChatMsg = { id: `u-${Date.now()}`, role: 'user', text: q, chips: sent.map((chip) => chip.label) };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setBusy(true);
    try {
      if (inArch && st.houseScene) {
        const local = executeLocalArchAiCommand(q, st.houseScene, st.selectedArchIds);
        let res: typeof local & { baseRevision?: number; baseGeometryHash?: string };
        if (local.commands.length) {
          res = { ...local, baseRevision: st.houseScene.meta.revision, baseGeometryHash: st.houseScene.meta.geometryHash };
        } else {
          try {
            const gateway = await requestArchAiGateway(q, st.houseScene, st.selectedArchIds);
            res = {
              reply: gateway.message,
              commands: gateway.archCommands ?? [],
              lines: gateway.archPreview?.lines ?? [],
              violations: gateway.archPreview?.violations ?? [],
              nextScene: st.houseScene,
              changed: false,
              baseRevision: gateway.archPreview?.baseRevision,
              baseGeometryHash: gateway.archPreview?.baseGeometryHash,
            };
          } catch (error) {
            res = { ...local, reply: error instanceof Error ? `Gateway AI arsitektur tidak tersedia: ${error.message}` : 'Gateway AI arsitektur tidak tersedia.', baseRevision: st.houseScene.meta.revision, baseGeometryHash: st.houseScene.meta.geometryHash };
          }
        }
        const botMsg: ChatMsg = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.reply,
          tier: 'AI Arsitek',
          lines: res.lines,
          violations: res.violations,
          archCommands: res.commands,
          archBaseRevision: res.baseRevision,
          archBaseGeometryHash: res.baseGeometryHash,
        };
        setMessages((prev) => [...prev, botMsg]);
        saveActiveDealDecision({ key: 'studio_ai_decision', value: `${q} -> ${res.reply}`.slice(0, 240), source: 'studio', at: new Date().toISOString() });
        return;
      }
      const res = await executeAiWithLlmFallback(q);
      const botMsg: ChatMsg = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: res.reply,
        actions: res.actionsTaken,
        tier: res.gateway?.tier,
        lines: res.gateway?.preview.lines,
        violations: res.gateway?.preview.violations,
        commands: res.gateway?.commands,
      };
      setMessages((prev) => [...prev, botMsg]);
      saveActiveDealDecision({ key: 'studio_ai_decision', value: `${q} -> ${res.reply}`.slice(0, 240), source: 'studio', at: new Date().toISOString() });
      if (res.changed) {
        toast(`AI: ${res.actionsTaken[0]}`, 'success');
      }
    } finally {
      setBusy(false);
    }
  };

  const applyPreview = (msg: ChatMsg) => {
    if (s.shareMode === 'view' || s.froyekSession.readOnly || applied.includes(msg.id)) return;
    if (msg.archCommands?.length) {
      const result = applyArchGatewayCommands(msg.archCommands, msg.archBaseRevision ?? -1, msg.archBaseGeometryHash ?? '');
      if (!result.ok) {
        toast(result.reason ?? 'Pratinjau tidak dapat diterapkan', 'error');
        return;
      }
      setApplied((prev) => [...prev, msg.id]);
      toast('Perubahan AI Arsitek diterapkan ke 3D & RAB', 'success');
      return;
    }
    if (!msg.commands?.length) return;
    if (!applyGatewayCommands(msg.commands)) return;
    setApplied((prev) => [...prev, msg.id]);
    toast('Pratinjau AI diterapkan', 'success');
  };

  return (
    <div
      className="fixed z-50 flex flex-col rounded-2xl overflow-hidden theme-transition"
      style={{
        right: 16,
        bottom: 44,
        width: 'min(390px, calc(100vw - 24px))',
        height: 'min(540px, calc(100vh - 110px))',
        background: 'var(--bg-panel)',
        border: '1px solid var(--border)',
        boxShadow: 'var(--shadow-lg)',
      }}
    >
      {/* Header */}
      <div
        className="flex items-center gap-2.5 px-3.5 py-2.5 shrink-0"
        style={{ background: 'var(--brand-primary-soft)', borderBottom: '1px solid var(--border)' }}
      >
        <div
          className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
          style={{ background: 'var(--brand-primary)', color: '#fff' }}
        >
          <Sparkles size={16} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[13.5px] font-bold flex items-center gap-1.5" style={{ fontFamily: 'var(--font-heading)' }}>
            {isArch ? 'AI Co-pilot Arsitek' : 'AI Design Assistant'}
            <span className="badge badge-ok" style={{ fontSize: 9.5, padding: '1px 6px' }}>LIVE</span>
          </div>
          <div className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
            {isArch ? 'Edit denah, ruang, atap & optimasi RAB via AI' : 'Edit desain 3D & material lewat perintah chat'}
          </div>
        </div>
        {(canUndo(s) || (isArch && s.archPast.length > 0)) && (
          <button
            type="button"
            className="icon-btn"
            style={{ width: 28, height: 28 }}
            data-tip="Undo perubahan terakhir"
            onClick={() => { s.undo(); toast('Undo perubahan terakhir', 'info'); }}
          >
            <RotateCcw size={14} />
          </button>
        )}
        <button type="button" className="icon-btn" style={{ width: 28, height: 28 }} onClick={onClose} aria-label="Tutup AI">
          <X size={16} />
        </button>
      </div>

      {/* Quick Chips */}
      <div className="px-3 py-2 flex items-center gap-1.5 overflow-x-auto shrink-0" style={{ borderBottom: '1px solid var(--border)', scrollbarWidth: 'none' }}>
        <Wand2 size={13} className="shrink-0" style={{ color: 'var(--brand-primary)' }} />
        {activeQuickPrompts.map((qp) => (
          <button
            key={qp.label}
            type="button"
            className="badge shrink-0 hover:opacity-85 transition-opacity"
            style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)', color: 'var(--text-primary)', cursor: 'pointer', fontSize: 11, padding: '3px 8px' }}
            onClick={() => void sendPrompt(qp.prompt)}
          >
            {qp.label}
          </button>
        ))}
      </div>

      {/* Chat Messages */}
      <div ref={listRef} className="flex-1 overflow-y-auto p-3 flex flex-col gap-2.5 text-[12.5px]">
        {messages.map((m) => (
          <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
            <div
              className="rounded-2xl px-3.5 py-2.5 max-w-[90%] whitespace-pre-line leading-relaxed"
              style={
                m.role === 'user'
                  ? { background: 'var(--brand-primary)', color: '#fff', borderBottomRightRadius: 4 }
                  : { background: 'var(--bg-secondary)', color: 'var(--text-primary)', border: '1px solid var(--border)', borderBottomLeftRadius: 4 }
              }
            >
              <div className="flex items-center gap-1.5 mb-1 text-[11px] font-bold opacity-75">
                {m.role === 'assistant' ? <><Bot size={12} /> 3D Intero AI</> : 'Anda'}
              </div>
              <div>{m.text.replace(/\*\*(.*?)\*\*/g, '$1')}</div>
              {!!m.chips?.length && <div className="mt-1 text-[11px] opacity-80">Konteks: {m.chips.join(', ')}</div>}
              {m.actions && m.actions.length > 0 && (
                <div className="mt-2 pt-2 flex flex-col gap-1" style={{ borderTop: '1px solid var(--border)' }}>
                  {m.actions.map((act, idx) => (
                    <div key={idx} className="flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: 'var(--brand-primary)' }}>
                      <Check size={12} className="shrink-0" />
                      <span>{act}</span>
                    </div>
                  ))}
                </div>
              )}
              {!!(m.commands?.length || m.archCommands?.length) && (
                <div className="mt-2 pt-2 flex flex-col gap-1.5" style={{ borderTop: '1px solid var(--border)' }}>
                  <div className="text-[11px] font-bold" style={{ color: 'var(--text-secondary)' }}>Pratinjau {m.tier}</div>
                  {m.lines?.map((line) => (
                    <div key={line} className="text-[11px]">{line}</div>
                  ))}
                  {m.violations?.map((line) => (
                    <div key={line} className="text-[11px]" style={{ color: 'var(--danger, #b42318)' }}>{line}</div>
                  ))}
                   {s.shareMode === 'view' || s.froyekSession.readOnly ? (
                     <div className="text-[11px]">Mode lihat tidak menerapkan perubahan.</div>
                   ) : (
                     <div className="flex gap-1.5">
                       <button
                         type="button"
                         className="btn btn-primary btn-sm self-start"
                         disabled={applied.includes(m.id)}
                         onClick={() => applyPreview(m)}
                       >
                         {applied.includes(m.id) ? 'Diterapkan' : m.archCommands?.length ? 'Terapkan ke 3D & RAB' : 'Terapkan'}
                       </button>
                       {!applied.includes(m.id) && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setApplied((prev) => [...prev, m.id])}>Urungkan</button>}
                     </div>
                   )}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="px-3 py-2 flex items-center gap-1.5 flex-wrap shrink-0" style={{ borderTop: '1px solid var(--border)' }}>
        {chips.length === 0 ? (
          <span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
            {isArch ? 'Klik ruang/dinding/pintu/atap di 3D untuk konteks.' : 'Klik kabinet di kanvas untuk menjadikannya konteks.'}
          </span>
        ) : chips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            className="badge"
            aria-label={`Lepas konteks ${chip.label}`}
            onClick={() => {
              if (isArch) s.setArchSelection(s.selectedArchIds.filter((id) => id !== chip.id));
              else s.setSelection(s.selectedIds.filter((id) => id !== chip.id));
            }}
          >
            {chip.label} <X size={11} />
          </button>
        ))}
      </div>

      {/* Input Form */}
      <form
        className="p-2.5 flex items-center gap-2 shrink-0"
        style={{ background: 'var(--bg-panel)', borderTop: '1px solid var(--border)' }}
        onSubmit={(e) => {
          e.preventDefault();
          void sendPrompt(input);
        }}
      >
        <input
          className="input flex-1 text-[12.5px]"
          style={{ height: 36 }}
          placeholder={isArch ? 'Perintah arsitek (mis: tambah lantai 2, ubah atap pelana)...' : 'Ketik perintah desain (mis: pasang cornice semua)...'}
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        {isArch && (
          <button
            type="button"
            className={`btn btn-sm shrink-0 ${listening ? 'btn-primary' : 'btn-secondary'}`}
            style={{ height: 36, width: 36, padding: 0 }}
            title="Perintah Suara (Bahasa Indonesia)"
            onClick={startVoice}
          >
            {listening ? <MicOff size={14} /> : <Mic size={14} />}
          </button>
        )}
        <button
          type="submit"
          className="btn btn-primary btn-sm shrink-0"
          style={{ height: 36, padding: '0 12px' }}
          disabled={!input.trim() || busy}
        >
          <Send size={14} />
        </button>
      </form>
    </div>
  );
}
