import { getTableDisplayLabel } from '@agent-core/backup/catalog';
import {
  fetchBackupAuditStatus,
  generateAuditReportDocument,
  openSnapshotInTimeMachine,
} from './backupAuditService';
import { formatIdr, sanitizeUntrustedData } from './chatCommandEngine';
import { formatTimeMachineBannerLabel, useTimeMachineStore } from '../store/timeMachineStore';
import type { ChatRichBlock } from '../lib/chat/chatBlocks';

export interface TimeMachineChatResult {
  handled: boolean;
  content: string;
  blocks: ChatRichBlock[];
  toolSteps: string[];
  quickReplies?: string[];
}

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  januari: 0,
  feb: 1,
  februari: 1,
  mar: 2,
  maret: 2,
  apr: 3,
  april: 3,
  mei: 4,
  jun: 5,
  juni: 5,
  jul: 6,
  juli: 6,
  agu: 7,
  agt: 7,
  agustus: 7,
  sep: 8,
  sept: 8,
  september: 8,
  okt: 9,
  oktober: 9,
  nov: 10,
  november: 10,
  des: 11,
  desember: 11,
};

export function parseIndonesianDateTimePrompt(text: string, now: Date = new Date()): string | null {
  const lower = text.toLowerCase();
  let hour = 23;
  let minute = 59;

  const timeMatch = lower.match(/(?:jam|pukul)\s*(\d{1,2})(?:[:.](\d{1,2}))?/);
  if (timeMatch) {
    hour = Math.min(23, Math.max(0, Number(timeMatch[1])));
    minute = timeMatch[2] ? Math.min(59, Math.max(0, Number(timeMatch[2]))) : 0;
  }

  if (lower.includes('hari ini')) {
    const d = new Date(now);
    d.setHours(hour, minute, 0, 0);
    return d.toISOString();
  }
  if (lower.includes('kemarin')) {
    const d = new Date(now);
    d.setDate(d.getDate() - 1);
    d.setHours(hour, minute, 0, 0);
    return d.toISOString();
  }

  const isoMatch = lower.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const d = new Date(
      Number(isoMatch[1]),
      Number(isoMatch[2]) - 1,
      Number(isoMatch[3]),
      hour,
      minute,
      0,
      0,
    );
    return Number.isFinite(d.getTime()) ? d.toISOString() : null;
  }

  const idMatch = lower.match(
    /(\d{1,2})\s+(jan(?:uari)?|feb(?:ruari)?|mar(?:et)?|apr(?:il)?|mei|jun(?:i)?|jul(?:i)?|agu(?:stus)?|agt|sep(?:tember)?|sept|okt(?:ober)?|nov(?:ember)?|des(?:ember)?)(?:\s+(\d{4}))?/i,
  );
  if (idMatch) {
    const day = Number(idMatch[1]);
    const month = MONTH_MAP[idMatch[2].toLowerCase()];
    const year = idMatch[3] ? Number(idMatch[3]) : now.getFullYear();
    if (month !== undefined && day >= 1 && day <= 31) {
      const d = new Date(year, month, day, hour, minute, 0, 0);
      return Number.isFinite(d.getTime()) ? d.toISOString() : null;
    }
  }

  return null;
}

