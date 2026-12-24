import type { CustomShape, FroyekNotice, ProjectData } from '../types';
import { DEFAULT_LED, DEFAULT_MATERIALS, DEFAULT_SETTINGS } from '../lib/constants';

export type DesignCell = {
  id: string;
  size: { mm: number } | { fr: number };
  split?: 'rows' | 'columns';
  cells?: DesignCell[];
  noCells?: boolean;
  front?: 'none' | 'swing_left' | 'swing_right' | 'double' | 'lift_up' | 'flap_down' | 'sliding' | 'drawer' | 'glass';
  content?: 'empty' | 'shelves' | 'hanger' | 'appliance' | 'gas' | 'sink';
  shelves?: number;
  pricingTags?: PricingTag[];
};

export type PricingTag = { tag: string; unit: 'm1' | 'm2' | 'unit' | 'titik'; qty: number };
export type SurfacePattern = { kind: 'plain' | 'slat' | 'shaker' | 'fluted' | 'grid' | 'beadboard'; direction?: 'vertical' | 'horizontal'; pitchMm?: number; grooveMm?: number; reliefMm?: number };
export type FroyekDesignV3 = {
  schemaVersion: 'FroyekDesignV3';
  projectName: string;
  units: Array<{
    id: string; label: string; category: 'base' | 'wall' | 'tall' | 'wardrobe' | 'tv' | 'desk' | 'vanity' | 'custom';
    positionMm: { x: number; y: number; z: number }; rotationDeg: number; dimsMm: { w: number; h: number; d: number }; boardMm: number;
    split: 'rows' | 'columns'; cells: DesignCell[]; noCells?: boolean; surfacePattern?: SurfacePattern;
    materials: Partial<Record<'upper_door' | 'lower_door' | 'carcass' | 'countertop' | 'backsplash' | 'toe_kick', string>>; pricingTags?: PricingTag[];
  }>;
  customAssemblies: Array<{ id: string; label: string; originMm: { x: number; y: number; z: number }; parts: Array<{ kind: 'box' | 'cylinder' | 'sphere' | 'torus' | 'prism'; sizeMm: { w: number; h: number; d: number }; offsetMm: { x: number; y: number; z: number }; color: string }>; pricingTags: PricingTag[] }>;
  settings?: { backsplashHeightMm?: number; countertopThicknessMm?: number };
};

export type ParseResult = { success: true; design: FroyekDesignV3 } | { success: false; errors: string[] };
const MAX = { units: 60, assemblies: 40, parts: 80, cells: 400, depth: 6, dim: 12_000 };
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const record = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const path = (p: (string | number)[]) => p.length ? p.join('.') : '$';
const oneOf = <T extends string>(v: unknown, values: readonly T[], p: (string | number)[], errors: string[]): v is T => {
  if (!values.includes(v as T)) { errors.push(`${path(p)}: nilai tidak dikenal`); return false; }
  return true;
};
function dimension(v: unknown, p: (string | number)[], errors: string[]) { if (!finite(v) || v < 1 || v > MAX.dim) errors.push(`${path(p)}: harus finite dan 1..12000 mm`); }
function vec(v: unknown, fields: string[], p: (string | number)[], errors: string[]) { if (!record(v)) { errors.push(`${path(p)}: objek wajib`); return; } for (const f of fields) if (!finite(v[f])) errors.push(`${path([...p, f])}: harus finite`); }
function stringField(v: unknown, p: (string | number)[], errors: string[], max = 120): v is string { if (typeof v !== 'string' || v.length > max) { errors.push(`${path(p)}: string maksimal ${max} karakter`); return false; } return true; }

const FRONT = ['none', 'swing_left', 'swing_right', 'double', 'lift_up', 'flap_down', 'sliding', 'drawer', 'glass'] as const;
const CONTENT = ['empty', 'shelves', 'hanger', 'appliance', 'gas', 'sink'] as const;
const TAG_UNITS = ['m1', 'm2', 'unit', 'titik'] as const;
const CATEGORIES = ['base', 'wall', 'tall', 'wardrobe', 'tv', 'desk', 'vanity', 'custom'] as const;
const PARTS = ['box', 'cylinder', 'sphere', 'torus', 'prism'] as const;
const PATTERNS = ['plain', 'slat', 'shaker', 'fluted', 'grid', 'beadboard'] as const;

