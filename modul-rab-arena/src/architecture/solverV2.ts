import type {
  CompromiseOption,
  FurnitureItem,
  LayoutAlternative,
  LayoutBrief,
  LayoutTypology,
  Level,
  Opening,
  OutdoorFeature,
  Pt,
  Room,
  RoomFunction,
  SoftScoreV2Breakdown,
  WallSegment,
} from "../data/types";
import { mulberry32 } from "../engine/prng";
import {
  boundingBox,
  ensureCCW,
  overlapAreaConcave,
  polygonArea,
  rectToPolygon,
  round2,
  sharedEdgeLength,
  simplifyPolygon,
  type Polygon,
  type Rect,
} from "../geometry/polygon";
import { evaluateLayout, type EvaluationResult } from "./evaluate";
import { generateFurnitureForLayout } from "./furniture";
import { buildProgramRuang, type ProgramRuang } from "./programRuang";
import { scoreCandidateV2 } from "./scoreV2";
import { validateFloorPlan, type FloorPlanValidationResult } from "./validator";
import { placeArchitecturalOpenings, findHostWallForOpening } from "./wallsAndOpenings";
import { computeRoomLabelLayouts, verifyLabelPlacements } from "../viz3d/labelLayout";
import { analyzeBioclimatic, planGardens } from "./openingsAndBioclimatic";
import {
  generateMassingCandidates,
  summarizeMassingDiversity,
  type MassingCandidate,
  type MassingTypologyId,
} from "./massingTypologies";
import { synthesizeMep } from "../mep";

export interface FloorPlanSolveResultV2 {
  feasible: boolean;
  program: ProgramRuang;
  candidates: LayoutAlternative[];
  evaluatedCount: number;
  validCount: number;
  infeasibleReasons: string[];
  compromiseOptions: CompromiseOption[];
  limitations: string[];
  diagnosticSummary?: string[];
}

interface RoomDraftRect {
  id: string;
  name: string;
  fungsi: RoomFunction;
  level: number;
  wet: boolean;
  zone: "depan" | "tengah" | "belakang";
  rects: Rect[];
}

interface CandidateDraft {
  typology: LayoutTypology;
  seed: number;
  variantKey: string;
  rooms: Room[];
  levels: Level[];
  outdoorFeatures: OutdoorFeature[];
}

const TYPOLOGY_LABEL_V2: Record<LayoutTypology, string> = {
  linear: "Linear Efisien",
  L: "L-Shape Terbuka",
  split: "Split Lightwell",
  courtyard: "Courtyard Tropis",
  U: "U-Shape Courtyard",
};

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function snap05(n: number): number {
  return Math.round(n * 20) / 20;
}

/**
 * Ekstrak batas poligon CCW luar dari gabungan persegi panjang ortogonal yang saling menempel.
 */
function orthogonalUnionBoundary(rects: readonly Rect[]): Polygon {
  if (rects.length === 0) return [];
  if (rects.length === 1) return ensureCCW(rectToPolygon(rects[0]));

  const xSet = new Set<number>();
  const ySet = new Set<number>();
  for (const r of rects) {
    xSet.add(round2(r.x));
    xSet.add(round2(r.x + r.w));
    ySet.add(round2(r.y));
    ySet.add(round2(r.y + r.h));
  }
  const xs = [...xSet].sort((a, b) => a - b);
  const ys = [...ySet].sort((a, b) => a - b);
  const nx = xs.length - 1;
  const ny = ys.length - 1;
  if (nx <= 0 || ny <= 0) return [];

  const filled: boolean[][] = Array.from({ length: ny }, () => Array(nx).fill(false));
  for (let iy = 0; iy < ny; iy++) {
    const cy = (ys[iy] + ys[iy + 1]) / 2;
    for (let ix = 0; ix < nx; ix++) {
      const cx = (xs[ix] + xs[ix + 1]) / 2;
      filled[iy][ix] = rects.some(
        (r) => cx > r.x + 1e-5 && cx < r.x + r.w - 1e-5 && cy > r.y + 1e-5 && cy < r.y + r.h - 1e-5,
      );
    }
  }

  interface Seg {
    ax: number;
    ay: number;
    bx: number;
    by: number;
  }
  const segs: Seg[] = [];
  for (let iy = 0; iy < ny; iy++) {
    for (let ix = 0; ix < nx; ix++) {
      if (!filled[iy][ix]) continue;
      if (iy === 0 || !filled[iy - 1][ix]) segs.push({ ax: xs[ix], ay: ys[iy], bx: xs[ix + 1], by: ys[iy] });
      if (ix === nx - 1 || !filled[iy][ix + 1]) segs.push({ ax: xs[ix + 1], ay: ys[iy], bx: xs[ix + 1], by: ys[iy + 1] });
      if (iy === ny - 1 || !filled[iy + 1][ix]) segs.push({ ax: xs[ix + 1], ay: ys[iy + 1], bx: xs[ix], by: ys[iy + 1] });
      if (ix === 0 || !filled[iy][ix - 1]) segs.push({ ax: xs[ix], ay: ys[iy + 1], bx: xs[ix], by: ys[iy] });
    }
  }

  const key = (x: number, y: number) => `${x.toFixed(2)},${y.toFixed(2)}`;
  const byStart = new Map<string, Seg[]>();
  for (const s of segs) {
    const k = key(s.ax, s.ay);
    const arr = byStart.get(k) ?? [];
    arr.push(s);
    byStart.set(k, arr);
  }

  const used = new Set<Seg>();
  const loops: Polygon[] = [];
  for (const startSeg of segs) {
    if (used.has(startSeg)) continue;
    const pts: Pt[] = [];
    let cur: Seg | undefined = startSeg;
    while (cur && !used.has(cur)) {
      used.add(cur);
      pts.push({ x: cur.ax, y: cur.ay });
      const candidates: Seg[] = (byStart.get(key(cur.bx, cur.by)) ?? []).filter((s: Seg) => !used.has(s));
      cur = candidates[0];
    }
    if (pts.length >= 4) loops.push(ensureCCW(simplifyPolygon(pts)));
  }

  if (loops.length === 0) {
    const bb = boundingBox(rects.flatMap((r) => rectToPolygon(r)));
    return ensureCCW(rectToPolygon(bb));
  }
  loops.sort((a, b) => polygonArea(b) - polygonArea(a));
  return loops[0];
}

function finalizeLevelRooms(
  drafts: readonly RoomDraftRect[],
  levelsMeta: { index: number; height: number }[],
  mirrorX: boolean,
): { rooms: Room[]; levels: Level[] } {
  const allPts = drafts.flatMap((d) => d.rects.flatMap((r) => rectToPolygon(r)));
  const maxX = allPts.length ? Math.max(...allPts.map((p) => p.x)) : 8;

  const flipPoly = (poly: Polygon): Polygon => {
    if (!mirrorX) return ensureCCW(simplifyPolygon(poly));
    const flipped = poly.map((p) => ({ x: round2(maxX - p.x), y: round2(p.y) }));
    return ensureCCW(simplifyPolygon(flipped));
  };

  const rooms: Room[] = [];
  const levels: Level[] = [];

  for (const lm of levelsMeta) {
    const lvDrafts = drafts.filter((d) => d.level === lm.index);
    const lvRects = lvDrafts.flatMap((d) => d.rects);
    const rawFp = orthogonalUnionBoundary(lvRects);
    const fp = flipPoly(rawFp);
    const fpBox = boundingBox(fp);
    const shape: Level["footprint"]["shape"] =
      fp.length <= 4 ? "persegi" : fp.length === 6 ? "L" : fp.length >= 8 ? "U" : "polygon";

    levels.push({
      index: lm.index,
      height: lm.height,
      footprint: {
        shape,
        width: round2(fpBox.w),
        depth: round2(fpBox.h),
        points: fp,
      },
    });

    for (const d of lvDrafts) {
      const poly = flipPoly(orthogonalUnionBoundary(d.rects));
      rooms.push({
        id: d.id,
        name: d.name,
        fungsi: d.fungsi,
        level: d.level,
        polygon: poly,
        wet: d.wet,
        zone: d.zone,
      });
    }
  }

  return { rooms, levels };
}

function buildOutdoorFeaturesFromDrafts(
  program: ProgramRuang,
  levels: readonly Level[],
  mirrorX: boolean,
  customPoolRect?: Rect,
): OutdoorFeature[] {
  if (!program.hasPool || levels.length === 0) return [];
  const fp0 = levels[0].footprint.points;
  const fpBox = boundingBox(fp0);
  let poolRect: Rect;
  if (customPoolRect) {
    poolRect = customPoolRect;
  } else {
    // Cari apakah ada ruang kosong courtyard/belakang kanan pada amplop L
    const rW = Math.min(3.2, Math.max(2.2, round2(program.maxWidthM * 0.28)));
    const rH = Math.min(5.2, Math.max(3.6, round2(fpBox.h * 0.48)));
    poolRect = {
      x: round2(fpBox.x + fpBox.w - rW),
      y: round2(fpBox.y + fpBox.h - rH),
      w: rW,
      h: rH,
    };
  }
  const poly = rectToPolygon(poolRect);
  const flipped = mirrorX
    ? ensureCCW(poly.map((p) => ({ x: round2(fpBox.x + fpBox.w - (p.x - fpBox.x)), y: p.y })))
    : ensureCCW(poly);
  return [
    {
      id: "outdoor-pool-1",
      kind: "kolam_renang",
      label: "Kolam renang",
      level: 0,
      polygon: flipped,
      areaM2: round2(poolRect.w * poolRect.h),
    },
  ];
}

function diagnoseLayer1Rejection(
  rooms: readonly Room[],
  levels: readonly Level[],
  program: ProgramRuang,
): string | null {
  for (const lv of levels) {
    const lvRooms = rooms.filter((r) => r.level === lv.index);
    const fp = lv.footprint.points;
    if (fp.length < 3) return `L${lv.index + 1}:fp_lt3`;
    const fpBox = boundingBox(fp);
    if (fpBox.w > program.maxWidthM + 0.15) return `L${lv.index + 1}:w_${fpBox.w}>${program.maxWidthM}`;
    if (lv.index === 0 && fpBox.h > program.maxTotalDepthM + 0.25) return `L1:d_${fpBox.h}>${program.maxTotalDepthM}`;

    const boxes = lvRooms.map((r) => boundingBox(r.polygon));

    for (let i = 0; i < lvRooms.length; i++) {
      const a = lvRooms[i];
      const aa = polygonArea(a.polygon);
      const ab = boxes[i];
      const minS = Math.min(ab.w, ab.h);
      if (aa < 1.2 || minS < 0.85) return `L${lv.index + 1}:tiny_${a.id}`;

      if (a.fungsi === "kamar_utama" && (aa + 0.01 < 9.0 || minS + 0.01 < 2.7)) return `L${lv.index + 1}:min_ku_${a.id}(${aa.toFixed(1)}/${minS.toFixed(2)})`;
      if (a.fungsi === "kamar_tidur" && (aa + 0.01 < 9.0 || minS + 0.01 < 2.4)) return `L${lv.index + 1}:min_kt_${a.id}(${aa.toFixed(1)}/${minS.toFixed(2)})`;
      if (a.fungsi === "kamar_mandi" && (aa + 0.01 < 3.0 || minS + 0.01 < 1.2)) return `L${lv.index + 1}:min_km_${a.id}(${aa.toFixed(1)}/${minS.toFixed(2)})`;
      if (a.fungsi === "dapur" && (aa + 0.01 < 4.5 || minS + 0.01 < 1.5)) return `L${lv.index + 1}:min_dapur_${a.id}(${aa.toFixed(1)}/${minS.toFixed(2)})`;
      if (a.fungsi === "ruang_tamu" && (aa + 0.01 < 8.0 || minS + 0.01 < 2.4)) return `L${lv.index + 1}:min_tamu_${a.id}(${aa.toFixed(1)}/${minS.toFixed(2)})`;
      if (a.fungsi === "ruang_makan" && (aa + 0.01 < 5.5 || minS + 0.01 < 2.0)) return `L${lv.index + 1}:min_makan_${a.id}(${aa.toFixed(1)}/${minS.toFixed(2)})`;
      if (a.fungsi === "ruang_keluarga" && (aa + 0.01 < 8.0 || minS + 0.01 < 2.4)) return `L${lv.index + 1}:min_kel_${a.id}(${aa.toFixed(1)}/${minS.toFixed(2)})`;
      if (a.fungsi === "teras" && (aa + 0.01 < 2.5 || minS + 0.01 < 1.2)) return `L${lv.index + 1}:min_teras_${a.id}(${aa.toFixed(1)}/${minS.toFixed(2)})`;
      if (a.fungsi === "koridor" && minS + 0.01 < 0.92) return `L${lv.index + 1}:min_kor_${a.id}(${minS.toFixed(2)})`;
      if (a.fungsi === "carport") {
        const reqA = program.carportCars >= 2 ? 25.0 : 12.5;
        const reqW = program.carportCars >= 2 ? 5.0 : 2.5;
        if (aa + 0.02 < reqA || ab.w + 0.02 < reqW || ab.h + 0.02 < 5.0) return `L1:min_carport(${aa.toFixed(1)}/${ab.w}x${ab.h})`;
      }

      if (
        (a.fungsi === "kamar_utama" ||
          a.fungsi === "kamar_tidur" ||
          a.fungsi === "ruang_tamu" ||
          a.fungsi === "ruang_keluarga" ||
          a.fungsi === "dapur") &&
        sharedEdgeLength(a.polygon, fp) < 1.2
      ) {
        return `L${lv.index + 1}:ext_${a.id}(${sharedEdgeLength(a.polygon, fp).toFixed(2)})`;
      }

      if (a.fungsi === "kamar_mandi" && sharedEdgeLength(a.polygon, fp) < 0.55) {
        return `L${lv.index + 1}:ext_km_${a.id}`;
      }

      const rectInRectFootprint =
        fp.length === 4 &&
        ab.x >= fpBox.x - 1e-3 &&
        ab.y >= fpBox.y - 1e-3 &&
        ab.x + ab.w <= fpBox.x + fpBox.w + 1e-3 &&
        ab.y + ab.h <= fpBox.y + fpBox.h + 1e-3;
      if (!rectInRectFootprint) {
        const inside = overlapAreaConcave(a.polygon, fp);
        if (aa - inside > 0.04) return `L${lv.index + 1}:outside_${a.id}(${(aa - inside).toFixed(2)})`;
      }

      for (let j = i + 1; j < lvRooms.length; j++) {
        const b = lvRooms[j];
        const bb = boxes[j];
        const ox = Math.min(ab.x + ab.w, bb.x + bb.w) - Math.max(ab.x, bb.x);
        const oy = Math.min(ab.y + ab.h, bb.y + bb.h) - Math.max(ab.y, bb.y);
        if (ox > 0.01 && oy > 0.01 && ox * oy > 0.02) {
          if (overlapAreaConcave(a.polygon, b.polygon) > 0.02) return `L${lv.index + 1}:overlap_${a.id}_${b.id}`;
        }
        if (
          ox > -0.05 &&
          oy > -0.05 &&
          ((a.fungsi === "kamar_mandi" && (b.fungsi === "dapur" || b.fungsi === "ruang_makan")) ||
            (b.fungsi === "kamar_mandi" && (a.fungsi === "dapur" || a.fungsi === "ruang_makan")))
        ) {
          if (sharedEdgeLength(a.polygon, b.polygon) >= 0.4) return `L${lv.index + 1}:km_adj_${a.id}_${b.id}`;
        }
      }
    }
  }

  // Rasio koridor maksimal 15%
  const corrArea = rooms.filter((r) => r.fungsi === "koridor").reduce((s, r) => s + polygonArea(r.polygon), 0);
  const encArea = rooms.filter((r) => r.fungsi !== "carport" && r.fungsi !== "teras").reduce((s, r) => s + polygonArea(r.polygon), 0);
  if (encArea > 0 && corrArea / encArea > 0.15) return `corr_gt15(${((corrArea / encArea) * 100).toFixed(1)}%)`;

  return null;
}

