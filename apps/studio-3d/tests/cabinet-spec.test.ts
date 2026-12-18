import { beforeEach, describe, expect, it } from 'vitest';
import {
  aiDesignInputSchema,
  compileDesignJsonToHouseScene,
  MCP_EXAMPLE_DESIGNS,
} from '../src/mcp/designSchema';
import { useStore } from '../src/store';

function withCabinet(cabinetSpec: unknown) {
  const base = structuredClone(MCP_EXAMPLE_DESIGNS[0].json) as Record<string, unknown>;
  return {
    ...base,
    furniture: [
      {
        id: 'kb-1',
        level: 0,
        roomId: null,
        kind: 'lemari_pakaian',
        label: 'Kabinet Dapur',
        xM: 2,
        zM: 2,
        wM: 1.6,
        hM: 2.2,
        dM: 0.6,
        rotationDeg: 0,
        color: '#D9D4CA',
        cabinetSpec,
      },
    ],
  };
}

describe('FroyekFurnitureV1 — cabinetSpec (partial override)', () => {
  it('melengkapi field tier/spesifikasi yang tidak dikirim dengan default (sliding handleless, interior putih, sabuk stainless aktif)', () => {
    const parsed = aiDesignInputSchema.parse(
      withCabinet({
        tiers: [{ hM: 0.9 }, { hM: 0.7, shelves: 2, door: 'swing' }],
        accentBand: { color: '#AAB1B8' },
      }),
    );
    const scene = compileDesignJsonToHouseScene(parsed);
    expect(scene.furniture[0].cabinetSpec).toEqual({
      tiers: [
        { hM: 0.9, door: 'sliding', doorCount: 2, shelves: 1 },
        { hM: 0.7, door: 'swing', doorCount: 2, shelves: 2 },
      ],
      interiorColor: '#FFFFFF',
      accentBand: { enabled: true, color: '#AAB1B8' },
    });
  });

  it('menolak tier tidak valid, pintu tak dikenal, dan field liar', () => {
    expect(() => aiDesignInputSchema.parse(withCabinet({ tiers: [{ hM: 0 }] }))).toThrow();
    expect(() => aiDesignInputSchema.parse(withCabinet({ tiers: [{ hM: 0.5, door: 'lipat' }] }))).toThrow();
    expect(() => aiDesignInputSchema.parse(withCabinet({ tiers: [{ hM: 0.5 }], foo: 1 }))).toThrow();
    expect(() => aiDesignInputSchema.parse(withCabinet({ prow: 1 }))).toThrow();
  });

  it('toggleAllCabinetDoors membuka lalu menutup pintu geser semua kabinet', () => {
    const scene = compileDesignJsonToHouseScene(
      aiDesignInputSchema.parse(withCabinet({ tiers: [{ hM: 0.9 }] })),
    );
    useStore.setState({ houseScene: scene, openCabinetIds: [] });
    useStore.getState().toggleAllCabinetDoors();
    expect(useStore.getState().openCabinetIds).toEqual(['kb-1']);
    useStore.getState().toggleAllCabinetDoors();
    expect(useStore.getState().openCabinetIds).toEqual([]);
  });
});
