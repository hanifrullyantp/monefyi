import { beforeEach, describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

function ensureBrowserStorageShim() {
  const g = globalThis as unknown as {
    window?: {
      localStorage?: Storage;
      addEventListener?: () => void;
      removeEventListener?: () => void;
      dispatchEvent?: () => boolean;
    };
    localStorage?: Storage;
    CustomEvent?: unknown;
  };
  if (g.window?.localStorage && g.localStorage) return;

  const store = new Map<string, string>();
  const storageShim: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(k: string) {
      return store.has(k) ? store.get(k)! : null;
    },
    key(idx: number) {
      return Array.from(store.keys())[idx] ?? null;
    },
    removeItem(k: string) {
      store.delete(k);
    },
    setItem(k: string, v: string) {
      store.set(k, String(v));
    },
  };
  g.localStorage = storageShim;
  g.window = {
    localStorage: storageShim,
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
  };
  if (typeof g.CustomEvent === 'undefined') {
    g.CustomEvent = class CustomEventShim {
      type: string;
      detail: unknown;
      constructor(type: string, init?: { detail?: unknown }) {
        this.type = type;
        this.detail = init?.detail;
      }
    };
  }
}

ensureBrowserStorageShim();

import {
  WORKSPACE_SCHEMA_VERSION,
  buildWorkspaceJsonTwin,
  extractPromptWorkspaceView,
  readWorkspacePath,
  validateWorkspacePatchEnvelope,
  type BuildWorkspaceTwinInput,
} from '@agent-core/workspaceJson';
import SuperAdminAiIncidentPanel from '../../../components/admin/SuperAdminAiIncidentPanel';
import { ChatAiSettingsDrawer } from '../../../components/chat/ChatAiSettingsDrawer';
import {
  buildAiIncidentMarkdownReport,
  fetchSuperAdminAiIncidentDashboard,
  reportAiIncident,
  resetAiIncidentStoreForTest,
} from '../../../services/aiErrorReportService';
import {
  fetchBackupAuditStatus,
  openSnapshotInTimeMachine,
  resetDemoBackupAuditStore,
} from '../../../services/backupAuditService';
import {
  clearChatUndoMemoryCacheForTest,
  executeApprovedChatActionBlock,
  runChatCommand,
  undoFixGroup,
  undoFixGroupAsync,
} from '../../../services/chatCommandEngine';
import { buildLocalFallbackOfficeRawData } from '../../../services/hqAgentOfficeService';
import {
  clearWorkspacePatchMemoryCacheForTest,
  commitWorkspaceJsonPatch,
  prepareWorkspaceJsonPatch,
  resetWorkspacePatchRegistriesForTest,
  undoWorkspaceJsonPatch,
} from '../../../services/workspacePatchCompiler';
import { useAppStore } from '../../../store/appStore';
import { useChatWorkspaceStore } from '../../../store/chatWorkspaceStore';
import { useTimeMachineStore } from '../../../store/timeMachineStore';
import { useWorkspaceJsonTwinStore } from '../../../store/workspaceJsonTwinStore';
import type { Estimation } from '../../../types/estimator';

const VERITA_PROJECT_ID = '11df7ffd-f9d9-4da5-8bcd-459293734573';
const VERITA_WORK_ITEM_ID = '91a2c3d4-1111-4222-8333-445566778899';
const VERITA_EST_ID = 'f22eea4a-71d0-482c-aaa5-022a64b955f2';
const VERITA_ITEM_1_ID = 'aa001122-3344-4556-8778-99aabbccddee';
const TODO_1_ID = 'bb112233-4455-4667-8899-aabbccddeeff';

function makeTwinFixtureInput(viewerRole = 'owner'): BuildWorkspaceTwinInput {
  return {
    orgId: 'demo',
    orgName: 'Froyek Interior Studio',
    viewerRole,
    generatedAt: '2026-12-14T00:00:00.000Z',
    activeScreen: {
      route: `/app/estimator/${VERITA_EST_ID}`,
      badgeLabel: 'Estimator @Kc Karet',
      domain: 'estimator',
      entityType: 'estimasi',
      entityId: VERITA_EST_ID,
    },
    routes: [
      {
        key: 'estimator',
        label: 'Estimator',
        url: '/app/estimator',
        domain: 'estimator',
      },
      {
        key: 'projects',
        label: 'Proyek',
        url: '/app/projects',
        domain: 'proyek',
      },
    ],
    projects: [
      {
        id: VERITA_PROJECT_ID,
        code: 'PRJ-KCR',
        name: 'Kc Karet',
        client_name: 'Ibu Verita',
        location: 'Karet, Jakarta',
        status: 'active',
        progress_percentage: 45,
        planned_progress: 50,
        total_budget_planned: 85_000_000,
        spent_amount: 32_000_000,
        total_received: 50_000_000,
        source_estimation_id: VERITA_EST_ID,
        updated_at: '2026-12-13T10:00:00.000Z',
      },
    ],
    workItems: [
      {
        id: VERITA_WORK_ITEM_ID,
        project_id: VERITA_PROJECT_ID,
        name: 'Instalasi Kabinet Dapur',
        status: 'in_progress',
        progress_pct: 40,
        weight: 50,
        planned_start: '2026-12-01',
        planned_end: '2026-12-20',
      },
    ],
    estimations: [
      {
        id: VERITA_EST_ID,
        code: 'EST-008',
        title: 'Kc Karet',
        customer_name: 'Ibu Verita',
        status: 'penawaran',
        project_id: VERITA_PROJECT_ID,
        converted_project_id: VERITA_PROJECT_ID,
        total_hpp: 9_600_000,
        total_selling_price: 12_000_000,
        updated_at: '2026-12-13T10:00:00.000Z',
        items: [
          {
            id: VERITA_ITEM_1_ID,
            sort_order: 0,
            category: 'borongan',
            name: 'Kabinet Atas Kitchen Set',
            qty: 1,
            unit: 'set',
            hpp_per_unit: 9_600_000,
            margin_pct: 20,
            selling_price_per_unit: 12_000_000,
            total_hpp: 9_600_000,
            total_selling: 12_000_000,
            notes: 'HPL Taco + Engsel Softclose',
          },
        ],
      },
    ],
    financeTotals: {
      netCash: 42_000_000,
      inflow30d: 75_000_000,
      outflow30d: 33_000_000,
      openReceivables: 15_000_000,
      overdueReceivablesCount: 1,
    },
    receivables: [
      {
        id: 'rec-1',
        debtor_name: 'Ibu Verita',
        remaining_amount: 15_000_000,
        due_date: '2026-12-01',
        status: 'unpaid',
      },
    ],
    realizationsRecent: [
      {
        id: 'cost-mat-1',
        date: '2026-12-10',
        project_id: VERITA_PROJECT_ID,
        item: 'Beli Multipleks 18mm',
        total_amount: 4_500_000,
        category: 'material',
      },
      {
        id: 'cost-gaji-1',
        date: '2026-12-11',
        project_id: VERITA_PROJECT_ID,
        item: 'Gaji Tukang Mingguan',
        total_amount: 3_200_000,
        category: 'upah',
      },
    ],
    todos: [
      {
        id: TODO_1_ID,
        title: 'Cek ukuran backsplash dapur Karet',
        status: 'pending',
        priority: 'high',
        project_id: VERITA_PROJECT_ID,
        due_date: '2026-12-16',
      },
    ],
  };
}

