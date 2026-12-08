import type { ReactNode } from 'react';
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
  type ProjectItem,
  type Report,
} from '../../../lib/dashboard/futuristicAdapter';
import type {
  DecisionActionOption,
  StructuredDecisionView,
} from '../../../lib/dashboard/decisionCardModel';
import type {
  AgentActionAuditItem,
  ReversibleUndoItem,
} from '../../../services/agentOfficeService';
import { formatHonestIdr } from '../../../lib/dashboard/honestNumberFormat';
import {
  buildDeduplicatedActivityRows,
  type UnifiedLogRow,
} from '../../../lib/dashboard/activityLogDedupe';
import { SafeDecisionCard } from '../SafeDecisionCard';
import { cn } from '../../../utils/cn';
import {
  AGENT_ICONS,
  Chip,
  DeltaChip,
  Spark,
  Segmented,
} from './primitives';

export type CashflowFocusKey = 'all' | 'inflow' | 'outflow' | 'net';

const AGENT_RELATED_PAGE_LABEL: Record<AgentId, string> = {
  proyek: 'Buka Halaman Proyek',
  keuangan: 'Buka Halaman Keuangan',
  hrd: 'Buka Halaman HR & Karyawan',
  purchasing: 'Buka Belanja & Proyek',
  estimator: 'Buka Halaman Estimator',
  cs: 'Buka Halaman Proyek & Klien',
  gm: 'Buka Rencana Perbaikan',
};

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
  onSelectCashflow?: (
    range: '7' | '30',
    triggerEl?: HTMLElement | null,
    focusKey?: CashflowFocusKey,
  ) => void;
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

  const maxRp = Math.max(1_000_000, Math.round(max * 1_000_000));
  const yTickTop = formatHonestIdr(maxRp);
  const yTickMid = formatHonestIdr(Math.round(maxRp / 2));

  return (
    <div data-testid="cashflow-card" className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 px-4 py-3">
        <button
          type="button"
          onClick={(e) => onSelectCashflow?.(range, e.currentTarget, 'all')}
          className="text-left transition-colors hover:text-emerald focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald/60 rounded-lg"
        >
          <div className="text-[11.5px] font-medium text-muted">
            Uang masuk &amp; keluar ({range} hari terakhir)
          </div>
          <h3 className="text-[14px] font-semibold text-bone">
            Penerimaan vs pengeluaran ({range} hari)
          </h3>
        </button>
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
              onClick={(e) => onSelectCashflow(range, e.currentTarget, 'all')}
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
          <div className="flex items-stretch gap-2">
            {/* Sumbu Y nilai Rupiah agar grafik terbaca jujur */}
            <div
              data-testid="cashflow-yaxis-labels"
              className="flex w-[76px] shrink-0 flex-col justify-between py-1 text-right font-mono text-[11px] text-mist tabular-nums"
            >
              <span>{yTickTop}</span>
              <span>{yTickMid}</span>
              <span>Rp 0</span>
            </div>
            <div
              className="relative h-[156px] flex-1 cursor-pointer select-none"
              onClick={(e) => onSelectCashflow?.(range, e.currentTarget, 'all')}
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
                  className="pointer-events-none absolute top-0 z-10 min-w-[160px] -translate-x-1/2 rounded-lg border border-line bg-ink/95 px-2.5 py-2 shadow-xl backdrop-blur"
                  style={{
                    left: `${Math.min(84, Math.max(16, (hover / Math.max(1, data.length - 1)) * 100))}%`,
                  }}
                >
                  <div className="text-[12px] font-semibold text-mist">
                    {hovered.label}
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-3">
                    <span className="flex items-center gap-1.5 text-[12px] text-mist">
                      <span className="h-2 w-2 rounded-full bg-emerald" /> Masuk
                    </span>
                    <span className="num font-mono text-[12px] text-bone">
                      {formatHonestIdr(
                        hovered.inflowRp ?? Math.round(hovered.inflow * 1_000_000),
                      )}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-3">
                    <span className="flex items-center gap-1.5 text-[12px] text-mist">
                      <span className="h-2 w-2 rounded-full bg-sky" /> Keluar
                    </span>
                    <span className="num font-mono text-[12px] text-bone">
                      {formatHonestIdr(
                        hovered.outflowRp ?? Math.round(hovered.outflow * 1_000_000),
                      )}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="mt-1 flex items-center justify-between border-t border-line/50 py-1.5 pl-[84px] text-[12px] text-mist">
            <span>{data[0]?.label}</span>
            <span className="opacity-85">Arahkan kursor untuk angka per hari</span>
            <span>{data[data.length - 1]?.label}</span>
          </div>
        </div>
      )}

      <div className="grid grid-cols-3 divide-x divide-line/60 border-t border-line/60">
        {(
          [
            {
              focusKey: 'inflow' as CashflowFocusKey,
              label: `Masuk (${range} hari)`,
              value: formatHonestIdr(sumInRp),
              color: '#10b981',
            },
            {
              focusKey: 'outflow' as CashflowFocusKey,
              label: `Keluar (${range} hari)`,
              value: formatHonestIdr(sumOutRp),
              color: '#7cc9f2',
            },
            {
              focusKey: 'net' as CashflowFocusKey,
              label: `Selisih bersih (${range} hari)`,
              value: formatHonestIdr(netRp),
              color: netRp >= 0 ? '#eaf1ec' : '#ff8181',
            },
          ] as const
        ).map((s) => (
          <button
            key={s.label}
            type="button"
            data-testid={`cashflow-tile-${s.focusKey}`}
            onClick={(e) => onSelectCashflow?.(range, e.currentTarget, s.focusKey)}
            className="group px-3 py-3 text-left transition-colors hover:bg-[var(--lift)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald/60"
          >
            <div className="flex items-center justify-between gap-1 text-[12px] font-medium text-mist">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="h-2 w-2 rounded-full shrink-0" style={{ background: s.color }} />{' '}
                <span className="truncate">{s.label}</span>
              </span>
              <ChevronRight
                size={12}
                className="shrink-0 text-muted opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:text-emerald group-hover:opacity-100"
              />
            </div>
            <div className="num mt-1 whitespace-nowrap text-[15px] font-semibold tabular-nums text-bone">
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
  onOpenRelatedModule,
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
  onOpenRelatedModule?: (id: AgentId) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const [filterMode, setFilterMode] = useState<'all' | 'undo'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmUndoRow, setConfirmUndoRow] = useState<UnifiedLogRow | null>(null);

  // Satukan & kelompokkan seluruh baris identik (termasuk antrean Undo) agar bebas duplikasi
  const unifiedRows = buildDeduplicatedActivityRows({
    logs,
    auditLog,
    reversibleUndoList,
  });
  const undoRowCount = unifiedRows.filter((r) => Boolean(r.undoId)).length;

  const filtered =
    filterMode === 'undo'
      ? unifiedRows.filter((r) => Boolean(r.undoId))
      : unifiedRows;
  const shown = showAll ? filtered : filtered.slice(0, 5);

  return (
    <div className="panel overflow-hidden" data-testid="unified-log-undo-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="text-[14px] font-semibold text-bone">
            Riwayat aktivitas &amp; pembatalan
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={cn(
              'rounded-lg border px-2.5 py-1 text-[12px] transition-colors',
              filterMode === 'all'
                ? 'border-emerald/45 bg-emerald/15 text-emerald font-semibold'
                : 'border-line bg-[var(--wash)] text-mist hover:text-bone',
            )}
          >
            Semua ({unifiedRows.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('undo')}
            className={cn(
              'rounded-lg border px-2.5 py-1 text-[12px] transition-colors',
              filterMode === 'undo'
                ? 'border-sky/45 bg-sky/15 text-sky font-semibold'
                : 'border-line bg-[var(--wash)] text-mist hover:text-bone',
            )}
          >
            Bisa dibatalkan ({undoRowCount})
          </button>
          {onOpenAuditDetail && (
            <button
              type="button"
              onClick={onOpenAuditDetail}
              data-testid="open-full-audit-btn"
              className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-line bg-[var(--lift)] px-2.5 py-1 text-[12px] text-mist hover:border-emerald/40 hover:text-emerald"
            >
              Lihat Audit Lengkap
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="flex items-center gap-1 text-[12px] font-medium text-mist transition-colors hover:text-emerald"
          >
            {showAll ? 'Ringkas' : 'Semua'}{' '}
            <ChevronDown
              size={12}
              className={cn('transition-transform', showAll && 'rotate-180')}
            />
          </button>
        </div>
      </div>

      {confirmUndoRow && confirmUndoRow.undoId && onUndoAction && (
        <div
          role="alertdialog"
          aria-labelledby="confirm-undo-heading"
          className="m-3 rounded-xl border border-amber/40 bg-amber/10 p-3.5 space-y-2.5"
        >
          <p id="confirm-undo-heading" className="text-[14px] font-semibold text-bone">
            Yakin ingin membatalkan tindakan ini?
          </p>
          <p className="text-[14px] text-mist">
            &ldquo;{confirmUndoRow.title}&rdquo; ({confirmUndoRow.time}) akan dikembalikan seperti sebelum tindakan dijalankan.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                const targetId = confirmUndoRow.undoId!;
                setConfirmUndoRow(null);
                void onUndoAction(targetId);
              }}
              className="rounded-lg bg-sky px-3.5 py-1.5 text-[14px] font-semibold text-slate-950 hover:opacity-90"
            >
              Ya, Batalkan Perubahan
            </button>
            <button
              type="button"
              onClick={() => setConfirmUndoRow(null)}
              className="rounded-lg border border-line bg-panel px-3.5 py-1.5 text-[14px] font-medium text-bone"
            >
              Tidak jadi
            </button>
          </div>
        </div>
      )}

      {shown.length === 0 ? (
        <div className="px-4 py-6 text-center space-y-2.5">
          <p className="text-[13px] text-mist">
            {filterMode === 'undo'
              ? 'Belum ada perubahan terbaru yang bisa dibatalkan.'
              : 'Belum ada aktivitas terbaru.'}
          </p>
          {onOpenAuditDetail && (
            <button
              type="button"
              onClick={onOpenAuditDetail}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald/35 bg-emerald/10 px-3 py-1.5 text-[12px] font-semibold text-emerald hover:bg-emerald/20"
            >
              <span>Buka Halaman Audit &amp; Riwayat</span>
              <ArrowRight size={12} />
            </button>
          )}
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
                <div className="flex items-start gap-2.5 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : item.id)}
                    aria-expanded={isExpanded}
                    className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                  >
                    <span className="mt-[2px] num shrink-0 text-[11.5px] font-medium text-muted">
                      {item.time}
                    </span>
                    <span
                      className="mt-[1px] grid h-6 w-6 shrink-0 place-items-center rounded-[6px] border border-line bg-[var(--wash)] text-[11px] font-semibold"
                      style={{ color: agent?.accent ?? '#10b981' }}
                    >
                      {agent?.initials ?? 'GM'}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-semibold leading-snug text-bone break-words">
                        {item.title}
                        {(item.repeatCount ?? 1) > 1 && (
                          <span className="ml-2 inline-flex items-center rounded-full border border-line bg-[var(--wash)] px-2 py-0.5 text-[11px] font-semibold text-mist">
                            {item.repeatCount} kali
                          </span>
                        )}
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-mist">
                        <Icon size={12} style={{ color: meta.color }} />
                        <span>Bidang {agent?.call ?? 'Umum'}</span>
                        <span>·</span>
                        <span style={{ color: meta.color }}>{item.statusLabel}</span>
                        {item.amountRupiah != null && item.amountRupiah > 0 && (
                          <>
                            <span>·</span>
                            <span className="font-semibold text-bone">
                              {formatHonestIdr(item.amountRupiah)}
                            </span>
                          </>
                        )}
                      </span>
                    </span>
                  </button>

                  {item.undoId && onUndoAction ? (
                    <button
                      type="button"
                      disabled={!canUndo || isUndoing}
                      onClick={() => setConfirmUndoRow(item)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-sky/40 bg-sky/15 px-2.5 py-1 text-[12px] font-semibold text-sky transition-colors hover:bg-sky/25 disabled:opacity-45"
                    >
                      <RotateCcw size={12} className={cn(isUndoing && 'animate-spin')} />
                      <span>{isUndoing ? 'Memproses...' : 'Batalkan'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : item.id)}
                      aria-label={isExpanded ? 'Tutup rincian aktivitas' : 'Lihat rincian aktivitas'}
                      className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-md border border-line/80 bg-[var(--wash)] px-2.5 py-1 text-[12px] text-mist hover:border-emerald/40 hover:text-emerald"
                    >
                      <span>{isExpanded ? 'Tutup' : 'Rincian'}</span>
                    </button>
                  )}
                </div>

                {isExpanded && (
                  <div className="fade-in mx-4 mb-3 rounded-xl border border-line/70 bg-[var(--wash)]/70 p-3 text-[12.5px] space-y-2">
                    <p className="leading-relaxed text-mist">{item.detail}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-line/50">
                      <div className="flex flex-wrap items-center gap-2">
                        {onOpenRelatedModule && (
                          <button
                            type="button"
                            onClick={() => onOpenRelatedModule(item.agentId)}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald/40 bg-emerald/10 px-2.5 py-1 text-[12px] font-semibold text-emerald hover:bg-emerald/20"
                          >
                            <span>{AGENT_RELATED_PAGE_LABEL[item.agentId] ?? 'Buka Halaman Terkait'}</span>
                            <ArrowRight size={12} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenAgent(item.agentId)}
                          className="inline-flex items-center gap-1 text-[12px] font-medium text-mist hover:text-emerald hover:underline"
                        >
                          Detail Agen {agent?.call ?? 'Umum'}
                        </button>
                      </div>
                      {item.undoId && onUndoAction && (
                        <button
                          type="button"
                          disabled={!canUndo || isUndoing}
                          onClick={() => setConfirmUndoRow(item)}
                          className="inline-flex items-center gap-1 rounded-md bg-sky/20 border border-sky/35 px-3 py-1 text-[12px] font-semibold text-sky hover:bg-sky/30 disabled:opacity-45"
                        >
                          <RotateCcw size={12} /> Batalkan Perubahan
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
  onOpenRelatedModule,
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
  onOpenRelatedModule?: (id: AgentId) => void;
  onExport: () => void;
  onSelectCashflow?: (
    range: '7' | '30',
    triggerEl?: HTMLElement | null,
    focusKey?: CashflowFocusKey,
  ) => void;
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
                {r.series.length > 0 ? (
                  <Spark
                    data={r.series}
                    color={r.accent}
                    width={180}
                    height={28}
                    className="h-7 w-full"
                  />
                ) : (
                  <div className="flex h-7 items-center text-[11px] text-muted">
                    Ringkasan langsung · klik untuk detail
                  </div>
                )}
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
        onOpenRelatedModule={onOpenRelatedModule}
      />
    </div>
  );
}

const MAX_VISIBLE_DECISIONS = 5;

export function DecisionQueue({
  decisions,
  agents,
  projects = [],
  loading = false,
  onApprove,
  onReject,
  onInstruct,
  onAskAi,
  onOpenPlan,
  onOpenSource,
  onOpenAuditDetail,
  onSelectQueueSummary,
  handledCount,
  readOnly = false,
}: {
  decisions: Decision[];
  agents: Agent[];
  projects?: ProjectItem[];
  loading?: boolean;
  onApprove: (id: string, selectedOption?: DecisionActionOption) => void;
  onReject: (id: string, reason: string) => void;
  onInstruct?: (decision: Decision, instruction: string) => void;
  onAskAi?: (decision: Decision) => void;
  onOpenPlan?: (decision: Decision) => void;
  onOpenSource?: (view: StructuredDecisionView, decision: Decision) => void;
  onOpenAuditDetail?: () => void;
  onSelectQueueSummary?: () => void;
  handledCount: number;
  readOnly?: boolean;
}) {
  const [deferredIds, setDeferredIds] = useState<Set<string>>(() => new Set());

  const activeDecisions = decisions.filter((d) => !deferredIds.has(d.id));
  const deferredDecisions = decisions.filter((d) => deferredIds.has(d.id));
  const visibleDecisions = activeDecisions.slice(0, MAX_VISIBLE_DECISIONS);
  const hiddenCount = Math.max(0, activeDecisions.length - visibleDecisions.length);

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

  const handleHeaderClick = onSelectQueueSummary ?? onOpenAuditDetail;

  return (
    <div className="panel overflow-hidden" data-testid="decision-queue-card">
      <div className="flex items-center justify-between gap-3 border-b border-line/70 px-4 py-3">
        <button
          type="button"
          onClick={handleHeaderClick}
          className="flex min-w-0 items-center gap-2.5 text-left transition-colors hover:text-emerald focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald/60 rounded-lg"
        >
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-amber/25 bg-amber/[0.08] text-amber">
            <Lock size={14} />
          </span>
          <div className="min-w-0">
            <h3 className="text-[14px] font-semibold text-bone">
              Yang perlu persetujuan Anda
            </h3>
            <p className="text-[12px] text-mist">
              Maksimal 5 prioritas ditampilkan ringkas — klik panah bawah untuk detail &amp; tindakan
            </p>
          </div>
        </button>
        <div className="flex shrink-0 items-center gap-1.5">
          {deferredDecisions.length > 0 && (
            <span className="rounded-full border border-line bg-[var(--wash)] px-2.5 py-0.5 text-[11.5px] text-mist">
              {deferredDecisions.length} ditunda
            </span>
          )}
          <button
            type="button"
            onClick={handleHeaderClick}
            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald/60 rounded-full"
          >
            <Chip color="#f7b955">
              {loading && activeDecisions.length === 0
                ? 'Memuat…'
                : `${activeDecisions.length} menunggu`}
            </Chip>
          </button>
        </div>
      </div>

      <div className="space-y-3 p-4">
        {loading && activeDecisions.length === 0 ? (
          <div data-testid="decision-queue-loading" className="space-y-2.5">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="animate-pulse rounded-2xl border border-line/70 bg-[var(--wash)]/55 p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="h-5 w-16 rounded-full bg-line/50" />
                    <span className="h-5 w-24 rounded-full bg-line/40" />
                  </div>
                  <span className="h-7 w-24 rounded-lg bg-line/40" />
                </div>
                <div className="h-4 w-3/5 rounded bg-line/55" />
                <div className="h-3.5 w-11/12 rounded bg-line/40" />
              </div>
            ))}
          </div>
        ) : activeDecisions.length === 0 ? (
          <div className="rounded-xl border border-emerald/25 bg-emerald/[0.05] p-5 text-center space-y-2.5">
            <CheckCircle2 size={24} className="mx-auto text-emerald" />
            <p className="text-[14px] font-semibold text-bone">Semua sudah beres!</p>
            <p className="text-[12.5px] leading-relaxed text-mist">
              {deferredDecisions.length > 0
                ? 'Masih ada item yang Anda tunda sementara di bagian bawah untuk dilihat lagi nanti.'
                : 'Belum ada keputusan baru yang perlu persetujuan Anda saat ini.'}
            </p>
            {onOpenAuditDetail && (
              <button
                type="button"
                onClick={onOpenAuditDetail}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald/35 bg-emerald/10 px-3 py-1.5 text-[12px] font-semibold text-emerald hover:bg-emerald/20"
              >
                <span>Lihat Riwayat &amp; Halaman Persetujuan</span>
                <ArrowRight size={12} />
              </button>
            )}
          </div>
        ) : (
          visibleDecisions.map((d) => {
            const agent = findAgent(agents, d.agentId);
            return (
              <SafeDecisionCard
                key={d.id}
                decision={d}
                agent={agent}
                projects={projects}
                readOnly={readOnly}
                onApprove={onApprove}
                onReject={onReject}
                onDefer={deferDecision}
                onAskAi={onAskAi}
                onOpenPlan={onOpenPlan}
                onOpenSource={onOpenSource}
                onInstruct={onInstruct}
              />
            );
          })
        )}

        {hiddenCount > 0 && onOpenAuditDetail && (
          <button
            type="button"
            onClick={onOpenAuditDetail}
            data-testid="show-all-decisions-btn"
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-[var(--lift)] px-4 py-2 text-[12px] font-semibold text-bone transition-colors hover:border-emerald/45 hover:text-emerald"
          >
            <span>
              Buka halaman Persetujuan Lengkap (+{hiddenCount} item lainnya dari total {activeDecisions.length})
            </span>
            <ArrowRight size={13} />
          </button>
        )}

        {/* Item yang dilewati sementara turun ke bawah */}
        {deferredDecisions.length > 0 && (
          <div className="rounded-xl border border-dashed border-line/80 bg-[var(--wash)]/30 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-mist">
                Dilewati sementara ({deferredDecisions.length})
              </span>
              <span className="text-[12px] text-muted">
                Bisa ditampilkan lagi kapan saja
              </span>
            </div>
            <div className="space-y-1.5">
              {deferredDecisions.map((d) => (
                <div
                  key={d.id}
                  data-testid={`deferred-decision-${d.id}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-line/60 bg-[var(--field)] px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-medium text-bone">
                      {d.title}
                    </p>
                    <p className="truncate text-[13px] text-mist">
                      {d.detail}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => restoreDecision(d.id)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-line bg-[var(--wash)] px-2.5 py-1.5 text-[13px] font-medium text-bone hover:border-emerald/40 hover:text-emerald"
                  >
                    <RotateCcw size={13} /> Tampilkan lagi
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {handledCount > 0 && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald/20 bg-emerald/[0.04] px-3 py-2">
            <CheckCircle2 size={14} className="text-emerald" />
            <span className="flex-1 text-[14px] text-mist">
              {handledCount} keputusan sudah diproses pada sesi ini
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export function KendaliSection(props: {
  agents: Agent[];
  projects?: ProjectItem[];
  decisions: Decision[];
  decisionsLoading?: boolean;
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
  onSelectQueueSummary?: () => void;
  handledCount: number;
  onApprove: (id: string, selectedOption?: DecisionActionOption) => void;
  onReject: (id: string, reason: string) => void;
  onInstruct?: (decision: Decision, instruction: string) => void;
  onAskAi?: (decision: Decision) => void;
  onOpenPlan?: (decision: Decision) => void;
  onOpenSource?: (view: StructuredDecisionView, decision: Decision) => void;
  onOpenReport: (id: string) => void;
  onOpenAgent: (id: AgentId) => void;
  onOpenRelatedModule?: (id: AgentId) => void;
  onExport: () => void;
  onSelectCashflow?: (
    range: '7' | '30',
    triggerEl?: HTMLElement | null,
    focusKey?: CashflowFocusKey,
  ) => void;
  onRetryCashflow?: () => void;
  onOpenFinance?: () => void;
  topLeftSlot?: ReactNode;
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

        {/* Mobile order 2, Desktop kolom kiri — langsung render tanpa Reveal agar selaras 100% dengan kartu lain */}
        <div
          id="keputusan"
          className="order-2 flex min-w-0 flex-col gap-4 scroll-mt-24 xl:col-start-1 xl:row-start-1 xl:row-span-2"
        >
          {props.topLeftSlot}
          <DecisionQueue
            decisions={props.decisions}
            agents={props.agents}
            projects={props.projects}
            loading={props.decisionsLoading}
            onApprove={props.onApprove}
            onReject={props.onReject}
            onInstruct={props.onInstruct}
            onAskAi={props.onAskAi}
            onOpenPlan={props.onOpenPlan}
            onOpenSource={props.onOpenSource}
            onOpenAuditDetail={props.onOpenAuditDetail}
            onSelectQueueSummary={props.onSelectQueueSummary}
            handledCount={props.handledCount}
            readOnly={props.readOnly}
          />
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
            onOpenRelatedModule={props.onOpenRelatedModule}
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

