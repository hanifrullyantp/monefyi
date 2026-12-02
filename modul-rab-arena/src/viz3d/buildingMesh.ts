import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { BuildingModel, FacadeSpec, FurnitureItem, Opening, OpeningType, Room, SpecState } from "../data/types";
import { generateLayout } from "../geometry/layout";
import {
  boundingBox,
  centroid,
  ensureCCW,
  pointInPolygon,
  polygonArea,
  polygonEdges,
  sharedEdgeLength,
  type Polygon,
  type Pt,
} from "../geometry/polygon";
import {
  createHouseMaterials,
  resolveHousePalette,
  type HouseMaterials,
  type SceneQuality,
} from "./scene/materials";

export type PartKind =
  | "wall"
  | "roof"
  | "door"
  | "window"
  | "floor"
  | "stair"
  | "carport"
  | "column"
  | "canopy"
  | "gutter"
  | "fence"
  | "car"
  | "tree"
  | "furniture"
  | "ground";

export interface OpeningSpec {
  /** posisi tengah sepanjang tepi (0..1) */
  t: number;
  width: number;
  bottom: number;
  top: number;
  kind: OpeningType | "kaca_mati";
}

export interface WallSegment {
  a: Pt;
  b: Pt;
  openings: OpeningSpec[];
  interior: boolean;
  height: number;
  base: number;
}

export interface BuiltScene {
  group: THREE.Group;
  studioGroup: THREE.Group;
  warnings: string[];
  dispose(): void;
}

const WALL_T = 0.16;
const INNER_T = 0.1;
const SLAB_T = 0.22;

function tagObject(obj: THREE.Object3D, kind: PartKind, part?: Record<string, unknown>) {
  obj.userData = {
    ...obj.userData,
    kind,
    ...(part ? { selectable: true, part } : {}),
  };
  return obj;
}

function normalizeGeoForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.getAttribute("normal")) g.computeVertexNormals();
  if (!g.getAttribute("uv")) {
    const pos = g.getAttribute("position");
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uvs[i * 2] = (pos.getX(i) + pos.getZ(i)) * 0.5;
      uvs[i * 2 + 1] = pos.getY(i) * 0.5;
    }
    g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  }
  return g;
}

function safeMerge(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (geos.length === 0) return null;
  if (geos.length === 1) return geos[0];
  const normalized = geos.map(normalizeGeoForMerge);
  const merged = mergeGeometries(normalized, false);
  for (let i = 0; i < geos.length; i++) {
    if (normalized[i] !== geos[i]) normalized[i].dispose();
    geos[i].dispose();
  }
  return merged;
}

function overlapOnEdge(a1: Pt, a2: Pt, b1: Pt, b2: Pt, tol = 0.08): { a: Pt; b: Pt; length: number } | null {
  const dx = a2.x - a1.x;
  const dy = a2.y - a1.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return null;
  const ux = dx / len;
  const uy = dy / len;
  const off = (p: Pt) => Math.abs((p.x - a1.x) * uy - (p.y - a1.y) * ux);
  if (off(b1) > tol || off(b2) > tol) return null;
  const proj = (p: Pt) => (p.x - a1.x) * ux + (p.y - a1.y) * uy;
  const lo = Math.max(0, Math.min(proj(b1), proj(b2)));
  const hi = Math.min(len, Math.max(proj(b1), proj(b2)));
  if (hi - lo < 0.05) return null;
  return { a: { x: a1.x + ux * lo, y: a1.y + uy * lo }, b: { x: a1.x + ux * hi, y: a1.y + uy * hi }, length: hi - lo };
}

function resolveOpeningKind(op: Opening): OpeningType | "kaca_mati" {
  if (op.type === "pintu" || op.type === "pintu_geser" || op.type === "jendela" || op.type === "bouvenlight") {
    return op.type;
  }
  if (op.kind === "kaca_mati") return "kaca_mati";
  if (op.kind === "jendela" || op.kind === "window") return "jendela";
  return "pintu";
}

function mapExplicitOpeningsToWall(
  a: Pt,
  b: Pt,
  height: number,
  levelOpenings: readonly Opening[],
  facade?: FacadeSpec,
): OpeningSpec[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.2) return [];
  const ux = dx / len;
  const uy = dy / len;
  const winStyle = facade?.windows ?? "standar";

  const matched: OpeningSpec[] = [];
  for (const op of levelOpenings) {
    const seg = op.wallSegment ?? (op.a && op.b ? { x1: op.a.x, y1: op.a.y, x2: op.b.x, y2: op.b.y } : null);
    if (!seg) continue;
    const p1 = { x: seg.x1, y: seg.y1 };
    const p2 = { x: seg.x2, y: seg.y2 };
    const off1 = Math.abs((p1.x - a.x) * uy - (p1.y - a.y) * ux);
    const off2 = Math.abs((p2.x - a.x) * uy - (p2.y - a.y) * ux);
    if (off1 > 0.14 || off2 > 0.14) continue;

    const proj1 = (p1.x - a.x) * ux + (p1.y - a.y) * uy;
    const proj2 = (p2.x - a.x) * ux + (p2.y - a.y) * uy;
    const mid = (proj1 + proj2) / 2;
    if (mid < -0.08 || mid > len + 0.08) continue;

    const kind = resolveOpeningKind(op);
    const rawW = Number.isFinite(op.width) && op.width > 0.15 ? op.width : Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const width = Math.min(len - 0.1, Math.max(0.35, rawW));
    const clampedMid = Math.max(width / 2 + 0.04, Math.min(len - width / 2 - 0.04, mid));
    const t = clampedMid / len;

    let bottom = 0;
    let top = Math.min(height - 0.15, op.height ?? 2.1);
    if (kind === "jendela") {
      if (winStyle === "panjang") {
        bottom = 0.35;
        top = Math.min(height - 0.18, 2.25);
      } else if (winStyle === "kaca_mati") {
        bottom = 0.25;
        top = Math.min(height - 0.18, 2.35);
      } else {
        bottom = 0.88;
        top = Math.min(height - 0.18, bottom + (op.height ?? 1.25));
      }
    } else if (kind === "bouvenlight") {
      const h = op.height ?? 0.45;
      top = Math.min(height - 0.18, 2.3);
      bottom = Math.max(1.5, top - h);
    }

    matched.push({
      t,
      width,
      bottom,
      top: Math.max(bottom + 0.25, top),
      kind: kind === "jendela" && winStyle === "kaca_mati" ? "kaca_mati" : kind,
    });
  }

  // Sort & filter tumpang tindih pada segmen yang sama
  matched.sort((x, y) => x.t - y.t);
  const nonOverlapping: OpeningSpec[] = [];
  let lastEnd = 0;
  for (const op of matched) {
    const start = op.t * len - op.width / 2;
    const end = op.t * len + op.width / 2;
    if (start < lastEnd + 0.04) continue;
    nonOverlapping.push(op);
    lastEnd = end;
  }
  return nonOverlapping;
}

/**
 * Dinding dari tepi poligon: luar = tepi footprint, dalam = tepi bersama antar ruangan.
 * V-01: Memakai `model.openings` jika tersedia, fallback ke bukaan otomatis bila kosong.
 */
