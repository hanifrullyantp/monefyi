import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../../modul-rab-arena/src/data/config';
import { SEED_CATALOG } from '../../../modul-rab-arena/src/data/catalog';
import { SEED_PROJECTS } from '../../../modul-rab-arena/src/data/seed';
import { searchArchitecturalLayouts } from '../../../modul-rab-arena/src/architecture/search';
import { computeRab } from '../../../modul-rab-arena/src/engine/rab';
import { synthesizeMep } from '../../../modul-rab-arena/src/mep';
import type { LayoutAlternative, Project, Pt } from '../../../modul-rab-arena/src/data/types';
import { projectToHouseScene } from '../../../modul-rab-arena/src/integration/houseSceneContract';
import { buildMepGroup } from '../src/architecture/mepMeshes3d';
import { houseSceneV1Schema } from '../src/architecture/contract';

function pointInPolygon(point: Pt, polygon: readonly Pt[], tolerance = 0.01): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    const cross = Math.abs((b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x));
    const onSegment = cross <= tolerance && point.x >= Math.min(a.x, b.x) - tolerance && point.x <= Math.max(a.x, b.x) + tolerance && point.y >= Math.min(a.y, b.y) - tolerance && point.y <= Math.max(a.y, b.y) + tolerance;
    if (onSegment) return true;
    const intersects = ((a.y > point.y) !== (b.y > point.y)) && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

function graphCounts(graph: NonNullable<ReturnType<typeof projectToHouseScene>['mep']>) {
  return {
    pipes: graph.plumbing.pipes.length,
    fixtures: graph.plumbing.fixtures.length,
    lighting: graph.electrical.lighting.length,
    switches: graph.electrical.switches.length,
    outlets: graph.electrical.outlets.length,
    panels: graph.electrical.panels.length,
  };
}

function meshCounts(group: ReturnType<typeof buildMepGroup>['group']) {
  const counts = { pipes: 0, fixtures: 0, lighting: 0, switches: 0, outlets: 0, panels: 0 };
  group.traverse((object) => {
    const kind = object.userData.archKind as string | undefined;
    if (kind === 'pipe') counts.pipes += 1;
    else if (['tank', 'septic', 'soakaway', 'greaseTrap'].includes(kind ?? '')) counts.fixtures += 1;
    else if (kind === 'light') counts.lighting += 1;
    else if (kind === 'switch') counts.switches += 1;
    else if (kind === 'outlet') counts.outlets += 1;
    else if (kind === 'mcb') counts.panels += 1;
  });
  return counts;
}

function projectFromCandidate(candidate: LayoutAlternative): Project {
  const seed = SEED_PROJECTS[1];
  return {
    ...seed,
    id: 'candidate-search-2-floor',
    name: 'Kandidat searchArchitecturalLayouts 2 lantai',
    model: {
      ...seed.model,
      id: 'candidate-search-2-floor-model',
      name: 'Kandidat searchArchitecturalLayouts 2 lantai',
      area: candidate.area,
      floors: candidate.levels.length,
      bedrooms: candidate.rooms.filter((room) => room.fungsi === 'kamar_tidur' || room.fungsi === 'kamar_utama').length,
      bathrooms: candidate.rooms.filter((room) => room.fungsi === 'kamar_mandi').length,
      levels: candidate.levels,
      rooms: candidate.rooms,
      walls: candidate.walls,
      openings: candidate.openings,
      furniture: candidate.furniture,
      gardens: candidate.gardens,
    },
  } as Project;
}

