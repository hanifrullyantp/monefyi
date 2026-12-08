import {
  runBusinessAudit,
  type BusinessAuditSnapshot,
  type ProjectRowLite,
  type ReceivableRowLite,
  type CostRealizationRowLite,
} from '@agent-core/businessAuditor';

export type CleanupEntityType =
  | 'planner_projects'
  | 'planner_receivables'
  | 'planner_cost_realizations';

export interface SafeCleanupItem {
  id: string;
  title: string;
  plainExplanation: string;
  entityType: CleanupEntityType;
  entityId: string;
  actionKind:
    | 'sync_completed_project_progress'
    | 'sync_100pct_project_status'
    | 'fix_invalid_project_dates'
    | 'fix_corrupt_receivable_due_date'
    | 'link_journal_cost_reference';
  beforeSummary: string;
  afterSummary: string;
  rupiahImpact: number;
}

export interface GuidedQuestionOption {
  value: string;
  label: string;
  description: string;
  isBestGuess?: boolean;
}

export interface GuidedCleanupQuestion {
  id: string;
  entityType: CleanupEntityType;
  entityId: string;
  prompt: string;
  contextDetail: string;
  amountRp: number;
  bestGuessValue: string;
  options: GuidedQuestionOption[];
}

export interface CleanupAnalysis {
  totalIssues: number;
  safeCount: number;
  questionCount: number;
  estimatedMinutes: number;
  scoreBefore: number | null;
  impactBeforeRp: number;
  safeItems: SafeCleanupItem[];
  questions: GuidedCleanupQuestion[];
  summarySentence: string;
}

export interface CleanupChangeDiff {
  itemId: string;
  title: string;
  entityType: CleanupEntityType;
  entityId: string;
  beforeSummary: string;
  afterSummary: string;
}

export interface CleanupDryRunPreview {
  scoreBefore: number | null;
  scoreAfter: number | null;
  impactBeforeRp: number;
  impactAfterRp: number;
  deletionsCount: 0;
  changes: CleanupChangeDiff[];
}

export interface CleanupSnapshotItem {
  entityType: CleanupEntityType;
  entityId: string;
  actionKind: string;
  beforeSnapshot: Record<string, unknown>;
  afterSnapshot: Record<string, unknown>;
}

export interface CleanupRunRecord {
  id: string;
  actorUserId: string;
  reason: string;
  createdAtIso: string;
  status: 'applied' | 'undone';
  undoneAtIso: string | null;
  scoreBefore: number | null;
  scoreAfter: number | null;
  deletionsCount: 0;
  items: CleanupSnapshotItem[];
}

export interface CleanupEngineState {
  snapshot: BusinessAuditSnapshot;
  runs: CleanupRunRecord[];
  lastAuditScore: number | null;
  lastImpactRp: number;
}

function cloneSnapshot(s: BusinessAuditSnapshot): BusinessAuditSnapshot {
  return JSON.parse(JSON.stringify(s)) as BusinessAuditSnapshot;
}

function isCompletedStatus(status: string | null | undefined): boolean {
  const s = String(status || '').trim().toLowerCase();
  return s === 'completed' || s === 'selesai' || s === 'done';
}

function isActiveStatus(status: string | null | undefined): boolean {
  const s = String(status || '').trim().toLowerCase();
  return s === 'active' || s === 'aktif' || s === 'in_progress' || s === 'berjalan';
}

function isPaidStatus(status: string | null | undefined): boolean {
  const s = String(status || '').trim().toLowerCase();
  return s === 'paid' || s === 'lunas';
}

function isLikelyInternalDebtor(name: string | null | undefined): boolean {
  const up = String(name || '').toUpperCase();
  return (
    up.includes('WORKSHOP') ||
    up.includes('OWNER') ||
    up.includes('HANIF') ||
    up.includes('KASBON') ||
    up.includes('INTERNAL')
  );
}

function isInvalidDueDate(dueDate: string | null | undefined): boolean {
  if (!dueDate) return false;
  const yearMatch = /^(\d{4,5})-/.exec(dueDate.trim());
  if (!yearMatch) return true;
  const yr = Number(yearMatch[1]);
  return !Number.isFinite(yr) || yr < 2000 || yr > 2100;
}

