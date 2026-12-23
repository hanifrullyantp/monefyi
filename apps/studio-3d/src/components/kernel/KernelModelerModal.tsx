import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  ArrowUp,
  Code2,
  Download,
  Eye,
  EyeOff,
  FileDown,
  FileImage,
  FileJson,
  FileUp,
  Lightbulb,
  MousePointer2,
  Pencil,
  RotateCcw,
  Scissors,
  Undo2,
  X,
} from 'lucide-react';
import { useStore } from '../../store';
import {
  applyTriplanarPbr,
  buildWorkingDrawing,
  collectSnapTargets,
  compileSceneV2,
  compiledFromMesh,
  createViewportState,
  diagnoseSceneV2,
  diffSceneV2,
  formatLength,
  meshToBufferGeometry,
  meshVolume,
  parseFroyekDsl,
  parseSceneV2,
  reduceViewport,
  sceneFromSketchSolid,
  sectionToClippingPlane,
  serializeFroyekDsl,
  serializeSceneV2,
  workingDrawingToDxf,
  type DrawingOptions,
  type FroyekSceneV2,
  type SectionAxis,
  type ViewportAction,
  type ViewportState,
  type ViewportTool,
  type WorkingDrawing,
  type WorkingDrawingView,
} from '../../kernel';
import { createKernelGtaoPipeline, type KernelGtaoPipeline } from '../../three/kernelGtao';

interface ThreeRig {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  solid: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  profileLine: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  snapDot: THREE.Mesh;
  pipeline: KernelGtaoPipeline | null;
  canvas: HTMLCanvasElement;
}

const TOOL_META: Record<ViewportTool, { label: string; hint: string }> = {
  select: {
    label: 'Pilih',
    hint: 'Seret kiri untuk memutar kamera · roda untuk zoom',
  },
  sketch: {
    label: 'Sketsa',
    hint: 'Klik untuk titik sudut · kanan untuk memutar · klik dua kali / Tutup Profil untuk selesai',
  },
  pushpull: {
    label: 'Push/Pull',
    hint: 'Ketik jarak di VCB (mis. 240cm atau 2.4) lalu Enter',
  },
  section: {
    label: 'Section Cut',
    hint: 'Pilih sumbu, nyalakan Section Cut, lalu geser posisi bidang potong',
  },
};

const SAMPLE_DSL = `# FroyekDSL (.f3d) — satu perintah per baris
scene Sketsa Baru
material beton color=#9aa3ab roughness=0.9 metalness=0 texture=concrete
box balok-1 at=0,0.5,0 size=1,1,1 material=beton
`;

export function KernelModelerModal() {
  const open = useStore((s) => s.showKernelModeler);
  return open ? <KernelModelerInner /> : null;
}

