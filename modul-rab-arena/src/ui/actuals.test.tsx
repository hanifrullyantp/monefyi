// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { EstimatorProvider } from "./context";
import { ActualsScreen } from "./screens/Actuals";
import { projectRepository } from "../integration/repository";
import {
  buildVerifiedRealisasiPayload,
  parseRealisasiImport,
  summarizeCalibrationReadiness,
} from "../integration/actualsExchange";
import type { ActualRecord } from "../data/types";

beforeEach(async () => {
  await projectRepository.reset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderActuals() {
  return render(
    <EstimatorProvider host={{}}>
      <ActualsScreen />
    </EstimatorProvider>,
  );
}

describe("Fase F6 — UI Input Realisasi & Pelacakan Tier Kalibrasi (Actuals)", () => {
  it("menampilkan status jujur BELUM T1 (0/5 proyek nyata di 1 daerah) saat proyek < 5 dan menolak input tanpa sumber atau sintetik", async () => {
    renderActuals();

    const t1Badge = await screen.findByTestId("tier-t1-status");
    expect(t1Badge.textContent).toBe("BELUM T1 (0/5 proyek nyata di 1 daerah)");

    const exportBtn = screen.getByRole("button", { name: /Ekspor JSON realisasi terverifikasi/i }) as HTMLButtonElement;
    expect(exportBtn.disabled).toBe(true);

    // Validasi wajib sumber pada form mandiri
    fireEvent.change(screen.getByLabelText(/Total RAB awal/i), { target: { value: "350000000" } });
    fireEvent.change(screen.getByLabelText(/Total realisasi aktual/i), { target: { value: "340000000" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Simpan proyek realisasi/i }));
    });
    expect((await screen.findByRole("alert")).textContent).toMatch(/Sumber \/ referensi dokumen wajib diisi/i);
    expect(screen.getByTestId("tier-t1-status").textContent).toBe("BELUM T1 (0/5 proyek nyata di 1 daerah)");

    // Isi sumber valid dan simpan 1 proyek -> tetap BELUM T1 (1/5)
    fireEvent.change(screen.getByLabelText(/Nama proyek/i), { target: { value: "Rumah Uji Bantul 1" } });
    fireEvent.change(screen.getByLabelText(/Daerah \/ lokasi/i), { target: { value: "Yogyakarta" } });
    fireEvent.change(screen.getByLabelText(/Luas bangunan/i), { target: { value: "70" } });
    fireEvent.change(screen.getByLabelText(/Sumber \/ referensi dokumen/i), {
      target: { value: "BAST Kontrak #01/2026" },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Simpan proyek realisasi/i }));
    });

    await waitFor(() => {
      expect(screen.getByTestId("tier-t1-status").textContent).toBe("BELUM T1 (1/5 proyek nyata di Yogyakarta)");
    });

    // Pastikan data sintetik tidak pernah dihitung ke T1
    const syntheticOnly: ActualRecord[] = Array.from({ length: 5 }, (_, idx) => ({
      id: `syn-${idx}`,
      projectId: `p-syn-${idx}`,
      tanggal: "2026-12-06T00:00:00.000Z",
      perPaket: {},
      actualTotal: 300_000_000,
      sumber: "Simulasi",
      synthetic: true,
      estimateAtRecord: { total: 310_000_000, perPaket: {} },
      context: { finishing: "menengah", location: "Yogyakarta", area: 70, floors: 1 },
    }));
    const synSummary = summarizeCalibrationReadiness(syntheticOnly, "Yogyakarta");
    expect(synSummary.t1Ready).toBe(false);
    expect(synSummary.t1Label).toBe("BELUM T1 (0/5 proyek nyata di 1 daerah)");
    expect(synSummary.syntheticRejectedCount).toBe(5);
  });

  it("impor 5 proyek realisasi non-sintetik di 1 daerah dengan sumber valid mengubah indikator kesiapan ke Siap T1 (5/5 proyek)", async () => {
    renderActuals();
    expect((await screen.findByTestId("tier-t1-status")).textContent).toBe("BELUM T1 (0/5 proyek nyata di 1 daerah)");

    // Buka panel impor massal
    fireEvent.click(screen.getByRole("button", { name: /Impor JSON\/CSV/i }));
    const textarea = await screen.findByLabelText(/Tempel JSON atau CSV realisasi/i);

    const csvPayload = [
      "nama_proyek,daerah,luas,lantai,finishing,rab_total,actual_total,sumber,aktual_struktur",
      "Rumah Sleman 01,Yogyakarta,65,1,menengah,320000000,335000000,BAST #01/2026,95000000",
      "Rumah Sleman 02,Yogyakarta,72,1,menengah,355000000,372000000,BAST #02/2026,105000000",
      "Rumah Bantul 03,Yogyakarta,90,2,menengah,460000000,485000000,Kontrak #03/2026,145000000",
      "Rumah Kota 04,Yogyakarta,54,1,standar,245000000,258000000,Rekap Nota #04/2026,72000000",
      "Rumah Wates 05,Yogyakarta,110,2,premium,620000000,648000000,BAST #05/2026,192000000",
    ].join("\n");

    fireEvent.change(textarea, { target: { value: csvPayload } });
    fireEvent.click(screen.getByRole("button", { name: /Validasi & pratinjau/i }));

    expect(await screen.findByText(/5 baris valid \(CSV\)/i)).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Impor 5 proyek realisasi/i }));
    });

    await waitFor(() => {
      expect(screen.getByTestId("tier-t1-status").textContent).toBe("Siap T1 (5/5 proyek)");
    });
    expect(screen.getByTestId("tier-t3-status").textContent).toBe("5 / 5 proyek");
    expect(screen.getByText(/5 realisasi/)).toBeTruthy();
  });

  it("ekspor JSON menghasilkan struktur realisasi-terverifikasi.json yang valid tanpa flag synthetic: true dan importer menolak synthetic: true", async () => {
    renderActuals();

    // Impor 5 proyek via JSON
    fireEvent.click(screen.getByRole("button", { name: /Impor JSON\/CSV/i }));
    const textarea = await screen.findByLabelText(/Tempel JSON atau CSV realisasi/i);
    const jsonInput = JSON.stringify({
      schemaVersion: 1,
      synthetic: false,
      projects: [1, 2, 3, 4, 5].map((i) => ({
        namaProyek: `Proyek Nyata Bandung ${i}`,
        daerah: "Bandung",
        luas: 60 + i * 10,
        lantai: i > 3 ? 2 : 1,
        finishing: "menengah",
        rabTotal: 300_000_000 + i * 25_000_000,
        actualTotal: 312_000_000 + i * 25_000_000,
        sumber: `BAST Bandung #0${i}/2026`,
        synthetic: false,
        perPaket: { struktur: 90_000_000 + i * 5_000_000 },
      })),
    });

    fireEvent.change(textarea, { target: { value: jsonInput } });
    fireEvent.click(screen.getByRole("button", { name: /Validasi & pratinjau/i }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Impor 5 proyek realisasi/i }));
    });

    await waitFor(() => {
      expect(screen.getByTestId("tier-t1-status").textContent).toBe("Siap T1 (5/5 proyek)");
    });

    // Tangkap Blob yang diunduh saat tombol Ekspor JSON diklik
    let capturedBlob: Blob | null = null;
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn((blob: Blob | MediaSource) => {
      capturedBlob = blob as Blob;
      return "blob:mock-realisasi";
    });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      const exportBtn = screen.getByRole("button", { name: /Ekspor JSON realisasi terverifikasi/i });
      expect((exportBtn as HTMLButtonElement).disabled).toBe(false);
      fireEvent.click(exportBtn);

      expect(capturedBlob).toBeTruthy();
      const exportedText = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ""));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(capturedBlob!);
      });
      const parsed = JSON.parse(exportedText) as {
        synthetic: boolean;
        isSynthetic?: boolean;
        projects: {
          daerah: string;
          lokasi: string;
          luas: number;
          lantai: number;
          finishing: string;
          rabTotal: number;
          actualTotal: number;
          sumber: string;
          synthetic: boolean;
          perPaket: Record<string, number>;
        }[];
      };

      expect(parsed.synthetic).toBe(false);
      expect(parsed.isSynthetic).not.toBe(true);
      expect(parsed.projects).toHaveLength(5);
      for (const item of parsed.projects) {
        expect(item.synthetic).toBe(false);
        expect(item.daerah).toBe("Bandung");
        expect(item.lokasi).toBe("Bandung");
        expect(item.luas).toBeGreaterThan(0);
        expect(item.lantai).toBeGreaterThanOrEqual(1);
        expect(["standar", "menengah", "premium"]).toContain(item.finishing);
        expect(item.rabTotal).toBeGreaterThan(0);
        expect(item.actualTotal).toBeGreaterThan(0);
        expect(item.sumber).toMatch(/BAST Bandung/);
      }
    } finally {
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
    }

    // Uji penolakan data sintetik oleh parser impor & builder ekspor
    const rejectedEnvelope = parseRealisasiImport(
      JSON.stringify({
        synthetic: true,
        projects: [
          {
            daerah: "Bandung",
            luas: 70,
            lantai: 1,
            finishing: "menengah",
            rabTotal: 300_000_000,
            actualTotal: 305_000_000,
            sumber: "Sintetik",
          },
        ],
      }),
      "sintetik.json",
    );
    expect(rejectedEnvelope.records).toHaveLength(0);
    expect(rejectedEnvelope.errors[0]).toMatch(/synthetic: true/i);

    const { payload: filteredOut } = buildVerifiedRealisasiPayload([
      {
        id: "syn-1",
        projectId: "ext-1",
        tanggal: "2026-12-06T00:00:00.000Z",
        perPaket: {},
        actualTotal: 300_000_000,
        sumber: "Sintetik",
        synthetic: true,
        estimateAtRecord: { total: 300_000_000, perPaket: {} },
        context: { finishing: "menengah", location: "Bandung", area: 70, floors: 1 },
      },
    ]);
    expect(filteredOut.synthetic).toBe(false);
    expect(filteredOut.projects).toHaveLength(0);
  });
});
