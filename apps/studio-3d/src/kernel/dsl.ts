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
function valueWithUnit(raw: string, dimension: "length" | "angle"): number | null {
  const match = raw.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(mm|cm|m|deg)?$/i);
  if (!match) return null;
  const n = Number(match[1]);
  const unit = (match[2] ?? (dimension === "length" ? "m" : "deg")).toLowerCase();
  if (!Number.isFinite(n)) return null;
  if (dimension === "angle") return unit === "deg" ? n : null;
  return n * (unit === "mm" ? 0.001 : unit === "cm" ? 0.01 : unit === "m" ? 1 : NaN);
}

function parseDslNumbers(raw: string, dimension: "length" | "angle"): number[] | null {
  const parts = raw.split(/[;,\s]+/).filter(Boolean);
  if (!parts.length) return null;
  const values = parts.map((part) => valueWithUnit(part, dimension));
  return values.some((v) => v === null) ? null : values as number[];
}

function parseKv(args: string[], label: string, errors: string[]): Record<string, string> {
  const kv: Record<string, string> = {};
  for (const token of args) {
    const eq = token.indexOf("=");
    if (eq <= 0) continue;
    const key = token.slice(0, eq).toLowerCase();
    if (key in kv) errors.push(`${label}: properti duplikat "${key}"`);
    kv[key] = token.slice(eq + 1);
  }
  return kv;
}

function rejectUnknownKeys(kv: Record<string, string>, allowed: readonly string[], label: string, errors: string[]): void {
  const keys = new Set(allowed);
  for (const key of Object.keys(kv)) if (!keys.has(key)) errors.push(`${label}: properti tidak dikenal "${key}"`);
}

