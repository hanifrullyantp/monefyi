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

  it('Viewer, TopToolbar, ShareBanner, dan MobileShell semuanya menyediakan tombol Buka Pintu di mode lihat saja', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const viewerSrc = fs.readFileSync(path.resolve(__dirname, '../src/components/viewer/Viewer.tsx'), 'utf8');
    expect(viewerSrc).toContain('data-testid="viewer-open-btn"');
    expect(viewerSrc).toContain('Buka Pintu');
    expect(viewerSrc).toContain('toggleOpenMode()');

    const topbarSrc = fs.readFileSync(path.resolve(__dirname, '../src/components/editor/TopToolbar.tsx'), 'utf8');
    expect(topbarSrc).toContain('data-testid="topbar-open-doors-btn"');

    const editorSrc = fs.readFileSync(path.resolve(__dirname, '../src/components/editor/Editor.tsx'), 'utf8');
    expect(editorSrc).toContain('data-testid="share-banner-open-doors-btn"');

    const mobileShellSrc = fs.readFileSync(path.resolve(__dirname, '../src/components/mobile/MobileShell.tsx'), 'utf8');
    expect(mobileShellSrc).toContain('data-testid="mv2-open-doors-btn"');
  });

  it('membuka laci interior tanpa mengubah dimensi, posisi, atau riwayat proyek', () => {
    const store = useStore.getState();
    store.newProject('Uji lihat saja');
    const id = store.addItem({ type: 'base', dims: { w: 600, h: 850, d: 580 } });
    useStore.setState({ shareMode: 'view', openIds: [] });
    const { items, past, dirty } = useStore.getState();

    store.toggleItemDoor(id);
    expect(useStore.getState().openIds).toEqual([id]);
    store.patchItem(id, { dims: { w: 1000 } });
    store.liveTransform(id, { x: 500, y: 0, z: 0 }, 0);
    store.commitTransform(id, { x: 500, y: 0, z: 0 }, 0);
    store.removeItems([id]);
    expect(useStore.getState()).toMatchObject({ items, past, dirty });

    store.toggleItemDoor(id);
    expect(useStore.getState().openIds).toEqual([]);
  });
});

