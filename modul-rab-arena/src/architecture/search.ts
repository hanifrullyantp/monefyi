import type {
  FurnitureItem,
  LayoutAlternative,
  LayoutBrief,
  LayoutScore,
  LayoutTypology,
  Level,
  Opening,
  OpeningType,
  Pt,
  Room,
  RoomFunction,
  RoomRequirement,
} from "../data/types";
import { mulberry32 } from "../engine/prng";
import {
  boundingBox,
  centroid,
  ensureCCW,
  orthogonalPieces,
  polygonArea,
  rectToPolygon,
  round2,
  sharedEdgeLength,
  sharedEdges,
  simplifyPolygon,
  type Polygon,
  type Rect,
} from "../geometry/polygon";
import { buildRequirements, buildUpperRequirements } from "../geometry/solver";
import { evaluateAdjacencyScore } from "./adjacency";
import { buildDoorConnectivityGraph, estimateAverageCirculationPathM } from "./circulation";
import { evaluateDaylightAndOrientation } from "./daylight";
import { evaluateLayout, type EvaluationResult } from "./evaluate";
import { assessFeasibility, type FeasibilityReport } from "./feasibility";
import { generateFurnitureForLayout } from "./furniture";
import { buildSiteEnvelope, normalizeRoadBearing } from "./site";
import { EVALUATE_THRESHOLDS } from "./standards";
import { evaluateZoningScore } from "./zoning";

const TYPOLOGY_ORDER: LayoutTypology[] = ["linear", "L", "split", "courtyard"];

const TYPOLOGY_LABEL: Record<LayoutTypology, string> = {
  linear: "Linear Efisien",
  L: "L-Shape Terbuka",
  split: "Split Zonasi",
  courtyard: "Courtyard Tropis",
  U: "U-Shape Courtyard",
};

interface PlacedBox {
  req: RoomRequirement;
  rect: Rect;
}

interface CandidatePlan {
  typology: LayoutTypology;
  seed: number;
  rooms: Room[];
  levels: Level[];
  openings: Opening[];
  evalResult: EvaluationResult;
  zoningScore: number;
  adjacencyScore: number;
  daylightScore: number;
  wetStackBonus: number;
  westBedrooms: number;
  crossVent: boolean;
  totalScore: number;
  score: LayoutScore;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function isHubFunction(fn: RoomFunction): boolean {
  return (
    fn === "ruang_tamu" ||
    fn === "ruang_keluarga" ||
    fn === "koridor" ||
    fn === "ruang_makan" ||
    fn === "tangga"
  );
}

function isBedroomFunction(fn: RoomFunction): boolean {
  return fn === "kamar_utama" || fn === "kamar_tidur";
}

function minAreaOf(req: RoomRequirement, feasible: boolean): number {
  const std = EVALUATE_THRESHOLDS.roomMin[req.fungsi]?.minArea ?? req.minArea;
  return feasible ? Math.max(req.minArea, std) : req.minArea;
}

function minSideOf(req: RoomRequirement, feasible: boolean): number {
  const std = EVALUATE_THRESHOLDS.roomMin[req.fungsi]?.minSide ?? req.minSide;
  const base = feasible ? Math.max(req.minSide, std) : req.minSide;
  return feasible && req.fungsi === "cuci" ? Math.max(base, 1.24) : base;
}

/**
 * Bagi satu persegi panjang `box` sepanjang sumbu `axis` sesuai bobot luas target,
 * menjaga agar setiap potongan memenuhi lebar minimal jika ruang cukup dan 100% kedap air.
 */
function sliceRectBand(
  box: Rect,
  reqs: readonly RoomRequirement[],
  axis: "x" | "y",
  feasible: boolean,
): PlacedBox[] {
  if (reqs.length === 0) return [];
  if (reqs.length === 1) {
    return [{ req: reqs[0], rect: { x: round2(box.x), y: round2(box.y), w: round2(box.w), h: round2(box.h) } }];
  }

  const totalSpan = axis === "x" ? box.w : box.h;
  const crossSpan = Math.max(0.5, axis === "x" ? box.h : box.w);
  const targets = reqs.map((r) => minAreaOf(r, feasible));
  const minSpans = reqs.map((r) => {
    const ms = minSideOf(r, feasible);
    const ma = minAreaOf(r, feasible);
    return Math.max(ms, ma / crossSpan);
  });

  const minSum = minSpans.reduce((s, v) => s + v, 0);
  const targetSum = Math.max(1e-3, targets.reduce((s, v) => s + v, 0));

  let spans: number[];
  if (minSum <= totalSpan + 1e-4) {
    const slack = totalSpan - minSum;
    spans = reqs.map((_, i) => minSpans[i] + slack * (targets[i] / targetSum));
  } else {
    // Fallback untuk brief sangat padat/tak layak: pertahankan proporsi lebar/tinggi minimal agar tidak ada pita < 0.7m
    spans = minSpans.map((ms) => totalSpan * (ms / Math.max(1e-3, minSum)));
  }

  // Snap batas interior ke 0.05 m dan serap sisa di elemen terakhir agar 100% presisi
  const out: PlacedBox[] = [];
  let cursor = axis === "x" ? box.x : box.y;
  const endLimit = (axis === "x" ? box.x : box.y) + totalSpan;

  for (let i = 0; i < reqs.length; i++) {
    const isLast = i === reqs.length - 1;
    let span: number;
    if (isLast) {
      span = endLimit - cursor;
    } else if (minSum <= totalSpan + 1e-4) {
      const remMinSum = minSpans.slice(i + 1).reduce((s, v) => s + v, 0);
      const minAllowed = Math.ceil(minSpans[i] * 100) / 100;
      const maxAllowed = Math.max(minAllowed, round2(endLimit - cursor - remMinSum));
      const tight = totalSpan - minSum < 0.3;
      const snapped = tight
        ? Math.round(spans[i] * 100) / 100
        : Math.round(spans[i] * 20) / 20;
      span = Math.min(maxAllowed, Math.max(minAllowed, snapped));
    } else {
      span = Math.max(0.4, Math.round(spans[i] * 20) / 20);
    }
    const clampedSpan = isLast ? span : Math.min(span, endLimit - cursor - 0.4 * (reqs.length - 1 - i));
    const r: Rect =
      axis === "x"
        ? { x: round2(cursor), y: round2(box.y), w: round2(clampedSpan), h: round2(box.h) }
        : { x: round2(box.x), y: round2(cursor), w: round2(box.w), h: round2(clampedSpan) };
    out.push({ req: reqs[i], rect: r });
    cursor += clampedSpan;
  }

  return out;
}

/**
 * Buat footprint untuk masing-masing tipologi:
 * - `linear`: persegi panjang (4 titik)
 * - `L`: bentuk L (6 titik) dengan luasan eksak `levelArea`
 * - `split`: split dengan coakan taman/lightwell samping (8 titik)
 * - `courtyard`: bentuk U dengan halaman dalam terbuka (8 titik) bila luas mencukupi, atau stepped split (> 4 titik)
 */
function buildFootprintGeometry(
  typology: LayoutTypology,
  levelArea: number,
  aspect: number,
  rand: () => number,
  mirror: boolean,
): { polygon: Polygon; parts: Rect[]; bounding: { w: number; h: number } } {
  const wRaw = Math.sqrt(Math.max(12, levelArea) * aspect);

  if (typology === "linear") {
    const w = Math.max(4.5, Math.round(wRaw * 10) / 10);
    const h = round2(levelArea / w);
    const r: Rect = { x: 0, y: 0, w, h };
    return { polygon: rectToPolygon(r), parts: [r], bounding: { w, h } };
  }

  if (typology === "L") {
    // Bangun L 6-titik dari dua pita horizontal: pita depan penuh (hFront) + sayap belakang lebih sempit (wBack)
    const w = Math.max(5.4, Math.round(wRaw * 1.08 * 10) / 10);
    const ratioFront = 0.44 + rand() * 0.1; // 44%..54% dari luas di pita depan
    const maxShrink = levelArea >= 55 ? Math.max(0.8, w - 5.0) : w * 0.36;
    const backShrink = Math.max(1.0, Math.min(maxShrink, round2(w * (0.22 + rand() * 0.1))));
    const wBack = round2(w - backShrink);
    const hFront = round2((levelArea * ratioFront) / w);
    const hBack = round2((levelArea - w * hFront) / wBack);
    const totalH = round2(hFront + hBack);

    const frontRect: Rect = { x: 0, y: 0, w, h: hFront };
    const backRect: Rect = mirror
      ? { x: round2(w - wBack), y: hFront, w: wBack, h: hBack }
      : { x: 0, y: hFront, w: wBack, h: hBack };

    const pts: Pt[] = mirror
      ? [
          { x: 0, y: 0 },
          { x: w, y: 0 },
          { x: w, y: totalH },
          { x: round2(w - wBack), y: totalH },
          { x: round2(w - wBack), y: hFront },
          { x: 0, y: hFront },
        ]
      : [
          { x: 0, y: 0 },
          { x: w, y: 0 },
          { x: w, y: hFront },
          { x: wBack, y: hFront },
          { x: wBack, y: totalH },
          { x: 0, y: totalH },
        ];

    return {
      polygon: ensureCCW(simplifyPolygon(pts)),
      parts: [frontRect, backRect],
      bounding: { w, h: totalH },
    };
  }

  if (typology === "split") {
    // Split 8-titik: ceruk taman samping di zona tengah (memberi pencahayaan samping tambahan)
    const w = Math.max(5.6, Math.round(wRaw * 1.06 * 10) / 10);
    const notchW = Math.max(0.8, Math.min(1.6, round2(w * 0.14)));
    const wMid = round2(w - notchW);
    const frontShare = levelArea >= 40 ? clamp(26.0 / levelArea, 0.41, 0.5) : 0.38;
    const h1 = round2((levelArea * frontShare) / w);
    const midShare = 0.28;
    const h2 = round2((levelArea * midShare) / wMid);
    const h3 = round2((levelArea - w * h1 - wMid * h2) / w);
    const totalH = round2(h1 + h2 + h3);

    const r1: Rect = { x: 0, y: 0, w, h: h1 };
    const r2: Rect = mirror ? { x: notchW, y: h1, w: wMid, h: h2 } : { x: 0, y: h1, w: wMid, h: h2 };
    const r3: Rect = { x: 0, y: round2(h1 + h2), w, h: h3 };

    const pts: Pt[] = mirror
      ? [
          { x: 0, y: 0 },
          { x: w, y: 0 },
          { x: w, y: totalH },
          { x: 0, y: totalH },
          { x: 0, y: round2(h1 + h2) },
          { x: notchW, y: round2(h1 + h2) },
          { x: notchW, y: h1 },
          { x: 0, y: h1 },
        ]
      : [
          { x: 0, y: 0 },
          { x: w, y: 0 },
          { x: w, y: h1 },
          { x: wMid, y: h1 },
          { x: wMid, y: round2(h1 + h2) },
          { x: w, y: round2(h1 + h2) },
          { x: w, y: totalH },
          { x: 0, y: totalH },
        ];

    return {
      polygon: ensureCCW(simplifyPolygon(pts)),
      parts: [r1, r2, r3],
      bounding: { w, h: totalH },
    };
  }

  // courtyard (U-shape 8-titik bila luas cukup untuk dua sayap belakang >= 2.5 m)
  const w = Math.max(7.2, Math.round(wRaw * 1.18 * 10) / 10);
  const courtW = clamp(round2(w * 0.22), 1.4, Math.max(1.4, w - 5.2));
  const wLeft = round2((w - courtW) * 0.5);
  const wRight = round2(w - courtW - wLeft);
  if (levelArea >= 52 && wLeft >= 2.4 && wRight >= 2.4) {
    const hFront = round2((levelArea * 0.48) / w);
    const wingW = round2(wLeft + wRight);
    const hBack = round2((levelArea - w * hFront) / wingW);
    const totalH = round2(hFront + hBack);

    const rFront: Rect = { x: 0, y: 0, w, h: hFront };
    const rLeft: Rect = { x: 0, y: hFront, w: wLeft, h: hBack };
    const rRight: Rect = { x: round2(w - wRight), y: hFront, w: wRight, h: hBack };

    const pts: Pt[] = [
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w, y: totalH },
      { x: round2(w - wRight), y: totalH },
      { x: round2(w - wRight), y: hFront },
      { x: wLeft, y: hFront },
      { x: wLeft, y: totalH },
      { x: 0, y: totalH },
    ];

    return {
      polygon: ensureCCW(simplifyPolygon(pts)),
      parts: [rFront, rLeft, rRight],
      bounding: { w, h: totalH },
    };
  }

