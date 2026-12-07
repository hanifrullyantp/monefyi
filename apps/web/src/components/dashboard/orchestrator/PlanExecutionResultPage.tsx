import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  History,
  RotateCcw,
  ShieldAlert,
  Wrench,
  XCircle,
} from 'lucide-react';
import { OWNER_AGENT_LABELS } from '@agent-core/planOrchestrator';
import { useState } from 'react';
import type {
  AgentPlanRecord,
  AgentPlanStepRecord,
  OrchestratorOverviewData,
  SystemLimitationRecord,
} from '../../../services/agentPlanService';

interface PlanExecutionResultPageProps {
  overview: OrchestratorOverviewData;
  selectedPlan: AgentPlanRecord | null;
  busyStepId: string | null;
  onSelectPlanId: (planId: string) => void;
  onOpenPlanPage: (planId: string) => void;
  onBackToSummary: () => void;
  onUndoStep: (stepId: string) => Promise<void>;
  onReviewLimitation: (
    lim: SystemLimitationRecord,
    status: 'ditinjau' | 'diterima' | 'ditolak' | 'selesai',
    note?: string,
  ) => Promise<void>;
}

export default function PlanExecutionResultPage({
  overview,
  selectedPlan,
  busyStepId,
  onSelectPlanId,
  onOpenPlanPage,
  onBackToSummary,
  onUndoStep,
  onReviewLimitation,
}: PlanExecutionResultPageProps) {
  const plan = selectedPlan ?? overview.activePlan;
  const [notesByLimId, setNotesByLimId] = useState<Record<string, string>>({});

  const planSteps: AgentPlanStepRecord[] = plan
    ? overview.steps.filter((s) => s.planId === plan.id)
    : [];
  const planEvents = plan ? overview.events.filter((e) => e.planId === plan.id) : [];

  const doneSteps = planSteps.filter((s) => s.status === 'selesai' || s.status === 'diurungkan');
  const failedSteps = planSteps.filter((s) => s.status === 'gagal' || s.status === 'dilewati');
  const waitingSteps = planSteps.filter(
    (s) => (s.status === 'diusulkan' || s.status === 'disetujui' || s.status === 'antre') && s.fixClass !== 'D_keterbatasan_sistem',
  );
  const untouchedSteps = planSteps.filter(
    (s) => s.fixClass === 'D_keterbatasan_sistem' || s.status === 'ditolak',
  );

  return (
    <div className="space-y-4 text-[#0F172A]" data-testid="plan-execution-result-page">
      {/* Header + Skor Perubahan */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onBackToSummary}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Ringkasan
            </button>
            {plan && (
              <button
                type="button"
                onClick={() => onOpenPlanPage(plan.id)}
                className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-900 px-3 py-1.5 text-xs font-bold"
              >
                Kembali ke Rencana v{plan.version}
              </button>
            )}
          </div>
          {plan && (
            <div className="flex items-center gap-2 font-mono text-xs font-bold">
              <span className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200">
                Skor Awal: {plan.healthBefore ?? '-'}
              </span>
              <span>→</span>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-100 border border-emerald-300 text-emerald-900">
                Sesudah: {plan.healthAfter ?? plan.healthBefore ?? '-'} / 100
              </span>
            </div>
          )}
        </div>

        <h2 className="text-lg font-black">{plan ? `Hasil Perbaikan: ${plan.title}` : 'Halaman Hasil Perbaikan'}</h2>
        {plan && <p className="text-xs sm:text-sm text-[#334155]">{plan.summary}</p>}
      </section>

      {/* Ringkasan 4 Kolom */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
          <div className="font-bold text-emerald-900 inline-flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" /> Berhasil / Selesai
          </div>
          <div className="text-xl font-black mt-1">{doneSteps.length}</div>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3">
          <div className="font-bold text-rose-900 inline-flex items-center gap-1">
            <XCircle className="w-3.5 h-3.5" /> Gagal / Dilewati
          </div>
          <div className="text-xl font-black mt-1">{failedSteps.length}</div>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
          <div className="font-bold text-amber-900 inline-flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" /> Menunggu Anda
          </div>
          <div className="text-xl font-black mt-1">{waitingSteps.length}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="font-bold text-slate-800 inline-flex items-center gap-1">
            <ShieldAlert className="w-3.5 h-3.5" /> Tidak Disentuh
          </div>
          <div className="text-xl font-black mt-1">{untouchedSteps.length}</div>
        </div>
      </div>

      {/* Berhasil Dikerjakan + Undo 1-Klik */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3 text-xs">
        <h3 className="text-sm font-black">Langkah Selesai &amp; Bukti Sebelum-Sesudah (Undo 1-Klik)</h3>
        {doneSteps.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-4 text-[#475569]">
            Belum ada langkah yang dieksekusi pada rencana ini.
          </div>
        ) : (
          <div className="space-y-2.5">
            {doneSteps.map((s) => (
              <div key={s.id} className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono font-bold">#{s.seq}</span>
                    <span className="font-bold text-[#0F172A]">{s.title}</span>
                    <span className="px-2 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10.5px]">
                      {s.status}
                    </span>
                  </div>
                  <div className="text-[#334155]">
                    {typeof s.result?.message === 'string' ? s.result.message : s.verification || s.rollbackNote}
                  </div>
                  {s.evidenceRefs.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {s.evidenceRefs.map((r) => (
                        <span key={r} className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white border border-emerald-200">
                          {r}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                {s.status === 'selesai' && s.fixClass === 'A_otomatis_reversible' && (
                  <button
                    type="button"
                    disabled={busyStepId === s.id}
                    onClick={() => void onUndoStep(s.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-sky-700 hover:bg-sky-800 px-3 py-1.5 text-[11px] font-bold text-white shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" /> Urungkan
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {failedSteps.length > 0 && (
          <div className="pt-2 border-t border-slate-200 space-y-2">
            <h4 className="font-bold text-rose-900">Langkah Gagal / Dilewati &amp; Alasannya</h4>
            {failedSteps.map((s) => (
              <div key={s.id} className="rounded-xl border border-rose-200 bg-rose-50/60 p-3 space-y-1">
                <div className="font-bold">#{s.seq} {s.title} ({s.status})</div>
                <div className="text-rose-900">
                  Alasan: {typeof s.result?.errorMessage === 'string' ? s.result.errorMessage : s.directive || 'Tertahan validasi/ketergantungan.'}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Antrean Keluhan Sistem (D7) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black inline-flex items-center gap-1.5">
              <Wrench className="w-4 h-4 text-amber-700" /> Antrean Keluhan Sistem (Kelas D)
            </h3>
            <p className="text-[#475569]">
              Temuan yang tidak punya tool eksekusi aman dikumpulkan di sini beserta usulan fitur agar developer/pemilik dapat meninjau.
            </p>
          </div>
          <span className="font-mono font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900">
            {overview.limitations.length} laporan
          </span>
        </div>

        {overview.limitations.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-4 text-[#475569]">
            Belum ada Keluhan Sistem tercatat.
          </div>
        ) : (
          <div className="space-y-2.5">
            {overview.limitations.map((lim) => (
              <div key={lim.id} className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-[#0F172A] inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                    {lim.feature}
                    <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px]">
                      {OWNER_AGENT_LABELS[lim.ownerAgent]}
                    </span>
                  </div>
                  <span className="font-mono text-[10.5px] px-2 py-0.5 rounded bg-white border border-amber-300 uppercase font-bold">
                    {lim.status} · {lim.jumlahTerdampak} kasus
                  </span>
                </div>
                <p className="text-[#334155]"><strong>Hambatan:</strong> {lim.hambatan}</p>
                <p className="text-[#475569]"><strong>Usulan Fitur:</strong> {lim.usulan}</p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={notesByLimId[lim.id] ?? lim.reviewerNote ?? ''}
                    onChange={(e) => setNotesByLimId((prev) => ({ ...prev, [lim.id]: e.target.value }))}
                    placeholder="Catatan peninjau..."
                    className="flex-1 min-w-[180px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                  />
                  {(['ditinjau', 'diterima', 'ditolak', 'selesai'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => void onReviewLimitation(lim, st, notesByLimId[lim.id])}
                      className={`px-2.5 py-1 rounded-lg border font-bold text-[11px] ${
                        lim.status === st ? 'bg-slate-900 text-white border-slate-900' : 'bg-white border-slate-300'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Log Event & Riwayat Rencana */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5">
          <h3 className="text-sm font-black">Log Progres Rencana ({planEvents.length})</h3>
          {planEvents.length === 0 ? (
            <p className="text-[#475569]">Belum ada event.</p>
          ) : (
            <ul className="space-y-1.5 max-h-[240px] overflow-y-auto pr-1">
              {planEvents.map((ev) => (
                <li key={ev.id} className="rounded-lg border border-slate-200 bg-[#F8FAF9] px-2.5 py-2">
                  <div className="font-mono text-[10px] text-[#475569] uppercase">
                    {ev.stage} · {ev.level}
                  </div>
                  <div className="text-[#0F172A] mt-0.5">{ev.message}</div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5">
          <h3 className="text-sm font-black inline-flex items-center gap-1.5">
            <History className="w-4 h-4 text-emerald-700" /> Riwayat Rencana ({overview.plans.length})
          </h3>
          <div className="space-y-1.5 max-h-[240px] overflow-y-auto pr-1">
            {overview.plans.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectPlanId(p.id)}
                className={`w-full text-left rounded-xl border p-2.5 flex items-center justify-between gap-2 ${
                  plan?.id === p.id ? 'border-emerald-500 bg-emerald-50/70' : 'border-slate-200 bg-[#F8FAF9]'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-bold truncate">v{p.version} · {p.title}</div>
                  <div className="font-mono text-[10.5px] text-[#475569]">
                    {p.status} · Skor {p.healthBefore ?? '-'} → {p.healthAfter ?? '-'}
                  </div>
                </div>
                <span className="font-mono text-[10.5px] px-2 py-0.5 rounded bg-white border border-slate-200 shrink-0">
                  Pilih
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
