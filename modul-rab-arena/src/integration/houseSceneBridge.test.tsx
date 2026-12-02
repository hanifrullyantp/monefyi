// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { EstimatorProvider, useEstimator } from "../ui/context";
import { ProjectScreen } from "../ui/screens/Project";
import { RabDetailScreen } from "../ui/screens/RabDetail";
import * as exporters from "./exporters";
import { computeGeometryHash, houseSceneV1Schema, type HouseSceneV1 } from "./houseSceneContract";
import { projectRepository } from "./repository";

function RabDetailHarness() {
  const { projects } = useEstimator();
  return <RabDetailScreen project={projects[0]} />;
}

function ProjectHarness() {
  const { projects } = useEstimator();
  return <ProjectScreen project={projects[0]} />;
}

afterEach(async () => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await projectRepository.reset();
});

describe("RabDetail & Project — Flag VITE_RAB_3D_BRIDGE & Hook host.onOpen3dStudio", () => {
  it("menyembunyikan tombol 3D Studio & Editor 3D saat VITE_RAB_3D_BRIDGE mati dan onOpen3dStudio undefined", async () => {
    vi.stubEnv("VITE_RAB_3D_BRIDGE", "");

    render(
      <EstimatorProvider host={{}}>
        <RabDetailHarness />
      </EstimatorProvider>,
    );

    await screen.findByRole("button", { name: /Buat penawaran/i }, { timeout: 5000 });
    expect(screen.queryByRole("button", { name: /Buka di Editor 3D/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Buka di Froyek 3D Studio/i })).toBeNull();
  });

  it("menyembunyikan tombol 'Buka di Froyek 3D Studio' di ProjectScreen saat onOpen3dStudio undefined", async () => {
    vi.stubEnv("VITE_RAB_3D_BRIDGE", "");

    render(
      <EstimatorProvider host={{}}>
        <ProjectHarness />
      </EstimatorProvider>,
    );

    await screen.findByRole("button", { name: /Editor denah/i }, { timeout: 5000 });
    expect(screen.queryByRole("button", { name: /Buka di Froyek 3D Studio/i })).toBeNull();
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

  it("menampilkan 'Buka di Froyek 3D Studio' saat host.onOpen3dStudio tersedia & applyBack memperbarui proyek RAB", async () => {
    let capturedPayload: {
      project: unknown;
      scene: HouseSceneV1;
      applyBack: (scene: HouseSceneV1) => void;
    } | null = null;
    const onOpen3dStudio = vi.fn((payload) => {
      capturedPayload = payload;
    });

    render(
      <EstimatorProvider host={{ onOpen3dStudio }}>
        <RabDetailHarness />
      </EstimatorProvider>,
    );

    const btn = await screen.findByRole("button", { name: /Buka di Froyek 3D Studio/i }, { timeout: 5000 });
    await act(async () => {
      fireEvent.click(btn);
    });

    expect(onOpen3dStudio).toHaveBeenCalledTimes(1);
    expect(capturedPayload).not.toBeNull();
    const initialScene = capturedPayload!.scene;
    expect(houseSceneV1Schema.safeParse(initialScene).success).toBe(true);
    expect(initialScene.rabSnapshot).toBeDefined();

    // Simulasikan perubahan nama & tinggi lantai dari Froyek 3D Studio lalu panggil applyBack
    const updatedLevels = initialScene.levels.map((l, idx) => (idx === 0 ? { ...l, heightM: 3.8 } : l));
    const updatedScene: HouseSceneV1 = {
      ...initialScene,
      meta: {
        ...initialScene.meta,
        projectName: "Rumah Bapak Andi 3D Synced",
        revision: 2,
        geometryHash: computeGeometryHash({
          levels: updatedLevels,
          rooms: initialScene.rooms,
          openings: initialScene.openings,
        }),
      },
      levels: updatedLevels,
    };

    await act(async () => {
      capturedPayload!.applyBack(updatedScene);
    });

    await waitFor(() => {
      expect(screen.getByText(/Rumah Bapak Andi 3D Synced/)).toBeTruthy();
    });
  });
});
