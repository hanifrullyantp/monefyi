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

export function LogPanel({
  logs,
  agents,
  onOpenAgent,
}: {
  logs: LogEntry[];
  agents: Agent[];
  onOpenAgent: (id: AgentId) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? logs : logs.slice(0, 4);

  return (
    <div className="panel overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-line/70 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
            Log terbaru
          </span>
          <Chip color="#6fe6c0">
            <LiveDot color="#6fe6c0" /> live
          </Chip>
        </div>
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.06em] text-muted transition-colors hover:text-emerald"
        >
          {showAll ? 'ringkas' : 'lihat semua'}{' '}
          <ChevronDown
            size={10}
            className={cn('transition-transform', showAll && 'rotate-180')}
          />
        </button>
      </div>
      <div className="divide-y divide-line/40">
        {shown.map((l) => {
          const agent = findAgent(agents, l.agentId);
          const meta = TYPE_META[l.type];
          const Icon = meta.icon;
          return (
            <button
              key={l.id}
              type="button"
              onClick={() => onOpenAgent(l.agentId)}
              className="log-in group flex w-full items-start gap-2.5 px-4 py-2 text-left transition-colors hover:bg-[var(--lift)]"
            >
              <span className="mt-[3px] num font-mono text-[11px] text-muted">
                {l.time}
              </span>
              <span
                className="mt-[2px] grid h-5 w-5 shrink-0 place-items-center rounded-[5px] border border-line bg-[var(--wash)] font-mono text-[11px]"
                style={{ color: agent?.accent ?? '#10b981' }}
              >
                {agent?.initials ?? 'GM'}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] leading-snug text-mist">
                  {l.text}
                </span>
                <span className="mt-0.5 flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.05em] text-muted/80">
                  <Icon size={8} style={{ color: meta.color }} />{' '}
                  {agent?.name ?? 'Agent Manager'}
                </span>
              </span>
              <ArrowRight
                size={11}
                className="mt-1 shrink-0 text-line transition-all group-hover:translate-x-0.5 group-hover:text-mist"
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ReportsCenter({
  reports,
  cashflow,
  cashflowMeta,
  logs,
  agents,
  onOpenReport,
  onOpenAgent,
  onExport,
  onSelectCashflow,
  onRetryCashflow,
  onOpenFinance,
}: {
  reports: Report[];
  cashflow: CashflowPoint[];
  cashflowMeta?: FuturisticDashboardData['cashflowMeta'];
  logs: LogEntry[];
  agents: Agent[];
  onOpenReport: (id: string) => void;
  onOpenAgent: (id: AgentId) => void;
  onExport: () => void;
  onSelectCashflow?: (range: '7' | '30', triggerEl?: HTMLElement | null) => void;
  onRetryCashflow?: () => void;
  onOpenFinance?: () => void;
}) {
  return (
    <div className="flex flex-col gap-3">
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

      <CashFlow
        cashflow={cashflow}
        cashflowMeta={cashflowMeta}
        onSelectCashflow={onSelectCashflow}
        onRetry={onRetryCashflow}
        onOpenFinance={onOpenFinance}
      />
      <LogPanel logs={logs} agents={agents} onOpenAgent={onOpenAgent} />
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
  const [openSop, setOpenSop] = useState<string | null>(decisions[0]?.id ?? null);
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
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
              Antrean keputusan
            </div>
            <h3 className="text-[12.5px] font-medium text-bone">
              Menunggu persetujuan Anda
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
            <p className="mt-2 text-[11.5px] text-bone">Antrean aktif bersih.</p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted">
              {deferredDecisions.length > 0
                ? 'Item yang Anda abaikan sementara ada di bagian bawah untuk ditinjau kembali.'
                : 'Semua keputusan sudah Anda tandatangani. Agen melanjutkan pekerjaannya.'}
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

              {/* 3 Bagian Terstruktur: Problem, Yang Akan Dikerjakan, Hasil Jika Dikerjakan */}
              <div className="mt-2.5 space-y-2">
                <div className="rounded-lg border border-rose/20 bg-rose/[0.04] px-2.5 py-2">
                  <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-rose">
                    Problemnya
                  </div>
                  <p className="mt-0.5 text-[11.5px] leading-relaxed text-bone">
                    {d.detail || d.title}
                  </p>
                </div>

                <div className="rounded-lg border border-sky/20 bg-sky/[0.04] px-2.5 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-sky">
                      Yang mau dikerjakan
                    </span>
                    <span className="font-mono text-[11px] text-muted">{d.cost}</span>
                  </div>
                  <p className="mt-0.5 text-[11.5px] font-medium leading-snug text-bone">
                    {d.title}
                  </p>
                </div>

                <div className="rounded-lg border border-emerald/20 bg-emerald/[0.05] px-2.5 py-2">
                  <div className="flex items-center gap-1 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-emerald">
                    <Zap size={10} /> Hasil jika dikerjakan
                  </div>
                  <p className="mt-0.5 text-[11.5px] leading-relaxed text-emerald/90">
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
                <ShieldCheck size={9} className="shrink-0 text-amber/80" />
                <span className="font-mono text-[11px] uppercase tracking-[0.05em] text-amber/90">
                  {d.sopCode}
                </span>
                <span className="flex-1 truncate text-[11px] text-muted">
                  alasan SOP
                </span>
                <ChevronDown
                  size={10}
                  className={cn(
                    'shrink-0 text-muted transition-transform',
                    sopOpen && 'rotate-180',
                  )}
                />
              </button>
              {sopOpen && (
                <p className="fade-in mt-1 rounded-md border-l border-amber/30 bg-amber/[0.04] px-2 py-1.5 text-[11px] leading-relaxed text-mist/90">
                  {d.sop}
                </p>
              )}

              {/* Textbox komentar / arahan penyesuaian */}
              {!readOnly && (
                <div className="mt-2.5 space-y-1.5">
                  <label
                    htmlFor={`decision-note-${d.id}`}
                    className="block font-mono text-[11px] text-muted"
                  >
                    Komentar / arahan jika tidak sesuai rekomendasi:
                  </label>
                  <div className="flex flex-col gap-1.5 sm:flex-row">
                    <textarea
                      id={`decision-note-${d.id}`}
                      rows={2}
                      value={customComment}
                      onChange={(e) =>
                        setCommentsById((prev) => ({ ...prev, [d.id]: e.target.value }))
                      }
                      placeholder="Tulis apa yang harus dilakukan agen jika rekomendasi ini perlu diubah..."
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
                        className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-sky/35 bg-sky/10 px-2.5 py-2 text-[11px] font-medium text-sky transition-colors hover:bg-sky/15 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <MessageSquarePlus size={12} />
                        Kirim arahan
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
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald px-2 py-2 text-[11px] font-medium text-on-accent transition-all hover:bg-[#34d399]"
                  >
                    <Check size={11} strokeWidth={2.6} /> Setujui &amp; eksekusi
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRejecting(d.id);
                      setReason(REJECT_REASONS[0]);
                    }}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-line px-2.5 py-2 text-[11px] text-mist transition-colors hover:border-rose/35 hover:text-rose"
                  >
                    Tolak
                  </button>
                </div>
              ) : (
                <div className="fade-in mt-2.5 rounded-lg border border-rose/20 bg-rose/[0.035] p-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-rose">
                      Alasan penolakan wajib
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
                    className="mt-1.5 w-full appearance-none rounded-md border border-line bg-[var(--field)] px-2 py-1.5 text-[11px] text-mist outline-none focus:border-rose/40"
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
                      className="flex-1 rounded-md border border-rose/30 bg-rose/10 py-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-rose hover:bg-rose/15"
                    >
                      Kirim &amp; catat SOP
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
    <section id="kendali" className="scroll-mt-24">
      <SectionHead
        index="02"
        eyebrow="Keputusan · arus kas · laporan"
        title="Ringkasan operasional."
        description="Antrean persetujuan SOP, arus kas 30 hari real-time, dan laporan analitik lintas modul."
        right={
          <div className="hidden items-center gap-2 sm:flex">
            <Chip color="#10b981">
              <ShieldCheck size={11} /> guardrail aktif
            </Chip>
          </div>
        }
        className="mb-4"
      />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)]">
        <div className="flex flex-col gap-4">
          <Reveal>
            <div id="keputusan" className="scroll-mt-24">
              <DecisionQueue
                decisions={props.decisions}
                agents={props.agents}
                onApprove={props.onApprove}
                onReject={props.onReject}
                onInstruct={props.onInstruct}
                handledCount={props.handledCount}
                readOnly={props.readOnly}
              />
            </div>
          </Reveal>
        </div>
        <div id="laporan" className="scroll-mt-24">
          <ReportsCenter
            reports={props.reports}
            cashflow={props.cashflow}
            cashflowMeta={props.cashflowMeta}
            logs={props.logs}
            agents={props.agents}
            onOpenReport={props.onOpenReport}
            onOpenAgent={props.onOpenAgent}
            onExport={props.onExport}
            onSelectCashflow={props.onSelectCashflow}
            onRetryCashflow={props.onRetryCashflow}
            onOpenFinance={props.onOpenFinance}
          />
        </div>
      </div>
    </section>
  );
}

