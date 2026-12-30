import { describe, expect, it } from 'vitest';
import { SEED_PROJECTS } from '@rab-module/data/seed';
import { projectToHouseScene } from '@rab-module/integration/houseSceneContract';
import { exportEstimatorDxf, runEstimatorEngines } from './estimatorEngineAdapter';

function fixture() {
  const baseProject = structuredClone(SEED_PROJECTS[0]);
  const scene = projectToHouseScene(baseProject);
  return { baseProject, scene };
}

describe('services/estimatorEngineAdapter (kontrak rumah -> RAB)', () => {
  it('menghasilkan RAB, struktur, MEP, dan lembar DED dari satu HouseSceneV1', () => {
    const { baseProject, scene } = fixture();
    const out = runEstimatorEngines(baseProject, scene);
    expect(out.rab.total).toBeGreaterThan(0);
    expect(out.snapshot).toBeTruthy();
    expect(out.structural.version).toBe('StructuralGraphV1');
    expect(out.structural.columns.length).toBeGreaterThan(0);
    expect(out.rebarTotalKg).toBeGreaterThanOrEqual(0);
    expect(out.mep.takeoff.lines.length).toBeGreaterThan(0);
    expect(out.dedSheets.length).toBeGreaterThan(0);
  });

  it('deterministik: seed dan scene sama menghasilkan total RAB dan MEP identik', () => {
    const { baseProject, scene } = fixture();
    const a = runEstimatorEngines(baseProject, scene, { seed: 7 });
    const b = runEstimatorEngines(baseProject, scene, { seed: 7 });
    expect(b.rab.total).toBe(a.rab.total);
    expect(b.mep.electrical.pointCount).toBe(a.mep.electrical.pointCount);
    expect(b.structural.columns.length).toBe(a.structural.columns.length);
  });

  it('total RAB sama persis dengan jalur computeProjectAndRabFromScene (tanpa logika ganda)', async () => {
    const { baseProject, scene } = fixture();
    const { computeProjectAndRabFromScene } = await import('./froyek3dBridge');
    const direct = computeProjectAndRabFromScene(baseProject, scene);
    const out = runEstimatorEngines(baseProject, scene);
    expect(out.rab.total).toBe(direct.rab.total);
  });

  it('ekspor DXF valid: satu berkas per lembar dengan header dan EOF', () => {
    const { baseProject, scene } = fixture();
    const out = runEstimatorEngines(baseProject, scene);
    const dxf = exportEstimatorDxf(out);
    const ids = Object.keys(dxf);
    expect(ids.length).toBe(out.dedSheets.length);
    for (const id of ids) {
      expect(dxf[id]).toContain('SECTION');
      expect(dxf[id].trimEnd().endsWith('EOF')).toBe(true);
    }
  });
});
