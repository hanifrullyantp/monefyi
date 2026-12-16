import { parseIndonesianAmount } from '@agent-core/intent/amount';
import { normalizeIntentText, type IntentFrame, type IntentStep } from '@agent-core/intent/schema';
import type { ChatRichBlock, PersistentChatMessage } from '@/lib/chat/chatBlocks';
import type { ChatEngineResponse } from '@/services/chatCommandEngine';
import { useChatWorkspaceStore } from '@/store/chatWorkspaceStore';
import {
  resolveStepEntities,
  type EntityFocusContext,
  type EntityPoolData,
} from './entityResolver';
import { formatCanonicalIdr, frameStepToCanonical } from './canonical';

export interface DispatchContext {
  sessionId: string;
  originalText: string;
  data: EntityPoolData;
  focus: EntityFocusContext;
}

export type CanonicalRunner = (canonicalText: string) => Promise<ChatEngineResponse | null>;

interface PendingDraftMatch {
  message: PersistentChatMessage;
  blockIndex: number;
  block: Extract<ChatRichBlock, { type: 'pratinjau_realisasi' | 'kartu_tindakan' }>;
  precedingUserText: string | null;
}

function findNewestPendingDraft(sessionId: string): PendingDraftMatch | null {
  const msgs = useChatWorkspaceStore.getState().messagesBySession[sessionId] ?? [];
  for (let i = msgs.length - 1; i >= 0; i -= 1) {
    const m = msgs[i];
    if (m.role !== 'assistant' || !Array.isArray(m.blocks)) continue;
    for (let bIdx = m.blocks.length - 1; bIdx >= 0; bIdx -= 1) {
      const blk = m.blocks[bIdx];
      if (
        (blk.type === 'pratinjau_realisasi' && blk.status === 'menunggu') ||
        (blk.type === 'kartu_tindakan' && blk.status === 'menunggu')
      ) {
        let precedingUserText: string | null = null;
        for (let u = i - 1; u >= 0; u -= 1) {
          if (msgs[u].role === 'user') {
            precedingUserText = msgs[u].content;
            break;
          }
        }
        return { message: m, blockIndex: bIdx, block: blk, precedingUserText };
      }
    }
  }
  return null;
}

function cancelPendingDraftBlock(
  sessionId: string,
  draft: PendingDraftMatch,
): void {
  const ws = useChatWorkspaceStore.getState();
  const targetBlk = draft.block;
  if (targetBlk.type === 'pratinjau_realisasi') {
    ws.updateBlockStatus(
      sessionId,
      draft.message.id,
      (b) => b.type === 'pratinjau_realisasi' && b.batchId === targetBlk.batchId,
      (b) => (b.type === 'pratinjau_realisasi' ? { ...b, status: 'dibatalkan' } : b),
    );
  } else {
    ws.updateBlockStatus(
      sessionId,
      draft.message.id,
      (b) => b.type === 'kartu_tindakan' && b.actionId === targetBlk.actionId,
      (b) => (b.type === 'kartu_tindakan' ? { ...b, status: 'dibatalkan' } : b),
    );
  }
}

function replaceNominalInText(baseText: string, newAmountRp: number): string {
  const replacement = formatCanonicalIdr(newAmountRp);
  const replaced = baseText.replace(
    /(?:rp\.?\s*)?\d{1,3}(?:[.,]\d{3})+|\b\d+(?:[.,]\d+)?\s*(?:juta|jt|ribu|rb|k)\b|\b\d{5,}\b/i,
    replacement,
  );
  if (replaced !== baseText) return replaced;
  return `${baseText.trim()} ${replacement}`;
}

function buildMissingProjectPrompt(
  question: string,
  projects: EntityPoolData['projects'],
  stepSpan: string,
): ChatEngineResponse {
  const active = projects.filter((p) => p.status !== 'archived').slice(0, 3);
  if (active.length === 0) {
    return {
      content: `${question} Belum ada proyek aktif di organisasi ini.`,
      blocks: [{ v: 1, type: 'teks', content: `${question} Belum ada proyek aktif di organisasi ini.` }],
      toolSteps: ['Slot proyek kosong'],
      modelUsed: 'Froyek Intent Dispatcher',
      degraded: false,
    };
  }
  return {
    content: question,
    blocks: [
      { v: 1, type: 'teks', content: question },
      {
        v: 1,
        type: 'pertanyaan_dengan_tombol',
        question,
        options: active.map((p, idx) => ({
          id: `slot-proj-${p.id}`,
          label: p.client_name ? `${p.name} (${p.client_name})` : p.name,
          prompt: `${stepSpan} di proyek ${p.name}`,
          variant: idx === 0 ? 'primary' : 'secondary',
        })),
      },
    ],
    toolSteps: ['Minta kejelasan proyek'],
    modelUsed: 'Froyek Intent Dispatcher',
    degraded: false,
  };
}

