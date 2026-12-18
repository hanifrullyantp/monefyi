import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import AdminAgentAiPanel, {
  buildAgentReportJsonPayload,
  buildAgentReportMarkdown,
  type AdminAgentTelemetrySnapshot,
} from './AdminAgentAiPanel';
import type { ReadinessModule } from './AdminHelicopterReadinessTab';

const SAMPLE_MOD_08: ReadinessModule = {
  id: '08-agen-manajer-otonom',
  code: '08',
  stageGroup: 'extensions',
  name: 'Agen Manajer Otonom & Kantor AI',
  shortName: 'Agen AI',
  domainRoute: '/app/kantor-agen',
  repoPaths: ['agent-core/', 'apps/web/src/pages/AgentOfficePage.tsx'],
  docPath: 'docs/readiness/modules/08-agen-manajer-otonom.md',
  relatedDocs: [],
  weight: 10,
  subScores: {
    stabilitas: 80,
    akurasiData: 76,
    kelengkapanFitur: 78,
    keamananDeploy: 84,
    pengujianOtomatis: 82,
  },
  rawScore: 80,
  score: 77,
  targetScore: 90,
  status: 'SIAP_TERBATAS',
  capReason: 'Menunggu kunci OpenRouter pemilik untuk benchmark LLM hidup.',
  honestSummary: 'Kabel nyata aktif; live OpenRouter menunggu kunci pemilik.',
  doneItems: [],
  remainingItems: [
    {
      id: '08-R6',
      severity: 'TINGGI',
      title: 'Kunci OpenRouter pemilik belum diisi di produksi',
      impact: 'Benchmark 5 model hidup belum berjalan',
      nextAction: 'Masukkan kunci OpenRouter di Kantor AI',
    },
  ],
  agentHistory: [],
};

const EMPTY_LIVE: AdminAgentTelemetrySnapshot = {
  loaded: true,
  runsCount: 0,
  actionsCount: 0,
  pendingInboxCount: 0,
  reversibleCount: 0,
  usageLogsCount: 0,
  totalCostUsd: 0,
  evalRuns: [],
};

describe('AdminAgentAiPanel (B4)', () => {
  it('renders honest Module 08 score, rubric dimensions, and 5 OpenRouter models via SSR', () => {
    const html = renderToStaticMarkup(
      createElement(AdminAgentAiPanel, {
        module08: SAMPLE_MOD_08,
        initialSnapshot: EMPTY_LIVE,
        onOpenDoc: () => {},
      }),
    );

    expect(html).toContain('Modul 08: Agen Manajer Otonom');
    expect(html).toContain('77/100');
    expect(html).toContain('SIAP_TERBATAS');
    expect(html).toContain('MENUNGGU_KUNCI_OPENROUTER');
    expect(html).not.toContain('baidu/ernie-5.5-flash-preview:free');
    expect(html).toContain('meta/muse-ember-1.1:free');
    expect(html).toContain('nvidia/nemotron-3-ultra-550b-a55b:free');
    expect(html).toContain('nvidia/nemotron-3.5-super-vl:free');
    expect(html).toContain('liquid/lfm-3-1.7b:free');
    expect(html).toContain('Mesin Jawab (Fase H)');
    expect(html).toContain('23/23 skenario lulus');
    expect(html).toContain('Peta Cakupan Kemampuan per Modul');
    expect(html).toContain('Menyetujui hanya mencatat usulan; perubahan panduan/aturan dilakukan tim dan tidak otomatis.');
    expect(html).toContain('Unduh JSON');
    expect(html).toContain('Unduh MD');
    expect(html).toContain('LAPORAN-AKHIR-AGEN-C.md');
    expect(html).toContain('LAPORAN-AKHIR-AGEN-D.md');
    expect(html).toContain('LAPORAN-AKHIR-AGEN-F.md');
    expect(html).toContain('LAPORAN-AKHIR-AGEN-G.md');
    expect(html).toContain('G-DITAHAN.md');
    expect(html).toContain('ui.kantorAi');
    expect(html).toContain('Penguji Awam PUAS');
    expect(html).toContain('Registri Resmi 7 Agen Froyek');
    expect(html).toContain('Belum aktif');
    expect(html).toContain('Studi Kecukupan Model Fase D8');
    expect(html).toContain('google/gemini-2.5-flash-lite');
    expect(html).toContain('Playwright C5');
    expect(html).toContain('Kesiapan Chat AI Terkini');
    expect(html).toContain('Konteks antar-giliran');
    expect(html).toContain('MENUNGGU_DEPLOY');
  });

  it('builds sanitized JSON and Markdown export reports without secrets', () => {
    const jsonPayload = buildAgentReportJsonPayload(SAMPLE_MOD_08, EMPTY_LIVE);
    const md = buildAgentReportMarkdown(SAMPLE_MOD_08, EMPTY_LIVE);

    expect(jsonPayload.score).toBe(77);
    expect(jsonPayload.openrouter_models).toHaveLength(6);
    expect(md).toContain('Skor Jujur:** 77/100 (SIAP_TERBATAS)');
    expect(md).toContain('08-R6');
    expect(md).not.toMatch(/sk-or-|service_role/i);
  });
});
