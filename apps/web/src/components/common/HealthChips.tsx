import { DESIGN_TOKENS } from '../../lib/designTokens';

export type HealthFilterType = 'all' | 'on_track' | 'at_risk' | 'behind' | 'attention';

type Props = {
  counts: {
    onTrack: number;
    atRisk: number;
    behind: number;
  };
  activeFilter: HealthFilterType;
  onSelectFilter: (filter: HealthFilterType) => void;
};

export default function HealthChips({ counts, activeFilter, onSelectFilter }: Props) {
  const chips: Array<{
    id: 'on_track' | 'at_risk' | 'behind';
    label: string;
    count: number;
    dot: string;
    bg: string;
    border: string;
    text: string;
  }> = [
    {
      id: 'on_track',
      label: DESIGN_TOKENS.health.onTrack.label,
      count: counts.onTrack,
      dot: DESIGN_TOKENS.health.onTrack.color,
      bg: DESIGN_TOKENS.health.onTrack.bg,
      border: DESIGN_TOKENS.health.onTrack.border,
      text: DESIGN_TOKENS.health.onTrack.text,
    },
    {
      id: 'at_risk',
      label: DESIGN_TOKENS.health.atRisk.label,
      count: counts.atRisk,
      dot: DESIGN_TOKENS.health.atRisk.color,
      bg: DESIGN_TOKENS.health.atRisk.bg,
      border: DESIGN_TOKENS.health.atRisk.border,
      text: DESIGN_TOKENS.health.atRisk.text,
    },
    {
      id: 'behind',
      label: DESIGN_TOKENS.health.behind.label,
      count: counts.behind,
      dot: DESIGN_TOKENS.health.behind.color,
      bg: DESIGN_TOKENS.health.behind.bg,
      border: DESIGN_TOKENS.health.behind.border,
      text: DESIGN_TOKENS.health.behind.text,
    },
  ];

  const attentionCount = counts.atRisk + counts.behind;

  return (
    <div className="space-y-2 w-full">
      <div className="flex gap-2 w-full">
        {chips.map(chip => {
          const isSelected = activeFilter === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              onClick={() => onSelectFilter(isSelected ? 'all' : chip.id)}
              aria-pressed={isSelected}
              aria-label={`Filter status kesehatan ${chip.label}, ${chip.count} proyek`}
              className={`flex-1 min-h-[40px] rounded-full border flex items-center justify-center gap-1.5 px-3 text-xs sm:text-[12.5px] font-semibold transition-all active:scale-95 ${
                isSelected ? 'ring-2 ring-[#157F5F]/30 shadow-xs' : 'hover:border-[#C9D9CC]'
              }`}
              style={{
                backgroundColor: isSelected ? chip.bg : '#FFFFFF',
                borderColor: isSelected ? chip.dot : '#E5EAE8',
                color: isSelected ? chip.text : '#5B6B7A',
              }}
            >
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ backgroundColor: chip.dot }}
                aria-hidden="true"
              />
              <span className="truncate">{chip.label}</span>
              <span className="font-extrabold tabular-nums">{chip.count}</span>
            </button>
          );
        })}
      </div>
      {activeFilter === 'attention' && (
        <button
          type="button"
          onClick={() => onSelectFilter('all')}
          aria-pressed="true"
          aria-label={`Filter Perhatian (At risk dan Behind), ${attentionCount} proyek. Klik untuk tampilkan semua`}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#FDE68A] bg-[#FFFBEB] text-[#B45309] text-xs font-bold ring-2 ring-[#157F5F]/20 shadow-xs transition-all active:scale-95"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0" aria-hidden="true" />
          <span>Perhatian (At risk &amp; Behind)</span>
          <span className="font-extrabold tabular-nums">{attentionCount}</span>
          <span aria-hidden="true" className="ml-0.5 text-[#B45309]">×</span>
        </button>
      )}
    </div>
  );
}

