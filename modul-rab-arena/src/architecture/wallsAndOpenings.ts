import type {
  FurnitureItem,
  Level,
  Opening,
  Pt,
  Room,
  RoomFunction,
  WallSegment,
} from "../data/types";
import {
  boundingBox,
  ensureCCW,
  overlapAreaConcave,
  pointInPolygon,
  polygonArea,
  rectToPolygon,
  round2,
  sharedEdges,
  type Polygon,
} from "../geometry/polygon";
import { ARCHITECTURAL_STANDARDS, EVALUATE_THRESHOLDS } from "./standards";

export interface SetbacksConfig {
  front?: number;
  left?: number;
  right?: number;
  back?: number;
}

export interface ExtractWallsOptions {
  interiorThicknessM?: number;
  exteriorThicknessM?: number;
  minWallLengthM?: number;
  setbacks?: SetbacksConfig;
}

export interface PlaceOpeningsOptions extends ExtractWallsOptions {
  furniture?: readonly FurnitureItem[];
  cornerClearanceM?: number;
}

export interface DoorSwingGeometry {
  hinge: Pt;
  latchEnd: Pt;
  leafTip: Pt;
  arcSweepFlag: 0 | 1;
  normal: Pt;
  swingPolygon: Polygon;
}

const DEFAULT_CORNER_CLEARANCE_M = 0.15;
const HUB_TRANSIT_SET = new Set<RoomFunction>(["teras", "ruang_tamu", "ruang_keluarga", "koridor", "tangga"]);
const BEDROOM_SET = new Set<RoomFunction>(["kamar_utama", "kamar_tidur"]);

function isDoorOpening(op: Pick<Opening, "type" | "kind">): boolean {
  return op.type === "pintu" || op.type === "pintu_geser" || op.kind === "pintu" || op.kind === "door";
}

function pointOnSegmentDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-9) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function isNeighborSide(a: Pt, b: Pt, fpBox: { x: number; y: number; w: number; h: number }, setbacks?: SetbacksConfig): boolean {
  if (!setbacks) return false;
  const tol = 0.08;
  const leftSb = setbacks.left ?? 0;
  const rightSb = setbacks.right ?? 0;
  const backSb = setbacks.back ?? 0;
  if (Math.abs(a.x - fpBox.x) <= tol && Math.abs(b.x - fpBox.x) <= tol && leftSb < 1.5) return true;
  if (Math.abs(a.x - (fpBox.x + fpBox.w)) <= tol && Math.abs(b.x - (fpBox.x + fpBox.w)) <= tol && rightSb < 1.5) return true;
  if (Math.abs(a.y - (fpBox.y + fpBox.h)) <= tol && Math.abs(b.y - (fpBox.y + fpBox.h)) <= tol && backSb < 1.5) return true;
  return false;
}

/**
 * Ekstrak daftar `WallSegment` terpadu (eksterior & interior) per lantai dari poligon ruangan & footprint.
 */
export function extractWallSegments(
  rooms: readonly Room[],
  levels: readonly Level[],
  options: ExtractWallsOptions = {},
): WallSegment[] {
  const extThick = options.exteriorThicknessM ?? 0.15;
  const intThick = options.interiorThicknessM ?? 0.12;
  const minLen = options.minWallLengthM ?? 0.25;
  const walls: WallSegment[] = [];

  for (const lv of levels) {
    const lvRooms = rooms.filter((r) => (r.level ?? 0) === lv.index);
    const fp = lv.footprint.points;
    const fpBox = boundingBox(fp);

    // 1. Dinding luar tiap ruangan
    if (fp.length >= 3) {
      for (const r of lvRooms) {
        const edges = sharedEdges(r.polygon, fp);
        edges.forEach((edge, idx) => {
          if (edge.length < minLen) return;
          walls.push({
            id: `w-L${lv.index}-ext-${r.id}-${idx}`,
            level: lv.index,
            a: { x: round2(edge.a.x), y: round2(edge.a.y) },
            b: { x: round2(edge.b.x), y: round2(edge.b.y) },
            length: round2(edge.length),
            thickness: extThick,
            kind: "exterior",
            roomIds: [r.id],
            neighborBoundary: isNeighborSide(edge.a, edge.b, fpBox, options.setbacks),
          });
        });
      }
    }

    // 2. Dinding interior bersama antar ruangan
    for (let i = 0; i < lvRooms.length; i++) {
      for (let j = i + 1; j < lvRooms.length; j++) {
        const ra = lvRooms[i];
        const rb = lvRooms[j];
        const pairIds = ra.id < rb.id ? [ra.id, rb.id] : [rb.id, ra.id];
        const edges = sharedEdges(ra.polygon, rb.polygon);
        edges.forEach((edge, idx) => {
          if (edge.length < minLen) return;
          walls.push({
            id: `w-L${lv.index}-int-${pairIds[0]}-${pairIds[1]}-${idx}`,
            level: lv.index,
            a: { x: round2(edge.a.x), y: round2(edge.a.y) },
            b: { x: round2(edge.b.x), y: round2(edge.b.y) },
            length: round2(edge.length),
            thickness: intThick,
            kind: "interior",
            roomIds: pairIds,
          });
        });
      }
    }
  }

  return walls;
}

