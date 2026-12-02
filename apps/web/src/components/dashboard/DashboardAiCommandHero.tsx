import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Loader2,
  MessageSquareText,
  Mic,
  MicOff,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useAppStore, type Project } from '../../store/appStore';
import { showToast } from '../../store/uiStore';
import { runNeverFailPipeline, type PipelineResult } from '../../lib/commandPipeline';
import { preprocessInput } from '../../lib/commandPreprocessor';
import { executeIntent } from '../../lib/intentExecutor';
import type { TaggableEntity } from '../../lib/commandTags';
import { loadWorkItems } from '../../services/workItemService';
import {
  buildContextPack,
  executeAgentAction,
  runManagerTurn,
  type AgentAction,
  type ContextPack,
  type ManagerEnv,
  type ManagerTurn,
} from '../../services/managerAgentService';
import { hasActiveKey, loadAIConfig } from '../../services/aiProviderService';
import type { Estimation } from '../../types/estimator';
import type { OrgMember } from '../../types/onboarding';
import {
  AUTONOMY_LEVEL_META,
  type AgentGovernanceState,
} from '../../lib/dashboard/agentOfficeModel';
import { StudioHeroBanner } from '../ui/StudioPrimitives';
import { cn } from '../../utils/cn';

interface SpeechRecognitionEventLike {
  results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }>;
  resultIndex: number;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type SpeechCtor = new () => SpeechRecognitionLike;

const PROMPT_EXAMPLES = [
  'Buat RAB rumah tipe 45',
  'Cari proyek aktif',
  'Catat beli semen 10 sak @ 65rb',
  'Cek absensi karyawan belum masuk & hitung gaji',
  'Briefing kondisi proyek, keuangan & HRD hari ini',
];

const QUICK_CHIPS = [
  { label: 'Buat RAB rumah tipe 45', prompt: 'Buat RAB rumah tipe 45' },
  { label: 'Cari proyek', prompt: 'Cari proyek ' },
  { label: 'Catat biaya material', prompt: 'Catat beli semen 10 sak @ 65rb' },
  { label: 'Cek absensi & gaji', prompt: 'Cek absensi karyawan belum masuk & hitung gaji' },
  { label: 'Briefing hari ini', prompt: 'Briefing kondisi proyek, keuangan & HRD hari ini' },
];

type InlineResponse =
  | {
      kind: 'search';
      query: string;
      projects: Project[];
      estimations: Estimation[];
      members: OrgMember[];
    }
  | {
      kind: 'parsed';
      engineLabel: string;
      parsed: PipelineResult;
      summary: string;
      executedMessage?: string;
    }
  | {
      kind: 'ai';
      engineLabel: string;
      reply: string;
      turn?: ManagerTurn;
      ctx?: ContextPack;
      ctaTab?: string;
      ctaLabel?: string;
    };

interface DashboardAiCommandHeroProps {
  governance: AgentGovernanceState;
  estimations: Estimation[];
  members: OrgMember[];
  absentMemberNames: string[];
  omzetLabel: string;
  onSearchProjectsFilter?: (query: string) => void;
  onOpenProject?: (projectId: string) => void;
  onNavigateTab: (tab: string) => void;
  onOpenGmModal: (prefill?: string) => void;
  onRefreshOffice: () => Promise<void>;
}

function summarizeParsedIntent(parsed: PipelineResult): string {
  const p = parsed.params || {};
  const label = parsed.intent.replace(/_/g, ' ');
  if (parsed.intent === 'record_cost') {
    const item = String(p.item || 'biaya');
    const total = Number(p.total || 0);
    return `Catat biaya: ${item}${total > 0 ? ` · Rp ${total.toLocaleString('id-ID')}` : ''}${p.projectName ? ` (${p.projectName})` : ''}`;
  }
  if (parsed.intent === 'record_income') {
    const amount = Number(p.amount || p.total || 0);
    return `Catat pemasukan${amount > 0 ? `: Rp ${amount.toLocaleString('id-ID')}` : ''}${p.projectName ? ` · ${p.projectName}` : ''}`;
  }
  if (parsed.intent === 'update_progress') {
    return `Update progres${p.workItem ? ` ${p.workItem}` : ''} → ${p.progress ?? '?'}%${p.projectName ? ` (${p.projectName})` : ''}`;
  }
  if (parsed.intent === 'create_estimation') {
    return `Siapkan draf RAB Estimator: "${String(p.title || p.need || parsed.raw)}"`;
  }
  return `Perintah terdeteksi: ${label}`;
}

