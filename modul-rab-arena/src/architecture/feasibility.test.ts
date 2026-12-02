import { describe, expect, it } from "vitest";
import { ARCHITECTURAL_STANDARDS, EVALUATE_THRESHOLDS, PRACTICAL_RULE_SOURCE } from "./standards";
import { assessFeasibility } from "./feasibility";
import { getRoomZone, evaluateZoningScore } from "./zoning";
import { getAdjacencyRule } from "./adjacency";
import { normalizeRoadBearing, computeKdbEffectiveArea, buildSiteEnvelope } from "./site";
import { BASE_ROOM_RULES } from "../geometry/rules";
import { rectToPolygon } from "../geometry/polygon";

describe("Modul Pengetahuan Arsitektur (Fase 1A)", () => {
  it("standards.ts menyimpan nilai resmi & melabeli aturan praktis secara eksplisit", () => {
    expect(ARCHITECTURAL_STANDARDS.rooms.bedroomMinArea.min).toBe(9.0);
    expect(ARCHITECTURAL_STANDARDS.rooms.bedroomMinArea.source).toMatch(/Permenkes 2\/2023/);
    expect(ARCHITECTURAL_STANDARDS.rooms.bathroomMinAreaRit1.min).toBe(1.8);
    expect(ARCHITECTURAL_STANDARDS.rooms.bathroomMinAreaPermenkes.min).toBe(2.0);
    expect(ARCHITECTURAL_STANDARDS.doors.mainDoorMinWidth.min).toBe(0.9);
    expect(ARCHITECTURAL_STANDARDS.corridors.corridorMinWidth.min).toBe(0.92);
    expect(ARCHITECTURAL_STANDARDS.stairs.riserOptredeRange.min).toBe(0.15);
    expect(ARCHITECTURAL_STANDARDS.stairs.riserOptredeRange.max).toBe(0.18);
    expect(ARCHITECTURAL_STANDARDS.stairs.treadAntredeMin.min).toBe(0.3);
    expect(ARCHITECTURAL_STANDARDS.parking.carParkingLength.value).toBe(5.0);
    expect(ARCHITECTURAL_STANDARDS.rooms.ruangTamuMinArea.source).toContain(PRACTICAL_RULE_SOURCE);
    expect(EVALUATE_THRESHOLDS.roomMin.kamar_tidur.minArea).toBe(9.0);
  });

  it("BASE_ROOM_RULES menegakkan D-05: kamar tidur & kamar utama >= 9.0 m²", () => {
    expect(BASE_ROOM_RULES.kamar_utama.minArea).toBe(9.0);
    expect(BASE_ROOM_RULES.kamar_utama.hardMinArea).toBeGreaterThanOrEqual(9.0);
    expect(BASE_ROOM_RULES.kamar_tidur.minArea).toBe(9.0);
    expect(BASE_ROOM_RULES.kamar_tidur.hardMinArea).toBeGreaterThanOrEqual(9.0);
    expect(BASE_ROOM_RULES.kamar_mandi.hardMinArea).toBeGreaterThanOrEqual(1.8);
  });

  it("zoning & adjacency mendefinisikan pasangan wajib/hindari secara konsisten", () => {
    expect(getRoomZone("teras")).toBe("publik");
    expect(getRoomZone("carport")).toBe("publik");
    expect(getRoomZone("ruang_keluarga")).toBe("semi_privat");
    expect(getRoomZone("kamar_utama")).toBe("privat");
    expect(getRoomZone("kamar_mandi")).toBe("servis");
    expect(getRoomZone("tangga")).toBe("sirkulasi");

    expect(getAdjacencyRule("teras", "ruang_tamu")?.level).toBe("wajib");
    expect(getAdjacencyRule("kamar_mandi", "ruang_tamu")?.level).toBe("hindari");

    const fp = rectToPolygon({ x: 0, y: 0, w: 8, h: 10 });
    const score = evaluateZoningScore(
      [
        { id: "1", name: "Teras", fungsi: "teras", level: 0, wet: false, polygon: rectToPolygon({ x: 0, y: 0, w: 3, h: 1.5 }) },
        { id: "2", name: "Kamar Utama", fungsi: "kamar_utama", level: 0, wet: false, polygon: rectToPolygon({ x: 0, y: 6.5, w: 3, h: 3.5 }) },
      ],
      fp,
    );
    expect(score).toBeGreaterThanOrEqual(90);
  });

  it("site.ts menghitung KDB (Permen PU 29/2006) dan normalisasi arah jalan", () => {
    expect(normalizeRoadBearing(270)).toBe(270);
    expect(normalizeRoadBearing(360)).toBe(0);
    // Ruang terbuka beratap dihitung 50%
    expect(computeKdbEffectiveArea(60, 10)).toBe(65);
    const site = buildSiteEnvelope({ area: 90, floors: 1, bedrooms: 3, bathrooms: 2, roadDirection: 180, seed: 1 });
    expect(site.roadBearingDeg).toBe(180);
  });

  it("assessFeasibility memisahkan brief layak vs tak layak dengan deficit > 0 yang konsisten", () => {
    const layak = assessFeasibility({ area: 90, floors: 1, bedrooms: 3, bathrooms: 2, roadDirection: 0, seed: 1 });
    expect(layak.feasible).toBe(true);
    expect(layak.perLevel[0].deficit).toBe(0);
    expect(layak.reasons).toEqual([]);

    const takLayak = assessFeasibility({ area: 45, floors: 1, bedrooms: 4, bathrooms: 2, roadDirection: 0, seed: 1 });
    expect(takLayak.feasible).toBe(false);
    expect(takLayak.perLevel[0].deficit).toBeGreaterThan(0);
    expect(takLayak.reasons.length).toBeGreaterThan(0);

    const layak2L = assessFeasibility({ area: 70, floors: 2, bedrooms: 3, bathrooms: 2, roadDirection: 0, seed: 1 });
    expect(layak2L.feasible).toBe(true);
    expect(layak2L.perLevel.every((l) => l.stairNeed >= 2.7 && l.deficit === 0)).toBe(true);
  });
});
