import { structuredError, type StructuredError } from '../../packages/domain/src/errors.ts';
import { getAgentSpec, specForSop, type AgentId } from './agentSpec.ts';
import { roleRank, startRun, transition, type FlowRun, type ToolOutcome } from './flow.ts';
import { checkProfilePrerequisites, type ProfileQuestion } from './profileBootstrap.ts';
import type { CompanyProfile } from './profileCore.ts';
import { TOOLS, type ToolDef } from './registry.ts';
import {
  admitRun,
  decideActionStatus,
  explainAction,
  resolveToolRiskAndAmount,
  routeRequest,
  type ActionRisk,
  type ActionStatus,
  type Autonomy,
  type ModelTier,
} from './runtime.ts';
import type { SopDefinition } from './sopSchema.ts';

const FORBIDDEN_ARG_KEYS = new Set(['org_id', 'user_id', 'role']);

export const MODEL_BY_TIER: Record<ModelTier, string> = {
  rendah: 'gemini-2.5-flash-lite',
  menengah: 'gemini-2.5-flash',
  tinggi: 'gemini-2.5-pro',
};

export function modelForTier(tier: ModelTier): string {
  return MODEL_BY_TIER[tier];
}

export function routeTiered(input: {
  text: string;
  failures: number;
  risk: ActionRisk;
  confidenceOverride?: number;
}): {
  sopId: string | null;
  agentId: AgentId;
  confidence: number;
  tier: ModelTier;
  modelHint: string;
  escalate: boolean;
} {
  const base = routeRequest(input.text, input.failures, input.risk);
  const confidence =
    typeof input.confidenceOverride === 'number' && Number.isFinite(input.confidenceOverride)
      ? Math.max(0, Math.min(1, input.confidenceOverride))
      : base.confidence;
  const escalate = input.failures >= 2 || confidence < 0.6 || input.risk === 'critical';
  const tier: ModelTier = escalate ? 'tinggi' : confidence >= 0.8 ? 'rendah' : 'menengah';
  const spec = base.sopId ? specForSop(base.sopId) : getAgentSpec('manager');
  return {
    sopId: base.sopId,
    agentId: spec.id,
    confidence,
    tier,
    modelHint: modelForTier(tier),
    escalate,
  };
}

export function validateToolArgs(
  toolDef: ToolDef,
  args: unknown,
): { ok: true; sanitized: Record<string, unknown> } | { ok: false; error: StructuredError } {
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    return {
      ok: false,
      error: structuredError('argumen_tidak_valid', `Argumen untuk ${toolDef.name} harus berupa objek.`, []),
    };
  }
  const input = args as Record<string, unknown>;
  for (const key of Object.keys(input)) {
    if (FORBIDDEN_ARG_KEYS.has(key)) {
      return {
        ok: false,
        error: structuredError('bukan_argumen_agen', `Jangan kirim ${key}; server mengisi identitas tenant.`, []),
      };
    }
    if (!toolDef.args.some((arg) => arg.name === key)) {
      return {
        ok: false,
        error: structuredError(
          'argumen_tidak_dikenal',
          `Argumen ${key} tidak terdaftar pada ${toolDef.name}.`,
          toolDef.args.map((a) => a.name),
        ),
      };
    }
  }

  const sanitized: Record<string, unknown> = {};
  for (const spec of toolDef.args) {
    const val = input[spec.name];
    if (val === undefined || val === null || val === '') {
      if (spec.required) {
        return {
          ok: false,
          error: structuredError('argumen_wajib', `Argumen ${spec.name} wajib diisi untuk ${toolDef.name}.`, [spec.name]),
        };
      }
      continue;
    }
    if (spec.type === 'integer') {
      if (typeof val !== 'number' || !Number.isInteger(val)) {
        return {
          ok: false,
          error: structuredError('argumen_tipe_salah', `${spec.name} harus berupa bilangan bulat.`, []),
        };
      }
    } else if (typeof val !== 'string') {
      return {
        ok: false,
        error: structuredError('argumen_tipe_salah', `${spec.name} harus berupa teks.`, []),
      };
    }
    if (spec.enum && !spec.enum.includes(String(val))) {
      return {
        ok: false,
        error: structuredError(
          'argumen_di_luar_pilihan',
          `${spec.name} harus salah satu dari pilihan valid.`,
          spec.enum,
        ),
      };
    }
    sanitized[spec.name] = val;
  }

  return { ok: true, sanitized };
}

export type EvidenceRef = {
  table: string;
  id: string;
};

export type StepTrace = {
  iteration: number;
  stepId: string;
  tool: string;
  outcome: ToolOutcome | 'awaiting_approval';
  actionStatus: ActionStatus;
  tier: ModelTier;
  tokens: number;
  costIdr: number;
  evidenceRefs: EvidenceRef[];
  explanation: string;
};

export type LoopTelemetry = {
  runId: string;
  sopId: string;
  agentId: AgentId;
  stepId: string;
  tier: ModelTier;
  model: string;
  promptTokens: number;
  completionTokens: number;
  costIdr: number;
  success: boolean;
  errorCode?: string;
};