function answerFromSnapshotTables(text: string): string {
  const tm = useTimeMachineStore.getState();
  const label = tm.displayTimestampLabel;
  const lower = text.toLowerCase();
  const projects = tm.tables.planner_projects ?? [];
  const journals = tm.tables.planner_journal_entries ?? [];
  const realizations = tm.tables.planner_cost_realizations ?? [];
  const incomes = tm.tables.planner_project_incomes ?? [];
  const receivables = tm.tables.planner_receivables ?? [];
  const members = tm.tables.planner_org_members ?? [];

  if (/(\bkas\b|\buang\b|keuangan|biaya|pemasukan|piutang|saldo|transaksi)/i.test(lower)) {
    const totalIn = incomes.reduce((s, r) => s + Number(r.amount || 0), 0);
    const totalOut = realizations.reduce((s, r) => s + Number(r.total_amount || 0), 0);
    const totalPiutang = receivables.reduce(
      (s, r) => s + Math.max(0, Number(r.amount || 0) - Number(r.paid_amount || 0)),
      0,
    );
    return `Berdasarkan data per **${label}** (Mode lihat saja): tercatat ${journals.length} transaksi jurnal, pemasukan proyek ${formatIdr(totalIn)}, realisasi biaya ${formatIdr(totalOut)}, dan sisa piutang ${formatIdr(totalPiutang)}.`;
  }

  if (/(karyawan|sdm|anggota|absen|gaji)/i.test(lower)) {
    const att = (tm.tables.planner_attendance_records ?? []).length;
    const pay = (tm.tables.planner_payroll_entries ?? []).length;
    return `Berdasarkan data per **${label}** (Mode lihat saja): terdapat ${members.length} anggota aktif, ${att} catatan kehadiran, dan ${pay} catatan penggajian.`;
  }

  const totalBudget = projects.reduce((s, p) => s + Number(p.total_budget || 0), 0);
  const totalSpent = projects.reduce((s, p) => s + Number(p.total_spent || 0), 0);
  const sampleNames = projects
    .slice(0, 3)
    .map((p) => sanitizeUntrustedData(String(p.name || 'Proyek'), 40))
    .join(', ');

  return `Berdasarkan data per **${label}** (Mode lihat saja): tercatat **${projects.length} proyek**${sampleNames ? ` (${sampleNames})` : ''}, total anggaran ${formatIdr(totalBudget)}, dan realisasi terpakai ${formatIdr(totalSpent)}.`;
}

