export type AnomalyCode =
  | 'selesai_tanpa_foto'
  | 'lonjakan_progres_tanpa_biaya_sdm'
  | 'tidak_menjawab_sla'
  | 'deviasi_rap_progres'
  | 'progres_mundur';

export type FieldAnomaly = {
  code: AnomalyCode;
  severity: 'medium' | 'high' | 'critical';
  projectId: string;
  workItemId?: string | null;
  title: string;
  reason: string;
  impactRupiah: number;
  evidenceRefs: Array<{ table: string; id: string }>;
};

export type FieldProjectSnapshot = {
  projectId: string;
  rapTotalRupiah: number;
  realizedCostRupiah: number;
  costRefs: string[];
  attendanceRefs: string[];
  workItems: Array<{
    id: string;
    name: string;
    previousPct: number;
    reportedPct: number;
    stage: string;
    photoPath: string | null;
    note?: string;
    periodCostDelta: number;
    periodAttendanceCount: number;
  }>;
  overdueQuestions: Array<{
    id: string;
    stageLabel: string;
    personLabel: string;
    reminded: boolean;
    overdueMinutes: number;
  }>;
};

/**
 * Katalog aturan anomali data-driven (Aturan Besi #3):
 * Setiap temuan anomali WAJIB menyertakan `evidenceRefs` yang merujuk pada tabel & id nyata.
 */
export function detectFieldAnomalies(snapshot: FieldProjectSnapshot): FieldAnomaly[] {
  const anomalies: FieldAnomaly[] = [];

  for (const item of snapshot.workItems) {
    const cleanPhoto = (item.photoPath ?? '').trim();
    if ((item.stage === 'selesai' || item.reportedPct >= 100) && !cleanPhoto) {
      anomalies.push({
        code: 'selesai_tanpa_foto',
        severity: 'high',
        projectId: snapshot.projectId,
        workItemId: item.id,
        title: `Klaim selesai tanpa foto: ${item.name}`,
        reason: `Pekerjaan "${item.name}" dilaporkan selesai (${item.reportedPct}%) tanpa foto bukti.`,
        impactRupiah: 0,
        evidenceRefs: [{ table: 'planner_work_items', id: item.id }],
      });
    }

    const deltaPct = item.reportedPct - item.previousPct;
    if (deltaPct >= 30 && item.periodCostDelta <= 0 && item.periodAttendanceCount <= 0) {
      anomalies.push({
        code: 'lonjakan_progres_tanpa_biaya_sdm',
        severity: 'high',
        projectId: snapshot.projectId,
        workItemId: item.id,
        title: `Lonjakan progres ${deltaPct}% tanpa biaya/absensi: ${item.name}`,
        reason: `Progres "${item.name}" melonjak ${item.previousPct}% → ${item.reportedPct}% sementara realisasi biaya periode & absensi sama dengan 0.`,
        impactRupiah: 0,
        evidenceRefs: [
          { table: 'planner_work_items', id: item.id },
          ...snapshot.costRefs.slice(0, 2).map((id) => ({ table: 'planner_cost_realizations', id })),
          ...snapshot.attendanceRefs.slice(0, 2).map((id) => ({ table: 'planner_attendance_records', id })),
        ],
      });
    }

    const cleanNote = (item.note ?? '').trim().toLowerCase();
    const hasRevisionNote = cleanNote.includes('revisi') || cleanNote.includes('koreksi');
    if (item.reportedPct < item.previousPct && !hasRevisionNote) {
      anomalies.push({
        code: 'progres_mundur',
        severity: 'medium',
        projectId: snapshot.projectId,
        workItemId: item.id,
        title: `Progres mundur pada ${item.name}`,
        reason: `Progres "${item.name}" turun dari ${item.previousPct}% menjadi ${item.reportedPct}% tanpa catatan revisi/koreksi.`,
        impactRupiah: 0,
        evidenceRefs: [{ table: 'planner_work_items', id: item.id }],
      });
    }
  }

  for (const q of snapshot.overdueQuestions) {
    if (q.reminded && q.overdueMinutes > 0) {
      anomalies.push({
        code: 'tidak_menjawab_sla',
        severity: 'medium',
        projectId: snapshot.projectId,
        workItemId: null,
        title: `Belum ada balasan lapangan: ${q.stageLabel}`,
        reason: `${q.personLabel} belum membalas pertanyaan "${q.stageLabel}" selama ${q.overdueMinutes} menit setelah pengingat.`,
        impactRupiah: 0,
        evidenceRefs: [{ table: 'planner_channel_questions', id: q.id }],
      });
    }
  }

  if (snapshot.rapTotalRupiah > 0 && snapshot.workItems.length > 0) {
    const costPct = (snapshot.realizedCostRupiah / snapshot.rapTotalRupiah) * 100;
    const avgReportedPct =
      snapshot.workItems.reduce((sum, item) => sum + item.reportedPct, 0) / snapshot.workItems.length;
    const gapPct = costPct - avgReportedPct;
    if (gapPct >= 20) {
      const estimatedOverrunRupiah = Math.max(
        0,
        Math.round(((gapPct / 100) * snapshot.rapTotalRupiah)),
      );
      const severity = gapPct >= 35 ? 'critical' : 'high';
      const evidenceRefs: Array<{ table: string; id: string }> = [
        { table: 'planner_projects', id: snapshot.projectId },
        ...snapshot.costRefs.slice(0, 3).map((id) => ({ table: 'planner_cost_realizations', id })),
        ...snapshot.workItems.slice(0, 3).map((w) => ({ table: 'planner_work_items', id: w.id })),
      ];
      anomalies.push({
        code: 'deviasi_rap_progres',
        severity,
        projectId: snapshot.projectId,
        workItemId: null,
        title: `Serapan biaya RAP (${costPct.toFixed(1)}%) melampaui progres fisik (${avgReportedPct.toFixed(1)}%)`,
        reason: `Biaya terealisasi Rp ${snapshot.realizedCostRupiah.toLocaleString('id-ID')} vs RAP Rp ${snapshot.rapTotalRupiah.toLocaleString('id-ID')} dengan deviasi +${gapPct.toFixed(1)}% dari progres rata-rata.`,
        impactRupiah: estimatedOverrunRupiah,
        evidenceRefs,
      });
    }
  }

  return anomalies;
}