export function createCleanupEngineState(snapshot: BusinessAuditSnapshot): CleanupEngineState {
  const cloned = cloneSnapshot(snapshot);
  const audit = runBusinessAudit(cloned);
  return {
    snapshot: cloned,
    runs: [],
    lastAuditScore: audit.health.totalScore,
    lastImpactRp: audit.health.totalRupiahImpact,
  };
}

/**
 * Menganalisis peluang perapian otomatis aman (X) dan pertanyaan singkat untuk pemilik (Y).
 */
export function analyzeCleanupOpportunities(snapshot: BusinessAuditSnapshot): CleanupAnalysis {
  const audit = runBusinessAudit(snapshot);
  const safeItems: SafeCleanupItem[] = [];
  const questions: GuidedCleanupQuestion[] = [];
  const todayIso = (snapshot.todayIso || new Date().toISOString()).slice(0, 10);

  for (const p of snapshot.projects ?? []) {
    if (p.deleted_at) continue;
    const label = p.name || p.id;
    const progress = Number(p.progress_pct ?? 0);

    // 1. Proyek sudah berstatus selesai, tapi progres < 95% -> selaraskan progres ke 100%
    if (isCompletedStatus(p.status) && progress < 95) {
      safeItems.push({
        id: `safe:proj-done:${p.id}`,
        title: `Selaraskan progres proyek selesai (${label})`,
        plainExplanation: `Proyek "${label}" berstatus Selesai tetapi tercatat ${progress}%. Bisa dirapikan otomatis ke 100%.`,
        entityType: 'planner_projects',
        entityId: p.id,
        actionKind: 'sync_completed_project_progress',
        beforeSummary: `Status Selesai · Progres ${progress}%`,
        afterSummary: `Status Selesai · Progres 100%`,
        rupiahImpact: 0,
      });
    }

    // 2. Proyek aktif yang progresnya sudah 100% -> tanyakan apakah status diubah ke Selesai (aman otomatis)
    if (isActiveStatus(p.status) && progress >= 100) {
      safeItems.push({
        id: `safe:proj-100pct:${p.id}`,
        title: `Tandai proyek berprogres 100% sebagai Selesai (${label})`,
        plainExplanation: `Progres fisik "${label}" sudah 100% tetapi masih berstatus Aktif.`,
        entityType: 'planner_projects',
        entityId: p.id,
        actionKind: 'sync_100pct_project_status',
        beforeSummary: `Status Aktif · Progres ${progress}%`,
        afterSummary: `Status Selesai · Progres 100%`,
        rupiahImpact: 0,
      });
    }

    // 3. Tanggal selesai mendahului tanggal mulai
    if (p.planned_start && p.planned_end && p.planned_end.slice(0, 10) < p.planned_start.slice(0, 10)) {
      safeItems.push({
        id: `safe:proj-dates:${p.id}`,
        title: `Rapikan tanggal terbalik pada proyek (${label})`,
        plainExplanation: `Tanggal selesai tercatat lebih awal dari tanggal mulai.`,
        entityType: 'planner_projects',
        entityId: p.id,
        actionKind: 'fix_invalid_project_dates',
        beforeSummary: `${p.planned_start.slice(0, 10)} s.d. ${p.planned_end.slice(0, 10)}`,
        afterSummary: `${p.planned_end.slice(0, 10)} s.d. ${p.planned_start.slice(0, 10)}`,
        rupiahImpact: 0,
      });
    }

    // 4. Proyek aktif yang tenggatnya lewat -> butuh keputusan pemilik
    if (
      isActiveStatus(p.status) &&
      p.planned_end &&
      p.planned_end.slice(0, 10) < todayIso &&
      progress < 100
    ) {
      const budget = Math.max(0, Number(p.total_budget ?? 0));
      const estValue = Math.round(budget * ((100 - progress) / 100));
      const defaultGuess = progress >= 75 ? 'mark_completed' : 'extend_30d';
      questions.push({
        id: `q:proj-overdue:${p.id}`,
        entityType: 'planner_projects',
        entityId: p.id,
        prompt: `Proyek "${label}" melewati jadwal target (${p.planned_end.slice(0, 10)}). Bagaimana kondisinya sekarang?`,
        contextDetail: `Saat ini tercatat baru ${progress}% selesai. Pilih kondisi yang paling sesuai di lapangan.`,
        amountRp: estValue,
        bestGuessValue: defaultGuess,
        options: [
          {
            value: 'mark_completed',
            label: 'Pekerjaan sebenarnya sudah selesai 100%',
            description: 'Ubah status ke Selesai (100%) dan catat snapshot agar bisa dibatalkan.',
            isBestGuess: defaultGuess === 'mark_completed',
          },
          {
            value: 'extend_30d',
            label: 'Masih berjalan — perpanjang target 30 hari ke depan',
            description: 'Geser target selesai +30 hari agar tidak terus memicu peringatan terlambat.',
            isBestGuess: defaultGuess === 'extend_30d',
          },
          {
            value: 'keep_as_is',
            label: 'Biarkan dulu untuk dicek nanti',
            description: 'Tidak mengubah data saat ini.',
          },
        ],
      });
    }
  }

  for (const r of snapshot.receivables ?? []) {
    const remaining = Math.max(0, Number(r.amount ?? 0) - Number(r.paid_amount ?? 0));
    if (remaining <= 0 || isPaidStatus(r.status)) continue;
    const debtor = r.debtor_name || r.id;

    // 5. Tanggal jatuh tempo rusak (mis. tahun 20266) -> normalisasi ke tanggal yang masuk akal
    if (isInvalidDueDate(r.due_date)) {
      safeItems.push({
        id: `safe:rec-baddate:${r.id}`,
        title: `Perbaiki tahun jatuh tempo yang janggal (${debtor})`,
        plainExplanation: `Tanggal jatuh tempo "${r.due_date}" tampak salah ketik tahun sehingga perhitungan keterlambatan keliru.`,
        entityType: 'planner_receivables',
        entityId: r.id,
        actionKind: 'fix_corrupt_receivable_due_date',
        beforeSummary: `Jatuh tempo: ${r.due_date}`,
        afterSummary: `Jatuh tempo disesuaikan ke ${todayIso}`,
        rupiahImpact: remaining,
      });
    }

    // 6. Piutang internal / lewat tempo lama butuh jawaban pemilik (tidak pernah dihapus)
    const isOverdue = Boolean(r.due_date && r.due_date.slice(0, 10) < todayIso && !isInvalidDueDate(r.due_date));
    const isInternal = isLikelyInternalDebtor(r.debtor_name);
    if (isInternal || isOverdue) {
      const bestGuess = isInternal ? 'mark_internal_settled' : 'keep_active_reminder';
      questions.push({
        id: `q:rec:${r.id}`,
        entityType: 'planner_receivables',
        entityId: r.id,
        prompt: isInternal
          ? `Catatan "${debtor}" ada di daftar belum bayar. Apakah ini sebenarnya belanja internal/sudah beres?`
          : `Tagihan "${debtor}" belum ditandai lunas sejak ${r.due_date?.slice(0, 10) || 'lama'}. Bagaimana statusnya?`,
        contextDetail: `Sisa tercatat Rp ${Math.round(remaining).toLocaleString('id-ID')}. Data tidak akan dihapus, hanya diperbarui statusnya.`,
        amountRp: remaining,
        bestGuessValue: bestGuess,
        options: [
          {
            value: 'mark_internal_settled',
            label: isInternal
              ? 'Ini belanja internal / sudah beres (tutup dari daftar tagih)'
              : 'Pelanggan sebenarnya sudah membayar (tandai Lunas)',
            description: 'Mengubah status catatan menjadi Lunas & menyimpan salinan sebelum berubah.',
            isBestGuess: bestGuess === 'mark_internal_settled',
          },
          {
            value: 'keep_active_reminder',
            label: 'Masih belum dibayar — tetap simpan sebagai tagihan',
            description: 'Tidak menutup tagihan agar tetap bisa dibuatkan pengingat.',
            isBestGuess: bestGuess === 'keep_active_reminder',
          },
        ],
      });
    }
  }

  for (const c of snapshot.costRealizations ?? []) {
    if (c.deleted_at) continue;
    const amt = Number(c.total_amount ?? 0);
    if (!c.receipt_url?.trim() && c.journal_entry_id && amt >= 100_000) {
      safeItems.push({
        id: `safe:cost-jref:${c.id}`,
        title: `Tautkan bukti jurnal kas resmi (${c.description || c.id})`,
        plainExplanation: `Belanja ini sudah masuk jurnal pembukuan resmi (${c.journal_entry_id}), sehingga aman ditautkan referensi jurnalnya.`,
        entityType: 'planner_cost_realizations',
        entityId: c.id,
        actionKind: 'link_journal_cost_reference',
        beforeSummary: 'Kolom referensi bukti kosong (jurnal sudah ada)',
        afterSummary: `Referensi bukti: journal:${c.journal_entry_id}`,
        rupiahImpact: amt,
      });
    }
  }

  const totalIssues = safeItems.length + questions.length;
  const estimatedMinutes = Math.max(1, Math.ceil(questions.length * 0.5));
  const summarySentence =
    totalIssues === 0
      ? 'Semua data usaha Anda sudah rapi. Tidak ada perbaikan tertunda.'
      : `Saya menemukan ${totalIssues} hal yang perlu dirapikan: ${safeItems.length} bisa saya rapikan otomatis dengan aman, dan ${questions.length} butuh jawaban singkat Anda.`;

  return {
    totalIssues,
    safeCount: safeItems.length,
    questionCount: questions.length,
    estimatedMinutes,
    scoreBefore: audit.health.totalScore,
    impactBeforeRp: audit.health.totalRupiahImpact,
    safeItems,
    questions,
    summarySentence,
  };
}