function tags(value: unknown, p: (string | number)[], errors: string[]): PricingTag[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) { errors.push(`${path(p)}: array wajib`); return undefined; }
  const result: PricingTag[] = [];
  for (let i = 0; i < value.length; i += 1) {
    const tag = value[i]; const tp = [...p, i];
    if (!record(tag)) { errors.push(`${path(tp)}: objek wajib`); continue; }
    const validTag = stringField(tag.tag, [...tp, 'tag'], errors, 120);
    const validUnit = oneOf(tag.unit, TAG_UNITS, [...tp, 'unit'], errors);
    if (!finite(tag.qty) || tag.qty < 0) errors.push(`${path([...tp, 'qty'])}: harus finite dan tidak negatif`);
    if (validTag && validUnit && finite(tag.qty) && tag.qty >= 0) result.push({ tag: tag.tag as string, unit: tag.unit as PricingTag['unit'], qty: tag.qty });
  }
  return result;
}

function validateCell(value: unknown, p: (string | number)[], depth: number, ids: Set<string>, state: { cells: number }, errors: string[], seen: WeakSet<object>): DesignCell | null {
  if (!record(value)) { errors.push(`${path(p)}: sel wajib objek`); return null; }
  if (seen.has(value)) { errors.push(`${path(p)}: siklus sel tidak diizinkan`); return null; }
  seen.add(value);
  state.cells += 1;
  if (state.cells > MAX.cells) { errors.push(`${path(p)}: total sel melebihi 400`); seen.delete(value); return null; }
  if (depth > MAX.depth) { errors.push(`${path(p)}: kedalaman sel maksimal 6`); seen.delete(value); return null; }
  const id = value.id;
  const validId = typeof id === 'string' && id.length > 0;
  if (!validId) errors.push(`${path([...p, 'id'])}: id wajib`); else if (ids.has(id)) errors.push(`${path([...p, 'id'])}: ID duplikat`); else ids.add(id);
  const size = value.size;
  let validSize = false;
  if (!record(size) || Object.keys(size).length !== 1 || (!('mm' in size) && !('fr' in size))) errors.push(`${path([...p, 'size'])}: tepat satu mm atau fr wajib`);
  else { const key = 'mm' in size ? 'mm' : 'fr'; validSize = finite(size[key]) && (key === 'mm' ? (size[key] as number) >= 1 && (size[key] as number) <= MAX.dim : (size[key] as number) > 0); if (!validSize) errors.push(`${path([...p, 'size', key])}: nilai tidak valid`); }
  let split: DesignCell['split']; if (value.split !== undefined && oneOf(value.split, ['rows', 'columns'] as const, [...p, 'split'], errors)) split = value.split;
  const noCells = value.noCells === true;
  if (value.noCells !== undefined && typeof value.noCells !== 'boolean') errors.push(`${path([...p, 'noCells'])}: boolean wajib`);
  const children: DesignCell[] = [];
  if (value.cells !== undefined) {
    if (!Array.isArray(value.cells)) errors.push(`${path([...p, 'cells'])}: array wajib`);
    else if (value.cells.length > MAX.cells - state.cells) errors.push(`${path([...p, 'cells'])}: array melewati batas total sel`);
    else if (depth < MAX.depth) for (let i = 0; i < value.cells.length; i += 1) { const child = validateCell(value.cells[i], [...p, 'cells', i], depth + 1, ids, state, errors, seen); if (child) children.push(child); }
    else if (value.cells.length) errors.push(`${path([...p, 'cells'])}: kedalaman sel maksimal 6`);
  }
  if (!children.length && Array.isArray(value.cells) && value.cells.length === 0 && !noCells) errors.push(`${path([...p, 'cells'])}: minimal satu sel atau noCells=true`);
  if (value.front !== undefined) oneOf(value.front, FRONT, [...p, 'front'], errors);
  if (value.content !== undefined) oneOf(value.content, CONTENT, [...p, 'content'], errors);
  if (value.shelves !== undefined && (!Number.isInteger(value.shelves) || (value.shelves as number) < 0)) errors.push(`${path([...p, 'shelves'])}: integer tidak negatif wajib`);
  const pricingTags = tags(value.pricingTags, [...p, 'pricingTags'], errors);
  seen.delete(value);
  if (!validId || !validSize) return null;
  return { id, size: size as DesignCell['size'], split, noCells: noCells || undefined, cells: children.length ? children : undefined, front: value.front as DesignCell['front'], content: value.content as DesignCell['content'], shelves: value.shelves as number | undefined, pricingTags };
}