export function deriveWalls(
  model: BuildingModel,
  rooms: Room[],
  level: number,
  base: number,
  facade?: FacadeSpec,
): WallSegment[] {
  const fp = model.levels[level]?.footprint.points ?? [];
  const height = model.levels[level]?.height ?? 3.2;
  const levelRooms = rooms.filter((r) => r.level === level);
  const segments: WallSegment[] = [];

  const hasExplicitOpenings = Array.isArray(model.openings) && model.openings.length > 0;
  const levelOpenings = hasExplicitOpenings
    ? model.openings!.filter((op) => (op.level ?? 0) === level)
    : [];

  // Dinding luar
  const edges = polygonEdges(fp);
  const frontEdgeIndex = edges.reduce((best, e, i) => {
    const mid = (e.a.y + e.b.y) / 2;
    const bestMid = (edges[best].a.y + edges[best].b.y) / 2;
    return mid < bestMid ? i : best;
  }, 0);

  edges.forEach((e, i) => {
    let openings: OpeningSpec[] = [];
    if (hasExplicitOpenings) {
      openings = mapExplicitOpeningsToWall(e.a, e.b, height, levelOpenings, facade);
    } else {
      if (i === frontEdgeIndex) {
        openings.push({ t: 0.28, width: Math.min(1.0, e.length * 0.22), bottom: 0, top: 2.15, kind: "pintu" });
        if (e.length > 3.4) {
          openings.push({ t: 0.7, width: Math.min(1.8, e.length * 0.3), bottom: 0.9, top: 2.15, kind: "jendela" });
        }
      } else if (e.length >= 1.6) {
        const count = e.length > 5 ? 2 : 1;
        for (let k = 0; k < count; k++) {
          openings.push({
            t: (k + 1) / (count + 1),
            width: Math.min(1.3, (e.length / (count + 1)) * 0.6),
            bottom: 0.92,
            top: 2.12,
            kind: "jendela",
          });
        }
      }
    }
    segments.push({ a: e.a, b: e.b, openings, interior: false, height, base });
  });

  // Dinding dalam: tepi bersama (dihitung sekali per pasangan)
  const seen = new Set<string>();
  for (let i = 0; i < levelRooms.length; i++) {
    for (let j = i + 1; j < levelRooms.length; j++) {
      const A = levelRooms[i];
      const B = levelRooms[j];
      if (sharedEdgeLength(A.polygon, B.polygon) < 0.4) continue;
      for (const ea of polygonEdges(A.polygon)) {
        for (const eb of polygonEdges(B.polygon)) {
          const ov = overlapOnEdge(ea.a, ea.b, eb.a, eb.b);
          if (!ov || ov.length < 0.5) continue;
          const key = `${ov.a.x.toFixed(2)},${ov.a.y.toFixed(2)}-${ov.b.x.toFixed(2)},${ov.b.y.toFixed(2)}`;
          const rev = `${ov.b.x.toFixed(2)},${ov.b.y.toFixed(2)}-${ov.a.x.toFixed(2)},${ov.a.y.toFixed(2)}`;
          if (seen.has(key) || seen.has(rev)) continue;
          seen.add(key);

          const openings = hasExplicitOpenings
            ? mapExplicitOpeningsToWall(ov.a, ov.b, height, levelOpenings, facade)
            : ov.length > 1.2
              ? [{ t: 0.5, width: Math.min(0.9, ov.length * 0.6), bottom: 0, top: 2.1, kind: "pintu" as const }]
              : [];

          segments.push({
            a: ov.a,
            b: ov.b,
            interior: true,
            height,
            base,
            openings,
          });
        }
      }
    }
  }
  return segments;
}

export interface MeshPalette {
  wall: string;
  accent: string;
  roof: string;
  trim: string;
  floor: string;
  wet: string;
}

export function paletteFromSpec(facade: FacadeSpec | undefined, spec: SpecState | undefined): MeshPalette {
  return resolveHousePalette(facade, spec);
}

export interface BuildOptions {
  exploded?: boolean;
  shadows?: boolean;
  wireframe?: boolean;
  cutaway?: boolean;
  quality?: SceneQuality;
  materials?: HouseMaterials;
  includeScenery?: boolean;
}

/** Bangun seluruh rumah + studio lingkungan dari model + facade + spec secara prosedural. */
export function buildHouse(
  model: BuildingModel,
  facade: FacadeSpec | undefined,
  spec: SpecState | undefined,
  opts: BuildOptions = {},
): BuiltScene {
  const warnings: string[] = [];
  const group = new THREE.Group();
  const studioGroup = new THREE.Group();
  const disposables: (THREE.BufferGeometry | THREE.Material)[] = [];
  const quality: SceneQuality = opts.quality ?? (opts.shadows ? "sedang" : "rendah");
  const shadows = opts.shadows ?? quality !== "rendah";
  const cutaway = Boolean(opts.cutaway);
  const includeScenery = opts.includeScenery ?? true;

  const ownMaterials = !opts.materials;
  const mats =
    opts.materials ??
    createHouseMaterials({
      facade,
      spec,
      quality,
      roofType: facade?.roofType ?? model.roof.type,
      wireframe: opts.wireframe,
      cutaway,
    });

  const rooms = generateLayout(model);
  const fp0 = model.levels[0]?.footprint.points ?? [
    { x: 0, y: 0 },
    { x: 7, y: 0 },
    { x: 7, y: 6.5 },
    { x: 0, y: 6.5 },
  ];
  const box0 = boundingBox(fp0);
  const centerOffset = { x: -(box0.x + box0.w / 2), z: -(box0.y + box0.h / 2) };

  const addMesh = (
    target: THREE.Group,
    geo: THREE.BufferGeometry,
    material: THREE.Material,
    kind: PartKind,
    part?: Record<string, unknown>,
    cast = shadows,
    receive = shadows,
  ) => {
    disposables.push(geo);
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    tagObject(mesh, kind, part);
    target.add(mesh);
    return mesh;
  };

  const addHouse = (geo: THREE.BufferGeometry, material: THREE.Material, kind: PartKind, part?: Record<string, unknown>) =>
    addMesh(group, geo, material, kind, part);

  const explodedGap = opts.exploded && model.floors > 1 ? 2.6 : 0;
  const carportRoom = rooms.find((r) => r.level === 0 && r.fungsi === "carport");
  const terasRoom = rooms.find((r) => r.level === 0 && r.fungsi === "teras");
  const entryOpening = model.openings?.find((o) => (o.level ?? 0) === 0 && o.isEntry);

  // Tentukan posisi X pintu masuk depan untuk menyelaraskan kanopi/tangga depan/jalan setapak
  const entryCenterX = entryOpening?.wallSegment
    ? (entryOpening.wallSegment.x1 + entryOpening.wallSegment.x2) / 2
    : terasRoom
      ? centroid(terasRoom.polygon).x
      : box0.x + box0.w * 0.45;

  // 1. Level-level bangunan (slab + void tangga + ruangan + dinding + bukaan + tangga)
  const levelTops: number[] = [];
  model.levels.forEach((level, li) => {
    const base = li * (level.height + SLAB_T) + (li > 0 ? explodedGap : 0);
    const fp = level.footprint.points?.length >= 3 ? level.footprint.points : fp0;
    const fpCCW = ensureCCW(fp);
    const levelBox = boundingBox(fpCCW);
    const isTopLevel = li === model.levels.length - 1;
    const effectiveWallH = cutaway && (isTopLevel || opts.exploded) ? Math.min(level.height, 1.24) : level.height;

    // Cari ruang tangga untuk void slab L2+ (V-02)
    const stairForVoid =
      li > 0
        ? rooms.find((r) => r.level === li && r.fungsi === "tangga") ??
          rooms.find((r) => r.level === 0 && r.fungsi === "tangga")
        : undefined;

    const slabShape = shapeFrom(fpCCW, centerOffset);
    let voidHoleBox: { x: number; y: number; w: number; h: number } | null = null;
    if (stairForVoid && stairForVoid.polygon.length >= 3) {
      const sb = boundingBox(stairForVoid.polygon);
      const minX = Math.max(levelBox.x + WALL_T + 0.04, sb.x + 0.06);
      const maxX = Math.min(levelBox.x + levelBox.w - WALL_T - 0.04, sb.x + sb.w - 0.06);
      const minY = Math.max(levelBox.y + WALL_T + 0.04, sb.y + 0.06);
      const maxY = Math.min(levelBox.y + levelBox.h - WALL_T - 0.04, sb.y + sb.h - 0.06);
      if (maxX - minX >= 0.65 && maxY - minY >= 0.85) {
        const holePoly = [
          { x: minX, y: minY },
          { x: minX, y: maxY },
          { x: maxX, y: maxY },
          { x: maxX, y: minY },
        ]; // CW (berlawanan dengan CCW outer)
        const holePath = new THREE.Path();
        holePoly.forEach((p, idx) => {
          const px = p.x + centerOffset.x;
          const py = p.y + centerOffset.z;
          if (idx === 0) holePath.moveTo(px, py);
          else holePath.lineTo(px, py);
        });
        holePath.closePath();
        slabShape.holes.push(holePath);
        voidHoleBox = { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
      }
    }

    const slabGeo = new THREE.ExtrudeGeometry(slabShape, { depth: SLAB_T, bevelEnabled: false });
    slabGeo.rotateX(-Math.PI / 2);
    slabGeo.translate(0, base + SLAB_T, 0);
    addHouse(slabGeo, mats.concrete, "floor", {
      kind: "floor",
      name: `Lantai ${li + 1}`,
      level: li,
      area: Math.round(polygonArea(fp) * 10) / 10,
    });

    // Railing pelindung di sekeliling lubang void tangga lantai atas
    if (voidHoleBox) {
      buildVoidRailing(voidHoleBox, base + SLAB_T, mats.metal, addHouse, centerOffset);
    }

    // Lantai per ruangan
    for (const room of rooms.filter((r) => r.level === li)) {
      if (li > 0 && room.fungsi === "tangga") continue; // Jangan tutup void tangga dengan pelat lantai!
      const isCarport = room.fungsi === "carport";
      const shape = shapeFrom(room.polygon, centerOffset);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, base + SLAB_T + 0.03, 0);
      const c = centroid(room.polygon);
      const rMat = isCarport ? mats.carport : room.wet ? mats.wetFloor : mats.floor;
      addHouse(geo, rMat, isCarport ? "carport" : "floor", {
        kind: "room",
        name: room.name,
        level: li,
        area: Math.round(polygonArea(room.polygon) * 10) / 10,
        wet: room.wet,
        roomId: room.id,
        cx: c.x,
        cy: c.y,
      });
    }

    // Dinding + Bukaan (V-01): gabungkan geometri statis per material per lantai untuk mengurangi draw calls
    const walls = deriveWalls(model, rooms, li, base + SLAB_T, facade);
    const levelWallBuckets: WallGeoBuckets = {
      outerWallGeos: [],
      innerWallGeos: [],
      outerWallArea: 0,
      innerWallArea: 0,
      doorFrameGeos: [],
      windowFrameGeos: [],
      doorGeos: [],
      doorGlassGeos: [],
      glassGeos: [],
      sillGeos: [],
    };
    for (const seg of walls) {
      buildWall(
        { ...seg, height: effectiveWallH },
        seg.interior ? INNER_T : WALL_T,
        cutaway,
        centerOffset,
        levelWallBuckets,
      );
    }
    flushWallBuckets(levelWallBuckets, mats, addHouse);

    // Tangga nyata pada posisi ruang `tangga` (V-02)
    if (li < model.floors - 1) {
      const stairRoom = rooms.find((r) => r.level === li && r.fungsi === "tangga");
      const stairBox = stairRoom
        ? boundingBox(stairRoom.polygon)
        : {
            x: levelBox.x + levelBox.w * 0.55,
            y: levelBox.y + levelBox.h * 0.3,
            w: Math.min(1.6, levelBox.w * 0.25),
            h: Math.min(2.6, levelBox.h * 0.4),
          };
      buildStaircase(stairBox, base + SLAB_T, level.height + SLAB_T, mats, addHouse, centerOffset);
    }

    // Furnitur 3D dari model.furniture (terlihat di cutaway atau lewat jendela kaca)
    const levelFurniture = (model.furniture ?? []).filter((f) => (f.level ?? 0) === li);
    if (levelFurniture.length > 0) {
      buildLevelFurniture(levelFurniture, base + SLAB_T + 0.04, mats, addHouse, centerOffset);
    }

    levelTops.push(base + SLAB_T + effectiveWallH);
  });

  // 2. Atap + Lisplang + Talang (V-04 & V-06)
  const topLevel = model.levels[model.levels.length - 1];
  const topFp = topLevel?.footprint.points?.length >= 3 ? topLevel.footprint.points : fp0;
  const topBase =
    model.levels.reduce((s, l) => s + l.height + SLAB_T, 0) + explodedGap * Math.max(0, model.floors - 1);

  if (!cutaway) {
    buildRoof(model, facade, topFp, topBase, mats, addHouse, centerOffset, warnings);
  }

  // 3. Elemen Tampak + Carport (V-03)
  buildFacadeElements(
    facade,
    model,
    fp0,
    box0,
    topBase,
    carportRoom,
    entryCenterX,
    cutaway,
    mats,
    addHouse,
    centerOffset,
  );

  // 4. Studio Lingkungan: Tanah, Rumput, Jalan Setapak, Mobil, Pohon
  if (includeScenery) {
    buildScenery(
      model,
      facade,
      box0,
      carportRoom,
      entryCenterX,
      mats,
      addMesh.bind(null, studioGroup),
      centerOffset,
      quality,
      shadows,
    );
  }

  group.add(studioGroup);

  return {
    group,
    studioGroup,
    warnings,
    dispose() {
      for (const d of disposables) d.dispose();
      if (ownMaterials) mats.dispose();
    },
  };
}

