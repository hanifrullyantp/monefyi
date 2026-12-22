import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

const appState = {
  user: { id: 'user-1', name: 'Owner', tenant_id: 'org-1', role: 'owner' },
  tenant: { id: 'org-1', name: 'Org Contoh' },
  isDemoMode: false,
  projects: [],
  transactions: [],
  todos: [],
  selectedProjectId: null,
};

vi.mock('../../store/appStore', () => {
  const hook = (selector?: (state: typeof appState) => unknown) =>
    selector ? selector(appState) : appState;
  hook.getState = () => appState;
  hook.setState = () => {};
  hook.subscribe = () => () => {};
  return { useAppStore: hook };
});

vi.mock('../../store/shellStore', () => {
  const state = { activeEstimation: null };
  const hook = (selector?: (value: typeof state) => unknown) =>
    selector ? selector(state) : state;
  hook.getState = () => state;
  return { useShellStore: hook };
});

vi.mock('../../hooks/useEntitlement', () => ({
  useEntitlement: () => ({ isEstimator: false }),
}));

vi.mock('../../hooks/useAgentOffice', () => ({
  useAgentOffice: () => ({
    rawData: { projects: [], estimations: [], pricelist: [], members: [] },
    openRouterStatus: { configured: false, hint: null },
    testingConnection: false,
    connectionTestResult: null,
    testConnection: vi.fn(),
  }),
}));

vi.mock('../../services/businessHealthSnapshotService', () => ({
  getOrComputePeriodHealthSnapshot: () => ({
    periode: '2026-12',
    skor: null,
    jumlahPerluPerhatian: 0,
  }),
}));

vi.mock('../../lib/chat/pageContextRegistry', () => ({
  resolvePageContext: () => ({
    routeKey: 'home',
    label: 'Ringkasan Bisnis',
    domain: 'umum',
    relevantTools: [],
    defaultChipLabel: null,
  }),
}));

vi.mock('../../services/chatCommandEngine', () => ({
  applyScanDecisionAction: vi.fn(),
  executeApprovedChatActionBlock: vi.fn(),
  runChatBackgroundFixFlow: vi.fn(),
  runChatCommand: vi.fn(),
  runChatHealthScanFlow: vi.fn(),
  undoFixGroupAsync: vi.fn(),
}));

vi.mock('../../store/workspaceJsonTwinStore', () => {
  const state = { syncFromRuntime: vi.fn(), twin: null, lastBuildInput: null };
  const hook = (selector?: (value: typeof state) => unknown) =>
    selector ? selector(state) : state;
  hook.getState = () => state;
  return {
    bindWorkspaceTwinLiveEvents: () => () => {},
    useWorkspaceJsonTwinStore: hook,
  };
});

vi.mock('../../store/chatWorkspaceStore', () => {
  const state: Record<string, unknown> = {
    orgId: 'demo',
    userId: 'owner',
    hydratedKey: null,
    sessions: [],
    messagesBySession: {},
    activeSessionId: null,
    sidebarOpen: false,
    readOnlyAiMode: false,
    autoApproveRules: [],
    snoozedUntilByKey: {},
    scrollTopBySession: {},
    backgroundScanRunning: false,
    backgroundFixRunning: false,
    pendingPrefill: null,
  };
  const hook = (selector?: (value: Record<string, unknown>) => unknown) =>
    selector ? selector(state) : state;
  hook.getState = () => state;
  hook.setState = (patch: Record<string, unknown>) => Object.assign(state, patch);
  return {
    bindCrossTabChatSync: () => () => {},
    useChatWorkspaceStore: hook,
  };
});

vi.mock('./ChatAiSettingsDrawer', () => ({ ChatAiSettingsDrawer: () => null }));
vi.mock('./ChatComposer', () => ({ ChatComposer: () => null }));
vi.mock('./ChatMessageBlocks', () => ({ ChatMessageBlocks: () => null }));
vi.mock('./ChatSidebar', () => ({ ChatSidebar: () => null }));
vi.mock('../CommandModal', () => ({ default: () => null }));

import { useChatWorkspaceStore } from '../../store/chatWorkspaceStore';
import { FroyekChatWorkspace } from './FroyekChatWorkspace';

describe('FroyekChatWorkspace — label pesan lokal', () => {
  it('menampilkan label ramah dan aksi Sinkronkan, bukan token local_fallback', () => {
    const now = '2026-12-22T08:00:00Z';
    useChatWorkspaceStore.setState({
      orgId: 'org-1',
      userId: 'user-1',
      hydratedKey: 'org-1:user-1',
      sessions: [
        {
          id: 'sess-1',
          orgId: 'org-1',
          userId: 'user-1',
          title: 'Sesi Contoh',
          autoTitle: false,
          pinned: false,
          archived: false,
          archivedAt: null,
          deletedAt: null,
          initialContext: null,
          rollingSummary: '',
          lastMessageAt: now,
          createdAt: now,
          updatedAt: now,
        },
      ],
      messagesBySession: {
        'sess-1': [
          {
            id: 'msg-local-1',
            sessionId: 'sess-1',
            orgId: 'org-1',
            userId: 'user-1',
            role: 'assistant',
            agentName: 'Asisten Froyek',
            content: 'Jawaban tersimpan lokal.',
            blocks: [{ v: 1, type: 'teks', content: 'Jawaban tersimpan lokal.' }],
            refs: [],
            attachments: [],
            localFallback: true,
            status: 'done',
            createdAt: now,
          },
        ],
      },
      activeSessionId: 'sess-1',
      sidebarOpen: false,
      readOnlyAiMode: false,
      autoApproveRules: [],
      snoozedUntilByKey: {},
      scrollTopBySession: {},
      backgroundScanRunning: false,
      backgroundFixRunning: false,
      pendingPrefill: null,
    });

    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/app/chat/sess-1'] },
        createElement(FroyekChatWorkspace, { mode: 'page', routeSessionId: 'sess-1' }),
      ),
    );

    expect(html).toContain('Tersimpan di perangkat');
    expect(html).toContain(
      'Pesan tersimpan lokal di browser ini karena koneksi ke server sempat terputus',
    );
    expect(html).toContain('Sinkronkan');
    expect(html).not.toContain('local_fallback');
  });
});
