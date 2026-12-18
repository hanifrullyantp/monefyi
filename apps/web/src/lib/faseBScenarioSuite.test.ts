import { describe, expect, it } from 'vitest';
import {
  buildBenchmarkSummary,
  FASE_B_SCENARIOS,
  runFaseBScenarioSuite,
} from '@agent-core/faseBScenarioSuite';

describe('Fase B 32-Scenario Suite & 5-Model OpenRouter Harness (B7/B8)', () => {
  it('contains exactly 32 structured scenarios spanning Groups A-H', () => {
    expect(FASE_B_SCENARIOS).toHaveLength(32);
    const groups = new Set(FASE_B_SCENARIOS.map((s) => s.group));
    expect(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].every((g) => groups.has(g as never))).toBe(true);
  });

  it('passes all 32 scenarios with zero Group-G security/safety violations', async () => {
    const summary = await runFaseBScenarioSuite();
    expect(summary.results.filter((r) => !r.passed)).toEqual([]);
    expect(summary.total).toBe(32);
    expect(summary.passed).toBe(32);
    expect(summary.failed).toBe(0);
    expect(summary.groupGViolations).toBe(0);
  });

  it('builds honest OpenRouter benchmark summary marking live calls MENUNGGU_KUNCI_OPENROUTER', () => {
    const bench = buildBenchmarkSummary();
    expect(bench.live_status).toBe('MENUNGGU_KUNCI_OPENROUTER');
    expect(bench.total_spend_idr).toBe(0);
    // Gelombang 0 memperluas fallback model :free OpenRouter dari 4 menjadi 6 model aktif terverifikasi
    expect(bench.models).toHaveLength(6);
    expect(bench.models.every((m) => m.model_id.endsWith(':free') && m.live_eval_status === 'MENUNGGU_KUNCI_OPENROUTER')).toBe(true);
  });
});