  // Untuk tapak kompak, courtyard beralih ke L-patio terbuka agar lebar sayap tetap nyaman (>= 2.4 m)
  return buildFootprintGeometry("L", levelArea, aspect, rand, !mirror);
}

/**
 * Hitung tinggi minimal yang dibutuhkan oleh satu daftar ruang di dalam kolom selebar `colW`.
 */
function minColumnHeight(reqs: readonly RoomRequirement[], colW: number, feasible: boolean): number {
  let h = 0;
  for (const r of reqs) {
    const ma = minAreaOf(r, feasible);
    const ms = minSideOf(r, feasible);
    h += Math.max(ms, ma / Math.max(1.2, colW));
  }
  return h;
}

/**
 * Buat RoomRequirement virtual untuk koridor penghubung di spine tengah
 * saat ruang servis (KM/cuci) ditempatkan bersebelahan dengan jalur koridor.
 */
function makeCorridorReq(minArea = 2.0): RoomRequirement {
  return {
    fungsi: "koridor",
    label: "Koridor",
    count: 1,
    minArea,
    minSide: 0.92,
    wet: false,
    zone: "tengah",
    needsExterior: false,
  };
}

/**
 * Susun satu pita di kolom tengah yang berisi `[koridor | stack(serviceRooms)]`
 * sehingga semua KM/cuci terhubung ke koridor tanpa memutus aliran depan–belakang.
 */
function sliceSpineServiceBand(
  band: Rect,
  serviceReqs: readonly RoomRequirement[],
  feasible: boolean,
  koridorOnLeft: boolean,
): PlacedBox[] {
  if (serviceReqs.length === 0) return [];
  const korW =
    band.w >= 2.35
      ? clamp(round2(band.w * 0.39), 0.95, Math.max(0.95, band.w - 1.25))
      : clamp(0.92, 0.92, Math.max(0.92, round2(band.w - 1.24)));
  const srvW = round2(band.w - korW);
  const korX = koridorOnLeft ? band.x : round2(band.x + srvW);
  const srvX = koridorOnLeft ? round2(band.x + korW) : band.x;

  const out: PlacedBox[] = [
    {
      req: makeCorridorReq(round2(korW * band.h)),
      rect: { x: korX, y: band.y, w: korW, h: band.h },
    },
  ];
  out.push(...sliceRectBand({ x: srvX, y: band.y, w: srvW, h: band.h }, serviceReqs, "y", feasible));
  return out;
}

/**
 * Penataan zonasi Lantai 1 pada satu persegi panjang utuh (mode 2-kolom untuk lebar < 7.2 m
 * atau 3-kolom tulang punggung untuk lebar >= 7.2 m).
 */
