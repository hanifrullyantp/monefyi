import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createBuildingModel, DEFAULT_SETTINGS, rectFootprint } from "./config";
import { SEED_CATALOG } from "./catalog";
import { validateCatalog } from "./schema";
import type { Analisis, Catalog } from "./types";
import { computeRab, resolveAnalysisId } from "../engine/rab";
import { deriveGeometry, formulaVariables } from "../geometry/derived";
import { buildAutoRooms } from "../geometry/layout";
import { defaultFacade } from "./spec";

const REPO_ROOT = path.resolve(__dirname, "../../..");
const KATALOG_PATH = path.join(REPO_ROOT, "data/katalog/se-47-2026/katalog.json");
const EXTRACT_PATH = path.join(REPO_ROOT, "data/staging/se-47-2026/extract-10904.json");

const katalog = JSON.parse(fs.readFileSync(KATALOG_PATH, "utf8")) as Catalog & {
  versiKatalog: string;
};

function formatCoeffId(v: number): string[] {
  // Representasi kemungkinan koefisien pada teks PDF (spasi dihapus)
  const raw = String(v).replace(".", ",");
  const candidates = new Set<string>([raw]);
  if (v >= 1000 && Number.isInteger(v)) {
    const s = String(v);
    candidates.add(`${s.slice(0, s.length - 3)}.${s.slice(-3)}`);
  }
  for (const dec of [1, 2, 3, 4, 5]) {
    const fixed = v.toFixed(dec).replace(".", ",");
    candidates.add(fixed);
  }
  return [...candidates];
}

