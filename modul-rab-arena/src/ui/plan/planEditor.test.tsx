// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { EstimatorProvider, useEstimator } from "../context";
import { ProjectScreen } from "../screens/Project";
import { RabDetailScreen } from "../screens/RabDetail";
import { boundingBox } from "../../geometry/polygon";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function InlinePlanHarness({ showRabDetail = false }: { showRabDetail?: boolean }) {
  const { projects, navigate, route } = useEstimator();
  const project = projects[0];
  if (!project) return null;
  if (route.name === "rab" || showRabDetail) {
    return <RabDetailScreen project={project} />;
  }
  return (
    <div>
      <button type="button" onClick={() => navigate({ name: "rab", projectId: project.id })}>
        Ke RAB Detail
      </button>
      <ProjectScreen project={project} />
    </div>
  );
}

async function openDenahTab() {
  await screen.findByRole("heading", { level: 2, name: /Rp/ }, { timeout: 5000 });
  const tablist = await screen.findByRole("tablist", { name: "Tampilan model" });
  const denahTab = within(tablist).getAllByRole("tab")[1];
  fireEvent.click(denahTab);
  const canvas = await screen.findByRole("application", { name: /Denah lantai/i });
  canvas.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 600, height: 380, right: 600, bottom: 380, x: 0, y: 0, toJSON: () => {} }) as DOMRect;
  return { tablist, denahTab, canvas };
}

function parseRupiah(text: string | null | undefined): number {
  return Number((text ?? "").replace(/[^\d]/g, ""));
}

