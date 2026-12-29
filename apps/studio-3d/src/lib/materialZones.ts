import { DEFAULT_MATERIALS } from './constants';
import { scopeOfType, useStore } from '../store';
import type { ItemScope, ItemType, Materials } from '../types';
import { ACP_DOOR_MATERIAL, getAcpColorPreset, type AcpColorId } from './acpCatalogPresets';
import { isProjectDocV1Enabled } from '../projectdoc/flag';
import { flushDocHistory } from '../projectdoc/session';

export type MaterialZone = 'upper_door' | 'lower_door' | 'carcass' | 'countertop' | 'backsplash' | 'toe_kick';
export type MaterialZonePatch = Partial<Record<MaterialZone, string>>;

/** Zona Atas (ACP Doff) — kabinet atas + hood, persis bar bawah poster katalog. */
const ACP_UPPER_TYPES: ItemType[] = ['wall', 'corner_wall', 'hood'];
/** Zona Bawah & Tall (ACP Doff) — kabinet bawah, island/bar, dan tall/fridge/electronic. */
const ACP_LOWER_TYPES: ItemType[] = [
  'base', 'sink_base', 'cooktop_base', 'drawer_base', 'dishwasher', 'corner_base',
  'island', 'bar', 'tall', 'fridge', 'electronic',
];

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
  if (isProjectDocV1Enabled()) flushDocHistory();
}

export interface AcpTwoToneOptions {

  /** Preset warna ACP Doff untuk zona atas (wall/corner_wall/hood). */
  upperColorId?: AcpColorId | string;
  /** Preset warna ACP Doff untuk zona bawah &amp; tall (base, corner_base, island, bar, tall, fridge, electronic). */
  lowerColorId?: AcpColorId | string;
  /** Warna top table (countertop). */
  countertopColor?: string;
  /** Warna backsplash. */
  backsplashColor?: string;
  /** true (default) = kabinet tall/fridge/electronic ikut warna zona Bawah & Tall; false = ikut zona Atas. */
  tallFollows?: 'lower' | 'upper';
}

/**
 * Ganti 2-warna ACP Doff secara live pada kabinet yang sudah ada: Zona Atas
 * (wall, corner_wall, hood) dan Zona Bawah & Tall (base*, corner_base, island,
 * bar, tall, fridge, electronic). Selalu 1 langkah pushHistory() — konsisten
 * dengan applyMaterialZones — agar undo/redo tetap satu entri projectDoc.
 */
export function applyAcpTwoTone(opts: AcpTwoToneOptions): void {
  const { upperColorId, lowerColorId, countertopColor, backsplashColor, tallFollows = 'lower' } = opts;
  if (upperColorId === undefined && lowerColorId === undefined && countertopColor === undefined && backsplashColor === undefined) return;

  const upperPreset = upperColorId !== undefined ? getAcpColorPreset(upperColorId) : undefined;
  const lowerPreset = lowerColorId !== undefined ? getAcpColorPreset(lowerColorId) : undefined;
  const tallTypes: ItemType[] = ['tall', 'fridge', 'electronic'];
  const upperTypes = tallFollows === 'upper' ? [...ACP_UPPER_TYPES, ...tallTypes] : ACP_UPPER_TYPES;
  const lowerTypes = tallFollows === 'upper' ? ACP_LOWER_TYPES.filter((t) => !tallTypes.includes(t)) : ACP_LOWER_TYPES;

  const materialsFor = (preset: ReturnType<typeof getAcpColorPreset>, colorId: AcpColorId | string): Partial<Materials> => preset
    ? {
        doorMaterial: ACP_DOOR_MATERIAL,
        doorColor: preset.hex,
        bodyFollowsDoor: preset.bodyFollowsDoor,
        sidesFollowDoor: preset.sidesFollowDoor,
        toeKickFollowsDoor: preset.toeKickFollowsDoor,
        interiorColor: preset.interiorColor,
        acpColorId: colorId,
        handleColor: preset.recommendedHandleColor,
      }
    : {};


  useStore.getState().pushHistory();
  useStore.setState(({ items, settings }) => {
    const defaults = { ...settings.scopeDefaults };
    const upperMaterials = upperPreset ? materialsFor(upperPreset, upperColorId!) : {};
    const lowerMaterials = lowerPreset ? materialsFor(lowerPreset, lowerColorId!) : {};

    if (Object.keys(upperMaterials).length) {
      defaults.wall = { ...defaults.wall, materials: { ...defaults.wall?.materials, ...upperMaterials } };
    }
    if (Object.keys(lowerMaterials).length) {
      defaults.base = { ...defaults.base, materials: { ...defaults.base?.materials, ...lowerMaterials } };
    }

    return {
      items: items.map((item) => {
        if (Object.keys(upperMaterials).length && upperTypes.includes(item.type)) {
          return { ...item, materials: { ...item.materials, ...upperMaterials } };
        }
        if (Object.keys(lowerMaterials).length && lowerTypes.includes(item.type)) {
          return { ...item, materials: { ...item.materials, ...lowerMaterials } };
        }
        return item;
      }),
      settings: {
        ...settings,
        scopeDefaults: defaults,
        countertop: {
          ...settings.countertop,
          ...(countertopColor === undefined ? {} : { color: countertopColor, matchBacksplashToCountertop: false }),
          ...(backsplashColor === undefined ? {} : { backsplashColor, backsplash: true, matchBacksplashToCountertop: false }),
        },
      },
      dirty: true,
    };
  });
  if (isProjectDocV1Enabled()) flushDocHistory();
}
