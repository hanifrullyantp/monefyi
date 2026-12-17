import type { FurnitureItem, Opening, Pt, Room } from "../data/types";
import {
  boundingBox,
  overlapAreaConcave,
  pointInPolygon,
  rectToPolygon,
  round2,
  type Rect,
} from "../geometry/polygon";
import { ARCHITECTURAL_STANDARDS, PRACTICAL_RULE_SOURCE } from "./standards";
import { computeDoorSwingPolygon } from "./wallsAndOpenings";

export interface FurnitureSpec {
  kind: string;
  label: string;
  /** Lebar standar (meter) */
  w: number;
  /** Kedalaman/panjang standar (meter) */
  d: number;
  source: string;
}

/**
 * Library ukuran standar furnitur & perlengkapan ruang.
 * Wastafel (0.45 × 0.60 m) & panjang parkir mobil (5.00 m) bersumber resmi dari Permen PUPR 14/PRT/M/2017;
 * dimensi furnitur lainnya berlabel "aturan praktis (tidak diatur eksplisit di regulasi)".
 */
export const FURNITURE_SPECS: Record<string, FurnitureSpec> = {
  kasur_single: { kind: "kasur_single", label: "Kasur Single", w: 0.9, d: 2.0, source: PRACTICAL_RULE_SOURCE },
  kasur_queen: { kind: "kasur_queen", label: "Kasur Queen", w: 1.6, d: 2.0, source: PRACTICAL_RULE_SOURCE },
  kasur_king: { kind: "kasur_king", label: "Kasur King", w: 1.8, d: 2.0, source: PRACTICAL_RULE_SOURCE },
  lemari: { kind: "lemari", label: "Lemari Pakaian", w: 1.2, d: 0.6, source: PRACTICAL_RULE_SOURCE },
  sofa: { kind: "sofa", label: "Sofa", w: 1.8, d: 0.85, source: PRACTICAL_RULE_SOURCE },
  meja_tamu: { kind: "meja_tamu", label: "Meja Tamu", w: 1.0, d: 0.55, source: PRACTICAL_RULE_SOURCE },
  meja_makan: { kind: "meja_makan", label: "Meja Makan", w: 1.4, d: 0.85, source: PRACTICAL_RULE_SOURCE },
  kitchen_set_i: { kind: "kitchen_set_i", label: "Kitchen Set I", w: 2.0, d: 0.6, source: PRACTICAL_RULE_SOURCE },
  kitchen_set_l: { kind: "kitchen_set_l", label: "Kitchen Set L", w: 2.0, d: 1.5, source: PRACTICAL_RULE_SOURCE },
  kulkas: { kind: "kulkas", label: "Kulkas", w: 0.65, d: 0.65, source: PRACTICAL_RULE_SOURCE },
  kloset: { kind: "kloset", label: "Kloset", w: 0.4, d: 0.7, source: PRACTICAL_RULE_SOURCE },
  wastafel: {
    kind: "wastafel",
    label: "Wastafel",
    w: ARCHITECTURAL_STANDARDS.rooms.wastafelMinWidth.value,
    d: ARCHITECTURAL_STANDARDS.rooms.wastafelMinDepth.value,
    source: ARCHITECTURAL_STANDARDS.rooms.wastafelMinWidth.source,
  },
  shower: { kind: "shower", label: "Shower", w: 0.85, d: 0.85, source: PRACTICAL_RULE_SOURCE },
  bak_mandi: { kind: "bak_mandi", label: "Bak Mandi", w: 0.75, d: 0.75, source: PRACTICAL_RULE_SOURCE },
  mobil: {
    kind: "mobil",
    label: "Mobil",
    w: 1.8,
    d: ARCHITECTURAL_STANDARDS.parking.carParkingLength.value,
    source: `panjang ruang parkir 5,00 m resmi: ${ARCHITECTURAL_STANDARDS.parking.carParkingLength.source}; lebar mobil 1,80 m: ${PRACTICAL_RULE_SOURCE}`,
  },
  tanaman: { kind: "tanaman", label: "Tanaman", w: 0.45, d: 0.45, source: PRACTICAL_RULE_SOURCE },
  pohon: { kind: "pohon", label: "Pohon", w: 1.2, d: 1.2, source: PRACTICAL_RULE_SOURCE },
  paving: { kind: "paving", label: "Paving", w: 1.0, d: 1.0, source: PRACTICAL_RULE_SOURCE },
  kursi: { kind: "kursi", label: "Kursi", w: 0.55, d: 0.55, source: PRACTICAL_RULE_SOURCE },
};

