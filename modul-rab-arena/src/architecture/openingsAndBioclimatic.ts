import type { FurnitureItem, Opening, Pt, Room, RoomFunction, WallSegment } from "../data/types";
import {
  boundingBox,
  centroid,
  pointInPolygon,
  polygonArea,
  polygonEdges,
  rectToPolygon,
  rectilinearComplementRects,
  round2,
} from "../geometry/polygon";

/* ============================================================================
 * FASE 1 — Jaringan Taman, Pintu Cerdas, Privasi Pandangan, Termal & Ventilasi
 * Semua fungsi deterministik (tanpa Math.random / waktu sistem).
 * ========================================================================== */

export type GardenZoneKind =
  | "front_setback"
  | "inner_courtyard"
  | "side_lightwell"
  | "pocket_dry_garden"
  | "rear_service_yard";

export interface GardenZone {
  id: string;
  kind: GardenZoneKind;
  label: string;
  function: string;
  level: number;
  polygon: Pt[];
  areaM2: number;
  permeable: boolean;
  drainageTarget: "resapan" | "biopori" | "greywater";
}

export interface GardenPlan {
  site: { x: number; y: number; w: number; h: number };
  gardens: GardenZone[];
  greenAreaM2: number;
  footprintAreaM2: number;
  kdhRatio: number;
  kdhMinRatio: number;
  kdhOk: boolean;
}

const GARDEN_META: Record<GardenZoneKind, { label: string; fn: string; drainage: GardenZone["drainageTarget"] }> = {
  front_setback: {
    label: "Taman Depan (Front Setback Garden)",
    fn: "Penyangga debu & kebisingan jalan + area resapan air hujan",
    drainage: "resapan",
  },
  inner_courtyard: {
    label: "Taman Dalam (Inner Courtyard)",
    fn: "Sumber cahaya & udara alami ruang tengah, sumbu ventilasi silang",
    drainage: "resapan",
  },
  side_lightwell: {
    label: "Lightwell Samping",
    fn: "Bukaan cahaya samping untuk kamar/dapur & jalur udara",
    drainage: "biopori",
  },
  pocket_dry_garden: {
    label: "Pocket Dry Garden",
    fn: "Taman kering dekat kamar mandi/tangga, area transisi basah-kering",
    drainage: "biopori",
  },
  rear_service_yard: {
    label: "Halaman Servis Belakang (Drying Yard)",
    fn: "Area cuci-jemur tersembunyi dekat dapur/ART + resapan greywater",
    drainage: "greywater",
  },
};

/** Rencanakan jaringan taman dari sisa lahan (site − footprint lantai dasar). */
export function planGardens(input: {
  site: { x: number; y: number; w: number; h: number };
  footprints: Pt[][];
  kdhMinRatio?: number;
  frontSetbackM?: number;
  level?: number;
}): GardenPlan {
  const kdhMinRatio = input.kdhMinRatio ?? 0.2;
  const level = input.level ?? 1;
  const groundFootprints = input.footprints.filter((p) => p.length >= 3);
  const leftover = rectilinearComplementRects(input.site, groundFootprints);
  const allPoints = groundFootprints.flat();
  const bbox = allPoints.length ? boundingBox(allPoints) : null;
  const footprintAreaM2 = round2(
    groundFootprints.reduce((sum, poly) => sum + polygonArea(poly), 0),
  );
  const siteArea = input.site.w * input.site.h;

  const gardens: GardenZone[] = [];
  let gIdx = 0;
  for (const rect of leftover) {
    const area = rect.w * rect.h;
    if (area < 0.35) continue;
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    const touchesLeft = rect.x <= input.site.x + 0.06;
    const touchesRight = rect.x + rect.w >= input.site.x + input.site.w - 0.06;
    const touchesFront = rect.y <= input.site.y + 0.06;
    const touchesBack = rect.y + rect.h >= input.site.y + input.site.h - 0.06;

    const probe = 0.18;
    const probes: Pt[] = [
      { x: cx, y: rect.y - probe },
      { x: rect.x + rect.w + probe, y: cy },
      { x: cx, y: rect.y + rect.h + probe },
      { x: rect.x - probe, y: cy },
    ];
    const adjSides = probes.filter((p) =>
      groundFootprints.some((poly) => pointInPolygon(p, poly)),
    ).length;
    const insideBBox =
      bbox !== null &&
      cx > bbox.x + 0.01 &&
      cx < bbox.x + bbox.w - 0.01 &&
      cy > bbox.y + 0.01 &&
      cy < bbox.y + bbox.h - 0.01;

    let kind: GardenZoneKind;
    if (touchesFront) {
      kind = "front_setback";
    } else if (insideBBox && adjSides >= 2) {
      kind = "inner_courtyard";
    } else if (touchesBack) {
      kind = area >= 4 ? "rear_service_yard" : "pocket_dry_garden";
    } else if (touchesLeft || touchesRight) {
      kind = Math.max(rect.w, rect.h) >= 3 && area >= 3 ? "side_lightwell" : "pocket_dry_garden";
    } else if (adjSides >= 2) {
      kind = "inner_courtyard";
    } else {
      kind = "pocket_dry_garden";
    }

    const meta = GARDEN_META[kind];
    gIdx += 1;
    gardens.push({
      id: `garden_${level}_${gIdx}_${kind}`,
      kind,
      label: meta.label,
      function: meta.fn,
      level,
      polygon: rectToPolygon(rect),
      areaM2: round2(area),
      permeable: true,
      drainageTarget: meta.drainage,
    });
  }

  const greenAreaM2 = round2(gardens.reduce((sum, g) => sum + g.areaM2, 0));
  const kdhRatio = siteArea > 0 ? round2(greenAreaM2 / siteArea * 100) / 100 : 0;
  return {
    site: input.site,
    gardens,
    greenAreaM2,
    footprintAreaM2,
    kdhRatio,
    kdhMinRatio,
    kdhOk: kdhRatio + 1e-6 >= kdhMinRatio,
  };
}

