import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  CompromiseOption,
  FurnitureItem,
  LayoutAlternative,
  LayoutIssue,
  LayoutTypology,
  Level,
  Opening,
  OpeningType,
  OutdoorFeature,
  BuildingModel,
  Project,
  RabResult,
  Room,
  RoomFunction,
  ToastMessage,
} from "../../data/types";
import type { EngineClient } from "../../integration/engineClient";
import { buildArchitecturalOpenings } from "../../architecture/search";
import { buildProgramRuang } from "../../architecture/programRuang";
import { generateFurnitureForLayout } from "../../architecture/furniture";
import {
  boundingBox,
  polygonArea,
  polygonEdges,
  round2,
  sharedEdgeLength,
  type Pt,
  type Rect,
} from "../../geometry/polygon";
import {
  reflowAddRoom,
  reflowExpandFootprint,
  reflowMoveRoom,
  reflowMoveSharedVertex,
  reflowRemoveRoom,
  reflowResize,
  reflowSetRoomSize,
  reflowSwapRooms,
} from "../../geometry/reflow";
import { copyLevel, generateLayout, rotateRoom } from "../../geometry/layout";

export const ROOM_PALETTE: { fungsi: RoomFunction; label: string }[] = [
  { fungsi: "kamar_tidur", label: "Kamar tidur" },
  { fungsi: "kamar_utama", label: "Kamar utama" },
  { fungsi: "kamar_mandi", label: "Kamar mandi" },
  { fungsi: "dapur", label: "Dapur" },
  { fungsi: "ruang_tamu", label: "Ruang tamu" },
  { fungsi: "ruang_makan", label: "Ruang makan" },
  { fungsi: "ruang_keluarga", label: "Ruang keluarga" },
  { fungsi: "cuci", label: "Ruang cuci" },
  { fungsi: "gudang", label: "Gudang" },
  { fungsi: "kerja", label: "Ruang kerja" },
  { fungsi: "teras", label: "Teras" },
  { fungsi: "carport", label: "Carport" },
];

export type PlanEditorMode = "move" | "resize" | "vertex" | "add" | "opening";

export interface PlanDraft {
  rooms: Room[];
  levels: Level[];
  seed?: number;
  typology?: LayoutAlternative["typology"];
  openings?: Opening[];
  furniture?: FurnitureItem[];
  outdoorFeatures?: OutdoorFeature[];
  gardens?: BuildingModel["gardens"];
  bioclimatic?: BuildingModel["bioclimatic"];
  mep?: BuildingModel["mep"];
  mepTakeoff?: BuildingModel["mepTakeoff"];
}

export interface MaterialDelta {
  workItemId: string;
  label: string;
  unit: string;
  baselineVolume: number;
  draftVolume: number;
  deltaVolume: number;
  deltaAmount: number;
}

const MATERIAL_WATCHLIST: { workItemId: string; label: string }[] = [
  { workItemId: "dinding.pasangan", label: "Bata dinding" },
  { workItemId: "dinding.plester", label: "Plester" },
  { workItemId: "lantai.keramik", label: "Keramik lantai" },
  { workItemId: "kusen.pintu", label: "Kusen pintu" },
  { workItemId: "kusen.jendela", label: "Kusen jendela" },
  { workItemId: "atap.penutup", label: "Atap" },
  { workItemId: "dinding.waterproof", label: "Kedap air" },
  { workItemId: "cat.dinding", label: "Cat dinding" },
  { workItemId: "dinding.acian", label: "Acian" },
  { workItemId: "plafon.gipsum", label: "Plafon" },
];

export const cloneDraft = (d: PlanDraft): PlanDraft => ({
  rooms: d.rooms.map((r) => ({ ...r, polygon: r.polygon.map((p) => ({ ...p })) })),
  levels: d.levels.map((l) => ({
    ...l,
    footprint: { ...l.footprint, points: l.footprint.points.map((p) => ({ ...p })) },
  })),
  seed: d.seed,
  typology: d.typology,
  openings: d.openings?.map((o) => ({
    ...o,
    roomIds: o.roomIds ? [...o.roomIds] : o.roomId ? [o.roomId] : [],
    ...(o.wallSegment ? { wallSegment: { ...o.wallSegment } } : {}),
  })),
  furniture: d.furniture?.map((f) => ({ ...f })),
  outdoorFeatures: d.outdoorFeatures?.map((o) => ({ ...o, polygon: o.polygon.map((p) => ({ ...p })) })),
  gardens: d.gardens?.map((g) => ({ ...g, polygon: g.polygon.map((p) => ({ ...p })) })),
  bioclimatic: d.bioclimatic,
  mep: d.mep,
  mepTakeoff: d.mepTakeoff,
});

export function buildBaselineDraft(project: Project): PlanDraft {
  const initialRooms = project.model.rooms.length ? project.model.rooms : generateLayout(project.model);
  return {
    rooms: initialRooms.map((r) => ({ ...r, polygon: r.polygon.map((p) => ({ ...p })) })),
    levels: project.model.levels.map((l) => ({
      ...l,
      footprint: { ...l.footprint, points: l.footprint.points.map((p) => ({ ...p })) },
    })),
    seed: project.model.layoutSeed,
    typology: project.model.layoutTypology,
    openings: project.model.openings?.map((o) => ({
      ...o,
      roomIds: o.roomIds ? [...o.roomIds] : o.roomId ? [o.roomId] : [],
      ...(o.wallSegment ? { wallSegment: { ...o.wallSegment } } : {}),
    })),
    furniture: project.model.furniture?.map((f) => ({ ...f })),
    outdoorFeatures: project.model.outdoorFeatures?.map((o) => ({ ...o, polygon: o.polygon.map((p) => ({ ...p })) })),
    gardens: project.model.gardens?.map((g) => ({ ...g, polygon: g.polygon.map((p) => ({ ...p })) })),
    bioclimatic: project.model.bioclimatic,
    mep: project.model.mep,
    mepTakeoff: project.model.mepTakeoff,
  };
}

