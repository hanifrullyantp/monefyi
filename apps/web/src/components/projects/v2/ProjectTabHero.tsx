import type { ComponentType, ReactNode } from 'react';

type IconComponent = ComponentType<{ className?: string }>;

type Props = {
  icon: IconComponent;
  eyebrow: string;
  title: ReactNode;
  subtitle?: ReactNode;
  belowTitle?: ReactNode;
  right?: ReactNode;
  children?: ReactNode;
  align?: 'center' | 'start';
  gapClassName?: string;
};

export default function ProjectTabHero({
  icon: Icon,
  eyebrow,
  title,
  subtitle,
  belowTitle,
  right,
  children,
  align = 'center',
  gapClassName = 'gap-4',
}: Props) {
  return (
    <div
      className="relative overflow-hidden rounded-[24px] p-6 text-white shadow-[0_18px_40px_-24px_rgba(10,77,56,0.55)]"
      style={{ background: 'linear-gradient(135deg, #0A4D38 0%, #0F7052 100%)' }}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.16]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.55) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.55) 1px, transparent 1px)',
          backgroundSize: '28px 28px, 28px 28px, 100% 100%',
        }}
      />
      <div
        className={`relative flex flex-wrap ${align === 'start' ? 'items-start' : 'items-center'} justify-between ${gapClassName}`}
      >
        <div className="min-w-0">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-100/85 flex items-center gap-1.5 mb-2">
            <Icon className="w-4 h-4" /> {eyebrow}
          </div>
          {title}
          {subtitle != null && (
            <p className="text-sm text-emerald-50/80 mt-1">{subtitle}</p>
          )}
          {belowTitle}
        </div>
        {right}
      </div>
      {children != null && <div className="relative mt-4">{children}</div>}
    </div>
  );
}
