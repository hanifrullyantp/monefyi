import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string';
import { DEFAULT_SETTINGS, createBuildingModel } from '@rab-module/data/config';
import { SEED_CATALOG } from '@rab-module/data/catalog';
import { defaultFacade, defaultSpec } from '@rab-module/data/spec';
import type { Project, RabResult } from '@rab-module/data/types';
import { computeRab } from '@rab-module/engine/rab';
import { buildAutoRooms } from '@rab-module/geometry/layout';
import {
  applyHouseSceneToProject,
  froyekBridgeMessageSchema,
  houseSceneV1Schema,
  projectToHouseScene,
  rabResultToSnapshot,
  type HouseSceneV1,
  type RabSnapshot,
} from '@rab-module/integration/houseSceneContract';
import type { EstimationFormDraft, EstimationItem, EstimationItemDraft } from '../types/estimator';

const SYNC_CHANNEL = 'froyek-3d-sync';

export type StudioDomainMode = 'intero' | 'froyek' | 'local';

export function resolveStudioDomain(mode: StudioDomainMode = 'intero'): string {
  if (mode === 'local') return 'http://localhost:5173';
  if (mode === 'froyek') return 'https://3d.froyek.com';
  const env = (import.meta.env as Record<string, string | undefined> | undefined) ?? {};
  return env.VITE_FROYEK_3D_URL?.trim() || env.VITE_INTERO_3D_DOMAIN?.trim() || 'https://3d.intero.id';
}

export function encodeHouseSceneHash(scene: HouseSceneV1): string {
  return compressToEncodedURIComponent(JSON.stringify(scene));
}