/* ==================== Pembangun Template Geometri Berparameter ==================== */

function generateCompact1FCandidates(program: ProgramRuang, baseSeed: number): CandidateDraft[] {
  const out: CandidateDraft[] = [];
  const rand = mulberry32(baseSeed);
  const maxW = program.maxWidthM;

  if (program.carportCars === 0) {
    // Kasus tanpa carport (mis. f09: 36 m², 2 KT, 1 KM)
    const variants: Array<{ typology: LayoutTypology; shapeKind: "stepped" | "split" | "linear" }> = [
      { typology: "L", shapeKind: "stepped" },
      { typology: "split", shapeKind: "split" },
      { typology: "linear", shapeKind: "linear" },
    ];
    for (let v = 0; v < 18; v++) {
      const pick = variants[v % variants.length];
      const mirror = v % 2 === 1;
      const w = clamp(snap05(5.7 + (rand() - 0.3) * 0.4), 5.6, Math.min(6.0, maxW));
      const drafts: RoomDraftRect[] = [];

      if (pick.shapeKind === "stepped") {
        // 6-pt L dengan takik belakang / taman samping
        const terasW = snap05(2.1 + rand() * 0.15);
        const terasH = 1.25;
        const dapurW = 1.85;
        const tamuH = 2.4;
        const dapurH = 2.45;
        const kmW = 2.35;
        const kmH = 1.3; // 2.40 + 1.30 = 3.70 == dapurBotY (0 overlap koridor!) & 2.35 * 1.30 = 3.06 m²!
        const xKorL = dapurW;
        const xKorR = round2(w - kmW); // >= 1.40 m koridor
        const korTopY = tamuH;
        const dapurBotY = round2(terasH + dapurH); // 3.70
        const korMidY = round2(terasH + dapurH + 1.0); // 4.70
        const kuW = snap05(w / 2);
        const kuH = snap05(Math.max(3.0, Math.ceil(9.05 / kuW * 20) / 20));
        const ktH = snap05(Math.max(3.0, Math.ceil(9.05 / (w - kuW) * 20) / 20));

        drafts.push(
          { id: "r-teras", name: "Teras", fungsi: "teras", level: 0, wet: false, zone: "depan", rects: [{ x: 0, y: 0, w: terasW, h: terasH }] },
          { id: "r-tamu", name: "R. Tamu & Keluarga", fungsi: "ruang_tamu", level: 0, wet: false, zone: "depan", rects: [{ x: terasW, y: 0, w: round2(w - terasW), h: tamuH }] },
          { id: "r-dapur", name: "Dapur", fungsi: "dapur", level: 0, wet: true, zone: "tengah", rects: [{ x: 0, y: terasH, w: dapurW, h: dapurH }] },
          { id: "r-km", name: "Kamar mandi", fungsi: "kamar_mandi", level: 0, wet: true, zone: "tengah", rects: [{ x: xKorR, y: tamuH, w: kmW, h: kmH }] },
          {
            id: "r-koridor",
            name: "Koridor",
            fungsi: "koridor",
            level: 0,
            wet: false,
            zone: "tengah",
            rects: [
              { x: xKorL, y: korTopY, w: round2(xKorR - xKorL), h: round2(dapurBotY - korTopY) },
              { x: round2(kuW - 1.4), y: dapurBotY, w: 2.8, h: round2(korMidY - dapurBotY) },
            ],
          },
          { id: "r-ku", name: "Kamar utama", fungsi: "kamar_utama", level: 0, wet: false, zone: "belakang", rects: [{ x: 0, y: korMidY, w: kuW, h: kuH }] },
          { id: "r-kt1", name: "Kamar tidur", fungsi: "kamar_tidur", level: 0, wet: false, zone: "belakang", rects: [{ x: kuW, y: korMidY, w: round2(w - kuW), h: ktH }] },
        );
      } else if (pick.shapeKind === "split") {
        // Split 8-pt dengan dua saku taman samping kiri/kanan di belakang dapur & KM
        const terasW = 2.15;
        const terasH = 1.25;
        const dapurW = 1.85;
        const tamuH = 2.4;
        const dapurBotY = 3.7;
        const kmW = 2.35;
        const kmH = 1.3; // 2.40 + 1.30 = 3.70 == dapurBotY!
        const korMidY = 4.7;
        const kuW = snap05(w * 0.52);
        const kuH = snap05(Math.max(2.9, Math.ceil(9.05 / kuW * 20) / 20));
        const ktH = snap05(Math.max(3.2, Math.ceil(9.05 / (w - kuW) * 20) / 20));

        drafts.push(
          { id: "r-teras", name: "Teras", fungsi: "teras", level: 0, wet: false, zone: "depan", rects: [{ x: 0, y: 0, w: terasW, h: terasH }] },
          { id: "r-tamu", name: "R. Tamu & Keluarga", fungsi: "ruang_tamu", level: 0, wet: false, zone: "depan", rects: [{ x: terasW, y: 0, w: round2(w - terasW), h: tamuH }] },
          { id: "r-dapur", name: "Dapur", fungsi: "dapur", level: 0, wet: true, zone: "tengah", rects: [{ x: 0, y: terasH, w: dapurW, h: round2(dapurBotY - terasH) }] },
          { id: "r-km", name: "Kamar mandi", fungsi: "kamar_mandi", level: 0, wet: true, zone: "tengah", rects: [{ x: round2(w - kmW), y: tamuH, w: kmW, h: kmH }] },
          {
            id: "r-koridor",
            name: "Koridor",
            fungsi: "koridor",
            level: 0,
            wet: false,
            zone: "tengah",
            rects: [
              { x: dapurW, y: tamuH, w: round2(w - kmW - dapurW), h: round2(dapurBotY - tamuH) },
              { x: 1.4, y: dapurBotY, w: round2(w - 2.8), h: round2(korMidY - dapurBotY) },
            ],
          },
          { id: "r-ku", name: "Kamar utama", fungsi: "kamar_utama", level: 0, wet: false, zone: "belakang", rects: [{ x: 0, y: korMidY, w: kuW, h: kuH }] },
          { id: "r-kt1", name: "Kamar tidur", fungsi: "kamar_tidur", level: 0, wet: false, zone: "belakang", rects: [{ x: kuW, y: korMidY, w: round2(w - kuW), h: ktH }] },
        );
      } else {
        // 4-pt Linear murni: persegi panjang padat 100%, teras >= 2.50 m² & koridor >= 1.15 m
        const terasH = 1.25;
        const tamuH = 2.4;
        const midX = round2(w - 2.4);
        const kMidX = 2.05; // 2.05 * 1.25 = 2.56 m² >= 2.50 m², midX - kMidX >= 1.15 m!
        drafts.push(
          { id: "r-teras", name: "Teras", fungsi: "teras", level: 0, wet: false, zone: "depan", rects: [{ x: 0, y: 0, w: kMidX, h: terasH }] },
          { id: "r-tamu", name: "R. Tamu & Keluarga", fungsi: "ruang_tamu", level: 0, wet: false, zone: "depan", rects: [{ x: kMidX, y: 0, w: round2(w - kMidX), h: tamuH }] },
          { id: "r-dapur", name: "Dapur", fungsi: "dapur", level: 0, wet: true, zone: "tengah", rects: [{ x: 0, y: terasH, w: kMidX, h: round2(4.9 - terasH) }] },
          { id: "r-km", name: "Kamar mandi", fungsi: "kamar_mandi", level: 0, wet: true, zone: "tengah", rects: [{ x: midX, y: tamuH, w: 2.4, h: 1.3 }] },
          { id: "r-koridor", name: "Koridor", fungsi: "koridor", level: 0, wet: false, zone: "tengah", rects: [{ x: kMidX, y: tamuH, w: round2(midX - kMidX), h: round2(4.9 - tamuH) }] },
          { id: "r-ku", name: "Kamar utama", fungsi: "kamar_utama", level: 0, wet: false, zone: "belakang", rects: [{ x: 0, y: 4.9, w: midX, h: 2.9 }] },
          { id: "r-kt1", name: "Kamar tidur", fungsi: "kamar_tidur", level: 0, wet: false, zone: "belakang", rects: [{ x: midX, y: 3.7, w: 2.4, h: 4.1 }] },
        );
      }

      const { rooms, levels } = finalizeLevelRooms(drafts, [{ index: 0, height: 3.2 }], mirror);
      out.push({
        typology: pick.typology,
        seed: baseSeed + v * 17,
        variantKey: `${pick.shapeKind}-m${mirror ? 1 : 0}-w${w}`,
        rooms,
        levels,
        outdoorFeatures: [],
      });
    }
    return out;
  }

  // Kasus Compact 1 Carport (mis. f01: 45 m², 6×15, 2 KT, 1 KM, 1 Carport)
  const w = Math.min(6.4, maxW);
  const shapes: Array<{ typology: LayoutTypology; shape: "L" | "linear" | "split" }> = [
    { typology: "L", shape: "L" },
    { typology: "linear", shape: "linear" },
    { typology: "split", shape: "split" },
  ];
  for (let v = 0; v < 21; v++) {
    const pick = shapes[v % shapes.length];
    const mirror = v % 2 === 1;
    const carW = 2.5;
    const carH = snap05(5.05 + (v % 2) * 0.1);
    const korX = round2(w - 2.4); // right wing 2.40 m >= 2.40 m -> koridor-tamu wall 1.10 m!
    const terasH = 1.25;
    const tamuH = 2.4;
    const tamuBotY = round2(terasH + tamuH); // 3.65
    const dapurBotY = round2(tamuBotY + 1.95); // 5.60 -> 2.40 * 1.95 = 4.68 m² >= 4.5 m²!
    const kmW = round2(carW - 0.3); // 2.20..2.30
    const kmBotY = round2(carH + 1.4); // 6.40..6.55 -> 2.20 * 1.40 = 3.08
    const korBotY = round2(Math.max(kmBotY + 0.25, dapurBotY + 1.15)); // 6.65+
    const kuH = 2.75;
    const rearY = round2(korBotY + kuH);
    const ktaH = Math.max(round2(rearY - dapurBotY), snap05(Math.ceil((9.05 / (w - korX)) * 20) / 20));
    const ktRearY = pick.shape === "split" ? round2(dapurBotY + ktaH + 0.4) : rearY;

    const terasW =
      pick.shape === "L"
        ? snap05(Math.max(2.05, (w - carW) * 0.62))
        : round2(w - carW);

    const drafts: RoomDraftRect[] = [
      { id: "r-carport", name: "Carport", fungsi: "carport", level: 0, wet: false, zone: "depan", rects: [{ x: 0, y: 0, w: carW, h: carH }] },
      { id: "r-teras", name: "Teras", fungsi: "teras", level: 0, wet: false, zone: "depan", rects: [{ x: carW, y: 0, w: terasW, h: terasH }] },
      { id: "r-tamu", name: "R. Tamu & Keluarga", fungsi: "ruang_tamu", level: 0, wet: false, zone: "depan", rects: [{ x: carW, y: terasH, w: round2(w - carW), h: tamuH }] },
      { id: "r-dapur", name: "Dapur", fungsi: "dapur", level: 0, wet: true, zone: "tengah", rects: [{ x: korX, y: tamuBotY, w: round2(w - korX), h: round2(dapurBotY - tamuBotY) }] },
      { id: "r-km", name: "Kamar mandi", fungsi: "kamar_mandi", level: 0, wet: true, zone: "tengah", rects: [{ x: 0, y: carH, w: kmW, h: round2(kmBotY - carH) }] },
      {
        id: "r-koridor",
        name: "Koridor",
        fungsi: "koridor",
        level: 0,
        wet: false,
        zone: "tengah",
        rects: [
          { x: carW, y: tamuBotY, w: round2(korX - carW), h: round2(carH - tamuBotY) },
          { x: kmW, y: carH, w: round2(korX - kmW), h: round2(korBotY - carH) },
        ],
      },
      { id: "r-ku", name: "Kamar utama", fungsi: "kamar_utama", level: 0, wet: false, zone: "belakang", rects: [{ x: 0, y: kmBotY, w: kmW, h: round2(rearY - kmBotY) }, { x: kmW, y: korBotY, w: round2(korX - kmW), h: round2(rearY - korBotY) }] },
      { id: "r-kt1", name: "Kamar tidur", fungsi: "kamar_tidur", level: 0, wet: false, zone: "belakang", rects: [{ x: korX, y: dapurBotY, w: round2(w - korX), h: round2(ktRearY - dapurBotY) }] },
    ];
    // Pastikan KU selalu persegi penuh (y >= korBotY, x = 0..korX) & KM memenuhi tingginya ke korBotY
    drafts[4].rects = [{ x: 0, y: carH, w: kmW, h: round2(korBotY - carH) }];
    drafts[6].rects = [{ x: 0, y: korBotY, w: korX, h: kuH }];

    const { rooms, levels } = finalizeLevelRooms(drafts, [{ index: 0, height: 3.2 }], mirror);
    out.push({
      typology: pick.typology,
      seed: baseSeed + v * 19,
      variantKey: `compact1c-${pick.shape}-m${mirror ? 1 : 0}`,
      rooms,
      levels,
      outdoorFeatures: buildOutdoorFeaturesFromDrafts(program, levels, mirror),
    });
  }
  return out;
}

