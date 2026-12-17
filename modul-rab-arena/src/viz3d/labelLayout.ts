import type { FurnitureItem, Opening, Pt, Room } from "../data/types";
import { computeDoorSwingPolygon } from "../architecture/wallsAndOpenings";
import {
  boundingBox,
  centroid,
  overlapAreaConcave,
  pointInPolygon,
  polygonArea,
  rectToPolygon,
  round2,
  type Polygon,
  type Rect,
} from "../geometry/polygon";

export interface RoomLabelLayout {
  roomId: string;
  roomNumber: string;
  lines: string[];
  areaText: string;
  x: number;
  y: number;
  fontScale: number;
  box: Rect;
  mode: "internal" | "callout";
  anchor?: Pt;
}

export interface AxisDimensionSpan {
  start: number;
  end: number;
  length: number;
  label: string;
}

export interface AxisDimensionsResult {
  xSpans: AxisDimensionSpan[];
  ySpans: AxisDimensionSpan[];
  totalW: number;
  totalH: number;
}

export interface ComputeLabelOptions {
  /** Ukuran font dasar judul dalam meter pada kanvas dunia (default 0,28 m). */
  baseTitleSizeM?: number;
  /** Margin minimum dari dinding ruang (default 0,06 m). */
  wallMarginM?: number;
}

function rectsIntersect(a: Rect, b: Rect, pad = 0): boolean {
  return (
    a.x < b.x + b.w + pad &&
    a.x + a.w + pad > b.x &&
    a.y < b.y + b.h + pad &&
    a.y + a.h + pad > b.y
  );
}

function rectInsidePolygon(rect: Rect, poly: Polygon, margin = 0.06): boolean {
  const padded: Rect = {
    x: rect.x - margin,
    y: rect.y - margin,
    w: rect.w + margin * 2,
    h: rect.h + margin * 2,
  };
  const rArea = padded.w * padded.h;
  if (rArea <= 1e-6) return false;
  const inside = overlapAreaConcave(rectToPolygon(padded), poly);
  return rArea - inside <= 0.015;
}

function wrapRoomTitle(text: string): string[][] {
  const clean = text.trim();
  const single = [clean];
  const words = clean.split(/\s+/);
  if (words.length <= 1 || clean.length <= 10) return [single];

  let bestSplit = 1;
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const l1 = words.slice(0, i).join(" ").length;
    const l2 = words.slice(i).join(" ").length;
    const diff = Math.abs(l1 - l2);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestSplit = i;
    }
  }
  const twoLines = [words.slice(0, bestSplit).join(" "), words.slice(bestSplit).join(" ")];
  return [single, twoLines];
}

function estimateLabelSize(
  lines: string[],
  areaText: string,
  fontScale: number,
  baseTitleM: number,
): { w: number; h: number } {
  const titleM = baseTitleM * fontScale;
  const areaM = titleM * 0.78;
  const maxChars = Math.max(...lines.map((l) => l.length), areaText.length);
  const w = Math.max(0.62, round2(maxChars * titleM * 0.58 + 0.12));
  const lineH = titleM * 1.18;
  const h = round2(lines.length * lineH + areaM * 1.2 + 0.08);
  return { w, h };
}

function findBestAnchorInRoom(room: Room, obstacles: readonly Rect[]): Pt {
  const box = boundingBox(room.polygon);
  const c = centroid(room.polygon);
  const pts: Pt[] = [c];
  for (const ry of [0.5, 0.25, 0.75, 0.15, 0.85]) {
    for (const rx of [0.5, 0.25, 0.75, 0.15, 0.85]) {
      pts.push({ x: box.x + box.w * rx, y: box.y + box.h * ry });
    }
  }
  let bestPt = c;
  let bestClear = -1;
  for (const p of pts) {
    if (!pointInPolygon(p, room.polygon)) continue;
    const hit = obstacles.some((o) => p.x >= o.x && p.x <= o.x + o.w && p.y >= o.y && p.y <= o.y + o.h);
    const minDist = obstacles.reduce((m, o) => {
      const cx = Math.max(o.x, Math.min(o.x + o.w, p.x));
      const cy = Math.max(o.y, Math.min(o.y + o.h, p.y));
      return Math.min(m, Math.hypot(p.x - cx, p.y - cy));
    }, 99);
    const score = (hit ? -10 : 10) + minDist;
    if (score > bestClear) {
      bestClear = score;
      bestPt = p;
    }
  }
  return { x: round2(bestPt.x), y: round2(bestPt.y) };
}

/**
 * Hitung penempatan label ruangan yang dijamin tidak terpotong batas ruangan
 * dan tidak menimpa furnitur maupun ayunan pintu (atau dipindah ke callout dengan leader line).
 */