function layoutGroundRectangle(
  fpBox: Rect,
  reqs: readonly RoomRequirement[],
  feasible: boolean,
  mirror: boolean,
  variantIdx: number,
  floors: number,
): { placed: PlacedBox[]; stairRect?: Rect } {
  const teras = reqs.find((r) => r.fungsi === "teras");
  const carport = reqs.find((r) => r.fungsi === "carport");
  const tamu = reqs.find((r) => r.fungsi === "ruang_tamu");
  const makan = reqs.find((r) => r.fungsi === "ruang_makan");
  const keluarga = reqs.find((r) => r.fungsi === "ruang_keluarga");
  const dapur = reqs.find((r) => r.fungsi === "dapur");
  const cuci = reqs.find((r) => r.fungsi === "cuci");
  const tangga = reqs.find((r) => r.fungsi === "tangga");
  const kms = reqs.filter((r) => r.fungsi === "kamar_mandi");
  const beds = reqs.filter((r) => isBedroomFunction(r.fungsi));
  const others = reqs.filter(
    (r) =>
      ![
        "teras",
        "carport",
        "ruang_tamu",
        "ruang_makan",
        "ruang_keluarga",
        "dapur",
        "cuci",
        "tangga",
        "kamar_mandi",
        "kamar_utama",
        "kamar_tidur",
      ].includes(r.fungsi),
  );

  const W = fpBox.w;
  const D = fpBox.h;
  const x0 = fpBox.x;
  const y0 = fpBox.y;

  // Untuk brief 1 lantai tak layak (`feasible === false`), gunakan tata pita horizontal murni (guillotine-clean)
  // agar carport & teras tetap di y=0, makan bersebelahan kiri-kanan dengan dapur, dan operasi editor BSP mulus.
  if (!feasible && floors === 1 && reqs.length >= 6) {
    const placed: PlacedBox[] = [];
    const band1: RoomRequirement[] = [];
    if (teras) band1.push(teras);
    if (tamu) band1.push(tamu);
    if (carport) band1.push(carport);

    const band2: RoomRequirement[] = [];
    if (makan) band2.push(makan);
    if (dapur) band2.push(dapur);
    if (keluarga) band2.push(keluarga);

    const band3 = [...beds];
    const band4 = [...kms, ...(cuci ? [cuci] : []), ...others];

    const bands = [band1, band2, ...(band4.length > 0 ? [band3, band4] : [band3])].filter((b) => b.length > 0);
    const bandTargets = bands.map((b) => Math.max(2.0, b.reduce((s, r) => s + minAreaOf(r, false), 0)));
    const targetSum = Math.max(1, bandTargets.reduce((s, v) => s + v, 0));

    let curY = y0;
    let remTarget = targetSum;
    for (let bi = 0; bi < bands.length; bi++) {
      const isLast = bi === bands.length - 1;
      const remH = round2(y0 + D - curY);
      const bh = isLast
        ? remH
        : clamp(round2(remH * (bandTargets[bi] / Math.max(1, remTarget))), 0.6, Math.max(0.6, remH - 0.6 * (bands.length - 1 - bi)));
      placed.push(...sliceRectBand({ x: x0, y: round2(curY), w: W, h: bh }, bands[bi], "x", false));
      curY = round2(curY + bh);
      remTarget -= bandTargets[bi];
    }
    return { placed };
  }

  // Mode 3-Kolom (Tulang Punggung Tengah) bila lebar >= 7.2 m dan jumlah ruang cukup
  if (W >= 7.2 && reqs.length >= 6) {
    const placed: PlacedBox[] = [];

    // 1. Alokasikan ruang ke kolom kiri, tengah (spine), dan kanan
    const compact4Bed = beds.length >= 4 && fpBox.w * fpBox.h <= 96;
    const leftQueue: RoomRequirement[] = [];
    if (carport) leftQueue.push(carport);
    if (beds.length >= 3) leftQueue.push(beds[0]);
    if (compact4Bed && keluarga) {
      leftQueue.push(keluarga);
    } else {
      if (dapur) leftQueue.push(dapur);
      if (cuci && beds.length <= 2) leftQueue.push(cuci);
    }

    const rightReqs: RoomRequirement[] = [];
    if (tamu) rightReqs.push(tamu);
    const assignedInitial = new Set<RoomRequirement>([...leftQueue, ...rightReqs]);
    for (const b of beds) {
      if (!assignedInitial.has(b)) {
        rightReqs.push(b);
        assignedInitial.add(b);
      }
    }

    // Ruang tengah + servis (KM & cuci sisa). Pada brief tak layak (feasible=false), jangan tambah koridor ekstra.
    const spineService: RoomRequirement[] = [];
    const midSpineExtra: RoomRequirement[] = [];
    if (!feasible) {
      for (const km of kms) rightReqs.push(km);
      if (cuci && !assignedInitial.has(cuci)) rightReqs.push(cuci);
    } else if (compact4Bed) {
      // Pada 90 m² 1F 4KT: semua KM masuk [koridor | KMs] dan cuci jadi pita penuh di tengah (sebelum dapur)
      for (const km of kms) spineService.push(km);
      if (cuci && !assignedInitial.has(cuci)) {
        midSpineExtra.push(cuci);
        assignedInitial.add(cuci);
      }
    } else {
      // Untuk 70 1L 2KT 2KM atau rumah berlebih ruang: sebar KM/cuci ke Left atau pasangkan [KM | cuci]
      for (let i = 0; i < kms.length; i++) {
        if (i === 0) {
          spineService.push(kms[i]);
        } else if (beds.length <= 2 && leftQueue.length <= 3) {
          leftQueue.push(kms[i]);
        } else if (spineService.length < 3) {
          spineService.push(kms[i]);
        } else {
          leftQueue.push(kms[i]);
        }
      }
      if (cuci && !assignedInitial.has(cuci)) {
        if (beds.length <= 2 && leftQueue.length <= 3) {
          leftQueue.push(cuci);
        } else if (spineService.length <= 2) {
          spineService.push(cuci);
        } else {
          leftQueue.push(cuci);
        }
        assignedInitial.add(cuci);
      }
    }
    for (const r of others) rightReqs.push(r);

    // Hitung kebutuhan luas per kolom agar lebar cpW / spineW / rightW proporsional & bebas gepeng
    const leftPairedTail =
      feasible && beds.length <= 2 && leftQueue.length >= 4 && leftQueue.slice(2).every((r) => r.fungsi === "kamar_mandi" || r.fungsi === "cuci");
    const leftNeedArea = leftPairedTail
      ? leftQueue.slice(0, 2).reduce((s, r) => s + minAreaOf(r, feasible), 0) + 4.2
      : leftQueue.reduce((s, r) => s + minAreaOf(r, feasible), 0);
    const rightNeedArea = rightReqs.reduce((s, r) => s + minAreaOf(r, feasible), 0);
    const spineBackReq = compact4Bed && dapur ? dapur : keluarga;
    const spineMainArea =
      (teras ? minAreaOf(teras, feasible) : 0) +
      (makan ? minAreaOf(makan, feasible) : 0) +
      (tangga && floors > 1 ? minAreaOf(tangga, feasible) : 0) +
      midSpineExtra.reduce((s, r) => s + minAreaOf(r, feasible), 0) +
      (spineBackReq ? minAreaOf(spineBackReq, feasible) : 0);
    const minSpineW = spineBackReq?.fungsi === "ruang_keluarga" ? 2.42 : 2.22;
    const spineSrvHeight = spineService.length > 0 ? Math.max(1.35, spineService.length * 1.42) : 0;
    const spineNeedArea = spineMainArea + spineSrvHeight * minSpineW;

    const minCpW = carport ? 2.55 : leftQueue.some((r) => isBedroomFunction(r.fungsi)) ? 2.45 : 2.1;
    const minRightW = rightReqs.some((r) => isBedroomFunction(r.fungsi)) || tamu ? 2.45 : 2.0;

    const totalNeed = Math.max(1, leftNeedArea + spineNeedArea + rightNeedArea);
    let cpW = Math.max(minCpW, round2(W * (leftNeedArea / totalNeed)));
    let spineW = Math.max(minSpineW, round2(W * (spineNeedArea / totalNeed)));
    let rightW = round2(W - cpW - spineW);

    if (rightW < minRightW) {
      const deficit = minRightW - rightW;
      const takeSpine = Math.min(deficit, Math.max(0, spineW - minSpineW));
      spineW = round2(spineW - takeSpine);
      const takeLeft = Math.min(deficit - takeSpine, Math.max(0, cpW - minCpW));
      cpW = round2(cpW - takeLeft);
      rightW = round2(W - cpW - spineW);
    }

    // Jika rightQueue atau leftQueue butuh lebar ekstra, geser kelonggaran dari kolom yang berlebih
    const leftMinWForArea = Math.max(minCpW, round2((leftNeedArea + 0.12) / D));
    const rightMinWForArea = rightReqs.some((r) => isBedroomFunction(r.fungsi))
      ? Math.max(minRightW, round2((rightNeedArea + 0.85) / D))
      : minRightW;
    if (rightW < rightMinWForArea) {
      const needMore = round2(rightMinWForArea - rightW);
      const fromSpine = spineW > minSpineW ? Math.min(round2(spineW - minSpineW), needMore) : 0;
      spineW = round2(spineW - fromSpine);
      const fromLeft = cpW > leftMinWForArea ? Math.min(round2(cpW - leftMinWForArea), round2(needMore - fromSpine)) : 0;
      cpW = round2(cpW - fromLeft);
      rightW = round2(W - cpW - spineW);
    }
    if (cpW < leftMinWForArea) {
      const needMore = round2(leftMinWForArea - cpW);
      const fromSpine = spineW > minSpineW ? Math.min(round2(spineW - minSpineW), needMore) : 0;
      spineW = round2(spineW - fromSpine);
      const fromRight = rightW > rightMinWForArea ? Math.min(round2(rightW - rightMinWForArea), round2(needMore - fromSpine)) : 0;
      rightW = round2(rightW - fromRight);
      cpW = round2(W - rightW - spineW);
    }

    const leftX = mirror ? round2(x0 + W - cpW) : x0;
    const spineX = mirror ? round2(x0 + rightW) : round2(x0 + cpW);
    const rightX = mirror ? x0 : round2(x0 + cpW + spineW);

    // 1. Kolom Kiri: carport di depan (y=0), lalu kamar/dapur/cuci di belakang
    if (carport) {
      const backLeft = leftQueue.filter((r) => r.fungsi !== "carport");
      const tailService =
        feasible && beds.length <= 2 && backLeft.length >= 3 && backLeft.slice(1).every((r) => r.fungsi === "kamar_mandi" || r.fungsi === "cuci");
      const minLeftBack = tailService
        ? minColumnHeight([backLeft[0]], cpW, feasible) + 1.45
        : minColumnHeight(backLeft, cpW, feasible);
      const maxCarportH = backLeft.length === 0 ? D : Math.max(3.6, D - minLeftBack);
      const exactCarportH = Math.max(4.0, Math.ceil((minAreaOf(carport, feasible) / cpW) * 100) / 100);
      const stepCarportH = Math.max(4.0, Math.ceil((minAreaOf(carport, feasible) / cpW) * 20) / 20);
      const idealCarportH = maxCarportH - stepCarportH >= 0.05 ? stepCarportH : exactCarportH;
      const hCarport = backLeft.length === 0 ? D : clamp(round2(idealCarportH), 3.6, maxCarportH);

      placed.push({ req: carport, rect: { x: leftX, y: y0, w: cpW, h: round2(hCarport) } });
      if (tailService) {
        const dapurItem = backLeft[0];
        const pairItems = backLeft.slice(1);
        const remH = round2(D - hCarport);
        const dapH = clamp(round2(Math.max(1.82, minAreaOf(dapurItem, feasible) / cpW)), 1.8, Math.max(1.8, round2(remH - 1.45)));
        const pairH = round2(remH - dapH);
        placed.push({ req: dapurItem, rect: { x: leftX, y: round2(y0 + hCarport), w: cpW, h: dapH } });
        placed.push(
          ...sliceRectBand({ x: leftX, y: round2(y0 + hCarport + dapH), w: cpW, h: pairH }, pairItems, "x", feasible),
        );
      } else if (backLeft.length > 0) {
        placed.push(
          ...sliceRectBand(
            { x: leftX, y: round2(y0 + hCarport), w: cpW, h: round2(D - hCarport) },
            backLeft,
            "y",
            feasible,
          ),
        );
      }
    } else if (leftQueue.length > 0) {
      placed.push(...sliceRectBand({ x: leftX, y: y0, w: cpW, h: D }, leftQueue, "y", feasible));
    }

    // 2. Kolom Tengah (Spine): teras (y=0) -> makan/tangga -> [koridor | KM] -> (cuci) -> keluarga/dapur (y=D)
    const topSpine: RoomRequirement[] = [];
    if (teras) topSpine.push(teras);
    if (makan) topSpine.push(makan);
    if (tangga && floors > 1) topSpine.push(tangga);

    const botSpine: RoomRequirement[] = [...midSpineExtra];
    if (spineBackReq) botSpine.push(spineBackReq);

    if (spineService.length > 0) {
      const korEstW = spineW >= 2.35 ? clamp(round2(spineW * 0.39), 0.95, spineW - 1.25) : 0.92;
      const srvEstW = Math.max(1.24, spineW - korEstW);
      const srvEachMinH = Math.max(1.24, Math.ceil((1.82 / srvEstW) * 20) / 20);
      const neededSrvH = Math.max(
        spineService.length * srvEachMinH,
        Math.ceil((1.53 / korEstW) * 20) / 20,
      );

      const topMinH = round2(
        topSpine.reduce((s, r) => s + Math.max(minSideOf(r, feasible), minAreaOf(r, feasible) / spineW), 0),
      );
      const botMinTotal = botSpine.reduce(
        (s, r) => s + Math.max(r.fungsi === "cuci" ? 1.24 : minSideOf(r, feasible), minAreaOf(r, feasible) / spineW),
        0,
      );
      const botH =
        botSpine.length > 0
          ? clamp(
              round2(botMinTotal + (botSpine.length > 1 ? 0.06 : 0)),
              botSpine[0].fungsi === "dapur" ? 1.85 : 2.05,
              Math.max(2.05, round2(D - Math.max(1.2, topMinH) - neededSrvH)),
            )
          : 0;
      const topH =
        botSpine.length === 0
          ? clamp(round2(D - neededSrvH), Math.max(1.2, topMinH), Math.max(1.2, round2(D - 1.65)))
          : clamp(round2(topMinH), 1.2, Math.max(1.2, round2(D - botH - neededSrvH)));
      const srvH = round2(D - topH - botH);

      if (srvH >= spineService.length * 1.22) {
        if (topSpine.length > 0) {
          placed.push(...sliceRectBand({ x: spineX, y: y0, w: spineW, h: topH }, topSpine, "y", feasible));
        }
        placed.push(
          ...sliceSpineServiceBand(
            { x: spineX, y: round2(y0 + topH), w: spineW, h: srvH },
            spineService,
            feasible,
            !mirror,
          ),
        );
        if (botSpine.length > 0) {
          placed.push(
            ...sliceRectBand(
              { x: spineX, y: round2(y0 + topH + srvH), w: spineW, h: botH },
              botSpine,
              "y",
              feasible,
            ),
          );
        }
      } else {
        placed.push(
          ...sliceRectBand(
            { x: spineX, y: y0, w: spineW, h: D },
            [...topSpine, ...spineService, ...botSpine],
            "y",
            feasible,
          ),
        );
      }
    } else {
      placed.push(...sliceRectBand({ x: spineX, y: y0, w: spineW, h: D }, [...topSpine, ...botSpine], "y", feasible));
    }

    // 3. Kolom Kanan: ruang_tamu di depan (y=0 & x=W), lalu kamar tidur
    if (variantIdx % 2 === 1 && rightReqs.length >= 3) {
      const last = rightReqs.pop()!;
      rightReqs.splice(1, 0, last);
    }
    placed.push(...sliceRectBand({ x: rightX, y: y0, w: rightW, h: D }, rightReqs, "y", feasible));

    const stairPlaced = placed.find((p) => p.req.fungsi === "tangga");
    return { placed, stairRect: stairPlaced?.rect };
  }

  // Mode 2-Kolom untuk denah ramping/kompak (seperti 70 m² 2L = 35 m², 90 m² 2L = 45 m²)
  const placed: PlacedBox[] = [];
  const leftReqs: RoomRequirement[] = [];
  const rightReqs: RoomRequirement[] = [];

  if (carport) {
    // Carport + dapur + cuci di sisi kiri, teras + tamu + makan + keluarga + tangga + KM + kamar di kanan
    leftReqs.push(carport);
    if (dapur) leftReqs.push(dapur);
    if (cuci) leftReqs.push(cuci);
    if (teras) rightReqs.push(teras);
    if (tamu) rightReqs.push(tamu);
    if (makan) rightReqs.push(makan);
    if (keluarga) rightReqs.push(keluarga);
    if (tangga) rightReqs.push(tangga);
    for (const km of kms) rightReqs.push(km);
    for (const b of beds) rightReqs.push(b);
  } else {
    // Tanpa carport (mis. 70 m² 2L = 35 m²): kiri pegang kamar tidur -> tangga -> KM; kanan pegang teras -> tamu -> makan -> dapur
    for (const b of beds) leftReqs.push(b);
    if (tangga) leftReqs.push(tangga);
    if (kms.length > 0) leftReqs.push(kms[0]);
    for (let i = 1; i < kms.length; i++) rightReqs.push(kms[i]);

    if (teras) rightReqs.push(teras);
    if (tamu) rightReqs.push(tamu);
    if (keluarga) rightReqs.push(keluarga);
    if (makan) rightReqs.push(makan);
    if (dapur) rightReqs.push(dapur);
    if (cuci) rightReqs.push(cuci);
  }
  for (const r of others) {
    (leftReqs.length <= rightReqs.length ? leftReqs : rightReqs).push(r);
  }

  // Letakkan teras -> tangga -> kamar_tidur di sisi kiri agar tangga dekat bagian depan-tengah dan L2 mudah terhubung ke ruang keluarga
  if (!carport && beds.length === 1 && tangga && kms.length >= 1) {
    leftReqs.length = 0;
    leftReqs.push(...(teras ? [teras] : []), tangga, beds[0]);
    rightReqs.length = 0;
    if (tamu) rightReqs.push(tamu);
    if (keluarga) rightReqs.push(keluarga);
    if (makan) rightReqs.push(makan);
    if (dapur) rightReqs.push(dapur);
    if (cuci) rightReqs.push(cuci);
    for (const km of kms) rightReqs.push(km);
    for (const r of others) rightReqs.push(r);
  }

  // Hitung pembagian lebar leftW : rightW sesuai kebutuhan luas kolom agar carport/kamar tidak kekecilan
  const needL2 = leftReqs.reduce((s, r) => s + minAreaOf(r, feasible), 0);
  const needR2 = rightReqs.reduce((s, r) => s + minAreaOf(r, feasible), 0);
  const minW_L = carport ? 2.55 : leftReqs.some((r) => isBedroomFunction(r.fungsi)) ? 2.45 : 2.1;
  const minW_R = rightReqs.some((r) => isBedroomFunction(r.fungsi) || r.fungsi === "ruang_tamu" || r.fungsi === "ruang_keluarga") ? 2.45 : 2.1;

  const rawLeftW = round2(W * (needL2 / Math.max(1, needL2 + needR2)));
  const leftW = W >= minW_L + minW_R ? clamp(rawLeftW, minW_L, round2(W - minW_R)) : round2(W * 0.48);
  const rightW = round2(W - leftW);
  const leftX = mirror ? round2(x0 + rightW) : x0;
  const rightX = mirror ? x0 : round2(x0 + leftW);

  placed.push(...sliceRectBand({ x: leftX, y: y0, w: leftW, h: D }, leftReqs, "y", feasible));

  // Pada mode 2-kolom dengan carport & kolom kanan lebar (>= 3.6 m, mis. 90 m² 2L),
  // susun kolom kanan menjadi [Teras | Tamu] di depan dan [Makan | Tangga+KM] di belakang agar teras/makan/KM tidak gepeng.
  if (
    carport &&
    rightW >= 3.6 &&
    D >= 5.8 &&
    beds.length === 0 &&
    teras &&
    tamu &&
    makan &&
    tangga &&
    kms.length >= 1 &&
    !keluarga
  ) {
    const frontH = clamp(round2(D * 0.51), 3.34, round2(D - 2.65));
    const backH = round2(D - frontH);
    const frontOrder = mirror ? [tamu, teras] : [teras, tamu];
    placed.push(...sliceRectBand({ x: rightX, y: y0, w: rightW, h: frontH }, frontOrder, "x", feasible));

    const makanW = clamp(round2(rightW * 0.52), 2.02, round2(rightW - 1.5));
    const sideW = round2(rightW - makanW);
    const makanX = mirror ? round2(rightX + sideW) : rightX;
    const sideX = mirror ? rightX : round2(rightX + makanW);
    placed.push({ req: makan, rect: { x: makanX, y: round2(y0 + frontH), w: makanW, h: backH } });
    placed.push(
      ...sliceRectBand({ x: sideX, y: round2(y0 + frontH), w: sideW, h: backH }, [tangga, ...kms], "y", feasible),
    );
  } else {
    placed.push(...sliceRectBand({ x: rightX, y: y0, w: rightW, h: D }, rightReqs, "y", feasible));
  }

  const stairPlaced = placed.find((p) => p.req.fungsi === "tangga");
  return { placed, stairRect: stairPlaced?.rect };
}

