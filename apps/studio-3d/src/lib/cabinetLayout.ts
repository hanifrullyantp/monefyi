import type { Item, ProjectSettings } from '../types';
import { cabinetHeightParts, cabinetUpperHeight } from './settingRegistry';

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