function applySafeAndAnswers(
  snapshot: BusinessAuditSnapshot,
  selectedSafeIds: string[],
  answersByQuestionId: Record<string, string>,
): { nextSnapshot: BusinessAuditSnapshot; snapshotItems: CleanupSnapshotItem[]; diffs: CleanupChangeDiff[] } {
  const analysis = analyzeCleanupOpportunities(snapshot);
  const next = cloneSnapshot(snapshot);
  const snapshotItems: CleanupSnapshotItem[] = [];
  const diffs: CleanupChangeDiff[] = [];
  const safeSet = new Set(selectedSafeIds);
  const todayIso = (next.todayIso || new Date().toISOString()).slice(0, 10);

  for (const item of analysis.safeItems) {
    if (!safeSet.has(item.id)) continue;

    if (item.entityType === 'planner_projects') {
      const target = next.projects.find((p) => p.id === item.entityId);
      if (!target) continue;
      const beforeSnapshot = { ...target } as Record<string, unknown>;
      if (item.actionKind === 'sync_completed_project_progress') {
        target.progress_pct = 100;
      } else if (item.actionKind === 'sync_100pct_project_status') {
        target.status = 'completed';
        target.progress_pct = 100;
      } else if (item.actionKind === 'fix_invalid_project_dates') {
        const oldStart = target.planned_start;
        target.planned_start = target.planned_end;
        target.planned_end = oldStart;
      }
      const afterSnapshot = { ...target } as Record<string, unknown>;
      snapshotItems.push({
        entityType: item.entityType,
        entityId: item.entityId,
        actionKind: item.actionKind,
        beforeSnapshot,
        afterSnapshot,
      });
      diffs.push({
        itemId: item.id,
        title: item.title,
        entityType: item.entityType,
        entityId: item.entityId,
        beforeSummary: item.beforeSummary,
        afterSummary: item.afterSummary,
      });
    } else if (item.entityType === 'planner_receivables') {
      const target = next.receivables.find((r) => r.id === item.entityId);
      if (!target) continue;
      const beforeSnapshot = { ...target } as Record<string, unknown>;
      if (item.actionKind === 'fix_corrupt_receivable_due_date') {
        target.due_date = todayIso;
      }
      const afterSnapshot = { ...target } as Record<string, unknown>;
      snapshotItems.push({
        entityType: item.entityType,
        entityId: item.entityId,
        actionKind: item.actionKind,
        beforeSnapshot,
        afterSnapshot,
      });
      diffs.push({
        itemId: item.id,
        title: item.title,
        entityType: item.entityType,
        entityId: item.entityId,
        beforeSummary: item.beforeSummary,
        afterSummary: item.afterSummary,
      });
    } else if (item.entityType === 'planner_cost_realizations') {
      const target = next.costRealizations.find((c) => c.id === item.entityId);
      if (!target) continue;
      const beforeSnapshot = { ...target } as Record<string, unknown>;
      if (item.actionKind === 'link_journal_cost_reference' && target.journal_entry_id) {
        target.receipt_url = `journal:${target.journal_entry_id}`;
      }
      const afterSnapshot = { ...target } as Record<string, unknown>;
      snapshotItems.push({
        entityType: item.entityType,
        entityId: item.entityId,
        actionKind: item.actionKind,
        beforeSnapshot,
        afterSnapshot,
      });
      diffs.push({
        itemId: item.id,
        title: item.title,
        entityType: item.entityType,
        entityId: item.entityId,
        beforeSummary: item.beforeSummary,
        afterSummary: item.afterSummary,
      });
    }
  }

  for (const q of analysis.questions) {
    const answer = answersByQuestionId[q.id];
    if (!answer || answer === 'keep_as_is' || answer === 'keep_active_reminder') continue;

    if (q.entityType === 'planner_projects') {
      const target = next.projects.find((p) => p.id === q.entityId);
      if (!target) continue;
      const beforeSnapshot = { ...target } as Record<string, unknown>;
      let afterSummary = '';
      if (answer === 'mark_completed') {
        target.status = 'completed';
        target.progress_pct = 100;
        afterSummary = 'Status Selesai · Progres 100%';
      } else if (answer === 'extend_30d') {
        const baseMs = Date.parse(todayIso) || Date.now();
        const nextEnd = new Date(baseMs + 30 * 86_400_000).toISOString().slice(0, 10);
        target.planned_end = nextEnd;
        afterSummary = `Target selesai diperpanjang s.d. ${nextEnd}`;
      }
      const afterSnapshot = { ...target } as Record<string, unknown>;
      snapshotItems.push({
        entityType: q.entityType,
        entityId: q.entityId,
        actionKind: `guided:${answer}`,
        beforeSnapshot,
        afterSnapshot,
      });
      diffs.push({
        itemId: q.id,
        title: q.prompt,
        entityType: q.entityType,
        entityId: q.entityId,
        beforeSummary: `Status ${beforeSnapshot.status || 'aktif'} · Target ${beforeSnapshot.planned_end || '-'}`,
        afterSummary,
      });
    } else if (q.entityType === 'planner_receivables' && answer === 'mark_internal_settled') {
      const target = next.receivables.find((r) => r.id === q.entityId);
      if (!target) continue;
      const beforeSnapshot = { ...target } as Record<string, unknown>;
      target.status = 'lunas';
      target.paid_amount = target.amount ?? target.paid_amount ?? 0;
      const afterSnapshot = { ...target } as Record<string, unknown>;
      snapshotItems.push({
        entityType: q.entityType,
        entityId: q.entityId,
        actionKind: `guided:${answer}`,
        beforeSnapshot,
        afterSnapshot,
      });
      diffs.push({
        itemId: q.id,
        title: `Tutup catatan "${target.debtor_name || target.id}"`,
        entityType: q.entityType,
        entityId: q.entityId,
        beforeSummary: `Belum lunas (${beforeSnapshot.status || 'open'})`,
        afterSummary: 'Ditandai Lunas / Ditutup dari antrean tagih (0 penghapusan)',
      });
    }
  }

  return { nextSnapshot: next, snapshotItems, diffs };
}

