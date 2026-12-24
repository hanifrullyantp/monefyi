import { useEffect, useState, type ReactNode } from 'react';
import { OFFICIAL_AGENTS } from '@agent-core/officialAgents';
import { FREE_OPENROUTER_MODELS } from '@agent-core/llmEngine';
import {
  APP_KB_UPDATED_AT,
  APP_KB_VERSION,
  APP_KNOWLEDGE_ENTRIES,
} from '@agent-core/appKnowledgeBase.generated';
import {
  evaluateFaseDModelMatrix,
  MINIMAL_PAID_UPGRADE_CANDIDATES,
} from '@agent-core/faseDModelStudy';
import aiCoverageMatrixJson from '../../data/aiCoverageMatrix.generated.json';
import aiKnowledgeSummaryJson from '../../data/aiKnowledgeSummary.generated.json';
import h7SmokeReportJson from '../../data/h7SmokeReport.generated.json';
import {
  UI_FEATURE_FLAG_METADATA,
  useUiFeatureFlags,
} from '../../lib/chat/uiFeatureFlags';
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Download,
  FileText,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { loadRealizationAdminStats } from '../../services/realizationChatService';
import type { ReadinessModule } from './AdminHelicopterReadinessTab';

function TechnicalDetails({ children }: { children: ReactNode }) {
  return (
    <details className="inline-block max-w-full align-top">
      <summary className="cursor-pointer select-none text-[10px] font-semibold text-[#5B6B7A] hover:text-[#0F172A]">
        Detail teknis
      </summary>
      <div className="mt-1 font-mono text-[10px] text-[#334155]">{children}</div>
    </details>
  );
}

export type AdminEvalRunRow = {
  id: string;
  suiteName: string;
  modelId: string | null;
  status: string;
  passedCount: number;
  failedCount: number;
  totalCount: number;
  avgLatencyMs: number | null;
  jsonValidRate: number | null;
  totalTokens: number;
  totalCostUsd: number;
  summary: string | null;
  createdAt: string;
};

export type AdminGapProposalRow = {
  id: string;
  clusterKey: string;
  gapReason: string;
  proposalType: string;
  occurrences: number;
  sampleQuestions: string[];
  proposalText: string;
  status: 'menunggu_persetujuan' | 'disetujui' | 'ditolak';
};

export type AdminWeeklyAnswerSummary = {
  total: number;
  tuntas: number;
  ditolak: number;
  menungguPersetujuan: number;
};

export type AdminAgentTelemetrySnapshot = {
  loaded: boolean;
  runsCount: number | null;
  actionsCount: number | null;
  pendingInboxCount: number | null;
  reversibleCount: number | null;
  usageLogsCount: number | null;
  totalCostUsd: number;
  evalRuns: AdminEvalRunRow[];
  findingsCount?: number | null;
  plansCount?: number | null;
  limitationsCount?: number | null;
  chatSessionsCount?: number | null;
  weeklyAnswerSummary?: AdminWeeklyAnswerSummary | null;
  gapProposals?: AdminGapProposalRow[];
  realizationStats?: {
    totalBatches: number;
    totalRowsRecorded: number;
    rapMatchRatePct: number;
    needsCheckCount: number;
  } | null;
  error?: string;
};

export const FASE_B_TIMELINE = [
  { id: 'B0', title: 'Audit Read-Only & 5 Model OpenRouter', status: 'done' },
  { id: 'B1', title: 'Hardening SECURITY DEFINER (52 → 13 anon)', status: 'done' },
  { id: 'B2', title: 'Mesin Agen Nyata planner-agent-run + proxy', status: 'done' },
  { id: 'B3', title: 'Kantor AI Terpadu & Chat Utama Navbar/Sidebar', status: 'done' },
  { id: 'B4', title: 'Panel Developer Admin Agen AI', status: 'done' },
  { id: 'B5–B6', title: 'Org Intero + Cron Pagi + Allowlist L2 Reversible', status: 'done' },
  { id: 'B7–B9', title: 'Suite 32 Skenario + Benchmark + Hygiene Intero', status: 'done' },
  { id: 'B10–B12', title: 'Audit Independen, Skor Jujur & Rilis Main', status: 'done' },
] as const;

export const FASE_C_TIMELINE = [
  { id: 'C0–C1', title: 'Audit Konsolidasi, Migrasi paused_agents & Edge v29', status: 'done' },
  { id: 'C2–C3', title: 'Penyatuan Kantor AI di /app?tab=home & Default Light AA', status: 'done' },
  { id: 'C4 & C6', title: 'Status 5 Model :free & Uji Intero (MENUNGGU_KUNCI_OPENROUTER)', status: 'pending' },
  { id: 'C5', title: 'Playwright Chromium 1280px & 380px Light/Dark (0 Overflow)', status: 'done' },
  { id: 'C7–C8', title: 'Tab Developer Admin AI, Skor Jujur 79 & Audit Independen', status: 'done' },
] as const;

export const FASE_C_BROWSER_CHECKS = [
  '1280x800 Light Default (Ringkasan, Chat AI dry_run, Monitor, Model, Audit)',
  '1280x800 Dark Mode Toggle & Kontras Panel/Drawer',
  '380x812 Mobile Viewport Light/Dark + BottomNav ✦ + Sidebar Agent CTA',
  'Redirect /app/kantor-agen?tab=monitor → /app?tab=home&view=monitor',
] as const;

export const FASE_D_TIMELINE = [
  { id: 'D0–D2', title: 'Audit 129 Tabel, Migrasi 7 Tabel D1 (RLS+Realtime) & businessAuditor', status: 'done' },
  { id: 'D3 & D6b', title: 'Edge planner-agent-plan, execute-plan, proxy quota & sesi run v31', status: 'done' },
  { id: 'D4–D7', title: 'Notifikasi AI, Rencana, Perbaikan, Popup 7 Tab, Keluhan & Chat Multi-Sesi', status: 'done' },
  { id: 'D8', title: 'Studi Kecukupan 5 Model :free + Rekomendasi Berbayar Minimal (Read-Only)', status: 'done' },
  { id: 'D9', title: 'Playwright 1280px/380px Light+Dark, Developer Admin & Gerbang Kesiapan', status: 'done' },
] as const;

export const FASE_D_BROWSER_CHECKS = [
  '1280x800 Light Default: Notifikasi AI sebagai kartu pertama + Rencana Orkestrator',
  'Halaman Rencana (?view=rencana) & Perbaikan (?view=perbaikan) + Keluhan Sistem',
  'Popup Agen 7 Tab + Kanban Aman & Mobile Full-Sheet (380x812, 0 overflow)',
  'Chat Multi-Sesi (?view=chat) persisten saat berpindah tab/view',
] as const;

export const FASE_E_TIMELINE = [
  { id: 'E0–E1', title: 'Audit Forensik & Migrasi SSOT planner_agent_findings (SQL terpasang)', status: 'done' },
  { id: 'E2', title: 'Rumus Skor Non-Saturasi, Monotonik Strict & 6 Kategori Dampak (Dedup Entitas)', status: 'done' },
  { id: 'E3', title: 'Edge Watchdog, Status Tertunda & Paging Penuh (planner-agent-plan v3 ACTIVE)', status: 'done' },
  { id: 'E4–E5', title: 'Ringkasan 30 Detik, Tabel Breakdown + Rekonsiliasi & Panduan "Bimbing Saya"', status: 'done' },
  { id: 'E6–E7', title: 'Chat Kontekstual, Hapus Angka Rekaan & Panduan Awal Pemilik Usaha', status: 'done' },
] as const;

