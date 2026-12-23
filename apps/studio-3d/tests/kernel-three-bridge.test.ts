import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { compileSceneV2, parseSceneV2 } from "../src/kernel/scene";
import { sceneToRootGroup } from "../src/kernel/threeBridge";
import { applyTriplanarPbr, disposeThreeGroup, materialToStandard, sceneToThreeGroup, sectionToClippingPlane } from "../src/kernel/threeBridge";

const sceneInput = {
  version: "2.0",
  name: "Rumah Bridge",
  materials: {
    beton: { baseColor: "#999999", roughness: 0.9, metalness: 0, opacity: 1, texture: "concrete" },
    kaca: { baseColor: "#88ccff", roughness: 0.1, metalness: 0, opacity: 0.4, texture: "none" },
  },
  nodes: [
    { id: "dinding", type: "box", size: [4, 3, 0.15], material: "beton" },
    { id: "jendela", type: "box", size: [1, 1, 0.3], at: [0, 1.5, 0], material: "kaca" },
    { id: "tiang", type: "cylinder", radius: 0.15, height: 3, segments: 16, at: [3, 0, 0] },
  ],
  booleans: [{ op: "subtract", target: "dinding", tool: "jendela" }],
  lights: [
    { id: "l1", type: "point", at: [0, 2.5, 1], intensity: 600, color: "#ffd9a0" },
    { id: "l2", type: "spot", at: [2, 3, 2], intensity: 400, color: "#ffffff", angle: 30 },
  ],
  sections: [{ id: "s1", axis: "x", position: 1.2 }],
};

describe("Jembatan kernel → Three.js", () => {
  const parsed = parseSceneV2(sceneInput);
  const compiled = compileSceneV2(parsed.scene!);
  const group = sceneToThreeGroup(compiled, parsed.scene!.materials);

  it("membuat satu mesh per node dengan geometri & material yang benar", () => {
    expect(compiled.errors).toEqual([]);
    const meshes = group.children.filter((c): c is THREE.Mesh => (c as THREE.Mesh).isMesh === true);
    expect(meshes.map((m) => m.name).sort()).toEqual(["dinding", "tiang"]);
    for (const m of meshes) {
      const geo = m.geometry as THREE.BufferGeometry;
      const pos = geo.getAttribute("position");
      expect(pos.count).toBeGreaterThan(0);
      expect(geo.getAttribute("normal")).toBeDefined();
      expect(geo.boundingBox).not.toBeNull();
      expect((m.material as THREE.MeshStandardMaterial).isMeshStandardMaterial).toBe(true);
    }
    const dinding = meshes.find((m) => m.name === "dinding")!;
    expect((dinding.material as THREE.MeshStandardMaterial).roughness).toBeCloseTo(0.9, 6);
    expect(dinding.userData.kernelV2).toBe(true);
  });

  it("menerapkan clipping plane section pada material dan meneruskan lampu", () => {
    const lights = group.children.filter((c) => (c as THREE.Light).isLight === true);
    expect(lights).toHaveLength(2);
    expect(lights.some((l) => (l as THREE.SpotLight).isSpotLight === true)).toBe(true);
    const dinding = group.children.find((c) => c.name === "dinding") as THREE.Mesh;
    const mat = dinding.material as THREE.MeshStandardMaterial;
    expect(mat.clippingPlanes).toHaveLength(1);
    const plane = mat.clippingPlanes![0];
    // keep x <= 1.2 → normal -X, constant 1.2
    expect(plane.normal.x).toBe(-1);
    expect(plane.constant).toBeCloseTo(1.2, 9);
    expect(plane.distanceToPoint(new THREE.Vector3(0, 0, 0))).toBeGreaterThan(0);
    expect(plane.distanceToPoint(new THREE.Vector3(2, 0, 0))).toBeLessThan(0);
    const flip = sectionToClippingPlane({ id: "f", axis: "y", position: 2, flip: true });
    expect(flip.normal.y).toBe(1);
    expect(flip.distanceToPoint(new THREE.Vector3(0, 3, 0))).toBeGreaterThan(0);
    expect(flip.distanceToPoint(new THREE.Vector3(0, 1, 0))).toBeLessThan(0);
  });

  it("opsi enableSections=false tidak memasang clipping plane; dispose melepas geometri", () => {
    const noCut = sceneToThreeGroup(compiled, parsed.scene!.materials, { enableSections: false });
    const dinding = noCut.children.find((c) => c.name === "dinding") as THREE.Mesh;
    expect((dinding.material as THREE.MeshStandardMaterial).clippingPlanes).toBeNull();
    expect(disposeThreeGroup(noCut)).toBe(2);
  });

  it("sceneToRootGroup menyertakan lampu adegan dalam group utama bersatuan mm", () => {
    const root = sceneToRootGroup(parseSceneV2({
      version: "2.0",
      nodes: [{ id: "b", type: "box", size: [1, 1, 1] }],
      lights: [{ id: "lamp", type: "point", at: [1, 2, 3], intensity: 400 }],
    }).scene!);
    expect(root).not.toBeNull();
    expect(root!.scale.x).toBe(1000);
    expect(root!.getObjectByName("lamp")).toBeDefined();
  });

  it("material bertekstur memasang shader PBR triplanar; tekstur none tidak", () => {
    const wood = materialToStandard({ baseColor: "#b08a60", roughness: 0.8, metalness: 0, opacity: 1, texture: "wood" });
    const shader = {
      vertexShader: "#include <common>\n#include <begin_vertex>",
      fragmentShader: "#include <common>\n#include <map_fragment>",
      uniforms: {} as Record<string, { value: unknown }>,
    };
    wood.onBeforeCompile(shader as never, null as never);
    expect(shader.vertexShader).toContain("vTriPos");
    expect(shader.vertexShader).toContain("objectNormal");
    expect(shader.fragmentShader).toContain("triPattern");
    expect(shader.uniforms.uTriPattern.value).toBe(1);
    expect(shader.uniforms.uTriStrength.value).toBeCloseTo(0.2, 9);
    expect(wood.customProgramCacheKey()).toContain("triplanar:wood");

    const none = materialToStandard({ baseColor: "#ffffff", roughness: 0.5, metalness: 0, opacity: 1, texture: "none" });
    expect(none.onBeforeCompile).toBe(new THREE.MeshStandardMaterial().onBeforeCompile);
    expect(applyTriplanarPbr(none, { texture: "none" })).toBe(none);
  });
});
