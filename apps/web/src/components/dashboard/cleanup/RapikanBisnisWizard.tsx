import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { BusinessAuditSnapshot } from '@agent-core/businessAuditor';
import {
  analyzeCleanupOpportunities,
  createCleanupEngineState,
  executeCleanupBatch,
  runCleanupDryRun,
  undoCleanupBatch,
  type CleanupDryRunPreview,
  type CleanupEngineState,
} from '../../../lib/dashboard/dataCleanupEngine';
import { formatHonestIdr } from '../../../lib/dashboard/honestNumberFormat';

interface RapikanBisnisWizardProps {
  open: boolean;
  initialSnapshot: BusinessAuditSnapshot;
  actorUserId: string;
  onClose: () => void;
  onCompletedRun?: (info: { scoreBefore: number | null; scoreAfter: number | null; itemCount: number }) => void;
  onUndoneRun?: (info: { scoreRestored: number | null }) => void;
}

type WizardStep = 'overview' | 'dry_run_safe' | 'questions' | 'done';

export function RapikanBisnisWizard({
  open,
  initialSnapshot,
  actorUserId,
  onClose,
  onCompletedRun,
  onUndoneRun,
}: RapikanBisnisWizardProps) {
  const [engineState, setEngineState] = useState<CleanupEngineState>(() =>
    createCleanupEngineState(initialSnapshot),
  );
  const [step, setStep] = useState<WizardStep>('overview');
  const [dryRunPreview, setDryRunPreview] = useState<CleanupDryRunPreview | null>(null);
  const [questionIdx, setQuestionIdx] = useState(0);
  const [answersById, setAnswersById] = useState<Record<string, string>>({});
  const [lastAppliedRunId, setLastAppliedRunId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const fresh = createCleanupEngineState(initialSnapshot);
    setEngineState(fresh);
    setStep('overview');
    setDryRunPreview(null);
    setQuestionIdx(0);
    setLastAppliedRunId(null);

    const analysis = analyzeCleanupOpportunities(fresh.snapshot);
    const prefilled: Record<string, string> = {};
    for (const q of analysis.questions) {
      prefilled[q.id] = q.bestGuessValue;
    }
    setAnswersById(prefilled);
  }, [open, initialSnapshot]);

  const analysis = useMemo(
    () => analyzeCleanupOpportunities(engineState.snapshot),
    [engineState.snapshot],
  );

  if (!open) return null;

  const safeIds = analysis.safeItems.map((s) => s.id);
  const currentQuestion = analysis.questions[questionIdx] ?? null;

  const handleOpenSafeDryRun = () => {
    const preview = runCleanupDryRun(engineState, safeIds, {});
    setDryRunPreview(preview);
    setStep('dry_run_safe');
  };

  const handleConfirmSafeCleanup = () => {
    const { nextState, run } = executeCleanupBatch(
      engineState,
      safeIds,
      {},
      actorUserId,
      'Perapian otomatis kategori aman lewat Pemandu Rapikan Bisnis',
    );
    setEngineState(nextState);
    setLastAppliedRunId(run.id);
    onCompletedRun?.({
      scoreBefore: run.scoreBefore,
      scoreAfter: run.scoreAfter,
      itemCount: run.items.length,
    });
    const remainingAnalysis = analyzeCleanupOpportunities(nextState.snapshot);
    if (remainingAnalysis.questions.length > 0) {
      setQuestionIdx(0);
      setStep('questions');
    } else {
      setStep('done');
    }
  };

  const handleApplyCurrentAnswer = () => {
    if (!currentQuestion) return;
    const chosen = answersById[currentQuestion.id] ?? currentQuestion.bestGuessValue;
    if (chosen && chosen !== 'keep_as_is' && chosen !== 'keep_active_reminder') {
      const { nextState, run } = executeCleanupBatch(
        engineState,
        [],
        { [currentQuestion.id]: chosen },
        actorUserId,
        `Jawaban pemilik untuk: ${currentQuestion.prompt}`,
      );
      setEngineState(nextState);
      setLastAppliedRunId(run.id);
      onCompletedRun?.({
        scoreBefore: run.scoreBefore,
        scoreAfter: run.scoreAfter,
        itemCount: run.items.length,
      });
    }

    if (questionIdx + 1 < analysis.questions.length) {
      setQuestionIdx((i) => i + 1);
    } else {
      setStep('done');
    }
  };

  const handleSkipQuestion = () => {
    if (questionIdx + 1 < analysis.questions.length) {
      setQuestionIdx((i) => i + 1);
    } else {
      setStep('done');
    }
  };

  const handleUndoLatest = () => {
    if (!lastAppliedRunId) return;
    const restored = undoCleanupBatch(engineState, lastAppliedRunId);
    setEngineState(restored);
    setLastAppliedRunId(null);
    onUndoneRun?.({ scoreRestored: restored.lastAuditScore });
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rapikan-bisnis-title"
      data-testid="rapikan-bisnis-wizard"
    >
      <div className="panel w-full max-w-2xl rounded-2xl border border-line bg-panel shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header + skor langsung */}
        <div className="border-b border-line px-5 py-4 flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-[14px] font-semibold text-emerald">
              <Sparkles size={16} />
              <span>Pemandu Rapikan Data Bisnis</span>
            </div>
            <h2 id="rapikan-bisnis-title" className="text-[19px] font-bold text-bone">
              Merapikan catatan lama tanpa menghapus data apa pun
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pemandu rapikan bisnis"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-line bg-[var(--lift)] text-mist hover:text-bone"
          >
            <X size={18} />
          </button>
        </div>

        {/* Bar skor langsung */}
        <div className="border-b border-line/70 bg-[var(--wash)] px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="text-[14px] font-medium text-mist">Skor kerapian saat ini:</span>
            <span
              data-testid="wizard-live-score"
              className="rounded-full border border-emerald/40 bg-emerald/15 px-3 py-0.5 text-[15px] font-bold text-emerald tabular-nums"
            >
              {engineState.lastAuditScore}/100
            </span>
          </div>
          {lastAppliedRunId && (
            <button
              type="button"
              onClick={handleUndoLatest}
              data-testid="wizard-undo-btn"
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky/40 bg-sky/15 px-3 py-1.5 text-[14px] font-semibold text-sky hover:bg-sky/25"
            >
              <RotateCcw size={14} /> Batalkan langkah terakhir
            </button>
          )}
        </div>

        <div className="thin-scrollbar flex-1 overflow-y-auto p-5 space-y-4">
          {step === 'overview' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-emerald/30 bg-emerald/[0.06] p-4 space-y-2">
                <p
                  data-testid="wizard-summary-sentence"
                  className="text-[16px] font-semibold leading-snug text-bone"
                >
                  {analysis.summarySentence}
                </p>
                <p className="text-[14px] leading-relaxed text-mist">
                  Semua perubahan selalu disimpan salinan sebelum-sesudahnya (0 data dihapus) dan bisa Anda batalkan kapan saja.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-line bg-[var(--wash)] p-4 space-y-1">
                  <div className="text-[14px] font-semibold text-emerald">
                    Bisa dirapikan otomatis dengan aman
                  </div>
                  <div className="text-[24px] font-bold text-bone tabular-nums">
                    {analysis.safeCount} hal
                  </div>
                  <p className="text-[13px] text-mist">
                    Contoh: menyelaraskan proyek selesai ke 100% dan merapikan tanggal salah ketik.
                  </p>
                </div>
                <div className="rounded-xl border border-line bg-[var(--wash)] p-4 space-y-1">
                  <div className="text-[14px] font-semibold text-amber">
                    Butuh jawaban singkat Anda
                  </div>
                  <div className="text-[24px] font-bold text-bone tabular-nums">
                    {analysis.questionCount} pertanyaan
                  </div>
                  <p className="text-[13px] text-mist">
                    1 pertanyaan per layar · perkiraan waktu {analysis.estimatedMinutes} menit.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5 pt-2">
                {analysis.safeCount > 0 && (
                  <button
                    type="button"
                    onClick={handleOpenSafeDryRun}
                    data-testid="wizard-preview-safe-btn"
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald px-4 py-2.5 text-[14px] font-semibold text-on-accent hover:bg-[#34d399]"
                  >
                    <Eye size={16} />
                    <span>Rapikan yang aman (Lihat pratinjau dulu)</span>
                  </button>
                )}

                {analysis.questionCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuestionIdx(0);
                      setStep('questions');
                    }}
                    data-testid="wizard-start-questions-btn"
                    className="inline-flex items-center gap-2 rounded-xl border border-line bg-[var(--lift)] px-4 py-2.5 text-[14px] font-semibold text-bone hover:border-emerald/45"
                  >
                    <span>Jawab {analysis.questionCount} pertanyaan singkat</span>
                    <ArrowRight size={16} />
                  </button>
                )}

                {analysis.totalIssues === 0 && (
                  <div className="rounded-xl border border-emerald/35 bg-emerald/10 p-4 text-[14px] text-bone flex items-center gap-2 w-full">
                    <CheckCircle2 size={18} className="text-emerald shrink-0" />
                    <span>Data usaha Anda sudah rapi! Tidak ada hal mendesak untuk diperbaiki.</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {step === 'dry_run_safe' && dryRunPreview && (
            <div className="space-y-4">
              <div className="rounded-xl border border-sky/35 bg-sky/10 p-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-sky">
                    <ShieldCheck size={16} /> Pratinjau Simulasi (Belum ada data yang berubah)
                  </span>
                  <span className="rounded-full border border-emerald/40 bg-emerald/15 px-2.5 py-0.5 text-[12px] font-semibold text-emerald">
                    0 data dihapus
                  </span>
                </div>
                <p className="text-[14px] text-bone">
                  Skor kerapian diperkirakan naik dari{' '}
                  <strong>{dryRunPreview.scoreBefore}/100</strong> menjadi{' '}
                  <strong>{dryRunPreview.scoreAfter}/100</strong>.
                </p>
              </div>

              <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
                {dryRunPreview.changes.map((c) => (
                  <div
                    key={c.itemId}
                    className="rounded-xl border border-line bg-[var(--wash)] p-3.5 space-y-1"
                  >
                    <div className="text-[14px] font-semibold text-bone">{c.title}</div>
                    <div className="text-[13px] text-mist">
                      Sebelum: <span className="text-rose">{c.beforeSummary}</span> → Sesudah:{' '}
                      <span className="text-emerald font-semibold">{c.afterSummary}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setStep('overview')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-[var(--lift)] px-4 py-2 text-[14px] font-medium text-mist hover:text-bone"
                >
                  <ArrowLeft size={15} /> Kembali
                </button>
                <button
                  type="button"
                  onClick={handleConfirmSafeCleanup}
                  data-testid="wizard-confirm-safe-btn"
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald px-4 py-2.5 text-[14px] font-semibold text-on-accent hover:bg-[#34d399]"
                >
                  <CheckCircle2 size={16} />
                  <span>Jalankan Perapian Aman ({dryRunPreview.changes.length} item)</span>
                </button>
              </div>
            </div>
          )}

          {step === 'questions' && currentQuestion && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[14px] text-mist">
                <span className="font-semibold text-bone">
                  Pertanyaan {questionIdx + 1} dari {analysis.questions.length} · sekitar{' '}
                  {Math.max(1, Math.ceil((analysis.questions.length - questionIdx) * 0.5))} menit lagi
                </span>
                {currentQuestion.amountRp > 0 && (
                  <span className="rounded-full border border-amber/35 bg-amber/10 px-2.5 py-0.5 text-[13px] font-semibold text-amber tabular-nums">
                    Nilai terkait: {formatHonestIdr(currentQuestion.amountRp, { exact: true })}
                  </span>
                )}
              </div>

              <div className="rounded-2xl border border-line bg-[var(--wash)] p-4 space-y-2">
                <h3 className="text-[17px] font-bold leading-snug text-bone">
                  {currentQuestion.prompt}
                </h3>
                <p className="text-[14px] text-mist">{currentQuestion.contextDetail}</p>
              </div>

              <div className="space-y-2.5">
                {currentQuestion.options.map((opt) => {
                  const isSelected =
                    (answersById[currentQuestion.id] ?? currentQuestion.bestGuessValue) ===
                    opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        setAnswersById((prev) => ({ ...prev, [currentQuestion.id]: opt.value }))
                      }
                      className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                        isSelected
                          ? 'border-emerald bg-emerald/15'
                          : 'border-line bg-[var(--field)] hover:border-mist/50'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[15px] font-semibold text-bone">{opt.label}</span>
                        {opt.isBestGuess && (
                          <span className="rounded-full border border-emerald/40 bg-emerald/15 px-2.5 py-0.5 text-[12px] font-semibold text-emerald">
                            Saran terbaik
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[13.5px] text-mist">{opt.description}</p>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleSkipQuestion}
                  className="rounded-xl border border-line bg-[var(--lift)] px-4 py-2.5 text-[14px] font-medium text-mist hover:text-bone"
                >
                  Nanti saja (Lewati)
                </button>
                <button
                  type="button"
                  onClick={handleApplyCurrentAnswer}
                  data-testid="wizard-confirm-answer-btn"
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald px-4 py-2.5 text-[14px] font-semibold text-on-accent hover:bg-[#34d399]"
                >
                  <span>Simpan Jawaban &amp; Lanjut</span>
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>
          )}

          {step === 'done' && (
            <div className="rounded-2xl border border-emerald/35 bg-emerald/[0.08] p-6 text-center space-y-3">
              <CheckCircle2 size={36} className="mx-auto text-emerald" />
              <h3 className="text-[19px] font-bold text-bone">
                Selesai! Data bisnis Anda lebih rapi sekarang.
              </h3>
              <p className="text-[14px] text-mist">
                Skor kerapian sekarang <strong>{engineState.lastAuditScore}/100</strong>. Semua perubahan aman tanpa ada data terhapus, dan Anda bisa membatalkannya lewat tombol di atas.
              </p>
              <div className="pt-2 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl bg-emerald px-5 py-2.5 text-[14px] font-semibold text-on-accent hover:bg-[#34d399]"
                >
                  Kembali ke Beranda
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