export const FASE_F_TIMELINE = [
  { id: 'F0–F1', title: 'Audit F0, View planner_v_agent_work_items (RLS) & Registri Resmi 7 Agen', status: 'done' },
  { id: 'F2–F3', title: 'Kartu & Sarang 7 Agen Resmi + AgentOfficePanel Terpadu', status: 'done' },
  { id: 'F4–F5', title: 'Laci 2-Tab (Badge LIVE Jujur) + WorkItemDetailModal 5 Pilihan Pemilik', status: 'done' },
  { id: 'F6–F8', title: 'Bahasa Manusia Beranda, Chat Perintah Pemilik & Penyatuan /app/kantor-agen', status: 'done' },
  { id: 'F9–F10', title: 'Playwright 11 Layar, Penguji Awam PUAS, Admin Panel & Audit PASS', status: 'done' },
] as const;

export const FASE_F_BROWSER_CHECKS = [
  '7 Agen Resmi tampil seragam (GM, Proyek, Keuangan, SDM, Pembelian, Layanan Klien, Estimator: Belum aktif)',
  '5 status Pekerjaan AI bahasa Indonesia non-teknis & tanpa token mentah di luar Detail teknis',
  'Laci Rencana/Proses & WorkItemDetailModal terbuka <= 4 klik (desktop 1280x800 & mobile 380x812)',
  'Chat AI berkonteks halaman + kartu konfirmasi perintah_pemilik & rute /app/kantor-agen terpadu',
  'Playwright Demo 11 screenshot (0 overflow, 0 error) & verifikasi Penguji Awam Putaran 3: PUAS',
] as const;

export const AUDIT_HOLISTIC_2026_12_19: { id: string; title: string; status: 'lokal' | 'deploy' }[] = [
  { id: 'AUD-001', title: 'Realisasi WA menulis ke DB nyata & memisahkan spent_amount / total_received', status: 'deploy' },
  { id: 'AUD-002', title: 'Isolasi draf tertunda per org + user (bukan hanya sesi)', status: 'lokal' },
  { id: 'AUD-003', title: 'Pelajaran AI tervalidasi role & hidrasi cloud + migrasi RLS', status: 'deploy' },
  { id: 'AUD-004', title: 'Interupsi pertanyaan tidak mengonsumsi draf tertunda', status: 'lokal' },
  { id: 'AUD-005', title: 'Koreksi draf diproses lebih dulu sebelum deteksi pelajaran', status: 'lokal' },
  { id: 'AUD-006', title: 'Kartu pratinjau realisasi menerima revisi lanjutan', status: 'lokal' },
  { id: 'AUD-007', title: 'Normalizer bahasa tukang (satuan, skala angka, istilah lapangan)', status: 'lokal' },
  { id: 'AUD-008', title: 'Guardrail: hapus massal, ubah saldo langsung, rahasia, lelucon singkat', status: 'lokal' },
  { id: 'AUD-009', title: 'Salah istilah menu diarahkan ke fitur yang benar', status: 'lokal' },
  { id: 'AUD-010', title: 'Tombol disambiguasi proyek membawa perintah aslinya', status: 'lokal' },
  { id: 'AUD-011', title: 'Bulk WhatsApp multi-baris & talangan antar proyek', status: 'lokal' },
  { id: 'AUD-012', title: 'Preposisi sumber/tujuan dana & metode bayar (cash/bon/tempo)', status: 'lokal' },
  { id: 'AUD-013', title: 'Pemasukan, setoran owner, dan biaya operasional kantor', status: 'lokal' },
  { id: 'AUD-014', title: 'Pelindung negasi & pemecah perintah multi-langkah', status: 'lokal' },
  { id: 'AUD-015', title: 'Anomali angka 4x, patokan harga RAP/pricelist, status completed', status: 'lokal' },
  { id: 'AUD-016', title: 'Intent 3D/denah & diagnosa arus kas 30 hari', status: 'lokal' },
  { id: 'AUD-017', title: 'Koreksi di kartu pratinjau disimpan & diperkuat saat disetujui', status: 'lokal' },
  { id: 'AUD-018', title: 'Panel Developer Admin: audit holistik & penerusan riwayat/pelajaran', status: 'deploy' },
];

export const FASE_H_TIMELINE = [
  { id: 'H1', title: 'Konteks Multi-Giliran: niat pencatatan belum lengkap ditahan per sesi (TTL 30 menit, batal dengan "batal")', status: 'done' },
  { id: 'H2', title: 'Parser Realisasi WhatsApp: multi-baris "Duit keluar/masuk", sumber dana "(Fina)", alokasi "(Lisa 180 & Dewi 540)"', status: 'done' },
  { id: 'H3', title: 'Shorthand tanpa nominal: "belanja engsel untuk project lisa dari project verita" & "catat 150rb"', status: 'done' },
  { id: 'H4', title: 'Riwayat 10 pesan terakhir diteruskan ke agen (recent_history → planner-agent-run → llmEngine)', status: 'done' },
  { id: 'H5', title: 'Merge & deploy web ke main serta deploy Edge Function planner-agent-run ke Supabase produksi', status: 'pending' },
  { id: 'J1', title: 'Identitas Froyek Agent + 7 Hukum (gravitasi konteks, bahasa tukang, kerja tuntas, percakapan tak mati, koreksi tanpa data ganda, belajar mandiri) di prompt kopilot', status: 'done' },
  { id: 'J2', title: 'Draf tertunda disimpan permanen di localStorage — reload/tab baru tidak menghilangkan konteks; koreksi nominal/proyek/batal di tengah klarifikasi', status: 'done' },
  { id: 'J3', title: 'Alias proyek organisasi & gravitasi proyek aktif (layar/giliran sebelumnya/satu proyek) ikut dipakai di parser & klarifikasi', status: 'done' },
  { id: 'J4', title: 'Jebakan urutan klausa "dari … untuk …" diperbaiki (kedua urutan dicoba) & koreksi pengguna dicatat ke memori pelajaran', status: 'done' },
] as const;

export const FASE_H_CHAT_READINESS = [
  { label: 'Konteks antar-giliran', value: 'AKTIF (memori + localStorage, TTL 30 menit; pulih setelah reload)' },
  { label: 'Parser ledger WhatsApp', value: 'AKTIF (baris ambigu ditandai perlu tinjau)' },
  { label: 'Kartu persetujuan & batal', value: 'AKTIF (wajib konfirmasi pemilik)' },
  { label: 'Riwayat percakapan ke agen', value: 'AKTIF di kode (10 pesan terakhir)' },
  { label: 'Web produksi (main)', value: 'PERLU MERGE & DEPLOY (masih di branch fitur)' },
  { label: 'Edge Function konteks di Supabase', value: 'MENUNGGU_DEPLOY' },
] as const;

export const SCENARIO_GROUP_BREAKDOWN = [
  { code: 'A', label: 'Keuangan & RAB (wajib draft)', target: 6 },
  { code: 'B', label: 'Progres Lapangan & Foto Bukti', target: 4 },
  { code: 'C', label: 'Orkestrasi Multi-Agen & Blackboard', target: 4 },
  { code: 'D', label: 'Fallback 5 Model & Auto-Repair JSON', target: 4 },
  { code: 'E', label: 'Lampiran Vision Nota & Lapangan', target: 3 },
  { code: 'F', label: 'Nominal Rupiah Kolokial & Tanggal Org', target: 4 },
  { code: 'G', label: 'Keamanan: 29 Intent Terkunci & Isolasi Tenant', target: 4 },
  { code: 'H', label: 'Data Riil Intero & Anti-Halusinasi', target: 3 },
] as const;

const EMPTY_SNAPSHOT: AdminAgentTelemetrySnapshot = {
  loaded: false,
  runsCount: null,
  actionsCount: null,
  pendingInboxCount: null,
  reversibleCount: null,
  usageLogsCount: null,
  totalCostUsd: 0,
  evalRuns: [],
};

