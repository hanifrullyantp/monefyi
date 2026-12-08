import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  GitBranch,
  Layers,
  Lock,
  MessageSquare,
  Pause,
  Play,
  Quote,
  RefreshCw,
  ShieldAlert,
  Sliders,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { DOMAIN_LABELS } from '@agent-core/businessAuditor';
import { humanizePlanStatus } from '../../../lib/agent/workItemLabels';
import { OWNER_AGENT_LABELS, type FixClass } from '@agent-core/planOrchestrator';
import { useMemo, useState } from 'react';
import {
  applyStepDirectiveAndComputeDiff,
  type AgentPlanRecord,
  type AgentPlanStepRecord,
  type OrchestratorOverviewData,
} from '../../../services/agentPlanService';

interface OrchestratorPlanPageProps {
  overview: OrchestratorOverviewData;
  selectedPlan: AgentPlanRecord | null;
  demoActive: boolean;
  synthesizing: boolean;
  executing: boolean;
  busyStepId: string | null;
  onSelectPlanId: (planId: string) => void;
  onBackToSummary: () => void;
  onOpenExecutionPage: (planId: string) => void;
  onContinuePlan: (planId: string) => void;
  onStartNewPlan?: () => void;
  onScanNow?: () => void;
  scanning?: boolean;
  onApproveBatch: (planId: string, stepIds?: string[], classFilter?: FixClass) => Promise<void>;
  onRejectStep: (stepId: string, reason?: string) => Promise<void>;
  onReviseStep: (args: {
    step: AgentPlanStepRecord;
    directive?: string;
    newTitle?: string;
    newParams?: Record<string, unknown>;
    rememberRule?: boolean;
    approveAfterRevise?: boolean;
  }) => Promise<void>;
  onCreateRevision: (planId: string, instruction: string) => Promise<void>;
  onExecuteAction: (planId: string, mode: 'execute_batch' | 'pause' | 'resume' | 'cancel') => Promise<void>;
  onSendQuoteToChat: (quote: string, scopeLabel?: string, scopeId?: string) => void;
}

