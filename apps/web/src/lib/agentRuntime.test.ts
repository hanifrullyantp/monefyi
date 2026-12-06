import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  NEVER_AUTONOMOUS_ACTIONS,
  admitRun,
  decideActionStatus,
  explainAction,
  isNeverAutonomousAction,
  resolveToolRiskAndAmount,
  routeRequest,
  shouldDispatchMorning,
  type Autonomy,
} from '@agent-core/runtime';
import { commitProgressUpdate, prepareProgressUpdate } from '@agent-core/prepare';

const root = new URL('../../../../', import.meta.url);

describe('runtime agen', () => {
  it('perintah biaya dan minta update progres lapangan masuk SOP yang tepat', () => {
    const route = routeRequest('beli semen 10 sak 65000', 0, 'prepare');
    expect(route).toMatchObject({ sopId: 'catat_biaya', tier: 'rendah', escalate: false });
    expect(route.confidence).toBeGreaterThanOrEqual(0.8);

    const fieldAsk = routeRequest('minta update progres tukang hari ini', 0, 'prepare');
    expect(fieldAsk).toMatchObject({ sopId: 'minta_update_progres_lapangan', tier: 'rendah', escalate: false });
  });

  it('kalimat tak dikenal dan dua kali gagal menaikkan tier', () => {
    expect(routeRequest('apa kabar', 0, 'read').escalate).toBe(true);
    expect(routeRequest('beli semen 10 sak 65000', 2, 'prepare')).toMatchObject({ tier: 'tinggi', escalate: true });
    expect(routeRequest('beli semen 10 sak 65000', 0, 'critical').tier).toBe('tinggi');
  });

  it('kill switch dan kuota menolak run', () => {
    expect(admitRun({ killSwitch: true, planType: 'pro', usedRuns: 0, usedTokens: 0, iteration: 1, tokens: 10, costIdr: 0 }).ok).toBe(false);
    const full = admitRun({ killSwitch: false, planType: 'free', usedRuns: 10, usedTokens: 0, iteration: 1, tokens: 10, costIdr: 0 });
    expect(full.ok).toBe(false);
    if (full.ok) return;
    expect(full.error.code).toBe('kuota_run_habis');
    expect(admitRun({ killSwitch: false, planType: 'free', usedRuns: 9, usedTokens: 0, iteration: 1, tokens: 10, costIdr: 0 }).ok).toBe(true);
  });

  it('matriks decideActionStatus menegakkan plafon nominal, daily_cap_rupiah, dan gate di L0–L3', () => {
    expect(decideActionStatus('L0', 'read', null, 0)).toBe('executed');
    expect(decideActionStatus('L0', 'commit', 100_000, 1_000_000, true)).toBe('draft');
    expect(decideActionStatus('L1', 'commit', 100_000, 1_000_000, true)).toBe('draft');
    expect(decideActionStatus('L2', 'commit', 100_000, 1_000_000, false)).toBe('draft');
    expect(decideActionStatus('L2', 'commit', 100_000, 1_000_000, true)).toBe('approved');
    expect(decideActionStatus('L2', 'commit', 2_000_000, 1_000_000, true)).toBe('draft');

    // L3 wajib mematuhi gate, plafon tunggal, dan daily_cap_rupiah (tidak lagi bypass)
    expect(decideActionStatus('L3', 'read', null, 0)).toBe('executed');
    expect(decideActionStatus('L3', 'commit', 100_000, 1_000_000, false)).toBe('draft');
    expect(decideActionStatus('L3', 'commit', 100_000, 1_000_000, true)).toBe('executed');
    expect(decideActionStatus('L3', 'commit', 2_000_000, 1_000_000, true)).toBe('draft');
    expect(
      decideActionStatus('L3', 'commit', 100_000, 1_000_000, true, {
        dailyCapRupiah: 500_000,
        dailyUsedRupiah: 450_000,
      }),
    ).toBe('draft');
    expect(
      decideActionStatus('L3', 'commit', 100_000, 1_000_000, true, {
        dailyCapRupiah: 500_000,
        dailyUsedRupiah: 400_000,
      }),
    ).toBe('executed');
    expect(decideActionStatus('L3', 'critical', null, 0, true)).toBe('draft');
  });

  it('seluruh 13 aksi tidak-pernah-otonom (Aturan Besi #4) selalu draft di L0–L3', () => {
    expect(NEVER_AUTONOMOUS_ACTIONS).toHaveLength(13);
    const levels: Autonomy[] = ['L0', 'L1', 'L2', 'L3'];
    for (const actionKey of NEVER_AUTONOMOUS_ACTIONS) {
      expect(isNeverAutonomousAction(actionKey)).toBe(true);
      for (const level of levels) {
        expect(
          decideActionStatus(level, 'commit', 1_000, 100_000_000, true, {
            actionKey,
            dailyCapRupiah: 500_000_000,
            dailyUsedRupiah: 0,
          }),
        ).toBe('draft');
      }
    }
    const dividenResolved = resolveToolRiskAndAmount('catat_keuangan', 'prepare_entry', {
      intent: 'dividen',
      amount: 1_000_000,
    });
    expect(dividenResolved.risk).toBe('critical');
    expect(dividenResolved.actionKey).toBe('dividen');

    const dualKeyBypassAttempt = resolveToolRiskAndAmount('catat_keuangan', 'prepare_entry', {
      action_key: 'biasa',
      intent: 'dividen',
      amount: 1_000_000,
    });
    expect(dualKeyBypassAttempt.risk).toBe('critical');
    expect(dualKeyBypassAttempt.actionKey).toBe('dividen');

    expect(
      decideActionStatus('L3', 'commit', 100_000, 1_000_000, true, {
        dailyCapRupiah: 500_000,
        dailyUsedRupiah: Number.NaN,
      }),
    ).toBe('draft');
  });

  it('prepareProgressUpdate mewajibkan foto untuk tahap selesai dan commitProgressUpdate idempoten', () => {
    const now = Date.parse('2026-12-06T09:00:00.000Z');
    const missingPhoto = prepareProgressUpdate({
      projectId: 'p-1',
      workItemId: 'wi-1',
      stage: 'selesai',
      now,
    });
    expect(missingPhoto.ok).toBe(false);
    if (!missingPhoto.ok) expect(missingPhoto.error.code).toBe('foto_bukti_wajib');

    const okPrepare = prepareProgressUpdate({
      projectId: 'p-1',
      workItemId: 'wi-1',
      stage: 'selesai',
      photoPath: 'projects/p-1/2026-12-06/foto.jpg',
      note: 'Cor sloof beres',
      now,
    });
    expect(okPrepare.ok).toBe(true);
    if (!okPrepare.ok) return;

    const badKey = commitProgressUpdate({ prepareToken: okPrepare.token, idempotencyKey: '', now });
    expect(badKey.ok).toBe(false);

    const committed = commitProgressUpdate({ prepareToken: okPrepare.token, idempotencyKey: 'prog-1', now });
    expect(committed.ok).toBe(true);
    if (committed.ok) {
      expect(committed.progress.stage).toBe('selesai');
      expect(committed.progress.photoPath).toBe('projects/p-1/2026-12-06/foto.jpg');
    }
  });

  it('laporan pagi hanya pada jam 07 waktu organisasi', () => {
    expect(shouldDispatchMorning('Asia/Jakarta', new Date('2026-11-04T00:00:00.000Z'), null)).toBe(true);
    expect(shouldDispatchMorning('Asia/Jakarta', new Date('2026-11-03T23:30:00.000Z'), null)).toBe(false);
    expect(shouldDispatchMorning('Asia/Jakarta', new Date('2026-11-04T00:00:00.000Z'), '2026-11-04')).toBe(false);
  });

  it('alasan menampilkan langkah SOP dan kebijakan', () => {
    expect(explainAction({ sopId: 'catat_biaya', sopStep: 'siapkan_biaya', policyKey: 'ambang_konfirmasi_rupiah' }))
      .toBe('SOP catat_biaya, langkah siapkan_biaya. Kebijakan ambang_konfirmasi_rupiah.');
  });

  it('planner-agent-run bebas 4 bug lama & runtime shared sinkron dengan agent-core', () => {
    const fnSrc = readFileSync(
      new URL('my-supabase-project/supabase/functions/planner-agent-run/index.ts', root),
      'utf8',
    );
    expect(fnSrc.match(/req\.method\s*!==\s*"POST"/g)?.length).toBe(1);
    expect(fnSrc.match(/\bconst userId\b/g) ?? []).toHaveLength(0);
    expect(fnSrc).toContain('let orgId = ""');
    expect(fnSrc).toContain('let userId = ""');
    expect(fnSrc).toContain('.select("plan_type, timezone")');
    expect(fnSrc).toContain('planner_autonomy_policies');
    expect(fnSrc).toContain('resolveToolRiskAndAmount');

    const coreRuntime = readFileSync(new URL('agent-core/src/runtime.ts', root), 'utf8')
      .replace(/'\.\.\/\.\.\/packages\/domain\/src\//g, "'../domain/")
      .replace(/"\.\.\/\.\.\/packages\/domain\/src\//g, '"../domain/');
    const sharedRuntime = readFileSync(
      new URL('my-supabase-project/supabase/functions/_shared/agent/runtime.ts', root),
      'utf8',
    );
    expect(sharedRuntime).toBe(coreRuntime);
  });
});
