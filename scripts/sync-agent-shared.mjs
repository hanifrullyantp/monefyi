#!/usr/bin/env node
/**
 * Sinkronisasi satu sumber kebenaran modul runtime & tool agen dari `agent-core/src/`
 * ke `my-supabase-project/supabase/functions/_shared/agent/` dan `apps/web/vendor/agent-core/`.
 *
 * Pemakaian:
 *   node scripts/sync-agent-shared.mjs
 *   node scripts/sync-agent-shared.mjs --check
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const checkOnly = process.argv.includes('--check');

function transformForSupabaseShared(source) {
  return source
    .replaceAll("'../../packages/domain/src/", "'../domain/")
    .replaceAll('"../../packages/domain/src/', '"../domain/');
}

const syncPairs = [
  // Supabase Edge Function shared modules (_shared/agent)
  ...['runtime.ts', 'registry.ts', 'agentSpec.ts', 'officialAgents.ts', 'appKnowledgeBase.generated.ts', 'appKnowledgeSearch.ts', 'loop.ts', 'freeModels.ts', 'llmEngine.ts', 'profileCore.ts', 'profileWizard.ts', 'profileBootstrap.ts', 'businessAuditor.ts', 'planOrchestrator.ts', 'faseDModelStudy.ts'].map((file) => ({
    src: `agent-core/src/${file}`,
    dest: `my-supabase-project/supabase/functions/_shared/agent/${file}`,
    transform: transformForSupabaseShared,
  })),
  // Supabase Edge Function shared channel modules (_shared/channel)
  ...['fieldProgress.ts', 'channelOutbox.ts', 'fieldAnomalies.ts', 'whiteboardIntake.ts'].map((file) => ({
    src: `agent-core/src/${file}`,
    dest: `my-supabase-project/supabase/functions/_shared/channel/${file}`,
    transform: transformForSupabaseShared,
  })),
  // apps/web vendor mirror (dipakai oleh Vite alias @agent-core & Vitest)
  ...[
    'runtime.ts',
    'prepare.ts',
    'registry.ts',
    'agentSpec.ts',
    'officialAgents.ts',
    'appKnowledgeBase.generated.ts',
    'appKnowledgeSearch.ts',
    'loop.ts',
    'profileCore.ts',
    'profile.ts',
    'profileWizard.ts',
    'profileBootstrap.ts',
    'fieldProgress.ts',
    'channelOutbox.ts',
    'fieldAnomalies.ts',
    'whiteboardIntake.ts',
    'financeEntryEngine.ts',
    'financeAgent.ts',
    'hrAgent.ts',
    'purchasingAgent.ts',
    'csAgent.ts',
    'managerAgent.ts',
    'autonomyEvalEngine.ts',
    'pilotMeasurement.ts',
    'freeModels.ts',
    'llmEngine.ts',
    'faseBScenarioSuite.ts',
    'businessAuditor.ts',
    'planOrchestrator.ts',
    'faseDModelStudy.ts',
  ].flatMap((file) => [
    {
      src: `agent-core/src/${file}`,
      dest: `apps/web/vendor/agent-core/src/${file}`,
      transform: (s) => s,
    },
    {
      src: `agent-core/src/${file}`,
      dest: `apps/web/vendor/agent-core/${file}`,
      transform: (s) => s,
    },
  ]),
  // Fase H Mesin Jawab: SEMUA berkas ke Supabase Edge shared (termasuk indeks S0–S3)
  ...[
    'types.ts',
    'permissions.ts',
    'semanticMetrics.ts',
    'router.ts',
    'knowledgeSearch.ts',
    'capabilities.ts',
    'verify.ts',
    'pipeline.ts',
    'knowledgeIndex.generated.ts',
  ].map((file) => ({
    src: `agent-core/src/answer/${file}`,
    dest: `my-supabase-project/supabase/functions/_shared/agent/answer/${file}`,
    transform: transformForSupabaseShared,
  })),
  // Untuk bundle web, kecualikan knowledgeIndex.generated.ts (S2–S3 tidak boleh masuk browser)
  ...[
    'types.ts',
    'permissions.ts',
    'semanticMetrics.ts',
    'router.ts',
    'knowledgeSearch.ts',
    'capabilities.ts',
    'verify.ts',
    'pipeline.ts',
  ].map((file) => ({
    src: `agent-core/src/answer/${file}`,
    dest: `apps/web/vendor/agent-core/src/answer/${file}`,
    transform: (s) => s,
  })),
  // Fase I Backup, Mesin Waktu & Audit Append-Only
  ...['catalog.ts', 'redaction.ts', 'checksum.ts', 'snapshotEngine.ts', 'diffEngine.ts', 'reportBuilder.ts', 'auditLogger.ts'].flatMap((file) => [
    {
      src: `agent-core/src/backup/${file}`,
      dest: `my-supabase-project/supabase/functions/_shared/agent/backup/${file}`,
      transform: transformForSupabaseShared,
    },
    {
      src: `agent-core/src/backup/${file}`,
      dest: `apps/web/vendor/agent-core/src/backup/${file}`,
      transform: (s) => s,
    },
    {
      src: `agent-core/src/backup/${file}`,
      dest: `apps/web/vendor/agent-core/backup/${file}`,
      transform: (s) => s,
    },
  ]),
  // Domain shared modules mirrored to apps/web/vendor/packages/domain/src (Vite alias @domain)
  ...['cashPosition.ts', 'reportInvariants.ts'].map((file) => ({
    src: `packages/domain/src/${file}`,
    dest: `apps/web/vendor/packages/domain/src/${file}`,
    transform: (s) => s,
  })),
  // Fase J Catat Realisasi: engine murni disinkronkan ke Edge shared & web vendor
  ...['types.ts', 'dictionary.ts', 'parser.ts', 'matcher.ts', 'index.ts'].flatMap((file) => [
    {
      src: `agent-core/src/realization/${file}`,
      dest: `my-supabase-project/supabase/functions/_shared/agent/realization/${file}`,
      transform: transformForSupabaseShared,
    },
    {
      src: `agent-core/src/realization/${file}`,
      dest: `apps/web/vendor/agent-core/src/realization/${file}`,
      transform: (s) => s,
    },
  ]),
  // Workspace JSON Twin & 8-Gate Write Firewall: disinkronkan ke Edge shared & web vendor
  ...['schema.ts', 'addressResolver.ts', 'patchFirewall.ts', 'index.ts'].flatMap((file) => [
    {
      src: `agent-core/src/workspaceJson/${file}`,
      dest: `my-supabase-project/supabase/functions/_shared/agent/workspaceJson/${file}`,
      transform: transformForSupabaseShared,
    },
    {
      src: `agent-core/src/workspaceJson/${file}`,
      dest: `apps/web/vendor/agent-core/src/workspaceJson/${file}`,
      transform: (s) => s,
    },
    {
      src: `agent-core/src/workspaceJson/${file}`,
      dest: `apps/web/vendor/agent-core/workspaceJson/${file}`,
      transform: (s) => s,
    },
  ]),
  // Ronde 4 Intent Classification & Safety Reconciliation: disinkronkan ke Edge shared & web vendor
  ...['amount.ts', 'schema.ts', 'classifierPrompt.ts', 'reconcile.ts'].flatMap((file) => [
    {
      src: `agent-core/src/intent/${file}`,
      dest: `my-supabase-project/supabase/functions/_shared/agent/intent/${file}`,
      transform: transformForSupabaseShared,
    },
    {
      src: `agent-core/src/intent/${file}`,
      dest: `apps/web/vendor/agent-core/src/intent/${file}`,
      transform: (s) => s,
    },
    {
      src: `agent-core/src/intent/${file}`,
      dest: `apps/web/vendor/agent-core/intent/${file}`,
      transform: (s) => s,
    },
  ]),
];

const drifted = [];

for (const pair of syncPairs) {
  const srcPath = path.join(ROOT, pair.src);
  const destPath = path.join(ROOT, pair.dest);
  const expected = pair.transform(fs.readFileSync(srcPath, 'utf8'));
  const current = fs.existsSync(destPath) ? fs.readFileSync(destPath, 'utf8') : null;

  if (current !== expected) {
    if (checkOnly) {
      drifted.push(pair.dest);
    } else {
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.writeFileSync(destPath, expected, 'utf8');
      console.log(`SYNCED ${pair.dest}`);
    }
  }
}

if (checkOnly) {
  if (drifted.length > 0) {
    console.error(`SYNC_AGENT_SHARED_DRIFT: ${drifted.join(', ')}`);
    process.exit(1);
  }
  console.log(`SYNC_AGENT_SHARED_OK files=${syncPairs.length}`);
} else {
  console.log(`SYNC_AGENT_SHARED_DONE checked=${syncPairs.length}`);
}