export type LoopExecutorResult = {
  outcome: ToolOutcome;
  evidenceRefs?: EvidenceRef[];
  tokens?: number;
  costIdr?: number;
  output?: Record<string, unknown>;
};

export type PendingApproval = {
  stepId: string;
  tool: string;
  args: Record<string, unknown>;
  explanation: string;
  evidenceRefs: EvidenceRef[];
};

export type RunSopLoopResult =
  | {
      ok: true;
      status: 'done' | 'awaiting_approval';
      sopId: string;
      agentId: AgentId;
      run: FlowRun;
      trace: StepTrace[];
      pendingApproval: PendingApproval | null;
      totalTokens: number;
      totalCostIdr: number;
    }
  | {
      ok: false;
      error: StructuredError;
      nextQuestion?: ProfileQuestion | null;
      sopId: string;
      agentId: AgentId;
      run: FlowRun | null;
      trace: StepTrace[];
      totalTokens: number;
      totalCostIdr: number;
    };

export async function runSopLoop(input: {
  runId: string;
  sop: SopDefinition;
  role: string;
  autonomy: Autonomy;
  killSwitch: boolean;
  planType: string;
  usedRuns: number;
  usedTokens: number;
  approvalLimitRupiah: number;
  dailyCapRupiah?: number | null;
  dailyUsedRupiah?: number;
  gatePassed?: boolean;
  tier?: ModelTier;
  profile?: CompanyProfile | null;
  enforceProfile?: boolean;
  parameters?: Record<string, unknown>;
  stepArgs?: Record<string, Record<string, unknown>>;
  maxIterations?: number;
  now: number;
  executor: (
    tool: string,
    args: Record<string, unknown>,
    ctx: { run: FlowRun; stepId: string; tier: ModelTier },
  ) => Promise<LoopExecutorResult>;
  onTelemetry?: (event: LoopTelemetry) => void | Promise<void>;
}): Promise<RunSopLoopResult> {
  const spec = specForSop(input.sop.id);
  const tier = input.tier ?? 'rendah';
  const model = modelForTier(tier);
  const maxIterations = Math.min(8, Math.max(1, input.maxIterations ?? 8));
  const trace: StepTrace[] = [];
  let totalTokens = 0;
  let totalCostIdr = 0;

  const initialAdmit = admitRun({
    killSwitch: input.killSwitch,
    planType: input.planType,
    usedRuns: input.usedRuns,
    usedTokens: input.usedTokens,
    iteration: 1,
    tokens: 0,
    costIdr: 0,
  });
  if (!initialAdmit.ok) {
    return {
      ok: false,
      error: initialAdmit.error,
      sopId: input.sop.id,
      agentId: spec.id,
      run: null,
      trace,
      totalTokens,
      totalCostIdr,
    };
  }

  let resolvedParameters = input.parameters;
  if (input.enforceProfile === true || input.profile === null) {
    const prereq = checkProfilePrerequisites(input.sop, input.profile ?? null);
    if (!prereq.ok) {
      return {
        ok: false,
        error: prereq.error,
        nextQuestion: prereq.nextQuestion,
        sopId: input.sop.id,
        agentId: spec.id,
        run: null,
        trace,
        totalTokens,
        totalCostIdr,
      };
    }
    resolvedParameters = { ...prereq.parameters, ...(input.parameters ?? {}) };
  }

  const started = startRun(input.sop, {
    id: input.runId,
    now: input.now,
    role: input.role,
    parameters: resolvedParameters,
  });
  if (!started.ok) {
    return {
      ok: false,
      error: started.error,
      sopId: input.sop.id,
      agentId: spec.id,
      run: null,
      trace,
      totalTokens,
      totalCostIdr,
    };
  }

  let run = started.run;
  let iteration = 0;

  while (run.status === 'active') {
    iteration += 1;
    const step = input.sop.steps.find((s) => s.id === run.currentStep);
    if (!step) {
      return {
        ok: false,
        error: structuredError('langkah_rusak', 'Langkah SOP tidak ditemukan.', []),
        sopId: input.sop.id,
        agentId: spec.id,
        run,
        trace,
        totalTokens,
        totalCostIdr,
      };
    }
    if (step.terminal) {
      break;
    }

    const admit = admitRun({
      killSwitch: input.killSwitch,
      planType: input.planType,
      usedRuns: input.usedRuns,
      usedTokens: input.usedTokens + totalTokens,
      iteration: iteration <= maxIterations ? iteration : 99,
      tokens: totalTokens,
      costIdr: totalCostIdr,
    });
    if (!admit.ok) {
      return {
        ok: false,
        error: admit.error,
        sopId: input.sop.id,
        agentId: spec.id,
        run,
        trace,
        totalTokens,
        totalCostIdr,
      };
    }

    if (roleRank(input.role) < roleRank(step.minRole)) {
      return {
        ok: false,
        error: structuredError('di_luar_wewenang', `Peran ${input.role} tidak boleh menjalankan ${step.id}.`, []),
        sopId: input.sop.id,
        agentId: spec.id,
        run,
        trace,
        totalTokens,
        totalCostIdr,
      };
    }

    const toolName = step.tools[0];
    const toolDef = TOOLS.find((t) => t.name === toolName) ?? null;
    const rawArgs = input.stepArgs?.[step.id] ?? input.stepArgs?.[toolName] ?? {};
    let sanitizedArgs: Record<string, unknown> = {};
    if (toolDef) {
      const validated = validateToolArgs(toolDef, rawArgs);
      if (!validated.ok) {
        return {
          ok: false,
          error: validated.error,
          sopId: input.sop.id,
          agentId: spec.id,
          run,
          trace,
          totalTokens,
          totalCostIdr,
        };
      }
      sanitizedArgs = validated.sanitized;
    } else {
      if (!rawArgs || typeof rawArgs !== 'object' || Array.isArray(rawArgs)) {
        return {
          ok: false,
          error: structuredError('argumen_tidak_valid', `Argumen untuk ${toolName} harus berupa objek.`, []),
          sopId: input.sop.id,
          agentId: spec.id,
          run,
          trace,
          totalTokens,
          totalCostIdr,
        };
      }
      for (const key of Object.keys(rawArgs)) {
        if (FORBIDDEN_ARG_KEYS.has(key)) {
          return {
            ok: false,
            error: structuredError('bukan_argumen_agen', `Jangan kirim ${key}; server mengisi identitas tenant.`, []),
            sopId: input.sop.id,
            agentId: spec.id,
            run,
            trace,
            totalTokens,
            totalCostIdr,
          };
        }
      }
      sanitizedArgs = { ...rawArgs };
    }

    const resolved = resolveToolRiskAndAmount(input.sop.id, toolName, sanitizedArgs);
    const actionStatus = decideActionStatus(
      input.autonomy,
      resolved.risk,
      resolved.amount,
      input.approvalLimitRupiah,
      Boolean(input.gatePassed),
      {
        actionKey: resolved.actionKey,
        dailyCapRupiah: input.dailyCapRupiah ?? null,
        dailyUsedRupiah: input.dailyUsedRupiah ?? 0,
      },
    );
    const policyKey = input.dailyCapRupiah != null ? `autonomy:${input.sop.id}:${input.autonomy}` : null;
    const explanation = explainAction({ sopId: input.sop.id, sopStep: step.id, policyKey });

    // Mutasi atau langkah yang butuh approval berstatus draft berhenti menunggu persetujuan pemilik
    if (actionStatus === 'draft' && (step.approval || toolDef?.risk === 'commit' || toolName.startsWith('commit_'))) {
      const priorEvidence = trace.flatMap((t) => t.evidenceRefs);
      trace.push({
        iteration,
        stepId: step.id,
        tool: toolName,
        outcome: 'awaiting_approval',
        actionStatus,
        tier,
        tokens: 0,
        costIdr: 0,
        evidenceRefs: priorEvidence,
        explanation,
      });
      await input.onTelemetry?.({
        runId: input.runId,
        sopId: input.sop.id,
        agentId: spec.id,
        stepId: step.id,
        tier,
        model,
        promptTokens: 0,
        completionTokens: 0,
        costIdr: 0,
        success: true,
      });
      return {
        ok: true,
        status: 'awaiting_approval',
        sopId: input.sop.id,
        agentId: spec.id,
        run,
        trace,
        pendingApproval: {
          stepId: step.id,
          tool: toolName,
          args: sanitizedArgs,
          explanation,
          evidenceRefs: priorEvidence,
        },
        totalTokens,
        totalCostIdr,
      };
    }

    const execResult = await input.executor(toolName, sanitizedArgs, {
      run,
      stepId: step.id,
      tier,
    });
    const stepTokens = execResult.tokens ?? 32;
    const stepCost = execResult.costIdr ?? 0;
    totalTokens += stepTokens;
    totalCostIdr += stepCost;

    const evidenceRefs = execResult.evidenceRefs ?? [];
    trace.push({
      iteration,
      stepId: step.id,
      tool: toolName,
      outcome: execResult.outcome,
      actionStatus,
      tier,
      tokens: stepTokens,
      costIdr: stepCost,
      evidenceRefs,
      explanation,
    });

    await input.onTelemetry?.({
      runId: input.runId,
      sopId: input.sop.id,
      agentId: spec.id,
      stepId: step.id,
      tier,
      model,
      promptTokens: Math.round(stepTokens * 0.65),
      completionTokens: stepTokens - Math.round(stepTokens * 0.65),
      costIdr: stepCost,
      success: execResult.outcome === 'success',
    });

    const nextFlow = transition(input.sop, run, {
      tool: toolName,
      outcome: execResult.outcome,
      role: input.role,
      now: input.now,
    });
    if (!nextFlow.ok) {
      return {
        ok: false,
        error: nextFlow.error,
        sopId: input.sop.id,
        agentId: spec.id,
        run: nextFlow.run ?? run,
        trace,
        totalTokens,
        totalCostIdr,
      };
    }
    run = nextFlow.run;
  }

  return {
    ok: true,
    status: 'done',
    sopId: input.sop.id,
    agentId: spec.id,
    run,
    trace,
    pendingApproval: null,
    totalTokens,
    totalCostIdr,
  };
}
