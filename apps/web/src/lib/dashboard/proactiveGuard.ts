export const DAILY_PROACTIVE_CAP = 3;

export interface MorningCheckInItem {
  id: string;
  title: string;
  question: string;
  actionLabel: string;
  targetAction: 'cleanup_wizard' | 'open_projects' | 'open_receivables' | 'open_hr';
}

export interface ProactiveSnoozeState {
  snoozedDate: string | null;
  dismissedIds: string[];
  shownCountToday: number;
}

const DEFAULT_STATE: ProactiveSnoozeState = {
  snoozedDate: null,
  dismissedIds: [],
  shownCountToday: 0,
};

function storageKey(orgId: string, dateIso: string): string {
  return `froyek.ux.proactive.v1:${orgId || 'demo'}:${dateIso}`;
}

export function loadProactiveState(orgId: string, todayIso: string): ProactiveSnoozeState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return { ...DEFAULT_STATE };
    const raw = window.localStorage.getItem(storageKey(orgId, todayIso));
    if (!raw) return { ...DEFAULT_STATE };
    const parsed = JSON.parse(raw) as Partial<ProactiveSnoozeState>;
    return {
      snoozedDate: parsed.snoozedDate ?? null,
      dismissedIds: Array.isArray(parsed.dismissedIds) ? parsed.dismissedIds : [],
      shownCountToday: typeof parsed.shownCountToday === 'number' ? parsed.shownCountToday : 0,
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

export function saveProactiveState(
  orgId: string,
  todayIso: string,
  next: ProactiveSnoozeState,
): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(storageKey(orgId, todayIso), JSON.stringify(next));
  } catch {
    // Abaikan jika penyimpanan browser dibatasi
  }
}

export function generateMorningCheckInItems(params: {
  orgId: string;
  todayIso: string;
  projectsMissingRapCount: number;
  overdueProjectsCount: number;
  unpaidNeedsReviewCount: number;
  hasAttendanceToday: boolean;
  stateOverride?: ProactiveSnoozeState;
}): { items: MorningCheckInItem[]; snoozedToday: boolean } {
  const {
    orgId,
    todayIso,
    projectsMissingRapCount,
    overdueProjectsCount,
    unpaidNeedsReviewCount,
    hasAttendanceToday,
    stateOverride,
  } = params;

  const state = stateOverride ?? loadProactiveState(orgId, todayIso);
  if (state.snoozedDate === todayIso) {
    return { items: [], snoozedToday: true };
  }

  const dismissed = new Set(state.dismissedIds);
  const candidates: MorningCheckInItem[] = [];

  if (projectsMissingRapCount > 0) {
    candidates.push({
      id: 'proactive:missing-rap',
      title: 'Lengkapi rincian biaya proyek baru',
      question: `Ada ${projectsMissingRapCount} proyek yang belum memiliki daftar anggaran (RAB/RAP). Mau dibuatkan draf sekarang?`,
      actionLabel: 'Buka daftar proyek',
      targetAction: 'open_projects',
    });
  }

  if (unpaidNeedsReviewCount > 0) {
    candidates.push({
      id: 'proactive:receivable-review',
      title: 'Cek catatan tagihan yang mirip belanja internal',
      question: `Ada ${unpaidNeedsReviewCount} catatan di daftar belum bayar yang perlu dipastikan apakah itu tagihan klien atau belanja workshop.`,
      actionLabel: 'Periksa daftar tagih',
      targetAction: 'open_receivables',
    });
  }

  if (overdueProjectsCount > 0) {
    candidates.push({
      id: 'proactive:overdue-project',
      title: 'Perbarui status proyek lewat jadwal',
      question: `Ada ${overdueProjectsCount} proyek aktif yang melewati tanggal rencana selesai. Apakah sudah beres di lapangan?`,
      actionLabel: 'Rapikan status proyek',
      targetAction: 'cleanup_wizard',
    });
  }

  if (!hasAttendanceToday) {
    candidates.push({
      id: 'proactive:attendance-empty',
      title: 'Catatan kehadiran pekerja belum terisi',
      question: 'Belum ada data absensi hari ini. Apakah workshop sedang libur atau ingin isi absensi harian?',
      actionLabel: 'Buka absensi tim',
      targetAction: 'open_hr',
    });
  }

  const filtered = candidates
    .filter((c) => !dismissed.has(c.id))
    .slice(0, DAILY_PROACTIVE_CAP);

  return { items: filtered, snoozedToday: false };
}

export function checkInputSoftWarnings(input: {
  amountRp?: number;
  hasProject?: boolean;
}): string[] {
  const warnings: string[] = [];
  if (typeof input.amountRp === 'number' && input.amountRp > 50_000_000) {
    warnings.push('Nominal di atas Rp 50 jt — pastikan jumlah nol sudah benar.');
  }
  if (input.hasProject === false) {
    warnings.push('Belum terhubung ke proyek tertentu; akan masuk ke biaya umum kantor.');
  }
  return warnings;
}
