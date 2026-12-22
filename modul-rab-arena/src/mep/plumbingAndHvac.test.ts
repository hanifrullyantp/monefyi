import { describe, expect, it } from "vitest";
import type { Room } from "../data/types";
import { planPlumbingAndHvac } from "./plumbingAndHvac";

function rectRoom(id: string, name: string, fungsi: Room["fungsi"], w: number, h: number): Room {
  return {
    id,
    name,
    fungsi,
    level: 1,
    polygon: [
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w, y: h },
      { x: 0, y: h },
    ],
    wet: fungsi === "kamar_mandi" || fungsi === "dapur" || fungsi === "cuci",
  };
}

function bathroomFixtures(room: Room) {
  const bathroomKinds = ["closet", "shower", "washbasin", "floor_drain"];
  return planPlumbingAndHvac({ rooms: [room], seed: 7 }).plumbing.fixtures.filter((f) =>
    bathroomKinds.includes(f.kind),
  );
}

describe("planPlumbingAndHvac — fixture kamar mandi", () => {
  it("kamar mandi kecil (<= 5 m²) punya 4 fixture standar", () => {
    const fixtures = bathroomFixtures(rectRoom("km1", "KM 1", "kamar_mandi", 2, 2));
    expect(fixtures.map((f) => f.kind)).toEqual(["closet", "shower", "washbasin", "floor_drain"]);
    expect(fixtures.some((f) => f.label.includes("(basah)"))).toBe(false);
  });

  it("kamar mandi luas (> 5 m²) mendapat floor drain basah tambahan", () => {
    const fixtures = bathroomFixtures(rectRoom("km2", "KM 2", "kamar_mandi", 2, 3));
    expect(fixtures.map((f) => f.kind)).toEqual([
      "closet",
      "shower",
      "washbasin",
      "floor_drain",
      "floor_drain",
    ]);
    expect(fixtures.filter((f) => f.label.includes("(basah)"))).toHaveLength(1);
  });

  it("deterministik untuk seed dan input yang sama", () => {
    const room = rectRoom("km3", "KM 3", "kamar_mandi", 2.6, 2.2);
    const a = planPlumbingAndHvac({ rooms: [room], seed: 11 });
    const b = planPlumbingAndHvac({ rooms: [room], seed: 11 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});
