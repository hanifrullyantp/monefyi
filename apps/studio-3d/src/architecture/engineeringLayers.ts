import * as THREE from 'three';

export interface EngineeringLayers {
  foundation: boolean;
  concrete: boolean;
  rebar: boolean;
  trusses: boolean;
  xray: boolean;
}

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

  group.traverse((object) => {
    const key = object.userData.engineeringLayer;
    if (isLayerKey(key)) object.visible = next[key];

    const material = object.userData.engineeringMaterial as THREE.Material | THREE.Material[] | undefined;
    const xrayMaterial = object.userData.engineeringXrayMaterial as THREE.Material | THREE.Material[] | undefined;
    if (!material || !xrayMaterial || !('material' in object)) return;
    (object as THREE.Mesh).material = next.xray ? xrayMaterial : material;
  });

  group.userData.engineeringLayers = next;
  return next;
}
