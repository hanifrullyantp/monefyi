import { useId, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Info,
  Lock,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import {
  REJECT_REASONS,
  type Agent,
  type AgentId,
  type CashflowPoint,
  type Decision,
  type LogEntry,
  type ProjectItem,
  type Report,
} from '../../../lib/dashboard/futuristicAdapter';
import { cn } from '../../../utils/cn';
import {
  AGENT_ICONS,
  Chip,
  DeltaChip,
  LiveDot,
  ProgressBar,
  Reveal,
  SectionHead,
  Segmented,
  Spark,
} from './primitives';

const findAgent = (agents: Agent[], id: AgentId): Agent =>
  agents.find((a) => a.id === id) ?? agents[0];

const PROJ_TONE: Record<ProjectItem['status'], string> = {
  aman: '#10b981',
  waspada: '#f7b955',
  kritis: '#ff8181',
};

export function ProjectList({
  projects,
  agents,
  onOpenAgent,
  onOpenProject,
}: {
  projects: ProjectItem[];
  agents: Agent[];
  onOpenAgent: (id: AgentId) => void;
  onOpenProject: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState<string | null>(projects[0]?.id ?? null);
  const onTrack = projects.filter((p) => p.status === 'aman').length;
  const watch = projects.length - onTrack;

  return (
    <div className="panel overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-line/70 px-4 py-3">
        <div>
          <div className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-muted">
            Portofolio aktif
          </div>
          <h3 className="text-[13px] font-medium text-bone">
            {projects.length} proyek berjalan
          </h3>
        </div>
        <div className="flex items-center gap-1.5">
          <Chip color="#10b981">{onTrack} aman</Chip>
          {watch > 0 && <Chip color="#f7b955">{watch} perhatian</Chip>}
        </div>
      </div>

      <div className="divide-y divide-line/50">
        {projects.length === 0 && (
          <div className="px-4 py-8 text-center text-[11px] text-muted">
            Belum ada proyek aktif. Buat proyek baru atau jalankan perintah di Ruang GM.
          </div>
        )}
        {projects.map((p) => {
          const open = expanded === p.id;
          const color = PROJ_TONE[p.status];
          const agent = findAgent(agents, p.agent);
          return (
            <div key={p.id}>
              <button
                type="button"
                onClick={() => setExpanded(open ? null : p.id)}
                aria-expanded={open}
                className="group flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--lift)]"
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ background: color }}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[12px] font-medium text-bone">
                      {p.name}
                    </span>
                    <span className="shrink-0 font-mono text-[8px] text-muted">
                      {p.code}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <ProgressBar
                      value={p.progress}
                      color={color}
                      height={3}
                      className="max-w-[140px]"
                    />
                    <span className="num font-mono text-[8.5px] text-mist">
                      {p.progress}%
                    </span>
                    <span className="hidden truncate font-mono text-[8px] text-muted sm:inline">
                      · {p.type}
                    </span>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="num font-mono text-[10px] text-bone">{p.budget}</div>
                  <div
                    className="num font-mono text-[8px]"
                    style={{
                      color:
                        p.deviation < -5
                          ? '#ff8181'
                          : p.deviation < 0
                            ? '#f7b955'
                            : '#6fe6c0',
                    }}
                  >
                    {p.deviation > 0 ? `+${p.deviation}` : p.deviation}% jadwal
                  </div>
                </div>
                <ChevronRight
                  size={13}
                  className={cn(
                    'shrink-0 text-muted transition-transform',
                    open && 'rotate-90 text-emerald',
                  )}
                />
              </button>

              {open && (
                <div className="fade-in border-t border-line/40 bg-[var(--wash)]/55 px-4 pb-3.5 pt-2.5">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[
                      { l: 'Realisasi', v: p.spent },
                      { l: 'Jadwal', v: p.milestone },
                      { l: 'Tim / PIC', v: p.crew },
                      { l: 'Risiko', v: `${p.risk}%` },
                    ].map((m) => (
                      <div key={m.l} className="rounded-lg bg-[var(--lift)] px-2.5 py-2">
                        <div className="font-mono text-[7.5px] uppercase tracking-[0.08em] text-muted">
                          {m.l}
                        </div>
                        <div className="mt-0.5 truncate text-[10px] text-bone">{m.v}</div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <p className="min-w-0 flex-1 text-[10px] leading-relaxed text-mist">
                      <span className="font-mono text-[8.5px] uppercase text-emerald">
                        Arah agen:{' '}
                      </span>
                      {p.action}
                    </p>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {agent && (
                        <button
                          type="button"
                          onClick={() => onOpenAgent(agent.id)}
                          className="rounded-lg border border-line px-2 py-1 font-mono text-[8.5px] uppercase tracking-[0.06em] text-mist hover:border-emerald/35 hover:text-emerald"
                        >
                          {agent.call}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenProject(p.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald/15 px-2.5 py-1 font-mono text-[8.5px] uppercase tracking-[0.06em] text-emerald hover:bg-emerald/25"
                      >
                        Buka Proyek <ArrowUpRight size={10} />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function CashFlow({ cashflow }: { cashflow: CashflowPoint[] }) {
  const uid = useId().replace(/:/g, '');
  const [range, setRange] = useState<'7' | '30'>('30');
  const [hover, setHover] = useState<number | null>(null);
  const [visible, setVisible] = useState({ inflow: true, outflow: true });

  const safeAll = cashflow.length > 0 ? cashflow : [{ day: 1, label: 'Hari ini', inflow: 0, outflow: 0, net: 0 }];
  const data = range === '7' ? safeAll.slice(-7) : safeAll;
  const max = Math.max(10, ...data.flatMap((d) => [d.inflow, d.outflow]));
  const W = 520;
  const H = 148;
  const x = (i: number) => (i / Math.max(1, data.length - 1)) * W;
  const y = (v: number) => H - (v / (max * 1.12)) * (H - 16) - 8;

  const path = (key: 'inflow' | 'outflow') =>
    data
      .map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(d[key]).toFixed(1)}`)
      .join(' ');

  const areaIn = `${path('inflow')} L${x(data.length - 1).toFixed(1)},${H} L0,${H} Z`;
  const sumIn = data.reduce((a, b) => a + b.inflow, 0);
  const sumOut = data.reduce((a, b) => a + b.outflow, 0);
  const net = sumIn - sumOut;
  const hovered = hover !== null ? data[hover] : null;

  const fmtSum = (jt: number) =>
    jt >= 1000
      ? `Rp ${(jt / 1000).toFixed(2).replace('.', ',')} M`
      : `Rp ${jt.toLocaleString('id-ID')} jt`;

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 px-4 py-3">
        <div>
          <div className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-muted">
            Arus kas · Agent Keuangan
          </div>
          <h3 className="text-[13px] font-medium text-bone">
            Penerimaan vs pengeluaran ({range}h)
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <div className="hidden items-center gap-1.5 sm:flex">
            <button
              type="button"
              onClick={() => setVisible((v) => ({ ...v, inflow: !v.inflow }))}
              className={cn(
                'flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[8px] uppercase',
                visible.inflow ? 'text-emerald' : 'text-muted opacity-50',
              )}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald" /> Masuk
            </button>
            <button
              type="button"
              onClick={() => setVisible((v) => ({ ...v, outflow: !v.outflow }))}
              className={cn(
                'flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[8px] uppercase',
                visible.outflow ? 'text-sky' : 'text-muted opacity-50',
              )}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-sky" /> Keluar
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
        </div>
      </div>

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
            aria-label="Grafik arus kas 30 hari"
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
                strokeOpacity="0.1"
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
                strokeWidth="1.8"
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
              />
            )}
            {visible.outflow && (
              <path
                d={path('outflow')}
                fill="none"
                stroke="#7cc9f2"
                strokeOpacity="0.6"
                strokeWidth="1.3"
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
                  strokeOpacity="0.3"
                  strokeWidth="1"
                  vectorEffect="non-scaling-stroke"
                />
                {visible.inflow && (
                  <circle cx={x(hover)} cy={y(hovered.inflow)} r="3" fill="#10b981" />
                )}
                {visible.outflow && (
                  <circle cx={x(hover)} cy={y(hovered.outflow)} r="2.6" fill="#7cc9f2" />
                )}
              </>
            )}
          </svg>

          {hovered && hover !== null && (
            <div
              className="pointer-events-none absolute top-0 z-10 min-w-[110px] -translate-x-1/2 rounded-lg border border-line bg-ink/95 px-2 py-1.5 shadow-xl backdrop-blur"
              style={{
                left: `${Math.min(88, Math.max(12, (hover / Math.max(1, data.length - 1)) * 100))}%`,
              }}
            >
              <div className="font-mono text-[8px] uppercase tracking-[0.08em] text-muted">
                {hovered.label}
              </div>
              <div className="mt-1 flex items-center justify-between gap-3">
                <span className="flex items-center gap-1 text-[9px] text-mist">
                  <span className="h-1 w-1 rounded-full bg-emerald" /> Masuk
                </span>
                <span className="num font-mono text-[9px] text-bone">
                  {hovered.inflow} jt
                </span>
              </div>
              <div className="mt-0.5 flex items-center justify-between gap-3">
                <span className="flex items-center gap-1 text-[9px] text-mist">
                  <span className="h-1 w-1 rounded-full bg-sky" /> Keluar
                </span>
                <span className="num font-mono text-[9px] text-bone">
                  {hovered.outflow} jt
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-line/50 py-1.5 font-mono text-[7.5px] uppercase tracking-wide text-muted">
          <span>{data[0]?.label}</span>
          <span className="opacity-60">geser untuk detail</span>
          <span>{data[data.length - 1]?.label}</span>
        </div>
      </div>

      <div className="grid grid-cols-3 divide-x divide-line/60 border-t border-line/60">
        {[
          { label: 'Masuk', value: fmtSum(sumIn), color: '#10b981' },
          { label: 'Keluar', value: fmtSum(sumOut), color: '#7cc9f2' },
          {
            label: 'Bersih',
            value: fmtSum(net),
            color: net >= 0 ? '#eaf1ec' : '#ff8181',
          },
        ].map((s) => (
          <div key={s.label} className="px-3 py-2.5">
            <div className="flex items-center gap-1.5 font-mono text-[7.5px] uppercase tracking-[0.08em] text-muted">
              <span className="h-1 w-1 rounded-full" style={{ background: s.color }} />{' '}
              {s.label}
            </div>
            <div className="num mt-1 text-[12px] font-medium text-bone">{s.value}</div>
          </div>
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
          <span className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-muted">
            Log terbaru
          </span>
          <Chip color="#6fe6c0">
            <LiveDot color="#6fe6c0" /> live
          </Chip>
        </div>
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="flex items-center gap-1 font-mono text-[8px] uppercase tracking-[0.06em] text-muted transition-colors hover:text-emerald"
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
              <span className="mt-[3px] num font-mono text-[8px] text-muted">
                {l.time}
              </span>
              <span
                className="mt-[2px] grid h-5 w-5 shrink-0 place-items-center rounded-[5px] border border-line bg-[var(--wash)] font-mono text-[7px]"
                style={{ color: agent?.accent ?? '#10b981' }}
              >
                {agent?.initials ?? 'GM'}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[10px] leading-snug text-mist">
                  {l.text}
                </span>
                <span className="mt-0.5 flex items-center gap-1 font-mono text-[7.5px] uppercase tracking-[0.05em] text-muted/80">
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
  logs,
  agents,
  onOpenReport,
  onOpenAgent,
  onExport,
}: {
  reports: Report[];
  cashflow: CashflowPoint[];
  logs: LogEntry[];
  agents: Agent[];
  onOpenReport: (id: string) => void;
  onOpenAgent: (id: AgentId) => void;
  onExport: () => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="panel overflow-hidden p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <div className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-muted">
              Pusat laporan aplikasi
            </div>
            <h3 className="text-[13px] font-medium text-bone">
              6 modul terintegrasi · klik untuk analisa AI
            </h3>
          </div>
          <button
            type="button"
            onClick={onExport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-[var(--lift)] px-2.5 py-1.5 font-mono text-[8.5px] uppercase tracking-[0.06em] text-mist transition-colors hover:border-emerald/35 hover:text-emerald"
          >
            <Download size={10} /> Ekspor CSV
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
                    className="font-mono text-[8px] uppercase tracking-[0.1em]"
                    style={{ color: r.accent }}
                  >
                    {r.module}
                  </span>
                  <FileSpreadsheet
                    size={12}
                    className="text-muted transition-colors group-hover:text-emerald"
                  />
                </div>
                <div className="mt-1.5 text-[11.5px] font-medium text-bone">
                  {r.title}
                </div>
                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <span className="num text-[17px] font-medium tracking-[-0.02em] text-bone">
                    {r.headline}
                  </span>
                  <DeltaChip value={r.delta} tone={r.deltaTone} />
                </div>
                <div className="mt-0.5 truncate text-[9px] text-muted">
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

      <CashFlow cashflow={cashflow} />
      <LogPanel logs={logs} agents={agents} onOpenAgent={onOpenAgent} />
    </div>
  );
}

export function DecisionQueue({
  decisions,
  agents,
  onApprove,
  onReject,
  handledCount,
  readOnly = false,
}: {
  decisions: Decision[];
  agents: Agent[];
  onApprove: (id: string) => void;
  onReject: (id: string, reason: string) => void;
  handledCount: number;
  readOnly?: boolean;
}) {
  const [openSop, setOpenSop] = useState<string | null>(decisions[0]?.id ?? null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState(REJECT_REASONS[0]);

  return (
    <div className="panel overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-line/70 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="grid h-6 w-6 place-items-center rounded-md border border-amber/25 bg-amber/[0.08] text-amber">
            <Lock size={11} />
          </span>
          <div>
            <div className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-muted">
              Antrean keputusan
            </div>
            <h3 className="text-[12.5px] font-medium text-bone">
              Menunggu persetujuan Anda
            </h3>
          </div>
        </div>
        <Chip color="#f7b955">{decisions.length} menunggu</Chip>
      </div>

      <div className="space-y-2 p-3">
        {decisions.length === 0 && (
          <div className="rounded-xl border border-emerald/20 bg-emerald/[0.04] p-4 text-center">
            <CheckCircle2 size={20} className="mx-auto text-emerald" />
            <p className="mt-2 text-[11.5px] text-bone">Antrean bersih.</p>
            <p className="mt-1 text-[10px] leading-relaxed text-muted">
              Semua keputusan sudah Anda tandatangani. Agen melanjutkan pekerjaannya.
            </p>
          </div>
        )}

        {decisions.map((d) => {
          const agent = findAgent(agents, d.agentId);
          const Glyph = AGENT_ICONS[agent?.icon ?? 'manager'];
          const sopOpen = openSop === d.id;
          const isRejecting = rejecting === d.id;
          return (
            <div
              key={d.id}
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
                <span className="min-w-0 flex-1 truncate text-[10px] text-mist">
                  {agent.name}
                </span>
                <span
                  className={cn(
                    'rounded px-1.5 py-[2px] font-mono text-[7.5px] uppercase tracking-[0.06em]',
                    d.priority === 'Tinggi'
                      ? 'bg-rose/10 text-rose'
                      : 'bg-[var(--lift)] text-mist',
                  )}
                >
                  {d.priority}
                </span>
                <span className="font-mono text-[8px] text-muted">{d.requested}</span>
              </div>

              <h4 className="mt-2 text-[11.5px] font-medium leading-snug text-bone">
                {d.title}
              </h4>
              <p className="mt-1 text-[9.5px] leading-relaxed text-muted">
                {d.detail}
              </p>

              <div className="mt-2 flex items-start gap-1.5 rounded-md bg-emerald/[0.05] px-2 py-1.5">
                <Zap size={9} className="mt-[2px] shrink-0 text-emerald/80" />
                <span className="text-[8.5px] leading-relaxed text-emerald/90">
                  {d.impact}
                </span>
                <span className="ml-auto shrink-0 font-mono text-[8px] text-muted">
                  {d.cost}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setOpenSop(sopOpen ? null : d.id)}
                aria-expanded={sopOpen}
                className="mt-2 flex w-full items-center gap-1.5 text-left"
              >
                <ShieldCheck size={9} className="shrink-0 text-amber/80" />
                <span className="font-mono text-[8px] uppercase tracking-[0.05em] text-amber/90">
                  {d.sopCode}
                </span>
                <span className="flex-1 truncate text-[8.5px] text-muted">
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
                <p className="fade-in mt-1 rounded-md border-l border-amber/30 bg-amber/[0.04] px-2 py-1.5 text-[8.5px] leading-relaxed text-mist/90">
                  {d.sop}
                </p>
              )}

              {readOnly ? (
                <div className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-line/70 bg-[var(--wash)] px-2.5 py-2">
                  <Lock size={10} className="shrink-0 text-muted" />
                  <span className="text-[9px] text-muted">
                    Mode hanya lihat — persetujuan dinonaktifkan.
                  </span>
                </div>
              ) : !isRejecting ? (
                <div className="mt-2.5 flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => onApprove(d.id)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald px-2 py-2 text-[10px] font-medium text-on-accent transition-all hover:bg-[#34d399]"
                  >
                    <Check size={11} strokeWidth={2.6} /> Setujui & eksekusi
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRejecting(d.id);
                      setReason(REJECT_REASONS[0]);
                    }}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-line px-2.5 py-2 text-[10px] text-mist transition-colors hover:border-rose/35 hover:text-rose"
                  >
                    Tolak
                  </button>
                </div>
              ) : (
                <div className="fade-in mt-2.5 rounded-lg border border-rose/20 bg-rose/[0.035] p-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[8px] uppercase tracking-[0.08em] text-rose">
                      Alasan penolakan wajib
                    </span>
                    <button
                      type="button"
                      onClick={() => setRejecting(null)}
                      className="text-[9px] text-muted hover:text-bone"
                    >
                      Batal
                    </button>
                  </div>
                  <select
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    aria-label="Alasan penolakan"
                    className="mt-1.5 w-full appearance-none rounded-md border border-line bg-[var(--field)] px-2 py-1.5 text-[9.5px] text-mist outline-none focus:border-rose/40"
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
                        onReject(d.id, reason);
                        setRejecting(null);
                      }}
                      className="flex-1 rounded-md border border-rose/30 bg-rose/10 py-1.5 font-mono text-[8.5px] uppercase tracking-[0.06em] text-rose hover:bg-rose/15"
                    >
                      Kirim & catat SOP
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {handledCount > 0 && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald/15 bg-emerald/[0.03] px-2.5 py-2">
            <CheckCircle2 size={11} className="text-emerald" />
            <span className="flex-1 text-[9px] text-mist">
              {handledCount} keputusan dieksekusi sesi ini
            </span>
            <span className="font-mono text-[8px] uppercase text-muted">tercatat</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function KendaliSection(props: {
  projects: ProjectItem[];
  agents: Agent[];
  decisions: Decision[];
  reports: Report[];
  cashflow: CashflowPoint[];
  logs: LogEntry[];
  handledCount: number;
  onApprove: (id: string) => void;
  onReject: (id: string, reason: string) => void;
  onOpenReport: (id: string) => void;
  onOpenAgent: (id: AgentId) => void;
  onOpenProject: (id: string) => void;
  onExport: () => void;
  readOnly?: boolean;
}) {
  return (
    <section id="kendali" className="scroll-mt-24">
      <SectionHead
        index="02"
        eyebrow="Portofolio · keputusan · laporan"
        title="Ringkasan operasional."
        description="Proyek aktif, persetujuan yang menunggu Anda, dan laporan keseluruhan aplikasi."
        right={
          <div className="hidden items-center gap-2 sm:flex">
            <Chip color="#10b981">
              <ShieldCheck size={9} /> guardrail aktif
            </Chip>
            <span className="font-mono text-[8.5px] uppercase tracking-wide text-muted">
              data live
            </span>
          </div>
        }
        className="mb-4"
      />
      <div className="grid gap-3 xl:grid-cols-[minmax(0,0.86fr)_minmax(0,1.14fr)]">
        <div className="flex flex-col gap-3">
          <Reveal>
            <div id="proyek" className="scroll-mt-24">
              <ProjectList
                projects={props.projects}
                agents={props.agents}
                onOpenAgent={props.onOpenAgent}
                onOpenProject={props.onOpenProject}
              />
            </div>
          </Reveal>
          <Reveal delay={90}>
            <div id="keputusan" className="scroll-mt-24">
              <DecisionQueue
                decisions={props.decisions}
                agents={props.agents}
                onApprove={props.onApprove}
                onReject={props.onReject}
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
            logs={props.logs}
            agents={props.agents}
            onOpenReport={props.onOpenReport}
            onOpenAgent={props.onOpenAgent}
            onExport={props.onExport}
          />
        </div>
      </div>
    </section>
  );
}

