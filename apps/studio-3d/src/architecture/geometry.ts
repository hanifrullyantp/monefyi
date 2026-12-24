import type {
  ArchFacade,
  ArchFloorMaterial,
  ArchFurniture,
  ArchFurnitureKind,
  ArchLevel,
  ArchOpening,
  ArchOpeningKind,
  ArchRoof,
  ArchRoom,
  ArchStair,
  ArchWall,
  HouseSceneV1,
  Pt2D,
  RoomFunction,
} from './contract';
import {
  computeGeometryHash,
  ensureHouseSceneV1,
  HOUSE_SCENE_SCHEMA_VERSION,
  HOUSE_SCENE_VERSION,
  resolveCanonicalMaterials,
} from './contract';

export const round2 = (n: number): number => Math.round(n * 100) / 100;
export const snapM = (n: number, grid = 0.1): number => round2(Math.round(n / grid) * grid);
export const dist2D = (a: Pt2D, b: Pt2D): number => Math.hypot(b.x - a.x, b.z - a.z);

export interface BBox2D {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
  w: number;
  d: number;
}

export function polygonBBox2D(poly: Pt2D[]): BBox2D {
  if (!poly.length) return { minX: 0, minZ: 0, maxX: 0, maxZ: 0, w: 0, d: 0 };
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const p of poly) {
    if (p.x < minX) minX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.x > maxX) maxX = p.x;
    if (p.z > maxZ) maxZ = p.z;
  }
  return { minX: round2(minX), minZ: round2(minZ), maxX: round2(maxX), maxZ: round2(maxZ), w: round2(maxX - minX), d: round2(maxZ - minZ) };
}

export function polygonArea2D(poly: Pt2D[]): number {
  if (poly.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a.x * b.z - b.x * a.z;
  }
  return round2(Math.abs(sum) / 2);
}

export function polygonEdges2D(poly: Pt2D[]): { a: Pt2D; b: Pt2D; length: number }[] {
  const out: { a: Pt2D; b: Pt2D; length: number }[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const length = dist2D(a, b);
    if (length > 0.05) out.push({ a, b, length: round2(length) });
  }
  return out;
}

function overlapSeg2D(a1: Pt2D, a2: Pt2D, b1: Pt2D, b2: Pt2D, tol = 0.08): { a: Pt2D; b: Pt2D; length: number } | null {
  const dx = a2.x - a1.x;
  const dz = a2.z - a1.z;
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) return null;
  const ux = dx / len;
  const uz = dz / len;
  const off = (p: Pt2D) => Math.abs((p.x - a1.x) * uz - (p.z - a1.z) * ux);
  if (off(b1) > tol || off(b2) > tol) return null;
  const proj = (p: Pt2D) => (p.x - a1.x) * ux + (p.z - a1.z) * uz;
  const lo = Math.max(0, Math.min(proj(b1), proj(b2)));
  const hi = Math.min(len, Math.max(proj(b1), proj(b2)));
  if (hi - lo < 0.35) return null;
  return {
    a: { x: round2(a1.x + ux * lo), z: round2(a1.z + uz * lo) },
    b: { x: round2(a1.x + ux * hi), z: round2(a1.z + uz * hi) },
    length: round2(hi - lo),
  };
}

function closestPointOnWall(w: ArchWall, p: Pt2D): { t: number; dist: number; point: Pt2D } {
  const dx = w.end.x - w.start.x;
  const dz = w.end.z - w.start.z;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-8) return { t: 0.5, dist: dist2D(p, w.start), point: w.start };
  const rawT = ((p.x - w.start.x) * dx + (p.z - w.start.z) * dz) / len2;
  const t = Math.max(0.05, Math.min(0.95, rawT));
  const q = { x: round2(w.start.x + dx * t), z: round2(w.start.z + dz * t) };
  return { t: round2(t), dist: dist2D(p, q), point: q };
}

/**
 * Menurunkan segmen dinding luar (dari footprint) dan dalam (dari tepi bersama ruang) tanpa duplikasi,
 * sekaligus mempertahankan dinding kustom & memetakan bukaan eksisting.
 */
export function deriveWallsFromRooms(
  levels: ArchLevel[],
  rooms: ArchRoom[],
  existingWalls: ArchWall[] = [],
  existingOpenings: ArchOpening[] = [],
  wallColorFallback = '#F4F1EA',
): { walls: ArchWall[]; openings: ArchOpening[] } {
  const walls: ArchWall[] = [];
  const wallIdRemap = new Map<string, string>();
  const oldWallMid = new Map<string, { level: number; pt: Pt2D }>();
  for (const w of existingWalls) {
    oldWallMid.set(w.id, {
      level: w.level,
      pt: { x: (w.start.x + w.end.x) / 2, z: (w.start.z + w.end.z) / 2 },
    });
  }

  let seq = 1;
  for (const lv of levels) {
    const lvRooms = rooms.filter((r) => r.level === lv.index);
    const extColor = existingWalls.find((w) => w.level === lv.index && !w.interior)?.color ?? wallColorFallback;
  const fpEdges = polygonEdges2D(lv.footprint);
    for (const e of fpEdges) {
      const id = `w-ext-${lv.index}-${seq++}`;
      // Cek kecocokan dari dinding lama
      const match = existingWalls.find(
        (ow) => ow.level === lv.index && !ow.interior &&
          ((dist2D(ow.start, e.a) < 0.25 && dist2D(ow.end, e.b) < 0.25) ||
            (dist2D(ow.start, e.b) < 0.25 && dist2D(ow.end, e.a) < 0.25)),
      );
      if (match) wallIdRemap.set(match.id, id);
      const roomEnclosure = lvRooms.find((r) => r.wallEnclosure)?.wallEnclosure;
      walls.push({
        id,
        level: lv.index,
        start: { x: round2(e.a.x), z: round2(e.a.z) },
        end: { x: round2(e.b.x), z: round2(e.b.z) },
        thicknessM: match?.thicknessM ?? 0.15,
        heightM: round2(lv.heightM),
        interior: false,
        color: match?.color ?? extColor,
        material: match?.material ?? 'plester_cat',
        ...(match?.wallEnclosure || roomEnclosure ? { wallEnclosure: match?.wallEnclosure ?? roomEnclosure } : {}),
      });
    }

    const seen = new Set<string>();
    for (let i = 0; i < lvRooms.length; i++) {
      for (let j = i + 1; j < lvRooms.length; j++) {
        const A = lvRooms[i];
        const B = lvRooms[j];
        for (const ea of polygonEdges2D(A.polygon)) {
          for (const eb of polygonEdges2D(B.polygon)) {
            const ov = overlapSeg2D(ea.a, ea.b, eb.a, eb.b);
            if (!ov) continue;
            const k1 = `${ov.a.x.toFixed(2)},${ov.a.z.toFixed(2)}-${ov.b.x.toFixed(2)},${ov.b.z.toFixed(2)}`;
            const k2 = `${ov.b.x.toFixed(2)},${ov.b.z.toFixed(2)}-${ov.a.x.toFixed(2)},${ov.a.z.toFixed(2)}`;
            if (seen.has(k1) || seen.has(k2)) continue;
            seen.add(k1);
            const id = `w-int-${lv.index}-${seq++}`;
            const match = existingWalls.find(
              (ow) => ow.level === lv.index && ow.interior && overlapSeg2D(ow.start, ow.end, ov.a, ov.b, 0.25),
            );
            if (match) wallIdRemap.set(match.id, id);
            walls.push({
              id,
              level: lv.index,
              start: ov.a,
              end: ov.b,
              thicknessM: match?.thicknessM ?? 0.12,
              heightM: round2(lv.heightM),
              interior: true,
              color: match?.color ?? '#FAF8F5',
              material: match?.material ?? 'plester_cat',
            });
          }
        }
      }
    }
  }

  for (const cw of existingWalls) {
    if (cw.custom) {
      walls.push(cw);
      wallIdRemap.set(cw.id, cw.id);
    }
  }

  const wallById = new Map(walls.map((w) => [w.id, w]));
  const openings: ArchOpening[] = [];
  for (const op of existingOpenings) {
    const mappedId = wallIdRemap.get(op.wallId);
    let targetWall = mappedId ? wallById.get(mappedId) : wallById.get(op.wallId);
    let nextT = op.t;
    if (!targetWall) {
      // Cari dinding terdekat pada level sama berdasarkan posisi bukaan sebelumnya
      const prev = existingWalls.find((w) => w.id === op.wallId);
      if (prev) {
        const pt = {
          x: prev.start.x + (prev.end.x - prev.start.x) * op.t,
          z: prev.start.z + (prev.end.z - prev.start.z) * op.t,
        };
        let bestDist = Infinity;
        for (const w of walls) {
          if (w.level !== op.level) continue;
          const cp = closestPointOnWall(w, pt);
          if (cp.dist < bestDist && cp.dist < 1.5 && dist2D(w.start, w.end) >= op.widthM + 0.15) {
            bestDist = cp.dist;
            targetWall = w;
            nextT = cp.t;
          }
        }
      }
    }
    if (!targetWall) continue;
    const len = dist2D(targetWall.start, targetWall.end);
    if (len < op.widthM + 0.12) continue;
    openings.push({
      ...op,
      wallId: targetWall.id,
      t: Math.max(0.08, Math.min(0.92, round2(nextT))),
    });
  }

  return { walls, openings };
}

