import type { Item, ProjectSettings } from '../types';
import { rowOf } from '../engine/walls';
import { cabinetHeightParts, cabinetUpperHeight } from './settingRegistry';

export const MIN_SHARED_DIVIDER_WIDTH = 250;

/**
 * Mengubah lebar dua kabinet yang berbagi divider.
 * Delta positif mengambil ruang dari kabinet kanan dan memberikannya ke kiri.
 * Jumlah lebar selalu dipertahankan dan kedua kabinet tidak boleh kurang dari 250 mm.
 */
export function resizeSharedDivider(
  items: Item[],
  leftId: string,
  rightId: string,
  delta: number,
  minWidth = MIN_SHARED_DIVIDER_WIDTH,
): { items: Item[]; appliedDelta: number } {
  const left = items.find((item) => item.id === leftId);
  const right = items.find((item) => item.id === rightId);
  if (!left || !right || left === right || left.locked || right.locked || !left.wallId || left.wallId !== right.wallId || rowOf(left) !== rowOf(right) || !Number.isFinite(delta) || !delta) return { items, appliedDelta: 0 };
  const safeMin = Math.max(1, minWidth);
  if (left.dims.w + right.dims.w < safeMin * 2) return { items, appliedDelta: 0 };
  const appliedDelta = Math.max(safeMin - left.dims.w, Math.min(right.dims.w - safeMin, delta));
  if (!appliedDelta) return { items, appliedDelta: 0 };
  return {
    items: items.map((item) => {
      if (item.id === leftId) return { ...item, dims: { ...item.dims, w: item.dims.w + appliedDelta } };
      if (item.id === rightId) return { ...item, dims: { ...item.dims, w: item.dims.w - appliedDelta } };
      return item;
    }),
    appliedDelta,
  };
}

export function wallHeightOf(settings: ProjectSettings): number {
  return cabinetUpperHeight(settings.globalCabinetHeight, settings.baseHeight, settings.wallGap);
}

export function settingsForCabinetTotal(settings: ProjectSettings, total: number): ProjectSettings {
  const parts = cabinetHeightParts(total, settings.baseHeight, settings.wallGap);
  return { ...settings, globalCabinetHeight: parts.total };
}

export function settingsForCabinetParts(settings: ProjectSettings, patch: Partial<Pick<ProjectSettings, 'baseHeight' | 'wallGap'>>): ProjectSettings {
  const next = { ...settings, ...patch };
  const height = Math.max(300, wallHeightOf(settings));
  return { ...next, globalCabinetHeight: next.baseHeight + next.wallGap + height };
}

export function wallBottomOf(settings: ProjectSettings): number {
  return settings.baseHeight + settings.wallGap;
}

export function backsplashHeightOf(settings: ProjectSettings): number {
  return settings.countertop.backsplashAuto
    ? settings.wallGap
    : settings.countertop.backsplashHeight;
}

/** Resolve the cabinet vertical invariant without normalizing legacy saved projects. */
export function resolveLayoutSettings(prev: ProjectSettings, patch: Partial<ProjectSettings>): ProjectSettings {
  const countertop = { ...prev.countertop, ...(patch.countertop ?? {}) };
  const next: ProjectSettings = { ...prev, ...patch, countertop };

  if (patch.wallGap !== undefined && countertop.backsplashAuto) {
    next.countertop = { ...countertop, backsplashHeight: next.wallGap };
  } else if (patch.countertop?.backsplashHeight !== undefined) {
    next.wallGap = Math.max(200, countertop.backsplashHeight);
    next.countertop = { ...countertop, backsplashAuto: false };
  }

  return next;
}

export function relayoutWallItems(items: Item[], settings: ProjectSettings): Item[] {
  const wallBottom = wallBottomOf(settings);
  const wallHeight = wallHeightOf(settings);
  return items.map((item) => {
    if (item.type !== 'wall' && item.type !== 'corner_wall' && item.type !== 'hood') return item;
    return { ...item, dims: { ...item.dims, h: wallHeight }, position: { ...item.position, y: wallBottom } };
  });
}
