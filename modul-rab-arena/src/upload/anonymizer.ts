/**
 * Anonimisasi PII & Zero-PII Gate (Fase U4 Bagian 1).
 *
 * Membersihkan seluruh kategori PII (U6), mengkasarkan lokasi ke tingkat
 * Kabupaten/Kota + Provinsi (berbasis BPS IKK 2025), serta menjalankan
 * pemindaian rekursif pasca-anonimisasi agar kandidat korpus dijamin bebas PII.
 *
 * Zero external runtime dependencies.
 */

import { DEFAULT_REGION_IKK } from "../data/priceDefaults";
import type { RegionIndexEntry } from "../data/types";
import { canonicalJsonStringify, sha256Hex } from "./sha256";
import type {
  AnonymizationResult,
  AnonymizedRabCandidate,
  AnonymizedRabItem,
  CorpusDocType,
  MappingResult,
  ParsedRabDocument,
  PiiCategory,
  PiiLeakFinding,
  RabDiffReport,
  RedactionSummary,
  UploadProjectParams,
} from "./types";

const DEFAULT_ANONYMIZED_AT = "2026-12-07T00:00:00.000Z";

interface ScrubRule {
  category: PiiCategory;
  replacement: string;
  severity: "low" | "medium" | "high";
  createRegex: () => RegExp;
}

