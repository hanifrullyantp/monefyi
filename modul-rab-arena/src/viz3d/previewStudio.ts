import * as THREE from "three";
import type { BuildingModel, FacadeSpec, SpecState } from "../data/types";
import { boundingBox } from "../geometry/polygon";
import { createHouseScene } from "./scene/createHouseScene";

/**
 * Wrapper kompatibilitas studio preview.
 * V-06: Tidak menimpa warna atap/pintu/jendela dari `facade`/`spec`,
 * dan mendelegasikan stage ke pipeline terpadu `createHouseScene`.
 */
export function previewStudio(
  model: BuildingModel,
  building?: THREE.Group,
  opts?: { facade?: FacadeSpec; spec?: SpecState },
) {
  const fp = model.levels[0]?.footprint.points ?? [];
  const box = boundingBox(fp);
  const lotW = Math.max(6, box.w) + 4.0;
  const lotD = Math.max(6, box.h) + 4.2;

  // Jika building sudah dibangun oleh pipeline terpadu (memiliki userData.kind = 'ground'),
  // cukup kembalikan group kosong agar tidak terjadi duplikasi scenery atau penimpaan warna atap.
  let hasUnifiedGround = false;
  building?.traverse((obj) => {
    if (obj.userData?.kind === "ground") hasUnifiedGround = true;
  });

  if (hasUnifiedGround) {
    return {
      stage: new THREE.Group(),
      lotW,
      lotD,
      dispose: () => {},
    };
  }

  const unified = createHouseScene({
    model,
    facade: opts?.facade,
    spec: opts?.spec,
    quality: "rendah",
    size: { width: 840, height: 400 },
  });

  return {
    stage: unified.studioGroup,
    lotW,
    lotD,
    dispose: () => unified.dispose(),
  };
}