export function computeRoomLabelLayouts(
  rooms: readonly Room[],
  footprint: Polygon,
  furniture: readonly FurnitureItem[] = [],
  openings: readonly Opening[] = [],
  options: ComputeLabelOptions = {},
): RoomLabelLayout[] {
  const baseTitleM = options.baseTitleSizeM ?? 0.28;
  const wallMarginM = options.wallMarginM ?? 0.06;
  const fpBox = boundingBox(footprint.length >= 3 ? footprint : [{ x: 0, y: 0 }, { x: 8, y: 8 }]);

  // Urutkan ruang secara deterministik untuk penomoran (01, 02, ...)
  const sorted = [...rooms].sort((a, b) => {
    const ca = centroid(a.polygon);
    const cb = centroid(b.polygon);
    if (Math.abs(ca.y - cb.y) > 0.35) return ca.y - cb.y;
    return ca.x - cb.x;
  });

  const swingRects: Rect[] = [];
  for (const op of openings) {
    const sp = computeDoorSwingPolygon(op, rooms);
    if (sp) swingRects.push(boundingBox(sp));
  }

  const placedInternal: Rect[] = [];
  const placedCallouts: Rect[] = [];
  const layouts: RoomLabelLayout[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const room = sorted[i];
    const roomNumber = String(i + 1).padStart(2, "0");
    const area = polygonArea(room.polygon);
    const areaText = `${area.toFixed(1)} m²`;
    const titleVariants = wrapRoomTitle(`${roomNumber} ${room.name}`);
    const roomBox = boundingBox(room.polygon);
    const rc = centroid(room.polygon);

    const furnRects: Rect[] = furniture
      .filter((f) => f.roomId === room.id)
      .map((f) => ({ x: f.x, y: f.y, w: f.w, h: f.d }));
    const obstacles: Rect[] = [...furnRects, ...swingRects];

    // Grid titik kandidat di dalam ruangan (prioritaskan dekat centroid)
    const gridPts: Pt[] = [rc];
    for (const ry of [0.5, 0.3, 0.7, 0.2, 0.8, 0.4, 0.6]) {
      for (const rx of [0.5, 0.3, 0.7, 0.2, 0.8, 0.4, 0.6]) {
        const pt = { x: round2(roomBox.x + roomBox.w * rx), y: round2(roomBox.y + roomBox.h * ry) };
        if (pointInPolygon(pt, room.polygon)) gridPts.push(pt);
      }
    }
    gridPts.sort((a, b) => Math.hypot(a.x - rc.x, a.y - rc.y) - Math.hypot(b.x - rc.x, b.y - rc.y));

    let chosen: RoomLabelLayout | null = null;

    outer: for (const fontScale of [1.0, 0.86, 0.74, 0.64]) {
      for (const lines of titleVariants) {
        const sz = estimateLabelSize(lines, areaText, fontScale, baseTitleM);
        for (const pt of gridPts) {
          const rect: Rect = {
            x: round2(pt.x - sz.w / 2),
            y: round2(pt.y - sz.h / 2),
            w: sz.w,
            h: sz.h,
          };
          if (!rectInsidePolygon(rect, room.polygon, wallMarginM)) continue;
          if (obstacles.some((o) => rectsIntersect(rect, o, 0.04))) continue;
          if (placedInternal.some((p) => rectsIntersect(rect, p, 0.04))) continue;

          placedInternal.push(rect);
          chosen = {
            roomId: room.id,
            roomNumber,
            lines,
            areaText,
            x: pt.x,
            y: pt.y,
            fontScale,
            box: rect,
            mode: "internal",
          };
          break outer;
        }
      }
    }

    if (chosen) {
      layouts.push(chosen);
      continue;
    }

    // Callout dengan leader line di tepi luar terdekat yang bebas
    const anchor = findBestAnchorInRoom(room, obstacles);
    const callLines = titleVariants[titleVariants.length - 1];
    const callScale = 0.78;
    const sz = estimateLabelSize(callLines, areaText, callScale, baseTitleM);

    const dLeft = anchor.x - fpBox.x;
    const dRight = fpBox.x + fpBox.w - anchor.x;
    const dTop = anchor.y - fpBox.y;
    const dBottom = fpBox.y + fpBox.h - anchor.y;
    const sideOrder = [
      { side: "left", dist: dLeft },
      { side: "right", dist: dRight },
      { side: "top", dist: dTop },
      { side: "bottom", dist: dBottom },
    ].sort((a, b) => a.dist - b.dist);

    let callBox: Rect | null = null;
    for (const s of sideOrder) {
      for (let shift = 0; shift <= 6; shift++) {
        const delta = shift === 0 ? 0 : (shift % 2 === 1 ? 1 : -1) * Math.ceil(shift / 2) * (sz.h + 0.15);
        let cx = anchor.x;
        let cy = anchor.y;
        if (s.side === "left") {
          cx = fpBox.x - 0.55 - sz.w / 2;
          cy = anchor.y + delta;
        } else if (s.side === "right") {
          cx = fpBox.x + fpBox.w + 0.55 + sz.w / 2;
          cy = anchor.y + delta;
        } else if (s.side === "top") {
          cx = anchor.x + delta;
          cy = fpBox.y - 0.55 - sz.h / 2;
        } else {
          cx = anchor.x + delta;
          cy = fpBox.y + fpBox.h + 0.55 + sz.h / 2;
        }
        const cand: Rect = { x: round2(cx - sz.w / 2), y: round2(cy - sz.h / 2), w: sz.w, h: sz.h };
        if (!placedCallouts.some((p) => rectsIntersect(cand, p, 0.08))) {
          callBox = cand;
          break;
        }
      }
      if (callBox) break;
    }

    if (!callBox) {
      callBox = {
        x: round2(fpBox.x + fpBox.w + 0.6),
        y: round2(fpBox.y + placedCallouts.length * (sz.h + 0.18)),
        w: sz.w,
        h: sz.h,
      };
    }
    placedCallouts.push(callBox);
    layouts.push({
      roomId: room.id,
      roomNumber,
      lines: callLines,
      areaText,
      x: round2(callBox.x + callBox.w / 2),
      y: round2(callBox.y + callBox.h / 2),
      fontScale: callScale,
      box: callBox,
      mode: "callout",
      anchor,
    });
  }

  return layouts;
}

