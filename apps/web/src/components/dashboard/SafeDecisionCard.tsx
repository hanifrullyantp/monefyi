import { useState } from 'react';
import {
  ArrowRight,
  Check,
  HelpCircle,
  MessageSquarePlus,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { Agent, Decision } from '../../lib/dashboard/futuristicAdapter';
import { formatHonestIdr } from '../../lib/dashboard/honestNumberFormat';
import { cn } from '../../utils/cn';

const REJECT_REASONS = [
  'Nominal atau datanya perlu dicek ulang',
  'Jadwal pelaksanaan berubah',
  'Bukan prioritas saat ini',
  'Alasan lain (lihat catatan)',
];

function getOutcomeButtonLabel(d: Decision): string {
  const lower = `${d.title} ${d.kind}`.toLowerCase();
  if (lower.includes('tagih') || lower.includes('piutang')) {
    return 'Buat tugas tagih (tidak kirim pesan)';
  }
  if (lower.includes('draf') || lower.includes('nota') || lower.includes('kasbon')) {
    return 'Simpan sebagai catatan resmi (bisa dibatalkan)';
  }
  if (lower.includes('rap') || lower.includes('anggaran')) {
    return 'Siapkan draf rencana biaya (bisa dibatalkan)';
  }
  if (lower.includes('jadwal') || lower.includes('proyek')) {
    return 'Buat pengingat jadwal proyek';
  }
  return 'Simpan langkah ini (tidak mengirim pesan)';
}

function getWhatWillHappenText(d: Decision): string {
  const sendsExternalMessage = /kirim_wa|send_whatsapp|email_client/i.test(
    String(d.rawAction || ''),
  );
  if (sendsExternalMessage) {
    return `Menyiapkan pesan tindak lanjut dan mencatat riwayat agar mudah dilacak. Membutuhkan konfirmasi Anda sebelum mengirim ke luar.`;
  }
  return `Mencatat tugas tindak lanjut di sistem Froyek. Tidak mengirim pesan WhatsApp/email ke pelanggan atau pekerja siapa pun, dan tidak mengubah saldo kas otomatis.`;
}

function getRiskLevel(d: Decision): { label: string; isSafe: boolean } {
  if (d.cost.toLowerCase().includes('aman') || !d.cost.toLowerCase().includes('risiko')) {
    return { label: 'Aman', isSafe: true };
  }
  return { label: 'Perlu dicek', isSafe: false };
}

interface SafeDecisionCardProps {
  decision: Decision;
  agent?: Agent;
  readOnly?: boolean;
  onApprove: (id: string) => void;
  onReject: (id: string, reason: string) => void;
  onDefer?: (id: string) => void;
  onAskAi?: (decision: Decision) => void;
  onOpenPlan?: (decision: Decision) => void;
  onInstruct?: (decision: Decision, instruction: string) => void;
}

export function SafeDecisionCard({
  decision: d,
  agent,
  readOnly = false,
  onApprove,
  onReject,
  onDefer,
  onAskAi,
  onOpenPlan,
  onInstruct,
}: SafeDecisionCardProps) {
  const [isRejecting, setIsRejecting] = useState(false);
  const [reason, setReason] = useState(REJECT_REASONS[0]);
  const [showCustomInput, setShowCustomInput] = useState(false);
  const [customNote, setCustomNote] = useState('');

  const risk = getRiskLevel(d);
  const outcomeLabel = getOutcomeButtonLabel(d);
  const whatWillHappen = getWhatWillHappenText(d);
  const formattedExactAmount =
    d.exactAmountRp != null && d.exactAmountRp > 0
      ? formatHonestIdr(d.exactAmountRp, { exact: true })
      : null;

  return (
    <article
      data-testid={`decision-card-${d.id}`}
      className="rounded-2xl border border-line bg-[var(--wash)]/70 p-4 sm:p-5 space-y-3.5 transition-colors hover:border-emerald/40"
    >
      {/* Baris header awam: bidang, risiko, nilai tepat, tombol tunda */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="rounded-full border border-line bg-panel px-2.5 py-0.5 text-[12px] font-semibold text-mist">
            {agent?.call || 'Umum'}
          </span>
          <span
            className={cn(
              'rounded-full border px-2.5 py-0.5 text-[12px] font-semibold',
              risk.isSafe
                ? 'border-emerald/40 bg-emerald/15 text-emerald'
                : 'border-amber/40 bg-amber/15 text-amber',
            )}
          >
            Tingkat risiko: {risk.label}
          </span>
          {formattedExactAmount && (
            <span className="rounded-full border border-sky/35 bg-sky/10 px-2.5 py-0.5 text-[13px] font-bold text-bone tabular-nums">
              Nilai: {formattedExactAmount}
            </span>
          )}
        </div>

        {!readOnly && onDefer && (
          <button
            type="button"
            onClick={() => onDefer(d.id)}
            title="Lewati dulu, lihat lagi nanti"
            className="inline-flex items-center gap-1 rounded-lg border border-line bg-panel px-2.5 py-1 text-[13px] text-mist hover:text-bone"
          >
            <X size={14} /> Nanti dulu
          </button>
        )}
      </div>

      {/* Kalimat utama bahasa awam */}
      <div className="space-y-1.5">
        <h3 className="text-[16px] font-bold leading-snug text-bone">{d.title}</h3>
        {d.detail && d.detail !== d.title && (
          <p className="text-[14px] leading-relaxed text-mist">{d.detail}</p>
        )}
      </div>

      {/* Alasan persetujuan langsung terlihat tanpa accordion tersembunyi */}
      <div className="rounded-xl border border-amber/30 bg-amber/[0.06] px-3.5 py-2.5 space-y-1">
        <div className="text-[13px] font-semibold text-amber">
          Kenapa ini butuh izin Anda?
        </div>
        <p className="text-[14px] leading-relaxed text-bone">{d.sop}</p>
      </div>

      {/* Pratinjau efek & jaminan bisa dibatalkan */}
      <div className="rounded-xl border border-emerald/30 bg-emerald/[0.06] px-3.5 py-2.5 space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-emerald">
            <ShieldCheck size={15} /> Yang akan terjadi jika Anda setuju
          </span>
          <span className="inline-flex items-center gap-1 text-[12px] font-medium text-emerald">
            <RotateCcw size={12} /> Bisa dibatalkan kapan saja
          </span>
        </div>
        <p className="text-[14px] leading-relaxed text-bone">{whatWillHappen}</p>
        {d.impact && (
          <p className="text-[13px] text-emerald/95 font-medium">
            Manfaat: {d.impact}
          </p>
        )}
      </div>

      {/* Tombol aksi berlabel HASIL */}
      {readOnly ? (
        <p className="text-[14px] text-muted">
          Mode hanya baca — tombol persetujuan dinonaktifkan sementara.
        </p>
      ) : !isRejecting ? (
        <div className="space-y-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onApprove(d.id)}
              data-testid={`approve-decision-${d.id}`}
              className="inline-flex flex-1 min-w-[220px] items-center justify-center gap-2 rounded-xl bg-emerald px-4 py-2.5 text-[14px] font-semibold text-on-accent hover:bg-[#34d399]"
            >
              <Check size={16} strokeWidth={2.5} />
              <span>{outcomeLabel}</span>
            </button>
            <button
              type="button"
              onClick={() => setIsRejecting(true)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-line bg-panel px-3.5 py-2.5 text-[14px] font-medium text-mist hover:border-rose/40 hover:text-rose"
            >
              Tolak
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[13px]">
            {onAskAi && (
              <button
                type="button"
                onClick={() => onAskAi(d)}
                className="inline-flex items-center gap-1.5 font-semibold text-sky hover:underline"
              >
                <HelpCircle size={14} /> Tidak yakin? Tanya AI
              </button>
            )}
            {onOpenPlan && (
              <button
                type="button"
                onClick={() => onOpenPlan(d)}
                className="inline-flex items-center gap-1 font-semibold text-emerald hover:underline"
              >
                Lihat langkah lengkap di Rencana <ArrowRight size={14} />
              </button>
            )}
            {onInstruct && (
              <button
                type="button"
                onClick={() => setShowCustomInput((v) => !v)}
                className="inline-flex items-center gap-1 text-mist hover:text-bone"
              >
                <MessageSquarePlus size={14} /> Tulis arahan sendiri
              </button>
            )}
          </div>

          {showCustomInput && onInstruct && (
            <div className="flex flex-col gap-2 sm:flex-row pt-1">
              <input
                type="text"
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder="Contoh: Tunggu sampai hari Jumat ya"
                className="flex-1 rounded-xl border border-line bg-[var(--field)] px-3 py-2 text-[14px] text-bone placeholder:text-muted outline-none focus:border-emerald"
              />
              <button
                type="button"
                disabled={!customNote.trim()}
                onClick={() => {
                  const clean = customNote.trim();
                  if (!clean) return;
                  onInstruct(d, clean);
                  setCustomNote('');
                  setShowCustomInput(false);
                }}
                className="rounded-xl border border-sky/40 bg-sky/15 px-3.5 py-2 text-[14px] font-semibold text-sky disabled:opacity-45"
              >
                Kirim Arahan
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-rose/30 bg-rose/[0.05] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-semibold text-rose">
              Kenapa ditolak?
            </span>
            <button
              type="button"
              onClick={() => setIsRejecting(false)}
              className="text-[14px] text-mist hover:text-bone"
            >
              Batal
            </button>
          </div>
          <select
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            aria-label="Alasan penolakan"
            className="w-full rounded-xl border border-line bg-[var(--field)] px-3 py-2 text-[14px] text-bone outline-none"
          >
            {REJECT_REASONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              onReject(d.id, reason);
              setIsRejecting(false);
            }}
            className="w-full rounded-xl border border-rose/40 bg-rose/15 py-2 text-[14px] font-semibold text-rose hover:bg-rose/25"
          >
            Konfirmasi Tolak
          </button>
        </div>
      )}
    </article>
  );
}
