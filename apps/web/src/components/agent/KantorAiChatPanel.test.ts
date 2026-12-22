import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import KantorAiChatPanel from './KantorAiChatPanel';

describe('KantorAiChatPanel — label pesan lokal', () => {
  it('menampilkan label ramah dan aksi Sinkronkan, bukan token local_fallback', () => {
    const html = renderToStaticMarkup(
      createElement(KantorAiChatPanel, {
        messages: [
          {
            id: 'msg-local-1',
            runId: 'run-1',
            role: 'assistant',
            agentId: 'manager',
            content: 'Jawaban tersimpan lokal.',
            attachments: [],
            toolTrace: [],
            evidenceRefs: [],
            modelUsed: null,
            degraded: false,
            localFallback: true,
            promptTokens: 0,
            completionTokens: 0,
            costUsd: 0,
            latencyMs: null,
            createdAt: '2026-12-22T08:00:00Z',
          },
        ],
        ownerQueue: [],
        reversibleUndoList: [],
        isWorker: false,
        demoActive: false,
        openRouterConfigured: true,
        sending: false,
        busyInboxId: null,
        busyUndoId: null,
        canUndo: true,
        onSendMessage: () => {},
        onDecideInbox: () => {},
        onUndoAction: () => {},
        onOpenSettingsTab: () => {},
        onOpenLegacyModal: () => {},
      }),
    );

    expect(html).toContain('Tersimpan di perangkat');
    expect(html).toContain(
      'Pesan tersimpan lokal di browser ini karena koneksi ke server sempat terputus',
    );
    expect(html).toContain('Sinkronkan');
    expect(html).not.toContain('local_fallback');
  });
});
