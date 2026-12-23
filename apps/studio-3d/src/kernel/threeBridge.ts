import * as THREE from "three";
import type { TriMesh } from "./mesh";
import { compileSceneV2, type CompiledSceneV2, type FroyekLight, type FroyekMaterial, type FroyekSceneV2, type SectionSchemaLike } from "./scene";

export function meshToBufferGeometry(mesh: TriMesh): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(mesh.positions, 3));
  geometry.setIndex(mesh.indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

const TRIPLANAR_PATTERN_ID: Record<FroyekMaterial["texture"], number> = {
  none: 0,
  triplanar: 0,
  wood: 1,
  tile: 2,
  concrete: 3,
  metal: 4,
};

export interface TriplanarOptions {
  /** Ubin tekstur prosedural per meter (default 1). */
  scale?: number;
  /** Kekuatan modulasi warna 0..1 (default 0.2). */
  strength?: number;
}

/**
 * Tekstur PBR triplanar prosedural tanpa UV: memilih proyeksi bidang XY/XZ/YZ
 * dari posisi & normal dunia (blend pangkat-4), seperti shader triplanar Blender.
 */
export function applyTriplanarPbr(
  material: THREE.MeshStandardMaterial,
  mat: Pick<FroyekMaterial, "texture">,
  opts: TriplanarOptions = {},
): THREE.MeshStandardMaterial {
  if (mat.texture === "none") return material;
  const scale = opts.scale ?? 1;
  const strength = opts.strength ?? 0.2;
  const pattern = TRIPLANAR_PATTERN_ID[mat.texture];
  const cacheKey = `triplanar:${mat.texture}:${scale}:${strength}`;
  material.customProgramCacheKey = () => cacheKey;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTriScale = { value: scale };
    shader.uniforms.uTriStrength = { value: strength };
    shader.uniforms.uTriPattern = { value: pattern };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vTriPos;\nvarying vec3 vTriNormal;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvTriPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvTriNormal = normalize(mat3(modelMatrix) * objectNormal);",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vTriPos;
varying vec3 vTriNormal;
uniform float uTriScale;
uniform float uTriStrength;
uniform float uTriPattern;
float triHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float triNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = triHash(i);
  float b = triHash(i + vec2(1.0, 0.0));
  float c = triHash(i + vec2(0.0, 1.0));
  float d = triHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float triPattern(vec2 uv) {
  if (uTriPattern < 0.5) return triNoise(uv * 4.0) * 0.5 + triNoise(uv * 13.0) * 0.5;
  if (uTriPattern < 1.5) return triNoise(vec2(uv.x * 18.0, uv.y * 2.5));
  if (uTriPattern < 2.5) {
    vec2 g = abs(fract(uv * 2.0) - 0.5);
    return smoothstep(0.46, 0.5, max(g.x, g.y));
  }
  if (uTriPattern < 3.5) return triNoise(uv * 9.0) * 0.7 + triNoise(uv * 31.0) * 0.3;
  return smoothstep(0.35, 0.65, triNoise(vec2(uv.x * 40.0, uv.y * 3.0)));
}`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
{
  vec3 tw = pow(abs(normalize(vTriNormal)), vec3(4.0));
  tw /= max(tw.x + tw.y + tw.z, 1e-5);
  vec2 uvx = vTriPos.zy * uTriScale;
  vec2 uvy = vTriPos.xz * uTriScale;
  vec2 uvz = vTriPos.xy * uTriScale;
  float tp = triPattern(uvx) * tw.x + triPattern(uvy) * tw.y + triPattern(uvz) * tw.z;
  diffuseColor.rgb *= 1.0 + (tp - 0.5) * 2.0 * uTriStrength;
}`,
      );
  };
  material.needsUpdate = true;
  return material;
}

export function materialToStandard(mat: FroyekMaterial): THREE.MeshStandardMaterial {
  const emissive = mat.emissive ? new THREE.Color(mat.emissive) : new THREE.Color(0x000000);
  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color(mat.baseColor),
    roughness: mat.roughness,
    metalness: mat.metalness,
    transparent: mat.opacity < 1,
    opacity: mat.opacity,
    emissive,
    emissiveIntensity: mat.emissiveIntensity ?? (mat.emissive ? 1 : 0),
    side: THREE.DoubleSide,
  });
  return applyTriplanarPbr(material, mat);
}

