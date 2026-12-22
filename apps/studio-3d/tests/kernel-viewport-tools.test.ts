import { describe, expect, it } from "vitest";
import { meshVolume } from "../src/kernel/mesh";
import { boxMesh } from "../src/kernel/profile";
import { collectSnapTargets } from "../src/kernel/sketch";
import { createViewportState, reduceViewport, type ViewportAction, type ViewportState } from "../src/kernel/viewportTools";

const targets = collectSnapTargets(boxMesh(2, 2, 2)); // x,z ∈ [-1,1], y ∈ [0,2]

function run(actions: ViewportAction[], ctx = { snapTargets: targets }, initial?: Partial<ViewportState>): ViewportState {
  return actions.reduce((s, a) => reduceViewport(s, a, ctx), createViewportState(initial));
}

describe("State machine alat viewport", () => {
  it("sketsa 4 titik dengan snapping, tutup profil, lalu Push/Pull via VCB 2.4 m", () => {
    const s = run([
      { type: "set_tool", tool: "sketch" },
      // klik dekat sudut-sudut boks 2×2 → menempel ke koordinat sudut
      { type: "pointer_move", cursor: [-0.98, 0, -1.02] },
      { type: "sketch_click", cursor: [-0.98, 0, -1.02] },
      { type: "pointer_move", cursor: [0.95, 0, -1] },
      { type: "sketch_click", cursor: [0.95, 0, -1] },
      { type: "pointer_move", cursor: [1, 0, 0.97] },
      { type: "sketch_click", cursor: [1, 0, 0.97] },
      { type: "pointer_move", cursor: [-1, 0, 1] },
      { type: "sketch_click", cursor: [-1, 0, 1] },
      { type: "close_profile" },
      { type: "vcb_input", value: "2.4m" },
      { type: "pushpull_commit" },
    ]);
    expect(s.error).toBeNull();
    expect(s.points).toEqual([]);
    expect(s.tool).toBe("pushpull");
    expect(s.solid).toEqual({
      profile: [[-1, -1], [1, -1], [1, 1], [-1, 1]],
      baseY: 0,
      height: 2.4,
    });
    expect(s.mesh).not.toBeNull();
    expect(meshVolume(s.mesh!)).toBeCloseTo(4 * 2.4, 6);
    expect(s.vcb).toBe("");
  });

  it("Push/Pull kedua menambah tinggi, VCB tidak valid menolak, undo memulihkan", () => {
    let s = run([
      { type: "set_tool", tool: "sketch" },
      { type: "sketch_click", cursor: [0, 0, 0] },
      { type: "sketch_click", cursor: [2, 0, 0] },
      { type: "sketch_click", cursor: [2, 0, 1] },
      { type: "sketch_click", cursor: [0, 0, 1] },
      { type: "close_profile" },
      { type: "vcb_input", value: "2" },
      { type: "pushpull_commit" },
    ]);
    expect(meshVolume(s.mesh!)).toBeCloseTo(4, 9);

    const bad = reduceViewport({ ...s, vcb: "abc" }, { type: "pushpull_commit" });
    expect(bad.error).toBe("VCB tidak valid");
    expect(bad.solid).toEqual(s.solid);

    s = reduceViewport({ ...s, vcb: "1.5" }, { type: "pushpull_commit" });
    expect(s.error).toBeNull();
    expect(s.solid!.height).toBeCloseTo(3.5, 9);
    expect(meshVolume(s.mesh!)).toBeCloseTo(7, 9);
    expect(s.history).toHaveLength(1);

    const invalid = reduceViewport({ ...s, vcb: "-5" }, { type: "pushpull_commit" });
    expect(invalid.error).toContain("tidak valid");
    expect(invalid.solid!.height).toBeCloseTo(3.5, 9);

    s = reduceViewport(s, { type: "undo" });
    expect(s.solid!.height).toBeCloseTo(2, 9);
    expect(meshVolume(s.mesh!)).toBeCloseTo(4, 9);
  });

  it("close_profile menolak < 3 titik; klik di luar mode sketch diabaikan; section_move memperbarui posisi", () => {
    const s1 = run([{ type: "set_tool", tool: "sketch" }, { type: "sketch_click", cursor: [0, 0, 0] }, { type: "close_profile" }]);
    expect(s1.error).toContain("minimal 3 titik");
    expect(s1.tool).toBe("sketch");

    const s2 = run([{ type: "sketch_click", cursor: [1, 0, 1] }]);
    expect(s2.points).toEqual([]);

    const s3 = run([{ type: "section_move", position: 1.75 }]);
    expect(s3.section).toEqual({ axis: "x", position: 1.75 });
    const s3b = reduceViewport(s3, { type: "section_axis", axis: "z" });
    expect(s3b.section).toEqual({ axis: "z", position: 1.75 });

    const s4 = run([{ type: "pushpull_commit", distance: 1 }]);
    expect(s4.error).toContain("Belum ada profil");
    expect(reduceViewport(createViewportState(), { type: "undo" }).solid).toBeNull();
  });

  it("axis lock saat pointer_move menghasilkan snap sumbu", () => {
    const s = run([{ type: "set_tool", tool: "sketch" }, { type: "pointer_move", cursor: [5, 0.4, 0.3], axisLock: "x" }]);
    expect(s.lastSnap?.kind).toBe("axis");
    expect(s.lastSnap?.pos).toEqual([5, 0, 0]);
  });

  it("load_mesh memuat mesh impor, mengosongkan sketsa, dan memilih alat select", () => {
    const sketched = run([
      { type: "set_tool", tool: "sketch" },
      { type: "sketch_click", cursor: [0, 0, 0] },
      { type: "sketch_click", cursor: [2, 0, 0] },
      { type: "sketch_click", cursor: [2, 0, 1] },
      { type: "sketch_click", cursor: [0, 0, 1] },
      { type: "close_profile" },
      { type: "vcb_input", value: "2" },
      { type: "pushpull_commit" },
    ]);
    const imported = boxMesh(3, 1, 2);
    const s = reduceViewport(sketched, { type: "load_mesh", mesh: imported });
    expect(s.error).toBeNull();
    expect(s.mesh).toBe(imported);
    expect(s.solid).toBeNull();
    expect(s.profile).toBeNull();
    expect(s.points).toEqual([]);
    expect(s.vcb).toBe("");
    expect(s.tool).toBe("select");
    expect(s.history).toEqual([]);
    expect(meshVolume(s.mesh!)).toBeCloseTo(6, 9);
  });
});
