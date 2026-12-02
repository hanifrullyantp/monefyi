import { AlertCircle, ChevronRight, Plus, Tag } from 'lucide-react';
import {
  formatDashboardValue,
  type DashboardListFilter,
  type EstimatorDashboardStats,
} from '../../../lib/estimatorListDashboard';
import { ESTIMATOR_RECENCY_THRESHOLDS } from '../../../lib/estimatorListThresholds';

type Props = {
  stats: EstimatorDashboardStats;
  activeFilter: DashboardListFilter;
  onToggleFilter: (filter: Exclude<DashboardListFilter, 'all'>) => void;
  onCreate: () => void;
  onOpenPricelist?: () => void;
};

const CARD_SHADOW = {
  green: '0 10px 24px -14px rgba(6, 78, 59, 0.55)',
  blue: '0 1px 2px rgba(15, 23, 42, 0.03), 0 8px 24px -16px rgba(15, 23, 42, 0.18)',
  purple: '0 1px 2px rgba(15, 23, 42, 0.03), 0 8px 24px -16px rgba(15, 23, 42, 0.18)',
};

export default function EstimatorListDashboard({
  stats,
  activeFilter,
  onToggleFilter,
  onCreate,
  onOpenPricelist,
}: Props) {
  const progressPct = Math.min(100, Math.round(stats.newRatio * 100));
  const staleActive = activeFilter === 'stale';

  return (
    <div className="px-4 space-y-3">
      <section
        className="relative overflow-hidden rounded-[18px] px-5 py-5 text-white soft-shadow"
        style={{
          background: 'linear-gradient(115deg, #064B36 0%, #075D43 56%, #1C7453 100%)',
          boxShadow: CARD_SHADOW.green,
        }}
      >
        <div className="hero-grid pointer-events-none absolute inset-0 opacity-70" aria-hidden="true" />
        <DecorCircles />
        <div className="relative flex items-start justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-extrabold tracking-[0.14em] text-[#C5E3CE] uppercase">
              Estimasi baru · {ESTIMATOR_RECENCY_THRESHOLDS.newWindowDays} hari
            </p>
            <div className="mt-2 flex items-baseline gap-2 flex-wrap">
              <span className="text-4xl sm:text-5xl font-extrabold tracking-[-0.04em] leading-none tabular-nums">
                {stats.newInWindow}
              </span>
              <span className="text-xs sm:text-sm font-medium text-[#DBECDF]">
                dari {stats.totalOpen} total
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onOpenPricelist && (
              <button
                type="button"
                onClick={onOpenPricelist}
                className="shrink-0 inline-flex items-center justify-center gap-1.5 min-h-11 px-3 sm:px-3.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs sm:text-sm font-semibold active:scale-95 transition-all backdrop-blur-xs"
                aria-label="Ubah Pricelist"
                title="Kelola & ubah harga pricelist master"
              >
                <Tag className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#C5E3CE]" aria-hidden />
                <span>Pricelist</span>
              </button>
            )}
            <button
              type="button"
              onClick={onCreate}
              className="shrink-0 inline-flex items-center justify-center gap-1.5 min-h-11 px-3.5 sm:px-4 rounded-xl bg-white text-[#064E3B] hover:bg-[#EAF7F1] text-xs sm:text-sm font-bold shadow-sm active:scale-95 transition-all"
              aria-label="Buat estimasi baru"
            >
              <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden />
              <span>Baru</span>
            </button>
          </div>
        </div>
        <div className="relative mt-5 h-1.5 rounded-full bg-white/20 overflow-hidden">
          <div
            className="h-full rounded-full bg-white"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3">
        <DashboardStatCard
          label="Active"
          count={stats.activeCount}
          valueLabel={formatDashboardValue(stats.activeValue)}
          pressed={activeFilter === 'active'}
          onClick={() => onToggleFilter('active')}
          accentColor="#1D4ED8"
          pillBg="#EFF6FF"
          pillText="#1D4ED8"
        />
        <DashboardStatCard
          label="Leads"
          count={stats.leadCount}
          valueLabel={formatDashboardValue(stats.leadValue)}
          pressed={activeFilter === 'lead'}
          onClick={() => onToggleFilter('lead')}
          accentColor="#7C3AED"
          pillBg="#F5F3FF"
          pillText="#6D28D9"
        />
      </div>

      {onOpenPricelist && (
        <div
          onClick={onOpenPricelist}
          role="button"
          tabIndex={0}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenPricelist();
            }
          }}
          className="group cursor-pointer flex items-center justify-between gap-3 p-3.5 rounded-[18px] bg-white border border-[#E5EAE8] soft-shadow hover:border-[#C9D9CC] active:scale-[0.99] transition-all"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#EAF7F1] text-[#157F5F] flex items-center justify-center shrink-0 border border-[#A7D7C6]/60 group-hover:bg-[#DCF3E9] transition-colors">
              <Tag className="w-5 h-5 text-[#157F5F]" aria-hidden />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs sm:text-sm font-bold text-[#162B23] truncate group-hover:text-[#157F5F] transition-colors">
                  Pricelist &amp; Biaya Master
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EAF7F1] text-[#0D6B50] border border-[#A7D7C6] uppercase tracking-wider">
                  Katalog
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-[#5B6B7A] truncate mt-0.5">
                Atur biaya modal, margin default, &amp; harga jual item
              </p>
            </div>
          </div>
          <div className="shrink-0 inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-[#157F5F] group-hover:bg-[#11694F] text-white text-xs font-bold shadow-[0_1px_2px_rgba(6,78,59,0.2)] transition-colors">
            <span>Ubah Pricelist</span>
            <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" aria-hidden />
          </div>
        </div>
      )}

      {stats.staleCount > 0 && (
        <div className="flex items-center gap-3 min-h-11 pl-3.5 pr-1.5 py-1 rounded-full bg-[#FEF2F2] border border-[#FECACA]">
          <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0" aria-hidden />
          <p className="flex-1 min-w-0 text-xs font-medium text-[#B91C1C] leading-snug">
            {stats.staleCount} estimasi mandek lebih dari {ESTIMATOR_RECENCY_THRESHOLDS.staleDays} hari
          </p>
          <button
            type="button"
            onClick={() => onToggleFilter('stale')}
            aria-pressed={staleActive}
            className={`shrink-0 inline-flex items-center justify-center min-h-10 px-4 rounded-full text-xs font-bold text-white active:scale-95 transition-transform ${
              staleActive ? 'bg-[#991B1B] ring-2 ring-[#FECACA]' : 'bg-[#EF4444] hover:bg-[#DC2626]'
            }`}
          >
            Rapikan
          </button>
        </div>
      )}
    </div>
  );
}

