import { useState } from 'react';
import { AlertTriangle, ChevronRight, Info, X } from 'lucide-react';
import {
  getMetricDefinition,
  type MetricId,
} from '../../lib/dashboard/metricRegistry';
import {
  checkMetricSanity,
  formatHonestIdr,
  formatUpdatedAgo,
  isMetricStale,
} from '../../lib/dashboard/honestNumberFormat';
import { cn } from '../../utils/cn';

export interface MetricProps {
  id: MetricId;
  value: number | null;
  total?: number | null;
  subLabel?: string;
  compactTitleOverride?: string;
  compactValueOverride?: string;
  periodLabelOverride?: string;
  progressPct?: number | null;
  progressLabel?: string;
  variant?: 'default' | 'compact' | 'pill';
  updatedAtIso?: string | null;
  sanityParentValue?: number | null;
  tone?: 'emerald' | 'sky' | 'amber' | 'rose' | 'neutral';
  onClick?: () => void;
  ctaLabel?: string;
  className?: string;
}

function formatMetricValue(
  id: MetricId,
  value: number | null,
  total?: number | null,
): string {
  const def = getMetricDefinition(id);
  if (value === null || !Number.isFinite(value)) {
    return def.emptyLabel;
  }
  switch (def.format) {
    case 'idr':
      return formatHonestIdr(value);
    case 'idr_exact':
      return formatHonestIdr(value, { exact: true });
    case 'percent':
      return `${Math.round(value)}%`;
    case 'score_100':
      return `${Math.round(value)}/100`;
    case 'count_of_total': {
      const safeTotal = typeof total === 'number' && Number.isFinite(total) ? total : 0;
      if (id === 'projects_active') {
        return `${Math.round(value)}/${Math.round(safeTotal)}`;
      }
      if (id === 'attendance_today') {
        return `${Math.round(value)}/${Math.round(safeTotal)}`;
      }
      return `${Math.round(value)} dari ${Math.round(safeTotal)}`;
    }
    case 'count':
    default:
      return `${Math.round(value).toLocaleString('id-ID')}`;
  }
}

const TONE_CLASS_LIGHT: Record<NonNullable<MetricProps['tone']>, string> = {
  emerald: 'text-[#047857]',
  sky: 'text-[#0369A1]',
  amber: 'text-[#B45309]',
  rose: 'text-[#BE123C]',
  neutral: 'text-[#0F172A]',
};

const TONE_CLASS_THEME: Record<NonNullable<MetricProps['tone']>, string> = {
  emerald: 'text-emerald',
  sky: 'text-sky',
  amber: 'text-amber',
  rose: 'text-rose',
  neutral: 'text-bone',
};

