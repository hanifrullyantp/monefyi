import { describe, expect, it, vi } from 'vitest';
import { createBuildingModel } from '@rab-module/data/config';
import { SEED_PROJECTS } from '@rab-module/data/seed';
import { defaultFacade, defaultSpec } from '@rab-module/data/spec';
import type { Project } from '@rab-module/data/types';
import { generateLayouts } from '@rab-module/geometry/solver';
import { computeGeometryHash, projectToHouseScene, type HouseSceneV1 } from '@rab-module/integration/houseSceneContract';
import {
  MAX_ARCH_HASH_CHARS,
  buildFroyekStudioLaunchPlan,
  createFroyek3dHostSession,
  decodeHouseSceneFromArchHash,
  downloadHouseSceneFile,
  isTrustedFroyekOrigin,
  openFroyekStudioTab,
  openInteroOneWayTab,
  resolveFroyek3dBaseUrl,
} from './froyek3dBridge';

function makeLargeProject(): Project {
  const baseModel = createBuildingModel({
    id: 'bm-large-180',
    name: 'Rumah Besar 180',
    area: 180,
    floors: 2,
    bedrooms: 4,
    bathrooms: 3,
    location: 'Jakarta',
    finishing: 'premium',
    landArea: 220,
    roof: { type: 'perisai', pitch: 30, overhang: 0.8 },
  });
  const alts = generateLayouts(
    {
      area: baseModel.area,
      floors: baseModel.floors,
      bedrooms: baseModel.bedrooms,
      bathrooms: baseModel.bathrooms,
      roadDirection: 0,
      seed: 77,
    },
    1,
    baseModel.levels,
    { includeFurniture: true },
  );
  const alt = alts[0];
  return {
    id: 'proj-large-180',
    name: 'Rumah Besar 180',
    createdAt: '2026-12-01T09:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    status: 'detail',
    archived: false,
    location: 'Jakarta',
    model: {
      ...baseModel,
      levels: alt?.levels ?? baseModel.levels,
      rooms: alt?.rooms ?? baseModel.rooms,
      openings: alt?.openings ?? [],
      furniture: alt?.furniture ?? [],
    },
    spec: defaultSpec({ floors: 2, soil: baseModel.soil }),
    facade: defaultFacade('tropis', 2),
    lastSavedAt: '2026-12-01T10:00:00.000Z',
    stage: 2,
    answers: [],
  };
}

function createFakeWindow() {
  const listeners = new Set<(event: MessageEvent) => void>();
  return {
    open: vi.fn((_url?: string | URL, _target?: string, _features?: string) => null),
    addEventListener: (_type: 'message', fn: (event: MessageEvent) => void) => {
      listeners.add(fn);
    },
    removeEventListener: (_type: 'message', fn: (event: MessageEvent) => void) => {
      listeners.delete(fn);
    },
    dispatchMessage: (event: Partial<MessageEvent> & { origin: string; data: unknown }) => {
      for (const fn of listeners) {
        fn(event as MessageEvent);
      }
    },
    listenerCount: () => listeners.size,
  };
}

