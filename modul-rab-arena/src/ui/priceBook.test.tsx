// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { EstimatorModule } from "../EstimatorModule";
import { projectRepository } from "../integration/repository";

async function openHargaSaya() {
  const res = render(<EstimatorModule host={{}} />);
  const fab = await screen.findByRole("button", { name: "Buka menu modul" });
  fireEvent.click(fab);
  const item = await screen.findByRole("menuitem", { name: /Harga Saya/i });
  fireEvent.click(item);
  await screen.findByText(/Harga Saya & Referensi Daerah/i);
  return res;
}

describe("Fase B — Layar Harga Saya", () => {
  beforeEach(async () => {
    await projectRepository.reset();
  });
  afterEach(() => {
    cleanup();
  });

  it("merender tabel komponen, memvalidasi selisih >±50% wajib alasan, dan mengubah total proyek saat disimpan", async () => {
    await openHargaSaya();
    const dampakBefore = await screen.findAllByText(/Rp /);
    expect(dampakBefore.length).toBeGreaterThan(0);

    // Klik ubah pada komponen pertama (T.PKJ)
    const ubahBtns = await screen.findAllByRole("button", { name: "Ubah" });
    fireEvent.click(ubahBtns[0]);

    const hargaInput = screen.getByLabelText("Harga baru T.PKJ");
    // Naik > 100% dari referensi -> wajib isi alasan
    fireEvent.change(hargaInput, { target: { value: "300000" } });
    fireEvent.click(screen.getByRole("button", { name: /Simpan/i }));
    expect((await screen.findByRole("alert")).textContent ?? "").toMatch(/50%/);

    // Isi alasan lalu simpan
    fireEvent.change(screen.getByLabelText("Alasan T.PKJ"), { target: { value: "Upah lembur lokal" } });
    fireEvent.click(screen.getByRole("button", { name: /Simpan/i }));

    await waitFor(() => {
      expect(screen.queryByRole("alert")).toBeNull();
    });
    expect((await screen.findAllByText(/Rp\s300\.000/)).length).toBeGreaterThan(0);
  }, 45_000);

  it("impor CSV memperbarui buku harga & menolak baris bersatuan tidak cocok", async () => {
    await openHargaSaya();
    fireEvent.click(screen.getByRole("button", { name: /Impor CSV/i }));

    const textarea = await screen.findByLabelText(/Tempel CSV/i);
    fireEvent.change(textarea, {
      target: {
        value: [
          "kode,lokasi,harga,satuan,catatan",
          "B.SMN,Yogyakarta,79000,sak,Toko Maju",
          "B.SMN,Yogyakarta,1500,kg,Satuan salah harus ditolak",
        ].join("\n"),
      },
    });
    fireEvent.click(screen.getByRole("button", { name: /Terapkan CSV/i }));

    expect(await screen.findByText(/1 baris berhasil diimpor\./i)).toBeTruthy();
    expect(await screen.findByText(/tidak cocok dengan satuan katalog/i)).toBeTruthy();
  }, 45_000);
});