/**
 * Hitung koordinat ruas bukaan di sepanjang `wall` mulai dari `offsetM` dengan lebar `width`.
 */
export function resolveOpeningSegment(
  wall: WallSegment,
  offsetM: number,
  width: number,
): { x1: number; y1: number; x2: number; y2: number; width: number; offsetM: number } {
  const len = Math.max(0.05, Math.hypot(wall.b.x - wall.a.x, wall.b.y - wall.a.y));
  const actualW = round2(Math.min(width, len));
  const safeOffset = round2(Math.max(0, Math.min(len - actualW, offsetM)));
  const t0 = safeOffset / len;
  const t1 = (safeOffset + actualW) / len;
  return {
    x1: round2(wall.a.x + (wall.b.x - wall.a.x) * t0),
    y1: round2(wall.a.y + (wall.b.y - wall.a.y) * t0),
    x2: round2(wall.a.x + (wall.b.x - wall.a.x) * t1),
    y2: round2(wall.a.y + (wall.b.y - wall.a.y) * t1),
    width: actualW,
    offsetM: safeOffset,
  };
}

/**
 * Geser bukaan sepanjang ruas dindingnya sambil menjaga clearance sudut ≥ `cornerClearance` (default 0,15 m).
 */
export function slideOpeningOnWall(
  opening: Opening,
  wall: WallSegment,
  nextOffsetM: number,
  cornerClearance = DEFAULT_CORNER_CLEARANCE_M,
): Opening | null {
  const w = Math.max(0.4, opening.width);
  if (wall.length + 1e-6 < w) return null;
  const effClearance = wall.length >= w + cornerClearance * 2 ? cornerClearance : Math.max(0, (wall.length - w) / 2);
  const clampedOffset = Math.max(effClearance, Math.min(wall.length - w - effClearance, nextOffsetM));
  const seg = resolveOpeningSegment(wall, clampedOffset, w);
  return {
    ...opening,
    wallId: wall.id,
    offsetM: seg.offsetM,
    wallSegment: { x1: seg.x1, y1: seg.y1, x2: seg.x2, y2: seg.y2 },
    a: { x: seg.x1, y: seg.y1 },
    b: { x: seg.x2, y: seg.y2 },
  };
}

/**
 * Hitung geometri ayunan pintu 90° secara tunggal untuk validator, solver bukaan, furnitur, & renderer SVG.
 */
export function computeDoorSwingGeometry(
  opening: Pick<Opening, "type" | "kind" | "width" | "swing" | "hingeEnd" | "swingRoomId" | "roomIds" | "roomId" | "wallSegment">,
  rooms: readonly Room[],
): DoorSwingGeometry | null {
  if (!opening.wallSegment || !isDoorOpening(opening)) return null;
  if (opening.type === "pintu_geser" || opening.swing === "none") return null;

  const { x1, y1, x2, y2 } = opening.wallSegment;
  const rawDx = x2 - x1;
  const rawDy = y2 - y1;
  const segLen = Math.hypot(rawDx, rawDy);
  if (segLen < 0.2) return null;

  const fromEnd = opening.hingeEnd === "end";
  const hinge: Pt = fromEnd ? { x: x2, y: y2 } : { x: x1, y: y1 };
  const latchEnd: Pt = fromEnd ? { x: x1, y: y1 } : { x: x2, y: y2 };
  const ux = (latchEnd.x - hinge.x) / segLen;
  const uy = (latchEnd.y - hinge.y) / segLen;

  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const n1: Pt = { x: -uy, y: ux };
  const n2: Pt = { x: uy, y: -ux };

  const targetId = opening.swingRoomId ?? opening.roomIds?.[0] ?? opening.roomId ?? "";
  const targetRoom = rooms.find((r) => r.id === targetId);
  const inward: Pt =
    targetRoom && pointInPolygon({ x: mx + n1.x * 0.25, y: my + n1.y * 0.25 }, targetRoom.polygon)
      ? n1
      : targetRoom && pointInPolygon({ x: mx + n2.x * 0.25, y: my + n2.y * 0.25 }, targetRoom.polygon)
        ? n2
        : n1;

  const flipOut = !opening.swingRoomId && opening.swing === "out";
  const nx = flipOut ? -inward.x : inward.x;
  const ny = flipOut ? -inward.y : inward.y;

  const steps = 10;
  const pts: Pt[] = [hinge];
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * (Math.PI / 2);
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    pts.push({
      x: round2(hinge.x + segLen * (ux * c + nx * s)),
      y: round2(hinge.y + segLen * (uy * c + ny * s)),
    });
  }
  const leafTip = pts[pts.length - 1];
  const cross = ux * ny - uy * nx;
  const arcSweepFlag: 0 | 1 = cross > 0 ? 1 : 0;

  return {
    hinge,
    latchEnd,
    leafTip,
    arcSweepFlag,
    normal: { x: nx, y: ny },
    swingPolygon: ensureCCW(pts),
  };
}

