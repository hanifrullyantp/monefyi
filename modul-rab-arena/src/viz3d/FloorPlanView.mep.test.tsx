// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createBuildingModel } from "../data/config";
import { searchArchitecturalLayouts } from "../architecture/search";
import { FloorPlanView } from "./FloorPlanView";

afterEach(() => cleanup());

describe("FloorPlanView MEP layers", () => {
  it("renders MEP and garden SVG layers and toggles them independently", () => {
    const base = createBuildingModel({ area: 70, floors: 1 });
    const alt = searchArchitecturalLayouts(
      { area: 70, floors: 1, bedrooms: 3, bathrooms: 2, roadDirection: 0, seed: 45 },
      1,
      undefined,
      { nextGen: true },
    )[0]!;
    const model = {
      ...base,
      rooms: alt.rooms,
      levels: alt.levels,
      openings: alt.openings,
      furniture: alt.furniture,
      outdoorFeatures: alt.outdoorFeatures,
      gardens: alt.gardens,
      mep: alt.mep,
    };
    render(<FloorPlanView model={model} level={0} />);

    expect(document.querySelector('[data-layer="mep-light"]')).toBeTruthy();
    expect(document.querySelector('[data-layer="mep-switch"]')).toBeTruthy();
    expect(document.querySelector('[data-layer="mep-outlet"]')).toBeTruthy();
    expect(document.querySelector('[data-layer="mep-panel"]')).toBeTruthy();
    expect(document.querySelector('[data-layer="mep-pipe"]')).toBeTruthy();
    expect(document.querySelector('[data-layer="garden-airflow"]')).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Lampu & saklar" }));
    expect(document.querySelector('[data-layer="mep-light"]')).toBeNull();
    expect(document.querySelector('[data-layer="mep-switch"]')).toBeNull();
    expect(document.querySelector('[data-layer="mep-outlet"]')).toBeTruthy();
  });
});
