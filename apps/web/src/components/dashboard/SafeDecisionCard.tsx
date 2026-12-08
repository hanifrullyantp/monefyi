import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  HelpCircle,
  MessageSquarePlus,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { Agent, Decision, ProjectItem } from '../../lib/dashboard/futuristicAdapter';
import {
  buildStructuredDecisionView,
  type DecisionActionOption,
  type StructuredDecisionView,
} from '../../lib/dashboard/decisionCardModel';
import { cn } from '../../utils/cn';

const REJECT_REASONS = [
  'Nominal atau datanya perlu dicek ulang',
  'Jadwal pelaksanaan berubah',
  'Bukan prioritas saat ini',
  'Alasan lain (lihat catatan)',
];

interface SafeDecisionCardProps {
  decision: Decision;
  agent?: Agent;
  projects?: ProjectItem[];
  readOnly?: boolean;
  defaultExpanded?: boolean;
  onApprove: (id: string, selectedOption?: DecisionActionOption) => void;
  onReject: (id: string, reason: string) => void;
  onDefer?: (id: string) => void;
  onAskAi?: (decision: Decision) => void;
  onOpenPlan?: (decision: Decision) => void;
  onOpenSource?: (view: StructuredDecisionView, decision: Decision) => void;
  onInstruct?: (decision: Decision, instruction: string) => void;
}

