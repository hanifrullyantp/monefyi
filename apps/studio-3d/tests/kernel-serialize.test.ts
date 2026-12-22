import { describe, expect, it } from "vitest";
import { compileSceneV2, parseSceneV2, type FroyekSceneV2 } from "../src/kernel/scene";
import { parseFroyekDsl } from "../src/kernel/dsl";
import { sceneFromSketchSolid, serializeFroyekDsl, serializeSceneV2 } from "../src/kernel/serialize";
import { sketchToMesh } from "../src/kernel/sketch";
import { meshVolume } from "../src/kernel/mesh";

const sceneInput: FroyekSceneV2 = {
  version: "2.0",
  name: "Rumah Tropis Uji",
  units: "m",
  materials: {
    "beton halus": { baseColor: "#d8d2c7", roughness: 0.72, metalness: 0.03, opacity: 1, texture: "concrete" },
    kayu: { baseColor: "#b08a60", roughness: 0.8, metalness: 0, opacity: 1, texture: "wood" },
  },
  nodes: [
    {
      id: "dinding",
      type: "box",
      at: [0, 1.5, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      material: "beton halus",
      size: [6, 3, 0.2],
      modifiers: [],
    },
    {
      id: "tiang-1",
      type: "cylinder",
      at: [2, 1.5, 2],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      material: "kayu",
      radius: 0.15,
      height: 3,
      segments: 24,
      modifiers: [{ kind: "array", count: 3, offset: [1.2, 0, 0] }],
    },
    {
      id: "atap",
      type: "prism",
      at: [0, 3, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      material: "kayu",
      profile: [[-3.2, -1], [3.2, -1], [0, 1.2]],
      height: 0.15,
      modifiers: [{ kind: "mirror", axis: "x" }],
    },
    {
      id: "pipa",
      type: "sweep",
      at: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      profile: [[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1]],
      path: [[0, 2.4, 0], [2, 2.4, 0], [2, 2.4, 2]],
      closed: false,
      modifiers: [],
    },
    {
      id: "vas",
      type: "lathe",
      at: [0, 0, -2],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      material: "beton halus",
      profile: [[1, 0], [1, 2]],
      segments: 24,
      modifiers: [],
    },
    {
      id: "potong",
      type: "box",
      at: [1, 1.5, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      size: [0.8, 0.8, 1],
      modifiers: [],
    },
    {
      id: "arsip",
      type: "box",
      at: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      size: [1, 1, 1],
      hidden: true,
      modifiers: [],
    },
  ],
  booleans: [{ op: "subtract", target: "dinding", tool: "potong" }],
  lights: [{ id: "lampu", type: "point", at: [0, 2.6, 0], intensity: 600, color: "#fff4e0", castShadow: true }],
  sections: [{ id: "pot-A", axis: "z", position: 0.5 }],
  camera: { at: [8, 6, 10], target: [0, 1.5, 0], fov: 45 },
};

describe("serialize FroyekSceneV2 & FroyekDSL", () => {
  it("JSON V2 round-trip lewat parseSceneV2 tanpa error", () => {
    const json = serializeSceneV2(sceneInput);
    const parsed = parseSceneV2(JSON.parse(json));
    expect(parsed.errors).toEqual([]);
    expect(parsed.scene).toEqual(sceneInput);
  });

  it("DSL .f3d round-trip mempertahankan node, material, modifier, boolean, light, section, camera", () => {
    const dsl = serializeFroyekDsl(sceneInput);
    const parsed = parseFroyekDsl(dsl);
    expect(parsed.errors).toEqual([]);
    expect(parsed.scene).not.toBeNull();
    expect(parsed.scene!.name).toBe(sceneInput.name);
    expect(Object.keys(parsed.scene!.materials).sort()).toEqual(["beton_halus", "kayu"]);
    expect(parsed.scene!.nodes.map((n) => n.id)).toEqual(["dinding", "tiang-1", "atap", "pipa", "vas", "potong", "arsip"]);
    expect(parsed.scene!.nodes[0].material).toBe("beton_halus");
    expect(parsed.scene!.nodes[1].modifiers).toEqual([{ kind: "array", count: 3, offset: [1.2, 0, 0] }]);
    expect(parsed.scene!.nodes[2].modifiers).toEqual([{ kind: "mirror", axis: "x" }]);
    expect(parsed.scene!.nodes[6].hidden).toBe(true);
    expect(parsed.scene!.booleans).toEqual([{ op: "subtract", target: "dinding", tool: "potong" }]);
    expect(parsed.scene!.lights[0]).toMatchObject({ id: "lampu", type: "point", intensity: 600, castShadow: true });
    expect(parsed.scene!.sections).toEqual([{ id: "pot-A", axis: "z", position: 0.5 }]);
    expect(parsed.scene!.camera).toEqual(sceneInput.camera);
  });

  it("adegan hasil serialize DSL menghasilkan geometri terkompilasi yang sama", () => {
    const fromJson = compileSceneV2(parseSceneV2(JSON.parse(serializeSceneV2(sceneInput))).scene!);
    const fromDsl = compileSceneV2(parseFroyekDsl(serializeFroyekDsl(sceneInput)).scene!);
    expect(fromJson.errors).toEqual([]);
    expect(fromDsl.errors).toEqual([]);
    expect(fromDsl.stats.triangleCount).toBe(fromJson.stats.triangleCount);
    expect(fromDsl.stats.volumeM3).toBeCloseTo(fromJson.stats.volumeM3, 6);
  });

  it("sceneFromSketchSolid menghasilkan padatan dengan volume sama seperti sketsa", () => {
    const solid = {
      profile: [[-1.5, -1], [1.5, -1], [1.5, 1], [-1.5, 1]] as [number, number][],
      baseY: 0,
      height: 2.6,
    };
    const scene = sceneFromSketchSolid(solid);
    const compiled = compileSceneV2(scene);
    expect(compiled.errors).toEqual([]);
    expect(compiled.stats.volumeM3).toBeCloseTo(meshVolume(sketchToMesh(solid)), 6);
    const round = parseFroyekDsl(serializeFroyekDsl(scene));
    expect(round.errors).toEqual([]);
    expect(compileSceneV2(round.scene!).stats.volumeM3).toBeCloseTo(compiled.stats.volumeM3, 6);
  });
});
