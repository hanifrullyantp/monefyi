import { describe, expect, it } from "vitest";
import { createBuildingModel, DEFAULT_SETTINGS } from "../data/config";
import { SEED_CATALOG } from "../data/catalog";
import { defaultFacade, defaultSpec } from "../data/spec";
import type { Project } from "../data/types";
import { computeRab } from "../engine/rab";
import { generateLayout } from "../geometry/layout";
import { applyHouseSceneToProject, houseSceneV1Schema, projectToHouseScene } from "./houseSceneContract";

function makeProject(area = 70, floors = 2): Project {
  const model = createBuildingModel({ area, floors, bedrooms: 3, bathrooms: 2, location: "Yogyakarta" });
  model.rooms = generateLayout(model);
  return {
    id: "proj-3d-test",
    name: "Rumah Studio Uji",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    status: "indikatif",
    archived: false,
    location: "Yogyakarta",
    model,
    facade: defaultFacade("tropis", floors),
    spec: defaultSpec({ floors, soil: "sedang" }),
    scope: { carport: true, canopy: true, balcony: floors > 1, secondarySkin: false },
    ppnEnabled: true,
    lastSavedAt: "2026-12-01T00:00:00.000Z",
    stage: 2,
    answers: [],
  };
}

describe("HouseSceneV1 contract & RAB 2-way sync", () => {
  it("konversi Project -> HouseSceneV1 valid skema Zod dan menyertakan dinding, bukaan, tangga, furnitur, & rabSnapshot", () => {
    const project = makeProject(70, 2);
    const rab = computeRab({ model: project.model, settings: DEFAULT_SETTINGS, catalog: SEED_CATALOG, facade: project.facade, spec: project.spec, scope: project.scope });
    const scene = projectToHouseScene(project, rab);
    const parsed = houseSceneV1Schema.safeParse(scene);
    expect(parsed.success).toBe(true);
    expect(scene.levels).toHaveLength(2);
    expect(scene.archWalls.length).toBeGreaterThan(4);
    expect(scene.openings.length).toBeGreaterThanOrEqual(2);
    expect(scene.stairs.length).toBeGreaterThanOrEqual(1);
    expect(scene.furniture.length).toBeGreaterThan(0);
    expect(scene.rabSnapshot?.totalRp).toBe(rab.total);
  });

  it("perubahan pintu, jendela, ukuran ruang & atap pada HouseSceneV1 mengubah model RAB & total biaya secara deterministik", () => {
    const project = makeProject(45, 1);
    const baseRab = computeRab({ model: project.model, settings: DEFAULT_SETTINGS, catalog: SEED_CATALOG, facade: project.facade, spec: project.spec, scope: project.scope });
    const scene = projectToHouseScene(project, baseRab);

    // Tambah 2 pintu dan 2 jendela + perluas footprint + aktifkan balkon & secondarySkin
    const extWall = scene.archWalls.find((w) => !w.interior)!;
    const edited = structuredClone(scene);
    edited.levels[0].footprint = [
      { x: 0, z: 0 },
      { x: 9, z: 0 },
      { x: 9, z: 8 },
      { x: 0, z: 8 },
    ];
    edited.rooms.push({
      id: "r-extra-km",
      name: "Kamar Tidur Tambahan",
      fungsi: "kamar_tidur",
      level: 0,
      polygon: [
        { x: 6, z: 4 },
        { x: 9, z: 4 },
        { x: 9, z: 8 },
        { x: 6, z: 8 },
      ],
      wet: false,
      zone: "belakang",
      floorMaterial: "granit",
      wallColor: "#FFFFFF",
    });
    edited.openings.push(
      { id: "op-add-1", level: 0, wallId: extWall.id, kind: "pintu", t: 0.15, widthM: 0.9, heightM: 2.1, sillM: 0, swing: "left", frameColor: "#333333" },
      { id: "op-add-2", level: 0, wallId: extWall.id, kind: "jendela", t: 0.85, widthM: 1.2, heightM: 1.3, sillM: 0.85, swing: "fixed", frameColor: "#333333" },
    );
    edited.facade.secondarySkin = true;
    edited.roof.type = "limasan";

    const updatedProject = applyHouseSceneToProject(project, edited);
    expect(updatedProject.model.doors).toBe(edited.openings.filter((o) => o.kind.startsWith("pintu")).length);
    expect(updatedProject.model.windows).toBe(edited.openings.filter((o) => !o.kind.startsWith("pintu")).length);
    expect(updatedProject.model.roof.type).toBe("limasan");
    expect(updatedProject.scope?.secondarySkin).toBe(true);

    const nextRab = computeRab({
      model: updatedProject.model,
      settings: DEFAULT_SETTINGS,
      catalog: SEED_CATALOG,
      facade: updatedProject.facade,
      spec: updatedProject.spec,
      scope: updatedProject.scope,
    });
    expect(nextRab.total).not.toBe(baseRab.total);
    const doorItem = nextRab.items.find((i) => i.workItemId === "kusen.pintu");
    expect(doorItem?.volume).toBe(updatedProject.model.doors);
  });
});

