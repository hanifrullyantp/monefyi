// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { EstimatorModule } from "../EstimatorModule";
import type { UploadedRabSession } from "../upload/types";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function openModerationViaMenu() {
  const menuBtn = await screen.findByRole("button", { name: /Buka menu modul/i });
  await act(async () => {
    fireEvent.click(menuBtn);
  });
  const modItem = await screen.findByRole("menuitem", { name: /Moderasi Korpus/i });
  await act(async () => {
    fireEvent.click(modItem);
  });
}

async function submitUploadToCandidate(opts: {
  csv: string;
  fileName: string;
  location: string;
  area: string;
  expectedItemText: string;
}) {
  if (!screen.queryByLabelText(/Pilih berkas RAB/i)) {
    const uploadCta = await screen.findByRole("button", { name: /Analisa Upload RAB/i });
    await act(async () => {
      fireEvent.click(uploadCta);
    });
  }

  const fileInput = (await screen.findByLabelText(/Pilih berkas RAB/i)) as HTMLInputElement;
  const file = new File([opts.csv], opts.fileName, { type: "text/csv" });
  Object.defineProperty(file, "text", { value: async () => opts.csv });
  Object.defineProperty(file, "arrayBuffer", {
    value: async () => new TextEncoder().encode(opts.csv).buffer,
  });
  Object.defineProperty(fileInput, "files", { value: [file], configurable: true });

  await act(async () => {
    fireEvent.change(fileInput);
  });
  await screen.findByText(opts.expectedItemText);

  fireEvent.change(screen.getByLabelText(/Lokasi \/ Kab-Kota/i), {
    target: { value: opts.location },
  });
  fireEvent.change(screen.getByLabelText(/Luas Bangunan/i), {
    target: { value: opts.area },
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

  await act(async () => {
    fireEvent.click(panel.getByDisplayValue("internal_calibration"));
  });
  await act(async () => {
    fireEvent.click(panel.getByRole("button", { name: /Lihat Pratinjau Data Persis/i }));
  });
  await panel.findByTestId("u4-consent-preview");

  const optInCheckbox = panel.getByLabelText(/Saya menyetujui secara sukarela/i);
  const previewCheckbox = panel.getByLabelText(/Saya telah memeriksa pratinjau data persis/i);
  await act(async () => {
    fireEvent.click(optInCheckbox);
    fireEvent.click(previewCheckbox);
  });

  await act(async () => {
    fireEvent.click(
      panel.getByRole("button", { name: /Konfirmasi Persetujuan Kontribusi Korpus/i }),
    );
  });

  await waitFor(() => {
    expect(panel.getByTestId("u4-session-status").textContent).toMatch(
      /^Status: (tervalidasi|ditolak)$/,
    );
  });

  return panel.getByTestId("u4-session-status").textContent ?? "";
}

const INELIGIBLE_PII_CSV = [
  "No;Uraian Pekerjaan;Satuan;Volume;Harga Satuan;Jumlah Harga",
  "I;Pemilik Ir. Budi Santoso - WA 081234567890 - budi@contoh.id;;;;",
  "1;Pasangan dinding bata ringan untuk Ir. Budi Santoso;m2;80;160000;12800000",
  "2;Plesteran dinding camp. 1:5;m2;160;50000;8000000",
  ";GRAND TOTAL;;;;20800000",
].join("\r\n");

function buildValidCsv(multiplier = 1): string {
  const items = [
    ["1", "Galian tanah pondasi", "m3", 30, 120000 * multiplier],
    ["2", "Pasangan pondasi batu kali", "m3", 28, 950000 * multiplier],
    ["3", "Beton sloof kolom ring balok K225", "m3", 12, 4200000 * multiplier],
    ["4", "Pasangan dinding bata ringan", "m2", 140, 180000 * multiplier],
    ["5", "Plesteran dan acian dinding", "m2", 280, 95000 * multiplier],
    ["6", "Pemasangan keramik lantai 60x60", "m2", 70, 260000 * multiplier],
    ["7", "Pemasangan rangka atap baja ringan & genteng", "m2", 95, 340000 * multiplier],
    ["8", "Pengecatan dinding interior dan eksterior", "m2", 280, 55000 * multiplier],
  ] as const;

  let subtotal = 0;
  const lines = [
    "No;Uraian Pekerjaan;Satuan;Volume;Harga Satuan;Jumlah Harga",
    "I;PEKERJAAN STRUKTUR & ARSITEKTUR;;;;",
  ];
  for (const [no, uraian, satuan, vol, hs] of items) {
    const roundedHs = Math.round(hs);
    const jumlah = Math.round(vol * roundedHs);
    subtotal += jumlah;
    lines.push(`${no};${uraian};${satuan};${vol};${roundedHs};${jumlah}`);
  }
  lines.push(`;SUBTOTAL 1;;;;${subtotal}`);
  lines.push(`;GRAND TOTAL;;;;${subtotal}`);
  return lines.join("\r\n");
}

describe("F-U2 Fase U5 UI: Moderasi Korpus Admin, Validasi & Pencabutan", () => {
  it("menolak akses non-admin secara eksplisit (fail-closed) ketika isSuperAdmin=false atau tidak disetel", async () => {
    render(
      <EstimatorModule
        host={{
          currentUser: { name: "Pengguna Biasa", email: "user@froyek.com" },
          isSuperAdmin: false,
        }}
      />,
    );

    await openModerationViaMenu();
    const denied = await screen.findByTestId("moderation-access-denied");
    expect(denied.textContent).toContain("Akses ditolak: hanya Super Admin");
    expect(screen.queryByTestId("corpus-moderation-screen")).toBeNull();
    expect(screen.queryByTestId("moderation-queue")).toBeNull();
  });

  it("menonaktifkan tombol setujui pada kandidat tidak memenuhi syarat (ditolak), menyembunyikan PII, dan mewajibkan catatan >=5 karakter untuk penolakan", async () => {
    const savedSessions: UploadedRabSession[] = [];

    render(
      <EstimatorModule
        host={{
          currentUser: { name: "Super Admin", email: "admin@froyek.com" },
          isSuperAdmin: true,
          saveUploadedSession: async (s) => {
            savedSessions.push(s);
          },
        }}
      />,
    );

    const statusText = await submitUploadToCandidate({
      csv: INELIGIBLE_PII_CSV,
      fileName: "rahasia-budi-081234567890.csv",
      location: "Jl. Anggrek No. 12 Cibinong Kab. Bogor",
      area: "70",
      expectedItemText: "2 baris item siap dipetakan ke katalog AHSP.",
    });
    expect(statusText).toBe("Status: ditolak");

    const candidateId = savedSessions[savedSessions.length - 1].candidate!.id;

    // Uji juga valid candidate agar tombol "Tolak" aktif & menguji validasi catatan < 5 karakter
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Kembali ke Konfirmasi Pemetaan/i }));
    });
    await openModerationViaMenu();

    const modScreen = await screen.findByTestId("corpus-moderation-screen");
    const mod = within(modScreen);

    // Zero PII & tanpa nama berkas asli pada layar moderasi
    expect(modScreen.textContent).not.toContain("Budi Santoso");
    expect(modScreen.textContent).not.toContain("081234567890");
    expect(modScreen.textContent).not.toContain("budi@contoh.id");
    expect(modScreen.textContent).not.toContain("rahasia-budi");

    // Split bersifat read-only
    expect(mod.getByTestId(`candidate-split-${candidateId}`).textContent).toMatch(
      /Split \(terkunci\): (kalibrasi|uji)/,
    );
    expect(mod.queryByLabelText(/Ubah split/i)).toBeNull();

    // Tombol setujui dinonaktifkan untuk kandidat tidak eligible / ditolak
    const approveBtn = mod.getByTestId(`mod-approve-${candidateId}`) as HTMLButtonElement;
    expect(approveBtn.disabled).toBe(true);
  }, 30000);

  it("menyetujui kandidat tervalidasi menjadi aktif (activeCount=1 + audit log), menolak kandidat lain dengan catatan >=5 karakter, dan mencabut persetujuan menghapus dari korpus aktif", async () => {
    const savedSessions: UploadedRabSession[] = [];

    render(
      <EstimatorModule
        host={{
          currentUser: { name: "Super Admin", email: "admin@froyek.com" },
          isSuperAdmin: true,
          saveUploadedSession: async (s) => {
            savedSessions.push(s);
          },
        }}
      />,
    );

    // Kandidat 1 (valid -> tervalidasi)
    const status1 = await submitUploadToCandidate({
      csv: buildValidCsv(1),
      fileName: "bogor-valid-1.csv",
      location: "Bogor",
      area: "70",
      expectedItemText: "8 baris item siap dipetakan ke katalog AHSP.",
    });
    expect(status1).toBe("Status: tervalidasi");
    const candidate1 = savedSessions[savedSessions.length - 1].candidate!;
    expect(candidate1.validation.eligible).toBe(true);

    // Masuk ke Moderasi Korpus
    await openModerationViaMenu();
    const modScreen = await screen.findByTestId("corpus-moderation-screen");
    const mod = within(modScreen);

    expect(mod.getByTestId("coverage-active-count").textContent).toBe("0");

    // Uji penolakan butuh catatan >= 5 karakter sebelum disetujui
    const noteInput1 = mod.getByTestId(`mod-note-${candidate1.id}`) as HTMLInputElement;
    fireEvent.change(noteInput1, { target: { value: "abc" } });
    await act(async () => {
      fireEvent.click(mod.getByTestId(`mod-reject-${candidate1.id}`));
    });
    expect(mod.getByTestId("moderation-error").textContent).toContain("minimal 5 karakter");
    expect(mod.getByTestId(`candidate-status-${candidate1.id}`).textContent).toBe("tervalidasi");

    // Setujui Kandidat 1 ke Korpus Aktif
    fireEvent.change(noteInput1, {
      target: { value: "Item lengkap dan biaya per m2 wajar untuk Bogor" },
    });
    await act(async () => {
      fireEvent.click(mod.getByTestId(`mod-approve-${candidate1.id}`));
    });

    await waitFor(() => {
      expect(mod.getByTestId("coverage-active-count").textContent).toBe("1");
    });
    expect(mod.getByTestId(`candidate-status-${candidate1.id}`).textContent).toBe("aktif");
    expect(mod.getByTestId("moderation-audit-log").textContent).toContain("activated");

    // Kandidat 2 (valid -> ditolak admin dengan catatan >= 5 karakter)
    const menuBtn2 = await screen.findByRole("button", { name: /Buka menu modul/i });
    await act(async () => {
      fireEvent.click(menuBtn2);
    });
    await act(async () => {
      fireEvent.click(await screen.findByRole("menuitem", { name: /Analisa Upload RAB/i }));
    });

    const status2 = await submitUploadToCandidate({
      csv: buildValidCsv(1.35),
      fileName: "semarang-valid-2.csv",
      location: "Semarang",
      area: "85",
      expectedItemText: "8 baris item siap dipetakan ke katalog AHSP.",
    });
    expect(status2).toBe("Status: tervalidasi");
    const candidate2 = savedSessions[savedSessions.length - 1].candidate!;

    await openModerationViaMenu();
    const modScreen2 = await screen.findByTestId("corpus-moderation-screen");
    const mod2 = within(modScreen2);
    const noteInput2 = mod2.getByTestId(`mod-note-${candidate2.id}`) as HTMLInputElement;
    fireEvent.change(noteInput2, {
      target: { value: "Perlu klarifikasi ulang spesifikasi atap" },
    });
    await act(async () => {
      fireEvent.click(mod2.getByTestId(`mod-reject-${candidate2.id}`));
    });
    await waitFor(() => {
      expect(mod2.getByTestId(`candidate-status-${candidate2.id}`).textContent).toBe("ditolak");
    });
    expect(mod2.getByTestId("moderation-audit-log").textContent).toContain("rejected");
    expect(mod2.getByTestId("coverage-active-count").textContent).toBe("1");

    // Pencabutan Persetujuan pada Kandidat 1 -> langsung keluar dari korpus aktif
    const menuBtn3 = await screen.findByRole("button", { name: /Buka menu modul/i });
    await act(async () => {
      fireEvent.click(menuBtn3);
    });
    await act(async () => {
      fireEvent.click(await screen.findByRole("menuitem", { name: /Analisa Upload RAB/i }));
    });
    // Buka sesi bogor-valid-1.csv dari daftar Riwayat Unggahan Lokal
    const bogorText = await screen.findByText("bogor-valid-1.csv");
    const bogorRow = bogorText.closest("div")?.parentElement as HTMLElement;
    await act(async () => {
      fireEvent.click(within(bogorRow).getByRole("button", { name: /Buka Sesi/i }));
    });

    const panel3 = within(await screen.findByTestId("u4-corpus-panel"));
    await act(async () => {
      fireEvent.click(panel3.getByRole("button", { name: /Cabut Persetujuan Sekarang/i }));
    });
    await waitFor(() => {
      expect(panel3.getByTestId("u4-session-status").textContent).toBe("Status: dicabut");
    });

    await openModerationViaMenu();
    const modScreen3 = await screen.findByTestId("corpus-moderation-screen");
    expect(within(modScreen3).getByTestId("coverage-active-count").textContent).toBe("0");
    expect(within(modScreen3).getByTestId(`candidate-status-${candidate1.id}`).textContent).toBe(
      "dicabut",
    );
    expect(within(modScreen3).getByTestId("moderation-audit-log").textContent).toContain(
      "consent_revoked",
    );
  }, 30000);
});
