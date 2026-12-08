import { useMemo } from 'react';
import { AlertTriangle, BellRing, CheckCircle2, Receipt, X } from 'lucide-react';
import type { ReceivableLite } from '../../services/hqAgentOfficeService';
import { formatHonestIdr } from '../../lib/dashboard/honestNumberFormat';

interface UnpaidReceivablesDrawerProps {
  open: boolean;
  receivables: ReceivableLite[];
  onClose: () => void;
  onCreateReminderTask: (item: ReceivableLite) => void;
  onMarkNeedsReview?: (item: ReceivableLite) => void;
  onOpenFinanceModule?: () => void;
}

function computeDaysOverdue(dueDate: string | null): { days: number; badDate: boolean } {
  if (!dueDate) return { days: 0, badDate: false };
  const parsed = Date.parse(dueDate);
  if (!Number.isFinite(parsed)) return { days: 0, badDate: true };
  const year = new Date(parsed).getUTCFullYear();
  if (year < 2000 || year > 2100) return { days: 0, badDate: true };
  const diff = Math.floor((Date.now() - parsed) / 86_400_000);
  return { days: Math.max(0, diff), badDate: false };
}

export function UnpaidReceivablesDrawer({
  open,
  receivables,
  onClose,
  onCreateReminderTask,
  onMarkNeedsReview,
  onOpenFinanceModule,
}: UnpaidReceivablesDrawerProps) {
  const enriched = useMemo(
    () =>
      receivables
        .filter((r) => (r.remaining_amount ?? 0) > 0)
        .map((r) => {
          const { days, badDate } = computeDaysOverdue(r.due_date);
          const needsReview = Boolean(r.needsReviewReason) || badDate;
          return { raw: r, daysOverdue: days, badDate, needsReview };
        })
        .sort(
          (a, b) =>
            b.daysOverdue - a.daysOverdue ||
            b.raw.remaining_amount - a.raw.remaining_amount,
        ),
    [receivables],
  );

  const totalUnpaidRp = useMemo(
    () => enriched.reduce((s, e) => s + e.raw.remaining_amount, 0),
    [enriched],
  );
  const reviewCount = useMemo(
    () => enriched.filter((e) => e.needsReview).length,
    [enriched],
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex justify-end bg-black/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="unpaid-receivables-title"
      data-testid="unpaid-receivables-drawer"
    >
      <div className="panel flex h-full w-full max-w-2xl flex-col border-l border-line bg-panel shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="space-y-1">
            <h2 id="unpaid-receivables-title" className="text-[18px] font-bold text-bone">
              Daftar yang Belum Membayar
            </h2>
            <p className="text-[14px] text-mist">
              Total{' '}
              <strong className="text-bone">
                {formatHonestIdr(totalUnpaidRp, { exact: true })}
              </strong>{' '}
              dari {enriched.length} catatan.
              {reviewCount > 0 &&
                ` (${reviewCount} catatan perlu dicek karena mirip belanja internal/tanggal janggal).`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup daftar belum bayar"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-line bg-[var(--lift)] text-mist hover:text-bone"
          >
            <X size={18} />
          </button>
        </div>

        <div className="thin-scrollbar flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {enriched.length === 0 ? (
            <div className="rounded-2xl border border-emerald/30 bg-emerald/[0.06] p-6 text-center space-y-2">
              <CheckCircle2 size={28} className="mx-auto text-emerald" />
              <p className="text-[16px] font-semibold text-bone">
                Tidak ada tagihan belum dibayar saat ini.
              </p>
              <p className="text-[14px] text-mist">
                Semua catatan pembayaran pelanggan sudah lunas atau belum ada tagihan baru.
              </p>
            </div>
          ) : (
            enriched.map(({ raw: item, daysOverdue, badDate, needsReview }) => (
              <div
                key={item.id}
                data-testid={`receivable-row-${item.id}`}
                className="rounded-xl border border-line bg-[var(--wash)]/60 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[15px] font-bold text-bone">
                        {item.debtor_name}
                      </h3>
                      {needsReview ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber/40 bg-amber/15 px-2.5 py-0.5 text-[12px] font-semibold text-amber">
                          <AlertTriangle size={12} />
                          Perlu dicek dulu (mirip belanja/tanggal janggal)
                        </span>
                      ) : daysOverdue > 0 ? (
                        <span className="inline-flex items-center rounded-full border border-rose/40 bg-rose/15 px-2.5 py-0.5 text-[12px] font-semibold text-rose">
                          Lewat tempo {daysOverdue} hari
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full border border-sky/40 bg-sky/15 px-2.5 py-0.5 text-[12px] font-semibold text-sky">
                          Belum jatuh tempo
                        </span>
                      )}
                    </div>
                    <p className="text-[14px] text-mist">
                      Jatuh tempo: {item.due_date || 'Belum diisi'}
                      {badDate ? ' (Tanggal janggal perlu diperbaiki)' : ''}
                      {item.needsReviewReason ? ` · ${item.needsReviewReason}` : ''}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[16px] font-bold text-bone tabular-nums">
                      {formatHonestIdr(item.remaining_amount, { exact: true })}
                    </div>
                    <div className="text-[12px] text-muted">Sisa belum dibayar</div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onCreateReminderTask(item)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald px-3.5 py-2 text-[14px] font-semibold text-on-accent hover:bg-[#34d399]"
                  >
                    <BellRing size={15} />
                    Buat tugas tagih (tidak kirim pesan)
                  </button>
                  {needsReview && onMarkNeedsReview && (
                    <button
                      type="button"
                      onClick={() => onMarkNeedsReview(item)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber/40 bg-amber/10 px-3.5 py-2 text-[14px] font-semibold text-amber hover:bg-amber/20"
                    >
                      <Receipt size={15} />
                      Tandai untuk dicek di Keuangan
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-line px-5 py-3">
          {onOpenFinanceModule && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFinanceModule();
              }}
              className="text-[14px] font-semibold text-sky hover:underline"
            >
              Buka halaman Keuangan lengkap
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="ml-auto rounded-xl border border-line bg-[var(--lift)] px-4 py-2 text-[14px] font-semibold text-bone hover:border-emerald/45"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