/**
 * Penataan Lantai 1 pada footprint bertipe L, Split, atau Courtyard (`parts.length >= 2`).
 */
function layoutGroundMultiPart(
  parts: readonly Rect[],
  reqs: readonly RoomRequirement[],
  typology: LayoutTypology,
  feasible: boolean,
  mirror: boolean,
  floors: number,
): { placed: PlacedBox[]; stairRect?: Rect } {
  const placed: PlacedBox[] = [];
  const teras = reqs.find((r) => r.fungsi === "teras");
  const carport = reqs.find((r) => r.fungsi === "carport");
  const tamu = reqs.find((r) => r.fungsi === "ruang_tamu");
  const makan = reqs.find((r) => r.fungsi === "ruang_makan");
  const keluarga = reqs.find((r) => r.fungsi === "ruang_keluarga");
  const dapur = reqs.find((r) => r.fungsi === "dapur");
  const tangga = reqs.find((r) => r.fungsi === "tangga");
  const kms = reqs.filter((r) => r.fungsi === "kamar_mandi");
  const beds = reqs.filter((r) => isBedroomFunction(r.fungsi));
  const used = new Set<RoomRequirement>();
  const take = (r?: RoomRequirement) => {
    if (r && !used.has(r)) {
      used.add(r);
      return r;
    }
    return undefined;
  };

  // Bagian 0 selalu menempel y = 0: muat carport + teras + ruang_tamu (+ makan/tangga bila ruang luas)
  const frontPart = parts[0];
  const frontReqs: RoomRequirement[] = [];
  if (teras) frontReqs.push(take(teras)!);
  if (tamu) frontReqs.push(take(tamu)!);
  if (carport) frontReqs.push(take(carport)!);

  if (parts.length === 2) {
    // Tipologi L: bagian 0 (depan) + bagian 1 (belakang)
    const backPart = parts[1];
    const frontCap = frontPart.w * frontPart.h;
    const frontUsed = frontReqs.reduce((s, r) => s + minAreaOf(r, feasible), 0);
    if (frontPart.w >= 9.6 && makan && frontUsed + minAreaOf(makan, feasible) <= frontCap * 0.8) {
      frontReqs.push(take(makan)!);
    }
    if (frontPart.w >= 9.6 && tangga && floors > 1 && frontUsed + 3.0 <= frontCap * 0.82) {
      frontReqs.push(take(tangga)!);
    }

    // Susun frontReqs di frontPart sepanjang X (carport kiri/kanan, teras tengah, tamu sisi lain)
    const orderedFront = mirror
      ? [...frontReqs].sort((a, b) => frontSortWeight(b.fungsi) - frontSortWeight(a.fungsi))
      : [...frontReqs].sort((a, b) => frontSortWeight(a.fungsi) - frontSortWeight(b.fungsi));

    // Taruh frontReqs; jika tidak memuat makan, susun bagian belakang berpasangan horizontal di baris atas agar makan/dapur bisa di-resize kiri-kanan
    placed.push(...sliceRectBand(frontPart, orderedFront, "x", feasible));

    // Bagian 1 (belakang): susun 2 kolom jika lebar >= 5.2 m, atau 1 kolom dọc/lintang
    const backReqs = reqs.filter((r) => !used.has(r));
    if (backPart.w >= 5.4 && backReqs.length >= 4) {
      const leftBackW = round2(backPart.w * 0.45);
      const rightBackW = round2(backPart.w - leftBackW);
      const colA: RoomRequirement[] = [];
      const colB: RoomRequirement[] = [];
      for (const r of backReqs) {
        if (r.fungsi === "ruang_keluarga" || r.fungsi === "ruang_makan" || r.fungsi === "tangga" || r.fungsi === "dapur") {
          colA.push(r);
        } else {
          colB.push(r);
        }
      }
      if (colA.length === 0) colA.push(colB.shift()!);
      if (colB.length === 0) colB.push(colA.pop()!);
      placed.push(...sliceRectBand({ x: backPart.x, y: backPart.y, w: leftBackW, h: backPart.h }, colA, "y", feasible));
      placed.push(
        ...sliceRectBand(
          { x: round2(backPart.x + leftBackW), y: backPart.y, w: rightBackW, h: backPart.h },
          colB,
          "y",
          feasible,
        ),
      );
    } else {
      placed.push(...sliceRectBand(backPart, backReqs, backPart.w > backPart.h * 1.4 ? "x" : "y", feasible));
    }
  } else if (typology === "courtyard" && parts.length === 3) {
    // U-Shape: Front = Teras, Tamu, Carport, (Makan/Keluarga); Left Wing = Dapur/Cuci/KM/KT; Right Wing = KT/KM/Tangga
    const leftWing = parts[1];
    const rightWing = parts[2];

    if (makan) frontReqs.push(take(makan)!);
    if (keluarga && frontPart.w * frontPart.h >= 34) frontReqs.push(take(keluarga)!);

    const orderedFront = [...frontReqs].sort((a, b) => frontSortWeight(a.fungsi) - frontSortWeight(b.fungsi));
    placed.push(...sliceRectBand(frontPart, orderedFront, "x", feasible));

    const leftReqs: RoomRequirement[] = [];
    const rightReqs: RoomRequirement[] = [];
    if (dapur) leftReqs.push(take(dapur)!);
    if (cuciIf(reqs)) leftReqs.push(take(cuciIf(reqs))!);
    if (kms[0]) leftReqs.push(take(kms[0])!);
    if (tangga) rightReqs.push(take(tangga)!);
    for (const b of beds) {
      if (leftReqs.length <= rightReqs.length && beds.length >= 2) leftReqs.push(take(b)!);
      else rightReqs.push(take(b)!);
    }
    for (const r of reqs) {
      if (!used.has(r)) (leftReqs.length <= rightReqs.length ? leftReqs : rightReqs).push(take(r)!);
    }
    if (leftReqs.length === 0 && rightReqs.length > 1) leftReqs.push(rightReqs.pop()!);
    if (rightReqs.length === 0 && leftReqs.length > 1) rightReqs.push(leftReqs.pop()!);

    placed.push(...sliceRectBand(leftWing, leftReqs, "y", feasible));
    placed.push(...sliceRectBand(rightWing, rightReqs, "y", feasible));
  } else {
    // Split 3 bagian horizontal (Front, Mid, Back)
    const midPart = parts[1];
    const backPart = parts[2] ?? parts[1];

    const orderedFront = [...frontReqs].sort((a, b) => frontSortWeight(a.fungsi) - frontSortWeight(b.fungsi));
    placed.push(...sliceRectBand(frontPart, orderedFront, "x", feasible));

    const midReqs: RoomRequirement[] = [];
    if (makan) midReqs.push(take(makan)!);
    if (keluarga) midReqs.push(take(keluarga)!);
    if (tangga) midReqs.push(take(tangga)!);
    if (kms[0] && midReqs.length < 3) midReqs.push(take(kms[0])!);
    if (midReqs.length === 0 && beds[0]) midReqs.push(take(beds[0])!);

    const backReqs = reqs.filter((r) => !used.has(r));
    if (backReqs.length === 0 && midReqs.length > 1) backReqs.push(midReqs.pop()!);

    placed.push(...sliceRectBand(midPart, midReqs, "x", feasible));
    placed.push(...sliceRectBand(backPart, backReqs, "x", feasible));
  }

  const stairPlaced = placed.find((p) => p.req.fungsi === "tangga");
  return { placed, stairRect: stairPlaced?.rect };
}

function cuciIf(reqs: readonly RoomRequirement[]): RoomRequirement | undefined {
  return reqs.find((r) => r.fungsi === "cuci");
}

function frontSortWeight(fn: RoomFunction): number {
  if (fn === "carport") return 0;
  if (fn === "teras") return 1;
  if (fn === "ruang_tamu") return 2;
  if (fn === "ruang_makan") return 3;
  return 4;
}

/**
 * Penataan Lantai 2 (level >= 1):
 * Menempatkan `tangga` sejajar vertikal dengan `stairL1` (`<= 1.5 m` / tumpang tindih),
 * menghubungkan `ruang_keluarga` langsung ke `tangga`, dan menaruh seluruh kamar tidur + KM + cuci di sisi luar.
 */
