import { useState } from 'react';
import { Crown, Lock, Sparkles } from 'lucide-react';
import type {
  Agent,
  AgentId,
  AgentRuntimeMap,
} from '../../../lib/dashboard/futuristicAdapter';
import { cn } from '../../../utils/cn';
import { AGENT_ICONS, LiveDot } from './primitives';

const POSITIONS: Record<AgentId, { x: number; y: number }> = {
  gm: { x: 50, y: 47 },
  proyek: { x: 17, y: 21 },
  keuangan: { x: 83, y: 21 },
  cs: { x: 16, y: 74 },
  estimator: { x: 84, y: 74 },
  hrd: { x: 50, y: 85 },
};

function getNodeStatusColor(active: boolean, hasPending: boolean): string {
  if (!active) return '#ff8181'; // Merah = dijeda / non-aktif
  if (hasPending) return '#f7b955'; // Oranye = butuh persetujuan
  return '#10b981'; // Hijau = aktif / aman
}

function getNodeStatusLabel(active: boolean, hasPending: boolean): string {
  if (!active) return 'Dijeda / Gangguan';
  if (hasPending) return 'Butuh persetujuan';
  return 'Aktif';
}

export function AtomOffice3d({
  agents,
  runtime,
  systemActive,
  pendingAgentIds,
  pendingDecisionsCount,
  onSelectAgent,
  embedded = false,
}: {
  agents: Agent[];
  runtime: AgentRuntimeMap;
  systemActive: boolean;
  pendingAgentIds: Set<AgentId>;
  pendingDecisionsCount?: number;
  onSelectAgent: (id: AgentId) => void;
  embedded?: boolean;
}) {
  const [hovered, setHovered] = useState<AgentId | null>(null);
  const core = agents.find((a) => a.id === 'gm') ?? agents[0];
  const orbitAgents = agents.filter((a) => a.id !== 'gm');
  const hoveredAgent = hovered
    ? agents.find((a) => a.id === hovered) ?? core
    : core;

  if (!core) return null;

  const pendingTotal = pendingDecisionsCount ?? pendingAgentIds.size;

  return (
    <div
      data-testid="atom-office-3d-panel"
      aria-label="Denah Sarang Komando AI 3D"
      className={cn(
        'relative flex flex-col justify-between overflow-hidden',
        embedded
          ? 'panel-flat flex-1 p-3.5 sm:p-4'
          : 'panel force-dark noise panel-accent h-full p-4 sm:p-5',
      )}
    >
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 z-0 h-[300px] w-[300px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-[80px]"
        style={{
          background:
            'radial-gradient(circle, rgba(16,185,129,0.16), rgba(111,230,192,0.05) 48%, transparent 74%)',
        }}
        aria-hidden
      />

      {/* Header */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-emerald" />
          <span className="mono-label text-[11px] font-semibold text-bone">
            Sarang Komando 3D
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {pendingTotal > 0 && (
            <span
              title={`${pendingTotal} persetujuan menunggu (${pendingAgentIds.size} agen terdampak)`}
              className="inline-flex items-center gap-1 rounded-full border border-amber/35 bg-amber/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-amber"
            >
              <Lock size={10} /> {pendingTotal} menunggu
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-[var(--lift)] px-2.5 py-0.5 font-mono text-[11px] text-mist">
            <LiveDot color={systemActive ? '#10b981' : '#f7b955'} />
            {systemActive ? `${agents.length} agen` : 'dijeda'}
          </span>
        </div>
      </div>

      {/* Mobile Grid (< sm / 390px): Icon on top, Role below, % & status dot */}
      <div className="relative z-10 my-3 grid grid-cols-3 gap-2 sm:hidden">
        {agents.map((a) => {
          const Glyph = AGENT_ICONS[a.icon] ?? Crown;
          const active = systemActive && (runtime[a.id]?.online ?? a.online);
          const hasPending = pendingAgentIds.has(a.id);
          const statusColor = getNodeStatusColor(active, hasPending);
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => onSelectAgent(a.id)}
              data-testid={`atom-node-mobile-${a.id}`}
              aria-label={`Buka ringkasan ${a.name}`}
              className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-line/80 bg-panel/95 px-2 py-2.5 text-center shadow-xs transition-colors hover:border-emerald/45"
            >
              <span
                className="relative grid h-9 w-9 place-items-center rounded-xl border"
                style={{
                  borderColor: `${a.accent}45`,
                  background: `${a.accent}18`,
                  color: active ? a.accent : '#97b2a8',
                }}
              >
                <Glyph size={16} strokeWidth={1.8} />
                <span
                  className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-panel"
                  style={{ background: statusColor }}
                  title={getNodeStatusLabel(active, hasPending)}
                />
              </span>
              <span className="text-[11.5px] font-semibold leading-tight text-bone">
                {a.call}
              </span>
              <span className="num font-mono text-[11px] text-mist">
                {active ? `${a.progress}%` : 'Dijeda'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Desktop 3D Orbital Arena (>= sm) */}
      <div className="relative my-2 hidden flex-1 items-center justify-center sm:flex">
        <div
          className={cn(
            'relative w-full max-w-[460px]',
            embedded ? 'h-[270px]' : 'h-[320px]',
          )}
          style={{ perspective: '1200px' }}
        >
          {/* Tilted 3D orbit rings + links */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              transform: 'rotateX(16deg) rotateY(-5deg)',
              transformStyle: 'preserve-3d',
            }}
            aria-hidden
          >
            <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible">
              <defs>
                <radialGradient id="atomCoreGlow" cx="50%" cy="47%" r="50%">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.24" />
                  <stop offset="65%" stopColor="#10b981" stopOpacity="0.06" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
                </radialGradient>
              </defs>

              <circle cx="50" cy="47" r="24" fill="url(#atomCoreGlow)" />

              <g className="spin-slow" style={{ transformOrigin: '50px 47px' }}>
                <ellipse
                  cx="50"
                  cy="47"
                  rx="40"
                  ry="24"
                  fill="none"
                  stroke="#10b981"
                  strokeOpacity="0.18"
                  strokeWidth="0.35"
                  strokeDasharray="1.8 2.4"
                  transform="rotate(22 50 47)"
                />
                <ellipse
                  cx="50"
                  cy="47"
                  rx="40"
                  ry="24"
                  fill="none"
                  stroke="#7cc9f2"
                  strokeOpacity="0.15"
                  strokeWidth="0.35"
                  strokeDasharray="1.8 2.4"
                  transform="rotate(-32 50 47)"
                />
              </g>
              <g className="spin-slow-rev" style={{ transformOrigin: '50px 47px' }}>
                <circle
                  cx="50"
                  cy="47"
                  r="33"
                  fill="none"
                  stroke="#93a69f"
                  strokeOpacity="0.1"
                  strokeWidth="0.3"
                  strokeDasharray="1 2.2"
                />
              </g>

              {orbitAgents.map((a) => {
                const pos = POSITIONS[a.id];
                const isHover = hovered === a.id || hovered === 'gm';
                const active = systemActive && (runtime[a.id]?.online ?? a.online);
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
                      className={active ? 'dash-flow' : ''}
                    />
                    {active && (
                      <circle r="0.85" fill={a.accent} opacity="0.85">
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

          {/* Central GM Nucleus (Icon on top, "GM" role label below) */}
          {(() => {
            const gmActive = systemActive && (runtime.gm?.online ?? core.online);
            const gmPending = pendingAgentIds.has('gm');
            const gmStatusColor = getNodeStatusColor(gmActive, gmPending);
            return (
              <button
                type="button"
                onClick={() => onSelectAgent('gm')}
                onMouseEnter={() => setHovered('gm')}
                onMouseLeave={() => setHovered(null)}
                data-testid="atom-node-gm"
                aria-label={`Buka ringkasan ${core.name}`}
                style={{ left: `${POSITIONS.gm.x}%`, top: `${POSITIONS.gm.y}%` }}
                className="group absolute z-20 -translate-x-1/2 -translate-y-1/2 focus-visible:outline-none"
              >
                <div
                  className="flex min-w-[82px] flex-col items-center gap-1 rounded-2xl border border-emerald/45 bg-panel/95 px-3.5 py-2 backdrop-blur-md transition-transform duration-200 group-hover:scale-105"
                  style={{
                    boxShadow:
                      '0 10px 26px -10px rgba(16,185,129,0.4), inset 0 0 0 1px rgba(16,185,129,0.08)',
                  }}
                >
                  <span className="relative grid h-8 w-8 place-items-center rounded-xl border border-emerald/40 bg-emerald/15 text-emerald">
                    <Crown size={18} strokeWidth={1.8} />
                    <span
                      className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-panel"
                      style={{ background: gmStatusColor }}
                      title={getNodeStatusLabel(gmActive, gmPending)}
                    />
                  </span>
                  <span className="text-[11.5px] font-semibold leading-none text-bone">
                    GM
                  </span>
                  <span className="num font-mono text-[11px] leading-none text-mist">
                    {gmActive ? `${core.progress}%` : 'Dijeda'}
                  </span>
                </div>
              </button>
            );
          })()}

          {/* 5 Orbiting Division Nodes: Icon on top, Role Name clearly below icon */}
          {orbitAgents.map((a) => {
            const pos = POSITIONS[a.id];
            const Glyph = AGENT_ICONS[a.icon] ?? Crown;
            const active = systemActive && (runtime[a.id]?.online ?? a.online);
            const hasPending = pendingAgentIds.has(a.id);
            const isHover = hovered === a.id;
            const statusColor = getNodeStatusColor(active, hasPending);

            return (
              <button
                key={a.id}
                type="button"
                onClick={() => onSelectAgent(a.id)}
                onMouseEnter={() => setHovered(a.id)}
                onMouseLeave={() => setHovered(null)}
                data-testid={`atom-node-${a.id}`}
                aria-label={`Buka ringkasan ${a.name}`}
                style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                className={cn(
                  'group absolute z-20 -translate-x-1/2 -translate-y-1/2 transition-transform duration-200 hover:scale-105 focus-visible:outline-none',
                  active && 'float-y',
                )}
              >
                <div
                  className="flex min-w-[84px] flex-col items-center gap-1 rounded-2xl border px-2.5 py-2 backdrop-blur-md transition-all"
                  style={{
                    borderColor: isHover
                      ? a.accent
                      : hasPending
                        ? 'rgba(247,185,85,0.55)'
                        : `${a.accent}42`,
                    background: isHover
                      ? 'var(--color-panel-2)'
                      : 'var(--color-panel)',
                    boxShadow: isHover
                      ? `0 10px 26px -10px ${a.accent}55`
                      : '0 8px 18px -12px rgba(15,23,42,0.24)',
                  }}
                >
                  <span
                    className="relative grid h-7 w-7 shrink-0 place-items-center rounded-lg border"
                    style={{
                      borderColor: `${a.accent}45`,
                      background: `${a.accent}18`,
                      color: active ? a.accent : '#97b2a8',
                    }}
                  >
                    <Glyph size={14} strokeWidth={1.8} />
                    <span
                      className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-panel"
                      style={{ background: statusColor }}
                      title={getNodeStatusLabel(active, hasPending)}
                    />
                  </span>
                  <span className="whitespace-nowrap text-[11.5px] font-semibold leading-none text-bone">
                    {a.call}
                  </span>
                  <span className="num font-mono text-[11px] leading-none text-mist">
                    {active ? `${a.progress}%` : 'Dijeda'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Legend + Hovered focus footer */}
      <div className="relative z-10 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border border-line/60 bg-[var(--wash)]/80 px-3 py-1.5 text-[11px] text-mist">
          <span className="font-mono text-[11px] text-mist">
            % = kelengkapan data agent
          </span>
          <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#10b981]" /> Aktif
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#f7b955]" /> Persetujuan
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#ff8181]" /> Dijeda
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-xl border border-line/80 bg-[var(--wash)] px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <Sparkles
              size={13}
              style={{ color: hoveredAgent.accent }}
              className="shrink-0"
            />
            <span
              className="truncate text-[12px] font-semibold text-bone"
              title={`${hoveredAgent.name} — ${hoveredAgent.focus}`}
            >
              {hoveredAgent.name}
            </span>
            <span className="hidden truncate text-[11px] text-mist md:inline">
              · {hoveredAgent.focus}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onSelectAgent(hoveredAgent.id)}
            className="shrink-0 font-mono text-[11px] font-medium text-emerald hover:underline"
          >
            Ringkasan →
          </button>
        </div>
      </div>
    </div>
  );
}