describe("Fase 2: Editor Denah Inline & Dampak RAB Real-time", () => {
  it("1. drag ruang inline dengan fireEvent.pointerDown/Move/Up mengubah posisi ruang tanpa menggeser kanvas", async () => {
    render(
      <EstimatorProvider host={{}}>
        <InlinePlanHarness />
      </EstimatorProvider>,
    );

    const { canvas } = await openDenahTab();
    const vbBefore = canvas.getAttribute("viewBox");

    const rooms = canvas.querySelectorAll("g.room-focusable[role='button']");
    expect(rooms.length).toBeGreaterThan(1);
    const roomEl = rooms[0] as SVGGElement;
    const roomName = (roomEl.getAttribute("aria-label") || "").split(",")[0];
    const polyBefore = roomEl.querySelector("polygon")?.getAttribute("points");

    fireEvent.pointerDown(roomEl, { clientX: 120, clientY: 100, button: 0, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 380, clientY: 240, button: 0, pointerId: 1 });
    fireEvent.pointerUp(canvas, { clientX: 380, clientY: 240, button: 0, pointerId: 1 });

    expect(canvas.getAttribute("viewBox")).toBe(vbBefore);
    const movedRoom = Array.from(canvas.querySelectorAll("g.room-focusable[role='button']")).find((el) =>
      (el.getAttribute("aria-label") || "").startsWith(`${roomName},`),
    );
    const polyAfter = movedRoom?.querySelector("polygon")?.getAttribute("points");
    expect(polyAfter).toBeTruthy();
    expect(polyAfter).not.toBe(polyBefore);
  }, 30000);

  it("2. resize mengubah total RAB dan delta material pada chip inline, dan 3. undo mengembalikan ke semula", async () => {
    render(
      <EstimatorProvider host={{}}>
        <InlinePlanHarness />
      </EstimatorProvider>,
    );

    const { canvas } = await openDenahTab();
    const chip = await screen.findByTestId("plan-rab-chip");
    await waitFor(() => expect(chip.textContent).toMatch(/Total Rp\s*[\d.]+/));
    const initialTotal = parseRupiah(chip.textContent?.match(/Total\s+(Rp\s*[\d.]+)/)?.[1]);
    expect(initialTotal).toBeGreaterThan(0);

    // Pilih ruangan Kamar mandi (atau ruang basah) agar resize sisi pasti mengubah item material & total RAB
    const roomEls = Array.from(canvas.querySelectorAll("g.room-focusable[role='button']"));
    const targetRoomEl =
      roomEls.find((el) => /kamar mandi/i.test(el.getAttribute("aria-label") ?? "")) ?? roomEls[0];
    const targetLabel = (targetRoomEl.getAttribute("aria-label") || "").split(",")[0];
    const polyBefore = targetRoomEl.querySelector("polygon")?.getAttribute("points") ?? "";
    const pts = polyBefore
      .trim()
      .split(/\s+/)
      .map((pair) => {
        const [x, y] = pair.split(",").map(Number);
        return { x, y };
      });
    const rb = boundingBox(pts);

    // Klik ruangan untuk memunculkan handle sisi
    fireEvent.click(targetRoomEl);

    // Pilih sisi interior (kiri/atas/kanan/bawah) yang bisa digeser menjauhi pusat agar luas berubah signifikan
    const handleKiri = canvas.querySelector('[data-handle="kiri"]') as SVGGElement | null;
    const handleKanan = canvas.querySelector('[data-handle="kanan"]') as SVGGElement | null;
    const handleAtas = canvas.querySelector('[data-handle="atas"]') as SVGGElement | null;
    const handleBawah = canvas.querySelector('[data-handle="bawah"]') as SVGGElement | null;

    // Coba tarik sisi yang tidak berada di tepi luar (atau tarik ke arah dalam/luar)
    const useLeft = rb.x > 0.2;
    const handle = useLeft ? handleKiri : rb.x + rb.w < 5.8 ? handleKanan : rb.y > 0.2 ? handleAtas : handleBawah;
    expect(handle).toBeTruthy();

    const dxPx = useLeft ? -110 : handle === handleKanan ? 110 : 0;
    const dyPx = handle === handleAtas ? -90 : handle === handleBawah ? 90 : 0;

    fireEvent.pointerDown(handle!, { clientX: 250, clientY: 180, button: 0, pointerId: 2 });
    fireEvent.pointerMove(canvas, { clientX: 250 + dxPx, clientY: 180 + dyPx, button: 0, pointerId: 2 });
    fireEvent.pointerUp(canvas, { clientX: 250 + dxPx, clientY: 180 + dyPx, button: 0, pointerId: 2 });

    // Tunggu debounce 200ms engine RAB
    await waitFor(
      () => {
        const nextTotal = parseRupiah(chip.textContent?.match(/Total\s+(Rp\s*[\d.]+)/)?.[1]);
        expect(nextTotal).not.toBe(initialTotal);
      },
      { timeout: 4000 },
    );

    const deltaEl = screen.getByTestId("plan-rab-delta");
    expect(deltaEl.textContent).not.toBe("Δ Rp 0");

    const deltasBox = screen.getByTestId("plan-material-deltas");
    expect(deltasBox.children.length).toBeGreaterThanOrEqual(3);
    expect(deltasBox.children.length).toBeLessThanOrEqual(5);
    expect(deltasBox.textContent).toMatch(/[+\−]/);

    // 3. Undo mengembalikan angka total RAB & posisi ruang ke semula
    const undoBtn = screen.getByRole("button", { name: "Undo (Ctrl+Z)" });
    await act(async () => {
      fireEvent.click(undoBtn);
    });

    await waitFor(
      () => {
        const restoredTotal = parseRupiah(chip.textContent?.match(/Total\s+(Rp\s*[\d.]+)/)?.[1]);
        expect(restoredTotal).toBe(initialTotal);
        expect(screen.getByTestId("plan-rab-delta").textContent).toBe("Δ Rp 0");
      },
      { timeout: 4000 },
    );

    const restoredRoom = Array.from(canvas.querySelectorAll("g.room-focusable[role='button']")).find((el) =>
      (el.getAttribute("aria-label") || "").startsWith(`${targetLabel},`),
    );
    expect(restoredRoom?.querySelector("polygon")?.getAttribute("points")).toBe(polyBefore);
  }, 30000);

  it("4. setelah klik Terapkan, total chip identik dengan total yang dirender RabDetail", async () => {
    render(
      <EstimatorProvider host={{}}>
        <InlinePlanHarness />
      </EstimatorProvider>,
    );

    const { canvas } = await openDenahTab();
    const chip = await screen.findByTestId("plan-rab-chip");
    await waitFor(() => expect(chip.textContent).toMatch(/Total Rp\s*[\d.]+/));
    const initialTotal = parseRupiah(chip.textContent?.match(/Total\s+(Rp\s*[\d.]+)/)?.[1]);

    // Tambah pintu lewat mode bukaan agar jumlah_pintu & luas_dinding_bersih berubah jelas
    fireEvent.click(screen.getByRole("button", { name: "Pasang pintu atau jendela" }));
    const wallTargets = canvas.querySelectorAll('g[data-layer="opening-targets"] line[role="button"]');
    expect(wallTargets.length).toBeGreaterThan(0);
    fireEvent.click(wallTargets[0]);

    let draftTotalAfterEdit = initialTotal;
    await waitFor(
      () => {
        draftTotalAfterEdit = parseRupiah(chip.textContent?.match(/Total\s+(Rp\s*[\d.]+)/)?.[1]);
        expect(draftTotalAfterEdit).not.toBe(initialTotal);
      },
      { timeout: 4000 },
    );

    // Klik Terapkan
    const applyBtn = screen.getByRole("button", { name: /^Terapkan$/i });
    await act(async () => {
      fireEvent.click(applyBtn);
    });

    // Navigasi ke RabDetail pada context proyek yang sama
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Ke RAB Detail" }));
    });

    await screen.findByRole("heading", { level: 1, name: /RAB lengkap/i });
    const summarySection = document.getElementById("rab-ringkasan");
    expect(summarySection).toBeTruthy();
    const row = within(summarySection!).getByText("Total dibayar pembeli").closest("div");
    const rabDetailTotal = parseRupiah(row?.querySelector("dd")?.textContent);
    expect(rabDetailTotal).toBe(draftTotalAfterEdit);
  }, 30000);

  it("5. pindah tab saat draft kotor memicu dialog konfirmasi in-app (bukan window.confirm)", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockImplementation(() => true);

    render(
      <EstimatorProvider host={{}}>
        <InlinePlanHarness />
      </EstimatorProvider>,
    );

    const { tablist, denahTab, canvas } = await openDenahTab();

    // Buat perubahan draft (pasang bukaan atau tambah ruang)
    fireEvent.click(screen.getByRole("button", { name: "Pasang pintu atau jendela" }));
    const wallTargets = canvas.querySelectorAll('g[data-layer="opening-targets"] line[role="button"]');
    fireEvent.click(wallTargets[0]);

    expect(await screen.findByRole("button", { name: /^Terapkan$/i })).toBeTruthy();

    // Klik tab 3D saat draft kotor
    const tab3d = within(tablist).getAllByRole("tab")[0];
    fireEvent.click(tab3d);

    // Dialog konfirmasi in-app muncul, window.confirm TIDAK dipanggil, tab masih di Denah
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Perubahan denah belum diterapkan/i)).toBeTruthy();
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(denahTab.getAttribute("aria-selected")).toBe("true");

    // Klik "Kembali edit" tetap berada di tab Denah
    fireEvent.click(within(dialog).getByRole("button", { name: "Kembali edit" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(denahTab.getAttribute("aria-selected")).toBe("true");

    // Klik tab Potongan -> pilih "Buang perubahan" -> berpindah ke tab Potongan
    const tabPotongan = within(tablist).getAllByRole("tab")[2];
    fireEvent.click(tabPotongan);
    const dialog2 = await screen.findByRole("dialog");
    fireEvent.click(within(dialog2).getByRole("button", { name: "Buang perubahan" }));
    expect(tabPotongan.getAttribute("aria-selected")).toBe("true");
  }, 30000);

  it("6. guardedNavigate di ProjectScreen saat draft kotor memicu dialog konfirmasi in-app dan Terapkan & Lanjut menyimpan perubahan", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockImplementation(() => true);

    render(
      <EstimatorProvider host={{}}>
        <InlinePlanHarness />
      </EstimatorProvider>,
    );

    const { canvas } = await openDenahTab();
    const chip = await screen.findByTestId("plan-rab-chip");
    await waitFor(() => expect(chip.textContent).toMatch(/Total Rp\s*[\d.]+/));
    const initialTotal = parseRupiah(chip.textContent?.match(/Total\s+(Rp\s*[\d.]+)/)?.[1]);

    // Ubah denah di inline agar draft menjadi kotor
    fireEvent.click(screen.getByRole("button", { name: "Pasang pintu atau jendela" }));
    const wallTargets = canvas.querySelectorAll('g[data-layer="opening-targets"] line[role="button"]');
    expect(wallTargets.length).toBeGreaterThan(0);
    fireEvent.click(wallTargets[0]);

    let editedTotal = initialTotal;
    await waitFor(
      () => {
        editedTotal = parseRupiah(chip.textContent?.match(/Total\s+(Rp\s*[\d.]+)/)?.[1]);
        expect(editedTotal).not.toBe(initialTotal);
      },
      { timeout: 4000 },
    );

    // Klik tombol navigasi keluar halaman di header ProjectScreen ("RAB lengkap") saat draft kotor
    fireEvent.click(screen.getByRole("button", { name: /RAB lengkap/i }));

    // Dialog konfirmasi in-app muncul (bukan window.confirm)
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Perubahan denah belum diterapkan/i)).toBeTruthy();
    expect(confirmSpy).not.toHaveBeenCalled();

    // Klik "Terapkan & Lanjut" -> menyimpan draft dan berpindah ke RabDetail dengan total identik
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Terapkan & Lanjut" }));
    });

    await screen.findByRole("heading", { level: 1, name: /RAB lengkap/i });
    const summarySection = document.getElementById("rab-ringkasan");
    expect(summarySection).toBeTruthy();
    const row = within(summarySection!).getByText("Total dibayar pembeli").closest("div");
    const rabDetailTotal = parseRupiah(row?.querySelector("dd")?.textContent);
    expect(rabDetailTotal).toBe(editedTotal);
  }, 30000);
});
