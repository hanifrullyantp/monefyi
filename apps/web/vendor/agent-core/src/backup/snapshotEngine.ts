import { isTableLockedExcluded } from './catalog.ts';
import { canonicalJsonStringify, gzipCompressText, gzipDecompressToText, sha256Hex } from './checksum.ts';
import { redactRecordForBackup } from './redaction.ts';

export type SnapshotTrigger =
  | 'terjadwal'
  | 'manual'
  | 'sebelum_perubahan_besar'
  | 'sebelum_pemulihan';

export type SnapshotRetentionTier = 'harian' | 'mingguan' | 'bulanan';
export type SnapshotStatus = 'membuat' | 'siap' | 'rusak' | 'kedaluwarsa' | 'dihapus_retensi';

export interface BackupSettingsShape {
  org_id: string;
  scheduled_enabled: boolean;
  schedule_frequency: 'daily' | 'weekly';
  schedule_hour: number;
  schedule_timezone: string;
  retention_daily_days: number;
  retention_weekly_weeks: number;
  retention_monthly_months: number;
  excluded_tables: string[];
  updated_at?: string;
}

export interface SnapshotManifest {
  version: 'fase-i-v1';
  snapshotId: string;
  orgId: string;
  pemicu: SnapshotTrigger;
  periodeKunci: string;
  createdAt: string;
  tables: string[];
  rowCounts: Record<string, number>;
  totalRows: number;
  tableChecksums: Record<string, string>;
  payloadChecksum: string;
  manifestChecksum: string;
}

export interface SnapshotBundle {
  manifest: SnapshotManifest;
  tables: Record<string, Array<Record<string, unknown>>>;
}

export interface SnapshotMetadata {
  id: string;
  org_id: string;
  cakupan: string[];
  dibuat_at: string;
  pemicu: SnapshotTrigger;
  periode_kunci: string;
  tier_retensi: SnapshotRetentionTier;
  status: SnapshotStatus;
  checksum: string;
  manifest_checksum: string;
  jumlah_baris_per_tabel: Record<string, number>;
  total_baris: number;
  ukuran_bytes: number;
  storage_path: string | null;
  verified_at: string | null;
  verification_error: string | null;
  kedaluwarsa_at: string;
}

export const DEFAULT_BACKUP_SETTINGS: Omit<BackupSettingsShape, 'org_id'> = {
  scheduled_enabled: false,
  schedule_frequency: 'daily',
  schedule_hour: 2,
  schedule_timezone: 'Asia/Pontianak',
  retention_daily_days: 14,
  retention_weekly_weeks: 8,
  retention_monthly_months: 12,
  excluded_tables: [],
};

function getZonedDateParts(date: Date, timeZone: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: number;
} {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || 'Asia/Pontianak',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hour12: false,
    });
    const parts = fmt.formatToParts(date);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
    const wdMap: Record<string, number> = {
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
      Sun: 7,
    };
    return {
      year: Number(get('year')) || date.getUTCFullYear(),
      month: Number(get('month')) || date.getUTCMonth() + 1,
      day: Number(get('day')) || date.getUTCDate(),
      hour: Number(get('hour')) % 24,
      minute: Number(get('minute')) || 0,
      weekday: wdMap[get('weekday')] || 1,
    };
  } catch {
    return {
      year: date.getUTCFullYear(),
      month: date.getUTCMonth() + 1,
      day: date.getUTCDate(),
      hour: date.getUTCHours(),
      minute: date.getUTCMinutes(),
      weekday: date.getUTCDay() === 0 ? 7 : date.getUTCDay(),
    };
  }
}

