import { useCallback, useEffect, useId, useState } from 'react';
import type { FixClass } from '@agent-core/planOrchestrator';
import {
  approvePlanStepsBatch,
  checkPlanWatchdog,
  continuePlanSynthesis,
  createDemoAuditFixture,
  createPlanRevision,
  executePlanBatchAction,
  loadOrchestratorOverview,
  rejectPlanStep,
  reviewSystemLimitation,
  revisePlanStep,
  runLiveClientBusinessAudit,
  saveAuditPolicy,
  saveClusterChoice,
  snoozeNotice,
  startPlanSynthesis,
  triggerBusinessScan,
  undoPlanStepAction,
  validateKanbanTransition,
  type AgentPlanRecord,
  type AgentPlanStepRecord,
  type ClusterDecisionOption,
  type OrchestratorOverviewData,
  type SystemLimitationRecord,
} from '../services/agentPlanService';
import { getOpenRouterQuota, type OpenRouterQuotaInfo } from '../services/kantorAiService';
import { supabase } from '../lib/supabase';
import type { Project } from '../store/appStore';

export function useAgentPlans(params: {
  orgId: string;
  demoActive: boolean;
  userRole: string;
  projects: Project[];
  selectedPlanId?: string | null;
  onNotify: (title: string, desc?: string, kind?: 'info' | 'success' | 'warn' | 'error') => void;
}) {
  const { orgId, demoActive, userRole, projects, selectedPlanId, onNotify } = params;

  const [overview, setOverview] = useState<OrchestratorOverviewData>(() =>
    demoActive || !orgId || orgId === 'demo'
      ? createDemoAuditFixture(projects)
      : {
          notice: null,
          health: null,
          plans: [],
          activePlan: null,
          steps: [],
          events: [],
          findings: [],
          limitations: [],
        },
  );
  const [quotaInfo, setQuotaInfo] = useState<OpenRouterQuotaInfo | null>(null);
  const [scanning, setScanning] = useState(false);
  const [synthesizing, setSynthesizing] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [busyStepId, setBusyStepId] = useState<string | null>(null);
  const [realtimeConnected, setRealtimeConnected] = useState(false);

  const refreshPlans = useCallback(async () => {
    if (demoActive || !orgId || orgId === 'demo') {
      setOverview((prev) => (prev.plans.length > 0 ? prev : createDemoAuditFixture(projects)));
      return;
    }
    try {
      const [nextOverview, quota] = await Promise.all([
        loadOrchestratorOverview(orgId, selectedPlanId),
        getOpenRouterQuota(),
      ]);
      setOverview(nextOverview);
      setQuotaInfo(quota);
    } catch {
      // Abaikan error sementara saat sinkronisasi latar belakang
    }
  }, [demoActive, orgId, projects, selectedPlanId]);

  useEffect(() => {
    void refreshPlans();
  }, [refreshPlans]);

  const channelSuffix = useId().replace(/:/g, '');

  // Realtime subscription + fallback polling saat menyusun/berjalan
  useEffect(() => {
    if (demoActive || !orgId || orgId === 'demo') return;

    const channel = supabase
      .channel(`orchestrator-${orgId}-${channelSuffix}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'planner_agent_notices', filter: `org_id=eq.${orgId}` }, () => {
        void refreshPlans();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'planner_agent_plans', filter: `org_id=eq.${orgId}` }, () => {
        void refreshPlans();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'planner_agent_plan_steps', filter: `org_id=eq.${orgId}` }, () => {
        void refreshPlans();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'planner_agent_plan_events', filter: `org_id=eq.${orgId}` }, () => {
        void refreshPlans();
      })
      .subscribe((status) => {
        setRealtimeConnected(status === 'SUBSCRIBED');
      });

    return () => {
      setRealtimeConnected(false);
      void supabase.removeChannel(channel);
    };
  }, [demoActive, orgId, refreshPlans, channelSuffix]);

  const activeStatus = overview.activePlan?.status;
  const activePlanId = overview.activePlan?.id;
  const activeLastBeat = overview.activePlan?.lastHeartbeatAt || overview.activePlan?.updatedAt || overview.activePlan?.createdAt;
  useEffect(() => {
    if (demoActive || !orgId || orgId === 'demo') return;
    if (activeStatus !== 'menyusun' && activeStatus !== 'berjalan') return;
    const timer = window.setInterval(() => {
      void refreshPlans();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [activeStatus, demoActive, orgId, refreshPlans]);

  // Watchdog client-side ringan: bila rencana berstatus 'menyusun' > 3 menit tanpa heartbeat, tandai 'tertunda'
  useEffect(() => {
    if (demoActive || !orgId || orgId === 'demo') return;
    if (activeStatus !== 'menyusun' || !activePlanId || !activeLastBeat) return;
    const lastMs = Date.parse(activeLastBeat);
    if (!Number.isFinite(lastMs)) return;
    const ageMs = Date.now() - lastMs;
    if (ageMs >= 180_000) {
      void checkPlanWatchdog(orgId, activePlanId).then(({ data }) => {
        if ((data as { stalled?: boolean } | null)?.stalled) {
          void refreshPlans();
        }
      });
    }
  }, [activeLastBeat, activePlanId, activeStatus, demoActive, orgId, refreshPlans]);

  const runScan = useCallback(async () => {
    if (demoActive || !orgId || orgId === 'demo') {
      setScanning(true);
      const fresh = createDemoAuditFixture(projects);
      setOverview(fresh);
      setScanning(false);
      onNotify('Pindai demo selesai', `${fresh.findings.length} temuan dideteksi (0 LLM).`, 'success');
      return fresh.notice;
    }
    setScanning(true);
    try {
      const { error } = await triggerBusinessScan(orgId);
      if (error) {
        const liveAudit = await runLiveClientBusinessAudit(orgId).catch(() => null);
        if (liveAudit) {
          setOverview((prev) => ({
            ...prev,
            health: liveAudit.health,
            notice: prev.notice ?? liveAudit.notice,
            findings: prev.findings.length > 0 ? prev.findings : liveAudit.findings,
          }));
          onNotify(
            liveAudit.activeDomainCount > 0 ? 'Pindai lokal selesai' : 'Belum ada data operasional',
            liveAudit.activeDomainCount > 0
              ? `Skor dihitung langsung dari ${liveAudit.activeDomainCount} domain aktif (${liveAudit.findings.length} temuan).`
              : 'Tambahkan proyek, RAP, atau realisasi untuk menghitung skor nyata.',
            liveAudit.activeDomainCount > 0 ? 'success' : 'info',
          );
          return liveAudit.notice;
        }
        onNotify('Gagal memindai data bisnis', error.message, 'error');
        return null;
      }
      await refreshPlans();
      onNotify('Pindai data bisnis selesai', 'Skor Kerapian Bisnis dan temuan diperbarui.', 'success');
      return null;
    } finally {
      setScanning(false);
    }
  }, [demoActive, onNotify, orgId, projects, refreshPlans]);

  const snoozeActiveNotice = useCallback(
    async (hours = 24) => {
      if (!overview.notice) return;
      if (demoActive || !orgId || orgId === 'demo') {
        const until = new Date(Date.now() + hours * 3_600_000).toISOString();
        setOverview((prev) =>
          prev.notice ? { ...prev, notice: { ...prev.notice, status: 'ditunda', snoozedUntil: until } } : prev,
        );
        onNotify('Notifikasi ditunda 24 jam (Demo)', undefined, 'info');
        return;
      }
      const { error } = await snoozeNotice(orgId, overview.notice.id, hours);
      if (error) onNotify('Gagal menunda notifikasi', error.message, 'error');
      else {
        onNotify('Notifikasi ditunda 24 jam', 'Tidak akan muncul lagi selama masa tunda.', 'info');
        await refreshPlans();
      }
    },
    [demoActive, onNotify, orgId, overview.notice, refreshPlans],
  );

  const synthesizePlan = useCallback(
    async (existingPlanId?: string): Promise<string | null> => {
      if (demoActive || !orgId || orgId === 'demo') {
        setSynthesizing(true);
        const fresh = createDemoAuditFixture(projects);
        setOverview(fresh);
        setSynthesizing(false);
        onNotify('Rencana Demo siap ditinjau', `${fresh.steps.length} langkah lintas 6 agen disusun.`, 'success');
        return fresh.activePlan?.id ?? null;
      }

      setSynthesizing(true);
      try {
        let planId = existingPlanId || '';
        if (!planId) {
          const { data, error } = await startPlanSynthesis(orgId, 'klik_pemilik');
          if (error || !(data as { plan_id?: string } | null)?.plan_id) {
            onNotify('Gagal memulai rencana', error?.message || 'Respons server tidak valid.', 'error');
            return null;
          }
          planId = String((data as { plan_id: string }).plan_id);
          await refreshPlans();
        }

        // Lanjutkan bertahap hingga finalisasi atau dijeda kuota (maks 8 loop per sesi)
        for (let pass = 0; pass < 8; pass += 1) {
          const { data: cData, error: cErr } = await continuePlanSynthesis(orgId, planId);
          await refreshPlans();
          if (cErr) {
            onNotify('Penyusunan tertahan', cErr.message, 'warn');
            break;
          }
          const payload = (cData ?? {}) as { done?: boolean; paused_reason?: string };
          if (payload.done) {
            onNotify('Rencana Orkestrator siap ditinjau', 'Periksa langkah Kelas A/B/C/D sebelum menjalankan.', 'success');
            break;
          }
          if (payload.paused_reason === 'menunggu_kuota') {
            onNotify('Menunggu kuota OpenRouter (429/402)', 'Klik Lanjutkan untuk meneruskan dari tahap terakhir.', 'warn');
            break;
          }
        }
        return planId;
      } finally {
        setSynthesizing(false);
      }
    },
    [demoActive, onNotify, orgId, projects, refreshPlans],
  );

  const approveBatch = useCallback(
    async (planId: string, stepIds?: string[], classFilter?: FixClass) => {
      if (demoActive || !orgId || orgId === 'demo') {
        setOverview((prev) => {
          const targetIds = new Set(stepIds ?? []);
          const nextSteps = prev.steps.map((s) => {
            if (s.planId !== planId) return s;
            const match =
              (stepIds && targetIds.has(s.id)) ||
              (classFilter && s.fixClass === classFilter && s.status === 'diusulkan');
            if (!match || s.fixClass === 'D_keterbatasan_sistem') return s;
            return {
              ...s,
              status: 'disetujui' as const,
              kanbanColumn: 'direncanakan' as const,
              approvedBy: 'demo-owner',
              approvedAt: new Date().toISOString(),
            };
          });
          return { ...prev, steps: nextSteps };
        });
        onNotify('Langkah disetujui (Demo)', undefined, 'success');
        return;
      }
      const { error } = await approvePlanStepsBatch({ orgId, planId, stepIds, classFilter });
      if (error) onNotify('Gagal menyetujui langkah', error.message, 'error');
      else {
        onNotify('Persetujuan disimpan', 'Langkah siap dieksekusi oleh agen.', 'success');
        await refreshPlans();
      }
    },
    [demoActive, onNotify, orgId, refreshPlans],
  );

  const rejectStep = useCallback(
    async (stepId: string, reason?: string) => {
      if (demoActive || !orgId || orgId === 'demo') {
        setOverview((prev) => ({
          ...prev,
          steps: prev.steps.map((s) =>
            s.id === stepId
              ? { ...s, status: 'ditolak', kanbanColumn: 'gagal_dibatalkan', directive: reason || 'Ditolak pemilik' }
              : s,
          ),
        }));
        onNotify('Langkah ditolak (Demo)', undefined, 'info');
        return;
      }
      const { error } = await rejectPlanStep(orgId, stepId, reason);
      if (error) onNotify('Gagal menolak langkah', error.message, 'error');
      else await refreshPlans();
    },
    [demoActive, onNotify, orgId, refreshPlans],
  );

  const reviseStep = useCallback(
    async (args: {
      step: AgentPlanStepRecord;
      directive?: string;
      newTitle?: string;
      newParams?: Record<string, unknown>;
      rememberRule?: boolean;
      approveAfterRevise?: boolean;
    }) => {
      if (demoActive || !orgId || orgId === 'demo') {
        setOverview((prev) => ({
          ...prev,
          steps: prev.steps.map((s) =>
            s.id === args.step.id
              ? {
                  ...s,
                  title: args.newTitle || s.title,
                  params: args.newParams ? { ...s.params, ...args.newParams } : s.params,
                  directive: args.directive ?? s.directive,
                  previousSnapshot: { title: s.title, params: s.params },
                  ...(args.approveAfterRevise
                    ? { status: 'disetujui' as const, kanbanColumn: 'direncanakan' as const, approvedBy: 'demo-owner' }
                    : {}),
                }
              : s,
          ),
        }));
        onNotify('Arahan langkah diperbarui (Demo)', args.rememberRule ? 'Aturan disimpan untuk run berikutnya.' : undefined, 'success');
        return;
      }
      setBusyStepId(args.step.id);
      try {
        const { error } = await revisePlanStep({
          orgId,
          stepId: args.step.id,
          directive: args.directive,
          newTitle: args.newTitle,
          newParams: args.newParams,
          rememberRule: args.rememberRule,
          approveAfterRevise: args.approveAfterRevise,
        });
        if (error) onNotify('Gagal merevisi langkah', error.message, 'error');
        else {
          onNotify('Langkah direvisi', 'Diff dan status persetujuan diperbarui.', 'success');
          await refreshPlans();
        }
      } finally {
        setBusyStepId(null);
      }
    },
    [demoActive, onNotify, orgId, refreshPlans],
  );

  const revisePlanVersion = useCallback(
    async (planId: string, instruction: string): Promise<string | null> => {
      if (demoActive || !orgId || orgId === 'demo') {
        const cur = overview.activePlan;
        if (!cur) return null;
        const newId = `demo-plan-v${cur.version + 1}`;
        const newPlan: AgentPlanRecord = {
          ...cur,
          id: newId,
          version: cur.version + 1,
          parentPlanId: cur.id,
          title: `${cur.title.replace(/\s*\(v\d+\)$/, '')} (v${cur.version + 1})`,
          trigger: 'revisi_chat',
          summary: `Revisi v${cur.version + 1}: ${instruction}`,
          analysis: { ...cur.analysis, revisionInstruction: instruction },
        };
        setOverview((prev) => ({
          ...prev,
          plans: [newPlan, ...prev.plans],
          activePlan: newPlan,
          steps: prev.steps.map((s) => ({ ...s, id: `${s.id}-v${newPlan.version}`, planId: newId, status: 'diusulkan', kanbanColumn: 'menunggu_persetujuan' })),
        }));
        onNotify(`Revisi rencana v${newPlan.version} dibuat (Demo)`, undefined, 'success');
        return newId;
      }
      const { data, error } = await createPlanRevision(orgId, planId, instruction);
      if (error || !(data as { plan_id?: string } | null)?.plan_id) {
        onNotify('Gagal membuat revisi rencana', error?.message, 'error');
        return null;
      }
      await refreshPlans();
      onNotify('Revisi rencana dibuat', 'Versi baru siap ditinjau.', 'success');
      return String((data as { plan_id: string }).plan_id);
    },
    [demoActive, onNotify, orgId, overview.activePlan, refreshPlans],
  );

  const runPlanExecution = useCallback(
    async (planId: string, mode: 'execute_batch' | 'pause' | 'resume' | 'cancel' = 'execute_batch') => {
      if (demoActive || !orgId || orgId === 'demo') {
        setExecuting(true);
        const now = new Date().toISOString();
        setOverview((prev) => {
          if (mode === 'pause' || mode === 'cancel') {
            const st = mode === 'pause' ? 'dijeda' : 'dibatalkan';
            return {
              ...prev,
              activePlan: prev.activePlan ? { ...prev.activePlan, status: st } : null,
              plans: prev.plans.map((p) => (p.id === planId ? { ...p, status: st } : p)),
            };
          }
          let doneNow = 0;
          const nextSteps = prev.steps.map((s) => {
            if (s.status === 'disetujui') {
              doneNow += 1;
              return {
                ...s,
                status: 'selesai' as const,
                kanbanColumn: 'selesai' as const,
                executedAt: now,
                result: { message: 'Dieksekusi & terverifikasi (Simulasi Demo)', executedNow: true },
              };
            }
            return s;
          });
          const newHealth =
            prev.health && typeof prev.health.totalScore === 'number'
              ? Math.min(96, prev.health.totalScore + doneNow * 6)
              : null;
          const nextPlan = prev.activePlan
            ? {
                ...prev.activePlan,
                status: nextSteps.some((x) => x.status === 'diusulkan') ? ('sebagian' as const) : ('selesai' as const),
                healthAfter: newHealth,
                finishedAt: now,
              }
            : null;
          return {
            ...prev,
            steps: nextSteps,
            activePlan: nextPlan,
            plans: prev.plans.map((p) => (p.id === planId && nextPlan ? nextPlan : p)),
            notice: prev.notice ? { ...prev.notice, status: 'diproses', healthScore: newHealth } : null,
          };
        });
        setExecuting(false);
        onNotify(
          mode === 'pause' ? 'Eksekusi dijeda' : mode === 'cancel' ? 'Rencana dibatalkan' : 'Eksekusi rencana selesai (Demo)',
          undefined,
          'success',
        );
        return;
      }

      setExecuting(true);
      try {
        const { error } = await executePlanBatchAction({ orgId, planId, mode });
        if (error) {
          onNotify('Eksekusi tertahan', error.message, 'error');
        } else {
          await refreshPlans();
          onNotify(
            mode === 'pause' ? 'Rencana dijeda' : mode === 'cancel' ? 'Rencana dibatalkan' : 'Batch eksekusi selesai',
            'Hasil langkah, bukti, dan status Undo tercatat.',
            'success',
          );
        }
      } finally {
        setExecuting(false);
      }
    },
    [demoActive, onNotify, orgId, refreshPlans],
  );

  const undoStep = useCallback(
    async (stepId: string) => {
      if (demoActive || !orgId || orgId === 'demo') {
        setOverview((prev) => ({
          ...prev,
          steps: prev.steps.map((s) =>
            s.id === stepId ? { ...s, status: 'diurungkan', kanbanColumn: 'gagal_dibatalkan' } : s,
          ),
        }));
        onNotify('Langkah diurungkan (Demo)', undefined, 'info');
        return;
      }
      setBusyStepId(stepId);
      try {
        const { error } = await undoPlanStepAction(orgId, stepId);
        if (error) onNotify('Gagal mengurungkan langkah', error.message, 'error');
        else {
          onNotify('Langkah diurungkan 1-klik', 'State sebelum perubahan dipulihkan.', 'success');
          await refreshPlans();
        }
      } finally {
        setBusyStepId(null);
      }
    },
    [demoActive, onNotify, orgId, refreshPlans],
  );

  const moveStepKanbanSafe = useCallback(
    async (step: AgentPlanStepRecord, targetCol: AgentPlanStepRecord['kanbanColumn']) => {
      const check = validateKanbanTransition(step, targetCol, userRole);
      if (!check.allowed) {
        onNotify('Perpindahan ditolak guardrail', check.reason, 'warn');
        return false;
      }
      if (check.targetStatus === 'disetujui') {
        await approveBatch(step.planId, [step.id]);
      } else if (check.targetStatus === 'ditolak') {
        await rejectStep(step.id, 'Ditandai dari Kanban agen');
      }
      return true;
    },
    [approveBatch, onNotify, rejectStep, userRole],
  );

  const reviewLimitation = useCallback(
    async (lim: SystemLimitationRecord, status: 'ditinjau' | 'diterima' | 'ditolak' | 'selesai', note?: string) => {
      if (demoActive || !orgId || orgId === 'demo') {
        setOverview((prev) => ({
          ...prev,
          limitations: prev.limitations.map((item) =>
            item.id === lim.id ? { ...item, status, reviewerNote: note ?? item.reviewerNote, reviewedAt: new Date().toISOString() } : item,
          ),
        }));
        onNotify('Status keluhan sistem diperbarui (Demo)', undefined, 'success');
        return;
      }
      const { error } = await reviewSystemLimitation({ orgId, limitationId: lim.id, status, reviewerNote: note });
      if (error) onNotify('Gagal memperbarui keluhan sistem', error.message, 'error');
      else {
        onNotify('Keluhan sistem diperbarui', undefined, 'success');
        await refreshPlans();
      }
    },
    [demoActive, onNotify, orgId, refreshPlans],
  );

  const checkWatchdog = useCallback(
    async (planId?: string) => {
      if (demoActive || !orgId || orgId === 'demo') return false;
      const { data } = await checkPlanWatchdog(orgId, planId);
      const stalled = Boolean((data as { stalled?: boolean } | null)?.stalled);
      if (stalled) await refreshPlans();
      return stalled;
    },
    [demoActive, orgId, refreshPlans],
  );

  const saveOrgAuditPolicy = useCallback(
    async (policyKey: string, policyValue: Record<string, unknown>, answerLabel?: string) => {
      if (demoActive || !orgId || orgId === 'demo') {
        onNotify('Aturan usaha disimpan (Demo)', answerLabel || policyKey, 'success');
        return true;
      }
      const { error } = await saveAuditPolicy(orgId, policyKey, policyValue, answerLabel);
      if (error) {
        onNotify('Gagal menyimpan aturan usaha', error.message, 'error');
        return false;
      }
      onNotify('Aturan usaha disimpan', answerLabel || 'Pindai ulang akan memakai aturan baru ini.', 'success');
      return true;
    },
    [demoActive, onNotify, orgId],
  );

  const savePlanClusterChoice = useCallback(
    async (
      planId: string,
      rootCauseKey: string,
      option: ClusterDecisionOption,
      ignoreReason?: string,
      directive?: string,
    ) => {
      if (demoActive || !orgId || orgId === 'demo') {
        setOverview((prev) => {
          const updatePlan = (p: AgentPlanRecord): AgentPlanRecord =>
            p.id === planId
              ? {
                  ...p,
                  clusterChoices: {
                    ...p.clusterChoices,
                    [rootCauseKey]: {
                      option,
                      ignoreReason: ignoreReason || null,
                      directive: directive || null,
                      updatedAt: new Date().toISOString(),
                    },
                  },
                }
              : p;
          return {
            ...prev,
            plans: prev.plans.map(updatePlan),
            activePlan: prev.activePlan ? updatePlan(prev.activePlan) : null,
          };
        });
        onNotify(`Pilihan ${option} disimpan (Demo)`, undefined, 'success');
        return true;
      }
      const { error } = await saveClusterChoice({
        orgId,
        planId,
        rootCauseKey,
        option,
        ignoreReason,
        directive,
      });
      if (error) {
        onNotify('Gagal menyimpan pilihan', error.message, 'error');
        return false;
      }
      onNotify(`Pilihan ${option} tersimpan`, undefined, 'success');
      await refreshPlans();
      return true;
    },
    [demoActive, onNotify, orgId, refreshPlans],
  );

  const runSafeClassABatch = useCallback(
    async (planId: string) => {
      await approveBatch(planId, undefined, 'A_otomatis_reversible');
      await runPlanExecution(planId, 'execute_batch');
    },
    [approveBatch, runPlanExecution],
  );

  return {
    overview,
    quotaInfo,
    scanning,
    synthesizing,
    executing,
    busyStepId,
    realtimeConnected,
    refreshPlans,
    runScan,
    snoozeActiveNotice,
    synthesizePlan,
    approveBatch,
    rejectStep,
    reviseStep,
    revisePlanVersion,
    runPlanExecution,
    runSafeClassABatch,
    undoStep,
    moveStepKanbanSafe,
    reviewLimitation,
    checkWatchdog,
    saveOrgAuditPolicy,
    savePlanClusterChoice,
  };
}
