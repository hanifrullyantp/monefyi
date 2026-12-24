import { describe, expect, it } from 'vitest';
import { buildConceptSvg } from './conceptSvgBuilder';

describe('conceptSvgBuilder', () => {
  it('scales cabinet dimensions and renders front/plan branches', () => {
    const front = buildConceptSvg({ kind: 'kitchen', widthM: 3, depthM: 1.8, title: 'Kitchen 3m' }, 'front');
    const plan = buildConceptSvg({ kind: 'kitchen', widthM: 3, depthM: 1.8 }, 'plan');
    expect(front).toContain('3 m');
    expect(front).toContain('1.8 m');
    expect(front).not.toBe(plan);
  });

  it('renders canopy posts, fence bays/gate, and labelled house rooms', () => {
    expect(buildConceptSvg({ kind: 'canopy', widthM: 6, depthM: 3, posts: 4 })).toContain('stroke-width="5"');
    const fence = buildConceptSvg({ kind: 'fence', widthM: 8, bays: 4, gate: true });
    expect(fence).toContain('4 bay');
    expect(fence).toContain('#b47635');
    expect(buildConceptSvg({ kind: 'house', rooms: [{ name: 'Kamar', widthM: 3, depthM: 3 }] })).toContain('Kamar 3×3m');
  });
});
