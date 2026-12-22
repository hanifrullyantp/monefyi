import { FroyekSceneV2Schema, MaterialSchema, type FroyekBoolean, type FroyekLight, type FroyekMaterial, type FroyekModifier, type FroyekNode, type FroyekSceneV2, type CompiledSceneV2 } from "./scene";
import { compileSceneV2 } from "./scene";
import type { Vec3 } from "./mesh";
import type { Vec2 } from "./profile";

const DSL_LIMITS = {
  maxSourceChars: 200_000,
  maxTokens: 20_000,
  maxNodes: 2_000,
} as const;

function tokenize(line: string): string[] {
  const out: string[] = [];
  const re = /(?:[^\s"]+|"[^"]*")+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) out.push(m[0].replace(/^"|"$/g, ""));
  return out;
}

function parseNumbers(value: string): number[] {
  return value
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .map((s) => Number(s));
}

function parseVec3(value: string | undefined, fallback: Vec3, errors: string[], label: string): Vec3 {
  if (value === undefined) return fallback;
  const n = parseNumbers(value);
  if (n.length !== fallback.length || n.some((x) => !Number.isFinite(x))) {
    errors.push(`${label}: butuh ${fallback.length} angka (x,y,z), dapat "${value}"`);
    return fallback;
  }
  return fallback.map((_, i) => n[i]) as Vec3;
}

function parseTuples<T extends number[]>(
  value: string | undefined,
  shape: T,
  emptyMessage: string,
  unitMessage: string,
  errors: string[],
  label: string,
): T[] {
  if (!value) {
    errors.push(`${label}: ${emptyMessage}`);
    return [];
  }
  const parts = value.split(/[;\s]+/).map((s) => s.replace(/^\(|\)$/g, "")).filter(Boolean);
  const out: T[] = [];
  for (const part of parts) {
    const n = parseNumbers(part);
    if (n.length !== shape.length || n.some((x) => !Number.isFinite(x))) {
      errors.push(`${label}: titik "${part}" ${unitMessage}`);
      continue;
    }
    out.push(shape.map((_, i) => n[i]) as T);
  }
  return out;
}

function parsePairs(value: string | undefined, errors: string[], label: string): Vec2[] {
  return parseTuples(value, [0, 0] as Vec2, "nilai titik kosong", "harus pasangan angka", errors, label);
}

function parseTriples(value: string | undefined, errors: string[], label: string): Vec3[] {
  return parseTuples(value, [0, 0, 0] as Vec3, "nilai path kosong", "harus x,y,z", errors, label);
}

function num(value: string | undefined, fallback: number | undefined, errors: string[], label: string): number | undefined {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) {
    errors.push(`${label}: angka tidak valid "${value}"`);
    return fallback;
  }
  return n;
}

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return value === "1" || value.toLowerCase() === "true" || value === "ya" || value === "yes";
}

const MATERIAL_KEYS = new Set(["color", "roughness", "metalness", "emissive", "intensity", "opacity", "texture"]);

export interface DslParseResult {
  scene: FroyekSceneV2 | null;
  errors: string[];
}

/**
 * FroyekDSL (.f3d) — bahasa deklaratif ringkas untuk FroyekSceneV2.
 * Satu pernyataan per baris: scene, material, box, cyl, prism, sweep, lathe,
 * array, mirror, bool, light, section, camera.
 */
