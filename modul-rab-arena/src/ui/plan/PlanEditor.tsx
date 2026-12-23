import { useEffect, useId, useState, type MutableRefObject } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  DoorOpen,
  Grid3x3,
  Layers,
  Maximize2,
  MousePointer2,
  Move,
  MoveHorizontal,
  Plus,
  Redo2,
  RefreshCw,
  RotateCw,
  Save,
  SlidersHorizontal,
  Sofa,
  Sparkles,
  Trash2,
  Undo2,
  WandSparkles,
  Zap,
} from "lucide-react";
import type {
  FurnitureItem,
  LayoutAlternative,
  LayoutTypology,
  Level,
  Opening,
  OpeningType,
  Project,
  RabResult,
  Room,
  BuildingModel,
  ToastMessage,
} from "../../data/types";
import type { EngineClient } from "../../integration/engineClient";
import { ROOM_MIN, neighborSummary } from "../../geometry/solver";
import { boundingBox, polygonArea, polygonEdges, round2, type Pt } from "../../geometry/polygon";
import { computeAxisDimensions, computeRoomLabelLayouts } from "../../viz3d/labelLayout";
import { PlanSymbolsLayer } from "../../viz3d/planSymbols";
import type { PlanLayer } from "../../viz3d/planSymbols";
import { Badge, Button, Card, Eyebrow, Modal, inputClass } from "../components";
import { ScreenTitle } from "../Shell";
import { numberId, rupiah, shortRupiah } from "../format";
import { cn } from "../../utils/cn";
import { ROOM_PALETTE, usePlanEditor, type MaterialDelta } from "./usePlanEditor";

export interface PlanEditorProps {
  project: Project;
  variant: "inline" | "full";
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
  onDirtyChange?: (dirty: boolean) => void;
  editorActionsRef?: MutableRefObject<{
    apply: () => void;
    reset: () => void;
  } | null>;
  onAfterApplyFull?: () => void;
  level?: number;
  onLevelChange?: (level: number) => void;
}

const OPENING_TYPES: { id: OpeningType; label: string }[] = [
  { id: "pintu", label: "Pintu" },
  { id: "jendela", label: "Jendela" },
  { id: "pintu_geser", label: "Geser" },
  { id: "bouvenlight", label: "Bouven" },
];

function formatDeltaVolume(m: MaterialDelta): string {
  if (Math.abs(m.deltaVolume) <= 0.01) return `0 ${m.unit}`;
  const decimals = m.unit === "unit" || m.unit === "set" || m.unit === "titik" ? 0 : 1;
  const sign = m.deltaVolume > 0 ? "+" : "−";
  return `${sign}${numberId(Math.abs(m.deltaVolume), decimals)} ${m.unit}`;
}

