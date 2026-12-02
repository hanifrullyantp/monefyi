import type { RenderCamera, RenderPasses } from './types';

export function buildPasses(shaded: string, camera: RenderCamera, seed: number): RenderPasses {
  return { shaded, depth: shaded, normal: shaded, segment: shaded, camera, seed };
}
