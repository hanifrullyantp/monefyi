import * as THREE from "three";
import type { BuildingModel, FacadeSpec, SpecState } from "../data/types";
import {
  acquireSharedEnvironment,
  configureStudioRenderer,
  createHouseScene,
  normalizeQuality,
  releaseSharedEnvironment,
  releaseSharedMaterials,
  updateDebug3dStats,
  type CameraPreset,
  type QualityInput,
  type SceneQuality,
} from "./scene/createHouseScene";

/**
 * Satu renderer offscreen bersama untuk thumbnail kartu proyek.
 * Menggunakan pipeline `createHouseScene` yang identik dengan `House3D.tsx`.
 */
let renderer: THREE.WebGLRenderer | null = null;
let rendererQuality: SceneQuality | null = null;
let unavailable = false;
const cache = new Map<string, string>();
let queue: Promise<unknown> = Promise.resolve();

export function thumbnailKey(
  model: BuildingModel,
  facade?: FacadeSpec,
  spec?: SpecState,
  quality?: QualityInput,
) {
  const q = normalizeQuality(quality ?? "auto");
  const s = JSON.stringify([
    model.levels,
    model.rooms,
    model.floors,
    model.roof,
    model.finishing,
    model.carport,
    model.openings ?? null,
    model.furniture ?? null,
    facade ?? null,
    spec ?? null,
    q,
  ]);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return `studio-3-${(h >>> 0).toString(36)}`;
}

function getRenderer(width: number, height: number, quality: SceneQuality): THREE.WebGLRenderer | null {
  if (unavailable) return null;
  if (renderer && rendererQuality === quality) {
    renderer.setSize(width, height, false);
    return renderer;
  }
  if (renderer) {
    disposeThumbnailRenderer();
  }
  try {
    const canvas = document.createElement("canvas");
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: quality !== "rendah",
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    configureStudioRenderer(renderer, quality);
    rendererQuality = quality;
    return renderer;
  } catch {
    unavailable = true;
    return null;
  }
}

export function disposeThumbnailRenderer() {
  if (!renderer) return;
  releaseSharedMaterials(renderer);
  releaseSharedEnvironment(renderer);
  renderer.dispose();
  renderer.forceContextLoss();
  updateDebug3dStats(renderer, { disposed: true });
  renderer = null;
  rendererQuality = null;
}

export interface RenderThumbnailOptions {
  quality?: QualityInput;
  width?: number;
  height?: number;
  preset?: CameraPreset;
  exploded?: boolean;
  cutaway?: boolean;
  bypassCache?: boolean;
}

export function renderThumbnail(
  model: BuildingModel,
  facade?: FacadeSpec,
  spec?: SpecState,
  opts: RenderThumbnailOptions = {},
): Promise<string | null> {
  const width = opts.width ?? 840;
  const height = opts.height ?? 400;
  const preset = opts.preset ?? "isometrik";
  const quality = normalizeQuality(opts.quality ?? "auto");
  const key = `${thumbnailKey(model, facade, spec, quality)}-${width}x${height}-${preset}-${opts.exploded ? 1 : 0}-${opts.cutaway ? 1 : 0}`;

  if (!opts.bypassCache) {
    const hit = cache.get(key);
    if (hit) return Promise.resolve(hit);
  }

  const job = queue.then(
    () =>
      new Promise<string | null>((resolve) => {
        const r = getRenderer(width, height, quality);
        if (!r) return resolve(null);

        const resolvedQ = normalizeQuality(opts.quality ?? "auto", r.capabilities, r.getContext());
        const envTexture = resolvedQ !== "rendah" ? acquireSharedEnvironment(r) : null;
        const built = createHouseScene({
          model,
          facade,
          spec,
          quality: resolvedQ,
          size: { width, height },
          preset,
          exploded: opts.exploded,
          cutaway: opts.cutaway,
          renderer: r,
          envTexture,
        });

        try {
          r.render(built.scene, built.camera);
          const url = r.domElement.toDataURL("image/png");
          if (!opts.bypassCache) cache.set(key, url);
          updateDebug3dStats(r, { rendered: true, quality: resolvedQ });
          resolve(url);
        } catch {
          resolve(null);
        } finally {
          built.dispose();
          updateDebug3dStats(r, { disposed: true, quality: resolvedQ });
        }
      }),
  );
  queue = job.catch(() => null);
  return job;
}
