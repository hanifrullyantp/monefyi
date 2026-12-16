import { buildIntentClassifierPrompt } from '@agent-core/intent/classifierPrompt';
import {
  extractJsonObjectFromText,
  validateIntentFrame,
  type IntentFrame,
} from '@agent-core/intent/schema';
import { DEFAULT_MODEL_FALLBACK_CHAIN } from '@agent-core/llmEngine';
import { supabase } from '@/lib/supabase';
import { reportAiIncident } from '@/services/aiErrorReportService';
import { loadPlatformFreeModelChain } from '@/services/kantorAiService';

export interface ClassifyIntentParams {
  message: string;
  pageLabel?: string | null;
  pageDomain?: string | null;
  recentTurns?: ReadonlyArray<{ role: 'user' | 'assistant'; text: string }>;
  orgId: string;
  sessionId?: string;
  demoActive: boolean;
}

export interface IntentClassifierStats {
  calls: number;
  ok: number;
  invalidJson: number;
  timeouts: number;
  latenciesMs: number[];
}

const stats: IntentClassifierStats = {
  calls: 0,
  ok: 0,
  invalidJson: 0,
  timeouts: 0,
  latenciesMs: [],
};

export function getIntentClassifierStats(): IntentClassifierStats {
  return {
    calls: stats.calls,
    ok: stats.ok,
    invalidJson: stats.invalidJson,
    timeouts: stats.timeouts,
    latenciesMs: [...stats.latenciesMs],
  };
}

export function resetIntentClassifierStats(): void {
  stats.calls = 0;
  stats.ok = 0;
  stats.invalidJson = 0;
  stats.timeouts = 0;
  stats.latenciesMs = [];
}

const PER_CALL_TIMEOUT_MS = 10_000;
const TOTAL_BUDGET_MS = 10_000;

export async function classifyIntent(params: ClassifyIntentParams): Promise<IntentFrame | null> {
  if (params.demoActive || !params.orgId || params.orgId === 'demo') {
    return null;
  }

  let rawChain: readonly string[] = DEFAULT_MODEL_FALLBACK_CHAIN;
  try {
    rawChain = await loadPlatformFreeModelChain();
  } catch {
    rawChain = DEFAULT_MODEL_FALLBACK_CHAIN;
  }

  const candidateModels = rawChain
    .map((m) => String(m ?? '').trim())
    .filter((m) => m.endsWith(':free'))
    .slice(0, 2);
  if (candidateModels.length === 0) {
    candidateModels.push(...DEFAULT_MODEL_FALLBACK_CHAIN.filter((m) => m.endsWith(':free')).slice(0, 2));
  }

  const { system, user } = buildIntentClassifierPrompt({
    message: params.message,
    pageLabel: params.pageLabel ?? null,
    pageDomain: params.pageDomain ?? null,
    recentTurns: params.recentTurns,
  });

  const startedAt = Date.now();
  const deadlineAt = startedAt + TOTAL_BUDGET_MS;
  let lastErrorMsg = '';
  let sawTimeout = false;

  for (const model of candidateModels) {
    const remaining = deadlineAt - Date.now();
    if (remaining <= 400) {
      sawTimeout = true;
      lastErrorMsg ||= 'Batas waktu total klasifikasi niat terlampaui';
      break;
    }

    const callTimeoutMs = Math.min(PER_CALL_TIMEOUT_MS, remaining);
    const callT0 = Date.now();
    stats.calls += 1;

    try {
      const invokePromise = supabase.functions.invoke('planner-ai-proxy', {
        body: {
          action: 'chat',
          provider: 'openrouter',
          org_id: params.orgId,
          model,
          temperature: 0,
          maxTokens: 900,
          json: true,
          systemPrompt: system,
          messages: [{ role: 'user', content: user }],
        },
      });
      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('INTENT_CLASSIFY_TIMEOUT')), callTimeoutMs);
      });

      const { data, error } = await Promise.race([invokePromise, timeoutPromise]);
      stats.latenciesMs.push(Date.now() - callT0);

      const payload = (data ?? {}) as { ok?: boolean; text?: string; error?: string };
      if (!error && payload.ok && payload.text) {
        const rawObj = extractJsonObjectFromText(payload.text);
        if (rawObj) {
          const validated = validateIntentFrame(rawObj, params.message);
          if (validated.ok && validated.frame) {
            stats.ok += 1;
            return validated.frame;
          }
          stats.invalidJson += 1;
          lastErrorMsg = `Skema IntentFrame tidak valid (${validated.problems.join(', ')})`;
          continue;
        }
        stats.invalidJson += 1;
        lastErrorMsg = `Respon model ${model} bukan JSON valid`;
        continue;
      }

      lastErrorMsg = error?.message || payload.error || `Model ${model} gagal merespons`;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Klasifikasi niat gagal';
      stats.latenciesMs.push(Date.now() - callT0);
      if (msg.includes('TIMEOUT')) {
        stats.timeouts += 1;
        sawTimeout = true;
        lastErrorMsg = `Timeout ${callTimeoutMs}ms pada model ${model}`;
      } else {
        lastErrorMsg = msg.slice(0, 180);
      }
    }
  }

  reportAiIncident({
    orgId: params.orgId,
    sessionId: params.sessionId,
    kind: 'gagal_eksekusi',
    severity: 'warning',
    errorCode: sawTimeout ? 'INTENT_CLASSIFY_TIMEOUT' : 'INTENT_CLASSIFY_FAILED',
    title: 'Klasifikasi niat Chat AI gagal atau timeout (beralih ke jalur lokal)',
    detail: (lastErrorMsg || 'Klasifier tidak mengembalikan IntentFrame valid').slice(0, 240),
    userPrompt: params.message,
    recoveryStatus: 'aman_dicegah',
  });

  return null;
}
