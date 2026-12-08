import type {
  AgentActionAuditItem,
  ReversibleUndoItem,
} from '../../services/agentOfficeService';
import {
  CORE_TO_HQ_AGENT,
  type AgentId,
  type LogEntry,
} from './futuristicAdapter';
import {
  formatActivityDateTime,
  humanizeActivityLabel,
} from './honestNumberFormat';

export type ActivityRowType = 'done' | 'alert' | 'approve' | 'info';

export interface UnifiedLogRow {
  id: string;
  time: string;
  agentId: AgentId;
  title: string;
  detail: string;
  statusLabel: string;
  type: ActivityRowType;
  undoId?: string;
  undoEntity?: string;
  groupedUndoIds?: Array<{ id: string; time: string; entity?: string }>;
  amountRupiah?: number | null;
  repeatCount?: number;
}

function canonicalTitleKey(title: string): string {
  return String(title || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function mapAuditStatus(statusRaw: string): {
  statusLabel: string;
  type: ActivityRowType;
} {
  const statusLower = String(statusRaw || '').toLowerCase();
  const type: ActivityRowType =
    statusLower === 'rejected' || statusLower === 'failed'
      ? 'alert'
      : statusLower === 'approved' || statusLower === 'executed'
        ? 'approve'
        : statusLower === 'undone'
          ? 'info'
          : 'done';

  const statusLabel =
    statusLower === 'executed'
      ? 'Selesai'
      : statusLower === 'approved'
        ? 'Disetujui'
        : statusLower === 'rejected'
          ? 'Ditolak'
          : statusLower === 'undone'
            ? 'Dibatalkan'
            : statusRaw || 'Info';

  return { statusLabel, type };
}

/**
 * Menyatukan baris Undo, log audit, dan log asisten menjadi daftar tanpa duplikasi.
 * Baris dengan judul yang sama (termasuk item Bisa dibatalkan / `buat_tugas_tindak_lanjut` berulang)
 * digabung menjadi 1 baris ringkas agar tidak memenuhi layar dengan entri kembar.
 */
export function buildDeduplicatedActivityRows(params: {
  logs: LogEntry[];
  auditLog?: AgentActionAuditItem[];
  reversibleUndoList?: ReversibleUndoItem[];
}): UnifiedLogRow[] {
  const { logs = [], auditLog = [], reversibleUndoList = [] } = params;

  const grouped: UnifiedLogRow[] = [];
  const indexByTitleKey = new Map<string, number>();

  // 1. Proses entri yang bisa dibatalkan, digabung berdasarkan judul kanonik
  for (const u of reversibleUndoList) {
    const title = humanizeActivityLabel(u.label);
    const key = canonicalTitleKey(title);
    const time = formatActivityDateTime(u.createdAt);
    const entity = `${u.entityType}:${u.entityId}`;
    const existingIdx = indexByTitleKey.get(key);

    if (existingIdx !== undefined) {
      const existing = grouped[existingIdx];
      const nextUndoIds = [
        ...(existing.groupedUndoIds ?? []),
        { id: u.id, time, entity },
      ];
      grouped[existingIdx] = {
        ...existing,
        groupedUndoIds: nextUndoIds,
        repeatCount: nextUndoIds.length,
        detail: `${nextUndoIds.length} tindakan identik (${title}) diringkas menjadi satu agar mudah ditinjau. Pembatalan akan mengembalikan perubahan terbaru.`,
      };
    } else {
      indexByTitleKey.set(key, grouped.length);
      grouped.push({
        id: `undo-${u.id}`,
        time,
        agentId: 'gm',
        title,
        detail: 'Perubahan ini masih dapat dibatalkan kapan saja sebelum masa berlaku habis.',
        statusLabel: 'Bisa dibatalkan',
        type: 'approve',
        undoId: u.id,
        undoEntity: entity,
        groupedUndoIds: [{ id: u.id, time, entity }],
        repeatCount: 1,
      });
    }
  }

  // 2. Proses auditLog & logs, gabungkan bila judulnya identik dengan baris yang sudah ada
  const nonUndoEntries: Array<{
    id: string;
    time: string;
    agentId: AgentId;
    title: string;
    detail: string;
    statusLabel: string;
    type: ActivityRowType;
    amountRupiah?: number | null;
  }> = [];

  for (const a of auditLog) {
    const agentId = CORE_TO_HQ_AGENT[a.agentId] ?? 'gm';
    const mapped = mapAuditStatus(a.status);
    nonUndoEntries.push({
      id: `audit-${a.id}`,
      time: formatActivityDateTime(a.createdAt),
      agentId,
      title: humanizeActivityLabel(a.summary),
      detail: a.explanation || 'Tercatat otomatis oleh asisten usaha.',
      statusLabel: mapped.statusLabel,
      type: mapped.type,
      amountRupiah: a.amountRupiah,
    });
  }

  for (const l of logs) {
    nonUndoEntries.push({
      id: `log-${l.id}`,
      time: l.time || 'Baru saja',
      agentId: l.agentId,
      title: humanizeActivityLabel(l.text),
      detail: 'Aktivitas operasional yang tercatat otomatis.',
      statusLabel:
        l.type === 'approve'
          ? 'Disetujui'
          : l.type === 'alert'
            ? 'Perhatian'
            : l.type === 'done'
              ? 'Selesai'
              : 'Info',
      type: l.type,
    });
  }

  for (const row of nonUndoEntries) {
    const key = canonicalTitleKey(row.title);
    const existingIdx = indexByTitleKey.get(key);

    if (existingIdx !== undefined) {
      const existing = grouped[existingIdx];
      // Bila baris sudah berasal dari reversibleUndoList (aksi yang sama), jangan tambah baris baru maupun menggandakan hitungan undo
      if (existing.undoId) {
        grouped[existingIdx] = {
          ...existing,
          agentId: existing.agentId === 'gm' && row.agentId !== 'gm' ? row.agentId : existing.agentId,
          amountRupiah: existing.amountRupiah ?? row.amountRupiah,
        };
      } else {
        grouped[existingIdx] = {
          ...existing,
          repeatCount: (existing.repeatCount ?? 1) + 1,
        };
      }
      continue;
    }

    indexByTitleKey.set(key, grouped.length);
    grouped.push({
      ...row,
      repeatCount: 1,
    });
  }

  return grouped;
}
