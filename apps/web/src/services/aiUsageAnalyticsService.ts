import { supabase } from '../lib/supabase';
import { extractInvokeErrorMessage } from '../lib/supabaseErrors';

export type AiUsageSummary = {
  totalCalls: number;
  successCalls: number;
  failedCalls: number;
  errorRatePct: number;
  totalPromptTokens: number;
  totalCompletionTokens: number;
  totalTokens: number;
  totalCostUsd: number;
  totalCostIdr: number;
  usdToIdrRate: number;
  freeCalls: number;
  paidCalls: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
};

export type OpenRouterAccountBalance = {
  configured: boolean;
  source?: string;
  keyHint?: string | null;
  label?: string | null;
  isFreeTier?: boolean | null;
  usageUsd?: number | null;
  usageDailyUsd?: number | null;
  limitUsd?: number | null;
  remainingUsd?: number | null;
  freeModelDailyRequests?: number | null;
  rateLimitRequests?: number;
  rateLimitInterval?: string;
  error?: string;
};

export type AiUsageOrgBreakdown = {
  orgId: string | null;
  orgName: string;
  calls: number;
  successCalls: number;
  failedCalls: number;
  totalTokens: number;
  costUsd: number;
  costIdr: number;
  freeCalls: number;
  paidCalls: number;
};

export type AiUsageModelBreakdown = {
  model: string;
  provider: string;
  isFree: boolean;
  calls: number;
  successCalls: number;
  failedCalls: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costUsd: number;
  costIdr: number;
  avgLatencyMs: number;
};

export type AiUsageDayBreakdown = {
  date: string;
  calls: number;
  successCalls: number;
  failedCalls: number;
  totalTokens: number;
  costUsd: number;
  costIdr: number;
};

export type AiUsageRecentLog = {
  id: string;
  createdAt: string;
  orgId: string | null;
  orgName: string;
  userId: string | null;
  provider: string;
  model: string;
  isFree: boolean;
  success: boolean;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costUsd: number;
  costIdr: number;
  latencyMs: number;
  errorMessage: string | null;
};

export type AiUsageAnalyticsReport = {
  ok: boolean;
  days: number;
  filterOrgId: string | null;
  generatedAt: string;
  summary: AiUsageSummary;
  openrouterAccount: OpenRouterAccountBalance;
  byOrg: AiUsageOrgBreakdown[];
  byModel: AiUsageModelBreakdown[];
  byDay: AiUsageDayBreakdown[];
  recentLogs: AiUsageRecentLog[];
};

export function formatUsd(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  if (safe === 0) return '$0.00';
  if (safe < 0.01) return `$${safe.toFixed(6)}`;
  return `$${safe.toFixed(4)}`;
}

