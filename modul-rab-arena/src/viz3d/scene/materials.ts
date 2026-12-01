import * as THREE from "three";
import type { FacadeSpec, RoofType, SpecState } from "../../data/types";
import { paletteFor } from "../../data/spec";

export type SceneQuality = "rendah" | "sedang" | "tinggi";
export type LegacyQuality = "hemat" | "standar" | "tinggi";
export type QualityInput = SceneQuality | LegacyQuality | "auto";

let cachedSoftwareRenderer: boolean | null = null;

/** Deteksi software WebGL (SwiftShader / llvmpipe / softpipe) sekali per sesi agar preset otomatis turun ke rendah. */
export function isSoftwareWebGLRenderer(gl?: WebGLRenderingContext | WebGL2RenderingContext | null): boolean {
  const inspect = (ctx: WebGLRenderingContext | WebGL2RenderingContext | null | undefined): boolean | null => {
    if (!ctx) return null;
    try {
      const dbg = ctx.getExtension("WEBGL_debug_renderer_info");
      const unmasked = dbg ? String(ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? "") : "";
      const rendererName = String(ctx.getParameter(ctx.RENDERER) ?? "");
      const combined = `${unmasked} ${rendererName}`;
      return /swiftshader|llvmpipe|softpipe|software|mesa offscreen|microsoft basic render/i.test(combined);
    } catch {
      return null;
    }
  };

  if (gl) {
    const res = inspect(gl);
    if (res !== null) return res;
  }
  if (cachedSoftwareRenderer !== null) return cachedSoftwareRenderer;
  if (typeof document === "undefined") return false;
  try {
    const probe = document.createElement("canvas");
    const probeGl = probe.getContext("webgl2") || probe.getContext("webgl");
    const res = inspect(probeGl);
    cachedSoftwareRenderer = res ?? false;
    return cachedSoftwareRenderer;
  } catch {
    cachedSoftwareRenderer = false;
    return false;
  }
}

export function normalizeQuality(
  q?: QualityInput,
  caps?: { maxTextureSize?: number },
  gl?: WebGLRenderingContext | WebGL2RenderingContext | null,
): SceneQuality {
  if (q === "rendah" || q === "hemat") return "rendah";
  if (q === "sedang" || q === "standar") return "sedang";
  if (q === "tinggi") return "tinggi";
  // Auto-detect dari kapasitas perangkat & tipe renderer WebGL
  if (typeof navigator === "undefined" || typeof window === "undefined") return "sedang";
  const cores = navigator.hardwareConcurrency ?? 4;
  const mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 4;
  const width = window.innerWidth || 1280;
  const maxTex = caps?.maxTextureSize ?? 4096;
  if (
    cores <= 2 ||
    mem <= 2 ||
    (cores <= 4 && mem <= 4) ||
    maxTex < 2048 ||
    width < 420 ||
    isSoftwareWebGLRenderer(gl)
  ) {
    return "rendah";
  }
  if (cores >= 8 && mem >= 8 && width >= 1024 && maxTex >= 4096) return "tinggi";
  return "sedang";
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function hexToRgb(hex: string): [number, number, number] {
  const c = new THREE.Color(hex);
  return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)];
}

/**
 * Bangkitkan tekstur prosedural kecil (64×64 atau 128×128) secara deterministik.
 * Menggunakan CanvasTexture saat konteks 2D tersedia, dan DataTexture sebagai fallback
 * (misalnya di lingkungan Vitest/jsdom tanpa canvas 2D).
 */
function buildPixelTexture(
  size: number,
  fill: (x: number, y: number, rand: () => number) => [number, number, number, number],
  seed: number,
  repeat: [number, number],
  srgb: boolean,
  anisotropy: number,
): THREE.Texture {
  const rand = mulberry32(seed);
  const pixels = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = fill(x, y, rand);
      const idx = (y * size + x) * 4;
      pixels[idx] = clampByte(r);
      pixels[idx + 1] = clampByte(g);
      pixels[idx + 2] = clampByte(b);
      pixels[idx + 3] = clampByte(a);
    }
  }

  let tex: THREE.Texture | null = null;
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (ctx && typeof ImageData !== "undefined") {
      ctx.putImageData(new ImageData(pixels, size, size), 0, 0);
      tex = new THREE.CanvasTexture(canvas);
    }
  }
  if (!tex) {
    tex = new THREE.DataTexture(new Uint8Array(pixels.buffer), size, size, THREE.RGBAFormat);
  }
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export interface HouseMaterialPalette {
  wall: string;
  accent: string;
  roof: string;
  trim: string;
  floor: string;
  wet: string;
}