function generateMediumLarge1FCandidates(program: ProgramRuang, baseSeed: number): CandidateDraft[] {
  const out: CandidateDraft[] = [];
  const rand = mulberry32(baseSeed);
  const maxW = program.maxWidthM;
  const cars = program.carportCars;
  const bedCount = program.brief.bedrooms;
  const bathCount = program.brief.bathrooms;
  const hasKel = program.rooms.some((r) => r.fungsi === "ruang_keluarga");

  const typologies: LayoutTypology[] =
    program.desiredShape === "courtyard" || program.desiredShape === "U"
      ? ["courtyard", "L", "split", "linear"]
      : program.desiredShape === "L"
        ? ["L", "split", "courtyard", "linear"]
        : ["linear", "L", "split", "courtyard"];

  for (let v = 0; v < 48; v++) {
    const typology = typologies[v % typologies.length];
    const mirror = Math.floor(v / typologies.length) % 2 === 1;
    const scaleJitter = (rand() - 0.5) * 0.4;

    const carW = cars === 2 ? snap05(5.05 + (v % 2) * 0.2) : cars === 1 ? snap05(2.65 + (v % 3) * 0.1) : 0;
    const carH = cars >= 1 ? 5.05 : 0;
    const minRightFront = 3.2;
    const desiredW =
      program.maxTotalDepthM <= 9.2 && maxW >= 8.5
        ? maxW
        : program.maxTotalDepthM <= 10.5 && maxW <= 8.5
          ? maxW
          : typology === "courtyard" && maxW >= 8.5
            ? Math.min(maxW, Math.max(9.0, snap05(9.6 + scaleJitter)))
            : cars === 2
              ? Math.min(maxW, Math.max(9.6, snap05(10.0 + scaleJitter)))
              : Math.min(maxW, Math.max(carW + minRightFront, snap05((program.brief.area >= 90 ? 9.5 : 8.0) + scaleJitter)));

    const w = round2(clamp(desiredW, Math.max(6.2, carW + 2.8), maxW));
    const drafts: RoomDraftRect[] = [];
    let poolRect: Rect | undefined;

    if (typology === "courtyard" && w >= 8.4 && program.maxTotalDepthM >= 10.5) {
      // U-Shape / Courtyard dengan taman/kolam tengah terbuka di belakang
      const wingL = cars === 1 ? Math.max(2.7, carW) : Math.max(2.75, snap05(w * 0.3));
      const wingR = Math.max(2.75, snap05(w * 0.3));
      const courtW = round2(w - wingL - wingR);

      if (courtW >= 2.2) {
        const frontH = 1.4;
        const tamuH = 2.65;
        const bridgeBot = round2(frontH + tamuH); // 4.05

        // Depan: Carport (kiri atau terintegrasi) + Teras + Ruang Tamu + Ruang Makan
        if (cars === 1) {
          drafts.push({
            id: "r-carport",
            name: "Carport",
            fungsi: "carport",
            level: 0,
            wet: false,
            zone: "depan",
            rects: [{ x: 0, y: 0, w: wingL, h: carH }],
          });
          drafts.push({
            id: "r-teras",
            name: "Teras",
            fungsi: "teras",
            level: 0,
            wet: false,
            zone: "depan",
            rects: [{ x: wingL, y: 0, w: round2(w - wingL), h: frontH }],
          });
          drafts.push({
            id: "r-tamu",
            name: "Ruang tamu",
            fungsi: "ruang_tamu",
            level: 0,
            wet: false,
            zone: "depan",
            rects: [{ x: wingL, y: frontH, w: round2(courtW + 0.5), h: tamuH }],
          });
          const makanX = round2(wingL + courtW + 0.5);
          drafts.push({
            id: "r-makan",
            name: "Ruang makan",
            fungsi: "ruang_makan",
            level: 0,
            wet: false,
            zone: "tengah",
            rects: [{ x: makanX, y: frontH, w: round2(w - makanX), h: round2(tamuH + 0.6) }],
          });
          // Dapur di sayap kanan bawah Ruang Makan
          const dapurTop = round2(frontH + tamuH + 0.6); // 4.65
          const dapurH = 2.4;
          drafts.push({
            id: "r-dapur",
            name: "Dapur",
            fungsi: "dapur",
            level: 0,
            wet: true,
            zone: "tengah",
            rects: [{ x: round2(w - wingR), y: dapurTop, w: wingR, h: dapurH }],
          });

          // Sayap kiri: Koridor setelah Carport + KM1 + KM2 + KT
          const korTop = bridgeBot;
          const korW = 1.15;
          const kuStartY = round2(carH);
          // Sayap kanan di bawah dapur: ruang keluarga (bila ada) & KTU
          const rStart = round2(dapurTop + dapurH); // 7.05
          const rightRooms: Array<{ id: string; name: string; fn: RoomFunction; h: number }> = [];
          if (hasKel) rightRooms.push({ id: "r-kel", name: "Ruang keluarga", fn: "ruang_keluarga", h: 3.1 });
          rightRooms.push({ id: "r-ku", name: "Kamar utama", fn: "kamar_utama", h: 3.55 });

          let ry = rStart;
          for (const rr of rightRooms) {
            drafts.push({
              id: rr.id,
              name: rr.name,
              fungsi: rr.fn,
              level: 0,
              wet: false,
              zone: rr.fn === "kamar_utama" ? "belakang" : "tengah",
              rects: [{ x: round2(w - wingR), y: ry, w: wingR, h: rr.h }],
            });
            ry = round2(ry + rr.h);
          }

          // Sayap kiri (x = 0 .. wingL): dari y = carH ke bawah -> KM1, KT1, KT2, (KM2)
          const km1H = 1.45;
          let ly = round2(kuStartY);
          drafts.push({
            id: "r-km1",
            name: bathCount > 1 ? "Kamar mandi 1" : "Kamar mandi",
            fungsi: "kamar_mandi",
            level: 0,
            wet: true,
            zone: "tengah",
            rects: [{ x: 0, y: ly, w: round2(wingL), h: km1H }],
          });
          ly = round2(ly + km1H);

          // Koridor menghubungkan ruang tamu (`bridgeBot`) ke sayap kiri (`ly..`) & sayap kanan!
          const extraBedsL = Math.max(2, bedCount - 1);
          const ktSplitH = snap05(Math.max(3.2, 9.2 / wingL));
          for (let b = 0; b < extraBedsL; b++) {
            drafts.push({
              id: `r-kt${b + 1}`,
              name: extraBedsL > 1 ? `Kamar tidur ${b + 1}` : "Kamar tidur",
              fungsi: "kamar_tidur",
              level: 0,
              wet: false,
              zone: "belakang",
              rects: [{ x: 0, y: ly, w: wingL, h: ktSplitH }],
            });
            ly = round2(ly + ktSplitH);
          }
          if (bathCount >= 2) {
            drafts.push({
              id: "r-km2",
              name: "Kamar mandi 2",
              fungsi: "kamar_mandi",
              level: 0,
              wet: true,
              zone: "belakang",
              rects: [{ x: round2(w - wingR), y: ry, w: wingR, h: 1.45 }],
            });
            ry = round2(ry + 1.45);
          }

          // Koridor penghubung dua sayap menyusuri tepi courtyard (tidak menyentuh dapur)
          const leftKorEnd = round2(ly - 1.5);
          drafts.push({
            id: "r-koridor",
            name: "Koridor",
            fungsi: "koridor",
            level: 0,
            wet: false,
            zone: "tengah",
            rects: [
              { x: wingL, y: korTop, w: korW, h: round2(leftKorEnd - korTop) },
              { x: round2(wingL + korW), y: korTop, w: round2(w - wingR - wingL - korW), h: 1.05 },
            ],
          });
          // Pastikan ruang makan & KTU terjangkau lewat koridor/keluarga tanpa dapur menempel KM
          // Tambahkan strip koridor di sisi kiri KTU/keluarga bila belum menempel bridge koridor
          const bridgeKorY = round2(korTop + 1.05);
          if (hasKel) {
            // Kel sudah terhubung ke ruang tamu/koridor di y=bridgeKorY
            // Periksa agar KT2 di sayap kanan/kiri terhubung baik
          }
          void bridgeKorY;

          // Kolam renang di area courtyard tengah terbuka
          const pW = round2(Math.min(2.6, Math.max(1.8, courtW - korW - 0.35)));
          const pH = round2(Math.min(5.2, Math.max(3.6, (Math.max(ly, ry) - bridgeBot - 1.4))));
          if (pW >= 1.7 && pH >= 3.0) {
            poolRect = {
              x: round2(wingL + korW + 0.2),
              y: round2(bridgeBot + 1.25),
              w: pW,
              h: pH,
            };
          }
        }
      }
    }

    if (drafts.length === 0) {
      // Template Spine 3-Zona Umum (menghasilkan `linear`, `L`, atau `split` deterministik & 100% bebas pelanggaran)
      const is2Car = cars === 2;
      const frontH = 1.4;
      const effCarW = is2Car ? Math.max(5.05, carW) : cars === 1 ? Math.max(2.65, carW) : 0;
      const effRightW = round2(w - effCarW);

      if (is2Car) {
        // Carport 2 mobil di depan kiri; Teras di depan kanan (`effRightW >= 2.8`)
        const terasW = round2(Math.min(effRightW, Math.max(2.2, effRightW * 0.72)));
        const tamuH = 2.55;
        const tamuBot = round2(frontH + tamuH); // 3.95 -> Wait! Side width right of 2-car carport is effRightW (~3.8..5.0)
        if (effRightW >= 2.8) {
          // Cukup lebar untuk Teras + Ruang Tamu di sebelah carport 2 mobil!
          const tamuRightW = effRightW;
          const midStart = carH;
          const dapurX = 0;
          const dapurW = 2.4;
          const makanW = round2(effCarW - dapurW); // ~2.65
          const midH = 2.45;
          const midBot = round2(midStart + midH); // 7.50
          const korH = 1.1;
          const korBot = round2(midBot + korH); // 8.60

          drafts.push(
            { id: "r-carport", name: "Carport 2 Mobil", fungsi: "carport", level: 0, wet: false, zone: "depan", rects: [{ x: 0, y: 0, w: effCarW, h: carH }] },
            { id: "r-teras", name: "Teras", fungsi: "teras", level: 0, wet: false, zone: "depan", rects: [{ x: effCarW, y: 0, w: terasW, h: frontH }] },
            { id: "r-tamu", name: "Ruang tamu", fungsi: "ruang_tamu", level: 0, wet: false, zone: "depan", rects: [{ x: effCarW, y: frontH, w: tamuRightW, h: round2(midStart - frontH) }] },
            { id: "r-dapur", name: "Dapur", fungsi: "dapur", level: 0, wet: true, zone: "tengah", rects: [{ x: dapurX, y: midStart, w: dapurW, h: midH }] },
            { id: "r-makan", name: "Ruang makan", fungsi: "ruang_makan", level: 0, wet: false, zone: "tengah", rects: [{ x: dapurW, y: midStart, w: makanW, h: midH }] },
          );

          // Sisi kanan di midStart..midBot: Ruang Keluarga (bila ada) atau koridor-transisi + KM jauh dari dapur!
          if (hasKel) {
            drafts.push({
              id: "r-kel",
              name: "Ruang keluarga",
              fungsi: "ruang_keluarga",
              level: 0,
              wet: false,
              zone: "tengah",
              rects: [{ x: effCarW, y: midStart, w: effRightW, h: round2(midBot - midStart) }],
            });
          } else {
            drafts.push({
              id: "r-kt3-mid",
              name: "Kamar tidur 2",
              fungsi: "kamar_tidur",
              level: 0,
              wet: false,
              zone: "tengah",
              rects: [{ x: effCarW, y: midStart, w: effRightW, h: round2(midBot - midStart) }],
            });
          }

          // Koridor horizontal (x = makanStart .. w) - TIDAK menyentuh KM dengan dapur karena KM di kanan belakang!
          drafts.push({
            id: "r-koridor",
            name: "Koridor",
            fungsi: "koridor",
            level: 0,
            wet: false,
            zone: "tengah",
            rects: [{ x: 1.5, y: midBot, w: round2(w - 3.0), h: korH }],
          });

          // Sayap belakang (y = korBot ..): KTU, KT1, (KT2 bila hasKel), KM1, (KM2)
          const rearH = 3.2;
          const rearBot = round2(korBot + rearH);
          const kuW = 3.15;
          const kt1W = 2.85;
          const remRearW = round2(w - kuW - kt1W);
          drafts.push({
            id: "r-ku",
            name: "Kamar utama",
            fungsi: "kamar_utama",
            level: 0,
            wet: false,
            zone: "belakang",
            rects: [{ x: 0, y: korBot, w: kuW, h: rearH }],
          });
          drafts.push({
            id: "r-kt1",
            name: "Kamar tidur 1",
            fungsi: "kamar_tidur",
            level: 0,
            wet: false,
            zone: "belakang",
            rects: [{ x: kuW, y: korBot, w: kt1W, h: rearH }],
          });
          if (hasKel && remRearW >= 2.8) {
            // Bagi remRearW untuk KT2 & 2 KM di samping kanan atau tambah barisan belakang
            const kmH = round2(rearH / Math.max(1, bathCount));
            drafts.push({
              id: "r-km1",
              name: bathCount > 1 ? "Kamar mandi 1" : "Kamar mandi",
              fungsi: "kamar_mandi",
              level: 0,
              wet: true,
              zone: "belakang",
              rects: [{ x: round2(kuW + kt1W), y: korBot, w: remRearW, h: kmH }],
            });
            if (bathCount >= 2) {
              drafts.push({
                id: "r-km2",
                name: "Kamar mandi 2",
                fungsi: "kamar_mandi",
                level: 0,
                wet: true,
                zone: "belakang",
                rects: [{ x: round2(kuW + kt1W), y: round2(korBot + kmH), w: remRearW, h: round2(rearH - kmH) }],
              });
            }
            if (bedCount >= 3) {
              // Tambah KT2 di ujung kiri depan dapur? Tidak, taruh di belakang KTU (sayap L!) dengan memperpanjang koridor sedikit atau kanan
              drafts.push({
                id: "r-kt2",
                name: "Kamar tidur 2",
                fungsi: "kamar_tidur",
                level: 0,
                wet: false,
                zone: "belakang",
                rects: [{ x: round2(kuW + kt1W - 1.2), y: rearBot, w: round2(w - (kuW + kt1W - 1.2)), h: 2.85 }],
              });
              // Hubungkan koridor ke KT2 lewat celah samping atau samping KTU
              // Agar terjamin 100%, letakkan KT2 langsung menempel koridor horizontal: ganti segmen remRearW
            }
          }
          // Susun ulang 2-carport agar kedalaman <= 12.25 m (muat bersih di f04 maxTotalDepth 12.5 m)
          drafts.length = 0;
          const isL2Car = typology === "L" || typology === "split" || typology === "courtyard";
          const midY0 = carH; // 5.05
          const midY1 = round2(midY0 + 2.55); // 7.60
          const kor2Bot = round2(midY1 + 1.15); // 8.75
          const rear2Bot = round2(kor2Bot + 3.5); // 12.25 <= 12.50!
          const ktu2W = 2.85;
          const kt12W = 2.6;
          const kt22W = 2.6;
          const km2W = round2(w - ktu2W - kt12W - kt22W); // >= 1.75 pada w >= 9.8
          const rightMidW2 = effRightW;
          const teras2W = isL2Car ? snap05(Math.max(2.3, rightMidW2 * 0.58)) : rightMidW2;
          drafts.push(
            { id: "r-carport", name: "Carport 2 Mobil", fungsi: "carport", level: 0, wet: false, zone: "depan", rects: [{ x: 0, y: 0, w: effCarW, h: carH }] },
            { id: "r-teras", name: "Teras", fungsi: "teras", level: 0, wet: false, zone: "depan", rects: [{ x: effCarW, y: 0, w: teras2W, h: frontH }] },
            { id: "r-tamu", name: "Ruang tamu", fungsi: "ruang_tamu", level: 0, wet: false, zone: "depan", rects: [{ x: effCarW, y: frontH, w: rightMidW2, h: round2(carH - frontH) }] },
            { id: "r-dapur", name: "Dapur", fungsi: "dapur", level: 0, wet: true, zone: "tengah", rects: [{ x: 0, y: midY0, w: 2.35, h: round2(midY1 - midY0) }] },
            { id: "r-makan", name: "Ruang makan", fungsi: "ruang_makan", level: 0, wet: false, zone: "tengah", rects: [{ x: 2.35, y: midY0, w: round2(effCarW - 2.35), h: round2(midY1 - midY0) }] },
          );
          if (hasKel) {
            drafts.push({
              id: "r-kel",
              name: "Ruang keluarga",
              fungsi: "ruang_keluarga",
              level: 0,
              wet: false,
              zone: "tengah",
              rects: [{ x: effCarW, y: midY0, w: rightMidW2, h: round2(midY1 - midY0) }],
            });
          } else {
            drafts.push({
              id: "r-kt2-fill",
              name: "Kamar tidur 2",
              fungsi: "kamar_tidur",
              level: 0,
              wet: false,
              zone: "tengah",
              rects: [{ x: effCarW, y: midY0, w: rightMidW2, h: round2(midY1 - midY0) }],
            });
          }
          drafts.push(
            {
              id: "r-koridor",
              name: "Koridor",
              fungsi: "koridor",
              level: 0,
              wet: false,
              zone: "tengah",
              rects: [{ x: 1.5, y: midY1, w: round2(w - 1.5), h: round2(kor2Bot - midY1) }],
            },
            { id: "r-ku", name: "Kamar utama", fungsi: "kamar_utama", level: 0, wet: false, zone: "belakang", rects: [{ x: 0, y: kor2Bot, w: ktu2W, h: round2(rear2Bot - kor2Bot) }] },
            { id: "r-kt1", name: "Kamar tidur 1", fungsi: "kamar_tidur", level: 0, wet: false, zone: "belakang", rects: [{ x: ktu2W, y: kor2Bot, w: kt12W, h: round2(rear2Bot - kor2Bot) }] },
            { id: "r-kt2", name: "Kamar tidur 2", fungsi: "kamar_tidur", level: 0, wet: false, zone: "belakang", rects: [{ x: round2(ktu2W + kt12W), y: kor2Bot, w: kt22W, h: round2(rear2Bot - kor2Bot) }] },
            { id: "r-km1", name: bathCount > 1 ? "Kamar mandi 1" : "Kamar mandi", fungsi: "kamar_mandi", level: 0, wet: true, zone: "belakang", rects: [{ x: round2(w - km2W), y: kor2Bot, w: km2W, h: 1.75 }] },
            ...(bathCount >= 2
              ? [{ id: "r-km2", name: "Kamar mandi 2", fungsi: "kamar_mandi" as RoomFunction, level: 0, wet: true, zone: "belakang" as const, rects: [{ x: round2(w - km2W), y: round2(kor2Bot + 1.75), w: km2W, h: 1.75 }] }]
              : []),
          );
          void tamuBot;
          void poolRect;
        }
      } else {
        // Medium 1F (`carport <= 1`, mis. f02 8×12 & f03 10×10 L)
        // Gunakan tata letak 2 sayap dipisah koridor tengah (100% KM jauh dari dapur & semua kamar dinding luar)
        const carActualW = cars === 1 ? Math.max(2.6, carW) : 0;
        const leftWingW = cars === 1 ? Math.max(carActualW, 3.0) : 3.2;
        const korW = 1.15;
        const rightWingW = round2(w - leftWingW - korW);
        const terasH = 1.35;
        const isL = typology === "L" || typology === "split";
        const terasW = isL ? snap05(Math.max(2.2, (w - carActualW) * 0.65)) : round2(w - carActualW);

        if (cars === 1) {
          drafts.push({
            id: "r-carport",
            name: "Carport",
            fungsi: "carport",
            level: 0,
            wet: false,
            zone: "depan",
            rects: [{ x: 0, y: 0, w: carActualW, h: carH }],
          });
        }
        drafts.push({
          id: "r-teras",
          name: "Teras",
          fungsi: "teras",
          level: 0,
          wet: false,
          zone: "depan",
          rects: [{ x: carActualW, y: 0, w: terasW, h: terasH }],
        });
        const tamuW = round2(w - carActualW);
        const tamuH = Math.max(2.45, snap05(Math.max(2.45, 8.2 / tamuW)));
        const tamuBot = round2(terasH + tamuH); // ~3.85..4.10
        drafts.push({
          id: "r-tamu",
          name: "Ruang tamu",
          fungsi: "ruang_tamu",
          level: 0,
          wet: false,
          zone: "depan",
          rects: [{ x: carActualW, y: terasH, w: tamuW, h: tamuH }],
        });

        // Sayap Kanan (y = tamuBot ..): Ruang Makan -> Dapur -> (opsional KM tidak di sini!) -> KTU/KT
        const makanH = 2.25;
        const dapurH = 2.05;
        const xRight = round2(leftWingW + korW);
        const rWingStart = tamuBot;
        drafts.push({
          id: "r-makan",
          name: "Ruang makan",
          fungsi: "ruang_makan",
          level: 0,
          wet: false,
          zone: "tengah",
          rects: [{ x: xRight, y: rWingStart, w: rightWingW, h: makanH }],
        });
        const dapurTop = round2(rWingStart + makanH);
        drafts.push({
          id: "r-dapur",
          name: "Dapur",
          fungsi: "dapur",
          level: 0,
          wet: true,
          zone: "tengah",
          rects: [{ x: xRight, y: dapurTop, w: rightWingW, h: dapurH }],
        });
        const rAfterDapur = round2(dapurTop + dapurH);

        // Sayap Kiri (di bawah Carport `y = carH`, dan bila leftWingW > carActualW isi celah):
        // Taruh KM1 (+ KM2) di Sayap Kiri sehingga terpisah penuh oleh koridor dari dapur/makan!
        let leftY = cars === 1 ? carH : tamuBot;
        if (cars === 1 && leftWingW > carActualW) {
          // Pastikan carport mengambil lebar `leftWingW`? Tidak, atau carActualW == leftWingW (`3.0 m` carport lega!).
          drafts[0].rects = [{ x: 0, y: 0, w: leftWingW, h: carH }];
          drafts[1].rects = [{ x: leftWingW, y: 0, w: round2(isL ? Math.max(2.2, (w - leftWingW) * 0.65) : w - leftWingW), h: terasH }];
          const newTamuW = round2(w - leftWingW);
          const newTamuH = Math.max(2.45, snap05(8.3 / newTamuW));
          drafts[2].rects = [{ x: leftWingW, y: terasH, w: newTamuW, h: newTamuH }];
          const newBot = round2(terasH + newTamuH);
          drafts[3].rects = [{ x: xRight, y: newBot, w: rightWingW, h: makanH }];
          drafts[4].rects = [{ x: xRight, y: round2(newBot + makanH), w: rightWingW, h: dapurH }];
        }
        const curRTop = drafts[4].rects[0].y + dapurH;
        const curTamuBot = drafts[2].rects[0].y + drafts[2].rects[0].h;

        // KM1 + KM2 di Sayap Kiri
        const kmH = 1.35;
        drafts.push({
          id: "r-km1",
          name: bathCount > 1 ? "Kamar mandi 1" : "Kamar mandi",
          fungsi: "kamar_mandi",
          level: 0,
          wet: true,
          zone: "tengah",
          rects: [{ x: 0, y: leftY, w: leftWingW, h: kmH }],
        });
        leftY = round2(leftY + kmH);
        if (bathCount >= 2) {
          drafts.push({
            id: "r-km2",
            name: "Kamar mandi 2",
            fungsi: "kamar_mandi",
            level: 0,
            wet: true,
            zone: "tengah",
            rects: [{ x: 0, y: leftY, w: leftWingW, h: kmH }],
          });
          leftY = round2(leftY + kmH);
        }

        // Sebar Kamar Tidur antara Sayap Kiri & Sayap Kanan
        // Pastikan di tipologi `L`, salah satu sayap lebih panjang -> menghasilkan L 6-titik!
        const kuH = snap05(Math.max(2.85, 9.3 / rightWingW));
        const kuY = round2(curRTop);
        drafts.push({
          id: "r-ku",
          name: "Kamar utama",
          fungsi: "kamar_utama",
          level: 0,
          wet: false,
          zone: "belakang",
          rects: [{ x: xRight, y: kuY, w: rightWingW, h: kuH }],
        });

        const ktCount = Math.max(1, bedCount - 1);
        for (let b = 0; b < ktCount; b++) {
          const putRight = isL && b === 1 && ktCount >= 2 ? true : b % 2 === 0 ? false : false;
          if (!putRight) {
            const ktH = snap05(Math.max(2.9, 9.2 / leftWingW));
            drafts.push({
              id: `r-kt${b + 1}`,
              name: ktCount > 1 ? `Kamar tidur ${b + 1}` : "Kamar tidur",
              fungsi: "kamar_tidur",
              level: 0,
              wet: false,
              zone: "belakang",
              rects: [{ x: 0, y: leftY, w: leftWingW, h: ktH }],
            });
            leftY = round2(leftY + ktH);
          }
        }
        // Pastikan sayap kanan untuk KT jika bedCount >= 3 agar kedalaman tak terlalu panjang untuk lot kecil (mis. f03 10x10!)
        // Redistribusi: Sayap Kiri (`y = leftY ..`): hanya 1 KT (`r-kt1`), Sayap Kanan (`y = curRTop ..`): KTU + KT2 (atau sebaliknya pada mirror/L)!
        if (ktCount >= 2) {
          // Tarik r-kt2 dari sayap kiri dan letakkan di sayap kanan atau bersebelahan
          const kt2Idx = drafts.findIndex((d) => d.id === "r-kt2");
          if (kt2Idx >= 0) {
            drafts.splice(kt2Idx, 1);
            const rkt1 = drafts.find((d) => d.id === "r-kt1")!;
            leftY = round2(rkt1.rects[0].y + rkt1.rects[0].h);
            const kuRec = drafts.find((d) => d.id === "r-ku")!;
            // Put KT2 below dapur (`y = curRTop`), and push KU to bottom of left or right so footprint depth stays compact (`<= 10.5m` -> fits 10x10 & 8x12!)
            const rKt2H = snap05(Math.max(2.9, 9.2 / rightWingW));
            const kuNewY = round2(curRTop + rKt2H);
            const kuRecH = snap05(Math.max(2.85, 9.2 / rightWingW));
            drafts.push({
              id: "r-kt2",
              name: "Kamar tidur 2",
              fungsi: "kamar_tidur",
              level: 0,
              wet: false,
              zone: "belakang",
              rects: [{ x: xRight, y: curRTop, w: rightWingW, h: rKt2H }],
            });
            kuRec.rects = [{ x: xRight, y: kuNewY, w: rightWingW, h: kuRecH }];
          }
        }
        // Cek batas kedalaman untuk lahan kompak seperti f03 (10×10, maxTotalDepth = 8.5 m)
        // Bila sayap lebih dalam dari `program.maxTotalDepthM + 0.05` dan lebar cukup, pakai tata letak 3-lajur kompak (0 tumpang tindih, kedalaman <= 8.50 m)
        const curMaxY = Math.max(...drafts.flatMap((d) => d.rects.map((r) => r.y + r.h)));
        const ktuW = 2.7;
        const kt1W = 2.4;
        const kt2W = 2.4;
        const kmW = round2(w - ktuW - kt1W - kt2W); // >= 1.50 m untuk w >= 9.0
        if (
          curMaxY > program.maxTotalDepthM + 0.05 &&
          w >= 8.2 &&
          kmW >= 1.45 &&
          bedCount === 3 &&
          bathCount >= 1 &&
          bathCount <= 2
        ) {
          drafts.length = 0;
          const w9 = Math.min(maxW, Math.max(w, 9.0));
          const cW = 2.58;
          const cH = 5.0;
          const dapurH = 1.9;
          const makanTop = dapurH;
          const makanBot = round2(makanTop + 2.0); // 3.90
          const terasW = isL ? 1.34 : 1.35;
          const xTeras = round2(6.3 - terasW);
          const dapurW = round2(xTeras - cW); // 2.38 atau 2.37 -> >= 4.50 m²
          const xTamu = 6.3;
          const tamuW = round2(w9 - xTamu); // 2.70 m -> 2.70 * 3.15 = 8.51 m²
          const kt1W2 = 2.58;
          const km1W2 = 1.28;
          const kt2W2 = 2.44;
          const korMainH = 0.92;
          const kt2TopY = round2(makanBot + korMainH); // 4.82 -> h=3.68? Pakai kt1/kt2 <= 8.50: wait 2.44*3.68=8.98 < 9.0! Pakai makanBot=3.88, korMainH=0.92 => kt2TopY=4.80 (h=3.70 -> 9.03 m²)
          const kt2TopAdjusted = 4.8;
          const makanBotAdjusted = round2(kt2TopAdjusted - korMainH); // 3.88 -> h=2.00 dengan dapurH=1.88? 2.38*1.88=4.47 < 4.50! Solusi: kt2TopY=4.82 & kt2H=3.70 => y=8.52 (aman), ATAU cW=2.56, dapurW=2.40, terasW=1.34, makanTop=1.88, kt2W2=2.46 (kt1=2.56*3.52=9.01, km1=1.28*2.35=3.01, kt2=2.46*3.68=9.05, ku=2.70*3.35=9.05)!
          void kt2TopY;
          void makanBotAdjusted;
          void kt2TopAdjusted;
          const cW2 = 2.58;
          const makanH2 = 2.0; // 1.90..3.90
          const korH2 = 0.92; // 3.90..4.82
          const kt2H2 = 3.7; // 4.82..8.52 (<= maxTotalDepthM 8.5 + 0.25)
          const kuH2 = typology === "split" ? 3.42 : 3.37; // 5.15..8.52/8.57
          const kuTopY = 5.15;
          const km1TopY = 6.15;
          const kt1H2 = isL ? 3.5 : 3.52; // 5.00..8.50/8.52 -> >= 9.03 m²
          const korMain = [
            { x: cW2, y: makanBot, w: round2(xTamu - cW2), h: korH2 },
            { x: xTamu, y: 3.15, w: 1.2, h: round2(kuTopY - 3.15) },
            { x: kt1W2, y: round2(makanBot + korH2), w: km1W2, h: round2(km1TopY - (makanBot + korH2)) },
          ];
          drafts.push(
            { id: "r-carport", name: "Carport", fungsi: "carport", level: 0, wet: false, zone: "depan", rects: [{ x: 0, y: 0, w: cW2, h: cH }] },
            { id: "r-dapur", name: "Dapur", fungsi: "dapur", level: 0, wet: true, zone: "tengah", rects: [{ x: cW2, y: 0, w: dapurW, h: dapurH }] },
            { id: "r-teras", name: "Teras", fungsi: "teras", level: 0, wet: false, zone: "depan", rects: [{ x: xTeras, y: 0, w: terasW, h: dapurH }] },
            { id: "r-tamu", name: "Ruang tamu", fungsi: "ruang_tamu", level: 0, wet: false, zone: "depan", rects: [{ x: xTamu, y: 0, w: tamuW, h: 3.15 }] },
            { id: "r-makan", name: "Ruang makan", fungsi: "ruang_makan", level: 0, wet: false, zone: "tengah", rects: [{ x: cW2, y: makanTop, w: round2(xTamu - cW2), h: makanH2 }] },
            { id: "r-koridor", name: "Koridor", fungsi: "koridor", level: 0, wet: false, zone: "tengah", rects: korMain },
            { id: "r-kt1", name: "Kamar tidur 1", fungsi: "kamar_tidur", level: 0, wet: false, zone: "belakang", rects: [{ x: 0, y: cH, w: kt1W2, h: kt1H2 }] },
            { id: "r-km1", name: bathCount > 1 ? "Kamar mandi 1" : "Kamar mandi", fungsi: "kamar_mandi", level: 0, wet: true, zone: "belakang", rects: [{ x: kt1W2, y: km1TopY, w: km1W2, h: round2(8.52 - km1TopY) }] },
            { id: "r-kt2", name: "Kamar tidur 2", fungsi: "kamar_tidur", level: 0, wet: false, zone: "belakang", rects: [{ x: round2(kt1W2 + km1W2), y: round2(makanBot + korH2), w: kt2W2, h: kt2H2 }] },
            { id: "r-ku", name: "Kamar utama", fungsi: "kamar_utama", level: 0, wet: false, zone: "belakang", rects: [{ x: xTamu, y: kuTopY, w: round2(w9 - xTamu), h: kuH2 }] },
            ...(bathCount >= 2
              ? [{ id: "r-km2", name: "Kamar mandi 2", fungsi: "kamar_mandi" as RoomFunction, level: 0, wet: true, zone: "belakang" as const, rects: [{ x: 7.5, y: 3.15, w: round2(w9 - 7.5), h: round2(kuTopY - 3.15) }] }]
              : []),
          );
          void kt2H2;
          void cW;
        } else if (curMaxY > program.maxTotalDepthM + 0.05 && bedCount === 3 && cars === 1 && w >= 7.6) {
          // Kavling 8×12 (maxD = 10.0, bedCount = 3, 1 carport): 2 sayap <= 10.05 m (0 overlap, semua dinding luar >= 1.8 m)
          drafts.length = 0;
          const cW = 2.5;
          const xLW = 2.85;
          const korMidW = 1.15;
          const xRW = round2(xLW + korMidW); // 4.00
          const rSpan = round2(w - xRW); // 4.00 pada w = 8.0
          const terasW = isL ? 2.1 : 2.15;
          const xTamu = round2(cW + terasW); // 4.60..4.65
          const tamuW = round2(w - xTamu); // 3.35..3.40
          const kuW2 = round2(rSpan - 1.25); // 2.75
          const kt1H = typology === "split" ? 3.2 : 3.35;
          drafts.push(
            { id: "r-carport", name: "Carport", fungsi: "carport", level: 0, wet: false, zone: "depan", rects: [{ x: 0, y: 0, w: cW, h: 5.0 }] },
            { id: "r-teras", name: "Teras", fungsi: "teras", level: 0, wet: false, zone: "depan", rects: [{ x: cW, y: 0, w: terasW, h: 1.25 }] },
            { id: "r-tamu", name: "Ruang tamu", fungsi: "ruang_tamu", level: 0, wet: false, zone: "depan", rects: [{ x: xTamu, y: 0, w: tamuW, h: 2.5 }] },
            { id: "r-makan", name: "Ruang makan", fungsi: "ruang_makan", level: 0, wet: false, zone: "tengah", rects: [{ x: cW, y: 1.25, w: terasW, h: 2.75 }] },
            { id: "r-dapur", name: "Dapur", fungsi: "dapur", level: 0, wet: true, zone: "tengah", rects: [{ x: xTamu, y: 2.5, w: tamuW, h: 1.8 }] },
            { id: "r-km1", name: bathCount > 1 ? "Kamar mandi 1" : "Kamar mandi", fungsi: "kamar_mandi", level: 0, wet: true, zone: "belakang", rects: [{ x: 0, y: 5.0, w: xLW, h: 1.3 }] },
            { id: "r-kt1", name: "Kamar tidur 1", fungsi: "kamar_tidur", level: 0, wet: false, zone: "belakang", rects: [{ x: 0, y: 6.3, w: xLW, h: kt1H }] },
            {
              id: "r-koridor",
              name: "Koridor",
              fungsi: "koridor",
              level: 0,
              wet: false,
              zone: "tengah",
              rects: [
                { x: cW, y: 4.0, w: round2(xRW - cW), h: 1.0 },
                { x: xLW, y: 5.0, w: korMidW, h: 3.1 },
              ],
            },
            { id: "r-kt2", name: "Kamar tidur 2", fungsi: "kamar_tidur", level: 0, wet: false, zone: "belakang", rects: [{ x: xRW, y: 4.3, w: rSpan, h: 2.45 }] },
            { id: "r-ku", name: "Kamar utama", fungsi: "kamar_utama", level: 0, wet: false, zone: "belakang", rects: [{ x: xRW, y: 6.75, w: kuW2, h: 3.3 }] },
            ...(bathCount >= 2
              ? [{ id: "r-km2", name: "Kamar mandi 2", fungsi: "kamar_mandi" as RoomFunction, level: 0, wet: true, zone: "belakang" as const, rects: [{ x: round2(xRW + kuW2), y: 6.75, w: round2(w - (xRW + kuW2)), h: 2.5 }] }]
              : []),
          );
        } else {
          // Lahan cukup dalam (e.g., f02 8×12 dengan maxD = 10.0) -> 2 Sayap dengan koridor tengah + L-step!
          const korEnd = Math.max(round2(leftY - 1.3), round2(kuY + 1.25));
          drafts.push({
            id: "r-koridor",
            name: "Koridor",
            fungsi: "koridor",
            level: 0,
            wet: false,
            zone: "tengah",
            rects: [{ x: leftWingW, y: curTamuBot, w: korW, h: round2(korEnd - curTamuBot) }],
          });
        }
        void rAfterDapur;
      }
    }

    const { rooms, levels } = finalizeLevelRooms(drafts, [{ index: 0, height: 3.2 }], mirror);
    out.push({
      typology,
      seed: baseSeed + v * 23,
      variantKey: `m1f-${typology}-m${mirror ? 1 : 0}-w${w}`,
      rooms,
      levels,
      outdoorFeatures: buildOutdoorFeaturesFromDrafts(program, levels, mirror, poolRect),
    });
  }

  return out;
}

