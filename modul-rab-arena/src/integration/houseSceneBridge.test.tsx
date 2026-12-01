// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { EstimatorProvider, useEstimator } from "../ui/context";
import { RabDetailScreen } from "../ui/screens/RabDetail";
import * as exporters from "./exporters";
import { houseSceneV1Schema } from "./houseScene";
import { projectRepository } from "./repository";

function RabDetailHarness() {
  const { projects } = useEstimator();
  return <RabDetailScreen project={projects[0]} />;
}

afterEach(async () => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await projectRepository.reset();
});

describe("RabDetail — Flag Jembatan Editor 3D (VITE_RAB_3D_BRIDGE)", () => {
  it("menyembunyikan tombol 'Buka di Editor 3D' saat VITE_RAB_3D_BRIDGE mati/undefined", async () => {
    vi.stubEnv("VITE_RAB_3D_BRIDGE", "");

    render(
      <EstimatorProvider host={{}}>
        <RabDetailHarness />
      </EstimatorProvider>,
    );

    await screen.findByRole("button", { name: /Buat penawaran/i }, { timeout: 5000 });
    expect(screen.queryByRole("button", { name: /Buka di Editor 3D/i })).toBeNull();
  });

  it("menampilkan tombol 'Buka di Editor 3D' saat VITE_RAB_3D_BRIDGE='true' dan mengunduh .froyek3d.json valid HouseSceneV1", async () => {
    vi.stubEnv("VITE_RAB_3D_BRIDGE", "true");
    const downloadSpy = vi.spyOn(exporters, "downloadText").mockImplementation(() => {});

    render(
      <EstimatorProvider host={{}}>
        <RabDetailHarness />
      </EstimatorProvider>,
    );

    const btn = await screen.findByRole("button", { name: /Buka di Editor 3D/i }, { timeout: 5000 });
    await act(async () => {
      fireEvent.click(btn);
    });

    await waitFor(() => expect(downloadSpy).toHaveBeenCalledTimes(1));
    const [filename, content, mime] = downloadSpy.mock.calls[0];
    expect(filename).toMatch(/\.froyek3d\.json$/);
    expect(mime).toBe("application/json");

    const parsedJson = JSON.parse(content);
    const validated = houseSceneV1Schema.safeParse(parsedJson);
    expect(validated.success).toBe(true);
    if (validated.success) {
      expect(validated.data.schemaVersion).toBe("HouseSceneV1");
      expect(validated.data.meta.geometryHash).toMatch(/^[0-9a-f]{16}$/);
    }
  });
});
