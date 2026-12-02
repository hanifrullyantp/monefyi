import type { ReactNode } from 'react';
import { DESIGN_TOKENS } from '../../lib/designTokens';

export type GradientVariant = 'green' | 'blue' | 'purple' | 'orange' | 'teal';

type Props = {
  label: string;
  value: string | number;
  subInfo?: string;
  variant?: GradientVariant;
  customGradient?: string;
  customShadow?: string;
  active?: boolean;
  onClick?: () => void;
  showArrow?: boolean;
  rightBadge?: ReactNode;
  ariaLabel?: string;
};

const VARIANT_CONFIG: Record<
  GradientVariant,
  {
    isHero?: boolean;
    gradient: string;
    shadow: string;
    accentBar: string;
    pillBg: string;
    pillText: string;
    labelColor: string;
    subColor: string;
  }
> = {
  green: {
    isHero: true,
    gradient: DESIGN_TOKENS.gradients.greenHero,
    shadow: DESIGN_TOKENS.shadows.green,
    accentBar: '#157F5F',
    pillBg: 'rgba(255,255,255,0.16)',
    pillText: '#E6F2E7',
    labelColor: '#C5E3CE',
    subColor: '#DBECDF',
  },
  blue: {
    gradient: DESIGN_TOKENS.gradients.blueHero,
    shadow: DESIGN_TOKENS.shadows.soft,
    accentBar: '#1D4ED8',
    pillBg: '#EFF6FF',
    pillText: '#1D4ED8',
    labelColor: '#1D4ED8',
    subColor: '#5B6B7A',
  },
  purple: {
    gradient: DESIGN_TOKENS.gradients.purpleHero,
    shadow: DESIGN_TOKENS.shadows.soft,
    accentBar: '#7C3AED',
    pillBg: '#F5F3FF',
    pillText: '#6D28D9',
    labelColor: '#6D28D9',
    subColor: '#5B6B7A',
  },
  orange: {
    gradient: DESIGN_TOKENS.gradients.orangeHero,
    shadow: DESIGN_TOKENS.shadows.soft,
    accentBar: '#F59E0B',
    pillBg: '#FFFBEB',
    pillText: '#B45309',
    labelColor: '#B45309',
    subColor: '#5B6B7A',
  },
  teal: {
    gradient: DESIGN_TOKENS.gradients.tealHero,
    shadow: DESIGN_TOKENS.shadows.soft,
    accentBar: '#157F5F',
    pillBg: '#EAF7F1',
    pillText: '#0D6B50',
    labelColor: '#157F5F',
    subColor: '#5B6B7A',
  },
};

export default function GradientStatCard({
  label,
  value,
  subInfo,
  variant = 'green',
  customGradient,
  customShadow,
  active = false,
  onClick,
  showArrow = true,
  rightBadge,
  ariaLabel,
}: Props) {
  const config = VARIANT_CONFIG[variant];
  const useHeroSurface = Boolean(customGradient || config.isHero);
  const gradient = customGradient || config.gradient;
  const shadow = customShadow || config.shadow;

  if (useHeroSurface) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel || `${label}: ${value}${subInfo ? `, ${subInfo}` : ''}`}
        aria-pressed={active}
        className={`relative overflow-hidden text-left border-0 rounded-[18px] p-3.5 sm:p-4 text-white min-h-[96px] w-full transition-all active:scale-[0.98] hover:-translate-y-0.5 ${
          active ? 'ring-2 ring-[#157F5F] ring-offset-2 ring-offset-[#F4F7F5]' : ''
        }`}
        style={{
          background: gradient,
          boxShadow: shadow,
        }}
      >
        <div className="hero-grid absolute inset-0 pointer-events-none opacity-65" aria-hidden="true" />

        {/* Top row: Label + arrow / badge */}
        <div className="relative flex items-center justify-between gap-1">
          <span
            className="text-[10px] font-extrabold tracking-[0.13em] uppercase truncate"
            style={{ color: config.labelColor }}
          >
            {label}
          </span>
          {rightBadge ? (
            <div className="shrink-0">{rightBadge}</div>
          ) : showArrow ? (
            <span className="text-base leading-none opacity-80" aria-hidden="true">
              ›
            </span>
          ) : null}
        </div>

        {/* Main stat value */}
        <div className="relative text-2xl sm:text-[26px] font-extrabold tracking-[-0.03em] leading-tight mt-1.5 tabular-nums truncate">
          {value}
        </div>

        {/* Sub info */}
        {subInfo && (
          <div
            className="relative text-xs mt-0.5 truncate"
            style={{ color: config.subColor }}
          >
            {subInfo}
          </div>
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel || `${label}: ${value}${subInfo ? `, ${subInfo}` : ''}`}
      aria-pressed={active}
      className={`relative overflow-hidden text-left rounded-[18px] border bg-white p-3.5 sm:p-4 text-[#162B23] min-h-[96px] w-full soft-shadow transition-all active:scale-[0.98] hover:-translate-y-0.5 hover:border-[#C9D9CC] ${
        active ? 'border-[#A7D7C6] ring-2 ring-[#157F5F] bg-[#FBFDFC]' : 'border-[#E5EAE8]'
      }`}
    >
      {/* Top accent strip (RAB architectural precision) */}
      <span
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[3px]"
        style={{ backgroundColor: config.accentBar }}
      />

      {/* Top row: Label + arrow / badge */}
      <div className="relative flex items-center justify-between gap-1">
        <span
          className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-extrabold tracking-[0.1em] uppercase truncate"
          style={{ backgroundColor: config.pillBg, color: config.pillText }}
        >
          {label}
        </span>
        {rightBadge ? (
          <div className="shrink-0">{rightBadge}</div>
        ) : showArrow ? (
          <span className="text-base leading-none text-[#8A99A6]" aria-hidden="true">
            ›
          </span>
        ) : null}
      </div>

      {/* Main stat value */}
      <div className="relative text-2xl sm:text-[26px] font-extrabold tracking-[-0.03em] text-[#162B23] leading-tight mt-1.5 tabular-nums truncate">
        {value}
      </div>

      {/* Sub info */}
      {subInfo && (
        <div
          className="relative text-xs mt-0.5 truncate"
          style={{ color: config.subColor }}
        >
          {subInfo}
        </div>
      )}
    </button>
  );
}

