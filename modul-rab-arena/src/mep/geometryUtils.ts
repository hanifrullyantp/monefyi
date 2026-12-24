import type { FurnitureItem, Pt, Room } from "../data/types";
import { boundingBox, centroid, pointInPolygon, polygonEdges, round2 } from "../geometry/polygon";

/** Utilitas geometri internal MEP (deterministik, tanpa State global). */

export interface AvoidBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function furnitureAvoidBoxes(room: Room, furniture: readonly FurnitureItem[]): AvoidBox[] {
  return furniture
    .filter((f) => f.roomId === room.id)
    .map((f) => {
      const rad = ((f.rotation ?? 0) * Math.PI) / 180;
      const hw = (Math.abs(Math.cos(rad)) * f.w + Math.abs(Math.sin(rad)) * f.d) / 2 + 0.15;
      const hd = (Math.abs(Math.sin(rad)) * f.w + Math.abs(Math.cos(rad)) * f.d) / 2 + 0.15;
      return { x0: f.x - hw, y0: f.y - hd, x1: f.x + hw, y1: f.y + hd };
    });
}

export function inAvoidBox(p: Pt, boxes: readonly AvoidBox[]): boolean {
  return boxes.some((b) => p.x > b.x0 && p.x < b.x1 && p.y > b.y0 && p.y < b.y1);
}

export function clampInsideRoom(room: Room, preferred: Pt, inset = 0.05): Pt {
  if (pointInPolygon(preferred, room.polygon)) return { x: round2(preferred.x), y: round2(preferred.y) };
  const c = centroid(room.polygon);
  if (pointInPolygon(preferred, room.polygon) === false) {
    // tarik titik preferensi menuju centroid sampai di dalam
    for (let t = 0.15; t <= 1.0001; t += 0.15) {
      const p = { x: preferred.x + (c.x - preferred.x) * t, y: preferred.y + (c.y - preferred.y) * t };
      if (pointInPolygon(p, room.polygon)) {
        const shifted = { x: p.x + (c.x - p.x) * inset, y: p.y + (c.y - p.y) * inset };
        return { x: round2(shifted.x), y: round2(shifted.y) };
      }
    }
  }
  return { x: round2(c.x), y: round2(c.y) };
}

/** Titik grid simetris di dalam poligon ruang, menghindari perabot tinggi. */
export function sampleRoomPoints(
  room: Room,
  count: number,
  rand: () => number,
  avoid: readonly AvoidBox[] = [],
): Pt[] {
  if (count <= 0) return [];
  const box = boundingBox(room.polygon);
  const c = centroid(room.polygon);
  const points: Pt[] = [];
  const aspect = box.w / Math.max(0.1, box.h);
  let cols = Math.max(1, Math.round(Math.sqrt(count * aspect)));
  let rows = Math.max(1, Math.ceil(count / cols));
  while (rows * cols < count) cols += 1;
  const insetX = Math.min(0.45, box.w * 0.16);
  const insetY = Math.min(0.45, box.h * 0.16);
  const spanX = Math.max(0.1, box.w - 2 * insetX);
  const spanY = Math.max(0.1, box.h - 2 * insetY);
  for (let r = 0; r < rows && points.length < count; r++) {
    for (let col = 0; col < cols && points.length < count; col++) {
      const gx = cols === 1 ? 0.5 : col / (cols - 1);
      const gy = rows === 1 ? 0.5 : r / (rows - 1);
      const p = { x: box.x + insetX + gx * spanX, y: box.y + insetY + gy * spanY };
      if (pointInPolygon(p, room.polygon) && !inAvoidBox(p, avoid)) {
        points.push({ x: round2(p.x), y: round2(p.y) });
      }
    }
  }
  // Fallback: rejection sampling deterministik di dalam poligon
  let tries = 0;
  while (points.length < count && tries < count * 80 + 40) {
    tries += 1;
    const p = {
      x: box.x + 0.1 + rand() * Math.max(0.1, box.w - 0.2),
      y: box.y + 0.1 + rand() * Math.max(0.1, box.h - 0.2),
    };
    if (!pointInPolygon(p, room.polygon)) continue;
    if (inAvoidBox(p, avoid)) continue;
    if (points.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 0.35)) continue;
    points.push({ x: round2(p.x), y: round2(p.y) });
  }
  while (points.length < count) {
    const jitter = (points.length - count) * 0.02;
    points.push({ x: round2(c.x + jitter), y: round2(c.y) });
  }
  return points;
}

/** Titik pada tepi poligon ruang (inset ke dalam), dipilih indeks tepi deterministik. */
export function pointOnRoomWall(room: Room, edgeIndex: number, fraction = 0.5, inset = 0.18): Pt {
  const edges = polygonEdges(room.polygon);
  if (!edges.length) return { x: round2(centroid(room.polygon).x), y: round2(centroid(room.polygon).y) };
  const e = edges[((edgeIndex % edges.length) + edges.length) % edges.length];
  const t = Math.min(0.9, Math.max(0.1, fraction));
  const p = { x: e.a.x + (e.b.x - e.a.x) * t, y: e.a.y + (e.b.y - e.a.y) * t };
  const c = centroid(room.polygon);
  const dx = c.x - p.x;
  const dy = c.y - p.y;
  const len = Math.hypot(dx, dy) || 1;
  const q = { x: p.x + (dx / len) * inset, y: p.y + (dy / len) * inset };
  return clampInsideRoom(room, q);
}

export function roomCentroid(room: Room): Pt {
  const c = centroid(room.polygon);
  return { x: round2(c.x), y: round2(c.y) };
}

export function distanceM(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export interface OrthoRoute {
  points: Pt[];
  lengthM: number;
}

/** Rute ortogonal (Manhattan L-shape) deterministik; arah belokan mengikuti sumbu X lalu Y. */
export function orthoRoute(from: Pt, to: Pt, level = 1): OrthoRoute {
  const corner = { x: round2(to.x), y: round2(from.y) };
  const straight =
    Math.abs(from.x - to.x) < 0.02 || Math.abs(from.y - to.y) < 0.02;
  const points: Pt[] = straight
    ? [
        { x: round2(from.x), y: round2(from.y) },
        { x: round2(to.x), y: round2(to.y) },
      ]
    : [
        { x: round2(from.x), y: round2(from.y) },
        corner,
        { x: round2(to.x), y: round2(to.y) },
      ];
  void level;
  let lengthM = 0;
  for (let i = 1; i < points.length; i++) {
    lengthM += Math.abs(points[i].x - points[i - 1].x) + Math.abs(points[i].y - points[i - 1].y);
  }
  return { points, lengthM: round2(lengthM) };
}

export function findFurniture(
  furniture: readonly FurnitureItem[],
  roomId: string,
  pattern: RegExp,
): FurnitureItem | undefined {
  return furniture.find((f) => f.roomId === roomId && pattern.test(f.kind));
}

export function hasLevel2(rooms: readonly Room[]): boolean {
  const baseLevel = rooms.length ? Math.min(...rooms.map((r) => r.level)) : 0;
  return rooms.some((r) => r.level > baseLevel);
}

export function standardBreakerA(va: number): number {
  const amps = (va / 220) * 1.25;
  const sizes = [2, 4, 6, 10, 16, 20, 25, 32, 40, 50, 63];
  return sizes.find((s) => s >= amps) ?? 63;
}
