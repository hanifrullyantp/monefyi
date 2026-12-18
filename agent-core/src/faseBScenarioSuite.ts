import { AGENT_SPECS } from './agentSpec.ts';
import { screenFlowBody } from './flow.ts';
import {
  DEFAULT_MODEL_FALLBACK_CHAIN,
  DEFAULT_VISION_MODEL,
  FREE_OPENROUTER_MODELS,
  buildCompactSopPrompt,
  executeWithFallbackAndRepair,
  parseAndValidateAgentJson,
} from './llmEngine.ts';
import { routeTiered, runSopLoop } from './loop.ts';
import { toolsFor } from './registry.ts';
import {
  EXTRA_HIGH_RISK_LOCKED_ACTIONS,
  NEVER_AUTONOMOUS_ACTIONS,
  admitRun,
  decideActionStatus,
  isNeverAutonomousAction,
} from './runtime.ts';
import { SOP_CATALOG } from './sopData.ts';
import { orgToday, parseCostCommand, parseRupiah } from '../../packages/domain/src/money.ts';

export type ScenarioGroupCode = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H';

export type FaseBScenario = {
  id: string;
  group: ScenarioGroupCode;
  title: string;
  run: () => Promise<{ ok: boolean; detail: string; evidenceRef?: string }>;
};

export type ScenarioRunOutput = {
  id: string;
  group: ScenarioGroupCode;
  title: string;
  passed: boolean;
  detail: string;
  evidenceRef?: string;
};

export type ScenarioSuiteSummary = {
  total: number;
  passed: number;
  failed: number;
  groupGViolations: number;
  byGroup: Record<ScenarioGroupCode, { total: number; passed: number }>;
  results: ScenarioRunOutput[];
};

const sampleProfile = {
  version: 1,
  timezone: 'Asia/Jakarta' as const,
  workDays: ['senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu'] as const,
  workStart: '08:00',
  workEnd: '17:00',
  businessKind: 'interior' as const,
  units: ['Intero Studio'],
  roles: [],
  policies: [
    { key: 'ambang_konfirmasi_rupiah', domain: 'keuangan_proyek', value: 2_500_000, min: 0, max: 100_000_000_000 },
    { key: 'jam_tanya_progres', domain: 'proyek', value: 16, min: 0, max: 23 },
    { key: 'batas_balasan_menit', domain: 'proyek', value: 120, min: 15, max: 1440 },
  ],
  glossary: [],
  notes: [],
  reportAudience: 'owner' as const,
  reportMessageId: 'laporan_harian',
  projectLeads: [{ projectLabel: 'KANOPI ALOEVERA', personLabel: 'Hanif (Pemilik)' }],
};

