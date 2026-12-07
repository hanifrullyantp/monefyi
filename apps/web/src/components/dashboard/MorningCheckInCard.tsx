import { CheckCircle2, Clock, Sparkles, X } from 'lucide-react';
import type { MorningCheckInItem } from '../../lib/dashboard/proactiveGuard';

interface MorningCheckInCardProps {
  items: MorningCheckInItem[];
  onTriggerAction: (item: MorningCheckInItem) => void;
  onDismissItem: (itemId: string) => void;
  onSnoozeToday: () => void;
}

export function MorningCheckInCard({
  items,
  onTriggerAction,
  onDismissItem,
  onSnoozeToday,
}: MorningCheckInCardProps) {
  if (items.length === 0) return null;

  return (
    <section
      aria-label="Pemeriksaan Pagi Singkat"
      data-testid="morning-checkin-card"
      className="panel border-sky/30 bg-sky/[0.04] p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles size={16} className="text-sky" />
          <h3 className="text-[15px] font-bold text-bone">
            Pemeriksaan Pagi (Maksimal 3 pertanyaan singkat)
          </h3>
        </div>
        <button
          type="button"
          onClick={onSnoozeToday}
          data-testid="morning-checkin-snooze-btn"
          className="inline-flex items-center gap-1 rounded-lg border border-line bg-panel px-3 py-1 text-[13px] font-medium text-mist hover:text-bone"
        >
          <Clock size={13} /> Ingatkan besok saja
        </button>
      </div>

      <div className="grid gap-2.5 md:grid-cols-3">
        {items.slice(0, 3).map((item) => (
          <div
            key={item.id}
            data-testid={`morning-item-${item.id}`}
            className="flex flex-col justify-between rounded-xl border border-line bg-panel p-3.5 space-y-3"
          >
            <div className="space-y-1">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[14px] font-semibold text-bone leading-snug">
                  {item.title}
                </span>
                <button
                  type="button"
                  onClick={() => onDismissItem(item.id)}
                  aria-label={`Tutup pertanyaan ${item.title}`}
                  className="text-muted hover:text-bone shrink-0"
                >
                  <X size={14} />
                </button>
              </div>
              <p className="text-[13.5px] leading-relaxed text-mist">{item.question}</p>
            </div>

            <button
              type="button"
              onClick={() => onTriggerAction(item)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald/40 bg-emerald/15 px-3 py-2 text-[13.5px] font-semibold text-emerald hover:bg-emerald/25"
            >
              <CheckCircle2 size={14} />
              <span>{item.actionLabel}</span>
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
