import type { ReactNode } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  PieChart,
  Layers,
  Search,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';

export interface RabQuickChip {
  label: string;
  onClick: () => void;
}

export interface RabEditorialHeroProps {
  icon: LucideIcon;
  eyebrow?: string;
  title: string;
  statusLabel?: string;
  rightActions?: ReactNode;
  assistantOverline: string;
  headline: string;
  subtitle: string;
  searchValue: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder: string;
  onSubmitSearch?: () => void;
  quickChips?: RabQuickChip[];
  illustration?: ReactNode;
  testId?: string;
}

function DefaultBlueprintWireframe() {
  return (
    <svg
      viewBox="0 0 280 170"
      fill="none"
      className="h-full w-full text-emerald-100/45"
      aria-hidden="true"
    >
      <path
        d="M28 118 L122 66 L236 106 L142 158 Z"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
      <path
        d="M52 104 L52 60 L122 22 L122 66"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
      <path
        d="M122 22 L214 54 L214 98 M122 66 L214 98"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
      <path
        d="M52 60 L144 92 L214 54 M144 92 L144 136 M88 73 L88 117"
        stroke="currentColor"
        strokeWidth="1"
        strokeDasharray="3 3"
      />
      <rect x="64" y="82" width="16" height="22" stroke="currentColor" strokeWidth="1" />
      <rect x="166" y="86" width="22" height="16" stroke="currentColor" strokeWidth="1" />
      <path d="M16 144 H260" stroke="currentColor" strokeWidth="0.8" strokeOpacity="0.45" />
    </svg>
  );
}

/**
 * Header & Blueprint Hero bergaya editorial arsitektur (mengacu pada /app/rab)
 * untuk tampilan desktop halaman utama Proyek, Estimator, dan HR.
 */
