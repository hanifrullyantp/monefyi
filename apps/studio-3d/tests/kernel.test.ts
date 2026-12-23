import { describe, expect, it } from "vitest";
import { csgIntersect, csgSubtract, csgUnion } from "../src/kernel/csg";
import { compileFroyekDsl, parseFroyekDsl } from "../src/kernel/dsl";
import {
  boundingBox,
  isClosedManifold,
  mergeMeshes,
  meshArea,
  meshVolume,
  transformMesh,
  translation,
  type TriMesh,
  type Vec3,
} from "../src/kernel/mesh";
import { boxMesh, cylinderMesh, latheMesh, prismMesh, sweepMesh, triangulatePolygon } from "../src/kernel/profile";
import { compileSceneV2, createEmptySceneV2, parseSceneV2 } from "../src/kernel/scene";

const near = (actual: number, expected: number, tol: number) => {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol);
};

describe("Kernel primitif & manifold", () => {
  it("box 2×1×1: volume 2, luas 10, manifold tertutup", () => {
    const m = boxMesh(2, 1, 1);
    near(meshVolume(m), 2, 1e-9);
    near(meshArea(m), 10, 1e-9);
    expect(isClosedManifold(m)).toBe(true);
    expect(boundingBox(m).size).toEqual([2, 1, 1]);
  });

  it("silinder & lathe mendekati volume analitik", () => {
    const c = cylinderMesh(1, 2, 64);
    near(meshVolume(c), 2 * Math.PI, 0.02);
    expect(isClosedManifold(c)).toBe(true);
    const l = latheMesh([[1, 0], [1, 2]], 64);
    near(meshVolume(l), 2 * Math.PI, 0.02);
    expect(isClosedManifold(l)).toBe(true);
  });

  it("prism L-shape cekung: triangulasi 4 segitiga, volume 15 m³, manifold", () => {
    const profile: [number, number][] = [[0, 0], [4, 0], [4, 1], [1, 1], [1, 3], [0, 3]];
    expect(triangulatePolygon(profile).length).toBe((profile.length - 2) * 3);
    const m = prismMesh(profile, 2.5);
    // area 4×1 + 1×2 = 6 m²; volume 6 × 2.5 = 15
    near(meshVolume(m), 15, 1e-9);
    expect(isClosedManifold(m)).toBe(true);
    expect(m.indices.length / 3).toBe((profile.length - 2) * 2 + 2 * profile.length);
  });

  it("sweep / Follow-Me: profil 0.2×0.2 sepanjang 5 m = 0.2 m³, manifold", () => {
    const profile: [number, number][] = [[0, 0], [0.2, 0], [0.2, 0.2], [0, 0.2]];
    const path: Vec3[] = [[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0], [4, 0, 0], [5, 0, 0]];
    const m = sweepMesh(profile, path);
    near(meshVolume(m), 0.04 * 5, 0.02);
    expect(isClosedManifold(m)).toBe(true);
  });

  it("sweep mempertahankan frame profil pada jalur vertikal dan berbelok", () => {
    const profile: [number, number][] = [[-0.1, -0.1], [0.1, -0.1], [0.1, 0.1], [-0.1, 0.1]];
    const path: Vec3[] = [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 1, 1]];
    const m = sweepMesh(profile, path);
    expect(m.positions.every(Number.isFinite)).toBe(true);
    near(meshVolume(m), 0.04 * 3, 0.03);
    expect(isClosedManifold(m)).toBe(true);
  });

  it("closed sweep mempertahankan path tertutup tanpa dan dengan titik akhir duplikat", () => {
    const profile: [number, number][] = [[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1]];
    const path: Vec3[] = [[1, 0, 0], [0, 0, 0], [-1, 0, 0], [0, 0, 1]];
    const openEnded = sweepMesh(profile, path, true);
    const repeatedEnd = sweepMesh(profile, [...path, path[0]], true);
    expect(openEnded.positions).toHaveLength(path.length * profile.length * 3);
    expect(repeatedEnd.positions).toHaveLength(openEnded.positions.length);
    expect(isClosedManifold(openEnded)).toBe(true);
    expect(isClosedManifold(repeatedEnd)).toBe(true);
  });
});

