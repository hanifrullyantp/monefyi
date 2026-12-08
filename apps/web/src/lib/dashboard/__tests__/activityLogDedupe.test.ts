import { describe, expect, it } from 'vitest';
import { buildDeduplicatedActivityRows } from '../activityLogDedupe';
import type {
  AgentActionAuditItem,
  ReversibleUndoItem,
} from '../../../services/agentOfficeService';
import type { LogEntry } from '../futuristicAdapter';

describe('activityLogDedupe', () => {
  it('collapses 5 identical buat_tugas_tindak_lanjut undo entries into a single row', () => {
    const reversibleUndoList: ReversibleUndoItem[] = Array.from({ length: 5 }, (_, i) => ({
      id: `undo-${i + 1}`,
      kind: 'reversible_undo',
      actionType: 'bon_review',
      label: 'buat_tugas_tindak_lanjut',
      entityType: 'agent_task',
      entityId: `task-${i + 1}`,
      createdAt: `2026-12-07T16:2${i}:00Z`,
      expiresAt: '2026-12-14T16:22:00Z',
    }));

    const auditLog: AgentActionAuditItem[] = [
      {
        id: 'aud-1',
        agentId: 'finance',
        toolName: 'buat_tugas_tindak_lanjut',
        sopId: 'SOP-FIN-1',
        sopStep: 'step-1',
        policyKey: 'finance.follow_up',
        status: 'executed',
        summary: 'buat_tugas_tindak_lanjut',
        explanation: 'Menyiapkan tindak lanjut',
        amountRupiah: 1_504_000,
        createdAt: '2026-12-07T16:20:00Z',
      },
    ];

    const logs: LogEntry[] = [
      {
        id: 'log-1',
        time: '23.22',
        agentId: 'keuangan',
        text: 'buat_tugas_tindak_lanjut',
        type: 'done',
      },
      {
        id: 'log-2',
        time: '23.25',
        agentId: 'proyek',
        text: 'Memperbarui progres proyek Kanopi Workshop',
        type: 'done',
      },
    ];

    const rows = buildDeduplicatedActivityRows({
      logs,
      auditLog,
      reversibleUndoList,
    });

    const tindakLanjutRows = rows.filter(
      (r) => r.title === 'Membuat tugas tindak lanjut',
    );
    expect(tindakLanjutRows).toHaveLength(1);
    expect(tindakLanjutRows[0].repeatCount).toBe(5);
    expect(tindakLanjutRows[0].undoId).toBe('undo-1');
    expect(tindakLanjutRows[0].groupedUndoIds).toHaveLength(5);
    expect(tindakLanjutRows[0].amountRupiah).toBe(1_504_000);

    // Aktivitas lain yang berbeda judul tetap tampil terpisah
    expect(
      rows.find((r) => r.title === 'Memperbarui progres proyek Kanopi Workshop'),
    ).toBeDefined();
    expect(rows).toHaveLength(2);
  });

  it('keeps distinct titles separate and merges duplicate non-undo logs', () => {
    const logs: LogEntry[] = [
      { id: '1', time: '09.00', agentId: 'proyek', text: 'Cek progres lapangan', type: 'info' },
      { id: '2', time: '09.05', agentId: 'proyek', text: 'Cek progres lapangan', type: 'info' },
      { id: '3', time: '09.10', agentId: 'keuangan', text: 'Catat pembayaran termin', type: 'approve' },
    ];

    const rows = buildDeduplicatedActivityRows({ logs });
    expect(rows).toHaveLength(2);
    expect(rows[0].repeatCount).toBe(2);
    expect(rows[1].repeatCount).toBe(1);
  });
});