export function resolveHousePalette(facade?: FacadeSpec, spec?: SpecState): HouseMaterialPalette {
  const p = paletteFor(facade?.palette ?? "putih-kayu");
  const floorTier = spec?.lantai ?? "standar";
  const floorColor =
    floorTier === "premium"
      ? "#C7B08E"
      : floorTier === "menengah"
        ? "#CFC0A6"
        : floorTier === "ekonomis"
          ? "#E0D6C6"
          : "#D8CBB6";
  return {
    wall: p.wall,
    accent: p.accent,
    roof: p.roof,
    trim: p.trim,
    floor: floorColor,
    wet: "#D1E4EB",
  };
}

export interface HouseMaterials {
  palette: HouseMaterialPalette;
  wall: THREE.MeshStandardMaterial;
  innerWall: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  roof: THREE.MeshStandardMaterial;
  trim: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  frame: THREE.MeshStandardMaterial;
  sill: THREE.MeshStandardMaterial;
  floor: THREE.MeshStandardMaterial;
  wetFloor: THREE.MeshStandardMaterial;
  carport: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  doorLeaf: THREE.MeshStandardMaterial;
  ground: THREE.MeshStandardMaterial;
  grass: THREE.MeshStandardMaterial;
  plinth: THREE.MeshStandardMaterial;
  carBody: THREE.MeshStandardMaterial;
  carTire: THREE.MeshStandardMaterial;
  carTrim: THREE.MeshStandardMaterial;
  treeTrunk: THREE.MeshStandardMaterial;
  treeFoliage: THREE.MeshStandardMaterial[];
  furnitureWood: THREE.MeshStandardMaterial;
  furnitureFabric: THREE.MeshStandardMaterial;
  furnitureCeramic: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  shadowCatcher: THREE.ShadowMaterial;
  contactShadowTex: THREE.Texture;
  textures: THREE.Texture[];
  materials: THREE.Material[];
  dispose: () => void;
}

