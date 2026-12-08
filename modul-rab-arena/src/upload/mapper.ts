/**
 * General Indonesian RAB-to-Catalog semantic mapper with construction domain
 * synonyms, section-context weighting, unit-family compatibility, construction
 * disambiguation rules, and U9 confidence-band / confirmation guarantees.
 *
 * Zero external runtime dependencies.
 * Complies with Rule A3: no hardcoded benchmark case IDs or exact fixture strings.
 */

import type { Catalog, WorkItem } from "../data/types";
import { unitsMatch } from "../engine/priceResolver";
import type {
  ConfidenceBand,
  MappedRabRow,
  MappingMetrics,
  MappingResult,
  ParsedRabRow,
  WorkItemCandidate,
} from "./types";
import { normalizeUnit } from "./units";

const HIGH_CONFIDENCE_MIN = 0.72;
const MEDIUM_CONFIDENCE_MIN = 0.45;
const LOW_CONFIDENCE_MIN = 0.3;
const HIGH_CONFIDENCE_MARGIN_MIN = 0.08;

/** Generic Indonesian RAB filler words ignored as primary work-type nouns. */
const FILLER_TOKENS = new Set([
  "pek",
  "pekerjaan",
  "pemasangan",
  "pasang",
  "pembuatan",
  "pengadaan",
  "pengerjaan",
  "pelaksanaan",
  "penyediaan",
  "biaya",
  "item",
  "dan",
  "atau",
  "dengan",
  "untuk",
  "pada",
  "di",
  "ke",
  "dari",
  "yang",
  "serta",
  "lengkap",
  "sesuai",
  "gambar",
  "kerja",
  "kelas",
  "mutu",
  "tipe",
  "type",
  "camp",
  "campuran",
  "adukan",
  "ex",
  "merk",
  "merek",
  "setara",
  "ukur",
  "ukuran",
  "tebal",
  "tbl",
  "lebar",
  "tinggi",
  "panjang",
  "dalam",
  "luar",
  "area",
  "bagian",
  "buah",
  "unit",
  "set",
  "titik",
  "meter",
  "cm",
  "mm",
  "kg",
  "watt",
  "mpa",
  "pakai",
  "kali",
  "sisi",
  "dua",
  "satu",
  "baru",
  "lama",
  "rumah",
  "tinggal",
  "gedung",
  "bangunan",
  "lokasi",
  "proyek",
  "selama",
  "durasi",
  "per",
  "polos",
  "biasa",
  "terpasang",
  "siap",
  "sekarang",
  "setempat",
  "menerus",
  "keliling",
  "bawah",
  "atas",
  "muka",
  "depan",
  "belakang",
  "sekitar",
  "lainnya",
  "sebagainya",
  "dll",
  "ls",
  "km",
  "wc",
]);

