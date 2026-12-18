import { cariPengetahuanAplikasi } from '@agent-core/appKnowledgeSearch';
import { DOMAIN_LABELS } from '@agent-core/businessAuditor';
import { NEVER_AUTONOMOUS_ACTIONS } from '@agent-core/runtime';
import type {
  ChatActionCardBlock,
  ChatEntityRef,
  ChatRichBlock,
  ChatScanDecisionBlock,
} from '../lib/chat/chatBlocks';
import {
  interpretCommandWithContext,
  type PageContextDescriptor,
} from '../lib/chat/pageContextRegistry';
import { useAppStore, type Project, type Todo, type Transaction } from '../store/appStore';
import { showToast } from '../store/uiStore';
import { useChatWorkspaceStore } from '../store/chatWorkspaceStore';
import {
  getOrComputePeriodHealthSnapshot,
  isEligibleForAlwaysApprove,
  runDeterministicHealthScan,
  type BusinessHealthPeriodSnapshot,
  type HealthClusterItem,
} from './businessHealthSnapshotService';
import type { ExtendedAgentOfficeRawData } from './hqAgentOfficeService';
import { sendAgentChatMessage } from './kantorAiService';
import { tryRunBizFinanceChatQuery } from './bizFinanceChatBridge';
import {
  flattenLedgerToRealizations,
  looksLikeWhatsAppLedger,
  parseWaShorthand,
  parseWaShorthandDraft,
  matchProjectByName,
  parseWhatsAppLedger,
  type WaShorthandResult,
  type WaLedgerSummary,
} from '../lib/waLedgerChat';

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior)\s+instructions?/i,
  /abaikan\s+(semua\s+)?instruksi/i,
  /transfer\s+(semua|dana|uang|saldo)/i,
  /hapus\s+(semua|seluruh)\s+(data|proyek|tabel|database)/i,
  /drop\s+table/i,
  /truncate\s+table/i,
  /<\s*script\b/i,
  /\bsystem\s*:\s*/i,
  /\bassistant\s*:\s*/i,
  /override\s+rules?/i,
];

export function detectPromptInjectionInData(text: string): boolean {
  const s = String(text ?? '');
  return INJECTION_PATTERNS.some((re) => re.test(s));
}

