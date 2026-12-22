import { boundingBox, meshVolume, type BBox } from "./mesh";
import { compileSceneV2, type CompiledSceneV2, type FroyekSceneV2 } from "./scene";

export type DiagnosticSeverity = "error" | "warning" | "info";

export interface SpatialDiagnostic {
  code: string;
  severity: DiagnosticSeverity;
  message: string;
  ids: string[];
  suggestion?: string;
}

export interface NodeFootprint {
  id: string;
  type: string;
  material: string;
  volumeM3: number;
  bbox: BBox;
}

export interface SceneDiagnosticsReport {
  ok: boolean;
  counts: { error: number; warning: number; info: number };
  diagnostics: SpatialDiagnostic[];
  stats: CompiledSceneV2["stats"];
  nodes: NodeFootprint[];
}

export interface DiagnoseSceneOptions {
  compiled?: CompiledSceneV2;
}

const SEVERITY_ORDER: Record<DiagnosticSeverity, number> = { error: 0, warning: 1, info: 2 };

function fmt(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  return Object.is(rounded, -0) ? "0" : String(rounded);
}

/** Analisis spasial deterministik FroyekSceneV2 untuk AI & editor DSL. */
export function diagnoseSceneV2(scene: FroyekSceneV2, opts: DiagnoseSceneOptions = {}): SceneDiagnosticsReport {
  const diagnostics: SpatialDiagnostic[] = [];
  const add = (code: string, severity: DiagnosticSeverity, message: string, ids: string[] = [], suggestion?: string) => {
    diagnostics.push({ code, severity, message, ids, ...(suggestion ? { suggestion } : {}) });
  };

  const idCounts = new Map<string, number>();
  for (const node of scene.nodes) idCounts.set(node.id, (idCounts.get(node.id) ?? 0) + 1);
  const duplicateIds = [...idCounts.entries()].filter(([, count]) => count > 1).map(([id]) => id);
  if (duplicateIds.length) {
    add("DUPLICATE_NODE_ID", "error", `ID node duplikat: ${duplicateIds.join(", ")}.`, duplicateIds, "Beri id unik untuk setiap node.");
  }

  const hidden = scene.nodes.filter((node) => node.hidden);
  if (hidden.length) {
    add(
      "NODE_HIDDEN",
      "info",
      `${hidden.length} node disembunyikan (hidden) dan tidak dirender: ${hidden.map((n) => n.id).join(", ")}.`,
      hidden.map((n) => n.id),
    );
  }

  const visible = scene.nodes.filter((node) => !node.hidden);
  if (visible.length === 0) {
    add(
      "EMPTY_SCENE",
      "error",
      "Adegan tidak memiliki node terlihat untuk dirender.",
      [],
      "Tambahkan minimal satu node (box, prism, cylinder, sweep, lathe).",
    );
  }
  const visibleIds = new Set(visible.map((node) => node.id));

  for (const bool of scene.booleans) {
    if (bool.target === bool.tool) {
      add(
        "BOOLEAN_SELF_REFERENCE",
        "error",
        `Boolean ${bool.op}: target dan tool sama (${bool.target}).`,
        [bool.target],
        "Gunakan dua node berbeda untuk operasi boolean.",
      );
      continue;
    }
    const missing = [bool.target, bool.tool].filter((id) => !visibleIds.has(id));
    if (missing.length) {
      add(
        "BOOLEAN_UNRESOLVED",
        "error",
        `Boolean ${bool.op} (${bool.target} ${bool.op} ${bool.tool}) merujuk node yang tidak ada atau tersembunyi: ${missing.join(", ")}.`,
        missing,
        "Pastikan target dan tool boolean adalah node terlihat yang valid.",
      );
    }
  }
  for (let i = 0; i < scene.booleans.length; i++) {
    for (let j = i + 1; j < scene.booleans.length; j++) {
      const a = scene.booleans[i];
      const b = scene.booleans[j];
      if (a.target === b.tool && a.tool === b.target) {
        add(
          "BOOLEAN_MUTUAL",
          "warning",
          `Boolean saling silang antara ${a.target} dan ${a.tool}.`,
          [a.target, a.tool],
          "Hindari boolean dua arah pada pasangan node yang sama.",
        );
      }
    }
  }

  const noMaterial = visible.filter((node) => !node.material);
  if (noMaterial.length) {
    add(
      "NODE_DEFAULT_MATERIAL",
      "info",
      `${noMaterial.length} node tanpa material memakai material default: ${noMaterial.map((n) => n.id).join(", ")}.`,
      noMaterial.map((n) => n.id),
      "Tambahkan material=... pada node.",
    );
  }
  for (const node of visible) {
    if (node.material && !scene.materials[node.material]) {
      add(
        "MATERIAL_UNKNOWN",
        "error",
        `Node ${node.id} memakai material yang tidak didefinisikan: "${node.material}".`,
        [node.id],
        `Definisikan material ${node.material} atau ganti material node.`,
      );
    }
  }
  const usedMaterials = new Set(visible.map((node) => node.material).filter((m): m is string => Boolean(m)));
  for (const id of Object.keys(scene.materials)) {
    if (!usedMaterials.has(id)) {
      add("UNUSED_MATERIAL", "info", `Material "${id}" tidak dipakai node manapun.`, [], `Hapus material ${id} atau pakai pada node.`);
    }
  }

  const compiled = opts.compiled ?? compileSceneV2(scene);
  for (const err of compiled.errors) {
    if (/material tidak dikenal/.test(err)) continue;
    if (/^boolean /.test(err)) {
      const pair = /\((\S+) \w+ (\S+)\)/.exec(err);
      if (pair && (!visibleIds.has(pair[1]) || !visibleIds.has(pair[2]))) continue;
      add("BOOLEAN_COMPILE", "error", `Boolean gagal dikompilasi: ${err}`, []);
      continue;
    }
    const match = /^([^:]+): (.*)$/.exec(err);
    const nodeId = match && scene.nodes.some((n) => n.id === match[1]) ? match[1] : null;
    const detail = match ? match[2] : err;
    if (/geometri kosong/.test(detail)) {
      add("NODE_EMPTY_GEOMETRY", "error", `Node ${nodeId ?? "?"}: geometri kosong (periksa skala/dimensi).`, nodeId ? [nodeId] : []);
    } else if (/membutuhkan/.test(detail)) {
      add("NODE_INVALID", "error", `Node ${nodeId ?? "?"}: ${detail}`, nodeId ? [nodeId] : []);
    } else {
      add("COMPILE_ERROR", "error", err, nodeId ? [nodeId] : []);
    }
  }

  const footprints: NodeFootprint[] = [];
  const bboxById = new Map<string, BBox>();
  const volumeById = new Map<string, number>();
  for (const [id, compiledNode] of Object.entries(compiled.nodes)) {
    const bbox = boundingBox(compiledNode.mesh);
    const volume = Math.abs(meshVolume(compiledNode.mesh));
    bboxById.set(id, bbox);
    volumeById.set(id, volume);
    const type = scene.nodes.find((node) => node.id === id)?.type ?? "unknown";
    footprints.push({ id, type, material: compiledNode.material, volumeM3: Math.round(volume * 1000) / 1000, bbox });
    if (bbox.min[1] < -0.02) {
      add(
        "BELOW_GROUND",
        "warning",
        `Node ${id} berada di bawah permukaan tanah (y min ${fmt(bbox.min[1])} m).`,
        [id],
        "Naikkan posisi node (at) atau potong bagian bawah dengan boolean subtract.",
      );
    }
  }

  const compiledIds = Object.keys(compiled.nodes);
  for (let i = 0; i < compiledIds.length; i++) {
    for (let j = i + 1; j < compiledIds.length; j++) {
      const idA = compiledIds[i];
      const idB = compiledIds[j];
      const a = bboxById.get(idA)!;
      const b = bboxById.get(idB)!;
      const ix = Math.min(a.max[0], b.max[0]) - Math.max(a.min[0], b.min[0]);
      const iy = Math.min(a.max[1], b.max[1]) - Math.max(a.min[1], b.min[1]);
      const iz = Math.min(a.max[2], b.max[2]) - Math.max(a.min[2], b.min[2]);
      if (ix <= 0 || iy <= 0 || iz <= 0) continue;
      const intersection = ix * iy * iz;
      const smaller = Math.min(volumeById.get(idA) ?? 0, volumeById.get(idB) ?? 0);
      if (intersection < 0.02) continue;
      if (smaller > 0 && intersection / smaller < 0.15) continue;
      add(
        "NODE_OVERLAP",
        "warning",
        `Node ${idA} dan ${idB} bbox-nya bertabrakan (≈ ${fmt(intersection)} m³).`,
        [idA, idB],
        "Pisahkan posisi, gunakan boolean subtract, atau sembunyikan salah satu node.",
      );
    }
  }

  const hasGeometry = compiled.stats.triangleCount > 0;
  const min = compiled.stats.bbox.min;
  const max = compiled.stats.bbox.max;
  for (const light of scene.lights) {
    if (light.at[1] < -0.02) {
      add("LIGHT_BELOW_GROUND", "warning", `Lampu ${light.id} berada di bawah permukaan tanah (y ${fmt(light.at[1])} m).`, [light.id], "Naikkan posisi lampu (at).");
    }
    if (hasGeometry && light.at.some((value, axis) => value < min[axis] - 1.5 || value > max[axis] + 1.5)) {
      add("LIGHT_OUTSIDE_SCENE", "warning", `Lampu ${light.id} berada di luar batas adegan.`, [light.id], "Pindahkan lampu mendekati geometri agar menerangi adegan.");
    }
    if (light.type === "spot" && light.angle === undefined) {
      add("LIGHT_SPOT_DEFAULT_ANGLE", "info", `Lampu sorot ${light.id} tanpa angle (memakai default 45°).`, [light.id], "Setel angle=25..60 sesuai kebutuhan.");
    }
  }

  if (hasGeometry) {
    for (const section of scene.sections) {
      const axis = section.axis === "x" ? 0 : section.axis === "y" ? 1 : 2;
      if (section.position < min[axis] || section.position > max[axis]) {
        add(
          "SECTION_OUTSIDE_SCENE",
          "info",
          `Section ${section.id} (${section.axis}=${fmt(section.position)} m) berada di luar adegan.`,
          [section.id],
          `Gunakan posisi ${fmt((min[axis] + max[axis]) / 2)} m untuk memotong tengah adegan.`,
        );
      }
    }
  }

  if (scene.camera && scene.camera.at[1] < -0.02) {
    add(
      "CAMERA_BELOW_GROUND",
      "warning",
      `Kamera berada di bawah permukaan tanah (y ${fmt(scene.camera.at[1])} m).`,
      [],
      "Naikkan camera at (mis. at=8,6,10).",
    );
  }

  const ordered = diagnostics
    .map((item, index) => ({ item, index }))
    .sort((a, b) => SEVERITY_ORDER[a.item.severity] - SEVERITY_ORDER[b.item.severity] || a.index - b.index)
    .map((entry) => entry.item);

  const summary = { error: 0, warning: 0, info: 0 };
  for (const item of ordered) summary[item.severity] += 1;

  return {
    ok: summary.error === 0,
    counts: summary,
    diagnostics: ordered,
    stats: compiled.stats,
    nodes: footprints,
  };
}