function KernelModelerInner() {
  const close = useCallback(() => useStore.getState().ui({ showKernelModeler: false }), []);
  const [vp, setVp] = useState<ViewportState>(() => createViewportState());
  const vpRef = useRef(vp);
  const snapTargets = useMemo(() => (vp.mesh ? collectSnapTargets(vp.mesh) : []), [vp.mesh]);
  const snapRef = useRef(snapTargets);
  snapRef.current = snapTargets;

  const [sectionOn, setSectionOn] = useState(false);
  const [gtaoOn, setGtaoOn] = useState(true);
  const [drawingOpen, setDrawingOpen] = useState(false);
  const [drawingView, setDrawingView] = useState<WorkingDrawingView>('denah');
  const [drawingFormat, setDrawingFormat] = useState<'svg' | 'dxf'>('svg');
  const [drawingLight, setDrawingLight] = useState(true);
  const [webglError, setWebglError] = useState(false);
  const [loadedScene, setLoadedScene] = useState<FroyekSceneV2 | null>(null);
  const [ioMessage, setIoMessage] = useState<string | null>(null);
  const [dslOpen, setDslOpen] = useState(false);
  const [dslText, setDslText] = useState('');

  const mountRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const rigRef = useRef<ThreeRig | null>(null);

  const dispatch = useCallback((action: ViewportAction) => {
    const next = reduceViewport(vpRef.current, action, { snapTargets: snapRef.current });
    vpRef.current = next;
    setVp(next);
    return next;
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  useEffect(() => {
    const root = document.getElementById('root');
    document.body.classList.add('kernel-modeler-open');
    root?.setAttribute('inert', '');
    root?.setAttribute('aria-hidden', 'true');
    return () => {
      document.body.classList.remove('kernel-modeler-open');
      root?.removeAttribute('inert');
      root?.removeAttribute('aria-hidden');
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const mount = mountRef.current;
    if (!canvas || !mount) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    } catch {
      setWebglError(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.localClippingEnabled = true;
    renderer.shadowMap.enabled = true;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1220);
    const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 300);
    camera.position.set(5.5, 4.2, 6.5);

    const controls = new OrbitControls(camera, canvas);
    controls.target.set(0, 0.6, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.minDistance = 0.8;
    controls.maxDistance = 45;
    controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
    controls.update();

    scene.add(new THREE.HemisphereLight(0xffffff, 0x334155, 1.15));
    const key = new THREE.DirectionalLight(0xffffff, 2.3);
    key.position.set(6, 10, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    scene.add(key);
    scene.add(new THREE.AmbientLight(0xffffff, 0.22));
    const userLight = new THREE.PointLight(0xffe6bd, 500, 20);
    userLight.position.set(1.5, 3, 1.5);
    userLight.visible = false;
    scene.add(userLight);

    const grid = new THREE.GridHelper(20, 40, 0x3b82f6, 0x1e293b);
    grid.position.y = 0.001;
    const gridMat = grid.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = 0.55;
    scene.add(grid);

    const material = applyTriplanarPbr(
      new THREE.MeshStandardMaterial({
        color: 0xd8d2c7,
        roughness: 0.72,
        metalness: 0.03,
        side: THREE.DoubleSide,
      }),
      { texture: 'concrete' },
      { scale: 0.6, strength: 0.16 },
    );
    const solid = new THREE.Mesh(new THREE.BufferGeometry(), material);
    solid.visible = false;
    solid.castShadow = true;
    solid.receiveShadow = true;
    scene.add(solid);

    const profileLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0x38bdf8 }),
    );
    profileLine.visible = false;
    scene.add(profileLine);

    const snapDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
    );
    snapDot.visible = false;
    scene.add(snapDot);

    let pipeline: KernelGtaoPipeline | null = null;
    try {
      const rect = mount.getBoundingClientRect();
      pipeline = createKernelGtaoPipeline(renderer, scene, camera, {
        width: Math.max(1, rect.width),
        height: Math.max(1, rect.height),
      });
    } catch {
      pipeline = null;
    }

    const resize = () => {
      const rect = mount.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      pipeline?.resize(w, h);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    rigRef.current = { renderer, scene, camera, controls, solid, profileLine, snapDot, pipeline, canvas };
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      controls.update();
      if (pipeline) pipeline.render();
      else renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      solid.geometry.dispose();
      profileLine.geometry.dispose();
      snapDot.geometry.dispose();
      (snapDot.material as THREE.Material).dispose();
      material.dispose();
      pipeline?.dispose();
      renderer.dispose();
      rigRef.current = null;
    };
  }, []);

  useEffect(() => {
    const scene = loadedScene;
    const rig = rigRef.current;
    if (!scene || !rig) return;
    const previous = rig.scene.children.filter((child) => child.userData.kernelSceneLight);
    for (const light of previous) {
      rig.scene.remove(light);
      if (light instanceof THREE.SpotLight) light.target.removeFromParent();
    }
    const compiled = compileSceneV2(scene);
    for (const lightDef of compiled.lights) {
      const light = lightDef.type === 'spot'
        ? new THREE.SpotLight(new THREE.Color(lightDef.color), lightDef.intensity, lightDef.distance ?? 0, ((lightDef.angle ?? 45) * Math.PI) / 180, 0.4)
        : new THREE.PointLight(new THREE.Color(lightDef.color), lightDef.intensity, lightDef.distance ?? 0);
      light.name = lightDef.id;
      light.position.set(...lightDef.at);
      light.visible = drawingLight;
      light.userData.kernelSceneLight = true;
      rig.scene.add(light);
    }
    const fill = new THREE.PointLight(0xffe6bd, 500, 20);
    fill.name = 'studio-fill-light';
    fill.position.set(1.5, 3, 1.5);
    fill.visible = drawingLight;
    fill.userData.kernelSceneLight = true;
    rig.scene.add(fill);
  }, [loadedScene, drawingLight]);

  useEffect(() => {
    const rig = rigRef.current;
    if (!rig) return;
    if (!vp.mesh) {
      rig.solid.visible = false;
      return;
    }
    rig.solid.geometry.dispose();
    rig.solid.geometry = meshToBufferGeometry(vp.mesh);
    rig.solid.visible = true;
  }, [vp.mesh]);

  useEffect(() => {
    const saved = useStore.getState().kernelScene;
    if (!saved) return;
    const compiled = compileSceneV2(saved);
    if (compiled.errors.length || compiled.stats.triangleCount === 0) return;
    const next = reduceViewport(vpRef.current, { type: 'load_mesh', mesh: compiled.combined });
    vpRef.current = next;
    setVp(next);
    setLoadedScene(saved);
    setIoMessage(`Dimuat dari proyek: ${saved.name}`);
  }, []);

  useEffect(() => {
    if (!vp.solid || !vp.mesh) return;
    useStore.getState().setKernelScene(sceneFromSketchSolid(vp.solid));
  }, [vp.solid, vp.mesh]);

  useEffect(() => {
    const rig = rigRef.current;
    if (!rig) return;
    rig.solid.material.clippingPlanes = sectionOn
      ? [sectionToClippingPlane({ id: 'kernel-section', axis: vp.section.axis, position: vp.section.position })]
      : null;
    rig.solid.material.needsUpdate = true;
  }, [sectionOn, vp.section.axis, vp.section.position]);

  useEffect(() => {
    rigRef.current?.pipeline?.setGtaoEnabled(gtaoOn);
  }, [gtaoOn]);

  useEffect(() => {
    const rig = rigRef.current;
    if (!rig) return;
    rig.controls.mouseButtons.LEFT = vp.tool === 'select' ? THREE.MOUSE.ROTATE : null;
  }, [vp.tool]);

  useEffect(() => {
    const rig = rigRef.current;
    if (!rig) return;
    if (vp.points.length >= 2) {
      const pts = vp.points.map(([x, z]) => new THREE.Vector3(x, vp.planeY + 0.005, z));
      rig.profileLine.geometry.dispose();
      rig.profileLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);
      rig.profileLine.visible = true;
    } else {
      rig.profileLine.visible = false;
    }
  }, [vp.points, vp.planeY]);

  useEffect(() => {
    const rig = rigRef.current;
    if (!rig) return;
    if (vp.lastSnap && vp.tool !== 'select') {
      rig.snapDot.position.set(vp.lastSnap.pos[0], vp.lastSnap.pos[1] + 0.02, vp.lastSnap.pos[2]);
      rig.snapDot.visible = true;
    } else {
      rig.snapDot.visible = false;
    }
  }, [vp.lastSnap, vp.tool]);

  const cursorFromEvent = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const rig = rigRef.current;
    const canvas = rig?.canvas;
    if (!rig || !canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return null;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(nx, ny), rig.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -vpRef.current.planeY);
    const hit = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(plane, hit)) return null;
    const cursor: [number, number, number] = [
      Number(hit.x.toFixed(4)),
      vpRef.current.planeY,
      Number(hit.z.toFixed(4)),
    ];
    return cursor;
  }, []);

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.buttons !== 0) return;
    const cursor = cursorFromEvent(e);
    if (!cursor) return;
    dispatch({ type: 'pointer_move', cursor });
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 || vpRef.current.tool !== 'sketch') return;
    const cursor = cursorFromEvent(e);
    if (!cursor) return;
    if (vpRef.current.points.length === 0) {
      setLoadedScene(null);
      setIoMessage(null);
    }
    dispatch({ type: 'pointer_move', cursor });
    dispatch({ type: 'sketch_click', cursor });
  };

  const onDoubleClick = () => {
    if (vpRef.current.tool === 'sketch' && vpRef.current.points.length >= 3) {
      dispatch({ type: 'close_profile' });
    }
  };

  const commitPushPull = () => dispatch({ type: 'pushpull_commit' });

  const resetAll = () => {
    const fresh = createViewportState();
    vpRef.current = fresh;
    setVp(fresh);
    setSectionOn(false);
    setLoadedScene(null);
    setIoMessage(null);
    if (useStore.getState().kernelScene) useStore.getState().setKernelScene(null);
  };

  const fillSample = () => {
    let cur = createViewportState();
    cur = reduceViewport(cur, { type: 'set_tool', tool: 'sketch' });
    const corners: [number, number][] = [
      [-1.5, -1],
      [1.5, -1],
      [1.5, 1],
      [-1.5, 1],
    ];
    for (const [x, z] of corners) {
      const cursor: [number, number, number] = [x, cur.planeY, z];
      cur = reduceViewport(cur, { type: 'pointer_move', cursor });
      cur = reduceViewport(cur, { type: 'sketch_click', cursor });
    }
    cur = reduceViewport(cur, { type: 'close_profile' });
    cur = reduceViewport(cur, { type: 'vcb_input', value: '260cm' });
    cur = reduceViewport(cur, { type: 'pushpull_commit' });
    vpRef.current = cur;
    setVp(cur);
    setLoadedScene(null);
    setIoMessage(null);
  };

  const buildExportScene = (): FroyekSceneV2 | null => {
    if (loadedScene) return loadedScene;
    if (vpRef.current.solid) return sceneFromSketchSolid(vpRef.current.solid);
    return null;
  };

  const slugify = (text: string) =>
    text
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'froyek';

  const downloadText = (filename: string, text: string, mime: string) => {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportDsl = () => {
    const scene = buildExportScene();
    if (!scene) {
      setIoMessage('Belum ada padatan atau adegan untuk diekspor');
      return;
    }
    const filename = `${slugify(scene.name)}.f3d`;
    downloadText(filename, serializeFroyekDsl(scene), 'text/plain;charset=utf-8');
    setIoMessage(`Diekspor: ${filename}`);
  };

  const exportJson = () => {
    const scene = buildExportScene();
    if (!scene) {
      setIoMessage('Belum ada padatan atau adegan untuk diekspor');
      return;
    }
    const filename = `${slugify(scene.name)}.froyek.json`;
    downloadText(filename, serializeSceneV2(scene), 'application/json');
    setIoMessage(`Diekspor: ${filename}`);
  };

  const onImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      let scene: FroyekSceneV2 | null = null;
      let errors: string[] = [];
      if (text.trim().startsWith('{')) {
        try {
          const parsed = parseSceneV2(JSON.parse(text));
          scene = parsed.scene;
          errors = parsed.errors;
        } catch (err) {
          errors = [err instanceof Error ? err.message : String(err)];
        }
      } else {
        const parsed = parseFroyekDsl(text);
        scene = parsed.scene;
        errors = parsed.errors;
      }
      if (!scene) {
        setIoMessage(`Impor gagal: ${errors[0] ?? 'format tidak dikenali'}`);
        return;
      }
      const compiled = compileSceneV2(scene);
      if (compiled.errors.length || compiled.stats.triangleCount === 0) {
        setIoMessage(`Impor gagal: ${compiled.errors[0] ?? 'adegan tidak memiliki geometri'}`);
        return;
      }
      setLoadedScene(scene);
      setDrawingOpen(false);
      dispatch({ type: 'load_mesh', mesh: compiled.combined });
      useStore.getState().setKernelScene(scene);
      setIoMessage(`Dimuat: ${scene.name} (${compiled.stats.triangleCount} segitiga)`);
    } catch (err) {
      setIoMessage(`Impor gagal: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const volume = useMemo(() => (vp.mesh ? meshVolume(vp.mesh) : 0), [vp.mesh]);

  const drawing = useMemo<WorkingDrawing | null>(() => {
    if (!drawingOpen || !vp.mesh) return null;
    const compiled = compiledFromMesh(vp.mesh);
    const opts: DrawingOptions =
      drawingView === 'denah'
        ? { view: 'denah', cutHeight: 1.2 }
        : drawingView === 'tampak'
          ? { view: 'tampak', direction: 'depan' }
          : { view: 'potongan', axis: vp.section.axis, position: vp.section.position };
    return buildWorkingDrawing(compiled, opts);
  }, [drawingOpen, drawingView, vp.mesh, vp.section.axis, vp.section.position]);

  const drawingUri = useMemo(
    () => (drawing ? `data:image/svg+xml;utf8,${encodeURIComponent(drawing.svg)}` : ''),
    [drawing],
  );

  const baseScene = useMemo<FroyekSceneV2 | null>(() => {
    if (loadedScene) return loadedScene;
    return vp.solid ? sceneFromSketchSolid(vp.solid) : null;
  }, [loadedScene, vp.solid]);

  const dslResult = useMemo(() => (dslOpen ? parseFroyekDsl(dslText) : null), [dslOpen, dslText]);
  const dslScene = dslResult?.scene ?? null;
  const dslCompiled = useMemo(() => (dslScene ? compileSceneV2(dslScene) : null), [dslScene]);
  const dslErrors = useMemo(() => {
    if (!dslResult) return [];
    const errors = [...dslResult.errors];
    if (dslScene && dslCompiled) {
      errors.push(...dslCompiled.errors);
      if (dslCompiled.stats.triangleCount === 0) errors.push('Adegan tidak memiliki geometri');
    } else if (!dslScene && errors.length === 0) {
      errors.push('Adegan tidak dapat dibaca');
    }
    return errors;
  }, [dslResult, dslScene, dslCompiled]);
  const dslDiff = useMemo(
    () => (dslOpen && dslScene ? diffSceneV2(baseScene, dslScene) : null),
    [dslOpen, baseScene, dslScene],
  );
  const dslDiagnostics = useMemo(
    () =>
      dslOpen && dslScene && dslCompiled && dslErrors.length === 0
        ? diagnoseSceneV2(dslScene, { compiled: dslCompiled })
        : null,
    [dslOpen, dslScene, dslCompiled, dslErrors.length],
  );

  const openDslEditor = () => {
    const scene = buildExportScene();
    setDslText(scene ? serializeFroyekDsl(scene) : SAMPLE_DSL);
    setDrawingOpen(false);
    setDslOpen(true);
  };

  const reloadDslFromCanvas = () => {
    const scene = buildExportScene();
    if (scene) setDslText(serializeFroyekDsl(scene));
  };

  const applyDsl = () => {
    if (!dslScene || !dslCompiled || dslErrors.length > 0) {
      setIoMessage(`Galat DSL: ${dslErrors[0] ?? 'format tidak dikenali'}`);
      return;
    }
    setLoadedScene(dslScene);
    setDrawingOpen(false);
    dispatch({ type: 'load_mesh', mesh: dslCompiled.combined });
    useStore.getState().setKernelScene(dslScene);
    setIoMessage(`Diterapkan dari DSL: ${dslScene.name} (${dslCompiled.stats.triangleCount} segitiga)`);
  };

  const downloadSvg = () => {
    if (!drawing) return;
    const content = drawingFormat === 'dxf' ? workingDrawingToDxf(drawing) : drawing.svg;
    const blob = new Blob([content], { type: drawingFormat === 'dxf' ? 'application/dxf' : 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gambar-kerja-${drawingView}.${drawingFormat}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const tool = vp.tool;

  return createPortal(
    <div
      className="fixed inset-0 z-[800] flex items-center justify-center bg-black/70 p-0 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-label="Pemodelan Bebas Kernel 3D"
    >
      <div
        className="flex h-full w-full max-w-[1440px] flex-col overflow-hidden shadow-2xl sm:rounded-2xl"
        style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
      >
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-4 sm:py-3"
          style={{ borderBottom: '1px solid var(--border)' }}
        >
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate text-[13px] font-bold sm:text-[14px]">Pemodelan Bebas · Kernel V2</h2>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              className={`btn btn-sm ${gtaoOn ? 'btn-primary' : 'btn-secondary'}`}
              aria-pressed={gtaoOn}
              aria-label="Ambient Occlusion (GTAO)"
              title="Ambient Occlusion (GTAO)"
              onClick={() => setGtaoOn((v) => !v)}
            >
              {gtaoOn ? <Eye size={13} /> : <EyeOff size={13} />}
              <span className="hidden sm:inline">GTAO</span>
            </button>
            <button
              type="button"
              className={`btn btn-sm ${drawingOpen ? 'btn-primary' : 'btn-secondary'}`}
              aria-label="Gambar Kerja 2D"
              title="Gambar Kerja 2D"
              disabled={!vp.mesh}
              onClick={() => {
                setDslOpen(false);
                setDrawingOpen((v) => !v);
              }}
            >
              <FileImage size={13} />
              <span className="hidden sm:inline">Gambar Kerja</span>
            </button>
            <button
              type="button"
              className={`btn btn-sm ${dslOpen ? 'btn-primary' : 'btn-secondary'}`}
              aria-label="Editor DSL (.f3d)"
              aria-pressed={dslOpen}
              title="Editor FroyekDSL (.f3d) dengan cek sintaks & pratinjau perubahan"
              onClick={() => (dslOpen ? setDslOpen(false) : openDslEditor())}
            >
              <Code2 size={13} />
              <span className="hidden sm:inline">DSL</span>
            </button>
            <button
              type="button"
              aria-label="Tutup Pemodelan Bebas"
              className="btn btn-icon-sm btn-ghost"
              onClick={close}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div
          className="flex flex-wrap items-center gap-1.5 px-3 py-2"
          style={{ borderBottom: '1px solid var(--border)' }}
        >
          {(['select', 'sketch', 'pushpull', 'section'] as ViewportTool[]).map((t) => {
            const Icon = t === 'select' ? MousePointer2 : t === 'sketch' ? Pencil : t === 'pushpull' ? ArrowUp : Scissors;
            return (
              <button
                key={t}
                type="button"
                className={`btn btn-sm ${tool === t ? 'btn-primary' : 'btn-secondary'}`}
                aria-label={`Alat ${TOOL_META[t].label}`}
                aria-pressed={tool === t}
                onClick={() => dispatch({ type: 'set_tool', tool: t })}
              >
                <Icon size={13} />
                <span className="hidden sm:inline">{TOOL_META[t].label}</span>
              </button>
            );
          })}

          <span className="mx-1 h-5 w-px bg-slate-500/30" />
          <button
            type="button"
            className={`btn btn-sm ${drawingLight ? 'btn-primary' : 'btn-secondary'}`}
            aria-label="Lampu Adegan"
            aria-pressed={drawingLight}
            onClick={() => setDrawingLight((on) => !on)}
          >
            <Lightbulb size={13} /><span className="hidden sm:inline">Lampu</span>
          </button>

          {tool === 'sketch' && (
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              aria-label="Tutup Profil Sketsa"
              disabled={vp.points.length < 3}
              onClick={() => dispatch({ type: 'close_profile' })}
            >
              Tutup Profil ({vp.points.length})
            </button>
          )}

          <input
            type="text"
            aria-label="VCB jarak Push/Pull"
            placeholder="VCB: 240cm / 2.4"
            value={vp.vcb}
            onChange={(e) => dispatch({ type: 'vcb_input', value: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitPushPull();
            }}
            className="h-7 w-[128px] rounded-lg px-2 text-[11px] outline-none"
            style={{ background: 'var(--bg-input, var(--bg-panel))', border: '1px solid var(--border)' }}
          />
          <button
            type="button"
            className="btn btn-sm btn-primary"
            aria-label="Terapkan Push/Pull"
            disabled={!vp.profile && !vp.solid}
            onClick={commitPushPull}
          >
            <ArrowUp size={13} /> Push/Pull
          </button>

          <button
            type="button"
            className="btn btn-icon-sm btn-secondary"
            aria-label="Urungkan"
            title="Urungkan"
            disabled={!vp.history.length}
            onClick={() => dispatch({ type: 'undo' })}
          >
            <Undo2 size={13} />
          </button>
          <button
            type="button"
            className="btn btn-icon-sm btn-secondary"
            aria-label="Atur Ulang Sketsa"
            title="Atur Ulang Sketsa"
            onClick={resetAll}
          >
            <RotateCcw size={13} />
          </button>
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            aria-label="Isi Contoh Sketsa"
            title="Isi contoh sketsa 3×2 m + Push/Pull 260cm"
            onClick={fillSample}
          >
            Contoh
          </button>

          <span className="mx-1 h-5 w-px bg-slate-500/30" />

          <input
            ref={fileInputRef}
            type="file"
            accept=".f3d,.json,.froyek.json,application/json,text/plain"
            className="hidden"
            aria-label="Berkas FroyekDSL atau JSON FroyekSceneV2"
            onChange={onImportFile}
          />
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            aria-label="Impor FroyekDSL atau JSON"
            title="Impor .f3d / JSON FroyekSceneV2"
            onClick={() => fileInputRef.current?.click()}
          >
            <FileUp size={13} /> <span className="hidden sm:inline">Impor</span>
          </button>
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            aria-label="Ekspor FroyekDSL (.f3d)"
            title="Unduh FroyekDSL (.f3d)"
            onClick={exportDsl}
          >
            <FileDown size={13} /> <span className="hidden sm:inline">.f3d</span>
          </button>
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            aria-label="Ekspor FroyekSceneV2 (JSON)"
            title="Unduh JSON FroyekSceneV2"
            onClick={exportJson}
          >
            <FileJson size={13} /> <span className="hidden sm:inline">JSON</span>
          </button>
        </div>

        {tool === 'section' && (
          <div
            className="flex flex-wrap items-center gap-2 px-3 py-1.5 text-[11px]"
            style={{ borderBottom: '1px solid var(--border)' }}
          >
            <button
              type="button"
              className={`btn btn-sm ${sectionOn ? 'btn-primary' : 'btn-secondary'}`}
              aria-label="Aktifkan Section Cut"
              aria-pressed={sectionOn}
              onClick={() => setSectionOn((v) => !v)}
            >
              {sectionOn ? <Eye size={13} /> : <EyeOff size={13} />}
              Section Cut {sectionOn ? 'Aktif' : 'Mati'}
            </button>
            {(['x', 'y', 'z'] as SectionAxis[]).map((ax) => (
              <button
                key={ax}
                type="button"
                className={`btn btn-sm ${vp.section.axis === ax ? 'btn-primary' : 'btn-secondary'}`}
                aria-label={`Sumbu ${ax.toUpperCase()}`}
                aria-pressed={vp.section.axis === ax}
                onClick={() => dispatch({ type: 'section_axis', axis: ax })}
              >
                {ax.toUpperCase()}
              </button>
            ))}
            <input
              type="range"
              aria-label="Posisi section cut"
              min={-8}
              max={8}
              step={0.05}
              value={vp.section.position}
              onChange={(e) => {
                setSectionOn(true);
                dispatch({ type: 'section_move', position: parseFloat(e.target.value) });
              }}
              className="w-36 accent-emerald-600 sm:w-56"
            />
            <span className="mono font-semibold">
              {vp.section.axis.toUpperCase()} @ {vp.section.position.toFixed(2)} m
            </span>
          </div>
        )}

        <div ref={mountRef} className="relative min-h-0 flex-1 bg-[#0b1220]">
          <canvas
            ref={canvasRef}
            className={`block h-full w-full touch-none ${tool === 'select' ? 'cursor-grab' : 'cursor-crosshair'}`}
            aria-label="Kanvas 3D Pemodelan Bebas"
            onPointerMove={onPointerMove}
            onPointerDown={onPointerDown}
            onDoubleClick={onDoubleClick}
          />

          <div className="pointer-events-none absolute left-2 top-2 flex max-w-[calc(100%-1rem)] flex-wrap gap-1.5 text-[10px] sm:text-[11px]">
            {vp.lastSnap && tool !== 'select' && (
              <span className="rounded-md bg-amber-400 px-2 py-1 font-semibold text-slate-950">
                Snap: {vp.lastSnap.label}
              </span>
            )}
          </div>

          {webglError && (
            <div className="absolute inset-0 flex items-center justify-center p-4 text-center text-[12px] text-slate-300">
              WebGL tidak tersedia di peramban ini.
            </div>
          )}

          {vp.error && (
            <div
              role="alert"
              className="absolute bottom-2 left-2 right-2 rounded-lg bg-red-600/90 px-3 py-1.5 text-[11px] font-medium text-white"
            >
              {vp.error}
            </div>
          )}

          {drawingOpen && drawing && (
            <div className="absolute inset-2 flex flex-col overflow-hidden rounded-xl bg-slate-100 text-slate-900 shadow-2xl sm:inset-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 px-3 py-2">
                <div className="flex flex-wrap items-center gap-1">
                  {(['denah', 'tampak', 'potongan'] as WorkingDrawingView[]).map((v) => (
                    <button
                      key={v}
                      type="button"
                      className={`btn btn-sm ${drawingView === v ? 'btn-primary' : 'btn-secondary'}`}
                      aria-pressed={drawingView === v}
                      onClick={() => setDrawingView(v)}
                    >
                      {v === 'denah' ? 'Denah' : v === 'tampak' ? 'Tampak' : 'Potongan'}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    aria-label={`Format gambar kerja ${drawingFormat.toUpperCase()}`}
                    onClick={() => setDrawingFormat((format) => format === 'svg' ? 'dxf' : 'svg')}
                  >
                    {drawingFormat.toUpperCase()}
                  </button>
                  <button type="button" className="btn btn-sm btn-secondary" onClick={downloadSvg}>
                    <Download size={13} /> Unduh {drawingFormat.toUpperCase()}
                  </button>
                  <button
                    type="button"
                    aria-label="Tutup Gambar Kerja"
                    className="btn btn-icon-sm btn-ghost"
                    onClick={() => setDrawingOpen(false)}
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>
              <div className="flex flex-1 items-center justify-center overflow-auto p-3">
                <img
                  src={drawingUri}
                  alt={`Gambar kerja ${drawing.title}`}
                  className="max-w-full rounded-lg bg-white shadow"
                />
              </div>
            </div>
          )}

          {dslOpen && (
            <div className="absolute inset-y-0 right-0 z-20 flex w-full max-w-[420px] flex-col border-l border-slate-300 bg-[#f1f5f9] text-[#0f172a] shadow-2xl">
              <div className="flex items-center justify-between gap-2 border-b border-slate-300 px-3 py-2">
                <div className="min-w-0">
                  <div className="truncate text-[12px] font-bold">Editor DSL (.f3d)</div>
                  <div className="text-[10px] text-[#334155]">Satu perintah per baris · # komentar</div>
                </div>
                <button
                  type="button"
                  aria-label="Tutup Editor DSL"
                  className="btn btn-icon-sm btn-ghost"
                  onClick={() => setDslOpen(false)}
                >
                  <X size={15} />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-300 px-3 py-1.5 text-[11px]">
                <span
                  role="status"
                  className={`rounded-full px-2 py-0.5 font-semibold ${
                    dslErrors.length > 0 ? 'bg-[#fee2e2] text-[#991b1b]' : 'bg-[#d1fae5] text-[#065f46]'
                  }`}
                >
                  {dslErrors.length > 0 ? `${dslErrors.length} galat` : 'Sintaks OK'}
                </span>
                {dslDiff && !dslDiff.empty && (
                  <span className="text-[#334155]">{dslDiff.lines.length} perubahan vs kanvas</span>
                )}
              </div>
              <textarea
                aria-label="Teks FroyekDSL (.f3d)"
                className="min-h-[120px] flex-1 resize-none bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-100 outline-none"
                style={{ color: '#f1f5f9', backgroundColor: '#020617' }}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                value={dslText}
                onChange={(e) => setDslText(e.target.value)}
              />
              {dslErrors.length > 0 && (
                <ul
                  role="alert"
                  className="max-h-28 overflow-auto border-t border-slate-300 bg-[#fef2f2] px-3 py-1.5 text-[11px] text-[#991b1b]"
                >
                  {dslErrors.map((err, i) => (
                    <li key={`${i}-${err}`} className="font-mono">
                      {err}
                    </li>
                  ))}
                </ul>
              )}
              <div className="border-t border-slate-300 px-3 py-2 text-[11px]">
                <div className="mb-1 font-semibold">Perubahan vs kanvas</div>
                {dslDiff && !dslDiff.empty ? (
                  <ul className="max-h-28 overflow-auto font-mono">
                    {dslDiff.lines.map((line, i) => (
                      <li
                        key={`${i}-${line}`}
                        className={
                          line.startsWith('+')
                            ? 'text-[#065f46]'
                            : line.startsWith('-')
                              ? 'text-[#991b1b]'
                              : 'text-[#92400e]'
                        }
                      >
                        {line}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="text-[#334155]">Tidak ada perubahan</div>
                )}
              </div>
              {dslDiagnostics && dslDiagnostics.diagnostics.length > 0 && (
                <div className="border-t border-slate-300 px-3 py-2 text-[11px]">
                  <div className="mb-1 font-semibold">Diagnosa spasial ({dslDiagnostics.diagnostics.length})</div>
                  <ul className="max-h-24 overflow-auto">
                    {dslDiagnostics.diagnostics.map((d, i) => (
                      <li
                        key={`${i}-${d.code}`}
                        className={
                          d.severity === 'error'
                            ? 'text-[#991b1b]'
                            : d.severity === 'warning'
                              ? 'text-[#92400e]'
                              : 'text-[#334155]'
                        }
                      >
                        <span className="font-mono">{d.code}</span> · {d.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 border-t border-slate-300 px-3 py-2">
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  disabled={!baseScene}
                  onClick={reloadDslFromCanvas}
                >
                  Muat Ulang dari Kanvas
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={dslErrors.length > 0 || !dslCompiled}
                  onClick={applyDsl}
                >
                  Terapkan ke Kanvas
                </button>
              </div>
            </div>
          )}
        </div>

        <div
          className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 text-[10px] sm:text-[11px]"
          style={{ borderTop: '1px solid var(--border)' }}
        >
          <span className="font-semibold">{TOOL_META[tool].label}</span>
          <span>{TOOL_META[tool].hint}</span>
          {loadedScene && <span>Adegan: {loadedScene.name}</span>}
          {ioMessage && (
            <span role="status" className="font-semibold text-emerald-700 dark:text-emerald-300">
              {ioMessage}
            </span>
          )}
          {vp.profile && <span>Profil siap di-push/pull ({vp.profile.length} titik)</span>}
          {vp.solid && (
            <span>
              Tinggi {formatLength(vp.solid.height)} · Volume {volume.toFixed(2)} m³
            </span>
          )}
          {!vp.solid && !vp.profile && tool === 'sketch' && <span>Belum ada padatan</span>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