function shapeFrom(poly: Polygon, offset: { x: number; z: number }): THREE.Shape {
  const shape = new THREE.Shape();
  poly.forEach((p, i) => {
    const x = p.x + offset.x;
    const y = p.y + offset.z;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  shape.closePath();
  return shape;
}

type AddHouseFn = (
  geo: THREE.BufferGeometry,
  material: THREE.Material,
  kind: PartKind,
  part?: Record<string, unknown>,
) => THREE.Mesh;

type AddSceneryFn = (
  geo: THREE.BufferGeometry,
  material: THREE.Material,
  kind: PartKind,
  part?: Record<string, unknown>,
  cast?: boolean,
  receive?: boolean,
) => THREE.Mesh;

function buildVoidRailing(
  box: { x: number; y: number; w: number; h: number },
  yBase: number,
  mat: THREE.Material,
  addHouse: AddHouseFn,
  offset: { x: number; z: number },
) {
  const geos: THREE.BufferGeometry[] = [];
  const railH = 0.88;
  const cx = box.x + box.w / 2 + offset.x;
  const cz = box.y + box.h / 2 + offset.z;

  // Tiga sisi berpagar (sisi depan terbuka untuk akses tangga)
  const topBarN = new THREE.BoxGeometry(box.w, 0.04, 0.04);
  topBarN.translate(cx, yBase + railH, cz + box.h / 2);
  geos.push(topBarN);

  for (const side of [-1, 1]) {
    const sideBar = new THREE.BoxGeometry(0.04, 0.04, box.h);
    sideBar.translate(cx + side * (box.w / 2), yBase + railH, cz);
    geos.push(sideBar);
    for (const pz of [-box.h / 2, 0, box.h / 2]) {
      const post = new THREE.BoxGeometry(0.04, railH, 0.04);
      post.translate(cx + side * (box.w / 2), yBase + railH / 2, cz + pz);
      geos.push(post);
    }
  }
  const merged = safeMerge(geos);
  if (merged) addHouse(merged, mat, "stair", { kind: "floor", name: "Railing void tangga" });
}

function buildStaircase(
  sb: { x: number; y: number; w: number; h: number },
  yBase: number,
  riseTotal: number,
  mats: HouseMaterials,
  addHouse: AddHouseFn,
  offset: { x: number; z: number },
) {
  const pad = 0.08;
  const usableW = Math.max(0.6, sb.w - pad * 2);
  const usableH = Math.max(0.9, sb.h - pad * 2);
  const alongZ = usableH >= usableW;
  const runLen = alongZ ? usableH : usableW;
  const stairW = Math.min(1.15, alongZ ? usableW : usableH);
  const steps = Math.max(9, Math.min(16, Math.round(riseTotal / 0.2)));
  const treadD = runLen / steps;
  const stepH = riseTotal / steps;

  const treadGeos: THREE.BufferGeometry[] = [];
  const stringerGeos: THREE.BufferGeometry[] = [];

  const originX = sb.x + sb.w / 2 + offset.x;
  const originZ = sb.y + sb.h / 2 + offset.z;

  for (let i = 0; i < steps; i++) {
    const progress = (i + 0.5) / steps - 0.5;
    const stepY = yBase + (i + 0.5) * stepH;
    const tread = new THREE.BoxGeometry(
      alongZ ? stairW : treadD * 1.05,
      Math.max(0.06, stepH * 0.42),
      alongZ ? treadD * 1.05 : stairW,
    );
    tread.translate(
      originX + (alongZ ? 0 : progress * runLen),
      stepY,
      originZ + (alongZ ? progress * runLen : 0),
    );
    treadGeos.push(tread);

    // Risers / blok bawah
    const riser = new THREE.BoxGeometry(
      alongZ ? stairW * 0.9 : treadD * 0.92,
      stepH * (i + 0.6),
      alongZ ? treadD * 0.92 : stairW * 0.9,
    );
    riser.translate(
      originX + (alongZ ? 0 : progress * runLen),
      yBase + (stepH * (i + 0.6)) / 2,
      originZ + (alongZ ? progress * runLen : 0),
    );
    stringerGeos.push(riser);
  }

  // Handrail miring di satu sisi
  const diag = Math.hypot(runLen, riseTotal);
  const pitchAngle = Math.atan2(riseTotal, runLen);
  const rail = new THREE.BoxGeometry(alongZ ? 0.04 : diag, 0.05, alongZ ? diag : 0.04);
  if (alongZ) rail.rotateX(-pitchAngle);
  else rail.rotateZ(pitchAngle);
  rail.translate(
    originX + (alongZ ? stairW / 2 - 0.04 : 0),
    yBase + riseTotal / 2 + 0.85,
    originZ + (alongZ ? 0 : stairW / 2 - 0.04),
  );
  stringerGeos.push(rail);

  const mergedTreads = safeMerge(treadGeos);
  if (mergedTreads) addHouse(mergedTreads, mats.doorLeaf, "stair");
  const mergedBase = safeMerge(stringerGeos);
  if (mergedBase) addHouse(mergedBase, mats.concrete, "stair");
}

interface WallGeoBuckets {
  outerWallGeos: THREE.BufferGeometry[];
  innerWallGeos: THREE.BufferGeometry[];
  outerWallArea: number;
  innerWallArea: number;
  doorFrameGeos: THREE.BufferGeometry[];
  windowFrameGeos: THREE.BufferGeometry[];
  doorGeos: THREE.BufferGeometry[];
  doorGlassGeos: THREE.BufferGeometry[];
  glassGeos: THREE.BufferGeometry[];
  sillGeos: THREE.BufferGeometry[];
}

function flushWallBuckets(b: WallGeoBuckets, mats: HouseMaterials, addHouse: AddHouseFn) {
  const mergedOuter = safeMerge(b.outerWallGeos);
  if (mergedOuter) {
    addHouse(mergedOuter, mats.wall, "wall", {
      kind: "wall",
      name: "Dinding luar",
      area: Math.round(b.outerWallArea * 10) / 10,
    });
  }
  const mergedInner = safeMerge(b.innerWallGeos);
  if (mergedInner) {
    addHouse(mergedInner, mats.innerWall, "wall", {
      kind: "wall",
      name: "Dinding dalam",
      area: Math.round(b.innerWallArea * 10) / 10,
    });
  }
  const mergedDoorFrames = safeMerge(b.doorFrameGeos);
  if (mergedDoorFrames) addHouse(mergedDoorFrames, mats.frame, "door");
  const mergedWindowFrames = safeMerge(b.windowFrameGeos);
  if (mergedWindowFrames) addHouse(mergedWindowFrames, mats.frame, "window");
  const mergedDoors = safeMerge(b.doorGeos);
  if (mergedDoors) addHouse(mergedDoors, mats.doorLeaf, "door");
  const mergedDoorGlass = safeMerge(b.doorGlassGeos);
  if (mergedDoorGlass) addHouse(mergedDoorGlass, mats.glass, "door");
  const mergedGlass = safeMerge(b.glassGeos);
  if (mergedGlass) addHouse(mergedGlass, mats.glass, "window");
  const mergedSills = safeMerge(b.sillGeos);
  if (mergedSills) addHouse(mergedSills, mats.sill, "window");
}

/** Dinding dengan lubang bukaan (pier, sill, header) + kusen, daun, kaca reflektif ke bucket per lantai. */
function buildWall(
  seg: WallSegment,
  thickness: number,
  cutaway: boolean,
  offset: { x: number; z: number },
  buckets: WallGeoBuckets,
) {
  const dx = seg.b.x - seg.a.x;
  const dy = seg.b.y - seg.a.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.05) return;
  const angle = Math.atan2(dy, dx);
  const cx = (seg.a.x + seg.b.x) / 2 + offset.x;
  const cz = (seg.a.y + seg.b.y) / 2 + offset.z;

  const place = (geo: THREE.BufferGeometry, along: number, y: number) => {
    geo.translate(along - len / 2, 0, 0);
    geo.rotateY(-angle);
    geo.translate(cx, y, cz);
    return geo;
  };
  const box = (w: number, h: number, t: number) =>
    new THREE.BoxGeometry(Math.max(0.01, w), Math.max(0.01, h), Math.max(0.01, t));

  const wallGeos = seg.interior ? buckets.innerWallGeos : buckets.outerWallGeos;
  const { doorFrameGeos, windowFrameGeos, doorGeos, doorGlassGeos, glassGeos, sillGeos } = buckets;

  const sorted = [...seg.openings].sort((a, b) => a.t - b.t);
  let cursor = 0;
  let totalWallArea = 0;

  for (const op of sorted) {
    const centerAlong = op.t * len;
    const start = Math.max(cursor, centerAlong - op.width / 2);
    const end = Math.min(len, centerAlong + op.width / 2);
    const opW = end - start;
    if (opW < 0.15) continue;

    if (start > cursor + 0.02) {
      const w = start - cursor;
      wallGeos.push(place(box(w, seg.height, thickness), cursor + w / 2, seg.base + seg.height / 2));
      totalWallArea += w * seg.height;
    }

    const effBottom = Math.min(op.bottom, seg.height);
    const effTop = Math.min(op.top, seg.height);

    if (effBottom > 0.02) {
      wallGeos.push(place(box(opW, effBottom, thickness), (start + end) / 2, seg.base + effBottom / 2));
      totalWallArea += opW * effBottom;
    }
    if (effTop < seg.height - 0.02) {
      const h = seg.height - effTop;
      wallGeos.push(place(box(opW, h, thickness), (start + end) / 2, seg.base + effTop + h / 2));
      totalWallArea += opW * h;
    }

    const jambH = effTop - effBottom;
    if (jambH > 0.12) {
      const frameT = thickness + 0.035;
      const midAlong = (start + end) / 2;
      const midY = seg.base + effBottom + jambH / 2;
      const isDoor = op.kind === "pintu" || op.kind === "pintu_geser";
      const targetFrames = isDoor ? doorFrameGeos : windowFrameGeos;

      // Kusen kiri & kanan
      for (const side of [-1, 1]) {
        targetFrames.push(place(box(0.055, jambH, frameT), midAlong + side * (opW / 2 - 0.028), midY));
      }
      // Kusen atas (sembunyikan di mode cutaway jika di atas potongan)
      if (!cutaway || effTop < seg.height - 0.02) {
        targetFrames.push(place(box(opW, 0.055, frameT), midAlong, seg.base + effTop - 0.028));
      }

      if (op.kind === "pintu") {
        doorGeos.push(place(box(Math.max(0.1, opW - 0.11), Math.max(0.1, jambH - 0.06), 0.045), midAlong, midY));
        doorFrameGeos.push(
          place(box(0.03, 0.14, 0.08), midAlong + (opW / 2 - 0.14), seg.base + Math.min(jambH - 0.12, 1.0)),
        );
      } else if (op.kind === "pintu_geser") {
        // Dua daun pintu geser kaca berbingkai offset
        const leafW = Math.max(0.2, opW * 0.52);
        for (const side of [-1, 1]) {
          const lx = midAlong + side * (opW * 0.23);
          const lz = side * 0.022;
          const glassLeaf = box(leafW - 0.08, Math.max(0.1, jambH - 0.1), 0.025);
          glassLeaf.translate(0, 0, lz);
          doorGlassGeos.push(place(glassLeaf, lx, midY));

          const stile = box(0.04, Math.max(0.1, jambH - 0.06), 0.035);
          stile.translate(0, 0, lz);
          doorFrameGeos.push(place(stile, lx + side * (leafW / 2 - 0.02), midY));
        }
      } else {
        // Jendela / kaca_mati / bouvenlight
        windowFrameGeos.push(place(box(opW, 0.05, frameT), midAlong, seg.base + effBottom + 0.025));
        if (op.kind === "jendela" && opW > 0.9) {
          windowFrameGeos.push(place(box(0.035, jambH - 0.08, frameT * 0.8), midAlong, midY));
        }
        if (op.kind === "jendela" && jambH > 0.9 && !cutaway) {
          windowFrameGeos.push(place(box(opW - 0.08, 0.035, frameT * 0.8), midAlong, seg.base + effTop - jambH * 0.26));
        }
        if (!seg.interior) {
          sillGeos.push(place(box(opW + 0.12, 0.055, thickness + 0.12), midAlong, seg.base + effBottom - 0.03));
        }
        glassGeos.push(place(box(Math.max(0.1, opW - 0.1), Math.max(0.1, jambH - 0.1), 0.024), midAlong, midY));
      }
    }
    cursor = end;
  }

  if (cursor < len - 0.02) {
    const w = len - cursor;
    wallGeos.push(place(box(w, seg.height, thickness), cursor + w / 2, seg.base + seg.height / 2));
    totalWallArea += w * seg.height;
  }

  if (seg.interior) buckets.innerWallArea += totalWallArea;
  else buckets.outerWallArea += totalWallArea;
}

function buildRoof(
  model: BuildingModel,
  facade: FacadeSpec | undefined,
  fp: Polygon,
  top: number,
  mats: HouseMaterials,
  addHouse: AddHouseFn,
  offset: { x: number; z: number },
  warnings: string[],
) {
  if (fp.length < 3) return;
  const type = facade?.roofType ?? model.roof.type;
  const pitch = ((facade?.roofPitch ?? model.roof.pitch) * Math.PI) / 180;
  const overhang = facade?.overhang ?? model.roof.overhang;
  const strips = decomposeToRects(fp);

  if (type === "datar") {
    const expanded = expand(fp, overhang);
    const shape = shapeFrom(expanded, offset);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.24, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, top + 0.24, 0);
    addHouse(geo, mats.roof, "roof", { kind: "roof", name: "Atap datar" });

    const parapetGeos: THREE.BufferGeometry[] = [];
    for (const e of polygonEdges(expanded)) {
      const g = new THREE.BoxGeometry(e.length, 0.42, 0.14);
      g.rotateY(-Math.atan2(e.b.y - e.a.y, e.b.x - e.a.x));
      g.translate((e.a.x + e.b.x) / 2 + offset.x, top + 0.44, (e.a.y + e.b.y) / 2 + offset.z);
      parapetGeos.push(g);
    }
    const mergedParapet = safeMerge(parapetGeos);
    if (mergedParapet) addHouse(mergedParapet, mats.trim, "roof", { kind: "roof", name: "Parapet" });
    return;
  }

  if (strips.length > 6) {
    warnings.push(
      "Bentuk atap terlalu kompleks untuk dekomposisi otomatis — dipakai atap datar. Sederhanakan footprint untuk atap miring.",
    );
    const shape = shapeFrom(expand(fp, overhang), offset);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.24, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, top + 0.24, 0);
    addHouse(geo, mats.roof, "roof", { kind: "roof", name: "Atap datar (fallback)" });
    return;
  }

  const gutterGeos: THREE.BufferGeometry[] = [];

  for (const r of strips) {
    const w = r.w + overhang * 2;
    const d = r.h + overhang * 2;
    const cx = r.x + r.w / 2 + offset.x;
    const cz = r.y + r.h / 2 + offset.z;
    const rise = Math.max(0.25, Math.tan(pitch) * (Math.min(w, d) / 2));

    if (type === "pelana") {
      const along = w >= d;
      const span = along ? d : w;
      const length = along ? w : d;
      const slope = Math.hypot(span / 2, rise);
      for (const side of [-1, 1]) {
        const geo = new THREE.BoxGeometry(along ? length : slope, 0.13, along ? slope : length);
        if (along) {
          geo.rotateX(side * Math.atan2(rise, span / 2));
          geo.translate(cx, top + rise / 2 + 0.06, cz + side * (span / 4));
        } else {
          geo.rotateZ(-side * Math.atan2(rise, span / 2));
          geo.translate(cx + side * (span / 4), top + rise / 2 + 0.06, cz);
        }
        addHouse(geo, mats.roof, "roof", { kind: "roof", name: "Atap pelana" });
      }
      // Tutup segitiga sopi-sopi (gable wall) di kedua ujung atap pelana
      const gableShape = new THREE.Shape();
      const baseSpan = Math.max(0.4, (along ? r.h : r.w));
      gableShape.moveTo(-baseSpan / 2, 0);
      gableShape.lineTo(baseSpan / 2, 0);
      gableShape.lineTo(0, rise * (baseSpan / Math.max(0.4, span)));
      gableShape.closePath();
      const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: WALL_T, bevelEnabled: false });
      gableGeo.translate(0, 0, -WALL_T / 2);
      if (along) gableGeo.rotateY(Math.PI / 2);
      for (const endSign of [-1, 1]) {
        const gClone = gableGeo.clone();
        const endOffset = (along ? r.w : r.h) / 2 - WALL_T / 2;
        gClone.translate(cx + (along ? endSign * endOffset : 0), top, cz + (along ? 0 : endSign * endOffset));
        addHouse(gClone, mats.wall, "wall", { kind: "wall", name: "Dinding sopi-sopi" });
      }
      gableGeo.dispose();

      const ridge = new THREE.BoxGeometry(along ? length + 0.1 : 0.16, 0.13, along ? 0.16 : length + 0.1);
      ridge.translate(cx, top + rise + 0.1, cz);
      addHouse(ridge, mats.trim, "roof", { kind: "roof", name: "Nok" });
    } else {
      const geo = hipRoofGeometry(w, d, rise, type === "perisai");
      geo.translate(cx, top, cz);
      addHouse(geo, mats.roof, "roof", { kind: "roof", name: `Atap ${type}` });
    }

    // Lisplang
    const fascia = new THREE.BoxGeometry(w + 0.06, 0.15, d + 0.06);
    fascia.translate(cx, top + 0.02, cz);
    addHouse(fascia, mats.trim, "roof", { kind: "roof", name: "Lisplang" });

    // Talang air horizontal di tepi depan & belakang + pipa tegak (downspout)
    const gFront = new THREE.BoxGeometry(w + 0.08, 0.08, 0.08);
    gFront.translate(cx, top - 0.04, cz - d / 2 - 0.04);
    gutterGeos.push(gFront);
    const gBack = new THREE.BoxGeometry(w + 0.08, 0.08, 0.08);
    gBack.translate(cx, top - 0.04, cz + d / 2 + 0.04);
    gutterGeos.push(gBack);
  }

  // Pipa talang vertikal di sudut depan kanan
  const b0 = boundingBox(fp);
  const pipe = new THREE.CylinderGeometry(0.038, 0.038, Math.max(1, top), 8);
  pipe.translate(b0.x + b0.w + offset.x + 0.08, top / 2, b0.y + offset.z + 0.08);
  gutterGeos.push(pipe);

  const mergedGutter = safeMerge(gutterGeos);
  if (mergedGutter) addHouse(mergedGutter, mats.metal, "gutter", { kind: "roof", name: "Talang air" });
}

