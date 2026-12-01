import { describe, expect, it } from "vitest";
import { createBuildingModel } from "../data/config";
import { SEED_PROJECTS } from "../data/seed";
import { defaultFacade, defaultSpec } from "../data/spec";
import type { Project } from "../data/types";
import { generateLayouts } from "../geometry/solver";
import {
  ARCH_FURNITURE_KINDS,
  exportHouseScene,
  houseSceneFilename,
  houseSceneV1Schema,
} from "./houseScene";

function makeDemo120Project(): Project {
  const baseModel = createBuildingModel({
    id: "bm-demo-120-2lt",
    name: "Rumah Demo 120",
    area: 120,
    floors: 2,
    bedrooms: 4,
    bathrooms: 3,
    location: "Jakarta",
    finishing: "menengah",
    landArea: 140,
    roof: { type: "perisai", pitch: 30, overhang: 0.6 },
  });
  const alts = generateLayouts(
    {
      area: baseModel.area,
      floors: baseModel.floors,
      bedrooms: baseModel.bedrooms,
      bathrooms: baseModel.bathrooms,
      roadDirection: 0,
      seed: 101,
    },
    1,
    baseModel.levels,
    { includeFurniture: true },
  );
  const alt = alts[0];
  return {
    id: "proj-demo-120-2lt",
    name: "Rumah Demo 120",
    createdAt: "2026-12-01T09:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    status: "detail",
    archived: false,
    location: "Jakarta",
    model: {
      ...baseModel,
      levels: alt?.levels ?? baseModel.levels,
      rooms: alt?.rooms ?? baseModel.rooms,
      openings: alt?.openings ?? [],
      furniture: alt?.furniture ?? [],
    },
    spec: defaultSpec({ floors: 2, soil: baseModel.soil }),
    facade: defaultFacade("minimalis", 2),
    lastSavedAt: "2026-12-01T10:00:00.000Z",
    stage: 2,
    answers: [],
  };
}

