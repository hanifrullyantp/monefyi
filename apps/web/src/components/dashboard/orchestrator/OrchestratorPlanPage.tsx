import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  GitBranch,
  HelpCircle,
  Info,
  Layers,
  Lock,
  MessageSquare,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import {
  BUSINESS_HEALTH_FORMULA,
  DOMAIN_LABELS,
  IMPACT_KIND_META,
  summarizeImpactByKind,
  type ImpactKind,
  type OperationalDomain,
} from '@agent-core/businessAuditor';
import {
  OWNER_AGENT_LABELS,
  PLAN_STAGES,
  type FixClass,
  type RootCauseCluster,
} from '@agent-core/planOrchestrator';
import { useMemo, useState } from 'react';
import { formatHonestIdr } from '../../../lib/dashboard/honestNumberFormat';
import {
  applyStepDirectiveAndComputeDiff,
  type AgentFindingRecord,
  type AgentPlanRecord,
  type AgentPlanStepRecord,
  type ClusterDecisionOption,
  type OrchestratorOverviewData,
} from '../../../services/agentPlanService';
import ClusterDetailDrawer from './ClusterDetailDrawer';
import FindingsBreakdownTable from './FindingsBreakdownTable';
import GuidedCleanupWizardModal, { type GuidedWizardMode } from './GuidedCleanupWizardModal';
import IndividualFindingsModal from './IndividualFindingsModal';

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
  onSaveClusterChoice?: (
    planId: string,
    rootCauseKey: string,
    option: ClusterDecisionOption,
    ignoreReason?: string,
    directive?: string,
  ) => Promise<boolean>;
  onSaveAuditPolicy?: (
    policyKey: string,
    policyValue: Record<string, unknown>,
    answerLabel?: string,
  ) => Promise<boolean>;
  onRunSafeClassABatch?: (planId: string) => Promise<void>;
  onNavigateRoute?: (route: string) => void;
}

