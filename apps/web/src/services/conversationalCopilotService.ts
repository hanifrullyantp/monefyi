import { findMatchingProjectWithMeta, stripHonorific } from '@agent-core/realization';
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
import {
  calcItemRow,
  emptyItem,
  hppFromSellingAndMargin,
  marginFromSelling,
  normalizeEstimationItem,
} from '../lib/estimatorCalc';
import { supabase } from '../lib/supabase';
import type { Project } from '../store/appStore';
import { useWorkspaceJsonTwinStore } from '../store/workspaceJsonTwinStore';
import type { Estimation, EstimationItemDraft } from '../types/estimator';
import { loadEstimation } from './estimatorService';
import type { ExtendedAgentOfficeRawData } from './hqAgentOfficeService';
import { loadOrgModelConfig } from './kantorAiService';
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
  onStatus?: (label: string) => void;
}

const VALID_VISION_MODELS = [
  'nvidia/nemotron-3.5-super-vl:free',
  'google/gemma-4-31b-it:free',
] as const;

const VALID_TEXT_FALLBACKS = [
  'google/gemma-4-31b-it:free',
  'nvidia/nemotron-3.5-lightning:free',
  'particle-ai/particle-1:free',
] as const;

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
    cleanedRaw.match(/\b(?:estimator|estimasi|penawaran|proyek|project|owner|klien)\s+([^\n]+?)(?:\s+(?:isinya|berapa|jadi|ke|untuk)\b|$)/i) ||
    cleanedRaw.match(/\b(?:untuk|milik|punya)\s+(?:owner\s+|klien\s+|pak\s+|bu\s+|ibu\s+)?([A-Za-zÀ-ÿ0-9\s-]{3,40})$/i);
  if (!m?.[1]) return null;
  const candidate = m[1]
    .replace(/\b(isinya apa|apa saja|berapa|total|daftar|saya|ini|itu|nya|yang ada)\b/gi, '')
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

  const targetEstSummary = resolved?.existingEstimation ?? focus.estimation;
  const targetProject =
    (resolved?.projectId ? projects.find((p) => p.id === resolved.projectId) ?? null : null) ??
    focus.project;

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

  // D. Tambah Tugas / Pengingat Kerja ("tambah tugas ...", "ingatkan saya untuk ...")
  const todoMatch = trimmed.match(
    /^(?:tolong\s+|bantu\s+)?(?:tambah(?:kan)?\s+(?:tugas|todo|task|pekerjaan)|ingatkan(?:\s+saya)?\s+(?:untuk|agar))\s*[:\-]?\s+(.+)$/i,
  );
  if (todoMatch && todoMatch[1].trim().length >= 3) {
    if (params.readOnlyAiMode) return null;
    const taskTitle = cleanText(todoMatch[1], 110);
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

  // F. Inspeksi Isi Estimator ("apa saja isi estimator verita?", "daftar estimator", "isinya apa?")
  const asksEstimatorList = /\b(daftar|semua|list)\s+(estimator|estimasi|penawaran)\b/i.test(lower);
  if (asksEstimatorList && estimations.length > 0) {
    const activeEsts = estimations.filter((e) => e.status !== 'rejected').slice(0, 10);
    const summary = `Tercatat **${activeEsts.length} daftar Estimator** aktif di organisasi ini.`;
    return {
      content: summary,
      blocks: [
        { v: 1, type: 'teks', content: summary },
        {
          v: 1,
          type: 'tabel',
          title: 'Daftar Estimator Penawaran',
          exportFileName: 'daftar-estimator.csv',
          columns: [
            { key: 'kode', label: 'Kode' },
            { key: 'judul', label: 'Judul & Owner' },
            { key: 'status', label: 'Status' },
            { key: 'total', label: 'Nilai Penawaran', align: 'right', numeric: true },
          ],
          rows: activeEsts.map((e) => ({
            kode: e.code || '-',
            judul: cleanText(
              e.customer_name ? `${e.title} (${e.customer_name})` : e.title,
              70,
            ),
            status: String(e.status || 'wa'),
            total: Math.round(Number(e.total_selling_price || 0)),
          })),
        },
        {
          v: 1,
          type: 'tautan_halaman',
          label: 'Buka Daftar Estimator',
          route: '/app/estimator',
          description: 'Lihat & kelola seluruh penawaran.',
        },
      ],
      toolSteps: [`Baca ${activeEsts.length} daftar Estimator`],
      modelUsed: 'Froyek Estimator Copilot',
      degraded: false,
    };
  }

  const asksEstimationDetail =
    /\b(isi(?:nya)?|item(?:nya)?|rincian(?:nya)?|detail(?:nya)?|daftar\s+pekerjaan|total\s+penawaran)\b/i.test(lower) &&
    (Boolean(targetEstSummary) || /\b(estimator|estimasi|penawaran)\b/i.test(lower));

  if (asksEstimationDetail && targetEstSummary) {
    const fullEst = await fetchEstimationDetailsSafe(
      targetEstSummary.id,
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
      const sisa = budget - spent;
      const prog = Math.round(Number(targetProject.progress_percentage) || 0);
      const ownerLabel = targetProject.client_name || fullEst?.customer_name || 'Internal';
      const estNote = fullEst
        ? ` Estimator terkait: **${fullEst.title}** (${fullEst.code}, ${fullEst.items?.length ?? 0} item, nilai **${fmtIdr(Number(fullEst.total_selling_price || 0))}**).`
        : '';
      const summary = `**${targetProject.name}** (Owner: **${ownerLabel}**): progres **${prog}%**, anggaran **${fmtIdr(budget)}**, terpakai **${fmtIdr(spent)}**, sisa anggaran **${fmtIdr(sisa)}**.${estNote}`;

      const blocks: ChatRichBlock[] = [
        { v: 1, type: 'teks', content: summary },
        {
          v: 1,
          type: 'kartu_entitas',
          entityType: 'proyek',
          entityId: targetProject.id,
          title: targetProject.name,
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
        quickReplies: [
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
    contextLines.push(`_(Info sambungan model percakapan bebas: ${params.reasonHint})_`);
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

  const systemPrompt = [
    'Kamu adalah Asisten AI utama di dalam aplikasi Froyek (manajemen proyek konstruksi, interior, & keuangan). Berkomunikasilah seluwes, secerdas, dan seramah Gemini/Claude dalam Bahasa Indonesia sehari-hari.',
    'ATURAN KETAT WORKSPACE JSON (froyek.workspace.v1):',
    '1. Seluruh isi aplikasi user tertuang di WORKSPACE_JSON di bawah lengkap dengan alamat baca (`_path`) dan alamat tulis (`writableAddresses`, `_append_items_path`), peta `aliases` (nama owner/proyek -> pointer pasti), serta kunci revisi `meta.rev`. Jangan pernah mengarang ID atau angka bisnis di luar WORKSPACE_JSON.',
    '2. Untuk pertanyaan kalkulasi umum (estimasi kebutuhan cat/keramik/semen/luas), bantu hitung dengan jelas dan beri tanda "perkiraan standar lapangan".',
    '3. DILARANG menggunakan operasi replace/overwrite koleksi penuh atau menulis ke alamat READ_ONLY (`/finance/cash_balances/*`, `total_selling_rp`, `spent_rp`). Gunakan `patchOps` ber-alamat JSON Pointer spesifik bila user ingin menambah/mengubah data:',
    '   - Tambah item ke Estimator yg sudah ada: {"op":"append_item","path":"/estimations/<estId>/items/-","value":{"name":"...","qty":1,"unit":"ls","selling_per_unit_rp":700000,"notes":"..."}}',
    '   - Ubah/hapus item Estimator: {"op":"update_fields"|"soft_remove_item","path":"/estimations/<estId>/items/<itemId>","value":{...}}',
    '   - Update progres proyek: {"op":"update_fields","path":"/projects/<projectId>","value":{"progress_pct":75}}',
    '   - Tambah tugas: {"op":"append_item","path":"/todos/-","value":{"title":"...","priority":"medium"}}',
    '4. Susun output JSON persis format ini tanpa blok markdown lain:',
    '{"reply":"string jawaban natural","navigateRoute":"/app/... atau null","navigateLabel":"string label tombol atau null","patchOps":[],"proposedAction":{"intent":"none|append_estimation_items|create_estimation_draft|update_project_progress|create_todo","targetEstimationId":"id estimasi yg sudah ada atau null","targetProjectId":"id proyek atau null","title":"judul","items":[{"name":"nama item","qty":1,"unit":"ls","sellingPrice":700000,"notes":"rincian komponen"}],"progressPct":0},"quickReplies":["saran lanjutan 1","saran lanjutan 2"]}',
    '5. Jika user minta "masukkan di estimator <nama/owner>", PRIORITASKAN Estimator yang SUDAH ADA di `aliases` / `estimationsSummary` kecuali user eksplisit minta dokumen baru.',
    `6. Mode readOnlyAiMode saat ini: ${params.readOnlyAiMode ? 'AKTIF (set patchOps = [] dan proposedAction.intent = "none")' : 'nonaktif'}.`,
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

  let primaryModel = 'google/gemma-4-31b-it:free';
  let visionModel: string = VALID_VISION_MODELS[0];
  try {
    const cfg = await loadOrgModelConfig(params.orgId);
    if (cfg.primaryModel) primaryModel = cfg.primaryModel;
    if (cfg.visionModel) visionModel = cfg.visionModel;
  } catch {
    // pakai default
  }

  const candidateModels = hasImages
    ? Array.from(new Set([visionModel, ...VALID_VISION_MODELS]))
    : Array.from(new Set([primaryModel, ...VALID_TEXT_FALLBACKS]));

  let rawResponseText = '';
  let usedModel = candidateModels[0];
  let lastErrorMsg = '';

  for (const model of candidateModels.slice(0, 3)) {
    try {
      const { data, error } = await supabase.functions.invoke('planner-ai-proxy', {
        body: {
          action: 'chat',
          provider: 'openrouter',
          org_id: params.orgId,
          model,
          temperature: 0.25,
          maxTokens: 1400,
          json: true,
          systemPrompt,
          messages: messagesPayload,
        },
      });
      const payload = (data ?? {}) as { ok?: boolean; text?: string; model?: string; error?: string };
      if (!error && payload.ok && payload.text) {
        rawResponseText = payload.text;
        usedModel = payload.model || model;
        break;
      }
      lastErrorMsg = payload.error || error?.message || 'Model tidak merespons';
    } catch (err) {
      lastErrorMsg = err instanceof Error ? err.message : 'Koneksi AI terputus';
    }
  }

  if (!rawResponseText) {
    if (lastErrorMsg) {
      reportAiIncident({
        orgId: params.orgId,
        sessionId: params.sessionId,
        kind: 'gagal_eksekusi',
        severity: 'warning',
        errorCode: 'LLM_PROXY_FALLBACK',
        title: 'Model percakapan eksternal tidak merespons (beralih ke Kopilot Lokal)',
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
      reasonHint: lastErrorMsg || 'Kunci OpenRouter belum tersambung',
    });
  }

  let parsed: LlmProposedPayload | null = null;
  try {
    const cleanedJson = rawResponseText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    parsed = JSON.parse(cleanedJson) as LlmProposedPayload;
  } catch {
    parsed = { reply: rawResponseText.trim() };
  }

  const replyText = cleanText(parsed?.reply || rawResponseText, 2400) || 'Baik, ini hasilnya:';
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

  return {
    content: replyText,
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