export function decodeHouseSceneHash(hash: string): HouseSceneV1 | null {
  try {
    const clean = hash.startsWith('#arch=') ? hash.slice('#arch='.length) : hash;
    const json = decompressFromEncodedURIComponent(clean);
    if (!json) return null;
    const parsed = houseSceneV1Schema.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function buildFroyek3dStudioUrl(
  scene: HouseSceneV1,
  opts?: { domain?: string; mode?: StudioDomainMode; embed?: boolean },
): string {
  const base = (opts?.domain || resolveStudioDomain(opts?.mode ?? 'intero')).replace(/\/+$/, '');
  const query = opts?.embed ? '?embed=1' : '';
  return `${base}/${query}#arch=${encodeHouseSceneHash(scene)}`;
}

export function computeProjectAndRabFromScene(
  baseProject: Project,
  scene: HouseSceneV1,
  baselineTotalRp?: number,
): { project: Project; rab: RabResult; snapshot: RabSnapshot } {
  const updated = applyHouseSceneToProject(baseProject, scene);
  const rab = computeRab({
    model: updated.model,
    settings: DEFAULT_SETTINGS,
    catalog: SEED_CATALOG,
    facade: updated.facade,
    spec: updated.spec,
    scope: updated.scope,
    ppnEnabled: updated.ppnEnabled ?? true,
    iterations: 120,
  });
  const snapshot = rabResultToSnapshot(rab, baselineTotalRp);
  return {
    project: {
      ...updated,
      houseScene: { ...scene, rabSnapshot: snapshot },
    },
    rab,
    snapshot,
  };
}

export function createSynthProjectFromEstimation(
  draft: EstimationFormDraft,
  items: Array<EstimationItem | EstimationItemDraft>,
): Project {
  const combined = `${draft.title || ''} ${draft.notes || ''}`.toLowerCase();
  const floors = /2\s*lantai|lt\.?\s*2|tingkat\s*2/.test(combined)
    ? 2
    : /3\s*lantai|lt\.?\s*3/.test(combined)
      ? 3
      : 1;

  const areaFromItems = items
    .filter((it) => it.included && /^(m2|m²)$/i.test((it.unit || '').trim()))
    .reduce((max, it) => Math.max(max, Number(it.qty) || 0), 0);
  const areaFromTitle = (() => {
    const m = combined.match(/type\s*(\d{2,3})|(\d{2,3})\s*m2|(\d{2,3})\s*m²/);
    const n = m ? Number(m[1] || m[2] || m[3]) : 0;
    return n >= 24 && n <= 400 ? n : 0;
  })();

  const area = Math.max(36, Math.min(260, areaFromTitle || (areaFromItems >= 24 && areaFromItems <= 260 ? Math.round(areaFromItems) : 70)));
  const bedrooms = area >= 90 ? 4 : area >= 60 ? 3 : 2;
  const bathrooms = area >= 65 ? 2 : 1;

  const now = new Date().toISOString();
  const model = createBuildingModel({
    name: draft.title?.trim() || `Rumah Type ${Math.round(area)}`,
    area,
    floors,
    bedrooms,
    bathrooms,
    finishing: 'menengah',
    location: 'Yogyakarta',
  });
  model.rooms = buildAutoRooms(model);

  return {
    id: draft.project_id || `est-arch-${Date.now()}`,
    name: draft.title?.trim() || 'Desain Rumah Froyek 3D',
    createdAt: now,
    updatedAt: now,
    status: 'indikatif',
    archived: false,
    location: model.location,
    model,
    ratesLocked: false,
    lastSavedAt: now,
    stage: 1,
    answers: [],
    facade: defaultFacade('minimalis'),
    spec: defaultSpec({ floors, soil: model.soil }),
    ppnEnabled: true,
    scope: { carport: true, canopy: true, balcony: floors > 1, secondarySkin: false },
  };
}

export function estimationDraftToHouseScene(
  draft: EstimationFormDraft,
  items: Array<EstimationItem | EstimationItemDraft>,
): { baseProject: Project; scene: HouseSceneV1; rab: RabResult; snapshot: RabSnapshot } {
  const baseProject = createSynthProjectFromEstimation(draft, items);
  const rab = computeRab({
    model: baseProject.model,
    settings: DEFAULT_SETTINGS,
    catalog: SEED_CATALOG,
    facade: baseProject.facade,
    spec: baseProject.spec,
    scope: baseProject.scope,
    ppnEnabled: true,
    iterations: 120,
  });
  const scene = projectToHouseScene(baseProject, rab);
  if (draft.customer_name) scene.meta.clientName = draft.customer_name;
  scene.meta.estimationId = draft.code || undefined;
  const snapshot = scene.rabSnapshot ?? rabResultToSnapshot(rab);
  return { baseProject: { ...baseProject, houseScene: scene }, scene, rab, snapshot };
}

export interface Froyek3dHostBridgeOptions {
  sessionNonce: string;
  initialProject: Project;
  initialScene: HouseSceneV1;
  readOnly?: boolean;
  getTargetWindow?: () => Window | null;
  onSceneUpdated?: (payload: {
    scene: HouseSceneV1;
    project: Project;
    rab: RabResult;
    snapshot: RabSnapshot;
  }) => void;
  onSaveRequested?: (payload: {
    target: 'rab_project' | 'estimator_quotation' | 'both';
    scene: HouseSceneV1;
    project: Project;
    rab: RabResult;
    snapshot: RabSnapshot;
  }) => void;
}

export function startFroyek3dHostBridge(opts: Froyek3dHostBridgeOptions) {
  let currentProject = opts.initialProject;
  let currentScene = opts.initialScene;

  const initialComputed = computeProjectAndRabFromScene(currentProject, currentScene);
  const baselineTotalRp = initialComputed.rab.total;
  let currentRab = initialComputed.rab;
  let currentSnapshot = rabResultToSnapshot(currentRab, baselineTotalRp);
  currentScene = { ...currentScene, rabSnapshot: currentSnapshot };
  currentProject = { ...initialComputed.project, houseScene: currentScene };

  let bc: BroadcastChannel | null =
    typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(SYNC_CHANNEL) : null;

  const sendToStudio = (msg: unknown) => {
    try {
      opts.getTargetWindow?.()?.postMessage(msg, '*');
    } catch {
      /* abaikan error lintas origin */
    }
    try {
      bc?.postMessage(msg);
    } catch {
      /* abaikan jika channel sudah ditutup */
    }
  };

  const pushInit = () => {
    sendToStudio({
      type: 'FROYEK_3D_INIT',
      sessionNonce: opts.sessionNonce,
      readOnly: Boolean(opts.readOnly),
      scene: currentScene,
    });
    sendToStudio({
      type: 'FROYEK_3D_RAB_SNAPSHOT',
      sessionNonce: opts.sessionNonce,
      revision: currentScene.meta.revision,
      rabSnapshot: currentSnapshot,
    });
  };

  const handleMessage = (raw: unknown) => {
    const parsed = froyekBridgeMessageSchema.safeParse(raw);
    if (!parsed.success) return;
    const msg = parsed.data;

    if (msg.type === 'FROYEK_3D_READY') {
      pushInit();
      return;
    }

    if (msg.sessionNonce !== opts.sessionNonce) return;

    if (msg.type === 'FROYEK_3D_SCENE_PATCH') {
      const next = computeProjectAndRabFromScene(currentProject, msg.scene, baselineTotalRp);
      currentProject = next.project;
      currentRab = next.rab;
      currentSnapshot = next.snapshot;
      currentScene = { ...msg.scene, rabSnapshot: currentSnapshot };

      opts.onSceneUpdated?.({
        scene: currentScene,
        project: currentProject,
        rab: currentRab,
        snapshot: currentSnapshot,
      });

      sendToStudio({
        type: 'FROYEK_3D_RAB_SNAPSHOT',
        sessionNonce: opts.sessionNonce,
        revision: msg.revision,
        rabSnapshot: currentSnapshot,
      });
    } else if (msg.type === 'FROYEK_3D_SAVE') {
      const next = computeProjectAndRabFromScene(currentProject, msg.scene, baselineTotalRp);
      currentProject = next.project;
      currentRab = next.rab;
      currentSnapshot = next.snapshot;
      currentScene = { ...msg.scene, rabSnapshot: currentSnapshot };

      opts.onSaveRequested?.({
        target: msg.target,
        scene: currentScene,
        project: currentProject,
        rab: currentRab,
        snapshot: currentSnapshot,
      });
    }
  };

  const onWindowMessage = (e: MessageEvent) => handleMessage(e.data);
  if (typeof window !== 'undefined') {
    window.addEventListener('message', onWindowMessage);
  }
  if (bc) {
    bc.onmessage = (e) => handleMessage(e.data);
  }

  return {
    pushInit,
    getLatest: () => ({ project: currentProject, scene: currentScene, rab: currentRab, snapshot: currentSnapshot }),
    dispose: () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('message', onWindowMessage);
      }
      bc?.close();
      bc = null;
    },
  };
}