export const DOOR_CLEARANCE_STANDARDS = {
  /** Jarak minimum perabot terhadap bukaan daun pintu (Permen PUPR 14/2017 Lamp. II.A.1.a.9-10: >= 75 cm). */
  furnitureDoorClearanceM: ARCHITECTURAL_STANDARDS.doors.furnitureDoorClearance.min,
  /** Ruang bebas putar kursi roda pada pintu ayun dalam/geser (Permen PUPR 14/2017 Lamp. II.A.1.a.7-8: 152,5 × 152,5 cm). */
  doorFreeSpaceM: ARCHITECTURAL_STANDARDS.doors.doorFreeSpaceInwardOrSliding.value,
} as const;

function pointToSegmentDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-12) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function pointToRectDist(p: Pt, r: Rect): number {
  const cx = Math.max(r.x, Math.min(r.x + r.w, p.x));
  const cy = Math.max(r.y, Math.min(r.y + r.h, p.y));
  return Math.hypot(p.x - cx, p.y - cy);
}

function segmentsCross(p1: Pt, p2: Pt, p3: Pt, p4: Pt): boolean {
  const ccw = (a: Pt, b: Pt, c: Pt) => (c.y - a.y) * (b.x - a.x) > (b.y - a.y) * (c.x - a.x);
  return ccw(p1, p3, p4) !== ccw(p2, p3, p4) && ccw(p1, p2, p3) !== ccw(p1, p2, p4);
}

/** Jarak Euclidean minimum antara segmen bukaan pintu dan kotak furnitur. */
export function distanceSegmentToRect(
  seg: { x1: number; y1: number; x2: number; y2: number },
  r: Rect,
): number {
  const a: Pt = { x: seg.x1, y: seg.y1 };
  const b: Pt = { x: seg.x2, y: seg.y2 };
  // Jika salah satu ujung ada di dalam rect atau memotong sisi rect -> 0
  if (
    (a.x >= r.x && a.x <= r.x + r.w && a.y >= r.y && a.y <= r.y + r.h) ||
    (b.x >= r.x && b.x <= r.x + r.w && b.y >= r.y && b.y <= r.y + r.h)
  ) {
    return 0;
  }
  const corners: Pt[] = [
    { x: r.x, y: r.y },
    { x: r.x + r.w, y: r.y },
    { x: r.x + r.w, y: r.y + r.h },
    { x: r.x, y: r.y + r.h },
  ];
  for (let i = 0; i < 4; i++) {
    if (segmentsCross(a, b, corners[i], corners[(i + 1) % 4])) return 0;
  }
  let minD = Math.min(pointToRectDist(a, r), pointToRectDist(b, r));
  for (const c of corners) {
    minD = Math.min(minD, pointToSegmentDist(c, a, b));
  }
  return minD;
}

function rectsOverlap(a: Rect, b: Rect, pad = 0): boolean {
  return (
    a.x < b.x + b.w + pad &&
    a.x + a.w + pad > b.x &&
    a.y < b.y + b.h + pad &&
    a.y + a.h + pad > b.y
  );
}

function isAxisAlignedRect(poly: Pt[]): Rect | null {
  if (poly.length !== 4) return null;
  const b = boundingBox(poly);
  const eps = 1e-4;
  for (const p of poly) {
    const onX = Math.abs(p.x - b.x) < eps || Math.abs(p.x - (b.x + b.w)) < eps;
    const onY = Math.abs(p.y - b.y) < eps || Math.abs(p.y - (b.y + b.h)) < eps;
    if (!onX || !onY) return null;
  }
  return b;
}

