#!/usr/bin/env node
/** Track E developer/admin evidence recorder. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LEDGER_REL = 'data/readiness/froyek-readiness.json';
const TREE_REL = 'data/readiness/froyek-feature-tree.json';
const REPORT_REL = 'data/readiness/dev-admin-report.json';
const KANBAN_REL = 'data/readiness/froyek-kanban-snapshot.json';
const REPORT_COMMAND = 'node scripts/dev-admin-report.mjs --stdin';
const KANBAN_STATUSES = new Set(['mvp_target', 'planned', 'in_progress', 'needs_audit', 'human_gate', 'done_live']);
const GENERATORS = [
  'scripts/index-system-graph.mjs',
  'scripts/build-ai-knowledge.mjs',
  'scripts/sync-app-knowledge.mjs',
  'scripts/sync-agent-shared.mjs',
  'scripts/sync-readiness.mjs',
];

function readJson(relative) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relative), 'utf8'));
}

function writeJson(relative, value) {
  fs.writeFileSync(path.join(ROOT, relative), `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function parseJsonArgument(value, name) {
  try {
    return JSON.parse(value);
  } catch (error) {
    throw new Error(`${name} harus JSON valid: ${error.message}`);
  }
}

function addCommaValues(target, value) {
  target.push(...String(value).split(',').map((item) => item.trim()).filter(Boolean));
}

function parseKanban(value) {
  const separator = String(value).indexOf(':');
  if (separator <= 0 || separator === String(value).length - 1) {
    throw new Error('--kanban harus berbentuk CARD:status');
  }
  return { cardCode: String(value).slice(0, separator), columnStatus: String(value).slice(separator + 1) };
}

function parseArgs(argv) {
  const out = { input: null, moduleCodes: [], featureIds: [], evidence: [], tests: [], changedFiles: [], card: {} };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === '--stdin') out.input = 'stdin';
    else if (arg === '--team' && next) out.team = argv[++i];
    else if (arg === '--agent' && next) out.actor = argv[++i];
    else if (arg === '--module' && next) addCommaValues(out.moduleCodes, argv[++i]);
    else if (arg === '--nodes' && next) addCommaValues(out.featureIds, argv[++i]);
    else if (arg === '--feature' && next) addCommaValues(out.featureIds, argv[++i]);
    else if (arg === '--kanban' && next) Object.assign(out.card, parseKanban(argv[++i]));
    else if (arg === '--summary' && next) out.summary = argv[++i];
    else if (arg === '--changed-file' && next) addCommaValues(out.changedFiles, argv[++i]);
    else if (arg === '--evidence' && next) out.evidence.push(parseJsonArgument(argv[++i], '--evidence'));
    else if (arg === '--test' && next) out.tests.push(parseJsonArgument(argv[++i], '--test'));
    else if (arg === '--verify-auto') out.verifyAuto = true;
    else if (arg === '--upsert-supabase') out.upsertSupabase = true;
    else if (arg === '--no-kanban') out.noKanban = true;
    else if (arg === '--report-id' && next) out.reportId = argv[++i];
  }
  return out;
}

function readStdin() {
  if (process.stdin.isTTY) return {};
  const input = fs.readFileSync(0, 'utf8').trim();
  return input ? parseJsonArgument(input, '--stdin') : {};
}

function mergeInput(cli, stdin) {
  const merged = { ...stdin, ...cli, card: { ...(stdin.card || {}), ...(cli.card || {}) } };
  for (const key of ['moduleCodes', 'featureIds', 'evidence', 'tests', 'changedFiles']) {
    merged[key] = [...new Set([...(stdin[key] || []), ...(cli[key] || [])])];
  }
  if (stdin.nodes) addCommaValues(merged.featureIds, stdin.nodes);
  if (stdin.kanban) Object.assign(merged.card, typeof stdin.kanban === 'string' ? parseKanban(stdin.kanban) : stdin.kanban);
  if (stdin.team && !cli.team) merged.team = stdin.team;
  if (stdin.agent && !cli.actor) merged.actor = stdin.agent;
  if (stdin.verifyAuto === true) merged.verifyAuto = true;
  merged.featureIds = [...new Set(merged.featureIds)];
  merged.moduleCodes = [...new Set(merged.moduleCodes)];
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
    const evidence = { ...item };
    if (evidence.path) {
      evidence.path = safeRelative(evidence.path);
      evidence.status = fs.existsSync(path.join(ROOT, evidence.path)) ? 'local_presence_only' : 'unverified';
    } else {
      evidence.status = 'unverified';
    }
    return evidence;
  });
}

function verifyTests(items = []) {
  return items.map((item) => ({
    name: String(item.name || item.command || 'unnamed test'),
    command: item.command || null,
    status: item.exitCode === 0 && item.verified === true ? 'passed' : 'unverified',
    exitCode: Number.isInteger(item.exitCode) ? item.exitCode : null,
    ...(item.output ? { output: String(item.output).slice(0, 500) } : {}),
  }));
}

function findNode(tree, id) {
  const visit = (node) => {
    if (node.id === id) return node;
    for (const child of node.children || []) {
      const found = visit(child);
      if (found) return found;
    }
    return null;
  };
  for (const domain of tree.domains || []) {
    const found = visit(domain);
    if (found) return found;
  }
  return null;
}

function validateFeatureIds(featureIds) {
  const tree = readJson(TREE_REL);
  for (const id of featureIds) {
    const node = findNode(tree, id);
    if (!node || node.level !== 'L4') throw new Error(`Feature L4 tidak ditemukan: ${id}`);
  }
  return [...featureIds];
}

function stableReportId(input) {
  if (input.reportId || input.id) return String(input.reportId || input.id);
  const identity = {
    actor: input.actor || 'Kilo — Track E Developer Admin Governance',
    summary: String(input.summary || 'Track E developer/admin evidence update'),
    moduleCodes: [...(input.moduleCodes || [])].sort(),
    featureIds: [...(input.featureIds || [])].sort(),
    changedFiles: [...(input.changedFiles || [])].sort(),
    evidence: input.evidence || [],
    tests: input.tests || [],
    card: input.card || {},
  };
  return `track-e-${crypto.createHash('sha256').update(JSON.stringify(identity)).digest('hex').slice(0, 16)}`;
}

function updateLedger(input, report) {
  const ledger = readJson(LEDGER_REL);
  const moduleCodes = input.moduleCodes.length ? input.moduleCodes : ['ALL'];
  const validCodes = new Set((ledger.modules || []).map((module) => module.code));
  for (const code of moduleCodes) if (code !== 'ALL' && !validCodes.has(code)) throw new Error(`Kode modul tidak dikenal: ${code}`);

  ledger.updatedAt = report.generatedAt;
  ledger.updatedBy = report.actor;
  ledger.changelog = Array.isArray(ledger.changelog) ? ledger.changelog : [];
  const entry = {
    date: report.generatedAt.slice(0, 10),
    moduleCode: moduleCodes.length === 1 ? moduleCodes[0] : 'ALL',
    agent: report.actor,
    summary: `[Track E] ${report.summary}`,
    scoreAfter: null,
    evidence: report.reportPath,
    reportId: report.id,
  };
  if (!ledger.changelog.some((item) => item.reportId === report.id)) ledger.changelog.unshift(entry);

  const targetModules = moduleCodes.includes('ALL') ? (ledger.modules || []) : (ledger.modules || []).filter((module) => moduleCodes.includes(module.code));
  for (const module of targetModules) {
    module.agentHistory = Array.isArray(module.agentHistory) ? module.agentHistory : [];
    if (!module.agentHistory.some((item) => item.reportId === report.id)) {
      module.agentHistory.unshift({ date: report.generatedAt.slice(0, 10), agent: report.actor, summary: report.summary, scoreAfter: null, reportId: report.id });
    }
  }
  writeJson(LEDGER_REL, ledger);
}

function resolveKanbanUpdate(input, report) {
  if (input.noKanban) return null;
  const snapshot = fs.existsSync(path.join(ROOT, KANBAN_REL)) ? readJson(KANBAN_REL) : { schemaVersion: 1, cards: [] };
  const requestedCode = input.card.cardCode || input.card.id;
  const cards = Array.isArray(snapshot.cards) ? snapshot.cards : [];
  const current = requestedCode
    ? cards.find((card) => card.cardCode === requestedCode || card.id === requestedCode)
    : cards.find((card) => card.cardCode === 'TRACK-E-DEV-ADMIN');
  if (!current) throw new Error(`Kartu Kanban tidak ditemukan: ${requestedCode || 'TRACK-E-DEV-ADMIN'}`);
  const requestedStatus = input.card.columnStatus;
  if (requestedStatus && !KANBAN_STATUSES.has(requestedStatus)) {
    throw new Error(`Status Kanban tidak valid: ${requestedStatus}`);
  }
  const nextStatus = requestedStatus || current.columnStatus || 'in_progress';
  if (current.columnStatus === 'human_gate' && nextStatus !== 'human_gate') {
    throw new Error(`Kartu ${current.cardCode} berada di human_gate dan tidak dapat dipindahkan oleh laporan otomatis`);
  }
  if (current.columnStatus === 'done_live' && nextStatus !== 'done_live') {
    throw new Error(`Kartu ${current.cardCode} berstatus done_live dan tidak dapat diubah oleh laporan otomatis`);
  }
  if (nextStatus === 'done_live' && current.columnStatus !== 'done_live') {
    throw new Error(`Kartu ${current.cardCode} tidak dapat dipindahkan ke done_live tanpa alur verifikasi produksi`);
  }
  const card = {
    ...current,
    columnStatus: nextStatus,
    assignedTeam: input.team || current.assignedTeam || 'owner',
    assigneeName: input.actor || current.assigneeName || 'Track E Developer Admin',
    title: current.title || 'Track E · Developer Admin Evidence',
    lastAgentSummary: report.summary,
    updatedAt: report.generatedAt,
    reportPath: REPORT_REL,
  };
  snapshot.cards = cards.map((item) => (item === current ? card : item)).sort((a, b) => String(a.cardCode).localeCompare(String(b.cardCode)));
  snapshot.updatedAt = report.generatedAt;
  return { snapshot, card };
}

function runGenerators(verifyAuto, results) {
  for (const relative of GENERATORS) {
    const command = `${process.execPath} ${relative}`;
    const result = spawnSync(process.execPath, [path.join(ROOT, relative)], { cwd: ROOT, stdio: 'inherit' });
    const record = { command, status: result.status === 0 ? 'passed' : 'failed', exitCode: result.status ?? 1 };
    results.push(verifyAuto ? record : { ...record, status: 'unverified', reason: '--verify-auto tidak diberikan' });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`Perintah gagal: ${relative} (exit ${result.status ?? 1})`);
  }
}

function runReadinessSync() {
  const result = spawnSync(process.execPath, [path.join(ROOT, GENERATORS.at(-1))], { cwd: ROOT, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Sinkronisasi report gagal (exit ${result.status ?? 1})`);
}

async function appendVerifiedReport(report) {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return { attempted: false, reason: 'complete service/admin credentials unavailable' };
  const table = 'admin_dev_agent_reports';
  const digest = crypto.createHash('sha256').update(report.id).digest('hex');
  const id = `${digest.slice(0, 8)}-${digest.slice(8, 12)}-4${digest.slice(13, 16)}-8${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
  const teams = ['team_1', 'team_2', 'ai_agent', 'owner', 'unassigned'];
  const response = await fetch(`${url.replace(/\/+$/, '')}/rest/v1/${table}?on_conflict=id`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify({
      id,
      actor_team: teams.includes(report.team) ? report.team : 'unassigned',
      agent_name: report.actor,
      touched_nodes: report.featureIds,
      gate_results: { generators: report.generatorCommands },
      honest_findings: `Verifikasi lokal: ${report.generatorCommands.length} generator exit 0.`,
    }),
  });
  if (!response.ok) throw new Error(`Supabase append gagal dengan HTTP ${response.status}`);
  return { attempted: true, table, status: response.status };
}

async function upsertSupabase(input, report) {
  if (!input.upsertSupabase) return { attempted: false, reason: 'not_requested' };
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return { attempted: false, reason: 'complete explicit service/admin credentials unavailable' };
  const table = process.env.DEV_ADMIN_REPORT_TABLE?.trim() || 'planner_agent_reports';
  const response = await fetch(`${url.replace(/\/+$/, '')}/rest/v1/${encodeURIComponent(table)}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ report_id: report.id, report_kind: 'dev_admin_track_e', report }),
  });
  if (!response.ok) throw new Error(`Supabase upsert gagal dengan HTTP ${response.status}`);
  return { attempted: true, table, status: response.status };
}

function persistReport(report) {
  const existing = fs.existsSync(path.join(ROOT, REPORT_REL)) ? readJson(REPORT_REL) : null;
  const prior = Array.isArray(existing?.reports) ? existing.reports : (existing?.id ? [existing] : []);
  const reports = [...prior.filter((item) => item.id !== report.id), report].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  writeJson(REPORT_REL, { ...report, reports });
}

async function main() {
  const cli = parseArgs(process.argv.slice(2));
  const input = mergeInput(cli, cli.input === 'stdin' ? readStdin() : {});
  const generatedAt = new Date().toISOString();
  const report = {
    schemaVersion: 1,
    id: stableReportId(input),
    track: 'E',
    generatedAt,
    actor: String(input.actor || 'Kilo — Track E Developer Admin Governance'),
    summary: String(input.summary || 'Track E developer/admin evidence update'),
    moduleCodes: input.moduleCodes || [],
    team: input.team || null,
    changedFiles: (input.changedFiles || []).map(safeRelative),
    evidence: verifyEvidence(input.evidence || []),
    tests: verifyTests(input.tests || []),
    reportPath: REPORT_REL,
    requiredDriftCommand: REPORT_COMMAND,
    verification: { mode: input.verifyAuto ? 'verify-auto' : 'record-only', gates: 'unverified' },
  };
  report.featureIds = validateFeatureIds(input.featureIds || []);
  const kanbanUpdate = resolveKanbanUpdate(input, report);
  updateLedger(input, report);
  if (kanbanUpdate) {
    writeJson(KANBAN_REL, kanbanUpdate.snapshot);
    report.kanban = kanbanUpdate.card;
  } else {
    report.kanban = null;
  }
  report.generatorCommands = [];
  persistReport(report);
  try {
    runGenerators(input.verifyAuto === true, report.generatorCommands);
    if (input.verifyAuto) {
      report.verification.gates = 'verified_by_command_results';
      report.appendOnlySupabase = await appendVerifiedReport(report);
    }
    report.supabase = await upsertSupabase(input, report);
  } finally {
    persistReport(report);
    runReadinessSync();
  }
  const uploaded = report.supabase.attempted || report.appendOnlySupabase?.attempted;
  console.log(`DEV_ADMIN_REPORT_OK id=${report.id} modules=${report.moduleCodes.join(',') || 'none'} features=${report.featureIds.length} supabase=${uploaded ? 'uploaded' : 'skipped'}`);
}

main().catch((error) => {
  console.error(`DEV_ADMIN_REPORT_FAILED: ${error.message}`);
  process.exitCode = 1;
});
