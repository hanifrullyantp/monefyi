import { create } from 'zustand';
import {
  buildWorkspaceJsonTwin,
  extractPromptWorkspaceView,
  readWorkspacePath,
  type BuildWorkspaceTwinInput,
  type WorkspaceJsonTwinV1,
  type WorkspaceReadResult,
} from '@agent-core/workspaceJson';
import { APP_ROUTE_CATALOG } from '../lib/chat/appControlEngine';
import type { PageContextDescriptor } from '../lib/chat/pageContextRegistry';
import { ESTIMATION_UPDATED_EVENT, loadEstimation } from '../services/estimatorService';
import type { ExtendedAgentOfficeRawData } from '../services/hqAgentOfficeService';
import type { Project, Todo, Transaction } from './appStore';
import type { Estimation } from '../types/estimator';

export const WORKSPACE_TWIN_UPDATED_EVENT = 'froyek:workspace-json-twin-updated';

function emitWorkspaceTwinUpdated(rev: string): void {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  try {
    window.dispatchEvent(new CustomEvent(WORKSPACE_TWIN_UPDATED_EVENT, { detail: { rev } }));
  } catch {
    // abaikan di environment headless
  }
}

export interface HydratedProjectDeepSlice {
  rapItems?: BuildWorkspaceTwinInput['rapItems'];
  workItems?: BuildWorkspaceTwinInput['workItems'];
  projectIncomes?: BuildWorkspaceTwinInput['projectIncomes'];
}

export interface SyncWorkspaceTwinFromRuntimeParams {
  orgId: string;
  orgName?: string | null;
  viewerRole?: string | null;
  pageContext?: PageContextDescriptor | null;
  pathname?: string;
  projects: readonly Project[];
  estimations?: readonly Estimation[];
  rawData?: ExtendedAgentOfficeRawData | null;
  workItems?: BuildWorkspaceTwinInput['workItems'];
  rapItems?: BuildWorkspaceTwinInput['rapItems'];
  projectIncomes?: BuildWorkspaceTwinInput['projectIncomes'];
  payables?: BuildWorkspaceTwinInput['payables'];
  pricelistItems?: BuildWorkspaceTwinInput['pricelistItems'];
  todos?: readonly Todo[];
  transactions?: readonly Transaction[];
}

export interface WorkspaceJsonTwinState {
  twin: WorkspaceJsonTwinV1 | null;
  lastBuildInput: BuildWorkspaceTwinInput | null;
  hydratedEstimationsById: Record<string, Estimation>;
  hydratedProjectDeepById: Record<string, HydratedProjectDeepSlice>;
  hydratedPayables: BuildWorkspaceTwinInput['payables'];
  syncFromInput: (input: BuildWorkspaceTwinInput) => WorkspaceJsonTwinV1;
  syncFromRuntime: (params: SyncWorkspaceTwinFromRuntimeParams) => WorkspaceJsonTwinV1;
  registerHydratedEstimation: (estimation: Estimation) => void;
  invalidateHydratedEstimation: (estimationId: string) => void;
  registerHydratedProjectDeep: (projectId: string, slice: HydratedProjectDeepSlice) => void;
  registerHydratedPayables: (payables: BuildWorkspaceTwinInput['payables']) => void;
  restoreSnapshot: (
    input: BuildWorkspaceTwinInput,
    hydratedMap: Record<string, Estimation>,
    hydratedProjects?: Record<string, HydratedProjectDeepSlice>,
  ) => WorkspaceJsonTwinV1;
  mutateCurrentInput: (
    mutator: (prev: BuildWorkspaceTwinInput) => BuildWorkspaceTwinInput,
  ) => WorkspaceJsonTwinV1 | null;
  readPath: (pathOrAlias: string) => WorkspaceReadResult;
  getPromptView: (focusedPaths?: readonly string[]) => Record<string, unknown> | null;
}

