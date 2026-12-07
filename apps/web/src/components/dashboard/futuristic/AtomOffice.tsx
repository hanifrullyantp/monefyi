import { Crown, LayoutGrid } from 'lucide-react';
import type {
  Agent,
  AgentId,
  AgentRuntimeMap,
} from '../../../lib/dashboard/futuristicAdapter';
import { cn } from '../../../utils/cn';
import { AGENT_ICONS } from './primitives';

const AGENT_DISPLAY_ORDER: AgentId[] = [
  'gm',
  'proyek',
  'keuangan',
  'estimator',
  'hrd',
  'cs',
];

function getNodeStatusColor(active: boolean, hasPending: boolean): string {
  if (!active) return '#ff8181'; // Dijeda / non-aktif
  if (hasPending) return '#f7b955'; // Butuh persetujuan
  return '#10b981'; // Aktif
}

function getNodeStatusLabel(active: boolean, hasPending: boolean): string {
  if (!active) return 'Dijeda / Gangguan';
  if (hasPending) return 'Butuh persetujuan';
  return 'Aktif';
}

export function AtomOffice({
  agents,
  runtime,
  systemActive,
  pendingAgentIds,
  onSelectAgent,
  onOpenMonitor,
  embedded = false,
}: {
  agents: Agent[];
  runtime: AgentRuntimeMap;
  systemActive: boolean;
  pendingAgentIds: Set<AgentId>;
  pendingDecisionsCount?: number;
  onSelectAgent: (id: AgentId) => void;
  onOpenMonitor?: () => void;
  embedded?: boolean;
}) {
  const orderedAgents = [...agents].sort((a, b) => {
    const ia = AGENT_DISPLAY_ORDER.indexOf(a.id);
    const ib = AGENT_DISPLAY_ORDER.indexOf(b.id);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  return (
    <div
      data-testid="atom-office-panel"
      aria-label="Panel Agent Froyek"
      className={cn(
        'relative flex flex-col justify-between overflow-hidden',
        embedded
          ? 'panel-flat p-3.5 sm:p-4'
          : 'panel p-4 sm:p-5',
      )}
    >
      {/* Header Asisten Usaha + tombol lihat semua */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald" />
            <h2 className="truncate text-[14px] font-semibold text-bone">
              Asisten Bidang Usaha (6 bagian)
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[12px] text-mist">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald" /> Aktif
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#f7b955]" /> Perlu izin Anda
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#ff8181]" /> Sedang dijeda
            </span>
          </div>
        </div>
        {onOpenMonitor && (
          <button
            type="button"
            onClick={onOpenMonitor}
            data-testid="open-monitor-6-agen-btn"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-line bg-panel px-3 py-1.5 text-[13px] font-medium text-mist transition-colors hover:border-emerald/45 hover:text-emerald"
          >
            <LayoutGrid size={14} />
            <span>Lihat detail 6 bidang</span>
          </button>
        )}
      </div>

      {/* 1 baris 6 asisten bidang usaha */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {orderedAgents.map((a) => {
          const Glyph = AGENT_ICONS[a.icon] ?? Crown;
          const active = systemActive && (runtime[a.id]?.online ?? a.online);
          const hasPending = pendingAgentIds.has(a.id);
          const statusColor = getNodeStatusColor(active, hasPending);
          const statusTitle = getNodeStatusLabel(active, hasPending);
          const shortReadiness = a.headlineLabel
            ? `${a.progress}% ${a.headlineLabel}`
            : `Skor kesiapan ${a.progress}/100`;

          return (
            <button
              key={a.id}
              type="button"
              onClick={() => onSelectAgent(a.id)}
              data-testid={`atom-node-${a.id}`}
              aria-label={`Buka rincian ${a.name} (${a.call})`}
              title={`${a.name} · ${statusTitle} · ${shortReadiness}`}
              className="group flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl border border-line bg-panel px-2 py-2.5 text-center transition-all hover:-translate-y-0.5 hover:border-emerald/45 hover:bg-[var(--color-panel-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald/60"
            >
              <span
                className="relative grid h-8 w-8 shrink-0 place-items-center rounded-xl border"
                style={{
                  borderColor: `${a.accent}42`,
                  background: `${a.accent}16`,
                  color: active ? a.accent : '#97b2a8',
                }}
              >
                <Glyph size={16} strokeWidth={1.8} />
                <span
                  className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-panel"
                  style={{ background: statusColor }}
                />
              </span>
              <span className="w-full truncate text-[13px] font-semibold leading-tight text-bone">
                {a.call}
              </span>
              <span className="num text-[12px] leading-snug text-mist">
                {active ? shortReadiness : 'Sedang dijeda'}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
