// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AHSP_CATALOG_KEY, AHSP_CATALOG_SCHEMA, AHSP_VERIFIED_KEY, EstimatorProvider, useEstimator } from "./context";
import { RabDetailScreen } from "./screens/RabDetail";
import { projectRepository } from "../integration/repository";
import { DEFAULT_SETTINGS } from "../data/config";
import { SCHEMA_VERSION } from "../data/schema";
import { SEED_PROJECTS } from "../data/seed";
import { cloneCatalog } from "../data/catalog";
import type { QuotationRequest } from "../data/types";

afterEach(async () => {
  cleanup();
  window.localStorage.removeItem(AHSP_CATALOG_KEY);
  window.localStorage.removeItem(AHSP_VERIFIED_KEY);
  await projectRepository.reset();
});

function Probe() {
  const { projects, state, hydrated } = useEstimator();
  const hasPondasiSe = state.catalog.analisis.some((a) => a.id === "2.2.2.1.4" && a.keyakinan === "terverifikasi");
  const pondasiWorkItem = state.catalog.workItems.find((w) => w.id === "pondasi.batu");
  return (
    <div>
      <output data-testid="hydrated">{String(hydrated)}</output>
      <output data-testid="first-project">{projects[0]?.name ?? ""}</output>
      <output data-testid="has-se-pondasi">{String(hasPondasiSe)}</output>
      <output data-testid="pondasi-analisis-id">{pondasiWorkItem?.analisisId ?? ""}</output>
      <output data-testid="dinding-analisis-id">{state.catalog.workItems.find((w) => w.id === "dinding.pasangan")?.analisisId ?? ""}</output>
    </div>
  );
}

function RabDetailHarness() {
  const { projects } = useEstimator();
  return <RabDetailScreen project={projects[0]} />;
}

describe("Perbaikan Audit RAB (Persistensi, AHSP SE 47/2026, & Buat Penawaran)", () => {
  it("jatuh kembali ke penyimpanan lokal (IndexedDB/Memory) bila hostLoad mengembalikan null", async () => {
    const customProject = { ...SEED_PROJECTS[0], id: "proj-lokal-1", name: "Rumah Uji Lokal Bertahan" };
    await projectRepository.save({
      schemaVersion: SCHEMA_VERSION,
      projects: [customProject],
      catalog: cloneCatalog(),
      corrections: [],
      actuals: [],
      calibrations: [],
      scenarios: [],
      dataset: null,
      lessonStatuses: {},
      versions: [],
      settings: { ...DEFAULT_SETTINGS },
      importHistory: [],
    });

    render(
      <EstimatorProvider host={{ loadPersistedState: async () => null }}>
        <Probe />
      </EstimatorProvider>
    );

    await waitFor(() => expect(screen.getByTestId("hydrated").textContent).toBe("true"));
    expect(screen.getByTestId("first-project").textContent).toBe("Rumah Uji Lokal Bertahan");
  });

  it("memuat analisis SE 47/2026 terverifikasi beserta komponen & workItem tanpa menimpa item yang belum diverifikasi", async () => {
    window.localStorage.setItem(
      AHSP_CATALOG_KEY,
      JSON.stringify({
        schema: AHSP_CATALOG_SCHEMA,
        savedAt: new Date().toISOString(),
        dataset: {
          id: "ds-se-47-2026",
          name: "SE 47/SE/Dk/2026 Lampiran VI",
          year: 2026,
          region: "Indonesia",
          effectiveDate: "2026-11-27",
          source: "SE 47/SE/Dk/2026 Lampiran VI",
          analysisCount: 2,
          verifiedPercent: 50,
          importedAt: new Date().toISOString(),
          sample: false,
        },
        payload: {
          komponen: [
            { kode: "L.01", uraian: "Pekerja", jenis: "tenaga", satuan: "OH", harga: 135000, wilayah: "Indonesia", tanggalBerlaku: "2026-11-27", sumber: "SE 47/2026" },
            { kode: "B.BTK", uraian: "Batu belah", jenis: "bahan", satuan: "m³", harga: 300000, wilayah: "Indonesia", tanggalBerlaku: "2026-11-27", sumber: "SE 47/2026" },
          ],
          analisis: [
            {
              id: "2.2.2.1.4",
              pekerjaanId: "2.2.2.1.4",
              uraian: "Pondasi batu belah",
              satuan: "m³",
              komponen: [
                { komponenId: "L.01", koefisien: 1.5 },
                { komponenId: "B.BTK", koefisien: 1.2 },
              ],
              sumber: { regulasi: "SE 47/SE/Dk/2026", tahun: 2026, halaman: "5300" },
              keyakinan: "belum",
            },
            {
              id: "9.9.9.9",
              pekerjaanId: "9.9.9.9",
              uraian: "Dinding bata ringan (masih draft)",
              satuan: "m²",
              komponen: [{ komponenId: "L.01", koefisien: 0.2 }],
              sumber: { regulasi: "Komposit", tahun: 2026, halaman: null },
              keyakinan: "belum",
            },
          ],
          workItems: [
            { id: "pondasi.batu", paket: "pondasi", uraian: "Pondasi batu belah", satuan: "m³", rumus: "panjang_dinding * 0.4", analisisId: "2.2.2.1.4", kelasSumber: "terukur", slots: [], cvVolume: 0.1 },
            { id: "dinding.pasangan", paket: "dinding", uraian: "Dinding bata ringan", satuan: "m²", rumus: "luas_dinding", analisisId: "9.9.9.9", kelasSumber: "terukur", slots: [], cvVolume: 0.1 },
          ],
        },
      })
    );
    window.localStorage.setItem(AHSP_VERIFIED_KEY, JSON.stringify({ "2.2.2.1.4": "terverifikasi" }));

    render(
      <EstimatorProvider host={{}}>
        <Probe />
      </EstimatorProvider>
    );

    await waitFor(() => expect(screen.getByTestId("has-se-pondasi").textContent).toBe("true"));
    expect(screen.getByTestId("pondasi-analisis-id").textContent).toBe("2.2.2.1.4");
    expect(screen.getByTestId("dinding-analisis-id").textContent).toBe("A.DND.PSG");
  });

  it("tombol 'Buat penawaran' di RabDetail mengirim payload BOQ beserta volume ke host.onCreateQuotation", async () => {
    const onCreateQuotation = vi.fn<(payload: QuotationRequest) => Promise<void>>().mockResolvedValue(undefined);

    render(
      <EstimatorProvider host={{ onCreateQuotation }}>
        <RabDetailHarness />
      </EstimatorProvider>
    );

    const btn = await screen.findByRole("button", { name: /Buat penawaran/i }, { timeout: 5000 });
    await act(async () => {
      fireEvent.click(btn);
    });

    await waitFor(() => expect(onCreateQuotation).toHaveBeenCalledTimes(1));
    const payload = onCreateQuotation.mock.calls[0][0];
    expect(payload.project.id).toBeTruthy();
    expect(payload.items.length).toBeGreaterThan(0);
    expect(payload.items.some((item) => (item.volume ?? 0) > 0 && item.harga > 0)).toBe(true);
    expect(typeof payload.meta?.p10).toBe("number");
    expect(typeof payload.meta?.p90).toBe("number");
    expect(payload.meta!.p90!).toBeGreaterThan(payload.meta!.p10!);
  });
});