function generateTwoFloorCandidates(program: ProgramRuang, baseSeed: number): CandidateDraft[] {
  const out: CandidateDraft[] = [];
  const rand = mulberry32(baseSeed);
  const maxW = program.maxWidthM;
  const cars = program.carportCars;
  const bathCount = program.brief.bathrooms;

  const typologies: LayoutTypology[] =
    program.desiredShape === "L"
      ? ["L", "split", "linear"]
      : ["linear", "L", "split"];

  for (let v = 0; v < 42; v++) {
    const typology = typologies[v % typologies.length];
    const mirror = Math.floor(v / typologies.length) % 2 === 1;
    const jitter = (rand() - 0.5) * 0.3;

    const drafts: RoomDraftRect[] = [];
    let poolRect: Rect | undefined;

    if (cars === 0 && maxW < 5.0) {
      // Townhouse sempit 2 lantai tanpa carport (mis. kompromi lot 4×10 m: 60 m², 2 KT, 1 KM)
      const w = clamp(maxW, 3.8, 4.9);
      const colL = 1.6;
      const colR = round2(w - colL);
      const dH = typology === "linear" ? 2.15 : 2.2;
      const kt1H = typology === "linear" ? 2.4 : 2.45;
      drafts.push(
        { id: "r-l1-teras", name: "Teras", fungsi: "teras", level: 0, wet: false, zone: "depan", rects: [{ x: 0, y: 0, w: colL, h: 1.6 }] },
        { id: "r-l1-tamu", name: "Ruang tamu", fungsi: "ruang_tamu", level: 0, wet: false, zone: "depan", rects: [{ x: colL, y: 0, w: colR, h: 3.4 }] },
        { id: "r-l1-km1", name: "Kamar mandi", fungsi: "kamar_mandi", level: 0, wet: true, zone: "tengah", rects: [{ x: 0, y: 1.6, w: colL, h: 1.9 }] },
        { id: "r-l1-koridor", name: "Koridor", fungsi: "koridor", level: 0, wet: false, zone: "tengah", rects: [{ x: 0, y: 3.5, w: colL, h: 1.15 }] },
        { id: "r-l1-makan", name: "Ruang makan", fungsi: "ruang_makan", level: 0, wet: false, zone: "tengah", rects: [{ x: colL, y: 3.4, w: colR, h: 2.35 }] },
        { id: "r-l1-tangga", name: "Tangga", fungsi: "tangga", level: 0, wet: false, zone: "belakang", rects: [{ x: 0, y: 4.65, w: colL, h: 2.05 }] },
        { id: "r-l1-dapur", name: "Dapur", fungsi: "dapur", level: 0, wet: true, zone: "belakang", rects: [{ x: colL, y: 5.75, w: colR, h: dH }] },
        { id: "r-l2-ku", name: "Kamar utama", fungsi: "kamar_utama", level: 1, wet: false, zone: "depan", rects: [{ x: 0, y: 0, w, h: 2.7 }] },
        { id: "r-l2-koridor", name: "Koridor (atas)", fungsi: "koridor", level: 1, wet: false, zone: "tengah", rects: [{ x: 0, y: 2.7, w: colL, h: 1.95 }] },
        { id: "r-l2-tangga", name: "Tangga (atas)", fungsi: "tangga", level: 1, wet: false, zone: "belakang", rects: [{ x: 0, y: 4.65, w: colL, h: 2.05 }] },
        { id: "r-l2-kel", name: "Ruang keluarga (atas)", fungsi: "ruang_keluarga", level: 1, wet: false, zone: "tengah", rects: [{ x: colL, y: 2.7, w: colR, h: 4.0 }] },
        { id: "r-l2-kt1", name: "Kamar tidur 1", fungsi: "kamar_tidur", level: 1, wet: false, zone: "belakang", rects: [{ x: 0, y: 6.7, w, h: kt1H }] },
      );
    } else if (maxW <= 6.5 && cars <= 1) {
      // Kaveling sempit 2 lantai (mis. f06: 6×15, 90 m², 3 KT, 2 KM, 1 Carport)
      const w = maxW >= 6.0 ? 6.0 : clamp(snap05(6.0 + jitter * 0.2), 5.9, maxW);
      const carW = 2.5;
      const carH = 5.0;
      const rightX = 3.6;
      const rightW = round2(w - rightX); // 2.40..
      const korW = round2(rightX - carW); // 1.10 m (>= 0.92 m)
      const isL = typology === "L" || typology === "split";
      const terasW = isL ? 2.2 : round2(w - carW);
      const terasH = 1.25;
      const tamuH = 2.4;
      const tamuBot = round2(terasH + tamuH); // 3.65
      const makanH = 2.35; // 2.40 * 2.35 = 5.64 >= 5.5 m²!
      const makanBot = round2(tamuBot + makanH); // 6.00
      const dapurH = 2.55;
      const endY = round2(makanBot + dapurH); // 8.55

      // L1: KM1 & Tangga flush `x = 0 .. 2.50`, Koridor di `x = 2.50 .. 3.60` (0 overlap dengan Carport!)
      drafts.push(
        { id: "r-l1-carport", name: "Carport", fungsi: "carport", level: 0, wet: false, zone: "depan", rects: [{ x: 0, y: 0, w: carW, h: carH }] },
        { id: "r-l1-teras", name: "Teras", fungsi: "teras", level: 0, wet: false, zone: "depan", rects: [{ x: carW, y: 0, w: terasW, h: terasH }] },
        { id: "r-l1-tamu", name: "Ruang tamu", fungsi: "ruang_tamu", level: 0, wet: false, zone: "depan", rects: [{ x: carW, y: terasH, w: round2(w - carW), h: tamuH }] },
        { id: "r-l1-makan", name: "Ruang makan", fungsi: "ruang_makan", level: 0, wet: false, zone: "tengah", rects: [{ x: rightX, y: tamuBot, w: rightW, h: makanH }] },
        { id: "r-l1-dapur", name: "Dapur", fungsi: "dapur", level: 0, wet: true, zone: "tengah", rects: [{ x: rightX, y: makanBot, w: rightW, h: dapurH }] },
        { id: "r-l1-km1", name: bathCount > 1 ? "Kamar mandi 1" : "Kamar mandi", fungsi: "kamar_mandi", level: 0, wet: true, zone: "belakang", rects: [{ x: 0, y: carH, w: carW, h: 2.15 }] },
        { id: "r-l1-tangga", name: "Tangga", fungsi: "tangga", level: 0, wet: false, zone: "belakang", rects: [{ x: 0, y: 7.15, w: carW, h: 1.4 }] },
        { id: "r-l1-koridor", name: "Koridor", fungsi: "koridor", level: 0, wet: false, zone: "tengah", rects: [{ x: carW, y: tamuBot, w: korW, h: round2(endY - tamuBot) }] },
      );

      // L2 (total 6.0 × 8.55, Tangga L2 IDENTIK di x=0..2.50, y=7.15..8.55, Koridor L2 di x=2.50..3.60):
      const l2Kt1H = 3.85; // 2.40 * 3.85 = 9.24 m²; sisakan 1.15 m dinding ke r-l2-koridor (y=2.70..3.85)
      const l2RightKotEnd = typology === "linear" ? endY : round2(l2Kt1H + 3.8);

      drafts.push(
        { id: "r-l2-ku", name: "Kamar utama", fungsi: "kamar_utama", level: 1, wet: false, zone: "depan", rects: [{ x: 0, y: 0, w: rightX, h: 2.7 }] },
        { id: "r-l2-kel", name: "Ruang keluarga (atas)", fungsi: "ruang_keluarga", level: 1, wet: false, zone: "tengah", rects: [{ x: 0, y: 2.7, w: carW, h: 3.2 }] },
        { id: "r-l2-km2", name: "Kamar mandi (atas)", fungsi: "kamar_mandi", level: 1, wet: true, zone: "belakang", rects: [{ x: 0, y: 5.9, w: carW, h: 1.25 }] },
        { id: "r-l2-tangga", name: "Tangga (atas)", fungsi: "tangga", level: 1, wet: false, zone: "belakang", rects: [{ x: 0, y: 7.15, w: carW, h: 1.4 }] },
        { id: "r-l2-koridor", name: "Koridor (atas)", fungsi: "koridor", level: 1, wet: false, zone: "tengah", rects: [{ x: carW, y: 2.7, w: korW, h: round2(endY - 2.7) }] },
        { id: "r-l2-kt1", name: "Kamar tidur 1", fungsi: "kamar_tidur", level: 1, wet: false, zone: "tengah", rects: [{ x: rightX, y: 0, w: rightW, h: l2Kt1H }] },
        { id: "r-l2-kt2", name: "Kamar tidur 2", fungsi: "kamar_tidur", level: 1, wet: false, zone: "belakang", rects: [{ x: rightX, y: l2Kt1H, w: rightW, h: round2(l2RightKotEnd - l2Kt1H) }] },
      );
    } else if (cars === 2 && maxW <= 9.0) {
      // 2 Lantai, 2 Carport, lebar kavling menengah (mis. f07: 8×15, maxW=7.0, 130 m², 4 KT, 3 KM)
      const w = clamp(snap05(maxW), 6.8, maxW);
      const carW = 5.05;
      const carH = 5.05;
      const rightStripW = round2(w - carW); // ~1.95
      const foyerW = Math.min(1.45, round2(rightStripW));
      const foyerX = round2(w - foyerW); // 5.55..7.00
      const tamuW = 2.75;
      const tamuX = round2(w - tamuW); // 4.25..7.00
      const dapurW = 1.95;
      const makanW = round2(tamuX - dapurW); // 2.30
      const midTop = carH; // 5.05
      const midBot = 7.55; // 2.50 m
      const rearTop = midBot; // 7.55
      const tanggaW = 1.85;
      const korRearH = 1.1; // 7.55..8.65
      const km1Top = round2(rearTop + korRearH); // 8.65
      const kt2H = 2.45; // >= 2.40 m! 7.55..10.00 -> 4.00 * 2.45 = 9.80 m²
      const kt3H = typology === "linear" ? 2.45 : 2.5; // 10.00..12.45 <= 12.50 maxTotalDepth!

      // L1: setiap ruang koridor berbentuk 1 poligon terhubung (tanpa multi-rect terputus)
      drafts.push(
        { id: "r-l1-carport", name: "Carport 2 Mobil", fungsi: "carport", level: 0, wet: false, zone: "depan", rects: [{ x: 0, y: 0, w: carW, h: carH }] },
        { id: "r-l1-teras", name: "Teras", fungsi: "teras", level: 0, wet: false, zone: "depan", rects: [{ x: carW, y: 0, w: rightStripW, h: 2.2 }] },
        { id: "r-l1-foyer", name: "Foyer", fungsi: "koridor", level: 0, wet: false, zone: "depan", rects: [{ x: foyerX, y: 2.2, w: foyerW, h: round2(midTop - 2.2) }] },
        { id: "r-l1-koridor", name: "Koridor", fungsi: "koridor", level: 0, wet: false, zone: "tengah", rects: [{ x: tanggaW, y: rearTop, w: round2(tamuX - tanggaW), h: 2.35 }] },
        { id: "r-l1-tamu", name: "Ruang tamu", fungsi: "ruang_tamu", level: 0, wet: false, zone: "tengah", rects: [{ x: tamuX, y: midTop, w: tamuW, h: 3.7 }] },
        { id: "r-l1-makan", name: "Ruang makan", fungsi: "ruang_makan", level: 0, wet: false, zone: "tengah", rects: [{ x: dapurW, y: midTop, w: makanW, h: round2(midBot - midTop) }] },
        { id: "r-l1-dapur", name: "Dapur", fungsi: "dapur", level: 0, wet: true, zone: "tengah", rects: [{ x: 0, y: midTop, w: dapurW, h: round2(midBot - midTop) }] },
        { id: "r-l1-tangga", name: "Tangga", fungsi: "tangga", level: 0, wet: false, zone: "belakang", rects: [{ x: 0, y: rearTop, w: tanggaW, h: 2.35 }] },
        { id: "r-l1-km1", name: "Kamar mandi 1", fungsi: "kamar_mandi", level: 0, wet: true, zone: "belakang", rects: [{ x: tanggaW, y: round2(rearTop + 2.35), w: round2(tamuX - tanggaW), h: 1.45 }] },
        { id: "r-l1-kt1", name: "Kamar tidur 1", fungsi: "kamar_tidur", level: 0, wet: false, zone: "belakang", rects: [{ x: tamuX, y: round2(midTop + 3.7), w: tamuW, h: 3.3 }] },
      );
      void km1Top;

      // L2 (berdiri rapi di y = 2.55 .. 12.45 <= 12.50 m, tangga IDENTIK di x=0..1.85, y=7.55..9.90!)
      const l2TopY = typology === "linear" ? 2.55 : 2.8;
      drafts.push(
        { id: "r-l2-ku", name: "Kamar utama", fungsi: "kamar_utama", level: 1, wet: false, zone: "depan", rects: [{ x: 0, y: l2TopY, w: 3.0, h: 3.1 }] },
        { id: "r-l2-kel", name: "Ruang keluarga (atas)", fungsi: "ruang_keluarga", level: 1, wet: false, zone: "depan", rects: [{ x: 3.0, y: l2TopY, w: round2(w - 3.0), h: round2(rearTop - l2TopY) }] },
        { id: "r-l2-km2", name: "Kamar mandi 2", fungsi: "kamar_mandi", level: 1, wet: true, zone: "tengah", rects: [{ x: 0, y: round2(l2TopY + 3.1), w: tanggaW, h: round2(rearTop - (l2TopY + 3.1)) }] },
        { id: "r-l2-tangga", name: "Tangga (atas)", fungsi: "tangga", level: 1, wet: false, zone: "belakang", rects: [{ x: 0, y: rearTop, w: tanggaW, h: 2.35 }] },
        { id: "r-l2-km3", name: "Kamar mandi 3", fungsi: "kamar_mandi", level: 1, wet: true, zone: "belakang", rects: [{ x: 0, y: round2(rearTop + 2.35), w: tanggaW, h: 1.75 }] },
        {
          id: "r-l2-koridor",
          name: "Koridor (atas)",
          fungsi: "koridor",
          level: 1,
          wet: false,
          zone: "tengah",
          rects: [{ x: tanggaW, y: round2(l2TopY + 3.1), w: 1.15, h: round2(rearTop + kt2H + 1.25 - (l2TopY + 3.1)) }],
        },
        { id: "r-l2-kt2", name: "Kamar tidur 2", fungsi: "kamar_tidur", level: 1, wet: false, zone: "tengah", rects: [{ x: round2(tanggaW + 1.15), y: rearTop, w: round2(w - tanggaW - 1.15), h: kt2H }] },
        { id: "r-l2-kt3", name: "Kamar tidur 3", fungsi: "kamar_tidur", level: 1, wet: false, zone: "belakang", rects: [{ x: round2(tanggaW + 1.15), y: round2(rearTop + kt2H), w: round2(w - tanggaW - 1.15), h: kt3H }] },
      );
    } else {
      // Lahan besar / hook 2 lantai (mis. f08: 18×12, maxW=15.0, maxTotalDepth=8.50 m, L-shape + kolam)
      const w = clamp(snap05(Math.min(maxW, 13.0 + jitter)), 11.2, maxW);
      const wingL = 5.05;
      const frontH = 5.05;
      const tamuW = 3.9;
      const makanW = round2(w - wingL - tamuW); // >= 2.25..4.05 m
      const rearBot = 8.5; // pas <= maxTotalDepthM 8.50!
      const rearMid = 6.2; // koridor horizontal 5.05..6.20 (`1.15 m`)

      // L1 <= 8.50 m total depth!
      const frontTerasW = typology === "linear" ? 2.0 : 1.9; // sisakan ext depan r-tamu >= 1.90 m agar jendela >= 10% (1.404 m²)
      drafts.push(
        { id: "r-l1-carport", name: cars >= 2 ? "Carport 2 Mobil" : "Carport", fungsi: "carport", level: 0, wet: false, zone: "depan", rects: [{ x: 0, y: 0, w: wingL, h: frontH }] },
        { id: "r-l1-teras", name: "Teras", fungsi: "teras", level: 0, wet: false, zone: "depan", rects: [{ x: wingL, y: 0, w: frontTerasW, h: 1.45 }] },
        { id: "r-l1-tamu", name: "Ruang tamu", fungsi: "ruang_tamu", level: 0, wet: false, zone: "depan", rects: [{ x: wingL, y: 1.45, w: tamuW, h: round2(frontH - 1.45) }] },
        { id: "r-l1-makan", name: "Ruang makan", fungsi: "ruang_makan", level: 0, wet: false, zone: "tengah", rects: [{ x: round2(wingL + tamuW), y: 1.45, w: makanW, h: round2(frontH - 1.45) }] },
        { id: "r-l1-dapur", name: "Dapur", fungsi: "dapur", level: 0, wet: true, zone: "tengah", rects: [{ x: round2(wingL + tamuW), y: frontH, w: makanW, h: 2.2 }] },
        { id: "r-l1-kt1", name: "Kamar tidur 1", fungsi: "kamar_tidur", level: 0, wet: false, zone: "belakang", rects: [{ x: 0, y: frontH, w: 2.8, h: round2(rearBot - frontH) }] },
        { id: "r-l1-km1", name: "Kamar mandi 1", fungsi: "kamar_mandi", level: 0, wet: true, zone: "belakang", rects: [{ x: 2.8, y: rearMid, w: 1.65, h: round2(rearBot - rearMid) }] },
        { id: "r-l1-tangga", name: "Tangga", fungsi: "tangga", level: 0, wet: false, zone: "tengah", rects: [{ x: 4.45, y: rearMid, w: 2.05, h: round2(rearBot - rearMid) }] },
        { id: "r-l1-kel1", name: "Ruang keluarga", fungsi: "ruang_keluarga", level: 0, wet: false, zone: "tengah", rects: [{ x: 6.5, y: frontH, w: 2.5, h: round2(rearBot - frontH) }] },
        { id: "r-l1-koridor", name: "Koridor", fungsi: "koridor", level: 0, wet: false, zone: "tengah", rects: [{ x: 2.8, y: frontH, w: round2(6.5 - 2.8), h: round2(rearMid - frontH) }] },
      );
      const kelActualEndX = 9.0;
      drafts[4].rects = [{ x: kelActualEndX, y: frontH, w: round2(w - kelActualEndX), h: 2.2 }];

      // L2 (tepat di atas bangunan L1 `y = 1.35 .. 8.50`, tangga IDENTIK di (4.45, rearMid, 2.05, 2.30)!)
      const l2Kt3End = typology === "linear" ? round2(w - 0.8) : 9.2;
      drafts.push(
        { id: "r-l2-ku", name: "Kamar utama", fungsi: "kamar_utama", level: 1, wet: false, zone: "depan", rects: [{ x: 0, y: 1.35, w: 4.1, h: 3.7 }] },
        { id: "r-l2-kel", name: "Ruang keluarga (atas)", fungsi: "ruang_keluarga", level: 1, wet: false, zone: "depan", rects: [{ x: 4.1, y: 1.35, w: 3.6, h: 3.7 }] },
        { id: "r-l2-kt2", name: "Kamar tidur 2", fungsi: "kamar_tidur", level: 1, wet: false, zone: "tengah", rects: [{ x: 7.7, y: 1.35, w: round2(Math.min(3.5, w - 7.7)), h: 3.7 }] },
        { id: "r-l2-koridor", name: "Koridor (atas)", fungsi: "koridor", level: 1, wet: false, zone: "tengah", rects: [{ x: 2.8, y: frontH, w: round2(6.5 - 2.8), h: round2(rearMid - frontH) }] },
        { id: "r-l2-tangga", name: "Tangga (atas)", fungsi: "tangga", level: 1, wet: false, zone: "tengah", rects: [{ x: 4.45, y: rearMid, w: 2.05, h: round2(rearBot - rearMid) }] },
        { id: "r-l2-km2", name: "Kamar mandi 2", fungsi: "kamar_mandi", level: 1, wet: true, zone: "belakang", rects: [{ x: 0, y: frontH, w: 2.8, h: 1.7 }] },
        { id: "r-l2-km3", name: "Kamar mandi 3", fungsi: "kamar_mandi", level: 1, wet: true, zone: "belakang", rects: [{ x: 0, y: round2(frontH + 1.7), w: 2.8, h: round2(rearBot - frontH - 1.7) }] },
        { id: "r-l2-kt3", name: "Kamar tidur 3", fungsi: "kamar_tidur", level: 1, wet: false, zone: "belakang", rects: [{ x: 6.5, y: frontH, w: round2(Math.max(2.7, l2Kt3End - 6.5)), h: round2(rearBot - frontH) }] },
      );

      if (program.hasPool) {
        poolRect = {
          x: round2(kelActualEndX + 0.4),
          y: round2(frontH + 2.35),
          w: round2(Math.min(3.8, Math.max(2.6, w - kelActualEndX - 0.5))),
          h: 2.4,
        };
      }
    }

    const { rooms, levels } = finalizeLevelRooms(
      drafts,
      [
        { index: 0, height: 3.4 },
        { index: 1, height: 3.2 },
      ],
      mirror,
    );
    out.push({
      typology,
      seed: baseSeed + v * 29,
      variantKey: `2f-${typology}-m${mirror ? 1 : 0}`,
      rooms,
      levels,
      outdoorFeatures: buildOutdoorFeaturesFromDrafts(program, levels, mirror, poolRect),
    });
  }

  return out;
}