describe("houseScene — Ekspor & Kontrak HouseSceneV1", () => {
  it("lolos validasi Zod houseSceneV1Schema untuk 3 proyek contoh (SEED[0], SEED[1], dan 120 m² 2 lantai)", () => {
    const projects: Project[] = [SEED_PROJECTS[0], SEED_PROJECTS[1], makeDemo120Project()];

    for (const proj of projects) {
      const scene = exportHouseScene(proj);
      const parsed = houseSceneV1Schema.safeParse(scene);
      expect(parsed.success, `Validasi gagal untuk ${proj.id}`).toBe(true);
      expect(scene.schemaVersion).toBe("HouseSceneV1");
      expect(scene.app).toBe("froyek-3d");
      expect(scene.kind).toBe("house_scene");
      expect(scene.version).toBe(1);
      expect(scene.meta.projectId).toBe(proj.id);
      expect(scene.meta.modelVersion).toBe(1);
      expect(scene.meta.geometryHash).toMatch(/^[0-9a-f]{16}$/);
      expect(scene.levels.length).toBe(proj.model.levels.length);
      expect(scene.rooms.length).toBeGreaterThan(0);
      expect(scene.archWalls.length).toBeGreaterThan(0);
      expect(scene.openings.length).toBeGreaterThan(0);
    }

    const scene120 = exportHouseScene(projects[2]);
    expect(scene120.levels).toHaveLength(2);
    expect(scene120.levels[1].elevationM).toBeGreaterThan(0);
    expect(scene120.stairs.length).toBeGreaterThan(0);
    expect(houseSceneFilename(projects[2])).toBe("rumah-demo-120.froyek3d.json");
  });

  it("geometryHash deterministik, berubah saat geometri berubah, dan stabil saat hanya furnitur/cat berubah", () => {
    const base = makeDemo120Project();
    const s1 = exportHouseScene(base);
    const s2 = exportHouseScene(base);
    expect(s1.meta.geometryHash).toBe(s2.meta.geometryHash);

    // Ubah furnitur + palet warna cat saja -> geometryHash HARUS tetap sama
    const decorOnly: Project = {
      ...base,
      facade: { ...(base.facade ?? defaultFacade("minimalis", 2)), palette: "gelap-modern" },
      model: {
        ...base.model,
        furniture: [
          ...(base.model.furniture ?? []),
          {
            id: "furn-extra-sofa",
            roomId: base.model.rooms[0].id,
            kind: "sofa",
            x: 1.0,
            y: 1.0,
            w: 1.8,
            d: 0.85,
            rotation: 90,
            level: 0,
          },
        ],
      },
    };
    const sDecor = exportHouseScene(decorOnly);
    expect(sDecor.meta.geometryHash).toBe(s1.meta.geometryHash);

    // Ubah dimensi level / poligon ruang / bukaan -> geometryHash HARUS berubah
    const resizedLevel: Project = {
      ...base,
      model: {
        ...base.model,
        levels: base.model.levels.map((l, idx) => (idx === 0 ? { ...l, height: l.height + 0.3 } : l)),
      },
    };
    expect(exportHouseScene(resizedLevel).meta.geometryHash).not.toBe(s1.meta.geometryHash);

    const movedRoom: Project = {
      ...base,
      model: {
        ...base.model,
        rooms: base.model.rooms.map((r, idx) =>
          idx === 0
            ? { ...r, polygon: r.polygon.map((p, pi) => (pi === 1 ? { x: p.x + 0.5, y: p.y } : p)) }
            : r,
        ),
      },
    };
    expect(exportHouseScene(movedRoom).meta.geometryHash).not.toBe(s1.meta.geometryHash);

    if ((base.model.openings?.length ?? 0) > 0) {
      const resizedOpening: Project = {
        ...base,
        model: {
          ...base.model,
          openings: base.model.openings!.map((o, idx) => (idx === 0 ? { ...o, width: o.width + 0.25 } : o)),
        },
      };
      expect(exportHouseScene(resizedOpening).meta.geometryHash).not.toBe(s1.meta.geometryHash);
    }
  });

  it("memetakan openings & furniture dengan tepat termasuk konversi titik pusat (x + w/2, y + d/2)", () => {
    const base = makeDemo120Project();
    const customProject: Project = {
      ...base,
      model: {
        ...base.model,
        furniture: [
          { id: "f-sofa", roomId: base.model.rooms[0].id, kind: "sofa", x: 1.2, y: 2.0, w: 1.8, d: 0.9, rotation: 90, level: 0 },
          { id: "f-lemari", roomId: base.model.rooms[0].id, kind: "lemari", x: 0.4, y: 0.5, w: 1.2, d: 0.6, rotation: 0, level: 0 },
          { id: "f-mobil", roomId: base.model.rooms[0].id, kind: "mobil", x: 0.2, y: 0.2, w: 1.8, d: 5.0, rotation: 0, level: 0 },
          { id: "f-pohon", roomId: base.model.rooms[0].id, kind: "pohon", x: 3.0, y: 1.0, w: 1.2, d: 1.2, rotation: 45, level: 0 },
          { id: "f-king", roomId: base.model.rooms[0].id, kind: "kasur_king", x: 2.0, y: 1.5, w: 1.8, d: 2.0, rotation: 0, level: 1 },
          { id: "f-unknown", roomId: base.model.rooms[0].id, kind: "perabot_custom_xyz", x: 0.5, y: 0.5, w: 0.8, d: 0.8, rotation: 0, level: 0 },
        ],
      },
    };

    const scene = exportHouseScene(customProject);
    const wallIds = new Set(scene.archWalls.map((w) => w.id));

    for (const op of scene.openings) {
      expect(wallIds.has(op.wallId)).toBe(true);
      expect(op.t).toBeGreaterThanOrEqual(0.02);
      expect(op.t).toBeLessThanOrEqual(0.98);
      expect(op.widthM).toBeGreaterThanOrEqual(0.35);
      expect(op.heightM).toBeGreaterThanOrEqual(0.35);
    }

    const allowedKinds = new Set<string>(ARCH_FURNITURE_KINDS);
    expect(scene.furniture).toHaveLength(6);

    const fSofa = scene.furniture.find((f) => f.id === "f-sofa")!;
    expect(fSofa.kind).toBe("sofa_3");
    expect(fSofa.xM).toBeCloseTo(1.2 + 1.8 / 2, 4);
    expect(fSofa.zM).toBeCloseTo(2.0 + 0.9 / 2, 4);
    expect(fSofa.yM).toBe(0);
    expect(fSofa.wM).toBe(1.8);
    expect(fSofa.dM).toBe(0.9);
    expect(fSofa.rotationDeg).toBe(90);

    expect(scene.furniture.find((f) => f.id === "f-lemari")?.kind).toBe("lemari_pakaian");
    expect(scene.furniture.find((f) => f.id === "f-mobil")?.kind).toBe("mobil_mpv");
    expect(scene.furniture.find((f) => f.id === "f-pohon")?.kind).toBe("pohon_tropis");
    expect(scene.furniture.find((f) => f.id === "f-king")?.kind).toBe("kasur_queen");
    for (const furn of scene.furniture) {
      expect(allowedKinds.has(furn.kind)).toBe(true);
    }
  });

  it("tidak mengandung angka Rupiah liar di luar field metadata yang ditentukan", () => {
    const projects: Project[] = [SEED_PROJECTS[0], SEED_PROJECTS[1], makeDemo120Project()];
    for (const proj of projects) {
      const scene = exportHouseScene(proj);
      expect(scene.rabSnapshot).toBeUndefined();
      expect(scene.meta.budgetTargetRp).toBeUndefined();
      const serialized = JSON.stringify(scene);
      expect(serialized).not.toMatch(/\bRp\b/i);
    }

    const withTarget: Project = {
      ...SEED_PROJECTS[0],
      targets: { sellingPrice: 450_000_000, margin: null, rap: null, locked: "sellingPrice", ppnEnabled: true },
    };
    const sceneWithTarget = exportHouseScene(withTarget);
    expect(sceneWithTarget.meta.budgetTargetRp).toBe(450_000_000);
    expect(sceneWithTarget.rabSnapshot).toBeUndefined();
  });
});