describe("CSG Boolean BSP", () => {
  const a = boxMesh(2, 1, 1); // x ∈ [-1,1]
  const b = transformMesh(boxMesh(1, 1, 1), translation(0.5, 0, 0)); // x ∈ [0,1], seluruhnya di dalam a

  it("subtract: volume 2 − 1 = 1", () => {
    const r = csgSubtract(a, b);
    near(meshVolume(r), 1, 1e-3);
  });

  it("union: volume 2 & manifold", () => {
    const r = csgUnion(a, b);
    near(meshVolume(r), 2, 1e-3);
  });

  it("intersect: volume 1", () => {
    const r = csgIntersect(a, b);
    near(meshVolume(r), 1, 1e-3);
  });

  it("boks menonjol keluar: subtract 2 − 0.5 = 1.5, union 2.5, intersect 0.5", () => {
    const protrude = transformMesh(boxMesh(1, 1, 1), translation(1, 0, 0)); // x ∈ [0.5,1.5]
    const sub = csgSubtract(a, protrude);
    near(meshVolume(sub), 1.5, 1e-3);
    near(meshVolume(csgUnion(a, protrude)), 2.5, 1e-3);
    near(meshVolume(csgIntersect(a, protrude)), 0.5, 1e-3);
  });

  it("operan kosong aman", () => {
    const empty: TriMesh = { positions: [], indices: [] };
    expect(csgUnion(a, empty)).toBe(a);
    expect(csgIntersect(a, empty).indices.length).toBe(0);
    expect(csgSubtract(empty, a).indices.length).toBe(0);
  });
});

