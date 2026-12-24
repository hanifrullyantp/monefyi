export type DedLayer =
  | "A-GRID" | "A-WALL" | "A-OPENING" | "A-DIM" | "S-FOUNDATION" | "S-COLUMN"
  | "S-BEAM" | "S-REBAR-DETAIL" | "E-LIGHTING" | "E-POWER" | "P-WATER-CLEAN"
  | "P-WATER-WASTE" | "B-AIRFLOW" | "TITLEBLOCK";

export interface DedPoint { x: number; y: number }
export interface DedLine { kind: "line"; layer: DedLayer; a: DedPoint; b: DedPoint }
export interface DedPolyline { kind: "polyline"; layer: DedLayer; points: DedPoint[]; closed?: boolean }
export interface DedArc { kind: "arc"; layer: DedLayer; center: DedPoint; radius: number; startAngle: number; endAngle: number }
export interface DedCircle { kind: "circle"; layer: DedLayer; center: DedPoint; radius: number }
export interface DedText { kind: "text"; layer: DedLayer; at: DedPoint; text: string; height: number; rotation?: number; align?: "left" | "center" | "right" }
export interface DedHatch { kind: "hatch"; layer: DedLayer; boundary: DedPoint[]; pattern?: "ANSI31" | "SOLID"; angle?: number; scale?: number }
export interface DedDimension { kind: "dimension"; layer: DedLayer; a: DedPoint; b: DedPoint; offset: number; label?: string; orientation?: "horizontal" | "vertical" | "aligned" }
export type DedPrimitive = DedLine | DedPolyline | DedArc | DedCircle | DedText | DedHatch | DedDimension;

export interface DedSheet { id: string; title: string; widthM: number; heightM: number; primitives: DedPrimitive[]; metadata?: Record<string, string | number> }

export const DED_LAYERS: readonly DedLayer[] = [
  "A-GRID", "A-WALL", "A-OPENING", "A-DIM", "S-FOUNDATION", "S-COLUMN", "S-BEAM",
  "S-REBAR-DETAIL", "E-LIGHTING", "E-POWER", "P-WATER-CLEAN", "P-WATER-WASTE",
  "B-AIRFLOW", "TITLEBLOCK",
];

export const p = (x: number, y: number): DedPoint => ({ x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0 });
export const finite = (value: number, fallback = 0): number => Number.isFinite(value) ? value : fallback;
