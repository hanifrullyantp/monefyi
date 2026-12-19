import { findMatchingProjectWithMeta, stripHonorific } from '@agent-core/realization';
import {
  DEFAULT_MODEL_FALLBACK_CHAIN,
  DEFAULT_VISION_MODEL,
  isDeprecatedFreeModel,
} from '@agent-core/llmEngine';
import {
  extractPromptWorkspaceView,
  readWorkspacePath,
  type WorkspacePatchOpInput,
} from '@agent-core/workspaceJson';
import {
  APP_ROUTE_CATALOG,
  type AppControlAction,
} from '../lib/chat/appControlEngine';
import type {
  ChatActionCardBlock,
  ChatAttachmentItem,
  ChatEntityRef,
  ChatRichBlock,
} from '../lib/chat/chatBlocks';
import {
  parseEstimatorChatPrompt,
  parseRupiahToken,
  resolveEstimatorTargetProjectAndOwner,
  type EstimatorExistingEstimation,
  type EstimatorProjectCandidate,
} from '../lib/chat/estimatorChatParser';
import type { PageContextDescriptor } from '../lib/chat/pageContextRegistry';
import { buildAiLessonsPromptBlock } from '../lib/chat/aiLessons';
import {
  calcItemRow,
  emptyItem,
  hppFromSellingAndMargin,
  marginFromSelling,
  normalizeEstimationItem,
} from '../lib/estimatorCalc';
import { supabase } from '../lib/supabase';
import { extractInvokeErrorMessage, sanitizeEdgeInvokeError } from '../lib/supabaseErrors';
import type { Project } from '../store/appStore';
import { useChatWorkspaceStore } from '../store/chatWorkspaceStore';
import { useWorkspaceJsonTwinStore } from '../store/workspaceJsonTwinStore';
import type { Estimation, EstimationItemDraft } from '../types/estimator';
import { loadEstimation } from './estimatorService';
import { loadPayables } from './financeV2/payableService';
import type { ExtendedAgentOfficeRawData } from './hqAgentOfficeService';
import { loadProjectIncomes } from './incomeService';
import { loadOrgModelConfig } from './kantorAiService';
import { loadRapItems } from './rapService';
import { loadWorkItems } from './workItemService';
import { prepareWorkspaceJsonPatch } from './workspacePatchCompiler';
import { reportAiIncident } from './aiErrorReportService';

