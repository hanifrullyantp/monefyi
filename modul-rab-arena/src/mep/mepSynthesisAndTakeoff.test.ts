import { describe, expect, it } from "vitest";
import type { Room, RoomFunction } from "../data/types";
import { buildMepBoqExtraItems, reconcileMepWithExistingItems } from "./mepTakeoff";
import { synthesizeMep } from "./index";
import { applyMepToModel } from "./index";
import { createBuildingModel } from "../data/config";
import { buildAutoRooms } from "../geometry/layout";

function rect(id: string, fungsi: RoomFunction, x: number, y: number, w: number, d: number, wet = false): Room {
  return {
    id,
    name: id,
    fungsi,
    level: 1,
    wet,
    polygon: [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + d },
      { x, y: y + d },
    ],
  };
}

const ROOMS: Room[] = [
  rect("tamu", "ruang_tamu", 0, 0, 4, 4),
  rect("makan", "ruang_makan", 4, 0, 3, 3),
  rect("dapur", "dapur", 4, 3, 3, 2.5, true),
  rect("kt-utama", "kamar_utama", 0, 4, 3.5, 3.5),
  rect("kt-2", "kamar_tidur", 3.5, 4, 3, 3.5),
  rect("km", "kamar_mandi", 6.5, 4, 2, 2.5, true),
];

