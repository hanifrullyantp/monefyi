#!/usr/bin/env node
/**
 * Build the small, deterministic graph index consumed by readiness tooling.
 *
 * The readiness ledger remains the source of truth. This script only indexes
 * its declared modules, relations, features, and repository evidence; a file
 * existing locally is never treated as deployed or live.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LEDGER_REL = 'data/readiness/froyek-readiness.json';
const INDEX_REL = 'data/readiness/froyek-system-index.generated.json';
const TREE_REL = 'data/readiness/froyek-feature-tree.json';
const KANBAN_REL = 'data/readiness/froyek-kanban-snapshot.json';
const REPORT_REL = 'data/readiness/dev-admin-report.json';

function readJson(relative) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relative), 'utf8'));
}

function formatJson(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function exists(relative) {
  return fs.existsSync(path.join(ROOT, relative));
}

function localEvidence(relative) {
  return {
    path: relative,
    exists: exists(relative),
    status: exists(relative) ? 'local_present' : 'missing_local',
    deploymentStatus: 'unverified',
  };
}

function featureNode(item, state, module) {
  return {
    id: item.id,
    level: 'L4',
    title: item.title,
    state,
    severity: item.severity || null,
    moduleCode: module.code,
    evidence: state === 'done'
      ? [{ kind: 'ledger', status: 'recorded', detail: item.evidence || null }]
      : [],
  };
}

function buildFeatureTree(ledger) {
  return {
    schemaVersion: 1,
    generatedAt: ledger.updatedAt,
    source: LEDGER_REL,
    evidencePolicy: 'Repository-local presence is recorded as local_present; deployment and live verification remain unverified unless explicitly stated in the ledger evidence.',
    domains: ledger.modules.map((module) => ({
      id: module.id,
      level: 'L1',
      code: module.code,
      name: module.name,
      stageGroup: module.stageGroup,
      score: module.score,
      status: module.status,
      children: [
        ...(module.doneItems || []).map((item) => featureNode(item, 'done', module)),
        ...(module.remainingItems || []).map((item) => featureNode(item, 'remaining', module)),
      ],
    })),
  };
}

function buildSystemIndex(ledger) {
  const modules = ledger.modules.map((module) => ({
    id: module.id,
    code: module.code,
    name: module.name,
    stageGroup: module.stageGroup,
    score: module.score,
    status: module.status,
    repoPaths: (module.repoPaths || []).map(localEvidence),
    documents: [module.docPath, ...(module.relatedDocs || []), ...(module.contextualDocs || []).map((doc) => doc.path)]
      .filter(Boolean)
      .map(localEvidence),
    features: {
      done: (module.doneItems || []).map((item) => item.id),
      remaining: (module.remainingItems || []).map((item) => item.id),
    },
    criticalBlockers: (module.remainingItems || []).filter((item) => item.severity === 'KRITIS').length,
  }));

  return {
    schemaVersion: 1,
    generatedAt: ledger.updatedAt,
    source: LEDGER_REL,
    evidencePolicy: 'This index describes declared repository evidence. Local files do not establish deployment, production activity, or live verification.',
    overall: {
      score: ledger.overall?.score ?? null,
      verdictCode: ledger.overall?.verdictCode ?? null,
      criticalBlockers: ledger.overall?.criticalBlockers ?? null,
      deploymentStatus: 'unverified',
    },
    modules,
    relations: ledger.relations || [],
  };
}

function ensureKanban() {
  if (exists(KANBAN_REL)) return readJson(KANBAN_REL);
  const snapshot = { schemaVersion: 1, updatedAt: null, cards: [] };
  fs.writeFileSync(path.join(ROOT, KANBAN_REL), formatJson(snapshot), 'utf8');
  return snapshot;
}

function validateKanban(snapshot) {
  if (!snapshot || snapshot.schemaVersion !== 1 || !Array.isArray(snapshot.cards)) {
    throw new Error(`${KANBAN_REL} harus memiliki schemaVersion 1 dan cards[]`);
  }
  if (exists(REPORT_REL)) {
    const report = readJson(REPORT_REL);
    for (const card of snapshot.cards) {
      if (card.reportPath === REPORT_REL && !report.id) {
        throw new Error(`${REPORT_REL} tidak memiliki id yang valid`);
      }
    }
  }
}

function main() {
  const check = process.argv.includes('--check');
  const ledger = readJson(LEDGER_REL);
  const expectedIndex = formatJson(buildSystemIndex(ledger));
  const expectedTree = formatJson(buildFeatureTree(ledger));
  const indexPath = path.join(ROOT, INDEX_REL);
  const treePath = path.join(ROOT, TREE_REL);

  if (check) {
    const mismatches = [];
    if (!exists(INDEX_REL) || fs.readFileSync(indexPath, 'utf8') !== expectedIndex) mismatches.push(INDEX_REL);
    if (!exists(TREE_REL) || fs.readFileSync(treePath, 'utf8') !== expectedTree) mismatches.push(TREE_REL);
    try {
      validateKanban(readJson(KANBAN_REL));
    } catch (error) {
      mismatches.push(`${KANBAN_REL}: ${error.message}`);
    }
    if (mismatches.length) {
      console.error(`SYSTEM_GRAPH_CHECK_FAILED\n- ${mismatches.join('\n- ')}`);
      process.exit(1);
    }
    console.log(`SYSTEM_GRAPH_OK modules=${ledger.modules.length} relations=${(ledger.relations || []).length} features=${ledger.modules.reduce((count, module) => count + (module.doneItems || []).length + (module.remainingItems || []).length, 0)}`);
    return;
  }

  fs.writeFileSync(indexPath, expectedIndex, 'utf8');
  fs.writeFileSync(treePath, expectedTree, 'utf8');
  validateKanban(ensureKanban());
  console.log(`Indexed system graph: modules=${ledger.modules.length} relations=${(ledger.relations || []).length}`);
}

main();