/* ---------------------------- Pintu Cerdas ------------------------------- */

export type SmartDoorKind =
  | "double_swing"
  | "pivot"
  | "single_swing"
  | "sliding_glass"
  | "folding_glass"
  | "waterproof_swing";

export interface DoorSwingCheck {
  openingId: string;
  doorKind: SmartDoorKind;
  widthM: number;
  hingeEnd: "start" | "end";
  swing: "in" | "out" | "none";
  swingRoomId?: string;
  latchPoint: Pt | null;
  latchDistanceFromHingeM: number;
  swingClearanceM: number;
  internalClear: boolean;
  conflictsWithFurniture: string[];
  conflictsWithDoors: string[];
  notes: string[];
}

export interface EntrySightlineViolation {
  code: "ENTRY_TO_BATHROOM" | "ENTRY_TO_BED_HEAD" | "ENTRY_TO_BED_CENTER";
  roomId?: string;
  furnitureId?: string;
  description: string;
  penalty: number;
  line: [Pt, Pt];
}

export interface SightlineReport {
  ok: boolean;
  entryOpeningId?: string;
  violations: EntrySightlineViolation[];
  penalty: number;
}

export interface OpeningThermalAssessment {
  openingId: string;
  roomId?: string;
  facingDeg: number;
  facing: "U" | "T" | "S" | "B";
  glassAreaM2: number;
  westUnshaded: boolean;
  recommendedShade?: "overhang" | "canopy" | "secondary_skin";
  overhangDepthM?: number;
}

export interface RoomDaylight {
  roomId: string;
  roomName: string;
  floorAreaM2: number;
  windowAreaM2: number;
  ratio: number;
  targetRatio: number;
  ok: boolean;
}

export interface ThermalDaylightReport {
  openings: OpeningThermalAssessment[];
  roomDaylight: RoomDaylight[];
  westGlassUnshadedCount: number;
  orientationScore: number;
}

export interface RoomVentilation {
  roomId: string;
  roomName: string;
  openings: string[];
  exteriorOpenings: number;
  distinctSides: number;
  crossVentilationOk: boolean;
  needsExhaust: boolean;
  reason?: string;
}

export interface VentilationReport {
  rooms: RoomVentilation[];
  graph: { nodes: string[]; edges: { from: string; to: string; openingId: string }[] };
  stackEffect: { applicable: boolean; ok: boolean; path: string[] };
  wetRoomsLandlocked: string[];
  crossVentilationScore: number;
}

export interface BioclimaticReport {
  sightline: SightlineReport;
  thermal: ThermalDaylightReport;
  ventilation: VentilationReport;
  doorChecks: DoorSwingCheck[];
  score: {
    total: number;
    crossVentilation: number;
    daylight: number;
    thermalOrientation: number;
    privacy: number;
    wetClustering: number;
  };
  recommendations: string[];
}

const HABITABLE: ReadonlySet<RoomFunction> = new Set<RoomFunction>([
  "kamar_utama",
  "kamar_tidur",
  "ruang_tamu",
  "ruang_makan",
  "ruang_keluarga",
  "dapur",
  "kerja",
]);

const DAYLIGHT_TARGET: Partial<Record<RoomFunction, number>> = {
  ruang_keluarga: 0.15,
  ruang_tamu: 0.15,
  ruang_makan: 0.15,
  kamar_utama: 0.15,
  kamar_tidur: 0.1,
  dapur: 0.1,
  kerja: 0.1,
};

export function isDoorOpening(opening: Opening): boolean {
  const kind = (opening.kind ?? opening.type ?? "").toLowerCase();
  return kind === "pintu" || kind === "door" || kind === "pintu_geser" || kind === "sliding";
}

export function isWindowOpening(opening: Opening): boolean {
  const kind = (opening.kind ?? opening.type ?? "").toLowerCase();
  return kind === "jendela" || kind === "window" || kind === "bouvenlight" || kind === "kaca_mati";
}

export function openingRoomIds(opening: Opening): string[] {
  const ids = new Set<string>();
  for (const id of opening.roomIds ?? []) if (id) ids.add(id);
  if (opening.roomId) ids.add(opening.roomId);
  if (opening.roomA) ids.add(opening.roomA);
  if (opening.roomB) ids.add(opening.roomB);
  return [...ids];
}

export function openingEndpoints(opening: Opening, walls: readonly WallSegment[]): { a: Pt; b: Pt } | null {
  if (opening.a && opening.b) return { a: opening.a, b: opening.b };
  if (opening.wallSegment) {
    return {
      a: { x: opening.wallSegment.x1, y: opening.wallSegment.y1 },
      b: { x: opening.wallSegment.x2, y: opening.wallSegment.y2 },
    };
  }
  const wall = walls.find((w) => w.id === opening.wallId);
  if (wall) return { a: wall.a, b: wall.b };
  return null;
}

export function openingMidpoint(opening: Opening, walls: readonly WallSegment[] = []): Pt | null {
  const ends = openingEndpoints(opening, walls);
  if (!ends) return null;
  return { x: (ends.a.x + ends.b.x) / 2, y: (ends.a.y + ends.b.y) / 2 };
}