function mergeHydratedState(
  input: BuildWorkspaceTwinInput,
  hydratedMap: Record<string, Estimation>,
  hydratedProjects: Record<string, HydratedProjectDeepSlice>,
  hydratedPayables?: BuildWorkspaceTwinInput['payables'],
): BuildWorkspaceTwinInput {
  const baseList = input.estimations ?? [];
  const seen = new Set<string>();
  const merged = baseList.map((e) => {
    seen.add(e.id);
    const hydrated = hydratedMap[e.id];
    if (!hydrated) return e;
    return {
      ...e,
      ...hydrated,
      items: Array.isArray(hydrated.items) && hydrated.items.length > 0 ? hydrated.items : e.items,
    };
  });

  for (const [id, hyd] of Object.entries(hydratedMap)) {
    if (!seen.has(id)) {
      merged.push(hyd);
    }
  }

  let rapItems = [...(input.rapItems ?? [])];
  let workItems = [...(input.workItems ?? [])];
  let projectIncomes = [...(input.projectIncomes ?? [])];

  for (const [projectId, slice] of Object.entries(hydratedProjects)) {
    if (Array.isArray(slice.rapItems)) {
      rapItems = [
        ...rapItems.filter((r) => r.project_id !== projectId),
        ...slice.rapItems,
      ];
    }
    if (Array.isArray(slice.workItems)) {
      workItems = [
        ...workItems.filter((w) => w.project_id !== projectId),
        ...slice.workItems,
      ];
    }
    if (Array.isArray(slice.projectIncomes)) {
      projectIncomes = [
        ...projectIncomes.filter((inc) => inc.project_id !== projectId),
        ...slice.projectIncomes,
      ];
    }
  }

  const payables =
    input.payables && input.payables.length > 0
      ? input.payables
      : hydratedPayables ?? [];

  return {
    ...input,
    estimations: merged,
    rapItems,
    workItems,
    projectIncomes,
    payables,
  };
}

export function convertRuntimeToWorkspaceInput(
  params: SyncWorkspaceTwinFromRuntimeParams,
): BuildWorkspaceTwinInput {
  const rawData = params.rawData;
  const estimationsSource = params.estimations ?? rawData?.estimations ?? [];
  const routeEntries = APP_ROUTE_CATALOG.map((r) => ({
    key: r.id,
    label: r.label,
    url: r.route,
    domain: r.id.split('_')[0] || 'umum',
    writablePaths:
      r.id.startsWith('estimator')
        ? ['/estimations/<estimationId>/items/-', '/estimations/<estimationId>/items/<itemId>']
        : r.id.startsWith('project')
          ? ['/projects/<projectId>', '/projects/<projectId>/work_items/-']
          : r.id.startsWith('finance')
            ? ['/finance/realizations/-']
            : ['/ui/navigation', '/todos/-'],
  }));

  const overdueCount = (rawData?.receivables ?? []).filter((r) => {
    if ((r.remaining_amount ?? 0) <= 0 || r.status === 'paid') return false;
    if (!r.due_date) return false;
    return r.due_date < new Date().toISOString().slice(0, 10);
  }).length;

  const recentRealizations = (params.transactions ?? [])
    .filter((t) => t.type === 'expense')
    .slice(0, 20)
    .map((t) => ({
      id: t.id,
      date: t.date,
      project_id: t.project_id ?? null,
      item: t.description || t.category || 'Pengeluaran',
      total_amount: t.amount,
      category: t.category || 'material',
    }));

  return {
    orgId: params.orgId || 'demo',
    orgName: params.orgName ?? 'Organisasi Froyek',
    viewerRole: params.viewerRole ?? 'owner',
    activeScreen: {
      route: params.pathname || params.pageContext?.routeKey || '/app',
      badgeLabel:
        params.pageContext?.shortBadgeLabel || params.pageContext?.label || 'Beranda Utama',
      domain: params.pageContext?.domain || 'umum',
      entityType: params.pageContext?.entityType ?? null,
      entityId: params.pageContext?.entityId ?? null,
    },
    routes: routeEntries,
    projects: params.projects,
    workItems: params.workItems ?? [],
    rapItems: params.rapItems ?? [],
    projectIncomes: params.projectIncomes ?? [],
    pricelistItems: params.pricelistItems ?? rawData?.pricelist ?? [],
    estimations: estimationsSource,
    financeTotals: rawData?.financeTotals
      ? {
          netCash: rawData.financeTotals.netCash,
          inflow30d: rawData.financeTotals.totalInflow,
          outflow30d: rawData.financeTotals.totalOutflow,
          openReceivables: (rawData.receivables ?? []).reduce(
            (s, r) => s + Math.max(0, Number(r.remaining_amount) || 0),
            0,
          ),
          overdueReceivablesCount: overdueCount,
        }
      : null,
    receivables: rawData?.receivables ?? [],
    payables: params.payables ?? [],
    realizationsRecent: recentRealizations,
    hr: {
      members: rawData?.members ?? [],
      presentTodayCount: rawData?.attendance?.present ?? 0,
      absentNames: rawData?.absentMemberNames ?? [],
      pendingBonCount: (rawData?.pendingBons ?? []).length,
    },
    todos: (params.todos ?? rawData?.todos ?? []).map((t) => ({
      id: String(t.id),
      title: 'title' in t && typeof t.title === 'string' ? t.title : '',
      status: 'status' in t && typeof t.status === 'string' ? t.status : undefined,
      completed: 'completed' in t && typeof t.completed === 'boolean' ? t.completed : undefined,
      priority: 'priority' in t && typeof t.priority === 'string' ? t.priority : 'medium',
      project_id:
        'project_id' in t && typeof t.project_id === 'string' ? t.project_id : null,
      due_date: 'due_date' in t && typeof t.due_date === 'string' ? t.due_date : null,
    })),
  };
}