export function pointInPoly2D(x: number, z: number, poly: Pt2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const zi = poly[i].z;
    const xj = poly[j].x;
    const zj = poly[j].z;
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Offset poligon ortogonal ke dalam (distM > 0) atau ke luar (distM < 0) dengan join miter.
 * Tepi yang kolaps karena offset dihapus bertahap; mengembalikan null bila poligon habis
 * atau tidak valid (mis. bagian cekung L/courtyard saling bertemu).
 */
export function insetPolygon2D(poly: Pt2D[], distM: number, tol = 0.02): Pt2D[] | null {
  if (poly.length < 3 || Math.abs(distM) < 1e-9) return null;
  let area2 = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    area2 += a.x * b.z - b.x * a.z;
  }
  let pts: Pt2D[] = (area2 < 0 ? [...poly].reverse() : poly).map((p) => ({ x: p.x, z: p.z }));

  for (let guard = 0; guard < 128; guard++) {
    const n = pts.length;
    if (n < 3) return null;
    const lines: { p: Pt2D; u: Pt2D }[] = [];
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 1e-9) return null;
      const ux = dx / len;
      const uz = dz / len;
      // Normal ke dalam poligon CCW = kiri arah edge = (-uz, ux); distM negatif membalik arah
      lines.push({ p: { x: a.x - uz * distM, z: a.z + ux * distM }, u: { x: ux, z: uz } });
    }
    const vert: Pt2D[] = [];
    for (let i = 0; i < n; i++) {
      const L1 = lines[(i - 1 + n) % n];
      const L2 = lines[i];
      const den = L1.u.x * L2.u.z - L1.u.z * L2.u.x;
      if (Math.abs(den) < 1e-9) {
        vert.push({ x: L2.p.x, z: L2.p.z }); // paralel (sambungan kolinear)
      } else {
        const dxp = L2.p.x - L1.p.x;
        const dzp = L2.p.z - L1.p.z;
        const tPar = (dxp * L2.u.z - dzp * L2.u.x) / den;
        vert.push({ x: L1.p.x + L1.u.x * tPar, z: L1.p.z + L1.u.z * tPar });
      }
    }
    // Panjang segmen offset hasil join miter; hapus tepi yang kolap (segmen terbalik/nol)
    let worst = -1;
    let worstLen = tol;
    for (let i = 0; i < n; i++) {
      const s0 = (vert[i].x - lines[i].p.x) * lines[i].u.x + (vert[i].z - lines[i].p.z) * lines[i].u.z;
      const s1 = (vert[(i + 1) % n].x - lines[i].p.x) * lines[i].u.x + (vert[(i + 1) % n].z - lines[i].p.z) * lines[i].u.z;
      if (s1 - s0 < worstLen) {
        worstLen = s1 - s0;
        worst = i;
      }
    }
    if (worst >= 0 && worstLen < tol) {
      pts = pts.filter((_, idx) => idx !== (worst + 1) % n);
      continue;
    }
    const out = vert.map((v) => ({ x: round2(v.x), z: round2(v.z) }));
    if (polygonArea2D(out) < tol) return null;
    return out;
  }
  return null;
}

export interface RoofBandRing {
  poly: Pt2D[];
  insetM: number; // jarak inset dari footprint (negatif = di luar overstek)
  heightM: number; // tinggi permukaan atap relatif elevasi atap dasar
}

export interface RoofBandSet {
  rings: RoofBandRing[];
  eavePoly: Pt2D[];
  ridgePoly: Pt2D[];
  ridgeHeightM: number;
}

/**
 * Membangun cincin permukaan atap pelana/limasan yang MENGIKUTI POLIGON FOOTPRINT
 * (nok di sudut cembung, lembah di sudut cekung untuk denah L/U/courtyard),
 * bukan bounding-box. Setiap cincin di-inset bertahap; tinggi = inset × tan(pitch).
 */
export function buildRoofBands2D(footprint: Pt2D[], overhangM: number, pitchDeg: number, stepM = 0.3): RoofBandSet | null {
  if (footprint.length < 3) return null;
  const eave = insetPolygon2D(footprint, -Math.max(0, overhangM));
  if (!eave) return null;
  const tanP = Math.tan((Math.max(2, Math.min(55, pitchDeg)) * Math.PI) / 180);
  const rings: RoofBandRing[] = [{ poly: eave, insetM: -overhangM, heightM: 0 }];
  let cur = footprint;
  let inset = 0;
  let curArea = polygonArea2D(footprint);
  for (let i = 0; i < 80; i++) {
    const next = insetPolygon2D(cur, stepM);
    if (!next) break;
    const nextArea = polygonArea2D(next);
    if (nextArea >= curArea - 1e-6) break; // cekungan saling bertemu (self-intersection)
    inset += stepM;
    rings.push({ poly: next, insetM: round2(inset), heightM: round2((inset + overhangM) * tanP) });
    cur = next;
    curArea = nextArea;
    if (nextArea < 0.4) break;
  }
  const last = rings[rings.length - 1];
  return {
    rings,
    eavePoly: eave,
    ridgePoly: last.poly,
    ridgeHeightM: last.heightM,
  };
}

/**
 * Menghitung union ortogonal sejajar sumbu X/Z dari sekumpulan poligon ruang sehingga denah L/U/courtyard
 * mempertahankan bentuk cekungnya dan tidak digelembungkan menjadi bounding box persegi.
 */
export function orthogonalUnionPolygon2D(polygons: Pt2D[][]): Pt2D[] | null {
  if (!polygons.length) return null;
  const xSet = new Set<number>();
  const zSet = new Set<number>();
  for (const poly of polygons) {
    for (const p of poly) {
      xSet.add(round2(p.x));
      zSet.add(round2(p.z));
    }
  }
  const xs = [...xSet].sort((a, b) => a - b);
  const zs = [...zSet].sort((a, b) => a - b);
  if (xs.length < 2 || zs.length < 2) return null;

  const nx = xs.length - 1;
  const nz = zs.length - 1;
  const active: boolean[][] = Array.from({ length: nx }, () => Array(nz).fill(false));
  for (let ix = 0; ix < nx; ix++) {
    const cx = (xs[ix] + xs[ix + 1]) / 2;
    for (let iz = 0; iz < nz; iz++) {
      const cz = (zs[iz] + zs[iz + 1]) / 2;
      active[ix][iz] = polygons.some((poly) => pointInPoly2D(cx, cz, poly));
    }
  }

  type Edge = { x0: number; z0: number; x1: number; z1: number };
  const edges: Edge[] = [];
  for (let ix = 0; ix < nx; ix++) {
    for (let iz = 0; iz < nz; iz++) {
      if (!active[ix][iz]) continue;
      if (iz === 0 || !active[ix][iz - 1]) edges.push({ x0: xs[ix], z0: zs[iz], x1: xs[ix + 1], z1: zs[iz] });
      if (ix === nx - 1 || !active[ix + 1][iz]) edges.push({ x0: xs[ix + 1], z0: zs[iz], x1: xs[ix + 1], z1: zs[iz + 1] });
      if (iz === nz - 1 || !active[ix][iz + 1]) edges.push({ x0: xs[ix + 1], z0: zs[iz + 1], x1: xs[ix], z1: zs[iz + 1] });
      if (ix === 0 || !active[ix - 1][iz]) edges.push({ x0: xs[ix], z0: zs[iz + 1], x1: xs[ix], z1: zs[iz] });
    }
  }
  if (!edges.length) return null;

  const ptKey = (x: number, z: number) => `${round2(x)}:${round2(z)}`;
  const byStart = new Map<string, Edge[]>();
  for (const e of edges) {
    const k = ptKey(e.x0, e.z0);
    const list = byStart.get(k);
    if (list) list.push(e);
    else byStart.set(k, [e]);
  }

  const used = new Set<Edge>();
  const loops: Pt2D[][] = [];
  for (const startEdge of edges) {
    if (used.has(startEdge)) continue;
    // Ambil loop baru hanya bila semua vertex unambiguous; bila bercabang, fallback ke bbox
    const loop: Pt2D[] = [{ x: startEdge.x0, z: startEdge.z0 }];
    let cur: Edge | undefined = startEdge;
    let safety = 0;
    while (cur && safety < edges.length + 2) {
      used.add(cur);
      loop.push({ x: cur.x1, z: cur.z1 });
      const nextList: Edge[] = (byStart.get(ptKey(cur.x1, cur.z1)) ?? []).filter((e) => !used.has(e));
      if (nextList.length === 0) break;
      if (nextList.length > 1) return null;
      cur = nextList[0];
      safety++;
    }
    if (loop.length >= 4) {
      const first = loop[0];
      const last = loop[loop.length - 1];
      if (Math.abs(first.x - last.x) < 0.02 && Math.abs(first.z - last.z) < 0.02) {
        loop.pop();
      }
      loops.push(loop);
    }
  }

  if (loops.length !== 1) return null;
  const raw = loops[0];
  const simplified: Pt2D[] = [];
  for (let i = 0; i < raw.length; i++) {
    const prev = raw[(i - 1 + raw.length) % raw.length];
    const curr = raw[i];
    const next = raw[(i + 1) % raw.length];
    const sameX = Math.abs(prev.x - curr.x) < 0.01 && Math.abs(curr.x - next.x) < 0.01;
    const sameZ = Math.abs(prev.z - curr.z) < 0.01 && Math.abs(curr.z - next.z) < 0.01;
    if (!sameX && !sameZ) simplified.push({ x: round2(curr.x), z: round2(curr.z) });
  }
  return simplified.length >= 4 ? simplified : null;
}