export function createHouseMaterials(opts: {
  facade?: FacadeSpec;
  spec?: SpecState;
  quality: SceneQuality;
  roofType?: RoofType;
  wireframe?: boolean;
  cutaway?: boolean;
}): HouseMaterials {
  const { facade, spec, quality, wireframe = false, cutaway = false } = opts;
  const palette = resolveHousePalette(facade, spec);
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];

  const texSize = quality === "tinggi" ? 128 : 64;
  const aniso = quality === "tinggi" ? 4 : quality === "sedang" ? 2 : 1;
  const useBump = quality !== "rendah";
  const useSurfaceTex = quality !== "rendah";

  const trackTex = (t: THREE.Texture) => {
    textures.push(t);
    return t;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // 1. Plester dinding halus (halus bertekstur mikro, mempertahankan warna facade.palette)
  const plasterBump = useBump
    ? trackTex(
        buildPixelTexture(
          64,
          (_x, _y, rand) => {
            const v = 124 + Math.round((rand() - 0.5) * 18);
            return [v, v, v, 255];
          },
          101,
          [3, 3],
          false,
          aniso,
        ),
      )
    : undefined;

  const plasterTint = useSurfaceTex
    ? trackTex(
        buildPixelTexture(
          64,
          (_x, _y, rand) => {
            const v = 247 + Math.round((rand() - 0.5) * 12);
            return [v, v, v, 255];
          },
          102,
          [3, 3],
          true,
          aniso,
        ),
      )
    : undefined;

  const catSpec = spec?.cat ?? "standar";
  const wallRoughness = catSpec === "premium" ? 0.8 : catSpec === "ekonomis" ? 0.96 : 0.89;

  const wall = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.wall,
      ...(plasterTint ? { map: plasterTint } : {}),
      ...(plasterBump ? { bumpMap: plasterBump, bumpScale: 0.012 } : {}),
      roughness: wallRoughness,
      metalness: 0.02,
      side: THREE.DoubleSide,
      wireframe,
      envMapIntensity: 0.55,
    }),
  );

  const innerWall = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#F8F5EE",
      ...(plasterTint ? { map: plasterTint } : {}),
      ...(plasterBump ? { bumpMap: plasterBump, bumpScale: 0.008 } : {}),
      roughness: 0.9,
      metalness: 0.01,
      side: THREE.DoubleSide,
      wireframe,
      envMapIntensity: 0.45,
    }),
  );

  const accent = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.accent,
      ...(plasterTint ? { map: plasterTint } : {}),
      ...(plasterBump ? { bumpMap: plasterBump, bumpScale: 0.018 } : {}),
      roughness: 0.78,
      metalness: 0.05,
      wireframe,
      envMapIntensity: 0.65,
    }),
  );

  // 2. Genteng beralur / atap sesuai spec.atap & roofType (tanpa menimpa palette.roof!)
  const roofType = opts.roofType ?? facade?.roofType ?? "pelana";
  const atapSpec = spec?.atap ?? "standar";
  const isFlatRoof = roofType === "datar";
  const isStandingSeam = !isFlatRoof && atapSpec === "ekonomis";

  const roofTex = useSurfaceTex
    ? trackTex(
        buildPixelTexture(
          texSize,
          (x, y, rand) => {
            const noise = (rand() - 0.5) * 10;
            if (isFlatRoof) {
              const v = 236 + noise * 1.4;
              return [v, v, v, 255];
            }
            if (isStandingSeam) {
              // Alur spandek/galvalum vertikal
              const period = Math.max(8, Math.round(texSize / 6));
              const px = x % period;
              const seam = px === 0 ? -42 : px === 1 ? 22 : 0;
              const v = 238 + seam + noise * 0.5;
              return [v, v, v, 255];
            }
            // Genteng beralur (bergelombang + baris horizontal berselang)
            const colW = Math.max(8, Math.round(texSize / 8));
            const rowH = Math.max(10, Math.round(texSize / 6));
            const row = Math.floor(y / rowH);
            const shift = (row % 2) * (colW / 2);
            const u = ((x + shift) % colW) / colW;
            const vRow = (y % rowH) / rowH;
            const wave = Math.sin(u * Math.PI * 2) * 16;
            const lip = vRow < 0.14 ? -32 : vRow < 0.22 ? 12 : 0;
            const shade = 235 + wave + lip + noise * 0.6;
            return [shade, shade, shade, 255];
          },
          201,
          isFlatRoof ? [2, 2] : [4, 4],
          true,
          aniso,
        ),
      )
    : undefined;

  const roofBump = useBump
    ? trackTex(
        buildPixelTexture(
          texSize,
          (x, y, rand) => {
            if (isFlatRoof) {
              const v = 128 + (rand() - 0.5) * 20;
              return [v, v, v, 255];
            }
            const colW = Math.max(8, Math.round(texSize / 8));
            const rowH = Math.max(10, Math.round(texSize / 6));
            const u = (x % colW) / colW;
            const vRow = (y % rowH) / rowH;
            const h = isStandingSeam
              ? x % colW < 2
                ? 210
                : 115
              : 128 + Math.sin(u * Math.PI * 2) * 48 - (vRow < 0.16 ? 45 : 0);
            return [h, h, h, 255];
          },
          202,
          isFlatRoof ? [2, 2] : [4, 4],
          false,
          aniso,
        ),
      )
    : undefined;

  const roof = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.roof,
      ...(roofTex ? { map: roofTex } : {}),
      ...(roofBump ? { bumpMap: roofBump, bumpScale: 0.045 } : {}),
      roughness: atapSpec === "premium" ? 0.45 : isStandingSeam ? 0.55 : 0.78,
      metalness: isStandingSeam ? 0.24 : atapSpec === "premium" ? 0.08 : 0.04,
      side: THREE.DoubleSide,
      wireframe,
      transparent: cutaway,
      opacity: cutaway ? 0.15 : 1,
      depthWrite: !cutaway,
      envMapIntensity: 0.75,
    }),
  );

  // 3. Beton / batu / lisplang
  const concreteTex = useSurfaceTex
    ? trackTex(
        buildPixelTexture(
          64,
          (x, y, rand) => {
            const speck = ((x * 13 + y * 29) % 17 === 0 ? -12 : 0) + (rand() - 0.5) * 18;
            const v = 238 + speck;
            return [v, v, v, 255];
          },
          301,
          [3, 3],
          true,
          aniso,
        ),
      )
    : undefined;

  const concrete = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#CFD4CC",
      ...(concreteTex ? { map: concreteTex } : {}),
      roughness: 0.92,
      metalness: 0.02,
      wireframe,
      envMapIntensity: 0.45,
    }),
  );

  const trim = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.trim,
      roughness: 0.55,
      metalness: 0.12,
      wireframe,
      envMapIntensity: 0.75,
    }),
  );

  const sill = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#D7D2C6",
      ...(concreteTex ? { map: concreteTex } : {}),
      roughness: 0.85,
      metalness: 0.02,
      wireframe,
    }),
  );

  // 4. Kaca reflektif (memantulkan RoomEnvironment)
  const glass = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#98CEE0",
      transparent: true,
      opacity: 0.5,
      roughness: 0.08,
      metalness: 0.18,
      side: THREE.DoubleSide,
      envMapIntensity: 1.65,
      wireframe,
    }),
  );

  // 5. Kusen kayu / aluminium & daun pintu sesuai spec.kusen
  const kusenSpec = spec?.kusen ?? "standar";
  const isAluminium = kusenSpec === "premium";
  const woodGrain = useSurfaceTex
    ? trackTex(
        buildPixelTexture(
          64,
          (x, y, rand) => {
            const ring = Math.sin(x * 0.45 + Math.sin(y * 0.14) * 2.2) * 14;
            const grain = (rand() - 0.5) * 10;
            const v = isAluminium ? 240 + (rand() - 0.5) * 6 : 228 + ring + grain;
            return [v, v * 0.98, v * 0.95, 255];
          },
          401,
          [1, 2],
          true,
          aniso,
        ),
      )
    : undefined;

  const frameColor =
    kusenSpec === "premium"
      ? "#2E3538"
      : kusenSpec === "menengah"
        ? "#6E5239"
        : kusenSpec === "ekonomis"
          ? "#5E6965"
          : "#5B4A3A";

  const frame = trackMat(
    new THREE.MeshStandardMaterial({
      color: frameColor,
      ...(woodGrain ? { map: woodGrain } : {}),
      roughness: isAluminium ? 0.34 : 0.62,
      metalness: isAluminium ? 0.55 : 0.06,
      wireframe,
      envMapIntensity: isAluminium ? 1.1 : 0.6,
    }),
  );

  const doorLeaf = trackMat(
    new THREE.MeshStandardMaterial({
      color: kusenSpec === "premium" ? "#5A3F2B" : "#8D6D4F",
      ...(woodGrain ? { map: woodGrain } : {}),
      roughness: kusenSpec === "premium" ? 0.42 : 0.58,
      metalness: 0.05,
      wireframe,
      envMapIntensity: 0.7,
    }),
  );

  // 6. Lantai ruangan & area basah sesuai spec.lantai
  const lantaiSpec = spec?.lantai ?? "standar";
  const tileTex = useSurfaceTex
    ? trackTex(
        buildPixelTexture(
          64,
          (x, y, rand) => {
            const step = lantaiSpec === "ekonomis" ? 16 : 32;
            const grout = x % step === 0 || y % step === 0;
            const n = (rand() - 0.5) * 8;
            const v = grout ? 196 : 246 + n;
            return [v, v, v, 255];
          },
          501,
          [4, 4],
          true,
          aniso,
        ),
      )
    : undefined;

  const floor = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.floor,
      ...(tileTex ? { map: tileTex } : {}),
      roughness: lantaiSpec === "premium" ? 0.24 : lantaiSpec === "menengah" ? 0.38 : 0.55,
      metalness: lantaiSpec === "premium" ? 0.06 : 0.02,
      wireframe,
      envMapIntensity: lantaiSpec === "premium" ? 0.95 : 0.6,
    }),
  );

  const wetTileTex = useSurfaceTex
    ? trackTex(
        buildPixelTexture(
          64,
          (x, y, rand) => {
            const grout = x % 16 === 0 || y % 16 === 0;
            const v = grout ? 198 : 244 + (rand() - 0.5) * 8;
            return [v, v, v, 255];
          },
          502,
          [4, 4],
          true,
          aniso,
        ),
      )
    : undefined;

  const wetFloor = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.wet,
      ...(wetTileTex ? { map: wetTileTex } : {}),
      roughness: 0.58,
      metalness: 0.04,
      wireframe,
      envMapIntensity: 0.65,
    }),
  );

  // 7. Paving carport
  const pavingTex = useSurfaceTex
    ? trackTex(
        buildPixelTexture(
          64,
          (x, y, rand) => {
            const row = Math.floor(y / 16);
            const shift = (row % 2) * 16;
            const u = (x + shift) % 32;
            const v = y % 16;
            const mortar = u < 2 || v < 2;
            const tone = mortar ? 175 : 226 + ((row + Math.floor((x + shift) / 32)) % 3) * 8 + (rand() - 0.5) * 10;
            return [tone, tone, tone * 0.98, 255];
          },
          601,
          [4, 6],
          true,
          aniso,
        ),
      )
    : undefined;

  const carport = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#C4C6BE",
      ...(pavingTex ? { map: pavingTex } : {}),
      roughness: 0.94,
      metalness: 0.02,
      wireframe,
      envMapIntensity: 0.35,
    }),
  );

  // 8. Rumput & platform dasar studio
  const grassTex = useSurfaceTex
    ? trackTex(
        buildPixelTexture(
          texSize,
          (_x, _y, rand) => {
            const base = hexToRgb("#9BB585");
            const delta = (rand() - 0.5) * 28;
            return [base[0] + delta * 0.7, base[1] + delta, base[2] + delta * 0.5, 255];
          },
          701,
          [5, 5],
          true,
          aniso,
        ),
      )
    : undefined;

  const grass = trackMat(
    new THREE.MeshStandardMaterial({
      color: grassTex ? "#FFFFFF" : "#9BB585",
      ...(grassTex ? { map: grassTex } : {}),
      roughness: 0.98,
      metalness: 0.0,
      wireframe,
      envMapIntensity: 0.3,
    }),
  );

  const ground = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#DCE8DF",
      roughness: 1,
      metalness: 0,
      wireframe,
    }),
  );

  const plinth = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#D5D1C4",
      ...(concreteTex ? { map: concreteTex } : {}),
      roughness: 0.95,
      metalness: 0.02,
      wireframe,
      envMapIntensity: 0.35,
    }),
  );

  const metal = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#7A8782",
      roughness: 0.38,
      metalness: 0.52,
      wireframe,
      envMapIntensity: 1.0,
    }),
  );

  // 9. Mobil low-poly, pohon, & furnitur
  const carBody = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#E2E8F0",
      roughness: 0.25,
      metalness: 0.45,
      wireframe,
      envMapIntensity: 1.25,
    }),
  );
  const carTire = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#22262A",
      roughness: 0.85,
      metalness: 0.05,
      wireframe,
    }),
  );
  const carTrim = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#475569",
      roughness: 0.4,
      metalness: 0.5,
      wireframe,
    }),
  );

  const treeTrunk = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#7D6B54",
      ...(woodGrain ? { map: woodGrain } : {}),
      roughness: 0.92,
      metalness: 0.0,
      wireframe,
    }),
  );
  const treeFoliage = ["#7D926C", "#8EA376", "#9CAE7E", "#6F8560"].map((col) =>
    trackMat(
      new THREE.MeshStandardMaterial({
        color: col,
        roughness: 0.92,
        flatShading: true,
        wireframe,
        envMapIntensity: 0.4,
      }),
    ),
  );

  const furnitureWood = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#A47E58",
      ...(woodGrain ? { map: woodGrain } : {}),
      roughness: 0.65,
      metalness: 0.04,
      wireframe,
    }),
  );
  const furnitureFabric = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#D8D3C8",
      roughness: 0.92,
      metalness: 0.0,
      wireframe,
    }),
  );
  const furnitureCeramic = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#F8FAFC",
      roughness: 0.22,
      metalness: 0.05,
      wireframe,
    }),
  );

  // 10. Soft contact shadow radial texture untuk tanah
  const contactShadowTex = trackTex(
    buildPixelTexture(
      64,
      (x, y) => {
        const dx = (x + 0.5) / 64 - 0.5;
        const dy = (y + 0.5) / 64 - 0.5;
        const r = Math.hypot(dx, dy) * 2;
        const alpha = Math.max(0, 1 - Math.pow(Math.min(1, r), 1.6)) * 68;
        return [28, 42, 34, alpha];
      },
      901,
      [1, 1],
      true,
      1,
    ),
  );
  contactShadowTex.wrapS = THREE.ClampToEdgeWrapping;
  contactShadowTex.wrapT = THREE.ClampToEdgeWrapping;

  const contactShadow = trackMat(
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    }),
  );
  const shadowCatcher = trackMat(new THREE.ShadowMaterial({ opacity: 0.16 }));

  return {
    palette,
    wall,
    innerWall,
    accent,
    roof,
    trim,
    glass,
    frame,
    sill,
    floor,
    wetFloor,
    carport,
    concrete,
    metal,
    doorLeaf,
    ground,
    grass,
    plinth,
    carBody,
    carTire,
    carTrim,
    treeTrunk,
    treeFoliage,
    furnitureWood,
    furnitureFabric,
    furnitureCeramic,
    contactShadow,
    shadowCatcher,
    contactShadowTex,
    textures,
    materials,
    dispose() {
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}

interface SharedMaterialEntry {
  key: string;
  mats: HouseMaterials;
}

const sharedMaterialCache = new WeakMap<THREE.WebGLRenderer, Map<string, SharedMaterialEntry>>();
const MAX_SHARED_VARIANTS = 6;

function materialVariantKey(opts: {
  facade?: FacadeSpec;
  spec?: SpecState;
  quality: SceneQuality;
  roofType?: RoofType;
  wireframe?: boolean;
  cutaway?: boolean;
}) {
  return JSON.stringify([
    opts.facade?.palette ?? "putih-kayu",
    opts.roofType ?? opts.facade?.roofType ?? "pelana",
    opts.spec?.atap ?? "standar",
    opts.spec?.lantai ?? "standar",
    opts.spec?.kusen ?? "standar",
    opts.spec?.cat ?? "standar",
    opts.quality,
    Boolean(opts.wireframe),
    Boolean(opts.cutaway),
  ]);
}

/**
 * Ambil set material PBR ter-cache per WebGLRenderer (LRU kecil max 6 varian)
 * agar tidak terjadi kompilasi ulang GLSL & upload tekstur ulang di setiap frame/thumbnail,
 * sekaligus tetap ter-dispose penuh saat renderer dibersihkan.
 */
export function acquireSharedMaterials(
  renderer: THREE.WebGLRenderer,
  opts: {
    facade?: FacadeSpec;
    spec?: SpecState;
    quality: SceneQuality;
    roofType?: RoofType;
    wireframe?: boolean;
    cutaway?: boolean;
  },
): HouseMaterials {
  let pool = sharedMaterialCache.get(renderer);
  if (!pool) {
    pool = new Map();
    sharedMaterialCache.set(renderer, pool);
  }
  const key = materialVariantKey(opts);
  const hit = pool.get(key);
  if (hit) {
    // Refresh LRU order
    pool.delete(key);
    pool.set(key, hit);
    return hit.mats;
  }

  const created = createHouseMaterials(opts);
  pool.set(key, { key, mats: created });
  while (pool.size > MAX_SHARED_VARIANTS) {
    const oldestKey = pool.keys().next().value;
    if (!oldestKey) break;
    const oldest = pool.get(oldestKey);
    pool.delete(oldestKey);
    oldest?.mats.dispose();
  }
  return created;
}

export function releaseSharedMaterials(renderer: THREE.WebGLRenderer) {
  const pool = sharedMaterialCache.get(renderer);
  if (!pool) return;
  for (const entry of pool.values()) {
    entry.mats.dispose();
  }
  pool.clear();
  sharedMaterialCache.delete(renderer);
}