export function classifyDoorKind(opening: Opening, roomsById: ReadonlyMap<string, Room>): SmartDoorKind {
  const attached = openingRoomIds(opening)
    .map((id) => roomsById.get(id))
    .filter((r): r is Room => Boolean(r));
  const wet = attached.some((r) => r.fungsi === "kamar_mandi" || r.fungsi === "cuci");
  const width = opening.width ?? 0.9;
  if (wet) return "waterproof_swing";
  const toOutdoor =
    Boolean(opening.toExterior) ||
    opening.wall === "luar" ||
    attached.some((r) => r.fungsi === "teras" || r.fungsi === "carport");
  const livingSide = attached.some(
    (r) => r.fungsi === "ruang_keluarga" || r.fungsi === "ruang_makan" || r.fungsi === "kamar_utama" || r.fungsi === "teras",
  );
  if (opening.isEntry) return width >= 1.15 ? "double_swing" : "pivot";
  if (toOutdoor && livingSide && width >= 1.8) {
    if (width >= 2.8) return "folding_glass";
    return "sliding_glass";
  }
  if (toOutdoor && width >= 1.8) return "sliding_glass";
  return "single_swing";
}

function perp(nx: number, ny: number): Pt {
  return { x: -ny, y: nx };
}

function norm(v: Pt): Pt {
  const len = Math.hypot(v.x, v.y) || 1;
  return { x: v.x / len, y: v.y / len };
}

/**
 * Titik sisi gagang (latch-side) 20 cm dari kusen, 12 cm ke dalam ruang.
 * Berada di sisi berlawanan engsel sehingga tidak pernah tertutup busur ayunan pintu.
 */
export function computeLatchSidePoint(
  opening: Opening,
  room: Room | undefined,
  walls: readonly WallSegment[],
): Pt | null {
  const ends = openingEndpoints(opening, walls);
  if (!ends) return null;
  const dir = norm({ x: ends.b.x - ends.a.x, y: ends.b.y - ends.a.y });
  const hingeEnd = opening.hingeEnd ?? "start";
  const latchEnd = hingeEnd === "start" ? ends.b : ends.a;
  const outwardAlongWall = hingeEnd === "start" ? 1 : -1;
  const along = { x: latchEnd.x + dir.x * 0.2 * outwardAlongWall, y: latchEnd.y + dir.y * 0.2 * outwardAlongWall };
  let inward = perp(dir.x, dir.y);
  if (room) {
    const c = centroid(room.polygon);
    const toRoom = { x: c.x - along.x, y: c.y - along.y };
    if (inward.x * toRoom.x + inward.y * toRoom.y < 0) inward = { x: -inward.x, y: -inward.y };
  }
  return { x: round2(along.x + inward.x * 0.12), y: round2(along.y + inward.y * 0.12) };
}

