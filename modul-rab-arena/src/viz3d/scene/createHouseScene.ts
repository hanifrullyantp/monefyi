import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { BuildingModel, FacadeSpec, SpecState } from "../../data/types";
import { buildHouse, type BuiltScene } from "../buildingMesh";
import {
  acquireSharedMaterials,
  createHouseMaterials,
  normalizeQuality,
  releaseSharedMaterials,
  type LegacyQuality,
  type QualityInput,
  type SceneQuality,
} from "./materials";

export type { SceneQuality, LegacyQuality, QualityInput };
export { normalizeQuality, releaseSharedMaterials };

export type CameraPreset = "isometrik" | "depan" | "samping" | "atas";

export interface CreateHouseSceneOptions {
  model: BuildingModel;
  facade?: FacadeSpec;
  spec?: SpecState;
  quality?: QualityInput;
  size: { width: number; height: number };
  exploded?: boolean;
  cutaway?: boolean;
  preset?: CameraPreset;
  wireframe?: boolean;
  renderer?: THREE.WebGLRenderer;
  envTexture?: THREE.Texture | null;
}

export interface HouseSceneLights {
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  rim: THREE.DirectionalLight;
  fill: THREE.DirectionalLight;
}

export interface HouseSceneStats {
  quality: SceneQuality;
  shadows: boolean;
  meshCount: number;
  triangleCount: number;
  geometryCount: number;
  textureCount: number;
  materialCount: number;
  kindCounts: Record<string, number>;
}

export interface HouseSceneResult {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  buildingGroup: THREE.Group;
  studioGroup: THREE.Group;
  lights: HouseSceneLights;
  stats: HouseSceneStats;
  warnings: string[];
  getCameraPose: (preset: CameraPreset, aspectOverride?: number) => { position: THREE.Vector3; target: THREE.Vector3 };
  dispose: () => void;
}

const PRESET_DIRECTIONS: Record<CameraPreset, [number, number, number]> = {
  isometrik: [0.76, 0.56, -0.92],
  depan: [0, 0.22, -1],
  samping: [1, 0.24, -0.06],
  atas: [0.001, 1, -0.02],
};

const FOV_DEG = 35;

/** Konfigurasi renderer seragam antara House3D interaktif dan thumbnail offscreen. */
export function configureStudioRenderer(renderer: THREE.WebGLRenderer, quality: SceneQuality) {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = quality === "rendah" ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = quality === "rendah" ? 1.0 : 1.08;
  renderer.shadowMap.enabled = quality !== "rendah";
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 0);
}

const sharedEnvCache = new WeakMap<THREE.WebGLRenderer, THREE.WebGLRenderTarget>();

/** Bangkitkan dan cache RoomEnvironment PMREM per renderer agar konsisten dan hemat waktu. */
export function acquireSharedEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture | null {
  const existing = sharedEnvCache.get(renderer);
  if (existing) return existing.texture;
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment();
    const envRT = pmrem.fromScene(envScene, 0.04);
    envScene.dispose();
    pmrem.dispose();
    sharedEnvCache.set(renderer, envRT);
    return envRT.texture;
  } catch {
    return null;
  }
}

export function releaseSharedEnvironment(renderer: THREE.WebGLRenderer) {
  const rt = sharedEnvCache.get(renderer);
  if (rt) {
    rt.dispose();
    sharedEnvCache.delete(renderer);
  }
}

let totalDisposeCalls = 0;
let totalRenderCalls = 0;

export function isDebug3dEnabled(): boolean {
  const isDev = Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);
  if (isDev) return true;
  if (typeof window !== "undefined" && window.location?.search?.includes("debug3d=1")) return true;
  return false;
}

