#!/usr/bin/env node
/** Track E developer/admin evidence recorder. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LEDGER_REL = 'data/readiness/froyek-readiness.json';
const TREE_REL = 'data/readiness/froyek-feature-tree.json';
const REPORT_REL = 'data/readiness/dev-admin-report.json';
const KANBAN_REL = 'data/readiness/froyek-kanban-snapshot.json';
const REPORT_COMMAND = 'node scripts/dev-admin-report.mjs --stdin';

function readJson(relative) { return JSON.parse(fs.readFileSync(path.join(ROOT, relative), 'utf8')); }
function writeJson(relative, value) { fs.writeFileSync(path.join(ROOT, relative), `${JSON.stringify(value, null, 2)}\n`, 'utf8'); }
function parseArgs(argv) {
  const out = { input: null, moduleCodes: [], featureIds: [], evidence: [], tests: [], changedFiles: [], card: {} };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]; const next = argv[i + 1];
    if (arg === '--stdin') out.input = 'stdin';
    else if (arg === '--module' && next) out.moduleCodes.push(argv[++i]);
    else if (arg === '--feature' && next) out.featureIds.push(argv[++i]);
    else if (arg === '--summary' && next) out.summary = argv[++i];
    else if (arg === '--actor' && next) out.actor = argv[++i];
    else if (arg === '--status' && next) out.card.status = argv[++i];
    else if (arg === '--card-id' && next) out.card.id = argv[++i];
    else if (arg === '--card-title' && next) out.card.title = argv[++i];
    else if (arg === '--changed-file' && next) out.changedFiles.push(argv[++i]);
    else if (arg === '--evidence' && next) out.evidence.push(JSON.parse(argv[++i]));
    else if (arg === '--test' && next) out.tests.push(JSON.parse(argv[++i]));
    else if (arg === '--upsert-supabase') out.upsertSupabase = true;
    else if (arg === '--no-kanban') out.noKanban = true;
  }
  return out;
}
function readStdin() {
  if (process.stdin.isTTY) return {};
  const input = fs.readFileSync(0, 'utf8').trim();
  return input ? JSON.parse(input) : {};
}
function mergeInput(cli, stdin) {
  const merged = { ...stdin, ...cli, card: { ...(stdin.card || {}), ...(cli.card || {}) } };
  for (const key of ['moduleCodes', 'featureIds', 'evidence', 'tests', 'changedFiles']) merged[key] = [...new Set([...(stdin[key] || []), ...(cli[key] || [])])];
  return merged;
}
function safeRelative(value) {
  const relative = String(value || '').replaceAll('\\', '/');
  const resolved = path.resolve(ROOT, relative);
  if (resolved !== ROOT && !resolved.startsWith(`${ROOT}${path.sep}`)) throw new Error(`Path di luar repo ditolak: ${relative}`);
  return relative;
}
function verifyEvidence(items = []) {
  return items.map((item) => {
    const evidence = { ...item, path: item.path ? safeRelative(item.path) : undefined };
    if (evidence.path) evidence.status = fs.existsSync(path.join(ROOT, evidence.path)) ? 'local' : 'unverified';
    else if (evidence.status !== 'verified') evidence.status = 'unverified';
    return evidence;
  });
}
function verifyTests(items = []) {
  return items.map((item) => ({
    name: String(item.name || item.command || 'unnamed test'), command: item.command || null,
    status: item.exitCode === 0 || item.status === 'passed' ? 'passed' : 'unverified',
    exitCode: Number.isInteger(item.exitCode) ? item.exitCode : null,
    ...(item.output ? { output: String(item.output).slice(0, 500) } : {}),
  }));
}
function findNode(tree, id) {
  const visit = (node) => {
    if (node.id === id) return node;
    for (const child of node.children || []) { const found = visit(child); if (found) return found; }
    return null;
  };
  for (const domain of tree.domains || []) { const found = visit(domain); if (found) return found; }
  return null;
}
function updateFeatureTree(featureIds, evidence) {
  if (!featureIds.length) return [];
  const tree = readJson(TREE_REL); const updated = [];
  for (const id of featureIds) {
    const node = findNode(tree, id);
    if (!node || node.level !== 'L4') throw new Error(`Feature L4 tidak ditemukan: ${id}`);
    const existing = Array.isArray(node.evidence) ? node.evidence : [];
    node.evidence = [...existing, ...evidence.filter((entry) => entry.path && !existing.some((old) => old.path === entry.path))];
    updated.push(id);
  }
  if (updated.length) writeJson(TREE_REL, tree);
  return updated;
}
function updateLedger(input, report) {
  const ledger = readJson(LEDGER_REL); const moduleCodes = input.moduleCodes.length ? input.moduleCodes : ['ALL'];
  const validCodes = new Set((ledger.modules || []).map((module) => module.code));
  for (const code of moduleCodes) if (code !== 'ALL' && !validCodes.has(code)) throw new Error(`Kode modul tidak dikenal: ${code}`);
  ledger.updatedAt = report.generatedAt; ledger.updatedBy = report.actor;
  ledger.changelog = Array.isArray(ledger.changelog) ? ledger.changelog : [];
  ledger.changelog.unshift({ date: report.generatedAt.slice(0, 10), moduleCode: moduleCodes.length === 1 ? moduleCodes[0] : 'ALL', agent: report.actor, summary: `[Track E] ${report.summary}`, scoreAfter: null, evidence: report.reportPath });
  writeJson(LEDGER_REL, ledger);
}
function updateKanban(input, report) {
  if (input.noKanban) return null;
  const snapshot = fs.existsSync(path.join(ROOT, KANBAN_REL)) ? readJson(KANBAN_REL) : { schemaVersion: 1, updatedAt: null, cards: [] };
  const id = input.card.id || 'track-e-dev-admin-governance';
  const current = snapshot.cards.find((card) => card.id === id) || { id };
  const card = { ...current, title: input.card.title || current.title || 'Track E · Developer Admin Evidence', status: input.card.status || current.status || 'in_progress', updatedAt: report.generatedAt, reportPath: REPORT_REL };
  snapshot.cards = [...snapshot.cards.filter((item) => item.id !== id), card].sort((a, b) => a.id.localeCompare(b.id)); snapshot.updatedAt = report.generatedAt;
  writeJson(KANBAN_REL, snapshot); return card;
}
async function upsertSupabase(input, report) {
  if (!input.upsertSupabase) return { attempted: false, reason: 'not_requested' };
  const url = process.env.SUPABASE_URL?.trim(); const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || '').trim();
  if (!url || !key) return { attempted: false, reason: 'explicit service/admin credentials unavailable' };
  const table = process.env.DEV_ADMIN_REPORT_TABLE?.trim() || 'planner_agent_reports';
  const response = await fetch(`${url.replace(/\/+$/, '')}/rest/v1/${encodeURIComponent(table)}`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ report_id: report.id, report_kind: 'dev_admin_track_e', report }) });
  if (!response.ok) throw new Error(`Supabase upsert gagal dengan HTTP ${response.status}`);
  return { attempted: true, table, status: response.status };
}

const cli = parseArgs(process.argv.slice(2));
const input = mergeInput(cli, cli.input === 'stdin' ? readStdin() : {});
const report = { schemaVersion: 1, id: `track-e-${Date.now()}`, track: 'E', generatedAt: new Date().toISOString(), actor: input.actor || 'Kilo — Track E Developer Admin Governance', summary: String(input.summary || 'Track E developer/admin evidence update'), moduleCodes: input.moduleCodes || [], changedFiles: (input.changedFiles || []).map(safeRelative), evidence: verifyEvidence(input.evidence || []), tests: verifyTests(input.tests || []), reportPath: REPORT_REL, requiredDriftCommand: REPORT_COMMAND };
report.featureIds = updateFeatureTree(input.featureIds || [], report.evidence);
updateLedger(input, report); report.kanban = updateKanban(input, report); report.supabase = await upsertSupabase(input, report);
writeJson(REPORT_REL, report);
console.log(`DEV_ADMIN_REPORT_OK id=${report.id} modules=${report.moduleCodes.join(',') || 'none'} features=${report.featureIds.length} supabase=${report.supabase.attempted ? 'upserted' : 'skipped'}`);