function furnitureCorners(f: FurnitureItem): Pt[] {
  const rad = ((f.rotation ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const hw = f.w / 2;
  const hd = f.d / 2;
  return [
    { x: -hw, y: -hd },
    { x: hw, y: -hd },
    { x: hw, y: hd },
    { x: -hw, y: hd },
  ].map((p) => ({ x: f.x + p.x * cos - p.y * sin, y: f.y + p.x * sin + p.y * cos }));
}

/** Poligon sektor ayunan pintu 90° dari titik engsel. */
export function doorSwingPolygon(opening: Opening, room: Room | undefined, walls: readonly WallSegment[]): Pt[] | null {
  if (!isDoorOpening(opening)) return null;
  const ends = openingEndpoints(opening, walls);
  if (!ends) return null;
  const width = opening.width ?? 0.9;
  const dir = norm({ x: ends.b.x - ends.a.x, y: ends.b.y - ends.a.y });
  const hinge = (opening.hingeEnd ?? "start") === "start" ? ends.a : ends.b;
  const towardLatch = (opening.hingeEnd ?? "start") === "start" ? dir : { x: -dir.x, y: -dir.y };
  let inward = perp(towardLatch.x, towardLatch.y);
  if (room) {
    const c = centroid(room.polygon);
    const v = { x: c.x - hinge.x, y: c.y - hinge.y };
    if (inward.x * v.x + inward.y * v.y < 0) inward = { x: -inward.x, y: -inward.y };
  }
  const pts: Pt[] = [{ x: hinge.x, y: hinge.y }];
  const steps = 6;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * (Math.PI / 2);
    const dx = towardLatch.x * Math.cos(t) + inward.x * Math.sin(t);
    const dy = towardLatch.y * Math.cos(t) + inward.y * Math.sin(t);
    pts.push({ x: hinge.x + dx * width, y: hinge.y + dy * width });
  }
  return pts;
}

function polygonsTouch(a: Pt[], b: Pt[]): boolean {
  for (const p of a) if (pointInPolygon(p, b)) return true;
  for (const p of b) if (pointInPolygon(p, a)) return true;
  return false;
}

export interface SmartOpeningsResult {
  openings: Opening[];
  doorChecks: DoorSwingCheck[];
}

/** Perkaya bukaan dengan tipe pintu cerdas, ambang turun, sisi gagang, dan cek tabrakan. */
export function designSmartOpenings(input: {
  rooms: readonly Room[];
  walls: readonly WallSegment[];
  openings: readonly Opening[];
  furniture?: readonly FurnitureItem[];
}): SmartOpeningsResult {
  const roomsById = new Map(input.rooms.map((r) => [r.id, r]));
  const furniture = input.furniture ?? [];
  const openings: Opening[] = input.openings.map((o) => {
    if (!isDoorOpening(o)) {
      const glass = o.glassAreaM2 ?? (isWindowOpening(o) ? round2((o.width ?? 0.9) * (o.height ?? 1.4)) : undefined);
      return { ...o, ...(glass !== undefined ? { glassAreaM2: glass } : {}) };
    }
    const doorKind = classifyDoorKind(o, roomsById);
    const roomId = openingRoomIds(o).find((id) => roomsById.has(id));
    const room = roomId ? roomsById.get(roomId) : undefined;
    const latchSide = computeLatchSidePoint(o, room, input.walls) ?? o.latchSide;
    const thresholdDropCm = doorKind === "waterproof_swing" ? (o.thresholdDropCm ?? -2.5) : (o.thresholdDropCm ?? 0);
    return { ...o, doorKind, latchSide, thresholdDropCm };
  });

  const doorOpenings = openings.filter(isDoorOpening);
  const swingByDoor = new Map<string, Pt[]>();
  for (const o of doorOpenings) {
    const swingRoomId = o.swingRoomId ?? openingRoomIds(o)[0];
    const room = swingRoomId ? roomsById.get(swingRoomId) : undefined;
    const poly = doorSwingPolygon(o, room, input.walls);
    if (poly) swingByDoor.set(o.id, poly);
  }

  const doorChecks: DoorSwingCheck[] = doorOpenings.map((o) => {
    const roomIds = openingRoomIds(o);
    const swingRoomId = o.swingRoomId ?? roomIds[0];
    const swingPoly = swingByDoor.get(o.id);
    const furnitureInRoom = furniture.filter((f) => roomIds.includes(f.roomId) || f.roomId === swingRoomId);
    const conflictsWithFurniture: string[] = [];
    if (swingPoly) {
      for (const f of furnitureInRoom) {
        if (polygonsTouch(swingPoly, furnitureCorners(f)) || pointInPolygon({ x: f.x, y: f.y }, swingPoly)) {
          conflictsWithFurniture.push(f.id);
        }
      }
    }
    const conflictsWithDoors: string[] = [];
    if (swingPoly) {
      for (const [otherId, otherPoly] of swingByDoor) {
        if (otherId === o.id) continue;
        const other = doorOpenings.find((d) => d.id === otherId);
        if (!other) continue;
        const sharesRoom = openingRoomIds(other).some((id) => roomIds.includes(id));
        if (sharesRoom && polygonsTouch(swingPoly, otherPoly)) conflictsWithDoors.push(otherId);
      }
    }
    const notes: string[] = [];
    if ((o.doorKind ?? "single_swing") === "waterproof_swing") notes.push("Ambang turun -2.5 cm (waterproof)");
    if ((o.doorKind ?? "").endsWith("_glass")) notes.push("Daun geser/lipat tidak menyapu lantai");
    if (o.latchSide) notes.push("Saklar ditempatkan di sisi gagang (latch-side)");
    return {
      openingId: o.id,
      doorKind: o.doorKind ?? "single_swing",
      widthM: o.width ?? 0.9,
      hingeEnd: o.hingeEnd ?? "start",
      swing: (o.swing === "out" ? "out" : o.swing === "left" || o.swing === "right" || o.swing === "in" ? "in" : "none") as DoorSwingCheck["swing"],
      swingRoomId,
      latchPoint: o.latchSide ?? null,
      latchDistanceFromHingeM: round2(o.width ?? 0.9),
      swingClearanceM: round2(o.width ?? 0.9),
      internalClear: conflictsWithFurniture.length === 0 && conflictsWithDoors.length === 0,
      conflictsWithFurniture,
      conflictsWithDoors,
      notes,
    };
  });
  return { openings, doorChecks };
}

/* -------------------- Garis Pandang Privasi (Sightline) ------------------ */

function segIntersect(a: Pt, b: Pt, c: Pt, d: Pt): Pt | null {
  const r = { x: b.x - a.x, y: b.y - a.y };
  const s = { x: d.x - c.x, y: d.y - c.y };
  const denom = r.x * s.y - r.y * s.x;
  if (Math.abs(denom) < 1e-9) return null;
  const t = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / denom;
  const u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / denom;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: a.x + t * r.x, y: a.y + t * r.y };
}

function segmentBlockedByWalls(
  from: Pt,
  to: Pt,
  walls: readonly WallSegment[],
  ignoreWallIds: ReadonlySet<string>,
): boolean {
  for (const w of walls) {
    if (ignoreWallIds.has(w.id)) continue;
    const hit = segIntersect(from, to, w.a, w.b);
    if (!hit) continue;
    // Abaikan perpotongan tepat di ujung segmen (dinding asal/tujuan)
    const dFrom = Math.hypot(hit.x - from.x, hit.y - from.y);
    const dTo = Math.hypot(hit.x - to.x, hit.y - to.y);
    if (dFrom < 0.05 || dTo < 0.05) continue;
    return true;
  }
  return false;
}

function polygonIntersectionsAlongRay(origin: Pt, dir: Pt, maxLen: number, poly: Pt[]): number | null {
  const end = { x: origin.x + dir.x * maxLen, y: origin.y + dir.y * maxLen };
  let nearest: number | null = null;
  for (const e of polygonEdges(poly)) {
    const hit = segIntersect(origin, end, e.a, e.b);
    if (!hit) continue;
    const d = Math.hypot(hit.x - origin.x, hit.y - origin.y);
    if (nearest === null || d < nearest) nearest = d;
  }
  return nearest;
}

