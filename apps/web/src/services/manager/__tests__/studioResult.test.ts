import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildOfferPosterSvg } from '../offerPoster';
import { applyStudioResult, isBoundStudioRenderMessage, resetStudioResultDedupeForTests, type StudioRenderBinding, type StudioResultClient } from '../studioResultService';

function client(row: Record<string, unknown>, updateError: { message?: string } | null = null) {
  const update = vi.fn(() => ({
    eq: vi.fn().mockReturnThis(),
    then: (resolve: (value: { error: typeof updateError }) => unknown) => Promise.resolve(resolve({ error: updateError })),
  }));
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: row, error: null }),
    update,
  };
  return { from: vi.fn(() => query), query, update } as unknown as StudioResultClient & { query: typeof query; update: typeof update };
}

const result = {
  requestId: 'request-1',
  imageDataUrl: 'data:image/png;base64,AA==',
  driftScore: 0.02,
  verified: true,
} as const;

describe('UM-12 Studio result and offer poster', () => {
  beforeEach(() => resetStudioResultDedupeForTests());

  it('accepts render_ready only from the active trusted Studio source, nonce, and deal', () => {
    const source = {} as Window;
    const binding: StudioRenderBinding = {
      session: { nonce: '0123456789abcdef', getState: () => ({ status: 'connected', connectedOrigin: 'https://3d.froyek.com' }) },
      dealId: '00000000-0000-4000-8000-000000000002',
      getSource: () => source,
    };
    const data = { type: 'FROYEK_3D_MANAGER_EVENT', nonce: '0123456789abcdef', requestId: '00000000-0000-4000-8000-000000000001', dealId: binding.dealId, event: { kind: 'render_ready', imageDataUrl: 'data:image/png;base64,AA==', driftScore: 0.1 } };
    const message = (overrides: Partial<MessageEvent> = {}) => ({ origin: 'https://3d.froyek.com', source, data, ...overrides } as MessageEvent);
    expect(isBoundStudioRenderMessage(message(), binding)).toBe(true);
    expect(isBoundStudioRenderMessage(message({ source: {} as Window }), binding)).toBe(false);
    expect(isBoundStudioRenderMessage(message({ data: { ...data, nonce: 'wrong-nonce-000' } }), binding)).toBe(false);
    expect(isBoundStudioRenderMessage(message({ data: { ...data, dealId: '00000000-0000-4000-8000-000000000003' } }), binding)).toBe(false);
    expect(isBoundStudioRenderMessage(message({ origin: 'https://3d.froyek-evil.com' }), binding)).toBe(false);
    expect(isBoundStudioRenderMessage(message(), undefined)).toBe(false);
  });

  it('accepts standalone render correlation without accepting an embedded-session nonce', () => {
    const source = {} as Window;
    const binding: StudioRenderBinding = {
      session: { nonce: 'standalone-render-nonce', getState: () => ({ status: 'connected', connectedOrigin: 'https://3d.froyek.com' }) },
      dealId: '00000000-0000-4000-8000-000000000002',
      getSource: () => source,
    };
    const event = (nonce: string) => ({
      origin: 'https://3d.froyek.com', source,
      data: { type: 'FROYEK_3D_MANAGER_EVENT', nonce, requestId: '00000000-0000-4000-8000-000000000001', dealId: binding.dealId, event: { kind: 'render_ready', imageDataUrl: 'data:image/png;base64,AA==', driftScore: 0.1 } },
    } as MessageEvent);
    expect(isBoundStudioRenderMessage(event('standalone-render-nonce'), binding)).toBe(true);
    expect(isBoundStudioRenderMessage(event('opaque-handoff-session'), binding)).toBe(false);
  });

  it('escapes poster text and keeps a deterministic 4:5 viewBox', () => {
    const svg = buildOfferPosterSvg({ customerName: '<Ana & Budi>', projectName: 'Kitchen', materialSummary: 'HPL "sage"', priceRp: 2_500_000, validityDays: 14 });
    expect(svg).toContain('width="800" height="1000"');
    expect(svg).toContain('viewBox="0 0 800 1000"');
    expect(svg).toContain('&lt;Ana &amp; Budi&gt;');
    expect(svg).toContain('HPL &quot;sage&quot;');
  });

  it('uses first empty slot, rejects full slots, and does not overwrite explicit slots', async () => {
    const upload = vi.fn().mockResolvedValue('org/est/slot_2.png');
    const db = client({ id: 'est-1', org_id: 'org-1', image_1_url: 'one', image_2_url: null, image_3_url: 'three' });
    const saved = await applyStudioResult('org-1', 'est-1', result, { approved: true }, { client: db, upload });
    expect(saved.slot).toBe(2);
    const full = client({ id: 'est-1', org_id: 'org-1', image_1_url: 'one', image_2_url: 'two', image_3_url: 'three' });
    await expect(applyStudioResult('org-1', 'est-1', { ...result, requestId: 'full-slots' }, { approved: true }, { client: full, upload })).rejects.toThrow(/terisi|penuh/i);
    await expect(applyStudioResult('org-1', 'est-1', { ...result, requestId: 'request-2', slot: 1 }, { approved: true }, { client: db, upload })).rejects.toThrow(/tidak boleh ditimpa/i);
  });

  it('dedupes duplicate events and emits only after a successful update', async () => {
    const upload = vi.fn().mockResolvedValue('org/est/slot_1.png');
    const emit = vi.fn();
    const db = client({ id: 'est-1', org_id: 'org-1', image_1_url: null, image_2_url: null, image_3_url: null });
    await applyStudioResult('org-1', 'est-1', result, { approved: true }, { client: db, upload, emit });
    const duplicate = await applyStudioResult('org-1', 'est-1', result, { approved: true }, { client: db, upload, emit });
    expect(duplicate.duplicate).toBe(true);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledTimes(1);
  });

  it('reserves duplicate keys while concurrent uploads are pending and releases failed reservations', async () => {
    let finishUpload!: (path: string) => void;
    const upload = vi.fn(() => new Promise<string>((resolve) => { finishUpload = resolve; }));
    const db = client({ id: 'est-1', org_id: 'org-1', image_1_url: null, image_2_url: null, image_3_url: null });
    const first = applyStudioResult('org-1', 'est-1', result, { approved: true }, { client: db, upload });
    await Promise.resolve();
    const duplicate = await applyStudioResult('org-1', 'est-1', result, { approved: true }, { client: db, upload });
    expect(duplicate.duplicate).toBe(true);
    finishUpload('path');
    await first;
    expect(upload).toHaveBeenCalledTimes(1);

    const retryUpload = vi.fn().mockRejectedValueOnce(new Error('retryable')).mockResolvedValue('path');
    const retryResult = { ...result, requestId: 'retry' };
    await expect(applyStudioResult('org-1', 'est-1', retryResult, { approved: true }, { client: db, upload: retryUpload })).rejects.toThrow('retryable');
    await applyStudioResult('org-1', 'est-1', retryResult, { approved: true }, { client: db, upload: retryUpload });
    expect(retryUpload).toHaveBeenCalledTimes(2);
  });

  it('rejects wrong org, missing approval, high drift, and unverified results without upload or event', async () => {
    const upload = vi.fn();
    const emit = vi.fn();
    const db = client({ id: 'est-1', org_id: 'org-other', image_1_url: null, image_2_url: null, image_3_url: null });
    await expect(applyStudioResult('org-1', 'est-1', result, { approved: true }, { client: db, upload, emit })).rejects.toThrow(/organisasi/i);
    await expect(applyStudioResult('org-1', 'est-1', result, { approved: false }, { client: db, upload, emit })).rejects.toThrow(/persetujuan/i);
    await expect(applyStudioResult('org-1', 'est-1', { ...result, requestId: 'high', driftScore: 0.5 }, { approved: true }, { client: db, upload, emit })).rejects.toThrow(/drift/i);
    await expect(applyStudioResult('org-1', 'est-1', { ...result, requestId: 'unverified', verified: false }, { approved: true }, { client: db, upload, emit })).rejects.toThrow(/terverifikasi/i);
    expect(upload).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
  });

  it('rejects non-finite or caller-raised drift thresholds above the canonical 0.35', async () => {
    const upload = vi.fn();
    const db = client({ id: 'est-1', org_id: 'org-1', image_1_url: null, image_2_url: null, image_3_url: null });
    await expect(applyStudioResult('org-1', 'est-1', result, { approved: true, driftThreshold: 0.9 }, { client: db, upload })).rejects.toThrow(/0\.35/);
    await expect(applyStudioResult('org-1', 'est-1', result, { approved: true }, { client: db, upload, driftThreshold: Number.NaN })).rejects.toThrow(/finite/);
    await expect(applyStudioResult('org-1', 'est-1', { ...result, driftScore: 0.36 }, { approved: true }, { client: db, upload })).rejects.toThrow(/drift/i);
    expect(upload).not.toHaveBeenCalled();
  });

  it('preserves state and event when upload or update fails', async () => {
    const emit = vi.fn();
    const db = client({ id: 'est-1', org_id: 'org-1', image_1_url: null, image_2_url: null, image_3_url: null });
    await expect(applyStudioResult('org-1', 'est-1', result, { approved: true }, { client: db, upload: vi.fn().mockRejectedValue(new Error('upload failed')), emit })).rejects.toThrow('upload failed');
    expect(emit).not.toHaveBeenCalled();
    const updateFailureDb = client({ id: 'est-1', org_id: 'org-1', image_1_url: null, image_2_url: null, image_3_url: null }, { message: 'update failed' });
    await expect(applyStudioResult('org-1', 'est-1', { ...result, requestId: 'update-fail' }, { approved: true }, { client: updateFailureDb, upload: vi.fn().mockResolvedValue('path'), emit })).rejects.toThrow('update failed');
    expect(emit).not.toHaveBeenCalled();
  });
});
