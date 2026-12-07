import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Lock,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  AUTONOMY_LEVELS,
  type Agent,
  type AgentId,
  type AgentRuntimeMap,
  type Autonomy,
  type Decision,
  type FuturisticDashboardData,
} from '../../../lib/dashboard/futuristicAdapter';
import { AtomOffice } from './AtomOffice';
import { Chip, LiveDot, useCountUp } from './primitives';

function CountMetric({
  target,
  decimals = 0,
  prefix = '',
  suffix = '',
  label,
  sub,
  toneColor,
}: {
  target: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  label: string;
  sub: string;
  toneColor?: string;
}) {
  const val = useCountUp(target, 900);
  const formatted =
    decimals > 0
      ? val.toFixed(decimals).replace('.', ',')
      : Math.round(val).toLocaleString('id-ID');
  return (
    <div className="panel-flat px-3 py-2.5">
      <div className="font-mono text-[8px] uppercase tracking-[0.1em] text-muted">
        {label}
      </div>
      <div
        className="num mt-1 text-[20px] font-medium leading-none tracking-[-0.03em] text-bone sm:text-[22px]"
        style={toneColor ? { color: toneColor } : undefined}
      >
        {prefix}
        {formatted}
        {suffix}
      </div>
      <div className="mt-1 truncate font-mono text-[8px] text-mist/80">{sub}</div>
    </div>
  );
}

export function HeroSection({
  userName,
  orgName,
  metrics,
  agents,
  runtime,
  systemActive,
  autonomy,
  decisions,
  onApprove,
  onSelectAgent,
  onOpenCommand,
}: {
  userName: string;
  orgName: string;
  metrics: FuturisticDashboardData['heroMetrics'];
  agents: Agent[];
  runtime: AgentRuntimeMap;
  systemActive: boolean;
  autonomy: Autonomy;
  decisions: Decision[];
  onApprove: (id: string) => void;
  onSelectAgent: (id: AgentId) => void;
  onOpenCommand: () => void;
}) {
  const pendingIds = new Set(decisions.map((d) => d.agentId));
  const topDecision = decisions[0];
  const autoMeta =
    AUTONOMY_LEVELS.find((l) => l.level === autonomy) ?? AUTONOMY_LEVELS[2];

  const todayLabel = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  return (
    <section aria-label="Ringkasan Kantor Utama">
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
        {/* Left command card */}
        <div className="panel noise panel-accent relative flex flex-col justify-between overflow-hidden p-5 sm:p-6">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Chip color={systemActive ? 'var(--color-emerald)' : 'var(--color-amber)'}>
                  <LiveDot color={systemActive ? 'var(--color-emerald)' : 'var(--color-amber)'} />
                  {systemActive ? 'Sistem aktif' : 'Sistem dijeda'}
                </Chip>
                <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted">
                  {orgName || 'FROYEK HQ'} · {todayLabel}
                </span>
              </div>
              <span className="inline-flex items-center gap-1 font-mono text-[8.5px] uppercase tracking-[0.08em] text-mint">
                <ShieldCheck size={10} /> Mode {autoMeta.tag}
              </span>
            </div>

            <h1 className="display mt-4 text-[26px] text-bone sm:text-[32px]">
              Selamat datang, {userName}.
            </h1>
            <p className="mt-2 max-w-xl text-[12px] leading-relaxed text-mist">
              Kantor utama memantau{' '}
              <span className="text-bone font-medium">{agents.length} agen otonom</span>{' '}
              dari tahap planning, proses SOP, realisasi lapangan, hingga analisa lintas modul.
            </p>

            {/* 4 live animated KPIs */}
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <CountMetric
                target={metrics.activeProjects}
                suffix={`/${metrics.totalProjects}`}
                label="Proyek aktif"
                sub={`Progres rata-rata ${metrics.avgProgress}%`}
                toneColor="var(--color-emerald)"
              />
              <CountMetric
                target={metrics.inflowJt}
                prefix="Rp "
                suffix=" jt"
                label="Kas masuk"
                sub={`Keluar Rp ${metrics.outflowJt} jt`}
                toneColor="var(--color-sky)"
              />
              <CountMetric
                target={metrics.attendancePresent}
                suffix={`/${metrics.attendanceTotal}`}
                label="SDM hadir"
                sub="Absensi hari ini"
                toneColor="var(--color-mint)"
              />
              <CountMetric
                target={metrics.pendingDecisions}
                label="Menunggu Anda"
                sub="Guardrail SOP aktif"
                toneColor={metrics.pendingDecisions > 0 ? 'var(--color-amber)' : 'var(--color-emerald)'}
              />
            </div>
          </div>

          {/* Bottom command bar & top pending decision */}
          <div className="mt-5 space-y-2.5">
            {topDecision ? (
              <div className="rounded-xl border border-amber/30 bg-amber/[0.06] p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-mono text-[8.5px] uppercase tracking-[0.1em] text-amber">
                      <AlertTriangle size={10} /> Butuh tanda tangan · {topDecision.sopCode}
                    </div>
                    <p className="mt-1 truncate text-[12px] font-medium text-bone">
                      {topDecision.title}
                    </p>
                    <p className="mt-0.5 truncate text-[10px] text-mist">
                      {topDecision.impact}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onApprove(topDecision.id)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald px-2.5 py-1.5 text-[10px] font-medium text-on-accent transition-colors hover:bg-[#34d399]"
                  >
                    <Check size={11} strokeWidth={2.5} /> Setujui
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 rounded-xl border border-emerald/25 bg-emerald/[0.05] px-3 py-2.5">
                <CheckCircle2 size={15} className="shrink-0 text-emerald" />
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-medium text-bone">
                    Tidak ada eskalasi tertunda
                  </p>
                  <p className="text-[9.5px] text-muted">
                    Seluruh agen menjalankan SOP rutin sesuai batas kewenangan.
                  </p>
                </div>
                <Lock size={12} className="shrink-0 text-emerald/60" />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenCommand}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald px-4 py-2.5 text-[11.5px] font-medium text-on-accent transition-all hover:bg-[#34d399] hover:shadow-[0_10px_28px_-10px_rgba(16,185,129,0.65)] sm:flex-none"
              >
                <Send size={13} /> Perintahkan Ruang GM
              </button>
              <a
                href="#kendali"
                className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-[var(--lift)] px-3.5 py-2.5 text-[11px] text-mist transition-colors hover:border-emerald/35 hover:text-bone"
              >
                <Sparkles size={12} className="text-emerald" /> Ringkasan & Laporan
                <ChevronRight size={12} />
              </a>
              <button
                type="button"
                onClick={() => onSelectAgent('gm')}
                className="ml-auto hidden items-center gap-1 font-mono text-[9px] uppercase tracking-[0.08em] text-muted hover:text-emerald sm:inline-flex"
              >
                Audit GM <ArrowUpRight size={11} />
              </button>
            </div>
          </div>
        </div>

        {/* Right 3D Atom Hive */}
        <AtomOffice
          agents={agents}
          runtime={runtime}
          systemActive={systemActive}
          pendingAgentIds={pendingIds}
          onSelectAgent={onSelectAgent}
        />
      </div>
    </section>
  );
}

