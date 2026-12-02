import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createBuildingModel } from "./config";
import { SEED_CATALOG } from "./catalog";
import { validateCatalog } from "./schema";
import type { Analisis, Catalog } from "./types";
import { resolveAnalysisId } from "../engine/rab";
import { formulaVariables } from "../geometry/derived";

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

  it("semua analisis komposit non-SE47 diberi label transparan & alasan eksplisit", () => {
    const komposits = katalog.analisis.filter((a) => a.jenisAnalisis === "komposit");
    expect(komposits.length).toBeGreaterThan(0);
    for (const a of komposits) {
      expect(a.sumber.regulasi).toMatch(/komposit modul/i);
      expect(a.sumber.regulasi).not.toMatch(/^SE\s*47/i);
      expect(a.alasan && a.alasan.trim().length > 10).toBe(true);
      expect(Array.isArray(a.penyusun)).toBe(true);
    }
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