export default function DashboardAiCommandHero({
  governance,
  estimations,
  members,
  absentMemberNames,
  omzetLabel,
  onSearchProjectsFilter,
  onOpenProject,
  onNavigateTab,
  onOpenGmModal,
  onRefreshOffice,
}: DashboardAiCommandHeroProps) {
  const { user, tenant, projects, isDemoMode, selectedProjectId, refreshData } = useAppStore();
  const demoActive = isDemoMode || tenant?.id === 'demo';

  const [value, setValue] = useState('');
  const [placeholderIdx, setPlaceholderIdx] = useState(0);
  const [thinking, setThinking] = useState(false);
  const [executingId, setExecutingId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState('');
  const [response, setResponse] = useState<InlineResponse | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    const t = setInterval(() => {
      setPlaceholderIdx(i => (i + 1) % PROMPT_EXAMPLES.length);
    }, 3800);
    return () => clearInterval(t);
  }, []);

  const liveProjects = useMemo(
    () => projects.filter(p => p.status !== 'archived'),
    [projects],
  );
  const activeProject = useMemo(
    () =>
      liveProjects.find(p => p.id === selectedProjectId) ||
      liveProjects.find(p => p.status === 'active') ||
      liveProjects[0] ||
      null,
    [liveProjects, selectedProjectId],
  );

  const taggables = useMemo<TaggableEntity[]>(() => {
    const projTags: TaggableEntity[] = liveProjects.map(p => ({
      type: 'project',
      id: p.id,
      name: p.name,
    }));
    const workerTags: TaggableEntity[] = members
      .map(m => m.profile?.name)
      .filter((n): n is string => Boolean(n))
      .map(name => ({ type: 'worker', name }));
    return [...projTags, ...workerTags];
  }, [liveProjects, members]);

  const toggleVoice = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: SpeechCtor;
      webkitSpeechRecognition?: SpeechCtor;
    };
    const Ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!Ctor) {
      setVoiceNote('Browser ini belum mendukung dikte suara. Ketik perintah langsung di kolom.');
      inputRef.current?.focus();
      return;
    }
    const recognition = new Ctor();
    recognition.lang = 'id-ID';
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.onresult = ev => {
      let txt = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        txt += ev.results[i][0].transcript;
      }
      setValue(txt);
      setVoiceNote('Transkrip suara siap dikirim atau diedit.');
    };
    recognition.onerror = ev => {
      setVoiceNote(
        ev.error === 'not-allowed'
          ? 'Izin mikrofon ditolak browser. Gunakan input teks.'
          : 'Suara kurang jelas. Silakan ulangi atau ketik langsung.',
      );
      setListening(false);
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
      setVoiceNote('Mendengarkan perintah suara (id-ID)...');
    } catch {
      setVoiceNote('Mikrofon tidak dapat dimulai. Gunakan input teks.');
    }
  };

  const buildDeterministicAnswer = (text: string): InlineResponse => {
    const lower = text.toLowerCase();
    const activeCount = liveProjects.filter(p => p.status === 'active').length;
    const avgProg = liveProjects.length
      ? Math.round(liveProjects.reduce((s, p) => s + (p.progress_percentage || 0), 0) / liveProjects.length)
      : 0;
    if (/absen|hrd|gaji|karyawan|kasbon/.test(lower)) {
      const absentText =
        absentMemberNames.length > 0
          ? `Belum check-in: ${absentMemberNames.join(', ')}.`
          : 'Semua anggota terjadwal sudah tercatat hadir.';
      return {
        kind: 'ai',
        engineLabel: 'Ringkasan HRD ⇄ Finance (Deterministik)',
        reply: `${absentText} Agent HRD sedang menyiapkan rekap hari kerja & potongan kasbon agar Agent Finance dapat menghitung gaji periode berjalan.`,
        ctaTab: 'hr',
        ctaLabel: 'Buka HR & Payroll',
      };
    }
    return {
      kind: 'ai',
      engineLabel: 'Ringkasan Kantor (Deterministik)',
      reply: `Terpantau ${activeCount} dari ${liveProjects.length} proyek aktif (rata-rata progres ${avgProg}%), omzet ${omzetLabel}. Gunakan parser perintah langsung (misal "catat beli semen 10 sak @ 65rb") atau buka Ruang GM dengan API Key aktif untuk eksekusi AI multi-langkah.`,
      ctaTab: 'projects',
      ctaLabel: 'Lihat Proyek',
    };
  };

  const handleSubmit = async (rawOverride?: string) => {
    const text = (rawOverride ?? value).trim();
    if (!text) {
      inputRef.current?.focus();
      return;
    }

    setVoiceNote('');
    setThinking(true);

    try {
      const lower = text.toLowerCase();

      // 1. Pencarian cepat (proyek, RAB/estimasi, karyawan)
      if (/^(?:cari|search|temukan|find)\b/i.test(text)) {
        const q = text.replace(/^(?:cari|search|temukan|find)\s*(?:proyek|project|rab|estimator|karyawan|data)?\s*/i, '').trim().toLowerCase();
        const matchedProjects = liveProjects.filter(
          p =>
            !q ||
            p.name.toLowerCase().includes(q) ||
            (p.client_name || '').toLowerCase().includes(q) ||
            (p.code || '').toLowerCase().includes(q),
        );
        const matchedEst = estimations.filter(
          e =>
            !e.deleted_at &&
            (!q ||
              e.title.toLowerCase().includes(q) ||
              e.code.toLowerCase().includes(q) ||
              (e.customer_name || '').toLowerCase().includes(q)),
        );
        const matchedMembers = members.filter(
          m =>
            !q ||
            (m.profile?.name || '').toLowerCase().includes(q) ||
            (m.position || '').toLowerCase().includes(q),
        );
        onSearchProjectsFilter?.(q);
        setResponse({
          kind: 'search',
          query: q || 'semua',
          projects: matchedProjects.slice(0, 5),
          estimations: matchedEst.slice(0, 4),
          members: matchedMembers.slice(0, 4),
        });
        return;
      }

      // 2. Perintah RAB / Estimator eksplisit
      const isRabCommand = /\b(rab|estimator|penawaran|boq|ahsp)\b/i.test(lower);
      const aiConfig = loadAIConfig();
      const aiReady = hasActiveKey(aiConfig) && !demoActive && Boolean(user && tenant);

      if (isRabCommand) {
        if (aiReady && user && tenant) {
          const env: ManagerEnv = {
            userId: user.id,
            orgId: tenant.id,
            userName: user.name,
            accessToken: '',
            projects,
            currentProject: activeProject,
            onNavigate: path => onNavigateTab(path),
            onRefreshProjects: async () => {
              await refreshData();
              await onRefreshOffice();
            },
          };
          const ctx = await buildContextPack(env);
          const turn = await runManagerTurn(ctx, [], text, aiConfig);
          setResponse({
            kind: 'ai',
            engineLabel: 'AI Pak Dimas (Estimator & GM)',
            reply: turn.reply,
            turn,
            ctx,
            ctaTab: 'estimator',
            ctaLabel: 'Buka Estimator & RAB',
          });
          return;
        }

        const parsedEst: PipelineResult = {
          intent: 'create_estimation',
          params: { title: text.replace(/^(?:buat|hitung|bikin|susun)\s*/i, '').trim() || 'RAB Baru' },
          confidence: 0.88,
          raw: text,
          source: 'rule',
          layer: 2,
          preprocessed: preprocessInput(text, taggables),
        };
        setResponse({
          kind: 'parsed',
          engineLabel: 'Parser RAB / Estimator',
          parsed: parsedEst,
          summary: summarizeParsedIntent(parsedEst),
        });
        return;
      }

      // 3. Deterministic Never-Fail Command Pipeline (Memory -> Rule -> Fuzzy -> AI Parse)
      const parsed = await runNeverFailPipeline(
        text,
        {
          orgId: tenant?.id || '',
          projects: liveProjects.map(p => ({ name: p.name, id: p.id, status: p.status })),
          work_items: [],
          current_project: activeProject?.name || null,
        },
        taggables,
      );

      if (parsed.intent !== 'unknown' && parsed.confidence >= 0.55) {
        setResponse({
          kind: 'parsed',
          engineLabel: `Engine Parser (${parsed.source.toUpperCase()})`,
          parsed,
          summary: summarizeParsedIntent(parsed),
        });
        return;
      }

      // 4. Free-form / Analisa -> AI GM Engine jika API key aktif, atau jawaban deterministik cerdas
      if (aiReady && user && tenant) {
        const env: ManagerEnv = {
          userId: user.id,
          orgId: tenant.id,
          userName: user.name,
          accessToken: '',
          projects,
          currentProject: activeProject,
          onNavigate: path => onNavigateTab(path),
          onRefreshProjects: async () => {
            await refreshData();
            await onRefreshOffice();
          },
        };
        const ctx = await buildContextPack(env);
        const turn = await runManagerTurn(ctx, [], text, aiConfig);
        setResponse({
          kind: 'ai',
          engineLabel: 'General Manager AI (Live)',
          reply: turn.reply,
          turn,
          ctx,
        });
        return;
      }

      setResponse(buildDeterministicAnswer(text));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memproses perintah', 'error');
    } finally {
      setThinking(false);
    }
  };

  const handleExecuteParsed = async (parsed: PipelineResult) => {
    if (demoActive) {
      if (parsed.intent === 'create_estimation') {
        onNavigateTab('estimator');
        return;
      }
      if (parsed.intent === 'open_project') {
        const name = String(parsed.params.projectName || '').toLowerCase();
        const found = liveProjects.find(p => p.name.toLowerCase().includes(name)) || liveProjects[0];
        if (found) onOpenProject?.(found.id);
        return;
      }
      setResponse(prev =>
        prev && prev.kind === 'parsed'
          ? { ...prev, executedMessage: `Simulasi mode demo: ${prev.summary}` }
          : prev,
      );
      showToast('Aksi parser disimulasikan pada mode demo', 'info');
      return;
    }
    if (!user?.id || !tenant?.id) return;

    setExecutingId('parsed');
    try {
      const res = await executeIntent(
        {
          intent: parsed.intent,
          params: parsed.params,
          confidence: parsed.confidence,
          raw: parsed.raw,
        },
        {
          userId: user.id,
          orgId: tenant.id,
          projects,
          currentProject: activeProject,
          workItems: [],
          onNavigate: path => {
            if (path.includes('estimator')) onNavigateTab('estimator');
            else if (path.includes('finance')) onNavigateTab('finance');
            else if (path.includes('projects/')) {
              const id = path.split('projects/')[1]?.split('?')[0];
              if (id) onOpenProject?.(id);
            }
          },
          onRefreshProjects: async () => {
            await refreshData();
            await onRefreshOffice();
          },
          loadWorkItemsForProject: loadWorkItems,
        },
      );
      showToast(res.message, res.success ? 'success' : 'error');
      if (res.success) {
        setResponse(prev =>
          prev && prev.kind === 'parsed'
            ? { ...prev, executedMessage: res.message }
            : prev,
        );
      }
    } finally {
      setExecutingId(null);
    }
  };

  const handleExecuteAiAction = async (act: AgentAction, ctx: ContextPack) => {
    if (!user || !tenant) return;
    setExecutingId(act.id);
    try {
      const env: ManagerEnv = {
        userId: user.id,
        orgId: tenant.id,
        userName: user.name,
        accessToken: '',
        projects,
        currentProject: activeProject,
        onNavigate: path => onNavigateTab(path),
        onRefreshProjects: async () => {
          await refreshData();
          await onRefreshOffice();
        },
      };
      const res = await executeAgentAction(act, ctx, env);
      showToast(res.message, res.ok ? 'success' : 'error');
      setResponse(prev =>
        prev && prev.kind === 'ai' && prev.turn
          ? {
              ...prev,
              turn: {
                ...prev.turn,
                actions: prev.turn.actions.map(a =>
                  a.id === act.id
                    ? { ...a, status: res.ok ? 'done' : 'failed', resultMessage: res.message }
                    : a,
                ),
              },
            }
          : prev,
      );
    } finally {
      setExecutingId(null);
    }
  };

  return (
    <StudioHeroBanner className="p-5 sm:p-7">
      {/* Froyek logo in architectural line-art sketch on right side */}
      <svg
        aria-hidden="true"
        viewBox="0 0 280 210"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="pointer-events-none hidden lg:block absolute right-4 top-1/2 -translate-y-1/2 h-[88%] w-[32%] text-[#C8E3CB]/35"
      >
        {/* Subtle blueprint construction axes */}
        <line x1="20" y1="105" x2="260" y2="105" strokeWidth="0.7" strokeDasharray="3 4" opacity="0.5" />
        <line x1="140" y1="16" x2="140" y2="196" strokeWidth="0.7" strokeDasharray="3 4" opacity="0.5" />
        <circle cx="140" cy="105" r="76" strokeWidth="0.75" strokeDasharray="2 5" opacity="0.45" />
        {/* Official Froyek Isometric House Mark scaled cleanly as sketch */}
        <g transform="translate(56, 22) scale(4.2)" strokeWidth="0.7">
          <path d="m6 18 14-10 14 10-14 8z" />
          <path d="M9 20.1v9.2l11 6.1 11-6.1v-9.2" />
          <path d="M20 26v9.4" />
          <path d="M13.7 17l6.3-4.4 6.3 4.4" />
          <path d="M16 24v5.1l-3.2-1.8v-5.1" />
        </g>
        {/* Sketch dimension ticks */}
        <path d="M72 184h136M72 180v8M208 180v8" strokeWidth="0.8" opacity="0.55" />
      </svg>

      <div className="relative z-10 max-w-4xl space-y-4">
        {/* Top Meta Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold tracking-[0.15em] uppercase text-[#C5E3CE]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>ASISTEN KANTOR FROYEK · AI &amp; PARSER</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/12 border border-white/20 text-[10.5px] font-bold text-white">
              <span
                className={cn(
                  'w-2 h-2 rounded-full',
                  governance.killSwitch ? 'bg-slate-300' : 'bg-[#34D399]',
                )}
              />
              {governance.killSwitch
                ? 'Agen Dijeda'
                : `3 Agen Aktif · ${AUTONOMY_LEVEL_META[governance.autonomy].short}`}
            </span>

            <button
              type="button"
              onClick={() => onOpenGmModal(value.trim() || undefined)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/14 hover:bg-white/22 border border-white/25 text-[11px] font-bold text-white transition-colors"
            >
              <span>Ruang Diskusi GM</span>
              <span className="hidden sm:inline text-[9.5px] px-1.5 py-0.5 rounded bg-black/20">
                ⌘K
              </span>
            </button>
          </div>
        </div>

        {/* Hero Title matching RAB home aesthetic */}
        <div>
          <h1 className="text-[26px] sm:text-[34px] font-bold tracking-[-0.04em] leading-[1.14] text-white">
            Mulai dari satu perintah.
          </h1>
          <p className="mt-1.5 text-[12.5px] sm:text-[13.5px] text-[#DBECDF] max-w-2xl leading-relaxed">
            Cari proyek, buat RAB/Estimator, catat biaya, atau koordinasikan pekerjaan antar-agen PM, Finance &amp; HRD.
          </p>
        </div>

        {/* Command Bar (White Input Capsule like RAB Home) */}
        <form
          onSubmit={e => {
            e.preventDefault();
            void handleSubmit();
          }}
          className="max-w-3xl"
        >
          <label htmlFor="dashboard-ai-command" className="sr-only">
            Perintah AI atau pencarian Froyek
          </label>
          <div className="flex items-center gap-2 rounded-[12px] bg-white border border-[#EBF4ED] p-1.5 pl-3.5 shadow-[0_4px_14px_rgba(0,42,33,0.22)] focus-within:ring-4 focus-within:ring-[#B6E3C6]/40">
            <MessageSquareText className="w-5 h-5 text-[#8A9B91] shrink-0 hidden sm:block" />
            <input
              ref={inputRef}
              id="dashboard-ai-command"
              autoComplete="off"
              value={value}
              onChange={e => {
                setValue(e.target.value);
                if (!e.target.value.trim()) {
                  setResponse(null);
                  onSearchProjectsFilter?.('');
                }
              }}
              placeholder={`${PROMPT_EXAMPLES[placeholderIdx]}…`}
              className="min-w-0 flex-1 h-10 bg-transparent text-[13.5px] font-medium text-[#162B23] placeholder:text-[#839189] outline-none"
            />
            {value && (
              <button
                type="button"
                onClick={() => {
                  setValue('');
                  setResponse(null);
                  onSearchProjectsFilter?.('');
                  inputRef.current?.focus();
                }}
                aria-label="Bersihkan perintah"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8A99A6] hover:bg-[#F4F7F5]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={toggleVoice}
              aria-label={listening ? 'Hentikan dikte suara' : 'Dikte perintah suara'}
              aria-pressed={listening}
              className={cn(
                'w-11 h-11 shrink-0 rounded-[9px] flex items-center justify-center transition-colors',
                listening
                  ? 'bg-[#EAF7F1] text-[#0D6B50]'
                  : 'text-[#65796B] hover:bg-[#ECF3EE]',
              )}
            >
              {listening ? <MicOff className="w-4.5 h-4.5" /> : <Mic className="w-4.5 h-4.5" />}
            </button>
            <button
              type="submit"
              disabled={thinking}
              aria-label="Jalankan perintah"
              className="w-11 h-11 shrink-0 rounded-[9px] bg-[#137653] hover:bg-[#094C35] text-white flex items-center justify-center transition-colors disabled:opacity-60"
            >
              {thinking ? (
                <Loader2 className="w-4.5 h-4.5 animate-spin" />
              ) : (
                <ArrowRight className="w-5 h-5" />
              )}
            </button>
          </div>

          {/* Example Prompts */}
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
            <span className="text-[#C0DEC9] font-semibold">Coba</span>
            {QUICK_CHIPS.map((chip, idx) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => {
                  setValue(chip.prompt);
                  if (chip.label === 'Cari proyek') {
                    inputRef.current?.focus();
                  } else {
                    void handleSubmit(chip.prompt);
                  }
                }}
                className="inline-flex items-center gap-1 text-[#E6F2E7] hover:text-white hover:underline underline-offset-4 font-medium py-1"
              >
                {idx > 0 && (
                  <span className="hidden sm:inline-block h-2.5 w-px bg-[#A1C9B2]/40 mr-2" />
                )}
                <span>{chip.label}</span>
                <ArrowUpRight className="w-3 h-3 opacity-80" />
              </button>
            ))}
          </div>

          {voiceNote && (
            <p className="mt-1.5 text-[11px] font-medium text-[#C5E3CE]" role="status">
              ● {voiceNote}
            </p>
          )}
        </form>

        {/* Inline Engine Response Card */}
        {response && (
          <div className="max-w-3xl rounded-[14px] border border-white/25 bg-white text-[#0F172A] p-3.5 shadow-lg space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#157F5F]">
                <Sparkles className="w-3 h-3" />
                {response.kind === 'search'
                  ? `Hasil Pencarian: "${response.query}"`
                  : response.engineLabel}
              </span>
              <button
                type="button"
                onClick={() => setResponse(null)}
                aria-label="Tutup hasil perintah"
                className="text-[#8A99A6] hover:text-[#162B23]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {response.kind === 'search' && (
              <div className="space-y-2 text-[12px]">
                {response.projects.length === 0 &&
                response.estimations.length === 0 &&
                response.members.length === 0 ? (
                  <p className="text-[#5B6B7A]">Tidak ditemukan proyek, RAB, atau anggota yang cocok.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {response.projects.map(p => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onOpenProject?.(p.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EAF7F1] border border-[#A7D7C6] text-[#0D6B50] font-bold hover:bg-[#DCF3E9]"
                      >
                        <Search className="w-3 h-3" />
                        <span>Proyek: {p.name}</span>
                      </button>
                    ))}
                    {response.estimations.map(e => (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => onNavigateTab('estimator')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F5F3FF] border border-[#DDD6FE] text-[#6D28D9] font-bold"
                      >
                        <span>RAB: {e.title}</span>
                      </button>
                    ))}
                    {response.members.map(m => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onNavigateTab('hr')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F8FAF9] border border-[#E5EAE8] text-[#162B23] font-semibold"
                      >
                        <span>Tim: {m.profile?.name || m.position || 'Anggota'}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {response.kind === 'parsed' && (
              <div className="space-y-2">
                <p className="text-[12.5px] font-bold text-[#162B23]">{response.summary}</p>
                {response.executedMessage ? (
                  <div className="inline-flex items-center gap-1.5 text-[11.5px] font-bold text-[#047857] bg-[#ECFDF5] border border-[#BBF7D0] px-3 py-1.5 rounded-xl">
                    <Check className="w-3.5 h-3.5" />
                    <span>{response.executedMessage}</span>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={executingId === 'parsed'}
                      onClick={() => void handleExecuteParsed(response.parsed)}
                      className="px-3.5 py-2 rounded-xl bg-[#157F5F] hover:bg-[#11694F] text-white text-[11.5px] font-bold disabled:opacity-60"
                    >
                      {executingId === 'parsed'
                        ? 'Menjalankan...'
                        : response.parsed.intent === 'create_estimation'
                          ? 'Buka Estimator & Buat RAB →'
                          : 'Eksekusi Sekarang'}
                    </button>
                    {response.parsed.intent === 'create_estimation' && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab('rab')}
                        className="px-3 py-2 rounded-xl border border-[#E5EAE8] text-[#162B23] text-[11.5px] font-semibold hover:bg-[#F8FAF9]"
                      >
                        Buka Studio RAB &amp; 3D
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenGmModal(response.parsed.raw)}
                      className="px-3 py-2 rounded-xl border border-[#E5EAE8] text-[#5B6B7A] text-[11.5px] font-semibold hover:text-[#162B23]"
                    >
                      Lanjutkan di Ruang GM
                    </button>
                  </div>
                )}
              </div>
            )}

            {response.kind === 'ai' && (
              <div className="space-y-2">
                <p className="text-[12.5px] text-[#1E293B] leading-relaxed whitespace-pre-wrap">
                  {response.reply}
                </p>
                {response.turn?.actions && response.turn.actions.length > 0 && response.ctx && (
                  <div className="space-y-1.5 pt-1">
                    {response.turn.actions.map(act => (
                      <div
                        key={act.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] px-3 py-2 text-[11.5px]"
                      >
                        <span className="font-semibold text-[#162B23]">{act.summary}</span>
                        {act.status === 'done' ? (
                          <span className="font-bold text-[#047857]">✓ Selesai</span>
                        ) : (
                          <button
                            type="button"
                            disabled={executingId === act.id}
                            onClick={() => void handleExecuteAiAction(act, response.ctx!)}
                            className="px-2.5 py-1 rounded-lg bg-[#157F5F] text-white font-bold text-[11px]"
                          >
                            {executingId === act.id ? 'Proses...' : 'Setujui & Eksekusi'}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap gap-2 pt-0.5">
                  {response.ctaTab && response.ctaLabel && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab(response.ctaTab!)}
                      className="px-3 py-1.5 rounded-xl bg-[#EAF7F1] border border-[#A7D7C6] text-[#0D6B50] text-[11.5px] font-bold"
                    >
                      {response.ctaLabel} →
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenGmModal(value.trim() || undefined)}
                    className="px-3 py-1.5 rounded-xl border border-[#E5EAE8] text-[#162B23] text-[11.5px] font-semibold hover:bg-[#F8FAF9]"
                  >
                    Diskusi Lebih Lanjut di Ruang GM
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </StudioHeroBanner>
  );
}