function DashboardStatCard({
  label,
  count,
  valueLabel,
  pressed,
  onClick,
  accentColor,
  pillBg,
  pillText,
}: {
  label: string;
  count: number;
  valueLabel: string;
  pressed: boolean;
  onClick: () => void;
  accentColor: string;
  pillBg: string;
  pillText: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      aria-label={`Filter ${label}, ${count} project`}
      className={`relative overflow-hidden rounded-[18px] border bg-white px-4 py-4 text-left text-[#162B23] min-h-[116px] soft-shadow active:scale-[0.98] hover:-translate-y-0.5 hover:border-[#C9D9CC] transition-all ${
        pressed ? 'border-[#A7D7C6] ring-2 ring-[#157F5F] bg-[#FBFDFC]' : 'border-[#E5EAE8]'
      }`}
    >
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px]" style={{ backgroundColor: accentColor }} />
      <div className="relative flex items-start justify-between gap-2">
        <span
          className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-extrabold tracking-[0.1em] uppercase"
          style={{ backgroundColor: pillBg, color: pillText }}
        >
          {label}
        </span>
        <ChevronRight className="w-4 h-4 text-[#8A99A6]" aria-hidden />
      </div>
      <p className="relative mt-2 text-3xl font-extrabold tracking-[-0.03em] text-[#162B23] leading-none tabular-nums">{count}</p>
      <p className="relative mt-1 text-xs font-medium text-[#5B6B7A]">project</p>
      <p className="relative mt-2.5 text-sm font-bold text-[#0F172A] tabular-nums">{valueLabel}</p>
    </button>
  );
}

function DecorCircles() {
  return (
    <>
      <span className="pointer-events-none absolute -right-6 -top-8 h-28 w-28 rounded-full bg-white/10" />
      <span className="pointer-events-none absolute -left-8 -bottom-10 h-32 w-32 rounded-full bg-white/[0.07]" />
    </>
  );
}