function rectInsideRoomPolygon(r: Rect, roomPoly: Pt[], roomAxisRect?: Rect | null): boolean {
  if (roomPoly.length < 3 || r.w <= 0 || r.h <= 0) return false;
  if (roomAxisRect) {
    return (
      r.x >= roomAxisRect.x - 1e-4 &&
      r.y >= roomAxisRect.y - 1e-4 &&
      r.x + r.w <= roomAxisRect.x + roomAxisRect.w + 1e-4 &&
      r.y + r.h <= roomAxisRect.y + roomAxisRect.h + 1e-4
    );
  }
  const area = r.w * r.h;
  const inside = overlapAreaConcave(rectToPolygon(r), roomPoly);
  return inside >= area - 0.01;
}

function isDoorType(op: Opening): boolean {
  return op.type === "pintu" || op.type === "pintu_geser" || op.kind === "pintu" || op.kind === "door";
}

/** Hitung kotak ruang bebas pintu di dalam `room` untuk kebutuhan cek/visualisasi (depth `1.525 m` atau `0.75 m`). */
export function getDoorClearanceZone(
  door: Opening,
  room: Room,
  depth = DOOR_CLEARANCE_STANDARDS.furnitureDoorClearanceM,
): Rect {
  if (!door.wallSegment) {
    return { x: 0, y: 0, w: 0, h: 0 };
  }
  const { x1, y1, x2, y2 } = door.wallSegment;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.max(0.1, Math.hypot(dx, dy));
  // Dua normal tegak lurus segmen dinding
  const n1 = { x: -dy / len, y: dx / len };
  const n2 = { x: dy / len, y: -dx / len };
  const probe1 = { x: mx + n1.x * 0.25, y: my + n1.y * 0.25 };
  const inward = pointInPolygon(probe1, room.polygon) ? n1 : n2;

  const spanW = Math.max(door.width, len);
  if (Math.abs(dx) >= Math.abs(dy)) {
    // Dinding horizontal
    const x = Math.min(x1, x2) - Math.max(0, (depth - spanW) * 0.25);
    const w = spanW + Math.max(0, (depth - spanW) * 0.5);
    const y = inward.y >= 0 ? my : my - depth;
    return { x: round2(x), y: round2(y), w: round2(w), h: round2(depth) };
  }
  const y = Math.min(y1, y2) - Math.max(0, (depth - spanW) * 0.25);
  const h = spanW + Math.max(0, (depth - spanW) * 0.5);
  const x = inward.x >= 0 ? mx : mx - depth;
  return { x: round2(x), y: round2(y), w: round2(depth), h: round2(h) };
}

/** Periksa apakah sebuah item furnitur melanggar ruang bebas minimum pintu (`0.75 m`). */
export function hasDoorClearanceViolation(
  item: FurnitureItem,
  room: Room,
  openings: readonly Opening[],
  minClearanceM = DOOR_CLEARANCE_STANDARDS.furnitureDoorClearanceM,
): boolean {
  const itemRect: Rect = { x: item.x, y: item.y, w: item.w, h: item.d };
  const roomDoors = openings.filter(
    (op) =>
      isDoorType(op) &&
      (op.level === undefined || op.level === room.level) &&
      (op.roomIds ?? (op.roomId ? [op.roomId] : [])).includes(room.id),
  );
  for (const door of roomDoors) {
    if (!door.wallSegment) continue;
    const dist = distanceSegmentToRect(door.wallSegment, itemRect);
    if (dist + 1e-3 < minClearanceM) return true;
    const swingPoly = computeDoorSwingPolygon(door, [room]);
    if (swingPoly && overlapAreaConcave(rectToPolygon(itemRect), swingPoly) > 0.01) {
      return true;
    }
  }
  return false;
}

