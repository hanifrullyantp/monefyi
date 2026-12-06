import { describe, expect, it } from "vitest";
import { CONFIG, DEFAULT_SETTINGS, createBuildingModel, rectFootprint } from "../data/config";
import { SEED_CATALOG } from "../data/catalog";
import type { BuildingModel } from "../data/types";
import { buildAutoRooms } from "../geometry/layout";
import { computeRab, scopeCheck } from "./rab";

function confirmAll(model: BuildingModel): BuildingModel {
  return {
    ...model,
    assumptions: Object.fromEntries(
      CONFIG.completenessKeys.map((k) => [
        k.key,
        { source: "pengguna" as const, confirmed: true, confidence: 0.95 },
      ]),
    ),
  };
}

function makeScopedModel(opts: {
  area: number;
  floors: number;
  soil?: BuildingModel["soil"];
  confirmed?: boolean;
}): BuildingModel {
  const base = createBuildingModel({
    area: Math.min(CONFIG.maxArea, opts.area),
    floors: Math.min(CONFIG.reviewFloors, opts.floors),
    soil: opts.soil ?? "sedang",
    location: "Yogyakarta",
  });
  const levelArea = opts.area / opts.floors;
  const width = Math.max(4, Math.round(Math.sqrt(levelArea * 1.25) * 2) / 2);
  const depth = Math.round((levelArea / width) * 10) / 10;
  const levels = Array.from({ length: opts.floors }, (_, index) => ({
    index,
    height: 3.2,
    footprint: rectFootprint(width, depth),
  }));
  const withLevels: BuildingModel = {
    ...base,
    area: opts.area,
    floors: opts.floors,
    levels,
  };
  const withRooms: BuildingModel = {
    ...withLevels,
    rooms: buildAutoRooms({
      ...withLevels,
      floors: Math.min(CONFIG.reviewFloors, opts.floors),
      levels: withLevels.levels.slice(0, Math.min(CONFIG.reviewFloors, opts.floors)),
    }),
  };
  return opts.confirmed ? confirmAll(withRooms) : withRooms;
}

describe("F3 — scopeCheck & batas cakupan computeRab", () => {
  it("mengembalikan ok untuk rumah 1–2 lantai <= 300 m² dengan tanah sedang/baik", () => {
    const m1 = makeScopedModel({ area: 45, floors: 1, soil: "sedang" });
    const m2 = makeScopedModel({ area: CONFIG.maxArea, floors: 2, soil: "baik" });

    expect(scopeCheck(m1)).toEqual({ level: "ok" });
    expect(scopeCheck(m2)).toEqual({ level: "ok" });
  });

  it("mengembalikan warning untuk rumah 3 lantai atau tanah buruk", () => {
    const m3Lt = makeScopedModel({ area: 180, floors: 3, soil: "sedang" });
    const res3Lt = scopeCheck(m3Lt);
    expect(res3Lt.level).toBe("warning");
    expect(res3Lt.reason).toBeTruthy();

    const mTanahBuruk = makeScopedModel({ area: 90, floors: 2, soil: "buruk" });
    const resBuruk = scopeCheck(mTanahBuruk);
    expect(resBuruk.level).toBe("warning");
    expect(resBuruk.reason).toBeTruthy();
  });

  it("mengembalikan out_of_scope ketika area > CONFIG.maxArea (300 m²) atau floors >= 4", () => {
    const mOverArea = makeScopedModel({ area: CONFIG.maxArea + 1, floors: 2, soil: "sedang" });
    const resArea = scopeCheck(mOverArea);
    expect(resArea.level).toBe("out_of_scope");
    expect(resArea.reason).toContain(String(CONFIG.maxArea));

    const mFourFloors = makeScopedModel({ area: 240, floors: 4, soil: "baik" });
    const resFloors = scopeCheck(mFourFloors);
    expect(resFloors.level).toBe("out_of_scope");
    expect(resFloors.reason).toContain("4 lantai");
  });

  it("computeRab menyertakan alasan out_of_scope ke warnings dan menurunkan label menjadi INDIKATIF meski kelengkapan 100%", () => {
    const mOk = makeScopedModel({ area: 120, floors: 2, soil: "sedang", confirmed: true });
    const rabOk = computeRab({
      model: mOk,
      settings: DEFAULT_SETTINGS,
      catalog: SEED_CATALOG,
      iterations: 20,
    });
    expect(rabOk.completeness).toBe(100);
    expect(rabOk.label).toBe("RAB DETAIL");

    const mOverArea = makeScopedModel({ area: 350, floors: 2, soil: "sedang", confirmed: true });
    const scopeOverArea = scopeCheck(mOverArea);
    expect(scopeOverArea.level).toBe("out_of_scope");
    const rabOverArea = computeRab({
      model: mOverArea,
      settings: DEFAULT_SETTINGS,
      catalog: SEED_CATALOG,
      iterations: 20,
    });
    expect(rabOverArea.completeness).toBe(100);
    expect(rabOverArea.label).toBe("INDIKATIF");
    expect(rabOverArea.label).not.toBe("RAB DETAIL");
    expect(rabOverArea.warnings).toContain(scopeOverArea.reason);

    const mFourFloors = makeScopedModel({ area: 220, floors: 4, soil: "sedang", confirmed: true });
    const scopeFourFloors = scopeCheck(mFourFloors);
    expect(scopeFourFloors.level).toBe("out_of_scope");
    const rabFourFloors = computeRab({
      model: mFourFloors,
      settings: DEFAULT_SETTINGS,
      catalog: SEED_CATALOG,
      iterations: 20,
    });
    expect(rabFourFloors.completeness).toBe(100);
    expect(rabFourFloors.label).toBe("INDIKATIF");
    expect(rabFourFloors.label).not.toBe("RAB DETAIL");
    expect(rabFourFloors.warnings).toContain(scopeFourFloors.reason);
  });
});
