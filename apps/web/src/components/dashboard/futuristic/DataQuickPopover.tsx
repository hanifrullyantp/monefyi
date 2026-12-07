import { useEffect, useRef, type ReactNode } from 'react';
import { ArrowUpRight, AlertTriangle, X } from 'lucide-react';
import { cn } from '../../../utils/cn';
import { Chip } from './primitives';

export interface QuickPopoverRow {
  label: string;
  value: string;
  tone?: 'default' | 'emerald' | 'amber' | 'rose' | 'sky';
}

export interface DataQuickPopoverPayload {
  id: string;
  eyebrow: string;
  title: string;
  statusLabel?: string;
  statusColor?: string;
  rows: QuickPopoverRow[];
  note?: string;
  warningListTitle?: string;
  warningItems?: string[];
  primaryLabel: string;
  onPrimaryAction: () => void;
  secondaryLabel?: string;
  onSecondaryAction?: () => void;
}

const ROW_TONE_CLASS: Record<NonNullable<QuickPopoverRow['tone']>, string> = {
  default: 'text-bone',
  emerald: 'text-emerald',
  amber: 'text-amber',
  rose: 'text-rose',
  sky: 'text-sky',
};

export function DataQuickPopover({
  data,
  onClose,
  footerExtra,
}: {
  data: DataQuickPopoverPayload | null;
  onClose: () => void;
  footerExtra?: ReactNode;
}) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!data) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 20);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [data, onClose]);

  if (!data) return null;

  return (
    <div
      className="fixed inset-0 z-[95] flex items-end justify-center md:items-center md:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hq-quick-popover-title"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Tutup ringkasan data"
        className="fade-in absolute inset-0 cursor-default bg-[var(--scrim)] backdrop-blur-[2px]"
      />

      <div className="sheet-up md:modal-in force-dark overlay-dark panel relative z-10 w-full overflow-hidden rounded-t-[22px] border border-line bg-panel shadow-2xl md:max-w-[440px] md:rounded-[18px]">
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-line md:hidden" />

        <div className="flex items-start justify-between gap-3 border-b border-line/70 px-4 pb-3 pt-3 sm:px-5 sm:pt-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted">
                {data.eyebrow}
              </span>
              {data.statusLabel && (
                <Chip color={data.statusColor ?? '#10b981'}>
                  {data.statusLabel}
                </Chip>
              )}
            </div>
            <h3
              id="hq-quick-popover-title"
              className="mt-1 text-[16px] font-semibold leading-snug text-bone"
            >
              {data.title}
            </h3>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line bg-[var(--lift)] text-mist transition-colors hover:border-emerald/40 hover:text-bone focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald"
          >
            <X size={15} />
          </button>
        </div>

        <div className="max-h-[62svh] space-y-3 overflow-y-auto px-4 py-3.5 sm:px-5">
          <dl className="divide-y divide-line/60 rounded-xl border border-line/70 bg-[var(--wash)]">
            {data.rows.slice(0, 5).map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between gap-3 px-3 py-2.5"
              >
                <dt className="text-[12px] text-mist">{row.label}</dt>
                <dd
                  className={cn(
                    'num text-right text-[12px] font-semibold',
                    ROW_TONE_CLASS[row.tone ?? 'default'],
                  )}
                >
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>

          {data.warningItems && data.warningItems.length > 0 && (
            <div className="rounded-xl border border-amber/30 bg-amber/[0.07] px-3 py-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-amber">
                <AlertTriangle size={12} />
                <span>{data.warningListTitle || 'Komponen data yang kurang'}</span>
              </div>
              <ul className="mt-1.5 flex flex-wrap gap-1.5">
                {data.warningItems.map((item) => (
                  <li
                    key={item}
                    className="rounded-md border border-amber/30 bg-ink/60 px-2 py-0.5 text-[11px] text-bone"
                  >
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {data.note && (
            <p className="rounded-lg border border-line/60 bg-[var(--lift)] px-3 py-2 text-[11.5px] leading-relaxed text-mist">
              {data.note}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-line/70 bg-ink/90 px-4 py-3 sm:px-5">
          {footerExtra}
          {data.secondaryLabel && data.onSecondaryAction && (
            <button
              type="button"
              onClick={() => {
                data.onSecondaryAction?.();
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-line bg-[var(--lift)] px-3 py-2.5 text-[12px] font-medium text-mist transition-colors hover:border-emerald/40 hover:text-bone"
            >
              {data.secondaryLabel}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              data.onPrimaryAction();
            }}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald px-3.5 py-2.5 text-[12px] font-semibold text-on-accent transition-colors hover:bg-[#34d399]"
          >
            <span>{data.primaryLabel}</span>
            <ArrowUpRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