function hipRoofGeometry(w: number, d: number, rise: number, fullPerisai: boolean): THREE.BufferGeometry {
  const hw = w / 2;
  const hd = d / 2;
  const ridgeInset = fullPerisai ? Math.min(hw, hd) * 0.55 : Math.max(0, (Math.max(w, d) - Math.min(w, d)) / 2);
  const along = w >= d;
  const r1 = along ? { x: -ridgeInset, z: 0 } : { x: 0, z: -ridgeInset };
  const r2 = along ? { x: ridgeInset, z: 0 } : { x: 0, z: ridgeInset };
  const c = [
    { x: -hw, z: -hd },
    { x: hw, z: -hd },
    { x: hw, z: hd },
    { x: -hw, z: hd },
  ];
  const verts: number[] = [];
  const corners = c.map((p) => [p.x, 0, p.z]);
  const leftRidge = [r1.x, rise, r1.z];
  const rightRidge = [r2.x, rise, r2.z];
  const tri = (a: number[], b: number[], cc: number[]) => verts.push(...a, ...b, ...cc);
  const [a, b, e, f] = along ? corners : [corners[3], corners[0], corners[1], corners[2]];
  const [n, m] = along ? [leftRidge, rightRidge] : [rightRidge, leftRidge];
  tri(a, m, b);
  tri(a, n, m);
  tri(b, m, e);
  tri(e, n, f);
  tri(e, m, n);
  tri(f, n, a);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  return normalizeGeoForMerge(geo);
}