function parseAnchor(raw: string | undefined, nodes: Map<string, FroyekNode>, label: string, errors: string[]): Vec3 | null {
  if (!raw) return null;
  const call = raw.match(/^(in_room|against|on_top_of|under|align|stack_x)\((.*)\)$/i);
  if (!call) {
    errors.push(`${label}: anchor tidak dikenal "${raw}"`);
    return null;
  }
  const name = call[1].toLowerCase();
  const args = call[2].split(',').map((part) => part.trim().replace(/^"|"$/g, ''));
  if (name === 'against') {
    const side = args[0]?.toLowerCase();
    if (!['north', 'south', 'east', 'west'].includes(side)) {
      errors.push(`${label}: against harus north|south|east|west`);
      return null;
    }
    return side === 'north' ? [0, 0, -0.5] : side === 'south' ? [0, 0, 0.5] : side === 'east' ? [0.5, 0, 0] : [-0.5, 0, 0];
  }
  if (name === 'in_room') {
    errors.push(`${label}: in_room membutuhkan konteks HouseSceneV1 dan tidak dapat dipakai untuk node kernel mandiri`);
    return null;
  }
  const target = nodes.get(args[0]);
  if (!target) {
    errors.push(`${label}: node anchor tidak ditemukan "${args[0] ?? ''}"`);
    return null;
  }
  const at: Vec3 = [...target.at];
  const size: Vec3 = target.size ?? [target.radius ? target.radius * 2 : 1, target.height ?? 1, target.radius ? target.radius * 2 : 1];
  if (name === 'align') {
    const axis = args[1]?.toLowerCase();
    if (!['x', 'y', 'z'].includes(axis)) {
      errors.push(`${label}: align membutuhkan sumbu x|y|z`);
      return null;
    }
    return at;
  }
  if (name === 'on_top_of') at[1] += size[1];
  if (name === 'under') at[1] -= 1;
  if (name === 'stack_x') at[0] += size[0] / 2 + (Number(args[1] ?? 0) || 0);
  return at;
}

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
  const variables = new Map<string, number | string>();

  const resolveValue = (raw: string, label: string): string => {
    const variable = raw.match(/^\$([a-zA-Z_][\w-]*)$/);
    if (!variable) return raw;
    const value = variables.get(variable[1]);
    if (value === undefined) {
      errors.push(`${label}: variabel "$${variable[1]}" belum didefinisikan`);
      return raw;
    }
    return String(value);
  };

  const numbers = (raw: string | undefined, dimension: "length" | "angle", label: string, fallback: number[]): number[] => {
    if (raw === undefined) return fallback;
    const resolved = raw.replace(/\$([a-zA-Z_][\w-]*)/g, (token, key: string) => {
      const value = variables.get(key);
      if (value === undefined) errors.push(`${label}: variabel "$${key}" belum didefinisikan`);
      return value === undefined ? token : String(value);
    }).replace(/^"|"$/g, "");
    const parsed = parseDslNumbers(resolved, dimension);
    if (!parsed) {
      errors.push(`${label}: nilai/unit tidak valid "${raw}"`);
      return fallback;
    }
    return parsed;
  };

  const vector = (raw: string | undefined, dimension: "length" | "angle", fallback: Vec3, label: string): Vec3 => {
    const parsed = numbers(raw, dimension, label, fallback);
    if (parsed.length !== 3) {
      errors.push(`${label}: butuh 3 nilai, dapat ${parsed.length}`);
      return fallback;
    }
    return parsed as Vec3;
  };

  const tuples = (raw: string | undefined, width: 2 | 3, label: string, dimension: "length" | "angle"): number[][] => {
    if (!raw) {
      errors.push(`${label}: nilai titik kosong`);
      return [];
    }
    const resolved = raw.replace(/\$([a-zA-Z_][\w-]*)/g, (token, key: string) => {
      const value = variables.get(key);
      if (value === undefined) errors.push(`${label}: variabel "$${key}" belum didefinisikan`);
      return value === undefined ? token : String(value);
    }).replace(/^"|"$/g, "");
    const parts = resolved.replace(/\(/g, "").replace(/\)/g, "").split(/[;\s]+/).filter(Boolean);
    const out: number[][] = [];
    for (const part of parts) {
      const parsed = parseDslNumbers(part, dimension);
      if (!parsed || parsed.length !== width) errors.push(`${label}: titik "${part}" harus berisi ${width} angka dengan unit valid`);
      else out.push(parsed);
    }
    return out;
  };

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
    let positional = args.filter((t) => !t.includes("="));
    const kv = parseKv(args, label, errors);
    if (cmd === "let") positional = [raw.slice(raw.indexOf(" ") + 1)];

    try {
      switch (cmd) {
        case "scene": {
          rejectUnknownKeys(kv, [], label, errors);
          sceneName = positional.join(" ") || "Froyek Scene";
          break;
        }
        case "let": {
          const assignment = raw.slice(raw.indexOf(" ") + 1).match(/^([a-zA-Z_][\w-]*)\s*=\s*(.+)$/);
          if (!assignment) {
            errors.push(`${label}: format let adalah let nama = nilai`);
            break;
          }
          const value = assignment[2];
          const numeric = valueWithUnit(value, /(?:mm|cm|m)$/i.test(value) ? "length" : "angle");
          variables.set(assignment[1], numeric ?? value);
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
          rejectUnknownKeys(kv, [...MATERIAL_KEYS], label, errors);
          for (const key of ["roughness", "metalness", "opacity", "intensity"] as const) {
            if (kv[key] !== undefined && /(?:mm|cm|m|deg)$/i.test(kv[key])) errors.push(`${label}: ${key} tidak menerima unit fisik`);
          }
          if (kv.color && !/^#[0-9a-f]{6}$/i.test(kv.color)) errors.push(`${label}: color harus warna hex #RRGGBB`);
          materials[id] = MaterialSchema.parse({
            baseColor: kv.color ?? "#cccccc",
            roughness: num(resolveValue(kv.roughness ?? "0.7", label), 0.7, errors, label)!,
            metalness: num(resolveValue(kv.metalness ?? "0", label), 0, errors, label)!,
            ...(kv.emissive ? { emissive: kv.emissive } : {}),
            ...(kv.intensity !== undefined ? { emissiveIntensity: num(kv.intensity, 1, errors, label)! } : {}),
            opacity: num(resolveValue(kv.opacity ?? "1", label), 1, errors, label)!,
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
          const allowed = ["at", "where", "rot", "rotation", "scale", "material", "hidden", "size", "r", "radius", "h", "height", "seg", "segments", "profile", "pts", "path", "closed"];
          rejectUnknownKeys(kv, allowed, label, errors);
          const anchor = parseAnchor(kv.where, nodeById, label, errors);
          const base: FroyekNode = {
            id,
            type: cmd === "cyl" || cmd === "cylinder" ? "cylinder" : (cmd as FroyekNode["type"]),
            at: vector(kv.at, "length", anchor ?? [0, 0, 0], label),
            rotation: vector(kv.rot ?? kv.rotation, "angle", [0, 0, 0], label),
            scale: vector(kv.scale, "length", [1, 1, 1], label),
            modifiers: [],
            ...(kv.material ? { material: kv.material } : {}),
            ...(bool(kv.hidden, false) ? { hidden: true } : {}),
          };
          if (base.type === "box") base.size = vector(kv.size, "length", [1, 1, 1], label);
          if (base.type === "cylinder") {
            base.radius = numbers(kv.r ?? kv.radius, "length", label, [0])[0];
            base.height = numbers(kv.h ?? kv.height, "length", label, [0])[0];
            base.segments = num(kv.seg ?? kv.segments ? resolveValue(kv.seg ?? kv.segments!, label) : undefined, 24, errors, label);
          }
          if (base.type === "prism") {
            base.profile = tuples(kv.profile ?? kv.pts, 2, label, "length") as Vec2[];
            base.height = numbers(kv.h ?? kv.height, "length", label, [0])[0];
          }
          if (base.type === "sweep") {
            base.profile = tuples(kv.profile ?? kv.pts, 2, label, "length") as Vec2[];
            base.path = tuples(kv.path, 3, label, "length") as Vec3[];
            base.closed = bool(kv.closed, false);
          }
          if (base.type === "lathe") {
            base.profile = tuples(kv.profile ?? kv.pts, 2, label, "length") as Vec2[];
            base.segments = num(kv.seg ?? kv.segments ? resolveValue(kv.seg ?? kv.segments!, label) : undefined, 24, errors, label);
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
          rejectUnknownKeys(kv, ["count", "offset"], label, errors);
          const node = nodeById.get(positional[0] ?? "");
          if (!node) {
            errors.push(`${label}: node tidak ditemukan "${positional[0] ?? ""}"`);
            break;
          }
          const mod: FroyekModifier = {
            kind: "array",
            count: Math.round(num(kv.count ? resolveValue(kv.count, label) : undefined, 2, errors, label)!),
            offset: vector(kv.offset, "length", [1, 0, 0], label),
          };
          node.modifiers.push(mod);
          break;
        }
        case "mirror": {
          rejectUnknownKeys(kv, ["axis"], label, errors);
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
          rejectUnknownKeys(kv, [], label, errors);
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
          rejectUnknownKeys(kv, ["id", "type", "at", "intensity", "color", "distance", "angle", "shadow"], label, errors);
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
          if (kv.color && !/^#[0-9a-f]{6}$/i.test(kv.color)) errors.push(`${label}: color harus warna hex #RRGGBB`);
          lights.push({
            id,
            type,
            at: vector(kv.at, "length", [0, 2.5, 0], label),
            intensity: num(kv.intensity ? resolveValue(kv.intensity, label) : undefined, 800, errors, label)!,
            color: kv.color ?? "#ffffff",
            ...(kv.distance !== undefined ? { distance: numbers(kv.distance, "length", label, [0])[0] } : {}),
            ...(kv.angle !== undefined ? { angle: numbers(kv.angle, "angle", label, [0])[0] } : {}),
            ...(bool(kv.shadow, false) ? { castShadow: true } : {}),
          });
          break;
        }
        case "section": {
          rejectUnknownKeys(kv, ["id", "axis", "pos", "position", "flip"], label, errors);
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
            position: numbers(kv.pos ?? kv.position, "length", label, [0])[0],
            ...(bool(kv.flip, false) ? { flip: true } : {}),
          });
          break;
        }
        case "camera": {
          rejectUnknownKeys(kv, ["at", "target", "fov"], label, errors);
          camera = {
            at: vector(kv.at, "length", [8, 6, 10], label),
            target: vector(kv.target, "length", [0, 1.5, 0], label),
            fov: num(kv.fov ? resolveValue(kv.fov, label) : undefined, 45, errors, label)!,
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
