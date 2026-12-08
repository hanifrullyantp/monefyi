import { Crown, LayoutGrid, MessageSquare } from 'lucide-react';
import type {
  Agent,
  AgentId,
  AgentRuntimeMap,
} from '../../../lib/dashboard/futuristicAdapter';
import { OFFICIAL_AGENT_ORDER_HQ } from '@agent-core/officialAgents';
import type { AgentWorkSummary } from '../../../services/workItemsService';
import { formatWorkRatioBadge } from '../../../lib/agent/workItemLabels';
import { cn } from '../../../utils/cn';
import { AGENT_ICONS } from './primitives';

function getBadgeStyle(
  active: boolean,
  engineActive: boolean,
  summary?: AgentWorkSummary,
  hasPendingFallback = false,
): { dotColor: string; pillText: string | null; pillTone: 'amber' | 'emerald' | 'sky' | 'slate'; label: string } {
  if (!engineActive) {
    return { dotColor: '#94a3b8', pillText: 'Belum aktif', pillTone: 'slate', label: 'Belum diaktifkan' };
  }
  if (!active) {
    return { dotColor: '#ff8181', pillText: 'Dijeda', pillTone: 'slate', label: 'Sedang dijeda' };
  }
  if (summary && summary.perluAndaCount > 0) {
    return {
      dotColor: '#f59e0b',
      pillText: `${summary.perluAndaCount} perlu`,
      pillTone: 'amber',
      label: `${summary.perluAndaCount} pekerjaan menunggu keputusan Anda`,
    };
  }
  if (!summary && hasPendingFallback) {
    return { dotColor: '#f59e0b', pillText: 'Perlu Anda', pillTone: 'amber', label: 'Menunggu keputusan Anda' };
  }
  if (summary && summary.sedangDikerjakanCount > 0) {
    return {
      dotColor: '#10b981',
      pillText: `${summary.sedangDikerjakanCount} jalan`,
      pillTone: 'emerald',
      label: `Sedang mengerjakan ${summary.sedangDikerjakanCount} tugas`,
    };
  }
  if (summary && summary.menungguGiliranCount > 0) {
    return {
      dotColor: '#38bdf8',
      pillText: `${summary.menungguGiliranCount} antre`,
      pillTone: 'sky',
      label: `${summary.menungguGiliranCount} tugas menunggu giliran`,
    };
  }
  return { dotColor: '#10b981', pillText: null, pillTone: 'emerald', label: 'Siaga memantau' };
}

