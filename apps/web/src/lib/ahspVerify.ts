export type VerifyStatus = 'draft' | 'terverifikasi' | 'terverifikasi_massal';
export type VerifiedMap = Record<string, VerifyStatus>;

export function isVerifiedStatus(
  status: string | undefined,
): status is 'terverifikasi' | 'terverifikasi_massal' {
  return status === 'terverifikasi' || status === 'terverifikasi_massal';
}

/**
 * Baca peta verifikasi AHSP dari localStorage.
 * Entri lama tanpa `__v: 2` yang bernilai `'terverifikasi'` diturunkan ke `'terverifikasi_massal'`
 * agar verifikasi massal historis tidak diklaim sebagai verifikasi per-analisis.
 */
export function readVerifiedMap(raw: string | null): VerifiedMap {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const rec = parsed as Record<string, unknown>;
    const isV2 = rec.__v === 2;
    const out: VerifiedMap = {};
    for (const [k, v] of Object.entries(rec)) {
      if (k === '__v' || typeof v !== 'string') continue;
      if (v === 'terverifikasi_massal') {
        out[k] = 'terverifikasi_massal';
      } else if (v === 'terverifikasi') {
        out[k] = isV2 ? 'terverifikasi' : 'terverifikasi_massal';
      } else if (v === 'draft') {
        out[k] = 'draft';
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function serializeVerifiedMap(map: VerifiedMap): string {
  const clean: Record<string, unknown> = { __v: 2 };
  for (const [k, v] of Object.entries(map)) {
    if (k === '__v') continue;
    if (v === 'terverifikasi' || v === 'terverifikasi_massal') {
      clean[k] = v;
    }
  }
  return JSON.stringify(clean);
}

export interface BulkVerifyCandidate {
  id: string;
  jenisAnalisis?: 'se47' | 'se47_diubah' | 'komposit';
  halaman?: string | null;
}

export interface BulkVerifyPlan {
  eligible: string[];
  excluded: {
    komposit: number;
    tanpaHalaman: number;
    sudah: number;
  };
}

/**
 * Rencanakan verifikasi massal: kecualikan analisis komposit (kode A.* atau jenisAnalisis === 'komposit'),
 * baris tanpa nomor halaman SE 47, dan baris yang sudah terverifikasi.
 */
export function planBulkVerify(
  rows: BulkVerifyCandidate[],
  current: VerifiedMap,
): BulkVerifyPlan {
  const eligible: string[] = [];
  const excluded = { komposit: 0, tanpaHalaman: 0, sudah: 0 };

  for (const row of rows) {
    if (isVerifiedStatus(current[row.id])) {
      excluded.sudah++;
      continue;
    }
    if (row.id.startsWith('A.') || row.jenisAnalisis === 'komposit') {
      excluded.komposit++;
      continue;
    }
    const hal = typeof row.halaman === 'string' ? row.halaman.trim() : '';
    if (!hal) {
      excluded.tanpaHalaman++;
      continue;
    }
    eligible.push(row.id);
  }

  return { eligible, excluded };
}

