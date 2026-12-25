import { describe, expect, it, vi } from 'vitest';
const saveDealWithHandoffSessionMock = vi.hoisted(() => vi.fn());
vi.mock('./manager/dealMemoryService', () => ({ saveDealWithHandoffSession: saveDealWithHandoffSessionMock }));
import { createBuildingModel } from '@rab-module/data/config';
import { SEED_PROJECTS } from '@rab-module/data/seed';
import { defaultFacade, defaultSpec } from '@rab-module/data/spec';
import type { Project } from '@rab-module/data/types';
import { generateLayouts } from '@rab-module/geometry/solver';
import { computeGeometryHash, projectToHouseScene, type HouseSceneV1 } from '@rab-module/integration/houseSceneContract';
import {
  MAX_ARCH_HASH_CHARS,
  MAX_BRIDGE_PAYLOAD_BYTES,
  buildFroyek3dStudioUrl,
  buildFroyekStudioLaunchPlan,
  computeProjectAndRabFromScene,
  createFroyek3dHostSession,
  decodeHouseSceneFromArchHash,
  decodeHouseSceneHash,
  downloadHouseSceneFile,
  encodeHouseSceneHash,
  estimationDraftToHouseScene,
  isTrustedFroyekOrigin,
  openFroyekStudioTab,
  openInteroOneWayTab,
  resolveFroyek3dBaseUrl,
  prepareHouseSceneForTransport,
} from './froyek3dBridge';
import type { EstimationFormDraft, EstimationItemDraft } from '../types/estimator';
import type { DealMemoryEnvelope } from './manager/managerContract';