describe('services/froyek3dBridge', () => {
  it('resolveFroyek3dBaseUrl membaca env dan fallback ke https://3d.froyek.com / https://3d.intero.id', () => {
    expect(resolveFroyek3dBaseUrl('froyek', {})).toBe('https://3d.froyek.com');
    expect(resolveFroyek3dBaseUrl('intero', {})).toBe('https://3d.intero.id');
    expect(resolveFroyek3dBaseUrl('local', {})).toBe('http://localhost:5173');

    expect(
      resolveFroyek3dBaseUrl('froyek', { VITE_FROYEK_3D_URL: 'https://preview-3d.froyek.com///' }),
    ).toBe('https://preview-3d.froyek.com');
    expect(
      resolveFroyek3dBaseUrl('intero', { VITE_INTERO_3D_DOMAIN: 'https://custom.intero.id/' }),
    ).toBe('https://custom.intero.id');
  });

  it('isTrustedFroyekOrigin mengizinkan origin resmi dan menolak evil.com / subdomain palsu / http non-lokal', () => {
    expect(isTrustedFroyekOrigin('https://froyek.com')).toBe(true);
    expect(isTrustedFroyekOrigin('https://3d.froyek.com')).toBe(true);
    expect(isTrustedFroyekOrigin('https://app.froyek.com')).toBe(true);
    expect(isTrustedFroyekOrigin('https://froyek-studio-preview.vercel.app')).toBe(true);
    expect(isTrustedFroyekOrigin('http://localhost:5173')).toBe(true);
    expect(isTrustedFroyekOrigin('http://127.0.0.1:4173')).toBe(true);

    expect(isTrustedFroyekOrigin('https://evil.com')).toBe(false);
    expect(isTrustedFroyekOrigin('https://froyek.com.evil.com')).toBe(false);
    expect(isTrustedFroyekOrigin('https://evilfroyek.com')).toBe(false);
    expect(isTrustedFroyekOrigin('https://vercel.app')).toBe(false);
    expect(isTrustedFroyekOrigin('https://vercel.app.evil.com')).toBe(false);
    expect(isTrustedFroyekOrigin('http://3d.froyek.com')).toBe(false);
    expect(isTrustedFroyekOrigin('http://localhost.evil.com:5173')).toBe(false);
    expect(isTrustedFroyekOrigin('https://3d.froyek.com/extra-path')).toBe(false);
    expect(isTrustedFroyekOrigin('null')).toBe(false);
    expect(isTrustedFroyekOrigin('')).toBe(false);
  });

  it('smart hybrid transport: <= 7500 char memakai #arch=<lz>, > 7500 char menghilangkan #arch= dan bebas token JWT', () => {
    const smallScene = projectToHouseScene(SEED_PROJECTS[0]);
    const smallPlan = buildFroyekStudioLaunchPlan(smallScene, { nonce: 'nonce-small-1', envOverride: {} });

    expect(smallPlan.archHashLength).toBeLessThanOrEqual(MAX_ARCH_HASH_CHARS);
    expect(smallPlan.inlineHashIncluded).toBe(true);
    expect(smallPlan.transportMode).toBe('inline_hash');
    expect(smallPlan.url).toContain('https://3d.froyek.com/?bridge=1&nonce=nonce-small-1#arch=');
    expect(smallPlan.url.split('#')[0]).not.toMatch(/access_token|refresh_token|supabase|bearer|jwt|eyJ/i);

    const decoded = decodeHouseSceneFromArchHash(new URL(smallPlan.url).hash);
    expect(decoded).not.toBeNull();
    expect(JSON.stringify(decoded)).not.toMatch(/access_token|refresh_token|supabase|bearer|jwt/i);
    expect(decoded!.meta.projectId).toBe(SEED_PROJECTS[0].id);
    expect(decoded!.meta.geometryHash).toBe(smallScene.meta.geometryHash);

    // Tolak keras bila ada upaya menyisipkan token di URL
    expect(() =>
      openFroyekStudioTab('https://3d.froyek.com/?access_token=secret123'),
    ).toThrow(/token/i);

    const largeScene = projectToHouseScene(makeLargeProject());
    const largePlan = buildFroyekStudioLaunchPlan(largeScene, {
      nonce: 'nonce-large-1',
      hostOrigin: 'https://app.froyek.com',
      envOverride: {},
    });

    expect(largePlan.archHashLength).toBeGreaterThan(MAX_ARCH_HASH_CHARS);
    expect(largePlan.inlineHashIncluded).toBe(false);
    expect(largePlan.transportMode).toBe('postmessage_init');
    expect(largePlan.url).toBe('https://3d.froyek.com/?bridge=1&nonce=nonce-large-1&hostOrigin=https%3A%2F%2Fapp.froyek.com');
    expect(largePlan.url).not.toContain('#arch=');
  });

  it('openFroyekStudioTab membuka tab tanpa noopener, sedangkan openInteroOneWayTab memakai noopener,noreferrer', () => {
    const fakeWin = createFakeWindow();
    const scene = projectToHouseScene(SEED_PROJECTS[0]);
    const plan = buildFroyekStudioLaunchPlan(scene, { nonce: 'n-open', envOverride: {} });

    openFroyekStudioTab(plan.url, fakeWin);
    expect(fakeWin.open).toHaveBeenCalledTimes(1);
    expect(fakeWin.open).toHaveBeenCalledWith(plan.url, '_blank');

    fakeWin.open.mockClear();
    openInteroOneWayTab(scene, { win: fakeWin, envOverride: {} });
    expect(fakeWin.open).toHaveBeenCalledTimes(1);
    expect(fakeWin.open.mock.calls[0][1]).toBe('_blank');
    expect(fakeWin.open.mock.calls[0][2]).toBe('noopener,noreferrer');
  });

  it('createFroyek3dHostSession memvalidasi origin + nonce, mengirim FROYEK_3D_INIT saat READY, dan memanggil applyBack saat FROYEK_3D_SAVE', () => {
    const fakeWin = createFakeWindow();
    const studioWin = { postMessage: vi.fn() };
    const baseProject = SEED_PROJECTS[0];
    const initialScene = projectToHouseScene(baseProject);
    const appliedScenes: HouseSceneV1[] = [];
    const statuses: string[] = [];

    const session = createFroyek3dHostSession({
      nonce: 'session-nonce-xyz',
      initialProject: baseProject,
      initialScene,
      win: fakeWin,
      getTargetWindow: () => studioWin,
      applyBack: (sc) => appliedScenes.push(sc),
      onStatusChange: (s) => statuses.push(s),
    });

    // 1. Origin jahat ditolak
    fakeWin.dispatchMessage({
      origin: 'https://evil.com',
      source: studioWin as unknown as MessageEventSource,
      data: { type: 'FROYEK_3D_READY', nonce: 'session-nonce-xyz' },
    });
    expect(studioWin.postMessage).not.toHaveBeenCalled();

    // 2. Nonce salah ditolak
    fakeWin.dispatchMessage({
      origin: 'https://3d.froyek.com',
      source: studioWin as unknown as MessageEventSource,
      data: { type: 'FROYEK_3D_READY', nonce: 'wrong-nonce' },
    });
    expect(studioWin.postMessage).not.toHaveBeenCalled();

    // 3. Origin valid + nonce cocok -> membalas FROYEK_3D_INIT & FROYEK_3D_RAB_SNAPSHOT ke origin spesifik
    fakeWin.dispatchMessage({
      origin: 'https://3d.froyek.com',
      source: studioWin as unknown as MessageEventSource,
      data: { type: 'FROYEK_3D_READY', nonce: 'session-nonce-xyz', supportsArchitecture: true },
    });
    expect(studioWin.postMessage).toHaveBeenCalledTimes(2);
    expect(studioWin.postMessage.mock.calls[0][0]).toMatchObject({
      type: 'FROYEK_3D_INIT',
      nonce: 'session-nonce-xyz',
      sessionNonce: 'session-nonce-xyz',
    });
    expect(
      (studioWin.postMessage.mock.calls[0][0] as { rabSnapshot?: unknown; scene?: unknown }).rabSnapshot,
    ).toBeDefined();
    expect(studioWin.postMessage.mock.calls[0][1]).toBe('https://3d.froyek.com');
    expect(statuses).toContain('connected');

    // 4. FROYEK_3D_SAVE (baik via scene maupun payload + sessionNonce dari apps/studio-3d) memicu applyBack + hitung ulang RAB + membalas FROYEK_3D_ACK
    const rabBefore = session.getState().rab.total;
    const tallerLevels = initialScene.levels.map((l, idx) => (idx === 0 ? { ...l, heightM: 3.9 } : l));
    const savedScene: HouseSceneV1 = {
      ...initialScene,
      meta: {
        ...initialScene.meta,
        revision: 2,
        geometryHash: computeGeometryHash({
          levels: tallerLevels,
          rooms: initialScene.rooms,
          openings: initialScene.openings,
        }),
      },
      levels: tallerLevels,
    };

    studioWin.postMessage.mockClear();
    fakeWin.dispatchMessage({
      origin: 'https://3d.froyek.com',
      source: studioWin as unknown as MessageEventSource,
      data: { type: 'FROYEK_3D_SAVE', sessionNonce: 'session-nonce-xyz', payload: savedScene },
    });

    expect(appliedScenes).toHaveLength(1);
    expect(appliedScenes[0].meta.revision).toBe(2);
    expect(session.getState().rab.total).toBeGreaterThan(rabBefore);
    expect(studioWin.postMessage.mock.calls[0][0]).toMatchObject({
      type: 'FROYEK_3D_ACK',
      nonce: 'session-nonce-xyz',
      receivedType: 'FROYEK_3D_SAVE',
    });

    session.dispose();
    expect(fakeWin.listenerCount()).toBe(0);
    expect(downloadHouseSceneFile(initialScene, 'Rumah Bapak Andi')).toBe('rumah-bapak-andi.froyek3d.json');
  });
});
