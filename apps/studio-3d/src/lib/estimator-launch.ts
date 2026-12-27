// Muatan wizard dari Monefyi Estimator. Angka kabinet dihitung di sini, bukan di estimator.
import type { CountertopType, DoorMaterial, HandleType, KitchenShape, WizardInput } from '../types';

export interface EstimatorWizardLaunch {
  app: '3d-intero';
  kind: 'wizard';
  version: 1;
  projectName: string;
  clientName: string;
  notes: string;
  ceilingCm: number;
  input: WizardInput;
}

const SHAPES = new Set<KitchenShape>(['I', 'L', 'U', 'G']);
const DOORS = new Set<DoorMaterial>(['HPL', 'Duco', 'PVC', 'ACP', 'Solid Wood', 'Glass']);
const HANDLES = new Set<HandleType>(['bar', 'knob', 'j', 'gola', 'push']);
const TOPS = new Set<CountertopType>(['granit_hitam', 'granit_putih', 'granit_grey', 'marble_putih', 'marble_hitam', 'carrara', 'calacatta', 'solid_surface', 'butcher_block', 'hpl']);

function num(v: unknown, fallback: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function appliance(raw: unknown, fallbackWall: string) {
  const a = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  return {
    enabled: a.enabled === true,
    wallId: typeof a.wallId === 'string' && a.wallId ? a.wallId : fallbackWall,
    fromCorner: Math.max(0, num(a.fromCorner, 0)),
  };
}

/** Terima JSON wizard estimator. Mengembalikan null bila ini proyek .intero biasa. */
export function parseEstimatorWizard(data: unknown): EstimatorWizardLaunch | null {
  if (!data || typeof data !== 'object') return null;
  const r = data as Record<string, unknown>;
  if (r.app !== '3d-intero' || r.kind !== 'wizard') return null;
  const input = r.input;
  if (!input || typeof input !== 'object') throw new Error('Data wizard estimasi tidak lengkap');
  const src = input as Record<string, unknown>;
  const shape = src.shape;
  if (typeof shape !== 'string' || !SHAPES.has(shape as KitchenShape)) throw new Error('Bentuk dapur pada estimasi tidak dikenali');
  const lengths = src.lengths && typeof src.lengths === 'object' ? src.lengths as Record<string, unknown> : {};
  const islandDims = src.islandDims && typeof src.islandDims === 'object' ? src.islandDims as Record<string, unknown> : {};
  const material = src.material && typeof src.material === 'object' ? src.material as Record<string, unknown> : {};
  const options = src.options && typeof src.options === 'object' ? src.options as Record<string, unknown> : {};
  const door = material.doorMaterial;
  const handle = material.handleType;
  const top = material.countertop;
  const wizard: WizardInput = {
    shape: shape as KitchenShape,
    lengths: {
      left: Math.max(80, num(lengths.left, 180)),
      back: Math.max(80, num(lengths.back, 240)),
      right: Math.max(80, num(lengths.right, 180)),
      front: Math.max(80, num(lengths.front, 240)),
    },
    island: src.island === true,
    islandDims: { w: Math.max(40, num(islandDims.w, 140)), d: Math.max(40, num(islandDims.d, 75)) },
    sink: appliance(src.sink, 'back'),
    cooktop: appliance(src.cooktop, 'back'),
    fridge: appliance(src.fridge, 'left'),
    electronic: appliance(src.electronic, 'left'),
    options: {
      magiccom: options.magiccom === true,
      dispenser: options.dispenser === true,
      microwave: options.microwave === true,
      bar: options.bar === true,
      dishRack: options.dishRack === true,
      spiceRack: options.spiceRack === true,
      gasRack: options.gasRack === true,
      wallCabinets: options.wallCabinets !== false,
      hood: options.hood !== false,
    },
    style: null,
    material: {
      doorMaterial: typeof door === 'string' && DOORS.has(door as DoorMaterial) ? door as DoorMaterial : 'HPL',
      doorColor: typeof material.doorColor === 'string' ? material.doorColor : '#C9A97A',
      bodyFollowsDoor: material.bodyFollowsDoor === true,
      bodyColor: typeof material.bodyColor === 'string' ? material.bodyColor : '#F5F5F3',
      countertop: typeof top === 'string' && TOPS.has(top as CountertopType) ? top as CountertopType : 'granit_hitam',
      handleType: typeof handle === 'string' && HANDLES.has(handle as HandleType) ? handle as HandleType : 'gola',
      handleColor: typeof material.handleColor === 'string' ? material.handleColor : '#1A1A1A',
      led: material.led === true,
    },
  };
  return {
    app: '3d-intero',
    kind: 'wizard',
    version: 1,
    projectName: typeof r.projectName === 'string' && r.projectName.trim() ? r.projectName.trim() : 'Desain dari estimasi',
    clientName: typeof r.clientName === 'string' ? r.clientName : '',
    notes: typeof r.notes === 'string' ? r.notes : '',
    ceilingCm: num(r.ceilingCm, 240),
    input: wizard,
  };
}
