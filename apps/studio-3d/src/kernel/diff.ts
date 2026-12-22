import { FroyekSceneV2Schema, type FroyekSceneV2 } from "./scene";

export interface SceneChanges {
  added: string[];
  removed: string[];
  changed: string[];
}

export interface SceneDiff {
  empty: boolean;
  nameChanged: boolean;
  cameraChanged: boolean;
  metaChanged: boolean;
  nodes: SceneChanges;
  materials: SceneChanges;
  lights: SceneChanges;
  sections: SceneChanges;
  booleans: { added: number; removed: number };
  lines: string[];
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(obj[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function diffById<T extends { id: string }>(
  label: string,
  prev: T[],
  next: T[],
): { changes: SceneChanges; lines: string[] } {
  const prevMap = new Map(prev.map((item) => [item.id, item]));
  const nextMap = new Map(next.map((item) => [item.id, item]));
  const added: string[] = [];
  const removed: string[] = [];
  const changed: string[] = [];
  for (const [id, item] of nextMap) {
    const before = prevMap.get(id);
    if (!before) added.push(id);
    else if (canonical(before) !== canonical(item)) changed.push(id);
  }
  for (const id of prevMap.keys()) {
    if (!nextMap.has(id)) removed.push(id);
  }
  const lines = [
    ...added.map((id) => `+ ${label} ${id}`),
    ...removed.map((id) => `- ${label} ${id}`),
    ...changed.map((id) => `~ ${label} ${id}`),
  ];
  return { changes: { added, removed, changed }, lines };
}

function multisetDiff<T>(prev: T[], next: T[]): { added: T[]; removed: T[] } {
  const pool = new Map<string, number>();
  for (const item of prev) {
    const key = canonical(item);
    pool.set(key, (pool.get(key) ?? 0) + 1);
  }
  const added: T[] = [];
  for (const item of next) {
    const key = canonical(item);
    const count = pool.get(key) ?? 0;
    if (count > 0) pool.set(key, count - 1);
    else added.push(item);
  }
  const nextPool = new Map<string, number>();
  for (const item of next) {
    const key = canonical(item);
    nextPool.set(key, (nextPool.get(key) ?? 0) + 1);
  }
  const removed: T[] = [];
  for (const item of prev) {
    const key = canonical(item);
    const count = nextPool.get(key) ?? 0;
    if (count > 0) nextPool.set(key, count - 1);
    else removed.push(item);
  }
  return { added, removed };
}

/** Bandingkan dua FroyekSceneV2 (kanonik via skema) menjadi daftar perubahan ringkas. */
export function diffSceneV2(prev: FroyekSceneV2 | null, next: FroyekSceneV2): SceneDiff {
  const a = FroyekSceneV2Schema.parse(prev ?? { version: "2.0" });
  const b = FroyekSceneV2Schema.parse(next);

  const nodeDiff = diffById("node", a.nodes, b.nodes);
  const materialDiff = diffById(
    "material",
    Object.entries(a.materials).map(([id, value]) => ({ id, value })),
    Object.entries(b.materials).map(([id, value]) => ({ id, value })),
  );
  const lightDiff = diffById("cahaya", a.lights, b.lights);
  const sectionDiff = diffById("section", a.sections, b.sections);
  const booleanDiff = multisetDiff(a.booleans, b.booleans);

  const nameChanged = a.name !== b.name;
  const cameraChanged = canonical(a.camera) !== canonical(b.camera);
  const metaChanged = canonical(a.meta) !== canonical(b.meta);

  const lines: string[] = [];
  if (nameChanged) lines.push(`~ nama: "${a.name}" → "${b.name}"`);
  lines.push(...nodeDiff.lines, ...materialDiff.lines, ...lightDiff.lines, ...sectionDiff.lines);
  for (const item of booleanDiff.added) lines.push(`+ boolean ${item.op} ${item.target} ${item.tool}`);
  for (const item of booleanDiff.removed) lines.push(`- boolean ${item.op} ${item.target} ${item.tool}`);
  if (cameraChanged) lines.push("~ kamera");
  if (metaChanged) lines.push("~ meta");

  return {
    empty: lines.length === 0,
    nameChanged,
    cameraChanged,
    metaChanged,
    nodes: nodeDiff.changes,
    materials: materialDiff.changes,
    lights: lightDiff.changes,
    sections: sectionDiff.changes,
    booleans: { added: booleanDiff.added.length, removed: booleanDiff.removed.length },
    lines,
  };
}