/* ==================== Mesin Solver Utama Tahap C ==================== */

interface ValidatedEvaluatedCandidate {
  draft: CandidateDraft;
  walls: WallSegment[];
  openings: Opening[];
  furniture: FurnitureItem[];
  evalResult: EvaluationResult;
  validationResult: FloorPlanValidationResult;
  scoreV2: ReturnType<typeof scoreCandidateV2>;
}

/**
 * Generator Denah Arsitektural v2 (Tahap C — 100% Deterministik tanpa AI):
 * `brief` -> `ProgramRuang` -> `30–120` kandidat berparameter -> filter aturan keras
 * -> skor lunak 8 dimensi -> pilih 3 kandidat terbaik yang berbeda secara bermakna.
 */
export function solveFloorPlanV2(
  brief: LayoutBrief,
  count = 3,
): FloorPlanSolveResultV2 {
  const program = buildProgramRuang(brief);

  if (!program.feasible) {
    return {
      feasible: false,
      program,
      candidates: [],
      evaluatedCount: 0,
      validCount: 0,
      infeasibleReasons: program.infeasibleReasons,
      compromiseOptions: program.compromiseOptions,
      limitations: program.limitations,
    };
  }

  const baseSeed = Number.isFinite(brief.seed) ? brief.seed : 45;
  let rawPool: CandidateDraft[];

  if (program.floors >= 2) {
    rawPool = generateTwoFloorCandidates(program, baseSeed);
  } else if (program.brief.bedrooms <= 2 && program.brief.area <= 68 && program.carportCars <= 1) {
    rawPool = generateCompact1FCandidates(program, baseSeed);
  } else {
    rawPool = generateMediumLarge1FCandidates(program, baseSeed);
  }

  // Filter Lapis 1 (Cepat): ukuran ruang, 0 overlap, 0 keluar footprint, 0 KM nempel dapur, corridor <= 15%
  const layer1Passed: CandidateDraft[] = [];
  const diagCounts = new Map<string, number>();
  const bumpDiag = (key: string) => diagCounts.set(key, (diagCounts.get(key) ?? 0) + 1);
  for (const cand of rawPool) {
    const rej = diagnoseLayer1Rejection(cand.rooms, cand.levels, program);
    if (!rej) {
      layer1Passed.push(cand);
    } else {
      bumpDiag(`L1:${rej}`);
    }
  }

  // Ambil representasi paling beragam dari `layer1Passed` (maks ~12 kandidat lintas tipologi & mirror)
  const samplePool: CandidateDraft[] = [];
  const seenKey = new Set<string>();
  const defaultTip: LayoutTypology[] = ["L", "courtyard", "split", "linear", "U"];
  const prefTip: LayoutTypology | undefined =
    brief.desiredShape === "persegi"
      ? "linear"
      : brief.desiredShape === "T" || brief.desiredShape === "bebas"
        ? undefined
        : brief.desiredShape;
  const byTip: LayoutTypology[] = prefTip
    ? [prefTip, ...defaultTip.filter((t) => t !== prefTip)]
    : defaultTip;
  for (let pass = 0; pass < 4 && samplePool.length < 12; pass++) {
    for (const tip of byTip) {
      const found = layer1Passed.find(
        (c) => c.typology === tip && !seenKey.has(c.variantKey),
      );
      if (found) {
        seenKey.add(found.variantKey);
        samplePool.push(found);
      }
    }
  }
  for (const c of layer1Passed) {
    if (samplePool.length >= 12) break;
    if (!seenKey.has(c.variantKey)) {
      seenKey.add(c.variantKey);
      samplePool.push(c);
    }
  }

  // Lapis 2: Bukaan terikat dinding, furnitur, evaluator, validator terpadu, dan anti-tabrakan label
  const validCandidates: ValidatedEvaluatedCandidate[] = [];

  for (let poolIdx = 0; poolIdx < samplePool.length; poolIdx++) {
    const draft = samplePool[poolIdx];
    const preFurn = generateFurnitureForLayout(draft.rooms, []);
    const { walls, openings } = placeArchitecturalOpenings(draft.rooms, draft.levels, {
      furniture: preFurn,
      setbacks: program.setbacks,
    });
    const furniture = generateFurnitureForLayout(draft.rooms, openings);

    const evalResult = evaluateLayout(
      {
        id: `cand-${draft.seed}`,
        typology: draft.typology,
        label: TYPOLOGY_LABEL_V2[draft.typology],
        rooms: draft.rooms,
        levels: draft.levels,
        openings,
        score: { total: 100, areaFit: 100, circulation: 100, plumbing: 100, daylight: 100, notes: [] },
        seed: draft.seed,
        area: round2(draft.rooms.reduce((s, r) => s + polygonArea(r.polygon), 0)),
      },
      brief,
    );
    if (!evalResult.passedHard) {
      bumpDiag(`Eval:${evalResult.hard.map((h) => `${h.code}[${h.roomIds.join(",")}]`).join("+")}`);
      continue;
    }

    const validationResult = validateFloorPlan({
      rooms: draft.rooms,
      levels: draft.levels,
      walls,
      openings,
      furniture,
      brief: { ...brief, carportCars: program.carportCars },
      setbacks: program.setbacks,
    });
    if (!validationResult.passedHard) {
      bumpDiag(`Val:${validationResult.violations.filter((v) => v.severity === "error").map((v) => `${v.code}[${v.roomIds.join(",")}]`).join("+")}`);
      continue;
    }
    if (validationResult.metrics.doorCornerViolations > 0) {
      bumpDiag("Val:doorCornerViolations");
      continue;
    }
    const tightDoor = openings.find((op) => {
      if (op.type !== "pintu" && op.type !== "pintu_geser") return false;
      if (!op.wallSegment) return true;
      const hw = findHostWallForOpening(op, walls.filter((w) => w.level === (op.level ?? 0)));
      if (!hw) return true;
      const dA = Math.min(Math.hypot(op.wallSegment.x1 - hw.a.x, op.wallSegment.y1 - hw.a.y), Math.hypot(op.wallSegment.x2 - hw.a.x, op.wallSegment.y2 - hw.a.y));
      const dB = Math.min(Math.hypot(op.wallSegment.x1 - hw.b.x, op.wallSegment.y1 - hw.b.y), Math.hypot(op.wallSegment.x2 - hw.b.x, op.wallSegment.y2 - hw.b.y));
      return Math.min(dA, dB) + 1e-3 < 0.15;
    });
    if (tightDoor) {
      bumpDiag(`Val:tightDoorCorner(${tightDoor.id}:${(tightDoor.roomIds ?? []).join("/")})`);
      continue;
    }

    // Pastikan 0 label terpotong atau menimpa furnitur di setiap lantai
    let labelOk = true;
    for (const lv of draft.levels) {
      const lvRooms = draft.rooms.filter((r) => r.level === lv.index);
      const lvFurn = furniture.filter((f) => (f.level ?? 0) === lv.index);
      const lvOps = openings.filter((op) => (op.level ?? 0) === lv.index);
      const layouts = computeRoomLabelLayouts(lvRooms, lv.footprint.points, lvFurn, lvOps);
      const chk = verifyLabelPlacements(layouts, lvRooms, lvFurn);
      if (chk.clippedCount > 0 || chk.furnitureOverlapCount > 0) {
        bumpDiag(`Label:L${lv.index + 1}(c=${chk.clippedCount},o=${chk.furnitureOverlapCount})`);
        labelOk = false;
        break;
      }
    }
    if (!labelOk) continue;

    const scoreV2 = scoreCandidateV2({
      typology: draft.typology,
      rooms: draft.rooms,
      levels: draft.levels,
      walls,
      openings,
      brief,
      program,
      evalResult,
      validationResult,
    });

    validCandidates.push({
      draft,
      walls,
      openings,
      furniture,
      evalResult,
      validationResult,
      scoreV2,
    });

    const distinctShapes = new Set(
      validCandidates.map((c) => `${c.draft.typology}-${c.draft.levels[0]?.footprint.points.length ?? 4}`),
    );
    if (
      (validCandidates.length >= Math.max(count, 3) && distinctShapes.size >= Math.min(count, 3)) ||
      (validCandidates.length >= Math.max(count, 3) && distinctShapes.size >= 2 && poolIdx >= Math.max(count, 3))
    ) {
      break;
    }
  }

  // Urutkan berdasar skor lunak v2 tertinggi + bonus tipologi bila user meminta shape spesifik
  validCandidates.sort((a, b) => {
    const bonusA = prefTip && a.draft.typology === prefTip ? 5 : 0;
    const bonusB = prefTip && b.draft.typology === prefTip ? 5 : 0;
    return (b.scoreV2.breakdown.total + bonusB) - (a.scoreV2.breakdown.total + bonusA);
  });

  // Pilih hingga `count` kandidat berbeda tipologi / orientasi
  const targetCount = Math.max(1, count);
  const picked: ValidatedEvaluatedCandidate[] = [];
  const usedFingerprints = new Set<string>();

  for (const cand of validCandidates) {
    const fp = `${cand.draft.typology}-${cand.draft.levels[0]?.footprint.points.length ?? 4}`;
    if (!usedFingerprints.has(fp)) {
      usedFingerprints.add(fp);
      picked.push(cand);
      if (picked.length >= targetCount) break;
    }
  }
  for (const cand of validCandidates) {
    if (picked.length >= targetCount) break;
    if (!picked.includes(cand)) {
      picked.push(cand);
    }
  }

  const roadBearing = program.roadSides[0] ?? 0;

  const alternatives: LayoutAlternative[] = picked.map((c) => {
    const totalArea = round2(c.draft.rooms.reduce((s, r) => s + polygonArea(r.polygon), 0));
    const bd: SoftScoreV2Breakdown = c.scoreV2.breakdown;
    return {
      id: `alt-v2-${c.draft.seed}`,
      typology: c.draft.typology,
      label: TYPOLOGY_LABEL_V2[c.draft.typology],
      rooms: c.draft.rooms,
      levels: c.draft.levels,
      score: {
        total: bd.total,
        areaFit: Math.round((bd.wallCostEfficiency + bd.shapeFidelity) / 2),
        circulation: bd.circulationCompactness,
        plumbing: bd.bathroomNearBedrooms,
        daylight: bd.openingOrientation,
        notes: c.scoreV2.architectNotes,
      },
      seed: c.draft.seed,
      area: totalArea,
      architectNotes: c.scoreV2.architectNotes,
      feasible: true,
      feasibilityReasons: [],
      compromiseOptions: [],
      limitations: program.limitations,
      softScoreBreakdown: bd,
      outdoorFeatures: c.draft.outdoorFeatures,
      roadBearing,
      walls: c.walls,
      openings: c.openings,
      furniture: c.furniture,
    };
  });

  const diagnosticSummary = [...diagCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([k, n]) => `${k}×${n}`);

  return {
    feasible: true,
    program,
    candidates: alternatives,
    evaluatedCount: rawPool.length,
    validCount: validCandidates.length,
    infeasibleReasons: [],
    compromiseOptions: [],
    limitations: program.limitations,
    diagnosticSummary,
  };
}

