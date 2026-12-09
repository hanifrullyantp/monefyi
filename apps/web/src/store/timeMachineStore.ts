import { create } from 'zustand';
import type { SnapshotDiffSummary } from '@agent-core/backup/diffEngine';
import type { SnapshotMetadata } from '@agent-core/backup/snapshotEngine';

export interface TimeMachineState {
  active: boolean;
  orgId: string | null;
  requestedAtIso: string | null;
  displayTimestampLabel: string;
  snapshot: SnapshotMetadata | null;
  tables: Record<string, Array<Record<string, unknown>>>;
  diff: SnapshotDiffSummary | null;
  showDiffModal: boolean;
  enterTimeMachine: (payload: {
    orgId: string;
    requestedAtIso?: string | null;
    displayTimestampLabel: string;
    snapshot: SnapshotMetadata;
    tables: Record<string, Array<Record<string, unknown>>>;
    diff: SnapshotDiffSummary | null;
  }) => void;
  exitTimeMachine: () => void;
  setShowDiffModal: (open: boolean) => void;
}

export function formatTimeMachineBannerLabel(iso: string): string {
  try {
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return iso;
    const dateStr = d.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Pontianak',
    });
    const timeStr = d
      .toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'Asia/Pontianak',
      })
      .replace(':', '.');
    return `${dateStr}, ${timeStr}`;
  } catch {
    return iso;
  }
}

export const useTimeMachineStore = create<TimeMachineState>((set) => ({
  active: false,
  orgId: null,
  requestedAtIso: null,
  displayTimestampLabel: '',
  snapshot: null,
  tables: {},
  diff: null,
  showDiffModal: false,
  enterTimeMachine: (payload) =>
    set({
      active: true,
      orgId: payload.orgId,
      requestedAtIso: payload.requestedAtIso ?? payload.snapshot.dibuat_at,
      displayTimestampLabel: payload.displayTimestampLabel,
      snapshot: payload.snapshot,
      tables: payload.tables,
      diff: payload.diff,
      showDiffModal: false,
    }),
  exitTimeMachine: () =>
    set({
      active: false,
      orgId: null,
      requestedAtIso: null,
      displayTimestampLabel: '',
      snapshot: null,
      tables: {},
      diff: null,
      showDiffModal: false,
    }),
  setShowDiffModal: (open) => set({ showDiffModal: open }),
}));

export function isTimeMachineActive(): boolean {
  return useTimeMachineStore.getState().active;
}

export function assertNotInTimeMachine(actionLabel = 'perubahan data'): void {
  const st = useTimeMachineStore.getState();
  if (st.active) {
    throw new Error(
      `Mode lihat saja aktif (${st.displayTimestampLabel}). Tindakan "${actionLabel}" dinonaktifkan agar data asli tidak berubah.`,
    );
  }
}

export function buildTimeMachineContextNote(): string | null {
  const st = useTimeMachineStore.getState();
  if (!st.active) return null;
  return `Anda melihat data per ${st.displayTimestampLabel}. Mode lihat saja. Tidak ada yang berubah.`;
}