const CLASS_LABELS: Record<FixClass, { label: string; cls: string }> = {
  A_otomatis_reversible: {
    label: 'Otomatis & Bisa Dibatalkan',
    cls: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  B_draf_persetujuan: {
    label: 'Perlu Izin Anda (Draf)',
    cls: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  C_tanya_manusia: {
    label: 'Butuh Jawaban Anda',
    cls: 'bg-sky-100 text-sky-900 border-sky-300',
  },
  D_keterbatasan_sistem: {
    label: 'Butuh Penanganan Tim Teknis',
    cls: 'bg-rose-100 text-rose-900 border-rose-300',
  },
};

const PLAN_STATUS_LABELS: Record<string, string> = {
  menyusun: 'Sedang disusun',
  tertunda: 'Tertunda (lanjutkan)',
  siap: 'Siap dijalankan',
  menunggu_persetujuan: 'Menunggu izin Anda',
  disetujui: 'Sudah disetujui',
  berjalan: 'Sedang berjalan',
  dijeda: 'Dijeda',
  selesai: 'Selesai',
  sebagian: 'Selesai sebagian',
  dibatalkan: 'Dibatalkan',
  gagal: 'Perlu dicoba lagi',
};

const PLAN_STAGE_LABELS: Record<string, string> = {
  triase: 'Memilah Masalah',
  akar_masalah: 'Mengelompokkan Masalah',
  langkah_agen: 'Menyiapkan Langkah Perbaikan',
  validasi: 'Memeriksa Keamanan Langkah',
  finalisasi: 'Menyelesaikan Rencana',
};

const DIFF_FIELD_LABELS: Record<string, string> = {
  title: 'Judul',
  directive: 'Arahan',
  params: 'Detail pengaturan',
};

const LAYMAN_GLOSSARY = [
  { term: 'Piutang', meaning: 'Uang dari pelanggan/klien yang belum dibayar ke usaha Anda.' },
  { term: 'Nota / Bukti', meaning: 'Foto struk belanja atau kuitansi agar biaya yang keluar bisa dicek ulang.' },
  { term: 'RAP', meaning: 'Rencana anggaran biaya proyek yang disepakati di awal.' },
  { term: 'Jurnal', meaning: 'Catatan pembukuan masuk & keluar kas agar saldo selalu seimbang.' },
  { term: 'Bisa Dibatalkan (Undo)', meaning: 'Jika hasil perbaikan tidak sesuai, satu klik bisa mengembalikan data ke kondisi semula.' },
];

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
  onSaveClusterChoice,
  onSaveAuditPolicy,
  onRunSafeClassABatch,
  onNavigateRoute,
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

  // State baru Fase E: modal temuan, laci klaster, pemandu langkah, cara hitung & glosarium
  const [showFormulaInfo, setShowFormulaInfo] = useState(false);
  const [showGlossary, setShowGlossary] = useState(false);
  const [findingsModalFilter, setFindingsModalFilter] = useState<{
    open: boolean;
    domain?: string;
    detector?: string;
  }>({ open: false });
  const [drawerCluster, setDrawerCluster] = useState<RootCauseCluster | null>(null);
  const [wizardState, setWizardState] = useState<{ open: boolean; mode: GuidedWizardMode }>({
    open: false,
    mode: 'bimbing',
  });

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
  const safeReadySteps = planSteps.filter(
    (s) =>
      s.fixClass === 'A_otomatis_reversible' &&
      (s.status === 'diusulkan' || s.status === 'disetujui'),
  );
  const approvedSteps = planSteps.filter((s) => s.status === 'disetujui' || s.status === 'antre');
  const approvedClassACount = approvedSteps.filter((s) => s.fixClass === 'A_otomatis_reversible').length;
  const approvedClassBCount = approvedSteps.filter((s) => s.fixClass === 'B_draf_persetujuan').length;
  const approvedRupiah = approvedSteps.reduce((acc, s) => acc + s.rupiahImpact, 0);

  const impactByKind = useMemo(() => {
    const drafts = overview.findings
      .filter((f) => f.domain !== 'kandidat_detektor')
      .map((f) => ({
        domain: f.domain as OperationalDomain,
        detector: f.detector,
        severity: f.severity,
        title: f.title,
        description: f.description,
        rupiahImpact: f.rupiahImpact,
        impactKind: f.impactKind,
        entityType: f.entityType,
        entityId: f.entityId,
        evidenceRefs: f.evidenceRefs,
        dedupeKey: f.dedupeKey,
        rootCauseKey: f.rootCauseKey || `${f.domain}:${f.detector}`,
        ageDays: f.ageDays,
        metadata: f.metadata,
      }));
    return summarizeImpactByKind(drafts);
  }, [overview.findings]);

  const activeEditingStep =
    editingStepId && plan ? planSteps.find((s) => s.id === editingStepId) ?? null : null;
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

  const handleNavigate = (route: string) => {
    if (onNavigateRoute) {
      onNavigateRoute(route);
      return;
    }
    if (typeof window !== 'undefined') {
      window.location.assign(route);
    }
  };

  if (!plan) {
    const openCount =
      overview.notice?.findingCount ?? overview.health?.openFindingCount ?? overview.findings.length;
    return (
      <section
        className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 text-center space-y-4 text-[#0F172A]"
        data-testid="orchestrator-plan-empty"
      >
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
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 text-xs font-semibold disabled:opacity-50"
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
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0F172A] px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
              {scanning ? 'Memeriksa...' : 'Pindai Ulang Data'}
            </button>
          )}
          <button
            type="button"
            onClick={onBackToSummary}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[#334155] px-3.5 py-2 text-xs font-semibold"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Kembali ke Ringkasan
          </button>
        </div>
        {overview.findings.length > 0 && (
          <div className="pt-4 text-left">
            <FindingsBreakdownTable
              findings={overview.findings}
              clusters={[]}
              onOpenFindingsModal={(filter) =>
                setFindingsModalFilter({ open: true, ...filter })
              }
            />
          </div>
        )}
        <IndividualFindingsModal
          open={findingsModalFilter.open}
          findings={overview.findings}
          initialDomain={findingsModalFilter.domain}
          initialDetector={findingsModalFilter.detector}
          onClose={() => setFindingsModalFilter({ open: false })}
          onNavigateRoute={handleNavigate}
        />
      </section>
    );
  }

  const healthBefore = plan.analysis.healthBeforeBreakdown ?? overview.health;
  const clusters = plan.analysis.clusters ?? [];
  const untouchedItems = plan.analysis.untouchedItems ?? [];
  const domainTargets = plan.analysis.domainTargets ?? [];
  const candidateDetectors = plan.analysis.candidateDetectors ?? [];
  const operationalFindingsCount = overview.findings.filter(
    (f) => f.domain !== 'kandidat_detektor',
  ).length;

  const isStalledOrComposing = plan.status === 'menyusun' || plan.status === 'tertunda';
  const currentScore = healthBefore?.totalScore ?? plan.healthBefore ?? null;
  const projectedScore = isStalledOrComposing
    ? null
    : plan.analysis.projectedTotalScore ?? null;
  const stageIdx = Math.max(
    0,
    PLAN_STAGES.indexOf(plan.currentStage as (typeof PLAN_STAGES)[number]),
  );

  const choiceCounts = Object.values(plan.clusterChoices ?? {}).reduce<Record<ClusterDecisionOption, number>>(
    (acc, entry) => {
      if (entry?.option && acc[entry.option] != null) acc[entry.option] += 1;
      return acc;
    },
    { A: 0, B: 0, C: 0, D: 0 },
  );

  function openStepEditor(step: AgentPlanStepRecord) {
    setEditingStepId(step.id);
    setDirectiveDraft(step.directive || '');
    setTitleDraft(step.title);
    setParamsJsonDraft(JSON.stringify(step.params ?? {}, null, 2));
    setRememberRule(false);
    setApproveAfterRevise(true);
    setParamError(null);
  }

  const handleSaveChoiceWrapper = async (
    rootCauseKey: string,
    option: ClusterDecisionOption,
    ignoreReason?: string,
    directive?: string,
  ) => {
    if (!onSaveClusterChoice) return true;
    return onSaveClusterChoice(plan.id, rootCauseKey, option, ignoreReason, directive);
  };

  const handleSavePolicyWrapper = async (
    policyKey: string,
    policyValue: Record<string, unknown>,
    answerLabel?: string,
  ) => {
    if (!onSaveAuditPolicy) return true;
    return onSaveAuditPolicy(policyKey, policyValue, answerLabel);
  };

  const handleRunSafeWrapper = async () => {
    if (onRunSafeClassABatch) {
      await onRunSafeClassABatch(plan.id);
      return;
    }
    await onApproveBatch(plan.id, undefined, 'A_otomatis_reversible');
    await onExecuteAction(plan.id, 'execute_batch');
  };

  const findRelatedStep = (cluster: RootCauseCluster): AgentPlanStepRecord | null =>
    planSteps.find(
      (s) =>
        s.domain === cluster.domain &&
        cluster.findingKeys.some((k) => s.findingIds.includes(k)),
    ) ??
    planSteps.find((s) => s.domain === cluster.domain) ??
    null;

  return (
    <div className="space-y-4 pb-20 text-[#0F172A]" data-testid="orchestrator-plan-page">
      {/* Banner Status Akurat (Anti-Macet / Status Menyusun / Tertunda) */}
      {(plan.status === 'menyusun' || plan.status === 'tertunda' || plan.status === 'dijeda') && (
        <section
          className={`rounded-2xl border-2 p-4 flex flex-wrap items-center justify-between gap-3 ${
            plan.status === 'tertunda'
              ? 'border-amber-400 bg-amber-50'
              : 'border-sky-300 bg-sky-50'
          }`}
          data-testid="plan-status-banner"
        >
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-black">
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] text-white ${
                  plan.status === 'tertunda' ? 'bg-amber-700' : 'bg-sky-700'
                }`}
              >
                {plan.status === 'tertunda'
                  ? 'Penyusunan Tertunda'
                  : plan.status === 'dijeda'
                    ? 'Menunggu Kuota AI'
                    : `Menyusun Rencana · Tahap ${stageIdx + 1} dari ${PLAN_STAGES.length}`}
              </span>
              <span className="text-[11px] text-[#334155]">
                Tahap {stageIdx + 1} dari {PLAN_STAGES.length}
              </span>
            </div>
            <p className="text-xs text-[#1E293B] leading-relaxed">
              {plan.status === 'tertunda'
                ? plan.stalledReason ||
                  'Penyusunan sebelumnya terhenti sebelum selesai. Progres Anda tersimpan aman — klik Coba lagi untuk melanjutkan.'
                : `AI sedang menganalisa kelompok masalah pada tahap "${PLAN_STAGE_LABELS[plan.currentStage] ?? plan.currentStage}".`}
            </p>
          </div>
          <button
            type="button"
            disabled={synthesizing}
            onClick={() => onContinuePlan(plan.id)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 px-4 py-2 text-xs font-bold text-white shadow-xs disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${synthesizing ? 'animate-spin' : ''}`} />
            {synthesizing
              ? 'Melanjutkan...'
              : plan.status === 'tertunda'
                ? 'Coba lagi sekarang'
                : 'Lanjutkan penyusunan'}
          </button>
        </section>
      )}

      {/* Ringkasan 30 Detik + Header Versi */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            <button
              type="button"
              onClick={onBackToSummary}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-[#0F172A] shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Ringkasan
            </button>
            <select
              aria-label="Pilih versi rencana"
              value={plan.id}
              onChange={(e) => onSelectPlanId(e.target.value)}
              className="min-h-[44px] max-w-full min-w-0 w-full sm:w-auto truncate rounded-xl border border-slate-300 bg-[#F8FAF9] px-3 py-1.5 text-xs font-bold text-[#0F172A]"
            >
              {overview.plans.map((p) => (
                <option key={p.id} value={p.id}>
                  Rencana #{p.version} · {PLAN_STATUS_LABELS[p.status] ?? p.status} · {p.title.slice(0, 34)}
                </option>
              ))}
            </select>
            {plan.parentPlanId && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[11px] font-bold text-indigo-900">
                <GitBranch className="w-3 h-3" /> Revisi versi sebelumnya
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onSendQuoteToChat(
                  `Saya butuh panduan sederhana memahami rencana "${plan.title}" (${operationalFindingsCount} catatan, ${clusters.length} kelompok).`,
                  `Rencana v${plan.version}`,
                  plan.id,
                )
              }
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold"
            >
              <MessageSquare className="w-3.5 h-3.5 text-emerald-700" /> Tanya AI
            </button>
            <button
              type="button"
              onClick={() => onOpenExecutionPage(plan.id)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-900 px-3 py-1.5 text-xs font-bold"
            >
              Hasil &amp; Batal (Undo) <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Kartu Ringkas 30 Detik */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-3.5 space-y-1">
            <div className="flex items-center justify-between gap-1 text-xs font-bold text-[#475569]">
              <span>Skor Kerapian Usaha</span>
              <button
                type="button"
                onClick={() => setShowFormulaInfo((v) => !v)}
                aria-label="Lihat cara hitung skor"
                className="inline-flex items-center gap-1 text-emerald-800 hover:underline"
              >
                <Info className="w-3.5 h-3.5" />
                Cara hitung
              </button>
            </div>
            <div className="text-2xl font-black font-mono text-[#0F172A]">
              {currentScore !== null ? `${currentScore}/100` : 'Belum dipindai'}
            </div>
            <div className="text-[11px] text-[#475569]">
              {healthBefore?.checkedRecordCount
                ? `Diperiksa ${healthBefore.checkedRecordCount.toLocaleString('id-ID')} catatan · ${operationalFindingsCount} perlu dirapikan`
                : `${operationalFindingsCount} catatan perlu dirapikan`}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-3.5 space-y-1">
            <div className="text-xs font-bold text-[#475569]">Perkiraan Setelah Dirapikan</div>
            <div className="text-2xl font-black font-mono text-emerald-800">
              {projectedScore !== null
                ? `→ ${projectedScore}/100`
                : 'Belum bisa diperkirakan'}
            </div>
            <div className="text-[11px] text-[#475569]">
              {isStalledOrComposing
                ? 'Menunggu tahap penyusunan selesai agar perkiraan jujur bisa dihitung.'
                : 'Dihitung otomatis dari langkah perbaikan non-teknis yang disiapkan.'}
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 flex flex-col justify-between gap-2">
            <div className="space-y-0.5">
              <div className="text-xs font-black text-emerald-950">Cara Paling Mudah Mulai</div>
              <p className="text-[11px] text-[#334155]">
                AI bantu menuntun satu masalah demi satu masalah, atau rapikan langkah aman dulu.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setWizardState({ open: true, mode: 'bimbing' })}
                data-testid="bimbing-saya-btn"
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3 py-2 text-xs font-bold text-white"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Bimbing saya
              </button>
              <button
                type="button"
                disabled={safeReadySteps.length === 0 || executing}
                onClick={() => setWizardState({ open: true, mode: 'aman_sekali_klik' })}
                data-testid="bereskan-aman-btn"
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-emerald-700 bg-white hover:bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900 disabled:opacity-45"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Aman 1-klik ({safeReadySteps.length})
              </button>
            </div>
          </div>
        </div>

        {showFormulaInfo && (
          <div className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-3.5 text-xs space-y-2">
            <div className="font-bold text-[#0F172A]">Rumus Transparan Skor Kerapian (0–100):</div>
            <p className="text-[#475569] leading-relaxed">{BUSINESS_HEALTH_FORMULA}</p>
          </div>
        )}

        {/* Dampak Uang Terpisah Menurut Jenis (Dilarang Menggabungkan Sebagai Kerugian) */}
        <div className="space-y-2 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-black uppercase tracking-wide text-[#475569]">
              Rincian Uang &amp; Catatan Menurut Jenisnya (Bukan Otomatis Kerugian)
            </h3>
            <button
              type="button"
              onClick={() => setShowGlossary((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 hover:underline"
            >
              <BookOpen className="w-3.5 h-3.5" />
              {showGlossary ? 'Tutup penjelasan istilah' : 'Penjelasan Istilah'}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {(
              [
                'uang_bisa_ditagih',
                'uang_keluar_tanpa_bukti',
                'selisih_saldo',
                'nilai_pekerjaan_terancam',
                'kelebihan_biaya',
                'non_nominal',
              ] as ImpactKind[]
            ).map((kind) => {
              const s = impactByKind[kind];
              if (!s) return null;
              return (
                <div
                  key={kind}
                  className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-bold text-[#0F172A]">{s.label}</span>
                    <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5 font-mono text-[10.5px] font-bold">
                      {s.findingCount}
                    </span>
                  </div>
                  <div className="font-mono text-sm font-black text-[#0F172A]">
                    {IMPACT_KIND_META[kind].countsAsMoney
                      ? formatHonestIdr(s.totalRp, { exact: true })
                      : `${s.entityCount} catatan`}
                  </div>
                  <p className="text-[11px] text-[#475569] leading-snug">{s.disclaimer}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Glosarium Ringan */}
        {showGlossary && (
          <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {LAYMAN_GLOSSARY.map((g) => (
              <div key={g.term} className="rounded-lg bg-white border border-slate-200 p-2.5">
                <div className="font-bold text-[#0F172A]">{g.term}</div>
                <div className="text-[#475569] text-[11px]">{g.meaning}</div>
              </div>
            ))}
          </div>
        )}

        {/* Ringkasan per Bidang (jujur: Belum dipindai bila kosong) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-1">
          {(healthBefore?.domains ?? []).map((d) => {
            const target = domainTargets.find((t) => t.domain === d.domain);
            const showTarget = !isStalledOrComposing && target?.targetScore != null;
            return (
              <div key={d.domain} className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-2.5 text-xs">
                <div className="font-bold text-[#0F172A] truncate">{d.label}</div>
                {d.status === 'belum_dipindai' || d.status === 'perlu_data' || d.score === null ? (
                  <div className="text-[11px] font-semibold text-amber-800 mt-1">Belum dipindai</div>
                ) : (
                  <div className="font-mono text-[11px] text-emerald-900 font-bold mt-1">
                    {d.score}
                    {showTarget ? ` → ${target.targetScore}` : ''}/100
                  </div>
                )}
                <div className="text-[10px] text-[#475569]">
                  {d.findingCount} masalah · {d.checkedCount} dicek
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Tabel Rincian Bertingkat + Footer Rekonsiliasi */}
      <FindingsBreakdownTable
        findings={overview.findings}
        clusters={clusters}
        onOpenFindingsModal={(filter) => setFindingsModalFilter({ open: true, ...filter })}
      />

      {/* Peta Kelompok Masalah + 3 Badge "Mulai dari sini" */}
      {clusters.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm sm:text-base font-black">
                Kelompok Masalah &amp; Pilihan Anda ({clusters.length} kelompok)
              </h3>
              <p className="text-xs text-[#475569]">
                Klik kartu mana saja untuk melihat 3 contoh nyata, dugaan AI, dan memilih cara merapikannya (A/B/C/D).
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {clusters.map((c, idx) => {
              const savedChoice = plan.clusterChoices?.[c.rootCauseKey];
              const isStartHere = idx < 3;
              return (
                <div
                  key={`${c.domain}-${c.rootCauseKey}`}
                  className="rounded-xl border border-slate-200 bg-[#F8FAF9] hover:border-emerald-500 p-3.5 text-xs space-y-2 transition-colors"
                >
                  <div className="flex flex-wrap items-start justify-between gap-1.5">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isStartHere && (
                          <span className="rounded-full bg-emerald-700 text-white px-2 py-0.5 text-[10px] font-bold">
                            Mulai dari sini
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded bg-white border border-slate-200 font-semibold text-[10.5px]">
                          {DOMAIN_LABELS[c.domain] ?? c.domain}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-950 font-bold text-[10.5px]">
                          {c.findingCount} catatan
                        </span>
                        {savedChoice && (
                          <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-950 font-bold text-[10.5px]">
                            Pilihan Anda: {savedChoice.option}
                          </span>
                        )}
                      </div>
                      <h4 className="font-bold text-sm text-[#0F172A]">{c.title}</h4>
                    </div>
                  </div>
                  {c.llmSummary && <p className="text-[#334155] leading-relaxed">{c.llmSummary}</p>}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="font-mono text-[11px] text-[#475569]">
                      {c.totalRupiahImpact > 0
                        ? formatHonestIdr(c.totalRupiahImpact, { exact: true })
                        : 'Tanpa nominal uang'}{' '}
                      · {OWNER_AGENT_LABELS[c.ownerAgent]}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onSendQuoteToChat(
                            `Saya ingin bertanya tentang "${c.title}" (${c.findingCount} catatan).`,
                            c.title,
                            c.rootCauseKey,
                          )
                        }
                        className="inline-flex min-h-[44px] items-center gap-1 text-xs font-bold text-[#334155] hover:text-emerald-800 px-2"
                      >
                        <HelpCircle className="w-3.5 h-3.5" /> Tanya AI
                      </button>
                      <button
                        type="button"
                        onClick={() => setDrawerCluster(c)}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-white border border-slate-300 hover:border-emerald-600 px-3 py-1.5 text-xs font-bold text-[#0F172A]"
                      >
                        Lihat Detail &amp; Pilih
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Bagian: Langkah Perbaikan + Batch Controls */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black">Langkah Rencana ({planSteps.length})</h3>
            <p className="text-xs text-[#475569]">
              Setiap langkah menampilkan izin keamanan, cara verifikasi, dan dapat dibatalkan.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {classASteps.length > 0 && (
              <button
                type="button"
                onClick={() => void onApproveBatch(plan.id, undefined, 'A_otomatis_reversible')}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-300 hover:bg-emerald-100 px-3 py-2 text-xs font-bold text-emerald-900"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Setujui semua langkah aman ({classASteps.length})
              </button>
            )}

            {plan.status === 'berjalan' ? (
              <>
                <button
                  type="button"
                  disabled={executing}
                  onClick={() => void onExecuteAction(plan.id, 'pause')}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-amber-600 text-white px-3 py-2 text-xs font-bold"
                >
                  <Pause className="w-3.5 h-3.5" /> Jeda
                </button>
                <button
                  type="button"
                  disabled={executing}
                  onClick={() => void onExecuteAction(plan.id, 'cancel')}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-rose-700 text-white px-3 py-2 text-xs font-bold"
                >
                  <Square className="w-3.5 h-3.5" /> Hentikan
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={executing || approvedSteps.length === 0}
                onClick={() => setConfirmExecuteOpen(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-bold text-white shadow-xs disabled:opacity-45"
              >
                <Play className="w-3.5 h-3.5" />
                {executing ? 'Menjalankan...' : `Jalankan perbaikan (${approvedSteps.length} siap)`}
              </button>
            )}
          </div>
        </div>

        {/* Filter Kelas */}
        <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2.5">
          {(
            [
              'all',
              'A_otomatis_reversible',
              'B_draf_persetujuan',
              'C_tanya_manusia',
              'D_keterbatasan_sistem',
            ] as const
          ).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setClassFilter(k)}
              className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-bold ${
                classFilter === k ? 'bg-slate-900 text-white' : 'bg-slate-100 text-[#334155]'
              }`}
            >
              {k === 'all'
                ? `Semua (${planSteps.length})`
                : `${CLASS_LABELS[k].label} (${planSteps.filter((s) => s.fixClass === k).length})`}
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
                          {formatHonestIdr(step.rupiahImpact, { exact: true })}
                        </span>
                      )}
                    </div>
                    <h4 className="text-sm font-black text-[#0F172A]">{step.title}</h4>
                    <p className="text-[#334155] leading-relaxed">{step.description}</p>
                    {step.verification && (
                      <div className="text-[11px] text-emerald-900 font-semibold">
                        Cara cek hasil: {step.verification}
                      </div>
                    )}
                  </div>

                  {step.fixClass !== 'D_keterbatasan_sistem' && step.status !== 'selesai' && (
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {step.status === 'diusulkan' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void onApproveBatch(plan.id, [step.id])}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 text-xs font-bold text-white"
                        >
                          <Check className="w-3.5 h-3.5" /> Setujui
                        </button>
                      )}
                      {step.status !== 'ditolak' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void onRejectStep(step.id, 'Ditolak pemilik pada Halaman Rencana')
                          }
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-rose-300 bg-white hover:bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-800"
                        >
                          <X className="w-3.5 h-3.5" /> Tolak
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => (isEditing ? setEditingStepId(null) : openStepEditor(step))}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-[#0F172A]"
                      >
                        <Sliders className="w-3.5 h-3.5" /> {isEditing ? 'Tutup' : 'Beri Arahan'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSendQuoteToChat(
                            `Saya mau bahas langkah #${step.seq}: ${step.title} — ${step.description}`,
                            `Langkah #${step.seq}`,
                            step.id,
                          )
                        }
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
                      >
                        <HelpCircle className="w-3.5 h-3.5 text-emerald-700" /> Tanya AI
                      </button>
                    </div>
                  )}
                </div>

                {isEditing && (
                  <div className="rounded-xl border border-emerald-300 bg-white p-3.5 space-y-2.5">
                    <div className="font-bold text-[#0F172A]">Ubah Arahan &amp; Detail Langkah #{step.seq}</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                          Judul Langkah
                        </label>
                        <input
                          type="text"
                          value={titleDraft}
                          onChange={(e) => setTitleDraft(e.target.value)}
                          className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                          Arahan Anda untuk AI
                        </label>
                        <input
                          type="text"
                          value={directiveDraft}
                          onChange={(e) => setDirectiveDraft(e.target.value)}
                          placeholder="Contoh: prioritaskan proyek aktif bulan ini dulu"
                          className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-xs"
                        />
                      </div>
                    </div>
                    <details className="rounded-xl border border-slate-200 bg-[#F8FAF9] px-3 py-2">
                      <summary className="cursor-pointer text-[11px] font-semibold text-[#475569]">
                        Pengaturan Lanjutan (Untuk Tim Teknis)
                      </summary>
                      <div className="mt-2">
                        <textarea
                          rows={3}
                          value={paramsJsonDraft}
                          onChange={(e) => {
                            setParamsJsonDraft(e.target.value);
                            setParamError(null);
                          }}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-[11px]"
                        />
                      </div>
                    </details>
                    {liveDiffPreview && liveDiffPreview.ok && liveDiffPreview.diffs.length > 0 && (
                      <div className="rounded-lg border border-sky-200 bg-sky-50 p-2 space-y-1 text-[11px]">
                        <div className="font-bold text-sky-900">
                          Pratinjau Perubahan
                          {liveDiffPreview.nominalChanged &&
                            ' · PERHATIAN: Nominal berubah, butuh konfirmasi ulang'}
                        </div>
                        {liveDiffPreview.diffs.map((d) => (
                          <div key={d.field} className="text-sky-950">
                            <span className="font-semibold">{DIFF_FIELD_LABELS[d.field] ?? d.field}:</span>{' '}
                            {typeof d.before === 'string' ? d.before : JSON.stringify(d.before)} →{' '}
                            {typeof d.after === 'string' ? d.after : JSON.stringify(d.after)}
                          </div>
                        ))}
                      </div>
                    )}
                    {paramError && <div className="text-rose-700 font-bold">{paramError}</div>}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-4">
                        <label className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold">
                          <input
                            type="checkbox"
                            checked={rememberRule}
                            onChange={(e) => setRememberRule(e.target.checked)}
                          />
                          Ingat aturan ini untuk seterusnya
                        </label>
                        <label className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold">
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
                            setParamError('Format parameter tidak valid.');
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
                        className="min-h-[44px] rounded-xl bg-emerald-700 text-white px-4 py-2 text-xs font-bold"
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

      {/* Tidak Disentuh + Revisi Versi */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5 text-xs">
          <h3 className="text-sm font-black inline-flex items-center gap-1.5">
            <Lock className="w-4 h-4 text-slate-700" /> Data yang Dijaga &amp; Tidak Diubah AI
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
                <AlertTriangle className="w-3.5 h-3.5" /> Catatan Tambahan untuk Ditinjau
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
            <Sparkles className="w-4 h-4 text-emerald-700" /> Buat Revisi Rencana Baru (v{plan.version + 1})
          </h3>
          <p className="text-[#475569]">
            Minta penyesuaian rencana tanpa menghapus riwayat versi v{plan.version}.
          </p>
          <textarea
            rows={3}
            value={revisionNote}
            onChange={(e) => setRevisionNote(e.target.value)}
            placeholder="Contoh: Fokuskan perbaikan hanya pada tagihan klien bulan ini dulu..."
            className="w-full rounded-xl border border-slate-300 p-2.5 text-xs"
          />
          <button
            type="button"
            disabled={!revisionNote.trim()}
            onClick={() => {
              void onCreateRevision(plan.id, revisionNote.trim());
              setRevisionNote('');
            }}
            className="min-h-[44px] rounded-xl bg-slate-900 hover:bg-slate-950 text-white px-4 py-2 text-xs font-bold disabled:opacity-45"
          >
            Buat Rencana v{plan.version + 1}
          </button>
        </div>
      </section>

      {/* Sticky Bar "Rencana saya" */}
      <div
        className="sticky bottom-3 z-30 rounded-2xl border border-emerald-300 bg-white/95 backdrop-blur px-4 py-2.5 shadow-lg flex flex-wrap items-center justify-between gap-2 text-xs"
        data-testid="sticky-my-plan-bar"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-black text-[#0F172A]">Rencana saya:</span>
          <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-mono font-bold text-emerald-900">
            A (Otomatis): {choiceCounts.A}
          </span>
          <span className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 font-mono font-bold text-amber-900">
            B (Minta izin): {choiceCounts.B}
          </span>
          <span className="rounded-md bg-sky-50 border border-sky-200 px-2 py-0.5 font-mono font-bold text-sky-900">
            C (Mandiri): {choiceCounts.C}
          </span>
          <span className="rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 font-mono font-bold text-slate-700">
            D (Abaikan): {choiceCounts.D}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setWizardState({ open: true, mode: 'bimbing' })}
            className="min-h-[44px] rounded-xl border border-emerald-700 bg-white hover:bg-emerald-50 px-3 py-1.5 font-bold text-emerald-900"
          >
            Bimbing saya
          </button>
          <button
            type="button"
            disabled={executing || approvedSteps.length === 0}
            onClick={() => setConfirmExecuteOpen(true)}
            className="min-h-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-1.5 font-bold text-white disabled:opacity-45"
          >
            Jalankan {approvedSteps.length} Perbaikan
          </button>
        </div>
      </div>

      {/* Modal & Laci Detail */}
      <IndividualFindingsModal
        open={findingsModalFilter.open}
        findings={overview.findings}
        initialDomain={findingsModalFilter.domain}
        initialDetector={findingsModalFilter.detector}
        onClose={() => setFindingsModalFilter({ open: false })}
        onNavigateRoute={handleNavigate}
        onAskAi={(f: AgentFindingRecord) =>
          onSendQuoteToChat(
            `Tolong jelaskan sederhana catatan ini: "${f.entityDisplayName}" — ${f.reasonFlagged}`,
            f.title,
            f.id,
          )
        }
      />

      <ClusterDetailDrawer
        open={Boolean(drawerCluster)}
        cluster={drawerCluster}
        findings={overview.findings}
        relatedStep={drawerCluster ? findRelatedStep(drawerCluster) : null}
        savedChoice={
          drawerCluster ? plan.clusterChoices?.[drawerCluster.rootCauseKey] : undefined
        }
        onClose={() => setDrawerCluster(null)}
        onSaveChoice={(opt, reason, dir) =>
          drawerCluster
            ? handleSaveChoiceWrapper(drawerCluster.rootCauseKey, opt, reason, dir)
            : Promise.resolve(false)
        }
        onSavePolicy={handleSavePolicyWrapper}
        onApproveAndRunStep={async (stepId) => {
          await onApproveBatch(plan.id, [stepId]);
          await onExecuteAction(plan.id, 'execute_batch');
        }}
        onOpenFindingsModal={(filter) => {
          setDrawerCluster(null);
          setFindingsModalFilter({ open: true, ...filter });
        }}
        onOpenChatWithContext={(promptText, clusterTitle, rootCauseKey) => {
          setDrawerCluster(null);
          onSendQuoteToChat(promptText, clusterTitle, rootCauseKey);
        }}
        onNavigateRoute={handleNavigate}
      />

      <GuidedCleanupWizardModal
        open={wizardState.open}
        mode={wizardState.mode}
        planId={plan.id}
        clusters={clusters}
        steps={planSteps}
        clusterChoices={plan.clusterChoices ?? {}}
        executing={executing}
        onClose={() => setWizardState((prev) => ({ ...prev, open: false }))}
        onSaveClusterChoice={(_planId, rootCauseKey, opt, reason) =>
          handleSaveChoiceWrapper(rootCauseKey, opt, reason)
        }
        onRunSafeClassABatch={handleRunSafeWrapper}
        onOpenExecutionPage={onOpenExecutionPage}
      />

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
              Anda akan menjalankan <strong>{approvedSteps.length} langkah perbaikan yang sudah Anda setujui</strong>:
            </p>
            <ul className="list-disc pl-5 space-y-1 text-[#0F172A]">
              <li>Langkah Otomatis Bisa Dibatalkan: <strong>{approvedClassACount} langkah</strong></li>
              <li>Langkah Draf Disetujui Pemilik: <strong>{approvedClassBCount} langkah</strong></li>
              <li>Total nilai catatan yang dirapikan (tidak memotong saldo kas): <strong>{formatHonestIdr(approvedRupiah, { exact: true })}</strong></li>
            </ul>
            {demoActive && (
              <div className="rounded-lg border border-sky-200 bg-sky-50 p-2 text-sky-900 font-semibold">
                Mode Latihan: Perubahan hanya dicoba di layar ini, tidak mengubah data usaha asli Anda.
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmExecuteOpen(false)}
                className="min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 font-bold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmExecuteOpen(false);
                  void onExecuteAction(plan.id, 'execute_batch');
                }}
                className="min-h-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 font-bold"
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
