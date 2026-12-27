import { z } from 'zod';
import { COUNTERTOP_TYPES, HANDLE_TYPES } from './constants';

const color = z.string().regex(/^#[\da-f]{6}$/i);

export const modelPresetSchema = z.object({
  name: z.string().trim().min(1).max(80),
  desc: z.string().trim().max(240).default(''),
  doorMaterial: z.enum(['HPL', 'Duco', 'PVC', 'ACP', 'Solid Wood', 'Glass']),
  doorColor: color,
  bodyFollowsDoor: z.boolean(),
  bodyColor: color,
  countertop: z.enum(Object.keys(COUNTERTOP_TYPES) as (keyof typeof COUNTERTOP_TYPES)[]),
  handleType: z.enum(Object.keys(HANDLE_TYPES) as (keyof typeof HANDLE_TYPES)[]),
  handleColor: color,
  led: z.boolean(),
  arrangement: z.enum(['balanced', 'drawers', 'doors']),
});

export type ModelPreset = z.infer<typeof modelPresetSchema>;

export function parseModelPreset(value: unknown): ModelPreset {
  const parsed = modelPresetSchema.safeParse(value);
  if (!parsed.success) throw new Error(`Model Preset tidak valid: ${parsed.error.issues.map((issue) => issue.path.join('.') || 'JSON').join(', ')}.`);
  return parsed.data;
}

export async function requestModelPreset(utterance: string): Promise<ModelPreset> {
  const response = await fetch('/api/3d/ai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ domain: 'kitchen_preset', utterance }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || 'Gateway AI tidak menjawab.');
  return parseModelPreset(data.preset);
}
