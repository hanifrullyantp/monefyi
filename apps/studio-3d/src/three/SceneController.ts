// 3D Intero — SceneController: renderer, kamera, kontrol, sinkronisasi item ↔ Object3D, pengukuran, export
import * as THREE from 'three';
import gsap from 'gsap';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { DimensionLine, Item, ProjectSettings, RowKind, ToolId, TopSubMode, V3, ViewMode, Wall } from '../types';
import type { HouseSceneV1 } from '../architecture/contract';
import { buildHouseArchitectureGroup, type BuiltArchScene } from '../architecture/meshes';
import { buildStructuralGroup, setEngineeringLayers, type StructuralGroupBuild } from '../architecture/structuralMeshes3d';
import { buildMepGroup, type MepBuild } from '../architecture/mepMeshes3d';
import { computeSectionPlane, exportSceneGlb, prepareSceneForGlbExport } from '../architecture/sectionAndExport';
import { applyPresetLights, getLightingPreset, type LightingPresetId } from './lightingPresets';
import { MatCache, makeLabel, setGroupOpacity } from '../generators/common';
import { buildItem, buildRoom, type GenCtx } from '../generators';
import { computeCountertopRuns, genCountertopRun } from '../generators/countertop';
import { AnimationController, setExplode, explodeHouseOffset, withTemporaryVisibility } from '../engine/animation';
import { animateStir, animateWash, animateWalk, buildPerson, type PersonStyle } from '../generators/people';
import { roomBounds, roomCenter, rowOf, wallVec } from '../engine/walls';
import { cabinetSig } from '../projectdoc/reconcile';
import { degToRad, radToDeg } from '../lib/utils';
import { ArchHighlightLayer } from './archHighlight';
import { clippingPlanesInWorld, filterArchHits, type ArchPickHit } from './archPicking';
import { frontWallIdsForCamera, hideAndRemember, restoreVisibility } from '../architecture/frontWallVisibility';
import { restoreProductionView } from '../production/cabinetFrameLocal';

export interface SceneCallbacks {
  onTransformLive?: (id: string, pos: V3, rotY: number) => void;
  onTransformEnd?: (id: string, pos: V3, rotY: number, scale?: V3) => void;
  onDragging?: (dragging: boolean) => void;
  onFps?: (fps: number) => void;
}

interface BuiltEntry { item: Item; group: THREE.Group; sig: string; cache: MatCache }
const S = 0.001; // mm → m

/** Konteks WebGL di ponsel sering menolak opsi "high-performance". Coba ulang dengan opsi yang lebih ringan. */
function createRenderer(canvas: HTMLCanvasElement, antialias: boolean): THREE.WebGLRenderer {
  const attempts: THREE.WebGLRendererParameters[] = [
    { canvas, antialias, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: false },
    { canvas, antialias: false, alpha: true, powerPreference: 'default', failIfMajorPerformanceCaveat: false, preserveDrawingBuffer: false },
  ];
  let last: unknown = new Error('WebGL tidak tersedia');
  for (const attrs of attempts) {
    try {
      const renderer = new THREE.WebGLRenderer(attrs);
      if (renderer.getContext()) return renderer;
      renderer.dispose();
    } catch (e) { last = e; }
  }
  throw last;
}

export function buildArchitectureSyncKey(
  sceneData: HouseSceneV1,
  opts: {
    activeLevel?: number;
    roofMode?: string;
    openIds?: string[];
    openFurnitureIds?: string[];
    soloActiveLevel?: boolean;
  },
  hideCeilings: boolean,
  lightingPreset: LightingPresetId,
): string {
  return JSON.stringify([
    sceneData.meta.projectId,
    sceneData.meta.geometryHash,
    sceneData.meta.revision,
    sceneData.rooms,
    sceneData.archWalls,
    sceneData.openings,
    sceneData.stairs,
    sceneData.roof,
    sceneData.facade,
    sceneData.materials,
    sceneData.site,
    sceneData.furniture,
    opts.activeLevel,
    opts.roofMode,
    opts.openIds,
    opts.openFurnitureIds,
    opts.soloActiveLevel,
    hideCeilings,
    lightingPreset,
  ]);
}

export class SceneController {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly root = new THREE.Group();
  readonly camP: THREE.PerspectiveCamera;
  readonly camO: THREE.OrthographicCamera;
  camera: THREE.Camera;
  controls: OrbitControls;
  transform: TransformControls;
  readonly anim = new AnimationController(() => this.invalidate(3));
  readonly isMobile: boolean;

  private built = new Map<string, BuiltEntry>();
  private archGroup = new THREE.Group();
  private kernelGroup: THREE.Group | null = null;
  private builtArch: BuiltArchScene | null = null;
  private builtStructural: StructuralGroupBuild | null = null;
  private structuralGroup: THREE.Group | null = null;
  private productionLayers = { foundation: false, concrete: false, rebar: false, trusses: false, xray: false, mep: false };
  private splitRatio = 0.5;
  private builtMep: MepBuild | null = null;
  private mepGroup: THREE.Group | null = null;
  private mepScene: HouseSceneV1 | null = null;
  private wallOriginalMaterials = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  private structuralScene: HouseSceneV1 | null = null;
  private archKey = '';
  private archCenterM = { x: 0, z: 0 };
  private archRadiusM = 6;
  private frontWallsHidden = false;
  private frontWallVisibilityBackup = new Map<THREE.Object3D, boolean>();
  private frontWallScene: HouseSceneV1 | null = null;
  private sharedCache = new MatCache();
  private roomGroup: THREE.Group | null = null;
  private ctGroup = new THREE.Group();
  private measureGroup = new THREE.Group();
  private dimGroup = new THREE.Group();
  private previewGroup = new THREE.Group();
  private selHelpers = new Map<string, THREE.BoxHelper>();
  private grid: THREE.Group;
  private gridMajorMat!: THREE.ShaderMaterial;
  private gridMinorMat!: THREE.ShaderMaterial;
  private dirLight: THREE.DirectionalLight;
  private ambient: THREE.AmbientLight; private hemi: THREE.HemisphereLight; private fill: THREE.DirectionalLight;
  private peopleGroup = new THREE.Group();
  private personUpdates: ((t: number) => void)[] = [];
  private peopleKey = '';
  private showPeople = true;
  private selectedPersonId: string | null = null;
  private personObjects = new Map<string, THREE.Group>();
  private readonly isLanding: boolean;
  private clock = new THREE.Clock();
  private raycaster = new THREE.Raycaster();
  private floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private rafId = 0;
  private disposed = false;
  private frames = 0; private fpsT = performance.now();
  private lastRenderTick = 0;
  private smoothedFps = 60;
  private dirtyFrames = 8;
  private archShadowPending = true;
  private prevCamPos = new THREE.Vector3();
  private prevCamQuat = new THREE.Quaternion();
  private fpsReportedIdle = false;
  private lightingPreset: LightingPresetId = 'siang';
  private exposureVal = 0.92;
  private hiddenPersonIds: string[] = [];
  private cabinetsHidden = false;
  private keepFixturesInProduction = false;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private archBaseKey = '';
  environmentReady = false;
  private archActive = false;
  private archRoadDir: 0 | 90 | 180 | 270 = 0;
  private walkthroughActive = false;
  private walkYaw = 0;
  private walkPitch = -0.04;
  private walkKeys = new Set<string>();
  private maxDpr = 2;
  private currentDpr = 1.5;
  private slowFrameStreak = 0;
  private fastFrameStreak = 0;
  private archLastSectionCut?: { enabled: boolean; axis: 'y' | 'x' | 'z'; offsetM: number };
  private archClipPlanes: THREE.Plane[] = [];
  private archHighlights = new ArchHighlightLayer();
  private archSelectedIds: string[] = [];
  private archHoverId: string | null = null;
  private items: Item[] = []; private walls: Wall[] = []; private settings: ProjectSettings | null = null;
  private roomKey = '';
  private uiTheme: 'light' | 'dark' = 'dark';
  private viewMode: ViewMode = 'perspective'; private topSub: TopSubMode = 'all';
  private tool: ToolId = 'select';
  private xray = false; private exploded = false;
  private productionExplode = 0;
  private productionExplodeBases = new Map<THREE.Object3D, THREE.Vector3>();
  private productionExplodeMaterials = new Map<THREE.Material, { opacity: number; transparent: boolean }>();
  private houseExplode = 0;
  private explodeSelectedOnly = true;
  private houseExplodeBases = new Map<THREE.Object3D, THREE.Vector3>();
  private explodeGuides = new THREE.Group();
  private dimOverlay = new THREE.Group();
  private frameGroup: THREE.Group | null = null;
  private pinGroup = new THREE.Group();
  paused = false; private manualCamera = false; private brightnessVal = 1; private transparentBg = false;
  readonly xrRig = new THREE.Group();
  xrSession: any = null;
  private xrHooks = new Set<(t: number, frame: any) => void>();
  private xrAfter = new Set<() => void>();
  private xrEnd = new Set<() => void>();
  private xrPrev: { bg: THREE.Color | THREE.Texture | null; grid: boolean; room: boolean; people: boolean } | null = null;
  private spaceDown = false; private shiftDown = false;
  private liveThrottle = 0;
  private dragLabel: THREE.Sprite | null = null;
  private cb: SceneCallbacks;
  private aspect = 1;
  private savedPerspectivePose: { position: THREE.Vector3; target: THREE.Vector3 } | null = null;
  private frontWallId: 'left' | 'front' | 'back' | 'right' = 'left';
  autoRotatePaused = 0;
  private lastInteract = performance.now();
  private idleRotating = false;
  private idlePhase = 0;
  private idleBase = new THREE.Vector3();


  constructor(canvas: HTMLCanvasElement, cb: SceneCallbacks = {}, opts: { landing?: boolean; antialias?: boolean } = {}) {
    this.cb = cb;
    this.isLanding = !!opts.landing;
    this.isMobile = window.innerWidth < 768;
    this.renderer = createRenderer(canvas, opts.antialias ?? true);
    this.maxDpr = Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2);
    this.currentDpr = this.maxDpr;
    this.renderer.setPixelRatio(this.currentDpr);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.localClippingEnabled = true;
    this.renderer.toneMapping =
      (THREE as unknown as { AgXToneMapping?: THREE.ToneMapping }).AgXToneMapping ??
      THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.exposureVal;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.initEnvironment();
    this.scene.background = new THREE.Color('#DCE5F0');
    this.root.scale.setScalar(S);
    this.scene.add(this.root);
    this.root.add(this.ctGroup, this.measureGroup, this.dimGroup, this.previewGroup, this.peopleGroup, this.dimOverlay, this.pinGroup, this.archGroup, this.explodeGuides);
    this.scene.add(this.archHighlights.group);