export function computeDoorSwingPolygon(
  opening: Pick<Opening, "type" | "kind" | "width" | "swing" | "hingeEnd" | "swingRoomId" | "roomIds" | "roomId" | "wallSegment">,
  rooms: readonly Room[],
): Polygon | null {
  return computeDoorSwingGeometry(opening, rooms)?.swingPolygon ?? null;
}

/** Cari dinding induk milik sebuah bukaan (lewat `wallId` atau pencocokan segmen). */
export function findHostWallForOpening(
  opening: Opening,
  walls: readonly WallSegment[],
): WallSegment | null {
  if (opening.wallId) {
    const byId = walls.find((w) => w.id === opening.wallId);
    if (byId) return byId;
  }
  const seg = opening.wallSegment;
  if (!seg) return null;
  const lv = opening.level ?? 0;
  const ids = new Set(opening.roomIds ?? (opening.roomId ? [opening.roomId] : []));
  for (const w of walls) {
    if (w.level !== lv) continue;
    if (ids.size > 0 && !w.roomIds.some((id) => ids.has(id))) continue;
    if (
      pointOnSegmentDist({ x: seg.x1, y: seg.y1 }, w.a, w.b) <= 0.08 &&
      pointOnSegmentDist({ x: seg.x2, y: seg.y2 }, w.a, w.b) <= 0.08
    ) {
      return w;
    }
  }
  return null;
}

