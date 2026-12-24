import { beforeEach, describe, expect, it } from 'vitest';
import { executeLocalAiCommand } from '../src/engine/ai-assistant';
import { parseLocalIntents } from '../src/engine/localIntentParser';
import { useStore, wallBottomOf } from '../src/store';

const state = useStore.getState;
const find = (type: 'wall' | 'base' | 'tall') => state().items.find((item) => item.type === type)!;
const sage = '#7A8F7A';
const white = '#F5F2EB';

beforeEach(() => {
  state().newProject();
  state().addItem({ type: 'wall', dims: { w: 600, h: 700, d: 330 }, wallId: null,
    materials: { doorColor: '#112233', bodyFollowsDoor: true } });
  state().addItem({ type: 'base', dims: { w: 600, h: 850, d: 600 }, wallId: null });
  state().addItem({ type: 'tall', dims: { w: 600, h: 2400, d: 600 }, wallId: null });
});

describe('UM-04 local cabinet intents', () => {
  it('enables two tiers and understands an explicit negative', () => {
    expect(parseLocalIntents('kabinet atas 2 susun')).toEqual({ intents: [{ kind: 'doubleStack', enabled: true }], unparsed: [] });
    expect(executeLocalAiCommand('kabinet atas 2 susun').changed).toBe(true);
    expect(find('wall').config.doubleStack).toBe(true);
    expect(find('base').config.doubleStack).toBeFalsy();

    state().patchItem(find('wall').id, { config: { wallTier1HeightMm: 500, wallTier2HeightMm: 350 } });
    expect(parseLocalIntents('jangan 2 susun')).toEqual({ intents: [{ kind: 'doubleStack', enabled: false }], unparsed: [] });
    expect(executeLocalAiCommand('jangan 2 susun').changed).toBe(true);
    expect(find('wall').config.doubleStack).toBe(false);
    expect(find('wall').config.wallTier2HeightMm).toBeUndefined();
  });

  it.each(['80 cm', '800 mm', '0,8 m'])('sets upper height from %s without changing the gap', (length) => {
    const before = state().settings;
    const command = `tinggi kabinet atas ${length}`;
    expect(parseLocalIntents(command)).toEqual({ intents: [{ kind: 'upperHeight', mm: 800 }], unparsed: [] });
    expect(executeLocalAiCommand(command).changed).toBe(true);
    expect(find('wall').dims.h).toBe(800);
    expect(state().settings.wallGap).toBe(before.wallGap);
    expect(state().settings.globalCabinetHeight).toBe(wallBottomOf(before) + 800);
    expect(find('tall').dims.h).toBe(state().settings.globalCabinetHeight);
  });

  it.each(['pintu bawah warna sage, atas putih', 'pintu bawah sage, atas putih'])('inherits the door subject: %s', (command) => {
    expect(parseLocalIntents(command)).toEqual({ intents: [
      { kind: 'materialZone', zone: 'lower_door', color: sage },
      { kind: 'materialZone', zone: 'upper_door', color: white },
    ], unparsed: [] });
    const before = state();
    expect(executeLocalAiCommand(command).changed).toBe(true);
    expect(find('base').materials.doorColor).toBe(sage);
    expect(find('wall').materials).toMatchObject({ doorColor: white, bodyColor: '#112233', bodyFollowsDoor: false });
    expect(state().past).toHaveLength(before.past.length + 1);
    state().undo();
    expect(state().items).toEqual(before.items);
    expect(state().settings).toEqual(before.settings);
  });

  it('applies all six material zones in one undo step', () => {
    const before = state();
    const command = 'pintu bawah sage, atas putih; karkas #123456; countertop #223344; backsplash #334455; toe kick #445566';
    expect(executeLocalAiCommand(command).changed).toBe(true);
    expect(find('wall').materials).toMatchObject({ doorColor: white, bodyColor: '#123456', bodyFollowsDoor: false });
    expect(find('base').materials).toMatchObject({ doorColor: sage, bodyColor: '#123456', toeKickColor: '#445566', toeKickFollowsDoor: false });
    expect(state().settings.countertop).toMatchObject({ type: before.settings.countertop.type, color: '#223344', backsplashColor: '#334455' });
    expect(state().past).toHaveLength(before.past.length + 1);
    state().undo();
    expect(state().items).toEqual(before.items);
    expect(state().settings).toEqual(before.settings);
  });

  it('uses the backsplash height action without treating decimals as separators', () => {
    expect(executeLocalAiCommand('atur tinggi backsplash 0,65 m').changed).toBe(true);
    expect(state().settings.countertop).toMatchObject({ backsplashHeight: 650, backsplashAuto: false });
    expect(state().settings.wallGap).toBe(650 + state().settings.countertop.thickness);
  });

  it.each([
    'Aktifkan cornice / topi pada semua kabinet atas, kulkas, dan hood',
    'Ubah warna kabinet atas jadi putih dan kabinet bawah jadi kayu muda oak',
    'Ganti handle semua kabinet jadi Gola dan nyalakan semua lampu LED',
    'Buat kabinet atas menjadi double stack 2 tingkat',
  ])('keeps the existing editor quick prompt working: %s', (command) => {
    expect(executeLocalAiCommand(command).changed).toBe(true);
  });

  it.each([
    'pintu bawah warna ultraviolet',
    'pintu bawah warna sage mungkin',
    'pintu bawah warna sage, atas ultraviolet',
    'tinggi kabinet atas 80 cm; putar orbit bintang',
    'kabinet atas 2 susun, lampu ajaib',
  ])('does not mutate on a partially or wholly unknown command: %s', (command) => {
    const before = state();
    expect(parseLocalIntents(command).unparsed).not.toHaveLength(0);
    expect(executeLocalAiCommand(command).changed).toBe(false);
    expect(state()).toBe(before);
  });
});