const CLASS_LABELS: Record<FixClass, { label: string; cls: string }> = {
  A_otomatis_reversible: { label: 'Otomatis & Bisa Dibatalkan', cls: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
  B_draf_persetujuan: { label: 'Perlu Izin Anda (Draf)', cls: 'bg-amber-100 text-amber-900 border-amber-300' },
  C_tanya_manusia: { label: 'Butuh Jawaban Anda', cls: 'bg-sky-100 text-sky-900 border-sky-300' },
  D_keterbatasan_sistem: { label: 'Butuh Penanganan Tim Teknis', cls: 'bg-rose-100 text-rose-900 border-rose-300' },
};

export default function OrchestratorPlanPage({
  overview,
  selectedPlan,
  demoActive,
  synthesizing,
  executing,
  busyStepId,
  onSelectPlanId,
  onBackToSummary,
  onOpenExecutionPage,
  onContinuePlan,
  onStartNewPlan,
  onScanNow,
  scanning = false,
  onApproveBatch,
  onRejectStep,
  onReviseStep,
  onCreateRevision,
  onExecuteAction,
  onSendQuoteToChat,
}: OrchestratorPlanPageProps) {
  const plan = selectedPlan ?? overview.activePlan;
  const [classFilter, setClassFilter] = useState<'all' | FixClass>('all');
  const [editingStepId, setEditingStepId] = useState<string | null>(null);
  const [directiveDraft, setDirectiveDraft] = useState('');
  const [titleDraft, setTitleDraft] = useState('');
  const [paramsJsonDraft, setParamsJsonDraft] = useState('');
  const [rememberRule, setRememberRule] = useState(false);
  const [approveAfterRevise, setApproveAfterRevise] = useState(true);
  const [paramError, setParamError] = useState<string | null>(null);
  const [revisionNote, setRevisionNote] = useState('');
  const [confirmExecuteOpen, setConfirmExecuteOpen] = useState(false);

  const planSteps = useMemo(
    () => (plan ? overview.steps.filter((s) => s.planId === plan.id) : []),
    [overview.steps, plan],
  );

  const filteredSteps = useMemo(
    () => (classFilter === 'all' ? planSteps : planSteps.filter((s) => s.fixClass === classFilter)),
    [classFilter, planSteps],
  );

  const classASteps = planSteps.filter(
    (s) => s.fixClass === 'A_otomatis_reversible' && s.status === 'diusulkan',
  );
  const approvedSteps = planSteps.filter((s) => s.status === 'disetujui' || s.status === 'antre');
  const approvedClassACount = approvedSteps.filter((s) => s.fixClass === 'A_otomatis_reversible').length;
  const approvedClassBCount = approvedSteps.filter((s) => s.fixClass === 'B_draf_persetujuan').length;
  const approvedRupiah = approvedSteps.reduce((acc, s) => acc + s.rupiahImpact, 0);

  const activeEditingStep = editingStepId && plan ? planSteps.find((s) => s.id === editingStepId) ?? null : null;
  const liveDiffPreview = useMemo(() => {
    if (!plan || !activeEditingStep) return null;
    try {
      const parsedParams = paramsJsonDraft.trim()
        ? (JSON.parse(paramsJsonDraft) as Record<string, unknown>)
        : activeEditingStep.params;
      return applyStepDirectiveAndComputeDiff(
        {
          title: activeEditingStep.title,
          description: activeEditingStep.description,
          fixClass: activeEditingStep.fixClass,
          rupiahImpact: activeEditingStep.rupiahImpact,
          params: activeEditingStep.params,
          intent: activeEditingStep.intent,
          toolName: activeEditingStep.toolName,
        },
        {
          directive: directiveDraft,
          newTitle: titleDraft,
          newParams: parsedParams,
        },
      );
    } catch {
      return null;
    }
  }, [plan, activeEditingStep, directiveDraft, paramsJsonDraft, titleDraft]);

  if (!plan) {
    const openCount = overview.notice?.findingCount ?? overview.health?.openFindingCount ?? overview.findings.length;
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-4 text-[#0F172A]">
        <Layers className="w-8 h-8 text-emerald-700 mx-auto" />
        <div className="space-y-1.5">
          <h2 className="text-base font-bold">Detail Perbaikan Data Usaha</h2>
          <p className="text-xs text-[#475569] max-w-md mx-auto leading-relaxed">
            {openCount > 0
              ? `Terdeteksi ${openCount} catatan usaha yang perlu dirapikan. Susun rencana perbaikan bertahap agar Anda bisa meninjau dan menyetujuinya dengan aman.`
              : 'Belum ada rencana perbaikan aktif. Anda dapat memindai ulang data usaha atau menyusun rencana perbaikan baru.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {onStartNewPlan && (
            <button
              type="button"
              disabled={synthesizing}
              onClick={onStartNewPlan}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 text-xs font-semibold disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {synthesizing ? 'Menyusun rencana...' : 'Susun Rencana Perbaikan'}
            </button>
          )}
          {onScanNow && (
            <button
              type="button"
              disabled={scanning}
              onClick={onScanNow}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0F172A] px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
              {scanning ? 'Memeriksa...' : 'Pindai Ulang Data'}
            </button>
          )}
          <button
            type="button"
            onClick={onBackToSummary}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[#334155] px-3.5 py-2 text-xs font-semibold"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Kembali ke Ringkasan
          </button>
        </div>
      </section>
    );
  }

  const healthBefore = plan.analysis.healthBeforeBreakdown ?? overview.health;
  const clusters = plan.analysis.clusters ?? [];
  const untouchedItems = plan.analysis.untouchedItems ?? [];
  const domainTargets = plan.analysis.domainTargets ?? [];
  const candidateDetectors = plan.analysis.candidateDetectors ?? [];

  function openStepEditor(step: AgentPlanStepRecord) {
    setEditingStepId(step.id);
    setDirectiveDraft(step.directive || '');
    setTitleDraft(step.title);
    setParamsJsonDraft(JSON.stringify(step.params ?? {}, null, 2));
    setRememberRule(false);
    setApproveAfterRevise(true);
    setParamError(null);
  }

  return (
    <div className="space-y-4 text-[#0F172A]" data-testid="orchestrator-plan-page">
      {/* Header Rencana */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            <button
              type="button"
              onClick={onBackToSummary}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-[#0F172A] shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Ringkasan
            </button>
            <select
              aria-label="Pilih versi rencana"
              value={plan.id}
              onChange={(e) => onSelectPlanId(e.target.value)}
              className="max-w-full min-w-0 w-full sm:w-auto truncate rounded-xl border border-slate-300 bg-[#F8FAF9] px-3 py-1.5 text-xs font-bold text-[#0F172A]"
            >
              {overview.plans.map((p) => (
                <option key={p.id} value={p.id}>
                  v{p.version} · {humanizePlanStatus(p.status)} · {p.title.slice(0, 38)}
                </option>
              ))}
            </select>
            {plan.parentPlanId && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[11px] font-bold text-indigo-900">
                <GitBranch className="w-3 h-3" /> Revisi dari versi sebelumnya
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(plan.status === 'menyusun' || plan.status === 'dijeda') && (
              <button
                type="button"
                disabled={synthesizing}
                onClick={() => onContinuePlan(plan.id)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-700 text-white px-3 py-1.5 text-xs font-bold"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${synthesizing ? 'animate-spin' : ''}`} />
                Lanjutkan penyusunan
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                onSendQuoteToChat(
                  `Bahas rencana "${plan.title}" (v${plan.version}, ${planSteps.length} langkah): ${plan.summary}`,
                  `Rencana v${plan.version}`,
                  plan.id,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold"
            >
              <MessageSquare className="w-3.5 h-3.5 text-emerald-700" /> Bahas di Chat Utama
            </button>
            <button
              type="button"
              onClick={() => onOpenExecutionPage(plan.id)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-900 px-3 py-1.5 text-xs font-bold"
            >
              Halaman Hasil &amp; Undo <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div>
          <h2 className="text-lg font-black text-[#0F172A]">{plan.title}</h2>
          <p className="text-xs sm:text-sm text-[#334155] mt-0.5">{plan.summary}</p>
        </div>

        {/* Target Skor Domain & Analisa Awal */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-1">
          {(healthBefore?.domains ?? []).map((d) => {
            const target = domainTargets.find((t) => t.domain === d.domain);
            return (
              <div key={d.domain} className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-2.5 text-xs">
                <div className="font-bold text-[#0F172A] truncate">{d.label}</div>
                {d.score === null ? (
                  <div className="text-[11px] font-semibold text-amber-800 mt-1">Perlu data</div>
                ) : (
                  <div className="font-mono text-[11px] text-emerald-900 font-bold mt-1">
                    {d.score} → {target?.targetScore ?? d.score}/100
                  </div>
                )}
                <div className="text-[10px] text-[#475569]">{d.findingCount} temuan</div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Peta Akar Masalah */}
      {clusters.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-black">Peta Akar Masalah &amp; Dampak ({clusters.length} klaster)</h3>
            <span className="text-[11px] text-[#475569]">Urut sesuai ketergantungan sistem (Master → Proyek → Keuangan)</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {clusters.map((c) => (
              <div key={`${c.domain}-${c.rootCauseKey}`} className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-3 text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-bold text-[#0F172A]">{c.title}</span>
                  <div className="flex items-center gap-1">
                    <span className="px-2 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px]">
                      {DOMAIN_LABELS[c.domain] ?? c.domain}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold text-[10px]">
                      {c.findingCount} kasus
                    </span>
                  </div>
                </div>
                {c.llmSummary && <p className="text-[#334155] leading-relaxed">{c.llmSummary}</p>}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <span className="font-mono text-[10.5px] text-[#475569]">
                    {c.totalRupiahImpact > 0 ? `Dampak Rp ${c.totalRupiahImpact.toLocaleString('id-ID')}` : 'Non-nominal'} · {OWNER_AGENT_LABELS[c.ownerAgent]}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onSendQuoteToChat(
                        `Klaster "${c.title}" (${c.findingCount} kasus, dampak Rp ${c.totalRupiahImpact.toLocaleString('id-ID')}) — bukti: ${c.sampleEvidenceRefs.slice(0, 2).join(', ')}`,
                        c.title,
                        c.rootCauseKey,
                      )
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 hover:underline"
                  >
                    <Quote className="w-3 h-3" /> Kirim ke chat
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Bagian: Langkah Perbaikan + Batch Controls */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black">Langkah Rencana Orkestrator ({planSteps.length})</h3>
            <p className="text-xs text-[#475569]">
              Setiap langkah menampilkan kelas risiko, verifikasi pascakondisi, serta bukti sumber.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {classASteps.length > 0 && (
              <button
                type="button"
                onClick={() => void onApproveBatch(plan.id, undefined, 'A_otomatis_reversible')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-300 hover:bg-emerald-100 px-3 py-2 text-xs font-bold text-emerald-900"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Setujui semua Kelas A ({classASteps.length})
              </button>
            )}

            {plan.status === 'berjalan' ? (
              <>
                <button
                  type="button"
                  disabled={executing}
                  onClick={() => void onExecuteAction(plan.id, 'pause')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 text-white px-3 py-2 text-xs font-bold"
                >
                  <Pause className="w-3.5 h-3.5" /> Jeda
                </button>
                <button
                  type="button"
                  disabled={executing}
                  onClick={() => void onExecuteAction(plan.id, 'cancel')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-700 text-white px-3 py-2 text-xs font-bold"
                >
                  <Square className="w-3.5 h-3.5" /> Hentikan
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={executing || approvedSteps.length === 0}
                onClick={() => setConfirmExecuteOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-bold text-white shadow-xs disabled:opacity-45"
              >
                <Play className="w-3.5 h-3.5" />
                {executing ? 'Menjalankan...' : `Jalankan perbaikan (${approvedSteps.length} siap)`}
              </button>
            )}
          </div>
        </div>

        {/* Filter Kelas */}
        <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2.5">
          {(['all', 'A_otomatis_reversible', 'B_draf_persetujuan', 'C_tanya_manusia', 'D_keterbatasan_sistem'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setClassFilter(k)}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                classFilter === k ? 'bg-slate-900 text-white' : 'bg-slate-100 text-[#334155]'
              }`}
            >
              {k === 'all' ? `Semua (${planSteps.length})` : `${CLASS_LABELS[k].label.split(' · ')[0]} (${planSteps.filter((s) => s.fixClass === k).length})`}
            </button>
          ))}
        </div>

        {/* Daftar Langkah */}
        <div className="space-y-3">
          {filteredSteps.map((step) => {
            const clsMeta = CLASS_LABELS[step.fixClass];
            const isEditing = editingStepId === step.id;
            const busy = busyStepId === step.id;
            return (
              <div
                key={step.id}
                className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-3.5 space-y-2.5 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-bold px-2 py-0.5 rounded bg-slate-900 text-white">
                        #{step.seq}
                      </span>
                      <span className={`px-2 py-0.5 rounded border font-bold text-[10.5px] ${clsMeta.cls}`}>
                        {clsMeta.label}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-white border border-slate-200 font-semibold">
                        {OWNER_AGENT_LABELS[step.ownerAgent]}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10.5px] uppercase">
                        {step.status}
                      </span>
                      {step.rupiahImpact > 0 && (
                        <span className="px-2 py-0.5 rounded bg-rose-50 border border-rose-200 font-mono font-bold text-rose-900">
                          Rp {step.rupiahImpact.toLocaleString('id-ID')}
                        </span>
                      )}
                    </div>
                    <h4 className="text-sm font-black text-[#0F172A]">{step.title}</h4>
                    <p className="text-[#334155] leading-relaxed">{step.description}</p>
                    {step.verification && (
                      <div className="text-[11px] text-emerald-900 font-semibold">
                        Verifikasi: {step.verification}
                      </div>
                    )}
                    {step.evidenceRefs.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {step.evidenceRefs.map((ref) => (
                          <span key={ref} className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200">
                            {ref}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Aksi per langkah */}
                  {step.fixClass !== 'D_keterbatasan_sistem' && step.status !== 'selesai' && (
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {step.status === 'diusulkan' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void onApproveBatch(plan.id, [step.id])}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 px-2.5 py-1.5 text-[11px] font-bold text-white"
                        >
                          <Check className="w-3 h-3" /> Setujui
                        </button>
                      )}
                      {step.status !== 'ditolak' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void onRejectStep(step.id, 'Ditolak pemilik pada Halaman Rencana')}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white hover:bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-800"
                        >
                          <X className="w-3 h-3" /> Tolak
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => (isEditing ? setEditingStepId(null) : openStepEditor(step))}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-[#0F172A]"
                      >
                        <Sliders className="w-3 h-3" /> {isEditing ? 'Tutup Arahan' : 'Setujui dgn Arahan'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSendQuoteToChat(
                            `Langkah #${step.seq}: ${step.title} (${clsMeta.label}) — ${step.description}`,
                            `Langkah #${step.seq}`,
                            step.id,
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-semibold"
                        title="Kirim kutipan langkah ini ke Chat AI"
                      >
                        <Quote className="w-3 h-3" /> Chat
                      </button>
                    </div>
                  )}
                </div>

                {/* Form Setujui Dengan Arahan + Diff + Ingat Aturan */}
                {isEditing && (
                  <div className="rounded-xl border border-emerald-300 bg-white p-3.5 space-y-2.5">
                    <div className="font-bold text-[#0F172A]">Revisi Arahan &amp; Parameter Langkah #{step.seq}</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#475569] mb-1">Judul Langkah</label>
                        <input
                          type="text"
                          value={titleDraft}
                          onChange={(e) => setTitleDraft(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#475569] mb-1">Arahan Pemilik</label>
                        <input
                          type="text"
                          value={directiveDraft}
                          onChange={(e) => setDirectiveDraft(e.target.value)}
                          placeholder="Contoh: prioritaskan proyek Kemang dulu sebelum termin baru"
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#475569] mb-1">Parameter Aman (JSON)</label>
                      <textarea
                        rows={3}
                        value={paramsJsonDraft}
                        onChange={(e) => {
                          setParamsJsonDraft(e.target.value);
                          setParamError(null);
                        }}
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-[11px]"
                      />
                    </div>
                    {liveDiffPreview && liveDiffPreview.ok && liveDiffPreview.diffs.length > 0 && (
                      <div className="rounded-lg border border-sky-200 bg-sky-50 p-2 space-y-1 text-[11px]">
                        <div className="font-bold text-sky-900">
                          Pratinjau Perubahan (Diff)
                          {liveDiffPreview.nominalChanged && ' · PERHATIAN: Nominal berubah, butuh konfirmasi ulang'}
                        </div>
                        {liveDiffPreview.diffs.map((d) => (
                          <div key={d.field} className="font-mono text-sky-950">
                            {d.field}: {JSON.stringify(d.before)} → {JSON.stringify(d.after)}
                          </div>
                        ))}
                      </div>
                    )}
                    {paramError && <div className="text-rose-700 font-bold">{paramError}</div>}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-4">
                        <label className="inline-flex items-center gap-1.5 text-xs font-semibold">
                          <input
                            type="checkbox"
                            checked={rememberRule}
                            onChange={(e) => setRememberRule(e.target.checked)}
                          />
                          Ingat untuk seterusnya (Memori Koreksi)
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-xs font-semibold">
                          <input
                            type="checkbox"
                            checked={approveAfterRevise}
                            onChange={(e) => setApproveAfterRevise(e.target.checked)}
                          />
                          Langsung setujui (kecuali nominal berubah)
                        </label>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          let parsed: Record<string, unknown> | undefined;
                          try {
                            parsed = paramsJsonDraft.trim() ? JSON.parse(paramsJsonDraft) : undefined;
                          } catch {
                            setParamError('Format JSON parameter tidak valid.');
                            return;
                          }
                          void onReviseStep({
                            step,
                            directive: directiveDraft,
                            newTitle: titleDraft,
                            newParams: parsed,
                            rememberRule,
                            approveAfterRevise,
                          });
                          setEditingStepId(null);
                        }}
                        className="rounded-lg bg-emerald-700 text-white px-3 py-1.5 text-xs font-bold"
                      >
                        Simpan Arahan
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Tidak Disentuh & Calon Detektor + Revisi Versi */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5 text-xs">
          <h3 className="text-sm font-black inline-flex items-center gap-1.5">
            <Lock className="w-4 h-4 text-slate-700" /> Tidak Disentuh &amp; Alasannya
          </h3>
          {untouchedItems.map((u, idx) => (
            <div key={idx} className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-3 space-y-1">
              <div className="font-bold text-[#0F172A]">{u.title}</div>
              <p className="text-[#475569]">{u.reason}</p>
            </div>
          ))}
          {candidateDetectors.length > 0 && (
            <div className="pt-2 border-t border-slate-200 space-y-1.5">
              <div className="font-bold text-amber-900 inline-flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" /> Pengamat Terbuka (Usulan Tinjauan Saja)
              </div>
              {candidateDetectors.map((cd) => (
                <div key={cd.detectorCode} className="rounded-lg border border-amber-200 bg-amber-50/50 p-2">
                  <div className="font-semibold">{cd.title}</div>
                  <div className="text-[#475569]">{cd.rationale}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5 text-xs">
          <h3 className="text-sm font-black inline-flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-emerald-700" /> Buat Revisi Versi Baru (v{plan.version + 1})
          </h3>
          <p className="text-[#475569]">
            Minta revisi rencana secara utuh tanpa menimpa versi v{plan.version}. Riwayat persetujuan versi lama tetap utuh.
          </p>
          <textarea
            rows={3}
            value={revisionNote}
            onChange={(e) => setRevisionNote(e.target.value)}
            placeholder="Contoh: Fokuskan perbaikan hanya pada piutang Kemang & rapikan total turunan dulu..."
            className="w-full rounded-xl border border-slate-300 p-2.5 text-xs"
          />
          <button
            type="button"
            disabled={!revisionNote.trim()}
            onClick={() => {
              void onCreateRevision(plan.id, revisionNote.trim());
              setRevisionNote('');
            }}
            className="rounded-xl bg-slate-900 hover:bg-slate-950 text-white px-3.5 py-2 text-xs font-bold disabled:opacity-45"
          >
            Buat Rencana v{plan.version + 1}
          </button>
        </div>
      </section>

      {/* Dialog Konfirmasi Eksekusi */}
      {confirmExecuteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi Jalankan Perbaikan"
        >
          <div className="max-w-md w-full rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-2xl text-xs">
            <div className="flex items-center gap-2 text-amber-900 font-black text-sm">
              <ShieldAlert className="w-5 h-5" />
              Konfirmasi Jalankan Perbaikan (v{plan.version})
            </div>
            <p className="text-[#334155] leading-relaxed">
              Anda akan mengeksekusi <strong>{approvedSteps.length} langkah yang telah disetujui</strong>:
            </p>
            <ul className="list-disc pl-5 space-y-1 text-[#0F172A]">
              <li>Kelas A (Otomatis Reversible): <strong>{approvedClassACount} langkah</strong></li>
              <li>Kelas B (Draf Disetujui Pemilik): <strong>{approvedClassBCount} langkah</strong></li>
              <li>Total dampak nominal terkait: <strong>Rp {approvedRupiah.toLocaleString('id-ID')}</strong></li>
            </ul>
            {demoActive && (
              <div className="rounded-lg border border-sky-200 bg-sky-50 p-2 text-sky-900 font-semibold">
                Mode Demo: Eksekusi hanya disimulasikan di browser tanpa mengubah database riil.
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmExecuteOpen(false)}
                className="rounded-xl border border-slate-300 px-3 py-2 font-bold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmExecuteOpen(false);
                  void onExecuteAction(plan.id, 'execute_batch');
                }}
                className="rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 font-bold"
              >
                Ya, Jalankan Sekarang
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
