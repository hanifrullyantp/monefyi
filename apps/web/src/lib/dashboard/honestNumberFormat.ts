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

const KNOWN_ACTIVITY_LABELS: Record<string, string> = {
  buat_tugas_tindak_lanjut: 'Membuat tugas tindak lanjut',
  tagih_piutang: 'Menyiapkan pengingat tagihan pelanggan',
  kirim_pengingat_wa: 'Menyiapkan draf pesan pengingat WhatsApp',
  catat_belanja: 'Mencatat belanja proyek / kantor',
  update_progres_proyek: 'Memperbarui progres pekerjaan proyek',
  periksa_rab_proyek: 'Memeriksa kelengkapan rencana anggaran biaya',
  rapikan_data_bisnis: 'Merapikan data administrasi bisnis',
  tutup_piutang_lunas: 'Menandai tagihan sudah lunas',
  tandai_belanja_internal: 'Memindahkan catatan internal ke daftar belanja',
};

/**
 * Mengubah nama fungsi atau identifier snake_case (mis. "buat_tugas_tindak_lanjut")
 * menjadi kalimat bahasa Indonesia sederhana yang mudah dipahami pengguna awam.
 */
export function humanizeActivityLabel(rawText: string | null | undefined): string {
  const clean = String(rawText || '').trim();
  if (!clean) return 'Aktivitas sistem';

  const normalizedKey = clean.toLowerCase().replace(/\s+/g, '_');
  if (KNOWN_ACTIVITY_LABELS[normalizedKey]) {
    return KNOWN_ACTIVITY_LABELS[normalizedKey];
  }

  for (const [key, label] of Object.entries(KNOWN_ACTIVITY_LABELS)) {
    if (clean.toLowerCase().includes(key)) {
      const remainder = clean
        .replace(new RegExp(key, 'ig'), '')
        .replace(/^[:\s\-–—]+|[:\s\-–—]+$/g, '')
        .trim();
      return remainder ? `${label} · ${remainder}` : label;
    }
  }

  if (/^[a-z0-9_]+$/.test(clean) && clean.includes('_')) {
    const words = clean.split('_').filter(Boolean);
    const sentence = words.join(' ');
    return sentence.charAt(0).toUpperCase() + sentence.slice(1);
  }

  return clean;
}

/**
 * Memformat tanggal & jam singkat untuk riwayat aktivitas (contoh: "6 Des · 23.22").
 */
export function formatActivityDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Baru saja';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const datePart = d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
  });
  const timePart = d.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${datePart} · ${timePart}`;
}