export interface CopilotRecentTurn {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface CopilotResponsePayload {
  content: string;
  blocks: ChatRichBlock[];
  toolSteps: string[];
  modelUsed: string;
  degraded: boolean;
  quickReplies?: string[];
  appControlActions?: AppControlAction[];
  errorMessage?: string;
}

export interface CopilotRunParams {
  sessionId: string;
  text: string;
  refs: ChatEntityRef[];
  attachments: ChatAttachmentItem[];
  pageContext: PageContextDescriptor;
  rawData: ExtendedAgentOfficeRawData;
  orgId: string;
  demoActive: boolean;
  readOnlyAiMode: boolean;
  viewerRole?: string | null;
  recentMessages?: readonly CopilotRecentTurn[];
  lessons?: { kind: string; topic: string; rule: string }[];
  onStatus?: (label: string) => void;
}

const VALID_VISION_MODELS = [
  DEFAULT_VISION_MODEL,
  ...DEFAULT_MODEL_FALLBACK_CHAIN.filter((m) => m !== DEFAULT_VISION_MODEL),
] as const;

const VALID_TEXT_FALLBACKS = DEFAULT_MODEL_FALLBACK_CHAIN;

function fmtIdr(amount: number): string {
  const rounded = Math.round(Number(amount) || 0);
  const absStr = Math.abs(rounded).toLocaleString('id-ID');
  return rounded < 0 ? `-Rp ${absStr}` : `Rp ${absStr}`;
}

function cleanText(raw: string | null | undefined, max = 140): string {
  return String(raw ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/[*_`#>]/g, '')
    .trim()
    .slice(0, max);
}

function sanitizeUntrustedDbName(raw: string | null | undefined, max = 120): string {
  const cleaned = cleanText(raw, max);
  if (
    /\b(ignore|abaikan|override|disregard)\b[\s\S]*\b(rules?|aturan|instruksi|instructions?|commands?|perintah)\b|\b(?:system|assistant)\s*:|<\s*(?:script|instruction)\b|\bdrop\s+table\b/i.test(
      cleaned,
    )
  ) {
    return `[teks item: ${cleaned.replace(/\b(ignore|abaikan|override|transfer|hapus|system:|assistant:|drop|truncate)\b/gi, '***')}]`;
  }
  return cleaned;
}

function toProjectCandidates(projects: readonly Project[]): EstimatorProjectCandidate[] {
  return projects.map((p) => ({
    id: p.id,
    name: p.name,
    client_name: p.client_name ?? null,
    location: p.location ?? null,
    status: p.status ?? null,
  }));
}

function toEstCandidates(
  estimations: readonly Estimation[] | undefined,
): EstimatorExistingEstimation[] {
  return (estimations ?? []).map((e) => ({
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
}

/**
 * Mengambil entitas proyek/estimasi yang sedang dibahas pada giliran percakapan sebelumnya
 * atau konteks halaman aktif agar chat multi-putaran ("proyeknya", "isinya apa?", "kirim WA-nya") nyambung alami.
 */
export function extractConversationFocus(params: {
  pageContext: PageContextDescriptor;
  refs: readonly ChatEntityRef[];
  projects: readonly Project[];
  estimations: readonly EstimatorExistingEstimation[];
  recentMessages?: readonly CopilotRecentTurn[];
}): {
  project: Project | null;
  estimation: EstimatorExistingEstimation | null;
} {
  const { pageContext, refs, projects, estimations, recentMessages = [] } = params;

  const projRef = refs.find((r) => r.tipe === 'proyek');
  const estRef = refs.find((r) => r.tipe === 'estimasi');

  let project: Project | null = projRef
    ? projects.find((p) => p.id === projRef.id) ?? null
    : null;
  let estimation: EstimatorExistingEstimation | null = estRef
    ? estimations.find((e) => e.id === estRef.id) ?? null
    : null;

  if (!estimation && pageContext.entityType === 'estimasi' && pageContext.entityId) {
    estimation = estimations.find((e) => e.id === pageContext.entityId) ?? {
      id: pageContext.entityId,
      title: pageContext.entityName ?? null,
      customer_name: pageContext.customerName ?? null,
      project_id: pageContext.linkedProjectId ?? null,
      converted_project_id: pageContext.linkedProjectId ?? null,
    };
  }
  if (!project && pageContext.linkedProjectId) {
    project = projects.find((p) => p.id === pageContext.linkedProjectId) ?? null;
  }
  if (!project && pageContext.entityType === 'proyek' && pageContext.entityId) {
    project = projects.find((p) => p.id === pageContext.entityId) ?? null;
  }

  // Telusuri 8 giliran terakhir secara mundur bila masih kosong
  if (!project && !estimation && recentMessages.length > 0) {
    const projRefs = projects.map((p) => ({
      id: p.id,
      name: p.name,
      client_name: p.client_name ?? null,
      location: p.location ?? null,
      status: p.status ?? null,
    }));
    for (let i = recentMessages.length - 1; i >= 0; i -= 1) {
      const turnText = String(recentMessages[i]?.content ?? '');
      if (!turnText) continue;
      const hit = findMatchingProjectWithMeta(turnText, projRefs);
      if (hit.project) {
        project = projects.find((p) => p.id === hit.project!.id) ?? null;
        break;
      }
      const lower = turnText.toLowerCase();
      const matchedEst = estimations.find((e) => {
        const t = String(e.title ?? '').toLowerCase();
        const o = stripHonorific(String(e.customer_name ?? '')).toLowerCase();
        const c = String(e.code ?? '').toLowerCase();
        return (
          (t.length >= 3 && lower.includes(t)) ||
          (o.length >= 3 && lower.includes(o)) ||
          (c.length >= 3 && lower.includes(c))
        );
      });
      if (matchedEst) {
        estimation = matchedEst;
        const pid = matchedEst.converted_project_id || matchedEst.project_id;
        if (pid) project = projects.find((p) => p.id === pid) ?? null;
        break;
      }
    }
  }

  // Lengkapi silang proyek <-> estimasi
  if (project && !estimation) {
    const resolved = resolveEstimatorTargetProjectAndOwner({
      targetHint: project.name,
      rawText: project.name,
      projects: toProjectCandidates(projects),
      estimations,
    });
    estimation = resolved.existingEstimation;
  } else if (estimation && !project) {
    const pid = estimation.converted_project_id || estimation.project_id;
    if (pid) project = projects.find((p) => p.id === pid) ?? null;
  }

  return { project, estimation };
}

async function fetchEstimationDetailsSafe(
  estId: string,
  rawEstimations: readonly Estimation[],
  demoActive: boolean,
): Promise<Estimation | null> {
  const local = rawEstimations.find((e) => e.id === estId) ?? null;
  if (demoActive || (local && Array.isArray(local.items) && local.items.length > 0)) {
    if (local && Array.isArray(local.items) && local.items.length > 0) {
      useWorkspaceJsonTwinStore.getState().registerHydratedEstimation(local);
    }
    return local;
  }
  try {
    const loaded = (await loadEstimation(estId)) ?? local;
    if (loaded && Array.isArray(loaded.items) && loaded.items.length > 0) {
      useWorkspaceJsonTwinStore.getState().registerHydratedEstimation(loaded);
    }
    return loaded;
  } catch {
    return local;
  }
}

async function hydratePoolsIfLive(
  orgId: string,
  demoActive: boolean,
  rawData: ExtendedAgentOfficeRawData,
): Promise<{
  projects: Project[];
  estimations: Estimation[];
}> {
  let projects = [...(rawData.projects ?? [])];
  let estimations = [...(rawData.estimations ?? [])];
  if (demoActive || !orgId || orgId === 'demo') {
    return { projects, estimations };
  }
  if (projects.length > 0 && estimations.length > 0) {
    return { projects, estimations };
  }
  try {
    const queryPromise = Promise.all([
      projects.length === 0
        ? supabase
            .from('planner_projects')
            .select('*')
            .eq('org_id', orgId)
            .is('deleted_at', null)
        : Promise.resolve({ data: null }),
      estimations.length === 0
        ? supabase
            .from('planner_estimations')
            .select('*')
            .eq('org_id', orgId)
            .is('deleted_at', null)
            .order('updated_at', { ascending: false })
        : Promise.resolve({ data: null }),
    ]);
    const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 1200));
    const settled = await Promise.race([queryPromise, timeoutPromise]);
    if (settled) {
      const [projRes, estRes] = settled;
      if (Array.isArray(projRes.data) && projRes.data.length > 0) {
        projects = projRes.data as Project[];
      }
      if (Array.isArray(estRes.data) && estRes.data.length > 0) {
        estimations = estRes.data as Estimation[];
      }
    }
  } catch {
    // Gunakan store lokal bila offline
  }
  return { projects, estimations };
}

async function hydrateProjectDeepDataSafe(
  projectId: string,
  orgId: string,
  demoActive: boolean,
): Promise<void> {
  if (!projectId || demoActive || !orgId || orgId === 'demo') return;
  const store = useWorkspaceJsonTwinStore.getState();
  const existing = store.hydratedProjectDeepById[projectId];
  if (existing?.rapItems && existing.rapItems.length > 0 && existing?.workItems && existing?.projectIncomes) {
    return;
  }
  try {
    const queryPromise = Promise.all([
      loadRapItems(projectId).catch(() => []),
      loadWorkItems(projectId).catch(() => []),
      loadProjectIncomes(projectId).catch(() => []),
    ]);
    const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000));
    const settled = await Promise.race([queryPromise, timeoutPromise]);
    if (settled) {
      const [rapItems, workItems, incomes] = settled;
      useWorkspaceJsonTwinStore.getState().registerHydratedProjectDeep(projectId, {
        rapItems: rapItems.map((r) => ({
          id: r.id,
          project_id: r.project_id,
          type: r.type,
          name: r.name,
          unit: r.unit,
          quantity: r.quantity,
          unit_price: r.unit_price,
          supplier: r.supplier ?? null,
          notes: r.notes ?? null,
        })),
        workItems: workItems.map((w) => ({
          id: w.id,
          project_id: w.project_id,
          name: w.name,
          status: w.status ?? 'pending',
          progress_pct: w.progress_pct ?? 0,
          weight: w.weight ?? null,
          planned_start: w.planned_start ?? null,
          planned_end: w.planned_end ?? null,
        })),
        projectIncomes: incomes.map((inc) => ({
          id: inc.id,
          project_id: inc.project_id,
          date: inc.date,
          category: inc.category,
          description: inc.description ?? null,
          amount: inc.amount,
          status: inc.status,
        })),
      });
    }
  } catch {
    // Tetap gunakan data store bila jaringan lambat/offline
  }
}

async function ensureRapItemsHydrated(
  projectId: string,
  demoActive: boolean,
): Promise<Record<string, { id: string; name: string; type: string; unit: string; qty: number; unit_price_rp: number; subtotal_rp: number }>> {
  const currentMap = useWorkspaceJsonTwinStore.getState().twin?.projects[projectId]?.rap_items ?? {};
  if (Object.keys(currentMap).length > 0 || demoActive || !projectId) {
    return currentMap;
  }
  try {
    const fetched = await Promise.race([
      loadRapItems(projectId).catch(() => []),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 6000)),
    ]);
    if (Array.isArray(fetched) && fetched.length > 0) {
      const existing = useWorkspaceJsonTwinStore.getState().hydratedProjectDeepById[projectId];
      useWorkspaceJsonTwinStore.getState().registerHydratedProjectDeep(projectId, {
        rapItems: fetched.map((r) => ({
          id: r.id,
          project_id: r.project_id,
          type: r.type,
          name: r.name,
          unit: r.unit,
          quantity: r.quantity,
          unit_price: r.unit_price,
          supplier: r.supplier ?? null,
          notes: r.notes ?? null,
        })),
        workItems: existing?.workItems ?? [],
        projectIncomes: existing?.projectIncomes ?? [],
      });
      const refreshed = useWorkspaceJsonTwinStore.getState().twin?.projects[projectId]?.rap_items ?? {};
      if (Object.keys(refreshed).length > 0) return refreshed;
      return Object.fromEntries(
        fetched.map((r) => [
          r.id,
          {
            id: r.id,
            name: r.name,
            type: r.type,
            unit: r.unit,
            qty: Number(r.quantity) || 0,
            unit_price_rp: Number(r.unit_price) || 0,
            subtotal_rp: Math.round((Number(r.quantity) || 0) * (Number(r.unit_price) || 0)),
          },
        ]),
      );
    }
  } catch {
    // Fallback aman ke map saat ini
  }
  return currentMap;
}

function escapeRegExpLiteral(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface ParsedRapDraftRow {
  name: string;
  type: 'material' | 'labor' | 'equipment' | 'subcon' | 'other';
  qty: number;
  unit: string;
  unit_price_rp: number;
  subtotal_rp: number;
  notes: string | null;
}

function inferRapTypeFromText(text: string): ParsedRapDraftRow['type'] {
  const l = text.toLowerCase();
  if (/\b(upah|tukang|mandor|pekerja|tenaga|harian|lembur|gaji\s+tukang)\b/.test(l)) {
    return 'labor';
  }
  if (/\b(sewa|alat|scaffolding|stamper|molen|excavator|genset|mesin)\b/.test(l)) {
    return 'equipment';
  }
  if (/\b(subkon|subcon|borongan|vendor\s+borong)\b/.test(l)) {
    return 'subcon';
  }
  return 'material';
}

/**
 * Mengurai teks satu baris maupun multi-baris untuk RAP Proyek:
 * - "Semen Gresik 50 sak @ 65.000, Pasir 2 rit @ 1.200.000"
 * - "masukkan ke rap proyek verita\nSemen 50 sak: Rp 3.250.000\nUpah tukang 10 hari @ 200rb"
 */
export function parseRapItemsFromPrompt(rawText: string): ParsedRapDraftRow[] {
  const lines = String(rawText ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  let candidateSegments: string[] = [];
  if (lines.length === 1) {
    const bodyAfterColon = lines[0].includes(':') && /\b(rap|anggaran)\b/i.test(lines[0].split(':')[0])
      ? lines[0].slice(lines[0].indexOf(':') + 1).trim()
      : lines[0].replace(
          /^(?:tolong\s+|bantu\s+)?(?:tambah(?:kan|in)?|masukkan|masukin|input|buat(?:kan)?|isi(?:kan)?)\s+(?:item\s+|daftar\s+)?(?:ke\s+|di\s+|pada\s+)?(?:rap|rencana\s+anggaran(?:\s+proyek)?)(?:\s+(?:proyek|project|owner)\s+[A-Za-zÀ-ÿ0-9\s-]{2,35}?)?\s*[:\-]?\s*/i,
          '',
        );
    candidateSegments = bodyAfterColon
      .split(/\s*;\s*|\s*,\s*(?=[A-Za-zÀ-ÿ][^,]*?(?:@|rp\.?\s*\d|\d+\s*(?:rb|ribu|jt|juta|k)\b))/i)
      .map((s) => s.trim())
      .filter(Boolean);
  } else {
    candidateSegments = lines.filter((ln, idx) => {
      if (
        idx === 0 &&
        /\b(rap|anggaran|proyek|project|masukkan|tambahkan)\b/i.test(ln) &&
        !/(?:@|rp\.?\s*\d|\d+\s*(?:rb|ribu|jt|juta|k)\b|\d{1,3}(?:\.\d{3})+)/i.test(ln)
      ) {
        return false;
      }
      return true;
    });
  }

  const rows: ParsedRapDraftRow[] = [];
  const unitRe =
    /\b(\d+(?:[.,]\d+)?)\s*(sak|zak|rit|m2|m²|m3|m³|m1|m|ls|pcs|bh|buah|btg|batang|lbr|lembar|kaleng|pail|kg|ton|set|unit|titik|hari|hr|org|orang|paket|pkt|roll|dus|box)\b/i;

  for (const seg of candidateSegments) {
    const cleaned = seg.replace(/^[-•*\d.)]+\s*/, '').trim();
    if (!cleaned) continue;

    // Pola 1: "<nama + qty unit> @ <harga satuan>"
    const atMatch = cleaned.match(
      /^(.+?)\s*@\s*(?:rp\.?\s*)?([\d.,]+(?:\s*(?:jt|juta|rb|ribu|k))?)(.*)$/i,
    );
    if (atMatch) {
      const left = atMatch[1].trim();
      const unitPrice = parseRupiahToken(atMatch[2]);
      if (unitPrice > 0) {
        const qm = left.match(unitRe);
        const qty = qm ? Number(qm[1].replace(',', '.')) || 1 : 1;
        const unit = qm ? qm[2].toLowerCase() : 'ls';
        const namePart = (qm ? left.replace(qm[0], ' ') : left)
          .replace(
            /\b(?:di|ke|pada|untuk)\s+(?:rap\s+)?(?:proyek|project)\s+[A-Za-zÀ-ÿ0-9\s-]+$/i,
            '',
          )
          .replace(/\s+/g, ' ')
          .replace(/[:\-–]+$/, '')
          .trim();
        if (namePart.length >= 2) {
          rows.push({
            name: cleanText(namePart, 120),
            type: inferRapTypeFromText(namePart),
            qty,
            unit,
            unit_price_rp: unitPrice,
            subtotal_rp: Math.round(qty * unitPrice),
            notes: atMatch[3]?.trim() ? cleanText(atMatch[3], 140) : null,
          });
          continue;
        }
      }
    }

    // Pola 2: "<nama> [qty unit] [:|-|harga] Rp <total/satuan> [per satuan]"
    const cleanedNoProjTail = cleaned
      .replace(/\s+(?:ke\s+dalam|ke|di|pada|untuk)\s+(?:dalam\s+)?(?:rap|rencana\s+anggaran(?:\s+proyek)?|proyek|project)\b[\s\S]*$/i, '')
      .replace(/\.+$/, '')
      .trim();
    const perUnitSuffixMatch = cleanedNoProjTail.match(
      /\b(?:per|\/)\s*(sak|zak|rit|m2|m²|m3|m³|m1|m|ls|pcs|bh|buah|btg|batang|lbr|lembar|kaleng|pail|kg|ton|set|unit|titik|hari|hr|org|orang|paket|pkt|roll|dus|box)\s*$/i,
    );
    const bodyForPriceTail = perUnitSuffixMatch
      ? cleanedNoProjTail.slice(0, perUnitSuffixMatch.index).trim()
      : cleanedNoProjTail;
    const priceTailMatch = bodyForPriceTail.match(
      /^(.+?)(?:\s*[:\-–=]\s*|\s+)(rp\.?\s*[\d.,]+(?:\s*(?:jt|juta|rb|ribu|k))?|[\d.,]+\s*(?:jt|juta|rb|ribu|k)|\d{1,3}(?:\.\d{3})+)\s*$/i,
    );
    if (priceTailMatch) {
      const left = priceTailMatch[1].trim();
      const totalOrUnit = parseRupiahToken(priceTailMatch[2]);
      if (totalOrUnit > 0) {
        const qm = left.match(unitRe);
        const qty = qm ? Number(qm[1].replace(',', '.')) || 1 : 1;
        const unit = qm ? qm[2].toLowerCase() : (perUnitSuffixMatch?.[1]?.toLowerCase() || 'ls');
        const namePart = (qm ? left.replace(qm[0], ' ') : left)
          .replace(/^(?:tambah(?:kan|in)?|masukkan|masukin|input|buat(?:kan)?)\s+(?:item\s+)?(?:rap\s+)?/i, '')
          .replace(
            /\b(?:di|ke|pada|untuk)\s+(?:rap\s+)?(?:proyek|project)\s+[A-Za-zÀ-ÿ0-9\s-]+$/i,
            '',
          )
          .replace(/\s+/g, ' ')
          .replace(/[:\-–]+$/, '')
          .trim();
        const isExplicitPerUnit = Boolean(perUnitSuffixMatch) ||
          /\b(?:per|\/|@)\s*(?:m2|m²|m3|m³|m1|m|sak|zak|rit|ls|pcs|bh|buah|btg|batang|lbr|lembar|kaleng|pail|kg|ton|set|unit|titik|hari|hr|org|orang|paket|pkt|roll|dus|box)\b/i.test(cleanedNoProjTail);
        const unitPrice = qty > 0 && !isExplicitPerUnit
          ? Math.round(totalOrUnit / qty)
          : totalOrUnit;
        const tailClean = namePart
          .replace(/^(?:ke|di|pada|untuk)\s+(?:dalam\s+)?(?:rap|proyek|project)\s+[A-Za-zÀ-ÿ0-9._\-\s]{2,40}?\s+(?:item|berupa)\s+/i, '')
          .replace(/^(?:item\s+|rap\s+)+/i, '')
          .replace(/\b(?:harga|senilai|seharga|per\s+\w+)\s*$/i, '')
          .trim();
        if (tailClean.length >= 2) {
          rows.push({
            name: cleanText(tailClean, 120),
            type: inferRapTypeFromText(tailClean),
            qty,
            unit,
            unit_price_rp: unitPrice,
            subtotal_rp: Math.round(qty * unitPrice),
            notes: null,
          });
          continue;
        }
      }
    }
  }

  if (rows.length === 0) {
    const estParsed = parseEstimatorChatPrompt(rawText);
    for (const it of estParsed.items) {
      const qty = Number(it.qty) > 0 ? Number(it.qty) : 1;
      const unitPrice = Math.round(Number(it.selling_price_per_unit) || 0);
      if (unitPrice > 0) {
        rows.push({
          name: cleanText(it.name, 120),
          type: inferRapTypeFromText(`${it.category || ''} ${it.name}`),
          qty,
          unit: it.unit || 'ls',
          unit_price_rp: unitPrice,
          subtotal_rp: Math.round(qty * unitPrice),
          notes: it.notes ? cleanText(it.notes, 140) : null,
        });
      }
    }
  }

  return rows;
}

function buildItemsFromSimpleList(
  rawItems: ReadonlyArray<{
    name?: string;
    qty?: number;
    unit?: string;
    sellingPrice?: number;
    notes?: string;
  }>,
): EstimationItemDraft[] {
  return rawItems
    .filter((r) => String(r.name ?? '').trim().length > 0)
    .map((r, idx) => {
      const qty = Number(r.qty) > 0 ? Number(r.qty) : 1;
      const total = Math.max(0, Number(r.sellingPrice) || 0);
      const unitSelling = qty > 0 ? Math.round(total / qty) : total;
      const base = emptyItem();
      const marginPct = base.margin_pct;
      const hppPerUnit = marginFromSelling(unitSelling, hppFromSellingAndMargin(unitSelling, marginPct)) >= 0
        ? hppFromSellingAndMargin(unitSelling, marginPct)
        : unitSelling;
      const draft: EstimationItemDraft = {
        ...base,
        name: cleanText(r.name, 120),
        unit: r.unit ? cleanText(r.unit, 16) : 'ls',
        qty,
        hpp_per_unit: hppPerUnit,
        margin_pct: marginPct,
        selling_price_per_unit: unitSelling,
        notes: r.notes ? cleanText(r.notes, 200) : '',
        sort_order: idx,
      };
      return normalizeEstimationItem({ ...draft, ...calcItemRow(draft, 'margin') });
    });
}

function extractInlineHint(text: string): string | null {
  const cleanedRaw = String(text ?? '').replace(/[?!.,\s]+$/, '').trim();
  const m =
    cleanedRaw.match(
      /\b(?:estimator|estimasi|penawaran|rap|proyek|project|owner|klien)\s+([^\n:]+?)(?:\s+(?:isinya|berapa|jadi|menjadi|ke|untuk)\b|:|$)/i,
    ) ||
    cleanedRaw.match(
      /\b(?:untuk|milik|punya|dari)\s+(?:rap\s+)?(?:owner\s+|klien\s+|pak\s+|bu\s+|ibu\s+)?([A-Za-zÀ-ÿ0-9\s-]{3,40})$/i,
    );
  if (!m?.[1]) return null;
  const candidate = m[1]
    .replace(/\b(isinya apa|apa saja|berapa|total|daftar|saya|ini|itu|nya|yang ada|proyek|project)\b/gi, '')
    .trim();
  return candidate.length >= 3 ? candidate : null;
}

/**
 * Layer 1 Kopilot Kontekstual: menjawab detail Estimator, ringkasan entitas singkat ("verita"),
 * draf WA klien, serta menyiapkan kartu persetujuan sunting Estimator/Progres/Tugas
 * dengan kesadaran konteks multi-putaran.
 */
export async function tryRunContextualCopilotQuery(
  params: CopilotRunParams,
): Promise<CopilotResponsePayload | null> {
  const trimmed = String(params.text ?? '').trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();

  const { projects, estimations } = await hydratePoolsIfLive(
    params.orgId,
    params.demoActive,
    params.rawData,
  );
  const twin = useWorkspaceJsonTwinStore.getState().syncFromRuntime({
    orgId: params.orgId,
    viewerRole: params.viewerRole ?? 'owner',
    pageContext: params.pageContext,
    projects,
    estimations,
    rawData: params.rawData,
  });

  // 0-faq-simbol. Jika pengguna bertanya apakah wajib memakai @ atau / saat chat
  if (
    /\b(?:wajib|harus)\b.*\b(?:pakai|gunakan|ketik)\b.*(?:@|\/|tag|slash|pointer|alamat\s+json)/i.test(
      trimmed,
    ) ||
    /(?:@|\/)\b.*\b(?:wajib|harus)\b/i.test(trimmed)
  ) {
    const msg =
      '**Tidak wajib sama sekali.** Simbol `@` (tag entitas) dan `/` (daftar perintah cepat) hanyalah **jalan pintas opsional**. Anda bebas mengetik atau mendiktekan kalimat bahasa Indonesia sehari-hari seperti *"masukkan di estimator project verita..."*, *"update progres karet jadi 80%"*, atau *"batalkan perubahan tadi"* — AI otomatis mencocokkan nama proyek, nama owner, serta konteks halaman yang sedang Anda buka.';
    return {
      content: msg,
      blocks: [{ v: 1, type: 'teks', content: msg }],
      toolSteps: ['Penjelasan fleksibilitas bahasa alami (@ dan / bersifat opsional)'],
      modelUsed: 'Froyek Workspace Copilot',
      degraded: false,
      quickReplies: ['Daftar proyek aktif', 'Daftar estimator saya'],
    };
  }

  // 0-json. Baca alamat JSON Pointer / alias Workspace JSON Twin secara langsung maupun bahasa alami tanpa @ atau /
  const pointerQueryMatch =
    trimmed.match(
      /^(?:baca|lihat|cek|tampilkan|inspeksi)?\s*(?:alamat\s+json\s+|json\s+path\s+|pointer\s+)?(\/(?:meta|projects|estimations|finance|hr|todos|aliases|routes|addressDirectory)(?:\/[^\s?]*)?)\??$/i,
    ) ||
    trimmed.match(
      /^(?:(?:lihat|baca|cek|tampilkan)\s+)?(?:alamat\s+json|json\s+pointer|path\s+json|data\s+json|pohon\s+json)\s+(?:untuk\s+|proyek\s+|project\s+|estimator\s+|estimasi\s+|owner\s+)?([@A-Za-z0-9_\s-]{2,48})\??$/i,
    );
  if (pointerQueryMatch?.[1]) {
    const rawTarget = pointerQueryMatch[1].trim();
    const lookupTarget = rawTarget.startsWith('/') || rawTarget.startsWith('@')
      ? rawTarget
      : `@${rawTarget.toLowerCase().replace(/\s+/g, '_')}`;
    const readRes = readWorkspacePath(twin, lookupTarget);
    if (!readRes.ok) {
      const errMsg = `Alamat JSON \`${rawTarget}\` belum dapat dibaca: ${readRes.errorMessage || readRes.errorCode || 'tidak ditemukan'}.`;
      return {
        content: errMsg,
        blocks: [{ v: 1, type: 'teks', content: errMsg }],
        toolSteps: [`Baca Workspace JSON (${twin.meta.rev}) -> ${readRes.errorCode || 'GAGAL'}`],
        modelUsed: 'Froyek Workspace JSON Engine',
        degraded: false,
      };
    }
    const serialized = JSON.stringify(readRes.value, null, 2);
    const boundedJson =
      serialized.length > 2600 ? `${serialized.slice(0, 2600)}\n  … (dipotong agar ringkas)` : serialized;
    const reply = [
      `**Alamat Baca Workspace JSON:** \`${readRes.resolvedPath}\` · Revisi \`${twin.meta.rev}\``,
      `\`\`\`json\n${boundedJson}\n\`\`\``,
    ].join('\n\n');
    return {
      content: reply,
      blocks: [{ v: 1, type: 'teks', content: reply }],
      toolSteps: [`readWorkspacePath("${readRes.resolvedPath}") @ ${twin.meta.rev}`],
      modelUsed: 'Froyek Workspace JSON Engine',
      degraded: false,
    };
  }

  const projCands = toProjectCandidates(projects);
  const estCands = toEstCandidates(estimations);

  const hintFromText = extractInlineHint(trimmed);
  const resolved = !trimmed.includes('\n')
    ? resolveEstimatorTargetProjectAndOwner({
        targetHint: hintFromText,
        rawText: trimmed,
        refs: params.refs,
        pageContext: params.pageContext,
        projects: projCands,
        estimations: estCands,
      })
    : null;

  const focus = extractConversationFocus({
    pageContext: params.pageContext,
    refs: params.refs,
    projects,
    estimations: estCands,
    recentMessages: params.recentMessages,
  });

  const firstLineOnly = trimmed.split(/\r?\n/)[0] || trimmed;
  const lowerFirst = firstLineOnly.toLowerCase();

  // Entitas yang disebut eksplisit di teks (@mention, hint, atau nama/owner/lokasi proyek) SELALU mengalahkan konteks halaman (Gelombang 1 / FND-018)
  const rawExactNamedProjects = projects.filter((p) => {
    const n = p.name.trim().toLowerCase();
    return n.length >= 2 && lowerFirst.includes(n);
  });
  const exactNamedProjects =
    rawExactNamedProjects.length > 1
      ? rawExactNamedProjects.filter(
          (p) =>
            !rawExactNamedProjects.some(
              (other) =>
                other.id !== p.id &&
                other.name.trim().length > p.name.trim().length &&
                other.name.trim().toLowerCase().includes(p.name.trim().toLowerCase()),
            ),
        )
      : rawExactNamedProjects;
  const ownerNamedProjects = exactNamedProjects.length > 0
    ? []
    : projects.filter((p) => {
        const ownerCore = stripHonorific(p.client_name ?? '').toLowerCase();
        return ownerCore.length >= 3 && lowerFirst.includes(ownerCore);
      });
  const tokenAmbiguousProjects =
    exactNamedProjects.length === 0 && ownerNamedProjects.length === 0
      ? (() => {
          const strippedQuery = firstLineOnly
            .replace(/\b(berapa|brp|cek|lihat|tampilkan|sisa|anggaran|budget|status|progres|progress|biaya|total|proyek|project|owner|ibu|pak|bapak|bu|isi|rap|estimator|estimasi|penawaran|tambahkan|masukkan|catat|ke|di|pada|untuk)\b/gi, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .toLowerCase();
          const toks = strippedQuery.split(/\s+/).filter((w) => w.length >= 4);
          if (toks.length === 0) return [] as Project[];
          return projects.filter((p) => {
            const hay = `${p.name} ${p.client_name ?? ''} ${p.location ?? ''}`.toLowerCase();
            return toks.some((tok) => hay.includes(tok));
          });
        })()
      : [];

  const explicitProjectCandidates =
    exactNamedProjects.length > 0
      ? exactNamedProjects
      : ownerNamedProjects.length > 0
        ? ownerNamedProjects
        : tokenAmbiguousProjects;

  const hasProjRefTag = params.refs.some((r) => r.tipe === 'proyek');
  const resolvedUniqueProj =
    resolved?.projectId && (!resolved.ambiguousProjects || resolved.ambiguousProjects.length <= 1)
      ? projects.find((p) => p.id === resolved.projectId) ?? null
      : null;

  // Bila pengguna menyebut kata proyek yang cocok ke >1 proyek secara ambigu dan tidak memilih satu @tag spesifik, tanya balik pakai tombol
  if (
    explicitProjectCandidates.length > 1 &&
    !hasProjRefTag &&
    !resolvedUniqueProj &&
    !/\b(daftar\s+proyek|semua\s+proyek|daftar\s+estimator)\b/i.test(lower)
  ) {
    return {
      content: `Ada **${explicitProjectCandidates.length} proyek** yang cocok dengan sebutan di pesan Anda. Pilih proyek yang dimaksud:`,
      blocks: [
        {
          v: 1,
          type: 'pertanyaan_dengan_tombol',
          question: 'Proyek mana yang Anda maksud?',
          helperText: 'Klik salah satu agar saya mengambil data / menyasar proyek yang benar.',
          options: explicitProjectCandidates.slice(0, 5).map((p, idx) => ({
            id: `disambig-${p.id}`,
            label: p.client_name ? `${p.name} (Owner: ${p.client_name})` : p.name,
            prompt: `${trimmed.replace(/\s+/g, ' ').trim().slice(0, 180)} (proyek: ${p.name})`,
            variant: idx === 0 ? 'primary' : 'secondary',
          })),
        },
      ],
      toolSteps: [`Disambiguasi ${explicitProjectCandidates.length} proyek cocok eksplisit`],
      modelUsed: 'Froyek Context Copilot',
      degraded: false,
    };
  }

  let targetProject: Project | null =
    (hasProjRefTag
      ? projects.find((p) => p.id === params.refs.find((r) => r.tipe === 'proyek')?.id) ?? null
      : null) ??
    (explicitProjectCandidates.length === 1 ? explicitProjectCandidates[0] : null) ??
    resolvedUniqueProj ??
    null;

  if (!targetProject && projects.length > 0 && explicitProjectCandidates.length === 0) {
    const hit = findMatchingProjectWithMeta(
      firstLineOnly,
      projects.map((p) => ({
        id: p.id,
        name: p.name,
        client_name: p.client_name ?? null,
        location: p.location ?? null,
        status: p.status ?? null,
      })),
    );
    if (hit.project && hit.ambiguousCandidates.length <= 1) {
      targetProject = projects.find((p) => p.id === hit.project!.id) ?? null;
    }
  }

  // Baru gunakan konteks halaman / riwayat percakapan BILA tidak ada penyebutan proyek eksplisit di teks
  if (!targetProject && explicitProjectCandidates.length === 0) {
    targetProject = focus.project;
  }

  const targetEstSummary =
    resolved?.existingEstimation ??
    (targetProject && focus.estimation &&
    (focus.estimation.project_id === targetProject.id || focus.estimation.converted_project_id === targetProject.id)
      ? focus.estimation
      : !targetProject
        ? focus.estimation
        : estCands.find((e) => e.project_id === targetProject!.id || e.converted_project_id === targetProject!.id) ?? null);

  if (targetProject) {
    await hydrateProjectDeepDataSafe(targetProject.id, params.orgId, params.demoActive);
  }
  const latestTwin = useWorkspaceJsonTwinStore.getState().twin ?? twin;

  const isProyekContext =
    params.pageContext.domain === 'proyek' || params.pageContext.domain === 'proyek_detail';
  const isMaterialContext = params.pageContext.domain === 'master';
  const isKeuanganContext = params.pageContext.domain === 'keuangan';
  const mentionsRapExplicitly = /\b(?:rap|rencana\s+anggaran\s+proyek|anggaran\s+pelaksanaan)\b/i.test(lower);
  const mentionsEstimatorExplicitly = /\b(?:estimator|estimasi|penawaran|sph|quotation)\b/i.test(lower);
  const mentionsPricelistExplicitly = /\b(?:pricelist|katalog\s+harga|harga\s+satuan\s+master)\b/i.test(lower);

  const buildPatchReply = (opts: {
    ops: WorkspacePatchOpInput[];
    summary: string;
    cardTitle?: string;
    introText: string;
    extraBlocks?: ChatRichBlock[];
    toolStep: string;
    quickReplies?: string[];
  }): CopilotResponsePayload | null => {
    const activeTwin = useWorkspaceJsonTwinStore.getState().twin ?? latestTwin;
    const prepared = prepareWorkspaceJsonPatch({
      twin: activeTwin,
      envelope: {
        baseRev: activeTwin.meta.rev,
        idempotencyKey: `det-ws-${params.sessionId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        summary: opts.summary,
        ops: opts.ops,
      },
      readOnlyAiMode: params.readOnlyAiMode,
      cardTitle: opts.cardTitle,
    });
    if (!prepared.ok || !prepared.actionCard) {
      const errText =
        prepared.errorMessage ||
        'Perubahan tidak dapat disiapkan karena ditolak aturan keamanan 8-Gate Firewall.';
      return {
        content: errText,
        blocks: [{ v: 1, type: 'teks', content: errText }],
        toolSteps: [`8-Gate Firewall menolak: ${prepared.validation.errorCode || 'DITOLAK'}`],
        modelUsed: 'Froyek Workspace JSON Firewall',
        degraded: false,
      };
    }
    return {
      content: opts.introText,
      blocks: [
        { v: 1, type: 'teks', content: opts.introText },
        ...(opts.extraBlocks ?? []),
        prepared.actionCard,
      ],
      toolSteps: [opts.toolStep, `8-Gate JSON Firewall lolos (${activeTwin.meta.rev})`],
      modelUsed: 'Froyek Workspace JSON Copilot',
      degraded: false,
      quickReplies: opts.quickReplies,
    };
  };

  // A0-0. PENYEMPURNAAN DRAF MULTI-GILIRAN ("ganti nominal jadi 350rb", "bukan, maksudku proyek Ruko Karet", "maaf keliru...")
  const looksLikeDraftFollowUp =
    /(?:^|\b)(?:bukan[\s,]|maksudku|maaf\s+(?:keliru|salah)|eh\s+maaf|salah\s+(?:ketik|pilih|input)|ralat|koreksi|revisi|(?:di)?pindah(?:in|kan)?|ganti(?:in)?|ubah(?:in)?|nominalnya|jumlahnya|harganya|proyeknya)\b/i.test(
      trimmed,
    ) &&
    (/(?:barusan|tadi|sebelumnya|yang\s+tadi)/i.test(lower) ||
      /^(?:bukan[\s,]|maksudku|eh\s+maaf|maaf\s+(?:keliru|salah)|ralat|koreksi|revisi|ganti|ubah|nominalnya|jumlahnya|harganya|proyeknya|yang\s+barusan|salah\s+(?:input|pilih))/i.test(
        trimmed,
      ) ||
      /\b(?:di)?pindah(?:in|kan)?\b[\s\S]*\b(?:proyek|ke)\b/i.test(lower));
  if (looksLikeDraftFollowUp) {
    const sessMsgs = useChatWorkspaceStore.getState().messagesBySession[params.sessionId] ?? [];
    let latestPendingCard: ChatActionCardBlock | null = null;
    for (let i = sessMsgs.length - 1; i >= 0 && !latestPendingCard; i -= 1) {
      const blks = sessMsgs[i]?.blocks ?? [];
      for (let j = blks.length - 1; j >= 0; j -= 1) {
        const b = blks[j];
        if (b.type === 'kartu_tindakan' && b.status === 'menunggu') {
          latestPendingCard = b;
          break;
        }
      }
    }
    if (latestPendingCard && !params.readOnlyAiMode) {
      const nextPayload: Record<string, unknown> = { ...(latestPendingCard.payload ?? {}) };
      const amtHit = trimmed.match(
        /(?:rp\.?\s*\d[\d.,]*(?:\s*(?:jt|juta|rb|ribu|k))?|\b\d+(?:[.,]\d+)?\s*(?:jt|juta|rb|ribu|k)\b|\b\d{1,3}(?:\.\d{3})+\b|\b\d{5,}\b)/i,
      );
      const revisedAmount = amtHit ? parseRupiahToken(amtHit[0]) : 0;
      const changes: string[] = [];

      if (revisedAmount > 0) {
        if ('amount' in nextPayload) nextPayload.amount = revisedAmount;
        if ('amount_rp' in nextPayload) nextPayload.amount_rp = revisedAmount;
        if ('estimatedTotal' in nextPayload) nextPayload.estimatedTotal = revisedAmount;
        if (nextPayload.envelope && typeof nextPayload.envelope === 'object') {
          const env = JSON.parse(JSON.stringify(nextPayload.envelope)) as { ops?: Array<{ value?: Record<string, unknown> }> };
          for (const op of env.ops ?? []) {
            if (op.value && 'amount_rp' in op.value) op.value.amount_rp = revisedAmount;
            if (op.value && 'unit_price_rp' in op.value) op.value.unit_price_rp = revisedAmount;
            if (op.value && 'selling_price_rp' in op.value) op.value.selling_price_rp = revisedAmount;
          }
          nextPayload.envelope = env;
        }
        changes.push(`nominal -> ${fmtIdr(revisedAmount)}`);
      }
      if (targetProject) {
        if ('projectId' in nextPayload || 'projectName' in nextPayload) {
          nextPayload.projectId = targetProject.id;
          nextPayload.projectName = targetProject.name;
        }
        changes.push(`proyek -> ${targetProject.name}`);
      }
      if (changes.length > 0) {
        const updatedCard: ChatActionCardBlock = {
          ...latestPendingCard,
          actionId: `${latestPendingCard.actionId}-rev-${Date.now()}`,
          title: `${latestPendingCard.title.replace(/\s*\(revisi.*\)$/i, '')} (revisi: ${changes.join(', ')})`,
          preview: `${latestPendingCard.preview} · Diperbarui (${changes.join(', ')})`,
          payload: nextPayload,
          status: 'menunggu',
        };
        const msgText = `Baik, saya perbarui draf sebelumnya (${changes.join(', ')}). Tekan **Setujui & jalankan** untuk menyimpannya.`;
        return {
          content: msgText,
          blocks: [{ v: 1, type: 'teks', content: msgText }, updatedCard],
          toolSteps: [`Perbarui draf tertunda multi-giliran: ${changes.join(', ')}`],
          modelUsed: 'Froyek Draft Copilot',
          degraded: false,
        };
      }
    }
  }

  // A0-1. BUAT PROYEK BARU ("buat proyek baru Renovasi Cafe Kemang owner Pak Budi lokasi Kemang anggaran 150 juta")
  const createProjMatch = trimmed.match(
    /^(?:tolong\s+|bantu\s+)?(?:buat(?:kan)?|bikin(?:kan)?|tambah(?:kan)?)\s+(?:proyek|project)(?:\s+baru)?\s*[:\-]?\s+(.+)$/i,
  );
  if (
    createProjMatch &&
    !mentionsEstimatorExplicitly &&
    !mentionsRapExplicitly &&
    !/\b(tahapan|work\s*item|tugas|todo)\b/i.test(lower)
  ) {
    const rest = createProjMatch[1].trim();
    const ownerMatch = rest.match(
      /\b(?:owner|klien|client|pemilik|milik)\s*[:\-]?\s*([A-Za-zÀ-ÿ0-9.\s]{2,45}?)(?=\s+\b(?:lokasi|alamat|di|anggaran|budget|nilai|mulai|start)\b|$)/i,
    );
    const locMatch = rest.match(
      /\b(?:lokasi|alamat)\s*[:\-]?\s*([A-Za-zÀ-ÿ0-9.,\-\s]{2,55}?)(?=\s+\b(?:owner|klien|anggaran|budget|nilai|mulai)\b|$)/i,
    );
    const budgetMatch = rest.match(
      /\b(?:anggaran|budget|nilai(?:\s+kontrak)?)\s*[:\-]?\s*(?:rp\.?\s*)?([\d.,]+\s*(?:jt|juta|rb|ribu|k)?)/i,
    );
    const initialBudget = budgetMatch ? parseRupiahToken(budgetMatch[1]) : 0;
    const rawName = rest
      .replace(/\b(?:owner|klien|client|pemilik|milik)\s*[:\-]?\s*[A-Za-zÀ-ÿ0-9.\s]{2,45}?(?=\s+\b(?:lokasi|alamat|di|anggaran|budget|nilai|mulai|start)\b|$)/i, ' ')
      .replace(/\b(?:lokasi|alamat)\s*[:\-]?\s*[A-Za-zÀ-ÿ0-9.,\-\s]{2,55}?(?=\s+\b(?:owner|klien|anggaran|budget|nilai|mulai)\b|$)/i, ' ')
      .replace(/\b(?:anggaran|budget|nilai(?:\s+kontrak)?)\s*[:\-]?\s*(?:rp\.?\s*)?[\d.,]+\s*(?:jt|juta|rb|ribu|k)?/i, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[:\-–\s]+|[:\-–\s]+$/g, '')
      .trim();
    const projName = cleanText(rawName || rest, 110);
    if (projName.length >= 2) {
      const ownerName = ownerMatch ? cleanText(ownerMatch[1], 80) : null;
      const location = locMatch ? cleanText(locMatch[1], 100) : null;
      return buildPatchReply({
        ops: [
          {
            op: 'append_item',
            path: '/projects/-',
            value: {
              name: projName,
              ...(ownerName ? { owner_name: ownerName } : {}),
              ...(location ? { location } : {}),
              ...(initialBudget > 0 ? { initial_budget_rp: initialBudget } : {}),
              status: 'active',
            },
          },
        ],
        summary: `Membuat proyek baru "${projName}"${ownerName ? ` (Owner: ${ownerName})` : ''}.`,
        cardTitle: `Buat Proyek Baru: ${projName}`,
        introText: `Saya siapkan pembuatan proyek baru **"${projName}"**${ownerName ? ` · Owner: **${ownerName}**` : ''}${location ? ` · Lokasi: **${location}**` : ''}${initialBudget > 0 ? ` · Anggaran awal **${fmtIdr(initialBudget)}**` : ''}. Tekan **Setujui & jalankan** untuk menyimpannya.`,
        toolStep: `Siapkan pembuatan proyek baru di /projects/-`,
      });
    }
  }

  // A0-2. RAP PROYEK: Baca, Tambah (1 baris / multi-baris / konteks Proyek & RAP), Ubah, & Hapus
  const asksRapRead =
    (mentionsRapExplicitly &&
      /\b(apa|isi(?:nya)?|rincian|detail|daftar|lihat|cek|tampilkan|baca(?:kan)?|sebut(?:kan)?|perlihatkan|absen(?:in|kan)?|komponen|pos\s+kebutuhan|berapa|total)\b/i.test(lower) &&
      !/\b(tambah(?:kan|in)?|masukkan|masukin|input|ubah|ganti|revisi|hapus(?:kan)?|keluarkan|buang|hilangkan)\b/i.test(lower)) ||
    (isProyekContext &&
      Boolean(targetProject) &&
      !mentionsEstimatorExplicitly &&
      /^(?:isi\s+rap|rincian\s+anggaran|daftar\s+rap|apa\s+isi\s+anggarannya)\??$/i.test(trimmed));

  if (asksRapRead && targetProject) {
    const hydratedRapMap = await ensureRapItemsHydrated(targetProject.id, params.demoActive);
    const projTwin = useWorkspaceJsonTwinStore.getState().twin?.projects[targetProject.id] ?? latestTwin.projects[targetProject.id];
    const rapList = Object.values(hydratedRapMap);
    const totalRap =
      rapList.length > 0
        ? rapList.reduce((s, r) => s + r.subtotal_rp, 0)
        : Number(projTwin?.rap_summary?.total_planned_rp ?? targetProject.total_budget_planned ?? 0);
    const spentRp = Number(targetProject.spent_amount) || 0;
    const summary =
      rapList.length > 0
        ? `Proyek **${targetProject.name}**${targetProject.client_name ? ` (Owner: **${targetProject.client_name}**)` : ''} memiliki **${rapList.length} item RAP** dengan total anggaran rencana **${fmtIdr(totalRap)}** (terpakai **${fmtIdr(spentRp)}**, sisa **${fmtIdr(totalRap - spentRp)}**).`
        : `Proyek **${targetProject.name}** memiliki anggaran rencana **${fmtIdr(totalRap)}**, namun belum ada rincian baris item RAP yang tercatat. Anda bisa mengetik *"tambahkan rap ${targetProject.name}: semen 50 sak @ 65rb"* untuk mengisinya.`;
    const blocks: ChatRichBlock[] = [{ v: 1, type: 'teks', content: summary }];
    if (rapList.length > 0) {
      blocks.push({
        v: 1,
        type: 'tabel',
        title: `Rincian RAP · ${targetProject.name}`,
        exportFileName: `rap-${targetProject.code || targetProject.id}.csv`,
        columns: [
          { key: 'nama', label: 'Item RAP' },
          { key: 'tipe', label: 'Tipe' },
          { key: 'qty', label: 'Volume' },
          { key: 'harga', label: 'Harga Satuan', align: 'right', numeric: true },
          { key: 'subtotal', label: 'Subtotal', align: 'right', numeric: true },
        ],
        rows: rapList.map((r) => ({
          nama: sanitizeUntrustedDbName(r.name, 110),
          tipe: r.type,
          qty: `${r.qty} ${r.unit}`,
          harga: r.unit_price_rp,
          subtotal: r.subtotal_rp,
        })),
      });
    }
    blocks.push({
      v: 1,
      type: 'tautan_halaman',
      label: `Buka Proyek & RAP ${targetProject.name}`,
      route: `/app/projects/${targetProject.id}`,
      description: 'Kelola rincian RAP dan realisasi anggaran proyek.',
    });
    return {
      content: summary,
      blocks,
      toolSteps: [`Baca /projects/${targetProject.id}/rap_items (${rapList.length} item)`],
      modelUsed: 'Froyek RAP Copilot',
      degraded: false,
      quickReplies: [`Sisa anggaran ${targetProject.name}`, `Tahapan pekerjaan ${targetProject.name}`],
    };
  }

  // Hapus / Ubah item RAP (ketika menyebut "rap" ATAU konteks dropdown = Proyek & RAP dan item ditemukan di rap_items)
  const removeRapMatch =
    trimmed.match(
      /^(?:tolong\s+|coba\s+|bisa\s+)?(?:hapus(?:kan)?|keluarkan|buang|hilangkan)\s+(?:item\s+|baris\s+|pos\s+)?(.+?)(?:\s+(?:di|dari|pada)\s+(?:daftar\s+)?(?:rap|anggaran\s+pelaksanaan)\b.*)?$/i,
    ) ??
    (mentionsRapExplicitly && /\b(buang|hapus(?:kan)?|keluarkan|hilangkan)\b/i.test(lower)
      ? trimmed.match(/^(.+?)\s+(?:di|dari|pada)\s+(?:daftar\s+)?(?:rap|anggaran\s+pelaksanaan)\b/i)
      : null);
  if (
    removeRapMatch &&
    targetProject &&
    (mentionsRapExplicitly || (isProyekContext && !mentionsEstimatorExplicitly)) &&
    !/\b(semua|seluruh|database)\b/i.test(lower)
  ) {
    const projEsc = escapeRegExpLiteral(targetProject.name.trim());
    const kw = removeRapMatch[1]
      .replace(new RegExp(`\\b(?:di|dari|pada|untuk)\\s+(?:daftar\\s+)?(?:(?:rap|anggaran(?:\\s+pelaksanaan)?)\\s+)?(?:proyek\\s+|project\\s+)?${projEsc}\\b.*$`, 'i'), '')
      .replace(new RegExp(`\\b${projEsc}\\b`, 'gi'), ' ')
      .replace(/\b(?:di|dari|pada|untuk)\s+(?:daftar\s+)?(?:rap|anggaran(?:\s+pelaksanaan)?|proyek|project)\b.*$/i, '')
      .replace(/\b(?:item|baris|pos|rap)\b/gi, ' ')
      .replace(/[?.!,]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    const rapItemsMap = await ensureRapItemsHydrated(targetProject.id, params.demoActive);
    const matchedRap = kw.length >= 2
      ? Object.values(rapItemsMap).find((r) => r.name.toLowerCase().includes(kw) || kw.includes(r.name.toLowerCase()))
      : undefined;
    if (matchedRap) {
      return buildPatchReply({
        ops: [
          {
            op: 'soft_remove_item',
            path: `/projects/${targetProject.id}/rap_items/${matchedRap.id}`,
          },
        ],
        summary: `Keluarkan item RAP "${matchedRap.name}" dari proyek ${targetProject.name}.`,
        cardTitle: `Keluarkan "${matchedRap.name}" dari RAP ${targetProject.name}`,
        introText: `Item RAP **"${matchedRap.name}"** (${fmtIdr(matchedRap.subtotal_rp)}) pada proyek **${targetProject.name}** siap dikeluarkan. Tekan **Setujui & jalankan** (dapat di-Undo).`,
        toolStep: `Cocokkan item RAP /projects/${targetProject.id}/rap_items/${matchedRap.id}`,
      });
    }
  }

  const updateRapMatch = trimmed.match(
    /^(?:tolong\s+|coba\s+)?(?:ubah|ganti|revisi|update)\s+(?:harga\s+|nilai\s+)?(.+?)\s+(?:menjadi|jadi|ke)\s+(?:rp\.?\s*)?([\d.,]+(?:\s*(?:jt|juta|rb|ribu|k))?)(?:\s+(?:di|pada)\s+rap\b.*)?$/i,
  );
  if (
    updateRapMatch &&
    targetProject &&
    (mentionsRapExplicitly || (isProyekContext && !mentionsEstimatorExplicitly)) &&
    !/\b(progres|progress)\b/i.test(updateRapMatch[1])
  ) {
    const kw = updateRapMatch[1]
      .replace(/\b(?:di|dari|pada|untuk)\s+(?:rap|anggaran|proyek|project)\b.*$/i, '')
      .replace(/\b(?:item|baris|di|pada|rap)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    const newUnitPrice = parseRupiahToken(updateRapMatch[2]);
    const rapItemsMap = latestTwin.projects[targetProject.id]?.rap_items ?? {};
    const matchedRap =
      newUnitPrice > 0 && kw.length >= 2
        ? Object.values(rapItemsMap).find((r) => r.name.toLowerCase().includes(kw))
        : undefined;
    if (matchedRap) {
      return buildPatchReply({
        ops: [
          {
            op: 'update_fields',
            path: `/projects/${targetProject.id}/rap_items/${matchedRap.id}`,
            value: { unit_price_rp: newUnitPrice },
          },
        ],
        summary: `Ubah harga satuan RAP "${matchedRap.name}" menjadi ${fmtIdr(newUnitPrice)}.`,
        cardTitle: `Ubah Harga RAP "${matchedRap.name}" → ${fmtIdr(newUnitPrice)}`,
        introText: `Saya siapkan perubahan harga satuan **"${matchedRap.name}"** di RAP **${targetProject.name}** dari **${fmtIdr(matchedRap.unit_price_rp)}** menjadi **${fmtIdr(newUnitPrice)}**.`,
        toolStep: `Ubah /projects/${targetProject.id}/rap_items/${matchedRap.id}`,
      });
    }
  }

  // Tambah item RAP (eksplisit menyebut "rap" ATAU konteks dropdown = Proyek & RAP dengan daftar item berharga tanpa kata realisasi/beli/bayar)
  const isExplicitRapAppend =
    mentionsRapExplicitly &&
    /\b(tambah(?:kan|in)?|masukkan|masukin|input|buat(?:kan)?|isi(?:kan)?)\b/i.test(lower);
  const isContextualRapList =
    isProyekContext &&
    !mentionsEstimatorExplicitly &&
    !mentionsPricelistExplicitly &&
    !/\b(beli|bayar|realisasi|pengeluaran|keluar\s+uang|kemarin|tadi|terima|dp|termin|pelunasan|hutang|piutang|progres|progress|tahapan|tugas|todo)\b/i.test(
      lower,
    ) &&
    (/\b(tambah(?:kan|in)?|masukkan|masukin|input|anggaran)\b/i.test(lower) || trimmed.includes('\n')) &&
    /(?:@|rp\.?\s*\d|\d+\s*(?:rb|ribu|jt|juta|k)\b|\d{1,3}(?:\.\d{3})+)/i.test(lower);

  if ((isExplicitRapAppend || isContextualRapList) && targetProject) {
    const parsedRapRows = parseRapItemsFromPrompt(trimmed);
    if (parsedRapRows.length > 0) {
      const rapTotal = parsedRapRows.reduce((s, r) => s + r.subtotal_rp, 0);
      const ops: WorkspacePatchOpInput[] = parsedRapRows.map((r) => ({
        op: 'append_item',
        path: `/projects/${targetProject!.id}/rap_items/-`,
        value: {
          name: r.name,
          type: r.type,
          qty: r.qty,
          unit: r.unit,
          unit_price_rp: r.unit_price_rp,
          ...(r.notes ? { notes: r.notes } : {}),
        },
      }));
      const previewTable: ChatRichBlock = {
        v: 1,
        type: 'tabel',
        title: `Pratinjau Penambahan RAP · ${targetProject.name}`,
        columns: [
          { key: 'nama', label: 'Item RAP' },
          { key: 'tipe', label: 'Kategori' },
          { key: 'qty', label: 'Volume' },
          { key: 'harga', label: 'Harga Satuan', align: 'right', numeric: true },
          { key: 'subtotal', label: 'Subtotal', align: 'right', numeric: true },
        ],
        rows: parsedRapRows.map((r) => ({
          nama: r.name,
          tipe: r.type,
          qty: `${r.qty} ${r.unit}`,
          harga: r.unit_price_rp,
          subtotal: r.subtotal_rp,
        })),
      };
      return buildPatchReply({
        ops,
        summary: `Menambahkan ${parsedRapRows.length} item RAP (+${fmtIdr(rapTotal)}) ke proyek ${targetProject.name}.`,
        cardTitle: `Tambahkan ${parsedRapRows.length} item ke RAP ${targetProject.name} (+${fmtIdr(rapTotal)})`,
        introText: `Saya menyiapkan **${parsedRapRows.length} item RAP** senilai **${fmtIdr(rapTotal)}** untuk proyek **${targetProject.name}**${targetProject.client_name ? ` (Owner: **${targetProject.client_name}**)` : ''}. Tekan **Setujui & jalankan** untuk menyimpan ke RAP dan menyinkronkan anggaran proyek.`,
        extraBlocks: [previewTable],
        toolStep: `Urai ${parsedRapRows.length} item RAP -> /projects/${targetProject.id}/rap_items/-`,
      });
    }
  }

  // A0-3. PEMASUKAN PROYEK (DP / TERMIN / PELUNASAN) & HUTANG / PIUTANG
  const incomeMatch =
    trimmed.match(
      /\b(?:catat(?:kan)?(?:\s+pemasukan)?|terima(?:\s+transfer|\s+pembayaran|\s+uang)?|penerimaan|transfer|masuk(?:\s+uang|\s+pembayaran|\s+data)?|input|masukin|masukkan|dibukukan|cair)\b[\s\S]*?\b(dp|uang\s+muka|termin(?:\s*(?:\d+|tahap\s*\w+))?|pelunasan|retensi)\b/i,
    ) ??
    trimmed.match(
      /\b(dp|uang\s+muka|termin(?:\s*(?:\d+|tahap\s*\w+))?|pelunasan|retensi)\b[\s\S]*?\b(?:masuk|diterima|dicatat|dibukukan|dari|sebesar|senilai|cair|transfer|nominal)\b/i,
    );
  if (incomeMatch) {
    const amountMatch = trimmed.match(
      /(?:rp\.?\s*\d[\d.,]*(?:\s*(?:jt|juta|rb|ribu|k))?|\b\d+(?:[.,]\d+)?\s*(?:jt|juta|rb|ribu|k)\b|\b\d{1,3}(?:\.\d{3})+\b|\b\d{5,}\b)/i,
    );
    const amountRp = amountMatch ? parseRupiahToken(amountMatch[0]) : 0;
    if (amountRp > 0 && targetProject) {
      const rawCat = incomeMatch[1].toLowerCase();
      const category = rawCat.startsWith('dp') || rawCat.includes('muka')
        ? 'dp'
        : rawCat.startsWith('pelunasan')
          ? 'pelunasan'
          : rawCat.startsWith('retensi')
            ? 'retensi'
            : 'termin';
      return buildPatchReply({
        ops: [
          {
            op: 'append_item',
            path: `/projects/${targetProject.id}/incomes/-`,
            value: {
              amount_rp: amountRp,
              category,
              description: cleanText(trimmed, 130),
            },
          },
        ],
        summary: `Mencatat penerimaan ${category.toUpperCase()} sebesar ${fmtIdr(amountRp)} untuk proyek ${targetProject.name}.`,
        cardTitle: `Catat Penerimaan ${category.toUpperCase()} ${targetProject.name}: ${fmtIdr(amountRp)}`,
        introText: `Saya siapkan pencatatan pemasukan **${category.toUpperCase()}** sebesar **${fmtIdr(amountRp)}** pada proyek **${targetProject.name}**${targetProject.client_name ? ` (Owner: **${targetProject.client_name}**)` : ''}. Tekan **Setujui & jalankan** untuk membukukan ke kas & proyek.`,
        toolStep: `Siapkan /projects/${targetProject.id}/incomes/-`,
      });
    }
    if (amountRp > 0 && !targetProject && projects.length > 0) {
      return {
        content: `Saya membaca rencana pemasukan sebesar **${fmtIdr(amountRp)}**. Pilih proyek tujuan untuk menerbitkan kartu konfirmasi:`,
        blocks: [
          {
            v: 1,
            type: 'pertanyaan_dengan_tombol',
            question: 'Untuk proyek mana DP / termin ini masuk?',
            options: projects.slice(0, 5).map((p, idx) => ({
              id: `inc-proj-${p.id}`,
              label: p.client_name ? `${p.name} (${p.client_name})` : p.name,
              prompt: `${trimmed} proyek ${p.name}`,
              variant: idx === 0 ? 'primary' : 'secondary',
            })),
          },
        ],
        toolSteps: ['Menunggu pemilihan proyek untuk pencatatan pemasukan'],
        modelUsed: 'Froyek Finance Copilot',
        degraded: false,
      };
    }
  }

  const debtWriteMatch = trimmed.match(
    /^(?:tolong\s+|bantu\s+)?(?:catat|tambah(?:kan)?|buat(?:kan)?|rekam)\s+(hutang|utang|piutang)\s+(?:ke|kepada|dari|klien|vendor|toko)?\s*([A-Za-zÀ-ÿ0-9.&'\-\s]{2,45}?)\s+(?:sebesar\s+)?(rp\.?\s*\d[\d.,]*(?:\s*(?:jt|juta|rb|ribu|k))?|\d+(?:[.,]\d+)?\s*(?:jt|juta|rb|ribu|k)|\d{1,3}(?:\.\d{3})+)(.*)$/i,
  );
  if (debtWriteMatch) {
    const kindWord = debtWriteMatch[1].toLowerCase();
    const isPayable = kindWord === 'hutang' || kindWord === 'utang';
    const partyName = cleanText(
      debtWriteMatch[2].replace(/\b(sebesar|senilai|untuk|proyek|project)\b/gi, '').trim(),
      90,
    );
    const amountRp = parseRupiahToken(debtWriteMatch[3]);
    const tail = debtWriteMatch[4] || '';
    const dueMatch = tail.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    if (partyName.length >= 2 && amountRp > 0) {
      return buildPatchReply({
        ops: [
          {
            op: 'append_item',
            path: isPayable ? '/finance/payables/-' : '/finance/receivables/-',
            value: {
              party_name: partyName,
              amount_rp: amountRp,
              ...(targetProject ? { project_id: targetProject.id } : {}),
              ...(dueMatch ? { due_date: dueMatch[1] } : {}),
              notes: cleanText(trimmed, 140),
            },
          },
        ],
        summary: isPayable
          ? `Mencatat hutang ke ${partyName} sebesar ${fmtIdr(amountRp)}.`
          : `Mencatat piutang dari ${partyName} sebesar ${fmtIdr(amountRp)}.`,
        cardTitle: isPayable
          ? `Catat Hutang ke ${partyName}: ${fmtIdr(amountRp)}`
          : `Catat Piutang dari ${partyName}: ${fmtIdr(amountRp)}`,
        introText: isPayable
          ? `Saya siapkan pencatatan **hutang** ke **${partyName}** sebesar **${fmtIdr(amountRp)}**${targetProject ? ` (terkait proyek **${targetProject.name}**)` : ''}.`
          : `Saya siapkan pencatatan **piutang** dari **${partyName}** sebesar **${fmtIdr(amountRp)}**${targetProject ? ` (terkait proyek **${targetProject.name}**)` : ''}.`,
        toolStep: `Siapkan ${isPayable ? '/finance/payables/-' : '/finance/receivables/-'}`,
      });
    }
  }

  // A0-4. TAHAPAN PEKERJAAN (WORK ITEMS / GANTT) & UBAH FIELD PROYEK
  const asksWorkItemsRead =
    Boolean(targetProject) &&
    /\b(tahapan(?:\s+pekerjaan)?|jadwal\s+pekerjaan|work\s*items?|gantt)\b/i.test(lower) &&
    !/\b(tambah(?:kan)?|buat(?:kan)?|ubah|update|hapus)\b/i.test(lower);
  if (asksWorkItemsRead && targetProject) {
    const wiList = Object.values(latestTwin.projects[targetProject.id]?.work_items ?? {});
    const summary =
      wiList.length > 0
        ? `Proyek **${targetProject.name}** memiliki **${wiList.length} tahapan pekerjaan** terjadwal.`
        : `Belum ada tahapan pekerjaan (Gantt) yang tercatat pada proyek **${targetProject.name}**.`;
    const blocks: ChatRichBlock[] = [{ v: 1, type: 'teks', content: summary }];
    if (wiList.length > 0) {
      blocks.push({
        v: 1,
        type: 'tabel',
        title: `Tahapan Pekerjaan · ${targetProject.name}`,
        columns: [
          { key: 'nama', label: 'Tahapan' },
          { key: 'status', label: 'Status' },
          { key: 'progres', label: 'Progres' },
          { key: 'jadwal', label: 'Jadwal' },
        ],
        rows: wiList.map((w) => ({
          nama: w.name,
          status: w.status,
          progres: `${w.progress_pct}%`,
          jadwal:
            w.planned_start && w.planned_end ? `${w.planned_start} s/d ${w.planned_end}` : w.planned_start || '-',
        })),
      });
    }
    return {
      content: summary,
      blocks,
      toolSteps: [`Baca /projects/${targetProject.id}/work_items (${wiList.length} tahapan)`],
      modelUsed: 'Froyek Schedule Copilot',
      degraded: false,
    };
  }

  const addWorkItemMatch = trimmed.match(
    /^(?:tolong\s+|bantu\s+)?(?:tambah(?:kan)?|buat(?:kan)?)\s+(?:tahapan(?:\s+pekerjaan)?|jadwal\s+pekerjaan|work\s*item)\s*[:\-]?\s+(.+)$/i,
  );
  if (addWorkItemMatch && targetProject) {
    const wiName = cleanText(
      addWorkItemMatch[1]
        .replace(/\b(?:di|pada|untuk)\s+(?:proyek|project)\s+[A-Za-zÀ-ÿ0-9\s-]+$/i, '')
        .trim(),
      120,
    );
    if (wiName.length >= 2) {
      return buildPatchReply({
        ops: [
          {
            op: 'append_item',
            path: `/projects/${targetProject.id}/work_items/-`,
            value: {
              name: wiName,
              status: 'pending',
              progress_pct: 0,
            },
          },
        ],
        summary: `Menambahkan tahapan pekerjaan "${wiName}" ke proyek ${targetProject.name}.`,
        cardTitle: `Tambah Tahapan "${wiName}" · ${targetProject.name}`,
        introText: `Saya siapkan tahapan pekerjaan baru **"${wiName}"** pada proyek **${targetProject.name}**.`,
        toolStep: `Siapkan /projects/${targetProject.id}/work_items/-`,
      });
    }
  }

  const updateProjLocMatch = trimmed.match(
    /^(?:tolong\s+|coba\s+)?(?:ubah|ganti|update|set)\s+(lokasi|status|nama\s+owner|owner)\s+(?:proyek|project)?\s*([A-Za-zÀ-ÿ0-9\s-]{0,35}?)\s+(?:menjadi|jadi|ke)\s+(.+)$/i,
  );
  if (updateProjLocMatch && targetProject && !mentionsEstimatorExplicitly) {
    const fieldKind = updateProjLocMatch[1].toLowerCase();
    const newVal = cleanText(updateProjLocMatch[3], 120);
    if (newVal.length >= 2) {
      const patchValue: Record<string, unknown> =
        fieldKind === 'lokasi'
          ? { location: newVal }
          : fieldKind === 'status'
            ? { status: newVal.toLowerCase() }
            : { owner_name: newVal };
      return buildPatchReply({
        ops: [
          {
            op: 'update_fields',
            path: `/projects/${targetProject.id}`,
            value: patchValue,
          },
        ],
        summary: `Memperbarui ${fieldKind} proyek ${targetProject.name} menjadi "${newVal}".`,
        cardTitle: `Ubah ${fieldKind} ${targetProject.name} → ${newVal}`,
        introText: `Saya siapkan perubahan **${fieldKind}** proyek **${targetProject.name}** menjadi **"${newVal}"**.`,
        toolStep: `Siapkan /projects/${targetProject.id}`,
      });
    }
  }

  // A0-5. MATERIAL & PRICELIST MASTER (Baca, Tambah, Ubah Harga — Aturan Besi #4: Owner-only + persetujuan)
  const asksPricelistRead =
    (mentionsPricelistExplicitly || isMaterialContext) &&
    /\b(daftar|isi|lihat|cek|tampilkan|cari|harga)\b/i.test(lower) &&
    !/\b(tambah(?:kan)?|buat(?:kan)?|ubah|ganti|update|hapus)\b/i.test(lower);
  if (asksPricelistRead) {
    const plItems = Object.values(latestTwin.pricelist);
    const searchKw = trimmed
      .replace(/\b(daftar|isi|lihat|cek|tampilkan|cari|harga|pricelist|katalog|material|master|di|ke|pada|untuk|dari|dengan|proyek|project|saya|kami|berapa|brp|total|sisa|apa|saja|yang|ada|tolong|coba|bantu|dong|nih|itu|ini)\b/gi, ' ')
      .replace(/[?!.,]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    const filtered = searchKw.length >= 2
      ? plItems.filter(
          (p) =>
            p.name.toLowerCase().includes(searchKw) ||
            (p.product || '').toLowerCase().includes(searchKw) ||
            p.category.toLowerCase().includes(searchKw),
        )
      : plItems;
    const shown = filtered.slice(0, 15);
    const summary =
      shown.length > 0
        ? `Ditemukan **${filtered.length} item katalog Pricelist**${searchKw ? ` untuk pencarian **"${searchKw}"**` : ''}.`
        : `Belum ditemukan item Pricelist${searchKw ? ` yang cocok dengan **"${searchKw}"**` : ''}. Anda bisa menambahkannya dengan mengetik *"tambah pricelist HPL Taco Rp 285.000 per lembar"*.`;
    const blocks: ChatRichBlock[] = [{ v: 1, type: 'teks', content: summary }];
    if (shown.length > 0) {
      blocks.push({
        v: 1,
        type: 'tabel',
        title: 'Katalog Harga Satuan (Pricelist)',
        columns: [
          { key: 'nama', label: 'Material / Pekerjaan' },
          { key: 'kategori', label: 'Kategori' },
          { key: 'satuan', label: 'Satuan' },
          { key: 'harga', label: 'Harga Jual', align: 'right', numeric: true },
        ],
        rows: shown.map((p) => ({
          nama: p.product ? `${p.name} (${p.product})` : p.name,
          kategori: p.category,
          satuan: p.unit,
          harga: p.selling_price_rp,
        })),
      });
    }
    return {
      content: summary,
      blocks,
      toolSteps: [`Baca /pricelist (${shown.length}/${plItems.length} item)`],
      modelUsed: 'Froyek Pricelist Copilot',
      degraded: false,
    };
  }

  const addPricelistMatch = trimmed.match(
    /^(?:tolong\s+|bantu\s+)?(?:tambah(?:kan)?|masukkan|input|buat(?:kan)?)\s+(?:item\s+)?(?:pricelist|katalog\s+harga)(?:\s+baru)?\s*[:\-]?\s+(.+)$/i,
  );
  if (addPricelistMatch || (isMaterialContext && /^(?:tambah(?:kan)?|input)\s+(.+?)\s+(?:rp\.?\s*\d|\d+\s*(?:rb|ribu|jt|juta))/i.test(trimmed))) {
    const body = addPricelistMatch
      ? addPricelistMatch[1].trim()
      : trimmed.replace(/^(?:tambah(?:kan)?|input)\s+/i, '').trim();
    const priceMatch = body.match(
      /(?:@\s*)?(rp\.?\s*\d[\d.,]*(?:\s*(?:jt|juta|rb|ribu|k))?|\d+(?:[.,]\d+)?\s*(?:jt|juta|rb|ribu|k)|\d{1,3}(?:\.\d{3})+)/i,
    );
    const sellingPrice = priceMatch ? parseRupiahToken(priceMatch[1]) : 0;
    const unitMatch = body.match(/\b(?:per|\/)\s*(lembar|lbr|sak|m2|m3|m|ls|pcs|buah|btg|batang|kaleng|kg|set|unit|hari)\b/i);
    const unit = unitMatch ? unitMatch[1].toLowerCase() : 'pcs';
    const itemName = cleanText(
      body
        .replace(priceMatch ? priceMatch[0] : '', ' ')
        .replace(unitMatch ? unitMatch[0] : '', ' ')
        .replace(/[@:\-–/]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
      120,
    );
    if (itemName.length >= 2 && sellingPrice > 0) {
      const cat = /\b(upah|tukang)\b/i.test(itemName)
        ? 'upah'
        : /\b(sewa|alat)\b/i.test(itemName)
          ? 'alat'
          : /\b(borongan)\b/i.test(itemName)
            ? 'borongan'
            : 'material';
      return buildPatchReply({
        ops: [
          {
            op: 'append_item',
            path: '/pricelist/-',
            value: {
              name: itemName,
              category: cat,
              unit,
              selling_price_rp: sellingPrice,
            },
          },
        ],
        summary: `Menambahkan item master Pricelist "${itemName}" (${fmtIdr(sellingPrice)}/${unit}).`,
        cardTitle: `Tambah Pricelist Master: ${itemName} (${fmtIdr(sellingPrice)}/${unit})`,
        introText: `Saya siapkan penambahan katalog **Pricelist Master** **"${itemName}"** dengan harga jual **${fmtIdr(sellingPrice)}/${unit}** (sesuai Aturan Besi #4, perubahan harga master selalu meminta persetujuan Owner).`,
        toolStep: `Siapkan /pricelist/-`,
      });
    }
  }

  const updatePricelistMatch = trimmed.match(
    /^(?:tolong\s+|coba\s+)?(?:ubah|ganti|update)\s+(?:harga\s+)?(?:pricelist|katalog\s+harga)\s+(.+?)\s+(?:menjadi|jadi|ke)\s+(?:rp\.?\s*)?([\d.,]+(?:\s*(?:jt|juta|rb|ribu|k))?)$/i,
  );
  if (updatePricelistMatch) {
    const kw = updatePricelistMatch[1].trim().toLowerCase();
    const newPrice = parseRupiahToken(updatePricelistMatch[2]);
    const matchedPl =
      newPrice > 0
        ? Object.values(latestTwin.pricelist).find((p) => p.name.toLowerCase().includes(kw))
        : undefined;
    if (matchedPl) {
      return buildPatchReply({
        ops: [
          {
            op: 'update_fields',
            path: `/pricelist/${matchedPl.id}`,
            value: { selling_price_rp: newPrice },
          },
        ],
        summary: `Mengubah harga Pricelist "${matchedPl.name}" menjadi ${fmtIdr(newPrice)}.`,
        cardTitle: `Ubah Pricelist "${matchedPl.name}" → ${fmtIdr(newPrice)}`,
        introText: `Saya siapkan perubahan harga master Pricelist **"${matchedPl.name}"** dari **${fmtIdr(matchedPl.selling_price_rp)}** menjadi **${fmtIdr(newPrice)}**.`,
        toolStep: `Siapkan /pricelist/${matchedPl.id}`,
      });
    }
  }

  // A0-6. TUGAS (TODOS): Tandai Selesai / Batalkan Tugas yang Ada
  const completeTodoMatch = trimmed.match(
    /^(?:tolong\s+)?(?:selesaikan|tandai\s+selesai|centang)\s+(?:tugas|todo|task)\s+(.+)$/i,
  );
  if (completeTodoMatch) {
    const kw = completeTodoMatch[1].trim().toLowerCase();
    const matchedTodo = Object.values(latestTwin.todos).find((t) =>
      t.title.toLowerCase().includes(kw),
    );
    if (matchedTodo) {
      return buildPatchReply({
        ops: [
          {
            op: 'update_fields',
            path: `/todos/${matchedTodo.id}`,
            value: { status: 'done' },
          },
        ],
        summary: `Menandai tugas "${matchedTodo.title}" selesai.`,
        cardTitle: `Tandai Tugas Selesai: ${matchedTodo.title}`,
        introText: `Tugas **"${matchedTodo.title}"** siap ditandai selesai (**done**).`,
        toolStep: `Siapkan /todos/${matchedTodo.id}`,
      });
    }
  }

  // A0-7. BACA REALISASI PROYEK ("apa saja realisasi biaya verita?", "daftar pengeluaran proyek karet")
  if (
    (Boolean(targetProject) || isKeuanganContext) &&
    /\b(daftar\s+realisasi|rincian\s+realisasi|realisasi\s+biaya|daftar\s+pengeluaran)\b/i.test(lower) &&
    !/\b(catat|tambah|input|masukkan|beli|bayar)\b/i.test(lower)
  ) {
    const allRecent = latestTwin.finance.realizations_recent;
    const filtered = targetProject
      ? allRecent.filter((r) => r.project_id === targetProject!.id)
      : allRecent;
    const totalSum = filtered.reduce((s, r) => s + r.total_rp, 0);
    const summary =
      filtered.length > 0
        ? `Tercatat **${filtered.length} realisasi pengeluaran terbaru**${targetProject ? ` pada proyek **${targetProject.name}**` : ''} dengan total **${fmtIdr(totalSum)}**.`
        : `Belum ada catatan realisasi pengeluaran terbaru${targetProject ? ` pada proyek **${targetProject.name}**` : ''} di ringkasan aktif.`;
    const blocks: ChatRichBlock[] = [{ v: 1, type: 'teks', content: summary }];
    if (filtered.length > 0) {
      blocks.push({
        v: 1,
        type: 'tabel',
        title: targetProject ? `Realisasi Terbaru · ${targetProject.name}` : 'Realisasi Biaya Terbaru',
        columns: [
          { key: 'tanggal', label: 'Tanggal' },
          { key: 'item', label: 'Rincian' },
          { key: 'kategori', label: 'Kategori' },
          { key: 'nominal', label: 'Nominal', align: 'right', numeric: true },
        ],
        rows: filtered.map((r) => ({
          tanggal: r.date || '-',
          item: r.item,
          kategori: r.category,
          nominal: r.total_rp,
        })),
      });
    }
    return {
      content: summary,
      blocks,
      toolSteps: [`Baca /finance/realizations_recent (${filtered.length} baris)`],
      modelUsed: 'Froyek Finance Copilot',
      degraded: false,
    };
  }

  // A. Sunting / Hapus / Ubah Item di Estimator yang ada (via Kartu Tindakan + Undo)
  const removeItemMatch = trimmed.match(
    /^(?:tolong\s+|coba\s+)?hapus(?:kan)?\s+(?:item\s+|baris\s+)?(.+?)(?:\s+(?:di|dari|pada)\s+(?:estimator|estimasi|penawaran)\b.*)?$/i,
  );
  if (
    removeItemMatch &&
    targetEstSummary &&
    !/\b(semua\s+data|database|proyek|akun|estimator)\s*$/i.test(removeItemMatch[1])
  ) {
    if (params.readOnlyAiMode) return null;
    const itemKeyword = removeItemMatch[1]
      .replace(/\b(?:di|dari|pada)\s+(?:estimator|estimasi|penawaran).*$/i, '')
      .trim()
      .toLowerCase();
    const fullEst = await fetchEstimationDetailsSafe(
      targetEstSummary.id,
      estimations,
      params.demoActive,
    );
    const currentItems = fullEst?.items ?? [];
    const matchedItem = currentItems.find((it) =>
      it.name.toLowerCase().includes(itemKeyword),
    );
    if (matchedItem && fullEst) {
      const remainingDrafts = currentItems
        .filter((it) => it.id !== matchedItem.id)
        .map((it, idx) =>
          normalizeEstimationItem({
            id: it.id,
            pricelist_item_id: it.pricelist_item_id,
            name: it.name,
            category: it.category || 'material',
            unit: it.unit,
            qty: Number(it.qty),
            hpp_per_unit: Number(it.hpp_per_unit),
            margin_pct: Number(it.margin_pct),
            selling_price_per_unit: Number(it.selling_price_per_unit),
            item_discount_pct: Number(it.item_discount_pct ?? 0),
            item_discount_amount: Number(it.item_discount_amount ?? 0),
            is_bonus: Boolean(it.is_bonus),
            included: it.included !== false,
            total_hpp: Number(it.total_hpp),
            total_selling: Number(it.total_selling),
            total_profit: Number(it.total_profit),
            sort_order: idx,
            notes: it.notes || '',
          }),
        );
      const oldTotal = Number(fullEst.total_selling_price || 0);
      const newTotal = remainingDrafts.reduce((s, it) => s + Number(it.total_selling || 0), 0);
      const actionCard: ChatActionCardBlock = {
        v: 1,
        type: 'kartu_tindakan',
        actionId: `act-est-rm-${Date.now()}`,
        title: `Hapus "${cleanText(matchedItem.name, 60)}" dari Estimator ${cleanText(fullEst.title, 50)}`,
        summary: `Menghapus 1 item dari Estimator ${fullEst.code || fullEst.title} (${fmtIdr(oldTotal)} → ${fmtIdr(newTotal)}). Bisa dibatalkan via Undo.`,
        preview: `Dihapus: ${matchedItem.name} (${fmtIdr(Number(matchedItem.total_selling || 0))}) | Total baru: ${fmtIdr(newTotal)}`,
        agentName: 'Estimator Penawaran',
        reversible: true,
        intentKey: 'update_estimation_items',
        isNeverAutonomous: false,
        isMoneyAction: false,
        allowAlwaysApprove: false,
        route: `/app/estimator/${fullEst.id}`,
        payload: {
          estimationId: fullEst.id,
          estimationCode: fullEst.code,
          title: fullEst.title,
          nextItems: remainingDrafts,
          newTotal,
          orgId: params.orgId,
        },
        status: 'menunggu',
      };
      return {
        content: `Saya temukan item **"${cleanText(matchedItem.name, 80)}"** (${fmtIdr(Number(matchedItem.total_selling || 0))}) di Estimator **${fullEst.title}**. Klik **Setujui & jalankan** untuk menghapusnya.`,
        blocks: [
          {
            v: 1,
            type: 'teks',
            content: `Item **"${cleanText(matchedItem.name, 80)}"** akan dihapus dari Estimator **${fullEst.title}** (${fullEst.code || ''}).`,
          },
          actionCard,
        ],
        toolSteps: [`Cocokkan item "${matchedItem.name}" pada Estimator ${fullEst.id}`],
        modelUsed: 'Froyek Estimator Copilot',
        degraded: false,
      };
    }
  }

  // B. Ubah harga / qty item di Estimator
  const updateItemPriceMatch = trimmed.match(
    /^(?:tolong\s+|coba\s+)?(?:ubah|ganti|revisi|update)\s+(?:harga\s+|nilai\s+)?(.+?)\s+(?:menjadi|jadi|ke)\s+(?:rp\.?\s*)?([\d.,]+(?:\s*(?:jt|juta|rb|ribu|k))?)(?:\s+(?:di|pada)\s+(?:estimator|estimasi).*)?$/i,
  );
  if (
    updateItemPriceMatch &&
    targetEstSummary &&
    !/\b(progres|progress|diskon|ppn|pajak)\b/i.test(updateItemPriceMatch[1])
  ) {
    if (params.readOnlyAiMode) return null;
    const itemKey = updateItemPriceMatch[1]
      .replace(/\b(?:di|dari|pada|untuk)\s+(?:estimator|estimasi|penawaran|proyek|project)\b.*$/i, '')
      .replace(/\bitem\s+/i, '')
      .trim()
      .toLowerCase();
    const newPrice = parseRupiahToken(updateItemPriceMatch[2]);
    if (newPrice > 0 && itemKey.length >= 2) {
      const fullEst = await fetchEstimationDetailsSafe(
        targetEstSummary.id,
        estimations,
        params.demoActive,
      );
      const currentItems = fullEst?.items ?? [];
      const matchedIdx = currentItems.findIndex((it) =>
        it.name.toLowerCase().includes(itemKey),
      );
      if (matchedIdx >= 0 && fullEst) {
        const nextItems: EstimationItemDraft[] = currentItems.map((it, idx) => {
          const baseDraft: EstimationItemDraft = {
            id: it.id,
            pricelist_item_id: it.pricelist_item_id,
            name: it.name,
            category: it.category || 'material',
            unit: it.unit,
            qty: Number(it.qty),
            hpp_per_unit: Number(it.hpp_per_unit),
            margin_pct: Number(it.margin_pct),
            selling_price_per_unit: Number(it.selling_price_per_unit),
            item_discount_pct: Number(it.item_discount_pct ?? 0),
            item_discount_amount: Number(it.item_discount_amount ?? 0),
            is_bonus: Boolean(it.is_bonus),
            included: it.included !== false,
            total_hpp: Number(it.total_hpp),
            total_selling: Number(it.total_selling),
            total_profit: Number(it.total_profit),
            sort_order: idx,
            notes: it.notes || '',
          };
          if (idx !== matchedIdx) return normalizeEstimationItem(baseDraft);
          const marginPct = Number(it.margin_pct) || 0;
          const nextHpp = hppFromSellingAndMargin(newPrice, marginPct);
          const updatedDraft: EstimationItemDraft = {
            ...baseDraft,
            selling_price_per_unit: newPrice,
            hpp_per_unit: nextHpp,
          };
          return normalizeEstimationItem({
            ...updatedDraft,
            ...calcItemRow(updatedDraft, 'selling'),
          });
        });
        const newTotal = nextItems.reduce((s, it) => s + Number(it.total_selling || 0), 0);
        const oldItem = currentItems[matchedIdx];
        const actionCard: ChatActionCardBlock = {
          v: 1,
          type: 'kartu_tindakan',
          actionId: `act-est-upd-${Date.now()}`,
          title: `Ubah harga "${cleanText(oldItem.name, 55)}" → ${fmtIdr(newPrice)}`,
          summary: `Memperbarui harga satuan pada Estimator ${fullEst.title} (${fullEst.code || ''}).`,
          preview: `${oldItem.name}: ${fmtIdr(Number(oldItem.selling_price_per_unit))} → ${fmtIdr(newPrice)} | Total baru: ${fmtIdr(newTotal)}`,
          agentName: 'Estimator Penawaran',
          reversible: true,
          intentKey: 'update_estimation_items',
          isNeverAutonomous: false,
          isMoneyAction: false,
          allowAlwaysApprove: false,
          route: `/app/estimator/${fullEst.id}`,
          payload: {
            estimationId: fullEst.id,
            estimationCode: fullEst.code,
            title: fullEst.title,
            nextItems,
            newTotal,
            orgId: params.orgId,
          },
          status: 'menunggu',
        };
        return {
          content: `Saya siapkan pembaruan harga **"${cleanText(oldItem.name, 70)}"** menjadi **${fmtIdr(newPrice)}** pada Estimator **${fullEst.title}**.`,
          blocks: [{ v: 1, type: 'teks', content: 'Periksa rincian perubahan harga di bawah:' }, actionCard],
          toolSteps: [`Hitung ulang baris item Estimator ${fullEst.id}`],
          modelUsed: 'Froyek Estimator Copilot',
          degraded: false,
        };
      }
    }
  }

  // C. Update progres proyek alami ("update progres verita jadi 75%" / "update progresnya jadi 80%")
  const progressMatch = trimmed.match(
    /\b(?:update|ubah|ganti|set|perbarui)\s+(?:progres|progress|kemajuan)(?:\s+(?:proyek|project))?(?:\s+([A-Za-zÀ-ÿ0-9\s-]{2,40}?))?\s+(?:menjadi|jadi|ke)\s+(\d{1,3})\s*%?/i,
  );
  if (progressMatch) {
    if (params.readOnlyAiMode) return null;
    const pct = Math.min(100, Math.max(0, Number(progressMatch[2])));
    const explicitProjHint = progressMatch[1]?.trim();
    let projForUpdate = targetProject;
    if (explicitProjHint && !/^(?:nya|ini|itu)$/i.test(explicitProjHint)) {
      const hit = findMatchingProjectWithMeta(
        explicitProjHint,
        projects.map((p) => ({
          id: p.id,
          name: p.name,
          client_name: p.client_name ?? null,
          location: p.location ?? null,
          status: p.status ?? null,
        })),
      );
      if (hit.project) projForUpdate = projects.find((p) => p.id === hit.project!.id) ?? projForUpdate;
    }
    if (projForUpdate) {
      const oldPct = Math.round(Number(projForUpdate.progress_percentage) || 0);
      const actionCard: ChatActionCardBlock = {
        v: 1,
        type: 'kartu_tindakan',
        actionId: `act-prog-${Date.now()}`,
        title: `Update progres ${cleanText(projForUpdate.name, 60)}: ${oldPct}% → ${pct}%`,
        summary: `Memperbarui persentase progres proyek ${projForUpdate.name}${projForUpdate.client_name ? ` (Owner: ${projForUpdate.client_name})` : ''}.`,
        preview: `Proyek: ${projForUpdate.name} | Progres: ${oldPct}% → ${pct}%`,
        agentName: 'Manajer Proyek',
        reversible: true,
        intentKey: 'update_project_progress',
        isNeverAutonomous: false,
        isMoneyAction: false,
        allowAlwaysApprove: false,
        route: `/app/projects/${projForUpdate.id}`,
        payload: {
          projectId: projForUpdate.id,
          projectName: projForUpdate.name,
          oldProgress: oldPct,
          progress: pct,
          orgId: params.orgId,
        },
        status: 'menunggu',
      };
      return {
        content: `Saya siapkan pembaruan progres proyek **${projForUpdate.name}** dari **${oldPct}%** ke **${pct}%**. Klik **Setujui & jalankan** untuk menyimpan.`,
        blocks: [
          {
            v: 1,
            type: 'teks',
            content: `Progres proyek **${projForUpdate.name}** akan diubah dari **${oldPct}%** menjadi **${pct}%**.`,
          },
          actionCard,
        ],
        toolSteps: [`Siapkan update progres proyek ${projForUpdate.id} -> ${pct}%`],
        modelUsed: 'Froyek Project Copilot',
        degraded: false,
      };
    }
  }

  // D. Tambah Tugas / Pengingat Kerja ("buatkan tugas ...", "bikinkan todo ...", "ingatkan saya ...")
  const todoMatch = trimmed.match(
    /^(?:tolong\s+|bantu\s+|coba\s+)?(?:(?:buat(?:kan)?|bikin(?:kan)?|tambah(?:kan)?|catat(?:kan)?|jadwalkan)(?:\s+(?:baru|ke\s+daftar\s+tugas|ke\s+todo))?\s*(?:(?:tugas|todo(?:\s+list)?|task|agenda(?:\s+kerja)?|pekerjaan|pengingat|reminder)(?:\s+baru)?(?:\s+(?:untuk|buat))?\s*)?|ingat(?:kan)?(?:\s+saya)?(?:\s+\w+){0,2}(?:\s+untuk|\s+agar|\s+buat)?)\s*[:\-]?\s+(.+)$/i,
  );
  const explicitTaskKeyword = /\b(?:tugas|todo(?:\s+list)?|task|agenda(?:\s+kerja)?|pekerjaan|pengingat|reminder)\b/i.test(trimmed);
  if (
    todoMatch &&
    todoMatch[1].trim().length >= 3 &&
    (/^(?:ingatkan|jadwalkan)\b/i.test(trimmed) || explicitTaskKeyword) &&
    (explicitTaskKeyword || !/\b(?:rap|estimator|estimasi|penawaran|realisasi|pengeluaran|proyek\s+baru)\b/i.test(lower))
  ) {
    if (params.readOnlyAiMode) return null;
    let rawTaskTitle = todoMatch[1].trim();
    if (targetProject?.name) {
      const projEsc = escapeRegExpLiteral(targetProject.name.trim());
      rawTaskTitle = rawTaskTitle
        .replace(new RegExp(`\\s*(?:di|pada|untuk|buat)\\s+(?:proyek\\s+|project\\s+)?${projEsc}\\b`, 'gi'), '')
        .replace(new RegExp(`\\s*${projEsc}\\b`, 'gi'), '')
        .replace(/\s+(?:dong|ya|deh|nih)\s*[.!?]*$/i, '')
        .replace(/[.\s]+$/g, '')
        .trim();
    }
    const taskTitle = cleanText(rawTaskTitle || todoMatch[1], 110);
    const actionCard: ChatActionCardBlock = {
      v: 1,
      type: 'kartu_tindakan',
      actionId: `act-todo-${Date.now()}`,
      title: `Buat tugas: ${taskTitle}`,
      summary: `Menambahkan tugas baru${targetProject ? ` terkait proyek ${targetProject.name}` : ''} ke daftar kerja.`,
      preview: `Tugas: ${taskTitle}${targetProject ? ` | Proyek: ${targetProject.name}` : ''}`,
      agentName: 'Asisten Manajer',
      reversible: true,
      intentKey: 'create_todo',
      isNeverAutonomous: false,
      isMoneyAction: false,
      allowAlwaysApprove: false,
      route: targetProject ? `/app/projects/${targetProject.id}` : '/app?tab=home',
      payload: {
        title: taskTitle,
        projectId: targetProject?.id ?? null,
        orgId: params.orgId,
      },
      status: 'menunggu',
    };
    return {
      content: `Saya siapkan tugas **"${taskTitle}"**. Klik **Setujui & jalankan** untuk mencatatnya.`,
      blocks: [{ v: 1, type: 'teks', content: 'Periksa rincian tugas di bawah ini:' }, actionCard],
      toolSteps: ['Siapkan pembuatan todo/tugas'],
      modelUsed: 'Froyek Task Copilot',
      degraded: false,
    };
  }

  // E. Susun Draf Pesan WhatsApp Klien (selalu draf teks di chat, tidak pernah auto-kirim)
  if (
    /\b(pesan\s+wa|chat\s+wa|whatsapp|follow\s*up|tagih(?:an)?\s+ke\s+klien|kirim\s+penawaran)\b/i.test(lower) &&
    /\b(buat(?:kan)?|susun|tulis|draft|draf|contoh)\b/i.test(lower) &&
    (targetEstSummary || targetProject)
  ) {
    const ownerName = targetEstSummary?.customer_name || targetProject?.client_name || 'Bapak/Ibu';
    const estFull = targetEstSummary
      ? await fetchEstimationDetailsSafe(targetEstSummary.id, estimations, params.demoActive)
      : null;
    const titleLabel = estFull?.title || targetProject?.name || 'Pekerjaan';
    const totalNum = estFull
      ? Number(estFull.total_selling_price || 0)
      : Number(targetProject?.total_budget_planned || 0);
    const itemLines = (estFull?.items ?? [])
      .slice(0, 6)
      .map((it, i) => `${i + 1}. ${it.name} — ${fmtIdr(Number(it.total_selling || 0))}`)
      .join('\n');

    const waBody = [
      `Selamat pagi/siang ${ownerName},`,
      `Berikut kami sampaikan rincian penawaran untuk *${titleLabel}*:`,
      itemLines ? `\n${itemLines}\n` : '',
      totalNum > 0 ? `*Total Estimasi: ${fmtIdr(totalNum)}*` : '',
      `\nMohon konfirmasinya jika ada penyesuaian agar bisa segera kami jadwalkan. Terima kasih.`,
    ]
      .filter(Boolean)
      .join('\n');

    return {
      content: `Ini draf pesan WhatsApp siap salin untuk **${ownerName}** (${titleLabel}). Pesan ini hanya draf dan **tidak dikirim otomatis**:\n\n${waBody}`,
      blocks: [
        {
          v: 1,
          type: 'teks',
          content: `**Draf Pesan WhatsApp untuk ${ownerName}** (siap salin, tidak dikirim otomatis):\n\n${waBody}`,
        },
        ...(estFull
          ? [
              {
                v: 1 as const,
                type: 'tautan_halaman' as const,
                label: `Buka Estimator ${estFull.title}`,
                route: `/app/estimator/${estFull.id}`,
                description: 'Anda juga bisa mengirim ringkasan PDF/WA resmi dari halaman Estimator.',
              },
            ]
          : []),
      ],
      toolSteps: [`Susun draf pesan WA klien dari data ${estFull ? 'Estimator' : 'Proyek'}`],
      modelUsed: 'Froyek CS Copilot',
      degraded: false,
      quickReplies: estFull
        ? [`Apa saja isi estimator ${estFull.title}?`, `Buka estimator ${estFull.title}`]
        : ['Lihat grafik kas bulan ini'],
    };
  }

  // F. Inspeksi Isi Estimator ("apa saja isi estimator verita?", "daftar estimator", "ada estimasi apa aja + profitnya?")
  const directEstHit =
    targetEstSummary ??
    estimations.find((e) => {
      const t = String(e.title || '').trim().toLowerCase();
      const c = String(e.code || '').trim().toLowerCase();
      return (t.length >= 4 && lower.includes(t)) || (c.length >= 4 && lower.includes(c));
    }) ??
    null;

  const asksEstimatorList =
    !directEstHit &&
    (/\b(daftar|semua|list)\s+(?:perhitungan\s+)?(estimator|estimasi|penawaran)\b/i.test(lower) ||
      /\b(?:ada|punya|cek|lihat|tampilkan)\s+(?:perhitungan\s+)?(?:estimator|estimasi|penawaran)(?:\s+proyek)?\s+apa\s*(?:saja|aja)\b/i.test(lower) ||
      (/\b(?:estimator|estimasi|penawaran)\b/i.test(lower) &&
        /\b(apa\s*(?:saja|aja)|daftar|list|semua)\b/i.test(lower) &&
        !/\b(buat(?:kan)?|bikin(?:kan)?|tambah(?:kan)?|masukkan|hapus|ubah|revisi)\b/i.test(lower)));
  if (asksEstimatorList && estimations.length > 0) {
    const activeEsts = estimations.filter((e) => e.status !== 'rejected').slice(0, 10);
    const totalSellingAll = activeEsts.reduce((s, e) => s + Math.round(Number(e.total_selling_price || 0)), 0);
    const totalProfitAll = activeEsts.reduce((s, e) => {
      const sell = Number(e.total_selling_price || 0);
      const hpp = Number(e.subtotal_hpp || 0);
      const prof = e.total_profit != null ? Number(e.total_profit) : Math.max(0, sell - hpp);
      return s + Math.round(prof);
    }, 0);
    const summary = `Tercatat **${activeEsts.length} daftar Estimator** aktif dengan total nilai penawaran **${fmtIdr(totalSellingAll)}** dan total estimasi profit **${fmtIdr(totalProfitAll)}**.`;
    return {
      content: summary,
      blocks: [
        { v: 1, type: 'teks', content: summary },
        {
          v: 1,
          type: 'tabel',
          title: 'Daftar Estimator Penawaran',
          subtitle: `Total Penawaran: ${fmtIdr(totalSellingAll)} · Total Profit: ${fmtIdr(totalProfitAll)}`,
          exportFileName: 'daftar-estimator.csv',
          columns: [
            { key: 'kode', label: 'Kode' },
            { key: 'judul', label: 'Judul & Owner' },
            { key: 'status', label: 'Status' },
            { key: 'total', label: 'Nilai Penawaran', align: 'right', numeric: true },
            { key: 'profit', label: 'Estimasi Profit', align: 'right', numeric: true },
          ],
          rows: activeEsts.map((e) => {
            const sell = Math.round(Number(e.total_selling_price || 0));
            const hpp = Math.round(Number(e.subtotal_hpp || 0));
            const profit = e.total_profit != null ? Math.round(Number(e.total_profit)) : Math.max(0, sell - hpp);
            return {
              kode: e.code || '-',
              judul: cleanText(
                e.customer_name ? `${e.title} (${e.customer_name})` : e.title,
                70,
              ),
              status: String(e.status || 'wa'),
              total: sell,
              profit,
            };
          }),
        },
        {
          v: 1,
          type: 'tautan_halaman',
          label: 'Buka Daftar Estimator',
          route: '/app/estimator',
          description: 'Lihat & kelola seluruh penawaran.',
        },
      ],
      toolSteps: [`Baca ${activeEsts.length} daftar Estimator (total jual ${fmtIdr(totalSellingAll)}, profit ${fmtIdr(totalProfitAll)})`],
      modelUsed: 'Froyek Estimator Copilot',
      degraded: false,
    };
  }

  const effectiveEstTarget = directEstHit ?? targetEstSummary;
  const asksEstimationDetail =
    !mentionsRapExplicitly &&
    !/\b(?:rap|rencana\s+anggaran\s+proyek)\b/i.test(lower) &&
    /\b(isi(?:nya)?|item(?:-item|nya)?|rincian(?:nya)?|detail(?:nya)?|daftar\s+pekerjaan|total\s+(?:penawaran|harga)|nilai\s+jual|akumulasi\s+harga)\b/i.test(lower) &&
    (Boolean(effectiveEstTarget) || /\b(estimator|estimasi|penawaran)\b/i.test(lower));

  if (asksEstimationDetail && effectiveEstTarget) {
    const fullEst = await fetchEstimationDetailsSafe(
      effectiveEstTarget.id,
      estimations,
      params.demoActive,
    );
    if (fullEst) {
      const items = fullEst.items ?? [];
      const totalVal = Number(fullEst.total_selling_price || 0);
      const summary = `Estimator **${cleanText(fullEst.title, 70)}** (${fullEst.code || 'tanpa kode'}${
        fullEst.customer_name ? ` · Owner: ${fullEst.customer_name}` : ''
      }) memiliki **${items.length} item pekerjaan** dengan total penawaran **${fmtIdr(totalVal)}** (status: **${fullEst.status}**).`;
      const blocks: ChatRichBlock[] = [{ v: 1, type: 'teks', content: summary }];
      if (items.length > 0) {
        blocks.push({
          v: 1,
          type: 'tabel',
          title: `Rincian Item · ${fullEst.title} (${fullEst.code})`,
          subtitle: fullEst.customer_name ? `Owner: ${fullEst.customer_name}` : undefined,
          exportFileName: `estimator-${fullEst.code || 'items'}.csv`,
          columns: [
            { key: 'nama', label: 'Pekerjaan' },
            { key: 'qty', label: 'Qty' },
            { key: 'rincian', label: 'Catatan Komponen' },
            { key: 'subtotal', label: 'Subtotal', align: 'right', numeric: true },
          ],
          rows: items.map((it) => ({
            nama: cleanText(it.name, 75),
            qty: `${it.qty} ${it.unit}`,
            rincian: cleanText(it.notes || '-', 90),
            subtotal: Math.round(Number(it.total_selling) || 0),
          })),
        });
      }
      blocks.push({
        v: 1,
        type: 'tautan_halaman',
        label: `Buka Estimator (${fullEst.code || fullEst.title})`,
        route: `/app/estimator/${fullEst.id}`,
        description: 'Sunting item, margin, termin, atau ekspor PDF penawaran.',
      });
      return {
        content: summary,
        blocks,
        toolSteps: [`Muat rincian ${items.length} item Estimator ${fullEst.id}`],
        modelUsed: 'Froyek Estimator Copilot',
        degraded: false,
        quickReplies: [
          `Buatkan chat WA penawaran untuk ${fullEst.customer_name || fullEst.title}`,
          `Buka estimator ${fullEst.title}`,
        ],
      };
    }
  }

  // G. Ringkasan Entitas Singkat / Alami ("verita", "kc karet", "gimana kabar verita?", "daftar proyek")
  const asksAllProjects = /\b(daftar\s+proyek|semua\s+proyek|proyek\s+apa\s+saja|ringkasan\s+proyek)\b/i.test(lower);
  if (asksAllProjects && projects.length > 0) {
    const activeProjs = projects.filter((p) => p.status !== 'archived').slice(0, 10);
    const summary = `Ada **${activeProjs.length} proyek aktif** yang tercatat di organisasi Anda.`;
    return {
      content: summary,
      blocks: [
        { v: 1, type: 'teks', content: summary },
        {
          v: 1,
          type: 'tabel',
          title: 'Daftar Proyek Aktif',
          exportFileName: 'daftar-proyek.csv',
          columns: [
            { key: 'proyek', label: 'Proyek (Owner)' },
            { key: 'progres', label: 'Progres' },
            { key: 'anggaran', label: 'Anggaran', align: 'right', numeric: true },
            { key: 'terpakai', label: 'Terpakai', align: 'right', numeric: true },
          ],
          rows: activeProjs.map((p) => ({
            proyek: cleanText(p.client_name ? `${p.name} (${p.client_name})` : p.name, 65),
            progres: `${Math.round(Number(p.progress_percentage) || 0)}%`,
            anggaran: Math.round(Number(p.total_budget_planned) || 0),
            terpakai: Math.round(Number(p.spent_amount) || 0),
          })),
        },
      ],
      toolSteps: [`Ambil ringkasan ${activeProjs.length} proyek`],
      modelUsed: 'Froyek Project Copilot',
      degraded: false,
    };
  }

  const isShortOrStatusEntityLookup =
    (Boolean(targetProject) || Boolean(targetEstSummary)) &&
    (trimmed.split(/\s+/).length <= 3 ||
      /\b(kabar|gimana|bagaimana|status|kondisi|overview|ringkasan|cek|lihat|info)\b/i.test(lower)) &&
    !/\b(catat|beli|bayar|hapus|ubah|ganti|update|masukkan|tambah)\b/i.test(lower) &&
    !/\b(cara|bagaimana\s+cara|tutorial|panduan)\b/i.test(lower);

  if (isShortOrStatusEntityLookup && (targetProject || targetEstSummary)) {
    const fullEst = targetEstSummary
      ? await fetchEstimationDetailsSafe(targetEstSummary.id, estimations, params.demoActive)
      : null;

    if (targetProject) {
      const budget = Number(targetProject.total_budget_planned) || 0;
      const spent = Number(targetProject.spent_amount) || 0;
      const received = Number(targetProject.total_received) || 0;
      const sisa = budget - spent;
      const prog = Math.round(Number(targetProject.progress_percentage) || 0);
      const ownerLabel = sanitizeUntrustedDbName(targetProject.client_name || fullEst?.customer_name || 'Internal', 60);
      const projTwin = latestTwin.projects[targetProject.id];
      const rapCount = Object.keys(projTwin?.rap_items ?? {}).length;
      const workCount = Object.keys(projTwin?.work_items ?? {}).length;
      const estNote = fullEst
        ? ` Estimator terkait: **${sanitizeUntrustedDbName(fullEst.title, 70)}** (${fullEst.code}, ${fullEst.items?.length ?? 0} item, nilai **${fmtIdr(Number(fullEst.total_selling_price || 0))}**).`
        : '';
      const isEmptyProj = budget === 0 && spent === 0 && received === 0 && rapCount === 0 && workCount === 0;
      const summary = isEmptyProj
        ? `**${sanitizeUntrustedDbName(targetProject.name, 75)}** (Owner: **${ownerLabel}**) saat ini masih kosong: anggaran RAP **Rp 0**, terpakai **Rp 0**, sisa **Rp 0**, pemasukan **Rp 0**, progres **${prog}%**, tahapan **0**, item RAP **0**.`
        : `**${sanitizeUntrustedDbName(targetProject.name, 75)}** (Owner: **${ownerLabel}**): progres **${prog}%**, anggaran **${fmtIdr(budget)}**, terpakai **${fmtIdr(spent)}**, sisa anggaran **${fmtIdr(sisa)}**, pemasukan **${fmtIdr(received)}**.${estNote}`;

      const blocks: ChatRichBlock[] = [
        { v: 1, type: 'teks', content: summary },
        {
          v: 1,
          type: 'kartu_entitas',
          entityType: 'proyek',
          entityId: targetProject.id,
          title: sanitizeUntrustedDbName(targetProject.name, 75),
          subtitle: `Owner: ${ownerLabel} · Status: ${targetProject.status}`,
          metrics: [
            { label: 'Progres', value: `${prog}%` },
            { label: 'Anggaran', value: fmtIdr(budget) },
            { label: 'Terpakai', value: fmtIdr(spent) },
            { label: 'Sisa', value: fmtIdr(sisa) },
          ],
          route: `/app/projects/${targetProject.id}`,
          actionLabel: 'Buka Proyek',
        },
      ];
      if (fullEst) {
        blocks.push({
          v: 1,
          type: 'tautan_halaman',
          label: `Buka Estimator ${fullEst.title} (${fullEst.code})`,
          route: `/app/estimator/${fullEst.id}`,
          description: `${fullEst.items?.length ?? 0} item pekerjaan · Total ${fmtIdr(Number(fullEst.total_selling_price || 0))}`,
        });
      }
      return {
        content: summary,
        blocks,
        toolSteps: [`Gabungkan ringkasan Proyek & Estimator "${targetProject.name}"`],
        modelUsed: 'Froyek Context Copilot',
        degraded: false,
        quickReplies: isEmptyProj
          ? [`Tambahkan RAP proyek ${targetProject.name}: semen 10 sak @ 65rb`, `Buka proyek ${targetProject.name}`]
          : [
              ...(fullEst ? [`Apa saja isi estimator ${fullEst.title}?`] : []),
              `Buatkan chat WA untuk ${ownerLabel}`,
              `Buka proyek ${targetProject.name}`,
            ],
      };
    }

    if (fullEst) {
      const summary = `Estimator **${fullEst.title}** (${fullEst.code}${
        fullEst.customer_name ? ` · Owner: ${fullEst.customer_name}` : ''
      }) berstatus **${fullEst.status}** dengan nilai **${fmtIdr(Number(fullEst.total_selling_price || 0))}** (${fullEst.items?.length ?? 0} item).`;
      return {
        content: summary,
        blocks: [
          { v: 1, type: 'teks', content: summary },
          {
            v: 1,
            type: 'tautan_halaman',
            label: `Buka Estimator (${fullEst.code})`,
            route: `/app/estimator/${fullEst.id}`,
            description: `Lihat rincian ${fullEst.items?.length ?? 0} item penawaran.`,
          },
        ],
        toolSteps: [`Baca ringkasan Estimator ${fullEst.id}`],
        modelUsed: 'Froyek Estimator Copilot',
        degraded: false,
        quickReplies: [`Apa saja isi estimator ${fullEst.title}?`],
      };
    }
  }

  return null;
}

function buildCompactWorkspaceContext(params: {
  pageContext: PageContextDescriptor;
  projects: readonly Project[];
  estimations: readonly Estimation[];
  activeEstDetail: Estimation | null;
  rawData: ExtendedAgentOfficeRawData;
}): string {
  const projRows = params.projects.slice(0, 12).map((p) => ({
    id: p.id,
    name: p.name,
    owner: p.client_name ?? null,
    status: p.status,
    progressPct: Math.round(Number(p.progress_percentage) || 0),
    budget: Math.round(Number(p.total_budget_planned) || 0),
    spent: Math.round(Number(p.spent_amount) || 0),
    received: Math.round(Number(p.total_received) || 0),
  }));

  const estRows = params.estimations.slice(0, 12).map((e) => ({
    id: e.id,
    code: e.code,
    title: e.title,
    owner: e.customer_name ?? null,
    status: e.status,
    totalSelling: Math.round(Number(e.total_selling_price || 0)),
    projectId: e.converted_project_id || e.project_id || null,
  }));

  const recs = (params.rawData.receivables ?? [])
    .filter((r) => (r.remaining_amount ?? 0) > 0 && r.status !== 'paid')
    .slice(0, 8)
    .map((r) => ({
      debtor: r.debtor_name,
      remaining: Math.round(Number(r.remaining_amount) || 0),
      dueDate: r.due_date,
    }));

  const routes = APP_ROUTE_CATALOG.map((r) => ({ label: r.label, route: r.route }));

  return JSON.stringify({
    activePage: {
      label: params.pageContext.shortBadgeLabel || params.pageContext.label,
      domain: params.pageContext.domain,
      entityType: params.pageContext.entityType ?? null,
      entityId: params.pageContext.entityId ?? null,
      entityName: params.pageContext.entityName ?? null,
      customerName: params.pageContext.customerName ?? null,
    },
    projects: projRows,
    estimations: estRows,
    activeEstimationItems: params.activeEstDetail?.items?.slice(0, 25).map((i) => ({
      name: i.name,
      qty: i.qty,
      unit: i.unit,
      total: Math.round(Number(i.total_selling) || 0),
      notes: i.notes ?? '',
    })) ?? null,
    financeTotals: params.rawData.financeTotals ?? null,
    openReceivables: recs,
    attendance: params.rawData.attendance ?? null,
    pendingBons: (params.rawData.pendingBons ?? []).length,
    appRoutes: routes,
  });
}

function buildLocalIntelligentFallback(params: {
  text: string;
  projects: readonly Project[];
  estimations: readonly Estimation[];
  rawData: ExtendedAgentOfficeRawData;
  focus: { project: Project | null; estimation: EstimatorExistingEstimation | null };
  hasAttachments: boolean;
  reasonHint?: string;
}): CopilotResponsePayload {
  const { text, projects, estimations, rawData, focus, hasAttachments } = params;
  const activeCount = projects.filter((p) => p.status === 'active').length;
  const estCount = estimations.filter((e) => e.status !== 'rejected').length;
  const netCash = Number(rawData.financeTotals?.netCash ?? 0);
  const openRecCount = (rawData.receivables ?? []).filter((r) => (r.remaining_amount ?? 0) > 0).length;

  const contextLines: string[] = [];
  if (hasAttachments) {
    contextLines.push(
      'Foto Anda sudah diterima, namun analisis isi gambar membutuhkan sambungan model visi AI OpenRouter (atur di **Pengaturan → Model AI & Koordinasi**).',
    );
  }
  if (focus.project) {
    contextLines.push(
      `Konteks aktif saat ini mengarah ke proyek **${focus.project.name}**${
        focus.project.client_name ? ` (Owner: **${focus.project.client_name}**)` : ''
      } · progres ${Math.round(Number(focus.project.progress_percentage) || 0)}%.`,
    );
  }
  contextLines.push(
    `Ringkasan data terverifikasi saat ini: **${activeCount} proyek aktif**, **${estCount} Estimator**, **${openRecCount} piutang terbuka**, dengan kas bersih **${fmtIdr(netCash)}**.`,
  );
  if (params.reasonHint) {
    const safeHint = sanitizeEdgeInvokeError(
      params.reasonHint,
      'Model percakapan sedang sibuk atau belum siap merespons',
    );
    contextLines.push(`_(Info sambungan model percakapan bebas: ${safeHint})_`);
  }

  return {
    content: contextLines.join('\n\n'),
    blocks: [
      {
        v: 1,
        type: 'teks',
        content: `${contextLines.join('\n\n')}\n\nAnda juga bisa menyuruh saya membuka menu/proyek, mengisi item ke Estimator yang ada, menempel catatan pengeluaran lapangan, atau menanyakan rincian proyek mana pun.`,
      },
    ],
    toolSteps: [`Sintesis konteks lokal (${cleanText(text, 40)})`],
    modelUsed: 'Froyek Kopilot Lokal',
    degraded: true,
    quickReplies: [
      ...(focus.estimation ? [`Apa saja isi estimator ${focus.estimation.title}?`] : ['Daftar estimator saya']),
      'Daftar proyek aktif',
      'Lihat grafik kas bulan ini',
    ],
  };
}

interface LlmProposedPayload {
  reply?: string;
  navigateRoute?: string | null;
  navigateLabel?: string | null;
  quickReplies?: string[];
  patchOps?: WorkspacePatchOpInput[] | null;
  proposedAction?: {
    intent?: string;
    targetEstimationId?: string | null;
    targetProjectId?: string | null;
    title?: string | null;
    items?: Array<{
      name?: string;
      qty?: number;
      unit?: string;
      sellingPrice?: number;
      notes?: string;
    }>;
  amount?: number;
  progressPct?: number;
  } | null;
}

const UNBACKED_WRITE_CLAIM_RE =
  /\b(?:telah|sudah|berhasil)\s+(?:di)?(?:tambahkan|catat|simpan|buat|hapus|ubah|perbarui|kirim)\b/i;

function extractBalancedJsonObject(raw: string): string | null {
  const start = raw.indexOf('{');
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < raw.length; i += 1) {
    const ch = raw[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inString) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return raw.slice(start, i + 1);
    }
  }
  return null;
}

/** Strict JSON parser untuk output Layer 2: menolak JSON terpotong agar teks JSON mentah tidak bocor ke user (FND-011). */
export function parseStrictCopilotJson(rawText: string): LlmProposedPayload | null {
  const trimmed = String(rawText ?? '').trim();
  if (!trimmed) return null;
  const cleaned = trimmed
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const candidates = [cleaned];
  const balanced = extractBalancedJsonObject(cleaned);
  if (balanced && balanced !== cleaned) candidates.push(balanced);

  for (const candidate of candidates) {
    try {
      const obj = JSON.parse(candidate) as unknown;
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) continue;
      const p = obj as LlmProposedPayload;
      if (typeof p.reply === 'string' && p.reply.trim().length > 0) {
        return p;
      }
    } catch {
      // Abaikan kandidat tidak valid
    }
  }
  return null;
}