/**
 * Simulasi tanpa mengubah data asli sedikit pun (Dry-Run).
 */
export function runCleanupDryRun(
  state: CleanupEngineState,
  selectedSafeIds: string[],
  answersByQuestionId: Record<string, string> = {},
): CleanupDryRunPreview {
  const auditBefore = runBusinessAudit(state.snapshot);
  const { nextSnapshot, diffs } = applySafeAndAnswers(
    state.snapshot,
    selectedSafeIds,
    answersByQuestionId,
  );
  const auditAfter = runBusinessAudit(nextSnapshot);

  return {
    scoreBefore: auditBefore.health.totalScore,
    scoreAfter: auditAfter.health.totalScore,
    impactBeforeRp: auditBefore.health.totalRupiahImpact,
    impactAfterRp: auditAfter.health.totalRupiahImpact,
    deletionsCount: 0,
    changes: diffs,
  };
}

/**
 * Menjalankan perapian dengan snapshot lengkap sebelum/sesudah (0 DELETE) sehingga bisa di-Undo 100%.
 */
export function executeCleanupBatch(
  state: CleanupEngineState,
  selectedSafeIds: string[],
  answersByQuestionId: Record<string, string> = {},
  actorUserId = 'owner',
  reason = 'Perapian data usaha melalui pemandu Rapikan Bisnis',
): { nextState: CleanupEngineState; run: CleanupRunRecord } {
  const auditBefore = runBusinessAudit(state.snapshot);
  const { nextSnapshot, snapshotItems } = applySafeAndAnswers(
    state.snapshot,
    selectedSafeIds,
    answersByQuestionId,
  );
  const auditAfter = runBusinessAudit(nextSnapshot);

  const run: CleanupRunRecord = {
    id: `cleanup-run-${Date.now()}-${state.runs.length + 1}`,
    actorUserId,
    reason,
    createdAtIso: new Date().toISOString(),
    status: 'applied',
    undoneAtIso: null,
    scoreBefore: auditBefore.health.totalScore,
    scoreAfter: auditAfter.health.totalScore,
    deletionsCount: 0,
    items: snapshotItems,
  };

  return {
    nextState: {
      snapshot: nextSnapshot,
      runs: [run, ...state.runs],
      lastAuditScore: auditAfter.health.totalScore,
      lastImpactRp: auditAfter.health.totalRupiahImpact,
    },
    run,
  };
}

