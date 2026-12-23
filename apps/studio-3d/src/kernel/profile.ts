import {
  add3,
  cross3,
  normalize3,
  scale3,
  sub3,
  type TriMesh,
  type Vec3,
} from "./mesh";

export type Vec2 = [number, number];

function signedArea2D(points: Vec2[]): number {
  let s = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

function cross2(a: Vec2, b: Vec2, c: Vec2): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function pointInTriangle(p: Vec2, a: Vec2, b: Vec2, c: Vec2): boolean {
  const d1 = cross2(a, b, p);
  const d2 = cross2(b, c, p);
  const d3 = cross2(c, a, p);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

/**
 * Ear-clipping untuk poligon sederhana (cembung atau cekung).
 * Mengembalikan indeks segitiga; untuk kontur CCW (shoelace positif) segitiga
 * juga CCW. Kontur dide-duplikasi di akhir tidak diharapkan (titik terakhir ≠ pertama).
 */
export function triangulatePolygon(contour: Vec2[]): number[] {
  const n = contour.length;
  if (n < 3) return [];
  const ccw = signedArea2D(contour) > 0;
  const idx: number[] = [];
  for (let i = 0; i < n; i++) idx.push(ccw ? i : n - 1 - i);
  const tris: number[] = [];
  let guard = 0;
  while (idx.length > 3 && guard < n * n * 2) {
    guard++;
    let clipped = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length];
      const b = idx[i];
      const c = idx[(i + 1) % idx.length];
      const pa = contour[a];
      const pb = contour[b];
      const pc = contour[c];
      if (cross2(pa, pb, pc) <= 1e-12) continue;
      let contains = false;
      for (const j of idx) {
        if (j === a || j === b || j === c) continue;
        if (pointInTriangle(contour[j], pa, pb, pc)) {
          contains = true;
          break;
        }
      }
      if (contains) continue;
      tris.push(a, b, c);
      idx.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  for (let i = 1; i < idx.length - 1; i++) tris.push(idx[0], idx[i], idx[i + 1]);
  return tris;
}

function cleanContour(pts: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const p of pts) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 1e-9) out.push([p[0], p[1]]);
  }
  if (out.length > 1) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= 1e-9) out.pop();
  }
  return out;
}

function toPositive(contour: Vec2[]): Vec2[] {
  return signedArea2D(contour) >= 0 ? contour : contour.slice().reverse();
}

function addQuad(indices: number[], a: number, b: number, c: number, d: number): void {
  indices.push(a, b, c, a, c, d);
}

/** Ekstrusi profil 2D (x, z) sepanjang sumbu +Y dari 0 ke `height`. */
export function prismMesh(rawProfile: Vec2[], height: number): TriMesh {
  const profile = toPositive(cleanContour(rawProfile));
  const n = profile.length;
  if (n < 3 || height <= 0) return { positions: [], indices: [] };
  const positions: number[] = [];
  for (const [x, z] of profile) positions.push(x, 0, z);
  for (const [x, z] of profile) positions.push(x, height, z);
  const tris = triangulatePolygon(profile);
  const indices: number[] = [];
  for (let i = 0; i < tris.length; i += 3) {
    // tutup bawah (-Y): urutan asli CCW-2D → normal -Y
    indices.push(tris[i], tris[i + 1], tris[i + 2]);
    // tutup atas (+Y): balik urutan
    indices.push(tris[i] + n, tris[i + 2] + n, tris[i + 1] + n);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const b0 = i;
    const b1 = j;
    const t0 = i + n;
    const t1 = j + n;
    // sisi luar untuk kontur shoelace positif
    indices.push(b0, t1, b1, b0, t0, t1);
  }
  return { positions, indices };
}

/** Balok berpusat di XZ, alas di y=0. */
export function boxMesh(w: number, h: number, d: number): TriMesh {
  const x0 = -w / 2, x1 = w / 2;
  const z0 = -d / 2, z1 = d / 2;
  const positions = [
    x0, 0, z0, x1, 0, z0, x1, 0, z1, x0, 0, z1,
    x0, h, z0, x1, h, z0, x1, h, z1, x0, h, z1,
  ];
  const indices: number[] = [];
  addQuad(indices, 0, 1, 2, 3); // bawah -Y
  addQuad(indices, 4, 7, 6, 5); // atas +Y
  addQuad(indices, 0, 4, 5, 1); // depan -Z
  addQuad(indices, 3, 2, 6, 7); // belakang +Z
  addQuad(indices, 0, 3, 7, 4); // kiri -X
  addQuad(indices, 1, 5, 6, 2); // kanan +X
  return { positions, indices };
}

/** Silinder berpusat di sumbu Y, alas di y=0. */
export function cylinderMesh(radius: number, height: number, segments = 24): TriMesh {
  const seg = Math.max(3, Math.floor(segments));
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    positions.push(x, 0, z, x, height, z);
  }
  const cb = positions.length / 3;
  positions.push(0, 0, 0);
  const ct = positions.length / 3;
  positions.push(0, height, 0);
  for (let i = 0; i < seg; i++) {
    const j = (i + 1) % seg;
    const b0 = i * 2, t0 = i * 2 + 1, b1 = j * 2, t1 = j * 2 + 1;
    indices.push(b0, t1, b1, b0, t0, t1);
    indices.push(ct, t1, t0);
    indices.push(cb, b0, b1);
  }
  return { positions, indices };
}