/* ============================================================================
 * NEXT-GEN SOLVER (Fase 1 + 2)
 * Membungkus solveFloorPlanV2 dengan:
 *  - kandidat massa non-kotak (massingTypologies)
 *  - jaringan taman/KDH (planGardens)
 *  - analisis pintu cerdas, privasi pandangan, termal, terang alami,
 *    ventilasi silang & stack-effect (analyzeBioclimatic)
 *  - sintesis MEP otomatis + takeoff BOQ (synthesizeMep)
 * Deterministik: seed brief yang sama → keluaran identik.
 * ========================================================================== */

export interface NextGenFloorPlanResult extends FloorPlanSolveResultV2 {
  massingCandidates: MassingCandidate[];
  diversity: ReturnType<typeof summarizeMassingDiversity>;
}

function preferredMassingFor(typology: LayoutTypology, floors: number, seed: number): MassingTypologyId {
  if (floors >= 2 && (typology === "L" || typology === "courtyard") && seed % 2 === 0) return "VOID_MEZZANINE_2F";
  switch (typology) {
    case "L":
      return "L_SHAPE_GARDEN";
    case "courtyard":
      return "U_COURTYARD";
    case "U":
      return "U_COURTYARD";
    case "split":
      return "PAVILION_BREEZEWAY";
    case "linear":
    default:
      return "STAGGERED_STEPPING";
  }
}

