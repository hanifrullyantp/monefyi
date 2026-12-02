import { describe, expect, it } from 'vitest';
import { wpcSlatCenters } from '../src/generators/bar-front';

describe('wpcSlatCenters', () => {
  it('keeps every slat inside the opening and leaves a gap', () => {
    const opening = 1400;
    const slat = 28;
    const xs = wpcSlatCenters(opening, slat, 22);
    expect(xs.length).toBeGreaterThan(3);
    expect(xs[0] - slat / 2).toBeGreaterThanOrEqual(-opening / 2 - 0.01);
    expect(xs[xs.length - 1] + slat / 2).toBeLessThanOrEqual(opening / 2 + 0.01);
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeCloseTo(50, 5);
  });
});