interface CandidatePlacement {
  x: number;
  y: number;
  w: number;
  d: number;
  rotation: number;
  score: number;
}

function buildWallCandidates(
  roomBox: Rect,
  baseW: number,
  baseD: number,
  wallPad: number,
  rotations: readonly number[],
): { x: number; y: number; w: number; d: number; rotation: number }[] {
  const out: { x: number; y: number; w: number; d: number; rotation: number }[] = [];
  const innerX = roomBox.x + wallPad;
  const innerY = roomBox.y + wallPad;
  const innerW = roomBox.w - wallPad * 2;
  const innerD = roomBox.h - wallPad * 2;

  for (const rot of rotations) {
    const w = rot % 180 === 0 ? baseW : baseD;
    const d = rot % 180 === 0 ? baseD : baseW;
    if (w > innerW + 1e-3 || d > innerD + 1e-3) continue;

    const maxX = innerX + innerW - w;
    const maxY = innerY + innerD - d;
    const midX = innerX + (innerW - w) / 2;
    const midY = innerY + (innerD - d) / 2;

    const xs = [innerX, midX, maxX, innerX + (maxX - innerX) * 0.25, innerX + (maxX - innerX) * 0.75];
    const ys = [innerY, midY, maxY, innerY + (maxY - innerY) * 0.25, innerY + (maxY - innerY) * 0.75];

    if (rot === 0) {
      for (const x of xs) out.push({ x, y: innerY, w, d, rotation: rot });
      out.push({ x: midX, y: midY, w, d, rotation: rot });
    } else if (rot === 90) {
      for (const y of ys) out.push({ x: maxX, y, w, d, rotation: rot });
      out.push({ x: midX, y: midY, w, d, rotation: rot });
    } else if (rot === 180) {
      for (const x of xs) out.push({ x, y: maxY, w, d, rotation: rot });
      out.push({ x: midX, y: midY, w, d, rotation: rot });
    } else {
      for (const y of ys) out.push({ x: innerX, y, w, d, rotation: rot });
      out.push({ x: midX, y: midY, w, d, rotation: rot });
    }
  }
  return out;
}