function resolveAxis(cells: DesignCell[], parentMm: number, boardMm: number): number[] {
  const fixed = cells.reduce((sum, c) => sum + ('mm' in c.size ? c.size.mm : 0), 0);
  const fractional = cells.filter((c) => 'fr' in c.size);
  const available = parentMm - boardMm * Math.max(0, cells.length - 1) - fixed;
  if (available < 0) throw new Error('cells: ukuran melebihi ruang induk');
  if (fractional.length === 0) { if (available !== 0) throw new Error('cells: ukuran fixed harus memenuhi ruang induk'); return cells.map((c) => ('mm' in c.size ? c.size.mm : 0)); }
  const totalFr = fractional.reduce((sum, c) => sum + (c.size as { fr: number }).fr, 0);
  const result: number[] = []; let used = 0; const lastFraction = fractional.length - 1;
  let fractionIndex = 0;
  for (const cell of cells) {
    if ('mm' in cell.size) result.push(cell.size.mm);
    else { const resolved = fractionIndex === lastFraction ? available - used : Math.floor(available * (cell.size as { fr: number }).fr / totalFr); result.push(resolved); used += resolved; fractionIndex += 1; }
  }
  if (result.some((size) => size < 1)) throw new Error('cells: sel tidak boleh berukuran nol');
  return result;
}

export function resolveCells(cells: DesignCell[], parentMm: number, boardMm = 18): Array<DesignCell & { resolvedMm: number }> {
  if (!Number.isFinite(parentMm) || parentMm < 1) throw new Error('parentMm harus finite dan positif');
  return resolveAxis(cells, parentMm, boardMm).map((resolvedMm, index) => ({ ...cells[index], resolvedMm }));
}

type LayoutCell = { cell: DesignCell; w: number; h: number; x: number; y: number; path: (string | number)[] };
function layoutCells(cells: DesignCell[], w: number, h: number, boardMm: number, split: 'rows' | 'columns', p: (string | number)[], originX = 0, originY = 0): LayoutCell[] {
  if (!cells.length) return [];
  const axis = resolveAxis(cells, split === 'columns' ? w : h, boardMm);
  let cursor = 0;
  return cells.flatMap((cell, index) => {
    const size = axis[index]; const childW = split === 'columns' ? size : w; const childH = split === 'rows' ? size : h;
    const center = cursor + size / 2; cursor += size + boardMm;
    const x = split === 'columns' ? originX + center - w / 2 : originX; const y = split === 'rows' ? originY + center - h / 2 : originY + h / 2;
    if (cell.cells?.length) return layoutCells(cell.cells, childW, childH, boardMm, cell.split ?? split, [...p, index, 'cells'], (cell.split ?? split) === 'rows' ? x : x - childW / 2, (cell.split ?? split) === 'columns' ? y : y - childH / 2);
    return [{ cell, w: childW, h: childH, x, y, path: [...p, index] }];
  });
}

function geometryError(unit: FroyekDesignV3['units'][number], p: (string | number)[], errors: string[]) {
  if (unit.noCells) return;
  try { layoutCells(unit.cells, unit.dimsMm.w, unit.dimsMm.h, unit.boardMm, unit.split, [...p, 'cells']); }
  catch (error) { errors.push(`${path([...p, 'cells'])}: ${(error as Error).message}`); }
}

