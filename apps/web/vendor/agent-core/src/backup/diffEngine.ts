import { getTableDisplayLabel } from './catalog.ts';
import { canonicalJsonStringify } from './checksum.ts';
import type { SnapshotMetadata } from './snapshotEngine.ts';

export interface TableDiffEntry {
  tableName: string;
  displayLabel: string;
  snapshotCount: number;
  currentCount: number;
  added: number;
  modified: number;
  deleted: number;
  sampleChangedIds: string[];
}

export interface SnapshotDiffSummary {
  snapshotTimestampLabel: string;
  totalAdded: number;
  totalModified: number;
  totalDeleted: number;
  tables: TableDiffEntry[];
  plainSummaryId: string;
}

function rowKey(row: Record<string, unknown>, idx: number): string {
  if (typeof row.id === 'string' && row.id) return row.id;
  if (typeof row.org_id === 'string' && row.org_id) return row.org_id;
  return `row-${idx}`;
}

export function computeSnapshotDiff(params: {
  snapshotTables: Record<string, Array<Record<string, unknown>>>;
  liveTables: Record<string, Array<Record<string, unknown>>>;
  snapshotTimestampLabel: string;
}): SnapshotDiffSummary {
  const allTableNames = Array.from(
    new Set([...Object.keys(params.snapshotTables), ...Object.keys(params.liveTables)]),
  ).sort();

  const tables: TableDiffEntry[] = [];
  let totalAdded = 0;
  let totalModified = 0;
  let totalDeleted = 0;

  for (const tableName of allTableNames) {
    const snapRows = params.snapshotTables[tableName] ?? [];
    const liveRows = params.liveTables[tableName] ?? [];

    const snapMap = new Map<string, string>();
    snapRows.forEach((r, i) => {
      snapMap.set(rowKey(r, i), canonicalJsonStringify(r));
    });

    const liveMap = new Map<string, string>();
    liveRows.forEach((r, i) => {
      liveMap.set(rowKey(r, i), canonicalJsonStringify(r));
    });

    let added = 0;
    let modified = 0;
    let deleted = 0;
    const sampleChangedIds: string[] = [];

    // Perbandingan: "ditambah" artinya ada di data sekarang tapi belum ada di snapshot;
    // "dihapus" artinya ada di snapshot tapi sudah tidak ada di data sekarang.
    for (const [k, liveSig] of liveMap.entries()) {
      const snapSig = snapMap.get(k);
      if (snapSig === undefined) {
        added++;
        if (sampleChangedIds.length < 5) sampleChangedIds.push(k);
      } else if (snapSig !== liveSig) {
        modified++;
        if (sampleChangedIds.length < 5) sampleChangedIds.push(k);
      }
    }

    for (const k of snapMap.keys()) {
      if (!liveMap.has(k)) {
        deleted++;
        if (sampleChangedIds.length < 5) sampleChangedIds.push(k);
      }
    }

    totalAdded += added;
    totalModified += modified;
    totalDeleted += deleted;

    tables.push({
      tableName,
      displayLabel: getTableDisplayLabel(tableName),
      snapshotCount: snapRows.length,
      currentCount: liveRows.length,
      added,
      modified,
      deleted,
      sampleChangedIds,
    });
  }

  const changedTables = tables.filter((t) => t.added > 0 || t.modified > 0 || t.deleted > 0);
  const plainSummaryId =
    changedTables.length === 0
      ? `Tidak ada perbedaan antara data per ${params.snapshotTimestampLabel} dan kondisi saat ini.`
      : `Dibandingkan dengan ${params.snapshotTimestampLabel}, saat ini ada ${totalAdded} data baru, ${totalModified} data berubah, dan ${totalDeleted} data terhapus di ${changedTables.length} bagian (${changedTables
          .slice(0, 4)
          .map((t) => t.displayLabel)
          .join(', ')}${changedTables.length > 4 ? ', dll.' : ''}).`;

  return {
    snapshotTimestampLabel: params.snapshotTimestampLabel,
    totalAdded,
    totalModified,
    totalDeleted,
    tables,
    plainSummaryId,
  };
}

export function findNearestSnapshotBefore<T extends Pick<SnapshotMetadata, 'id' | 'dibuat_at' | 'status'>>(
  snapshots: T[],
  targetIso: string,
): {
  exactOrBefore: T | null;
  nearestAny: T | null;
} {
  const targetMs = new Date(targetIso).getTime();
  if (!Number.isFinite(targetMs)) {
    return { exactOrBefore: null, nearestAny: null };
  }

  const ready = snapshots
    .filter((s) => s.status === 'siap')
    .sort((a, b) => new Date(b.dibuat_at).getTime() - new Date(a.dibuat_at).getTime());

  if (ready.length === 0) {
    return { exactOrBefore: null, nearestAny: null };
  }

  const exactOrBefore = ready.find((s) => new Date(s.dibuat_at).getTime() <= targetMs) ?? null;

  let nearestAny = ready[0];
  let bestDiff = Math.abs(new Date(ready[0].dibuat_at).getTime() - targetMs);
  for (const s of ready) {
    const diff = Math.abs(new Date(s.dibuat_at).getTime() - targetMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      nearestAny = s;
    }
  }

  return { exactOrBefore, nearestAny };
}