export function Metric({
  id,
  value,
  total,
  subLabel,
  compactTitleOverride,
  compactValueOverride,
  periodLabelOverride,
  progressPct,
  progressLabel,
  variant = 'default',
  updatedAtIso,
  sanityParentValue,
  tone = 'neutral',
  onClick,
  ctaLabel,
  className,
}: MetricProps) {
  const [infoOpen, setInfoOpen] = useState(false);
  const def = getMetricDefinition(id);
  const displayValue = compactValueOverride ?? formatMetricValue(id, value, total);
  const effectivePeriod = periodLabelOverride || def.periodLabel;
  const stale = isMetricStale(updatedAtIso, 60);
  const updatedText = formatUpdatedAgo(updatedAtIso);
  const sanity = checkMetricSanity(value, sanityParentValue, def.plainLabel);

  const infoDialog = infoOpen ? (
    <div
      role="dialog"
      aria-label={`Penjelasan ${def.plainLabel}`}
      data-testid={`metric-info-dialog-${id}`}
      onClick={(e) => e.stopPropagation()}
      className={cn(
        'mt-2 rounded-xl border p-2.5 text-[12px] space-y-1 text-left',
        variant === 'default'
          ? 'border-emerald-200 bg-emerald-50/80 text-[#0F172A]'
          : 'border-emerald/35 bg-panel text-bone shadow-lg',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className={cn('font-bold', variant === 'default' ? 'text-[#065F46]' : 'text-emerald')}>
          Dari mana angka ini?
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setInfoOpen(false);
          }}
          aria-label="Tutup penjelasan angka"
          className="rounded p-0.5 text-mist hover:text-bone"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <p className={cn('leading-relaxed', variant === 'default' ? 'text-[#1E293B]' : 'text-bone')}>
        {def.formulaPlain}
      </p>
      <div className={cn('text-[11px]', variant === 'default' ? 'text-[#475569]' : 'text-mist')}>
        <strong>Sumber:</strong> {def.source} · <strong>Periode:</strong> {effectivePeriod}
      </div>
    </div>
  ) : null;

  if (variant === 'pill') {
    const pillTitle = compactTitleOverride || def.plainLabel;
    return (
      <div
        data-testid={`metric-card-${id}`}
        data-metric-id={id}
        className={cn('relative inline-flex flex-col', className)}
      >
        <div
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full border border-line bg-panel px-2.5 py-1 text-[12px]',
            !sanity.ok && 'border-amber/50',
          )}
        >
          <span className="text-mist font-medium">{pillTitle}:</span>
          <span
            className={cn(
              'font-bold tabular-nums',
              value === null ? 'text-muted font-medium' : TONE_CLASS_THEME[tone],
            )}
          >
            {displayValue}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setInfoOpen((v) => !v);
            }}
            aria-expanded={infoOpen}
            aria-label={`Dari mana angka ${def.plainLabel}?`}
            title="Dari mana angka ini?"
            data-testid={`metric-info-btn-${id}`}
            className="grid h-4 w-4 place-items-center rounded-full text-mist hover:text-emerald"
          >
            <Info className="h-3 w-3" />
          </button>
        </div>
        {infoOpen && (
          <div className="absolute left-0 top-full z-40 mt-1 w-72 max-w-[85vw]">
            {infoDialog}
          </div>
        )}
      </div>
    );
  }

  if (variant === 'compact') {
    const cardTitle = compactTitleOverride || def.plainLabel;
    const clampedProgress =
      typeof progressPct === 'number' && Number.isFinite(progressPct)
        ? Math.max(0, Math.min(100, Math.round(progressPct)))
        : null;

    return (
      <div
        data-testid={`metric-card-${id}`}
        data-metric-id={id}
        role={onClick ? 'button' : undefined}
        tabIndex={onClick ? 0 : undefined}
        onClick={onClick}
        onKeyDown={(e) => {
          if (onClick && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onClick();
          }
        }}
        className={cn(
          'panel-flat panel-hover group relative flex min-w-0 flex-col justify-between px-2.5 py-2.5 text-left transition-colors',
          onClick && 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald/60',
          className,
        )}
        aria-label={`${cardTitle}: ${displayValue}. ${subLabel || ''}. Klik untuk ringkasan`}
      >
        <div>
          <div className="flex items-center justify-between gap-1">
            <span
              className="whitespace-nowrap text-[11px] font-semibold tracking-[-0.01em] text-mist"
              title={cardTitle}
            >
              {cardTitle}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setInfoOpen((v) => !v);
              }}
              aria-expanded={infoOpen}
              aria-label={`Dari mana angka ${def.plainLabel}?`}
              title="Dari mana angka ini?"
              data-testid={`metric-info-btn-${id}`}
              className="grid h-4 w-4 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-[var(--lift)] hover:text-emerald"
            >
              <Info className="h-3 w-3" />
            </button>
          </div>

          <div
            className={cn(
              'num mt-1 whitespace-nowrap font-bold leading-tight tracking-[-0.02em] tabular-nums',
              value === null
                ? 'text-[13px] font-semibold text-muted'
                : cn('text-[16px] sm:text-[18px]', TONE_CLASS_THEME[tone]),
            )}
          >
            {displayValue}
          </div>

          {clampedProgress !== null && (
            <div className="mt-1.5 space-y-1">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-line/70">
                <div
                  className="h-full rounded-full bg-emerald transition-all duration-300"
                  style={{ width: `${clampedProgress}%` }}
                />
              </div>
              <div className="truncate text-[10.5px] font-medium text-mist">
                {progressLabel || `Progress proyek ${clampedProgress}%`}
              </div>
            </div>
          )}

          {clampedProgress === null && subLabel && (
            <div
              className="mt-1 truncate text-[11px] font-medium text-mist/90"
              title={subLabel}
            >
              {subLabel}
            </div>
          )}

          {!sanity.ok && sanity.warning && (
            <div
              role="status"
              className="mt-1 flex items-center gap-1 text-[10.5px] font-medium text-amber"
              title={sanity.warning}
            >
              <AlertTriangle className="h-3 w-3 shrink-0" />
              <span className="truncate">Perlu cek cakupan</span>
            </div>
          )}
        </div>

        {infoOpen && (
          <div className="relative z-30 mt-1.5">
            {infoDialog}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid={`metric-card-${id}`}
      data-metric-id={id}
      className={cn(
        'relative flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs transition-colors',
        onClick && 'hover:border-emerald-400',
        className,
      )}
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-[14px] font-semibold text-[#0F172A] leading-snug">
              {def.plainLabel}
            </h3>
            <span className="mt-0.5 inline-block text-[12px] font-medium text-[#475569]">
              {effectivePeriod}
            </span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setInfoOpen((v) => !v);
            }}
            aria-expanded={infoOpen}
            aria-label={`Dari mana angka ${def.plainLabel}?`}
            title="Dari mana angka ini?"
            data-testid={`metric-info-btn-${id}`}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-slate-200 bg-slate-50 text-[#475569] hover:border-emerald-400 hover:text-[#047857]"
          >
            <Info className="h-4 w-4" />
          </button>
        </div>

        <div
          className={cn(
            'mt-2.5 text-[22px] sm:text-[24px] font-bold tracking-tight tabular-nums leading-tight',
            value === null ? 'text-[#475569] text-[17px] sm:text-[18px]' : TONE_CLASS_LIGHT[tone],
          )}
        >
          {displayValue}
        </div>

        {subLabel && (
          <p className="mt-1.5 text-[14px] leading-snug text-[#334155]">
            {subLabel}
          </p>
        )}

        {!sanity.ok && sanity.warning && (
          <div
            role="status"
            className="mt-2 flex items-start gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[12px] font-medium text-amber-900"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{sanity.warning}</span>
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
        <span
          className={cn(
            'text-[12px] font-medium',
            stale ? 'text-amber-700' : 'text-[#64748B]',
          )}
        >
          {stale ? `Data lama · ${updatedText}` : updatedText}
        </span>

        {onClick && (
          <button
            type="button"
            onClick={onClick}
            data-testid={`metric-action-${id}`}
            className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#047857] hover:underline"
          >
            <span>{ctaLabel || 'Lihat detail'}</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {infoDialog}
    </div>
  );
}
