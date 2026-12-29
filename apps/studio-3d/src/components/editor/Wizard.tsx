import { useId, useMemo, useRef, useState, type PointerEvent } from 'react';
import { ArrowLeft, ArrowRight, Check, Sparkles, Wand2, X } from 'lucide-react';
import type { CountertopType, DoorMaterial, HandleType, KitchenShape, StructurePresetId, V2, Wall, WizardAppliance, WizardInput } from '../../types';
import { COUNTERTOP_TYPES, HANDLE_TYPES, STYLE_PRESETS } from '../../lib/constants';
import { commitGeneratedLayout } from '../../engine/commit-layout';
import { generateLayout, islandCenter, planLayout, resolveWallSlots } from '../../engine/layout-generator';
import { makeRoomWalls, nearestWall, offsetOnWall, placeOnWall, wallJunctions, wallVec } from '../../engine/walls';
import { useStore } from '../../store';
import { ColorPicker, Field, Modal, Select, Toggle, toast } from '../ui';
import { promptDimensions } from '../../lib/startupPrompt';
import { parseModelPreset, requestModelPreset, type ModelPreset } from '../../lib/designPreset';
import { commitNumberText } from '../../lib/utils';
import { DEFAULT_CONCRETE_CAST } from '../../production/kitchenConcrete';
import { DEFAULT_CONCRETE_EXISTING } from '../../lib/concreteExisting';
import { AcpCatalogPicker } from './AcpCatalogPicker';
import { type AcpColorId } from '../../lib/acpCatalogPresets';
import { applyAcpTwoTone } from '../../lib/materialZones';

const SHAPES: { id: KitchenShape; name: string; desc: string; path: string }[] = [
  { id: 'I', name: 'Lurus (I)', desc: 'Satu dinding', path: 'M10 20 H90 V34 H10 Z' },
  { id: 'L', name: 'L-Shape', desc: '2 dinding siku', path: 'M10 10 H24 V66 H80 V80 H10 Z' },
  { id: 'U', name: 'U-Shape', desc: '3 dinding', path: 'M10 10 H24 V66 H76 V10 H90 V80 H10 Z' },
  { id: 'G', name: 'Galley', desc: '2 dinding berhadapan', path: 'M10 10 H90 V24 H10 Z M10 66 H90 V80 H10 Z' },
];
const defaultApp = (wallId: string, from: number, enabled = true): WizardAppliance => ({ enabled, wallId, fromCorner: from });

const WALL_FIELDS = {
  I: ['back'], L: ['left', 'back'], U: ['left', 'back', 'right'], G: ['back', 'front'],
} as const;

const DIMENSIONS = {
  left: { label: 'Dinding Kiri', min: 120, max: 1200 },
  back: { label: 'Dinding Belakang', min: 120, max: 1200 },
  right: { label: 'Dinding Kanan', min: 120, max: 1200 },
  front: { label: 'Jarak antardinding', min: 120, max: 1200 },
  height: { label: 'Tinggi total kabinet', min: 180, max: 320 },
  islandW: { label: 'Lebar island', min: 60, max: 1200 },
  islandD: { label: 'Kedalaman island', min: 60, max: 1200 },
};
type DimensionKey = keyof typeof DIMENSIONS;
type ApplianceKey = 'sink' | 'cooktop' | 'fridge' | 'electronic';
type DragKey = ApplianceKey | 'island';

const APPLIANCES = [
  { key: 'sink', label: 'Sink', short: 'Sink', type: 'sink_base', width: 800, color: '#2563EB' },
  { key: 'cooktop', label: 'Kompor + Hood', short: 'Kompor', type: 'cooktop_base', width: 600, color: '#DC2626' },
  { key: 'fridge', label: 'Kulkas', short: 'Kulkas', type: 'fridge', width: 940, color: '#7C3AED' },
  { key: 'electronic', label: 'Electronic Cabinet', short: 'Elektronik', type: 'electronic', width: 600, color: '#D97706' },
] as const;

export function parseWizardCm(draft: string, min: number, max: number): number | null {
  const text = draft.trim();
  if (!/^(?:\d+(?:[.,]\d)?|[.,]\d)$/.test(text)) return null;
  const value = Number(text.replace(',', '.'));
  return value >= min && value <= max ? value : null;
}

// Sudut base memakai kaki 600 mm pada kedua dinding yang bertemu di generator.
function usableWall(walls: Wall[], wall: Wall) {
  const junction = wallJunctions(walls, wall);
  return { start: junction.atStart ? 600 : 0, end: wallVec(wall).length - (junction.atEnd ? 600 : 0) };
}

export function wizardApplianceRange(walls: Wall[], wall: Wall, width: number) {
  const { start, end } = usableWall(walls, wall);
  return end - start >= width ? { min: start / 10, max: (end - width) / 10 } : null;
}

function layoutWalls(input: WizardInput) {
  const { left, back, right, front } = input.lengths;
  return makeRoomWalls(input.shape, { left: left * 10, back: back * 10, right: right * 10, front: front * 10 });
}