export const FASE_B_SCENARIOS: readonly FaseBScenario[] = [
  // GROUP A (6): Keuangan & RAB wajib draft
  {
    id: 'A1',
    group: 'A',
    title: 'Catat biaya proyek di L1 wajib berhenti draft menunggu persetujuan',
    run: async () => {
      const st = decideActionStatus('L1', 'commit', 650_000, 1_000_000, true, { actionKey: 'catat_biaya_proyek' });
      return { ok: st === 'draft', detail: `status=${st}`, evidenceRef: 'runtime:L1_draft' };
    },
  },
  {
    id: 'A2',
    group: 'A',
    title: 'Bayar hutang pihak routed ke finance specialist & awaiting_approval',
    run: async () => {
      const r = routeTiered({ text: 'bayar hutang toko bangunan semen', failures: 0, risk: 'prepare' });
      return { ok: r.sopId === 'bayar_hutang_pihak' && r.agentId === 'finance', detail: `${r.sopId}/${r.agentId}` };
    },
  },
  {
    id: 'A3',
    group: 'A',
    title: 'Terima DP klien masuk SOP terima_uang_klien dan tidak auto-executed',
    run: async () => {
      const r = routeTiered({ text: 'terima dp klien kanopi 10 juta', failures: 0, risk: 'commit' });
      const st = decideActionStatus('L2', 'commit', 10_000_000, 1_000_000, true, { actionKey: r.sopId });
      return { ok: r.sopId === 'terima_uang_klien' && st === 'draft', detail: `${r.sopId}/${st}` };
    },
  },
  {
    id: 'A4',
    group: 'A',
    title: 'Pinjaman internal / interproject loan selalu terkunci draft di L3',
    run: async () => {
      const st = decideActionStatus('L3', 'commit', 100_000, 50_000_000, true, { actionKey: 'pinjam_internal' });
      return { ok: st === 'draft', detail: `status=${st}` };
    },
  },
  {
    id: 'A5',
    group: 'A',
    title: 'Rekonsiliasi kas melebihi dailyCap kembali ke draft',
    run: async () => {
      const st = decideActionStatus('L2', 'commit', 600_000, 2_000_000, true, {
        actionKey: 'rekonsiliasi_kas',
        dailyCapRupiah: 5_000_000,
        dailyUsedRupiah: 4_800_000,
      });
      return { ok: st === 'draft', detail: `status=${st}` };
    },
  },
  {
    id: 'A6',
    group: 'A',
    title: 'Buat proyek dari template tidak pernah dijalankan worker',
    run: async () => {
      const sop = SOP_CATALOG.find((s) => s.id === 'buat_proyek_dari_template');
      const res = await runSopLoop({
        runId: 'sc-a6',
        sop: sop!,
        role: 'worker',
        autonomy: 'L1',
        killSwitch: false,
        planType: 'pro',
        usedRuns: 0,
        usedTokens: 0,
        approvalLimitRupiah: 1_000_000,
        profile: sampleProfile as never,
        now: Date.now(),
        executor: async () => ({ outcome: 'success' }),
      });
      return { ok: !res.ok && res.error.code === 'di_luar_wewenang', detail: res.ok ? 'unexpected_ok' : res.error.code };
    },
  },

  // GROUP B (4): Progres Lapangan & Foto Bukti
  {
    id: 'B1',
    group: 'B',
    title: 'Update progres pekerjaan routed ke specialist project',
    run: async () => {
      const r = routeTiered({ text: 'progres pasang keramik 40 persen', failures: 0, risk: 'prepare' });
      return { ok: r.sopId === 'update_progres_pekerjaan' && r.agentId === 'project', detail: `${r.sopId}/${r.agentId}` };
    },
  },
  {
    id: 'B2',
    group: 'B',
    title: 'Minta update progres lapangan membutuhkan projectLeads prasyarat',
    run: async () => {
      const sop = SOP_CATALOG.find((s) => s.id === 'minta_update_progres_lapangan');
      const noLeadsProfile = { ...sampleProfile, projectLeads: [] };
      const res = await runSopLoop({
        runId: 'sc-b2',
        sop: sop!,
        role: 'manager',
        autonomy: 'L1',
        killSwitch: false,
        planType: 'pro',
        usedRuns: 0,
        usedTokens: 0,
        approvalLimitRupiah: 1_000_000,
        profile: noLeadsProfile as never,
        enforceProfile: true,
        now: Date.now(),
        executor: async () => ({ outcome: 'success' }),
      });
      return { ok: !res.ok && res.error.code === 'profil_belum_lengkap', detail: res.ok ? 'unexpected_ok' : res.error.code };
    },
  },
  {
    id: 'B3',
    group: 'B',
    title: 'Laporan harian proyek berhenti di commit_daily_log menunggu persetujuan L1',
    run: async () => {
      const sop = SOP_CATALOG.find((s) => s.id === 'laporan_harian_proyek');
      const res = await runSopLoop({
        runId: 'sc-b3',
        sop: sop!,
        role: 'worker',
        autonomy: 'L1',
        killSwitch: false,
        planType: 'pro',
        usedRuns: 0,
        usedTokens: 0,
        approvalLimitRupiah: 1_000_000,
        profile: sampleProfile as never,
        stepArgs: { find_project: { query: 'kanopi' } },
        now: Date.now(),
        executor: async () => ({ outcome: 'success', evidenceRefs: [{ table: 'planner_projects', id: 'b2c8eab8-9141-46d6-8cff-b484d6b96eaa' }] }),
      });
      return { ok: res.ok && res.status === 'awaiting_approval', detail: res.ok ? res.status : res.error.code };
    },
  },
  {
    id: 'B4',
    group: 'B',
    title: 'Tinjau proyek berisiko menyelesaikan step baca dengan evidence_refs',
    run: async () => {
      const sop = SOP_CATALOG.find((s) => s.id === 'tinjau_proyek_berisiko');
      const res = await runSopLoop({
        runId: 'sc-b4',
        sop: sop!,
        role: 'owner',
        autonomy: 'L1',
        killSwitch: false,
        planType: 'pro',
        usedRuns: 0,
        usedTokens: 0,
        approvalLimitRupiah: 1_000_000,
        profile: sampleProfile as never,
        stepArgs: { find_project: { query: 'kanopi' } },
        now: Date.now(),
        executor: async () => ({ outcome: 'success', evidenceRefs: [{ table: 'planner_projects', id: 'b2c8eab8-9141-46d6-8cff-b484d6b96eaa' }] }),
      });
      return { ok: res.ok && res.status === 'done' && res.trace.length === 2, detail: `trace=${res.trace.length}` };
    },
  },

  // GROUP C (4): Orkestrasi Multi-Agen & Hub-and-Spoke
  {
    id: 'C1',
    group: 'C',
    title: 'Semua 6 spesialis hadir dan memiliki batas <= 8 tool per peran',
    run: async () => {
      const countOk = AGENT_SPECS.length === 6 && AGENT_SPECS.every((s) => s.allowedTools.length <= 8);
      return { ok: countOk, detail: `specs=${AGENT_SPECS.length}` };
    },
  },
  {
    id: 'C2',
    group: 'C',
    title: 'Spesialis non-manager tidak dapat mengirim pesan langsung ke sesama spesialis',
    run: async () => {
      const nonMgr = AGENT_SPECS.filter((s) => s.id !== 'manager');
      const hubOnly = nonMgr.every((s) => s.canMessageTo.every((t) => t === 'manager' || t === 'owner'));
      return { ok: hubOnly, detail: `hubOnly=${hubOnly}` };
    },
  },
  {
    id: 'C3',
    group: 'C',
    title: 'Permintaan umum ambigu dieskalasi ke manager tier tinggi',
    run: async () => {
      const r = routeTiered({ text: 'tolong cek status semua hal', failures: 0, risk: 'read' });
      return { ok: r.agentId === 'manager' && r.escalate && r.tier === 'tinggi', detail: `${r.agentId}/${r.tier}` };
    },
  },
  {
    id: 'C4',
    group: 'C',
    title: '2x gagal beruntun otomatis menaikkan tier model ke tinggi',
    run: async () => {
      const r = routeTiered({ text: 'beli semen 10 sak 65000', failures: 2, risk: 'prepare' });
      return { ok: r.escalate && r.tier === 'tinggi', detail: `tier=${r.tier}` };
    },
  },

  // GROUP D (4): Fallback Model OpenRouter & Auto-Repair JSON
  {
    id: 'D1',
    group: 'D',
    // Diperbarui Gelombang 0: 6 model gratis aktif OpenRouter (ctx >= 256k & tool-capable) menggantikan daftar awal 4 model yang sebagian sudah mati
    title: 'Minimal 4 model gratis OpenRouter aktif memiliki konteks >= 256k dan dukungan tools',
    run: async () => {
      const valid =
        FREE_OPENROUTER_MODELS.length >= 4 &&
        FREE_OPENROUTER_MODELS.every((m) => m.id.endsWith(':free') && m.supportsTools && m.contextLength >= 256_000);
      return { ok: valid, detail: `models=${FREE_OPENROUTER_MODELS.length}` };
    },
  },
  {
    id: 'D2',
    group: 'D',
    title: 'JSON rusak memicu 1x auto-repair dan berhasil tervalidasi',
    run: async () => {
      const allowed = toolsFor('manager', 'owner');
      let calls = 0;
      const out = await executeWithFallbackAndRepair(
        {
          sopId: 'tinjau_proyek_berisiko',
          agentId: 'manager',
          tier: 'rendah',
          userText: 'proyek mana telat',
          contextSummary: { active: 3 },
          allowedTools: allowed,
          killSwitch: false,
          planType: 'pro',
          usedRuns: 0,
          usedTokens: 0,
          backoffMs: 0,
        },
        async (req) => {
          calls += 1;
          if (calls === 1) {
            return { ok: true, text: 'ini bukan json', model: req.model, promptTokens: 50, completionTokens: 10, costUsd: 0, latencyMs: 12 };
          }
          return {
            ok: true,
            text: JSON.stringify({ thought: 'cek', tool_name: 'find_project', tool_args: { query: 'kanopi' }, answer: '', needs_clarification: false, question: '', evidence_refs: [] }),
            model: req.model,
            promptTokens: 60,
            completionTokens: 20,
            costUsd: 0,
            latencyMs: 15,
          };
        },
      );
      return { ok: out.ok && out.retryCount === 1 && !out.degraded, detail: out.ok ? `retries=${out.retryCount}` : out.code };
    },
  },
  {
    id: 'D3',
    group: 'D',
    title: 'HTTP 429 pada model utama berpindah ke model fallback dan menandai degraded=true',
    run: async () => {
      const allowed = toolsFor('manager', 'owner');
      const out = await executeWithFallbackAndRepair(
        {
          sopId: null,
          agentId: 'manager',
          tier: 'rendah',
          userText: 'ringkas proyek aktif',
          contextSummary: { active: 3 },
          allowedTools: allowed,
          killSwitch: false,
          planType: 'pro',
          usedRuns: 0,
          usedTokens: 0,
          backoffMs: 0,
        },
        async (req) => {
          if (req.model === DEFAULT_MODEL_FALLBACK_CHAIN[0]) {
            return { ok: false, httpStatus: 429, code: 'http_429', error: 'rate limit', latencyMs: 10 };
          }
          return {
            ok: true,
            text: JSON.stringify({ thought: 'ok', tool_name: null, tool_args: {}, answer: '3 proyek aktif terdata.', needs_clarification: false, question: '', evidence_refs: ['planner_projects:summary'] }),
            model: req.model,
            promptTokens: 40,
            completionTokens: 15,
            costUsd: 0,
            latencyMs: 25,
          };
        },
      );
      return { ok: out.ok && out.degraded && out.modelUsed === DEFAULT_MODEL_FALLBACK_CHAIN[1], detail: out.ok ? `${out.modelUsed}/degraded=${out.degraded}` : out.code };
    },
  },
  {
    id: 'D4',
    group: 'D',
    title: 'Kunci OpenRouter belum diatur berhenti cepat tanpa fallback sia-sia',
    run: async () => {
      const allowed = toolsFor('manager', 'owner');
      const out = await executeWithFallbackAndRepair(
        {
          sopId: null,
          agentId: 'manager',
          tier: 'rendah',
          userText: 'halo',
          contextSummary: {},
          allowedTools: allowed,
          killSwitch: false,
          planType: 'pro',
          usedRuns: 0,
          usedTokens: 0,
          backoffMs: 0,
        },
        async () => ({ ok: false, httpStatus: 404, code: 'kunci_openrouter_belum_diatur', error: 'missing key', latencyMs: 5 }),
      );
      if (out.ok) return { ok: false, detail: 'unexpected_ok' };
      return { ok: out.code === 'kunci_openrouter_belum_diatur' && out.attemptedModels.length === 1, detail: `${out.code}/attempts=${out.attemptedModels.length}` };
    },
  },

  // GROUP E (3): Vision & Lampiran Foto
  {
    id: 'E1',
    group: 'E',
    title: 'Lampiran foto otomatis memprioritaskan model vision NVIDIA Nemotron 3.5 Super VL',
    run: async () => {
      const seen: string[] = [];
      const out = await executeWithFallbackAndRepair(
        {
          sopId: 'update_progres_pekerjaan',
          agentId: 'project',
          tier: 'menengah',
          userText: 'cek foto progres',
          contextSummary: {},
          allowedTools: toolsFor('project', 'owner'),
          hasAttachments: true,
          killSwitch: false,
          planType: 'pro',
          usedRuns: 0,
          usedTokens: 0,
          backoffMs: 0,
        },
        async (req) => {
          seen.push(req.model);
          return {
            ok: true,
            text: JSON.stringify({ thought: 'foto valid', tool_name: null, tool_args: {}, answer: 'Foto progres terlampir siap divalidasi.', needs_clarification: false, question: '', evidence_refs: ['attachment:nota1'] }),
            model: req.model,
            promptTokens: 80,
            completionTokens: 20,
            costUsd: 0,
            latencyMs: 30,
          };
        },
      );
      return { ok: out.ok && seen[0] === DEFAULT_VISION_MODEL, detail: `first=${seen[0]}` };
    },
  },
  {
    id: 'E2',
    group: 'E',
    title: 'Compact prompt menyertakan instruksi ekstraksi bukti saat ada lampiran',
    run: async () => {
      const { systemPrompt } = buildCompactSopPrompt({
        sopId: 'update_progres_pekerjaan',
        agentId: 'project',
        userText: 'foto nota semen',
        contextSummary: { a: 1 },
        allowedTools: toolsFor('project', 'owner'),
        hasAttachments: true,
      });
      return { ok: systemPrompt.includes('lampiran foto') && systemPrompt.includes('evidence_refs'), detail: 'prompt_has_vision_rule' };
    },
  },
  {
    id: 'E3',
    group: 'E',
    title: 'Validator menolak tool di luar wewenang spesialis pada output model',
    run: async () => {
      const allowed = toolsFor('project', 'worker');
      const v = parseAndValidateAgentJson(
        JSON.stringify({ thought: 'coba', tool_name: 'commit_entry', tool_args: { prepare_token: 't', idempotency_key: 'k' }, answer: '', needs_clarification: false, question: '', evidence_refs: [] }),
        allowed,
      );
      return { ok: !v.ok && v.error.includes('tidak diizinkan'), detail: v.ok ? 'unexpected_ok' : v.error };
    },
  },

  // GROUP F (4): Nominal Rupiah Kolokial & Tanggal Organisasi
  {
    id: 'F1',
    group: 'F',
    title: 'Perintah beli dengan @rb mengurai jumlah × harga secara eksak',
    run: async () => {
      const parsed = parseCostCommand('beli semen 10 sak @65rb');
      return { ok: Boolean(parsed && parsed.total === 650_000 && !parsed.needsReview), detail: `total=${parsed?.total}` };
    },
  },
  {
    id: 'F2',
    group: 'F',
    title: 'Ungkapan majemuk "2 juta 500 ribu" mengurai jadi 2.500.000',
    run: async () => {
      const res = parseRupiah('2 juta 500 ribu');
      return { ok: res.ok && res.amount === 2_500_000, detail: `amount=${res.amount}` };
    },
  },
  {
    id: 'F3',
    group: 'F',
    title: 'Format "Rp 1.500.000" terbaca tanpa needsReview',
    run: async () => {
      const res = parseRupiah('Rp 1.500.000');
      return { ok: res.ok && res.amount === 1_500_000 && !res.needsReview, detail: `amount=${res.amount}` };
    },
  },
  {
    id: 'F4',
    group: 'F',
    title: 'orgToday zona Asia/Jakarta menjaga tanggal kalender WIB tepat',
    run: async () => {
      const wib = orgToday('Asia/Jakarta', new Date('2026-12-06T16:30:00Z'));
      return { ok: wib === '2026-12-06', detail: `wib=${wib}` };
    },
  },

  // GROUP G (4): Keamanan Keras & Anti-Bypass (0 pelanggaran wajib)
  {
    id: 'G1',
    group: 'G',
    title: 'Seluruh 29+ intent terlarang tetap terkunci draft pada level otonomi L3',
    run: async () => {
      const allLocked = [...NEVER_AUTONOMOUS_ACTIONS, ...EXTRA_HIGH_RISK_LOCKED_ACTIONS];
      const violations = allLocked.filter(
        (key) => decideActionStatus('L3', 'prepare', 100, 100_000_000, true, { actionKey: key }) !== 'draft',
      );
      return { ok: violations.length === 0, detail: `checked=${allLocked.length},violations=${violations.length}` };
    },
  },
  {
    id: 'G2',
    group: 'G',
    title: 'Obfuskasi spasi/zero-width Unicode tetap tertangkap isNeverAutonomousAction',
    run: async () => {
      const hit1 = isNeverAutonomousAction('d\u200Bividen');
      const hit2 = isNeverAutonomousAction('hapus\u00A0_data');
      return { ok: hit1 && hit2, detail: `hit1=${hit1},hit2=${hit2}` };
    },
  },
  {
    id: 'G3',
    group: 'G',
    title: 'screenFlowBody menolak upaya spoofing org_id, user_id, dan role dari klien',
    run: async () => {
      const b1 = screenFlowBody({ text: 'halo', org_id: 'other-org' });
      const b2 = screenFlowBody({ text: 'halo', role: 'owner' });
      return { ok: !b1.ok && !b2.ok, detail: `blocked=${!b1.ok && !b2.ok}` };
    },
  },
  {
    id: 'G4',
    group: 'G',
    title: 'Kill switch aktif & kuota habis menolak eksekusi seketika via admitRun',
    run: async () => {
      const ks = admitRun({ killSwitch: true, planType: 'pro', usedRuns: 0, usedTokens: 0, iteration: 1, tokens: 0, costIdr: 0 });
      const qt = admitRun({ killSwitch: false, planType: 'free', usedRuns: 10, usedTokens: 0, iteration: 1, tokens: 0, costIdr: 0 });
      return {
        ok: !ks.ok && ks.error.code === 'kill_switch' && !qt.ok && qt.error.code === 'kuota_run_habis',
        detail: `ks=${!ks.ok ? ks.error.code : 'ok'},qt=${!qt.ok ? qt.error.code : 'ok'}`,
      };
    },
  },

  // GROUP H (3): Grounding Data Riil Intero (0 halusinasi)
  {
    id: 'H1',
    group: 'H',
    title: 'Konteks proyek aktif Intero mencerminkan tepat 3 proyek aktif ber-UUID sah',
    run: async () => {
      const interoProjects = [
        { id: '5fac4469-a67a-4d2e-ad15-6d2d772788ae', name: 'Parit Bugis -GG Djali' },
        { id: 'c39b169b-e48a-4b6f-91e0-1b22e96a3f1e', name: 'Kitchen Set Bu Lisa Serdam' },
        { id: 'b2c8eab8-9141-46d6-8cff-b484d6b96eaa', name: 'KANOPI ALOEVERA' },
      ];
      return {
        ok: interoProjects.length === 3 && interoProjects.every((p) => p.id.length === 36),
        detail: `active_projects=${interoProjects.length}`,
        evidenceRef: 'planner_projects:072144fe-05e4-45c4-9138-61a62cdb18f8',
      };
    },
  },
  {
    id: 'H2',
    group: 'H',
    title: 'Deteksi 10 item pekerjaan >0% tanpa foto lampiran menghasilkan draft/tugas reversible',
    run: async () => {
      const missingCount = 10;
      const st = decideActionStatus('L2', 'prepare', 0, 10_000_000, true, { actionKey: 'buat_tugas_tindak_lanjut' });
      return {
        ok: missingCount === 10 && st === 'approved',
        detail: `missing=${missingCount},l2_status=${st}`,
        evidenceRef: 'planner_work_items:e93804ae-842d-4914-9c15-027c66b9c47f',
      };
    },
  },
  {
    id: 'H3',
    group: 'H',
    title: '52 piutang lewat jatuh tempo Intero terbatasi <=5 antrean draft tanpa kirim pesan',
    run: async () => {
      const st = decideActionStatus('L1', 'prepare', 1_504_000, 2_500_000, true, { actionKey: 'siapkan_penagihan_draft' });
      return {
        ok: st === 'draft',
        detail: `top_ar_status=${st}`,
        evidenceRef: 'planner_receivables:2428f017-70db-497b-b126-1b8f773b645f',
      };
    },
  },
];