function intervalsOverlap(a0: number, a1: number, b0: number, b1: number, gap = 0.12): boolean {
  return a0 < b1 + gap && a1 + gap > b0;
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function targetDoorWidths(a: Room, b: Room | null): { ideal: number; min: number } {
  if (b === null || a.fungsi === "teras" || b.fungsi === "teras") {
    return { ideal: 0.9, min: 0.85 };
  }
  if (a.fungsi === "kamar_mandi" || b.fungsi === "kamar_mandi" || a.fungsi === "cuci" || b.fungsi === "cuci") {
    return { ideal: 0.75, min: 0.7 };
  }
  return { ideal: 0.85, min: 0.8 };
}

function swingRoomPreference(roomA: Room, roomB: Room): Room[] {
  // Utamakan pintu mengayun ke dalam ruang tujuan (kamar tidur/KM/ruang tertutup) alih-alih ke koridor sempit
  const scoreTarget = (r: Room) => {
    if (r.fungsi === "koridor" || r.fungsi === "tangga") return -50;
    if (r.fungsi === "kamar_mandi") return polygonArea(r.polygon) >= 2.8 ? 15 : -10;
    if (BEDROOM_SET.has(r.fungsi)) return 30;
    return 10;
  };
  return scoreTarget(roomA) >= scoreTarget(roomB) ? [roomA, roomB] : [roomB, roomA];
}

/**
 * Penempat bukaan terikat dinding (`WallSegment`) dengan pengecekan tabrakan ayunan pintu 90°,
 * jarak ke sudut dinding ≥ 0,15 m, serta kecukupan jendela eksterior ≥ 10% & ventilasi silang.
 */
export function placeArchitecturalOpenings(
  rooms: readonly Room[],
  levels: readonly Level[],
  options: PlaceOpeningsOptions = {},
): { walls: WallSegment[]; openings: Opening[] } {
  const walls = extractWallSegments(rooms, levels, options);
  const cornerClearance = options.cornerClearanceM ?? DEFAULT_CORNER_CLEARANCE_M;
  const furniture = options.furniture ?? [];
  const openings: Opening[] = [];
  let opCounter = 0;

  const occupiedByWall = new Map<string, Array<{ start: number; end: number }>>();
  const markOccupied = (wallId: string, start: number, end: number) => {
    const arr = occupiedByWall.get(wallId) ?? [];
    arr.push({ start, end });
    occupiedByWall.set(wallId, arr);
  };
  const isWallIntervalFree = (wallId: string, start: number, end: number, gap = 0.14): boolean => {
    const arr = occupiedByWall.get(wallId) ?? [];
    return arr.every((iv) => !intervalsOverlap(start, end, iv.start, iv.end, gap));
  };
  const findFreeWallOffset = (
    wallId: string,
    spanW: number,
    wallLen: number,
    cornerClr: number,
    gap = 0.12,
  ): number | null => {
    if (wallLen + 1e-6 < spanW) return null;
    const clr = wallLen >= spanW + cornerClr * 2 ? cornerClr : Math.max(0, (wallLen - spanW) / 2);
    const minOff = round2(clr);
    const maxOff = round2(Math.max(minOff, wallLen - spanW - clr));
    const midOff = round2((minOff + maxOff) / 2);
    const tryList: number[] = [midOff, minOff, maxOff];
    for (let off = minOff + 0.15; off < maxOff - 0.04; off += 0.15) {
      const rOff = round2(off);
      if (!tryList.some((x) => Math.abs(x - rOff) < 0.02)) tryList.push(rOff);
    }
    for (const off of tryList) {
      if (isWallIntervalFree(wallId, off, off + spanW, gap)) return off;
    }
    return null;
  };

  for (const lv of levels) {
    const lvRooms = rooms.filter((r) => (r.level ?? 0) === lv.index);
    const lvWalls = walls.filter((w) => w.level === lv.index);
    const lvFurniture = furniture.filter((f) => (f.level ?? 0) === lv.index);
    const fp = lv.footprint.points;
    const fpBox = boundingBox(fp);
    const roomById = new Map(lvRooms.map((r) => [r.id, r]));

    type BoxRect = { x: number; y: number; w: number; h: number };
    const placedSwings: Array<{ poly: Polygon; box: BoxRect }> = [];
    const linkedPairs = new Set<string>();
    const connected = new Set<string>();

    const bboxOverlap = (a: BoxRect, b: BoxRect): boolean =>
      a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

    const isAxisAlignedRect = (poly: Polygon): boolean => {
      if (poly.length !== 4) return false;
      const box = boundingBox(poly);
      const area = box.w * box.h;
      return area > 0 && Math.abs(polygonArea(poly) - area) < 0.02;
    };

    const roomRectMeta = new Map<string, { box: BoxRect; isRect: boolean }>();
    for (const r of lvRooms) {
      roomRectMeta.set(r.id, { box: boundingBox(r.polygon), isRect: isAxisAlignedRect(r.polygon) });
    }

    const furnBoxesByRoom = new Map<string, Array<{ poly: Polygon; box: BoxRect }>>();
    for (const f of lvFurniture) {
      const fPoly = rectToPolygon({ x: f.x, y: f.y, w: f.w, h: f.d });
      const arr = furnBoxesByRoom.get(f.roomId) ?? [];
      arr.push({ poly: fPoly, box: { x: f.x, y: f.y, w: f.w, h: f.d } });
      furnBoxesByRoom.set(f.roomId, arr);
    }

    const checkSwingClear = (
      swingPoly: Polygon,
      targetRoom: Room,
    ): { ok: boolean; score: number } => {
      const sBox = boundingBox(swingPoly);
      if (sBox.w * sBox.h < 0.05) return { ok: false, score: -1000 };
      const rMeta = roomRectMeta.get(targetRoom.id);
      if (rMeta) {
        if (!bboxOverlap(sBox, rMeta.box)) return { ok: false, score: -500 };
        const eps = 0.015;
        const fullyInBox =
          sBox.x >= rMeta.box.x - eps &&
          sBox.x + sBox.w <= rMeta.box.x + rMeta.box.w + eps &&
          sBox.y >= rMeta.box.y - eps &&
          sBox.y + sBox.h <= rMeta.box.y + rMeta.box.h + eps;
        if (rMeta.isRect) {
          if (!fullyInBox) {
            const area = polygonArea(swingPoly);
            const inside = overlapAreaConcave(swingPoly, targetRoom.polygon);
            if (area - inside > 0.04) return { ok: false, score: -500 };
          }
        } else {
          const area = polygonArea(swingPoly);
          if (area < 0.05) return { ok: false, score: -1000 };
          const inside = overlapAreaConcave(swingPoly, targetRoom.polygon);
          if (area - inside > 0.04) return { ok: false, score: -500 };
        }
      }
      for (const other of placedSwings) {
        if (!bboxOverlap(sBox, other.box)) continue;
        if (overlapAreaConcave(swingPoly, other.poly) > 0.01) {
          return { ok: false, score: -500 };
        }
      }
      const roomFurn = furnBoxesByRoom.get(targetRoom.id);
      if (roomFurn) {
        for (const f of roomFurn) {
          if (!bboxOverlap(sBox, f.box)) continue;
          if (overlapAreaConcave(swingPoly, f.poly) > 0.01) {
            return { ok: false, score: -400 };
          }
        }
      }
      return { ok: true, score: 100 };
    };

    const tryPlaceDoorOnWalls = (
      ra: Room,
      rb: Room | null,
      candidateWalls: WallSegment[],
      opts: { isEntry?: boolean; toExterior?: boolean } = {},
    ): Opening | null => {
      const { ideal, min } = targetDoorWidths(ra, rb);
      const wallsSorted = [...candidateWalls].sort((x, y) => y.length - x.length);
      const swingTargets = rb ? swingRoomPreference(ra, rb) : [ra];

      // Fase 1: cari posisi pintu ayun dengan clearance sudut >= 0.15 m dan 0 tabrakan
      let bestSwingCandidate: {
        wall: WallSegment;
        offsetM: number;
        width: number;
        hingeEnd: "start" | "end";
        swingRoom: Room;
        seg: { x1: number; y1: number; x2: number; y2: number };
        swingPoly: Polygon;
        rank: number;
      } | null = null;

      wallLoop: for (const w of wallsSorted) {
        for (const tryWidth of [ideal, min]) {
          const clearance = w.length >= tryWidth + cornerClearance * 2 ? cornerClearance : Math.max(0, (w.length - tryWidth) / 2);
          if (w.length + 1e-6 < tryWidth) continue;
          const minOff = round2(clearance);
          const maxOff = round2(Math.max(minOff, w.length - tryWidth - clearance));
          const midOff = round2((minOff + maxOff) / 2);
          const offsets: number[] = [];
          const pushUniqueOff = (v: number) => {
            if (!offsets.some((x) => Math.abs(x - v) < 0.02)) offsets.push(v);
          };
          pushUniqueOff(minOff);
          pushUniqueOff(maxOff);
          pushUniqueOff(midOff);
          for (let off = minOff + 0.25; off < maxOff - 0.05; off += 0.25) {
            pushUniqueOff(round2(off));
          }

          for (const offsetM of offsets) {
            if (!isWallIntervalFree(w.id, offsetM, offsetM + tryWidth)) continue;
            const seg = resolveOpeningSegment(w, offsetM, tryWidth);
            for (let tIdx = 0; tIdx < swingTargets.length; tIdx++) {
              const swingRoom = swingTargets[tIdx];
              const singleRoomList = [swingRoom];
              for (const hingeEnd of ["start", "end"] as const) {
                const tempOp: Opening = {
                  id: "tmp",
                  width: seg.width,
                  type: "pintu",
                  kind: "pintu",
                  roomIds: rb ? [ra.id, rb.id] : [ra.id],
                  swingRoomId: swingRoom.id,
                  hingeEnd,
                  swing: "in",
                  wallSegment: { x1: seg.x1, y1: seg.y1, x2: seg.x2, y2: seg.y2 },
                };
                const geom = computeDoorSwingGeometry(tempOp, singleRoomList);
                if (!geom) continue;
                const chk = checkSwingClear(geom.swingPolygon, swingRoom);
                if (!chk.ok) continue;
                const cornerBonus = Math.min(offsetM, w.length - (offsetM + seg.width)) >= cornerClearance - 1e-3 ? 50 : 0;
                const widthBonus = tryWidth === ideal ? 20 : 0;
                const targetBonus = tIdx === 0 ? 15 : 0;
                const rank = chk.score + cornerBonus + widthBonus + targetBonus + w.length;
                if (!bestSwingCandidate || rank > bestSwingCandidate.rank) {
                  bestSwingCandidate = {
                    wall: w,
                    offsetM: seg.offsetM,
                    width: seg.width,
                    hingeEnd,
                    swingRoom,
                    seg,
                    swingPoly: geom.swingPolygon,
                    rank,
                  };
                  if (cornerBonus === 50 && widthBonus === 20 && targetBonus === 15) {
                    break wallLoop;
                  }
                }
              }
            }
          }
        }
      }

      if (bestSwingCandidate) {
        opCounter++;
        const op: Opening = {
          id: `op-${lv.index}-${opCounter}`,
          type: "pintu",
          kind: "pintu",
          level: lv.index,
          roomIds: rb ? [bestSwingCandidate.swingRoom.id, (bestSwingCandidate.swingRoom.id === ra.id && rb ? rb.id : ra.id)] : [ra.id],
          wallId: bestSwingCandidate.wall.id,
          offsetM: bestSwingCandidate.offsetM,
          hingeEnd: bestSwingCandidate.hingeEnd,
          swingRoomId: bestSwingCandidate.swingRoom.id,
          wallSegment: {
            x1: bestSwingCandidate.seg.x1,
            y1: bestSwingCandidate.seg.y1,
            x2: bestSwingCandidate.seg.x2,
            y2: bestSwingCandidate.seg.y2,
          },
          width: bestSwingCandidate.width,
          height: 2.0,
          swing: "in",
          ...(opts.toExterior ? { toExterior: true } : {}),
          ...(opts.isEntry ? { isEntry: true } : {}),
          a: { x: bestSwingCandidate.seg.x1, y: bestSwingCandidate.seg.y1 },
          b: { x: bestSwingCandidate.seg.x2, y: bestSwingCandidate.seg.y2 },
        };
        if (rb && op.roomIds && op.roomIds[0] === op.roomIds[1]) {
          op.roomIds = [ra.id, rb.id];
        }
        markOccupied(bestSwingCandidate.wall.id, bestSwingCandidate.offsetM, bestSwingCandidate.offsetM + bestSwingCandidate.width);
        placedSwings.push({ poly: bestSwingCandidate.swingPoly, box: boundingBox(bestSwingCandidate.swingPoly) });
        openings.push(op);
        return op;
      }

      // Fase 2: fallback deterministik ke pintu geser (0 ayunan = 0 tabrakan) di dinding yang cukup
      for (const w of wallsSorted) {
        const rawWidths = [ideal, min, Math.min(min, w.length)];
        const orderedWidths = [
          ...rawWidths.filter((tw) => w.length + 1e-6 >= tw + cornerClearance * 2),
          ...rawWidths.filter((tw) => w.length + 1e-6 < tw + cornerClearance * 2),
        ];
        for (const tryWidth of orderedWidths) {
          if (tryWidth < 0.65 || w.length + 1e-6 < tryWidth) continue;
          const offsetM = findFreeWallOffset(w.id, tryWidth, w.length, cornerClearance, 0.12);
          if (offsetM === null) continue;
          const seg = resolveOpeningSegment(w, offsetM, tryWidth);
          opCounter++;
          const op: Opening = {
            id: `op-${lv.index}-${opCounter}`,
            type: "pintu_geser",
            kind: "pintu",
            level: lv.index,
            roomIds: rb ? [ra.id, rb.id] : [ra.id],
            wallId: w.id,
            offsetM: seg.offsetM,
            hingeEnd: "start",
            wallSegment: { x1: seg.x1, y1: seg.y1, x2: seg.x2, y2: seg.y2 },
            width: seg.width,
            height: 2.0,
            swing: "none",
            ...(opts.toExterior ? { toExterior: true } : {}),
            ...(opts.isEntry ? { isEntry: true } : {}),
            a: { x: seg.x1, y: seg.y1 },
            b: { x: seg.x2, y: seg.y2 },
          };
          markOccupied(w.id, seg.offsetM, seg.offsetM + seg.width);
          openings.push(op);
          return op;
        }
      }

      return null;
    };

    // 1. Pintu masuk utama L0 atau pangkal tangga L2+
    if (lv.index === 0) {
      const teras = lvRooms.find((r) => r.fungsi === "teras");
      const tamu = lvRooms.find((r) => r.fungsi === "ruang_tamu");
      const entryRoom = teras ?? tamu ?? lvRooms[0];
      if (entryRoom) {
        connected.add(entryRoom.id);
        const extWalls = lvWalls.filter((w) => w.kind === "exterior" && w.roomIds[0] === entryRoom.id);
        const frontWalls = extWalls.filter(
          (w) => Math.abs(w.a.y - fpBox.y) < 0.08 && Math.abs(w.b.y - fpBox.y) < 0.08,
        );
        const entryCandidates = frontWalls.length ? frontWalls : extWalls;
        tryPlaceDoorOnWalls(entryRoom, null, entryCandidates, { isEntry: true, toExterior: true });
      }
    } else {
      for (const st of lvRooms.filter((r) => r.fungsi === "tangga")) {
        connected.add(st.id);
      }
    }

    // 2. Spanning tree konektivitas tanpa melewati kamar tidur / KM / dapur
    const hasDedicatedHub = lvRooms.some((r) => r.fungsi === "koridor" || r.fungsi === "ruang_keluarga");
    const canTransit = (r: Room, allowDiningAndKitchen: boolean): boolean => {
      if (HUB_TRANSIT_SET.has(r.fungsi)) return true;
      if (r.fungsi === "ruang_makan") return !hasDedicatedHub || allowDiningAndKitchen;
      if (allowDiningAndKitchen && r.fungsi === "dapur") return true;
      return false;
    };

    const findPairWalls = (aId: string, bId: string) =>
      lvWalls.filter(
        (w) =>
          w.kind === "interior" &&
          ((w.roomIds[0] === aId && w.roomIds[1] === bId) || (w.roomIds[0] === bId && w.roomIds[1] === aId)),
      );

    const connectStep = (allowDiningAndKitchen: boolean) => {
      let progressed = true;
      while (progressed) {
        progressed = false;
        const candidates: Array<{ from: Room; to: Room; walls: WallSegment[]; priority: number }> = [];

        for (const aId of connected) {
          const a = roomById.get(aId);
          if (!a || !canTransit(a, allowDiningAndKitchen)) continue;
          for (const b of lvRooms) {
            if (connected.has(b.id)) continue;
            if (b.fungsi === "carport" && lv.index === 0) continue;
            const pairWalls = findPairWalls(a.id, b.id).filter((w) => w.length >= 0.65);
            if (pairWalls.length === 0) continue;

            const maxLen = Math.max(...pairWalls.map((w) => w.length));
            let prio = maxLen + (maxLen >= 1.15 ? 80 : maxLen >= 1.0 ? 20 : -90);
            if (HUB_TRANSIT_SET.has(b.fungsi)) prio += 120;
            else if (b.fungsi === "ruang_makan") prio += 90;
            else if (b.fungsi === "dapur") prio += 65;
            else if (b.fungsi === "kamar_mandi") {
              if (a.fungsi === "dapur" || a.fungsi === "ruang_makan") prio -= 500;
              else if (a.fungsi === "ruang_tamu") prio += 10;
              else prio += 55;
            } else if (BEDROOM_SET.has(b.fungsi)) {
              if (a.fungsi === "dapur") prio -= 600;
              else if (a.fungsi === "koridor" || a.fungsi === "ruang_keluarga") prio += 80;
              else prio += 35;
            } else {
              prio += 25;
            }

            if (a.fungsi === "teras" && b.fungsi === "ruang_tamu") prio += 250;
            if (a.fungsi === "tangga" && b.fungsi === "ruang_keluarga") prio += 250;

            candidates.push({ from: a, to: b, walls: pairWalls, priority: prio });
          }
        }

        if (candidates.length > 0) {
          candidates.sort((x, y) => y.priority - x.priority);
          const best = candidates[0];
          // Hindari membuka kamar tidur via dapur atau KM via makan/dapur selama fase non-fallback
          if (!allowDiningAndKitchen && best.priority < 0) continue;
          const placed = tryPlaceDoorOnWalls(best.from, best.to, best.walls);
          if (placed) {
            linkedPairs.add(pairKey(best.from.id, best.to.id));
            connected.add(best.to.id);
            progressed = true;
          }
        }
      }
    };

    connectStep(false);
    connectStep(true);

    // Pastikan tidak ada ruang tertinggal (mis. KM dalam kamar utama atau ruang terisolir pada denah padat)
    for (const r of lvRooms) {
      if (connected.has(r.id) || r.fungsi === "carport") continue;
      const neighbors = lvRooms
        .filter((o) => o.id !== r.id && connected.has(o.id))
        .map((o) => ({ o, walls: findPairWalls(r.id, o.id).filter((w) => w.length >= 0.65) }))
        .filter((x) => x.walls.length > 0)
        .sort((a, b) => {
          const pen = (fn: RoomFunction) => (BEDROOM_SET.has(fn) ? -50 : fn === "dapur" ? -40 : 0);
          const lenA = Math.max(...a.walls.map((w) => w.length));
          const lenB = Math.max(...b.walls.map((w) => w.length));
          return pen(b.o.fungsi) + lenB - (pen(a.o.fungsi) + lenA);
        });
      if (neighbors.length > 0) {
        const placed = tryPlaceDoorOnWalls(neighbors[0].o, r, neighbors[0].walls);
        if (placed) {
          linkedPairs.add(pairKey(neighbors[0].o.id, r.id));
          connected.add(r.id);
        }
      }
    }

    // Pintu tambahan alami (makan <-> dapur, keluarga <-> makan, dapur <-> cuci)
    for (let i = 0; i < lvRooms.length; i++) {
      for (let j = i + 1; j < lvRooms.length; j++) {
        const a = lvRooms[i];
        const b = lvRooms[j];
        if (linkedPairs.has(pairKey(a.id, b.id))) continue;
        const isNaturalPair =
          (a.fungsi === "ruang_makan" && b.fungsi === "dapur") ||
          (b.fungsi === "ruang_makan" && a.fungsi === "dapur") ||
          (a.fungsi === "ruang_keluarga" && b.fungsi === "ruang_makan") ||
          (b.fungsi === "ruang_keluarga" && a.fungsi === "ruang_makan") ||
          (a.fungsi === "dapur" && b.fungsi === "cuci") ||
          (b.fungsi === "dapur" && a.fungsi === "cuci");
        if (!isNaturalPair) continue;
        const pairWalls = findPairWalls(a.id, b.id).filter((w) => w.length >= 0.8);
        if (pairWalls.length === 0) continue;
        const placed = tryPlaceDoorOnWalls(a, b, pairWalls);
        if (placed) linkedPairs.add(pairKey(a.id, b.id));
      }
    }

    // 3. Penempatan Jendela Eksterior (≥ 10% luas lantai ruang tidur/tamu) & Bouvenlight KM
    for (const r of lvRooms) {
      if (r.fungsi === "carport" || r.fungsi === "teras" || r.fungsi === "tangga" || r.fungsi === "koridor") continue;
      const extWalls = lvWalls
        .filter((w) => w.kind === "exterior" && w.roomIds[0] === r.id)
        .sort((a, b) => Number(Boolean(a.neighborBoundary)) - Number(Boolean(b.neighborBoundary)) || b.length - a.length);
      if (extWalls.length === 0) continue;

      if (r.fungsi === "kamar_mandi") {
        for (const w of extWalls) {
          if (w.length < 0.55) continue;
          const bvnW = Math.min(0.6, Math.max(0.45, round2(w.length * 0.45)));
          const off = findFreeWallOffset(w.id, bvnW, w.length, cornerClearance, 0.1);
          if (off === null) continue;
          const seg = resolveOpeningSegment(w, off, bvnW);
          opCounter++;
          openings.push({
            id: `op-bvn-${lv.index}-${opCounter}`,
            type: "bouvenlight",
            kind: "jendela",
            level: lv.index,
            roomIds: [r.id],
            wallId: w.id,
            offsetM: seg.offsetM,
            wallSegment: { x1: seg.x1, y1: seg.y1, x2: seg.x2, y2: seg.y2 },
            width: seg.width,
            height: 0.5,
            swing: "none",
            toExterior: true,
            a: { x: seg.x1, y: seg.y1 },
            b: { x: seg.x2, y: seg.y2 },
          });
          markOccupied(w.id, seg.offsetM, seg.offsetM + seg.width);
          break;
        }
        continue;
      }

      const floorArea = polygonArea(r.polygon);
      const targetWinArea = floorArea * ARCHITECTURAL_STANDARDS.daylightAndVentilation.windowMinFloorRatio.min;
      const extLen = extWalls.reduce((s, w) => s + w.length, 0);
      if (extLen < EVALUATE_THRESHOLDS.minExteriorWallLengthM) continue;

      let accumulatedWinArea = 0;
      const maxWinHeight = 1.5;
      const stdWinHeight = 1.2;

      for (const w of extWalls) {
        for (let slot = 0; slot < 2; slot++) {
          if (
            accumulatedWinArea + 1e-3 >= targetWinArea &&
            openings.some((op) => op.type === "jendela" && op.roomIds?.includes(r.id))
          ) {
            break;
          }
          if (w.length < 0.65) break;
          const needArea = Math.max(0.72, targetWinArea - accumulatedWinArea);
          const maxPossibleW = Math.max(0.55, w.length - (w.length >= 1.1 ? cornerClearance * 2 : 0.16));
          const h =
            needArea / stdWinHeight > maxPossibleW
              ? needArea / 1.4 > maxPossibleW
                ? maxWinHeight
                : 1.4
              : stdWinHeight;
          const targetW = clampWidth(round2(needArea / h), 0.58, Math.min(2.4, maxPossibleW));
          const off =
            findFreeWallOffset(w.id, targetW, w.length, cornerClearance, 0.12) ??
            findFreeWallOffset(w.id, 0.6, w.length, 0.08, 0.1);
          if (off === null) break;
          const actualW = isWallIntervalFree(w.id, off, off + targetW, 0.12) ? targetW : 0.6;
          const seg = resolveOpeningSegment(w, off, actualW);
          opCounter++;
          openings.push({
            id: `op-win-${lv.index}-${opCounter}`,
            type: "jendela",
            kind: "jendela",
            level: lv.index,
            roomIds: [r.id],
            wallId: w.id,
            offsetM: seg.offsetM,
            wallSegment: { x1: seg.x1, y1: seg.y1, x2: seg.x2, y2: seg.y2 },
            width: seg.width,
            height: h,
            swing: "none",
            toExterior: true,
            a: { x: seg.x1, y: seg.y1 },
            b: { x: seg.x2, y: seg.y2 },
          });
          markOccupied(w.id, seg.offsetM, seg.offsetM + seg.width);
          accumulatedWinArea += seg.width * h;
        }
      }
    }
  }

  return { walls, openings };
}

function clampWidth(val: number, lo: number, hi: number): number {
  if (hi <= lo) return round2(hi);
  return Math.max(lo, Math.min(hi, val));
}
