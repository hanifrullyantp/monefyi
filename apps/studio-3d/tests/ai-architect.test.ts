import { describe, expect, it } from 'vitest';
import { archContextChips, executeLocalArchAiCommand } from '../src/architecture/aiArchitect';
import { applyArchCommands } from '../src/architecture/commands';
import { generateArchitecturalHouse, polygonArea2D } from '../src/architecture/geometry';

describe('AI Architect Co-pilot & ArchCommand', () => {
  const baseScene = generateArchitecturalHouse({
    projectName: 'Uji AI Arsitek',
    areaM2: 60,
    floors: 1,
    bedrooms: 2,
    bathrooms: 1,
  });

  it('chip konteks mengenali ruang, dinding, & furnitur yang dipilih', () => {
    const room = baseScene.rooms[0];
    const wall = baseScene.archWalls[0];
    const furn = baseScene.furniture[0];
    const chips = archContextChips(baseScene, [room.id, wall.id, furn.id]);
    expect(chips).toHaveLength(3);
    expect(chips[0].label).toContain(room.name);
  });

  it('menjalankan perintah arsitek bahasa Indonesia secara deterministik (buat rumah, resize konteks, tambah lantai, atap, fasad, material, furnitur, budget)', () => {
    // 1. Buat rumah baru 2 lantai tropis
    const gen = executeLocalArchAiCommand('Buatkan rumah tropis 2 lantai tipe 90 dengan 3 kt', baseScene);
    expect(gen.changed).toBe(true);
    expect(gen.nextScene.levels).toHaveLength(2);
    expect(gen.nextScene.facade.style).toBe('tropis');

    // 2. Perbesar ruang terpilih lewat konteks "ruang ini"
    const r = gen.nextScene.rooms[0];
    const resized = executeLocalArchAiCommand('Perbesar ruang ini jadi 4.5 x 5 meter', gen.nextScene, [r.id]);
    expect(resized.changed).toBe(true);
    const updatedR = resized.nextScene.rooms.find((x) => x.id === r.id)!;
    expect(polygonArea2D(updatedR.polygon)).toBeCloseTo(22.5, 1);

    // 3. Ubah atap + fasad
    const roofed = executeLocalArchAiCommand('Ganti atap limasan dan aktifkan balkon serta pagar', resized.nextScene);
    expect(roofed.changed).toBe(true);
    expect(roofed.nextScene.roof.type).toBe('limasan');
    expect(roofed.nextScene.facade.balcony).toBe(true);
    expect(roofed.nextScene.facade.fence).toBe(true);

    // 4. Ubah plafon & material
    const ceiled = executeLocalArchAiCommand('Ubah tinggi plafon 3.5 m dan ganti lantai parket kayu', roofed.nextScene, [r.id]);
    expect(ceiled.changed).toBe(true);
    expect(ceiled.nextScene.levels[0].heightM).toBe(3.5);
    expect(ceiled.nextScene.rooms.find((x) => x.id === r.id)?.floorMaterial).toBe('parket_kayu');

    // 5. Pasang pintu geser & tambah ruang kerja
    const added = executeLocalArchAiCommand('Tambah ruang kerja 3 x 3.5 m', ceiled.nextScene);
    expect(added.changed).toBe(true);
    expect(added.nextScene.rooms.some((x) => x.fungsi === 'kerja')).toBe(true);

    const opened = executeLocalArchAiCommand('Pasang pintu geser', added.nextScene, [added.nextScene.archWalls[0].id]);
    expect(opened.changed).toBe(true);
    expect(opened.nextScene.openings.some((o) => o.kind === 'pintu_geser')).toBe(true);

    // 6. Optimasi budget
    const budgeted = executeLocalArchAiCommand('Sesuaikan agar masuk budget 250 juta', {
      ...opened.nextScene,
      rabSnapshot: {
        totalRp: 420_000_000,
        rapRp: 340_000_000,
        directRp: 310_000_000,
        perM2Rp: 4_600_000,
        marginRp: 40_000_000,
        packages: {},
        keyVolumes: { wallM2: 180, floorM2: 90, roofM2: 110, doors: 7, windows: 10 },
        warnings: [],
        computedAt: '2026-12-01T00:00:00.000Z',
      },
    });
    expect(budgeted.changed).toBe(true);
    expect(budgeted.nextScene.meta.budgetTargetRp).toBe(250_000_000);
    expect(budgeted.nextScene.spec.finishing).toBe('standar');
  });

  it('mendukung warna per ruang/atap/furnitur, geser jendela, gabung ruang, dan denah L lokal', () => {
    const room = baseScene.rooms[0];
    const wall = baseScene.archWalls.find((item) => !item.interior)!;
    const windowed = { ...baseScene, openings: [...baseScene.openings, { id: 'win-ai', level: wall.level, wallId: wall.id, kind: 'jendela' as const, t: 0.75, widthM: 1.0, heightM: 1.2, sillM: 0.8, swing: 'fixed' as const, frameColor: '#222222' }] };
    const wallColor = executeLocalArchAiCommand('Cat dinding ruang ini hijau', baseScene, [room.id]);
    expect(wallColor.commands[0]).toMatchObject({ type: 'set_room_material', targetIds: [room.id], wallColor: '#DCE5DA' });
    expect(wallColor.nextScene.meta.geometryHash).toBe(baseScene.meta.geometryHash);
    expect(executeLocalArchAiCommand('Warna atap jadi biru #345678', baseScene).nextScene.roof.color).toBe('#345678');
    const sofa = baseScene.furniture.find((item) => item.kind === 'sofa_3')!;
    expect(executeLocalArchAiCommand('Ubah warna furnitur ini merah #AA3344', baseScene, [sofa.id]).nextScene.furniture.find((item) => item.id === sofa.id)?.color).toBe('#AA3344');
    const movedWindow = executeLocalArchAiCommand('Geser jendela 20 cm ke kiri', windowed, ['win-ai']);
    expect(movedWindow.commands[0]).toMatchObject({ type: 'move_opening', targetId: 'win-ai', deltaM: -0.2 });
    expect(movedWindow.violations.length).toBeLessThanOrEqual(1);
    const twoRooms = { ...baseScene, rooms: [baseScene.rooms[0], { ...baseScene.rooms[1], polygon: baseScene.rooms[1].polygon.map((p) => ({ x: p.x, z: p.z })) }] };
    const merged = applyArchCommands(twoRooms, [{ type: 'merge_rooms', roomAId: twoRooms.rooms[0].id, roomBId: twoRooms.rooms[1].id }]);
    expect(merged.violations).toEqual([]);
    const lPlan = executeLocalArchAiCommand('Buat denah L 8x10m', baseScene);
    expect(lPlan.commands[0]?.type).toBe('set_l_floorplan');
    expect(lPlan.nextScene.levels[0].footprint).toHaveLength(6);
  });

  it('menolak geometri gabung dan geser bukaan yang melanggar batas', () => {
    const room = baseScene.rooms[0];
    const invalidMerge = applyArchCommands(baseScene, [{ type: 'merge_rooms', roomAId: room.id, roomBId: 'missing' }]);
    expect(invalidMerge.violations).toContain('Pilih dua ruang yang berbeda.');
    const opening = baseScene.openings[0];
    const invalidMove = applyArchCommands(baseScene, [{ type: 'move_opening', targetId: opening.id, deltaM: 20 }]);
    expect(invalidMove.violations).toContain('Geseran ditolak karena bukaan akan melewati ujung dinding.');
  });
});
