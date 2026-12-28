import { DEFAULT_MATERIALS } from './constants';
import { scopeOfType, useStore } from '../store';
import type { ItemScope, Materials } from '../types';

export type MaterialZone = 'upper_door' | 'lower_door' | 'carcass' | 'countertop' | 'backsplash' | 'toe_kick';
export type MaterialZonePatch = Partial<Record<MaterialZone, string>>;

export function applyMaterialZones(patch: MaterialZonePatch): void {
  const { upper_door, lower_door, carcass, toe_kick, countertop, backsplash } = patch;
  if ([upper_door, lower_door, carcass, toe_kick, countertop, backsplash].every((color) => color === undefined)) return;

  // applyScope/setCountertop each push their own history. Commit the zone changes together instead.
  useStore.getState().pushHistory();
  useStore.setState(({ items, settings }) => {
    const defaults = { ...settings.scopeDefaults };
    const allMaterials: Partial<Materials> = {
      ...(carcass === undefined ? {} : { bodyColor: carcass, bodyFollowsDoor: false }),
      ...(toe_kick === undefined ? {} : { toeKickColor: toe_kick, toeKickFollowsDoor: false }),
    };
    const forScope = (scope: ItemScope | null): Partial<Materials> => {
      const doorColor = scope === 'wall' ? upper_door : scope === 'base' ? lower_door : undefined;
      return {
        ...allMaterials,
        ...(doorColor === undefined ? {} : { doorColor }),
      };
    };
    for (const scope of ['all', 'wall', 'base'] as const) {
      const materials = forScope(scope);
      if (!Object.keys(materials).length) continue;
      const current = defaults[scope]?.materials;
      const resolved = { ...DEFAULT_MATERIALS, ...defaults.all?.materials, ...current };
      // Preserve the effective carcass color even if it previously followed the door.
      if (materials.doorColor !== undefined && carcass === undefined && resolved.bodyFollowsDoor) {
        materials.bodyColor = resolved.doorColor;
        materials.bodyFollowsDoor = false;
      }
      defaults[scope] = { ...defaults[scope], materials: { ...current, ...materials } };
    }

    return {
      items: items.map((item) => {
        const materials = forScope(scopeOfType(item.type));
        if (!Object.keys(materials).length) return item;
        if (materials.doorColor !== undefined && carcass === undefined && item.materials.bodyFollowsDoor) {
          materials.bodyColor = item.materials.doorColor;
          materials.bodyFollowsDoor = false;
        }
        return { ...item, materials: { ...item.materials, ...materials } };
      }),
      settings: {
        ...settings,
        scopeDefaults: defaults,
        countertop: {
          ...settings.countertop,
          ...(countertop === undefined ? {} : { color: countertop, matchBacksplashToCountertop: false }),
          ...(backsplash !== undefined
            ? {
                backsplashColor: backsplash,
                backsplash: true,
                matchBacksplashToCountertop: false,
              }
            : {}),
        },
      },
      dirty: true,
    };
  });
}
