import { describe, expect, it } from "vitest";
import { SEED_CATALOG } from "../data/catalog";
import { DEFAULT_SETTINGS, createBuildingModel } from "../data/config";
import { SEED_PROJECTS } from "../data/seed";
import { defaultFacade, defaultSpec } from "../data/spec";
import type { Project } from "../data/types";
import { computeRab } from "../engine/rab";
import { generateLayouts } from "../geometry/solver";
import { searchArchitecturalLayouts } from "../architecture/search";
import { synthesizeMep } from "../mep";
import { extractWallSegments } from "../architecture/wallsAndOpenings";
import { buildStructuralGraph } from "../structural";
import { footprintFromPoints } from "../data/config";
import type { StructuralGraphV1 } from "../structural/types";
import {
  ARCH_FURNITURE_KINDS,
  applyHouseSceneToProject,
  computeGeometryHash,
  exportHouseScene,
  froyekBridgeMessageSchema,
  houseSceneFilename,
  houseSceneV1Schema,
  isEngineeringStale,
  projectToHouseScene,
  rabResultToSnapshot,
} from "./houseSceneContract";

function makeDemo120Project(): Project {
  const baseModel = createBuildingModel({
    id: "bm-demo-120-2lt",
    name: "Rumah Demo 120",
    area: 120,
    floors: 2,
    bedrooms: 4,
    bathrooms: 3,
    location: "Jakarta",
    finishing: "menengah",
    landArea: 140,
    roof: { type: "perisai", pitch: 30, overhang: 0.6 },
  });
  const alts = generateLayouts(
    {
      area: baseModel.area,
      floors: baseModel.floors,
      bedrooms: baseModel.bedrooms,
      bathrooms: baseModel.bathrooms,
      roadDirection: 0,
      seed: 101,
    },
    1,
    baseModel.levels,
    { includeFurniture: true },
  );
  const alt = alts[0];
  return {
    id: "proj-demo-120-2lt",
    name: "Rumah Demo 120",
    createdAt: "2026-12-01T09:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    status: "detail",
    archived: false,
    location: "Jakarta",
    model: {
      ...baseModel,
      levels: alt?.levels ?? baseModel.levels,
      rooms: alt?.rooms ?? baseModel.rooms,
      openings: alt?.openings ?? [],
      furniture: alt?.furniture ?? [],
    },
    spec: defaultSpec({ floors: 2, soil: baseModel.soil }),
    facade: defaultFacade("minimalis", 2),
    lastSavedAt: "2026-12-01T10:00:00.000Z",
    stage: 2,
    answers: [],
  };
}

