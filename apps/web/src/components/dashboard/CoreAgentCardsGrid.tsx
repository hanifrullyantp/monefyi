import { useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock,
  SlidersHorizontal,
} from 'lucide-react';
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
  const [expandedTodoKey, setExpandedTodoKey] = useState<string | null>(null);

  const statusPillStyle = (st: CoreAgentStatus) => {
    if (st === 'done') {
      return 'bg-[#E6F3E9] text-[#287E54] border-[#C5E3CE]';
    }
    if (st === 'proses') {
      return 'bg-[#EFF6FF] text-[#1D4ED8] border-[#DBEAFE]';
    }
    return 'bg-[#FCF3DA] text-[#957020] border-[#F3DFA4]';
  };

  const statusDotStyle = (st: CoreAgentStatus) => {
    if (st === 'done') return 'bg-[#488A5E]';
    if (st === 'proses') return 'bg-[#1D4ED8] animate-pulse';
    return 'bg-[#BF9238]';
  };

  const eyebrowLabel = (id: CoreAgentId) => {
    if (id === 'project') return 'PORTOFOLIO PROYEK';
    if (id === 'finance') return 'OMZET & ARUS KAS';
    return 'KEHADIRAN KARYAWAN';
  };

  return (
    <section aria-label="Agent Kantor Utama" className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
      {agents.map(agent => {
        const isSelected = selectedAgentId === agent.id;

        return (
          <div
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
              'relative overflow-hidden rounded-[15px] border border-[#DFE7E2] bg-white text-left cursor-pointer transition-all duration-200',
              'shadow-[0_2px_4px_rgba(32,57,41,0.03)] hover:border-[#C9D9CC] hover:shadow-[0_8px_24px_rgba(39,75,51,0.08)]',
              'focus:outline-none focus-visible:ring-2 focus-visible:ring-[#157F5F]',
              isSelected && 'border-[#157F5F] ring-2 ring-[#157F5F]/20',
            )}
          >
            {/* Top colored accent bar (token card lama + warna bidang) */}
            <div
              aria-hidden="true"
              className="h-[3px] w-full"
              style={{ backgroundColor: agent.accentColor }}
            />

            <div className="p-4 sm:p-5 space-y-3.5">
              {/* Row 1: Status badge like INDIKATIF + SOP Settings icon */}
              <div className="flex items-center justify-between gap-2">
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-[5px] border px-2 py-0.5 text-[9.5px] font-extrabold uppercase tracking-[0.09em]',
                    statusPillStyle(agent.status),
                  )}
                >
                  <span className={cn('w-1.5 h-1.5 rounded-full', statusDotStyle(agent.status))} />
                  <span>{agent.statusLabel}</span>
                </span>

                <button
                  type="button"
                  onClick={e => {
                    e.stopPropagation();
                    onOpenDetail(agent.id, 'sop');
                  }}
                  title={`Setting SOP ${agent.title}`}
                  className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#758279] hover:text-[#157F5F] px-2 py-1 rounded-lg hover:bg-[#F4F7F5] transition-colors"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>SOP</span>
                </button>
              </div>

              {/* Row 2: Clean Title + 1-line metadata */}
              <div>
                <h3 className="text-[18px] font-bold tracking-[-0.03em] text-[#1C2F24] leading-snug">
                  {agent.title}
                </h3>
                <p className="text-[11.5px] text-[#758279] mt-0.5 truncate">
                  PIC: <span className="font-semibold text-[#405160]">{agent.coordinatorName}</span>
                  {' · '}
                  <span>{agent.moduleLabel.replace('Buka ', '')}</span>
                </p>
              </div>

              {/* Hairline Divider */}
              <div className="border-t border-[#E7ECE8]" />

              {/* Row 3: Big Number block matching RAB Card (Gambar 2) */}
              <div>
                <div className="text-[9px] font-extrabold uppercase tracking-[0.11em] text-[#78867D]">
                  {eyebrowLabel(agent.id)}
                </div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <div className="flex items-baseline gap-1.5 flex-wrap tabular-nums">
                    <span className="text-[24px] font-bold tracking-[-0.04em] text-[#203B2C] leading-tight">
                      {agent.bigNumber}
                    </span>
                    <span className="text-[12px] font-semibold text-[#64756B]">
                      {agent.bigNumberUnit}
                    </span>
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-[#698774] shrink-0" />
                </div>
                <p className="mt-0.5 text-[11px] text-[#7A877E] tabular-nums truncate">
                  {agent.bigNumberSub}
                </p>

                {/* Slim Progress Bar matching Gambar 2 */}
                <div className="mt-3.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[10.5px] tabular-nums">
                    <span className="text-[#6A7A70] font-medium">Progres proses</span>
                    <span className="font-bold text-[#4D6E59]">
                      {agent.doneCount}/{agent.totalCount} ({agent.progressPct}%)
                    </span>
                  </div>
                  <div className="h-1 rounded-full bg-[#EDF1ED] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.max(5, agent.progressPct)}%`,
                        backgroundColor: agent.accentColor,
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Row 4: Antigravity-style plain gray single-line todo checklist (expandable on click) */}
              <div className="border-t border-[#E7ECE8] pt-2.5 space-y-1">
                {agent.checklist.map(item => {
                  const rowKey = `${agent.id}:${item.id}`;
                  const isExpanded = expandedTodoKey === rowKey;
                  const st = item.status;

                  return (
                    <div key={item.id} className="text-[11.5px]">
                      <div className="flex items-center gap-2 py-1 group">
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            onCycleChecklistStatus(agent.id, item.id, st);
                          }}
                          title="Klik untuk ubah status (Waiting → Proses → Done)"
                          aria-label={`Ubah status ${item.title}`}
                          className="shrink-0 text-[#8A99A6] hover:text-[#157F5F] transition-colors"
                        >
                          {st === 'done' ? (
                            <Check className="w-3.5 h-3.5 text-[#157F5F]" />
                          ) : st === 'proses' ? (
                            <Clock className="w-3.5 h-3.5 text-[#1D4ED8]" />
                          ) : (
                            <Circle className="w-3.5 h-3.5 text-[#94A3B8]" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            setExpandedTodoKey(prev => (prev === rowKey ? null : rowKey));
                          }}
                          className="flex-1 min-w-0 flex items-center justify-between gap-1.5 text-left"
                        >
                          <span
                            className={cn(
                              'truncate transition-colors',
                              st === 'done'
                                ? 'text-[#94A3B8] line-through'
                                : st === 'proses'
                                  ? 'text-[#475569] font-medium'
                                  : 'text-[#64748B]',
                              'group-hover:text-[#162B23]',
                            )}
                          >
                            {item.title}
                          </span>
                          {isExpanded ? (
                            <ChevronDown className="w-3 h-3 text-[#94A3B8] shrink-0" />
                          ) : (
                            <ChevronRight className="w-3 h-3 text-[#CBD5E1] group-hover:text-[#64748B] shrink-0" />
                          )}
                        </button>
                      </div>

                      {isExpanded && (
                        <div
                          onClick={e => e.stopPropagation()}
                          className="ml-5.5 mb-1.5 pl-2.5 border-l-2 border-[#E5EAE8] space-y-1 text-[10.5px] text-[#64748B] leading-relaxed"
                        >
                          <div>
                            <span className="font-semibold text-[#475569]">Dikerjakan:</span>{' '}
                            {item.detail}
                          </div>
                          <div>
                            <span className="font-semibold text-[#475569]">Kenapa:</span>{' '}
                            {item.whyReason}
                          </div>
                          <div>
                            <span className="font-semibold text-[#475569]">Hasil:</span>{' '}
                            {item.resultSummary}
                          </div>
                          <div className="flex items-center gap-2 pt-0.5">
                            <span className="font-semibold text-[#475569]">Status:</span>
                            <button
                              type="button"
                              onClick={() => onCycleChecklistStatus(agent.id, item.id, st)}
                              className={cn(
                                'px-1.5 py-0.5 rounded text-[9.5px] font-bold uppercase border',
                                statusPillStyle(st),
                              )}
                            >
                              {st} (klik ubah)
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })}
    </section>
  );
}

export { nextStatus };