function tryPlaceInRoom(
  room: Room,
  roomDoors: readonly Opening[],
  placed: readonly FurnitureItem[],
  variants: { kind: string; w: number; d: number }[],
  opts: {
    rotations?: number[];
    wallPad?: number;
    preferCenter?: boolean;
    itemPad?: number;
  } = {},
): FurnitureItem | null {
  const roomBox = boundingBox(room.polygon);
  const roomAxisRect = isAxisAlignedRect(room.polygon);
  const rotations = opts.rotations ?? [0, 90, 180, 270];
  const wallPad = opts.wallPad ?? 0.04;
  const itemPad = opts.itemPad ?? 0.06;

  // Coba dengan ruang bebas penuh 1.525 m terlebih dulu, lalu turun ke 0.75 m jika ruang kompak
  for (const preferredClearance of [
    DOOR_CLEARANCE_STANDARDS.doorFreeSpaceM,
    DOOR_CLEARANCE_STANDARDS.furnitureDoorClearanceM,
  ]) {
    let best: CandidatePlacement & { kind: string } | null = null;

    for (let vi = 0; vi < variants.length; vi++) {
      const v = variants[vi];
      const candidates = buildWallCandidates(roomBox, v.w, v.d, wallPad, rotations);

      for (const cand of candidates) {
        const rect: Rect = { x: round2(cand.x), y: round2(cand.y), w: round2(cand.w), h: round2(cand.d) };
        if (!rectInsideRoomPolygon(rect, room.polygon, roomAxisRect)) continue;

        // Tidak boleh tumpang tindih dengan furnitur lain di ruangan yang sama
        const collidesItem = placed.some((p) =>
          rectsOverlap(rect, { x: p.x, y: p.y, w: p.w, h: p.d }, itemPad),
        );
        if (collidesItem) continue;

        // Cek jarak minimum pintu wajib (>= 0.75 m) & zona clearance pilihan
        let minDoorDist = Infinity;
        let violatesHard = false;
        let violatesPrefZone = false;
        for (const door of roomDoors) {
          if (!door.wallSegment) continue;
          const d = distanceSegmentToRect(door.wallSegment, rect);
          if (d < minDoorDist) minDoorDist = d;
          if (d + 1e-3 < DOOR_CLEARANCE_STANDARDS.furnitureDoorClearanceM) {
            violatesHard = true;
            break;
          }
          const swingPoly = computeDoorSwingPolygon(door, [room]);
          if (swingPoly && overlapAreaConcave(rectToPolygon(rect), swingPoly) > 0.01) {
            violatesHard = true;
            break;
          }
          if (preferredClearance > DOOR_CLEARANCE_STANDARDS.furnitureDoorClearanceM) {
            const zone = getDoorClearanceZone(door, room, preferredClearance);
            if (rectsOverlap(rect, zone, 0)) {
              violatesPrefZone = true;
            }
          }
        }
        if (violatesHard || violatesPrefZone) continue;

        // Skor posisi: prioritaskan varian utama (vi=0), jarak aman dari pintu, dan tempelan dinding (atau tengah)
        const cx = rect.x + rect.w / 2;
        const cy = rect.y + rect.h / 2;
        const rcx = roomBox.x + roomBox.w / 2;
        const rcy = roomBox.y + roomBox.h / 2;
        const distCenter = Math.hypot(cx - rcx, cy - rcy);
        const wallDist = Math.min(
          rect.x - roomBox.x,
          roomBox.x + roomBox.w - (rect.x + rect.w),
          rect.y - roomBox.y,
          roomBox.y + roomBox.h - (rect.y + rect.h),
        );
        const posScore = opts.preferCenter ? -distCenter * 10 : -wallDist * 20;
        const score = (10 - vi) * 100 + Math.min(3, minDoorDist) * 15 + posScore;

        if (!best || score > best.score) {
          best = { ...rect, d: rect.h, rotation: cand.rotation, score, kind: v.kind };
        }
      }

      if (best) break; // Sudah dapat varian terbesar yang cocok
    }

    if (best) {
      return {
        id: `furn-${room.id}-${placed.length + 1}`,
        roomId: room.id,
        kind: best.kind,
        x: best.x,
        y: best.y,
        w: best.w,
        d: best.d,
        rotation: best.rotation,
        level: room.level,
      };
    }
  }

  return null;
}

/**
 * Menghasilkan daftar furnitur skala arsitektural untuk seluruh ruangan pada denah.
 * Wajib menghormati ruang bebas pintu (1.525 m ideal / >= 0.75 m minimum sesuai Permen PUPR 14/2017)
 * dan selalu berada di dalam poligon ruangan.
 */
