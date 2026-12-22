import { buildAutoImportUrl } from '../lib/autoImport';
import { parseFroyekDsl, parseSceneV2 } from '../kernel';
import { parseHouseSceneV1 } from '../architecture/contract';
import { validateDesignPayload } from './designValidator';
import {
  compileFroyekFurnitureToProjectData,
  getFroyekFurnitureIssues,
  isFroyekFurnitureCandidate,
} from './froyekFurnitureCompiler';

export type StudioLinkKind = 'house_scene' | 'kernel_scene' | 'froyek_furniture';

export interface StudioLinkInput {
  design?: Record<string, unknown> | string;
  scene?: Record<string, unknown> | string;
  furniture?: Record<string, unknown> | string;
  dsl?: string;
}

export interface StudioLinkResult {
  ok: boolean;
  kind?: StudioLinkKind;
  errors: string[];
  jsonText?: string;
  jsonBytes?: number;
  openUrl?: string;
}

export const STUDIO_PUBLIC_URL = 'https://3d.froyek.com';

function asObject(raw: unknown): Record<string, unknown> | null {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>;
  if (typeof raw !== 'string') return null;
  const text = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function compileFurnitureErrors(raw: Record<string, unknown>): string[] {
  const issues = getFroyekFurnitureIssues(raw);
  if (issues.length > 0) return issues;
  if (!isFroyekFurnitureCandidate(raw)) return ['Format bukan FroyekFurnitureV1/V2 (periksa schemaVersion dan units[]).'];
  try {
    compileFroyekFurnitureToProjectData(raw);
    return [];
  } catch (e) {
    const err = e as Error & { errors?: string[] };
    return Array.isArray(err.errors) && err.errors.length > 0 ? err.errors : [err.message];
  }
}

/**
 * Membuat tautan satu-klik ke 3d.froyek.com (`?import=auto#froyek_lz=...`) yang
 * langsung memuat JSON hasil generate AI (HouseSceneV1, FroyekSceneV2, atau FroyekFurniture).
 */
export function buildStudioLink(baseUrl: string | undefined, input: StudioLinkInput): StudioLinkResult {
  const base = (baseUrl || STUDIO_PUBLIC_URL).trim() || STUDIO_PUBLIC_URL;

  if (typeof input.dsl === 'string' && input.dsl.trim()) {
    const { scene, errors } = parseFroyekDsl(input.dsl);
    if (!scene || errors.length > 0) {
      return { ok: false, kind: 'kernel_scene', errors: errors.length > 0 ? errors : ['DSL tidak menghasilkan scene.'] };
    }
    const jsonText = JSON.stringify(scene);
    return {
      ok: true,
      kind: 'kernel_scene',
      errors: [],
      jsonText,
      jsonBytes: Buffer.byteLength(jsonText, 'utf8'),
      openUrl: buildAutoImportUrl(base, jsonText),
    };
  }

  if (input.scene !== undefined) {
    const obj = asObject(input.scene);
    if (!obj) return { ok: false, kind: 'kernel_scene', errors: ['scene harus berupa objek JSON FroyekSceneV2.'] };
    const parsed = parseSceneV2(obj);
    if (!parsed.scene) return { ok: false, kind: 'kernel_scene', errors: parsed.errors };
    const jsonText = JSON.stringify(parsed.scene);
    return {
      ok: true,
      kind: 'kernel_scene',
      errors: [],
      jsonText,
      jsonBytes: Buffer.byteLength(jsonText, 'utf8'),
      openUrl: buildAutoImportUrl(base, jsonText),
    };
  }

  if (input.furniture !== undefined) {
    const obj = asObject(input.furniture);
    if (!obj) return { ok: false, kind: 'froyek_furniture', errors: ['furniture harus berupa objek JSON FroyekFurnitureV1/V2.'] };
    const errors = compileFurnitureErrors(obj);
    if (errors.length > 0) return { ok: false, kind: 'froyek_furniture', errors };
    const jsonText = JSON.stringify(obj);
    return {
      ok: true,
      kind: 'froyek_furniture',
      errors: [],
      jsonText,
      jsonBytes: Buffer.byteLength(jsonText, 'utf8'),
      openUrl: buildAutoImportUrl(base, jsonText),
    };
  }

  if (input.design !== undefined) {
    const obj = asObject(input.design);
    if (!obj) return { ok: false, kind: 'house_scene', errors: ['design harus berupa objek JSON HouseSceneV1.'] };
    const compiled = parseHouseSceneV1(obj);
    if (compiled) {
      const jsonText = JSON.stringify(compiled);
      return {
        ok: true,
        kind: 'house_scene',
        errors: [],
        jsonText,
        jsonBytes: Buffer.byteLength(jsonText, 'utf8'),
        openUrl: buildAutoImportUrl(base, jsonText),
      };
    }
    const res = validateDesignPayload(obj);
    if (!res.valid || !res.compiledScene) {
      return {
        ok: false,
        kind: 'house_scene',
        errors: res.errors.length > 0 ? res.errors.map((e) => `${e.path}: ${e.message}`) : ['Desain belum valid.'],
      };
    }
    const jsonText = JSON.stringify(res.compiledScene);
    return {
      ok: true,
      kind: 'house_scene',
      errors: [],
      jsonText,
      jsonBytes: Buffer.byteLength(jsonText, 'utf8'),
      openUrl: buildAutoImportUrl(base, jsonText),
    };
  }

  return {
    ok: false,
    errors: ['Sertakan salah satu: "design" (HouseSceneV1), "scene" (FroyekSceneV2), "furniture" (FroyekFurnitureV1/V2), atau "dsl" (FroyekDSL .f3d).'],
  };
}
