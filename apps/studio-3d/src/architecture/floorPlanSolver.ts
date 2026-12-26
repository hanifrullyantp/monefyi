import {
  ensureHouseSceneV1,
  HOUSE_SCENE_SCHEMA_VERSION,
  HOUSE_SCENE_VERSION,
  resolveFacadePalette,
  type ArchColumn,
  type ArchFacade,
  type ArchLevel,
  type ArchOpening,
  type ArchRoom,
  type ArchStair,
  type ArchWall,
  type HouseSceneV1,
  type Pt2D,
  type RoomFunction,
} from './contract';
import {
  buildThreeDistinctConcepts,
  defaultFloorMaterialFor,
  parseArchitectNotes,
  wizardBriefV1Schema,
  type ConceptArchetype,
  type FloorPlanConceptV1,
  type WizardBriefV1,
  type WizardBriefV1Input,
  type WizardRegulations,
} from './floorPlanConcept';
import {
  autoFurnishScene,
  computeHouseAreas,
  deriveWallsFromRooms,
  dist2D,
  ensureBalconyAccessDoor,
  orthogonalUnionPolygon2D,
  polygonArea2D,
  polygonBBox2D,
  round2,
  snapM,
} from './geometry';

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type ValidationViolationCode =
  | 'ROOM_OVERLAP'
  | 'KDB_EXCEEDED'
  | 'SETBACK_VIOLATION'
  | 'MIN_ROOM_AREA'
  | 'MIN_ROOM_WIDTH'
  | 'BEDROOM_PASSTHROUGH'
  | 'DISCONNECTED_ROOM'
  | 'DAYLIGHT_VENTILATION'
  | 'BATHROOM_PLACEMENT'
  | 'INVALID_STAIR'
  | 'STAIR_HEADROOM'
  | 'OPENING_OVERFLOW'
  | 'OPENING_OVERLAP'
  | 'EMPTY_DESIGN';

export interface DesignViolation {
  code: ValidationViolationCode;
  severity: 'hard' | 'warning';
  path: string;
  message: string;
  roomIds?: string[];
  details?: Record<string, number | string>;
}

export interface DesignScoreBreakdown {
  total: number;
  kdbSempadan: number;
  sirkulasiPrivasi: number;
  cahayaVentilasi: number;
  proporsiRuang: number;
  posisiKamarMandi: number;
  efisiensiRuang: number;
  lowestDimension:
  | 'kdbSempadan'
  | 'sirkulasiPrivasi'
  | 'cahayaVentilasi'
  | 'proporsiRuang'
  | 'posisiKamarMandi'
  | 'efisiensiRuang';
}

export interface DesignValidationResult {
  valid: boolean;
  hardViolations: DesignViolation[];
  warnings: DesignViolation[];
  scores: DesignScoreBreakdown;
  metrics: {
    buildingAreaM2: number;
    carportM2: number;
    footprintLv0M2: number;
    landAreaM2: number;
    kdbRatio: number;
    kdbLimit: number;
    circulationRatio: number;
    roomAreas: { id: string; name: string; fungsi: RoomFunction; level: number; areaM2: number; widthM: number; depthM: number }[];
  };
}

export interface ValidationRuleOverrides {
  kdbLimit?: number;
  gsbFrontM?: number;
  gsbSideM?: number;
  gsbBackM?: number;
  strictSetbacks?: boolean;
}

const DEFAULT_MIN_ROOM_STD: Record<RoomFunction, { minAreaM2: number; minWidthM: number }> = {
  kamar_utama: { minAreaM2: 7.5, minWidthM: 2.4 },
  kamar_tidur: { minAreaM2: 5.8, minWidthM: 2.0 },
  kamar_mandi: { minAreaM2: 2.1, minWidthM: 1.15 },
  dapur: { minAreaM2: 3.2, minWidthM: 1.5 },
  ruang_tamu: { minAreaM2: 5.5, minWidthM: 2.1 },
  ruang_makan: { minAreaM2: 4.5, minWidthM: 1.9 },
  ruang_keluarga: { minAreaM2: 6.5, minWidthM: 2.2 },
  teras: { minAreaM2: 1.8, minWidthM: 1.0 },
  carport: { minAreaM2: 9.0, minWidthM: 2.3 },
  cuci: { minAreaM2: 1.8, minWidthM: 1.1 },
  gudang: { minAreaM2: 1.5, minWidthM: 1.0 },
  tangga: { minAreaM2: 2.2, minWidthM: 0.85 },
  koridor: { minAreaM2: 1.2, minWidthM: 0.9 },
  kerja: { minAreaM2: 4.0, minWidthM: 1.75 },
};

function pointInPolygonStrictOrEdge(x: number, z: number, poly: Pt2D[]): boolean {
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
 * Menghitung luas irisan 2D eksak untuk poligon ortogonal maupun poligon umum (grid sel eksak + sampling halus untuk miring)
 * lengkap dengan kotak koordinat area tumpang tindih.
 */
export function computePolygonOverlap2D(
  polyA: Pt2D[],
  polyB: Pt2D[],
): { areaM2: number; box: { minX: number; maxX: number; minZ: number; maxZ: number } | null } {
  const bbA = polygonBBox2D(polyA);
  const bbB = polygonBBox2D(polyB);
  const ix0 = Math.max(bbA.minX, bbB.minX);
  const ix1 = Math.min(bbA.maxX, bbB.maxX);
  const iz0 = Math.max(bbA.minZ, bbB.minZ);
  const iz1 = Math.min(bbA.maxZ, bbB.maxZ);
  if (ix1 - ix0 <= 0.005 || iz1 - iz0 <= 0.005) {
    return { areaM2: 0, box: null };
  }

  // Dekomposisi sel koordinat X/Z: eksak 100% untuk poligon ortogonal, ditambah subdivisi jika ada tepi diagonal
  const xsSet = new Set<number>([ix0, ix1]);
  const zsSet = new Set<number>([iz0, iz1]);
  const isOrthogonal = (poly: Pt2D[]) =>
    poly.every((p, idx) => {
      const q = poly[(idx + 1) % poly.length];
      return Math.abs(p.x - q.x) < 1e-4 || Math.abs(p.z - q.z) < 1e-4;
    });

  if (isOrthogonal(polyA) && isOrthogonal(polyB)) {
    for (const p of [...polyA, ...polyB]) {
      if (p.x > ix0 && p.x < ix1) xsSet.add(round2(p.x));
      if (p.z > iz0 && p.z < iz1) zsSet.add(round2(p.z));
    }
  } else {
    const steps = 20;
    for (let s = 1; s < steps; s++) {
      xsSet.add(ix0 + ((ix1 - ix0) * s) / steps);
      zsSet.add(iz0 + ((iz1 - iz0) * s) / steps);
    }
  }

  const xs = [...xsSet].sort((a, b) => a - b);
  const zs = [...zsSet].sort((a, b) => a - b);
  let area = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < xs.length - 1; i++) {
    const x0 = xs[i];
    const x1 = xs[i + 1];
    if (x1 - x0 < 1e-5) continue;
    const cx = (x0 + x1) / 2;
    for (let j = 0; j < zs.length - 1; j++) {
      const z0 = zs[j];
      const z1 = zs[j + 1];
      if (z1 - z0 < 1e-5) continue;
      const cz = (z0 + z1) / 2;
      if (pointInPolygonStrictOrEdge(cx, cz, polyA) && pointInPolygonStrictOrEdge(cx, cz, polyB)) {
        area += (x1 - x0) * (z1 - z0);
        if (x0 < minX) minX = x0;
        if (x1 > maxX) maxX = x1;
        if (z0 < minZ) minZ = z0;
        if (z1 > maxZ) maxZ = z1;
      }
    }
  }

  const areaM2 = round2(area);
  if (areaM2 <= 0.01) return { areaM2: 0, box: null };
  return {
    areaM2,
    box: {
      minX: round2(minX),
      maxX: round2(maxX),
      minZ: round2(minZ),
      maxZ: round2(maxZ),
    },
  };
}

function sharedBoundaryLength(polyA: Pt2D[], polyB: Pt2D[], tol = 0.12): number {
  let shared = 0;
  for (let i = 0; i < polyA.length; i++) {
    const a1 = polyA[i];
    const a2 = polyA[(i + 1) % polyA.length];
    const adx = a2.x - a1.x;
    const adz = a2.z - a1.z;
    const alen = Math.hypot(adx, adz);
    if (alen < 0.05) continue;
    const ux = adx / alen;
    const uz = adz / alen;
    for (let j = 0; j < polyB.length; j++) {
      const b1 = polyB[j];
      const b2 = polyB[(j + 1) % polyB.length];
      const off1 = Math.abs((b1.x - a1.x) * uz - (b1.z - a1.z) * ux);
      const off2 = Math.abs((b2.x - a1.x) * uz - (b2.z - a1.z) * ux);
      if (off1 > tol || off2 > tol) continue;
      const p1 = (b1.x - a1.x) * ux + (b1.z - a1.z) * uz;
      const p2 = (b2.x - a1.x) * ux + (b2.z - a1.z) * uz;
      const lo = Math.max(0, Math.min(p1, p2));
      const hi = Math.min(alen, Math.max(p1, p2));
      if (hi - lo > 0.05) shared += hi - lo;
    }
  }
  return round2(shared);
}

function pointDistanceToPolyEdges(pt: Pt2D, poly: Pt2D[]): number {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len2 = dx * dx + dz * dz;
    const t = len2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.z - a.z) * dz) / len2));
    const qx = a.x + dx * t;
    const qz = a.z + dz * t;
    const d = Math.hypot(pt.x - qx, pt.z - qz);
    if (d < best) best = d;
  }
  return best;
}

function fmtIdNum(n: number, digits = 2): string {
  return n.toFixed(digits).replace('.', ',');
}

/**
 * Mesin Validasi & Penilaian Arsitektur Rumah Tinggal Indonesia (dipakai bersama oleh Wizard Fase 2 & MCP Fase 5).
 */
