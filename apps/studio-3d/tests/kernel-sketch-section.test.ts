import { describe, expect, it } from "vitest";
import { boundingBox, meshArea, meshVolume, type Vec3 } from "../src/kernel/mesh";
import { boxMesh } from "../src/kernel/profile";
import { clipMeshByPlane, sliceMeshByPlane } from "../src/kernel/section";
import { collectSnapTargets, formatLength, inferSnap, parseVcb, pushPull, sketchOnFace, sketchToMesh } from "../src/kernel/sketch";

const near = (actual: number, expected: number, tol: number) => {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol);
};

const SQUARE: [number, number][] = [[0, 0], [2, 0], [2, 2], [0, 2]];

describe("2D Sketch on Face + Push/Pull + VCB", () => {
  it("sketsa di wajah horizontal lalu push/pull naik & turun", () => {
    const up = sketchOnFace(SQUARE, 1, 3);
    const upMesh = sketchToMesh(up);
    near(meshVolume(upMesh), 12, 1e-9);
    expect(boundingBox(upMesh).min[1]).toBeCloseTo(1, 9);
    expect(boundingBox(upMesh).max[1]).toBeCloseTo(4, 9);

    const down = sketchOnFace(SQUARE, 3, -2);
    expect(down.baseY).toBe(1);
    expect(down.height).toBe(2);
    near(meshVolume(sketchToMesh(down)), 8, 1e-9);
    expect(() => sketchOnFace(SQUARE, 1, 0)).toThrow();
  });

  it("pushPull berikutnya menambah tinggi dan menolak hasil tidak valid", () => {
    const s0 = sketchOnFace(SQUARE, 0, 1.5);
    const s1 = pushPull(s0, 1.5);
    expect(s1.height).toBe(3);
    near(meshVolume(sketchToMesh(s1)), 12, 1e-9);
    expect(() => pushPull(s0, -1.5)).toThrow();
    expect(() => pushPull(s0, Number.NaN)).toThrow();
  });

  it("VCB menerima meter polos, mm, cm, koma desimal dan menolak teks acak", () => {
    expect(parseVcb("2.4")?.meters).toBe(2.4);
    expect(parseVcb("240cm")?.meters).toBeCloseTo(2.4, 9);
    expect(parseVcb("2500 mm")?.meters).toBeCloseTo(2.5, 9);
    expect(parseVcb("1,5m")?.meters).toBe(1.5);
    expect(parseVcb("-0.5")?.meters).toBe(-0.5);
    expect(parseVcb("abc")).toBeNull();
    expect(parseVcb("")).toBeNull();
    expect(parseVcb("2.4m; 3")).toBeNull();
    expect(formatLength(2.4)).toBe("2.40 m");
    expect(formatLength(0.24)).toBe("24.0 cm");
    expect(formatLength(0.002)).toBe("2 mm");
  });
});

describe("Inference snapping", () => {
  const box = boxMesh(1, 1, 1);
  const targets = collectSnapTargets(box);

  it("mengumpulkan endpoint, midpoint, dan tepi secara unik", () => {
    expect(targets.filter((t) => t.kind === "endpoint")).toHaveLength(8);
    expect(targets.filter((t) => t.kind === "midpoint")).toHaveLength(12);
    expect(targets.filter((t) => t.kind === "edge")).toHaveLength(12);
  });

  it("prioritas endpoint > midpoint > edge dalam toleransi", () => {
    const corner: Vec3 = [0.5, 0, -0.5];
    const sCorner = inferSnap([corner[0] + 0.01, corner[1] + 0.01, corner[2]], targets);
    expect(sCorner?.kind).toBe("endpoint");
    expect(sCorner?.pos).toEqual(corner);

    const midTopEdge: Vec3 = [0, 1, -0.5];
    const sMid = inferSnap([midTopEdge[0] + 0.02, midTopEdge[1], midTopEdge[2] + 0.02], targets);
    expect(sMid?.kind).toBe("midpoint");
    near(sMid!.pos[0], 0, 1e-9);

    const sEdge = inferSnap([0.25, 1, -0.5], targets, { tolerance: 0.05 });
    expect(sEdge?.kind).toBe("edge");
    near(sEdge!.pos[0], 0.25, 1e-9);
  });

  it("axis lock memproyeksikan ke sumbu dan null bila di luar toleransi tanpa lock", () => {
    expect(inferSnap([3, 0.5, 0.2], targets, { tolerance: 0.1 })).toBeNull();
    const locked = inferSnap([3, 0.5, 0.2], targets, { axisLock: "x", axisOrigin: [1, 0, 0] });
    expect(locked?.kind).toBe("axis");
    expect(locked?.pos).toEqual([3, 0, 0]);
    near(locked!.distance, Math.hypot(0.5, 0.2), 1e-9);
    expect(locked?.label).toBe("Sumbu X");
  });
});

describe("Section cut & irisan 2D", () => {
  const box = boxMesh(2, 2, 2); // x,z ∈ [-1,1], y ∈ [0,2]

  it("clipMeshByPlane memotong mesh terbuka dengan luas & bbox yang benar (tanpa tutup)", () => {
    // potong x=0: sisi kiri 4 + separuh alas/atas/depan/belakang 4×2 = 12 m² (tanpa tutup)
    const half = clipMeshByPlane(box, "x", 0);
    near(meshArea(half), 12, 1e-9);
    expect(boundingBox(half).max[0]).toBeCloseTo(0, 9);
    expect(boundingBox(half).min[0]).toBeCloseTo(-1, 9);
    const flipped = clipMeshByPlane(box, "x", 0, true);
    near(meshArea(flipped), 12, 1e-9);
    expect(boundingBox(flipped).min[0]).toBeCloseTo(0, 9);
    expect(boundingBox(flipped).max[0]).toBeCloseTo(1, 9);
    // potong y=1: alas 4 + 4 dinding 2×1 = 12 m²
    near(meshArea(clipMeshByPlane(box, "y", 1)), 12, 1e-9);
    // di luar kotak: utuh atau kosong
    near(meshArea(clipMeshByPlane(box, "z", 2)), 24, 1e-9);
    expect(clipMeshByPlane(box, "z", -2).indices.length).toBe(0);
  });

  it("sliceMeshByPlane menghasilkan 4 segmen persegi pada bidang potong", () => {
    const segs = sliceMeshByPlane(box, "x", 0);
    expect(segs).toHaveLength(4);
    for (const [a, b] of segs) {
      expect(a[0]).toBeCloseTo(0, 9);
      expect(b[0]).toBeCloseTo(0, 9);
    }
    const ys = segs.flat().map((p) => p[1]);
    const zs = segs.flat().map((p) => p[2]);
    expect(Math.min(...ys)).toBeCloseTo(0, 9);
    expect(Math.max(...ys)).toBeCloseTo(2, 9);
    expect(Math.min(...zs)).toBeCloseTo(-1, 9);
    expect(Math.max(...zs)).toBeCloseTo(1, 9);
    expect(sliceMeshByPlane(box, "y", 5)).toHaveLength(0);
  });
});