/** Dekomposisi poligon ortogonal menjadi strip horizontal (scanline pada y unik). */
export function decomposeToRects(poly: Polygon): { x: number; y: number; w: number; h: number }[] {
  const ys = [...new Set(poly.map((p) => Math.round(p.y * 100) / 100))].sort((a, b) => a - b);
  const rects: { x: number; y: number; w: number; h: number }[] = [];
  for (let i = 0; i < ys.length - 1; i++) {
    const y0 = ys[i];
    const y1 = ys[i + 1];
    if (y1 - y0 < 0.05) continue;
    const ym = (y0 + y1) / 2;
    const xs: number[] = [];
    for (let j = 0; j < poly.length; j++) {
      const a = poly[j];
      const b = poly[(j + 1) % poly.length];
      if (a.y > ym !== b.y > ym) {
        xs.push(a.x + ((ym - a.y) / (b.y - a.y)) * (b.x - a.x));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      if (xs[k + 1] - xs[k] < 0.05) continue;
      rects.push({ x: xs[k], y: y0, w: xs[k + 1] - xs[k], h: y1 - y0 });
    }
  }
  const merged: typeof rects = [];
  for (const r of rects) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      Math.abs(prev.x - r.x) < 0.02 &&
      Math.abs(prev.w - r.w) < 0.02 &&
      Math.abs(prev.y + prev.h - r.y) < 0.02
    ) {
      prev.h += r.h;
    } else merged.push({ ...r });
  }
  return merged;
}

