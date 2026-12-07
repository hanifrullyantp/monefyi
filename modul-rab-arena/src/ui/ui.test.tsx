// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { EstimatorModule } from "../EstimatorModule";
import { EstimatorProvider, useEstimator, useRab } from "./context";
import { numberId, rupiah } from "./format";
import { LayoutEditorScreen } from "./screens/LayoutEditor";
import { RabDetailScreen } from "./screens/RabDetail";
import { whatsappSummary } from "../integration/exporters";
import { SEED_PROJECTS } from "../data/seed";
import { cloneCatalog } from "../data/catalog";
import { DEFAULT_SETTINGS } from "../data/config";
import { computeRab } from "../engine/rab";

afterEach(() => cleanup());

describe("UI: alur proyek baru dari satu kalimat", () => {
  it("membuat proyek, menampilkan total & satu pertanyaan, jawaban chip menambah kelengkapan", async () => {
    render(<EstimatorModule host={{ currentUser: { name: "Uji" } }} />);
    const input = await screen.findByLabelText(/Tulis apa yang mau kamu lakukan/i);
    fireEvent.change(input, { target: { value: "buat RAB rumah tipe 45" } });
    await act(async () => { fireEvent.submit(input.closest("form")!); });

    const heading = await screen.findByRole("heading", { level: 1, name: /Rumah 45/ }, { timeout: 5000 });
    expect(heading).toBeTruthy();
    const total = await screen.findByRole("heading", { level: 2, name: /Rp/ }, { timeout: 5000 });
    expect(total.textContent).toMatch(/Rp/);
    expect(screen.getAllByText(/Kelengkapan data/).length).toBeGreaterThan(0);
    const before = Number((await screen.findByRole("progressbar", { name: "Kelengkapan data" })).getAttribute("aria-valuenow"));

    // Satu pertanyaan per langkah: kartu asisten muncul
    const assistant = await screen.findByText("Asisten rencana", undefined, { timeout: 5000 });
    const card = assistant.closest("[aria-live]") as HTMLElement;
    const chip = within(card).getAllByRole("button").find((b) => /m²|lantai|Standar|Menengah|Pelana|tidur/.test(b.textContent ?? ""));
    expect(chip).toBeTruthy();
    await act(async () => { fireEvent.click(chip!); });
    await waitFor(() => {
      const after = Number(screen.getByRole("progressbar", { name: "Kelengkapan data" }).getAttribute("aria-valuenow"));
      expect(after).toBeGreaterThan(before);
    }, { timeout: 5000 });
    expect(screen.getByText(/Saya catat:/)).toBeTruthy();
  });

  it("tanpa navbar: tidak ada elemen nav global, ada tombol Menu mengambang", async () => {
    const { container } = render(<EstimatorModule host={{}} />);
    await screen.findByLabelText(/Tulis apa yang mau kamu lakukan/i);
    expect(container.querySelector("header nav, nav[aria-label='Utama']")).toBeNull();
    const fab = screen.getByRole("button", { name: "Buka menu modul" });
    fireEvent.click(fab);
    expect(await screen.findByRole("menu", { name: "Menu modul" })).toBeTruthy();
  });
});

function Harness() {
  const { projects, state, upsertKomponen } = useEstimator();
  const project = projects[0];
  const { rab } = useRab(project);
  const pkj = state.catalog.komponen.find((k) => k.kode === "T.PKJ")!;
  return (
    <div>
      <output data-testid="total">{rab?.total ?? ""}</output>
      <output data-testid="labor">{rab?.labor.find((l) => l.kode === "T.PKJ")?.cost ?? ""}</output>
      <button onClick={() => upsertKomponen({ ...pkj, harga: pkj.harga * 2 })}>naikkan</button>
    </div>
  );
}

describe("UI: edit harga komponen memengaruhi RAB", () => {
  it("total & rekap upah naik setelah harga pekerja diubah", async () => {
    render(<EstimatorProvider host={{}}><Harness /></EstimatorProvider>);
    await waitFor(() => expect(screen.getByTestId("total").textContent).not.toBe(""));
    const total0 = Number(screen.getByTestId("total").textContent);
    const labor0 = Number(screen.getByTestId("labor").textContent);
    await act(async () => { fireEvent.click(screen.getByText("naikkan")); });
    await waitFor(() => expect(Number(screen.getByTestId("total").textContent)).toBeGreaterThan(total0));
    expect(Number(screen.getByTestId("labor").textContent)).toBeGreaterThan(labor0);
  });
});

function EditorHarness() {
  const { projects } = useEstimator();
  const project = projects[0];
  return <LayoutEditorScreen project={project} />;
}

