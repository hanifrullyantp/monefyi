import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { BuildingModel, FacadeSpec, SpecState } from "../data/types";
import { buildHouse } from "./buildingMesh";
import {
  acquireSharedEnvironment,
  configureStudioRenderer,
  createHouseScene,
  normalizeQuality,
  releaseSharedEnvironment,
  releaseSharedMaterials,
  updateDebug3dStats,
  type CameraPreset,
  type HouseSceneResult,
  type QualityInput,
  type SceneQuality,
} from "./scene/createHouseScene";
import { isometricSvg } from "../geometry/svg";
import { cn } from "../utils/cn";

export interface SelectedPart {
  kind: "room" | "roof" | "wall" | "floor";
  name: string;
  level?: number;
  area?: number;
  wet?: boolean;
  roomId?: string;
}

export type { CameraPreset };

interface Props {
  model: BuildingModel;
  facade?: FacadeSpec;
  spec?: SpecState;
  className?: string;
  exploded?: boolean;
  cutaway?: boolean;
  preset?: CameraPreset;
  quality?: QualityInput;
  showCutawayControl?: boolean;
  onSelect?: (part: SelectedPart) => void;
  onWarnings?: (warnings: string[]) => void;
}

export function House3D({
  model,
  facade,
  spec,
  className,
  exploded = false,
  cutaway,
  preset = "isometrik",
  quality = "auto",
  showCutawayControl = true,
  onSelect,
  onWarnings,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const envTexRef = useRef<THREE.Texture | null>(null);
  const sceneBundleRef = useRef<HouseSceneResult | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const frameRef = useRef<number | null>(null);
  const dirtyRef = useRef(true);
  const interactingRef = useRef(false);
  const requestRenderRef = useRef<() => void>(() => {});
  const mountedGeoRef = useRef<string | null>(null);
  const onSelectRef = useRef(onSelect);
  const onWarnRef = useRef(onWarnings);

  const [internalCutaway, setInternalCutaway] = useState(false);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);

  onSelectRef.current = onSelect;
  onWarnRef.current = onWarnings;

  const effectiveCutaway = cutaway ?? internalCutaway;
  const baseQuality = useMemo(() => normalizeQuality(quality), [quality]);
  const [capsQuality, setCapsQuality] = useState<{ forInput: QualityInput; value: SceneQuality } | null>(null);
  const resolvedQuality = capsQuality && capsQuality.forInput === quality ? capsQuality.value : baseQuality;

  const geoKey = useMemo(
    () =>
      JSON.stringify([
        model.levels,
        model.rooms,
        model.floors,
        model.roof,
        model.finishing,
        model.carport,
        model.openings ?? null,
        model.furniture ?? null,
        facade ?? null,
        spec ?? null,
        exploded,
        effectiveCutaway,
        resolvedQuality,
      ]),
    [
      model.levels,
      model.rooms,
      model.floors,
      model.roof,
      model.finishing,
      model.carport,
      model.openings,
      model.furniture,
      facade,
      spec,
      exploded,
      effectiveCutaway,
      resolvedQuality,
    ],
  );

  const reduceMotion = () =>
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  // Setup renderer & OrbitControls sekali per tingkat kualitas
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const initialQuality = normalizeQuality(quality);
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: initialQuality !== "rendah",
        alpha: true,
        preserveDrawingBuffer: true,
        powerPreference: "high-performance",
      });
    } catch {
      setFailed(true);
      return;
    }

    const q = normalizeQuality(quality, renderer.capabilities, renderer.getContext());
    setCapsQuality({ forInput: quality, value: q });
    const dprCap = q === "rendah" ? 1 : q === "tinggi" ? 2 : 1.5;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    const initW = Math.max(1, container.clientWidth);
    const initH = Math.max(1, container.clientHeight);
    renderer.setSize(initW, initH, false);
    configureStudioRenderer(renderer, q);

    container.appendChild(renderer.domElement);
    renderer.domElement.style.touchAction = "none";
    renderer.domElement.setAttribute("role", "img");
    renderer.domElement.setAttribute("aria-label", "Model 3D rumah. Seret untuk memutar, cubit atau scroll untuk zoom.");
    rendererRef.current = renderer;

    envTexRef.current = q !== "rendah" ? acquireSharedEnvironment(renderer) : null;

    const camera = new THREE.PerspectiveCamera(35, Math.max(0.2, initW / initH), 0.1, 240);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !reduceMotion();
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 4;
    controls.maxDistance = 120;
    controls.minPolarAngle = 0.02;
    controls.maxPolarAngle = Math.PI / 2.03;
    controlsRef.current = controls;

    // V-05: Render loop on-demand sejati — benar-benar berhenti menjadwalkan rAF saat idle
    // dan mencegah duplikasi rAF saat OrbitControls memicu "change" di dalam controls.update().
    let inTick = false;
    const tick = () => {
      frameRef.current = null;
      const bundle = sceneBundleRef.current;
      if (!bundle || (!dirtyRef.current && !interactingRef.current)) return;
      inTick = true;
      dirtyRef.current = false;
      const moved = controls.update();
      renderer.render(bundle.scene, camera);
      updateDebug3dStats(renderer, { rendered: true, quality: q });
      inTick = false;
      if ((moved || interactingRef.current || dirtyRef.current) && frameRef.current === null) {
        frameRef.current = requestAnimationFrame(tick);
      }
    };

    const requestRender = () => {
      dirtyRef.current = true;
      if (!inTick && frameRef.current === null) {
        frameRef.current = requestAnimationFrame(tick);
      }
    };
    requestRenderRef.current = requestRender;

    const onStart = () => {
      interactingRef.current = true;
      requestRender();
    };
    const onEnd = () => {
      interactingRef.current = false;
      requestRender();
    };
    const onChange = () => {
      requestRender();
    };
    controls.addEventListener("start", onStart);
    controls.addEventListener("end", onEnd);
    controls.addEventListener("change", onChange);

    const resize = () => {
      const c = containerRef.current;
      if (!c) return;
      const w = Math.max(1, c.clientWidth);
      const h = Math.max(1, c.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = Math.max(0.2, w / h);
      camera.updateProjectionMatrix();
      requestRender();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY };
    };
    const onUp = (e: PointerEvent) => {
      if (!down || !sceneBundleRef.current) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (moved > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      const pointer = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      const ray = new THREE.Raycaster();
      ray.setFromCamera(pointer, camera);
      const hits = ray.intersectObjects(sceneBundleRef.current.buildingGroup.children, true);
      const hit = hits.find((h) => h.object.userData?.selectable);
      if (hit) onSelectRef.current?.(hit.object.userData.part as SelectedPart);
    };
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setFailed(true);
    };

    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointerup", onUp);
    renderer.domElement.addEventListener("webglcontextlost", onContextLost);

    setReady(true);

    return () => {
      observer.disconnect();
      controls.removeEventListener("start", onStart);
      controls.removeEventListener("end", onEnd);
      controls.removeEventListener("change", onChange);
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);

      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      requestRenderRef.current = () => {};

      controls.dispose();
      if (sceneBundleRef.current) {
        sceneBundleRef.current.dispose();
        sceneBundleRef.current = null;
      }
      releaseSharedMaterials(renderer);
      releaseSharedEnvironment(renderer);
      envTexRef.current = null;
      renderer.dispose();
      renderer.forceContextLoss();
      updateDebug3dStats(renderer, { disposed: true, quality: q });
      renderer.domElement.remove();
      controlsRef.current = null;
      cameraRef.current = null;
      rendererRef.current = null;
      mountedGeoRef.current = null;
    };
  }, [quality]);

  // Bangun scene lewat pipeline terpadu saat model/spec/facade/cutaway/exploded berubah
  useEffect(() => {
    const renderer = rendererRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const container = containerRef.current;
    if (!renderer || !camera || !controls || !container) return;

    const prev = sceneBundleRef.current;
    if (prev) {
      prev.dispose();
      sceneBundleRef.current = null;
      updateDebug3dStats(renderer, { disposed: true, quality: resolvedQuality });
    }

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);

    const next = createHouseScene({
      model,
      facade,
      spec,
      quality: resolvedQuality,
      size: { width: w, height: h },
      exploded,
      cutaway: effectiveCutaway,
      preset,
      renderer,
      envTexture: envTexRef.current,
    });

    sceneBundleRef.current = next;
    if (next.warnings.length) onWarnRef.current?.(next.warnings);

    // Sinkronkan kamera dengan pose identik dari createHouseScene (tanpa tween pada mount awal)
    camera.fov = next.camera.fov;
    camera.aspect = next.camera.aspect;
    camera.near = next.camera.near;
    camera.far = next.camera.far;
    camera.updateProjectionMatrix();

    const pose = next.getCameraPose(preset);
    camera.position.copy(pose.position);
    controls.target.copy(pose.target);
    controls.update();

    mountedGeoRef.current = geoKey;
    dirtyRef.current = false;
    renderer.render(next.scene, camera);
    updateDebug3dStats(renderer, { rendered: true, quality: resolvedQuality });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geoKey, ready]);

  // Transisi mulus saat preset kamera berubah setelah mount
  useEffect(() => {
    const bundle = sceneBundleRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!bundle || !camera || !controls) return;
    if (mountedGeoRef.current !== geoKey) return;

    const dest = bundle.getCameraPose(preset, camera.aspect);
    if (camera.position.distanceToSquared(dest.position) < 1e-4 && controls.target.distanceToSquared(dest.target) < 1e-4) {
      return;
    }

    if (reduceMotion()) {
      camera.position.copy(dest.position);
      controls.target.copy(dest.target);
      controls.update();
      requestRenderRef.current();
      return;
    }

    const from = camera.position.clone();
    const fromTarget = controls.target.clone();
    const t0 = performance.now();
    let raf = 0;
    const tween = () => {
      const t = Math.min(1, (performance.now() - t0) / 360);
      const e = 1 - Math.pow(1 - t, 3);
      camera.position.lerpVectors(from, dest.position, e);
      controls.target.lerpVectors(fromTarget, dest.target, e);
      controls.update();
      requestRenderRef.current();
      if (t < 1) raf = requestAnimationFrame(tween);
    };
    tween();
    return () => cancelAnimationFrame(raf);
  }, [preset, geoKey]);

  const fallbackSvg = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(isometricSvg(model, 560))}`;
  const showToggle = showCutawayControl && cutaway === undefined;

  return (
    <div className={cn("relative h-full w-full overflow-hidden", className)}>
      {failed ? (
        <div className="flex h-full min-h-[240px] w-full flex-col items-center justify-center bg-[#E7F0EA] p-4">
          <img src={fallbackSvg} alt="Ilustrasi isometrik rumah (WebGL tidak tersedia)" className="w-full max-w-[520px]" />
          <p className="mt-2 text-[11px] font-semibold text-muted">
            WebGL tidak tersedia — denah isometrik tetap mengikuti model.
          </p>
        </div>
      ) : (
        <div ref={containerRef} className="h-full min-h-[240px] w-full" />
      )}
      {!ready && !failed && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#E7F0EA]">
          <div className="skeleton h-24 w-40 rounded-xl" />
        </div>
      )}
      {showToggle && !failed && ready && (
        <button
          type="button"
          onClick={() => setInternalCutaway((v) => !v)}
          aria-pressed={effectiveCutaway}
          className={cn(
            "absolute bottom-3 right-3 z-10 rounded-full border px-2.5 py-1 text-[10px] font-bold shadow-sm transition-colors",
            effectiveCutaway
              ? "border-[#A7D7C6] bg-[#E9F6F0]/95 text-accent"
              : "border-white/75 bg-white/90 text-[#4B635A] hover:text-ink",
          )}
        >
          {effectiveCutaway ? "Tutup atap" : "Potong atap"}
        </button>
      )}
    </div>
  );
}

export { buildHouse };
export type { BuiltScene } from "./buildingMesh";
