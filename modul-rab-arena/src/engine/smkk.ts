import { indexForJenis } from "../data/config";
import type { AuditKomponen, BuildingModel, CommercialProfileId, SmkkBreakdown, SmkkLineItem } from "../data/types";
import type { DerivedGeometry } from "../geometry/derived";

/**
 * Kutipan sumber regulasi resmi dalam repo:
 * SE 47/SE/Dk/2026 Lampiran III (`data/sources/se-47-2026/se-47-2026-10899.pdf`):
 * - hlm. 210 & 234 (Daftar 2 Dokumen Tender): 9 komponen SMKK wajib penuh pada risiko sedang/besar paket tender.
 * - hlm. 234 (hlm. 28): Biaya Umum (Overhead) & Keuntungan (Profit) tidak boleh disertakan pada SMKK.
 * - hlm. 236–244 (Tabel III.1 Risiko Kecil): Komponen 4 (Asuransi) dan 8 (Konsultasi Ahli) tidak bersifat wajib pada risiko kecil.
 */
export const SMKK_CITATION =
  "SE 47/SE/Dk/2026 Lampiran III hlm. 210, 234, 236–244 (data/sources/se-47-2026/se-47-2026-10899.pdf)";

/**
 * Hitung biaya penerapan SMKK (9 komponen A–I) secara deterministik sesuai profil komersial & skala bangunan.
 * - `borongan_tukang` & rumah tinggal 1 lantai <= 60 m²: non-tender mikro -> SMKK tender terpisah Rp 0.
 * - `kontraktor_swasta` (> 60 m² atau >= 2 lantai): keselamatan kerja lapangan inti (APD, P3K, rambu, APAR).
 * - `hps_pemerintah` / `kustom` (> 60 m² atau >= 2 lantai): sesuai Tabel III.1 Risiko Kecil (D & H = 0).
 */
export function computeSmkk(
  model: BuildingModel,
  g: Pick<DerivedGeometry, "totalFloorArea">,
  location: string,
  commercialProfile: CommercialProfileId = "hps_pemerintah",
): SmkkBreakdown {
  const area = Math.max(18, g.totalFloorArea);
  const isSimpleMicroHouse = model.floors <= 1 && area <= 60;
  const isSeparateSmkkActive = commercialProfile !== "borongan_tukang" && !isSimpleMicroHouse;
  const isTenderHps = commercialProfile === "hps_pemerintah" || commercialProfile === "kustom";

  // Selaraskan durasi dengan `durasi_proyek_bulan` (`max(1.5, area / 30)`)
  const durationMonths = isSeparateSmkkActive ? Math.max(2, Math.ceil(area / 30)) : 0;
  const workerCount = isSeparateSmkkActive ? Math.max(4, Math.min(18, Math.ceil(area / 12))) : 0;
  const idxT = indexForJenis(location, "tenaga");
  const idxB = indexForJenis(location, "bahan");

  const row = (
    kode: SmkkLineItem["kode"],
    uraian: string,
    satuan: string,
    volume: number,
    baseUnitPrice: number,
    scale: number,
    catatan: string,
  ): SmkkLineItem => {
    const hargaSatuan = volume > 0 ? Math.round(baseUnitPrice * scale) : 0;
    return {
      kode,
      uraian,
      satuan,
      volume,
      hargaSatuan,
      jumlah: Math.round(volume * hargaSatuan),
      catatan,
    };
  };

  const docVol = isSeparateSmkkActive && isTenderHps ? 1 : 0;
  const officerMonths =
    isSeparateSmkkActive && isTenderHps
      ? model.floors >= 2
        ? durationMonths
        : Math.max(1, Math.round(durationMonths * 0.5))
      : 0;
  const signVol = isSeparateSmkkActive ? (isTenderHps ? (model.floors > 1 ? 4 : 2) : 1) : 0;

  const items: SmkkLineItem[] = [
    row("A", "Penyiapan RKK, prosedur kerja & pelaporan K3", "set", docVol, 250_000, idxB, "hlm. 236–237 (dokumen RKK/RMPK tender; 0 untuk non-tender/rumah <= 60 m² 1 lt)"),
    row("B", "Sosialisasi, induksi keselamatan & papan informasi K3", "set", docVol, 220_000, idxB, "hlm. 237–238 (induksi, safety talk, papan info tender)"),
    row("C", "APD & APK pekerja (helm, rompi, sarung tangan, sepatu, pagar tepi)", "set pekerja", workerCount, 185_000, idxB, "hlm. 239–240 (APD sesuai jumlah pekerja)"),
    row("D", "Asuransi perlindungan tenaga kerja konstruksi (tidak wajib risiko kecil)", "org·bln", 0, 0, 1, "hlm. 240 Tabel III.1 (tidak bersifat wajib pada risiko keselamatan konstruksi kecil)"),
    row("E", "Personel keselamatan konstruksi / pengawas K3 paruh waktu", "OB", officerMonths, 450_000, idxT, "hlm. 240 (petugas K3 paket tender >= 2 lt / > 60 m²; 0 untuk non-tender)"),
    row("F", "Fasilitas sarana prasarana kesehatan & kotak P3K tipe A", "set", isSeparateSmkkActive ? 1 : 0, 275_000, idxB, "hlm. 241 (kotak P3K tipe A untuk < 26 pekerja)"),
    row("G", "Rambu peringatan, APAR ringan & barikade area galian", "set", signVol, 115_000, idxB, "hlm. 241–242 (jembatan sementara = 0 untuk rumah tinggal)"),
    row("H", "Konsultasi dengan ahli K3 eksternal (tidak wajib rumah risiko kecil)", "kegiatan", 0, 0, 1, "hlm. 243 Tabel III.1 (tidak bersifat wajib pada risiko kecil)"),
    row("I", "Kegiatan pengendalian risiko & perlengkapan APAR/lalu lintas kerja", "set", isSeparateSmkkActive ? 1 : 0, 240_000, idxB, "hlm. 243–244 (APAR & inspeksi keselamatan kerja)"),
  ];

  const total = items.reduce((sum, it) => sum + it.jumlah, 0);

  return {
    total,
    items,
    citation: SMKK_CITATION,
    excludedFromOverheadProfit: true,
    workerCount,
    durationMonths,
  };
}

/** Konversi 9 komponen SMKK ke baris AuditKomponen untuk konsistensi rekap biaya langsung BOQ. */
export function smkkToAuditRows(smkk: SmkkBreakdown, location: string): AuditKomponen[] {
  return smkk.items
    .filter((it) => it.jumlah > 0)
    .map((it) => ({
      kode: `SMKK.${it.kode}`,
      uraian: `SMKK ${it.kode} — ${it.uraian}`,
      jenis: it.kode === "E" ? "tenaga" : "bahan",
      satuan: it.satuan,
      koefisien: it.volume,
      waste: 0,
      harga: it.hargaSatuan,
      indeks: 1,
      tanggalBerlaku: "2026-12-02",
      sumber: SMKK_CITATION,
      sumberJenis: "asumsi",
      lokasi: location || "nasional",
      indeksTermasuk: true,
      subtotal: it.jumlah,
      specFactor: 1,
      directAmount: it.jumlah,
    }));
}
