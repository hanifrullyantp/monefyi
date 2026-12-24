import { describe, expect, it } from 'vitest';
import { createBuildingModel, DEFAULT_SETTINGS } from '../../../modul-rab-arena/src/data/config';
import { SEED_CATALOG } from '../../../modul-rab-arena/src/data/catalog';
import { defaultFacade, defaultSpec } from '../../../modul-rab-arena/src/data/spec';
import { computeRab } from '../../../modul-rab-arena/src/engine/rab';
import { synthesizeMep } from '../../../modul-rab-arena/src/mep';

describe('same-project septic effluent RAB delta', () => {
  it('measures the effluent segment and the same project with/without that segment', () => {
    const model = createBuildingModel({ area: 70, floors: 2, bedrooms: 3, bathrooms: 2, foundation: 'footplat' });
    const mep = synthesizeMep({ rooms: model.rooms, levels: model.levels, walls: model.walls, openings: model.openings, furniture: model.furniture, footprint: model.levels[0]?.footprint.points, landWidthM: model.levels[0]?.footprint.width, landDepthM: model.levels[0]?.footprint.depth, roofAreaM2: 70, seed: 1 });
    const effluent = mep.plumbing.pipes.find((pipe) => pipe.from === mep.plumbing.fixtures.find((fixture) => fixture.kind === 'bio_septic_tank')?.id && pipe.to === mep.plumbing.fixtures.find((fixture) => fixture.kind === 'soakaway')?.id)!;
    expect(effluent).toBeDefined();
    const facade = defaultFacade('tropis', 2); const spec = defaultSpec({ floors: 2, soil: 'sedang' });
    const base = { model: { ...model, mepTakeoff: mep.takeoff }, settings: DEFAULT_SETTINGS, catalog: SEED_CATALOG, facade, spec, scope: { carport: true, canopy: true, balcony: false, secondarySkin: false }, ppnEnabled: true, iterations: 1 };
    const withEffluent = computeRab(base);
    const withoutEffluent = computeRab({ ...base, model: { ...model, mepTakeoff: { ...mep.takeoff, lines: mep.takeoff.lines.filter((line) => line.code !== 'mep.pipa_air_kotor') } } });
    const directDelta = withEffluent.rap.direct - withoutEffluent.rap.direct;
    console.log(JSON.stringify({ effluentMeters: effluent.lengthM, directDeltaRp: directDelta, with: { total: withEffluent.total, overhead: withEffluent.overhead, ppn: withEffluent.ppn, direct: withEffluent.rap.direct }, without: { total: withoutEffluent.total, overhead: withoutEffluent.overhead, ppn: withoutEffluent.ppn, direct: withoutEffluent.rap.direct } }));
    expect(effluent.lengthM).toBeGreaterThan(0);
    expect(directDelta).toBeGreaterThanOrEqual(0);
  });
});
