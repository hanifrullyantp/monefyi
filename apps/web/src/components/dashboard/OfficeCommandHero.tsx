import { AlertCircle, ArrowRight, Loader2, Sparkles } from 'lucide-react';
import { StudioHeroBanner } from '../ui/StudioPrimitives';
import {
  AUTONOMY_LEVEL_META,
  type AgentGovernanceState,
  type OfficeStageId,
  type OfficeStageSummary,
} from '../../lib/dashboard/agentOfficeModel';
import { cn } from '../../utils/cn';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Selamat pagi';
  if (hour < 15) return 'Selamat siang';
  if (hour < 18) return 'Selamat sore';
  return 'Selamat malam';
}

interface OfficeCommandHeroProps {
  userName?: string;
  orgName?: string;
  activeProjectsCount: number;
  totalProjectsCount: number;
  avgProgress: number;
  attentionCount: number;
  governance: AgentGovernanceState;
  stages: OfficeStageSummary[];
  activeStage: OfficeStageId;
  aiLoading: boolean;
  onSelectStage: (stage: OfficeStageSummary) => void;
  onOpenGmCommand: () => void;
  onRunProactiveAnalysis: () => void;
  onFocusAttention: () => void;
}

export default function OfficeCommandHero({
  userName,
  orgName,
  activeProjectsCount,
  totalProjectsCount,
  avgProgress,
  attentionCount,
  governance,
  stages,
  activeStage,
  aiLoading,
  onSelectStage,
  onOpenGmCommand,
  onRunProactiveAnalysis,
  onFocusAttention,
}: OfficeCommandHeroProps) {
  const firstName = userName?.split(' ')[0] || 'Pimpinan';
  const dateLabel = new Date().toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const stageTagClass = (isActive: boolean, tone: OfficeStageSummary['tagTone']) => {
    if (!isActive) {
      if (tone === 'amber' || tone === 'red') {
        return 'bg-[#FFFBEB] text-[#B45309]';
      }
      return 'bg-white/15 text-[#ECFDF5]';
    }
    if (tone === 'amber') return 'bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]';
    if (tone === 'red') return 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]';
    if (tone === 'blue') return 'bg-[#EFF6FF] text-[#1D4ED8] border border-[#DBEAFE]';
    return 'bg-[#EAF7F1] text-[#0D6B50] border border-[#A7D7C6]';
  };

  return (
    <StudioHeroBanner className="p-4 sm:p-6">
      <div className="flex flex-col gap-4">
        {/* Top Row */}
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3.5">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 text-[10px] font-extrabold tracking-[0.14em] uppercase text-[#C5E3CE]">
              <span className="h-[2px] w-4 rounded-full bg-[#77D3A6]" aria-hidden="true" />
              <span>FROYEK · KANTOR UTAMA &amp; MONITOR AGEN OTONOM</span>
              {orgName && (
                <span className="hidden sm:inline text-white/75 font-bold">· {orgName}</span>
              )}
            </div>

            <h1 className="mt-1.5 text-[22px] sm:text-[26px] font-extrabold tracking-[-0.035em] leading-[1.15] text-white truncate">
              {getGreeting()}, {firstName}
            </h1>

            <p className="mt-1 text-[12px] sm:text-[13px] text-emerald-50/90 font-medium tabular-nums">
              {dateLabel} · {governance.killSwitch ? 'Agen dijeda sementara' : '6 Agen AI memantau'}{' '}
              {activeProjectsCount} proyek aktif (dari {totalProjectsCount}) · Progres rata-rata{' '}
              {Math.round(avgProgress)}%
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-2 min-h-[34px] px-3 rounded-full bg-white/15 border border-white/25 text-[11px] font-bold text-white">
              <span
                className={cn(
                  'h-2 w-2 rounded-full',
                  governance.killSwitch
                    ? 'bg-slate-300'
                    : 'bg-[#34D399] shadow-[0_0_0_3px_rgba(52,211,153,0.28)]',
                )}
              />
              <span>
                {governance.killSwitch
                  ? 'Agen Dijeda'
                  : `Agen Aktif · ${AUTONOMY_LEVEL_META[governance.autonomy].short}`}
              </span>
            </span>

            {attentionCount > 0 && (
              <button
                type="button"
                onClick={onFocusAttention}
                className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-full bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-[11px] font-extrabold hover:bg-[#FEE2E2] transition-colors active:scale-95"
              >
                <AlertCircle className="w-3.5 h-3.5 text-[#EF4444]" />
                <span>{attentionCount} Perlu Atensi</span>
              </button>
            )}

            <button
              type="button"
              onClick={onRunProactiveAnalysis}
              disabled={aiLoading}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl bg-white/12 border border-white/25 text-white text-[12px] font-bold hover:bg-white/20 disabled:opacity-60 transition-colors"
            >
              {aiLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{aiLoading ? 'Menganalisa...' : 'Analisa Proaktif'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenGmCommand}
              className="inline-flex items-center gap-2 min-h-[38px] px-3.5 rounded-xl bg-white text-[#064E3B] text-[12px] font-extrabold shadow-[0_4px_14px_rgba(0,0,0,0.14)] hover:bg-[#EAF7F1] transition-colors active:scale-[0.99]"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#157F5F]" />
              <span>Perintah &amp; Delegasi GM</span>
              <span className="hidden sm:inline-block rounded-md bg-[#EAF7F1] border border-[#A7D7C6] px-1.5 py-0.5 text-[10px] font-bold text-[#0D6B50]">
                ⌘K
              </span>
            </button>
          </div>
        </div>

        {/* Bottom Row: Interactive 5-Stage Lifecycle Pipeline (Planning -> Proses -> Realisasi -> Laporan -> Analisa) */}
        <div
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5"
          role="tablist"
          aria-label="Siklus Operasional 5 Tahap"
        >
          {stages.map((stage, idx) => {
            const isActive = stage.id === activeStage;
            return (
              <button
                key={stage.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onSelectStage(stage)}
                className={cn(
                  'relative text-left rounded-[14px] px-3.5 py-3 border transition-all active:scale-[0.99]',
                  idx === stages.length - 1 ? 'col-span-2 sm:col-span-1' : '',
                  isActive
                    ? 'bg-white text-[#162B23] border-white shadow-[0_10px_24px_rgba(6,78,59,0.28)]'
                    : 'bg-white/10 text-white border-white/20 hover:bg-white/15',
                )}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span
                    className={cn(
                      'text-[10px] font-extrabold uppercase tracking-[0.12em]',
                      isActive ? 'text-[#157F5F]' : 'text-[#C5E3CE]',
                    )}
                  >
                    {stage.stepNumber}
                  </span>
                  <span
                    className={cn(
                      'text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap',
                      stageTagClass(isActive, stage.tagTone),
                    )}
                  >
                    {stage.tag}
                  </span>
                </div>

                <div className="text-[17px] sm:text-[19px] font-extrabold tracking-[-0.03em] leading-tight tabular-nums truncate">
                  {stage.primaryValue}
                </div>
                <div
                  className={cn(
                    'mt-1 text-[11px] font-medium leading-snug truncate',
                    isActive ? 'text-[#5B6B7A]' : 'text-emerald-50/85',
                  )}
                >
                  {stage.subText}
                </div>

                {idx < stages.length - 1 && (
                  <span
                    aria-hidden="true"
                    className="hidden lg:flex items-center justify-center absolute -right-2.5 top-1/2 -translate-y-1/2 z-10 w-5 h-5 rounded-full bg-[#0B6A4D] border border-white/40 text-white"
                  >
                    <ArrowRight className="w-3 h-3" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </StudioHeroBanner>
  );
}