describe("T6. UI Editor Denah", () => {
  it("drag ruangan memakai pointerDown/pointerMove/pointerUp mengubah posisi ruangan tanpa menggeser kanvas", async () => {
    const { container } = render(
      <EstimatorProvider host={{}}>
        <EditorHarness />
      </EstimatorProvider>
    );

    // 1. Kanvas denah ada
    const canvas = await screen.findByRole("application", { name: /Denah interaktif/i });
    expect(canvas).toBeTruthy();
    canvas.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 600, height: 500, right: 600, bottom: 500, x: 0, y: 0, toJSON: () => {} }) as DOMRect;
    const vbBefore = canvas.getAttribute("viewBox");

    // 2. Pilih ruangan pertama & catat koordinat awal
    const rooms = canvas.querySelectorAll("g[role='button']");
    expect(rooms.length).toBeGreaterThan(1);
    const roomEl = rooms[0] as SVGGElement;
    const roomName = (roomEl.getAttribute("aria-label") || "").split(",")[0];
    const polyBefore = roomEl.querySelector("polygon")?.getAttribute("points");

    // 3. Simulasi pointer drag nyata: pointerDown -> pointerMove -> pointerUp (tanpa fireEvent.click)
    fireEvent.pointerDown(roomEl, { clientX: 100, clientY: 100, button: 0, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 350, clientY: 250, button: 0, pointerId: 1 });
    fireEvent.pointerUp(canvas, { clientX: 350, clientY: 250, button: 0, pointerId: 1 });

    // Kanvas tidak boleh ikut pan saat drag ruangan
    expect(canvas.getAttribute("viewBox")).toBe(vbBefore);
    // Koordinat ruangan yang digeser benar-benar berubah
    const movedRoom = Array.from(canvas.querySelectorAll("g[role='button']")).find((el) =>
      (el.getAttribute("aria-label") || "").startsWith(`${roomName},`)
    );
    const polyAfter = movedRoom?.querySelector("polygon")?.getAttribute("points");
    expect(polyAfter).toBeTruthy();
    expect(polyAfter).not.toBe(polyBefore);
    expect(screen.queryByText(/dibatalkan/i)).toBeNull();

    // 4. Popover / Panel ruangan: tombol 'Hapus Ruangan' dan kontrol ukuran tersedia
    expect(screen.getByText(/Hapus Ruangan/i)).toBeTruthy();

    // 5. Maksimal 3 peringatan aktif tampil di panel
    const warningItems = container.querySelectorAll(".border-\\[\\#FDE68A\\]");
    expect(warningItems.length).toBeLessThanOrEqual(3);
  });
});

function RabDetailP10P90Harness() {
  const { projects } = useEstimator();
  const project = projects[0];
  const { rab } = useRab(project);
  return (
    <div>
      <output data-testid="engine-total">{rab ? String(rab.total) : ""}</output>
      <output data-testid="engine-p10">{rab ? String(rab.p10) : ""}</output>
      <output data-testid="engine-p90">{rab ? String(rab.p90) : ""}</output>
      <RabDetailScreen project={project} />
    </div>
  );
}

describe("F5. Transparansi rentang P10–P90 di RabDetail", () => {
  it("menampilkan nilai rupiah exact P10–P90, persentase lebar/penyimpangan, dan keterangan keyakinan 80% di DOM", async () => {
    render(
      <EstimatorProvider host={{}}>
        <RabDetailP10P90Harness />
      </EstimatorProvider>
    );

    const p10Node = await screen.findByTestId("rab-p10", undefined, { timeout: 5000 });
    const p90Node = screen.getByTestId("rab-p90");
    const spreadNode = screen.getByTestId("rab-p10-p90-spread");
    const rangeBox = screen.getByTestId("p10-p90-range");

    const total = Number(screen.getByTestId("engine-total").textContent);
    const p10 = Number(screen.getByTestId("engine-p10").textContent);
    const p90 = Number(screen.getByTestId("engine-p90").textContent);

    expect(total).toBeGreaterThan(0);
    expect(p10).toBeLessThan(total);
    expect(p90).toBeGreaterThan(total);

    expect(p10Node.textContent).toBe(rupiah(p10));
    expect(p90Node.textContent).toBe(rupiah(p90));

    const widthPct = ((p90 - p10) / total) * 100;
    const lowPct = ((total - p10) / total) * 100;
    const highPct = ((p90 - total) / total) * 100;

    expect(spreadNode.textContent).toContain(`${numberId(widthPct, 1)}%`);
    expect(spreadNode.textContent).toContain(`-${numberId(lowPct, 1)}%`);
    expect(spreadNode.textContent).toContain(`+${numberId(highPct, 1)}%`);
    expect(rangeBox.textContent).toMatch(/tingkat keyakinan 80%/i);

    const banner = screen.getByTestId("rab-honesty-banner");
    expect(banner.textContent).toMatch(/INDIKATIF|BELUM PENUH TERKALIBRASI LOKAL/i);
  });

  it("exporters.whatsappSummary mencantumkan status, Kisaran P10–P90, dan [PERINGATAN INDIKATIF RAB]", () => {
    const project = SEED_PROJECTS[0];
    const catalog = cloneCatalog();
    const rab = computeRab({ model: project.model, catalog, settings: DEFAULT_SETTINGS });
    const summary = whatsappSummary(project, rab);
    expect(summary).toContain("Kisaran P10–P90:");
    expect(summary).toContain(rupiah(rab.p10));
    expect(summary).toContain(rupiah(rab.p90));
    expect(summary).toContain("[PERINGATAN INDIKATIF RAB]");
    expect(summary).toContain("RAB indikatif bukan penawaran mengikat");
  });
});
