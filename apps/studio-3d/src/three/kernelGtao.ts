import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";

export interface KernelGtaoOptions {
  width: number;
  height: number;
  /** 0 = mati; default 0.85. */
  intensity?: number;
}

export interface KernelGtaoPipeline {
  composer: EffectComposer;
  gtaoPass: GTAOPass;
  render(): void;
  resize(width: number, height: number): void;
  setGtaoEnabled(enabled: boolean): void;
  dispose(): void;
}

/** Rantai post-processing kernel: RenderPass → GTAOPass (ambient occlusion layar) → OutputPass (tone mapping). */
export function createKernelGtaoPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  opts: KernelGtaoOptions,
): KernelGtaoPipeline {
  const width = Math.max(1, Math.round(opts.width));
  const height = Math.max(1, Math.round(opts.height));
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(width, height);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const gtaoPass = new GTAOPass(scene, camera, width, height);
  gtaoPass.updateGtaoMaterial({
    radius: 0.35,
    distanceExponent: 1,
    thickness: 1,
    distanceFallOff: 1,
    scale: 1,
    samples: 16,
    screenSpaceRadius: false,
  });
  gtaoPass.updatePdMaterial({
    lumaPhi: 10,
    depthPhi: 2,
    normalPhi: 3,
    radius: 4,
    radiusExponent: 1,
    rings: 2,
    samples: 16,
  });
  gtaoPass.blendIntensity = opts.intensity ?? 0.85;
  composer.addPass(gtaoPass);

  composer.addPass(new OutputPass());

  return {
    composer,
    gtaoPass,
    render() {
      composer.render();
    },
    resize(w, h) {
      const rw = Math.max(1, Math.round(w));
      const rh = Math.max(1, Math.round(h));
      composer.setSize(rw, rh);
      gtaoPass.setSize(rw, rh);
    },
    setGtaoEnabled(enabled) {
      gtaoPass.enabled = enabled;
    },
    dispose() {
      composer.dispose();
    },
  };
}