export interface HouseAreaBreakdown {
  buildingAreaM2: number;
  carportM2: number;
  terasM2: number;
  indoorOnlyM2: number;
  grossFloorM2: number;
  footprintLv0M2: number;
  landAreaM2: number;
  kdbPct: number;
}

export function computeHouseAreas(scene: HouseSceneV1): HouseAreaBreakdown {
  let buildingAreaM2 = 0;
  let carportM2 = 0;
  let terasM2 = 0;
  let indoorOnlyM2 = 0;
  for (const r of scene.rooms) {
    const a = polygonArea2D(r.polygon);
    if (r.fungsi === 'carport') {
      carportM2 += a;
    } else {
      buildingAreaM2 += a;
      if (r.fungsi === 'teras') terasM2 += a;
      else indoorOnlyM2 += a;
    }
  }
  const footprintLv0M2 = scene.levels[0] ? polygonArea2D(scene.levels[0].footprint) : 0;
  const landAreaM2 = scene.site.landWidthM * scene.site.landDepthM;
  const kdbPct = landAreaM2 > 0 ? Math.round((footprintLv0M2 / landAreaM2) * 100) : 0;
  return {
    buildingAreaM2: round2(buildingAreaM2),
    carportM2: round2(carportM2),
    terasM2: round2(terasM2),
    indoorOnlyM2: round2(indoorOnlyM2),
    grossFloorM2: round2(buildingAreaM2 + carportM2),
    footprintLv0M2: round2(footprintLv0M2),
    landAreaM2: round2(landAreaM2),
    kdbPct,
  };
}

export function recalcFootprintsFromRooms(levels: ArchLevel[], rooms: ArchRoom[]): ArchLevel[] {
  return levels.map((lv) => {
    const lvRooms = rooms.filter((r) => r.level === lv.index);
    if (!lvRooms.length) return lv;
    let minX = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxZ = -Infinity;
    for (const r of lvRooms) {
      const bb = polygonBBox2D(r.polygon);
      if (bb.minX < minX) minX = bb.minX;
      if (bb.minZ < minZ) minZ = bb.minZ;
      if (bb.maxX > maxX) maxX = bb.maxX;
      if (bb.maxZ > maxZ) maxZ = bb.maxZ;
    }
    const unionPoly = orthogonalUnionPolygon2D(lvRooms.map((r) => r.polygon));
    const nextFootprint = unionPoly ?? [
      { x: round2(minX), z: round2(minZ) },
      { x: round2(maxX), z: round2(minZ) },
      { x: round2(maxX), z: round2(maxZ) },
      { x: round2(minX), z: round2(maxZ) },
    ];
    const nextArea = polygonArea2D(nextFootprint);
    const existingArea = polygonArea2D(lv.footprint);
    const eb = polygonBBox2D(lv.footprint);
    if (
      minX < eb.minX - 0.05 ||
      minZ < eb.minZ - 0.05 ||
      maxX > eb.maxX + 0.05 ||
      maxZ > eb.maxZ + 0.05 ||
      Math.abs(existingArea - nextArea) > 0.25 ||
      nextFootprint.length !== lv.footprint.length
    ) {
      return {
        ...lv,
        footprint: nextFootprint,
      };
    }
    return lv;
  });
}

export function hasBalconyAccessDoor(scene: HouseSceneV1): boolean {
  const lv1 = scene.levels.find((l) => l.index === 1);
  if (!lv1) return false;
  const fp1 = polygonBBox2D(lv1.footprint);
  const frontWallIds = new Set(
    scene.archWalls
      .filter((w) => w.level === 1 && !w.interior && Math.abs(w.start.z - fp1.minZ) < 0.45 && Math.abs(w.end.z - fp1.minZ) < 0.45)
      .map((w) => w.id),
  );
  return scene.openings.some(
    (o) =>
      o.level === 1 &&
      frontWallIds.has(o.wallId) &&
      (o.kind === 'pintu' || o.kind === 'pintu_ganda' || o.kind === 'pintu_geser'),
  );
}

export function ensureBalconyAccessDoor(scene: HouseSceneV1): HouseSceneV1 {
  const lv1 = scene.levels.find((l) => l.index === 1);
  if (!lv1 || scene.levels.length < 2) {
    return scene.facade.balcony
      ? {
          ...scene,
          meta: { ...scene.meta, revision: scene.meta.revision + 1 },
          facade: { ...scene.facade, balcony: false },
        }
      : scene;
  }
  if (hasBalconyAccessDoor(scene)) return scene;

  const fp1 = polygonBBox2D(lv1.footprint);
  const wetRooms = scene.rooms.filter((r) => r.level === 1 && r.wet);
  const frontWalls = scene.archWalls
    .filter((w) => w.level === 1 && !w.interior && Math.abs(w.start.z - fp1.minZ) < 0.45 && Math.abs(w.end.z - fp1.minZ) < 0.45)
    .map((w) => {
      const len = dist2D(w.start, w.end);
      const midX = (w.start.x + w.end.x) / 2;
      const midZ = (w.start.z + w.end.z) / 2;
      const touchesWet = wetRooms.some((r) => {
        const rb = polygonBBox2D(r.polygon);
        return midX >= rb.minX - 0.1 && midX <= rb.maxX + 0.1 && Math.abs(midZ - rb.minZ) < 0.45;
      });
      return { w, len, touchesWet };
    })
    .filter((item) => item.len >= 1.35)
    .sort((a, b) => Number(a.touchesWet) - Number(b.touchesWet) || b.len - a.len);

  const chosen = frontWalls[0];
  if (!chosen) {
    return {
      ...scene,
      meta: { ...scene.meta, revision: scene.meta.revision + 1 },
      facade: { ...scene.facade, balcony: false },
    };
  }

  const wall = chosen.w;
  const len = chosen.len;
  const doorW = Math.min(1.5, round2(Math.max(0.9, len - 0.5)));
  const doorHalfT = doorW / (2 * len);
  const filteredOpenings = scene.openings.filter((o) => {
    if (o.wallId !== wall.id) return true;
    const oHalfT = o.widthM / (2 * len);
    return Math.abs(o.t - 0.5) > doorHalfT + oHalfT + 0.04;
  });

  const balconyDoor: ArchOpening = {
    id: `op-balcony-door-${Date.now().toString(36)}`,
    level: 1,
    wallId: wall.id,
    kind: len >= 2.0 ? 'pintu_geser' : 'pintu',
    t: 0.5,
    widthM: doorW,
    heightM: 2.1,
    sillM: 0,
    swing: len >= 2.0 ? 'sliding' : 'left',
    frameColor: scene.materials?.frameColor ?? '#3A2E26',
    toExterior: true,
    isEntry: false,
  };
  const nextOpenings = [...filteredOpenings, balconyDoor];
  const nextGeometryHash = computeGeometryHash({ levels: scene.levels, rooms: scene.rooms, openings: nextOpenings });
  return {
    ...scene,
    meta: {
      ...scene.meta,
      updatedAt: new Date().toISOString(),
      revision: scene.meta.revision + 1,
      geometryHash: nextGeometryHash,
    },
    openings: nextOpenings,
  };
}

export function syncWallsAfterEdit(scene: HouseSceneV1, prevWalls = scene.archWalls, prevOpenings = scene.openings): HouseSceneV1 {
  const levels = recalcFootprintsFromRooms(scene.levels, scene.rooms);
  const { walls, openings } = deriveWallsFromRooms(levels, scene.rooms, prevWalls, prevOpenings, scene.rooms[0]?.wallColor ?? '#F4F1EA');
  const geometryHash = computeGeometryHash({ levels, rooms: scene.rooms, openings });
  return {
    ...scene,
    schemaVersion: HOUSE_SCENE_SCHEMA_VERSION,
    meta: {
      ...scene.meta,
      updatedAt: new Date().toISOString(),
      revision: scene.meta.revision + 1,
      modelVersion: scene.meta.modelVersion ?? 1,
      geometryHash,
    },
    levels,
    archWalls: walls,
    openings,
  };
}