export function SafeDecisionCard({
  decision: d,
  agent,
  projects = [],
  readOnly = false,
  defaultExpanded = false,
  onApprove,
  onReject,
  onDefer,
  onAskAi,
  onOpenPlan,
  onOpenSource,
  onInstruct,
}: SafeDecisionCardProps) {
  const view = useMemo(
    () => buildStructuredDecisionView(d, projects, agent?.call),
    [agent?.call, d, projects],
  );

  const defaultOptionId =
    view.actionOptions.find((o) => o.isDefault)?.id ?? view.actionOptions[0]?.id ?? '';

  const [expanded, setExpanded] = useState<boolean>(defaultExpanded);
  const [selectedOptionId, setSelectedOptionId] = useState<string>(defaultOptionId);
  const [isRejecting, setIsRejecting] = useState(false);
  const [reason, setReason] = useState(REJECT_REASONS[0]);
  const [showCustomInput, setShowCustomInput] = useState(false);
  const [customNote, setCustomNote] = useState('');

  const selectedOption =
    view.actionOptions.find((o) => o.id === selectedOptionId) ?? view.actionOptions[0];

  return (
    <article
      data-testid={`decision-card-${d.id}`}
      data-expanded={expanded ? 'true' : 'false'}
      className="rounded-2xl border border-line bg-[var(--wash)]/75 p-3.5 sm:p-4 space-y-2.5 transition-colors hover:border-emerald/40"
    >
      {/* Baris atas (Gambar 1): bidang, risiko, link langsung ke halaman terkait, nanti dulu, & panah detail */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span className="rounded-full border border-line bg-panel px-2.5 py-0.5 text-[11.5px] font-semibold text-mist">
            {view.categoryLabel}
          </span>
          <span
            className={cn(
              'rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold',
              view.isSafeRisk
                ? 'border-emerald/40 bg-emerald/15 text-emerald'
                : 'border-amber/40 bg-amber/15 text-amber',
            )}
          >
            Risiko: {view.isSafeRisk ? 'Aman' : 'Perlu dicek'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {onOpenSource && (
            <button
              type="button"
              onClick={() => onOpenSource(view, d)}
              data-testid={`open-decision-source-${d.id}`}
              className="inline-flex items-center gap-1 rounded-lg border border-sky/40 bg-sky/10 px-2.5 py-1 text-[12px] font-semibold text-sky hover:bg-sky/20"
            >
              <span>{view.openSourceLabel}</span>
              <ArrowUpRight size={12} />
            </button>
          )}
          {!readOnly && onDefer && (
            <button
              type="button"
              onClick={() => onDefer(d.id)}
              title="Lewati dulu, lihat lagi nanti"
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-panel px-2.5 py-1 text-[12px] text-mist hover:text-bone"
            >
              <X size={12} /> Nanti dulu
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            data-testid={`toggle-decision-detail-${d.id}`}
            aria-expanded={expanded}
            aria-label={expanded ? 'Sembunyikan detail persetujuan' : 'Lihat detail persetujuan'}
            title={expanded ? 'Sembunyikan detail' : 'Klik untuk detail & tindakan'}
            className={cn(
              'inline-flex h-7 w-7 items-center justify-center rounded-lg border transition-colors',
              expanded
                ? 'border-emerald/45 bg-emerald/15 text-emerald'
                : 'border-line bg-panel text-mist hover:border-emerald/40 hover:text-bone',
            )}
          >
            <ChevronDown
              size={15}
              className={cn('transition-transform duration-200', expanded && 'rotate-180')}
            />
          </button>
        </div>
      </div>

      {/* Headline 3 detik + tujuan berbahasa sederhana (tampil ringkas sampai Gambar 1, klik untuk buka detail) */}
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="block w-full space-y-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald/50 rounded-lg"
      >
        <h3 className="text-[14px] font-semibold leading-snug text-bone">
          {view.headline}
        </h3>
        <p className="text-[12.5px] leading-relaxed text-mist">
          {view.purposeSummary}
        </p>
      </button>

      {/* Detail lengkap muncul saat panah kebawah / kartu diklik */}
      {expanded && (
        <div
          data-testid={`decision-detail-body-${d.id}`}
          className="fade-in space-y-3 border-t border-line/60 pt-3"
        >

      {/* Ringkasan terstruktur 3 detik: Proyek, Piutang/Item, Nominal, Risiko */}
      <dl
        data-testid={`decision-summary-grid-${d.id}`}
        className="grid grid-cols-1 gap-2 rounded-xl border border-line/80 bg-panel/80 p-3 sm:grid-cols-2"
      >
        <div className="min-w-0">
          <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">
            Proyek
          </dt>
          <dd className="mt-0.5 text-[12.5px] font-semibold text-bone leading-snug">
            {view.projectName}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">
            {view.subjectLabel}
          </dt>
          <dd className="mt-0.5 text-[12.5px] font-semibold text-bone leading-snug break-words">
            {view.subjectValue}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">
            Nominal
          </dt>
          <dd className="mt-0.5 text-[12.5px] font-bold text-bone tabular-nums">
            {view.amountText}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">
            Risiko
          </dt>
          <dd
            className={cn(
              'mt-0.5 text-[12.5px] font-semibold',
              view.isSafeRisk ? 'text-emerald' : 'text-amber',
            )}
          >
            {view.riskLabel}
          </dd>
        </div>
      </dl>

      {/* Alasan & Dampak */}
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-xl border border-line/70 bg-panel/60 px-3 py-2.5 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-amber">
            Alasan
          </div>
          <p className="text-[12.5px] leading-relaxed text-bone">{view.reasonText}</p>
        </div>
        <div className="rounded-xl border border-emerald/25 bg-emerald/[0.05] px-3 py-2.5 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald">
            Dampak
          </div>
          <p className="text-[12.5px] leading-relaxed text-bone">{view.impactText}</p>
        </div>
      </div>

      {/* Yang akan dilakukan (dapat dipilih opsi tindakannya oleh pemilik) */}
      <div className="rounded-xl border border-emerald/30 bg-emerald/[0.05] px-3.5 py-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-emerald">
            <ShieldCheck size={14} /> Yang akan dilakukan
          </span>
          <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-emerald">
            <RotateCcw size={12} /> Bisa dibatalkan kapan saja
          </span>
        </div>

        <div className="space-y-1.5" role="radiogroup" aria-label="Pilih tindakan yang akan dilakukan">
          {view.actionOptions.map((opt) => {
            const checked = selectedOption?.id === opt.id;
            return (
              <label
                key={opt.id}
                className={cn(
                  'flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2 transition-colors',
                  checked
                    ? 'border-emerald/55 bg-panel'
                    : 'border-line/70 bg-panel/40 hover:border-line',
                )}
              >
                <input
                  type="radio"
                  name={`decision-opt-${d.id}`}
                  checked={checked}
                  onChange={() => setSelectedOptionId(opt.id)}
                  className="mt-0.5 h-3.5 w-3.5 accent-emerald-500"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] font-semibold text-bone">
                    {opt.label}
                  </div>
                  {checked && (
                    <p className="mt-0.5 text-[12px] leading-relaxed text-mist">
                      {opt.description}
                    </p>
                  )}
                </div>
              </label>
            );
          })}
        </div>

        <p className="text-[11.5px] text-mist">
          Aman: Tidak mengirim pesan WhatsApp/email otomatis dan bisa dibatalkan lewat Riwayat Aktivitas.
        </p>
      </div>

      {/* Tombol aksi berlabel HASIL */}
      {readOnly ? (
        <p className="text-[12.5px] text-muted">
          Mode hanya baca — tombol persetujuan dinonaktifkan sementara.
        </p>
      ) : !isRejecting ? (
        <div className="space-y-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onApprove(d.id, selectedOption)}
              data-testid={`approve-decision-${d.id}`}
              className="inline-flex flex-1 min-w-[200px] items-center justify-center gap-2 rounded-xl bg-emerald px-3.5 py-2 text-[12.5px] font-semibold text-on-accent hover:bg-[#34d399]"
            >
              <Check size={14} strokeWidth={2.5} />
              <span>{selectedOption?.buttonLabel || 'Simpan langkah ini (tidak kirim pesan)'}</span>
            </button>
            <button
              type="button"
              onClick={() => setIsRejecting(true)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-line bg-panel px-3 py-2 text-[12.5px] font-medium text-mist hover:border-rose/40 hover:text-rose"
            >
              Tolak
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[12px]">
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
        </div>
      )}
    </article>
  );
}
