import type { BuildingModel } from "../data/types";
import { planElectrical } from "./electricalPower";
import { planLightingAndSwitches } from "./lightingAndSwitches";
import { buildMepTakeoff } from "./mepTakeoff";
import { planPlumbingAndHvac } from "./plumbingAndHvac";
import type { MepPlanInput, MepSynthesisResult } from "./types";

export * from "./types";
export {
  planLighting,
  planLightingAndSwitches,
  planSwitches,
  LUX_TARGET_BY_FUNCTION,
  LIGHTING_SPECS,
} from "./lightingAndSwitches";
export { planElectrical, OUTLET_SPECS } from "./electricalPower";
export { planPlumbingAndHvac } from "./plumbingAndHvac";
export { buildEngineeringAnalysis } from "./engineeringAnalysis";
export type {
  EngineeringAnalysis,
  EngineeringAnalysisInput,
  EngineeringAirAnalysis,
  EngineeringElectricalAnalysis,
  EngineeringPipeAnalysis,
  EngineeringPlumbingAnalysis,
  EngineeringRoomAnalysis,
} from "./engineeringAnalysis";
export {
  buildMepTakeoff,
  buildMepBoqExtraItems,
  reconcileMepWithExistingItems,
  MEP_INDICATIVE_UNIT_PRICES,
} from "./mepTakeoff";

/** Sintesis MEP lengkap & deterministik di atas denah (seed sama → hasil identik). */
export function synthesizeMep(input: MepPlanInput): MepSynthesisResult {
  const seed = input.seed ?? 1;
  const lightingPlan = planLightingAndSwitches(input);
  const electrical = planElectrical({
    ...input,
    lighting: lightingPlan.lighting,
    switches: lightingPlan.switches,
    luxSummary: lightingPlan.luxSummary,
  });
  const { plumbing, hvac } = planPlumbingAndHvac(input);
  const takeoff = buildMepTakeoff({ electrical, plumbing, hvac });
  return {
    seed,
    electrical,
    plumbing,
    hvac,
    lighting: electrical.lighting,
    switches: electrical.switches,
    outlets: electrical.outlets,
    panels: electrical.panels,
    circuits: electrical.circuits,
    takeoff,
  };
}

/**
 * Terapkan hasil sintesis MEP ke BuildingModel: mengganti angka agregat
 * electricalPoints / waterPoints dengan hasil presisi & melampirkan takeoff.
 */
export function applyMepToModel(model: BuildingModel, result: MepSynthesisResult): BuildingModel {
  return {
    ...model,
    electricalPoints: result.electrical.pointCount,
    waterPoints: result.plumbing.fixturePointCount,
    mepTakeoff: result.takeoff,
    mep: result,
  };
}