describe('Workspace JSON Twin & 8-Gate Anti-Corruption Patch Firewall', () => {
  beforeEach(() => {
    resetWorkspacePatchRegistriesForTest();
    resetAiIncidentStoreForTest();
    resetDemoBackupAuditStore('demo');
    useTimeMachineStore.getState().exitTimeMachine();
    useChatWorkspaceStore.getState().setReadOnlyAiMode(false);
    useWorkspaceJsonTwinStore.setState({
      twin: null,
      lastBuildInput: null,
      hydratedEstimationsById: {},
    });
  });

  it('1. builds canonical WorkspaceJsonTwinV1 with deterministic rev and resolves exact pointers & owner aliases', () => {
    const twinA = buildWorkspaceJsonTwin(makeTwinFixtureInput('owner'));
    const twinB = buildWorkspaceJsonTwin({
      ...makeTwinFixtureInput('owner'),
      generatedAt: '2026-12-15T12:30:00.000Z',
    });

    expect(twinA.schemaVersion).toBe(WORKSPACE_SCHEMA_VERSION);
    expect(twinA.meta.rev).toMatch(/^wrev-[0-9a-f]{16}$/);
    // Deterministic rev ignores wall-clock generatedAt when business data is identical
    expect(twinA.meta.rev).toBe(twinB.meta.rev);

    const projRead = readWorkspacePath(twinA, `/projects/${VERITA_PROJECT_ID}`);
    expect(projRead.ok).toBe(true);
    expect((projRead.value as { name: string; owner_name: string }).name).toBe('Kc Karet');
    expect((projRead.value as { owner_name: string }).owner_name).toBe('Ibu Verita');

    const itemRead = readWorkspacePath(
      twinA,
      `/estimations/${VERITA_EST_ID}/items/${VERITA_ITEM_1_ID}`,
    );
    expect(itemRead.ok).toBe(true);
    expect((itemRead.value as { selling_per_unit_rp: number }).selling_per_unit_rp).toBe(
      12_000_000,
    );

    // Honorific-stripped owner alias (@verita -> Kc Karet project & EST-008 estimation)
    const aliasRead = readWorkspacePath(twinA, '@verita');
    expect(aliasRead.ok).toBe(true);
    const aliasVal = aliasRead.value as {
      project_path: string;
      estimation_path: string;
    };
    expect(aliasVal.project_path).toBe(`/projects/${VERITA_PROJECT_ID}`);
    expect(aliasVal.estimation_path).toBe(`/estimations/${VERITA_EST_ID}`);

    const promptView = extractPromptWorkspaceView(twinA, {
      focusedPaths: [`/estimations/${VERITA_EST_ID}`],
    });
    expect((promptView.meta as { rev: string }).rev).toBe(twinA.meta.rev);
    expect(Array.isArray(promptView.writableAddresses)).toBe(true);
    const focusedEstView = (promptView.estimations as Record<string, Record<string, unknown>>)[
      VERITA_EST_ID
    ];
    expect(focusedEstView._append_items_path).toBe(`/estimations/${VERITA_EST_ID}/items/-`);
    expect(focusedEstView.items).toBeTruthy();
  });

  it('2. blocks READ_ONLY mode, batch overflow, banned full-overwrite verbs, and READ_ONLY computed addresses', () => {
    const twin = buildWorkspaceJsonTwin(makeTwinFixtureInput('owner'));

    // Gate 1: readOnlyAiMode
    const roRes = validateWorkspacePatchEnvelope(
      twin,
      {
        baseRev: twin.meta.rev,
        idempotencyKey: 'idem-ro-1',
        ops: [
          {
            op: 'append_item',
            path: '/todos/-',
            value: { title: 'Test' },
          },
        ],
      },
      { readOnlyAiMode: true },
    );
    expect(roRes.ok).toBe(false);
    expect(roRes.errorCode).toBe('READ_ONLY_MODE_ACTIVE');

    // Gate 2: Batch > 25 ops
    const tooManyOps = Array.from({ length: 26 }, (_, idx) => ({
      op: 'append_item',
      path: '/todos/-',
      value: { title: `Tugas ${idx}` },
    }));
    const batchRes = validateWorkspacePatchEnvelope(twin, {
      baseRev: twin.meta.rev,
      idempotencyKey: 'idem-batch-1',
      ops: tooManyOps,
    });
    expect(batchRes.ok).toBe(false);
    expect(batchRes.errorCode).toBe('BATCH_LIMIT_EXCEEDED');

    // Gate 4: Anti-Full-Overwrite verbs banned permanently
    for (const bannedVerb of ['replace', 'overwrite', 'hard_delete', 'truncate']) {
      const res = validateWorkspacePatchEnvelope(twin, {
        baseRev: twin.meta.rev,
        idempotencyKey: `idem-ban-${bannedVerb}`,
        ops: [
          {
            op: bannedVerb,
            path: `/estimations/${VERITA_EST_ID}/items/${VERITA_ITEM_1_ID}`,
            value: {},
          },
        ],
      });
      expect(res.ok).toBe(false);
      expect(res.errorCode).toBe('FULL_OVERWRITE_FORBIDDEN');
    }

    // Gate 4b: READ_ONLY addresses (root, meta, cash balance, computed totals, raw collection array)
    const readOnlyPaths = [
      '/',
      '/meta/rev',
      '/finance/cash_balances/net_cash_rp',
      `/estimations/${VERITA_EST_ID}/total_selling_rp`,
      `/projects/${VERITA_PROJECT_ID}/spent_rp`,
      `/estimations/${VERITA_EST_ID}/items`,
    ];
    for (const roPath of readOnlyPaths) {
      const res = validateWorkspacePatchEnvelope(twin, {
        baseRev: twin.meta.rev,
        idempotencyKey: `idem-ropath-${roPath}`,
        ops: [{ op: 'update_fields', path: roPath, value: { total_selling_rp: 999 } }],
      });
      expect(res.ok).toBe(false);
      expect(res.errorCode).toBe('READ_ONLY_ADDRESS');
    }
  });

  it('3. enforces strict closed schema, target existence, secret redaction guard, and injection blocker', () => {
    const twin = buildWorkspaceJsonTwin(makeTwinFixtureInput('owner'));

    // Hallucinated UUID not present in twin
    const missingTarget = validateWorkspacePatchEnvelope(twin, {
      baseRev: twin.meta.rev,
      idempotencyKey: 'idem-missing-1',
      ops: [
        {
          op: 'append_item',
          path: '/estimations/00000000-0000-4000-8000-000000000000/items/-',
          value: { name: 'Exhaust Fan', qty: 1, unit: 'unit', selling_per_unit_rp: 700_000 },
        },
      ],
    });
    expect(missingTarget.ok).toBe(false);
    expect(missingTarget.errorCode).toBe('TARGET_NOT_FOUND');

    // Computed READ_ONLY field injected inside a writable target payload -> READ_ONLY_ADDRESS
    const injectedReadOnlyField = validateWorkspacePatchEnvelope(twin, {
      baseRev: twin.meta.rev,
      idempotencyKey: 'idem-injected-ro-1',
      ops: [
        {
          op: 'update_fields',
          path: `/projects/${VERITA_PROJECT_ID}`,
          value: { progress_pct: 60, spent_rp: 0 },
        },
      ],
    });
    expect(injectedReadOnlyField.ok).toBe(false);
    expect(injectedReadOnlyField.errorCode).toBe('READ_ONLY_ADDRESS');

    // Arbitrary unknown field injected into writable target -> SCHEMA_UNKNOWN_FIELD
    const unknownField = validateWorkspacePatchEnvelope(twin, {
      baseRev: twin.meta.rev,
      idempotencyKey: 'idem-unknown-1',
      ops: [
        {
          op: 'update_fields',
          path: `/projects/${VERITA_PROJECT_ID}`,
          value: { progress_pct: 60, arbitrary_extra_field: 'hack' },
        },
      ],
    });
    expect(unknownField.ok).toBe(false);
    expect(unknownField.errorCode).toBe('SCHEMA_UNKNOWN_FIELD');

    // Out-of-bounds progress_pct (> 100)
    const invalidBounds = validateWorkspacePatchEnvelope(twin, {
      baseRev: twin.meta.rev,
      idempotencyKey: 'idem-bounds-1',
      ops: [
        {
          op: 'update_fields',
          path: `/projects/${VERITA_PROJECT_ID}`,
          value: { progress_pct: 145 },
        },
      ],
    });
    expect(invalidBounds.ok).toBe(false);
    expect(invalidBounds.errorCode).toBe('SCHEMA_VALIDATION_FAILED');

    // Unredacted API key / secret inside payload string
    const fakeKey = ['sk-or-v1', 'abcdef1234567890abcdef1234567890'].join('-');
    const secretLeak = validateWorkspacePatchEnvelope(twin, {
      baseRev: twin.meta.rev,
      idempotencyKey: 'idem-secret-1',
      ops: [
        {
          op: 'append_item',
          path: `/estimations/${VERITA_EST_ID}/items/-`,
          value: {
            name: 'Exhaust Fan',
            qty: 1,
            unit: 'unit',
            selling_per_unit_rp: 700_000,
            notes: `Token bocor ${fakeKey}`,
          },
        },
      ],
    });
    expect(secretLeak.ok).toBe(false);
    expect(secretLeak.errorCode).toBe('SECRET_DETECTED_IN_PAYLOAD');

    // XSS / SQL / Prompt-injection payload
    const unsafePayload = validateWorkspacePatchEnvelope(twin, {
      baseRev: twin.meta.rev,
      idempotencyKey: 'idem-unsafe-1',
      ops: [
        {
          op: 'append_item',
          path: '/todos/-',
          value: { title: '<script>DROP TABLE planner_projects</script>' },
        },
      ],
    });
    expect(unsafePayload.ok).toBe(false);
    expect(unsafePayload.errorCode).toBe('UNSAFE_CONTENT_DETECTED');
  });

  it('4. detects optimistic concurrency (baseRev) conflict and prevents stale overwrite', async () => {
    const twin0 = useWorkspaceJsonTwinStore
      .getState()
      .syncFromInput(makeTwinFixtureInput('owner'));

    const prepared = prepareWorkspaceJsonPatch({
      twin: twin0,
      envelope: {
        baseRev: twin0.meta.rev,
        idempotencyKey: 'idem-stale-check',
        ops: [
          {
            op: 'update_fields',
            path: `/projects/${VERITA_PROJECT_ID}`,
            value: { progress_pct: 70 },
          },
        ],
      },
    });
    expect(prepared.ok).toBe(true);

    // Simulate concurrent user edit changing project progress to 55% before AI card is approved
    const twin1 = useWorkspaceJsonTwinStore.getState().mutateCurrentInput((prev) => ({
      ...prev,
      projects: (prev.projects ?? []).map((p) =>
        p.id === VERITA_PROJECT_ID ? { ...p, progress_percentage: 55 } : p,
      ),
    }))!;
    expect(twin1.meta.rev).not.toBe(twin0.meta.rev);

    const staleCommit = await commitWorkspaceJsonPatch({
      currentTwin: twin1,
      envelope: (prepared.actionCard!.payload as { envelope: Parameters<typeof commitWorkspaceJsonPatch>[0]['envelope'] }).envelope,
      orgId: 'demo',
      demoActive: true,
    });
    expect(staleCommit.ok).toBe(false);
    expect(staleCommit.errorCode).toBe('STALE_REVISION_CONFLICT');
    // Verify concurrent user's 55% progress was NOT overwritten
    expect(
      useWorkspaceJsonTwinStore.getState().twin?.projects[VERITA_PROJECT_ID]?.progress_pct,
    ).toBe(55);
  });

  it('5. enforces role redaction and minimum role permissions for worker vs manager vs owner', () => {
    const workerTwin = buildWorkspaceJsonTwin(makeTwinFixtureInput('worker'));
    expect(Object.keys(workerTwin.estimations)).toHaveLength(0);
    expect(workerTwin.finance.cash_balances).toBeNull();
    expect(Object.keys(workerTwin.finance.receivables)).toHaveLength(0);
    expect(workerTwin.projects[VERITA_PROJECT_ID].budget_planned_rp).toBe(0);
    expect(workerTwin.projects[VERITA_PROJECT_ID].linked_estimation_id).toBeNull();
    // Salary realization row ("Gaji Tukang Mingguan") is hidden from worker
    expect(
      workerTwin.finance.realizations_recent.some((r) => /gaji/i.test(r.item)),
    ).toBe(false);

    const blockedRead = readWorkspacePath(workerTwin, `/estimations/${VERITA_EST_ID}`);
    expect(blockedRead.ok).toBe(false);
    expect(blockedRead.errorCode).toBe('FORBIDDEN_ROLE');

    // Worker cannot update project header fields (requires manager+)
    const blockedWrite = validateWorkspacePatchEnvelope(workerTwin, {
      baseRev: workerTwin.meta.rev,
      idempotencyKey: 'idem-worker-proj',
      ops: [
        {
          op: 'update_fields',
          path: `/projects/${VERITA_PROJECT_ID}`,
          value: { progress_pct: 80 },
        },
      ],
    });
    expect(blockedWrite.ok).toBe(false);
    expect(blockedWrite.errorCode).toBe('FORBIDDEN_ROLE');

    // Worker CAN update assigned work item progress & create todos
    const allowedWorkerWrite = validateWorkspacePatchEnvelope(workerTwin, {
      baseRev: workerTwin.meta.rev,
      idempotencyKey: 'idem-worker-wi',
      ops: [
        {
          op: 'update_fields',
          path: `/projects/${VERITA_PROJECT_ID}/work_items/${VERITA_WORK_ITEM_ID}`,
          value: { progress_pct: 65, status: 'in_progress' },
        },
        {
          op: 'append_item',
          path: '/todos/-',
          value: { title: 'Foto progres kabinet dapur' },
        },
      ],
    });
    expect(allowedWorkerWrite.ok).toBe(true);

    // Manager sees estimations but HPP & margin_pct are omitted/redacted
    const managerTwin = buildWorkspaceJsonTwin(makeTwinFixtureInput('manager'));
    const mgrItem = managerTwin.estimations[VERITA_EST_ID].items[VERITA_ITEM_1_ID];
    expect(mgrItem.selling_per_unit_rp).toBe(12_000_000);
    expect(mgrItem.hpp_per_unit_rp).toBeUndefined();
    expect(mgrItem.margin_pct).toBeUndefined();
  });

  it('6. completes full prepare -> commit -> idempotent replay -> undo roundtrip with exact rev restoration', async () => {
    const twin0 = useWorkspaceJsonTwinStore
      .getState()
      .syncFromInput(makeTwinFixtureInput('owner'));
    const rev0 = twin0.meta.rev;
    expect(twin0.estimations[VERITA_EST_ID].item_count).toBe(1);
    expect(twin0.estimations[VERITA_EST_ID].total_selling_rp).toBe(12_000_000);

    const envelope = {
      baseRev: rev0,
      idempotencyKey: 'idem-roundtrip-verita-1',
      summary: 'Tambah 2 item ke Estimator Verita & update progres proyek Kc Karet',
      ops: [
        {
          op: 'append_item',
          path: `/estimations/${VERITA_EST_ID}/items/-`,
          value: {
            name: 'Pasang exhaust fan dinding',
            qty: 1,
            unit: 'ls',
            selling_per_unit_rp: 700_000,
            notes: 'Barang: Rp450.000 + Upah: Rp250.000',
          },
        },
        {
          op: 'append_item',
          path: `/estimations/${VERITA_EST_ID}/items/-`,
          value: {
            name: 'Ganti sink dapur',
            qty: 1,
            unit: 'ls',
            selling_per_unit_rp: 900_000,
            notes: 'Material: Rp150.000 + Upah: Rp750.000',
          },
        },
        {
          op: 'update_fields',
          path: `/projects/${VERITA_PROJECT_ID}`,
          value: { progress_pct: 80 },
        },
      ],
    };

    const prepared = prepareWorkspaceJsonPatch({ twin: twin0, envelope });
    expect(prepared.ok).toBe(true);
    expect(prepared.actionCard?.intentKey).toBe('apply_workspace_json_patch');
    expect(prepared.actionCard?.status).toBe('menunggu');
    // Prepare must NOT mutate twin0 before user approval
    expect(useWorkspaceJsonTwinStore.getState().twin?.meta.rev).toBe(rev0);

    const commit1 = await commitWorkspaceJsonPatch({
      currentTwin: twin0,
      envelope,
      orgId: 'demo',
      demoActive: true,
    });
    expect(commit1.ok).toBe(true);
    expect(commit1.undoGroupId).toBeTruthy();
    expect(commit1.newRev).not.toBe(rev0);

    const twinAfterCommit = useWorkspaceJsonTwinStore.getState().twin!;
    expect(twinAfterCommit.estimations[VERITA_EST_ID].item_count).toBe(3);
    expect(twinAfterCommit.estimations[VERITA_EST_ID].total_selling_rp).toBe(13_600_000);
    expect(twinAfterCommit.projects[VERITA_PROJECT_ID].progress_pct).toBe(80);

    // Idempotent replay with same idempotencyKey must NOT duplicate items
    const commitReplay = await commitWorkspaceJsonPatch({
      currentTwin: twinAfterCommit,
      envelope,
      orgId: 'demo',
      demoActive: true,
    });
    expect(commitReplay.ok).toBe(true);
    expect(commitReplay.idempotentReplay).toBe(true);
    expect(
      useWorkspaceJsonTwinStore.getState().twin!.estimations[VERITA_EST_ID].item_count,
    ).toBe(3);

    // Undo must restore items, totals, progress, and meta.rev identically back to rev0
    const undone = await undoWorkspaceJsonPatch(commit1.undoGroupId!);
    expect(undone.ok).toBe(true);
    expect(undone.restoredRev).toBe(rev0);

    const twinAfterUndo = useWorkspaceJsonTwinStore.getState().twin!;
    expect(twinAfterUndo.meta.rev).toBe(rev0);
    expect(twinAfterUndo.estimations[VERITA_EST_ID].item_count).toBe(1);
    expect(twinAfterUndo.estimations[VERITA_EST_ID].total_selling_rp).toBe(12_000_000);
    expect(twinAfterUndo.projects[VERITA_PROJECT_ID].progress_pct).toBe(45);
  });

  it('7. integrates direct JSON address queries, Chat Engine approval/undo, and Owner Light-theme JSON Inspector', async () => {
    const fixtureInput = makeTwinFixtureInput('owner');
    const projects = [
      {
        id: VERITA_PROJECT_ID,
        tenant_id: 'demo',
        name: 'Kc Karet',
        code: 'PRJ-KCR',
        client_name: 'Ibu Verita',
        location: 'Karet, Jakarta',
        type: 'Interior',
        status: 'active' as const,
        start_date: '2026-12-01',
        end_date: '2026-12-30',
        total_budget_planned: 85_000_000,
        currency: 'IDR',
        progress_percentage: 45,
        health_status: 'on_track' as const,
        planned_progress: 50,
        spent_amount: 32_000_000,
        total_received: 50_000_000,
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-13T10:00:00Z',
      },
    ];
    useAppStore.setState({ projects });
    const rawData = buildLocalFallbackOfficeRawData({
      orgId: 'demo',
      demoActive: true,
      projects,
      transactions: [],
      todos: [],
    });
    rawData.estimations = fixtureInput.estimations as unknown as Estimation[];

    // Direct JSON pointer / alias lookup in chat
    const aliasChatRes = await runChatCommand({
      sessionId: 'sess-ws-test',
      text: 'baca /aliases/verita',
      pageContext: null,
      rawData,
      orgId: 'demo',
      demoActive: true,
    });
    expect(aliasChatRes.modelUsed).toBe('Froyek Workspace JSON Engine');
    expect(aliasChatRes.content).toContain(`/projects/${VERITA_PROJECT_ID}`);
    expect(aliasChatRes.content).toContain(`/estimations/${VERITA_EST_ID}`);

    // End-to-end ChatActionCardBlock approval + undoFixGroup
    const twinNow = useWorkspaceJsonTwinStore.getState().twin!;
    const prep = prepareWorkspaceJsonPatch({
      twin: twinNow,
      envelope: {
        baseRev: twinNow.meta.rev,
        idempotencyKey: 'idem-chat-engine-e2e',
        ops: [
          {
            op: 'update_fields',
            path: `/projects/${VERITA_PROJECT_ID}`,
            value: { progress_pct: 90 },
          },
        ],
      },
    });
    expect(prep.ok && prep.actionCard).toBeTruthy();

    const ws = useChatWorkspaceStore.getState();
    const session = ws.createSession({ activate: true });
    const msg = ws.appendAssistantMessage({
      sessionId: session.id,
      content: 'Usulan perubahan Workspace JSON',
      blocks: [prep.actionCard!],
    });

    const execRes = await executeApprovedChatActionBlock({
      sessionId: session.id,
      messageId: msg.id,
      block: prep.actionCard!,
      orgId: 'demo',
      demoActive: true,
    });
    expect(execRes.ok).toBe(true);
    expect(
      useWorkspaceJsonTwinStore.getState().twin?.projects[VERITA_PROJECT_ID]?.progress_pct,
    ).toBe(90);

    const undoRes = undoFixGroup({
      undoGroupId: execRes.undoGroupId!,
      sessionId: session.id,
      messageId: msg.id,
      orgId: 'demo',
      rawData,
    });
    expect(undoRes.ok).toBe(true);
    expect(
      useWorkspaceJsonTwinStore.getState().twin?.projects[VERITA_PROJECT_ID]?.progress_pct,
    ).toBe(45);

    // Owner Read-Only Inspector renders in crisp Light theme for Owner and hides for non-Owner
    const ownerDrawerHtml = renderToStaticMarkup(
      React.createElement(ChatAiSettingsDrawer, {
        open: true,
        onClose: () => {},
        readOnlyAiMode: false,
        onToggleReadOnly: () => {},
        autoApproveRules: [],
        onRevokeRule: () => {},
        connectionConnected: true,
        connectionSummary: 'Terhubung',
        testingConnection: false,
        onTestConnection: () => {},
        isOwner: true,
      }),
    );
    expect(ownerDrawerHtml).toContain('Workspace JSON Hidup (Baca-Saja)');
    expect(ownerDrawerHtml).toContain('Lihat Pohon JSON');
    expect(ownerDrawerHtml).not.toMatch(/text-bone|text-mist|bg-panel|bg-surface|dark:/);

    const staffDrawerHtml = renderToStaticMarkup(
      React.createElement(ChatAiSettingsDrawer, {
        open: true,
        onClose: () => {},
        readOnlyAiMode: false,
        onToggleReadOnly: () => {},
        autoApproveRules: [],
        onRevokeRule: () => {},
        connectionConnected: true,
        connectionSummary: 'Terhubung',
        testingConnection: false,
        onTestConnection: () => {},
        isOwner: false,
      }),
    );
    expect(staffDrawerHtml).not.toContain('Workspace JSON Hidup (Baca-Saja)');
  });

  it('8. understands everyday natural Indonesian without requiring @ or / symbols', async () => {
    const fixtureInput = makeTwinFixtureInput('owner');
    const projects = [
      {
        id: VERITA_PROJECT_ID,
        tenant_id: 'demo',
        name: 'Kc Karet',
        code: 'PRJ-KCR',
        client_name: 'Ibu Verita',
        location: 'Karet, Jakarta',
        type: 'Interior',
        status: 'active' as const,
        start_date: '2026-12-01',
        end_date: '2026-12-30',
        total_budget_planned: 85_000_000,
        currency: 'IDR',
        progress_percentage: 45,
        health_status: 'on_track' as const,
        planned_progress: 50,
        spent_amount: 32_000_000,
        total_received: 50_000_000,
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-13T10:00:00Z',
      },
    ];
    useAppStore.setState({ projects });
    const rawData = buildLocalFallbackOfficeRawData({
      orgId: 'demo',
      demoActive: true,
      projects,
      transactions: [],
      todos: [],
    });
    rawData.estimations = fixtureInput.estimations as unknown as Estimation[];

    // FAQ question: whether @ or / is mandatory
    const faqRes = await runChatCommand({
      sessionId: 'sess-natural-1',
      text: 'apakah wajib pakai @ atau / waktu chat?',
      pageContext: null,
      rawData,
      orgId: 'demo',
      demoActive: true,
    });
    expect(faqRes.content).toMatch(/tidak wajib/i);

    // Natural JSON lookup WITHOUT @ or /
    const natJsonRes = await runChatCommand({
      sessionId: 'sess-natural-1',
      text: 'lihat data json verita',
      pageContext: null,
      rawData,
      orgId: 'demo',
      demoActive: true,
    });
    expect(natJsonRes.content).toContain(`/projects/${VERITA_PROJECT_ID}`);
    expect(natJsonRes.content).toContain(`/estimations/${VERITA_EST_ID}`);

    // Natural project progress update WITHOUT @ or /
    const natProgRes = await runChatCommand({
      sessionId: 'sess-natural-1',
      text: 'update progres verita jadi 75%',
      pageContext: null,
      rawData,
      orgId: 'demo',
      demoActive: true,
    });
    const card = natProgRes.blocks.find((b) => b.type === 'kartu_tindakan');
    expect(card).toBeTruthy();
    expect(card && card.type === 'kartu_tindakan' ? card.intentKey : '').toBe(
      'update_project_progress',
    );
  });

  it('9. automatically creates pre-write Fase I safety backup snapshot before AI mutates data', async () => {
    useAppStore.setState({
      isDemoMode: true,
      projects: [
        {
          id: VERITA_PROJECT_ID,
          tenant_id: 'demo',
          name: 'Kc Karet',
          code: 'PRJ-KCR',
          client_name: 'Ibu Verita',
          location: 'Karet, Jakarta',
          type: 'Interior',
          status: 'active',
          start_date: '2026-12-01',
          end_date: '2026-12-30',
          total_budget_planned: 85_000_000,
          currency: 'IDR',
          progress_percentage: 45,
          health_status: 'on_track',
          planned_progress: 50,
          spent_amount: 32_000_000,
          total_received: 50_000_000,
          created_at: '2026-12-01T00:00:00Z',
          updated_at: '2026-12-13T10:00:00Z',
        },
      ],
    });

    const initialBackupStatus = await fetchBackupAuditStatus('demo');
    expect(initialBackupStatus.snapshots).toHaveLength(0);

    const twin0 = useWorkspaceJsonTwinStore
      .getState()
      .syncFromInput(makeTwinFixtureInput('owner'));

    const commitRes = await commitWorkspaceJsonPatch({
      currentTwin: twin0,
      envelope: {
        baseRev: twin0.meta.rev,
        idempotencyKey: 'idem-autobackup-1',
        summary: 'Update progres proyek dengan pengaman backup otomatis',
        ops: [
          {
            op: 'update_fields',
            path: `/projects/${VERITA_PROJECT_ID}`,
            value: { progress_pct: 82 },
          },
        ],
      },
      orgId: 'demo',
      demoActive: true,
    });

    expect(commitRes.ok).toBe(true);
    expect(commitRes.safetySnapshotId).toBeTruthy();

    const afterBackupStatus = await fetchBackupAuditStatus('demo');
    expect(afterBackupStatus.snapshots.length).toBeGreaterThanOrEqual(1);
    const safetySnap = afterBackupStatus.snapshots.find(
      (s) => s.id === commitRes.safetySnapshotId,
    );
    expect(safetySnap).toBeTruthy();
    expect(safetySnap?.pemicu).toBe('sebelum_perubahan_besar');
    expect(safetySnap?.status).toBe('siap');

    // Time Machine can open that exact pre-write safety snapshot (where progress_pct was still 45!)
    const tmRes = await openSnapshotInTimeMachine({
      orgId: 'demo',
      snapshotId: commitRes.safetySnapshotId!,
    });
    expect(tmRes.opened).toBe(true);
    useTimeMachineStore.getState().exitTimeMachine();
  });

  it('10. preserves Undo across browser reload (localStorage) AND supports natural text Undo ("batalkan perubahan tadi")', async () => {
    const projects = [
      {
        id: VERITA_PROJECT_ID,
        tenant_id: 'demo',
        name: 'Kc Karet',
        code: 'PRJ-KCR',
        client_name: 'Ibu Verita',
        location: 'Karet, Jakarta',
        type: 'Interior',
        status: 'active' as const,
        start_date: '2026-12-01',
        end_date: '2026-12-30',
        total_budget_planned: 85_000_000,
        currency: 'IDR',
        progress_percentage: 45,
        health_status: 'on_track' as const,
        planned_progress: 50,
        spent_amount: 32_000_000,
        total_received: 50_000_000,
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-13T10:00:00Z',
      },
    ];
    useAppStore.setState({ isDemoMode: true, projects });

    // Part A: Workspace JSON Patch Undo after RAM wipe (simulating browser F5 refresh)
    const twin0 = useWorkspaceJsonTwinStore
      .getState()
      .syncFromInput(makeTwinFixtureInput('owner'));
    const rev0 = twin0.meta.rev;

    const commitRes = await commitWorkspaceJsonPatch({
      currentTwin: twin0,
      envelope: {
        baseRev: rev0,
        idempotencyKey: 'idem-reload-undo-1',
        ops: [
          {
            op: 'append_item',
            path: `/estimations/${VERITA_EST_ID}/items/-`,
            value: {
              name: 'Exhaust Fan Dinding',
              qty: 1,
              unit: 'ls',
              selling_per_unit_rp: 700_000,
            },
          },
        ],
      },
      orgId: 'demo',
      demoActive: true,
    });
    expect(commitRes.ok).toBe(true);
    expect(useWorkspaceJsonTwinStore.getState().twin?.estimations[VERITA_EST_ID].item_count).toBe(2);

    // Wipe RAM Map (keep localStorage intact) -> Undo must STILL succeed from persisted localStorage!
    clearWorkspacePatchMemoryCacheForTest();
    expect(
      (await undoWorkspaceJsonPatch(commitRes.undoGroupId!, { orgId: 'demo' })).restoredRev,
    ).toBe(rev0);
    expect(useWorkspaceJsonTwinStore.getState().twin?.estimations[VERITA_EST_ID].item_count).toBe(1);

    // Part B: Natural text command "batalkan perubahan tadi" in Chat after RAM wipe
    const rawData = buildLocalFallbackOfficeRawData({
      orgId: 'demo',
      demoActive: true,
      projects: useAppStore.getState().projects,
      transactions: [],
      todos: [],
    });
    const ws = useChatWorkspaceStore.getState();
    const session = ws.createSession({ activate: true });

    const progCmd = await runChatCommand({
      sessionId: session.id,
      text: 'update progres verita jadi 88%',
      pageContext: null,
      rawData,
      orgId: 'demo',
      demoActive: true,
    });
    const progCard = progCmd.blocks.find((b) => b.type === 'kartu_tindakan')!;
    const cardMsg = ws.appendAssistantMessage({
      sessionId: session.id,
      content: progCmd.content,
      blocks: progCmd.blocks,
    });

    const approved = await executeApprovedChatActionBlock({
      sessionId: session.id,
      messageId: cardMsg.id,
      block: progCard as Parameters<typeof executeApprovedChatActionBlock>[0]['block'],
      orgId: 'demo',
      demoActive: true,
    });
    expect(approved.ok).toBe(true);
    expect(useAppStore.getState().projects[0].progress_percentage).toBe(88);

    // Wipe chat undo RAM map -> user simply types "batalkan perubahan tadi"
    clearChatUndoMemoryCacheForTest();
    const naturalUndoReply = await runChatCommand({
      sessionId: session.id,
      text: 'batalkan perubahan tadi',
      pageContext: null,
      rawData,
      orgId: 'demo',
      demoActive: true,
    });
    expect(naturalUndoReply.content).toMatch(/sudah saya batalkan/i);
    expect(useAppStore.getState().projects[0].progress_percentage).toBe(45);
  });

  it('11. records AI incidents to Super Admin report and supports 1-click Super Admin Undo & Light-theme rendering', async () => {
    useAppStore.setState({ isDemoMode: true });
    const twin0 = useWorkspaceJsonTwinStore
      .getState()
      .syncFromInput(makeTwinFixtureInput('owner'));

    // 1. Trigger a firewall block -> recorded as 'dicegah_firewall' ('aman_dicegah')
    const blocked = prepareWorkspaceJsonPatch({
      twin: twin0,
      envelope: {
        baseRev: twin0.meta.rev,
        idempotencyKey: 'idem-sa-block',
        ops: [
          {
            op: 'overwrite',
            path: `/estimations/${VERITA_EST_ID}/items`,
            value: [],
          },
        ],
      },
    });
    expect(blocked.ok).toBe(false);

    // 2. Commit a change, then simulate user flagging wrong AI work (👎)
    const committed = await commitWorkspaceJsonPatch({
      currentTwin: twin0,
      envelope: {
        baseRev: twin0.meta.rev,
        idempotencyKey: 'idem-sa-wrong-work',
        ops: [
          {
            op: 'update_fields',
            path: `/projects/${VERITA_PROJECT_ID}`,
            value: { progress_pct: 95 },
          },
        ],
      },
      orgId: 'demo',
      demoActive: true,
    });
    expect(committed.ok).toBe(true);
    expect(
      useWorkspaceJsonTwinStore.getState().twin?.projects[VERITA_PROJECT_ID]?.progress_pct,
    ).toBe(95);

    const flagged = reportAiIncident({
      orgId: 'demo',
      kind: 'salah_pekerjaan',
      errorCode: 'USER_FLAGGED_WRONG_WORK',
      title: 'User menandai AI salah mengubah progres proyek (👎)',
      detail: 'Seharusnya tetap 45%, bukan 95%',
      targetPaths: [`/projects/${VERITA_PROJECT_ID}`],
      baseRev: twin0.meta.rev,
      undoGroupId: committed.undoGroupId,
      safetySnapshotId: committed.safetySnapshotId,
      recoveryStatus: 'perlu_ditinjau',
    });

    const dashBefore = await fetchSuperAdminAiIncidentDashboard({ orgId: 'demo' });
    expect(dashBefore.incidents.some((i) => i.errorCode === 'FULL_OVERWRITE_FORBIDDEN')).toBe(true);
    expect(
      dashBefore.incidents.some(
        (i) => i.id === flagged.id && i.recoveryStatus === 'perlu_ditinjau',
      ),
    ).toBe(true);

    // Markdown report builds cleanly with 0 secrets and contains both incidents + backup snapshot ref
    const mdReport = buildAiIncidentMarkdownReport({
      orgId: 'demo',
      incidents: dashBefore.incidents,
      backupStatus: dashBefore.backupStatus,
    });
    expect(mdReport).toContain('FULL_OVERWRITE_FORBIDDEN');
    expect(mdReport).toContain('USER_FLAGGED_WRONG_WORK');
    expect(mdReport).toContain(committed.safetySnapshotId!);

    // Render SuperAdminAiIncidentPanel in crisp Light theme with 0 dark tokens
    const panelHtml = renderToStaticMarkup(
      React.createElement(SuperAdminAiIncidentPanel, {
        initialIncidentsForRender: dashBefore.incidents,
        initialBackupStatusForRender: dashBefore.backupStatus,
      }),
    );
    expect(panelHtml).toContain('Laporan Kesalahan AI');
    expect(panelHtml).toContain('Urungkan 1-Klik (Undo)');
    expect(panelHtml).toContain('Buka Snapshot Pengaman (Mesin Waktu)');
    expect(panelHtml).not.toMatch(/text-bone|text-mist|bg-panel|bg-surface|dark:/);

    // Execute Super Admin 1-Click Undo via undoFixGroupAsync -> restores progress to 45% & marks incident recovered!
    const saUndo = await undoFixGroupAsync({
      undoGroupId: committed.undoGroupId!,
      orgId: 'demo',
      appendChatReply: false,
      reasonNote: 'Di-Undo oleh Super Admin',
    });
    expect(saUndo.ok).toBe(true);
    expect(
      useWorkspaceJsonTwinStore.getState().twin?.projects[VERITA_PROJECT_ID]?.progress_pct,
    ).toBe(45);

    const dashAfter = await fetchSuperAdminAiIncidentDashboard({ orgId: 'demo' });
    const resolvedInc = dashAfter.incidents.find((i) => i.id === flagged.id);
    expect(resolvedInc?.recoveryStatus).toBe('sudah_di_undo');
  });

  it('12. supports full context-aware Read + Edit + Undo across RAP, Realisasi, Pemasukan Termin, Hutang/Piutang, Buat Proyek Baru, Tahapan, & Pricelist', async () => {
    const fixture = makeTwinFixtureInput('owner');
    const twin0 = useWorkspaceJsonTwinStore.getState().syncFromInput(fixture);
    expect(twin0.projects[VERITA_PROJECT_ID]?.rap_items).toEqual({});

    const rawData = {
      ...buildLocalFallbackOfficeRawData({
        orgId: 'demo',
        demoActive: true,
        projects: fixture.projects as never[],
      }),
      estimations: fixture.estimations as unknown as Estimation[],
    };

    const proyekContext = {
      routeKey: 'proyek',
      label: 'Proyek & RAP',
      domain: 'proyek' as const,
      shortBadgeLabel: 'Proyek & RAP',
      relevantTools: [],
      defaultChipLabel: 'Proyek & RAP',
    };

    const keuanganContext = {
      routeKey: 'keuangan',
      label: 'Keuangan Bisnis',
      domain: 'keuangan' as const,
      linkedProjectId: VERITA_PROJECT_ID,
      shortBadgeLabel: 'Keuangan Bisnis',
      relevantTools: [],
      defaultChipLabel: 'Keuangan Bisnis',
    };

    const sess = useChatWorkspaceStore.getState().createSession({ title: 'Multi-Domain CRUD' });

    // A. Menambahkan RAP lewat konteks "Proyek & RAP" tanpa wajib menulis @ atau /
    const rapAddReply = await runChatCommand({
      sessionId: sess.id,
      text: 'Proyek Verita\nSemen Gresik 50 sak @ 65.000\nUpah tukang 10 hari @ 200.000',
      pageContext: proyekContext,
      rawData,
      orgId: 'demo',
      demoActive: true,
    });
    const rapCard = rapAddReply.blocks.find((b) => b.type === 'kartu_tindakan');
    expect(rapCard?.type).toBe('kartu_tindakan');
    if (!rapCard || rapCard.type !== 'kartu_tindakan') throw new Error('Missing RAP action card');
    expect(rapCard.intentKey).toBe('apply_workspace_json_patch');
    expect(rapCard.preview).toContain(`/projects/${VERITA_PROJECT_ID}/rap_items/-`);

    const rapMsg = useChatWorkspaceStore.getState().appendAssistantMessage({
      sessionId: sess.id,
      agentName: 'Froyek Workspace JSON Copilot',
      content: rapAddReply.content,
      blocks: rapAddReply.blocks,
    });
    const rapExec = await executeApprovedChatActionBlock({
      sessionId: sess.id,
      messageId: rapMsg.id,
      block: rapCard,
      orgId: 'demo',
    });
    expect(rapExec.ok).toBe(true);

    // Membaca isi RAP yang baru ditambahkan pada giliran berikutnya (multi-turn persistence)
    const rapReadReply = await runChatCommand({
      sessionId: sess.id,
      text: 'apa isi rap proyek verita?',
      pageContext: proyekContext,
      rawData,
      orgId: 'demo',
      demoActive: true,
    });
    expect(rapReadReply.content).toContain('2 item RAP');
    expect(rapReadReply.content).toContain('Rp 5.250.000');

    // Mengubah harga satuan item di RAP
    const rapEditReply = await runChatCommand({
      sessionId: sess.id,
      text: 'ubah harga semen di rap verita jadi 70rb',
      pageContext: proyekContext,
      rawData,
      orgId: 'demo',
      demoActive: true,
    });
    const rapEditCard = rapEditReply.blocks.find((b) => b.type === 'kartu_tindakan');
    expect(rapEditCard?.type).toBe('kartu_tindakan');
    if (!rapEditCard || rapEditCard.type !== 'kartu_tindakan') throw new Error('Missing RAP edit card');
    const rapEditMsg = useChatWorkspaceStore.getState().appendAssistantMessage({
      sessionId: sess.id,
      agentName: 'Froyek Workspace JSON Copilot',
      content: rapEditReply.content,
      blocks: rapEditReply.blocks,
    });
    const rapEditExec = await executeApprovedChatActionBlock({
      sessionId: sess.id,
      messageId: rapEditMsg.id,
      block: rapEditCard,
      orgId: 'demo',
    });
    expect(rapEditExec.ok).toBe(true);
    expect(
      useWorkspaceJsonTwinStore.getState().twin?.projects[VERITA_PROJECT_ID]?.rap_summary
        ?.total_planned_rp,
    ).toBe(5_500_000);

    // B. Konteks "Keuangan Bisnis": mencatat realisasi implisit + menerima DP proyek + mencatat hutang vendor
    const realReply = await runChatCommand({
      sessionId: sess.id,
      text: 'Semen 10 sak 650rb',
      pageContext: keuanganContext,
      rawData,
      orgId: 'demo',
      demoActive: true,
    });
    expect(realReply.blocks.some((b) => b.type === 'pratinjau_realisasi')).toBe(true);

    const dpReply = await runChatCommand({
      sessionId: sess.id,
      text: 'terima dp proyek verita 25 juta',
      pageContext: keuanganContext,
      rawData,
      orgId: 'demo',
      demoActive: true,
    });
    const dpCard = dpReply.blocks.find((b) => b.type === 'kartu_tindakan');
    if (!dpCard || dpCard.type !== 'kartu_tindakan') throw new Error('Missing DP income card');
    expect(dpCard.isMoneyAction).toBe(true);
    expect(dpCard.isNeverAutonomous).toBe(true);
    const dpMsg = useChatWorkspaceStore.getState().appendAssistantMessage({
      sessionId: sess.id,
      agentName: 'Froyek Workspace JSON Copilot',
      content: dpReply.content,
      blocks: dpReply.blocks,
    });
    const dpExec = await executeApprovedChatActionBlock({
      sessionId: sess.id,
      messageId: dpMsg.id,
      block: dpCard,
      orgId: 'demo',
    });
    expect(dpExec.ok).toBe(true);
    expect(
      useWorkspaceJsonTwinStore.getState().twin?.projects[VERITA_PROJECT_ID]?.received_rp,
    ).toBe(75_000_000);

    // Undo penerimaan DP -> kembali tepat ke Rp 50.000.000
    const dpUndo = await undoWorkspaceJsonPatch(dpExec.undoGroupId!, { orgId: 'demo' });
    expect(dpUndo.ok).toBe(true);
    expect(
      useWorkspaceJsonTwinStore.getState().twin?.projects[VERITA_PROJECT_ID]?.received_rp,
    ).toBe(50_000_000);

    // Catat hutang vendor
    const debtReply = await runChatCommand({
      sessionId: sess.id,
      text: 'catat hutang ke TB Makmur 4,5 juta proyek verita',
      pageContext: keuanganContext,
      rawData,
      orgId: 'demo',
      demoActive: true,
    });
    const debtCard = debtReply.blocks.find((b) => b.type === 'kartu_tindakan');
    if (!debtCard || debtCard.type !== 'kartu_tindakan') throw new Error('Missing Payable card');
    const debtMsg = useChatWorkspaceStore.getState().appendAssistantMessage({
      sessionId: sess.id,
      agentName: 'Froyek Workspace JSON Copilot',
      content: debtReply.content,
      blocks: debtReply.blocks,
    });
    const debtExec = await executeApprovedChatActionBlock({
      sessionId: sess.id,
      messageId: debtMsg.id,
      block: debtCard,
      orgId: 'demo',
    });
    expect(debtExec.ok).toBe(true);
    expect(
      useWorkspaceJsonTwinStore.getState().twin?.finance.cash_balances?.open_payables_rp,
    ).toBe(4_500_000);

    // C. Membuat Proyek Baru + Tahapan Pekerjaan + Pricelist Master (Aturan Besi #4: Owner-only)
    const newProjReply = await runChatCommand({
      sessionId: sess.id,
      text: 'buat proyek baru Renovasi Cafe Kemang owner Pak Budi lokasi Kemang anggaran 150 juta',
      pageContext: proyekContext,
      rawData,
      orgId: 'demo',
      demoActive: true,
    });
    const newProjCard = newProjReply.blocks.find((b) => b.type === 'kartu_tindakan');
    if (!newProjCard || newProjCard.type !== 'kartu_tindakan') {
      throw new Error('Missing New Project card');
    }
    const newProjMsg = useChatWorkspaceStore.getState().appendAssistantMessage({
      sessionId: sess.id,
      agentName: 'Froyek Workspace JSON Copilot',
      content: newProjReply.content,
      blocks: newProjReply.blocks,
    });
    const newProjExec = await executeApprovedChatActionBlock({
      sessionId: sess.id,
      messageId: newProjMsg.id,
      block: newProjCard,
      orgId: 'demo',
    });
    expect(newProjExec.ok).toBe(true);
    const createdProjNode = Object.values(
      useWorkspaceJsonTwinStore.getState().twin?.projects ?? {},
    ).find((p) => p.name === 'Renovasi Cafe Kemang');
    expect(createdProjNode?.owner_name).toBe('Pak Budi');
    expect(createdProjNode?.location).toBe('Kemang');
    expect(createdProjNode?.budget_planned_rp).toBe(150_000_000);

    // Pricelist Master: Owner berhasil, Manager ditolak oleh 8-Gate Firewall (FORBIDDEN_ROLE)
    const plReply = await runChatCommand({
      sessionId: sess.id,
      text: 'tambah pricelist HPL Taco Putih Rp 285.000 per lembar',
      pageContext: proyekContext,
      rawData,
      orgId: 'demo',
      demoActive: true,
      viewerRole: 'owner',
    });
    const plCard = plReply.blocks.find((b) => b.type === 'kartu_tindakan');
    if (!plCard || plCard.type !== 'kartu_tindakan') throw new Error('Missing Pricelist card');
    expect(plCard.isNeverAutonomous).toBe(true);

    const managerTwin = buildWorkspaceJsonTwin(makeTwinFixtureInput('manager'));
    const blockedPl = validateWorkspacePatchEnvelope(managerTwin, {
      baseRev: managerTwin.meta.rev,
      idempotencyKey: 'idem-mgr-pl',
      ops: [
        {
          op: 'append_item',
          path: '/pricelist/-',
          value: { name: 'HPL Taco', unit: 'lembar', selling_price_rp: 285_000 },
        },
      ],
    });
    expect(blockedPl.ok).toBe(false);
    expect(blockedPl.errorCode).toBe('FORBIDDEN_ROLE');
  });
});