export function resizeRoomRect(
  scene: HouseSceneV1,
  roomId: string,
  newWM: number,
  newDM: number,
  anchor: 'min' | 'center' = 'min',
): HouseSceneV1 {
  const wM = Math.max(1.0, snapM(newWM));
  const dM = Math.max(1.0, snapM(newDM));
  const room = scene.rooms.find((r) => r.id === roomId);
  if (!room) return scene;
  const bb = polygonBBox2D(room.polygon);
  const x0 = anchor === 'center' ? snapM(bb.minX + (bb.w - wM) / 2) : bb.minX;
  const z0 = anchor === 'center' ? snapM(bb.minZ + (bb.d - dM) / 2) : bb.minZ;
  const nextPoly: Pt2D[] = [
    { x: x0, z: z0 },
    { x: round2(x0 + wM), z: z0 },
    { x: round2(x0 + wM), z: round2(z0 + dM) },
    { x: x0, z: round2(z0 + dM) },
  ];
  const rooms = scene.rooms.map((r) => (r.id === roomId ? { ...r, polygon: nextPoly } : r));
  return syncWallsAfterEdit({ ...scene, rooms });
}

export function moveRoomOrElement(scene: HouseSceneV1, id: string, dxM: number, dzM: number): HouseSceneV1 {
  const dx = snapM(dxM);
  const dz = snapM(dzM);
  if (scene.rooms.some((r) => r.id === id)) {
    const rooms = scene.rooms.map((r) =>
      r.id === id
        ? { ...r, polygon: r.polygon.map((p) => ({ x: round2(p.x + dx), z: round2(p.z + dz) })) }
        : r,
    );
    const furniture = scene.furniture.map((f) =>
      f.roomId === id ? { ...f, xM: round2(f.xM + dx), zM: round2(f.zM + dz) } : f,
    );
    return syncWallsAfterEdit({ ...scene, rooms, furniture });
  }
  if (scene.furniture.some((f) => f.id === id)) {
    const furniture = scene.furniture.map((f) =>
      f.id === id ? { ...f, xM: round2(f.xM + dx), zM: round2(f.zM + dz) } : f,
    );
    return { ...scene, meta: { ...scene.meta, updatedAt: new Date().toISOString(), revision: scene.meta.revision + 1 }, furniture };
  }
  if (scene.stairs.some((s) => s.id === id)) {
    const stairs = scene.stairs.map((s) =>
      s.id === id ? { ...s, xM: round2(s.xM + dx), zM: round2(s.zM + dz) } : s,
    );
    return { ...scene, meta: { ...scene.meta, updatedAt: new Date().toISOString(), revision: scene.meta.revision + 1 }, stairs };
  }
  if (scene.columns.some((c) => c.id === id)) {
    const columns = scene.columns.map((c) =>
      c.id === id ? { ...c, xM: round2(c.xM + dx), zM: round2(c.zM + dz) } : c,
    );
    return { ...scene, meta: { ...scene.meta, updatedAt: new Date().toISOString(), revision: scene.meta.revision + 1 }, columns };
  }
  return scene;
}

export function splitOrDrawWall(
  scene: HouseSceneV1,
  level: number,
  start: Pt2D,
  end: Pt2D,
  thicknessM = 0.15,
): HouseSceneV1 {
  const s = { x: snapM(start.x), z: snapM(start.z) };
  const e = { x: snapM(end.x), z: snapM(end.z) };
  if (dist2D(s, e) < 0.4) return scene;
  const lv = scene.levels.find((l) => l.index === level) ?? scene.levels[0];
  const id = `w-cust-${level}-${Date.now().toString(36)}-${scene.archWalls.length + 1}`;
  const nextWall: ArchWall = {
    id,
    level: lv.index,
    start: s,
    end: e,
    thicknessM,
    heightM: lv.heightM,
    interior: true,
    color: scene.rooms[0]?.wallColor ?? '#F4F1EA',
    material: 'plester_cat',
    custom: true,
  };
  return {
    ...scene,
    meta: { ...scene.meta, updatedAt: new Date().toISOString(), revision: scene.meta.revision + 1 },
    archWalls: [...scene.archWalls, nextWall],
  };
}

export function drawRoomRect(
  scene: HouseSceneV1,
  level: number,
  p1: Pt2D,
  p2: Pt2D,
  fungsi: RoomFunction = 'kamar_tidur',
  name?: string,
): HouseSceneV1 {
  const minX = snapM(Math.min(p1.x, p2.x));
  const maxX = Math.max(round2(minX + 1.2), snapM(Math.max(p1.x, p2.x)));
  const minZ = snapM(Math.min(p1.z, p2.z));
  const maxZ = Math.max(round2(minZ + 1.2), snapM(Math.max(p1.z, p2.z)));
  const room: ArchRoom = {
    id: `r-${level}-${scene.rooms.length + 1}-${Date.now().toString(36).slice(-4)}`,
    name: name?.trim() || defaultRoomLabel(fungsi),
    fungsi,
    level,
    polygon: [
      { x: minX, z: minZ },
      { x: maxX, z: minZ },
      { x: maxX, z: maxZ },
      { x: minX, z: maxZ },
    ],
    wet: fungsi === 'kamar_mandi' || fungsi === 'cuci' || fungsi === 'dapur',
    zone: fungsi === 'teras' || fungsi === 'carport' || fungsi === 'ruang_tamu' ? 'depan' : fungsi === 'kamar_utama' || fungsi === 'kamar_tidur' || fungsi === 'kamar_mandi' ? 'belakang' : 'tengah',
    floorMaterial: fungsi === 'kamar_mandi' ? 'keramik' : 'granit',
    wallColor: scene.rooms[0]?.wallColor ?? '#F5F2EB',
  };
  return syncWallsAfterEdit({ ...scene, rooms: [...scene.rooms, room] });
}

export function placeOpeningOnNearestWall(
  scene: HouseSceneV1,
  level: number,
  worldPt: Pt2D,
  kind: ArchOpeningKind = 'pintu',
  widthM?: number,
  placement?: { wallId?: string; t?: number; heightM?: number; sillM?: number },
): HouseSceneV1 {
  const candidates = scene.archWalls.filter((w) => w.level === level);
  if (!candidates.length) return scene;
  const wDefault = kind === 'pintu_ganda' ? 1.4 : kind === 'pintu_geser' ? 1.8 : kind === 'jendela_panjang' ? 1.5 : kind === 'jendela' ? 1.2 : kind === 'bouvenlight' ? 0.6 : 0.9;
  const width = widthM ?? wDefault;
  const isDoor = kind === 'pintu' || kind === 'pintu_ganda' || kind === 'pintu_geser';
  const heightM = placement?.heightM ?? (isDoor ? 2.15 : kind === 'jendela_panjang' ? 1.8 : kind === 'bouvenlight' ? 0.45 : 1.3);
  const sillM = placement?.sillM ?? (isDoor ? 0 : kind === 'jendela_panjang' ? 0.35 : kind === 'bouvenlight' ? 1.95 : 0.85);

  let best: { wall: ArchWall; t: number; dist: number } | null = null;
  if (placement?.wallId) {
    const chosen = candidates.find((w) => w.id === placement.wallId);
    if (!chosen || dist2D(chosen.start, chosen.end) < width + 0.12) return scene;
    best = { wall: chosen, t: placement.t ?? 0.5, dist: 0 };
  } else {
    for (const w of candidates) {
      const len = dist2D(w.start, w.end);
      if (len < width + 0.12) continue;
      const cp = closestPointOnWall(w, worldPt);
      if (!best || cp.dist < best.dist) best = { wall: w, t: cp.t, dist: cp.dist };
    }
  }
  if (!best) return scene;

  // Pastikan bukaan tidak bertindih di segmen dinding yang sama; lebar eksak tidak pernah di-clamp
  const wallLen = dist2D(best.wall.start, best.wall.end);
  const existingOnWall = scene.openings.filter((o) => o.wallId === best!.wall.id);
  let targetT = best.t;
  if (!placement?.wallId) {
    for (const ex of existingOnWall) {
      const minDeltaT = (ex.widthM / 2 + width / 2 + 0.15) / wallLen;
      if (Math.abs(targetT - ex.t) < minDeltaT) {
        targetT = targetT >= ex.t ? Math.min(0.92, ex.t + minDeltaT) : Math.max(0.08, ex.t - minDeltaT);
      }
    }
  }
  if (existingOnWall.some((ex) => Math.abs(targetT - ex.t) < (ex.widthM / 2 + width / 2 + 0.05) / wallLen)) {
    return scene;
  }
  // Tolak (bukan geser paksa) bila ujung bukaan menembus ujung dinding
  const halfT = (width / 2 + 0.05) / wallLen;
  if (targetT - halfT < 0 || targetT + halfT > 1) return scene;

  const opening: ArchOpening = {
    id: `op-${Date.now().toString(36)}-${scene.openings.length + 1}`,
    level,
    wallId: best.wall.id,
    kind,
    t: round2(targetT),
    widthM: width,
    heightM,
    sillM,
    swing: kind === 'pintu_geser' ? 'sliding' : isDoor ? 'left' : 'fixed',
    frameColor: '#3A2E26',
  };
  const nextOpenings = [...scene.openings, opening];
  return {
    ...scene,
    schemaVersion: HOUSE_SCENE_SCHEMA_VERSION,
    meta: {
      ...scene.meta,
      updatedAt: new Date().toISOString(),
      revision: scene.meta.revision + 1,
      modelVersion: scene.meta.modelVersion ?? 1,
      geometryHash: computeGeometryHash({ levels: scene.levels, rooms: scene.rooms, openings: nextOpenings }),
    },
    openings: nextOpenings,
  };
}

