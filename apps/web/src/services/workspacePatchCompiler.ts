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
    if (op.domain === 'finance_realizations_append') return '/app/finance-v2';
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
  const validation = validateWorkspacePatchEnvelope(params.twin, params.envelope, {
    readOnlyAiMode: params.readOnlyAiMode,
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

  const recheck = validateWorkspacePatchEnvelope(params.currentTwin, params.envelope, {
    readOnlyAiMode: params.readOnlyAiMode,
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

      if (op.domain === 'project_fields') {
        const projectId = op.entityIds.projectId!;
        const val = op.sanitizedValue ?? {};
        const beforeFields = (op.beforeValue as Record<string, unknown>) ?? {};

        if (!params.demoActive) {
          const dbPatch: Record<string, unknown> = {
            updated_at: new Date().toISOString(),
          };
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
          ...(step.previousFields.progress_pct !== undefined
            ? { progress_percentage: Number(step.previousFields.progress_pct) }
            : {}),
          ...(step.previousFields.location !== undefined
            ? { location: String(step.previousFields.location) }
            : {}),
        });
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
        .restoreSnapshot(record.previousTwinInputSnapshot, record.previousHydratedSnapshot);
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
