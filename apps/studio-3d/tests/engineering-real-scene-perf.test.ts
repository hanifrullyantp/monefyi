import { describe, expect, it } from 'vitest';
import { createBuildingModel, DEFAULT_SETTINGS } from '../../../modul-rab-arena/src/data/config';
import { SEED_CATALOG } from '../../../modul-rab-arena/src/data/catalog';
import { defaultFacade, defaultSpec } from '../../../modul-rab-arena/src/data/spec';
import type { Project } from '../../../modul-rab-arena/src/data/types';
import { computeRab } from '../../../modul-rab-arena/src/engine/rab';
import { projectToHouseScene } from '../../../modul-rab-arena/src/integration/houseSceneContract';
import { buildMepGroup } from '../src/architecture/mepMeshes3d';
import { buildStructuralGroup } from '../src/architecture/structuralMeshes3d';

describe('real project engineering performance', () => {
  it('measures projectToHouseScene for a real two-floor project without inventing MEP', () => {
    const model = createBuildingModel({ area: 70, floors: 2, bedrooms: 3, bathrooms: 2, foundation: 'footplat' });
    const facade = defaultFacade('tropis', 2);
    const spec = defaultSpec({ floors: 2, soil: 'sedang' });
    const project = { id: 'real-engineering-perf', name: 'Real Engineering Perf', createdAt: '2026-12-24T00:00:00.000Z', updatedAt: '2026-12-24T00:00:00.000Z', status: 'indikatif', archived: false, location: model.location, model, facade, spec, scope: { carport: true, canopy: true, balcony: false, secondarySkin: false }, ppnEnabled: true, lastSavedAt: '2026-12-24T00:00:00.000Z', stage: 2, answers: [] } as unknown as Project;
    const rab = computeRab({ model, settings: DEFAULT_SETTINGS, catalog: SEED_CATALOG, facade, spec, scope: project.scope });
    const scene = projectToHouseScene(project, rab);
    expect(scene.levels).toHaveLength(2);
    const mepTimes: number[] = [];
    let mep = buildMepGroup(scene);
    for (let run = 0; run < 5; run += 1) { const start = performance.now(); const next = buildMepGroup(scene); mepTimes.push(performance.now() - start); next.dispose(); }
    const mepElapsed = [...mepTimes].sort((a, b) => a - b)[Math.floor(mepTimes.length / 2)];
    const structuralTimes: number[] = [];
    let structural = buildStructuralGroup(scene);
    const rebar = structural.ensureRebar();
    const trusses = structural.ensureTrusses();
    structural.dispose();
    for (let run = 0; run < 5; run += 1) { const start = performance.now(); const next = buildStructuralGroup(scene); next.ensureRebar(); next.ensureTrusses(); structuralTimes.push(performance.now() - start); next.dispose(); }
    const structuralElapsed = [...structuralTimes].sort((a, b) => a - b)[Math.floor(structuralTimes.length / 2)];
    const graph = scene.mep!;
    const graphTable = {
      pipes: graph.plumbing.pipes.length,
      fixtures: graph.plumbing.fixtures.length,
      lighting: graph.electrical.lighting.length,
      switches: graph.electrical.switches.length,
      outlets: graph.electrical.outlets.length,
      panels: graph.electrical.panels.length,
    };
    const drawnTable = { pipes: 0, fixtures: 0, lighting: 0, switches: 0, outlets: 0, panels: 0 };
    const seenIds = new Set<string>();
    mep.group.traverse((object) => {
      const kind = object.userData.archKind as string | undefined;
      if (typeof object.userData.archId !== 'string' || seenIds.has(object.userData.archId)) return;
      seenIds.add(object.userData.archId);
      if (kind === 'pipe') drawnTable.pipes += 1;
      else if (['tank', 'septic', 'soakaway', 'greaseTrap'].includes(kind ?? '')) drawnTable.fixtures += 1;
      else if (kind === 'light') drawnTable.lighting += 1;
      else if (kind === 'switch') drawnTable.switches += 1;
      else if (kind === 'outlet') drawnTable.outlets += 1;
      else if (kind === 'mcb') drawnTable.panels += 1;
    });
    const skippedTable = Object.fromEntries(Object.entries(graphTable).map(([key, count]) => [key, count - (drawnTable as Record<string, number>)[key]]));
    console.log(JSON.stringify({ levels: scene.levels.length, mepStatus: mep.status, graphTable, drawnTable, skippedTable, mepMeshes: mep.meshCount, mepBuildMs: mep.buildMs, mepElapsed, rebarMeshes: rebar?.meshCount ?? 0, rebarInstances: rebar?.instanceCount ?? 0, rebarSkipped: rebar?.skipped.length ?? 0, trussMeshes: trusses?.meshCount ?? 0, structuralElapsed }));
    expect(Object.values(graphTable).every((count, index) => count === Object.values(drawnTable)[index] + Object.values(skippedTable)[index])).toBe(true);
    expect(mepTimes.length).toBe(5);
    expect(structuralTimes.length).toBe(5);
    mep.dispose();
  });
});
