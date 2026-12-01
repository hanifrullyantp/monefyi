import type { LayoutBrief } from "../data/types";
import { ARCHITECTURAL_STANDARDS, PRACTICAL_RULE_SOURCE } from "./standards";

export interface SiteRegulationConfig {
  /** Garis Sempadan Bangunan depan (meter) — default aturan praktis, nilai resmi per RDTR/RTBL/KRK Pemda (PP 16/2021). */
  gsbFrontM: number;
  /** Jarak bebas samping kiri/kanan (meter) — 0 untuk rumah deret/rapat (Permen PU 29/2006 hlm. PDF 37). */
  sideSetbackM: number;
  /** Jarak bebas belakang (meter) — minimal 0,5 × GSB depan untuk rumah rapat (Permen PU 29/2006 hlm. PDF 37). */
  rearSetbackM: number;
  /** Koefisien Dasar Bangunan maksimal (0..1) — default aturan praktis, resmi per RDTR/RTBL/KRK. */
  kdbMaxRatio: number;
  /** Koefisien Dasar Hijau minimal (0..1). */
  kdhMinRatio: number;
  /** Sumber ketentuan tata bangunan. */
  source: string;
}

export interface SiteEnvelope {
  landWidthM: number;
  landDepthM: number;
  landAreaM2: number;
  roadBearingDeg: 0 | 90 | 180 | 270;
  buildableWidthM: number;
  buildableDepthM: number;
  maxKdbAreaM2: number;
  regulation: SiteRegulationConfig;
}

export function normalizeRoadBearing(roadDirection: number | undefined): 0 | 90 | 180 | 270 {
  const n = ((((roadDirection ?? 0) % 360) + 360) % 360);
  if (n >= 45 && n < 135) return 90;
  if (n >= 135 && n < 225) return 180;
  if (n >= 225 && n < 315) return 270;
  return 0;
}

export function defaultSiteRegulation(rowHouse = true): SiteRegulationConfig {
  const gsb = ARCHITECTURAL_STANDARDS.siteAndIntensity.defaultGsbFrontM.value;
  const rear = rowHouse
    ? gsb * ARCHITECTURAL_STANDARDS.siteAndIntensity.rowHouseRearSetbackToGsbRatio.value
    : ARCHITECTURAL_STANDARDS.siteAndIntensity.detachedSideRearSetbackMinM.min;

  return {
    gsbFrontM: gsb,
    sideSetbackM: rowHouse ? 0 : ARCHITECTURAL_STANDARDS.siteAndIntensity.detachedSideRearSetbackMinM.min,
    rearSetbackM: rear,
    kdbMaxRatio: ARCHITECTURAL_STANDARDS.siteAndIntensity.defaultKdbMaxRatio.value,
    kdhMinRatio: ARCHITECTURAL_STANDARDS.siteAndIntensity.defaultKdhMinRatio.value,
    source: `${PRACTICAL_RULE_SOURCE}; sempadan rumah rapat belakang >= 0,5×GSB: Permen PU 29/PRT/M/2006 hlm. PDF 37; intensitas per RDTR/KRK: PP 16/2021 Pasal 19–23`,
  };
}

/**
 * Hitung luas bangunan dasar menurut metode KDB Permen PU 29/PRT/M/2006 Bab III.2.c:
 * - Ruang tertutup dihitung 100%
 * - Ruang beratap terbuka/dinding <= 1,20 m (teras/carport beratap terbuka) dihitung 50% (maks 10% KDB)
 * - Overstek > 1,50 m kelebihannya dihitung penuh
 */
export function computeKdbEffectiveArea(
  enclosedGroundAreaM2: number,
  openRoofedAreaM2: number,
  overstekExcessAreaM2 = 0,
): number {
  const openFactor = ARCHITECTURAL_STANDARDS.siteAndIntensity.kdbOpenRoofedCountRatio.value;
  return enclosedGroundAreaM2 + openRoofedAreaM2 * openFactor + Math.max(0, overstekExcessAreaM2);
}

export function buildSiteEnvelope(brief: LayoutBrief, reg?: Partial<SiteRegulationConfig>): SiteEnvelope {
  const baseReg = { ...defaultSiteRegulation(true), ...reg };
  const levelArea = brief.area / Math.max(1, brief.floors);
  const estSide = Math.max(
    ARCHITECTURAL_STANDARDS.land.minFrontageRowHouse.value,
    Math.ceil(Math.sqrt(levelArea * 1.5)),
  );
  const landWidthM = brief.landWidth && brief.landWidth > 0 ? brief.landWidth : estSide;
  const landDepthM =
    brief.landDepth && brief.landDepth > 0
      ? brief.landDepth
      : Math.max(12, Math.ceil((levelArea / baseReg.kdbMaxRatio) / landWidthM));

  const buildableWidthM = Math.max(3.0, landWidthM - 2 * baseReg.sideSetbackM);
  const buildableDepthM = Math.max(3.0, landDepthM - baseReg.gsbFrontM - baseReg.rearSetbackM);
  const landAreaM2 = landWidthM * landDepthM;

  return {
    landWidthM,
    landDepthM,
    landAreaM2,
    roadBearingDeg: normalizeRoadBearing(brief.roadDirection),
    buildableWidthM,
    buildableDepthM,
    maxKdbAreaM2: landAreaM2 * baseReg.kdbMaxRatio,
    regulation: baseReg,
  };
}
