import { describe, expect, it } from 'vitest';
import {
  evaluateFaseDModelMatrix,
  FASE_D_BENCHMARK_TASKS,
  MINIMAL_PAID_UPGRADE_CANDIDATES,
} from '@agent-core/faseDModelStudy';

describe('faseDModelStudy (D8)', () => {
  it('mengevaluasi 5 model :free secara jujur, tidak auto-switch ke berbayar, dan menandai kunci pemilik sk-...c401', () => {
    const report = evaluateFaseDModelMatrix({
      ownerSecretPresent: true,
      ownerSecretHint: 'sk-...c401',
    });

    expect(report.tasks).toHaveLength(6);
    expect(FASE_D_BENCHMARK_TASKS.filter((t) => t.tier === 'tier0_deterministik')).toHaveLength(2);
    expect(report.freeModelVerdicts).toHaveLength(5);

    const particle = report.freeModelVerdicts.find((m) => m.modelId === 'particle-ai/particle-1:free');
    const ernie = report.freeModelVerdicts.find((m) => m.modelId === 'baidu/ernie-5.5-flash-preview:free');
    expect(particle?.stillFreeInLiveCatalog).toBe(true);
    expect(particle?.visionReady).toBe(true);
    expect(ernie?.stillFreeInLiveCatalog).toBe(false);

    expect(report.ownerKeyStatus.secretPresentInDb).toBe(true);
    expect(report.ownerKeyStatus.liveAuthenticatedEvalStatus).toBe('menunggu_sesi_pemilik');
    expect(report.ownerKeyStatus.realAiSpendUsd).toBe(0);
    expect(report.paidUpgradeRecommendation.shouldAutoSwitch).toBe(false);
    expect(MINIMAL_PAID_UPGRADE_CANDIDATES[0].id).toBe('google/gemini-2.5-flash-lite');
  });
});