describe('real project MEP conversion and drawing', () => {
  it('uses seed projects and a real two-floor search candidate through all three MEP stages', () => {
    const candidate = searchArchitecturalLayouts({ area: 70, floors: 2, bedrooms: 3, bathrooms: 2, roadDirection: 0, seed: 1 }, 1)[0];
    expect(candidate).toBeDefined();
    const projects = [
      SEED_PROJECTS[0],
      SEED_PROJECTS[1],
      projectFromCandidate(candidate!),
      { ...SEED_PROJECTS[1], id: 'legacy-empty-rooms', name: 'Rumah Keluarga Sari legacy rooms kosong', model: { ...SEED_PROJECTS[1].model, rooms: [] } },
    ];
    const rows: unknown[] = [];

    for (const project of projects) {
      const rab = computeRab({ model: project.model, settings: DEFAULT_SETTINGS, catalog: SEED_CATALOG, facade: project.facade, spec: project.spec, scope: project.scope });
      const directRooms = project.model.rooms;
      const direct = synthesizeMep({ rooms: directRooms, levels: project.model.levels, walls: project.model.walls, openings: project.model.openings, furniture: project.model.furniture, gardens: project.model.gardens, footprint: project.model.levels[0]?.footprint.points, seed: 1 });
      const scene = projectToHouseScene(project, rab);
      expect(houseSceneV1Schema.safeParse(scene).success).toBe(true);
      const graph = scene.mep!;
      const mep = buildMepGroup(scene);
      const graphTable = graphCounts(graph);
      const drawn = meshCounts(mep.group);
      const roomTable = { floors: scene.levels.length, rooms: scene.rooms.length, walls: scene.archWalls.length, openings: scene.openings.length };
      console.log(JSON.stringify({ project: project.name, ...roomTable, direct: { lighting: direct.lighting.length, switches: direct.switches.length, outlets: direct.outlets.length, fixtures: direct.plumbing.fixtures.length }, scene: graphTable, mesh: drawn }));

      expect(scene.levels.length).toBe(project.model.floors);
      expect(scene.rooms.length).toBeGreaterThan(0);
      expect(graphTable.lighting).toBeGreaterThan(0);
      expect(graphTable.switches).toBeGreaterThan(0);
      expect(graphTable.outlets).toBeGreaterThan(0);
      expect(drawn).toEqual({
        pipes: graphTable.pipes,
        fixtures: graphTable.fixtures,
        lighting: graphTable.lighting,
        switches: graphTable.switches,
        outlets: graphTable.outlets,
        panels: graphTable.panels,
      });
      expect(mep.skipped).toBe(0);
      expect(Object.values(mep.accounting).every((entry) => entry.skipped === 0)).toBe(true);

      const footprintByLevel = new Map(scene.levels.map((level) => [level.index, level.footprint]));
      const inRoom = (roomId: string | undefined, level: number, x: number, z: number) => {
        const room = scene.rooms.find((item) => item.id === roomId && item.level === level);
        return room ? pointInPolygon({ x, y: z }, room.polygon.map((point) => ({ x: point.x, y: point.z }))) : true;
      };
      for (const point of [...graph.electrical.lighting, ...graph.electrical.switches, ...graph.electrical.outlets]) {
        expect(inRoom((point as { roomId?: string }).roomId, point.level, point.x, point.z)).toBe(true);
        const level = scene.levels.find((item) => item.index === point.level);
        expect(level).toBeDefined();
        if (!level) throw new Error(`Missing scene level ${point.level}`);
        expect(level.elevationM).toBeGreaterThanOrEqual(0);
      }
      const externalKinds = new Set(['bio_septic_tank', 'soakaway', 'water_meter']);
      const external = graph.plumbing.fixtures.filter((fixture) => externalKinds.has(fixture.kind)).map((fixture) => ({
        kind: fixture.kind,
        insideFootprint: pointInPolygon({ x: fixture.x, y: fixture.z }, (footprintByLevel.get(fixture.level) ?? scene.levels[0].footprint).map((point) => ({ x: point.x, y: point.z }))),
      }));
      console.log(JSON.stringify({ project: project.name, externalFixtures: external, septicUnderBuilding: external.some((item) => item.kind === 'bio_septic_tank' && item.insideFootprint) }));
      rows.push({ project: project.name, ...roomTable, direct, scene: graphTable, mesh: drawn, external });
      mep.dispose();
    }
    console.log(JSON.stringify(rows));
  }, 30000);
});