    this.camP = new THREE.PerspectiveCamera(45, 1, 0.05, 220);
    this.camP.position.set(3, 2.5, 4);
    this.camO = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.01, 220);
    this.camera = this.camP;

    // Pencahayaan PBR terkalibrasi (1 matahari utama + fill lembut ~4:1)
    this.ambient = new THREE.AmbientLight(0xf5efe6, 0.14); this.scene.add(this.ambient);
    this.hemi = new THREE.HemisphereLight(0xdfeeff, 0x7b7468, 0.42); this.scene.add(this.hemi);
    this.dirLight = new THREE.DirectionalLight(0xfff5e4, 2.65);
    this.dirLight.position.set(14, 19, -15); this.dirLight.castShadow = true;
    const sm = this.isMobile ? 1024 : 1536;
    this.dirLight.shadow.mapSize.set(sm, sm);
    this.dirLight.shadow.radius = 2.5;
    this.dirLight.shadow.camera.left = -14; this.dirLight.shadow.camera.right = 14;
    this.dirLight.shadow.camera.top = 14; this.dirLight.shadow.camera.bottom = -14;
    this.dirLight.shadow.camera.near = 0.5; this.dirLight.shadow.camera.far = 70;
    this.dirLight.shadow.bias = -0.0004; this.dirLight.shadow.normalBias = 0.02;
    this.scene.add(this.dirLight, this.dirLight.target);
    this.fill = new THREE.DirectionalLight(0xc9dbf2, 0.48); this.fill.position.set(-12, 7, 13); this.scene.add(this.fill);

    this.grid = this.buildArchitecturalGrid(40);
    this.grid.position.y = 0.002;
    this.scene.add(this.grid);

    this.controls = new OrbitControls(this.camP, canvas);
    this.controls.enableDamping = true; this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02; this.controls.minDistance = 0.4; this.controls.maxDistance = 65;
    this.controls.target.set(0, 0.9, 0);
    this.controls.addEventListener('change', () => {
      if (this.frontWallsHidden && this.frontWallScene) this.applyFrontWallVisibility(this.frontWallScene, true);
      this.invalidate(4);
    });
    if (opts.landing) {
      this.controls.autoRotate = true; this.controls.autoRotateSpeed = 0.35; this.controls.enablePan = false; this.controls.enableZoom = false;
      this.controls.addEventListener('start', () => { this.controls.autoRotate = false; this.autoRotatePaused = performance.now(); this.invalidate(6); });
    } else {
      this.controls.dampingFactor = 0.13;
      this.controls.rotateSpeed = 1.25;
      this.controls.zoomSpeed = 1.35;
      this.controls.addEventListener('start', () => {
        gsap.killTweensOf(this.camP.position);
        gsap.killTweensOf(this.camO, 'zoom');
        this.markInteract();
      });
      this.controls.addEventListener('end', () => this.markInteract());
    }

    this.transform = new TransformControls(this.camP, canvas);
    this.transform.setTranslationSnap(10); this.transform.setRotationSnap(degToRad(15)); this.transform.setScaleSnap(0.05);
    this.transform.setSize(this.isMobile ? 0.8 : 1);
    this.transform.addEventListener('dragging-changed', (e) => {
      const dragging = e.value as boolean;
      this.controls.enabled = !dragging;
      this.cb.onDragging?.(dragging);
      const obj = this.transform.object as THREE.Group | undefined;
      if (!dragging && obj) {
        const id = obj.userData.itemId as string;
        const pos = { x: obj.position.x, y: Math.max(0, obj.position.y), z: obj.position.z };
        const scale = this.transform.getMode() === 'scale' ? { x: obj.scale.x, y: obj.scale.y, z: obj.scale.z } : undefined;
        obj.scale.set(1, 1, 1);
        this.cb.onTransformEnd?.(id, pos, Math.round(radToDeg(obj.rotation.y) * 100) / 100, scale);
        if (this.dragLabel) { this.root.remove(this.dragLabel); this.dragLabel = null; }
      }
    });
    this.transform.addEventListener('objectChange', () => {
      const obj = this.transform.object as THREE.Group | undefined;
      if (!obj) return;
      if (this.transform.getMode() === 'translate') { if (obj.position.y < 0) obj.position.y = 0; this.snapToNeighbors(obj); }
      const now = performance.now();
      if (now - this.liveThrottle > 100) {
        this.liveThrottle = now;
        this.cb.onTransformLive?.(obj.userData.itemId as string, { x: obj.position.x, y: obj.position.y, z: obj.position.z }, radToDeg(obj.rotation.y));
        this.updateDragLabel(obj);
      }
      this.invalidate(4);
    });
    this.scene.add(this.transform);

    window.addEventListener('keydown', this.onKey); window.addEventListener('keyup', this.onKey);
    this.resize();
    this.cb.onFps?.(60);
    this.loop();
  }

  private onKey = (e: KeyboardEvent) => {
    const down = e.type === 'keydown';
    if (this.walkthroughActive && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement) && !(e.target instanceof HTMLSelectElement)) {
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        if (down) this.walkKeys.add(k);
        else this.walkKeys.delete(k);
        this.invalidate(4);
        e.preventDefault();
        return;
      }
    }
    if (e.key === 'Shift') { this.shiftDown = down; this.transform.setTranslationSnap(down ? 1 : 10); this.transform.setRotationSnap(degToRad(down ? 5 : 15)); }
    if (e.code === 'Space' && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
      if (this.spaceDown !== down) { this.spaceDown = down; this.applyMouseButtons(); }
      if (down) e.preventDefault();
    }
  };

  private buildArchitecturalGrid(spanM: number): THREE.Group {
    const grp = new THREE.Group();
    const half = spanM / 2;
    const minorPos: number[] = [];
    const majorPos: number[] = [];
    for (let v = -half; v <= half; v += 1) {
      const target = Math.abs(v % 5) < 0.01 ? majorPos : minorPos;
      target.push(-half, 0, v, half, 0, v);
      target.push(v, 0, -half, v, 0, half);
    }
    const fadeMat = (hex: number, opacity: number) => new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uColor: { value: new THREE.Color(hex) },
        uOpacity: { value: opacity },
        uInner: { value: spanM * 0.22 },
        uOuter: { value: spanM * 0.5 },
      },
      vertexShader: `varying vec3 vWorld; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: `uniform vec3 uColor; uniform float uOpacity; uniform float uInner; uniform float uOuter; varying vec3 vWorld; void main(){ float d = length(vWorld.xz); float a = uOpacity * (1.0 - smoothstep(uInner, uOuter, d)); if (a < 0.004) discard; gl_FragColor = vec4(uColor, a); }`,
    });
    this.gridMinorMat = fadeMat(0xc2cbd6, 0.2);
    this.gridMajorMat = fadeMat(0x8d99a8, 0.36);
    const minorGeo = new THREE.BufferGeometry();
    minorGeo.setAttribute('position', new THREE.Float32BufferAttribute(minorPos, 3));
    const majorGeo = new THREE.BufferGeometry();
    majorGeo.setAttribute('position', new THREE.Float32BufferAttribute(majorPos, 3));
    const minorLines = new THREE.LineSegments(minorGeo, this.gridMinorMat);
    const majorLines = new THREE.LineSegments(majorGeo, this.gridMajorMat);
    minorLines.raycast = () => {};
    majorLines.raycast = () => {};
    grp.add(minorLines, majorLines);
    return grp;
  }

  invalidate(frames = 6) {
    this.dirtyFrames = Math.max(this.dirtyFrames, frames);
  }

  requestShadowUpdate() {
    this.archShadowPending = true;
    this.invalidate(6);
  }

  // ─── Demand-driven Loop (60 FPS responsif, 0% GPU saat idle) ───
  private loop = () => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);
    if (this.paused) return;

    if (this.controls.autoRotate === false && this.autoRotatePaused && performance.now() - this.autoRotatePaused > 3000 && this.controls.enablePan === false) {
      this.controls.autoRotate = true; this.autoRotatePaused = 0;
    }

    if (!this.isLanding && !this.archActive && this.viewMode === 'perspective' && !this.transform.dragging) {
      const nowI = performance.now();
      if (!this.idleRotating && nowI - this.lastInteract > 300000) {
        this.idleRotating = true; this.idlePhase = 0;
        this.idleBase.copy(this.camP.position).sub(this.controls.target);
      }
      if (this.idleRotating) {
        this.idlePhase += 0.004;
        const swing = Math.sin(this.idlePhase) * 0.52;
        const ox = this.idleBase.x, oz = this.idleBase.z;
        const c = Math.cos(swing), s = Math.sin(swing);
        this.camP.position.x = this.controls.target.x + ox * c - oz * s;
        this.camP.position.z = this.controls.target.z + ox * s + oz * c;
      }
    }

    if (this.walkthroughActive && this.walkKeys.size > 0) {
      let fwd = 0;
      let str = 0;
      if (this.walkKeys.has('w') || this.walkKeys.has('arrowup')) fwd += 0.065;
      if (this.walkKeys.has('s') || this.walkKeys.has('arrowdown')) fwd -= 0.065;
      if (this.walkKeys.has('d') || this.walkKeys.has('arrowright')) str += 0.055;
      if (this.walkKeys.has('a') || this.walkKeys.has('arrowleft')) str -= 0.055;
      if (fwd !== 0 || str !== 0) this.moveWalkthrough(fwd, str);
    }

    const animatePeople = this.peopleGroup.visible && !this.archActive && this.personUpdates.length > 0;
    const alwaysActive = this.controls.autoRotate || this.idleRotating || this.transform.dragging || animatePeople || (this.walkthroughActive && this.walkKeys.size > 0);
    if (!this.manualCamera && !this.walkthroughActive && (this.dirtyFrames > 0 || alwaysActive)) {
      this.controls.update();
      const posMoved = this.camera.position.distanceToSquared(this.prevCamPos) > 1e-10;
      const rotMoved = 1 - Math.abs(this.camera.quaternion.dot(this.prevCamQuat)) > 1e-8;
      if (posMoved || rotMoved) {
        this.dirtyFrames = Math.max(this.dirtyFrames, 3);
        this.prevCamPos.copy(this.camera.position);
        this.prevCamQuat.copy(this.camera.quaternion);
      }
    }

    const shouldRender = this.dirtyFrames > 0 || alwaysActive;
    if (shouldRender) {
      for (const h of this.selHelpers.values()) h.update();
      if (animatePeople) {
        const t = this.clock.getElapsedTime();
        for (const u of this.personUpdates) u(t);
      }
      if (this.archShadowPending) {
        this.renderer.shadowMap.needsUpdate = true;
        this.archShadowPending = false;
      }
      const size = this.renderer.getSize(new THREE.Vector2());
      if (this.viewMode === 'top' && this.topSub === 'split' && !this.archActive) {
         const w = size.x, h = size.y;
         const upperH = Math.round(h * (1 - this.splitRatio));
         const lowerH = h - upperH;
         this.renderer.setScissorTest(true);
         this.setOrthoAspect(w / Math.max(1, upperH));
         this.applyRowVisibility('wall');
         this.renderer.setViewport(0, lowerH, w, upperH); this.renderer.setScissor(0, lowerH, w, upperH); this.renderer.render(this.scene, this.camO);
         this.setOrthoAspect(w / Math.max(1, lowerH));
         this.applyRowVisibility('base');
         this.renderer.setViewport(0, 0, w, lowerH); this.renderer.setScissor(0, 0, w, lowerH); this.renderer.render(this.scene, this.camO);
        this.renderer.setScissorTest(false); this.renderer.setViewport(0, 0, w, h);
        this.setOrthoAspect(w / h);
      } else {
        this.renderer.render(this.scene, this.camera);
      }
      this.dirtyFrames = Math.max(0, this.dirtyFrames - 1);
      const nowFrame = performance.now();
      if (this.lastRenderTick > 0) {
        const dt = nowFrame - this.lastRenderTick;
        if (dt > 4 && dt < 120) {
          const instFps = Math.min(60, 1000 / Math.max(16, dt));
          this.smoothedFps = this.smoothedFps * 0.72 + instFps * 0.28;
          // Adaptive Quality Governor (menjaga >=30 FPS di HP menengah & 60 FPS di desktop)
          if (dt > 32) {
            this.slowFrameStreak++;
            this.fastFrameStreak = 0;
            if (this.slowFrameStreak >= 10 && this.currentDpr > 1.0) {
              this.currentDpr = Math.max(1.0, Number((this.currentDpr - 0.25).toFixed(2)));
              this.renderer.setPixelRatio(this.currentDpr);
              this.slowFrameStreak = 0;
            }
          } else if (dt < 17.5) {
            this.fastFrameStreak++;
            this.slowFrameStreak = 0;
            if (this.fastFrameStreak >= 45 && this.currentDpr < this.maxDpr) {
              this.currentDpr = Math.min(this.maxDpr, Number((this.currentDpr + 0.25).toFixed(2)));
              this.renderer.setPixelRatio(this.currentDpr);
              this.fastFrameStreak = 0;
            }
          }
        }
      }
      this.lastRenderTick = nowFrame;
      this.frames++;
      this.fpsReportedIdle = false;
    } else {
      this.lastRenderTick = 0;
    }

    const now = performance.now();
    if (now - this.fpsT >= 800) {
      if (this.frames > 0) {
        this.cb.onFps?.(Math.min(60, Math.max(15, Math.round(this.smoothedFps))));
      } else if (!this.fpsReportedIdle) {
        this.cb.onFps?.(60);
        this.fpsReportedIdle = true;
      }
      this.frames = 0;
      this.fpsT = now;
    }
  };

  resize() {
    const el = this.renderer.domElement.parentElement ?? this.renderer.domElement;
    const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight);
    this.renderer.setSize(w, h, false);
    this.aspect = w / h;
    this.camP.aspect = this.aspect; this.camP.updateProjectionMatrix();
    this.setOrthoAspect(this.aspect);
    if (this.viewMode !== 'perspective') this.fitOrthographicView();
    this.invalidate(4);
  }
  private orthoHalf = 4;
  private fitOrthographicView() {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    const bounds = roomBounds(this.walls);
    const roomHeight = Math.max(2400, this.settings?.baseHeight ?? 2400);
    let spanX = Math.max(1200, bounds.maxX - bounds.minX);
    let spanY = roomHeight;
    if (this.viewMode === 'top') spanY = Math.max(1200, bounds.maxZ - bounds.minZ);
    else if (this.viewMode === 'left' || this.viewMode === 'right') spanX = Math.max(1200, bounds.maxZ - bounds.minZ);
    const scale = Math.min(width / (spanX * 1.15), height / (spanY * 1.15));
    this.orthoHalf = Math.max(0.01, height / (2 * scale) * S);
    this.camO.zoom = 1;
    this.setOrthoAspect(width / height);
  }

  setViewDimension(mode: '3d' | '2d', sub: 'top' | 'frontLeft' | 'frontRight') {
    if (mode === '3d') {
      this.camO.near = 0.01;
      this.camO.far = 500;
      this.camO.updateProjectionMatrix();
      this.setViewMode('perspective', this.topSub);
      if (this.savedPerspectivePose) {
        this.camP.position.copy(this.savedPerspectivePose.position);
        this.controls.target.copy(this.savedPerspectivePose.target);
        this.savedPerspectivePose = null;
        this.controls.update();
        this.invalidate(4);
      }
      return;
    }
    if (this.viewMode === 'perspective') {
      this.savedPerspectivePose = { position: this.camP.position.clone(), target: this.controls.target.clone() };
    }
    const hasLeft = this.walls.some((wall) => wall.id === 'left');
    const hasFront = this.walls.some((wall) => wall.id === 'front');
    const wallId = sub === 'frontLeft' ? (hasLeft ? 'left' : hasFront ? 'front' : 'back') : (this.walls.some((wall) => wall.id === 'right') ? 'right' : 'back');
    const selectedWall = this.walls.find((wall) => wall.id === wallId) ?? this.walls[0];
    this.frontWallId = (selectedWall?.id as typeof this.frontWallId | undefined) ?? 'left';
    if (sub === 'top') {
      this.setViewMode('top', this.topSub);
      this.fitOrthographicView();
      this.camO.position.y = Math.max(5, (this.settings?.baseHeight ?? 2400) * S + 2);
      this.camO.up.set(0, 0, -1);
      this.controls.enableRotate = false;
      this.controls.update();
    } else this.setFrontElevation(this.frontWallId);
  }

  private setFrontElevation(id: 'left' | 'front' | 'back' | 'right') {
    const wall = this.walls.find((entry) => entry.id === id);
    if (!wall) { this.setViewMode(id === 'left' ? 'left' : 'right', this.topSub); return; }
    this.viewMode = id === 'left' || id === 'right' ? id : id === 'front' ? 'front' : 'back';
    this.camera = this.camO;
    this.controls.object = this.camO;
    this.transform.camera = this.camO;
    const normal = wallVec(wall).normal;
    const nx = normal.x;
    const nz = normal.z;
    const mx = (wall.start.x + wall.end.x) / 2;
    const mz = (wall.start.z + wall.end.z) / 2;
    const center = new THREE.Vector3(mx * S, (this.settings?.baseHeight ?? 2400) * S / 2, mz * S);
    this.camO.position.copy(center).add(new THREE.Vector3(nx, 0, nz).multiplyScalar(5));
    this.camO.up.set(0, 1, 0);
    // Posisi kamera berada di depan dinding; batas clipping mencakup ruang dan kabinet.
    this.camO.near = 0.01;
    this.camO.far = 500;
    this.controls.target.copy(center);
    this.controls.enablePan = true;
    this.controls.enableZoom = true;
    this.controls.enableRotate = false;
    this.fitOrthographicView();
    this.camO.updateProjectionMatrix();
    this.controls.update();
    this.invalidate(5);
  }

  private setOrthoAspect(aspect: number) {
    this.camO.left = -this.orthoHalf * aspect; this.camO.right = this.orthoHalf * aspect; this.camO.top = this.orthoHalf; this.camO.bottom = -this.orthoHalf;
    this.camO.updateProjectionMatrix();
  }

  /** PBR environment (RoomEnvironment via PMREM) so mirror metals reflect the room, not black. */
  private initEnvironment() {
    if (this.envRT) return;
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      pmrem.compileEquirectangularShader();
      const envScene = new RoomEnvironment();
      this.envRT = pmrem.fromScene(envScene, 0.04);
      this.scene.environment = this.envRT.texture;
      envScene.dispose?.();
      pmrem.dispose();
      this.environmentReady = true;
    } catch {
      // Headless test / no WebGL: leave environment off, lights still work.
      this.environmentReady = false;
    }
  }

  private currentEnvIntensity(): number {
    const preset = getLightingPreset(this.lightingPreset);
    if (preset.maketMode) return 0.5;
    if (preset.nightGlow) return 0.35;
    return 0.85;
  }

  private applyArchLighting() {
    const preset = getLightingPreset(this.lightingPreset);
    applyPresetLights(preset, this.exposureVal, {
      renderer: this.renderer,
      ambient: this.ambient,
      hemi: this.hemi,
      dirLight: this.dirLight,
      fill: this.fill,
    });
    const cx = this.archCenterM.x;
    const cz = this.archCenterM.z;
    this.dirLight.target.position.set(cx, 0, cz);
    this.dirLight.position.set(cx + preset.sunPos[0], preset.sunPos[1], cz + preset.sunPos[2]);
    this.fill.position.set(cx + preset.fillPos[0], preset.fillPos[1], cz + preset.fillPos[2]);
    const fr = Math.max(12, this.archRadiusM * 1.65);
    this.dirLight.shadow.camera.left = -fr;
    this.dirLight.shadow.camera.right = fr;
    this.dirLight.shadow.camera.top = fr;
    this.dirLight.shadow.camera.bottom = -fr;
    this.dirLight.shadow.camera.near = 0.5;
    this.dirLight.shadow.camera.far = 75;
    this.dirLight.shadow.camera.updateProjectionMatrix();

    if (!this.transparentBg) {
      const bg =
        this.uiTheme === 'dark' && !preset.nightGlow && !preset.maketMode
          ? preset.darkBgHex
          : preset.bgHex;
      if (!(this.scene.background instanceof THREE.Color)) this.scene.background = new THREE.Color();
      (this.scene.background as THREE.Color).set(bg);
    }
    this.gridMajorMat?.uniforms.uColor.value.setHex(preset.gridMajorHex);
    this.gridMinorMat?.uniforms.uColor.value.setHex(preset.gridMinorHex);
    if (this.envRT) {
      const ei = this.currentEnvIntensity();
      const applyEnv = (o: THREE.Object3D) => {
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (m && (m as unknown as { isMeshStandardMaterial?: boolean }).isMeshStandardMaterial) {
          m.envMapIntensity = ei * ((m.userData?.envBoost as number | undefined) ?? 1);
        }
      };
      this.archGroup.traverse(applyEnv);
      for (const b of this.built.values()) b.group.traverse(applyEnv);
    }
    this.requestShadowUpdate();
  }

  setLightingPreset(presetId: LightingPresetId, exposure?: number) {
    this.lightingPreset = presetId;
    if (exposure !== undefined) this.exposureVal = exposure;
    else this.exposureVal = getLightingPreset(presetId).defaultExposure;
    if (this.archActive) {
      this.applyArchLighting();
    } else {
      this.renderer.toneMappingExposure = Math.max(0.5, Math.min(1.6, this.exposureVal));
      this.requestShadowUpdate();
    }
  }

  setExposure(exposure: number) {
    this.exposureVal = Math.max(0.5, Math.min(1.6, exposure));
    this.renderer.toneMappingExposure = this.exposureVal;
    this.invalidate(4);
  }

  setBackground(theme: 'light' | 'dark', canvasColor?: string) {
    this.uiTheme = theme;
    if (this.archActive) {
      this.applyArchLighting();
      return;
    }
    const fallback = theme === 'dark' ? '#1C2128' : '#D9E1EB';
    if (this.transparentBg) this.scene.background = null;
    else { if (!(this.scene.background instanceof THREE.Color)) this.scene.background = new THREE.Color(); (this.scene.background as THREE.Color).set(canvasColor || fallback); }
    this.gridMajorMat?.uniforms.uColor.value.set(theme === 'dark' ? '#4B5563' : '#94A3B8');
    this.gridMinorMat?.uniforms.uColor.value.set(theme === 'dark' ? '#334155' : '#CBD5E1');
    this.invalidate(4);
  }
  setGrid(v: boolean) { this.grid.visible = v; this.invalidate(3); }
  setBrightness(v: number) {
    this.brightnessVal = v;
    if (this.archActive) {
      this.setExposure(Math.max(0.5, Math.min(1.6, v)));
      return;
    }
    this.dirLight.intensity = 1.9 * v;
    this.hemi.intensity = 0.45 * v;
    this.ambient.intensity = 0.16 * v;
    this.fill.intensity = 0.42 * v;
    this.requestShadowUpdate();
  }
  setNavigationSpeed(zoomSpeed: number, orbitSpeed: number) {
    this.controls.zoomSpeed = zoomSpeed;
    this.controls.rotateSpeed = orbitSpeed;
  }

  setShadows(v: boolean) {
    this.renderer.shadowMap.enabled = v;
    this.dirLight.castShadow = v;
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.material) (m.material as THREE.Material).needsUpdate = true;
    });
    this.requestShadowUpdate();
  }

  // ─── Sinkronisasi item ───
  sync(items: Item[], walls: Wall[], settings: ProjectSettings) {
    this.items = items; this.walls = walls; this.settings = settings;
    const appearance = settings.appearance ?? { canvasColor: '#E4E7EB', wallColor: '#D2D3D1', floorColor: '#D9D2C7' };
    const nextRoomKey = JSON.stringify([walls, appearance]);
    this.setBackground(this.uiTheme, appearance.canvasColor);
    if (this.roomKey !== nextRoomKey) {
      this.roomKey = nextRoomKey;
      if (this.roomGroup) { this.root.remove(this.roomGroup); this.disposeObject(this.roomGroup); }
      const b = roomBounds(walls);
      this.roomGroup = buildRoom(walls, this.sharedCache, b, appearance);
      this.roomGroup.visible = this.roomVisible;
      this.root.add(this.roomGroup);
      const c = roomCenter(walls);
      this.dirLight.target.position.set(c.x * S, 0, c.z * S);
      this.dirLight.position.set(c.x * S + 4, 9, c.z * S + 6);
    }
    const ids = new Set(items.map((i) => i.id));
    for (const [id, e] of this.built) if (!ids.has(id)) this.disposeEntry(id, e);
    for (const item of items) {
      const sig = cabinetSig(item, items, walls, settings);
      const e = this.built.get(item.id);
      if (!e || e.sig !== sig) this.rebuild(item, sig);
      else {
        const g = e.group;
        const dragging = this.transform.dragging && this.transform.object === g;
        if (!dragging) {
          const target = { x: item.position.x, y: item.position.y, z: item.position.z };
          const rot = degToRad(item.rotationY);
          const moved = Math.abs(g.position.x - target.x) > 0.5 || Math.abs(g.position.y - target.y) > 0.5 || Math.abs(g.position.z - target.z) > 0.5 || Math.abs(g.rotation.y - rot) > 0.001;
          if (moved) {
            gsap.killTweensOf(g.position); gsap.killTweensOf(g.rotation);
            gsap.to(g.position, { ...target, duration: 0.4, ease: 'power2.out' });
            gsap.to(g.rotation, { y: rot, duration: 0.4, ease: 'power2.out' });
          }
        }
        e.item = item;
        g.visible = item.visible;
      }
    }
    this.rebuildCountertops();
    if (!this.isLanding) this.syncPeople();
    this.applyViewVisibility();
  }

  private rebuild(item: Item, sig: string) {
    const old = this.built.get(item.id);
    const wasAttached = old && this.transform.object === old.group;
    if (old) this.disposeEntry(item.id, old, true);
    const cache = new MatCache();
    const ctx: GenCtx = { cache, settings: this.settings!, items: this.items, walls: this.walls };
    const b = buildItem(item, ctx);
    b.group.position.set(item.position.x, item.position.y, item.position.z);
    b.group.rotation.y = degToRad(item.rotationY);
    b.group.visible = item.visible;
    this.root.add(b.group);
    this.anim.register(item.id, b.animatables);
    this.anim.attachGroup(item.id, b.group);
    this.built.set(item.id, { item, group: b.group, sig, cache });
    if (this.xray) setGroupOpacity(b.group, 0.3, true);
    if (this.exploded) setExplode(b.group, true);
    if (wasAttached) this.transform.attach(b.group);
    const helper = this.selHelpers.get(item.id);
    if (helper) { helper.setFromObject(b.group); (helper as unknown as { object: THREE.Object3D }).object = b.group; }
  }

  private disposeEntry(id: string, e: BuiltEntry, keepHelper = false) {
    if (this.transform.object === e.group && !keepHelper) this.transform.detach();
    this.root.remove(e.group);
    this.disposeObject(e.group);
    e.cache.dispose();
    this.anim.unregister(id, keepHelper); this.anim.detachGroup(id);
    this.built.delete(id);
    if (!keepHelper) { const h = this.selHelpers.get(id); if (h) { this.scene.remove(h); h.dispose(); this.selHelpers.delete(id); } }
  }
  private disposeObject(o: THREE.Object3D) {
    o.traverse((c) => {
      const m = c as THREE.Mesh;
      if ((m.isMesh || (c as THREE.Line).isLine) && m.geometry && !m.geometry.userData?.sharedStatic) {
        m.geometry.dispose();
      }
      const sp = c as THREE.Sprite;
      if (sp.isSprite) {
        sp.material.map?.dispose();
        sp.material.dispose();
        return;
      }
      const line = c as THREE.Line;
      if (line.isLine && line.material && !Array.isArray(line.material)) {
        line.material.dispose();
      }
    });
  }

  private rebuildCountertops() {
    for (const c of [...this.ctGroup.children]) { this.ctGroup.remove(c); this.disposeObject(c); }
    if (!this.settings) return;
    for (const run of computeCountertopRuns(this.items, this.walls)) this.ctGroup.add(genCountertopRun(run, this.settings, this.sharedCache));
  }

  // ─── Orang animasi ───
  setPeopleVisible(v: boolean) {
    this.showPeople = v;
    this.peopleGroup.visible = v && !this.cabinetsHidden && (this.viewMode === 'perspective' || this.viewMode === 'iso');
    this.setPeopleHidden(this.hiddenPersonIds);
  }
  private syncPeople() {
    const key = JSON.stringify(this.items.filter((i) => (i.type === 'cooktop_base' || i.type === 'sink_base') && i.visible).map((i) => [i.id, i.type, Math.round(i.position.x), Math.round(i.position.z), Math.round(i.rotationY), i.dims.d])) + '|' + this.walls.length;
    if (key === this.peopleKey) return;
    this.peopleKey = key;
    for (const c of [...this.peopleGroup.children]) { this.peopleGroup.remove(c); this.disposeObject(c); }
    this.personUpdates = [];
    this.personObjects.clear();
    const styles: PersonStyle[] = [
      { shirt: '#3E6FB0', pants: '#2E333B', skin: '#E8B98F', hair: '#26221F', apron: true },
      { shirt: '#B03E5A', pants: '#33415C', skin: '#D9A06F', hair: '#17130F' },
      { shirt: '#3E9D6B', pants: '#4A4A48', skin: '#F0C49C', hair: '#3A2A1A' },
    ];
    const placeFacing = (item: Item, dist: number) => {
      const r = (item.rotationY * Math.PI) / 180;
      const fx = Math.sin(r), fz = Math.cos(r);
      return { x: item.position.x + fx * (item.dims.d / 2 + dist), z: item.position.z + fz * (item.dims.d / 2 + dist), rot: item.rotationY + 180 };
    };
    const cook = this.items.find((i) => i.type === 'cooktop_base' && i.visible);
    const sink = this.items.find((i) => i.type === 'sink_base' && i.visible);
    if (cook) {
      const p = placeFacing(cook, 430);
      const { joints, group } = buildPerson(this.sharedCache, styles[0], 'stir');
      group.position.set(p.x, 0, p.z); group.rotation.y = (p.rot * Math.PI) / 180;
      group.name = `person:cook:${cook.id}`; group.userData.personId = group.name; group.userData.personLabel = 'Memasak';
      this.peopleGroup.add(group); this.personObjects.set(group.name, group); this.personUpdates.push(animateStir(joints, 0));
    }
    if (sink && (!cook || sink.id !== cook.id)) {
      const p = placeFacing(sink, 430);
      const { joints, group } = buildPerson(this.sharedCache, styles[1], 'wash');
      group.position.set(p.x, 0, p.z); group.rotation.y = (p.rot * Math.PI) / 180;
      group.name = `person:wash:${sink.id}`; group.userData.personId = group.name; group.userData.personLabel = 'Mencuci';
      this.peopleGroup.add(group); this.personObjects.set(group.name, group); this.personUpdates.push(animateWash(joints, 1.4));
    }
    const b = roomBounds(this.walls);
    const spanX = b.maxX - b.minX;
    if (spanX > 3600 && this.walls.length) {
      const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2 + 500;
      const { joints, group } = buildPerson(this.sharedCache, styles[2], 'walk');
      group.name = 'person:walk'; group.userData.personId = group.name; group.userData.personLabel = 'Berjalan';
      this.peopleGroup.add(group);
      this.personObjects.set(group.name, group);
      this.personUpdates.push(animateWalk(joints, { x: cx - spanX / 2 + 1300, z: cz }, { x: cx + spanX / 2 - 1300, z: cz }, 0.22, 0.8));
    }
    this.setPeopleVisible(this.showPeople);
    this.setPersonSelection(this.selectedPersonId);
  }

  setPeopleHidden(ids: string[]) {
    this.hiddenPersonIds = ids;
    for (const [id, group] of this.personObjects) {
      group.visible = !ids.includes(id) && this.showPeople && !this.cabinetsHidden && (this.viewMode === 'perspective' || this.viewMode === 'iso');
    }
  }
  setPersonSelection(id: string | null) {
    this.selectedPersonId = id;
    for (const [personId, group] of this.personObjects) {
      const existing = group.getObjectByName('__personSelection') as THREE.BoxHelper | undefined;
      if (personId === id && !existing) {
        const helper = new THREE.BoxHelper(group, 0x1B9D6B);
        helper.name = '__personSelection';
        (helper.material as THREE.LineBasicMaterial).depthTest = false;
        helper.renderOrder = 998;
        group.add(helper);
      } else if (personId !== id && existing) {
        group.remove(existing); existing.dispose();
      }
    }
  }
  raycastPerson(clientX: number, clientY: number): { id: string; point: V3 } | null {
    return this.withPickCamera(() => {
      this.raycaster.setFromCamera(this.ndc(clientX, clientY), this.camera);
      const hits = this.raycaster.intersectObjects([...this.personObjects.values()].filter((group) => group.visible), true);
      for (const hit of hits) {
        let current: THREE.Object3D | null = hit.object;
        while (current && !current.userData.personId) current = current.parent;
        if (current?.userData.personId) return { id: current.userData.personId as string, point: { x: hit.point.x / S, y: hit.point.y / S, z: hit.point.z / S } };
      }
      return null;
    });
  }

  // ─── Visibilitas 2D (base/wall separation) ───
  private applyRowVisibility(mode: RowKind | 'all') {
    for (const e of this.built.values()) {
      const row = rowOf(e.item);
      const fixturesOnly = this.cabinetsHidden && this.keepFixturesInProduction && !e.item.config.concrete_existing;
      const hasFixtures = e.group.children.some((child) => child.userData.productionAppliance === true);
      let vis = e.item.visible && (!this.cabinetsHidden || (this.keepFixturesInProduction && (!!e.item.config.concrete_existing || hasFixtures)));
      for (const child of e.group.children) {
        if (fixturesOnly && hasFixtures && child.userData.productionAppliance !== true) {
          child.userData.visibleBeforeProduction ??= child.visible;
          child.visible = false;
        } else if (child.userData.visibleBeforeProduction !== undefined) {
          child.visible = child.userData.visibleBeforeProduction;
          delete child.userData.visibleBeforeProduction;
        }
      }
      if (mode === 'base' && row === 'wall') vis = false;
      if (mode === 'wall' && row === 'base') vis = false;
      e.group.visible = vis;
    }
    this.ctGroup.visible = mode !== 'wall' && (!this.cabinetsHidden || this.keepFixturesInProduction);
  }
  private applyViewVisibility() {
    if (this.cabinetsHidden) {
      this.applyRowVisibility(this.viewMode === 'top' && this.topSub !== 'split' ? this.topSub : 'all');
      return;
    }
    const top2d = this.viewMode === 'top';
    if (!top2d || this.topSub === 'split') { this.applyRowVisibility('all'); for (const e of this.built.values()) if (!this.xray) setGroupOpacity(e.group, null); return; }
    if (this.topSub === 'all') {
      this.applyRowVisibility('all');
      for (const e of this.built.values()) setGroupOpacity(e.group, rowOf(e.item) === 'wall' ? 0.4 : (this.xray ? 0.3 : null), false);
    } else this.applyRowVisibility(this.topSub);
  }

  // ─── Selection ───
  setSelection(ids: string[]) {
    for (const [id, h] of this.selHelpers) if (!ids.includes(id)) { this.scene.remove(h); h.dispose(); this.selHelpers.delete(id); }
    for (const id of ids) {
      if (this.selHelpers.has(id)) continue;
      const e = this.built.get(id);
      if (!e) continue;
      const h = new THREE.BoxHelper(e.group, 0x1B9D6B);
      (h.material as THREE.LineBasicMaterial).depthTest = false; (h.material as THREE.LineBasicMaterial).transparent = true; (h.material as THREE.LineBasicMaterial).opacity = 0.9;
      h.renderOrder = 998;
      this.scene.add(h); this.selHelpers.set(id, h);
    }
    this.updateTransformAttachment(ids);
  }
  setArchitectureSelection(ids: string[]) {
    this.archSelectedIds = ids;
    this.archHighlights.sync(this.archGroup, ids, this.archHoverId);
    this.invalidate(4);
  }
  setArchitectureHover(id: string | null) {
    this.archHoverId = id;
    this.archHighlights.sync(this.archGroup, this.archSelectedIds, id);
    this.invalidate(2);
  }

  setEngineeringLayers(layers: { foundation?: boolean; concrete?: boolean; rebar?: boolean; trusses?: boolean; xray?: boolean; mep?: boolean }, sceneData: HouseSceneV1 | null = this.frontWallScene) {
    this.productionLayers = { foundation: Boolean(layers.foundation), concrete: Boolean(layers.concrete), rebar: Boolean(layers.rebar), trusses: Boolean(layers.trusses), xray: Boolean(layers.xray), mep: Boolean(layers.mep) };
    if (!sceneData) { this.disposeMep(); return { status: 'missing' as const, layers: { ...this.productionLayers, foundation: false, concrete: false, rebar: false, trusses: false, xray: false, mep: false }, rebarSkipped: 0, mep: null }; }
    const wantsGeometry = Boolean(layers.foundation || layers.concrete || layers.rebar || layers.trusses || layers.xray);
    if (layers.mep) this.ensureMep(sceneData);
    if (this.mepGroup) this.mepGroup.visible = Boolean(layers.mep);
    if (!wantsGeometry) {
      if (this.structuralGroup) this.structuralGroup.visible = false;
      this.setGroundEngineeringOpacity(false);
      return { status: this.builtStructural?.status ?? (layers.mep ? this.builtMep?.status : 'missing') ?? 'missing', layers: { ...this.productionLayers, foundation: false, concrete: false, rebar: false, trusses: false, xray: false }, rebarSkipped: 0, mep: this.builtMep };
    }
    if (!this.builtStructural || this.structuralScene !== sceneData) {
      this.disposeStructural();
      this.builtStructural = buildStructuralGroup(sceneData);
      this.structuralScene = sceneData;
      this.structuralGroup = this.builtStructural.group;
      this.root.add(this.structuralGroup);
      this.structuralGroup.scale.setScalar(1);
      this.updateStructuralClipping(this.archClipPlanes);
    }
    const structuralGroup = this.structuralGroup;
    if (!structuralGroup || !this.builtStructural) return { status: 'missing' as const, layers: { ...this.productionLayers, foundation: false, concrete: false, rebar: false, trusses: false, xray: false }, rebarSkipped: 0, mep: this.builtMep };
    structuralGroup.visible = true;
    const next = setEngineeringLayers(structuralGroup, layers);
    this.setGroundEngineeringOpacity(Boolean(next.foundation));
    const rebarGroup = this.builtStructural.ensureRebar();
    const trussGroup = this.builtStructural.ensureTrusses();
    if (rebarGroup) rebarGroup.group.visible = Boolean(next.rebar);
    if (trussGroup) trussGroup.group.visible = Boolean(next.trusses);
    return { status: this.builtStructural.status, layers: { ...next, mep: Boolean(layers.mep) }, rebarSkipped: rebarGroup?.skipped.length ?? 0, mep: this.builtMep };
  }

  private ensureMep(sceneData: HouseSceneV1) {
    if (this.builtMep && this.mepScene === sceneData) return;
    this.disposeMep();
    this.builtMep = buildMepGroup(sceneData);
    this.mepGroup = this.builtMep.group;
    this.mepScene = sceneData;
    this.root.add(this.mepGroup);
    this.updateMepClipping(this.archClipPlanes);
  }
  private disposeMep() {
    if (this.builtMep) this.builtMep.dispose();
    if (this.mepGroup) this.root.remove(this.mepGroup);
    this.builtMep = null; this.mepGroup = null; this.mepScene = null;
  }
  private updateMepClipping(planes: THREE.Plane[]) {
    this.mepGroup?.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.clippingPlanes = planes;
    });
  }
  getMepBuild() { return this.builtMep; }
  getArchitectureGroup() { return this.archGroup; }
  getEngineeringDiagnostics() {
    const rebar = this.builtStructural?.ensureRebar();
    const trusses = this.builtStructural?.ensureTrusses();
    return {
      mep: this.builtMep ? { meshCount: this.builtMep.meshCount, skipped: this.builtMep.skipped, buildMs: this.builtMep.buildMs } : null,
      rebar: rebar ? { meshCount: rebar.meshCount, instanceCount: rebar.instanceCount, skipped: rebar.skipped.length } : null,
      trusses: trusses ? { meshCount: trusses.meshCount, pointCount: trusses.pointCount } : null,
    };
  }
  getExplodeDiagnostics() {
    const groups: Array<{ id: string; kind: string; x: number; y: number; z: number }> = [];
    const architectureRoot = this.builtArch?.group ?? this.archGroup;
    architectureRoot.children.forEach((object) => {
      if (typeof object.userData.archKind === 'string') groups.push({ id: String(object.userData.archId ?? object.uuid), kind: String(object.userData.archKind), x: object.position.x, y: object.position.y, z: object.position.z });
    });
    if (this.structuralGroup) groups.push({ id: 'structural', kind: 'structural', x: this.structuralGroup.position.x, y: this.structuralGroup.position.y, z: this.structuralGroup.position.z });
    return groups;
  }
  getCabinetExplodeDiagnostics() {
    const units: Array<{ id: string; rotationY: number; doors: Array<{ id: string; x: number; y: number; z: number }>; handles: Array<{ id: string; x: number; y: number; z: number }> }> = [];
    for (const [id, entry] of this.built) {
      const doors: Array<{ id: string; x: number; y: number; z: number }> = [];
      const handles: Array<{ id: string; x: number; y: number; z: number }> = [];
      entry.group.traverse((object) => {
        const world = new THREE.Vector3();
        if (object.userData.isDoorPivot || object.userData.isDoor) { object.getWorldPosition(world); doors.push({ id: object.uuid, x: world.x, y: world.y, z: world.z }); }
        if (object.userData.isHandle || object.name.toLowerCase().includes('handle')) { object.getWorldPosition(world); handles.push({ id: object.uuid, x: world.x, y: world.y, z: world.z }); }
      });
      units.push({ id, rotationY: entry.group.rotation.y, doors, handles });
    }
    return units;
  }
  capturePresentationDiagnostics() {
    const before = { grid: this.grid.visible, guides: this.explodeGuides.visible, selected: this.archHighlights.group.visible, helpers: [...this.selHelpers.values()].map((item) => item.visible) };
    const dataUrl = this.screenshotPresentation();
    const after = { grid: this.grid.visible, guides: this.explodeGuides.visible, selected: this.archHighlights.group.visible, helpers: [...this.selHelpers.values()].map((item) => item.visible) };
    return { dataUrl, before, after };
  }
  capturePresentation() { return this.capturePresentationDiagnostics(); }
  setExposedBrick(enabled: boolean) {
    this.archGroup.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || mesh.userData.archKind !== 'wall') return;
      if (!enabled) {
        const original = this.wallOriginalMaterials.get(mesh);
        if (original) { mesh.material = original; this.wallOriginalMaterials.delete(mesh); }
        return;
      }
      if (!this.wallOriginalMaterials.has(mesh)) this.wallOriginalMaterials.set(mesh, mesh.material);
      const originals = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mesh.material = originals.map((original) => {
        const brick = original.clone();
        const standard = brick as THREE.MeshStandardMaterial;
        standard.color.multiply(new THREE.Color('#a65e42'));
        standard.roughness = 0.92;
        return brick;
      });
    });
    if (!enabled) this.wallOriginalMaterials.clear();
    this.invalidate(5);
  }

  private setGroundEngineeringOpacity(dimmed: boolean) {
    this.archGroup.traverse((object) => {
      if (!object.userData.engineeringGround || !(object as THREE.Mesh).isMesh) return;
      const mesh = object as THREE.Mesh;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const current of materials) {
        current.transparent = dimmed;
        current.opacity = dimmed ? 0.42 : 1;
        current.depthWrite = !dimmed;
        current.needsUpdate = true;
      }
    });
  }
  getStructuralGroup() { return this.structuralGroup; }
  getEngineeringGroundOpacity(): number | null {
    let opacity: number | null = null;
    this.archGroup.traverse((object) => {
      if (!object.userData.engineeringGround || !(object as THREE.Mesh).isMesh) return;
      const material = (object as THREE.Mesh).material;
      const first = Array.isArray(material) ? material[0] : material;
      opacity = first.opacity;
    });
    return opacity;
  }

  private updateStructuralClipping(planes: THREE.Plane[]) {
    if (!this.structuralGroup) return;
    this.structuralGroup.traverse((object) => {
      const material = (object as THREE.Mesh).material;
      if ((object as THREE.Mesh).isMesh) {
        const materials = Array.isArray(material) ? material : [material];
        for (const current of materials) current.clippingPlanes = planes;
      }
    });
  }

  private disposeStructural() {
    if (!this.builtStructural || !this.structuralGroup) return;
    this.root.remove(this.structuralGroup);
    this.builtStructural.dispose();
    this.builtStructural = null;
    this.structuralGroup = null;
    this.structuralScene = null;
    this.setGroundEngineeringOpacity(false);
  }

  setFrontWallsHidden(hidden: boolean, sceneData: HouseSceneV1 | null = this.frontWallScene) {
    this.frontWallsHidden = hidden;
    if (!sceneData) {
      this.disposeStructural();
      this.restoreFrontWallVisibility();
      return;
    }
    this.frontWallScene = sceneData;
    this.applyFrontWallVisibility(sceneData, hidden);
    this.archHighlights.sync(this.archGroup, this.archSelectedIds, this.archHoverId);
    this.invalidate(4);
  }

  private restoreFrontWallVisibility() {
    restoreVisibility(this.frontWallVisibilityBackup);
  }

  private applyFrontWallVisibility(sceneData: HouseSceneV1, hidden: boolean) {
    this.restoreFrontWallVisibility();
    if (!hidden) return;
    const direction = { x: this.camera.position.x - this.controls.target.x, z: this.camera.position.z - this.controls.target.z };
    const frontIds = frontWallIdsForCamera(sceneData.archWalls, direction);
    this.archGroup.traverse((object) => {
      const id = object.userData.archId as string | undefined;
      const kind = object.userData.archKind as string | undefined;
      const parentWallId = object.userData.parentWallId as string | undefined;
      if ((kind === 'wall' && id && frontIds.has(id)) || (kind === 'opening' && parentWallId && frontIds.has(parentWallId))) {
        hideAndRemember([object], this.frontWallVisibilityBackup);
      }
    });
  }
  private lastSelection: string[] = [];
  private manualGizmo = true;
  setManualGizmo(on: boolean) {
    this.manualGizmo = on;
    this.updateTransformAttachment();
  }
  private updateTransformAttachment(ids?: string[]) {
    if (ids) this.lastSelection = ids;
    const sel = this.lastSelection;
    const isTransform = this.manualGizmo && (this.tool === 'move' || this.tool === 'rotate' || this.tool === 'scale');
    const first = sel.length ? this.built.get(sel[0]) : undefined;
    if (isTransform && first && !first.item.locked) {
      this.transform.attach(first.group);
      this.transform.setMode(this.tool === 'move' ? 'translate' : this.tool === 'rotate' ? 'rotate' : 'scale');
      this.transform.showY = this.tool !== 'rotate';
      this.transform.showX = this.tool !== 'rotate'; this.transform.showZ = this.tool !== 'rotate';
      if (this.tool === 'rotate') { this.transform.showY = true; }
    } else this.transform.detach();
  }

  setTool(tool: ToolId) { this.tool = tool; this.applyMouseButtons(); this.updateTransformAttachment(); }
  private applyMouseButtons() {
    const pan = this.tool === 'hand' || this.spaceDown;
    this.controls.mouseButtons = pan
      ? { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }
      : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    if (this.viewMode !== 'perspective' && this.viewMode !== 'iso') this.controls.mouseButtons.LEFT = THREE.MOUSE.PAN;
    this.controls.touches = pan ? { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN } : { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  }
  setControlsEnabled(v: boolean) { this.controls.enabled = v; }

  // ─── Snap ke tepi kabinet lain (20 mm) saat drag gizmo ───
  private snapToNeighbors(obj: THREE.Group) {
    if (this.shiftDown) return;
    const id = obj.userData.itemId as string;
    const me = this.built.get(id);
    if (!me || me.item.wallId) return;
    const bb = new THREE.Box3().setFromObject(obj);
    const tol = 20 * S;
    for (const [oid, e] of this.built) {
      if (oid === id || !e.item.visible) continue;
      const ob = new THREE.Box3().setFromObject(e.group);
      const dx = [ob.max.x - bb.min.x, ob.min.x - bb.max.x, ob.min.x - bb.min.x, ob.max.x - bb.max.x];
      const dz = [ob.max.z - bb.min.z, ob.min.z - bb.max.z, ob.min.z - bb.min.z, ob.max.z - bb.max.z];
      for (const d of dx) if (Math.abs(d) < tol && Math.abs(d) > 0) { obj.position.x += d / S; break; }
      for (const d of dz) if (Math.abs(d) < tol && Math.abs(d) > 0) { obj.position.z += d / S; break; }
    }
  }
  private updateDragLabel(obj: THREE.Group) {
    if (this.dragLabel) { this.root.remove(this.dragLabel); this.dragLabel.material.map?.dispose(); this.dragLabel.material.dispose(); }
    const e = this.built.get(obj.userData.itemId as string);
    const mode = this.transform.getMode();
    const text = mode === 'rotate' ? `${Math.round(radToDeg(obj.rotation.y))}°` : mode === 'scale' ? `${Math.round((e?.item.dims.w ?? 0) * obj.scale.x)} × ${Math.round((e?.item.dims.h ?? 0) * obj.scale.y)}` : `X ${Math.round(obj.position.x)}  Z ${Math.round(obj.position.z)}`;
    this.dragLabel = makeLabel(text);
    this.dragLabel.position.set(obj.position.x, obj.position.y + (e?.item.dims.h ?? 800) + 180, obj.position.z);
    this.root.add(this.dragLabel);
  }

  // ─── View modes ───
  setViewMode(mode: ViewMode, sub: TopSubMode) {
    const prev = this.viewMode;
    this.viewMode = mode; this.topSub = sub;
    gsap.killTweensOf(this.camP.position);
    gsap.killTweensOf(this.controls.target);
    const useArch = this.archActive && Boolean(this.builtArch);
    const c = roomCenter(this.walls);
    const cx = useArch ? this.archCenterM.x : c.x * S;
    const cz = useArch ? this.archCenterM.z : c.z * S;
    const b = roomBounds(this.walls);
    const extent = useArch ? this.archRadiusM * 1.85 : Math.max(b.maxX - b.minX, b.maxZ - b.minZ) * S;
    this.orthoHalf = useArch ? Math.max(5.5, this.archRadiusM * 0.95) : Math.max(2.5, extent * 0.6);
    this.setOrthoAspect(this.aspect);
    const useOrtho = mode !== 'perspective';
    const cam = useOrtho ? this.camO : this.camP;
    if (useOrtho) {
      this.camO.near = 0.01;
      this.camO.far = 500;
    }
    this.camera = cam;
    this.controls.object = cam;
    this.transform.camera = cam;
    cam.up.set(0, 1, 0);
    this.camO.zoom = 1;
    const dist = useArch ? Math.max(35, this.archRadiusM * 3) : 30;
    const eyeY = useArch ? 2.1 : 1.3;
    const archD = Math.max(10, this.archRadiusM * 1.5);
    switch (mode) {
      case 'top':
        this.camO.position.set(cx, dist, cz);
        this.camO.up.set(0, 0, useArch ? 1 : -1);
        this.controls.target.set(cx, 0, cz);
        break;
      case 'front': {
        // Menghormati orientasi jalan (roadDirection: 0 = -Z, 90 = +X, 180 = +Z, 270 = -X)
        const dirRad = useArch ? (this.archRoadDir * Math.PI) / 180 : Math.PI;
        const fx = -Math.sin(dirRad) * dist;
        const fz = -Math.cos(dirRad) * dist;
        this.camO.position.set(cx + fx, eyeY, cz + fz);
        this.controls.target.set(cx, eyeY, cz);
        break;
      }
      case 'back': {
        const dirRad = useArch ? (this.archRoadDir * Math.PI) / 180 : Math.PI;
        this.camO.position.set(cx + Math.sin(dirRad) * dist, eyeY, cz + Math.cos(dirRad) * dist);
        this.controls.target.set(cx, eyeY, cz);
        break;
      }
      case 'left': this.camO.position.set(cx - dist, eyeY, cz); this.controls.target.set(cx, eyeY, cz); break;
      case 'right': this.camO.position.set(cx + dist, eyeY, cz); this.controls.target.set(cx, eyeY, cz); break;
      case 'iso':
        if (useArch) {
          this.camO.position.set(cx - dist * 0.577, dist * 0.577, cz - dist * 0.577);
          this.controls.target.set(cx, 1.4, cz);
        } else {
          this.camO.position.set(cx + dist * 0.577, dist * 0.577, cz + dist * 0.577);
          this.controls.target.set(cx, 0.9, cz);
        }
        break;
      default:
        if (prev !== 'perspective') {
          if (useArch) {
            gsap.to(this.camP.position, {
              x: cx - archD * 0.72,
              y: archD * 0.6,
              z: cz - archD * 1.02,
              duration: 0.45,
              ease: 'power2.inOut',
              onUpdate: () => this.invalidate(3),
            });
            gsap.to(this.controls.target, {
              x: cx,
              y: 1.4,
              z: cz,
              duration: 0.45,
              ease: 'power2.inOut',
              onUpdate: () => this.invalidate(3),
            });
          } else {
            this.camP.position.set(cx + 3.2, 2.4, cz + 4.2);
            this.controls.target.set(cx, 0.9, cz);
          }
        }
    }
    this.camO.updateProjectionMatrix();
    this.controls.enableRotate = mode === 'perspective' || mode === 'iso';
    this.setPeopleVisible(this.showPeople);
    this.controls.minPolarAngle = 0; this.controls.maxPolarAngle = Math.PI / 2 - 0.02;
    this.applyMouseButtons();
    this.controls.update();
    this.applyViewVisibility();
    this.invalidate(6);
  }

  updateFrontElevation() {
    if (this.viewMode !== 'perspective' && this.viewMode !== 'top') this.setFrontElevation(this.frontWallId);
    else if (this.viewMode === 'top' && this.controls.object === this.camO && !this.archActive) {
      this.fitOrthographicView();
      this.camO.position.y = Math.max(5, (this.settings?.baseHeight ?? 2400) * S + 2);
      this.camO.up.set(0, 0, -1);
      this.controls.update();
    }
  }
  setTopSubMode(sub: TopSubMode) { this.topSub = sub; this.applyViewVisibility(); this.invalidate(4); }

  focus(ids: string[]) {
    const bb = new THREE.Box3();
    let any = false;
    if (this.archActive && this.builtArch) {
      const idSet = new Set(ids);
      this.archGroup.traverse((o) => {
        const aid = o.userData?.archId as string | undefined;
        if (aid && idSet.has(aid) && (o as THREE.Mesh).isMesh) {
          bb.expandByObject(o);
          any = true;
        }
      });
    } else {
      for (const id of ids) { const e = this.built.get(id); if (e) { bb.expandByObject(e.group); any = true; } }
    }
    if (!any) { this.resetView(); return; }
    const center = bb.getCenter(new THREE.Vector3()); const size = bb.getSize(new THREE.Vector3()).length();
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    const dist = Math.max(1.2, size * 1.4);
    const target = center.clone().add(dir.multiplyScalar(dist));
    gsap.killTweensOf(this.camP.position);
    gsap.killTweensOf(this.controls.target);
    gsap.to(this.controls.target, { x: center.x, y: center.y, z: center.z, duration: 0.6, ease: 'power3.inOut', onUpdate: () => this.invalidate(3) });
    if (this.camera === this.camP) gsap.to(this.camP.position, { x: target.x, y: target.y, z: target.z, duration: 0.6, ease: 'power3.inOut', onUpdate: () => this.invalidate(3) });
    else { this.camO.position.copy(center.clone().add(dir.normalize().multiplyScalar(30))); gsap.to(this.camO, { zoom: Math.max(1, (this.orthoHalf * 2) / (size * 1.6)), duration: 0.5, onUpdate: () => { this.camO.updateProjectionMatrix(); this.invalidate(3); } }); }
  }
  resetView() {
    if (this.builtArch) { this.fitArchitectureCamera(); return; }
    // Kabinet/furnitur berdiri sendiri di panggung studio: bingkai Box3 aktual seluruh unit.
    if (this.built.size > 0) {
      this.root.updateMatrixWorld(true);
      const bb = new THREE.Box3();
      this.built.forEach((e) => bb.expandByObject(e.group));
      if (!bb.isEmpty()) {
        const center = bb.getCenter(new THREE.Vector3());
        const size = bb.getSize(new THREE.Vector3());
        const radius = Math.max(0.5, size.length() * 0.5);
        const fov = (this.camP.fov * Math.PI) / 180;
        const aspect = Math.max(0.4, this.aspect || 1.6);
        const dist = Math.max(radius / Math.tan(fov / 2), radius / Math.tan(fov / 2) / aspect) * 1.2;
        const dir = new THREE.Vector3(0.32, 0.24, 1).normalize();
        const pos = center.clone().add(dir.multiplyScalar(dist));
        if (this.viewMode === 'perspective') {
          gsap.killTweensOf(this.camP.position);
          gsap.killTweensOf(this.controls.target);
          gsap.to(this.camP.position, { x: pos.x, y: pos.y, z: pos.z, duration: 0.7, ease: 'power3.inOut', onUpdate: () => this.invalidate(3) });
          gsap.to(this.controls.target, { x: center.x, y: center.y, z: center.z, duration: 0.7, ease: 'power3.inOut', onUpdate: () => this.invalidate(3) });
        } else this.setViewMode(this.viewMode, this.topSub);
        return;
      }
    }
    const c = roomCenter(this.walls);
    if (this.viewMode === 'perspective') {
      gsap.killTweensOf(this.camP.position);
      gsap.killTweensOf(this.controls.target);
      gsap.to(this.camP.position, { x: c.x * S + 3.2, y: 2.4, z: c.z * S + 4.2, duration: 0.7, ease: 'power3.inOut', onUpdate: () => this.invalidate(3) });
      gsap.to(this.controls.target, { x: c.x * S, y: 0.9, z: c.z * S, duration: 0.7, ease: 'power3.inOut', onUpdate: () => this.invalidate(3) });
    } else this.setViewMode(this.viewMode, this.topSub);
  }
  zoom(factor: number, clientX?: number, clientY?: number) {
    const before = clientX === undefined || clientY === undefined ? null : this.raycastPoint(clientX, clientY);
    if (this.camera === this.camP) {
      gsap.killTweensOf(this.camP.position);
      const dir = this.camP.position.clone().sub(this.controls.target);
      const len = THREE.MathUtils.clamp(dir.length() / factor, this.controls.minDistance, this.controls.maxDistance);
      const target = this.controls.target.clone().add(dir.normalize().multiplyScalar(len));
      const delta = before ? new THREE.Vector3(before.x, before.y, before.z).multiplyScalar(S).sub(this.controls.target) : null;
      gsap.to(this.camP.position, { x: target.x, y: target.y, z: target.z, duration: 0.16, ease: 'power2.out', onUpdate: () => {
        if (before && delta) {
          const ray = new THREE.Raycaster();
          const rect = this.renderer.domElement.getBoundingClientRect();
          ray.setFromCamera(new THREE.Vector2(((clientX! - rect.left) / rect.width) * 2 - 1, -((clientY! - rect.top) / rect.height) * 2 + 1), this.camP);
          const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(this.camP.getWorldDirection(new THREE.Vector3()), new THREE.Vector3(before.x * S, before.y * S, before.z * S));
          const after = ray.ray.intersectPlane(plane, new THREE.Vector3());
          if (after) { this.controls.target.copy(after.sub(delta)); }
          this.controls.update();
        }
        this.invalidate(3);
      } });
    } else {
      gsap.killTweensOf(this.camO, 'zoom');
      gsap.to(this.camO, { zoom: THREE.MathUtils.clamp(this.camO.zoom * factor, 0.2, 20), duration: 0.16, ease: 'power2.out', onUpdate: () => { this.camO.updateProjectionMatrix(); this.invalidate(3); } });
    }
  }
  zoomPercent(): number {
    if (this.camera === this.camP) return Math.round((6 / Math.max(0.1, this.camP.position.distanceTo(this.controls.target))) * 100);
    return Math.round(this.camO.zoom * 100);
  }
  setAutoRotate(on: boolean) { this.controls.autoRotate = on; }
  setSplitRatio(ratio: number) { this.splitRatio = THREE.MathUtils.clamp(ratio, 0.25, 0.75); this.invalidate(2); }

  // ─── Raycast ───
  private ndc(clientX: number, clientY: number) {
    const r = this.renderer.domElement.getBoundingClientRect();
    let y = clientY - r.top, h = r.height;
    if (this.viewMode === 'top' && this.topSub === 'split') { h = r.height / 2; if (y > h) y -= h; }
    return new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -(y / h) * 2 + 1);
  }
  private withPickCamera<T>(fn: () => T): T {
    const split = this.viewMode === 'top' && this.topSub === 'split';
    if (split) this.setOrthoAspect(this.aspect * 2);
    const r = fn();
    if (split) this.setOrthoAspect(this.aspect);
    return r;
  }
  architectureCameraDiagnostics() {
    return this.withPickCamera(() => ({
      viewMode: this.viewMode,
      topSub: this.topSub,
      activeCamera: this.camera === this.camO ? 'orthographic' : 'perspective',
      position: { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z },
      target: { x: this.controls.target.x, y: this.controls.target.y, z: this.controls.target.z },
      pickCamera: this.camera === this.camO ? 'orthographic' : 'perspective',
      tweening: gsap.isTweening(this.camO.position) || gsap.isTweening(this.camP.position) || gsap.isTweening(this.controls.target),
    }));
  }
  raycastItem(clientX: number, clientY: number): { id: string; point: V3 } | null { return this.withPickCamera(() => this.raycastItemInner(clientX, clientY)); }
  hitsCountertop(clientX: number, clientY: number): boolean {
    return this.withPickCamera(() => {
      this.raycaster.setFromCamera(this.ndc(clientX, clientY), this.camera);
      const targets: THREE.Object3D[] = [this.ctGroup, ...[...this.built.values()].filter((e) => e.group.visible).map((e) => e.group)];
      const hits = this.raycaster.intersectObjects(targets, true);
      return hits.length > 0 && !!hits[0].object.userData.isCountertop;
    });
  }
  hitsBacksplash(clientX: number, clientY: number): boolean {
    return this.withPickCamera(() => {
      this.raycaster.setFromCamera(this.ndc(clientX, clientY), this.camera);
      const hits = this.raycaster.intersectObjects([this.ctGroup], true);
      return hits.some(({ object }) => {
        let current: THREE.Object3D | null = object;
        while (current) {
          if (current.userData.isBacksplash) return true;
          current = current.parent;
        }
        return false;
      });
    });
  }
  raycastPoint(clientX: number, clientY: number): V3 | null { return this.withPickCamera(() => this.raycastPointInner(clientX, clientY)); }
  private raycastItemInner(clientX: number, clientY: number): { id: string; point: V3 } | null {
    this.raycaster.setFromCamera(this.ndc(clientX, clientY), this.camera);
    const groups = [...this.built.values()].filter((e) => e.group.visible).map((e) => e.group);
    const hits = this.raycaster.intersectObjects(groups, true);
    for (const h of hits) {
      const id = h.object.userData.itemId as string | undefined;
      if (id) return { id, point: { x: h.point.x / S, y: h.point.y / S, z: h.point.z / S } };
    }
    return null;
  }
  private raycastPointInner(clientX: number, clientY: number): V3 | null {
    this.raycaster.setFromCamera(this.ndc(clientX, clientY), this.camera);
    const targets: THREE.Object3D[] = [...this.built.values()].filter((e) => e.group.visible).map((e) => e.group);
    if (this.archGroup.children.length) targets.push(this.archGroup);
    if (this.roomGroup && this.roomGroup.visible) targets.push(this.roomGroup);
    targets.push(this.ctGroup);
    const hits = this.raycaster.intersectObjects(targets, true);
    if (hits.length) return { x: hits[0].point.x / S, y: hits[0].point.y / S, z: hits[0].point.z / S };
    const p = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.floorPlane, p)) return { x: p.x / S, y: 0, z: p.z / S };
    return null;
  }
  projectCabinetPoint(point: V3, row: 'base' | 'wall') {
    const { clientWidth: width, clientHeight: height } = this.renderer.domElement;
    const ndc = new THREE.Vector3(point.x, point.y, point.z).multiplyScalar(S).project(this.camera);
    const split = this.viewMode === 'top' && this.topSub === 'split' && !this.archActive;
    const upper = split ? Math.round(height * (1 - this.splitRatio)) : 0;
    const size = split && row === 'wall' ? upper : height - upper;
    const top = split && row === 'base' ? upper : 0;
    return { x: width / 2 + ndc.x * width / 2 * size / Math.max(1, height), y: top + (1 - ndc.y) * size / 2 };
  }

  itemScreenRect(id: string): { x1: number; y1: number; x2: number; y2: number } | null {
    const e = this.built.get(id);
    if (!e || !e.group.visible) return null;
    const bb = new THREE.Box3().setFromObject(e.group);
    const r = this.renderer.domElement.getBoundingClientRect();
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (let i = 0; i < 8; i++) {
      const p = new THREE.Vector3(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).project(this.camera);
      const sx = ((p.x + 1) / 2) * r.width, sy = ((1 - p.y) / 2) * r.height;
      x1 = Math.min(x1, sx); y1 = Math.min(y1, sy); x2 = Math.max(x2, sx); y2 = Math.max(y2, sy);
    }
    return { x1, y1, x2, y2 };
  }
  spawnPoint(): { x: number; z: number } { return { x: this.controls.target.x / S, z: this.controls.target.z / S }; }

  // ─── Pengukuran ───
  private makeLine(a: V3, b: V3, color = 0x1B9D6B): THREE.Group {
    const g = new THREE.Group();
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a.x, a.y, a.z), new THREE.Vector3(b.x, b.y, b.z)]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, depthTest: false })); line.renderOrder = 997; g.add(line);
    for (const p of [a, b]) { const s = new THREE.Mesh(new THREE.SphereGeometry(14, 10, 10), new THREE.MeshBasicMaterial({ color, depthTest: false })); s.position.set(p.x, p.y, p.z); s.renderOrder = 997; g.add(s); }
    const dist = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    const label = makeLabel(`${(dist / 10).toFixed(1).replace(/\.0$/, '')} cm`, '#' + color.toString(16).padStart(6, '0'));
    label.position.set((a.x + b.x) / 2, (a.y + b.y) / 2 + 80, (a.z + b.z) / 2); g.add(label);
    return g;
  }
  addMeasure(a: V3, b: V3) { this.measureGroup.add(this.makeLine(a, b)); }
  addAngle(a: V3, v: V3, b: V3) {
    const g = new THREE.Group();
    const va = new THREE.Vector3(a.x - v.x, a.y - v.y, a.z - v.z), vb = new THREE.Vector3(b.x - v.x, b.y - v.y, b.z - v.z);
    const ang = radToDeg(va.angleTo(vb));
    g.add(this.makeLine(v, a, 0x2563EB)); g.add(this.makeLine(v, b, 0x2563EB));
    const label = makeLabel(`${ang.toFixed(1)}°`, '#2563EB'); label.position.set(v.x, v.y + 200, v.z); g.add(label);
    this.measureGroup.add(g);
  }
  clearMeasures() { for (const c of [...this.measureGroup.children]) { this.measureGroup.remove(c); this.disposeObject(c); } this.clearPreview(); }
  setPreview(points: V3[], cursor: V3 | null) {
    this.clearPreview();
    if (!points.length) return;
    for (let i = 0; i < points.length - 1; i++) this.previewGroup.add(this.makeLine(points[i], points[i + 1], 0xF59E0B));
    if (cursor) this.previewGroup.add(this.makeLine(points[points.length - 1], cursor, 0xF59E0B));
    else { const s = new THREE.Mesh(new THREE.SphereGeometry(16, 10, 10), new THREE.MeshBasicMaterial({ color: 0xF59E0B, depthTest: false })); const p = points[0]; s.position.set(p.x, p.y, p.z); this.previewGroup.add(s); }
  }
  clearPreview() { for (const c of [...this.previewGroup.children]) { this.previewGroup.remove(c); this.disposeObject(c); } }
  syncDimensions(dims: DimensionLine[]) {
    for (const c of [...this.dimGroup.children]) { this.dimGroup.remove(c); this.disposeObject(c); }
    for (const d of dims) this.dimGroup.add(this.makeLine(d.a, d.b, 0x111827));
  }

  // ─── Mode animasi ───
  markInteract() { this.lastInteract = performance.now(); this.idleRotating = false; this.invalidate(6); }
  setOpenAll(open: boolean) { this.anim.setOpenAll(open); }
  getOpenItemIds() { return this.anim.openIds; }
  setOpenItems(ids: string[], open: boolean, mode: 'single' | 'all' = 'single', instant = false) {
    return this.anim.setOpenItems(this.items, this.walls, ids, open, mode, instant);
  }
  setXray(on: boolean) { this.xray = on; for (const e of this.built.values()) setGroupOpacity(e.group, on ? 0.28 : null, true); this.applyViewVisibility(); }
  setExplodeMode(on: boolean) { this.exploded = on; for (const e of this.built.values()) setExplode(e.group, on); }
  setProductionExplode(amount: number, selectedIds: string[], selectedOnly: boolean) {
    this.productionExplode = Math.max(0, amount);
    this.explodeSelectedOnly = selectedOnly;
    const selected = new Set(selectedIds);
    for (const [id, entry] of this.built) {
      const active = this.productionExplode > 0 && (!selectedOnly || selected.has(id));
      entry.group.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const material of materials) {
          if (active && !this.productionExplodeMaterials.has(material)) this.productionExplodeMaterials.set(material, { opacity: material.opacity, transparent: material.transparent });
          if (active && !selected.has(id)) { material.transparent = true; material.opacity = 0.18; }
          if (!active) {
            const base = this.productionExplodeMaterials.get(material);
            if (base) { material.opacity = base.opacity; material.transparent = base.transparent; this.productionExplodeMaterials.delete(material); }
          }
        }
      });
      let drawerIndex = 0;
      entry.group.traverse((object) => {
        if (object === entry.group) return;
        const base = this.productionExplodeBases.get(object);
        if (!active) {
          if (base) object.position.copy(base);
          this.productionExplodeBases.delete(object);
          return;
        }
        const role = object.userData.isDoorPivot ? 'door' : object.userData.isDrawer ? 'drawer' : object.userData.isCountertop ? 'countertop' : '';
        if (!role) return;
        const tier = role === 'drawer' ? drawerIndex++ : 0;
        const original = base ?? object.position.clone();
        if (!base) this.productionExplodeBases.set(object, original);
        const localAxis = (role === 'countertop' ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1)).applyAxisAngle(new THREE.Vector3(0, 1, 0), entry.group.rotation.y);
        const distance = this.productionExplode * (role === 'drawer' ? 0.45 + tier * 0.28 : 1);
        object.position.copy(original).addScaledVector(localAxis, distance);
      });
    }
    this.syncExplodeGuides();
    this.invalidate(8);
  }
  setHouseExplode(amount: number, activeLevel: number) {
    for (const [object, base] of this.houseExplodeBases) object.position.copy(base);
    this.houseExplodeBases.clear();
    this.houseExplode = Math.max(0, amount);
    if (this.houseExplode > 0) {
      const architectureRoot = this.builtArch?.group ?? this.archGroup;
      for (const object of architectureRoot.children) {
        if (!object.userData.archKind || object.userData.archKind === 'opening') continue;
        const level = Number(object.userData.level ?? activeLevel);
        const roof = object.userData.archKind === 'roof';
        const offset = explodeHouseOffset(level, activeLevel, this.houseExplode, roof);
        if (offset === 0) continue;
        this.houseExplodeBases.set(object, object.position.clone());
        object.position.y += offset;
      }
      if (this.structuralGroup && (this.productionLayers.foundation || this.productionLayers.concrete || this.productionLayers.xray)) {
        this.houseExplodeBases.set(this.structuralGroup, this.structuralGroup.position.clone());
        this.structuralGroup.position.y += this.houseExplode;
      }
    }
    this.syncExplodeGuides();
    this.invalidate(8);
  }
  setCameraPreset(preset: 'front' | 'left' | 'right' | 'top' | 'reset') {
    if (preset === 'reset') { this.fitArchitectureCamera(true); return; }
    const modes = { front: 'front', left: 'left', right: 'right', top: 'top' } as const;
    this.setViewMode(modes[preset], this.topSub);
  }
  screenshotPresentation(): string {
    const candidates: THREE.Object3D[] = [this.grid, this.dimGroup, this.measureGroup, this.previewGroup, this.pinGroup, this.archHighlights.group, ...this.selHelpers.values(), ...this.explodeGuides.children];
    const data = withTemporaryVisibility(candidates, false, () => {
      this.renderer.render(this.scene, this.camera);
      return this.renderer.domElement.toDataURL('image/png');
    });
    this.renderer.render(this.scene, this.camera);
    this.invalidate(3);
    return data;
  }
  private syncExplodeGuides() {
    for (const child of [...this.explodeGuides.children]) { this.explodeGuides.remove(child); this.disposeObject(child); }
    const amount = Math.max(this.productionExplode, this.houseExplode);
    if (amount <= 0) return;
    for (const entry of this.built.values()) {
      if (this.explodeSelectedOnly && !this.archSelectedIds.includes(entry.item.id) && this.productionExplode > 0) continue;
      const bounds = new THREE.Box3().setFromObject(entry.group);
      const center = bounds.getCenter(new THREE.Vector3());
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([center, center.clone().add(new THREE.Vector3(0, amount, 0))]), new THREE.LineDashedMaterial({ color: 0x64748b, dashSize: 45, gapSize: 30, depthTest: false }));
      line.computeLineDistances();
      this.explodeGuides.add(line);
    }
  }
  setLightsOn(on: boolean) {
    this.root.traverse((o) => {
      const l = o as THREE.PointLight;
      if (l.isLight && l.userData.isLed) l.intensity = on ? ((l.userData.baseIntensity as number) ?? 1) : 0;
      const m = o as THREE.Mesh;
      if (m.isMesh && m.userData.isLed) {
        const mat = m.material as THREE.MeshStandardMaterial;
        if (mat && mat.emissive) mat.emissiveIntensity = on ? 1.6 : 0.05;
      }
    });
  }
  setLedBrightness(value: number) {
    const scale = Math.max(0, Math.min(1, value));
    this.root.traverse((object) => {
      const light = object as THREE.PointLight;
      if (light.isLight && light.userData.isLed) light.intensity = (light.userData.baseIntensity as number ?? 1.25) * scale;
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && mesh.userData.isLed) {
        const material = mesh.material as THREE.MeshStandardMaterial;
        if (material.emissive) material.emissiveIntensity = 0.6 + 0.3 * scale;
      }
    });
  }

  // ─── Util publik (dimensi, pin AR, foto, XR) ───
  setPaused(v: boolean) { this.paused = v; if (!v) this.invalidate(4); }
  /** Panel/door/side kabinet dibuat transparan otomatis saat Mode Produksi (rangka terlihat). */
  setSkinOpacity(v: number | null) {
    if (v === null) {
      for (const e of this.built.values()) {
        setGroupOpacity(e.group, null, false);
        if (this.xray) setGroupOpacity(e.group, 0.28, true);
      }
      this.applyViewVisibility();
    } else {
      for (const e of this.built.values()) setGroupOpacity(e.group, v, false);
    }
  }
  /** Overlay rangka hollow (mm, mengikuti root ber-skala 0.001). */
  setFrameOverlay(group: THREE.Group | null) {
    if (this.frameGroup) {
      this.root.remove(this.frameGroup);
      if (group !== this.frameGroup) restoreProductionView(this.frameGroup);
    }
    this.frameGroup = group;
    if (group) this.root.add(group);
    this.invalidate(2);
  }
  /** Adegan kernel V2 (FroyekSceneV2) di root viewport utama; group berskala 1000 agar satuan meter pas dengan root mm. */
  setKernelScene(group: THREE.Group | null) {
    if (this.kernelGroup) this.root.remove(this.kernelGroup);
    this.kernelGroup = group;
    if (group) { group.scale.setScalar(1000); this.root.add(group); this.root.updateMatrixWorld(true); }
  }
  /** Kulit kabinet (bounding box mm + warna pintu) untuk overlay ACP transparan. */
  getSkins(): { itemId: string; center: [number, number, number]; size: [number, number, number]; color: string; rotationY: number }[] {
    const out: { itemId: string; center: [number, number, number]; size: [number, number, number]; color: string; rotationY: number }[] = [];
    for (const e of this.built.values()) {
      if (!e.group.visible) continue;
      const box = new THREE.Box3().setFromObject(e.group);
      if (box.isEmpty()) continue;
      const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
      out.push({ itemId: e.item.id, center: [c.x / S, c.y / S, c.z / S], size: [sz.x / S, sz.y / S, sz.z / S], color: e.item.materials.doorColor, rotationY: e.item.rotationY });
    }
    return out;
  }
  frameOverlayBounds(): { center: THREE.Vector3; size: number } {
    const box = new THREE.Box3();
    for (const e of this.built.values()) box.expandByObject(e.group);
    if (box.isEmpty()) return { center: new THREE.Vector3(0, 1, 0), size: 4 };
    const c = box.getCenter(new THREE.Vector3()); const sz = box.getSize(new THREE.Vector3()).length();
    return { center: c, size: Math.max(1.2, sz) };
  }
  fitCameraToObject(center: THREE.Vector3, size: number) {
    const dir = new THREE.Vector3(0.75, 0.55, 1).normalize();
    gsap.to(this.camP.position, { x: center.x + dir.x * size, y: center.y + dir.y * size, z: center.z + dir.z * size, duration: 0.5, ease: 'power2.out' });
    gsap.to(this.controls.target, { x: center.x, y: Math.max(0.6, center.y), z: center.z, duration: 0.5, ease: 'power2.out' });
  }
  /** Kamera mengisi kanvas yang tersisa setelah panel mobile menyusut. */
  frameToCanvas() {
    this.resize();
    if (this.viewMode !== 'perspective' && this.viewMode !== 'iso') {
      this.setViewMode(this.viewMode, this.topSub);
      return;
    }
    const b = this.frameOverlayBounds();
    const vFov = THREE.MathUtils.degToRad(this.camP.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(0.2, this.aspect));
    const radius = Math.max(0.6, b.size * 0.5);
    const dist = Math.max(radius / Math.tan(vFov / 2), radius / Math.tan(hFov / 2)) * 1.25;
    this.fitCameraToObject(b.center, dist);
  }
  setTransparent(v: boolean) { this.transparentBg = v; this.setBackground(this.uiTheme); this.renderer.setClearAlpha(v ? 0 : 1); }
  getRoomCenterM() { const c = roomCenter(this.walls); return { x: c.x * S, z: c.z * S }; }
  getBuilt() { return [...this.built.entries()].map(([id, e]) => ({ id, group: e.group, item: e.item })); }
  commitTransform(id: string, pos: V3, rotY: number) { this.cb.onTransformEnd?.(id, pos, rotY); }
  renderOnce() { this.renderer.render(this.scene, this.camera); }
  private roomVisible = true;
  setRoomVisible(v: boolean) { this.roomVisible = v; if (this.roomGroup) this.roomGroup.visible = v; }
  setCabinetVisible(v: boolean, keepFixturesInProduction = false) {
    this.cabinetsHidden = !v;
    this.keepFixturesInProduction = keepFixturesInProduction;
    this.applyViewVisibility();
    this.peopleGroup.visible = v && this.showPeople && (this.viewMode === 'perspective' || this.viewMode === 'iso');
    for (const entry of this.built.values()) entry.group.visible = v;
    this.invalidate(2);
  }
  setManualCamera(pos: THREE.Vector3, quat: THREE.Quaternion, fovDeg: number) {
    this.manualCamera = true; this.camera = this.camP;
    this.camP.position.copy(pos); this.camP.quaternion.copy(quat); this.camP.fov = fovDeg; this.camP.updateProjectionMatrix(); this.camP.updateMatrixWorld(true);
  }
  faceArchitectureWall(start: { x: number; z: number }, end: { x: number; z: number }) {
    const mx = (start.x + end.x) * 0.5 * S;
    const mz = (start.z + end.z) * 0.5 * S;
    const dx = end.x - start.x;
    const dz = end.z - start.z;
    const length = Math.hypot(dx, dz) || 1;
    this.camera = this.camP;
    this.controls.object = this.camP;
    this.transform.camera = this.camP;
    const nx = -dz / length;
    const nz = dx / length;
    const fromCenter = { x: mx - this.archCenterM.x, z: mz - this.archCenterM.z };
    const sign = nx * fromCenter.x + nz * fromCenter.z >= 0 ? 1 : -1;
    this.camP.position.set(mx + nx * sign * 12, 2.5, mz + nz * sign * 12);
    this.camP.lookAt(mx, 1.4, mz);
    this.camP.updateProjectionMatrix();
    this.camP.updateMatrixWorld(true);
    this.controls.target.set(mx, 1.4, mz);
    this.controls.update();
    this.camP.updateMatrixWorld(true);
    this.invalidate(6);
  }
  faceArchitectureOpening(point: { x: number; y: number; z: number }, id: string): boolean {
    const center = new THREE.Vector3(this.archCenterM.x, point.y, this.archCenterM.z);
    const target = new THREE.Vector3(point.x, point.y, point.z);
    const directions = [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4, Math.PI, (5 * Math.PI) / 4, (3 * Math.PI) / 2, (7 * Math.PI) / 4];
    for (const angle of directions) {
      const direction = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
      this.camera = this.camP;
      this.controls.object = this.camP;
      this.transform.camera = this.camP;
      this.camP.position.copy(target).addScaledVector(direction, 12);
      this.camP.lookAt(target);
      this.camP.updateProjectionMatrix();
      this.camP.updateMatrixWorld(true);
      this.controls.target.copy(target);
      this.controls.update();
      const screen = this.architectureWorldScreenPoint(point);
      if (screen && this.raycastArch(screen.x, screen.y)?.id === id) return true;
    }
    this.camP.position.set(center.x + 12, 2.5, center.z + 12);
    this.camP.lookAt(target);
    this.camP.updateMatrixWorld(true);
    return false;
  }
  faceArchitectureObject(point: { x: number; y: number; z: number }, id: string): boolean {
    const target = new THREE.Vector3(point.x, point.y, point.z);
    for (let index = 0; index < 16; index += 1) {
      const angle = (index / 16) * Math.PI * 2;
      this.camera = this.camP;
      this.controls.object = this.camP;
      this.transform.camera = this.camP;
      this.camP.position.set(target.x + Math.cos(angle) * 12, target.y + 8, target.z + Math.sin(angle) * 12);
      this.camP.lookAt(target);
      this.camP.updateProjectionMatrix();
      this.camP.updateMatrixWorld(true);
      this.controls.target.copy(target);
      this.controls.update();
      const screen = this.architectureWorldScreenPoint(point);
      if (screen && this.raycastArch(screen.x, screen.y)?.id === id) return true;
    }
    return false;
  }
  architectureWorldScreenPoint(point: { x: number; y: number; z: number }): { x: number; y: number } | null {
    this.root.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector3(point.x, point.y, point.z).project(this.camera);
    const x = rect.left + (ndc.x + 1) * rect.width / 2;
    const y = rect.top + (1 - ndc.y) * rect.height / 2;
    return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom ? { x, y } : null;
  }
  clearManualCamera() { this.manualCamera = false; }
  raycastFloor(clientX: number, clientY: number): THREE.Vector3 | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.raycaster.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), this.camera);
    const p = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.floorPlane, p) ? p : null;
  }
  pickWithRay(origin: THREE.Vector3, dir: THREE.Vector3): { id: string; group: THREE.Group; point: THREE.Vector3 } | null {
    this.raycaster.set(origin, dir.clone().normalize());
    const groups = [...this.built.values()].filter((e) => e.group.visible).map((e) => e.group);
    const hits = this.raycaster.intersectObjects(groups, true);
    for (const h of hits) { const id = h.object.userData.itemId as string | undefined; if (id) { const e = this.built.get(id); if (e) return { id, group: e.group, point: h.point }; } }
    return null;
  }
  setSunEstimate(dir: THREE.Vector3, color: THREE.Color, intensity: number) {
    const c = this.dirLight.target.position;
    this.dirLight.position.copy(c).add(dir.clone().normalize().multiplyScalar(10));
    this.dirLight.color.copy(color); this.dirLight.intensity = Math.max(0.3, Math.min(3.2, intensity)) * Math.PI * 0.6;
  }
  resetSun() { this.dirLight.color.set(0xfff3e0); this.setBrightness(this.brightnessVal); }
  setShadowEnabled(v: boolean) { this.dirLight.castShadow = v; }

  /** Overlay dimensi: garis ekstensi + garis dimensi + panah + label. Satuan mm (root ter-skala). */
  setDimensionOverlay(lines: { a: V3; b: V3; off: V3; label: string; itemId?: string; warn?: boolean }[], dark: boolean) {
    for (const c of [...this.dimOverlay.children]) { this.dimOverlay.remove(c); this.disposeObject(c); }
    if (!lines.length) return;
    const norm: number[] = [], warn: number[] = [];
    const push = (arr: number[], p: THREE.Vector3, q: THREE.Vector3) => arr.push(p.x, p.y, p.z, q.x, q.y, q.z);
    for (const l of lines) {
      const arr = l.warn ? warn : norm;
      const a = new THREE.Vector3(l.a.x, l.a.y, l.a.z), b = new THREE.Vector3(l.b.x, l.b.y, l.b.z), off = new THREE.Vector3(l.off.x, l.off.y, l.off.z);
      const a2 = a.clone().add(off), b2 = b.clone().add(off);
      if (off.lengthSq() > 1) { push(arr, a, a2.clone().add(off.clone().normalize().multiplyScalar(40))); push(arr, b, b2.clone().add(off.clone().normalize().multiplyScalar(40))); }
      push(arr, a2, b2);
      const d = b2.clone().sub(a2); const len = d.length(); if (len < 1) continue; d.normalize();
      const up = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      const p1 = new THREE.Vector3().crossVectors(d, up).normalize(), p2 = new THREE.Vector3().crossVectors(d, p1).normalize();
      const wing = Math.min(70, len * 0.25);
      for (const [tip, dir] of [[a2, d], [b2, d.clone().negate()]] as [THREE.Vector3, THREE.Vector3][]) {
        for (const pp of [p1, p2]) for (const sg of [-1, 1]) push(arr, tip, tip.clone().add(dir.clone().multiplyScalar(wing)).add(pp.clone().multiplyScalar(sg * wing * 0.35)));
      }
    }
    const mk = (arr: number[], color: number) => {
      if (!arr.length) return;
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      const ls = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true })); ls.renderOrder = 996; this.dimOverlay.add(ls);
    };
    mk(norm, dark ? 0xE5E7EB : 0x111827); mk(warn, 0xF59E0B);
  }

  /** Penanda titik A/B kalibrasi AR di desain. */
  setPinMarkers(a: V3 | null, b: V3 | null) {
    for (const c of [...this.pinGroup.children]) { this.pinGroup.remove(c); this.disposeObject(c); }
    for (const [p, name, color] of [[a, 'Titik A', '#1B9D6B'], [b, 'Titik B', '#2563EB']] as [V3 | null, string, string][]) {
      if (!p) continue;
      const m = new THREE.Mesh(new THREE.ConeGeometry(30, 110, 16), new THREE.MeshBasicMaterial({ color, depthTest: false })); m.rotation.x = Math.PI; m.position.set(p.x, p.y + 55, p.z); m.renderOrder = 995; this.pinGroup.add(m);
      const l = makeLabel(name, color); l.position.set(p.x, p.y + 220, p.z); this.pinGroup.add(l);
    }
  }

  // ─── WebXR ───
  addXRHook(h: (t: number, frame: any) => void) { this.xrHooks.add(h); return () => { this.xrHooks.delete(h); }; }
  addXRAfter(h: () => void) { this.xrAfter.add(h); return () => { this.xrAfter.delete(h); }; }
  addXREnd(h: () => void) { this.xrEnd.add(h); return () => { this.xrEnd.delete(h); }; }
  private xrFrame = (time: number, frame: any) => {
    if (this.disposed) return;
    if (this.peopleGroup.visible && this.personUpdates.length) { const t = this.clock.getElapsedTime(); for (const u of this.personUpdates) u(t); }
    for (const h of this.xrHooks) h(time, frame);
    this.renderer.render(this.scene, this.camera);
    for (const h of this.xrAfter) h();
  };
  async beginXR(session: any, mode: 'ar' | 'vr') {
    if (this.xrSession) return;
    this.setViewMode('perspective', this.topSub);
    cancelAnimationFrame(this.rafId);
    this.xrPrev = { bg: this.scene.background as THREE.Color | THREE.Texture | null, grid: this.grid.visible, room: this.roomGroup?.visible ?? true, people: this.peopleGroup.visible };
    this.renderer.xr.enabled = true;
    this.renderer.xr.setReferenceSpaceType(mode === 'ar' ? 'local' : 'local-floor');
    await this.renderer.xr.setSession(session);
    this.xrSession = session;
    if (mode === 'ar') { this.transparentBg = true; this.scene.background = null; this.grid.visible = false; if (this.roomGroup) this.roomGroup.visible = false; this.peopleGroup.visible = false; this.renderer.setClearAlpha(0); }
    if (mode === 'vr') { this.scene.add(this.xrRig); this.xrRig.add(this.camP); }
    session.addEventListener('end', () => this.finishXR());
    this.renderer.setAnimationLoop(this.xrFrame);
  }
  endXRSession() { try { this.xrSession?.end(); } catch { this.finishXR(); } }
  private finishXR() {
    if (!this.xrSession) return;
    this.xrSession = null;
    this.renderer.setAnimationLoop(null);
    this.renderer.xr.enabled = false;
    if (this.xrRig.parent) { this.xrRig.remove(this.camP); this.scene.remove(this.xrRig); this.xrRig.position.set(0, 0, 0); this.xrRig.rotation.set(0, 0, 0); this.xrRig.scale.set(1, 1, 1); }
    const p = this.xrPrev;
    this.transparentBg = false;
    if (p) { this.scene.background = p.bg; this.grid.visible = p.grid; if (this.roomGroup) this.roomGroup.visible = p.room; this.peopleGroup.visible = p.people; }
    this.root.position.set(0, 0, 0); this.root.rotation.set(0, 0, 0); this.root.scale.setScalar(S); this.root.visible = true;
    this.renderer.setClearAlpha(1);
    this.resetSun();
    const c = roomCenter(this.walls);
    this.camP.fov = 45; this.camP.position.set(c.x * S + 3.2, 2.4, c.z * S + 4.2); this.camP.quaternion.identity(); this.camP.updateProjectionMatrix();
    this.controls.target.set(c.x * S, 0.9, c.z * S);
    this.resize();
    for (const h of this.xrEnd) h();
    this.loop();
  }

  // ─── Arsitektur Rumah 3D ───
  setInteriorRoomVisible(visible: boolean) {
    this.roomVisible = visible;
    if (this.roomGroup) this.roomGroup.visible = visible;
    this.ctGroup.visible = visible;
  }

  syncArchitecture(
    sceneData: HouseSceneV1 | null,
    opts: {
      activeLevel?: number;
      roofMode?: 'solid' | 'xray' | 'hidden';
      openIds?: string[];
      openFurnitureIds?: string[];
      selectedIds?: string[];
      soloActiveLevel?: boolean;
      sectionCut?: { enabled: boolean; axis: 'y' | 'x' | 'z'; offsetM: number };
      lightingPreset?: LightingPresetId;
    } = {},
  ) {
    this.frontWallScene = sceneData;
    if (!sceneData) {
      this.disposeMep();
      this.restoreFrontWallVisibility();
      this.frontWallsHidden = false;
      this.archActive = false;
      this.archKey = '';
      if (this.builtArch) {
        this.archGroup.remove(this.builtArch.group);
        this.builtArch.dispose();
        this.builtArch = null;
      }
      this.setInteriorRoomVisible(true);
      this.setBackground(this.uiTheme, this.settings?.appearance?.canvasColor);
      this.requestShadowUpdate();
      return;
    }

    this.archActive = true;
    this.archRoadDir = sceneData.site.roadDirection ?? 0;
    this.setInteriorRoomVisible(false);
    if (opts.lightingPreset) this.lightingPreset = opts.lightingPreset;
    this.archLastSectionCut = opts.sectionCut;
    const hideCeilings = this.viewMode === 'top' || opts.roofMode === 'hidden' || Boolean(opts.soloActiveLevel);

    const key = buildArchitectureSyncKey(sceneData, opts, hideCeilings, this.lightingPreset);
    if (key === this.archKey) {
      this.updateArchitectureSectionCut(opts.sectionCut);
      this.archHighlights.sync(this.archGroup, this.archSelectedIds, this.archHoverId);
      return;
    }
    const baseKey = buildArchitectureSyncKey(sceneData, { ...opts, openFurnitureIds: [] }, hideCeilings, this.lightingPreset);
    if (this.builtArch && baseKey === this.archBaseKey) {
      // Hanya status buka/tutup kabinet berubah → animasikan daun pintu (GSAP), tanpa rebuild.
      this.archKey = key;
      this.animateCabinetDoors(opts.openFurnitureIds ?? [], 0.38);
      this.updateArchitectureSectionCut(opts.sectionCut);
      this.archHighlights.sync(this.archGroup, this.archSelectedIds, this.archHoverId);
      return;
    }
    const isFirst = !this.builtArch;
    this.archKey = key;

    if (this.builtArch) {
      this.disposeStructural();
      this.disposeMep();
      this.restoreFrontWallVisibility();
      this.archGroup.remove(this.builtArch.group);
      this.builtArch.dispose();
      this.builtArch = null;
    }

    const fp0 = sceneData.levels[0]?.footprint ?? [];
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of fp0) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    const estCenter = {
      x: Number.isFinite(minX) ? (minX + maxX) / 2 : 0,
      z: Number.isFinite(minZ) ? (minZ + maxZ) / 2 : 0,
    };

    this.root.updateMatrixWorld(true);
    const localPlanes = opts.sectionCut?.enabled
      ? [computeSectionPlane(opts.sectionCut.axis, opts.sectionCut.offsetM, estCenter)]
      : [];
    const planes = clippingPlanesInWorld(localPlanes, this.root.matrixWorld);
    this.archClipPlanes = planes;

    const built = buildHouseArchitectureGroup(sceneData, {
      activeLevel: opts.activeLevel,
      roofMode: opts.roofMode ?? 'solid',
      openIds: opts.openIds ?? [],
      openFurnitureIds: opts.openFurnitureIds ?? [],
      selectedIds: opts.selectedIds ?? [],
      soloActiveLevel: opts.soloActiveLevel,
      hideCeilings,
      clippingPlanes: planes,
      showFurniture: true,
      lightingPreset: this.lightingPreset,
    });
    this.builtArch = built;
    this.archBaseKey = baseKey;
    this.archCenterM = { x: built.centerMm.x * S, z: built.centerMm.z * S };
    this.archRadiusM = built.radiusMm * S;
    this.archGroup.add(built.group);
    this.applyFrontWallVisibility(sceneData, this.frontWallsHidden);
    this.archHighlights.sync(this.archGroup, this.archSelectedIds, this.archHoverId);
    this.animateCabinetDoors(opts.openFurnitureIds ?? [], 0);
    this.applyArchLighting();
    if (isFirst) this.fitArchitectureCamera();
    this.requestShadowUpdate();
  }

  /** GSAP: geser daun pintu sliding ke posisi terbuka/tertutup, putar daun ayun. Satuan mm lokal. */
  private animateCabinetDoors(openIds: string[], duration: number) {
    const openSet = new Set(openIds);
    this.archGroup.traverse((o) => {
      const ud = o.userData as Record<string, unknown> | undefined;
      if (!ud) return;
      if (ud.tag === 'door-sliding') {
        const targetX = openSet.has(ud.furnitureId as string) ? (ud.openX as number) : (ud.closedX as number);
        if (duration <= 0) {
          o.position.x = targetX;
        } else {
          gsap.killTweensOf(o.position);
          gsap.to(o.position, { x: targetX, duration: 0.38, ease: 'power2.out', onUpdate: () => this.invalidate(3) });
        }
      } else if (ud.tag === 'door-swing' && o.parent) {
        const target = openSet.has(ud.furnitureId as string) ? (ud.openAngle as number) : 0;
        const pivot = o.parent;
        if (duration <= 0) {
          pivot.rotation.y = target;
        } else {
          gsap.killTweensOf(pivot.rotation);
          gsap.to(pivot.rotation, { y: target, duration: 0.38, ease: 'power2.out', onUpdate: () => this.invalidate(3) });
        }
      }
    });
  }

  updateArchitectureSectionCut(sectionCut?: { enabled: boolean; axis: 'y' | 'x' | 'z'; offsetM: number }) {
    this.archLastSectionCut = sectionCut ?? this.archLastSectionCut;
    if (!this.builtArch) return;
    const sc = this.archLastSectionCut;
    const localPlanes = sc?.enabled ? [computeSectionPlane(sc.axis, sc.offsetM, this.archCenterM)] : [];
    this.root.updateMatrixWorld(true);
    const planes = clippingPlanesInWorld(localPlanes, this.root.matrixWorld);
    this.builtArch.updateClippingPlanes(planes);
    this.archClipPlanes = planes;
    this.updateStructuralClipping(planes);
    this.updateMepClipping(planes);
    this.archHighlights.sync(this.archGroup, this.archSelectedIds, this.archHoverId);
    this.requestShadowUpdate();
  }

  fitArchitectureCamera(animate = false) {
    this.walkthroughActive = false;
    this.walkKeys.clear();
    this.controls.enabled = true;
    gsap.killTweensOf(this.camP.position);
    gsap.killTweensOf(this.controls.target);
    const cx = this.archCenterM.x;
    const cz = this.archCenterM.z;
    const d = Math.max(12.2, this.archRadiusM * 1.82);
    const destPos = { x: cx - d * 0.72, y: d * 0.56, z: cz - d * 1.05 };
    const destTgt = { x: cx, y: 1.5, z: cz };
    if (animate && this.viewMode === 'perspective') {
      gsap.to(this.camP.position, { ...destPos, duration: 0.52, ease: 'power2.inOut', onUpdate: () => this.invalidate(3) });
      gsap.to(this.controls.target, { ...destTgt, duration: 0.52, ease: 'power2.inOut', onUpdate: () => this.invalidate(3) });
    } else {
      this.camP.position.set(destPos.x, destPos.y, destPos.z);
      this.controls.target.set(destTgt.x, destTgt.y, destTgt.z);
      this.controls.update();
    }
    if (this.viewMode !== 'perspective') {
      this.orthoHalf = Math.max(5.5, this.archRadiusM * 0.95);
      this.setOrthoAspect(this.aspect);
      this.camO.position.set(cx, 35, cz);
      this.controls.target.set(cx, 0, cz);
      this.controls.update();
    }
    this.invalidate(6);
  }

  /** Mode Walkthrough Sudut Pandang Manusia (tinggi mata 1,62 m) dengan transisi halus */
  setWalkthroughMode(enabled: boolean, levelElevationM = 0) {
    this.walkthroughActive = enabled;
    this.walkKeys.clear();
    gsap.killTweensOf(this.camP.position);
    gsap.killTweensOf(this.controls.target);
    if (!enabled) {
      this.camP.fov = 45;
      this.camP.updateProjectionMatrix();
      this.controls.enabled = true;
      this.fitArchitectureCamera(true);
      return;
    }
    this.viewMode = 'perspective';
    this.camera = this.camP;
    this.camP.fov = 62;
    this.camP.updateProjectionMatrix();
    this.controls.enabled = false;
    const eyeY = levelElevationM + 1.62;
    const startX = this.archCenterM.x - Math.min(1.4, this.archRadiusM * 0.16);
    const startZ = this.archCenterM.z - Math.min(2.6, this.archRadiusM * 0.32);
    this.walkYaw = 0; // menghadap +Z (masuk ke dalam ruang utama)
    this.walkPitch = -0.03;
    const lookX = startX + Math.sin(this.walkYaw) * Math.cos(this.walkPitch) * 3;
    const lookY = eyeY + Math.sin(this.walkPitch) * 3;
    const lookZ = startZ + Math.cos(this.walkYaw) * Math.cos(this.walkPitch) * 3;
    gsap.to(this.camP.position, {
      x: startX,
      y: eyeY,
      z: startZ,
      duration: 0.55,
      ease: 'power2.inOut',
      onUpdate: () => {
        this.camP.lookAt(lookX, lookY, lookZ);
        this.invalidate(4);
      },
      onComplete: () => {
        this.camP.lookAt(lookX, lookY, lookZ);
        this.invalidate(4);
      },
    });
  }

  isWalkthroughActive(): boolean {
    return this.walkthroughActive;
  }

  lookWalkthrough(deltaYawRad: number, deltaPitchRad: number) {
    if (!this.walkthroughActive) return;
    this.walkYaw -= deltaYawRad;
    this.walkPitch = Math.max(-1.05, Math.min(1.05, this.walkPitch - deltaPitchRad));
    const p = this.camP.position;
    this.camP.lookAt(
      p.x + Math.sin(this.walkYaw) * Math.cos(this.walkPitch) * 3,
      p.y + Math.sin(this.walkPitch) * 3,
      p.z + Math.cos(this.walkYaw) * Math.cos(this.walkPitch) * 3,
    );
    this.invalidate(4);
  }

  moveWalkthrough(forwardM: number, strafeM: number, elevationOverrideM?: number) {
    if (!this.walkthroughActive) return;
    const fx = Math.sin(this.walkYaw);
    const fz = Math.cos(this.walkYaw);
    const rx = -fz;
    const rz = fx;
    this.camP.position.x += fx * forwardM + rx * strafeM;
    this.camP.position.z += fz * forwardM + rz * strafeM;
    if (elevationOverrideM !== undefined) {
      this.camP.position.y = elevationOverrideM + 1.62;
    }
    this.lookWalkthrough(0, 0);
  }

  getCameraAzimuthDeg(): number {
    if (this.walkthroughActive) {
      return Math.round(((this.walkYaw * 180) / Math.PI) % 360);
    }
    const dx = this.camera.position.x - this.controls.target.x;
    const dz = this.camera.position.z - this.controls.target.z;
    return Math.round((Math.atan2(dx, -dz) * 180) / Math.PI);
  }

  raycastArch(clientX: number, clientY: number): { id: string; kind: string; label: string; pointM: { x: number; y: number; z: number } } | null {
    return this.withPickCamera(() => {
      this.raycaster.setFromCamera(this.ndc(clientX, clientY), this.camera);
      const hits = this.raycaster.intersectObjects([this.archGroup], true);
      const h = filterArchHits(hits, { clippingPlanes: this.archClipPlanes })[0];
      return h ? { id: h.id, kind: h.kind, label: h.label, pointM: { x: h.point.x, y: h.point.y, z: h.point.z } } : null;
    });
  }
  raycastArchHits(clientX: number, clientY: number): ArchPickHit[] {
    return this.withPickCamera(() => {
      this.raycaster.setFromCamera(this.ndc(clientX, clientY), this.camera);
      return filterArchHits(this.raycaster.intersectObjects([this.archGroup], true), { clippingPlanes: this.archClipPlanes });
    });
  }

  architectureScreenPoint(id: string): { x: number; y: number } | null {
    this.root.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    const rect = this.renderer.domElement.getBoundingClientRect();
    let found: { x: number; y: number } | null = null;
    const project = (point: THREE.Vector3) => {
      const ndc = point.clone().project(this.camera);
      return { x: rect.left + (ndc.x + 1) * rect.width / 2, y: rect.top + (1 - ndc.y) * rect.height / 2 };
    };
    const tryBounds = (object: THREE.Object3D) => {
      const bounds = new THREE.Box3().setFromObject(object);
      if (bounds.isEmpty()) return;
      const min = bounds.min, max = bounds.max;
      const candidates = [
        bounds.getCenter(new THREE.Vector3()),
        new THREE.Vector3(min.x, (min.y + max.y) / 2, (min.z + max.z) / 2),
        new THREE.Vector3(max.x, (min.y + max.y) / 2, (min.z + max.z) / 2),
        new THREE.Vector3((min.x + max.x) / 2, min.y, (min.z + max.z) / 2),
        new THREE.Vector3((min.x + max.x) / 2, max.y, (min.z + max.z) / 2),
        new THREE.Vector3((min.x + max.x) / 2, (min.y + max.y) / 2, min.z),
        new THREE.Vector3((min.x + max.x) / 2, (min.y + max.y) / 2, max.z),
      ];
      for (const candidate of candidates) {
        const screen = project(candidate);
        if (screen.x < rect.left || screen.x > rect.right || screen.y < rect.top || screen.y > rect.bottom) continue;
        found = screen;
        return;
      }
    };
    this.archGroup.traverse((object) => {
      let visible = true;
      for (let node: THREE.Object3D | null = object; node; node = node.parent) if (!node.visible) { visible = false; break; }
      if (!found && visible && object.userData.archId === id && (object as THREE.Mesh).isMesh) tryBounds(object);
    });
    return found;
  }

  raycastArchPlaneM(clientX: number, clientY: number, elevationM = 0): { x: number; z: number } | null {
    return this.withPickCamera(() => {
      this.raycaster.setFromCamera(this.ndc(clientX, clientY), this.camera);
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -elevationM);
      const out = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(plane, out)) {
        return { x: Math.round(out.x * 10) / 10, z: Math.round(out.z * 10) / 10 };
      }
      return null;
    });
  }

  // ─── Export ───
  screenshot(type: 'png' | 'jpg' = 'png'): string {
    this.renderer.render(this.scene, this.camera);
    return type === 'png' ? this.renderer.domElement.toDataURL('image/png') : this.renderer.domElement.toDataURL('image/jpeg', 0.92);
  }

  /** Ekspor PNG Resolusi Tinggi (2x / hingga 3840px) bersih tanpa HUD */
  screenshotHD(scale = 2): string {
    const prevSize = this.renderer.getSize(new THREE.Vector2());
    const prevDpr = this.renderer.getPixelRatio();
    const prevGrid = this.grid.visible;
    const targetW = Math.min(3840, Math.max(1920, Math.round(prevSize.x * scale)));
    const targetH = Math.max(1080, Math.round((targetW / Math.max(0.4, this.aspect))));
    try {
      this.grid.visible = false;
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(targetW, targetH, false);
      this.renderer.shadowMap.needsUpdate = true;
      this.renderer.render(this.scene, this.camera);
      return this.renderer.domElement.toDataURL('image/png');
    } finally {
      this.grid.visible = prevGrid;
      this.renderer.setPixelRatio(prevDpr);
      this.renderer.setSize(prevSize.x, prevSize.y, false);
      this.renderer.render(this.scene, this.camera);
    }
  }
  exportGLB(): Promise<ArrayBuffer> {
    if (this.archGroup.children.length) {
      const prepared = prepareSceneForGlbExport(this.archGroup, S);
      return exportSceneGlb(prepared);
    }
    const tmp = new THREE.Group();
    for (const e of this.built.values()) tmp.add(e.group.clone(true));
    tmp.add(this.ctGroup.clone(true));
    tmp.scale.setScalar(S);
    tmp.updateMatrixWorld(true);
    return exportSceneGlb(tmp);
  }
  exportOBJ(): string {
    const exporter = new OBJExporter();
    const tmp = new THREE.Group();
    if (this.archGroup.children.length) tmp.add(this.archGroup.clone(true));
    for (const e of this.built.values()) tmp.add(e.group.clone(true));
    tmp.add(this.ctGroup.clone(true));
    tmp.scale.setScalar(S); tmp.updateMatrixWorld(true);
    const txt = exporter.parse(tmp);
    return `# 3D Intero export (unit: meter)\n${txt}`;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    try { cancelAnimationFrame(this.rafId); } catch { /* abaikan */ }
    try { window.removeEventListener('keydown', this.onKey); window.removeEventListener('keyup', this.onKey); } catch { /* abaikan */ }
    try { for (const [id, e] of this.built) this.disposeEntry(id, e); } catch { /* abaikan */ }
    try { this.builtArch?.dispose(); } catch { /* abaikan */ }
    try { this.envRT?.dispose(); this.envRT = null; this.scene.environment = null; } catch { /* abaikan */ }
    try {
      if (this.roomGroup) this.disposeObject(this.roomGroup);
      this.disposeObject(this.ctGroup);
      this.disposeObject(this.peopleGroup);
      this.disposeObject(this.measureGroup);
      this.disposeObject(this.dimGroup);
      this.disposeObject(this.previewGroup);
      this.disposeObject(this.dimOverlay);
      this.disposeObject(this.pinGroup);
      this.disposeObject(this.grid);
      for (const h of this.selHelpers.values()) h.dispose();
      this.selHelpers.clear();
      this.dirLight.shadow.map?.dispose();
    } catch { /* abaikan */ }
    try { this.renderer.setAnimationLoop(null); } catch { /* abaikan */ }
    try { this.anim.dispose(); } catch { /* abaikan */ }
    try { this.transform.dispose(); } catch { /* abaikan */ }
    try { this.controls.dispose(); } catch { /* abaikan */ }
    try { this.sharedCache.dispose(); } catch { /* abaikan */ }
    try { this.renderer.dispose(); } catch { /* abaikan */ }
  }
}
