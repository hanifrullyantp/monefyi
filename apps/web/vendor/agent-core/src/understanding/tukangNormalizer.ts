/**
 * AUD-007 / AUD-011 — Normalisasi bahasa tukang lapangan.
 *
 * Murni & deterministik (tanpa IO) supaya bisa dipakai di web, Edge Function, maupun tes.
 * Tiga tanggung jawab:
 * 1. `normalizeTukangAmountText` — siapkan teks sebelum scan nominal: buang token tanggal,
 *    dimensi/kode, lalu ubah uang lisan & slang lapangan menjadi angka.
 * 2. `parseMultiplicationAmount` — pola perkalian `10 sak @66rb` → 660000.
 * 3. `normalizeTukangUnits` — satuan lapangan: srit → 1 rit, zak → sak, dst.
 */

/** Tanggal: 19/12/2026, 2026-12-19, 19-12-26 */
const DATE_TOKEN_RE = /\b\d{1,4}\s*[/\-.]\s*\d{1,2}\s*[/\-.]\s*\d{2,4}\b/g;
/** `tgl 14 des 2026` / `tanggal 19 desember 2026` */
const TGL_WORDS_RE = /\b(?:tgl|tanggal)\s+\d{1,2}\s+(?:januari|feb(?:ruari)?|maret|apr(?:il)?|mei|juni|juli|agt?|agustus|sep(?:tember)?|okt(?:ober)?|nov(?:ember)?|des(?:ember)?)\s+\d{2,4}\b/gi;
/** Dimensi / ukuran / kode setelah angka: `4000 mm`, `1200 cm`, `kode 1505` */
const UNIT_DIMENSION_RE = /\b(\d+(?:[.,]\d+)?)\s*(?:mm|cm|km|m2|m3|mp|watt|w|va|volt|mm)\b/gi;
const KODE_REF_RE = /\b(?:kode|kode item|item)\s*(?:no\.?\s*)?(\d{3,})\b/gi;

const MONTH_WORDS: Record<string, number> = {
  januari: 1,
  feb: 2,
  februari: 2,
  maret: 3,
  apr: 4,
  april: 4,
  mei: 5,
  juni: 6,
  juli: 7,
  agt: 8,
  agustus: 8,
  sep: 9,
  september: 9,
  okt: 10,
  oktober: 10,
  nov: 11,
  november: 11,
  des: 12,
  desember: 12,
};

const NUMBER_WORDS: Record<string, number> = {
  nol: 0,
  satu: 1,
  dua: 2,
  tiga: 3,
  empat: 4,
  lima: 5,
  enam: 6,
  tujuh: 7,
  delapan: 8,
  sembilan: 9,
  sepuluh: 10,
  sebelas: 11,
  seratus: 100,
  seribu: 1000,
  sejuta: 1_000_000,
  'dua puluh': 20,
  'tiga puluh': 30,
  'empat puluh': 40,
  'lima puluh': 50,
  'enam puluh': 60,
  'tujuh puluh': 70,
  'delapan puluh': 80,
  'sembilan puluh': 90,
  ratus: 100,
  ribu: 1000,
  juta: 1_000_000,
};