export function RabEditorialHero({
  icon: Icon,
  eyebrow = 'FROYEK · RUANG KERJA',
  title,
  statusLabel = 'Workspace aktif',
  rightActions,
  assistantOverline,
  headline,
  subtitle,
  searchValue,
  onSearchChange,
  searchPlaceholder,
  onSubmitSearch,
  quickChips = [],
  illustration,
  testId,
}: RabEditorialHeroProps) {
  return (
    <div className="space-y-4" data-testid={testId}>
      {/* Baris judul workspace bergaya editorial RAB */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#0A3A2E] text-white shadow-xs">
            <Icon className="h-5 w-5" strokeWidth={1.8} />
          </span>
          <div className="min-w-0">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5B6B7A]">
              {eyebrow}
            </p>
            <h1 className="text-2xl font-black tracking-tight text-[#0F172A] truncate">
              {title}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E5EAE8] bg-white px-3 py-1.5 text-xs font-medium text-[#334155]">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
            {statusLabel}
          </span>
          {rightActions}
        </div>
      </div>

      {/* Forest Blueprint Hero banner */}
      <section
        className="relative overflow-hidden rounded-[22px] px-6 py-6 text-white shadow-sm"
        style={{
          background: 'linear-gradient(135deg, #0A4D38 0%, #0D6348 56%, #0F7052 100%)',
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(135deg, #0A4D38 0%, #0D6348 56%, #0F7052 100%)',
          backgroundSize: '28px 28px, 28px 28px, 100% 100%',
        }}
      >
        {/* Blueprint wireframe kanan */}
        <div className="pointer-events-none absolute right-6 top-1/2 hidden h-[155px] w-[260px] -translate-y-1/2 lg:block">
          {illustration ?? <DefaultBlueprintWireframe />}
        </div>

        <div className="relative max-w-[600px] space-y-3">
          <div className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-emerald-100/90">
            <Sparkles className="h-3.5 w-3.5 text-emerald-200" />
            <span>{assistantOverline}</span>
          </div>

          <h2 className="text-2xl xl:text-[30px] font-black leading-tight tracking-tight text-white">
            {headline}
          </h2>

          <p className="text-sm text-emerald-50/90 leading-relaxed max-w-[540px]">
            {subtitle}
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSubmitSearch?.();
            }}
            className="pt-1"
          >
            <div className="flex items-center gap-2 rounded-2xl bg-white p-1.5 shadow-lg max-w-[540px]">
              <Search className="ml-2.5 h-4 w-4 shrink-0 text-[#64748B]" />
              <input
                type="text"
                value={searchValue}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="min-w-0 flex-1 bg-transparent px-1.5 py-2 text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Cari atau jalankan filter"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#0A4D38] text-white transition-colors hover:bg-[#063A2A]"
              >
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </form>

          {quickChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-emerald-100/85">
              <span className="font-medium text-emerald-100/70">Coba</span>
              {quickChips.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={chip.onClick}
                  className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-white/20"
                >
                  <span>{chip.label}</span>
                  <ArrowUpRight className="h-3 w-3 opacity-80" />
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

export interface RabCompositionPart {
  label: string;
  valueLabel: string;
  ratio: number;
  color: string;
}

export interface RabShortcutItem {
  label: string;
  hint: string;
  icon: LucideIcon;
  tone: 'green' | 'blue' | 'purple';
  onClick: () => void;
}

export interface RabEditorialAsideProps {
  summaryTitle: string;
  summarySubtitle: string;
  totalLabel: string;
  parts: RabCompositionPart[];
  summaryLinkLabel?: string;
  onSummaryLink?: () => void;
  shortcuts?: RabShortcutItem[];
}

const SHORTCUT_TONE: Record<RabShortcutItem['tone'], string> = {
  green: 'bg-emerald-50 text-emerald-700 border-emerald-100',
  blue: 'bg-sky-50 text-sky-700 border-sky-100',
  purple: 'bg-violet-50 text-violet-700 border-violet-100',
};

/**
 * Panel kanan sticky bergaya WorkspaceSummary (/app/rab):
 * 1) Kartu Ikhtisar + bar komposisi berwarna
 * 2) Kartu Akses cepat
 */
export function RabEditorialAside({
  summaryTitle,
  summarySubtitle,
  totalLabel,
  parts,
  summaryLinkLabel,
  onSummaryLink,
  shortcuts = [],
}: RabEditorialAsideProps) {
  return (
    <aside className="w-full space-y-4">
      <section className="rounded-[20px] border border-[#E5EAE8] bg-white p-5 shadow-2xs space-y-3.5">
        <div className="flex items-center gap-2 text-[#0F172A]">
          <PieChart className="h-4 w-4 text-[#0A4D38]" strokeWidth={1.8} />
          <h3 className="text-sm font-bold">{summaryTitle}</h3>
        </div>

        <div>
          <p className="text-xs text-[#5B6B7A]">{summarySubtitle}</p>
          <div className="mt-1 text-2xl font-black tracking-tight text-[#0F172A] tabular-nums">
            {totalLabel}
          </div>
        </div>

        {parts.length > 0 && (
          <>
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100 gap-0.5">
              {parts.map((part) => (
                <span
                  key={part.label}
                  style={{
                    width: `${Math.max(part.ratio * 100, part.ratio > 0 ? 4 : 0)}%`,
                    backgroundColor: part.color,
                  }}
                  title={`${part.label}: ${part.valueLabel}`}
                />
              ))}
            </div>

            <dl className="space-y-2 pt-1 text-xs">
              {parts.map((part) => (
                <div key={part.label} className="flex items-center justify-between gap-2">
                  <dt className="flex items-center gap-2 text-[#475569] min-w-0">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: part.color }}
                    />
                    <span className="truncate">{part.label}</span>
                  </dt>
                  <dd className="font-semibold text-[#0F172A] tabular-nums shrink-0">
                    {part.valueLabel}
                  </dd>
                </div>
              ))}
            </dl>
          </>
        )}

        {summaryLinkLabel && onSummaryLink && (
          <button
            type="button"
            onClick={onSummaryLink}
            className="inline-flex items-center gap-1 pt-1 text-xs font-bold text-[#0A4D38] hover:underline"
          >
            <span>{summaryLinkLabel}</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        )}
      </section>

      {shortcuts.length > 0 && (
        <section className="rounded-[20px] border border-[#E5EAE8] bg-white p-5 shadow-2xs space-y-3">
          <div className="flex items-center gap-2 text-[#0F172A]">
            <Layers className="h-4 w-4 text-[#0A4D38]" strokeWidth={1.8} />
            <h3 className="text-sm font-bold">Akses cepat</h3>
          </div>

          <div className="space-y-2">
            {shortcuts.map((sc) => (
              <button
                key={sc.label}
                type="button"
                onClick={sc.onClick}
                className="flex w-full items-center gap-3 rounded-xl border border-[#E5EAE8] bg-[#FAFDFB] px-3 py-2.5 text-left transition-colors hover:border-[#0A4D38]/40 hover:bg-emerald-50/40"
              >
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border ${SHORTCUT_TONE[sc.tone]}`}>
                  <sc.icon className="h-4 w-4" strokeWidth={1.7} />
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block text-xs font-bold text-[#0F172A] truncate">{sc.label}</b>
                  <small className="block text-[11px] text-[#5B6B7A] truncate">{sc.hint}</small>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#64748B]" />
              </button>
            ))}
          </div>
        </section>
      )}
    </aside>
  );
}