export function AtomOffice({
  agents,
  runtime,
  systemActive,
  pendingAgentIds,
  workSummaries,
  onSelectAgent,
  onOpenChat,
  onOpenMonitor,
  embedded = false,
}: {
  agents: Agent[];
  runtime: AgentRuntimeMap;
  systemActive: boolean;
  pendingAgentIds: Set<AgentId>;
  pendingDecisionsCount?: number;
  workSummaries?: Record<AgentId, AgentWorkSummary>;
  onSelectAgent: (id: AgentId) => void;
  onOpenChat?: () => void;
  onOpenMonitor?: () => void;
  embedded?: boolean;
}) {
  const orderedAgents = [...agents].sort((a, b) => {
    const ia = OFFICIAL_AGENT_ORDER_HQ.indexOf(a.id);
    const ib = OFFICIAL_AGENT_ORDER_HQ.indexOf(b.id);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  return (
    <div
      data-testid="atom-office-panel"
      aria-label="Tim Agen AI Froyek"
      className={cn(
        'relative flex w-full min-w-0 flex-col justify-between overflow-hidden',
        embedded ? 'panel-flat p-3 sm:p-4' : 'panel p-4 sm:p-5',
      )}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="h-2 w-2 shrink-0 rounded-full bg-emerald" />
          <h2 className="truncate text-[13.5px] font-semibold text-bone">
            Tim 7 Agen AI
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {onOpenChat && (
            <button
              type="button"
              onClick={onOpenChat}
              data-testid="open-chat-agent-btn"
              className="inline-flex min-h-[44px] sm:min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg bg-emerald px-3 py-1.5 text-[12px] font-semibold text-on-accent transition-colors hover:bg-[#34d399]"
            >
              <MessageSquare size={13} />
              <span>Tanya atau Perintahkan AI</span>
            </button>
          )}
          {onOpenMonitor && (
            <button
              type="button"
              onClick={onOpenMonitor}
              data-testid="open-monitor-7-agen-btn"
              className="inline-flex min-h-[44px] sm:min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg border border-line bg-panel px-2.5 py-1.5 text-[12px] font-medium text-mist transition-colors hover:border-emerald/45 hover:text-emerald"
            >
              <LayoutGrid size={13} />
              <span>Lihat semua agen</span>
            </button>
          )}
        </div>
      </div>

      {/* Barisan 7 Agen Resmi: lega tanpa pemotongan kata di desktop maupun mobile */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 2xl:grid-cols-7">
        {orderedAgents.map((a) => {
          const Glyph = AGENT_ICONS[a.icon] ?? Crown;
          const summary = workSummaries?.[a.id];
          const engineActive = summary?.engineActive ?? a.engineActive;
          const active = engineActive && systemActive && (runtime[a.id]?.online ?? a.online);
          const hasPending = pendingAgentIds.has(a.id);
          const badge = getBadgeStyle(active, engineActive, summary, hasPending);

          const ratioLabel = summary
            ? summary.ratioBadge
            : formatWorkRatioBadge(0, a.pending > 0 ? a.pending : 0, engineActive);
          const subLine = !engineActive
            ? 'Belum aktif'
            : !active
              ? 'Dijeda'
              : summary && summary.perluAndaCount > 0
                ? `${summary.perluAndaCount} perlu cek`
                : summary && summary.sedangDikerjakanCount > 0
                  ? `${summary.sedangDikerjakanCount} berjalan`
                  : summary && summary.menungguGiliranCount > 0
                    ? `${summary.menungguGiliranCount} antre`
                    : a.id === 'gm'
                      ? 'Koordinator'
                      : a.id === 'proyek'
                        ? 'Lapangan'
                        : a.id === 'keuangan'
                          ? 'Kas & tagihan'
                          : a.id === 'hrd'
                            ? 'Absensi & gaji'
                            : a.id === 'purchasing'
                              ? 'Belanja & PO'
                              : a.id === 'cs'
                                ? 'Kabar klien'
                                : 'Siaga';

          const progressPct = summary ? summary.progressPercent : 0;
          const ringRadius = 15;
          const ringCircumference = 2 * Math.PI * ringRadius;
          const ringOffset = ringCircumference * (1 - Math.min(100, Math.max(0, progressPct)) / 100);

          const cornerCls =
            badge.pillTone === 'amber'
              ? 'bg-amber/15 text-amber border-amber/35'
              : badge.pillTone === 'emerald'
                ? 'bg-emerald/15 text-emerald border-emerald/35'
                : badge.pillTone === 'sky'
                  ? 'bg-sky/15 text-sky border-sky/35'
                  : 'bg-[var(--wash)] text-muted border-line';

          return (
            <button
              key={a.id}
              type="button"
              onClick={() => onSelectAgent(a.id)}
              data-testid={`atom-node-${a.id}`}
              aria-label={`Buka detail ${a.name}: ${subLine}`}
              title={`${a.name} · ${badge.label}`}
              className={cn(
                'group relative flex min-w-0 flex-col items-center justify-between gap-1 rounded-xl border bg-panel px-2 py-2.5 text-center transition-all hover:-translate-y-0.5 hover:border-emerald/45 hover:bg-[var(--color-panel-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald/60',
                !engineActive
                  ? 'border-dashed border-line/80 opacity-85'
                  : badge.pillTone === 'amber'
                    ? 'border-amber/40'
                    : 'border-line',
              )}
            >
              {badge.pillText && (
                <span
                  data-testid={`atom-corner-badge-${a.id}`}
                  className={cn(
                    'mb-0.5 inline-flex max-w-full items-center truncate rounded-full border px-1.5 py-0.5 text-[10px] font-semibold leading-none',
                    cornerCls,
                  )}
                >
                  {badge.pillText}
                </span>
              )}

              <span
                className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full"
                style={{ color: active ? a.accent : '#94a3b8' }}
              >
                <svg className="absolute inset-0 h-9 w-9 -rotate-90" viewBox="0 0 36 36" aria-hidden>
                  <circle
                    cx="18"
                    cy="18"
                    r={ringRadius}
                    fill="none"
                    stroke="currentColor"
                    strokeOpacity={engineActive ? 0.16 : 0.1}
                    strokeWidth="2.5"
                  />
                  {engineActive && (summary?.totalCount ?? 0) > 0 && (
                    <circle
                      cx="18"
                      cy="18"
                      r={ringRadius}
                      fill="none"
                      stroke={a.accent}
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                    />
                  )}
                </svg>
                <Glyph size={15} strokeWidth={1.9} />
                <span
                  className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-panel"
                  style={{ background: badge.dotColor }}
                />
              </span>

              <span className="w-full truncate text-[12px] font-semibold leading-tight text-bone">
                {a.call}
              </span>

              <span
                className="num text-[11px] font-semibold leading-none"
                style={{ color: !engineActive ? 'var(--color-muted)' : active ? 'var(--color-bone)' : 'var(--color-muted)' }}
              >
                {ratioLabel}
              </span>

              <span className="line-clamp-1 w-full text-[10.5px] leading-tight text-muted">
                {subLine}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-2.5 text-[11px] text-muted">
        Angka = pekerjaan selesai / total saat ini · Klik salah satu agen untuk melihat rincian &amp; memberi perintah.
      </p>
    </div>
  );
}
