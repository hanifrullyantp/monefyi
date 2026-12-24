import type { Pt2D } from './contract';

export interface RoofSurfaceTriangle {
  a: Pt2D;
  b: Pt2D;
  c: Pt2D;
  heightA: number;
  heightB: number;
  heightC: number;
}

export type RoofSurfaceMode = 'hip' | 'gable' | 'shed' | 'flat';

const EPS = 1e-8;
const KEY_SCALE = 1e7;

function signedArea(poly: Pt2D[]): number {
  return poly.reduce((sum, p, i) => {
    const n = poly[(i + 1) % poly.length];
    return sum + p.x * n.z - n.x * p.z;
  }, 0) / 2;
}

function pointInPoly(p: Pt2D, poly: Pt2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if ((a.z > p.z) !== (b.z > p.z) && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

function bounds(poly: Pt2D[]) {
  return {
    minX: Math.min(...poly.map((p) => p.x)),
    maxX: Math.max(...poly.map((p) => p.x)),
    minZ: Math.min(...poly.map((p) => p.z)),
    maxZ: Math.max(...poly.map((p) => p.z)),
  };
}

function isOrthogonal(poly: Pt2D[]): boolean {
  return poly.every((p, i) => {
    const n = poly[(i + 1) % poly.length];
    return Math.abs(p.x - n.x) < EPS || Math.abs(p.z - n.z) < EPS;
  });
}

function pointSegmentChebyshev(p: Pt2D, a: Pt2D, b: Pt2D): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  if (Math.abs(dx) < EPS) {
    const lo = Math.min(a.z, b.z);
    const hi = Math.max(a.z, b.z);
    return Math.max(Math.abs(p.x - a.x), Math.max(0, Math.max(lo - p.z, p.z - hi)));
  }
  if (Math.abs(dz) < EPS) {
    const lo = Math.min(a.x, b.x);
    const hi = Math.max(a.x, b.x);
    return Math.max(Math.abs(p.z - a.z), Math.max(0, Math.max(lo - p.x, p.x - hi)));
  }
  // Non-orthogonal fallback: convex 1D minimization of L-infinity distance on segment.
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 48; i++) {
    const m1 = (2 * lo + hi) / 3;
    const m2 = (lo + 2 * hi) / 3;
    const d1 = Math.max(Math.abs(p.x - (a.x + dx * m1)), Math.abs(p.z - (a.z + dz * m1)));
    const d2 = Math.max(Math.abs(p.x - (a.x + dx * m2)), Math.abs(p.z - (a.z + dz * m2)));
    if (d1 <= d2) hi = m2;
    else lo = m1;
  }
  const t = (lo + hi) / 2;
  return Math.max(Math.abs(p.x - (a.x + dx * t)), Math.abs(p.z - (a.z + dz * t)));
}

export function chebyshevDistanceToBoundary(p: Pt2D, poly: Pt2D[]): number {
  let nearest = Infinity;
  for (let i = 0; i < poly.length; i++) nearest = Math.min(nearest, pointSegmentChebyshev(p, poly[i], poly[(i + 1) % poly.length]));
  return nearest;
}

function cleanPolygon(poly: Pt2D[]): Pt2D[] {
  const out: Pt2D[] = [];
  for (const p of poly) {
    const snapped = { x: Math.round(p.x * 1e7) / 1e7, z: Math.round(p.z * 1e7) / 1e7 };
    if (!out.length || Math.hypot(snapped.x - out[out.length - 1].x, snapped.z - out[out.length - 1].z) > EPS) out.push(snapped);
  }
  if (out.length > 2 && Math.hypot(out[0].x - out[out.length - 1].x, out[0].z - out[out.length - 1].z) <= EPS) out.pop();
  return out;
}

function clipHalfPlane(poly: Pt2D[], A: number, B: number, C: number): Pt2D[] {
  if (poly.length < 3) return [];
  const result: Pt2D[] = [];
  const value = (p: Pt2D) => A * p.x + B * p.z - C;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const va = value(a);
    const vb = value(b);
    const inA = va <= EPS;
    const inB = vb <= EPS;
    if (inA) result.push(a);
    if (inA !== inB) {
      const t = va / (va - vb);
      result.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    }
  }
  const clean = cleanPolygon(result);
  return clean.length >= 3 && Math.abs(signedArea(clean)) > EPS ? clean : [];
}

function splitByLine(poly: Pt2D[], A: number, B: number, C: number): Pt2D[][] {
  const min = Math.min(...poly.map((p) => A * p.x + B * p.z - C));
  const max = Math.max(...poly.map((p) => A * p.x + B * p.z - C));
  if (min >= -EPS || max <= EPS) return [poly];
  const negative = clipHalfPlane(poly, A, B, C);
  const positive = clipHalfPlane(poly, -A, -B, -C);
  return [negative, positive].filter((p) => p.length >= 3);
}

