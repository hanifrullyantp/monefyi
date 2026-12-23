import { z } from "zod";
import { csgOp } from "./csg";
import {
  boundingBox,
  composeTRS,
  mergeMeshes,
  meshVolume,
  scaling,
  transformMesh,
  triangleCount,
  type TriMesh,
  type Vec3,
} from "./mesh";
import { boxMesh, cylinderMesh, latheMesh, prismMesh, sweepMesh } from "./profile";

export const Vec3Schema = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]);
export const Vec2Schema = z.tuple([z.number().finite(), z.number().finite()]);

export const MaterialSchema = z.object({
  baseColor: z.string().default("#cccccc"),
  roughness: z.number().min(0).max(1).default(0.7),
  metalness: z.number().min(0).max(1).default(0),
  emissive: z.string().optional(),
  emissiveIntensity: z.number().min(0).optional(),
  opacity: z.number().min(0).max(1).default(1),
  texture: z.enum(["none", "triplanar", "wood", "tile", "concrete", "metal"]).default("triplanar"),
}).strict();
export type FroyekMaterial = z.infer<typeof MaterialSchema>;

export const ModifierSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("array"), count: z.number().int().min(1).max(500), offset: Vec3Schema }).strict(),
  z.object({ kind: z.literal("mirror"), axis: z.enum(["x", "y", "z"]) }).strict(),
]);
export type FroyekModifier = z.infer<typeof ModifierSchema>;

export const NodeSchema = z.object({
  id: z.string().min(1),
  type: z.enum(["box", "cylinder", "prism", "sweep", "lathe"]),
  at: Vec3Schema.default([0, 0, 0]),
  rotation: Vec3Schema.default([0, 0, 0]),
  scale: Vec3Schema.default([1, 1, 1]),
  material: z.string().optional(),
  size: Vec3Schema.optional(),
  radius: z.number().positive().optional(),
  height: z.number().positive().optional(),
  segments: z.number().int().min(3).max(256).optional(),
  profile: z.array(Vec2Schema).optional(),
  path: z.array(Vec3Schema).optional(),
  closed: z.boolean().optional(),
  modifiers: z.array(ModifierSchema).default([]),
  hidden: z.boolean().optional(),
}).strict();
export type FroyekNode = z.infer<typeof NodeSchema>;

export const BooleanSchema = z.object({
  id: z.string().optional(),
  op: z.enum(["union", "subtract", "intersect"]),
  target: z.string(),
  tool: z.string(),
}).strict();
export type FroyekBoolean = z.infer<typeof BooleanSchema>;

export const LightSchema = z.object({
  id: z.string().min(1),
  type: z.enum(["point", "spot", "area"]),
  at: Vec3Schema,
  intensity: z.number().min(0).default(800),
  color: z.string().default("#ffffff"),
  distance: z.number().positive().optional(),
  angle: z.number().min(1).max(89).optional(),
  castShadow: z.boolean().optional(),
}).strict();
export type FroyekLight = z.infer<typeof LightSchema>;

export const SectionSchema = z.object({
  id: z.string().min(1),
  axis: z.enum(["x", "y", "z"]),
  position: z.number(),
  flip: z.boolean().optional(),
}).strict();

export type SectionSchemaLike = z.infer<typeof SectionSchema>;

export const CameraSchema = z.object({
  at: Vec3Schema.default([8, 6, 10]),
  target: Vec3Schema.default([0, 1.5, 0]),
  fov: z.number().min(10).max(120).default(45),
}).strict();

export const FroyekSceneV2Schema = z.object({
  version: z.literal("2.0"),
  name: z.string().default("Froyek Scene"),
  units: z.literal("m").default("m"),
  meta: z.record(z.string(), z.string()).optional(),
  materials: z.record(z.string(), MaterialSchema).default({}),
  nodes: z.array(NodeSchema).default([]),
  booleans: z.array(BooleanSchema).default([]),
  lights: z.array(LightSchema).default([]),
  sections: z.array(SectionSchema).default([]),
  camera: CameraSchema.optional(),
}).strict();
export const KernelDslSchema = FroyekSceneV2Schema;
export type FroyekSceneV2 = z.infer<typeof FroyekSceneV2Schema>;