export function Wizard({ onClose, prompt = '' }: { onClose: () => void; prompt?: string }) {
  const [step, setStep] = useState(1);
  const [back, side] = promptDimensions(prompt, 'm').map((mm) => Math.round(mm / 10));
  const shape = prompt.match(/\bbentuk\s+([ILU])\b|\b([ILU])[- ]shape\b/i);
  const [inp, setInp] = useState<WizardInput>({
    shape: (shape?.[1] || shape?.[2] || 'L').toUpperCase() as WizardInput['shape'],
    structurePreset: 'full-plafon',
    lengths: { left: side || 240, back: back || 360, right: side || 240, front: back || 360 }, island: /\bisland\b/i.test(prompt), islandDims: { w: 150, d: 90 }, islandPos: null,
    sink: defaultApp('back', 120), cooktop: defaultApp('back', 250), fridge: defaultApp('left', 20), electronic: defaultApp('back', 300, false),
    options: { magiccom: false, dispenser: false, microwave: false, bar: false, dishRack: true, spiceRack: true, gasRack: true },
    style: 'scandi', material: { doorMaterial: 'HPL', doorColor: '#C9A97A', bodyFollowsDoor: false, bodyColor: '#F5F5F3', countertop: 'marble_putih', handleType: 'gola', handleColor: '#1A1A1A', led: true },
  });
  const [manual, setManual] = useState(false);
  const [designMode, setDesignMode] = useState<'catalog' | 'preset' | 'manual'>('catalog');
  const [presetPrompt, setPresetPrompt] = useState('');
  const [presetBusy, setPresetBusy] = useState(false);
  const [presetError, setPresetError] = useState('');
  const [structurePreset, setStructurePreset] = useState('full-plafon');
  const [slabText, setSlabText] = useState('175');
  const [postText, setPostText] = useState('100');
  const [projectName, setProjectName] = useState(() => useStore.getState().projectName);
  const [dimensions, setDimensions] = useState<Record<DimensionKey, string>>(() => ({
    left: String(inp.lengths.left), back: String(inp.lengths.back), right: String(inp.lengths.right), front: String(inp.lengths.front),
    height: String(useStore.getState().settings.globalCabinetHeight / 10),
    islandW: String(inp.islandDims.w), islandD: String(inp.islandDims.d),
  }));
  const [offsetDrafts, setOffsetDrafts] = useState<Partial<Record<ApplianceKey, string>>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [ceilingText, setCeilingText] = useState('270');
  const [vcfg, setVcfg] = useState({
    baseTopMm: 850,
    backsplashMm: 600,
    upperMode: 600 as 600 | 700 | 800 | 1000 | 'full',
    doubleStack: false,
    tier2HeightMode: 600 as 400 | 500 | 600 | 'full',
    tier2DepthMm: 600,

    ceilingFiller: false,
  });
  const [acpColors, setAcpColors] = useState<{ upperColorId: AcpColorId; lowerColorId: AcpColorId; countertopColor?: string; backsplashColor?: string }>({
    upperColorId: 'asphalt', lowerColorId: 'asphalt',
  });
  const fieldPrefix = useId();
  const formRef = useRef<HTMLDivElement>(null);
  const planDrag = useRef<{ key: DragKey; pointerId: number; offset: V2 } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [progress, setProgress] = useState<{ pct: number; msg: string } | null>(null);
  const planned = useMemo(() => planLayout(inp), [inp]);
  const walls = planned.walls;
  const set = (patch: Partial<WizardInput>) => setInp((p) => ({ ...p, ...patch }));
  const chooseStructure = (id: string) => {
    setStructurePreset(id);
    set({ structurePreset: id as StructurePresetId });
  };

  const applyPreset = (preset: ModelPreset) => {
    const matchingStyle = STYLE_PRESETS.find((style) => style.id === preset.name.toLowerCase() || (
      style.doorMaterial === preset.doorMaterial && style.doorColor === preset.doorColor && style.countertop === preset.countertop
    ));
    set({ modelPreset: preset, style: matchingStyle?.id ?? null, material: {
      doorMaterial: preset.doorMaterial,
      doorColor: preset.doorColor,
      bodyFollowsDoor: preset.bodyFollowsDoor,
      bodyColor: preset.bodyColor,
      countertop: preset.countertop,
      handleType: preset.handleType,
      handleColor: preset.handleColor,
      led: preset.led,
    } });
    setManual(!matchingStyle);
    setPresetError('');
  };

  const loadPresetFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try { applyPreset(parseModelPreset(JSON.parse(String(reader.result)))); }
      catch (error) { setPresetError(error instanceof Error ? error.message : 'JSON preset tidak valid.'); }
    };
    reader.readAsText(file);
  };

  const createPresetWithAi = async () => {
    if (!presetPrompt.trim()) return;
    setPresetBusy(true);
    try { applyPreset(await requestModelPreset(presetPrompt)); }
    catch (error) { setPresetError(error instanceof Error ? error.message : 'Preset AI gagal dibuat.'); }
    finally { setPresetBusy(false); }
  };
  const fieldId = (key: string) => `${fieldPrefix}-${key}`;
  const clearError = (key: string) => setErrors(({ [key]: _removed, ...rest }) => rest);
  const fail = (nextErrors: Record<string, string>) => {
    setErrors(nextErrors);
    const firstKey = Object.keys(nextErrors)[0];
    formRef.current?.querySelector<HTMLInputElement>(`[id="${fieldId(firstKey)}"]`)?.focus();
  };
  const appWidth = (def: typeof APPLIANCES[number]) => def.key === 'cooktop' && inp.options.gasRack ? 800 : def.width;
  const fittingWalls = (width: number) => walls.filter((wall) => wizardApplianceRange(walls, wall, width));
  const setAppliance = (key: ApplianceKey, patch: Partial<WizardAppliance>) => {
    setInp((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));
    clearError(key);
  };
  const changeGlobalHeight = (value: string) => {
    setDimensions((current) => ({ ...current, height: value }));
    const heightCm = parseWizardCm(value, DIMENSIONS.height.min, DIMENSIONS.height.max);
    if (heightCm !== null) useStore.getState().setGlobalHeight(heightCm * 10);
    clearError('height');
  };
  const changePlacement = (key: ApplianceKey, wallId: string, fromCorner: number) => {
    setOffsetDrafts((prev) => ({ ...prev, [key]: undefined }));
    setInp((prev) => ({ ...prev, manualAppliancePlacement: true, [key]: { ...prev[key], wallId, fromCorner } }));
    clearError(key);
  };

  const advance = () => {
    const nextErrors: Record<string, string> = {};
    if (step === 1) {
      const visible: DimensionKey[] = [...WALL_FIELDS[inp.shape], 'height'];
      if (inp.island) visible.push('islandW', 'islandD');
      if (!projectName.trim()) nextErrors.name = 'Isi nama proyek.';
      const next = { ...inp, lengths: { ...inp.lengths }, islandDims: { ...inp.islandDims } };
      for (const key of visible) {
        const { min, max } = DIMENSIONS[key];
        const value = parseWizardCm(dimensions[key], min, max);
        if (value === null) nextErrors[key] = `Masukkan angka antara ${min} dan ${max} cm (ketelitian 1 mm).`;
        else if (key === 'islandW') next.islandDims.w = value;
        else if (key === 'islandD') next.islandDims.d = value;
        else if (key !== 'height') next.lengths[key] = value;
      }
      if (Object.keys(nextErrors).length) return fail(nextErrors);

      const nextWalls = layoutWalls(next);
      const nextDrafts = { ...offsetDrafts };
      for (const def of APPLIANCES) {
        const app = next[def.key];
        const width = appWidth(def);
        const available = nextWalls.filter((wall) => wizardApplianceRange(nextWalls, wall, width));
        const wall = available.find((w) => w.id === app.wallId) ?? available[0];
        const oldWall = walls.find((w) => w.id === app.wallId);
        const oldRange = oldWall && wizardApplianceRange(walls, oldWall, width);
        const range = wall && wizardApplianceRange(nextWalls, wall, width);
        if (wall && range && (wall.id !== app.wallId || range.min !== oldRange?.min || range.max !== oldRange?.max)) {
          next[def.key] = { ...app, wallId: wall.id, fromCorner: Math.max(range.min, Math.min(range.max, app.fromCorner)) };
          delete nextDrafts[def.key];
        }
      }
      setInp(next);
      setOffsetDrafts(nextDrafts);
    } else {
      const next = { ...inp };
      for (const def of APPLIANCES) {
        const app = inp[def.key];
        if (!app.enabled) continue;
        const wall = walls.find((candidate) => candidate.id === app.wallId);
        const range = wall && wizardApplianceRange(walls, wall, appWidth(def));
        const offset = range && parseWizardCm(offsetDrafts[def.key] ?? String(app.fromCorner), range.min, range.max);
        if (!range) nextErrors[def.key] = 'Pilih dinding yang cukup panjang atau nonaktifkan alat ini.';
        else if (offset === null || offset === undefined) nextErrors[def.key] = `Masukkan jarak ${range.min}–${range.max} cm.`;
        else next[def.key] = { ...app, fromCorner: offset };
      }
      for (const wall of walls) {
        const devices = APPLIANCES.filter((def) => inp[def.key].enabled && inp[def.key].wallId === wall.id);
        const { start, end } = usableWall(walls, wall);
        if (devices.length && devices.reduce((sum, def) => sum + appWidth(def), 0) > end - start) {
          for (const { key } of devices) nextErrors[key] ??= `Appliance tidak muat di ${wall.name.toLowerCase()}. Pindahkan atau nonaktifkan salah satunya.`;
        }
      }
      if (Object.keys(nextErrors).length) return fail(nextErrors);
      setInp(next);
    }
    setErrors({});
    setStep(step + 1);
  };

  const generate = async (skip = false) => {
    const height = parseWizardCm(dimensions.height, DIMENSIONS.height.min, DIMENSIONS.height.max);
    const name = projectName.trim();
    if (!name || height === null || useStore.getState().shareMode === 'view') return;
    setStep(4);
    const msgs = ['Menghitung layout...', 'Menempatkan appliance...', 'Mengisi base cabinet...', 'Mengisi wall cabinet...', 'Menerapkan material...', 'Menyelesaikan...'];
    for (let i = 0; i < msgs.length; i++) { setProgress({ pct: Math.round(((i + 1) / msgs.length) * 100), msg: msgs[i] }); await new Promise((r) => setTimeout(r, 260)); }
    const state = useStore.getState();
    if (state.shareMode === 'view') { onClose(); return; }
    const ceilingMm = (Number(ceilingText) || 270) * 10;
    const verticalConfig = {
      baseTopMm: vcfg.baseTopMm,
      backsplashMm: vcfg.backsplashMm,
      upperMode: vcfg.upperMode,
      doubleStack: vcfg.doubleStack,
      tier2HeightMode: vcfg.tier2HeightMode,
      tier2DepthMm: vcfg.tier2DepthMm,
      ceilingHeightMm: ceilingMm,
      ceilingFiller: vcfg.ceilingFiller,
    };
    const input: WizardInput = designMode === 'catalog'
      ? { ...inp, material: { ...inp.material, doorMaterial: 'ACP' }, upperColorId: acpColors.upperColorId, lowerColorId: acpColors.lowerColorId, verticalConfig }
      : { ...inp, style: skip ? 'scandi' : manual ? null : inp.style, verticalConfig };
    if (name !== state.projectName) state.setProjectName(name);
    const count = commitGeneratedLayout(input, height, (warnings) => warnings.forEach((warning) => toast(warning, 'error')));
    if (designMode === 'catalog') {
      // Sembunyikan patung orang secara default pada hasil generate katalog agar tidak
      // menutupi sink & kompor; user tetap bisa menyalakannya dari menu Lihat (showPeople
      // adalah toggle global on/off — hiddenPeople bertipe string[] untuk per-individu).
      useStore.setState({ showPeople: false });
    }
    if (designMode === 'catalog' && (acpColors.countertopColor || acpColors.backsplashColor)) {
      applyAcpTwoTone({ countertopColor: acpColors.countertopColor, backsplashColor: acpColors.backsplashColor });
    }

    toast(`Layout dapur ${inp.shape}-shape dibuat: ${count} komponen`, 'success');
    onClose();
  };

  const PLAN_W = 420, PLAN_H = 230, PAD = 24;
  const defaultIsland = islandCenter({ ...inp, islandPos: null });
  const islandHalfW = inp.islandDims.w * 5, islandHalfD = inp.islandDims.d * 5;
  const planMaxX = Math.max(1000, ...walls.map((w) => Math.max(w.start.x, w.end.x)), inp.island ? defaultIsland.x + islandHalfW : 0);
  const planMaxZ = Math.max(1500, ...walls.map((w) => Math.max(w.start.z, w.end.z)), inp.island ? defaultIsland.z + islandHalfD + (inp.options.bar ? 600 : 0) : 0);
  const planK = Math.min((PLAN_W - PAD * 2) / planMaxX, (PLAN_H - PAD * 2) / planMaxZ);
  const PX = (x: number) => PAD + x * planK;
  const PZ = (z: number) => PAD + z * planK;

  const diagram = () => {
    const toWorld = (svg: SVGSVGElement, clientX: number, clientY: number): V2 | null => {
      const matrix = svg.getScreenCTM();
      if (!matrix) return null;
      const point = svg.createSVGPoint();
      point.x = clientX;
      point.y = clientY;
      const p = point.matrixTransform(matrix.inverse());
      return Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: (p.x - PAD) / planK, z: (p.y - PAD) / planK } : null;
    };
    const onMove = (e: PointerEvent<SVGSVGElement>) => {
      const drag = planDrag.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      const point = toWorld(e.currentTarget, e.clientX, e.clientY);
      if (!point) return;
      const x = point.x + drag.offset.x, z = point.z + drag.offset.z;
      if (drag.key === 'island') {
        const nextX = Math.max(islandHalfW, Math.min(planMaxX - islandHalfW, x));
        const nextZ = Math.max(islandHalfD, Math.min(planMaxZ - islandHalfD - (inp.options.bar ? 600 : 0), z));
        set({ islandPos: { x: Math.round(nextX) / 10, z: Math.round(nextZ) / 10 } });
        return;
      }
      const def = APPLIANCES.find((app) => app.key === drag.key);
      if (!def) return;
      const width = appWidth(def);
      const wall = nearestWall(fittingWalls(width), x, z);
      const range = wall && wizardApplianceRange(walls, wall, width);
      if (!wall || !range) return;
      const cm = Math.round(offsetOnWall(wall, x, z) - width / 2) / 10;
      const offset = Math.max(range.min, Math.min(range.max, cm));
      setInp((prev) => {
        const next = { ...prev, manualAppliancePlacement: true, [def.key]: { ...prev[def.key], wallId: wall.id, fromCorner: offset } };
        const peers = APPLIANCES.filter((app) => app.key !== def.key && next[app.key].enabled && next[app.key].wallId === wall.id);
        const resolved = resolveWallSlots([
          { key: def.key, offset: offset * 10, w: width },
          ...peers.map((app) => ({ key: app.key, offset: next[app.key].fromCorner * 10, w: appWidth(app) })),
        ], range.min * 10, (range.max + width / 10) * 10, def.key);
        for (const slot of resolved) if (slot.key !== def.key) next[slot.key] = { ...next[slot.key], fromCorner: slot.offset / 10 };
        return next;
      });
      setOffsetDrafts((prev) => ({ ...prev, [def.key]: undefined }));
      clearError(def.key);
    };
    const endDrag = (e: PointerEvent<SVGSVGElement>) => {
      if (planDrag.current?.pointerId === e.pointerId) planDrag.current = null;
    };
    const grab = (key: DragKey, center: V2) => (e: PointerEvent<SVGGElement>) => {
      const svg = e.currentTarget.ownerSVGElement;
      if (!svg || planDrag.current || e.button !== 0) return;
      const point = toWorld(svg, e.clientX, e.clientY);
      if (!point) return;
      e.preventDefault();
      e.stopPropagation();
      planDrag.current = { key, pointerId: e.pointerId, offset: { x: center.x - point.x, z: center.z - point.z } };
      svg.setPointerCapture?.(e.pointerId);
    };
    const isl = islandCenter(inp);
    return (
      <svg ref={svgRef} width="100%" viewBox={`0 0 ${PLAN_W} ${PLAN_H}`} className="rounded-xl select-none" style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)', touchAction: 'none' }} onPointerMove={onMove} onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}>
        {walls.map((w) => {
          const v = wallVec(w);
          return (
            <g key={w.id}>
              <line x1={PX(w.start.x)} y1={PZ(w.start.z)} x2={PX(w.end.x)} y2={PZ(w.end.z)} stroke="var(--text-primary)" strokeWidth={4} strokeLinecap="square" />
              <line x1={PX(w.start.x + v.normal.x * 300)} y1={PZ(w.start.z + v.normal.z * 300)} x2={PX(w.end.x + v.normal.x * 300)} y2={PZ(w.end.z + v.normal.z * 300)} stroke="var(--brand-primary)" strokeWidth={600 * planK} opacity={0.12} />
              <text x={PX((w.start.x + w.end.x) / 2 + v.normal.x * 900)} y={PZ((w.start.z + w.end.z) / 2 + v.normal.z * 900)} fontSize={10} textAnchor="middle" fill="var(--text-tertiary)">{w.name} · {(v.length / 10).toLocaleString('id-ID', { maximumFractionDigits: 1 })} cm</text>
            </g>
          );
        })}
        {planned.slots.map((slot) => {
          const appliance = APPLIANCES.find((a) => a.key === slot.key);
          const pos = placeOnWall(walls.find((wall) => wall.id === slot.wallId)!, slot.offset, slot.w, slot.d);
          const rw = slot.w * planK, rh = slot.d * planK, x = PX(pos.x), y = PZ(pos.z);
          const tr = `rotate(${pos.rotationY} ${x} ${y})`;
          return (
            <g key={slot.key} style={{ cursor: appliance ? 'grab' : 'default' }} onPointerDown={appliance ? grab(appliance.key, pos) : undefined}>
              <rect x={x - rw / 2} y={y - rh / 2} width={rw} height={rh} rx={3} fill={appliance?.color ?? '#64748B'} opacity={appliance ? 0.9 : 0.35} stroke="#fff" strokeWidth={1} transform={tr} />
              <text x={x} y={y + 3} fontSize={9} textAnchor="middle" fill="#fff" fontWeight={700} transform={tr} style={{ pointerEvents: 'none' }}>{appliance?.short ?? 'Base'}</text>
            </g>
          );
        })}
        {inp.island && (
          <g style={{ cursor: 'move' }} onPointerDown={grab('island', isl)}>
            <rect x={PX(isl.x - islandHalfW)} y={PZ(isl.z - islandHalfD)} width={islandHalfW * 2 * planK} height={islandHalfD * 2 * planK} rx={3} fill="var(--brand-primary)" opacity={0.5} />
            <text x={PX(isl.x)} y={PZ(isl.z) + 3} fontSize={9} textAnchor="middle" fill="var(--text-primary)" fontWeight={700} style={{ pointerEvents: 'none' }}>Island</text>
          </g>
        )}
      </svg>
    );
  };
  const errorText = (key: string) => errors[key] && <p id={`${fieldId(key)}-error`} className="text-xs text-red-600" role="alert">{errors[key]}</p>;
  const validationProps = (key: string) => ({
    id: fieldId(key), 'aria-invalid': Boolean(errors[key]), 'aria-describedby': errors[key] ? `${fieldId(key)}-error` : undefined,
  });
  const dimensionField = (key: DimensionKey) => {
    const label = `${DIMENSIONS[key].label} (cm)`;
    return (
      <Field key={key} label={label}>
        <input {...validationProps(key)} aria-label={label} inputMode="decimal" className="input mono" value={dimensions[key]} onChange={(e) => {
          if (key === 'height') changeGlobalHeight(e.target.value);
          else setDimensions((current) => ({ ...current, [key]: e.target.value }));
          clearError(key);
        }} />
        {errorText(key)}
      </Field>
    );
  };
  const appRow = (def: typeof APPLIANCES[number]) => {
    const { key, label } = def;
    const a = inp[key];
    const width = appWidth(def);
    const options = fittingWalls(width);
    const changeWall = (wall: Wall) => {
      const range = wizardApplianceRange(walls, wall, width);
      if (range) changePlacement(key, wall.id, Math.max(range.min, Math.min(range.max, a.fromCorner)));
    };
    const changeOffset = (value: string) => {
      setOffsetDrafts((prev) => ({ ...prev, [key]: value }));
      const wall = options.find((candidate) => candidate.id === a.wallId);
      const range = wall && wizardApplianceRange(walls, wall, width);
      const offset = range && parseWizardCm(value, range.min, range.max);
      if (offset !== undefined && offset !== null) setInp((prev) => ({ ...prev, manualAppliancePlacement: true, [key]: { ...prev[key], fromCorner: offset } }));
      else clearError(key);
    };
    return (
      <div key={key} className="grid items-center gap-2 rounded-xl p-2" style={{ gridTemplateColumns: '28px 1fr 1fr 1fr', background: a.enabled ? 'var(--bg-secondary)' : 'transparent', border: '1px solid var(--border)' }}>
        <button type="button" role="switch" aria-label={label} aria-checked={a.enabled} className={`switch ${a.enabled ? 'on' : ''}`} style={{ transform: 'scale(0.85)' }} onClick={() => setAppliance(key, { enabled: !a.enabled })} />
        <span className="text-[13px] font-semibold">{label}</span>
        <select aria-label={`Dinding ${label}`} className="input" style={{ height: 30, minWidth: 145 }} value={options.some((w) => w.id === a.wallId) ? a.wallId : ''} disabled={!a.enabled || !options.length} onChange={(e) => {
          const wall = options.find((candidate) => candidate.id === e.target.value);
          if (wall) changeWall(wall);
        }}>
          <option value="" disabled>{options.length ? 'Pilih dinding' : 'Tidak muat'}</option>
          {options.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
        <div className="flex items-center gap-1">
          <input {...validationProps(key)} aria-label={`Jarak ${label} (cm)`} inputMode="decimal" className="input mono" style={{ height: 30 }} disabled={!a.enabled} value={offsetDrafts[key] ?? String(a.fromCorner)} onChange={(e) => changeOffset(e.target.value)} />
          <span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>cm</span>
        </div>
        {errors[key] && <div className="col-span-4">{errorText(key)}</div>}
      </div>
    );
  };

  const summary = useMemo(() => step === 3 ? generateLayout(inp, useStore.getState().settings) : null, [inp, step]);

  return (
    <Modal onClose={step === 4 ? undefined : onClose} width={step === 3 ? 1060 : 780} tour="wizard-modal">
      <div ref={formRef} className="p-6 flex flex-col gap-5">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: 'var(--brand-primary)', color: '#fff' }}><Wand2 size={20} /></span>
          <div className="flex-1"><h3 className="text-[18px] font-bold">Magic Generator</h3><p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>Langkah {step} dari 4 — {['Bentuk dapur', 'Posisi appliance', 'Material & warna', 'Generate'][step - 1]}</p></div>
          {step < 4 && <button className="icon-btn" onClick={onClose}><X size={16} /></button>}
        </div>
        <div className="flex gap-1.5">{[1, 2, 3, 4].map((i) => <div key={i} className="h-1.5 flex-1 rounded-full" style={{ background: i <= step ? 'var(--brand-primary)' : 'var(--border)' }} />)}</div>

        {step === 1 && (
          <div className="flex flex-col gap-4">
            <Field label="Nama proyek">
              <input {...validationProps('name')} aria-label="Nama proyek" className="input" value={projectName} onChange={(e) => { setProjectName(e.target.value); clearError('name'); }} />
              {errorText('name')}
            </Field>
            <section className="rounded-xl p-3" style={{ border: '1px solid var(--border)' }}>
              <label className="text-[12px] font-bold">Preset Struktur Kabinet</label>
              <select className="input mt-2 w-full" value={structurePreset} onChange={(event) => chooseStructure(event.target.value)}>
                <option value="minimalis-hemat">Minimalis Hemat</option><option value="laci-modern">Laci Modern</option><option value="full-plafon">Full Plafon</option><option value="rak-terbuka">Rak Terbuka</option><option value="aksen-kaca">Aksen Kaca</option>
              </select>
            </section>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {SHAPES.map((sh) => <button key={sh.id} type="button" className="tile p-3 flex flex-col items-center gap-2" style={inp.shape === sh.id ? { borderColor: 'var(--brand-primary)', background: 'var(--bg-selected)' } : undefined} onClick={() => set({ shape: sh.id })}><svg width="72" height="66" viewBox="0 0 100 90"><path d={sh.path} fill={inp.shape === sh.id ? 'var(--brand-primary)' : 'var(--text-tertiary)'} opacity={0.85} /></svg><span className="text-[13px] font-bold">{sh.name}</span><span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>{sh.desc}</span></button>)}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="col-span-full grid grid-cols-2 sm:grid-cols-4 gap-3">{WALL_FIELDS[inp.shape].map(dimensionField)}</div>
              <Field label="Tinggi Plafon (cm)">
                <input aria-label="Tinggi Plafon (cm)" inputMode="decimal" className="input mono" value={ceilingText} onChange={(e) => setCeilingText(e.target.value)} />
              </Field>
            </div>
            {(() => {
              // Info ringkas live — pengganti dimensionField('height') lama yang menimpa
              // globalCabinetHeight ke 240cm. Puncak kabinet dihitung dari verticalConfig
              // Step 3 (vcfg) mengikuti rumus yang sama dengan resolveVerticalSettings.
              const ceilingMm = (Number(ceilingText) || 270) * 10;
              const tier1H = vcfg.upperMode === 'full' ? Math.max(300, ceilingMm - vcfg.baseTopMm - vcfg.backsplashMm) : vcfg.upperMode;
              let totalUpperH = tier1H;
              if (vcfg.doubleStack && vcfg.upperMode !== 'full') {
                const tier2H = vcfg.tier2HeightMode === 'full' ? Math.max(250, ceilingMm - vcfg.baseTopMm - vcfg.backsplashMm - tier1H) : vcfg.tier2HeightMode;
                totalUpperH = tier1H + tier2H;
              }
              const puncakKabinetMm = vcfg.baseTopMm + vcfg.backsplashMm + totalUpperH;
              return (
                <div className="rounded-xl p-3 text-[12px] font-bold flex items-center justify-between" style={{ border: '1px solid var(--border)', background: 'var(--bg-secondary)' }}>
                  <span>Puncak Kabinet: {Math.round(puncakKabinetMm / 10)} cm</span>
                  <span>Plafon: {Math.round(ceilingMm / 10)} cm</span>
                </div>
              );
            })()}

            <section className="rounded-xl p-3 flex flex-col gap-3" style={{ border: '1px solid var(--border)' }}>
              <span className="text-[12px] font-bold">Aturan Tinggi &amp; Lapis Kabinet</span>
              <Field label="Kabinet Bawah s/d Top Table" inline>
                <input aria-label="Kabinet Bawah s/d Top Table (mm)" inputMode="decimal" className="input mono" value={vcfg.baseTopMm} onChange={(e) => setVcfg((p) => ({ ...p, baseTopMm: Number(e.target.value) || p.baseTopMm }))} />
              </Field>
              <div className="flex flex-col gap-1.5">
                <span className="label">Tinggi Backsplash</span>
                <div className="seg">
                  {[600, 700, 800].map((mm) => (
                    <button key={mm} type="button" className={vcfg.backsplashMm === mm ? 'active' : ''} onClick={() => setVcfg((p) => ({ ...p, backsplashMm: mm }))}>{mm / 10} cm{mm === 600 ? ' (Default)' : ''}</button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="label">Tinggi Kabinet Atas</span>
                <div className="seg flex-wrap">
                  {([600, 700, 800, 1000, 'full'] as const).map((mode) => (
                    <button key={mode} type="button" className={vcfg.upperMode === mode ? 'active' : ''} onClick={() => setVcfg((p) => ({ ...p, upperMode: mode }))}>{mode === 'full' ? 'Full Plafon' : `${mode / 10} cm${mode === 600 ? ' (Default)' : ''}`}</button>
                  ))}
                </div>
              </div>
              <Toggle label="Kabinet Atas 2 Lapis" checked={vcfg.doubleStack} onChange={(v) => setVcfg((p) => ({ ...p, doubleStack: v }))} />
              {vcfg.doubleStack && (
                <>
                  <div className="flex flex-col gap-1.5">
                    <span className="label">Tebal Lapis Paling Atas</span>
                    <div className="seg">
                      {[500, 550, 600].map((mm) => (
                        <button key={mm} type="button" className={vcfg.tier2DepthMm === mm ? 'active' : ''} onClick={() => setVcfg((p) => ({ ...p, tier2DepthMm: mm }))}>{mm / 10} cm{mm === 600 ? ' (Default)' : ''}</button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <span className="label">Tinggi Lapis Atas</span>
                    <div className="seg flex-wrap">
                      {([400, 500, 600, 'full'] as const).map((mode) => (
                        <button key={mode} type="button" className={vcfg.tier2HeightMode === mode ? 'active' : ''} onClick={() => setVcfg((p) => ({ ...p, tier2HeightMode: mode }))}>{mode === 'full' ? 'Full' : `${mode / 10} cm${mode === 600 ? ' (Default)' : ''}`}</button>
                      ))}
                    </div>
                  </div>
                </>
              )}
              <Toggle
                label="Tutup Plafon (Ditutup Panel Mati Tanpa Pintu)"
                hint={(() => {
                  const ceiling = Number(ceilingText) * 10 || 2700;
                  const upperH = vcfg.upperMode === 'full' ? 0 : vcfg.upperMode;
                  const gap = Math.max(0, ceiling - vcfg.baseTopMm - vcfg.backsplashMm - upperH);
                  return `Sisa celah ke plafon: ${Math.round(gap / 10)} cm`;
                })()}
                checked={vcfg.ceilingFiller}
                onChange={(v) => setVcfg((p) => ({ ...p, ceilingFiller: v }))}
              />
            </section>
            <div className="rounded-xl p-3 flex flex-col gap-3" style={{ border: '1px solid var(--border)' }}>
              <Toggle label="Tambahkan Island" hint="Meja tengah dengan kabinet 4 sisi" checked={inp.island} onChange={(v) => set({ island: v })} />
              {inp.island && <div className="grid grid-cols-2 gap-3">{dimensionField('islandW')}{dimensionField('islandD')}</div>}
            </div>
          </div>
        )}
        {step === 2 && (
          <div className="grid md:grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <div className="grid text-[11px] font-bold uppercase tracking-wide px-2" style={{ gridTemplateColumns: '28px 1fr 1fr 1fr', color: 'var(--text-tertiary)' }}><span /><span>Appliance</span><span>Dinding</span><span>Jarak dari sudut kiri</span></div>
              {APPLIANCES.map(appRow)}
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 mt-2">
                {([['magiccom', 'Magic Com pull-out rel'], ['dispenser', 'Dispenser air'], ['microwave', 'Microwave'], ['bar', 'Meja Bar di island'], ['dishRack', 'Rak piring tarik di sink'], ['spiceRack', 'Rak bumbu dekat kompor'], ['gasRack', 'Rak gas 12kg']] as const).map(([k, l]) => (
                  <label key={k} className="flex items-center gap-2 text-[12.5px] cursor-pointer"><input type="checkbox" className="accent-[var(--brand-primary)]" checked={inp.options[k]} disabled={(k === 'bar' && !inp.island) || (k === 'dispenser' && !inp.electronic.enabled) || (k === 'dishRack' && !inp.sink.enabled) || ((k === 'spiceRack' || k === 'gasRack') && !inp.cooktop.enabled)} onChange={(e) => {
                    const checked = e.target.checked;
                    set({ options: { ...inp.options, [k]: checked } });
                    if (k === 'gasRack') {
                      const wall = walls.find((candidate) => candidate.id === inp.cooktop.wallId);
                      const range = wall && wizardApplianceRange(walls, wall, checked ? 800 : 600);
                      if (wall && range) changePlacement('cooktop', wall.id, Math.max(range.min, Math.min(range.max, inp.cooktop.fromCorner)));
                    }
                  }} />{l}</label>
                ))}
              </div>
              <div className="rounded-xl p-3 flex flex-col gap-3" style={{ border: '1px solid var(--border)' }}>
                <Toggle label="Meja Beton" hint="Gunakan slab dan sekat beton pada kabinet bawah" checked={!!inp.concreteExisting} onChange={(checked) => set({ concreteExisting: checked ? { ...DEFAULT_CONCRETE_EXISTING, slabMm: commitNumberText(slabText, 175, 150, 200), postMm: commitNumberText(postText, 100, 50, 250) } : undefined })} />
                {inp.concreteExisting && <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2"><Toggle label="Pengecoran baru (masuk HPP)" checked={!!inp.concreteExisting.cast} onChange={(checked) => set({ concreteExisting: { ...inp.concreteExisting!, cast: checked ? DEFAULT_CONCRETE_CAST : undefined } })} /></div>
                  <Field label="Tebal slab (mm)"><input type="number" className="input mono" min={150} max={200} value={slabText} onFocus={() => setSlabText(String(inp.concreteExisting?.slabMm ?? 175))} onChange={(e) => setSlabText(e.target.value)} onBlur={() => { const value = commitNumberText(slabText, inp.concreteExisting?.slabMm ?? 175, 150, 200); setSlabText(String(value)); set({ concreteExisting: { ...(inp.concreteExisting ?? DEFAULT_CONCRETE_EXISTING), slabMm: value } }); }} /></Field>
                  <Field label="Tebal tiang (mm)"><input type="number" className="input mono" min={50} max={250} value={postText} onFocus={() => setPostText(String(inp.concreteExisting?.postMm ?? 100))} onChange={(e) => setPostText(e.target.value)} onBlur={() => { const value = commitNumberText(postText, inp.concreteExisting?.postMm ?? 100, 50, 250); setPostText(String(value)); set({ concreteExisting: { ...(inp.concreteExisting ?? DEFAULT_CONCRETE_EXISTING), postMm: value } }); }} /></Field>
                </div>}
              </div>
            </div>
            <div className="flex flex-col gap-2">{diagram()}<p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>Seret kotak appliance atau island langsung di diagram: pindah ke dinding lain atau ubah jaraknya dari sudut kiri (cm).</p></div>
          </div>
        )}
        {step === 3 && (
          <div className="flex flex-col gap-4">
            <div className="seg self-start">
              <button className={designMode === 'catalog' ? 'active' : ''} onClick={() => setDesignMode('catalog')}>Katalog ACP Doff</button>
              <button className={designMode === 'preset' ? 'active' : ''} onClick={() => { setDesignMode('preset'); setManual(false); }}>Preset Style</button>
              <button className={designMode === 'manual' ? 'active' : ''} onClick={() => { setDesignMode('manual'); setManual(true); }}>Manual</button>
            </div>
            {designMode === 'catalog' && (
              <AcpCatalogPicker
                shape={inp.shape}
                selection={{ catalogPresetId: inp.catalogPresetId, ...acpColors }}
                onChange={(patch) => {
                  setAcpColors((prev) => ({ ...prev, ...patch }));
                  set({
                    catalogPresetId: patch.catalogPresetId ?? inp.catalogPresetId,
                    upperColorId: patch.upperColorId ?? acpColors.upperColorId,
                    lowerColorId: patch.lowerColorId ?? acpColors.lowerColorId,
                    material: { ...inp.material, doorMaterial: 'ACP', countertop: inp.material.countertop },
                  });
                }}
                onApplyModelSuggestion={(model) => {
                  if (model.flags?.suggestDoubleStack) setVcfg((p) => ({ ...p, doubleStack: true }));
                  if (model.flags?.suggestCeilingFiller) setVcfg((p) => ({ ...p, ceilingFiller: true }));
                }}
              />
            )}
            {designMode !== 'catalog' && (
              <>
                <div className="rounded-xl p-3 flex flex-col gap-3" style={{ border: '1px solid var(--border)' }}>
                  <div className="flex items-center gap-2"><Sparkles size={16} style={{ color: 'var(--brand-primary)' }} /><span className="text-[13px] font-bold">Model Desain</span></div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="btn btn-secondary cursor-pointer"><input type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; if (file) loadPresetFile(file); e.currentTarget.value = ''; }} />Upload JSON Preset</label>
                    <input className="input flex-1 min-w-[180px]" placeholder="Contoh: dapur japandi kayu hangat..." value={presetPrompt} onChange={(e) => setPresetPrompt(e.target.value)} />
                    <button type="button" className="btn btn-secondary" disabled={presetBusy || !presetPrompt.trim()} onClick={createPresetWithAi}>{presetBusy ? 'Membuat…' : 'Buat Preset Baru dengan AI'}</button>
                  </div>
                  {inp.modelPreset && <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Aktif: <b>{inp.modelPreset.name}</b> — {inp.modelPreset.desc}</p>}
                  {presetError && <p className="text-[11px]" style={{ color: 'var(--danger, #dc2626)' }}>{presetError}</p>}
                </div>
                {!manual ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {STYLE_PRESETS.map((p) => <button key={p.id} type="button" className="tile p-3 flex flex-col gap-2" style={inp.style === p.id ? { borderColor: 'var(--brand-primary)', background: 'var(--bg-selected)' } : undefined} onClick={() => set({ style: p.id })}><div className="flex gap-1"><span className="w-8 h-8 rounded-lg" style={{ background: p.doorColor }} /><span className="w-8 h-8 rounded-lg" style={{ background: p.bodyColor }} /><span className="w-8 h-8 rounded-lg" style={{ background: COUNTERTOP_TYPES[p.countertop].base, border: '1px solid var(--border)' }} /><span className="w-8 h-8 rounded-lg" style={{ background: p.handleColor }} /></div><span className="text-[13px] font-bold">{p.name}</span><span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>{p.desc}</span></button>)}
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-4">
                    <Field label="Material pintu"><Select value={inp.material.doorMaterial} onChange={(v) => set({ material: { ...inp.material, doorMaterial: v as DoorMaterial } })} options={(['HPL', 'Duco', 'PVC', 'ACP', 'Solid Wood', 'Glass'] as DoorMaterial[]).map((v) => ({ value: v, label: v }))} /></Field>
                    <ColorPicker label="Warna pintu" value={inp.material.doorColor} onChange={(hex) => set({ material: { ...inp.material, doorColor: hex } })} />
                    <Field label="Countertop"><Select value={inp.material.countertop} onChange={(v) => set({ material: { ...inp.material, countertop: v as CountertopType } })} options={(Object.keys(COUNTERTOP_TYPES) as CountertopType[]).map((k) => ({ value: k, label: COUNTERTOP_TYPES[k].name }))} /></Field>
                    <Field label="Handle"><Select value={inp.material.handleType} onChange={(v) => set({ material: { ...inp.material, handleType: v as HandleType } })} options={(Object.keys(HANDLE_TYPES) as HandleType[]).map((k) => ({ value: k, label: HANDLE_TYPES[k] }))} /></Field>
                    <ColorPicker label="Warna handle" value={inp.material.handleColor} onChange={(hex) => set({ material: { ...inp.material, handleColor: hex } })} />
                    <div className="flex flex-col gap-3 pt-5"><Toggle label="Material body sama ikut pintu" checked={inp.material.bodyFollowsDoor} onChange={(v) => set({ material: { ...inp.material, bodyFollowsDoor: v } })} /><Toggle label="LED strip under-cabinet" checked={inp.material.led} onChange={(v) => set({ material: { ...inp.material, led: v } })} /></div>
                    {!inp.material.bodyFollowsDoor && <ColorPicker label="Warna body" value={inp.material.bodyColor} onChange={(hex) => set({ material: { ...inp.material, bodyColor: hex } })} />}
                  </div>
                )}
              </>
            )}
            {summary && (
              <section className="rounded-xl p-3 text-xs" style={{ border: '1px solid var(--border)' }} aria-label="Ringkasan layout">
                <h4 className="font-bold">{projectName.trim()} · {summary.items.length} komponen</h4>
                <ul className="mt-1 space-y-1">
                  {summary.walls.map((wall: Wall) => <li key={wall.id}>{wall.name} ({Math.round(wallVec(wall).length) / 10} cm): {summary.items.filter((item: typeof summary.items[number]) => item.wallId === wall.id).map((item: typeof summary.items[number]) => item.name ?? item.type).join(', ') || 'tanpa komponen'}</li>)}
                  {inp.island && <li>Island Table{inp.options.bar ? ', Meja Bar' : ''}</li>}
                </ul>
              </section>
            )}
          </div>
        )}
        {step === 4 && (
          <div className="flex flex-col items-center gap-4 py-8">
            <Sparkles size={36} style={{ color: 'var(--brand-primary)' }} className="float-anim" />
            <div className="w-full max-w-md progress"><div style={{ width: `${progress?.pct ?? 0}%` }} /></div>
            <span className="text-[13px] font-semibold">{progress?.msg ?? 'Mempersiapkan…'}</span>
          </div>
        )}
        {step < 4 && (
          <div className="flex items-center gap-2 pt-2" style={{ borderTop: '1px solid var(--border)' }}>
            {step === 3 && <button className="btn btn-ghost" onClick={() => generate(true)}>Skip & Generate</button>}
            <div className="flex-1" />
            {step > 1 && <button className="btn btn-secondary" onClick={() => { setErrors({}); planDrag.current = null; setStep(step - 1); }}><ArrowLeft size={15} />Kembali</button>}
            {step < 3 && <button className="btn btn-primary" onClick={advance}>Lanjut<ArrowRight size={15} /></button>}
            {step === 3 && <button className="btn btn-primary" onClick={() => generate()}><Check size={15} />Generate Dapur</button>}
          </div>
        )}
      </div>
    </Modal>
  );
}
