import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { Compass, Copy, DoorOpen, EyeOff, Focus, Trash2, X } from 'lucide-react';
import { sceneSource, captureDoc, commitDockCommand } from '../../projectdoc/session';
import { isMobileUxV2Enabled } from '../../lib/mobile-ux-flag';
import { isSimpleShellActive } from '../../lib/simple-shell-flag';
import { SceneController } from '../../three/SceneController';
import { disposeThreeGroup, sceneToRootGroup } from '../../kernel/threeBridge';
import type { FroyekSceneV2 } from '../../kernel/scene';
import { useStore } from '../../store';
import type { V3 } from '../../types';
import { toast } from '../ui';
import { countertopSwatch } from '../../lib/constants';
import { computeDimLines, type DimLine } from '../../dimensions/compute';
import { applyProductionView, buildCabinetFrameLocal, buildProductionPartGroup } from '../../production/cabinetFrameLocal';
import {
  drawRoomRect,
  placeOpeningOnNearestWall,
  polygonArea2D,
  polygonBBox2D,
  resizeRoomRect,
  splitOrDrawWall,
  isOpenOutdoorPerimeterWall,
} from '../../architecture/geometry';
import { FLOOR_MATERIALS, type ArchFloorMaterial, type HouseSceneV1 } from '../../architecture/contract';
import { cyclePick, samePickPoint } from '../../three/archPicking';
import { moveRoomOrElement } from '../../architecture/geometry';
import { CabinetQuickMenu } from './CabinetQuickMenu';
import { activeScenario } from '../../production/hpp';
import { rowOf, wallItemsSorted, wallVec } from '../../engine/walls';

export const sceneRef: { current: SceneController | null } = { current: null };

interface ArchitectureSelectionE2EHook {
  ensureTargets(): { addedWindow: boolean; addedFurniture: boolean };
  targets(): Record<string, { id: string; label: string; point: { x: number; y: number } } | null>;
  debugTargets(): unknown;
  selectedIds(): string[];
  furniturePosition(id: string): { xM: number; zM: number } | null;
  houseName(): string | null;
  undo(): void;
  rotateToOpening(id: string): boolean;
  rotateToFurniture(id: string): boolean;
  setDollhouse(): void;
  setFrontWallsHidden(hidden: boolean): void;
  frontWallsHidden(): boolean;
  windowProbe(): unknown;
  furnitureProbe(): unknown;
  viewProbe(): unknown;
}

interface StructuralLayersE2EHook {
  ensureStructuralFixture(): boolean;
  structuralProbe(): unknown;
  ensureMepFixture(): boolean;
  mepProbe(): unknown;
  brickProbe(): unknown;
  explodeProbe(): unknown;
  cameraPhotoProbe(): unknown;
  explodeDiagnostics(): unknown;
  engineeringDiagnostics(): unknown;
  setEngineeringLayer(layer: 'rebar' | 'trusses' | 'mep', enabled: boolean): unknown;
  engineeringLayerProbe(layer: 'rebar' | 'trusses' | 'mep'): unknown;
  capturePresentation(): unknown;
  realEngineeringProbe(): unknown;
  missingStructuralProbe(): unknown;
  cabinetExplodeDiagnostics(): unknown;
  ensureCabinetExplodeFixture(): unknown;
  cabinetExplodeResetChecks(): unknown;
  selectCabinetForExplode(id: string): void;
}

/** Bus ringan untuk nilai live (koordinat mouse, FPS) agar tidak me-render ulang seluruh UI lewat store. */
export const liveBus = {
  mouse: null as V3 | null, fps: 0,
  listeners: new Set<() => void>(),
  notify() { for (const l of this.listeners) l(); },
  subscribe(l: () => void) { this.listeners.add(l); return () => { this.listeners.delete(l); }; },
};

