/**
 * Indonesian construction unit normalization and number parsing utilities.
 * Zero external runtime dependencies.
 */

const UNIT_ALIASES: Record<string, string> = {
  // Area
  m2: "m²",
  "m^2": "m²",
  "m²": "m²",
  meter2: "m²",
  meterpersegi: "m²",
  persegi: "m²",
  // Volume
  m3: "m³",
  "m^3": "m³",
  "m³": "m³",
  meter3: "m³",
  meterkubik: "m³",
  mkubik: "m³",
  // Length
  m: "m",
  m1: "m",
  "m'": "m",
  ml: "m",
  mlari: "m",
  mtr: "m",
  meter: "m",
  meterlari: "m",
  // Count / pieces
  bh: "buah",
  buah: "buah",
  pcs: "buah",
  pc: "buah",
  biji: "buah",
  // Lump sum / package
  ls: "ls",
  lumpsum: "ls",
  lump: "ls",
  pkt: "ls",
  paket: "ls",
  // Points
  ttk: "titik",
  titik: "titik",
  point: "titik",
  // Bars / sheets / bags
  btg: "batang",
  batang: "batang",
  lbr: "lembar",
  lembar: "lembar",
  sak: "sak",
  zak: "sak",
  // Labor
  oh: "OH",
  hok: "OH",
  "org/hr": "OH",
  "orang/hari": "OH",
  oranghari: "OH",
  // Weight & Equipment
  kg: "kg",
  kilogram: "kg",
  kilo: "kg",
  unit: "unit",
  unt: "unit",
  set: "set",
  // Liquid & rolls
  liter: "liter",
  ltr: "liter",
  lt: "liter",
  roll: "roll",
  rol: "roll",
};

const EXTRA_KNOWN_UNITS = new Set([
  "hari",
  "hr",
  "minggu",
  "mgg",
  "bulan",
  "bln",
  "jam",
  "ton",
  "gram",
  "gr",
  "dus",
  "dos",
  "box",
  "kaleng",
  "klg",
  "galon",
  "gln",
  "drum",
  "rit",
  "ikat",
  "keping",
  "psg",
  "pasang",
  "kWh",
  "kwh",
  "va",
  "kva",
]);