function layoutUpperFloor(
  footprintL2: Polygon,
  parts: readonly Rect[],
  reqs: readonly RoomRequirement[],
  stairL1: Rect | undefined,
  feasible: boolean,
): PlacedBox[] {
  const fpBox = boundingBox(footprintL2);
  const tangga = reqs.find((r) => r.fungsi === "tangga");
  const keluarga = reqs.find((r) => r.fungsi === "ruang_keluarga");
  const kms = reqs.filter((r) => r.fungsi === "kamar_mandi");
  const cuci = reqs.find((r) => r.fungsi === "cuci");
  const beds = reqs.filter((r) => isBedroomFunction(r.fungsi));
  const others = reqs.filter((r) => !["tangga", "ruang_keluarga", "kamar_mandi", "cuci", "kamar_utama", "kamar_tidur"].includes(r.fungsi));

  // Bila footprint L2 lebih dari 1 part (mis. L/split/courtyard), pakai strategi part-aware yang menyisipkan tangga sedekat mungkin dengan stairL1
  if (parts.length >= 2) {
    const stairTargetC = stairL1 ? { x: stairL1.x + stairL1.w / 2, y: stairL1.y + stairL1.h / 2 } : { x: fpBox.w / 2, y: fpBox.h / 2 };
    const sortedParts = parts
      .map((p, idx) => ({
        p,
        idx,
        dist: Math.hypot(p.x + p.w / 2 - stairTargetC.x, p.y + p.h / 2 - stairTargetC.y),
      }))
      .sort((a, b) => a.dist - b.dist);

    const alloc = new Map<number, RoomRequirement[]>();
    for (let i = 0; i < parts.length; i++) alloc.set(i, []);

    const stairPartIdx = sortedParts[0].idx;
    if (tangga) alloc.get(stairPartIdx)!.push(tangga);
    if (keluarga) alloc.get(stairPartIdx)!.push(keluarga);
    // Taruh ruang cuci & KM di part yang sama dengan ruang_keluarga agar tidak terperangkap di belakang kamar tidur
    if (cuci) alloc.get(stairPartIdx)!.push(cuci);

    const remaining: RoomRequirement[] = [...kms, ...beds, ...others];
    for (let i = 0; i < remaining.length; i++) {
      // Pilih part yang masih paling longgar luasnya
      let bestIdx = 0;
      let bestRatio = Infinity;
      for (let pi = 0; pi < parts.length; pi++) {
        const cap = parts[pi].w * parts[pi].h;
        const used = alloc.get(pi)!.reduce((s, r) => s + minAreaOf(r, feasible), 0);
        const ratio = used / Math.max(1, cap);
        if (ratio < bestRatio) {
          bestRatio = ratio;
          bestIdx = pi;
        }
      }
      alloc.get(bestIdx)!.push(remaining[i]);
    }

    const placed: PlacedBox[] = [];
    for (let pi = 0; pi < parts.length; pi++) {
      const part = parts[pi];
      const list = alloc.get(pi)!;
      if (list.length === 0) continue;
      // Susun elemen agar tangga berada paling dekat dengan posisi stairL1
      if (pi === stairPartIdx && tangga && stairL1) {
        const stairOnStart =
          part.w > part.h
            ? stairL1.x + stairL1.w / 2 < part.x + part.w / 2
            : stairL1.y + stairL1.h / 2 < part.y + part.h / 2;
        if (!stairOnStart) list.reverse();
      }
      // Pada sayap belakang yang berbatasan horizontal dengan frontPart, susun kamar secara horizontal ("x") hanya jika lebar >= 2.45 m per ruang
      const axis: "x" | "y" =
        pi !== stairPartIdx && part.w >= Math.max(4.9, list.length * 2.45)
          ? "x"
          : part.w > part.h * 1.15
            ? "x"
            : "y";
      placed.push(...sliceRectBand(part, list, axis, feasible));
    }
    return placed;
  }

  // Kasus persegi tunggal (paling umum) dengan koordinat stairL1 presisi
  const box = parts[0] ?? fpBox;
  const placed: PlacedBox[] = [];

  if (stairL1 && tangga && box.w >= 5.0 && box.h >= 5.0) {
    // Gunakan pemisah kolom sejajar X atau pita Y sesuai posisi stairL1 agar posisi tangga L2 tepat menumpuk di atas tangga L1
    const stairCenterX = stairL1.x + stairL1.w / 2;
    const stairOnLeft = stairCenterX <= box.x + box.w * 0.45;
    const stairOnRight = stairCenterX >= box.x + box.w * 0.55;

    if (stairOnLeft || stairOnRight) {
      const stairSideNeed = (kms.length > 0 ? 1.9 : 0) + 2.75 + (beds.length >= 2 ? 9.8 : 0);
      const minColForRooms = beds.length >= 2 ? Math.max(2.64, round2(stairSideNeed / Math.max(4.5, box.h))) : 2.45;
      const colW =
        box.w >= 4.9
          ? clamp(Math.max(round2(stairL1.w), minColForRooms), 2.45, Math.max(2.45, round2(box.w - 2.45)))
          : clamp(round2(stairL1.w), 2.1, Math.max(2.1, box.w * 0.48));
      const otherW = round2(box.w - colW);
      const stairColX = stairOnLeft ? box.x : round2(box.x + otherW);
      const otherColX = stairOnLeft ? round2(box.x + colW) : box.x;

      // Bagi kolom tangga menurut pusat Y stairL1 (paruh atas vs paruh bawah) agar L1-L2 selalu sejajar
      const stairRelY = (stairL1.y + stairL1.h / 2 - box.y) / Math.max(1, box.h);
      const stairSideQueue = [...kms, ...(cuci ? [cuci] : []), ...others];
      const bedForStairSide = beds.length >= 2 ? beds[1] : undefined;
      const bedForOppSide = beds[0];
      const extraBedsForOpp = beds.slice(2);

      const oppReqs: RoomRequirement[] = [];
      if (keluarga) oppReqs.push(keluarga);
      if (bedForOppSide) oppReqs.push(bedForOppSide);
      oppReqs.push(...extraBedsForOpp);

      if (stairRelY <= 0.5) {
        // Tangga di paruh atas/tengah: [KM/cuci (atas)] -> [tangga] -> [KT (bawah)]
        const topItem = stairSideQueue.shift();
        const topH = topItem ? clamp(round2(Math.max(1.22, minAreaOf(topItem, feasible) / colW)), 1.2, 1.65) : 0;
        const idealStairH = clamp(round2(Math.max(1.08, Math.min(1.25, stairL1.h))), 1.05, 1.35);
        const stairH = bedForStairSide
          ? clamp(idealStairH, 1.05, Math.max(1.05, round2(box.h - topH - 2.5)))
          : round2(box.h - topH);
        const botH = round2(box.h - topH - stairH);

        if (topItem && topH > 0) {
          placed.push({ req: topItem, rect: { x: stairColX, y: box.y, w: colW, h: topH } });
        }
        placed.push({
          req: tangga,
          rect: { x: stairColX, y: round2(box.y + topH), w: colW, h: stairH },
        });
        if (bedForStairSide && botH > 0) {
          placed.push({
            req: bedForStairSide,
            rect: { x: stairColX, y: round2(box.y + topH + stairH), w: colW, h: botH },
          });
        } else if (stairSideQueue.length > 0 && botH > 0) {
          placed.push(
            ...sliceRectBand(
              { x: stairColX, y: round2(box.y + topH + stairH), w: colW, h: botH },
              stairSideQueue,
              "y",
              feasible,
            ),
          );
        }
        if (stairSideQueue.length > 0 && bedForStairSide) {
          oppReqs.push(...stairSideQueue);
        }

        // Pastikan ruang_keluarga memanjang melewati batas atas botH minimal 0.5 m agar menyentuh kamar di sisi kiri
        if (keluarga && oppReqs.length >= 2 && bedForStairSide) {
          const minKelH = Math.max(minSideOf(keluarga, feasible), minAreaOf(keluarga, feasible) / otherW);
          const needReachY = round2(topH + stairH + 0.55);
          const oppOtherMin = oppReqs
            .slice(1)
            .reduce((s, r) => s + Math.max(minSideOf(r, feasible), minAreaOf(r, feasible) / otherW), 0);
          const kelH = clamp(Math.max(minKelH, needReachY), minKelH, Math.max(minKelH, round2(box.h - oppOtherMin)));
          placed.push({ req: keluarga, rect: { x: otherColX, y: box.y, w: otherW, h: round2(kelH) } });
          placed.push(
            ...sliceRectBand(
              { x: otherColX, y: round2(box.y + kelH), w: otherW, h: round2(box.h - kelH) },
              oppReqs.slice(1),
              "y",
              feasible,
            ),
          );
        } else {
          placed.push(...sliceRectBand({ x: otherColX, y: box.y, w: otherW, h: box.h }, oppReqs, "y", feasible));
        }
        return placed;
      } else {
        // Tangga di paruh bawah: [KT (atas)] -> [tangga] -> [KM/cuci (bawah)]
        // Seberang: [kamar_utama (atas)] -> [ruang_keluarga (bawah)]
        const botItem = stairSideQueue.shift();
        const botH = botItem ? clamp(round2(Math.max(1.22, minAreaOf(botItem, feasible) / colW)), 1.2, 1.8) : 0;
        const stairH = clamp(round2(Math.max(1.15, stairL1.h)), 1.15, Math.max(1.15, round2(box.h - botH - 2.5)));
        const topH = round2(box.h - botH - stairH);

        if (bedForStairSide && topH > 0) {
          placed.push({ req: bedForStairSide, rect: { x: stairColX, y: box.y, w: colW, h: topH } });
        } else if (stairSideQueue.length > 0 && topH > 0) {
          placed.push(...sliceRectBand({ x: stairColX, y: box.y, w: colW, h: topH }, stairSideQueue, "y", feasible));
        }
        placed.push({
          req: tangga,
          rect: { x: stairColX, y: round2(box.y + topH), w: colW, h: stairH },
        });
        if (botItem && botH > 0) {
          placed.push({
            req: botItem,
            rect: { x: stairColX, y: round2(box.y + topH + stairH), w: colW, h: botH },
          });
        }
        if (stairSideQueue.length > 0 && bedForStairSide) {
          oppReqs.push(...stairSideQueue);
        }

        if (keluarga && oppReqs.length >= 2) {
          const orderedOpp = [...oppReqs.slice(1), keluarga];
          const minKelH = Math.max(minSideOf(keluarga, feasible), minAreaOf(keluarga, feasible) / otherW);
          const reachNeedFromBottom = round2(botH + stairH + 0.55);
          const topOtherMin = oppReqs
            .slice(1)
            .reduce((s, r) => s + Math.max(minSideOf(r, feasible), minAreaOf(r, feasible) / otherW), 0);
          const kelH = clamp(
            Math.max(minKelH, reachNeedFromBottom),
            minKelH,
            Math.max(minKelH, round2(box.h - topOtherMin)),
          );
          const topSpanH = round2(box.h - kelH);
          placed.push(
            ...sliceRectBand({ x: otherColX, y: box.y, w: otherW, h: topSpanH }, orderedOpp.slice(0, -1), "y", feasible),
          );
          placed.push({
            req: keluarga,
            rect: { x: otherColX, y: round2(box.y + topSpanH), w: otherW, h: round2(kelH) },
          });
        } else {
          placed.push(...sliceRectBand({ x: otherColX, y: box.y, w: otherW, h: box.h }, oppReqs, "y", feasible));
        }
        return placed;
      }
    }

    // Tangga berada di tengah (3-kolom): kolom kiri | kolom tengah (tangga + keluarga) | kolom kanan
    if (box.w >= 7.2) {
      const minMid = keluarga ? 2.45 : 2.1;
      const midW = clamp(Math.max(round2(stairL1.w), minMid), minMid, Math.max(minMid, box.w * 0.34));
      const leftW = clamp(round2(stairL1.x - box.x), 2.45, Math.max(2.45, round2(box.w - midW - 2.45)));
      const rightW = round2(box.w - leftW - midW);

      const midReqs: RoomRequirement[] = [];
      if (keluarga) midReqs.push(keluarga);
      if (tangga) midReqs.push(tangga);

      // Taruh cuci & KM di kolom samping agar ruang_keluarga selalu menyentuh tepi luar y=0 atau y=D
      // Seimbangkan beban area kiri vs kanan agar kedua sayap memenuhi minimum kamar 9 m²
      const sidePool = [...beds, ...kms, ...(cuci ? [cuci] : []), ...others].sort(
        (a, b) => minAreaOf(b, feasible) - minAreaOf(a, feasible),
      );
      const leftReqs: RoomRequirement[] = [];
      const rightReqs: RoomRequirement[] = [];
      let sumL = 0;
      let sumR = 0;
      const capL = leftW * box.h;
      const capR = rightW * box.h;
      for (const r of sidePool) {
        const ra = minAreaOf(r, feasible);
        if (sumL / Math.max(1, capL) <= sumR / Math.max(1, capR)) {
          leftReqs.push(r);
          sumL += ra;
        } else {
          rightReqs.push(r);
          sumR += ra;
        }
      }
      if (leftReqs.length === 0 && rightReqs.length > 1) leftReqs.push(rightReqs.pop()!);
      if (rightReqs.length === 0 && leftReqs.length > 1) rightReqs.push(leftReqs.pop()!);

      // Posisikan tangga di midCol sedekat mungkin dengan stairL1.y
      const stairRelY = (stairL1.y - box.y) / Math.max(1, box.h);
      if (stairRelY < 0.45 && midReqs.length >= 2) {
        // tangga dulu baru keluarga (keluarga menyentuh dinding belakang y=D)
        midReqs.sort((a, b) => (a.fungsi === "tangga" ? -1 : b.fungsi === "tangga" ? 1 : 0));
      } else {
        // keluarga dulu (menyentuh depan y=0), baru tangga
        midReqs.sort((a, b) => (a.fungsi === "ruang_keluarga" ? -1 : b.fungsi === "ruang_keluarga" ? 1 : 0));
      }

      placed.push(...sliceRectBand({ x: box.x, y: box.y, w: leftW, h: box.h }, leftReqs, "y", feasible));
      placed.push(...sliceRectBand({ x: round2(box.x + leftW), y: box.y, w: midW, h: box.h }, midReqs, "y", feasible));
      placed.push(
        ...sliceRectBand({ x: round2(box.x + leftW + midW), y: box.y, w: rightW, h: box.h }, rightReqs, "y", feasible),
      );
      return placed;
    }
  }

  // Fallback rapi 2-kolom
  const leftW = round2(box.w * 0.46);
  const rightW = round2(box.w - leftW);
  const leftReqs: RoomRequirement[] = [];
  const rightReqs: RoomRequirement[] = [];
  if (tangga) leftReqs.push(tangga);
  for (const km of kms) leftReqs.push(km);
  if (cuci) leftReqs.push(cuci);
  if (keluarga) rightReqs.push(keluarga);
  for (const b of beds) (leftReqs.length <= rightReqs.length ? leftReqs : rightReqs).push(b);
  for (const r of others) rightReqs.push(r);

  placed.push(...sliceRectBand({ x: box.x, y: box.y, w: leftW, h: box.h }, leftReqs, "y", feasible));
  placed.push(...sliceRectBand({ x: round2(box.x + leftW), y: box.y, w: rightW, h: box.h }, rightReqs, "y", feasible));
  return placed;
}