function sampleDraft(): EstimationFormDraft {
  return {
    code: 'EST-ARCH-001',
    title: 'Rumah Minimalis 2 Lantai Type 90',
    customer_name: 'Ibu Ratna',
    customer_phone: '08123456789',
    customer_address: 'Sleman, Yogyakarta',
    project_id: null,
    overhead_pct: 8,
    margin_pct: 12,
    discount_pct: 0,
    discount_amount: 0,
    adjustments: [],
    tax_pct: 11,
    notes: 'Desain rumah 2 lantai atap limasan',
    terms_conditions: '',
    validity_days: 14,
    status: 'penawaran',
    pdf_template: 'modern',
    pdf_invoice_template: 'modern',
    pdf_primary_color: '#157F5F',
    pdf_secondary_color: '#0F172A',
    pdf_show_images: false,
    pdf_show_bank: true,
    pdf_show_signature: true,
    pdf_show_logo: true,
    pdf_show_stamp: true,
    pdf_show_footer: true,
    images: [],
    items: [],
    billing_config: {
      milestones: [],
      billing_discount_amount: 0,
      billing_bonus_note: '',
      payments: [],
    },
  };
}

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
    expect(isTrustedFroyekOrigin('https://attacker-app.vercel.app')).toBe(false);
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

  it('memangkas graph engineering bertahap tanpa menghilangkan inti scene', () => {
    const scene = projectToHouseScene(makeLargeProject());
    const bounded = prepareHouseSceneForTransport(scene, 32 * 1024);
    expect(new TextEncoder().encode(JSON.stringify(bounded)).byteLength).toBeLessThanOrEqual(32 * 1024);
    expect(bounded.rooms.length).toBe(scene.rooms.length);
    expect(bounded.engineeringOmitted).toBeDefined();
    expect(bounded.structural || bounded.mep || (bounded.engineeringOmitted?.structural && bounded.engineeringOmitted?.mep)).toBeTruthy();
    expect(MAX_BRIDGE_PAYLOAD_BYTES).toBe(256 * 1024);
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

    fakeWin.dispatchMessage({
      origin: 'https://evil.com',
      source: studioWin as unknown as MessageEventSource,
      data: { type: 'FROYEK_3D_READY', nonce: 'session-nonce-xyz' },
    });
    expect(studioWin.postMessage).not.toHaveBeenCalled();

    fakeWin.dispatchMessage({
      origin: 'https://3d.froyek.com',
      source: studioWin as unknown as MessageEventSource,
      data: { type: 'FROYEK_3D_READY', nonce: 'wrong-nonce' },
    });
    expect(studioWin.postMessage).not.toHaveBeenCalled();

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
      (studioWin.postMessage.mock.calls[0][0] as { rabSnapshot?: unknown }).rabSnapshot,
    ).toBeDefined();
    expect(studioWin.postMessage.mock.calls[0][1]).toBe('https://3d.froyek.com');
    expect(statuses).toContain('connected');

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

  it('converts estimation draft into HouseSceneV1 and round-trips hash URL', () => {
    const items: EstimationItemDraft[] = [
      {
        name: 'Pembangunan Rumah Type 90 2 Lantai',
        category: 'Konstruksi',
        unit: 'm2',
        qty: 90,
        hpp_per_unit: 4_200_000,
        margin_pct: 15,
        selling_price_per_unit: 4_830_000,
        item_discount_pct: 0,
        item_discount_amount: 0,
        is_bonus: false,
        included: true,
        total_hpp: 378_000_000,
        total_selling: 434_700_000,
        total_profit: 56_700_000,
        sort_order: 0,
        notes: '',
      },
    ];

    const { scene, rab } = estimationDraftToHouseScene(sampleDraft(), items);
    expect(scene.levels.length).toBe(2);
    expect(scene.meta.clientName).toBe('Ibu Ratna');
    expect(rab.total).toBeGreaterThan(0);

    const url = buildFroyek3dStudioUrl(scene, { mode: 'local', embed: true });
    expect(url).toContain('http://localhost:5173/?embed=1#arch=');

    const hash = url.slice(url.indexOf('#arch='));
    const decoded = decodeHouseSceneHash(hash);
    expect(decoded).not.toBeNull();
    expect(decoded?.meta.projectName).toBe(scene.meta.projectName);
    expect(decoded?.rooms.length).toBe(scene.rooms.length);

    const directEncoded = encodeHouseSceneHash(scene);
    expect(decodeHouseSceneHash(directEncoded)?.levels.length).toBe(2);
  });

  it('recomputes RAB deterministically when 3D geometry expands', () => {
    const { baseProject, scene, rab } = estimationDraftToHouseScene(sampleDraft(), []);
    const baseline = rab.total;

    const expandedScene = structuredClone(scene);
    expandedScene.meta.revision += 1;
    expandedScene.rooms.push({
      id: 'r-extra-kerja',
      name: 'Ruang Kerja Baru',
      fungsi: 'kerja',
      level: 0,
      polygon: [
        { x: 0, z: 0 },
        { x: 5, z: 0 },
        { x: 5, z: 4 },
        { x: 0, z: 4 },
      ],
      wet: false,
      zone: 'tengah',
      floorMaterial: 'granit',
      wallColor: '#F5F2EB',
    });
    expandedScene.levels[0].footprint = [
      { x: 0, z: 0 },
      { x: 14, z: 0 },
      { x: 14, z: 12 },
      { x: 0, z: 12 },
    ];

    const next = computeProjectAndRabFromScene(baseProject, expandedScene, baseline);
    expect(next.project.model.area).toBeGreaterThan(baseProject.model.area);
    expect(next.rab.total).toBeGreaterThan(baseline);
    expect(next.snapshot.baselineTotalRp).toBe(baseline);
  });

  it('saves manager context through the opaque handoff session and emits context_saved', async () => {
    const fakeWin = createFakeWindow();
    const studioWin = { postMessage: vi.fn() };
    const baseProject = SEED_PROJECTS[0];
    const initialScene = projectToHouseScene(baseProject);
    const envelope: DealMemoryEnvelope = {
      schemaVersion: 'DealMemoryEnvelopeV1', orgId: '00000000-0000-4000-8000-000000000001', dealId: '00000000-0000-4000-8000-000000000002', sessionId: null, estimationId: null, projectId: null, revision: 1,
      customer: { displayName: 'Bu Rina' }, brief: { roomKind: 'kitchen' }, decisions: [], lessons: [], rollingSummary: '',
    };
    saveDealWithHandoffSessionMock.mockResolvedValue({ ok: true, envelope: { ...envelope, revision: 2 } });
    const events: unknown[] = [];
    const session = createFroyek3dHostSession({ nonce: 'session-nonce-xyz', initialProject: baseProject, initialScene, dealMemory: envelope, handoffSession: { session: 'opaque-session', targetOrigin: 'https://app.froyek.com' }, win: fakeWin, getTargetWindow: () => studioWin, onManagerEvent: (event) => events.push(event) });
    fakeWin.dispatchMessage({ origin: 'https://3d.froyek.com', source: studioWin as unknown as MessageEventSource, data: { type: 'FROYEK_3D_MANAGER_QUERY', nonce: 'session-nonce-xyz', requestId: '00000000-0000-4000-8000-000000000003', dealId: envelope.dealId, query: { kind: 'save_context', envelope: { ...envelope, revision: 2 }, expectedRevision: 1 } } });
    await vi.waitFor(() => expect(saveDealWithHandoffSessionMock).toHaveBeenCalled());
    expect(saveDealWithHandoffSessionMock.mock.calls[0][0]).toEqual({ session: 'opaque-session', targetOrigin: 'https://app.froyek.com' });
    expect(saveDealWithHandoffSessionMock.mock.calls[0][1]).toBe(envelope.orgId);
    expect(saveDealWithHandoffSessionMock.mock.calls[0][2]).toBe(envelope.dealId);
    expect(saveDealWithHandoffSessionMock.mock.calls[0][4]).toBe(1);
    expect(events).toHaveLength(1);
    expect((events[0] as { event: { kind: string } }).event.kind).toBe('context_saved');
    session.dispose();
  });

  it('emits a typed conflict event when the handoff CAS rejects the save', async () => {
    const fakeWin = createFakeWindow();
    const studioWin = { postMessage: vi.fn() };
    const baseProject = SEED_PROJECTS[0];
    const initialScene = projectToHouseScene(baseProject);
    const envelope: DealMemoryEnvelope = {
      schemaVersion: 'DealMemoryEnvelopeV1', orgId: '00000000-0000-4000-8000-000000000001', dealId: '00000000-0000-4000-8000-000000000002', sessionId: null, estimationId: null, projectId: null, revision: 1,
      customer: { displayName: '' }, brief: { roomKind: 'other' }, decisions: [], lessons: [], rollingSummary: '',
    };
    const events: unknown[] = [];
    const session = createFroyek3dHostSession({ nonce: 'session-nonce-conflict', initialProject: baseProject, initialScene, dealMemory: envelope, handoffSession: { session: 'opaque-session', targetOrigin: 'https://app.froyek.com' }, win: fakeWin, getTargetWindow: () => studioWin, onManagerEvent: (event) => events.push(event) });
    saveDealWithHandoffSessionMock.mockResolvedValue({ ok: false, conflict: true, currentRevision: 3 });
    fakeWin.dispatchMessage({ origin: 'https://3d.froyek.com', source: studioWin as unknown as MessageEventSource, data: { type: 'FROYEK_3D_MANAGER_QUERY', nonce: 'session-nonce-conflict', requestId: '00000000-0000-4000-8000-000000000004', dealId: envelope.dealId, query: { kind: 'save_context', envelope: { ...envelope, revision: 2 }, expectedRevision: 1 } } });
    await vi.waitFor(() => expect(events).toHaveLength(1));
    expect((events[0] as { event: { kind: string; currentRevision?: number } }).event).toMatchObject({ kind: 'conflict', currentRevision: 3 });
    saveDealWithHandoffSessionMock.mockReset();
    session.dispose();
  });

  it('fails closed with a conflict event when no opaque handoff session is bound', async () => {
    const fakeWin = createFakeWindow();
    const studioWin = { postMessage: vi.fn() };
    const baseProject = SEED_PROJECTS[0];
    const initialScene = projectToHouseScene(baseProject);
    const envelope: DealMemoryEnvelope = {
      schemaVersion: 'DealMemoryEnvelopeV1', orgId: '00000000-0000-4000-8000-000000000001', dealId: '00000000-0000-4000-8000-000000000002', sessionId: null, estimationId: null, projectId: null, revision: 1,
      customer: { displayName: '' }, brief: { roomKind: 'other' }, decisions: [], lessons: [], rollingSummary: '',
    };
    const events: unknown[] = [];
    const session = createFroyek3dHostSession({ nonce: 'session-nonce-no-token', initialProject: baseProject, initialScene, dealMemory: envelope, win: fakeWin, getTargetWindow: () => studioWin, onManagerEvent: (event) => events.push(event) });
    fakeWin.dispatchMessage({ origin: 'https://3d.froyek.com', source: studioWin as unknown as MessageEventSource, data: { type: 'FROYEK_3D_MANAGER_QUERY', nonce: 'session-nonce-no-token', requestId: '00000000-0000-4000-8000-000000000005', dealId: envelope.dealId, query: { kind: 'save_context', envelope: { ...envelope, revision: 2 }, expectedRevision: 1 } } });
    await vi.waitFor(() => expect(events).toHaveLength(1));
    expect((events[0] as { event: { kind: string; message: string } }).event).toMatchObject({ kind: 'conflict', message: expect.stringContaining('standalone') });
    session.dispose();
  });
});
