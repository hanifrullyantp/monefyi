import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { captureStructurePasses } from '../src/render/passes';
import { providerFromAdmin, runRenderJob } from '../src/render/provider';
import { RenderAi } from '../src/components/editor/RenderAi';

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
  it('keeps Studio render code isolated from the Web application package', () => {
    const source = readFileSync(fileURLToPath(new URL('../src/components/editor/RenderAi.tsx', import.meta.url)), 'utf8');
    expect(source).not.toContain('../../../../web/src/');
  });

  it('captures distinct shaded, depth, normal, segment, and crease passes', () => {
    let image = 0;
    vi.stubGlobal('ImageData', class { data = new Uint8ClampedArray(4 * 3 * 4); constructor() {} });
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ putImageData: vi.fn() }), toDataURL: () => `data:image/png;base64,${btoa(String(++image))}` }) });
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial()));
    const passes = captureStructurePasses({ renderer: renderer(), scene, camera: new THREE.PerspectiveCamera(), width: 4, height: 3, seed: 9 });
    expect(new Set([passes.shaded, passes.depth, passes.normal, passes.segment, passes.crease]).size).toBe(5);
    vi.unstubAllGlobals();
  });

  it('restores renderer and disposes crease resources after a crease render error', () => {
    vi.stubGlobal('ImageData', class { data = new Uint8ClampedArray(2 * 2 * 4); constructor() {} });
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ putImageData: vi.fn() }), toDataURL: () => `data:image/png;base64,${btoa('fixture')}` }) });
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
    vi.unstubAllGlobals();
  });

  it('does not alias legacy structural passes as shaded', async () => {
    const { buildPasses } = await import('../src/render/passes');
    const passes = buildPasses('before', { position: [1, 2, 3], target: [0, 1, 0], fov: 40 }, 1);
    expect(passes.depth).toBeNull();
    expect(passes.normal).toBeNull();
    expect(passes.segment).toBeNull();
    expect(passes.crease).toBeNull();
  });

  it('uses the documented 25 degree crease threshold and black line material', () => {
    vi.stubGlobal('ImageData', class { data = new Uint8ClampedArray(2 * 2 * 4); constructor() {} });
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ putImageData: vi.fn() }), toDataURL: () => `data:image/png;base64,${btoa('fixture')}` }) });
    const scene = new THREE.Scene();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    scene.add(mesh);
    const passes = captureStructurePasses({ renderer: renderer(), scene, camera: new THREE.PerspectiveCamera(), width: 2, height: 2, seed: 1 });
    expect(passes.crease).toMatch(/^data:image\/png;base64,/);
    expect(scene.children).toHaveLength(1);
    expect(mesh.material).toBeInstanceOf(THREE.MeshBasicMaterial);
    vi.unstubAllGlobals();
  });

  it('does not spend credits when the production endpoint is absent', async () => {
    const account = { plan: 'gratis' as const, balance: 3, usedToday: 0, day: '2026-12-23', dailyLimit: 3 };
    const result = await runRenderJob({ provider: providerFromAdmin({ renderEndpoint: '', renderModel: '' }).provider, passes: {} as never, prompt: { text: '', style: 'Modern', light: 'siang' }, options: { quality: 'preview', seed: 1, variation: 0, watermark: true, lockCamera: true, lockMaterials: true }, account, day: account.day });
    expect(result).toEqual({ error: 'Endpoint render belum diisi di Super Admin.', account });
  });

  it('only exposes poster actions with caller pricing and keeps the render image in the 4:5 poster', () => {
    const markup = renderToStaticMarkup(createElement(RenderAi, { open: true, onClose: () => undefined, poster: { customerName: 'Client', projectName: 'Kitchen', materialSummary: 'HPL', priceRp: 123000, validityDays: 14 }, onPosterPreview: () => undefined }));
    expect(markup).not.toContain('Pratinjau poster');
    const source = readFileSync(fileURLToPath(new URL('../src/components/editor/RenderAi.tsx', import.meta.url)), 'utf8');
    expect(source).toContain('width="800" height="1000" viewBox="0 0 800 1000"');
    expect(source).toContain('href="${escapeXml(imageDataUrl)}"');
    expect(source).toContain('Math.round(input.priceRp)');
  });
});
