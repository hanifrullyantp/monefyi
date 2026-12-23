export {
  buildProgramRuang,
  ADJACENCY_RULES_V2,
  type AdjacencyLevel,
  type AdjacencyRuleV2,
  type ProgramRoomSpec,
  type ProgramRuang,
} from "./programRuang";
export {
  scoreCandidateV2,
  SOFT_SCORE_WEIGHTS_V2,
  type ScoreCandidateV2Input,
  type ScoreCandidateV2Result,
} from "./scoreV2";
export {
  solveFloorPlanV2,
  type FloorPlanSolveResultV2,
} from "./solverV2";
export {
  validateFloorPlan,
  type FloorPlanViolationCode,
  type FloorPlanViolation,
  type FloorPlanValidationInput,
  type FloorPlanValidationResult,
} from "./validator";
export {
  placeArchitecturalOpenings,
  extractWallSegments,
  computeDoorSwingGeometry,
  findHostWallForOpening,
  type SetbacksConfig,
  type ExtractWallsOptions,
  type PlaceOpeningsOptions,
  type DoorSwingGeometry,
} from "./wallsAndOpenings";
export { searchArchitecturalLayouts, buildArchitecturalOpenings } from "./search";
export { solveFloorPlanNextGen, enrichAlternativeWithNextGen, type NextGenFloorPlanResult } from "./solverV2";
export { generateFurnitureForLayout } from "./furniture";
export { evaluateLayout, type EvaluationResult, type HardViolationCode } from "./evaluate";
export { assessFeasibility, type FeasibilityReport } from "./feasibility";
export { buildSiteEnvelope, type SiteEnvelope } from "./site";
export {
  ARCHITECTURAL_STANDARDS,
  EVALUATE_THRESHOLDS,
  PRACTICAL_RULE_SOURCE,
  computeStairFootprintMinM2,
} from "./standards";