export function evaluateSightlinePrivacy(input: {
  rooms: readonly Room[];
  walls: readonly WallSegment[];
  openings: readonly Opening[];
  furniture?: readonly FurnitureItem[];
}): SightlineReport {
  const roomsById = new Map(input.rooms.map((r) => [r.id, r]));
  const entry =
    input.openings.find((o) => o.isEntry && isDoorOpening(o)) ??
    input.openings.find(
      (o) =>
        isDoorOpening(o) &&
        openingRoomIds(o).some((id) => {
          const r = roomsById.get(id);
          return r && (r.fungsi === "ruang_tamu" || r.fungsi === "teras");
        }),
    );
  if (!entry) return { ok: true, violations: [], penalty: 0 };
  const ends = openingEndpoints(entry, input.walls);
  const mid = openingMidpoint(entry, input.walls);
  if (!ends || !mid) return { ok: true, entryOpeningId: entry.id, violations: [], penalty: 0 };

  const attachedRooms = openingRoomIds(entry)
    .map((id) => roomsById.get(id))
    .filter((r): r is Room => Boolean(r));
  const interior =
    attachedRooms.find((r) => r.fungsi !== "teras" && r.fungsi !== "carport") ?? attachedRooms[0];
  const dir = norm({ x: ends.b.x - ends.a.x, y: ends.b.y - ends.a.y });
  let into = perp(dir.x, dir.y);
  if (interior) {
    const c = centroid(interior.polygon);
    if (into.x * (c.x - mid.x) + into.y * (c.y - mid.y) < 0) into = { x: -into.x, y: -into.y };
  }
  const start = { x: mid.x + into.x * 0.15, y: mid.y + into.y * 0.15 };
  const maxLen = 9;

  const ignore = new Set<string>();
  if (entry.wallId) ignore.add(entry.wallId);
  if (entry.wallSegment) {
    const ew = input.walls.find((w) => w.id === entry.wallId);
    if (ew) ignore.add(ew.id);
  }

  const violations: EntrySightlineViolation[] = [];
  const wallsBefore = (target: Pt, extraIgnore?: string): boolean => {
    const ig = new Set(ignore);
    if (extraIgnore) ig.add(extraIgnore);
    return segmentBlockedByWalls(start, target, input.walls, ig);
  };
  const rayBlockDistance = (): number => {
    let nearest = maxLen;
    const end = { x: start.x + into.x * maxLen, y: start.y + into.y * maxLen };
    for (const w of input.walls) {
      if (ignore.has(w.id)) continue;
      const hit = segIntersect(start, end, w.a, w.b);
      if (!hit) continue;
      const d = Math.hypot(hit.x - start.x, hit.y - start.y);
      if (d < nearest) nearest = d;
    }
    return nearest;
  };
  const wallDist = rayBlockDistance();

  for (const room of input.rooms) {
    if (room.fungsi !== "kamar_mandi") continue;
    const bathDoor = input.openings.find(
      (o) => isDoorOpening(o) && openingRoomIds(o).includes(room.id),
    );
    const target = (bathDoor && openingMidpoint(bathDoor, input.walls)) ?? centroid(room.polygon);
    const dist = Math.hypot(target.x - start.x, target.y - start.y);
    if (dist > maxLen) continue;
    const blocked = wallsBefore(target, bathDoor?.wallId);
    // Pandangan langsung menembus pintu KM tanpa bidang transisi/belokan
    if (!blocked) {
      violations.push({
        code: "ENTRY_TO_BATHROOM",
        roomId: room.id,
        description: `Garis pandang lurus dari pintu masuk ${entry.id} menembus kamar mandi ${room.name} tanpa foyer/partisi.`,
        penalty: 25,
        line: [start, target],
      });
    }
  }

  const furniture = input.furniture ?? [];
  for (const f of furniture) {
    if (!/kasur|bed/i.test(f.kind)) continue;
    const dist = Math.hypot(f.x - start.x, f.y - start.y);
    if (dist > maxLen) continue;
    if (wallsBefore({ x: f.x, y: f.y })) continue;
    // Kepala tempat tidur: ujung ranjang searah rotation; titik tengah cukup sebagai proxy aman
    violations.push({
      code: "ENTRY_TO_BED_HEAD",
      roomId: f.roomId,
      furnitureId: f.id,
      description: `Garis pandang lurus dari pintu masuk ${entry.id} langsung ke tempat tidur (${f.id}) tanpa bidang transisi.`,
      penalty: 15,
      line: [start, { x: f.x, y: f.y }],
    });
  }

  // Sinar lurus ke depan pintu menembus kamar mandi dalam jarak < dinding penghalang
  for (const room of input.rooms) {
    if (room.fungsi !== "kamar_mandi") continue;
    if (violations.some((v) => v.roomId === room.id && v.code === "ENTRY_TO_BATHROOM")) continue;
    const hitDist = polygonIntersectionsAlongRay(start, into, maxLen, room.polygon);
    if (hitDist !== null && hitDist < wallDist - 0.05) {
      violations.push({
        code: "ENTRY_TO_BATHROOM",
        roomId: room.id,
        description: `Sumbu pandangan lurus pintu masuk ${entry.id} mengenai kamar mandi ${room.name}.`,
        penalty: 25,
        line: [start, { x: start.x + into.x * hitDist, y: start.y + into.y * hitDist }],
      });
    }
  }

  const penalty = Math.min(40, violations.reduce((sum, v) => sum + v.penalty, 0));
  return { ok: violations.length === 0, entryOpeningId: entry.id, violations, penalty };
}

/* ----------------------- Termal & Terang Alami --------------------------- */

function facingFromVector(nx: number, ny: number, roadBearingDeg: number): { facingDeg: number; facing: OpeningThermalAssessment["facing"] } {
  // Konvensi: depan lahan (y=0) menghadap Utara bila roadBearingDeg=0.
  const deg = ((Math.atan2(nx, -ny) * 180) / Math.PI + roadBearingDeg + 360) % 360;
  let facing: OpeningThermalAssessment["facing"];
  if (deg >= 315 || deg < 45) facing = "U";
  else if (deg < 135) facing = "T";
  else if (deg < 225) facing = "S";
  else facing = "B";
  return { facingDeg: round2(deg), facing };
}

