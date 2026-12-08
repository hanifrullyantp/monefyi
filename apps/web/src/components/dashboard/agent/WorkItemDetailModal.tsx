import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  Clock,
  Edit3,
  ExternalLink,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { formatHonestIdr } from '../../../lib/dashboard/honestNumberFormat';
import { REJECT_REASONS } from '../../../lib/dashboard/futuristicAdapter';
import type { AgentWorkItem } from '../../../services/workItemsService';
import { cn } from '../../../utils/cn';

interface WorkItemDetailModalProps {
  item: AgentWorkItem | null;
  busy?: boolean;
  demoActive?: boolean;
  onClose: () => void;
  onApprove?: (item: AgentWorkItem) => Promise<void> | void;
  onRevise?: (item: AgentWorkItem, instruction: string) => Promise<void> | void;
  onSnooze?: (item: AgentWorkItem) => Promise<void> | void;
  onReject?: (item: AgentWorkItem, reason: string) => Promise<void> | void;
  onAskAi?: (item: AgentWorkItem) => void;
  onOpenModule?: (moduleTab: string) => void;
  onSelectChildItem?: (child: AgentWorkItem) => void;
}

export function WorkItemDetailModal({
  item,
  busy = false,
  demoActive = false,
  onClose,
  onApprove,
  onRevise,
  onSnooze,
  onReject,
  onAskAi,
  onOpenModule,
  onSelectChildItem,
}: WorkItemDetailModalProps) {
  const [mode, setMode] = useState<'default' | 'revise' | 'reject'>('default');
  const [directiveText, setDirectiveText] = useState('');
  const [rejectReason, setRejectReason] = useState(REJECT_REASONS[0]);

  useEffect(() => {
    setMode('default');
    setDirectiveText('');
    setRejectReason(REJECT_REASONS[0]);
  }, [item?.id]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const statusToneCls =
    item.status === 'perlu_anda'
      ? 'bg-amber-100 text-amber-900 border-amber-200'
      : item.status === 'selesai'
        ? 'bg-emerald-100 text-emerald-900 border-emerald-200'
        : item.status === 'ditunda_diabaikan'
          ? 'bg-slate-100 text-slate-700 border-slate-300'
          : 'bg-sky-100 text-sky-900 border-sky-200';

  const canActOnItem =
    item.status === 'perlu_anda' ||
    item.status === 'menunggu_giliran' ||
    Boolean(item.decision || item.planStep || item.inboxRow);

  return (
    <div
      data-testid="work-item-detail-modal"
      role="dialog"
      aria-modal="true"
      aria-label={`Rincian pekerjaan: ${item.title}`}
      className="fixed inset-0 z-[100] flex items-end justify-center sm:items-center sm:p-4"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Tutup rincian pekerjaan"
        className="fade-in fixed inset-0 cursor-default bg-[var(--scrim)] backdrop-blur-[2px]"
      />

      <div className="panel relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-line bg-panel shadow-2xl sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-line/70 px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald/35 bg-emerald/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald">
                <Bot size={11} /> {item.agentName}
              </span>
              <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusToneCls}`}>
                {item.statusLabel}
              </span>
              <span className="rounded-full border border-line bg-[var(--wash)] px-2.5 py-0.5 text-[11px] font-medium text-mist">
                {item.originLabel}
              </span>
            </div>
            <h2 className="text-[15.5px] font-bold leading-snug text-bone sm:text-[17px]">
              {item.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line bg-[var(--lift)] text-mist hover:text-bone"
          >
            <X size={15} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 sm:px-5">
          {demoActive && (
            <div className="rounded-xl border border-emerald/30 bg-emerald/10 px-3 py-2 text-xs text-bone">
              <strong>Mode Simulasi Demo:</strong> Keputusan Anda di sini aman diuji tanpa mengubah data proyek sungguhan.
            </div>
          )}

          {/* 3 bagian penjelasan polos */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="panel-flat p-3 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-muted">
                Mengapa ini muncul
              </div>
              <p className="text-xs leading-relaxed text-bone">{item.reasonText}</p>
            </div>
            <div className="panel-flat p-3 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-muted">
                Yang akan dilakukan agen
              </div>
              <p className="text-xs leading-relaxed text-bone">{item.planActionText}</p>
            </div>
          </div>

          {/* Data terkait & perkiraan nilai */}
          <div className="panel-flat flex flex-wrap items-center justify-between gap-3 p-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-muted">
                Bidang &amp; data terkait
              </div>
              <div className="text-xs font-semibold text-bone mt-0.5">{item.affectedText}</div>
            </div>
            <div className="text-right">
              <div className="text-[11px] font-bold uppercase tracking-wider text-muted">
                Perkiraan nilai
              </div>
              <div className="num text-sm font-bold text-bone mt-0.5">
                {item.rupiahImpact > 0
                  ? formatHonestIdr(item.rupiahImpact, { exact: true })
                  : 'Tidak berhubungan langsung dengan nominal'}
              </div>
            </div>
          </div>

          {/* Jika item merupakan gabungan tugas sejenis */}
          {item.groupCount > 1 && item.childItems && item.childItems.length > 0 && (
            <div className="space-y-2 rounded-xl border border-line/80 bg-[var(--wash)] p-3">
              <div className="text-xs font-bold text-bone">
                Daftar rincian ({item.childItems.length} item sejenis)
              </div>
              <ul className="space-y-1.5 max-h-[160px] overflow-y-auto pr-1">
                {item.childItems.map((child) => (
                  <li key={child.id}>
                    <button
                      type="button"
                      onClick={() => onSelectChildItem?.(child)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg border border-line/60 bg-panel px-2.5 py-1.5 text-left text-xs hover:border-emerald/45"
                    >
                      <span className="truncate font-medium text-bone">{child.title}</span>
                      <span className="shrink-0 text-[11px] text-emerald font-semibold">
                        Buka
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Panel Instruksi Tambahan ("Setuju, tetapi...") */}
          {mode === 'revise' && (
            <div className="rounded-xl border border-emerald/40 bg-emerald/10 p-3 space-y-2">
              <label className="block text-xs font-bold text-bone" htmlFor="workitem-directive-input">
                Arahan atau perubahan untuk agen:
              </label>
              <textarea
                id="workitem-directive-input"
                rows={3}
                value={directiveText}
                onChange={(e) => setDirectiveText(e.target.value)}
                placeholder="Contoh: Jalankan untuk proyek utama dulu, sisanya minggu depan..."
                className="w-full rounded-lg border border-line bg-panel p-2 text-xs text-bone outline-none focus:border-emerald"
              />
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMode('default')}
                  className="rounded-lg border border-line px-3 py-1.5 text-xs text-mist hover:text-bone"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={busy || !directiveText.trim()}
                  onClick={() => void onRevise?.(item, directiveText.trim())}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald px-3 py-1.5 text-xs font-semibold text-on-accent hover:bg-emerald-deep disabled:opacity-50"
                >
                  <Check size={12} /> Kirim arahan &amp; lanjutkan
                </button>
              </div>
            </div>
          )}

          {/* Panel Alasan Tolak / Abaikan */}
          {mode === 'reject' && (
            <div className="rounded-xl border border-rose/35 bg-rose/10 p-3 space-y-2">
              <label className="block text-xs font-bold text-rose" htmlFor="workitem-reject-select">
                Pilih alasan agar agen mengingat preferensi Anda:
              </label>
              <select
                id="workitem-reject-select"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className="w-full rounded-lg border border-line bg-panel px-2.5 py-2 text-xs text-bone outline-none"
              >
                {REJECT_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMode('default')}
                  className="rounded-lg border border-line px-3 py-1.5 text-xs text-mist hover:text-bone"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onReject?.(item, rejectReason)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose/40 bg-rose/20 px-3 py-1.5 text-xs font-semibold text-rose hover:bg-rose/30 disabled:opacity-50"
                >
                  <AlertTriangle size={12} /> Konfirmasi abaikan / tolak
                </button>
              </div>
            </div>
          )}

          {/* Detail Teknis Terlipat */}
          <details className="rounded-xl border border-line/70 bg-[var(--wash)] px-3 py-2 text-xs text-mist">
            <summary className="cursor-pointer select-none font-semibold text-bone flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck size={13} className="text-emerald" /> Detail teknis
              </span>
              <span className="text-[11px] font-normal text-muted">Klik untuk membuka</span>
            </summary>
            <div className="mt-2 space-y-1 border-t border-line/50 pt-2 text-[11px] font-mono break-all">
              <div>Sumber: {item.technicalMeta.rawTable} · ID: {item.technicalMeta.rawId}</div>
              <div>Status mentah: {item.technicalMeta.rawStatus}</div>
              <div>Judul asal: {item.technicalMeta.rawTitle}</div>
              {item.technicalMeta.sopOrTool && <div>Aturan / Alat: {item.technicalMeta.sopOrTool}</div>}
              {item.technicalMeta.autonomyLevel && <div>Otonomi: {item.technicalMeta.autonomyLevel}</div>}
              {item.technicalMeta.evidenceRefs.length > 0 && (
                <div>Bukti rujukan: {item.technicalMeta.evidenceRefs.join(', ')}</div>
              )}
            </div>
          </details>
        </div>

        {/* Footer 5 Pilihan Pemilik */}
        <div className="border-t border-line/70 bg-panel px-4 py-3 sm:px-5 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {canActOnItem && onApprove && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onApprove(item)}
                className="inline-flex flex-1 min-w-[140px] items-center justify-center gap-1.5 rounded-xl bg-emerald px-3 py-2 text-xs font-bold text-on-accent hover:bg-emerald-deep disabled:opacity-50"
              >
                <Check size={13} /> Setujui &amp; Jalankan
              </button>
            )}
            {canActOnItem && onRevise && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setMode((m) => (m === 'revise' ? 'default' : 'revise'))}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors',
                  mode === 'revise'
                    ? 'border-emerald bg-emerald/15 text-emerald'
                    : 'border-line bg-[var(--lift)] text-bone hover:border-emerald/45',
                )}
              >
                <Edit3 size={12} /> Setuju, tetapi…
              </button>
            )}
            {onSnooze && item.status !== 'selesai' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onSnooze(item)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-[var(--lift)] px-3 py-2 text-xs font-semibold text-mist hover:text-bone disabled:opacity-50"
              >
                <Clock size={12} /> Tunda dulu
              </button>
            )}
            {canActOnItem && onReject && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setMode((m) => (m === 'reject' ? 'default' : 'reject'))}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors',
                  mode === 'reject'
                    ? 'border-rose bg-rose/15 text-rose'
                    : 'border-line bg-[var(--lift)] text-mist hover:border-rose/40 hover:text-rose',
                )}
              >
                <AlertTriangle size={12} /> Abaikan / Tolak
              </button>
            )}
            {onAskAi && (
              <button
                type="button"
                onClick={() => onAskAi(item)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-[var(--lift)] px-3 py-2 text-xs font-semibold text-emerald hover:border-emerald/45"
              >
                <MessageSquare size={12} /> Tanya AI dulu
              </button>
            )}
            {onOpenModule && (
              <button
                type="button"
                onClick={() => onOpenModule(item.moduleTab)}
                className="ml-auto inline-flex items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-semibold text-mist hover:text-bone"
              >
                <Sparkles size={12} className="text-emerald" /> Buka halaman terkait
                <ExternalLink size={11} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