function expand(poly: Polygon, amount: number): Polygon {
  const c = centroid(poly);
  return poly.map((p) => {
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: p.x + (dx / len) * amount, y: p.y + (dy / len) * amount };
  });
}

function buildFacadeElements(
  f: FacadeSpec | undefined,
  model: BuildingModel,
  fp: Polygon,
  box: { x: number; y: number; w: number; h: number },
  top: number,
  carportRoom: Room | undefined,
  entryCenterX: number,
  cutaway: boolean,
  mats: HouseMaterials,
  addHouse: AddHouseFn,
  offset: { x: number; z: number },
) {
  const frontZ = box.y + offset.z - 0.1;
  const levelH = (model.levels[0]?.height ?? 3.2) + SLAB_T;

  // Kanopi depan selaras pintu masuk / teras
  if (f?.canopy && !cutaway) {
    const canW = Math.min(3.0, Math.max(1.8, box.w * 0.42));
    const canCx = Math.max(
      box.x + canW / 2 + 0.1,
      Math.min(box.x + box.w - canW / 2 - 0.1, entryCenterX),
    ) + offset.x;
    const g = new THREE.BoxGeometry(canW, 0.1, 1.5);
    g.translate(canCx, levelH - 0.45, frontZ - 0.72);
    addHouse(g, mats.trim, "canopy", { kind: "roof", name: "Kanopi depan", area: 4.5 });

    const colGeos: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      const post = new THREE.BoxGeometry(0.11, levelH - 0.45, 0.11);
      post.translate(canCx + side * (canW / 2 - 0.15), (levelH - 0.45) / 2, frontZ - 1.38);
      colGeos.push(post);
    }
    const mergedCols = safeMerge(colGeos);
    if (mergedCols) addHouse(mergedCols, mats.metal, "column");
  }

  // Kolom dekoratif teras / fasad
  if (f && f.columns > 0) {
    const colGeos: THREE.BufferGeometry[] = [];
    const colH = cutaway ? Math.min(levelH, 1.24) : f.balcony && model.floors > 1 ? levelH : levelH * (model.floors > 1 ? 1.8 : 1);
    const colZ = frontZ - (f.balcony && model.floors > 1 ? 0.62 : 0.42);
    for (let i = 0; i < f.columns; i++) {
      const x = box.x + ((i + 1) / (f.columns + 1)) * box.w + offset.x;
      const shaft = new THREE.CylinderGeometry(0.15, 0.17, colH, 12);
      shaft.translate(x, colH / 2, colZ);
      colGeos.push(shaft);
      const base = new THREE.BoxGeometry(0.38, 0.18, 0.38);
      base.translate(x, 0.09, colZ);
      colGeos.push(base);
    }
    const merged = safeMerge(colGeos);
    if (merged) addHouse(merged, mats.accent, "column", { kind: "wall", name: "Kolom dekoratif" });
  }

  // Balkon Lantai 2
  if (f?.balcony && model.floors > 1) {
    const balW = Math.min(3.4, box.w * 0.52);
    const balCx = box.x + box.w * 0.55 + offset.x;
    const slab = new THREE.BoxGeometry(balW, 0.16, 1.25);
    slab.translate(balCx, levelH + 0.1, frontZ - 0.62);
    addHouse(slab, mats.concrete, "floor", { kind: "roof", name: "Balkon", area: 5.2 });

    const railGeos: THREE.BufferGeometry[] = [];
    railGeos.push(
      new THREE.BoxGeometry(balW, 0.05, 0.05).translate(balCx, levelH + 1.02, frontZ - 1.22),
    );
    const count = 8;
    for (let i = 0; i <= count; i++) {
      const bx = balCx - balW / 2 + 0.05 + (i * (balW - 0.1)) / count;
      railGeos.push(new THREE.BoxGeometry(0.035, 0.88, 0.035).translate(bx, levelH + 0.58, frontZ - 1.22));
    }
    const mergedRail = safeMerge(railGeos);
    if (mergedRail) addHouse(mergedRail, mats.metal, "canopy");
  }

  // Secondary skin (kisi-kisi vertikal / horizontal fasad)
  if (f?.secondarySkin) {
    const skinH = cutaway ? 1.15 : levelH * 0.92;
    const skinW = box.w * 0.36;
    const skinCx = box.x + box.w * 0.76 + offset.x;
    const skinGeos: THREE.BufferGeometry[] = [
      new THREE.BoxGeometry(skinW, skinH, 0.06).translate(skinCx, skinH / 2 + 0.2, frontZ - 0.24),
    ];
    const slats = Math.max(3, Math.floor(skinH / 0.32));
    for (let i = 0; i < slats; i++) {
      skinGeos.push(
        new THREE.BoxGeometry(skinW - 0.08, 0.045, 0.1).translate(skinCx, 0.4 + i * 0.32, frontZ - 0.29),
      );
    }
    const merged = safeMerge(skinGeos);
    if (merged) addHouse(merged, mats.accent, "wall", { kind: "wall", name: "Secondary skin", area: 12 });
  }

  // Carport (V-03): JANGAN menggambar slab kiri ganda jika `rooms` sudah memiliki ruang `carport`!
  if (carportRoom) {
    if (f?.carport === "tertutup" && !cutaway) {
      const cb = boundingBox(carportRoom.polygon);
      const cx = cb.x + cb.w / 2 + offset.x;
      const cz = cb.y + cb.h / 2 + offset.z;
      const roofH = Math.min(2.65, levelH - 0.35);
      const roof = new THREE.BoxGeometry(cb.w + 0.18, 0.11, cb.h + 0.2);
      roof.translate(cx, roofH, cz);
      addHouse(roof, mats.trim, "carport", { kind: "roof", name: "Atap carport", area: Math.round(cb.w * cb.h) });

      const postGeos: THREE.BufferGeometry[] = [];
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const post = new THREE.BoxGeometry(0.11, roofH, 0.11);
          post.translate(cx + sx * (cb.w / 2 - 0.12), roofH / 2, cz + sz * (cb.h / 2 - 0.12));
          postGeos.push(post);
        }
      }
      const mergedPosts = safeMerge(postGeos);
      if (mergedPosts) addHouse(mergedPosts, mats.metal, "column");
    }
  } else if (f && f.carport !== "tidak") {
    const cx = box.x - 1.65 + offset.x;
    const cz = box.y + Math.min(box.h * 0.55, 2.7) + offset.z;
    const slab = new THREE.BoxGeometry(2.9, 0.12, 4.9);
    slab.translate(cx, 0.06, cz);
    addHouse(slab, mats.carport, "carport", { kind: "floor", name: "Carport", area: 14.2 });

    if (f.carport === "tertutup" && !cutaway) {
      const roof = new THREE.BoxGeometry(3.1, 0.11, 5.1);
      roof.translate(cx, 2.55, cz);
      addHouse(roof, mats.trim, "carport", { kind: "roof", name: "Atap carport", area: 15.8 });
      const postGeos: THREE.BufferGeometry[] = [];
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const post = new THREE.BoxGeometry(0.11, 2.55, 0.11);
          post.translate(cx + sx * 1.4, 1.275, cz + sz * 2.35);
          postGeos.push(post);
        }
      }
      const mergedPosts = safeMerge(postGeos);
      if (mergedPosts) addHouse(mergedPosts, mats.metal, "column");
    }
  }

  // Pagar depan
  if (f?.fence) {
    const z = box.y - 1.85 + offset.z;
    const fStart = box.x - (carportRoom ? 1.0 : 2.6) + offset.x;
    const fEnd = box.x + box.w + 1.2 + offset.x;
    const totalW = fEnd - fStart;
    const fenceGeos: THREE.BufferGeometry[] = [];
    const postCount = 10;
    for (let i = 0; i <= postCount; i++) {
      const px = fStart + (i * totalW) / postCount;
      fenceGeos.push(new THREE.BoxGeometry(0.09, 1.08, 0.09).translate(px, 0.54, z));
    }
    for (const h of [0.22, 0.56, 0.94]) {
      fenceGeos.push(new THREE.BoxGeometry(totalW, 0.05, 0.05).translate((fStart + fEnd) / 2, h, z));
    }
    const mergedFence = safeMerge(fenceGeos);
    if (mergedFence) addHouse(mergedFence, mats.metal, "fence", { kind: "wall", name: "Pagar depan", area: 9 });
  }

  if (f?.accentWall) {
    const h = cutaway ? 1.2 : Math.min(top * 0.78, levelH * 1.4);
    const g = new THREE.BoxGeometry(box.w * 0.24, h, 0.12);
    g.translate(box.x + box.w * 0.15 + offset.x, h / 2, frontZ - 0.1);
    addHouse(g, mats.accent, "wall", { kind: "wall", name: "Dinding aksen", area: 7 });
  }

  if (f?.planter) {
    const pGeos: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 3; i++) {
      pGeos.push(
        new THREE.BoxGeometry(0.75, 0.42, 0.45).translate(box.x + 0.9 + i * 1.35 + offset.x, 0.21, frontZ - 1.65),
      );
    }
    const merged = safeMerge(pGeos);
    if (merged) addHouse(merged, mats.concrete, "wall", { kind: "wall", name: "Planter box" });
  }

  if (f?.frontStairs) {
    const sGeos: THREE.BufferGeometry[] = [];
    const sx = Math.max(box.x + 0.9, Math.min(box.x + box.w - 0.9, entryCenterX)) + offset.x;
    for (let i = 0; i < 3; i++) {
      sGeos.push(
        new THREE.BoxGeometry(1.75, 0.11, 0.32).translate(sx, 0.055 + i * 0.1, frontZ - 0.45 + i * 0.26),
      );
    }
    const merged = safeMerge(sGeos);
    if (merged) addHouse(merged, mats.concrete, "stair", { kind: "floor", name: "Tangga depan", area: 2.4 });
  }

  if (f?.louvre) {
    const lh = cutaway ? 1.1 : 2.1;
    const g = new THREE.BoxGeometry(1.3, lh, 0.09);
    g.translate(box.x + box.w * 0.86 + offset.x, 0.3 + lh / 2, frontZ - 0.18);
    addHouse(g, mats.accent, "wall", { kind: "wall", name: "Roster / louvre", area: 4 });
  }

  void fp;
}