/**
 * Bangun Project sementara dari draft untuk dihitung oleh EngineClient.
 * Logika sinkronisasi bidang model menyamai `applyLayout` di `context.tsx`
 * agar total RAB draft identik 100% dengan `RabDetail` setelah diterapkan.
 */
export function buildProjectFromDraft(project: Project, draft: PlanDraft): Project {
  const nextLevels = draft.levels.length ? draft.levels : project.model.levels;
  const footprintArea = nextLevels.reduce((sum, lv) => sum + polygonArea(lv.footprint.points), 0);
  const newArea = nextLevels.length && footprintArea > 0 ? round2(footprintArea) : project.model.area;
  const nextOpenings = draft.openings !== undefined ? draft.openings : project.model.openings;
  const nextFurniture = draft.furniture !== undefined ? draft.furniture : project.model.furniture;
  let nextDoors = project.model.doors;
  let nextWindows = project.model.windows;
  if (Array.isArray(nextOpenings) && nextOpenings.length > 0) {
    nextDoors = Math.max(1, nextOpenings.filter((o) => {
      const t = o.type ?? (o.kind === "jendela" || o.kind === "window" || o.kind === "kaca_mati" ? "jendela" : "pintu");
      return t === "pintu" || t === "pintu_geser";
    }).length);
    nextWindows = Math.max(1, nextOpenings.filter((o) => {
      const t = o.type ?? (o.kind === "jendela" || o.kind === "window" || o.kind === "kaca_mati" ? "jendela" : "pintu");
      return t === "jendela" || t === "bouvenlight";
    }).length);
  }
  return {
    ...project,
    model: {
      ...project.model,
      rooms: draft.rooms,
      levels: nextLevels,
      floors: nextLevels.length ? nextLevels.length : project.model.floors,
      area: newArea,
      type: String(Math.round(newArea)),
      doors: nextDoors,
      windows: nextWindows,
      openings: nextOpenings,
      furniture: nextFurniture,
      outdoorFeatures: draft.outdoorFeatures ?? project.model.outdoorFeatures,
      gardens: draft.gardens ?? project.model.gardens,
      bioclimatic: draft.bioclimatic ?? project.model.bioclimatic,
      mep: draft.mep ?? project.model.mep,
      mepTakeoff: draft.mepTakeoff ?? project.model.mepTakeoff,
      layoutSeed: draft.seed ?? project.model.layoutSeed,
      layoutTypology: draft.typology ?? project.model.layoutTypology,
    },
  };
}

/** Ekstrak 3–5 delta material utama langsung dari BOQ `rab.items` engine. */
export function computeMaterialDeltas(
  baselineRab: RabResult | null,
  draftRab: RabResult | null,
): MaterialDelta[] {
  if (!baselineRab || !draftRab) return [];
  const baseById = new Map(baselineRab.items.map((item) => [item.workItemId, item]));
  const draftById = new Map(draftRab.items.map((item) => [item.workItemId, item]));
  const watchMap = new Map(MATERIAL_WATCHLIST.map((w, idx) => [w.workItemId, { ...w, idx }]));

  const candidates: (MaterialDelta & { priority: number })[] = [];
  const seen = new Set<string>();

  for (const w of MATERIAL_WATCHLIST) {
    const b = baseById.get(w.workItemId);
    const d = draftById.get(w.workItemId);
    if (!b && !d) continue;
    seen.add(w.workItemId);
    const baselineVolume = b?.volume ?? 0;
    const draftVolume = d?.volume ?? 0;
    const deltaVolume = round2(draftVolume - baselineVolume);
    const deltaAmount = Math.round((d?.amount ?? 0) - (b?.amount ?? 0));
    candidates.push({
      workItemId: w.workItemId,
      label: w.label,
      unit: d?.satuan ?? b?.satuan ?? "",
      baselineVolume,
      draftVolume,
      deltaVolume,
      deltaAmount,
      priority: watchMap.get(w.workItemId)?.idx ?? 99,
    });
  }

  for (const [workItemId, d] of draftById) {
    if (seen.has(workItemId)) continue;
    const b = baseById.get(workItemId);
    const baselineVolume = b?.volume ?? 0;
    const deltaVolume = round2(d.volume - baselineVolume);
    const deltaAmount = Math.round(d.amount - (b?.amount ?? 0));
    if (Math.abs(deltaVolume) > 0.01 || deltaAmount !== 0) {
      candidates.push({
        workItemId,
        label: d.uraian,
        unit: d.satuan,
        baselineVolume,
        draftVolume: d.volume,
        deltaVolume,
        deltaAmount,
        priority: 100,
      });
    }
  }

  const changed = candidates.filter((c) => Math.abs(c.deltaVolume) > 0.01 || c.deltaAmount !== 0);
  const unchanged = candidates.filter((c) => Math.abs(c.deltaVolume) <= 0.01 && c.deltaAmount === 0);

  changed.sort((a, b) => {
    const amtDiff = Math.abs(b.deltaAmount) - Math.abs(a.deltaAmount);
    if (amtDiff !== 0) return amtDiff;
    return a.priority - b.priority;
  });
  unchanged.sort((a, b) => a.priority - b.priority);

  return [...changed, ...unchanged]
    .slice(0, 5)
    .map(({ priority: _p, ...rest }) => rest);
}