export function addUpperLevel(scene: HouseSceneV1): HouseSceneV1 {
  const prev = scene.levels[scene.levels.length - 1];
  const nextIndex = prev.index + 1;
  if (nextIndex > 3) return scene;
  const bb = polygonBBox2D(prev.footprint);
  const nextLevel: ArchLevel = {
    index: nextIndex,
    name: `Lantai ${nextIndex + 1}`,
    elevationM: round2(prev.elevationM + prev.heightM),
    heightM: prev.heightM,
    slabThicknessM: prev.slabThicknessM,
    footprint: prev.footprint.map((p) => ({ ...p })),
  };

  const midX = snapM(bb.minX + bb.w / 2);
  const midZ = snapM(bb.minZ + bb.d / 2);
  const newRooms: ArchRoom[] = [
    {
      id: `r-lv${nextIndex}-1`,
      name: `Kamar Tidur Lt.${nextIndex + 1}`,
      fungsi: 'kamar_tidur',
      level: nextIndex,
      polygon: [{ x: bb.minX, z: bb.minZ }, { x: midX, z: bb.minZ }, { x: midX, z: midZ }, { x: bb.minX, z: midZ }],
      wet: false,
      zone: 'depan',
      floorMaterial: 'parket_kayu',
      wallColor: '#F5F2EB',
    },
    {
      id: `r-lv${nextIndex}-2`,
      name: `Ruang Keluarga Lt.${nextIndex + 1}`,
      fungsi: 'ruang_keluarga',
      level: nextIndex,
      polygon: [{ x: midX, z: bb.minZ }, { x: bb.maxX, z: bb.minZ }, { x: bb.maxX, z: bb.maxZ }, { x: midX, z: bb.maxZ }],
      wet: false,
      zone: 'depan',
      floorMaterial: 'granit',
      wallColor: '#F5F2EB',
    },
    {
      id: `r-lv${nextIndex}-3`,
      name: `Kamar Mandi Lt.${nextIndex + 1}`,
      fungsi: 'kamar_mandi',
      level: nextIndex,
      polygon: [{ x: bb.minX, z: midZ }, { x: midX, z: midZ }, { x: midX, z: bb.maxZ }, { x: bb.minX, z: bb.maxZ }],
      wet: true,
      zone: 'belakang',
      floorMaterial: 'keramik',
      wallColor: '#F5F2EB',
    },
  ];

  const hasStair = scene.stairs.some((s) => s.fromLevel === prev.index && s.toLevel === nextIndex);
  const stairs: ArchStair[] = hasStair
    ? scene.stairs
    : [
        ...scene.stairs,
        {
          id: `stair-${nextIndex}`,
          fromLevel: prev.index,
          toLevel: nextIndex,
          shape: 'L',
          xM: round2(bb.minX + Math.max(1.2, bb.w * 0.72)),
          zM: round2(bb.minZ + Math.max(1.5, bb.d * 0.5)),
          widthM: 1.0,
          lengthM: 3.5, // tangga L: (2×3,5 m)×1,35/17 anak tangga → pijakan ≥ 25 cm
          rotationDeg: 0,
        },
      ];

  const next = syncWallsAfterEdit({
    ...scene,
    levels: [...scene.levels, nextLevel],
    rooms: [...scene.rooms, ...newRooms],
    stairs,
    facade: { ...scene.facade, balcony: true },
  });
  return ensureBalconyAccessDoor(autoFurnishScene(next));
}

export function removeLevel(scene: HouseSceneV1, levelIndex: number): HouseSceneV1 {
  if (scene.levels.length <= 1 || levelIndex === 0) return scene;
  const levels = scene.levels.filter((l) => l.index !== levelIndex).map((l, idx) => ({ ...l, index: idx, name: `Lantai ${idx + 1}` }));
  const rooms = scene.rooms.filter((r) => r.level !== levelIndex);
  const archWalls = scene.archWalls.filter((w) => w.level !== levelIndex);
  const openings = scene.openings.filter((o) => o.level !== levelIndex);
  const furniture = scene.furniture.filter((f) => f.level !== levelIndex);
  const stairs = scene.stairs.filter((s) => s.toLevel < levels.length);
  return {
    ...scene,
    schemaVersion: HOUSE_SCENE_SCHEMA_VERSION,
    meta: {
      ...scene.meta,
      updatedAt: new Date().toISOString(),
      revision: scene.meta.revision + 1,
      modelVersion: scene.meta.modelVersion ?? 1,
      geometryHash: computeGeometryHash({ levels, rooms, openings }),
    },
    levels,
    rooms,
    archWalls,
    openings,
    furniture,
    stairs,
    facade: levels.length < 2 ? { ...scene.facade, balcony: false } : scene.facade,
  };
}

export interface RectBox2D {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

export function isOpenOutdoorPerimeterWall(wall: ArchWall, rooms: ArchRoom[]): boolean {
  if (wall.interior) return false;
  if (wall.wallEnclosure === 'closed' || wall.wallEnclosure === 'half') return false;
  if (wall.wallEnclosure === 'open') return true;
  const lvRooms = rooms.filter((r) => r.level === wall.level);
  const openRooms = lvRooms.filter((r) => r.fungsi === 'carport' || r.fungsi === 'teras');
  if (!openRooms.length) return false;
  const enclosedRooms = lvRooms.filter((r) => r.fungsi !== 'carport' && r.fungsi !== 'teras');
  const mx = (wall.start.x + wall.end.x) / 2;
  const mz = (wall.start.z + wall.end.z) / 2;
  const touchesPoly = (poly: Pt2D[]) => {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len2 = dx * dx + dz * dz;
      const t = len2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((mx - a.x) * dx + (mz - a.z) * dz) / len2));
      if (Math.hypot(mx - (a.x + dx * t), mz - (a.z + dz * t)) <= 0.16) return true;
    }
    return false;
  };
  return openRooms.some((r) => touchesPoly(r.polygon)) && !enclosedRooms.some((r) => touchesPoly(r.polygon));
}

