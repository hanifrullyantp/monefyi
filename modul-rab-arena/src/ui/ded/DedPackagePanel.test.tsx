// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBuildingModel } from "../../data/config";
import { DedPackagePanel } from "./DedPackagePanel";

describe("DedPackagePanel", () => {
  afterEach(() => cleanup());
  it("shows six tabs, disclaimer, controls, and honest missing-data notice", () => {
    const model = createBuildingModel({ id: "ui-ded", name: '<img src=x onerror="alert(1)">', area: 64 });
    render(<DedPackagePanel model={model} />);
    expect(screen.getByTestId("ded-package-panel")).toBeTruthy();
    expect(screen.getAllByRole("tab")).toHaveLength(6);
    expect(screen.getByTestId("ded-structural-disclaimer")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("dinding");
    expect(screen.getByRole("status").textContent).toContain("MEP");
    expect(screen.getByText("<img src=x onerror=\"alert(1)\">", { exact: false })).toBeTruthy();
    expect(document.querySelector("img[src=x]")).toBeNull();
  });

  it("switches sheet/theme/paper and invokes safe downloads", () => {
    vi.useFakeTimers();
    const model = createBuildingModel({ id: "ui-ded", name: "Rumah Uji", area: 64 });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    render(<DedPackagePanel model={model} />);
    const mepTab = screen.getAllByTestId("ded-tab-MEP-02")[0];
    fireEvent.click(mepTab);
    expect(mepTab.getAttribute("aria-selected")).toBe("true");
    fireEvent.change(screen.getByLabelText("Tema"), { target: { value: "dark" } });
    fireEvent.change(screen.getByLabelText("Kertas"), { target: { value: "A4" } });
    fireEvent.click(screen.getByTestId("ded-download-svg"));
    fireEvent.click(screen.getByTestId("ded-download-dxf"));
    fireEvent.click(screen.getByTestId("ded-download-all-dxf"));
    vi.advanceTimersByTime(500);
    expect(click).toHaveBeenCalledTimes(8);
    click.mockRestore();
    vi.useRealTimers();
  });
});
