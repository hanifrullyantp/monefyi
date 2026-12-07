import { useId, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Info,
  Lock,
  MessageSquarePlus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  X,
  Zap,
} from 'lucide-react';
import {
  CORE_TO_HQ_AGENT,
  REJECT_REASONS,
  formatCompactIdr,
  type Agent,
  type AgentId,
  type CashflowPoint,
  type Decision,
  type FuturisticDashboardData,
  type LogEntry,
  type Report,
} from '../../../lib/dashboard/futuristicAdapter';
import type {
  AgentActionAuditItem,
  ReversibleUndoItem,
} from '../../../services/agentOfficeService';
import { cn } from '../../../utils/cn';
import {
  AGENT_ICONS,
  Chip,
  DeltaChip,
  LiveDot,
  Reveal,
  SectionHead,
  Segmented,
  Spark,
} from './primitives';

const findAgent = (agents: Agent[], id: AgentId): Agent =>
  agents.find((a) => a.id === id) ?? agents[0];

export function CashFlow({
  cashflow,
  cashflowMeta,
  onSelectCashflow,
  onRetry,
  onOpenFinance,
}: {
  cashflow: CashflowPoint[];
  cashflowMeta?: FuturisticDashboardData['cashflowMeta'];
  onSelectCashflow?: (range: '7' | '30', triggerEl?: HTMLElement | null) => void;
  onRetry?: () => void;
  onOpenFinance?: () => void;
}) {
  const uid = useId().replace(/:/g, '');
  const [range, setRange] = useState<'7' | '30'>('30');
  const [hover, setHover] = useState<number | null>(null);
  const [visible, setVisible] = useState({ inflow: true, outflow: true });

  const safeAll: CashflowPoint[] =
    cashflow.length > 0
      ? cashflow
      : [
          {
            day: 1,
            isoDate: '',
            label: 'Hari ini',
            inflow: 0,
            outflow: 0,
            net: 0,
            inflowRp: 0,
            outflowRp: 0,
            netRp: 0,
          },
        ];
  const data = range === '7' ? safeAll.slice(-7) : safeAll;
  const max = Math.max(1, ...data.flatMap((d) => [d.inflow, d.outflow]));
  const hasVisibleData = data.some(
    (d) =>
      (d.inflowRp ?? Math.round(d.inflow * 1_000_000)) > 0 ||
      (d.outflowRp ?? Math.round(d.outflow * 1_000_000)) > 0,
  );

  const W = 520;
  const H = 148;
  const x = (i: number) => (i / Math.max(1, data.length - 1)) * W;
  const y = (v: number) => H - (v / (max * 1.12)) * (H - 16) - 8;

  const path = (key: 'inflow' | 'outflow') =>
    data
      .map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(d[key]).toFixed(1)}`)
      .join(' ');

  const areaIn = `${path('inflow')} L${x(data.length - 1).toFixed(1)},${H} L0,${H} Z`;
  const sumInRp = data.reduce(
    (a, b) => a + (b.inflowRp ?? Math.round(b.inflow * 1_000_000)),
    0,
  );
  const sumOutRp = data.reduce(
    (a, b) => a + (b.outflowRp ?? Math.round(b.outflow * 1_000_000)),
    0,
  );
  const netRp = sumInRp - sumOutRp;
  const hovered = hover !== null ? data[hover] : null;
  const cashError = cashflowMeta?.error ?? null;

  return (
    <div data-testid="cashflow-card" className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 px-4 py-3">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted">
            Arus kas · Agent Keuangan
          </div>
          <h3 className="text-[13.5px] font-medium text-bone">
            Penerimaan vs pengeluaran ({range}h)
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="hidden items-center gap-1.5 sm:flex">
            <button
              type="button"
              onClick={() => setVisible((v) => ({ ...v, inflow: !v.inflow }))}
              className={cn(
                'flex items-center gap-1 rounded px-2 py-1 font-mono text-[11px] uppercase',
                visible.inflow ? 'text-emerald' : 'text-muted opacity-50',
              )}
            >
              <span className="h-2 w-2 rounded-full bg-emerald" /> Masuk
            </button>
            <button
              type="button"
              onClick={() => setVisible((v) => ({ ...v, outflow: !v.outflow }))}
              className={cn(
                'flex items-center gap-1 rounded px-2 py-1 font-mono text-[11px] uppercase',
                visible.outflow ? 'text-sky' : 'text-muted opacity-50',
              )}
            >
              <span className="h-2 w-2 rounded-full bg-sky" /> Keluar
            </button>
          </div>
          <Segmented
            options={[
              { value: '7', label: '7h' },
              { value: '30', label: '30h' },
            ]}
            value={range}
            onChange={(v) => {
              setRange(v);
              setHover(null);
            }}
            compact
            label="Rentang arus kas"
          />
          {onSelectCashflow && (
            <button
              type="button"
              onClick={(e) => onSelectCashflow(range, e.currentTarget)}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-[var(--lift)] px-2.5 py-1 font-mono text-[11px] text-mist transition-colors hover:border-emerald/40 hover:text-emerald"
            >
              Ringkasan <ChevronRight size={12} />
            </button>
          )}
        </div>
      </div>

      {cashError && (
        <div
          role="alert"
          className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose/35 bg-rose/[0.08] px-3 py-2.5 text-[12px] text-rose"
        >
          <span className="flex items-center gap-2 min-w-0">
            <AlertTriangle size={14} className="shrink-0" />
            <span className="truncate">{cashError}</span>
          </span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1 rounded-lg border border-rose/40 bg-[var(--lift)] px-2.5 py-1 text-[11px] font-medium text-bone hover:border-rose"
            >
              <RefreshCw size={11} /> Coba lagi
            </button>
          )}
        </div>
      )}

      {!hasVisibleData && !cashError ? (
        <div className="mx-4 my-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-line/80 bg-[var(--wash)]/40 px-4 py-7 text-center">
          <p className="text-[12.5px] font-medium text-bone">
            Belum ada transaksi kas tercatat pada rentang {range} hari terakhir.
          </p>
          <p className="mt-1 text-[11.5px] text-muted">
            Catat kas masuk, pengeluaran proyek, atau biaya opex agar grafik arus kas terisi otomatis.
          </p>
          {onOpenFinance && (
            <button
              type="button"
              onClick={onOpenFinance}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-emerald/35 bg-emerald/10 px-3 py-1.5 text-[11.5px] font-medium text-emerald transition-colors hover:bg-emerald/20"
            >
              Buka halaman Keuangan <ArrowRight size={12} />
            </button>
          )}
        </div>
      ) : (
        <div className="px-4 pt-4">
          <div
            className="relative h-[156px] select-none"
            onMouseLeave={() => setHover(null)}
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              setHover(Math.round(frac * (data.length - 1)));
            }}
          >
            <svg
              viewBox={`0 0 ${W} ${H}`}
              preserveAspectRatio="none"
              className="h-full w-full"
              aria-label={`Grafik arus kas ${range} hari`}
            >
              <defs>
                <linearGradient id={`cf-${uid}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
                </linearGradient>
              </defs>
              {[0.25, 0.5, 0.75, 1].map((g) => (
                <line
                  key={g}
                  x1="0"
                  x2={W}
                  y1={H * g}
                  y2={H * g}
                  stroke="#93a69f"
                  strokeOpacity="0.12"
                  strokeWidth="1"
                  strokeDasharray="3 5"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {visible.inflow && <path d={areaIn} fill={`url(#cf-${uid})`} />}
              {visible.inflow && (
                <path
                  d={path('inflow')}
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="1.9"
                  vectorEffect="non-scaling-stroke"
                  strokeLinejoin="round"
                />
              )}
              {visible.outflow && (
                <path
                  d={path('outflow')}
                  fill="none"
                  stroke="#7cc9f2"
                  strokeOpacity="0.7"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                  vectorEffect="non-scaling-stroke"
                  strokeLinejoin="round"
                />
              )}
              {hovered && hover !== null && (
                <>
                  <line
                    x1={x(hover)}
                    x2={x(hover)}
                    y1="0"
                    y2={H}
                    stroke="#10b981"
                    strokeOpacity="0.35"
                    strokeWidth="1"
                    vectorEffect="non-scaling-stroke"
                  />
                  {visible.inflow && (
                    <circle cx={x(hover)} cy={y(hovered.inflow)} r="3.5" fill="#10b981" />
                  )}
                  {visible.outflow && (
                    <circle cx={x(hover)} cy={y(hovered.outflow)} r="3" fill="#7cc9f2" />
                  )}
                </>
              )}
            </svg>

            {hovered && hover !== null && (
              <div
                className="pointer-events-none absolute top-0 z-10 min-w-[140px] -translate-x-1/2 rounded-lg border border-line bg-ink/95 px-2.5 py-2 shadow-xl backdrop-blur"
                style={{
                  left: `${Math.min(86, Math.max(14, (hover / Math.max(1, data.length - 1)) * 100))}%`,
                }}
              >
                <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-muted">
                  {hovered.label}
                </div>
                <div className="mt-1 flex items-center justify-between gap-3">
                  <span className="flex items-center gap-1.5 text-[11px] text-mist">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald" /> Masuk
                  </span>
                  <span className="num font-mono text-[11px] text-bone">
                    {formatCompactIdr(
                      hovered.inflowRp ?? Math.round(hovered.inflow * 1_000_000),
                    )}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center justify-between gap-3">
                  <span className="flex items-center gap-1.5 text-[11px] text-mist">
                    <span className="h-1.5 w-1.5 rounded-full bg-sky" /> Keluar
                  </span>
                  <span className="num font-mono text-[11px] text-bone">
                    {formatCompactIdr(
                      hovered.outflowRp ?? Math.round(hovered.outflow * 1_000_000),
                    )}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-line/50 py-1.5 font-mono text-[11px] uppercase tracking-wide text-muted">
            <span>{data[0]?.label}</span>
            <span className="opacity-75">geser untuk detail</span>
            <span>{data[data.length - 1]?.label}</span>
          </div>
        </div>
      )}

      <div className="grid grid-cols-3 divide-x divide-line/60 border-t border-line/60">
        {[
          { label: `Masuk (${range}h)`, value: formatCompactIdr(sumInRp), color: '#10b981' },
          { label: `Keluar (${range}h)`, value: formatCompactIdr(sumOutRp), color: '#7cc9f2' },
          {
            label: `Bersih (${range}h)`,
            value: formatCompactIdr(netRp),
            color: netRp >= 0 ? '#eaf1ec' : '#ff8181',
          },
        ].map((s) => (
          <button
            key={s.label}
            type="button"
            onClick={(e) => onSelectCashflow?.(range, e.currentTarget)}
            className="px-3 py-2.5 text-left transition-colors hover:bg-[var(--lift)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald/60"
          >
            <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-muted">
              <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ background: s.color }} />{' '}
              <span className="truncate">{s.label}</span>
            </div>
            <div className="num mt-1 whitespace-nowrap text-[13px] font-medium tabular-nums text-bone">
              {s.value}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

const TYPE_META = {
  done: { color: '#6fe6c0', icon: CheckCircle2 },
  alert: { color: '#f7b955', icon: AlertTriangle },
  approve: { color: '#10b981', icon: CheckCircle2 },
  info: { color: '#93a69f', icon: Info },
} as const;

type UnifiedLogRow = {
  id: string;
  time: string;
  agentId: AgentId;
  title: string;
  detail: string;
  statusLabel: string;
  type: keyof typeof TYPE_META;
  undoId?: string;
  undoEntity?: string;
  amountRupiah?: number | null;
};

function formatTimeShort(raw: string): string {
  if (!raw) return 'Live';
  if (/^\d{2}:\d{2}/.test(raw)) return raw;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 10);
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

export function LogPanel({
  logs,
  agents,
  auditLog = [],
  reversibleUndoList = [],
  canUndo = false,
  busyUndoId = null,
  onUndoAction,
  onOpenAuditDetail,
  onOpenAgent,
}: {
  logs: LogEntry[];
  agents: Agent[];
  auditLog?: AgentActionAuditItem[];
  reversibleUndoList?: ReversibleUndoItem[];
  canUndo?: boolean;
  busyUndoId?: string | null;
  onUndoAction?: (actionId: string) => Promise<boolean> | Promise<void> | void;
  onOpenAuditDetail?: () => void;
  onOpenAgent: (id: AgentId) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const [filterMode, setFilterMode] = useState<'all' | 'undo'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Satukan log terbaru, auditLog (planner_agent_actions), & daftar Undo menjadi 1 daftar tanpa duplikasi
  const unifiedRows: UnifiedLogRow[] = (() => {
    const out: UnifiedLogRow[] = [];
    const seenTitles = new Set<string>();

    for (const u of reversibleUndoList) {
      const key = u.label.trim().toLowerCase();
      seenTitles.add(key);
      out.push({
        id: `undo-${u.id}`,
        time: formatTimeShort(u.createdAt),
        agentId: 'gm',
        title: u.label,
        detail: `Perubahan pada ${u.entityType.replace(/_/g, ' ')} masih dapat dibatalkan kapan saja sebelum kedaluwarsa.`,
        statusLabel: 'Bisa di-Undo',
        type: 'approve',
        undoId: u.id,
        undoEntity: `${u.entityType}:${u.entityId}`,
      });
    }

    for (const a of auditLog) {
      const cleanSummary = a.summary.trim();
      const key = cleanSummary.toLowerCase();
      if (seenTitles.has(key)) continue;
      seenTitles.add(key);
      const agentId = CORE_TO_HQ_AGENT[a.agentId] ?? 'gm';
      const statusLower = String(a.status || '').toLowerCase();
      const type: UnifiedLogRow['type'] =
        statusLower === 'rejected' || statusLower === 'failed'
          ? 'alert'
          : statusLower === 'approved' || statusLower === 'executed'
            ? 'approve'
            : statusLower === 'undone'
              ? 'info'
              : 'done';
      out.push({
        id: `audit-${a.id}`,
        time: formatTimeShort(a.createdAt),
        agentId,
        title: cleanSummary,
        detail: a.explanation || 'Tercatat otomatis oleh asisten agen.',
        statusLabel:
          statusLower === 'executed'
            ? 'Selesai'
            : statusLower === 'approved'
              ? 'Disetujui'
              : statusLower === 'rejected'
                ? 'Ditolak'
                : statusLower === 'undone'
                  ? 'Dibatalkan'
                  : a.status,
        type,
        amountRupiah: a.amountRupiah,
      });
    }

    for (const l of logs) {
      const cleanText = l.text.trim();
      const key = cleanText.toLowerCase();
      if (seenTitles.has(key)) continue;
      seenTitles.add(key);
      out.push({
        id: `log-${l.id}`,
        time: l.time || 'Live',
        agentId: l.agentId,
        title: cleanText,
        detail: 'Aktivitas operasional yang terekam secara otomatis.',
        statusLabel:
          l.type === 'approve'
            ? 'Disetujui'
            : l.type === 'alert'
              ? 'Perhatian'
              : l.type === 'done'
                ? 'Selesai'
                : 'Info',
        type: l.type,
      });
    }

    return out;
  })();

  const filtered =
    filterMode === 'undo'
      ? unifiedRows.filter((r) => Boolean(r.undoId))
      : unifiedRows;
  const shown = showAll ? filtered : filtered.slice(0, 5);

  return (
    <div className="panel overflow-hidden" data-testid="unified-log-undo-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted">
            Log aktivitas &amp; undo
          </span>
          <Chip color="#6fe6c0">
            <LiveDot color="#6fe6c0" /> live
          </Chip>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={cn(
              'rounded-lg border px-2 py-0.5 font-mono text-[10.5px] transition-colors',
              filterMode === 'all'
                ? 'border-emerald/45 bg-emerald/15 text-emerald font-semibold'
                : 'border-line bg-[var(--wash)] text-muted hover:text-bone',
            )}
          >
            Semua ({unifiedRows.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('undo')}
            className={cn(
              'rounded-lg border px-2 py-0.5 font-mono text-[10.5px] transition-colors',
              filterMode === 'undo'
                ? 'border-sky/45 bg-sky/15 text-sky font-semibold'
                : 'border-line bg-[var(--wash)] text-muted hover:text-bone',
            )}
          >
            Bisa di-Undo ({reversibleUndoList.length})
          </button>
          {onOpenAuditDetail && (
            <button
              type="button"
              onClick={onOpenAuditDetail}
              data-testid="open-full-audit-btn"
              className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-line bg-[var(--lift)] px-2 py-0.5 font-mono text-[10.5px] text-mist hover:border-emerald/40 hover:text-emerald"
            >
              Audit Lengkap
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.06em] text-muted transition-colors hover:text-emerald"
          >
            {showAll ? 'ringkas' : 'semua'}{' '}
            <ChevronDown
              size={10}
              className={cn('transition-transform', showAll && 'rotate-180')}
            />
          </button>
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="px-4 py-6 text-center text-[12px] text-muted">
          {filterMode === 'undo'
            ? 'Belum ada perubahan terbaru yang bisa dibatalkan (Undo).'
            : 'Belum ada aktivitas terbaru.'}
        </div>
      ) : (
        <div className="divide-y divide-line/40">
          {shown.map((item) => {
            const agent = findAgent(agents, item.agentId);
            const meta = TYPE_META[item.type];
            const Icon = meta.icon;
            const isExpanded = expandedId === item.id;
            const isUndoing = Boolean(item.undoId && busyUndoId === item.undoId);

            return (
              <div key={item.id} className="log-in transition-colors hover:bg-[var(--lift)]/70">
                <div className="flex items-start gap-2.5 px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : item.id)}
                    aria-expanded={isExpanded}
                    className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                  >
                    <span className="mt-[2px] num shrink-0 font-mono text-[11px] text-muted">
                      {item.time}
                    </span>
                    <span
                      className="mt-[1px] grid h-5 w-5 shrink-0 place-items-center rounded-[5px] border border-line bg-[var(--wash)] font-mono text-[10.5px]"
                      style={{ color: agent?.accent ?? '#10b981' }}
                    >
                      {agent?.initials ?? 'GM'}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11.5px] font-medium leading-snug text-bone break-words">
                        {item.title}
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[10.5px] text-muted">
                        <Icon size={9} style={{ color: meta.color }} />
                        <span>{agent?.call ?? 'GM'}</span>
                        <span>·</span>
                        <span style={{ color: meta.color }}>{item.statusLabel}</span>
                        {item.amountRupiah != null && item.amountRupiah > 0 && (
                          <>
                            <span>·</span>
                            <span className="text-bone">{formatCompactIdr(item.amountRupiah)}</span>
                          </>
                        )}
                      </span>
                    </span>
                  </button>

                  {item.undoId && onUndoAction ? (
                    <button
                      type="button"
                      disabled={!canUndo || isUndoing}
                      onClick={() => void onUndoAction(item.undoId!)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-sky/40 bg-sky/15 px-2.5 py-1 text-[11px] font-semibold text-sky transition-colors hover:bg-sky/25 disabled:opacity-45"
                    >
                      <RotateCcw size={11} className={cn(isUndoing && 'animate-spin')} />
                      <span>{isUndoing ? 'Memproses...' : 'Undo'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : item.id)}
                      aria-label={isExpanded ? 'Tutup review aktivitas' : 'Review detail aktivitas'}
                      className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-md border border-line/80 bg-[var(--wash)] px-2 py-0.5 font-mono text-[10.5px] text-mist hover:border-emerald/40 hover:text-emerald"
                    >
                      <span>{isExpanded ? 'Tutup' : 'Review'}</span>
                    </button>
                  )}
                </div>

                {isExpanded && (
                  <div className="fade-in mx-4 mb-2.5 rounded-xl border border-line/70 bg-[var(--wash)]/70 p-2.5 text-[11px] space-y-2">
                    <p className="leading-relaxed text-mist">{item.detail}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-line/50">
                      <button
                        type="button"
                        onClick={() => onOpenAgent(item.agentId)}
                        className="inline-flex items-center gap-1 font-mono text-[10.5px] text-emerald hover:underline"
                      >
                        Buka Proses {agent?.call ?? 'GM'} <ArrowRight size={10} />
                      </button>
                      {item.undoId && onUndoAction && (
                        <button
                          type="button"
                          disabled={!canUndo || isUndoing}
                          onClick={() => void onUndoAction(item.undoId!)}
                          className="inline-flex items-center gap-1 rounded-md bg-sky/20 border border-sky/35 px-2 py-1 font-semibold text-sky hover:bg-sky/30 disabled:opacity-45"
                        >
                          <RotateCcw size={10} /> Batalkan Perubahan
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ReportsCenter({
  reports,
  cashflow,
  cashflowMeta,
  logs,
  agents,
  auditLog,
  reversibleUndoList,
  canUndo,
  busyUndoId,
  onUndoAction,
  onOpenAuditDetail,
  onOpenReport,
  onOpenAgent,
  onExport,
  onSelectCashflow,
  onRetryCashflow,
  onOpenFinance,
  showReportsGrid = false,
  showCashflow = true,
}: {
  reports: Report[];
  cashflow: CashflowPoint[];
  cashflowMeta?: FuturisticDashboardData['cashflowMeta'];
  logs: LogEntry[];
  agents: Agent[];
  auditLog?: AgentActionAuditItem[];
  reversibleUndoList?: ReversibleUndoItem[];
  canUndo?: boolean;
  busyUndoId?: string | null;
  onUndoAction?: (actionId: string) => Promise<boolean> | Promise<void> | void;
  onOpenAuditDetail?: () => void;
  onOpenReport: (id: string) => void;
  onOpenAgent: (id: AgentId) => void;
  onExport: () => void;
  onSelectCashflow?: (range: '7' | '30', triggerEl?: HTMLElement | null) => void;
  onRetryCashflow?: () => void;
  onOpenFinance?: () => void;
  showReportsGrid?: boolean;
  showCashflow?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3">
      {showReportsGrid && (
      <div className="panel overflow-hidden p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted">
              Pusat laporan aplikasi
            </div>
            <h3 className="text-[13.5px] font-medium text-bone">
              6 modul terintegrasi · klik untuk analisa AI
            </h3>
          </div>
          <button
            type="button"
            onClick={onExport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-[var(--lift)] px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-mist transition-colors hover:border-emerald/35 hover:text-emerald"
          >
            <Download size={12} /> Ekspor CSV
          </button>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {reports.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => onOpenReport(r.id)}
              className="panel-flat panel-hover group flex flex-col justify-between p-3 text-left"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="font-mono text-[11px] uppercase tracking-[0.08em]"
                    style={{ color: r.accent }}
                  >
                    {r.module}
                  </span>
                  <FileSpreadsheet
                    size={13}
                    className="text-muted transition-colors group-hover:text-emerald"
                  />
                </div>
                <div className="mt-1.5 text-[12px] font-medium text-bone">
                  {r.title}
                </div>
                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <span className="num whitespace-nowrap text-[16px] font-medium tracking-[-0.02em] text-bone tabular-nums">
                    {r.headline}
                  </span>
                  <DeltaChip value={r.delta} tone={r.deltaTone} />
                </div>
                <div
                  className="mt-0.5 truncate text-[11px] text-muted"
                  title={r.headlineLabel}
                >
                  {r.headlineLabel}
                </div>
              </div>
              <div className="mt-3 pt-2 border-t border-line/50">
                <Spark
                  data={r.series}
                  color={r.accent}
                  width={180}
                  height={28}
                  className="h-7 w-full"
                />
              </div>
            </button>
          ))}
        </div>
      </div>
      )}

      {showCashflow && (
        <CashFlow
          cashflow={cashflow}
          cashflowMeta={cashflowMeta}
          onSelectCashflow={onSelectCashflow}
          onRetry={onRetryCashflow}
          onOpenFinance={onOpenFinance}
        />
      )}
      <LogPanel
        logs={logs}
        agents={agents}
        auditLog={auditLog}
        reversibleUndoList={reversibleUndoList}
        canUndo={canUndo}
        busyUndoId={busyUndoId}
        onUndoAction={onUndoAction}
        onOpenAuditDetail={onOpenAuditDetail}
        onOpenAgent={onOpenAgent}
      />
    </div>
  );
}

export function DecisionQueue({
  decisions,
  agents,
  onApprove,
  onReject,
  onInstruct,
  handledCount,
  readOnly = false,
}: {
  decisions: Decision[];
  agents: Agent[];
  onApprove: (id: string) => void;
  onReject: (id: string, reason: string) => void;
  onInstruct?: (decision: Decision, instruction: string) => void;
  handledCount: number;
  readOnly?: boolean;
}) {
  const [openSop, setOpenSop] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState(REJECT_REASONS[0]);
  const [deferredIds, setDeferredIds] = useState<Set<string>>(() => new Set());
  const [commentsById, setCommentsById] = useState<Record<string, string>>({});

  const activeDecisions = decisions.filter((d) => !deferredIds.has(d.id));
  const deferredDecisions = decisions.filter((d) => deferredIds.has(d.id));

  const deferDecision = (id: string) => {
    setDeferredIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const restoreDecision = (id: string) => {
    setDeferredIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  };

  return (
    <div className="panel overflow-hidden" data-testid="decision-queue-card">
      <div className="flex items-center justify-between gap-3 border-b border-line/70 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="grid h-6 w-6 place-items-center rounded-md border border-amber/25 bg-amber/[0.08] text-amber">
            <Lock size={11} />
          </span>
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted">
              Antrean keputusan
            </div>
            <h3 className="text-[13px] font-semibold text-bone">
              Perlu persetujuan Anda
            </h3>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {deferredDecisions.length > 0 && (
            <span className="rounded-full border border-line bg-[var(--wash)] px-2 py-0.5 font-mono text-[11px] text-muted">
              {deferredDecisions.length} ditunda
            </span>
          )}
          <Chip color="#f7b955">{activeDecisions.length} menunggu</Chip>
        </div>
      </div>

      <div className="space-y-2.5 p-3">
        {activeDecisions.length === 0 && (
          <div className="rounded-xl border border-emerald/20 bg-emerald/[0.04] p-4 text-center">
            <CheckCircle2 size={20} className="mx-auto text-emerald" />
            <p className="mt-2 text-[12px] font-medium text-bone">Semua sudah beres!</p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted">
              {deferredDecisions.length > 0
                ? 'Masih ada item yang Anda tunda sementara di bagian bawah untuk dilihat lagi nanti.'
                : 'Belum ada keputusan atau izin baru yang perlu Anda tinjau saat ini.'}
            </p>
          </div>
        )}

        {activeDecisions.map((d) => {
          const agent = findAgent(agents, d.agentId);
          const Glyph = AGENT_ICONS[agent?.icon ?? 'manager'];
          const sopOpen = openSop === d.id;
          const isRejecting = rejecting === d.id;
          const customComment = commentsById[d.id] ?? '';

          return (
            <div
              key={d.id}
              data-testid={`decision-card-${d.id}`}
              className="rounded-xl border border-line/80 bg-[var(--wash)]/50 p-3 transition-colors hover:border-mist/25"
            >
              <div className="flex items-center gap-2">
                <span
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-md border"
                  style={{
                    borderColor: `${agent.accent}35`,
                    background: `${agent.accent}12`,
                    color: agent.accent,
                  }}
                >
                  <Glyph size={11} />
                </span>
                <span className="min-w-0 flex-1 truncate text-[11px] text-mist">
                  {agent.name}
                </span>
                <span
                  className={cn(
                    'rounded px-1.5 py-[2px] font-mono text-[11px] uppercase tracking-[0.06em]',
                    d.priority === 'Tinggi'
                      ? 'bg-rose/10 text-rose'
                      : 'bg-[var(--lift)] text-mist',
                  )}
                >
                  {d.priority}
                </span>
                <span className="font-mono text-[11px] text-muted">{d.requested}</span>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => deferDecision(d.id)}
                    aria-label={`Abaikan dulu ${d.title}`}
                    title="Abaikan dulu (turunkan ke bawah)"
                    className="grid h-6 w-6 shrink-0 place-items-center rounded-md border border-transparent text-muted transition-colors hover:border-line hover:bg-[var(--lift)] hover:text-bone"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {/* 3 Bagian Terstruktur dalam bahasa manusiawi */}
              <div className="mt-2.5 space-y-2">
                <div className="rounded-lg border border-rose/20 bg-rose/[0.04] px-3 py-2">
                  <div className="text-[11px] font-semibold text-rose">
                    Kondisi saat ini
                  </div>
                  <p className="mt-0.5 text-[12px] leading-relaxed text-bone">
                    {d.detail || d.title}
                  </p>
                </div>

                <div className="rounded-lg border border-sky/20 bg-sky/[0.04] px-3 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-sky">
                      Langkah yang disarankan
                    </span>
                    <span className="rounded-full border border-line/70 bg-[var(--field)] px-2 py-0.5 text-[10.5px] font-medium text-mist">
                      {d.cost}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[12px] font-medium leading-snug text-bone">
                    {d.title}
                  </p>
                </div>

                <div className="rounded-lg border border-emerald/20 bg-emerald/[0.05] px-3 py-2">
                  <div className="flex items-center gap-1 text-[11px] font-semibold text-emerald">
                    <Zap size={11} /> Manfaat jika disetujui
                  </div>
                  <p className="mt-0.5 text-[12px] leading-relaxed text-emerald/95">
                    {d.impact}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setOpenSop(sopOpen ? null : d.id)}
                aria-expanded={sopOpen}
                className="mt-2 flex w-full items-center gap-1.5 text-left"
              >
                <ShieldCheck size={11} className="shrink-0 text-amber/80" />
                <span className="flex-1 truncate text-[11px] text-muted">
                  Mengapa perlu persetujuan Anda?
                </span>
                <ChevronDown
                  size={11}
                  className={cn(
                    'shrink-0 text-muted transition-transform',
                    sopOpen && 'rotate-180',
                  )}
                />
              </button>
              {sopOpen && (
                <p className="fade-in mt-1 rounded-md border-l border-amber/30 bg-amber/[0.04] px-2.5 py-1.5 text-[11.5px] leading-relaxed text-mist/90">
                  {d.sop}
                </p>
              )}

              {/* Textbox komentar / arahan penyesuaian */}
              {!readOnly && (
                <div className="mt-2.5 space-y-1.5">
                  <label
                    htmlFor={`decision-note-${d.id}`}
                    className="block text-[11px] font-medium text-muted"
                  >
                    Kurang cocok? Tulis arahan Anda sendiri:
                  </label>
                  <div className="flex flex-col gap-1.5 sm:flex-row">
                    <textarea
                      id={`decision-note-${d.id}`}
                      rows={2}
                      value={customComment}
                      onChange={(e) =>
                        setCommentsById((prev) => ({ ...prev, [d.id]: e.target.value }))
                      }
                      placeholder="Contoh: Tunda dulu sampai minggu depan, atau minta mandor cek ulang di lapangan..."
                      className="min-w-0 flex-1 resize-none rounded-lg border border-line bg-[var(--field)] px-2.5 py-1.5 text-[11.5px] text-bone placeholder:text-muted/75 outline-none focus:border-emerald/50"
                    />
                    {onInstruct && (
                      <button
                        type="button"
                        disabled={!customComment.trim()}
                        onClick={() => {
                          const txt = customComment.trim();
                          if (!txt) return;
                          onInstruct(d, txt);
                        }}
                        className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-sky/35 bg-sky/10 px-3 py-2 text-[11.5px] font-medium text-sky transition-colors hover:bg-sky/15 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <MessageSquarePlus size={12} />
                        Kirim Arahan
                      </button>
                    )}
                  </div>
                </div>
              )}

              {readOnly ? (
                <div className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-line/70 bg-[var(--wash)] px-2.5 py-2">
                  <Lock size={10} className="shrink-0 text-muted" />
                  <span className="text-[11px] text-muted">
                    Mode hanya lihat — persetujuan dinonaktifkan.
                  </span>
                </div>
              ) : !isRejecting ? (
                <div className="mt-2.5 flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => onApprove(d.id)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald px-2.5 py-2 text-[11.5px] font-semibold text-on-accent transition-all hover:bg-[#34d399]"
                  >
                    <Check size={12} strokeWidth={2.6} /> Setujui &amp; Jalankan
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRejecting(d.id);
                      setReason(REJECT_REASONS[0]);
                    }}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-line px-3 py-2 text-[11.5px] text-mist transition-colors hover:border-rose/35 hover:text-rose"
                  >
                    Tolak
                  </button>
                </div>
              ) : (
                <div className="fade-in mt-2.5 rounded-lg border border-rose/20 bg-rose/[0.035] p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-rose">
                      Pilih alasan penolakan
                    </span>
                    <button
                      type="button"
                      onClick={() => setRejecting(null)}
                      className="text-[11px] text-muted hover:text-bone"
                    >
                      Batal
                    </button>
                  </div>
                  <select
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    aria-label="Alasan penolakan"
                    className="mt-1.5 w-full appearance-none rounded-md border border-line bg-[var(--field)] px-2.5 py-1.5 text-[11.5px] text-mist outline-none focus:border-rose/40"
                  >
                    {REJECT_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <div className="mt-1.5 flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const finalReason = customComment.trim()
                          ? `${reason} — ${customComment.trim()}`
                          : reason;
                        onReject(d.id, finalReason);
                        setRejecting(null);
                      }}
                      className="flex-1 rounded-md border border-rose/30 bg-rose/10 py-1.5 text-[11px] font-semibold text-rose hover:bg-rose/15"
                    >
                      Konfirmasi Tolak
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {/* Item yang disilang / diabaikan sementara turun ke bawah */}
        {deferredDecisions.length > 0 && (
          <div className="rounded-xl border border-dashed border-line/80 bg-[var(--wash)]/30 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
                Diabaikan sementara ({deferredDecisions.length})
              </span>
              <span className="text-[11px] text-muted">
                Bisa ditampilkan lagi kapan saja
              </span>
            </div>
            <div className="space-y-1.5">
              {deferredDecisions.map((d) => (
                <div
                  key={d.id}
                  data-testid={`deferred-decision-${d.id}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-line/60 bg-[var(--field)] px-2.5 py-2 opacity-80"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11.5px] font-medium text-mist">
                      {d.title}
                    </p>
                    <p className="truncate text-[11px] text-muted">
                      {d.detail}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => restoreDecision(d.id)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-line bg-[var(--wash)] px-2 py-1 text-[11px] font-medium text-bone hover:border-emerald/40 hover:text-emerald"
                  >
                    <RotateCcw size={11} /> Tampilkan lagi
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {handledCount > 0 && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald/15 bg-emerald/[0.03] px-2.5 py-2">
            <CheckCircle2 size={11} className="text-emerald" />
            <span className="flex-1 text-[11px] text-mist">
              {handledCount} keputusan dieksekusi sesi ini
            </span>
            <span className="font-mono text-[11px] uppercase text-muted">tercatat</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function KendaliSection(props: {
  agents: Agent[];
  decisions: Decision[];
  reports: Report[];
  cashflow: CashflowPoint[];
  cashflowMeta?: FuturisticDashboardData['cashflowMeta'];
  logs: LogEntry[];
  auditLog?: AgentActionAuditItem[];
  reversibleUndoList?: ReversibleUndoItem[];
  canUndo?: boolean;
  busyUndoId?: string | null;
  onUndoAction?: (actionId: string) => Promise<boolean> | Promise<void> | void;
  onOpenAuditDetail?: () => void;
  handledCount: number;
  onApprove: (id: string) => void;
  onReject: (id: string, reason: string) => void;
  onInstruct?: (decision: Decision, instruction: string) => void;
  onOpenReport: (id: string) => void;
  onOpenAgent: (id: AgentId) => void;
  onExport: () => void;
  onSelectCashflow?: (range: '7' | '30', triggerEl?: HTMLElement | null) => void;
  onRetryCashflow?: () => void;
  onOpenFinance?: () => void;
  readOnly?: boolean;
}) {
  return (
    <section id="kendali" className="min-w-0 scroll-mt-24">
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1.18fr)_minmax(0,0.82fr)] xl:grid-rows-[auto_1fr]">
        {/* Mobile order 1 (langsung di bawah Proyek), Desktop kolom kanan baris 1 (langsung di bawah Proyek) */}
        <div
          id="arus-kas"
          className="order-1 min-w-0 scroll-mt-24 xl:col-start-2 xl:row-start-1"
        >
          <CashFlow
            cashflow={props.cashflow}
            cashflowMeta={props.cashflowMeta}
            onSelectCashflow={props.onSelectCashflow}
            onRetry={props.onRetryCashflow}
            onOpenFinance={props.onOpenFinance}
          />
        </div>

        {/* Mobile order 2, Desktop kolom kiri */}
        <div
          id="keputusan"
          className="order-2 flex min-w-0 flex-col gap-4 scroll-mt-24 xl:col-start-1 xl:row-start-1 xl:row-span-2"
        >
          <Reveal>
            <DecisionQueue
              decisions={props.decisions}
              agents={props.agents}
              onApprove={props.onApprove}
              onReject={props.onReject}
              onInstruct={props.onInstruct}
              handledCount={props.handledCount}
              readOnly={props.readOnly}
            />
          </Reveal>
        </div>

        {/* Mobile order 3, Desktop kolom kanan baris 2 (Log, Review & Undo; Pusat laporan disembunyikan) */}
        <div
          id="laporan"
          className="order-3 min-w-0 scroll-mt-24 xl:col-start-2 xl:row-start-2"
        >
          <ReportsCenter
            reports={props.reports}
            cashflow={props.cashflow}
            cashflowMeta={props.cashflowMeta}
            logs={props.logs}
            agents={props.agents}
            auditLog={props.auditLog}
            reversibleUndoList={props.reversibleUndoList}
            canUndo={props.canUndo}
            busyUndoId={props.busyUndoId}
            onUndoAction={props.onUndoAction}
            onOpenAuditDetail={props.onOpenAuditDetail}
            onOpenReport={props.onOpenReport}
            onOpenAgent={props.onOpenAgent}
            onExport={props.onExport}
            onSelectCashflow={props.onSelectCashflow}
            onRetryCashflow={props.onRetryCashflow}
            onOpenFinance={props.onOpenFinance}
            showReportsGrid={false}
            showCashflow={false}
          />
        </div>
      </div>
    </section>
  );
}

