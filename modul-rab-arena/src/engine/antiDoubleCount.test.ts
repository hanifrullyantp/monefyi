import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CONFIG, DEFAULT_SETTINGS, createBuildingModel, rectFootprint } from "../data/config";
import { cloneCatalog } from "../data/catalog";
import { jenisAnalisisOf } from "../data/komponenSource";
import { defaultFacade, defaultSpec } from "../data/spec";
import type { BuildingModel, Catalog, Room, WorkItem } from "../data/types";
import { deriveGeometry } from "../geometry/derived";
import { buildAutoRooms } from "../geometry/layout";
import { rectToPolygon } from "../geometry/polygon";
import { computeStructuralTakeoff } from "../geometry/structuralTakeoff";
import { roundVolume } from "./money";
import { computeRab } from "./rab";

const REPO_ROOT = path.resolve(__dirname, "../../..");
const KATALOG_PATH = path.join(REPO_ROOT, "data/katalog/se-47-2026/katalog.json");
const KATALOG = JSON.parse(fs.readFileSync(KATALOG_PATH, "utf8")) as Catalog;

const rect = (x: number, y: number, w: number, h: number) => rectToPolygon({ x, y, w, h });

function confirmAll(model: BuildingModel): BuildingModel {
  return {
    ...model,
    assumptions: Object.fromEntries(
      CONFIG.completenessKeys.map((k) => [
        k.key,
        { source: "pengguna" as const, confirmed: true, confidence: 0.95 },
      ]),
    ),
  };
}

function makeHouseWithCarport(floors = 1): BuildingModel {
  const rooms: Room[] = [
    { id: "r-car", name: "Carport", fungsi: "carport", level: 0, polygon: rect(0, 0, 3, 5), wet: false, zone: "depan" },
    { id: "r-ter", name: "Teras", fungsi: "teras", level: 0, polygon: rect(3, 0, 3, 1.5), wet: false, zone: "depan" },
    { id: "r-tamu", name: "Ruang Tamu", fungsi: "ruang_tamu", level: 0, polygon: rect(3, 1.5, 3, 3.5), wet: false, zone: "tengah" },
    { id: "r-kt", name: "Kamar Tidur", fungsi: "kamar_tidur", level: 0, polygon: rect(0, 5, 3.5, 3), wet: false, zone: "belakang" },
    { id: "r-km", name: "Kamar Mandi", fungsi: "kamar_mandi", level: 0, polygon: rect(3.5, 5, 2.5, 3), wet: true, zone: "belakang" },
  ];
  if (floors > 1) {
    rooms.push(
      { id: "r-kt2", name: "Kamar Tidur 2", fungsi: "kamar_tidur", level: 1, polygon: rect(0, 0, 4, 4), wet: false },
      { id: "r-km2", name: "Kamar Mandi 2", fungsi: "kamar_mandi", level: 1, polygon: rect(4, 0, 2, 4), wet: true },
      { id: "r-klg2", name: "Ruang Keluarga", fungsi: "ruang_keluarga", level: 1, polygon: rect(0, 4, 6, 4), wet: false },
    );
  }
  const base = createBuildingModel({
    area: 48 * floors,
    floors,
    bedrooms: floors > 1 ? 2 : 1,
    bathrooms: floors > 1 ? 2 : 1,
    carport: true,
    finishing: "standar",
    location: "Yogyakarta",
    siteScope: { kanopi: true, railingBalkon: floors > 1 },
  });
  return {
    ...base,
    area: 48 * floors,
    levels: Array.from({ length: floors }, (_, index) => ({
      index,
      height: 3.2,
      footprint: rectFootprint(6, 8),
    })),
    rooms,
  };
}

function withKanopiAndBalkonCatalog(base: Catalog): Catalog {
  const cat = cloneCatalog(base);
  const ensureItem = (item: WorkItem) => {
    if (!cat.workItems.some((w) => w.id === item.id)) {
      cat.workItems.push(item);
    }
  };
  ensureItem({
    id: "eksterior.kanopi",
    paket: "eksterior",
    uraian: "Kanopi depan rumah tinggal",
    satuan: "m²",
    rumus: "4.5",
    analisisId: "A.TMP.KANOPI",
    kelasSumber: "terukur",
    slots: ["area"],
    cvVolume: 0.12,
    relasi: "umum",
  });
  ensureItem({
    id: "tangga.railing_balkon",
    paket: "kusen",
    uraian: "Railing pengaman balkon lantai atas",
    satuan: "m",
    rumus: "4.5",
    syaratAktif: "lantai - 1",
    analisisId: "3.13.5",
    kelasSumber: "turunan",
    slots: ["floors"],
    cvVolume: 0.15,
    relasi: "umum",
  });
  return cat;
}