export function assessThermalAndDaylight(input: {
  rooms: readonly Room[];
  walls: readonly WallSegment[];
  openings: readonly Opening[];
  roadBearingDeg?: number;
}): ThermalDaylightReport {
  const roomsById = new Map(input.rooms.map((r) => [r.id, r]));
  const roadBearing = input.roadBearingDeg ?? 0;
  const result: OpeningThermalAssessment[] = [];
  let westUnshaded = 0;

  for (const o of input.openings) {
    const glass =
      o.glassAreaM2 ??
      (isWindowOpening(o)
        ? round2((o.width ?? 0.9) * (o.height ?? 1.4))
        : (o.doorKind === "sliding_glass" || o.doorKind === "folding_glass" ? round2((o.width ?? 0.9) * 2.2) : 0));
    if (glass <= 0.05) continue;
    const ends = openingEndpoints(o, input.walls);
    if (!ends) continue;
    const dir = norm({ x: ends.b.x - ends.a.x, y: ends.b.y - ends.a.y });
    let normal = perp(dir.x, dir.y);
    const roomId = openingRoomIds(o).find((id) => roomsById.has(id));
    const room = roomId ? roomsById.get(roomId) : undefined;
    if (room) {
      const mid = { x: (ends.a.x + ends.b.x) / 2, y: (ends.a.y + ends.b.y) / 2 };
      const c = centroid(room.polygon);
      if (normal.x * (c.x - mid.x) + normal.y * (c.y - mid.y) > 0) normal = { x: -normal.x, y: -normal.y };
    }
    const { facingDeg, facing } = facingFromVector(normal.x, normal.y, roadBearing);
    const isWestUnshaded = facing === "B" && glass > 2.4 && (!o.shade || o.shade === "none");
    if (isWestUnshaded) westUnshaded += 1;
    result.push({
      openingId: o.id,
      roomId,
      facingDeg,
      facing,
      glassAreaM2: round2(glass),
      westUnshaded: isWestUnshaded,
      ...(isWestUnshaded
        ? {
            recommendedShade: (room?.fungsi === "ruang_keluarga" || room?.fungsi === "ruang_tamu" ? "secondary_skin" : "overhang") as
              | "secondary_skin"
              | "overhang",
            overhangDepthM: round2(0.65 + (glass > 5 ? 0.2 : 0)),
          }
        : {}),
    });
  }

  const roomDaylight: RoomDaylight[] = [];
  for (const room of input.rooms) {
    if (!HABITABLE.has(room.fungsi)) continue;
    const area = polygonArea(room.polygon);
    let windowArea = 0;
    for (const o of input.openings) {
      if (!openingRoomIds(o).includes(room.id)) continue;
      const glass = o.glassAreaM2 ?? (isWindowOpening(o) ? (o.width ?? 0.9) * (o.height ?? 1.4) : 0);
      windowArea += glass;
    }
    const targetRatio = DAYLIGHT_TARGET[room.fungsi] ?? 0.1;
    const ratio = area > 0 ? windowArea / area : 0;
    roomDaylight.push({
      roomId: room.id,
      roomName: room.name,
      floorAreaM2: round2(area),
      windowAreaM2: round2(windowArea),
      ratio: round2(ratio * 100) / 100,
      targetRatio,
      ok: ratio + 1e-6 >= targetRatio,
    });
  }

  const totalGlass = result.reduce((sum, r) => sum + r.glassAreaM2, 0);
  const goodGlass = result.filter((r) => r.facing === "U" || r.facing === "S").reduce((sum, r) => sum + r.glassAreaM2, 0);
  const orientationScore = Math.max(0, Math.min(100, Math.round(60 + (totalGlass > 0 ? (goodGlass / totalGlass) * 40 : 0) - westUnshaded * 15)));

  return { openings: result, roomDaylight, westGlassUnshadedCount: westUnshaded, orientationScore };
}

/* ---------------------- Ventilasi Silang & Stack Effect ------------------ */

function sideBucket(opening: Opening, walls: readonly WallSegment[]): number | null {
  const ends = openingEndpoints(opening, walls);
  if (!ends) return null;
  const angle = Math.atan2(ends.b.y - ends.a.y, ends.b.x - ends.a.x);
  const deg = ((angle * 180) / Math.PI + 180) % 180;
  return Math.round(deg / 30) % 6;
}

