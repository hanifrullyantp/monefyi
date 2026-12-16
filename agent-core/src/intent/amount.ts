/**
 * Parser nominal bahasa Indonesia (murni, tanpa dependensi runtime — Deno & Web).
 */
export function parseIndonesianAmount(text: string): number | null {
  const lower = String(text ?? '').toLowerCase();
  const jtMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:juta|jt)\b/);
  if (jtMatch) {
    const num = Number(jtMatch[1].replace(',', '.'));
    return Number.isFinite(num) && num > 0 ? Math.round(num * 1_000_000) : null;
  }
  const rbMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:ribu|rb|k)\b/);
  if (rbMatch) {
    const num = Number(rbMatch[1].replace(',', '.'));
    return Number.isFinite(num) && num > 0 ? Math.round(num * 1_000) : null;
  }
  const rpMatch = lower.match(/(?:rp\.?\s*)(\d{1,3}(?:[.,]\d{3})+|\d{4,})/i);
  if (rpMatch) {
    const digits = rpMatch[1].replace(/[.,]/g, '');
    const num = Number(digits);
    return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
  }
  const plainNum = lower.match(/\b(\d{5,})\b/);
  if (plainNum) {
    const num = Number(plainNum[1]);
    return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
  }
  return null;
}