export function Viewport({ toolbarDockRef = { current: null } }: { toolbarDockRef?: RefObject<HTMLElement | null> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const [dimLines, setDimLines] = useState<DimLine[]>([]);
  const dimBadgeRefs = useRef(new Map<string, HTMLDivElement>());
  const [box, setBox] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [webglError, setWebglError] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; id: string } | null>(null);
  const selectedIdsForDims = useStore((s) => s.selectedIds);
  const [drawStartPt, setDrawStartPt] = useState<{ x: number; z: number } | null>(null);
  const [tapeStartPt, setTapeStartPt] = useState<{ x: number; y: number; z: number } | null>(null);
  const [precInput, setPrecInput] = useState('');
  const [compassDeg, setCompassDeg] = useState(0);
  const [splitRatio, setSplitRatio] = useState(0.5);
  const splitDrag = useRef<{ startY: number; startRatio: number } | null>(null);
  const measurePts = useRef<V3[]>([]);
  const down = useRef<{ x: number; y: number; t: number; shift: boolean; boxSel: boolean; pointerType: string; gizmo: boolean; hitId: string | null } | null>(null);
  const lastMove = useRef(0);
  const longPress = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTap = useRef<{ id: string; t: number } | null>(null);
  const archCycle = useRef<{ point: { x: number; y: number }; id: string | null; t: number }>({ point: { x: 0, y: 0 }, id: null, t: 0 });
  const archDrag = useRef<{ id: string; start: { x: number; z: number }; base: HouseSceneV1; moved: boolean } | null>(null);
  const dragMove = useRef<{ id: string; base: ReturnType<typeof captureDoc>; moved: boolean } | null>(null);
  const walkDrag = useRef<{ lastX: number; lastY: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const st = useStore.getState;
    canvas.addEventListener('pointerdown', () => sceneRef.current?.markInteract());
    let ctl: SceneController;
    try {
      ctl = new SceneController(canvas, {
        onTransformLive: (id, pos, rotY) => st().liveTransform(id, pos, rotY),
        onTransformEnd: (id, pos, rotY, scale) => st().commitTransform(id, pos, rotY, scale),
        onFps: (fps) => { liveBus.fps = fps; liveBus.notify(); },
      }, { antialias: st().canvasPreferences.antialias });
    } catch {
      setWebglError(true);
      return;
    }
    sceneRef.current = ctl;
    const s0 = st();
    let doorSyncSeq = 0;
    const syncOpenDoors = async (desiredIds: string[], mode: 'single' | 'all', instant = false) => {
      const seq = ++doorSyncSeq;
      const desired = new Set(desiredIds);
      const opened = ctl.getOpenItemIds();
      const removed = opened.filter((id) => !desired.has(id));
      const added = [...desired].filter((id) => !opened.includes(id));
      if (removed.length) await ctl.setOpenItems(removed, false, mode, instant);
      if (seq !== doorSyncSeq) return;
      const plan = added.length ? await ctl.setOpenItems(added, true, mode, instant) : undefined;
      if (seq !== doorSyncSeq || (added.length > 0 && !plan)) return;
      const blocked = plan?.blocked.length ?? 0;
      const limited = plan?.limited.length ?? 0;
      if (!instant && (blocked || limited)) {
        const notices = [];
        if (blocked) notices.push(`${blocked} kabinet tidak dapat dibuka`);
        if (limited) notices.push(`${limited} kabinet terbuka sebagian`);
        toast(`${notices.join(', ')} karena terhalang`, 'warning');
      }
      const actual = new Set(ctl.getOpenItemIds());
      const current = st().openIds;
      const safeIds = current.filter((id) => actual.has(id));
      if (safeIds.length !== current.length) st().ui({ openIds: safeIds });
    };
    try {
    ctl.setNavigationSpeed(s0.canvasPreferences.zoomSpeed, s0.canvasPreferences.orbitSpeed);
    ctl.setBackground(s0.theme, s0.settings.appearance?.canvasColor); ctl.setGrid(s0.showGrid); ctl.setShadows(s0.showShadows);
    ctl.setLightingPreset(s0.lightingPreset, s0.exposure);
    const g0 = sceneSource(s0);
    ctl.sync(g0.items, g0.walls, g0.settings);
    let kernelGroup: ReturnType<typeof sceneToRootGroup> = null;
    const syncKernel = (scene: FroyekSceneV2 | null | undefined) => {
      if (kernelGroup) { ctl.setKernelScene(null); disposeThreeGroup(kernelGroup); kernelGroup = null; }
      if (!scene) return;
      const g = sceneToRootGroup(scene, { includeLights: true });
      if (!g) return;
      kernelGroup = g;
      ctl.setKernelScene(g);
    };
    syncKernel(s0.kernelScene);
    ctl.setTool(s0.tool);
    ctl.setManualGizmo(s0.shareMode !== 'view' && !s0.froyekSession.readOnly && !isSimpleShellActive(s0.uiMode));
    ctl.syncDimensions(s0.dimensions);
     ctl.setSelection(s0.selectedIds);
     ctl.setArchitectureSelection(s0.selectedArchIds);
    ctl.setPinMarkers(s0.arPins.a, s0.arPins.b);
    if (s0.designDomain !== 'architecture') {
      ctl.setBrightness(s0.brightness);
    }
    ctl.setPeopleVisible(s0.showPeople);
    ctl.setPeopleHidden(s0.hiddenPeople);
    ctl.setPersonSelection(s0.selectedPersonId);
      ctl.setLightsOn(s0.lightsOn);
      ctl.setLedBrightness(s0.ledBrightness);
    if (s0.openIds.length) void syncOpenDoors(s0.openIds, s0.openIntent, true);
    if (s0.designDomain === 'architecture' && s0.houseScene) {
      ctl.syncArchitecture(s0.houseScene, {
        activeLevel: s0.activeLevel,
        roofMode: s0.roofMode,
        soloActiveLevel: s0.soloLevel || s0.roofMode === 'hidden',
        sectionCut: s0.sectionCut,
        openIds: s0.openArchIds,
        openFurnitureIds: s0.openCabinetIds,
        selectedIds: s0.selectedArchIds,
        lightingPreset: s0.lightingPreset,
      });
      ctl.setFrontWallsHidden(s0.frontWallsHidden, s0.houseScene);
      const initialEngineering = ctl.setEngineeringLayers(s0.engineeringLayers, s0.houseScene);
      if (initialEngineering.rebarSkipped !== s0.engineeringRebarSkipped) st().ui({ engineeringRebarSkipped: initialEngineering.rebarSkipped });
      if (s0.viewMode !== 'perspective') ctl.setViewMode(s0.viewMode, s0.topSubMode);
      else ctl.fitArchitectureCamera();
    } else {
      ctl.setViewMode(s0.viewMode, s0.topSubMode);
      if (s0.items.length) ctl.resetView();
    }

    const e2eHookEnabled = new URLSearchParams(window.location.search).get('e2e-architecture-selection') === '1';
    const structuralE2eEnabled = new URLSearchParams(window.location.search).get('e2e-structural-layers') === '1';
    const e2eHook: ArchitectureSelectionE2EHook | null = e2eHookEnabled ? {
      ensureTargets: () => {
        const state = useStore.getState();
        const scene = state.houseScene;
        if (!scene) return { addedWindow: false, addedFurniture: false };
        let addedWindow = false;
        let addedFurniture = false;
         const wall = [...scene.archWalls]
           .sort((a, b) => a.level - b.level)
           .find((item) => {
             const hasWallAbove = scene.archWalls.some((upper) => upper.level > item.level &&
               ((Math.hypot(upper.start.x - item.start.x, upper.start.z - item.start.z) < 0.1 && Math.hypot(upper.end.x - item.end.x, upper.end.z - item.end.z) < 0.1) ||
                (Math.hypot(upper.start.x - item.end.x, upper.start.z - item.end.z) < 0.1 && Math.hypot(upper.end.x - item.start.x, upper.end.z - item.start.z) < 0.1)));
             if (hasWallAbove) return false;
             if (isOpenOutdoorPerimeterWall(item, scene.rooms) || Math.hypot(item.end.x - item.start.x, item.end.z - item.start.z) < 2.2) return false;
             return !scene.openings.some((opening) => opening.wallId === item.id);
           });
        if (wall) {
          const openingId = `e2e-window-${Date.now().toString(36)}`;
          state.updateHouseScene((current) => ({
            ...current,
            openings: [...current.openings, {
              id: openingId, level: wall.level, wallId: wall.id, kind: 'jendela', t: 0.5,
              widthM: 0.9, heightM: 1.2, sillM: 0.85, swing: 'fixed', frameColor: '#3A2E26',
            }],
          }));
          (window as Window & { __FROYEK_SELECTION_E2E_FIXTURE__?: { windowId?: string; furnitureId?: string } }).__FROYEK_SELECTION_E2E_FIXTURE__ = { ...((window as Window & { __FROYEK_SELECTION_E2E_FIXTURE__?: { windowId?: string; furnitureId?: string } }).__FROYEK_SELECTION_E2E_FIXTURE__ ?? {}), windowId: openingId };
          addedWindow = true;
        }
        const next = useStore.getState();
        if (!next.houseScene?.furniture.some((item) => item.level === next.activeLevel)) {
          const room = next.houseScene?.rooms.find((item) => item.level === next.activeLevel && (item.fungsi === 'ruang_keluarga' || item.fungsi === 'ruang_tamu'));
          if (room) {
            next.applyArchCommandsToStore([{ type: 'add_furniture', roomId: room.id, level: room.level, kind: 'sofa_3' }]);
            addedFurniture = true;
          }
        }
        return { addedWindow, addedFurniture };
      },
      targets: () => {
        const scene = useStore.getState().houseScene;
        if (!scene) return { wall: null, window: null, door: null, furniture: null, room: null, roof: null };
        const fixture = (window as Window & { __FROYEK_SELECTION_E2E_FIXTURE__?: { windowId?: string } }).__FROYEK_SELECTION_E2E_FIXTURE__;
        const find = (kind: string, predicate: (id: string) => boolean = () => true, preferredId?: string) => {
          for (const objectKind of [kind]) {
            const tagged: { id: string; label: string }[] = [];
            ctl.root.traverse((object) => {
              if (object.userData.archKind === objectKind && object.userData.archId && predicate(String(object.userData.archId))) {
                tagged.push({ id: String(object.userData.archId), label: String(object.userData.archLabel ?? object.userData.archId) });
              }
            });
            const ordered = preferredId ? [...tagged.filter((item) => item.id === preferredId), ...tagged.filter((item) => item.id !== preferredId)] : tagged;
              for (const item of ordered) {
                const furniture = kind === 'furniture' ? scene.furniture.find((candidate) => candidate.id === item.id) : undefined;
                const room = kind === 'room' ? scene.rooms.find((candidate) => candidate.id === item.id) : undefined;
                const level = furniture ? scene.levels.find((candidate) => candidate.index === furniture.level) : room ? scene.levels.find((candidate) => candidate.index === room.level) : undefined;
                const roomCenter = room ? room.polygon.reduce((acc, vertex) => ({ x: acc.x + vertex.x / room.polygon.length, z: acc.z + vertex.z / room.polygon.length }), { x: 0, z: 0 }) : null;
                const point = furniture && level
                  ? ctl.architectureWorldScreenPoint({ x: furniture.xM, y: level.elevationM + furniture.yM + furniture.hM / 2, z: furniture.zM })
                  : room && roomCenter && level
                    ? ctl.architectureWorldScreenPoint({ x: roomCenter.x, y: level.elevationM + 0.02, z: roomCenter.z })
                    : ctl.architectureScreenPoint(item.id);
                if (!point) continue;
               if (kind === 'opening') {
                  const offsets: number[][] = [];
                  for (let distance = 0; distance <= 120; distance += 12) {
                    offsets.push([distance, 0], [-distance, 0], [0, distance], [0, -distance]);
                    if (distance > 0) offsets.push([distance, distance], [-distance, distance], [distance, -distance], [-distance, -distance]);
                  }
                 for (const [dx, dy] of offsets) {
                   const candidate = { x: point.x + dx, y: point.y + dy };
                   if (ctl.raycastArch(candidate.x, candidate.y)?.id === item.id) return { ...item, point: candidate };
                 }
                 continue;
               }
                const offsets: number[][] = kind === 'furniture' ? [] : [[0, 0]];
                if (kind === 'furniture') {
                  for (let distance = 0; distance <= 300; distance += 15) {
                    offsets.push([distance, 0], [-distance, 0], [0, distance], [0, -distance]);
                    if (distance > 0) offsets.push([distance, distance], [-distance, distance], [distance, -distance], [-distance, -distance]);
                  }
                }
                for (const [dx, dy] of offsets) {
                  const hit = ctl.raycastArch(point.x + dx, point.y + dy);
                  if (hit?.id === item.id) return { ...item, point: { x: point.x + dx, y: point.y + dy } };
                }
            }
          }
          return null;
        };
        return {
          wall: find('wall', (id) => scene.archWalls.some((wall) => wall.id === id && !wall.interior && !isOpenOutdoorPerimeterWall(wall, scene.rooms))),
          window: find('opening', (id) => scene.openings.some((opening) => opening.id === id && !opening.kind.startsWith('pintu')), fixture?.windowId),
          door: find('opening', (id) => scene.openings.some((opening) => opening.id === id && opening.kind.startsWith('pintu'))),
          furniture: find('furniture', (id) => scene.furniture.some((furniture) => furniture.id === id)),
          room: find('room', (id) => scene.rooms.some((room) => room.id === id)),
          roof: find('roof'),
        };
      },
      debugTargets: () => {
        const scene = useStore.getState().houseScene;
        const tagged: Record<string, string[]> = {};
        ctl.root.traverse((object) => {
          const kind = object.userData.archKind;
          const id = object.userData.archId;
          if (kind && id && (object as { isMesh?: boolean }).isMesh) (tagged[String(kind)] ??= []).push(String(id));
        });
        return { openings: scene?.openings.map(({ id, kind }) => ({ id, kind })), furniture: scene?.furniture.map(({ id, kind, roomId }) => ({ id, kind, roomId })), tagged };
      },
      selectedIds: () => useStore.getState().selectedArchIds,
      furniturePosition: (id) => {
        const furniture = useStore.getState().houseScene?.furniture.find((item) => item.id === id);
        return furniture ? { xM: furniture.xM, zM: furniture.zM } : null;
      },
      houseName: () => useStore.getState().houseScene?.meta.projectName ?? null,
      undo: () => useStore.getState().undo(),
      rotateToOpening: (id) => {
        const scene = useStore.getState().houseScene;
        const opening = scene?.openings.find((item) => item.id === id);
        const wall = scene?.archWalls.find((item) => item.id === opening?.wallId);
        const level = scene?.levels.find((item) => item.index === opening?.level);
        if (!opening || !wall || !level) return false;
        return ctl.faceArchitectureOpening({
          x: (wall.start.x + (wall.end.x - wall.start.x) * opening.t) * 0.001,
          y: level.elevationM + opening.sillM + opening.heightM / 2,
          z: (wall.start.z + (wall.end.z - wall.start.z) * opening.t) * 0.001,
        }, id);
      },
      rotateToFurniture: (id) => {
        const scene = useStore.getState().houseScene;
        const furniture = scene?.furniture.find((item) => item.id === id);
        const level = scene?.levels.find((item) => item.index === furniture?.level);
        if (!furniture || !level) return false;
        return ctl.faceArchitectureObject({ x: furniture.xM, y: level.elevationM + furniture.yM + furniture.hM / 2, z: furniture.zM }, id);
      },
      setDollhouse: () => useStore.getState().ui({ roofMode: 'hidden', soloLevel: true }),
      setFrontWallsHidden: (hidden) => useStore.getState().ui({ frontWallsHidden: hidden }),
      frontWallsHidden: () => useStore.getState().frontWallsHidden,
      windowProbe: () => {
        const scene = useStore.getState().houseScene;
        const id = (window as Window & { __FROYEK_SELECTION_E2E_FIXTURE__?: { windowId?: string } }).__FROYEK_SELECTION_E2E_FIXTURE__?.windowId;
        const opening = scene?.openings.find((item) => item.id === id);
        const wall = scene?.archWalls.find((item) => item.id === opening?.wallId);
        const level = scene?.levels.find((item) => item.index === opening?.level);
        if (!opening || !wall || !level) return null;
        const midpoint = { x: (wall.start.x + (wall.end.x - wall.start.x) * opening.t) * 0.001, y: level.elevationM + opening.sillM + opening.heightM / 2, z: (wall.start.z + (wall.end.z - wall.start.z) * opening.t) * 0.001 };
        const point = ctl.architectureWorldScreenPoint(midpoint);
        return { wallInterior: wall.interior, wallId: wall.id, camera: { x: ctl.camP.position.x, y: ctl.camP.position.y, z: ctl.camP.position.z }, midpoint, point, hits: point ? ctl.raycastArchHits(point.x, point.y).map((hit) => ({ id: hit.id, kind: hit.kind, distance: hit.distance })) : [] };
      },
      furnitureProbe: () => {
        const scene = useStore.getState().houseScene;
        return scene?.furniture.map((item) => {
          const level = scene.levels.find((candidate) => candidate.index === item.level);
          const point = level ? ctl.architectureWorldScreenPoint({ x: item.xM, y: level.elevationM + item.yM + item.hM / 2, z: item.zM }) : null;
          return { id: item.id, level: item.level, xM: item.xM, yM: item.yM, zM: item.zM, visible: item.level === useStore.getState().activeLevel, point, hits: point ? ctl.raycastArchHits(point.x, point.y).map((hit) => ({ id: hit.id, kind: hit.kind, distance: hit.distance })) : [] };
        }) ?? [];
      },
      viewProbe: () => {
        const scene = useStore.getState().houseScene;
        const furniture = scene?.furniture.find((item) => item.level === useStore.getState().activeLevel);
        const walls = scene?.archWalls.map((wall) => {
          const dx = wall.end.x - wall.start.x;
          const dz = wall.end.z - wall.start.z;
          const lengthSquared = dx * dx + dz * dz || 1;
          const t = furniture ? Math.max(0, Math.min(1, ((furniture.xM - wall.start.x) * dx + (furniture.zM - wall.start.z) * dz) / lengthSquared)) : 0;
          const px = wall.start.x + dx * t;
          const pz = wall.start.z + dz * t;
          return { id: wall.id, interior: wall.interior, distanceM: furniture ? Math.hypot(furniture.xM - px, furniture.zM - pz) : null };
        }).sort((a, b) => (a.distanceM ?? Infinity) - (b.distanceM ?? Infinity)).slice(0, 5);
        return { storeViewMode: useStore.getState().viewMode, activeLevel: useStore.getState().activeLevel, camera: ctl.architectureCameraDiagnostics(), furniture, nearestWalls: walls };
      },
    } : null;
    if (e2eHook) (window as Window & { __FROYEK_SELECTION_E2E__?: ArchitectureSelectionE2EHook }).__FROYEK_SELECTION_E2E__ = e2eHook;
    const structuralHook: StructuralLayersE2EHook | null = structuralE2eEnabled ? {
      ensureStructuralFixture: () => {
        const scene = useStore.getState().houseScene;
        if (!scene) return false;
        if (!scene.structural) {
          const footprint = scene.levels[0]?.footprint ?? [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }];
          const first = footprint[0];
          const second = footprint[1] ?? { x: first.x + 4, z: first.z };
          useStore.getState().updateHouseScene((current) => ({
            ...current,
            sourceGeometryHash: current.meta.geometryHash,
            structural: {
              version: 'StructuralGraphV1', modelId: 'e2e-structural-fixture', disclaimer: 'Test fixture only', axesX: [], axesZ: [],
              columns: [], beams: [], slabs: [], roofTrusses: [], rebarSchedules: [],
              foundations: [{ id: 'e2e-foundation', level: 0, kind: 'strip_batu_kali', start: first, end: second, topWidth: 0.3, bottomWidth: 0.5, height: 0.5, aanstamping: 0.1, sand: 0.1, depth: -0.8 }],
              reconciliation: { columns: {}, kolomPraktis: {}, sloof: {}, stripBatuKali: {}, footplat: {}, foundations: {}, beams: {}, ringBalok: {}, slabs: {}, total: {} },
            },
          }));
        }
        return true;
      },
      structuralProbe: () => {
        const state = useStore.getState();
        const group = ctl.getStructuralGroup();
        if (!group) return { state: state.engineeringLayers, group: null };
        group.updateMatrixWorld(true);
        const meshes: Array<{ id: string; visible: boolean; minY: number }> = [];
        group.traverse((object) => {
          const mesh = object as THREE.Mesh;
          let layerNode: THREE.Object3D | null = object;
          while (layerNode && layerNode.userData.engineeringLayer !== 'foundation') layerNode = layerNode.parent;
          if (!mesh.isMesh || !layerNode) return;
          mesh.geometry.computeBoundingBox();
          const box = mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld);
          let visible = true;
          for (let ancestor: THREE.Object3D | null = object; ancestor; ancestor = ancestor.parent) if (!ancestor.visible) { visible = false; break; }
          let taggedNode: THREE.Object3D | null = object;
          while (taggedNode && typeof taggedNode.userData.archId !== 'string') taggedNode = taggedNode.parent;
          meshes.push({ id: String(taggedNode?.userData.archId ?? layerNode.userData.archId), visible, minY: box.min.y });
        });
        return { state: state.engineeringLayers, status: group.userData.engineeringStatus, meshes, groundOpacity: ctl.getEngineeringGroundOpacity() };
      },
      ensureMepFixture: () => {
        const scene = useStore.getState().houseScene;
        if (!scene) return false;
        if (scene.mep) return true;
        const next = { ...scene, sourceGeometryHash: scene.meta.geometryHash, mep: {
          version: 'MepSystemGraphV1' as const, seed: 22,
          electrical: {
            lighting: [{ id: 'e2e-light', level: 0, x: 1, y: 2.6, z: 1, type: 'downlight_led', lumen: 800, watt: 8, circuitId: 'L1', targetLux: 300, roomLuxAchieved: 280 }],
            switches: [{ id: 'e2e-switch', level: 0, x: 1.2, y: 1.2, z: 1, type: 'single', controls: [], side: 'wall', distanceFromOpeningM: 0.2 }],
            outlets: [{ id: 'e2e-outlet', level: 0, x: 1.4, y: 0.3, z: 1, type: 'wall_general', heightCm: 30, watt: 100, circuitId: 'G1', waterproof: false }],
            panels: [{ id: 'e2e-mcb', level: 0, x: 0.3, y: 1, z: 0.3, label: 'MCB', mainBreakerA: 20, circuitIds: [] }], circuits: [], luxSummary: [], totalVa: 0, recommendedVa: 0, cableBranchM: 0, feederM: 0, conduitM: 0, pointCount: 3,
          },
          plumbing: { fixtures: [{ id: 'e2e-tank', kind: 'roof_tank', label: 'Toren', level: 1, x: 2, y: 3, z: 2 }], pipes: [{ id: 'e2e-pipe', network: 'clean_water', from: 'a', to: 'b', diameterInch: 1, lengthM: 2, level: 0, material: 'PPR', points: [{ x: 1, y: 0.4, z: 1 }, { x: 2, y: 0.4, z: 1 }], trunk: true }] },
          hvac: { acUnits: [], exhaustFans: [] }, lighting: [], switches: [], outlets: [], panels: [], circuits: [], takeoff: { lines: [], electricalPointCount: 3, waterPointCount: 1, totalNewItems: 0, variables: {} },
        } };
        useStore.getState().updateHouseScene(() => next);
        return true;
      },
      mepProbe: () => {
        const built = ctl.getMepBuild();
        return built ? { status: built.status, meshCount: built.meshCount, skipped: built.skipped, buildMs: built.buildMs, accounting: built.accounting, visible: built.group.visible, tags: built.group.children.map((child) => ({ id: child.userData.archId, kind: child.userData.archKind })) } : null;
      },
      brickProbe: () => {
        const values: Array<{ id: string; colors: string[]; opacity: number[] }> = [];
        const root = ctl.getArchitectureGroup();
        root?.traverse((object) => {
          const mesh = object as THREE.Mesh;
          if (!mesh.isMesh || mesh.userData.archKind !== 'wall') return;
          const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          values.push({ id: String(mesh.userData.archId), colors: materials.map((material) => (material as THREE.MeshStandardMaterial).color?.getHexString?.() ?? ''), opacity: materials.map((material) => material.opacity) });
        });
        return values;
      },
      explodeProbe: () => ({ mode: st().appMode, amount: st().explodeAmount, houseAmount: st().explodeHouseAmount, positions: st().items.map((item) => ({ id: item.id, position: item.position })) }),
      cameraPhotoProbe: () => ({ cameraPresetRequest: st().cameraPresetRequest, photoRequest: st().presentationPhotoRequest }),
      explodeDiagnostics: () => ({ state: { cabinet: st().explodeAmount, house: st().explodeHouseAmount, appMode: st().appMode }, groups: ctl.getExplodeDiagnostics() }),
      engineeringDiagnostics: () => ctl.getEngineeringDiagnostics(),
      setEngineeringLayer: (layer, enabled) => {
        const scene = useStore.getState().houseScene;
        if (!scene) return null;
        return ctl.setEngineeringLayers({ [layer]: enabled }, scene);
      },
      engineeringLayerProbe: (layer) => {
        const group = layer === 'mep' ? ctl.getMepBuild()?.group : ctl.getStructuralGroup();
        if (!group) return { layer, meshCount: 0, visibleMeshCount: 0 };
        let visibleMeshCount = 0;
        group.traverse((object) => {
          const mesh = object as THREE.Mesh;
          if (!mesh.isMesh) return;
          for (let parent: THREE.Object3D | null = object; parent; parent = parent.parent) {
            if (!parent.visible) return;
          }
          if (layer === 'mep') visibleMeshCount += 1;
          else {
            let tagged: THREE.Object3D | null = object;
            while (tagged && tagged !== group && tagged.userData.engineeringLayer !== layer) tagged = tagged.parent;
            if (tagged?.userData.engineeringLayer === layer) visibleMeshCount += 1;
          }
        });
        return { layer, meshCount: group.children.length, visibleMeshCount };
      },
      capturePresentation: () => ctl.capturePresentation(),
      realEngineeringProbe: () => {
        const scene = st().houseScene;
        const result = scene ? ctl.setEngineeringLayers({ rebar: true, trusses: true, mep: true }, scene) : null;
        return { levels: scene?.levels.length ?? 0, hasStructural: Boolean(scene?.structural), hasMep: Boolean(scene?.mep), result: result ? { status: result.status, rebarSkipped: result.rebarSkipped, mep: result.mep ? { status: result.mep.status, meshCount: result.mep.meshCount, skipped: result.mep.skipped, buildMs: result.mep.buildMs } : null } : null, diagnostics: ctl.getEngineeringDiagnostics() };
      },
      missingStructuralProbe: async () => {
        const scene = st().houseScene;
        if (!scene) return null;
        const missing = { ...scene, structural: undefined };
        st().updateHouseScene(() => missing, false);
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const panel = { status: 'missing', structuralToggleCount: document.querySelectorAll('[data-testid^="toggle-structural-"]').length, text: document.querySelector('[data-testid="structural-status"]')?.textContent ?? '' };
        st().updateHouseScene(() => scene, false);
        return panel;
      },
      cabinetExplodeDiagnostics: () => ({ state: { amount: st().explodeAmount, appMode: st().appMode, itemCount: st().items.length }, units: ctl.getCabinetExplodeDiagnostics() }),
      ensureCabinetExplodeFixture: () => {
        const state = st();
        state.setDesignDomain('interior');
        state.newProject('E2E Cabinet Explode');
        const first = state.addItem({ id: 'e2e-cabinet-0', type: 'base', name: 'Kabinet 0 derajat', dims: { w: 800, h: 800, d: 600 }, position: { x: 0, y: 0, z: 0 }, rotationY: 0 }, null, { select: false, history: false });
        const second = state.addItem({ id: 'e2e-cabinet-90', type: 'base', name: 'Kabinet 90 derajat', dims: { w: 800, h: 800, d: 600 }, position: { x: 1200, y: 0, z: 0 }, rotationY: 90 }, null, { select: false, history: false });
        state.setAppMode('production');
        state.setSelection([first]);
        return { first, second };
      },
      cabinetExplodeResetChecks: () => {
        const state = st();
        const before = state.explodeAmount;
        state.setExplodeView(0);
        state.patchItem('e2e-cabinet-0', { position: { x: 250, y: 0, z: 100 } }, false);
        const afterMove = st().explodeAmount;
        state.setExplodeView(500);
        state.addItem({ id: 'e2e-cabinet-added', type: 'base', name: 'Kabinet tambahan', dims: { w: 600, h: 800, d: 600 }, position: { x: 2200, y: 0, z: 0 }, rotationY: 0 }, null, { select: false, history: false });
        const afterAdd = st().explodeAmount;
        state.setExplodeView(500);
        state.setAppMode('design');
        return { before, afterMove, afterAdd, afterMode: st().explodeAmount };
      },
      selectCabinetForExplode: (id) => { st().setAppMode('production'); st().setSelection([id]); },
    } : null;
    if (structuralHook) (window as Window & { __FROYEK_STRUCTURAL_LAYERS_E2E__?: StructuralLayersE2EHook }).__FROYEK_STRUCTURAL_LAYERS_E2E__ = structuralHook;

    const refreshDims = () => {
      const s = st();
      if (!s.showDimensions) { setDimLines([]); ctl.setDimensionOverlay([], s.theme === 'dark'); return; }
      const lines = computeDimLines(s.items, s.walls, s.settings, s.dimLayers, s.selectedIds, s.dimUnit, s.dimDecimals);
      setDimLines(lines);
      ctl.setDimensionOverlay(lines, s.theme === 'dark');
    };
    refreshDims();
    let frameCleanup: (() => void) | null = null;
    let fitted = false;
    /** Bangun overlay rangka hollow saat Mode Produksi (tab Rangka 3D). */
    const syncFrame = () => {
      const s = st();
      if (frameCleanup) { frameCleanup(); frameCleanup = null; }
      ctl.setFrameOverlay(null);
      const inRangka = s.appMode === 'production' && s.prodTab === 'rangka' && s.items.length > 0;
      const view = s.settings.production.frameView;
      const clean = inRangka && view !== 'solid';
      // View "Rangka Only" / "Exploded View": sembunyikan dinding, countertop & kabinet solid → hanya rangka.
      ctl.setRoomVisible(!clean);
      const showDesignedCabinets = !inRangka || view === 'solid' || view === 'exploded';
      ctl.setCabinetVisible(showDesignedCabinets, inRangka && view === 'solid');
      if (!inRangka) { ctl.setSkinOpacity(null); return; }
      // Overlay produksi merender layer rangka/ACP sendiri; kabinet solid tidak
      // boleh ikut transparan karena itu mengubah depth buffer di belakang ACP.
      ctl.setSkinOpacity(null);
      const parts = buildCabinetFrameLocal(s.items, s.settings, undefined, { defaultMethod: activeScenario(s.settings).method })
        .filter((part) => view !== 'solid' || !part.concrete_existing);
      const g = buildProductionPartGroup(parts, s.items);
      applyProductionView(g.group, view === 'frame' ? 'frame_only' : view, s.explodeAmount);
      g.group.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const itemId = String(object.userData.itemId ?? '');
        const item = s.items.find((candidate) => candidate.id === itemId);
        if ((s.frameHideDoors && ['door', 'drawer'].includes(object.userData.partRole)) || (s.frameHideBlocks && item?.visible === false)) {
          object.visible = false;
          object.userData.productionForcedHidden = true;
        }
      });
      ctl.setFrameOverlay(g.group);
      frameCleanup = g.dispose;
    };
    syncFrame();
    const unsub = useStore.subscribe((s, p) => {
      if (s.items !== p.items || s.walls !== p.walls || s.settings !== p.settings || s.projectDoc !== p.projectDoc || s.docPending !== p.docPending) {
        const g = sceneSource(s);
        ctl.sync(g.items, g.walls, g.settings);
        ctl.updateFrontElevation();
        if (!s.lightsOn) ctl.setLightsOn(false);
      }
      if (s.kernelScene !== p.kernelScene) syncKernel(s.kernelScene);
      if (s.selectedIds !== p.selectedIds) ctl.setSelection(s.selectedIds);
      if (s.tool !== p.tool || s.uiMode !== p.uiMode || s.shareMode !== p.shareMode || s.froyekSession.readOnly !== p.froyekSession.readOnly) {
        ctl.setManualGizmo(s.shareMode !== 'view' && !s.froyekSession.readOnly && !isSimpleShellActive(s.uiMode));
        ctl.setTool(s.tool);
        if (s.tool !== 'tape' && s.tool !== 'dimension' && s.tool !== 'protractor') { measurePts.current = []; ctl.clearPreview(); }
      }
      if (s.viewDim !== p.viewDim || s.ortho2D !== p.ortho2D) {
        ctl.setViewDimension(s.viewDim, s.ortho2D);
      } else if (s.viewMode !== p.viewMode) {
        ctl.setViewMode(s.viewMode, s.topSubMode);
        if (s.designDomain === 'architecture' && s.houseScene) {
          ctl.syncArchitecture(s.houseScene, {
            activeLevel: s.activeLevel,
            roofMode: s.roofMode,
            soloActiveLevel: s.soloLevel || s.roofMode === 'hidden',
            sectionCut: s.sectionCut,
            openIds: s.openArchIds,
            openFurnitureIds: s.openCabinetIds,
            selectedIds: s.selectedArchIds,
            lightingPreset: s.lightingPreset,
          });
        }
      }
      if (s.walkthroughMode !== p.walkthroughMode) {
        const lvElev = s.houseScene?.levels.find((l) => l.index === s.activeLevel)?.elevationM ?? 0;
        ctl.setWalkthroughMode(s.walkthroughMode, lvElev);
      }
      if (s.frontWallsHidden !== p.frontWallsHidden || s.activeLevel !== p.activeLevel || s.viewMode !== p.viewMode) {
        if (s.designDomain === 'architecture') ctl.setFrontWallsHidden(s.frontWallsHidden, s.houseScene);
      }
      if (s.engineeringLayers !== p.engineeringLayers || s.houseScene !== p.houseScene) {
        const engineering = ctl.setEngineeringLayers(s.engineeringLayers, s.houseScene);
        if (engineering.rebarSkipped !== s.engineeringRebarSkipped) st().ui({ engineeringRebarSkipped: engineering.rebarSkipped });
        if (engineering.mep) st().ui({ mepStatus: engineering.mep.status, mepMeshCount: engineering.mep.meshCount, mepSkipped: engineering.mep.skipped, mepBuildMs: engineering.mep.buildMs });
      }
      if (s.exposedBrick !== p.exposedBrick) ctl.setExposedBrick(s.exposedBrick);
      if (s.walkthroughMode && s.activeLevel !== p.activeLevel && s.houseScene) {
        const lvElev = s.houseScene.levels.find((l) => l.index === s.activeLevel)?.elevationM ?? 0;
        ctl.moveWalkthrough(0, 0, lvElev);
      }
      if (s.viewDim !== p.viewDim || s.ortho2D !== p.ortho2D) ctl.setViewDimension(s.viewDim, s.ortho2D);
      else if (s.topSubMode !== p.topSubMode) ctl.setTopSubMode(s.topSubMode);
      if (s.openIds !== p.openIds) {
        void syncOpenDoors(s.openIds, s.openIntent);
      }
      if (s.brightness !== p.brightness && s.designDomain !== 'architecture') ctl.setBrightness(s.brightness);
      if (s.lightingPreset !== p.lightingPreset || s.exposure !== p.exposure) {
        ctl.setLightingPreset(s.lightingPreset, s.exposure);
      }
      if (s.showPeople !== p.showPeople) ctl.setPeopleVisible(s.showPeople);
      if (s.hiddenPeople !== p.hiddenPeople) ctl.setPeopleHidden(s.hiddenPeople);
      if (s.selectedPersonId !== p.selectedPersonId) ctl.setPersonSelection(s.selectedPersonId);
      if (s.lightsOn !== p.lightsOn) ctl.setLightsOn(s.lightsOn);
      if (s.ledBrightness !== p.ledBrightness) ctl.setLedBrightness(s.ledBrightness);
      if (s.explodeAmount !== p.explodeAmount || s.explodeSelectedOnly !== p.explodeSelectedOnly || s.selectedIds !== p.selectedIds) ctl.setProductionExplode(s.explodeAmount, s.selectedIds, s.explodeSelectedOnly);
      if (s.explodeHouseAmount !== p.explodeHouseAmount || s.activeLevel !== p.activeLevel) ctl.setHouseExplode(s.explodeHouseAmount, s.activeLevel);
      if (s.cameraPresetRequest !== p.cameraPresetRequest && s.cameraPresetRequest) ctl.setCameraPreset(s.cameraPresetRequest.preset);
      if (s.presentationPhotoRequest !== p.presentationPhotoRequest && s.presentationPhotoRequest) {
        const image = ctl.screenshotPresentation();
        const link = document.createElement('a'); link.href = image; link.download = 'presentasi-rumah.png'; link.click();
      }
      if (s.appMode !== p.appMode && s.appMode !== 'production') {
        s.ui({ explodeAmount: 0, explodeHouseAmount: 0 });
      }
      if (s.items !== p.items || s.walls !== p.walls) {
        if (s.explodeAmount > 0) s.setExplodeView(0);
        if (s.explodeHouseAmount > 0) s.setHouseExplode(0);
      }
      if (s.xray !== p.xray) ctl.setXray(s.xray);
      if (s.explode !== p.explode) ctl.setExplodeMode(s.explode);
      if (s.theme !== p.theme || s.settings.appearance?.canvasColor !== p.settings.appearance?.canvasColor) ctl.setBackground(s.theme, s.settings.appearance?.canvasColor);
      if (s.showGrid !== p.showGrid) ctl.setGrid(s.showGrid);
      if (s.showShadows !== p.showShadows) ctl.setShadows(s.showShadows);
      if (s.canvasPreferences !== p.canvasPreferences) ctl.setNavigationSpeed(s.canvasPreferences.zoomSpeed, s.canvasPreferences.orbitSpeed);
      if (s.dimensions !== p.dimensions) ctl.syncDimensions(s.dimensions);
      if (s.focusRequest !== p.focusRequest) ctl.focus(s.designDomain === 'architecture' ? s.selectedArchIds : s.selectedIds);
      if (s.zoomRequest !== p.zoomRequest && s.zoomRequest.dir) ctl.zoom(1.35 ** s.zoomRequest.dir);
      if (s.items !== p.items || s.walls !== p.walls || s.settings !== p.settings || s.selectedIds !== p.selectedIds || s.showDimensions !== p.showDimensions || s.dimLayers !== p.dimLayers || s.dimUnit !== p.dimUnit || s.dimDecimals !== p.dimDecimals || s.theme !== p.theme) refreshDims();
      if (s.arPins !== p.arPins) ctl.setPinMarkers(s.arPins.a, s.arPins.b);
      if (s.appMode !== p.appMode) {
        try { useStore.getState().ui({ designThumb: ctl.screenshot('jpg') }); } catch { /* abaikan */ }
        if (s.appMode !== 'production') { ctl.setPaused(false); ctl.resize(); }
      }
      if (s.appMode !== p.appMode || s.prodTab !== p.prodTab) {
        syncFrame();
        if (s.appMode === 'production') {
          ctl.setPaused(s.prodTab !== 'rangka');
          if (s.prodTab === 'rangka') { ctl.resize(); if (!fitted) { fitted = true; const b = ctl.frameOverlayBounds(); ctl.fitCameraToObject(b.center, b.size * 1.05); } }
        } else {
          ctl.setPaused(false);
          refreshDims();
        }
      } else if (s.appMode === 'production' && s.prodTab === 'rangka' && (s.items !== p.items || s.walls !== p.walls || s.settings !== p.settings || s.selectedIds !== p.selectedIds || s.frameLabelMode !== p.frameLabelMode || s.frameLabelScale !== p.frameLabelScale || s.frameHideBlocks !== p.frameHideBlocks || s.frameHideDoors !== p.frameHideDoors || s.explodeAmount !== p.explodeAmount)) {
        syncFrame();
      }
      const archGeomChanged =
        s.designDomain !== p.designDomain ||
        s.houseScene !== p.houseScene ||
        s.activeLevel !== p.activeLevel ||
        s.roofMode !== p.roofMode ||
        s.soloLevel !== p.soloLevel ||
        s.openArchIds !== p.openArchIds ||
         s.openCabinetIds !== p.openCabinetIds ||
         s.lightingPreset !== p.lightingPreset;
      const wallColorChanged = s.houseScene?.rooms.some((room, index) => room.wallColor !== p.houseScene?.rooms[index]?.wallColor) || s.houseScene?.rooms.length !== p.houseScene?.rooms.length;
      if (wallColorChanged) {
        // room.wallColor is a visual input, so it must rebuild the wall face overlays.
        ctl.syncArchitecture(s.houseScene, {
          activeLevel: s.activeLevel, roofMode: s.roofMode, soloActiveLevel: s.soloLevel || s.roofMode === 'hidden', sectionCut: s.sectionCut,
          openIds: s.openArchIds, openFurnitureIds: s.openCabinetIds, selectedIds: s.selectedArchIds, lightingPreset: s.lightingPreset,
        });
      }
      if (archGeomChanged) {
        ctl.syncArchitecture(s.designDomain === 'architecture' ? s.houseScene : null, {
          activeLevel: s.activeLevel,
          roofMode: s.roofMode,
          soloActiveLevel: s.soloLevel || s.roofMode === 'hidden',
          sectionCut: s.sectionCut,
          openIds: s.openArchIds,
          openFurnitureIds: s.openCabinetIds,
          selectedIds: s.selectedArchIds,
          lightingPreset: s.lightingPreset,
        });
        if (s.designDomain === 'architecture' && s.designDomain !== p.designDomain && s.houseScene) {
          ctl.fitArchitectureCamera();
        }
      } else if (s.sectionCut !== p.sectionCut && s.designDomain === 'architecture') {
        ctl.updateArchitectureSectionCut(s.sectionCut);
      }
       if (s.resetViewRequest !== p.resetViewRequest) ctl.resetView();
       if (s.selectedArchIds !== p.selectedArchIds) ctl.setArchitectureSelection(s.selectedArchIds);
    });
    const ro = new ResizeObserver(() => ctl.resize());
    if (hostRef.current) ro.observe(hostRef.current);
    requestAnimationFrame(() => ctl.resize());
    return () => { doorSyncSeq++; unsub(); ro.disconnect(); if (e2eHook && (window as Window & { __FROYEK_SELECTION_E2E__?: ArchitectureSelectionE2EHook }).__FROYEK_SELECTION_E2E__ === e2eHook) delete (window as Window & { __FROYEK_SELECTION_E2E__?: ArchitectureSelectionE2EHook }).__FROYEK_SELECTION_E2E__; if (structuralHook && (window as Window & { __FROYEK_STRUCTURAL_LAYERS_E2E__?: StructuralLayersE2EHook }).__FROYEK_STRUCTURAL_LAYERS_E2E__ === structuralHook) delete (window as Window & { __FROYEK_STRUCTURAL_LAYERS_E2E__?: StructuralLayersE2EHook }).__FROYEK_STRUCTURAL_LAYERS_E2E__; if (frameCleanup) frameCleanup(); if (kernelGroup) { ctl.setKernelScene(null); disposeThreeGroup(kernelGroup); kernelGroup = null; } ctl.dispose(); sceneRef.current = null; };
    } catch {
      doorSyncSeq++;
      setWebglError(true);
      try { ctl.dispose(); } catch { /* abaikan */ }
      sceneRef.current = null;
    }
  }, []);

  useEffect(() => {
    let raf = 0;
    const positionBadges = () => {
      const ctl = sceneRef.current;
      const host = hostRef.current;
      if (ctl && host) {
        const rect = host.getBoundingClientRect();
        const placed: Array<{ x: number; y: number; width: number; height: number }> = [];
        const ordered = [...dimLines].sort((a, b) => Number(selectedIdsForDims.includes(b.itemId ?? '')) - Number(selectedIdsForDims.includes(a.itemId ?? '')));
        for (const line of ordered) {
          const element = dimBadgeRefs.current.get(line.id);
          if (!element) continue;
          const mid = new THREE.Vector3((line.a.x + line.b.x) / 2 + line.off.x, (line.a.y + line.b.y) / 2 + line.off.y, (line.a.z + line.b.z) / 2 + line.off.z).multiplyScalar(0.001).project(ctl.camera);
          if (mid.z > 1 || mid.z < -1 || Math.abs(mid.x) > 1.15 || Math.abs(mid.y) > 1.15) { element.style.display = 'none'; continue; }
          const x = ((mid.x + 1) / 2) * rect.width;
          let y = ((1 - mid.y) / 2) * rect.height;
          const width = element.offsetWidth;
          const height = element.offsetHeight;
          const collision = (px: number, py: number) => placed.some((other) => Math.abs(other.x - px) < (other.width + width) / 2 + 4 && Math.abs(other.y - py) < (other.height + height) / 2 + 3);
          let attempts = 0;
          while (collision(x, y) && attempts < 4) { y += 18; attempts += 1; }
          if (collision(x, y)) { element.style.display = 'none'; continue; }
          placed.push({ x, y, width, height });
          element.style.display = 'block';
          element.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
        }
      }
      raf = requestAnimationFrame(positionBadges);
    };
    raf = requestAnimationFrame(positionBadges);
    return () => cancelAnimationFrame(raf);
  }, [dimLines, selectedIdsForDims]);

  // ─── Pointer interaction ───
  const onPointerDown = (e: React.PointerEvent) => {
    const ctl = sceneRef.current; if (!ctl) return;
    setCtxMenu(null);
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const s = useStore.getState();
    if (s.walkthroughMode && ctl.isWalkthroughActive()) {
      walkDrag.current = { lastX: e.clientX, lastY: e.clientY };
      return;
    }
    const boxSel = s.tool === 'select' && e.shiftKey;
    const initialHit = s.designDomain === 'interior' ? ctl.raycastItem(e.clientX, e.clientY) : null;
    down.current = { x: e.clientX, y: e.clientY, t: performance.now(), shift: e.shiftKey, boxSel, pointerType: e.pointerType, gizmo: !!ctl.transform.axis, hitId: initialHit?.id ?? null };
    if (s.shareMode === 'view' || s.froyekSession.readOnly) return;
    if (s.designDomain === 'architecture' && s.houseScene && s.archTool === 'move') {
      const hit = ctl.raycastArch(e.clientX, e.clientY);
      if (hit) {
        archDrag.current = { id: hit.id, start: { x: hit.pointM.x, z: hit.pointM.z }, base: s.houseScene, moved: false };
        ctl.setControlsEnabled(false);
      }
    }
    if (boxSel) { ctl.setControlsEnabled(false); setBox({ x1: e.clientX, y1: e.clientY, x2: e.clientX, y2: e.clientY }); }
    if (e.pointerType === 'touch') {
      const hit = ctl.raycastItem(e.clientX, e.clientY);
      if (hit && isMobileUxV2Enabled() && useStore.getState().uiMode === 'advanced') {
        longPress.current = setTimeout(() => {
          const st = useStore.getState();
          const item = st.items.find((i) => i.id === hit.id);
          if (!item || item.locked || st.shareMode === 'view') return;
          if (item.wallId) { toast('Kabinet di dinding digeser lewat alat Geser.', 'info'); return; }
          st.setSelection([hit.id]);
          dragMove.current = { id: hit.id, base: captureDoc(), moved: false };
          ctl.setControlsEnabled(false);
          navigator.vibrate?.(40);
        }, 450);
      } else if (hit && !isMobileUxV2Enabled()) {
        longPress.current = setTimeout(() => {
          if (!down.current) return;
          navigator.vibrate?.(50);
          useStore.getState().setSelection([hit.id]);
          setCtxMenu({ x: e.clientX, y: e.clientY, id: hit.id });
          down.current = null;
        }, 500);
      }
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const ctl = sceneRef.current; if (!ctl) return;
    const current = useStore.getState();
    if (current.designDomain === 'architecture' && current.houseScene && performance.now() - lastMove.current > 50) {
      lastMove.current = performance.now();
      ctl.setArchitectureHover(ctl.raycastArchHits(e.clientX, e.clientY)[0]?.id ?? null);
    }
    if (archDrag.current && current.houseScene) {
      const point = ctl.raycastArchPlaneM(e.clientX, e.clientY, current.houseScene.levels.find((l) => l.index === current.activeLevel)?.elevationM ?? 0);
      if (point) {
        const drag = archDrag.current;
        useStore.getState().updateHouseScene((scene) => moveRoomOrElement(scene, drag.id, point.x - drag.start.x, point.z - drag.start.z), false);
        drag.start = point;
        drag.moved = true;
      }
      return;
    }
    if (walkDrag.current && ctl.isWalkthroughActive()) {
      const dx = e.clientX - walkDrag.current.lastX;
      const dy = e.clientY - walkDrag.current.lastY;
      walkDrag.current = { lastX: e.clientX, lastY: e.clientY };
      ctl.lookWalkthrough(dx * 0.0045, dy * 0.0035);
      return;
    }
    const d = down.current;
    if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 && longPress.current && !dragMove.current) { clearTimeout(longPress.current); longPress.current = null; }
    if (dragMove.current) {
      const p = ctl.raycastPoint(e.clientX, e.clientY);
      const it = useStore.getState().items.find((i) => i.id === dragMove.current?.id);
      if (p && it) {
        dragMove.current.moved = true;
        useStore.getState().liveTransform(it.id, { x: p.x, y: it.position.y, z: p.z }, it.rotationY);
      }
      return;
    }
    if (d?.boxSel) setBox({ x1: d.x, y1: d.y, x2: e.clientX, y2: e.clientY });
    const s = useStore.getState();
    const now = performance.now();
    if (e.pointerType === 'mouse' && now - lastMove.current > 50) {
      lastMove.current = now;
      const p = ctl.raycastPoint(e.clientX, e.clientY);
      liveBus.mouse = p; liveBus.notify();
      if ((s.tool === 'tape' || s.tool === 'dimension' || s.tool === 'protractor') && measurePts.current.length && p) ctl.setPreview(measurePts.current, p);
    }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const ctl = sceneRef.current; if (!ctl) return;
    if (walkDrag.current) {
      walkDrag.current = null;
      return;
    }
    if (longPress.current) { clearTimeout(longPress.current); longPress.current = null; }
    if (dragMove.current) {
      const drag = dragMove.current;
      dragMove.current = null;
      ctl.setControlsEnabled(true);
      const it = useStore.getState().items.find((i) => i.id === drag.id);
      if (it && drag.moved && useStore.getState().shareMode !== 'view') {
        const errors = commitDockCommand(drag.base, { type: 'move_item', targetIds: [drag.id], positionCm: { x: it.position.x / 10, y: it.position.y / 10, z: it.position.z / 10 } });
        if (errors[0]) toast(errors[0], 'error');
      } else {
        const src = drag.base.items.find((i) => i.id === drag.id);
        if (src) useStore.getState().liveTransform(drag.id, { x: src.positionCm.x * 10, y: src.positionCm.y * 10, z: src.positionCm.z * 10 }, src.rotationY);
      }
      return;
    }
    if (archDrag.current) {
      const drag = archDrag.current;
      archDrag.current = null;
      ctl.setControlsEnabled(true);
      if (drag.moved && useStore.getState().houseScene) {
        const scene = useStore.getState().houseScene!;
        useStore.setState((state) => ({
          houseScene: { ...scene, meta: { ...scene.meta, revision: scene.meta.revision + 1, updatedAt: new Date().toISOString() } },
          archPast: [...state.archPast.slice(-39), drag.base],
          archFuture: [],
          dirty: true,
        }));
      }
      return;
    }
    const d = down.current; down.current = null;
    if (!d) return;
    const s = useStore.getState();
    if (d.boxSel) {
      ctl.setControlsEnabled(true);
      const host = hostRef.current!.getBoundingClientRect();
      const x1 = Math.min(d.x, e.clientX) - host.left, x2 = Math.max(d.x, e.clientX) - host.left, y1 = Math.min(d.y, e.clientY) - host.top, y2 = Math.max(d.y, e.clientY) - host.top;
      setBox(null);
      if (x2 - x1 > 4 && y2 - y1 > 4) {
        const ids = s.items.filter((i) => i.visible && !i.locked).filter((i) => { const r = ctl.itemScreenRect(i.id); return r && r.x1 >= x1 && r.x2 <= x2 && r.y1 >= y1 && r.y2 <= y2; }).map((i) => i.id);
        s.setSelection(ids);
        if (ids.length) toast(`${ids.length} objek dipilih`, 'info');
      }
      return;
    }
    const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4;
    if (moved || d.gizmo) return;
    if (s.designDomain === 'architecture' && s.houseScene) {
      const readOnlyArch = s.shareMode === 'view' || s.froyekSession.readOnly;
      const lv = s.houseScene.levels.find((l) => l.index === s.activeLevel) ?? s.houseScene.levels[0];
      const elevM = lv?.elevationM ?? 0;
      const hits = ctl.raycastArchHits(e.clientX, e.clientY);
      const cycling = samePickPoint(archCycle.current.point, { x: e.clientX, y: e.clientY }) && performance.now() - archCycle.current.t < 700;
      const hitArch = cyclePick(hits, cycling ? archCycle.current.id : null);
      archCycle.current = { point: { x: e.clientX, y: e.clientY }, id: hitArch?.id ?? null, t: performance.now() };
      if (s.archTool === 'select' || s.archTool === 'move' || s.archTool === 'rotate') {
        s.setArchSelection(hitArch ? [hitArch.id] : []);
        if (hitArch && s.archTool === 'rotate' && !readOnlyArch) {
          const furniture = s.houseScene.furniture.find((f) => f.id === hitArch.id);
          if (furniture) {
            s.updateHouseScene((scene) => ({ ...scene, meta: { ...scene.meta, revision: scene.meta.revision + 1 }, furniture: scene.furniture.map((f) => f.id === furniture.id ? { ...f, rotationDeg: (f.rotationDeg + 90) % 360 } : f) }));
            toast(`${furniture.label} diputar 90°`, 'success');
          } else toast('Jenis objek ini tidak mendukung putar.', 'warning');
        }
        if (readOnlyArch && hitArch) {
          const opening = s.houseScene.openings.find((entry) => entry.id === hitArch.id);
          if (opening?.kind.startsWith('pintu')) s.toggleArchDoor(opening.id);
          const cabinet = s.houseScene.furniture.find((entry) => entry.id === hitArch.id);
          if (cabinet && (cabinet.cabinetSpec || ['lemari_pakaian', 'kitchen_set_i', 'kitchen_set_l'].includes(cabinet.kind))) {
            s.ui({ openCabinetIds: s.openCabinetIds.includes(cabinet.id)
              ? s.openCabinetIds.filter((id) => id !== cabinet.id)
              : [...s.openCabinetIds, cabinet.id] });
          }
        }
        return;
      }
      if (s.archTool === 'tape') {
        const planePt = ctl.raycastArchPlaneM(e.clientX, e.clientY, elevM);
        const pt = hitArch ? { x: hitArch.point.x, y: hitArch.point.y, z: hitArch.point.z } : (planePt ? { x: planePt.x, y: elevM, z: planePt.z } : null);
        if (!pt) return;
        if (!tapeStartPt) {
          setTapeStartPt(pt);
          ctl.clearMeasures();
          toast('Titik awal ukur ditetapkan — klik titik kedua', 'info');
        } else {
          const distM = Math.hypot(pt.x - tapeStartPt.x, pt.y - tapeStartPt.y, pt.z - tapeStartPt.z);
          ctl.addMeasure(
            { x: tapeStartPt.x * 1000, y: tapeStartPt.y * 1000, z: tapeStartPt.z * 1000 },
            { x: pt.x * 1000, y: pt.y * 1000, z: pt.z * 1000 },
          );
          ctl.invalidate(4);
          setTapeStartPt(null);
          toast(`Jarak terukur: ${distM.toFixed(2)} m`, 'success');
        }
        return;
      }
      if (readOnlyArch) return;
      if (s.archTool === 'draw_wall' || s.archTool === 'draw_room') {
        const pt = ctl.raycastArchPlaneM(e.clientX, e.clientY, elevM);
        if (!pt) return;
        if (!drawStartPt) {
          setDrawStartPt(pt);
          toast(
            s.archTool === 'draw_wall'
              ? 'Klik titik akhir dinding (atau ketik panjang meter di kanan bawah)'
              : 'Klik sudut berlawanan ruang (atau ketik WxD di kanan bawah)',
            'info',
          );
        } else {
          if (s.archTool === 'draw_wall') {
            s.updateHouseScene((prev) => splitOrDrawWall(prev, s.activeLevel, drawStartPt, pt));
            toast('Dinding ditambahkan', 'success');
          } else {
            s.updateHouseScene((prev) => drawRoomRect(prev, s.activeLevel, drawStartPt, pt));
            toast('Ruangan baru dibuat', 'success');
          }
          setDrawStartPt(null);
        }
        return;
      }
      if (s.archTool === 'place_door' || s.archTool === 'place_window') {
        const pt = ctl.raycastArchPlaneM(e.clientX, e.clientY, elevM);
        if (!pt) return;
        const kind = s.archTool === 'place_door' ? 'pintu' : 'jendela';
        s.updateHouseScene((prev) => placeOpeningOnNearestWall(prev, s.activeLevel, pt, kind));
        toast(kind === 'pintu' ? 'Pintu dipasang ke dinding terdekat' : 'Jendela dipasang ke dinding terdekat', 'success');
        return;
      }
      if (s.archTool === 'paint') {
        if (hitArch && hitArch.kind === 'room') {
          const order = ['keramik', 'granit', 'parket_kayu', 'beton_ekspos', 'batu_alam'] as const;
          s.updateHouseScene((prev) => ({
            ...prev,
            meta: { ...prev.meta, updatedAt: new Date().toISOString(), revision: prev.meta.revision + 1 },
            rooms: prev.rooms.map((r) => {
              if (r.id !== hitArch.id) return r;
              const nextMat = order[(order.indexOf(r.floorMaterial) + 1) % order.length];
              return { ...r, floorMaterial: nextMat };
            }),
          }));
          toast('Material lantai ruang diganti', 'success');
        }
        return;
      }
      return;
    }
      const personHit = ctl.raycastPerson(e.clientX, e.clientY);
      if (personHit && s.shareMode !== 'view' && !s.froyekSession.readOnly && ['select', 'orbit', 'move'].includes(s.tool)) {
        s.selectPerson(personHit.id);
        return;
      }
      if (!personHit && s.selectedPersonId) s.selectPerson(null);
    const hit = ctl.raycastItem(e.clientX, e.clientY);
    const item = hit ? s.items.find((i) => i.id === hit.id) : undefined;
    if (s.shareMode === 'view' || s.froyekSession.readOnly) {
      if (s.tool === 'zoom') ctl.zoom(e.altKey ? 0.75 : 1.35, e.clientX, e.clientY);
      else if (s.tool === 'select' && item) {
        s.setSelection([item.id]);
        s.toggleItemDoor(item.id);
      }
      return;
    }
    if (s.pickingPin) {
      const pp = hit?.point ?? ctl.raycastPoint(e.clientX, e.clientY);
      if (pp) { s.ui({ arPins: { ...s.arPins, [s.pickingPin]: { x: pp.x, y: pp.y, z: pp.z } }, pickingPin: null, showAr: true }); toast(`Titik ${s.pickingPin.toUpperCase()} ditetapkan`, 'success'); }
      return;
    }
    if (isSimpleShellActive(s.uiMode)) {
      if (item && !item.locked) {
        if (e.shiftKey || e.ctrlKey || e.metaKey) s.toggleSelect(item.id);
        else s.setSelection([item.id]);
      } else if (!e.shiftKey) s.clearSelection();
      return;
    }
    switch (s.tool) {
      case 'select': case 'orbit': case 'move': case 'rotate': case 'scale': case 'hand': {
        if (s.tool === 'hand') return;
        if (isMobileUxV2Enabled() && item && lastTap.current?.id === item.id && performance.now() - lastTap.current.t < 320) {
          s.setSelection([item.id]);
          s.ui({ focusRequest: s.focusRequest + 1 });
          lastTap.current = null;
          return;
        }
        lastTap.current = item ? { id: item.id, t: performance.now() } : null;
        if (item && !item.locked) {
          if (e.shiftKey || e.ctrlKey || e.metaKey) s.toggleSelect(item.id);
          else s.setSelection([item.id]);
        } else if (!e.shiftKey) s.clearSelection();
        break;
      }
      case 'zoom': ctl.zoom(e.altKey ? 0.75 : 1.35, e.clientX, e.clientY); break;
      case 'paint': {
        if (ctl.hitsCountertop(e.clientX, e.clientY)) {
          s.setCountertop({ color: s.paintColor });
          toast(`Warna top table diubah ke ${s.paintColor}`, 'success');
          break;
        }
        if (ctl.hitsBacksplash(e.clientX, e.clientY)) {
          s.setCountertop({ backsplashColor: s.paintColor });
          toast(`Warna backsplash diubah ke ${s.paintColor}`, 'success');
          break;
        }
        if (!item) return;
        s.patchItem(item.id, { materials: { doorColor: s.paintColor, doorMaterial: s.paintMaterial } });
        toast(`Material ${s.paintMaterial} ${s.paintColor} diterapkan ke ${item.name}`, 'success');
        break;
      }
      case 'eyedropper': {
        if (ctl.hitsCountertop(e.clientX, e.clientY)) {
          const hex = countertopSwatch(s.settings.countertop.type, s.settings.countertop.color);
          s.ui({ paintColor: hex, tool: 'paint' });
          toast(`Warna top table ${hex} diambil — tool Paint aktif`, 'success');
          break;
        }
        if (ctl.hitsBacksplash(e.clientX, e.clientY)) {
          const hex = s.settings.countertop.backsplashColor;
          s.ui({ paintColor: hex, tool: 'paint' });
          toast(`Warna backsplash ${hex} diambil — tool Paint aktif`, 'success');
          break;
        }
        if (!item) return;
        s.ui({ paintColor: item.materials.doorColor, paintMaterial: item.materials.doorMaterial, tool: 'paint' });
        toast(`Warna ${item.materials.doorColor} (${item.materials.doorMaterial}) diambil — tool Paint aktif`, 'success');
        break;
      }
      case 'tape': case 'dimension': case 'protractor': {
        const p = hit?.point ?? ctl.raycastPoint(e.clientX, e.clientY);
        if (!p) return;
        measurePts.current.push(p);
        const need = s.tool === 'protractor' ? 3 : 2;
        if (measurePts.current.length >= need) {
          const [a, b, c] = measurePts.current;
          if (s.tool === 'tape') { ctl.addMeasure(a, b); toast(`Jarak: ${Math.round(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / 10)} cm`, 'info'); }
          else if (s.tool === 'dimension') { s.addDimension(a, b); toast('Dimension line ditambahkan (ikut tersimpan & export)', 'success'); }
          else ctl.addAngle(a, b, c);
          measurePts.current = []; ctl.clearPreview();
        } else ctl.setPreview(measurePts.current, null);
        break;
      }
    }
  };
  const onDoubleClick = (e: React.MouseEvent) => {
    const ctl = sceneRef.current; if (!ctl) return;
    const st = useStore.getState();
    if (st.shareMode === 'view' || st.froyekSession.readOnly) return;
    if (st.designDomain === 'architecture' && st.houseScene) {
      const hitArch = ctl.raycastArch(e.clientX, e.clientY);
      if (hitArch) {
        st.setArchSelection([hitArch.id]);
        if (hitArch.kind === 'opening') {
          st.toggleArchDoor(hitArch.id);
        } else if (hitArch.kind === 'furniture' || st.houseScene.furniture.some((f) => f.id === hitArch.id)) {
          // Klik ganda kabinet arsitektur: toggle daun pintunya (openCabinetIds)
          useStore.setState({
            openCabinetIds: st.openCabinetIds.includes(hitArch.id)
              ? st.openCabinetIds.filter((x) => x !== hitArch.id)
              : [...st.openCabinetIds, hitArch.id],
          });
        }
      }
      return;
    }
    const hit = ctl.raycastItem(e.clientX, e.clientY);
    if (hit) {
      useStore.getState().setSelection([hit.id]);
      ctl.focus([hit.id]);
      setCtxMenu({ x: e.clientX, y: e.clientY, id: hit.id });
    }
  };
  const onContextMenu = (e: React.MouseEvent) => {
    const ctl = sceneRef.current; if (!ctl) return;
    const state = useStore.getState();
    if (state.shareMode === 'view' || state.froyekSession.readOnly || isSimpleShellActive(state.uiMode)) return;
    const hit = ctl.raycastItem(e.clientX, e.clientY);
    if (hit) { e.preventDefault(); useStore.getState().setSelection([hit.id]); setCtxMenu({ x: e.clientX, y: e.clientY, id: hit.id }); }
  };

  const split = useStore((s) => s.viewMode === 'top' && s.topSubMode === 'split');
  const topSubMode = useStore((s) => s.topSubMode);
  useEffect(() => { sceneRef.current?.setSplitRatio(splitRatio); }, [splitRatio]);
  const tool = useStore((s) => s.tool);
  const froyekNotices = useStore((s) => s.froyekNotices);
  const [noticesDismissed, setNoticesDismissed] = useState(false);
  useEffect(() => { setNoticesDismissed(false); }, [froyekNotices]);
  const archActive = useStore((s) => s.designDomain === 'architecture' && Boolean(s.houseScene));
  const archTool = useStore((s) => s.archTool);
  const archScene = useStore((s) => s.houseScene);
  const activeLevel = useStore((s) => s.activeLevel);
  const walkthroughMode = useStore((s) => s.walkthroughMode);
  const selectedArchIds = useStore((s) => s.selectedArchIds);
  const selectedArchRoom = archActive && archScene
    ? archScene.rooms.find((r) => selectedArchIds.includes(r.id)) ?? null
    : null;
  const selectedArchFurniture = archActive && archScene
    ? archScene.furniture.find((f) => selectedArchIds.includes(f.id)) ?? null
    : null;
  const noticesVisible = froyekNotices.length > 0 && !noticesDismissed;
  const selectedIds = useStore((s) => s.selectedIds);
  const selectedPersonId = useStore((s) => s.selectedPersonId);
  const items = useStore((s) => s.items);
  const openCabinetIds = useStore((s) => s.openCabinetIds);
  const openItemIds = useStore((s) => s.openIds);
  const canEdit = useStore((s) => s.shareMode !== 'view' && !s.froyekSession.readOnly);
  // HUD pintu: id kabinet/furnitur arsitektur atau item interior yang sedang terpilih
  const hudDoorIds = archActive && archScene
    ? archScene.furniture.filter((f) => selectedArchIds.includes(f.id)).map((f) => f.id)
    : selectedIds.filter((id) => items.some((i) => i.id === id));
  const hudDoorsOpen = archActive
    ? hudDoorIds.length > 0 && hudDoorIds.every((id) => openCabinetIds.includes(id))
    : hudDoorIds.some((id) => openItemIds.includes(id));
  const toggleHudDoors = () => {
    useStore.getState().toggleOpenMode();
  };

  const dividerView = useStore((s) => s.viewMode);
  const dividerWalls = useStore((s) => s.walls);
  const dividerPairs = useMemo(() => {
    const isFrontElevation = dividerView === 'front' || dividerView === 'left' || dividerView === 'right' || dividerView === 'back';
    if (!canEdit || archActive || (dividerView !== 'top' && !isFrontElevation)) return [];
    const rows = dividerView === 'top' && (topSubMode === 'base' || topSubMode === 'wall') ? [topSubMode] : ['base', 'wall'] as const;
    return dividerWalls.filter((wall) => !isFrontElevation || wall.id === dividerView).flatMap((wall) => rows.flatMap((row) => {
      const { dir } = wallVec(wall);
      const entries = wallItemsSorted(items, wall.id).filter((item) => rowOf(item) === row && item.visible !== false);
      const ordered = [...entries].sort((a, b) => {
        const aOffset = (a.position.x - wall.start.x) * dir.x + (a.position.z - wall.start.z) * dir.z;
        const bOffset = (b.position.x - wall.start.x) * dir.x + (b.position.z - wall.start.z) * dir.z;
        return aOffset - bOffset || a.orderIndex - b.orderIndex;
      });
      return ordered.slice(0, -1).flatMap((left, index) => {
        const right = ordered[index + 1];
        const gap = (right.position.x - left.position.x) * dir.x + (right.position.z - left.position.z) * dir.z - (left.dims.w + right.dims.w) / 2;
        if (!left.visible || !right.visible || left.locked || right.locked || Math.abs(gap) > 2) return [];
        return [{ left, right, dir, row, id: left.id + ':' + right.id }];
      });
    }));
  }, [canEdit, archActive, dividerView, topSubMode, dividerWalls, items]);
  const dividerButtons = useRef(new Map<string, HTMLButtonElement>());
  const dividerAxes = useRef(new Map<string, { x: number; y: number }>());
  const dividerDrag = useRef<{ pointerId: number; x: number; y: number; axis: { x: number; y: number }; applied: number; changed?: boolean } | null>(null);
  const [activeDivider, setActiveDivider] = useState<string | null>(null);
  useEffect(() => {
    let raf = 0;
    const update = () => {
      const scene = sceneRef.current;
      for (const { left, right, dir, row, id } of dividerPairs) {
        const button = dividerButtons.current.get(id);
        if (!button || !scene) continue;
        const point = {
          x: (left.position.x + right.position.x) / 2 + dir.x * (left.dims.w - right.dims.w) / 4,
          y: left.position.y + left.dims.h / 2,
          z: (left.position.z + right.position.z) / 2 + dir.z * (left.dims.w - right.dims.w) / 4,
        };
        const start = scene.projectCabinetPoint(point, row);
        const end = scene.projectCabinetPoint({ ...point, x: point.x + 100 * dir.x, z: point.z + 100 * dir.z }, row);
        const axis = { x: (end.x - start.x) / 100, y: (end.y - start.y) / 100 };
        const angle = Math.atan2(axis.y, axis.x);
        dividerAxes.current.set(id, axis);
        button.style.visibility = Math.hypot(axis.x, axis.y) > 0.01 ? 'visible' : 'hidden';
        button.style.transform = `translate(${start.x}px, ${start.y}px) translate(-50%, -50%) rotate(${angle}rad)`;
        button.style.setProperty('--divider-badge-rotation', `${-angle}rad`);
      }
      raf = requestAnimationFrame(update);
    };
    if (dividerPairs.length && !walkthroughMode) update();
    return () => cancelAnimationFrame(raf);
  }, [dividerPairs, walkthroughMode]);
  const endDividerDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (dividerDrag.current?.pointerId !== event.pointerId) return;
    dividerDrag.current = null;
    setActiveDivider(null);
  };

  useEffect(() => {
    if (!archActive) return;
    const iv = setInterval(() => {
      const az = sceneRef.current?.getCameraAzimuthDeg();
      if (az !== undefined) setCompassDeg(az);
    }, 220);
    return () => clearInterval(iv);
  }, [archActive]);

  useEffect(() => {
    if (!drawStartPt) return;
    const onEsc = (ev: KeyboardEvent) => { if (ev.key === 'Escape') setDrawStartPt(null); };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [drawStartPt]);

  const applyPrecisionInput = (ev: React.FormEvent) => {
    ev.preventDefault();
    const raw = precInput.trim().replace(/,/g, '.');
    if (!raw || !archScene) return;
    const pair = raw.match(/^(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)$/i);
    if (pair) {
      const wM = Math.max(1, Math.min(20, parseFloat(pair[1])));
      const dM = Math.max(1, Math.min(20, parseFloat(pair[2])));
      if (drawStartPt && archTool === 'draw_room') {
        useStore.getState().updateHouseScene((prev) =>
          drawRoomRect(prev, activeLevel, drawStartPt, { x: drawStartPt.x + wM, z: drawStartPt.z + dM }),
        );
        setDrawStartPt(null);
        setPrecInput('');
        toast(`Ruang ${wM}×${dM} m dibuat`, 'success');
        return;
      }
      if (selectedArchRoom) {
        useStore.getState().updateHouseScene((prev) => resizeRoomRect(prev, selectedArchRoom.id, wM, dM));
        setPrecInput('');
        toast(`${selectedArchRoom.name} diubah menjadi ${wM}×${dM} m`, 'success');
        return;
      }
    }
    const single = parseFloat(raw);
    if (Number.isFinite(single) && single >= 0.4 && drawStartPt && archTool === 'draw_wall') {
      const len = Math.min(30, single);
      useStore.getState().updateHouseScene((prev) =>
        splitOrDrawWall(prev, activeLevel, drawStartPt, { x: drawStartPt.x + len, z: drawStartPt.z }),
      );
      setDrawStartPt(null);
      setPrecInput('');
      toast(`Dinding ${len} m ditambahkan`, 'success');
    }
  };

  return (
    <div ref={hostRef} data-selected-arch-ids={selectedArchIds.join(',')} className={`absolute inset-0 overflow-hidden tool-${tool}`} style={{ background: 'var(--bg-canvas)', touchAction: 'none' }}>
      <canvas ref={canvasRef} className="block w-full h-full outline-none" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={() => { down.current = null; setBox(null); }} onDoubleClick={onDoubleClick} onContextMenu={onContextMenu} />

      {!walkthroughMode && !archActive && (useStore.getState().viewMode === 'top' || useStore.getState().viewMode === 'front') && (
        <div className="absolute top-3 left-3 z-20 flex items-center gap-1 rounded-xl p-1 shadow-md" style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)' }} role="group" aria-label="Pilih baris kabinet">
          {useStore.getState().viewMode === 'top' && ([['base', 'Bawah'], ['wall', 'Atas'], ['all', 'Semua'], ['split', 'Split']] as const).map(([mode, label]) => (
            <button key={mode} type="button" data-testid={`row-selector-${mode}`} className={`btn btn-sm ${topSubMode === mode ? 'btn-primary' : 'btn-ghost'}`} onClick={() => useStore.getState().setTopSubMode(mode)}>{label}</button>
          ))}
          {useStore.getState().viewMode === 'front' && <span className="px-2 text-[11px] font-semibold">Tampak depan · bawah</span>}
        </div>
      )}

      {!walkthroughMode && dividerPairs.map(({ left, right, id }) => (
        <button key={id} type="button"
          ref={(node) => { if (node) dividerButtons.current.set(id, node); else dividerButtons.current.delete(id); }}
          aria-label={`Geser pembatas ${left.name} dan ${right.name}`} data-testid="shared-divider"
          className="absolute left-0 top-0 z-20 rounded-full shadow-sm"
          style={{ width: 10, height: 48, visibility: 'hidden', background: 'var(--brand-primary)', border: '2px solid var(--bg-panel)', cursor: 'move', touchAction: 'none' }}
          onPointerDown={(event) => {
            const axis = dividerAxes.current.get(id);
            if (!axis || dividerDrag.current || event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            dividerDrag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, axis, applied: 0 };
            setActiveDivider(id);
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const drag = dividerDrag.current;
            if (!drag || drag.pointerId !== event.pointerId) return;
            const { x, y } = drag.axis;
            const projected = ((event.clientX - drag.x) * x + (event.clientY - drag.y) * y) / (x * x + y * y);
            const applied = useStore.getState().resizeSharedDivider(left.id, right.id, Math.round(projected) - drag.applied, !drag.changed);
            drag.applied += applied;
            if (applied) drag.changed = true;
          }}
          onPointerUp={endDividerDrag} onPointerCancel={endDividerDrag} onLostPointerCapture={endDividerDrag}>
          {activeDivider === id && <span data-testid="shared-divider-size" className="pointer-events-none absolute bottom-full left-1/2 whitespace-nowrap rounded bg-black px-2 py-1 text-xs text-white" style={{ transform: 'translateX(-50%) rotate(var(--divider-badge-rotation))' }}>{left.dims.w} / {right.dims.w} mm</span>}
        </button>
      ))}

      {/* Banner transparansi batas JSON: alternatif geometris yang diterapkan mesin */}
      {froyekNotices.length > 0 && !noticesDismissed && (
        <div
          data-testid="froyek-notices-banner"
          className="absolute top-14 left-1/2 -translate-x-1/2 z-40 w-[min(92vw,560px)] rounded-2xl shadow-xl backdrop-blur-md px-3.5 py-2.5 text-[11px]"
          style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <div className="font-extrabold text-[11.5px] flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                Catatan Mesin 3D · {froyekNotices.length} penyesuaian
              </div>
              {froyekNotices.map((n, i) => (
                <div key={i} className="leading-snug" style={{ color: 'var(--text-secondary)' }}>
                  <span className="font-bold uppercase text-[11px] mr-1" style={{ color: n.severity === 'limitation' ? '#f59e0b' : n.severity === 'warning' ? '#ef4444' : '#10b981' }}>
                    {n.severity}
                  </span>
                  {n.element ? <span className="font-semibold">{n.element}: </span> : null}
                  {n.userMessage}
                  {n.appliedAlternative ? <span className="block text-[10px]" style={{ color: 'var(--text-tertiary)' }}>Alternatif: {n.appliedAlternative}</span> : null}
                </div>
              ))}
            </div>
            <button
              type="button"
              aria-label="Tutup catatan"
              onClick={() => setNoticesDismissed(true)}
              className="shrink-0 p-1 rounded-lg hover:bg-black/10"
            >
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      {/* Kompas Orientasi Mata Angin & Arah Jalan Depan (Fase 4) */}
      {archActive && !walkthroughMode && archScene && (
        <button
          type="button"
          title="Kompas & Arah Jalan Depan (Klik untuk reset kamera ke tampak depan)"
          aria-label="Kompas Orientasi 3D"
          data-testid="compass-btn"
          onClick={() => {
            useStore.getState().setViewMode('perspective');
            sceneRef.current?.fitArchitectureCamera(true);
          }}
          className="absolute top-3 right-3 z-20 flex items-center gap-2 px-2.5 py-1.5 rounded-2xl shadow-md text-[11px] font-bold backdrop-blur-md"
          style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
        >
          <span
            className="w-6 h-6 rounded-full flex items-center justify-center"
            style={{
              background: 'var(--bg-secondary)',
              transform: `rotate(${-compassDeg}deg)`,
              transition: 'transform 180ms ease-out',
            }}
          >
            <Compass size={15} className="text-emerald-500" />
          </span>
          <span className="leading-tight text-left hidden sm:inline">
            <span className="block text-[10px] text-emerald-500 font-extrabold">UTARA · JALAN</span>
            <span className="block text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
              Lahan {archScene.site.landWidthM}×{archScene.site.landDepthM}m
            </span>
          </span>
        </button>
      )}

      {/* Contextual Selection Pill — kabinet/furnitur terpilih (termasuk pintu) */}
      {!walkthroughMode && selectedArchFurniture && archScene && (
        <div
          data-testid="contextual-selection-pill"
          className="absolute left-1/2 -translate-x-1/2 z-30 max-w-[92vw] flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-2xl shadow-xl text-[11px] backdrop-blur-md"
          style={{ top: noticesVisible ? 172 : 12, background: 'var(--bg-panel)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
        >
          <div className="flex items-center gap-1.5 font-extrabold text-[12px]">
            <span className="w-2 h-2 rounded-full bg-amber-500" />
            <span>{selectedArchFurniture.label}</span>
            <span className="font-semibold text-[11px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
              · {selectedArchFurniture.wM.toFixed(2)} × {selectedArchFurniture.dM.toFixed(2)} × {selectedArchFurniture.hM.toFixed(2)} m
            </span>
          </div>
          {useStore.getState().shareMode !== 'view' && (
            <>
              <div className="divider-v" />
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                data-testid="hud-toggle-cabinet-door"
                onClick={toggleHudDoors}
                style={{ height: 28, padding: '0 8px', fontSize: 11 }}
              >
                <DoorOpen size={13} /> {hudDoorsOpen ? 'Tutup Pintu' : 'Buka Pintu'}
              </button>
              <button type="button" className="icon-btn" style={{ width: 26, height: 26 }} title="Duplikat kabinet" onClick={() => {
                const st = useStore.getState();
                const src = selectedArchFurniture;
                const copy = { ...src, id: `furn-${Date.now().toString(36)}`, xM: src.xM + 0.25, label: `${src.label} (salinan)` };
                st.updateHouseScene((prev) => ({ ...prev, meta: { ...prev.meta, revision: prev.meta.revision + 1 }, furniture: [...prev.furniture, copy] }));
                st.setArchSelection([copy.id]);
              }}><Copy size={13} /></button>
              <button type="button" className="icon-btn" style={{ width: 26, height: 26 }} title="Fokus kamera" onClick={() => sceneRef.current?.focus([selectedArchFurniture.id])}><Focus size={13} /></button>
              <button type="button" className="icon-btn" style={{ width: 26, height: 26 }} title="Hapus kabinet" onClick={() => {
                const st = useStore.getState();
                st.updateHouseScene((prev) => ({ ...prev, meta: { ...prev.meta, revision: prev.meta.revision + 1 }, furniture: prev.furniture.filter((f) => f.id !== selectedArchFurniture.id) }));
                st.setArchSelection([]);
              }}><Trash2 size={13} /></button>
            </>
          )}
          <button type="button" className="icon-btn" style={{ width: 24, height: 24 }} aria-label="Lepas pilihan kabinet" onClick={() => useStore.getState().setArchSelection([])}><X size={13} /></button>
        </div>
      )}
      {!walkthroughMode && archActive && hudDoorIds.length > 0 && !selectedArchFurniture && (
        <div
          data-testid="contextual-selection-pill"
          className="absolute left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3 py-1.5 rounded-2xl shadow-xl text-[11px] backdrop-blur-md"
          style={{ top: noticesVisible ? 172 : 12, background: 'var(--bg-panel)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
        >
          <div className="flex items-center gap-1.5 font-extrabold text-[12px]">
            <span className="w-2 h-2 rounded-full bg-amber-500" />
            {hudDoorIds.length} terpilih
          </div>
          <div className="divider-v" />
          <button type="button" className="btn btn-sm btn-secondary" data-testid="hud-toggle-cabinet-door" onClick={toggleHudDoors} style={{ height: 28, padding: '0 8px', fontSize: 11 }}>
            <DoorOpen size={13} /> {hudDoorsOpen ? 'Tutup Pintu' : 'Buka Pintu'}
          </button>
          <button type="button" className="icon-btn" style={{ width: 24, height: 24 }} aria-label="Lepas pilihan" onClick={() => useStore.getState().clearSelection()}><X size={13} /></button>
        </div>
      )}

      {!walkthroughMode && canEdit && selectedPersonId && (
        <div className="absolute left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3 py-1.5 rounded-2xl shadow-xl text-[11px] backdrop-blur-md" style={{ top: noticesVisible ? 172 : 12, background: 'var(--bg-panel)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} data-testid="person-selection-pill">
          <span className="font-bold">{selectedPersonId === 'person:walk' ? 'Orang berjalan' : selectedPersonId.startsWith('person:cook:') ? 'Orang memasak' : 'Orang mencuci'}</span>
          <button className="icon-btn" style={{ width: 26, height: 26 }} aria-label="Sembunyikan orang" title="Sembunyikan" onClick={() => useStore.getState().setPersonHidden(selectedPersonId, true)}><EyeOff size={13} /></button>
          <button className="icon-btn" style={{ width: 26, height: 26 }} aria-label="Hapus orang" title="Hapus (dapat dibatalkan dengan Undo)" onClick={() => useStore.getState().removePerson(selectedPersonId)}><Trash2 size={13} /></button>
          <button className="icon-btn" style={{ width: 24, height: 24 }} aria-label="Lepas pilihan orang" onClick={() => useStore.getState().selectPerson(null)}><X size={13} /></button>
        </div>
      )}


      {/* Contextual Selection Pill — ruang terpilih: Ukuran Nyata & Ganti Material 1-Klik */}
      {archActive && !walkthroughMode && selectedArchRoom && archScene && (
        <div
          data-testid="contextual-selection-pill"
          className="absolute left-1/2 -translate-x-1/2 z-30 max-w-[92vw] flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-2xl shadow-xl text-[11px] backdrop-blur-md"
          style={{ top: noticesVisible ? 172 : 12, background: 'var(--bg-panel)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
        >
          <div className="pr-1">
            <div className="font-extrabold text-[12px] flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span>{selectedArchRoom.name}</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 font-bold">
                Lt {selectedArchRoom.level + 1}
              </span>
            </div>
            <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              {polygonBBox2D(selectedArchRoom.polygon).w.toFixed(1)} × {polygonBBox2D(selectedArchRoom.polygon).d.toFixed(1)} m ·{' '}
              <b>{polygonArea2D(selectedArchRoom.polygon).toFixed(1)} m²</b> · Plafon{' '}
              {(archScene.levels.find((l) => l.index === selectedArchRoom.level)?.heightM ?? 3.2).toFixed(1)} m
            </div>
          </div>

          {useStore.getState().shareMode !== 'view' && (
            <>
              <div className="divider-v hidden sm:block" />
              <div className="flex items-center gap-1" role="group" aria-label="Ganti material lantai ruang">
                {FLOOR_MATERIALS.map((fm: ArchFloorMaterial) => {
                  const shortLbl: Record<ArchFloorMaterial, string> = {
                    keramik: 'Keramik',
                    granit: 'Granit',
                    parket_kayu: 'Parket',
                    beton_ekspos: 'Beton',
                    batu_alam: 'Batu',
                  };
                  const active = selectedArchRoom.floorMaterial === fm;
                  return (
                    <button
                      key={fm}
                      type="button"
                      onClick={() => {
                        useStore.getState().updateHouseScene((prev) => ({
                          ...prev,
                          meta: { ...prev.meta, revision: prev.meta.revision + 1 },
                          rooms: prev.rooms.map((r) => (r.id === selectedArchRoom.id ? { ...r, floorMaterial: fm } : r)),
                        }));
                        toast(`Lantai ${selectedArchRoom.name}: ${shortLbl[fm]}`, 'success');
                      }}
                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                        active ? 'bg-emerald-600 text-white' : ''
                      }`}
                      style={!active ? { background: 'var(--bg-secondary)' } : undefined}
                    >
                      {shortLbl[fm]}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1" role="group" aria-label="Warna dinding ruang">
                {[
                  { hex: '#F5F1E8', name: 'Putih Hangat' },
                  { hex: '#F1E4CE', name: 'Krem Tropis' },
                  { hex: '#E9EDE4', name: 'Hijau Sage' },
                  { hex: '#DDD9D2', name: 'Abu Muda' },
                  { hex: '#E8D5C4', name: 'Terakota Muda' },
                ].map((sw) => (
                  <button
                    key={sw.hex}
                    type="button"
                    title={`Cat Dinding: ${sw.name}`}
                    onClick={() => {
                      useStore.getState().updateHouseScene((prev) => ({
                        ...prev,
                        meta: { ...prev.meta, revision: prev.meta.revision + 1 },
                        rooms: prev.rooms.map((r) => (r.id === selectedArchRoom.id ? { ...r, wallColor: sw.hex } : r)),
                        archWalls: prev.archWalls.map((w) =>
                          w.level === selectedArchRoom.level && w.interior ? { ...w, color: sw.hex } : w,
                        ),
                      }));
                      toast(`Warna dinding ${selectedArchRoom.name}: ${sw.name}`, 'info');
                    }}
                    className="w-5 h-5 rounded-full border border-black/20"
                    style={{
                      background: sw.hex,
                      outline: selectedArchRoom.wallColor === sw.hex ? '2px solid #10b981' : 'none',
                      outlineOffset: 1,
                    }}
                  />
                ))}
              </div>
            </>
          )}

          <button
            type="button"
            className="icon-btn"
            style={{ width: 24, height: 24 }}
            aria-label="Lepas pilihan ruang"
            onClick={() => useStore.getState().setArchSelection([])}
          >
            <X size={13} />
          </button>
        </div>
      )}
      {archActive && walkthroughMode && archScene && (
        <div
          className="fixed bottom-16 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 px-3 py-2 rounded-2xl shadow-2xl text-[11.5px]"
          style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
        >
          <span className="font-bold text-emerald-500 hidden sm:inline">Mode Walkthrough (1,62m)</span>
          <div className="flex items-center gap-1">
            <button type="button" className="btn btn-sm btn-secondary" style={{ minHeight: 34 }} onClick={() => sceneRef.current?.moveWalkthrough(0.75, 0)}>↑ Maju</button>
            <button type="button" className="btn btn-sm btn-secondary" style={{ minHeight: 34 }} onClick={() => sceneRef.current?.moveWalkthrough(-0.75, 0)}>↓ Mundur</button>
            <button type="button" className="btn btn-sm btn-secondary" style={{ minHeight: 34 }} onClick={() => sceneRef.current?.moveWalkthrough(0, -0.65)}>← Kiri</button>
            <button type="button" className="btn btn-sm btn-secondary" style={{ minHeight: 34 }} onClick={() => sceneRef.current?.moveWalkthrough(0, 0.65)}>→ Kanan</button>
          </div>
          {archScene.levels.length > 1 && (
            <div className="flex items-center gap-1">
              {archScene.levels.map((lv) => (
                <button
                  key={`wk-lv-${lv.index}`}
                  type="button"
                  className={`btn btn-sm ${activeLevel === lv.index ? 'btn-primary' : 'btn-ghost'}`}
                  style={{ minHeight: 34 }}
                  onClick={() => useStore.getState().ui({ activeLevel: lv.index })}
                >
                  Lt {lv.index + 1}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            className="btn btn-sm btn-primary"
            style={{ minHeight: 34 }}
            onClick={() => useStore.getState().ui({ walkthroughMode: false })}
          >
            Keluar
          </button>
        </div>
      )}
      {archActive && !walkthroughMode && (drawStartPt || archTool === 'draw_wall' || archTool === 'draw_room' || selectedArchRoom) && (
        <form
          onSubmit={applyPrecisionInput}
          className="fixed bottom-12 right-4 z-30 flex items-center gap-2 px-3 py-1.5 rounded-xl shadow-lg text-[11.5px]"
          style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
        >
          <span className="font-semibold" style={{ color: 'var(--text-secondary)' }}>
            {selectedArchRoom
              ? `${selectedArchRoom.name} (${polygonBBox2D(selectedArchRoom.polygon).w.toFixed(1)}×${polygonBBox2D(selectedArchRoom.polygon).d.toFixed(1)}m)`
              : drawStartPt
                ? 'Titik 1 terkunci'
                : archTool === 'draw_wall'
                  ? 'Mode Dinding'
                  : 'Mode Ruang'}
          </span>
          <input
            id="arch-precision-input"
            aria-label="Input dimensi presisi"
            className="input"
            style={{ width: 96, height: 26, fontSize: 11.5 }}
            placeholder={archTool === 'draw_wall' ? 'mis: 4.2' : 'mis: 3.5x4'}
            value={precInput}
            onChange={(e) => setPrecInput(e.target.value)}
          />
          <button type="submit" className="btn btn-sm btn-primary" style={{ height: 26 }}>Enter</button>
          {drawStartPt && (
            <button type="button" className="btn btn-sm btn-ghost" style={{ height: 26 }} onClick={() => setDrawStartPt(null)}>
              Batal
            </button>
          )}
        </form>
      )}
      {webglError && <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-[14px]" style={{ background: 'var(--bg-main)', color: 'var(--text-secondary)' }}>Tampilan 3D tidak dapat dimulai di browser ini. Muat ulang halaman, atau buka di Chrome / Safari versi baru.</div>}
       {split && (<>
         <span className="view-split-label" style={{ top: 12 }}>Wall Plan (kabinet atas)</span>
         <span className="view-split-label" style={{ top: `calc(${(1 - splitRatio) * 100}% + 8px)` }}>Base Plan (kabinet bawah)</span>
         <div
           role="separator"
           aria-label="Geser pembatas Wall Plan dan Base Plan"
           data-testid="coupled-divider"
           className="absolute left-0 right-0 z-30 cursor-row-resize"
           style={{ top: `${(1 - splitRatio) * 100}%`, height: 12, transform: 'translateY(-50%)', background: 'transparent' }}
           onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); splitDrag.current = { startY: event.clientY, startRatio: splitRatio }; }}
           onPointerMove={(event) => { const drag = splitDrag.current; const host = hostRef.current; if (!drag || !host) return; const dy = event.clientY - drag.startY; const next = Math.max(0.25, Math.min(0.75, drag.startRatio - dy / host.clientHeight)); setSplitRatio(next); }}
           onPointerUp={(event) => { splitDrag.current = null; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }}
           onPointerCancel={() => { splitDrag.current = null; }}
         ><div className="absolute inset-x-0 top-1/2 h-0.5" style={{ background: 'var(--brand-primary)', opacity: 0.75 }} /></div>
       </>)}
      {box && <div className="fixed pointer-events-none border-2 rounded" style={{ left: Math.min(box.x1, box.x2), top: Math.min(box.y1, box.y2), width: Math.abs(box.x2 - box.x1), height: Math.abs(box.y2 - box.y1), borderColor: 'var(--brand-primary)', background: 'rgba(27,157,107,0.12)', zIndex: 50 }} />}
      {dimLines.map((line) => {
        const selected = Boolean(line.itemId && selectedIdsForDims.includes(line.itemId));
        return <div key={line.id} ref={(element) => { if (element) dimBadgeRefs.current.set(line.id, element); else dimBadgeRefs.current.delete(line.id); }} className="pointer-events-none absolute left-0 top-0 z-20 rounded border px-1.5 py-0.5 text-[13px] font-bold tabular-nums" style={{ display: 'none', color: selected ? '#fff' : '#111', background: selected ? '#0F6B46' : '#fff', borderColor: selected ? '#0F6B46' : line.warn ? '#ef4444' : '#111', whiteSpace: 'nowrap' }}>{line.label}</div>;
      })}
      {!walkthroughMode && !archActive && selectedIds.length > 0 && (
        <CabinetQuickMenu id={selectedIds[0]} selectedIds={selectedIds} point={ctxMenu?.id === selectedIds[0] ? ctxMenu : undefined}
          onClose={() => { setCtxMenu(null); useStore.getState().clearSelection(); }} toolbarRef={toolbarDockRef} />
      )}
    </div>
  );
}
