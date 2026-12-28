import { beforeEach, describe, expect, it } from 'vitest';
import { MCP_EXAMPLE_DESIGNS } from '../src/mcp/designSchema';
import { validateDesignPayload } from '../src/mcp/designValidator';
import { useStore } from '../src/store';

describe('Share view (lihat saja) — buka/tutup semua pintu', () => {
  beforeEach(() => {
    useStore.setState({ openArchIds: [], openCabinetIds: [], houseScene: null, shareMode: null });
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

  it.each([
    ['viewer', 'toggleOpenAll', 'view'],
    ['editor/mobile/O', 'toggleAllDoors', null],
  ] as const)('%s: %s membuka semua dari keadaan kosong dan menutup setelah hanya sebagian ID diterima', (_entryPoint, action, shareMode) => {
    const store = useStore.getState();
    store.newProject('Uji buka semua kabinet');
    const firstId = store.addItem({ type: 'base', dims: { w: 600, h: 850, d: 580 } });
    const secondId = store.addItem({ type: 'base', dims: { w: 600, h: 850, d: 580 } });
    useStore.setState({ shareMode });

    expect(useStore.getState().openIds).toEqual([]);
    store[action]();
    expect(useStore.getState()).toMatchObject({ openIds: [firstId, secondId], openIntent: 'all' });

    // Viewport menyimpan kembali hanya ID yang berhasil dibuka oleh scene.
    store.ui({ openIds: [firstId] });
    store[action]();
    expect(useStore.getState()).toMatchObject({ openIds: [], openIntent: 'all' });
  });

  it('toggleOpenMode menutup kabinet terpilih yang terbuka dan mempertahankan kabinet terbuka di luar pilihan', () => {
    const store = useStore.getState();
    store.newProject('Uji buka kabinet terpilih');
    const openSelectedId = store.addItem({ type: 'base', dims: { w: 600, h: 850, d: 580 } });
    const closedSelectedId = store.addItem({ type: 'base', dims: { w: 600, h: 850, d: 580 } });
    const openUnselectedId = store.addItem({ type: 'base', dims: { w: 600, h: 850, d: 580 } });
    store.setSelection([openSelectedId, closedSelectedId]);
    store.ui({ openIds: [openSelectedId, openUnselectedId] });

    store.toggleOpenMode();
    expect(useStore.getState()).toMatchObject({ openIds: [openUnselectedId], openIntent: 'single' });
  });

  it.each(['pintu', 'kabinet'])('toggleAllDoors arsitektur menutup semua saat hanya satu %s terbuka', (openKind) => {
    const scene = validateDesignPayload(MCP_EXAMPLE_DESIGNS[1].json).compiledScene!;
    const doorIds = scene.openings.filter((opening) => opening.kind.startsWith('pintu')).map((opening) => opening.id);
    expect(doorIds.length).toBeGreaterThan(1);
    const cabinetId = 'kabinet-uji';
    useStore.setState({
      designDomain: 'architecture',
      houseScene: {
        ...scene,
        furniture: [{
          id: cabinetId, kind: 'lemari_pakaian', label: 'Lemari uji', level: 0, roomId: null,
          xM: 0, yM: 0, zM: 0, wM: 1, hM: 2, dM: 0.6, rotationDeg: 0, color: '#C9A97A',
        }],
      },
    });

    useStore.getState().toggleAllDoors();
    expect(useStore.getState()).toMatchObject({ openArchIds: doorIds, openCabinetIds: [cabinetId] });

    useStore.setState({
      openArchIds: openKind === 'pintu' ? [doorIds[0]] : [],
      openCabinetIds: openKind === 'kabinet' ? [cabinetId] : [],
    });
    useStore.getState().toggleAllDoors();
    expect(useStore.getState()).toMatchObject({ openArchIds: [], openCabinetIds: [] });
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

