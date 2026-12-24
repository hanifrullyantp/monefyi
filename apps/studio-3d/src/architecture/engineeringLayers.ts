import * as THREE from 'three';

export interface EngineeringLayers {
  foundation: boolean;
  concrete: boolean;
  rebar: boolean;
  trusses: boolean;
  xray: boolean;
}

export const PRODUCT_ENGINEERING_LAYER_KEYS = ['foundation', 'concrete', 'xray'] as const;

export const DEFAULT_ENGINEERING_LAYERS: EngineeringLayers = {
  foundation: false,
  concrete: false,
  rebar: false,
  trusses: false,
  xray: false,
};

const LAYER_KEYS = ['foundation', 'concrete', 'rebar', 'trusses'] as const;

function isLayerKey(value: unknown): value is (typeof LAYER_KEYS)[number] {
  return typeof value === 'string' && (LAYER_KEYS as readonly string[]).includes(value);
}

/**
 * Changes engineering visibility and xray materials in place.
 * Geometry and object identities are intentionally left untouched.
 */
export function setEngineeringLayers(
  group: THREE.Group,
  layers: Partial<EngineeringLayers> = {},
): EngineeringLayers {
  const current: EngineeringLayers = {
    ...DEFAULT_ENGINEERING_LAYERS,
    ...(group.userData.engineeringLayers as Partial<EngineeringLayers> | undefined),
  };
  const next: EngineeringLayers = { ...current, ...layers };
  const effectiveXray = next.xray || next.rebar;

  const lazy = group.userData.engineeringLazyBuild as {
    rebar?: () => void;
    trusses?: () => void;
  } | undefined;
  if (next.rebar && lazy?.rebar) lazy.rebar();
  if (next.trusses && lazy?.trusses) lazy.trusses();

  group.traverse((object) => {
    const parent = object.parent;
    const key = object.userData.engineeringLayer ?? parent?.userData.engineeringLayer;
    if (key && !object.userData.engineeringLayer) object.userData.engineeringLayer = key;
    if (isLayerKey(key)) object.visible = next[key];

    const material = object.userData.engineeringMaterial as THREE.Material | THREE.Material[] | undefined;
    const xrayMaterial = object.userData.engineeringXrayMaterial as THREE.Material | THREE.Material[] | undefined;
    if (!material || !xrayMaterial || !('material' in object)) return;
    const mesh = object as THREE.Mesh;
    mesh.material = effectiveXray ? xrayMaterial : material;
    mesh.userData.engineeringXrayActive = effectiveXray;
  });

  group.userData.engineeringLayers = next;
  return next;
}