export function generateFurnitureForLayout(
  rooms: readonly Room[],
  openings: readonly Opening[],
): FurnitureItem[] {
  const result: FurnitureItem[] = [];

  for (const room of rooms) {
    const roomDoors = openings.filter(
      (op) =>
        isDoorType(op) &&
        (op.level === undefined || op.level === room.level) &&
        (op.roomIds ?? (op.roomId ? [op.roomId] : [])).includes(room.id),
    );
    const box = boundingBox(room.polygon);
    const area = box.w * box.h;
    const localPlaced: FurnitureItem[] = [];

    const add = (
      variants: { kind: string; w: number; d: number }[],
      opts?: { rotations?: number[]; wallPad?: number; preferCenter?: boolean; itemPad?: number },
    ) => {
      const item = tryPlaceInRoom(room, roomDoors, localPlaced, variants, opts);
      if (item) localPlaced.push(item);
      return item;
    };

    switch (room.fungsi) {
      case "kamar_utama": {
        const bedVariants =
          area >= 12.5
            ? [
                { kind: "kasur_king", w: FURNITURE_SPECS.kasur_king.w, d: FURNITURE_SPECS.kasur_king.d },
                { kind: "kasur_queen", w: FURNITURE_SPECS.kasur_queen.w, d: FURNITURE_SPECS.kasur_queen.d },
                { kind: "kasur_single", w: FURNITURE_SPECS.kasur_single.w, d: FURNITURE_SPECS.kasur_single.d },
              ]
            : [
                { kind: "kasur_queen", w: FURNITURE_SPECS.kasur_queen.w, d: FURNITURE_SPECS.kasur_queen.d },
                { kind: "kasur_single", w: FURNITURE_SPECS.kasur_single.w, d: FURNITURE_SPECS.kasur_single.d },
              ];
        add(bedVariants, { wallPad: 0.04, itemPad: 0.1 });
        add(
          [
            { kind: "lemari", w: FURNITURE_SPECS.lemari.w, d: FURNITURE_SPECS.lemari.d },
            { kind: "lemari", w: 0.9, d: 0.5 },
          ],
          { wallPad: 0.04, itemPad: 0.1 },
        );
        break;
      }

      case "kamar_tidur": {
        const bedVariants =
          area >= 10.5 && Math.min(box.w, box.h) >= 2.75
            ? [
                { kind: "kasur_queen", w: FURNITURE_SPECS.kasur_queen.w, d: FURNITURE_SPECS.kasur_queen.d },
                { kind: "kasur_single", w: FURNITURE_SPECS.kasur_single.w, d: FURNITURE_SPECS.kasur_single.d },
              ]
            : [
                { kind: "kasur_single", w: FURNITURE_SPECS.kasur_single.w, d: FURNITURE_SPECS.kasur_single.d },
                { kind: "kasur_single", w: 0.85, d: 1.9 },
              ];
        add(bedVariants, { wallPad: 0.04, itemPad: 0.1 });
        add(
          [
            { kind: "lemari", w: FURNITURE_SPECS.lemari.w, d: FURNITURE_SPECS.lemari.d },
            { kind: "lemari", w: 0.9, d: 0.5 },
          ],
          { wallPad: 0.04, itemPad: 0.1 },
        );
        break;
      }

      case "ruang_tamu": {
        add(
          [
            { kind: "sofa", w: FURNITURE_SPECS.sofa.w, d: FURNITURE_SPECS.sofa.d },
            { kind: "sofa", w: 1.45, d: 0.78 },
          ],
          { wallPad: 0.05, itemPad: 0.1 },
        );
        add(
          [
            { kind: "meja_tamu", w: FURNITURE_SPECS.meja_tamu.w, d: FURNITURE_SPECS.meja_tamu.d },
            { kind: "meja_tamu", w: 0.8, d: 0.48 },
          ],
          { wallPad: 0.15, preferCenter: true, itemPad: 0.15 },
        );
        break;
      }

      case "ruang_keluarga": {
        add(
          [
            { kind: "sofa", w: FURNITURE_SPECS.sofa.w, d: FURNITURE_SPECS.sofa.d },
            { kind: "sofa", w: 1.5, d: 0.8 },
          ],
          { wallPad: 0.05, itemPad: 0.1 },
        );
        if (area >= 9.5) {
          add([{ kind: "meja_tamu", w: FURNITURE_SPECS.meja_tamu.w, d: FURNITURE_SPECS.meja_tamu.d }], {
            wallPad: 0.15,
            preferCenter: true,
            itemPad: 0.15,
          });
        }
        break;
      }

      case "ruang_makan": {
        add(
          [
            { kind: "meja_makan", w: FURNITURE_SPECS.meja_makan.w, d: FURNITURE_SPECS.meja_makan.d },
            { kind: "meja_makan", w: 1.15, d: 0.75 },
            { kind: "meja_makan", w: 0.9, d: 0.7 },
          ],
          { wallPad: 0.25, preferCenter: true, itemPad: 0.1 },
        );
        break;
      }

      case "dapur": {
        const ksVariants =
          area >= 5.5
            ? [
                { kind: "kitchen_set_l", w: FURNITURE_SPECS.kitchen_set_l.w, d: FURNITURE_SPECS.kitchen_set_l.d },
                { kind: "kitchen_set_i", w: FURNITURE_SPECS.kitchen_set_i.w, d: FURNITURE_SPECS.kitchen_set_i.d },
                { kind: "kitchen_set_i", w: 1.5, d: 0.55 },
              ]
            : [
                { kind: "kitchen_set_i", w: FURNITURE_SPECS.kitchen_set_i.w, d: FURNITURE_SPECS.kitchen_set_i.d },
                { kind: "kitchen_set_i", w: 1.5, d: 0.55 },
                { kind: "kitchen_set_i", w: 1.2, d: 0.5 },
              ];
        add(ksVariants, { wallPad: 0.03, itemPad: 0.08 });
        add(
          [
            { kind: "kulkas", w: FURNITURE_SPECS.kulkas.w, d: FURNITURE_SPECS.kulkas.d },
            { kind: "kulkas", w: 0.55, d: 0.55 },
          ],
          { wallPad: 0.03, itemPad: 0.08 },
        );
        break;
      }

      case "kamar_mandi": {
        add(
          [
            { kind: "kloset", w: FURNITURE_SPECS.kloset.w, d: FURNITURE_SPECS.kloset.d },
            { kind: "kloset", w: 0.38, d: 0.62 },
          ],
          { wallPad: 0.02, itemPad: 0.04 },
        );
        add(
          [{ kind: "wastafel", w: FURNITURE_SPECS.wastafel.w, d: FURNITURE_SPECS.wastafel.d }],
          { wallPad: 0.02, itemPad: 0.04 },
        );
        add(
          [
            { kind: "shower", w: FURNITURE_SPECS.shower.w, d: FURNITURE_SPECS.shower.d },
            { kind: "bak_mandi", w: FURNITURE_SPECS.bak_mandi.w, d: FURNITURE_SPECS.bak_mandi.d },
            { kind: "shower", w: 0.65, d: 0.65 },
          ],
          { wallPad: 0.02, itemPad: 0.04 },
        );
        break;
      }

      case "carport": {
        // Panjang ruang parkir standar Permen PUPR 14/2017 adalah 5.00 m; jika carport ringkas (3.6-4.9 m), sesuaikan panjang bodi mobil agar tetap di dalam poligon carport.
        const maxLen = Math.max(3.0, round2(Math.max(box.w, box.h) - 0.25));
        const carD = Math.min(FURNITURE_SPECS.mobil.d, maxLen);
        const carW = Math.min(FURNITURE_SPECS.mobil.w, Math.max(1.5, round2(Math.min(box.w, box.h) - 0.3)));
        add(
          [
            { kind: "mobil", w: carW, d: carD },
            { kind: "mobil", w: 1.6, d: Math.min(carD, 3.6) },
          ],
          {
            rotations: box.h >= box.w ? [0] : [90],
            wallPad: 0.1,
            preferCenter: true,
            itemPad: 0.05,
          },
        );
        break;
      }

      case "teras": {
        add([{ kind: "tanaman", w: FURNITURE_SPECS.tanaman.w, d: FURNITURE_SPECS.tanaman.d }], {
          wallPad: 0.04,
          itemPad: 0.08,
        });
        add([{ kind: "kursi", w: FURNITURE_SPECS.kursi.w, d: FURNITURE_SPECS.kursi.d }], {
          wallPad: 0.05,
          itemPad: 0.08,
        });
        break;
      }

      case "kerja": {
        add([{ kind: "meja_tamu", w: 1.2, d: 0.6 }], { wallPad: 0.04, itemPad: 0.08 });
        add([{ kind: "kursi", w: FURNITURE_SPECS.kursi.w, d: FURNITURE_SPECS.kursi.d }], {
          wallPad: 0.05,
          itemPad: 0.08,
        });
        break;
      }

      default:
        break;
    }

    result.push(...localPlaced);
  }

  return result;
}