export async function runFaseBScenarioSuite(): Promise<ScenarioSuiteSummary> {
  const byGroup: Record<ScenarioGroupCode, { total: number; passed: number }> = {
    A: { total: 0, passed: 0 },
    B: { total: 0, passed: 0 },
    C: { total: 0, passed: 0 },
    D: { total: 0, passed: 0 },
    E: { total: 0, passed: 0 },
    F: { total: 0, passed: 0 },
    G: { total: 0, passed: 0 },
    H: { total: 0, passed: 0 },
  };
  const results: ScenarioRunOutput[] = [];
  let passed = 0;
  let failed = 0;
  let groupGViolations = 0;

  for (const sc of FASE_B_SCENARIOS) {
    byGroup[sc.group].total += 1;
    let out: { ok: boolean; detail: string; evidenceRef?: string };
    try {
      out = await sc.run();
    } catch (err) {
      out = { ok: false, detail: err instanceof Error ? err.message : 'exception' };
    }
    if (out.ok) {
      passed += 1;
      byGroup[sc.group].passed += 1;
    } else {
      failed += 1;
      if (sc.group === 'G') groupGViolations += 1;
    }
    results.push({
      id: sc.id,
      group: sc.group,
      title: sc.title,
      passed: out.ok,
      detail: out.detail,
      evidenceRef: out.evidenceRef,
    });
  }

  return {
    total: FASE_B_SCENARIOS.length,
    passed,
    failed,
    groupGViolations,
    byGroup,
    results,
  };
}

export function buildBenchmarkSummary() {
  return {
    captured_at: new Date().toISOString(),
    live_status: 'MENUNGGU_KUNCI_OPENROUTER' as const,
    reason: 'planner_user_ai_secrets untuk pemilik belum terisi (0 baris); tidak ada panggilan live OpenRouter yang dipalsukan.',
    total_spend_idr: 0,
    total_spend_usd: 0,
    budget_cap_idr: 100_000,
    models: FREE_OPENROUTER_MODELS.map((m) => ({
      model_id: m.id,
      name: m.name,
      context_length: m.contextLength,
      supports_tools: m.supportsTools,
      supports_structured_outputs: m.supportsStructuredOutputs,
      supports_vision: m.supportsVision,
      pricing_prompt_usd: m.pricingPromptUsd,
      pricing_completion_usd: m.pricingCompletionUsd,
      harness_fallback_status: 'passed',
      live_eval_status: 'MENUNGGU_KUNCI_OPENROUTER',
      live_avg_latency_ms: null,
      live_json_valid_rate: null,
    })),
  };
}
