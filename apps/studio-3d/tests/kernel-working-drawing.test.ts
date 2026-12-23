import { describe, expect, it } from "vitest";
import { compileSceneV2, parseSceneV2 } from "../src/kernel/scene";
import { sketchToMesh } from "../src/kernel/sketch";
import type { Vec2 } from "../src/kernel/profile";
import { buildWorkingDrawing, compiledFromMesh, workingDrawingToDxf } from "../src/kernel/workingDrawing";

const sceneInput = {
  version: "2.0",
  name: "Kotak Gambar",
  nodes: [{ id: "boks", type: "box", size: [4, 3, 2] }],
};

const compiled = compileSceneV2(parseSceneV2(sceneInput).scene!);

describe("Gambar kerja 2D otomatis", () => {
  it("tampak depan & samping: 4 garis outline dengan dimensi proyeksi benar", () => {
    const depan = buildWorkingDrawing(compiled, { view: "tampak" });
    expect(depan.lines).toHaveLength(4);
    expect(depan.lines.every((l) => l.kind === "outline")).toBe(true);
    expect(depan.widthM).toBeCloseTo(4, 9);
    expect(depan.heightM).toBeCloseTo(3, 9);

    const samping = buildWorkingDrawing(compiled, { view: "tampak", direction: "samping" });
    expect(samping.lines).toHaveLength(4);
    expect(samping.widthM).toBeCloseTo(2, 9);
    expect(samping.heightM).toBeCloseTo(3, 9);
  });

  it("potongan x=0: 4 garis potong persegi (lebar z, tinggi y)", () => {
    const pot = buildWorkingDrawing(compiled, { view: "potongan", axis: "x", position: 0 });
    expect(pot.lines).toHaveLength(4);
    expect(pot.lines.every((l) => l.kind === "cut")).toBe(true);
    expect(pot.widthM).toBeCloseTo(2, 9);
    expect(pot.heightM).toBeCloseTo(3, 9);
    expect(pot.title).toContain("Potongan x");
  });

  it("denah: garis potong horizontal dipisahkan dari garis tampak & SVG valid", () => {
    const denah = buildWorkingDrawing(compiled, { view: "denah", cutHeight: 1.5 }, { pxPerM: 40, margin: 20 });
    const cuts = denah.lines.filter((l) => l.kind === "cut");
    const outlines = denah.lines.filter((l) => l.kind === "outline");
    expect(cuts).toHaveLength(4);
    expect(outlines).toHaveLength(4);
    expect(denah.widthM).toBeCloseTo(4, 9);
    expect(denah.heightM).toBeCloseTo(2, 9);
    expect(denah.svg.startsWith("<svg")).toBe(true);
    expect(denah.svg.endsWith("</svg>")).toBe(true);
    expect((denah.svg.match(/<line /g) ?? []).length).toBe(denah.lines.length);
    expect((denah.svg.match(/stroke-width="2.4"/g) ?? []).length).toBe(4);
    expect(denah.svg).toContain("Denah (potong 1.50 m)");
    expect(denah.svg).toContain("4.00 × 2.00 m");
  });

  it("adegan kosong tetap menghasilkan SVG valid tanpa garis", () => {
    const empty = compileSceneV2(parseSceneV2({ version: "2.0", name: "Kosong", nodes: [] }).scene!);
    const d = buildWorkingDrawing(empty, { view: "tampak" });
    expect(d.lines).toHaveLength(0);
    expect(d.widthM).toBe(0);
    expect(d.svg).toContain("<svg");
    expect(d.svg).toContain("</svg>");
  });

  it("compiledFromMesh membungkus hasil sketsa Push/Pull menjadi gambar kerja valid", () => {
    const profile: Vec2[] = [[0, 0], [3, 0], [3, 2], [0, 2]];
    const mesh = sketchToMesh({ profile, baseY: 0, height: 2.5 });
    const d = buildWorkingDrawing(compiledFromMesh(mesh, "Sketsa Bebas"), { view: "tampak" });
    expect(d.widthM).toBeCloseTo(3, 6);
    expect(d.heightM).toBeCloseTo(2.5, 6);
    expect(d.svg).toContain("Tampak depan");
  });

  it("mengekspor DXF ASCII R12 dengan layer potong dan outline", () => {
    const drawing = buildWorkingDrawing(compiled, { view: "tampak" });
    const dxf = workingDrawingToDxf(drawing);
    expect(dxf.startsWith("0\r\nSECTION\r\n2\r\nHEADER")).toBe(true);
    expect(dxf).toContain("\r\n2\r\nCUT\r\n");
    expect(dxf).toContain("\r\n2\r\nOUTLINE\r\n");
    expect(dxf.match(/\r\n0\r\nLINE\r\n/g)).toHaveLength(drawing.lines.length);
    expect(dxf.endsWith("0\r\nEOF\r\n")).toBe(true);
  });
});
