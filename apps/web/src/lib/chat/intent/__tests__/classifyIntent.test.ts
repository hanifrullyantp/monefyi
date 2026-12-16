import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { loadChainMock, incidentMock, invokeMock } = vi.hoisted(() => ({
  loadChainMock: vi.fn(async () => ['model-a/fast:free', 'model-b/backup:free', 'model-c/ignored-non-free']),
  incidentMock: vi.fn(),
  invokeMock: vi.fn(),
}));

vi.mock('@/services/kantorAiService', () => ({
  loadPlatformFreeModelChain: loadChainMock,
}));
vi.mock('@/services/aiErrorReportService', () => ({
  reportAiIncident: incidentMock,
}));
vi.mock('@/lib/supabase', () => ({
  supabase: { functions: { invoke: invokeMock } },
}));

import {
  classifyIntent,
  getIntentClassifierStats,
  resetIntentClassifierStats,
} from '../classifyIntent';

describe('R4 F4a — classifyIntent live proxy + fallback + telemetry', () => {
  beforeEach(() => {
    resetIntentClassifierStats();
    invokeMock.mockReset();
    incidentMock.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('mengembalikan IntentFrame ketika model pertama membalas JSON valid', async () => {
    invokeMock.mockResolvedValueOnce({
      data: {
        ok: true,
        text: JSON.stringify({
          steps: [
            {
              intent: 'catat_biaya',
              target: 'realisasi',
              scope: 'satu',
              entities: { item: 'kabel', nominal_teks: '200rb', proyek: 'Proyek Anggrek' },
              span: 'catat beli kabel 200rb Proyek Anggrek',
            },
          ],
          confidence: 0.93,
        }),
      },
      error: null,
    });

    const frame = await classifyIntent({
      message: 'catat beli kabel 200rb Proyek Anggrek',
      orgId: 'org-real-1',
      demoActive: false,
    });

    expect(frame?.steps[0].intent).toBe('catat_biaya');
    expect(frame?.steps[0].entities.proyek).toBe('Proyek Anggrek');
    expect(invokeMock).toHaveBeenCalledTimes(1);
    expect(invokeMock.mock.calls[0][1].body.model).toBe('model-a/fast:free');
    const st = getIntentClassifierStats();
    expect(st.calls).toBe(1);
    expect(st.ok).toBe(1);
  });

  it('JSON tidak valid pada model pertama lanjut ke model kedua dan sukses', async () => {
    invokeMock
      .mockResolvedValueOnce({ data: { ok: true, text: 'Maaf ini bukan json' }, error: null })
      .mockResolvedValueOnce({
        data: {
          ok: true,
          text: JSON.stringify({
            steps: [{ intent: 'tanya_data', target: 'hutang', entities: {}, span: 'cek semua hutang' }],
            confidence: 0.89,
          }),
        },
        error: null,
      });

    const frame = await classifyIntent({
      message: 'cek semua hutang',
      orgId: 'org-real-1',
      demoActive: false,
    });

    expect(frame?.steps[0].intent).toBe('tanya_data');
    expect(invokeMock).toHaveBeenCalledTimes(2);
    expect(invokeMock.mock.calls[1][1].body.model).toBe('model-b/backup:free');
    const st = getIntentClassifierStats();
    expect(st.calls).toBe(2);
    expect(st.invalidJson).toBe(1);
    expect(st.ok).toBe(1);
  });

  it('kedua model timeout mengembalikan null dan mencatat AI incident TIMEOUT', async () => {
    vi.useFakeTimers();
    invokeMock.mockImplementation(() => new Promise(() => undefined));

    const promise = classifyIntent({
      message: 'cek proyek anggrek',
      orgId: 'org-real-1',
      sessionId: 'sess-timeout',
      demoActive: false,
    });

    await vi.advanceTimersByTimeAsync(10_000);
    const frame = await promise;

    expect(frame).toBeNull();
    expect(incidentMock).toHaveBeenCalledTimes(1);
    expect(incidentMock.mock.calls[0][0].errorCode).toBe('INTENT_CLASSIFY_TIMEOUT');
    expect(getIntentClassifierStats().timeouts).toBeGreaterThanOrEqual(1);
  });

  it('mode demo mengembalikan null tanpa memanggil planner-ai-proxy', async () => {
    const frame = await classifyIntent({
      message: 'cek proyek anggrek',
      orgId: 'org-real-1',
      demoActive: true,
    });

    expect(frame).toBeNull();
    expect(invokeMock).not.toHaveBeenCalled();
  });
});