function subSegmentOnEdge(
  edge: { a: Pt; b: Pt; length: number },
  targetWidth: number,
  anchor: "center" | "corner" = "center",
): { x1: number; y1: number; x2: number; y2: number; width: number } {
  const len = Math.max(0.1, edge.length);
  const clamped = Math.min(targetWidth, Math.max(0.4, len - 0.08));
  const actualW = round2(clamped > len ? len * 0.85 : clamped);
  let t0: number;
  let t1: number;
  if (anchor === "corner" && len >= actualW + 0.35) {
    const off = 0.15;
    t0 = off / len;
    t1 = (off + actualW) / len;
  } else {
    t0 = Math.max(0, (len - actualW) / (2 * len));
    t1 = Math.min(1, (len + actualW) / (2 * len));
  }
  return {
    x1: round2(edge.a.x + (edge.b.x - edge.a.x) * t0),
    y1: round2(edge.a.y + (edge.b.y - edge.a.y) * t0),
    x2: round2(edge.a.x + (edge.b.x - edge.a.x) * t1),
    y2: round2(edge.a.y + (edge.b.y - edge.a.y) * t1),
    width: actualW,
  };
}

/**
 * Bangkitkan `openings` (pintu, pintu geser, jendela, bouvenlight) berbasis graf terhubung tanpa passthrough kamar tidur.
 */
export function buildArchitecturalOpenings(
  rooms: readonly Room[],
  levels: readonly Level[],
): Opening[] {
  const openings: Opening[] = [];
  let opCounter = 0;

  for (const lv of levels) {
    const lvRooms = rooms.filter((r) => (r.level ?? 0) === lv.index);
    const fp = lv.footprint.points;
    const fpBox = boundingBox(fp);

    // 1. Pintu masuk utama pada L0 (teras / ruang_tamu menempel sisi depan)
    let entryIds: string[] = [];
    if (lv.index === 0) {
      const teras = lvRooms.find((r) => r.fungsi === "teras");
      const tamu = lvRooms.find((r) => r.fungsi === "ruang_tamu");
      const entryRoom = teras ?? tamu ?? lvRooms[0];
      if (entryRoom) {
        entryIds = [entryRoom.id];
        const extEdges = fp.length >= 3 ? sharedEdges(entryRoom.polygon, fp) : [];
        const frontEdges = extEdges.filter(
          (e) => Math.abs(e.a.y - fpBox.y) < 0.08 && Math.abs(e.b.y - fpBox.y) < 0.08,
        );
        const bestEntryEdge =
          frontEdges.sort((a, b) => b.length - a.length)[0] ??
          extEdges.sort((a, b) => b.length - a.length)[0];
        const eb = boundingBox(entryRoom.polygon);
        const seg = bestEntryEdge
          ? subSegmentOnEdge(bestEntryEdge, 0.9, "center")
          : subSegmentOnEdge(
              { a: { x: eb.x, y: eb.y }, b: { x: eb.x + eb.w, y: eb.y }, length: eb.w },
              0.9,
              "center",
            );
        opCounter++;
        openings.push({
          id: `op-${lv.index}-${opCounter}`,
          type: "pintu",
          kind: "pintu",
          level: lv.index,
          roomIds: [entryRoom.id],
          wallSegment: { x1: seg.x1, y1: seg.y1, x2: seg.x2, y2: seg.y2 },
          width: seg.width,
          height: 2.0,
          swing: "in",
          toExterior: true,
          isEntry: true,
        });
      }
    } else {
      const stairs = lvRooms.filter((r) => r.fungsi === "tangga");
      entryIds = stairs.map((s) => s.id);
    }

    // 2. Bangun spanning tree konektivitas dari entryIds tanpa melewati kamar tidur/KM/gudang
    const roomById = new Map(lvRooms.map((r) => [r.id, r]));
    const connected = new Set<string>(entryIds);
    const linkedPairs = new Set<string>();

    const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
    const canTransit = (r: Room) =>
      r.fungsi === "teras" || isHubFunction(r.fungsi) || r.fungsi === "dapur";

    const addDoor = (a: Room, b: Room) => {
      const k = pairKey(a.id, b.id);
      if (linkedPairs.has(k)) return;
      linkedPairs.add(k);
      const edges = sharedEdges(a.polygon, b.polygon).sort((x, y) => y.length - x.length);
      const edge = edges[0];
      const targetWidth =
        a.fungsi === "kamar_mandi" || b.fungsi === "kamar_mandi"
          ? 0.7
          : (a.fungsi === "teras" && b.fungsi === "ruang_tamu") || (b.fungsi === "teras" && a.fungsi === "ruang_tamu")
            ? 0.9
            : 0.85;
      const ab = boundingBox(a.polygon);
      const seg = edge
        ? subSegmentOnEdge(edge, targetWidth, "corner")
        : subSegmentOnEdge(
            { a: { x: ab.x, y: ab.y }, b: { x: ab.x + Math.min(ab.w, 1), y: ab.y }, length: Math.min(ab.w, 1) },
            targetWidth,
            "center",
          );
      const isCompactWet =
        (a.fungsi === "kamar_mandi" || b.fungsi === "kamar_mandi" || a.fungsi === "cuci" || b.fungsi === "cuci") &&
        (edge?.length ?? 1) < 1.1;
      const doorType: OpeningType = isCompactWet ? "pintu_geser" : "pintu";
      opCounter++;
      openings.push({
        id: `op-${lv.index}-${opCounter}`,
        type: doorType,
        kind: "pintu",
        level: lv.index,
        roomIds: [a.id, b.id],
        wallSegment: { x1: seg.x1, y1: seg.y1, x2: seg.x2, y2: seg.y2 },
        width: seg.width,
        height: 2.0,
        swing: doorType === "pintu_geser" ? "none" : "in",
      });
      connected.add(a.id);
      connected.add(b.id);
    };

    // Iterasi perluas graf dari ruang transit yang sudah terhubung
    let progressed = true;
    while (progressed) {
      progressed = false;

      // Prioritaskan menghubungkan sesama ruang transit dulu (teras->tamu->makan->keluarga->tangga->koridor)
      const candidates: { from: Room; to: Room; priority: number }[] = [];
      for (const aId of connected) {
        const a = roomById.get(aId)!;
        if (!canTransit(a)) continue;

        for (const b of lvRooms) {
          if (connected.has(b.id)) continue;
          if (b.fungsi === "carport" && lv.index === 0) continue; // carport diakses dari luar/teras
          const shared = sharedEdgeLength(a.polygon, b.polygon);
          if (shared < 0.35) continue;

          // Skor prioritas pintu: hub > dapur > KM > kamar tidur
          let prio = shared;
          if (isHubFunction(b.fungsi)) prio += 100;
          else if (b.fungsi === "dapur") prio += 60;
          else if (b.fungsi === "kamar_mandi") {
            // Hindari KM langsung ke ruang tamu jika masih bisa ke ruang keluarga/makan/koridor
            prio += a.fungsi === "ruang_tamu" ? 10 : 45;
          } else if (isBedroomFunction(b.fungsi)) prio += 30;
          else prio += 20;

          if (a.fungsi === "teras" && b.fungsi === "ruang_tamu") prio += 200;
          if (a.fungsi === "tangga" && b.fungsi === "ruang_keluarga") prio += 200;

          candidates.push({ from: a, to: b, priority: prio });
        }
      }

      if (candidates.length > 0) {
        candidates.sort((x, y) => y.priority - x.priority);
        const best = candidates[0];
        addDoor(best.from, best.to);
        progressed = true;
      }
    }

    // Jika masih ada ruang belum terhubung (misal KM kedua di dalam kamar_utama, atau ruang sudut di denah sangat padat)
    for (const r of lvRooms) {
      if (connected.has(r.id)) continue;
      if (r.fungsi === "carport") continue;

      // Cari tetangga terdekat yang sudah terhubung (utamakan non-bedroom jika ada, kecuali KM dalam kamar_utama)
      const neighbors = lvRooms
        .filter((o) => o.id !== r.id && connected.has(o.id) && sharedEdgeLength(r.polygon, o.polygon) >= 0.25)
        .sort((a, b) => {
          const aPen = isBedroomFunction(a.fungsi) ? -50 : 0;
          const bPen = isBedroomFunction(b.fungsi) ? -50 : 0;
          return (
            bPen + sharedEdgeLength(r.polygon, b.polygon) - (aPen + sharedEdgeLength(r.polygon, a.polygon))
          );
        });
      if (neighbors.length > 0) {
        addDoor(neighbors[0], r);
      }
    }

    // Tambah pintu tambahan antar ruang semi-privat bersebelahan (mis. makan <-> dapur, keluarga <-> makan)
    for (let i = 0; i < lvRooms.length; i++) {
      for (let j = i + 1; j < lvRooms.length; j++) {
        const a = lvRooms[i];
        const b = lvRooms[j];
        const isNaturalPair =
          (a.fungsi === "ruang_makan" && b.fungsi === "dapur") ||
          (b.fungsi === "ruang_makan" && a.fungsi === "dapur") ||
          (a.fungsi === "ruang_keluarga" && b.fungsi === "ruang_makan") ||
          (b.fungsi === "ruang_keluarga" && a.fungsi === "ruang_makan") ||
          (a.fungsi === "dapur" && b.fungsi === "cuci") ||
          (b.fungsi === "dapur" && a.fungsi === "cuci");
        if (isNaturalPair && sharedEdgeLength(a.polygon, b.polygon) >= 0.7) {
          addDoor(a, b);
        }
      }
    }

    // 3. Jendela eksterior pada ruang huni & bouvenlight untuk KM yang menyentuh tepi footprint
    for (const r of lvRooms) {
      if (r.fungsi === "carport" || r.fungsi === "teras" || r.fungsi === "tangga" || r.fungsi === "koridor") continue;
      const extEdges = fp.length >= 3 ? sharedEdges(r.polygon, fp).sort((a, b) => b.length - a.length) : [];
      const extLen = extEdges.reduce((s, e) => s + e.length, 0);
      const bestEdge = extEdges[0];
      if (!bestEdge) continue;

      if (r.fungsi === "kamar_mandi") {
        if (bestEdge.length >= 0.55) {
          const targetW = Math.min(0.6, Math.max(0.45, round2(bestEdge.length * 0.45)));
          const seg = subSegmentOnEdge(bestEdge, targetW, "center");
          opCounter++;
          openings.push({
            id: `op-bvn-${lv.index}-${opCounter}`,
            type: "bouvenlight",
            kind: "jendela",
            level: lv.index,
            roomIds: [r.id],
            wallSegment: { x1: seg.x1, y1: seg.y1, x2: seg.x2, y2: seg.y2 },
            width: seg.width,
            height: 0.5,
            swing: "none",
            toExterior: true,
          });
        }
        continue;
      }

      if (extLen >= EVALUATE_THRESHOLDS.minExteriorWallLengthM && bestEdge.length >= 0.6) {
        const targetW = Math.min(1.5, Math.max(0.8, round2(bestEdge.length * 0.45)));
        const seg = subSegmentOnEdge(bestEdge, targetW, "center");
        opCounter++;
        openings.push({
          id: `op-win-${lv.index}-${opCounter}`,
          type: "jendela",
          kind: "jendela",
          level: lv.index,
          roomIds: [r.id],
          wallSegment: { x1: seg.x1, y1: seg.y1, x2: seg.x2, y2: seg.y2 },
          width: seg.width,
          height: 1.2,
          swing: "none",
          toExterior: true,
          a: { x: seg.x1, y: seg.y1 },
          b: { x: seg.x2, y: seg.y2 },
        });
      }
    }
  }

  return openings;
}

