import type { BuildingModel, Pt } from "../data/types";

export type StructuralElementType = "column" | "foundation" | "beam" | "slab" | "roofTruss" | "K1" | "KP" | "S1" | "B1" | "B2" | "RB" | "latei" | "footplat" | "strip_batu_kali";
export type ColumnKind = "K1" | "KP";
export type BeamKind = "S1" | "B1" | "B2" | "RB" | "latei";

export interface StructuralAxis {
  id: string;
  coordinate: number;
  spans: number[];
  total: number;
}

export interface StructuralColumn {
  id: string;
  kind: ColumnKind;
  level: number;
  position: Pt;
  width: number;
  depth: number;
  height: number;
  source: "grid" | "corner" | "wall" | "opening";
  elevationZ: number;
}

export interface StructuralFoundation {
  id: string;
  kind: "strip_batu_kali" | "footplat";
  level: number;
  start: Pt;
  end: Pt;
  topWidth: number;
  bottomWidth: number;
  height: number;
  aanstamping: number;
  sand: number;
  depth: number;
  columnId?: string;
  pedestal?: { width: number; depth: number; height: number };
  workingSlab?: number;
  elevationZ?: number;
}

export interface StructuralBeam {
  id: string;
  kind: BeamKind;
  level: number;
  start: Pt;
  end: Pt;
  width: number;
  depth: number;
  openingId?: string;
  elevationZ: number;
}

export interface StructuralSlab {
  id: string;
  kind: "slab_on_grade" | "structural_slab";
  level: number;
  thickness: number;
  drop: number;
  polygon: Pt[];
  area: number;
  voids: Pt[][];
  dropZones: { kind: "tangga" | "kamar_mandi" | "carport"; polygon: Pt[]; drop: number }[];
  elevationZ: number;
}

export interface RoofTruss {
  id: string;
  level: number;
  start: Pt;
  end: Pt;
  spacing: number;
  profile: "C75";
  wingId: string;
  elevationZ: number;
}

export interface RebarLine {
  role: "pokok" | "sengkang_tumpuan" | "sengkang_lapangan" | "pelat";
  diameterMm: number;
  quantity: number;
  lengthM: number;
  kgPerM: number;
  weightKg: number;
  spacingMm?: number;
  notation: string;
}

export interface RebarMember {
  elementId: string;
  lines: RebarLine[];
  totalWeightKg: number;
}

export interface RebarSchedule {
  id: string;
  elementType: StructuralElementType;
  elementIds: string[];
  coverMm: number;
  lines: RebarLine[];
  totalWeightKg: number;
  twelveMeterBars: number;
  notation: string;
  members: RebarMember[];
}

export interface ReconciliationValue {
  graph: { volumeConcreteM3: number; weightSteelKg: number };
  takeoff: { volumeConcreteM3: number; weightSteelKg: number };
  differencePercent: { volumeConcrete: number; weightSteel: number };
  cause: string;
}

export interface StructuralReconciliation {
  columns: ReconciliationValue;
  kolomPraktis: ReconciliationValue;
  sloof: ReconciliationValue;
  stripBatuKali: ReconciliationValue;
  footplat: ReconciliationValue;
  foundations: ReconciliationValue;
  beams: ReconciliationValue;
  ringBalok: ReconciliationValue;
  tangga: ReconciliationValue;
  slabs: ReconciliationValue;
  total: ReconciliationValue;
}

export interface StructuralGraphV1 {
  version: "StructuralGraphV1";
  modelId: string;
  disclaimer: "Gambar Pra-Rencana Standar Kontraktor — Wajib Verifikasi Sondir Tanah & Pengesahan Insinyur Struktur Berlisensi untuk PBG";
  axesX: StructuralAxis[];
  axesZ: StructuralAxis[];
  columns: StructuralColumn[];
  foundations: StructuralFoundation[];
  beams: StructuralBeam[];
  slabs: StructuralSlab[];
  roofTrusses: RoofTruss[];
  rebarSchedules: RebarSchedule[];
  wallSource: "provided" | "derived_from_rooms" | "derived_from_footprint";
  wallCountsByLevel: number[];
  reconciliation: StructuralReconciliation;
}

export interface StructuralGraphOptions {
  maxGridSpanM?: number;
  trussSpacingM?: number;
}

export type StructuralGraphInput = BuildingModel;