/** Deterministic bridge keeps the V1 payload intact while adding a canonical V2 kernel scene. */
export function migrateHouseSceneV1ToV2(input: unknown): FroyekSceneV2 | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const legacy = input as Record<string, unknown>;
  if (legacy.schemaVersion !== "HouseSceneV1" || !Array.isArray(legacy.rooms)) return null;

  const nodes: FroyekNode[] = [];
  const rooms = legacy.rooms as Array<Record<string, unknown>>;
  for (const room of rooms) {
    const polygon = Array.isArray(room.polygon) ? room.polygon as Array<Record<string, unknown>> : [];
    const points = polygon
      .map((p) => [Number(p.x), Number(p.z ?? p.y)] as const)
      .filter(([px, pz]) => Number.isFinite(px) && Number.isFinite(pz));
    const xs = points.map(([px]) => px);
    const zs = points.map(([, pz]) => pz);
    const x = Number.isFinite(Number(room.x)) ? Number(room.x) : xs.length ? Math.min(...xs) : NaN;
    const z = Number.isFinite(Number(room.z)) ? Number(room.z) : zs.length ? Math.min(...zs) : NaN;
    const w = Number.isFinite(Number(room.w)) ? Number(room.w) : xs.length ? Math.max(...xs) - x : NaN;
    const d = Number.isFinite(Number(room.d)) ? Number(room.d) : zs.length ? Math.max(...zs) - z : NaN;
    const level = Number(room.level ?? 1);
    if (![x, z, w, d, level].every(Number.isFinite) || w <= 0 || d <= 0) continue;
    const wallHeight = 2.8;
    const thickness = 0.12;
    const safeId = String(room.id ?? `room-${nodes.length + 1}`).replace(/[^a-zA-Z0-9_-]/g, "_");
    const y = Math.max(0, level - 1) * 3;
    const walls: Array<[string, number, number, number, number]> = [
      ["north", x + w / 2, z, w, thickness],
      ["south", x + w / 2, z + d, w, thickness],
      ["west", x, z + d / 2, thickness, d],
      ["east", x + w, z + d / 2, thickness, d],
    ];
    for (const [side, cx, cz, sx, sz] of walls) {
      nodes.push({
        id: `${safeId}_${side}`,
        type: "box",
        at: [cx, y, cz],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        size: [sx, wallHeight, sz],
        modifiers: [],
      });
    }
  }

  const meta = legacy.meta && typeof legacy.meta === "object" && !Array.isArray(legacy.meta)
    ? legacy.meta as Record<string, unknown>
    : {};
  const parsed = FroyekSceneV2Schema.safeParse({
    version: "2.0",
    name: typeof meta.projectName === "string" ? meta.projectName : "Migrated HouseSceneV1",
    units: "m",
    meta: { sourceSchema: "HouseSceneV1", migration: "house-scene-v1-to-v2-deterministic" },
    nodes,
  });
  return parsed.success ? parsed.data : null;
}

export const SCENE_RESOURCE_LIMITS = {
  maxNodes: 2_000,
  maxTriangles: 500_000,
} as const;

export interface CompiledNode {
  nodeId: string;
  material: string;
  mesh: TriMesh;
  transformed: boolean;
}

export interface CompiledSceneV2 {
  sceneName: string;
  nodes: Record<string, CompiledNode>;
  combined: TriMesh;
  lights: FroyekLight[];
  sections: z.infer<typeof SectionSchema>[];
  stats: {
    nodeCount: number;
    triangleCount: number;
    volumeM3: number;
    bbox: { min: Vec3; max: Vec3; size: Vec3 };
  };
  errors: string[];
}

function buildPrimitive(node: FroyekNode, errors: string[]): TriMesh | null {
  switch (node.type) {
    case "box": {
      if (!node.size) {
        errors.push(`${node.id}: box membutuhkan size=[w,h,d]`);
        return null;
      }
      return boxMesh(node.size[0], node.size[1], node.size[2]);
    }
    case "cylinder": {
      if (!node.radius || !node.height) {
        errors.push(`${node.id}: cylinder membutuhkan radius dan height`);
        return null;
      }
      return cylinderMesh(node.radius, node.height, node.segments ?? 24);
    }
    case "prism": {
      if (!node.profile || !node.height) {
        errors.push(`${node.id}: prism membutuhkan profile=[[x,z],...] dan height`);
        return null;
      }
      return prismMesh(node.profile, node.height);
    }
    case "lathe": {
      if (!node.profile) {
        errors.push(`${node.id}: lathe membutuhkan profile=[[r,y],...]`);
        return null;
      }
      return latheMesh(node.profile, node.segments ?? 24);
    }
    case "sweep": {
      if (!node.profile || !node.path) {
        errors.push(`${node.id}: sweep membutuhkan profile=[[u,v],...] dan path=[[x,y,z],...]`);
        return null;
      }
      return sweepMesh(node.profile, node.path, node.closed ?? false);
    }
  }
}

