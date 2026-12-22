export type Vec3 = [number, number, number];

export interface TriMesh {
  /** Koordinat verteks datar [x0,y0,z0,x1,y1,z1,...] dalam meter. */
  positions: number[];
  /** Indeks segitiga (3 per segitiga), berorientasi keluar (CCW). */
  indices: number[];
}

export interface BBox {
  min: Vec3;
  max: Vec3;
  size: Vec3;
}

export const EMPTY_MESH: TriMesh = { positions: [], indices: [] };

export function v3(x: number, y: number, z: number): Vec3 {
  return [x, y, z];
}

export function add3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function sub3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function scale3(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

export function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function cross3(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

export function len3(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2]);
}

export function normalize3(a: Vec3): Vec3 {
  const l = len3(a);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
}

/** Matriks 4x4 kolom-mayor (seperti THREE.Matrix4). */
export type Mat4 = number[];

export function identity(): Mat4 {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

export function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = s;
    }
  }
  return out;
}

export function translation(x: number, y: number, z: number): Mat4 {
  const m = identity();
  m[12] = x;
  m[13] = y;
  m[14] = z;
  return m;
}

export function scaling(x: number, y: number, z: number): Mat4 {
  const m = identity();
  m[0] = x;
  m[5] = y;
  m[10] = z;
  return m;
}

export function rotationX(deg: number): Mat4 {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
}

export function rotationY(deg: number): Mat4 {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
}

export function rotationZ(deg: number): Mat4 {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

export function composeTRS(
  at: Vec3 = [0, 0, 0],
  rotDeg: Vec3 = [0, 0, 0],
  scale: Vec3 = [1, 1, 1],
): Mat4 {
  let m = translation(at[0], at[1], at[2]);
  if (rotDeg[2]) m = multiply(m, rotationZ(rotDeg[2]));
  if (rotDeg[1]) m = multiply(m, rotationY(rotDeg[1]));
  if (rotDeg[0]) m = multiply(m, rotationX(rotDeg[0]));
  if (scale[0] !== 1 || scale[1] !== 1 || scale[2] !== 1) m = multiply(m, scaling(scale[0], scale[1], scale[2]));
  return m;
}

export function transformPoint(m: Mat4, p: Vec3): Vec3 {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ];
}

export function transformNormal(m: Mat4, n: Vec3): Vec3 {
  return normalize3([
    m[0] * n[0] + m[4] * n[1] + m[8] * n[2],
    m[1] * n[0] + m[5] * n[1] + m[9] * n[2],
    m[2] * n[0] + m[6] * n[1] + m[10] * n[2],
  ]);
}

export function determinant3(m: Mat4): number {
  const a = m[0] * (m[5] * m[10] - m[9] * m[6]);
  const b = m[4] * (m[1] * m[10] - m[9] * m[2]);
  const c = m[8] * (m[1] * m[6] - m[5] * m[2]);
  return a - b + c;
}

export function transformMesh(mesh: TriMesh, m: Mat4): TriMesh {
  const positions: number[] = [];
  const flip = determinant3(m) < 0;
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const p = transformPoint(m, [mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2]]);
    positions.push(p[0], p[1], p[2]);
  }
  const indices = mesh.indices.slice();
  if (flip) {
    for (let i = 0; i < indices.length; i += 3) {
      const t = indices[i + 1];
      indices[i + 1] = indices[i + 2];
      indices[i + 2] = t;
    }
  }
  return { positions, indices };
}

export function mergeMeshes(meshes: TriMesh[]): TriMesh {
  const positions: number[] = [];
  const indices: number[] = [];
  let base = 0;
  for (const m of meshes) {
    if (!m.indices.length) continue;
    for (let i = 0; i < m.positions.length; i++) positions.push(m.positions[i]);
    for (let i = 0; i < m.indices.length; i++) indices.push(m.indices[i] + base);
    base += m.positions.length / 3;
  }
  return { positions, indices };
}

export function boundingBox(mesh: TriMesh): BBox {
  if (!mesh.positions.length) {
    return { min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0] };
  }
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mesh.positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = mesh.positions[i + k];
      if (v < min[k]) min[k] = v;
      if (v > max[k]) max[k] = v;
    }
  }
  return { min, max, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
}

/** Volume bertanda (m³). Positif bila segitiga berorientasi keluar. */
export function meshVolume(mesh: TriMesh): number {
  let vol = 0;
  const p = mesh.positions;
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const a = mesh.indices[i] * 3;
    const b = mesh.indices[i + 1] * 3;
    const c = mesh.indices[i + 2] * 3;
    const ax = p[a], ay = p[a + 1], az = p[a + 2];
    const bx = p[b], by = p[b + 1], bz = p[b + 2];
    const cx = p[c], cy = p[c + 1], cz = p[c + 2];
    vol += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  }
  return vol / 6;
}

export function meshArea(mesh: TriMesh): number {
  let area = 0;
  const p = mesh.positions;
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const a = mesh.indices[i] * 3;
    const b = mesh.indices[i + 1] * 3;
    const c = mesh.indices[i + 2] * 3;
    const n = cross3(
      [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]],
      [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]],
    );
    area += len3(n) / 2;
  }
  return area;
}

export function triangleCount(mesh: TriMesh): number {
  return mesh.indices.length / 3;
}

/**
 * Mesh tertutup manifold: setiap sisi berarah (a→b) muncul tepat sekali dan
 * pasangannya (b→a) juga ada. Dipakai sebagai syarat aman untuk CSG boolean.
 */
export function isClosedManifold(mesh: TriMesh): boolean {
  if (!mesh.indices.length) return false;
  const key = (i: number) => {
    const x = mesh.positions[i * 3], y = mesh.positions[i * 3 + 1], z = mesh.positions[i * 3 + 2];
    return `${Math.round(x * 1e5)}|${Math.round(y * 1e5)}|${Math.round(z * 1e5)}`;
  };
  const vertKeys = Array.from({ length: mesh.positions.length / 3 }, (_, i) => key(i));
  const directed = new Map<string, number>();
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const tri = [mesh.indices[i], mesh.indices[i + 1], mesh.indices[i + 2]];
    for (let e = 0; e < 3; e++) {
      const a = vertKeys[tri[e]];
      const b = vertKeys[tri[(e + 1) % 3]];
      if (a === b) continue;
      const k = `${a}->${b}`;
      directed.set(k, (directed.get(k) ?? 0) + 1);
    }
  }
  for (const [k, count] of directed) {
    if (count !== 1) return false;
    const [a, b] = k.split("->");
    if (directed.get(`${b}->${a}`) !== 1) return false;
  }
  return true;
}
