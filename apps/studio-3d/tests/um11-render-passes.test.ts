import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { captureStructurePasses } from '../src/render/passes';
import { providerFromAdmin, runRenderJob } from '../src/render/provider';

function renderer() {
  let renders = 0;
  const viewport = new THREE.Vector4(1, 2, 3, 4);
  const color = new THREE.Color(0x123456);
  return {
    autoClear: false, outputColorSpace: THREE.SRGBColorSpace, toneMapping: THREE.NoToneMapping, toneMappingExposure: 2,
    domElement: { width: 4, height: 3 }, getRenderTarget: () => null, getViewport: () => viewport.clone(), getScissor: () => viewport.clone(), getScissorTest: () => true,
    getClearColor: () => color.clone(), getClearAlpha: () => 0.4, setViewport: vi.fn(), setScissor: vi.fn(), setScissorTest: vi.fn(), setRenderTarget: vi.fn(), clear: vi.fn(), render: vi.fn(() => { renders += 1; }),
    readRenderTargetPixels: vi.fn((_target, _x, _y, width, height, pixels: Uint8Array) => pixels.fill(renders)), setClearColor: vi.fn(),
  } as unknown as THREE.WebGLRenderer;
}

describe('UM-11 render passes', () => {
  it('captures distinct shaded, depth, normal, segment, and crease passes', () => {
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial()));
    const passes = captureStructurePasses({ renderer: renderer(), scene, camera: new THREE.PerspectiveCamera(), width: 4, height: 3, seed: 9 });
    expect(new Set([passes.shaded, passes.depth, passes.normal, passes.segment, passes.crease]).size).toBe(5);
  });

  it('restores renderer and disposes crease resources after a crease render error', () => {
    const scene = new THREE.Scene();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    scene.add(mesh);
    const fake = renderer();
    const render = vi.spyOn(fake, 'render');
    render.mockImplementationOnce(() => undefined).mockImplementationOnce(() => undefined).mockImplementationOnce(() => undefined).mockImplementationOnce(() => undefined).mockImplementationOnce(() => { throw new Error('render failed'); });
    expect(() => captureStructurePasses({ renderer: fake, scene, camera: new THREE.PerspectiveCamera(), width: 2, height: 2, seed: 1 })).toThrow('render failed');
    expect(scene.overrideMaterial).toBeNull();
    expect(mesh.material).toBeInstanceOf(THREE.MeshBasicMaterial);
    expect(fake.autoClear).toBe(false);
    expect(scene.children).toHaveLength(1);
  });

  it('does not alias legacy structural passes as shaded', async () => {
    const { buildPasses } = await import('../src/render/passes');
    const passes = buildPasses('before', { position: [1, 2, 3], target: [0, 1, 0], fov: 40 }, 1);
    expect(passes.depth).toBeNull();
    expect(passes.normal).toBeNull();
    expect(passes.segment).toBeNull();
  });

  it('does not spend credits when the production endpoint is absent', async () => {
    const account = { plan: 'gratis' as const, balance: 3, usedToday: 0, day: '2026-12-23', dailyLimit: 3 };
    const result = await runRenderJob({ provider: providerFromAdmin({ renderEndpoint: '', renderModel: '' }).provider, passes: {} as never, prompt: { text: '', style: 'Modern', light: 'siang' }, options: { quality: 'preview', seed: 1, variation: 0, watermark: true, lockCamera: true, lockMaterials: true }, account, day: account.day });
    expect(result).toEqual({ error: 'Endpoint render belum diisi di Super Admin.', account });
  });
});
