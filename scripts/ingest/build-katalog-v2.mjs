// scripts/ingest/build-katalog-v2.mjs
// Membangun katalog.json versi SE-47-2026-v2 secara deterministik:
// - Mengimpor analisis SE 47 Lampiran VI dengan koefisien 100% asli (tanpa se47_diubah).
// - Memulihkan seluruh 18 analisis yang pernah diubah di v1 menjadi koefisien SE 47 asli.
// - Menyertakan analisis komposit (A.*) secara transparan dengan penyusun[] & alasan.
// - Menghasilkan pemetaan-katalog.json dan metadata.json baru, menjaga v1 (*.v1.json) tetap utuh.
// Jalankan: node scripts/ingest/build-katalog-v2.mjs

import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const STAGING_PATH = path.join(ROOT, "data/staging/se-47-2026/analisis-lampiran-vi.json");
const V1_PATH = path.join(ROOT, "data/katalog/se-47-2026/katalog.v1.json");
const KAMUS_PATH = path.join(ROOT, "data/katalog/se-47-2026/kamus-bahan-se47.json");
const OUT_KATALOG = path.join(ROOT, "data/katalog/se-47-2026/katalog.json");
const OUT_PEMETAAN = path.join(ROOT, "data/katalog/se-47-2026/pemetaan-katalog.json");
const OUT_META = path.join(ROOT, "data/katalog/se-47-2026/metadata.json");

const TARGET_CODES = new Set([
  // Persiapan & tanah/pondasi
  "1.1.2.2", "1.1.3.1", "1.1.4.2",
  "1.2.1.1.1", "1.2.1.1.2", "1.3.1.1", "1.3.1.2",
  "2.2.2.1.1", "2.2.2.1.2", "2.2.2.1.4", "2.2.2.1.6",
  // Struktur (tulangan, bekisting, beton mutu, pemadatan murni)
  "2.2.1.1.1", "2.2.1.1.1.a", "2.2.1.1.2", "2.2.1.1.2.a",
  "2.2.1.1.3", "2.2.1.1.3.a", "2.2.1.1.4", "2.2.1.1.10",
  "2.2.1.3.1", "2.2.1.3.2", "2.2.1.3.3", "2.2.1.3.4", "2.2.1.3.5", "2.2.1.3.6", "2.2.1.3.7",
  "2.2.1.5.1", "2.2.1.5.2", "2.2.1.5.3", "2.2.1.5.4", "2.2.1.5.5", "2.2.1.5.6",
  "2.2.1.8.2",
  // Atap & talang/lisplank
  "2.1.1.1", "2.1.1.2",
  "3.1.1.1", "3.1.1.2", "3.1.1.3", "3.1.1.4", "3.1.1.5", "3.1.1.6", "3.1.1.7", "3.1.1.8",
  "3.3.1", "3.3.2", "3.3.3", "3.3.4", "3.3.5", "3.3.6",
  // Waterproof, plafon, dinding, plester/acian
  "3.4.1", "3.4.2", "3.4.3", "3.4.4",
  "3.5.2.1", "3.5.2.2.2", "3.5.2.5", "3.5.2.6", "3.5.3.1", "3.5.3.2",
  "3.6.1.6", "3.6.1.7", "3.6.1.8", "3.6.1.9", "3.6.4.1", "3.6.4.2",
  "3.7.4", "3.7.5", "3.7.7", "3.7.8",
  // Cat (baru interior/eksterior, lama eksterior dipulihkan murni, plafon)
  "3.8.10.1", "3.8.10.2", "3.8.11.2", "3.8.20.1",
  // Keramik lantai, homogenous tile, plin, keramik dinding
  "3.9.4.1", "3.9.4.2", "3.9.4.3", "3.9.4.4", "3.9.4.5", "3.9.4.6",
  "3.9.8.4", "3.9.8.5", "3.9.8.6", "3.9.8.7",
  "3.10.1.3", "3.10.1.4", "3.10.2.3",
  // Kusen, pintu, jendela (termasuk 3.11.1.14 dipulihkan murni untuk integritas id)
  "3.11.1.4", "3.11.1.5", "3.11.1.6", "3.11.1.9", "3.11.1.11",
  "3.11.1.14", "3.11.1.18", "3.11.1.19", "3.11.2.4",
  // Sanitair, elektrikal, air/toren/stp, paving, lantai kerja
  "3.18.1.1", "3.18.2.1", "3.18.3.1", "3.18.3.2", "3.18.5.2", "3.18.6.2.1",
  "5.1.5.13", "5.1.8.2", "5.3.1.1",
  "6.1.1.7", "6.1.1.8", "6.2.1.1",
  "7.1.1.1", "7.2.1.1",
]);