export function parseFroyekDesignV3(raw: unknown): ParseResult {
  const errors: string[] = [];
  if (!record(raw) || raw.schemaVersion !== 'FroyekDesignV3') return { success: false, errors: ['schemaVersion harus FroyekDesignV3'] };
  if (!stringField(raw.projectName, ['projectName'], errors)) errors.push('projectName: string maksimal 120 karakter');
  const rawUnits = Array.isArray(raw.units) ? raw.units : []; const rawAssemblies = Array.isArray(raw.customAssemblies) ? raw.customAssemblies : [];
  if (!Array.isArray(raw.units)) errors.push('units: array wajib'); else if (raw.units.length > MAX.units) errors.push('units: array maksimal 60');
  if (!Array.isArray(raw.customAssemblies)) errors.push('customAssemblies: array wajib'); else if (raw.customAssemblies.length > MAX.assemblies) errors.push('customAssemblies: array maksimal 40');
  const unitIds = new Set<string>(); const units: FroyekDesignV3['units'] = []; const state = { cells: 0 };
  for (let i = 0; i < Math.min(rawUnits.length, MAX.units); i += 1) {
    const u = rawUnits[i]; const p = ['units', i]; if (!record(u)) { errors.push(`${path(p)}: objek wajib`); continue; }
    const validId = typeof u.id === 'string' && u.id.length > 0; if (!validId) errors.push(`${path([...p, 'id'])}: id wajib`); else if (unitIds.has(u.id as string)) errors.push(`${path([...p, 'id'])}: ID duplikat`); else unitIds.add(u.id as string);
    const category = oneOf(u.category, CATEGORIES, [...p, 'category'], errors) ? u.category as FroyekDesignV3['units'][number]['category'] : undefined; vec(u.positionMm, ['x', 'y', 'z'], [...p, 'positionMm'], errors); vec(u.dimsMm, ['w', 'h', 'd'], [...p, 'dimsMm'], errors); if (record(u.dimsMm)) for (const k of ['w', 'h', 'd']) dimension(u.dimsMm[k], [...p, 'dimsMm', k], errors);
    dimension(u.boardMm, [...p, 'boardMm'], errors); if (!finite(u.rotationDeg)) errors.push(`${path([...p, 'rotationDeg'])}: harus finite`); const split = oneOf(u.split, ['rows', 'columns'] as const, [...p, 'split'], errors) ? u.split as 'rows' | 'columns' : undefined;
    const noCells = u.noCells === true; if (u.noCells !== undefined && typeof u.noCells !== 'boolean') errors.push(`${path([...p, 'noCells'])}: boolean wajib`);
    const cells: DesignCell[] = []; const cellIds = new Set<string>(); if (!Array.isArray(u.cells)) errors.push(`${path([...p, 'cells'])}: array wajib`); else if (u.cells.length > MAX.cells - state.cells) errors.push(`${path([...p, 'cells'])}: total sel melebihi 400`); else if (!u.cells.length && !noCells) errors.push(`${path([...p, 'cells'])}: minimal satu sel atau noCells=true`); else if (u.cells.length && !noCells) for (let j = 0; j < u.cells.length; j += 1) { const parsed = validateCell(u.cells[j], [...p, 'cells', j], 1, cellIds, state, errors, new WeakSet()); if (parsed) cells.push(parsed); }
    const materials: FroyekDesignV3['units'][number]['materials'] = {}; if (u.materials !== undefined) { if (!record(u.materials)) errors.push(`${path([...p, 'materials'])}: objek wajib`); else { for (const key of Object.keys(u.materials)) if (!['upper_door', 'lower_door', 'carcass', 'countertop', 'backsplash', 'toe_kick'].includes(key)) errors.push(`${path([...p, 'materials', key])}: material tidak dikenal`); for (const key of ['upper_door', 'lower_door', 'carcass', 'countertop', 'backsplash', 'toe_kick']) if (u.materials[key] !== undefined) { if (typeof u.materials[key] !== 'string' || !u.materials[key]) errors.push(`${path([...p, 'materials', key])}: string tidak kosong wajib`); else materials[key as keyof typeof materials] = u.materials[key] as string; } } }
    const pricingTags = tags(u.pricingTags, [...p, 'pricingTags'], errors); let surfacePattern: SurfacePattern | undefined; if (u.surfacePattern !== undefined) { const s = u.surfacePattern; if (!record(s)) errors.push(`${path([...p, 'surfacePattern'])}: objek wajib`); else { const kind = oneOf(s.kind, PATTERNS, [...p, 'surfacePattern', 'kind'], errors); if (s.direction !== undefined) oneOf(s.direction, ['vertical', 'horizontal'] as const, [...p, 'surfacePattern', 'direction'], errors); for (const key of ['pitchMm', 'grooveMm', 'reliefMm']) if (s[key] !== undefined && (!finite(s[key]) || (s[key] as number) <= 0)) errors.push(`${path([...p, 'surfacePattern', key])}: harus finite dan positif`); if (kind) surfacePattern = s as SurfacePattern; } }
    if (validId && category && split && record(u.positionMm) && record(u.dimsMm) && finite(u.boardMm) && finite(u.rotationDeg)) { const unit = { id: u.id as string, label: typeof u.label === 'string' ? u.label : u.id as string, category, positionMm: u.positionMm as FroyekDesignV3['units'][number]['positionMm'], rotationDeg: u.rotationDeg, dimsMm: u.dimsMm as FroyekDesignV3['units'][number]['dimsMm'], boardMm: u.boardMm, split, cells, noCells: noCells || undefined, surfacePattern, materials, pricingTags }; geometryError(unit, p, errors); units.push(unit); }
  }
  const customAssemblies: FroyekDesignV3['customAssemblies'] = []; const assemblyIds = new Set<string>();
  for (let i = 0; i < Math.min(rawAssemblies.length, MAX.assemblies); i += 1) { const a = rawAssemblies[i]; const p = ['customAssemblies', i]; if (!record(a)) { errors.push(`${path(p)}: objek wajib`); continue; } const validId = typeof a.id === 'string' && a.id.length > 0; if (!validId || assemblyIds.has(a.id as string) || unitIds.has(a.id as string)) errors.push(`${path([...p, 'id'])}: ID duplikat/tidak valid`); else assemblyIds.add(a.id as string); vec(a.originMm, ['x', 'y', 'z'], [...p, 'originMm'], errors); const parts = Array.isArray(a.parts) ? a.parts : []; if (!Array.isArray(a.parts)) errors.push(`${path([...p, 'parts'])}: array wajib`); else if (a.parts.length > MAX.parts) errors.push(`${path([...p, 'parts'])}: array maksimal 80`); const parsedParts: FroyekDesignV3['customAssemblies'][number]['parts'] = []; for (let j = 0; j < Math.min(parts.length, MAX.parts); j += 1) { const part = parts[j]; const pp = [...p, 'parts', j]; if (!record(part)) { errors.push(`${path(pp)}: objek wajib`); continue; } const kind = oneOf(part.kind, PARTS, [...pp, 'kind'], errors) ? part.kind as FroyekDesignV3['customAssemblies'][number]['parts'][number]['kind'] : undefined; vec(part.sizeMm, ['w', 'h', 'd'], [...pp, 'sizeMm'], errors); vec(part.offsetMm, ['x', 'y', 'z'], [...pp, 'offsetMm'], errors); if (record(part.sizeMm)) for (const k of ['w', 'h', 'd']) dimension(part.sizeMm[k], [...pp, 'sizeMm', k], errors); if (typeof part.color !== 'string' || !part.color) errors.push(`${path([...pp, 'color'])}: string tidak kosong wajib`); if (kind && record(part.sizeMm) && record(part.offsetMm) && typeof part.color === 'string') parsedParts.push({ kind, sizeMm: part.sizeMm as { w: number; h: number; d: number }, offsetMm: part.offsetMm as { x: number; y: number; z: number }, color: part.color }); } const pricingTags = tags(a.pricingTags, [...p, 'pricingTags'], errors) ?? []; if (validId && record(a.originMm)) customAssemblies.push({ id: a.id as string, label: typeof a.label === 'string' ? a.label : a.id as string, originMm: a.originMm as FroyekDesignV3['customAssemblies'][number]['originMm'], parts: parsedParts, pricingTags }); }
  let settings: FroyekDesignV3['settings'] | undefined; if (raw.settings !== undefined) { if (!record(raw.settings)) errors.push('settings: objek wajib'); else { settings = {}; for (const key of ['backsplashHeightMm', 'countertopThicknessMm']) if (raw.settings[key] !== undefined) { dimension(raw.settings[key], ['settings', key], errors); settings[key as keyof typeof settings] = raw.settings[key] as number; } for (const key of Object.keys(raw.settings)) if (!['backsplashHeightMm', 'countertopThicknessMm'].includes(key)) errors.push(`settings.${key}: pengaturan tidak dikenal`); } }
  if (errors.length) return { success: false, errors }; return { success: true, design: { schemaVersion: 'FroyekDesignV3', projectName: raw.projectName as string, units, customAssemblies, settings } };
}