describe("FroyekSceneV2 compiler", () => {
  it("box + array + mirror + boolean subtract menghasilkan volume terukur", () => {
    const scene = createEmptySceneV2("Tes");
    scene.materials.beton = { baseColor: "#999999", roughness: 0.9, metalness: 0, opacity: 1, texture: "concrete" };
    scene.nodes.push(
      {
        id: "dinding",
        type: "box",
        at: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        size: [2, 1, 1],
        material: "beton",
        modifiers: [{ kind: "array", count: 2, offset: [3, 0, 0] }],
      },
      {
        id: "lubang",
        type: "box",
        at: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        size: [1, 1, 1],
        modifiers: [],
      },
      {
        id: "tiang",
        type: "box",
        at: [2, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        size: [1, 1, 1],
        modifiers: [{ kind: "mirror", axis: "x" }],
      },
    );
    scene.booleans.push({ op: "subtract", target: "dinding", tool: "lubang" });
    const parsed = parseSceneV2(scene);
    expect(parsed.errors).toEqual([]);
    const out = compileSceneV2(parsed.scene!);
    expect(out.errors).toEqual([]);
    expect(Object.keys(out.nodes).sort()).toEqual(["dinding", "tiang"]);
    // dinding: 2 kotak volume 4 total, dikurangi lubang 1 m³ di kotak pertama = 3
    near(meshVolume(out.nodes.dinding.mesh), 3, 1e-3);
    // tiang: kotak di x=+2 dicerminkan ke x=-2 → 2 × 1 m³
    near(meshVolume(out.nodes.tiang.mesh), 2, 1e-9);
    expect(out.stats.nodeCount).toBe(2);
    expect(out.stats.triangleCount).toBeGreaterThan(20);
    near(out.stats.volumeM3, 5, 1e-3);
  });

  it("melaporkan error node tanpa parameter wajib", () => {
    const { scene, errors } = parseSceneV2({
      version: "2.0",
      nodes: [{ id: "rusak", type: "box" }],
    });
    expect(errors).toEqual([]);
    const out = compileSceneV2(scene!);
    expect(out.errors.some((e) => e.includes("rusak: box membutuhkan size"))).toBe(true);
    expect(out.stats.nodeCount).toBe(0);
  });

  it("menolak boolean yang mereferensikan node tidak dikenal", () => {
    const { scene, errors } = parseSceneV2({
      version: "2.0",
      nodes: [{ id: "a", type: "box", size: [1, 1, 1] }],
      booleans: [{ op: "subtract", target: "a", tool: "hantu" }],
    });
    expect(scene).toBeNull();
    expect(errors.some((e) => e.includes("hantu"))).toBe(true);
  });
});

describe("FroyekDSL (.f3d)", () => {
  const SAMPLE = `
# Rumah tropis mini
scene "Rumah Tropis Mini"
material beton color=#999999 roughness=0.9 texture=concrete

box dinding size=2,1,1 material=beton
box kusen size=1,1,1 at=0,0,0
array dinding count=2 offset=3,0,0
subtract dinding kusen

cyl tiang r=0.15 h=2.5 at=4,0,0 seg=16
lathe vas profile="0.01,0 0.4,0" at=0,0,2

prism teras profile="0,0 3,0 3,0.1 0,0.1" h=2.4 at=6,0,0
sweep pipa profile="0,0 0.1,0 0.1,0.1 0,0.1" path="0,2.4,0 2,2.4,0 2,2.4,2"

light lampu type=point at=1,2.4,0 intensity=900 color=#ffd9a0
section potong_a axis=x pos=1.5
camera at=8,6,10 target=0,1,0 fov=50
`;

  it("mem-parse seluruh perintah menjadi FroyekSceneV2 valid", () => {
    const { scene, errors } = parseFroyekDsl(SAMPLE);
    expect(errors).toEqual([]);
    expect(scene).not.toBeNull();
    expect(scene!.name).toBe("Rumah Tropis Mini");
    expect(scene!.nodes.map((n) => n.type)).toEqual(["box", "box", "cylinder", "lathe", "prism", "sweep"]);
    const dinding = scene!.nodes.find((n) => n.id === "dinding")!;
    expect(dinding.modifiers).toEqual([{ kind: "array", count: 2, offset: [3, 0, 0] }]);
    expect(scene!.materials.beton.texture).toBe("concrete");
    expect(scene!.booleans).toEqual([{ op: "subtract", target: "dinding", tool: "kusen" }]);
    expect(scene!.lights[0].intensity).toBe(900);
    expect(scene!.sections[0]).toMatchObject({ id: "potong_a", axis: "x", position: 1.5 });
    expect(scene!.camera?.fov).toBe(50);
  });

  it("mengompilasi DSL menjadi mesh & volume nyata", () => {
    const { compiled, errors } = compileFroyekDsl(SAMPLE);
    expect(errors).toEqual([]);
    expect(compiled).not.toBeNull();
    expect(compiled!.nodes.dinding).toBeDefined();
    expect(compiled!.nodes.kusen).toBeUndefined();
    // 2 kotak × 2 m³ = 4, dikurangi kusen 1 m³ = 3
    near(meshVolume(compiled!.nodes.dinding.mesh), 3, 1e-3);
    expect(compiled!.nodes.tiang).toBeDefined();
    expect(compiled!.nodes.pipa).toBeDefined();
    near(meshVolume(compiled!.nodes.pipa.mesh), 0.01 * 4, 0.01);
    expect(compiled!.stats.nodeCount).toBe(5);
  });

  it("melaporkan baris error dengan nomor baris, tidak crash", () => {
    const { errors } = parseFroyekDsl("box a size=1,1,1\nterbang tinggi\narray a count=2 offset=1,0,0");
    expect(errors.some((e) => e.startsWith("baris 2"))).toBe(true);
    expect(errors.some((e) => e.includes("tidak dikenal"))).toBe(true);
  });

  it("mendukung unit fisik, let references, anchors, dan menolak properti yang tidak dikenal", () => {
    const parsed = parseFroyekDsl(`scene Units
let lebar = 200cm
box base size=$lebar,100cm,1m
box upper size=1m,20cm,1m where=on_top_of(base)
box sisi size=50cm,1m,20cm where=against(east)
`);
    expect(parsed.errors).toEqual([]);
    expect(parsed.scene?.nodes[0].size).toEqual([2, 1, 1]);
    expect(parsed.scene?.nodes[1].at[1]).toBe(1);
    expect(parsed.scene?.nodes[2].at[0]).toBe(0.5);

    const unknown = parseFroyekDsl('box a size=1m,1m,1m colour=#ffffff');
    expect(unknown.errors.some((error) => error.includes('properti tidak dikenal "colour"'))).toBe(true);
    expect(parseFroyekDsl('box a size=1m,1m,1m at=1parsec,0m,0m').errors.length).toBeGreaterThan(0);
  });
});
