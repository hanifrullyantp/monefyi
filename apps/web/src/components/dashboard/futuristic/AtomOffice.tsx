import { useState } from 'react';
import { Crown, Lock, Sparkles } from 'lucide-react';
import type {
  Agent,
  AgentId,
  AgentRuntimeMap,
} from '../../../lib/dashboard/futuristicAdapter';
import { cn } from '../../../utils/cn';
import { AGENT_ICONS, LiveDot } from './primitives';

const POSITIONS: Record<AgentId, { x: number; y: number; side: 'left' | 'right' }> = {
  gm: { x: 50, y: 50, side: 'right' },
  proyek: { x: 20, y: 24, side: 'left' },
  keuangan: { x: 80, y: 24, side: 'right' },
  estimator: { x: 82, y: 69, side: 'right' },
  hrd: { x: 50, y: 84, side: 'right' },
  cs: { x: 18, y: 69, side: 'left' },
};

export function AtomOffice({
  agents,
  runtime,
  systemActive,
  pendingAgentIds,
  onSelectAgent,
}: {
  agents: Agent[];
  runtime: AgentRuntimeMap;
  systemActive: boolean;
  pendingAgentIds: Set<AgentId>;
  onSelectAgent: (id: AgentId) => void;
}) {
  const [hovered, setHovered] = useState<AgentId | null>(null);
  const core = agents.find((a) => a.id === 'gm') ?? agents[0];
  const orbitAgents = agents.filter((a) => a.id !== 'gm');
  const hoveredAgent = hovered ? agents.find((a) => a.id === hovered) ?? core : core;

  if (!core) return null;

  return (
    <div className="panel noise panel-accent relative flex h-full flex-col justify-between overflow-hidden p-4 sm:p-5">
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 -z-0 h-[360px] w-[360px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-[90px]"
        style={{
          background:
            'radial-gradient(circle, rgba(16,185,129,0.18), rgba(111,230,192,0.06) 45%, transparent 72%)',
        }}
        aria-hidden
      />

      {/* header */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald" />
          <span className="mono-label text-[9.5px]">Sarang komando · atom 3d</span>
        </div>
        <div className="flex items-center gap-1.5">
          {pendingAgentIds.size > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber/30 bg-amber/10 px-2 py-[2px] font-mono text-[8.5px] uppercase tracking-wide text-amber">
              <Lock size={8} /> {pendingAgentIds.size} tunggu
            </span>
          )}
          <span className="inline-flex items-center gap-1 rounded-full border border-line bg-[var(--lift)] px-2 py-[2px] font-mono text-[8.5px] uppercase tracking-wide text-mist">
            <LiveDot color={systemActive ? '#10b981' : '#f7b955'} />
            {systemActive ? `${agents.length} node` : 'dijeda'}
          </span>
        </div>
      </div>

      {/* 3D Orbital Arena */}
      <div className="relative my-2 flex flex-1 items-center justify-center py-2">
        <div
          className="relative h-[310px] w-full max-w-[390px] sm:h-[340px]"
          style={{ perspective: '1200px' }}
        >
          {/* Tilted 3D orbit rings */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{ transform: 'rotateX(16deg) rotateY(-6deg)', transformStyle: 'preserve-3d' }}
            aria-hidden
          >
            <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible">
              <defs>
                <radialGradient id="atomCoreGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.28" />
                  <stop offset="65%" stopColor="#10b981" stopOpacity="0.06" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
                </radialGradient>
              </defs>

              <circle cx="50" cy="50" r="26" fill="url(#atomCoreGlow)" />

              {/* Orbital ellipses */}
              <g className="spin-slow" style={{ transformOrigin: '50px 50px' }}>
                <ellipse
                  cx="50"
                  cy="50"
                  rx="41"
                  ry="25"
                  fill="none"
                  stroke="#10b981"
                  strokeOpacity="0.2"
                  strokeWidth="0.35"
                  strokeDasharray="1.8 2.4"
                  transform="rotate(24 50 50)"
                />
                <ellipse
                  cx="50"
                  cy="50"
                  rx="41"
                  ry="25"
                  fill="none"
                  stroke="#7cc9f2"
                  strokeOpacity="0.16"
                  strokeWidth="0.35"
                  strokeDasharray="1.8 2.4"
                  transform="rotate(-34 50 50)"
                />
              </g>
              <g className="spin-slow-rev" style={{ transformOrigin: '50px 50px' }}>
                <circle
                  cx="50"
                  cy="50"
                  r="34"
                  fill="none"
                  stroke="#93a69f"
                  strokeOpacity="0.1"
                  strokeWidth="0.3"
                  strokeDasharray="1 2.2"
                />
              </g>

              {/* Connection vectors from GM to each division */}
              {orbitAgents.map((a) => {
                const pos = POSITIONS[a.id];
                const isHover = hovered === a.id || hovered === 'gm';
                const active = systemActive && (runtime[a.id]?.online ?? a.online);
                return (
                  <g key={`link-${a.id}`}>
                    <line
                      x1="50"
                      y1="50"
                      x2={pos.x}
                      y2={pos.y}
                      stroke={a.accent}
                      strokeOpacity={isHover ? 0.65 : active ? 0.25 : 0.08}
                      strokeWidth={isHover ? '0.65' : '0.4'}
                      className={active ? 'dash-flow' : ''}
                    />
                    {active && (
                      <circle r="0.9" fill={a.accent} opacity="0.85">
                        <animateMotion
                          dur={a.id === 'proyek' ? '3.4s' : a.id === 'keuangan' ? '4.1s' : '4.8s'}
                          repeatCount="indefinite"
                          path={`M 50 50 L ${pos.x} ${pos.y}`}
                        />
                      </circle>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Central GM Nucleus */}
          <button
            type="button"
            onClick={() => onSelectAgent('gm')}
            onMouseEnter={() => setHovered('gm')}
            onMouseLeave={() => setHovered(null)}
            aria-label={`Buka laporan ${core.name}`}
            className="group absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 focus-visible:outline-none"
          >
            <div className="relative grid h-[76px] w-[76px] place-items-center rounded-full border border-emerald/45 bg-[radial-gradient(circle_at_30%_25%,rgba(16,185,129,0.28),var(--color-panel)_74%)] shadow-[0_0_32px_-8px_rgba(16,185,129,0.42)] transition-transform duration-300 group-hover:scale-105">
              <span
                className="ring-pulse pointer-events-none absolute inset-[-6px] rounded-full border border-emerald/40"
                aria-hidden
              />
              <Crown size={22} className="text-emerald" strokeWidth={1.8} />
              <span className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.16em] text-bone">
                GM
              </span>
            </div>
          </button>

          {/* 5 Orbiting Division Nodes */}
          {orbitAgents.map((a) => {
            const pos = POSITIONS[a.id];
            const Glyph = AGENT_ICONS[a.icon] ?? Crown;
            const active = systemActive && (runtime[a.id]?.online ?? a.online);
            const hasPending = pendingAgentIds.has(a.id);
            const isHover = hovered === a.id;

            return (
              <button
                key={a.id}
                type="button"
                onClick={() => onSelectAgent(a.id)}
                onMouseEnter={() => setHovered(a.id)}
                onMouseLeave={() => setHovered(null)}
                aria-label={`Buka laporan ${a.name}`}
                style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                className={cn(
                  'group absolute z-20 -translate-x-1/2 -translate-y-1/2 transition-transform duration-300 hover:scale-105 focus-visible:outline-none',
                  active && 'float-y',
                )}
              >
                <div
                  className="relative flex items-center gap-2 rounded-2xl border px-2.5 py-2 backdrop-blur-md transition-all"
                  style={{
                    borderColor: isHover
                      ? a.accent
                      : hasPending
                        ? 'rgba(247,185,85,0.45)'
                        : `${a.accent}38`,
                    background: isHover
                      ? `linear-gradient(155deg, ${a.accent}24, var(--color-panel))`
                      : 'var(--color-panel)',
                    boxShadow: isHover
                      ? `0 10px 28px -10px ${a.accent}60`
                      : '0 8px 20px -12px rgba(13,54,35,0.22)',
                  }}
                >
                  <span
                    className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border"
                    style={{
                      borderColor: `${a.accent}45`,
                      background: `${a.accent}18`,
                      color: active ? a.accent : 'var(--color-muted)',
                    }}
                  >
                    <Glyph size={14} strokeWidth={1.8} />
                  </span>
                  <div className="text-left leading-tight">
                    <div className="flex items-center gap-1">
                      <span className="text-[10.5px] font-medium text-bone">
                        {a.call}
                      </span>
                      {hasPending && (
                        <span className="h-1.5 w-1.5 rounded-full bg-amber" />
                      )}
                    </div>
                    <div className="num font-mono text-[8.5px] text-mist">
                      {active ? `${a.progress}%` : 'dijeda'}
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live focus footer */}
      <div className="relative z-10 rounded-xl border border-line/80 bg-[var(--wash)] px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Sparkles size={12} style={{ color: hoveredAgent.accent }} className="shrink-0" />
            <span className="truncate text-[11px] font-medium text-bone">
              {hoveredAgent.name}
            </span>
            <span className="hidden font-mono text-[8.5px] uppercase text-muted sm:inline">
              · {hoveredAgent.role}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onSelectAgent(hoveredAgent.id)}
            className="shrink-0 font-mono text-[8.5px] uppercase tracking-[0.08em] text-emerald hover:underline"
          >
            Buka drawer →
          </button>
        </div>
        <p className="mt-1 truncate text-[10px] text-mist">{hoveredAgent.focus}</p>
      </div>
    </div>
  );
}