export function updateDebug3dStats(
  renderer: THREE.WebGLRenderer | null,
  opts: { disposed?: boolean; rendered?: boolean; quality?: SceneQuality } = {},
) {
  if (opts.disposed) totalDisposeCalls++;
  if (opts.rendered) totalRenderCalls++;
  if (!isDebug3dEnabled() || typeof window === "undefined") return;
  const mem = renderer?.info?.memory;
  const w = window as unknown as {
    __rab3dStats?: {
      geometries: number;
      textures: number;
      programs: number;
      disposeCalls: number;
      renderCalls: number;
      quality?: SceneQuality;
    };
  };
  w.__rab3dStats = {
    geometries: mem?.geometries ?? 0,
    textures: mem?.textures ?? 0,
    programs: renderer?.info?.programs?.length ?? 0,
    disposeCalls: totalDisposeCalls,
    renderCalls: totalRenderCalls,
    quality: opts.quality ?? w.__rab3dStats?.quality,
  };
}

function computeBoxPose(
  bounds: THREE.Box3,
  preset: CameraPreset,
  aspect: number,
): { position: THREE.Vector3; target: THREE.Vector3 } {
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  if (bounds.isEmpty()) {
    center.set(0, 1.5, 0);
    size.set(8, 4, 8);
  } else {
    bounds.getCenter(center);
    bounds.getSize(size);
  }

  const raw = PRESET_DIRECTIONS[preset] ?? PRESET_DIRECTIONS.isometrik;
  const dir = new THREE.Vector3(raw[0], raw[1], raw[2]).normalize();
  const worldUp = Math.abs(dir.y) > 0.98 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(worldUp, dir).normalize();
  const camUp = new THREE.Vector3().crossVectors(dir, right).normalize();

  // Proyeksi 8 sudut AABB ke basis kamera (O(1), tanpa scan vertex CPU)
  const min = bounds.min;
  const max = bounds.max;
  let maxRight = 0;
  let maxUp = 0;
  let maxDepth = 0;
  const pt = new THREE.Vector3();
  for (let ix = 0; ix < 2; ix++) {
    for (let iy = 0; iy < 2; iy++) {
      for (let iz = 0; iz < 2; iz++) {
        pt.set(ix ? max.x : min.x, iy ? max.y : min.y, iz ? max.z : min.z).sub(center);
        maxRight = Math.max(maxRight, Math.abs(pt.dot(right)));
        maxUp = Math.max(maxUp, Math.abs(pt.dot(camUp)));
        maxDepth = Math.max(maxDepth, Math.abs(pt.dot(dir)));
      }
    }
  }

  const vFov = THREE.MathUtils.degToRad(FOV_DEG);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(0.25, aspect));
  const distV = maxUp / Math.tan(vFov / 2);
  const distH = maxRight / Math.tan(hFov / 2);
  const dist = Math.max(7.0, Math.max(distV, distH) * 1.02 + maxDepth * 0.35);

  const target = center.clone();
  const position = target.clone().addScaledVector(dir, dist);
  return { position, target };
}

/**
 * Pipeline scene 3D terpadu untuk preview thumbnail offscreen dan House3D interaktif.
 */