describe("SE 47/SE/Dk/2026 katalog v2.1 & akurasi pemetaan (Fase D + E)", () => {
  it("katalog v2.1 lolos validateCatalog tanpa error dan berkode SE-47-2026-v2.1", () => {
    expect(katalog.versiKatalog).toBe("SE-47-2026-v2.1");
    const { errors } = validateCatalog(katalog);
    expect(errors).toEqual([]);
  });

  it("0 analisis berjenis se47_diubah dan seluruh komponen bertanda asumsi/nasional sebelum terbit", () => {
    const modified = katalog.analisis.filter((a) => a.jenisAnalisis === "se47_diubah");
    expect(modified).toEqual([]);
    for (const k of katalog.komponen) {
      expect(k.sumberJenis).toBe("asumsi");
      expect(k.lokasi).toBe("nasional");
    }
  });

  it("2.2.1.8.2 dipulihkan ke Pemadatan Beton asli dan beton struktur mengarah ke 2.2.1.5.4", () => {
    const comp = katalog.analisis.find((a) => a.id === "2.2.1.8.2");
    expect(comp).toBeDefined();
    expect(comp?.jenisAnalisis).toBe("se47");
    const ids = comp!.komponen.map((c) => c.komponenId);
    expect(ids).toEqual(["L.01", "L.04", "A.VIB"]);
    expect(ids).not.toContain("B.SMN");
    expect(ids).not.toContain("B.SMN.KG");

    const model = createBuildingModel({ area: 45, floors: 2 });
    for (const id of [
      "struktur.sloof_beton",
      "struktur.kolom_beton",
      "struktur.balok_beton",
      "struktur.plat_beton",
      "struktur.tangga_beton",
    ]) {
      const w = katalog.workItems.find((x) => x.id === id);
      expect(w, `${id} harus ada`).toBeDefined();
      expect(resolveAnalysisId(w!, model)).toBe("2.2.1.5.4");
    }
    for (const bksCode of ["2.2.1.3.1", "2.2.1.3.2", "2.2.1.3.3", "2.2.1.3.4", "2.2.1.3.5", "2.2.1.3.7"]) {
      expect(katalog.analisis.some((a) => a.id === bksCode && a.jenisAnalisis === "se47"), `Bekisting ${bksCode}`).toBe(true);
    }
  });

  it("cat dinding memisahkan interior (3.8.10.1) & eksterior (3.8.10.2) dan melestarikan total luas cat", () => {
    const wIn = katalog.workItems.find((w) => w.id === "cat.dinding");
    const wOut = katalog.workItems.find((w) => w.id === "cat.dinding_eksterior");
    expect(wIn?.analisisId).toBe("3.8.10.1");
    expect(wOut?.analisisId).toBe("3.8.10.2");
    expect(wIn?.analisisId).not.toBe("3.8.11.2");

    const model = createBuildingModel({ area: 70, floors: 2 });
    const vars = formulaVariables(model);
    expect(vars.luas_dinding_luar + vars.luas_dinding_dalam_cat).toBeCloseTo(vars.luas_dinding_bersih * 2, 2);
  });

  it("lantai.keramik memilih analisis sesuai 3 kelas finishing (standar/menengah/premium)", () => {
    const wLantai = katalog.workItems.find((w) => w.id === "lantai.keramik");
    expect(wLantai).toBeDefined();
    expect(resolveAnalysisId(wLantai!, createBuildingModel({ area: 45, finishing: "standar" }))).toBe("3.9.8.4");
    expect(resolveAnalysisId(wLantai!, createBuildingModel({ area: 45, finishing: "menengah" }))).toBe("3.9.8.6");
    expect(resolveAnalysisId(wLantai!, createBuildingModel({ area: 45, finishing: "premium" }))).toBe("3.9.4.3");
  });

  it("kusen.pintu tidak lagi memakai 3.11.1.14 (pintu lapis timbal) melainkan 3.11.1.18", () => {
    const wPintu = katalog.workItems.find((w) => w.id === "kusen.pintu");
    expect(wPintu?.analisisId).toBe("3.11.1.18");
    expect(katalog.analisis.some((a) => a.id === "3.11.1.14" && a.jenisAnalisis === "se47")).toBe(true);
  });

  it("semua analisis komposit non-SE47 diberi label transparan, keyakinan belum, & alasan eksplisit", () => {
    const komposits = katalog.analisis.filter((a) => a.jenisAnalisis === "komposit");
    expect(komposits.length).toBeGreaterThan(0);
    for (const a of komposits) {
      expect(a.keyakinan).toBe("belum");
      expect(a.verifikasiMetode).toBe("belum");
      expect(a.sumber.regulasi).toMatch(/komposit modul/i);
      expect(a.sumber.regulasi).not.toMatch(/^SE\s*47/i);
      expect(a.alasan && a.alasan.trim().length > 10).toBe(true);
      expect(Array.isArray(a.penyusun)).toBe(true);
    }
  });

  it("Fase F3: seluruh 7 kategori item hilang terwakili deterministik, jujur (Rule A5), dan bebas hitung ganda", () => {
    const requiredIds = [
      "eksterior.drainase",
      "listrik.sambungan_utilitas",
      "sanitair.septictank",
      "tangga.railing_balkon",
      "eksterior.pilar_fasad",
      "eksterior.kanopi",
      "pondasi.aanstamping",
      "tanah.urug_pasir_pondasi",
      "lantai.rabat_kerja",
      "struktur.plat_beton_tipis",
    ];
    for (const id of requiredIds) {
      expect(katalog.workItems.some((w) => w.id === id), `${id} harus ada di katalog`).toBe(true);
    }

    // 1. Rumah standar 1 lantai tidak menggelembung oleh drainase/pilar/kanopi/railing_balkon/plat_tipis
    const stdBase = createBuildingModel({ area: 36, landArea: 100, floors: 1, finishing: "standar", carport: false });
    const stdModel = { ...stdBase, rooms: buildAutoRooms(stdBase) };
    const stdVars = formulaVariables(stdModel);
    expect(stdVars.luas_drainase_aktif).toBe(0);
    expect(stdVars.jumlah_pilar_fasad).toBe(0);
    expect(stdVars.luas_kanopi_aktif).toBe(0);
    expect(stdVars.panjang_railing_balkon).toBe(0);
    expect(stdVars.vol_plat_tipis).toBe(0);

    // 2. Rumah menengah 2 lantai dengan teras & siteScope mengaktifkan item relevan tanpa double count
    const menBase = createBuildingModel({
      area: 78,
      landArea: 140,
      floors: 2,
      finishing: "menengah",
      carport: true,
    });
    const menModel = {
      ...menBase,
      siteScope: {
        pagar: true,
        sambunganUtilitas: true,
        drainase: true,
        pilarFasad: true,
        kanopi: true,
        railingBalkon: true,
        platTipis: true,
      },
      rooms: buildAutoRooms(menBase),
    };
    const menGeo = deriveGeometry(menModel);
    const menVars = formulaVariables(menModel, menGeo);
    expect(menVars.panjang_railing).toBe(6);
    expect(menVars.panjang_railing_balkon).toBeGreaterThan(0);
    expect(menVars.panjang_drainase).toBeGreaterThan(0);
    expect(menVars.jumlah_pilar_fasad).toBe(2);
    expect(menVars.luas_kanopi_aktif).toBeGreaterThan(0);
    expect(menVars.vol_plat_tipis).toBeGreaterThan(0);

    // Tanpa facade: item eksterior/kusen/struktur muncul
    const rabNoFacade = computeRab({ model: menModel, settings: DEFAULT_SETTINGS, catalog: katalog, iterations: 10 });
    const noFacadeIds = new Set(rabNoFacade.items.map((i) => i.workItemId));
    for (const id of requiredIds) {
      expect(noFacadeIds.has(id), `${id} harus aktif saat siteScope menyala tanpa facade`).toBe(true);
    }

    // Pastikan pondasi bawah & lantai tidak bertumpuk
    const urugPondasi = rabNoFacade.items.find((i) => i.workItemId === "tanah.urug_pasir_pondasi")!;
    const urugLantai = rabNoFacade.items.find((i) => i.workItemId === "tanah.urug_pasir")!;
    const aanstamping = rabNoFacade.items.find((i) => i.workItemId === "pondasi.aanstamping")!;
    const rabat = rabNoFacade.items.find((i) => i.workItemId === "lantai.rabat_kerja")!;
    expect(urugPondasi.analisisId).toBe("1.3.1.2");
    expect(aanstamping.analisisId).toBe("2.2.2.1.1");
    expect(rabat.analisisId).toBe("2.2.1.5.1");
    expect(urugPondasi.volume).toBeLessThan(urugLantai.volume);

    // Pastikan plat_beton_tipis tidak menduplikasi struktur.plat_beton maupun dapur.meja_beton
    const platUtama = rabNoFacade.items.find((i) => i.workItemId === "struktur.plat_beton")!;
    const platTipis = rabNoFacade.items.find((i) => i.workItemId === "struktur.plat_beton_tipis")!;
    const mejaDapur = rabNoFacade.items.find((i) => i.workItemId === "dapur.meja_beton")!;
    expect(platTipis.volume).toBeLessThan(platUtama.volume);
    expect(platTipis.satuan).toBe("m³");
    expect(mejaDapur.satuan).toBe("m");

    // Dengan facade (canopy, balcony, columns=2): eksterior.kanopi, tangga.railing_balkon, eksterior.pilar_fasad tidak ganda
    const rabWithFacade = computeRab({
      model: menModel,
      settings: DEFAULT_SETTINGS,
      catalog: katalog,
      facade: { ...defaultFacade("klasik_modern", 2), canopy: true, balcony: true, columns: 2 },
      scope: { carport: true, canopy: true, balcony: true, secondarySkin: false },
      iterations: 10,
    });
    const facadeIds = new Set(rabWithFacade.items.map((i) => i.workItemId));
    expect(facadeIds.has("tampak.kanopi")).toBe(true);
    expect(facadeIds.has("eksterior.kanopi")).toBe(false);
    expect(facadeIds.has("tampak.balkon")).toBe(true);
    expect(facadeIds.has("tangga.railing_balkon")).toBe(false);
    expect(facadeIds.has("tampak.kolom")).toBe(true);
    expect(facadeIds.has("eksterior.pilar_fasad")).toBe(false);

    // Flat roof 1 lantai dengan teras >= 3 m² otomatis mengaktifkan plat_beton_tipis tanpa plat_beton 2 lt
    const flatBase = createBuildingModel({
      area: 48,
      floors: 1,
      finishing: "menengah",
      roof: { type: "datar", pitch: 2, overhang: 0.5 },
    });
    const flatModel = {
      ...flatBase,
      levels: [{ index: 0, height: 3.2, footprint: rectFootprint(6, 8) }],
      rooms: [
        { id: "t1", name: "Teras", fungsi: "teras" as const, level: 0, polygon: [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 1.5 }, { x: 0, y: 1.5 }], wet: false },
        { id: "r1", name: "Ruang Tamu", fungsi: "ruang_tamu" as const, level: 0, polygon: [{ x: 3, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 8 }, { x: 3, y: 8 }], wet: false },
      ],
    };
    const flatVars = formulaVariables(flatModel);
    expect(flatVars.atap_datar).toBe(1);
    expect(flatVars.vol_plat_beton).toBe(0);
    expect(flatVars.vol_plat_tipis).toBeCloseTo(4.5 * 0.07, 2);
  });

  it("10 analisis representatif cocok persis dengan teks PDF Lampiran VI (extract-10904.json)", () => {
    const rawExtract = JSON.parse(fs.readFileSync(EXTRACT_PATH, "utf8")) as {
      pages: { pdfPage: number; halamanCetak: string | null; text: string }[];
    };
    const byPage = new Map<string, string[]>();
    for (const p of rawExtract.pages) {
      if (!p.halamanCetak) continue;
      if (!byPage.has(p.halamanCetak)) byPage.set(p.halamanCetak, []);
      // extract-10904.json menyimpan baris terbawah ke teratas -> balik ke top-down
      byPage.get(p.halamanCetak)!.push(p.text.split("\n").reverse().join("\n"));
    }

    const SAMPLE_CODES = [
      "2.2.1.5.2",
      "2.2.1.5.4",
      "2.2.1.8.2",
      "2.2.1.1.4",
      "2.2.1.3.3",
      "3.6.1.7",
      "3.6.4.2",
      "3.7.4",
      "3.7.8",
      "3.8.10.1",
    ];
    const aMap = new Map<string, Analisis>(katalog.analisis.map((a) => [a.id, a]));

    for (const code of SAMPLE_CODES) {
      const a = aMap.get(code);
      expect(a, `Analisis ${code} harus ada`).toBeDefined();
      expect(a!.jenisAnalisis).toBe("se47");
      const hlm = a!.sumber.halaman;
      expect(hlm, `${code} harus punya halaman`).toBeTruthy();

      const pageTextRaw = (byPage.get(hlm!) ?? []).join("\n");
      expect(pageTextRaw.length, `Halaman ${hlm} untuk ${code} tidak ditemukan`).toBeGreaterThan(0);

      const startIdx = pageTextRaw.indexOf(code);
      expect(startIdx, `${code} harus muncul di halaman ${hlm}`).toBeGreaterThanOrEqual(0);
      const afterStart = pageTextRaw.slice(startIdx);
      const endMatch = afterStart.search(/Harga Satuan Pekerjaan \(D\+E\)/i);
      const blockCompact = (endMatch > 0 ? afterStart.slice(0, endMatch + 30) : afterStart).replace(/\s+/g, "");

      for (const row of a!.komponen) {
        const variants = formatCoeffId(row.koefisien);
        const found = variants.some((v) => blockCompact.includes(v));
        expect(found, `Koefisien ${code} -> ${row.komponenId}=${row.koefisien} (kandidat ${variants.join("/")}) harus ada di teks PDF hlm ${hlm}`).toBe(true);
      }
    }
    expect(SEED_CATALOG.workItems.length).toBeGreaterThan(0);
  });
});
