import {
  ArrowRight,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { DOMAIN_LABELS, type OperationalDomain } from '@agent-core/businessAuditor';
import type { RootCauseCluster } from '@agent-core/planOrchestrator';
import { formatHonestIdr } from '../../../lib/dashboard/honestNumberFormat';
import type {
  AgentPlanStepRecord,
  ClusterChoiceEntry,
  ClusterDecisionOption,
} from '../../../services/agentPlanService';

export type GuidedWizardMode = 'bimbing' | 'aman_sekali_klik';

interface GuidedCleanupWizardModalProps {
  open: boolean;
  mode: GuidedWizardMode;
  planId: string;
  clusters: readonly RootCauseCluster[];
  steps: readonly AgentPlanStepRecord[];
  clusterChoices: Record<string, ClusterChoiceEntry>;
  executing: boolean;
  onClose: () => void;
  onSaveClusterChoice: (
    planId: string,
    rootCauseKey: string,
    option: ClusterDecisionOption,
    ignoreReason?: string,
  ) => Promise<boolean>;
  onRunSafeClassABatch: (planId: string) => Promise<void>;
  onOpenExecutionPage: (planId: string) => void;
}

export default function GuidedCleanupWizardModal({
  open,
  mode,
  planId,
  clusters,
  steps,
  clusterChoices,
  executing,
  onClose,
  onSaveClusterChoice,
  onRunSafeClassABatch,
  onOpenExecutionPage,
}: GuidedCleanupWizardModalProps) {
  const priorityClusters = useMemo(() => clusters.slice(0, 6), [clusters]);
  const [stepIdx, setStepIdx] = useState(0);
  const [selectedOpt, setSelectedOpt] = useState<ClusterDecisionOption>('B');
  const [ignoreReason, setIgnoreReason] = useState('');
  const [saving, setSaving] = useState(false);

  const safeSteps = useMemo(
    () =>
      steps.filter(
        (s) =>
          s.fixClass === 'A_otomatis_reversible' &&
          (s.status === 'diusulkan' || s.status === 'disetujui'),
      ),
    [steps],
  );

  if (!open) return null;

  if (mode === 'aman_sekali_klik') {
    const safeModal = (
      <div
        className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/60 p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Bereskan yang aman sekali klik"
        data-testid="guided-wizard-safe-modal"
      >
        <div className="max-w-lg w-full rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-2xl text-[#0F172A] text-xs">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 text-emerald-900 px-2.5 py-0.5 text-[11px] font-bold">
                <ShieldCheck className="w-3.5 h-3.5" />
                Kategori Aman · Bisa Dibatalkan
              </div>
              <h3 className="text-base font-black">Bereskan Langkah Aman Sekarang?</h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pratinjau aman"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {safeSteps.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-4 text-[#475569]">
              Semua langkah otomatis yang aman sudah dijalankan atau tidak ada lagi langkah kategori aman yang tersisa.
            </div>
          ) : (
            <>
              <p className="text-[#334155] leading-relaxed">
                Ada <strong>{safeSteps.length} langkah aman</strong> yang akan dijalankan oleh AI (seperti menghitung ulang total biaya dan membuat tugas tindak lanjut internal):
              </p>
              <div className="max-h-56 overflow-y-auto space-y-1.5">
                {safeSteps.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-xl border border-slate-200 bg-[#F8FAF9] px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <span className="font-bold text-[#0F172A]">{s.title}</span>
                    {s.rupiahImpact > 0 && (
                      <span className="font-mono text-[11px] text-[#475569] shrink-0">
                        {formatHonestIdr(s.rupiahImpact)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-950 font-medium">
                ✓ <strong>Jaminan aman:</strong> Tidak ada data dihapus, tidak ada pesan WhatsApp/Email dikirim ke klien, dan semua hasil bisa dibatalkan (Undo) dari Halaman Hasil.
              </div>
            </>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-slate-300 px-4 py-2 font-bold"
            >
              Batal
            </button>
            {safeSteps.length > 0 && (
              <button
                type="button"
                disabled={executing}
                onClick={async () => {
                  await onRunSafeClassABatch(planId);
                  onClose();
                  onOpenExecutionPage(planId);
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 font-bold text-white disabled:opacity-45"
              >
                <Sparkles className="w-4 h-4" />
                {executing ? 'Menjalankan...' : `Ya, Bereskan ${safeSteps.length} Langkah Aman`}
              </button>
            )}
          </div>
        </div>
      </div>
    );
    return typeof document !== 'undefined' ? createPortal(safeModal, document.body) : safeModal;
  }

  const currentCluster = priorityClusters[stepIdx] ?? null;
  const totalWizardSteps = priorityClusters.length;
  const isFinished = stepIdx >= totalWizardSteps || !currentCluster;

  const stepModal = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/60 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Pemandu Bimbing Saya"
      data-testid="guided-wizard-step-modal"
    >
      <div className="max-w-xl w-full rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-2xl text-[#0F172A] text-xs">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold text-emerald-800">
              Pemandu Langkah Demi Langkah
            </div>
            <h3 className="text-base font-black">
              {isFinished
                ? 'Pilihan Rencana Anda Siap'
                : `Langkah ${stepIdx + 1} dari ${totalWizardSteps}`}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pemandu"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Progress Bar */}
        <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full bg-emerald-600 transition-all"
            style={{
              width: `${totalWizardSteps > 0 ? Math.min(100, Math.round(((isFinished ? totalWizardSteps : stepIdx + 1) / totalWizardSteps) * 100)) : 100}%`,
            }}
          />
        </div>

        {isFinished ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex items-start gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-black text-sm text-emerald-950">
                  Selesai meninjau kelompok prioritas
                </div>
                <p className="text-[#334155]">
                  Semua pilihan Anda sudah tersimpan. Anda dapat langsung menjalankan langkah aman yang sudah disetujui atau meninjau daftar langkah di halaman rencana.
                </p>
              </div>
            </div>
            {safeSteps.length > 0 && (
              <p className="text-[11px] font-semibold text-emerald-900">
                Jaminan aman: Tidak mengirim WhatsApp/email ke klien dan semua perubahan bisa dibatalkan.
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-xl border border-slate-300 px-4 py-2 font-bold"
              >
                Kembali ke Rencana
              </button>
              {safeSteps.length > 0 && (
                <button
                  type="button"
                  disabled={executing}
                  onClick={async () => {
                    await onRunSafeClassABatch(planId);
                    onClose();
                    onOpenExecutionPage(planId);
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 font-bold text-white"
                >
                  Jalankan Langkah Aman ({safeSteps.length})
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-3.5 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="rounded border border-slate-300 bg-white px-2 py-0.5 font-bold">
                  {DOMAIN_LABELS[currentCluster.domain as OperationalDomain] ?? currentCluster.domain}
                </span>
                <span className="rounded bg-amber-100 text-amber-950 px-2 py-0.5 font-bold">
                  {currentCluster.findingCount} catatan
                </span>
                {currentCluster.totalRupiahImpact > 0 && (
                  <span className="font-mono font-bold text-[#0F172A]">
                    {formatHonestIdr(currentCluster.totalRupiahImpact)}
                  </span>
                )}
              </div>
              <div className="text-sm font-black text-[#0F172A]">{currentCluster.title}</div>
              {clusterChoices[currentCluster.rootCauseKey] && (
                <div className="text-[11px] font-semibold text-emerald-800">
                  Pilihan sebelumnya: Opsi {clusterChoices[currentCluster.rootCauseKey].option}
                </div>
              )}
            </div>

            <div className="space-y-2">
              {([
                { id: 'A' as const, label: 'A. Biarkan AI rapikan otomatis yang aman & bisa dibatalkan' },
                { id: 'B' as const, label: 'B. Siapkan draf dan minta izin saya dulu' },
                { id: 'C' as const, label: 'C. Saya periksa / lengkapi datanya sendiri' },
                { id: 'D' as const, label: 'D. Abaikan kelompok ini (bukan masalah nyata)' },
              ]).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSelectedOpt(opt.id)}
                  className={`w-full min-h-[44px] rounded-xl border px-3.5 py-2.5 text-left font-bold flex items-center justify-between gap-2 ${
                    selectedOpt === opt.id
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                      : 'border-slate-200 bg-white text-[#0F172A]'
                  }`}
                >
                  <span>{opt.label}</span>
                  {selectedOpt === opt.id && <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />}
                </button>
              ))}
            </div>

            {selectedOpt === 'D' && (
              <input
                type="text"
                value={ignoreReason}
                onChange={(e) => setIgnoreReason(e.target.value)}
                placeholder="Alasan singkat (wajib untuk opsi D)..."
                className="w-full min-h-[44px] rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs"
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setIgnoreReason('');
                  setStepIdx((i) => i + 1);
                }}
                className="min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 font-bold text-[#475569]"
              >
                Lewati dulu
              </button>
              <button
                type="button"
                disabled={saving || (selectedOpt === 'D' && !ignoreReason.trim())}
                onClick={async () => {
                  setSaving(true);
                  try {
                    const ok = await onSaveClusterChoice(
                      planId,
                      currentCluster.rootCauseKey,
                      selectedOpt,
                      selectedOpt === 'D' ? ignoreReason.trim() : undefined,
                    );
                    if (ok) {
                      setIgnoreReason('');
                      setStepIdx((i) => i + 1);
                    }
                  } finally {
                    setSaving(false);
                  }
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 font-bold text-white disabled:opacity-45"
              >
                {saving ? 'Menyimpan...' : 'Simpan & Lanjut'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(stepModal, document.body) : stepModal;
}