/**
 * Dekomposisi footprint poligon ke kotak penyusun (`parts`) untuk `fixedLevels` (termasuk poligon cekung L/split/courtyard).
 */
function partsForFootprint(fp: Polygon): { parts: Rect[]; effectiveTypology?: LayoutTypology } {
  if (fp.length <= 4) return { parts: [boundingBox(fp)] };
  const pieces = orthogonalPieces(fp).map(boundingBox);
  if (pieces.length === 2) {
    return { parts: pieces, effectiveTypology: "L" };
  }
  if (pieces.length === 3) {
    // U-shape memiliki dua sayap belakang dengan y awal sama
    if (Math.abs(pieces[1].y - pieces[2].y) < 0.05) {
      return { parts: pieces, effectiveTypology: "courtyard" };
    }
    return { parts: pieces, effectiveTypology: "split" };
  }
  return { parts: pieces.length > 0 ? [boundingBox(fp)] : [] };
}

/**
 * Bangun 1 kandidat denah lengkap (L1 + L2..Ln jika bertingkat), lalu ukur skor arsitektur dua lapis.
 */
function buildCandidateRooms(
  brief: LayoutBrief,
  typology: LayoutTypology,
  seed: number,
  feasibility: FeasibilityReport,
  aspect: number,
  mirror: boolean,
  variantIdx: number,
  fixedLevels?: readonly Level[],
): { rooms: Room[]; levels: Level[]; footprintL1: Polygon } {
  const rand = mulberry32(seed);
  const floors = Math.max(1, brief.floors);
  const levelArea = brief.area / floors;

  const fpGeom1 = buildFootprintGeometry(typology, levelArea, aspect, rand, mirror);
  const footprintL1 = fixedLevels?.[0]?.footprint.points ?? fpGeom1.polygon;
  const fixedParts1 = fixedLevels?.[0] ? partsForFootprint(footprintL1) : null;
  const partsL1 = fixedParts1 ? fixedParts1.parts : fpGeom1.parts;
  const l1Typology = fixedParts1?.effectiveTypology ?? typology;

  const reqsL1 = buildRequirements(brief);
  const l1Layout =
    partsL1.length === 1
      ? layoutGroundRectangle(partsL1[0], reqsL1, feasibility.feasible, mirror, variantIdx, floors)
      : layoutGroundMultiPart(partsL1, reqsL1, l1Typology, feasibility.feasible, mirror, floors);

  // Pastikan rooms[0] adalah teras/tamu (bukan carport) demi kompatibilitas editor tests
  const orderedL1 = [...l1Layout.placed].sort((a, b) => {
    const prio = (fn: RoomFunction) => (fn === "teras" ? 0 : fn === "ruang_tamu" ? 1 : fn === "carport" ? 3 : 2);
    return prio(a.req.fungsi) - prio(b.req.fungsi);
  });

  const rooms: Room[] = [];
  let roomCounter = 0;
  for (const p of orderedL1) {
    roomCounter++;
    rooms.push({
      id: `r-${seed}-${roomCounter}`,
      name: p.req.label,
      fungsi: p.req.fungsi,
      level: 0,
      polygon: rectToPolygon(p.rect),
      wet: p.req.wet,
      zone: p.req.zone,
    });
  }

  const levelFootprints: Polygon[] = [footprintL1];
  let prevStairRect = l1Layout.stairRect;
  if (floors > 1) {
    const reqsUpperBase = buildUpperRequirements(brief);
    for (let lv = 1; lv < floors; lv++) {
      const footprintLv = fixedLevels?.[lv]?.footprint.points ?? footprintL1;
      levelFootprints.push(footprintLv);
      const partsLv = fixedLevels?.[lv] ? partsForFootprint(footprintLv).parts : partsL1;
      const reqsLv =
        lv === 1
          ? reqsUpperBase
          : reqsUpperBase.map((r) => ({ ...r, label: `${r.label.replace(" (atas)", "")} L${lv + 1}` }));
      const placedLv = layoutUpperFloor(footprintLv, partsLv, reqsLv, prevStairRect, feasibility.feasible);
      for (const p of placedLv) {
        roomCounter++;
        rooms.push({
          id: `r-${seed}-${roomCounter}`,
          name: p.req.label,
          fungsi: p.req.fungsi,
          level: lv,
          polygon: rectToPolygon(p.rect),
          wet: p.req.wet,
          zone: p.req.zone,
        });
      }
      prevStairRect = placedLv.find((p) => p.req.fungsi === "tangga")?.rect ?? prevStairRect;
    }
  }

  const levels: Level[] = Array.from({ length: floors }, (_, index) => {
    const fp = levelFootprints[index] ?? footprintL1;
    const bx = boundingBox(fp);
    return {
      index,
      height: 3.2,
      footprint: {
        shape: typology === "linear" ? "persegi" : (typology as Level["footprint"]["shape"]),
        width: round2(bx.w),
        depth: round2(bx.h),
        points: fp,
      },
    };
  });

  return { rooms, levels, footprintL1 };
}

function buildAndScoreCandidate(
  brief: LayoutBrief,
  typology: LayoutTypology,
  seed: number,
  feasibility: FeasibilityReport,
  aspect: number,
  mirror: boolean,
  variantIdx: number,
  fixedLevels?: readonly Level[],
): CandidatePlan {
  const floors = Math.max(1, brief.floors);
  const roadBearing = normalizeRoadBearing(brief.roadDirection);
  const { rooms, levels, footprintL1 } = buildCandidateRooms(
    brief,
    typology,
    seed,
    feasibility,
    aspect,
    mirror,
    variantIdx,
    fixedLevels,
  );

  const openings = buildArchitecturalOpenings(rooms, levels);
  const totalRoomArea = round2(rooms.reduce((s, r) => s + polygonArea(r.polygon), 0));

  const tempAlt: LayoutAlternative = {
    id: `alt-${seed}`,
    typology,
    label: TYPOLOGY_LABEL[typology],
    rooms,
    levels,
    score: { total: 0, areaFit: 0, circulation: 0, plumbing: 0, daylight: 0, notes: [] },
    seed,
    area: totalRoomArea,
    roadBearing,
    openings,
  };

  // Lapis 1: Evaluator independen (Hard + Soft)
  const evalResult = evaluateLayout(tempAlt, brief);

  // Lapis 2: Modul pengetahuan arsitektur (zoning, adjacency, daylight/barat, sirkulasi)
  const zoningScore = evaluateZoningScore(rooms, footprintL1);
  const adjacencyScore = evaluateAdjacencyScore(rooms, footprintL1);
  const daylightEval = evaluateDaylightAndOrientation(rooms, footprintL1, roadBearing);

  // Bonus penumpukan ruang basah L2 di atas L1
  let wetStackBonus = 100;
  if (floors > 1) {
    const l0Wet = rooms.filter((r) => r.level === 0 && r.wet);
    const l1Wet = rooms.filter((r) => r.level === 1 && r.wet);
    if (l0Wet.length > 0 && l1Wet.length > 0) {
      const stacked = l1Wet.filter((w1) => {
        const c1 = centroid(w1.polygon);
        return l0Wet.some((w0) => Math.hypot(c1.x - centroid(w0.polygon).x, c1.y - centroid(w0.polygon).y) <= 2.4);
      }).length;
      wetStackBonus = Math.round((stacked / l1Wet.length) * 100);
    }
  }

  const hardPenalty = evalResult.hard.length * 1000;
  const permenkesBonus = evalResult.metrics.permenkesKmCompliant ? 4 : 0;
  const softComposite =
    evalResult.soft.total * 0.42 +
    zoningScore * 0.2 +
    adjacencyScore * 0.22 +
    daylightEval.score * 0.12 +
    wetStackBonus * 0.04 +
    permenkesBonus;

  const totalScore = Math.max(0, Math.round(softComposite - hardPenalty));

  // Skor UI ringkas
  const l0Rooms = rooms.filter((r) => (r.level ?? 0) === 0);
  const graphL0 = buildDoorConnectivityGraph(l0Rooms, openings);
  const avgCircM = estimateAverageCirculationPathM(
    l0Rooms.find((r) => r.fungsi === "teras") ?? l0Rooms[0],
    l0Rooms,
    graphL0,
  );

  const areaFit = Math.round(
    clamp(100 - Math.abs(totalRoomArea - brief.area) * 2 - evalResult.hard.length * 15, 0, 100),
  );
  const circulation = Math.round(
    clamp(evalResult.soft.circulationLength * 0.7 + Math.max(0, 100 - avgCircM * 8) * 0.3, 0, 100),
  );
  const plumbing = Math.round(clamp(evalResult.soft.wetGrouping * 0.65 + wetStackBonus * 0.35, 0, 100));
  const daylight = Math.round(
    clamp(evalResult.metrics.exteriorCompliantRatio * 100 * 0.4 + daylightEval.score * 0.6, 0, 100),
  );

  const uiNotes: string[] = [
    `Tipologi ${TYPOLOGY_LABEL[typology]} · skor arsitektur ${Math.max(1, Math.round(softComposite))}/100.`,
    `Zonasi publik–privat ${zoningScore}%, akses tanpa lewat kamar tidur ${evalResult.hard.some((h) => h.code === "bedroom_passthrough") ? "perlu penyesuaian" : "terpenuhi"}.`,
    daylightEval.westFacingBedroomCount === 0
      ? `Orientasi tropis terjaga (0 kamar tidur menghadap barat pada arah jalan ${roadBearing}°).`
      : `${daylightEval.westFacingBedroomCount} kamar tidur menghadap sisi barat (arah jalan ${roadBearing}°), disarankan kanopi/tritisan.`,
  ];

  return {
    typology,
    seed,
    rooms,
    levels,
    openings,
    evalResult,
    zoningScore,
    adjacencyScore,
    daylightScore: daylightEval.score,
    wetStackBonus,
    westBedrooms: daylightEval.westFacingBedroomCount,
    crossVent: daylightEval.crossVentilationEligible,
    totalScore,
    score: {
      total: Math.max(1, totalScore),
      areaFit,
      circulation,
      plumbing,
      daylight,
      notes: uiNotes,
    },
  };
}

