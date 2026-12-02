import { indexForJenis } from "../data/config";
import type { AuditKomponen, BuildingModel, SmkkBreakdown, SmkkLineItem } from "../data/types";
import type { DerivedGeometry } from "../geometry/derived";

/**
 * Kutipan sumber regulasi resmi dalam repo:
 * SE 47/SE/Dk/2026 Lampiran III (`data/sources/se-47-2026/se-47-2026-10899.pdf`):
 * - hlm. 2: Minimal 9 (sembilan) komponen item biaya penerapan SMKK.
 * - hlm. 28: "Biaya Tidak Langsung yang terdiri atas Biaya Umum (Overhead) dan
 *   Keuntungan (Profit) tidak boleh disertakan dalam semua Mata Pembayaran Penerapan SMKK."
 * - hlm. 30–38: Rincian 9 komponen A–I beserta satuan, ketentuan dokumen RKK, APK/APD, P3K, & personel.
 */
export const SMKK_CITATION =
  "SE 47/SE/Dk/2026 Lampiran III hlm. 2, 28, 30–38 (data/sources/se-47-2026/se-47-2026-10899.pdf)";

/**
 * Hitung biaya penerapan SMKK (9 komponen A–I) secara deterministik untuk rumah tinggal 1–2 lantai (risiko kecil).
 * Catatan jujur: harga komponen memakai asumsi nasional diskalakan indeks wilayah (belum SSH SMKK terbit).
 * Item khusus proyek risiko sedang/besar (Ahli K3 Utama, jembatan sementara) bervolume 0.
 */
export function computeSmkk(
  model: BuildingModel,
  g: Pick<DerivedGeometry, "totalFloorArea">,
  location: string,
): SmkkBreakdown {
  const area = Math.max(18, g.totalFloorArea);
  const durationMonths = Math.max(2, Math.ceil(area / 18));
  const workerCount = Math.max(4, Math.min(18, Math.ceil(area / 10)));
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

  const items: SmkkLineItem[] = [
    row("A", "Penyiapan RKK, prosedur kerja & pelaporan K3", "set", 1, 250_000, idxB, "hlm. 30 (RKK & laporan bulanan)"),
    row("B", "Sosialisasi, induksi keselamatan & papan informasi K3", "set", 1, 220_000, idxB, "hlm. 31–32 (induksi, safety talk, papan info)"),
    row("C", "APD & APK pekerja (helm, rompi, sarung tangan, sepatu, pagar tepi)", "set pekerja", workerCount, 185_000, idxB, "hlm. 10–11, 33 (APD sesuai jumlah pekerja)"),
    row("D", "Asuransi perlindungan tenaga kerja konstruksi (BPJS JKK/JKM)", "org·bln", workerCount * durationMonths, 22_000, 1, "hlm. 13 (proteksi pekerja selama durasi proyek)"),
    row("E", "Personel keselamatan konstruksi / pengawas K3 paruh waktu", "OB", durationMonths, 450_000, idxT, "hlm. 34 (risiko kecil rumah tinggal; Ahli K3 Utama = 0)"),
    row("F", "Fasilitas sarana prasarana kesehatan & kotak P3K tipe A", "set", 1, 275_000, idxB, "hlm. 16, 18 (kotak P3K & cuci tangan)"),
    row("G", "Rambu peringatan, APAR ringan & barikade area galian", "set", model.floors > 1 ? 4 : 2, 115_000, idxB, "hlm. 35–36 (jembatan sementara = 0 untuk rumah tinggal)"),
    row("H", "Konsultasi dengan ahli K3 eksternal (tidak wajib rumah risiko kecil)", "kegiatan", 0, 0, 1, "hlm. 20 (risiko kecil rumah tinggal = 0)"),
    row("I", "Kegiatan pengendalian risiko & perlengkapan APAR/lalu lintas kerja", "set", 1, 240_000, idxB, "hlm. 37–38 (pembersihan bahaya kerja & inspeksi)"),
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
