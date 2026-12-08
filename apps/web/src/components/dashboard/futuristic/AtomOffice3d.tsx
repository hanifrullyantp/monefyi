import { useEffect, useState } from 'react';
import { Crown, Lock, Sparkles } from 'lucide-react';
import type {
  Agent,
  AgentId,
  AgentRuntimeMap,
} from '../../../lib/dashboard/futuristicAdapter';
import type { AgentWorkSummary } from '../../../services/workItemsService';
import { formatWorkRatioBadge } from '../../../lib/agent/workItemLabels';
import { cn } from '../../../utils/cn';
import { AGENT_ICONS, LiveDot } from './primitives';

const POSITIONS: Record<AgentId, { x: number; y: number }> = {
  gm: { x: 50, y: 47 },
  proyek: { x: 18, y: 20 },
  keuangan: { x: 82, y: 20 },
  hrd: { x: 13, y: 55 },
  purchasing: { x: 87, y: 55 },
  cs: { x: 24, y: 84 },
  estimator: { x: 76, y: 84 },
};

function resolveNodeStatus(
  active: boolean,
  engineActive: boolean,
  summary?: AgentWorkSummary,
  hasPendingFallback = false,
): { color: string; label: string; cornerText: string | null } {
  if (!engineActive) {
    return { color: '#94a3b8', label: 'Belum aktif', cornerText: 'Belum aktif' };
  }
  if (!active) {
    return { color: '#ff8181', label: 'Dijeda', cornerText: 'Dijeda' };
  }
  if (summary && summary.perluAndaCount > 0) {
    return {
      color: '#f59e0b',
      label: `${summary.perluAndaCount} perlu keputusan Anda`,
      cornerText: `${summary.perluAndaCount} perlu`,
    };
  }
  if (!summary && hasPendingFallback) {
    return { color: '#f59e0b', label: 'Butuh persetujuan Anda', cornerText: 'Perlu Anda' };
  }
  if (summary && summary.sedangDikerjakanCount > 0) {
    return {
      color: '#10b981',
      label: `Sedang mengerjakan ${summary.sedangDikerjakanCount}`,
      cornerText: `${summary.sedangDikerjakanCount} jalan`,
    };
  }
  if (summary && summary.menungguGiliranCount > 0) {
    return {
      color: '#38bdf8',
      label: `${summary.menungguGiliranCount} menunggu giliran`,
      cornerText: `${summary.menungguGiliranCount} antre`,
    };
  }
  return { color: '#10b981', label: 'Siaga', cornerText: null };
}

