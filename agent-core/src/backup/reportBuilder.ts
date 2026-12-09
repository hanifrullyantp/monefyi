import { containsUnredactedSecret, redactSecretString, sanitizeUntrustedAuditText } from './redaction.ts';
import type { SnapshotMetadata } from './snapshotEngine.ts';

export interface AuditEventRow {
  id: string;
  org_id: string;
  waktu: string;
  aktor: 'pengguna' | 'ai' | 'sistem';
  aktor_id: string | null;
  aksi: string;
  entitas: string;
  entitas_id: string | null;
  nilai_sebelum: Record<string, unknown> | null;
  nilai_sesudah: Record<string, unknown> | null;
  sumber: 'ui' | 'chat' | 'plan' | 'job' | 'db_trigger';
  sesi_id: string | null;
  rencana_id: string | null;
  hasil: 'berhasil' | 'gagal' | 'ditolak' | 'dibatalkan';
  catatan: string | null;
  merujuk_ke: string | null;
}

export interface TestRecordRow {
  id: string;
  org_id: string;
  skenario_id: string;
  peran: string;
  input_ringkas: string;
  hasil_diharapkan: string;
  hasil_aktual: string;
  status: 'lulus' | 'gagal' | 'kebutuhan_konfirmasi';
  bukti: {
    snapshotId?: string;
    auditEventIds?: string[];
    screenshotPath?: string;
    [k: string]: unknown;
  };
  model_dipakai: string | null;
  waktu: string;
}

export interface ComputedReportNumbers {
  totalSkenario: number;
  lulus: number;
  gagal: number;
  kebutuhanKonfirmasi: number;
  totalPerubahanAudit: number;
  perubahanPengguna: number;
  perubahanAi: number;
  perubahanSistem: number;
  totalSnapshot: number;
  snapshotSiap: number;
  snapshotRusak: number;
  snapshotKedaluwarsa: number;
}

