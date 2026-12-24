import { isDemoOrgId } from '../../lib/demo/demoMode';
import { loadAiLessons, selectRelevantAiLessons } from '../../lib/chat/aiLessons';
import { buildRollingSummary } from '../agentChatSessionService';
import { supabase } from '../../lib/supabase';
import { dealMemoryEnvelopeSchema, type DealMemoryEnvelope } from './managerContract';

type QueryResult<T = unknown> = Promise<{ data: T; error: { message?: string; context?: { json?: () => Promise<unknown> } } | null }>;
type QueryBuilder = {
  select: (columns: string) => QueryBuilder;
  eq: (column: string, value: unknown) => QueryBuilder;
  order?: (column: string, options?: { ascending?: boolean }) => QueryBuilder;
  limit?: (count: number) => QueryBuilder;
  maybeSingle: () => QueryResult;
  insert: (values: Record<string, unknown>) => QueryBuilder;
  update: (values: Record<string, unknown>) => QueryBuilder;
};
type DealClient = { from: (table: string) => QueryBuilder; functions: { invoke: (name: string, options: { body: Record<string, unknown> }) => QueryResult } };

export type DealMemoryResult = { envelope: DealMemoryEnvelope; demo: boolean };
export type SaveDealResult =
  | { ok: true; envelope: DealMemoryEnvelope }
  | { ok: false; conflict: true; currentRevision?: number };

export type StudioHandoffSessionBinding = {
  session: string;
  targetOrigin: string;
};

const DEMO_DEAL_ID = '00000000-0000-4000-8000-000000000099';
const DEMO_ORG_UUID = '00000000-0000-4000-8000-000000000098';

function isDemo(orgId: string, options?: { demo?: boolean }): boolean {
  return Boolean(options?.demo) || isDemoOrgId(orgId) || orgId.startsWith('demo-');
}

function errorOrThrow(error: { message?: string } | null): void {
  if (error) throw new Error(error.message || 'Deal memory request failed');
}

function demoEnvelope(): DealMemoryEnvelope {
  return {
    schemaVersion: 'DealMemoryEnvelopeV1', orgId: DEMO_ORG_UUID, dealId: DEMO_DEAL_ID,
    sessionId: null, estimationId: null, projectId: null, revision: 1,
    customer: { displayName: '' }, brief: { roomKind: 'other' }, decisions: [], lessons: [], rollingSummary: '',
  };
}

function toEnvelope(row: Record<string, unknown>): DealMemoryEnvelope {
  const parsed = dealMemoryEnvelopeSchema.safeParse(row.envelope);
  if (!parsed.success) throw new Error('Stored deal memory has an invalid envelope');
  return parsed.data;
}

export async function loadOrCreateDeal(
  orgId: string,
  estimationId: string | null = null,
  options?: { demo?: boolean; client?: DealClient; queryText?: string },
): Promise<DealMemoryResult> {
  if (isDemo(orgId, options)) return { envelope: demoEnvelope(), demo: true };
  const client = options?.client ?? (supabase as unknown as DealClient);
  const existing = await client.from('planner_deal_contexts').select('id, org_id, envelope, revision').eq('org_id', orgId).eq('estimation_id', estimationId).maybeSingle();
  errorOrThrow(existing.error);
  if (existing.data) return { envelope: toEnvelope(existing.data as Record<string, unknown>), demo: false };

  const dealId = crypto.randomUUID();
  const lessons = selectRelevantAiLessons(loadAiLessons(orgId), options?.queryText ?? '', 5).map((lesson) => lesson.rule);
  const envelope = dealMemoryEnvelopeSchema.parse({
    schemaVersion: 'DealMemoryEnvelopeV1', orgId, dealId, sessionId: null, estimationId, projectId: null, revision: 1,
    customer: { displayName: '' }, brief: { roomKind: 'other' }, decisions: [], lessons,
    rollingSummary: buildRollingSummary([], ''),
  });
  const inserted = await client.from('planner_deal_contexts').insert({ org_id: orgId, estimation_id: estimationId, envelope, revision: 1 }).select('id, org_id, envelope, revision').maybeSingle();
  errorOrThrow(inserted.error);
  return { envelope: inserted.data ? toEnvelope(inserted.data as Record<string, unknown>) : envelope, demo: false };
}

export async function saveDeal(
  orgId: string,
  dealId: string,
  envelope: DealMemoryEnvelope,
  expectedRevision: number,
  options?: { demo?: boolean; client?: DealClient },
): Promise<SaveDealResult> {
  if (isDemo(orgId, options)) return { ok: true, envelope: { ...envelope, revision: expectedRevision + 1 } };
  const client = options?.client ?? (supabase as unknown as DealClient);
  const next = dealMemoryEnvelopeSchema.parse({ ...envelope, orgId, dealId, revision: expectedRevision + 1 });
  const result = await client.from('planner_deal_contexts').update({ envelope: next, revision: expectedRevision + 1 }).eq('id', dealId).eq('org_id', orgId).eq('revision', expectedRevision).select('envelope, revision').maybeSingle();
  errorOrThrow(result.error);
  if (!result.data) return { ok: false, conflict: true };
  return { ok: true, envelope: toEnvelope(result.data as Record<string, unknown>) };
}

export async function saveDealWithHandoffSession(
  binding: StudioHandoffSessionBinding,
  orgId: string,
  dealId: string,
  envelope: DealMemoryEnvelope,
  expectedRevision: number,
  options?: { client?: DealClient },
): Promise<SaveDealResult> {
  const next = dealMemoryEnvelopeSchema.parse({ ...envelope, orgId, dealId, revision: expectedRevision + 1 });
  const client = options?.client ?? (supabase as unknown as DealClient);
  const result = await client.functions.invoke('studio-handoff', {
    body: {
      action: 'save_context',
      session: binding.session,
      targetOrigin: binding.targetOrigin,
      envelope: next,
      expectedRevision,
    },
  });
  let data = result.data as { envelope?: unknown; revision?: unknown; currentRevision?: unknown; error?: unknown } | null;
  const errorMessage = result.error?.message ?? '';
  if (!data && result.error?.context?.json) {
    try { data = await result.error.context.json() as typeof data; } catch { /* Supabase error bodies are optional. */ }
  }
  if (data?.error === 'REVISION_CONFLICT' || data?.error === 'HANDOFF_REVISION_CONFLICT' || errorMessage.includes('REVISION_CONFLICT')) {
    return { ok: false, conflict: true, currentRevision: typeof data?.currentRevision === 'number' ? data.currentRevision : undefined };
  }
  errorOrThrow(result.error);
  if (!data || typeof data.revision !== 'number') throw new Error('Studio handoff save returned an invalid response');
  return { ok: true, envelope: dealMemoryEnvelopeSchema.parse(data.envelope) };
}

export async function createStudioHandoff(
  orgId: string,
  dealId: string,
  options?: { demo?: boolean; client?: DealClient; targetOrigin?: string },
): Promise<{ code: string; targetOrigin: string } | { demo: true; code: null; targetOrigin: null }> {
  if (isDemo(orgId, options)) return { demo: true, code: null, targetOrigin: null };
  const client = options?.client ?? (supabase as unknown as DealClient);
  const targetOrigin = options?.targetOrigin ?? 'https://3d.froyek.com';
  const result = await client.functions.invoke('studio-handoff', { body: { action: 'create', orgId, dealId, targetOrigin } });
  errorOrThrow(result.error);
  const data = result.data as { code?: string } | null;
  if (!data?.code) throw new Error('Studio handoff did not return a code');
  return { code: data.code, targetOrigin };
}
