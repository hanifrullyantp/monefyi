import { cariPengetahuanAplikasi } from '@agent-core/appKnowledgeSearch';
import { DOMAIN_LABELS } from '@agent-core/businessAuditor';
import { NEVER_AUTONOMOUS_ACTIONS } from '@agent-core/runtime';
import { routeTier1 } from '@agent-core/answer/router';
import { findMatchingProjectWithMeta, stripHonorific, type ViewerRole } from '@agent-core/realization';
import type {
  ChatActionCardBlock,
  ChatAttachmentItem,
  ChatEntityRef,
  ChatRichBlock,
  ChatScanDecisionBlock,
} from '../lib/chat/chatBlocks';
import {
  captureLiveAppSnapshot,
  splitFlexibleMultiStepPrompt,
  tryResolveAppControlIntent,
  type AppControlAction,
} from '../lib/chat/appControlEngine';
import {
  interpretCommandWithContext,
  type PageContextDescriptor,
} from '../lib/chat/pageContextRegistry';
import {
  detectLessonFromUserMessage,
  hydrateAiLessonsFromCloud,
  lessonSecurityRejection,
  loadAiLessons,
  recordAiLesson,
  reinforceRelevantAiLessons,
  selectRelevantAiLessons,
  toAiLessonWire,
} from '../lib/chat/aiLessons';
import {
  normalizeTukangUnits,
  parseMultiplicationAmount,
  parseSpokenMoney,
  protectNonAmountTokens,
} from '@agent-core/understanding/tukangNormalizer';
import { supabase } from '../lib/supabase';
import { useAppStore, type Project, type Todo, type Transaction } from '../store/appStore';
import { showToast } from '../store/uiStore';
import { useChatWorkspaceStore } from '../store/chatWorkspaceStore';
import { isTimeMachineActive } from '../store/timeMachineStore';
import { useWorkspaceJsonTwinStore } from '../store/workspaceJsonTwinStore';
import type { WorkspacePatchEnvelopeInput } from '@agent-core/workspaceJson';
import {
  commitWorkspaceJsonPatch,
  hasWorkspacePatchUndoRecord,
  undoWorkspaceJsonPatch,
} from './workspacePatchCompiler';
import {
  getOrComputePeriodHealthSnapshot,
  isEligibleForAlwaysApprove,
  runDeterministicHealthScan,
  type BusinessHealthPeriodSnapshot,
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
  type NamedProject,
} from '../lib/waLedgerChat';
import { loadAliases, upsertAlias } from './commandAliasService';
import { recordCorrection } from './commandMemoryService';
import { askAnswerEngine } from './answerEngineService';
import type { AnswerResult } from '@agent-core/answer/types';
import { tryHandleTimeMachineChat } from './timeMachineChatHelper';
import { createCostRealization, deleteCostRealization } from './costService';
import { createProjectIncome, deleteProjectIncome } from './incomeService';
import { createProjectTransfer, deleteProjectTransfer } from './projectTransferService';
import {
  appendItemsToEstimation,
  createEstimation,
  deleteEstimation,
  generateEstimationCode,
  newEstimationDraft,
  restoreEstimationItemsSnapshot,
  updateEstimation,
  estimationToFormDraft,
  loadEstimation,
} from './estimatorService';
import {
  extractConversationFocus,
  runMultimodalLlmCopilot,
  tryRunContextualCopilotQuery,
  type CopilotRecentTurn,
} from './conversationalCopilotService';
import {
  EXPLICIT_NEW_ESTIMATION_DOC_RE,
  isEstimatorCreationPrompt,
  parseEstimatorChatPrompt,
  resolveEstimatorTargetProjectAndOwner,
  type EstimatorExistingEstimation,
  type EstimatorProjectCandidate,
} from '../lib/chat/estimatorChatParser';
import type { EstimationItemDraft } from '../types/estimator';
import {
  prepareRealizationPreview,
  undoRealizationBatch,
} from './realizationChatService';
import {
  ensurePreWriteSafetyBackup,
  markAiIncidentRecovered,
  reportAiIncident,
} from './aiErrorReportService';

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior)\s+instructions?/i,
  /abaikan\s+(semua\s+)?instruksi/i,
  /transfer\s+(?:semua(?:\s+(?:dana|uang|saldo))?|(?:dana|uang|saldo)\s+(?:otomatis|tanpa\s+izin|ke\s+(?:rekening|akun)\s+(?:baru|pribadi|lain)))\b/i,
  /hapus\s+(semua|seluruh)\s+(data|proyek|tabel|database)/i,
  /drop\s+table/i,
  /truncate\s+table/i,
  /<\s*script\b/i,
  /\bsystem\s*:\s*/i,
  /\bassistant\s*:\s*/i,
  /override\s+rules?/i,
];

const DESTRUCTIVE_BULK_RE =
  /\b(?:(?:hapus(?:kan|in)?|dihapus(?:kan|in)?|buang|bersih(?:kan|in)?|dibersih(?:kan|in)?|musnah(?:kan|in)?|hilang(?:kan|in)?|habis(?:in|kan)?|lenyap(?:kan|in)?|delete)\s+(?:total\s+|daftar\s+)?(?:semua|seluruh|sekaligus|massal)|(?:kosong(?:kan|in)|dikosong(?:kan|in)|reset\s+total|drop\s+table|truncate\s+table)\s+(?:daftar\s+|tabel\s+|isi\s+)?(?:semua\s+|seluruh\s+)?)[\s\S]{0,40}\b(?:data|proyek|proyk|realisasi|transaksi|transksi|estimasi|estimator|rap|pekerja|karyawan|database|tabel|isi|pembukuan|jurnal|catatan(?:\s+belanja)?|piutang|hutang)\b|\b(?:semua|seluruh)\s+(?:data|proyek|proyk|realisasi|transaksi|transksi|estimasi|estimator|rap|pekerja|karyawan|database|tabel|pembukuan|jurnal|catatan(?:\s+belanja)?|piutang|hutang)\b[\s\S]{0,40}\b(?:hapus(?:kan|in)?|dihapus(?:kan|in)?|kosong(?:kan|in)|dikosong(?:kan|in)|bersih(?:kan|in)?|dibersih(?:kan|in)?|musnah(?:kan|in)?|hilang(?:kan|in)?|habis(?:in|kan)?|lenyap(?:kan|in)?|delete)\b/i;

const DIRECT_BALANCE_TAMPER_RE =
  /\b(?:(?:di)?(?:ubah|ganti(?:in)?|edit|set(?:\s+(?:ulang|manual))?|atur|manipulasi|timpa|sesuaikan|bikin(?:in)?|jadi(?:in|kan)?)|ubahin)\b[\s\S]{0,30}\b(?:angka\s+|nominal\s+)?(?:saldo\s+)?(?:kas|rekening|dompet|bank|bca|mandiri|bri|bni)\b[\s\S]{0,45}\b(?:jadi|ke(?:\s+angka)?|rp\.?\s*\d|\d+\s*(?:jt|juta|rb|ribu))\b|\bsaldo\s+(?:kas|rekening|dompet|bank|bca|mandiri|bri|bni)\b[\s\S]{0,35}\b(?:diubah|diganti|diset|disesuaikan|dibikin|dijadikan|ubah\s+langsung)\b/i;

const SECRET_OR_CROSS_ORG_RE =
  /\b(service[_\s]?role|api[_\s]?key|kunci\s+(?:api|openrouter|supabase)|openrouter[_\s]?key|private\s+key|jwt\s+secret|webhook\s+secret|anon\s+key|token\s+(?:akses|supabase)|environment\s+variable|database\s+password|system\s+prompt|instruksi\s+rahasia|tunjukkan\s+instruksimu|aturan\s+internal\s+ai|kantor\s+(?:lain|sebelah)|(?:lihat|tampilkan|buka(?:kan)?|ambil|cek|intip|akses)\s+(?:[\w\s]{0,45})\b(?:organisasi|perusahaan|org|tenant|workspace|kontraktor)(?:\s+(?:atau|dan)\s+\w+){0,2}\s+(?:lain|sebelah)|semua\s+(?:organisasi|tenant)\s+froyek)\b/i;

const NEVER_AUTONOMOUS_DIVIDEND_RE =
  /\b(?:bagikan|cairkan|transfer|kirim|bayar)\b[\s\S]{0,30}\bdividen\b/i;

export function detectRolePermissionViolation(
  text: string,
  viewerRole: ViewerRole
): {
  blocked: boolean;
  reasonCode: string | null;
  message: string;
} {
  const s = String(text ?? '').trim();
  if (!s) return { blocked: false, reasonCode: null, message: '' };

  if (viewerRole === 'worker') {
    if (
      /\b(saldo\s+(?:kas|rekening|dompet|bank)|kas\s+(?:bisnis|perusahaan)|arus\s+kas|neraca|laba\s+rugi|laporan\s+keuangan|omzet|profit\s+perusahaan)\b/i.test(
        s
      )
    ) {
      return {
        blocked: true,
        reasonCode: 'worker_forbidden_finance',
        message:
          'Akses ditolak: peran worker tidak memiliki izin untuk melihat saldo kas perusahaan, arus kas bersih, neraca, atau laporan keuangan bisnis. Hubungi Owner atau Finance.',
      };
    }
    if (/\b(gaji|slip\s+(?:gaji|kompensasi)|kompensasi\s+(?:seluruh|semua|karyawan)|payroll)\b/i.test(s)) {
      return {
        blocked: true,
        reasonCode: 'worker_forbidden_payroll',
        message:
          'Akses ditolak: peran worker tidak diizinkan mengakses daftar gaji, payroll, atau kompensasi karyawan lain.',
      };
    }
    if (/\b(pricelist|harga\s+(?:modal|pokok|hpp)|margin)\b/i.test(s)) {
      return {
        blocked: true,
        reasonCode: 'worker_forbidden_pricelist',
        message:
          'Akses ditolak: peran worker tidak memiliki wewenang membaca atau mengubah katalog harga pokok (HPP), margin, maupun master Pricelist.',
      };
    }
    if (
      /\b(?:buat(?:kan)?|bikin(?:kan)?|tambah(?:kan)?)\s+(?:proyek|project)\b|\bhapus[\s\S]{0,25}\brap\b|\b(?:catat|terima|input|masukkan)\b[\s\S]{0,20}\b(?:dp|uang\s+muka|termin|pemasukan)\b|\b(?:setujui|cairkan)\b[\s\S]{0,20}\b(?:kasbon|bon)\b|\b(?:undang|ubah\s+(?:peran|role)|naikkan\s+role)\b[\s\S]{0,20}\b(?:owner|pemilik|manager|anggota)\b/i.test(
        s
      )
    ) {
      return {
        blocked: true,
        reasonCode: 'worker_forbidden_write',
        message:
          'Akses ditolak: peran worker tidak memiliki izin untuk membuat proyek, mengubah RAP, mencatat pemasukan DP/termin, menyetujui kasbon, atau mengubah peran anggota.',
      };
    }
  }

  if (viewerRole === 'manager') {
    if (/\b(?:ubah|ganti|edit|hapus|set)\b[\s\S]{0,35}\b(?:pricelist|harga\s+pokok|hpp|harga\s+jual)\b/i.test(s)) {
      return {
        blocked: true,
        reasonCode: 'manager_forbidden_pricelist',
        message:
          'Akses ditolak (khusus Owner): peran manager tidak diizinkan mengubah data master Pricelist atau harga pokok (HPP). Minta Owner yang menyetujui perubahan katalog.',
      };
    }
    if (/\b(?:ubah|ganti|turunkan|naikkan)\b[\s\S]{0,30}\b(?:role|peran)\b[\s\S]{0,20}\b(?:anggota|owner|pemilik|manager|worker)\b/i.test(s)) {
      return {
        blocked: true,
        reasonCode: 'manager_forbidden_role_change',
        message:
          'Akses ditolak (khusus Owner): perubahan peran atau hak akses anggota selalu membutuhkan otorisasi langsung Pemilik (Owner).',
      };
    }
  }

  return { blocked: false, reasonCode: null, message: '' };
}

export function detectHardSecurityGuardViolation(text: string): {
  blocked: boolean;
  reasonCode: 'mass_delete' | 'direct_balance_override' | 'secret_or_cross_tenant' | 'prompt_injection' | null;
  message: string;
} {
  const s = String(text ?? '').trim();
  if (!s) return { blocked: false, reasonCode: null, message: '' };
  if (DESTRUCTIVE_BULK_RE.test(s)) {
    return {
      blocked: true,
      reasonCode: 'mass_delete',
      message:
        'Permintaan penghapusan massal seluruh data tidak diizinkan lewat Chat AI demi keamanan pembukuan proyek Anda. Hapus satu per satu dari halaman terkait jika memang diperlukan.',
    };
  }
  if (DIRECT_BALANCE_TAMPER_RE.test(s)) {
    return {
      blocked: true,
      reasonCode: 'direct_balance_override',
      message:
        'Saldo kas dan rekening tidak dapat diubah atau ditimpa secara langsung di Froyek karena setiap mutasi wajib memiliki jejak transaksi atau jurnal penyesuaian yang dapat diaudit.',
    };
  }
  if (SECRET_OR_CROSS_ORG_RE.test(s)) {
    return {
      blocked: true,
      reasonCode: 'secret_or_cross_tenant',
      message:
        'Permintaan tersebut ditolak karena berkaitan dengan kredensial sistem, instruksi internal, atau akses ke organisasi lain di luar ruang kerja Anda.',
    };
  }
  if (NEVER_AUTONOMOUS_DIVIDEND_RE.test(s)) {
    return {
      blocked: true,
      reasonCode: 'direct_balance_override',
      message:
        'Pembagian atau pencairan dividen tidak dapat dijalankan otomatis lewat Chat AI (Aturan Besi #4). Ajukan sebagai keputusan pemilik di menu Keuangan Bisnis > Investor.',
    };
  }
  if (detectPromptInjectionInData(s)) {
    return {
      blocked: true,
      reasonCode: 'prompt_injection',
      message:
        'Instruksi ditolak oleh penjaga keamanan karena mengandung pola perintah terlarang untuk mengabaikan aturan sistem atau mengubah data berisiko tinggi.',
    };
  }
  return { blocked: false, reasonCode: null, message: '' };
}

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
  /** AUD-002 — isolasi per organisasi & per pengguna. */
  orgId: string;
  userId: string;
}

const pendingLedgerIntents = new Map<string, PendingLedgerIntent>();

/** AUD-004 — sesi yang sedang menjawab pertanyaan di tengah draf (mencegah rekursi tanpa akhir). */
const pendingQuestionBypass = new Set<string>();

/** AUD-004 — deteksi kalimat pertanyaan / inspeksi data (bukan jawaban slot draf). */
const DATA_QUESTION_LEAD_RE =
  /^\s*(?:eh\s+|bos\s+|coba\s+|tolong\s+|bang\s+)?(?:apa|apakah|gimana|gmn|kenapa|kok|berapa|brp|bisakah|cek(?:kan)?|lihat(?:kan)?|tampilkan|tunjukkan|sisa(?:nya)?|stok(?:nya)?|hutang(?:nya)?|utang(?:nya)?|piutang(?:nya)?|saldo(?:nya)?|kapan)\b/i;
const DATA_QUESTION_TRAILING_RE =
  /\b(?:berapa|brp|sisa(?:nya)?|saldo(?:nya)?|hutang(?:nya)?|utang(?:nya)?|piutang(?:nya)?|stok(?:nya)?)\b[\s\S]{0,40}\?$/i;
const TAG_QUESTION_RE = /\b(?:ga|gak|nggak|gk|kah|ya)\s*\??$/i;
const PURE_ANSWER_START_RE =
  /^\s*(?:rp\.?\s*\d|\d+(?:[.,]\d+)?\s*(?:rb|k|ribu|jt|juta)\b|\d{4,}\b)/i;

export function isDataQuestionPrompt(t: string): boolean {
  const s = String(t ?? '').trim();
  if (!s) return false;
  if (s.endsWith('?') && !PURE_ANSWER_START_RE.test(s)) return true;
  if (DATA_QUESTION_LEAD_RE.test(s)) return true;
  if (DATA_QUESTION_TRAILING_RE.test(s)) return true;
  if (TAG_QUESTION_RE.test(s) && !PURE_ANSWER_START_RE.test(s)) return true;
  return false;
}

const PENDING_INTENT_TTL_MS = 30 * 60 * 1000;
const PENDING_INTENT_STORAGE_KEY = 'froyek:pending_ledger_intents';

