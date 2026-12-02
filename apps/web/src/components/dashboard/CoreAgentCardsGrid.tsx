import {
  ArrowRight,
  Check,
  Circle,
  Clock,
  SlidersHorizontal,
} from 'lucide-react';
import { StudioBadge, StudioCard, StudioEyebrow } from '../ui/StudioPrimitives';
import type {
  CoreAgentCardModel,
  CoreAgentId,
  CoreAgentStatus,
} from '../../lib/dashboard/coreAgentsModel';
import { cn } from '../../utils/cn';

interface CoreAgentCardsGridProps {
  agents: CoreAgentCardModel[];
  selectedAgentId: CoreAgentId | null;
  onOpenDetail: (agentId: CoreAgentId, initialTab?: 'checklist' | 'sop' | 'report') => void;
  onCycleChecklistStatus: (
    agentId: CoreAgentId,
    itemId: string,
    currentStatus: CoreAgentStatus,
  ) => void;
}

function nextStatus(cur: CoreAgentStatus): CoreAgentStatus {
  if (cur === 'waiting') return 'proses';
  if (cur === 'proses') return 'done';
  return 'waiting';
}

export default function CoreAgentCardsGrid({
  agents,
  selectedAgentId,
  onOpenDetail,
  onCycleChecklistStatus,
}: CoreAgentCardsGridProps) {
  const statusPillIcon = (st: CoreAgentStatus) => {
    if (st === 'done') return <Check className="w-3 h-3 text-[#047857]" />;
    if (st === 'proses') {
      return <span className="h-2 w-2 rounded-full bg-[#1D4ED8] animate-pulse" />;
    }
    return <Clock className="w-3 h-3 text-[#B45309]" />;
  };

  const todoBadgeClass = (st: CoreAgentStatus) => {
    if (st === 'done') return 'bg-[#ECFDF5] text-[#047857] border-[#BBF7D0]';
    if (st === 'proses') return 'bg-[#EFF6FF] text-[#1D4ED8] border-[#DBEAFE]';
    return 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]';
  };

  return (
    <section aria-labelledby="core-agents-heading" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <StudioEyebrow tone="muted" dash>
            3 Agent Inti Kantor · Otonom &amp; Kolaboratif
          </StudioEyebrow>
          <h2
            id="core-agents-heading"
            className="text-[17px] sm:text-[18px] font-extrabold tracking-[-0.025em] text-[#162B23] mt-0.5"
          >
            Project Manager · Finance · HRD
          </h2>
          <p className="text-[12px] text-[#5B6B7A]">
            Pantau status kerja, angka kunci, &amp; checklist rencana progres ke bawah. Klik kartu untuk detail &amp; setting SOP tugas agent.
          </p>
        </div>
        <StudioBadge tone="green" dot>
          Klik status todo untuk ubah cepat · Klik kartu untuk Setting SOP
        </StudioBadge>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {agents.map(agent => {
          const isSelected = selectedAgentId === agent.id;
          return (
            <StudioCard
              key={agent.id}
              role="button"
              tabIndex={0}
              onClick={() => onOpenDetail(agent.id, 'checklist')}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpenDetail(agent.id, 'checklist');
                }
              }}
              aria-label={`Buka detail & setting SOP ${agent.title}`}
              className={cn(
                'relative overflow-hidden p-4 sm:p-5 flex flex-col justify-between gap-3.5 text-left cursor-pointer hover:border-[#C9D9CC] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#157F5F] transition-all',
                isSelected && 'border-[#157F5F] ring-2 ring-[#157F5F]/20',
              )}
            >
              {/* Top 3px accent strip */}
              <div
                aria-hidden="true"
                className="absolute top-0 left-0 right-0 h-[3px]"
                style={{ backgroundColor: agent.accentColor }}
              />

              {/* Header: Identity + Waiting / Proses / Done Status */}
              <div className="flex items-start justify-between gap-2.5 pt-0.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#E7ECE2] text-[#425B46] border-2 border-white ring-1 ring-[#DBE3D9] flex items-center justify-center text-[12.5px] font-extrabold shrink-0">
                    {agent.monogram}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[14.5px] font-extrabold text-[#162B23] tracking-[-0.02em] truncate">
                      {agent.title}
                    </div>
                    <div className="text-[11px] text-[#5B6B7A] truncate">
                      Koordinator: <strong className="text-[#162B23]">{agent.coordinatorName}</strong>
                    </div>
                  </div>
                </div>

                <StudioBadge tone={agent.statusTone} className="shrink-0">
                  {statusPillIcon(agent.status)}
                  <span>{agent.statusLabel}</span>
                </StudioBadge>
              </div>

              {/* Big Number Surface */}
              <div className="rounded-[14px] border border-[#E5EAE8] bg-[#F8FAF9] p-3.5 space-y-1.5">
                <div className="flex items-baseline gap-2 flex-wrap tabular-nums">
                  <span
                    className="text-[26px] sm:text-[28px] font-extrabold tracking-[-0.035em] leading-none"
                    style={{ color: '#162B23' }}
                  >
                    {agent.bigNumber}
                  </span>
                  <span className="text-[12px] font-bold text-[#5B6B7A]">
                    {agent.bigNumberUnit}
                  </span>
                </div>
                <div className="text-[11.5px] font-semibold text-[#405160] tabular-nums">
                  {agent.bigNumberSub}
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E5EAE8] tabular-nums">
                  {agent.secondaryMetrics.map(m => (
                    <div key={m.label} className="min-w-0">
                      <div className="text-[9px] font-extrabold uppercase tracking-[0.09em] text-[#71847A] truncate">
                        {m.label}
                      </div>
                      <div
                        className={cn(
                          'text-[11px] font-bold truncate',
                          m.tone === 'green'
                            ? 'text-[#047857]'
                            : m.tone === 'amber'
                              ? 'text-[#B45309]'
                              : m.tone === 'red'
                                ? 'text-[#B91C1C]'
                                : m.tone === 'blue'
                                  ? 'text-[#1D4ED8]'
                                  : 'text-[#162B23]',
                        )}
                      >
                        {m.value}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Dynamic Vertical Progress & Planning Checklist */}
              <div className="space-y-2 flex-1">
                <div className="flex items-center justify-between gap-2 text-[10.5px]">
                  <span className="font-extrabold uppercase tracking-[0.11em] text-[#71847A]">
                    Checklist Proses &amp; Planning
                  </span>
                  <span className="font-bold text-[#157F5F] tabular-nums">
                    {agent.doneCount}/{agent.totalCount} selesai ({agent.progressPct}%)
                  </span>
                </div>

                <div className="h-1.5 rounded-full bg-[#E8EEEC] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.max(5, agent.progressPct)}%`,
                      backgroundColor: agent.accentColor,
                    }}
                  />
                </div>

                <div className="space-y-1.5 pt-0.5">
                  {agent.checklist.map(item => {
                    const st = item.status;
                    return (
                      <div
                        key={item.id}
                        className={cn(
                          'rounded-[11px] border px-2.5 py-2 flex items-start gap-2 transition-colors',
                          st === 'done'
                            ? 'bg-[#F8FAF9]/80 border-[#E5EAE8]'
                            : st === 'proses'
                              ? 'bg-white border-[#CBD7D2]'
                              : 'bg-[#FFFDF7] border-[#FDE68A]/70',
                        )}
                      >
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            onCycleChecklistStatus(agent.id, item.id, st);
                          }}
                          title="Klik untuk ubah status (Waiting → Proses → Done)"
                          aria-label={`Ubah status ${item.title}`}
                          className={cn(
                            'mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors',
                            todoBadgeClass(st),
                          )}
                        >
                          {st === 'done' ? (
                            <Check className="w-3 h-3" />
                          ) : st === 'proses' ? (
                            <Clock className="w-3 h-3" />
                          ) : (
                            <Circle className="w-2.5 h-2.5" />
                          )}
                        </button>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-1.5">
                            <span
                              className={cn(
                                'text-[11.5px] font-bold leading-snug',
                                st === 'done'
                                  ? 'text-[#5B6B7A] line-through decoration-[#A7D7C6]'
                                  : 'text-[#162B23]',
                              )}
                            >
                              {item.title}
                            </span>
                            <span
                              className={cn(
                                'text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded border shrink-0',
                                todoBadgeClass(st),
                              )}
                            >
                              {st}
                            </span>
                          </div>
                          <p className="text-[10.5px] text-[#5B6B7A] leading-snug mt-0.5 line-clamp-2">
                            {item.detail}
                          </p>
                          {item.collaborationTag && (
                            <span className="inline-block mt-1 text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-[#F5F3FF] text-[#6D28D9] border border-[#DDD6FE]">
                              {item.collaborationTag}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[#EEF2F0]">
                <span className="inline-flex items-center gap-1 text-[11.5px] font-extrabold text-[#157F5F]">
                  <span>Detail &amp; Laporan</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
                <button
                  type="button"
                  onClick={e => {
                    e.stopPropagation();
                    onOpenDetail(agent.id, 'sop');
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E5EAE8] bg-white hover:bg-[#EAF7F1] hover:border-[#A7D7C6] text-[10.5px] font-bold text-[#162B23] hover:text-[#0D6B50] transition-colors"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>Setting SOP</span>
                </button>
              </div>
            </StudioCard>
          );
        })}
      </div>
    </section>
  );
}

export { nextStatus };

