import { z } from 'zod';

const decisionSchema = z.object({
  key: z.string().min(1).max(60),
  value: z.string().max(240),
  source: z.enum(['user', 'manager_ai', 'studio']),
  at: z.string().datetime(),
}).strict();

export const dealMemoryEnvelopeSchema = z.object({
  schemaVersion: z.literal('DealMemoryEnvelopeV1'),
  orgId: z.string().uuid(),
  dealId: z.string().uuid(),
  sessionId: z.string().uuid().nullable(),
  estimationId: z.string().uuid().nullable(),
  projectId: z.string().uuid().nullable(),
  revision: z.number().int().min(1),
  customer: z.object({
    displayName: z.string().max(120),
  }).strict(),
  brief: z.object({
    roomKind: z.enum(['kitchen', 'wardrobe', 'tv', 'study', 'vanity', 'house', 'other']),
    dimsMm: z.object({
      w: z.number().positive().finite().max(100_000),
      d: z.number().positive().finite().max(100_000),
      h: z.number().positive().finite().max(100_000),
    }).partial().strict().optional(),
    style: z.string().max(60).optional(),
    budgetRp: z.number().int().nonnegative().max(1_000_000_000_000).optional(),
  }).strict(),
  decisions: z.array(decisionSchema).max(40),
  lessons: z.array(z.string().max(320)).max(5),
  rollingSummary: z.string().max(680),
}).strict();

export type DealDecision = z.infer<typeof decisionSchema>;
export type DealMemoryEnvelope = z.infer<typeof dealMemoryEnvelopeSchema>;

const managerBaseSchema = {
  nonce: z.string().min(16),
  requestId: z.string().uuid(),
  dealId: z.string().uuid(),
};

export const managerQuerySchema = z.object({
  type: z.literal('FROYEK_3D_MANAGER_QUERY'),
  ...managerBaseSchema,
  query: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('get_context') }).strict(),
    z.object({ kind: z.literal('price_design'), design: z.unknown() }).strict(),
    z.object({ kind: z.literal('generate_design'), utterance: z.string().min(1).max(2000) }).strict(),
    z.object({ kind: z.literal('apply_design'), design: z.unknown(), baseRevision: z.number().int().min(0) }).strict(),
    z.object({ kind: z.literal('save_context'), envelope: dealMemoryEnvelopeSchema, expectedRevision: z.number().int().min(1) }).strict(),
  ]),
}).strict();

export const managerEventSchema = z.object({
  type: z.literal('FROYEK_3D_MANAGER_EVENT'),
  ...managerBaseSchema,
  event: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('context'), dealMemory: dealMemoryEnvelopeSchema }).strict(),
    z.object({
      kind: z.literal('price_result'),
      totalRp: z.number().int().nonnegative(),
      unpricedTags: z.array(z.string().max(120)).max(100),
    }).strict(),
    z.object({ kind: z.literal('design_preview'), design: z.unknown(), message: z.string().max(1000) }).strict(),
    z.object({ kind: z.literal('design_applied'), revision: z.number().int().min(1) }).strict(),
    z.object({ kind: z.literal('context_saved'), dealMemory: dealMemoryEnvelopeSchema, revision: z.number().int().min(1) }).strict(),
    z.object({ kind: z.literal('conflict'), currentRevision: z.number().int().min(1).optional(), message: z.string().max(300) }).strict(),
    z.object({
      kind: z.literal('render_ready'),
      imageDataUrl: z.string().max(12_000_000),
      driftScore: z.number().min(0).max(1),
    }).strict(),
    z.object({ kind: z.literal('error'), code: z.string().max(60), message: z.string().max(300) }).strict(),
  ]),
}).strict();

export type ManagerQuery = z.infer<typeof managerQuerySchema>;
export type ManagerEvent = z.infer<typeof managerEventSchema>;

export function mergeDecisions(prev: DealDecision[], next: DealDecision[]): DealDecision[] {
  const merged = new Map<string, DealDecision>();
  const choose = (current: DealDecision | undefined, candidate: DealDecision): DealDecision => {
    if (!current) return { ...candidate };
    if (current.source === 'user' && candidate.source === 'manager_ai') return { ...current };
    if (current.source === 'manager_ai' && candidate.source === 'user') return { ...candidate };
    return Date.parse(candidate.at) >= Date.parse(current.at) ? { ...candidate } : { ...current };
  };

  for (const decision of [...prev, ...next]) {
    merged.set(decision.key, choose(merged.get(decision.key), decision));
  }
  return [...merged.values()].map((decision) => ({ ...decision }));
}