function escapeRe(v: string): string {
  return v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Ganti token tanggal/dimensi/kode dengan placeholder supaya tidak tertangkap scan nominal. */
export function protectNonAmountTokens(text: string): { masked: string; restore: (s: string) => string } {
  const vault: string[] = [];
  const stash = (m: string): string => {
    vault.push(m);
    return `\u0000${vault.length - 1}\u0000`;
  };
  const masked = String(text ?? '')
    .replace(DATE_TOKEN_RE, stash)
    .replace(TGL_WORDS_RE, stash)
    .replace(UNIT_DIMENSION_RE, stash)
    .replace(KODE_REF_RE, stash);
  return {
    masked,
    restore: (s: string) => s.replace(/\u0000(\d+)\u0000/g, (_all, i) => vault[Number(i)] ?? ''),
  };
}

/** True bila token angka 4+ digit adalah bagian dari tanggal/dimensi/kode (bukan nominal). */
export function looksLikeDateOrDimensionToken(text: string, token: string): boolean {
  const idx = text.indexOf(token);
  if (idx < 0) return false;
  const around = text.slice(Math.max(0, idx - 24), idx + token.length + 12);
  if (DATE_TOKEN_RE.test(around) || TGL_WORDS_RE.test(around)) return true;
  if (/\b(?:kode|item)\s*(?:no\.?\s*)?$/.test(around)) return true;
  if (/\d+(?:[.,]\d+)?\s*$/.test(around) && /\b(?:mm|cm|km|m2|m3|mp|watt|va|volt)\b/i.test(text.slice(idx + token.length, idx + token.length + 8))) {
    return true;
  }
  return false;
}

/** `setengah juta`, `cepek lima puluh`, `dua setengah juta`, `lima puluh ribu`, dst. → angka. */
export function parseSpokenMoney(text: string): number | null {
  const lower = String(text ?? '')
    .toLowerCase()
    .replace(/\bsetengah\b/g, ' setengah ');
  const before = lower;
  if (/\b(?:satu|1)\s+setengah\s+(?:juta|jt)\b/.test(before)) return 1_500_000;
  if (/\b(?:dua|2)\s+setengah\s+(?:juta|jt)\b/.test(before)) return 2_500_000;
  if (/\b(?:tiga|3)\s+setengah\s+(?:juta|jt)\b/.test(before)) return 3_500_000;
  if (/\bsetengah\s+(?:juta|jt|miliar|m)\b/.test(before)) {
    if (/\bsetengah\s+miliar\b/.test(before)) return 500_000_000;
    return 500_000;
  }
  if (/\bcepek\s*(?:an)?\s*(?:lima\s*puluh|50)\b/.test(before)) return 150_000;
  if (/\bcepek\s*(?:an)?\s*(?:dua|2)\b/.test(before)) return 120_000;
  if (/\bcepek\s*(?:an)?\s*(?:tiga|3)\b/.test(before)) return 130_000;
  if (/\bcepek\s*(?:an)?\s*(?:empat|4)\b/.test(before)) return 140_000;
  if (/\bcepek\s*(?:an)?\s*(?:enam|6)\b/.test(before)) return 160_000;
  if (/\bcepek\s*(?:an)?\s*(?:tujuh|7)\b/.test(before)) return 170_000;
  if (/\bcepek\s*(?:an)?\s*(?:delapan|8)\b/.test(before)) return 180_000;
  if (/\bcepek\s*(?:an)?\s*(?:sembilan|9)\b/.test(before)) return 190_000;
  if (/\bcepek\s*(?:an)?\b/.test(before)) return 100_000;
  if (/\bgopek\s*(?:an)?\b/.test(before)) return 500_000;
  if (/\bnekok?\s*(?:an)?\b/.test(before)) return 200_000;
  if (/\bcekong?\s*(?:an)?\b/.test(before)) return 300_000;
  if (/\bpocok?\s*(?:an)?\b/.test(before)) return 400_000;
  if (/\brekok?\s*(?:an)?\b/.test(before)) return 900_000;

  // Angka kata bahasa Indonesia: "lima puluh ribu", "seratus lima puluh ribu", "dua juta seratus ribu".
  if (/\b(?:ribu|juta|miliar)\b/.test(lower)) {
    let total = 0;
    let current = 0;
    let last = 0;
    const flushDigit = () => {
      if (last !== 0) {
        current += last;
        last = 0;
      }
    };
    for (const w of lower.split(/[^a-z]+/)) {
      if (!w || w === 'dan' || w === 'rp' || w === 'rupiah') continue;
      if (w === 'puluh') {
        current += (last || 1) * 10;
        last = 0;
        continue;
      }
      if (w === 'belas') {
        current += (last || 1) + 10;
        last = 0;
        continue;
      }
      if (w === 'ratus') {
        current += (last || 1) * 100;
        last = 0;
        continue;
      }
      if (w === 'seratus') {
        current += 100;
        continue;
      }
      if (w === 'sepuluh') {
        current += 10;
        continue;
      }
      if (w === 'sebelas') {
        current += 11;
        continue;
      }
      if (w === 'seribu' || w === 'sejuta') {
        flushDigit();
        const scale = w === 'seribu' ? 1_000 : 1_000_000;
        total += (current || 1) * scale;
        current = 0;
        continue;
      }
      if (w === 'ribu' || w === 'juta' || w === 'miliar') {
        flushDigit();
        const scale = w === 'ribu' ? 1_000 : w === 'juta' ? 1_000_000 : 1_000_000_000;
        total += (current || 1) * scale;
        current = 0;
        continue;
      }
      const n = NUMBER_WORDS[w];
      if (n !== undefined && n >= 1 && n <= 9) {
        flushDigit();
        last = n;
      }
    }
    flushDigit();
    total += current;
    if (total > 0) return total;
  }
  return null;
}

/**
 * Pola perkalian lapangan: `10 sak @66rb`, `6 hr x 150rb`, `10 sak satunya 65rb`,
 * `3 batang per batang 40rb` → total (bukan harga satuan).
 */
export function parseMultiplicationAmount(text: string): number | null {
  const lower = String(text ?? '').toLowerCase();
  const m = lower.match(
    /(\d+(?:[.,]\d+)?)\s*([a-z]{1,6})?\s*(?:@|x\b|kali\b|satunya\b|per\s+[a-z]{1,6})\s*(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(juta|jt|ribu|rb|k)?\b/,
  );
  if (!m) return null;
  const qty = Number(m[1].replace(',', '.'));
  const price = Number(m[3].replace(',', '.'));
  if (!Number.isFinite(qty) || !Number.isFinite(price) || qty <= 0 || price <= 0) return null;
  const scale = m[4] ? (/^(juta|jt)$/.test(m[4]) ? 1_000_000 : 1_000) : 1;
  return Math.round(qty * price * scale);
}

/** Angka murni 4+ digit setelah token tanggal/dimensi dibuang (dipakai fallback WA). */
export function parsePlainWaAmount(text: string): number | null {
  const { masked } = protectNonAmountTokens(String(text ?? ''));
  const m = masked.match(/\b(\d{4,})\b/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Satuan lapangan → kanonik: srit→1 rit, zak→sak, lonjor→btg, keping→lbr, semeter→1 m. */
export function normalizeTukangUnits(text: string): string {
  let t = String(text ?? '');
  t = t.replace(/\b(?:stgh|setengah)\s+rit\b/gi, '0.5 rit');
  t = t.replace(/(\b\d+(?:[.,]\d+)?\s*)?\bs(?:e)?rit\b/gi, (_m0, num: string | undefined) =>
    num ? `${num.trim()} rit` : '1 rit'
  );
  t = t.replace(/\bsemeter\b/gi, '1 m');
  t = t.replace(/\bzak\b/gi, 'sak');
  t = t.replace(/\blonjor\b/gi, 'btg');
  t = t.replace(/\bkeping\b/gi, 'lbr');
  return t;
}

/**
 * Pipeline penuh: normalisasi satuan + uang lisan menjadi bentuk yang siap diparse
 * parser nominal (`parseIndonesianAmount` / `parseShorthandAmount`).
 */
export function normalizeTukangText(text: string): string {
  const { masked, restore } = protectNonAmountTokens(String(text ?? ''));
  let out = masked;
  out = normalizeTukangUnits(out);
  out = out
    .replace(/\b(?:plapon|palfon)\b/gi, 'plafon')
    .replace(/\bkramik\b/gi, 'keramik')
    .replace(/\bkanop\b/gi, 'kanopi')
    .replace(/\bacian\b/gi, 'plester aci')
    .replace(/\bingin\s+pasang\b/gi, 'pasang');
  // Uang lisan → angka eksplisit dengan satuan "rp" supaya parser utama mengenali.
  const spoken = parseSpokenMoney(out);
  if (spoken !== null && !/\b(?:rp|ribu|rb|juta|jt|k)\b/i.test(out)) {
    out = `${out} ${spoken} rp`;
  }
  return restore(out);
}

/** Versi ringkas untuk regex gabungan: hapus angka kata/slang tanpa mengubah teks asli. */
export function hasSpokenMoney(text: string): boolean {
  return parseSpokenMoney(String(text ?? '')) !== null;
}

export const TUKANG_MULTIPLICATION_HINT_RE =
  /\d+(?:[.,]\d+)?\s*[a-z]{0,6}\s*(?:@|x\b|kali\b|satunya\b|per\s+[a-z]{1,6})\s*(?:rp\.?\s*)?\d/i;

export { escapeRe };