function buildLevelFurniture(
  items: readonly FurnitureItem[],
  yBase: number,
  mats: HouseMaterials,
  addHouse: AddHouseFn,
  offset: { x: number; z: number },
) {
  const woodGeos: THREE.BufferGeometry[] = [];
  const fabricGeos: THREE.BufferGeometry[] = [];
  const ceramicGeos: THREE.BufferGeometry[] = [];

  for (const item of items) {
    if (item.kind === "mobil" || item.kind === "pohon" || item.kind === "paving") continue;
    const cx = item.x + item.w / 2 + offset.x;
    const cz = item.y + item.d / 2 + offset.z;
    const w = Math.max(0.25, item.w);
    const d = Math.max(0.25, item.d);

    if (item.kind.startsWith("kasur")) {
      woodGeos.push(new THREE.BoxGeometry(w, 0.22, d).translate(cx, yBase + 0.11, cz));
      fabricGeos.push(new THREE.BoxGeometry(w * 0.94, 0.2, d * 0.92).translate(cx, yBase + 0.31, cz));
    } else if (item.kind === "sofa") {
      fabricGeos.push(new THREE.BoxGeometry(w, 0.38, d).translate(cx, yBase + 0.19, cz));
      fabricGeos.push(new THREE.BoxGeometry(w, 0.36, Math.min(0.24, d * 0.3)).translate(cx, yBase + 0.52, cz - d * 0.34));
    } else if (item.kind.startsWith("meja")) {
      woodGeos.push(new THREE.BoxGeometry(w, 0.06, d).translate(cx, yBase + 0.72, cz));
      woodGeos.push(new THREE.BoxGeometry(w * 0.12, 0.7, d * 0.12).translate(cx - w * 0.36, yBase + 0.35, cz - d * 0.36));
      woodGeos.push(new THREE.BoxGeometry(w * 0.12, 0.7, d * 0.12).translate(cx + w * 0.36, yBase + 0.35, cz + d * 0.36));
    } else if (item.kind === "lemari" || item.kind === "kulkas") {
      const h = item.kind === "kulkas" ? 1.65 : 1.9;
      (item.kind === "kulkas" ? ceramicGeos : woodGeos).push(
        new THREE.BoxGeometry(w, h, d).translate(cx, yBase + h / 2, cz),
      );
    } else if (item.kind.startsWith("kitchen")) {
      woodGeos.push(new THREE.BoxGeometry(w, 0.85, d).translate(cx, yBase + 0.425, cz));
      ceramicGeos.push(new THREE.BoxGeometry(w * 0.98, 0.04, d * 0.98).translate(cx, yBase + 0.87, cz));
    } else if (item.kind === "kloset" || item.kind === "wastafel" || item.kind === "bak_mandi" || item.kind === "shower") {
      const h = item.kind === "shower" ? 0.08 : item.kind === "wastafel" ? 0.82 : 0.46;
      ceramicGeos.push(new THREE.BoxGeometry(w * 0.85, h, d * 0.85).translate(cx, yBase + h / 2, cz));
    } else {
      woodGeos.push(new THREE.BoxGeometry(w * 0.85, 0.5, d * 0.85).translate(cx, yBase + 0.25, cz));
    }
  }

  const mWood = safeMerge(woodGeos);
  if (mWood) addHouse(mWood, mats.furnitureWood, "furniture");
  const mFab = safeMerge(fabricGeos);
  if (mFab) addHouse(mFab, mats.furnitureFabric, "furniture");
  const mCer = safeMerge(ceramicGeos);
  if (mCer) addHouse(mCer, mats.furnitureCeramic, "furniture");
}