function applyModifiers(mesh: TriMesh, node: FroyekNode): TriMesh {
  let current = mesh;
  for (const mod of node.modifiers) {
    if (mod.kind === "mirror") {
      const s: Vec3 = mod.axis === "x" ? [-1, 1, 1] : mod.axis === "y" ? [1, -1, 1] : [1, 1, -1];
      current = mergeMeshes([current, transformMesh(current, scaling(s[0], s[1], s[2]))]);
    } else if (mod.kind === "array") {
      const copies: TriMesh[] = [];
      for (let i = 0; i < mod.count; i++) {
        const t = composeTRS([mod.offset[0] * i, mod.offset[1] * i, mod.offset[2] * i]);
        copies.push(transformMesh(current, t));
      }
      current = mergeMeshes(copies);
    }
  }
  return current;
}

export function parseSceneV2(input: unknown): { scene: FroyekSceneV2 | null; errors: string[] } {
  const parsed = FroyekSceneV2Schema.safeParse(input);
  if (!parsed.success) {
    return { scene: null, errors: parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`) };
  }
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const n of parsed.data.nodes) {
    if (seen.has(n.id)) errors.push(`node duplikat: ${n.id}`);
    seen.add(n.id);
  }
  for (const b of parsed.data.booleans) {
    if (!seen.has(b.target)) errors.push(`boolean ${b.op}: target tidak ditemukan (${b.target})`);
    if (!seen.has(b.tool)) errors.push(`boolean ${b.op}: tool tidak ditemukan (${b.tool})`);
  }
  return { scene: errors.length ? null : parsed.data, errors };
}

/** Kompilasi FroyekSceneV2 → mesh per node + gabungan, dengan modifier & CSG boolean. */
export function compileSceneV2(scene: FroyekSceneV2): CompiledSceneV2 {
  const errors: string[] = [];
  if (scene.nodes.length > SCENE_RESOURCE_LIMITS.maxNodes) {
    return {
      sceneName: scene.name,
      nodes: {},
      combined: { positions: [], indices: [] },
      lights: scene.lights,
      sections: scene.sections,
      stats: { nodeCount: 0, triangleCount: 0, volumeM3: 0, bbox: boundingBox({ positions: [], indices: [] }) },
      errors: [`resource guard: nodes melebihi ${SCENE_RESOURCE_LIMITS.maxNodes}`],
    };
  }
  const materials = scene.materials;
  const nodes: Record<string, CompiledNode> = {};

  for (const node of scene.nodes) {
    if (node.hidden) continue;
    if (node.material && !materials[node.material]) {
      errors.push(`${node.id}: material tidak dikenal (${node.material})`);
    }
    let mesh = buildPrimitive(node, errors);
    if (!mesh) continue;
    mesh = applyModifiers(mesh, node);
    mesh = transformMesh(mesh, composeTRS(node.at, node.rotation, node.scale));
    if (!mesh.indices.length) {
      errors.push(`${node.id}: geometri kosong`);
      continue;
    }
    nodes[node.id] = {
      nodeId: node.id,
      material: node.material ?? "default",
      mesh,
      transformed: true,
    };
  }

  const consumedTools = new Set<string>();
  for (const b of scene.booleans) {
    const target = nodes[b.target];
    const tool = nodes[b.tool];
    if (!target || !tool) {
      errors.push(`boolean ${b.op}: mesh tidak tersedia (${b.target} ${b.op} ${b.tool})`);
      continue;
    }
    target.mesh = csgOp(b.op, target.mesh, tool.mesh);
    consumedTools.add(b.tool);
  }

  for (const id of consumedTools) delete nodes[id];

  const combined = mergeMeshes(Object.values(nodes).map((n) => n.mesh));
  if (triangleCount(combined) > SCENE_RESOURCE_LIMITS.maxTriangles) {
    errors.push(`resource guard: segitiga melebihi ${SCENE_RESOURCE_LIMITS.maxTriangles}`);
  }
  return {
    sceneName: scene.name,
    nodes,
    combined,
    lights: scene.lights,
    sections: scene.sections,
    stats: {
      nodeCount: Object.keys(nodes).length,
      triangleCount: triangleCount(combined),
      volumeM3: Math.abs(meshVolume(combined)),
      bbox: boundingBox(combined),
    },
    errors,
  };
}

export function createEmptySceneV2(name = "Froyek Scene"): FroyekSceneV2 {
  return FroyekSceneV2Schema.parse({ version: "2.0", name });
}