function lineKey(A: number, B: number, C: number): string {
  const norm = Math.hypot(A, B);
  A /= norm;
  B /= norm;
  C /= norm;
  if (A < -EPS || (Math.abs(A) <= EPS && B < 0)) { A = -A; B = -B; C = -C; }
  return `${Math.round(A * KEY_SCALE)}:${Math.round(B * KEY_SCALE)}:${Math.round(C * KEY_SCALE)}`;
}

function arrangementLines(eave: Pt2D[]): [number, number, number][] {
  const xs = [...new Set(eave.map((p) => Number(p.x.toFixed(7))))].sort((a, b) => a - b);
  const zs = [...new Set(eave.map((p) => Number(p.z.toFixed(7))))].sort((a, b) => a - b);
  const lines = new Map<string, [number, number, number]>();
  const add = (A: number, B: number, C: number) => lines.set(lineKey(A, B, C), [A, B, C]);
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) add(1, 0, (xs[i] + xs[j]) / 2);
  for (let i = 0; i < zs.length; i++) for (let j = i + 1; j < zs.length; j++) add(0, 1, (zs[i] + zs[j]) / 2);
  for (const x of xs) for (const z of zs) {
    add(1, 1, x + z);
    add(1, -1, x - z);
  }
  return [...lines.values()];
}

function maximalRectangles(eave: Pt2D[]): { minX: number; maxX: number; minZ: number; maxZ: number }[] {
  if (!isOrthogonal(eave)) return [];
  const xs = [...new Set(eave.map((p) => p.x))].sort((a, b) => a - b);
  const zs = [...new Set(eave.map((p) => p.z))].sort((a, b) => a - b);
  const candidates: { minX: number; maxX: number; minZ: number; maxZ: number }[] = [];
  for (let xi = 0; xi < xs.length - 1; xi++) for (let xj = xi + 1; xj < xs.length; xj++) {
    for (let zi = 0; zi < zs.length - 1; zi++) for (let zj = zi + 1; zj < zs.length; zj++) {
      const r = { minX: xs[xi], maxX: xs[xj], minZ: zs[zi], maxZ: zs[zj] };
      const samples: Pt2D[] = [
        { x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 },
        { x: (r.minX + r.maxX) / 2, z: r.minZ }, { x: (r.minX + r.maxX) / 2, z: r.maxZ },
        { x: r.minX, z: (r.minZ + r.maxZ) / 2 }, { x: r.maxX, z: (r.minZ + r.maxZ) / 2 },
      ];
      if (samples.every((p) => pointInPoly(p, eave))) candidates.push(r);
    }
  }
  return candidates.filter((r) => !candidates.some((q) => q !== r && q.minX <= r.minX + EPS && q.maxX >= r.maxX - EPS && q.minZ <= r.minZ + EPS && q.maxZ >= r.maxZ - EPS && (q.maxX - q.minX) * (q.maxZ - q.minZ) > (r.maxX - r.minX) * (r.maxZ - r.minZ) + EPS));
}

export function maximalRoofRectangles(eave: Pt2D[]) {
  return maximalRectangles(eave);
}

function triangulateSimplePolygon(poly: Pt2D[]): Pt2D[][] {
  const points = signedArea(poly) >= 0 ? [...poly] : [...poly].reverse();
  const indices = points.map((_, i) => i);
  const triangles: Pt2D[][] = [];
  const cross = (a: Pt2D, b: Pt2D, c: Pt2D) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
  const inTriangle = (p: Pt2D, a: Pt2D, b: Pt2D, c: Pt2D) =>
    cross(a, b, p) >= -EPS && cross(b, c, p) >= -EPS && cross(c, a, p) >= -EPS;
  let guard = points.length * points.length;
  while (indices.length > 3 && guard-- > 0) {
    let ear = -1;
    for (let i = 0; i < indices.length; i++) {
      const ia = indices[(i - 1 + indices.length) % indices.length];
      const ib = indices[i];
      const ic = indices[(i + 1) % indices.length];
      const a = points[ia];
      const b = points[ib];
      const c = points[ic];
      if (cross(a, b, c) <= EPS) continue;
      if (indices.some((idx) => idx !== ia && idx !== ib && idx !== ic && inTriangle(points[idx], a, b, c))) continue;
      triangles.push([a, b, c]);
      ear = i;
      break;
    }
    if (ear < 0) return [];
    indices.splice(ear, 1);
  }
  if (indices.length === 3) triangles.push(indices.map((i) => points[i]));
  return triangles;
}

