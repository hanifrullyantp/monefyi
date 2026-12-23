// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createBuildingModel } from "../data/config";
import { buildAutoRooms } from "../geometry/layout";
import { synthesizeMep } from "../mep";
import type { GardenZone } from "../architecture/openingsAndBioclimatic";
import { FloorPlanView } from "./FloorPlanView";

afterEach(() => cleanup());

describe("FloorPlanView MEP layers", () => {
  it("renders MEP and garden SVG layers and toggles them independently", () => {
    const base = createBuildingModel({ area: 70, floors: 1 });
    const rooms = buildAutoRooms(base);
    const mep = synthesizeMep({ rooms, seed: 7 });
    const garden: GardenZone = {
      id: "garden-test",
      kind: "front_setback",
      label: "Taman depan",
      function: "udara",
      level: 0,
      polygon: [{ x: -1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 2 }, { x: -1, y: 2 }],
      areaM2: 2,
      permeable: true,
      drainageTarget: "resapan",
    };
    const model = { ...base, rooms, mep, gardens: [garden] };
    render(<FloorPlanView model={model} level={0} />);

    expect(document.querySelector('[data-layer="mep-light"]')).toBeTruthy();
    expect(document.querySelector('[data-layer="mep-switch"]')).toBeTruthy();
    expect(document.querySelector('[data-layer="mep-outlet"]')).toBeTruthy();
    expect(document.querySelector('[data-layer="mep-pipe"]')).toBeTruthy();
    expect(document.querySelector('[data-layer="garden-airflow"]')).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Lampu & saklar" }));
    expect(document.querySelector('[data-layer="mep-light"]')).toBeNull();
    expect(document.querySelector('[data-layer="mep-switch"]')).toBeNull();
    expect(document.querySelector('[data-layer="mep-outlet"]')).toBeTruthy();
  });
});
