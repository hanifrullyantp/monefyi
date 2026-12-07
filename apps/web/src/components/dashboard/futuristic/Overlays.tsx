import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCheck,
  CheckCircle2,
  CircleDot,
  ClipboardList,
  Copy,
  CornerRightUp,
  Gauge,
  Info,
  KeyRound,
  Loader2,
  Lock,
  MessageCircle,
  RefreshCw,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import {
  AUTONOMY_LEVELS,
  REJECT_REASONS,
  type Agent,
  type AgentId,
  type Autonomy,
  type Decision,
  type Report,
} from '../../../lib/dashboard/futuristicAdapter';
import {
  callUnifiedAI,
  getActiveModel,
  hasActiveKey,
  loadAIConfig,
  saveAIConfig,
  testAIConnection,
  type AIProviderId,
} from '../../../services/aiProviderService';
import { cn } from '../../../utils/cn';
import {
  AgentAvatar,
  Chip,
  CloseButton,
  DeltaChip,
  ModalShell,
  ProgressBar,
  Ring,
  Segmented,
  Spark,
  Toggle,
} from './primitives';

export type ToastKind = 'success' | 'info' | 'warn' | 'error';
export interface ToastItem {
  id: number;
  title: string;
  desc?: string;
  kind: ToastKind;
}