/**
 * Mengembalikan seluruh entitas yang diubah pada batch tertentu tepat ke snapshot sebelum perubahan.
 */
export function undoCleanupBatch(
  state: CleanupEngineState,
  runId: string,
): CleanupEngineState {
  const targetRun = state.runs.find((r) => r.id === runId);
  if (!targetRun || targetRun.status === 'undone') return state;

  const restored = cloneSnapshot(state.snapshot);

  for (const item of targetRun.items) {
    if (item.entityType === 'planner_projects') {
      const idx = restored.projects.findIndex((p) => p.id === item.entityId);
      if (idx !== -1) {
        restored.projects[idx] = {
          ...(item.beforeSnapshot as ProjectRowLite),
        };
      }
    } else if (item.entityType === 'planner_receivables') {
      const idx = restored.receivables.findIndex((r) => r.id === item.entityId);
      if (idx !== -1) {
        restored.receivables[idx] = {
          ...(item.beforeSnapshot as ReceivableRowLite),
        };
      }
    } else if (item.entityType === 'planner_cost_realizations') {
      const idx = restored.costRealizations.findIndex((c) => c.id === item.entityId);
      if (idx !== -1) {
        restored.costRealizations[idx] = {
          ...(item.beforeSnapshot as CostRealizationRowLite),
        };
      }
    }
  }

  const auditAfterUndo = runBusinessAudit(restored);
  const nextRuns = state.runs.map((r) =>
    r.id === runId
      ? {
          ...r,
          status: 'undone' as const,
          undoneAtIso: new Date().toISOString(),
        }
      : r,
  );

  return {
    snapshot: restored,
    runs: nextRuns,
    lastAuditScore: auditAfterUndo.health.totalScore,
    lastImpactRp: auditAfterUndo.health.totalRupiahImpact,
  };
}