export function buildAuditTestReport(params: {
  orgName: string;
  orgId: string;
  fase: string;
  version: string;
  rangeStart: string;
  rangeEnd: string;
  generatedAt?: string;
  testRecords: TestRecordRow[];
  auditEvents: AuditEventRow[];
  snapshots: SnapshotMetadata[];
  openRisks: string[];
}): {
  numbers: ComputedReportNumbers;
  sourceSummary: {
    orgId: string;
    ujiCatatanCount: number;
    auditEventsCount: number;
    snapshotsCount: number;
  };
  markdown: string;
} {
  const generatedAt = params.generatedAt ?? new Date().toISOString();
  const startMs = new Date(params.rangeStart).getTime();
  const endMs = new Date(params.rangeEnd).getTime();

  const inRange = (iso: string) => {
    const ms = new Date(iso).getTime();
    if (!Number.isFinite(ms)) return false;
    const afterStart = Number.isFinite(startMs) ? ms >= startMs : true;
    const beforeEnd = Number.isFinite(endMs) ? ms <= endMs : true;
    return afterStart && beforeEnd;
  };

  const tests = params.testRecords.filter((t) => inRange(t.waktu));
  const events = params.auditEvents.filter((e) => inRange(e.waktu));
  const snaps = params.snapshots.filter((s) => inRange(s.dibuat_at));

  const numbers: ComputedReportNumbers = {
    totalSkenario: tests.length,
    lulus: tests.filter((t) => t.status === 'lulus').length,
    gagal: tests.filter((t) => t.status === 'gagal').length,
    kebutuhanKonfirmasi: tests.filter((t) => t.status === 'kebutuhan_konfirmasi').length,
    totalPerubahanAudit: events.length,
    perubahanPengguna: events.filter((e) => e.aktor === 'pengguna').length,
    perubahanAi: events.filter((e) => e.aktor === 'ai').length,
    perubahanSistem: events.filter((e) => e.aktor === 'sistem').length,
    totalSnapshot: snaps.length,
    snapshotSiap: snaps.filter((s) => s.status === 'siap').length,
    snapshotRusak: snaps.filter((s) => s.status === 'rusak').length,
    snapshotKedaluwarsa: snaps.filter((s) => s.status === 'kedaluwarsa' || s.status === 'dihapus_retensi').length,
  };

  const incidentSnapshots = snaps.filter((s) => s.status === 'rusak' || Boolean(s.verification_error));

  const mdCell = (value: string | null | undefined, maxLen = 120): string =>
    sanitizeUntrustedAuditText(value, maxLen).replace(/\|/g, '\\|');

  const lines: string[] = [
    `# Dokumen Laporan Uji & Jejak Audit — ${sanitizeUntrustedAuditText(params.orgName, 80)}`,
    ``,
    `- **Fase:** ${mdCell(params.fase, 40)}`,
    `- **Versi Dokumen:** ${mdCell(params.version, 40)}`,
    `- **Waktu Dibuat:** ${generatedAt}`,
    `- **Rentang Waktu:** ${params.rangeStart} s.d. ${params.rangeEnd}`,
    `- **Ringkasan Sumber (Terhitung Otomatis):** \`uji_catatan\` (${tests.length} baris), \`audit_events\` (${events.length} baris), \`backup_snapshots\` (${snaps.length} baris)`,
    ``,
    `## 1. Ringkasan Uji & Status`,
    `| Metrik | Jumlah |`,
    `|---|---:|`,
    `| Total Skenario Uji | ${numbers.totalSkenario} |`,
    `| Lulus | ${numbers.lulus} |`,
    `| Gagal | ${numbers.gagal} |`,
    `| Butuh Konfirmasi | ${numbers.kebutuhanKonfirmasi} |`,
    `| Total Jejak Audit dalam Rentang | ${numbers.totalPerubahanAudit} (Pengguna: ${numbers.perubahanPengguna}, AI: ${numbers.perubahanAi}, Sistem: ${numbers.perubahanSistem}) |`,
    `| Snapshot dalam Rentang | ${numbers.totalSnapshot} (Siap: ${numbers.snapshotSiap}, Rusak: ${numbers.snapshotRusak}, Kedaluwarsa: ${numbers.snapshotKedaluwarsa}) |`,
    ``,
    `## 2. Daftar Skenario Uji & Bukti`,
  ];

  if (tests.length === 0) {
    lines.push(`_Belum ada catatan uji pada rentang waktu ini._`);
  } else {
    lines.push(`| Skenario | Peran | Status | Hasil Aktual | Bukti | Model |`);
    lines.push(`|---|---|---|---|---|---|`);
    for (const t of tests) {
      const buktiParts: string[] = [];
      if (t.bukti?.snapshotId) buktiParts.push(`snapshot:${mdCell(String(t.bukti.snapshotId), 48)}`);
      if (Array.isArray(t.bukti?.auditEventIds) && t.bukti.auditEventIds.length > 0) {
        buktiParts.push(`jejak:${mdCell(t.bukti.auditEventIds.join(','), 120)}`);
      }
      if (t.bukti?.screenshotPath) buktiParts.push(`layar:${mdCell(String(t.bukti.screenshotPath), 80)}`);
      lines.push(
        `| ${mdCell(t.skenario_id, 40)} | ${mdCell(t.peran, 30)} | ${mdCell(t.status, 24)} | ${mdCell(t.hasil_aktual, 120)} | ${buktiParts.join(' ; ') || '-'} | ${mdCell(t.model_dipakai || 'deterministik', 40)} |`,
      );
    }
  }

  lines.push(``);
  lines.push(`## 3. Perubahan Data & Aksi AI Tercatat di Jejak`);
  if (events.length === 0) {
    lines.push(`_Tidak ada entri jejak pada rentang waktu ini._`);
  } else {
    lines.push(`| Waktu | Aktor | Sumber | Aksi | Bagian | Hasil | Catatan |`);
    lines.push(`|---|---|---|---|---|---|---|`);
    for (const ev of events.slice(0, 100)) {
      lines.push(
        `| ${mdCell(ev.waktu, 32)} | ${mdCell(ev.aktor, 16)} | ${mdCell(ev.sumber, 16)} | ${mdCell(ev.aksi, 60)} | ${mdCell(ev.entitas, 40)} | ${mdCell(ev.hasil, 20)} | ${mdCell(ev.catatan || '-', 90)} |`,
      );
    }
    if (events.length > 100) {
      lines.push(``);
      lines.push(`_Menampilkan 100 dari ${events.length} entri jejak terbaru._`);
    }
  }

  lines.push(``);
  lines.push(`## 4. Insiden Snapshot`);
  if (incidentSnapshots.length === 0) {
    lines.push(`Tidak ada insiden kerusakan snapshot pada rentang waktu ini.`);
  } else {
    for (const inc of incidentSnapshots) {
      lines.push(
        `- Snapshot \`${inc.id}\` (${inc.dibuat_at}): status **${inc.status}** — ${sanitizeUntrustedAuditText(inc.verification_error || 'Checksum tidak cocok', 140)}`,
      );
    }
  }

  lines.push(``);
  lines.push(`## 5. Risiko Terbuka`);
  if (params.openRisks.length === 0) {
    lines.push(`Tidak ada risiko terbuka yang tercatat.`);
  } else {
    for (const r of params.openRisks) {
      lines.push(`- ${sanitizeUntrustedAuditText(r, 180)}`);
    }
  }

  const rawMarkdown = redactSecretString(lines.join('\n'));
  if (containsUnredactedSecret(rawMarkdown)) {
    throw new Error('Dokumen laporan terdeteksi masih mengandung pola secret.');
  }

  return {
    numbers,
    sourceSummary: {
      orgId: params.orgId,
      ujiCatatanCount: tests.length,
      auditEventsCount: events.length,
      snapshotsCount: snaps.length,
    },
    markdown: rawMarkdown,
  };
}
