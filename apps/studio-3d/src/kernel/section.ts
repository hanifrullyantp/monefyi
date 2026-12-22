import type { TriMesh, Vec3 } from "./mesh";

export type SectionAxis = "x" | "y" | "z";

const AXIS_INDEX: Record<SectionAxis, number> = { x: 0, y: 1, z: 2 };

function lerp(a: Vec3, b: Vec3, t: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/**
 * Potong mesh dengan bidang section (section cut). Mempertahankan sisi dengan
 * koordinat <= position (atau >= position bila `flip`). Tanpa tutup bidang potong.
 */
export function clipMeshByPlane(mesh: TriMesh, axis: SectionAxis, position: number, flip = false): TriMesh {
  const k = AXIS_INDEX[axis];
  const sign = flip ? -1 : 1;
  const dist = (p: Vec3) => sign * (p[k] - position);
  const p = mesh.positions;
  const out: number[] = [];
  const indices: number[] = [];
  const vertex = (i: number): Vec3 => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
  const pushTri = (a: Vec3, b: Vec3, c: Vec3) => {
    const base = out.length / 3;
    out.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    indices.push(base, base + 1, base + 2);
  };
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const poly = [vertex(mesh.indices[i]), vertex(mesh.indices[i + 1]), vertex(mesh.indices[i + 2])];
    const ds = poly.map(dist);
    if (ds.every((d) => d > 1e-9)) continue;
    if (ds.every((d) => d <= 1e-9)) {
      pushTri(poly[0], poly[1], poly[2]);
      continue;
    }
    const clipped: Vec3[] = [];
    for (let e = 0; e < 3; e++) {
      const a = poly[e];
      const b = poly[(e + 1) % 3];
      const da = ds[e];
      const db = ds[(e + 1) % 3];
      if (da <= 0) clipped.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
        clipped.push(lerp(a, b, da / (da - db)));
      }
    }
    for (let t = 1; t < clipped.length - 1; t++) pushTri(clipped[0], clipped[t], clipped[t + 1]);
  }
  return { positions: out, indices };
}

/**
 * Irisan mesh dengan bidang section sebagai segmen garis 2D/3D (untuk gambar
 * kerja & denah). Segmen duplikat dari dua segitiga bertetangga digabung.
 */
export function sliceMeshByPlane(mesh: TriMesh, axis: SectionAxis, position: number): Array<[Vec3, Vec3]> {
  const k = AXIS_INDEX[axis];
  const p = mesh.positions;
  const vertex = (i: number): Vec3 => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
  const seen = new Set<string>();
  const segments: Array<[Vec3, Vec3]> = [];
  const keyOf = (v: Vec3) => `${Math.round(v[0] * 1e4)}|${Math.round(v[1] * 1e4)}|${Math.round(v[2] * 1e4)}`;
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const tri = [vertex(mesh.indices[i]), vertex(mesh.indices[i + 1]), vertex(mesh.indices[i + 2])];
    const ds = tri.map((v) => v[k] - position);
    if (ds.every((d) => d > 1e-9) || ds.every((d) => d < -1e-9)) continue;
    const hits: Vec3[] = [];
    for (let e = 0; e < 3; e++) {
      const a = tri[e];
      const b = tri[(e + 1) % 3];
      const da = ds[e];
      const db = ds[(e + 1) % 3];
      if (Math.abs(da) <= 1e-9) {
        hits.push(a);
      } else if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
        hits.push(lerp(a, b, da / (da - db)));
      }
    }
    const uniq: Vec3[] = [];
    for (const h of hits) if (!uniq.some((u) => keyOf(u) === keyOf(h))) uniq.push(h);
    if (uniq.length < 2) continue;
    const seg: [Vec3, Vec3] = [uniq[0], uniq[1]];
    const ka = keyOf(seg[0]);
    const kb = keyOf(seg[1]);
    const key = ka < kb ? `${ka}~${kb}` : `${kb}~${ka}`;
    if (seen.has(key)) continue;
    seen.add(key);
    segments.push(seg);
  }
  return mergeCollinearSegments(segments);
}

function mergeCollinearSegments(segments: Array<[Vec3, Vec3]>): Array<[Vec3, Vec3]> {
  const list = segments.slice();
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const [a1, b1] = list[i];
        const [a2, b2] = list[j];
        const pairs: Array<[Vec3, Vec3, Vec3, Vec3]> = [
          [a1, b1, a2, b2],
          [a1, b1, b2, a2],
          [b1, a1, a2, b2],
          [b1, a1, b2, a2],
        ];
        for (const [p1, p2, q1, q2] of pairs) {
          const near = (u: Vec3, v: Vec3) => Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]) < 1e-6;
          if (!near(p2, q1)) continue;
          const d1 = [p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]];
          const d2 = [q2[0] - q1[0], q2[1] - q1[1], q2[2] - q1[2]];
          const l1 = Math.hypot(d1[0], d1[1], d1[2]);
          const l2 = Math.hypot(d2[0], d2[1], d2[2]);
          if (l1 < 1e-9 || l2 < 1e-9) continue;
          const cos = (d1[0] * d2[0] + d1[1] * d2[1] + d1[2] * d2[2]) / (l1 * l2);
          if (cos < 0.9999) continue;
          list[i] = [p1, q2];
          list.splice(j, 1);
          merged = true;
          break outer;
        }
      }
    }
  }
  return list;
}