const TOAST_STYLE: Record<ToastKind, { color: string; icon: typeof Check }> = {
  success: { color: '#10b981', icon: CheckCircle2 },
  info: { color: '#7cc9f2', icon: Info },
  warn: { color: '#f7b955', icon: AlertTriangle },
  error: { color: '#ff8181', icon: AlertTriangle },
};

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}) {
  return (
    <div className="pointer-events-none fixed inset-x-3 bottom-[76px] z-[120] flex flex-col items-stretch gap-2 md:inset-x-auto md:bottom-5 md:right-5 md:w-[340px]">
      {toasts.map((t) => {
        const meta = TOAST_STYLE[t.kind];
        const Icon = meta.icon;
        return (
          <div
            key={t.id}
            role="status"
            className="panel sheet-up pointer-events-auto flex items-start gap-2.5 overflow-hidden p-3 pr-2.5 shadow-2xl"
            style={{ borderColor: `${meta.color}35` }}
          >
            <span
              className="mt-[1px] grid h-6 w-6 shrink-0 place-items-center rounded-md"
              style={{ background: `${meta.color}14`, color: meta.color }}
            >
              <Icon size={13} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[11.5px] font-medium leading-snug text-bone">
                {t.title}
              </p>
              {t.desc && (
                <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
                  {t.desc}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Tutup notifikasi"
              className="grid h-5 w-5 shrink-0 place-items-center rounded text-muted hover:text-bone"
            >
              <X size={11} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export type DrawerTab = 'rencana' | 'proses' | 'realisasi' | 'analisa';

const DRAWER_TABS: { id: DrawerTab; num: string; label: string; full: string }[] = [
  { id: 'rencana', num: '00', label: 'Rencana', full: 'Rencana · Kanban Kerja' },
  { id: 'proses', num: '01', label: 'Proses', full: 'Proses & Jejak SOP' },
  { id: 'realisasi', num: '02', label: 'Realisasi', full: 'Planning vs Realisasi' },
  { id: 'analisa', num: '03', label: 'Analisa', full: 'Analisa & Kendali' },
];

const KANBAN_COLS = [
  { key: 'planning', title: 'Planning' },
  { key: 'proses', title: 'Proses' },
  { key: 'realisasi', title: 'Realisasi' },
  { key: 'laporan', title: 'Laporan' },
  { key: 'analisa', title: 'Analisa' },
] as const;

const TONE: Record<string, string> = {
  emerald: '#10b981',
  amber: '#f7b955',
  rose: '#ff8181',
  sky: '#7cc9f2',
};

export function AgentDrawer({
  agent,
  runtime,
  systemActive,
  tab,
  onTab,
  onClose,
  decision,
  onApprove,
  onReject,
  onCommand,
  onToggleOnline,
  onChangeAutonomy,
  onOpenModule,
}: {
  agent: Agent;
  runtime: { online: boolean; autonomy: Autonomy };
  systemActive: boolean;
  tab: DrawerTab;
  onTab: (t: DrawerTab) => void;
  onClose: () => void;
  decision?: Decision;
  onApprove: (id: string) => void;
  onReject: (id: string, reason: string) => void;
  onCommand: (id: AgentId) => void;
  onToggleOnline: (id: AgentId, online: boolean) => void;
  onChangeAutonomy: (autonomy: Autonomy) => void;
  onOpenModule: (moduleTab: string) => void;
}) {
  const [denying, setDenying] = useState(false);
  const [reason, setReason] = useState(REJECT_REASONS[0]);
  const [mobileStageFilter, setMobileStageFilter] = useState<
    'all' | (typeof KANBAN_COLS)[number]['key']
  >('all');
  const active = runtime.online && systemActive;
  const doneCount = agent.timeline.filter((s) => s.status === 'done').length;
  const currentTab: DrawerTab = tab;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[80] flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`Laporan proses ${agent.name}`}
    >
      <button
        type="button"
        className="fade-in absolute inset-0 cursor-default bg-[var(--scrim)] backdrop-blur-[2px]"
        onClick={onClose}
        aria-label="Tutup laporan proses"
      />
      <aside className="drawer-in relative flex h-full w-full max-w-full flex-col overflow-hidden border-l border-line bg-ink shadow-[-24px_0_70px_-24px_rgba(15,23,42,0.35)] md:max-w-[600px]">
        {/* identity */}
        <div className="relative z-10 shrink-0 border-b border-line/70 bg-panel px-3.5 pb-0 pt-3.5 sm:px-5 sm:pt-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              <span
                className="grid h-5 w-5 shrink-0 place-items-center rounded border"
                style={{
                  borderColor: `${agent.accent}40`,
                  background: `${agent.accent}12`,
                }}
              >
                <CircleDot size={10} style={{ color: agent.accent }} />
              </span>
              <span className="truncate font-mono text-[10.5px] uppercase tracking-[0.12em] text-muted sm:text-[11px] sm:tracking-[0.16em]">
                Proses agen
              </span>
              <Chip color={active ? '#10b981' : '#f7b955'}>
                <span
                  className="h-1 w-1 rounded-full"
                  style={{ background: active ? '#10b981' : '#f7b955' }}
                />
                {!systemActive ? 'dijeda' : active ? 'live' : 'dijeda'}
              </Chip>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <Toggle
                on={runtime.online}
                onChange={(v) => onToggleOnline(agent.id, v)}
                label={`Aktifkan ${agent.name}`}
              />
              <CloseButton onClose={onClose} label="Tutup laporan proses" />
            </div>
          </div>

          <div className="mt-3 flex items-start gap-2.5 sm:gap-3">
            <AgentAvatar agent={agent} size={44} muted={!active} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h2 className="text-[16px] font-medium tracking-[-0.02em] text-bone sm:text-[17px]">
                  {agent.name}
                </h2>
                <span
                  className="num inline-flex items-center rounded-full border border-line bg-[var(--wash)] px-2 py-0.5 font-mono text-[10.5px] font-semibold sm:hidden"
                  style={{ color: agent.accent }}
                >
                  {agent.progress}%
                </span>
                {decision && <Chip color="#f7b955">1 persetujuan</Chip>}
              </div>
              <p className="mt-0.5 text-[11px] leading-snug text-mist">
                {agent.role} <span className="mx-1 text-line">/</span>{' '}
                <span className="text-muted">{agent.field}</span>
              </p>
            </div>
            <div className="hidden shrink-0 sm:block">
              <Ring value={agent.progress} color={agent.accent} size={50} stroke={3.5}>
                <span className="num font-mono text-[11px] text-bone">
                  {agent.progress}%
                </span>
              </Ring>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-1.5 divide-x divide-line/50 border-t border-line/50 py-2.5">
            {agent.stats.map((s) => (
              <div key={s.label} className="min-w-0 px-1.5 first:pl-0 sm:px-2">
                <div className="font-mono text-[10px] uppercase leading-tight tracking-[0.05em] text-muted sm:text-[11px] sm:tracking-[0.08em]">
                  {s.label}
                </div>
                <div className="num mt-0.5 break-words text-[12px] font-semibold leading-snug text-bone">
                  {s.value}
                </div>
              </div>
            ))}
          </div>

          <div className="-mb-px grid grid-cols-4 sm:flex sm:overflow-x-auto no-scrollbar">
            {DRAWER_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onTab(t.id)}
                aria-pressed={currentTab === t.id}
                className={cn(
                  'relative flex min-w-0 items-center justify-center gap-1 border-b-2 px-1.5 py-2.5 transition-colors sm:shrink-0 sm:justify-start sm:gap-1.5 sm:px-3',
                  currentTab === t.id
                    ? 'border-emerald text-bone'
                    : 'border-transparent text-muted hover:text-mist',
                )}
              >
                <span
                  className={cn(
                    'hidden font-mono text-[11px] sm:inline',
                    currentTab === t.id ? 'text-emerald' : 'text-muted',
                  )}
                >
                  {t.num}
                </span>
                <span
                  className="truncate text-[11.5px] font-medium sm:text-[12px]"
                  title={t.full}
                >
                  {t.label}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* content */}
        <div className="relative flex-1 overflow-y-auto overflow-x-hidden overscroll-contain p-3.5 sm:p-5">
          {currentTab === 'proses' && (
            <div className="fade-in">
              <div className="panel-flat mb-4 flex items-center gap-3 p-3">
                <span
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border"
                  style={{
                    borderColor: `${agent.accent}30`,
                    background: `${agent.accent}0f`,
                  }}
                >
                  <Activity size={14} style={{ color: agent.accent }} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.1em] text-muted">
                    fokus saat ini <span className="text-line">/</span>{' '}
                    <span style={{ color: agent.accent }}>{agent.phase}</span>
                  </div>
                  <p className="mt-0.5 break-words text-[11.5px] leading-snug text-bone">
                    {agent.focus}
                  </p>
                  <ProgressBar
                    value={agent.progress}
                    color={agent.accent}
                    height={3}
                    className="mt-2"
                  />
                </div>
                <span
                  className="num shrink-0 font-mono text-[11px]"
                  style={{ color: agent.accent }}
                >
                  {agent.progress}%
                </span>
              </div>

              <div className="mb-2.5 flex items-center justify-between">
                <span className="mono-label text-[11px]">
                  Timeline kerja · jejak SOP
                </span>
                <span className="font-mono text-[11px] uppercase tracking-wide text-muted">
                  {doneCount}/{agent.timeline.length} langkah · {agent.lastActive}
                </span>
              </div>

              <div className="relative">
                <div
                  className="absolute bottom-3 left-[12px] top-3 w-px bg-line/80"
                  aria-hidden
                />
                {agent.timeline.map((step, i) => {
                  const isDone = step.status === 'done';
                  const isActive = step.status === 'active';
                  const isWaiting = step.status === 'waiting';
                  const color = isDone
                    ? '#6fe6c0'
                    : isActive
                      ? agent.accent
                      : isWaiting
                        ? '#f7b955'
                        : '#ff8181';
                  return (
                    <div
                      key={`${step.title}-${i}`}
                      className="relative flex gap-3 pb-3 last:pb-0"
                    >
                      <span
                        className="relative z-10 mt-1 grid h-[25px] w-[25px] shrink-0 place-items-center rounded-full border-2 bg-ink"
                        style={{ borderColor: `${color}55`, color }}
                      >
                        {isDone ? (
                          <Check size={10} strokeWidth={2.5} />
                        ) : isActive ? (
                          <Activity size={10} />
                        ) : isWaiting ? (
                          <Lock size={9} />
                        ) : (
                          <AlertTriangle size={9} />
                        )}
                        {isActive && (
                          <span
                            className="ring-pulse absolute inset-0 rounded-full border"
                            style={{ borderColor: color }}
                          />
                        )}
                      </span>
                      <div
                        className={cn(
                          'min-w-0 flex-1 rounded-xl border p-2.5 transition-colors',
                          isWaiting
                            ? 'border-amber/25 bg-amber/[0.045]'
                            : 'border-line/70 bg-[var(--lift)]',
                        )}
                      >
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <h4 className="text-[11.5px] font-medium text-bone">
                            {step.title}
                          </h4>
                          <span className="ml-auto font-mono text-[11px] text-muted">
                            {step.time}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <span
                            className="font-mono text-[11px] uppercase tracking-[0.08em]"
                            style={{ color }}
                          >
                            {isDone
                              ? 'selesai'
                              : isActive
                                ? 'berjalan'
                                : isWaiting
                                  ? decision
                                    ? 'menunggu persetujuan Anda'
                                    : 'telah ditinjau'
                                  : 'perhatian'}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-mist/90">
                          {step.detail}
                        </p>
                        {step.sop && (
                          <div
                            className={cn(
                              'mt-1.5 flex items-start gap-1.5 rounded-md px-1.5 py-1',
                              isWaiting ? 'bg-amber/[0.07]' : 'bg-[var(--wash)]',
                            )}
                          >
                            <ShieldCheck
                              size={9}
                              className={cn(
                                'mt-[1px] shrink-0',
                                isWaiting ? 'text-amber' : 'text-muted',
                              )}
                            />
                            <p
                              className={cn(
                                'text-[11px] leading-relaxed',
                                isWaiting ? 'text-mist' : 'text-muted',
                              )}
                            >
                              {step.sop}
                            </p>
                          </div>
                        )}
                        {isWaiting && decision && (
                          <div className="fade-in mt-2">
                            {!denying ? (
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => onApprove(decision.id)}
                                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-md bg-emerald px-2 py-1.5 text-[11px] font-medium text-on-accent hover:bg-[#34d399]"
                                >
                                  <Check size={10} strokeWidth={2.6} /> Setujui &
                                  eksekusi
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDenying(true)}
                                  className="rounded-md border border-line px-2.5 py-1.5 text-[11px] text-mist hover:border-rose/35 hover:text-rose"
                                >
                                  Tolak
                                </button>
                              </div>
                            ) : (
                              <div className="rounded-lg border border-rose/20 bg-rose/[0.035] p-2">
                                <div className="flex items-center justify-between">
                                  <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-rose">
                                    Alasan penolakan
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setDenying(false)}
                                    aria-label="Batal"
                                    className="text-muted hover:text-bone"
                                  >
                                    <X size={10} />
                                  </button>
                                </div>
                                <select
                                  value={reason}
                                  onChange={(e) => setReason(e.target.value)}
                                  aria-label="Alasan penolakan"
                                  className="mt-1 w-full appearance-none rounded-md border border-line bg-panel px-2 py-1.5 text-[11px] text-mist outline-none"
                                >
                                  {REJECT_REASONS.map((r) => (
                                    <option key={r}>{r}</option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onReject(decision.id, reason);
                                    setDenying(false);
                                  }}
                                  className="mt-1.5 w-full rounded-md border border-rose/30 bg-rose/10 py-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-rose"
                                >
                                  Kirim & catat ke SOP
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                        {isWaiting && !decision && (
                          <div className="mt-1.5 flex items-center gap-1.5 rounded-md bg-emerald/[0.05] px-1.5 py-1">
                            <CheckCheck size={9} className="text-emerald" />
                            <span className="text-[11px] text-emerald/90">
                              Keputusan sudah diproses dan tercatat di jejak audit.
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {currentTab === 'realisasi' && (
            <div className="fade-in space-y-3">
              <div className="flex items-end justify-between gap-2">
                <div>
                  <span className="mono-label text-[11px]">Komparasi lapangan</span>
                  <h3 className="mt-1 text-[13px] font-medium text-bone">
                    Planning vs realisasi
                  </h3>
                </div>
                <span className="font-mono text-[11px] uppercase tracking-wide text-muted">
                  live sync
                </span>
              </div>

              {/* Mobile stacked comparison cards (< sm) — anti-potong */}
              <div className="space-y-2 sm:hidden">
                {agent.compare.map((row) => (
                  <div
                    key={`${row.code}-${row.project}-m`}
                    className="panel-flat space-y-2 p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-[12.5px] font-semibold leading-snug text-bone break-words">
                          {row.project}
                        </div>
                        <div className="mt-0.5 font-mono text-[10.5px] text-muted">
                          {row.code}
                        </div>
                      </div>
                      <span
                        className={cn(
                          'shrink-0 rounded px-1.5 py-0.5 font-mono text-[10.5px] uppercase tracking-[0.04em]',
                          row.status === 'aman'
                            ? 'bg-emerald/10 text-emerald/90'
                            : row.status === 'waspada'
                              ? 'bg-amber/10 text-amber'
                              : 'bg-rose/10 text-rose',
                        )}
                      >
                        {row.status}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 border-t border-line/50 pt-2 text-[11px]">
                      <div className="min-w-0">
                        <div className="font-mono text-[10px] uppercase text-muted">Plan</div>
                        <div className="num font-mono font-medium text-mist break-words">{row.plan}</div>
                      </div>
                      <div className="min-w-0">
                        <div className="font-mono text-[10px] uppercase text-muted">Realisasi</div>
                        <div className="num font-mono font-semibold text-bone break-words">{row.real}</div>
                      </div>
                      <div className="min-w-0">
                        <div className="font-mono text-[10px] uppercase text-muted">Selisih</div>
                        <div className="mt-0.5">
                          <DeltaChip
                            value={`${row.delta > 0 ? '+' : ''}${row.delta}%`}
                            tone={row.delta >= 0 ? 'up' : 'down'}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop comparison table (>= sm) */}
              <div className="panel-flat hidden overflow-hidden sm:block">
                <div className="overflow-x-auto no-scrollbar">
                  <table className="w-full min-w-[420px] border-collapse text-left">
                    <thead>
                      <tr className="border-b border-line/70">
                        {['Proyek / Item', 'Plan', 'Realisasi', 'Δ'].map((h) => (
                          <th
                            key={h}
                            className="px-2.5 py-2 font-mono text-[11px] font-normal uppercase tracking-[0.08em] text-muted"
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {agent.compare.map((row) => (
                        <tr
                          key={`${row.code}-${row.project}`}
                          className="border-b border-line/40 last:border-0"
                        >
                          <td className="px-2.5 py-2.5">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-[11px] text-mist">
                                {row.project}
                              </span>
                              <span className="shrink-0 font-mono text-[11px] text-muted/80">
                                {row.code}
                              </span>
                            </div>
                            <div className="mt-1">
                              <span
                                className={cn(
                                  'rounded px-1.5 py-[1px] font-mono text-[11px] uppercase tracking-[0.04em]',
                                  row.status === 'aman'
                                    ? 'bg-emerald/10 text-emerald/90'
                                    : row.status === 'waspada'
                                      ? 'bg-amber/10 text-amber'
                                      : 'bg-rose/10 text-rose',
                                )}
                              >
                                {row.status}
                              </span>
                            </div>
                          </td>
                          <td className="num px-2.5 py-2.5 font-mono text-[11px] text-muted">
                            {row.plan}
                          </td>
                          <td className="num px-2.5 py-2.5 font-mono text-[11px] font-medium text-bone">
                            {row.real}
                          </td>
                          <td className="px-2.5 py-2.5">
                            <DeltaChip
                              value={`${row.delta > 0 ? '+' : ''}${row.delta}%`}
                              tone={row.delta >= 0 ? 'up' : 'down'}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="panel-flat p-2.5">
                  <div className="flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.06em] text-muted">
                    <Target size={11} /> deviasi terjauh
                  </div>
                  <div className="num mt-1 text-[16px] font-medium text-bone">
                    {agent.compare.length
                      ? Math.min(...agent.compare.map((c) => c.delta))
                      : 0}
                    %
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted">
                    dipantau oleh {agent.call}
                  </p>
                </div>
                <div className="panel-flat p-2.5">
                  <div className="flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.06em] text-muted">
                    <TrendingUp size={11} /> capaian
                  </div>
                  <div
                    className="num mt-1 text-[16px] font-medium"
                    style={{ color: agent.accent }}
                  >
                    {agent.progress}%
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted">
                    progres keseluruhan divisi
                  </p>
                </div>
              </div>

              <div
                className="rounded-xl border p-3"
                style={{
                  borderColor: `${agent.accent}25`,
                  background: `${agent.accent}08`,
                }}
              >
                <div className="flex items-center gap-1.5">
                  <Sparkles size={11} style={{ color: agent.accent }} />
                  <span
                    className="font-mono text-[11px] uppercase tracking-[0.08em]"
                    style={{ color: agent.accent }}
                  >
                    analisa selisih
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-mist">
                  {agent.analysis}
                </p>
              </div>
            </div>
          )}

          {currentTab === 'analisa' && (
            <div className="fade-in space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="mono-label text-[11px]">
                    Analisa dampak & kendali
                  </span>
                  <h3 className="mt-1 text-[13px] font-medium text-bone">
                    Yang agen temukan & mode otonomi
                  </h3>
                </div>
                <Chip color={agent.accent}>
                  <Sparkles size={9} /> AI
                </Chip>
              </div>

              <div className="panel-flat p-3">
                <div className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted">
                  Tingkat otonomi organisasi
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1.5 sm:hidden">
                  {AUTONOMY_LEVELS.map((l) => {
                    const activeOpt = runtime.autonomy === l.level;
                    return (
                      <button
                        key={l.level}
                        type="button"
                        onClick={() => onChangeAutonomy(l.level)}
                        className={cn(
                          'rounded-lg border px-2.5 py-2 text-[11px] font-medium transition-colors',
                          activeOpt
                            ? 'border-emerald bg-emerald text-on-accent font-semibold'
                            : 'border-line bg-[var(--field)] text-mist hover:text-bone',
                        )}
                      >
                        {l.tag}
                      </button>
                    );
                  })}
                </div>
                <div className="hidden sm:block">
                  <Segmented
                    options={AUTONOMY_LEVELS.map((l) => ({
                      value: l.level,
                      label: l.tag,
                    }))}
                    value={runtime.autonomy}
                    onChange={onChangeAutonomy}
                    className="mt-2 w-full [&>button]:flex-1"
                    compact
                  />
                </div>
              </div>

              {agent.impacts.map((imp) => {
                const color = TONE[imp.tone] ?? '#10b981';
                return (
                  <div
                    key={imp.title}
                    className="rounded-xl border p-3"
                    style={{
                      borderColor: `${color}25`,
                      background: `${color}08`,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="font-mono text-[11px] uppercase tracking-[0.1em]"
                        style={{ color }}
                      >
                        {imp.label}
                      </span>
                      <span
                        className="h-1 w-1 rounded-full"
                        style={{ background: color }}
                      />
                    </div>
                    <h4 className="mt-1 text-[12px] font-medium text-bone">
                      {imp.title}
                    </h4>
                    <p className="mt-1 text-[11px] leading-relaxed text-mist/90">
                      {imp.body}
                    </p>
                  </div>
                );
              })}

              <div className="panel-flat p-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.1em] text-muted">
                    <Gauge size={11} /> risiko residual
                  </div>
                  <span
                    className="num font-mono text-[12px]"
                    style={{ color: agent.risk > 35 ? '#f7b955' : '#10b981' }}
                  >
                    {agent.risk}%
                  </span>
                </div>
                <ProgressBar
                  value={agent.risk}
                  color={agent.risk > 35 ? '#f7b955' : '#10b981'}
                  height={4}
                  className="mt-2"
                />
                <div className="mt-2 flex items-start gap-1.5">
                  <ShieldCheck
                    size={10}
                    className="mt-[1px] shrink-0 text-emerald/70"
                  />
                  <p className="text-[11px] leading-relaxed text-muted">
                    {agent.mandate}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-emerald/25 bg-[linear-gradient(150deg,rgba(16,185,129,0.1),var(--color-ink))] p-3">
                <div className="flex items-center gap-1.5">
                  <Sparkles size={11} className="text-emerald" />
                  <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-emerald">
                    rekomendasi agen
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-mist">
                  {agent.recommendation}
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onCommand(agent.id)}
                    className="flex items-center gap-1.5 rounded-md border border-emerald/30 bg-emerald/10 px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-emerald hover:bg-emerald/15"
                  >
                    <CornerRightUp size={10} /> Bawa ke ruang GM
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenModule(agent.moduleTab)}
                    className="flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-mist hover:text-bone"
                  >
                    <ArrowUpRight size={10} /> Buka modul
                  </button>
                </div>
              </div>
            </div>
          )}

          {currentTab === 'rencana' && (
            <div className="fade-in">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <span className="mono-label text-[11px]">
                    Kanban kerja {agent.call}
                  </span>
                  <h3 className="mt-1 text-[13px] font-medium text-bone">
                    Dari planning sampai analisa.
                  </h3>
                </div>
                <span className="font-mono text-[11px] uppercase tracking-wide text-muted">
                  {agent.workItems.length} kartu · live
                </span>
              </div>

              {/* Mobile Stage Pills + Stacked Full-Width Cards (< sm) — zero clipping */}
              <div className="space-y-3 sm:hidden">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setMobileStageFilter('all')}
                    className={cn(
                      'rounded-full border px-2.5 py-1 font-mono text-[11px] transition-colors',
                      mobileStageFilter === 'all'
                        ? 'border-emerald bg-emerald text-on-accent font-semibold'
                        : 'border-line bg-[var(--wash)] text-mist',
                    )}
                  >
                    Semua ({agent.workItems.length})
                  </button>
                  {KANBAN_COLS.map((col) => {
                    const count = agent.workItems.filter((w) => w.stage === col.key).length;
                    return (
                      <button
                        key={col.key}
                        type="button"
                        onClick={() => setMobileStageFilter(col.key)}
                        className={cn(
                          'rounded-full border px-2.5 py-1 font-mono text-[11px] transition-colors',
                          mobileStageFilter === col.key
                            ? 'border-emerald bg-emerald text-on-accent font-semibold'
                            : 'border-line bg-[var(--wash)] text-mist',
                        )}
                      >
                        {col.title} ({count})
                      </button>
                    );
                  })}
                </div>

                {(() => {
                  const filteredMobileItems = agent.workItems.filter(
                    (w) => mobileStageFilter === 'all' || w.stage === mobileStageFilter,
                  );
                  if (filteredMobileItems.length === 0) {
                    return (
                      <div className="rounded-xl border border-dashed border-line/70 bg-[var(--wash)]/30 p-4 text-center font-mono text-[11px] uppercase tracking-[0.05em] text-muted">
                        Belum ada item di tahap ini
                      </div>
                    );
                  }
                  return (
                    <div className="space-y-2">
                      {filteredMobileItems.map((w, idx) => {
                        const stageTitle =
                          KANBAN_COLS.find((c) => c.key === w.stage)?.title ?? w.stage;
                        return (
                          <div
                            key={`${w.title}-${idx}-m`}
                            className="rounded-xl border border-line/75 bg-[var(--field)] p-3 space-y-1.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span
                                className="rounded-full px-2 py-0.5 font-mono text-[10.5px] uppercase tracking-[0.05em]"
                                style={{
                                  background: `${agent.accent}16`,
                                  color: agent.accent,
                                }}
                              >
                                {stageTitle}
                              </span>
                              {w.flag && (
                                <span
                                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10.5px] uppercase tracking-[0.04em]"
                                  style={{
                                    color:
                                      w.flag === 'persetujuan' ? '#f7b955' : '#ff8181',
                                    background:
                                      w.flag === 'persetujuan'
                                        ? 'rgba(247,185,85,0.1)'
                                        : 'rgba(255,129,129,0.1)',
                                  }}
                                >
                                  <Lock size={9} />{' '}
                                  {w.flag === 'persetujuan'
                                    ? 'perlu persetujuan'
                                    : 'risiko'}
                                </span>
                              )}
                            </div>
                            <p className="text-[12.5px] font-semibold leading-snug text-bone break-words">
                              {w.title}
                            </p>
                            {w.note && (
                              <p className="text-[11.5px] leading-relaxed text-mist break-words">
                                {w.note}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              {/* Desktop Horizontal Kanban (>= sm) */}
              <div className="thin-scrollbar -mx-1 hidden snap-x gap-2 overflow-x-auto px-1 pb-2 sm:flex">
                {KANBAN_COLS.map((col) => {
                  const items = agent.workItems.filter((w) => w.stage === col.key);
                  return (
                    <div key={col.key} className="w-[172px] shrink-0 snap-start">
                      <div className="flex items-center justify-between rounded-t-lg border border-b-0 border-line/70 bg-[var(--wash)] px-2.5 py-1.5">
                        <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-mist">
                          {col.title}
                        </span>
                        <span
                          className="grid h-5 min-w-5 place-items-center rounded-full px-1 font-mono text-[11px]"
                          style={{
                            background: `${agent.accent}16`,
                            color: agent.accent,
                          }}
                        >
                          {items.length}
                        </span>
                      </div>
                      <div className="flex min-h-[130px] flex-col gap-1.5 rounded-b-lg border border-line/60 bg-[var(--wash)]/40 p-2">
                        {items.length === 0 && (
                          <span className="grid flex-1 place-items-center rounded-md border border-dashed border-line/70 py-4 text-center font-mono text-[11px] uppercase tracking-[0.05em] text-muted/80">
                            kosong
                          </span>
                        )}
                        {items.map((w, idx) => (
                          <div
                            key={`${w.title}-${idx}`}
                            className="rounded-lg border border-line/70 bg-[var(--field)] p-2 transition-colors hover:border-emerald/40"
                          >
                            <p className="text-[11px] font-medium leading-snug text-bone">
                              {w.title}
                            </p>
                            {w.note && (
                              <p className="mt-1 line-clamp-2 font-mono text-[11px] text-muted">
                                {w.note}
                              </p>
                            )}
                            {w.flag && (
                              <span
                                className="mt-1.5 inline-flex items-center gap-1 rounded px-1.5 py-[1px] font-mono text-[11px] uppercase tracking-[0.04em]"
                                style={{
                                  color:
                                    w.flag === 'persetujuan' ? '#f7b955' : '#ff8181',
                                  background:
                                    w.flag === 'persetujuan'
                                      ? 'rgba(247,185,85,0.1)'
                                      : 'rgba(255,129,129,0.1)',
                                }}
                              >
                                <Lock size={9} />{' '}
                                {w.flag === 'persetujuan'
                                  ? 'perlu persetujuan'
                                  : 'risiko'}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* footer */}
        <div className="shrink-0 border-t border-line/70 bg-ink/95 p-3 backdrop-blur">
          <button
            type="button"
            onClick={() => onCommand(agent.id)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald px-3 py-2.5 text-[11px] font-medium text-on-accent transition-colors hover:bg-[#34d399]"
          >
            <Send size={12} /> Perintahkan divisi di ruang GM
          </button>
        </div>
      </aside>
    </div>
  );
}

export function ReportSheet({
  report,
  onClose,
  onNotify,
  onOpenModule,
  onOpenSettings,
}: {
  report: Report;
  onClose: () => void;
  onNotify: (title: string, desc?: string, kind?: ToastKind) => void;
  onOpenModule: (moduleTab: string) => void;
  onOpenSettings: () => void;
}) {
  const [range, setRange] = useState<'7' | '30'>('30');
  const [aiText, setAiText] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const series = range === '7' ? report.series.slice(-7) : report.series;
  const min = Math.min(...series);
  const max = Math.max(...series);
  const aiReady = hasActiveKey();

  const text = [
    `FROYEK · ${report.title} (${report.module})`,
    `${report.headline} — ${report.headlineLabel} (${report.delta})`,
    '',
    ...report.kpis.map((k) => `• ${k.label}: ${k.value} — ${k.sub}`),
    '',
    'Kesimpulan AI:',
    aiText ?? report.conclusion,
    '',
    'Sumber: FROYEK Command OS · laporan live',
  ].join('\n');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify('Laporan disalin', `${report.title} tersalin ke papan klip.`, 'success');
    } catch {
      onNotify('Salin gagal', 'Gunakan Bagikan WA atau Buka Modul.', 'warn');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-end justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`Laporan ${report.title}`}
    >
      <button
        type="button"
        className="fade-in absolute inset-0 cursor-default bg-[var(--scrim)] backdrop-blur-[2px]"
        onClick={onClose}
        aria-label="Tutup laporan"
      />
      <div className="report-sheet relative flex h-[92svh] w-full flex-col overflow-hidden rounded-t-[22px] border border-line bg-ink shadow-[0_-20px_70px_-20px_rgba(15,23,42,0.35)] md:h-full md:max-w-[640px] md:rounded-none md:border-y-0 md:border-r-0 md:shadow-[-24px_0_70px_-24px_rgba(15,23,42,0.35)]">
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-line md:hidden" />
        <div className="relative shrink-0 border-b border-line/70 bg-panel px-4 pb-4 pt-3 sm:px-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className="grid h-5 w-5 place-items-center rounded border"
                style={{
                  borderColor: `${report.accent}40`,
                  background: `${report.accent}12`,
                }}
              >
                <ClipboardList size={10} style={{ color: report.accent }} />
              </span>
              <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
                Laporan keseluruhan aplikasi
              </span>
            </div>
            <CloseButton onClose={onClose} label="Tutup laporan" />
          </div>

          <div className="mt-3 flex items-start gap-3">
            <span
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border"
              style={{
                borderColor: `${report.accent}35`,
                background: `${report.accent}12`,
                color: report.accent,
              }}
            >
              <TrendingUp size={17} />
            </span>
            <div className="min-w-0 flex-1">
              <span
                className="font-mono text-[11px] uppercase tracking-[0.1em]"
                style={{ color: report.accent }}
              >
                {report.module}
              </span>
              <h2 className="mt-0.5 text-[17px] font-medium tracking-[-0.02em] text-bone">
                {report.title}
              </h2>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-end justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="num text-[27px] font-medium leading-none tracking-[-0.03em] text-bone">
                  {report.headline}
                </span>
                <DeltaChip value={report.delta} tone={report.deltaTone} />
              </div>
              <div className="mt-1.5 font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
                {report.headlineLabel}
              </div>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">
          <div className="grid grid-cols-2 gap-2">
            {report.kpis.map((k) => (
              <div key={k.label} className="panel-flat p-3">
                <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
                  {k.label}
                </div>
                <div className="num mt-1 text-[16px] font-medium tracking-[-0.02em] text-bone">
                  {k.value}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-muted">
                  {k.sub}
                </div>
              </div>
            ))}
          </div>

          <div className="panel-flat mt-3 overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-line/60 px-3 py-2">
              <div className="font-mono text-[11px] uppercase tracking-[0.1em] text-mist">
                {report.chartLabel}
              </div>
              <Segmented
                options={[
                  { value: '7', label: '7h' },
                  { value: '30', label: '30h' },
                ]}
                value={range}
                onChange={setRange}
                compact
                label="Rentang tren laporan"
              />
            </div>
            <div className="px-3 pb-1 pt-3">
              <Spark
                data={series}
                color={report.accent}
                width={520}
                height={104}
                strokeWidth={1.8}
                className="h-[104px] w-full"
              />
            </div>
            <div className="flex items-center justify-between border-t border-line/50 px-3 py-1.5 font-mono text-[11px] uppercase tracking-wide text-muted">
              <span>low {min}</span>
              <span>{range === '7' ? '7 hari terakhir' : '30 hari terakhir'}</span>
              <span>high {max}</span>
            </div>
          </div>

          <div className="panel-flat mt-3 overflow-hidden">
            <div className="border-b border-line/60 px-3 py-2 font-mono text-[11px] uppercase tracking-[0.1em] text-mist">
              Rincian data
            </div>
            <div className="divide-y divide-line/40">
              {report.table.map((row, idx) => (
                <div key={`${row.name}-${idx}`} className="px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[11px] text-mist">
                        {row.name}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.04em] text-muted">
                        {row.meta}
                      </div>
                    </div>
                    <span className="num shrink-0 font-mono text-[11px] text-bone">
                      {row.value}
                    </span>
                    <span
                      className={cn(
                        'shrink-0 rounded px-1 py-[1px] font-mono text-[11px] uppercase tracking-[0.04em]',
                        row.status === 'aman'
                          ? 'bg-emerald/10 text-emerald'
                          : row.status === 'waspada'
                            ? 'bg-amber/10 text-amber'
                            : 'bg-rose/10 text-rose',
                      )}
                    >
                      {row.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-3 rounded-xl border border-emerald/20 bg-[linear-gradient(150deg,rgba(16,185,129,0.09),var(--color-ink))] p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Sparkles size={11} className="text-emerald" />
                <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-emerald">
                  kesimpulan AI
                </span>
              </div>
              <span className="font-mono text-[11px] uppercase tracking-wide text-muted">
                analisa lintas divisi
              </span>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-mist">
              {aiText ?? report.conclusion}
            </p>
            <div className="mt-2.5 border-t border-emerald/10 pt-2">
              {aiReady ? (
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={async () => {
                    setAiLoading(true);
                    try {
                      const ctx = [
                        `Laporan: ${report.title} (${report.module}). Metrik utama: ${report.headline} — ${report.headlineLabel}.`,
                        `KPI: ${report.kpis.map((k) => `${k.label} ${k.value}`).join('; ')}.`,
                        `Baseline: ${report.conclusion}`,
                      ].join(' ');
                      const res = await callUnifiedAI([
                        {
                          role: 'system',
                          content:
                            'Kamu adalah analis operasional konstruksi Indonesia. Jawab 2-3 kalimat ringkas, faktual, berbahasa Indonesia.',
                        },
                        { role: 'user', content: `Ringkas dan beri rekomendasi aksi dari data ini: ${ctx}` },
                      ]);
                      setAiText(res);
                      onNotify('Analisa AI diperbarui', 'Kesimpulan baru berhasil dibuat.', 'success');
                    } catch (err) {
                      onNotify(
                        'Gagal memanggil AI',
                        err instanceof Error ? err.message : 'Periksa pengaturan AI.',
                        'error',
                      );
                    } finally {
                      setAiLoading(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-emerald/30 bg-emerald/10 px-2 py-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-emerald transition-colors hover:bg-emerald/15 disabled:opacity-60"
                >
                  {aiLoading ? (
                    <Loader2 size={10} className="animate-spin" />
                  ) : (
                    <Sparkles size={10} />
                  )}
                  {aiLoading ? 'Memproses…' : 'Perbarui analisa dengan AI'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-1.5 rounded-md border border-line px-2 py-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-muted transition-colors hover:border-emerald/30 hover:text-emerald"
                >
                  <KeyRound size={10} /> Hubungkan AI Provider untuk analisa otomatis
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="shrink-0 border-t border-line/70 bg-ink/95 p-3 backdrop-blur">
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={copy}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-line bg-[var(--lift)] px-2 py-2.5 text-[11px] text-mist transition-colors hover:border-emerald/30 hover:text-emerald"
            >
              <Copy size={12} /> <span className="truncate">Salin Teks</span>
            </button>
            <button
              type="button"
              onClick={() => {
                window.open(
                  `https://wa.me/?text=${encodeURIComponent(text)}`,
                  '_blank',
                  'noopener,noreferrer',
                );
                onNotify('Membuka WhatsApp', 'Laporan siap dibagikan.', 'info');
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-line bg-[var(--lift)] px-2 py-2.5 text-[11px] text-mist transition-colors hover:border-mint/30 hover:text-mint"
            >
              <MessageCircle size={12} /> <span className="truncate">Bagikan WA</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenModule(report.moduleTab)}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald px-2 py-2.5 text-[11px] font-medium text-on-accent transition-colors hover:bg-[#34d399]"
            >
              <ArrowUpRight size={12} /> <span className="truncate">Buka Modul</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function CommandModal({
  agents,
  defaultTarget,
  onClose,
  onSubmit,
}: {
  agents: Agent[];
  defaultTarget: AgentId | 'all';
  onClose: () => void;
  onSubmit: (payload: {
    target: AgentId | 'all';
    instruction: string;
    priority: 'normal' | 'urgent';
    report: boolean;
  }) => Promise<void>;
}) {
  const [target, setTarget] = useState<AgentId | 'all'>(defaultTarget);
  const [instruction, setInstruction] = useState('');
  const [priority, setPriority] = useState<'normal' | 'urgent'>('normal');
  const [report, setReport] = useState(true);
  const [error, setError] = useState(false);
  const [sending, setSending] = useState(false);

  const suggestions = [
    'Buat RAB estimasi rumah tipe 45 di Yogyakarta.',
    'Ringkas arus kas proyek bulan ini dan tandai pengeluaran terbesar.',
    'Cek absensi tukang hari ini dan hitung rekap gaji mingguan.',
  ];

  return (
    <ModalShell
      onClose={onClose}
      labelledBy="command-title"
      maxWidth="max-w-[600px]"
      position="bottom"
    >
      <div className="flex items-start justify-between gap-3 border-b border-line/70 px-4 py-3.5 sm:px-5">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-lg border border-emerald/25 bg-emerald/[0.08] text-emerald">
            <Send size={14} />
          </span>
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
              Ruang GM · delegasi nyata
            </div>
            <h2 id="command-title" className="text-[14px] font-medium text-bone">
              Perintah & Delegasi GM
            </h2>
          </div>
        </div>
        <CloseButton onClose={onClose} />
      </div>

      <div className="max-h-[64svh] overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-mist">
            1 · Kepada
          </span>
          <span className="font-mono text-[11px] uppercase tracking-wide text-muted">
            {target === 'all' ? '6 divisi' : '1 agen'}
          </span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setTarget('all')}
            className={cn(
              'flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] transition-colors',
              target === 'all'
                ? 'border-emerald/40 bg-emerald/[0.08] text-emerald'
                : 'border-line bg-[var(--lift)] text-mist hover:border-mist/30',
            )}
          >
            <Sparkles size={10} /> Semua agen
          </button>
          {agents.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setTarget(a.id)}
              className={cn(
                'flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] transition-colors',
                target === a.id
                  ? 'text-bone'
                  : 'border-line bg-[var(--lift)] text-mist hover:border-mist/30',
              )}
              style={
                target === a.id
                  ? { borderColor: `${a.accent}55`, background: `${a.accent}12` }
                  : undefined
              }
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ background: a.accent }}
              />
              {a.name}
            </button>
          ))}
        </div>

        <div className="mt-4 flex items-center justify-between">
          <label
            htmlFor="hq-instruction"
            className="font-mono text-[11px] uppercase tracking-[0.12em] text-mist"
          >
            2 · Perintah
          </label>
          <span className="font-mono text-[11px] text-muted">
            {instruction.length}/280
          </span>
        </div>
        <textarea
          id="hq-instruction"
          value={instruction}
          maxLength={280}
          onChange={(e) => {
            setInstruction(e.target.value);
            setError(false);
          }}
          placeholder="Tulis perintah nyata (contoh: buat RAB rumah 60m2, catat pengeluaran semen 2 jt, atau cek progres proyek)..."
          className="input mt-2 min-h-[86px] resize-none leading-relaxed"
        />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setInstruction(s)}
              className="rounded-full border border-line bg-[var(--lift)] px-2 py-1 text-left text-[11px] text-muted transition-colors hover:border-emerald/25 hover:text-mist"
            >
              <Zap size={8} className="mr-1 inline" />{' '}
              {s.length > 58 ? `${s.slice(0, 56)}…` : s}
            </button>
          ))}
        </div>
        {error && (
          <p className="mt-2 font-mono text-[11px] uppercase tracking-wide text-rose">
            Perintah tidak boleh kosong.
          </p>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-mist">
              3 · Prioritas
            </span>
            <Segmented
              options={[
                { value: 'normal', label: 'Normal' },
                { value: 'urgent', label: 'Urgent' },
              ]}
              value={priority}
              onChange={setPriority}
              className="mt-2 w-full [&>button]:flex-1"
              label="Prioritas perintah"
            />
          </div>
          <div>
            <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-mist">
              4 · Laporan otomatis
            </span>
            <div className="mt-2 flex items-center justify-between rounded-[9px] border border-line bg-[var(--seg-bg)] px-2.5 py-[6px]">
              <span className="text-[11px] text-mist">Catat ke log live</span>
              <Toggle on={report} onChange={setReport} label="Catat ke log live" />
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 border-t border-line/70 px-4 py-3 sm:px-5">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-line px-3 py-2.5 text-[11px] text-mist hover:text-bone"
        >
          Batal
        </button>
        <button
          type="button"
          disabled={sending}
          onClick={async () => {
            if (!instruction.trim()) {
              setError(true);
              return;
            }
            setSending(true);
            try {
              await onSubmit({
                target,
                instruction: instruction.trim(),
                priority,
                report,
              });
            } finally {
              setSending(false);
            }
          }}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-emerald px-3 py-2.5 text-[11px] font-medium text-on-accent transition-colors hover:bg-[#34d399] disabled:opacity-70"
        >
          {sending ? (
            <Loader2 size={12} className="animate-spin" />
          ) : (
            <Send size={12} />
          )}
          {sending ? 'Menjalankan…' : 'Eksekusi perintah di Ruang GM'}
        </button>
      </div>
    </ModalShell>
  );
}

export function SettingsModal({
  onClose,
  onNotify,
}: {
  onClose: () => void;
  onNotify: (title: string, desc?: string, kind?: ToastKind) => void;
}) {
  const initial = loadAIConfig();
  const [provider, setProvider] = useState<AIProviderId>(initial.activeProvider);
  const [apiKey, setApiKey] = useState<string>(initial.keys[initial.activeProvider] ?? '');
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  const activeModel = getActiveModel(initial, provider);

  const handleTest = async () => {
    const cfg = {
      ...initial,
      activeProvider: provider,
      keys: { ...initial.keys, [provider]: apiKey.trim() },
    };
    setTesting(true);
    setStatus(null);
    try {
      const res = await testAIConnection(cfg);
      setStatus({ ok: res.ok, msg: res.message });
    } catch (err) {
      setStatus({
        ok: false,
        msg: err instanceof Error ? err.message : 'Uji koneksi gagal.',
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <ModalShell
      onClose={onClose}
      labelledBy="hq-settings-title"
      maxWidth="max-w-[520px]"
      position="bottom"
    >
      <div className="flex items-start justify-between gap-3 border-b border-line/70 px-4 py-3.5 sm:px-5">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-lg border border-line bg-[var(--lift)] text-emerald">
            <Settings size={14} />
          </span>
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
              Pengaturan · AI Provider
            </div>
            <h2 id="hq-settings-title" className="text-[14px] font-medium text-bone">
              Koneksi AI Ruang GM
            </h2>
          </div>
        </div>
        <CloseButton onClose={onClose} />
      </div>

      <div className="px-4 py-4 sm:px-5 space-y-3">
        <div>
          <label className="font-mono text-[11px] uppercase tracking-[0.12em] text-mist">
            Provider aktif
          </label>
          <select
            value={provider}
            onChange={(e) => {
              const p = e.target.value as AIProviderId;
              setProvider(p);
              setApiKey(initial.keys[p] ?? '');
              setStatus(null);
            }}
            className="input mt-1.5 font-mono text-[11px]"
          >
            <option value="openrouter">OpenRouter</option>
            <option value="gemini">Google Gemini</option>
            <option value="openai">OpenAI</option>
            <option value="anthropic">Anthropic</option>
            <option value="groq">Groq</option>
          </select>
        </div>

        <div>
          <label className="font-mono text-[11px] uppercase tracking-[0.12em] text-mist">
            API Key ({activeModel})
          </label>
          <input
            type="password"
            value={apiKey}
            onChange={(e) => {
              setApiKey(e.target.value);
              setStatus(null);
            }}
            placeholder="Masukkan API key (opsional jika proxy server aktif)..."
            className="input mt-1.5 font-mono text-[11px]"
          />
        </div>

        <button
          type="button"
          onClick={handleTest}
          disabled={testing}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-line px-3 py-2 text-[11px] text-mist hover:border-emerald/35 hover:text-emerald disabled:opacity-60"
        >
          {testing ? (
            <Loader2 size={12} className="animate-spin" />
          ) : (
            <RefreshCw size={12} />
          )}
          {testing ? 'Menguji…' : 'Uji koneksi AI'}
        </button>

        {status && (
          <p
            className={cn(
              'rounded-md px-2.5 py-2 text-[11px]',
              status.ok
                ? 'bg-emerald/[0.08] text-emerald'
                : 'bg-rose/[0.08] text-rose',
            )}
          >
            {status.msg}
          </p>
        )}
      </div>

      <div className="flex items-center gap-2 border-t border-line/70 px-4 py-3 sm:px-5">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-line px-3 py-2.5 text-[11px] text-mist hover:text-bone"
        >
          Batal
        </button>
        <button
          type="button"
          onClick={() => {
            saveAIConfig({
              ...initial,
              activeProvider: provider,
              keys: { ...initial.keys, [provider]: apiKey.trim() },
            });
            onNotify('Konfigurasi AI disimpan', `Provider aktif: ${provider}.`, 'success');
            onClose();
          }}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-emerald px-3 py-2.5 text-[11px] font-medium text-on-accent hover:bg-[#34d399]"
        >
          <KeyRound size={12} /> Simpan pengaturan
        </button>
      </div>
    </ModalShell>
  );
}

