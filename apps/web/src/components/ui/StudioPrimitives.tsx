import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';
import { Sparkles } from 'lucide-react';
import { cn } from '../../utils/cn';

/**
 * Canonical RAB Studio UI Primitives (`modul-rab-arena` design language).
 * Digunakan lintas halaman Froyek agar seluruh aplikasi memiliki satu sistem desain menyatu.
 */

export function StudioEyebrow({
  children,
  tone = 'accent',
  dash = false,
  className,
}: {
  children: ReactNode;
  tone?: 'accent' | 'ai' | 'muted' | 'finance' | 'light';
  dash?: boolean;
  className?: string;
}) {
  const tones = {
    accent: 'text-[#157F5F]',
    ai: 'text-[#6D28D9]',
    muted: 'text-[#71847A]',
    finance: 'text-[#1D4ED8]',
    light: 'text-[#C5E3CE]',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.14em]',
        tones[tone],
        className,
      )}
    >
      {dash && <span className="h-[2px] w-4 rounded-full bg-[#68A485]" aria-hidden="true" />}
      {children}
    </span>
  );
}

export function StudioPageHeader({
  eyebrow,
  title,
  subtitle,
  right,
  className,
}: {
  eyebrow?: string;
  title: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-3', className)}>
      <div className="min-w-0">
        {eyebrow && (
          <div className="mb-1">
            <StudioEyebrow tone="muted" dash>
              {eyebrow}
            </StudioEyebrow>
          </div>
        )}
        <h1 className="text-[24px] sm:text-[28px] font-extrabold leading-[1.15] tracking-[-0.035em] text-[#162B23] truncate">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1 max-w-2xl text-[12px] sm:text-[13px] leading-5 text-[#5B6B7A]">
            {subtitle}
          </p>
        )}
      </div>
      {right && <div className="flex flex-wrap items-center gap-2 shrink-0">{right}</div>}
    </div>
  );
}

export function StudioHeroBanner({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        'relative isolate overflow-hidden rounded-[18px] text-white soft-shadow',
        className,
      )}
      style={{
        background: 'linear-gradient(115deg, #064B36 0%, #075D43 56%, #1C7453 100%)',
      }}
    >
      <div className="hero-grid pointer-events-none absolute inset-0 -z-10 opacity-75" aria-hidden="true" />
      {children}
    </section>
  );
}

export function StudioCard({
  className,
  children,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-[18px] border border-[#E5EAE8] bg-white soft-shadow transition-colors',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function StudioSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
}: {
  options: Array<{ id: T; label: ReactNode; badge?: ReactNode }>;
  value: T;
  onChange: (id: T) => void;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex items-center gap-0.5 rounded-[10px] bg-[#E9EEEA] p-[3px]',
        className,
      )}
    >
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.id)}
            className={cn(
              'inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-[7px] px-3 text-[12px] font-semibold transition-all whitespace-nowrap border',
              active
                ? 'bg-white text-[#155F43] border-[#DBE4DC] shadow-[0_1px_4px_rgba(29,64,52,0.07)]'
                : 'border-transparent text-[#64756B] hover:text-[#162B23]',
            )}
          >
            <span>{opt.label}</span>
            {opt.badge}
          </button>
        );
      })}
    </div>
  );
}

export function StudioBadge({
  children,
  tone = 'neutral',
  dot = false,
  className,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'green' | 'amber' | 'red' | 'blue' | 'violet';
  dot?: boolean;
  className?: string;
}) {
  const tones = {
    neutral: 'bg-[#F3F6F4] text-[#5B6B7A] border-[#E5EAE8]',
    green: 'bg-[#ECFDF5] text-[#047857] border-[#BBF7D0]',
    amber: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
    red: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
    blue: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#DBEAFE]',
    violet: 'bg-[#F5F3FF] text-[#6D28D9] border-[#DDD6FE]',
  };
  const dotColors = {
    neutral: 'bg-[#8A99A6]',
    green: 'bg-[#10B981]',
    amber: 'bg-[#F59E0B]',
    red: 'bg-[#EF4444]',
    blue: 'bg-[#1D4ED8]',
    violet: 'bg-[#7C3AED]',
  };
  return (
    <span
      className={cn(
        'inline-flex min-h-6 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold leading-5',
        tones[tone],
        className,
      )}
    >
      {dot && <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', dotColors[tone])} aria-hidden="true" />}
      {children}
    </span>
  );
}

export function StudioButton({
  variant = 'primary',
  size = 'md',
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'finance' | 'danger' | 'ai';
  size?: 'sm' | 'md' | 'lg';
}) {
  const base =
    'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.99]';
  const variants = {
    primary: 'bg-[#157F5F] text-white hover:bg-[#11694F] active:bg-[#0D5842] shadow-[0_1px_2px_rgba(6,78,59,0.2)]',
    secondary: 'bg-white text-[#0F172A] border border-[#E5EAE8] hover:border-[#CBD7D2] hover:bg-[#FAFCFB]',
    ghost: 'text-[#5B6B7A] hover:text-[#0F172A] hover:bg-[#EEF3F0]',
    finance: 'bg-[#1D4ED8] text-white hover:bg-[#1A44BD]',
    danger: 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA] hover:bg-[#FEE2E2]',
    ai: 'bg-[#7C3AED] text-white hover:bg-[#6D28D9]',
  };
  const sizes = {
    sm: 'min-h-[38px] px-3 text-[12px]',
    md: 'min-h-[44px] px-4 text-[13px]',
    lg: 'min-h-[50px] px-5 text-[14px]',
  };
  return (
    <button className={cn(base, variants[variant], sizes[size], className)} {...props}>
      {children}
    </button>
  );
}

export function StudioAIInsightCard({
  title = 'Analisa AI',
  action,
  children,
  className,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('rounded-[16px] border border-[#DDD6FE] bg-[#F5F3FF] p-4', className)}>
      <div className="mb-2 flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#EDE9FE] text-[#6D28D9]">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <StudioEyebrow tone="ai">{title}</StudioEyebrow>
        </div>
        {action}
      </div>
      <div className="text-[12px] leading-5 text-[#4C3E68]">{children}</div>
    </div>
  );
}

export function StudioEmptyState({
  icon,
  title,
  description,
  action,
  compact,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-[16px] border border-dashed border-[#D7E1DC] bg-[#FBFDFC] px-5 text-center',
        compact ? 'py-8' : 'py-12',
      )}
    >
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#E5EAE8] bg-white text-[#157F5F]">
        {icon}
      </div>
      <p className="text-[14px] font-bold text-[#162B23]">{title}</p>
      <p className="mt-1 max-w-sm text-[12px] leading-5 text-[#5B6B7A]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

