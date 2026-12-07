// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { EstimatorModule } from "../EstimatorModule";
import { CONSENT_TEXT_VERSION, filterActiveContributedRecords } from "../upload/consent";
import type { UploadedRabSession } from "../upload/types";

interface BoqJson {
  profitPersen?: number;
  ppnPersen?: number;
  items: Array<{
    paket: string;
    item: string;
    satuan: string;
    volume: number;
    hargaSatuan: number;
    jumlah: number;
  }>;
}

function loadRab20CsvFixture(): { csv: string; itemCount: number; subtotal: number } {
  const boqPath = path.resolve(
    __dirname,
    "../../../data/benchmark/rab-nyata/rab-20-unsrat-70-purikelapagading-minut/boq.json",
  );
  const boq = JSON.parse(fs.readFileSync(boqPath, "utf8")) as BoqJson;
  // Ambil subset representatif baris nyata dari rab-20 (termasuk item yang jelas & item yang butuh konfirmasi U9 seperti "Railing tangga")
  const picked = [
    ...boq.items.slice(0, 6),
    ...boq.items.slice(12, 20),
  ];

  const lines: string[] = [
    "No;Uraian Pekerjaan;Satuan;Volume;Harga Satuan;Jumlah Harga",
    "IV;PEKERJAAN ARSITEKTUR & FINISHING;;;;",
  ];
  let subtotal = 0;
  picked.forEach((it, idx) => {
    subtotal += it.jumlah;
    lines.push(
      `${idx + 1};${it.item};${it.satuan};${String(it.volume).replace(".", ",")};${it.hargaSatuan};${it.jumlah}`,
    );
  });
  const ppn = Math.round(subtotal * 0.11);
  const grandTotal = subtotal + ppn;
  lines.push(`;SUBTOTAL 1;;;;${subtotal}`);
  lines.push(`;PPN 11%;;;;${ppn}`);
  lines.push(`;GRAND TOTAL;;;;${grandTotal}`);

  return {
    csv: "\uFEFF" + lines.join("\r\n") + "\r\n",
    itemCount: picked.length,
    subtotal,
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("F-U1 UI: Analisa Upload RAB (Aturan U1, U9, U10)", () => {
  it("menjalankan alur 3 langkah penuh dengan baris nyata rab-20 tanpa persetujuan korpus, memfilter U9, menampilkan disclaimer U10, dan menautkan ke RabDetail", async () => {
    const saveUploadedSession = vi.fn(async () => undefined);
    const { csv, itemCount } = loadRab20CsvFixture();

    render(
      <EstimatorModule
        host={{
          currentUser: { name: "Estimator Uji" },
          saveUploadedSession,
        }}
      />,
    );

    // 1. Buka layar Analisa Upload RAB dari Home tanpa menyentuh persetujuan korpus (Aturan U1)
    const uploadCta = await screen.findByRole("button", { name: /Analisa Upload RAB/i });
    await act(async () => {
      fireEvent.click(uploadCta);
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: /Analisa Upload RAB/i }),
    ).toBeTruthy();
    expect(screen.getByText(/Mode Privat \(private_only/i)).toBeTruthy();

    // Unggah berkas CSV nyata dari rab-20 (memakai fallback parser CSV pure-TS bila host tidak menginjeksi)
    const fileInput = screen.getByLabelText(/Pilih berkas RAB/i) as HTMLInputElement;
    const file = new File([csv], "rab-20-cuplikan.csv", { type: "text/csv" });
    if (typeof file.text !== "function") {
      Object.defineProperty(file, "text", { value: async () => csv });
    }
    if (typeof file.arrayBuffer !== "function") {
      Object.defineProperty(file, "arrayBuffer", {
        value: async () => new TextEncoder().encode(csv).buffer,
      });
    }

    Object.defineProperty(fileInput, "files", {
      value: [file],
      configurable: true,
    });
    await act(async () => {
      fireEvent.change(fileInput);
    });

    await waitFor(() => {
      expect(screen.getAllByText("rab-20-cuplikan.csv").length).toBeGreaterThan(0);
      expect(screen.getByText(`${itemCount} baris item siap dipetakan ke katalog AHSP.`)).toBeTruthy();
      expect(screen.getByText(/Anti-double-counting aktif/i)).toBeTruthy();
    });

    // Atur parameter proyek Langkah 1
    fireEvent.change(screen.getByLabelText(/Lokasi \/ Kab-Kota/i), {
      target: { value: "Minahasa Utara" },
    });
    fireEvent.change(screen.getByLabelText(/Luas Bangunan/i), {
      target: { value: "70" },
    });
    fireEvent.change(screen.getByLabelText(/Jumlah Lantai/i), {
      target: { value: "2" },
    });

    // Masuk ke Langkah 2 (Aturan U1: berfungsi penuh tanpa opt-in korpus)
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: /Lanjut ke Konfirmasi Pemetaan/i }),
      );
    });

    // 2. Langkah 2 — Verifikasi filter "Perlu Konfirmasi" (Aturan U9)
    const needConfirmBtn = await screen.findByRole("button", {
      name: /Perlu Konfirmasi \(\d+\)/i,
    });
    const matchBefore = needConfirmBtn.textContent?.match(/\((\d+)\)/);
    const pendingBefore = Number(matchBefore?.[1] ?? 0);
    expect(pendingBefore).toBeGreaterThan(0);

    await act(async () => {
      fireEvent.click(needConfirmBtn);
    });

    // Pastikan baris berkeyakinan rendah/sedang/tak terpetakan tampil dengan penanda Belum dikonfirmasi
    expect(screen.getAllByText(/Belum dikonfirmasi/i).length).toBeGreaterThan(0);

    // Konfirmasi eksplisit baris pertama di daftar Perlu Konfirmasi:
    // cek bahwa opsi "Biarkan tak terpetakan (null)" tersedia & konfirmasi via dropdown
    const selects = screen.getAllByLabelText(/Konfirmasi pemetaan baris/i) as HTMLSelectElement[];
    expect(selects.length).toBeGreaterThan(0);
    const firstSelect = selects[0];
    expect(within(firstSelect).getByRole("option", { name: /Biarkan tak terpetakan \(null\)/i })).toBeTruthy();

    await act(async () => {
      fireEvent.change(firstSelect, { target: { value: "__NULL__" } });
    });

    await waitFor(() => {
      const btnAfter = screen.getByRole("button", {
        name: /Perlu Konfirmasi \(\d+\)/i,
      });
      const countAfter = Number(btnAfter.textContent?.match(/\((\d+)\)/)?.[1] ?? 0);
      expect(countAfter).toBe(pendingBefore - 1);
    });

    // 3. Langkah 3 — Generate Engine & Analisa Selisih (Aturan U10)
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: /Generate Engine & Analisa Selisih/i }),
      );
    });

    const disclaimerBanner = await screen.findByTestId("u10-honest-disclaimer");
    expect(disclaimerBanner.textContent).toMatch(/BUKAN bukti RAB pengguna salah/i);
    expect(disclaimerBanner.textContent).toMatch(/76,54/);
    expect(disclaimerBanner.textContent).toMatch(/INDIKATIF/);
    expect(disclaimerBanner.textContent).toMatch(/BELUM T1/);

    // Pastikan tidak ada klaim akurasi berlebih
    expect(disclaimerBanner.textContent).not.toMatch(/AKURAT 100%|PASTI BENAR/i);

    // Pastikan tabel selisih paket, item terkonfirmasi, & item hilang dua arah tampil
    expect(screen.getByText(/Selisih per Paket Pekerjaan/i)).toBeTruthy();
    expect(screen.getByText(/Ada di RAB User, tidak di Engine/i)).toBeTruthy();
    expect(screen.getByText(/Ada di Engine, tidak di RAB User/i)).toBeTruthy();
    expect(screen.getByText(/Outlier Harga Satuan/i)).toBeTruthy();

    // 4. Tautkan ke proyek baru & buka Detail RAB pada tab "Analisa Upload"
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", {
          name: /Buat\/Tautkan ke Proyek & Buka Analisa di Detail RAB/i,
        }),
      );
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: /RAB lengkap/i }),
    ).toBeTruthy();

    const analisaTab = screen.getByRole("button", { name: "Analisa Upload" });
    await act(async () => {
      fireEvent.click(analisaTab);
    });

    const detailAnalisaSection = document.getElementById("rab-analisa-upload");
    expect(detailAnalisaSection).toBeTruthy();
    expect(
      within(detailAnalisaSection as HTMLElement).getByTestId("u10-honest-disclaimer"),
    ).toBeTruthy();
    expect(saveUploadedSession).toHaveBeenCalled();
  }, 40_000);

  it("menampilkan tombol 'Unggah & Bandingkan RAB' di RabDetail bila belum ada upload tertaut, dan mendukung konfirmasi eksplisit workItemId di Langkah 2", async () => {
    render(<EstimatorModule host={{ currentUser: { name: "Estimator Uji 2" } }} />);

    // Buka proyek contoh pertama dan masuk ke RabDetail
    const projectBtns = await screen.findAllByRole("button", { name: /^Buka Rumah/i });
    await act(async () => {
      fireEvent.click(projectBtns[0]);
    });
    const detailBtn = await screen.findByRole("button", { name: /RAB lengkap/i });
    await act(async () => {
      fireEvent.click(detailBtn);
    });

    const analisaSection = document.getElementById("rab-analisa-upload");
    expect(analisaSection).toBeTruthy();
    const ctaInDetail = within(analisaSection as HTMLElement).getByRole("button", {
      name: /Unggah & Bandingkan RAB/i,
    });
    await act(async () => {
      fireEvent.click(ctaInDetail);
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: /Analisa Upload RAB/i }),
    ).toBeTruthy();

    // Unggah CSV berisi 1 item ambigu yang butuh konfirmasi eksplisit ke workItemId
    const csvSample = [
      "No;Uraian Pekerjaan;Satuan;Volume;Harga Satuan;Jumlah Harga",
      "1;Pekerjaan pagar keliling halaman;m2;30;250000;7500000",
      ";GRAND TOTAL;;;;7500000",
    ].join("\r\n");
    const fileInput = screen.getByLabelText(/Pilih berkas RAB/i) as HTMLInputElement;
    const file = new File([csvSample], "uji-konfirmasi.csv", { type: "text/csv" });
    Object.defineProperty(file, "text", { value: async () => csvSample });
    Object.defineProperty(file, "arrayBuffer", {
      value: async () => new TextEncoder().encode(csvSample).buffer,
    });
    Object.defineProperty(fileInput, "files", { value: [file], configurable: true });

    await act(async () => {
      fireEvent.change(fileInput);
    });
    await screen.findByText("1 baris item siap dipetakan ke katalog AHSP.");

    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: /Lanjut ke Konfirmasi Pemetaan/i }),
      );
    });

    const needBtn = await screen.findByRole("button", { name: /Perlu Konfirmasi \(1\)/i });
    await act(async () => {
      fireEvent.click(needBtn);
    });

    const select = screen.getByLabelText(/Konfirmasi pemetaan baris/i) as HTMLSelectElement;
    await act(async () => {
      fireEvent.change(select, { target: { value: "dinding.pasangan" } });
    });

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Perlu Konfirmasi \(0\)/i }),
      ).toBeTruthy();
    });
  }, 40_000);

  it("Fase U4: menampilkan penanda hukum U8, pratinjau bebas PII sintetis, konfirmasi kandidat opt-in, pencabutan seketika, dan hapus berkas asli", async () => {
    const savedSessions: UploadedRabSession[] = [];
    const saveUploadedSession = vi.fn(async (s: UploadedRabSession) => {
      savedSessions.push(s);
    });
    const deleteUploadedRawFile = vi.fn(async () => undefined);

    const piiCsv = [
      "No;Uraian Pekerjaan;Satuan;Volume;Harga Satuan;Jumlah Harga",
      "I;Kontraktor PT Contoh Jaya - Pemilik Ir. Budi Santoso - SPK/099/2026 - WA 081234567890 - budi@contoh.id;;;;",
      "1;Pasangan dinding bata ringan untuk Ir. Budi Santoso (PT Contoh Jaya, 081234567890, budi@contoh.id, SPK/099/2026);m2;140;180000;25200000",
      "2;Plesteran dinding camp. 1:5 di Jl. Anggrek No. 12 RT 03/RW 04 Cibinong Kab. Bogor 16914;m2;280;95000;26600000",
      "3;Beton sloof kolom ring balok K225;m3;12;4200000;50400000",
      "4;Pemasangan rangka atap baja ringan & genteng;m2;95;340000;32300000",
      "5;Pemasangan keramik lantai 60x60;m2;70;260000;18200000",
      ";SUBTOTAL 1;;;;152700000",
      ";GRAND TOTAL;;;;152700000",
    ].join("\r\n");

    render(
      <EstimatorModule
        host={{
          currentUser: { name: "Budi", email: "pemilik@uji.id" },
          saveUploadedSession,
          deleteUploadedRawFile,
        }}
      />,
    );

    const uploadCta = await screen.findByRole("button", { name: /Analisa Upload RAB/i });
    await act(async () => {
      fireEvent.click(uploadCta);
    });

    const fileInput = await screen.findByLabelText(/Pilih berkas RAB/i) as HTMLInputElement;
    const file = new File([piiCsv], "rab-budi-pii.csv", { type: "text/csv" });
    Object.defineProperty(file, "text", { value: async () => piiCsv });
    Object.defineProperty(file, "arrayBuffer", {
      value: async () => new TextEncoder().encode(piiCsv).buffer,
    });
    Object.defineProperty(fileInput, "files", { value: [file], configurable: true });

    await act(async () => {
      fireEvent.change(fileInput);
    });
    await screen.findByText("5 baris item siap dipetakan ke katalog AHSP.");

    fireEvent.change(screen.getByLabelText(/Nama Proyek/i), {
      target: { value: "Proyek Rumah Ir. Budi Santoso" },
    });
    fireEvent.change(screen.getByLabelText(/Lokasi \/ Kab-Kota/i), {
      target: { value: "Jl. Anggrek No. 12 RT 03/RW 04 Cibinong, Kab. Bogor 16914" },
    });
    fireEvent.change(screen.getByLabelText(/Luas Bangunan/i), {
      target: { value: "70" },
    });

    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: /Lanjut ke Konfirmasi Pemetaan/i }),
      );
    });

    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: /Generate Engine & Analisa Selisih/i }),
      );
    });

    const corpusPanel = await screen.findByTestId("u4-corpus-panel");
    const panel = within(corpusPanel);

    // 1. Penanda hukum U8 & bawaan belum opt-in (private_only)
    expect(panel.getByTestId("u4-legal-review-banner").textContent).toMatch(/WAJIB DITINJAU PIHAK HUKUM/);
    expect(panel.getByTestId("u4-legal-status-badge").textContent).toBe("DRAFT_BELUM_DITINJAU_HUKUM");
    const privateRadio = panel.getByDisplayValue("private_only") as HTMLInputElement;
    expect(privateRadio.checked).toBe(true);
    const optInCheckbox = panel.getByLabelText(/Saya menyetujui secara sukarela/i) as HTMLInputElement;
    expect(optInCheckbox.checked).toBe(false);

    const confirmBtn = panel.getByRole("button", {
      name: /Konfirmasi Persetujuan Kontribusi Korpus/i,
    }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);

    // 2. Pilih internal_calibration & buka pratinjau data persis -> wajib bebas PII sintetis (leakCount = 0)
    const internalRadio = panel.getByDisplayValue("internal_calibration") as HTMLInputElement;
    await act(async () => {
      fireEvent.click(internalRadio);
    });
    await act(async () => {
      fireEvent.click(panel.getByRole("button", { name: /Lihat Pratinjau Data Persis/i }));
    });

    const previewEl = await panel.findByTestId("u4-consent-preview");
    expect(within(previewEl).getByTestId("u4-leak-count-badge").textContent).toMatch(/0/);
    const jsonText = within(previewEl).getByTestId("u4-consent-preview-json").textContent ?? "";
    expect(jsonText).toContain("Bogor");
    expect(jsonText).not.toContain("Budi Santoso");
    expect(jsonText).not.toContain("PT Contoh Jaya");
    expect(jsonText).not.toContain("Jl. Anggrek");
    expect(jsonText).not.toContain("081234567890");
    expect(jsonText).not.toContain("budi@contoh.id");
    expect(jsonText).not.toContain("SPK/099/2026");

    // 3. Centang opt-in & konfirmasi pratinjau -> lewat validasi U5 otomatis (bukan "aktif" langsung)
    const previewCheckbox = panel.getByLabelText(/Saya telah memeriksa pratinjau data persis/i) as HTMLInputElement;
    expect(previewCheckbox.checked).toBe(false);
    await act(async () => {
      fireEvent.click(optInCheckbox);
      fireEvent.click(previewCheckbox);
    });
    expect(confirmBtn.disabled).toBe(false);

    await act(async () => {
      fireEvent.click(confirmBtn);
    });

    await waitFor(() => {
      expect(panel.getByTestId("u4-session-status").textContent).toMatch(/^Status: (tervalidasi|ditolak)$/);
    });
    expect(panel.getByTestId("u5-candidate-summary").textContent).not.toContain("Gagal");
    expect(panel.getByTestId("u4-session-status").textContent).toBe("Status: tervalidasi");
    const activeCard = panel.getByTestId("u4-active-consent-card");
    expect(activeCard.textContent).toContain(CONSENT_TEXT_VERSION);
    expect(activeCard.textContent).toContain("internal_calibration");
    expect(panel.getByTestId("u5-assigned-split").textContent).toMatch(/^(kalibrasi|uji)$/);
    const afterGrant = savedSessions[savedSessions.length - 1];
    expect(afterGrant.status).toBe("tervalidasi");
    expect(afterGrant.status).not.toBe("aktif");
    expect(afterGrant.candidate?.assignedSplit).toMatch(/^(kalibrasi|uji)$/);
    expect(afterGrant.consent?.optedIn).toBe(true);
    expect(afterGrant.consent?.consentedAt).toBeTruthy();
    expect(filterActiveContributedRecords([afterGrant])).toHaveLength(1);

    // 4. Klik "Cabut Persetujuan Sekarang" -> status langsung "dicabut" & keluar dari filterActiveContributedRecords
    await act(async () => {
      fireEvent.click(panel.getByRole("button", { name: /Cabut Persetujuan Sekarang/i }));
    });
    await waitFor(() => {
      expect(panel.getByTestId("u4-session-status").textContent).toBe("Status: dicabut");
    });
    const afterRevoke = savedSessions[savedSessions.length - 1];
    expect(afterRevoke.status).toBe("dicabut");
    expect(afterRevoke.consent?.revokedAt).toBeTruthy();
    expect(filterActiveContributedRecords([afterRevoke])).toHaveLength(0);

    // 5. Klik "Hapus Berkas Asli" -> menandai rawDeletedAt
    await act(async () => {
      fireEvent.click(panel.getByRole("button", { name: /Hapus Berkas Asli/i }));
    });
    await waitFor(() => {
      expect(panel.getByTestId("u4-raw-deleted-badge")).toBeTruthy();
    });
    expect(deleteUploadedRawFile).toHaveBeenCalledTimes(1);
    const afterDelete = savedSessions[savedSessions.length - 1];
    expect(afterDelete.rawDeletedAt).toBeTruthy();
  }, 40_000);
});
