import {
  validateWorkspacePatchEnvelope,
  type PatchFirewallValidationResult,
  type ValidatedWorkspacePatchOp,
  type WorkspaceJsonTwinV1,
  type WorkspacePatchEnvelopeInput,
} from '@agent-core/workspaceJson';
import type { AppControlAction } from '../lib/chat/appControlEngine';
import type { ChatActionCardBlock } from '../lib/chat/chatBlocks';
import {
  calcItemRow,
  emptyItem,
  hppFromSellingAndMargin,
  normalizeEstimationItem,
} from '../lib/estimatorCalc';
import { supabase } from '../lib/supabase';
import { useAppStore } from '../store/appStore';
import { isTimeMachineActive } from '../store/timeMachineStore';
import { useWorkspaceJsonTwinStore } from '../store/workspaceJsonTwinStore';
import type { EstimationItemDraft, PricelistCategory } from '../types/estimator';
import { createCostRealization, deleteCostRealization } from './costService';
import {
  ensurePreWriteSafetyBackup,
  markAiIncidentRecovered,
  reportAiIncident,
} from './aiErrorReportService';
import { recordAuditActionEvent } from './backupAuditService';
import {
  appendItemsToEstimation,
  createEstimation,
  deleteEstimation,
  estimationToFormDraft,
  generateEstimationCode,
  loadEstimation,
  newEstimationDraft,
  restoreEstimationItemsSnapshot,
  updateEstimation,
} from './estimatorService';
import { ensureCounterpartyFromSource } from './financeV2/counterpartyService';
import { createPayable, reversePayable } from './financeV2/payableService';
import { createReceivable, reverseReceivable } from './financeV2/receivableService';
import { createProjectIncome, deleteProjectIncome } from './incomeService';
import {
  createPricelistItem,
  deletePricelistItem,
  updatePricelistItem,
} from './pricelistService';
import { archiveProject, createProject } from './projectService';
import {
  createRapItem,
  deleteRapItem,
  syncProjectBudgetFromRap,
  updateRapItem,
} from './rapService';
import { createTodo, updateTodo } from './todoService';
import { createWorkItem, deleteWorkItem, updateWorkItem } from './workItemService';

export interface PreparedWorkspacePatchResult {
  ok: boolean;
  validation: PatchFirewallValidationResult;
  actionCard: ChatActionCardBlock | null;
  immediateNavigationActions: AppControlAction[];
  diffLines: string[];
  errorMessage?: string;
}

export interface WorkspacePatchCommitResult {
  ok: boolean;
  idempotentReplay?: boolean;
  undoGroupId?: string;
  newRev?: string;
  safetySnapshotId?: string | null;
  appliedSummaries: string[];
  navigationActions: AppControlAction[];
  errorCode?: string;
  errorMessage?: string;
}

type InverseUndoStep =
  | {
      kind: 'restore_estimation_items';
      estimationId: string;
      previousItems: EstimationItemDraft[];
    }
  | {
      kind: 'delete_created_estimation';
      estimationId: string;
    }
  | {
      kind: 'restore_project_fields';
      projectId: string;
      previousFields: Record<string, unknown>;
    }
  | {
      kind: 'delete_created_work_item';
      workItemId: string;
    }
  | {
      kind: 'restore_work_item_fields';
      workItemId: string;
      previousFields: Record<string, unknown>;
    }
  | {
      kind: 'cancel_created_todo';
      todoId: string;
      localTodoId?: string;
    }
  | {
      kind: 'restore_todo_fields';
      todoId: string;
      previousFields: Record<string, unknown>;
    }
  | {
      kind: 'delete_created_cost';
      costId: string;
      projectId: string;
      localTxId?: string;
    }
  | {
      kind: 'restore_estimation_header';
      estimationId: string;
      previousFields: Record<string, unknown>;
    }
  | {
      kind: 'archive_created_project';
      projectId: string;
    }
  | {
      kind: 'delete_created_rap_item';
      rapItemId: string;
      projectId: string;
    }
  | {
      kind: 'restore_rap_item';
      rapItemId: string;
      projectId: string;
      previousItem: Record<string, unknown>;
    }
  | {
      kind: 'recreate_removed_rap_item';
      projectId: string;
      removedItem: Record<string, unknown>;
    }
  | {
      kind: 'recreate_removed_work_item';
      projectId: string;
      removedItem: Record<string, unknown>;
    }
  | {
      kind: 'delete_created_project_income';
      incomeId: string;
      projectId: string;
      localTxId?: string;
    }
  | {
      kind: 'reverse_created_payable';
      payableId: string;
      orgId: string;
    }
  | {
      kind: 'reverse_created_receivable';
      receivableId: string;
      orgId: string;
    }
  | {
      kind: 'delete_created_pricelist_item';
      pricelistItemId: string;
    }
  | {
      kind: 'restore_pricelist_item';
      pricelistItemId: string;
      previousFields: Record<string, unknown>;
    };

interface StoredWorkspacePatchUndoRecord {
  undoGroupId: string;
  orgId: string;
  demoActive: boolean;
  baseRev: string;
  safetySnapshotId?: string | null;
  appliedSummaries?: string[];
  previousTwinInputSnapshot: ReturnType<typeof useWorkspaceJsonTwinStore.getState>['lastBuildInput'];
  previousHydratedSnapshot: ReturnType<
    typeof useWorkspaceJsonTwinStore.getState
  >['hydratedEstimationsById'];
  previousHydratedProjectsSnapshot?: ReturnType<
    typeof useWorkspaceJsonTwinStore.getState
  >['hydratedProjectDeepById'];
  inverseSteps: InverseUndoStep[];
  undone: boolean;
  createdAt: string;
}

const WS_PATCH_UNDO_STORAGE_KEY = 'froyek.workspaceJson.undoRegistry.v1';
const MAX_STORED_WS_UNDO = 40;
const committedByIdempotencyKey = new Map<string, WorkspacePatchCommitResult>();
const patchUndoRegistry = new Map<string, StoredWorkspacePatchUndoRecord>();

function readPersistedUndoList(): StoredWorkspacePatchUndoRecord[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(WS_PATCH_UNDO_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredWorkspacePatchUndoRecord[]) : [];
  } catch {
    return [];
  }
}

function savePatchUndoRecord(record: StoredWorkspacePatchUndoRecord): void {
  patchUndoRegistry.set(record.undoGroupId, record);
  if (typeof localStorage === 'undefined') return;
  try {
    const list = readPersistedUndoList().filter((r) => r.undoGroupId !== record.undoGroupId);
    list.unshift(record);
    localStorage.setItem(
      WS_PATCH_UNDO_STORAGE_KEY,
      JSON.stringify(list.slice(0, MAX_STORED_WS_UNDO)),
    );
  } catch {
    // abaikan bila kuota penuh; salinan memori & planner_reversible_actions tetap menjaga Undo
  }
}

function loadPatchUndoRecord(undoGroupId: string): StoredWorkspacePatchUndoRecord | null {
  if (patchUndoRegistry.has(undoGroupId)) {
    return patchUndoRegistry.get(undoGroupId) ?? null;
  }
  const persisted = readPersistedUndoList().find((r) => r.undoGroupId === undoGroupId) ?? null;
  if (persisted) {
    patchUndoRegistry.set(undoGroupId, persisted);
  }
  return persisted;
}

