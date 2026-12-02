import type { LucideIcon } from 'lucide-react';

interface MetricMiniCardProps {
  label: string;
  value: string;
  sub?: string;
  icon?: LucideIcon;
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'primary';
  trend?: 'up' | 'down' | 'neutral';
}

const toneStyles = {
  default: 'bg-[#F8FAF9] border-[#E5EAE8]',
  success: 'bg-[#ECFDF5] border-[#BBF7D0]',
  warning: 'bg-[#FFFBEB] border-[#FDE68A]',
  danger: 'bg-[#FEF2F2] border-[#FECACA]',
  primary: 'bg-[#EAF7F1] border-[#A7D7C6]',
};

const valueTone = {
  default: 'text-[#162B23]',
  success: 'text-[#047857]',
  warning: 'text-[#B45309]',
  danger: 'text-[#B91C1C]',
  primary: 'text-[#157F5F]',
};

export default function MetricMiniCard({
  label,
  value,
  sub,
  icon: Icon,
  tone = 'default',
  trend,
}: MetricMiniCardProps) {
  const trendChar = trend === 'up' ? '↑' : trend === 'down' ? '↓' : trend === 'neutral' ? '→' : null;

  return (
    <div className={`rounded-[14px] border p-3 ${toneStyles[tone]}`}>
      {Icon && <Icon className="w-4 h-4 text-[#5B6B7A] mb-1" />}
      <div className="text-[10px] font-extrabold text-[#71847A] uppercase tracking-[0.1em]">{label}</div>
      <div className={`text-lg font-extrabold tabular-nums leading-tight mt-0.5 ${valueTone[tone]}`}>
        {value}
        {trendChar && (
          <span className="text-xs ml-0.5 font-sans">{trendChar}</span>
        )}
      </div>
      {sub && <div className="text-[10px] text-slate-500 mt-0.5">{sub}</div>}
    </div>
  );
}