export function validateArchitecturalDesign(
  scene: HouseSceneV1,
  overrides: ValidationRuleOverrides = {},
): DesignValidationResult {
  const hardViolations: DesignViolation[] = [];
  const warnings: DesignViolation[] = [];

  if (!scene.rooms.length) {
    hardViolations.push({
      code: 'EMPTY_DESIGN',
      severity: 'hard',
      path: 'rooms',
      message: 'Desain belum memiliki ruang sama sekali (rooms[] kosong).',
    });
  }

  const kdbLimit = overrides.kdbLimit ?? scene.site.kdbLimit ?? 0.6;
  const gsbFrontM = overrides.gsbFrontM ?? scene.site.setbackFrontM ?? 3.0;
  const gsbSideM = overrides.gsbSideM ?? 0;
  const gsbBackM = overrides.gsbBackM ?? 1.0;

  const areas = computeHouseAreas(scene);
  const landAreaM2 = scene.site.landAreaM2 ?? round2(scene.site.landWidthM * scene.site.landDepthM);

  // KDB memakai luas tertutup lantai dasar + 50% teras terbuka (carport terbuka tanpa dinding tidak dihitung bangunan tertutup)
  const lv0CoveredRooms = scene.rooms.filter((r) => r.level === 0 && r.fungsi !== 'carport');
  const lv0Union = orthogonalUnionPolygon2D(lv0CoveredRooms.map((r) => r.polygon));
  const coveredFootprintLv0 = lv0Union
    ? polygonArea2D(lv0Union)
    : round2(lv0CoveredRooms.reduce((s, r) => s + polygonArea2D(r.polygon), 0));
  const kdbRatio = landAreaM2 > 0 ? round2(coveredFootprintLv0 / landAreaM2) : 0;

  // 1. Cek tumpang tindih antar-ruang pada lantai yang sama
  for (let i = 0; i < scene.rooms.length; i++) {
    for (let j = i + 1; j < scene.rooms.length; j++) {
      const rA = scene.rooms[i];
      const rB = scene.rooms[j];
      if (rA.level !== rB.level) continue;
      const ov = computePolygonOverlap2D(rA.polygon, rB.polygon);
      if (ov.areaM2 > 0.02 && ov.box) {
        hardViolations.push({
          code: 'ROOM_OVERLAP',
          severity: 'hard',
          path: `rooms[${i}]`,
          roomIds: [rA.id, rB.id],
          message: `rooms[${i}] ("${rA.name}") tumpang tindih dengan rooms[${j}] ("${rB.name}") sebesar ${fmtIdNum(ov.areaM2)} m² pada koordinat X=[${ov.box.minX.toFixed(2)}..${ov.box.maxX.toFixed(2)}], Z=[${ov.box.minZ.toFixed(2)}..${ov.box.maxZ.toFixed(2)}].`,
          details: { overlapM2: ov.areaM2, roomIndexA: i, roomIndexB: j },
        });
      }
    }
  }

  // 2. Cek KDB & Sempadan Lahan
  const maxAllowedKdbM2 = round2(landAreaM2 * kdbLimit);
  if (coveredFootprintLv0 > maxAllowedKdbM2 + 0.35) {
    const excess = round2(coveredFootprintLv0 - maxAllowedKdbM2);
    hardViolations.push({
      code: 'KDB_EXCEEDED',
      severity: 'hard',
      path: 'site.kdbLimit',
      message: `Tapak bangunan lantai dasar (${fmtIdNum(coveredFootprintLv0)} m² / ${Math.round(kdbRatio * 100)}%) melebihi batas KDB ${Math.round(kdbLimit * 100)}% (${fmtIdNum(maxAllowedKdbM2)} m²) sebesar ${fmtIdNum(excess)} m².`,
      details: { coveredFootprintLv0, maxAllowedKdbM2, excessM2: excess },
    });
  }

  if (scene.rooms.length > 0) {
    const allLv0 = scene.rooms.filter((r) => r.level === 0);
    const habLv0 = allLv0.filter((r) => r.fungsi !== 'carport' && r.fungsi !== 'teras');
    const targetForGsb = habLv0.length ? habLv0 : allLv0;
    const allBBoxes = allLv0.map((r) => polygonBBox2D(r.polygon));
    const gMinX = Math.min(...allBBoxes.map((b) => b.minX));
    const gMaxX = Math.max(...allBBoxes.map((b) => b.maxX));
    const gMinZ = Math.min(...allBBoxes.map((b) => b.minZ));
    const gMaxZ = Math.max(...allBBoxes.map((b) => b.maxZ));
    const totalW = round2(gMaxX - gMinX);
    const totalD = round2(gMaxZ - gMinZ);

    const maxAllowedW = round2(scene.site.landWidthM - gsbSideM * 2);
    if (totalW > maxAllowedW + 0.15) {
      hardViolations.push({
        code: 'SETBACK_VIOLATION',
        severity: 'hard',
        path: 'site.landWidthM',
        message: `Lebar total bangunan (${fmtIdNum(totalW)} m) melebihi lebar kavling efektif setelah sempadan samping (${fmtIdNum(maxAllowedW)} m pada lahan ${fmtIdNum(scene.site.landWidthM, 1)} m).`,
      });
    }

    // Dukung konvensi koordinat garis-bangunan (Z mulai >= 0) maupun koordinat kavling (Z mulai >= gsbFrontM)
    const usesLotOrigin = gMinZ >= gsbFrontM - 0.1 && gMaxZ <= scene.site.landDepthM + 0.15;
    if (usesLotOrigin) {
      const habMinZ = Math.min(...targetForGsb.map((r) => polygonBBox2D(r.polygon).minZ));
      if (habMinZ < gsbFrontM - 0.15) {
        hardViolations.push({
          code: 'SETBACK_VIOLATION',
          severity: 'hard',
          path: 'site.setbackFrontM',
          message: `Bangunan utama melanggar Garis Sempadan Bangunan (GSB) depan: posisi Z=${fmtIdNum(habMinZ)} m kurang dari GSB ${fmtIdNum(gsbFrontM)} m.`,
        });
      }
      if (gMaxZ > scene.site.landDepthM - gsbBackM + 0.15) {
        hardViolations.push({
          code: 'SETBACK_VIOLATION',
          severity: 'hard',
          path: 'site.landDepthM',
          message: `Bangunan belakang (Z=${fmtIdNum(gMaxZ)} m) melewati batas sempadan belakang (${fmtIdNum(gsbBackM)} m dari kedalaman lahan ${fmtIdNum(scene.site.landDepthM, 1)} m).`,
        });
      }
    } else {
      if (gMinZ < -0.15) {
        hardViolations.push({
          code: 'SETBACK_VIOLATION',
          severity: 'hard',
          path: 'site.setbackFrontM',
          message: `Ruang menonjol melewati garis GSB depan sebesar ${fmtIdNum(Math.abs(gMinZ))} m (Z=${fmtIdNum(gMinZ)} m < 0).`,
        });
      }
      const maxBuildDepth = round2(scene.site.landDepthM - gsbFrontM - gsbBackM);
      if (totalD > maxBuildDepth + 0.2) {
        hardViolations.push({
          code: 'SETBACK_VIOLATION',
          severity: 'hard',
          path: 'site.landDepthM',
          message: `Kedalaman bangunan (${fmtIdNum(totalD)} m) melebihi kedalaman efektif lahan (${fmtIdNum(maxBuildDepth)} m setelah GSB depan ${fmtIdNum(gsbFrontM, 1)} m & sempadan belakang ${fmtIdNum(gsbBackM, 1)} m).`,
        });
      }
    }
  }

  // 3. Cek luas & lebar minimum tiap ruang
  const roomAreas = scene.rooms.map((r, idx) => {
    const areaM2 = polygonArea2D(r.polygon);
    const bb = polygonBBox2D(r.polygon);
    const minDim = round2(Math.min(bb.w, bb.d));
    const std = DEFAULT_MIN_ROOM_STD[r.fungsi] ?? { minAreaM2: 2.0, minWidthM: 1.0 };

    if (areaM2 < std.minAreaM2 - 0.15) {
      hardViolations.push({
        code: 'MIN_ROOM_AREA',
        severity: 'hard',
        path: `rooms[${idx}].polygon`,
        roomIds: [r.id],
        message: `rooms[${idx}] ("${r.name}", fungsi=${r.fungsi}) memiliki luas ${fmtIdNum(areaM2)} m², kurang dari luas minimum ${fmtIdNum(std.minAreaM2)} m².`,
      });
    } else if (minDim < std.minWidthM - 0.1) {
      hardViolations.push({
        code: 'MIN_ROOM_WIDTH',
        severity: 'hard',
        path: `rooms[${idx}].polygon`,
        roomIds: [r.id],
        message: `rooms[${idx}] ("${r.name}") terlalu sempit (${fmtIdNum(bb.w, 1)}×${fmtIdNum(bb.d, 1)} m); lebar sisi terpendek minimal ${fmtIdNum(std.minWidthM)} m.`,
      });
    }

    return {
      id: r.id,
      name: r.name,
      fungsi: r.fungsi,
      level: r.level,
      areaM2,
      widthM: bb.w,
      depthM: bb.d,
    };
  });

  // 4. Sirkulasi BFS: Semua ruang dapat dicapai dari luar TANPA harus melewati kamar tidur
  const wallById = new Map<string, ArchWall>(scene.archWalls.map((w) => [w.id, w]));
  const adj = new Map<string, Set<string>>();
  for (const r of scene.rooms) adj.set(r.id, new Set());
  const entryRoomIds = new Set<string>();

  const doorOpenings = scene.openings.filter(
    (o) => o.kind === 'pintu' || o.kind === 'pintu_ganda' || o.kind === 'pintu_geser',
  );

  for (const r of scene.rooms) {
    if (r.level === 0 && (r.fungsi === 'teras' || r.fungsi === 'carport')) {
      entryRoomIds.add(r.id);
    }
  }

  for (const op of doorOpenings) {
    const w = wallById.get(op.wallId);
    if (!w) continue;
    const pt: Pt2D = {
      x: w.start.x + (w.end.x - w.start.x) * op.t,
      z: w.start.z + (w.end.z - w.start.z) * op.t,
    };
    const touching = scene.rooms.filter(
      (r) => r.level === op.level && pointDistanceToPolyEdges(pt, r.polygon) <= Math.max(0.28, w.thicknessM + 0.15),
    );
    if ((!w.interior || op.toExterior || op.isEntry) && op.level === 0) {
      for (const tr of touching) entryRoomIds.add(tr.id);
    }
    for (let a = 0; a < touching.length; a++) {
      for (let b = a + 1; b < touching.length; b++) {
        adj.get(touching[a].id)?.add(touching[b].id);
        adj.get(touching[b].id)?.add(touching[a].id);
      }
    }
  }

  // Ruang terbuka (teras/carport) atau ruang koridor/keluarga/makan open-plan yang berbagi tepi >= 0.85 m tanpa dinding penghalang penuh
  for (let i = 0; i < scene.rooms.length; i++) {
    for (let j = i + 1; j < scene.rooms.length; j++) {
      const rA = scene.rooms[i];
      const rB = scene.rooms[j];
      if (rA.level !== rB.level) continue;
      const openPair =
        ((rA.fungsi === 'ruang_keluarga' || rA.fungsi === 'ruang_makan' || rA.fungsi === 'koridor' || rA.fungsi === 'tangga' || rA.fungsi === 'dapur') &&
          (rB.fungsi === 'ruang_keluarga' || rB.fungsi === 'ruang_makan' || rB.fungsi === 'koridor' || rB.fungsi === 'tangga' || rB.fungsi === 'dapur')) ||
        (rA.fungsi === 'teras' && rB.fungsi === 'carport') ||
        (rB.fungsi === 'teras' && rA.fungsi === 'carport');
      if (openPair && sharedBoundaryLength(rA.polygon, rB.polygon) >= 0.85) {
        adj.get(rA.id)?.add(rB.id);
        adj.get(rB.id)?.add(rA.id);
      }
    }
  }

  // Koneksi vertikal tangga antar-lantai ke ruang sirkulasi/keluarga/koridor/tangga terdekat pada fromLevel & toLevel
  for (const st of scene.stairs) {
    const pt: Pt2D = { x: st.xM, z: st.zM };
    const pickHostRooms = (lv: number) => {
      const candidates = scene.rooms.filter((r) => r.level === lv);
      const nonBed = candidates.filter((r) => r.fungsi !== 'kamar_utama' && r.fungsi !== 'kamar_tidur' && r.fungsi !== 'kamar_mandi');
      const pool = nonBed.length ? nonBed : candidates;
      return pool
        .map((r) => ({
          r,
          d: pointInPolygonStrictOrEdge(pt.x, pt.z, r.polygon) ? 0 : pointDistanceToPolyEdges(pt, r.polygon),
        }))
        .filter((x) => x.d <= Math.max(st.lengthM, st.widthM) * 0.8 + 0.6)
        .map((x) => x.r);
    };
    const lowerRooms = pickHostRooms(st.fromLevel);
    const upperRooms = pickHostRooms(st.toLevel);
    for (const lr of lowerRooms) {
      for (const ur of upperRooms) {
        adj.get(lr.id)?.add(ur.id);
        adj.get(ur.id)?.add(lr.id);
      }
    }
  }

  // Fallback pintu masuk bila JSON eksternal belum menandai pintu luar
  if (entryRoomIds.size === 0 && scene.rooms.length > 0) {
    const lv0Front = [...scene.rooms]
      .filter((r) => r.level === 0 && r.fungsi !== 'kamar_utama' && r.fungsi !== 'kamar_tidur' && r.fungsi !== 'kamar_mandi')
      .sort((a, b) => polygonBBox2D(a.polygon).minZ - polygonBBox2D(b.polygon).minZ)[0];
    if (lv0Front) entryRoomIds.add(lv0Front.id);
  }

  // BFS penuh (dengan melewati kamar tidur) vs BFS ketat (tanpa transit lewat kamar tidur)
  const bfsReach = (blockBedroomTransit: boolean): Set<string> => {
    const visited = new Set<string>();
    const queue: string[] = [];
    for (const id of entryRoomIds) {
      visited.add(id);
      queue.push(id);
    }
    while (queue.length > 0) {
      const curId = queue.shift()!;
      const curRoom = scene.rooms.find((r) => r.id === curId);
      const isBedroom = curRoom?.fungsi === 'kamar_utama' || curRoom?.fungsi === 'kamar_tidur';
      if (blockBedroomTransit && isBedroom && !entryRoomIds.has(curId)) {
        // Boleh masuk ke kamar tidur, tetapi tidak boleh menjadikannya koridor transit ke ruang lain
        continue;
      }
      for (const nxt of adj.get(curId) ?? []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }
    return visited;
  };

  const reachableWithoutBedTransit = bfsReach(true);
  const reachableAny = bfsReach(false);
  const hasPublicBathReachable = scene.rooms.some(
    (r) => r.fungsi === 'kamar_mandi' && reachableWithoutBedTransit.has(r.id),
  );

  scene.rooms.forEach((r, idx) => {
    if (reachableWithoutBedTransit.has(r.id)) return;
    // Izinkan kamar mandi dalam (en-suite) di Kamar Utama HANYA jika sudah ada kamar mandi lain yang dapat diakses umum
    if (r.fungsi === 'kamar_mandi' && hasPublicBathReachable && reachableAny.has(r.id)) {
      const touchesMaster = [...(adj.get(r.id) ?? [])].some(
        (nid) => scene.rooms.find((rm) => rm.id === nid)?.fungsi === 'kamar_utama',
      );
      if (touchesMaster) return;
    }
    if (reachableAny.has(r.id)) {
      hardViolations.push({
        code: 'BEDROOM_PASSTHROUGH',
        severity: 'hard',
        path: `rooms[${idx}]`,
        roomIds: [r.id],
        message: `rooms[${idx}] ("${r.name}") hanya bisa dicapai dengan melewati kamar tidur. Tambahkan pintu dari ruang keluarga/koridor agar privasi kamar terjaga.`,
      });
    } else {
      hardViolations.push({
        code: 'DISCONNECTED_ROOM',
        severity: 'hard',
        path: `rooms[${idx}]`,
        roomIds: [r.id],
        message: `rooms[${idx}] ("${r.name}") terisolasi dan belum memiliki bukaan pintu penghubung dari pintu masuk/sirkulasi utama.`,
      });
    }
  });

  // 5. Ventilasi & Cahaya Alami (Kamar Tidur & Ruang Huni Utama wajib memiliki sisi luar / courtyard + jendela)
  let ventilatedRoomsCount = 0;
  const windowLikeOpenings = scene.openings.filter(
    (o) =>
      o.kind === 'jendela' ||
      o.kind === 'jendela_panjang' ||
      o.kind === 'kaca_mati' ||
      o.kind === 'bouvenlight' ||
      o.kind === 'pintu_geser',
  );

  scene.rooms.forEach((r, idx) => {
    const lv = scene.levels.find((l) => l.index === r.level);
    const otherRooms = scene.rooms.filter((or) => or.level === r.level && or.id !== r.id && or.fungsi !== 'teras' && or.fungsi !== 'carport');
    const perim = r.polygon.reduce((s, p, k) => s + dist2D(p, r.polygon[(k + 1) % r.polygon.length]), 0);
    const sharedClosed = otherRooms.reduce((s, or) => s + sharedBoundaryLength(r.polygon, or.polygon), 0);
    const exposedExteriorLen = round2(Math.max(0, perim - sharedClosed));

    const hasWindowOrExtDoor = windowLikeOpenings.some((o) => {
      if (o.level !== r.level) return false;
      const w = wallById.get(o.wallId);
      if (!w || w.interior) return false;
      const pt: Pt2D = {
        x: w.start.x + (w.end.x - w.start.x) * o.t,
        z: w.start.z + (w.end.z - w.start.z) * o.t,
      };
      return pointDistanceToPolyEdges(pt, r.polygon) <= 0.32;
    });

    if (exposedExteriorLen >= 0.9 && (hasWindowOrExtDoor || r.fungsi === 'teras' || r.fungsi === 'carport' || !lv)) {
      ventilatedRoomsCount++;
    }

    if (r.fungsi === 'kamar_utama' || r.fungsi === 'kamar_tidur') {
      if (exposedExteriorLen < 0.85) {
        hardViolations.push({
          code: 'DAYLIGHT_VENTILATION',
          severity: 'hard',
          path: `rooms[${idx}]`,
          roomIds: [r.id],
          message: `rooms[${idx}] ("${r.name}") terkurung di tengah bangunan tanpa dinding luar/courtyard untuk jendela cahaya & ventilasi alami.`,
        });
      } else if (!hasWindowOrExtDoor) {
        hardViolations.push({
          code: 'DAYLIGHT_VENTILATION',
          severity: 'hard',
          path: `rooms[${idx}]`,
          roomIds: [r.id],
          message: `rooms[${idx}] ("${r.name}") belum memiliki jendela atau pintu kaca ke udara luar untuk cahaya & ventilasi alami.`,
        });
      }
    }
  });

  // 6. Posisi Kamar Mandi (penalti/peringatan bila pintu KM membuka tepat ke Ruang Tamu atau Ruang Makan)
  let badBathCount = 0;
  scene.rooms.forEach((r, idx) => {
    if (r.fungsi !== 'kamar_mandi') return;
    const neighbors = [...(adj.get(r.id) ?? [])]
      .map((id) => scene.rooms.find((rm) => rm.id === id))
      .filter(Boolean) as ArchRoom[];
    const opensToGuestOrDining = neighbors.some((n) => n.fungsi === 'ruang_tamu' || n.fungsi === 'ruang_makan');
    if (opensToGuestOrDining) {
      badBathCount++;
      warnings.push({
        code: 'BATHROOM_PLACEMENT',
        severity: 'warning',
        path: `rooms[${idx}]`,
        roomIds: [r.id],
        message: `Pintu "${r.name}" membuka langsung ke Ruang Tamu/Makan; disarankan menghadap koridor atau area transisi.`,
      });
    }
    const rbb = polygonBBox2D(r.polygon);
    const lv0MinZ = Math.min(...scene.rooms.filter((rm) => rm.level === r.level).map((rm) => polygonBBox2D(rm.polygon).minZ));
    if (r.level === 0 && Math.abs(rbb.minZ - lv0MinZ) < 0.15 && scene.rooms.length > 3) {
      badBathCount++;
      warnings.push({
        code: 'BATHROOM_PLACEMENT',
        severity: 'warning',
        path: `rooms[${idx}]`,
        roomIds: [r.id],
        message: `"${r.name}" berada tepat di fasad terdepan lantai 1; sebaiknya digeser ke sisi tengah/belakang.`,
      });
    }
  });

  // 7. Validasi Tangga untuk Rumah Bertingkat
  if (scene.levels.length > 1) {
    for (let lvIdx = 0; lvIdx < scene.levels.length - 1; lvIdx++) {
      const stair = scene.stairs.find((s) => s.fromLevel === lvIdx && s.toLevel === lvIdx + 1);
      if (!stair) {
        hardViolations.push({
          code: 'INVALID_STAIR',
          severity: 'hard',
          path: 'stairs',
          message: `Rumah ${scene.levels.length} lantai wajib memiliki tangga penghubung dari Lantai ${lvIdx + 1} ke Lantai ${lvIdx + 2}.`,
        });
        continue;
      }
      const lvH = scene.levels[lvIdx]?.heightM ?? 3.2;
      const stepCount = Math.max(10, Math.round((lvH * 1000) / 185));
      const riserM = lvH / stepCount;
       const effectiveRunM = stair.shape === 'lurus' ? stair.lengthM : stair.lengthM * 1.35;
       // Tangga L/U membagi anak tangga ke dua flight; panjang efektif juga dibagi
       // ke flight agar pijakan tidak dinilai dua kali lebih pendek dari geometri.
       const stepsPerFlight = stair.shape === 'lurus' ? stepCount : Math.ceil(stepCount / 2);
       const treadM = effectiveRunM / stepsPerFlight;
      if (stair.widthM < 0.8 || stair.lengthM < 2.1 || riserM > 0.2 || riserM < 0.15 || treadM < 0.25) {
        hardViolations.push({
          code: 'INVALID_STAIR',
          severity: 'hard',
          path: `stairs[${scene.stairs.indexOf(stair)}]`,
          message: `Geometri tangga "${stair.id}" tidak ergonomis (lebar=${fmtIdNum(stair.widthM)} m, panjang=${fmtIdNum(stair.lengthM)} m, tinggi injakan=${fmtIdNum(riserM * 100, 1)} cm, pijakan=${fmtIdNum(treadM * 100, 1)} cm). Standar: lebar ≥ 0,80 m, tinggi injakan 15–20 cm, pijakan ≥ 25 cm.`,
        });
      }
      if (stair.shape === 'L' || stair.shape === 'U') {
        const landingH = riserM * Math.floor(stepCount / 2);
        if (landingH < 2.0) {
          warnings.push({
            code: 'STAIR_HEADROOM',
            severity: 'warning',
            path: `stairs[${scene.stairs.indexOf(stair)}]`,
            message: `Bordes tengah tangga "${stair.id}" hanya setinggi ${fmtIdNum(landingH * 100, 1)} cm (< 2,0 m); ruang di bawah bordes tidak memenuhi headroom untuk dilalui.`,
          });
        }
      } else {
        warnings.push({
          code: 'STAIR_HEADROOM',
          severity: 'warning',
          path: `stairs[${scene.stairs.indexOf(stair)}]`,
          message: `Tangga lurus "${stair.id}": pastikan bukaan pelat lantai atas mencakup zona dengan headroom ≥ 2,0 m di atas seluruh pijakan.`,
        });
      }
    }
  }

  // 7b. Validasi Bukaan (pintu/jendela): lebar eksak harus muat di dinding dan tidak bertumpuk
  const openingWallMap = new Map(scene.archWalls.map((w) => [w.id, w]));
  const opsByWall = new Map<string, ArchOpening[]>();
  scene.openings.forEach((op, idx) => {
    const wall = openingWallMap.get(op.wallId);
    if (!wall) return;
    const wallLen = dist2D(wall.start, wall.end);
    const center = op.t * wallLen;
    const half = op.widthM / 2 + 0.05;
    if (center - half < 0.02 || center + half > wallLen - 0.02 || op.widthM > wallLen - 0.1) {
      warnings.push({
        code: 'OPENING_OVERFLOW',
        severity: 'warning',
        path: `openings[${idx}]`,
        message: `Bukaan "${op.kind}" (lebar ${fmtIdNum(op.widthM)} m) melebihi atau menembus ujung dinding "${wall.id}" (panjang ${fmtIdNum(wallLen)} m).`,
      });
      return;
    }
    const siblings = opsByWall.get(op.wallId) ?? [];
    const clash = siblings.find((other) => Math.abs(other.t - op.t) * wallLen < other.widthM / 2 + op.widthM / 2 + 0.05);
    if (clash) {
      warnings.push({
        code: 'OPENING_OVERLAP',
        severity: 'warning',
        path: `openings[${idx}]`,
        message: `Bukaan "${op.kind}" bertumpuk dengan bukaan "${clash.kind}" pada dinding "${wall.id}".`,
      });
    }
    siblings.push(op);
    opsByWall.set(op.wallId, siblings);
  });

  // 8. Skor Kualitas Desain (0 - 100)
  const circArea = scene.rooms
    .filter((r) => r.fungsi === 'koridor' || r.fungsi === 'tangga')
    .reduce((s, r) => s + polygonArea2D(r.polygon), 0) +
    scene.stairs.reduce((s, st) => s + st.widthM * st.lengthM * 0.5, 0);
  const circulationRatio = areas.buildingAreaM2 > 0 ? round2(circArea / areas.buildingAreaM2) : 0;

  const kdbUtilization = kdbLimit > 0 ? kdbRatio / kdbLimit : 1;
  const kdbSempadan = hardViolations.some((v) => v.code === 'KDB_EXCEEDED' || v.code === 'SETBACK_VIOLATION')
    ? 35
    : Math.round(Math.max(72, Math.min(98, 96 - Math.max(0, kdbUtilization - 0.92) * 120 - Math.max(0, 0.45 - kdbUtilization) * 35)));

  const sirkulasiPrivasi = hardViolations.some((v) => v.code === 'BEDROOM_PASSTHROUGH' || v.code === 'DISCONNECTED_ROOM')
    ? 30
    : Math.round(Math.max(74, Math.min(98, 95 - Math.max(0, circulationRatio - 0.16) * 90)));

  const ventShare = scene.rooms.length > 0 ? ventilatedRoomsCount / scene.rooms.length : 0;
  const cahayaVentilasi = hardViolations.some((v) => v.code === 'DAYLIGHT_VENTILATION')
    ? 35
    : Math.round(Math.max(70, Math.min(99, 66 + ventShare * 33)));

  const aspectPenalties = scene.rooms.reduce((pen, r) => {
    if (r.fungsi === 'koridor') return pen;
    const bb = polygonBBox2D(r.polygon);
    const ratio = Math.max(bb.w, bb.d) / Math.max(0.5, Math.min(bb.w, bb.d));
    return pen + Math.max(0, ratio - 2.3) * 6;
  }, 0);
  const proporsiRuang = hardViolations.some((v) => v.code === 'MIN_ROOM_AREA' || v.code === 'MIN_ROOM_WIDTH')
    ? 40
    : Math.round(Math.max(70, Math.min(97, 94 - aspectPenalties)));

  const posisiKamarMandi = Math.max(55, 95 - badBathCount * 16);
  const efisiensiRuang = Math.round(Math.max(72, Math.min(98, 96 - circulationRatio * 75)));

  const dims = {
    kdbSempadan,
    sirkulasiPrivasi,
    cahayaVentilasi,
    proporsiRuang,
    posisiKamarMandi,
    efisiensiRuang,
  };

  let lowestDimension: DesignScoreBreakdown['lowestDimension'] = 'cahayaVentilasi';
  let lowestVal = Infinity;
  for (const [k, v] of Object.entries(dims) as [DesignScoreBreakdown['lowestDimension'], number][]) {
    if (v < lowestVal) {
      lowestVal = v;
      lowestDimension = k;
    }
  }

  const total = Math.round(
    kdbSempadan * 0.18 +
    sirkulasiPrivasi * 0.22 +
    cahayaVentilasi * 0.2 +
    proporsiRuang * 0.16 +
    posisiKamarMandi * 0.12 +
    efisiensiRuang * 0.12,
  );

  return {
    valid: hardViolations.length === 0,
    hardViolations,
    warnings,
    scores: {
      total,
      ...dims,
      lowestDimension,
    },
    metrics: {
      buildingAreaM2: areas.buildingAreaM2,
      carportM2: areas.carportM2,
      footprintLv0M2: coveredFootprintLv0,
      landAreaM2,
      kdbRatio,
      kdbLimit,
      circulationRatio,
      roomAreas,
    },
  };
}

export interface PlanRecommendationCard {
  id: string;
  archetype: ConceptArchetype;
  seed: number;
  concept: FloorPlanConceptV1;
  scene: HouseSceneV1;
  validation: DesignValidationResult;
  courtyardBox?: { minX: number; minZ: number; maxX: number; maxZ: number } | null;
}

export interface PlanVersionEntry {
  versionId: string;
  versionNumber: number;
  createdAt: string;
  noteSummary: string;
  brief: WizardBriefV1;
  cards: PlanRecommendationCard[];
}

function rectPoly(x0: number, z0: number, x1: number, z1: number): Pt2D[] {
  const minX = round2(Math.min(x0, x1));
  const maxX = round2(Math.max(x0, x1));
  const minZ = round2(Math.min(z0, z1));
  const maxZ = round2(Math.max(z0, z1));
  return [
    { x: minX, z: minZ },
    { x: maxX, z: minZ },
    { x: maxX, z: maxZ },
    { x: minX, z: maxZ },
  ];
}

function roadDirectionFromCompassAndPos(brief: WizardBriefV1): 0 | 90 | 180 | 270 {
  if (brief.roadPosition === 'hook_kanan') return 0;
  if (brief.roadPosition === 'hook_kiri') return 0;
  return 0;
}

/**
 * Memasang pintu masuk, pintu antar-ruang menuju hub sirkulasi (tanpa transit lewat kamar tidur),
 * pintu akses balkon lantai atas, serta jendela & bouvenlight di seluruh dinding luar/courtyard.
 */
export function populateSmartOpenings(
  levels: ArchLevel[],
  rooms: ArchRoom[],
  walls: ArchWall[],
  facadeStyle: ArchFacade['style'],
  frameColor: string,
  hasBalcony: boolean,
): ArchOpening[] {
  const openings: ArchOpening[] = [];
  let seq = 1;

  for (const lv of levels) {
    const lvRooms = rooms.filter((r) => r.level === lv.index);
    const lvWalls = walls.filter((w) => w.level === lv.index);
    const fpBB = polygonBBox2D(lv.footprint);

    // 1. Pintu masuk utama lantai dasar (pada ruang tamu / keluarga / koridor yang menyentuh depan / teras)
    if (lv.index === 0) {
      const entryTargets = lvRooms.filter(
        (r) => r.fungsi === 'ruang_tamu' || r.fungsi === 'ruang_keluarga' || r.fungsi === 'koridor',
      );
      const teras = lvRooms.find((r) => r.fungsi === 'teras');
      let entryPlaced = false;

      if (teras) {
        for (const w of lvWalls) {
          if (dist2D(w.start, w.end) < 1.0) continue;
          const mid = { x: (w.start.x + w.end.x) / 2, z: (w.start.z + w.end.z) / 2 };
          const touchesTeras = pointDistanceToPolyEdges(mid, teras.polygon) <= 0.2;
          const touchesTarget = entryTargets.find((er) => pointDistanceToPolyEdges(mid, er.polygon) <= 0.2);
          if (touchesTeras && touchesTarget) {
            const len = dist2D(w.start, w.end);
            openings.push({
              id: `op-entry-${seq++}`,
              level: 0,
              wallId: w.id,
              kind: len >= 1.7 ? 'pintu_ganda' : 'pintu',
              t: 0.5,
              widthM: len >= 1.7 ? 1.4 : 0.9,
              heightM: 2.15,
              sillM: 0,
              swing: 'left',
              frameColor,
              toExterior: true,
              isEntry: true,
              roomIds: [teras.id, touchesTarget.id],
            });
            entryPlaced = true;
            break;
          }
        }
      }

      if (!entryPlaced) {
        const frontExtWalls = lvWalls
          .filter((w) => !w.interior && dist2D(w.start, w.end) >= 1.1)
          .sort((a, b) => (a.start.z + a.end.z) / 2 - (b.start.z + b.end.z) / 2);
        for (const w of frontExtWalls) {
          const mid = { x: (w.start.x + w.end.x) / 2, z: (w.start.z + w.end.z) / 2 };
          const target = entryTargets.find((er) => pointDistanceToPolyEdges(mid, er.polygon) <= 0.22);
          if (target) {
            openings.push({
              id: `op-entry-${seq++}`,
              level: 0,
              wallId: w.id,
              kind: 'pintu',
              t: 0.5,
              widthM: 0.9,
              heightM: 2.15,
              sillM: 0,
              swing: 'left',
              frameColor,
              toExterior: true,
              isEntry: true,
              roomIds: [target.id],
            });
            break;
          }
        }
      }
    }

    // 2. Pintu interior: hubungkan setiap ruang ke ruang sirkulasi/keluarga/tamu/makan (HINDARI pintu antar kamar tidur!)
    const isHub = (fn: RoomFunction) =>
      fn === 'ruang_keluarga' || fn === 'koridor' || fn === 'tangga' || fn === 'ruang_makan' || fn === 'ruang_tamu';
    const isBed = (fn: RoomFunction) => fn === 'kamar_utama' || fn === 'kamar_tidur';

    const connectedRooms = new Set<string>();
    for (const w of lvWalls) {
      if (!w.interior) continue;
      const len = dist2D(w.start, w.end);
      if (len < 0.85) continue;
      const mid = { x: (w.start.x + w.end.x) / 2, z: (w.start.z + w.end.z) / 2 };
      const pair = lvRooms.filter((r) => pointDistanceToPolyEdges(mid, r.polygon) <= 0.2);
      if (pair.length < 2) continue;
      const [rA, rB] = pair;

      // Jangan pernah menembus dari satu kamar tidur ke kamar tidur lain
      if (isBed(rA.fungsi) && isBed(rB.fungsi)) continue;
      // Jangan hubungkan ruang servis/dapur lewat kamar tidur
      if ((isBed(rA.fungsi) && !isHub(rB.fungsi)) || (isBed(rB.fungsi) && !isHub(rA.fungsi))) continue;
      // Hindari pintu KM langsung ke Ruang Tamu / Makan jika masih ada dinding lain ke Keluarga/Koridor
      if (
        (rA.fungsi === 'kamar_mandi' && (rB.fungsi === 'ruang_tamu' || rB.fungsi === 'ruang_makan')) ||
        (rB.fungsi === 'kamar_mandi' && (rA.fungsi === 'ruang_tamu' || rA.fungsi === 'ruang_makan'))
      ) {
        const bath = rA.fungsi === 'kamar_mandi' ? rA : rB;
        const hasBetterWall = lvWalls.some((ow) => {
          if (!ow.interior || ow.id === w.id || dist2D(ow.start, ow.end) < 0.8) return false;
          const om = { x: (ow.start.x + ow.end.x) / 2, z: (ow.start.z + ow.end.z) / 2 };
          if (pointDistanceToPolyEdges(om, bath.polygon) > 0.2) return false;
          return lvRooms.some(
            (or) =>
              or.id !== bath.id &&
              (or.fungsi === 'ruang_keluarga' || or.fungsi === 'koridor' || or.fungsi === 'dapur' || or.fungsi === 'cuci') &&
              pointDistanceToPolyEdges(om, or.polygon) <= 0.2,
          );
        });
        if (hasBetterWall) continue;
      }

      const isBath = rA.fungsi === 'kamar_mandi' || rB.fungsi === 'kamar_mandi';
      const doorW = isBath ? 0.75 : 0.85;
      if (len < doorW + 0.14) continue;
      // Satu pintu per pasangan ruang
      const nonHubId = !isHub(rA.fungsi) ? rA.id : !isHub(rB.fungsi) ? rB.id : `${rA.id}:${rB.id}`;
      if (!isHub(rA.fungsi) || !isHub(rB.fungsi)) {
        if (connectedRooms.has(nonHubId)) continue;
        connectedRooms.add(nonHubId);
      }

      openings.push({
        id: `op-int-${lv.index}-${seq++}`,
        level: lv.index,
        wallId: w.id,
        kind: 'pintu',
        t: 0.5,
        widthM: doorW,
        heightM: 2.1,
        sillM: 0,
        swing: 'left',
        frameColor,
        roomIds: [rA.id, rB.id],
      });
    }

    // Fallback: bila ada ruang dalam yang belum punya pintu sama sekali (mis. KM hanya bersinggungan dgn ruang makan), pasang pintu ke non-kamar-tidur
    for (const r of lvRooms) {
      if (r.fungsi === 'teras' || r.fungsi === 'carport') continue;
      const hasDoor = openings.some(
        (o) =>
          o.level === lv.index &&
          (o.kind === 'pintu' || o.kind === 'pintu_ganda' || o.kind === 'pintu_geser') &&
          o.roomIds?.includes(r.id),
      );
      if (hasDoor || isHub(r.fungsi)) continue;
      for (const w of lvWalls) {
        if (!w.interior || dist2D(w.start, w.end) < 0.82) continue;
        const mid = { x: (w.start.x + w.end.x) / 2, z: (w.start.z + w.end.z) / 2 };
        if (pointDistanceToPolyEdges(mid, r.polygon) > 0.2) continue;
        const other = lvRooms.find(
          (or) => or.id !== r.id && !isBed(or.fungsi) && pointDistanceToPolyEdges(mid, or.polygon) <= 0.2,
        );
        if (!other) continue;
        openings.push({
          id: `op-fb-${lv.index}-${seq++}`,
          level: lv.index,
          wallId: w.id,
          kind: 'pintu',
          t: 0.5,
          widthM: 0.75,
          heightM: 2.05,
          sillM: 0,
          swing: 'left',
          frameColor,
          roomIds: [r.id, other.id],
        });
        break;
      }
    }

    // 3. Pintu akses balkon lantai 2 (jika balkon aktif)
    let balconyWallId: string | null = null;
    if (lv.index === 1 && hasBalcony) {
      const frontWalls = lvWalls
        .filter((w) => !w.interior && Math.abs(w.start.z - fpBB.minZ) < 0.25 && Math.abs(w.end.z - fpBB.minZ) < 0.25 && dist2D(w.start, w.end) >= 1.35)
        .sort((a, b) => dist2D(b.start, b.end) - dist2D(a.start, a.end));
      if (frontWalls[0]) {
        balconyWallId = frontWalls[0].id;
        openings.push({
          id: `op-balcony-${seq++}`,
          level: 1,
          wallId: frontWalls[0].id,
          kind: 'pintu_geser',
          t: 0.5,
          widthM: Math.min(1.5, round2(dist2D(frontWalls[0].start, frontWalls[0].end) * 0.55)),
          heightM: 2.15,
          sillM: 0,
          swing: 'sliding',
          frameColor,
          toExterior: true,
        });
      }
    }

    // 4. Jendela & bouvenlight pada setiap segmen dinding luar (termasuk dinding menghadap inner courtyard!)
    for (const w of lvWalls) {
      if (w.interior || w.id === balconyWallId) continue;
      if (openings.some((o) => o.wallId === w.id)) continue;
      const len = dist2D(w.start, w.end);
      if (len < 0.75) continue;
      const mid = { x: (w.start.x + w.end.x) / 2, z: (w.start.z + w.end.z) / 2 };
      const hostRoom = lvRooms.find((r) => pointDistanceToPolyEdges(mid, r.polygon) <= 0.22);
      if (!hostRoom || hostRoom.fungsi === 'carport' || hostRoom.fungsi === 'teras') continue;

      if (hostRoom.fungsi === 'kamar_mandi' || hostRoom.fungsi === 'gudang') {
        openings.push({
          id: `op-bv-${lv.index}-${seq++}`,
          level: lv.index,
          wallId: w.id,
          kind: 'bouvenlight',
          t: 0.5,
          widthM: Math.min(0.6, round2(len * 0.45)),
          heightM: 0.45,
          sillM: 1.85,
          swing: 'fixed',
          frameColor,
          toExterior: true,
          roomIds: [hostRoom.id],
        });
      } else if (len >= 1.1) {
        const longWin = facadeStyle === 'tropis' || facadeStyle === 'minimalis';
        const winW = Math.min(longWin ? 1.6 : 1.3, round2(len * 0.48));
        openings.push({
          id: `op-win-${lv.index}-${seq++}`,
          level: lv.index,
          wallId: w.id,
          kind: longWin && len >= 2.2 ? 'jendela_panjang' : 'jendela',
          t: 0.5,
          widthM: Math.max(0.7, winW),
          heightM: longWin && len >= 2.2 ? 1.55 : 1.25,
          sillM: longWin && len >= 2.2 ? 0.65 : 0.85,
          swing: 'fixed',
          frameColor,
          toExterior: true,
          roomIds: [hostRoom.id],
        });
      }
    }
  }

  return openings;
}

/**
 * Menyusun tata letak geometri 2D ber-seed deterministik untuk satu konsep,
 * menghormati ruang terkunci (`lockedRooms`), lalu menjalankan validasi keras.
 */
function buildCandidateSceneForConcept(
  brief: WizardBriefV1,
  concept: FloorPlanConceptV1,
  seed: number,
  lockedRooms: ArchRoom[] = [],
  focusDimension?: DesignScoreBreakdown['lowestDimension'],
): { scene: HouseSceneV1; courtyardBox: { minX: number; minZ: number; maxX: number; maxZ: number } | null } {
  const rng = mulberry32(seed);
  const regs = brief.regulations;
  const landArea = brief.landWidthM * brief.landDepthM;
  const maxW = round2(Math.max(4.0, brief.landWidthM - regs.gsbSideM * 2));
  const maxD = round2(Math.max(5.0, brief.landDepthM - regs.gsbFrontM - regs.gsbBackM));
  const maxKdbArea = landArea * regs.kdbLimit;

  // Sesuaikan dimensi amplop bangunan berdasarkan konsep + variasi seed + fokus perbaikan skor
  const jitterW = (rng() - 0.5) * 0.4;
  const jitterD = (rng() - 0.5) * 0.6;
  const kdbSafety = focusDimension === 'kdbSempadan' ? 0.86 : 0.92;

  let buildW = snapM(Math.min(maxW, Math.max(4.4, maxW * (concept.archetype === 'linear_hemat' ? 0.92 : 0.98) + jitterW)), 0.1);
  let buildD = snapM(
    Math.min(
      maxD,
      Math.max(
        5.4,
        Math.min(maxD, (maxKdbArea * kdbSafety) / Math.max(3.6, buildW * (concept.hasInnerCourtyard ? 0.84 : 0.94))) + jitterD,
      ),
    ),
    0.1,
  );
  buildW = Math.min(maxW, buildW);
  buildD = Math.min(maxD, buildD);

  // Pastikan KDB tertutup lantai dasar tidak terlampaui
  if (!concept.hasInnerCourtyard && buildW * buildD > maxKdbArea * 0.96) {
    buildD = snapM(Math.max(5.0, Math.min(maxD, (maxKdbArea * 0.94) / buildW)), 0.1);
  }

  const lockedByLevel = new Map<number, ArchRoom[]>();
  for (const lr of lockedRooms) {
    if (!lr.locked) continue;
    const arr = lockedByLevel.get(lr.level) ?? [];
    arr.push({ ...lr, polygon: lr.polygon.map((p) => ({ ...p })) });
    lockedByLevel.set(lr.level, arr);
  }

  const rooms: ArchRoom[] = [];
  const levels: ArchLevel[] = [];
  const stairs: ArchStair[] = [];
  let courtyardBox: { minX: number; minZ: number; maxX: number; maxZ: number } | null = null;

  const pal = resolveFacadePalette(concept.palette);
  const mods = concept.noteModifiers;
  const kitchenBoost = mods.areaMultipliers.dapur ?? 1;

  const addRoomSafe = (candidate: ArchRoom, lvLocked: ArchRoom[]) => {
    // Jika fungsi/id sudah dikunci pada lantai ini, lewati ruang baru agar ruang terkunci tetap utuh
    if (lvLocked.some((lr) => lr.id === candidate.id || (lr.fungsi === candidate.fungsi && lr.name === candidate.name))) {
      return;
    }
    // Potong terhadap ruang terkunci bila beririsan
    let poly = candidate.polygon;
    for (const lr of lvLocked) {
      const ov = computePolygonOverlap2D(poly, lr.polygon);
      if (ov.areaM2 > 0.01) {
        const cbb = polygonBBox2D(poly);
        const lbb = polygonBBox2D(lr.polygon);
        // Geser batas kotak menjauhi ruang terkunci pada sumbu dengan sisa ruang terlebar
        const remLeft = lbb.minX - cbb.minX;
        const remRight = cbb.maxX - lbb.maxX;
        const remFront = lbb.minZ - cbb.minZ;
        const remBack = cbb.maxZ - lbb.maxZ;
        const best = Math.max(remLeft, remRight, remFront, remBack);
        if (best < 1.25) return;
        if (best === remLeft) poly = rectPoly(cbb.minX, cbb.minZ, lbb.minX, cbb.maxZ);
        else if (best === remRight) poly = rectPoly(lbb.maxX, cbb.minZ, cbb.maxX, cbb.maxZ);
        else if (best === remFront) poly = rectPoly(cbb.minX, cbb.minZ, cbb.maxX, lbb.minZ);
        else poly = rectPoly(cbb.minX, lbb.maxZ, cbb.maxX, cbb.maxZ);
      }
    }
    const bb = polygonBBox2D(poly);
    const std = DEFAULT_MIN_ROOM_STD[candidate.fungsi];
    if (polygonArea2D(poly) < std.minAreaM2 || Math.min(bb.w, bb.d) < std.minWidthM) return;
    rooms.push({ ...candidate, polygon: poly });
  };

  for (let lv = 0; lv < brief.floors; lv++) {
    const lvLocked = lockedByLevel.get(lv) ?? [];
    for (const lr of lvLocked) rooms.push(lr);

    const lvSpecs = concept.rooms.filter((r) => r.preferredLevel === lv);
    const bedsOnLv = lvSpecs.filter((r) => r.fungsi === 'kamar_utama' || r.fungsi === 'kamar_tidur');
    const bathsOnLv = lvSpecs.filter((r) => r.fungsi === 'kamar_mandi');
    const hasWorkspaceLv = lvSpecs.some((r) => r.fungsi === 'kerja');

    const makeRoom = (
      id: string,
      name: string,
      fungsi: RoomFunction,
      x0: number,
      z0: number,
      x1: number,
      z1: number,
      zone: 'depan' | 'tengah' | 'belakang',
    ): ArchRoom => ({
      id,
      name,
      fungsi,
      level: lv,
      polygon: rectPoly(x0, z0, x1, z1),
      wet: fungsi === 'kamar_mandi' || fungsi === 'dapur' || fungsi === 'cuci',
      zone,
      floorMaterial: defaultFloorMaterialFor(fungsi, brief.finishing),
      wallColor: pal.wall,
    });

    if (lv === 0) {
      const splitX = snapM(
        buildW *
        (concept.archetype === 'linear_hemat'
          ? 0.48 + (rng() - 0.5) * 0.04
          : concept.archetype === 'inner_courtyard'
            ? 0.54 + (rng() - 0.5) * 0.04
            : 0.45 + (rng() - 0.5) * 0.04),
        0.1,
      );
      const leftW = Math.max(2.3, Math.min(buildW - 2.4, splitX));

      if (concept.archetype === 'linear_hemat') {
        // KONSEP A — LINEAR EFISIEN HEMAT BIAYA: 2 lajur struktural bersih, servis basah mengelompok di belakang kiri
        const zFront = snapM(Math.min(1.6, Math.max(1.2, buildD * 0.16)), 0.1);
        const carportD = brief.hasCarport ? snapM(Math.min(4.4, Math.max(3.8, buildD * 0.44)), 0.1) : zFront;
        const serviceD = snapM(Math.min(buildD * 0.32, Math.max(2.0, 2.0 * Math.min(1.28, kitchenBoost))), 0.1);
        const zService = round2(buildD - serviceD);

        if (brief.hasTerrace) {
          addRoomSafe(makeRoom('r-0-teras', 'Teras Depan', 'teras', 0, 0, leftW, zFront, 'depan'), lvLocked);
        }
        const zLivingStart = brief.hasTerrace ? zFront : 0;
        addRoomSafe(
          makeRoom('r-0-keluarga', 'R. Tamu & Keluarga', 'ruang_keluarga', 0, zLivingStart, leftW, zService, 'tengah'),
          lvLocked,
        );

        // Spine basah belakang kiri: Dapur + Kamar Mandi bersebelahan
        const bathW = snapM(Math.max(1.35, Math.min(1.8, leftW * 0.4)), 0.1);
        if (leftW - bathW >= 1.65) {
          addRoomSafe(makeRoom('r-0-dapur', 'Dapur Hemat', 'dapur', 0, zService, round2(leftW - bathW), buildD, 'belakang'), lvLocked);
          addRoomSafe(makeRoom('r-0-km1', 'Kamar Mandi', 'kamar_mandi', round2(leftW - bathW), zService, leftW, buildD, 'belakang'), lvLocked);
        } else {
          // Lahan sempit (< 5.8 m): susun dapur di depan KM pada lajur kiri
          const zKm = snapM(buildD - 1.65, 0.1);
          const zDp = snapM(zKm - Math.max(1.8, 1.7 * Math.min(1.25, kitchenBoost)), 0.1);
          // Perbarui tinggi ruang keluarga
          const kelIdx = rooms.findIndex((rm) => rm.id === 'r-0-keluarga' && !rm.locked);
          if (kelIdx >= 0 && zDp - zLivingStart >= 2.5) {
            rooms[kelIdx] = makeRoom('r-0-keluarga', 'R. Tamu & Keluarga', 'ruang_keluarga', 0, zLivingStart, leftW, zDp, 'tengah');
            addRoomSafe(makeRoom('r-0-dapur', 'Dapur', 'dapur', 0, zDp, leftW, zKm, 'belakang'), lvLocked);
            addRoomSafe(makeRoom('r-0-km1', 'Kamar Mandi', 'kamar_mandi', 0, zKm, leftW, buildD, 'belakang'), lvLocked);
          } else {
            addRoomSafe(makeRoom('r-0-dapur', 'Dapur', 'dapur', 0, zService, leftW, buildD, 'belakang'), lvLocked);
          }
        }

        // Lajur kanan: Carport di depan, Kamar Tidur / Ruang Makan di belakang
        const zRightStart = brief.hasCarport ? carportD : 0;
        if (brief.hasCarport) {
          addRoomSafe(makeRoom('r-0-carport', 'Carport', 'carport', leftW, 0, buildW, carportD, 'depan'), lvLocked);
        }
        const remRightD = round2(buildD - zRightStart);
        if (bedsOnLv.length >= 2 && remRightD >= 5.2) {
          const zMidBed = snapM(zRightStart + remRightD * 0.52, 0.1);
          addRoomSafe(makeRoom('r-0-bed1', bedsOnLv[0].name, bedsOnLv[0].fungsi, leftW, zRightStart, buildW, zMidBed, 'tengah'), lvLocked);
          addRoomSafe(makeRoom('r-0-bed2', bedsOnLv[1].name, bedsOnLv[1].fungsi, leftW, zMidBed, buildW, buildD, 'belakang'), lvLocked);
        } else if (bedsOnLv.length >= 1 && remRightD >= 2.8) {
          if (remRightD >= 4.9 && !rooms.some((rm) => rm.level === 0 && rm.fungsi === 'kamar_mandi')) {
            const zBathTop = snapM(zRightStart + 1.65, 0.1);
            addRoomSafe(makeRoom('r-0-km1', 'Kamar Mandi', 'kamar_mandi', leftW, zRightStart, buildW, zBathTop, 'tengah'), lvLocked);
            addRoomSafe(makeRoom('r-0-bed1', bedsOnLv[0].name, bedsOnLv[0].fungsi, leftW, zBathTop, buildW, buildD, 'belakang'), lvLocked);
          } else {
            addRoomSafe(makeRoom('r-0-bed1', bedsOnLv[0].name, bedsOnLv[0].fungsi, leftW, zRightStart, buildW, buildD, 'belakang'), lvLocked);
          }
        } else {
          addRoomSafe(makeRoom('r-0-makan', 'Ruang Makan', 'ruang_makan', leftW, zRightStart, buildW, buildD, 'belakang'), lvLocked);
        }
      } else if (concept.archetype === 'inner_courtyard') {
        // KONSEP B — TAMAN DALAM (INNER COURTYARD) TROPIS: Massa huruf C / L membungkus taman terbuka di sisi kanan-tengah
        const courtW = snapM(Math.max(1.4, Math.min(2.5, buildW * 0.27)), 0.1);
        const hubRightX = round2(buildW - courtW);
        const zFront = snapM(Math.min(1.5, Math.max(1.1, buildD * 0.15)), 0.1);
        const rearWingD = snapM(Math.max(2.4, Math.min(3.3, buildD * 0.34)), 0.1);
        const zCourtEnd = round2(buildD - rearWingD);
        const maxCarportEnd = round2(Math.max(zFront + 1.4, zCourtEnd - 1.3));
        const carportD = brief.hasCarport
          ? snapM(Math.min(maxCarportEnd, Math.max(3.4, buildD * 0.38)), 0.1)
          : zFront;
        const zCourtStart = carportD;
        const carStartX = snapM(Math.min(leftW, buildW - 2.6), 0.1);

        courtyardBox = {
          minX: hubRightX,
          maxX: buildW,
          minZ: zCourtStart,
          maxZ: zCourtEnd,
        };

        if (brief.hasTerrace) {
          addRoomSafe(makeRoom('r-0-teras', 'Teras Tropis', 'teras', 0, 0, carStartX, zFront, 'depan'), lvLocked);
        }
        if (brief.hasCarport && zCourtStart >= 3.3) {
          addRoomSafe(makeRoom('r-0-carport', 'Carport', 'carport', carStartX, 0, buildW, zCourtStart, 'depan'), lvLocked);
        }

        const zLiv0 = brief.hasTerrace ? zFront : 0;
        const zLivMid = zCourtStart;
        const livSpan = round2(zCourtEnd - zLiv0);
        if (brief.hasLiving && livSpan >= 5.0 && zLivMid - zLiv0 >= 2.2 && zCourtEnd - zLivMid >= 2.2) {
          addRoomSafe(makeRoom('r-0-tamu', 'Ruang Tamu', 'ruang_tamu', 0, zLiv0, carStartX, zLivMid, 'depan'), lvLocked);
          addRoomSafe(makeRoom('r-0-keluarga', 'R. Keluarga Menghadap Taman', 'ruang_keluarga', 0, zLivMid, hubRightX, zCourtEnd, 'tengah'), lvLocked);
        } else {
          const upperSpanX = zCourtStart > zLiv0 + 0.4 && brief.hasCarport ? carStartX : hubRightX;
          if (upperSpanX < hubRightX && zCourtEnd - zCourtStart >= 2.2 && zCourtStart - zLiv0 >= 2.1) {
            addRoomSafe(makeRoom('r-0-tamu', 'Ruang Tamu', 'ruang_tamu', 0, zLiv0, carStartX, zCourtStart, 'depan'), lvLocked);
            addRoomSafe(makeRoom('r-0-keluarga', 'R. Keluarga Menghadap Taman', 'ruang_keluarga', 0, zCourtStart, hubRightX, zCourtEnd, 'tengah'), lvLocked);
          } else {
            addRoomSafe(makeRoom('r-0-keluarga', 'R. Keluarga Menghadap Taman', 'ruang_keluarga', 0, zLiv0, upperSpanX, zCourtEnd, 'tengah'), lvLocked);
          }
        }

        // Sayap belakang: KM (kiri) + Dapur (tengah) + Kamar Tidur (kanan, menghadap taman dalam & terhubung ke R. Keluarga)
        const activeHubX = rooms.find((rm) => rm.id === 'r-0-keluarga')
          ? polygonBBox2D(rooms.find((rm) => rm.id === 'r-0-keluarga')!.polygon).maxX
          : hubRightX;
        const bathW = snapM(Math.max(1.25, Math.min(1.65, buildW * 0.22)), 0.1);
        const minSharedWithHub = 0.95;
        const maxDprEnd = round2(activeHubX - minSharedWithHub);
        const idealDprW = snapM(Math.max(1.6, Math.min(buildW * 0.32, 1.9 * Math.min(1.25, kitchenBoost))), 0.1);
        const dprEnd = round2(Math.min(maxDprEnd, bathW + idealDprW));

        if (bedsOnLv.length >= 1 && dprEnd - bathW >= 1.55 && buildW - dprEnd >= 2.2) {
          addRoomSafe(makeRoom('r-0-km1', 'Kamar Mandi', 'kamar_mandi', 0, zCourtEnd, bathW, buildD, 'belakang'), lvLocked);
          addRoomSafe(makeRoom('r-0-dapur', 'Dapur Taman', 'dapur', bathW, zCourtEnd, dprEnd, buildD, 'belakang'), lvLocked);
          addRoomSafe(makeRoom('r-0-bed1', bedsOnLv[0].name, bedsOnLv[0].fungsi, dprEnd, zCourtEnd, buildW, buildD, 'belakang'), lvLocked);
        } else {
          addRoomSafe(makeRoom('r-0-km1', 'Kamar Mandi', 'kamar_mandi', 0, zCourtEnd, bathW, buildD, 'belakang'), lvLocked);
          addRoomSafe(makeRoom('r-0-dapur', 'Dapur & Ruang Makan', 'dapur', bathW, zCourtEnd, buildW, buildD, 'belakang'), lvLocked);
        }
      } else {
        // KONSEP C — SPLIT-ZONASI PUBLIK–PRIVAT & POROS KELUARGA LEGA
        if (buildD < 8.3) {
          const wingX = snapM(Math.max(2.6, Math.min(buildW - 2.5, buildW * 0.5)), 0.1);
          const zFront = 1.2;
          const zDpr = round2(buildD - Math.max(1.9, snapM(1.9 * Math.min(1.2, kitchenBoost), 0.1)));
          if (brief.hasTerrace) {
            addRoomSafe(makeRoom('r-0-teras', 'Teras Sambut', 'teras', 0, 0, wingX, zFront, 'depan'), lvLocked);
          }
          addRoomSafe(
            makeRoom('r-0-keluarga', 'Great Room Keluarga', 'ruang_keluarga', 0, brief.hasTerrace ? zFront : 0, wingX, zDpr, 'tengah'),
            lvLocked,
          );
          const kmW = snapM(Math.max(1.25, wingX * 0.44), 0.1);
          if (wingX - kmW >= 1.55) {
            addRoomSafe(makeRoom('r-0-dapur', 'Dapur', 'dapur', 0, zDpr, round2(wingX - kmW), buildD, 'belakang'), lvLocked);
            addRoomSafe(makeRoom('r-0-km1', 'Kamar Mandi', 'kamar_mandi', round2(wingX - kmW), zDpr, wingX, buildD, 'belakang'), lvLocked);
          } else {
            addRoomSafe(makeRoom('r-0-dapur', 'Dapur', 'dapur', 0, zDpr, wingX, buildD, 'belakang'), lvLocked);
          }
          const carD = brief.hasCarport ? 3.6 : 0;
          if (brief.hasCarport && buildW - wingX >= 2.4) {
            addRoomSafe(makeRoom('r-0-carport', 'Carport', 'carport', wingX, 0, buildW, carD, 'depan'), lvLocked);
          }
          const privSpan = round2(buildD - carD);
          if (!rooms.some((r) => r.level === 0 && r.fungsi === 'kamar_mandi') && privSpan >= 4.2) {
            addRoomSafe(makeRoom('r-0-km1', 'Kamar Mandi', 'kamar_mandi', wingX, carD, buildW, round2(carD + 1.5), 'tengah'), lvLocked);
            addRoomSafe(
              makeRoom('r-0-bed1', bedsOnLv[0]?.name || 'Kamar Utama', bedsOnLv[0]?.fungsi || 'kamar_utama', wingX, round2(carD + 1.5), buildW, buildD, 'belakang'),
              lvLocked,
            );
          } else {
            addRoomSafe(
              makeRoom('r-0-bed1', bedsOnLv[0]?.name || 'Kamar Utama', bedsOnLv[0]?.fungsi || 'kamar_utama', wingX, carD, buildW, buildD, 'belakang'),
              lvLocked,
            );
          }
        } else {
          const zFront = snapM(Math.min(1.5, Math.max(1.2, buildD * 0.14)), 0.1);
          const rearD = snapM(Math.max(2.4, Math.min(3.1, buildD * 0.28)), 0.1);
          const zRearSplit = round2(buildD - rearD);
          const maxFrontEnd = round2(zRearSplit - 2.35);
          const carportD = brief.hasCarport ? snapM(Math.min(maxFrontEnd, Math.max(3.6, buildD * 0.36)), 0.1) : zFront;
          const zTamuEnd = snapM(Math.min(maxFrontEnd, Math.max(zFront + 2.2, carportD)), 0.1);
          const carStartX = snapM(Math.min(leftW, buildW - 2.6), 0.1);

          if (brief.hasTerrace) {
            addRoomSafe(makeRoom('r-0-teras', 'Teras Sambut', 'teras', 0, 0, carStartX, zFront, 'depan'), lvLocked);
          }
          addRoomSafe(
            makeRoom('r-0-tamu', 'Ruang Tamu Depan', brief.hasLiving ? 'ruang_tamu' : 'ruang_keluarga', 0, brief.hasTerrace ? zFront : 0, carStartX, zTamuEnd, 'depan'),
            lvLocked,
          );
          if (brief.hasCarport) {
            addRoomSafe(makeRoom('r-0-carport', 'Carport', 'carport', carStartX, 0, buildW, zTamuEnd, 'depan'), lvLocked);
          }

          const famSplitX = brief.hasDining && buildW >= 5.6 ? snapM(buildW * 0.6, 0.1) : buildW;
          addRoomSafe(makeRoom('r-0-keluarga', 'Great Room Keluarga', 'ruang_keluarga', 0, zTamuEnd, famSplitX, zRearSplit, 'tengah'), lvLocked);
          if (famSplitX < buildW - 1.95) {
            addRoomSafe(makeRoom('r-0-makan', 'Ruang Makan', 'ruang_makan', famSplitX, zTamuEnd, buildW, zRearSplit, 'tengah'), lvLocked);
          }

          const bathW = snapM(Math.max(1.35, Math.min(1.75, buildW * 0.22)), 0.1);
          const dprW = snapM(Math.max(1.85, Math.min(buildW * 0.36, 2.2 * Math.min(1.3, kitchenBoost))), 0.1);
          addRoomSafe(makeRoom('r-0-km1', 'Kamar Mandi', 'kamar_mandi', 0, zRearSplit, bathW, buildD, 'belakang'), lvLocked);
          if (bedsOnLv.length >= 1 && buildW - bathW - dprW >= 2.3) {
            addRoomSafe(makeRoom('r-0-dapur', 'Dapur Bersih', 'dapur', bathW, zRearSplit, round2(bathW + dprW), buildD, 'belakang'), lvLocked);
            addRoomSafe(makeRoom('r-0-bed1', bedsOnLv[0].name, bedsOnLv[0].fungsi, round2(bathW + dprW), zRearSplit, buildW, buildD, 'belakang'), lvLocked);
          } else if (hasWorkspaceLv && buildW - bathW - dprW >= 1.9) {
            addRoomSafe(makeRoom('r-0-dapur', 'Dapur Bersih', 'dapur', bathW, zRearSplit, round2(bathW + dprW), buildD, 'belakang'), lvLocked);
            addRoomSafe(makeRoom('r-0-kerja', 'Ruang Kerja', 'kerja', round2(bathW + dprW), zRearSplit, buildW, buildD, 'belakang'), lvLocked);
          } else {
            addRoomSafe(makeRoom('r-0-dapur', 'Dapur & Pantry', 'dapur', bathW, zRearSplit, buildW, buildD, 'belakang'), lvLocked);
          }
        }
      }
    } else {
      // LANTAI ATAS (Lt. 2 / Lt. 3): selalu menyediakan Hall/Lounge tengah agar tangga terhubung tanpa melewati kamar tidur
      const upperMaxD = buildD;
      const splitX = snapM(buildW * 0.5, 0.1);
      const zFrontWing = snapM(Math.max(2.5, Math.min(upperMaxD * 0.38, 3.6)), 0.1);
      const zMidHub = snapM(Math.min(upperMaxD - 2.3, Math.max(zFrontWing + 1.5, upperMaxD * 0.62)), 0.1);
      const hubDepth = round2(zMidHub - zFrontWing);
      const hubFn: RoomFunction = hubDepth >= 2.25 ? 'ruang_keluarga' : 'koridor';

      const bedList = bedsOnLv.length
        ? bedsOnLv
        : [
          {
            key: `ku_fb_${lv}`,
            name: lv === 1 ? 'Kamar Utama' : `Kamar Tidur Lt.${lv + 1}`,
            fungsi: (lv === 1 ? 'kamar_utama' : 'kamar_tidur') as RoomFunction,
          },
        ];

      if (bedList.length >= 3 && buildW >= 5.4) {
        addRoomSafe(makeRoom(`r-${lv}-bed1`, bedList[0].name, bedList[0].fungsi, 0, 0, splitX, zFrontWing, 'depan'), lvLocked);
        addRoomSafe(makeRoom(`r-${lv}-bed2`, bedList[1].name, bedList[1].fungsi, splitX, 0, buildW, zFrontWing, 'depan'), lvLocked);
      } else {
        addRoomSafe(makeRoom(`r-${lv}-bed1`, bedList[0].name, bedList[0].fungsi, 0, 0, buildW, zFrontWing, 'depan'), lvLocked);
      }

      const hubMaxX = concept.hasInnerCourtyard && courtyardBox ? Math.max(2.4, courtyardBox.minX) : buildW;
      addRoomSafe(
        makeRoom(
          `r-${lv}-lounge`,
          hubFn === 'ruang_keluarga' ? `Lounge Keluarga Lt.${lv + 1}` : `Hall Sirkulasi Lt.${lv + 1}`,
          hubFn,
          0,
          zFrontWing,
          hubMaxX,
          zMidHub,
          'tengah',
        ),
        lvLocked,
      );

      // Belakang: Kamar Mandi + Kamar Tidur Anak / Ruang Kerja
      const bathW = snapM(Math.max(1.4, Math.min(1.9, buildW * 0.3)), 0.1);
      if (bathsOnLv.length > 0 || lv === 1) {
        addRoomSafe(makeRoom(`r-${lv}-km`, `Kamar Mandi Lt.${lv + 1}`, 'kamar_mandi', 0, zMidHub, bathW, upperMaxD, 'belakang'), lvLocked);
      }
      const nextBed = bedList.length >= 3 && buildW >= 5.4 ? bedList[2] : bedList[1];
      const xStartRear = bathsOnLv.length > 0 || lv === 1 ? bathW : 0;
      if (nextBed && buildW - xStartRear >= 2.2) {
        addRoomSafe(makeRoom(`r-${lv}-bedrear`, nextBed.name, nextBed.fungsi, xStartRear, zMidHub, buildW, upperMaxD, 'belakang'), lvLocked);
      } else if (hasWorkspaceLv && buildW - xStartRear >= 1.9) {
        addRoomSafe(makeRoom(`r-${lv}-kerja`, 'Ruang Kerja', 'kerja', xStartRear, zMidHub, buildW, upperMaxD, 'belakang'), lvLocked);
      } else if (buildW - xStartRear >= 2.2) {
        addRoomSafe(makeRoom(`r-${lv}-kt_extra`, `Kamar Tidur Lt.${lv + 1}`, 'kamar_tidur', xStartRear, zMidHub, buildW, upperMaxD, 'belakang'), lvLocked);
      }

      // Tangga struktural ditempatkan di poros tengah ruang keluarga/hall pada kedua lantai
      const lounge =
        rooms.find((rm) => rm.id === `r-${lv}-lounge`) ??
        rooms.find((rm) => rm.level === lv && (rm.fungsi === 'ruang_keluarga' || rm.fungsi === 'koridor'));
      const lbb = lounge ? polygonBBox2D(lounge.polygon) : { minX: 0.4, maxX: 2.4, minZ: zFrontWing, maxZ: zMidHub, w: 2, d: 2.4 };
      stairs.push({
        id: `stair-${lv}`,
        fromLevel: lv - 1,
        toLevel: lv,
        shape: 'L',
        xM: round2(Math.min(buildW - 0.7, Math.max(0.7, lbb.minX + Math.min(1.2, lbb.w * 0.45)))),
        zM: round2((lbb.minZ + lbb.maxZ) / 2),
        widthM: 0.95,
        // Panjang tangga L agar pijakan ≥ 25 cm untuk jumlah anak tangga standar (riser ≤ 20 cm)
        lengthM: round2(Math.max(2.4, (Math.max(10, Math.round(3200 / 185)) * 0.27) / 1.35)),
        rotationDeg: 0,
      });
    }

    const lvRooms = rooms.filter((r) => r.level === lv);
    const unionFp = orthogonalUnionPolygon2D(lvRooms.map((r) => r.polygon));
    levels.push({
      index: lv,
      name: `Lantai ${lv + 1}`,
      elevationM: round2(lv * 3.2),
      heightM: 3.2,
      slabThicknessM: 0.14,
      footprint: unionFp ?? rectPoly(0, 0, buildW, buildD),
    });
  }

  // Bangun segmen dinding luar & dalam tanpa duplikasi
  const { walls } = deriveWallsFromRooms(levels, rooms, [], [], pal.wall);
  const hasBalcony = brief.floors > 1 && concept.roofType !== 'sandar';
  const openings = populateSmartOpenings(levels, rooms, walls, concept.style, pal.trim, hasBalcony);

  // Kolom teras & carport terbuka
  const columns: ArchColumn[] = [];
  for (const openR of rooms.filter((r) => r.level === 0 && (r.fungsi === 'carport' || r.fungsi === 'teras'))) {
    const ob = polygonBBox2D(openR.polygon);
    columns.push({
      id: `col-${openR.id}-fl`,
      level: 0,
      xM: round2(ob.minX + 0.12),
      zM: round2(ob.minZ + 0.12),
      widthM: 0.2,
      depthM: 0.2,
      heightM: 3.0,
      style: openR.fungsi === 'teras' ? 'dekoratif' : 'struktural',
    });
    columns.push({
      id: `col-${openR.id}-fr`,
      level: 0,
      xM: round2(ob.maxX - 0.12),
      zM: round2(ob.minZ + 0.12),
      widthM: 0.2,
      depthM: 0.2,
      heightM: 3.0,
      style: openR.fungsi === 'teras' ? 'dekoratif' : 'struktural',
    });
  }

  const now = new Date().toISOString();
  const roofPitch =
    concept.roofType === 'datar'
      ? 2
      : concept.roofType === 'sandar'
        ? 14
        : concept.style === 'skandinavia'
          ? 36
          : 28;
  const roofMat =
    concept.roofType === 'datar'
      ? 'dak_beton'
      : concept.roofType === 'sandar'
        ? 'metal_pasir'
        : brief.finishing === 'premium'
          ? 'genteng_keramik'
          : 'genteng_beton';

  const baseScene = ensureHouseSceneV1({
    schemaVersion: HOUSE_SCENE_SCHEMA_VERSION,
    app: 'froyek-3d',
    kind: 'house_scene',
    version: HOUSE_SCENE_VERSION,
    meta: {
      projectId: brief.projectId || `proj-${concept.archetype}-${seed}`,
      projectName: `${brief.projectName} — ${concept.conceptName}`,
      location: brief.location,
      createdAt: now,
      updatedAt: now,
      revision: 1,
      modelVersion: 1,
      ...(brief.budgetTargetRp ? { budgetTargetRp: brief.budgetTargetRp } : {}),
    },
    site: {
      landWidthM: brief.landWidthM,
      landDepthM: brief.landDepthM,
      landAreaM2: round2(landArea),
      roadDirection: roadDirectionFromCompassAndPos(brief),
      setbackFrontM: regs.gsbFrontM,
      kdbLimit: regs.kdbLimit,
    },
    levels,
    rooms,
    archWalls: walls,
    openings,
    stairs,
    columns,
    roof: {
      type: concept.roofType,
      pitchDeg: roofPitch,
      overhangM: concept.roofType === 'datar' ? 0.25 : 0.6,
      material: roofMat,
      color: pal.roof,
    },
    facade: {
      style: concept.style,
      cantilever: brief.floors > 1 && concept.archetype === 'split_zonasi' ? 0.4 : 0,
      splitLevel: concept.hasVoidOrSplitZone,
      roofType: concept.roofType,
      roofPitch,
      overhang: concept.roofType === 'datar' ? 0.25 : 0.6,
      canopy: true,
      windows: concept.style === 'tropis' || concept.style === 'minimalis' ? 'panjang' : 'standar',
      louvre: concept.style === 'tropis',
      columns: 2,
      secondarySkin: concept.style === 'tropis' || concept.style === 'industrial',
      balcony: hasBalcony,
      carport: brief.hasCarport ? 'terbuka' : 'tidak',
      fence: brief.houseModel === 'keluarga' || brief.houseModel === 'vila',
      accentWall: true,
      planter: true,
      frontStairs: true,
      palette: concept.palette,
    },
    materials: {
      paletteId: concept.palette,
      exteriorWall: concept.style === 'industrial' ? 'beton_ekspos' : 'plester_cat',
      exteriorWallColor: pal.wall,
      interiorWallColor: '#FAF8F5',
      defaultFloor: brief.finishing === 'standar' ? 'keramik' : 'granit',
      wetFloor: 'keramik',
      roofMaterial: roofMat,
      roofColor: pal.roof,
      frameColor: pal.trim,
      accentColor: pal.accent,
      overrides: {
        ...(concept.roofType === 'sandar' ? { roofVariant: 'sandar' } : {}),
        planConcept: {
          schemaVersion: concept.schemaVersion,
          archetype: concept.archetype,
          conceptName: concept.conceptName,
          seed,
          compassDirection: brief.compassDirection,
          roadPosition: brief.roadPosition,
          lotShape: brief.lotShape,
          courtyardBox,
        },
      },
    },
    furniture: [],
    spec: {
      finishing: brief.finishing,
      foundation: brief.floors >= 2 ? 'footplat' : 'batu_kali',
      soil: 'sedang',
      ceilingHeightM: 3.2,
      carport: brief.hasCarport,
    },
  });

  const furnished = autoFurnishScene(ensureBalconyAccessDoor(baseScene));
  // Tambahkan pohon peneduh di halaman depan atau inner courtyard
  const extraSiteFurn = [...furnished.furniture];
  if (courtyardBox) {
    extraSiteFurn.push({
      id: `furn-courtyard-tree-${seed}`,
      level: 0,
      roomId: null,
      kind: 'pohon_tropis',
      label: 'Pohon Taman Dalam',
      xM: round2((courtyardBox.minX + courtyardBox.maxX) / 2),
      yM: 0,
      zM: round2((courtyardBox.minZ + courtyardBox.maxZ) / 2),
      wM: 1.3,
      hM: 2.8,
      dM: 1.3,
      rotationDeg: 0,
      color: '#3F7D4C',
    });
  } else if (regs.gsbFrontM >= 2.0) {
    extraSiteFurn.push({
      id: `furn-front-tree-${seed}`,
      level: 0,
      roomId: null,
      kind: 'pohon_tropis',
      label: 'Pohon Peneduh Halaman',
      xM: round2(Math.min(buildW - 0.8, 0.9)),
      yM: 0,
      zM: round2(-Math.min(1.4, regs.gsbFrontM * 0.55)),
      wM: 1.5,
      hM: 3.1,
      dM: 1.5,
      rotationDeg: 0,
      color: '#3F7D4C',
    });
  }

  return {
    scene: ensureHouseSceneV1({ ...furnished, furniture: extraSiteFurn }),
    courtyardBox,
  };
}

export interface SolveConceptOptions {
  baseSeed?: number;
  lockedRoomsByArchetype?: Partial<Record<ConceptArchetype, ArchRoom[]>>;
  previousCards?: PlanRecommendationCard[];
  targetArchetype?: ConceptArchetype;
  extraNotes?: string;
}

/**
 * Menghasilkan 3 rekomendasi denah 2D berbeda konsep yang SEMUANYA lulus validasi keras.
 * Denah yang gagal validasi ditolak dan di-resample dengan seed berikutnya.
 */
export function generateThreePlanRecommendations(
  rawBrief: WizardBriefV1Input,
  opts: SolveConceptOptions = {},
): {
  brief: WizardBriefV1;
  cards: PlanRecommendationCard[];
} {
  const mergedNotes = [rawBrief.notes, opts.extraNotes].filter((s) => s && s.trim()).join('. ');
  const { brief, concepts } = buildThreeDistinctConcepts({
    ...rawBrief,
    notes: mergedNotes,
  });
  const baseSeed = opts.baseSeed ?? 20261214;
  const cards: PlanRecommendationCard[] = [];

  concepts.forEach((concept, idx) => {
    if (opts.targetArchetype && opts.targetArchetype !== concept.archetype && opts.previousCards) {
      const kept = opts.previousCards.find((c) => c.archetype === concept.archetype);
      if (kept) {
        cards.push(kept);
        return;
      }
    }

    const lockedRooms = (opts.lockedRoomsByArchetype?.[concept.archetype] ?? []).filter((r) => r.locked);
    const prevCard = opts.previousCards?.find((c) => c.archetype === concept.archetype);
    const focusDim = prevCard?.validation.scores.lowestDimension;

    let bestValid: PlanRecommendationCard | null = null;
    const ruleOverrides: ValidationRuleOverrides = {
      kdbLimit: brief.regulations.kdbLimit,
      gsbFrontM: brief.regulations.gsbFrontM,
      gsbSideM: brief.regulations.gsbSideM,
      gsbBackM: brief.regulations.gsbBackM,
    };

    for (let attempt = 0; attempt < 18; attempt++) {
      const candidateSeed = baseSeed + idx * 1009 + attempt * 97;
      const built = buildCandidateSceneForConcept(brief, concept, candidateSeed, lockedRooms, focusDim);
      const validation = validateArchitecturalDesign(built.scene, ruleOverrides);
      if (!validation.valid) continue;

      const focusBonus =
        prevCard && focusDim
          ? (validation.scores[focusDim] - prevCard.validation.scores[focusDim]) * 0.5
          : 0;
      const effectiveScore = validation.scores.total + focusBonus;
      const bestEffective =
        bestValid && prevCard && focusDim
          ? bestValid.validation.scores.total + (bestValid.validation.scores[focusDim] - prevCard.validation.scores[focusDim]) * 0.5
          : (bestValid?.validation.scores.total ?? -Infinity);

      if (!bestValid || effectiveScore > bestEffective) {
        bestValid = {
          id: `plan-${concept.archetype}-${candidateSeed}`,
          archetype: concept.archetype,
          seed: candidateSeed,
          concept,
          scene: built.scene,
          validation,
          courtyardBox: built.courtyardBox,
        };
      }
      if (attempt >= 4 && bestValid) break;
    }

    if (bestValid) {
      cards.push(bestValid);
    }
  });

  return {
    brief,
    cards,
  };
}

export { parseArchitectNotes, wizardBriefV1Schema, type WizardBriefV1, type WizardBriefV1Input, type WizardRegulations };
