import type { Item, ProjectSettings } from '../types';

export function wallHeightOf(settings: ProjectSettings): number {
  return Math.max(300, settings.globalCabinetHeight - settings.baseHeight - settings.wallGap);
}

export function wallBottomOf(settings: ProjectSettings): number {
  return settings.baseHeight + settings.wallGap;
}

export function backsplashHeightOf(settings: ProjectSettings): number {
  return settings.countertop.backsplashAuto
    ? Math.max(100, wallBottomOf(settings) - settings.baseHeight - settings.countertop.thickness)
    : settings.countertop.backsplashHeight;
}

/** Resolve the cabinet vertical invariant without normalizing legacy saved projects. */
export function resolveLayoutSettings(prev: ProjectSettings, patch: Partial<ProjectSettings>): ProjectSettings {
  const countertop = { ...prev.countertop, ...(patch.countertop ?? {}) };
  const next: ProjectSettings = { ...prev, ...patch, countertop };

  if (patch.wallGap !== undefined && countertop.backsplashAuto) {
    next.countertop = { ...countertop, backsplashHeight: Math.max(100, next.wallGap - countertop.thickness) };
  } else if (patch.countertop?.backsplashHeight !== undefined) {
    next.wallGap = Math.max(200, countertop.thickness + countertop.backsplashHeight);
    next.countertop = { ...countertop, backsplashAuto: false };
  } else if (patch.countertop?.thickness !== undefined) {
    next.wallGap = Math.max(200, countertop.thickness + backsplashHeightOf(prev));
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