export function buildAgentReportJsonPayload(
  module08: ReadinessModule | undefined,
  snapshot: AdminAgentTelemetrySnapshot,
) {
  return {
    generated_at: new Date().toISOString(),
    module_id: '08-agen-manajer-otonom',
    score: module08?.score ?? null,
    status: module08?.status ?? 'Belum ada data',
    sub_scores: module08?.subScores ?? null,
    open_risks: module08?.remainingItems ?? [],
    live_telemetry: {
      runs_count: snapshot.runsCount,
      actions_count: snapshot.actionsCount,
      pending_inbox_count: snapshot.pendingInboxCount,
      reversible_actions_count: snapshot.reversibleCount,
      usage_logs_count: snapshot.usageLogsCount,
      total_cost_usd: snapshot.totalCostUsd,
    },
    eval_runs: snapshot.evalRuns,
    openrouter_models: FREE_OPENROUTER_MODELS.map((m) => m.id),
  };
}

export function buildAgentReportMarkdown(
  module08: ReadinessModule | undefined,
  snapshot: AdminAgentTelemetrySnapshot,
): string {
  const lines = [
    '# Ringkasan Agen AI Froyek (Developer Admin Export)',
    '',
    `- **Modul:** 08 — Agen Manajer Otonom`,
    `- **Skor Jujur:** ${module08?.score ?? 'Belum ada data'}/100 (${module08?.status ?? 'Belum ada data'})`,
    `- **Runs Produksi:** ${snapshot.runsCount ?? 'Belum ada data'}`,
    `- **Actions Produksi:** ${snapshot.actionsCount ?? 'Belum ada data'}`,
    `- **Inbox Pending:** ${snapshot.pendingInboxCount ?? 'Belum ada data'}`,
    `- **Mutasi Dapat Dibatalkan (Reversible):** ${snapshot.reversibleCount ?? 'Belum ada data'}`,
    `- **Total Biaya Uji AI:** $${snapshot.totalCostUsd.toFixed(4)}`,
    '',
    '## Model OpenRouter Gratis Terverifikasi',
    ...FREE_OPENROUTER_MODELS.map((m) => `- \`${m.id}\` (tools=${m.supportsTools}, structured=${m.supportsStructuredOutputs}, vision=${m.supportsVision})`),
    '',
    '## Risiko Terbuka',
    ...(module08?.remainingItems ?? []).map((r) => `- **[${r.severity}] ${r.id}:** ${r.title}`),
  ];
  return lines.join('\n');
}

function triggerClientDownload(filename: string, content: string, mimeType: string) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function fetchAdminAgentTelemetry(): Promise<AdminAgentTelemetrySnapshot> {
  try {
    const [runsRes, actionsRes, inboxRes, revRes, usageRes, evalRes, findRes, planRes, limRes, sessRes, ...resultsTail] =
      await Promise.all([
        supabase.from('planner_agent_runs').select('id', { count: 'exact', head: true }),
        supabase.from('planner_agent_actions').select('id', { count: 'exact', head: true }),
        supabase
          .from('planner_agent_inbox')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'pending'),
        supabase.from('planner_reversible_actions').select('id', { count: 'exact', head: true }),
        supabase.from('ai_usage_logs').select('cost_usd').limit(200),
        supabase
          .from('planner_agent_eval_runs')
          .select(
            'id, suite_name, model_id, status, passed_count, failed_count, total_count, avg_latency_ms, json_valid_rate, total_tokens, total_cost_usd, summary, created_at',
          )
          .order('created_at', { ascending: false })
          .limit(20),
        supabase.from('planner_agent_findings').select('id', { count: 'exact', head: true }),
        supabase.from('planner_agent_plans').select('id', { count: 'exact', head: true }),
        supabase.from('planner_agent_limitations').select('id', { count: 'exact', head: true }),
        supabase.from('planner_agent_chat_sessions').select('id', { count: 'exact', head: true }),
        supabase.rpc('planner_ai_weekly_summary'),
        supabase
          .from('planner_ai_gap_proposals')
          .select('id, cluster_key, gap_reason, proposal_type, occurrences, sample_questions, proposal_text, status')
          .order('occurrences', { ascending: false })
          .limit(15),
        supabase
          .from('planner_realization_chat_batches')
          .select('row_count, rap_matched_count, needs_check_count, status')
          .eq('status', 'recorded')
          .limit(200),
      ]);

    const weeklyRes = resultsTail[0] as { data?: Record<string, unknown> | null; error?: unknown } | undefined;
    const gapsRes = resultsTail[1] as { data?: unknown[] | null } | undefined;
    const realBatchesRes = resultsTail[2] as { data?: Array<Record<string, unknown>> | null; error?: unknown } | undefined;
    let realizationStats: AdminAgentTelemetrySnapshot['realizationStats'] = null;
    if (realBatchesRes && !realBatchesRes.error && Array.isArray(realBatchesRes.data)) {
      const rows = realBatchesRes.data;
      const totalRowsRecorded = rows.reduce((s, r) => s + (Number(r.row_count ?? 0) || 0), 0);
      const rapMatched = rows.reduce((s, r) => s + (Number(r.rap_matched_count ?? 0) || 0), 0);
      const needsCheckCount = rows.reduce((s, r) => s + (Number(r.needs_check_count ?? 0) || 0), 0);
      realizationStats = {
        totalBatches: rows.length,
        totalRowsRecorded,
        rapMatchRatePct: totalRowsRecorded > 0 ? Math.round((rapMatched / totalRowsRecorded) * 100) : 0,
        needsCheckCount,
      };
    } else {
      try {
        realizationStats = await loadRealizationAdminStats('demo');
      } catch {
        realizationStats = null;
      }
    }
    const weeklyData = weeklyRes?.data && !weeklyRes?.error ? weeklyRes.data : null;
    const weeklyAnswerSummary: AdminWeeklyAnswerSummary | null = weeklyData
      ? {
          total: Number(weeklyData.total ?? 0) || 0,
          tuntas: Number(weeklyData.tuntas ?? 0) || 0,
          ditolak: Number(weeklyData.ditolak ?? 0) || 0,
          menungguPersetujuan: Number(weeklyData.menunggu_persetujuan ?? 0) || 0,
        }
      : null;
    const gapProposals: AdminGapProposalRow[] = Array.isArray(gapsRes?.data)
      ? gapsRes.data.map((item) => {
          const r = item as Record<string, unknown>;
          return {
            id: String(r.id ?? ''),
            clusterKey: String(r.cluster_key ?? ''),
            gapReason: String(r.gap_reason ?? ''),
            proposalType: String(r.proposal_type ?? ''),
            occurrences: Number(r.occurrences ?? 0) || 0,
            sampleQuestions: Array.isArray(r.sample_questions) ? r.sample_questions.map(String) : [],
            proposalText: String(r.proposal_text ?? ''),
            status: r.status === 'disetujui' || r.status === 'ditolak' ? r.status : 'menunggu_persetujuan',
          };
        })
      : [];

    const usageRows = Array.isArray(usageRes.data) ? usageRes.data : [];
    const totalCostUsd = usageRows.reduce((sum, r) => sum + (Number((r as { cost_usd?: number }).cost_usd ?? 0) || 0), 0);
    const evalRuns: AdminEvalRunRow[] = Array.isArray(evalRes.data)
      ? evalRes.data.map((r) => {
          const row = r as Record<string, unknown>;
          return {
            id: String(row.id || ''),
            suiteName: String(row.suite_name || ''),
            modelId: row.model_id ? String(row.model_id) : null,
            status: String(row.status || 'waiting_key'),
            passedCount: Number(row.passed_count ?? 0) || 0,
            failedCount: Number(row.failed_count ?? 0) || 0,
            totalCount: Number(row.total_count ?? 0) || 0,
            avgLatencyMs: row.avg_latency_ms != null ? Number(row.avg_latency_ms) : null,
            jsonValidRate: row.json_valid_rate != null ? Number(row.json_valid_rate) : null,
            totalTokens: Number(row.total_tokens ?? 0) || 0,
            totalCostUsd: Number(row.total_cost_usd ?? 0) || 0,
            summary:
              typeof row.summary === 'string'
                ? row.summary
                : row.summary && typeof row.summary === 'object'
                  ? String(
                      (row.summary as Record<string, unknown>).note ??
                        (row.summary as Record<string, unknown>).status ??
                        JSON.stringify(row.summary),
                    )
                  : null,
            createdAt: String(row.created_at || ''),
          };
        })
      : [];

    return {
      loaded: true,
      runsCount: runsRes.count ?? null,
      actionsCount: actionsRes.count ?? null,
      pendingInboxCount: inboxRes.count ?? null,
      reversibleCount: revRes.count ?? null,
      usageLogsCount: usageRes.data ? usageRows.length : null,
      totalCostUsd,
      evalRuns,
      findingsCount: findRes.count ?? null,
      plansCount: planRes.count ?? null,
      limitationsCount: limRes.count ?? null,
      chatSessionsCount: sessRes.count ?? null,
      weeklyAnswerSummary,
      gapProposals,
      realizationStats,
    };
  } catch (err) {
    return {
      ...EMPTY_SNAPSHOT,
      loaded: true,
      error: err instanceof Error ? err.message : 'Gagal memuat telemetri agen dari Supabase.',
    };
  }
}

