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
import { ChatAiSettingsDrawer } from '../../../components/chat/ChatAiSettingsDrawer';
import {
  executeApprovedChatActionBlock,
  runChatCommand,
  undoFixGroup,
} from '../../../services/chatCommandEngine';
import { buildLocalFallbackOfficeRawData } from '../../../services/hqAgentOfficeService';
import {
  commitWorkspaceJsonPatch,
  prepareWorkspaceJsonPatch,
  resetWorkspacePatchRegistriesForTest,
  undoWorkspaceJsonPatch,
} from '../../../services/workspacePatchCompiler';
import { useAppStore } from '../../../store/appStore';
import { useChatWorkspaceStore } from '../../../store/chatWorkspaceStore';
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
});
