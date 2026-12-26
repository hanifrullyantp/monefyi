import {
  validateArchitecturalDesign,
  type DesignScoreBreakdown,
  type DesignViolation,
  type ValidationRuleOverrides,
} from '../architecture/floorPlanSolver';
import { parseJsonLoose, stripJsonText, type HouseSceneV1 } from '../architecture/contract';
import {
  aiDesignInputSchema,
  compileDesignJsonToHouseScene,
  prepareHouseSceneForDesignPayload,
  DEFAULT_SITE_KDB_LIMIT,
  DEFAULT_SITE_SETBACK_FRONT_M,
  MAX_DESIGN_PAYLOAD_BYTES,
} from './designSchema';

export interface McpValidationIssue {
  code: string;
  path: string;
  severity: 'error' | 'warning';
  message: string;
}

export interface ValidateDesignOutput {
  valid: boolean;
  errors: McpValidationIssue[];
  warnings: McpValidationIssue[];
  scores?: DesignScoreBreakdown;
  summary?: {
    projectName: string;
    location: string;
    floors: number;
    roomCount: number;
    buildingAreaM2: number;
    carportM2: number;
    kdbPct: number;
    geometryHash: string;
  };
  compiledScene?: HouseSceneV1;
}

const FORBIDDEN_CODE_PATTERNS = [
  /<script\b/i,
  /\bjavascript:/i,
  /\beval\s*\(/i,
  /\bnew\s+Function\s*\(/i,
  /\bTHREE\.(?:Mesh|Scene|WebGLRenderer)\b/,
];

function fmtIdNum(n: number, digits = 2): string {
  return n.toFixed(digits).replace('.', ',');
}

/**
 * Memeriksa apakah `kdbLimit` atau `setbackFrontM` (baik di `site` JSON maupun `ruleOverrides`)
 * diubah di luar nilai default standar (`kdbLimit = 0.60`, `setbackFrontM = 3.00 m`) agar selalu
 * ditampilkan sebagai peringatan yang terlihat jelas oleh pengguna.
 */
export function collectSiteRegulationWarnings(
  site: { kdbLimit: number; setbackFrontM: number },
  ruleOverrides?: ValidationRuleOverrides,
): McpValidationIssue[] {
  const issues: McpValidationIssue[] = [];
  const defaultKdbPct = Math.round(DEFAULT_SITE_KDB_LIMIT * 100);

  const effectiveKdb = ruleOverrides?.kdbLimit ?? site.kdbLimit;
  if (Math.abs(effectiveKdb - DEFAULT_SITE_KDB_LIMIT) > 1e-4) {
    const activePct = Math.round(effectiveKdb * 100);
    const direction = effectiveKdb > DEFAULT_SITE_KDB_LIMIT ? 'lebih longgar dari' : 'lebih ketat dari';
    issues.push({
      code: 'NON_DEFAULT_KDB_LIMIT',
      path: ruleOverrides?.kdbLimit !== undefined ? 'kdbLimit' : 'site.kdbLimit',
      severity: 'warning',
      message: `Batas KDB disetel ke ${activePct}% (${direction} default standar ${defaultKdbPct}%). Periksa kesesuaiannya dengan aturan KDB/KRK daerah setempat.`,
    });
  } else if (Math.abs(site.kdbLimit - DEFAULT_SITE_KDB_LIMIT) > 1e-4) {
    const sitePct = Math.round(site.kdbLimit * 100);
    issues.push({
      code: 'NON_DEFAULT_KDB_LIMIT',
      path: 'site.kdbLimit',
      severity: 'warning',
      message: `Nilai site.kdbLimit di JSON disetel ke ${sitePct}% (di luar default standar ${defaultKdbPct}%). Periksa kesesuaiannya dengan aturan KDB/KRK daerah setempat.`,
    });
  }

  const effectiveGsbFront = ruleOverrides?.gsbFrontM ?? site.setbackFrontM;
  if (Math.abs(effectiveGsbFront - DEFAULT_SITE_SETBACK_FRONT_M) > 1e-4) {
    const direction = effectiveGsbFront < DEFAULT_SITE_SETBACK_FRONT_M ? 'lebih kecil dari' : 'lebih besar dari';
    issues.push({
      code: 'NON_DEFAULT_SETBACK_FRONT',
      path: ruleOverrides?.gsbFrontM !== undefined ? 'gsbFrontM' : 'site.setbackFrontM',
      severity: 'warning',
      message: `GSB / sempadan depan disetel ke ${fmtIdNum(effectiveGsbFront)} m (${direction} default standar ${fmtIdNum(DEFAULT_SITE_SETBACK_FRONT_M)} m). Pastikan tidak melanggar garis sempadan jalan setempat.`,
    });
  } else if (Math.abs(site.setbackFrontM - DEFAULT_SITE_SETBACK_FRONT_M) > 1e-4) {
    issues.push({
      code: 'NON_DEFAULT_SETBACK_FRONT',
      path: 'site.setbackFrontM',
      severity: 'warning',
      message: `Nilai site.setbackFrontM di JSON disetel ke ${fmtIdNum(site.setbackFrontM)} m (di luar default standar ${fmtIdNum(DEFAULT_SITE_SETBACK_FRONT_M)} m). Pastikan tidak melanggar garis sempadan jalan setempat.`,
    });
  }

  return issues;
}

/**
 * Memvalidasi payload JSON desain dari MCP atau modal "Impor JSON":
 * 1) Menolak kode eksekusi / payload berlebih
 * 2) Memvalidasi skema Zod ketat dengan pesan bahasa Indonesia spesifik per path
 * 3) Menjalankan validator geometri & arsitektur (overlap m², KDB, GSB, sirkulasi tanpa lewat kamar, jendela, tangga)
 * 4) Mengeluarkan peringatan eksplisit bila `kdbLimit` atau `setbackFrontM` diubah di luar default standar
 */
export function validateDesignPayload(
  rawInput: unknown,
  ruleOverrides?: ValidationRuleOverrides,
): ValidateDesignOutput {
  let rawStr = '';
  let parsedObj: unknown = rawInput;

  if (typeof rawInput === 'string') {
    rawStr = stripJsonText(rawInput);
    if (new TextEncoder().encode(rawStr).byteLength > MAX_DESIGN_PAYLOAD_BYTES) {
      const originalRaw = rawStr;
      try {
        const oversized = JSON.parse(rawStr) as Record<string, unknown>;
        if (oversized && typeof oversized === 'object' && !Array.isArray(oversized)) {
          const withoutMep = { ...oversized, mep: undefined, engineeringOmitted: { ...(oversized.engineeringOmitted as object ?? {}), mep: true } };
          if (new TextEncoder().encode(JSON.stringify(withoutMep)).byteLength <= MAX_DESIGN_PAYLOAD_BYTES) {
            rawStr = JSON.stringify(withoutMep);
          } else {
            const withoutStructural = { ...withoutMep, structural: undefined, engineeringOmitted: { ...(withoutMep.engineeringOmitted as object), structural: true } };
            if (new TextEncoder().encode(JSON.stringify(withoutStructural)).byteLength <= MAX_DESIGN_PAYLOAD_BYTES) rawStr = JSON.stringify(withoutStructural);
          }
        }
      } catch { rawStr = originalRaw; }
      if (new TextEncoder().encode(rawStr).byteLength <= MAX_DESIGN_PAYLOAD_BYTES) {
        parsedObj = JSON.parse(rawStr);
      } else return {
        valid: false,
        errors: [
          {
            code: 'PAYLOAD_TOO_LARGE',
            path: '$',
            severity: 'error',
            message: `Ukuran JSON melebihi batas maksimum ${Math.round(MAX_DESIGN_PAYLOAD_BYTES / 1024)} KB.`,
          },
        ],
        warnings: [],
      };
    }
    const loose = parseJsonLoose(rawStr);
    if (loose === undefined) {
      return {
        valid: false,
        errors: [
          {
            code: 'INVALID_JSON',
            path: '$',
            severity: 'error',
            message: 'Format teks bukan JSON yang valid. Pastikan hanya objek JSON (boleh berpagar ```json).',
          },
        ],
        warnings: [],
      };
    }
    parsedObj = loose;
  } else {
    try {
      rawStr = JSON.stringify(rawInput ?? '');
    } catch {
      rawStr = '';
    }
    if (new TextEncoder().encode(rawStr).byteLength > MAX_DESIGN_PAYLOAD_BYTES) {
      const object = rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput) ? rawInput as Record<string, unknown> : null;
      if (object) {
        const withoutMep = { ...object, mep: undefined, engineeringOmitted: { ...(object.engineeringOmitted as object ?? {}), mep: true } };
        const withoutStructural = { ...withoutMep, structural: undefined, engineeringOmitted: { ...(withoutMep.engineeringOmitted as object), structural: true } };
        const candidate = new TextEncoder().encode(JSON.stringify(withoutMep)).byteLength <= MAX_DESIGN_PAYLOAD_BYTES ? withoutMep : withoutStructural;
        rawStr = JSON.stringify(candidate);
        parsedObj = candidate;
      }
    }
    if (new TextEncoder().encode(rawStr).byteLength > MAX_DESIGN_PAYLOAD_BYTES) {
      return {
        valid: false,
        errors: [
          {
            code: 'PAYLOAD_TOO_LARGE',
            path: '$',
            severity: 'error',
            message: `Ukuran payload desain melebihi batas maksimum ${Math.round(MAX_DESIGN_PAYLOAD_BYTES / 1024)} KB.`,
          },
        ],
        warnings: [],
      };
    }
  }

  for (const re of FORBIDDEN_CODE_PATTERNS) {
    if (re.test(rawStr)) {
      return {
        valid: false,
        errors: [
          {
            code: 'CODE_NOT_ALLOWED',
            path: '$',
            severity: 'error',
            message: 'Payload ditolak karena mengandung potongan kode/skrip. Kirimkan data JSON deklaratif saja; Froyek 3D Studio yang membangun geometrinya.',
          },
        ],
        warnings: [],
      };
    }
  }

  const zodRes = aiDesignInputSchema.safeParse(parsedObj);
  if (!zodRes.success) {
    const errors: McpValidationIssue[] = zodRes.error.issues.map((iss) => {
      const pathStr = iss.path.length
        ? iss.path
            .map((seg, i) => (typeof seg === 'number' ? `[${seg}]` : i === 0 ? String(seg) : `.${String(seg)}`))
            .join('')
        : '$';
      return {
        code: 'SCHEMA_INVALID',
        path: pathStr,
        severity: 'error',
        message: `${pathStr}: ${iss.message}`,
      };
    });
    return {
      valid: false,
      errors,
      warnings: [],
    };
  }

  const compiledScene = prepareHouseSceneForDesignPayload(compileDesignJsonToHouseScene(zodRes.data));
  const archCheck = validateArchitecturalDesign(compiledScene, ruleOverrides);
  const siteWarnings = collectSiteRegulationWarnings(compiledScene.site, ruleOverrides);

  const mapViolation = (v: DesignViolation, severity: 'error' | 'warning'): McpValidationIssue => ({
    code: v.code,
    path: v.path,
    severity,
    message: v.message,
  });

  const errors = archCheck.hardViolations.map((v) => mapViolation(v, 'error'));
  const warnings = [...siteWarnings, ...archCheck.warnings.map((v) => mapViolation(v, 'warning'))];

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    scores: archCheck.scores,
    summary: {
      projectName: compiledScene.meta.projectName,
      location: compiledScene.meta.location,
      floors: compiledScene.levels.length,
      roomCount: compiledScene.rooms.length,
      buildingAreaM2: archCheck.metrics.buildingAreaM2,
      carportM2: archCheck.metrics.carportM2,
      kdbPct: Math.round(archCheck.metrics.kdbRatio * 100),
      geometryHash: compiledScene.meta.geometryHash,
    },
    ...(errors.length === 0 ? { compiledScene } : {}),
  };
}