function pointInPolygonWithTolerance(x: number, z: number, polygon: { x: number; z: number }[], tolerance = 0.01): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    const dx = b.x - a.x;
    const dy = b.z - a.z;
    const length2 = dx * dx + dy * dy;
    const t = length2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dy) / length2)) : 0;
    if (Math.hypot(x - (a.x + t * dx), z - (a.z + t * dy)) <= tolerance) return true;
    if ((a.z > z) !== (b.z > z) && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

function makeSearchAuditProject(): Project {
  const base = createBuildingModel({
    id: "proj-search-audit-2lt",
    name: "Rumah Kandidat Search 2 Lantai",
    area: 120,
    floors: 2,
    bedrooms: 4,
    bathrooms: 3,
    location: "Yogyakarta",
    landArea: 100,
  });
  const candidate = searchArchitecturalLayouts(
    { area: 120, floors: 2, bedrooms: 4, bathrooms: 3, roadDirection: 0, seed: 45 },
    1,
    undefined,
    { includeFurniture: true },
  )[0]!;
  return {
    id: "proj-search-audit-2lt",
    name: "Rumah Kandidat Search 2 Lantai",
    createdAt: base.created,
    updatedAt: base.updated,
    status: "indikatif",
    archived: false,
    location: "Yogyakarta",
    model: {
      ...base,
      levels: candidate.levels,
      rooms: candidate.rooms,
      walls: [],
      openings: candidate.openings ?? [],
      furniture: candidate.furniture ?? [],
      gardens: candidate.gardens ?? [],
    },
    spec: defaultSpec({ floors: 2, soil: base.soil }),
    facade: defaultFacade("minimalis", 2),
    lastSavedAt: base.updated,
    stage: 2,
    answers: [],
  };
}

describe("houseScene — Ekspor & Kontrak HouseSceneV1", () => {
  it.each([
    ["kotak 1 lantai", 1, [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 8 }, { x: 0, y: 8 }]],
    ["kotak 2 lantai", 2, [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 8 }, { x: 0, y: 8 }]],
    ["L 1 lantai", 1, [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 3 }, { x: 4, y: 3 }, { x: 4, y: 7 }, { x: 0, y: 7 }]],
  ] as const)("mempertahankan semua elemen structural dan pasangan rebar untuk %s", (_name, floors, points) => {
    const base = createBuildingModel({ id: `conversion-${floors}-${points.length}`, area: 48 * floors, floors, bedrooms: 2, bathrooms: 1, foundation: floors > 1 ? "footplat" : "batu_kali" });
    const levels = base.levels.map((level) => ({ ...level, footprint: footprintFromPoints([...points]) }));
    const model = { ...base, levels };
    const graph = buildStructuralGraph(model);
    const project: Project = {
      id: model.id, name: model.name, createdAt: base.created, updatedAt: base.updated, status: "indikatif", archived: false,
      location: model.location, model, spec: defaultSpec({ floors, soil: model.soil }), facade: defaultFacade("minimalis", floors),
      lastSavedAt: base.updated, stage: 2, answers: [],
    };
    const scene = exportHouseScene(project);
    const converted = scene.structural as unknown as StructuralGraphV1;
    const count = (value: StructuralGraphV1) => ({
      K1: value.columns.filter((item) => item.kind === "K1").length,
      KP: value.columns.filter((item) => item.kind === "KP").length,
      footplat: value.foundations.filter((item) => item.kind === "footplat").length,
      S1: value.beams.filter((item) => item.kind === "S1").length,
      B1: value.beams.filter((item) => item.kind === "B1").length,
      B2: value.beams.filter((item) => item.kind === "B2").length,
      RB: value.beams.filter((item) => item.kind === "RB").length,
    });
    expect(count(converted)).toEqual(count(graph));
    expect(converted.columns.map((item) => item.id)).toEqual(graph.columns.map((item) => item.id));
    const elementIds = new Set([
      ...converted.columns.map((item) => item.id),
      ...converted.foundations.map((item) => item.id),
      ...converted.beams.map((item) => item.id),
      ...converted.slabs.map((item) => item.id),
    ]);
    for (const schedule of converted.rebarSchedules) {
      expect(schedule.members.map((member) => member.elementId).sort()).toEqual(schedule.elementIds);
      expect(schedule.members.every((member) => elementIds.has(member.elementId))).toBe(true);
    }
  });

  it("lolos validasi Zod houseSceneV1Schema untuk 3 proyek contoh (SEED[0], SEED[1], dan 120 m² 2 lantai)", () => {
    const projects: Project[] = [SEED_PROJECTS[0], SEED_PROJECTS[1], makeDemo120Project()];

    for (const proj of projects) {
      const scene = exportHouseScene(proj);
      const parsed = houseSceneV1Schema.safeParse(scene);
      expect(parsed.success, `Validasi gagal untuk ${proj.id}`).toBe(true);
      expect(scene.schemaVersion).toBe("HouseSceneV1");
      expect(scene.app).toBe("froyek-3d");
      expect(scene.kind).toBe("house_scene");
      expect(scene.version).toBe(1);
      expect(scene.meta.projectId).toBe(proj.id);
      expect(scene.meta.modelVersion).toBe(1);
      expect(scene.meta.geometryHash).toMatch(/^[0-9a-f]{16}$/);
      expect(scene.levels.length).toBe(proj.model.levels.length);
      expect(scene.rooms.length).toBeGreaterThan(0);
      expect(scene.archWalls.length).toBeGreaterThan(0);
      expect(scene.openings.length).toBeGreaterThan(0);
    }

    const scene120 = exportHouseScene(projects[2]);
    expect(scene120.levels).toHaveLength(2);
    expect(scene120.levels[1].elevationM).toBeGreaterThan(0);
    expect(scene120.stairs.length).toBeGreaterThan(0);
    expect(houseSceneFilename(projects[2])).toBe("rumah-demo-120.froyek3d.json");
  });

  it("geometryHash deterministik, berubah saat geometri berubah, dan stabil saat hanya furnitur/cat berubah", () => {
    const base = makeDemo120Project();
    const s1 = exportHouseScene(base);
    const s2 = exportHouseScene(base);
    expect(s1.meta.geometryHash).toBe(s2.meta.geometryHash);

    // Ubah furnitur + palet warna cat saja -> geometryHash HARUS tetap sama
    const decorOnly: Project = {
      ...base,
      facade: { ...(base.facade ?? defaultFacade("minimalis", 2)), palette: "gelap-modern" },
      model: {
        ...base.model,
        furniture: [
          ...(base.model.furniture ?? []),
          {
            id: "furn-extra-sofa",
            roomId: base.model.rooms[0].id,
            kind: "sofa",
            x: 1.0,
            y: 1.0,
            w: 1.8,
            d: 0.85,
            rotation: 90,
            level: 0,
          },
        ],
      },
    };
    const sDecor = exportHouseScene(decorOnly);
    expect(sDecor.meta.geometryHash).toBe(s1.meta.geometryHash);

    // Ubah dimensi level / poligon ruang / bukaan -> geometryHash HARUS berubah
    const resizedLevel: Project = {
      ...base,
      model: {
        ...base.model,
        levels: base.model.levels.map((l, idx) => (idx === 0 ? { ...l, height: l.height + 0.3 } : l)),
      },
    };
    expect(exportHouseScene(resizedLevel).meta.geometryHash).not.toBe(s1.meta.geometryHash);

    const movedRoom: Project = {
      ...base,
      model: {
        ...base.model,
        rooms: base.model.rooms.map((r, idx) =>
          idx === 0
            ? { ...r, polygon: r.polygon.map((p, pi) => (pi === 1 ? { x: p.x + 0.5, y: p.y } : p)) }
            : r,
        ),
      },
    };
    expect(exportHouseScene(movedRoom).meta.geometryHash).not.toBe(s1.meta.geometryHash);

    if ((base.model.openings?.length ?? 0) > 0) {
      const resizedOpening: Project = {
        ...base,
        model: {
          ...base.model,
          openings: base.model.openings!.map((o, idx) => (idx === 0 ? { ...o, width: o.width + 0.25 } : o)),
        },
      };
      expect(exportHouseScene(resizedOpening).meta.geometryHash).not.toBe(s1.meta.geometryHash);
    }
  });

  it("menyertakan graph engineering kanonik, menjaga hash, dan menandai graph stale setelah geometri berubah", () => {
    const scene = exportHouseScene(makeDemo120Project());
    expect(scene.structural?.version).toBe("StructuralGraphV1");
    expect(scene.mep?.version).toBe("MepSystemGraphV1");
    expect(scene.sourceGeometryHash).toBe(scene.meta.geometryHash);
    expect(scene.structural?.columns.every((c) => Number.isFinite(c.position.x) && Number.isFinite(c.position.z))).toBe(true);

    const parsed = houseSceneV1Schema.parse(JSON.parse(JSON.stringify(scene)));
    expect(parsed.structural?.version).toBe("StructuralGraphV1");
    expect(parsed.mep?.version).toBe("MepSystemGraphV1");
    expect(parsed.meta.geometryHash).toBe(scene.meta.geometryHash);

    const edited = { ...scene, meta: { ...scene.meta, geometryHash: "0000000000000000" } };
    expect(isEngineeringStale(edited)).toBe(true);
  });

  it("menempatkan kolom L-shape di dalam footprint kanonik", () => {
    const project = makeDemo120Project();
    project.model.levels[0].footprint.points = [
      { x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 3 }, { x: 3, y: 3 }, { x: 3, y: 8 }, { x: 0, y: 8 },
    ];
    const scene = exportHouseScene(project);
    const footprint = scene.levels[0].footprint;
    const pointOnSegment = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => {
      const cross = (x - ax) * (bz - az) - (z - az) * (bx - ax);
      const dot = (x - ax) * (x - bx) + (z - az) * (z - bz);
      return Math.abs(cross) <= 0.01 && dot <= 0.01;
    };
    const pointInPolygon = (x: number, z: number) => {
      let inside = false;
      for (let i = 0, j = footprint.length - 1; i < footprint.length; j = i++) {
        const a = footprint[i];
        const b = footprint[j];
        if (pointOnSegment(x, z, a.x, a.z, b.x, b.z)) return true;
        if ((a.z > z) !== (b.z > z) && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
      }
      return inside;
    };
    expect(scene.structural?.columns.filter((c) => c.level === 0).every((c) => pointInPolygon(c.position.x, c.position.z))).toBe(true);
  });

  it("mempertahankan konversi untuk lahan sempit 5 x 20 m tanpa menghilangkan graph teknis", () => {
    const base = createBuildingModel({ id: "narrow-lot", name: "Rumah Lahan Sempit", area: 60, floors: 1, bedrooms: 2, bathrooms: 1, landArea: 100 });
    const model = {
      ...base,
      levels: base.levels.map((level) => ({
        ...level,
        footprint: footprintFromPoints([{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 20 }, { x: 0, y: 20 }]),
      })),
    };
    const project: Project = {
      id: model.id, name: model.name, createdAt: base.created, updatedAt: base.updated, status: "indikatif", archived: false,
      location: model.location, model, spec: defaultSpec({ floors: 1, soil: model.soil }), facade: defaultFacade("minimalis", 1),
      lastSavedAt: base.updated, stage: 2, answers: [],
    };
    const scene = projectToHouseScene(project);
    expect(scene.levels[0].footprint).toHaveLength(4);
    expect(scene.levels[0].footprint[2]).toEqual({ x: 5, z: 20 });
    expect(scene.structural?.columns.length).toBeGreaterThan(0);
    expect(scene.mep?.electrical.lighting.length).toBeGreaterThan(0);
  });

  it("menyamakan hitungan MEP direct dan scene untuk seed asli serta kandidat search 2 lantai", () => {
    const projects = [SEED_PROJECTS[0], SEED_PROJECTS[1], makeSearchAuditProject()];
    const rows: Array<Record<string, string | number>> = [];

    for (const project of projects) {
      const rooms = project.model.rooms.length ? project.model.rooms : generateLayouts({
        area: project.model.area,
        floors: project.model.floors,
        bedrooms: project.model.bedrooms,
        bathrooms: project.model.bathrooms,
        roadDirection: project.model.roadDirection ?? 0,
        seed: project.model.layoutSeed ?? 45,
      }, 1, project.model.levels, { includeFurniture: true })[0]?.rooms ?? [];
      const walls = project.model.walls?.length ? project.model.walls : extractWallSegments(rooms, project.model.levels);
      const input = {
        rooms,
        levels: project.model.levels,
        walls,
        openings: project.model.openings ?? [],
        furniture: project.model.furniture ?? [],
        gardens: project.model.gardens ?? [],
        landWidthM: project.model.levels[0]?.footprint.width,
        landDepthM: project.model.levels[0]?.footprint.depth,
        footprint: project.model.levels[0]?.footprint.points,
        seed: 1,
      };
      const direct = synthesizeMep(input);
      const scene = projectToHouseScene(project);
      const sceneMep = scene.mep!;
      const counts = {
        floors: project.model.levels.length,
        rooms: rooms.length,
        walls: walls.length,
        openings: input.openings.length,
        pipes: direct.plumbing.pipes.length,
        fixtures: direct.plumbing.fixtures.length,
        lighting: direct.lighting.length,
        switches: direct.switches.length,
        outlets: direct.outlets.length,
        panels: direct.panels.length,
      };
      rows.push({ project: project.name, ...counts });
      expect(sceneMep.plumbing.pipes).toHaveLength(counts.pipes);
      expect(sceneMep.plumbing.fixtures).toHaveLength(counts.fixtures);
      expect(sceneMep.lighting).toHaveLength(counts.lighting);
      expect(sceneMep.switches).toHaveLength(counts.switches);
      expect(sceneMep.outlets).toHaveLength(counts.outlets);
      expect(sceneMep.panels).toHaveLength(counts.panels);
      if (rooms.length > 0) {
        expect(direct.lighting.length).toBeGreaterThan(0);
        expect(direct.switches.length).toBeGreaterThan(0);
        expect(direct.outlets.length).toBeGreaterThan(0);
      }
    }

    console.table(rows);
  });

  it("memastikan titik listrik di footprint, dan melaporkan lokasi meter, resapan, serta septic", () => {
    const projects = [SEED_PROJECTS[0], SEED_PROJECTS[1], makeSearchAuditProject()];
    for (const project of projects) {
      const scene = projectToHouseScene(project);
      const footprintByLevel = new Map(scene.levels.map((level) => [level.index, level.footprint]));
      const mep = scene.mep!;
      const electricalPoints = [...mep.lighting, ...mep.switches, ...mep.outlets, ...mep.panels] as unknown as Array<{
        level: number;
        x: number;
        z: number;
      }>;
      for (const point of electricalPoints) {
        const footprint = (footprintByLevel.get(point.level) ?? scene.levels[0].footprint) as { x: number; z: number }[];
        expect(pointInPolygonWithTolerance(Number(point.x), Number(point.z), footprint)).toBe(true);
      }

      const groundFootprint = scene.levels[0].footprint;
      const siteFixtures = mep.plumbing.fixtures.filter((fixture) =>
        fixture.kind === "water_meter" || fixture.kind === "soakaway" || fixture.kind === "bio_septic_tank",
      );
      const locations = siteFixtures.map((fixture) => ({
        project: project.name,
        kind: fixture.kind,
        location: pointInPolygonWithTolerance(fixture.x, fixture.z, groundFootprint) ? "dalam footprint" : "di luar footprint",
      }));
      console.table(locations);
      expect(siteFixtures.some((fixture) => fixture.kind === "water_meter")).toBe(true);
      expect(siteFixtures.some((fixture) => fixture.kind === "soakaway")).toBe(true);
      expect(siteFixtures.some((fixture) => fixture.kind === "bio_septic_tank")).toBe(true);
    }
  });

  it("tidak mengubah computeRab saat dinding teknis diturunkan untuk scene", () => {
    for (const project of [SEED_PROJECTS[0], SEED_PROJECTS[1], makeSearchAuditProject()]) {
      const before = computeRab({ model: project.model, settings: DEFAULT_SETTINGS, catalog: SEED_CATALOG, iterations: 10 });
      const originalModel = structuredClone(project.model);
      projectToHouseScene(project);
      const after = computeRab({ model: project.model, settings: DEFAULT_SETTINGS, catalog: SEED_CATALOG, iterations: 10 });
      expect(after.total).toBe(before.total);
      expect(project.model).toEqual(originalModel);
    }
  });

  it("memetakan openings & furniture dengan tepat termasuk konversi titik pusat (x + w/2, y + d/2)", () => {
    const base = makeDemo120Project();
    const customProject: Project = {
      ...base,
      model: {
        ...base.model,
        furniture: [
          { id: "f-sofa", roomId: base.model.rooms[0].id, kind: "sofa", x: 1.2, y: 2.0, w: 1.8, d: 0.9, rotation: 90, level: 0 },
          { id: "f-lemari", roomId: base.model.rooms[0].id, kind: "lemari", x: 0.4, y: 0.5, w: 1.2, d: 0.6, rotation: 0, level: 0 },
          { id: "f-mobil", roomId: base.model.rooms[0].id, kind: "mobil", x: 0.2, y: 0.2, w: 1.8, d: 5.0, rotation: 0, level: 0 },
          { id: "f-pohon", roomId: base.model.rooms[0].id, kind: "pohon", x: 3.0, y: 1.0, w: 1.2, d: 1.2, rotation: 45, level: 0 },
          { id: "f-king", roomId: base.model.rooms[0].id, kind: "kasur_king", x: 2.0, y: 1.5, w: 1.8, d: 2.0, rotation: 0, level: 1 },
          { id: "f-unknown", roomId: base.model.rooms[0].id, kind: "perabot_custom_xyz", x: 0.5, y: 0.5, w: 0.8, d: 0.8, rotation: 0, level: 0 },
        ],
      },
    };

    const scene = exportHouseScene(customProject);
    const wallIds = new Set(scene.archWalls.map((w) => w.id));

    for (const op of scene.openings) {
      expect(wallIds.has(op.wallId)).toBe(true);
      expect(op.t).toBeGreaterThanOrEqual(0.02);
      expect(op.t).toBeLessThanOrEqual(0.98);
      expect(op.widthM).toBeGreaterThanOrEqual(0.35);
      expect(op.heightM).toBeGreaterThanOrEqual(0.35);
    }

    const allowedKinds = new Set<string>(ARCH_FURNITURE_KINDS);
    expect(scene.furniture).toHaveLength(6);

    const fSofa = scene.furniture.find((f) => f.id === "f-sofa")!;
    expect(fSofa.kind).toBe("sofa_3");
    expect(fSofa.xM).toBeCloseTo(1.2 + 1.8 / 2, 4);
    expect(fSofa.zM).toBeCloseTo(2.0 + 0.9 / 2, 4);
    expect(fSofa.yM).toBe(0);
    expect(fSofa.wM).toBe(1.8);
    expect(fSofa.dM).toBe(0.9);
    expect(fSofa.rotationDeg).toBe(90);

    expect(scene.furniture.find((f) => f.id === "f-lemari")?.kind).toBe("lemari_pakaian");
    expect(scene.furniture.find((f) => f.id === "f-mobil")?.kind).toBe("mobil_mpv");
    expect(scene.furniture.find((f) => f.id === "f-pohon")?.kind).toBe("pohon_tropis");
    expect(scene.furniture.find((f) => f.id === "f-king")?.kind).toBe("kasur_queen");
    for (const furn of scene.furniture) {
      expect(allowedKinds.has(furn.kind)).toBe(true);
    }
  });

  it("tidak mengandung angka Rupiah liar di luar field metadata yang ditentukan", () => {
    const projects: Project[] = [SEED_PROJECTS[0], SEED_PROJECTS[1], makeDemo120Project()];
    for (const proj of projects) {
      const scene = exportHouseScene(proj);
      expect(scene.rabSnapshot).toBeUndefined();
      expect(scene.meta.budgetTargetRp).toBeUndefined();
      const serialized = JSON.stringify(scene);
      expect(serialized).not.toMatch(/\bRp\b/i);
    }

    const withTarget: Project = {
      ...SEED_PROJECTS[0],
      targets: { sellingPrice: 450_000_000, margin: null, rap: null, locked: "sellingPrice", ppnEnabled: true },
    };
    const sceneWithTarget = exportHouseScene(withTarget);
    expect(sceneWithTarget.meta.budgetTargetRp).toBe(450_000_000);
    expect(sceneWithTarget.rabSnapshot).toBeUndefined();
  });

  it("round-trip projectToHouseScene -> applyHouseSceneToProject menjaga konsistensi geometri, furnitur, & data komersial", () => {
    const base = makeDemo120Project();
    const withCommercial: Project = {
      ...base,
      ratesLocked: true,
      priceSnapshot: SEED_CATALOG.komponen.slice(0, 3),
      boqOverrides: {
        "boq-dinding.pasangan": { unitPrice: 199_000 },
      },
      extraItems: [
        {
          id: "extra-pagar-samping",
          workItemId: "extra-pagar-samping",
          packageKey: "tampak",
          packageLabel: "Elemen tampak depan",
          uraian: "Pagar samping kustom",
          satuan: "m",
          volume: 8,
          unitPrice: 750_000,
          amount: 6_000_000,
          rumus: "8",
          variables: {},
          kelasSumber: "terukur",
          keyakinan: "Perlu cek",
          komponen: [],
          faktor: [],
          priceDate: "2025-06-01",
          verified: false,
          custom: true,
        },
      ],
    };

    const rabBefore = computeRab({
      model: withCommercial.model,
      settings: DEFAULT_SETTINGS,
      catalog: SEED_CATALOG,
      spec: withCommercial.spec,
      facade: withCommercial.facade,
      overrides: withCommercial.boqOverrides,
      extraItems: withCommercial.extraItems,
      iterations: 20,
    });

    const scene1 = projectToHouseScene(withCommercial, rabBefore);
    expect(scene1.rabSnapshot).toBeDefined();
    expect(scene1.rabSnapshot!.totalRp).toBe(rabBefore.total);

    const restored = applyHouseSceneToProject(withCommercial, scene1);
    expect(restored.ratesLocked).toBe(true);
    expect(restored.priceSnapshot).toEqual(withCommercial.priceSnapshot);
    expect(restored.boqOverrides).toEqual(withCommercial.boqOverrides);
    expect(restored.extraItems).toEqual(withCommercial.extraItems);
    expect(restored.model.levels.length).toBe(withCommercial.model.levels.length);
    expect(restored.model.rooms.length).toBe(withCommercial.model.rooms.length);

    const scene2 = projectToHouseScene(restored);
    expect(scene2.meta.geometryHash).toBe(scene1.meta.geometryHash);

    // Perubahan dekoratif furnitur & palet tidak mengubah total RAB setelah applyHouseSceneToProject
    const rabRestored = computeRab({
      model: restored.model,
      settings: DEFAULT_SETTINGS,
      catalog: SEED_CATALOG,
      spec: restored.spec,
      facade: restored.facade,
      overrides: restored.boqOverrides,
      extraItems: restored.extraItems,
      iterations: 20,
    });
    const editedDecorScene = {
      ...scene1,
      facade: { ...scene1.facade, palette: "abu-beton" },
      furniture: scene1.furniture.map((f, i) => (i === 0 ? { ...f, xM: f.xM + 0.5, zM: f.zM + 0.3 } : f)),
    };
    const afterDecor = applyHouseSceneToProject(restored, editedDecorScene);
    const rabAfterDecor = computeRab({
      model: afterDecor.model,
      settings: DEFAULT_SETTINGS,
      catalog: SEED_CATALOG,
      spec: afterDecor.spec,
      facade: afterDecor.facade,
      overrides: afterDecor.boqOverrides,
      extraItems: afterDecor.extraItems,
      iterations: 20,
    });
    expect(rabAfterDecor.total).toBe(rabRestored.total);
    expect(afterDecor.model.furniture![0].x).toBeCloseTo(
      editedDecorScene.furniture[0].xM - editedDecorScene.furniture[0].wM / 2,
      4,
    );

    // Perubahan struktural (tinggi level naik) mengubah geometryHash dan total RAB
    const tallerLevels = scene1.levels.map((l, idx) => (idx === 0 ? { ...l, heightM: l.heightM + 0.6 } : l));
    const editedStructuralScene = {
      ...scene1,
      meta: {
        ...scene1.meta,
        revision: 2,
        geometryHash: computeGeometryHash({ levels: tallerLevels, rooms: scene1.rooms, openings: scene1.openings }),
      },
      levels: tallerLevels,
    };
    const afterStructural = applyHouseSceneToProject(restored, editedStructuralScene);
    const rabAfterStructural = computeRab({
      model: afterStructural.model,
      settings: DEFAULT_SETTINGS,
      catalog: SEED_CATALOG,
      spec: afterStructural.spec,
      facade: afterStructural.facade,
      overrides: afterStructural.boqOverrides,
      extraItems: afterStructural.extraItems,
      iterations: 20,
    });
    expect(editedStructuralScene.meta.geometryHash).not.toBe(scene1.meta.geometryHash);
    expect(rabAfterStructural.total).toBeGreaterThan(rabRestored.total);
  });

  it("rabResultToSnapshot dan froyekBridgeMessageSchema memvalidasi semua protokol FROYEK_3D_*", () => {
    const proj = SEED_PROJECTS[0];
    const rab = computeRab({ model: proj.model, settings: DEFAULT_SETTINGS, catalog: SEED_CATALOG, iterations: 10 });
    const snapshot = rabResultToSnapshot(rab, 300_000_000, "2026-12-01T12:00:00.000Z");
    expect(snapshot.totalRp).toBe(rab.total);
    expect(snapshot.baselineTotalRp).toBe(300_000_000);
    expect(snapshot.keyVolumes.floorM2).toBeGreaterThan(0);

    const scene = projectToHouseScene(proj, rab);

    const validMessages = [
      { type: "FROYEK_3D_READY", nonce: "n-123", supportsArchitecture: true },
      { type: "FROYEK_3D_INIT", nonce: "n-123", scene },
      { type: "FROYEK_3D_ACK", nonce: "n-123", revision: 1, geometryHash: scene.meta.geometryHash },
      { type: "FROYEK_3D_SAVE", nonce: "n-123", scene },
      { type: "FROYEK_3D_ERROR", nonce: "n-123", code: "PARSE_ERR", message: "Scene gagal diproses" },
    ];

    for (const msg of validMessages) {
      const parsed = froyekBridgeMessageSchema.safeParse(msg);
      expect(parsed.success, `Gagal validasi ${msg.type}`).toBe(true);
    }

    expect(froyekBridgeMessageSchema.safeParse({ type: "UNKNOWN_MSG" }).success).toBe(false);
    expect(froyekBridgeMessageSchema.safeParse({ type: "FROYEK_3D_ERROR", message: "" }).success).toBe(false);
  });

  it("menghasilkan graph kanonik x/z tanpa duplikasi alias y dan tetap valid untuk 1/2 lantai", () => {
    for (const project of [SEED_PROJECTS[0], SEED_PROJECTS[1], makeDemo120Project()]) {
      const scene = projectToHouseScene(project);
      expect(houseSceneV1Schema.safeParse(scene).success).toBe(true);
      const serialized = JSON.stringify(scene);
      expect(serialized).not.toMatch(/"y":/);
      expect(scene.rooms.length).toBeGreaterThan(0);
    }
  });
});
