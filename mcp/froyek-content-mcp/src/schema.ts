import crypto from 'node:crypto';
import { z } from 'zod';

export const DAILY_WIB_SLOTS = ['07:30', '11:30', '15:30', '18:30', '20:30'] as const;
export const STRICT_FILENAME_RE = /^([a-z0-9_]+)_(\d{3})_(\d)\.mp4$/;

export const OVERCLAIM_RULES = [
  { pattern: '\\bauto\\s*kaya\\b', bad: 'auto kaya', fix: 'margin proyek lebih terukur' },
  {
    pattern: '\\b100%\\s*otomatis\\s*tanpa\\s*cek\\b',
    bad: '100% otomatis tanpa cek',
    fix: 'dirapikan AI otomatis dengan persetujuan Anda',
  },
  {
    pattern: '\\bjaminan\\s*pasti\\s*untung\\b',
    bad: 'jaminan pasti untung',
    fix: 'membantu mencegah kebocoran biaya sejak awal',
  },
  {
    pattern: '\\banti\\s*rugi(\\s*selamanya)?\\b',
    bad: 'anti rugi selamanya',
    fix: 'lebih aman dari selisih RAB lapangan',
  },
] as const;

export const SidecarV1Schema = z.object({
  schema_version: z.literal('froyek.content.v1'),
  filename: z.string().regex(STRICT_FILENAME_RE, 'Wajib format slug_urutan3digit_klip.mp4'),
  wave: z.number().int().min(1).max(10).default(1),
  angle: z.string().min(3),
  title: z.string().min(5).max(160),
  duration_sec: z.number().min(5).max(180).default(34),
  cover_second: z.number().min(0).default(6),
  cover_headline: z.string().min(2).max(48),
  ui_card_metric: z.string().max(120).optional(),
  ui_card_sub: z.string().max(120).optional(),
  preferred_slot_wib: z.enum(DAILY_WIB_SLOTS).default('11:30'),
  beats: z.array(z.object({ sec: z.number().min(0), text: z.string().min(1) })).min(2),
  captions: z.object({
    tiktok: z.string().min(1).max(2200),
    youtube: z.string().min(1).max(100),
    instagram: z.string().min(1).max(2200),
    facebook: z.string().min(1).max(2200),
  }),
});

export function stripMarkdownFences(raw: string): string {
  const trimmed = String(raw || '').trim();
  const m = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return m ? m[1].trim() : trimmed;
}

export function validateSidecarPairText(rawText: string):
  | { ok: true; idempotencyKey: string; data: z.infer<typeof SidecarV1Schema> }
  | { ok: false; errors: string[] } {
  const clean = stripMarkdownFences(rawText);
  if (!clean) return { ok: false, errors: ['Isi JSON kosong.'] };

  let parsed: unknown;
  try {
    parsed = JSON.parse(clean);
  } catch (err) {
    return {
      ok: false,
      errors: [`JSON tidak valid: ${err instanceof Error ? err.message : 'syntax error'}`],
    };
  }

  const res = SidecarV1Schema.safeParse(parsed);
  if (!res.success) {
    return {
      ok: false,
      errors: res.error.issues.map((i) => `${i.path.join('.') || 'root'}: ${i.message}`),
    };
  }

  const d = res.data;
  const fullText = [
    d.title,
    d.cover_headline,
    ...d.beats.map((b) => b.text),
    ...Object.values(d.captions),
  ].join(' ');

  const overclaimHits = OVERCLAIM_RULES.filter((r) => new RegExp(r.pattern, 'i').test(fullText));
  if (overclaimHits.length > 0) {
    return {
      ok: false,
      errors: overclaimHits.map((h) => `Tertahan Guardrail Anti-Overclaim: "${h.bad}"`),
    };
  }

  const idempotencyKey = crypto.createHash('sha256').update(clean).digest('hex').slice(0, 16);
  return { ok: true, idempotencyKey, data: d };
}

export function buildWibSchedule(
  startDate: string,
  filenames: string[],
  slots: readonly string[] = DAILY_WIB_SLOTS,
) {
  const baseDate = new Date(`${startDate}T00:00:00Z`);
  return filenames.map((fn, idx) => {
    const dayOffset = Math.floor(idx / slots.length);
    const slotWib = slots[idx % slots.length];
    const date = new Date(baseDate.getTime() + dayOffset * 86_400_000).toISOString().slice(0, 10);
    const idempotencyKey = crypto
      .createHash('sha256')
      .update(`${date}|${slotWib}|${fn}`)
      .digest('hex')
      .slice(0, 32);
    return { date, slotWib, filename: fn, idempotencyKey };
  });
}

