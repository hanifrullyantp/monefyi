/**
 * Fase J1, J5, J6 — Kamus fleksibel satuan, kategori, normalisasi ejaan lokal,
 * dan konverter ucapan bahasa Indonesia menjadi angka/satuan baku.
 */
import type { RealizationCategory, RealizationRule } from './types.ts';

export const ALLOWED_UNITS = [
  'psg',
  'pcs',
  'pce',
  'm',
  'bks',
  'kg',
  'hari',
  'tube',
  'kotak',
  'sak',
  'lbr',
  'btg',
  'roll',
  'bh',
  'buah',
  'liter',
  'ltr',
  'unit',
  'set',
  'lot',
  'ls',
  'dus',
  'kaleng',
  'galon',
] as const;

export const UNIT_ALIAS_MAP: Record<string, string> = {
  psg: 'psg',
  pasang: 'psg',
  pcs: 'pcs',
  pc: 'pcs',
  pce: 'pce',
  piece: 'pcs',
  pieces: 'pcs',
  buah: 'pcs',
  bh: 'pcs',
  biji: 'pcs',
  m: 'm',
  mtr: 'm',
  meter: 'm',
  bks: 'bks',
  bungkus: 'bks',
  bgks: 'bks',
  kg: 'kg',
  kilo: 'kg',
  kilogram: 'kg',
  hr: 'hari',
  hari: 'hari',
  hri: 'hari',
  tube: 'tube',
  tb: 'tube',
  kotak: 'kotak',
  ktk: 'kotak',
  box: 'kotak',
  sak: 'sak',
  lbr: 'lbr',
  lembar: 'lbr',
  btg: 'btg',
  batang: 'btg',
  rol: 'roll',
  roll: 'roll',
  liter: 'liter',
  ltr: 'liter',
  l: 'liter',
  dus: 'dus',
  dos: 'dus',
  kaleng: 'kaleng',
  galon: 'galon',
  lot: 'lot',
  ls: 'ls',
  set: 'set',
  unit: 'unit',
};