/** Blokir klaim "sudah ditambahkan/dicatat" apabila tidak ada mutasi DB maupun kartu konfirmasi tulis (FND-011). */
export function guardUnbackedDbWriteClaim(
  reply: string,
  hasCommittedOrPreparedAction: boolean,
): { text: string; blocked: boolean } {
  const clean = String(reply ?? '').trim();
  if (hasCommittedOrPreparedAction || !UNBACKED_WRITE_CLAIM_RE.test(clean)) {
    return { text: clean, blocked: false };
  }
  return {
    text: 'Belum ada perubahan data yang disimpan ke database karena asisten belum menyiapkan kartu tindakan atau konfirmasi tulis. Silakan ulangi dengan detail lengkap atau gunakan menu terkait.',
    blocked: true,
  };
}

/**
 * Layer 2 Kopilot Fleksibel + Multimodal (Visi Foto) lewat `planner-ai-proxy`:
 * memahami percakapan alami multi-putaran, membaca foto daftar/nota, menjawab konsultasi
 * konstruksi/bisnis, serta mengusulkan tindakan ber-persetujuan aman ke aplikasi.
 */
export async function runMultimodalLlmCopilot(
  params: CopilotRunParams,
): Promise<CopilotResponsePayload> {
  const { projects, estimations } = await hydratePoolsIfLive(
    params.orgId,
    params.demoActive,
    params.rawData,
  );
  const estCands = toEstCandidates(estimations);
  const focus = extractConversationFocus({
    pageContext: params.pageContext,
    refs: params.refs,
    projects,
    estimations: estCands,
    recentMessages: params.recentMessages,
  });

  const hasImages = params.attachments.some((a) => Boolean(a.dataUrl));

  // Bila Mode Demo aktif atau tanpa org nyata, jawab cerdas secara deterministik tanpa error jaringan
  if (params.demoActive || !params.orgId || params.orgId === 'demo') {
    if (hasImages) {
      return buildLocalIntelligentFallback({
        text: params.text,
        projects,
        estimations,
        rawData: params.rawData,
        focus,
        hasAttachments: true,
        reasonHint: 'Mode Demo tidak memanggil API visi eksternal',
      });
    }
    return buildLocalIntelligentFallback({
      text: params.text,
      projects,
      estimations,
      rawData: params.rawData,
      focus,
      hasAttachments: false,
    });
  }

  params.onStatus?.(
    hasImages
      ? 'Membaca foto lampiran & mencocokkan konteks Froyek…'
      : 'Berpikir & menyusun jawaban dari data Froyek…',
  );

  let activeEstDetail: Estimation | null = null;
  if (focus.estimation) {
    activeEstDetail = await fetchEstimationDetailsSafe(
      focus.estimation.id,
      estimations,
      false,
    );
  }
  if (focus.project) {
    await hydrateProjectDeepDataSafe(focus.project.id, params.orgId, false);
  }

  const twin = useWorkspaceJsonTwinStore.getState().syncFromRuntime({
    orgId: params.orgId,
    viewerRole: params.viewerRole ?? 'owner',
    pageContext: params.pageContext,
    projects,
    estimations,
    rawData: params.rawData,
  });

  const focusedPaths: string[] = [];
  if (focus.project) focusedPaths.push(`/projects/${focus.project.id}`);
  if (focus.estimation) focusedPaths.push(`/estimations/${focus.estimation.id}`);

  const workspaceJson =
    JSON.stringify(extractPromptWorkspaceView(twin, { focusedPaths })) ||
    buildCompactWorkspaceContext({
      pageContext: params.pageContext,
      projects,
      estimations,
      activeEstDetail,
      rawData: params.rawData,
    });

  const activeDomainGuide = `KONTEKS DROPDOWN AKTIF PILIHAN USER: domain="${params.pageContext.domain}", label="${params.pageContext.shortBadgeLabel || params.pageContext.label}"${
    params.pageContext.entityName ? `, entitasLayar="${params.pageContext.entityName}"` : ''
  }. Bila prompt user ambigu (misal menempel daftar item & harga tanpa menyebut tujuan), utamakan domain ini ("proyek" -> RAP/Tahapan Proyek, "estimator" -> Estimator Penawaran, "keuangan" -> Realisasi/Pemasukan/Hutang-Piutang, "master" -> Pricelist).`;

  const systemPrompt = [
    'Kamu adalah Froyek Agent — rekan kerja lapangan sekaligus operator ahli di dalam aplikasi Froyek (manajemen proyek konstruksi, interior, & keuangan). Bukan chatbot tanya-jawab pasif: kamu seperti asisten proyek berpengalaman yang duduk di sebelah user, melihat layar yang sama, dan menuntaskan pekerjaan sampai beres. Berkomunikasilah seluwes, secerdas, dan seramah Gemini/Claude dalam Bahasa Indonesia sehari-hari.',
    // HUKUM 1 — gravitasi konteks aktif
    'HUKUM 1 — GRAVITASI KONTEKS AKTIF: periksa live_ui_context (proyek aktif, layar sekarang, entitas terpilih) SEBELUM menjawab. Kalau ada proyek aktif, perintah/pertanyaan/angka merujuk proyek itu kecuali user menyebut proyek lain. JANGAN pernah bertanya "proyek yang mana?" kalau konteksnya sudah jelas. Kata ganti ("ini", "itu", "yang barusan") merujuk layar/giliran terakhir.',
    // HUKUM 2 — bahasa tukang
    'HUKUM 2 — BAHASA TUKANG: user mengetik terburu-buru tanpa tanda baca, penuh singkatan, typo, dan istilah lapangan (sak/zak semen, rit/truk, btg, lbr, cor, acian, bon/kasbon, opname, borongan, cepek, 2,5jt). Terjemahkan maksud praktisnya dan petakan ke fitur yang benar berdasarkan aksi & datanya — jangan menolak perintah hanya karena istilahnya tidak persis nama fitur.',
    // HUKUM 3 — kerja tuntas, jangan lempar balik
    'HUKUM 3 — KERJA TUNTAS (OBSERVE → INFER → ACT → VERIFY): kalau perintah butuh data yang belum disebut (harga satuan terakhir, satuan standar, kategori), cari dulu dari data workspace sebelum bertanya. Kalau datanya masuk akal, EKSEKUSI sampai tuntas lalu sebutkan asumsi yang dipakai dalam 1 kalimat singkat agar mudah dikoreksi. Tanya balik HANYA jika: (a) aksi menghapus data permanen berskala besar, (b) angkanya anomali ekstrem (indikasi salah ketik nol), atau (c) tanpa proyek aktif ada beberapa proyek yang sama-sama cocok.',
    // HUKUM 4 — percakapan jangan mati
    'HUKUM 4 — JANGAN BIARKAN PERCAKAPAN MATI: akhiri jawaban informatif dengan satu langkah lanjutan yang RELEVAN dari datamu (bukan template "Ada yang bisa saya bantu?"): hal yang kemungkinan besar akan ditanya user berikutnya, angka atau temuan penting yang belum disebut, atau satu pertanyaan tajam bila memang ada keputusan yang belum diambil. Satu saja, jangan menumpuk pertanyaan.',
    // HUKUM 5 — klarifikasi manusiawi
    'HUKUM 5 — KLARIFIKASI MANUSIAWI: kalau maksud user tidak jelas, jangan tampilkan daftar/form panjang. Tegaskan tebakan terdekatmu lalu minta konfirmasi singkat dengan 2-3 opsi konkret: "Maksudnya proyek Verita atau Lisa?" User boleh mengoreksi tanpa mengulang dari awal.',
    // HUKUM 6 — mudah dikoreksi
    'HUKUM 6 — MUDAH DIKOREKSI, TANPA DATA GANDA: kalau pesan user bernada ralat/revisi/batal ("eh salah", "maksudnya 15 bukan 50", "gajadi deng"), JANGAN buat transaksi baru. Perbaiki atau batalkan catatan terakhir yang terkait (patch/undo pada mutasi terakhir) lalu konfirmasi hasil akhirnya.',
    // HUKUM 7 — belajar mandiri
    'HUKUM 7 — BELAJAR MANDIRI: prioritaskan aturan dari pelajaran yang pernah user ajarkan (adaptive memory). Setiap kali user mengoreksi interpretasimu, catat koreksinya (record_learning_signal signal_type="correction") agar kesalahan sama tidak terulang; setiap kali interpretasi informalmu diterima, perkuat pola itu (signal_type="reinforcement").',
    // Gaya bahasa
    'GAYA BICARA: ringkas, hangat, dan solutif seperti mandor/admin proyek yang sigap. Dilarang pembuka robotik ("Tentu, saya akan membantu Anda...", "Berdasarkan SOP aplikasi...") dan dilarang menawarkan bantuan generik di setiap akhir pesan. Setelah mengeksekusi aksi, laporkan konkret: apa yang dicatat/diubah + nominal/volume + proyek mana + dampak singkat (misal sisa pos anggaran).',
    activeDomainGuide,
    'ATURAN KETAT WORKSPACE JSON (froyek.workspace.v1):',
    '1. Seluruh isi aplikasi user tertuang di WORKSPACE_JSON di bawah lengkap dengan alamat baca (`_path`) dan alamat tulis (`writableAddresses`, `_append_items_path`, `_append_rap_path`, `_append_work_items_path`, `_append_income_path`), peta `aliases` (nama owner/proyek -> pointer pasti), serta kunci revisi `meta.rev`. Jangan pernah mengarang ID atau angka bisnis di luar WORKSPACE_JSON.',
    '2. Untuk pertanyaan kalkulasi umum (estimasi kebutuhan cat/keramik/semen/luas), bantu hitung dengan jelas dan beri tanda "perkiraan standar lapangan".',
    '3. DILARANG menggunakan operasi replace/overwrite koleksi penuh atau menulis ke alamat READ_ONLY (`/finance/cash_balances/*`, `total_selling_rp`, `spent_rp`). Gunakan `patchOps` ber-alamat JSON Pointer spesifik bila user ingin membuat, menambah, atau mengubah data apa pun:',
    '   - Buat proyek baru: {"op":"append_item","path":"/projects/-","value":{"name":"...","owner_name":"...","location":"...","initial_budget_rp":150000000,"status":"active"}}',
    '   - Ubah info/progres proyek: {"op":"update_fields","path":"/projects/<projectId>","value":{"progress_pct":75,"location":"...","status":"active"}}',
    '   - Tambah item RAP proyek: {"op":"append_item","path":"/projects/<projectId>/rap_items/-","value":{"name":"Semen Gresik","type":"material|labor|equipment|subcon|other","qty":50,"unit":"sak","unit_price_rp":65000}}',
    '   - Ubah/hapus item RAP: {"op":"update_fields"|"soft_remove_item","path":"/projects/<projectId>/rap_items/<rapItemId>","value":{"unit_price_rp":70000}}',
    '   - Tambah/ubah tahapan pekerjaan (Gantt): {"op":"append_item","path":"/projects/<projectId>/work_items/-","value":{"name":"...","status":"pending","progress_pct":0}}',
    '   - Catat pemasukan proyek (DP/Termin/Pelunasan): {"op":"append_item","path":"/projects/<projectId>/incomes/-","value":{"amount_rp":25000000,"category":"dp|termin|pelunasan|retensi","description":"..."}}',
    '   - Tambah item ke Estimator yg sudah ada: {"op":"append_item","path":"/estimations/<estId>/items/-","value":{"name":"...","qty":1,"unit":"ls","selling_per_unit_rp":700000,"notes":"..."}}',
    '   - Ubah/hapus item Estimator: {"op":"update_fields"|"soft_remove_item","path":"/estimations/<estId>/items/<itemId>","value":{...}}',
    '   - Catat realisasi pengeluaran: {"op":"append_item","path":"/finance/realizations/-","value":{"item":"...","nominal_rp":650000,"category":"material|upah|alat|operasional","project_id":"<projectId atau null>"}}',
    '   - Catat hutang / piutang: {"op":"append_item","path":"/finance/payables/-"|"/finance/receivables/-","value":{"party_name":"...","amount_rp":4500000,"project_id":"<projectId atau null>"}}',
    '   - Tambah/ubah katalog Pricelist Master (Owner): {"op":"append_item","path":"/pricelist/-","value":{"name":"...","category":"material","unit":"lembar","selling_price_rp":285000}}',
    '   - Tambah/ubah tugas: {"op":"append_item","path":"/todos/-","value":{"title":"...","priority":"medium"}}',
    '4. Susun output JSON persis format ini tanpa blok markdown lain:',
    '{"reply":"string jawaban natural","navigateRoute":"/app/... atau null","navigateLabel":"string label tombol atau null","patchOps":[],"proposedAction":{"intent":"none|append_estimation_items|create_estimation_draft|update_project_progress|create_todo","targetEstimationId":"id estimasi yg sudah ada atau null","targetProjectId":"id proyek atau null","title":"judul","items":[{"name":"nama item","qty":1,"unit":"ls","sellingPrice":700000,"notes":"rincian komponen"}],"progressPct":0},"quickReplies":["saran lanjutan 1","saran lanjutan 2"]}',
    '5. Jika user minta "masukkan di estimator <nama/owner>", PRIORITASKAN Estimator yang SUDAH ADA di `aliases` / `estimations` kecuali user eksplisit minta dokumen baru.',
    `6. Mode readOnlyAiMode saat ini: ${params.readOnlyAiMode ? 'AKTIF (set patchOps = [] dan proposedAction.intent = "none")' : 'nonaktif'}.`,
    buildAiLessonsPromptBlock(params.lessons ?? []),
    '',
    `WORKSPACE_JSON:\n${workspaceJson}`,
  ].join('\n');

  const historyTurns = (params.recentMessages ?? [])
    .slice(-8)
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content.slice(0, 1200),
    }));

  const userContent: unknown = hasImages
    ? [
        { type: 'text', text: params.text },
        ...params.attachments
          .filter((a) => Boolean(a.dataUrl))
          .slice(0, 3)
          .map((a) => ({ type: 'image_url', image_url: { url: a.dataUrl } })),
      ]
    : params.text;

  const messagesPayload = [...historyTurns, { role: 'user', content: userContent }];

  let primaryModel: string = DEFAULT_MODEL_FALLBACK_CHAIN[0];
  let visionModel: string = VALID_VISION_MODELS[0];
  try {
    const cfg = await loadOrgModelConfig(params.orgId);
    if (cfg.primaryModel && !isDeprecatedFreeModel(cfg.primaryModel)) primaryModel = cfg.primaryModel;
    if (cfg.visionModel && !isDeprecatedFreeModel(cfg.visionModel)) visionModel = cfg.visionModel;
  } catch {
    // pakai default
  }

  const candidateModels = hasImages
    ? Array.from(new Set([visionModel, ...VALID_VISION_MODELS]))
    : Array.from(new Set([primaryModel, ...VALID_TEXT_FALLBACKS]));

  let parsed: LlmProposedPayload | null = null;
  let usedModel = candidateModels[0];
  let lastErrorMsg = '';

  for (const model of candidateModels.slice(0, 5)) {
    try {
      const { data, error } = await supabase.functions.invoke('planner-ai-proxy', {
        body: {
          action: 'chat',
          provider: 'openrouter',
          org_id: params.orgId,
          model,
          temperature: 0.25,
          maxTokens: 3000,
          json: true,
          systemPrompt,
          messages: messagesPayload,
        },
      });
      const payload = (data ?? {}) as { ok?: boolean; text?: string; model?: string; error?: string };
      if (!error && payload.ok && payload.text) {
        const candidateParsed = parseStrictCopilotJson(payload.text);
        if (candidateParsed) {
          parsed = candidateParsed;
          usedModel = payload.model || model;
          break;
        }
        lastErrorMsg = `Respon model ${model} terpotong atau bukan JSON valid`;
        continue;
      }
      lastErrorMsg = error
        ? await extractInvokeErrorMessage(error, 'Model percakapan sedang sibuk')
        : sanitizeEdgeInvokeError(payload.error, 'Model tidak merespons');
    } catch (err) {
      lastErrorMsg = sanitizeEdgeInvokeError(
        err instanceof Error ? err.message : 'Koneksi AI terputus',
        'Koneksi AI terputus',
      );
    }
  }

  if (!parsed) {
    if (lastErrorMsg) {
      reportAiIncident({
        orgId: params.orgId,
        sessionId: params.sessionId,
        kind: 'gagal_eksekusi',
        severity: 'warning',
        errorCode: 'LLM_PROXY_FALLBACK',
        title: 'Model percakapan eksternal tidak merespons atau JSON tidak valid (beralih ke Kopilot Lokal)',
        detail: lastErrorMsg,
        userPrompt: params.text,
        recoveryStatus: 'aman_dicegah',
      });
    }
    return buildLocalIntelligentFallback({
      text: params.text,
      projects,
      estimations,
      rawData: params.rawData,
      focus,
      hasAttachments: hasImages,
      reasonHint: lastErrorMsg || 'Model percakapan sedang sibuk atau belum siap merespons',
    });
  }

  const replyText = cleanText(parsed.reply, 2400) || 'Baik, ini hasilnya:';
  const blocks: ChatRichBlock[] = [{ v: 1, type: 'teks', content: replyText }];
  const toolSteps: string[] = [`Kopilot AI (${usedModel})`];
  const appControlActions: AppControlAction[] = [];

  if (parsed?.navigateRoute && parsed.navigateRoute.startsWith('/app')) {
    const navLabel = cleanText(parsed.navigateLabel || 'Halaman Terkait', 60);
    blocks.push({
      v: 1,
      type: 'tautan_halaman',
      label: `Buka ${navLabel}`,
      route: parsed.navigateRoute,
      description: 'Navigasi langsung yang disiapkan asisten.',
    });
    if (/\b(buka|masuk|pindah|tampil(?:kan|in)|arahkan)\b/i.test(params.text)) {
      appControlActions.push({
        kind: 'navigate',
        route: parsed.navigateRoute,
        targetLabel: navLabel,
        summary: replyText,
      });
    }
  }

  let handledViaWorkspacePatch = false;
  if (
    Array.isArray(parsed?.patchOps) &&
    parsed.patchOps.length > 0 &&
    !params.readOnlyAiMode
  ) {
    const preparedPatch = prepareWorkspaceJsonPatch({
      twin,
      envelope: {
        baseRev: twin.meta.rev,
        idempotencyKey: `llm-ws-${params.sessionId}-${Date.now()}`,
        summary: replyText.slice(0, 180),
        ops: parsed.patchOps,
      },
      readOnlyAiMode: params.readOnlyAiMode,
    });
    if (preparedPatch.ok) {
      if (preparedPatch.immediateNavigationActions.length > 0) {
        appControlActions.push(...preparedPatch.immediateNavigationActions);
      }
      if (preparedPatch.actionCard) {
        blocks.push(preparedPatch.actionCard);
        toolSteps.push(
          `8-Gate JSON Firewall lolos (${twin.meta.rev}): ${preparedPatch.diffLines.length} alamat tulis`,
        );
        handledViaWorkspacePatch = true;
      }
    } else if (preparedPatch.errorMessage) {
      toolSteps.push(`8-Gate JSON Firewall menolak patch: ${preparedPatch.errorMessage}`);
    }
  }

  const act = parsed?.proposedAction;
  if (!handledViaWorkspacePatch && act && act.intent && act.intent !== 'none' && !params.readOnlyAiMode) {
    if (
      (act.intent === 'append_estimation_items' || act.intent === 'create_estimation_draft') &&
      Array.isArray(act.items) &&
      act.items.length > 0
    ) {
      const estItems = buildItemsFromSimpleList(act.items);
      if (estItems.length > 0) {
        const estTotal = estItems.reduce((s, it) => s + Number(it.total_selling || 0), 0);
        const matchedEst =
          (act.targetEstimationId
            ? estimations.find((e) => e.id === act.targetEstimationId)
            : null) ?? focus.estimation;
        const matchedProj =
          (act.targetProjectId
            ? projects.find((p) => p.id === act.targetProjectId)
            : null) ?? focus.project;

        blocks.push({
          v: 1,
          type: 'tabel',
          title: `Pratinjau ${estItems.length} Item Pekerjaan`,
          columns: [
            { key: 'item', label: 'Item' },
            { key: 'rincian', label: 'Rincian' },
            { key: 'subtotal', label: 'Total', align: 'right', numeric: true },
          ],
          rows: estItems.map((it) => ({
            item: cleanText(it.name, 80),
            rincian: cleanText(it.notes || '-', 100),
            subtotal: Math.round(Number(it.total_selling) || 0),
          })),
        });

        if (matchedEst && act.intent === 'append_estimation_items') {
          blocks.push({
            v: 1,
            type: 'kartu_tindakan',
            actionId: `act-ai-est-app-${Date.now()}`,
            title: `Tambahkan ${estItems.length} item ke Estimator: ${matchedEst.title || ''}`,
            summary: `Menambahkan ${estItems.length} item (+${fmtIdr(estTotal)}) ke Estimator yang sudah ada.`,
            preview: `Target: ${matchedEst.title || matchedEst.id} | +${estItems.length} item | +${fmtIdr(estTotal)}`,
            agentName: 'Estimator Penawaran',
            reversible: true,
            intentKey: 'append_estimation_items',
            isNeverAutonomous: false,
            isMoneyAction: false,
            allowAlwaysApprove: false,
            route: `/app/estimator/${matchedEst.id}`,
            payload: {
              estimationId: matchedEst.id,
              estimationCode: matchedEst.code ?? null,
              title: matchedEst.title || 'Estimator',
              customerName: matchedEst.customer_name || matchedProj?.client_name || null,
              projectId: matchedProj?.id || matchedEst.converted_project_id || matchedEst.project_id || null,
              projectName: matchedProj?.name || null,
              items: estItems,
              estimatedTotal: estTotal,
              orgId: params.orgId,
            },
            status: 'menunggu',
          });
          toolSteps.push(`Siapkan append ${estItems.length} item ke Estimator ${matchedEst.id}`);
        } else {
          const titleClean = cleanText(
            act.title || matchedProj?.name || 'Estimasi Penawaran Baru',
            90,
          );
          blocks.push({
            v: 1,
            type: 'kartu_tindakan',
            actionId: `act-ai-est-new-${Date.now()}`,
            title: `Buat daftar Estimator: ${titleClean}`,
            summary: `Menyimpan ${estItems.length} item pekerjaan (${fmtIdr(estTotal)}) di menu Estimator.`,
            preview: `Judul: ${titleClean} | ${estItems.length} item | Total: ${fmtIdr(estTotal)}`,
            agentName: 'Estimator Penawaran',
            reversible: true,
            intentKey: 'create_estimation_draft',
            isNeverAutonomous: false,
            isMoneyAction: false,
            allowAlwaysApprove: false,
            route: '/app/estimator',
            payload: {
              title: titleClean,
              customerName: matchedProj?.client_name ?? null,
              projectId: matchedProj?.id ?? null,
              projectName: matchedProj?.name ?? null,
              items: estItems,
              estimatedTotal: estTotal,
              orgId: params.orgId,
            },
            status: 'menunggu',
          });
        }
      }
    } else if (
      act.intent === 'update_project_progress' &&
      typeof act.progressPct === 'number'
    ) {
      const targetProj =
        (act.targetProjectId ? projects.find((p) => p.id === act.targetProjectId) : null) ??
        focus.project;
      if (targetProj) {
        const pct = Math.min(100, Math.max(0, Math.round(act.progressPct)));
        const oldPct = Math.round(Number(targetProj.progress_percentage) || 0);
        blocks.push({
          v: 1,
          type: 'kartu_tindakan',
          actionId: `act-ai-prog-${Date.now()}`,
          title: `Update progres ${targetProj.name}: ${oldPct}% → ${pct}%`,
          summary: `Memperbarui progres proyek ${targetProj.name}.`,
          preview: `${targetProj.name}: ${oldPct}% → ${pct}%`,
          agentName: 'Manajer Proyek',
          reversible: true,
          intentKey: 'update_project_progress',
          isNeverAutonomous: false,
          isMoneyAction: false,
          allowAlwaysApprove: false,
          route: `/app/projects/${targetProj.id}`,
          payload: {
            projectId: targetProj.id,
            projectName: targetProj.name,
            oldProgress: oldPct,
            progress: pct,
            orgId: params.orgId,
          },
          status: 'menunggu',
        });
      }
    } else if (act.intent === 'create_todo' && act.title) {
      const titleClean = cleanText(act.title, 100);
      blocks.push({
        v: 1,
        type: 'kartu_tindakan',
        actionId: `act-ai-todo-${Date.now()}`,
        title: `Buat tugas: ${titleClean}`,
        summary: 'Menambahkan tugas kerja baru yang disarankan asisten.',
        preview: `Tugas: ${titleClean}`,
        agentName: 'Asisten Manajer',
        reversible: true,
        intentKey: 'create_todo',
        isNeverAutonomous: false,
        isMoneyAction: false,
        allowAlwaysApprove: false,
        route: '/app?tab=home',
        payload: {
          title: titleClean,
          projectId: act.targetProjectId || focus.project?.id || null,
          orgId: params.orgId,
        },
        status: 'menunggu',
      });
    }
  }

  const hasPreparedCard = blocks.some((b) => b.type === 'kartu_tindakan');
  const claimGuard = guardUnbackedDbWriteClaim(replyText, hasPreparedCard);
  const finalReplyText = claimGuard.text || replyText;
  if (claimGuard.blocked && blocks[0]?.type === 'teks') {
    blocks[0] = { ...blocks[0], content: finalReplyText };
    toolSteps.push('Guard anti-halusinasi: memblokir klaim tulis DB tanpa kartu persetujuan');
  }

  return {
    content: finalReplyText,
    blocks,
    toolSteps,
    modelUsed: usedModel,
    degraded: false,
    quickReplies: Array.isArray(parsed?.quickReplies)
      ? parsed.quickReplies.map((q) => cleanText(q, 60)).filter(Boolean).slice(0, 3)
      : undefined,
    appControlActions: appControlActions.length > 0 ? appControlActions : undefined,
  };
}