function canonicalizeUnitKey(raw: string): string {
  return raw
    .trim()
    .replace(/[’′`]/g, "'")
    .replace(/²/g, "2")
    .replace(/³/g, "3")
    .replace(/\s+/g, " ")
    .toLowerCase()
    .replace(/[.,;:]+$/g, "")
    .replace(/\s+/g, "");
}

/**
 * Normalize Indonesian RAB unit strings into canonical units
 * (e.g. `m2` -> `m²`, `m3` -> `m³`, `m1`/`m'`/`ml`/`m lari`/`mtr` -> `m`,
 * `bh`/`pcs` -> `buah`, `ls`/`lump sum`/`pkt` -> `ls`, `ttk` -> `titik`,
 * `btg` -> `batang`, `lbr` -> `lembar`, `sak`/`zak` -> `sak`, `oh`/`hok` -> `OH`).
 */
export function normalizeUnit(raw: string | null | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";

  const key = canonicalizeUnitKey(trimmed);
  if (!key) return "";

  const mapped = UNIT_ALIASES[key];
  if (mapped) return mapped;

  return trimmed
    .replace(/[’′`]/g, "'")
    .replace(/[.,;:]+$/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

/**
 * Check whether a raw token is a recognized RAB construction unit.
 */
export function isKnownUnitToken(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 20) return false;
  const key = canonicalizeUnitKey(trimmed);
  if (!key) return false;
  return Boolean(UNIT_ALIASES[key]) || EXTRA_KNOWN_UNITS.has(key);
}

export interface ParseNumberOptions {
  /** Override ambiguity handling for `1,250` or `1.250` when document locale is known. */
  localeHint?: "id" | "en";
}

/**
 * Parse Indonesian or mixed-format RAB numbers:
 * - Currency prefix/suffix: `Rp 1.250.500,50`, `IDR 500.000`
 * - Indonesian thousands `.` and decimal `,`: `1.250.500`, `87,05`, `4,275`
 * - English/mixed 2-digit decimal `.`: `87.05`, `57,470.00`, `11,217,175.95`
 * - Parentheses negative: `(100.000)` -> `-100000`
 * - Dash/blank/placeholder: `-`, `—`, `Rp -`, `""` -> `null`
 */
export function parseIndonesianNumber(
  raw: string | number | null | undefined,
  options?: ParseNumberOptions,
): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : null;
  }

  let s = raw.trim();
  if (!s) return null;

  // Strip currency markers first so `"Rp -"` is recognized as empty/dash.
  s = s.replace(/\b(?:rp|idr)\b\.?/gi, "").trim();
  if (!s || /^[-–—]+$/.test(s) || /^[-–—]\s*,\s*[-–—]$/.test(s) || /^(?:n\/a|na|nihil|null)$/i.test(s)) {
    return null;
  }

  let isNegative = false;
  if (s.startsWith("(") && s.endsWith(")")) {
    isNegative = true;
    s = s.slice(1, -1).trim();
  }

  if (s.startsWith("-")) {
    isNegative = !isNegative;
    s = s.slice(1).trim();
  } else if (s.startsWith("+")) {
    s = s.slice(1).trim();
  }

  // Re-check dash/empty after stripping parentheses/sign
  if (!s || /^[-–—]+$/.test(s)) {
    return null;
  }

  // Collapse internal spacing only around dots/commas (e.g. PDF kerning `41 . 972 . 611`)
  s = s.replace(/\s*([.,])\s*/g, "$1");
  // Reject strings that still contain spaces or non-numeric letters
  if (/[^0-9.,]/.test(s)) {
    return null;
  }

  const dotCount = (s.match(/\./g) ?? []).length;
  const commaCount = (s.match(/,/g) ?? []).length;

  let normalized = "";

  if (dotCount > 0 && commaCount > 0) {
    // Both separators exist: whichever appears last is the decimal separator.
    const lastDot = s.lastIndexOf(".");
    const lastComma = s.lastIndexOf(",");
    if (lastComma > lastDot) {
      // Indonesian: 1.250.500,50
      normalized = s.replace(/\./g, "").replace(",", ".");
    } else {
      // English: 11,217,175.95
      normalized = s.replace(/,/g, "");
    }
  } else if (commaCount > 0) {
    if (commaCount > 1) {
      // Multiple commas -> thousands separator (e.g. 3,333,260)
      normalized = s.replace(/,/g, "");
    } else {
      const [intPart, fracPart] = s.split(",");
      if (fracPart.length === 3 && intPart !== "0" && options?.localeHint === "en") {
        normalized = intPart + fracPart;
      } else {
        // Indonesian decimal comma (e.g. 87,05 or 4,275 or 0,900)
        normalized = `${intPart}.${fracPart}`;
      }
    }
  } else if (dotCount > 0) {
    if (dotCount > 1) {
      // Multiple dots -> thousands separator (e.g. 1.250.500)
      normalized = s.replace(/\./g, "");
    } else {
      const [intPart, fracPart] = s.split(".");
      if (fracPart.length === 3 && intPart !== "0" && options?.localeHint !== "en") {
        // Indonesian thousands separator (e.g. 91.438, 100.000)
        normalized = intPart + fracPart;
      } else {
        // Decimal dot (e.g. 87.05, 58.00, 0.425)
        normalized = `${intPart}.${fracPart}`;
      }
    }
  } else {
    normalized = s;
  }

  if (!/^\d+(?:\.\d+)?$/.test(normalized)) {
    return null;
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return null;
  const result = isNegative ? -parsed : parsed;
  return Object.is(result, -0) ? 0 : result;
}