function AlternativesGrid({
  alternatives,
  onSelect,
  showNotes,
}: {
  alternatives: LayoutAlternative[];
  onSelect: (alt: LayoutAlternative) => void;
  showNotes: boolean;
}) {
  return (
    <div className={cn("grid gap-2.5 sm:grid-cols-3", !showNotes && "gap-2")}>
      {alternatives.map((alt) => (
        <button
          key={alt.id}
          type="button"
          onClick={() => onSelect(alt)}
          className="group flex flex-col rounded-xl border border-line bg-white p-2.5 text-left transition-all hover:border-[#A7D7C6] hover:bg-[#F7FCF9]"
        >
          <div className="relative mb-2 h-24 w-full overflow-hidden rounded-lg bg-[#F5F8F6]">
            <svg viewBox="0 0 100 80" className="h-full w-full">
              {alt.levels[0]?.footprint.points && (
                <polygon
                  points={alt.levels[0].footprint.points
                    .map((p) => `${p.x * 6 + 10},${p.y * 6 + 10}`)
                    .join(" ")}
                  fill="#FFFFFF"
                  stroke="#157F5F"
                  strokeWidth="1.5"
                />
              )}
              {alt.rooms
                .filter((r) => r.level === 0)
                .map((r) => (
                  <polygon
                    key={r.id}
                    points={r.polygon.map((p) => `${p.x * 6 + 10},${p.y * 6 + 10}`).join(" ")}
                    fill={r.wet ? "#DCEEF6" : "#EAF4EE"}
                    stroke="#5F7068"
                    strokeWidth="0.8"
                  />
                ))}
            </svg>
            <span className="absolute bottom-1 right-1 rounded-md bg-white/90 px-1.5 py-0.5 text-[9px] font-bold text-ink">
              Skor {alt.score.total}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="font-extrabold capitalize text-ink group-hover:text-accent">
              Tipologi {alt.typology}
            </p>
            {showNotes && alt.feasible === false && <Badge tone="amber">Luas Padat</Badge>}
          </div>
          <p className="mt-0.5 text-[11px] text-label">{alt.label}</p>
          {showNotes ? (
            <>
              {alt.architectNotes && alt.architectNotes.length > 0 && (
                <ul className="mt-1.5 space-y-0.5 text-[10px] leading-snug text-muted">
                  {alt.architectNotes.slice(0, 3).map((note, idx) => (
                    <li key={idx}>• {note}</li>
                  ))}
                </ul>
              )}
              {alt.feasible === false && alt.feasibilityReasons && alt.feasibilityReasons.length > 0 && (
                <div className="mt-1.5 rounded-lg bg-[#FFFBEB] px-2 py-1 text-[9.5px] font-medium text-[#92400E]">
                  {alt.feasibilityReasons.map((reason, idx) => (
                    <p key={idx}>{reason}</p>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="mt-2 flex flex-wrap gap-1 text-[10px]">
              <Badge tone="neutral">{alt.rooms.length} Ruang</Badge>
              <Badge tone="neutral">{numberId(alt.area, 1)} m²</Badge>
            </div>
          )}
        </button>
      ))}
    </div>
  );
}

export function PlanEditor({
  project,
  variant,
  engine,
  onApplyLayout,
  toast,
  initialRab = null,
  onDirtyChange,
  editorActionsRef,
  onAfterApplyFull,
  level: controlledLevel,
  onLevelChange,
}: PlanEditorProps) {
  const isInline = variant === "inline";
  const editor = usePlanEditor({
    project,
    engine,
    onApplyLayout,
    toast,
    initialRab,
    autoOpenArchNotes: !isInline,
  });

  const patternBaseId = useId().replace(/:/g, "");
  const [addOpen, setAddOpen] = useState(false);
  const [altModalOpen, setAltModalOpen] = useState(false);
  const [archNotesModalOpen, setArchNotesModalOpen] = useState(false);
  const [roomSheetOpen, setRoomSheetOpen] = useState(false);
  const [confirmApply, setConfirmApply] = useState(false);
  const [popoverCollapsed, setPopoverCollapsed] = useState(false);
  const [mepLayers, setMepLayers] = useState<Record<PlanLayer, boolean>>({ architecture: true, garden: true, lighting: true, power: true, plumbing: true, structure: true });

  const activeLevel = controlledLevel !== undefined ? Math.min(controlledLevel, Math.max(0, editor.draft.levels.length - 1)) : editor.level;

  useEffect(() => {
    if (controlledLevel !== undefined && controlledLevel !== editor.level) {
      editor.setLevel(controlledLevel);
    }
  }, [controlledLevel, editor.level, editor.setLevel]);

  const setLevelSynced = (idx: number) => {
    editor.setLevel(idx);
    onLevelChange?.(idx);
  };

  useEffect(() => {
    onDirtyChange?.(editor.dirty);
  }, [editor.dirty, onDirtyChange]);

  useEffect(() => {
    if (!editorActionsRef) return;
    editorActionsRef.current = {
      apply: editor.applyDraft,
      reset: editor.resetDraft,
    };
    return () => {
      editorActionsRef.current = null;
    };
  }, [editorActionsRef, editor.applyDraft, editor.resetDraft]);

  const { box, fp, rooms, selected, shownAlt, draftRab, rabDelta, materialDeltas } = editor;

  const convertClickToWorld = (e: React.MouseEvent): Pt => {
    const svg = editor.svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    if (typeof svg.createSVGPoint === "function" && typeof svg.getScreenCTM === "function") {
      const pt = svg.createSVGPoint();
      pt.x = e.clientX;
      pt.y = e.clientY;
      const ctm = svg.getScreenCTM();
      if (ctm) {
        const t = pt.matrixTransform(ctm.inverse());
        return { x: round2(t.x), y: round2(t.y) };
      }
    }
    const rect = svg.getBoundingClientRect();
    const vx = box.x - 1.5 - editor.pan.x;
    const vy = box.y - 1.5 - editor.pan.y;
    const vw = (box.w + 3) / editor.zoom;
    const vh = (box.h + 3) / editor.zoom;
    const relX = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
    const relY = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5;
    return { x: round2(vx + relX * vw), y: round2(vy + relY * vh) };
  };

  const renderCanvas = () => (
    <div
      ref={editor.containerRef}
      className={cn(
        "relative w-full select-none overflow-hidden bg-[#EEF5F1]",
        isInline ? "min-h-0 flex-1" : "min-h-[380px] sm:min-h-[440px]",
      )}
      onPointerDown={(e) => editor.handlePointerDown(e, "pan")}
      onPointerMove={editor.handlePointerMove}
      onPointerUp={editor.handlePointerUp}
      onPointerCancel={editor.handlePointerUp}
      style={{ touchAction: "none" }}
    >
      {/* Mode Full: Toggle Simbol & Furnitur + Panah Utara di dalam kanvas */}
      {!isInline && (
        <>
          <div
            className="absolute left-3 top-3 z-10 flex items-center gap-1.5"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => editor.setShowSymbols((v) => !v)}
              aria-pressed={editor.showSymbols}
              className={cn(
                "rounded-full border px-2.5 py-1 text-[10px] font-bold shadow-sm transition-colors",
                editor.showSymbols
                  ? "border-[#A7D7C6] bg-[#E9F6F0] text-accent"
                  : "border-white/80 bg-white/90 text-muted",
              )}
            >
              Simbol
            </button>
            <button
              type="button"
              onClick={() => editor.setShowFurniture((v) => !v)}
              aria-pressed={editor.showFurniture}
              className={cn(
                "rounded-full border px-2.5 py-1 text-[10px] font-bold shadow-sm transition-colors",
                editor.showFurniture
                  ? "border-[#A7D7C6] bg-[#E9F6F0] text-accent"
                  : "border-white/80 bg-white/90 text-muted",
              )}
            >
              Furnitur
            </button>
            <button
              type="button"
              onClick={() => editor.setMode(editor.mode === "opening" ? "move" : "opening")}
              aria-pressed={editor.mode === "opening"}
              className={cn(
                "rounded-full border px-2.5 py-1 text-[10px] font-bold shadow-sm transition-colors",
                editor.mode === "opening"
                  ? "border-[#A7D7C6] bg-[#E9F6F0] text-accent"
                  : "border-white/80 bg-white/90 text-muted",
              )}
            >
              Bukaan
            </button>
          </div>
          <div
            className="pointer-events-none absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-[#D7E1DC] bg-white/90 shadow-sm"
            aria-hidden
          >
            <svg viewBox="-14 -14 28 28" className="h-6 w-6">
              <g transform={`rotate(${-(project.model.roadDirection ?? 0)})`}>
                <path d="M0 -10 L3.5 1 L0 -1.5 L-3.5 1 Z" fill="#157F5F" />
              </g>
              <text x="0" y="10" textAnchor="middle" fontSize="7" fontWeight="700" fill="#5B6B7A">
                U
              </text>
            </svg>
          </div>
        </>
      )}

      {/* Mode Inline: Level Switcher + Kompas mini di pojok kanan atas kanvas */}
      {isInline && (
        <div
          className="pointer-events-none absolute right-2 top-2 z-10 flex items-center gap-1"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {editor.draft.levels.length > 1 && (
            <div className="pointer-events-auto flex gap-0.5 rounded-lg border border-white/80 bg-white/95 p-0.5 shadow-sm">
              {editor.draft.levels.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setLevelSynced(idx)}
                  aria-pressed={activeLevel === idx}
                  className={cn(
                    "min-h-[36px] min-w-[36px] rounded-md px-2 text-[10.5px] font-bold sm:min-h-[30px] sm:min-w-[30px]",
                    activeLevel === idx ? "bg-ink text-white" : "text-muted hover:bg-[#EEF3F0]",
                  )}
                >
                  L{idx + 1}
                </button>
              ))}
            </div>
          )}
          <div
            className="pointer-events-none flex h-7 w-7 items-center justify-center rounded-full border border-[#D7E1DC] bg-white/90 shadow-sm"
            aria-hidden
          >
            <svg viewBox="-14 -14 28 28" className="h-5 w-5">
              <g transform={`rotate(${-(project.model.roadDirection ?? 0)})`}>
                <path d="M0 -10 L3.5 1 L0 -1.5 L-3.5 1 Z" fill="#157F5F" />
              </g>
              <text x="0" y="10" textAnchor="middle" fontSize="7" fontWeight="700" fill="#5B6B7A">
                U
              </text>
            </svg>
          </div>
        </div>
      )}

      {/* Sub-bar mode Pasang Pintu/Jendela (inline & full) */}
      {editor.mode === "opening" && (
        <div
          className={cn(
            "absolute z-10 flex flex-wrap items-center gap-1 rounded-xl border border-[#A7D7C6] bg-white/95 px-2 py-1 shadow-md backdrop-blur",
            isInline ? "bottom-2 right-2" : "left-3 top-12",
          )}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <span className="text-[10px] font-bold text-accent">Pasang:</span>
          {OPENING_TYPES.map((ot) => (
            <button
              key={ot.id}
              type="button"
              onClick={() => editor.setOpeningKind(ot.id)}
              aria-pressed={editor.openingKind === ot.id}
              className={cn(
                "min-h-[36px] rounded-lg px-2.5 py-1 text-[10.5px] font-bold sm:min-h-[26px] sm:px-2 sm:text-[10px]",
                editor.openingKind === ot.id
                  ? "bg-accent text-white"
                  : "bg-[#F1F6F3] text-muted hover:text-ink",
              )}
            >
              {ot.label}
            </button>
          ))}
          <span className="hidden text-[9.5px] text-label sm:inline">· Ketuk dinding</span>
        </div>
      )}

      {/* Pill Aksi Ruangan Terpilih di Inline */}
      {isInline && selected && editor.mode !== "opening" && (
        <div
          className="absolute bottom-2 right-2 z-10 flex items-center gap-1 rounded-xl border border-line bg-white/95 px-2 py-1 text-[10.5px] shadow-md backdrop-blur"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <span className="max-w-[110px] truncate font-extrabold text-ink">{selected.name}</span>
          <span className="text-[10px] text-muted">
            {polygonArea(selected.polygon).toFixed(1)} m²
          </span>
          <button
            type="button"
            aria-label="Detail ukuran ruangan"
            onClick={() => setRoomSheetOpen(true)}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-line bg-[#F8FAF9] px-2 text-[10px] font-bold text-ink hover:border-[#A7D7C6] sm:min-h-[28px] sm:px-1.5"
          >
            <SlidersHorizontal className="h-3 w-3" /> Ukuran
          </button>
          <button
            type="button"
            aria-label="Hapus ruangan terpilih"
            onClick={() => editor.removeRoom(selected.id)}
            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md bg-[#FEF2F2] text-danger hover:bg-[#FEE2E2] sm:min-h-[28px] sm:min-w-[28px]"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Catatan Arsitektur & Kelayakan (hanya overlay di kanvas mode full; di inline tampil lewat modal dari bar atas agar tidak menutupi kanvas 360px) */}
      {!isInline && shownAlt && (
        !editor.showArchNotes ? (
          <div
            className="absolute bottom-2 left-2 z-10 flex items-center gap-1.5"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => editor.setShowArchNotes(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white/95 px-2.5 py-1 text-[10px] font-bold text-ink shadow-sm hover:border-[#A7D7C6]"
            >
              Catatan Arsitek
              {shownAlt.feasible === false && (
                <span className="rounded-full bg-[#FEF3C7] px-1.5 py-0.5 text-[9px] font-bold text-[#92400E]">
                  Luas Padat
                </span>
              )}
            </button>
          </div>
        ) : (
          <div
            className="absolute bottom-2 left-2 right-2 z-20 max-h-[146px] overflow-y-auto rounded-xl border border-line bg-white/95 p-2.5 text-[10.5px] shadow-md backdrop-blur"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="mb-1 flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-extrabold capitalize text-ink">
                  Tipologi {shownAlt.typology}
                </span>
                {shownAlt.feasible === false && <Badge tone="amber">Luas Padat</Badge>}
              </div>
              <button
                type="button"
                onClick={() => editor.setShowArchNotes(false)}
                className="rounded-md px-1.5 py-0.5 text-[10px] font-bold text-muted hover:text-ink"
              >
                Tutup
              </button>
            </div>
            {shownAlt.architectNotes && shownAlt.architectNotes.length > 0 && (
              <ul className="space-y-0.5 leading-snug text-muted">
                {shownAlt.architectNotes.map((note, idx) => (
                  <li key={idx}>• {note}</li>
                ))}
              </ul>
            )}
            {shownAlt.feasible === false &&
              shownAlt.feasibilityReasons &&
              shownAlt.feasibilityReasons.length > 0 && (
                <div className="mt-1.5 rounded-lg bg-[#FFFBEB] px-2 py-1 text-[10px] font-medium text-[#92400E]">
                  {shownAlt.feasibilityReasons.map((reason, idx) => (
                    <p key={idx}>{reason}</p>
                  ))}
                </div>
              )}
          </div>
        )
      )}

      <svg
        ref={editor.svgRef}
        viewBox={`${box.x - 1.5 - editor.pan.x} ${box.y - 1.5 - editor.pan.y} ${(box.w + 3) / editor.zoom} ${(box.h + 3) / editor.zoom}`}
        className="h-full w-full"
        role="application"
        aria-label={
          isInline
            ? `Denah lantai ${activeLevel + 1}, ${rooms.length} ruangan. Seret untuk memindahkan atau tarik tepi untuk mengubah ukuran.`
            : "Denah interaktif. Seret untuk memindahkan atau tarik tepi untuk mengubah ukuran."
        }
      >
        <defs>
          <pattern id={`${patternBaseId}-sub`} width="0.1" height="0.1" patternUnits="userSpaceOnUse">
            <path d="M 0.1 0 L 0 0 0 0.1" fill="none" stroke="#157F5F" strokeOpacity=".04" strokeWidth="0.01" />
          </pattern>
          <pattern id={`${patternBaseId}-main`} width="1.0" height="1.0" patternUnits="userSpaceOnUse">
            <rect width="1.0" height="1.0" fill={`url(#${patternBaseId}-sub)`} />
            <path d="M 1.0 0 L 0 0 0 1.0" fill="none" stroke="#157F5F" strokeOpacity=".12" strokeWidth="0.03" />
          </pattern>
        </defs>

        <rect x={box.x - 20} y={box.y - 20} width={box.w + 40} height={box.h + 40} fill="#F8FAF9" />
        <rect
          x={box.x - 20}
          y={box.y - 20}
          width={box.w + 40}
          height={box.h + 40}
          fill={`url(#${patternBaseId}-main)`}
        />

        {/* Batas Footprint Bangunan */}
        {fp.length >= 3 && (
          <polygon
            points={fp.map((p) => `${p.x},${p.y}`).join(" ")}
            fill="#FFFFFF"
            stroke="#157F5F"
            strokeWidth="0.16"
            strokeLinejoin="round"
          />
        )}

        {/* Fitur Luar Bangunan (Kolam / Taman) di Lantai Dasar */}
        {activeLevel === 0 &&
          (editor.draft.outdoorFeatures ?? []).map((feat) => {
            const fb = boundingBox(feat.polygon);
            const isPool = feat.kind === "kolam_renang";
            return (
              <g key={feat.id}>
                <polygon
                  points={feat.polygon.map((p) => `${p.x},${p.y}`).join(" ")}
                  fill={isPool ? "#CFEAF7" : "#E5F2E9"}
                  stroke={isPool ? "#38BDF8" : "#86EFAC"}
                  strokeWidth="0.06"
                  strokeDasharray={isPool ? undefined : "0.18 0.1"}
                />
                <text
                  x={fb.x + fb.w / 2}
                  y={fb.y + fb.h / 2}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize="0.28"
                  fontWeight="700"
                  fill={isPool ? "#0369A1" : "#166534"}
                >
                  {feat.label}
                </text>
              </g>
            );
          })}

        {/* Ruangan-ruangan Denah */}
        {rooms.map((room) => {
          const isSel = room.id === editor.selectedId;
          const area = polygonArea(room.polygon);

          return (
            <g
              key={room.id}
              className="room-focusable"
              role="button"
              tabIndex={0}
              aria-label={`${room.name}, luas ${area.toFixed(1)} m²`}
              onPointerDown={(e) => {
                if (editor.mode === "opening") {
                  e.stopPropagation();
                  return;
                }
                editor.handlePointerDown(e, "move", room.id);
              }}
              onClick={(e) => {
                e.stopPropagation();
                editor.setSelectedId(room.id);
              }}
              style={{ cursor: editor.mode === "opening" ? "crosshair" : "grab", outline: "none" }}
            >
              <polygon
                points={room.polygon.map((p) => `${p.x},${p.y}`).join(" ")}
                fill={isSel ? "#E3F7EC" : room.wet ? "#DCEEF6" : "#F0F4F2"}
                stroke={isSel ? "#157F5F" : "#5F7068"}
                strokeWidth={isSel ? 0.12 : 0.05}
                strokeLinejoin="round"
              />
            </g>
          );
        })}

        {/* Simbol Gambar Kerja & Furnitur (unitPerMeter=50 + scale(0.02) agar clamp strokeWidth px PlanSymbolsLayer proporsional dalam koordinat meter) */}
        {(editor.showSymbols || editor.showFurniture) && (
          <g transform="scale(0.02)">
            <PlanSymbolsLayer
              rooms={editor.draft.rooms}
              footprint={fp}
              openings={editor.effectiveOpenings}
              furniture={editor.effectiveFurniture}
              level={activeLevel}
              roadBearing={project.model.roadDirection ?? 0}
              showSymbols={editor.showSymbols}
             showFurniture={editor.showFurniture}
               mep={editor.draft.mep ?? project.model.mep}
               gardens={editor.draft.gardens}
               layers={mepLayers}
               showArchitectureGeometry={false}
              unitPerMeter={50}
              offsetX={0}
              offsetY={0}
            />
          </g>
        )}

        {/* Layer Label Bebas Tabrakan & Dimensi As (di atas simbol & furnitur) */}
        <g data-layer="room-labels" style={{ pointerEvents: "none" }}>
          {computeRoomLabelLayouts(
            rooms,
            fp,
            editor.showFurniture ? editor.effectiveFurniture.filter((f) => (f.level ?? 0) === activeLevel) : [],
            editor.showSymbols ? editor.effectiveOpenings.filter((op) => (op.level ?? 0) === activeLevel) : [],
          ).map((lbl) => {
            const titleM = Math.max(0.18, 0.28 * lbl.fontScale);
            const areaM = Math.max(0.15, 0.21 * lbl.fontScale);
            const lineH = titleM * 1.18;
            const topOffset = -((lbl.lines.length - 1) * lineH + areaM) / 2;
            return (
              <g key={`lbl-${lbl.roomId}`}>
                {lbl.mode === "callout" && lbl.anchor && (
                  <>
                    <circle cx={lbl.anchor.x} cy={lbl.anchor.y} r="0.06" fill="#157F5F" />
                    <line
                      x1={lbl.anchor.x}
                      y1={lbl.anchor.y}
                      x2={lbl.x}
                      y2={lbl.y}
                      stroke="#157F5F"
                      strokeWidth="0.025"
                      strokeDasharray="0.1 0.06"
                    />
                    <rect
                      x={lbl.box.x}
                      y={lbl.box.y}
                      width={lbl.box.w}
                      height={lbl.box.h}
                      rx="0.08"
                      fill="#FFFFFF"
                      fillOpacity="0.96"
                      stroke="#CBD5E1"
                      strokeWidth="0.025"
                    />
                  </>
                )}
                {lbl.lines.map((line, li) => (
                  <text
                    key={li}
                    x={lbl.x}
                    y={lbl.y + topOffset + li * lineH}
                    textAnchor="middle"
                    fontSize={titleM.toFixed(2)}
                    fontWeight="700"
                    fill="#1E332A"
                    stroke="#FFFFFF"
                    strokeWidth="0.06"
                    paintOrder="stroke"
                  >
                    {line}
                  </text>
                ))}
                <text
                  x={lbl.x}
                  y={lbl.y + topOffset + lbl.lines.length * lineH + 0.04}
                  textAnchor="middle"
                  fontSize={areaM.toFixed(2)}
                  fill="#52635B"
                  stroke="#FFFFFF"
                  strokeWidth="0.05"
                  paintOrder="stroke"
                >
                  {lbl.areaText}
                </text>
              </g>
            );
          })}
          {editor.showSymbols &&
            (() => {
              const dims = computeAxisDimensions(rooms, fp);
              return (
                <>
                  {dims.xSpans.length > 1 &&
                    dims.xSpans.map((sp, si) => (
                      <g key={`axis-x-${si}`}>
                        <line x1={sp.start} y1={box.y + box.h + 0.38} x2={sp.end} y2={box.y + box.h + 0.38} stroke="#94A3B8" strokeWidth="0.025" />
                        <line x1={sp.start} y1={box.y + box.h + 0.3} x2={sp.start} y2={box.y + box.h + 0.46} stroke="#64748B" strokeWidth="0.025" />
                        <line x1={sp.end} y1={box.y + box.h + 0.3} x2={sp.end} y2={box.y + box.h + 0.46} stroke="#64748B" strokeWidth="0.025" />
                        <text x={(sp.start + sp.end) / 2} y={box.y + box.h + 0.65} textAnchor="middle" fontSize="0.22" fontWeight="600" fill="#475569">
                          {sp.label}
                        </text>
                      </g>
                    ))}
                  {dims.ySpans.length > 1 &&
                    dims.ySpans.map((sp, si) => (
                      <g key={`axis-y-${si}`}>
                        <line x1={box.x - 0.38} y1={sp.start} x2={box.x - 0.38} y2={sp.end} stroke="#94A3B8" strokeWidth="0.025" />
                        <line x1={box.x - 0.46} y1={sp.start} x2={box.x - 0.3} y2={sp.start} stroke="#64748B" strokeWidth="0.025" />
                        <line x1={box.x - 0.46} y1={sp.end} x2={box.x - 0.3} y2={sp.end} stroke="#64748B" strokeWidth="0.025" />
                        <text
                          x={box.x - 0.56}
                          y={(sp.start + sp.end) / 2}
                          textAnchor="middle"
                          fontSize="0.22"
                          fontWeight="600"
                          fill="#475569"
                          transform={`rotate(-90 ${box.x - 0.56} ${(sp.start + sp.end) / 2})`}
                        >
                          {sp.label}
                        </text>
                      </g>
                    ))}
                </>
              );
            })()}
        </g>

        {/* Layer Interaktif Pasang/Hapus Pintu & Jendela */}
        {editor.mode === "opening" && (
          <g data-layer="opening-targets">
            {rooms.map((room) =>
              polygonEdges(room.polygon).map((edge, edgeIdx) => {
                if (edge.length < 0.45) return null;
                return (
                  <line
                    key={`wall-${room.id}-${edgeIdx}`}
                    x1={edge.a.x}
                    y1={edge.a.y}
                    x2={edge.b.x}
                    y2={edge.b.y}
                    stroke="#0F766E"
                    strokeOpacity="0.35"
                    strokeWidth="0.28"
                    strokeDasharray="0.16 0.1"
                    style={{ cursor: "crosshair" }}
                    role="button"
                    aria-label={`Pasang ${editor.openingKind} di dinding ${room.name} sisi ${edgeIdx + 1}`}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      editor.placeOpeningOnEdge(room.id, edgeIdx, convertClickToWorld(e));
                    }}
                  />
                );
              }),
            )}
            {editor.effectiveOpenings
              .filter((op) => (op.level ?? 0) === activeLevel && op.wallSegment)
              .map((op) => {
                const seg = op.wallSegment!;
                const mx = (seg.x1 + seg.x2) / 2;
                const my = (seg.y1 + seg.y2) / 2;
                return (
                  <g
                    key={`op-rm-${op.id}`}
                    style={{ cursor: "pointer" }}
                    role="button"
                    aria-label={`Hapus bukaan ${op.type}`}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      editor.removeOpening(op.id);
                    }}
                  >
                    <circle cx={mx} cy={my} r="0.28" fill="#FEF2F2" stroke="#DC2626" strokeWidth="0.05" />
                    <line x1={mx - 0.08} y1={my - 0.08} x2={mx + 0.08} y2={my + 0.08} stroke="#DC2626" strokeWidth="0.05" />
                    <line x1={mx + 0.08} y1={my - 0.08} x2={mx - 0.08} y2={my + 0.08} stroke="#DC2626" strokeWidth="0.05" />
                  </g>
                );
              })}
          </g>
        )}

        {/* Handle Resize Sisi & Sudut */}
        {selected && editor.mode !== "opening" && (
          <g data-layer="selected-room-handles">
            {editor.mode !== "vertex" &&
              (() => {
                const rb = boundingBox(selected.polygon);
                return (["kanan", "kiri", "atas", "bawah"] as const).map((side) => {
                  const hx = side === "kanan" ? rb.x + rb.w : side === "kiri" ? rb.x : rb.x + rb.w / 2;
                  const hy = side === "bawah" ? rb.y + rb.h : side === "atas" ? rb.y : rb.y + rb.h / 2;
                  return (
                    <g
                      key={side}
                      data-handle={side}
                      aria-label={`Handle resize sisi ${side} ${selected.name}`}
                      onPointerDown={(e) => editor.handlePointerDown(e, "resize", selected.id, side)}
                      style={{
                        cursor: side === "kanan" || side === "kiri" ? "ew-resize" : "ns-resize",
                      }}
                    >
                      <circle cx={hx} cy={hy} r="0.45" fill="transparent" />
                      <circle
                        cx={hx}
                        cy={hy}
                        r={editor.mode === "resize" ? "0.18" : "0.14"}
                        fill="#FFFFFF"
                        stroke="#157F5F"
                        strokeWidth="0.06"
                      />
                    </g>
                  );
                });
              })()}

            {editor.mode === "vertex" &&
              selected.polygon.map((p, i) => (
                <g
                  key={i}
                  data-vertex={i}
                  onPointerDown={(e) => editor.handlePointerDown(e, "vertex", selected.id, undefined, i)}
                  style={{ cursor: "move" }}
                >
                  <circle cx={p.x} cy={p.y} r="0.45" fill="transparent" />
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r="0.16"
                    fill="#7C3AED"
                    stroke="#FFFFFF"
                    strokeWidth="0.06"
                  />
                </g>
              ))}
          </g>
        )}

        {/* Candidate Drop Target Indicator */}
        {editor.dropTarget && (() => {
          const targetRoom = rooms.find((r) => r.id === editor.dropTarget!.roomId);
          if (!targetRoom) return null;
          const tb = boundingBox(targetRoom.polygon);
          return (
            <rect
              x={
                editor.dropTarget.zone === "kiri"
                  ? tb.x
                  : editor.dropTarget.zone === "kanan"
                    ? tb.x + tb.w * 0.6
                    : tb.x
              }
              y={
                editor.dropTarget.zone === "atas"
                  ? tb.y
                  : editor.dropTarget.zone === "bawah"
                    ? tb.y + tb.h * 0.6
                    : tb.y
              }
              width={
                editor.dropTarget.zone === "kiri" || editor.dropTarget.zone === "kanan"
                  ? tb.w * 0.4
                  : tb.w
              }
              height={
                editor.dropTarget.zone === "atas" || editor.dropTarget.zone === "bawah"
                  ? tb.h * 0.4
                  : tb.h
              }
              fill="#157F5F"
              fillOpacity="0.25"
              stroke="#157F5F"
              strokeWidth="0.06"
              strokeDasharray="0.1 0.1"
            />
          );
        })()}

        {/* Ghost Box saat drag */}
        {editor.ghostBox && (
          <rect
            x={editor.ghostBox.x}
            y={editor.ghostBox.y}
            width={editor.ghostBox.w}
            height={editor.ghostBox.h}
            fill="#157F5F"
            fillOpacity="0.15"
            stroke="#157F5F"
            strokeWidth="0.08"
            strokeDasharray="0.15 0.1"
          />
        )}

        {/* Garis Bantu Magnetik Hijau */}
        {editor.snapGuides?.x !== undefined && (
          <line
            x1={editor.snapGuides.x}
            y1={box.y - 10}
            x2={editor.snapGuides.x}
            y2={box.y + box.h + 10}
            stroke="#10B981"
            strokeWidth="0.04"
            strokeDasharray="0.15 0.15"
          />
        )}
        {editor.snapGuides?.y !== undefined && (
          <line
            x1={box.x - 10}
            y1={editor.snapGuides.y}
            x2={box.x + box.w + 10}
            y2={editor.snapGuides.y}
            stroke="#10B981"
            strokeWidth="0.04"
            strokeDasharray="0.15 0.15"
          />
        )}
      </svg>
    </div>
  );

  const renderSharedModals = () => (
    <>
      {/* Modal Tambah Ruangan */}
      <Modal
        open={addOpen}
        onClose={() => {
          setAddOpen(false);
          if (editor.mode === "add") editor.setMode("move");
        }}
        title="Tambah Ruangan Baru"
        description="Ruangan akan disisipkan ke area yang fleksibel tanpa membuat celah."
      >
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {ROOM_PALETTE.map((p) => (
            <button
              key={p.fungsi}
              onClick={() => {
                editor.addRoom(p.fungsi, p.label);
                setAddOpen(false);
                editor.setMode("move");
              }}
              className="flex min-h-[48px] flex-col items-start justify-center rounded-xl border border-line bg-white p-2.5 text-left transition-colors hover:border-[#A7D7C6] hover:bg-[#F7FCF9]"
            >
              <span className="text-[12px] font-bold text-ink">{p.label}</span>
              <span className="text-[10px] text-label">
                Rekomendasi {ROOM_MIN[p.fungsi]?.area ?? 3} m²
              </span>
            </button>
          ))}
        </div>
      </Modal>

      {/* Modal Perluas Bangunan */}
      <Modal
        open={editor.expandFpOpen}
        onClose={() => editor.setExpandFpOpen(false)}
        title="Perluas atau Perkecil Bangunan"
        description="Perubahan footprint akan didistribusikan ke seluruh ruangan secara proporsional."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => editor.setExpandFpOpen(false)}>
              Batal
            </Button>
            <Button onClick={editor.handleApplyExpandFootprint}>Terapkan Perluasan</Button>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[11px] font-bold text-[#405160]">
              Tambah Lebar (dx meter)
              <input
                type="number"
                step="0.5"
                value={editor.fpDelta.dx}
                onChange={(e) => editor.setFpDelta((d) => ({ ...d, dx: Number(e.target.value) }))}
                className={cn(inputClass, "mt-1")}
              />
            </label>
            <label className="text-[11px] font-bold text-[#405160]">
              Tambah Panjang (dy meter)
              <input
                type="number"
                step="0.5"
                value={editor.fpDelta.dy}
                onChange={(e) => editor.setFpDelta((d) => ({ ...d, dy: Number(e.target.value) }))}
                className={cn(inputClass, "mt-1")}
              />
            </label>
          </div>

          <div className="rounded-xl bg-[#F6FAF8] p-3 text-[11px]">
            <p className="font-semibold text-ink">Perkiraan Dampak:</p>
            <p className="mt-1 text-muted">
              Luas sekarang: {project.model.area} m² → Perkiraan:{" "}
              {round2(
                (boundingBox(fp).w + editor.fpDelta.dx) *
                (boundingBox(fp).h + editor.fpDelta.dy) *
                editor.draft.levels.length,
              )}{" "}
              m²
            </p>
          </div>
        </div>
      </Modal>

      {/* Modal Alternatif Generator (Inline) */}
      <Modal
        open={altModalOpen}
        onClose={() => setAltModalOpen(false)}
        title="Alternatif Denah Arsitek"
        description="Pilih tipologi terbaik. Setiap alternatif mempertahankan seluruh kebutuhan ruang."
        size="lg"
        footer={
          <div className="flex items-center justify-between gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void editor.runGenerator(true)}
              disabled={editor.genLoading}
            >
              <WandSparkles className="h-4 w-4" />
              {editor.genLoading ? "Menyusun…" : "Buat Alternatif Lain"}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setAltModalOpen(false)}>
              Tutup
            </Button>
          </div>
        }
      >
        <AlternativesGrid
          alternatives={editor.alternatives}
          showNotes={true}
          onSelect={(alt) => {
            editor.selectAlternative(alt);
            setAltModalOpen(false);
          }}
        />
      </Modal>

      {/* Modal Catatan Arsitek (Inline - tidak menutupi kanvas) */}
      <Modal
        open={archNotesModalOpen && isInline && Boolean(shownAlt)}
        onClose={() => setArchNotesModalOpen(false)}
        title={shownAlt ? `Catatan Arsitek · Tipologi ${shownAlt.typology}` : "Catatan Arsitek"}
        description={shownAlt?.label}
        size="sm"
        footer={
          <div className="flex justify-end">
            <Button variant="secondary" size="sm" onClick={() => setArchNotesModalOpen(false)}>
              Tutup
            </Button>
          </div>
        }
      >
        {shownAlt && (
          <div className="space-y-2.5 text-[12px]">
            {shownAlt.feasible === false && <Badge tone="amber">Luas Padat</Badge>}
            {shownAlt.architectNotes && shownAlt.architectNotes.length > 0 && (
              <ul className="space-y-1 leading-relaxed text-muted">
                {shownAlt.architectNotes.map((note, idx) => (
                  <li key={idx}>• {note}</li>
                ))}
              </ul>
            )}
            {shownAlt.feasible === false &&
              shownAlt.feasibilityReasons &&
              shownAlt.feasibilityReasons.length > 0 && (
                <div className="rounded-xl bg-[#FFFBEB] px-3 py-2 text-[11px] font-medium text-[#92400E]">
                  {shownAlt.feasibilityReasons.map((reason, idx) => (
                    <p key={idx}>{reason}</p>
                  ))}
                </div>
              )}
          </div>
        )}
      </Modal>

      {/* Bottom Sheet Detail Ruangan Terpilih (Inline) */}
      <Modal
        open={roomSheetOpen && Boolean(selected)}
        onClose={() => setRoomSheetOpen(false)}
        title={selected?.name ?? "Ruangan"}
        description={
          selected ? `Luas ${polygonArea(selected.polygon).toFixed(1)} m²` : undefined
        }
        size="sm"
      >
        {selected && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[11px] font-bold text-[#405160]">
                Lebar (m)
                <input
                  type="number"
                  step="0.1"
                  value={round2(boundingBox(selected.polygon).w)}
                  onChange={(e) => {
                    const w = Number(e.target.value);
                    if (w > 0) {
                      editor.setSelectedRoomSize(selected.id, w, boundingBox(selected.polygon).h);
                    }
                  }}
                  className={cn(inputClass, "mt-1")}
                />
              </label>
              <label className="text-[11px] font-bold text-[#405160]">
                Panjang (m)
                <input
                  type="number"
                  step="0.1"
                  value={round2(boundingBox(selected.polygon).h)}
                  onChange={(e) => {
                    const h = Number(e.target.value);
                    if (h > 0) {
                      editor.setSelectedRoomSize(selected.id, boundingBox(selected.polygon).w, h);
                    }
                  }}
                  className={cn(inputClass, "mt-1")}
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={() => editor.rotateSelectedRoom(selected.id)}>
                <RotateCw className="h-4 w-4" /> Putar 90°
              </Button>
              <Button variant="secondary" onClick={() => editor.swapSelectedRoom(selected.id)}>
                <Move className="h-4 w-4" /> Tukar Posisi
              </Button>
            </div>
            <Button
              variant="danger"
              className="w-full"
              onClick={() => {
                editor.removeRoom(selected.id);
                setRoomSheetOpen(false);
              }}
            >
              <Trash2 className="h-4 w-4" /> Hapus Ruangan
            </Button>
            <p className="text-[11px] text-label">
              Tetangga: {neighborSummary(editor.draft.rooms, selected.id).join(", ") || "—"}
            </p>
          </div>
        )}
      </Modal>
    </>
  );

  if (isInline) {
    const toolBtn = (active: boolean) =>
      cn(
        "inline-flex shrink-0 items-center justify-center gap-1 rounded-lg border text-[10px] font-bold transition-colors",
        "min-h-[44px] min-w-[44px] px-2 sm:min-h-[30px] sm:min-w-[30px] sm:px-1.5",
        active
          ? "border-[#A7D7C6] bg-[#E9F6F0] text-accent"
          : "border-line bg-white text-muted hover:text-ink",
      );

    return (
      <div
        data-testid="plan-editor-inline"
        className="flex h-full w-full flex-col overflow-hidden bg-[#EEF5F1]"
      >
        {/* Toolbar Ringkas Inline: bottom bar >= 44px di <640px, 1 baris ringkas di >=640px */}
        <div
          data-testid="plan-inline-toolbar"
          role="toolbar"
          aria-label="Alat editor denah"
          className="no-scrollbar order-last flex w-full max-w-full shrink-0 items-center gap-1 overflow-x-auto border-t border-[#DCE6E0] bg-white/95 px-1.5 py-1 sm:order-first sm:border-b sm:border-t-0 sm:px-2 sm:py-1"
        >
          <button
            type="button"
            aria-label="Pilih atau geser ruang"
            title="Pilih / Geser"
            aria-pressed={editor.mode === "move"}
            onClick={() => editor.setMode("move")}
            className={toolBtn(editor.mode === "move")}
          >
            <MousePointer2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            <span className="hidden xl:inline">Geser</span>
          </button>

          <button
            type="button"
            aria-label="Ubah ukuran sisi ruang"
            title="Resize Sisi"
            aria-pressed={editor.mode === "resize"}
            onClick={() => {
              editor.setMode("resize");
              if (!editor.selectedId && rooms[0]) editor.setSelectedId(rooms[0].id);
            }}
            className={toolBtn(editor.mode === "resize")}
          >
            <MoveHorizontal className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
          </button>

          <button
            type="button"
            aria-label="Edit sudut ruang"
            title="Mode Sudut"
            aria-pressed={editor.mode === "vertex"}
            onClick={() => {
              editor.setMode(editor.mode === "vertex" ? "move" : "vertex");
              if (!editor.selectedId && rooms[0]) editor.setSelectedId(rooms[0].id);
            }}
            className={toolBtn(editor.mode === "vertex")}
          >
            <Zap className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
          </button>

          <button
            type="button"
            aria-label="Tambah ruang"
            title="Tambah Ruang"
            onClick={() => {
              editor.setMode("add");
              setAddOpen(true);
            }}
            className={toolBtn(addOpen)}
          >
            <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
          </button>

          <button
            type="button"
            aria-label="Pasang pintu atau jendela"
            title="Pasang Pintu / Jendela"
            aria-pressed={editor.mode === "opening"}
            onClick={() => editor.setMode(editor.mode === "opening" ? "move" : "opening")}
            className={toolBtn(editor.mode === "opening")}
          >
            <DoorOpen className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
          </button>

          <button
            type="button"
            aria-label="Tampilkan simbol gambar kerja"
            title="Simbol"
            aria-pressed={editor.showSymbols}
            onClick={() => editor.setShowSymbols((v) => !v)}
            className={toolBtn(editor.showSymbols)}
          >
            <Layers className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
          </button>

          <button
            type="button"
            aria-label="Tampilkan furnitur"
            title="Furnitur"
            aria-pressed={editor.showFurniture}
            onClick={() => editor.setShowFurniture((v) => !v)}
            className={toolBtn(editor.showFurniture)}
          >
            <Sofa className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
          </button>

          <button
            type="button"
            aria-label="Undo (Ctrl+Z)"
            title="Undo"
            disabled={!editor.canUndo}
            onClick={editor.undo}
            className={cn(toolBtn(false), "disabled:opacity-40")}
          >
            <Undo2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
          </button>

          <button
            type="button"
            aria-label="Redo (Ctrl+Y)"
            title="Redo"
            disabled={!editor.canRedo}
            onClick={editor.redo}
            className={cn(toolBtn(false), "disabled:opacity-40")}
          >
            <Redo2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
          </button>

          <button
            type="button"
            aria-label="Magnet Snap"
            title="Magnet Snap"
            aria-pressed={editor.snapGrid}
            onClick={() => editor.setSnapGrid((v) => !v)}
            className={toolBtn(editor.snapGrid)}
          >
            <Grid3x3 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
          </button>

          <button
            type="button"
            aria-label="Pas Layar"
            title="Zoom-to-fit"
            onClick={editor.zoomToFit}
            className={toolBtn(false)}
          >
            <Maximize2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
          </button>

          <button
            type="button"
            aria-label="Pilih alternatif denah"
            title="Alternatif Generator"
            onClick={() => setAltModalOpen(true)}
            className={cn(
              toolBtn(altModalOpen),
              "border-[#DDD6FE] bg-[#F5F3FF] text-[#6D28D9]",
            )}
          >
            <Sparkles className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            <span className="hidden sm:inline">Alternatif</span>
            </button>
            {(["garden", "lighting", "power", "plumbing", "structure"] as const).map((layer) => (
              <button key={layer} type="button" aria-pressed={mepLayers[layer]} onClick={() => setMepLayers((prev) => ({ ...prev, [layer]: !prev[layer] }))} className={cn("rounded-full border px-2.5 py-1 text-[10px] font-bold shadow-sm", mepLayers[layer] ? "border-[#A7D7C6] bg-[#E9F6F0] text-accent" : "border-white/80 bg-white/90 text-muted")}>
                {layer === "garden" ? "Taman & udara" : layer === "lighting" ? "Lampu & saklar" : layer === "power" ? "Stopkontak & MCB" : layer === "plumbing" ? "Plumbing" : "Struktur"}
              </button>
            ))}
          </div>

        {/* Banner Dampak RAB Real-time (tidak menutupi kanvas/ruangan) */}
        <div
          data-testid="plan-rab-chip"
          className="shrink-0 border-b border-[#DCE6E0] bg-white/95 px-2.5 py-1.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <div className="flex flex-wrap items-baseline gap-1.5">
              <span className="text-[11px] font-extrabold text-ink">
                Total {draftRab ? rupiah(draftRab.total) : "—"}
              </span>
              <span
                data-testid="plan-rab-delta"
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[10px] font-bold",
                  rabDelta > 0
                    ? "bg-[#FEF3C7] text-[#92400E]"
                    : rabDelta < 0
                      ? "bg-[#DCFCE7] text-[#166534]"
                      : "bg-[#F1F5F9] text-muted",
                )}
              >
                Δ{" "}
                {rabDelta === 0
                  ? "Rp 0"
                  : `${rabDelta > 0 ? "+" : "−"}${rupiah(Math.abs(rabDelta))}`}
              </span>
              {editor.rabComputing && (
                <span className="text-[9.5px] font-semibold text-label">menghitung…</span>
              )}
            </div>

            <div className="flex items-center gap-1">
              {shownAlt && (
                <button
                  type="button"
                  aria-label="Buka catatan arsitek"
                  onClick={() => setArchNotesModalOpen(true)}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-line bg-[#F8FAF9] px-2 text-[10px] font-bold text-ink hover:border-[#A7D7C6] sm:min-h-[26px]"
                >
                  <span>Catatan</span>
                  {shownAlt.feasible === false && (
                    <span className="rounded-full bg-[#FEF3C7] px-1 text-[9px] font-bold text-[#92400E]">
                      Padat
                    </span>
                  )}
                </button>
              )}
              {editor.dirty && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      editor.applyDraft();
                      toast?.("Denah diterapkan", "RAB & 3D telah diperbarui.");
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-accent px-2.5 text-[10.5px] font-bold text-white hover:bg-[#11694f] sm:min-h-[26px] sm:px-2 sm:text-[10px]"
                  >
                    <Check className="h-3 w-3" /> Terapkan
                  </button>
                  <button
                    type="button"
                    onClick={() => editor.resetDraft()}
                    className="inline-flex min-h-[36px] items-center rounded-lg border border-line bg-white px-2.5 text-[10.5px] font-bold text-muted hover:text-ink sm:min-h-[26px] sm:px-2 sm:text-[10px]"
                  >
                    Batal
                  </button>
                </>
              )}
            </div>
          </div>

          {(editor.dirty || materialDeltas.some((m) => Math.abs(m.deltaVolume) > 0.01 || m.deltaAmount !== 0)) &&
            materialDeltas.length > 0 && (
              <div
                data-testid="plan-material-deltas"
                className="no-scrollbar mt-1 flex flex-nowrap gap-1 overflow-x-auto sm:flex-wrap"
              >
                {materialDeltas.map((m) => (
                  <span
                    key={m.workItemId}
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[9.5px] font-semibold",
                      Math.abs(m.deltaVolume) > 0.01
                        ? "border-[#A7D7C6] bg-[#EEF8F2] text-[#065F46]"
                        : "border-[#E5ECE8] bg-[#F8FAF9] text-muted",
                    )}
                  >
                    <span>{m.label}</span>
                    <span className="font-bold">{formatDeltaVolume(m)}</span>
                  </span>
                ))}
              </div>
            )}
        </div>

        {renderCanvas()}
        {renderSharedModals()}
      </div>
    );
  }

  /* ==================== VARIANT: "full" (Layar Penuh LayoutEditor) ==================== */
  return (
    <div className="pb-6">
      <ScreenTitle
        title="Editor Denah"
        subtitle="Denah selalu konsisten secara geometri. Drag & resize selalu berhasil dengan tetangga menyesuaikan otomatis."
        backLabel="Proyek"
        right={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={editor.undo}
              disabled={!editor.canUndo}
              aria-label="Undo (Ctrl+Z)"
              className="h-10 min-h-[40px] px-3"
            >
              <Undo2 className="h-4 w-4" />
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={editor.redo}
              disabled={!editor.canRedo}
              aria-label="Redo (Ctrl+Y)"
              className="h-10 min-h-[40px] px-3"
            >
              <Redo2 className="h-4 w-4" />
            </Button>
            <Button
              size="sm"
              onClick={() => setConfirmApply(true)}
              disabled={!editor.dirty}
              className="h-10 min-h-[40px] px-4"
            >
              <Save className="h-4 w-4" /> Terapkan ke Proyek
            </Button>
          </div>
        }
      />

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* Kolom Kiri: Kanvas Denah & Generator */}
        <div className="min-w-0 space-y-3">
          <Card className="overflow-hidden">
            {/* Toolbar Kanvas */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[#EEF2F0] px-3 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="flex rounded-lg border border-line bg-[#F6F9F7] p-0.5">
                  {editor.draft.levels.map((_, i) => (
                    <button
                      key={i}
                      onClick={() => setLevelSynced(i)}
                      aria-pressed={activeLevel === i}
                      className={cn(
                        "min-h-[38px] rounded-md px-3 text-[11px] font-bold transition-colors",
                        activeLevel === i ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink",
                      )}
                    >
                      Lantai {i + 1}
                    </button>
                  ))}
                </div>

                <button
                  onClick={() => editor.setSnapGrid((v) => !v)}
                  aria-pressed={editor.snapGrid}
                  className={cn(
                    "flex min-h-[40px] items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-bold transition-colors",
                    editor.snapGrid
                      ? "border-[#A7D7C6] bg-[#E9F6F0] text-accent"
                      : "border-line text-muted",
                  )}
                  title="Snap 0.1m & Tepi Tetangga"
                >
                  <Grid3x3 className="h-3.5 w-3.5" /> Magnet Snap
                </button>

                <button
                  onClick={() => editor.setMode(editor.mode === "vertex" ? "move" : "vertex")}
                  aria-pressed={editor.mode === "vertex"}
                  className={cn(
                    "flex min-h-[40px] items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-bold transition-colors",
                    editor.mode === "vertex"
                      ? "border-[#C4B5FD] bg-[#F5F3FF] text-[#6D28D9]"
                      : "border-line text-muted",
                  )}
                  title="Edit Sudut Poligon Kreatif"
                >
                  <Zap className="h-3.5 w-3.5" /> Edit Sudut
                </button>
              </div>

              {/* Zoom & Pan Controls */}
              <div className="flex items-center gap-1">
                <button
                  aria-label="Perkecil Zoom"
                  onClick={() => editor.setZoom((z) => Math.max(0.6, z - 0.2))}
                  className="flex h-10 w-10 items-center justify-center rounded-lg border border-line text-base font-bold text-muted hover:text-ink"
                >
                  −
                </button>
                <span className="w-10 text-center text-[10.5px] font-bold text-muted">
                  {Math.round(editor.zoom * 100)}%
                </span>
                <button
                  aria-label="Perbesar Zoom"
                  onClick={() => editor.setZoom((z) => Math.min(2.5, z + 0.2))}
                  className="flex h-10 w-10 items-center justify-center rounded-lg border border-line text-base font-bold text-muted hover:text-ink"
                >
                  +
                </button>
                <button
                  aria-label="Pas Layar"
                  onClick={editor.zoomToFit}
                  className="flex h-10 min-h-[40px] items-center gap-1 rounded-lg border border-line px-2 text-[10.5px] font-bold text-muted hover:text-ink"
                  title="Reset Posisi & Zoom"
                >
                  <Maximize2 className="h-3.5 w-3.5" /> Pas Layar
                </button>
              </div>
            </div>

            {renderCanvas()}

            {/* Action Bar Bawah Kanvas */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EEF2F0] px-3 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Button variant="secondary" size="sm" onClick={() => setAddOpen(true)}>
                  <Plus className="h-4 w-4" /> Tambah Ruangan
                </Button>
                <Button variant="secondary" size="sm" onClick={() => editor.setExpandFpOpen(true)}>
                  Perluas Bangunan
                </Button>
                {editor.draft.levels.length > 1 && (
                  <Button variant="ghost" size="sm" onClick={editor.copyLevel1To2}>
                    <Copy className="h-4 w-4" /> Salin L1 ke L2
                  </Button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={editor.resetDraft}>
                  <RefreshCw className="h-3.5 w-3.5" /> Reset ke Proyek
                </Button>
              </div>
            </div>
          </Card>

          {/* Generator 3 Alternatif Berbeda Tipologi */}
          <Card className="p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <Eyebrow>Generator Denah</Eyebrow>
                <p className="text-[13px] font-extrabold text-ink">
                  3 Alternatif Berbeda Tipologi (Tanpa Drop Ruangan)
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void editor.runGenerator(true)}
                disabled={editor.genLoading}
              >
                <WandSparkles className="h-4 w-4" />{" "}
                {editor.genLoading ? "Menyusun Denah…" : "Buat Alternatif Lain"}
              </Button>
            </div>
            <p className="mb-3 text-[11.5px] text-muted">
              Solver deterministik menghasilkan denah dengan semua kebutuhan ruang terpasang utuh.
            </p>

            <AlternativesGrid
              alternatives={editor.alternatives}
              showNotes={true}
              onSelect={editor.selectAlternative}
            />
            {editor.alternatives.length === 0 && editor.infeasibleReasons.length > 0 && (
              <div className="mt-2 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-3 text-[11.5px] text-[#92400E]">
                <p className="font-bold">Program ruang tidak memenuhi batas minimum lahan/luas:</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {editor.infeasibleReasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
                {editor.compromiseOptions.length > 0 && (
                  <div className="mt-2 space-y-1 border-t border-[#FDE68A] pt-2">
                    <p className="font-bold text-[#78350F]">Saran Kompromi:</p>
                    {editor.compromiseOptions.map((c) => (
                      <p key={c.id} className="text-[11px]">• <strong>{c.label}:</strong> {c.description}</p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>

        {/* Kolom Kanan: Peringatan Solutif & Panel Ruangan */}
        <div className="space-y-3">
          <Card className="p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Eyebrow>Peringatan & Saran</Eyebrow>
                {editor.activeIssues.length > 0 && (
                  <Badge tone="amber">{editor.activeIssues.length}</Badge>
                )}
              </div>
              <span className="text-[10.5px] font-semibold text-muted">
                {editor.activeIssues.length === 0 ? "Denah Sempurna" : "Bisa Diperbaiki"}
              </span>
            </div>

            <div className="mt-2.5 space-y-2">
              {editor.activeIssues.length === 0 && (
                <div className="flex items-start gap-2 rounded-xl bg-[#F0FDF4] p-3 text-[12px] text-[#166534]">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  <span>Semua ruangan memenuhi rekomendasi, sirkulasi lancar, dan kedap air.</span>
                </div>
              )}

              {editor.visibleIssues.map((issue, idx) => (
                <div
                  key={`${issue.code}-${idx}`}
                  className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3 text-[11.5px]"
                >
                  <div className="flex items-start gap-1.5 font-bold text-[#92400E]">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{issue.message}</span>
                  </div>
                  {issue.suggestion && (
                    <p className="mt-1 text-[11px] leading-4 text-[#78350F]">{issue.suggestion}</p>
                  )}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {issue.actionLabel && (
                      <button
                        onClick={() => editor.handleApplySuggestion(issue)}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[#D97706] px-2.5 text-[10.5px] font-bold text-white hover:bg-[#B45309]"
                      >
                        {issue.actionLabel}
                      </button>
                    )}
                    {issue.roomIds.length > 0 && (
                      <button
                        onClick={() => editor.setSelectedId(issue.roomIds[0])}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-line bg-white px-2 text-[10.5px] font-semibold text-ink hover:text-accent"
                      >
                        Pilih Ruangan
                      </button>
                    )}
                    <button
                      onClick={() => editor.handleIgnoreIssue(issue)}
                      className="inline-flex min-h-[32px] items-center px-1.5 text-[10.5px] text-muted hover:text-ink"
                    >
                      Abaikan
                    </button>
                  </div>
                </div>
              ))}

              {editor.hiddenIssuesCount > 0 && (
                <button
                  onClick={() => editor.setExpandWarnings((v) => !v)}
                  className="flex min-h-[36px] w-full items-center justify-between rounded-lg border border-line px-3 text-[11px] font-bold text-muted hover:text-ink"
                >
                  <span>{editor.hiddenIssuesCount} saran lainnya</span>
                  {editor.expandWarnings ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>
              )}

              {editor.expandWarnings &&
                editor.activeIssues.slice(3).map((issue, idx) => (
                  <div
                    key={`hidden-${idx}`}
                    className="rounded-xl border border-line bg-white p-2.5 text-[11px]"
                  >
                    <p className="font-semibold text-ink">{issue.message}</p>
                    <div className="mt-1.5 flex gap-1.5">
                      {issue.actionLabel && (
                        <button
                          onClick={() => editor.handleApplySuggestion(issue)}
                          className="text-[10px] font-bold text-accent underline"
                        >
                          {issue.actionLabel}
                        </button>
                      )}
                      <button
                        onClick={() => editor.handleIgnoreIssue(issue)}
                        className="text-[10px] text-muted underline"
                      >
                        Abaikan
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </Card>

          {/* Panel Ruangan Terpilih */}
          {selected && (
            <Card className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[13.5px] font-extrabold text-ink">{selected.name}</p>
                  <p className="text-[11px] text-label">
                    Luas: {polygonArea(selected.polygon).toFixed(1)} m²
                  </p>
                </div>
                <button
                  onClick={() => setPopoverCollapsed((v) => !v)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:text-ink"
                  aria-label="Ciutkan Panel"
                >
                  {popoverCollapsed ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronUp className="h-4 w-4" />
                  )}
                </button>
              </div>

              {!popoverCollapsed && (
                <div className="mt-3 space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[10.5px] font-bold text-[#405160]">
                      Lebar (m)
                      <input
                        type="number"
                        step="0.1"
                        value={round2(boundingBox(selected.polygon).w)}
                        onChange={(e) => {
                          const w = Number(e.target.value);
                          if (w > 0) {
                            editor.setSelectedRoomSize(
                              selected.id,
                              w,
                              boundingBox(selected.polygon).h,
                            );
                          }
                        }}
                        className={cn(inputClass, "mt-1 h-10")}
                      />
                    </label>

                    <label className="text-[10.5px] font-bold text-[#405160]">
                      Panjang (m)
                      <input
                        type="number"
                        step="0.1"
                        value={round2(boundingBox(selected.polygon).h)}
                        onChange={(e) => {
                          const h = Number(e.target.value);
                          if (h > 0) {
                            editor.setSelectedRoomSize(
                              selected.id,
                              boundingBox(selected.polygon).w,
                              h,
                            );
                          }
                        }}
                        className={cn(inputClass, "mt-1 h-10")}
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => editor.rotateSelectedRoom(selected.id)}
                      className="h-10 text-[11px]"
                    >
                      <RotateCw className="h-3.5 w-3.5" /> Putar 90°
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => editor.swapSelectedRoom(selected.id)}
                      className="h-10 text-[11px]"
                    >
                      <Move className="h-3.5 w-3.5" /> Tukar Posisi
                    </Button>
                  </div>

                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => editor.removeRoom(selected.id)}
                    className="h-10 w-full text-[11px]"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Hapus Ruangan
                  </Button>

                  <p className="text-[10.5px] leading-4 text-label">
                    Tetangga: {neighborSummary(editor.draft.rooms, selected.id).join(", ") || "—"}
                  </p>
                </div>
              )}
            </Card>
          )}

          {/* Info Status Keseluruhan + Delta RAB Real-time */}
          <Card className="p-3.5">
            <Eyebrow>Ringkasan Draf Denah</Eyebrow>
            <div className="mt-2 space-y-1.5 text-[11px]">
              <div className="flex justify-between">
                <span className="text-muted">Total Ruangan:</span>
                <span className="font-bold text-ink">{editor.draft.rooms.length} ruang</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Luas Draf Total:</span>
                <span className="font-bold text-ink">
                  {editor.draft.rooms.reduce((s, r) => s + polygonArea(r.polygon), 0).toFixed(1)} m²
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Perkiraan Biaya RAB:</span>
                <span className="font-bold text-ink">{draftRab ? rupiah(draftRab.total) : "—"}</span>
              </div>
              {editor.dirty && (
                <div className="flex justify-between">
                  <span className="text-muted">Selisih ke Tersimpan:</span>
                  <span className="font-bold text-accent">
                    {rabDelta === 0
                      ? "Rp 0"
                      : `${rabDelta > 0 ? "+" : "−"}${shortRupiah(Math.abs(rabDelta))}`}
                  </span>
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>

      {renderSharedModals()}

      {/* Modal Konfirmasi Terapkan (Full Mode) */}
      <Modal
        open={confirmApply}
        onClose={() => setConfirmApply(false)}
        title="Terapkan Denah ke Proyek?"
        description="Model 3D, perhitungan volume, dan RAB akan diperbarui seketika dari denah ini."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmApply(false)}>
              Batal
            </Button>
            <Button
              onClick={() => {
                editor.applyDraft();
                setConfirmApply(false);
                toast?.("Denah berhasil diterapkan", "RAB dan 3D telah diperbarui.");
                onAfterApplyFull?.();
              }}
            >
              <Check className="h-4 w-4" /> Ya, Terapkan
            </Button>
          </div>
        }
      >
        <div className="space-y-2 text-[12px] text-muted">
          <p>
            Total {editor.draft.rooms.length} ruangan di {editor.draft.levels.length} lantai akan disimpan.
          </p>
          {editor.activeIssues.length > 0 && (
            <p className="text-[#92400E]">
              Catatan: Masih ada {editor.activeIssues.length} saran tata letak yang belum diterapkan. Denah tetap
              sah dan dapat digunakan.
            </p>
          )}
        </div>
      </Modal>
    </div>
  );
}