export interface UsePlanEditorOptions {
  project: Project;
  engine: EngineClient | null;
  onApplyLayout: (
    rooms: Room[],
    levels: Level[],
    meta?: {
      seed?: number;
      typology?: LayoutTypology;
      openings?: Opening[];
       furniture?: FurnitureItem[];
       outdoorFeatures?: BuildingModel["outdoorFeatures"];
       gardens?: BuildingModel["gardens"];
       bioclimatic?: BuildingModel["bioclimatic"];
       mep?: BuildingModel["mep"];
       mepTakeoff?: BuildingModel["mepTakeoff"];
    },
  ) => void;
  toast?: (title: string, detail?: string, tone?: ToastMessage["tone"]) => void;
  initialRab?: RabResult | null;
  /** Otomatis buka panel catatan arsitek saat memilih alternatif (aktif di mode full, nonaktif di inline). */
  autoOpenArchNotes?: boolean;
}

export function usePlanEditor({
  project,
  engine,
  onApplyLayout,
  toast,
  initialRab = null,
  autoOpenArchNotes = true,
}: UsePlanEditorOptions) {
  const savedBaseline = useMemo(() => buildBaselineDraft(project), [project]);
  const [draft, setDraft] = useState<PlanDraft>(() => cloneDraft(savedBaseline));
  const [past, setPast] = useState<PlanDraft[]>([]);
  const [future, setFuture] = useState<PlanDraft[]>([]);
  const [level, setLevel] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<PlanEditorMode>("move");
  const [openingKind, setOpeningKind] = useState<OpeningType>("pintu");
  const [snapGrid, setSnapGrid] = useState(true);
  const [showSymbols, setShowSymbols] = useState(true);
  const [showFurniture, setShowFurniture] = useState(true);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  const [alternatives, setAlternatives] = useState<LayoutAlternative[]>([]);
  const [infeasibleReasons, setInfeasibleReasons] = useState<string[]>([]);
  const [compromiseOptions, setCompromiseOptions] = useState<CompromiseOption[]>([]);
  const [activeAlt, setActiveAlt] = useState<LayoutAlternative | null>(null);
  const [showArchNotes, setShowArchNotes] = useState(false);
  const [genLoading, setGenLoading] = useState(false);
  const [issues, setIssues] = useState<LayoutIssue[]>([]);
  const [ignoredIssues, setIgnoredIssues] = useState<Set<string>>(new Set());
  const [expandWarnings, setExpandWarnings] = useState(false);

  const [expandFpOpen, setExpandFpOpen] = useState(false);
  const [fpDelta, setFpDelta] = useState({ dx: 1.0, dy: 1.0 });

  const [snapGuides, setSnapGuides] = useState<{ x?: number; y?: number } | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    roomId: string;
    zone: "tengah" | "kiri" | "kanan" | "atas" | "bawah";
  } | null>(null);
  const [ghostBox, setGhostBox] = useState<Rect | null>(null);

  const [baselineRab, setBaselineRab] = useState<RabResult | null>(initialRab);
  const [draftRab, setDraftRab] = useState<RabResult | null>(initialRab);
  const [rabComputing, setRabComputing] = useState(false);

  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const lastProjectIdRef = useRef(project.id);
  const lastSavedKeyRef = useRef(JSON.stringify(savedBaseline));

  const dirty = useMemo(
    () =>
      JSON.stringify(draft.rooms) !== JSON.stringify(savedBaseline.rooms) ||
      JSON.stringify(draft.levels) !== JSON.stringify(savedBaseline.levels) ||
      JSON.stringify(draft.openings) !== JSON.stringify(savedBaseline.openings) ||
      JSON.stringify(draft.furniture) !== JSON.stringify(savedBaseline.furniture),
    [draft, savedBaseline],
  );

  // Sinkronkan draft jika proyek berganti atau proyek baru saja diterapkan / diubah dari luar saat draft bersih
  useEffect(() => {
    const savedKey = JSON.stringify(savedBaseline);
    if (project.id !== lastProjectIdRef.current) {
      lastProjectIdRef.current = project.id;
      lastSavedKeyRef.current = savedKey;
      if (!dirty && !gesture.current.active && !selectedId) {
        setDraft(cloneDraft(savedBaseline));
        setPast([]);
        setFuture([]);
        setActiveAlt(null);
        setLevel(0);
      }
      return;
    }
    if (savedKey !== lastSavedKeyRef.current) {
      lastSavedKeyRef.current = savedKey;
      if (!dirty && !gesture.current.active) {
        setDraft(cloneDraft(savedBaseline));
      }
    }
  }, [project.id, savedBaseline, dirty, selectedId]);

  // Peringatan browser saat tab/halaman ditutup dengan draft kotor
  useEffect(() => {
    if (!dirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirty]);

  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const baselineRabRef = useRef(baselineRab);
  baselineRabRef.current = baselineRab;
  const draftRabRef = useRef(draftRab);
  draftRabRef.current = draftRab;
  const justAppliedRef = useRef(false);

  // Hitung baseline RAB dari project tersimpan
  useEffect(() => {
    if (initialRab) {
      justAppliedRef.current = false;
      setBaselineRab(initialRab);
      if (!dirtyRef.current) setDraftRab(initialRab);
      return;
    }
    if (!engine) return;
    let alive = true;
    void engine.computeRab(project).then((res) => {
      if (!alive) return;
      justAppliedRef.current = false;
      setBaselineRab(res);
      if (!dirtyRef.current) setDraftRab(res);
    });
    return () => {
      alive = false;
    };
  }, [engine, project, initialRab]);

  // Hitung RAB draft secara real-time dengan debounce 200 ms lewat EngineClient
  useEffect(() => {
    if (!engine) return;
    if (!dirty) {
      // Hindari kilas balik ke angka lama tepat setelah klik Terapkan sebelum initialRab selesai dihitung ulang
      if (!justAppliedRef.current && baselineRabRef.current) {
        setDraftRab(baselineRabRef.current);
      }
      setRabComputing(false);
      return;
    }
    justAppliedRef.current = false;
    let alive = true;
    setRabComputing(true);
    const timer = setTimeout(() => {
      const draftProject = buildProjectFromDraft(project, draft);
      void engine
        .computeRab(draftProject)
        .then((res) => {
          if (alive) {
            setDraftRab(res);
            setRabComputing(false);
          }
        })
        .catch(() => {
          if (alive) setRabComputing(false);
        });
    }, 200);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [draft, dirty, engine, project]);

  const gesture = useRef<{
    active: boolean;
    hasMoved: boolean;
    mode: "move" | "resize" | "vertex" | "pan";
    id?: string;
    side?: "kanan" | "kiri" | "atas" | "bawah";
    vertexIdx?: number;
    startScreen: { x: number; y: number };
    startWorld: Pt;
    startPan: { x: number; y: number };
    originDraft: PlanDraft;
  }>({
    active: false,
    hasMoved: false,
    mode: "pan",
    startScreen: { x: 0, y: 0 },
    startWorld: { x: 0, y: 0 },
    startPan: { x: 0, y: 0 },
    originDraft: draft,
  });

  const safeLevel = Math.min(level, Math.max(0, draft.levels.length - 1));
  const fp = draft.levels[safeLevel]?.footprint.points ?? draft.levels[0]?.footprint.points ?? [];
  const box = boundingBox(fp.length ? fp : [{ x: 0, y: 0 }, { x: 8, y: 8 }]);
  const rooms = useMemo(
    () => draft.rooms.filter((r) => (r.level ?? 0) === safeLevel),
    [draft.rooms, safeLevel],
  );
  const selected = useMemo(
    () => rooms.find((r) => r.id === selectedId) ?? null,
    [rooms, selectedId],
  );

  const effectiveOpenings = useMemo(
    () => (draft.openings?.length ? draft.openings : buildArchitecturalOpenings(draft.rooms, draft.levels)),
    [draft.openings, draft.rooms, draft.levels],
  );
  const effectiveFurniture = useMemo(
    () => (draft.furniture?.length ? draft.furniture : generateFurnitureForLayout(draft.rooms, effectiveOpenings)),
    [draft.furniture, draft.rooms, effectiveOpenings],
  );

  const rebuildOpeningsIfAuto = useCallback(
    (prev: PlanDraft, next: PlanDraft): PlanDraft => {
      if (prev.openings && next.openings === prev.openings && next.rooms !== prev.rooms) {
        const manualOps = prev.openings.filter((o) => o.id.startsWith("op-manual-"));
        const nextOps = [...buildArchitecturalOpenings(next.rooms, next.levels), ...manualOps];
        return { ...next, openings: nextOps, furniture: generateFurnitureForLayout(next.rooms, nextOps) };
      }
      return next;
    },
    [],
  );

  // Undo / Redo Stacks (Batas 100)
  const pushDraft = useCallback(
    (next: PlanDraft) => {
      setPast((p) => [...p.slice(-99), cloneDraft(draft)]);
      setFuture([]);
      setDraft(rebuildOpeningsIfAuto(draft, next));
    },
    [draft, rebuildOpeningsIfAuto],
  );

  const undo = useCallback(() => {
    setPast((p) => {
      if (!p.length) return p;
      const prev = p[p.length - 1];
      setFuture((f) => [cloneDraft(draft), ...f].slice(-99));
      setDraft(prev);
      return p.slice(0, -1);
    });
  }, [draft]);

  const redo = useCallback(() => {
    setFuture((f) => {
      if (!f.length) return f;
      const next = f[0];
      setPast((p) => [...p.slice(-99), cloneDraft(draft)]);
      setDraft(next);
      return f.slice(1);
    });
  }, [draft]);

  const resetDraft = useCallback(() => {
    justAppliedRef.current = false;
    setDraft(cloneDraft(savedBaseline));
    setPast([]);
    setFuture([]);
    setSelectedId(null);
    setActiveAlt(null);
  }, [savedBaseline]);

  const applyDraft = useCallback(() => {
    justAppliedRef.current = true;
    if (draftRabRef.current) {
      setBaselineRab(draftRabRef.current);
    }
    onApplyLayout(draft.rooms, draft.levels, {
      seed: draft.seed,
      typology: draft.typology,
      openings: draft.openings,
      furniture: draft.furniture,
      outdoorFeatures: draft.outdoorFeatures,
      gardens: draft.gardens,
      bioclimatic: draft.bioclimatic,
      mep: draft.mep,
      mepTakeoff: draft.mepTakeoff,
    });
    setPast([]);
    setFuture([]);
  }, [draft, onApplyLayout]);

  const zoomToFit = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  // Keyboard Navigation: panah untuk geser, Ctrl/Cmd+Z undo/redo, Delete hapus
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;

      if (e.key === "Escape") {
        if (gesture.current.active) {
          gesture.current.active = false;
          setSnapGuides(null);
          setGhostBox(null);
          setDropTarget(null);
          setDraft(cloneDraft(gesture.current.originDraft));
        } else if (mode !== "move") {
          setMode("move");
        } else if (selectedId) {
          setSelectedId(null);
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
        return;
      }

      if (!selected) return;

      const step = e.shiftKey ? 0.5 : 0.1;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        pushDraft({
          ...draft,
          rooms: reflowResize(draft.rooms, fp, safeLevel, selected.id, "kanan", step).rooms,
        });
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        pushDraft({
          ...draft,
          rooms: reflowResize(draft.rooms, fp, safeLevel, selected.id, "kiri", step).rooms,
        });
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        pushDraft({
          ...draft,
          rooms: reflowResize(draft.rooms, fp, safeLevel, selected.id, "bawah", step).rooms,
        });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        pushDraft({
          ...draft,
          rooms: reflowResize(draft.rooms, fp, safeLevel, selected.id, "atas", step).rooms,
        });
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        pushDraft({
          ...draft,
          rooms: reflowRemoveRoom(draft.rooms, fp, safeLevel, selected.id).rooms,
        });
        setSelectedId(null);
        toast?.("Ruangan dihapus", "Ruangan sekitar mengisi kekosongan (tanpa celah).");
      }
    };

    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [draft, fp, safeLevel, selected, selectedId, mode, undo, redo, pushDraft, toast]);

  // Validasi sinkron debounced 150 ms
  useEffect(() => {
    if (!engine) return;
    const timer = setTimeout(() => {
      const model = { ...project.model, rooms: draft.rooms, levels: draft.levels, openings: draft.openings };
      void engine.validateLayout(model, draft.rooms).then((r) => setIssues(r.issues));
    }, 150);
    return () => clearTimeout(timer);
  }, [draft, engine, project.model]);

  // Generator otomatis awal
  const runGenerator = useCallback(
    async (newSeed: boolean) => {
      if (!engine) return;
      setGenLoading(true);
      try {
        const seed = newSeed ? Math.floor(Math.random() * 100000) : project.model.layoutSeed ?? 45;
        const alts = await engine.generateLayouts(
          {
            area: project.model.area,
            floors: project.model.floors,
            bedrooms: project.model.bedrooms,
            bathrooms: project.model.bathrooms,
            roadDirection: project.model.roadDirection ?? 0,
            typologyHint: null,
            seed,
            carportCars: project.model.carportCars,
          },
           3,
           { nextGen: true },
         );
          setAlternatives(alts);
          if (alts.length === 0) {
          const prog = buildProgramRuang({
            area: project.model.area,
            floors: project.model.floors,
            bedrooms: project.model.bedrooms,
            bathrooms: project.model.bathrooms,
            roadDirection: project.model.roadDirection ?? 0,
            typologyHint: null,
            seed,
            carportCars: project.model.carportCars,
            strictV2: true,
          });
          setInfeasibleReasons(prog.infeasibleReasons);
          setCompromiseOptions(prog.compromiseOptions);
        } else {
          setInfeasibleReasons([]);
          setCompromiseOptions([]);
        }
      } catch (e) {
        toast?.("Generator gagal", e instanceof Error ? e.message : "Coba lagi.", "danger");
      } finally {
        setGenLoading(false);
      }
    },
    [engine, project.model, toast],
  );

  useEffect(() => {
    void runGenerator(false);
  }, [runGenerator]);

  const screenToWorld = useCallback(
    (screenX: number, screenY: number): Pt => {
      const svg = svgRef.current;
      if (!svg) return { x: 0, y: 0 };
      if (typeof svg.createSVGPoint === "function" && typeof svg.getScreenCTM === "function") {
        const pt = svg.createSVGPoint();
        pt.x = screenX;
        pt.y = screenY;
        const ctm = svg.getScreenCTM();
        if (ctm) {
          const transformed = pt.matrixTransform(ctm.inverse());
          return {
            x: round2(transformed.x),
            y: round2(transformed.y),
          };
        }
      }
      const rect = svg.getBoundingClientRect();
      const vx = box.x - 1.5 - pan.x;
      const vy = box.y - 1.5 - pan.y;
      const vw = (box.w + 3) / zoom;
      const vh = (box.h + 3) / zoom;
      const relX = rect.width > 0 ? (screenX - rect.left) / rect.width : 0;
      const relY = rect.height > 0 ? (screenY - rect.top) / rect.height : 0;
      return { x: round2(vx + relX * vw), y: round2(vy + relY * vh) };
    },
    [box.x, box.y, box.w, box.h, pan.x, pan.y, zoom],
  );

  const applySnap = useCallback(
    (pt: Pt, excludeRoomId?: string): { snapped: Pt; guides: { x?: number; y?: number } } => {
      let sx = pt.x;
      let sy = pt.y;
      const guides: { x?: number; y?: number } = {};

      if (!snapGrid) return { snapped: pt, guides };

      sx = Math.round(sx * 10) / 10;
      sy = Math.round(sy * 10) / 10;

      const threshold = 0.15;
      for (const r of rooms) {
        if (r.id === excludeRoomId) continue;
        const b = boundingBox(r.polygon);
        const xTargets = [b.x, b.x + b.w];
        const yTargets = [b.y, b.y + b.h];

        for (const xt of xTargets) {
          if (Math.abs(sx - xt) <= threshold) {
            sx = xt;
            guides.x = xt;
            break;
          }
        }
        for (const yt of yTargets) {
          if (Math.abs(sy - yt) <= threshold) {
            sy = yt;
            guides.y = yt;
            break;
          }
        }
      }

      return { snapped: { x: round2(sx), y: round2(sy) }, guides };
    },
    [rooms, snapGrid],
  );

  const handlePointerDown = useCallback(
    (
      e: React.PointerEvent,
      gestureMode: "move" | "resize" | "vertex" | "pan",
      roomId?: string,
      side?: "kanan" | "kiri" | "atas" | "bawah",
      vertexIdx?: number,
    ) => {
      if (e.button !== 0) return;
      if (gestureMode !== "pan") {
        e.stopPropagation();
      }

      const captureTarget = containerRef.current ?? (e.currentTarget as HTMLElement | SVGElement);
      try {
        captureTarget.setPointerCapture(e.pointerId);
      } catch {
        // Abaikan bila setPointerCapture tidak didukung di lingkungan test
      }

      const world = screenToWorld(e.clientX, e.clientY);
      gesture.current = {
        active: true,
        hasMoved: false,
        mode: gestureMode,
        id: roomId,
        side,
        vertexIdx,
        startScreen: { x: e.clientX, y: e.clientY },
        startWorld: world,
        startPan: { ...pan },
        originDraft: cloneDraft(draft),
      };

      if (roomId && gestureMode !== "pan") {
        setSelectedId(roomId);
      }
    },
    [draft, pan, screenToWorld],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      const g = gesture.current;
      if (!g.active) return;

      const distScreen = Math.hypot(e.clientX - g.startScreen.x, e.clientY - g.startScreen.y);
      if (!g.hasMoved && distScreen < 4) {
        return;
      }
      g.hasMoved = true;

      if (g.mode === "pan") {
        const rect = svgRef.current?.getBoundingClientRect();
        const vw = (box.w + 3) / zoom;
        const vh = (box.h + 3) / zoom;
        const meterPerPxX = rect && rect.width > 0 ? vw / rect.width : 1 / (zoom * 40);
        const meterPerPxY = rect && rect.height > 0 ? vh / rect.height : 1 / (zoom * 40);
        const dx = (e.clientX - g.startScreen.x) * meterPerPxX;
        const dy = (e.clientY - g.startScreen.y) * meterPerPxY;
        setPan({ x: g.startPan.x + dx, y: g.startPan.y + dy });
        return;
      }

      const curWorld = screenToWorld(e.clientX, e.clientY);
      const { snapped, guides } = applySnap(curWorld, g.id);
      setSnapGuides(guides);

      if (g.mode === "move" && g.id) {
        const draggingRoom = g.originDraft.rooms.find((r) => r.id === g.id);
        if (draggingRoom) {
          const b = boundingBox(draggingRoom.polygon);
          const dx = snapped.x - g.startWorld.x;
          const dy = snapped.y - g.startWorld.y;
          setGhostBox({ x: b.x + dx, y: b.y + dy, w: b.w, h: b.h });

          const target = rooms.find((r) => {
            if (r.id === g.id) return false;
            const tb = boundingBox(r.polygon);
            return (
              snapped.x >= tb.x &&
              snapped.x <= tb.x + tb.w &&
              snapped.y >= tb.y &&
              snapped.y <= tb.y + tb.h
            );
          });

          if (target) {
            const tb = boundingBox(target.polygon);
            const rx = (snapped.x - tb.x) / tb.w;
            const ry = (snapped.y - tb.y) / tb.h;
            if (rx >= 0.25 && rx <= 0.75 && ry >= 0.25 && ry <= 0.75) {
              setDropTarget({ roomId: target.id, zone: "tengah" });
            } else {
              const dL = rx;
              const dR = 1 - rx;
              const dT = ry;
              const dB = 1 - ry;
              const min = Math.min(dL, dR, dT, dB);
              const zone = min === dL ? "kiri" : min === dR ? "kanan" : min === dT ? "atas" : "bawah";
              setDropTarget({ roomId: target.id, zone });
            }
          } else {
            setDropTarget(null);
          }
        }
      } else if (g.mode === "resize" && g.id && g.side) {
        const dx = snapped.x - g.startWorld.x;
        const dy = snapped.y - g.startWorld.y;
        const delta = g.side === "kanan" ? dx : g.side === "kiri" ? -dx : g.side === "bawah" ? dy : -dy;

        const res = reflowResize(g.originDraft.rooms, fp, safeLevel, g.id, g.side, delta, {
          allowExpandFootprint: false,
        });
        setDraft((prev) => ({ ...prev, rooms: res.rooms }));
      } else if (g.mode === "vertex" && g.id && g.vertexIdx !== undefined) {
        const res = reflowMoveSharedVertex(
          g.originDraft.rooms,
          fp,
          safeLevel,
          g.id,
          g.vertexIdx,
          snapped,
        );
        setDraft((prev) => ({ ...prev, rooms: res.rooms }));
      }
    },
    [applySnap, box.h, box.w, fp, safeLevel, rooms, screenToWorld, zoom],
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent) => {
      const g = gesture.current;
      if (!g.active) return;
      g.active = false;

      setSnapGuides(null);
      setGhostBox(null);
      setDropTarget(null);

      if (!g.hasMoved) {
        return;
      }

      if (g.mode === "move" && g.id) {
        const curWorld = screenToWorld(e.clientX, e.clientY);
        const { snapped } = applySnap(curWorld, g.id);
        const res = reflowMoveRoom(g.originDraft.rooms, fp, safeLevel, g.id, snapped);
        const nextDraft = rebuildOpeningsIfAuto(g.originDraft, { ...g.originDraft, rooms: res.rooms });
        setPast((p) => [...p.slice(-99), g.originDraft]);
        setFuture([]);
        setDraft(nextDraft);
      } else if (g.mode === "resize" || g.mode === "vertex") {
        setPast((p) => [...p.slice(-99), g.originDraft]);
        setFuture([]);
        setDraft((prev) => rebuildOpeningsIfAuto(g.originDraft, prev));
      }
    },
    [applySnap, fp, safeLevel, rebuildOpeningsIfAuto, screenToWorld],
  );

  // Operasi ruang & bukaan
  const addRoom = useCallback(
    (fungsi: RoomFunction, label: string) => {
      const res = reflowAddRoom(draft.rooms, fp, safeLevel, fungsi, label);
      pushDraft({ ...draft, rooms: res.rooms });
      toast?.("Ruangan ditambahkan", label);
    },
    [draft, fp, safeLevel, pushDraft, toast],
  );

  const removeRoom = useCallback(
    (roomId: string) => {
      const res = reflowRemoveRoom(draft.rooms, fp, safeLevel, roomId);
      pushDraft({ ...draft, rooms: res.rooms });
      if (selectedId === roomId) setSelectedId(null);
      toast?.("Ruangan dihapus", "Ruangan sekitar mengisi kekosongan.");
    },
    [draft, fp, safeLevel, pushDraft, selectedId, toast],
  );

  const rotateSelectedRoom = useCallback(
    (roomId: string) => {
      pushDraft({ ...draft, rooms: rotateRoom(draft.rooms, roomId) });
    },
    [draft, pushDraft],
  );

  const swapSelectedRoom = useCallback(
    (roomId: string) => {
      const target = rooms.find((r) => r.id !== roomId);
      if (!target) return;
      const res = reflowSwapRooms(draft.rooms, fp, safeLevel, roomId, target.id);
      pushDraft({ ...draft, rooms: res.rooms });
      toast?.("Posisi ditukar", `Dengan ${target.name}.`);
    },
    [draft, fp, safeLevel, pushDraft, rooms, toast],
  );

  const setSelectedRoomSize = useCallback(
    (roomId: string, w: number, h: number) => {
      if (!(w > 0 && h > 0)) return;
      const res = reflowSetRoomSize(draft.rooms, fp, safeLevel, roomId, w, h);
      pushDraft({ ...draft, rooms: res.rooms });
    },
    [draft, fp, safeLevel, pushDraft],
  );

  const copyLevel1To2 = useCallback(() => {
    pushDraft({ ...draft, rooms: copyLevel(draft.rooms, 0, 1) });
  }, [draft, pushDraft]);

  const placeOpeningOnEdge = useCallback(
    (roomId: string, edgeIdx: number, clickPt?: Pt, type: OpeningType = openingKind) => {
      const room = rooms.find((r) => r.id === roomId);
      if (!room) return;
      const edges = polygonEdges(room.polygon);
      const edge = edges[edgeIdx];
      if (!edge || edge.length < 0.45) {
        toast?.("Dinding terlalu pendek", "Pilih segmen dinding minimal 0,45 m.", "warning");
        return;
      }
      const targetW =
        type === "bouvenlight" ? 0.6 : type === "jendela" ? 1.0 : type === "pintu_geser" ? 0.9 : 0.85;
      const actualW = round2(Math.min(targetW, edge.length * 0.82));
      const halfRatio = actualW / (2 * edge.length);

      let tCenter = 0.5;
      if (clickPt) {
        const dx = edge.b.x - edge.a.x;
        const dy = edge.b.y - edge.a.y;
        const len2 = dx * dx + dy * dy;
        if (len2 > 1e-9) {
          tCenter = ((clickPt.x - edge.a.x) * dx + (clickPt.y - edge.a.y) * dy) / len2;
        }
      }
      const minT = Math.min(0.5, halfRatio + 0.04);
      const maxT = Math.max(0.5, 1 - halfRatio - 0.04);
      tCenter = Math.max(minT, Math.min(maxT, tCenter));
      const t0 = Math.max(0, tCenter - halfRatio);
      const t1 = Math.min(1, tCenter + halfRatio);

      const x1 = round2(edge.a.x + (edge.b.x - edge.a.x) * t0);
      const y1 = round2(edge.a.y + (edge.b.y - edge.a.y) * t0);
      const x2 = round2(edge.a.x + (edge.b.x - edge.a.x) * t1);
      const y2 = round2(edge.a.y + (edge.b.y - edge.a.y) * t1);

      const segPoly = [
        { x: x1, y: y1 },
        { x: x2, y: y2 },
      ];
      const neighbor = rooms.find(
        (other) => other.id !== room.id && sharedEdgeLength(other.polygon, segPoly) > 0.25,
      );
      const roomIds = neighbor ? [room.id, neighbor.id] : [room.id];

      const currentOps = draft.openings?.length ? draft.openings : effectiveOpenings;
      const newOp: Opening = {
        id: `op-manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        roomIds,
        wallSegment: { x1, y1, x2, y2 },
        type,
        kind: type === "jendela" || type === "bouvenlight" ? "jendela" : "pintu",
        width: actualW,
        height: type === "bouvenlight" ? 0.5 : type === "jendela" ? 1.2 : 2.0,
        swing: type === "pintu" ? "in" : "none",
        level: safeLevel,
        toExterior: !neighbor,
      };
      pushDraft({
        ...draft,
        openings: [...currentOps, newOp],
      });
      toast?.(
        type === "jendela" || type === "bouvenlight" ? "Jendela dipasang" : "Pintu dipasang",
        `${room.name} (${actualW} m)`,
      );
    },
    [draft, effectiveOpenings, safeLevel, openingKind, pushDraft, rooms, toast],
  );

  const removeOpening = useCallback(
    (openingId: string) => {
      const currentOps = draft.openings?.length ? draft.openings : effectiveOpenings;
      pushDraft({
        ...draft,
        openings: currentOps.filter((o) => o.id !== openingId),
      });
      toast?.("Bukaan dihapus");
    },
    [draft, effectiveOpenings, pushDraft, toast],
  );

  const selectAlternative = useCallback(
    (alt: LayoutAlternative) => {
      pushDraft({
        rooms: alt.rooms,
        levels: alt.levels,
        seed: alt.seed,
        typology: alt.typology,
        openings: alt.openings,
        furniture: alt.furniture,
        outdoorFeatures: alt.outdoorFeatures,
        gardens: alt.gardens,
        bioclimatic: alt.bioclimatic,
        mep: alt.mep,
        mepTakeoff: alt.mepTakeoff,
      });
      setActiveAlt(alt);
      if (autoOpenArchNotes) {
        setShowArchNotes(true);
      }
      setSelectedId(null);
      toast?.(`Denah ${alt.typology} dipilih`, "Tekan 'Terapkan' untuk menyimpan ke proyek.");
    },
    [autoOpenArchNotes, pushDraft, toast],
  );

  const handleApplySuggestion = useCallback(
    (issue: LayoutIssue) => {
      if (issue.actionType === "expand-room" && issue.roomIds[0]) {
        const r = reflowResize(draft.rooms, fp, safeLevel, issue.roomIds[0], "kanan", 0.4);
        pushDraft({ ...draft, rooms: r.rooms });
        toast?.("Ruangan diperlebar", "Tetangga di sekitarnya menyerap pergeseran.");
      } else if (issue.actionType === "expand-footprint") {
        setExpandFpOpen(true);
      } else if (issue.actionType === "group-plumbing" && issue.roomIds[0]) {
        const otherWet = rooms.find((r) => r.wet && r.id !== issue.roomIds[0]);
        if (otherWet) {
          const res = reflowSwapRooms(draft.rooms, fp, safeLevel, issue.roomIds[0], otherWet.id);
          pushDraft({ ...draft, rooms: res.rooms });
          toast?.("Area basah dikelompokkan", "Posisi didekatkan.");
        }
      } else if (issue.actionType === "shift-exterior" && issue.roomIds[0]) {
        const res = reflowResize(draft.rooms, fp, safeLevel, issue.roomIds[0], "kanan", 0.3);
        pushDraft({ ...draft, rooms: res.rooms });
      }
    },
    [draft, fp, safeLevel, pushDraft, rooms, toast],
  );

  const handleIgnoreIssue = useCallback((issue: LayoutIssue) => {
    setIgnoredIssues((prev) => new Set([...prev, issue.code]));
  }, []);

  const handleApplyExpandFootprint = useCallback(() => {
    const res = reflowExpandFootprint(project.model, draft.rooms, fpDelta.dx, fpDelta.dy);
    pushDraft({
      ...draft,
      rooms: res.rooms,
      levels: res.model.levels,
    });
    setExpandFpOpen(false);
    toast?.("Bangunan diperluas", `Luas bertambah ${res.areaDelta > 0 ? "+" : ""}${res.areaDelta} m².`);
  }, [draft, fpDelta.dx, fpDelta.dy, project.model, pushDraft, toast]);

  const activeIssues = useMemo(
    () => issues.filter((i) => !ignoredIssues.has(i.code)),
    [issues, ignoredIssues],
  );
  const visibleIssues = activeIssues.slice(0, 3);
  const hiddenIssuesCount = activeIssues.length - visibleIssues.length;

  const shownAlt = useMemo(
    () => activeAlt ?? alternatives.find((a) => a.typology === draft.typology) ?? alternatives[0] ?? null,
    [activeAlt, alternatives, draft.typology],
  );

  const rabDelta = useMemo(() => {
    if (!baselineRab || !draftRab) return 0;
    return draftRab.total - baselineRab.total;
  }, [baselineRab, draftRab]);

  const materialDeltas = useMemo(
    () => computeMaterialDeltas(baselineRab, draftRab),
    [baselineRab, draftRab],
  );

  return {
    draft,
    setDraft,
    savedBaseline,
    dirty,
    past,
    future,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    pushDraft,
    undo,
    redo,
    resetDraft,
    applyDraft,
    level: safeLevel,
    setLevel,
    fp,
    box,
    rooms,
    selectedId,
    setSelectedId,
    selected,
    mode,
    setMode,
    openingKind,
    setOpeningKind,
    snapGrid,
    setSnapGrid,
    showSymbols,
    setShowSymbols,
    showFurniture,
    setShowFurniture,
    zoom,
    setZoom,
    pan,
    setPan,
    zoomToFit,
    alternatives,
    infeasibleReasons,
    compromiseOptions,
    activeAlt,
    shownAlt,
    showArchNotes,
    setShowArchNotes,
    genLoading,
    runGenerator,
    selectAlternative,
    issues,
    activeIssues,
    visibleIssues,
    hiddenIssuesCount,
    expandWarnings,
    setExpandWarnings,
    handleApplySuggestion,
    handleIgnoreIssue,
    expandFpOpen,
    setExpandFpOpen,
    fpDelta,
    setFpDelta,
    handleApplyExpandFootprint,
    snapGuides,
    dropTarget,
    ghostBox,
    svgRef,
    containerRef,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    effectiveOpenings,
    effectiveFurniture,
    addRoom,
    removeRoom,
    rotateSelectedRoom,
    swapSelectedRoom,
    setSelectedRoomSize,
    copyLevel1To2,
    placeOpeningOnEdge,
    removeOpening,
    baselineRab,
    draftRab,
    rabDelta,
    materialDeltas,
    rabComputing,
  };
}