function normStr(s) {
  return String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
}

function normUnit(u) {
  return String(u || "").toLowerCase().replace(/²/g, "2").replace(/³/g, "3").replace(/['’]/g, "").trim();
}

function lookupKomponenId(c, kodeAnalisis, kamusMap, validMasterKodes) {
  if (c.jenis === "tenaga") {
    if (c.kode && validMasterKodes.has(c.kode)) return c.kode;
    return null;
  }
  const u = normStr(c.uraian);
  const sat = normUnit(c.satuan);
  // Prioritas pencocokan spesifik per kodeAnalisis dulu, baru umum
  const exactCtx = kamusMap.find((r) => r.kodeAnalisis === kodeAnalisis && r.sat === sat && r.patterns.includes(u));
  if (exactCtx) return exactCtx.komponenId;
  const exactGen = kamusMap.find((r) => !r.kodeAnalisis && r.sat === sat && r.patterns.includes(u));
  if (exactGen) return exactGen.komponenId;
  return null;
}

const KOMPOSIT_META = {
  "A.SNT.SET": {
    penyusun: ["3.18.3.1", "3.18.1.1"],
    alasan: "Paket 1 set sanitair kamar mandi (kloset duduk, shower set, wastafel, aksesoris) — SE 47 memisahkan per unit komponen.",
  },
  "A.SNT.AIR": {
    penyusun: ["6.4.x", "3.18.6.2.1"],
    alasan: "Paket 1 titik jaringan air bersih & buangan per titik — SE 47 memakai satuan meter pipa per diameter.",
  },
  "A.LST.PANEL": {
    penyusun: ["5.1.9.x"],
    alasan: "Paket panel listrik & MCB rumah tinggal (unit terpasang lengkap) — SE 47 berfokus pada MCCB industri ≥50A.",
  },
  "A.KTC.SET": {
    penyusun: ["3.18.2.1"],
    alasan: "Paket lemari dapur atas & bawah (per meter lari) — SE 47 tidak memuat analisis furnitur kabinet dapur.",
  },
  "A.TMP.KANOPI": {
    penyusun: [],
    alasan: "Elemen tampak carport/kanopi rumah tinggal — tidak tercantum sebagai satu analisis utuh di Lampiran VI SE 47.",
  },
  "A.TMP.BALKON": {
    penyusun: ["2.2.1.5.4"],
    alasan: "Elemen plat & railing balkon per m² bangunan rumah 2 lantai — komposit modul non-SE 47.",
  },
  "A.TMP.SKIN": {
    penyusun: [],
    alasan: "Elemen tampak secondary skin / kisi fasad per m² — komposit modul non-SE 47.",
  },
  "A.TMP.KOLOM": {
    penyusun: [],
    alasan: "Elemen kolom dekoratif tampak per unit — komposit modul non-SE 47.",
  },
  "A.TMP.PAGAR": {
    penyusun: ["1.1.1.x"],
    alasan: "Paket pagar besi + pondasi halaman rumah tinggal per m — komposit modul non-SE 47.",
  },
  "A.TMP.AKSEN": {
    penyusun: ["3.10.4.x"],
    alasan: "Paket dinding aksen fasad rumah tinggal per m² — komposit modul non-SE 47.",
  },
  "A.TMP.PLANTER": {
    penyusun: [],
    alasan: "Elemen planter box beton taman per unit — komposit modul non-SE 47.",
  },
  "A.TMP.CARPORT": {
    penyusun: ["7.1.1.1"],
    alasan: "Paket perkerasan & rangka carport rumah tinggal per m² — komposit modul non-SE 47.",
  },
  "A.TMP.TANGGA": {
    penyusun: [],
    alasan: "Elemen tangga & bordes depan eksterior per m² — komposit modul non-SE 47.",
  },
  "A.TMP.LOUVRE": {
    penyusun: [],
    alasan: "Elemen roster / louvre fasad per m² — komposit modul non-SE 47.",
  },
};

function buildWorkItems() {
  return [
    {
      id: "persiapan.bersih", paket: "persiapan", uraian: "Pembersihan lahan & perataan", satuan: "m²",
      rumus: "luas_tanah", analisisId: "1.1.3.1", kelasSumber: "terukur", slots: ["landArea"], cvVolume: 0.05, relasi: "umum",
    },
    {
      id: "persiapan.papan_nama", paket: "persiapan", uraian: "Papan nama pekerjaan", satuan: "buah",
      rumus: "1", analisisId: "1.1.2.2", kelasSumber: "terukur", slots: [], cvVolume: 0.02, relasi: "umum",
    },
    {
      id: "persiapan.ukur", paket: "persiapan", uraian: "Pengukuran & pemasangan bouwplank", satuan: "m",
      rumus: "keliling_dasar + 4", analisisId: "1.1.4.2", kelasSumber: "terukur", slots: ["area"], cvVolume: 0.05, relasi: "umum",
    },
    {
      id: "tanah.galian", paket: "tanah_pondasi", uraian: "Galian tanah pondasi", satuan: "m³",
      rumus: "panjang_pondasi * 0.7 * dalam_galian", analisisId: "1.2.1.1.1", kelasSumber: "estimasi_struktur", slots: ["area", "foundation"], cvVolume: 0.12, relasi: "struktur",
    },
    {
      id: "tanah.urug", paket: "tanah_pondasi", uraian: "Urukan kembali galian tanah", satuan: "m³",
      rumus: "panjang_pondasi * 0.7 * dalam_galian * 0.35", analisisId: "1.3.1.1", kelasSumber: "turunan", slots: ["area"], cvVolume: 0.14, relasi: "lantai",
    },
    {
      id: "tanah.urug_pasir", paket: "tanah_pondasi", uraian: "Urukan pasir bawah lantai & pondasi", satuan: "m³",
      rumus: "luas_dasar * 0.05", analisisId: "1.3.1.2", kelasSumber: "terukur", slots: ["area"], cvVolume: 0.08, relasi: "lantai",
    },
    {
      id: "pondasi.batu", paket: "tanah_pondasi", uraian: "Pasangan pondasi batu belah", satuan: "m³",
      rumus: "panjang_pondasi * penampang_pondasi", analisisId: "2.2.2.1.4", kelasSumber: "estimasi_struktur", slots: ["area", "foundation", "floors"], cvVolume: 0.15, relasi: "struktur",
    },
    {
      id: "struktur.tulangan", paket: "struktur", uraian: "Besi beton bertulang (sloof, kolom, balok)", satuan: "kg",
      rumus: "panjang_pondasi * 7.5 + keliling_luar * 8 + jumlah_kolom * tinggi_total * 6", analisisId: "2.2.1.1.4", kelasSumber: "estimasi_struktur", slots: ["area", "floors"], cvVolume: 0.20, relasi: "struktur",
    },
    {
      id: "struktur.beton", paket: "struktur", uraian: "Beton struktur f'c 20 MPa (sloof, kolom, balok)", satuan: "m³",
      rumus: "panjang_pondasi * 0.035 + keliling_luar * 0.03 + jumlah_kolom * tinggi_total * 0.025", analisisId: "2.2.1.5.4", kelasSumber: "estimasi_struktur", slots: ["area", "floors"], cvVolume: 0.18, relasi: "struktur",
    },
    {
      id: "struktur.plat_tulangan", paket: "struktur", uraian: "Tulangan wiremesh plat lantai atas", satuan: "kg",
      rumus: "luas_lantai_atas * 10.5", syaratAktif: "lantai - 1", analisisId: "2.2.1.1.10", kelasSumber: "estimasi_struktur", slots: ["floors"], cvVolume: 0.18, relasi: "struktur",
    },
    {
      id: "struktur.plat_beton", paket: "struktur", uraian: "Cor beton f'c 20 MPa plat lantai atas", satuan: "m³",
      rumus: "luas_lantai_atas * 0.12", syaratAktif: "lantai - 1", analisisId: "2.2.1.5.4", kelasSumber: "estimasi_struktur", slots: ["floors"], cvVolume: 0.15, relasi: "struktur",
    },
    {
      id: "dinding.pasangan", paket: "dinding", uraian: "Pasangan dinding bata ringan 10 cm", satuan: "m²",
      rumus: "luas_dinding_bersih", analisisId: "3.6.4.2", kelasSumber: "terukur", slots: ["area", "bedrooms", "openings"], cvVolume: 0.08, relasi: "dinding", finishingSensitive: true,
    },
    {
      id: "dinding.plester", paket: "dinding", uraian: "Plesteran dinding mortar siap pakai (dua sisi)", satuan: "m²",
      rumus: "luas_dinding_bersih * 2", analisisId: "3.7.7", kelasSumber: "terukur", slots: ["area", "bedrooms", "openings"], cvVolume: 0.08, relasi: "dinding", finishingSensitive: true,
    },
    {
      id: "dinding.acian", paket: "dinding", uraian: "Acian dinding (dua sisi)", satuan: "m²",
      rumus: "luas_dinding_bersih * 2", analisisId: "3.7.8", kelasSumber: "terukur", slots: ["area", "bedrooms", "openings"], cvVolume: 0.08, relasi: "dinding", finishingSensitive: true,
    },
    {
      id: "dinding.waterproof", paket: "dinding", uraian: "Pelapis kedap air kamar mandi & area basah", satuan: "m²",
      rumus: "luas_basah + keliling_basah * 0.3", analisisId: "3.4.3", kelasSumber: "terukur", slots: ["bathrooms"], cvVolume: 0.10, relasi: "basah",
    },
    {
      id: "dinding.keramik_basah", paket: "dinding", uraian: "Keramik dinding 20×20 cm kamar mandi (t = 1,8 m)", satuan: "m²",
      rumus: "keliling_basah * 1.8", analisisId: "3.10.1.4", kelasSumber: "terukur", slots: ["bathrooms"], cvVolume: 0.10, relasi: "basah", finishingSensitive: true,
    },
    {
      id: "lantai.keramik", paket: "lantai", uraian: "Pasangan lantai keramik / homogenous tile sesuai kelas finishing", satuan: "m²",
      rumus: "luas_lantai",
      analisisId: "3.9.8.6",
      analisisByFinishing: {
        standar: "3.9.8.4",
        menengah: "3.9.8.6",
        premium: "3.9.4.3",
      },
      kelasSumber: "terukur", slots: ["area"], cvVolume: 0.05, relasi: "lantai", finishingSensitive: true,
    },
    {
      id: "lantai.paving", paket: "lantai", uraian: "Perkerasan paving area luar & carport", satuan: "m²",
      rumus: "luas_luar", syaratAktif: "luas_luar", analisisId: "7.1.1.1", kelasSumber: "terukur", slots: ["landArea"], cvVolume: 0.12, relasi: "umum", finishingSensitive: true,
    },
    {
      id: "kusen.pintu", paket: "kusen", uraian: "Pintu uPVC 80 cm lengkap aksesoris", satuan: "buah",
      rumus: "jumlah_pintu", analisisId: "3.11.1.18", kelasSumber: "terukur", slots: ["openings"], cvVolume: 0.08, relasi: "bukaan", finishingSensitive: true,
    },
    {
      id: "kusen.jendela", paket: "kusen", uraian: "Jendela kaca uPVC 1 daun lengkap aksesoris", satuan: "buah",
      rumus: "jumlah_jendela", analisisId: "3.11.2.4", kelasSumber: "terukur", slots: ["openings"], cvVolume: 0.08, relasi: "bukaan", finishingSensitive: true,
    },
    {
      id: "atap.rangka", paket: "atap", uraian: "Rangka atap baja ringan profil C75", satuan: "m²",
      rumus: "luas_atap", analisisId: "2.1.1.1", kelasSumber: "terukur", slots: ["area", "roof"], cvVolume: 0.08, relasi: "atap", finishingSensitive: true,
    },
    {
      id: "atap.penutup", paket: "atap", uraian: "Penutup atap genteng beton", satuan: "m²",
      rumus: "luas_atap", analisisId: "3.1.1.4", kelasSumber: "terukur", slots: ["area", "roof"], cvVolume: 0.08, relasi: "atap", finishingSensitive: true,
    },
    {
      id: "atap.lisplang", paket: "atap", uraian: "Lisplank GRC / serat semen lebar 20 cm", satuan: "m",
      rumus: "keliling_atap", analisisId: "3.3.6", kelasSumber: "terukur", slots: ["area", "roof"], cvVolume: 0.08, relasi: "atap",
    },
    {
      id: "plafon.rangka", paket: "plafon", uraian: "Rangka plafon besi hollow galvanis 40.40 mm", satuan: "m²",
      rumus: "luas_lantai", analisisId: "3.5.3.1", kelasSumber: "terukur", slots: ["area"], cvVolume: 0.06, relasi: "plafon", finishingSensitive: true,
    },
    {
      id: "plafon.gipsum", paket: "plafon", uraian: "Plafon papan gypsum tebal 9 mm", satuan: "m²",
      rumus: "luas_lantai", analisisId: "3.5.2.1", kelasSumber: "terukur", slots: ["area"], cvVolume: 0.06, relasi: "plafon", finishingSensitive: true,
    },
    {
      id: "cat.dinding", paket: "cat", uraian: "Cat tembok baru interior (1 cat dasar, 2 cat penutup)", satuan: "m²",
      rumus: "luas_dinding_dalam_cat", analisisId: "3.8.10.1", kelasSumber: "terukur", slots: ["area", "openings"], cvVolume: 0.08, relasi: "dinding", finishingSensitive: true,
    },
    {
      id: "cat.dinding_eksterior", paket: "cat", uraian: "Cat tembok baru eksterior (1 cat dasar, 2 cat penutup)", satuan: "m²",
      rumus: "luas_dinding_luar", analisisId: "3.8.10.2", kelasSumber: "terukur", slots: ["area", "openings"], cvVolume: 0.08, relasi: "dinding", finishingSensitive: true,
    },
    {
      id: "cat.plafon", paket: "cat", uraian: "Cat plafon interior (1 cat dasar, 2 cat penutup)", satuan: "m²",
      rumus: "luas_lantai", analisisId: "3.8.20.1", kelasSumber: "terukur", slots: ["area"], cvVolume: 0.06, relasi: "plafon", finishingSensitive: true,
    },
    {
      id: "sanitair.set", paket: "sanitair", uraian: "Perlengkapan kamar mandi (kloset, shower, wastafel)", satuan: "set",
      rumus: "jumlah_km", analisisId: "A.SNT.SET", kelasSumber: "terukur", slots: ["bathrooms"], cvVolume: 0.08, relasi: "basah", finishingSensitive: true,
    },
    {
      id: "sanitair.bak_mandi", paket: "sanitair", uraian: "Bak mandi / area shower pasangan", satuan: "buah",
      rumus: "jumlah_km", analisisId: "3.18.5.2", kelasSumber: "terukur", slots: ["bathrooms"], cvVolume: 0.08, relasi: "basah",
    },
    {
      id: "sanitair.kran", paket: "sanitair", uraian: "Kran air & fitting", satuan: "buah",
      rumus: "jumlah_km * 3 + 2", analisisId: "3.18.6.2.1", kelasSumber: "terukur", slots: ["bathrooms"], cvVolume: 0.12, relasi: "mep",
    },
    {
      id: "sanitair.septictank", paket: "sanitair", uraian: "Tangki septik / STP fiberglass kap. 2 m³", satuan: "unit",
      rumus: "1", analisisId: "6.2.1.1", kelasSumber: "terukur", slots: [], cvVolume: 0.10, relasi: "basah",
    },
    {
      id: "sanitair.air", paket: "sanitair", uraian: "Pipa air bersih & buangan per titik", satuan: "titik",
      rumus: "jumlah_titik_air", analisisId: "A.SNT.AIR", kelasSumber: "terukur", slots: ["water"], cvVolume: 0.10, relasi: "mep",
    },
    {
      id: "listrik.lampu", paket: "listrik_air", uraian: "Titik instalasi lampu", satuan: "titik",
      rumus: "jumlah_titik_listrik * 0.6", analisisId: "5.3.1.1", kelasSumber: "terukur", slots: ["electrical"], cvVolume: 0.10, relasi: "mep",
    },
    {
      id: "listrik.stop_kontak", paket: "listrik_air", uraian: "Titik instalasi stop kontak", satuan: "titik",
      rumus: "jumlah_titik_listrik * 0.4", analisisId: "5.1.5.13", kelasSumber: "terukur", slots: ["electrical"], cvVolume: 0.10, relasi: "mep",
    },
    {
      id: "listrik.panel", paket: "listrik_air", uraian: "Box MCB & panel listrik rumah", satuan: "unit",
      rumus: "1", analisisId: "A.LST.PANEL", kelasSumber: "terukur", slots: [], cvVolume: 0.08, relasi: "mep",
    },
    {
      id: "listrik.pembumian", paket: "listrik_air", uraian: "Sistem pembumian (grounding) rumah", satuan: "set",
      rumus: "1", analisisId: "5.1.8.2", kelasSumber: "terukur", slots: [], cvVolume: 0.08, relasi: "mep",
    },
    {
      id: "kitchen.set", paket: "kitchen", uraian: "Kitchen set (lemari bawah & atas)", satuan: "m",
      rumus: "3.2", syaratAktif: "jumlah_km", analisisId: "A.KTC.SET", kelasSumber: "turunan", slots: ["bathrooms"], cvVolume: 0.15, relasi: "umum", finishingSensitive: true,
    },
  ];
}

function main() {
  const staging = JSON.parse(fs.readFileSync(STAGING_PATH, "utf8"));
  const v1 = JSON.parse(fs.readFileSync(V1_PATH, "utf8"));
  const kamus = JSON.parse(fs.readFileSync(KAMUS_PATH, "utf8"));

  // 1. Master komponen: 49 kode v1 dipertahankan + komponen granular baru
  const komponenMap = new Map();
  for (const k of v1.komponen) {
    komponenMap.set(k.kode, {
      ...k,
      sumberJenis: "asumsi",
      lokasi: "nasional",
      tanggalBerlaku: kamus.tanggalBerlaku,
    });
  }
  for (const g of kamus.komponenGranular) {
    if (komponenMap.has(g.kode)) continue;
    komponenMap.set(g.kode, {
      kode: g.kode,
      uraian: g.uraian,
      jenis: g.jenis,
      satuan: g.satuan,
      harga: g.harga,
      wilayah: "Indonesia",
      tanggalBerlaku: kamus.tanggalBerlaku,
      sumber: "SE 47/SE/Dk/2026 Lampiran VI (koefisien AHSP; harga asumsi nasional 2026 — belum diverifikasi)",
      sumberJenis: "asumsi",
      lokasi: "nasional",
    });
  }
  const validMasterKodes = new Set(komponenMap.keys());

  const kamusRules = kamus.pemetaanBahan.map((r) => ({
    kodeAnalisis: r.kodeAnalisis || null,
    sat: normUnit(r.satuan),
    patterns: r.uraianMatch.map((p) => normStr(p)),
    komponenId: r.komponenId,
  }));

  // Index baris staging (normalkan subkode ". a " -> ".a")
  const stagingByCode = new Map();
  for (const row of staging.baris) {
    const sub = row.uraianPekerjaan.match(/^\.\s*([a-z])\s+(.+)$/);
    const normCode = sub ? `${row.kodePekerjaan}.${sub[1]}` : row.kodePekerjaan;
    const cleanRow = sub ? { ...row, kodePekerjaan: normCode, uraianPekerjaan: sub[2] } : row;
    if (!stagingByCode.has(normCode)) stagingByCode.set(normCode, cleanRow);
  }

  const analisis = [];
  const unmappedIssues = [];

  for (const code of TARGET_CODES) {
    const row = stagingByCode.get(code);
    if (!row) {
      unmappedIssues.push(`Kode target ${code} tidak ditemukan di staging!`);
      continue;
    }
    const mappedKomponen = [];
    let missingRow = false;
    for (const c of row.komponen) {
      const kid = lookupKomponenId(c, code, kamusRules, validMasterKodes);
      if (!kid) {
        unmappedIssues.push(`${code}: komponen tidak terpetakan [${c.jenis}] "${c.uraian}" (${c.satuan})`);
        missingRow = true;
        continue;
      }
      mappedKomponen.push({ komponenId: kid, koefisien: c.koefisien });
    }
    if (missingRow || mappedKomponen.length === 0) continue;

    analisis.push({
      id: row.kodePekerjaan,
      pekerjaanId: row.kodePekerjaan,
      uraian: row.uraianPekerjaan,
      satuan: row.satuanPekerjaan || "m²",
      komponen: mappedKomponen,
      sumber: { regulasi: "SE 47/SE/Dk/2026 Lampiran VI", tahun: 2026, halaman: row.halaman },
      keyakinan: "belum",
      jenisAnalisis: "se47",
      verifikasiMetode: "belum",
    });
  }

  // Tambahkan analisis komposit non-SE47 dari v1 (hanya yang dipetakan + elemen tampak A.TMP.*)
  for (const a of v1.analisis) {
    if (!a.id.startsWith("A.")) continue;
    const meta = KOMPOSIT_META[a.id];
    if (!meta) continue;
    analisis.push({
      ...a,
      sumber: { regulasi: "Komposit modul (bukan SE 47)", tahun: null, halaman: null },
      keyakinan: "belum",
      jenisAnalisis: "komposit",
      verifikasiMetode: "belum",
      penyusun: meta.penyusun,
      alasan: meta.alasan,
    });
  }

  if (unmappedIssues.length > 0) {
    console.error("UNMAPPED ISSUES:\n" + unmappedIssues.join("\n"));
    process.exit(1);
  }

  const workItems = buildWorkItems();
  const analisisById = new Map(analisis.map((a) => [a.id, a]));

  // Bangun pemetaan-katalog.json
  const pemetaan = workItems.map((w) => {
    const a = analisisById.get(w.analisisId);
    const entry = {
      workItemId: w.id,
      uraian: w.uraian,
      analisisId: w.analisisId,
      ...(w.analisisByFinishing ? { analisisByFinishing: w.analisisByFinishing } : {}),
      halaman: a?.sumber?.halaman ?? null,
      jenis: a?.jenisAnalisis ?? "komposit",
      ...(a?.penyusun ? { penyusun: a.penyusun } : {}),
      alasan: a?.jenisAnalisis === "komposit"
        ? (a.alasan || "Komposit modul non-SE47")
        : `Dipetakan langsung ke AHSP resmi SE 47/SE/Dk/2026 Lampiran VI hlm. ${a?.sumber?.halaman ?? "-"} tanpa perubahan koefisien.`,
    };
    return entry;
  });

  const se47Count = analisis.filter((a) => a.jenisAnalisis === "se47").length;
  const se47DiubahCount = analisis.filter((a) => a.jenisAnalisis === "se47_diubah").length;
  const kompositCount = analisis.filter((a) => a.jenisAnalisis === "komposit").length;

  const katalog = {
    versiKatalog: "SE-47-2026-v2",
    status: "draft",
    sumber: "SE 47/SE/Dk/2026 Lampiran VI + Komposit Transparan Non-SE47",
    importedAt: "2026-12-02",
    catatan: "Katalog v2 (Fase D): seluruh analisis SE 47 memakai koefisien 100% asli Lampiran VI (tenaga, bahan, alat) tanpa modifikasi tersembunyi (se47_diubah=0). Analisis non-SE47 diberi label jenisAnalisis='komposit' beserta penyusun[] dan alasan. Seluruh harga komponen masih asumsi nasional.",
    komponen: [...komponenMap.values()],
    analisis,
    workItems,
  };

  const pemetaanDoc = {
    versiKatalog: "SE-47-2026-v2",
    sumber: "SE 47/SE/Dk/2026 Lampiran VI & analisis komposit transparan",
    tanggal: "2026-12-02",
    ringkasan: {
      totalWorkItems: workItems.length,
      se47WorkItems: pemetaan.filter((p) => p.jenis === "se47").length,
      kompositWorkItems: pemetaan.filter((p) => p.jenis === "komposit").length,
      se47AnalisisCount: se47Count,
      se47DiubahCount,
      kompositAnalisisCount: kompositCount,
    },
    pemetaan,
  };

  const metaDoc = {
    id: "ds-se-47-2026-v2",
    name: "AHSP SE 47/SE/Dk/2026 Lampiran VI (Cipta Karya) — v2 Granular",
    year: 2026,
    region: "Indonesia",
    effectiveDate: "2026-12-02",
    source: "SE 47/SE/Dk/2026 Lampiran VI",
    analysisCount: analisis.length,
    se47Count,
    se47DiubahCount,
    kompositCount,
    workItemCount: workItems.length,
    verifiedPercent: 0,
    importedAt: "2026-12-02",
    sample: false,
    status: "draft",
    versiKatalog: "SE-47-2026-v2",
    komponenCount: katalog.komponen.length,
    archivedV1: "data/katalog/se-47-2026/katalog.v1.json",
  };

  fs.writeFileSync(OUT_KATALOG, JSON.stringify(katalog, null, 2));
  fs.writeFileSync(OUT_PEMETAAN, JSON.stringify(pemetaanDoc, null, 2));
  fs.writeFileSync(OUT_META, JSON.stringify(metaDoc, null, 2));

  const sz = fs.statSync(OUT_KATALOG).size;
  console.log(JSON.stringify({
    versiKatalog: katalog.versiKatalog,
    katalogSizeBytes: sz,
    komponenCount: katalog.komponen.length,
    analisisCount: analisis.length,
    se47Count,
    se47DiubahCount,
    kompositCount,
    workItemCount: workItems.length,
    pemetaanRingkasan: pemetaanDoc.ringkasan,
  }, null, 2));
}

main();