export function resetWorkspacePatchRegistriesForTest(): void {
  committedByIdempotencyKey.clear();
  patchUndoRegistry.clear();
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(WS_PATCH_UNDO_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
}

/**
 * Hanya mengosongkan Map RAM tanpa menghapus localStorage untuk menguji ketahanan Undo setelah refresh browser (F5).
 */
export function clearWorkspacePatchMemoryCacheForTest(): void {
  committedByIdempotencyKey.clear();
  patchUndoRegistry.clear();
}

export function hasWorkspacePatchUndoRecord(undoGroupId: string): boolean {
  const rec = loadPatchUndoRecord(undoGroupId);
  return Boolean(rec && !rec.undone);
}

function toEstimationDraftItem(
  sanitized: Record<string, unknown>,
  sortOrder: number,
): EstimationItemDraft {
  const base = emptyItem(sortOrder);
  const qty = Number(sanitized.qty) > 0 ? Number(sanitized.qty) : 1;
  const sellingPerUnit = Math.max(0, Math.round(Number(sanitized.selling_per_unit_rp) || 0));
  const marginPct = base.margin_pct;
  const hppPerUnit = hppFromSellingAndMargin(sellingPerUnit, marginPct);
  const catRaw = String(sanitized.category || 'material').toLowerCase();
  const normalizedCat =
    catRaw === 'subkon' ? 'jasa' : catRaw === 'lainnya' ? 'other' : catRaw;
  const validCats: PricelistCategory[] = ['material', 'upah', 'alat', 'jasa', 'borongan', 'other'];
  const category: PricelistCategory = validCats.includes(normalizedCat as PricelistCategory)
    ? (normalizedCat as PricelistCategory)
    : 'material';

  const draft: EstimationItemDraft = {
    ...base,
    name: String(sanitized.name || 'Pekerjaan'),
    category,
    unit: String(sanitized.unit || 'ls'),
    qty,
    hpp_per_unit: hppPerUnit,
    margin_pct: marginPct,
    selling_price_per_unit: sellingPerUnit,
    notes: String(sanitized.notes || ''),
    sort_order: sortOrder,
  };
  return normalizeEstimationItem({ ...draft, ...calcItemRow(draft, 'margin') });
}

function derivePrimaryRouteFromOps(ops: readonly ValidatedWorkspacePatchOp[]): string {
  for (const op of ops) {
    if (op.entityIds.estimationId) return `/app/estimator/${op.entityIds.estimationId}`;
    if (op.entityIds.projectId) return `/app/projects/${op.entityIds.projectId}`;
    if (op.domain === 'project_doc_append') return '/app/projects';
    if (op.domain === 'pricelist_items_append' || op.domain === 'pricelist_item_mutate') {
      return '/app/estimator/pricelist';
    }
    if (
      op.domain === 'finance_realizations_append' ||
      op.domain === 'finance_payables_append' ||
      op.domain === 'finance_receivables_append'
    ) {
      return '/app/finance-v2';
    }
    if (op.domain === 'todos_append' || op.domain === 'todo_mutate') return '/app?tab=home';
  }
  return '/app';
}

/**
 * Tahap PREPARE: Memvalidasi usulan patch lewat 8-Gate Firewall dan membangun Kartu Pratinjau Diff
 * dengan alamat JSON Pointer yang presisi tanpa mengubah 1 baris data pun di database.
 */
export function prepareWorkspaceJsonPatch(params: {
  twin: WorkspaceJsonTwinV1;
  envelope: WorkspacePatchEnvelopeInput;
  readOnlyAiMode?: boolean;
  cardTitle?: string;
}): PreparedWorkspacePatchResult {
  const effectiveReadOnly = Boolean(params.readOnlyAiMode) || isTimeMachineActive();
  const validation = validateWorkspacePatchEnvelope(params.twin, params.envelope, {
    readOnlyAiMode: effectiveReadOnly,
  });

  if (!validation.ok) {
    reportAiIncident({
      orgId: params.twin.meta.orgId,
      orgName: params.twin.meta.orgName,
      kind: 'dicegah_firewall',
      errorCode: validation.errorCode || 'FIREWALL_REJECTED',
      title: `8-Gate Firewall menolak usulan tulis (${validation.errorCode || 'DITOLAK'})`,
      detail: validation.errorMessage || 'Usulan perubahan tidak memenuhi aturan keamanan tulis.',
      targetPaths: (params.envelope?.ops ?? []).map((o) => String(o?.path || '')),
      baseRev: params.envelope?.baseRev || params.twin.meta.rev,
      recoveryStatus: 'aman_dicegah',
    });
    return {
      ok: false,
      validation,
      actionCard: null,
      immediateNavigationActions: [],
      diffLines: [],
      errorMessage: validation.errorMessage,
    };
  }

  const navOps = validation.validatedOps.filter((o) => o.op === 'navigate');
  const mutatingOps = validation.validatedOps.filter((o) => o.op !== 'navigate');

  const immediateNavigationActions: AppControlAction[] = navOps.map((o) => ({
    kind: 'navigate',
    route: String(o.sanitizedValue?.url || '/app'),
    targetLabel: String(o.sanitizedValue?.label || 'Halaman Aplikasi'),
    summary: o.humanDiffSummary,
  }));

  if (mutatingOps.length === 0) {
    return {
      ok: true,
      validation,
      actionCard: null,
      immediateNavigationActions,
      diffLines: navOps.map((o) => o.humanDiffSummary),
    };
  }

  const diffLines = mutatingOps.map((op) => `[${op.op} ${op.path}] ${op.humanDiffSummary}`);
  const previewText = [
    `rev: ${validation.baseRev}`,
    ...diffLines.slice(0, 6),
    diffLines.length > 6 ? `… +${diffLines.length - 6} perubahan alamat lainnya` : null,
  ]
    .filter(Boolean)
    .join('\n');

  const defaultTitle =
    mutatingOps.length === 1
      ? mutatingOps[0].humanDiffSummary.slice(0, 88)
      : `Terapkan ${mutatingOps.length} perubahan terverifikasi pada Workspace JSON`;

  const actionCard: ChatActionCardBlock = {
    v: 1,
    type: 'kartu_tindakan',
    actionId: `act-ws-patch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: params.cardTitle || defaultTitle,
    summary:
      params.envelope.summary ||
      `Memperbarui ${mutatingOps.length} alamat data tervalidasi skema & kunci revisi (${validation.baseRev}).`,
    preview: previewText,
    agentName: 'Workspace JSON Firewall',
    reversible: true,
    intentKey: 'apply_workspace_json_patch',
    isNeverAutonomous: mutatingOps.some((o) => o.isNeverAutonomous),
    isMoneyAction: validation.isMoneyAction,
    allowAlwaysApprove: false,
    route: derivePrimaryRouteFromOps(mutatingOps),
    payload: {
      envelope: {
        baseRev: validation.baseRev,
        idempotencyKey: validation.idempotencyKey,
        summary: params.envelope.summary,
        ops: mutatingOps.map((o) => ({
          op: o.op,
          path: o.path,
          value: o.sanitizedValue,
        })),
      },
    },
    status: 'menunggu',
  };

  return {
    ok: true,
    validation,
    actionCard,
    immediateNavigationActions,
    diffLines,
  };
}

/**
 * Tahap COMMIT: Memverifikasi ulang 8-Gate Firewall terhadap revisi JSON Twin terkini (anti-konflik),
 * menyimpan snapshot Undo sebelum menulis, lalu menjalankan perubahan lewat domain service resmi.
 */
export async function commitWorkspaceJsonPatch(params: {
  currentTwin: WorkspaceJsonTwinV1;
  envelope: WorkspacePatchEnvelopeInput;
  orgId: string;
  userId?: string | null;
  demoActive: boolean;
  readOnlyAiMode?: boolean;
}): Promise<WorkspacePatchCommitResult> {
  const idemKey = String(params.envelope?.idempotencyKey ?? '').trim();
  if (idemKey && committedByIdempotencyKey.has(idemKey)) {
    const cached = committedByIdempotencyKey.get(idemKey)!;
    return { ...cached, idempotentReplay: true };
  }

  const effectiveReadOnly = Boolean(params.readOnlyAiMode) || isTimeMachineActive();
  const recheck = validateWorkspacePatchEnvelope(params.currentTwin, params.envelope, {
    readOnlyAiMode: effectiveReadOnly,
  });
  if (!recheck.ok) {
    reportAiIncident({
      orgId: params.orgId || params.currentTwin.meta.orgId,
      orgName: params.currentTwin.meta.orgName,
      userId: params.userId,
      kind: 'dicegah_firewall',
      errorCode: recheck.errorCode || 'STALE_REVISION_CONFLICT',
      title: `Commit dicegah Firewall (${recheck.errorCode || 'DITOLAK'})`,
      detail: recheck.errorMessage || 'Revisi data telah berubah sebelum perubahan dijalankan.',
      targetPaths: (params.envelope?.ops ?? []).map((o) => String(o?.path || '')),
      baseRev: params.envelope?.baseRev ?? null,
      recoveryStatus: 'aman_dicegah',
    });
    return {
      ok: false,
      appliedSummaries: [],
      navigationActions: [],
      errorCode: recheck.errorCode,
      errorMessage: recheck.errorMessage,
    };
  }

  // Kait otomatis ke sistem Backup Fase I sebelum 1 baris data pun diubah
  const safetyBackup = await ensurePreWriteSafetyBackup({
    orgId: params.orgId || params.currentTwin.meta.orgId,
    demoActive: params.demoActive,
    reason: params.envelope.summary || 'workspace_json_patch',
  });

  const twinStore = useWorkspaceJsonTwinStore.getState();
  const previousTwinInputSnapshot = twinStore.lastBuildInput
    ? (JSON.parse(JSON.stringify(twinStore.lastBuildInput)) as typeof twinStore.lastBuildInput)
    : null;
  const previousHydratedSnapshot = JSON.parse(
    JSON.stringify(twinStore.hydratedEstimationsById),
  ) as typeof twinStore.hydratedEstimationsById;
  const previousHydratedProjectsSnapshot = JSON.parse(
    JSON.stringify(twinStore.hydratedProjectDeepById),
  ) as typeof twinStore.hydratedProjectDeepById;

  const inverseSteps: InverseUndoStep[] = [];
  const appliedSummaries: string[] = [];
  const navigationActions: AppControlAction[] = [];

  // Kelompokkan append_item ke Estimator yang sama agar tersimpan dalam 1 transaksi atomik
  const pendingEstAppends = new Map<string, ValidatedWorkspacePatchOp[]>();
  const otherOps: ValidatedWorkspacePatchOp[] = [];

  for (const op of recheck.validatedOps) {
    if (op.domain === 'estimation_items_append' && op.entityIds.estimationId) {
      const estId = op.entityIds.estimationId;
      pendingEstAppends.set(estId, [...(pendingEstAppends.get(estId) ?? []), op]);
    } else {
      otherOps.push(op);
    }
  }

  try {
    // A. Eksekusi grup append_item Estimator
    for (const [estId, groupOps] of pendingEstAppends.entries()) {
      const newDrafts = groupOps.map((op, idx) =>
        toEstimationDraftItem(op.sanitizedValue ?? {}, idx),
      );

      if (!params.demoActive) {
        const res = await appendItemsToEstimation(estId, newDrafts);
        if (!res) {
          throw new Error(`Estimator "${estId}" tidak ditemukan di database.`);
        }
        inverseSteps.push({
          kind: 'restore_estimation_items',
          estimationId: estId,
          previousItems: res.previousItems,
        });
        twinStore.registerHydratedEstimation(res.updated);
      } else {
        // Mode Demo / Unit Test: mutasi pohon input lokal secara deterministik
        twinStore.mutateCurrentInput((prev) => ({
          ...prev,
          estimations: (prev.estimations ?? []).map((e) => {
            if (e.id !== estId) return e;
            const prevItems = Array.isArray(e.items) ? [...e.items] : [];
            const appended = newDrafts.map((d, idx) => ({
              ...d,
              id: `demo-est-item-${Date.now()}-${idx}`,
            }));
            const nextItems = [...prevItems, ...appended];
            const nextTotal = nextItems.reduce(
              (s, it) => s + Math.round(Number(it.total_selling) || 0),
              0,
            );
            return {
              ...e,
              items: nextItems,
              total_selling_price: nextTotal,
              updated_at: new Date().toISOString(),
            };
          }),
        }));
      }

      for (const op of groupOps) {
        appliedSummaries.push(op.humanDiffSummary);
      }
    }

    // B. Eksekusi operasi lainnya secara berurutan
    for (const op of otherOps) {
      if (op.domain === 'ui_navigation') {
        navigationActions.push({
          kind: 'navigate',
          route: String(op.sanitizedValue?.url || '/app'),
          targetLabel: String(op.sanitizedValue?.label || 'Halaman'),
          summary: op.humanDiffSummary,
        });
        appliedSummaries.push(op.humanDiffSummary);
        continue;
      }

      if (op.domain === 'estimation_item_mutate') {
        const estId = op.entityIds.estimationId!;
        const itemId = op.entityIds.estimationItemId!;

        if (!params.demoActive) {
          const fullEst = await loadEstimation(estId);
          if (!fullEst) throw new Error(`Estimator "${estId}" gagal dimuat dari database.`);
          const formDraft = await estimationToFormDraft(fullEst);
          const previousItems = formDraft.items.map((it) => ({ ...it }));

          const nextItems =
            op.op === 'soft_remove_item'
              ? formDraft.items
                  .filter((it, idx) => (fullEst.items?.[idx]?.id || `item-${idx + 1}`) !== itemId)
                  .map((it, idx) => ({ ...it, sort_order: idx }))
              : formDraft.items.map((it, idx) => {
                  const curId = fullEst.items?.[idx]?.id || `item-${idx + 1}`;
                  if (curId !== itemId) return it;
                  return toEstimationDraftItem(op.sanitizedValue ?? {}, idx);
                });

          const updated = await updateEstimation(estId, {
            ...formDraft,
            items: nextItems,
          });
          inverseSteps.push({
            kind: 'restore_estimation_items',
            estimationId: estId,
            previousItems,
          });
          twinStore.registerHydratedEstimation(updated);
        } else {
          twinStore.mutateCurrentInput((prev) => ({
            ...prev,
            estimations: (prev.estimations ?? []).map((e) => {
              if (e.id !== estId) return e;
              const curItems = Array.isArray(e.items) ? [...e.items] : [];
              const nextItems =
                op.op === 'soft_remove_item'
                  ? curItems.filter((it, idx) => (it.id || `item-${idx + 1}`) !== itemId)
                  : curItems.map((it, idx) => {
                      const curId = it.id || `item-${idx + 1}`;
                      if (curId !== itemId) return it;
                      const updatedDraft = toEstimationDraftItem(op.sanitizedValue ?? {}, idx);
                      return { ...updatedDraft, id: curId };
                    });
              const nextTotal = nextItems.reduce(
                (s, it) => s + Math.round(Number(it.total_selling) || 0),
                0,
              );
              return {
                ...e,
                items: nextItems,
                total_selling_price: nextTotal,
                updated_at: new Date().toISOString(),
              };
            }),
          }));
        }

        appliedSummaries.push(op.humanDiffSummary);
        continue;
      }

      if (op.domain === 'estimation_doc_append') {
        const val = op.sanitizedValue ?? {};
        const rawItems = Array.isArray(val.items) ? (val.items as Array<Record<string, unknown>>) : [];
        const itemDrafts = rawItems.map((ri, idx) => toEstimationDraftItem(ri, idx));

        if (!params.demoActive) {
          const estCode = await generateEstimationCode(params.orgId);
          const baseDraft = newEstimationDraft(estCode);
          const created = await createEstimation(
            params.orgId,
            params.userId || 'system',
            {
              ...baseDraft,
              title: String(val.title || 'Estimasi Baru'),
              customer_name: String(val.owner_name || ''),
              customer_phone: String(val.owner_phone || ''),
              customer_address: String(val.owner_address || ''),
              project_id: val.linked_project_id ? String(val.linked_project_id) : null,
              status: 'wa',
              items: itemDrafts.length > 0 ? itemDrafts : baseDraft.items,
            },
          );
          inverseSteps.push({
            kind: 'delete_created_estimation',
            estimationId: created.id,
          });
          twinStore.registerHydratedEstimation(created);
        } else {
          const demoId = `demo-est-${Date.now()}`;
          twinStore.mutateCurrentInput((prev) => ({
            ...prev,
            estimations: [
              ...(prev.estimations ?? []),
              {
                id: demoId,
                code: `EST-DEMO-${(prev.estimations?.length ?? 0) + 1}`,
                title: String(val.title || 'Estimasi Baru'),
                customer_name: val.owner_name ? String(val.owner_name) : null,
                status: 'wa',
                project_id: val.linked_project_id ? String(val.linked_project_id) : null,
                total_selling_price: Number(val.total_selling_rp) || 0,
                items: itemDrafts.map((d, idx) => ({ ...d, id: `${demoId}-it-${idx + 1}` })),
                updated_at: new Date().toISOString(),
              },
            ],
          }));
        }

        appliedSummaries.push(op.humanDiffSummary);
        continue;
      }

      if (op.domain === 'estimation_header_fields') {
        const estId = op.entityIds.estimationId!;
        const val = op.sanitizedValue ?? {};
        const beforeFields = (op.beforeValue as Record<string, unknown>) ?? {};

        if (!params.demoActive) {
          const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
          if (val.title !== undefined) dbPatch.title = String(val.title);
          if (val.owner_name !== undefined) dbPatch.customer_name = val.owner_name ? String(val.owner_name) : null;
          if (val.owner_phone !== undefined) dbPatch.customer_phone = val.owner_phone ? String(val.owner_phone) : null;
          if (val.owner_address !== undefined) dbPatch.customer_address = val.owner_address ? String(val.owner_address) : null;
          if (val.status !== undefined) dbPatch.status = String(val.status);

          const { error } = await supabase
            .from('planner_estimations')
            .update(dbPatch)
            .eq('id', estId);
          if (error) throw new Error(error.message);

          inverseSteps.push({
            kind: 'restore_estimation_header',
            estimationId: estId,
            previousFields: beforeFields,
          });
          const refreshed = await loadEstimation(estId).catch(() => null);
          if (refreshed) twinStore.registerHydratedEstimation(refreshed);
        } else {
          twinStore.mutateCurrentInput((prev) => ({
            ...prev,
            estimations: (prev.estimations ?? []).map((e) =>
              e.id === estId
                ? {
                    ...e,
                    ...(val.title !== undefined ? { title: String(val.title) } : {}),
                    ...(val.owner_name !== undefined
                      ? { customer_name: val.owner_name ? String(val.owner_name) : null }
                      : {}),
                    ...(val.owner_phone !== undefined
                      ? { customer_phone: val.owner_phone ? String(val.owner_phone) : null }
                      : {}),
                    ...(val.owner_address !== undefined
                      ? { customer_address: val.owner_address ? String(val.owner_address) : null }
                      : {}),
                    ...(val.status !== undefined ? { status: String(val.status) } : {}),
                    updated_at: new Date().toISOString(),
                  }
                : e,
            ),
          }));
        }

        appliedSummaries.push(op.humanDiffSummary);
        continue;
      }

      if (op.domain === 'project_doc_append') {
        const val = op.sanitizedValue ?? {};
        const name = String(val.name || 'Proyek Baru');
        const ownerName = val.owner_name ? String(val.owner_name) : undefined;
        const location = val.location ? String(val.location) : undefined;
        const initialBudget = Math.round(Number(val.initial_budget_rp) || 0);
        const startDate = String(val.planned_start || new Date().toISOString().slice(0, 10));
        const defaultEndDate = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
        const endDate = val.planned_end ? String(val.planned_end) : defaultEndDate;
        const projStatus = (String(val.status || 'active') === 'paused'
          ? 'on_hold'
          : String(val.status || 'active')) as 'planning' | 'active' | 'on_hold' | 'completed';

        let createdProjId = `demo-proj-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
        let createdCode = `PRJ-${String((useAppStore.getState().projects?.length ?? 0) + 1).padStart(3, '0')}`;

        if (!params.demoActive) {
          const created = await createProject({
            org_id: params.orgId,
            created_by: params.userId || 'owner',
            name,
            client_name: ownerName,
            location,
            type: (val.type ? String(val.type) : 'interior') as 'construction' | 'interior' | 'maintenance' | 'other',
            status: projStatus,
            total_budget: initialBudget,
            start_date: startDate,
            end_date: endDate,
            description: val.description ? String(val.description) : undefined,
          });
          createdProjId = created.id;
          createdCode = created.code || createdCode;
          inverseSteps.push({
            kind: 'archive_created_project',
            projectId: created.id,
          });
          useAppStore.getState().addProject(created);
        } else {
          useAppStore.getState().addProject({
            id: createdProjId,
            tenant_id: params.orgId || 'demo',
            code: createdCode,
            name,
            client_name: ownerName || '',
            location,
            type: (val.type ? String(val.type) : 'interior') as 'construction' | 'interior' | 'maintenance' | 'other',
            status: projStatus,
            progress_percentage: 0,
            planned_progress: 0,
            health_status: 'on_track',
            total_budget_planned: initialBudget,
            spent_amount: 0,
            total_received: 0,
            currency: 'IDR',
            start_date: startDate,
            end_date: endDate,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          });
        }

        twinStore.mutateCurrentInput((prev) => ({
          ...prev,
          projects: [
            ...(prev.projects ?? []),
            {
              id: createdProjId,
              code: createdCode,
              name,
              client_name: ownerName ?? null,
              location: location ?? null,
              status: String(val.status || 'active'),
              progress_percentage: 0,
              planned_progress: 0,
              total_budget_planned: initialBudget,
              spent_amount: 0,
              total_received: 0,
              updated_at: new Date().toISOString(),
            },
          ],
        }));

        appliedSummaries.push(op.humanDiffSummary);
        continue;
      }

      if (op.domain === 'project_fields') {
        const projectId = op.entityIds.projectId!;
        const val = op.sanitizedValue ?? {};
        const beforeFields = (op.beforeValue as Record<string, unknown>) ?? {};

        if (!params.demoActive) {
          const dbPatch: Record<string, unknown> = {
            updated_at: new Date().toISOString(),
          };
          if (val.name !== undefined) dbPatch.name = String(val.name);
          if (val.owner_name !== undefined) {
            dbPatch.client_name = val.owner_name ? String(val.owner_name) : null;
          }
          if (val.progress_pct !== undefined) dbPatch.progress_pct = val.progress_pct;
          if (val.status !== undefined) dbPatch.status = val.status;
          if (val.location !== undefined) dbPatch.location = val.location;

          const { error } = await supabase
            .from('planner_projects')
            .update(dbPatch)
            .eq('id', projectId);
          if (error) throw new Error(error.message);

          inverseSteps.push({
            kind: 'restore_project_fields',
            projectId,
            previousFields: beforeFields,
          });
        }

        const mappedProjStatus =
          val.status !== undefined
            ? ((String(val.status) === 'paused'
                ? 'on_hold'
                : String(val.status)) as 'draft' | 'planning' | 'active' | 'on_hold' | 'completed' | 'archived')
            : undefined;

        useAppStore.getState().updateProject(projectId, {
          ...(val.name !== undefined ? { name: String(val.name) } : {}),
          ...(val.owner_name !== undefined
            ? { client_name: val.owner_name ? String(val.owner_name) : undefined }
            : {}),
          ...(val.progress_pct !== undefined
            ? { progress_percentage: Number(val.progress_pct) }
            : {}),
          ...(mappedProjStatus !== undefined ? { status: mappedProjStatus } : {}),
          ...(val.location !== undefined ? { location: String(val.location) } : {}),
        });

        twinStore.mutateCurrentInput((prev) => ({
          ...prev,
          projects: (prev.projects ?? []).map((p) =>
            p.id === projectId
              ? {
                  ...p,
                  ...(val.name !== undefined ? { name: String(val.name) } : {}),
                  ...(val.owner_name !== undefined
                    ? { client_name: val.owner_name ? String(val.owner_name) : null }
                    : {}),
                  ...(val.progress_pct !== undefined
                    ? {
                        progress_pct: Number(val.progress_pct),
                        progress_percentage: Number(val.progress_pct),
                      }
                    : {}),
                  ...(val.status !== undefined ? { status: String(val.status) } : {}),
                  ...(val.location !== undefined ? { location: String(val.location) } : {}),
                  updated_at: new Date().toISOString(),
                }
              : p,
          ),
        }));

        appliedSummaries.push(op.humanDiffSummary);
        continue;
      }

      if (op.domain === 'project_rap_items_append') {
        const projectId = op.entityIds.projectId!;
        const val = op.sanitizedValue ?? {};
        const rapType = (String(val.type || 'material') as
          | 'material'
          | 'labor'
          | 'equipment'
          | 'subcon'
          | 'other');
        const qty = Number(val.qty) || 1;
        const unitPrice = Math.round(Number(val.unit_price_rp) || 0);
        const subtotal = Math.round(qty * unitPrice);
        let createdRapId = `demo-rap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

        if (!params.demoActive) {
          const createdRap = await createRapItem({
            project_id: projectId,
            type: rapType,
            name: String(val.name || 'Item RAP'),
            unit: String(val.unit || 'ls'),
            quantity: qty,
            unit_price: unitPrice,
            supplier: val.supplier ? String(val.supplier) : null,
            notes: val.notes ? String(val.notes) : null,
            updated_by: params.userId ?? null,
          });
          createdRapId = createdRap.id;
          const newProjectBudget = await syncProjectBudgetFromRap(projectId);
          useAppStore.getState().updateProject(projectId, {
            total_budget_planned: newProjectBudget,
          });
          inverseSteps.push({
            kind: 'delete_created_rap_item',
            rapItemId: createdRap.id,
            projectId,
          });
        }

        const newRapNode = {
          id: createdRapId,
          project_id: projectId,
          type: rapType,
          name: String(val.name || 'Item RAP'),
          unit: String(val.unit || 'ls'),
          quantity: qty,
          unit_price: unitPrice,
          supplier: val.supplier ? String(val.supplier) : null,
          notes: val.notes ? String(val.notes) : null,
        };

        twinStore.mutateCurrentInput((prev) => {
          const nextRapItems = [...(prev.rapItems ?? []), newRapNode];
          const projRapSum = nextRapItems
            .filter((r) => r.project_id === projectId)
            .reduce(
              (acc, r) => acc + Math.round((Number(r.quantity) || 0) * (Number(r.unit_price) || 0)),
              0,
            );
          return {
            ...prev,
            rapItems: nextRapItems,
            projects: (prev.projects ?? []).map((p) =>
              p.id === projectId
                ? {
                    ...p,
                    total_budget_planned:
                      projRapSum > 0
                        ? projRapSum
                        : (Number(p.total_budget_planned) || 0) + subtotal,
                  }
                : p,
            ),
          };
        });
        const curHydProj = twinStore.hydratedProjectDeepById[projectId];
        if (curHydProj?.rapItems) {
          twinStore.registerHydratedProjectDeep(projectId, {
            rapItems: [...curHydProj.rapItems, newRapNode],
          });
        }

        appliedSummaries.push(op.humanDiffSummary);
        continue;
      }

      if (op.domain === 'project_rap_item_mutate') {
        const projectId = op.entityIds.projectId!;
        const rapItemId = op.entityIds.rapItemId!;
        const val = op.sanitizedValue ?? {};
        const beforeItem = (op.beforeValue as Record<string, unknown>) ?? {};

        if (op.op === 'soft_remove_item') {
          if (!params.demoActive) {
            await deleteRapItem(rapItemId);
            const newBudget = await syncProjectBudgetFromRap(projectId);
            useAppStore.getState().updateProject(projectId, {
              total_budget_planned: newBudget,
            });
            inverseSteps.push({
              kind: 'recreate_removed_rap_item',
              projectId,
              removedItem: beforeItem,
            });
          }
          twinStore.mutateCurrentInput((prev) => {
            const nextRapItems = (prev.rapItems ?? []).filter((r) => r.id !== rapItemId);
            const projRapSum = nextRapItems
              .filter((r) => r.project_id === projectId)
              .reduce(
                (acc, r) => acc + Math.round((Number(r.quantity) || 0) * (Number(r.unit_price) || 0)),
                0,
              );
            return {
              ...prev,
              rapItems: nextRapItems,
              projects: (prev.projects ?? []).map((p) =>
                p.id === projectId ? { ...p, total_budget_planned: projRapSum } : p,
              ),
            };
          });
          const curHydProj = twinStore.hydratedProjectDeepById[projectId];
          if (curHydProj?.rapItems) {
            twinStore.registerHydratedProjectDeep(projectId, {
              rapItems: curHydProj.rapItems.filter((r) => r.id !== rapItemId),
            });
          }
          appliedSummaries.push(op.humanDiffSummary);
          continue;
        }

        // update_fields RAP
        const rapType = (String(val.type || beforeItem.type || 'material') as
          | 'material'
          | 'labor'
          | 'equipment'
          | 'subcon'
          | 'other');
        const qty = Number(val.qty ?? beforeItem.qty ?? 1);
        const unitPrice = Math.round(Number(val.unit_price_rp ?? beforeItem.unit_price_rp ?? 0));

        if (!params.demoActive) {
          await updateRapItem(rapItemId, {
            name: String(val.name ?? beforeItem.name ?? 'Item RAP'),
            type: rapType,
            unit: String(val.unit ?? beforeItem.unit ?? 'ls'),
            quantity: qty,
            unit_price: unitPrice,
            supplier: val.supplier !== undefined ? (val.supplier ? String(val.supplier) : null) : undefined,
            notes: val.notes !== undefined ? (val.notes ? String(val.notes) : null) : undefined,
            updated_by: params.userId ?? null,
          });
          const newBudget = await syncProjectBudgetFromRap(projectId);
          useAppStore.getState().updateProject(projectId, {
            total_budget_planned: newBudget,
          });
          inverseSteps.push({
            kind: 'restore_rap_item',
            rapItemId,
            projectId,
            previousItem: beforeItem,
          });
        }

        twinStore.mutateCurrentInput((prev) => {
          const nextRapItems = (prev.rapItems ?? []).map((r) =>
            r.id === rapItemId && r.project_id === projectId
              ? {
                  ...r,
                  name: String(val.name ?? r.name),
                  type: rapType,
                  unit: String(val.unit ?? r.unit),
                  quantity: qty,
                  unit_price: unitPrice,
                  supplier: val.supplier !== undefined ? (val.supplier ? String(val.supplier) : null) : r.supplier,
                  notes: val.notes !== undefined ? (val.notes ? String(val.notes) : null) : r.notes,
                }
              : r,
          );
          const projRapSum = nextRapItems
            .filter((r) => r.project_id === projectId)
            .reduce(
              (acc, r) => acc + Math.round((Number(r.quantity) || 0) * (Number(r.unit_price) || 0)),
              0,
            );
          return {
            ...prev,
            rapItems: nextRapItems,
            projects: (prev.projects ?? []).map((p) =>
              p.id === projectId ? { ...p, total_budget_planned: projRapSum } : p,
            ),
          };
        });
        const curHydProj = twinStore.hydratedProjectDeepById[projectId];
        if (curHydProj?.rapItems) {
          twinStore.registerHydratedProjectDeep(projectId, {
            rapItems: curHydProj.rapItems.map((r) =>
              r.id === rapItemId
                ? {
                    ...r,
                    name: String(val.name ?? r.name),
                    type: rapType,
                    unit: String(val.unit ?? r.unit),
                    quantity: qty,
                    unit_price: unitPrice,
                  }
                : r,
            ),
          });
        }

        appliedSummaries.push(op.humanDiffSummary);
        continue;
      }

      if (op.domain === 'project_incomes_append') {
        const projectId = op.entityIds.projectId!;
        const val = op.sanitizedValue ?? {};
        const amount = Math.round(Number(val.amount_rp) || 0);
        const category = (String(val.category || 'termin') as
          | 'dp'
          | 'termin'
          | 'pelunasan'
          | 'retensi'
          | 'other');
        const dateStr = String(val.date || new Date().toISOString().slice(0, 10));
        const desc = String(val.description || `Penerimaan ${category.toUpperCase()}`);
        const localTxId = `tx-inc-ws-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

        if (!params.demoActive) {
          const { income } = await createProjectIncome({
            project_id: projectId,
            date: dateStr,
            category,
            description: desc,
            amount,
            payment_method: 'transfer',
            status: 'received',
            recorded_by: params.userId || 'owner',
          });
          inverseSteps.push({
            kind: 'delete_created_project_income',
            incomeId: income.id,
            projectId,
            localTxId,
          });
        }

        useAppStore.getState().addTransaction({
          id: localTxId,
          project_id: projectId,
          type: 'income',
          category,
          amount,
          description: desc,
          account: 'Kas Operasional',
          date: dateStr,
          created_at: new Date().toISOString(),
        });

        twinStore.mutateCurrentInput((prev) => ({
          ...prev,
          projectIncomes: [
            {
              id: localTxId,
              project_id: projectId,
              date: dateStr,
              category,
              description: desc,
              amount,
              status: 'received',
            },
            ...(prev.projectIncomes ?? []),
          ],
          projects: (prev.projects ?? []).map((p) =>
            p.id === projectId
              ? { ...p, total_received: (Number(p.total_received) || 0) + amount }
              : p,
          ),
        }));
        appliedSummaries.push(op.humanDiffSummary);
        continue;
      }

      if (op.domain === 'project_work_items_append') {
        const projectId = op.entityIds.projectId!;
        const val = op.sanitizedValue ?? {};
        const created = await createWorkItem({
          project_id: projectId,
          name: String(val.name || 'Pekerjaan'),
          status: String(val.status || 'pending'),
          progress_pct: Number(val.progress_pct) || 0,
          weight: val.weight != null ? Number(val.weight) : null,
          planned_start: String(val.planned_start || new Date().toISOString().slice(0, 10)),
          planned_end: String(val.planned_end || new Date().toISOString().slice(0, 10)),
        });
        inverseSteps.push({
          kind: 'delete_created_work_item',
          workItemId: created.id,
        });

        twinStore.mutateCurrentInput((prev) => ({
          ...prev,
          workItems: [
            ...(prev.workItems ?? []),
            {
              id: created.id,
              project_id: projectId,
              name: created.name,
              status: created.status ?? 'pending',
              progress_pct: created.progress_pct ?? 0,
              weight: created.weight ?? null,
              planned_start: created.planned_start,
              planned_end: created.planned_end,
            },
          ],
        }));
        appliedSummaries.push(op.humanDiffSummary);
        continue;
      }

      if (op.domain === 'project_work_item_mutate') {
        const projectId = op.entityIds.projectId!;
        const workItemId = op.entityIds.workItemId!;
        const val = op.sanitizedValue ?? {};
        const beforeFields = (op.beforeValue as Record<string, unknown>) ?? {};

        if (op.op === 'soft_remove_item') {
          if (!params.demoActive) {
            await deleteWorkItem(workItemId);
            inverseSteps.push({
              kind: 'recreate_removed_work_item',
              projectId,
              removedItem: beforeFields,
            });
          }
          twinStore.mutateCurrentInput((prev) => ({
            ...prev,
            workItems: (prev.workItems ?? []).filter((wi) => wi.id !== workItemId),
          }));
          appliedSummaries.push(op.humanDiffSummary);
          continue;
        }

        if (!params.demoActive) {
          await updateWorkItem(workItemId, {
            ...(val.name !== undefined ? { name: String(val.name) } : {}),
            ...(val.status !== undefined ? { status: String(val.status) } : {}),
            ...(val.progress_pct !== undefined ? { progress_pct: Number(val.progress_pct) } : {}),
          });
          inverseSteps.push({
            kind: 'restore_work_item_fields',
            workItemId,
            previousFields: beforeFields,
          });
        }

        twinStore.mutateCurrentInput((prev) => ({
          ...prev,
          workItems: (prev.workItems ?? []).map((wi) =>
            wi.id === workItemId && wi.project_id === projectId
              ? {
                  ...wi,
                  ...(val.name !== undefined ? { name: String(val.name) } : {}),
                  ...(val.status !== undefined ? { status: String(val.status) } : {}),
                  ...(val.progress_pct !== undefined
                    ? { progress_pct: Number(val.progress_pct) }
                    : {}),
                }
              : wi,
          ),
        }));
        appliedSummaries.push(op.humanDiffSummary);
        continue;
      }

      if (op.domain === 'finance_realizations_append') {
        const val = op.sanitizedValue ?? {};
        const projectId = val.project_id ? String(val.project_id) : null;
        const nominal = Math.round(Number(val.nominal_rp) || 0);
        const dateStr = String(val.date || new Date().toISOString().slice(0, 10));
        const itemDesc = String(val.item || 'Pengeluaran');
        const localTxId = `tx-ws-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

        if (!params.demoActive && projectId) {
          const createdCost = await createCostRealization({
            project_id: projectId,
            rap_item_id: val.rap_item_id ? String(val.rap_item_id) : null,
            date: dateStr,
            description: itemDesc,
            quantity: val.qty != null ? Number(val.qty) : 1,
            unit_price: nominal,
            total_amount: nominal,
            payment_method: val.funding_type === 'hutang_pihak' ? 'hutang' : 'transfer',
            supplier: val.funding_party_name ? String(val.funding_party_name) : null,
            status: 'confirmed',
            recorded_by: params.userId || 'owner',
          });
          inverseSteps.push({
            kind: 'delete_created_cost',
            costId: createdCost.id,
            projectId,
            localTxId,
          });
        }

        useAppStore.getState().addTransaction({
          id: localTxId,
          project_id: projectId ?? undefined,
          type: 'expense',
          category: String(val.category || 'material'),
          amount: nominal,
          description: itemDesc,
          account: val.funding_type === 'hutang_pihak' ? 'Hutang Pihak' : 'Kas Operasional',
          date: dateStr,
          created_at: new Date().toISOString(),
        });

        twinStore.mutateCurrentInput((prev) => ({
          ...prev,
          realizationsRecent: [
            {
              id: localTxId,
              date: dateStr,
              project_id: projectId,
              item: itemDesc,
              total_amount: nominal,
              category: String(val.category || 'material'),
            },
            ...(prev.realizationsRecent ?? []),
          ],
        }));
        appliedSummaries.push(op.humanDiffSummary);
        continue;
      }

      if (op.domain === 'finance_payables_append') {
        const val = op.sanitizedValue ?? {};
        const partyName = String(val.party_name || 'Vendor');
        const amount = Math.round(Number(val.amount_rp) || 0);
        const projectId = val.project_id ? String(val.project_id) : undefined;
        const dueDate = val.due_date ? String(val.due_date) : undefined;
        const category = (String(val.category || 'dagang') as 'dagang' | 'pajak' | 'lain');
        let createdPayId = `demo-pay-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;

        if (!params.demoActive) {
          const cp = await ensureCounterpartyFromSource({
            orgId: params.orgId,
            displayName: partyName,
            kind: 'vendor',
          });
          const createdPay = await createPayable({
            orgId: params.orgId,
            creditorType: 'vendor',
            creditorName: partyName,
            creditorProjectId: projectId,
            partyId: cp.id,
            partyKind: 'vendor',
            category,
            amount,
            dueDate,
            notes: val.notes ? String(val.notes) : undefined,
            createdBy: params.userId ?? undefined,
          });
          createdPayId = createdPay.id;
          inverseSteps.push({
            kind: 'reverse_created_payable',
            payableId: createdPay.id,
            orgId: params.orgId,
          });
        }

        twinStore.mutateCurrentInput((prev) => ({
          ...prev,
          payables: [
            {
              id: createdPayId,
              creditor_name: partyName,
              creditor_project_id: projectId ?? null,
              category,
              amount,
              paid_amount: 0,
              due_date: dueDate ?? null,
              status: 'open',
            },
            ...(prev.payables ?? []),
          ],
        }));
        appliedSummaries.push(op.humanDiffSummary);
        continue;
      }

      if (op.domain === 'finance_receivables_append') {
        const val = op.sanitizedValue ?? {};
        const partyName = String(val.party_name || 'Klien');
        const amount = Math.round(Number(val.amount_rp) || 0);
        const projectId = val.project_id ? String(val.project_id) : undefined;
        const dueDate = val.due_date ? String(val.due_date) : undefined;
        let createdRecId = `demo-rec-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;

        if (!params.demoActive) {
          const cp = await ensureCounterpartyFromSource({
            orgId: params.orgId,
            displayName: partyName,
            kind: 'pelanggan',
          });
          const createdRec = await createReceivable({
            orgId: params.orgId,
            debtorType: 'client',
            debtorName: partyName,
            debtorProjectId: projectId,
            partyId: cp.id,
            partyKind: 'pelanggan',
            amount,
            dueDate,
            notes: val.notes ? String(val.notes) : undefined,
            createdBy: params.userId ?? undefined,
          });
          createdRecId = createdRec.id;
          inverseSteps.push({
            kind: 'reverse_created_receivable',
            receivableId: createdRec.id,
            orgId: params.orgId,
          });
        }

        twinStore.mutateCurrentInput((prev) => ({
          ...prev,
          receivables: [
            {
              id: createdRecId,
              debtor_name: partyName,
              debtor_project_id: projectId ?? null,
              amount,
              paid_amount: 0,
              remaining_amount: amount,
              due_date: dueDate ?? null,
              status: 'open',
            },
            ...(prev.receivables ?? []),
          ],
        }));
        appliedSummaries.push(op.humanDiffSummary);
        continue;
      }

      if (op.domain === 'pricelist_items_append') {
        const val = op.sanitizedValue ?? {};
        const name = String(val.name || 'Material');
        const category = (String(val.category || 'material') as PricelistCategory);
        const unit = String(val.unit || 'pcs');
        const baseCost = Math.round(Number(val.base_cost_rp) || 0);
        const marginPct = Number(val.default_margin_pct) || 20;
        const sellingPrice = Math.round(Number(val.selling_price_rp) || 0);
        let createdPlId = `demo-pl-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;

        if (!params.demoActive) {
          const createdPl = await createPricelistItem({
            org_id: params.orgId,
            name,
            product: val.product ? String(val.product) : null,
            category,
            unit,
            base_cost: baseCost,
            default_margin_pct: marginPct,
            selling_price: sellingPrice,
            notes: val.notes ? String(val.notes) : null,
            is_active: true,
            created_by: params.userId || 'owner',
          });
          createdPlId = createdPl.id;
          inverseSteps.push({
            kind: 'delete_created_pricelist_item',
            pricelistItemId: createdPl.id,
          });
        }

        twinStore.mutateCurrentInput((prev) => ({
          ...prev,
          pricelistItems: [
            ...(prev.pricelistItems ?? []),
            {
              id: createdPlId,
              name,
              product: val.product ? String(val.product) : null,
              category,
              unit,
              base_cost: baseCost,
              default_margin_pct: marginPct,
              selling_price: sellingPrice,
              notes: val.notes ? String(val.notes) : null,
              is_active: true,
            },
          ],
        }));
        appliedSummaries.push(op.humanDiffSummary);
        continue;
      }

      if (op.domain === 'pricelist_item_mutate') {
        const plId = op.entityIds.pricelistItemId!;
        const val = op.sanitizedValue ?? {};
        const beforeFields = (op.beforeValue as Record<string, unknown>) ?? {};

        if (op.op === 'soft_remove_item') {
          if (!params.demoActive) {
            await updatePricelistItem(plId, { is_active: false });
            inverseSteps.push({
              kind: 'restore_pricelist_item',
              pricelistItemId: plId,
              previousFields: { is_active: true },
            });
          }
          twinStore.mutateCurrentInput((prev) => ({
            ...prev,
            pricelistItems: (prev.pricelistItems ?? []).map((pl) =>
              pl.id === plId ? { ...pl, is_active: false } : pl,
            ),
          }));
          appliedSummaries.push(op.humanDiffSummary);
          continue;
        }

        if (!params.demoActive) {
          await updatePricelistItem(plId, {
            ...(val.name !== undefined ? { name: String(val.name) } : {}),
            ...(val.product !== undefined
              ? { product: val.product ? String(val.product) : null }
              : {}),
            ...(val.category !== undefined
              ? { category: String(val.category) as PricelistCategory }
              : {}),
            ...(val.unit !== undefined ? { unit: String(val.unit) } : {}),
            ...(val.base_cost_rp !== undefined ? { base_cost: Number(val.base_cost_rp) } : {}),
            ...(val.default_margin_pct !== undefined
              ? { default_margin_pct: Number(val.default_margin_pct) }
              : {}),
            ...(val.selling_price_rp !== undefined
              ? { selling_price: Number(val.selling_price_rp) }
              : {}),
            ...(val.notes !== undefined
              ? { notes: val.notes ? String(val.notes) : null }
              : {}),
          });
          inverseSteps.push({
            kind: 'restore_pricelist_item',
            pricelistItemId: plId,
            previousFields: beforeFields,
          });
        }

        twinStore.mutateCurrentInput((prev) => ({
          ...prev,
          pricelistItems: (prev.pricelistItems ?? []).map((pl) =>
            pl.id === plId
              ? {
                  ...pl,
                  ...(val.name !== undefined ? { name: String(val.name) } : {}),
                  ...(val.product !== undefined
                    ? { product: val.product ? String(val.product) : null }
                    : {}),
                  ...(val.category !== undefined ? { category: String(val.category) } : {}),
                  ...(val.unit !== undefined ? { unit: String(val.unit) } : {}),
                  ...(val.base_cost_rp !== undefined
                    ? { base_cost: Number(val.base_cost_rp) }
                    : {}),
                  ...(val.default_margin_pct !== undefined
                    ? { default_margin_pct: Number(val.default_margin_pct) }
                    : {}),
                  ...(val.selling_price_rp !== undefined
                    ? { selling_price: Number(val.selling_price_rp) }
                    : {}),
                  ...(val.notes !== undefined
                    ? { notes: val.notes ? String(val.notes) : null }
                    : {}),
                }
              : pl,
          ),
        }));
        appliedSummaries.push(op.humanDiffSummary);
        continue;
      }

      if (op.domain === 'todos_append') {
        const val = op.sanitizedValue ?? {};
        const title = String(val.title || 'Tugas');
        const projectId = val.project_id ? String(val.project_id) : null;
        const priority = (val.priority as 'low' | 'medium' | 'high') || 'medium';
        const dueDate = val.due_date ? String(val.due_date) : null;

        let createdId = `demo-todo-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
        if (!params.demoActive) {
          if (projectId) {
            const remote = await createTodo({
              org_id: params.orgId,
              project_id: projectId,
              title,
              priority,
              status: 'pending',
              due_date: dueDate,
              created_by: params.userId ?? null,
            });
            createdId = remote.id;
          } else {
            const { data: insertedTodo, error: insTodoErr } = await supabase
              .from('planner_todos')
              .insert({
                org_id: params.orgId,
                project_id: null,
                title,
                priority,
                status: 'pending',
                due_date: dueDate,
                created_by: params.userId ?? null,
              })
              .select('id')
              .single();
            if (insTodoErr) throw new Error(insTodoErr.message);
            createdId = String(insertedTodo.id);
          }
          inverseSteps.push({
            kind: 'cancel_created_todo',
            todoId: createdId,
            localTodoId: createdId,
          });
        }

        useAppStore.getState().addTodo({
          id: createdId,
          project_id: projectId ?? undefined,
          title,
          status: 'pending',
          priority,
          due_date: dueDate ?? undefined,
          created_at: new Date().toISOString(),
        });

        twinStore.mutateCurrentInput((prev) => ({
          ...prev,
          todos: [
            {
              id: createdId,
              title,
              status: 'pending',
              priority,
              project_id: projectId,
              due_date: dueDate,
            },
            ...(prev.todos ?? []),
          ],
        }));
        appliedSummaries.push(op.humanDiffSummary);
        continue;
      }

      if (op.domain === 'todo_mutate') {
        const todoId = op.entityIds.todoId!;
        const val = op.sanitizedValue ?? {};
        const beforeFields = (op.beforeValue as Record<string, unknown>) ?? {};
        const nextStatus =
          op.op === 'soft_remove_item'
            ? 'cancelled'
            : val.status !== undefined
              ? String(val.status)
              : undefined;

        if (!params.demoActive) {
          await updateTodo(todoId, {
            ...(val.title !== undefined ? { title: String(val.title) } : {}),
            ...(nextStatus !== undefined
              ? { status: nextStatus as 'pending' | 'in_progress' | 'done' | 'cancelled' }
              : {}),
            ...(val.priority !== undefined
              ? { priority: String(val.priority) as 'low' | 'medium' | 'high' }
              : {}),
            ...(val.due_date !== undefined
              ? { due_date: val.due_date ? String(val.due_date) : null }
              : {}),
          });
          inverseSteps.push({
            kind: 'restore_todo_fields',
            todoId,
            previousFields: beforeFields,
          });
        }

        if (nextStatus === 'cancelled') {
          const curTodos = useAppStore.getState().todos;
          useAppStore.getState().setTodos(curTodos.filter((t) => t.id !== todoId));
        } else {
          useAppStore.getState().updateTodo(todoId, {
            ...(val.title !== undefined ? { title: String(val.title) } : {}),
            ...(nextStatus !== undefined
              ? { status: nextStatus as 'pending' | 'in_progress' | 'done' | 'cancelled' }
              : {}),
            ...(val.priority !== undefined
              ? { priority: String(val.priority) as 'low' | 'medium' | 'high' | 'urgent' }
              : {}),
            ...(val.due_date !== undefined
              ? { due_date: val.due_date ? String(val.due_date) : undefined }
              : {}),
          });
        }

        twinStore.mutateCurrentInput((prev) => ({
          ...prev,
          todos: (prev.todos ?? []).map((t) =>
            t.id === todoId
              ? {
                  ...t,
                  ...(val.title !== undefined ? { title: String(val.title) } : {}),
                  ...(nextStatus !== undefined ? { status: nextStatus } : {}),
                  ...(val.priority !== undefined ? { priority: String(val.priority) } : {}),
                  ...(val.due_date !== undefined
                    ? { due_date: val.due_date ? String(val.due_date) : null }
                    : {}),
                }
              : t,
          ),
        }));
        appliedSummaries.push(op.humanDiffSummary);
      }
    }

    const undoGroupId = `ws-undo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const undoRecord: StoredWorkspacePatchUndoRecord = {
      undoGroupId,
      orgId: params.orgId,
      demoActive: params.demoActive,
      baseRev: recheck.baseRev,
      safetySnapshotId: safetyBackup.snapshotId,
      appliedSummaries,
      previousTwinInputSnapshot,
      previousHydratedSnapshot,
      previousHydratedProjectsSnapshot,
      inverseSteps,
      undone: false,
      createdAt: new Date().toISOString(),
    };
    savePatchUndoRecord(undoRecord);

    const newRev = useWorkspaceJsonTwinStore.getState().twin?.meta.rev ?? recheck.baseRev;

    if (!params.demoActive && params.orgId && params.orgId !== 'demo' && params.userId) {
      void supabase
        .from('planner_reversible_actions')
        .insert({
          org_id: params.orgId,
          actor_id: params.userId,
          action_type: 'workspace_json_patch',
          entity_type: 'workspace_json_twin',
          entity_id: undoGroupId,
          before_state: {
            baseRev: recheck.baseRev,
            safetySnapshotId: safetyBackup.snapshotId,
            inverseSteps,
          },
          after_state: {
            newRev,
            appliedSummaries,
          },
          status: 'active',
        })
        .then(() => {});
    }

    void recordAuditActionEvent({
      orgId: params.orgId || 'demo',
      aktorId: params.userId ?? null,
      aksi: 'workspace_json.patch_committed',
      entitas: 'workspace_json_twin',
      entitasId: undoGroupId,
      nilaiSebelum: {
        baseRev: recheck.baseRev,
        safetySnapshotId: safetyBackup.snapshotId,
      },
      nilaiSesudah: {
        newRev,
        appliedSummaries,
      },
      sumber: 'chat',
      hasil: 'berhasil',
      catatan: appliedSummaries.join(' · ').slice(0, 220),
    }).catch(() => {});

    const result: WorkspacePatchCommitResult = {
      ok: true,
      undoGroupId,
      newRev,
      safetySnapshotId: safetyBackup.snapshotId,
      appliedSummaries,
      navigationActions,
    };
    if (idemKey) {
      committedByIdempotencyKey.set(idemKey, result);
    }
    return result;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal menjalankan patch Workspace JSON.';
    reportAiIncident({
      orgId: params.orgId || params.currentTwin.meta.orgId,
      orgName: params.currentTwin.meta.orgName,
      userId: params.userId,
      kind: 'gagal_eksekusi',
      severity: 'error',
      errorCode: 'COMMIT_EXECUTION_ERROR',
      title: 'Gagal menyimpan perubahan Workspace JSON',
      detail: msg,
      targetPaths: recheck.validatedOps.map((o) => o.path),
      baseRev: recheck.baseRev,
      safetySnapshotId: safetyBackup.snapshotId,
      recoveryStatus: 'perlu_ditinjau',
    });
    return {
      ok: false,
      safetySnapshotId: safetyBackup.snapshotId,
      appliedSummaries,
      navigationActions: [],
      errorCode: 'COMMIT_EXECUTION_ERROR',
      errorMessage: msg,
    };
  }
}

/**
 * Tahap UNDO: Mengembalikan state database dan Workspace JSON Twin ke kondisi tepat sebelum patch diterapkan.
 */
export async function undoWorkspaceJsonPatch(
  undoGroupId: string,
  options?: {
    orgId?: string;
    userId?: string | null;
    reasonNote?: string;
  },
): Promise<{
  ok: boolean;
  restoredRev?: string;
  safetySnapshotId?: string | null;
  note: string;
}> {
  if (isTimeMachineActive()) {
    return {
      ok: false,
      note: 'Mode Mesin Waktu sedang aktif (hanya-baca). Keluar dari Mesin Waktu terlebih dahulu untuk melakukan Undo.',
    };
  }
  let record = loadPatchUndoRecord(undoGroupId);

  // Fallback lintas perangkat: pulihkan catatan Undo dari planner_reversible_actions di Supabase
  if (
    !record &&
    options?.orgId &&
    options.orgId !== 'demo' &&
    !useAppStore.getState().isDemoMode
  ) {
    try {
      const { data: remoteRev } = await supabase
        .from('planner_reversible_actions')
        .select('org_id, status, before_state, after_state, created_at')
        .eq('org_id', options.orgId)
        .eq('entity_id', undoGroupId)
        .maybeSingle();
      if (remoteRev && remoteRev.status === 'active') {
        const beforeState = (remoteRev.before_state ?? {}) as {
          baseRev?: string;
          safetySnapshotId?: string | null;
          inverseSteps?: InverseUndoStep[];
        };
        const afterState = (remoteRev.after_state ?? {}) as {
          appliedSummaries?: string[];
        };
        record = {
          undoGroupId,
          orgId: String(remoteRev.org_id),
          demoActive: false,
          baseRev: String(beforeState.baseRev || 'wrev-remote'),
          safetySnapshotId: beforeState.safetySnapshotId ?? null,
          appliedSummaries: Array.isArray(afterState.appliedSummaries)
            ? afterState.appliedSummaries
            : [],
          previousTwinInputSnapshot: null,
          previousHydratedSnapshot: {},
          inverseSteps: Array.isArray(beforeState.inverseSteps) ? beforeState.inverseSteps : [],
          undone: false,
          createdAt: String(remoteRev.created_at || new Date().toISOString()),
        };
      }
    } catch {
      // lanjutkan evaluasi
    }
  }

  if (!record || record.undone) {
    return {
      ok: false,
      note: 'Perubahan Workspace JSON ini sudah pernah dibatalkan atau tidak ditemukan.',
    };
  }

  try {
    // Jalankan langkah pembalik secara LIFO (terakhir diubah -> pertama dikembalikan)
    for (let i = record.inverseSteps.length - 1; i >= 0; i -= 1) {
      const step = record.inverseSteps[i];
      if (step.kind === 'restore_estimation_items') {
        const restored = await restoreEstimationItemsSnapshot(step.estimationId, step.previousItems);
        if (restored) {
          useWorkspaceJsonTwinStore.getState().registerHydratedEstimation(restored);
        }
      } else if (step.kind === 'delete_created_estimation') {
        await deleteEstimation(step.estimationId, options?.userId ?? undefined);
        useWorkspaceJsonTwinStore.getState().invalidateHydratedEstimation(step.estimationId);
      } else if (step.kind === 'restore_project_fields') {
        const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (step.previousFields.name !== undefined) {
          dbPatch.name = step.previousFields.name;
        }
        if (step.previousFields.owner_name !== undefined) {
          dbPatch.client_name = step.previousFields.owner_name;
        }
        if (step.previousFields.progress_pct !== undefined) {
          dbPatch.progress_pct = step.previousFields.progress_pct;
        }
        if (step.previousFields.status !== undefined) {
          dbPatch.status = step.previousFields.status;
        }
        if (step.previousFields.location !== undefined) {
          dbPatch.location = step.previousFields.location;
        }
        if (!record.demoActive) {
          await supabase.from('planner_projects').update(dbPatch).eq('id', step.projectId);
        }
        useAppStore.getState().updateProject(step.projectId, {
          ...(step.previousFields.name !== undefined
            ? { name: String(step.previousFields.name) }
            : {}),
          ...(step.previousFields.owner_name !== undefined
            ? {
                client_name: step.previousFields.owner_name
                  ? String(step.previousFields.owner_name)
                  : undefined,
              }
            : {}),
          ...(step.previousFields.progress_pct !== undefined
            ? { progress_percentage: Number(step.previousFields.progress_pct) }
            : {}),
          ...(step.previousFields.location !== undefined
            ? { location: String(step.previousFields.location) }
            : {}),
        });
      } else if (step.kind === 'restore_estimation_header') {
        if (!record.demoActive) {
          const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
          if (step.previousFields.title !== undefined) dbPatch.title = step.previousFields.title;
          if (step.previousFields.owner_name !== undefined) {
            dbPatch.customer_name = step.previousFields.owner_name;
          }
          if (step.previousFields.owner_phone !== undefined) {
            dbPatch.customer_phone = step.previousFields.owner_phone;
          }
          if (step.previousFields.owner_address !== undefined) {
            dbPatch.customer_address = step.previousFields.owner_address;
          }
          if (step.previousFields.status !== undefined) dbPatch.status = step.previousFields.status;
          await supabase.from('planner_estimations').update(dbPatch).eq('id', step.estimationId);
          const refreshed = await loadEstimation(step.estimationId).catch(() => null);
          if (refreshed) useWorkspaceJsonTwinStore.getState().registerHydratedEstimation(refreshed);
        }
      } else if (step.kind === 'archive_created_project') {
        if (!record.demoActive) {
          await archiveProject(step.projectId, options?.userId || 'owner');
        }
        const curProjs = useAppStore.getState().projects;
        useAppStore.getState().setProjects(curProjs.filter((p) => p.id !== step.projectId));
      } else if (step.kind === 'delete_created_rap_item') {
        if (!record.demoActive) {
          await deleteRapItem(step.rapItemId);
          const newBudget = await syncProjectBudgetFromRap(step.projectId);
          useAppStore.getState().updateProject(step.projectId, {
            total_budget_planned: newBudget,
          });
        }
      } else if (step.kind === 'restore_rap_item') {
        if (!record.demoActive) {
          const prev = step.previousItem;
          await updateRapItem(step.rapItemId, {
            name: prev.name !== undefined ? String(prev.name) : undefined,
            type: prev.type !== undefined ? (String(prev.type) as 'material' | 'labor' | 'equipment' | 'subcon' | 'other') : undefined,
            unit: prev.unit !== undefined ? String(prev.unit) : undefined,
            quantity: prev.qty !== undefined ? Number(prev.qty) : undefined,
            unit_price: prev.unit_price_rp !== undefined ? Number(prev.unit_price_rp) : undefined,
            supplier: prev.supplier !== undefined ? (prev.supplier ? String(prev.supplier) : null) : undefined,
            notes: prev.notes !== undefined ? (prev.notes ? String(prev.notes) : null) : undefined,
          });
          const newBudget = await syncProjectBudgetFromRap(step.projectId);
          useAppStore.getState().updateProject(step.projectId, {
            total_budget_planned: newBudget,
          });
        }
      } else if (step.kind === 'recreate_removed_rap_item') {
        if (!record.demoActive) {
          const rem = step.removedItem;
          await createRapItem({
            project_id: step.projectId,
            name: String(rem.name || 'Item RAP'),
            type: (String(rem.type || 'material') as 'material' | 'labor' | 'equipment' | 'subcon' | 'other'),
            unit: String(rem.unit || 'ls'),
            quantity: Number(rem.qty) || 1,
            unit_price: Number(rem.unit_price_rp) || 0,
            supplier: rem.supplier ? String(rem.supplier) : null,
            notes: rem.notes ? String(rem.notes) : null,
          });
          const newBudget = await syncProjectBudgetFromRap(step.projectId);
          useAppStore.getState().updateProject(step.projectId, {
            total_budget_planned: newBudget,
          });
        }
      } else if (step.kind === 'recreate_removed_work_item') {
        if (!record.demoActive) {
          const rem = step.removedItem;
          await createWorkItem({
            project_id: step.projectId,
            name: String(rem.name || 'Tahapan'),
            status: String(rem.status || 'pending'),
            progress_pct: Number(rem.progress_pct) || 0,
            weight: rem.weight != null ? Number(rem.weight) : null,
            planned_start: String(rem.planned_start || new Date().toISOString().slice(0, 10)),
            planned_end: String(rem.planned_end || new Date().toISOString().slice(0, 10)),
          });
        }
      } else if (step.kind === 'delete_created_project_income') {
        if (!record.demoActive) {
          await deleteProjectIncome(step.incomeId, step.projectId);
        }
        if (step.localTxId) {
          const curTxs = useAppStore.getState().transactions;
          useAppStore.getState().setTransactions(curTxs.filter((tx) => tx.id !== step.localTxId));
        }
      } else if (step.kind === 'reverse_created_payable') {
        if (!record.demoActive) {
          await reversePayable(step.orgId, step.payableId, 'Undo pencatatan hutang via AI');
        }
      } else if (step.kind === 'reverse_created_receivable') {
        if (!record.demoActive) {
          await reverseReceivable(step.orgId, step.receivableId, 'Undo pencatatan piutang via AI');
        }
      } else if (step.kind === 'delete_created_pricelist_item') {
        if (!record.demoActive) {
          await deletePricelistItem(step.pricelistItemId);
        }
      } else if (step.kind === 'restore_pricelist_item') {
        if (!record.demoActive) {
          const pf = step.previousFields;
          await updatePricelistItem(step.pricelistItemId, {
            ...(pf.is_active !== undefined ? { is_active: Boolean(pf.is_active) } : {}),
            ...(pf.name !== undefined ? { name: String(pf.name) } : {}),
            ...(pf.product !== undefined ? { product: pf.product ? String(pf.product) : null } : {}),
            ...(pf.category !== undefined ? { category: String(pf.category) as PricelistCategory } : {}),
            ...(pf.unit !== undefined ? { unit: String(pf.unit) } : {}),
            ...(pf.base_cost_rp !== undefined ? { base_cost: Number(pf.base_cost_rp) } : {}),
            ...(pf.default_margin_pct !== undefined
              ? { default_margin_pct: Number(pf.default_margin_pct) }
              : {}),
            ...(pf.selling_price_rp !== undefined
              ? { selling_price: Number(pf.selling_price_rp) }
              : {}),
            ...(pf.notes !== undefined ? { notes: pf.notes ? String(pf.notes) : null } : {}),
          });
        }
      } else if (step.kind === 'delete_created_work_item') {
        await deleteWorkItem(step.workItemId);
      } else if (step.kind === 'restore_work_item_fields') {
        if (!record.demoActive) {
          await updateWorkItem(step.workItemId, step.previousFields);
        }
      } else if (step.kind === 'cancel_created_todo') {
        if (!record.demoActive) {
          await updateTodo(step.todoId, { status: 'cancelled' });
        }
        const removeId = step.localTodoId || step.todoId;
        const curTodos = useAppStore.getState().todos;
        useAppStore.getState().setTodos(curTodos.filter((t) => t.id !== removeId));
      } else if (step.kind === 'restore_todo_fields') {
        if (!record.demoActive) {
          await updateTodo(step.todoId, {
            ...(step.previousFields.title !== undefined
              ? { title: String(step.previousFields.title) }
              : {}),
            ...(step.previousFields.status !== undefined
              ? {
                  status: String(step.previousFields.status) as
                    | 'pending'
                    | 'in_progress'
                    | 'done'
                    | 'cancelled',
                }
              : {}),
          });
        }
        useAppStore.getState().updateTodo(step.todoId, {
          ...(step.previousFields.title !== undefined
            ? { title: String(step.previousFields.title) }
            : {}),
          ...(step.previousFields.status !== undefined
            ? {
                status: String(step.previousFields.status) as
                  | 'pending'
                  | 'in_progress'
                  | 'done'
                  | 'cancelled',
              }
            : {}),
        });
      } else if (step.kind === 'delete_created_cost') {
        if (!record.demoActive) {
          await deleteCostRealization(step.costId, step.projectId);
        }
        if (step.localTxId) {
          const curTxs = useAppStore.getState().transactions;
          useAppStore.getState().setTransactions(curTxs.filter((tx) => tx.id !== step.localTxId));
        }
      }
    }

    const updatedRecord: StoredWorkspacePatchUndoRecord = {
      ...record,
      undone: true,
    };
    savePatchUndoRecord(updatedRecord);

    if (!record.demoActive && record.orgId && record.orgId !== 'demo') {
      void supabase
        .from('planner_reversible_actions')
        .update({
          status: 'undone',
          undone_at: new Date().toISOString(),
          undone_by: options?.userId ?? null,
        })
        .eq('org_id', record.orgId)
        .eq('entity_id', undoGroupId)
        .then(() => {});
    }

    let restoredRev: string | undefined;
    if (record.previousTwinInputSnapshot) {
      const restoredTwin = useWorkspaceJsonTwinStore
        .getState()
        .restoreSnapshot(
          record.previousTwinInputSnapshot,
          record.previousHydratedSnapshot,
          record.previousHydratedProjectsSnapshot,
        );
      restoredRev = restoredTwin.meta.rev;
    }

    const note = `Perubahan berhasil dibatalkan dan dikembalikan ke revisi ${restoredRev || record.baseRev}.`;
    const matchedExisting = markAiIncidentRecovered({
      undoGroupId,
      status: 'sudah_di_undo',
      note,
    });
    if (matchedExisting === 0) {
      reportAiIncident({
        orgId: record.orgId || options?.orgId || 'demo',
        userId: options?.userId ?? useAppStore.getState().user?.id ?? null,
        kind: 'salah_pekerjaan',
        severity: 'warning',
        errorCode: 'UNDO_TRIGGERED_BY_USER',
        title: 'Pengguna membatalkan (Undo) perubahan AI',
        detail:
          options?.reasonNote ||
          (record.appliedSummaries?.length
            ? `Dibatalkan: ${record.appliedSummaries.join(' · ')}`
            : note),
        baseRev: record.baseRev,
        undoGroupId,
        safetySnapshotId: record.safetySnapshotId ?? null,
        recoveryStatus: 'sudah_di_undo',
      });
    }

    return {
      ok: true,
      restoredRev,
      safetySnapshotId: record.safetySnapshotId ?? null,
      note,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal membatalkan perubahan Workspace JSON.';
    reportAiIncident({
      orgId: record.orgId || options?.orgId || 'demo',
      userId: options?.userId ?? useAppStore.getState().user?.id ?? null,
      kind: 'gagal_eksekusi',
      severity: 'error',
      errorCode: 'UNDO_EXECUTION_ERROR',
      title: 'Gagal menjalankan Undo perubahan AI',
      detail: msg,
      baseRev: record.baseRev,
      undoGroupId,
      safetySnapshotId: record.safetySnapshotId ?? null,
      recoveryStatus: 'perlu_ditinjau',
    });
    return {
      ok: false,
      safetySnapshotId: record.safetySnapshotId ?? null,
      note: msg,
    };
  }
}
