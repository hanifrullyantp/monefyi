import { describe, expect, it } from 'vitest';
import { froyekBridgeMessageSchema, houseSceneV1Schema, parseHouseSceneV1, isEngineeringStale } from '../src/architecture/contract';

describe('HouseSceneV1 contract (3d-intero-app)', () => {
  const sampleScene = {
    app: 'froyek-3d' as const,
    kind: 'house_scene' as const,
    version: 1 as const,
    meta: {
      projectId: 'p-1',
      projectName: 'Rumah Tropis 70',
      location: 'Yogyakarta',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      revision: 1,
    },
    site: { landWidthM: 8, landDepthM: 15, roadDirection: 0 as const, setbackFrontM: 3, kdbLimit: 0.6 },
    levels: [
      {
        index: 0,
        name: 'Lantai 1',
        elevationM: 0,
        heightM: 3.2,
        slabThicknessM: 0.14,
        footprint: [{ x: 0, z: 0 }, { x: 7, z: 0 }, { x: 7, z: 10 }, { x: 0, z: 10 }],
      },
    ],
    rooms: [
      {
        id: 'r-1',
        name: 'Ruang Tamu',
        fungsi: 'ruang_tamu' as const,
        level: 0,
        polygon: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }],
        wet: false,
        zone: 'depan' as const,
        floorMaterial: 'granit' as const,
        wallColor: '#F5F2EB',
      },
    ],
    archWalls: [
      {
        id: 'w-1',
        level: 0,
        start: { x: 0, z: 0 },
        end: { x: 7, z: 0 },
        thicknessM: 0.15,
        heightM: 3.2,
        interior: false,
        color: '#F4F1EA',
        material: 'plester_cat' as const,
      },
    ],
    openings: [
      {
        id: 'op-1',
        level: 0,
        wallId: 'w-1',
        kind: 'pintu_ganda' as const,
        t: 0.3,
        widthM: 1.2,
        heightM: 2.15,
        sillM: 0,
        swing: 'left' as const,
        frameColor: '#3A2E26',
      },
    ],
    stairs: [],
    columns: [],
    roof: { type: 'pelana' as const, pitchDeg: 28, overhangM: 0.6, material: 'genteng_beton' as const, color: '#5A463C' },
    facade: {
      style: 'minimalis' as const,
      cantilever: 0,
      splitLevel: false,
      roofType: 'pelana' as const,
      roofPitch: 28,
      overhang: 0.6,
      canopy: true,
      windows: 'standar' as const,
      louvre: false,
      columns: 2,
      secondarySkin: false,
      balcony: false,
      carport: 'terbuka' as const,
      fence: false,
      accentWall: true,
      planter: true,
      frontStairs: true,
      palette: 'putih-kayu',
    },
    furniture: [],
    spec: { finishing: 'menengah' as const, foundation: 'batu_kali' as const, soil: 'sedang' as const },
  };

  it('memvalidasi HouseSceneV1 dan protokol FroyekBridgeMessage', () => {
    expect(houseSceneV1Schema.safeParse(sampleScene).success).toBe(true);
    expect(parseHouseSceneV1(sampleScene)?.meta.projectName).toBe('Rumah Tropis 70');
    const msg = froyekBridgeMessageSchema.safeParse({
      type: 'FROYEK_3D_INIT',
      sessionNonce: 'nonce-123',
      readOnly: false,
      scene: sampleScene,
    });
    expect(msg.success).toBe(true);
  });

  it('menolak dokumen bukan house_scene tanpa crash', () => {
    expect(parseHouseSceneV1({ app: '3d-intero', kind: 'wizard' })).toBeNull();
  });

  it('menjaga wallColor opsional dan tidak mengubah geometryHash lama', () => {
    const withColor = houseSceneV1Schema.parse(sampleScene);
    const legacy = structuredClone(sampleScene);
    delete (legacy.rooms[0] as { wallColor?: string }).wallColor;
    const withoutColor = houseSceneV1Schema.parse(legacy);
    expect(withoutColor.rooms[0].wallColor).toBe('#F5F2EB');
    const changedColor = houseSceneV1Schema.parse({ ...sampleScene, rooms: [{ ...sampleScene.rooms[0], wallColor: '#112233' }] });
    expect(changedColor.meta.geometryHash).toBe(withColor.meta.geometryHash);
  });

  it('menerima inti scene oversized dan menandai engineering graph yang dipangkas', () => {
    const oversized = { ...sampleScene, structural: { items: 'x'.repeat(300_000) } };
    const parsed = parseHouseSceneV1(oversized);
    expect(parsed).not.toBeNull();
    expect(parsed?.rooms).toHaveLength(1);
    expect(parsed?.engineeringOmitted?.structural).toBe(true);
  });

  it('menerima graph engineering bounded dengan field tambahan dan mempertahankan hash lama', () => {
    const scene = {
      ...sampleScene,
      sourceGeometryHash: '1111111111111111',
      structural: {
        version: 'StructuralGraphV1', modelId: 'p-1', disclaimer: 'Pra-rencana', axesX: [], axesZ: [],
        columns: [{ id: 'c1', level: 0, position: { x: 1, z: 2, vendorTag: 'keep' }, width: 0.2, depth: 0.2, height: 3, elevationZ: 0 }],
        foundations: [], beams: [], slabs: [], roofTrusses: [], rebarSchedules: [], reconciliation: {
          columns: {}, kolomPraktis: {}, sloof: {}, stripBatuKali: {}, footplat: {}, foundations: {}, beams: {}, ringBalok: {}, slabs: {}, total: {},
        },
      },
      mep: {
        version: 'MepSystemGraphV1', seed: 1,
        electrical: { lighting: [], switches: [], outlets: [], panels: [], circuits: [], luxSummary: [], totalVa: 0, recommendedVa: 0, cableBranchM: 0, feederM: 0, conduitM: 0, pointCount: 0 },
        plumbing: { fixtures: [], pipes: [] }, hvac: { acUnits: [], exhaustFans: [] }, lighting: [], switches: [], outlets: [], panels: [], circuits: [], takeoff: { lines: [], electricalPointCount: 0, waterPointCount: 0, totalNewItems: 0, variables: {} },
      },
    };
    const parsed = houseSceneV1Schema.safeParse(scene);
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.structural?.columns[0].position.vendorTag).toBe('keep');
    expect(parsed.success && parsed.data.meta.geometryHash).toMatch(/^[0-9a-f]{16}$/);
    expect(isEngineeringStale({ meta: { ...sampleScene.meta, geometryHash: '2222222222222222' }, sourceGeometryHash: '1111111111111111' })).toBe(true);
  });
});