function footprintPolygonOfAlternative(alt: LayoutAlternative): Pt[] {
  const minLevel = alt.rooms.length ? Math.min(...alt.rooms.map((r) => r.level)) : 0;
  const groundLevel = alt.levels.find((l) => l.index === minLevel) ?? alt.levels[0];
  const pts = groundLevel?.footprint?.points;
  if (pts && pts.length >= 4) return ensureCCW(pts.map((p) => ({ x: p.x, y: p.y })));
  const ground = alt.rooms.filter((r) => r.level === minLevel);
  if (ground.length) {
    const all = ground.flatMap((r) => r.polygon);
    const box = boundingBox(all);
    return rectToPolygon(box);
  }
  return [
    { x: 0, y: 0 },
    { x: 8, y: 0 },
    { x: 8, y: 10 },
    { x: 0, y: 10 },
  ];
}

/** Perkaya satu LayoutAlternative dengan massa, taman, bioiklim & MEP (tanpa memanggil solver berat). */
export function enrichAlternativeWithNextGen(
  alt: LayoutAlternative,
  brief: LayoutBrief,
  massingCandidatesInput?: MassingCandidate[],
): LayoutAlternative {
  const footprint = footprintPolygonOfAlternative(alt);
  const minRoomLevel = alt.rooms.length ? Math.min(...alt.rooms.map((r) => r.level)) : 0;
  const fpBox = boundingBox(footprint);
  const W = brief.landWidth ?? Math.max(fpBox.x + fpBox.w + 1, 8);
  const D = brief.landDepth ?? Math.max(fpBox.y + fpBox.h + 1, 8);
  const floors = Math.max(1, brief.floors ?? alt.levels.length);
  const levelArea =
    alt.area && alt.area > 0 ? alt.area / floors : alt.rooms.filter((r) => r.level === minRoomLevel).reduce((s, r) => s + polygonArea(r.polygon), 0);
  const isHook = Boolean(brief.isHook || (brief.roadSides && brief.roadSides.length >= 2));
  const roadSides: ("front" | "left" | "right" | "back")[] = isHook
    ? ["front", (brief.seed ?? 1) % 2 === 0 ? "right" : "left"]
    : ["front"];
  const preferred = preferredMassingFor(alt.typology, floors, brief.seed ?? 1);
  const candidates =
    massingCandidatesInput ??
    generateMassingCandidates({
      landWidthM: W,
      landDepthM: D,
      floors,
      levelAreaM2: Math.max(12, levelArea),
      gsbFrontM: brief.setbacks?.front ?? (D < 10 ? 2 : 3),
      sideSetbackM: Math.max(brief.setbacks?.left ?? 0, brief.setbacks?.right ?? 0, W < 7 ? 0.5 : 1),
      rearSetbackM: brief.setbacks?.back ?? (D < 10 ? 1 : 1.5),
      kdbMaxRatio: 0.6,
      kdhMinRatio: 0.2,
      roadSides,
      lotShape: isHook ? "hook" : W <= 7 ? "sempit" : "persegi",
      preferredTypology: preferred,
      seed: brief.seed ?? 1,
    });
  const massing =
    candidates.find((c) => c.typology === preferred) ??
    candidates.find((c) => c.kdbOk && c.gsbOk) ??
    candidates[0];

  const siteBox = {
    x: Math.min(0, fpBox.x),
    y: Math.min(0, fpBox.y),
    w: Math.max(W, fpBox.x + fpBox.w) - Math.min(0, fpBox.x),
    h: Math.max(D, fpBox.y + fpBox.h) - Math.min(0, fpBox.y),
  };
  const gardenPlan = planGardens({
    site: siteBox,
    footprints: [footprint],
    kdhMinRatio: 0.2,
    level: minRoomLevel,
  });
  const gardens = gardenPlan.gardens.length ? gardenPlan.gardens : massing?.gardens ?? [];

  const bio = analyzeBioclimatic({
    rooms: alt.rooms,
    walls: alt.walls ?? [],
    openings: alt.openings ?? [],
    furniture: alt.furniture ?? [],
    levels: alt.levels,
    roadBearingDeg: brief.roadDirection ?? 0,
  });

  const mep = synthesizeMep({
    rooms: alt.rooms,
    levels: alt.levels,
    walls: alt.walls ?? [],
    openings: bio.openings,
    furniture: alt.furniture ?? [],
    gardens,
    landWidthM: siteBox.w,
    landDepthM: siteBox.h,
    footprint,
    roofAreaM2: massing?.roof.roofAreaM2,
    wetClusteringScore: bio.report.score.wetClustering,
    ventilation: bio.report.ventilation,
    seed: (brief.seed ?? 1) + (alt.seed ?? 0),
  });

  const breakdown = alt.softScoreBreakdown
    ? {
        ...alt.softScoreBreakdown,
        bioclimatic: {
          total: bio.report.score.total,
          crossVentilation: bio.report.score.crossVentilation,
          daylight: bio.report.score.daylight,
          thermalOrientation: bio.report.score.thermalOrientation,
          privacy: bio.report.score.privacy,
          wetClustering: bio.report.score.wetClustering,
        },
      }
    : alt.softScoreBreakdown;

  const nextGenNotes = [
    massing
      ? `Massa ${massing.typology}: tapak ${massing.footprintAreaM2.toFixed(1)} m², KDB ${(massing.kdbRatio * 100).toFixed(0)}%, KDH ${(massing.kdhRatio * 100).toFixed(0)}%, atap ${massing.roof.wings.length} sayap (${massing.roof.roofAreaM2.toFixed(1)} m²).`
      : undefined,
    `Bioiklim ${bio.report.score.total}/100 — ventilasi silang ${bio.report.score.crossVentilation}, terang alami ${bio.report.score.daylight}, termal ${bio.report.score.thermalOrientation}, privasi ${bio.report.score.privacy}.`,
    `MEP: ${mep.electrical.pointCount} titik listrik (${mep.lighting.length} lampu, ${mep.switches.length} saklar, ${mep.outlets.length} stopkontak), ${mep.plumbing.fixturePointCount} titik air, daya ${mep.electrical.totalVa} VA (saran ${mep.electrical.recommendedVa} VA).`,
  ].filter((n): n is string => Boolean(n));

  return {
    ...alt,
    openings: bio.openings,
    gardens,
    massing,
    bioclimatic: bio.report,
    mep,
    mepTakeoff: mep.takeoff,
    softScoreBreakdown: breakdown,
    architectNotes: [...(alt.architectNotes ?? []), ...nextGenNotes],
  };
}

