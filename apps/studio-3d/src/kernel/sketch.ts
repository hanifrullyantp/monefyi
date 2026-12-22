import { add3, cross3, dot3, len3, normalize3, scale3, sub3, transformMesh, translation, type TriMesh, type Vec3 } from "./mesh";
import { prismMesh, type Vec2 } from "./profile";

/** Padatan hasil sketsa 2D di bidang horizontal (y = baseY) lalu di-push/pull. */
export interface SketchSolid {
  profile: Vec2[];
  baseY: number;
  height: number;
}

export function sketchToMesh(solid: SketchSolid): TriMesh {
  return transformMesh(prismMesh(solid.profile, solid.height), translation(0, solid.baseY, 0));
}

/** Sketsa poligon di permukaan datar horizontal; `distance` positif ke atas, negatif ke bawah. */
export function sketchOnFace(profile: Vec2[], faceY: number, distance: number): SketchSolid {
  if (!Number.isFinite(distance) || distance === 0) {
    throw new Error("Push/Pull membutuhkan jarak bukan nol");
  }
  return distance > 0
    ? { profile, baseY: faceY, height: distance }
    : { profile, baseY: faceY + distance, height: -distance };
}

/** Push/Pull berikutnya pada wajah atas padatan; tinggi baru harus > 0. */
export function pushPull(solid: SketchSolid, delta: number): SketchSolid {
  const next = solid.height + delta;
  if (!Number.isFinite(delta) || next <= 1e-6) {
    throw new Error(`Push/Pull ${delta} m membuat tinggi padatan tidak valid (${next.toFixed(3)} m)`);
  }
  return { ...solid, height: next };
}

export interface VcbValue {
  raw: string;
  meters: number;
  display: string;
}

export function formatLength(meters: number): string {
  if (Math.abs(meters) >= 1) return `${meters.toFixed(2)} m`;
  if (Math.abs(meters) >= 0.01) return `${(meters * 100).toFixed(1)} cm`;
  return `${(meters * 1000).toFixed(0)} mm`;
}

/**
 * Measurement Box (VCB) ala SketchUp: menerima angka polos (meter) atau
 * dengan satuan mm/cm/m, koma atau titik desimal. Mengembalikan null bila tidak valid.
 */
export function parseVcb(input: string): VcbValue | null {
  const raw = input.trim();
  if (!raw) return null;
  const m = /^([+-]?\d+(?:[.,]\d+)?)\s*(mm|cm|m)?$/i.exec(raw);
  if (!m) return null;
  const value = Number(m[1].replace(",", "."));
  if (!Number.isFinite(value)) return null;
  const unit = (m[2] ?? "m").toLowerCase();
  const factor = unit === "mm" ? 0.001 : unit === "cm" ? 0.01 : 1;
  const meters = value * factor;
  return { raw, meters, display: formatLength(meters) };
}

export type SnapKind = "endpoint" | "midpoint" | "edge" | "axis";

export interface SnapTarget {
  kind: "endpoint" | "midpoint" | "edge";
  pos: Vec3;
  /** Untuk `edge`: titik ujung segmen. */
  edgeEnd?: Vec3;
  label: string;
}

export interface SnapOptions {
  /** Toleransi tangkap dalam meter (default 0.12 m ≈ 12 cm). */
  tolerance?: number;
  axisLock?: "x" | "y" | "z";
  axisOrigin?: Vec3;
}

export interface SnapResult {
  pos: Vec3;
  kind: SnapKind;
  distance: number;
  label: string;
}

const vkey = (p: Vec3) => `${Math.round(p[0] * 1e5)}|${Math.round(p[1] * 1e5)}|${Math.round(p[2] * 1e5)}`;