export function simulateCrossVentilation(input: {
  rooms: readonly Room[];
  walls: readonly WallSegment[];
  openings: readonly Opening[];
}): VentilationReport {
  const rooms = input.rooms;
  const roomsById = new Map(rooms.map((r) => [r.id, r]));
  const OUTSIDE = "__OUTSIDE__";
  const edges: { from: string; to: string; openingId: string }[] = [];
  for (const o of input.openings) {
    const ids = openingRoomIds(o).filter((id) => roomsById.has(id));
    const exterior = Boolean(o.toExterior) || o.wall === "luar" || ids.length <= 1;
    if (ids.length >= 2) {
      edges.push({ from: ids[0], to: ids[1], openingId: o.id });
    } else if (ids.length === 1) {
      if (exterior) edges.push({ from: ids[0], to: OUTSIDE, openingId: o.id });
      else {
        // bukaan interior tanpa pasangan ruang: transom ke koridor/void
        edges.push({ from: ids[0], to: "koridor", openingId: o.id });
      }
    }
  }
  const nodes = [OUTSIDE, ...rooms.map((r) => r.id)];
  if (edges.some((e) => e.to === "koridor" || e.from === "koridor")) nodes.push("koridor");

  const reachOutside = (start: string, blockedRoom: string, blockedEdgeIdx: number): boolean => {
    if (start === OUTSIDE) return true;
    if (start === blockedRoom) return false;
    const adj = new Map<string, { to: string; idx: number }[]>();
    edges.forEach((e, idx) => {
      if (idx === blockedEdgeIdx) return;
      if (!adj.has(e.from)) adj.set(e.from, []);
      if (!adj.has(e.to)) adj.set(e.to, []);
      adj.get(e.from)!.push({ to: e.to, idx });
      adj.get(e.to)!.push({ to: e.from, idx });
    });
    const visited = new Set<string>([start]);
    const queue = [start];
    while (queue.length) {
      const cur = queue.shift()!;
      if (cur === OUTSIDE) return true;
      for (const nb of adj.get(cur) ?? []) {
        if (nb.to === blockedRoom) continue;
        if (visited.has(nb.to)) continue;
        visited.add(nb.to);
        queue.push(nb.to);
      }
    }
    return false;
  };

  const roomReports: RoomVentilation[] = [];
  const wetLandlocked: string[] = [];
  let habitableTotal = 0;
  let habitableOk = 0;

  for (const room of rooms) {
    const own = input.openings.filter((o) => openingRoomIds(o).includes(room.id));
    const ownEdges = edges
      .map((e, idx) => ({ e, idx }))
      .filter(({ e }) => e.from === room.id || e.to === room.id);
    const exteriorEdges = ownEdges.filter(({ e }) => e.to === OUTSIDE || e.from === OUTSIDE);
    const buckets = new Set<number>();
    for (const o of own) {
      const b = sideBucket(o, input.walls);
      if (b !== null) buckets.add(b);
    }
    let crossOk = false;
    for (let i = 0; i < ownEdges.length && !crossOk; i++) {
      for (let j = i + 1; j < ownEdges.length && !crossOk; j++) {
        const a = ownEdges[i];
        const b = ownEdges[j];
        if (a.e.openingId === b.e.openingId) continue;
        const oa = input.openings.find((o) => o.id === a.e.openingId);
        const ob = input.openings.find((o) => o.id === b.e.openingId);
        if (!oa || !ob) continue;
        const ba = sideBucket(oa, input.walls);
        const bb = sideBucket(ob, input.walls);
        if (ba === null || bb === null || ba === bb) continue;
        const farA = a.e.from === room.id ? a.e.to : a.e.from;
        const farB = b.e.from === room.id ? b.e.to : b.e.from;
        if (farA === room.id || farB === room.id) continue;
        if (reachOutside(farA, room.id, a.idx) && reachOutside(farB, room.id, b.idx)) {
          crossOk = true;
        }
      }
    }
    const isHabitable = HABITABLE.has(room.fungsi);
    if (isHabitable) {
      habitableTotal += 1;
      if (crossOk) habitableOk += 1;
    }
    const hasExterior = exteriorEdges.length > 0 || own.some((o) => o.toExterior || o.wall === "luar");
    const wet = room.fungsi === "kamar_mandi" || room.fungsi === "dapur";
    const needsExhaust = wet && !hasExterior;
    if (needsExhaust) wetLandlocked.push(room.id);
    roomReports.push({
      roomId: room.id,
      roomName: room.name,
      openings: own.map((o) => o.id),
      exteriorOpenings: exteriorEdges.length,
      distinctSides: buckets.size,
      crossVentilationOk: isHabitable ? crossOk : ownEdges.length > 0 || !wet,
      needsExhaust,
      ...(needsExhaust ? { reason: "Ruangan basah terkunci di tengah (landlocked) — wajib exhaust fan + ducting plafon" } : {}),
    });
  }

  // Stack effect: 2 lantai + tangga/void + bukaan luar di lantai atas
  const levels = new Set(rooms.map((r) => r.level));
  const applicable = levels.size >= 2;
  const stairRooms = rooms.filter((r) => r.fungsi === "tangga" || /void|tangga/i.test(r.name));
  let stackOk = false;
  const stackPath: string[] = [];
  if (applicable && stairRooms.length > 0) {
    const lower = stairRooms.find((r) => r.level === Math.min(...levels));
    if (lower) {
      stackPath.push(lower.id);
      const lowerOpenings = input.openings.filter((o) => openingRoomIds(o).includes(lower.id));
      const upperVent = input.openings.find((o) => {
        if (!(o.toExterior || o.wall === "luar")) return false;
        const ids = openingRoomIds(o);
        for (const id of ids) {
          const r = roomsById.get(id);
          if (r && r.level > lower.level) return true;
        }
        return false;
      });
      if (lowerOpenings.length > 0 && upperVent) {
        stackOk = true;
        const upperRoom = openingRoomIds(upperVent)
          .map((id) => roomsById.get(id))
          .find((r) => r && r.level > lower.level);
        if (upperRoom) stackPath.push(upperRoom.id);
        stackPath.push(OUTSIDE);
      }
    }
  }

  return {
    rooms: roomReports,
    graph: { nodes, edges },
    stackEffect: { applicable, ok: stackOk, path: stackPath },
    wetRoomsLandlocked: wetLandlocked,
    crossVentilationScore: habitableTotal > 0 ? Math.round((habitableOk / habitableTotal) * 100) : 0,
  };
}

/* -------------------------- Wet-Wall Clustering -------------------------- */