function gableHeight(p: Pt2D, wings: ReturnType<typeof maximalRectangles>, tanPitch: number): number {
  let height = 0;
  for (const r of wings) {
    if (p.x < r.minX - EPS || p.x > r.maxX + EPS || p.z < r.minZ - EPS || p.z > r.maxZ + EPS) continue;
    const dx = r.maxX - r.minX;
    const dz = r.maxZ - r.minZ;
    const across = dx >= dz ? Math.min(p.z - r.minZ, r.maxZ - p.z) : Math.min(p.x - r.minX, r.maxX - p.x);
    height = Math.max(height, Math.max(0, across) * tanPitch);
  }
  return height;
}

/** Exact global line arrangement; all resulting triangle edges are conforming. */
export function buildRoofSurfaceTriangles(
  footprint: Pt2D[],
  eave: Pt2D[],
  pitchDeg: number,
  mode: RoofSurfaceMode = 'hip',
): RoofSurfaceTriangle[] {
  if (footprint.length < 3 || eave.length < 3) return [];
  const polygon = signedArea(eave) >= 0 ? eave : [...eave].reverse();
  const bb = bounds(polygon);
  const xs = [...new Set(polygon.map((p) => p.x))].sort((a, b) => a - b);
  const zs = [...new Set(polygon.map((p) => p.z))].sort((a, b) => a - b);
  const lines = arrangementLines(polygon);
  const tanPitch = Math.tan((Math.max(0, Math.min(55, pitchDeg)) * Math.PI) / 180);
  const wings = mode === 'gable' ? maximalRectangles(polygon) : [];
  const triangles: RoofSurfaceTriangle[] = [];
  const height = (p: Pt2D) => {
    if (mode === 'flat') return 0;
    if (mode === 'shed') return Math.max(0, bb.maxZ - p.z) * tanPitch;
    if (mode === 'gable') return gableHeight(p, wings, tanPitch);
    return chebyshevDistanceToBoundary(p, polygon) * tanPitch;
  };

  if (polygon.length === 4 && isOrthogonal(polygon) && (mode === 'hip' || mode === 'flat')) {
    const center = { x: (bb.minX + bb.maxX) / 2, z: (bb.minZ + bb.maxZ) / 2 };
    const corners = [
      { x: bb.minX, z: bb.minZ }, { x: bb.maxX, z: bb.minZ },
      { x: bb.maxX, z: bb.maxZ }, { x: bb.minX, z: bb.maxZ },
    ];
    return corners.map((a, i) => {
      const b = corners[(i + 1) % corners.length];
      return { a, b, c: center, heightA: height(a), heightB: height(b), heightC: height(center) };
    });
  }

  // Orthogonal polygons tile exactly by vertex-coordinate cells. Ear-clipped
  // triangles provide a complete convex fallback for non-orthogonal boundaries.
  const seeds: Pt2D[][] = [];
  if (isOrthogonal(polygon)) {
    for (let xi = 0; xi < xs.length - 1; xi++) for (let zi = 0; zi < zs.length - 1; zi++) {
      const center = { x: (xs[xi] + xs[xi + 1]) / 2, z: (zs[zi] + zs[zi + 1]) / 2 };
      if (!pointInPoly(center, polygon)) continue;
      seeds.push([
        { x: xs[xi], z: zs[zi] }, { x: xs[xi + 1], z: zs[zi] },
        { x: xs[xi + 1], z: zs[zi + 1] }, { x: xs[xi], z: zs[zi + 1] },
      ]);
    }
  } else {
    seeds.push(...triangulateSimplePolygon(polygon));
  }

  for (const seed of seeds) {
    let cells = [seed];
    const seedBb = bounds(seed);
    const relevantLines = lines.filter(([A, B, C]) => {
      const values = [
        A * seedBb.minX + B * seedBb.minZ - C,
        A * seedBb.minX + B * seedBb.maxZ - C,
        A * seedBb.maxX + B * seedBb.minZ - C,
        A * seedBb.maxX + B * seedBb.maxZ - C,
      ];
      return Math.min(...values) < -EPS && Math.max(...values) > EPS;
    });
    for (const [A, B, C] of relevantLines) cells = cells.flatMap((cell) => splitByLine(cell, A, B, C));
    for (const cell of cells) {
      const center = cell.reduce((acc, p) => ({ x: acc.x + p.x / cell.length, z: acc.z + p.z / cell.length }), { x: 0, z: 0 });
      if (!pointInPoly(center, polygon)) continue;
      const first = cell[0];
      for (let i = 1; i < cell.length - 1; i++) {
        const b = cell[i];
        const c = cell[i + 1];
        const cross = (b.x - first.x) * (c.z - first.z) - (b.z - first.z) * (c.x - first.x);
        if (Math.abs(cross) <= EPS) continue;
        triangles.push({ a: first, b, c, heightA: height(first), heightB: height(b), heightC: height(c) });
      }
    }
  }
  return triangles;
}
