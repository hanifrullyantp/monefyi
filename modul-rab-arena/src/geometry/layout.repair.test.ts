import { describe, expect, it } from "vitest";
import { createBuildingModel } from "../data/config";
import { repairLegacyRoomCopies } from "./layout";
import { generateLayouts, generateLayoutsLegacy } from "./solver";

describe("repairLegacyRoomCopies", () => {
  it("mempertahankan perilaku pra-Fase-1 untuk model legacy dengan salinan -L1", () => {
    const model = createBuildingModel({ area: 70, floors: 2, bedrooms: 3, bathrooms: 2 });
    const brief = {
      area: model.area,
      floors: model.floors,
      bedrooms: model.bedrooms,
      bathrooms: model.bathrooms,
      roadDirection: model.roadDirection ?? 0,
      seed: model.layoutSeed ?? 45,
      typologyHint: model.layoutTypology ?? null,
    };

    // Kasus 1: model legacy asli (belum dimodifikasi) + salinan -L1 -> diregenerasi memakai generateLayoutsLegacy(brief, 1, model.levels)
    const legacyOriginal = generateLayoutsLegacy(brief, 1)[0]!;
    const legacyParent = legacyOriginal.rooms.find((r) => r.level === 0 && r.fungsi === "ruang_keluarga")
      ?? legacyOriginal.rooms.find((r) => r.level === 0)!;
    const legacyDuplicate = {
      ...legacyParent,
      id: `${legacyParent.id}-L1`,
      level: 1,
      name: legacyParent.fungsi === "ruang_keluarga" ? "Ruang keluarga atas" : `${legacyParent.name} (atas)`,
    };
    const expectedPrePhase1 = generateLayoutsLegacy(brief, 1, model.levels)[0]!.rooms;
    const repairedUntouched = repairLegacyRoomCopies({
      ...model,
      rooms: [...legacyOriginal.rooms, legacyDuplicate],
    });
    expect(repairedUntouched.rooms).toEqual(expectedPrePhase1);
    expect(repairedUntouched.rooms.map((r) => r.id)).not.toContain(legacyDuplicate.id);

    // Kasus 2: model legacy dengan footprint model.levels + salinan -L1 + ruang custom -> hanya menghapus salinan -L1, tidak menimpa dengan generator baru
    const legacyFixed = generateLayoutsLegacy(brief, 1, model.levels)[0]!.rooms;
    const fixedParent = legacyFixed.find((r) => r.level === 0)!;
    const fixedDuplicate = {
      ...fixedParent,
      id: `${fixedParent.id}-L1`,
      level: 1,
      name: `${fixedParent.name} (atas)`,
    };
    const customRoom = { ...fixedParent, id: "custom-user-room", name: "Ruang hobi" };
    const repairedAuthored = repairLegacyRoomCopies({
      ...model,
      rooms: [...legacyFixed, fixedDuplicate, customRoom],
    });
    expect(repairedAuthored.rooms).toEqual([...legacyFixed, customRoom]);
  });

  it("mengembalikan model hasil generator baru (tanpa salinan -L1) apa adanya tanpa diubah", () => {
    const model = createBuildingModel({ area: 70, floors: 2, bedrooms: 3, bathrooms: 2 });
    const brief = {
      area: model.area,
      floors: model.floors,
      bedrooms: model.bedrooms,
      bathrooms: model.bathrooms,
      roadDirection: model.roadDirection ?? 0,
      seed: model.layoutSeed ?? 45,
      typologyHint: model.layoutTypology ?? null,
    };

    const phase1Alt = generateLayouts(brief, 1, model.levels, { includeFurniture: false })[0]!;
    const newModel = { ...model, rooms: phase1Alt.rooms };
    const result = repairLegacyRoomCopies(newModel);
    expect(result).toBe(newModel);
    expect(result.rooms).toEqual(phase1Alt.rooms);

    // Termasuk jika footprint levels berbeda (wrongCoverage = true) tanpa salinan -L1
    const altUnfixed = generateLayouts(brief, 1, undefined, { includeFurniture: false })[0]!;
    const mismatchedModel = { ...model, rooms: altUnfixed.rooms };
    const mismatchedResult = repairLegacyRoomCopies(mismatchedModel);
    expect(mismatchedResult).toBe(mismatchedModel);
    expect(mismatchedResult.rooms).toEqual(altUnfixed.rooms);
  });
});