describe("Sintesis MEP otomatis & takeoff BOQ", () => {
  it("deterministik untuk seed yang sama", () => {
    const a = synthesizeMep({ rooms: ROOMS, seed: 42 });
    const b = synthesizeMep({ rooms: ROOMS, seed: 42 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("requiredLumens menyimpan kebutuhan awal sebelum lumen khusus dikurangi", () => {
    const mep = synthesizeMep({ rooms: ROOMS, seed: 42 });
    const room = ROOMS.find((r) => r.fungsi === "ruang_makan")!;
    const summary = mep.electrical.luxSummary.find((row) => row.roomId === room.id)!;
    expect(summary.requiredLumens).toBe(Math.round(175 * 9 * 1.08));
    expect(summary.installedLumens).toBeGreaterThan(0);
  });

  it("applyMepToModel meneruskan graf MEP lengkap sambil mempertahankan field legacy", () => {
    const base = createBuildingModel({ area: 70, floors: 1 });
    const rooms = buildAutoRooms(base);
    const mep = synthesizeMep({ rooms, seed: 9 });
    const applied = applyMepToModel({ ...base, rooms }, mep);
    expect(applied.electricalPoints).toBe(mep.electrical.pointCount);
    expect(applied.waterPoints).toBe(mep.plumbing.fixturePointCount);
    expect(applied.mepTakeoff).toEqual(mep.takeoff);
    expect(applied.mep).toEqual(mep);
    expect(applied.rooms).toEqual(rooms);
  });

  it("menghasilkan titik lampu, saklar, stopkontak, MCB & sirkuit yang konsisten", () => {
    const mep = synthesizeMep({ rooms: ROOMS, seed: 7 });
    expect(mep.lighting.length).toBeGreaterThanOrEqual(ROOMS.length);
    expect(mep.switches.length).toBeGreaterThan(0);
    expect(mep.outlets.length).toBeGreaterThan(0);
    const lightIds = new Set(mep.lighting.map((l) => l.id));
    for (const sw of mep.switches) {
      expect(sw.controls.length).toBeGreaterThan(0);
      for (const id of sw.controls) expect(lightIds.has(id)).toBe(true);
    }
    expect(mep.panels.length).toBeGreaterThanOrEqual(1);
    expect(mep.panels[0].circuitIds.length).toBeGreaterThan(0);
    expect(mep.electrical.totalVa).toBeGreaterThan(0);
    expect(mep.electrical.recommendedVa).toBeGreaterThanOrEqual(mep.electrical.totalVa);
    const circuitIds = new Set(mep.circuits.map((c) => c.id));
    expect(circuitIds.size).toBe(mep.circuits.length);
    for (const c of mep.circuits) expect(c.va).toBeGreaterThan(0);
  });

  it("menghasilkan jaringan plumbing nyata dengan fixture sanitasi & air hujan", () => {
    const mep = synthesizeMep({ rooms: ROOMS, seed: 7, roofAreaM2: 80 });
    expect(mep.plumbing.fixtureBreakdown.closet ?? 0).toBeGreaterThanOrEqual(1);
    expect(mep.plumbing.pipes.length).toBeGreaterThan(0);
    for (const p of mep.plumbing.pipes) {
      expect(p.lengthM).toBeGreaterThan(0);
      expect(p.points.length).toBeGreaterThanOrEqual(2);
    }
    const networks = new Set(mep.plumbing.pipes.map((p) => p.network));
    expect(networks.has("clean_water")).toBe(true);
    expect(networks.has("blackwater")).toBe(true);
    expect(networks.has("rainwater")).toBe(true);
    expect(mep.plumbing.septicVolumeM3).toBeGreaterThan(0);
    expect(mep.plumbing.soakawayCount).toBeGreaterThanOrEqual(1);
    const effluent = mep.plumbing.pipes.find((pipe) => pipe.from.startsWith("F-") && pipe.to.startsWith("F-") && pipe.network === "blackwater" && pipe.diameterInch === 4 && pipe.slopePct === 2);
    const septic = mep.plumbing.fixtures.find((fixture) => fixture.kind === "bio_septic_tank");
    const soakaway = mep.plumbing.fixtures.find((fixture) => fixture.kind === "soakaway");
    expect(effluent).toBeDefined();
    expect(effluent?.from).toBe(septic?.id);
    expect(effluent?.to).toBe(soakaway?.id);
    expect(mep.takeoff.lines.find((line) => line.code === "mep.pipa_air_kotor")?.qty).toBe(mep.plumbing.blackwaterTrunkM);
  });

  it("takeoff MEP memetakan setiap baris ke workItem katalog dan volume positif", () => {
    const mep = synthesizeMep({ rooms: ROOMS, seed: 7, roofAreaM2: 80 });
    const t = mep.takeoff;
    expect(t.lines.length).toBeGreaterThan(0);
    const codes = new Set(t.lines.map((l) => l.code));
    expect(codes.size).toBe(t.lines.length);
    for (const l of t.lines) {
      expect(l.qty).toBeGreaterThanOrEqual(0);
      expect(l.boqWorkItemId.length).toBeGreaterThan(0);
      expect(l.unit.length).toBeGreaterThan(0);
      expect(l.formula.length).toBeGreaterThan(0);
    }
    expect(t.electricalPointCount).toBe(mep.electrical.pointCount);
    expect(t.waterPointCount).toBe(mep.plumbing.fixturePointCount);
    const extra = buildMepBoqExtraItems(t);
    expect(extra).toHaveLength(t.totalNewItems);
    for (const item of extra) expect(item.amount).toBeGreaterThan(0);
  });

  it("rekonsiliasi anti double-count terhadap item katalog yang sudah ada", () => {
    const mep = synthesizeMep({ rooms: ROOMS, seed: 7, roofAreaM2: 80 });
    const t = mep.takeoff;
    const firstNew = t.lines.find((l) => !l.includedInExistingItem && l.qty > 0);
    expect(firstNew).toBeDefined();
    const rec = reconcileMepWithExistingItems(t, [firstNew!.boqWorkItemId]);
    expect(rec.skippedDuplicates).toContain(firstNew!.boqWorkItemId);
    expect(rec.newItems.some((l) => l.boqWorkItemId === firstNew!.boqWorkItemId)).toBe(false);
    expect(rec.includedLines.length).toBe(t.lines.filter((l) => l.includedInExistingItem).length);
    expect(rec.existingItemQuantities.some((e) => e.workItemId === "listrik.titik" && e.volume === t.electricalPointCount)).toBe(true);
    expect(rec.existingItemQuantities.some((e) => e.workItemId === "sanitair.air" && e.volume === t.waterPointCount)).toBe(true);
  });
});
