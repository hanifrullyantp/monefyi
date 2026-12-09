/**
 * Fase H3 tahap 6 — Verifikasi otomatis jawaban sebelum keluar.
 * - Angka di teks harus ada di bukti (toleransi pembulatan juta/ribu & persen).
 * - Tidak boleh ada janji eksekusi ("sudah saya ubah") tanpa kartu tindakan.
 * - Tidak boleh mengandung istilah kebijakan batas (dicek DLP terpisah).
 */

export type VerifyInput = {
  text: string;
  evidenceNumbers: number[];
  hasActionCard: boolean;
};

export type VerifyResult = { ok: boolean; problems: string[] };

const NUM_RE = /(?:rp\.?\s*)?(-?\d{1,3}(?:[.,]\d{3})+(?:,\d+)?|-?\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu|m|miliar|milyar|%)?/gi;

function parseIdNumber(raw: string, unit?: string): number | null {
  let s = raw.trim();
  // 1.250.000 atau 1,250,000 → ribuan; 1,5 → desimal
  if (/^-?\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '');
  else s = s.replace(',', '.');
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  const u = (unit ?? '').toLowerCase();
  if (u === 'jt' || u === 'juta') return n * 1_000_000;
  if (u === 'rb' || u === 'ribu') return n * 1_000;
  if (u === 'm' || u === 'miliar' || u === 'milyar') return n * 1_000_000_000;
  return n;
}

function near(a: number, b: number): boolean {
  if (a === b) return true;
  const diff = Math.abs(a - b);
  const scale = Math.max(Math.abs(a), Math.abs(b));
  if (scale >= 1_000_000) return diff <= Math.max(0.051 * 1_000_000, scale * 0.005); // pembulatan 1 desimal juta
  if (scale >= 1_000) return diff <= 500;
  return diff <= 0.51; // persen/angka kecil dibulatkan
}

/** Angka "aman" yang tak perlu bukti: tahun, nomor urut kecil, tanggal (kecuali berskala uang). */
function isBenign(n: number, raw: string, unit: string): boolean {
  if (/^(jt|juta|rb|ribu|m|miliar|milyar)$/i.test(unit)) return false;
  if (Number.isInteger(n) && n >= 0 && n <= 12) return true;
  if (Number.isInteger(n) && n >= 1990 && n <= 2100) return true;
  if (/^\d{1,2}$/.test(raw)) return true; // tanggal/hari
  return false;
}

export function extractNumbers(text: string): Array<{ raw: string; value: number; unit: string }> {
  const out: Array<{ raw: string; value: number; unit: string }> = [];
  const cleaned = String(text ?? '').replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ');
  for (const m of cleaned.matchAll(NUM_RE)) {
    const unit = (m[2] ?? '').toLowerCase();
    const v = parseIdNumber(m[1], unit);
    if (v === null) continue;
    out.push({ raw: m[1], value: v, unit });
  }
  return out;
}

export function verifyAnswer(input: VerifyInput): VerifyResult {
  const problems: string[] = [];
  const ev = input.evidenceNumbers.filter((n) => Number.isFinite(n));
  for (const { raw, value, unit } of extractNumbers(input.text)) {
    if (isBenign(value, raw, unit)) continue;
    const okNum = ev.some((e) => near(e, value) || near(e, Math.abs(value)) || near(Math.round(e * 10) / 10, value));
    if (!okNum) problems.push(`angka_tanpa_bukti:${raw}`);
  }
  if (!input.hasActionCard && /\b(sudah|telah) (saya )?(ubah|hapus|catat|kirim|buat|bayar|transfer|simpan)(kan)?\b/i.test(input.text)) {
    problems.push('klaim_eksekusi_tanpa_kartu');
  }
  return { ok: problems.length === 0, problems };
}
