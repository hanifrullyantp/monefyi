import type * as THREE from 'three';

export type LightingPresetId = 'siang' | 'sore' | 'malam' | 'maket_putih';

export interface LightingPresetConfig {
  id: LightingPresetId;
  label: string;
  description: string;
  bgHex: string;
  darkBgHex: string;
  sunColor: string;
  sunIntensity: number;
  sunPos: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  ambientColor: string;
  ambientIntensity: number;
  fillColor: string;
  fillIntensity: number;
  fillPos: [number, number, number];
  defaultExposure: number;
  gridMajorHex: number;
  gridMinorHex: number;
  nightGlow: boolean;
  maketMode: boolean;
  edgeOpacity: number;
}

export const LIGHTING_PRESETS: Record<LightingPresetId, LightingPresetConfig> = {
  siang: {
    id: 'siang',
    label: 'Siang',
    description: 'Cahaya matahari cerah terkalibrasi, bayangan lembut, kontras sudut jelas.',
    bgHex: '#DCE5F0',
    darkBgHex: '#18202C',
    sunColor: '#FFF5E4',
    sunIntensity: 2.65,
    sunPos: [14, 19, -15],
    hemiSky: '#DFEEFF',
    hemiGround: '#7B7468',
    hemiIntensity: 0.42,
    ambientColor: '#F5EFE6',
    ambientIntensity: 0.14,
    fillColor: '#C9DBF2',
    fillIntensity: 0.48,
    fillPos: [-12, 7, 13],
    defaultExposure: 0.92,
    gridMajorHex: 0x8d99a8,
    gridMinorHex: 0xc2cbd6,
    nightGlow: false,
    maketMode: false,
    edgeOpacity: 0.24,
  },
  sore: {
    id: 'sore',
    label: 'Sore',
    description: 'Cahaya keemasan sudut rendah dengan fill dingin untuk dimensi fasad.',
    bgHex: '#E0CFC0',
    darkBgHex: '#1E1A22',
    sunColor: '#FFC07D',
    sunIntensity: 2.5,
    sunPos: [-17, 8.5, -14],
    hemiSky: '#F7CAA4',
    hemiGround: '#5F5146',
    hemiIntensity: 0.36,
    ambientColor: '#F2DEC9',
    ambientIntensity: 0.12,
    fillColor: '#8FB2E6',
    fillIntensity: 0.45,
    fillPos: [13, 6, 12],
    defaultExposure: 0.96,
    gridMajorHex: 0x9b8c80,
    gridMinorHex: 0xcabbb0,
    nightGlow: false,
    maketMode: false,
    edgeOpacity: 0.22,
  },
  malam: {
    id: 'malam',
    label: 'Malam',
    description: 'Bulan biru redup dengan pencahayaan hangat dari jendela & teras.',
    bgHex: '#151E2E',
    darkBgHex: '#0D131F',
    sunColor: '#90B6F5',
    sunIntensity: 0.95,
    sunPos: [12, 16, -13],
    hemiSky: '#314970',
    hemiGround: '#161B24',
    hemiIntensity: 0.28,
    ambientColor: '#1E2D47',
    ambientIntensity: 0.12,
    fillColor: '#415A85',
    fillIntensity: 0.22,
    fillPos: [-10, 6, 12],
    defaultExposure: 1.08,
    gridMajorHex: 0x3a4a63,
    gridMinorHex: 0x253145,
    nightGlow: true,
    maketMode: false,
    edgeOpacity: 0.18,
  },
  maket_putih: {
    id: 'maket_putih',
    label: 'Maket Putih',
    description: 'Studi massa arsitektural putih gading kontras dengan latar abu studio.',
    bgHex: '#C4CDD8',
    darkBgHex: '#202631',
    sunColor: '#FFFDF8',
    sunIntensity: 2.4,
    sunPos: [15, 18, -14],
    hemiSky: '#EDF2F8',
    hemiGround: '#6B7280',
    hemiIntensity: 0.42,
    ambientColor: '#F3F4F6',
    ambientIntensity: 0.14,
    fillColor: '#D6E2F0',
    fillIntensity: 0.48,
    fillPos: [-13, 8, 13],
    defaultExposure: 0.88,
    gridMajorHex: 0x7a8596,
    gridMinorHex: 0xa6b1bf,
    nightGlow: false,
    maketMode: true,
    edgeOpacity: 0.34,
  },
};

export const LIGHTING_PRESETS_LIST: LightingPresetConfig[] = [
  LIGHTING_PRESETS.siang,
  LIGHTING_PRESETS.sore,
  LIGHTING_PRESETS.malam,
  LIGHTING_PRESETS.maket_putih,
];

export function getLightingPreset(id: LightingPresetId | string | undefined): LightingPresetConfig {
  if (id === 'sore' || id === 'malam' || id === 'maket_putih') {
    return LIGHTING_PRESETS[id];
  }
  return LIGHTING_PRESETS.siang;
}

export function applyPresetLights(
  preset: LightingPresetConfig,
  exposureMultiplier: number,
  targets: {
    renderer: THREE.WebGLRenderer;
    ambient: THREE.AmbientLight;
    hemi: THREE.HemisphereLight;
    dirLight: THREE.DirectionalLight;
    fill: THREE.DirectionalLight;
  },
): void {
  const { renderer, ambient, hemi, dirLight, fill } = targets;
  const clampedExp = Math.max(0.5, Math.min(1.6, exposureMultiplier));
  renderer.toneMappingExposure = clampedExp;

  ambient.color.set(preset.ambientColor);
  ambient.intensity = preset.ambientIntensity;

  hemi.color.set(preset.hemiSky);
  hemi.groundColor.set(preset.hemiGround);
  hemi.intensity = preset.hemiIntensity;

  dirLight.color.set(preset.sunColor);
  dirLight.intensity = preset.sunIntensity;
  dirLight.position.set(...preset.sunPos);

  fill.color.set(preset.fillColor);
  fill.intensity = preset.fillIntensity;
  fill.position.set(...preset.fillPos);
}