export function AtomOffice3d({
  agents,
  runtime,
  systemActive,
  pendingAgentIds,
  pendingDecisionsCount,
  workSummaries,
  selectedAgentId,
  onSelectAgent,
  embedded = false,
}: {
  agents: Agent[];
  runtime: AgentRuntimeMap;
  systemActive: boolean;
  pendingAgentIds: Set<AgentId>;
  pendingDecisionsCount?: number;
  workSummaries?: Record<AgentId, AgentWorkSummary>;
  selectedAgentId?: AgentId;
  onSelectAgent: (id: AgentId) => void;
  embedded?: boolean;
}) {
  const [hovered, setHovered] = useState<AgentId | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const core = agents.find((a) => a.id === 'gm') ?? agents[0];
  const orbitAgents = agents.filter((a) => a.id !== 'gm');
  const focusId = hovered ?? selectedAgentId ?? 'gm';
  const focusAgent = agents.find((a) => a.id === focusId) ?? core;

  if (!core) return null;

  const pendingTotal = pendingDecisionsCount ?? pendingAgentIds.size;
  const focusSummary = workSummaries?.[focusAgent.id];
  const focusStatusLine =
    focusSummary?.oneLineStatus ??
    (!focusAgent.engineActive ? 'Belum diaktifkan di sistem' : focusAgent.focus);

  return (
    <div
      data-testid="atom-office-3d-panel"
      aria-label="Sarang 7 Agen Resmi Froyek"
      className={cn(
        'relative flex flex-col justify-between overflow-hidden',
        embedded
          ? 'panel-flat flex-1 p-3.5 sm:p-4'
          : 'panel noise panel-accent h-full p-4 sm:p-5',
      )}
    >
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 z-0 h-[280px] w-[280px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-[80px]"
        style={{
          background:
            'radial-gradient(circle, rgba(16,185,129,0.14), rgba(111,230,192,0.04) 48%, transparent 74%)',
        }}
        aria-hidden
      />

      {/* Header */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-emerald" />
          <span className="mono-label text-[11px] font-semibold text-bone">
            Sarang 7 Agen Resmi
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {pendingTotal > 0 && (
            <span
              title={`${pendingTotal} pekerjaan menunggu keputusan Anda`}
              className="inline-flex items-center gap-1 rounded-full border border-amber/35 bg-amber/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber"
            >
              <Lock size={10} /> {pendingTotal} perlu Anda
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-[var(--lift)] px-2.5 py-0.5 text-[11px] font-medium text-mist">
            <LiveDot color={systemActive ? '#10b981' : '#f7b955'} />
            {systemActive ? `${agents.filter((a) => a.engineActive).length} aktif · ${agents.length} agen` : 'Semua dijeda'}
          </span>
        </div>
      </div>

      {/* Mobile Grid (< sm): 7 agen dalam kartu rapi 2 kolom */}
      <div className="relative z-10 my-3 grid grid-cols-2 gap-2 sm:hidden">
        {agents.map((a) => {
          const Glyph = AGENT_ICONS[a.icon] ?? Crown;
          const summary = workSummaries?.[a.id];
          const engineActive = summary?.engineActive ?? a.engineActive;
          const active = engineActive && systemActive && (runtime[a.id]?.online ?? a.online);
          const hasPending = pendingAgentIds.has(a.id);
          const metaStatus = resolveNodeStatus(active, engineActive, summary, hasPending);
          const ratioText = summary
            ? summary.ratioBadge
            : formatWorkRatioBadge(0, a.pending, engineActive);
          const isSelected = selectedAgentId === a.id;

          return (
            <button
              key={a.id}
              type="button"
              onClick={() => onSelectAgent(a.id)}
              data-testid={`atom-node-mobile-${a.id}`}
              aria-label={`Pilih ${a.name}: ${metaStatus.label}`}
              className={cn(
                'flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-center shadow-xs transition-colors',
                isSelected
                  ? 'border-emerald bg-emerald/10'
                  : !engineActive
                    ? 'border-dashed border-line bg-panel/75 opacity-85'
                    : 'border-line/80 bg-panel/95 hover:border-emerald/45',
              )}
            >
              <span
                className="relative grid h-8 w-8 place-items-center rounded-xl border"
                style={{
                  borderColor: `${a.accent}45`,
                  background: `${a.accent}18`,
                  color: active ? a.accent : '#94a3b8',
                }}
              >
                <Glyph size={15} strokeWidth={1.8} />
                <span
                  className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-panel"
                  style={{ background: metaStatus.color }}
                  title={metaStatus.label}
                />
              </span>
              <span className="truncate w-full text-[11.5px] font-semibold leading-tight text-bone">
                {a.call}
              </span>
              <span className="num text-[11px] font-medium text-mist">
                {ratioText}
              </span>
              <span className="line-clamp-1 text-[10px] text-muted">
                {metaStatus.cornerText ?? (active ? 'Siaga' : 'Dijeda')}
              </span>
            </button>
          );
        })}
      </div>

      {/* Desktop Orbital Arena (>= sm): GM di pusat + 6 spesialis mengelilingi */}
      <div className="relative my-2 hidden flex-1 items-center justify-center sm:flex">
        <div
          className={cn(
            'relative w-full max-w-[490px]',
            embedded ? 'h-[290px]' : 'h-[340px]',
          )}
          style={{ perspective: '1200px' }}
        >
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              transform: 'rotateX(14deg) rotateY(-4deg)',
              transformStyle: 'preserve-3d',
            }}
            aria-hidden
          >
            <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible">
              <defs>
                <radialGradient id="atomCoreGlow" cx="50%" cy="47%" r="50%">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.2" />
                  <stop offset="65%" stopColor="#10b981" stopOpacity="0.05" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
                </radialGradient>
              </defs>

              <circle cx="50" cy="47" r="24" fill="url(#atomCoreGlow)" />

              <g className={reducedMotion ? '' : 'spin-slow'} style={{ transformOrigin: '50px 47px' }}>
                <ellipse
                  cx="50"
                  cy="47"
                  rx="42"
                  ry="25"
                  fill="none"
                  stroke="#10b981"
                  strokeOpacity="0.16"
                  strokeWidth="0.35"
                  strokeDasharray="1.8 2.4"
                  transform="rotate(20 50 47)"
                />
                <ellipse
                  cx="50"
                  cy="47"
                  rx="42"
                  ry="25"
                  fill="none"
                  stroke="#38bdf8"
                  strokeOpacity="0.14"
                  strokeWidth="0.35"
                  strokeDasharray="1.8 2.4"
                  transform="rotate(-28 50 47)"
                />
              </g>
              <g className={reducedMotion ? '' : 'spin-slow-rev'} style={{ transformOrigin: '50px 47px' }}>
                <circle
                  cx="50"
                  cy="47"
                  r="35"
                  fill="none"
                  stroke="#93a69f"
                  strokeOpacity="0.1"
                  strokeWidth="0.3"
                  strokeDasharray="1 2.2"
                />
              </g>

              {orbitAgents.map((a) => {
                const pos = POSITIONS[a.id];
                const isHover = hovered === a.id || hovered === 'gm' || selectedAgentId === a.id;
                const active = a.engineActive && systemActive && (runtime[a.id]?.online ?? a.online);
                return (
                  <g key={`link-${a.id}`}>
                    <line
                      x1="50"
                      y1="47"
                      x2={pos.x}
                      y2={pos.y}
                      stroke={a.accent}
                      strokeOpacity={isHover ? 0.65 : active ? 0.28 : 0.1}
                      strokeWidth={isHover ? '0.65' : '0.4'}
                      strokeDasharray={!a.engineActive ? '1.2 1.8' : undefined}
                      className={active && !reducedMotion ? 'dash-flow' : ''}
                    />
                    {active && !reducedMotion && (
                      <circle r="0.8" fill={a.accent} opacity="0.85">
                        <animateMotion
                          dur={
                            a.id === 'proyek'
                              ? '3.4s'
                              : a.id === 'keuangan'
                                ? '4.1s'
                                : '4.8s'
                          }
                          repeatCount="indefinite"
                          path={`M 50 47 L ${pos.x} ${pos.y}`}
                        />
                      </circle>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Central GM Nucleus */}
          {(() => {
            const gmSummary = workSummaries?.gm;
            const gmActive = systemActive && (runtime.gm?.online ?? core.online);
            const gmPending = pendingAgentIds.has('gm');
            const gmStatus = resolveNodeStatus(gmActive, true, gmSummary, gmPending);
            const gmRatio = gmSummary ? gmSummary.ratioBadge : formatWorkRatioBadge(0, core.pending, true);
            const isSelected = selectedAgentId === 'gm';
            return (
              <button
                type="button"
                onClick={() => onSelectAgent('gm')}
                onMouseEnter={() => setHovered('gm')}
                onMouseLeave={() => setHovered(null)}
                data-testid="atom-node-gm"
                aria-label={`Pilih ${core.name}: ${gmStatus.label}`}
                style={{ left: `${POSITIONS.gm.x}%`, top: `${POSITIONS.gm.y}%` }}
                className="group absolute z-20 -translate-x-1/2 -translate-y-1/2 focus-visible:outline-none"
              >
                <div
                  className={cn(
                    'flex min-w-[88px] flex-col items-center gap-1 rounded-2xl border bg-panel/95 px-3 py-2 backdrop-blur-md transition-transform duration-200 group-hover:scale-105',
                    isSelected ? 'border-emerald ring-2 ring-emerald/35' : 'border-emerald/45',
                  )}
                  style={{
                    boxShadow:
                      '0 10px 26px -10px rgba(16,185,129,0.38), inset 0 0 0 1px rgba(16,185,129,0.08)',
                  }}
                >
                  <span className="relative grid h-8 w-8 place-items-center rounded-xl border border-emerald/40 bg-emerald/15 text-emerald">
                    <Crown size={18} strokeWidth={1.8} />
                    <span
                      className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-panel"
                      style={{ background: gmStatus.color }}
                      title={gmStatus.label}
                    />
                  </span>
                  <span className="text-[11.5px] font-semibold leading-none text-bone">
                    GM
                  </span>
                  <span className="num text-[10.5px] font-semibold leading-none text-mist">
                    {gmRatio}
                  </span>
                </div>
              </button>
            );
          })()}

          {/* 6 Orbiting Agents */}
          {orbitAgents.map((a) => {
            const pos = POSITIONS[a.id];
            const Glyph = AGENT_ICONS[a.icon] ?? Crown;
            const summary = workSummaries?.[a.id];
            const engineActive = summary?.engineActive ?? a.engineActive;
            const active = engineActive && systemActive && (runtime[a.id]?.online ?? a.online);
            const hasPending = pendingAgentIds.has(a.id);
            const isHover = hovered === a.id || selectedAgentId === a.id;
            const status = resolveNodeStatus(active, engineActive, summary, hasPending);
            const ratioText = summary
              ? summary.ratioBadge
              : formatWorkRatioBadge(0, a.pending, engineActive);

            return (
              <button
                key={a.id}
                type="button"
                onClick={() => onSelectAgent(a.id)}
                onMouseEnter={() => setHovered(a.id)}
                onMouseLeave={() => setHovered(null)}
                data-testid={`atom-node-${a.id}`}
                aria-label={`Pilih ${a.name}: ${status.label}`}
                style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                className={cn(
                  'group absolute z-20 -translate-x-1/2 -translate-y-1/2 transition-transform duration-200 hover:scale-105 focus-visible:outline-none',
                  active && !reducedMotion && 'float-y',
                )}
              >
                <div
                  className={cn(
                    'flex min-w-[86px] flex-col items-center gap-0.5 rounded-2xl border px-2.5 py-2 backdrop-blur-md transition-all',
                    !engineActive && 'border-dashed opacity-85',
                    selectedAgentId === a.id && 'ring-2 ring-emerald/40',
                  )}
                  style={{
                    borderColor: isHover
                      ? a.accent
                      : status.cornerText && engineActive
                        ? 'rgba(245,158,11,0.55)'
                        : `${a.accent}42`,
                    background: isHover ? 'var(--color-panel-2)' : 'var(--color-panel)',
                    boxShadow: isHover
                      ? `0 10px 26px -10px ${a.accent}55`
                      : '0 8px 18px -12px rgba(15,23,42,0.2)',
                  }}
                >
                  <span
                    className="relative grid h-7 w-7 shrink-0 place-items-center rounded-lg border"
                    style={{
                      borderColor: `${a.accent}45`,
                      background: `${a.accent}18`,
                      color: active ? a.accent : '#94a3b8',
                    }}
                  >
                    <Glyph size={14} strokeWidth={1.8} />
                    <span
                      className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-panel"
                      style={{ background: status.color }}
                      title={status.label}
                    />
                  </span>
                  <span className="mt-0.5 whitespace-nowrap text-[11px] font-semibold leading-none text-bone">
                    {a.call}
                  </span>
                  <span className="num text-[10.5px] font-medium leading-tight text-mist">
                    {ratioText}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Legend + Fokus agen terpilih */}
      <div className="relative z-10 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border border-line/60 bg-[var(--wash)]/80 px-3 py-1.5 text-[11px] text-mist">
          <span>Angka = selesai/total pekerjaan</span>
          <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#10b981]" /> Aktif
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#f59e0b]" /> Perlu Anda
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#94a3b8]" /> Dijeda / Belum aktif
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-xl border border-line/80 bg-[var(--wash)] px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <Sparkles
              size={13}
              style={{ color: focusAgent.accent }}
              className="shrink-0"
            />
            <span
              className="truncate text-[12px] font-semibold text-bone"
              title={`${focusAgent.name} — ${focusStatusLine}`}
            >
              {focusAgent.name}
            </span>
            <span className="hidden truncate text-[11px] text-mist md:inline">
              · {focusStatusLine}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onSelectAgent(focusAgent.id)}
            className="shrink-0 text-[11.5px] font-semibold text-emerald hover:underline"
          >
            Lihat detail →
          </button>
        </div>
      </div>
    </div>
  );
}
