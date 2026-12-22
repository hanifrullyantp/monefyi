import { describe, expect, it } from "vitest";
import { diagnoseSceneV2 } from "../src/kernel/diagnostics";
import { parseFroyekDsl } from "../src/kernel/dsl";
import { compileSceneV2, FroyekSceneV2Schema, type FroyekSceneV2 } from "../src/kernel/scene";

function sceneOf(text: string): FroyekSceneV2 {
  const parsed = parseFroyekDsl(text);
  expect(parsed.errors).toEqual([]);
  expect(parsed.scene).not.toBeNull();
  return parsed.scene!;
}

function codesOf(scene: FroyekSceneV2): string[] {
  return diagnoseSceneV2(scene).diagnostics.map((d) => d.code);
}

const BETON = "material beton color=#c0c0c0 roughness=0.8 metalness=0 texture=concrete";

describe("diagnoseSceneV2", () => {
  it("adegan bersih tanpa error maupun peringatan", () => {
    const scene = sceneOf(`scene Bersih
${BETON}
box lantai at=0,0,0 size=4,0.2,4 material=beton
box dinding at=0,1.5,-2 size=4,3,0.15 material=beton
light l1 type=point at=0,3,0 intensity=800 color=#ffffff
`);
    const report = diagnoseSceneV2(scene);
    expect(report.diagnostics).toEqual([]);
    expect(report.counts).toEqual({ error: 0, warning: 0, info: 0 });
    expect(report.ok).toBe(true);
    expect(report.nodes.map((n) => n.id).sort()).toEqual(["dinding", "lantai"]);
    const lantai = report.nodes.find((n) => n.id === "lantai")!;
    expect(lantai.volumeM3).toBeCloseTo(3.2, 3);
    expect(lantai.bbox.min).toEqual([-2, 0, -2]);
    expect(lantai.bbox.max).toEqual([2, 0.2, 2]);
  });

  it("adegan kosong menghasilkan error EMPTY_SCENE", () => {
    const scene = FroyekSceneV2Schema.parse({ version: "2.0" });
    const report = diagnoseSceneV2(scene);
    expect(report.ok).toBe(false);
    expect(report.diagnostics[0].code).toBe("EMPTY_SCENE");
    expect(report.diagnostics[0].severity).toBe("error");
  });

  it("material tidak dikenal jadi MATERIAL_UNKNOWN tanpa duplikat COMPILE_ERROR", () => {
    const scene = sceneOf("scene A\nbox a at=0,0.5,0 size=1,1,1 material=hilang\n");
    const report = diagnoseSceneV2(scene);
    const unknown = report.diagnostics.filter((d) => d.code === "MATERIAL_UNKNOWN");
    expect(unknown).toHaveLength(1);
    expect(unknown[0].severity).toBe("error");
    expect(unknown[0].ids).toEqual(["a"]);
    expect(report.diagnostics.some((d) => d.code === "COMPILE_ERROR")).toBe(false);
    expect(report.ok).toBe(false);
  });

  it("node tanpa material dan material tak terpakai dilaporkan sebagai info", () => {
    const scene = sceneOf(`scene A
material kaca color=#88ccff roughness=0.1 metalness=0 texture=none
box a at=0,0.5,0 size=1,1,1
`);
    const report = diagnoseSceneV2(scene);
    expect(report.diagnostics.some((d) => d.code === "NODE_DEFAULT_MATERIAL" && d.ids.includes("a"))).toBe(true);
    expect(report.diagnostics.some((d) => d.code === "UNUSED_MATERIAL" && d.message.includes("kaca"))).toBe(true);
    expect(report.ok).toBe(true);
  });

  it("node tersembunyi & boolean ke node tersembunyi → BOOLEAN_UNRESOLVED", () => {
    const scene = FroyekSceneV2Schema.parse({
      version: "2.0",
      materials: { beton: { baseColor: "#c0c0c0" } },
      nodes: [
        { id: "a", type: "box", at: [0, 0.5, 0], size: [2, 1, 2], material: "beton" },
        { id: "b", type: "box", at: [0, 0.5, 0], size: [1, 1, 1], material: "beton", hidden: true },
      ],
      booleans: [{ op: "subtract", target: "a", tool: "b" }],
    });
    const report = diagnoseSceneV2(scene);
    expect(report.diagnostics.some((d) => d.code === "NODE_HIDDEN" && d.ids.includes("b"))).toBe(true);
    const unresolved = report.diagnostics.find((d) => d.code === "BOOLEAN_UNRESOLVED");
    expect(unresolved?.ids).toEqual(["b"]);
    expect(report.diagnostics.some((d) => d.code === "BOOLEAN_COMPILE")).toBe(false);
    expect(report.ok).toBe(false);
  });

  it("node di bawah tanah jadi peringatan BELOW_GROUND tanpa menggagalkan ok", () => {
    const scene = sceneOf(`scene A
${BETON}
box a at=0,-0.5,0 size=2,1,2 material=beton
`);
    const report = diagnoseSceneV2(scene);
    const below = report.diagnostics.find((d) => d.code === "BELOW_GROUND");
    expect(below?.severity).toBe("warning");
    expect(below?.ids).toEqual(["a"]);
    expect(report.ok).toBe(true);
  });

  it("tabrakan bounding box antar node → NODE_OVERLAP; node terpisah tidak", () => {
    const overlapping = sceneOf(`scene A
${BETON}
box a at=0,0.5,0 size=2,1,2 material=beton
box b at=0.5,0.5,0 size=2,1,2 material=beton
`);
    const report = diagnoseSceneV2(overlapping);
    const overlap = report.diagnostics.find((d) => d.code === "NODE_OVERLAP");
    expect(overlap?.severity).toBe("warning");
    expect(overlap?.ids.slice().sort()).toEqual(["a", "b"]);

    const separate = sceneOf(`scene A
${BETON}
box a at=0,0.5,0 size=2,1,2 material=beton
box b at=3,0.5,0 size=2,1,2 material=beton
`);
    expect(codesOf(separate)).not.toContain("NODE_OVERLAP");
  });

  it("lampu, section, dan kamera di luar/bawah tanah terdeteksi", () => {
    const scene = sceneOf(`scene A
${BETON}
box a at=0,0.5,0 size=2,1,2 material=beton
light l1 type=point at=0,-1,0 intensity=300
light l2 type=spot at=20,5,20 intensity=500
section s1 axis=x pos=10
camera at=0,-2,5 target=0,0,0 fov=45
`);
    const report = diagnoseSceneV2(scene);
    const codes = report.diagnostics.map((d) => d.code);
    expect(codes).toContain("LIGHT_BELOW_GROUND");
    expect(codes).toContain("LIGHT_OUTSIDE_SCENE");
    expect(codes).toContain("LIGHT_SPOT_DEFAULT_ANGLE");
    expect(codes).toContain("SECTION_OUTSIDE_SCENE");
    expect(codes).toContain("CAMERA_BELOW_GROUND");
    const order = { error: 0, warning: 1, info: 2 } as const;
    const severities = report.diagnostics.map((d) => order[d.severity]);
    expect(severities).toEqual([...severities].sort((a, b) => a - b));
    expect(report.ok).toBe(true);
  });

  it("boolean self-reference dan saling silang dilaporkan", () => {
    const scene = FroyekSceneV2Schema.parse({
      version: "2.0",
      materials: { beton: { baseColor: "#c0c0c0" } },
      nodes: [
        { id: "a", type: "box", at: [0, 0.5, 0], size: [2, 1, 2], material: "beton" },
        { id: "b", type: "box", at: [3, 0.5, 0], size: [1, 1, 1], material: "beton" },
        { id: "c", type: "box", at: [6, 0.5, 0], size: [1, 1, 1], material: "beton" },
      ],
      booleans: [
        { op: "union", target: "a", tool: "a" },
        { op: "union", target: "b", tool: "c" },
        { op: "subtract", target: "c", tool: "b" },
      ],
    });
    const report = diagnoseSceneV2(scene);
    expect(report.diagnostics.some((d) => d.code === "BOOLEAN_SELF_REFERENCE" && d.ids.includes("a"))).toBe(true);
    const mutual = report.diagnostics.find((d) => d.code === "BOOLEAN_MUTUAL");
    expect(mutual?.ids.slice().sort()).toEqual(["b", "c"]);
    expect(report.ok).toBe(false);
  });

  it("ID duplikat dan node tidak valid (box tanpa size) jadi error", () => {
    const scene = FroyekSceneV2Schema.parse({
      version: "2.0",
      nodes: [
        { id: "a", type: "box", at: [0, 0.5, 0], size: [1, 1, 1] },
        { id: "a", type: "box", at: [3, 0.5, 0], size: [1, 1, 1] },
        { id: "x", type: "box", at: [0, 0.5, 0] },
      ],
    });
    const report = diagnoseSceneV2(scene);
    expect(report.diagnostics.some((d) => d.code === "DUPLICATE_NODE_ID" && d.ids.includes("a"))).toBe(true);
    expect(report.diagnostics.some((d) => d.code === "NODE_INVALID" && d.ids.includes("x"))).toBe(true);
    expect(report.ok).toBe(false);
  });

  it("opsi compiled memakai hasil kompilasi yang diberikan tanpa mengubah hasil", () => {
    const scene = sceneOf(`scene A
${BETON}
box a at=0,0.5,0 size=2,1,2 material=beton
`);
    const direct = diagnoseSceneV2(scene);
    const reused = diagnoseSceneV2(scene, { compiled: compileSceneV2(scene) });
    expect(reused.diagnostics).toEqual(direct.diagnostics);
    expect(reused.stats).toEqual(direct.stats);
  });
});