const SCRUB_RULES: ScrubRule[] = [
  {
    category: "email",
    replacement: "[EMAIL_DIHAPUS]",
    severity: "high",
    createRegex: () => /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/gi,
  },
  {
    category: "url_internal",
    replacement: "[URL_DIHAPUS]",
    severity: "medium",
    createRegex: () => /https?:\/\/[^\s,;)"'<>]+|www\.[^\s,;)"'<>]+/gi,
  },
  {
    category: "url_internal",
    replacement: "[AKUN_DIHAPUS]",
    severity: "medium",
    createRegex: () => /(?<=^|[\s(:])@[a-zA-Z0-9_.]{3,40}\b/g,
  },
  {
    category: "rekening",
    replacement: "[REKENING_DIHAPUS]",
    severity: "high",
    createRegex: () =>
      /\b(?:Bank\s+[A-Za-z][A-Za-z0-9.&-]{1,20}(?:\s+Cab(?:ang)?\.?\s+[A-Za-z][A-Za-z'.-]+)?(?:\s+(?:No\.?\s*)?Rek(?:ening)?\s*[:#=-]?)?(?:\s+(?:(?:a\.?\s*n\.?|a\/n|atas\s+nama)\s+[A-Za-z'.-]+(?:\s+[A-Za-z'.-]+){0,5}|(?!Rp\b|No\b|Rek\b)[A-Za-z'.-]+(?:\s+(?!Rp\b|No\b|Rek\b)[A-Za-z'.-]+){0,3}))?(?:\s+(?:No\.?\s*)?Rek(?:ening)?)?\s*[:#=-]?\s*\d(?:[\s-]?\d){7,19}|(?:No\.?\s*)?Rek(?:ening)?(?:\.?\s*[:#=-]\s*|\.\s*|\s+)(?:Bank\s+[A-Za-z0-9.&-]+\s+)?(?:(?:a\.?\s*n\.?|a\/n|atas\s+nama)\s+[A-Za-z'.-]+(?:\s+[A-Za-z'.-]+){0,5}\s*[:#=-]?\s*)?\d(?:[\s-]?\d){7,19})\b/gi,
  },
  {
    category: "nik_npwp",
    replacement: "[IDENTITAS_DIHAPUS]",
    severity: "high",
    createRegex: () =>
      /\b\d{2}\.\d{3}\.\d{3}\.\d-\d{3}\.\d{3}\b|\b(?:NIK|NPWP|No\.?\s*(?:KTP|NIK|NPWP))\s*[:#=-]?\s*[\d.\-\s]{10,25}|\b\d{15,16}\b/gi,
  },
  {
    category: "telepon",
    replacement: "[TELEPON_DIHAPUS]",
    severity: "high",
    createRegex: () =>
      /(?:\b(?:Telp\.?|Telepon|No\.?\s*HP|HP|WA|WhatsApp|Fax|Faks|Hotline)\s*[:#=-]?\s*)?(?:(?:\(\s*(?:\+62|62)\s*\)[\s.-]?0?8|(?<!\d)\+62[\s.-]?0?8|(?<!\d)62[\s.-]?8)\d{1,3}[\s.-]?\d{3,4}[\s.-]?\d{2,5}\b|(?:\(\s*\+62\s*\)|(?<!\d)\+62)[\s.-]?(?:\(?\d{2,3}\)?[\s.-]?)\d{3,4}[\s.-]?\d{3,4}\b|\b08\d{1,2}[\s.-]?\d{3,4}[\s.-]?\d{3,5}\b|\(0\d{2,3}\)\s*\d{3,4}[\s.-]?\d{3,4}\b|\b0(?:2[124]|3[1-9]|4[1-9]|5[1-9]|6[1-9]|7[1-9]|9[1-9])\d?[\s-]\d{3,4}[\s-]?\d{3,4}\b)/gi,
  },
  {
    category: "kontrak",
    replacement: "[KONTRAK_DIHAPUS]",
    severity: "high",
    createRegex: () =>
      /\b(?:No\.?\s*(?:Kontrak|SPK|PO|Surat|BAST|BAP|Addendum|Dokumen)\s*[:#=-]?\s*[A-Z0-9][A-Z0-9./\-]{4,40})|\b(?:SPK|BAST|KONTRAK|ADDENDUM|INV|KWITANSI)[\/\-][A-Z0-9./\-]{3,40}\b|\b[A-Z0-9.\-]+\/[A-Z0-9.\-]+\/(?:I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)\/\d{4}\b/gi,
  },
  {
    category: "kop_ttd",
    replacement: "[KOP_TTD_DIHAPUS]",
    severity: "high",
    createRegex: () =>
      /\b(?:KOP\s*SURAT|TANDA\s*TANGAN|TTD|MATERAI(?:\s*10\.?000)?|CAP\s*PERUSAHAAN|STEMPEL\s*PERUSAHAAN|PARAF)\b[^\n;]*|\b(?:Mengetahui|Disetujui\s*(?:oleh)?|Diperiksa\s*(?:oleh)?|Dibuat\s*(?:oleh)?|Disusun\s*(?:oleh)?|Diajukan\s*(?:oleh)?|Hormat\s*(?:kami)?|Penanggung\s*Jawab|Direktur\s*(?:Utama)?)\s*(?:\/|:|,|-)+[^\n;]*/gi,
  },
  {
    category: "perusahaan",
    replacement: "[PERUSAHAAN_DIHAPUS]",
    severity: "high",
    createRegex: () =>
      /\b(?:P\.?T|C\.?V|U\.?D|Firma|KSO|Yayasan|Koperasi)(?:\.\s*|\s+)(?:[A-Z][A-Za-z0-9&'.\-]+(?:\s+(?:[A-Z][A-Za-z0-9&'.\-]+|Tbk|Persero)){0,6})(?:\s*,?\s*(?:Tbk|Persero))?|\b(?:p\.?t|c\.?v|u\.?d)(?:\.\s*|\s+)[a-z][a-z0-9&'.\-]+(?:\s+[a-z0-9&'.\-]+){0,4}\s+(?:konstruksi|sejahtera|jaya|mandiri|utama|prima|abadi|karya|bangun|graha|cipta|rekayasa|persero|tbk)\b/g,
  },
  {
    category: "nama_orang",
    replacement: "[NAMA_DIHAPUS]",
    severity: "high",
    createRegex: () =>
      /\b(?:Pemilik|Klien|Owner|Pemberi\s*Tugas|Kontraktor|Pelaksana|Konsultan|Perencana|Pengawas|Arsitek|Estimator|Penerima|Kepada\s*Yth\.?|Yth\.?)\s*[:=-]?\s*(?:(?:Pak\.?|Bapak\.?|Bpk\.?|Bp\.?|Ibu\.?|Sdr\.?|Sdri\.?|H\.|Hj\.|Ir\.|Dr\.|Prof\.|Drs\.|Dra\.|Eng\.)\s+)*[A-Z][A-Za-z'.-]+(?:\s+[A-Z][A-Za-z'.-]+){0,4}(?:,?\s*(?:S\.T\.?|S\.Ars\.?|M\.T\.?|M\.Ars\.?|S\.Kom\.?|S\.E\.?|S\.H\.?|M\.M\.?|IPM|IAI|Ph\.?D\.?))*|\b(?:Ir|Dr|Prof|Drs|Dra|Hj)\.\s+[A-Z][A-Za-z'.-]+(?:\s+[A-Z][A-Za-z'.-]+){0,4}(?:,?\s*(?:S\.T\.?|S\.Ars\.?|M\.T\.?|M\.Ars\.?|S\.Kom\.?|S\.E\.?|S\.H\.?|M\.M\.?|IPM|IAI|Ph\.?D\.?))*|\bH\.\s+(?!Beam\b)[A-Z][A-Za-z'.-]+(?:\s+[A-Z][A-Za-z'.-]+){0,4}(?:,?\s*(?:S\.T\.?|S\.Ars\.?|M\.T\.?|M\.Ars\.?|IPM|IAI))*|\b[A-Z][a-z'.-]+(?:\s+[A-Z][a-z'.-]+){1,3},?\s+(?:S\.T\.?|S\.Ars\.?|M\.T\.?|M\.Ars\.?|IPM|IAI)\b|\b(?:Pak|Bapak|Bpk|Ibu|Bp|Sdr|Sdri)(?:\.\s*|\s+)[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,4}(?:,?\s*(?:S\.T\.?|S\.Ars\.?|M\.T\.?|M\.Ars\.?|S\.Kom\.?|S\.E\.?|S\.H\.?|M\.M\.?|IPM|IAI|Ph\.?D\.?))*/g,
  },
  {
    category: "alamat_spesifik",
    replacement: "[ALAMAT_DIHAPUS]",
    severity: "high",
    createRegex: () =>
      /\b(?:Jl\.?|Jalan|Jln\.?|Gg\.?|Gang|Komp\.?|Komplek|Kompleks|Perum\.?|Perumahan|Cluster|Residence|Townhouse|Villa)\s+[A-Za-z0-9][A-Za-z0-9\s.'\-\/]{1,60}?(?=\s*(?:,|;|\n|\)|$|\b(?:RT|RW|Kel\.?|Kelurahan|Desa|Kec\.?|Kecamatan|Kab\.?|Kabupaten|Kota|Prov\.?|Provinsi)\b))|\b(?:Blok\s+[A-Z0-9][A-Z0-9\-\/]{0,10}|Kav(?:ling)?\.?\s*[A-Z0-9][A-Z0-9\-\/]{0,10})\b|\bRT\.?\s*\d{1,3}\s*(?:\/|\s+)?\s*RW\.?\s*\d{1,3}\b|\b(?:RT|RW)\.?\s*0?\d{1,3}\b|\b(?:Kel\.?|Kelurahan|Desa|Ds\.?|Kec\.?|Kecamatan)\s+[A-Za-z][A-Za-z\s.'\-]{1,35}?(?=\s*(?:,|;|\n|\)|$|\b(?:Kec\.?|Kecamatan|Kab\.?|Kabupaten|Kota|Prov\.?|Provinsi|\d{5})\b))|\bKode\s*Pos\s*[:#=-]?\s*\d{5}\b|(?<=\b(?:Kab\.?|Kabupaten|Kota|Kec\.?|Kecamatan|Kel\.?|Kelurahan|Desa|Ds\.?|Prov\.?|Provinsi|Alamat|Lokasi)\s+(?:[A-Za-z'.-]+(?:\s*,\s*|\s+)){0,4})(?<!\bRp\.?\s*|IDR\s*|@\s*)[1-9]\d{4}\b(?!\s*(?:\/|per\b|m[23²³]?|cm|mm|km|kg|gr|ton|liter|lt|bh|buah|unit|ls|titik|set|btg|batang|lbr|lembar|sak|zak|dus|box|pkt|paket|roll|meter|watt|va|kva|kwh|rpm|hari|bln|jam|org|oh)\b)/gi,
  },
  {
    category: "alamat_spesifik",
    replacement: "[ALAMAT_DIHAPUS]",
    severity: "high",
    createRegex: () =>
      /(?<=\[ALAMAT_DIHAPUS\](?:\s*,\s*|\s+)(?:[A-Za-z'.-]+(?:\s*,\s*|\s+)){0,4}|,\s*(?!(?:Harga|Biaya|Total|Subtotal|Jumlah|Nilai|Volume|Vol|Qty|Upah|Bahan|Material|Rp|IDR|Tarif|Ongkos|Diskon|PPN|PPh|Kapasitas|Daya|Berat|Panjang|Lebar|Tinggi|Luas|Ukuran|Tipe|Type|Seri|Kode|No|Nomor|Tahun)\b)[A-Z][A-Za-z'.-]+(?:\s+[A-Z][A-Za-z'.-]+){0,3},?\s+)(?<!\bRp\.?\s*|IDR\s*|@\s*)[1-9]\d{4}\b(?!\s*(?:\/|per\b|m[23²³]?|cm|mm|km|kg|gr|ton|liter|lt|bh|buah|unit|ls|titik|set|btg|batang|lbr|lembar|sak|zak|dus|box|pkt|paket|roll|meter|watt|va|kva|kwh|rpm|hari|bln|jam|org|oh)\b)/g,
  },
];

/* ============ Indeks Wilayah BPS IKK 2025 ============ */

interface IndexedRegion {
  entry: RegionIndexEntry;
  officialName: string;
  officialProvince: string;
  normalizedFull: string;
  normalizedNoAdm: string;
  baseName: string;
  kind: "kabupaten" | "kota";
}

function stripProvincePrefix(provinsi: string): string {
  return provinsi.replace(/^Provinsi\s+/i, "").trim();
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[.,;:/()\-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const REGION_INDEX: IndexedRegion[] = DEFAULT_REGION_IKK.filter(
  (r) => r.kodeWilayah.length > 2 && r.ikk > 0,
).map((entry) => {
  const officialName = entry.nama.trim();
  const officialProvince = stripProvincePrefix(entry.provinsi ?? "");
  const normalizedFull = normalizeText(officialName);
  const normalizedNoAdm = normalizedFull
    .replace(/\badministrasi\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const kind: "kabupaten" | "kota" = /^kota\b/i.test(officialName)
    ? "kota"
    : "kabupaten";
  const baseName = normalizedNoAdm
    .replace(/^(?:kabupaten|kota)\s+/, "")
    .trim();
  return {
    entry,
    officialName,
    officialProvince,
    normalizedFull,
    normalizedNoAdm,
    baseName,
    kind,
  };
});

const PROVINCE_NAMES: string[] = Array.from(
  new Set(REGION_INDEX.map((r) => r.officialProvince).filter(Boolean)),
);

const PROVINCE_ALIASES: Record<string, string> = {
  "dki jakarta": "Daerah Khusus Ibukota Jakarta",
  "dki": "Daerah Khusus Ibukota Jakarta",
  "jakarta": "Daerah Khusus Ibukota Jakarta",
  "daerah khusus ibukota jakarta": "Daerah Khusus Ibukota Jakarta",
  "diy": "Daerah Istimewa Yogyakarta",
  "di yogyakarta": "Daerah Istimewa Yogyakarta",
  "jogja": "Daerah Istimewa Yogyakarta",
  "jogjakarta": "Daerah Istimewa Yogyakarta",
  "yogyakarta": "Daerah Istimewa Yogyakarta",
  "daerah istimewa yogyakarta": "Daerah Istimewa Yogyakarta",
  "jabar": "Jawa Barat",
  "jateng": "Jawa Tengah",
  "jatim": "Jawa Timur",
  "sumut": "Sumatera Utara",
  "sumbar": "Sumatera Barat",
  "sumsel": "Sumatera Selatan",
  "sulut": "Sulawesi Utara",
  "sulteng": "Sulawesi Tengah",
  "sulsel": "Sulawesi Selatan",
  "sultra": "Sulawesi Tenggara",
  "sulbar": "Sulawesi Barat",
  "kalbar": "Kalimantan Barat",
  "kalteng": "Kalimantan Tengah",
  "kalsel": "Kalimantan Selatan",
  "kaltim": "Kalimantan Timur",
  "kaltara": "Kalimantan Utara",
  "kepri": "Kepulauan Riau",
  "babel": "Kepulauan Bangka Belitung",
  "bangka belitung": "Kepulauan Bangka Belitung",
  "ntb": "Nusa Tenggara Barat",
  "ntt": "Nusa Tenggara Timur",
  "malut": "Maluku Utara",
  "nad": "Aceh",
};

const CITY_ALIASES: Record<string, string> = {
  "solo": "kota surakarta",
  "jogja": "kota yogyakarta",
  "jogjakarta": "kota yogyakarta",
  "tangsel": "kota tangerang selatan",
  "jakarta": "kota administrasi jakarta pusat",
  "dki jakarta": "kota administrasi jakarta pusat",
  "jakarta selatan": "kota administrasi jakarta selatan",
  "jaksel": "kota administrasi jakarta selatan",
  "jakarta timur": "kota administrasi jakarta timur",
  "jaktim": "kota administrasi jakarta timur",
  "jakarta pusat": "kota administrasi jakarta pusat",
  "jakpus": "kota administrasi jakarta pusat",
  "jakarta barat": "kota administrasi jakarta barat",
  "jakbar": "kota administrasi jakarta barat",
  "jakarta utara": "kota administrasi jakarta utara",
  "jakut": "kota administrasi jakarta utara",
  "kepulauan seribu": "kabupaten administrasi kepulauan seribu",
};

function matchProvinceName(raw: string | undefined): string | null {
  if (!raw) return null;
  const cleaned = normalizeText(
    raw.replace(/\b(?:prov\.?|provinsi)\b/gi, " "),
  );
  if (!cleaned) return null;

  if (PROVINCE_ALIASES[cleaned]) {
    return PROVINCE_ALIASES[cleaned];
  }

  for (const prov of PROVINCE_NAMES) {
    const normProv = normalizeText(prov);
    if (cleaned === normProv || cleaned.includes(normProv)) {
      return prov;
    }
  }

  for (const [alias, target] of Object.entries(PROVINCE_ALIASES)) {
    const regex = new RegExp(`\\b${alias.replace(/\s+/g, "\\s+")}\\b`, "i");
    if (regex.test(cleaned)) {
      return target;
    }
  }
  return null;
}

function collectLocationRedactedFields(rawLocation: string): string[] {
  const checks: Array<[string, RegExp]> = [
    ["jalan", /\b(?:jl\.?|jalan|jln\.?|gg\.?|gang|lorong)\b/i],
    [
      "komplek_perumahan",
      /\b(?:komp\.?|komplek|kompleks|perum\.?|perumahan|cluster|residence|townhouse|villa|apartemen|ruko)\b/i,
    ],
    ["blok_kavling_nomor", /\b(?:blok|kav\.?|kavling|no\.?|nomor)\s*[a-z0-9]/i],
    ["rt_rw", /\b(?:rt|rw)\.?\s*\d{1,3}\b/i],
    [
      "kelurahan_desa",
      /\b(?:kel\.?|kelurahan|desa|ds\.?|kampung|kp\.?)\b/i,
    ],
    ["kecamatan", /\b(?:kec\.?|kecamatan|distrik)\b/i],
    ["kode_pos", /\b\d{5}\b/],
    ["nama_proyek", /\b(?:proyek|pembangunan|renovasi)\b/i],
  ];

  const found: string[] = [];
  for (const [label, pattern] of checks) {
    if (pattern.test(rawLocation)) {
      found.push(label);
    }
  }
  return found;
}

function stripDetailedLocationSegments(rawLocation: string): string[] {
  const segments = rawLocation
    .split(/[,;\n|]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const detailedSegmentStart =
    /^(?:jl\.?|jalan|jln\.?|gg\.?|gang|lorong|komp\.?|komplek|kompleks|perum\.?|perumahan|cluster|residence|townhouse|villa|apartemen|ruko|blok|kav\.?|kavling|no\.?|nomor|rt\.?\s*\d|rw\.?\s*\d|kel\.?|kelurahan|desa|ds\.?|kec\.?|kecamatan|distrik|proyek|pembangunan|renovasi|kode\s*pos)\b/i;

  const kept: string[] = [];
  for (const seg of segments) {
    if (detailedSegmentStart.test(seg)) {
      continue;
    }
    const cleaned = seg
      .replace(/\bRT\.?\s*\d{1,3}(?:\s*\/\s*RW\.?\s*\d{1,3})?\b/gi, " ")
      .replace(/\bRW\.?\s*\d{1,3}\b/gi, " ")
      .replace(/\bBlok\s+[A-Z0-9-]+\b/gi, " ")
      .replace(/\bKav(?:ling)?\.?\s*[A-Z0-9-]+\b/gi, " ")
      .replace(/\bNo\.?\s*\d+[A-Z]?\b/gi, " ")
      .replace(/\bKode\s*Pos\s*[:#=-]?\s*\d{5}\b/gi, " ")
      .replace(/\b\d{5}\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (cleaned) {
      kept.push(cleaned);
    }
  }
  return kept;
}

function normalizeLocationSegment(seg: string): string {
  return normalizeText(seg)
    .replace(/\bkab\b/g, "kabupaten")
    .replace(/\bkotamadya\b|\bkodya\b|\bkota adm\b|\bkota administrasi\b/g, "kota")
    .replace(/\bprov\b/g, "provinsi")
    .replace(/\s+/g, " ")
    .trim();
}

function findRegionMatchInSegment(
  normSeg: string,
  provinceHint: string | null,
): IndexedRegion | null {
  if (!normSeg) return null;

  if (CITY_ALIASES[normSeg]) {
    const target = CITY_ALIASES[normSeg];
    const hit = REGION_INDEX.find((r) => r.normalizedFull === target);
    if (hit) return hit;
  }

  // Filter pool by province hint if available and matches exist
  const pool = provinceHint
    ? REGION_INDEX.filter((r) => r.officialProvince === provinceHint)
    : REGION_INDEX;
  const searchPools = pool.length > 0 && pool.length < REGION_INDEX.length
    ? [pool, REGION_INDEX]
    : [REGION_INDEX];

  for (const currentPool of searchPools) {
    // 1. Exact match on full/no-adm name
    const exact = currentPool.find(
      (r) => r.normalizedFull === normSeg || r.normalizedNoAdm === normSeg,
    );
    if (exact) return exact;

    // 2. Prefix-qualified match (kabupaten X / kota X)
    const prefixMatch = /^(kabupaten|kota)\s+(.+)$/.exec(normSeg);
    if (prefixMatch) {
      const kind = prefixMatch[1] as "kabupaten" | "kota";
      const base = prefixMatch[2].trim();
      const hit = currentPool.find(
        (r) => r.kind === kind && r.baseName === base,
      );
      if (hit) return hit;
    }

    // 3. Substring match with explicit kabupaten/kota prefix (longest base wins)
    const explicitCandidates = currentPool
      .filter((r) => {
        const pattern = new RegExp(
          `\\b${r.kind}\\s+${r.baseName.replace(/\s+/g, "\\s+")}\\b`,
        );
        return pattern.test(normSeg);
      })
      .sort((a, b) => b.baseName.length - a.baseName.length);
    if (explicitCandidates.length > 0) {
      return explicitCandidates[0];
    }

    // 4. Bare baseName match (prefer Kota over Kabupaten if ambiguous)
    const bareExact = currentPool
      .filter((r) => r.baseName === normSeg)
      .sort((a, b) => (a.kind === "kota" ? -1 : 1) - (b.kind === "kota" ? -1 : 1));
    if (bareExact.length > 0) {
      return bareExact[0];
    }

    // 5. Longest word-boundary match for baseName or city aliases inside segment
    const aliasHits = Object.entries(CITY_ALIASES)
      .filter(([alias]) => {
        const re = new RegExp(`\\b${alias.replace(/\s+/g, "\\s+")}\\b`);
        return re.test(normSeg);
      })
      .sort((a, b) => b[0].length - a[0].length);
    for (const [, target] of aliasHits) {
      const hit = currentPool.find((r) => r.normalizedFull === target);
      if (hit) return hit;
    }

    const baseCandidates = currentPool
      .filter((r) => {
        const re = new RegExp(`\\b${r.baseName.replace(/\s+/g, "\\s+")}\\b`);
        return re.test(normSeg);
      })
      .sort((a, b) => {
        if (b.baseName.length !== a.baseName.length) {
          return b.baseName.length - a.baseName.length;
        }
        return (a.kind === "kota" ? -1 : 1) - (b.kind === "kota" ? -1 : 1);
      });
    if (baseCandidates.length > 0) {
      return baseCandidates[0];
    }
  }

  return null;
}

/**
 * Mengkasarkan lokasi mentah (jalan, komplek, RT/RW, kelurahan, kecamatan, kode pos, nama proyek)
 * menjadi HANYA tingkat Kabupaten/Kota + Provinsi resmi Indonesia.
 */
export function coarsenLocationToKabKota(
  rawLocation: string,
  rawProvince?: string,
): { lokasiKabKota: string; provinsi: string; redactedFields: string[] } {
  const input = (rawLocation ?? "").trim();
  const redactedFields = collectLocationRedactedFields(input);
  const keptSegments = stripDetailedLocationSegments(input);

  // Detect province from rawProvince or rightmost segments
  let provinceHint = matchProvinceName(rawProvince);
  if (!provinceHint) {
    for (let i = keptSegments.length - 1; i >= 0; i--) {
      const p = matchProvinceName(keptSegments[i]);
      if (p) {
        provinceHint = p;
        break;
      }
    }
  }
  if (!provinceHint) {
    provinceHint = matchProvinceName(input);
  }

  // Search rightmost segments first (Indonesian addresses end with Kab/Kota, Provinsi).
  // Pass 1: skip segments that are purely province names/aliases so "Jakarta Selatan, DKI Jakarta"
  // matches "Jakarta Selatan" instead of falling back to "DKI Jakarta" -> Jakarta Pusat.
  let matchedRegion: IndexedRegion | null = null;
  for (let i = keptSegments.length - 1; i >= 0; i--) {
    const normSeg = normalizeLocationSegment(keptSegments[i]);
    const isPureProvinceSegment =
      Boolean(PROVINCE_ALIASES[normSeg]) ||
      PROVINCE_NAMES.some((p) => normalizeText(p) === normSeg);
    if (isPureProvinceSegment) {
      continue;
    }
    const candidate = findRegionMatchInSegment(normSeg, provinceHint);
    if (candidate) {
      matchedRegion = candidate;
      break;
    }
  }

  // Pass 2: if no specific Kab/Kota matched, allow province-level city fallback (e.g. "DKI Jakarta" / "DIY")
  if (!matchedRegion) {
    for (let i = keptSegments.length - 1; i >= 0; i--) {
      const normSeg = normalizeLocationSegment(keptSegments[i]);
      const candidate = findRegionMatchInSegment(normSeg, provinceHint);
      if (candidate) {
        matchedRegion = candidate;
        break;
      }
    }
  }

  // Fallback: check concatenated kept segments (excluding detailed segments)
  if (!matchedRegion && keptSegments.length > 0) {
    const joined = normalizeLocationSegment(keptSegments.join(" "));
    matchedRegion = findRegionMatchInSegment(joined, provinceHint);
  }

  if (matchedRegion) {
    return {
      lokasiKabKota: matchedRegion.officialName,
      provinsi: matchedRegion.officialProvince || provinceHint || "Tidak Diketahui",
      redactedFields,
    };
  }

  return {
    lokasiKabKota: "Kabupaten/Kota Tidak Diketahui",
    provinsi: provinceHint ?? "Tidak Diketahui",
    redactedFields,
  };
}

/* ============ Text Scrubber & Recursive PII Leak Detector ============ */

/**
 * Membersihkan seluruh kategori PII dari teks bebas.
 */
export function scrubPiiText(text: string): {
  sanitized: string;
  redactions: { category: string; matchedSample: string }[];
} {
  if (!text) {
    return { sanitized: "", redactions: [] };
  }

  let current = text;
  const redactions: { category: string; matchedSample: string }[] = [];

  for (const rule of SCRUB_RULES) {
    const regex = rule.createRegex();
    current = current.replace(regex, (match) => {
      const trimmed = match.trim();
      if (!trimmed) return match;
      redactions.push({
        category: rule.category,
        matchedSample: trimmed,
      });
      return rule.replacement;
    });
  }

  const sanitized = current
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,;.)])/g, "$1")
    .trim();

  return { sanitized, redactions };
}

function stripRedactionPlaceholders(text: string): string {
  return text.replace(/\[[A-Z0-9_]+_DIHAPUS\]/g, " ");
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

interface IndependentLeakRule {
  category: PiiCategory;
  severity: "low" | "medium" | "high";
  createRegex: () => RegExp;
}

const INDEPENDENT_LEAK_RULES: IndependentLeakRule[] = [
  {
    category: "email",
    severity: "high",
    createRegex: () =>
      /[a-zA-Z0-9._%+-]+\s*(?:@|\[at\]|\(at\))\s*[a-zA-Z0-9.-]+\s*(?:\.|\[dot\]|\(dot\))\s*[a-zA-Z]{2,}/gi,
  },
  {
    category: "telepon",
    severity: "high",
    createRegex: () =>
      /(?:(?:\(\s*(?:\+62|62)\s*\)|(?<!\d)(?:\+62|62))[\s./-]?0?8[\d\s./-]{6,14}\d|\b08\d[\d\s./-]{6,13}\d\b|\b(?:Telp\.?|Telepon|No\.?\s*HP|HP|WA|WhatsApp|Fax|Faks|Hotline)\s*[:#=-]?\s*(?:\(\s*(?:\+62|62|0\d{2,3})\s*\)|[+\d])[\d()\s./-]{6,16}\d\b)/gi,
  },
  {
    category: "nik_npwp",
    severity: "high",
    createRegex: () =>
      /\b\d{15,16}\b|\b\d{2}[.\s-]\d{3}[.\s-]\d{3}[.\s-]\d[.\s-]\d{3}[.\s-]\d{3}\b|\b(?:NIK|NPWP|No\.?\s*(?:KTP|NIK|NPWP))\s*[:#=-]?\s*[\d.\-\s]{10,25}/gi,
  },
  {
    category: "rekening",
    severity: "high",
    createRegex: () =>
      /\b(?:Bank\s+[A-Za-z][A-Za-z0-9.&-]{1,20}|(?:No\.?\s*)?Rek(?:ening)?|Virtual\s+Account|No\.?\s*VA)\b[^.\n;]{0,60}?\d(?:[\s-]?\d){7,19}\b/gi,
  },
  {
    category: "alamat_spesifik",
    severity: "high",
    createRegex: () =>
      /(?<=\b(?:Jl\.?|Jln\.?|Gg\.?|Komp\.?|Komplek|Kompleks|Perum\.?|Perumahan|Kel\.?|Kelurahan|Desa|Ds\.?|Kec\.?|Kecamatan|Kab\.?|Kabupaten|Kota|Prov\.?|Provinsi|Kode\s*Pos|Alamat|Lokasi)\b[^.\n;]{0,60}?)(?<!\bRp\.?\s*|IDR\s*|@\s*)\b[1-9]\d{4}\b(?!\s*(?:\/|per\b|m[23²³]?|cm|mm|km|kg|gr|ton|liter|lt|bh|buah|unit|ls|titik|set|btg|batang|lbr|lembar|sak|zak|dus|box|pkt|paket|roll|meter|watt|va|kva|kwh|rpm|hari|bln|jam|org|oh)\b)/gi,
  },
];

function scanStringForLeaks(
  rawText: string,
  fieldPath: string,
  explicitForbiddenTerms: string[],
  findings: PiiLeakFinding[],
): void {
  const cleaned = stripRedactionPlaceholders(rawText);
  if (!cleaned.trim()) return;

  const seenFindings = new Set<string>();
  const pushFinding = (
    category: PiiCategory,
    sample: string,
    severity: "low" | "medium" | "high",
  ): void => {
    const dedupeKey = `${category}::${sample.toLowerCase()}`;
    if (seenFindings.has(dedupeKey)) return;
    seenFindings.add(dedupeKey);
    findings.push({
      id: `leak_${findings.length + 1}`,
      field: fieldPath,
      category,
      matchedSample: sample,
      action: "flagged_manual",
      severity,
    });
  };

  for (const rule of SCRUB_RULES) {
    const regex = rule.createRegex();
    let m: RegExpExecArray | null;
    while ((m = regex.exec(cleaned)) !== null) {
      const sample = m[0].trim();
      if (!sample) continue;
      pushFinding(rule.category, sample, rule.severity);
      if (!regex.global) break;
    }
  }

  for (const rule of INDEPENDENT_LEAK_RULES) {
    const regex = rule.createRegex();
    let m: RegExpExecArray | null;
    while ((m = regex.exec(cleaned)) !== null) {
      const sample = m[0].trim();
      if (!sample) continue;
      pushFinding(rule.category, sample, rule.severity);
      if (!regex.global) break;
    }
  }

  for (const term of explicitForbiddenTerms) {
    const trimmed = term.trim();
    if (trimmed.length < 3) continue;
    const re = new RegExp(`(?<![a-z0-9])${escapeRegExp(trimmed)}(?![a-z0-9])`, "i");
    const match = re.exec(cleaned);
    if (match) {
      pushFinding("forbidden_term", match[0], "high");
    }
  }
}

/**
 * Memindai rekursif seluruh string di dalam objek/JSON kandidat untuk memastikan 0 PII tersisa.
 */
export function detectPiiLeaks(
  value: unknown,
  contextPath = "candidate",
  options?: { explicitForbiddenTerms?: string[] },
): PiiLeakFinding[] {
  const findings: PiiLeakFinding[] = [];
  const seen = new WeakSet<object>();
  const forbidden = options?.explicitForbiddenTerms ?? [];

  function walk(node: unknown, path: string): void {
    if (node === null || node === undefined) return;
    if (typeof node === "string") {
      scanStringForLeaks(node, path, forbidden, findings);
      return;
    }
    if (typeof node === "number" || typeof node === "boolean") {
      return;
    }
    if (Array.isArray(node)) {
      if (seen.has(node)) return;
      seen.add(node);
      for (let i = 0; i < node.length; i++) {
        walk(node[i], `${path}[${i}]`);
      }
      return;
    }
    if (typeof node === "object") {
      const obj = node as Record<string, unknown>;
      if (seen.has(obj)) return;
      seen.add(obj);
      for (const key of Object.keys(obj)) {
        walk(obj[key], `${path}.${key}`);
      }
    }
  }

  walk(value, contextPath);
  return findings;
}

/* ============ Helper Anonimisasi Kandidat RAB ============ */

const GENERIC_NON_FORBIDDEN_WORDS = new Set([
  "rab",
  "rap",
  "boq",
  "ahsp",
  "rekap",
  "rekapitulasi",
  "bill",
  "quantity",
  "proyek",
  "project",
  "rumah",
  "tinggal",
  "hunian",
  "bangunan",
  "gedung",
  "ruko",
  "kantor",
  "toko",
  "gudang",
  "villa",
  "vila",
  "lantai",
  "tingkat",
  "pekerjaan",
  "kerja",
  "paket",
  "tahap",
  "fase",
  "tahun",
  "tipe",
  "type",
  "model",
  "gaya",
  "baru",
  "lama",
  "utama",
  "tambahan",
  "renovasi",
  "pembangunan",
  "perbaikan",
  "peningkatan",
  "perluasan",
  "perencanaan",
  "pelaksanaan",
  "desain",
  "design",
  "eksterior",
  "interior",
  "lansekap",
  "landscape",
  "minimalis",
  "modern",
  "klasik",
  "tropis",
  "pondasi",
  "sloof",
  "kolom",
  "balok",
  "plat",
  "pelat",
  "tangga",
  "struktur",
  "arsitektur",
  "finishing",
  "dinding",
  "bata",
  "hebel",
  "plester",
  "acian",
  "pengecatan",
  "atap",
  "rangka",
  "genteng",
  "pelana",
  "limasan",
  "datar",
  "plafon",
  "gypsum",
  "keramik",
  "granit",
  "marmer",
  "pintu",
  "jendela",
  "kusen",
  "kaca",
  "aluminium",
  "kayu",
  "beton",
  "bertulang",
  "besi",
  "baja",
  "ringan",
  "pipa",
  "plumbing",
  "listrik",
  "elektrikal",
  "mekanikal",
  "sanitair",
  "sanitasi",
  "instalasi",
  "drainase",
  "saluran",
  "persiapan",
  "galian",
  "urugan",
  "pasangan",
  "pengecoran",
  "bekisting",
  "pembesian",
  "pagar",
  "kanopi",
  "teras",
  "balkon",
  "garasi",
  "carport",
  "taman",
  "dapur",
  "kamar",
  "mandi",
  "tidur",
  "tamu",
  "ruang",
  "area",
  "zona",
  "unit",
  "blok",
  "kavling",
  "data",
  "upload",
  "unggahan",
  "file",
  "dokumen",
  "lampiran",
  "versi",
  "revisi",
  "final",
  "draft",
  "draf",
  "update",
  "sheet",
  "tabel",
  "csv",
  "xlsx",
  "xls",
  "pdf",
  "json",
  "estimasi",
  "realisasi",
  "kontrak",
  "penawaran",
  "standar",
  "sederhana",
  "menengah",
  "mewah",
  "ekonomis",
  "premium",
  "untuk",
  "dari",
  "pada",
  "dengan",
  "yang",
  "atau",
  "dalam",
  "luar",
  "atas",
  "bawah",
  "depan",
  "belakang",
  "samping",
  "tengah",
  "kiri",
  "kanan",
  "timur",
  "barat",
  "utara",
  "selatan",
  "pusat",
  "kota",
  "kabupaten",
  "kecamatan",
  "kelurahan",
  "desa",
  "provinsi",
  "indonesia",
  "luas",
  "panjang",
  "lebar",
  "tinggi",
  "tebal",
  "ukuran",
  "meter",
  "harga",
  "satuan",
  "volume",
  "jumlah",
  "total",
  "biaya",
  "contoh",
  "sampel",
  "sample",
  "test",
]);

const HONORIFIC_WORDS = new Set([
  "pak",
  "bapak",
  "bpk",
  "bp",
  "ibu",
  "sdr",
  "sdri",
  "ir",
  "dr",
  "prof",
  "drs",
  "dra",
  "hj",
  "eng",
]);

const REGION_SINGLE_WORDS: Set<string> = (() => {
  const words = new Set<string>();
  for (const r of REGION_INDEX) {
    for (const w of r.baseName.split(/\s+/)) {
      if (w.length >= 3) words.add(w);
    }
  }
  for (const p of PROVINCE_NAMES) {
    for (const w of normalizeText(p).split(/\s+/)) {
      if (w.length >= 3) words.add(w);
    }
  }
  return words;
})();

function isNumericOrTechCode(token: string): boolean {
  return /^(?:\d+|\d+[a-z]{1,3}|[a-z]{1,2}\d+)$/i.test(token);
}

function isGenericForbiddenCandidate(token: string): boolean {
  const lower = token.toLowerCase();
  return (
    GENERIC_NON_FORBIDDEN_WORDS.has(lower) ||
    HONORIFIC_WORDS.has(lower) ||
    REGION_SINGLE_WORDS.has(lower)
  );
}

function addTokensAndBigrams(raw: string, terms: Set<string>): void {
  const tokens = raw
    .split(/[^A-Za-z0-9']+/)
    .map((t) => t.trim())
    .filter(Boolean);

  for (const token of tokens) {
    if (token.length < 4) continue;
    if (isNumericOrTechCode(token)) continue;
    if (isGenericForbiddenCandidate(token)) continue;
    terms.add(token);
  }

  for (let i = 0; i < tokens.length - 1; i++) {
    const t1 = tokens[i];
    const t2 = tokens[i + 1];
    if (t1.length < 2 || t2.length < 2) continue;
    if (isNumericOrTechCode(t1) || isNumericOrTechCode(t2)) continue;
    const t1Lower = t1.toLowerCase();
    const t2Lower = t2.toLowerCase();
    const t2IsTargetName =
      !GENERIC_NON_FORBIDDEN_WORDS.has(t2Lower) && !HONORIFIC_WORDS.has(t2Lower);
    const t1IsNonGeneric = !isGenericForbiddenCandidate(t1);
    const t1IsHonorificWithName = HONORIFIC_WORDS.has(t1Lower) && t2IsTargetName;
    if (!t1IsNonGeneric && !t1IsHonorificWithName && !t2IsTargetName) continue;
    if (HONORIFIC_WORDS.has(t2Lower) && !t1IsNonGeneric) continue;
    const bigram = `${t1} ${t2}`;
    if (bigram.length >= 6) {
      terms.add(bigram);
    }
  }
}

export function extractForbiddenTerms(input: {
  fileName?: string;
  projectParams: UploadProjectParams;
  parsed: ParsedRabDocument;
  explicitForbiddenTerms?: string[];
}): string[] {
  const terms = new Set<string>(input.explicitForbiddenTerms ?? []);

  if (input.projectParams.projectName) {
    const cleanProj = input.projectParams.projectName.trim();
    if (cleanProj.length >= 4) {
      terms.add(cleanProj);
      addTokensAndBigrams(cleanProj, terms);
    }
  }

  if (input.fileName) {
    const stem = input.fileName.replace(/\.[a-z0-9]{2,5}$/i, "").trim();
    if (stem.length >= 6 && !GENERIC_NON_FORBIDDEN_WORDS.has(stem.toLowerCase())) {
      terms.add(stem);
    }
    if (stem.length >= 4) {
      addTokensAndBigrams(stem, terms);
    }
  }

  const meta = input.parsed.metadata ?? {};
  const sensitiveMetaKeys =
    /(?:owner|pemilik|klien|client|kontraktor|contractor|konsultan|consultant|alamat|address|telepon|telp|hp|wa|email|npwp|nik|kontrak|spk|po|bast|perusahaan|company|ttd|penandatangan|project_name|nama_proyek)/i;
  const tokenizeMetaKeys =
    /(?:owner|pemilik|klien|client|kontraktor|contractor|konsultan|consultant|perusahaan|company|ttd|penandatangan|project_name|nama_proyek)/i;
  for (const [k, v] of Object.entries(meta)) {
    if (sensitiveMetaKeys.test(k) && typeof v === "string" && v.trim().length >= 4) {
      const trimmed = v.trim();
      terms.add(trimmed);
      if (tokenizeMetaKeys.test(k)) {
        addTokensAndBigrams(trimmed, terms);
      }
    }
  }

  return Array.from(terms);
}

function scrubForbiddenTerms(text: string, terms: string[]): {
  text: string;
  matchedTerms: string[];
} {
  let current = text;
  const matchedTerms: string[] = [];
  const sortedTerms = [...terms].sort((a, b) => b.length - a.length);
  for (const term of sortedTerms) {
    const trimmed = term.trim();
    if (trimmed.length < 4) continue;
    if (GENERIC_NON_FORBIDDEN_WORDS.has(trimmed.toLowerCase())) continue;
    const re = new RegExp(`(?<![a-z0-9])${escapeRegExp(trimmed)}(?![a-z0-9])`, "gi");
    if (re.test(current)) {
      current = current.replace(re, (m) => {
        matchedTerms.push(m);
        return "[PROYEK_DIHAPUS]";
      });
    }
  }
  return { text: current.replace(/\s{2,}/g, " ").trim(), matchedTerms };
}

function computeAreaBand(areaM2: number): string {
  if (!Number.isFinite(areaM2) || areaM2 <= 0) return "tidak_diketahui";
  if (areaM2 < 60) return "<60";
  if (areaM2 < 100) return "60-100";
  if (areaM2 < 180) return "100-180";
  if (areaM2 <= 300) return "180-300";
  return ">300";
}

function appendFindings(
  target: PiiLeakFinding[],
  field: string,
  redactions: { category: string; matchedSample: string }[],
  rowIndex?: number,
): void {
  for (const r of redactions) {
    target.push({
      id: `red_${target.length + 1}`,
      field,
      rowIndex,
      category: (r.category as PiiCategory) || "lainnya",
      matchedSample: r.matchedSample,
      action: "redacted",
      severity: "high",
    });
  }
}

/**
 * Mengubah hasil parsing + pemetaan + parameter proyek menjadi kandidat korpus
 * teranonimisasi (hanya data teknis + lokasi Kab/Kota) dan memverifikasi Zero-PII Gate.
 */
export function anonymizeRabUpload(input: {
  caseId: string;
  fileName?: string;
  parsed: ParsedRabDocument;
  mapping: MappingResult;
  projectParams: UploadProjectParams;
  report?: RabDiffReport;
  docType?: CorpusDocType;
  generatedAt?: string;
  explicitForbiddenTerms?: string[];
}): AnonymizationResult {
  const findings: PiiLeakFinding[] = [];
  const forbiddenTerms = extractForbiddenTerms(input);

  // 1. Kasarkan lokasi ke tingkat Kab/Kota + Provinsi
  const rawProvince =
    input.parsed.metadata?.provinsi ??
    input.parsed.metadata?.province ??
    undefined;
  const locationResult = coarsenLocationToKabKota(
    input.projectParams.location,
    rawProvince,
  );
  if (locationResult.redactedFields.length > 0) {
    findings.push({
      id: `red_${findings.length + 1}`,
      field: "projectParams.location",
      category: "alamat_spesifik",
      matchedSample: locationResult.redactedFields.join(","),
      action: "redacted",
      replacement: `${locationResult.lokasiKabKota}, ${locationResult.provinsi}`,
      severity: "high",
    });
  }

  // 2. Catat PII yang terbuang dari metadata, header, catatan, dan footer (tidak masuk candidate)
  if (input.projectParams.projectName) {
    const res = scrubPiiText(input.projectParams.projectName);
    appendFindings(findings, "projectParams.projectName", res.redactions);
    if (res.redactions.length === 0) {
      findings.push({
        id: `red_${findings.length + 1}`,
        field: "projectParams.projectName",
        category: "lainnya",
        matchedSample: input.projectParams.projectName,
        action: "redacted",
        replacement: "[DIHAPUS_DARI_KANDIDAT]",
        severity: "medium",
      });
    }
  }
  if (input.projectParams.notes) {
    const res = scrubPiiText(input.projectParams.notes);
    appendFindings(findings, "projectParams.notes", res.redactions);
  }
  if (input.parsed.metadata) {
    for (const [k, v] of Object.entries(input.parsed.metadata)) {
      const res = scrubPiiText(v);
      appendFindings(findings, `parsed.metadata.${k}`, res.redactions);
    }
  }
  for (const row of input.parsed.rows) {
    if (row.kind !== "item") {
      const res = scrubPiiText(row.uraian);
      appendFindings(findings, `parsed.rows[${row.rowIndex}]`, res.redactions, row.rowIndex);
    }
  }

  // 3. Sanitasi baris item teknis saja
  const sourceItemRows =
    input.mapping.rows.length > 0
      ? input.mapping.rows.filter((r) => r.sourceRow.kind === "item")
      : [];

  const anonymizedItems: AnonymizedRabItem[] = [];
  const rekapPaket: Record<string, number> = {};

  for (const mappedRow of sourceItemRows) {
    const sr = mappedRow.sourceRow;
    const rawUraian = sr.uraian || mappedRow.matchedUraian || "";
    const scrubbed = scrubPiiText(rawUraian);
    appendFindings(
      findings,
      `items[${sr.rowIndex}].uraian`,
      scrubbed.redactions,
      sr.rowIndex,
    );

    const termCleaned = scrubForbiddenTerms(scrubbed.sanitized, forbiddenTerms);
    for (const mt of termCleaned.matchedTerms) {
      findings.push({
        id: `red_${findings.length + 1}`,
        field: `items[${sr.rowIndex}].uraian`,
        rowIndex: sr.rowIndex,
        category: "forbidden_term",
        matchedSample: mt,
        action: "redacted",
        replacement: "[PROYEK_DIHAPUS]",
        severity: "high",
      });
    }

    const paket = mappedRow.paket ?? sr.paketHint ?? "lainnya";
    const satuan = (mappedRow.matchedSatuan ?? sr.satuan ?? "ls").trim() || "ls";
    const volume =
      typeof sr.volume === "number" && Number.isFinite(sr.volume) ? sr.volume : 0;
    const unitPrice =
      typeof sr.hargaSatuan === "number" && Number.isFinite(sr.hargaSatuan)
        ? sr.hargaSatuan
        : 0;
    const amount =
      typeof sr.jumlah === "number" && Number.isFinite(sr.jumlah)
        ? sr.jumlah
        : Math.round(volume * unitPrice);

    anonymizedItems.push({
      workItemId: mappedRow.workItemId,
      paket,
      uraianRedacted: termCleaned.text || mappedRow.matchedUraian || "Item pekerjaan",
      satuan,
      volume,
      unitPrice,
      amount,
      confidenceBand: mappedRow.band,
    });

    rekapPaket[paket] = (rekapPaket[paket] ?? 0) + amount;
  }

  const itemsSum = anonymizedItems.reduce((sum, item) => sum + item.amount, 0);
  const totalRab =
    input.report?.uploadedGrandTotal ??
    input.parsed.declaredGrandTotal ??
    input.parsed.declaredSubtotal ??
    (input.parsed.computedItemsSum > 0 ? input.parsed.computedItemsSum : itemsSum);

  const areaM2 = input.projectParams.area;
  const perM2 = areaM2 > 0 ? Math.round(totalRab / areaM2) : 0;
  const year = input.projectParams.year ?? 2026;
  const docType: CorpusDocType =
    input.docType ??
    input.projectParams.docType ??
    input.parsed.docType ??
    "rab_perencanaan";
  const anonymizedAt =
    input.generatedAt ?? input.parsed.parsedAt ?? DEFAULT_ANONYMIZED_AT;

  const contentFingerprint = sha256Hex(
    canonicalJsonStringify({
      docType,
      lokasiKabKota: locationResult.lokasiKabKota,
      provinsi: locationResult.provinsi,
      areaM2,
      floors: input.projectParams.floors,
      finishing: input.projectParams.finishing,
      year,
      totalRab,
      items: anonymizedItems.map((i) => ({
        workItemId: i.workItemId,
        paket: i.paket,
        satuan: i.satuan,
        volume: i.volume,
        unitPrice: i.unitPrice,
        amount: i.amount,
      })),
    }),
  );

  const candidateCore = {
    caseId: input.caseId,
    contentFingerprint,
    sourceFileSha256: input.parsed.fileSha256,
    docType,
    lokasiKabKota: locationResult.lokasiKabKota,
    provinsi: locationResult.provinsi,
    regionProvince: locationResult.provinsi,
    regionCity: locationResult.lokasiKabKota,
    areaBand: computeAreaBand(areaM2),
    luasBangunanM2: areaM2,
    areaM2,
    floors: input.projectParams.floors,
    finishing: input.projectParams.finishing,
    ...(input.projectParams.roofType
      ? { roofType: input.projectParams.roofType }
      : {}),
    ...(input.projectParams.foundation
      ? { foundation: input.projectParams.foundation }
      : {}),
    ...(input.projectParams.soil ? { soil: input.projectParams.soil } : {}),
    ...(input.projectParams.siteScope
      ? { siteScope: input.projectParams.siteScope }
      : {}),
    year,
    totalRab,
    totalAmount: totalRab,
    perM2,
    rekapPaket,
    perPaket: rekapPaket,
    items: anonymizedItems,
    mappingCoverageByValue: input.mapping.metrics.coverageByValue,
    arithmeticIssueCount: input.report?.arithmeticIssues.length ?? 0,
    anonymizedAt,
  };

  const candidateHash = sha256Hex(canonicalJsonStringify(candidateCore));
  const candidate: AnonymizedRabCandidate = {
    candidateHash,
    ...candidateCore,
  };

  // 4. Zero-PII Gate rekursif pada objek kandidat final
  const leakCheck = detectPiiLeaks(candidate, "candidate", {
    explicitForbiddenTerms: forbiddenTerms,
  });

  const byCategory: Record<string, number> = {};
  for (const f of findings) {
    byCategory[f.category] = (byCategory[f.category] ?? 0) + 1;
  }

  const redactionSummary: RedactionSummary = {
    totalRedacted: findings.length,
    byCategory,
    redactedLocationFields: locationResult.redactedFields,
  };

  const unresolvedHighRiskCount = leakCheck.filter(
    (l) => l.severity === "high",
  ).length;
  const passedZeroPiiGate = leakCheck.length === 0;

  return {
    candidate,
    findings,
    redactionSummary,
    leakCheck,
    redactedCount: findings.length,
    unresolvedHighRiskCount,
    passedZeroPiiGate,
    summary: passedZeroPiiGate
      ? `Anonimisasi berhasil (${findings.length} elemen PII/lokasi rinci dihapus, 0 kebocoran tersisa di kandidat).`
      : `Peringatan Zero-PII Gate: masih terdeteksi ${leakCheck.length} potensi PII pada kandidat.`,
  };
}