/**
 * Uji geometri otomatis penempatan label: memastikan 0 label terpotong dan 0 label menimpa furnitur.
 */
export function verifyLabelPlacements(
  layouts: readonly RoomLabelLayout[],
  rooms: readonly Room[],
  furniture: readonly FurnitureItem[] = [],
): { clippedCount: number; furnitureOverlapCount: number } {
  const roomMap = new Map(rooms.map((r) => [r.id, r]));
  let clippedCount = 0;
  let furnitureOverlapCount = 0;

  for (const lbl of layouts) {
    const room = roomMap.get(lbl.roomId);
    if (!room) continue;
    if (lbl.mode === "internal") {
      const boxArea = lbl.box.w * lbl.box.h;
      const inside = overlapAreaConcave(rectToPolygon(lbl.box), room.polygon);
      if (boxArea - inside > 0.03) clippedCount++;
      for (const f of furniture) {
        if (f.roomId !== room.id) continue;
        const fRect: Rect = { x: f.x, y: f.y, w: f.w, h: f.d };
        if (rectsIntersect(lbl.box, fRect, 0)) {
          furnitureOverlapCount++;
          break;
        }
      }
    } else if (lbl.anchor) {
      if (!pointInPolygon(lbl.anchor, room.polygon)) clippedCount++;
    }
  }

  return { clippedCount, furnitureOverlapCount };
}

function uniqueSortedCoords(values: number[], tol = 0.08): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of sorted) {
    if (out.length === 0 || Math.abs(v - out[out.length - 1]) > tol) {
      out.push(round2(v));
    }
  }
  return out;
}

function spansFromCoords(coords: number[]): AxisDimensionSpan[] {
  const spans: AxisDimensionSpan[] = [];
  for (let i = 0; i < coords.length - 1; i++) {
    const length = round2(coords[i + 1] - coords[i]);
    if (length < 0.25) continue;
    spans.push({
      start: coords[i],
      end: coords[i + 1],
      length,
      label: length.toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1"),
    });
  }
  return spans;
}

/**
 * Ekstrak dimensi as grid X dan Y antar garis dinding ruang untuk gambar kerja.
 */
export function computeAxisDimensions(
  rooms: readonly Room[],
  footprint: Polygon,
): AxisDimensionsResult {
  const fpBox = boundingBox(footprint.length >= 3 ? footprint : [{ x: 0, y: 0 }, { x: 8, y: 8 }]);
  const xs: number[] = [fpBox.x, fpBox.x + fpBox.w];
  const ys: number[] = [fpBox.y, fpBox.y + fpBox.h];
  for (const r of rooms) {
    for (const p of r.polygon) {
      xs.push(p.x);
      ys.push(p.y);
    }
  }
  const ux = uniqueSortedCoords(xs);
  const uy = uniqueSortedCoords(ys);
  return {
    xSpans: spansFromCoords(ux),
    ySpans: spansFromCoords(uy),
    totalW: round2(fpBox.w),
    totalH: round2(fpBox.h),
  };
}

