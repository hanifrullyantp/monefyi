/**
 * Pemformat angka jujur berbahasa Indonesia untuk Dashboard Froyek.
 * Aturan wajib (B3):
 * - Di bawah Rp 1.000.000 tampilkan penuh (mis. Rp 50.000, Rp 450.000) tanpa pembulatan ke ribuan.
 * - Rp 1.000.000 s.d. < Rp 1.000.000.000 tampilkan 1 desimal jujur (mis. Rp 1,5 jt untuk 1.504.000, bukan Rp 2 jt).
 * - >= Rp 1.000.000.000 tampilkan 2 desimal (mis. Rp 1,25 M).
 * - Untuk nilai keputusan/tagihan, opsi { exact: true } selalu menampilkan angka penuh (Rp 1.504.000).
 */
export function formatHonestIdr(
  amount: number,
  opts?: { exact?: boolean },
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);

  if (opts?.exact || abs < 1_000_000) {
    return `${sign}Rp ${Math.round(abs).toLocaleString('id-ID')}`;
  }

  if (abs >= 1_000_000_000) {
    const billions = Math.round((abs / 1_000_000_000) * 100) / 100;
    const formatted = billions.toFixed(2).replace('.', ',');
    return `${sign}Rp ${formatted} M`;
  }

  const millions = Math.round((abs / 1_000_000) * 10) / 10;
  const formatted = Number.isInteger(millions)
    ? String(millions)
    : millions.toFixed(1).replace('.', ',');
  return `${sign}Rp ${formatted} jt`;
}

/**
 * Menghasilkan label waktu pembaruan yang mudah dipahami manusia awam.
 */
export function formatUpdatedAgo(
  iso: string | null | undefined,
  nowMs = Date.now(),
): string {
  if (!iso) return 'Diperbarui baru saja';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return 'Diperbarui baru saja';
  const diffMin = Math.max(0, Math.floor((nowMs - parsed) / 60_000));
  if (diffMin < 1) return 'Diperbarui baru saja';
  if (diffMin < 60) return `Diperbarui ${diffMin} menit lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Diperbarui ${diffHr} jam lalu`;
  const diffDay = Math.floor(diffHr / 24);
  return `Diperbarui ${diffDay} hari lalu`;
}

export function isMetricStale(
  iso: string | null | undefined,
  staleAfterMinutes = 60,
  nowMs = Date.now(),
): boolean {
  if (!iso) return false;
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return false;
  return (nowMs - parsed) / 60_000 > staleAfterMinutes;
}

/**
 * Penjaga kewajaran angka: menandai bila angka turunan lebih besar dari angka induknya.
 */
export function checkMetricSanity(
  derivedValue: number | null | undefined,
  parentValue: number | null | undefined,
  label: string,
): { ok: boolean; warning?: string } {
  if (
    derivedValue == null ||
    parentValue == null ||
    !Number.isFinite(derivedValue) ||
    !Number.isFinite(parentValue)
  ) {
    return { ok: true };
  }
  if (parentValue > 0 && derivedValue > parentValue) {
    return {
      ok: false,
      warning: `${label} (${formatHonestIdr(derivedValue)}) melebihi total induknya (${formatHonestIdr(parentValue)}) — periksa rincian cakupan data.`,
    };
  }
  return { ok: true };
}

/**
 * Merapikan nama sapaan pengguna agar tidak terlihat seperti potongan email (mis. "hanif.rullyant." -> "Hanif").
 */
export function formatFriendlyUserName(
  rawName: string | null | undefined,
  email?: string | null,
): string {
  const clean = String(rawName || '')
    .trim()
    .replace(/\.+$/, '');
  if (clean && !clean.includes('@') && !clean.includes('.')) {
    return clean;
  }
  const source = clean || String(email || '').split('@')[0] || 'Pemilik Usaha';
  const firstToken = source
    .split(/[._\-\s]+/)
    .map((s) => s.trim())
    .find(Boolean);
  if (!firstToken) return 'Pemilik Usaha';
  return firstToken.charAt(0).toUpperCase() + firstToken.slice(1);
}
