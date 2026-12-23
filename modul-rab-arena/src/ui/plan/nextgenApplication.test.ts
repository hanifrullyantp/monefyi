import { describe, expect, it } from "vitest";
import { createBuildingModel } from "../../data/config";
import { buildAutoRooms } from "../../geometry/layout";
import { searchArchitecturalLayouts } from "../../architecture/search";
import { buildProjectFromDraft, type PlanDraft } from "./usePlanEditor";

describe("nextgen alternative application", () => {
  it("keeps full nextgen data through selection draft and RAB preview model", () => {
    const base = createBuildingModel({ area: 70, floors: 1, bedrooms: 3, bathrooms: 2 });
    const project = {
      id: "p-nextgen",
      name: "Nextgen",
      createdAt: base.created,
      updatedAt: base.updated,
      status: "detail" as const,
      archived: false,
      location: base.location,
      model: { ...base, rooms: buildAutoRooms(base) },
      lastSavedAt: base.updated,
      stage: 2 as const,
      answers: [],
    };
    const alt = searchArchitecturalLayouts({ area: 70, floors: 1, bedrooms: 3, bathrooms: 2, roadDirection: 0, seed: 45 }, 1, undefined, { nextGen: true })[0]!;
    const draft: PlanDraft = {
      rooms: alt.rooms,
      levels: alt.levels,
      seed: alt.seed,
      typology: alt.typology,
      openings: alt.openings,
      furniture: alt.furniture,
      outdoorFeatures: alt.outdoorFeatures,
      gardens: alt.gardens,
      bioclimatic: alt.bioclimatic,
      mep: alt.mep,
      mepTakeoff: alt.mepTakeoff,
    };
    const preview = buildProjectFromDraft(project, draft);
    expect(preview.model.mep).toEqual(alt.mep);
    expect(preview.model.mepTakeoff).toEqual(alt.mepTakeoff);
    expect(preview.model.gardens).toEqual(alt.gardens);
    expect(preview.model.bioclimatic).toEqual(alt.bioclimatic);
    expect(preview.model.rooms).toEqual(alt.rooms);
  });
});