export function createHouseScene(opts: CreateHouseSceneOptions): HouseSceneResult {
  const {
    model,
    facade,
    spec,
    size,
    exploded = false,
    cutaway = false,
    preset = "isometrik",
    wireframe = false,
    renderer,
    envTexture,
  } = opts;

  const quality = normalizeQuality(opts.quality, renderer?.capabilities, renderer?.getContext());
  const shadows = quality !== "rendah";
  const aspect = Math.max(0.2, size.width / Math.max(1, size.height));

  const usingSharedMats = Boolean(renderer);
  const matOpts = {
    facade,
    spec,
    quality,
    roofType: facade?.roofType ?? model.roof.type,
    wireframe,
    cutaway,
  };
  const mats = renderer ? acquireSharedMaterials(renderer, matOpts) : createHouseMaterials(matOpts);

  const built: BuiltScene = buildHouse(model, facade, spec, {
    exploded,
    shadows,
    wireframe,
    cutaway,
    quality,
    materials: mats,
    includeScenery: true,
  });

  const scene = new THREE.Scene();
  scene.add(built.group);

  // Environment map prosedural (skip di preset rendah demi FPS maksimum di software/low-end GPU)
  let ownedEnvRT: THREE.WebGLRenderTarget | null = null;
  if (quality !== "rendah") {
    if (envTexture) {
      scene.environment = envTexture;
      scene.environmentIntensity = 0.65;
    } else if (renderer) {
      try {
        const pmrem = new THREE.PMREMGenerator(renderer);
        const envScene = new RoomEnvironment();
        ownedEnvRT = pmrem.fromScene(envScene, 0.04);
        envScene.dispose();
        pmrem.dispose();
        scene.environment = ownedEnvRT.texture;
        scene.environmentIntensity = 0.65;
      } catch {
        ownedEnvRT = null;
      }
    }
  }

  // Pencahayaan identik untuk House3D & thumbnail
  const hemi = new THREE.HemisphereLight("#FBFFFD", "#859D8E", quality === "rendah" ? 1.85 : 1.28);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight("#FFF5E0", 2.15);
  sun.position.set(-11, 18, -13);
  sun.castShadow = shadows;
  if (shadows) {
    const mapSize = quality === "tinggi" ? 2048 : 1024;
    sun.shadow.mapSize.set(mapSize, mapSize);
    sun.shadow.camera.left = -16;
    sun.shadow.camera.right = 16;
    sun.shadow.camera.top = 16;
    sun.shadow.camera.bottom = -16;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 65;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.025;
  }
  scene.add(sun);

  const rim = new THREE.DirectionalLight("#CFE9FF", 0.65);
  rim.position.set(12, 9, 11);
  scene.add(rim);

  const fill = new THREE.DirectionalLight("#EBF8F1", 0.42);
  fill.position.set(8, 4, -12);
  scene.add(fill);

  // Hitung bounding box bangunan + plinth (abaikan bidang ShadowMaterial raksasa)
  built.group.updateMatrixWorld(true);
  const focusBounds = new THREE.Box3();
  const meshBox = new THREE.Box3();
  const kindCounts: Record<string, number> = {};
  const uniqueGeos = new Set<THREE.BufferGeometry>();
  let meshCount = 0;
  let triangleCount = 0;

  built.group.traverse((obj) => {
    const kind = obj.userData?.kind as string | undefined;
    if (kind) kindCounts[kind] = (kindCounts[kind] ?? 0) + 1;
    if (!(obj instanceof THREE.Mesh)) return;
    meshCount++;
    uniqueGeos.add(obj.geometry);
    const pos = obj.geometry.getAttribute("position");
    if (obj.geometry.index) triangleCount += obj.geometry.index.count / 3;
    else if (pos) triangleCount += pos.count / 3;

    if (obj.material instanceof THREE.ShadowMaterial) return;
    if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
    if (obj.geometry.boundingBox) {
      meshBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
      focusBounds.union(meshBox);
    }
  });

  const getCameraPose = (targetPreset: CameraPreset, overrideAspect?: number) =>
    computeBoxPose(focusBounds, targetPreset, overrideAspect ?? aspect);

  const initialPose = getCameraPose(preset);
  const camDist = initialPose.position.distanceTo(initialPose.target);
  const camera = new THREE.PerspectiveCamera(FOV_DEG, aspect, 0.1, Math.max(240, camDist * 6));
  camera.position.copy(initialPose.position);
  camera.lookAt(initialPose.target);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();

  const stats: HouseSceneStats = {
    quality,
    shadows,
    meshCount,
    triangleCount: Math.round(triangleCount),
    geometryCount: uniqueGeos.size,
    textureCount: mats.textures.length,
    materialCount: mats.materials.length,
    kindCounts,
  };

  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    built.dispose();
    if (!usingSharedMats) mats.dispose();
    sun.shadow.map?.dispose();
    if (ownedEnvRT) {
      ownedEnvRT.dispose();
      ownedEnvRT = null;
    }
    scene.environment = null;
    scene.clear();
  };

  return {
    scene,
    camera,
    buildingGroup: built.group,
    studioGroup: built.studioGroup,
    lights: { hemi, sun, rim, fill },
    stats,
    warnings: built.warnings,
    getCameraPose,
    dispose,
  };
}
