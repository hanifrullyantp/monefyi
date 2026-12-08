import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { cn } from '../../../utils/cn';
import type { Agent } from '../../../lib/dashboard/futuristicAdapter';
import {
  X,
  Crown,
  HardHat,
  Wallet,
  Calculator,
  Users,
  Headset,
  ShoppingBag,
  type LucideIcon,
} from 'lucide-react';

export const AGENT_ICONS: Record<string, LucideIcon> = {
  manager: Crown,
  project: HardHat,
  finance: Wallet,
  estimator: Calculator,
  hrd: Users,
  purchasing: ShoppingBag,
  cs: Headset,
};

export function Reveal({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!('IntersectionObserver' in window)) {
      setShown(true);
      return;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setShown(true);
          io.disconnect();
        }
      },
      { rootMargin: '0px 0px -10% 0px', threshold: 0.06 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={cn('reveal', shown && 'is-visible', className)}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </div>
  );
}

export function useCountUp(target: number, duration = 950) {
  const [v, setV] = useState(target);
  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setV(target);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / duration);
      const e = 1 - Math.pow(1 - p, 3);
      setV(target * e);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return v;
}

export function LiveDot({
  color = '#10b981',
  className,
}: {
  color?: string;
  className?: string;
}) {
  return (
    <span className={cn('relative inline-flex h-1.5 w-1.5 shrink-0', className)}>
      <span
        className="dot-live absolute inset-0 rounded-full"
        style={{ background: color, color }}
      />
      <span
        className="absolute inset-0 rounded-full opacity-30 blur-[2.5px]"
        style={{ background: color }}
      />
    </span>
  );
}

export function Chip({
  children,
  color,
  className,
  bordered = true,
}: {
  children: ReactNode;
  color?: string;
  className?: string;
  bordered?: boolean;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-[3px] font-mono text-[11px] uppercase tracking-[0.06em]',
        bordered ? 'border' : '',
        className,
      )}
      style={
        color
          ? {
              color,
              borderColor: `color-mix(in srgb, ${color} 26%, transparent)`,
              background: `color-mix(in srgb, ${color} 9%, transparent)`,
            }
          : undefined
      }
    >
      {children}
    </span>
  );
}

export function DeltaChip({
  value,
  tone = 'up',
  className,
}: {
  value: string;
  tone?: 'up' | 'down' | 'flat';
  className?: string;
}) {
  const style =
    tone === 'up'
      ? { color: 'var(--pos)', background: 'var(--pos-bg)' }
      : tone === 'down'
        ? { color: 'var(--neg)', background: 'var(--neg-bg)' }
        : { color: 'var(--flat)', background: 'var(--flat-bg)' };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md px-1.5 py-[2px] font-mono text-[11px] font-medium',
        className,
      )}
      style={style}
    >
      <svg width="7" height="7" viewBox="0 0 8 8" fill="none" aria-hidden>
        {tone === 'up' ? (
          <path
            d="M4 1v6M1.4 3.6L4 1l2.6 2.6"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        ) : tone === 'down' ? (
          <path
            d="M4 7V1M1.4 4.4L4 7l2.6-2.6"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        ) : (
          <path
            d="M1 4h6"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        )}
      </svg>
      {value}
    </span>
  );
}

export function AgentAvatar({
  agent,
  size = 42,
  muted = false,
}: {
  agent: Agent;
  size?: number;
  muted?: boolean;
}) {
  const Glyph = AGENT_ICONS[agent.icon] ?? Crown;
  return (
    <span
      className="relative grid shrink-0 place-items-center rounded-[12px] border font-mono font-medium transition-opacity"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.29,
        color: muted ? 'var(--color-muted)' : agent.accent,
        borderColor: muted ? 'var(--color-line)' : `${agent.accent}38`,
        background: muted
          ? 'linear-gradient(150deg,var(--color-panel-3),var(--color-ink))'
          : `radial-gradient(120% 120% at 20% 0%, ${agent.accent}2e 0%, ${agent.accent}0d 48%, var(--color-ink) 100%)`,
        boxShadow: muted ? 'none' : `inset 0 1px 0 0 ${agent.accent}22`,
      }}
      aria-hidden
    >
      <Glyph size={size * 0.42} strokeWidth={1.8} className="relative z-10" />
      <span
        className="absolute right-1 top-1 h-[5px] w-[5px] rounded-full"
        style={{
          background: muted ? 'var(--color-muted)' : agent.accent,
          boxShadow: muted ? 'none' : `0 0 6px ${agent.accent}`,
        }}
      />
    </span>
  );
}

export function ProgressBar({
  value,
  color = '#10b981',
  height = 5,
  className,
  track = 'var(--track)',
  animate = true,
  striped = false,
}: {
  value: number;
  color?: string;
  height?: number;
  className?: string;
  track?: string;
  animate?: boolean;
  striped?: boolean;
}) {
  return (
    <div
      className={cn('relative w-full overflow-hidden rounded-full', className)}
      style={{ height, background: track }}
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={cn('relative h-full rounded-full', animate && 'grow-x')}
        style={{
          width: `${Math.max(0, Math.min(100, value))}%`,
          background: striped
            ? `repeating-linear-gradient(115deg, ${color}, ${color} 6px, color-mix(in srgb, ${color} 48%, transparent) 6px, color-mix(in srgb, ${color} 48%, transparent) 10px)`
            : `linear-gradient(90deg, color-mix(in srgb, ${color} 72%, transparent), ${color})`,
          boxShadow: `0 0 14px color-mix(in srgb, ${color} 34%, transparent)`,
        }}
      />
    </div>
  );
}