export function buildSnapshotPeriodKey(
  pemicu: SnapshotTrigger,
  now: Date = new Date(),
  timeZone = 'Asia/Pontianak',
  explicitNonce?: string,
): string {
  const p = getZonedDateParts(now, timeZone);
  const pad = (n: number) => String(n).padStart(2, '0');
  const datePart = `${p.year}-${pad(p.month)}-${pad(p.day)}`;
  if (pemicu === 'terjadwal') {
    return datePart;
  }
  const suffix = explicitNonce || `${pad(p.hour)}:${pad(p.minute)}:${pad(now.getUTCSeconds())}:${now.getUTCMilliseconds()}`;
  return `${datePart}T${suffix}`;
}

export function classifyRetentionTier(
  now: Date = new Date(),
  timeZone = 'Asia/Pontianak',
): SnapshotRetentionTier {
  const p = getZonedDateParts(now, timeZone);
  if (p.day === 1) return 'bulanan';
  if (p.weekday === 7) return 'mingguan';
  return 'harian';
}

export function computeExpiryDate(
  tier: SnapshotRetentionTier,
  settings: Partial<BackupSettingsShape>,
  now: Date = new Date(),
): Date {
  const d = new Date(now.getTime());
  if (tier === 'bulanan') {
    const months = Math.max(3, Number(settings.retention_monthly_months ?? 12));
    d.setUTCMonth(d.getUTCMonth() + months);
    return d;
  }
  if (tier === 'mingguan') {
    const weeks = Math.max(2, Number(settings.retention_weekly_weeks ?? 8));
    d.setUTCDate(d.getUTCDate() + weeks * 7);
    return d;
  }
  const days = Math.max(7, Number(settings.retention_daily_days ?? 14));
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

export async function buildSnapshotBundle(params: {
  snapshotId: string;
  orgId: string;
  pemicu: SnapshotTrigger;
  periodeKunci: string;
  createdAt?: string;
  tableData: Record<string, Array<Record<string, unknown>>>;
  sourceRowCounts?: Record<string, number>;
}): Promise<{
  bundle: SnapshotBundle;
  compressedBytes: Uint8Array;
  compressed: boolean;
  canonicalJson: string;
  rowCountsMatchSource: boolean;
}> {
  const createdAt = params.createdAt ?? new Date().toISOString();
  const cleanTables: Record<string, Array<Record<string, unknown>>> = {};
  const rowCounts: Record<string, number> = {};
  const tableChecksums: Record<string, string> = {};
  let totalRows = 0;

  const sortedNames = Object.keys(params.tableData).sort();
  for (const tableName of sortedNames) {
    if (isTableLockedExcluded(tableName)) continue;
    const rawRows = Array.isArray(params.tableData[tableName]) ? params.tableData[tableName] : [];
    const safeRows = rawRows.map((row) => redactRecordForBackup(tableName, row));
    cleanTables[tableName] = safeRows;
    rowCounts[tableName] = safeRows.length;
    totalRows += safeRows.length;
    tableChecksums[tableName] = await sha256Hex(canonicalJsonStringify(safeRows));
  }

  let rowCountsMatchSource = true;
  if (params.sourceRowCounts) {
    for (const [tbl, cnt] of Object.entries(rowCounts)) {
      if (params.sourceRowCounts[tbl] !== undefined && params.sourceRowCounts[tbl] !== cnt) {
        rowCountsMatchSource = false;
      }
    }
  }

  const payloadChecksum = await sha256Hex(canonicalJsonStringify(cleanTables));
  const manifestCore = {
    version: 'fase-i-v1' as const,
    snapshotId: params.snapshotId,
    orgId: params.orgId,
    pemicu: params.pemicu,
    periodeKunci: params.periodeKunci,
    createdAt,
    tables: Object.keys(cleanTables),
    rowCounts,
    totalRows,
    tableChecksums,
    payloadChecksum,
  };
  const manifestChecksum = await sha256Hex(canonicalJsonStringify(manifestCore));

  const bundle: SnapshotBundle = {
    manifest: {
      ...manifestCore,
      manifestChecksum,
    },
    tables: cleanTables,
  };

  const canonicalJson = canonicalJsonStringify(bundle);
  const { bytes: compressedBytes, compressed } = await gzipCompressText(canonicalJson);

  return {
    bundle,
    compressedBytes,
    compressed,
    canonicalJson,
    rowCountsMatchSource,
  };
}

export async function verifySnapshotBundle(params: {
  rawBytesOrBundle: Uint8Array | SnapshotBundle;
  expectedChecksum: string;
  expectedManifestChecksum?: string;
  expectedRowCounts?: Record<string, number>;
}): Promise<{
  ok: boolean;
  status: 'siap' | 'rusak';
  reason?: string;
  bundle?: SnapshotBundle;
}> {
  try {
    let bundle: SnapshotBundle;
    if (params.rawBytesOrBundle instanceof Uint8Array) {
      const text = await gzipDecompressToText(params.rawBytesOrBundle);
      bundle = JSON.parse(text) as SnapshotBundle;
    } else {
      bundle = params.rawBytesOrBundle;
    }

    if (!bundle || !bundle.manifest || !bundle.tables || typeof bundle.tables !== 'object') {
      return { ok: false, status: 'rusak', reason: 'Format berkas snapshot tidak valid atau rusak.' };
    }

    const actualPayloadChecksum = await sha256Hex(canonicalJsonStringify(bundle.tables));
    if (actualPayloadChecksum !== params.expectedChecksum) {
      return {
        ok: false,
        status: 'rusak',
        reason: `Checksum data snapshot tidak cocok (terhitung ${actualPayloadChecksum.slice(0, 12)}, tercatat ${params.expectedChecksum.slice(0, 12)}).`,
      };
    }

    const { manifestChecksum: recordedManifestChecksum, ...manifestCore } = bundle.manifest;
    const actualManifestChecksum = await sha256Hex(canonicalJsonStringify(manifestCore));
    if (
      actualManifestChecksum !== recordedManifestChecksum ||
      (params.expectedManifestChecksum && actualManifestChecksum !== params.expectedManifestChecksum)
    ) {
      return {
        ok: false,
        status: 'rusak',
        reason: 'Checksum manifest snapshot tidak valid.',
      };
    }

    const expectedCounts = params.expectedRowCounts ?? bundle.manifest.rowCounts;
    for (const [tableName, expectedCount] of Object.entries(expectedCounts)) {
      const rows = bundle.tables[tableName];
      const actualCount = Array.isArray(rows) ? rows.length : -1;
      if (actualCount !== expectedCount) {
        return {
          ok: false,
          status: 'rusak',
          reason: `Jumlah baris tabel ${tableName} tidak cocok (${actualCount} vs ${expectedCount}).`,
        };
      }
      if (bundle.manifest.tableChecksums[tableName]) {
        const tblSum = await sha256Hex(canonicalJsonStringify(rows ?? []));
        if (tblSum !== bundle.manifest.tableChecksums[tableName]) {
          return {
            ok: false,
            status: 'rusak',
            reason: `Checksum tabel ${tableName} rusak.`,
          };
        }
      }
    }

    return { ok: true, status: 'siap', bundle };
  } catch (err) {
    return {
      ok: false,
      status: 'rusak',
      reason: err instanceof Error ? err.message : 'Gagal membaca atau memverifikasi snapshot.',
    };
  }
}

export function assertSnapshotUsableForRestore(meta: Pick<SnapshotMetadata, 'status' | 'id'>): void {
  if (meta.status !== 'siap') {
    if (meta.status === 'rusak') {
      throw new Error('Snapshot rusak dan tidak bisa dipakai untuk pemulihan.');
    }
    if (meta.status === 'kedaluwarsa' || meta.status === 'dihapus_retensi') {
      throw new Error('Snapshot sudah kedaluwarsa dan tidak bisa dipakai untuk pemulihan.');
    }
    throw new Error('Snapshot belum siap untuk pemulihan.');
  }
}