/**
 * Bangkitkan 3–5 kalimat penjelasan arsitektural deterministik untuk tiap alternatif.
 */
function buildArchitectNotes(
  cand: CandidatePlan,
  brief: LayoutBrief,
  feasibility: FeasibilityReport,
): string[] {
  const site = buildSiteEnvelope(brief);
  const notes: string[] = [];

  // Kalimat 1: Tipologi dan tata zona
  notes.push(
    `Alternatif ${TYPOLOGY_LABEL[cand.typology]} menata zona publik (teras${brief.area / Math.max(1, brief.floors) >= 40 ? ", carport" : ""}, ruang tamu) di bagian depan (y = 0) dan mendorong ruang privat ke belakang${brief.floors > 1 ? "/lantai atas" : ""} dengan skor zonasi ${cand.zoningScore}/100.`,
  );

  // Kalimat 2: Sirkulasi & privasi
  const passthrough = cand.evalResult.hard.some((v) => v.code === "bedroom_passthrough");
  notes.push(
    !passthrough
      ? `Seluruh kamar tidur dan kamar mandi umum dapat diakses melalui jalur hub tanpa melewati kamar tidur lain (rasio sirkulasi ${Math.round(cand.evalResult.circulationRatio * 100)}%).`
      : `Pada tapak sangat padat ini, sebagian sirkulasi disesuaikan mendekati hub tengah; pertimbangkan penambahan luas lantai agar jalur non-privat lebih lega.`,
  );

  // Kalimat 3: Pencahayaan, orientasi tropis & higienitas basah
  const orientasiDesc =
    cand.westBedrooms === 0
      ? `kamar tidur terhindar dari paparan langsung matahari sore arah barat (jalan ${site.roadBearingDeg}°)`
      : `terdapat ${cand.westBedrooms} kamar tidur menghadap barat (jalan ${site.roadBearingDeg}°) yang perlu peneduh tritisan`;
  notes.push(
    `Pencahayaan alami terjamin di ${Math.round(cand.evalResult.metrics.exteriorCompliantRatio * 100)}% ruang huni dan ${orientasiDesc}${cand.crossVent ? ", didukung potensi ventilasi silang" : ""}.`,
  );

  // Kalimat 4: Kepatuhan standar / kelayakan brief
  if (!feasibility.feasible) {
    const defMax = Math.max(...feasibility.perLevel.map((l) => l.deficit));
    notes.push(
      `Catatan kelayakan: luas brief ${brief.area} m² (${brief.floors} lantai) defisit hingga ${defMax.toFixed(1)} m² terhadap minimum standar kamar tidur 9,0 m² (Permenkes 2/2023) & kebutuhan ruang; disarankan menambah luas bangunan atau mengurangi jumlah kamar.`,
    );
  } else {
    notes.push(
      cand.evalResult.metrics.permenkesKmCompliant
        ? `Ukuran ruang memenuhi Permenkes 2/2023 (kamar ≥ 9,0 m², KM ≥ 2,0 m²${brief.floors > 1 ? ", serta tangga L1–L2 sejajar vertikal" : ""}).`
        : `Ukuran kamar tidur memenuhi ≥ 9,0 m² (Permenkes 2/2023) dan KM memenuhi modul minimum RIT-1 ≥ 1,8 m² (Kepmen 403/2002); perlebar KM menjadi ≥ 2,0 m² bila ruang memungkinkan.`,
    );
  }

  return notes;
}

export interface SearchLayoutOptions {
  /** Sertakan penempatan furnitur skala (default true; `false` untuk jalur cepat `buildAutoRooms`). */
  includeFurniture?: boolean;
  /** Hanya kembalikan `rooms` dan `levels` tanpa evaluasi/bukaan/catatan saat mode 1 kandidat `fixedLevels`. */
  roomsOnly?: boolean;
}

/**
 * Mesin Pencari Denah Arsitektur:
 * - Menilai kelayakan fisik (`assessFeasibility`)
 * - Mengeksplorasi beberapa tipologi (`linear`, `L`, `split`, `courtyard`)
 * - Melakukan local search deterministik (variasi aspek rasio, pencerminan kiri/kanan terhadap arah matahari barat, penukaran slot kamar/KM)
 * - Memilih `count` alternatif terbaik dengan tipologi berbeda.
 */
export function searchArchitecturalLayouts(
  brief: LayoutBrief,
  count = 3,
  fixedLevels?: readonly Level[],
  options?: SearchLayoutOptions,
): LayoutAlternative[] {
  const feasibility = assessFeasibility(brief);
  const roadBearing = normalizeRoadBearing(brief.roadDirection);
  const hasFixedLevels = Boolean(fixedLevels && fixedLevels.length > 0);
  const fastFixedMode = hasFixedLevels && count <= 1;
  if (fastFixedMode && options?.roomsOnly) {
    const typology = brief.typologyHint ?? "linear";
    const candSeed = brief.seed + 97;
    const { rooms, levels } = buildCandidateRooms(brief, typology, candSeed, feasibility, 1.0, false, 0, fixedLevels);
    return [
      {
        id: `alt-${candSeed}`,
        typology,
        label: TYPOLOGY_LABEL[typology],
        rooms,
        levels,
        score: { total: 100, areaFit: 100, circulation: 100, plumbing: 100, daylight: 100, notes: [] },
        seed: candSeed,
        area: round2(rooms.reduce((s, r) => s + polygonArea(r.polygon), 0)),
        roadBearing,
      },
    ];
  }
  const site = buildSiteEnvelope(brief);
  const includeFurniture = options?.includeFurniture ?? true;

  // Susun prioritas tipologi yang akan dicari
  const typologies: LayoutTypology[] = [];
  if (brief.typologyHint) typologies.push(brief.typologyHint);
  for (const t of TYPOLOGY_ORDER) {
    if (!typologies.includes(t)) typologies.push(t);
  }
  const targetCount = Math.max(1, count);
  const searchTypologies = fastFixedMode
    ? [brief.typologyHint ?? "linear"]
    : brief.typologyHint && targetCount === 1
      ? [brief.typologyHint]
      : typologies;

  const bestByTypology: CandidatePlan[] = [];
  const levelArea = brief.area / Math.max(1, brief.floors);

  // Rasio dasar dari dimensi lahan bila tersedia
  const landRatioHint =
    brief.landWidth && brief.landDepth && brief.landDepth > 0
      ? clamp(site.buildableWidthM / Math.sqrt(levelArea), 0.78, 1.45)
      : 1.05;

  for (let ti = 0; ti < searchTypologies.length; ti++) {
    const typology = searchTypologies[ti];
    const baseSeed = brief.seed + ti * 7919;
    let bestForTypology: CandidatePlan | null = null;

    // Saat `fixedLevels` diberikan, `aspectCandidates` tidak mengubah bentuk footprint sehingga cukup 1 aspek.
    const aspectCandidates = hasFixedLevels
      ? [1.0]
      : levelArea >= 65
        ? brief.bedrooms >= 4
          ? [0.69, 0.72, 0.78]
          : [0.92, 0.96, clamp(landRatioHint, 0.86, 1.25)]
        : [0.92, 1.04, 1.16];
    const mirrorCandidates = fastFixedMode ? [false] : [false, true];

    let iter = 0;
    outer: for (const aspect of aspectCandidates) {
      for (const mirror of mirrorCandidates) {
        const variantIdx = iter % 2;
        iter++;
        const candSeed = baseSeed + iter * 97;
        const cand = buildAndScoreCandidate(
          brief,
          typology,
          candSeed,
          feasibility,
          aspect,
          mirror,
          variantIdx,
          fixedLevels,
        );
        if (
          !bestForTypology ||
          cand.evalResult.hard.length < bestForTypology.evalResult.hard.length ||
          (cand.evalResult.hard.length === bestForTypology.evalResult.hard.length &&
            cand.totalScore > bestForTypology.totalScore)
        ) {
          bestForTypology = cand;
        }
        // Berhenti cepat bila sudah bebas pelanggaran keras, bebas kamar hadap barat, & KM >= 2.0 m²
        if (
          fastFixedMode ||
          (bestForTypology.evalResult.passedHard &&
            bestForTypology.westBedrooms === 0 &&
            bestForTypology.evalResult.metrics.permenkesKmCompliant &&
            iter >= 2)
        ) {
          break outer;
        }
      }
    }

    if (bestForTypology) {
      bestByTypology.push(bestForTypology);
    }
  }

  // Pilih hingga `count` alternatif terbaik yang berbeda tipologi
  // Jika typologyHint diminta eksplisit, taruh di posisi utama; pada brief tak layak utamakan `linear` di alt[0] agar reflow persegi mulus
  const sorted = [...bestByTypology].sort((a, b) => {
    if (brief.typologyHint) {
      if (a.typology === brief.typologyHint && b.typology !== brief.typologyHint) return -1;
      if (b.typology === brief.typologyHint && a.typology !== brief.typologyHint) return 1;
    }
    if (a.evalResult.hard.length !== b.evalResult.hard.length) {
      if (!feasibility.feasible) {
        if (a.typology === "linear" && b.typology !== "linear") return -1;
        if (b.typology === "linear" && a.typology !== "linear") return 1;
      }
      return a.evalResult.hard.length - b.evalResult.hard.length;
    }
    return b.totalScore - a.totalScore;
  });

  // Pastikan di `70 m²` atau saat `count >= 2` selalu ada minimal 1 tipologi non-persegi (> 4 titik)
  let picked = sorted.slice(0, targetCount);
  if (
    !fixedLevels &&
    targetCount >= 2 &&
    !picked.some((p) => (p.levels[0]?.footprint.points.length ?? 4) > 4)
  ) {
    const nonBox = sorted.find((p) => (p.levels[0]?.footprint.points.length ?? 4) > 4);
    if (nonBox) {
      picked = [...picked.slice(0, targetCount - 1), nonBox];
    }
  }

  return picked.map((cand) => {
    const furniture: FurnitureItem[] | undefined = includeFurniture
      ? generateFurnitureForLayout(cand.rooms, cand.openings)
      : undefined;
    return {
      id: `alt-${cand.seed}`,
      typology: cand.typology,
      label: TYPOLOGY_LABEL[cand.typology],
      rooms: cand.rooms,
      levels: cand.levels,
      score: cand.score,
      seed: cand.seed,
      area: round2(cand.rooms.reduce((s, r) => s + polygonArea(r.polygon), 0)),
      architectNotes: buildArchitectNotes(cand, brief, feasibility),
      feasible: feasibility.feasible,
      feasibilityReasons: feasibility.reasons,
      roadBearing,
      openings: cand.openings,
      ...(furniture ? { furniture } : {}),
    };
  });
}