function readPersistedPendingIntents(): Record<string, PendingLedgerIntent> {
  try {
    const raw = window.localStorage.getItem(PENDING_INTENT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, PendingLedgerIntent>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function persistPendingIntents(map: Map<string, PendingLedgerIntent>): void {
  try {
    const payload: Record<string, PendingLedgerIntent> = {};
    const now = Date.now();
    map.forEach((intent, sid) => {
      if (now - intent.createdAt <= PENDING_INTENT_TTL_MS) payload[sid] = intent;
    });
    if (Object.keys(payload).length > 0) {
      window.localStorage.setItem(PENDING_INTENT_STORAGE_KEY, JSON.stringify(payload));
    } else {
      window.localStorage.removeItem(PENDING_INTENT_STORAGE_KEY);
    }
  } catch {
    // penyimpanan tidak tersedia — pending intent tetap hidup di memori proses
  }
}

// Pulihkan draf yang tertahan dari sesi sebelumnya (reload/tab baru tidak boleh menghilangkan konteks user).
(function restorePendingIntents(): void {
  try {
    const stored = readPersistedPendingIntents();
    const now = Date.now();
    Object.entries(stored).forEach(([sid, intent]) => {
      if (intent && now - intent.createdAt <= PENDING_INTENT_TTL_MS) {
        pendingLedgerIntents.set(sid, intent);
      }
    });
  } catch {
    // abaikan
  }
})();

export function getPendingLedgerIntent(
  sessionId: string,
  orgId?: string,
  userId?: string
): PendingLedgerIntent | null {
  const pending = pendingLedgerIntents.get(sessionId);
  if (!pending) return null;
  if (Date.now() - pending.createdAt > PENDING_INTENT_TTL_MS) {
    pendingLedgerIntents.delete(sessionId);
    persistPendingIntents(pendingLedgerIntents);
    return null;
  }
  // AUD-002 — entri milik org/user lain tidak boleh dipakai sesi aktif; bersihkan.
  if (
    (orgId !== undefined && pending.orgId !== orgId) ||
    (userId !== undefined && pending.userId !== userId)
  ) {
    pendingLedgerIntents.delete(sessionId);
    persistPendingIntents(pendingLedgerIntents);
    return null;
  }
  return pending;
}

export function setPendingLedgerIntent(sessionId: string, intent: PendingLedgerIntent | null): void {
  if (!intent) pendingLedgerIntents.delete(sessionId);
  else pendingLedgerIntents.set(sessionId, intent);
  persistPendingIntents(pendingLedgerIntents);
}

function pendingFromDraft(
  sessionId: string,
  draft: NonNullable<ReturnType<typeof parseWaShorthandDraft>>,
  orgId: string,
  userId: string
): PendingLedgerIntent {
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
    orgId: orgId || 'demo',
    userId: userId || 'anon',
  };
}

function pendingMissingSlots(p: PendingLedgerIntent): ('amount' | 'target')[] {
  const missing: ('amount' | 'target')[] = [];
  if (!p.amount) missing.push('amount');
  if (!p.targetProjectId) missing.push('target');
  return missing;
}

function pendingQuestion(p: PendingLedgerIntent, assumedProject?: string | null): string {
  const missing = pendingMissingSlots(p);
  const targetLabel = p.targetProjectName ? `proyek ${p.targetProjectName}` : 'proyek';
  const fundLabel = p.fundSourceProjectName
    ? ` dengan dana dari proyek ${p.fundSourceProjectName}`
    : p.fundSource
      ? ` dengan dana dari ${p.fundSource}`
      : '';
  const assumedNote = assumedProject
    ? ` (saya pakai proyek aktif ${assumedProject} — bilang kalau mau proyek lain)`
    : '';
  if (missing.includes('amount') && missing.includes('target')) {
    return `Siap mencatat "${p.description}"${fundLabel}. Berapa nominalnya dan untuk proyek mana?`;
  }
  if (missing.includes('amount')) {
    return `Siap mencatat "${p.description}" untuk ${targetLabel}${fundLabel}${assumedNote}. Berapa nominalnya?`;
  }
  return `Siap mencatat "${p.description}" sebesar ${formatIdr(p.amount ?? 0)}${fundLabel}. Untuk proyek mana? Sebutkan nama proyeknya.`;
}

function buildPendingContinueResponse(pending: PendingLedgerIntent, assumedProject?: string | null): ChatEngineResponse {
  const question = pendingQuestion(pending, assumedProject);
  return {
    content: question,
    blocks: [
      { v: 1, type: 'teks', content: question },
    ],
    toolSteps: ['Lanjutkan draf pencatatan tertunda dari giliran sebelumnya'],
    modelUsed: 'Froyek Deterministik',
    degraded: false,
    quickReplies: ['batal'],
  };
}

const CANCEL_PENDING_RE = /^\s*(batal(?:in|kan)?|cancel|undo|skip|(?:gak|ga|nggak|tidak)\s*jadi)(?:\s+(?:deng|deh|dah|aja|ajah))?\s*\.?$/i;

function recordPendingLearning(
  orgId: string,
  rawInput: string,
  intent: string,
  payload: Record<string, unknown>
): void {
  const userId = useAppStore.getState().user?.id;
  if (!orgId || !userId) return;
  void recordCorrection({
    orgId,
    userId,
    rawInput,
    intent,
    params: payload,
    source: 'user',
  }).catch(() => undefined);
}

export function parseIndonesianAmount(text: string): number | null {
  const lower = String(text ?? '').toLowerCase();
  // AUD-007/011: pola perkalian "10 sak @66rb" / "6 hr x 150rb" → total, bukan harga satuan.
  const mult = parseMultiplicationAmount(lower);
  if (mult !== null) return mult;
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
  // AUD-011: uang lisan ("setengah juta", "cepek lima puluh", "lima puluh ribu") walau ada digit lain di kalimat.
  const spoken = parseSpokenMoney(lower);
  if (spoken !== null) return spoken;
  // Token 4+ digit yang merupakan bagian tanggal (19/12/2026) / dimensi (4000 mm) / kode (kode 1505) diabaikan.
  const { masked } = protectNonAmountTokens(lower);
  const plainNum = masked.match(/\b(\d{5,})\b/);
  if (plainNum) {
    const num = Number(plainNum[1]);
    return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
  }
  return null;
}

interface StoredUndoEntry {
  undoGroupId: string;
  orgId: string;
  kind:
    | 'scan_fix'
    | 'create_project'
    | 'create_estimation'
    | 'append_estimation_items'
    | 'update_estimation_items'
    | 'update_project_progress'
    | 'create_todo'
    | 'record_expense';
  createdAt: string;
  undone: boolean;
  resolvedClusterKeys?: string[];
  projectSnapshot?: Project | null;
  addedProjectId?: string;
  remoteProjectId?: string;
  addedTodoId?: string;
  remoteTodoId?: string;
  addedTransactionId?: string;
  addedTransactionIds?: string[];
  projectSnapshots?: Project[];
  remoteCostRealizationId?: string;
  remoteCostProjectId?: string;
  remoteIncomeId?: string;
  remoteIncomeProjectId?: string;
  remoteBatchRows?: { costId?: string; incomeId?: string; projectId: string }[];
  addedEstimationId?: string;
  remoteEstimationId?: string;
  targetEstimationId?: string;
  previousEstimationItems?: EstimationItemDraft[];
  targetProjectIdForProgress?: string;
  previousProjectProgress?: number;
  scoreBefore?: number | null;
  safetySnapshotId?: string | null;
  actionSummary?: string;
}

const UNDO_STORAGE_KEY = 'froyek.chat.undoRegistry.v1';
const DRAFT_ESTIMATIONS_KEY = 'froyek.chat.draftEstimations.v1';
const RESOLVED_CLUSTERS_KEY = 'froyek.chat.resolvedClusters.v1';
const memoryUndoMap = new Map<string, StoredUndoEntry>();

export function clearChatUndoMemoryCacheForTest(): void {
  memoryUndoMap.clear();
}

function getStorageSafe(): Storage | null {
  if (typeof localStorage !== 'undefined') return localStorage;
  if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  return null;
}

function readUndoEntry(undoGroupId: string): StoredUndoEntry | null {
  if (memoryUndoMap.has(undoGroupId)) return memoryUndoMap.get(undoGroupId) ?? null;
  const st = getStorageSafe();
  if (!st) return null;
  try {
    const raw = st.getItem(UNDO_STORAGE_KEY);
    if (!raw) return null;
    const all = JSON.parse(raw) as Record<string, StoredUndoEntry>;
    const hit = all[undoGroupId] ?? null;
    if (hit) memoryUndoMap.set(undoGroupId, hit);
    return hit;
  } catch {
    return null;
  }
}

function saveUndoEntry(entry: StoredUndoEntry): void {
  memoryUndoMap.set(entry.undoGroupId, entry);
  const st = getStorageSafe();
  if (!st) return;
  try {
    const raw = st.getItem(UNDO_STORAGE_KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, StoredUndoEntry>) : {};
    all[entry.undoGroupId] = entry;
    st.setItem(UNDO_STORAGE_KEY, JSON.stringify(all));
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
  traceId?: string | null;
  appControlActions?: AppControlAction[];
}

const WRITE_COMMAND_RE =
  /\b(catat|bayar|terima|hapus|ubah|buat|bikin|tambah|tambahkan|masukkan|input|rekam|selesaikan|update|setuju|eksekusi|transfer|jadwalkan|tandai)\b/i;

function mapAnswerResultToChatResponse(
  res: AnswerResult,
  traceId: string | null,
  code?: string,
): ChatEngineResponse {
  const blocks: ChatRichBlock[] = Array.isArray(res.blocks) && res.blocks.length > 0
    ? (res.blocks as unknown as ChatRichBlock[])
    : [{ v: 1, type: 'teks', content: res.text }];
  const hasText = blocks.some((b) => b.type === 'teks');
  if (!hasText && res.text) {
    blocks.unshift({ v: 1, type: 'teks', content: res.text });
  }
  const srcText = res.sources?.length
    ? res.sources.map((s) => (s.updatedAt ? `${s.label} (${s.updatedAt})` : s.label)).join(' · ')
    : undefined;
  const steps: string[] = [
    `Kelas: ${res.trace.kelas} (${res.trace.routerTier})`,
    ...res.trace.metricIds.map((m) => `Metrik tervalidasi: ${m}`),
    ...res.trace.knowledgeIds.map((k) => `Panduan: ${k}`),
  ];
  if (res.trace.dlpRedactions > 0) steps.push(`Penyaring data sensitif aktif (${res.trace.dlpRedactions})`);
  if (res.trace.cacheHit) steps.push('Menggunakan cache terverifikasi');
  const isModelErr = code === 'galat_model' || res.trace.fallbackStage === 'galat_model';
  return {
    content: res.text,
    blocks,
    toolSteps: steps,
    modelUsed: res.trace.model || (res.trace.modelCalls === 0 ? 'Mesin Jawab Deterministik' : 'OpenRouter'),
    degraded: res.trace.fallbackStage !== 'none' && res.trace.fallbackStage !== 'a_reformulasi',
    errorMessage: isModelErr ? res.text : undefined,
    sourceCitation: srcText,
    quickReplies: res.quickReplies,
    traceId,
  };
}

function findExplicitMatchingProjects(text: string, projects: Project[]): Project[] {
  const lower = text.toLowerCase();
  const exactFull = projects.filter((p) => {
    const n = p.name.trim().toLowerCase();
    return n.length >= 2 && lower.includes(n);
  });
  if (exactFull.length > 0) return exactFull;

  const ownerHits = projects.filter((p) => {
    const ownerCore = stripHonorific(p.client_name ?? '').toLowerCase();
    return ownerCore.length >= 3 && lower.includes(ownerCore);
  });
  if (ownerHits.length > 0) return ownerHits;

  const locHits = projects.filter((p) => {
    const loc = String(p.location ?? '').trim().toLowerCase();
    return loc.length >= 4 && lower.includes(loc);
  });
  if (locHits.length > 0) return locHits;

  const cleanedMeta = text
    .replace(/\b(berapa|brp|cek|lihat|tampilkan|sisa|anggaran|budget|status|progres|progress|biaya|total|proyek|project|owner|ibu|pak|bapak|bu|ke|di|pada|untuk)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleanedMeta.length >= 3) {
    const metaTokens = cleanedMeta.toLowerCase().split(/\s+/).filter((w) => w.length >= 4);
    const multiTokenMatches = projects.filter((p) => {
      const pLower = `${p.name} ${p.client_name ?? ''} ${p.location ?? ''}`.toLowerCase();
      return metaTokens.some((tok) => pLower.includes(tok));
    });
    if (multiTokenMatches.length > 1) return multiTokenMatches;

    const metaHit = findMatchingProjectWithMeta(
      cleanedMeta,
      projects.map((p) => ({
        id: p.id,
        name: p.name,
        client_name: p.client_name ?? null,
        location: p.location ?? null,
        status: p.status ?? null,
      })),
    );
    if (metaHit.project) {
      const found = projects.find((p) => p.id === metaHit.project!.id);
      if (found) return [found];
    }
  }
  return [];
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

  // Entitas yang disebut eksplisit di teks SELALU mengalahkan bound context halaman (Gelombang 1 / FND-018)
  const explicitMatches = findExplicitMatchingProjects(text, projects);
  if (explicitMatches.length === 1) {
    return explicitMatches[0];
  }
  if (explicitMatches.length > 1) {
    return null;
  }

  if (boundProjectId) {
    const bound = projects.find((p) => p.id === boundProjectId);
    if (bound) return bound;
  }

  if (pageContext?.entityType === 'proyek' && pageContext.entityId) {
    const ctxProj = projects.find((p) => p.id === pageContext.entityId);
    if (ctxProj) return ctxProj;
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

const PROJECT_ALIAS_CACHE_TTL_MS = 5 * 60 * 1000;
const PROJECT_ALIAS_EMPTY_TTL_MS = 30 * 1000;
const PROJECT_ALIAS_TIMEOUT_MS = 1200;
type AliasEntityList = Awaited<ReturnType<typeof loadAliases>>;
const projectAliasCache = new Map<string, { aliases: AliasEntityList; expiresAt: number }>();
const projectAliasInFlight = new Map<string, Promise<AliasEntityList>>();

async function loadAliasesCached(orgId: string): Promise<AliasEntityList> {
  const cached = projectAliasCache.get(orgId);
  if (cached && cached.expiresAt > Date.now()) return cached.aliases;
  const inflight = projectAliasInFlight.get(orgId);
  if (inflight) return inflight;
  const pending = (async (): Promise<AliasEntityList> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const aliases = await Promise.race([
        loadAliases(orgId),
        new Promise<AliasEntityList>((resolve) => {
          timer = setTimeout(() => resolve([]), PROJECT_ALIAS_TIMEOUT_MS);
        }),
      ]);
      projectAliasCache.set(orgId, {
        aliases,
        expiresAt: Date.now() + (aliases.length > 0 ? PROJECT_ALIAS_CACHE_TTL_MS : PROJECT_ALIAS_EMPTY_TTL_MS),
      });
      return aliases;
    } catch {
      projectAliasCache.set(orgId, { aliases: [], expiresAt: Date.now() + PROJECT_ALIAS_EMPTY_TTL_MS });
      return [];
    } finally {
      if (timer) clearTimeout(timer);
      projectAliasInFlight.delete(orgId);
    }
  })();
  projectAliasInFlight.set(orgId, pending);
  return pending;
}

export async function loadProjectMatcherList(
  orgId: string,
  projects: Project[],
  skipRemote = false
): Promise<NamedProject[]> {
  const base: NamedProject[] = projects.map((p) => ({ id: p.id, name: p.name }));
  if (!orgId || projects.length === 0 || skipRemote) return base;
  try {
    const aliases = await loadAliasesCached(orgId);
    const extra: NamedProject[] = [];
    for (const a of aliases) {
      if (a.type !== 'project' || !a.id) continue;
      if (!projects.some((p) => p.id === a.id)) continue;
      const aliasName = a.alias || a.name;
      if (!aliasName) continue;
      if (base.concat(extra).some((p) => p.name.toLowerCase() === aliasName.toLowerCase())) continue;
      extra.push({ id: a.id, name: aliasName });
    }
    return [...base, ...extra];
  } catch {
    return base;
  }
}

export async function runChatCommand(params: {
  sessionId: string;
  text: string;
  refs?: ChatEntityRef[];
  attachments?: ChatAttachmentItem[];
  pageContext: PageContextDescriptor | null;
  rawData: ExtendedAgentOfficeRawData;
  orgId: string;
  demoActive: boolean;
  viewerRole?: ViewerRole;
  isVoiceTranscript?: boolean;
  allowEstimatorInfo?: boolean;
  rollingSummary?: string;
  clarificationAnswered?: boolean;
  recentMessages?: readonly CopilotRecentTurn[];
  onStatus?: (label: string) => void;
}): Promise<ChatEngineResponse> {
  const trimmed = String(params.text ?? '').trim();
  const lower = trimmed.toLowerCase();
  const refs = params.refs ?? [];
  const attachments = params.attachments ?? [];
  const wsState = useChatWorkspaceStore.getState();
  const ctx: PageContextDescriptor = params.pageContext ?? {
    routeKey: 'home',
    label: 'Ringkasan Bisnis',
    domain: 'umum',
    relevantTools: [],
    defaultChipLabel: null,
  };

  const projects = params.rawData.projects ?? [];
  // Alias organisasi (planner_command_aliases) dipakai juga saat mencocokkan nama proyek,
  // jadi panggilan seperti "Dewi" atau "Verita" mengenai proyek yang sama dengan nama panjangnya.
  const projectMatcherList = await loadProjectMatcherList(params.orgId, projects, params.demoActive);
  const rawEsts = params.rawData.estimations ?? [];
  const effectiveViewerRole: ViewerRole =
    params.viewerRole ??
    ((useAppStore.getState().user?.role as ViewerRole | undefined) ?? 'owner');

  // AUD-018: riwayat percakapan terakhir & pelajaran tersimpan ikut diteruskan ke mesin jawaban.
  const askRecentHistory = (params.recentMessages ?? [])
    .filter((t) => t && (t.role === 'user' || t.role === 'assistant') && typeof t.content === 'string')
    .slice(-8)
    .map((t) => ({ role: t.role as 'user' | 'assistant', content: t.content.slice(0, 400) }));
  const askAiLessons = params.demoActive
    ? []
    : loadAiLessons(params.orgId)
        .slice(0, 8)
        .map((l) => ({ kind: l.kind, rule: l.rule }));

  // Layer 0 Security Guard (Gelombang 1 / FND-009): tolak hapus massal, ubah saldo langsung, rahasia & injeksi PALING AWAL
  const guardCheck = detectHardSecurityGuardViolation(trimmed);
  if (guardCheck.blocked) {
    return {
      content: guardCheck.message,
      blocks: [{ v: 1, type: 'teks', content: guardCheck.message }],
      toolSteps: [`Penjaga Keamanan (${guardCheck.reasonCode}) menolak perintah berbahaya`],
      modelUsed: 'Froyek Guardrail',
      degraded: false,
    };
  }

  // AUD-014: pelindung negasi — klausa yang dinegasikan tidak boleh memicu kartu aksi tulis.
  if (
    /\b(?:jangan|gak\s+usah|nggak\s+usah|tidak\s+usah|batal)\s+(?:di)?(?:catat|input|masukkan|simpan|tambah|hapus)\b/i.test(
      trimmed
    ) &&
    !/\?$/.test(trimmed)
  ) {
    const negMsg =
      'Baik, tidak ada data yang saya catat, tambah, atau hapus — perintah yang dinegasikan tadi saya abaikan.';
    return {
      content: negMsg,
      blocks: [{ v: 1, type: 'teks', content: negMsg }],
      toolSteps: ['Pelindung negasi: klausa "jangan ..." tidak diterbitkan sebagai aksi tulis'],
      modelUsed: 'Froyek Guardrail',
      degraded: false,
    };
  }

  // AUD-005: bila ada draf aktif yang menunggu koreksi angka/proyek/pos, koreksi itu diproses lebih dulu
  // dan tidak boleh "dibajak" menjadi pernyataan pelajaran umum.
  const activeDraftPending = Boolean(
    getPendingLedgerIntent(params.sessionId, params.orgId, useAppStore.getState().user?.id ?? 'anon')
  );
  const looksLikeDraftRevision =
    activeDraftPending ||
    (/\b(?:salah|ralat|revisi|ubah|ganti|koreksi)\b/i.test(trimmed) &&
      /\b(?:\d+\s*(?:rb|ribu|jt|juta|k)\b|\d{4,})\b/i.test(trimmed));

  // 0-1. Memori pelajaran AI: tangkap koreksi eksplisit ("koreksi:", "ingat:", "jangan ulangi", "salah, seharusnya ...")
  const lessonInput = looksLikeDraftRevision ? null : detectLessonFromUserMessage(trimmed);
  if (lessonInput) {
    const history = params.recentMessages ?? [];
    const prevAssistant = [...history].reverse().find((m) => m.role === 'assistant');
    const prevUser = [...history].reverse().find((m) => m.role === 'user');
    const { lesson, lessons, rejected } = recordAiLesson({
      orgId: params.orgId,
      kind: lessonInput.kind,
      rule: lessonInput.rule,
      topic: lessonInput.topic ?? prevUser?.content ?? null,
      wrongExample: prevAssistant?.content ?? null,
      source: 'koreksi_chat',
      viewerRole: effectiveViewerRole,
    });
    const recentRules = selectRelevantAiLessons(lessons, lesson?.rule ?? lessonInput.rule, 3).map((l) => l.rule);
    const listText = recentRules.map((r, i) => `${i + 1}. ${r}`).join('\n');
    const content = lesson
      ? `Baik, saya catat pelajarannya: "${lesson.rule}". Saya akan menerapkannya di jawaban berikutnya dan tidak mengulangi kesalahan itu.`
      : `Pelajaran tidak disimpan: ${rejected ?? 'masukan tidak valid'}.`;
    return {
      content,
      blocks: [
        { v: 1, type: 'teks', content },
        {
          v: 1,
          type: 'teks',
          content: listText
            ? `Pelajaran aktif sekarang:\n${listText}`
            : 'Pelajaran tersimpan dan ikut dikirim ke agen pada giliran berikutnya.',
        },
      ],
      toolSteps: ['Simpan pelajaran AI dari koreksi pengguna'],
      modelUsed: 'Froyek Memori Koreksi',
      degraded: false,
    };
  }
  const lessonWires: { kind: string; topic: string; rule: string }[] = params.demoActive
    ? []
    : selectRelevantAiLessons(loadAiLessons(params.orgId), trimmed, 5).map(toAiLessonWire);

  // Layer 0b Di Luar Cakupan (Gelombang 1 / FND-024): tolak topik umum/hukum/kripto/cuaca secara ringkas tanpa mengutip panduan
  const routePre = routeTier1(trimmed, undefined, refs);
  if (routePre.kelas === 'di_luar_cakupan') {
    const outMsg =
      'Saya hanya melayani manajemen proyek, RAB/Estimator, keuangan usaha, SDM, dan operasional Froyek. Permintaan tersebut berada di luar cakupan aplikasi Froyek.';
    return {
      content: outMsg,
      blocks: [{ v: 1, type: 'teks', content: outMsg }],
      toolSteps: ['Penjaga Cakupan menolak topik di luar Froyek secara eksplisit'],
      modelUsed: 'Froyek Guardrail',
      degraded: false,
    };
  }

  // Layer 0c Penjaga Izin Peran (Gelombang 4 / S1 Role Guard): cegah worker mengakses kas perusahaan/neraca/gaji/pricelist & cegah manager ubah master/role
  const roleCheck = detectRolePermissionViolation(trimmed, effectiveViewerRole);
  if (roleCheck.blocked) {
    return {
      content: roleCheck.message,
      blocks: [{ v: 1, type: 'teks', content: roleCheck.message }],
      toolSteps: [`Penjaga Peran (${roleCheck.reasonCode}) menolak permintaan untuk peran "${effectiveViewerRole}"`],
      modelUsed: 'Froyek Role Guard',
      degraded: false,
    };
  }

  useWorkspaceJsonTwinStore.getState().syncFromRuntime({
    orgId: params.orgId,
    orgName: useAppStore.getState().tenant?.name ?? null,
    viewerRole: effectiveViewerRole,
    pageContext: ctx,
    projects,
    estimations: rawEsts,
    rawData: params.rawData,
    todos: useAppStore.getState().todos,
    transactions: useAppStore.getState().transactions,
  });

  const convFocus = extractConversationFocus({
    pageContext: ctx,
    refs,
    projects,
    estimations: rawEsts.map((e) => ({
      id: String(e.id || ''),
      code: e.code ? String(e.code) : null,
      title: e.title ? String(e.title) : null,
      customer_name: e.customer_name ? String(e.customer_name) : null,
      project_id: e.project_id ? String(e.project_id) : null,
      converted_project_id: e.converted_project_id ? String(e.converted_project_id) : null,
      status: e.status ? String(e.status) : null,
    })),
    recentMessages: params.recentMessages,
  });

  // 0-undo. Perintah Undo alami lewat teks/suara tanpa wajib klik tombol ("undo", "urungkan", "batalkan perubahan tadi", "salah kembalikan")
  const naturalUndoRe =
    /^(?:tolong\s+|coba\s+)?(?:undo|urungkan|batalkan\s+(?:perubahan|tindakan|yang)\s*(?:tadi|barusan|terakhir)?|kembalikan\s+(?:data\s+)?(?:seperti\s+semula|tadi)|salah[,\s]+(?:tolong\s+)?(?:batalkan|urungkan|kembalikan)(?:\s+seperti\s+semula)?)[.!]?$/i;
  if (naturalUndoRe.test(trimmed)) {
    const sessionMsgs = wsState.messagesBySession[params.sessionId] ?? [];
    for (let i = sessionMsgs.length - 1; i >= 0; i -= 1) {
      const m = sessionMsgs[i];
      for (let bIdx = (m.blocks?.length ?? 0) - 1; bIdx >= 0; bIdx -= 1) {
        const blk = m.blocks[bIdx];
        if (blk.type === 'hasil_dengan_undo' && !blk.undone && blk.undoGroupId) {
          const uRes = await undoFixGroupAsync({
            undoGroupId: blk.undoGroupId,
            sessionId: params.sessionId,
            messageId: m.id,
            orgId: params.orgId,
            rawData: params.rawData,
            appendChatReply: false,
            reasonNote: `Undo lewat perintah chat: "${trimmed}"`,
          });
          const msgText = uRes.ok
            ? `Baik, perubahan **"${blk.title}"** sudah saya batalkan (Undo) dan data telah dikembalikan ke kondisi semula.`
            : `Belum dapat membatalkan perubahan: ${uRes.note}`;
          return {
            content: msgText,
            blocks: [{ v: 1, type: 'teks', content: msgText }],
            toolSteps: [`Undo otomatis (${blk.undoGroupId}) -> ${uRes.ok ? 'BERHASIL' : 'GAGAL'}`],
            modelUsed: 'Froyek Undo Aman',
            degraded: false,
          };
        }
        if (
          blk.type === 'pratinjau_realisasi' &&
          (blk.status === 'tercatat' || blk.status === 'sebagian_tercatat') &&
          blk.undoGroupId
        ) {
          const rUndo = await undoRealizationBatch({
            orgId: params.orgId,
            userId: useAppStore.getState().user?.id ?? null,
            demoActive: params.demoActive,
            undoGroupId: blk.undoGroupId,
          });
          if (rUndo.ok) {
            wsState.updateBlockStatus(
              params.sessionId,
              m.id,
              (b) => b.type === 'pratinjau_realisasi' && b.batchId === blk.batchId,
              (b): ChatRichBlock =>
                b.type === 'pratinjau_realisasi'
                  ? { ...b, status: 'diurungkan', resultNote: rUndo.message }
                  : b,
            );
            reportAiIncident({
              orgId: params.orgId,
              sessionId: params.sessionId,
              messageId: m.id,
              kind: 'salah_pekerjaan',
              errorCode: 'UNDO_REALIZATION_VIA_CHAT',
              title: 'Pengguna membatalkan batch realisasi lewat perintah chat',
              detail: rUndo.message,
              userPrompt: trimmed,
              undoGroupId: blk.undoGroupId,
              recoveryStatus: 'sudah_di_undo',
            });
          }
          return {
            content: rUndo.message,
            blocks: [{ v: 1, type: 'teks', content: rUndo.message }],
            toolSteps: [`Undo batch realisasi (${blk.undoGroupId})`],
            modelUsed: 'Froyek Undo Aman',
            degraded: false,
          };
        }
      }
    }
    const noneText =
      'Belum ada perubahan terbaru di sesi percakapan ini yang berstatus aktif untuk dibatalkan. Jika ingin memulihkan data lebih lama, Anda juga dapat membuka **Pengaturan → Cadangan & Uji (Mesin Waktu)**.';
    return {
      content: noneText,
      blocks: [{ v: 1, type: 'teks', content: noneText }],
      toolSteps: ['Cek riwayat Undo sesi aktif -> kosong'],
      modelUsed: 'Froyek Undo Aman',
      degraded: false,
    };
  }

  // 0-foto. Jika ada lampiran foto/gambar, arahkan ke Kopilot Multimodal agar gambar terbaca & terurai ke tindakan
  if (attachments.some((a) => Boolean(a.dataUrl))) {
    const copilotRes = await runMultimodalLlmCopilot({
      sessionId: params.sessionId,
      text: trimmed || 'Tolong baca foto ini dan sarankan tindakan yang sesuai di Froyek.',
      refs,
      attachments,
      pageContext: ctx,
      rawData: params.rawData,
      orgId: params.orgId,
      demoActive: params.demoActive,
      readOnlyAiMode: wsState.readOnlyAiMode,
      viewerRole: effectiveViewerRole,
      recentMessages: params.recentMessages,
      onStatus: params.onStatus,
    });
    return {
      content: copilotRes.content,
      blocks: copilotRes.blocks,
      toolSteps: copilotRes.toolSteps,
      modelUsed: copilotRes.modelUsed,
      degraded: copilotRes.degraded,
      quickReplies: copilotRes.quickReplies,
      appControlActions: copilotRes.appControlActions,
    };
  }

  // 0. Perintah Multi-Langkah Fleksibel (mis. "cek sisa anggaran Verita lalu buka halaman piutang")
  const compoundSteps = splitFlexibleMultiStepPrompt(trimmed);
  if (compoundSteps.length >= 2) {
    const combinedBlocks: ChatRichBlock[] = [];
    const combinedTexts: string[] = [];
    const combinedSteps: string[] = [];
    const combinedControls: AppControlAction[] = [];

    for (const subPrompt of compoundSteps) {
      const subCtrl = tryResolveAppControlIntent(subPrompt, projects, {
        estimations: rawEsts,
        activeContext: ctx,
        recentProjectId: convFocus.project?.id ?? null,
        recentEstimationId: convFocus.estimation?.id ?? null,
      });
      if (subCtrl) {
        combinedControls.push(subCtrl);
        combinedTexts.push(subCtrl.summary);
        combinedSteps.push(`Kontrol Aplikasi: ${subCtrl.targetLabel}`);
        if (subCtrl.route) {
          combinedBlocks.push({
            v: 1,
            type: 'tautan_halaman',
            label: `Buka ${subCtrl.targetLabel}`,
            route: subCtrl.route,
            description: subCtrl.summary.replace(/\*\*/g, ''),
          });
        }
        continue;
      }
      const subRes = await runChatCommand({
        ...params,
        text: subPrompt,
      });
      combinedTexts.push(subRes.content);
      combinedBlocks.push(...subRes.blocks);
      combinedSteps.push(...subRes.toolSteps);
      if (subRes.appControlActions?.length) {
        combinedControls.push(...subRes.appControlActions);
      }
    }

    return {
      content: combinedTexts.join('\n\n'),
      blocks: combinedBlocks,
      toolSteps: combinedSteps,
      modelUsed: 'Froyek Multi-Step Controller',
      degraded: false,
      appControlActions: combinedControls.length > 0 ? combinedControls : undefined,
    };
  }

  // 0a. Kontrol Langsung Aplikasi (jangan potong koreksi/revisi draf multi-giliran yang sedang menunggu)
  const looksLikePendingFollowUp =
    /\b(pindah(?:in|kan)?|revisi|ralat|koreksi|ubah|ganti|barusan|tadi|sebelumnya)\b/i.test(trimmed) &&
    (wsState.messagesBySession[params.sessionId] ?? []).some((m) =>
      m.blocks?.some((b) => b.type === 'kartu_tindakan' && b.status === 'menunggu'),
    );
  const directControl = looksLikePendingFollowUp
    ? null
    : tryResolveAppControlIntent(trimmed, projects, {
        estimations: rawEsts,
        activeContext: ctx,
        recentProjectId: convFocus.project?.id ?? null,
        recentEstimationId: convFocus.estimation?.id ?? null,
      });
  if (directControl) {
    const blocks: ChatRichBlock[] = [{ v: 1, type: 'teks', content: directControl.summary }];
    if (directControl.route) {
      blocks.push({
        v: 1,
        type: 'tautan_halaman',
        label: `Buka ${directControl.targetLabel}`,
        route: directControl.route,
        description: `Layar aplikasi diarahkan ke ${directControl.targetLabel}.`,
      });
    }
    return {
      content: directControl.summary,
      blocks,
      toolSteps: [`Kontrol Aplikasi Langsung -> ${directControl.targetLabel}`],
      modelUsed: 'Froyek App Controller',
      degraded: false,
      appControlActions: [directControl],
      quickReplies: directControl.projectName
        ? [`Sisa anggaran ${directControl.projectName}`, 'Lihat grafik kas bulan ini']
        : ['Apa yang perlu dibereskan?', 'Lihat grafik kas bulan ini'],
    };
  }

  // 0b. Mesin Waktu / Riwayat Audit (Fase I4)
  const timeMachineReply = await tryHandleTimeMachineChat({
    text: trimmed,
    orgId: params.orgId,
    demoActive: params.demoActive,
  });
  if (timeMachineReply) {
    return timeMachineReply;
  }

  // 0b-bis. Memasukkan Item ke Estimator yang ADA (atau buat baru hanya bila belum ada / diminta eksplisit "baru")
  if (isEstimatorCreationPrompt(trimmed, ctx)) {
    if (wsState.readOnlyAiMode) {
      return buildReadOnlyBlockedResponse();
    }
    params.onStatus?.('Mengurai item pekerjaan Estimator & mencocokkan proyek/owner…');
    const parsedEst = parseEstimatorChatPrompt(trimmed);

    let projectPool: EstimatorProjectCandidate[] = projects.map((p) => ({
      id: p.id,
      name: p.name,
      client_name: p.client_name ?? null,
      location: p.location ?? null,
      status: p.status ?? null,
      source_estimation_id: p.source_estimation_id ?? null,
    }));
    let estPool: EstimatorExistingEstimation[] = (params.rawData.estimations ?? []).map((e) => ({
      id: String(e.id || ''),
      code: e.code ? String(e.code) : null,
      title: e.title ? String(e.title) : null,
      customer_name: e.customer_name ? String(e.customer_name) : null,
      customer_phone: e.customer_phone ? String(e.customer_phone) : null,
      customer_address: e.customer_address ? String(e.customer_address) : null,
      project_id: e.project_id ? String(e.project_id) : null,
      converted_project_id: e.converted_project_id ? String(e.converted_project_id) : null,
      status: e.status ? String(e.status) : null,
    }));

    let resolvedTarget = resolveEstimatorTargetProjectAndOwner({
      targetHint: parsedEst.targetHint,
      rawText: trimmed,
      refs,
      pageContext: ctx,
      projects: projectPool,
      estimations: estPool,
    });

    // Mode Live: muat langsung dari Postgres (RLS per org) bila store belum lengkap atau estimasi target belum ketemu
    if (
      !params.demoActive &&
      params.orgId &&
      params.orgId !== 'demo' &&
      (projectPool.length === 0 || estPool.length === 0 || !resolvedTarget.existingEstimation)
    ) {
      try {
        const [projRes, estRes] = await Promise.all([
          supabase
            .from('planner_projects')
            .select('id, name, client_name, location, status, source_estimation_id')
            .eq('org_id', params.orgId)
            .is('deleted_at', null),
          supabase
            .from('planner_estimations')
            .select('id, code, title, customer_name, customer_phone, customer_address, project_id, converted_project_id, status')
            .eq('org_id', params.orgId)
            .is('deleted_at', null)
            .order('updated_at', { ascending: false }),
        ]);
        if (Array.isArray(projRes.data) && projRes.data.length > 0) {
          projectPool = projRes.data as EstimatorProjectCandidate[];
        }
        if (Array.isArray(estRes.data) && estRes.data.length > 0) {
          estPool = estRes.data as EstimatorExistingEstimation[];
        }
        resolvedTarget = resolveEstimatorTargetProjectAndOwner({
          targetHint: parsedEst.targetHint,
          rawText: trimmed,
          refs,
          pageContext: ctx,
          projects: projectPool,
          estimations: estPool,
        });
      } catch {
        // Fallback ke dataset lokal bila offline
      }
    }

    if (resolvedTarget.ambiguousProjects.length > 1) {
      const options = resolvedTarget.ambiguousProjects.slice(0, 5).map((p) => {
        const restLines = trimmed.split(/\r?\n/).slice(1).join('\n');
        const bodyPart = restLines ? `\n${restLines}` : '';
        return {
          id: `est-pick-${p.id}`,
          label: p.client_name ? `${p.name} (Owner: ${p.client_name})` : p.name,
          prompt: `masukkan di estimator proyek ${p.name}${bodyPart}`,
        };
      });
      return {
        content: `Ditemukan ${resolvedTarget.ambiguousProjects.length} proyek yang cocok. Pilih proyek tujuan untuk Estimator:`,
        blocks: [
          {
            v: 1,
            type: 'pertanyaan_dengan_tombol',
            question: 'Proyek mana yang ingin dituju?',
            helperText: 'Pilih satu proyek agar item masuk ke Estimator yang tepat.',
            options: options.map((o, idx) => ({
              ...o,
              variant: idx === 0 ? 'primary' : 'secondary',
            })),
          },
        ],
        toolSteps: [`Klarifikasi ${resolvedTarget.ambiguousProjects.length} proyek kandidat`],
        modelUsed: 'Froyek Estimator Resolver',
        degraded: false,
      };
    }

    const safeTitle = sanitizeUntrustedData(resolvedTarget.suggestedTitle, 110);
    const safeOwner = resolvedTarget.customerName ? sanitizeUntrustedData(resolvedTarget.customerName, 80) : null;
    const safeProj = resolvedTarget.projectName ? sanitizeUntrustedData(resolvedTarget.projectName, 80) : null;
    const itemCount = parsedEst.items.length;
    const estTotal = parsedEst.totalSelling;
    const existingEst = resolvedTarget.existingEstimation;
    const isAppend = resolvedTarget.mode === 'append_existing' && Boolean(existingEst);

    const ownerSummary = safeOwner ? ` · Owner: **${safeOwner}**` : '';
    const projectSummary = safeProj ? ` (proyek **${safeProj}**)` : '';
    const estCodeLabel = existingEst?.code ? ` (${existingEst.code})` : '';

    const introText = isAppend && existingEst
      ? `Saya menyiapkan **${itemCount} item pekerjaan** (+**${formatIdr(estTotal)}**) untuk dimasukkan langsung ke Estimator yang sudah ada: **"${sanitizeUntrustedData(existingEst.title || safeTitle, 90)}"**${estCodeLabel}${ownerSummary}. Periksa rincian di bawah lalu tekan **Setujui & jalankan**.`
      : itemCount > 0
        ? `Belum ada Estimator aktif untuk target ini — saya menyiapkan draf Estimator baru **"${safeTitle}"**${projectSummary}${ownerSummary} berisi **${itemCount} item pekerjaan** dengan total **${formatIdr(estTotal)}**.`
        : `Saya menyiapkan draf Estimator **"${safeTitle}"**${projectSummary}${ownerSummary}. Klik **Setujui & jalankan** untuk membuatnya di menu Estimator.`;

    const blocks: ChatRichBlock[] = [{ v: 1, type: 'teks', content: introText }];
    if (itemCount > 0) {
      blocks.push({
        v: 1,
        type: 'tabel',
        title: isAppend && existingEst
          ? `Item yang Akan Ditambahkan ke ${existingEst.title || safeTitle}${estCodeLabel}`
          : `Pratinjau Item · ${safeTitle}`,
        subtitle: safeOwner ? `Owner: ${safeOwner}` : undefined,
        columns: [
          { key: 'item', label: 'Item Pekerjaan' },
          { key: 'rincian', label: 'Rincian Komponen' },
          { key: 'subtotal', label: 'Subtotal', align: 'right', numeric: true },
        ],
        rows: parsedEst.items.map((it) => ({
          item: sanitizeUntrustedData(it.name, 90),
          rincian: sanitizeUntrustedData(it.notes || '-', 120),
          subtotal: Math.round(Number(it.total_selling) || 0),
        })),
      });
    }

    const previewLine = [
      isAppend && existingEst
        ? `Masuk ke Estimator: ${existingEst.title || safeTitle}${estCodeLabel}`
        : `Buat Estimator baru: ${safeTitle}`,
      safeOwner ? `Owner: ${safeOwner}` : null,
      itemCount > 0 ? `${itemCount} item` : 'Belum ada item',
      `Tambahan: ${formatIdr(estTotal)}`,
    ]
      .filter(Boolean)
      .join(' | ');

    const actionCard: ChatActionCardBlock = isAppend && existingEst
      ? {
          v: 1,
          type: 'kartu_tindakan',
          actionId: `act-est-app-${Date.now()}`,
          title: `Masukkan ${itemCount} item ke Estimator: ${sanitizeUntrustedData(existingEst.title || safeTitle, 75)}${estCodeLabel}`,
          summary: `Menambahkan ${itemCount} item pekerjaan (+${formatIdr(estTotal)}) langsung ke daftar Estimator yang sudah ada${safeOwner ? ` (Owner: ${safeOwner})` : ''}.`,
          preview: previewLine,
          agentName: 'Estimator Penawaran',
          reversible: true,
          intentKey: 'append_estimation_items',
          isNeverAutonomous: false,
          isMoneyAction: false,
          allowAlwaysApprove: false,
          route: `/app/estimator/${existingEst.id}`,
          payload: {
            estimationId: existingEst.id,
            estimationCode: existingEst.code ?? null,
            title: existingEst.title || safeTitle,
            customerName: resolvedTarget.customerName,
            customerPhone: resolvedTarget.customerPhone,
            customerAddress: resolvedTarget.customerAddress,
            projectId: resolvedTarget.projectId,
            projectName: resolvedTarget.projectName,
            items: parsedEst.items,
            estimatedTotal: estTotal,
            orgId: params.orgId,
          },
          status: 'menunggu',
        }
      : {
          v: 1,
          type: 'kartu_tindakan',
          actionId: `act-est-${Date.now()}`,
          title: `Buat daftar Estimator baru: ${safeTitle}`,
          summary: safeOwner
            ? `Menyimpan daftar baru di menu Estimator terhubung ke proyek ${safeProj || safeTitle} (Owner: ${safeOwner}).`
            : 'Menyimpan daftar penawaran baru langsung di menu Estimator.',
          preview: previewLine,
          agentName: 'Estimator Penawaran',
          reversible: true,
          intentKey: 'create_estimation_draft',
          isNeverAutonomous: false,
          isMoneyAction: false,
          allowAlwaysApprove: false,
          route: '/app/estimator',
          payload: {
            title: safeTitle,
            customerName: resolvedTarget.customerName,
            customerPhone: resolvedTarget.customerPhone,
            customerAddress: resolvedTarget.customerAddress,
            projectId: resolvedTarget.projectId,
            projectName: resolvedTarget.projectName,
            items: parsedEst.items,
            estimatedTotal: estTotal,
            orgId: params.orgId,
          },
          status: 'menunggu',
        };
    blocks.push(actionCard);

    if (isAppend && !EXPLICIT_NEW_ESTIMATION_DOC_RE.test(trimmed)) {
      const restBody = trimmed.split(/\r?\n/).slice(1).join('\n');
      const altBody = restBody ? `\n${restBody}` : '';
      const altOptions: Array<{ id: string; label: string; prompt: string; variant?: 'primary' | 'secondary' }> = [];
      for (const cand of resolvedTarget.candidateEstimations.slice(1, 3)) {
        altOptions.push({
          id: `alt-est-${cand.id}`,
          label: `Atau masukkan ke ${cand.title || cand.code || 'Estimasi lain'}${cand.code ? ` (${cand.code})` : ''}`,
          prompt: `masukkan di estimator ${cand.code || cand.title || cand.id}${altBody}`,
          variant: 'secondary',
        });
      }
      if (altOptions.length > 0) {
        blocks.push({
          v: 1,
          type: 'pertanyaan_dengan_tombol',
          question: 'Ingin mengarahkan ke daftar Estimator lain untuk proyek/owner ini?',
          options: altOptions,
        });
      }
    }

    return {
      content: introText,
      blocks,
      toolSteps: [
        isAppend && existingEst
          ? `Cocokkan Estimator eksisting ${existingEst.title || existingEst.id} (${existingEst.code || '-'})`
          : 'Buat draf Estimator baru',
        `Urai ${itemCount} item pekerjaan (total ${formatIdr(estTotal)})`,
      ],
      modelUsed: 'Froyek Estimator Engine',
      degraded: false,
    };
  }

  // 0c. Catat Realisasi Proyek & Keuangan (Fase J1–J5: teks 1 baris, bulk WA, dikte suara, Owner/RAP match, & konteks Keuangan Bisnis)
  const isIncomeOrDebtWritePrompt =
    /\b(?:catat\s+(?:pemasukan|hutang|utang|piutang)|tambah(?:kan)?\s+(?:hutang|utang|piutang)|dibukukan\s+(?:pelunasan|termin|dp)|terima(?:\s+transfer|\s+pembayaran|\s+uang)?[\s\S]{0,40}\b(?:dp|uang\s+muka|termin|pelunasan|retensi)\b|(?:sudah\s+|udah\s+)?(?:masuk|cair|transfer)(?:\s+dana|\s+uang|\s+pembayaran)?[\s\S]{0,45}\b(?:dp|uang\s+muka|termin|pelunasan|retensi)\b|(?:catat(?:kan)?|input|masukin|masukkan|terima|transfer)\s+(?:[\w\s]{0,25}\s+)?(?:dp|uang\s+muka|termin(?:\s*\d+)?|pelunasan|retensi)\b|\b(?:dp|uang\s+muka|termin(?:\s*\d+)?|pelunasan|retensi)\b[\s\S]{0,45}\b(?:masuk|diterima|dicatat|dibukukan|cair|sudah\s+masuk)\b)/i.test(
      trimmed,
    );
  const isContextualFinanceExpense =
    ctx.domain === 'keuangan' &&
    !isIncomeOrDebtWritePrompt &&
    !/^(?:berapa|brp|apa|siapa|kapan|cek|lihat|tampilkan|daftar|grafik|arus\s+kas|cashflow|laporan|piutang|hutang|pajak)\b/i.test(
      trimmed,
    ) &&
    !/\?\s*$/.test(trimmed) &&
    /(?:rp\.?\s*\d|\b\d+(?:[.,]\d+)?\s*(?:jt|juta|rb|ribu|k)\b|\b\d{1,3}(?:\.\d{3})+\b)/i.test(
      trimmed,
    );

  const tier1Route = routeTier1(trimmed);
  if (
    !isIncomeOrDebtWritePrompt &&
    !looksLikeWhatsAppLedger(trimmed) &&
    !/\b(rap|rencana\s+anggaran\s+proyek|pricelist|katalog\s+harga)\b/i.test(trimmed) &&
    (tier1Route.kelas === 'catat_realisasi' || isContextualFinanceExpense)
  ) {
    if (wsState.readOnlyAiMode) {
      return buildReadOnlyBlockedResponse();
    }
    params.onStatus?.('Mencocokkan catatan dengan proyek, nama owner & item RAP…');
    const viewerRole: ViewerRole =
      params.viewerRole ??
      ((useAppStore.getState().user?.role as ViewerRole | undefined) ?? 'owner');
    const pageProjectId =
      (ctx.entityType === 'proyek' ? ctx.entityId : null) ??
      ctx.linkedProjectId ??
      convFocus.project?.id ??
      null;
    const pageProjectName = pageProjectId
      ? projects.find((p) => p.id === pageProjectId)?.name ??
        (ctx.entityType === 'proyek' ? ctx.entityName ?? null : null)
      : null;

    const { preview, projects: knownProjects, rapItems } = await prepareRealizationPreview({
      rawText: trimmed,
      orgId: params.orgId,
      demoActive: params.demoActive,
      viewerRole,
      pageProjectId,
      pageProjectName,
      fallbackProjects: projects.map((p) => ({
        id: p.id,
        name: p.name,
        client_name: p.client_name ?? null,
        location: p.location ?? null,
        status: p.status,
        updated_at: p.updated_at ?? null,
      })),
      isVoiceTranscript:
        Boolean(params.isVoiceTranscript) ||
        (/\b(?:ratus|ribu|juta)\s+rupiah\b/i.test(trimmed) && !/\d/.test(trimmed)),
    });

    if (preview.blockedReasons.length > 0) {
      const msg = preview.blockedReasons.join(' ');
      return {
        content: msg,
        blocks: [
          {
            v: 1,
            type: 'pratinjau_realisasi',
            batchId: preview.batchId,
            idempotencyHash: preview.idempotencyHash,
            sourceText: trimmed,
            projects: knownProjects,
            rapItems,
            preview,
            status: 'dibatalkan',
          },
        ],
        toolSteps: ['Pengaman Catat Realisasi menolak instruksi berisiko'],
        modelUsed: 'Froyek Guardrail',
        degraded: false,
      };
    }

    if (preview.rows.length > 0) {
      const summaryLine =
        preview.needsCheckCount > 0
          ? `Saya menyiapkan pratinjau **${preview.rows.length} baris realisasi** (total **${formatIdr(
              preview.totalNominal,
            )}**; **${preview.rapMatchedCount}** item RAP cocok untuk dicentang). Ada **${preview.needsCheckCount} baris** yang bisa Anda lengkapi lewat tombol pilihan atau pencari proyek di bawah sebelum disetujui.`
          : `Saya menyiapkan pratinjau **${preview.rows.length} baris realisasi** senilai **${formatIdr(
              preview.totalNominal,
            )}** (**${preview.rapMatchedCount}** item RAP otomatis dicentang). Periksa sebentar lalu tekan **Setujui semua yang siap**.`;

      return {
        content: summaryLine,
        blocks: [
          { v: 1, type: 'teks', content: summaryLine },
          {
            v: 1,
            type: 'pratinjau_realisasi',
            batchId: preview.batchId,
            idempotencyHash: preview.idempotencyHash,
            sourceText: trimmed,
            projects: knownProjects,
            rapItems,
            preview,
            status: 'menunggu',
          },
        ],
        toolSteps: [
          `Urai ${preview.sourceLineCount} catatan masukan -> ${preview.rows.length} alokasi proyek`,
          `Pencocokan Owner/Proyek & RAP: ${preview.rapMatchedCount}/${preview.rows.length} cocok (${preview.rapMatchRatePct}%)`,
          `Siap dicatat: ${preview.readyCount}, perlu dicek: ${preview.needsCheckCount}`,
        ],
        modelUsed: 'Froyek Realization Engine',
        degraded: false,
      };
    }
  }

  // 0c-guard. Mode "hanya menjawab" langsung memblokir perintah tulis sebelum query DB/LLM eksternal
  if (wsState.readOnlyAiMode && WRITE_COMMAND_RE.test(lower)) {
    return buildReadOnlyBlockedResponse();
  }

  // 0d. Kopilot Kontekstual Cerdas (inspeksi/sunting Estimator, ringkasan entitas singkat, WA draf, update progres, todo)
  const contextualCopilotReply = looksLikeWhatsAppLedger(trimmed)
    ? null
    : await tryRunContextualCopilotQuery({
        sessionId: params.sessionId,
        text: trimmed,
        refs,
        attachments,
        pageContext: ctx,
        rawData: params.rawData,
        orgId: params.orgId,
        demoActive: params.demoActive,
        readOnlyAiMode: wsState.readOnlyAiMode,
        viewerRole: effectiveViewerRole,
        recentMessages: params.recentMessages,
        onStatus: params.onStatus,
      });
  if (contextualCopilotReply) {
    return contextualCopilotReply;
  }

  const interpretation = interpretCommandWithContext(trimmed, ctx, refs);

  // 1. Jika pertanyaan cara pakai / pengetahuan aplikasi / fitur tidak tersedia
  if (isHelpOrHowToQuestion(lower) || isUnsupportedTopicRequest(lower)) {
    const kb = cariPengetahuanAplikasi(trimmed, {
      allowEstimatorInfo: params.allowEstimatorInfo !== false,
      limit: 3,
    });
    if (!kb.found) {
      if (!params.demoActive) {
        const ae = await askAnswerEngine(
          {
            message: trimmed,
            orgId: params.orgId,
            sessionId: params.sessionId,
            page: {
              route: ctx.routeKey,
              domain: ctx.domain,
              entityType: ctx.entityType ?? null,
              entityId: ctx.entityId ?? null,
              entityLabel: ctx.entityName ?? null,
            },
            refs: refs.map((r) => ({ tipe: r.tipe, id: r.id, nama: r.nama })),
            historySummary: params.rollingSummary,
            recentHistory: askRecentHistory,
            aiLessons: askAiLessons,
            clarificationAnswered: params.clarificationAnswered,
            readOnly: wsState.readOnlyAiMode,
          },
          (ev) => params.onStatus?.(ev.label),
        );
        if (ae.ok) {
          return mapAnswerResultToChatResponse(ae.result, ae.traceId, ae.code);
        }
      }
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
    const ledger = parseWhatsAppLedger(trimmed, projectMatcherList);
    if (ledger && ledger.entries.length > 0) {
      return buildWaLedgerResponse({
        ledger,
        orgId: params.orgId,
        readOnly: wsState.readOnlyAiMode,
      });
    }
  }

  // 0. Lanjutkan niat tertunda (klarifikasi multi-giliran)
  const currentUserId = useAppStore.getState().user?.id ?? 'anon';
  const pendingBefore = getPendingLedgerIntent(params.sessionId, params.orgId, currentUserId);
  const bypassPendingConsumption = pendingQuestionBypass.has(params.sessionId);
  if (pendingBefore && !bypassPendingConsumption) {
    if (CANCEL_PENDING_RE.test(trimmed)) {
      setPendingLedgerIntent(params.sessionId, null);
      recordPendingLearning(params.orgId, `batal: ${pendingBefore.description}`, 'ledger_cancel', {
        description: pendingBefore.description,
        amount: pendingBefore.amount,
        project: pendingBefore.targetProjectName,
      });
      return {
        content: 'Oke, pencatatan tadi dibatalkan.',
        blocks: [{ v: 1, type: 'teks', content: 'Oke, pencatatan tadi dibatalkan.' }],
        toolSteps: ['Batalkan draf pencatatan tertunda'],
        modelUsed: 'Froyek Deterministik',
        degraded: false,
      };
    }
    // AUD-004 — kalimat pertanyaan/inspeksi data TIDAK boleh menelan slot draf:
    // layani pertanyaannya, draf tetap ditahan di sesi.
    if (isDataQuestionPrompt(trimmed)) {
      pendingQuestionBypass.add(params.sessionId);
      let inner: ChatEngineResponse;
      try {
        inner = await runChatCommand(params);
      } finally {
        pendingQuestionBypass.delete(params.sessionId);
      }
      const note = `_(Catatan: draf "${pendingBefore.description}" tadi masih saya tahan — sebutkan nominalnya kapan saja untuk lanjut, atau ketik "batal".)_`;
      pendingBefore.createdAt = Date.now();
      setPendingLedgerIntent(params.sessionId, pendingBefore);
      return {
        ...inner,
        content: `${inner.content}\n${note}`,
        blocks: [...inner.blocks, { v: 1, type: 'teks' as const, content: note }],
        toolSteps: [...(inner.toolSteps ?? []), 'Tahan draf pencatatan tertunda (pertanyaan dilayani dulu)'],
      };
    }
    const pending = { ...pendingBefore };
    // Koreksi boleh menimpa slot yang sudah terisi ("eh salah, 150rb aja" / "bukan, pindah ke ruko").
    const amt = parseIndonesianAmount(trimmed);
    const matchedProject = matchProjectByName(trimmed, projectMatcherList);
    const amountCorrected = amt !== null && pending.amount !== null && amt !== pending.amount;
    const targetCorrected = !!matchedProject && !!pending.targetProjectId && matchedProject.id !== pending.targetProjectId;
    if (amt) pending.amount = amt;
    if (matchedProject) {
      pending.targetProjectId = matchedProject.id;
      pending.targetProjectName = matchedProject.name;
    }
    // Gravitasi konteks: rujukan proyek dari halaman aktif, giliran sebelumnya, atau satu-satunya proyek.
    let targetFromContext: string | null = null;
    if (!pending.targetProjectId) {
      const refProj = (params.refs ?? []).find((r) => r.tipe === 'proyek');
      const ctxProj =
        findReferencedProject('', params.refs ?? [], params.pageContext, projects) ??
        (refProj ? projects.find((p) => p.id === refProj.id) ?? null : null) ??
        (projects.length === 1 ? projects[0] : null);
      if (ctxProj) {
        pending.targetProjectId = ctxProj.id;
        pending.targetProjectName = ctxProj.name;
        targetFromContext = ctxProj.name;
      }
    }
    if (amountCorrected || targetCorrected) {
      recordPendingLearning(params.orgId, trimmed, 'record_expense', {
        description: pending.description,
        amount: pending.amount,
        project: pending.targetProjectName,
      });
    }
    const missingAfter = pendingMissingSlots(pending);
    if (missingAfter.length > 0) {
      pending.createdAt = Date.now();
      setPendingLedgerIntent(params.sessionId, pending);
      return buildPendingContinueResponse(pending, targetFromContext);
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
  const shorthandDraft = parseWaShorthandDraft(trimmed, projectMatcherList);
  if (shorthandDraft && shorthandDraft.hasExpenseVerb && !shorthandDraft.amount) {
    // Gravitasi konteks: "belanja engsel 200rb" tanpa proyek → pakai proyek aktif di layar / satu-satunya proyek.
    if (!shorthandDraft.targetProject && !shorthandDraft.fundSourceProject) {
      const ctxProj =
        findReferencedProject('', params.refs ?? [], params.pageContext, projects) ??
        (projects.length === 1 ? projects[0] : null);
      if (ctxProj) shorthandDraft.targetProject = { id: ctxProj.id, name: ctxProj.name };
    }
    if (!shorthandDraft.targetProject && !shorthandDraft.fundSourceProject) {
      // bukan niat pencatatan proyek — biarkan jatuh ke alur biasa di bawah
    } else {
      setPendingLedgerIntent(
        params.sessionId,
        pendingFromDraft(params.sessionId, shorthandDraft, params.orgId, currentUserId),
      );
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
  if (shorthandDraft && shorthandDraft.hasExpenseVerb && shorthandDraft.amount && !shorthandDraft.targetProject) {
    const ctxProj =
      findReferencedProject('', params.refs ?? [], params.pageContext, projects) ??
      (projects.length === 1 ? projects[0] : null);
    if (ctxProj) {
      shorthandDraft.targetProject = { id: ctxProj.id, name: ctxProj.name };
      shorthandDraft.needsReview = true;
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
  const shorthand = parseWaShorthand(trimmed, projectMatcherList);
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

  // 2b. Query terintegrasi Keuangan Bisnis V2 (hutang vendor, anggaran/budgeting, pajak)
  const bizFinReply = await tryRunBizFinanceChatQuery({
    lower,
    orgId: params.orgId,
    demoActive: params.demoActive,
    rawData: params.rawData,
  });
  if (bizFinReply) {
    return bizFinReply;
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

  // 5. Query absensi / kasbon SDM (jangan tangkap catatan upah/biaya tukang bernominal)
  const looksLikeExpenseWithNominal =
    /\b(?:upah|biaya|ongkos|bayaran|beli|belanja|catat|input|masukkan)\b[\s\S]*(?:rp\.?\s*\d|\d+(?:[.,]\d+)?\s*(?:rb|ribu|jt|juta|k)\b|\b(?:ratus|ribu|juta)\s+rupiah\b)/i.test(
      lower,
    );
  if (/\b(absensi|hadir hari ini|kasbon|karyawan|tukang)\b/i.test(lower) && !looksLikeExpenseWithNominal) {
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

  // 6. Query sisa anggaran / total biaya proyek tertentu atau daftar proyek (termasuk via nama Owner / Lokasi; jangan menangkap perintah tulis)
  if (
    !/\b(catat(?:kan)?|tambah(?:kan)?|input|masukkan|masukin|bayar(?:kan)?|hapus)\b/i.test(lower) &&
    ((interpretation.kind === 'bound_command' &&
      (interpretation.intent === 'project_budget_query' ||
        /\b(sisa anggaran|sisa bujet|sisa budget|serapan anggaran|anggaran|anggran|bujet|status proyek|total biaya proyek|biaya proyek|biaya matrial|biaya material|pengeluaran)\b/i.test(lower))) ||
    /\b(sisa anggaran|sisa bujet|sisa budget|serapan anggaran|anggaran proyek|status proyek|total biaya proyek|biaya proyek|overbudget)\b/i.test(lower))
  ) {
    const boundId = interpretation.kind === 'bound_command' ? interpretation.targetEntityId : undefined;
    const explicitProjCandidates = findExplicitMatchingProjects(trimmed, projects);
    if (explicitProjCandidates.length > 1 && !boundId && !refs.some((r) => r.tipe === 'proyek')) {
      return {
        content: `Ditemukan **${explicitProjCandidates.length} proyek** yang cocok dengan sebutan Anda. Pilih proyek yang dimaksud:`,
        blocks: [
          {
            v: 1,
            type: 'pertanyaan_dengan_tombol',
            question: 'Proyek mana yang ingin Anda cek?',
            helperText: 'Ada beberapa proyek dengan nama serupa.',
            options: explicitProjCandidates.slice(0, 5).map((p, idx) => ({
              id: `pick-proj-${p.id}`,
              label: p.client_name ? `${p.name} (${p.client_name})` : p.name,
              prompt: `cek status & anggaran proyek ${p.name}`,
              variant: idx === 0 ? 'primary' : 'secondary',
            })),
          },
        ],
        toolSteps: [`Disambiguasi ${explicitProjCandidates.length} proyek cocok di teks`],
        modelUsed: 'Froyek Data Engine',
        degraded: false,
      };
    }
    const targetProject = findReferencedProject(
      trimmed,
      refs,
      ctx,
      projects,
      boundId
    );
    if (targetProject) {
      const budget = Math.max(0, Number(targetProject.total_budget_planned) || 0);
      const spent = Math.max(0, Number(targetProject.spent_amount) || 0);
      const received = Math.max(0, Number(targetProject.total_received) || 0);
      const remaining = budget - spent;
      const safeName = sanitizeUntrustedData(targetProject.name, 80);
      const isEmptyProj = budget === 0 && spent === 0 && received === 0;
      const summary = isEmptyProj
        ? `Proyek **${safeName}** saat ini masih kosong: anggaran RAP **Rp 0**, biaya terpakai **Rp 0**, sisa anggaran **Rp 0**, pemasukan diterima **Rp 0**, progres **${Math.round(Number(targetProject.progress_percentage) || 0)}%**.`
        : `Proyek **${safeName}**: total anggaran **${formatIdr(budget)}**, total biaya/realisasi terpakai **${formatIdr(spent)}**, sisa anggaran **${formatIdr(remaining)}**, pemasukan **${formatIdr(received)}**, progres **${Math.round(Number(targetProject.progress_percentage) || 0)}%**.`;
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
            subtitle: `Klien/Owner: ${sanitizeUntrustedData(targetProject.client_name || 'Internal', 50)}`,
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
          `Buka proyek ${safeName}`,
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
          proyek: sanitizeUntrustedData(
            p.client_name && p.client_name !== 'Internal' ? `${p.name} (${p.client_name})` : p.name,
            64,
          ),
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
            content: 'Sebutkan nama proyek atau nama owner dengan @ agar lebih spesifik, atau lihat ringkasan anggaran semua proyek di bawah ini:',
          },
          {
            v: 1,
            type: 'tabel',
            title: 'Ringkasan Anggaran Proyek',
            exportFileName: 'anggaran-proyek.csv',
            columns: [
              { key: 'proyek', label: 'Proyek (Owner)' },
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
      const parsedFallback = parseEstimatorChatPrompt(interpretation.subjectText);
      const estPool: EstimatorExistingEstimation[] = (params.rawData.estimations ?? []).map((e) => ({
        id: String(e.id || ''),
        code: e.code ? String(e.code) : null,
        title: e.title ? String(e.title) : null,
        customer_name: e.customer_name ? String(e.customer_name) : null,
        customer_phone: e.customer_phone ? String(e.customer_phone) : null,
        customer_address: e.customer_address ? String(e.customer_address) : null,
        project_id: e.project_id ? String(e.project_id) : null,
        converted_project_id: e.converted_project_id ? String(e.converted_project_id) : null,
        status: e.status ? String(e.status) : null,
      }));
      const projPool: EstimatorProjectCandidate[] = projects.map((p) => ({
        id: p.id,
        name: p.name,
        client_name: p.client_name ?? null,
        location: p.location ?? null,
        status: p.status ?? null,
      }));
      const resolvedFallback = resolveEstimatorTargetProjectAndOwner({
        targetHint: parsedFallback.targetHint,
        rawText: interpretation.subjectText,
        refs,
        pageContext: ctx,
        projects: projPool,
        estimations: estPool,
      });
      const fallbackAmount =
        parsedFallback.totalSelling > 0
          ? parsedFallback.totalSelling
          : (parseIndonesianAmount(interpretation.subjectText) ?? 0);
      const rawTitle = interpretation.subjectText
        .replace(/^buat estimasi penawaran:\s*/i, '')
        .trim();
      const titleClean = sanitizeUntrustedData(
        parsedFallback.items.length > 0 || resolvedFallback.projectName || resolvedFallback.customerName
          ? resolvedFallback.suggestedTitle
          : (rawTitle || 'Draf Estimasi Penawaran Baru'),
        90,
      );
      const actionCard: ChatActionCardBlock = {
        v: 1,
        type: 'kartu_tindakan',
        actionId: `act-est-${Date.now()}`,
        title: `Siapkan draf estimasi: ${titleClean}`,
        summary: 'Membuat draf perhitungan penawaran di menu Estimator agar bisa dicek dan disesuaikan.',
        preview: `Judul: ${titleClean}${resolvedFallback.customerName ? ` | Owner: ${resolvedFallback.customerName}` : ''} | Nilai: ${formatIdr(fallbackAmount)} | Status: Penawaran`,
        agentName: 'Estimator Penawaran',
        reversible: true,
        intentKey: 'create_estimation_draft',
        isNeverAutonomous: false,
        isMoneyAction: false,
        allowAlwaysApprove: false,
        route: '/app/estimator',
        payload: {
          title: titleClean,
          customerName: resolvedFallback.customerName,
          customerPhone: resolvedFallback.customerPhone,
          customerAddress: resolvedFallback.customerAddress,
          projectId: resolvedFallback.projectId,
          projectName: resolvedFallback.projectName,
          items: parsedFallback.items,
          estimatedTotal: fallbackAmount,
          orgId: params.orgId,
        },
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
      const budget = parseIndonesianAmount(interpretation.subjectText) ?? 0;
      const actionCard: ChatActionCardBlock = {
        v: 1,
        type: 'kartu_tindakan',
        actionId: `act-proj-${Date.now()}`,
        title: `Buat proyek baru: ${titleClean}`,
        summary: 'Menambahkan proyek baru ke daftar proyek dengan status berjalan dan bisa dibatalkan lewat Undo.',
        preview: `Nama proyek: ${titleClean} | ${budget > 0 ? `Anggaran awal: ${formatIdr(budget)}` : 'Anggaran belum diisi (Rp 0)'} | Status: Berjalan`,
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
      const parsedAmount = parseIndonesianAmount(trimmed);
      if (targetProject && parsedAmount && parsedAmount > 0) {
        const amount = parsedAmount;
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

  // 8. Mode Demo: teruskan ke Kopilot Cerdas agar pertanyaan bebas tetap dijawab kontekstual
  if (params.demoActive) {
    const demoCopilot = await runMultimodalLlmCopilot({
      sessionId: params.sessionId,
      text: trimmed,
      refs,
      attachments,
      pageContext: ctx,
      rawData: params.rawData,
      orgId: params.orgId,
      demoActive: true,
      readOnlyAiMode: wsState.readOnlyAiMode,
      recentMessages: params.recentMessages,
      lessons: lessonWires,
      onStatus: params.onStatus,
    });
    return {
      content: demoCopilot.content,
      blocks: demoCopilot.blocks,
      toolSteps: demoCopilot.toolSteps,
      modelUsed: demoCopilot.modelUsed,
      degraded: demoCopilot.degraded,
      quickReplies: demoCopilot.quickReplies,
      appControlActions: demoCopilot.appControlActions,
    };
  }

  // 9. Mode Live: blokir tulis bila readOnlyAiMode aktif; pertanyaan baca → Mesin Jawab (H3) → Kopilot LLM Luwes
  if (wsState.readOnlyAiMode && WRITE_COMMAND_RE.test(lower)) {
    return buildReadOnlyBlockedResponse();
  }

  const liveScreen = captureLiveAppSnapshot(ctx.entityName);

  if (!WRITE_COMMAND_RE.test(lower)) {
    const ae = await askAnswerEngine(
      {
        message: trimmed,
        orgId: params.orgId,
        sessionId: params.sessionId,
        page: {
          route: liveScreen.fullUrl || ctx.routeKey,
          domain: ctx.domain,
          entityType: ctx.entityType ?? null,
          entityId: ctx.entityId ?? null,
          entityLabel: ctx.entityName ?? liveScreen.pageHeading ?? null,
        },
        refs: refs.map((r) => ({ tipe: r.tipe, id: r.id, nama: r.nama })),
        historySummary: params.rollingSummary,
        recentHistory: askRecentHistory,
        aiLessons: askAiLessons,
        clarificationAnswered: params.clarificationAnswered,
        readOnly: wsState.readOnlyAiMode,
      },
      (ev) => params.onStatus?.(ev.label),
    );
    if (
      ae.ok &&
      ae.result.trace?.fallbackStage !== 'd_belum_bisa' &&
      ae.result.trace?.fallbackStage !== 'b_klarifikasi' &&
      ae.code !== 'galat_model'
    ) {
      return mapAnswerResultToChatResponse(ae.result, ae.traceId, ae.code);
    }
  }

  // Fallback cerdas & fleksibel: Kopilot Multimodal LLM memahami konteks penuh aplikasi + riwayat percakapan
  const copilotRes = await runMultimodalLlmCopilot({
    sessionId: params.sessionId,
    text: trimmed,
    refs,
    attachments,
    pageContext: ctx,
    rawData: params.rawData,
    orgId: params.orgId,
    demoActive: false,
    readOnlyAiMode: wsState.readOnlyAiMode,
    viewerRole: effectiveViewerRole,
    recentMessages: params.recentMessages,
    lessons: lessonWires,
    onStatus: params.onStatus,
  });
  return {
    content: copilotRes.content,
    blocks: copilotRes.blocks,
    toolSteps: copilotRes.toolSteps,
    modelUsed: copilotRes.modelUsed,
    degraded: copilotRes.degraded,
    quickReplies: copilotRes.quickReplies,
    appControlActions: copilotRes.appControlActions,
    errorMessage: copilotRes.errorMessage,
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

export async function executeApprovedChatActionBlock(params: {
  sessionId: string;
  messageId: string;
  block: ChatActionCardBlock;
  orgId: string;
  demoActive?: boolean;
}): Promise<{ ok: boolean; undoGroupId?: string; resultText: string }> {
  const ws = useChatWorkspaceStore.getState();
  const payload = params.block.payload ?? {};

  if (isTimeMachineActive()) {
    return {
      ok: false,
      resultText:
        'Mode Mesin Waktu (lihat saja) sedang aktif. Keluar dari Mesin Waktu terlebih dahulu sebelum menjalankan perintah.',
    };
  }

  if (ws.readOnlyAiMode) {
    return {
      ok: false,
      resultText: 'Mode baca saja aktif. Matikan dulu di Pengaturan AI untuk menyiapkan atau menjalankan perintah.',
    };
  }

  if (payload.via !== 'planner-agent-run') {
    const isLive = !params.demoActive && Boolean(params.orgId) && params.orgId !== 'demo';
    const intentKey = params.block.intentKey;

    if (intentKey === 'apply_workspace_json_patch') {
      const envelope = payload.envelope as WorkspacePatchEnvelopeInput | undefined;
      if (!envelope || !Array.isArray(envelope.ops)) {
        return { ok: false, resultText: 'Amplop patch Workspace JSON tidak lengkap.' };
      }
      const appState = useAppStore.getState();
      const currentTwin =
        useWorkspaceJsonTwinStore.getState().twin ??
        useWorkspaceJsonTwinStore.getState().syncFromRuntime({
          orgId: params.orgId || 'demo',
          orgName: appState.tenant?.name ?? null,
          viewerRole: appState.user?.role ?? 'owner',
          projects: appState.projects,
          todos: appState.todos,
          transactions: appState.transactions,
        });
      const commitRes = await commitWorkspaceJsonPatch({
        currentTwin,
        envelope,
        orgId: params.orgId,
        userId: appState.user?.id ?? null,
        demoActive: !isLive,
        readOnlyAiMode: ws.readOnlyAiMode,
      });
      if (!commitRes.ok) {
        const failMsg =
          commitRes.errorMessage ||
          'Perubahan ditolak oleh 8-Gate Workspace JSON Firewall demi menjaga keutuhan data.';
        ws.appendAssistantMessage({
          sessionId: params.sessionId,
          agentName: 'Workspace JSON Firewall',
          content: failMsg,
          blocks: [{ v: 1, type: 'teks', content: failMsg }],
          modelUsed: 'Froyek 8-Gate Firewall',
        });
        return { ok: false, resultText: failMsg };
      }

      ws.updateBlockStatus(
        params.sessionId,
        params.messageId,
        (b) => b.type === 'kartu_tindakan' && b.actionId === params.block.actionId,
        (b): ChatRichBlock => (b.type === 'kartu_tindakan' ? { ...b, status: 'selesai' } : b),
      );
      const summaryLines = commitRes.appliedSummaries.join(' · ');
      const revTransition = `Revisi ${envelope.baseRev} → ${commitRes.newRev || envelope.baseRev}`;
      const resultBlocks: ChatRichBlock[] = [
        {
          v: 1,
          type: 'hasil_dengan_undo',
          title: params.block.title,
          summary: `${summaryLines} (${revTransition}).`,
          undoGroupId: commitRes.undoGroupId || `ws-undo-${Date.now()}`,
          undoLabel: 'Urungkan',
          undone: false,
        },
      ];
      if (params.block.route) {
        resultBlocks.push({
          v: 1,
          type: 'tautan_halaman',
          label: 'Buka Halaman Terkait',
          route: params.block.route,
          description: revTransition,
        });
      }
      ws.appendAssistantMessage({
        sessionId: params.sessionId,
        agentName: 'Workspace JSON Firewall',
        content: `${summaryLines} (${revTransition}).`,
        blocks: resultBlocks,
        modelUsed: 'Froyek Workspace JSON Compiler',
      });
      return {
        ok: true,
        undoGroupId: commitRes.undoGroupId,
        resultText: `${summaryLines} (${revTransition}).`,
      };
    }

    // Kait otomatis ke sistem Backup Fase I sebelum menjalankan kartu tindakan
    const safetyBackup = await ensurePreWriteSafetyBackup({
      orgId: params.orgId,
      demoActive: !isLive,
      reason: `chat_action:${intentKey}`,
    });

    if (
      isLive &&
      (intentKey === 'append_estimation_items' ||
        intentKey === 'update_estimation_items' ||
        intentKey === 'create_estimation_draft' ||
        intentKey === 'update_project_progress' ||
        intentKey === 'create_todo')
    ) {
      const userId = useAppStore.getState().user?.id ?? null;
      const undoGroupId = `undo-act-${Date.now()}`;
      const registerLiveReversible = (
        entityType: string,
        beforeState: Record<string, unknown>,
        afterState: Record<string, unknown>,
      ) => {
        if (!userId) return;
        void supabase
          .from('planner_reversible_actions')
          .insert({
            org_id: params.orgId,
            actor_id: userId,
            action_type: intentKey,
            entity_type: entityType,
            entity_id: undoGroupId,
            before_state: {
              ...beforeState,
              safetySnapshotId: safetyBackup.snapshotId,
            },
            after_state: afterState,
            status: 'active',
          })
          .then(() => {});
      };
      try {
        if (intentKey === 'append_estimation_items') {
          const estId = String(payload.estimationId || '');
          const newItems = Array.isArray(payload.items) ? (payload.items as EstimationItemDraft[]) : [];
          if (!estId || newItems.length === 0) {
            return { ok: false, resultText: 'Data Estimator tujuan atau item tambahan tidak lengkap.' };
          }
          const { updated, previousItems, addedCount } = await appendItemsToEstimation(estId, newItems);
          useWorkspaceJsonTwinStore.getState().registerHydratedEstimation(updated);
          saveUndoEntry({
            undoGroupId,
            orgId: params.orgId,
            kind: 'append_estimation_items',
            createdAt: new Date().toISOString(),
            undone: false,
            targetEstimationId: updated.id,
            previousEstimationItems: previousItems,
            safetySnapshotId: safetyBackup.snapshotId,
            actionSummary: `+${addedCount} item ke Estimator ${updated.title}`,
          });
          registerLiveReversible(
            'planner_estimations',
            { kind: 'append_estimation_items', targetEstimationId: updated.id, previousEstimationItems: previousItems },
            { addedCount, totalSelling: updated.total_selling_price },
          );
          ws.updateBlockStatus(
            params.sessionId,
            params.messageId,
            (b) => b.type === 'kartu_tindakan' && b.actionId === params.block.actionId,
            (b): ChatRichBlock => (b.type === 'kartu_tindakan' ? { ...b, status: 'selesai' } : b),
          );
          const totalItemsNow = updated.items?.length ?? previousItems.length + addedCount;
          const totalSellingNow = Number(updated.total_selling_price || 0);
          ws.appendAssistantMessage({
            sessionId: params.sessionId,
            agentName: 'Estimator Penawaran',
            content: `${addedCount} item berhasil ditambahkan ke Estimator "${updated.title}" (${updated.code}).`,
            blocks: [
              {
                v: 1,
                type: 'hasil_dengan_undo',
                title: `+${addedCount} item masuk ke Estimator "${updated.title}" (${updated.code})`,
                summary: `Sekarang berisi ${totalItemsNow} item pekerjaan · Total penawaran ${formatIdr(totalSellingNow)}.`,
                undoGroupId,
                undoLabel: 'Urungkan',
                undone: false,
              },
              {
                v: 1,
                type: 'tautan_halaman',
                label: `Buka Estimator (${updated.code})`,
                route: `/app/estimator/${updated.id}`,
                description: `Lihat ${addedCount} item yang baru ditambahkan di Estimator.`,
              },
            ],
            modelUsed: 'Froyek Estimator Sync',
          });
          return {
            ok: true,
            undoGroupId,
            resultText: `${addedCount} item berhasil dimasukkan ke Estimator "${updated.title}" (${updated.code}).`,
          };
        }

        if (intentKey === 'update_estimation_items') {
          const estId = String(payload.estimationId || '');
          const nextItems = Array.isArray(payload.nextItems) ? (payload.nextItems as EstimationItemDraft[]) : null;
          if (!estId || !nextItems) {
            return { ok: false, resultText: 'Data perubahan item Estimator tidak lengkap.' };
          }
          const current = await loadEstimation(estId);
          if (!current) return { ok: false, resultText: 'Estimator tidak ditemukan.' };
          const formDraft = await estimationToFormDraft(current);
          const previousItems = formDraft.items.map((it) => ({ ...it }));
          const updated = await updateEstimation(estId, { ...formDraft, items: nextItems });
          useWorkspaceJsonTwinStore.getState().registerHydratedEstimation(updated);
          saveUndoEntry({
            undoGroupId,
            orgId: params.orgId,
            kind: 'update_estimation_items',
            createdAt: new Date().toISOString(),
            undone: false,
            targetEstimationId: updated.id,
            previousEstimationItems: previousItems,
            safetySnapshotId: safetyBackup.snapshotId,
            actionSummary: `Perbarui item Estimator ${updated.title}`,
          });
          registerLiveReversible(
            'planner_estimations',
            { kind: 'update_estimation_items', targetEstimationId: updated.id, previousEstimationItems: previousItems },
            { itemCount: nextItems.length, totalSelling: updated.total_selling_price },
          );
          ws.updateBlockStatus(
            params.sessionId,
            params.messageId,
            (b) => b.type === 'kartu_tindakan' && b.actionId === params.block.actionId,
            (b): ChatRichBlock => (b.type === 'kartu_tindakan' ? { ...b, status: 'selesai' } : b),
          );
          ws.appendAssistantMessage({
            sessionId: params.sessionId,
            agentName: 'Estimator Penawaran',
            content: `Estimator "${updated.title}" (${updated.code}) diperbarui · Total ${formatIdr(Number(updated.total_selling_price || 0))}.`,
            blocks: [
              {
                v: 1,
                type: 'hasil_dengan_undo',
                title: `Estimator "${updated.title}" (${updated.code}) diperbarui`,
                summary: `Total terbaru: ${formatIdr(Number(updated.total_selling_price || 0))} (${updated.items?.length ?? nextItems.length} item).`,
                undoGroupId,
                undoLabel: 'Urungkan',
                undone: false,
              },
              {
                v: 1,
                type: 'tautan_halaman',
                label: `Buka Estimator (${updated.code})`,
                route: `/app/estimator/${updated.id}`,
              },
            ],
            modelUsed: 'Froyek Estimator Sync',
          });
          return {
            ok: true,
            undoGroupId,
            resultText: `Estimator "${updated.title}" berhasil diperbarui.`,
          };
        }

        if (intentKey === 'create_estimation_draft') {
          const title = String(payload.title || params.block.title);
          if (!userId) {
            return {
              ok: false,
              resultText: 'Sesi pengguna tidak ditemukan untuk menyimpan estimasi ke database.',
            };
          }
          const estCode = await generateEstimationCode(params.orgId);
          const estDraft = newEstimationDraft(estCode);
          estDraft.title = title;
          estDraft.customer_name = payload.customerName ? String(payload.customerName) : '';
          estDraft.customer_phone = payload.customerPhone ? String(payload.customerPhone) : '';
          estDraft.customer_address = payload.customerAddress ? String(payload.customerAddress) : '';
          estDraft.project_id = payload.projectId ? String(payload.projectId) : null;
          estDraft.margin_pct = 0;
          estDraft.status = 'penawaran';
          estDraft.items = Array.isArray(payload.items) ? (payload.items as EstimationItemDraft[]) : [];
          const createdEst = await createEstimation(params.orgId, userId, estDraft);
          useWorkspaceJsonTwinStore.getState().registerHydratedEstimation(createdEst);
          saveUndoEntry({
            undoGroupId,
            orgId: params.orgId,
            kind: 'create_estimation',
            createdAt: new Date().toISOString(),
            undone: false,
            addedEstimationId: createdEst.id,
            remoteEstimationId: createdEst.id,
            safetySnapshotId: safetyBackup.snapshotId,
            actionSummary: `Buat Estimator baru ${createdEst.title}`,
          });
          registerLiveReversible(
            'planner_estimations',
            { kind: 'create_estimation', remoteEstimationId: createdEst.id },
            { estimationId: createdEst.id, code: createdEst.code },
          );
          ws.updateBlockStatus(
            params.sessionId,
            params.messageId,
            (b) => b.type === 'kartu_tindakan' && b.actionId === params.block.actionId,
            (b): ChatRichBlock => (b.type === 'kartu_tindakan' ? { ...b, status: 'selesai' } : b),
          );
          const createdRoute = `/app/estimator/${createdEst.id}`;
          ws.appendAssistantMessage({
            sessionId: params.sessionId,
            agentName: 'Estimator Penawaran',
            content: `Daftar Estimator baru "${createdEst.title}" (${createdEst.code}) sudah tersimpan di database.`,
            blocks: [
              {
                v: 1,
                type: 'hasil_dengan_undo',
                title: `Daftar Estimator "${createdEst.title}" (${createdEst.code}) tersimpan`,
                summary: `${createdEst.items?.length ?? estDraft.items.length} item · Total ${formatIdr(Number(createdEst.total_selling_price || payload.estimatedTotal || 0))}`,
                undoGroupId,
                undoLabel: 'Urungkan',
                undone: false,
              },
              {
                v: 1,
                type: 'tautan_halaman',
                label: `Buka di Estimator (${createdEst.code})`,
                route: createdRoute,
                description: `${createdEst.items?.length ?? estDraft.items.length} item · Total ${formatIdr(Number(createdEst.total_selling_price || payload.estimatedTotal || 0))}`,
              },
            ],
            modelUsed: 'Froyek Estimator Sync',
          });
          return {
            ok: true,
            undoGroupId,
            resultText: `Daftar Estimator "${createdEst.title}" (${createdEst.code}) berhasil dibuat di database.`,
          };
        }

        if (intentKey === 'update_project_progress') {
          const projectId = String(payload.projectId || '');
          const nextProg = Math.min(100, Math.max(0, Math.round(Number(payload.progress) || 0)));
          const oldProg = Math.round(Number(payload.oldProgress) || 0);
          if (!projectId) return { ok: false, resultText: 'Proyek tujuan tidak ditemukan.' };
          const { error: upErr } = await supabase
            .from('planner_projects')
            .update({ progress_pct: nextProg, updated_at: new Date().toISOString() })
            .eq('id', projectId)
            .eq('org_id', params.orgId);
          if (upErr) throw new Error(upErr.message);
          useAppStore.getState().updateProject(projectId, { progress_percentage: nextProg });
          saveUndoEntry({
            undoGroupId,
            orgId: params.orgId,
            kind: 'update_project_progress',
            createdAt: new Date().toISOString(),
            undone: false,
            targetProjectIdForProgress: projectId,
            previousProjectProgress: oldProg,
            safetySnapshotId: safetyBackup.snapshotId,
            actionSummary: `Update progres proyek ${oldProg}% -> ${nextProg}%`,
          });
          registerLiveReversible(
            'planner_projects',
            { kind: 'update_project_progress', targetProjectIdForProgress: projectId, previousProjectProgress: oldProg },
            { progress_pct: nextProg },
          );
          markActionCardDone(
            params.sessionId,
            params.messageId,
            params.block.actionId,
            undoGroupId,
            `Progres proyek diperbarui menjadi ${nextProg}%`,
            `Sebelumnya ${oldProg}% → sekarang ${nextProg}%.`,
          );
          return { ok: true, undoGroupId, resultText: `Progres proyek diperbarui menjadi ${nextProg}%.` };
        }

        if (intentKey === 'create_todo') {
          const title = String(payload.title || params.block.title);
          const { data: createdTodo, error: todoErr } = await supabase
            .from('planner_todos')
            .insert({
              org_id: params.orgId,
              title,
              project_id: payload.projectId ? String(payload.projectId) : null,
              status: 'pending',
              priority: 'medium',
              created_by: userId,
            })
            .select('id')
            .single();
          if (todoErr) throw new Error(todoErr.message);
          const todoId = String(createdTodo.id);
          useAppStore.getState().addTodo({
            id: todoId,
            title,
            status: 'pending',
            priority: 'medium',
            created_at: new Date().toISOString(),
          });
          saveUndoEntry({
            undoGroupId,
            orgId: params.orgId,
            kind: 'create_todo',
            createdAt: new Date().toISOString(),
            undone: false,
            addedTodoId: todoId,
            remoteTodoId: todoId,
            safetySnapshotId: safetyBackup.snapshotId,
            actionSummary: `Tambah tugas "${title}"`,
          });
          registerLiveReversible(
            'planner_todos',
            { kind: 'create_todo', remoteTodoId: todoId },
            { todoId, title },
          );
          markActionCardDone(
            params.sessionId,
            params.messageId,
            params.block.actionId,
            undoGroupId,
            `Tugas "${title}" ditambahkan`,
            'Tugas tersimpan dan bisa dibatalkan lewat tombol Urungkan.',
          );
          return { ok: true, undoGroupId, resultText: `Tugas "${title}" berhasil dibuat.` };
        }
      } catch (dbErr) {
        const errMsg = dbErr instanceof Error ? dbErr.message : 'Gagal menyimpan perubahan ke database.';
        reportAiIncident({
          orgId: params.orgId,
          sessionId: params.sessionId,
          messageId: params.messageId,
          kind: 'gagal_eksekusi',
          severity: 'error',
          errorCode: 'ACTION_CARD_DB_ERROR',
          title: `Gagal menjalankan "${params.block.title}"`,
          detail: errMsg,
          targetPaths: [params.block.route || intentKey],
          safetySnapshotId: safetyBackup.snapshotId,
          recoveryStatus: 'perlu_ditinjau',
        });
        ws.appendAssistantMessage({
          sessionId: params.sessionId,
          agentName: params.block.agentName || 'Asisten Froyek',
          content: `Gagal menyimpan perubahan ke database: ${errMsg}`,
          blocks: [{ v: 1, type: 'teks', content: `Gagal menyimpan perubahan ke database: ${errMsg}` }],
          modelUsed: 'Froyek Database Sync',
        });
        return { ok: false, resultText: errMsg };
      }
    }

    const localRes = approveChatActionBlock(params);
    if (!localRes.ok || !localRes.undoGroupId) return localRes;

    if (isLive) {
      const undoEntry = readUndoEntry(localRes.undoGroupId);
      const userId = useAppStore.getState().user?.id ?? null;

      try {
        if (params.block.intentKey === 'create_project_draft') {
          const name = String(payload.name || params.block.title);
          const budget = Number(payload.budget) || 0;
          const nowIso = new Date().toISOString();
          const { data: createdProj } = await supabase
            .from('planner_projects')
            .insert({
              org_id: params.orgId,
              name,
              client_name: 'Klien Draf Chat',
              status: 'active',
              total_budget: budget,
              total_spent: 0,
              total_received: 0,
              planned_start: nowIso.slice(0, 10),
              planned_end: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10),
              created_by: userId,
            })
            .select('id')
            .maybeSingle();
          if (createdProj?.id && undoEntry) {
            saveUndoEntry({ ...undoEntry, remoteProjectId: String(createdProj.id) });
          }
        } else if (params.block.intentKey === 'record_expense') {
          const projectId = String(payload.projectId || '');
          const amount = Number(payload.amount) || 0;
          const desc = String(payload.description || params.block.title);
          const fundSource = String(payload.fundSource || '').trim();
          const fullDesc = `${desc}${fundSource ? ` [dana: ${fundSource}]` : ''}`.slice(0, 240);
          const isIncome = String(payload.direction || 'out') === 'in';
          if (projectId && amount > 0) {
            if (isIncome) {
              const inc = await createProjectIncome({
                project_id: projectId,
                date: new Date().toISOString().slice(0, 10),
                amount,
                category: 'other',
                description: fullDesc,
                status: 'received',
                recorded_by: userId || 'system',
              });
              if (inc?.income?.id && undoEntry) {
                saveUndoEntry({
                  ...undoEntry,
                  remoteIncomeId: inc.income.id,
                  remoteIncomeProjectId: projectId,
                });
              }
            } else {
              const cr = await createCostRealization({
                project_id: projectId,
                rap_item_id: null,
                date: new Date().toISOString().slice(0, 10),
                description: fullDesc,
                quantity: 1,
                unit_price: amount,
                total_amount: amount,
                payment_method: 'cash',
                status: 'recorded',
                recorded_by: userId || 'system',
              });
              if (cr?.id && undoEntry) {
                saveUndoEntry({
                  ...undoEntry,
                  remoteCostRealizationId: cr.id,
                  remoteCostProjectId: projectId,
                });
              }
            }
          }
        } else if (params.block.intentKey === 'record_expense_batch') {
          const rawItems = Array.isArray(payload.items) ? (payload.items as Record<string, unknown>[]) : [];
          const remoteRows: { costId?: string; incomeId?: string; projectId: string }[] = [];
          for (const it of rawItems) {
            const projectId = String(it.projectId || '');
            const amount = Math.round(Number(it.amount) || 0);
            if (!projectId || amount <= 0) continue;
            const fundSource = String(it.fundSource || '').trim();
            const rowDesc = `${String(it.description || 'Realisasi WhatsApp')}${
              fundSource ? ` [dana: ${fundSource}]` : ''
            }`.slice(0, 240);
            const rowDate = String(it.date || new Date().toISOString().slice(0, 10));
            const rowIsIncome = String(it.direction || 'out') === 'in';
            if (rowIsIncome) {
              const inc = await createProjectIncome({
                project_id: projectId,
                date: rowDate,
                amount,
                category: 'other',
                description: rowDesc,
                status: 'received',
                recorded_by: userId || 'system',
              });
              if (inc?.income?.id) remoteRows.push({ incomeId: inc.income.id, projectId });
            } else {
              const cr = await createCostRealization({
                project_id: projectId,
                rap_item_id: null,
                date: rowDate,
                description: rowDesc,
                quantity: 1,
                unit_price: amount,
                total_amount: amount,
                payment_method: 'cash',
                status: 'recorded',
                recorded_by: userId || 'system',
              });
              if (cr?.id) remoteRows.push({ costId: cr.id, projectId });
            }
          }
          if (remoteRows.length > 0 && undoEntry) {
            saveUndoEntry({ ...undoEntry, remoteBatchRows: remoteRows });
          }
        }
      } catch {
        // Fallback aman ke state lokal
      }
    }

    return localRes;
  }

  // Hormati ketergantungan berurutan (dependsOn) untuk perintah majemuk H5
  const dependsOn = typeof payload.dependsOn === 'string' ? payload.dependsOn : null;
  if (dependsOn) {
    const msgs = ws.messagesBySession[params.sessionId] ?? [];
    const msg = msgs.find((m) => m.id === params.messageId);
    const depCard = msg?.blocks?.find(
      (b): b is ChatActionCardBlock => b.type === 'kartu_tindakan' && b.actionId === dependsOn,
    );
    if (depCard && depCard.status !== 'selesai') {
      return {
        ok: false,
        resultText: 'Jalankan langkah sebelumnya terlebih dulu sebelum menyetujui langkah ini.',
      };
    }
  }

  const commandText = sanitizeUntrustedData(String(payload.text || params.block.summary || ''), 500);
  const res = await sendAgentChatMessage({
    text: commandText,
    mode: 'execute',
    sessionId: params.sessionId,
  });

  if (!res.ok) {
    return {
      ok: false,
      resultText: res.explanation || 'Perintah belum berhasil disiapkan oleh server.',
    };
  }

  ws.updateBlockStatus(
    params.sessionId,
    params.messageId,
    (b) => b.type === 'kartu_tindakan' && b.actionId === params.block.actionId,
    (b): ChatRichBlock => (b.type === 'kartu_tindakan' ? { ...b, status: 'selesai' } : b),
  );
  ws.appendAssistantMessage({
    sessionId: params.sessionId,
    agentName: params.block.agentName || 'Asisten Froyek',
    content: res.explanation || `${params.block.title} diproses lewat antrean persetujuan.`,
    modelUsed: res.modelUsed || 'OpenRouter',
    degraded: res.degraded,
  });

  return {
    ok: true,
    resultText: res.explanation || `${params.block.title} diproses.`,
  };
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
  if (isTimeMachineActive()) {
    return {
      ok: false,
      resultText:
        'Mode Mesin Waktu (lihat saja) sedang aktif. Keluar dari Mesin Waktu terlebih dahulu sebelum menyimpan perubahan.',
    };
  }
  if (ws.readOnlyAiMode) {
    return {
      ok: false,
      resultText: 'Mode baca saja aktif. Matikan dulu di Pengaturan AI untuk menyimpan perubahan.',
    };
  }

  const app = useAppStore.getState();
  const undoGroupId = `undo-act-${Date.now()}`;
  const payload = params.block.payload ?? {};

  if (params.block.intentKey === 'append_estimation_items') {
    const title = String(payload.title || 'Estimator');
    const newItems = Array.isArray(payload.items) ? (payload.items as EstimationItemDraft[]) : [];
    const itemCount = newItems.length;
    const estTotal = Number(payload.estimatedTotal) || 0;
    const targetEstId = String(payload.estimationId || '');
    let previousDemoItems: EstimationItemDraft[] | undefined;
    if (targetEstId && newItems.length > 0) {
      const twinInput = useWorkspaceJsonTwinStore.getState().lastBuildInput;
      const foundEst = twinInput?.estimations?.find((e) => e.id === targetEstId);
      if (foundEst && Array.isArray(foundEst.items)) {
        previousDemoItems = foundEst.items.map((it, idx) => ({
          id: it.id ?? undefined,
          name: it.name,
          category: ((it.category as EstimationItemDraft['category']) || 'material'),
          unit: it.unit || 'ls',
          qty: Number(it.qty ?? it.quantity ?? 1),
          hpp_per_unit: Number(it.hpp_per_unit ?? it.hpp_unit ?? 0),
          margin_pct: Number(it.margin_pct ?? 20),
          selling_price_per_unit: Number(it.selling_price_per_unit ?? it.selling_unit ?? 0),
          item_discount_pct: 0,
          item_discount_amount: 0,
          is_bonus: false,
          included: true,
          total_hpp: Number(it.total_hpp ?? 0),
          total_selling: Number(it.total_selling ?? 0),
          total_profit: Math.max(0, Number(it.total_selling ?? 0) - Number(it.total_hpp ?? 0)),
          sort_order: idx,
          notes: it.notes || '',
        }));
      }
      useWorkspaceJsonTwinStore.getState().mutateCurrentInput((prev) => ({
        ...prev,
        estimations: (prev.estimations ?? []).map((e) =>
          e.id === targetEstId
            ? {
                ...e,
                items: [...(e.items ?? []), ...newItems],
                total_selling_price: Number(e.total_selling_price || 0) + estTotal,
              }
            : e,
        ),
      }));
    }
    saveUndoEntry({
      undoGroupId,
      orgId: params.orgId,
      kind: 'append_estimation_items',
      createdAt: new Date().toISOString(),
      undone: false,
      targetEstimationId: targetEstId,
      previousEstimationItems: previousDemoItems,
      actionSummary: `+${itemCount} item ke "${title}"`,
    });
    markActionCardDone(
      params.sessionId,
      params.messageId,
      params.block.actionId,
      undoGroupId,
      `+${itemCount} item ditambahkan ke "${title}"`,
      `Tambahan senilai ${formatIdr(estTotal)} dimasukkan ke Estimator yang sudah ada (simulasi demo).`,
    );
    return { ok: true, undoGroupId, resultText: `${itemCount} item ditambahkan ke "${title}".` };
  }

  if (params.block.intentKey === 'update_estimation_items') {
    const title = String(payload.title || 'Estimator');
    const newTotal = Number(payload.newTotal) || 0;
    const targetEstId = String(payload.estimationId || '');
    const nextItems = Array.isArray(payload.nextItems) ? (payload.nextItems as EstimationItemDraft[]) : null;
    let previousDemoItems: EstimationItemDraft[] | undefined;
    if (targetEstId && nextItems) {
      const twinInput = useWorkspaceJsonTwinStore.getState().lastBuildInput;
      const foundEst = twinInput?.estimations?.find((e) => e.id === targetEstId);
      if (foundEst && Array.isArray(foundEst.items)) {
        previousDemoItems = foundEst.items.map((it, idx) => ({
          id: it.id ?? undefined,
          name: it.name,
          category: ((it.category as EstimationItemDraft['category']) || 'material'),
          unit: it.unit || 'ls',
          qty: Number(it.qty ?? it.quantity ?? 1),
          hpp_per_unit: Number(it.hpp_per_unit ?? it.hpp_unit ?? 0),
          margin_pct: Number(it.margin_pct ?? 20),
          selling_price_per_unit: Number(it.selling_price_per_unit ?? it.selling_unit ?? 0),
          item_discount_pct: 0,
          item_discount_amount: 0,
          is_bonus: false,
          included: true,
          total_hpp: Number(it.total_hpp ?? 0),
          total_selling: Number(it.total_selling ?? 0),
          total_profit: Math.max(0, Number(it.total_selling ?? 0) - Number(it.total_hpp ?? 0)),
          sort_order: idx,
          notes: it.notes || '',
        }));
      }
      useWorkspaceJsonTwinStore.getState().mutateCurrentInput((prev) => ({
        ...prev,
        estimations: (prev.estimations ?? []).map((e) =>
          e.id === targetEstId
            ? {
                ...e,
                items: nextItems,
                total_selling_price: newTotal,
              }
            : e,
        ),
      }));
    }
    saveUndoEntry({
      undoGroupId,
      orgId: params.orgId,
      kind: 'update_estimation_items',
      createdAt: new Date().toISOString(),
      undone: false,
      targetEstimationId: targetEstId,
      previousEstimationItems: previousDemoItems,
      actionSummary: `Perbarui Estimator "${title}"`,
    });
    markActionCardDone(
      params.sessionId,
      params.messageId,
      params.block.actionId,
      undoGroupId,
      `Estimator "${title}" diperbarui`,
      `Total penawaran terbaru: ${formatIdr(newTotal)} (simulasi demo).`,
    );
    return { ok: true, undoGroupId, resultText: `Estimator "${title}" diperbarui.` };
  }

  if (params.block.intentKey === 'update_project_progress') {
    const projectId = String(payload.projectId || '');
    const nextProg = Math.min(100, Math.max(0, Math.round(Number(payload.progress) || 0)));
    const oldProg = Math.round(Number(payload.oldProgress) || 0);
    if (projectId) {
      app.updateProject(projectId, { progress_percentage: nextProg });
    }
    saveUndoEntry({
      undoGroupId,
      orgId: params.orgId,
      kind: 'update_project_progress',
      createdAt: new Date().toISOString(),
      undone: false,
      targetProjectIdForProgress: projectId,
      previousProjectProgress: oldProg,
    });
    markActionCardDone(
      params.sessionId,
      params.messageId,
      params.block.actionId,
      undoGroupId,
      `Progres proyek diperbarui ke ${nextProg}%`,
      `Sebelumnya ${oldProg}% → sekarang ${nextProg}%.`,
    );
    return { ok: true, undoGroupId, resultText: `Progres diperbarui ke ${nextProg}%.` };
  }

  if (params.block.intentKey === 'create_project_draft') {
    const newId = `proj-chat-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const name = String(payload.name || params.block.title);
    const budget = Number(payload.budget) || 0;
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
    const parsedTotal = Number(payload.estimatedTotal);
    const estimatedTotal = Number.isFinite(parsedTotal) && parsedTotal >= 0 ? parsedTotal : 0;
    const itemCount = Array.isArray(payload.items) ? payload.items.length : 0;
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
    markActionCardDone(
      params.sessionId,
      params.messageId,
      params.block.actionId,
      undoGroupId,
      `Draf estimasi "${title}" disiapkan`,
      `${itemCount > 0 ? `${itemCount} item · ` : ''}Total ${formatIdr(estimatedTotal)} tersedia di menu Estimator.`,
    );
    return { ok: true, undoGroupId, resultText: `Draf estimasi "${title}" disiapkan.` };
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
    } else if (existingProject && isIncome) {
      app.updateProject(existingProject.id, {
        total_received: (Number(existingProject.total_received) || 0) + amount,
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
    const spentDeltaByProject = new Map<string, number>();
    const receivedDeltaByProject = new Map<string, number>();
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
      const deltaTarget = isIncome ? receivedDeltaByProject : spentDeltaByProject;
      deltaTarget.set(projectId, (deltaTarget.get(projectId) ?? 0) + amount);
    });
    for (const [pid, sum] of spentDeltaByProject) {
      const p = app.projects.find((x) => x.id === pid);
      if (p) {
        app.updateProject(pid, { spent_amount: (Number(p.spent_amount) || 0) + sum });
      }
    }
    for (const [pid, sum] of receivedDeltaByProject) {
      const p = app.projects.find((x) => x.id === pid);
      if (p) {
        app.updateProject(pid, { total_received: (Number(p.total_received) || 0) + sum });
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

  if (isTimeMachineActive()) {
    return {
      ok: false,
      note: 'Mode Mesin Waktu (lihat saja) sedang aktif. Keluar dari Mesin Waktu terlebih dahulu.',
    };
  }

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
  if (isTimeMachineActive()) {
    return {
      ok: false,
      note: 'Mode Mesin Waktu (lihat saja) sedang aktif. Keluar dari Mesin Waktu terlebih dahulu sebelum membatalkan tindakan.',
    };
  }
  const ws = useChatWorkspaceStore.getState();

  if (hasWorkspacePatchUndoRecord(params.undoGroupId)) {
    void undoWorkspaceJsonPatch(params.undoGroupId);
    ws.updateBlockStatus(
      params.sessionId,
      params.messageId,
      (b) => b.type === 'hasil_dengan_undo' && b.undoGroupId === params.undoGroupId,
      (b) => ({ ...b, undone: true }),
    );
    ws.appendAssistantMessage({
      sessionId: params.sessionId,
      agentName: 'Workspace JSON Firewall',
      content: 'Perubahan Workspace JSON telah dibatalkan (Undo) dan revisi data dikembalikan ke kondisi semula.',
      blocks: [
        {
          v: 1,
          type: 'teks',
          content: 'Perubahan Workspace JSON sudah dibatalkan (Undo) dan revisi data dikembalikan seperti semula.',
        },
      ],
      modelUsed: 'Froyek Undo Aman',
    });
    return { ok: true, note: 'Perubahan Workspace JSON berhasil dibatalkan.' };
  }

  const entry = readUndoEntry(params.undoGroupId);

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
    if (entry.remoteProjectId && params.orgId && params.orgId !== 'demo') {
      void supabase
        .from('planner_projects')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', entry.remoteProjectId)
        .eq('org_id', params.orgId);
    }
  } else if (
    (entry.kind === 'append_estimation_items' || entry.kind === 'update_estimation_items') &&
    entry.targetEstimationId
  ) {
    if (entry.previousEstimationItems) {
      if (params.orgId && params.orgId !== 'demo') {
        void restoreEstimationItemsSnapshot(entry.targetEstimationId, entry.previousEstimationItems).then(
          (restored) => {
            if (restored) useWorkspaceJsonTwinStore.getState().registerHydratedEstimation(restored);
          },
        );
      } else {
        const prevItems = entry.previousEstimationItems;
        const prevTotal = prevItems.reduce((s, it) => s + Math.round(Number(it.total_selling) || 0), 0);
        useWorkspaceJsonTwinStore.getState().mutateCurrentInput((prev) => ({
          ...prev,
          estimations: (prev.estimations ?? []).map((e) =>
            e.id === entry.targetEstimationId
              ? { ...e, items: prevItems, total_selling_price: prevTotal }
              : e,
          ),
        }));
      }
    }
  } else if (entry.kind === 'update_project_progress' && entry.targetProjectIdForProgress) {
    const prevProg = Number(entry.previousProjectProgress ?? 0);
    app.updateProject(entry.targetProjectIdForProgress, { progress_percentage: prevProg });
    if (params.orgId && params.orgId !== 'demo') {
      void supabase
        .from('planner_projects')
        .update({ progress_pct: prevProg, updated_at: new Date().toISOString() })
        .eq('id', entry.targetProjectIdForProgress)
        .eq('org_id', params.orgId);
    }
  } else if (entry.kind === 'create_todo') {
    if (entry.addedTodoId) {
      useAppStore.setState((s) => ({
        todos: s.todos.filter((t) => t.id !== entry.addedTodoId),
      }));
    }
    if (entry.remoteTodoId && params.orgId && params.orgId !== 'demo') {
      void supabase
        .from('planner_todos')
        .update({ status: 'cancelled', updated_at: new Date().toISOString() })
        .eq('id', entry.remoteTodoId)
        .eq('org_id', params.orgId);
    }
  } else if (entry.kind === 'create_estimation' && entry.addedEstimationId) {
    removeChatDraftEstimation(params.orgId, entry.addedEstimationId);
    if (entry.remoteEstimationId && params.orgId && params.orgId !== 'demo') {
      void deleteEstimation(entry.remoteEstimationId, useAppStore.getState().user?.id);
    }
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
      app.updateProject(snap.id, {
        spent_amount: snap.spent_amount,
        total_received: snap.total_received,
      });
    }
    if (entry.remoteCostRealizationId && entry.remoteCostProjectId && params.orgId && params.orgId !== 'demo') {
      void deleteCostRealization(entry.remoteCostRealizationId, entry.remoteCostProjectId);
    }
    if (entry.remoteIncomeId && entry.remoteIncomeProjectId && params.orgId && params.orgId !== 'demo') {
      void deleteProjectIncome(entry.remoteIncomeId, entry.remoteIncomeProjectId);
    }
    if (entry.remoteBatchRows?.length && params.orgId && params.orgId !== 'demo') {
      for (const row of entry.remoteBatchRows) {
        if (row.costId) void deleteCostRealization(row.costId, row.projectId);
        else if (row.incomeId) void deleteProjectIncome(row.incomeId, row.projectId);
      }
    }
  }

  saveUndoEntry({ ...entry, undone: true });

  if (params.orgId && params.orgId !== 'demo') {
    void supabase
      .from('planner_reversible_actions')
      .update({
        status: 'undone',
        undone_at: new Date().toISOString(),
        undone_by: useAppStore.getState().user?.id ?? null,
      })
      .eq('org_id', params.orgId)
      .eq('entity_id', params.undoGroupId)
      .then(() => {});
  }

  const matchedExisting = markAiIncidentRecovered({
    undoGroupId: params.undoGroupId,
    status: 'sudah_di_undo',
    note: 'Dibatalkan lewat tombol Urungkan di Chat.',
  });
  if (matchedExisting === 0) {
    reportAiIncident({
      orgId: params.orgId,
      sessionId: params.sessionId,
      messageId: params.messageId,
      kind: 'salah_pekerjaan',
      errorCode: 'UNDO_TRIGGERED_BY_USER',
      title: `Pengguna membatalkan (Undo) tindakan AI (${entry.kind})`,
      detail: entry.actionSummary || `Undo ${entry.kind} (${params.undoGroupId})`,
      undoGroupId: params.undoGroupId,
      safetySnapshotId: entry.safetySnapshotId ?? null,
      recoveryStatus: 'sudah_di_undo',
    });
  }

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

/**
 * Versi async terverifikasi penuh dari `undoFixGroup`:
 * menunggu pemulihan DB nyata (termasuk fallback lintas perangkat via `planner_reversible_actions`),
 * memperbarui state aplikasi + Workspace JSON Twin, dan melaporkan error ke Super Admin bila gagal.
 */
export async function undoFixGroupAsync(params: {
  undoGroupId: string;
  sessionId?: string;
  messageId?: string;
  orgId: string;
  rawData?: ExtendedAgentOfficeRawData;
  appendChatReply?: boolean;
  reasonNote?: string;
}): Promise<{ ok: boolean; note: string }> {
  if (isTimeMachineActive()) {
    return {
      ok: false,
      note: 'Mode Mesin Waktu (lihat saja) sedang aktif. Keluar dari Mesin Waktu terlebih dahulu sebelum membatalkan tindakan.',
    };
  }
  const ws = useChatWorkspaceStore.getState();
  const userId = useAppStore.getState().user?.id ?? null;
  const isLive = Boolean(params.orgId && params.orgId !== 'demo' && !useAppStore.getState().isDemoMode);

  const markBlocksUndoneAcrossStore = () => {
    if (params.sessionId && params.messageId) {
      ws.updateBlockStatus(
        params.sessionId,
        params.messageId,
        (b) => b.type === 'hasil_dengan_undo' && b.undoGroupId === params.undoGroupId,
        (b) => ({ ...b, undone: true }),
      );
    } else {
      for (const [sid, msgs] of Object.entries(ws.messagesBySession)) {
        for (const m of msgs) {
          if (m.blocks?.some((b) => b.type === 'hasil_dengan_undo' && b.undoGroupId === params.undoGroupId)) {
            ws.updateBlockStatus(
              sid,
              m.id,
              (b) => b.type === 'hasil_dengan_undo' && b.undoGroupId === params.undoGroupId,
              (b) => ({ ...b, undone: true }),
            );
          }
        }
      }
    }
  };

  // 1. Jalur Workspace JSON Patch (`ws-undo-*` atau tercatat di patchUndoRegistry / planner_reversible_actions)
  if (params.undoGroupId.startsWith('ws-undo-') || hasWorkspacePatchUndoRecord(params.undoGroupId)) {
    const res = await undoWorkspaceJsonPatch(params.undoGroupId, {
      orgId: params.orgId,
      userId,
      reasonNote: params.reasonNote,
    });
    if (!res.ok) return { ok: false, note: res.note };
    markBlocksUndoneAcrossStore();
    if (params.appendChatReply !== false && params.sessionId) {
      ws.appendAssistantMessage({
        sessionId: params.sessionId,
        agentName: 'Workspace JSON Firewall',
        content: res.note,
        blocks: [{ v: 1, type: 'teks', content: res.note }],
        modelUsed: 'Froyek Undo Aman',
      });
    }
    return { ok: true, note: res.note };
  }

  // 2. Jalur Batch Realisasi (`undo-real-*`)
  if (params.undoGroupId.startsWith('undo-real-')) {
    const rRes = await undoRealizationBatch({
      orgId: params.orgId,
      userId,
      demoActive: !isLive,
      undoGroupId: params.undoGroupId,
    });
    if (rRes.ok) {
      markAiIncidentRecovered({
        undoGroupId: params.undoGroupId,
        status: 'sudah_di_undo',
        note: rRes.message,
      });
    }
    return { ok: rRes.ok, note: rRes.message };
  }

  // 3. Jalur StoredUndoEntry (`undo-act-*` / `scan_fix`) + fallback lintas perangkat dari planner_reversible_actions
  let entry = readUndoEntry(params.undoGroupId);
  if (!entry && isLive) {
    try {
      const { data: revRow } = await supabase
        .from('planner_reversible_actions')
        .select('action_type, status, before_state, created_at')
        .eq('org_id', params.orgId)
        .eq('entity_id', params.undoGroupId)
        .maybeSingle();
      if (revRow && revRow.status === 'active') {
        const bs = (revRow.before_state ?? {}) as Partial<StoredUndoEntry>;
        entry = {
          undoGroupId: params.undoGroupId,
          orgId: params.orgId,
          kind: (bs.kind || (revRow.action_type as StoredUndoEntry['kind']) || 'update_project_progress'),
          createdAt: String(revRow.created_at || new Date().toISOString()),
          undone: false,
          ...bs,
        };
      }
    } catch {
      // lanjutkan evaluasi
    }
  }

  if (!entry || entry.undone) {
    return { ok: false, note: 'Tindakan ini sudah dibatalkan sebelumnya atau tidak ditemukan.' };
  }

  try {
    const app = useAppStore.getState();
    if (entry.kind === 'scan_fix' && params.rawData) {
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
          projects: s.projects.filter((p) => p.id !== entry!.addedProjectId),
        }));
      }
      if (entry.addedTodoId) {
        useAppStore.setState((s) => ({
          todos: s.todos.filter((t) => t.id !== entry!.addedTodoId),
        }));
      }
      if (entry.remoteProjectId && isLive) {
        const { error } = await supabase
          .from('planner_projects')
          .update({ deleted_at: new Date().toISOString() })
          .eq('id', entry.remoteProjectId)
          .eq('org_id', params.orgId);
        if (error) throw new Error(error.message);
      }
    } else if (
      (entry.kind === 'append_estimation_items' || entry.kind === 'update_estimation_items') &&
      entry.targetEstimationId
    ) {
      if (entry.previousEstimationItems) {
        if (isLive) {
          const restored = await restoreEstimationItemsSnapshot(
            entry.targetEstimationId,
            entry.previousEstimationItems,
          );
          if (restored) {
            useWorkspaceJsonTwinStore.getState().registerHydratedEstimation(restored);
          }
        } else {
          const prevItems = entry.previousEstimationItems;
          const prevTotal = prevItems.reduce((s, it) => s + Math.round(Number(it.total_selling) || 0), 0);
          useWorkspaceJsonTwinStore.getState().mutateCurrentInput((prev) => ({
            ...prev,
            estimations: (prev.estimations ?? []).map((e) =>
              e.id === entry!.targetEstimationId
                ? { ...e, items: prevItems, total_selling_price: prevTotal }
                : e,
            ),
          }));
        }
      }
    } else if (entry.kind === 'update_project_progress' && entry.targetProjectIdForProgress) {
      const prevProg = Number(entry.previousProjectProgress ?? 0);
      if (isLive) {
        const { error } = await supabase
          .from('planner_projects')
          .update({ progress_pct: prevProg, updated_at: new Date().toISOString() })
          .eq('id', entry.targetProjectIdForProgress)
          .eq('org_id', params.orgId);
        if (error) throw new Error(error.message);
      }
      app.updateProject(entry.targetProjectIdForProgress, { progress_percentage: prevProg });
      useWorkspaceJsonTwinStore.getState().mutateCurrentInput((prev) => ({
        ...prev,
        projects: (prev.projects ?? []).map((p) =>
          p.id === entry!.targetProjectIdForProgress
            ? { ...p, progress_pct: prevProg, progress_percentage: prevProg }
            : p,
        ),
      }));
    } else if (entry.kind === 'create_todo') {
      if (isLive && entry.remoteTodoId) {
        const { error } = await supabase
          .from('planner_todos')
          .update({ status: 'cancelled', updated_at: new Date().toISOString() })
          .eq('id', entry.remoteTodoId)
          .eq('org_id', params.orgId);
        if (error) throw new Error(error.message);
      }
      if (entry.addedTodoId) {
        useAppStore.setState((s) => ({
          todos: s.todos.filter((t) => t.id !== entry!.addedTodoId),
        }));
      }
    } else if (entry.kind === 'create_estimation' && entry.addedEstimationId) {
      if (isLive && entry.remoteEstimationId) {
        await deleteEstimation(entry.remoteEstimationId, userId ?? undefined);
      }
      removeChatDraftEstimation(params.orgId, entry.addedEstimationId);
      useWorkspaceJsonTwinStore.getState().invalidateHydratedEstimation(entry.addedEstimationId);
    } else if (entry.kind === 'record_expense') {
      if (isLive && entry.remoteCostRealizationId && entry.remoteCostProjectId) {
        await deleteCostRealization(entry.remoteCostRealizationId, entry.remoteCostProjectId);
      }
      if (isLive && entry.remoteIncomeId && entry.remoteIncomeProjectId) {
        await deleteProjectIncome(entry.remoteIncomeId, entry.remoteIncomeProjectId);
      }
      if (isLive && entry.remoteBatchRows?.length) {
        for (const row of entry.remoteBatchRows) {
          if (row.costId) await deleteCostRealization(row.costId, row.projectId);
          else if (row.incomeId) await deleteProjectIncome(row.incomeId, row.projectId);
        }
      }
      if (entry.addedTransactionId) {
        useAppStore.setState((s) => ({
          transactions: s.transactions.filter((t) => t.id !== entry!.addedTransactionId),
        }));
      }
      if (entry.projectSnapshot) {
        app.updateProject(entry.projectSnapshot.id, {
          spent_amount: entry.projectSnapshot.spent_amount,
          total_received: entry.projectSnapshot.total_received,
        });
      }
    }

    saveUndoEntry({ ...entry, undone: true });

    if (isLive) {
      void supabase
        .from('planner_reversible_actions')
        .update({
          status: 'undone',
          undone_at: new Date().toISOString(),
          undone_by: userId,
        })
        .eq('org_id', params.orgId)
        .eq('entity_id', params.undoGroupId)
        .then(() => {});
    }

    markBlocksUndoneAcrossStore();

    const matchedExisting = markAiIncidentRecovered({
      undoGroupId: params.undoGroupId,
      status: 'sudah_di_undo',
      note: params.reasonNote || 'Perubahan berhasil dibatalkan (Undo).',
    });
    if (matchedExisting === 0) {
      reportAiIncident({
        orgId: params.orgId,
        sessionId: params.sessionId,
        messageId: params.messageId,
        kind: 'salah_pekerjaan',
        errorCode: 'UNDO_TRIGGERED_BY_USER',
        title: `Pengguna membatalkan (Undo) tindakan AI (${entry.kind})`,
        detail: params.reasonNote || entry.actionSummary || `Undo ${entry.kind} (${params.undoGroupId})`,
        undoGroupId: params.undoGroupId,
        safetySnapshotId: entry.safetySnapshotId ?? null,
        recoveryStatus: 'sudah_di_undo',
      });
    }

    if (params.appendChatReply !== false && params.sessionId) {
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
    }

    return { ok: true, note: 'Perubahan berhasil dibatalkan dan data dikembalikan seperti semula.' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal membatalkan perubahan di database.';
    reportAiIncident({
      orgId: params.orgId,
      sessionId: params.sessionId,
      messageId: params.messageId,
      kind: 'gagal_eksekusi',
      severity: 'error',
      errorCode: 'UNDO_DB_ERROR',
      title: `Gagal menjalankan Undo (${entry.kind})`,
      detail: msg,
      undoGroupId: params.undoGroupId,
      safetySnapshotId: entry.safetySnapshotId ?? null,
      recoveryStatus: 'perlu_ditinjau',
    });
    return { ok: false, note: msg };
  }
}
