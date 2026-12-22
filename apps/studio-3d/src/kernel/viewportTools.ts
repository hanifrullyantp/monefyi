import type { TriMesh, Vec3 } from "./mesh";
import type { Vec2 } from "./profile";
import type { SectionAxis } from "./section";
import { inferSnap, parseVcb, pushPull, sketchOnFace, sketchToMesh, type SketchSolid, type SnapResult, type SnapTarget } from "./sketch";

export type ViewportTool = "select" | "sketch" | "pushpull" | "section";

/** State murni alat viewport SketchUp-style; dirender oleh kanvas Three.js. */
export interface ViewportState {
  tool: ViewportTool;
  planeY: number;
  points: Vec2[];
  profile: Vec2[] | null;
  solid: SketchSolid | null;
  mesh: TriMesh | null;
  vcb: string;
  lastSnap: SnapResult | null;
  section: { axis: SectionAxis; position: number };
  history: SketchSolid[];
  error: string | null;
}

export interface ViewportContext {
  snapTargets?: SnapTarget[];
  tolerance?: number;
}

export type ViewportAction =
  | { type: "set_tool"; tool: ViewportTool }
  | { type: "pointer_move"; cursor: Vec3; axisLock?: "x" | "y" | "z" }
  | { type: "sketch_click"; cursor: Vec3 }
  | { type: "close_profile" }
  | { type: "vcb_input"; value: string }
  | { type: "pushpull_commit"; distance?: number }
  | { type: "section_move"; position: number }
  | { type: "section_axis"; axis: SectionAxis }
  | { type: "load_mesh"; mesh: TriMesh }
  | { type: "undo" };

export function createViewportState(
  init: Partial<Pick<ViewportState, "planeY" | "section">> = {},
): ViewportState {
  return {
    tool: "select",
    planeY: init.planeY ?? 0,
    points: [],
    profile: null,
    solid: null,
    mesh: null,
    vcb: "",
    lastSnap: null,
    section: init.section ?? { axis: "x", position: 0 },
    history: [],
    error: null,
  };
}

export function reduceViewport(state: ViewportState, action: ViewportAction, ctx: ViewportContext = {}): ViewportState {
  switch (action.type) {
    case "set_tool":
      return { ...state, tool: action.tool, error: null };
    case "vcb_input":
      return { ...state, vcb: action.value };
    case "pointer_move": {
      const snap = inferSnap(action.cursor, ctx.snapTargets ?? [], {
        tolerance: ctx.tolerance,
        axisLock: action.axisLock,
      });
      return { ...state, lastSnap: snap };
    }
    case "sketch_click": {
      if (state.tool !== "sketch") return state;
      const pos = state.lastSnap?.pos ?? action.cursor;
      const pt: Vec2 = [pos[0], pos[2]];
      const last = state.points[state.points.length - 1];
      if (last && Math.hypot(last[0] - pt[0], last[1] - pt[1]) < 1e-6) return state;
      return { ...state, points: [...state.points, pt], error: null };
    }
    case "close_profile": {
      if (state.points.length < 3) return { ...state, error: "Profil butuh minimal 3 titik" };
      return { ...state, profile: state.points, points: [], tool: "pushpull", error: null };
    }
    case "pushpull_commit": {
      const distance = action.distance ?? parseVcb(state.vcb)?.meters;
      if (distance === undefined || !Number.isFinite(distance)) {
        return { ...state, error: "VCB tidak valid" };
      }
      try {
        let next: SketchSolid;
        if (state.profile) next = sketchOnFace(state.profile, state.planeY, distance);
        else if (state.solid) next = pushPull(state.solid, distance);
        else return { ...state, error: "Belum ada profil atau padatan untuk Push/Pull" };
        return {
          ...state,
          solid: next,
          mesh: sketchToMesh(next),
          profile: null,
          vcb: "",
          error: null,
          history: state.solid ? [...state.history, state.solid] : state.history,
        };
      } catch (err) {
        return { ...state, error: err instanceof Error ? err.message : String(err) };
      }
    }
    case "section_move":
      return { ...state, section: { ...state.section, position: action.position } };
    case "section_axis":
      return { ...state, section: { ...state.section, axis: action.axis } };
    case "load_mesh":
      return {
        ...state,
        mesh: action.mesh,
        solid: null,
        profile: null,
        points: [],
        vcb: "",
        lastSnap: null,
        tool: "select",
        history: [],
        error: null,
      };
    case "undo": {
      if (!state.history.length) return state;
      const history = state.history.slice(0, -1);
      const solid = state.history[state.history.length - 1];
      return { ...state, history, solid, mesh: sketchToMesh(solid), profile: null, error: null };
    }
  }
}