export const TYPO_REPLACEMENTS: Array<[RegExp, string]> = [
  [/kawan²/gi, 'kawan2'],
  [/teman²/gi, 'teman2'],
  [/\btmbahan\b/gi, 'tambahan'],
  [/\btmbhan\b/gi, 'tambahan'],
  [/\bmknan\b/gi, 'makanan'],
  [/\bsklr\b/gi, 'sakelar'],
  [/\bsaklar\b/gi, 'sakelar'],
  [/\bstp\s*kontak\b/gi, 'stop kontak'],
  [/\bjum'?at\b/gi, 'Jumat'],
];

export const CATEGORY_LABELS: Record<RealizationCategory, string> = {
  bahan: 'Bahan & Material',
  upah: 'Upah & Tenaga',
  bbm: 'BBM & Transport',
  konsumsi: 'Konsumsi',
  alat: 'Alat & Perlengkapan',
  operasional: 'Operasional',
  gaji_sdm: 'Gaji Karyawan (SDM)',
};

export function normalizeLocalText(raw: string): string {
  let out = String(raw ?? '').replace(/\s+/g, ' ').trim();
  for (const [re, rep] of TYPO_REPLACEMENTS) {
    out = out.replace(re, rep);
  }
  return out;
}

export function normalizeUnit(rawUnit: string | null | undefined, rules: RealizationRule[] = []): string | null {
  if (!rawUnit) return null;
  const key = rawUnit.trim().toLowerCase();
  for (const r of rules) {
    if (r.isActive !== false && r.ruleType === 'unit' && r.pattern.toLowerCase() === key) {
      return r.targetValue;
    }
  }
  return UNIT_ALIAS_MAP[key] ?? (key || null);
}

/**
 * Klasifikasi kategori deterministik:
 * - "tambahan" + ("bbm"/"bensin"/"solar"/"transport"/"ongkir") -> 'bbm' (BUKAN 'upah')
 * - aturan khusus org (jika cocok) didahulukan
 * - kata kunci gaji/upah/tukang/lembur -> 'upah' (atau 'gaji_sdm' bila gaji tetap/kantor)
 */
export function classifyCategory(
  text: string,
  rules: RealizationRule[] = [],
): { category: RealizationCategory; confidence: number; isSalarySensitive: boolean } {
  const norm = normalizeLocalText(text).toLowerCase();

  for (const r of rules) {
    if (r.isActive !== false && r.ruleType === 'category' && norm.includes(r.pattern.toLowerCase())) {
      const cat = r.targetValue as RealizationCategory;
      return {
        category: cat,
        confidence: 0.96,
        isSalarySensitive: cat === 'upah' || cat === 'gaji_sdm',
      };
    }
  }

  // Kata kunci SDM/gaji harus dicek dulu agar tidak tertutupi kata lain saat dicampur dalam satu baris
  if (/\b(gaji tetap|gaji bulanan|payroll|tunjangan kantor)\b/.test(norm)) {
    return { category: 'gaji_sdm', confidence: 0.94, isSalarySensitive: true };
  }

  if (/\b(gaji|upah|borongan|tukang|lembur|honor|insentif|bonus|thr|kasbon|pekerja|mandor)\b/.test(norm)) {
    return { category: 'upah', confidence: 0.94, isSalarySensitive: true };
  }

  // Aturan wajib J1: "Tambahan BBM ... 5 hari" tanpa kata gaji/upah tetap masuk kategori bbm
  if (/\b(bbm|bensin|pertalite|pertamax|solar|dexlite|tol|parkir|ongkir|transport)\b/.test(norm)) {
    return { category: 'bbm', confidence: 0.95, isSalarySensitive: false };
  }

  if (/\b(makan|makanan|minum|aqua|galon|kopi|nasi|gorengan|snack|roko|rokok|konsumsi|kawan2)\b/.test(norm)) {
    return { category: 'konsumsi', confidence: 0.9, isSalarySensitive: false };
  }

  if (/\b(spidol|pen|pulpen|sikat|kuas|amplop|atk|meteran|gurinda|gerinda|mata bor|bor|las|gunting)\b/.test(norm)) {
    return { category: 'alat', confidence: 0.85, isSalarySensitive: false };
  }

  if (/\b(admin|pulsa|paket data|listrik|air pdam|sewa kantor|operasional|wifi|internet)\b/.test(norm)) {
    return { category: 'operasional', confidence: 0.85, isSalarySensitive: false };
  }

  if (/\b(engsel|edging|pvc|kabel|sakelar|stop kontak|steker|trafo|housing|lampu|baut|seng|kawat|silikon|pipa|semen|pasir|cat|triplek|hpl|besi|kayu|keramik|paku|amplas)\b/.test(norm)) {
    return { category: 'bahan', confidence: 0.9, isSalarySensitive: false };
  }

  return { category: 'bahan', confidence: 0.55, isSalarySensitive: false };
}

// ---------------- Normalisasi ucapan angka Bahasa Indonesia (J5)

const DIGIT_WORDS: Record<string, number> = {
  nol: 0,
  satu: 1,
  se: 1,
  dua: 2,
  tiga: 3,
  empat: 4,
  lima: 5,
  enam: 6,
  tujuh: 7,
  delapan: 8,
  sembilan: 9,
};

function parseUnderThousandWords(tokens: string[]): number | null {
  if (!tokens.length) return null;
  let total = 0;
  let current = 0;
  let matched = false;

  for (let i = 0; i < tokens.length; i += 1) {
    const w = tokens[i];
    if (w === 'seratus') {
      current += 100;
      matched = true;
    } else if (w === 'sepuluh') {
      current += 10;
      matched = true;
    } else if (w === 'sebelas') {
      current += 11;
      matched = true;
    } else if (w in DIGIT_WORDS) {
      const val = DIGIT_WORDS[w];
      const next = tokens[i + 1];
      if (next === 'ratus') {
        current += val * 100;
        i += 1;
      } else if (next === 'puluh') {
        current += val * 10;
        i += 1;
      } else if (next === 'belas') {
        current += 10 + val;
        i += 1;
      } else {
        current += val;
      }
      matched = true;
    } else if (w === 'ratus') {
      current = (current || 1) * 100;
      matched = true;
    } else if (w === 'puluh') {
      current = (current || 1) * 10;
      matched = true;
    } else if (w === 'belas') {
      current += 10;
      matched = true;
    } else {
      return null;
    }
  }
  total += current;
  return matched ? total : null;
}

const NUMBER_WORD_SET = new Set([
  ...Object.keys(DIGIT_WORDS),
  'sepuluh',
  'sebelas',
  'belas',
  'puluh',
  'ratus',
  'seratus',
  'ribu',
  'seribu',
  'juta',
  'sejuta',
  'koma',
  'setengah',
]);

function evalSpokenNumberPhrase(tokens: string[]): number | null {
  if (!tokens.length) return null;

  // Pola "X setengah juta/ribu" (misal "satu setengah juta" -> 1.500.000)
  const setengahIdx = tokens.indexOf('setengah');
  if (setengahIdx > 0 && setengahIdx === tokens.length - 2) {
    const last = tokens[tokens.length - 1];
    const mult = last === 'juta' ? 1_000_000 : last === 'ribu' ? 1_000 : 1;
    const leftVal = parseUnderThousandWords(tokens.slice(0, setengahIdx));
    if (leftVal !== null && mult > 1) {
      return Math.round((leftVal + 0.5) * mult);
    }
  }

  // Pola "X koma Y juta/ribu": misal "satu koma lima juta" -> 1.5 * 1_000_000
  const komaIdx = tokens.indexOf('koma');
  if (komaIdx > 0 && komaIdx < tokens.length - 1) {
    const last = tokens[tokens.length - 1];
    const mult = last === 'juta' ? 1_000_000 : last === 'ribu' ? 1_000 : 1;
    const endRight = mult > 1 ? tokens.length - 1 : tokens.length;
    const leftVal = parseUnderThousandWords(tokens.slice(0, komaIdx));
    const rightWords = tokens.slice(komaIdx + 1, endRight);
    const rightVal = parseUnderThousandWords(rightWords);
    if (leftVal !== null && rightVal !== null) {
      const decStr = `${leftVal}.${String(rightVal)}`;
      const parsed = Number(decStr);
      if (Number.isFinite(parsed)) return mult > 1 ? Math.round(parsed * mult) : parsed;
    }
  }

  let total = 0;
  let chunk: string[] = [];
  let matchedScale = false;

  for (const w of tokens) {
    if (w === 'sejuta') {
      total += 1_000_000;
      matchedScale = true;
    } else if (w === 'juta') {
      const n = chunk.length ? parseUnderThousandWords(chunk) : 1;
      if (n === null) return null;
      total += n * 1_000_000;
      chunk = [];
      matchedScale = true;
    } else if (w === 'seribu') {
      total += 1_000;
      matchedScale = true;
    } else if (w === 'ribu') {
      const n = chunk.length ? parseUnderThousandWords(chunk) : 1;
      if (n === null) return null;
      total += n * 1_000;
      chunk = [];
      matchedScale = true;
    } else if (w === 'setengah') {
      total += 0.5;
    } else {
      chunk.push(w);
    }
  }

  if (chunk.length) {
    const rem = parseUnderThousandWords(chunk);
    if (rem === null) return null;
    total += rem;
  } else if (!matchedScale && !tokens.includes('setengah')) {
    return null;
  }

  return total > 0 ? total : null;
}

function formatRupiahDots(n: number): string {
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Mengubah hasil transkrip suara bahasa Indonesia menjadi teks angka dan satuan baku yang siap disunting,
 * mis. "seratus dua puluh ribu beli semen dua sak" -> "120.000 beli semen 2 sak",
 * atau "empat setengah hari verita" -> "4.5 hari verita".
 */
export function normalizeSpokenIndonesian(raw: string): string {
  const rawLines = String(raw ?? '').split(/\r?\n/);
  const preCleanedLines = rawLines.map((ln) =>
    normalizeLocalText(ln)
      .replace(/\brupiah\b/gi, '')
      .replace(/\b(\d+)\s+setengah\s+(juta|ribu)\b/gi, (_, a, scale) => {
        const mult = scale.toLowerCase() === 'juta' ? 1_000_000 : 1_000;
        return formatRupiahDots(Math.round((Number(a) + 0.5) * mult));
      })
      .replace(/\b(\d+)\s+setengah\b/gi, (_, a) => `${Number(a)}.5`)
      .replace(/\b(\d+)\s+koma\s+(\d+)\s+(juta|ribu)\b/gi, (_, a, b, scale) => {
        const mult = scale.toLowerCase() === 'juta' ? 1_000_000 : 1_000;
        return formatRupiahDots(Math.round(Number(`${a}.${b}`) * mult));
      })
      .replace(/\b(\d+)\s+koma\s+(\d+)\b/gi, (_, a, b) => `${a}.${b}`)
      .replace(/\b(\d+(?:[.,]\d+)?)\s*(juta|jt)\b/gi, (_, num, _u) => {
        const val = Number(String(num).replace(',', '.'));
        return Number.isFinite(val) ? formatRupiahDots(Math.round(val * 1_000_000)) : `${num} ${_u}`;
      })
      .replace(/\b(\d+(?:[.,]\d+)?)\s*(ribu|rb)\b/gi, (_, num, _u) => {
        const val = Number(String(num).replace(',', '.'));
        return Number.isFinite(val) ? formatRupiahDots(Math.round(val * 1_000)) : `${num} ${_u}`;
      }),
  );

  const normalizedLines = preCleanedLines.map((line) => {
    const words = line.trim().split(/\s+/).filter(Boolean);
    const out: string[] = [];
    let i = 0;
    while (i < words.length) {
      const wLower = words[i].toLowerCase().replace(/[.,!?]+$/, '');
      if (NUMBER_WORD_SET.has(wLower) && wLower !== 'se') {
        let j = i;
        const phrase: string[] = [];
        while (j < words.length) {
          const wl = words[j].toLowerCase().replace(/[.,!?]+$/, '');
          if (NUMBER_WORD_SET.has(wl)) {
            phrase.push(wl);
            j += 1;
          } else {
            break;
          }
        }
        const evaluated = evalSpokenNumberPhrase(phrase);
        if (evaluated !== null && phrase.length >= 1) {
          const isDecimal = !Number.isInteger(evaluated);
          out.push(
            evaluated >= 1000 && !isDecimal
              ? formatRupiahDots(evaluated)
              : String(evaluated),
          );
          i = j;
          continue;
        }
      }
      // Normalisasi satuan lisan ke singkatan baku jika mengikuti angka
      const prevIsNum = out.length > 0 && /^\d[\d.]*$/.test(out[out.length - 1]);
      if (prevIsNum && UNIT_ALIAS_MAP[wLower]) {
        out.push(UNIT_ALIAS_MAP[wLower]);
      } else {
        out.push(words[i]);
      }
      i += 1;
    }
    return out.join(' ');
  });

  return normalizedLines.join('\n').trim();
}
