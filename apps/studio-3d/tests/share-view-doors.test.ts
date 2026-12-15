import { beforeEach, describe, expect, it } from 'vitest';
import { MCP_EXAMPLE_DESIGNS } from '../src/mcp/designSchema';
import { validateDesignPayload } from '../src/mcp/designValidator';
import { useStore } from '../src/store';

describe('Share view (lihat saja) — buka/tutup semua pintu', () => {
  beforeEach(() => {
    useStore.setState({ openArchIds: [], houseScene: null, shareMode: null });
  });

  it('toggleAllArchDoors membuka semua daun pintu, lalu menutupnya lagi, juga saat shareMode = view', () => {
    const scene = validateDesignPayload(MCP_EXAMPLE_DESIGNS[1].json).compiledScene!;
    const doorIds = scene.openings.filter((o) => o.kind.startsWith('pintu')).map((o) => o.id);
    expect(doorIds.length).toBeGreaterThan(0);

    useStore.setState({ houseScene: scene, shareMode: 'view' });
    useStore.getState().toggleAllArchDoors();
    expect([...useStore.getState().openArchIds].sort()).toEqual([...doorIds].sort());
    // jendela tidak ikut dibuka
    const windowIds = scene.openings.filter((o) => !o.kind.startsWith('pintu')).map((o) => o.id);
    expect(windowIds.some((id) => useStore.getState().openArchIds.includes(id))).toBe(false);

    useStore.getState().toggleAllArchDoors();
    expect(useStore.getState().openArchIds).toEqual([]);
  });

  it('jika sebagian pintu sudah terbuka, tombol membuka sisanya dulu; tanpa pintu/scene tidak melakukan apa-apa', () => {
    const scene = validateDesignPayload(MCP_EXAMPLE_DESIGNS[1].json).compiledScene!;
    const doorIds = scene.openings.filter((o) => o.kind.startsWith('pintu')).map((o) => o.id);
    useStore.setState({ houseScene: scene, openArchIds: [doorIds[0]] });
    useStore.getState().toggleAllArchDoors();
    expect(useStore.getState().openArchIds.length).toBe(doorIds.length);

    useStore.setState({ houseScene: null, openArchIds: [] });
    useStore.getState().toggleAllArchDoors();
    expect(useStore.getState().openArchIds).toEqual([]);
  });

  it('Viewer (tautan lihat saja untuk kabinet) memiliki tombol Open yang memakai toggleOpenMode seperti editor', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(path.resolve(__dirname, '../src/components/viewer/Viewer.tsx'), 'utf8');
    expect(src).toContain('data-testid="viewer-open-btn"');
    expect(src).toContain('toggleOpenMode()');
  });
});

