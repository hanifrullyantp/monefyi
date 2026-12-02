import { ArrowRight, MessageSquareText, Sparkles } from 'lucide-react';
import { StudioBadge, StudioCard, StudioEyebrow } from '../ui/StudioPrimitives';
import type { DivisionId } from '../../services/managerAgentService';
import type { DivisionAgentCardModel } from '../../lib/dashboard/agentOfficeModel';
import { cn } from '../../utils/cn';

interface AgentDivisionGridProps {
  divisions: DivisionAgentCardModel[];
  selectedDivisionId?: DivisionId | null;
  onSelectDivision: (card: DivisionAgentCardModel) => void;
  onDelegateDivision: (division: DivisionId, prompt: string) => void;
}

const BEHAVIOR_LABELS: Record<'otonom' | 'progresif' | 'proaktif', string> = {
  otonom: 'Otonom',
  progresif: 'Progresif',
  proaktif: 'Proaktif',
};

export default function AgentDivisionGrid({
  divisions,
  selectedDivisionId,
  onSelectDivision,
  onDelegateDivision,
}: AgentDivisionGridProps) {
  const statusRingColor = (status: DivisionAgentCardModel['status']) => {
    switch (status) {
      case 'working':
        return 'bg-[#10B981]';
      case 'needs_approval':
        return 'bg-[#1D4ED8]';
      case 'attention':
        return 'bg-[#F59E0B]';
      case 'paused':
        return 'bg-[#94A3B8]';
      default:
        return 'bg-[#68A485]';
    }
  };

  return (
    <section aria-labelledby="agents-grid-heading" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <StudioEyebrow tone="muted" dash>
            Level 2 · Monitor Bidang Agen AI (Otonom · Progresif · Proaktif)
          </StudioEyebrow>
          <h2
            id="agents-grid-heading"
            className="text-[17px] sm:text-[18px] font-extrabold tracking-[-0.025em] text-[#162B23] mt-0.5"
          >
            6 Divisi Agen AI Kantor Utama
          </h2>
          <p className="text-[12px] text-[#5B6B7A]">
            Tampilan depan menampilkan <strong>Analisa &amp; Proses</strong> berjalan. Klik kartu mana pun untuk membuka Laporan Proses mendetail.
          </p>
        </div>
        <StudioBadge tone="green" dot>
          Klik kartu → Laporan Proses
        </StudioBadge>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
        {divisions.map(card => {
          const isSelected = selectedDivisionId === card.division;
          const isAttention = card.status === 'attention';
          const delegatePrompt =
            card.processReport.quickPrompts[0] ||
            `Briefing kondisi dan progres divisi ${card.name} hari ini`;

          const analysisBoxClasses =
            card.frontAnalysis.tone === 'warn'
              ? 'bg-[#FFFDF7] border-[#FDE68A]'
              : card.frontAnalysis.tone === 'ai'
                ? 'bg-[#F5F3FF] border-[#DDD6FE]'
                : 'bg-[#F8FAF9] border-[#E5EAE8]';

          const analysisLabelColor =
            card.frontAnalysis.tone === 'warn'
              ? 'text-[#B45309]'
              : card.frontAnalysis.tone === 'ai'
                ? 'text-[#6D28D9]'
                : 'text-[#0D6B50]';

          const progressColor =
            card.status === 'paused'
              ? '#94A3B8'
              : card.status === 'attention'
                ? '#F59E0B'
                : card.accentColor;

          return (
            <StudioCard
              key={card.division}
              role="button"
              tabIndex={0}
              onClick={() => onSelectDivision(card)}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectDivision(card);
                }
              }}
              aria-label={`Buka laporan proses ${card.name}`}
              className={cn(
                'relative overflow-hidden p-4 flex flex-col justify-between gap-3 text-left cursor-pointer hover:border-[#C9D9CC] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#157F5F] active:scale-[0.995]',
                isSelected && 'border-[#157F5F] ring-2 ring-[#157F5F]/20',
                !isSelected && isAttention && 'border-[#FCD34D]',
              )}
            >
              {/* Top 3px Division Accent Strip */}
              <div
                aria-hidden="true"
                className="absolute top-0 left-0 right-0 h-[3px]"
                style={{ backgroundColor: card.status === 'paused' ? '#94A3B8' : card.accentColor }}
              />

              {/* Identity + Behavior Chips */}
              <div className="space-y-2 pt-0.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="relative w-10 h-10 rounded-xl bg-[#E7ECE2] text-[#425B46] border-2 border-white ring-1 ring-[#DBE3D9] flex items-center justify-center text-[13px] font-extrabold shrink-0">
                      {card.monogram}
                      <span
                        aria-hidden="true"
                        className={cn(
                          'absolute -right-0.5 -bottom-0.5 w-2.5 h-2.5 rounded-full border-2 border-white',
                          statusRingColor(card.status),
                        )}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-extrabold text-[#162B23] tracking-[-0.02em] truncate">
                        {card.name}
                      </div>
                      <div className="text-[11px] text-[#5B6B7A] truncate">{card.role}</div>
                    </div>
                  </div>
                  <StudioBadge tone={card.statusTone} dot className="shrink-0">
                    {card.statusLabel}
                  </StudioBadge>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {card.behaviors.map(b => (
                    <span
                      key={b}
                      className={cn(
                        'text-[9.5px] font-extrabold uppercase tracking-[0.08em] px-2 py-0.5 rounded-md border',
                        b === 'proaktif'
                          ? 'bg-[#F5F3FF] text-[#6D28D9] border-[#DDD6FE]'
                          : b === 'otonom'
                            ? 'bg-[#EAF7F1] text-[#0D6B50] border-[#A7D7C6]'
                            : 'bg-[#F4F7F5] text-[#425B46] border-[#DDE6DF]',
                      )}
                    >
                      {BEHAVIOR_LABELS[b]}
                    </span>
                  ))}
                  {card.tags.map(tag => (
                    <span
                      key={tag}
                      className="text-[9.5px] font-semibold px-2 py-0.5 rounded-md bg-[#F8FAF9] text-[#5B6B7A] border border-[#E5EAE8]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              {/* Front Analysis Surface */}
              <div className={cn('rounded-[13px] border p-2.5', analysisBoxClasses)}>
                <div
                  className={cn(
                    'flex items-center justify-between gap-2 text-[9.5px] font-extrabold uppercase tracking-[0.11em] mb-1',
                    analysisLabelColor,
                  )}
                >
                  <span className="inline-flex items-center gap-1">
                    <Sparkles className="w-3 h-3" /> Analisa Depan
                  </span>
                  <span>{card.frontAnalysis.badge}</span>
                </div>
                <p className="text-[11.5px] leading-relaxed text-[#27323F] font-medium line-clamp-3">
                  {card.frontAnalysis.summary}
                </p>
              </div>

              {/* Front Process Surface */}
              <div className="rounded-[13px] border border-[#E5EAE8] bg-[#FBFDFC] p-2.5">
                <div className="flex items-center justify-between gap-2 text-[11px] mb-1.5">
                  <span className="font-bold text-[#162B23] truncate">{card.frontProcess.label}</span>
                  <span className="font-extrabold text-[#162B23] tabular-nums shrink-0">
                    {card.frontProcess.progressPct}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[#E8EEEC] overflow-hidden mb-1.5">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.max(4, card.frontProcess.progressPct)}%`,
                      backgroundColor: progressColor,
                    }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2 text-[10.5px] text-[#5B6B7A] font-medium tabular-nums">
                  <span className="truncate">{card.frontProcess.leftMeta}</span>
                  <span className="shrink-0 font-semibold">{card.frontProcess.rightMeta}</span>
                </div>
              </div>

              {/* Card Footer */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#EEF2F0]">
                <span className="inline-flex items-center gap-1 text-[11.5px] font-extrabold text-[#157F5F]">
                  <span>Buka Laporan Proses</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
                <button
                  type="button"
                  onClick={e => {
                    e.stopPropagation();
                    onDelegateDivision(card.division, delegatePrompt);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5EAE8] bg-white hover:bg-[#EAF7F1] hover:border-[#A7D7C6] text-[10.5px] font-bold text-[#0F172A] hover:text-[#0D6B50] transition-colors"
                >
                  <MessageSquareText className="w-3 h-3" />
                  <span>Perintah</span>
                </button>
              </div>
            </StudioCard>
          );
        })}
      </div>
    </section>
  );
}