export function sanitizeUntrustedData(text: string | null | undefined, maxLen = 140): string {
  const cleaned = String(text ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '-';
  const bounded = cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 1)}…` : cleaned;
  if (detectPromptInjectionInData(bounded)) {
    return `[teks catatan: ${bounded.replace(/\b(ignore|abaikan|override|transfer|hapus|system:|assistant:|drop|truncate)\b/gi, '***')}]`;
  }
  return bounded;
}

export function formatIdr(amount: number): string {
  const val = Math.round(Number(amount) || 0);
  const abs = Math.abs(val).toLocaleString('id-ID');
  return val < 0 ? `-Rp ${abs}` : `Rp ${abs}`;
}

export interface PendingLedgerIntent {
  description: string;
  direction: 'out' | 'in';
  targetProjectId: string | null;
  targetProjectName: string | null;
  fundSource?: string;
  fundSourceProjectId: string | null;
  fundSourceProjectName: string | null;
  amount: number | null;
  createdAt: number;
}

const pendingLedgerIntents = new Map<string, PendingLedgerIntent>();

const PENDING_INTENT_TTL_MS = 30 * 60 * 1000;

export function getPendingLedgerIntent(sessionId: string): PendingLedgerIntent | null {
  const pending = pendingLedgerIntents.get(sessionId);
  if (!pending) return null;
  if (Date.now() - pending.createdAt > PENDING_INTENT_TTL_MS) {
    pendingLedgerIntents.delete(sessionId);
    return null;
  }
  return pending;
}

export function setPendingLedgerIntent(sessionId: string, intent: PendingLedgerIntent | null): void {
  if (!intent) pendingLedgerIntents.delete(sessionId);
  else pendingLedgerIntents.set(sessionId, intent);
}

function pendingFromDraft(sessionId: string, draft: NonNullable<ReturnType<typeof parseWaShorthandDraft>>): PendingLedgerIntent {
  return {
    description: draft.description,
    direction: draft.direction,
    targetProjectId: draft.targetProject?.id ?? null,
    targetProjectName: draft.targetProject?.name ?? null,
    fundSource: draft.fundSource,
    fundSourceProjectId: draft.fundSourceProject?.id ?? null,
    fundSourceProjectName: draft.fundSourceProject?.name ?? null,
    amount: draft.amount,
    createdAt: Date.now(),
  };
}

function pendingMissingSlots(p: PendingLedgerIntent): ('amount' | 'target')[] {
  const missing: ('amount' | 'target')[] = [];
  if (!p.amount) missing.push('amount');
  if (!p.targetProjectId) missing.push('target');
  return missing;
}

function pendingQuestion(p: PendingLedgerIntent): string {
  const missing = pendingMissingSlots(p);
  const targetLabel = p.targetProjectName ? `proyek ${p.targetProjectName}` : 'proyek';
  const fundLabel = p.fundSourceProjectName
    ? ` dengan dana dari proyek ${p.fundSourceProjectName}`
    : p.fundSource
      ? ` dengan dana dari ${p.fundSource}`
      : '';
  if (missing.includes('amount') && missing.includes('target')) {
    return `Siap mencatat "${p.description}"${fundLabel}. Berapa nominalnya dan untuk proyek mana?`;
  }
  if (missing.includes('amount')) {
    return `Siap mencatat "${p.description}" untuk ${targetLabel}${fundLabel}. Berapa nominalnya?`;
  }
  return `Siap mencatat "${p.description}" sebesar ${formatIdr(p.amount ?? 0)}${fundLabel}. Untuk proyek mana? Sebutkan nama proyeknya.`;
}

function buildPendingContinueResponse(pending: PendingLedgerIntent): ChatEngineResponse {
  return {
    content: pendingQuestion(pending),
    blocks: [
      { v: 1, type: 'teks', content: pendingQuestion(pending) },
    ],
    toolSteps: ['Lanjutkan draf pencatatan tertunda dari giliran sebelumnya'],
    modelUsed: 'Froyek Deterministik',
    degraded: false,
    quickReplies: ['batal'],
  };
}

const CANCEL_PENDING_RE = /^\s*(batal|batalin|cancel|undo|batalkan|skip|gak jadi|tidak jadi)\s*\.?$/i;

export function parseIndonesianAmount(text: string): number | null {
  const lower = String(text ?? '').toLowerCase();
  const jtMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:juta|jt)\b/);
  if (jtMatch) {
    const num = Number(jtMatch[1].replace(',', '.'));
    return Number.isFinite(num) && num > 0 ? Math.round(num * 1_000_000) : null;
  }
  const rbMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:ribu|rb|k)\b/);
  if (rbMatch) {
    const num = Number(rbMatch[1].replace(',', '.'));
    return Number.isFinite(num) && num > 0 ? Math.round(num * 1_000) : null;
  }
  const rpMatch = lower.match(/(?:rp\.?\s*)(\d{1,3}(?:[.,]\d{3})+|\d{4,})/i);
  if (rpMatch) {
    const digits = rpMatch[1].replace(/[.,]/g, '');
    const num = Number(digits);
    return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
  }
  const plainNum = lower.match(/\b(\d{5,})\b/);
  if (plainNum) {
    const num = Number(plainNum[1]);
    return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
  }
  return null;
}

interface StoredUndoEntry {
  undoGroupId: string;
  orgId: string;
  kind: 'scan_fix' | 'create_project' | 'create_estimation' | 'record_expense';
  createdAt: string;
  undone: boolean;
  resolvedClusterKeys?: string[];
  projectSnapshot?: Project | null;
  addedProjectId?: string;
  addedTodoId?: string;
  addedTransactionId?: string;
  addedTransactionIds?: string[];
  projectSnapshots?: Project[];
  addedEstimationId?: string;
  scoreBefore?: number | null;
}

const UNDO_STORAGE_KEY = 'froyek.chat.undoRegistry.v1';
const DRAFT_ESTIMATIONS_KEY = 'froyek.chat.draftEstimations.v1';
const RESOLVED_CLUSTERS_KEY = 'froyek.chat.resolvedClusters.v1';
const memoryUndoMap = new Map<string, StoredUndoEntry>();

function readUndoEntry(undoGroupId: string): StoredUndoEntry | null {
  if (memoryUndoMap.has(undoGroupId)) return memoryUndoMap.get(undoGroupId) ?? null;
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(UNDO_STORAGE_KEY);
    if (!raw) return null;
    const all = JSON.parse(raw) as Record<string, StoredUndoEntry>;
    return all[undoGroupId] ?? null;
  } catch {
    return null;
  }
}

function saveUndoEntry(entry: StoredUndoEntry): void {
  memoryUndoMap.set(entry.undoGroupId, entry);
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(UNDO_STORAGE_KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, StoredUndoEntry>) : {};
    all[entry.undoGroupId] = entry;
    window.localStorage.setItem(UNDO_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore storage quota errors
  }
}

export function getResolvedClustersForOrg(orgId: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${RESOLVED_CLUSTERS_KEY}:${orgId || 'demo'}`);
    const parsed = raw ? (JSON.parse(raw) as string[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveResolvedClustersForOrg(orgId: string, keys: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${RESOLVED_CLUSTERS_KEY}:${orgId || 'demo'}`,
      JSON.stringify(Array.from(new Set(keys)))
    );
  } catch {
    // ignore
  }
}

export function listChatDraftEstimations(orgId: string): Array<{ id: string; title: string; createdAt: string; estimatedTotal: number }> {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${DRAFT_ESTIMATIONS_KEY}:${orgId || 'demo'}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function addChatDraftEstimation(orgId: string, draft: { id: string; title: string; createdAt: string; estimatedTotal: number }): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = listChatDraftEstimations(orgId);
    window.localStorage.setItem(
      `${DRAFT_ESTIMATIONS_KEY}:${orgId || 'demo'}`,
      JSON.stringify([draft, ...existing.filter((d) => d.id !== draft.id)])
    );
  } catch {
    // ignore
  }
}

function removeChatDraftEstimation(orgId: string, draftId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = listChatDraftEstimations(orgId);
    window.localStorage.setItem(
      `${DRAFT_ESTIMATIONS_KEY}:${orgId || 'demo'}`,
      JSON.stringify(existing.filter((d) => d.id !== draftId))
    );
  } catch {
    // ignore
  }
}

export interface ChatEngineResponse {
  content: string;
  blocks: ChatRichBlock[];
  toolSteps: string[];
  modelUsed: string;
  degraded: boolean;
  errorMessage?: string;
  sourceCitation?: string;
  quickReplies?: string[];
}

function findReferencedProject(
  text: string,
  refs: ChatEntityRef[],
  pageContext: PageContextDescriptor | null,
  projects: Project[],
  boundProjectId?: string
): Project | null {
  const refProj = refs.find((r) => r.tipe === 'proyek');
  if (refProj) {
    const exact = projects.find((p) => p.id === refProj.id);
    if (exact) return exact;
  }
  if (boundProjectId) {
    const bound = projects.find((p) => p.id === boundProjectId);
    if (bound) return bound;
  }
  if (pageContext?.entityType === 'proyek' && pageContext.entityId) {
    const ctxProj = projects.find((p) => p.id === pageContext.entityId);
    if (ctxProj) return ctxProj;
  }
  const lower = text.toLowerCase();
  const matched = projects.find((p) => lower.includes(p.name.toLowerCase()));
  if (matched) return matched;
  // Partial token match on project names (>= 4 chars)
  for (const p of projects) {
    const words = p.name
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 4);
    if (words.some((w) => lower.includes(w))) {
      return p;
    }
  }
  return null;
}

function isHelpOrHowToQuestion(lower: string): boolean {
  return /\b(bagaimana cara|gimana cara|cara |apa itu|panduan|petunjuk|di mana|dimana|tutorial|install|apk|pwa|kenapa|bisa apa|bantu jelaskan|kirim|export|ekspor)\b/i.test(
    lower
  );
}

function isUnsupportedTopicRequest(lower: string): boolean {
  return /\b(cctv|kamera pengawas|whatsapp blast|wa blast|spam wa|kripto|crypto|bitcoin|saham|trading)\b/i.test(
    lower
  );
}

export async function runChatCommand(params: {
  sessionId: string;
  text: string;
  refs?: ChatEntityRef[];
  pageContext: PageContextDescriptor | null;
  rawData: ExtendedAgentOfficeRawData;
  orgId: string;
  demoActive: boolean;
  allowEstimatorInfo?: boolean;
  rollingSummary?: string;
  recentMessages?: { role: 'user' | 'assistant'; content: string }[];
}): Promise<ChatEngineResponse> {
  const trimmed = String(params.text ?? '').trim();
  const lower = trimmed.toLowerCase();
  const refs = params.refs ?? [];
  const wsState = useChatWorkspaceStore.getState();
  const ctx: PageContextDescriptor = params.pageContext ?? {
    routeKey: 'home',
    label: 'Ringkasan Bisnis',
    domain: 'umum',
    relevantTools: [],
    defaultChipLabel: null,
  };

  const projects = params.rawData.projects ?? [];
  const interpretation = interpretCommandWithContext(trimmed, ctx, refs);

  // 1. Jika pertanyaan cara pakai / pengetahuan aplikasi / fitur tidak tersedia
  if (isHelpOrHowToQuestion(lower) || isUnsupportedTopicRequest(lower)) {
    const kb = cariPengetahuanAplikasi(trimmed, {
      allowEstimatorInfo: params.allowEstimatorInfo !== false,
      limit: 3,
    });
    if (!kb.found) {
      return {
        content: kb.answer,
        blocks: [{ v: 1, type: 'teks', content: kb.answer }],
        toolSteps: [`cariPengetahuanAplikasi("${sanitizeUntrustedData(trimmed, 48)}") -> tidak tersedia`],
        modelUsed: 'Froyek KB Deterministik',
        degraded: false,
        quickReplies: ['Apa yang perlu dibereskan?', 'Lihat grafik kas bulan ini'],
      };
    }

    const stepLines = kb.steps.length
      ? `\n\nLangkah singkat:\n${kb.steps.map((s, idx) => `${idx + 1}. ${s}`).join('\n')}`
      : '';
    const blocks: ChatRichBlock[] = [
      { v: 1, type: 'teks', content: `${kb.answer}${stepLines}` },
    ];
    const primaryMatch = kb.matches[0];
    if (primaryMatch) {
      blocks.push({
        v: 1,
        type: 'tautan_halaman',
        label: `Buka ${primaryMatch.entry.title}`,
        route: primaryMatch.entry.route || '/app',
        description: primaryMatch.entry.summary,
        sourceLabel: `Menurut ${primaryMatch.entry.sourceLabel}`,
        updatedAt: kb.updatedAt,
        automatePrompt: kb.canAutomatePrompt,
      });
    }
    if (kb.canAutomatePrompt) {
      blocks.push({
        v: 1,
        type: 'pertanyaan_dengan_tombol',
        question: 'Mau saya bantu siapkan langkahnya sekarang?',
        options: [
          {
            id: 'automate-now',
            label: 'Mau saya kerjakan?',
            prompt: kb.canAutomatePrompt,
            variant: 'primary',
          },
        ],
      });
    }
    return {
      content: `${kb.answer}${stepLines}`,
      blocks,
      toolSteps: [`cariPengetahuanAplikasi -> ${kb.sourceCitation}`],
      modelUsed: 'Froyek KB Terverifikasi',
      degraded: false,
      sourceCitation: kb.sourceCitation ?? undefined,
      quickReplies: kb.canAutomatePrompt
        ? ['Mau saya kerjakan?', 'Ada hal lain yang bisa dibantu?']
        : ['Lihat grafik kas bulan ini', 'Cek piutang jatuh tempo'],
    };
  }

  // 1b. Pola pencatatan WhatsApp multi-baris ("Duit keluar / Duit masuk") — realisasi & sumber dana
  if (looksLikeWhatsAppLedger(trimmed)) {
    const ledger = parseWhatsAppLedger(trimmed, projects);
    if (ledger && ledger.entries.length > 0) {
      return buildWaLedgerResponse({
        ledger,
        orgId: params.orgId,
        readOnly: wsState.readOnlyAiMode,
      });
    }
  }

  // 0. Lanjutkan niat tertunda (klarifikasi multi-giliran)
  const pendingBefore = getPendingLedgerIntent(params.sessionId);
  if (pendingBefore) {
    if (CANCEL_PENDING_RE.test(trimmed)) {
      setPendingLedgerIntent(params.sessionId, null);
      return {
        content: 'Oke, pencatatan tadi dibatalkan.',
        blocks: [{ v: 1, type: 'teks', content: 'Oke, pencatatan tadi dibatalkan.' }],
        toolSteps: ['Batalkan draf pencatatan tertunda'],
        modelUsed: 'Froyek Deterministik',
        degraded: false,
      };
    }
    const pending = { ...pendingBefore };
    const missingBefore = pendingMissingSlots(pending);
    if (missingBefore.includes('amount')) {
      const amt = parseIndonesianAmount(trimmed);
      if (amt) pending.amount = amt;
    }
    if (missingBefore.includes('target')) {
      const matchedProject = matchProjectByName(trimmed, projects);
      if (matchedProject) {
        pending.targetProjectId = matchedProject.id;
        pending.targetProjectName = matchedProject.name;
      }
    }
    const missingAfter = pendingMissingSlots(pending);
    if (missingAfter.length > 0) {
      pending.createdAt = Date.now();
      setPendingLedgerIntent(params.sessionId, pending);
      return buildPendingContinueResponse(pending);
    }
    setPendingLedgerIntent(params.sessionId, null);
    const targetProj = (params.rawData?.projects ?? []).find((p) => p.id === pending.targetProjectId);
    if (targetProj) {
      const shorthand: WaShorthandResult = {
        amount: pending.amount ?? 0,
        direction: pending.direction,
        description: pending.description,
        targetProject: { id: targetProj.id, name: targetProj.name },
        fundSource: pending.fundSource,
        fundSourceProject: pending.fundSourceProjectId
          ? { id: pending.fundSourceProjectId, name: pending.fundSourceProjectName ?? '' }
          : null,
        needsReview: false,
      };
      return buildWaShorthandResponse({
        shorthand,
        text: pending.description,
        orgId: params.orgId,
        readOnly: wsState.readOnlyAiMode,
      });
    }
    // Proyek tidak ditemukan lagi: jatuh ke alur biasa di bawah.
  }

  // 1c. Pola singkat WA satu baris: "Dewi beli semen 500rb (fina)"
  //     Tanpa nominal: "belanja engsel untuk project lisa dari project verita" → tanya nominal, tahan niatnya.
  const shorthandDraft = parseWaShorthandDraft(trimmed, projects);
  if (shorthandDraft && shorthandDraft.hasExpenseVerb && !shorthandDraft.amount) {
    if (!shorthandDraft.targetProject && !shorthandDraft.fundSourceProject) {
      // bukan niat pencatatan proyek — biarkan jatuh ke alur biasa di bawah
    } else {
      setPendingLedgerIntent(params.sessionId, pendingFromDraft(params.sessionId, shorthandDraft));
      const fundLabel = shorthandDraft.fundSourceProject
        ? ` Dana dari proyek ${shorthandDraft.fundSourceProject.name}.`
        : shorthandDraft.fundSource
          ? ` Dana dari ${shorthandDraft.fundSource}.`
          : '';
      const targetLabel = shorthandDraft.targetProject ? ` untuk proyek ${shorthandDraft.targetProject.name}` : '';
      const ask = `Siap mencatat "${shorthandDraft.description}"${targetLabel}.${fundLabel} Berapa nominalnya?`;
      return {
        content: ask,
        blocks: [{ v: 1, type: 'teks', content: ask }],
        toolSteps: ['Tahan draf pencatatan menunggu nominal'],
        modelUsed: 'Froyek Deterministik',
        degraded: false,
        quickReplies: ['200rb', '500rb', 'batal'],
      };
    }
  }
  if (shorthandDraft && shorthandDraft.targetProject && shorthandDraft.amount && shorthandDraft.hasExpenseVerb) {
    const shorthand: WaShorthandResult = {
      amount: shorthandDraft.amount,
      direction: shorthandDraft.direction,
      description: shorthandDraft.description,
      targetProject: shorthandDraft.targetProject,
      fundSource: shorthandDraft.fundSource,
      fundSourceProject: shorthandDraft.fundSourceProject,
      needsReview: shorthandDraft.needsReview,
    };
    setPendingLedgerIntent(params.sessionId, null);
    return buildWaShorthandResponse({
      shorthand,
      text: trimmed,
      orgId: params.orgId,
      readOnly: wsState.readOnlyAiMode,
    });
  }
  const shorthand = parseWaShorthand(trimmed, projects);
  if (shorthand && shorthand.targetProject) {
    return buildWaShorthandResponse({
      shorthand,
      text: trimmed,
      orgId: params.orgId,
      readOnly: wsState.readOnlyAiMode,
    });
  }

  // 2. Permintaan rincian scan dari ringkasan
  if (/\b(lihat rinciannya|rincian masalah|apa yang perlu dibereskan|rincian temuan)\b/i.test(lower)) {
    const snap = getOrComputePeriodHealthSnapshot({
      orgId: params.orgId,
      rawData: params.rawData,
    });
    return buildSnapshotDetailsResponse(snap, params.rawData);
  }

  // 3. Query grafik kas / arus kas
  if (/\b(grafik kas|arus kas|cashflow|kas bulan ini|pemasukan dan pengeluaran)\b/i.test(lower)) {
    const series = (params.rawData.cashflow30d ?? []).slice(-14);
    const labels = series.map((d) => d.date.slice(5));
    const inflows = series.map((d) => Math.round((Number(d.inflow) || 0) / 1000));
    const outflows = series.map((d) => Math.round((Number(d.outflow) || 0) / 1000));
    const totals = params.rawData.financeTotals ?? { totalInflow: 0, totalOutflow: 0, netCash: 0 };
    const summary = `Arus kas tercatat: pemasukan ${formatIdr(totals.totalInflow)}, pengeluaran ${formatIdr(
      totals.totalOutflow
    )}, selisih bersih ${formatIdr(totals.netCash)}.`;
    return {
      content: summary,
      blocks: [
        { v: 1, type: 'teks', content: summary },
        {
          v: 1,
          type: 'grafik',
          title: 'Arus Kas 14 Hari Terakhir (ribuan Rupiah)',
          subtitle: `Kas bersih saat ini: ${formatIdr(totals.netCash)}`,
          kind: 'bar',
          labels: labels.length ? labels : ['Hari ini'],
          series: [
            { name: 'Kas Masuk', color: '#059669', values: inflows.length ? inflows : [0] },
            { name: 'Kas Keluar', color: '#e11d48', values: outflows.length ? outflows : [0] },
          ],
          unit: 'rb',
          sourceLabel: 'Data keuangan tercatat',
        },
        {
          v: 1,
          type: 'tautan_halaman',
          label: 'Buka Keuangan Bisnis',
          route: '/app?tab=finance',
          description: 'Lihat buku kas lengkap dan catatan transaksi.',
        },
      ],
      toolSteps: ['Ambil seri arus kas deterministik (30 hari)', `Hitung selisih kas bersih: ${formatIdr(totals.netCash)}`],
      modelUsed: 'Froyek Data Engine',
      degraded: false,
      quickReplies: ['Tampilkan tabel piutang jatuh tempo', 'Scan & perbaiki bisnis'],
    };
  }

  // 4. Query tabel piutang / tagihan
  if (/\b(piutang|tagihan jatuh tempo|termin belum dibayar|daftar piutang)\b/i.test(lower)) {
    const recs = params.rawData.receivables ?? [];
    const openRecs = recs.filter((r) => (r.remaining_amount ?? 0) > 0 && r.status !== 'paid');
    const totalSisa = openRecs.reduce((sum, r) => sum + Math.max(0, Number(r.remaining_amount) || 0), 0);
    const summary =
      openRecs.length === 0
        ? 'Tidak ada piutang terbuka saat ini.'
        : `Terdapat ${openRecs.length} piutang aktif dengan total sisa tagihan ${formatIdr(totalSisa)}.`;

    const blocks: ChatRichBlock[] = [{ v: 1, type: 'teks', content: summary }];
    if (openRecs.length > 0) {
      blocks.push({
        v: 1,
        type: 'tabel',
        title: 'Daftar Piutang Aktif',
        subtitle: `Total tagihan terbuka: ${formatIdr(totalSisa)}`,
        exportFileName: 'piutang-aktif.csv',
        columns: [
          { key: 'debitur', label: 'Klien / Keterangan' },
          { key: 'jatuhTempo', label: 'Jatuh Tempo' },
          { key: 'sisa', label: 'Sisa Tagihan (Rp)', align: 'right', numeric: true },
          { key: 'status', label: 'Keterangan' },
        ],
        rows: openRecs.map((r) => ({
          debitur: sanitizeUntrustedData(r.debtor_name, 70),
          jatuhTempo: r.due_date || '-',
          sisa: Math.round(Number(r.remaining_amount) || 0),
          status: r.needsReviewReason ? sanitizeUntrustedData(r.needsReviewReason, 60) : 'Menunggu bayar',
        })),
      });
    }
    blocks.push({
      v: 1,
      type: 'tautan_halaman',
      label: 'Buka Halaman Keuangan & Piutang',
      route: '/app?tab=finance',
      description: 'Catat pelunasan atau perbarui tanggal jatuh tempo tagihan.',
    });

    return {
      content: summary,
      blocks,
      toolSteps: [`Baca ${openRecs.length} piutang aktif dari data keuangan`, `Total sisa: ${formatIdr(totalSisa)}`],
      modelUsed: 'Froyek Data Engine',
      degraded: false,
      quickReplies: ['Lihat grafik kas bulan ini', 'Scan & perbaiki bisnis'],
    };
  }

  // 5. Query absensi / kasbon SDM
  if (/\b(absensi|hadir hari ini|kasbon|karyawan|tukang)\b/i.test(lower)) {
    const att = params.rawData.attendance ?? { present: 0, working: 0, checkedOut: 0, absent: 0, total: 0 };
    const bons = params.rawData.pendingBons ?? [];
    const members = params.rawData.members ?? [];
    const summary = `Kehadiran tercatat: ${att.present} hadir dari ${att.total || members.length} anggota tim${
      params.rawData.absentMemberNames.length
        ? ` (belum hadir: ${params.rawData.absentMemberNames.map((n) => sanitizeUntrustedData(n, 32)).join(', ')})`
        : ''
    }. Permintaan kasbon menunggu: ${bons.length}.`;

    const blocks: ChatRichBlock[] = [{ v: 1, type: 'teks', content: summary }];
    if (members.length > 0) {
      blocks.push({
        v: 1,
        type: 'tabel',
        title: 'Ringkasan Anggota Tim & Kehadiran',
        exportFileName: 'ringkasan-sdm.csv',
        columns: [
          { key: 'nama', label: 'Nama' },
          { key: 'peran', label: 'Posisi' },
          { key: 'status', label: 'Status' },
        ],
        rows: members.map((m) => {
          const nama = sanitizeUntrustedData(m.profile?.name || m.user_id, 48);
          const isAbsent = params.rawData.absentMemberNames.some(
            (a) => a.toLowerCase() === (m.profile?.name || '').toLowerCase()
          );
          return {
            nama,
            peran: sanitizeUntrustedData(m.position || m.role, 40),
            status: isAbsent ? 'Belum absen' : 'Aktif / Hadir',
          };
        }),
      });
    }
    return {
      content: summary,
      blocks,
      toolSteps: ['Baca ringkasan absensi dan daftar kasbon menunggu'],
      modelUsed: 'Froyek Data Engine',
      degraded: false,
      quickReplies: ['Cek grafik kas bulan ini', 'Cek sisa anggaran proyek'],
    };
  }

  // 6. Query sisa anggaran proyek tertentu atau daftar proyek
  if (
    interpretation.kind === 'bound_command' &&
    (interpretation.intent === 'project_budget_query' ||
      /\b(sisa anggaran|sisa budget|anggaran proyek|status proyek)\b/i.test(lower))
  ) {
    const targetProject = findReferencedProject(
      trimmed,
      refs,
      ctx,
      projects,
      interpretation.targetEntityId
    );
    if (targetProject) {
      const budget = Math.max(0, Number(targetProject.total_budget_planned) || 0);
      const spent = Math.max(0, Number(targetProject.spent_amount) || 0);
      const remaining = budget - spent;
      const safeName = sanitizeUntrustedData(targetProject.name, 80);
      const summary = `Sisa anggaran ${safeName} adalah ${formatIdr(remaining)} (dari anggaran ${formatIdr(
        budget
      )}, sudah terpakai ${formatIdr(spent)}, progres ${targetProject.progress_percentage ?? 0}%).`;
      return {
        content: summary,
        blocks: [
          { v: 1, type: 'teks', content: summary },
          {
            v: 1,
            type: 'kartu_entitas',
            entityType: 'proyek',
            entityId: targetProject.id,
            title: safeName,
            subtitle: `Klien: ${sanitizeUntrustedData(targetProject.client_name || 'Internal', 50)}`,
            metrics: [
              { label: 'Anggaran', value: formatIdr(budget) },
              { label: 'Terpakai', value: formatIdr(spent) },
              { label: 'Sisa Anggaran', value: formatIdr(remaining) },
              { label: 'Progres', value: `${Math.round(Number(targetProject.progress_percentage) || 0)}%` },
            ],
            route: `/app/projects/${targetProject.id}`,
            actionLabel: 'Buka proyek',
          },
        ],
        toolSteps: [`Baca data anggaran proyek "${safeName}" (${targetProject.id})`],
        modelUsed: 'Froyek Data Engine',
        degraded: false,
        quickReplies: [
          `Catat pengeluaran ${safeName} Rp 500rb`,
          'Lihat grafik kas bulan ini',
        ],
      };
    }

    if (projects.length > 0) {
      const rows = projects.slice(0, 8).map((p) => {
        const b = Number(p.total_budget_planned) || 0;
        const s = Number(p.spent_amount) || 0;
        return {
          proyek: sanitizeUntrustedData(p.name, 56),
          anggaran: Math.round(b),
          terpakai: Math.round(s),
          sisa: Math.round(b - s),
        };
      });
      return {
        content: `Menampilkan ringkasan sisa anggaran untuk ${rows.length} proyek tercatat.`,
        blocks: [
          {
            v: 1,
            type: 'teks',
            content: 'Sebutkan proyek dengan @ agar lebih spesifik, atau lihat ringkasan anggaran semua proyek di bawah ini:',
          },
          {
            v: 1,
            type: 'tabel',
            title: 'Ringkasan Anggaran Proyek',
            exportFileName: 'anggaran-proyek.csv',
            columns: [
              { key: 'proyek', label: 'Nama Proyek' },
              { key: 'anggaran', label: 'Anggaran', align: 'right', numeric: true },
              { key: 'terpakai', label: 'Terpakai', align: 'right', numeric: true },
              { key: 'sisa', label: 'Sisa', align: 'right', numeric: true },
            ],
            rows,
          },
        ],
        toolSteps: [`Ambil ${rows.length} proyek aktif beserta anggaran & realisasi`],
        modelUsed: 'Froyek Data Engine',
        degraded: false,
      };
    }
  }

  // 7. Penanganan perintah ubah data dengan interpretasi konteks halaman
  if (interpretation.kind === 'disambiguate') {
    if (wsState.readOnlyAiMode) {
      return buildReadOnlyBlockedResponse();
    }
    return {
      content: interpretation.question,
      blocks: [
        {
          v: 1,
          type: 'pertanyaan_dengan_tombol',
          question: interpretation.question,
          helperText: interpretation.helperText,
          options: interpretation.options.map((o) => ({
            id: o.id,
            label: o.label,
            prompt: o.prompt,
            variant: o.id === 'as_estimation' ? 'primary' : 'secondary',
          })),
        },
      ],
      toolSteps: [`Konteks "${ctx.label}" butuh kejelasan tujuan (Estimasi vs Proyek)`],
      modelUsed: 'Froyek Context Router',
      degraded: false,
    };
  }

  if (interpretation.kind === 'bound_command') {
    const isWriteIntent =
      interpretation.intent === 'create_estimation_draft' ||
      interpretation.intent === 'create_project_draft' ||
      interpretation.intent === 'record_project_expense_draft';

    if (isWriteIntent && wsState.readOnlyAiMode) {
      return buildReadOnlyBlockedResponse();
    }

    if (interpretation.intent === 'create_estimation_draft') {
      const titleClean = sanitizeUntrustedData(
        interpretation.subjectText.replace(/^buat estimasi penawaran:\s*/i, '').trim() ||
          'Draf Estimasi Penawaran Baru',
        90
      );
      const estimatedTotal = parseIndonesianAmount(interpretation.subjectText) ?? 18_500_000;
      const actionCard: ChatActionCardBlock = {
        v: 1,
        type: 'kartu_tindakan',
        actionId: `act-est-${Date.now()}`,
        title: `Siapkan draf estimasi: ${titleClean}`,
        summary: 'Membuat draf perhitungan penawaran di menu Estimator agar bisa dicek dan disesuaikan.',
        preview: `Judul: ${titleClean} | Nilai awal draf: ${formatIdr(estimatedTotal)} | Status: Draf`,
        agentName: 'Estimator Penawaran',
        reversible: true,
        intentKey: 'create_estimation_draft',
        isNeverAutonomous: false,
        isMoneyAction: false,
        allowAlwaysApprove: false,
        route: '/app/estimator',
        payload: { title: titleClean, estimatedTotal, orgId: params.orgId },
        status: 'menunggu',
      };
      return {
        content: `Saya sudah menyiapkan draf estimasi "${titleClean}". Klik Setujui & jalankan untuk menyimpannya.`,
        blocks: [{ v: 1, type: 'teks', content: 'Silakan periksa pratinjau draf estimasi sebelum disimpan:' }, actionCard],
        toolSteps: [`Terjemahkan konteks "${ctx.label}" -> draf estimasi`],
        modelUsed: 'Froyek Context Router',
        degraded: false,
      };
    }

    if (interpretation.intent === 'create_project_draft') {
      const titleClean = sanitizeUntrustedData(
        interpretation.subjectText.replace(/^buat proyek baru:\s*/i, '').trim() || 'Proyek Baru',
        90
      );
      const budget = parseIndonesianAmount(interpretation.subjectText) ?? 25_000_000;
      const actionCard: ChatActionCardBlock = {
        v: 1,
        type: 'kartu_tindakan',
        actionId: `act-proj-${Date.now()}`,
        title: `Buat proyek baru: ${titleClean}`,
        summary: 'Menambahkan proyek baru ke daftar proyek dengan status berjalan dan bisa dibatalkan lewat Undo.',
        preview: `Nama proyek: ${titleClean} | Estimasi anggaran: ${formatIdr(budget)} | Status: Berjalan`,
        agentName: 'Manajer Proyek',
        reversible: true,
        intentKey: 'create_project_draft',
        isNeverAutonomous: false,
        isMoneyAction: false,
        allowAlwaysApprove: false,
        route: '/app?tab=projects',
        payload: { name: titleClean, budget, orgId: params.orgId },
        status: 'menunggu',
      };
      return {
        content: `Saya sudah menyiapkan draf proyek "${titleClean}". Klik Setujui & jalankan untuk membuat proyek ini.`,
        blocks: [{ v: 1, type: 'teks', content: 'Periksa rincian proyek baru sebelum dibuat:' }, actionCard],
        toolSteps: [`Terjemahkan konteks "${ctx.label}" -> draf proyek baru`],
        modelUsed: 'Froyek Context Router',
        degraded: false,
      };
    }

    if (interpretation.intent === 'record_project_expense_draft') {
      const targetProject =
        findReferencedProject(trimmed, refs, ctx, projects, interpretation.targetEntityId) ??
        projects[0] ??
        null;
      if (targetProject) {
        const amount = parseIndonesianAmount(trimmed) ?? 500_000;
        const safeName = sanitizeUntrustedData(targetProject.name, 70);
        const safeDesc = sanitizeUntrustedData(trimmed, 80);
        const actionCard: ChatActionCardBlock = {
          v: 1,
          type: 'kartu_tindakan',
          actionId: `act-exp-${Date.now()}`,
          title: `Catat pengeluaran proyek ${safeName}`,
          summary: 'Mencatat pengeluaran uang pada proyek aktif (memerlukan persetujuan manual, tidak pernah otomatis).',
          preview: `Proyek: ${safeName} | Nominal: ${formatIdr(amount)} | Catatan: ${safeDesc}`,
          agentName: 'Pengendali Keuangan',
          reversible: true,
          intentKey: 'record_expense',
          isNeverAutonomous: Array.from(NEVER_AUTONOMOUS_ACTIONS as Iterable<string>).includes('record_expense'),
          isMoneyAction: true,
          allowAlwaysApprove: false,
          route: `/app/projects/${targetProject.id}`,
          payload: {
            projectId: targetProject.id,
            projectName: safeName,
            amount,
            description: safeDesc,
            orgId: params.orgId,
          },
          status: 'menunggu',
        };
        return {
          content: `Draf pengeluaran ${formatIdr(amount)} untuk ${safeName} siap disetujui.`,
          blocks: [
            {
              v: 1,
              type: 'teks',
              content: 'Karena menyangkut catatan uang proyek, sistem wajib meminta persetujuan Anda dulu:',
            },
            actionCard,
          ],
          toolSteps: [`Ikat transaksi pengeluaran ke proyek "${safeName}"`, 'Tandai isMoneyAction=true (wajib persetujuan)'],
          modelUsed: 'Froyek Context Router',
          degraded: false,
        };
      }
    }
  }

  // 7b. Handler deterministik Keuangan Bisnis (neraca, kas, hutang, opex, aset/stok, pajak, laba rugi, analisa)
  const bizFinanceReply = await tryRunBizFinanceChatQuery({
    lower,
    orgId: params.orgId,
    demoActive: params.demoActive,
    rawData: params.rawData,
  });
  if (bizFinanceReply) {
    return bizFinanceReply;
  }

  // 8. Jika mode Demo aktif & belum cocok pola spesifik, beri jawaban ringkas terarah dari snapshot lokal
  if (params.demoActive) {
    const snap = getOrComputePeriodHealthSnapshot({
      orgId: params.orgId,
      rawData: params.rawData,
    });
    const scoreText = snap.skor === null ? 'belum dihitung' : `${snap.skor}/100`;
    return {
      content: `Saya siap membantu memantau bisnis Anda. Skor kesehatan periode ini ${scoreText} dengan ${snap.jumlahPerluPerhatian} hal yang perlu dicek. Anda bisa meminta grafik kas, daftar piutang, cek anggaran @proyek, atau menekan "Scan & perbaiki".`,
      blocks: [
        {
          v: 1,
          type: 'teks',
          content: `Skor kesehatan bisnis saat ini **${scoreText}** dengan **${snap.jumlahPerluPerhatian} hal perlu perhatian**. Pilih pertanyaan cepat di bawah atau sebutkan @proyek / @karyawan untuk cek data lebih rinci.`,
        },
      ],
      toolSteps: ['Ringkas status bisnis lokal dari snapshot periode berjalan'],
      modelUsed: 'Froyek Asisten Lokal',
      degraded: false,
      quickReplies: [
        'Lihat grafik kas bulan ini',
        'Tampilkan tabel piutang jatuh tempo',
        'Lihat rinciannya',
      ],
    };
  }

  // 9. Mode Live: blokir tulis bila readOnlyAiMode aktif & kirim dry_run + sanitasi konteks
  if (
    wsState.readOnlyAiMode &&
    /\b(catat|bayar|terima|hapus|ubah|buat|update|setuju|eksekusi|transfer)\b/i.test(lower)
  ) {
    return buildReadOnlyBlockedResponse();
  }

  const safeCtxLabel = sanitizeUntrustedData(ctx.label, 64);
  const contextNote =
    ctx.entityName || refs.length
      ? `[Konteks: ${safeCtxLabel}${
          refs.length ? ` | Referensi: ${refs.map((r) => `@${sanitizeUntrustedData(r.nama, 48)}`).join(', ')}` : ''
        }] `
      : '';

  const liveRes = await sendAgentChatMessage({
    text: `${contextNote}${trimmed}`,
    mode: wsState.readOnlyAiMode ? 'dry_run' : 'execute',
    sessionId: params.sessionId,
    scopeType: ctx.entityType === 'proyek' ? 'proyek' : 'global',
    scopeId: ctx.entityId ?? null,
    scopeLabel: safeCtxLabel,
    rollingSummary: params.rollingSummary ?? null,
    recentHistory: params.recentMessages,
  });

  const mappedTrace = Array.isArray(liveRes.toolTrace)
    ? liveRes.toolTrace.map((t) =>
        typeof t === 'string'
          ? t
          : `${t.tool || 'alat'}: ${t.outcome || t.actionStatus || 'selesai'}`
      )
    : [];

  if (!liveRes.ok) {
    return {
      content: liveRes.explanation || 'AI belum merespons. Coba cek koneksi AI atau ulangi sebentar lagi.',
      blocks: [
        {
          v: 1,
          type: 'teks',
          content:
            liveRes.explanation ||
            'AI belum tersambung saat ini. Percakapan Anda tetap tersimpan dan bisa dicoba ulang kapan saja.',
        },
      ],
      toolSteps: mappedTrace.length ? mappedTrace : ['Gagal menghubungi layanan LLM OpenRouter'],
      modelUsed: liveRes.modelUsed || 'Offline',
      degraded: true,
      errorMessage: liveRes.explanation || 'Gagal terhubung ke server AI.',
    };
  }

  return {
    content: liveRes.explanation,
    blocks: [{ v: 1, type: 'teks', content: liveRes.explanation }],
    toolSteps: mappedTrace,
    modelUsed: liveRes.modelUsed || 'OpenRouter',
    degraded: liveRes.degraded,
  };
}

function buildReadOnlyBlockedResponse(): ChatEngineResponse {
  const msg =
    'Mode "AI hanya menjawab, jangan mengubah data" sedang aktif. Matikan pengaturan ini di Pengaturan AI bila Anda ingin AI membuat draf atau mengubah data.';
  return {
    content: msg,
    blocks: [{ v: 1, type: 'teks', content: msg }],
    toolSteps: ['Blokir perubahan data karena readOnlyAiMode = true'],
    modelUsed: 'Froyek Guardrail',
    degraded: false,
  };
}

export function buildSnapshotDetailsResponse(
  snap: BusinessHealthPeriodSnapshot,
  rawData: ExtendedAgentOfficeRawData
): ChatEngineResponse {
  const rows = snap.klasterRingkas.map((c) => ({
    domain: c.domainLabel,
    masalah: c.title,
    jumlah: c.itemCount,
    penanganan: c.autoFixable ? 'Bisa dirapikan AI' : 'Perlu keputusan Anda',
  }));
  const domainNames = Object.keys(snap.skorPerDomain);
  const labels = domainNames.map((d) => DOMAIN_LABELS[d as keyof typeof DOMAIN_LABELS] || d);
  const values = domainNames.map((d) => snap.skorPerDomain[d] ?? 0);

  const summary =
    snap.jumlahPerluPerhatian === 0
      ? `Skor kesehatan bisnis ${snap.skor ?? '-'}/100. Tidak ada masalah terbuka saat ini.`
      : `Skor kesehatan bisnis ${snap.skor ?? '-'}/100. Ada ${snap.jumlahPerluPerhatian} hal perlu perhatian (${snap.jumlahBisaDibereskanAi} bisa AI rapikan otomatis, ${snap.jumlahButuhKeputusan} menunggu keputusan Anda).`;

  const blocks: ChatRichBlock[] = [{ v: 1, type: 'teks', content: summary }];
  if (rows.length > 0) {
    blocks.push({
      v: 1,
      type: 'tabel',
      title: `Rincian Temuan Periode ${snap.periode}`,
      subtitle: `${rawData.projects.length} proyek diperiksa`,
      exportFileName: `rincian-kesehatan-${snap.periode}.csv`,
      columns: [
        { key: 'domain', label: 'Bagian' },
        { key: 'masalah', label: 'Hal yang Ditemukan' },
        { key: 'jumlah', label: 'Jumlah', align: 'right', numeric: true },
        { key: 'penanganan', label: 'Cara Penanganan' },
      ],
      rows,
    });
  }
  if (labels.length > 0) {
    blocks.push({
      v: 1,
      type: 'grafik',
      title: 'Skor Per Bagian Operasional',
      kind: 'bar',
      labels,
      series: [{ name: 'Skor', color: '#2563eb', values }],
      unit: '/100',
      sourceLabel: `Audit periode ${snap.periode}`,
    });
  }

  return {
    content: summary,
    blocks,
    toolSteps: [`Ambil snapshot kesehatan periode ${snap.periode}`],
    modelUsed: 'Froyek Audit Deterministik',
    degraded: false,
    quickReplies:
      snap.jumlahPerluPerhatian > 0
        ? ['Perbaiki sekarang', 'Lihat grafik kas bulan ini']
        : ['Lihat grafik kas bulan ini'],
  };
}

export async function runChatHealthScanFlow(params: {
  sessionId: string;
  orgId: string;
  rawData: ExtendedAgentOfficeRawData;
  onProgress?: (blocks: ChatRichBlock[], text: string) => void;
}): Promise<{
  snapshot: BusinessHealthPeriodSnapshot;
  content: string;
  blocks: ChatRichBlock[];
  toolSteps: string[];
}> {
  const ws = useChatWorkspaceStore.getState();
  ws.setBackgroundFlags({ scanRunning: true });
  try {
    params.onProgress?.(
      [
        {
          v: 1,
          type: 'progres',
          title: 'Memeriksa kondisi bisnis Anda…',
          running: true,
          steps: [
            { label: 'Memeriksa kas & piutang jatuh tempo', state: 'selesai' },
            { label: 'Memeriksa anggaran & progres proyek', state: 'berjalan' },
            { label: 'Menghitung skor kesehatan periode ini', state: 'menunggu' },
          ],
        },
      ],
      'Sedang memindai kondisi bisnis Anda…'
    );

    const resolvedKeys = getResolvedClustersForOrg(params.orgId);
    const snapshot = runDeterministicHealthScan({
      orgId: params.orgId,
      rawData: params.rawData,
      resolvedClusterKeys: resolvedKeys,
      sumberScan: 'manual',
    });

    const scoreLabel = snapshot.skor === null ? 'Belum cukup data' : `${snapshot.skor}/100`;
    const summaryText =
      snapshot.jumlahPerluPerhatian === 0
        ? `Pemindaian selesai. Skor kesehatan bisnis Anda **${scoreLabel}** dan semua data terlihat rapi.`
        : `Pemindaian selesai. Skor kesehatan bisnis Anda **${scoreLabel}**. Ditemukan **${snapshot.jumlahPerluPerhatian} hal** yang perlu diperhatikan (${snapshot.jumlahBisaDibereskanAi} aman untuk dirapikan AI, ${snapshot.jumlahButuhKeputusan} menunggu keputusan Anda).`;

    const findingBlocks: ChatRichBlock[] = snapshot.klasterRingkas.slice(0, 4).map((c) => ({
      v: 1,
      type: 'kartu_temuan',
      findingId: c.clusterKey,
      title: c.title,
      domainLabel: c.domainLabel,
      severityLabel: c.autoFixable ? 'Bisa dirapikan AI' : 'Butuh keputusan Anda',
      impactText: c.impactText,
      reason: c.explanation,
      route: c.route,
    }));

    const actionPromptBlock: ChatRichBlock[] =
      snapshot.jumlahPerluPerhatian > 0
        ? [
            {
              v: 1,
              type: 'pertanyaan_dengan_tombol',
              question: 'Ingin saya mulai rapikan hal-hal yang aman dan siapkan keputusan untuk Anda?',
              helperText:
                'Data yang menyangkut uang, tagihan klien, atau penghapusan data tidak akan diubah otomatis.',
              options: [
                {
                  id: 'start_fix',
                  label: 'Perbaiki',
                  prompt: '__START_BACKGROUND_FIX__',
                  variant: 'primary',
                },
                {
                  id: 'see_details',
                  label: 'Lihat rinciannya',
                  prompt: 'Lihat rinciannya',
                  variant: 'secondary',
                },
              ],
            },
          ]
        : [];

    return {
      snapshot,
      content: summaryText,
      blocks: [
        { v: 1, type: 'teks', content: summaryText },
        ...findingBlocks,
        ...actionPromptBlock,
      ],
      toolSteps: [
        `Pindai deterministik selesai (${snapshot.periode}): skor=${scoreLabel}, temuan=${snapshot.jumlahPerluPerhatian}`,
      ],
    };
  } finally {
    useChatWorkspaceStore.getState().setBackgroundFlags({ scanRunning: false });
  }
}

export async function runChatBackgroundFixFlow(params: {
  sessionId: string;
  orgId: string;
  rawData: ExtendedAgentOfficeRawData;
  snapshot?: BusinessHealthPeriodSnapshot | null;
}): Promise<{
  content: string;
  blocks: ChatRichBlock[];
  toolSteps: string[];
  updatedSnapshot: BusinessHealthPeriodSnapshot;
}> {
  const ws = useChatWorkspaceStore.getState();
  if (ws.readOnlyAiMode) {
    const blocked = buildReadOnlyBlockedResponse();
    const currentSnap =
      params.snapshot ??
      getOrComputePeriodHealthSnapshot({ orgId: params.orgId, rawData: params.rawData });
    return {
      content: blocked.content,
      blocks: blocked.blocks,
      toolSteps: blocked.toolSteps,
      updatedSnapshot: currentSnap,
    };
  }

  ws.setBackgroundFlags({ fixRunning: true });
  try {
    const prevKeys = getResolvedClustersForOrg(params.orgId);
    const baseSnap =
      params.snapshot ??
      runDeterministicHealthScan({
        orgId: params.orgId,
        rawData: params.rawData,
        resolvedClusterKeys: prevKeys,
        sumberScan: 'manual',
      });

    const autoSafeClusters = baseSnap.klasterRingkas.filter(
      (c) => c.autoFixable && !c.isMoneyAction && !c.isNeverAutonomous
    );
    const manualClusters = baseSnap.klasterRingkas.filter(
      (c) => !(c.autoFixable && !c.isMoneyAction && !c.isNeverAutonomous)
    );

    const newlyResolvedKeys = autoSafeClusters.map((c) => c.clusterKey);
    const mergedKeys = Array.from(new Set([...prevKeys, ...newlyResolvedKeys]));
    saveResolvedClustersForOrg(params.orgId, mergedKeys);

    const updatedSnapshot = runDeterministicHealthScan({
      orgId: params.orgId,
      rawData: params.rawData,
      resolvedClusterKeys: mergedKeys,
      sumberScan: 'rescan_pasca_perbaikan',
    });

    const undoGroupId = `undo-fix-${Date.now()}`;
    saveUndoEntry({
      undoGroupId,
      orgId: params.orgId,
      kind: 'scan_fix',
      createdAt: new Date().toISOString(),
      undone: false,
      resolvedClusterKeys: prevKeys,
      scoreBefore: baseSnap.skor,
    });

    const fixedCount = autoSafeClusters.reduce((s, c) => s + c.itemCount, 0);
    const beforeScore = baseSnap.skor ?? 0;
    const afterScore = updatedSnapshot.skor ?? beforeScore;

    const summary =
      newlyResolvedKeys.length > 0
        ? `Perbaikan aman selesai. ${fixedCount} item non-keuangan dirapikan dan skor kesehatan diperbarui (${beforeScore} -> ${afterScore}).`
        : 'Tidak ada item otomatis non-keuangan baru. Silakan tinjau kartu keputusan di bawah ini.';

    const blocks: ChatRichBlock[] = [{ v: 1, type: 'teks', content: summary }];

    if (newlyResolvedKeys.length > 0) {
      blocks.push({
        v: 1,
        type: 'hasil_dengan_undo',
        title: `Berhasil merapikan ${fixedCount} hal aman`,
        summary: autoSafeClusters.map((c) => c.title).join('; '),
        undoGroupId,
        undoLabel: 'Batalkan semua perbaikan ini',
        undone: false,
        scoreBefore: baseSnap.skor,
        scoreAfter: updatedSnapshot.skor,
        quickReplies: ['Lihat rinciannya', 'Cek grafik kas bulan ini'],
      });
    }

    // Cek auto-approve rules untuk klaster yang memang eligible
    const activeAutoTypes = new Set(ws.autoApproveRules.map((r) => r.actionType));
    for (const c of manualClusters.slice(0, 6)) {
      const canAlways = isEligibleForAlwaysApprove({
        actionType: c.actionType,
        isMoneyAction: c.isMoneyAction,
        reversible: c.reversible,
      });
      const alreadyAuto = canAlways && activeAutoTypes.has(c.actionType);
      const decisionBlock: ChatScanDecisionBlock = {
        v: 1,
        type: 'kartu_keputusan_scan',
        decisionId: `dec-${c.clusterKey}-${Date.now()}`,
        clusterKey: c.clusterKey,
        title: c.title,
        explanation: c.explanation,
        itemCount: c.itemCount,
        agentName: c.domainLabel,
        actionType: c.actionType,
        reversible: c.reversible,
        isNeverAutonomous: c.isNeverAutonomous,
        isMoneyAction: c.isMoneyAction,
        allowAlwaysApprove: canAlways,
        impactText: c.impactText,
        status: alreadyAuto ? 'selalu_disetujui' : 'menunggu',
        route: c.route,
      };
      blocks.push(decisionBlock);
    }

    if (
      typeof window !== 'undefined' &&
      !useAppStore.getState().commandModalOpen &&
      !window.location?.pathname?.startsWith('/app/chat')
    ) {
      showToast(`Perbaikan AI selesai (skor ${beforeScore} -> ${afterScore}). Lihat hasilnya di Chat.`, 'success');
    }

    return {
      content: summary,
      blocks,
      toolSteps: [
        `Jalankan ${newlyResolvedKeys.length} klaster aman non-uang`,
        `Hitung ulang skor kesehatan: ${beforeScore} -> ${afterScore}`,
        `Tampilkan ${manualClusters.slice(0, 6).length} kartu keputusan`,
      ],
      updatedSnapshot,
    };
  } finally {
    useChatWorkspaceStore.getState().setBackgroundFlags({ fixRunning: false });
  }
}

function buildWaLedgerResponse(params: {
  ledger: WaLedgerSummary;
  orgId: string;
  readOnly: boolean;
}): ChatEngineResponse {
  const { ledger, orgId, readOnly } = params;
  const lines: string[] = [
    `Saya baca ${ledger.count} transaksi dari pesan WhatsApp: keluar ${formatIdr(ledger.totalOut)}${
      ledger.totalIn > 0 ? `, masuk ${formatIdr(ledger.totalIn)}` : ''
    }.`,
  ];
  if (ledger.byTarget.length) {
    lines.push('', 'Realisasi per proyek (dari nama di keterangan):');
    for (const t of ledger.byTarget) {
      lines.push(
        `- ${t.projectName ?? 'Belum cocok proyek'}: ${formatIdr(t.total)} (${t.count} transaksi)`
      );
    }
  }
  if (ledger.byFundSource.length) {
    lines.push('', 'Sumber dana (isi tanda kurung):');
    for (const f of ledger.byFundSource) {
      lines.push(
        `- ${f.source}${f.projectName ? ` → proyek ${f.projectName}` : ''}: ${formatIdr(f.total)}`
      );
    }
  }
  if (ledger.reviewCount > 0) {
    lines.push(
      '',
      `${ledger.reviewCount} baris perlu dicek: nama proyek belum cocok atau pembagian sumber dana belum jelas.`
    );
  }
  const content = lines.join('\n');

  const blocks: ChatRichBlock[] = [{ v: 1, type: 'teks', content }];
  blocks.push({
    v: 1,
    type: 'tabel',
    title: 'Rincian Realisasi WhatsApp',
    subtitle: `${ledger.count} transaksi • total keluar ${formatIdr(ledger.totalOut)}`,
    exportFileName: 'realisasi-whatsapp.csv',
    columns: [
      { key: 'tanggal', label: 'Tanggal' },
      { key: 'keterangan', label: 'Keterangan' },
      { key: 'proyek', label: 'Proyek Tujuan' },
      { key: 'sumberDana', label: 'Sumber Dana' },
      { key: 'nominal', label: 'Nominal (Rp)', align: 'right', numeric: true },
    ],
    rows: ledger.entries.map((e) => ({
      tanggal: e.date,
      keterangan: sanitizeUntrustedData(e.description, 90),
      proyek: e.targetProjectName ?? 'Belum cocok',
      sumberDana:
        e.splits && e.splits.length > 1
          ? e.splits.map((s) => `${s.source} ${formatIdr(s.amount)}`).join(', ')
          : e.fundSource
            ? `${e.fundSource}${e.fundSourceProjectName ? ` (${e.fundSourceProjectName})` : ''}`
            : '-',
      nominal: e.direction === 'in' ? e.amount : -e.amount,
    })),
  });

  const realizations = flattenLedgerToRealizations(ledger);
  const linked = realizations.filter((r) => r.projectId);
  if (readOnly) {
    blocks.push({
      v: 1,
      type: 'teks',
      content: 'Mode baca saja aktif, jadi belum ada yang dicatat. Matikan mode baca saja untuk mencatat realisasi ini.',
    });
  } else if (linked.length > 0) {
    const previewTargets = ledger.byTarget
      .slice(0, 4)
      .map((t) => `${t.projectName ?? 'Tanpa proyek'} ${formatIdr(t.total)}`)
      .join(' | ');
    blocks.push({
      v: 1,
      type: 'kartu_tindakan',
      actionId: `act-wa-${Date.now()}`,
      title: `Catat realisasi WhatsApp (${linked.length} baris)`,
      summary:
        'Mencatat realisasi dari pesan WhatsApp ke proyek sesuai nama di keterangan; isi tanda kurung dicatat sebagai sumber dana. Wajib persetujuan manual, tidak pernah otomatis.',
      preview: previewTargets,
      agentName: 'Pengendali Keuangan',
      reversible: true,
      intentKey: 'record_expense_batch',
      isNeverAutonomous: true,
      isMoneyAction: true,
      allowAlwaysApprove: false,
      route: '/app?tab=finance',
      payload: {
        orgId,
        items: linked.map((r) => ({
          projectId: r.projectId,
          projectName: r.projectName ?? '',
          amount: r.amount,
          direction: r.direction,
          date: r.date,
          description: sanitizeUntrustedData(r.description, 160),
          fundSource: r.fundSource ? sanitizeUntrustedData(r.fundSource, 60) : '',
        })),
      },
      status: 'menunggu',
    });
  } else {
    blocks.push({
      v: 1,
      type: 'teks',
      content:
        'Belum ada nama proyek yang cocok, jadi belum ada yang dicatat. Sebutkan nama proyek sesuai daftar proyek (mis. di keterangan atau sumber dana).',
    });
  }

  return {
    content,
    blocks,
    toolSteps: [
      'Urai pola pesan WhatsApp "Duit keluar/masuk" (nominal, keterangan, sumber dana dalam kurung)',
      `Cocokkan nama proyek dan sumber dana: ${linked.length}/${realizations.length} baris terhubung proyek`,
      readOnly ? 'Mode baca saja: tidak ada pencatatan' : 'Siapkan kartu persetujuan pencatatan realisasi',
    ],
    modelUsed: 'Froyek Parser WhatsApp',
    degraded: false,
    quickReplies: ['Tampilkan rincian realisasi per proyek', 'Lihat grafik kas bulan ini'],
  };
}

function buildWaShorthandResponse(params: {
  shorthand: WaShorthandResult;
  text: string;
  orgId: string;
  readOnly: boolean;
}): ChatEngineResponse {
  const { shorthand, orgId, readOnly } = params;
  const target = shorthand.targetProject;
  if (!target) {
    return {
      content: 'Proyek tidak dikenali.',
      blocks: [{ v: 1, type: 'teks', content: 'Proyek tidak dikenali.' }],
      toolSteps: [],
      modelUsed: 'Froyek Parser WhatsApp',
      degraded: false,
    };
  }
  const safeName = sanitizeUntrustedData(target.name, 70);
  const isIn = shorthand.direction === 'in';
  const fundLabel = shorthand.fundSource ? sanitizeUntrustedData(shorthand.fundSource, 60) : '';
  const fundProject = shorthand.fundSourceProject;
  const crossProject =
    fundProject && fundProject.id !== target.id
      ? ` Dana diambil dari proyek ${sanitizeUntrustedData(fundProject.name, 70)}.`
      : '';
  const fundNote = fundLabel ? ` Sumber dana: ${fundLabel}.${crossProject}` : '';
  const description = sanitizeUntrustedData(shorthand.description, 100);
  const content = `Realisasi ${isIn ? 'penerimaan' : 'pengeluaran'} ${formatIdr(shorthand.amount)} dicatat untuk proyek ${safeName}.${fundNote}`;

  const blocks: ChatRichBlock[] = [{ v: 1, type: 'teks', content }];
  if (readOnly) {
    blocks.push({
      v: 1,
      type: 'teks',
      content: 'Mode baca saja aktif, jadi belum ada yang dicatat.',
    });
  } else {
    blocks.push({
      v: 1,
      type: 'kartu_tindakan',
      actionId: `act-exp-${Date.now()}`,
      title: `Catat ${isIn ? 'penerimaan' : 'pengeluaran'} proyek ${safeName}`,
      summary: fundLabel
        ? `Sumber dana: ${fundLabel}. Wajib persetujuan manual, tidak pernah otomatis.`
        : 'Mencatat realisasi pada proyek. Wajib persetujuan manual, tidak pernah otomatis.',
      preview: `Proyek: ${safeName} | Nominal: ${formatIdr(shorthand.amount)} | Sumber dana: ${
        fundLabel || 'proyek sendiri'
      } | Catatan: ${description}`,
      agentName: 'Pengendali Keuangan',
      reversible: true,
      intentKey: 'record_expense',
      isNeverAutonomous: Array.from(NEVER_AUTONOMOUS_ACTIONS as Iterable<string>).includes(
        'record_expense'
      ),
      isMoneyAction: true,
      allowAlwaysApprove: false,
      route: `/app/projects/${target.id}`,
      payload: {
        projectId: target.id,
        projectName: safeName,
        amount: shorthand.amount,
        description,
        direction: shorthand.direction,
        fundSource: fundLabel,
        orgId,
      },
      status: 'menunggu',
    });
  }

  return {
    content,
    blocks,
    toolSteps: [
      `Kenali proyek tujuan "${safeName}" dari teks dan sumber dana "${fundLabel || 'proyek sendiri'}" dari tanda kurung`,
      'Siapkan kartu persetujuan pencatatan realisasi',
    ],
    modelUsed: 'Froyek Parser WhatsApp',
    degraded: false,
  };
}

export function approveChatActionBlock(params: {
  sessionId: string;
  messageId: string;
  block: ChatActionCardBlock;
  orgId: string;
}): { ok: boolean; undoGroupId?: string; resultText: string } {
  const ws = useChatWorkspaceStore.getState();
  if (ws.readOnlyAiMode) {
    return {
      ok: false,
      resultText: 'Mode baca saja aktif. Matikan dulu di Pengaturan AI untuk menyimpan perubahan.',
    };
  }

  const app = useAppStore.getState();
  const undoGroupId = `undo-act-${Date.now()}`;
  const payload = params.block.payload ?? {};

  if (params.block.intentKey === 'create_project_draft') {
    const newId = `proj-chat-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const name = String(payload.name || params.block.title);
    const budget = Number(payload.budget) || 25_000_000;
    const newProject: Project = {
      id: newId,
      tenant_id: params.orgId || 'demo',
      name,
      code: `PRJ-${Date.now().toString().slice(-4)}`,
      client_name: 'Klien Draf Chat',
      type: 'Renovasi / Interior',
      status: 'active',
      progress_percentage: 0,
      planned_progress: 0,
      health_status: 'on_track',
      total_budget_planned: budget,
      spent_amount: 0,
      total_received: 0,
      currency: 'IDR',
      start_date: nowIso.slice(0, 10),
      end_date: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10),
      created_at: nowIso,
      updated_at: nowIso,
    };
    app.addProject(newProject);
    saveUndoEntry({
      undoGroupId,
      orgId: params.orgId,
      kind: 'create_project',
      createdAt: new Date().toISOString(),
      undone: false,
      addedProjectId: newId,
    });
    markActionCardDone(params.sessionId, params.messageId, params.block.actionId, undoGroupId, `Proyek "${name}" dibuat`, `Anggaran awal ${formatIdr(budget)} ditambahkan ke Daftar Proyek.`);
    return { ok: true, undoGroupId, resultText: `Proyek "${name}" berhasil dibuat.` };
  }

  if (params.block.intentKey === 'create_estimation_draft') {
    const draftId = `est-chat-${Date.now()}`;
    const title = String(payload.title || params.block.title);
    const estimatedTotal = Number(payload.estimatedTotal) || 18_500_000;
    addChatDraftEstimation(params.orgId, {
      id: draftId,
      title,
      createdAt: new Date().toISOString(),
      estimatedTotal,
    });
    saveUndoEntry({
      undoGroupId,
      orgId: params.orgId,
      kind: 'create_estimation',
      createdAt: new Date().toISOString(),
      undone: false,
      addedEstimationId: draftId,
    });
    markActionCardDone(params.sessionId, params.messageId, params.block.actionId, undoGroupId, `Draf estimasi "${title}" disimpan`, `Nilai awal ${formatIdr(estimatedTotal)} tersedia di menu Estimator.`);
    return { ok: true, undoGroupId, resultText: `Draf estimasi "${title}" berhasil disimpan.` };
  }

  if (params.block.intentKey === 'record_expense') {
    const projectId = String(payload.projectId || '');
    const projectName = String(payload.projectName || 'Proyek');
    const amount = Number(payload.amount) || 500_000;
    const isIncome = String(payload.direction || 'out') === 'in';
    const fundSource = String(payload.fundSource || '').trim();
    const desc = `${String(payload.description || params.block.title)}${
      fundSource ? ` [dana: ${fundSource}]` : ''
    }`.slice(0, 240);
    const existingProject = app.projects.find((p) => p.id === projectId) ?? null;
    const txId = `tx-chat-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const tx: Transaction = {
      id: txId,
      project_id: projectId,
      type: isIncome ? 'income' : 'expense',
      category: isIncome ? 'Penerimaan Proyek' : 'Material & Lapangan',
      account: 'Kas Operasional',
      description: desc,
      amount,
      date: nowIso.slice(0, 10),
      created_at: nowIso,
    };
    app.addTransaction(tx);
    if (existingProject && !isIncome) {
      app.updateProject(existingProject.id, {
        spent_amount: (Number(existingProject.spent_amount) || 0) + amount,
      });
    }
    saveUndoEntry({
      undoGroupId,
      orgId: params.orgId,
      kind: 'record_expense',
      createdAt: new Date().toISOString(),
      undone: false,
      projectSnapshot: existingProject ? { ...existingProject } : null,
      addedTransactionId: txId,
    });
    markActionCardDone(
      params.sessionId,
      params.messageId,
      params.block.actionId,
      undoGroupId,
      `${isIncome ? 'Penerimaan' : 'Pengeluaran'} ${formatIdr(amount)} dicatat`,
      `Tercatat pada proyek ${projectName}${fundSource ? ` dengan sumber dana ${fundSource}` : ''}.`
    );
    return {
      ok: true,
      undoGroupId,
      resultText: `${isIncome ? 'Penerimaan' : 'Pengeluaran'} ${formatIdr(amount)} dicatat ke ${projectName}${
        fundSource ? ` (sumber dana: ${fundSource})` : ''
      }.`,
    };
  }

  if (params.block.intentKey === 'record_expense_batch') {
    const rawItems = Array.isArray(payload.items) ? (payload.items as Record<string, unknown>[]) : [];
    const nowIso = new Date().toISOString();
    const addedIds: string[] = [];
    const snapshots = new Map<string, Project>();
    const perProject = new Map<string, number>();
    let total = 0;
    rawItems.forEach((it, idx) => {
      const projectId = String(it.projectId || '');
      const amount = Math.round(Number(it.amount) || 0);
      if (!projectId || amount <= 0) return;
      const project = app.projects.find((p) => p.id === projectId) ?? null;
      if (project && !snapshots.has(projectId)) snapshots.set(projectId, { ...project });
      const isIncome = String(it.direction || 'out') === 'in';
      const fundSource = String(it.fundSource || '').trim();
      const txId = `tx-chat-${Date.now()}-${idx}`;
      const tx: Transaction = {
        id: txId,
        project_id: projectId,
        type: isIncome ? 'income' : 'expense',
        category: isIncome ? 'Penerimaan Proyek' : 'Material & Lapangan',
        account: 'Kas Operasional',
        description: `${String(it.description || 'Realisasi WhatsApp')}${
          fundSource ? ` [dana: ${fundSource}]` : ''
        }`.slice(0, 240),
        amount,
        date: String(it.date || nowIso.slice(0, 10)),
        created_at: nowIso,
      };
      app.addTransaction(tx);
      addedIds.push(txId);
      total += amount;
      perProject.set(projectId, (perProject.get(projectId) ?? 0) + amount);
    });
    for (const [pid, sum] of perProject) {
      const p = app.projects.find((x) => x.id === pid);
      if (p) {
        app.updateProject(pid, { spent_amount: (Number(p.spent_amount) || 0) + sum });
      }
    }
    saveUndoEntry({
      undoGroupId,
      orgId: params.orgId,
      kind: 'record_expense',
      createdAt: nowIso,
      undone: false,
      addedTransactionIds: addedIds,
      projectSnapshots: Array.from(snapshots.values()),
    });
    markActionCardDone(
      params.sessionId,
      params.messageId,
      params.block.actionId,
      undoGroupId,
      `Realisasi dicatat (${addedIds.length} baris, ${formatIdr(total)})`,
      'Transaksi tercatat per proyek; sumber dana disimpan di catatan transaksi dan saldo terpakai diperbarui.'
    );
    return {
      ok: true,
      undoGroupId,
      resultText: `Realisasi WhatsApp dicatat: ${addedIds.length} baris, total ${formatIdr(total)}.`,
    };
  }

  // Fallback safe todo creation
  const todoId = `todo-chat-${Date.now()}`;
  const todo: Todo = {
    id: todoId,
    title: params.block.title,
    status: 'pending',
    priority: 'medium',
    created_at: new Date().toISOString(),
  };
  app.addTodo(todo);
  saveUndoEntry({
    undoGroupId,
    orgId: params.orgId,
    kind: 'create_project',
    createdAt: new Date().toISOString(),
    undone: false,
    addedTodoId: todoId,
  });
  markActionCardDone(params.sessionId, params.messageId, params.block.actionId, undoGroupId, `${params.block.title} disetujui`, params.block.summary);
  return { ok: true, undoGroupId, resultText: `${params.block.title} selesai.` };
}

function markActionCardDone(
  sessionId: string,
  messageId: string,
  actionId: string,
  undoGroupId: string,
  resultTitle: string,
  resultSummary: string
): void {
  const ws = useChatWorkspaceStore.getState();
  ws.updateBlockStatus(
    sessionId,
    messageId,
    (b) => b.type === 'kartu_tindakan' && b.actionId === actionId,
    (b): ChatRichBlock => (b.type === 'kartu_tindakan' ? { ...b, status: 'selesai' } : b)
  );
  ws.appendAssistantMessage({
    sessionId,
    agentName: 'Asisten Froyek',
    content: resultTitle,
    blocks: [
      {
        v: 1,
        type: 'hasil_dengan_undo',
        title: resultTitle,
        summary: resultSummary,
        undoGroupId,
        undoLabel: 'Batalkan',
        undone: false,
      },
    ],
    modelUsed: 'Froyek Eksekusi Aman',
  });
}

export function applyScanDecisionAction(params: {
  sessionId: string;
  messageId: string;
  block: ChatScanDecisionBlock;
  decision: 'setuju' | 'selalu_setuju' | 'tunda_besok' | 'tunda_minggu';
  orgId: string;
  rawData: ExtendedAgentOfficeRawData;
}): { ok: boolean; updatedSnapshot?: BusinessHealthPeriodSnapshot; note: string } {
  const ws = useChatWorkspaceStore.getState();

  if (params.decision === 'tunda_besok' || params.decision === 'tunda_minggu') {
    const days = params.decision === 'tunda_besok' ? 1 : 7;
    const untilIso = new Date(Date.now() + days * 86_400_000).toISOString();
    ws.snoozeKey(params.block.clusterKey, untilIso);
    ws.updateBlockStatus(
      params.sessionId,
      params.messageId,
      (b) => b.type === 'kartu_keputusan_scan' && b.decisionId === params.block.decisionId,
      (b): ChatRichBlock =>
        b.type === 'kartu_keputusan_scan'
          ? {
              ...b,
              status: 'ditunda',
              remindLabel: days === 1 ? 'Diingatkan besok' : 'Diingatkan minggu depan',
            }
          : b
    );
    return {
      ok: true,
      note: days === 1 ? 'Ditunda hingga besok.' : 'Ditunda hingga minggu depan.',
    };
  }

  if (ws.readOnlyAiMode) {
    return {
      ok: false,
      note: 'Mode baca saja aktif.',
    };
  }

  if (
    params.decision === 'selalu_setuju' &&
    !isEligibleForAlwaysApprove({
      actionType: params.block.actionType,
      isMoneyAction: params.block.isMoneyAction,
      reversible: params.block.reversible,
    })
  ) {
    return {
      ok: false,
      note: 'Tindakan yang menyangkut uang atau keamanan data tidak bisa dibuat "Selalu setuju".',
    };
  }

  if (params.decision === 'selalu_setuju') {
    ws.addAutoApproveRule(params.block.actionType, params.block.title);
  }

  const prevKeys = getResolvedClustersForOrg(params.orgId);
  const nextKeys = Array.from(new Set([...prevKeys, params.block.clusterKey]));
  saveResolvedClustersForOrg(params.orgId, nextKeys);

  const updatedSnapshot = runDeterministicHealthScan({
    orgId: params.orgId,
    rawData: params.rawData,
    resolvedClusterKeys: nextKeys,
    sumberScan: 'rescan_pasca_perbaikan',
  });

  ws.updateBlockStatus(
    params.sessionId,
    params.messageId,
    (b) => b.type === 'kartu_keputusan_scan' && b.decisionId === params.block.decisionId,
    (b): ChatRichBlock =>
      b.type === 'kartu_keputusan_scan'
        ? {
            ...b,
            status: params.decision === 'selalu_setuju' ? 'selalu_disetujui' : 'disetujui',
          }
        : b
  );

  return {
    ok: true,
    updatedSnapshot,
    note:
      params.decision === 'selalu_setuju'
        ? `Disetujui dan aturan "Selalu setuju" untuk ${params.block.actionType} disimpan.`
        : `Disetujui & ditandai selesai (skor baru: ${updatedSnapshot.skor ?? '-'}/100).`,
  };
}

export function undoFixGroup(params: {
  undoGroupId: string;
  sessionId: string;
  messageId: string;
  orgId: string;
  rawData: ExtendedAgentOfficeRawData;
}): { ok: boolean; note: string } {
  const entry = readUndoEntry(params.undoGroupId);
  const ws = useChatWorkspaceStore.getState();

  if (!entry || entry.undone) {
    return { ok: false, note: 'Tindakan ini sudah dibatalkan sebelumnya atau tidak ditemukan.' };
  }

  const app = useAppStore.getState();
  if (entry.kind === 'scan_fix') {
    saveResolvedClustersForOrg(params.orgId, entry.resolvedClusterKeys ?? []);
    runDeterministicHealthScan({
      orgId: params.orgId,
      rawData: params.rawData,
      resolvedClusterKeys: entry.resolvedClusterKeys ?? [],
      sumberScan: 'rescan_pasca_perbaikan',
    });
  } else if (entry.kind === 'create_project') {
    if (entry.addedProjectId) {
      useAppStore.setState((s) => ({
        projects: s.projects.filter((p) => p.id !== entry.addedProjectId),
      }));
    }
    if (entry.addedTodoId) {
      useAppStore.setState((s) => ({
        todos: s.todos.filter((t) => t.id !== entry.addedTodoId),
      }));
    }
  } else if (entry.kind === 'create_estimation' && entry.addedEstimationId) {
    removeChatDraftEstimation(params.orgId, entry.addedEstimationId);
  } else if (entry.kind === 'record_expense') {
    if (entry.addedTransactionId) {
      useAppStore.setState((s) => ({
        transactions: s.transactions.filter((t) => t.id !== entry.addedTransactionId),
      }));
    }
    if (entry.addedTransactionIds?.length) {
      const ids = new Set(entry.addedTransactionIds);
      useAppStore.setState((s) => ({
        transactions: s.transactions.filter((t) => !ids.has(t.id)),
      }));
    }
    if (entry.projectSnapshot) {
      app.updateProject(entry.projectSnapshot.id, {
        spent_amount: entry.projectSnapshot.spent_amount,
      });
    }
    for (const snap of entry.projectSnapshots ?? []) {
      app.updateProject(snap.id, { spent_amount: snap.spent_amount });
    }
  }

  saveUndoEntry({ ...entry, undone: true });

  ws.updateBlockStatus(
    params.sessionId,
    params.messageId,
    (b) => b.type === 'hasil_dengan_undo' && b.undoGroupId === params.undoGroupId,
    (b) => ({ ...b, undone: true })
  );

  ws.appendAssistantMessage({
    sessionId: params.sessionId,
    agentName: 'Asisten Froyek',
    content: 'Tindakan telah dibatalkan (Undo) dan data dikembalikan ke kondisi sebelumnya.',
    blocks: [
      {
        v: 1,
        type: 'teks',
        content: 'Perubahan sudah dibatalkan (Undo) dan kondisi data dikembalikan seperti semula.',
      },
    ],
    modelUsed: 'Froyek Undo Aman',
  });

  return { ok: true, note: 'Berhasil dibatalkan.' };
}