/** Brand / material-grade / schedule-code modifiers that should not penalize row coverage. */
const MODIFIER_PATTERNS: RegExp[] = [
  /^\d+(?:[.,]\d+)?$/, // pure numbers
  /^\d+\s*[x×/]\s*\d+(?:[x×/]\d+)?$/i, // 40x40, 15/20, 40.40
  /^(?:t|h|p|l|d|ø)=\d+(?:[.,]\d+)?(?:cm|mm|m)?$/i, // t=5cm, t=7cm, h=2m
  /^\d+(?:[.,]\d+)?(?:cm|mm|m|w|watt|va|kva|l|liter)$/i, // 5cm, 10mm, 9w, 700l
  /^1\s*:\s*\d+(?:\s*:\s*\d+)?$/, // mortar/concrete mix ratio 1:4, 1:2:3
  /^(?:lt|lantai)\.?\s*\d+$/i, // Lt.1, Lt 2
  /^(?:p|j|pj|bv|k|b|s|t)\d+[a-z]?$/i, // P1, J2, BV1, K1
  /^(?:k|fc|f'c)\s*-?\s*\d+$/i, // K225, K-175, fc20
  /^(?:d|ø|p|m)\d+(?:[.,]\d+)?$/i, // D13, Ø10, M12
  /^(?:c|bjls|sni)\d*$/i, // C75, BJLS28
  /^(?:philips|panasonic|schneider|broco|toto|american|dulux|nippon|mowilex|jotun|catylac|avian|jayaboard|knauf|elephant|union|multiroof|sakura|wavin|rucika|sika|aquaproof|mortar|utama|grc)$/i,
];

/** Multi-word Indonesian construction phrase normalizations (applied before tokenization). */
const PHRASE_REPLACEMENTS: [RegExp, string][] = [
  [/\b(?:km\s*\/\s*wc|kamar\s+mandi\s*\/\s*wc|toilet|lavatory|area\s+basah|ruang\s+basah)\b/gi, " kamar mandi basah "],
  [/\b(?:baja\s+ringan|galvalum|galvalume|canal\s+c|kanal\s+c|truss|kuda[\s-]+kuda)\b/gi, " baja ringan rangka atap "],
  [/\b(?:batu\s+kosong|aanstamp[ia]ng|anstamp[ia]ng)\b/gi, " batu kosong aanstamping "],
  [/\b(?:batu\s+kali|batu\s+belah|batu\s+gunung|batu\s+pecah)\b/gi, " batu belah pondasi "],
  [/\b(?:bata\s+ringan|hebel|celcon|bata\s+merah|batako|1\/2\s*bata|setengah\s+bata|trasra+m)\b/gi, " bata dinding pasangan "],
  [/\b(?:homogenous\s+tile|homogeneous\s+tile|granit\s+tile|granite\s+tile|granit|granite|tegel|ubin)\b/gi, " keramik "],
  [/\b(?:rabat\s+beton|lantai\s+kerja|cor\s+lantai|lean\s+concrete)\b/gi, " rabat beton lantai kerja "],
  [/\b(?:ring\s*balk|ring\s*balok|balok\s*induk|balok\s*anak|balok\s*latei|lintel)\b/gi, " balok "],
  [/\b(?:foot\s*plat|foot\s*plate|pondasi\s+telapak|pondasi\s+setempat|poer|pile\s*cap)\b/gi, " footplat pondasi "],
  [/\b(?:meja\s+dapur|meja\s+beton|top\s+table)\b/gi, " meja dapur beton "],
  [/\b(?:kitchen\s+set|kabinet\s+dapur|lemari\s+dapur)\b/gi, " kitchen set "],
  [/\b(?:stop\s+kontak|stopkontak|outlet\s+daya|socket)\b/gi, " stop kontak listrik "],
  [/\b(?:down\s*light|lampu\s+led|titik\s+lampu|titik\s+cahaya|armature|saklar|sakelar)\b/gi, " lampu listrik "],
  [/\b(?:box\s+panel|box\s+induk|box\s+mcb|box\s+sekring|panel\s+listrik|phb|sdp|mcb)\b/gi, " panel listrik mcb "],
  [/\b(?:penangkal\s+petir|grounding|pembumian|pentanahan|arde)\b/gi, " pembumian grounding listrik "],
  [/\b(?:penyambungan\s+pln|sambungan\s+pln|sambungan\s+pdam|meteran\s+pln|pasang\s+baru\s+pln|utilitas)\b/gi, " sambungan utilitas pln pdam "],
  [/\b(?:septic\s*tank|saptik\s*tank|sap\s*tic\s*tank|septik\s*tank|biotank|biofilter|stp|resapan)\b/gi, " septictank sanitair "],
  [/\b(?:toren|tandon|tangki\s+air|pompa\s+air|jet\s+pump|pompa\s+pendorong|booster\s+pump)\b/gi, " toren pompa sanitair "],
  [/\b(?:bak\s+mandi|bathtub)\b/gi, " bak mandi sanitair "],
  [/\b(?:kran\s+air|keran\s+air|stop\s+kran|floor\s+drain|avur|faucet)\b/gi, " kran sanitair "],
  [/\b(?:kloset|closet|wastafel|urinoir|shower|bidet|sanitair|saniter)\b/gi, " sanitair perlengkapan kamar mandi "],
  [/\b(?:air\s+bersih|air\s+kotor|air\s+bekas|plumbing|instalasi\s+air|perpipaan|pipa\s+pvc)\b/gi, " pipa air sanitair "],
  [/\b(?:water\s*proof(?:ing)?|water\s*profing|kedap\s+air|pelapis\s+bocor|anti\s+bocor)\b/gi, " waterproof kedap air "],
  [/\b(?:papan\s+nama|plang\s+proyek)\b/gi, " papan nama persiapan "],
  [/\b(?:air\s*(?:&|dan)\s*listrik\s+kerja|air\s+kerja|listrik\s+kerja)\b/gi, " air listrik kerja persiapan "],
  [/\b(?:pembersihan\s+akhir|bersih\s+akhir|penyapuan)\b/gi, " pembersihan akhir persiapan "],
  [/\b(?:pembersihan\s+lahan|bersih\s+lahan|kupas\s+tanah|pengupasan|stripping|land\s+clearing)\b/gi, " pembersihan lahan persiapan "],
  [/\b(?:pilar\s+(?:beton\s+)?(?:muka\s+)?(?:fasad|facade|fascade)|kolom\s+fasad)\b/gi, " pilar fasad eksterior "],
  [/\b(?:list\s+profil|lis\s+profil|list\s+plafon|lis\s+plafon)\b/gi, " list plafon "],
  [/\b(?:besi\s+hollow|besi\s+holo|rangka\s+plafon|metal\s+furing)\b/gi, " rangka plafon hollow "],
  [/\b(?:wire\s*mesh|wiremesh)\b/gi, " tulangan wiremesh pembesian "],
  [/\b(?:smkk|rk3k|k3|keselamatan\s+konstruksi|apd)\b/gi, " smkk keselamatan "],
  [/\b(?:bowplank|bouwplank|uitzet|papan\s+ukur)\b/gi, " bouwplank pengukuran "],
  [/\b(?:genteng|seng\s+gelombang|spandek|spandex|alderon|metal\s+roof|onduline|asbes|penutup\s+atap)\b/gi, " penutup atap genteng "],
  [/\b(?:bubungan|karpus|nok)\b/gi, " nok atap "],
  [/\b(?:lisplank|lisplang|listplank|fascia)\b/gi, " lisplang atap "],
  [/\b(?:paving\s+block|conblock|konblok|apron|jalan\s+setapak)\b/gi, " paving eksterior "],
  [/\b(?:tahan\s+cuaca|weathershield|weather\s*bond|eksterior|exterior)\b/gi, " eksterior luar "],
  [/\b(?:interior|dalam)\b/gi, " interior "],
];

/** Single-token Indonesian construction abbreviation & synonym expansion. */
const TOKEN_SYNONYMS: Record<string, string[]> = {
  pas: ["pasangan"],
  psg: ["pasangan"],
  pasangan: ["pasangan"],
  ples: ["plesteran"],
  plst: ["plesteran"],
  plstr: ["plesteran"],
  plester: ["plesteran"],
  plesteran: ["plesteran"],
  aci: ["acian"],
  acian: ["acian"],
  bt: ["batu"],
  bata: ["bata"],
  krm: ["keramik"],
  krmk: ["keramik"],
  keramik: ["keramik"],
  plf: ["plafon"],
  plafond: ["plafon"],
  plapon: ["plafon"],
  plafon: ["plafon"],
  gypsum: ["gipsum"],
  gipsum: ["gipsum"],
  triplek: ["gipsum", "plafon"],
  triplex: ["gipsum", "plafon"],
  kalsiboard: ["gipsum", "plafon"],
  grc: ["gipsum"],
  pj: ["pintu", "jendela"],
  pintu: ["pintu"],
  jdl: ["jendela"],
  jendela: ["jendela"],
  bouvenlight: ["jendela"],
  boven: ["jendela"],
  gal: ["galian"],
  gali: ["galian"],
  penggalian: ["galian"],
  galian: ["galian"],
  urg: ["urugan"],
  urug: ["urugan"],
  uruk: ["urugan"],
  urukan: ["urugan"],
  urugan: ["urugan"],
  timbunan: ["urugan"],
  penimbunan: ["urugan"],
  peninggian: ["urugan", "tanah"],
  pond: ["pondasi"],
  fondasi: ["pondasi"],
  pondasi: ["pondasi"],
  sl: ["sloof"],
  sloop: ["sloof"],
  sloof: ["sloof"],
  klm: ["kolom"],
  kol: ["kolom"],
  kolom: ["kolom"],
  blk: ["balok"],
  balk: ["balok"],
  balok: ["balok"],
  plt: ["plat"],
  pelat: ["plat"],
  slab: ["plat"],
  dak: ["plat"],
  plat: ["plat"],
  bj: ["baja"],
  gtg: ["genteng"],
  cat: ["cat"],
  pengecatan: ["cat"],
  afwerking: ["cat"],
  tembok: ["dinding"],
  dinding: ["dinding"],
  reling: ["railing"],
  handrail: ["railing"],
  railing: ["railing"],
  balkon: ["balkon"],
  canopy: ["kanopi"],
  kanopi: ["kanopi"],
  carport: ["carport"],
  garasi: ["carport"],
  pagar: ["pagar"],
  drainase: ["drainase"],
  saluran: ["drainase"],
  got: ["drainase"],
  parit: ["drainase"],
  bekesting: ["bekisting"],
  begesting: ["bekisting"],
  formwork: ["bekisting"],
  cetakan: ["bekisting"],
  bekisting: ["bekisting"],
  pembesian: ["pembesian"],
  penulangan: ["pembesian"],
  tulangan: ["pembesian"],
  besi: ["pembesian"],
  cor: ["beton"],
  pengecoran: ["beton"],
  beton: ["beton"],
  rabat: ["rabat"],
  talang: ["talang"],
  gutter: ["talang"],
  plin: ["plin"],
  plint: ["plin"],
  skirting: ["plin"],
  kran: ["kran"],
  keran: ["kran"],
  tangga: ["tangga"],
  fasad: ["fasad"],
  facade: ["fasad"],
  fascade: ["fasad"],
  pilar: ["pilar"],
  list: ["list"],
  lis: ["list"],
  profil: ["list"],
  hollow: ["rangka", "hollow"],
  holo: ["rangka", "hollow"],
  rangka: ["rangka"],
  atap: ["atap"],
  lantai: ["lantai"],
  tanah: ["tanah"],
  pasir: ["pasir"],
  listrik: ["listrik"],
  elektrikal: ["listrik"],
  lampu: ["lampu"],
  panel: ["panel"],
  induk: ["panel"],
  pipa: ["pipa"],
  air: ["air"],
  meja: ["meja"],
  dapur: ["dapur"],
  paving: ["paving"],
};

type UnitFamily = "area" | "volume" | "length" | "mass" | "count" | "point" | "time" | "lumpsum" | "other";

function getUnitFamily(normalizedUnit: string): UnitFamily {
  if (!normalizedUnit) return "other";
  if (normalizedUnit === "m²") return "area";
  if (normalizedUnit === "m³") return "volume";
  if (normalizedUnit === "m") return "length";
  if (normalizedUnit === "kg" || normalizedUnit === "ton" || normalizedUnit === "gram") return "mass";
  if (normalizedUnit === "buah" || normalizedUnit === "unit" || normalizedUnit === "set") return "count";
  if (normalizedUnit === "titik") return "point";
  if (normalizedUnit === "bulan" || normalizedUnit === "hari" || normalizedUnit === "OH") return "time";
  if (normalizedUnit === "ls") return "lumpsum";
  return "other";
}

interface UnitComparison {
  compatible: boolean;
  mismatch: boolean;
  conversionFactor?: number;
  scoreDelta: number;
  reason?: string;
}

function compareUnits(rowSatuan: string | undefined, itemSatuan: string, itemPaket: string): UnitComparison {
  const normRow = normalizeUnit(rowSatuan);
  const normItem = normalizeUnit(itemSatuan);

  if (!normRow) {
    return { compatible: false, mismatch: false, scoreDelta: 0 };
  }

  if (unitsMatch(normRow, normItem)) {
    return {
      compatible: true,
      mismatch: false,
      conversionFactor: 1,
      scoreDelta: 0.14,
      reason: `satuan cocok (${normItem})`,
    };
  }

  // Discrete count equivalence: buah <-> unit (1:1)
  if ((normRow === "buah" && normItem === "unit") || (normRow === "unit" && normItem === "buah")) {
    return {
      compatible: true,
      mismatch: false,
      conversionFactor: 1,
      scoreDelta: 0.12,
      reason: `satuan hitung setara (${normRow}≈${normItem})`,
    };
  }

  // set <-> buah / unit
  if (
    (normRow === "set" && (normItem === "unit" || normItem === "buah")) ||
    (normItem === "set" && (normRow === "unit" || normRow === "buah"))
  ) {
    return {
      compatible: true,
      mismatch: false,
      conversionFactor: 1,
      scoreDelta: 0.08,
      reason: `satuan paket/unit setara (${normRow}≈${normItem})`,
    };
  }

  // MEP point vs discrete fixture count (e.g. "buah" lamp vs "titik" lamp)
  if (
    (itemPaket === "listrik_air" || itemPaket === "sanitair") &&
    ((normRow === "buah" || normRow === "unit") && normItem === "titik")
  ) {
    return {
      compatible: true,
      mismatch: false,
      conversionFactor: 1,
      scoreDelta: 0.07,
      reason: `satuan titik MEP setara (${normRow}≈${normItem})`,
    };
  }

  // Lump sum ("ls") vs physical unit: mild penalty, flag unitMismatch
  if (normRow === "ls" && normItem !== "ls") {
    return {
      compatible: false,
      mismatch: true,
      scoreDelta: -0.04,
      reason: `satuan Ls vs ${normItem}`,
    };
  }

  // Cross-dimension mismatch (e.g., m³ vs kg vs m²)
  const famRow = getUnitFamily(normRow);
  const famItem = getUnitFamily(normItem);
  if (famRow !== famItem) {
    return {
      compatible: false,
      mismatch: true,
      scoreDelta: -0.26,
      reason: `dimensi satuan tidak cocok (${normRow} vs ${normItem})`,
    };
  }

  return {
    compatible: false,
    mismatch: true,
    scoreDelta: -0.08,
    reason: `satuan berbeda (${normRow} vs ${normItem})`,
  };
}

function isModifierToken(token: string): boolean {
  return MODIFIER_PATTERNS.some((re) => re.test(token));
}

function normalizeConstructionText(raw: string): {
  rawLower: string;
  expandedText: string;
  tokens: string[];
  tokenSet: Set<string>;
} {
  let text = raw
    .toLowerCase()
    .replace(/f'c/g, "fc")
    .replace(/[’′`]/g, "'");

  // Strip floor tags like "(Lt.1)", "Lt. 2", "Lantai 1" before splitting punctuation
  text = text.replace(/\b(?:lt|lantai)\.?\s*\d+\b/gi, " ");

  for (const [pattern, replacement] of PHRASE_REPLACEMENTS) {
    text = text.replace(pattern, replacement);
  }

  // Keep colons inside mix ratios only momentarily so 1:4 is recognized as modifier
  const rawParts = text
    .replace(/[()[\]{},;+–—]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);

  const tokens: string[] = [];
  for (let part of rawParts) {
    part = part.replace(/^[./-]+|[./-]+$/g, "");
    if (!part) continue;
    if (isModifierToken(part)) continue;

    // Split remaining slashes/dots/hyphens
    const subParts = part.split(/[/.-]+/).filter(Boolean);
    for (const sub of subParts) {
      if (!sub || isModifierToken(sub) || FILLER_TOKENS.has(sub)) continue;
      const syns = TOKEN_SYNONYMS[sub];
      if (syns) {
        for (const s of syns) {
          if (!FILLER_TOKENS.has(s)) tokens.push(s);
        }
      } else {
        tokens.push(sub);
      }
    }
  }

  const deduped = Array.from(new Set(tokens));
  return {
    rawLower: raw.toLowerCase(),
    expandedText: text,
    tokens: deduped,
    tokenSet: new Set(deduped),
  };
}

/** Infer compatible catalog `paket` scores from a RAB section heading (`paketHint`). */
function inferPackageAffinity(paketHint: string | undefined): Map<string, number> {
  const scores = new Map<string, number>();
  if (!paketHint) return scores;
  const h = paketHint.toLowerCase();

  const boost = (paket: string, val: number) => {
    scores.set(paket, Math.max(scores.get(paket) ?? 0, val));
  };

  if (/\b(?:persiapan|pendahuluan|pra\s*konstruksi)\b/.test(h)) boost("persiapan", 1);
  if (/\b(?:smkk|k3|keselamatan)\b/.test(h)) boost("smkk", 1);
  if (/\b(?:tanah|galian|urugan|pondasi|fondasi|struktur\s+bawah|substruktur)\b/.test(h)) {
    boost("tanah_pondasi", 1);
    if (/\b(?:beton|struktur\s+bawah)\b/.test(h)) boost("struktur", 0.7);
  }
  if (/\b(?:struktur|beton|pembesian|tulangan|struktur\s+atas|superstruktur)\b/.test(h)) {
    boost("struktur", 1);
    if (/\b(?:pondasi)\b/.test(h)) boost("tanah_pondasi", 0.7);
  }
  if (/\b(?:dinding|bata|plester|plesteran|acian|pasangan|tembok)\b/.test(h)) {
    boost("dinding", 1);
  }
  if (/\b(?:lantai|keramik|granit|pelapis)\b/.test(h)) {
    boost("lantai", 1);
    if (/\b(?:dinding)\b/.test(h)) boost("dinding", 0.9);
  }
  if (/\b(?:pintu|jendela|kusen|bukaan|penggantung|kaca)\b/.test(h)) boost("kusen", 1);
  if (/\b(?:atap|kuda|genteng)\b/.test(h)) boost("atap", 1);
  if (/\b(?:plafon|plafond|langit)\b/.test(h)) boost("plafon", 1);
  if (/\b(?:cat|pengecatan)\b/.test(h)) boost("cat", 1);
  if (/\b(?:sanitair|saniter|plumbing|air\s+bersih|air\s+kotor|air\s+bekas|septic|septictank)\b/.test(h)) {
    boost("sanitair", 1);
  }
  if (/\b(?:elektrikal|listrik|mekanikal|mep)\b/.test(h)) {
    boost("listrik_air", 1);
    if (/\b(?:plumbing|mekanikal|mep)\b/.test(h)) boost("sanitair", 0.8);
  }
  if (/\b(?:ruang\s+luar|eksterior|tapak|halaman|landscape|pagar|drainase|carport)\b/.test(h)) {
    boost("eksterior", 1);
  }
  if (/\b(?:dapur|kitchen)\b/.test(h)) {
    boost("kitchen", 1);
    boost("dinding", 0.6);
  }
  if (/\b(?:arsitektur|finishing)\b/.test(h)) {
    for (const p of ["dinding", "lantai", "kusen", "plafon", "cat", "atap"]) {
      boost(p, 0.5);
    }
  }

  return scores;
}

interface CatalogProfile {
  item: WorkItem;
  coreTokens: Set<string>;
  auxTokens: Set<string>;
}

interface CatalogIndex {
  profiles: CatalogProfile[];
  idf: Map<string, number>;
}

function buildCatalogIndex(catalog: Catalog): CatalogIndex {
  const docFreq = new Map<string, number>();
  const profiles: CatalogProfile[] = [];

  // Count how many workItems share each analisisId so shared concrete/steel analyses
  // do not inject confusing cross-element tokens.
  const analisisShareCount = new Map<string, number>();
  for (const item of catalog.workItems) {
    analisisShareCount.set(item.analisisId, (analisisShareCount.get(item.analisisId) ?? 0) + 1);
  }
  const analisisById = new Map(catalog.analisis.map((a) => [a.id, a]));

  for (const item of catalog.workItems) {
    const idWords = item.id.replace(/[._]+/g, " ");
    const paketWords = item.paket.replace(/[._]+/g, " ");
    const core = normalizeConstructionText(`${item.uraian} ${idWords}`);
    const aux = normalizeConstructionText(paketWords);

    const an = analisisById.get(item.analisisId);
    if (an && (analisisShareCount.get(item.analisisId) ?? 0) <= 2) {
      const anNorm = normalizeConstructionText(an.uraian);
      for (const t of anNorm.tokenSet) {
        if (!core.tokenSet.has(t)) aux.tokenSet.add(t);
      }
    }

    const allItemTokens = new Set([...core.tokenSet, ...aux.tokenSet]);
    for (const t of allItemTokens) {
      docFreq.set(t, (docFreq.get(t) ?? 0) + 1);
    }

    profiles.push({
      item,
      coreTokens: core.tokenSet,
      auxTokens: aux.tokenSet,
    });
  }

  const n = Math.max(1, catalog.workItems.length);
  const idf = new Map<string, number>();
  for (const [t, df] of docFreq.entries()) {
    idf.set(t, Math.log((n + 1) / (df + 0.5)) + 0.5);
  }

  return { profiles, idf };
}

interface RowSignals {
  rawLower: string;
  expandedText: string;
  unitNorm: string;
  tokens: Set<string>;
  hasCat: boolean;
  hasPlafon: boolean;
  hasEksteriorCat: boolean;
  hasDinding: boolean;
  hasLantai: boolean;
  hasKeramik: boolean;
  hasPlin: boolean;
  hasKmWc: boolean;
  hasUrugan: boolean;
  hasPasir: boolean;
  hasPondasi: boolean;
  hasTanah: boolean;
  hasRabat: boolean;
  hasRailing: boolean;
  hasBalkon: boolean;
  hasTangga: boolean;
  hasBajaRingan: boolean;
  hasKanopi: boolean;
  hasList: boolean;
  hasRangka: boolean;
  hasNok: boolean;
  hasTalang: boolean;
  hasLisplang: boolean;
  hasBeton: boolean;
  hasPembesian: boolean;
  hasBekisting: boolean;
  hasSloof: boolean;
  hasKolom: boolean;
  hasBalok: boolean;
  hasPlat: boolean;
  hasThinPlatHint: boolean;
  hasUpperSlabHint: boolean;
  hasFootplat: boolean;
  hasAanstamping: boolean;
  hasBatuBelah: boolean;
  hasMejaBeton: boolean;
  hasPilarFasad: boolean;
  hasWaterproof: boolean;
  hasDrainase: boolean;
  hasPagar: boolean;
  hasBata: boolean;
  hasPintu: boolean;
  hasJendela: boolean;
  hasStopKontak: boolean;
  hasLampu: boolean;
  hasPanel: boolean;
  hasPembumian: boolean;
  hasSambunganUtilitas: boolean;
  hasSeptic: boolean;
  hasTorenPompa: boolean;
  hasKran: boolean;
  hasBakMandi: boolean;
  hasSanitairSet: boolean;
  hasPipaAir: boolean;
  hasKitchenSet: boolean;
}

function extractRowSignals(row: ParsedRabRow, normText: ReturnType<typeof normalizeConstructionText>): RowSignals {
  const { rawLower, expandedText, tokenSet } = normText;
  const unitNorm = normalizeUnit(row.satuan);

  const has = (...words: string[]) => words.some((w) => tokenSet.has(w));
  const hasCat = has("cat");
  const hasEksteriorCat =
    hasCat && /\b(?:eksterior|exterior|luar|weathershield|weather\s*bond|tahan\s+cuaca|fasad)\b/.test(expandedText);

  const hasBeton =
    has("beton") || /\b(?:k\s*-?\s*\d{3}|f'?c\s*\d+|1\s*:\s*2\s*:\s*3|ready\s*mix)\b/i.test(rawLower);
  const hasPembesian =
    has("pembesian") ||
    unitNorm === "kg" ||
    /\b(?:d\d{1,2}|ø\s*\d{1,2}|bjtp|bjtd|wire\s*mesh|wiremesh)\b/i.test(rawLower);
  const hasBekisting = has("bekisting");

  const hasThinPlatHint =
    /\b(?:tipis|talang|kanopi|canopy|meja\s+luar|dak\b|tbl\s*[5-9]\b|t\s*=\s*[5-9]\b|[5-9]\s*cm\b)\b/i.test(
      rawLower,
    ) && !/\b(?:lantai\s+atas|lantai\s+2|lt\.?\s*2|bertingkat)\b/i.test(rawLower);
  const hasUpperSlabHint = /\b(?:lantai\s+atas|lantai\s+2|lt\.?\s*2|bertingkat|slab\s+lantai)\b/i.test(rawLower);

  return {
    rawLower,
    expandedText,
    unitNorm,
    tokens: tokenSet,
    hasCat,
    hasPlafon: has("plafon") || (has("gipsum") && !has("dinding")),
    hasEksteriorCat,
    hasDinding: has("dinding"),
    hasLantai: has("lantai"),
    hasKeramik: has("keramik"),
    hasPlin: has("plin"),
    hasKmWc: /\b(?:km\s*\/?\s*wc|kamar\s+mandi|toilet|area\s+basah)\b/i.test(expandedText),
    hasUrugan: has("urugan"),
    hasPasir: has("pasir"),
    hasPondasi: has("pondasi"),
    hasTanah: has("tanah"),
    hasRabat: has("rabat") || /\b(?:lantai\s+kerja|cor\s+lantai|1\s*:\s*3\s*:\s*5)\b/i.test(rawLower),
    hasRailing: has("railing"),
    hasBalkon: has("balkon"),
    hasTangga: has("tangga"),
    hasBajaRingan: /\bbaja\s+ringan\b/i.test(expandedText) || /\bc75\b/i.test(rawLower),
    hasKanopi: has("kanopi"),
    hasList: has("list"),
    hasRangka: has("rangka", "hollow"),
    hasNok: has("nok"),
    hasTalang: has("talang"),
    hasLisplang: has("lisplang"),
    hasBeton,
    hasPembesian,
    hasBekisting,
    hasSloof: has("sloof"),
    hasKolom: has("kolom"),
    hasBalok: has("balok"),
    hasPlat: has("plat"),
    hasThinPlatHint,
    hasUpperSlabHint,
    hasFootplat: has("footplat"),
    hasAanstamping: has("aanstamping"),
    hasBatuBelah: has("batu") && has("belah", "pondasi") && !has("aanstamping"),
    hasMejaBeton: has("meja") && (has("dapur") || hasBeton),
    hasPilarFasad: has("pilar") || (has("fasad") && !hasCat),
    hasWaterproof: has("waterproof"),
    hasDrainase: has("drainase"),
    hasPagar: has("pagar"),
    hasBata: has("bata"),
    hasPintu: has("pintu"),
    hasJendela: has("jendela"),
    hasStopKontak: /\bstop\s+kontak\b/i.test(expandedText),
    hasLampu: has("lampu"),
    hasPanel: has("panel") || /\bbox\s+(?:panel|induk|mcb|sekring)\b/i.test(rawLower),
    hasPembumian: has("pembumian", "grounding"),
    hasSambunganUtilitas: has("sambungan", "pln", "pdam", "utilitas"),
    hasSeptic: has("septictank"),
    hasTorenPompa: has("toren", "pompa"),
    hasKran: has("kran"),
    hasBakMandi: /\bbak\s+mandi\b/i.test(expandedText),
    hasSanitairSet: has("sanitair") && !has("septictank", "toren", "pompa", "kran", "pipa") && !/\bbak\s+mandi\b/i.test(expandedText),
    hasPipaAir: has("pipa") || (has("air") && !has("toren", "pompa", "waterproof", "kran", "kerja")),
    hasKitchenSet: has("kitchen"),
  };
}

/**
 * General Indonesian construction disambiguation adjustments.
 * Returns delta in [-0.45, +0.35] and optional human-readable reasons.
 */
function applyDomainDisambiguation(
  sig: RowSignals,
  item: WorkItem,
): { delta: number; reasons: string[] } {
  const id = item.id;
  let delta = 0;
  const reasons: string[] = [];

  // 1. Paint vs underlying substrate & exterior vs interior
  if (sig.hasCat) {
    if (sig.hasPlafon) {
      if (id === "cat.plafon") {
        delta += 0.32;
        reasons.push("disambiguasi cat plafon");
      } else if (id.startsWith("cat.") || id.startsWith("plafon.")) {
        delta -= 0.32;
      }
    } else if (sig.hasEksteriorCat) {
      if (id === "cat.dinding_eksterior") {
        delta += 0.32;
        reasons.push("disambiguasi cat eksterior");
      } else if (id.startsWith("cat.") || id.startsWith("dinding.")) {
        delta -= 0.30;
      }
    } else {
      if (id === "cat.dinding") {
        delta += 0.26;
        reasons.push("disambiguasi cat dinding");
      } else if (id === "cat.dinding_eksterior" || id === "cat.plafon" || id.startsWith("dinding.")) {
        delta -= 0.26;
      }
    }
  }

  // 2. Plafon board vs rangka vs list
  if (sig.hasPlafon && !sig.hasCat) {
    if (sig.hasList) {
      if (id === "plafon.list") {
        delta += 0.30;
        reasons.push("disambiguasi list plafon");
      } else if (id.startsWith("plafon.")) {
        delta -= 0.30;
      }
    } else if (sig.hasRangka) {
      if (id === "plafon.rangka") {
        delta += 0.30;
        reasons.push("disambiguasi rangka plafon");
      } else if (id.startsWith("plafon.")) {
        delta -= 0.30;
      }
    } else {
      if (id === "plafon.gipsum") {
        delta += 0.26;
        reasons.push("disambiguasi penutup plafon");
      } else if (id.startsWith("plafon.")) {
        delta -= 0.26;
      }
    }
  }

  // 3. Keramik: wet-area wall tile vs floor tile vs plint
  if (sig.hasKeramik || sig.hasPlin) {
    if (sig.hasPlin) {
      if (id === "lantai.plin") {
        delta += 0.32;
        reasons.push("disambiguasi plint lantai");
      } else if (id.startsWith("lantai.") || id === "dinding.keramik_basah") {
        delta -= 0.28;
      }
    } else if (sig.hasDinding) {
      if (id === "dinding.keramik_basah") {
        delta += 0.30;
        reasons.push("disambiguasi keramik dinding");
      } else if (id === "lantai.keramik") {
        delta -= 0.28;
      }
    } else if (!sig.hasMejaBeton) {
      if (id === "lantai.keramik") {
        delta += 0.24;
        reasons.push("disambiguasi keramik lantai");
      } else if (id === "dinding.keramik_basah") {
        delta -= 0.22;
      }
    }
  }

  // 4. Soil & sand fill: urugan pasir pondasi vs pasir lantai vs tanah
  if (sig.hasUrugan) {
    if (sig.hasPasir) {
      if (sig.hasPondasi) {
        if (id === "tanah.urug_pasir_pondasi") {
          delta += 0.30;
          reasons.push("disambiguasi pasir urug pondasi");
        } else if (id.startsWith("tanah.")) {
          delta -= 0.28;
        }
      } else {
        if (id === "tanah.urug_pasir") {
          delta += 0.28;
          reasons.push("disambiguasi pasir urug lantai");
        } else if (id.startsWith("tanah.")) {
          delta -= 0.25;
        }
      }
    } else if (!sig.tokens.has("galian")) {
      if (id === "tanah.urug") {
        delta += 0.28;
        reasons.push("disambiguasi urugan tanah");
      } else if (id === "tanah.urug_pasir" || id === "tanah.urug_pasir_pondasi") {
        delta -= 0.30;
      }
    }
  }

  // 5. Structural element x operation (beton, besi, bekisting)
  const elemTargets: { active: boolean; prefix: string; label: string }[] = [
    { active: sig.hasSloof && !sig.hasUrugan, prefix: "struktur.sloof_", label: "sloof" },
    { active: sig.hasKolom && !sig.hasFootplat, prefix: "struktur.kolom_", label: "kolom" },
    { active: sig.hasBalok, prefix: "struktur.balok_", label: "balok" },
    { active: sig.hasTangga && !sig.hasRailing && !sig.hasKeramik, prefix: "struktur.tangga_", label: "tangga" },
    { active: sig.hasFootplat, prefix: "pondasi.footplat_", label: "footplat" },
  ];

  for (const el of elemTargets) {
    if (!el.active) continue;
    const op = sig.hasBekisting ? "bekisting" : sig.hasPembesian ? "besi" : "beton";
    const expectedId = `${el.prefix}${op}`;
    if (id === expectedId) {
      delta += 0.30;
      reasons.push(`disambiguasi ${el.label} (${op})`);
    } else if (id.startsWith("struktur.") || id.startsWith("pondasi.footplat_")) {
      delta -= 0.25;
    }
  }

  // Slab vs thin slab vs bekisting/tulangan
  if (sig.hasPlat && !sig.hasRailing) {
    if (sig.hasBekisting) {
      if (id === "struktur.plat_bekisting") delta += 0.30;
      else if (id.startsWith("struktur.plat")) delta -= 0.25;
    } else if (sig.hasPembesian) {
      if (id === "struktur.plat_tulangan") delta += 0.30;
      else if (id.startsWith("struktur.plat")) delta -= 0.25;
    } else if (sig.hasThinPlatHint) {
      if (id === "struktur.plat_beton_tipis") {
        delta += 0.32;
        reasons.push("disambiguasi plat beton tipis");
      } else if (id === "struktur.plat_beton") {
        delta -= 0.25;
      }
    } else if (sig.hasUpperSlabHint) {
      if (id === "struktur.plat_beton") {
        delta += 0.28;
        reasons.push("disambiguasi plat lantai atas");
      } else if (id === "struktur.plat_beton_tipis") {
        delta -= 0.22;
      }
    } else {
      if (id === "struktur.plat_beton") delta += 0.16;
    }
  }

  // Rabat / lantai kerja
  if (sig.hasRabat && !sig.hasPlat) {
    if (id === "lantai.rabat_kerja") {
      delta += 0.34;
      reasons.push("disambiguasi rabat/lantai kerja");
    } else if (id.startsWith("struktur.") || id.startsWith("pondasi.") || id === "tanah.urug_pasir") {
      delta -= 0.28;
    }
  }

  // 6. Railing: balkon vs tangga
  if (sig.hasRailing) {
    if (sig.hasBalkon && !sig.hasTangga) {
      if (id === "tangga.railing_balkon") {
        delta += 0.30;
        reasons.push("disambiguasi railing balkon");
      } else if (id === "tangga.railing") {
        delta -= 0.25;
      }
    } else {
      if (id === "tangga.railing") {
        delta += 0.26;
        reasons.push("disambiguasi railing tangga");
      } else if (id === "tangga.railing_balkon") {
        delta -= 0.20;
      }
    }
  }

  // 7. Roof & canopy
  if (sig.hasKanopi) {
    if (id === "eksterior.kanopi") {
      delta += 0.32;
      reasons.push("disambiguasi kanopi");
    } else if (id === "atap.rangka") {
      delta -= 0.28;
    }
  } else if (sig.hasNok) {
    if (id === "atap.nok") delta += 0.30;
    else if (id.startsWith("atap.")) delta -= 0.25;
  } else if (sig.hasLisplang) {
    if (id === "atap.lisplang") delta += 0.30;
    else if (id.startsWith("atap.")) delta -= 0.25;
  } else if (sig.hasTalang) {
    if (sig.hasBeton && sig.unitNorm === "m³") {
      if (id === "struktur.plat_beton_tipis") delta += 0.26;
      else if (id === "atap.talang") delta -= 0.20;
    } else {
      if (id === "atap.talang") delta += 0.32;
      else if (id.startsWith("atap.")) delta -= 0.25;
    }
  } else if (sig.hasBajaRingan && !sig.hasKanopi) {
    if (id === "atap.rangka") delta += 0.25;
    else if (id === "atap.penutup") delta -= 0.20;
  }

  // 8. Electrical
  if (sig.hasStopKontak) {
    if (id === "listrik.stop_kontak") delta += 0.32;
    else if (id.startsWith("listrik.")) delta -= 0.25;
  } else if (sig.hasPembumian) {
    if (id === "listrik.pembumian") delta += 0.32;
    else if (id.startsWith("listrik.")) delta -= 0.25;
  } else if (sig.hasSambunganUtilitas) {
    if (id === "listrik.sambungan_utilitas") delta += 0.32;
    else if (id.startsWith("listrik.")) delta -= 0.25;
  } else if (sig.hasPanel) {
    if (id === "listrik.panel") delta += 0.30;
    else if (id.startsWith("listrik.")) delta -= 0.25;
  } else if (sig.hasLampu) {
    if (id === "listrik.lampu") delta += 0.28;
    else if (id.startsWith("listrik.")) delta -= 0.25;
  }

  // 9. Sanitair & plumbing
  if (sig.hasSeptic) {
    if (id === "sanitair.septictank") delta += 0.32;
    else if (id.startsWith("sanitair.")) delta -= 0.25;
  } else if (sig.hasTorenPompa) {
    if (id === "sanitair.toren_pompa") delta += 0.32;
    else if (id.startsWith("sanitair.")) delta -= 0.25;
  } else if (sig.hasBakMandi) {
    if (id === "sanitair.bak_mandi") delta += 0.32;
    else if (id.startsWith("sanitair.")) delta -= 0.25;
  } else if (sig.hasKran) {
    if (id === "sanitair.kran") delta += 0.32;
    else if (id.startsWith("sanitair.")) delta -= 0.25;
  } else if (sig.hasSanitairSet) {
    if (id === "sanitair.set") delta += 0.30;
    else if (id.startsWith("sanitair.")) delta -= 0.22;
  } else if (sig.hasPipaAir) {
    if (id === "sanitair.air") delta += 0.28;
    else if (id.startsWith("sanitair.")) delta -= 0.22;
  }

  // 10. Kitchen / meja beton / pilar / pondasi / bata / waterproof / openings
  if (sig.hasMejaBeton) {
    if (id === "dapur.meja_beton") delta += 0.32;
    else if (id === "kitchen.set") delta -= 0.25;
  } else if (sig.hasKitchenSet) {
    if (id === "kitchen.set") delta += 0.30;
    else if (id === "dapur.meja_beton") delta -= 0.25;
  }

  if (sig.hasPilarFasad && !sig.hasKolom) {
    if (id === "eksterior.pilar_fasad") delta += 0.32;
  }

  if (sig.hasAanstamping) {
    if (id === "pondasi.aanstamping") delta += 0.30;
    else if (id === "pondasi.batu") delta -= 0.25;
  } else if (sig.hasBatuBelah) {
    if (id === "pondasi.batu") delta += 0.26;
    else if (id === "pondasi.aanstamping") delta -= 0.25;
  }

  if (sig.hasBata && !sig.hasDrainase && !sig.hasPagar && !sig.hasCat && !sig.hasKeramik) {
    if (sig.tokens.has("plesteran") && id === "dinding.plester") {
      delta += 0.24;
    } else if (!sig.tokens.has("plesteran") && !sig.tokens.has("acian") && id === "dinding.pasangan") {
      delta += 0.22;
    } else if (id === "eksterior.drainase") {
      delta -= 0.28;
    }
  }

  if (sig.hasWaterproof && id === "dinding.waterproof") {
    delta += 0.32;
  }

  if (sig.hasPintu && !sig.hasJendela) {
    if (id === "kusen.pintu") delta += 0.26;
    else if (id === "kusen.jendela") delta -= 0.25;
  } else if (sig.hasJendela && !sig.hasPintu) {
    if (id === "kusen.jendela") delta += 0.26;
    else if (id === "kusen.pintu") delta -= 0.25;
  }

  return { delta, reasons };
}

function scoreCandidate(
  row: ParsedRabRow,
  normRow: ReturnType<typeof normalizeConstructionText>,
  sig: RowSignals,
  pkgAffinity: Map<string, number>,
  profile: CatalogProfile,
  idf: Map<string, number>,
): WorkItemCandidate {
  const { item, coreTokens, auxTokens } = profile;
  const reasons: string[] = [];

  // 1. Bidirectional weighted lexical similarity
  let matchedRowWeight = 0;
  let totalRowWeight = 0;
  const matchedTokens: string[] = [];

  for (const t of normRow.tokenSet) {
    const w = idf.get(t) ?? 2.2;
    totalRowWeight += w;
    if (coreTokens.has(t)) {
      matchedRowWeight += w;
      matchedTokens.push(t);
    } else if (auxTokens.has(t)) {
      matchedRowWeight += w * 0.55;
      matchedTokens.push(t);
    }
  }

  let matchedItemWeight = 0;
  let totalItemWeight = 0;
  for (const t of coreTokens) {
    const w = idf.get(t) ?? 2.0;
    totalItemWeight += w;
    if (normRow.tokenSet.has(t)) {
      matchedItemWeight += w;
    }
  }

  const rowPrecision = totalRowWeight > 0 ? matchedRowWeight / totalRowWeight : 0;
  const itemRecall = totalItemWeight > 0 ? matchedItemWeight / totalItemWeight : 0;
  const f1 =
    rowPrecision + itemRecall > 0
      ? (2 * rowPrecision * itemRecall) / (rowPrecision + itemRecall)
      : 0;

  let lexicalScore = 0.55 * f1 + 0.45 * rowPrecision;

  // Guard against unrecognized item types sharing a single generic word (e.g., "Gorden jendela", "Wallpaper dinding")
  if (rowPrecision < 0.35 && matchedTokens.length <= 1) {
    lexicalScore *= 0.45;
  }

  if (matchedTokens.length > 0) {
    reasons.push(`kata kunci: ${matchedTokens.slice(0, 4).join(", ")}`);
  }

  // Scale lexical into [0, 0.72]
  let score = lexicalScore * 0.72;

  // 2. Unit compatibility
  const unitCmp = compareUnits(row.satuan, item.satuan, item.paket);
  score += unitCmp.scoreDelta;
  if (unitCmp.reason) reasons.push(unitCmp.reason);

  // 3. Section/package context
  if (pkgAffinity.size > 0) {
    const aff = pkgAffinity.get(item.paket) ?? 0;
    if (aff > 0) {
      score += 0.08 * aff;
      reasons.push(`konteks paket ${item.paket}`);
    } else {
      score -= 0.07;
    }
  }

  // 4. General Indonesian construction disambiguation
  const dis = applyDomainDisambiguation(sig, item);
  score += dis.delta;
  reasons.push(...dis.reasons);

  if (matchedTokens.length === 0) {
    score = Math.min(score, 0.15);
  }
  if (rowPrecision < 0.28) {
    score = Math.min(score, 0.27);
  }

  const clamped = Math.max(0, Math.min(1, Math.round(score * 1000) / 1000));

  return {
    workItemId: item.id,
    paket: item.paket,
    uraian: item.uraian,
    satuan: item.satuan,
    analisisId: item.analisisId,
    kelasSumber: item.kelasSumber,
    relasi: item.relasi,
    score: clamped,
    reason: reasons.join("; ") || "kemiripan leksikal rendah",
    matchReasons: reasons,
    unitCompatible: unitCmp.compatible,
    unitConversionFactor: unitCmp.conversionFactor,
  };
}

function classifyBand(topScore: number, secondScore: number | undefined): {
  band: ConfidenceBand;
  effectiveConfidence: number;
  downgradedForMargin: boolean;
} {
  if (topScore < LOW_CONFIDENCE_MIN) {
    return { band: "unmapped", effectiveConfidence: topScore, downgradedForMargin: false };
  }
  if (topScore < MEDIUM_CONFIDENCE_MIN) {
    return { band: "rendah", effectiveConfidence: topScore, downgradedForMargin: false };
  }
  if (topScore < HIGH_CONFIDENCE_MIN) {
    return { band: "sedang", effectiveConfidence: topScore, downgradedForMargin: false };
  }
  const margin = secondScore === undefined ? 1 : topScore - secondScore;
  if (margin < HIGH_CONFIDENCE_MARGIN_MIN) {
    return {
      band: "sedang",
      effectiveConfidence: Math.min(topScore, 0.71),
      downgradedForMargin: true,
    };
  }
  return { band: "tinggi", effectiveConfidence: topScore, downgradedForMargin: false };
}

function computeMappingMetrics(rows: MappedRabRow[]): MappingMetrics {
  const totalItemRows = rows.length;
  const mappedRows = rows.filter((r) => r.workItemId !== null);
  const unmappedRows = rows.filter((r) => r.workItemId === null);

  const mappedCount = mappedRows.length;
  const unmappedCount = unmappedRows.length;
  const tinggiCount = rows.filter((r) => r.band === "tinggi").length;
  const sedangCount = rows.filter((r) => r.band === "sedang").length;
  const rendahCount = rows.filter((r) => r.band === "rendah").length;
  const needsConfirmationCount = rows.filter((r) => r.needsConfirmation).length;
  const unitMismatchCount = mappedRows.filter((r) => r.unitMismatch).length;
  const manualOverrideCount = rows.filter((r) => Boolean(r.manualOverride)).length;

  let totalAmount = 0;
  let mappedAmount = 0;
  let unmappedAmount = 0;
  let confSum = 0;

  for (const r of rows) {
    const amt = typeof r.sourceRow.jumlah === "number" && Number.isFinite(r.sourceRow.jumlah) ? r.sourceRow.jumlah : 0;
    totalAmount += amt;
    if (r.workItemId !== null) mappedAmount += amt;
    else unmappedAmount += amt;
    confSum += r.confidence;
  }

  const coverageByCount = totalItemRows > 0 ? Math.round((mappedCount / totalItemRows) * 10000) / 10000 : 0;
  const coverageByValue =
    totalAmount > 0 ? Math.round((mappedAmount / totalAmount) * 10000) / 10000 : coverageByCount;
  const averageConfidence = totalItemRows > 0 ? Math.round((confSum / totalItemRows) * 1000) / 1000 : 0;

  return {
    totalItemRows,
    mappedCount,
    unmappedCount,
    tinggiCount,
    sedangCount,
    rendahCount,
    needsConfirmationCount,
    unitMismatchCount,
    manualOverrideCount,
    coverageByCount,
    coverageByValue,
    mappedAmount,
    unmappedAmount,
    totalAmount,
    averageConfidence,
  };
}

/**
 * Map parsed RAB item rows to catalog WorkItems with Indonesian construction
 * synonyms, section-context weighting, unit compatibility, disambiguation rules,
 * and U9 confidence bands.
 */
export function mapRabRowsToCatalog(
  rows: ParsedRabRow[],
  catalog: Catalog,
  options?: { documentId?: string; mappedAt?: string },
): MappingResult {
  const index = buildCatalogIndex(catalog);
  const catalogVersion =
    (catalog as Catalog & { versiKatalog?: string }).versiKatalog ?? "unknown";
  const mappedAt = options?.mappedAt ?? new Date().toISOString();
  const documentId = options?.documentId ?? "uploaded-rab";

  const mappedRows: MappedRabRow[] = [];
  const warnings: string[] = [];
  let activeSectionHeading: string | undefined;

  for (const row of rows) {
    if (row.kind === "section_header") {
      activeSectionHeading = row.uraian;
      continue;
    }
    if (row.kind !== "item") continue;

    const effectivePaketHint = row.paketHint ?? activeSectionHeading;
    const normRow = normalizeConstructionText(row.uraian);
    const sig = extractRowSignals(row, normRow);
    const pkgAffinity = inferPackageAffinity(effectivePaketHint);

    const scored = index.profiles.map((profile) =>
      scoreCandidate(row, normRow, sig, pkgAffinity, profile, index.idf),
    );
    scored.sort((a, b) => b.score - a.score || a.workItemId.localeCompare(b.workItemId));

    const top3 = scored.slice(0, 3);
    const top1 = top3[0];
    const top2 = top3[1];

    if (!top1) {
      mappedRows.push({
        rowIndex: row.rowIndex,
        sourceRow: row,
        workItemId: null,
        paket: null,
        analisisId: null,
        confidence: 0,
        band: "unmapped",
        needsConfirmation: true,
        userConfirmed: false,
        candidates: [],
        unitMismatch: false,
        matchReasons: ["katalog kosong"],
      });
      continue;
    }

    const { band, effectiveConfidence, downgradedForMargin } = classifyBand(
      top1.score,
      top2?.score,
    );

    if (band === "unmapped") {
      mappedRows.push({
        rowIndex: row.rowIndex,
        sourceRow: row,
        workItemId: null,
        paket: null,
        analisisId: null,
        confidence: effectiveConfidence,
        band: "unmapped",
        needsConfirmation: true,
        userConfirmed: false,
        candidates: top3,
        unitMismatch: false,
        matchReasons: ["skor di bawah ambang minimum pemetaan (< 0.30)"],
      });
      continue;
    }

    const matchReasons = [...top1.matchReasons];
    if (downgradedForMargin && top2) {
      matchReasons.push(`selisih tipis dengan ${top2.workItemId} (${top2.score.toFixed(2)})`);
    }

    const unitMismatch = Boolean(row.satuan && !top1.unitCompatible);
    if (unitMismatch) {
      warnings.push(
        `Ketidakcocokan satuan pada "${row.uraian}" (${row.satuan}) vs katalog "${top1.workItemId}" (${top1.satuan}).`,
      );
    }

    // Rule U9: all non-high confidence rows MUST have needsConfirmation=true & userConfirmed=false
    const needsConfirmation = band !== "tinggi";

    mappedRows.push({
      rowIndex: row.rowIndex,
      sourceRow: row,
      workItemId: top1.workItemId,
      paket: top1.paket,
      analisisId: top1.analisisId,
      matchedUraian: top1.uraian,
      matchedSatuan: top1.satuan,
      confidence: effectiveConfidence,
      band,
      needsConfirmation,
      userConfirmed: false,
      candidates: top3,
      unitMismatch,
      unitConversionFactor: top1.unitConversionFactor,
      matchReasons,
    });
  }

  const unmappedRows = mappedRows.filter((r) => r.workItemId === null);
  const metrics = computeMappingMetrics(mappedRows);

  return {
    documentId,
    catalogVersion,
    mappedAt,
    rows: mappedRows,
    metrics,
    unmappedRows,
    unmappedItems: unmappedRows,
    warnings,
  };
}

/**
 * Update or confirm a row's catalog mapping from the U9 confirmation screen.
 * Pass `workItemId = null` to explicitly leave/mark a row as unmapped.
 */
export function reconfirmMappingRow(
  result: MappingResult,
  rowIndex: number,
  workItemId: string | null,
  catalog: Catalog,
  userConfirmed = true,
): MappingResult {
  const targetIdx = result.rows.findIndex((r) => r.rowIndex === rowIndex);
  if (targetIdx === -1) {
    return {
      ...result,
      warnings: [...result.warnings, `Baris rowIndex=${rowIndex} tidak ditemukan pada hasil pemetaan.`],
    };
  }

  const targetWorkItem =
    workItemId === null ? null : catalog.workItems.find((w) => w.id === workItemId) ?? null;

  if (workItemId !== null && !targetWorkItem) {
    throw new Error(`WorkItem "${workItemId}" tidak ditemukan di katalog.`);
  }

  const updatedRows = result.rows.map((row, idx) => {
    if (idx !== targetIdx) return row;

    if (targetWorkItem === null) {
      return {
        ...row,
        workItemId: null,
        paket: null,
        analisisId: null,
        matchedUraian: undefined,
        matchedSatuan: undefined,
        confidence: 0,
        band: "unmapped" as ConfidenceBand,
        needsConfirmation: !userConfirmed,
        userConfirmed,
        unitMismatch: false,
        unitConversionFactor: undefined,
        manualOverride: true,
        excludedFromComparison: userConfirmed ? true : row.excludedFromComparison,
        matchReasons: [
          ...row.matchReasons,
          userConfirmed ? "Ditetapkan unmapped oleh pengguna" : "Menunggu konfirmasi pengguna",
        ],
      };
    }

    const unitCmp = compareUnits(row.sourceRow.satuan, targetWorkItem.satuan, targetWorkItem.paket);
    const unitMismatch = Boolean(row.sourceRow.satuan && !unitCmp.compatible);

    return {
      ...row,
      workItemId: targetWorkItem.id,
      paket: targetWorkItem.paket,
      analisisId: targetWorkItem.analisisId,
      matchedUraian: targetWorkItem.uraian,
      matchedSatuan: targetWorkItem.satuan,
      confidence: userConfirmed ? 1 : row.confidence,
      band: (userConfirmed ? "tinggi" : row.band) as ConfidenceBand,
      needsConfirmation: !userConfirmed,
      userConfirmed,
      unitMismatch,
      unitConversionFactor: unitCmp.conversionFactor,
      manualOverride: true,
      excludedFromComparison: false,
      matchReasons: [
        ...row.matchReasons,
        userConfirmed
          ? `Dikonfirmasi pengguna ke ${targetWorkItem.id}`
          : `Dipilih manual (${targetWorkItem.id}), belum dikonfirmasi`,
      ],
    };
  });

  const unmappedRows = updatedRows.filter((r) => r.workItemId === null);
  const metrics = computeMappingMetrics(updatedRows);

  return {
    ...result,
    rows: updatedRows,
    metrics,
    unmappedRows,
    unmappedItems: unmappedRows,
  };
}
