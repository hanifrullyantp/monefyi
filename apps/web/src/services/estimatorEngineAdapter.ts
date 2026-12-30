/**
 * Adapter Estimator tunggal: HouseSceneV1 -> engine modul-rab-arena.
 * Hanya membungkus fungsi engine yang sudah ada (tanpa logika hitung baru).
 * RAB inti tetap lewat computeProjectAndRabFromScene; struktur, tulangan,
 * MEP, dan DXF dihitung dari model yang sama agar satu sumber kebenaran.
 */
import type { BuildingModel, Project, RabResult } from '@rab-module/data/types';
import { exportAllDxf } from '@rab-module/ded/dxfExporter';
import { buildDedSheets, type DedSheet } from '@rab-module/ded';
import type { HouseSceneV1, RabSnapshot } from '@rab-module/integration/houseSceneContract';
import { synthesizeMep } from '@rab-module/mep';
import type { MepSynthesisResult } from '@rab-module/mep/types';
import { buildStructuralGraph } from '@rab-module/structural';
import type { StructuralGraphV1 } from '@rab-module/structural/types';
import { computeProjectAndRabFromScene } from './froyek3dBridge';

export interface EstimatorEngineOutput {
  project: Project;
  rab: RabResult;
  snapshot: RabSnapshot;
  structural: StructuralGraphV1;
  rebarTotalKg: number;
  mep: MepSynthesisResult;
  dedSheets: DedSheet[];
}

export interface EstimatorEngineOptions {
  baselineTotalRp?: number;
  seed?: number;
}

function mepInputFromModel(model: BuildingModel, seed: number) {
  return {
    rooms: model.rooms,
    levels: model.levels,
    seed,
  };
}

/** Jalankan seluruh engine dari satu HouseSceneV1 secara deterministik. */
export function runEstimatorEngines(
  baseProject: Project,
  scene: HouseSceneV1,
  options: EstimatorEngineOptions = {},
): EstimatorEngineOutput {
  const seed = options.seed ?? 1;
  const { project, rab, snapshot } = computeProjectAndRabFromScene(baseProject, scene, options.baselineTotalRp);
  const structural = buildStructuralGraph(project.model);
  const rebarTotalKg = structural.rebarSchedules.reduce((sum, schedule) => sum + (schedule.totalWeightKg ?? 0), 0);
  const mep = synthesizeMep(mepInputFromModel(project.model, seed));
  const dedSheets = buildDedSheets({ model: project.model, structural, mep }, { seed });
  return { project, rab, snapshot, structural, rebarTotalKg, mep, dedSheets };
}

/** Ekspor DXF per lembar gambar (id lembar -> isi DXF). */
export function exportEstimatorDxf(output: Pick<EstimatorEngineOutput, 'dedSheets'>): Record<string, string> {
  return exportAllDxf(output.dedSheets);
}