export function Ring({
  value,
  size = 44,
  stroke = 3.5,
  color = '#10b981',
  children,
  track = 'rgba(147,166,159,0.15)',
}: {
  value: number;
  size?: number;
  stroke?: number;
  color?: string;
  children?: ReactNode;
  track?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span
      className="relative inline-grid place-items-center"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={track}
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={
            c - (Math.max(0, Math.min(100, value)) / 100) * c
          }
          style={{
            transition: 'stroke-dashoffset 800ms cubic-bezier(0.16,1,0.3,1)',
            filter: `drop-shadow(0 0 4px color-mix(in srgb, ${color} 40%, transparent))`,
          }}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center">{children}</span>
    </span>
  );
}

export function Spark({
  data,
  color = '#10b981',
  width = 132,
  height = 36,
  area = true,
  showLast = true,
  strokeWidth = 1.6,
  className,
}: {
  data: number[];
  color?: string;
  width?: number;
  height?: number;
  area?: boolean;
  showLast?: boolean;
  strokeWidth?: number;
  className?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const safe = data.length > 0 ? data : [0, 0];
  const min = Math.min(...safe);
  const max = Math.max(...safe);
  const span = max - min || 1;
  const pad = 3;
  const pts = safe.map((d, i) => {
    const x = pad + (i / Math.max(1, safe.length - 1)) * (width - pad * 2);
    const y = height - pad - ((d - min) / span) * (height - pad * 2);
    return [x, y] as const;
  });
  const line = pts
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
    .join(' ');
  const fill = `${line} L${pts[pts.length - 1][0].toFixed(1)},${height} L${pts[0][0].toFixed(1)},${height} Z`;
  const last = pts[pts.length - 1];
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      className={cn('overflow-visible', className)}
      aria-hidden
    >
      <defs>
        <linearGradient id={`sg-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.32" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {area && <path d={fill} fill={`url(#sg-${uid})`} />}
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {showLast && (
        <>
          <circle cx={last[0]} cy={last[1]} r="2.4" fill={color} />
          <circle
            cx={last[0]}
            cy={last[1]}
            r="4.6"
            fill="none"
            stroke={color}
            strokeOpacity="0.3"
          />
        </>
      )}
    </svg>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
  compact = false,
}: {
  options: { value: T; label: string; hint?: string }[];
  value: T;
  onChange: (v: T) => void;
  label?: string;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        'inline-flex items-center gap-[3px] rounded-[9px] border border-line bg-[var(--seg-bg)] p-[3px]',
        className,
      )}
      role="group"
      aria-label={label}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            title={opt.hint}
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              'rounded-[6px] font-mono uppercase tracking-[0.06em] transition-all duration-200',
              compact ? 'px-2 py-[3px] text-[11px]' : 'px-2.5 py-[5px] text-[11.5px]',
              active
                ? 'bg-[var(--seg-active)] text-emerald shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]'
                : 'text-muted hover:bg-[var(--lift)] hover:text-mist',
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function Toggle({
  on,
  onChange,
  label,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className="toggle"
      data-on={on}
      onClick={() => onChange(!on)}
    />
  );
}

export function SectionHead({
  index,
  eyebrow,
  title,
  description,
  right,
  className,
}: {
  index?: string;
  eyebrow: string;
  title: string;
  description?: string;
  right?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between',
        className,
      )}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="h-1 w-1 rounded-full bg-emerald" />
          <span className="mono-label text-emerald/80">{eyebrow}</span>
          {index && (
            <span className="font-mono text-[11px] text-muted">/ {index}</span>
          )}
        </div>
        <h2 className="mt-2 text-[21px] font-medium leading-tight tracking-[-0.025em] text-bone sm:text-[24px]">
          {title}
        </h2>
        {description && (
          <p className="mt-1.5 max-w-xl text-[12px] leading-relaxed text-muted">
            {description}
          </p>
        )}
      </div>
      {right && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{right}</div>
      )}
    </div>
  );
}

export function ModalShell({
  children,
  onClose,
  labelledBy,
  maxWidth = 'max-w-[560px]',
  position = 'center',
}: {
  children: ReactNode;
  onClose: () => void;
  labelledBy: string;
  maxWidth?: string;
  position?: 'center' | 'bottom';
}) {
  return (
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
    >
      <button
        type="button"
        className="absolute inset-0 bg-[var(--scrim)] backdrop-blur-[3px] fade-in"
        aria-label="Tutup"
        onClick={onClose}
      />
      <div
        className={cn(
          'relative z-10 w-full overflow-hidden border border-line bg-panel shadow-[0_24px_80px_-20px_rgba(15,23,42,0.35)]',
          position === 'bottom'
            ? 'rounded-t-[22px] sm:rounded-[18px]'
            : 'rounded-t-[22px] sm:rounded-[18px]',
          maxWidth,
          position === 'center' ? 'modal-in' : 'sheet-up',
        )}
      >
        {children}
      </div>
    </div>
  );
}

export function CloseButton({
  onClose,
  label = 'Tutup',
}: {
  onClose: () => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClose}
      aria-label={label}
      className="grid h-8 w-8 place-items-center rounded-lg border border-line bg-[var(--lift)] text-mist transition-colors hover:border-line hover:bg-[var(--lift)] hover:text-bone"
    >
      <X size={14} />
    </button>
  );
}