function buildAmbiguousResponse(
  label: string,
  candidates: Array<{ id: string; name: string }>,
  stepSpan: string,
): ChatEngineResponse {
  const question = `Ada ${candidates.length} ${label} yang namanya mirip. Pilih yang dimaksud:`;
  return {
    content: question,
    blocks: [
      { v: 1, type: 'teks', content: question },
      {
        v: 1,
        type: 'pertanyaan_dengan_tombol',
        question,
        options: candidates.slice(0, 4).map((c, idx) => ({
          id: `ambig-${c.id}`,
          label: c.name,
          prompt: `${stepSpan} (${c.name})`,
          variant: idx === 0 ? 'primary' : 'secondary',
        })),
      },
    ],
    toolSteps: [`Disambiguasi ${candidates.length} ${label}`],
    modelUsed: 'Froyek Intent Dispatcher',
    degraded: false,
  };
}

function computeUncoveredSpans(originalText: string, steps: readonly IntentStep[]): string | null {
  if (steps.length === 0) return null;
  let remaining = normalizeIntentText(originalText);
  for (const s of steps) {
    const sp = normalizeIntentText(s.span);
    if (!sp) continue;
    remaining = remaining.replace(sp, ' ').replace(/\s+/g, ' ').trim();
  }
  const meaningful = remaining
    .replace(/\b(?:dan|lalu|kemudian|terus|serta|juga|tolong|coba|dong|ya)\b/gi, ' ')
    .replace(/[^a-z0-9]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return meaningful.length >= 4 ? remaining : null;
}

async function handleDraftCancelOrRevision(
  step: IntentStep,
  ctx: DispatchContext,
  runCanonical: CanonicalRunner,
): Promise<ChatEngineResponse> {
  const draft = findNewestPendingDraft(ctx.sessionId);
  if (!draft) {
    const msg = step.intent === 'batal'
      ? 'Tidak ada draf aktif yang menunggu konfirmasi untuk dibatalkan.'
      : 'Tidak ada draf aktif untuk direvisi.';
    return {
      content: msg,
      blocks: [{ v: 1, type: 'teks', content: msg }],
      toolSteps: ['Cek draf menunggu di sesi -> kosong'],
      modelUsed: 'Froyek Draft Reviser',
      degraded: false,
    };
  }

  if (step.intent === 'batal') {
    cancelPendingDraftBlock(ctx.sessionId, draft);
    const label = draft.block.type === 'kartu_tindakan' ? draft.block.title : 'pratinjau realisasi';
    const msg = `Draf **${label}** sudah dibatalkan.`;
    return {
      content: msg,
      blocks: [{ v: 1, type: 'teks', content: msg }],
      toolSteps: ['Batalkan draf aktif secara deterministik'],
      modelUsed: 'Froyek Draft Reviser',
      degraded: false,
    };
  }

  // revisi_draf
  const resolved = resolveStepEntities(step, ctx.data, ctx.focus);
  const newAmount = resolved.nominalText ? parseIndonesianAmount(resolved.nominalText) : null;
  const newProjName = resolved.project?.name ?? null;
  const newItem = resolved.itemText ?? null;

  let nextCanonical: string | null = null;
  if (draft.block.type === 'pratinjau_realisasi') {
    const row0 = draft.block.preview?.rows?.[0];
    const amt = newAmount ?? row0?.nominal ?? 0;
    const item = newItem ?? row0?.item ?? 'pengeluaran';
    const proj = (step.entities.proyek ? newProjName : null) ?? row0?.projectName ?? null;
    if (amt > 0) {
      nextCanonical = proj
        ? `catat biaya ${item} ${formatCanonicalIdr(amt)} di ${proj}`
        : `catat biaya ${item} ${formatCanonicalIdr(amt)}`;
    } else if (draft.block.sourceText && newAmount) {
      nextCanonical = replaceNominalInText(draft.block.sourceText, newAmount);
    }
  } else {
    const payload = draft.block.payload ?? {};
    if (draft.block.intentKey === 'create_todo') {
      const nextTitle = resolved.titleText ?? newItem ?? String(payload.title ?? '').trim();
      const origProj = ctx.data.projects.find((p) => p.id === payload.projectId)?.name ?? null;
      const proj = (step.entities.proyek ? newProjName : null) ?? origProj;
      if (nextTitle) {
        nextCanonical = proj ? `buatkan tugas ${nextTitle} di ${proj}` : `buatkan tugas ${nextTitle}`;
      }
    } else if (typeof payload.text === 'string' && payload.text.trim()) {
      nextCanonical = newAmount ? replaceNominalInText(payload.text, newAmount) : payload.text;
    } else if (draft.precedingUserText) {
      nextCanonical = newAmount
        ? replaceNominalInText(draft.precedingUserText, newAmount)
        : draft.precedingUserText;
    }
  }

  if (!nextCanonical) {
    const msg = 'Sebutkan angka atau bagian yang ingin diubah dari draf aktif (misal nominal baru atau proyek tujuan).';
    return {
      content: msg,
      blocks: [{ v: 1, type: 'teks', content: msg }],
      toolSteps: ['Revisi draf butuh slot perubahan jelas'],
      modelUsed: 'Froyek Draft Reviser',
      degraded: false,
    };
  }

  cancelPendingDraftBlock(ctx.sessionId, draft);
  const fresh = await runCanonical(nextCanonical);
  if (fresh) {
    return {
      ...fresh,
      toolSteps: ['Batalkan pratinjau lama & siapkan pratinjau revisi', ...(fresh.toolSteps ?? [])],
    };
  }
  const errMsg = 'Draf lama dibatalkan, namun pratinjau revisi belum terbentuk. Coba tulis ulang perintah lengkapnya.';
  return {
    content: errMsg,
    blocks: [{ v: 1, type: 'teks', content: errMsg }],
    toolSteps: ['Revisi draf gagal menghasilkan kartu baru'],
    modelUsed: 'Froyek Draft Reviser',
    degraded: false,
  };
}

export async function dispatchFrame(
  frame: IntentFrame,
  ctx: DispatchContext,
  runCanonical: CanonicalRunner,
): Promise<ChatEngineResponse | null> {
  if (!frame.steps || frame.steps.length === 0) return null;

  // Single revisi_draf / batal runs deterministically against session workspace state
  if (frame.steps.length === 1 && (frame.steps[0].intent === 'revisi_draf' || frame.steps[0].intent === 'batal')) {
    return handleDraftCancelOrRevision(frame.steps[0], ctx, runCanonical);
  }

  const contents: string[] = [];
  const blocks: ChatRichBlock[] = [];
  const toolSteps: string[] = [];
  const unhandledSpans: string[] = [];
  let modelUsed = 'Froyek Intent Router';
  let degraded = false;
  const quickReplies: string[] = [];

  for (const step of frame.steps.slice(0, 4)) {
    if (step.intent === 'revisi_draf' || step.intent === 'batal') {
      const dRes = await handleDraftCancelOrRevision(step, ctx, runCanonical);
      contents.push(dRes.content);
      blocks.push(...(dRes.blocks ?? []));
      toolSteps.push(...(dRes.toolSteps ?? []));
      continue;
    }

    const resolved = resolveStepEntities(step, ctx.data, ctx.focus);

    if (resolved.projectAmbiguous && resolved.projectAmbiguous.length > 1) {
      if (frame.steps.length === 1) {
        return buildAmbiguousResponse('proyek', resolved.projectAmbiguous, step.span);
      }
      unhandledSpans.push(step.span);
      continue;
    }

    if (resolved.estimationAmbiguous && resolved.estimationAmbiguous.length > 1) {
      if (frame.steps.length === 1) {
        return buildAmbiguousResponse(
          'Estimator',
          resolved.estimationAmbiguous.map((x) => ({ id: x.id, name: x.title })),
          step.span,
        );
      }
      unhandledSpans.push(step.span);
      continue;
    }

    const built = frameStepToCanonical(step, resolved);

    if (!built.canonical && built.missingSlot) {
      if (built.missingSlot === 'proyek') {
        if (frame.steps.length === 1) {
          return buildMissingProjectPrompt(
            built.missingQuestion || 'Untuk proyek mana perintah ini?',
            ctx.data.projects,
            step.span,
          );
        }
        unhandledSpans.push(step.span);
        continue;
      }
      const qMsg = built.missingQuestion || 'Bisa sebutkan rincian yang masih kurang?';
      if (frame.steps.length === 1) {
        return {
          content: qMsg,
          blocks: [{ v: 1, type: 'teks', content: qMsg }],
          toolSteps: [`Slot "${built.missingSlot}" belum lengkap`],
          modelUsed: 'Froyek Intent Dispatcher',
          degraded: false,
        };
      }
      unhandledSpans.push(step.span);
      continue;
    }

    const textToRun = built.canonical ?? step.span;
    const stepRes = textToRun ? await runCanonical(textToRun) : null;
    if (stepRes && stepRes.content) {
      contents.push(stepRes.content);
      blocks.push(...(stepRes.blocks ?? []));
      if (stepRes.toolSteps?.length) toolSteps.push(...stepRes.toolSteps);
      if (stepRes.modelUsed) modelUsed = stepRes.modelUsed;
      if (stepRes.degraded) degraded = true;
      if (stepRes.quickReplies?.length) quickReplies.push(...stepRes.quickReplies);
    } else if (frame.steps.length === 1) {
      return null;
    } else {
      unhandledSpans.push(step.span);
    }
  }

  if (contents.length === 0) return null;

  const extraUncovered = frame.steps.length > 1 ? computeUncoveredSpans(ctx.originalText, frame.steps) : null;
  if (extraUncovered) unhandledSpans.push(extraUncovered);

  if (unhandledSpans.length > 0) {
    const note = `Bagian yang belum saya kerjakan: ${unhandledSpans.map((u) => `"${u}"`).join(', ')}.`;
    contents.push(note);
    blocks.push({ v: 1, type: 'teks', content: note });
  }

  return {
    content: contents.join('\n\n'),
    blocks,
    toolSteps,
    modelUsed,
    degraded,
    ...(quickReplies.length > 0 ? { quickReplies: Array.from(new Set(quickReplies)).slice(0, 3) } : {}),
  };
}