/** Profil (radius, y) diputar mengelilingi sumbu Y. */
export function latheMesh(rawProfile: Vec2[], segments = 24): TriMesh {
  const seg = Math.max(3, Math.floor(segments));
  const profile = rawProfile.slice().sort((a, b) => a[1] - b[1]);
  if (profile.length < 2) return { positions: [], indices: [] };
  const positions: number[] = [];
  const indices: number[] = [];
  const ringStart: number[] = [];
  for (const [r, y] of profile) {
    ringStart.push(positions.length / 3);
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      positions.push(Math.cos(a) * r, y, Math.sin(a) * r);
    }
  }
  for (let j = 0; j < profile.length - 1; j++) {
    const lo = ringStart[j];
    const hi = ringStart[j + 1];
    for (let i = 0; i < seg; i++) {
      const k = (i + 1) % seg;
      const p00 = lo + i, p01 = lo + k, p10 = hi + i, p11 = hi + k;
      const a = positions[p00 * 3], ay = positions[p00 * 3 + 1], az = positions[p00 * 3 + 2];
      const b = positions[p11 * 3], by = positions[p11 * 3 + 1], bz = positions[p11 * 3 + 2];
      const c = positions[p01 * 3], cy = positions[p01 * 3 + 1], cz = positions[p01 * 3 + 2];
      const area = Math.abs(
        (b - a) * (cy - ay) - (c - a) * (by - ay) +
        (b - a) * (cz - az) - (c - a) * (bz - az) +
        (by - ay) * (cz - az) - (cy - ay) * (bz - az),
      );
      if (area < 1e-12) continue;
      indices.push(p00, p10, p11, p00, p11, p01);
    }
  }
  const bottom = profile[0];
  const top = profile[profile.length - 1];
  if (bottom[0] > 1e-9) {
    const c = positions.length / 3;
    positions.push(0, bottom[1], 0);
    const lo = ringStart[0];
    for (let i = 0; i < seg; i++) indices.push(c, lo + i, lo + ((i + 1) % seg));
  }
  if (top[0] > 1e-9) {
    const c = positions.length / 3;
    positions.push(0, top[1], 0);
    const hi = ringStart[ringStart.length - 1];
    for (let i = 0; i < seg; i++) indices.push(c, hi + ((i + 1) % seg), hi + i);
  }
  return { positions, indices };
}

function tangentAt(path: Vec3[], k: number, closed: boolean): Vec3 {
  const n = path.length;
  const prev = closed ? path[(k - 1 + n) % n] : path[Math.max(0, k - 1)];
  const next = closed ? path[(k + 1) % n] : path[Math.min(n - 1, k + 1)];
  const tangent = normalize3(sub3(next, prev));
  return tangent[0] === 0 && tangent[1] === 0 && tangent[2] === 0 ? [1, 0, 0] : tangent;
}

function sweepFrames(path: Vec3[], closed: boolean): Array<{ tangent: Vec3; side: Vec3; normal: Vec3 }> {
  const frames: Array<{ tangent: Vec3; side: Vec3; normal: Vec3 }> = [];
  for (let k = 0; k < path.length; k++) {
    const tangent = tangentAt(path, k, closed);
    if (k === 0) {
      const ref: Vec3 = Math.abs(tangent[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      const side = normalize3(cross3(ref, tangent));
      frames.push({ tangent, side, normal: normalize3(cross3(tangent, side)) });
      continue;
    }
    const previous = frames[k - 1];
    const projected = sub3(previous.side, scale3(tangent, previous.side[0] * tangent[0] + previous.side[1] * tangent[1] + previous.side[2] * tangent[2]));
    let side = normalize3(projected);
    if (side[0] === 0 && side[1] === 0 && side[2] === 0) {
      const ref: Vec3 = Math.abs(tangent[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      side = normalize3(cross3(ref, tangent));
    }
    frames.push({ tangent, side, normal: normalize3(cross3(tangent, side)) });
  }
  return frames;
}

/**
 * Sweep / Follow-Me: profil 2D (u,v) disapu sepanjang polyline 3D.
 * Profil (u sepanjang `side`, v sepanjang `normal`) harus kontur tertutup.
 */
export function sweepMesh(rawProfile: Vec2[], path: Vec3[], closed = false): TriMesh {
  const profile = toPositive(cleanContour(rawProfile));
  const pts = path.slice();
  if (closed && pts.length > 1) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1], first[2] - last[2]) <= 1e-9) pts.pop();
  }
  if (profile.length < 3 || pts.length < 2) return { positions: [], indices: [] };
  const m = profile.length;
  const stationCount = pts.length;
  const positions: number[] = [];
  const frames = sweepFrames(pts, closed);
  for (let k = 0; k < stationCount; k++) {
    const { side, normal } = frames[k];
    const p = pts[k];
    for (const [u, v] of profile) {
      const q = add3(p, add3(scale3(side, u), scale3(normal, v)));
      positions.push(q[0], q[1], q[2]);
    }
  }
  const indices: number[] = [];
  const segCount = closed ? stationCount : stationCount - 1;
  for (let k = 0; k < segCount; k++) {
    const a0 = k * m;
    const b0 = ((k + 1) % stationCount) * m;
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      indices.push(a0 + i, a0 + j, b0 + j, a0 + i, b0 + j, b0 + i);
    }
  }
  const tris = triangulatePolygon(profile);
  if (!closed) {
    const startBase = 0;
    const endBase = (stationCount - 1) * m;
    for (let i = 0; i < tris.length; i += 3) {
      // tutup awal menghadap -tangent (urutan dibalik), tutup akhir +tangent
      indices.push(startBase + tris[i], startBase + tris[i + 2], startBase + tris[i + 1]);
      indices.push(endBase + tris[i], endBase + tris[i + 1], endBase + tris[i + 2]);
    }
  }
  return { positions, indices };
}