function notice(userMessage: string, element?: string, requested?: string): FroyekNotice { return { severity: 'limitation', userMessage, element, requested, appliedAlternative: 'ProjectData custom item untuk pratinjau' }; }
function shapesForUnit(unit: FroyekDesignV3['units'][number]): CustomShape[] {
  if (unit.noCells) return [];
  return layoutCells(unit.cells, unit.dimsMm.w, unit.dimsMm.h, unit.boardMm, unit.split, ['units', unit.id]).map(({ cell, w, h, x, y }) => ({ id: `${unit.id}-${cell.id}`, kind: 'box', w, h, d: unit.dimsMm.d, x, y, z: 0, color: unit.materials.carcass ?? '#F2F2F0', metalness: 0, roughness: 0.65, opacity: 1, animation: 'none' }));
}

export function compileFroyekDesignV3(design: FroyekDesignV3): ProjectData { const parsed = parseFroyekDesignV3(design); if (!parsed.success) throw new Error(parsed.errors.join(' · ')); const d = parsed.design; const now = new Date(0).toISOString(); const ct = d.settings?.countertopThicknessMm ?? DEFAULT_SETTINGS.countertop.thickness; const backsplash = d.settings?.backsplashHeightMm ?? DEFAULT_SETTINGS.countertop.backsplashHeight; const items = d.units.map((unit, index) => ({ id: `v3-${unit.id}`, name: unit.label, type: 'custom' as const, wallId: null, orderIndex: index, position: unit.positionMm, rotationY: unit.rotationDeg, dims: unit.dimsMm, materials: { ...DEFAULT_MATERIALS, bodyColor: unit.materials.carcass ?? DEFAULT_MATERIALS.bodyColor, doorColor: unit.materials.lower_door ?? unit.materials.upper_door ?? DEFAULT_MATERIALS.doorColor, toeKickColor: unit.materials.toe_kick }, config: { customName: 'FroyekDesignV3', customShapes: shapesForUnit(unit), boardMm: unit.boardMm, kindLabel: unit.category }, led: { ...DEFAULT_LED }, visible: true, locked: false, colorLabel: unit.materials.carcass ?? null, createdAt: now })); const assemblyShapes = d.customAssemblies.flatMap((assembly) => assembly.parts.map((part, i) => ({ id: `v3-${assembly.id}-${i}`, kind: part.kind, w: part.sizeMm.w, h: part.sizeMm.h, d: part.sizeMm.d, x: assembly.originMm.x + part.offsetMm.x, y: assembly.originMm.y + part.offsetMm.y, z: assembly.originMm.z + part.offsetMm.z, color: part.color, metalness: 0, roughness: 0.65, opacity: 1, animation: 'none' as const }))); const assemblyItem = assemblyShapes.length ? { id: 'v3-assembly', name: 'Custom Assembly', type: 'custom' as const, wallId: null, orderIndex: items.length, position: { x: 0, y: 0, z: 0 }, rotationY: 0, dims: { w: 1, h: 1, d: 1 }, materials: { ...DEFAULT_MATERIALS }, config: { customShapes: assemblyShapes, customName: 'FroyekDesignV3 assembly' }, led: { ...DEFAULT_LED }, visible: true, locked: false, colorLabel: null, createdAt: now } : null; const notices = [notice('Struktur sel bersarang dan custom assembly dipetakan sebagai customShapes; cutting list produksi lengkap belum tersedia.'), notice('FroyekDesignV3 belum memiliki adapter WPC/kernel dalam batas tiket ini; preview ProjectData memakai generator custom box yang didukung.')]; const tags = [...d.units.flatMap((u) => u.pricingTags ?? []), ...d.customAssemblies.flatMap((a) => a.pricingTags)]; if (tags.length) notices.push(notice(`Harga belum dihitung: ${tags.length} pricing tag perlu pricelist organisasi/RAB. Tidak dianggap Rp0.`, 'pricing', 'pricingTags')); return { formatVersion: '1.0', appVersion: '3d-studio-3.3', projectName: d.projectName, createdAt: now, modifiedAt: now, settings: { ...DEFAULT_SETTINGS, wallGap: ct + backsplash, countertop: { ...DEFAULT_SETTINGS.countertop, thickness: ct, backsplashHeight: backsplash, backsplashAuto: false } }, walls: [], cabinets: [...items, ...(assemblyItem ? [assemblyItem] : [])], dimensions: [], customComponents: [], notices }; }