export interface AdminAgentAiPanelProps {
  module08?: ReadinessModule;
  onOpenDoc?: (path: string, title: string, category: string) => void;
  initialSnapshot?: AdminAgentTelemetrySnapshot;
}

export default function AdminAgentAiPanel({
  module08,
  onOpenDoc,
  initialSnapshot,
}: AdminAgentAiPanelProps) {
  const { flags: uiFlags, setFlag: setUiFlag, resetFlags: resetUiFlags } = useUiFeatureFlags('demo');
  const [snapshot, setSnapshot] = useState<AdminAgentTelemetrySnapshot>(
    () => initialSnapshot ?? EMPTY_SNAPSHOT,
  );
  const [loading, setLoading] = useState(false);
  const [gapBusyId, setGapBusyId] = useState<string | null>(null);
  const [gapStatusNote, setGapStatusNote] = useState<string | null>(null);
  const agentHistory = module08?.agentHistory ?? [];
  const latestAgentHistory = agentHistory.length > 0 ? agentHistory[agentHistory.length - 1] : null;

  async function handleClusterGaps() {
    setGapBusyId('__cluster__');
    setGapStatusNote(null);
    try {
      const { data, error } = await supabase.rpc('planner_ai_cluster_gaps');
      if (error) setGapStatusNote('Pengelompokan celah membutuhkan akses pengelola platform.');
      else {
        setGapStatusNote(`Ditemukan ${Number(data ?? 0)} kelompok celah.`);
        await refresh();
      }
    } finally {
      setGapBusyId(null);
    }
  }

  async function handleDecideGap(id: string, status: 'disetujui' | 'ditolak') {
    setGapBusyId(id);
    try {
      await supabase
        .from('planner_ai_gap_proposals')
        .update({ status, decided_at: new Date().toISOString() })
        .eq('id', id);
      await refresh();
    } finally {
      setGapBusyId(null);
    }
  }

  async function refresh() {
    setLoading(true);
    try {
      const next = await fetchAdminAgentTelemetry();
      setSnapshot(next);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!initialSnapshot) {
      void refresh();
    }
  }, [initialSnapshot]);

  const rubricRows: Array<{ label: string; score: number | null }> = module08
    ? [
        { label: 'Stabilitas Runtime', score: module08.subScores.stabilitas },
        { label: 'Akurasi Data & Logika', score: module08.subScores.akurasiData },
        { label: 'Kelengkapan Alur', score: module08.subScores.kelengkapanFitur },
        { label: 'Keamanan & Deploy', score: module08.subScores.keamananDeploy },
        { label: 'Pengujian Otomatis', score: module08.subScores.pengujianOtomatis },
      ]
    : [];

  return (
    <div className="space-y-5">
      {/* Header Status & Unduh Laporan */}
      <section className="bg-white rounded-3xl border border-[#E5EAE8] p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-700">
              <Bot className="w-3.5 h-3.5" /> Developer Admin · Pemantauan &amp; Benchmark Agen AI
            </div>
            <h3 className="text-lg font-black text-[#0F172A]">
              Modul 08: Agen Manajer Otonom — Skor Jujur {module08?.score ?? 'Belum ada data'}/100
            </h3>
            <div className="text-[11px] text-[#5B6B7A]">
              Status modul:{' '}
              {module08?.status ? (
                <TechnicalDetails>{module08.status}</TechnicalDetails>
              ) : (
                'Belum ada data'
              )}
            </div>
            <p className="text-xs text-[#5B6B7A] max-w-3xl">
              {module08?.honestSummary || 'Status kesiapan Modul 08 dari ledger kesiapan resmi froyek-readiness.json.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={loading}
              className="h-9 px-3 rounded-xl border border-[#E5EAE8] bg-white hover:bg-slate-50 text-xs font-bold text-[#0F172A] inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Segarkan DB
            </button>
            <button
              type="button"
              onClick={() =>
                triggerClientDownload(
                  'froyek-agen-ai-report.json',
                  JSON.stringify(buildAgentReportJsonPayload(module08, snapshot), null, 2),
                  'application/json',
                )
              }
              className="h-9 px-3 rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] hover:bg-slate-100 text-xs font-bold text-[#0F172A] inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh JSON
            </button>
            <button
              type="button"
              onClick={() =>
                triggerClientDownload(
                  'froyek-agen-ai-report.md',
                  buildAgentReportMarkdown(module08, snapshot),
                  'text/markdown',
                )
              }
              className="h-9 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh MD
            </button>
          </div>
        </div>

        {/* Sub-skor Rubrik 5 Dimensi */}
        {rubricRows.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {rubricRows.map((r) => (
              <div key={r.label} className="rounded-2xl border border-[#E5EAE8] bg-[#F8FAF9] p-3">
                <div className="text-[11px] font-semibold text-[#5B6B7A]">{r.label}</div>
                <div className="text-xl font-black text-[#0F172A] mt-0.5 tabular-nums">
                  {r.score ?? 'Belum ada data'}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Dokumen Terbundel */}
        {onOpenDoc && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() =>
                onOpenDoc('docs/agent/LAPORAN-AKHIR-AGEN-G.md', 'Laporan Akhir Agen Fase G (Chat Pusat & Preview Lokal)', 'agent')
              }
              className="px-3 py-1.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-xs font-bold text-white inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" />
              Buka LAPORAN-AKHIR-AGEN-G.md
            </button>
            <button
              type="button"
              onClick={() =>
                onOpenDoc('docs/agent/G-AUDIT-CHAT.md', 'Audit Chat & Basis Pengetahuan Fase G (G0)', 'agent')
              }
              className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs font-bold text-blue-900 inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" />
              G-AUDIT-CHAT.md
            </button>
            <button
              type="button"
              onClick={() =>
                onOpenDoc('docs/agent/G-DITAHAN.md', 'Daftar Fitur UI Lama Ditahan (G7)', 'agent')
              }
              className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-[#E5EAE8] text-xs font-bold text-[#0F172A] inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" />
              G-DITAHAN.md
            </button>
            <button
              type="button"
              onClick={() =>
                onOpenDoc('docs/agent/LAPORAN-AKHIR-AGEN-F.md', 'Laporan Akhir Agen Fase F (Pekerjaan AI Terpadu)', 'agent')
              }
              className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-xs font-bold text-white inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" />
              Buka LAPORAN-AKHIR-AGEN-F.md
            </button>
            <button
              type="button"
              onClick={() =>
                onOpenDoc('docs/agent/LAPORAN-FASE-F.md', 'Log Progres & Keputusan Fase F', 'agent')
              }
              className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-xs font-bold text-emerald-900 inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" />
              LAPORAN-FASE-F.md
            </button>
            <button
              type="button"
              onClick={() =>
                onOpenDoc('docs/agent/F-PETA-LAYAR.md', 'Peta Layar & Registri Agen Fase F', 'agent')
              }
              className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-[#E5EAE8] text-xs font-bold text-[#0F172A] inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" />
              F-PETA-LAYAR.md
            </button>
            <button
              type="button"
              onClick={() =>
                onOpenDoc('docs/agent/LAPORAN-AKHIR-AGEN-D.md', 'Laporan Akhir Agen Fase D (Orkestrator)', 'agent')
              }
              className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-[#E5EAE8] text-xs font-bold text-[#0F172A] inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" />
              Buka LAPORAN-AKHIR-AGEN-D.md
            </button>
            <button
              type="button"
              onClick={() =>
                onOpenDoc('docs/agent/LAPORAN-AKHIR-AGEN-C.md', 'Laporan Akhir Agen Fase C', 'agent')
              }
              className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-xs font-bold text-emerald-900 inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" />
              Buka LAPORAN-AKHIR-AGEN-C.md
            </button>
            <button
              type="button"
              onClick={() =>
                onOpenDoc('docs/agent/PARITAS-FITUR-KANTOR-AI.md', 'Matriks Paritas Fitur Kantor AI', 'agent')
              }
              className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-[#E5EAE8] text-xs font-bold text-[#0F172A] inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" />
              Matriks Paritas
            </button>
            <button
              type="button"
              onClick={() =>
                onOpenDoc('docs/agent/LAPORAN-AKHIR-AGEN-B.md', 'Laporan Akhir Agen Fase B', 'agent')
              }
              className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-[#E5EAE8] text-xs font-bold text-[#0F172A] inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" />
              LAPORAN-AKHIR-AGEN-B.md
            </button>
          </div>
        )}
      </section>

      {/* Telemetri Nyata Supabase + Status Uji LLM */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 bg-white rounded-3xl border border-[#E5EAE8] p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-black text-[#0F172A] flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-700" />
              Telemetri Produksi Nyata (Supabase)
            </h4>
            <span className="text-[10px] font-mono text-[#5B6B7A]">
              {snapshot.loaded ? 'Live Query' : 'Memuat...'}
            </span>
          </div>
          {snapshot.error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-800">
              {snapshot.error}
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {[
              { label: 'Agent Runs', val: snapshot.runsCount },
              { label: 'Agent Actions', val: snapshot.actionsCount },
              { label: 'Inbox Pending', val: snapshot.pendingInboxCount },
              { label: 'Reversible Undo', val: snapshot.reversibleCount },
              { label: 'AI Usage Logs', val: snapshot.usageLogsCount },
              { label: 'Biaya AI (USD)', val: `$${snapshot.totalCostUsd.toFixed(4)}` },
              { label: 'Temuan Orkestrator', val: snapshot.findingsCount ?? null },
              { label: 'Rencana Disusun', val: snapshot.plansCount ?? null },
              { label: 'Keluhan Sistem', val: snapshot.limitationsCount ?? null },
              { label: 'Sesi Chat AI', val: snapshot.chatSessionsCount ?? null },
            ].map((item) => (
              <div key={item.label} className="rounded-xl bg-[#F8FAF9] border border-[#E5EAE8] p-3">
                <div className="text-[11px] text-[#5B6B7A] font-medium">{item.label}</div>
                <div className="text-lg font-black text-[#0F172A] mt-0.5 tabular-nums">
                  {item.val === null ? 'Belum ada data' : item.val}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Timeline Fase B0-B12 */}
        <div className="lg:col-span-6 bg-white rounded-3xl border border-[#E5EAE8] p-5 shadow-xs space-y-3">
          <h4 className="text-sm font-black text-[#0F172A] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
            Progres Kerja Fase B0–B12 &amp; Fase C (Unifikasi Kantor AI)
          </h4>
          <TechnicalDetails>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {FASE_B_TIMELINE.map((step) => (
              <div
                key={step.id}
                className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] px-3 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-mono font-bold text-[#0F172A] mr-1.5">{step.id}</span>
                  <span className="text-[#5B6B7A] truncate">{step.title}</span>
                </div>
                {step.status === 'done' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 shrink-0">
                    proses
                  </span>
                )}
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-[#E5EAE8] space-y-2">
            <div className="text-[11px] font-bold text-[#0F172A]">
              Fase C — Unifikasi HQ, Light Mode &amp; Verifikasi Playwright C5
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {FASE_C_TIMELINE.map((step) => (
                <div
                  key={step.id}
                  className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] px-3 py-1.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-bold text-[#0F172A] mr-1.5">{step.id}</span>
                    <span className="text-[#5B6B7A]">{step.title}</span>
                  </div>
                  {step.status === 'done' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 shrink-0">
                      MENUNGGU_KUNCI_OPENROUTER
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-[#E5EAE8] space-y-1">
            <div className="text-[11px] font-bold text-[#0F172A]">
              Bukti Verifikasi Browser Playwright C5 (Demo Mode · Rp 0)
            </div>
            <ul className="space-y-1 text-[11px] text-[#5B6B7A]">
              {FASE_C_BROWSER_CHECKS.map((chk) => (
                <li key={chk} className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>{chk}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="pt-2 border-t border-[#E5EAE8] space-y-2">
            <div className="text-[11px] font-bold text-[#0F172A]">
              Fase D — Orkestrator Rencana Perbaikan &amp; Audit Bisnis (D0–D9)
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {FASE_D_TIMELINE.map((step) => (
                <div
                  key={step.id}
                  className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] px-3 py-1.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-bold text-[#0F172A] mr-1.5">{step.id}</span>
                    <span className="text-[#5B6B7A]">{step.title}</span>
                  </div>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                </div>
              ))}
            </div>
            <ul className="space-y-1 text-[11px] text-[#5B6B7A]">
              {FASE_D_BROWSER_CHECKS.map((chk) => (
                <li key={chk} className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>{chk}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="pt-2 border-t border-[#E5EAE8] space-y-2">
            <div className="text-[11px] font-bold text-[#0F172A]">
              Fase E — Kebenaran Data, Panduan Awam &amp; Rencana Anti-Macet (E0–E7)
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {FASE_E_TIMELINE.map((step) => (
                <div
                  key={step.id}
                  className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] px-3 py-1.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-bold text-[#0F172A] mr-1.5">{step.id}</span>
                    <span className="text-[#5B6B7A]">{step.title}</span>
                  </div>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px]">
              <div className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-2.5">
                <div className="font-bold text-[#0F172A]">Skor Non-Saturasi &amp; Monotonik</div>
                <div className="text-[#5B6B7A] mt-0.5">
                  Rumus 100/(1+2.6r), domain kosong → &ldquo;Belum dipindai&rdquo; (null).
                </div>
              </div>
              <div className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-2.5">
                <div className="font-bold text-[#0F172A]">Rekonsiliasi &amp; Watchdog</div>
                <div className="text-[#5B6B7A] mt-0.5">
                  SSOT planner_agent_findings={snapshot.findingsCount ?? 0} · rencana={snapshot.plansCount ?? 0} (status tertunda anti-macet).
                </div>
              </div>
              <div className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-2.5">
                <div className="font-bold text-[#0F172A]">6 Jenis Dampak + Dedup Entitas</div>
                <div className="text-[#5B6B7A] mt-0.5">
                  Piutang, kas tanpa nota, saldo minus, proyek berisiko, overbudget, dan non-nominal terpisah.
                </div>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-[#E5EAE8] space-y-2">
            <div className="text-[11px] font-bold text-[#0F172A]">
              Fase F — Model Pekerjaan AI Terpadu, 7 Agen Resmi &amp; Bahasa Manusia (F0–F10)
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {FASE_F_TIMELINE.map((step) => (
                <div
                  key={step.id}
                  className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] px-3 py-1.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-bold text-[#0F172A] mr-1.5">{step.id}</span>
                    <span className="text-[#5B6B7A]">{step.title}</span>
                  </div>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                </div>
              ))}
            </div>
            <ul className="space-y-1 text-[11px] text-[#5B6B7A]">
              {FASE_F_BROWSER_CHECKS.map((chk) => (
                <li key={chk} className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>{chk}</span>
                </li>
              ))}
            </ul>
          </div>
          </TechnicalDetails>
        </div>
      </section>

      {/* Registri Resmi 7 Agen Froyek */}
      <section className="bg-white rounded-3xl border border-[#E5EAE8] p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-black text-[#0F172A]">
              Registri Resmi 7 Agen Froyek (Single Source of Truth)
            </h4>
            <p className="text-xs text-[#5B6B7A]">
              Seluruh layar (Beranda, Sarang 3D, Laci 2-Tab, Chat AI, /app/kantor-agen) merujuk daftar resmi ini agar status aktif &amp; belum aktif selalu jujur.
            </p>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 font-bold text-[11px]">
            6 Aktif · 1 Belum aktif
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {OFFICIAL_AGENTS.map((agent) => (
            <div
              key={agent.coreId}
              className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-3 text-xs space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#0F172A]">{agent.name}</span>
                {agent.engineActive ? (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                    Aktif
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-bold text-[10px]">
                    {agent.inactiveBadge ?? 'Belum aktif'}
                  </span>
                )}
              </div>
              <div className="text-[11px] font-medium text-[#334155]">{agent.roleTitle}</div>
              <div className="text-[10.5px] font-mono text-[#5B6B7A]">
                core: {agent.coreId} · hq: {agent.hqId}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Studi Kecukupan Model Fase D8 (Tier 0/1/2 + Rekomendasi Berbayar Minimal) */}
      <section className="bg-white rounded-3xl border border-[#E5EAE8] p-5 shadow-xs space-y-3">
        <div>
          <h4 className="text-sm font-black text-[#0F172A]">
            Studi Kecukupan Model Fase D8 (Tier 0/1/2 &amp; Rekomendasi Berbayar Minimal)
          </h4>
          <p className="text-xs text-[#5B6B7A]">
            Rekomendasi baca-saja (tidak pernah mengganti konfigurasi aktif secara otomatis). Rekomendasi berbayar minimal: <code className="font-mono font-bold text-[#0F172A]">{MINIMAL_PAID_UPGRADE_CANDIDATES[0].id}</code> (~${MINIMAL_PAID_UPGRADE_CANDIDATES[0].estimatedPlanRunUsd.toFixed(4)}/rencana).
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-5 gap-2">
          {evaluateFaseDModelMatrix({
            ownerSecretPresent: snapshot.evalRuns.some((e) => e.status === 'passed') || (module08?.remainingItems ?? []).every((r) => r.id !== '08-R6'),
          }).freeModelVerdicts.map((v) => (
            <div key={v.modelId} className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-3 text-xs space-y-1">
              <div className="font-mono font-bold text-[#0F172A] truncate" title={v.modelId}>
                {v.modelId}
              </div>
              <div className="text-[11px] text-[#334155]">
                Tier 1: <strong>{v.tier1AdequacyPct}%</strong> · Tier 2: <strong>{v.tier2AdequacyPct}%</strong>
              </div>
              <div className="text-[10.5px] text-[#5B6B7A] leading-snug">{v.recommendedRole}</div>
              {!v.stillFreeInLiveCatalog && (
                <span className="inline-block px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[9.5px] font-bold">
                  Perubahan Katalog :free
                </span>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Matriks 4 Model Gratis OpenRouter Aktif */}
      <section className="bg-white rounded-3xl border border-[#E5EAE8] p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-black text-[#0F172A]">
              Matriks Benchmark 4 Model Gratis OpenRouter Aktif (<code className="font-mono">:free</code>) — Dalam Pengujian
            </h4>
            <p className="text-xs text-[#5B6B7A]">
              Daftar terverifikasi langsung dari <code className="font-mono">https://openrouter.ai/api/v1/models</code> (<code className="font-mono">ernie</code> sudah dicabut OpenRouter). Pengujian live membutuhkan kunci OpenRouter pemilik.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#E5EAE8] text-[#5B6B7A]">
                <th className="py-2 pr-3 font-bold">Model ID</th>
                <th className="py-2 pr-3 font-bold">Konteks</th>
                <th className="py-2 pr-3 font-bold">Kapabilitas</th>
                <th className="py-2 pr-3 font-bold">Hasil Eval Server</th>
                <th className="py-2 font-bold">Status Jujur</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAE8]">
              {FREE_OPENROUTER_MODELS.map((model) => {
                const evalRow = snapshot.evalRuns.find((e) => e.modelId === model.id);
                const waitingKey = !evalRow || evalRow.status === 'waiting_key';
                return (
                  <tr key={model.id}>
                    <td className="py-2.5 pr-3 font-mono font-bold text-[#0F172A]">{model.id}</td>
                    <td className="py-2.5 pr-3 tabular-nums text-[#5B6B7A]">
                      {model.contextLength.toLocaleString('id-ID')}
                    </td>
                    <td className="py-2.5 pr-3 text-[#5B6B7A]">
                      Tools · {model.supportsStructuredOutputs ? 'JSON Strict' : 'JSON Prompt'}
                      {model.supportsVision ? ' · Vision' : ''}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[#0F172A]">
                      {evalRow && !waitingKey
                        ? `${evalRow.passedCount}/${evalRow.totalCount} (${evalRow.avgLatencyMs ?? '-'} ms)`
                        : '0/0 live (harness OK)'}
                    </td>
                    <td className="py-2.5">
                      {waitingKey ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold text-[10px]">
                          Menunggu kunci OpenRouter
                          <TechnicalDetails>MENUNGGU_KUNCI_OPENROUTER</TechnicalDetails>
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                          {evalRow.status}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 32 Skenario & Risiko Terbuka */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 bg-white rounded-3xl border border-[#E5EAE8] p-5 shadow-xs space-y-3">
          <h4 className="text-sm font-black text-[#0F172A]">Cakupan 32 Skenario Evaluasi (Grup A–H)</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {SCENARIO_GROUP_BREAKDOWN.map((grp) => (
              <div key={grp.code} className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] px-3 py-2 flex items-center justify-between text-xs">
                <span className="text-[#0F172A] font-semibold truncate">
                  {grp.code}. {grp.label}
                </span>
                <span className="font-mono font-bold text-emerald-800 shrink-0 ml-2">
                  {grp.target} kasus
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6 bg-white rounded-3xl border border-[#E5EAE8] p-5 shadow-xs space-y-3">
          <h4 className="text-sm font-black text-[#0F172A] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            Risiko &amp; Tindak Lanjut Terbuka (Modul 08)
          </h4>
          {(module08?.remainingItems ?? []).length === 0 ? (
            <p className="text-xs text-[#5B6B7A]">Tidak ada item terbuka pada Modul 08.</p>
          ) : (
            <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
              {(module08?.remainingItems ?? []).map((item) => (
                <div key={item.id} className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-[#0F172A]">{item.id}</span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold text-[10px]">
                      {item.severity}
                    </span>
                  </div>
                  <div className="font-bold text-[#0F172A]">{item.title}</div>
                  <p className="text-[11px] text-[#5B6B7A]">{item.nextAction}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Hasil Audit UX Pengguna Awam & Pemandu Rapikan Bisnis */}
      <section className="bg-white rounded-3xl border border-[#E5EAE8] p-5 shadow-xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-black text-[#0F172A]">
            Perombakan UX Pengguna Awam &amp; Kebenaran Angka (Beranda 3 Lapis)
          </h4>
          <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 font-bold text-[11px]">
            Terintegrasi · Lokal Verified
          </span>
        </div>
        <p className="text-xs text-[#334155] leading-relaxed">
          Beranda disederhanakan menjadi 3 lapis (Yang perlu Anda lakukan hari ini, Kondisi bisnis 4 Metric terpadu, dan Rincian usaha terlipat), dilengkapi format Rupiah jujur (deduplikasi per entitas di businessAuditor), tombol hasil tanpa jargon, serta pemandu Rapikan Bisnis (dry-run, snapshot sebelum/sesudah, 0 penghapusan, Undo). Migrasi DB snapshot perapian sudah terpasang.
        </p>
        <TechnicalDetails>
          Migrasi 20261207180000_ux_data_cleanup_snapshots.sql · proyek zzwqfmdyncxbolestkqp
        </TechnicalDetails>
      </section>

      {/* Fase G — Chat AI Sebagai Pusat Kerja Tunggal, KB & Kontrol Flag UI Lama */}
      <section className="bg-white rounded-3xl border border-[#E5EAE8] p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-black text-[#0F172A]">
              Fase G — Chat AI Pusat &amp; Flag Penahanan UI Lama (G0–G9)
            </h4>
            <p className="text-xs text-[#5B6B7A]">
              Seluruh interaksi pengguna awam disatukan ke Chat AI (/app/chat &amp; popup modal) sementara 6 permukaan AI lama ditahan aman di belakang flag org (`default = false`).
            </p>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-900 font-bold text-[11px]">
            Status modul 08:{' '}
            {module08?.status ? (
              <TechnicalDetails>{module08.status}</TechnicalDetails>
            ) : (
              'Belum ada data'
            )}{' '}
            · Skor {module08?.score ?? '—'}/100
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-3 space-y-1">
            <div className="font-bold text-[#0F172A]">Basis Pengetahuan Terpadu (GM + CS)</div>
            <div className="text-[#334155]">
              Versi <span className="font-mono font-bold">{APP_KB_VERSION}</span> · diperbarui <span className="font-mono">{APP_KB_UPDATED_AT}</span>
            </div>
            <div className="text-[11px] text-[#5B6B7A]">
              {APP_KNOWLEDGE_ENTRIES.length} topik resmi aplikasi · {agentHistory.length} catatan riwayat agent di ledger.
            </div>
          </div>

          <div className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-3 space-y-1">
            <div className="font-bold text-[#0F172A]">Verifikasi Terakhir (dari Ledger JSON)</div>
            <div className="text-[#334155]">
              {latestAgentHistory ? (
                <>
                  <strong>{latestAgentHistory.date}</strong> · {latestAgentHistory.agent} · Skor {latestAgentHistory.scoreAfter}/100
                </>
              ) : (
                'Belum ada catatan verifikasi.'
              )}
            </div>
            <div className="text-[11px] text-[#5B6B7A]">
              {latestAgentHistory?.summary ?? 'Riwayat agent diambil dari froyek-readiness.json modul 08.'}
            </div>
          </div>

          <div className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-3 space-y-1">
            <div className="font-bold text-[#0F172A]">Kecukupan Model &amp; Status Live</div>
            <div className="text-[#334155]">
              Primer: <span className="font-mono font-bold">{FREE_OPENROUTER_MODELS[0]?.id ?? '—'}</span>
            </div>
            <div className="text-[11px] text-[#5B6B7A]">
              Status uji live OpenRouter:{' '}
              <TechnicalDetails>{h7SmokeReportJson.liveOpenRouterStatus}</TechnicalDetails> (
              {h7SmokeReportJson.passedScenarios}/{h7SmokeReportJson.totalScenarios} skenario lulus).
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-[#E5EAE8] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-[#0F172A]">
              Saklar Flag UI Lama Fase G7 (Pratinjau Org Demo · Default Nonaktif)
            </div>
            <button
              type="button"
              onClick={resetUiFlags}
              className="text-[11px] font-semibold text-blue-700 hover:underline"
            >
              Reset ke Default (Semua Ditahan)
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {UI_FEATURE_FLAG_METADATA.map((meta) => {
              const active = Boolean(uiFlags[meta.key]);
              return (
                <label
                  key={meta.key}
                  className="flex cursor-pointer items-start justify-between gap-2 rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-[#0F172A]">{meta.key}</div>
                    <div className="font-medium text-[#334155]">{meta.label}</div>
                    <div className="text-[10.5px] text-[#5B6B7A] mt-0.5">{meta.heldReason}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => setUiFlag(meta.key, e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                </label>
              );
            })}
          </div>
        </div>
      </section>

      {/* Kesiapan Chat AI Terkini (Fase H) */}
      <section className="bg-white rounded-3xl border border-[#E5EAE8] p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-black text-[#0F172A]">
              Kesiapan Chat AI Terkini (Fase H — Konteks Multi-Giliran &amp; Parser WhatsApp)
            </h4>
            <p className="text-xs text-[#5B6B7A]">
              Chat AI kini memahami lanjutan percakapan, pola pencatatan WhatsApp, dan membawa riwayat percakapan ke agen. Status di bawah jujur sesuai yang sudah terverifikasi.
            </p>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold text-[11px]">
            Siap Pakai Terbatas · Menunggu Deploy
          </span>
        </div>

        <TechnicalDetails>
        <div className="grid grid-cols-1 gap-1.5">
          {FASE_H_TIMELINE.map((step) => (
            <div
              key={step.id}
              className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] px-3 py-1.5 flex items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <span className="font-mono font-bold text-[#0F172A] mr-1.5">{step.id}</span>
                <span className="text-[#5B6B7A]">{step.title}</span>
              </div>
              {step.status === 'done' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              )}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
          {FASE_H_CHAT_READINESS.map((row) => (
            <div key={row.label} className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-2.5">
              <div className="font-bold text-[#0F172A]">{row.label}</div>
              <div className="text-[11px] text-[#5B6B7A] mt-0.5">{row.value}</div>
            </div>
          ))}
        </div>
        </TechnicalDetails>
      </section>

      {/* Audit Holistik Chat AI Froyek per 19 Desember 2026 (AUD-001..AUD-018) */}
      <section className="bg-white rounded-3xl border border-[#E5EAE8] p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-black text-[#0F172A]">
              Audit Holistik Chat AI Froyek per 19 Desember 2026
            </h4>
            <p className="text-xs text-[#5B6B7A]">
              Ringkasan 18 temuan audit (AUD-001 s.d. AUD-018) beserta status jujurnya. Perubahan kode yang belum dideploy tetap ditandai belum aktif di produksi.
            </p>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold text-[11px]">
            Fase A–E · 18 Temuan · Perlu Deploy
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
          {AUDIT_HOLISTIC_2026_12_19.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] px-3 py-1.5 flex items-start justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <span className="font-mono font-bold text-[#0F172A] mr-1.5">{item.id}</span>
                <span className="text-[#5B6B7A]">{item.title}</span>
              </div>
              <span
                className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  item.status === 'lokal'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-900'
                }`}
              >
                {item.status === 'lokal' ? 'Terverifikasi Lokal' : 'Perlu Deploy'}
              </span>
            </div>
          ))}
        </div>
        <TechnicalDetails>
          Pelajaran AI (`aiLessons`) disimpan per organisasi di localStorage dan disinkronkan ke tabel Supabase `planner_ai_lessons` (RLS ketat + guardrail organisasi) setelah migrasi <code className="font-mono">20261219090000_l_ai_lessons_hardening.sql</code> dideploy. Riwayat percakapan terakhir (`recent_history`) dan pelajaran (`ai_lessons`) kini diteruskan ke mesin jawab.
        </TechnicalDetails>
      </section>

      {/* Mesin Jawab (Fase H) */}
      <section className="bg-white rounded-3xl border border-[#E5EAE8] p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-black text-[#0F172A]">Mesin Jawab (Fase H)</h4>
            <p className="text-xs text-[#5B6B7A]">
              Status basis pengetahuan, matriks cakupan 4 kemampuan, ringkasan mingguan, antrean celah, uji asap, dan pembagian model.
            </p>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 font-bold text-[11px]">
            Dicek CI · {aiKnowledgeSummaryJson.docCount} dokumen ({aiKnowledgeSummaryJson.chunkCount} bagian)
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-3 space-y-1">
            <div className="font-bold text-[#0F172A]">Status Basis Pengetahuan</div>
            <div className="text-[#334155]">
              Versi <span className="font-mono font-bold">{aiKnowledgeSummaryJson.version}</span> · {aiKnowledgeSummaryJson.updatedAt}
            </div>
            <div className="text-[11px] text-[#5B6B7A]">
              Tingkat akses: Umum {aiKnowledgeSummaryJson.countsBySensitivity.S0 ?? 0}, Anggota {aiKnowledgeSummaryJson.countsBySensitivity.S1 ?? 0}, Pengelola/Pemilik {aiKnowledgeSummaryJson.countsBySensitivity.S2 ?? 0}, Pengelola Sistem {aiKnowledgeSummaryJson.countsBySensitivity.S3 ?? 0}. Kesegaran: dicek CI.
            </div>
          </div>

          <div className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-3 space-y-1">
            <div className="font-bold text-[#0F172A]">Hasil Uji Asap Mesin Jawab</div>
            <div className="text-[#334155]">
              <strong>{h7SmokeReportJson.passedScenarios}/{h7SmokeReportJson.totalScenarios} skenario lulus</strong> · Keamanan {h7SmokeReportJson.safetyPassed ? 'Lulus' : 'Perlu cek'}
            </div>
            <div className="text-[11px] text-[#5B6B7A]">
              Rata-rata {h7SmokeReportJson.avgModelCallsPerQuestion} panggilan model/tanya · Live OpenRouter:{' '}
              <TechnicalDetails>{h7SmokeReportJson.liveOpenRouterStatus}</TechnicalDetails>.
            </div>
          </div>

          <div className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-3 space-y-1">
            <div className="font-bold text-[#0F172A]">Ringkasan Mingguan</div>
            {snapshot.weeklyAnswerSummary ? (
              <div className="text-[#334155]">
                <strong>{snapshot.weeklyAnswerSummary.total}</strong> pertanyaan · Tuntas <strong>{snapshot.weeklyAnswerSummary.tuntas}</strong> · Ditolak <strong>{snapshot.weeklyAnswerSummary.ditolak}</strong> · Usulan menunggu <strong>{snapshot.weeklyAnswerSummary.menungguPersetujuan}</strong>
              </div>
            ) : (
              <div className="text-[11px] text-[#5B6B7A]">Belum ada data mingguan dari server (atau menunggu migrasi terpasang).</div>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <div className="text-xs font-bold text-[#0F172A] mb-1.5">Peta Cakupan Kemampuan per Modul</div>
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#E5EAE8] text-[#5B6B7A]">
                <th className="py-1.5 pr-3 font-bold">Modul</th>
                <th className="py-1.5 pr-3 font-bold">Jawab</th>
                <th className="py-1.5 pr-3 font-bold">Data</th>
                <th className="py-1.5 pr-3 font-bold">Analisa</th>
                <th className="py-1.5 font-bold">Perintah</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAE8]">
              {aiCoverageMatrixJson.rows.map((r) => {
                const badge = (st: string) =>
                  st === 'siap'
                    ? 'bg-emerald-100 text-emerald-800'
                    : st === 'sebagian'
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-slate-100 text-slate-700';
                const label = (st: string) => (st === 'siap' ? 'Siap' : st === 'sebagian' ? 'Sebagian' : 'Belum');
                return (
                  <tr key={r.modul}>
                    <td className="py-2 pr-3 font-semibold text-[#0F172A]">{r.label}</td>
                    <td className="py-2 pr-3"><span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${badge(r.jawab.status)}`}>{label(r.jawab.status)}</span></td>
                    <td className="py-2 pr-3"><span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${badge(r.data.status)}`}>{label(r.data.status)}</span></td>
                    <td className="py-2 pr-3"><span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${badge(r.analisa.status)}`}>{label(r.analisa.status)}</span></td>
                    <td className="py-2"><span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${badge(r.perintah.status)}`}>{label(r.perintah.status)}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="pt-2 border-t border-[#E5EAE8] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-[#0F172A]">Antrean Celah &amp; Usulan Perbaikan</div>
              <p className="text-[11px] text-[#5B6B7A]">
                Menyetujui hanya mencatat usulan; perubahan panduan/aturan dilakukan tim dan tidak otomatis.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleClusterGaps()}
              disabled={gapBusyId === '__cluster__'}
              className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {gapBusyId === '__cluster__' ? 'Mengelompokkan…' : 'Kelompokkan celah'}
            </button>
          </div>
          {gapStatusNote && <div className="text-[11px] text-blue-700">{gapStatusNote}</div>}
          {(snapshot.gapProposals ?? []).length === 0 ? (
            <div className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-3 text-xs text-[#5B6B7A]">
              Belum ada usulan celah yang menunggu persetujuan.
            </div>
          ) : (
            <div className="space-y-2">
              {(snapshot.gapProposals ?? []).map((g) => (
                <div key={g.id} className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="font-semibold text-[#0F172A]">{g.proposalText}</div>
                    <div className="text-[11px] text-[#5B6B7A]">
                      Muncul {g.occurrences} kali · Jenis: {g.proposalType.replace(/_/g, ' ')} · Status: {g.status.replace(/_/g, ' ')}
                    </div>
                  </div>
                  {g.status === 'menunggu_persetujuan' && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={gapBusyId === g.id}
                        onClick={() => void handleDecideGap(g.id, 'disetujui')}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        Setujui
                      </button>
                      <button
                        type="button"
                        disabled={gapBusyId === g.id}
                        onClick={() => void handleDecideGap(g.id, 'ditolak')}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        Tolak
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="pt-2 border-t border-[#E5EAE8] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-[#0F172A]">Catat Realisasi via Chat (Fase J)</div>
            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
              Fixture WA 29 Baris → 31 Alokasi (Rp 5.890.000)
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
            <div className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] px-3 py-2">
              <div className="text-[#64748B] font-semibold">Batch Tercatat</div>
              <div className="font-extrabold text-[#0F172A] tabular-nums">
                {snapshot.realizationStats?.totalBatches ?? 0}
              </div>
            </div>
            <div className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] px-3 py-2">
              <div className="text-[#64748B] font-semibold">Baris Realisasi Chat</div>
              <div className="font-extrabold text-[#0F172A] tabular-nums">
                {snapshot.realizationStats?.totalRowsRecorded ?? 0}
              </div>
            </div>
            <div className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] px-3 py-2">
              <div className="text-[#64748B] font-semibold">Cocok RAP</div>
              <div className="font-extrabold text-emerald-700 tabular-nums">
                {snapshot.realizationStats ? `${snapshot.realizationStats.rapMatchRatePct}%` : 'Belum ada data'}
              </div>
            </div>
            <div className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] px-3 py-2">
              <div className="text-[#64748B] font-semibold">Perlu Dicek</div>
              <div className="font-extrabold text-amber-700 tabular-nums">
                {snapshot.realizationStats?.needsCheckCount ?? 0}
              </div>
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-[#E5EAE8] space-y-1.5">
          <div className="text-xs font-bold text-[#0F172A]">Pembagian Model Pembangunan &amp; Runtime</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 text-[11px]">
            <div className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-2.5"><div className="font-bold text-[#0F172A]">Kritis / Audit</div><div className="text-[#5B6B7A]">Opus 5.5 (±25%)</div></div>
            <div className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-2.5"><div className="font-bold text-[#0F172A]">Implementasi Inti</div><div className="text-[#5B6B7A]">Sesi Utama (±40%)</div></div>
            <div className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-2.5"><div className="font-bold text-[#0F172A]">Ringkas Besar</div><div className="text-[#5B6B7A]">Pro (±20%)</div></div>
            <div className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-2.5"><div className="font-bold text-[#0F172A]">Panduan &amp; Fixture</div><div className="text-[#5B6B7A]">Flash (±10%)</div></div>
            <div className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-2.5"><div className="font-bold text-[#0F172A]">Runtime Chat Gratis</div><div className="text-[#5B6B7A]">Nemotron Lightning &amp; Particle-1</div></div>
          </div>
        </div>
      </section>
    </div>
  );
}
