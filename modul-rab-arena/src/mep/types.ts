import type { FurnitureItem, Level, Opening, Pt, Room, WallSegment } from "../data/types";
import type { GardenZone, VentilationReport } from "../architecture/openingsAndBioclimatic";

/* ============================================================================
 * FASE 2 — Tipe Data Sintesis MEP Otomatis (deterministik di atas denah)
 * ========================================================================== */

export type LightingType =
  | "downlight_led"
  | "pendant_light"
  | "indirect_cove_led"
  | "wall_sconce"
  | "garden_spike"
  | "exhaust_light_combo"
  | "bulb_led";

export interface LightingPoint {
  id: string;
  roomId?: string;
  roomName?: string;
  level: number;
  x: number;
  y: number;
  type: LightingType;
  lumen: number;
  watt: number;
  circuitId: string;
  targetLux: number;
  roomLuxAchieved: number;
  note?: string;
}

export type SwitchType = "single" | "double" | "triple" | "hotel_2way";

export interface SwitchPoint {
  id: string;
  roomId?: string;
  level: number;
  x: number;
  y: number;
  type: SwitchType;
  controls: string[];
  doorOpeningId?: string;
  side: "latch" | "wall";
  distanceFromOpeningM: number;
  hotelPairId?: string;
  note?: string;
}

export type OutletType =
  | "wall_general"
  | "tv_data"
  | "kitchen_counter"
  | "fridge"
  | "cooker_hood"
  | "washing_machine"
  | "ac"
  | "water_heater"
  | "pump"
  | "waterproof";

export interface PowerOutlet {
  id: string;
  roomId?: string;
  level: number;
  x: number;
  y: number;
  type: OutletType;
  heightCm: number;
  watt: number;
  circuitId: string;
  waterproof: boolean;
  note?: string;
}

export interface CircuitGroup {
  id: string;
  label: string;
  level: number;
  va: number;
  breakerA: number;
  circuitType: "lighting" | "general" | "special";
  cableSpec: string;
}

export interface McbPanel {
  id: string;
  level: number;
  x: number;
  y: number;
  label: string;
  mainBreakerA: number;
  circuitIds: string[];
}

export interface LuxSummaryRow {
  roomId: string;
  roomName: string;
  level: number;
  areaM2: number;
  targetLux: number;
  achievedLux: number;
  requiredLumens: number;
  installedLumens: number;
  ok: boolean;
}

export interface ElectricalResult {
  lighting: LightingPoint[];
  switches: SwitchPoint[];
  outlets: PowerOutlet[];
  panels: McbPanel[];
  circuits: CircuitGroup[];
  luxSummary: LuxSummaryRow[];
  totalVa: number;
  recommendedVa: number;
  cableBranchM: number;
  feederM: number;
  conduitM: number;
  pointCount: number;
}

export type PipeNetwork = "clean_water" | "blackwater" | "greywater" | "rainwater" | "hvac_condensate";

export type FixtureKind =
  | "closet"
  | "shower"
  | "washbasin"
  | "kitchen_sink"
  | "garden_tap"
  | "carport_tap"
  | "washing_machine"
  | "floor_drain"
  | "roof_tank"
  | "water_meter"
  | "booster_pump"
  | "grease_trap"
  | "bio_septic_tank"
  | "control_tank"
  | "soakaway"
  | "rain_downpipe"
  | "exhaust_fan"
  | "ac_indoor"
  | "ac_outdoor";

export interface PlumbingFixture {
  id: string;
  kind: FixtureKind;
  label: string;
  roomId?: string;
  level: number;
  x: number;
  y: number;
  network?: PipeNetwork;
  diameterInch?: number;
  note?: string;
}

export interface PipeSegment {
  id: string;
  network: PipeNetwork;
  from: string;
  to: string;
  diameterInch: number;
  lengthM: number;
  slopePct?: number;
  level: number;
  material: string;
  points: Pt[];
  trunk: boolean;
  note?: string;
}

export interface PlumbingResult {
  fixtures: PlumbingFixture[];
  pipes: PipeSegment[];
  cleanWaterTrunkM: number;
  cleanWaterBranchM: number;
  blackwaterTrunkM: number;
  blackwaterBranchM: number;
  greywaterTrunkM: number;
  greywaterBranchM: number;
  rainwaterM: number;
  condensateM: number;
  septicVolumeM3: number;
  soakawayCount: number;
  greaseTrapCount: number;
  floorDrainCount: number;
  wetWallBonus: number;
  verticalShaftOk: boolean;
  fixturePointCount: number;
  fixtureBreakdown: Record<string, number>;
}

export interface AcUnitPlan {
  id: string;
  roomId?: string;
  level: number;
  indoor: Pt;
  outdoor: Pt;
  outdoorHidden: boolean;
  btu: number;
  condensatePipeM: number;
  condenserToGardenM: number;
}

export interface ExhaustFanPlan {
  id: string;
  roomId?: string;
  level: number;
  x: number;
  y: number;
  ductLengthM: number;
  reason: string;
}

export interface HvacResult {
  acUnits: AcUnitPlan[];
  exhaustFans: ExhaustFanPlan[];
}

export interface MepTakeoffLine {
  code: string;
  name: string;
  unit: string;
  qty: number;
  category: "listrik" | "plumbing" | "sanitasi" | "hvac" | "drainase";
  boqWorkItemId: string;
  includedInExistingItem: boolean;
  formula: string;
  variableKey?: string;
  indicativeUnitPrice?: number;
}

export interface MepTakeoff {
  lines: MepTakeoffLine[];
  electricalPointCount: number;
  waterPointCount: number;
  totalNewItems: number;
  variables: Record<string, number>;
}

export interface MepSynthesisResult {
  seed: number;
  electrical: ElectricalResult;
  plumbing: PlumbingResult;
  hvac: HvacResult;
  lighting: LightingPoint[];
  switches: SwitchPoint[];
  outlets: PowerOutlet[];
  panels: McbPanel[];
  circuits: CircuitGroup[];
  takeoff: MepTakeoff;
}

export interface MepPlanInput {
  rooms: readonly Room[];
  levels?: readonly Level[];
  walls?: readonly WallSegment[];
  openings?: readonly Opening[];
  furniture?: readonly FurnitureItem[];
  gardens?: readonly GardenZone[];
  landWidthM?: number;
  landDepthM?: number;
  footprint?: readonly Pt[];
  roofAreaM2?: number;
  wetClusteringScore?: number;
  ventilation?: VentilationReport;
  seed?: number;
}
