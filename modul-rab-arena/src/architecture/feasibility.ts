import type { LayoutBrief, RoomRequirement } from "../data/types";
import { buildRequirements, buildUpperRequirements } from "../geometry/solver";
import { ARCHITECTURAL_STANDARDS, computeStairFootprintMinM2, EVALUATE_THRESHOLDS } from "./standards";

export interface LevelFeasibility {
  level: number;
  need: number;
  available: number;
  deficit: number;
  roomMinSum: number;
  stairNeed: number;
  circulationAllowance: number;
}

export interface FeasibilityReport {
  feasible: boolean;
  perLevel: LevelFeasibility[];
  reasons: string[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function assessSingleLevel(
  level: number,
  reqs: readonly RoomRequirement[],
  availableArea: number,
  hasStair: boolean,
): LevelFeasibility {
  // Jumlah luas minimum standar untuk ruang non-tangga
  let roomMinSum = 0;
  let enclosedMinSum = 0;
  for (const r of reqs) {
    if (r.fungsi === "tangga") continue;
    const stdMin = EVALUATE_THRESHOLDS.roomMin[r.fungsi]?.minArea ?? r.minArea;
    roomMinSum += stdMin;
    if (r.fungsi !== "carport" && r.fungsi !== "teras") {
      enclosedMinSum += stdMin;
    }
  }

  // Tapak tangga diturunkan dari parameter optrede/antrede/bordes & lebar tangga privat di standards.ts
  const stairNeed = hasStair ? computeStairFootprintMinM2() : 0;

  // Tunjangan sirkulasi (persentase berlabel aturan praktis di standards.ts) pada ruang tertutup
  const circRatio = ARCHITECTURAL_STANDARDS.corridors.defaultCirculationAllowanceRatio.value;
  const circulationAllowance = round2(enclosedMinSum * circRatio);

  const need = round2(roomMinSum + stairNeed + circulationAllowance);
  const available = round2(availableArea);
  const deficit = round2(Math.max(0, need - available));

  return {
    level,
    need,
    available,
    deficit,
    roomMinSum: round2(roomMinSum),
    stairNeed: round2(stairNeed),
    circulationAllowance,
  };
}

/**
 * Menilai kelayakan fisik sebuah brief arsitektur murni berdasarkan
 * `standards.ts` (`EVALUATE_THRESHOLDS.roomMin`, `computeStairFootprintMinM2`, tunjangan sirkulasi)
 * dan kebutuhan ruang per lantai (`buildRequirements` / `buildUpperRequirements`).
 */
export function assessFeasibility(brief: LayoutBrief): FeasibilityReport {
  const floors = Math.max(1, brief.floors);
  const availablePerLevel = brief.area / floors;
  const hasStair = floors > 1;

  const perLevel: LevelFeasibility[] = [];
  const reasons: string[] = [];

  const l1Reqs = buildRequirements(brief);
  perLevel.push(assessSingleLevel(0, l1Reqs, availablePerLevel, hasStair));

  if (floors >= 2) {
    const l2Reqs = buildUpperRequirements(brief);
    for (let lv = 1; lv < floors; lv++) {
      perLevel.push(assessSingleLevel(lv, l2Reqs, availablePerLevel, hasStair));
    }
  }

  for (const lv of perLevel) {
    if (lv.deficit > 0) {
      reasons.push(
        `Lantai ${lv.level + 1}: kebutuhan minimum ${lv.need.toFixed(1)} m² (ruang ${lv.roomMinSum.toFixed(1)} m²` +
          (lv.stairNeed > 0 ? ` + tangga ${lv.stairNeed.toFixed(1)} m²` : "") +
          ` + sirkulasi ${lv.circulationAllowance.toFixed(1)} m²) melebihi luas tersedia ${lv.available.toFixed(1)} m² (defisit ${lv.deficit.toFixed(1)} m²).`,
      );
    }
  }

  // Tambahan penjelasan spesifik bila kamar tidur atau carport menjadi pemicu padat
  if (reasons.length > 0) {
    if (brief.bedrooms >= 3 && availablePerLevel < 45) {
      reasons.push(
        `Ketentuan kamar tidur minimum 9,0 m² (Permenkes 2/2023 & Kepmen 403/2002) untuk ${brief.bedrooms} kamar membutuhkan total ${brief.bedrooms * 9} m² hanya untuk kamar tidur.`,
      );
    }
    if (availablePerLevel >= 40 && availablePerLevel < 58) {
      reasons.push(
        `Penambahan carport (min. 12,5 m², panjang parkir 5,0 m sesuai Permen PUPR 14/2017) memakan porsi besar luas lantai dasar (${availablePerLevel.toFixed(1)} m²).`,
      );
    }
  }

  return {
    feasible: perLevel.every((l) => l.deficit <= 0),
    perLevel,
    reasons,
  };
}