/** Bidang klip Three.js: mempertahankan sisi `coord <= position` (atau `>=` bila flip). */
export function sectionToClippingPlane(section: SectionSchemaLike): THREE.Plane {
  const normal = new THREE.Vector3(0, 0, 0);
  const axis = section.axis === "x" ? "x" : section.axis === "y" ? "y" : "z";
  normal[axis] = section.flip ? 1 : -1;
  const constant = section.flip ? -section.position : section.position;
  return new THREE.Plane(normal, constant);
}

export function lightToThree(light: FroyekLight): THREE.Light {
  const color = new THREE.Color(light.color);
  if (light.type === "spot") {
    const spot = new THREE.SpotLight(color, light.intensity, light.distance ?? 0, ((light.angle ?? 45) * Math.PI) / 180, 0.4);
    spot.name = light.id;
    spot.position.set(light.at[0], light.at[1], light.at[2]);
    spot.castShadow = light.castShadow ?? false;
    return spot;
  }
  // RectAreaLight butuh RectAreaLightUniformsLib; area diperkirakan sebagai PointLight.
  const point = new THREE.PointLight(color, light.intensity, light.distance ?? 0);
  point.name = light.id;
  point.position.set(light.at[0], light.at[1], light.at[2]);
  point.castShadow = light.castShadow ?? false;
  return point;
}

export interface SceneThreeOptions {
  /** Aktifkan section cut sebagai clipping plane global (default true). */
  enableSections?: boolean;
  /** Sertakan lampu adegan (default true; matikan saat menumpuk di viewport utama). */
  includeLights?: boolean;
}

/**
 * Jembatan kernel → Three.js: mengubah hasil compileSceneV2 menjadi THREE.Group
 * berisi mesh per node (material PBR MeshStandardMaterial), lampu, dan clipping plane section.
 */
export function sceneToThreeGroup(
  compiled: CompiledSceneV2,
  materials: FroyekSceneV2["materials"],
  opts: SceneThreeOptions = {},
): THREE.Group {
  const group = new THREE.Group();
  group.name = compiled.sceneName;
  const planes = opts.enableSections === false ? [] : compiled.sections.map(sectionToClippingPlane);
  const matCache = new Map<string, THREE.MeshStandardMaterial>();
  for (const node of Object.values(compiled.nodes)) {
    const matKey = materials[node.material] ? node.material : "__default__";
    let material = matCache.get(matKey);
    if (!material) {
      material = materials[node.material]
        ? materialToStandard(materials[node.material])
        : materialToStandard({ baseColor: "#cccccc", roughness: 0.7, metalness: 0, opacity: 1, texture: "triplanar" });
      matCache.set(matKey, material);
    }
    const mesh = new THREE.Mesh(meshToBufferGeometry(node.mesh), material);
    mesh.name = node.nodeId;
    mesh.userData.materialId = node.material;
    mesh.userData.kernelV2 = true;
    if (planes.length) {
      material.clippingPlanes = planes;
      material.clipShadows = true;
    }
    group.add(mesh);
  }
  if (opts.includeLights !== false) for (const light of compiled.lights) group.add(lightToThree(light));
  return group;
}

/**
 * Compile FroyekSceneV2 lalu bungkus group untuk root viewport utama (root ber-skala 0.001 mm→m).
 * Mengembalikan null jika ada error kompilasi atau geometri kosong.
 */
export function sceneToRootGroup(scene: FroyekSceneV2, opts: SceneThreeOptions & { scaleToMmRoot?: number } = {}): THREE.Group | null {
  const compiled = compileSceneV2(scene);
  if (compiled.errors.length || compiled.stats.triangleCount === 0) return null;
  const wrap = new THREE.Group();
  wrap.name = `kernel:${scene.name}`;
  wrap.scale.setScalar(opts.scaleToMmRoot ?? 1000);
  wrap.userData.kernelScene = true;
  wrap.add(sceneToThreeGroup(compiled, scene.materials, opts));
  return wrap;
}

export function disposeThreeGroup(group: THREE.Object3D): number {
  let disposed = 0;
  const materials = new Set<THREE.Material>();
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
      disposed++;
    }
    if (mesh.material) {
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(m);
    }
  });
  for (const m of materials) m.dispose();
  return disposed;
}