export function parseFroyekDsl(text: string): DslParseResult {
  const errors: string[] = [];
  if (text.length > DSL_LIMITS.maxSourceChars) {
    return { scene: null, errors: [`resource guard: sumber DSL melebihi ${DSL_LIMITS.maxSourceChars} karakter`] };
  }
  const materials: Record<string, FroyekMaterial> = {};
  const nodes: FroyekNode[] = [];
  const booleans: FroyekBoolean[] = [];
  const lights: FroyekLight[] = [];
  const sections: FroyekSceneV2["sections"] = [];
  let camera: FroyekSceneV2["camera"];
  let sceneName = "Froyek Scene";
  const nodeById = new Map<string, FroyekNode>();

  const lines = text.split(/\r?\n/);
  let tokenCount = 0;
  for (let lineNo = 0; lineNo < lines.length; lineNo++) {
    const raw = lines[lineNo].replace(/(^|\s)(#|\/\/).*$/, "").trim();
    if (!raw) continue;
    const tokens = tokenize(raw);
    tokenCount += tokens.length;
    if (tokenCount > DSL_LIMITS.maxTokens) {
      errors.push(`baris ${lineNo + 1}: resource guard: token melebihi ${DSL_LIMITS.maxTokens}`);
      break;
    }
    if (!tokens.length) continue;
    const cmd = tokens[0].toLowerCase();
    const args = tokens.slice(1);
    const label = `baris ${lineNo + 1} (${cmd})`;
    const positional: string[] = [];
    const kv: Record<string, string> = {};
    for (const t of args) {
      const eq = t.indexOf("=");
      if (eq > 0) kv[t.slice(0, eq).toLowerCase()] = t.slice(eq + 1).replace(/^"|"$/g, "");
      else positional.push(t);
    }

    try {
      switch (cmd) {
        case "scene": {
          sceneName = positional.join(" ") || "Froyek Scene";
          break;
        }
        case "material": {
          const id = positional[0];
          if (!id) {
            errors.push(`${label}: material butuh id`);
            break;
          }
          for (const k of Object.keys(kv)) {
            if (!MATERIAL_KEYS.has(k)) errors.push(`${label}: properti material tidak dikenal "${k}"`);
          }
          materials[id] = MaterialSchema.parse({
            baseColor: kv.color ?? "#cccccc",
            roughness: num(kv.roughness, 0.7, errors, label)!,
            metalness: num(kv.metalness, 0, errors, label)!,
            ...(kv.emissive ? { emissive: kv.emissive } : {}),
            ...(kv.intensity !== undefined ? { emissiveIntensity: num(kv.intensity, 1, errors, label)! } : {}),
            opacity: num(kv.opacity, 1, errors, label)!,
            texture: kv.texture ?? "triplanar",
          });
          break;
        }
        case "box":
        case "cyl":
        case "cylinder":
        case "prism":
        case "sweep":
        case "lathe": {
          const id = positional[0];
          if (!id) {
            errors.push(`${label}: butuh id node`);
            break;
          }
          if (nodeById.has(id)) {
            errors.push(`${label}: id node duplikat "${id}"`);
            break;
          }
          const base: FroyekNode = {
            id,
            type: cmd === "cyl" || cmd === "cylinder" ? "cylinder" : (cmd as FroyekNode["type"]),
            at: parseVec3(kv.at, [0, 0, 0], errors, label),
            rotation: parseVec3(kv.rot, [0, 0, 0], errors, label),
            scale: parseVec3(kv.scale, [1, 1, 1], errors, label),
            modifiers: [],
            ...(kv.material ? { material: kv.material } : {}),
            ...(bool(kv.hidden, false) ? { hidden: true } : {}),
          };
          if (base.type === "box") base.size = parseVec3(kv.size, [1, 1, 1], errors, label);
          if (base.type === "cylinder") {
            base.radius = num(kv.r ?? kv.radius, undefined, errors, label);
            base.height = num(kv.h ?? kv.height, undefined, errors, label);
            base.segments = num(kv.seg, 24, errors, label);
          }
          if (base.type === "prism") {
            base.profile = parsePairs(kv.profile ?? kv.pts, errors, label);
            base.height = num(kv.h ?? kv.height, undefined, errors, label);
          }
          if (base.type === "sweep") {
            base.profile = parsePairs(kv.profile ?? kv.pts, errors, label);
            base.path = parseTriples(kv.path, errors, label);
            base.closed = bool(kv.closed, false);
          }
          if (base.type === "lathe") {
            base.profile = parsePairs(kv.profile ?? kv.pts, errors, label);
            base.segments = num(kv.seg, 24, errors, label);
          }
          nodes.push(base);
          if (nodes.length > DSL_LIMITS.maxNodes) {
            errors.push(`${label}: resource guard: node melebihi ${DSL_LIMITS.maxNodes}`);
            break;
          }
          nodeById.set(id, base);
          break;
        }
        case "array": {
          const node = nodeById.get(positional[0] ?? "");
          if (!node) {
            errors.push(`${label}: node tidak ditemukan "${positional[0] ?? ""}"`);
            break;
          }
          const mod: FroyekModifier = {
            kind: "array",
            count: Math.round(num(kv.count, 2, errors, label)!),
            offset: parseVec3(kv.offset, [1, 0, 0], errors, label),
          };
          node.modifiers.push(mod);
          break;
        }
        case "mirror": {
          const node = nodeById.get(positional[0] ?? "");
          if (!node) {
            errors.push(`${label}: node tidak ditemukan "${positional[0] ?? ""}"`);
            break;
          }
          const axis = (kv.axis ?? "x").toLowerCase();
          if (axis !== "x" && axis !== "y" && axis !== "z") {
            errors.push(`${label}: axis harus x|y|z`);
            break;
          }
          node.modifiers.push({ kind: "mirror", axis });
          break;
        }
        case "bool":
        case "union":
        case "subtract":
        case "intersect": {
          const op = cmd === "bool" ? (positional[0]?.toLowerCase() as FroyekBoolean["op"]) : (cmd as FroyekBoolean["op"]);
          const rest = cmd === "bool" ? positional.slice(1) : positional;
          if (op !== "union" && op !== "subtract" && op !== "intersect") {
            errors.push(`${label}: op harus union|subtract|intersect`);
            break;
          }
          if (rest.length < 2) {
            errors.push(`${label}: butuh target dan tool`);
            break;
          }
          booleans.push({ op, target: rest[0], tool: rest[1] });
          break;
        }
        case "light": {
          const id = positional[0] ?? kv.id;
          if (!id) {
            errors.push(`${label}: light butuh id`);
            break;
          }
          const type = (kv.type ?? "point").toLowerCase();
          if (type !== "point" && type !== "spot" && type !== "area") {
            errors.push(`${label}: type harus point|spot|area`);
            break;
          }
          lights.push({
            id,
            type,
            at: parseVec3(kv.at, [0, 2.5, 0], errors, label),
            intensity: num(kv.intensity, 800, errors, label)!,
            color: kv.color ?? "#ffffff",
            ...(kv.distance !== undefined ? { distance: num(kv.distance, undefined, errors, label) } : {}),
            ...(kv.angle !== undefined ? { angle: num(kv.angle, undefined, errors, label) } : {}),
            ...(bool(kv.shadow, false) ? { castShadow: true } : {}),
          });
          break;
        }
        case "section": {
          const id = positional[0] ?? kv.id;
          const axis = (kv.axis ?? "x").toLowerCase();
          if (!id) {
            errors.push(`${label}: section butuh id`);
            break;
          }
          if (axis !== "x" && axis !== "y" && axis !== "z") {
            errors.push(`${label}: axis harus x|y|z`);
            break;
          }
          sections.push({
            id,
            axis,
            position: num(kv.pos ?? kv.position, 0, errors, label)!,
            ...(bool(kv.flip, false) ? { flip: true } : {}),
          });
          break;
        }
        case "camera": {
          camera = {
            at: parseVec3(kv.at, [8, 6, 10], errors, label),
            target: parseVec3(kv.target, [0, 1.5, 0], errors, label),
            fov: num(kv.fov, 45, errors, label)!,
          };
          break;
        }
        default:
          errors.push(`${label}: perintah tidak dikenal`);
      }
    } catch (err) {
      errors.push(`${label}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const parsed = FroyekSceneV2Schema.safeParse({
    version: "2.0",
    name: sceneName,
    units: "m",
    materials,
    nodes,
    booleans,
    lights,
    sections,
    ...(camera ? { camera } : {}),
  });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) errors.push(`${issue.path.join(".") || "(root)"}: ${issue.message}`);
    return { scene: null, errors };
  }
  return { scene: parsed.data, errors };
}

export function compileFroyekDsl(text: string): { compiled: CompiledSceneV2 | null; errors: string[] } {
  const { scene, errors } = parseFroyekDsl(text);
  if (!scene) return { compiled: null, errors };
  const compiled = compileSceneV2(scene);
  return { compiled, errors: errors.concat(compiled.errors) };
}