describe("F3 — antiDoubleCount & integritas item komposit (Rule A5)", () => {
  it("antiDoubleCount: tidak menghitung ganda tampak.kanopi & eksterior.kanopi", () => {
    const model = makeHouseWithCarport(1);
    const catalog = withKanopiAndBalkonCatalog(KATALOG);
    const spec = defaultSpec({ floors: 1, soil: model.soil });

    // 1) Facade menyediakan kanopi & scope.canopy aktif -> tampak.kanopi aktif, eksterior.kanopi dilewati
    const rabFacadeCanopy = computeRab({
      model,
      settings: DEFAULT_SETTINGS,
      catalog,
      spec,
      facade: { ...defaultFacade("minimalis", 1), canopy: true },
      scope: { carport: true, canopy: true, balcony: false, secondarySkin: false },
      iterations: 20,
    });
    expect(rabFacadeCanopy.items.find((i) => i.workItemId === "tampak.kanopi")).toBeDefined();
    expect(rabFacadeCanopy.items.find((i) => i.workItemId === "eksterior.kanopi")).toBeUndefined();

    // 2) Facade menonaktifkan kanopi tapi scope.canopy true -> fallback ke eksterior.kanopi dari katalog
    const rabCatalogCanopy = computeRab({
      model,
      settings: DEFAULT_SETTINGS,
      catalog,
      spec,
      facade: { ...defaultFacade("minimalis", 1), canopy: false },
      scope: { carport: true, canopy: true, balcony: false, secondarySkin: false },
      iterations: 20,
    });
    expect(rabCatalogCanopy.items.find((i) => i.workItemId === "tampak.kanopi")).toBeUndefined();
    expect(rabCatalogCanopy.items.find((i) => i.workItemId === "eksterior.kanopi")).toBeDefined();

    // 3) scope.canopy === false -> keduanya tidak aktif
    const rabNoCanopy = computeRab({
      model,
      settings: DEFAULT_SETTINGS,
      catalog,
      spec,
      facade: { ...defaultFacade("minimalis", 1), canopy: true },
      scope: { carport: true, canopy: false, balcony: false, secondarySkin: false },
      iterations: 20,
    });
    expect(rabNoCanopy.items.find((i) => i.workItemId === "tampak.kanopi")).toBeUndefined();
    expect(rabNoCanopy.items.find((i) => i.workItemId === "eksterior.kanopi")).toBeUndefined();

    // 4) Override eksplisit tetap dihormati bila pengguna memaksa eksterior.kanopi
    const rabOverride = computeRab({
      model,
      settings: DEFAULT_SETTINGS,
      catalog,
      spec,
      facade: { ...defaultFacade("minimalis", 1), canopy: true },
      scope: { carport: true, canopy: true, balcony: false, secondarySkin: false },
      overrides: { "boq-eksterior.kanopi": { volume: 6 } },
      iterations: 20,
    });
    expect(rabOverride.items.find((i) => i.workItemId === "tampak.kanopi")).toBeDefined();
    expect(rabOverride.items.find((i) => i.workItemId === "eksterior.kanopi")?.volume).toBe(6);
  });

  it("antiDoubleCount: tidak menghitung ganda tampak.balkon & tangga.railing_balkon", () => {
    const model = makeHouseWithCarport(2);
    const catalog = withKanopiAndBalkonCatalog(KATALOG);
    const spec = defaultSpec({ floors: 2, soil: model.soil });

    // 1) Facade menyediakan balkon & scope.balcony aktif -> tampak.balkon aktif, tangga.railing_balkon dilewati
    const rabFacadeBalcony = computeRab({
      model,
      settings: DEFAULT_SETTINGS,
      catalog,
      spec,
      facade: { ...defaultFacade("minimalis", 2), balcony: true },
      scope: { carport: true, canopy: true, balcony: true, secondarySkin: false },
      iterations: 20,
    });
    expect(rabFacadeBalcony.items.find((i) => i.workItemId === "tampak.balkon")).toBeDefined();
    expect(rabFacadeBalcony.items.find((i) => i.workItemId === "tangga.railing_balkon")).toBeUndefined();
    // Railing tangga dalam tetap ada untuk tangga antar-lantai
    expect(rabFacadeBalcony.items.find((i) => i.workItemId === "tangga.railing")).toBeDefined();

    // 2) Facade tanpa balkon tapi scope.balcony aktif -> tangga.railing_balkon dipakai
    const rabNoFacadeBalcony = computeRab({
      model,
      settings: DEFAULT_SETTINGS,
      catalog,
      spec,
      facade: { ...defaultFacade("minimalis", 2), balcony: false },
      scope: { carport: true, canopy: true, balcony: true, secondarySkin: false },
      iterations: 20,
    });
    expect(rabNoFacadeBalcony.items.find((i) => i.workItemId === "tampak.balkon")).toBeUndefined();
    expect(rabNoFacadeBalcony.items.find((i) => i.workItemId === "tangga.railing_balkon")).toBeDefined();

    // 3) scope.balcony === false -> keduanya dilewati
    const rabScopeOff = computeRab({
      model,
      settings: DEFAULT_SETTINGS,
      catalog,
      spec,
      facade: { ...defaultFacade("minimalis", 2), balcony: true },
      scope: { carport: true, canopy: true, balcony: false, secondarySkin: false },
      iterations: 20,
    });
    expect(rabScopeOff.items.find((i) => i.workItemId === "tampak.balkon")).toBeUndefined();
    expect(rabScopeOff.items.find((i) => i.workItemId === "tangga.railing_balkon")).toBeUndefined();
  });

  it("antiDoubleCount: menjaga guard eksterior.carport vs lantai.keramik, sanitair.set vs sanitair.bak_mandi, dan pondasi.aanstamping/tanah.urug_pasir_pondasi vs tanah.urug_pasir", () => {
    const model = makeHouseWithCarport(1);
    const g = deriveGeometry(model);
    const st = computeStructuralTakeoff(model, g);

    // 1) Tanpa facade / carport terbuka: eksterior.carport (15 m²) & lantai.keramik (enclosed + teras = 33 m²) saling melengkapi tanpa tumpang tindih
    const rabOpen = computeRab({
      model,
      settings: DEFAULT_SETTINGS,
      catalog: KATALOG,
      facade: { ...defaultFacade("minimalis", 1), carport: "terbuka" },
      scope: { carport: true, canopy: true, balcony: false, secondarySkin: false },
      iterations: 20,
    });
    const keramik = rabOpen.items.find((i) => i.workItemId === "lantai.keramik")!;
    const eksteriorCarport = rabOpen.items.find((i) => i.workItemId === "eksterior.carport")!;
    expect(keramik.volume).toBeCloseTo(g.enclosedFloorArea + g.terraceArea, 2);
    expect(eksteriorCarport.volume).toBeCloseTo(g.carportArea, 2);
    expect(keramik.volume + eksteriorCarport.volume).toBeCloseTo(g.totalFloorArea, 2);
    expect(rabOpen.items.find((i) => i.workItemId === "tampak.carport")).toBeUndefined();

    // 2) Facade carport tertutup: tampak.carport aktif & eksterior.carport dilewati agar perkerasan carport tidak terhitung 2x
    const rabClosed = computeRab({
      model,
      settings: DEFAULT_SETTINGS,
      catalog: KATALOG,
      facade: { ...defaultFacade("minimalis", 1), carport: "tertutup" },
      scope: { carport: true, canopy: true, balcony: false, secondarySkin: false },
      iterations: 20,
    });
    expect(rabClosed.items.find((i) => i.workItemId === "tampak.carport")?.volume).toBeCloseTo(g.carportArea, 2);
    expect(rabClosed.items.find((i) => i.workItemId === "eksterior.carport")).toBeUndefined();

    // 3) sanitair.set vs sanitair.bak_mandi
    expect(rabOpen.items.find((i) => i.workItemId === "sanitair.set")).toBeDefined();
    expect(rabOpen.items.find((i) => i.workItemId === "sanitair.bak_mandi")).toBeUndefined();
    const rabNoSet = computeRab({
      model,
      settings: DEFAULT_SETTINGS,
      catalog: KATALOG,
      overrides: { "boq-sanitair.set": { removed: true } },
      iterations: 20,
    });
    expect(rabNoSet.items.find((i) => i.workItemId === "sanitair.set")).toBeUndefined();
    expect(rabNoSet.items.find((i) => i.workItemId === "sanitair.bak_mandi")).toBeDefined();

    // 4) pondasi.aanstamping / tanah.urug_pasir_pondasi (bawah pondasi) vs tanah.urug_pasir (bawah lantai)
    const aanstamping = rabOpen.items.find((i) => i.workItemId === "pondasi.aanstamping")!;
    const pasirPondasi = rabOpen.items.find((i) => i.workItemId === "tanah.urug_pasir_pondasi")!;
    const pasirLantai = rabOpen.items.find((i) => i.workItemId === "tanah.urug_pasir")!;
    expect(aanstamping.volume).toBeCloseTo(st.pondasiTambahan.aanstampingM3, 2);
    expect(pasirPondasi.volume).toBeCloseTo(st.pondasiTambahan.urugPasirPondasiM3, 2);
    expect(pasirLantai.volume).toBeCloseTo(roundVolume(g.groundArea * 0.05), 2);
    expect(pasirPondasi.volume).toBeLessThan(pasirLantai.volume);
    expect(aanstamping.analisisId).toBe("2.2.2.1.1");
  });

  it("tidak menghasilkan workItemId duplikat dalam rab.items (termasuk saat katalog punya entri ganda)", () => {
    const base = createBuildingModel({ area: 70, floors: 2, carport: true, location: "Yogyakarta" });
    const model = { ...base, rooms: buildAutoRooms(base) };

    const rabClean = computeRab({
      model,
      settings: DEFAULT_SETTINGS,
      catalog: KATALOG,
      facade: defaultFacade("tropis", 2),
      scope: { carport: true, canopy: true, balcony: true, secondarySkin: true },
      iterations: 20,
    });
    const idsClean = rabClean.items.map((i) => i.workItemId);
    expect(new Set(idsClean).size).toBe(idsClean.length);

    // Simulasikan katalog yang tidak sengaja memiliki dua entri dengan id identik
    const dupCat = cloneCatalog(KATALOG);
    const dinding = dupCat.workItems.find((w) => w.id === "dinding.pasangan")!;
    dupCat.workItems.push({ ...dinding });
    const rabDup = computeRab({ model, settings: DEFAULT_SETTINGS, catalog: dupCat, iterations: 20 });
    const idsDup = rabDup.items.map((i) => i.workItemId);
    expect(new Set(idsDup).size).toBe(idsDup.length);
  });

  it("Rule A5: item tanpa AHSP SE 47 terverifikasi (komposit) selalu verified === false dan tidak pernah berlabel Akurat", () => {
    const base = createBuildingModel({
      area: 90,
      floors: 2,
      carport: true,
      finishing: "menengah",
      location: "Yogyakarta",
      siteScope: { pagar: true, sambunganUtilitas: true, torenPompa: true },
    });
    const model = confirmAll({ ...base, rooms: buildAutoRooms(base) });

    // Beri seluruh komponen harga SSH daerah segar & lokasi cocok (skenario paling ideal)
    const sourcedCatalog: Catalog = {
      ...cloneCatalog(KATALOG),
      komponen: KATALOG.komponen.map((k) => ({
        ...k,
        sumberJenis: "ssh_daerah",
        lokasi: "Yogyakarta",
        wilayah: "Yogyakarta",
        tanggalBerlaku: "2026-11-15",
        sumber: "SSH Kota Yogyakarta 2026",
      })),
    };

    const rab = computeRab({
      model,
      settings: DEFAULT_SETTINGS,
      catalog: sourcedCatalog,
      facade: defaultFacade("minimalis", 2),
      scope: { carport: true, canopy: true, balcony: true, secondarySkin: false },
      now: new Date("2026-12-01T00:00:00Z"),
      iterations: 20,
    });

    const analisisById = new Map(sourcedCatalog.analisis.map((a) => [a.id, a]));
    const kompositItems = rab.items.filter((item) => {
      const a = item.analisisId ? analisisById.get(item.analisisId) : undefined;
      return a ? jenisAnalisisOf(a) === "komposit" : false;
    });

    expect(kompositItems.length).toBeGreaterThan(0);
    for (const item of kompositItems) {
      expect(item.verified).toBe(false);
      expect(item.keyakinan).not.toBe("Akurat");
    }
    expect(rab.confidence).not.toBe("Akurat");
  });
});
