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
        return `${Math.round(value)} proyek berjalan dari ${Math.round(safeTotal)}`;
      }
      if (id === 'attendance_today') {
        return `${Math.round(value)} hadir dari ${Math.round(safeTotal)} orang`;
      }
      return `${Math.round(value)} dari ${Math.round(safeTotal)}`;
    }
    case 'count':
    default:
      return `${Math.round(value).toLocaleString('id-ID')}`;
  }
}

const TONE_CLASS: Record<NonNullable<MetricProps['tone']>, string> = {
  emerald: 'text-[#047857]',
  sky: 'text-[#0369A1]',
  amber: 'text-[#B45309]',
  rose: 'text-[#BE123C]',
  neutral: 'text-[#0F172A]',
};

export function Metric({
  id,
  value,
  total,
  subLabel,
  updatedAtIso,
  sanityParentValue,
  tone = 'neutral',
  onClick,
  ctaLabel,
  className,
}: MetricProps) {
  const [infoOpen, setInfoOpen] = useState(false);
  const def = getMetricDefinition(id);
  const displayValue = formatMetricValue(id, value, total);
  const stale = isMetricStale(updatedAtIso, 60);
  const updatedText = formatUpdatedAgo(updatedAtIso);
  const sanity = checkMetricSanity(value, sanityParentValue, def.plainLabel);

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
              {def.periodLabel}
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
            value === null ? 'text-[#475569] text-[17px] sm:text-[18px]' : TONE_CLASS[tone],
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

      {infoOpen && (
        <div
          role="dialog"
          aria-label={`Penjelasan ${def.plainLabel}`}
          data-testid={`metric-info-dialog-${id}`}
          className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-[13px] text-[#0F172A] space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-[#065F46]">Dari mana angka ini?</span>
            <button
              type="button"
              onClick={() => setInfoOpen(false)}
              aria-label="Tutup penjelasan angka"
              className="rounded p-0.5 text-[#475569] hover:text-[#0F172A]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="leading-relaxed text-[#1E293B]">{def.formulaPlain}</p>
          <div className="text-[12px] text-[#475569]">
            <strong>Sumber:</strong> {def.source} · <strong>Periode:</strong> {def.periodLabel}
          </div>
        </div>
      )}
    </div>
  );
}