function buildLowPolyCar(
  cx: number,
  cz: number,
  mats: HouseMaterials,
  addScenery: AddSceneryFn,
) {
  const bodyGeos: THREE.BufferGeometry[] = [];
  const glassGeos: THREE.BufferGeometry[] = [];
  const tireGeos: THREE.BufferGeometry[] = [];

  // Sasis utama sedan/SUV compact (lebar 1.7m, panjang 4.0m, menghadap depan -Z)
  bodyGeos.push(new THREE.BoxGeometry(1.68, 0.56, 3.95).translate(cx, 0.46, cz));
  // Kabin atas
  bodyGeos.push(new THREE.BoxGeometry(1.44, 0.46, 2.05).translate(cx, 0.96, cz + 0.15));
  // Kaca depan/belakang & samping
  glassGeos.push(new THREE.BoxGeometry(1.48, 0.36, 1.92).translate(cx, 0.95, cz + 0.15));

  // 4 roda
  for (const sx of [-0.82, 0.82]) {
    for (const sz of [-1.22, 1.22]) {
      const wheel = new THREE.CylinderGeometry(0.28, 0.28, 0.18, 12);
      wheel.rotateZ(Math.PI / 2);
      wheel.translate(cx + sx, 0.28, cz + sz);
      tireGeos.push(wheel);
    }
  }

  const mBody = safeMerge(bodyGeos);
  if (mBody) addScenery(mBody, mats.carBody, "car");
  const mGlass = safeMerge(glassGeos);
  if (mGlass) addScenery(mGlass, mats.glass, "car");
  const mTire = safeMerge(tireGeos);
  if (mTire) addScenery(mTire, mats.carTire, "car");
}

function buildScenery(
  model: BuildingModel,
  facade: FacadeSpec | undefined,
  box0: { x: number; y: number; w: number; h: number },
  carportRoom: Room | undefined,
  entryCenterX: number,
  mats: HouseMaterials,
  addScenery: AddSceneryFn,
  offset: { x: number; z: number },
  quality: SceneQuality,
  shadows: boolean,
) {
  const w = box0.w;
  const d = box0.h;
  const lotW = w + 4.0;
  const lotD = d + 4.2;

  // Platform dasar maquette & rumput taman
  addScenery(new THREE.BoxGeometry(lotW, 0.34, lotD).translate(0, -0.32, 0), mats.plinth, "ground");
  addScenery(new THREE.BoxGeometry(lotW - 0.14, 0.08, lotD - 0.14).translate(0, -0.11, 0), mats.grass, "ground");
  addScenery(new THREE.BoxGeometry(w + 0.45, 0.12, d + 0.45).translate(0, -0.02, 0), mats.concrete, "ground");

  // Jalan setapak masuk selaras posisi pintu/teras aktual (V-06: tidak hardcoded -w*0.19)
  const pathX = Math.max(-w / 2 + 0.6, Math.min(w / 2 - 0.6, entryCenterX + offset.x));
  const stepGeos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    stepGeos.push(new THREE.BoxGeometry(1.35, 0.06, 0.32).translate(pathX, -0.05, -d / 2 - 0.55 - i * 0.42));
  }
  const mergedSteps = safeMerge(stepGeos);
  if (mergedSteps) addScenery(mergedSteps, mats.concrete, "ground");

  // Contact shadow lembut di tanah (terlihat di semua preset termasuk rendah)
  const contactPlane = new THREE.PlaneGeometry(lotW * 1.35, lotD * 1.35);
  contactPlane.rotateX(-Math.PI / 2);
  contactPlane.translate(0, -0.495, 0);
  addScenery(contactPlane, mats.contactShadow, "ground", undefined, false, false);

  if (shadows) {
    const shadowPlane = new THREE.PlaneGeometry(42, 42);
    shadowPlane.rotateX(-Math.PI / 2);
    shadowPlane.translate(0, -0.49, 0);
    addScenery(shadowPlane, mats.shadowCatcher, "ground", undefined, false, true);
  }

  // Mobil low-poly di carport jika carport aktif
  const hasCarport = Boolean(carportRoom) || (facade ? facade.carport !== "tidak" : model.carport);
  if (hasCarport) {
    if (carportRoom) {
      const cb = boundingBox(carportRoom.polygon);
      if (cb.w >= 2.1 && cb.h >= 3.6) {
        buildLowPolyCar(cb.x + cb.w / 2 + offset.x, cb.y + cb.h / 2 + offset.z, mats, addScenery);
      }
    } else if (facade && facade.carport !== "tidak") {
      buildLowPolyCar(box0.x - 1.65 + offset.x, box0.y + Math.min(box0.h * 0.55, 2.7) + offset.z, mats, addScenery);
    }
  }

  // Pohon & semak low-poly rapi di area taman (tidak menutupi carport/walkway)
  const trunkGeos: THREE.BufferGeometry[] = [];
  const leafBuckets: THREE.BufferGeometry[][] = mats.treeFoliage.map(() => []);

  const baseIco = new THREE.IcosahedronGeometry(1, quality === "rendah" ? 0 : 1);
  const posAttr = baseIco.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    const py = posAttr.getY(i);
    const pz = posAttr.getZ(i);
    const s = 0.92 + 0.11 * Math.sin(px * 6.5 + pz * 9.5 + py * 3.1);
    posAttr.setXYZ(i, px * s, py * s, pz * s);
  }
  baseIco.computeVertexNormals();

  const addFoliage = (x: number, y: number, z: number, rx: number, ry: number, rz: number, matIdx: number) => {
    const g = baseIco.clone();
    g.scale(rx, ry, rz);
    g.translate(x, y, z);
    const bucketIdx = quality === "rendah" ? 0 : matIdx % leafBuckets.length;
    leafBuckets[bucketIdx].push(g);
  };

  const trunkSegs = quality === "rendah" ? 5 : 7;
  const addTree = (x: number, z: number, h: number, crown: number) => {
    const trunk = new THREE.CylinderGeometry(0.055, 0.1, h * 0.7, trunkSegs);
    trunk.translate(x, h * 0.35 - 0.08, z);
    trunkGeos.push(trunk);

    if (quality !== "rendah") {
      const branch = new THREE.CylinderGeometry(0.03, 0.06, h * 0.35, 6);
      branch.rotateZ(-0.28);
      branch.translate(x + 0.14, h * 0.54 - 0.08, z);
      trunkGeos.push(branch);
    }

    const clusters: [number, number, number, number][] =
      quality === "rendah"
        ? [
            [-0.18, 0.04, 0.06, 0.96],
            [0.24, 0.12, -0.08, 0.86],
          ]
        : [
            [-0.32, -0.02, 0.12, 0.88],
            [0.38, 0.02, 0.04, 0.78],
            [-0.06, 0.4, -0.16, 0.82],
            [0.08, 0.14, 0.34, 0.72],
          ];
    clusters.forEach(([dx, dy, dz, r], i) => {
      addFoliage(x + dx * crown, h * 0.7 + dy * crown, z + dz * crown, r * crown, r * crown * 1.08, r * crown, i);
    });
  };

  // Penempatan pohon di sisi kanan & kiri belakang (bebas dari carport depan-kiri)
  addTree(w / 2 + 1.15, d / 2 + 0.35, model.floors > 1 ? 4.8 : 3.8, 1.02);
  if (carportRoom) {
    addTree(-w / 2 - 1.25, d * 0.42, 4.4, 0.98);
  } else {
    addTree(-w / 2 - 1.25, d * 0.65, 4.5, 1.0);
  }

  // Semak rapi di taman depan
  const shrubSpots: [number, number, number][] = [
    [w / 2 + 0.85, -d * 0.25, 0.52],
    [w / 2 + 0.9, -d * 0.25 + 0.72, 0.44],
    [-w / 2 - 0.9, d * 0.05, 0.48],
  ];
  shrubSpots.forEach(([sx, sz, s], i) => {
    addFoliage(sx, s * 0.45 - 0.08, sz, s, s * 0.76, s * 0.88, i);
  });

  if (facade?.planter) {
    for (let i = 0; i < 3; i++) {
      addFoliage(box0.x + 0.9 + i * 1.35 + offset.x, 0.5, box0.y + offset.z - 1.75, 0.28, 0.24, 0.24, i);
    }
  }

  baseIco.dispose();

  const mergedTrunks = safeMerge(trunkGeos);
  if (mergedTrunks) addScenery(mergedTrunks, mats.treeTrunk, "tree");

  leafBuckets.forEach((bucket, idx) => {
    const mergedLeaves = safeMerge(bucket);
    if (mergedLeaves) addScenery(mergedLeaves, mats.treeFoliage[idx], "tree");
  });

  // Pastikan setiap titik pada polygon footprint terpakai untuk hint/bounds
  void pointInPolygon;
}