/** Kumpulkan titik ujung, titik tengah, dan tepi fitur (bukan diagonal triangulasi) sebagai target inferensi. */
export function collectSnapTargets(mesh: TriMesh): SnapTarget[] {
  const p = mesh.positions;
  const vertex = (i: number): Vec3 => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
  const faceNormal = (tri: [number, number, number]): Vec3 => {
    const a = vertex(tri[0]);
    const b = vertex(tri[1]);
    const c = vertex(tri[2]);
    const n = cross3(sub3(b, a), sub3(c, a));
    return normalize3(n);
  };
  const edgeNormals = new Map<string, Vec3[]>();
  const edgeEnds = new Map<string, [Vec3, Vec3]>();
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const tri: [number, number, number] = [mesh.indices[i], mesh.indices[i + 1], mesh.indices[i + 2]];
    const n = faceNormal(tri);
    for (let e = 0; e < 3; e++) {
      const a = vertex(tri[e]);
      const b = vertex(tri[(e + 1) % 3]);
      const ka = vkey(a);
      const kb = vkey(b);
      if (ka === kb) continue;
      const key = ka < kb ? `${ka}>${kb}` : `${kb}>${ka}`;
      const list = edgeNormals.get(key) ?? [];
      list.push(n);
      edgeNormals.set(key, list);
      if (!edgeEnds.has(key)) edgeEnds.set(key, [a, b]);
    }
  }
  const seenVertices = new Set<string>();
  const out: SnapTarget[] = [];
  for (const [key, normals] of edgeNormals) {
    // tepi batas (1 segitiga) atau tepi lipatan (normal berbeda) = tepi fitur nyata
    const isFeature = normals.length === 1 || dot3(normals[0], normals[1]) < 0.999;
    if (!isFeature) continue;
    const [a, b] = edgeEnds.get(key)!;
    for (const v of [a, b]) {
      const kv = vkey(v);
      if (!seenVertices.has(kv)) {
        seenVertices.add(kv);
        out.push({ kind: "endpoint", pos: v, label: "Titik ujung" });
      }
    }
    const mid: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    out.push({ kind: "midpoint", pos: mid, label: "Titik tengah" });
    out.push({ kind: "edge", pos: a, edgeEnd: b, label: "Tepi" });
  }
  return out;
}

function closestOnSegment(p: Vec3, a: Vec3, b: Vec3): Vec3 {
  const ab = sub3(b, a);
  const denom = dot3(ab, ab);
  if (denom < 1e-18) return a;
  const t = Math.max(0, Math.min(1, dot3(sub3(p, a), ab) / denom));
  return add3(a, scale3(ab, t));
}

/**
 * Snapping inference: titik ujung > titik tengah > tepi terdekat dalam toleransi,
 * lalu kunci sumbu (axis lock) bila aktif. Mengembalikan null bila tak ada kandidat.
 */
export function inferSnap(cursor: Vec3, targets: SnapTarget[], opts: SnapOptions = {}): SnapResult | null {
  const tolerance = opts.tolerance ?? 0.12;
  const priority: Record<SnapKind, number> = { endpoint: 0, midpoint: 1, edge: 2, axis: 3 };
  let best: SnapResult | null = null;
  for (const t of targets) {
    const pos = t.kind === "edge" && t.edgeEnd ? closestOnSegment(cursor, t.pos, t.edgeEnd) : t.pos;
    const d = len3(sub3(cursor, pos));
    if (d > tolerance) continue;
    const candidate: SnapResult = { pos, kind: t.kind, distance: d, label: t.label };
    if (
      !best ||
      priority[candidate.kind] < priority[best.kind] ||
      (priority[candidate.kind] === priority[best.kind] && d < best.distance)
    ) {
      best = candidate;
    }
  }
  if (best) return best;
  if (opts.axisLock) {
    const origin = opts.axisOrigin ?? ([0, 0, 0] as Vec3);
    const axisIdx = opts.axisLock === "x" ? 0 : opts.axisLock === "y" ? 1 : 2;
    const pos: Vec3 = [origin[0], origin[1], origin[2]];
    pos[axisIdx] = cursor[axisIdx];
    return {
      pos,
      kind: "axis",
      distance: len3(sub3(cursor, pos)),
      label: `Sumbu ${opts.axisLock.toUpperCase()}`,
    };
  }
  return null;
}