export const useWorkspaceJsonTwinStore = create<WorkspaceJsonTwinState>((set, get) => ({
  twin: null,
  lastBuildInput: null,
  hydratedEstimationsById: {},
  hydratedProjectDeepById: {},
  hydratedPayables: [],

  syncFromInput: (input) => {
    const mergedInput = mergeHydratedState(
      input,
      get().hydratedEstimationsById,
      get().hydratedProjectDeepById,
      get().hydratedPayables,
    );
    const nextTwin = buildWorkspaceJsonTwin(mergedInput);
    const prevRev = get().twin?.meta.rev;
    set({ twin: nextTwin, lastBuildInput: mergedInput });
    if (prevRev !== nextTwin.meta.rev) {
      emitWorkspaceTwinUpdated(nextTwin.meta.rev);
    }
    return nextTwin;
  },

  syncFromRuntime: (params) => {
    const prev = get().lastBuildInput;
    const sameOrg = prev && prev.orgId === (params.orgId || 'demo');
    const baseInput = convertRuntimeToWorkspaceInput({
      ...params,
      workItems: params.workItems ?? (sameOrg ? prev.workItems : []),
      rapItems: params.rapItems ?? (sameOrg ? prev.rapItems : []),
      projectIncomes: params.projectIncomes ?? (sameOrg ? prev.projectIncomes : []),
      payables: params.payables ?? (sameOrg ? prev.payables : []),
      pricelistItems:
        params.pricelistItems ??
        (params.rawData?.pricelist && params.rawData.pricelist.length > 0
          ? params.rawData.pricelist
          : sameOrg
            ? prev.pricelistItems
            : []),
    });
    return get().syncFromInput(baseInput);
  },

  registerHydratedEstimation: (estimation) => {
    if (!estimation?.id) return;
    const nextMap = { ...get().hydratedEstimationsById, [estimation.id]: estimation };
    const last = get().lastBuildInput;
    if (!last) {
      set({ hydratedEstimationsById: nextMap });
      return;
    }
    const merged = mergeHydratedState(
      last,
      nextMap,
      get().hydratedProjectDeepById,
      get().hydratedPayables,
    );
    const nextTwin = buildWorkspaceJsonTwin(merged);
    set({
      hydratedEstimationsById: nextMap,
      lastBuildInput: merged,
      twin: nextTwin,
    });
    emitWorkspaceTwinUpdated(nextTwin.meta.rev);
  },

  invalidateHydratedEstimation: (estimationId) => {
    const nextMap = { ...get().hydratedEstimationsById };
    delete nextMap[estimationId];
    set({ hydratedEstimationsById: nextMap });
  },

  registerHydratedProjectDeep: (projectId, slice) => {
    if (!projectId) return;
    const prevSlice = get().hydratedProjectDeepById[projectId] ?? {};
    const nextSlice: HydratedProjectDeepSlice = {
      rapItems: slice.rapItems !== undefined ? slice.rapItems : prevSlice.rapItems,
      workItems: slice.workItems !== undefined ? slice.workItems : prevSlice.workItems,
      projectIncomes:
        slice.projectIncomes !== undefined ? slice.projectIncomes : prevSlice.projectIncomes,
    };
    const nextProjMap = { ...get().hydratedProjectDeepById, [projectId]: nextSlice };
    const last = get().lastBuildInput;
    if (!last) {
      set({ hydratedProjectDeepById: nextProjMap });
      return;
    }
    const merged = mergeHydratedState(
      last,
      get().hydratedEstimationsById,
      nextProjMap,
      get().hydratedPayables,
    );
    const nextTwin = buildWorkspaceJsonTwin(merged);
    set({
      hydratedProjectDeepById: nextProjMap,
      lastBuildInput: merged,
      twin: nextTwin,
    });
    emitWorkspaceTwinUpdated(nextTwin.meta.rev);
  },

  registerHydratedPayables: (payables) => {
    const safeList = payables ?? [];
    const last = get().lastBuildInput;
    if (!last) {
      set({ hydratedPayables: safeList });
      return;
    }
    const merged = mergeHydratedState(
      { ...last, payables: safeList },
      get().hydratedEstimationsById,
      get().hydratedProjectDeepById,
      safeList,
    );
    const nextTwin = buildWorkspaceJsonTwin(merged);
    set({
      hydratedPayables: safeList,
      lastBuildInput: merged,
      twin: nextTwin,
    });
    emitWorkspaceTwinUpdated(nextTwin.meta.rev);
  },

  restoreSnapshot: (input, hydratedMap, hydratedProjects) => {
    const nextProjMap = hydratedProjects ?? get().hydratedProjectDeepById;
    const merged = mergeHydratedState(input, hydratedMap, nextProjMap, input.payables);
    const nextTwin = buildWorkspaceJsonTwin(merged);
    set({
      hydratedEstimationsById: hydratedMap,
      hydratedProjectDeepById: nextProjMap,
      lastBuildInput: merged,
      twin: nextTwin,
    });
    emitWorkspaceTwinUpdated(nextTwin.meta.rev);
    return nextTwin;
  },

  mutateCurrentInput: (mutator) => {
    const last = get().lastBuildInput;
    if (!last) return null;
    const updatedInput = mutator(last);
    const nextTwin = buildWorkspaceJsonTwin(updatedInput);
    set({ lastBuildInput: updatedInput, twin: nextTwin });
    emitWorkspaceTwinUpdated(nextTwin.meta.rev);
    return nextTwin;
  },

  readPath: (pathOrAlias) => {
    const twin = get().twin;
    if (!twin) {
      return {
        ok: false,
        resolvedPath: pathOrAlias,
        value: null,
        errorCode: 'PATH_NOT_FOUND',
        errorMessage: 'Workspace JSON Twin belum diinisialisasi.',
      };
    }
    return readWorkspacePath(twin, pathOrAlias);
  },

  getPromptView: (focusedPaths) => {
    const twin = get().twin;
    if (!twin) return null;
    return extractPromptWorkspaceView(twin, { focusedPaths });
  },
}));

let listenerBound = false;

/**
 * Mengikat penyegaran otomatis Workspace JSON Twin ketika ada perubahan Estimator di halaman mana pun.
 */
export function bindWorkspaceTwinLiveEvents(demoActive: boolean): () => void {
  if (typeof window === 'undefined' || listenerBound) return () => {};
  listenerBound = true;

  const onEstimationUpdated = (ev: Event) => {
    const custom = ev as CustomEvent<{ estimationId?: string; action?: string }>;
    const estId = custom.detail?.estimationId;
    if (!estId) return;
    if (custom.detail?.action === 'delete') {
      useWorkspaceJsonTwinStore.getState().invalidateHydratedEstimation(estId);
      return;
    }
    if (!demoActive) {
      void loadEstimation(estId)
        .then((fresh) => {
          if (fresh) {
            useWorkspaceJsonTwinStore.getState().registerHydratedEstimation(fresh);
          }
        })
        .catch(() => {
          // abaikan bila jaringan sementara terputus
        });
    }
  };

  window.addEventListener(ESTIMATION_UPDATED_EVENT, onEstimationUpdated);
  return () => {
    window.removeEventListener(ESTIMATION_UPDATED_EVENT, onEstimationUpdated);
    listenerBound = false;
  };
}