export function formatIdr(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(Math.max(0, amount)) : 0;
  return `Rp ${safe.toLocaleString('id-ID')}`;
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = String(value ?? '');
  if (/[",\n\r]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

export function buildAiUsageCsv(report: AiUsageAnalyticsReport): string {
  const lines: string[] = [
    [
      'waktu',
      'organisasi',
      'org_id',
      'provider',
      'model',
      'tier',
      'status',
      'prompt_tokens',
      'completion_tokens',
      'total_tokens',
      'biaya_usd',
      'biaya_idr',
      'latensi_ms',
      'error',
    ].join(','),
  ];

  for (const row of report.recentLogs) {
    lines.push(
      [
        escapeCsvCell(row.createdAt),
        escapeCsvCell(row.orgName),
        escapeCsvCell(row.orgId ?? ''),
        escapeCsvCell(row.provider),
        escapeCsvCell(row.model),
        escapeCsvCell(row.isFree ? 'gratis' : 'berbayar'),
        escapeCsvCell(row.success ? 'sukses' : 'gagal'),
        row.promptTokens,
        row.completionTokens,
        row.totalTokens,
        row.costUsd,
        row.costIdr,
        row.latencyMs,
        escapeCsvCell(row.errorMessage ?? ''),
      ].join(','),
    );
  }
  return lines.join('\n');
}

export function normalizeAiUsageAnalyticsReport(raw: unknown): AiUsageAnalyticsReport {
  const p = (raw ?? {}) as Record<string, unknown>;
  const s = (p.summary ?? {}) as Record<string, unknown>;
  const oa = (p.openrouterAccount ?? {}) as Record<string, unknown>;

  return {
    ok: Boolean(p.ok),
    days: Number(p.days ?? 30) || 0,
    filterOrgId: typeof p.filterOrgId === 'string' ? p.filterOrgId : null,
    generatedAt: typeof p.generatedAt === 'string' ? p.generatedAt : new Date().toISOString(),
    summary: {
      totalCalls: Math.max(0, Number(s.totalCalls ?? 0) || 0),
      successCalls: Math.max(0, Number(s.successCalls ?? 0) || 0),
      failedCalls: Math.max(0, Number(s.failedCalls ?? 0) || 0),
      errorRatePct: Math.max(0, Number(s.errorRatePct ?? 0) || 0),
      totalPromptTokens: Math.max(0, Number(s.totalPromptTokens ?? 0) || 0),
      totalCompletionTokens: Math.max(0, Number(s.totalCompletionTokens ?? 0) || 0),
      totalTokens: Math.max(0, Number(s.totalTokens ?? 0) || 0),
      totalCostUsd: Math.max(0, Number(s.totalCostUsd ?? 0) || 0),
      totalCostIdr: Math.max(0, Number(s.totalCostIdr ?? 0) || 0),
      usdToIdrRate: Math.max(1, Number(s.usdToIdrRate ?? 16500) || 16500),
      freeCalls: Math.max(0, Number(s.freeCalls ?? 0) || 0),
      paidCalls: Math.max(0, Number(s.paidCalls ?? 0) || 0),
      avgLatencyMs: Math.max(0, Number(s.avgLatencyMs ?? 0) || 0),
      p95LatencyMs: Math.max(0, Number(s.p95LatencyMs ?? 0) || 0),
    },
    openrouterAccount: {
      configured: Boolean(oa.configured),
      source: typeof oa.source === 'string' ? oa.source : undefined,
      keyHint: typeof oa.keyHint === 'string' ? oa.keyHint : null,
      label: typeof oa.label === 'string' ? oa.label : null,
      isFreeTier: typeof oa.isFreeTier === 'boolean' ? oa.isFreeTier : null,
      usageUsd: typeof oa.usageUsd === 'number' ? oa.usageUsd : null,
      usageDailyUsd: typeof oa.usageDailyUsd === 'number' ? oa.usageDailyUsd : null,
      limitUsd: typeof oa.limitUsd === 'number' ? oa.limitUsd : null,
      remainingUsd: typeof oa.remainingUsd === 'number' ? oa.remainingUsd : null,
      freeModelDailyRequests:
        typeof oa.freeModelDailyRequests === 'number' ? oa.freeModelDailyRequests : null,
      rateLimitRequests:
        typeof oa.rateLimitRequests === 'number' ? oa.rateLimitRequests : undefined,
      rateLimitInterval:
        typeof oa.rateLimitInterval === 'string' ? oa.rateLimitInterval : undefined,
      error: typeof oa.error === 'string' ? oa.error : undefined,
    },
    byOrg: Array.isArray(p.byOrg) ? (p.byOrg as AiUsageOrgBreakdown[]) : [],
    byModel: Array.isArray(p.byModel) ? (p.byModel as AiUsageModelBreakdown[]) : [],
    byDay: Array.isArray(p.byDay) ? (p.byDay as AiUsageDayBreakdown[]) : [],
    recentLogs: Array.isArray(p.recentLogs) ? (p.recentLogs as AiUsageRecentLog[]) : [],
  };
}

export async function fetchSuperAdminAiUsageAnalytics(
  params?: { days?: number; orgId?: string | null; includeOpenRouterBalance?: boolean },
  invokeFn?: (
    fnName: string,
    opts: { body: Record<string, unknown> },
  ) => Promise<{ data: unknown; error: { message?: string } | null }>,
): Promise<AiUsageAnalyticsReport> {
  const invoker =
    invokeFn ??
    ((fnName: string, opts: { body: Record<string, unknown> }) =>
      supabase.functions.invoke(fnName, opts));

  const { data, error } = await invoker('planner-ai-proxy', {
    body: {
      action: 'usage_analytics',
      days: params?.days ?? 30,
      ...(params?.orgId ? { org_id: params.orgId } : {}),
      include_openrouter_balance: params?.includeOpenRouterBalance ?? true,
    },
  });

  if (error) {
    throw new Error(await extractInvokeErrorMessage(error, 'Gagal memuat analisa pemakaian AI.'));
  }
  const obj = (data ?? {}) as Record<string, unknown>;
  if (obj.error) {
    throw new Error(String(obj.error));
  }
  return normalizeAiUsageAnalyticsReport(obj);
}

export type ModelHealthCheckEntry = {
  model: string;
  ok: boolean;
  validJson: boolean;
  latencyMs: number;
  status: number;
  error: string | null;
};

export type ModelHealthCheckReport = {
  ok: boolean;
  allModelsFailed: boolean;
  healthyCount: number;
  totalChecked: number;
  checkedAt: string;
  results: ModelHealthCheckEntry[];
};

export async function runSuperAdminModelHealthCheck(
  invokeFn?: (
    fnName: string,
    opts: { body: Record<string, unknown> },
  ) => Promise<{ data: unknown; error: { message?: string } | null }>,
): Promise<ModelHealthCheckReport> {
  const invoker =
    invokeFn ??
    ((fnName: string, opts: { body: Record<string, unknown> }) =>
      supabase.functions.invoke(fnName, opts));

  const { data, error } = await invoker('planner-ai-proxy', {
    body: { action: 'health_check', provider: 'openrouter' },
  });
  if (error) {
    throw new Error(await extractInvokeErrorMessage(error, 'Gagal menjalankan cek kesehatan model AI.'));
  }
  const p = (data ?? {}) as Record<string, unknown>;
  if (p.error) {
    throw new Error(String(p.error));
  }
  const rawResults = Array.isArray(p.results) ? p.results : [];
  return {
    ok: Boolean(p.ok),
    allModelsFailed: Boolean(p.all_models_failed),
    healthyCount: Math.max(0, Number(p.healthy_count ?? 0) || 0),
    totalChecked: Math.max(0, Number(p.total_checked ?? rawResults.length) || 0),
    checkedAt: typeof p.checked_at === 'string' ? p.checked_at : new Date().toISOString(),
    results: rawResults.map((row) => {
      const r = (row ?? {}) as Record<string, unknown>;
      return {
        model: String(r.model ?? ''),
        ok: Boolean(r.ok),
        validJson: Boolean(r.valid_json),
        latencyMs: Math.max(0, Number(r.latency_ms ?? 0) || 0),
        status: Math.max(0, Number(r.status ?? 0) || 0),
        error: typeof r.error === 'string' && r.error ? r.error : null,
      };
    }),
  };
}