export async function tryHandleTimeMachineAndAuditChat(
  trimmed: string,
  orgId: string,
): Promise<TimeMachineChatResult | null> {
  const lower = trimmed.toLowerCase();
  const tm = useTimeMachineStore.getState();

  // 1. Keluar dari mode lihat
  if (/(keluar|tutup|kembali).*(mode lihat|mesin waktu|data sekarang)/i.test(lower)) {
    if (tm.active) {
      tm.exitTimeMachine();
      return {
        handled: true,
        content: 'Anda sudah kembali ke tampilan data saat ini.',
        blocks: [{ v: 1, type: 'teks', content: 'Anda sudah kembali ke tampilan data saat ini.' }],
        toolSteps: ['Keluar dari Mode Lihat (Mesin Waktu)'],
      };
    }
  }

  // 2. Buka data tanggal / jam tertentu (Mesin Waktu)
  if (
    /(buka|lihat|cek)\s+(data\s+)?(tanggal|tgl|kemarin|hari ini|per\s+\d)/i.test(lower) ||
    lower.includes('mesin waktu')
  ) {
    const parsedIso = parseIndonesianDateTimePrompt(trimmed);
    if (!parsedIso) {
      return {
        handled: true,
        content:
          'Sebutkan tanggal dan jam yang ingin dilihat, misalnya: "buka data tanggal 5 Des 2026 jam 10.00".',
        blocks: [
          {
            v: 1,
            type: 'teks',
            content:
              'Sebutkan tanggal dan jam yang ingin dilihat, misalnya: "buka data tanggal 5 Des 2026 jam 10.00".',
          },
        ],
        toolSteps: ['Menunggu tanggal dan jam mesin waktu'],
      };
    }

    const res = await openSnapshotInTimeMachine({ orgId, targetTimeIso: parsedIso });
    if (!res.opened) {
      const alt = res.nearestAlternative;
      const altLabel = alt ? formatTimeMachineBannerLabel(alt.dibuat_at) : null;
      const text = altLabel
        ? `Belum ada snapshot sebelum waktu tersebut. Snapshot terdekat yang tersedia adalah **${altLabel}**. Apakah Anda ingin membukanya?`
        : 'Belum ada snapshot siap yang tersedia untuk dibuka pada organisasi ini.';
      return {
        handled: true,
        content: text,
        blocks: [{ v: 1, type: 'teks', content: text }],
        toolSteps: [`Cari snapshot sebelum ${parsedIso} -> tidak ditemukan`],
        quickReplies: altLabel ? [`Buka data tanggal ${altLabel}`] : undefined,
      };
    }

    const activeLabel = useTimeMachineStore.getState().displayTimestampLabel;
    const msg = `Anda melihat data per **${activeLabel}**. Mode lihat saja. Tidak ada yang berubah.\n\n${answerFromSnapshotTables('ringkasan')}`;
    return {
      handled: true,
      content: msg,
      blocks: [{ v: 1, type: 'teks', content: msg }],
      toolSteps: [`Mesin waktu dibuka pada ${activeLabel}`],
      quickReplies: ['Apa yang berubah?', 'Cek keuangan di waktu ini', 'Keluar dari mode lihat'],
    };
  }

  // 3. Bandingkan dua waktu / apa yang berubah
  if (/(apa yang berubah|bandingkan|perbedaan data)/i.test(lower)) {
    const currentTm = useTimeMachineStore.getState();
    if (currentTm.active && currentTm.diff) {
      const msg = `Perbandingan **${currentTm.displayTimestampLabel}** vs **Sekarang**:\n${currentTm.diff.plainSummaryId}`;
      return {
        handled: true,
        content: msg,
        blocks: [{ v: 1, type: 'teks', content: msg }],
        toolSteps: ['Menampilkan perbandingan snapshot vs kondisi sekarang'],
      };
    }
    const status = await fetchBackupAuditStatus(orgId);
    const latestReady = status.snapshots.find((s) => s.status === 'siap');
    if (!latestReady) {
      const msg = 'Belum ada snapshot cadangan untuk dibandingkan dengan kondisi sekarang.';
      return { handled: true, content: msg, blocks: [{ v: 1, type: 'teks', content: msg }], toolSteps: [] };
    }
    const opened = await openSnapshotInTimeMachine({ orgId, snapshotId: latestReady.id });
    const msg = opened.diff
      ? `Perbandingan snapshot terakhir (**${formatTimeMachineBannerLabel(latestReady.dibuat_at)}**) vs **Sekarang** (Mode lihat saja):\n${opened.diff.plainSummaryId}`
      : 'Snapshot terakhir dibuka dalam mode lihat saja.';
    return {
      handled: true,
      content: msg,
      blocks: [{ v: 1, type: 'teks', content: msg }],
      toolSteps: ['Bandingkan snapshot terakhir vs sekarang'],
    };
  }

  // 4. Jejak audit ("siapa mengubah ...")
  if (/(siapa\s+(yang\s+)?(ubah|mengubah|hapus|menghapus|buat|membuat)|jejak audit|riwayat perubahan)/i.test(lower)) {
    const status = await fetchBackupAuditStatus(orgId);
    const events = status.auditEvents.slice(0, 8);
    if (events.length === 0) {
      const msg = 'Belum ada catatan jejak perubahan yang tersimpan untuk organisasi ini.';
      return { handled: true, content: msg, blocks: [{ v: 1, type: 'teks', content: msg }], toolSteps: [] };
    }
    const prefix = tm.active ? `Data per ${tm.displayTimestampLabel} (Mode lihat saja) — ` : '';
    const lines = events.map(
      (ev, i) =>
        `${i + 1}. **${getTableDisplayLabel(ev.entitas)}** (${ev.aktor} · ${formatTimeMachineBannerLabel(ev.waktu)}) — ${sanitizeUntrustedData((ev.catatan || getTableDisplayLabel(ev.entitas)).replace(/Otomatis dari perubahan\s+[a-z0-9_]+/i, 'Perubahan data otomatis'), 80)}`,
    );
    const msg = `${prefix}Berikut ${events.length} jejak perubahan terbaru (rahasia otomatis diredaksi):\n\n${lines.join('\n')}`;
    return {
      handled: true,
      content: msg,
      blocks: [{ v: 1, type: 'teks', content: msg }],
      toolSteps: [`Membaca ${events.length} entri jejak audit`],
    };
  }

  // 5. Buat dokumen laporan dari chat (hanya generate report metadata aman, tidak ubah data bisnis)
  if (/(buat|cetak|hasilkan)\s+(dokumen\s+)?laporan(\s+(uji|audit))?/i.test(lower)) {
    if (tm.active) {
      const msg = `Mode lihat saja aktif (${tm.displayTimestampLabel}). Keluar dulu dari mode lihat jika ingin menyimpan dokumen laporan baru.`;
      return { handled: true, content: msg, blocks: [{ v: 1, type: 'teks', content: msg }], toolSteps: [] };
    }
    const report = await generateAuditReportDocument({
      orgId,
      fase: 'Fase I',
      rangeStart: new Date(Date.now() - 30 * 86_400_000).toISOString(),
      rangeEnd: new Date().toISOString(),
    });
    const angka = report.ringkasan_angka as Record<string, number>;
    const msg = `Dokumen laporan **${report.versi}** berhasil dibuat dari data jejak dan catatan uji (Total skenario: ${angka.totalSkenario ?? 0}, Lulus: ${angka.lulus ?? 0}, Jejak perubahan: ${angka.totalPerubahanAudit ?? 0}). Anda dapat mengunduhnya di Pengaturan → Cadangan & Uji.`;
    return {
      handled: true,
      content: msg,
      blocks: [
        { v: 1, type: 'teks', content: msg },
        {
          v: 1,
          type: 'tautan_halaman',
          label: 'Buka Cadangan & Uji',
          route: '/app?tab=settings&st=cadangan_uji',
          description: 'Lihat dan unduh dokumen laporan lengkap.',
          sourceLabel: 'Jejak Audit & Catatan Uji',
        },
      ],
      toolSteps: [`Dokumen laporan ${report.versi} dibuat dari data aktual`],
    };
  }

  // 6. Jika Mode Lihat (Mesin Waktu) sedang aktif, semua pertanyaan lain dijawab dari snapshot + blokir tulis!
  if (tm.active) {
    const isWriteLike =
      /(catat|tambah|buat|ubah|edit|hapus|perbaiki|rapikan|scan|transfer|setuju)/i.test(lower) &&
      !/(berapa|apa|daftar|ringkasan|cek|lihat)/i.test(lower);
    if (isWriteLike) {
      const msg = `Mode lihat saja sedang aktif (**${tm.displayTimestampLabel}**). Perintah ubah data dinonaktifkan agar tidak ada yang berubah di produksi.`;
      return {
        handled: true,
        content: msg,
        blocks: [{ v: 1, type: 'teks', content: msg }],
        toolSteps: ['Menolak perintah tulis saat Mode Lihat aktif'],
        quickReplies: ['Keluar dari mode lihat', 'Apa yang berubah?'],
      };
    }

    const answer = answerFromSnapshotTables(trimmed);
    return {
      handled: true,
      content: answer,
      blocks: [{ v: 1, type: 'teks', content: answer }],
      toolSteps: [`Menjawab dari snapshot ${tm.displayTimestampLabel} (Mode lihat saja)`],
      quickReplies: ['Apa yang berubah?', 'Keluar dari mode lihat'],
    };
  }

  return null;
}

export async function tryHandleTimeMachineChat(params: {
  text: string;
  orgId: string;
  demoActive?: boolean;
}) {
  if (params.demoActive) return null;
  const res = await tryHandleTimeMachineAndAuditChat(params.text, params.orgId);
  if (!res?.handled) return null;
  return {
    content: res.content,
    blocks: res.blocks,
    toolSteps: res.toolSteps,
    modelUsed: 'Mesin Waktu & Audit Deterministik',
    degraded: false,
    quickReplies: res.quickReplies,
  };
}