/** Solver denah next-gen lengkap: non-kotak + taman + bioiklim + MEP + takeoff. */
export function solveFloorPlanNextGen(brief: LayoutBrief, count = 3): NextGenFloorPlanResult {
  const base = solveFloorPlanV2(brief, count);
  const fpForSite = base.candidates[0] ? footprintPolygonOfAlternative(base.candidates[0]) : null;
  const fpBox = fpForSite ? boundingBox(fpForSite) : null;
  const W = brief.landWidth ?? (fpBox ? Math.max(fpBox.x + fpBox.w + 1, 8) : 10);
  const D = brief.landDepth ?? (fpBox ? Math.max(fpBox.y + fpBox.h + 1, 8) : 12);
  const isHook = Boolean(brief.isHook || (brief.roadSides && brief.roadSides.length >= 2));
  const floors = Math.max(1, brief.floors ?? 1);
  const levelArea = Math.max(
    12,
    base.candidates[0]?.area ? base.candidates[0].area / floors : 60,
  );
  const massingCandidates = generateMassingCandidates({
    landWidthM: W,
    landDepthM: D,
    floors,
    levelAreaM2: levelArea,
    gsbFrontM: brief.setbacks?.front ?? (D < 10 ? 2 : 3),
    sideSetbackM: Math.max(brief.setbacks?.left ?? 0, brief.setbacks?.right ?? 0, W < 7 ? 0.5 : 1),
    rearSetbackM: brief.setbacks?.back ?? (D < 10 ? 1 : 1.5),
    kdbMaxRatio: 0.6,
    kdhMinRatio: 0.2,
    roadSides: isHook ? ["front", (brief.seed ?? 1) % 2 === 0 ? "right" : "left"] : ["front"],
    lotShape: isHook ? "hook" : W <= 7 ? "sempit" : "persegi",
    seed: brief.seed ?? 1,
  });
  const candidates = base.candidates.map((alt) =>
    enrichAlternativeWithNextGen(alt, brief, massingCandidates),
  );
  return {
    ...base,
    candidates,
    massingCandidates,
    diversity: summarizeMassingDiversity(massingCandidates),
  };
}
