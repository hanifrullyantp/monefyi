import {
  validateArchitecturalDesign,
  type DesignScoreBreakdown,
  type DesignViolation,
  type ValidationRuleOverrides,
} from '../architecture/floorPlanSolver';
import type { HouseSceneV1 } from '../architecture/contract';
import {
  aiDesignInputSchema,
  compileDesignJsonToHouseScene,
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

/**
 * Memvalidasi payload JSON desain dari MCP atau modal "Impor JSON":
 * 1) Menolak kode eksekusi / payload berlebih
 * 2) Memvalidasi skema Zod dengan pesan bahasa Indonesia spesifik per path
 * 3) Menjalankan validator geometri & arsitektur (overlap m², KDB, GSB, sirkulasi tanpa lewat kamar, jendela, tangga)
 */
export function validateDesignPayload(
  rawInput: unknown,
  ruleOverrides?: ValidationRuleOverrides,
): ValidateDesignOutput {
  let rawStr = '';
  let parsedObj: unknown = rawInput;

  if (typeof rawInput === 'string') {
    rawStr = rawInput;
    if (new TextEncoder().encode(rawStr).byteLength > MAX_DESIGN_PAYLOAD_BYTES) {
      return {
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
    try {
      parsedObj = JSON.parse(rawStr);
    } catch (err) {
      return {
        valid: false,
        errors: [
          {
            code: 'INVALID_JSON',
            path: '$',
            severity: 'error',
            message: `Format teks bukan JSON yang valid: ${(err as Error).message}`,
          },
        ],
        warnings: [],
      };
    }
  } else {
    try {
      rawStr = JSON.stringify(rawInput ?? '');
    } catch {
      rawStr = '';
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

  const compiledScene = compileDesignJsonToHouseScene(zodRes.data);
  const archCheck = validateArchitecturalDesign(compiledScene, ruleOverrides);

  const mapViolation = (v: DesignViolation, severity: 'error' | 'warning'): McpValidationIssue => ({
    code: v.code,
    path: v.path,
    severity,
    message: v.message,
  });

  const errors = archCheck.hardViolations.map((v) => mapViolation(v, 'error'));
  const warnings = archCheck.warnings.map((v) => mapViolation(v, 'warning'));

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    scores: archCheck.scores,
    summary: {
      projectName: compiledScene.meta.projectName,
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