function furnitureFootprintBox(item: Pick<ArchFurniture, 'xM' | 'zM' | 'wM' | 'dM' | 'rotationDeg'>): RectBox2D {
  const rad = ((item.rotationDeg ?? 0) * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  const hw = (item.wM * c + item.dM * s) / 2;
  const hd = (item.wM * s + item.dM * c) / 2;
  return {
    minX: round2(item.xM - hw),
    maxX: round2(item.xM + hw),
    minZ: round2(item.zM - hd),
    maxZ: round2(item.zM + hd),
  };
}

function boxesOverlap2D(a: RectBox2D, b: RectBox2D, pad = 0): boolean {
  return a.minX - pad < b.maxX && a.maxX + pad > b.minX && a.minZ - pad < b.maxZ && a.maxZ + pad > b.minZ;
}

export function computeDoorClearanceZones(scene: HouseSceneV1, level: number): RectBox2D[] {
  const zones: RectBox2D[] = [];
  const wallMap = new Map(scene.archWalls.filter((w) => w.level === level).map((w) => [w.id, w]));
  for (const op of scene.openings) {
    if (op.level !== level) continue;
    const isDoor = op.kind === 'pintu' || op.kind === 'pintu_ganda' || op.kind === 'pintu_geser';
    if (!isDoor) continue;
    const w = wallMap.get(op.wallId);
    if (!w) continue;
    const cx = w.start.x + (w.end.x - w.start.x) * op.t;
    const cz = w.start.z + (w.end.z - w.start.z) * op.t;
    const reach = op.kind === 'pintu_geser' ? 0.55 : Math.max(0.82, op.widthM * 0.92);
    const halfSpan = Math.max(0.45, op.widthM / 2 + 0.08);
    const horiz = Math.abs(w.end.x - w.start.x) >= Math.abs(w.end.z - w.start.z);
    zones.push(
      horiz
        ? { minX: round2(cx - halfSpan), maxX: round2(cx + halfSpan), minZ: round2(cz - reach), maxZ: round2(cz + reach) }
        : { minX: round2(cx - reach), maxX: round2(cx + reach), minZ: round2(cz - halfSpan), maxZ: round2(cz + halfSpan) },
    );
  }
  return zones;
}

export interface FurnitureCollisionReport {
  wallCollisions: string[];
  doorCollisions: string[];
  itemOverlaps: [string, string][];
}

export function detectFurnitureCollisions(scene: HouseSceneV1): FurnitureCollisionReport {
  const wallCollisions: string[] = [];
  const doorCollisions: string[] = [];
  const itemOverlaps: [string, string][] = [];
  const roomById = new Map(scene.rooms.map((r) => [r.id, r]));

  const indoorItems = scene.furniture.filter((f) => f.roomId !== null);
  for (const item of indoorItems) {
    const room = item.roomId ? roomById.get(item.roomId) : undefined;
    if (!room) continue;
    const box = furnitureFootprintBox(item);
    const inset = room.fungsi === 'carport' || room.fungsi === 'teras' ? 0.04 : 0.08;
    const corners: Pt2D[] = [
      { x: box.minX + inset * 0.2, z: box.minZ + inset * 0.2 },
      { x: box.maxX - inset * 0.2, z: box.minZ + inset * 0.2 },
      { x: box.maxX - inset * 0.2, z: box.maxZ - inset * 0.2 },
      { x: box.minX + inset * 0.2, z: box.maxZ - inset * 0.2 },
    ];
    const rbb = polygonBBox2D(room.polygon);
    const hitsWall =
      box.minX < rbb.minX + inset - 0.02 ||
      box.maxX > rbb.maxX - inset + 0.02 ||
      box.minZ < rbb.minZ + inset - 0.02 ||
      box.maxZ > rbb.maxZ - inset + 0.02 ||
      !corners.every((pt) => pointInPoly2D(pt.x, pt.z, room.polygon));
    if (hitsWall) wallCollisions.push(item.id);

    if (room.fungsi !== 'carport') {
      const doorZones = computeDoorClearanceZones(scene, item.level);
      if (doorZones.some((dz) => boxesOverlap2D(box, dz, -0.03))) {
        doorCollisions.push(item.id);
      }
    }
  }

  for (let i = 0; i < indoorItems.length; i++) {
    for (let j = i + 1; j < indoorItems.length; j++) {
      const a = indoorItems[i];
      const b = indoorItems[j];
      if (a.level !== b.level) continue;
      if (boxesOverlap2D(furnitureFootprintBox(a), furnitureFootprintBox(b), -0.02)) {
        itemOverlaps.push([a.id, b.id]);
      }
    }
  }

  return { wallCollisions, doorCollisions, itemOverlaps };
}

export function autoFurnishScene(scene: HouseSceneV1, roomId?: string): HouseSceneV1 {
  const targetRooms = roomId ? scene.rooms.filter((r) => r.id === roomId) : scene.rooms;
  const preserved = roomId
    ? scene.furniture.filter((f) => f.roomId !== roomId)
    : scene.furniture.filter((f) => f.roomId === null);

  const generated: ArchFurniture[] = [];
  let seq = preserved.length + 1;

  for (const r of targetRooms) {
    const bb = polygonBBox2D(r.polygon);
    const wallInset = r.fungsi === 'carport' || r.fungsi === 'teras' ? 0.08 : 0.14;
    const usableW = bb.w - wallInset * 2;
    const usableD = bb.d - wallInset * 2;
    if (usableW < 0.55 || usableD < 0.55) continue;

    const doorZones = r.fungsi === 'carport' ? [] : computeDoorClearanceZones(scene, r.level);
    const stairZones: RectBox2D[] = scene.stairs
      .filter((st) => st.fromLevel === r.level || st.toLevel === r.level)
      .map((st) => ({
        minX: st.xM - st.widthM / 2 - 0.15,
        maxX: st.xM + st.widthM / 2 + 0.15,
        minZ: st.zM - st.lengthM / 2 - 0.15,
        maxZ: st.zM + st.lengthM / 2 + 0.15,
      }));
    const placedBoxes: RectBox2D[] = [];

    const tryPlaceItem = (
      kind: ArchFurnitureKind,
      label: string,
      rawW: number,
      hM: number,
      rawD: number,
      prefAnchors: { ax: number; az: number; rot?: number }[],
      color = '#C9A97A',
    ) => {
      const wM = round2(Math.min(rawW, usableW - 0.06));
      const dM = round2(Math.min(rawD, usableD - 0.06));
      if (wM < 0.35 || dM < 0.35) return;

      const allCandidates: { ax: number; az: number; rot: number }[] = [
        ...prefAnchors.map((a) => ({ ax: a.ax, az: a.az, rot: a.rot ?? 0 })),
        { ax: 0.15, az: 0.15, rot: 0 },
        { ax: 0.85, az: 0.15, rot: 0 },
        { ax: 0.15, az: 0.85, rot: 0 },
        { ax: 0.85, az: 0.85, rot: 0 },
        { ax: 0.5, az: 0.18, rot: 0 },
        { ax: 0.5, az: 0.82, rot: 180 },
        { ax: 0.18, az: 0.5, rot: 90 },
        { ax: 0.82, az: 0.5, rot: -90 },
        { ax: 0.5, az: 0.5, rot: 0 },
      ];

      for (const cand of allCandidates) {
        const rad = (cand.rot * Math.PI) / 180;
        const c = Math.abs(Math.cos(rad));
        const s = Math.abs(Math.sin(rad));
        const effW = wM * c + dM * s;
        const effD = wM * s + dM * c;
        if (effW > usableW || effD > usableD) continue;

        const minCX = bb.minX + wallInset + effW / 2;
        const maxCX = bb.maxX - wallInset - effW / 2;
        const minCZ = bb.minZ + wallInset + effD / 2;
        const maxCZ = bb.maxZ - wallInset - effD / 2;
        if (minCX > maxCX + 0.01 || minCZ > maxCZ + 0.01) continue;

        const xM = round2(minCX + Math.max(0, maxCX - minCX) * Math.max(0, Math.min(1, cand.ax)));
        const zM = round2(minCZ + Math.max(0, maxCZ - minCZ) * Math.max(0, Math.min(1, cand.az)));
        const fBox = furnitureFootprintBox({ xM, zM, wM, dM, rotationDeg: cand.rot });

        const corners: Pt2D[] = [
          { x: fBox.minX, z: fBox.minZ },
          { x: fBox.maxX, z: fBox.minZ },
          { x: fBox.maxX, z: fBox.maxZ },
          { x: fBox.minX, z: fBox.maxZ },
        ];
        if (!corners.every((pt) => pointInPoly2D(pt.x, pt.z, r.polygon))) continue;
        if (doorZones.some((dz) => boxesOverlap2D(fBox, dz, 0.02))) continue;
        if (stairZones.some((sz) => boxesOverlap2D(fBox, sz, 0.04))) continue;
        if (placedBoxes.some((pb) => boxesOverlap2D(fBox, pb, 0.08))) continue;

        placedBoxes.push(fBox);
        generated.push({
          id: `furn-${r.id}-${seq++}`,
          level: r.level,
          roomId: r.id,
          kind,
          label,
          xM,
          yM: 0,
          zM,
          wM,
          hM,
          dM,
          rotationDeg: cand.rot,
          color,
        });
        return;
      }
    };

    switch (r.fungsi) {
      case 'kamar_utama':
        tryPlaceItem('kasur_queen', 'Tempat Tidur Queen', Math.min(1.6, usableW * 0.58), 0.55, Math.min(1.95, usableD * 0.62), [{ ax: 0.5, az: 0.15 }, { ax: 0.2, az: 0.5, rot: 90 }], '#EDE9E0');
        tryPlaceItem('lemari_pakaian', 'Lemari Pakaian', Math.min(1.3, usableW * 0.42), 2.05, 0.52, [{ ax: 0.9, az: 0.88 }, { ax: 0.1, az: 0.88 }], '#B58E63');
        break;
      case 'kamar_tidur':
        tryPlaceItem('kasur_single', 'Tempat Tidur', Math.min(1.05, usableW * 0.52), 0.52, Math.min(1.85, usableD * 0.62), [{ ax: 0.15, az: 0.2 }, { ax: 0.85, az: 0.2 }], '#EDE9E0');
        if (usableW >= 2.0) {
          tryPlaceItem('meja_kerja', 'Meja Belajar', 0.85, 0.75, 0.5, [{ ax: 0.88, az: 0.18 }, { ax: 0.88, az: 0.82 }], '#9B7B58');
        }
        break;
      case 'ruang_tamu':
      case 'ruang_keluarga':
        tryPlaceItem('sofa_3', 'Sofa 3 Dudukan', Math.min(1.85, usableW * 0.6), 0.82, 0.8, [{ ax: 0.5, az: 0.2 }, { ax: 0.18, az: 0.5, rot: 90 }], '#62736D');
        tryPlaceItem('meja_tamu', 'Meja Tamu', Math.min(0.95, usableW * 0.36), 0.42, 0.5, [{ ax: 0.5, az: 0.58 }, { ax: 0.52, az: 0.5 }], '#8D6E4E');
        break;
      case 'ruang_makan':
        tryPlaceItem('meja_makan_4', 'Meja Makan', Math.min(1.3, usableW * 0.6), 0.76, Math.min(0.8, usableD * 0.52), [{ ax: 0.5, az: 0.5 }], '#9B7451');
        break;
      case 'dapur':
        tryPlaceItem('kitchen_set_i', 'Kitchen Set', Math.min(1.8, usableW * 0.68), 0.85, 0.56, [{ ax: 0.5, az: 0.1 }, { ax: 0.5, az: 0.9 }], '#DDD4C6');
        if (usableW >= 2.1) {
          tryPlaceItem('kulkas_2p', 'Kulkas 2 Pintu', 0.65, 1.72, 0.62, [{ ax: 0.92, az: 0.12 }, { ax: 0.08, az: 0.12 }], '#475569');
        }
        break;
      case 'kamar_mandi':
        tryPlaceItem('kloset', 'Kloset Duduk', 0.4, 0.75, 0.62, [{ ax: 0.15, az: 0.85 }, { ax: 0.85, az: 0.85 }], '#FFFFFF');
        if (usableW >= 1.15 && usableD >= 1.25) {
          tryPlaceItem('wastafel_km', 'Wastafel', 0.44, 0.85, 0.38, [{ ax: 0.85, az: 0.18 }, { ax: 0.15, az: 0.18 }], '#FFFFFF');
        }
        break;
      case 'carport':
        tryPlaceItem('mobil_mpv', 'Mobil MPV', Math.min(1.72, usableW * 0.76), 1.55, Math.min(3.9, usableD * 0.82), [{ ax: 0.5, az: 0.5 }], '#64748B');
        break;
      case 'kerja':
        tryPlaceItem('meja_kerja', 'Meja Kerja', Math.min(1.3, usableW * 0.58), 0.75, 0.6, [{ ax: 0.5, az: 0.25 }, { ax: 0.5, az: 0.5 }], '#9B7B58');
        break;
      default:
        break;
    }
  }

  return {
    ...scene,
    meta: { ...scene.meta, updatedAt: new Date().toISOString(), revision: scene.meta.revision + 1 },
    furniture: [...preserved, ...generated],
  };
}

export interface HouseGeneratorBrief {
  projectId?: string;
  projectName?: string;
  location?: string;
  areaM2: number;
  floors: number;
  bedrooms: number;
  bathrooms: number;
  landWidthM?: number;
  landDepthM?: number;
  roadDirection?: 0 | 90 | 180 | 270;
  roofType?: ArchRoof['type'];
  style?: ArchFacade['style'];
  finishing?: 'standar' | 'menengah' | 'premium';
  budgetTargetRp?: number;
}

function defaultRoomLabel(fungsi: RoomFunction): string {
  const map: Record<RoomFunction, string> = {
    kamar_utama: 'Kamar Utama',
    kamar_tidur: 'Kamar Tidur',
    kamar_mandi: 'Kamar Mandi',
    dapur: 'Dapur',
    ruang_tamu: 'Ruang Tamu',
    ruang_makan: 'Ruang Makan',
    ruang_keluarga: 'Ruang Keluarga',
    teras: 'Teras',
    carport: 'Carport',
    cuci: 'Area Cuci',
    gudang: 'Gudang',
    tangga: 'Tangga',
    koridor: 'Koridor',
    kerja: 'Ruang Kerja',
  };
  return map[fungsi] ?? fungsi;
}

/**
 * Generator rumah arsitektural sesuai zoning publik -> semi-privat -> privat/servis
 * dan standar minimum Permenkes 2/2023 & PP 16/2021.
 */
export function generateArchitecturalHouse(brief: HouseGeneratorBrief): HouseSceneV1 {
  const floors = Math.max(1, Math.min(3, Math.round(brief.floors || 1)));
  const totalArea = Math.max(28, Math.min(300, brief.areaM2 || 60));
  const levelArea = totalArea / floors;
  const w = Math.max(5.5, snapM(Math.sqrt(levelArea * 0.82), 0.5));
  const d = Math.max(6.0, snapM(levelArea / w, 0.5));
  const landW = Math.max(w + 1.5, brief.landWidthM ?? Math.max(7, w + 2));
  const landD = Math.max(d + 4.5, brief.landDepthM ?? Math.max(12, d + 5));
  const now = new Date().toISOString();
  const paletteByStyle: Record<ArchFacade['style'], string> = {
    minimalis: 'putih-kayu',
    tropis: 'krem-terakota',
    skandinavia: 'putih-kayu',
    klasik_modern: 'putih-klasik',
    industrial: 'abu-beton',
  };
  const style = brief.style ?? 'minimalis';
  const roofType = brief.roofType ?? (style === 'skandinavia' ? 'pelana' : style === 'industrial' ? 'datar' : 'limasan');

  const levels: ArchLevel[] = [];
  const rooms: ArchRoom[] = [];
  const stairs: ArchStair[] = [];

  for (let lv = 0; lv < floors; lv++) {
    levels.push({
      index: lv,
      name: `Lantai ${lv + 1}`,
      elevationM: round2(lv * 3.2),
      heightM: 3.2,
      slabThicknessM: 0.14,
      footprint: [{ x: 0, z: 0 }, { x: w, z: 0 }, { x: w, z: d }, { x: 0, z: d }],
    });

    const addR = (id: string, name: string, fungsi: RoomFunction, x1: number, z1: number, x2: number, z2: number, zone: ArchRoom['zone'], floorMaterial: ArchFloorMaterial = 'granit') => {
      rooms.push({
        id,
        name,
        fungsi,
        level: lv,
        polygon: [{ x: round2(x1), z: round2(z1) }, { x: round2(x2), z: round2(z1) }, { x: round2(x2), z: round2(z2) }, { x: round2(x1), z: round2(z2) }],
        wet: fungsi === 'kamar_mandi' || fungsi === 'dapur' || fungsi === 'cuci',
        zone,
        floorMaterial: fungsi === 'kamar_mandi' ? 'keramik' : floorMaterial,
        wallColor: '#F5F2EB',
      });
    };

    if (lv === 0) {
      // Zoning depan (Z = 0 adalah sisi jalan): Teras + Carport, Ruang Tamu
      const zFront = snapM(d * 0.25);
      const zMid = snapM(d * 0.62);
      const splitFrontX = snapM(w * 0.48);

      addR('r-0-teras', 'Teras Depan', 'teras', 0, 0, splitFrontX, Math.min(1.6, zFront), 'depan', 'batu_alam');
      addR('r-0-tamu', 'Ruang Tamu', 'ruang_tamu', 0, Math.min(1.6, zFront), splitFrontX, zMid, 'depan', 'granit');
      addR('r-0-carport', 'Carport', 'carport', splitFrontX, 0, w, Math.min(4.2, zMid), 'depan', 'beton_ekspos');

      // Tengah & Belakang: Ruang Keluarga/Makan, Dapur, Kamar Utama (atau Kamar Tamu), Kamar Mandi (>= 1.5 x 1.5 m)
      const splitBackX = snapM(w * 0.55);
      const kmWidth = Math.max(1.5, snapM(Math.min(2.2, (w - splitBackX) * 0.45)));
      addR('r-0-keluarga', 'Ruang Keluarga & Makan', 'ruang_keluarga', splitFrontX, Math.min(4.2, zMid), w, d, 'tengah', 'granit');
      addR('r-0-dapur', 'Dapur', 'dapur', 0, zMid, Math.max(2.0, splitBackX - kmWidth), d, 'tengah', 'keramik');
      addR('r-0-km1', 'Kamar Mandi', 'kamar_mandi', Math.max(2.0, splitBackX - kmWidth), zMid, splitBackX, d, 'belakang', 'keramik');

      if (floors === 1) {
        // Tambah kamar di sisi kanan belakang bila 1 lantai
        const rKtW = round2(w - splitBackX);
        if (rKtW >= 2.4 && brief.bedrooms >= 1) {
          const halfZ = snapM(zMid + (d - zMid) / 2);
          rooms.pop(); // sesuaikan ruang keluarga agar 2 kamar muat
          rooms.pop();
          rooms.pop();
          const kmW = Math.max(1.5, snapM(w * 0.24));
          const leftW = snapM(w * 0.48);
          addR('r-0-keluarga', 'Ruang Keluarga', 'ruang_keluarga', 0, zMid, leftW, round2(d - 2.2), 'tengah', 'granit');
          addR('r-0-dapur', 'Dapur', 'dapur', 0, round2(d - 2.2), snapM(leftW - kmW > 1.8 ? leftW - kmW : leftW * 0.6), d, 'tengah', 'keramik');
          addR('r-0-km1', 'Kamar Mandi', 'kamar_mandi', snapM(leftW - kmW > 1.8 ? leftW - kmW : leftW * 0.6), round2(d - 2.2), leftW, d, 'belakang', 'keramik');
          addR('r-0-km_utama', 'Kamar Utama', 'kamar_utama', leftW, Math.min(3.8, zMid), w, halfZ, 'belakang', 'parket_kayu');
          if (brief.bedrooms >= 2) {
            addR('r-0-kt2', 'Kamar Tidur 2', 'kamar_tidur', leftW, halfZ, w, d, 'belakang', 'parket_kayu');
          }
        }
      } else {
        stairs.push({
          id: 'stair-1',
          fromLevel: 0,
          toLevel: 1,
          shape: 'L',
          xM: round2(w - 1.4),
          zM: round2(d * 0.58),
          widthM: 1.0,
          lengthM: 3.5, // tangga L: (2×3,5 m)×1,35/17 anak tangga → pijakan ≥ 25 cm
          rotationDeg: 0,
        });
      }
    } else {
      // Lantai atas: Zona depan (menghadap jalan Z = 0) & belakang (privat/servis)
      const splitX = snapM(w * 0.5);
      const splitZ = snapM(d * 0.52);
      addR(`r-${lv}-ku`, `Kamar Utama Lt.${lv + 1}`, 'kamar_utama', 0, 0, splitX, splitZ, 'depan', 'parket_kayu');
      addR(`r-${lv}-kt`, `Kamar Tidur Lt.${lv + 1}`, 'kamar_tidur', splitX, 0, w, splitZ, 'depan', 'parket_kayu');
      addR(`r-${lv}-kel`, `Ruang Keluarga Lt.${lv + 1}`, 'ruang_keluarga', splitX, splitZ, w, d, 'belakang', 'granit');
      addR(`r-${lv}-km`, `Kamar Mandi Lt.${lv + 1}`, 'kamar_mandi', 0, splitZ, Math.max(1.8, snapM(splitX * 0.55)), d, 'belakang', 'keramik');
      addR(`r-${lv}-kerja`, `Ruang Kerja Lt.${lv + 1}`, 'kerja', Math.max(1.8, snapM(splitX * 0.55)), splitZ, splitX, d, 'belakang', 'parket_kayu');
    }
  }

  const roofObj: ArchRoof = {
    type: roofType,
    pitchDeg: roofType === 'datar' ? 2 : 28,
    overhangM: 0.65,
    material: roofType === 'datar' ? 'dak_beton' : 'genteng_beton',
    color: roofType === 'datar' ? '#6B7280' : style === 'tropis' ? '#8C4A34' : '#4A4E4B',
  };
  const facadeObj: ArchFacade = {
    style,
    cantilever: floors > 1 ? 0.45 : 0,
    splitLevel: false,
    roofType,
    roofPitch: roofType === 'datar' ? 2 : 28,
    overhang: 0.65,
    canopy: true,
    windows: style === 'minimalis' ? 'panjang' : 'standar',
    louvre: style === 'tropis',
    columns: style === 'klasik_modern' ? 2 : 0,
    secondarySkin: style === 'tropis' && floors > 1,
    balcony: floors > 1,
    carport: 'terbuka',
    fence: false,
    accentWall: true,
    planter: true,
    frontStairs: true,
    palette: paletteByStyle[style],
  };
  const finishing = brief.finishing ?? 'menengah';

  const baseScene: HouseSceneV1 = {
    schemaVersion: HOUSE_SCENE_SCHEMA_VERSION,
    app: 'froyek-3d',
    kind: 'house_scene',
    version: HOUSE_SCENE_VERSION,
    meta: {
      projectId: brief.projectId ?? `house-${Date.now().toString(36)}`,
      projectName: brief.projectName ?? `Rumah ${style[0].toUpperCase() + style.slice(1)} ${totalArea}m²`,
      location: brief.location ?? 'Yogyakarta',
      createdAt: now,
      updatedAt: now,
      revision: 1,
      modelVersion: 1,
      geometryHash: computeGeometryHash({ levels, rooms, openings: [] }),
      ...(brief.budgetTargetRp ? { budgetTargetRp: brief.budgetTargetRp } : {}),
    },
    site: {
      landWidthM: round2(landW),
      landDepthM: round2(landD),
      roadDirection: brief.roadDirection ?? 0,
      setbackFrontM: 3, // sama dengan default standar (DEFAULT_SITE_SETBACK_FRONT_M) agar rumah awal tidak memicu peringatan non-default
      kdbLimit: 0.6,
    },
    levels,
    rooms,
    archWalls: [],
    openings: [],
    stairs,
    columns: [],
    roof: roofObj,
    facade: facadeObj,
    materials: resolveCanonicalMaterials({
      facade: facadeObj,
      roof: roofObj,
      spec: { finishing },
    }),
    furniture: [],
    spec: {
      finishing,
      foundation: 'batu_kali',
      soil: 'sedang',
    },
  };

  let withWalls = syncWallsAfterEdit(baseScene, [], []);

  // Pasang pintu masuk utama + pintu ruang + jendela dinding luar
  const extFrontWall = withWalls.archWalls.find((wItem) => wItem.level === 0 && !wItem.interior && Math.abs(wItem.start.z) < 0.2 && Math.abs(wItem.end.z) < 0.2);
  if (extFrontWall) {
    withWalls = placeOpeningOnNearestWall(withWalls, 0, { x: extFrontWall.start.x + (extFrontWall.end.x - extFrontWall.start.x) * 0.28, z: extFrontWall.start.z }, 'pintu_ganda', 1.2);
    withWalls = placeOpeningOnNearestWall(withWalls, 0, { x: extFrontWall.start.x + (extFrontWall.end.x - extFrontWall.start.x) * 0.72, z: extFrontWall.start.z }, 'jendela_panjang', 1.4);
  }
  for (const wItem of withWalls.archWalls) {
    const len = dist2D(wItem.start, wItem.end);
    const mid = { x: (wItem.start.x + wItem.end.x) / 2, z: (wItem.start.z + wItem.end.z) / 2 };
    if (wItem.interior && len >= 1.2) {
      withWalls = placeOpeningOnNearestWall(withWalls, wItem.level, mid, 'pintu', 0.9);
    }
  }

  // Jendela sadar-ruang: ukuran & ketinggian mengikuti fungsi ruangan yang berbatasan dengan
  // dinding luar (kamar mandi/kerja → bouvenlight kecil-tinggi; ruang tamu/keluarga → jendela lebar).
  const skipFungsi = new Set<RoomFunction>(['teras', 'carport', 'koridor', 'tangga']);
  const placedKeys = new Set<string>();
  for (const room of withWalls.rooms) {
    if (skipFungsi.has(room.fungsi)) continue;
    for (const e of polygonEdges2D(room.polygon)) {
      const wall = withWalls.archWalls.find(
        (w) =>
          !w.interior &&
          w.level === room.level &&
          ((dist2D(w.start, e.a) < 0.06 && dist2D(w.end, e.b) < 0.06) ||
            (dist2D(w.start, e.b) < 0.06 && dist2D(w.end, e.a) < 0.06)),
      );
      if (!wall) continue;
      const key = `${wall.id}:${room.id}`;
      if (placedKeys.has(key)) continue;
      placedKeys.add(key);
      const len = dist2D(wall.start, wall.end);
      if (len < 1.1 || wall.id === extFrontWall?.id) continue;
      let kind: ArchOpeningKind;
      let widthM: number;
      let heightM: number | undefined;
      let sillM: number | undefined;
      if (room.fungsi === 'kamar_mandi' || room.fungsi === 'kerja') {
        kind = 'bouvenlight';
        widthM = Math.min(0.6, len - 0.3);
        heightM = 0.8;
        sillM = 1.4;
      } else if (room.fungsi === 'ruang_tamu' || room.fungsi === 'ruang_keluarga') {
        kind = len >= 2.4 ? 'jendela_panjang' : 'jendela';
        widthM = Math.min(len >= 2.4 ? 1.8 : 1.2, len - 0.35);
      } else if (room.fungsi === 'dapur' || room.fungsi === 'cuci') {
        kind = 'jendela';
        widthM = Math.min(0.9, len - 0.3);
      } else {
        kind = 'jendela';
        widthM = Math.min(1.2, len - 0.35);
      }
      if (widthM < 0.4) continue;
      withWalls = placeOpeningOnNearestWall(withWalls, room.level, { x: (e.a.x + e.b.x) / 2, z: (e.a.z + e.b.z) / 2 }, kind, widthM, {
        wallId: wall.id,
        t: 0.5,
        heightM,
        sillM,
      });
    }
  }

  if (withWalls.facade.balcony && floors > 1) {
    withWalls = ensureBalconyAccessDoor(withWalls);
  }

  return ensureHouseSceneV1(autoFurnishScene(withWalls));
}
