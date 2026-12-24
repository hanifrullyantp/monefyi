import { describe, expect, it } from 'vitest';
import { routeEstimatorIntent } from '../estimatorIntentRouter';

const candidates = [
  { estimationId: 'est-1', label: 'Bu Rina Kitchen' },
  { estimationId: 'est-2', label: 'Bu Rina Wardrobe' },
];

describe('UM-09 estimator intent router', () => {
  it('routes all four intents in priority order', () => {
    expect(routeEstimatorIntent('ubah penawaran Bu Rina jadi duco').intent).toBe('revise_existing');
    expect(routeEstimatorIntent('hitung RAB rumah 2 lantai').intent).toBe('full_rab');
    expect(routeEstimatorIntent('buatkan desain dapur L minimalis').intent).toBe('design_first');
    expect(routeEstimatorIntent('penawaran kitchen set 3 meter HPL').intent).toBe('quick_quote');
  });

  it('returns candidates instead of silently selecting an ambiguous revision', () => {
    const result = routeEstimatorIntent('ubah penawaran Bu Rina jadi duco', { candidates });
    expect(result.candidates).toEqual(candidates);
    expect(result.confidence).toBeLessThan(0.6);
  });

  it('does not infer identifiers from text', () => {
    const result = routeEstimatorIntent('ubah penawaran 00000000-0000-4000-8000-000000000001 jadi duco');
    expect(result.candidates).toEqual([]);
  });
});
