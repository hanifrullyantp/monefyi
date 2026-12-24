import * as THREE from 'three';
import type { RenderCamera, RenderPasses } from './types';

export type StructurePasses = RenderPasses;

export type LegacyRenderPasses = Omit<RenderPasses, 'depth' | 'normal' | 'segment' | 'crease'> & {
  depth: null;
  normal: null;
  segment: null;
  crease: null;
};

type CaptureInput = {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  width: number;
  height: number;
  seed: number;
};

function dataUrl(pixels: Uint8Array, width: number, height: number): string {
  if (typeof document === 'undefined' || typeof ImageData === 'undefined') throw new Error('Browser PNG capture is unavailable.');
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const image = new ImageData(width, height);
  for (let y = 0; y < height; y += 1) {
    image.data.set(pixels.subarray(y * width * 4, (y + 1) * width * 4), (height - y - 1) * width * 4);
  }
  const context = canvas.getContext('2d');
  if (!context) throw new Error('PNG capture canvas is unavailable.');
  context.putImageData(image, 0, 0);
  const result = canvas.toDataURL('image/png');
  if (!/^data:image\/png;base64,/.test(result)) throw new Error('PNG capture could not be persisted.');
  return result;
}

function objectColor(object: THREE.Object3D): THREE.Color {
  let hash = 2166136261;
  for (const char of object.uuid) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return new THREE.Color((hash & 0xffffff) / 0xffffff);
}

export function captureStructurePasses(input: CaptureInput): StructurePasses {
  const { renderer, scene, camera, width, height, seed } = input;
  const target = new THREE.WebGLRenderTarget(width, height, { depthBuffer: true, stencilBuffer: false });
  const pixels = new Uint8Array(width * height * 4);
  const temporaryMaterials: THREE.Material[] = [];
  const original = {
    target: renderer.getRenderTarget(),
    viewport: renderer.getViewport(new THREE.Vector4()),
    scissor: renderer.getScissor(new THREE.Vector4()),
    scissorTest: renderer.getScissorTest(),
    autoClear: renderer.autoClear,
    outputColorSpace: renderer.outputColorSpace,
    toneMapping: renderer.toneMapping,
    toneMappingExposure: renderer.toneMappingExposure,
    clearColor: renderer.getClearColor(new THREE.Color()).clone(),
    clearAlpha: renderer.getClearAlpha(),
    overrideMaterial: scene.overrideMaterial,
  };
  const materials = new Map<THREE.Mesh | THREE.LineSegments, THREE.Material | THREE.Material[]>();
  const visibility = new Map<THREE.Object3D, boolean>();
  let creaseGroup: THREE.Group | null = null;
  const render = (material: THREE.Material | null): string => {
    scene.overrideMaterial = material;
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
    return dataUrl(pixels, width, height);
  };

  try {
    renderer.setViewport(0, 0, width, height);
    renderer.setScissor(0, 0, width, height);
    renderer.setScissorTest(false);
    renderer.autoClear = true;
    const shaded = render(null);
    const depth = render(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
    const normal = render(new THREE.MeshNormalMaterial());

    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh) && !(object instanceof THREE.LineSegments)) return;
      const mesh = object as THREE.Mesh | THREE.LineSegments;
      materials.set(mesh, mesh.material);
      const material = new THREE.MeshBasicMaterial({ color: objectColor(mesh) });
      temporaryMaterials.push(material);
      mesh.material = material;
    });
    const segment = render(null);

    const group = new THREE.Group();
    creaseGroup = group;
    scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || !(mesh.geometry instanceof THREE.BufferGeometry)) return;
      const edges = new THREE.EdgesGeometry(mesh.geometry, 25);
      const lines = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x000000 }));
      lines.matrix.copy(mesh.matrixWorld);
      group.add(lines);
    });
    scene.add(group);
    renderer.setClearColor(0xffffff, 1);
    scene.traverse((object) => {
      if (object === group || object.parent === group) return;
      if (!(object instanceof THREE.Mesh) && !(object instanceof THREE.LineSegments)) return;
      visibility.set(object, object.visible);
      object.visible = false;
    });
    const crease = render(null);
    return {
      shaded, depth, normal, segment, crease,
      camera: { position: [camera.position.x, camera.position.y, camera.position.z], target: [0, 0, 0], fov: (camera as THREE.PerspectiveCamera).fov ?? 40 },
      seed,
    };
  } finally {
    if (creaseGroup) {
      scene.remove(creaseGroup);
      creaseGroup.traverse((object) => {
        const line = object as THREE.LineSegments;
        if (line.geometry) line.geometry.dispose();
        if (Array.isArray(line.material)) line.material.forEach((material) => material.dispose());
        else if (line.material) line.material.dispose();
      });
    }
    materials.forEach((material, mesh) => { mesh.material = material; });
    visibility.forEach((visible, object) => { object.visible = visible; });
    scene.overrideMaterial = original.overrideMaterial;
    renderer.setRenderTarget(original.target);
    renderer.setViewport(original.viewport);
    renderer.setScissor(original.scissor);
    renderer.setScissorTest(original.scissorTest);
    renderer.autoClear = original.autoClear;
    renderer.outputColorSpace = original.outputColorSpace;
    renderer.toneMapping = original.toneMapping;
    renderer.toneMappingExposure = original.toneMappingExposure;
    renderer.setClearColor(original.clearColor, original.clearAlpha);
    target.dispose();
    temporaryMaterials.forEach((material) => material.dispose());
  }
}

export function buildPasses(shaded: string, camera: RenderCamera, seed: number): LegacyRenderPasses {
  return { shaded, depth: null, normal: null, segment: null, crease: null, camera, seed };
}
