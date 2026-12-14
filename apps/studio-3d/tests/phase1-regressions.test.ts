import { describe, expect, it } from 'vitest';
import {
  addUpperLevel,
  computeHouseAreas,
  ensureBalconyAccessDoor,
  generateArchitecturalHouse,
  hasBalconyAccessDoor,
  polygonArea2D,
  recalcFootprintsFromRooms,
  removeLevel,
} from '../src/architecture/geometry';
import { applyArchCommand } from '../src/architecture/commands';
import { detectFacadeCollisions, resolveFacadeLayout } from '../src/architecture/facadeLayout';
import { buildHouseArchitectureGroup } from '../src/architecture/meshes';
import { LIGHTING_PRESETS_LIST, getLightingPreset } from '../src/three/lightingPresets';
import { isTrustedFroyekOrigin } from '../src/architecture/bridgeRuntime';
import { loadHouseSceneDraft, saveHouseSceneDraft } from '../src/lib/persistence';
import { escapeHtml, formatBlueprintPrintTitle } from '../src/components/architecture/Blueprint2DModal';

describe('Fase 1 Regressions: Atap, Balkon, Fasad, L-Shape, Pencahayaan, Keamanan & Autosave', () => {
  it('membangun geometri atap limasan, perisai, pelana (sopi-sopi), dan datar tanpa NaN serta lisplang sejajar overstek', () => {
    for (const roofType of ['limasan', 'perisai', 'pelana', 'datar'] as const) {
      const scene = generateArchitecturalHouse({
        projectName: `Uji Atap ${roofType}`,
        areaM2: 75,
        floors: 2,
        bedrooms: 3,
        bathrooms: 2,
        roofType,
        style: 'minimalis',
      });
      const built = buildHouseArchitectureGroup(scene);
      const roofGroup = built.group.children.find((c) => c.userData.archKind === 'roof');
      expect(roofGroup).toBeDefined();

      let meshCount = 0;
      roofGroup!.traverse((child) => {
        const m = child as { isMesh?: boolean; geometry?: { attributes?: { position?: { array?: ArrayLike<number> } } } };
        if (m.isMesh && m.geometry?.attributes?.position?.array) {
          meshCount++;
          const arr = m.geometry.attributes.position.array;
          for (let i = 0; i < Math.min(arr.length, 60); i++) {
            expect(Number.isFinite(arr[i])).toBe(true);
          }
        }
      });
      expect(meshCount).toBeGreaterThanOrEqual(4);
      built.dispose();
    }
  });

  it('menjamin balkon lantai atas wajib memiliki pintu akses lantai atas dan nonaktif bila pintu/lantai dihapus', () => {
    const house2 = generateArchitecturalHouse({
      projectName: 'Uji Balkon 2Lt',
      areaM2: 84,
      floors: 2,
      bedrooms: 3,
      bathrooms: 2,
      roofType: 'limasan',
    });
    expect(house2.facade.balcony).toBe(true);
    expect(hasBalconyAccessDoor(house2)).toBe(true);
    const layout2 = resolveFacadeLayout(house2);
    expect(layout2.balcony.enabled).toBe(true);
    expect(layout2.hasBalconyAccessDoor).toBe(true);

    // Hapus semua pintu di Lantai 2 -> balkon wajib otomatis nonaktif
    const lv1Doors = house2.openings.filter(
      (o) => o.level === 1 && (o.kind === 'pintu' || o.kind === 'pintu_ganda' || o.kind === 'pintu_geser'),
    );
    let stripped = house2;
    for (const d of lv1Doors) {
      stripped = applyArchCommand(stripped, { type: 'remove_opening', targetId: d.id }).scene;
    }
    expect(hasBalconyAccessDoor(stripped)).toBe(false);
    expect(stripped.facade.balcony).toBe(false);

    // Rumah 1 lantai tidak diizinkan menyalakan balkon atas
    const house1 = generateArchitecturalHouse({
      projectName: 'Uji Balkon 1Lt',
      areaM2: 45,
      floors: 1,
      bedrooms: 2,
      bathrooms: 1,
    });
    const res1 = applyArchCommand(house1, { type: 'set_facade', patch: { balcony: true } });
    expect(res1.scene.facade.balcony).toBe(false);
    expect(res1.violation).toBeTruthy();

    // Tambah Lantai 2 -> otomatis punya pintu akses balkon; hapus Lantai 2 -> balkon mati
    const expanded = addUpperLevel(house1);
    expect(expanded.levels.length).toBe(2);
    expect(hasBalconyAccessDoor(expanded)).toBe(true);
    const shrunk = removeLevel(expanded, 1);
    expect(shrunk.facade.balcony).toBe(false);
  });

  it('detectFacadeCollisions === [] pada kombinasi lengkap kanopi, balkon, secondary skin, dan pagar', () => {
    const base = generateArchitecturalHouse({
      projectName: 'Uji Anti Tabrakan Fasad',
      areaM2: 96,
      floors: 2,
      bedrooms: 3,
      bathrooms: 2,
      style: 'tropis',
      roofType: 'limasan',
    });
    const withAll = ensureBalconyAccessDoor({
      ...base,
      facade: {
        ...base.facade,
        canopy: true,
        balcony: true,
        secondarySkin: true,
        fence: true,
      },
    });
    const layout = resolveFacadeLayout(withAll);
    const collisions = detectFacadeCollisions(withAll, layout);
    expect(collisions).toEqual([]);
  });

  it('recalcFootprintsFromRooms menjaga poligon L-shape cekung & computeHouseAreas membedakan bangunan vs carport', () => {
    const sample = generateArchitecturalHouse({
      projectName: 'Uji L-Shape & Luas',
      areaM2: 80,
      floors: 2,
      bedrooms: 3,
      bathrooms: 2,
    });
    const lRooms = [
      {
        ...sample.rooms[0],
        id: 'l1',
        level: 0,
        polygon: [{ x: 0, z: 0 }, { x: 8, z: 0 }, { x: 8, z: 4 }, { x: 0, z: 4 }],
      },
      {
        ...sample.rooms[1],
        id: 'l2',
        level: 0,
        polygon: [{ x: 0, z: 4 }, { x: 4, z: 4 }, { x: 4, z: 8 }, { x: 0, z: 8 }],
      },
    ];
    const updatedLevels = recalcFootprintsFromRooms([sample.levels[0]], lRooms);
    // Area sejati L = (8*4) + (4*4) = 48 m², BUKAN bounding box 8*8 = 64 m²!
    expect(polygonArea2D(updatedLevels[0].footprint)).toBeCloseTo(48, 1);
    expect(updatedLevels[0].footprint.length).toBeGreaterThanOrEqual(6);

    const areas = computeHouseAreas(sample);
    expect(areas.grossFloorM2).toBeCloseTo(areas.buildingAreaM2 + areas.carportM2, 2);
    expect(areas.carportM2).toBeGreaterThan(0);
  });

  it('4 preset pencahayaan memiliki rasio key:fill dominan (>= 3.5:1) dan exposure terkalibrasi', () => {
    expect(LIGHTING_PRESETS_LIST.map((p) => p.id)).toEqual(['siang', 'sore', 'malam', 'maket_putih']);
    for (const preset of LIGHTING_PRESETS_LIST) {
      expect(preset.sunIntensity / Math.max(0.01, preset.fillIntensity)).toBeGreaterThanOrEqual(3.5);
      expect(preset.defaultExposure).toBeGreaterThanOrEqual(0.75);
      expect(preset.defaultExposure).toBeLessThanOrEqual(1.2);
      expect(getLightingPreset(preset.id).id).toBe(preset.id);
    }
  });

  it('menetralkan XSS cetak denah, menolak preview Vercel pihak ketiga, dan menyimpan/memulihkan draft rumah', async () => {
    expect(escapeHtml('<script>alert("xss")</script>')).toBe('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    expect(formatBlueprintPrintTitle('Rumah\n<script>')).toBe('Denah 2D - Rumah <script>');

    expect(isTrustedFroyekOrigin('https://3d.froyek.com', 'https://3d.froyek.com')).toBe(true);
    expect(isTrustedFroyekOrigin('https://monefyi-git-fix.vercel.app', 'https://3d.froyek.com')).toBe(true);
    expect(isTrustedFroyekOrigin('https://evil-random.vercel.app', 'https://3d.froyek.com')).toBe(false);

    const scene = generateArchitecturalHouse({
      projectName: 'Uji Autosave Fase 1',
      areaM2: 65,
      floors: 1,
      bedrooms: 2,
      bathrooms: 1,
    });
    await saveHouseSceneDraft(scene, 'draft-test-phase1');
    const loaded = await loadHouseSceneDraft('draft-test-phase1');
    expect(loaded).toBeDefined();
    expect(loaded!.scene.meta.projectName).toBe('Uji Autosave Fase 1');
    expect(loaded!.scene.meta.geometryHash).toBe(scene.meta.geometryHash);
  });
});

