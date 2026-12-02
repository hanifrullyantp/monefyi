import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createBuildingModel } from "../../data/config";
import { defaultFacade, defaultSpec, paletteFor } from "../../data/spec";
import { buildAutoRooms } from "../../geometry/layout";
import { buildArchitecturalOpenings } from "../../architecture/search";
import { generateFurnitureForLayout } from "../../architecture/furniture";
import type { BuildingModel } from "../../data/types";
import { createHouseScene, normalizeQuality } from "./createHouseScene";
import { deriveWalls } from "../buildingMesh";

function buildFullModel(opts: { area: number; floors: number; bedrooms: number; bathrooms: number }): BuildingModel {
  const model = createBuildingModel({
    name: `Uji ${opts.area}m2`,
    area: opts.area,
    floors: opts.floors,
    bedrooms: opts.bedrooms,
    bathrooms: opts.bathrooms,
    finishing: "menengah",
    roof: { type: "pelana", pitch: 30, overhang: 0.6 },
    location: "Yogyakarta",
  });
  model.rooms = buildAutoRooms(model);
  model.openings = buildArchitecturalOpenings(model.rooms, model.levels);
  model.furniture = generateFurnitureForLayout(model.rooms, model.openings);
  return model;
}

describe("createHouseScene (pipeline 3D terpadu)", () => {
  it("memetakan preset kualitas lama dan baru secara konsisten", () => {
    expect(normalizeQuality("hemat")).toBe("rendah");
    expect(normalizeQuality("rendah")).toBe("rendah");
    expect(normalizeQuality("standar")).toBe("sedang");
    expect(normalizeQuality("sedang")).toBe("sedang");
    expect(normalizeQuality("tinggi")).toBe("tinggi");
  });

  it("membangun semua kategori userData.kind yang diperlukan untuk rumah 2 lantai dengan bukaan & furnitur", () => {
    const model = buildFullModel({ area: 90, floors: 2, bedrooms: 3, bathrooms: 2 });
    const facade = { ...defaultFacade("tropis", 2), fence: true, canopy: true, columns: 2, carport: "tertutup" as const };
    const spec = defaultSpec(model);

    const result = createHouseScene({
      model,
      facade,
      spec,
      quality: "sedang",
      size: { width: 840, height: 400 },
      preset: "isometrik",
    });

    expect(result.stats.quality).toBe("sedang");
    expect(result.stats.shadows).toBe(true);
    expect(result.lights.sun.castShadow).toBe(true);
    expect(result.stats.meshCount).toBeGreaterThan(15);

    const expectedKinds = [
      "wall",
      "roof",
      "door",
      "window",
      "floor",
      "stair",
      "carport",
      "column",
      "canopy",
      "gutter",
      "fence",
      "car",
      "tree",
      "furniture",
      "ground",
    ];
    for (const kind of expectedKinds) {
      expect(result.stats.kindCounts[kind] ?? 0, `kind '${kind}' harus ada`).toBeGreaterThan(0);
    }

    // Pastikan dispose berjalan bersih tanpa error
    expect(() => result.dispose()).not.toThrow();
    expect(result.scene.children.length).toBe(0);
  });

  it("V-06: perubahan facade.palette dan spec mengubah warna material tanpa menimpa warna atap", () => {
    const model = buildFullModel({ area: 45, floors: 1, bedrooms: 2, bathrooms: 1 });
    const f1 = { ...defaultFacade("minimalis", 1), palette: "krem-terakota" };
    const f2 = { ...defaultFacade("industrial", 1), palette: "gelap-modern" };
    const s1 = { ...defaultSpec(model), lantai: "ekonomis" as const, kusen: "standar" as const };
    const s2 = { ...defaultSpec(model), lantai: "premium" as const, kusen: "premium" as const };

    const res1 = createHouseScene({ model, facade: f1, spec: s1, quality: "rendah", size: { width: 800, height: 400 } });
    const res2 = createHouseScene({ model, facade: f2, spec: s2, quality: "tinggi", size: { width: 800, height: 400 } });

    expect(res1.lights.sun.castShadow).toBe(false);
    expect(res2.lights.sun.castShadow).toBe(true);

    const findColorByKind = (scene: THREE.Scene, kind: string) => {
      let hex: string | null = null;
      scene.traverse((obj) => {
        if (hex || !(obj instanceof THREE.Mesh)) return;
        if (obj.userData?.kind === kind && obj.material instanceof THREE.MeshStandardMaterial) {
          hex = `#${obj.material.color.getHexString().toLowerCase()}`;
        }
      });
      return hex;
    };

    const roof1 = findColorByKind(res1.scene, "roof");
    const roof2 = findColorByKind(res2.scene, "roof");
    expect(roof1).toBe(paletteFor("krem-terakota").roof.toLowerCase());
    expect(roof2).toBe(paletteFor("gelap-modern").roof.toLowerCase());
    expect(roof1).not.toBe(roof2);

    const wall1 = findColorByKind(res1.scene, "wall");
    const wall2 = findColorByKind(res2.scene, "wall");
    expect(wall1).toBe(paletteFor("krem-terakota").wall.toLowerCase());
    expect(wall2).toBe(paletteFor("gelap-modern").wall.toLowerCase());

    res1.dispose();
    res2.dispose();
  });

  it("V-01: memakai model.openings eksplisit (pintu, pintu_geser, jendela, bouvenlight) dan fallback ke deriveWalls", () => {
    const base = buildFullModel({ area: 70, floors: 1, bedrooms: 2, bathrooms: 1 });
    // Uji fallback saat openings kosong
    const legacyModel: BuildingModel = { ...base, openings: [] };
    const fallbackWalls = deriveWalls(legacyModel, legacyModel.rooms, 0, 0.22);
    expect(fallbackWalls.some((w) => w.openings.length > 0)).toBe(true);

    // Uji eksplisit dengan tipe pintu_geser & bouvenlight
    const frontEdgeSeg = { x1: 0.4, y1: 0, x2: 1.8, y2: 0 };
    const explicitModel: BuildingModel = {
      ...base,
      openings: [
        {
          id: "op-slider",
          roomIds: [base.rooms[0].id],
          wallSegment: frontEdgeSeg,
          type: "pintu_geser",
          width: 1.4,
          level: 0,
          toExterior: true,
        },
        {
          id: "op-bvn",
          roomIds: [base.rooms[0].id],
          wallSegment: { x1: 2.2, y1: 0, x2: 2.8, y2: 0 },
          type: "bouvenlight",
          width: 0.6,
          level: 0,
          toExterior: true,
        },
      ],
    };

    const fp = explicitModel.levels[0].footprint.points;
    // Pastikan opening ditempatkan pada tepi depan footprint
    const minY = Math.min(...fp.map((p) => p.y));
    const minX = Math.min(...fp.map((p) => p.x));
    explicitModel.openings![0].wallSegment = { x1: minX + 0.4, y1: minY, x2: minX + 1.8, y2: minY };
    explicitModel.openings![1].wallSegment = { x1: minX + 2.2, y1: minY, x2: minX + 2.8, y2: minY };

    const walls = deriveWalls(explicitModel, explicitModel.rooms, 0, 0.22);
    const allOpenings = walls.flatMap((w) => w.openings);
    expect(allOpenings.some((o) => o.kind === "pintu_geser")).toBe(true);
    expect(allOpenings.some((o) => o.kind === "bouvenlight")).toBe(true);
  });

  it("V-02 & V-03: slab lantai 2 melubangi void tangga dan carport tidak digambar ganda", () => {
    const model = buildFullModel({ area: 90, floors: 2, bedrooms: 3, bathrooms: 2 });
    const hasCarportRoom = model.rooms.some((r) => r.level === 0 && r.fungsi === "carport");
    expect(hasCarportRoom).toBe(true);

    const facade = { ...defaultFacade("minimalis", 2), carport: "terbuka" as const };
    const res = createHouseScene({ model, facade, quality: "sedang", size: { width: 840, height: 400 } });

    // Cek jumlah mesh carport hanya dari ruang carport (1 mesh pelat, bukan 2)
    let carportMeshes = 0;
    let l2SlabHasHole = false;
    res.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.userData?.kind === "carport") carportMeshes++;
      if (obj.userData?.part?.kind === "floor" && obj.userData?.part?.level === 1) {
        const params = (obj.geometry as THREE.ExtrudeGeometry & { parameters?: { shapes?: THREE.Shape } }).parameters;
        if (params?.shapes && params.shapes.holes.length > 0) l2SlabHasHole = true;
      }
    });
    expect(carportMeshes).toBe(1);
    expect(l2SlabHasHole).toBe(true);

    res.dispose();
  });

  it("mode cutaway menyembunyikan atap dan tetap menampilkan furnitur interior", () => {
    const model = buildFullModel({ area: 70, floors: 1, bedrooms: 2, bathrooms: 1 });
    const res = createHouseScene({
      model,
      facade: defaultFacade("minimalis", 1),
      quality: "sedang",
      size: { width: 840, height: 400 },
      cutaway: true,
    });
    expect(res.stats.kindCounts.roof ?? 0).toBe(0);
    expect(res.stats.kindCounts.furniture ?? 0).toBeGreaterThan(0);
    res.dispose();
  });

  it("menghasilkan pose kamera identik untuk ukuran dan preset yang sama", () => {
    const model = buildFullModel({ area: 45, floors: 1, bedrooms: 2, bathrooms: 1 });
    const a = createHouseScene({ model, quality: "sedang", size: { width: 840, height: 400 }, preset: "isometrik" });
    const b = createHouseScene({ model, quality: "sedang", size: { width: 840, height: 400 }, preset: "isometrik" });
    expect(a.camera.position.distanceTo(b.camera.position)).toBeLessThan(1e-6);
    expect(a.camera.fov).toBe(b.camera.fov);
    expect(a.camera.aspect).toBe(b.camera.aspect);
    a.dispose();
    b.dispose();
  });
});
