import type { Room, RoomFunction } from "../data/types";
import { boundingBox, polygonEdges, polygonArea, sharedEdgeLength, type Polygon } from "../geometry/polygon";
import { ARCHITECTURAL_STANDARDS, EVALUATE_THRESHOLDS } from "./standards";

export const HABITABLE_EXTERIOR_FUNCTIONS = new Set<RoomFunction>(EVALUATE_THRESHOLDS.habitableExteriorFunctions);

export interface DaylightEvaluation {
  score: number;
  exteriorCompliantCount: number;
  exteriorRequiredCount: number;
  crossVentilationEligible: boolean;
  westFacingBedroomCount: number;
}

/**
 * Tentukan arah mata angin (0=Utara, 90=Timur, 180=Selatan, 270=Barat)
 * dari sisi denah pada koordinat kanonik (y = 0 adalah sisi depan menghadap jalan = `roadBearing`).
 */
export function sideCardinalBearing(
  side: "front" | "right" | "back" | "left",
  roadBearingDeg: number,
): number {
  const base = ((roadBearingDeg % 360) + 360) % 360;
  const offset = side === "front" ? 0 : side === "right" ? 90 : side === "back" ? 180 : 270;
  return (base + offset) % 360;
}

/**
 * Hitung eksposur dinding luar sebuah ruang terhadap batas footprint per sisi (front/right/back/left).
 */
export function measureRoomExteriorExposure(
  room: Room,
  footprint: Polygon,
): { totalM: number; sides: Record<"front" | "right" | "back" | "left", number> } {
  const fpBox = boundingBox(footprint);
  const tol = 0.08;
  const totalM = sharedEdgeLength(room.polygon, footprint);
  const sides = { front: 0, right: 0, back: 0, left: 0 };

  for (const edge of polygonEdges(room.polygon)) {
    const { a: p, b: q } = edge;
    const len = edge.length;
    if (len < 1e-4) continue;
    const horizontal = Math.abs(p.y - q.y) < 1e-4;
    const vertical = Math.abs(p.x - q.x) < 1e-4;
    if (horizontal && Math.abs(p.y - fpBox.y) <= tol) sides.front += len;
    if (horizontal && Math.abs(p.y - (fpBox.y + fpBox.h)) <= tol) sides.back += len;
    if (vertical && Math.abs(p.x - fpBox.x) <= tol) sides.left += len;
    if (vertical && Math.abs(p.x - (fpBox.x + fpBox.w)) <= tol) sides.right += len;
  }

  return { totalM, sides };
}

/**
 * Evaluasi pencahayaan alami, penghawaan silang, dan orientasi matahari tropis barat (`roadBearing`).
 * Rujukan angka:
 * - Jendela >= 10% luas lantai (Kepmen 403/2002 Bab IV.2.a)
 * - Ventilasi silang 10–20% (Permenkes 2/2023 Lamp. II.B.1.b.1)
 * - Toilet bouvenlight / ventilasi 30% (Permenkes 2/2023 Lamp. II.E.2.i.2.f)
 */
export function evaluateDaylightAndOrientation(
  rooms: readonly Room[],
  footprint: Polygon,
  roadBearingDeg = 0,
): DaylightEvaluation {
  const minExtLen = EVALUATE_THRESHOLDS.minExteriorWallLengthM;
  const windowRatio = ARCHITECTURAL_STANDARDS.daylightAndVentilation.windowMinFloorRatio.min;

  let exteriorRequiredCount = 0;
  let exteriorCompliantCount = 0;
  let crossVentRooms = 0;
  let westFacingBedroomCount = 0;

  for (const r of rooms) {
    const exp = measureRoomExteriorExposure(r, footprint);
    if (HABITABLE_EXTERIOR_FUNCTIONS.has(r.fungsi)) {
      exteriorRequiredCount += 1;
      if (exp.totalM >= minExtLen) exteriorCompliantCount += 1;
    }

    // Ventilasi silang: ruang huni memiliki bukaan di >= 2 sisi eksterior berbeda, atau terbuka melalui ruang tengah.
    const activeSides = (Object.values(exp.sides) as number[]).filter((v) => v >= 0.6).length;
    if (activeSides >= 2) crossVentRooms += 1;

    // Penalti kamar tidur dengan sisi bukaan luar utama menghadap barat (225°..315°)
    if (r.fungsi === "kamar_utama" || r.fungsi === "kamar_tidur") {
      let bestSide: "front" | "right" | "back" | "left" = "front";
      let bestLen = 0;
      for (const s of ["front", "right", "back", "left"] as const) {
        if (exp.sides[s] > bestLen) {
          bestLen = exp.sides[s];
          bestSide = s;
        }
      }
      if (bestLen >= minExtLen) {
        const bearing = sideCardinalBearing(bestSide, roadBearingDeg);
        if (bearing >= 225 && bearing <= 315) {
          westFacingBedroomCount += 1;
        }
      }
    }
  }

  // Perhitungan ketersediaan panjang dinding untuk jendela >= 10% luas ruang
  let windowCapScore = 1;
  if (exteriorRequiredCount > 0) {
    let ok = 0;
    for (const r of rooms) {
      if (!HABITABLE_EXTERIOR_FUNCTIONS.has(r.fungsi)) continue;
      const area = polygonArea(r.polygon);
      const minWindowWidthApprox = (area * windowRatio) / 1.2; // asumsi tinggi jendela 1,2 m (aturan praktis)
      const exp = measureRoomExteriorExposure(r, footprint);
      if (exp.totalM >= Math.max(minExtLen, minWindowWidthApprox)) ok += 1;
    }
    windowCapScore = ok / exteriorRequiredCount;
  }

  const extRatio = exteriorRequiredCount > 0 ? exteriorCompliantCount / exteriorRequiredCount : 1;
  const crossBonus = crossVentRooms > 0 ? Math.min(12, crossVentRooms * 4) : 0;
  const westPenalty = westFacingBedroomCount * 7;

  const raw = extRatio * 68 + windowCapScore * 20 + crossBonus - westPenalty;
  return {
    score: Math.max(0, Math.min(100, Math.round(raw))),
    exteriorCompliantCount,
    exteriorRequiredCount,
    crossVentilationEligible: crossVentRooms > 0,
    westFacingBedroomCount,
  };
}
