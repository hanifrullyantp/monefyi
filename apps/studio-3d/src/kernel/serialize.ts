import { FroyekSceneV2Schema, type FroyekSceneV2 } from "./scene";
import type { SketchSolid } from "./sketch";
import type { Vec3 } from "./mesh";
import type { Vec2 } from "./profile";

function fmt(n: number): string {
  if (!Number.isFinite(n)) return "0";
  const rounded = Math.round(n * 1e6) / 1e6;
  return Object.is(rounded, -0) ? "0" : String(rounded);
}

function vec3(v: number[]): string {
  return v.map(fmt).join(",");
}

function pairs(points: Vec2[]): string {
  return points.map(([x, y]) => `(${fmt(x)},${fmt(y)})`).join(";");
}

function triples(points: Vec3[]): string {
  return points.map(([x, y, z]) => `(${fmt(x)},${fmt(y)},${fmt(z)})`).join(";");
}

function cleanName(name: string): string {
  const cleaned = name.replace(/[\r\n]+/g, " ").replace(/#|\/\//g, " ").trim();
  return cleaned || "Froyek Scene";
}

function buildIdMap(ids: string[]): Map<string, string> {
  const map = new Map<string, string>();
  const used = new Set<string>();
  for (const raw of ids) {
    let base = raw.replace(/[^A-Za-z0-9_.-]+/g, "_").replace(/^_+|_+$/g, "") || "id";
    if (/^\d/.test(base)) base = `n_${base}`;
    let candidate = base;
    let n = 2;
    while (used.has(candidate)) candidate = `${base}_${n++}`;
    used.add(candidate);
    map.set(raw, candidate);
  }
  return map;
}

/** Serialisasi FroyekSceneV2 ke JSON kanonik (tervalidasi skema). */
export function serializeSceneV2(scene: FroyekSceneV2, pretty = true): string {
  const parsed = FroyekSceneV2Schema.parse(scene);
  return JSON.stringify(parsed, null, pretty ? 2 : undefined);
}

/** Serialisasi FroyekSceneV2 ke FroyekDSL (.f3d) yang dapat dibaca ulang `parseFroyekDsl`. */
export function serializeFroyekDsl(scene: FroyekSceneV2): string {
  const s = FroyekSceneV2Schema.parse(scene);
  const lines: string[] = [];
  const matIds = buildIdMap(Object.keys(s.materials));
  const nodeIds = buildIdMap(s.nodes.map((n) => n.id));

  lines.push("# FroyekDSL (.f3d) — dihasilkan dari FroyekSceneV2");
  lines.push(`scene ${cleanName(s.name)}`);

  for (const [rawId, m] of Object.entries(s.materials)) {
    const parts = [
      `material ${matIds.get(rawId)}`,
      `color=${m.baseColor}`,
      `roughness=${fmt(m.roughness)}`,
      `metalness=${fmt(m.metalness)}`,
    ];
    if (m.emissive) parts.push(`emissive=${m.emissive}`);
    if (m.emissiveIntensity !== undefined) parts.push(`intensity=${fmt(m.emissiveIntensity)}`);
    if (m.opacity !== 1) parts.push(`opacity=${fmt(m.opacity)}`);
    parts.push(`texture=${m.texture}`);
    lines.push(parts.join(" "));
  }

  for (const n of s.nodes) {
    const cmd = n.type === "cylinder" ? "cyl" : n.type;
    const parts = [`${cmd} ${nodeIds.get(n.id)}`];
    if (n.at.some((x) => x !== 0)) parts.push(`at=${vec3(n.at)}`);
    if (n.rotation.some((x) => x !== 0)) parts.push(`rot=${vec3(n.rotation)}`);
    if (n.scale.some((x) => x !== 1)) parts.push(`scale=${vec3(n.scale)}`);
    if (n.material !== undefined) parts.push(`material=${matIds.get(n.material) ?? n.material}`);
    if (n.hidden) parts.push("hidden=1");
    if (n.type === "box" && n.size) parts.push(`size=${vec3(n.size)}`);
    if (n.type === "cylinder") {
      if (n.radius !== undefined) parts.push(`r=${fmt(n.radius)}`);
      if (n.height !== undefined) parts.push(`h=${fmt(n.height)}`);
      if (n.segments !== undefined) parts.push(`seg=${n.segments}`);
    }
    if (n.type === "prism") {
      if (n.profile) parts.push(`profile=${pairs(n.profile)}`);
      if (n.height !== undefined) parts.push(`h=${fmt(n.height)}`);
    }
    if (n.type === "sweep") {
      if (n.profile) parts.push(`profile=${pairs(n.profile)}`);
      if (n.path) parts.push(`path=${triples(n.path)}`);
      if (n.closed) parts.push("closed=1");
    }
    if (n.type === "lathe") {
      if (n.profile) parts.push(`profile=${pairs(n.profile)}`);
      if (n.segments !== undefined) parts.push(`seg=${n.segments}`);
    }
    lines.push(parts.join(" "));
  }

  for (const n of s.nodes) {
    const id = nodeIds.get(n.id)!;
    for (const mod of n.modifiers) {
      if (mod.kind === "array") lines.push(`array ${id} count=${mod.count} offset=${vec3(mod.offset)}`);
      else lines.push(`mirror ${id} axis=${mod.axis}`);
    }
  }

  for (const b of s.booleans) {
    lines.push(`bool ${b.op} ${nodeIds.get(b.target) ?? b.target} ${nodeIds.get(b.tool) ?? b.tool}`);
  }

  for (const l of s.lights) {
    const parts = [
      `light ${buildIdMap([l.id]).get(l.id)}`,
      `type=${l.type}`,
      `at=${vec3(l.at)}`,
      `intensity=${fmt(l.intensity)}`,
      `color=${l.color}`,
    ];
    if (l.distance !== undefined) parts.push(`distance=${fmt(l.distance)}`);
    if (l.angle !== undefined) parts.push(`angle=${fmt(l.angle)}`);
    if (l.castShadow) parts.push("shadow=1");
    lines.push(parts.join(" "));
  }

  for (const sec of s.sections) {
    const parts = [
      `section ${sec.id.replace(/[^A-Za-z0-9_.-]+/g, "_")}`,
      `axis=${sec.axis}`,
      `pos=${fmt(sec.position)}`,
    ];
    if (sec.flip) parts.push("flip=1");
    lines.push(parts.join(" "));
  }

  if (s.camera) {
    lines.push(`camera at=${vec3(s.camera.at)} target=${vec3(s.camera.target)} fov=${fmt(s.camera.fov)}`);
  }

  return `${lines.join("\n")}\n`;
}

/** Bungkus padatan hasil sketsa/Push-Pull menjadi FroyekSceneV2 (node prism) untuk ekspor. */
export function sceneFromSketchSolid(solid: SketchSolid, name = "Sketsa Bebas"): FroyekSceneV2 {
  return FroyekSceneV2Schema.parse({
    version: "2.0",
    name,
    materials: {
      beton: { baseColor: "#d8d2c7", roughness: 0.72, metalness: 0.03, opacity: 1, texture: "concrete" },
    },
    nodes: [
      {
        id: "sketsa",
        type: "prism",
        at: [0, solid.baseY, 0],
        profile: solid.profile,
        height: solid.height,
        material: "beton",
      },
    ],
  });
}
