/**
 * Fase H2 — Katalog kemampuan & matriks cakupan (Jawab · Data · Analisa · Perintah) per modul.
 * Dibangun dari sumber kebenaran: tool registry, katalog metrik, indeks panduan. Bukan karangan.
 */
import { TOOLS, type Specialist } from '../registry.ts';
import { METRICS } from './semanticMetrics.ts';
import type { AnswerRole, KnowledgeModule } from './types.ts';
import { roleAtLeast } from './permissions.ts';

export type CoverageStatus = 'siap' | 'sebagian' | 'belum';
export type CoverageCell = { status: CoverageStatus; melayani: string[]; batasPeran: string };
export type CoverageRow = { modul: KnowledgeModule; label: string; jawab: CoverageCell; data: CoverageCell; analisa: CoverageCell; perintah: CoverageCell };

export const MODULE_LABEL: Record<KnowledgeModule, string> = {
  proyek: 'Proyek & lapangan',
  keuangan: 'Keuangan',
  sdm: 'SDM (absensi, kasbon, gaji)',
  pembelian: 'Pembelian',
  cs: 'Akun & bantuan',
  estimator: 'Estimasi / RAB',
  umum: 'Umum & cara pakai',
};

const SPECIALIST_MODULE: Partial<Record<Specialist, KnowledgeModule>> = {
  project: 'proyek',
  finance: 'keuangan',
  purchasing: 'pembelian',
  hr: 'sdm',
  cs: 'cs',
};

/** Label awam alat (tidak ada nama mesin di UI). */
export const TOOL_LABEL: Record<string, string> = {
  find_project: 'mencari proyek',
  find_party: 'mencari klien/supplier',
  find_wallet: 'mencari dompet kas',
  get_project_cash: 'melihat saldo kas proyek',
  get_party_debt: 'melihat hutang/piutang pihak',
  prepare_record_cost: 'menyiapkan catatan biaya proyek',
  commit_record_cost: 'menyimpan catatan biaya proyek (setelah disetujui)',
  prepare_entry: 'menyiapkan draf transaksi keuangan',
  commit_entry: 'menyimpan transaksi keuangan (setelah disetujui)',
  get_finance_snapshot: 'melihat ringkasan keuangan',
  propose_notification: 'menyiapkan draf pemberitahuan ke tim (tidak terkirim otomatis)',
  get_advisor_brief: 'menyusun ringkasan saran',
  prepare_progress_update: 'menyiapkan pembaruan progres pekerjaan',
  commit_progress_update: 'menyimpan pembaruan progres (setelah disetujui)',
};

export function buildCoverageMatrix(knowledgeCountByModule: Partial<Record<KnowledgeModule, number>>): CoverageRow[] {
  const modules: KnowledgeModule[] = ['proyek', 'keuangan', 'sdm', 'pembelian', 'estimator', 'cs', 'umum'];
  return modules.map((modul) => {
    const kb = knowledgeCountByModule[modul] ?? 0;
    const metrics = METRICS.filter((m) => m.module === modul);
    const writeTools = TOOLS.filter((t) => t.risk !== 'read' && t.specialists.some((s) => SPECIALIST_MODULE[s] === modul));
    const readTools = TOOLS.filter((t) => t.risk === 'read' && t.specialists.some((s) => SPECIALIST_MODULE[s] === modul));
    const periodic = metrics.filter((m) => m.usesPeriod);
    const minRoles = [...new Set(metrics.map((m) => m.minRole))];
    return {
      modul,
      label: MODULE_LABEL[modul],
      jawab: {
        status: kb >= 3 ? 'siap' : kb >= 1 ? 'sebagian' : 'belum',
        melayani: [`${kb} bagian panduan`],
        batasPeran: 'Panduan disaring per peran & sensitivitas',
      },
      data: {
        status: metrics.length >= 2 ? 'siap' : metrics.length + readTools.length >= 1 ? 'sebagian' : 'belum',
        melayani: [...metrics.map((m) => m.label), ...readTools.map((t) => TOOL_LABEL[t.name] ?? t.name)],
        batasPeran: minRoles.length ? `Minimal peran: ${minRoles.join('/')}` : '—',
      },
      analisa: {
        status: periodic.length >= 1 && metrics.length >= 2 ? 'siap' : metrics.length >= 1 ? 'sebagian' : 'belum',
        melayani: metrics.length ? ['ringkasan', 'peringkat', ...(periodic.length ? ['perbandingan periode', 'tren'] : [])] : [],
        batasPeran: minRoles.length ? `Minimal peran: ${minRoles.join('/')}` : '—',
      },
      perintah: {
        status: writeTools.length >= 2 ? 'siap' : writeTools.length === 1 ? 'sebagian' : 'belum',
        melayani: writeTools.map((t) => TOOL_LABEL[t.name] ?? t.name),
        batasPeran: writeTools.length ? 'Selalu lewat kartu persetujuan + Undo' : '—',
      },
    };
  });
}

/** Jawaban "kamu bisa apa?" sesuai peran — dari katalog, bukan karangan. */
export function capabilitySummary(role: AnswerRole, rows: CoverageRow[]): { text: string; limits: string[] } {
  const can: string[] = [];
  const limits: string[] = [];
  for (const r of rows) {
    const parts: string[] = [];
    if (r.jawab.status !== 'belum') parts.push('menjelaskan cara pakai');
    const visibleMetrics = METRICS.filter((m) => m.module === r.modul && roleAtLeast(role === 'anon' ? 'worker' : role === 'super_admin' ? 'owner' : role, m.minRole) && role !== 'anon');
    if (visibleMetrics.length) parts.push(`membuka data (${visibleMetrics.map((m) => m.label.toLowerCase()).join(', ')})`);
    if (r.perintah.status !== 'belum' && role !== 'anon') parts.push('menyiapkan perubahan data lewat kartu persetujuan');
    if (parts.length) can.push(`• ${r.label}: ${parts.join('; ')}.`);
    if (r.perintah.status === 'belum') limits.push(`${r.label}: belum bisa mengubah data lewat chat`);
    if (r.data.status === 'belum') limits.push(`${r.label}: belum ada data yang bisa saya buka`);
  }
  const text = [
    'Ini yang bisa saya bantu untuk peran Anda:',
    ...can,
    'Semua perubahan data selalu lewat kartu persetujuan dan bisa dibatalkan (Undo). Saya tidak mengirim pesan ke pihak luar, tidak memindahkan uang, dan tidak membuka data organisasi lain.',
  ].join('\n');
  return { text, limits };
}