/** Bonus wet-wall: KM/dapur berbagi dinding basah (back-to-back) & sejajar vertikal antar lantai. */
export function computeWetClusteringScore(rooms: readonly Room[]): number {
  const wet = rooms.filter((r) => r.fungsi === "kamar_mandi" || r.fungsi === "dapur" || r.wet);
  if (wet.length <= 1) return 60;
  let score = 40;
  for (let i = 0; i < wet.length; i++) {
    for (let j = i + 1; j < wet.length; j++) {
      const a = wet[i];
      const b = wet[j];
      // berbagi tepi (toleransi 8 cm) pada lantai yang sama
      if (a.level === b.level) {
        let shared = 0;
        for (const ea of polygonEdges(a.polygon)) {
          for (const eb of polygonEdges(b.polygon)) {
            const midA = { x: (ea.a.x + ea.b.x) / 2, y: (ea.a.y + ea.b.y) / 2 };
            const onB = Math.abs(Math.hypot(eb.b.x - eb.a.x, eb.b.y - eb.a.y)) > 0.2 &&
              pointOnSegment(midA, eb.a, eb.b, 0.08) &&
              Math.abs(Math.atan2(ea.b.y - ea.a.y, ea.b.x - ea.a.x) - Math.atan2(eb.b.y - eb.a.y, eb.b.x - eb.a.x)) < 0.15;
            if (onB) shared += Math.hypot(ea.b.x - ea.a.x, ea.b.y - ea.a.y) * 0.5;
          }
        }
        if (shared >= 0.8) score += 20;
      } else {
        // sejajar vertikal (overlap area >= 1 m²) → vertical plumbing shaft
        const ba = boundingBox(a.polygon);
        const bb = boundingBox(b.polygon);
        const ox = Math.max(0, Math.min(ba.x + ba.w, bb.x + bb.w) - Math.max(ba.x, bb.x));
        const oy = Math.max(0, Math.min(ba.y + ba.h, bb.y + bb.h) - Math.max(ba.y, bb.y));
        if (ox * oy >= 1) score += 22;
      }
    }
  }
  return Math.max(0, Math.min(100, score));
}

function pointOnSegment(p: Pt, a: Pt, b: Pt, tol: number): boolean {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const len2 = abx * abx + aby * aby;
  if (len2 < 1e-9) return false;
  const t = ((p.x - a.x) * abx + (p.y - a.y) * aby) / len2;
  if (t < 0.05 || t > 0.95) return false;
  const qx = a.x + t * abx;
  const qy = a.y + t * aby;
  return Math.hypot(p.x - qx, p.y - qy) <= tol;
}

/* ------------------------- Analisis Bioiklim Utama ----------------------- */

export function analyzeBioclimatic(input: {
  rooms: readonly Room[];
  walls: readonly WallSegment[];
  openings: readonly Opening[];
  furniture?: readonly FurnitureItem[];
  levels?: readonly { index: number }[];
  roadBearingDeg?: number;
}): { report: BioclimaticReport; openings: Opening[]; doorChecks: DoorSwingCheck[] } {
  const smart = designSmartOpenings({
    rooms: input.rooms,
    walls: input.walls,
    openings: input.openings,
    furniture: input.furniture,
  });
  const sightline = evaluateSightlinePrivacy({
    rooms: input.rooms,
    walls: input.walls,
    openings: smart.openings,
    furniture: input.furniture,
  });
  const thermal = assessThermalAndDaylight({
    rooms: input.rooms,
    walls: input.walls,
    openings: smart.openings,
    roadBearingDeg: input.roadBearingDeg,
  });
  const ventilation = simulateCrossVentilation({
    rooms: input.rooms,
    walls: input.walls,
    openings: smart.openings,
  });

  const wetClustering = computeWetClusteringScore(input.rooms);
  const daylightOk = thermal.roomDaylight.length
    ? thermal.roomDaylight.filter((d) => d.ok).length / thermal.roomDaylight.length
    : 1;
  const daylight = Math.round(daylightOk * 100);
  const crossVentilation = ventilation.crossVentilationScore;
  const thermalOrientation = thermal.orientationScore;
  const privacy = Math.max(0, 100 - sightline.penalty * 2.5 - (smart.doorChecks.filter((d) => !d.internalClear).length * 8));
  const total = Math.round(
    crossVentilation * 0.3 +
      daylight * 0.2 +
      thermalOrientation * 0.2 +
      privacy * 0.2 +
      wetClustering * 0.1,
  );

  const recommendations: string[] = [];
  if (sightline.violations.length) {
    recommendations.push("Tambahkan foyer/partisi/belokan agar pintu utama tidak langsung melihat pintu KM atau tempat tidur.");
  }
  if (thermal.westGlassUnshadedCount > 0) {
    recommendations.push("Pasang overhang/kanopi/secondary skin pada bukaan kaca lebar menghadap Barat.");
  }
  for (const d of thermal.roomDaylight.filter((r) => !r.ok)) {
    recommendations.push(
      `Rasio terang alami ${d.roomName} ${(d.ratio * 100).toFixed(0)}% < target ${(d.targetRatio * 100).toFixed(0)}% — tambah/perlebar jendela.`,
    );
  }
  if (ventilation.wetRoomsLandlocked.length) {
    recommendations.push("KM/dapur landlocked terdeteksi — sistem MEP otomatis menambah exhaust fan + ducting plafon.");
  }
  if (ventilation.stackEffect.applicable && !ventilation.stackEffect.ok) {
    recommendations.push("Aktifkan stack-effect: bukaan tangga/void ke lantai atas + clerestory atap.");
  }

  return {
    report: {
      sightline,
      thermal,
      ventilation,
      doorChecks: smart.doorChecks,
      score: {
        total,
        crossVentilation,
        daylight,
        thermalOrientation,
        privacy,
        wetClustering,
      },
      recommendations,
    },
    openings: smart.openings,
    doorChecks: smart.doorChecks,
  };
}
